'use strict';
/*
 * Ordner (wie Nextcloud oder Dropbox): Lehrkräfte sortieren ihre Präsentationen in Ordner und Unterordner.
 *
 * - Gespeichert in data/dirs.json, je Lehrkraft: { dirs: { id: { id, name, parent, createdAt } }, place: { surveyId: dirId } }
 *   parent null = oberste Ebene („Meine Präsentationen“).
 * - Die Zuordnung der Präsentationen steht hier und nicht in der Präsentation: So lassen sich auch gemeinsam bearbeitete
 *   Präsentationen anderer Lehrkräfte einsortieren, und jede Lehrkraft hat ihre eigene Ordnung.
 * - Gruppenordner (folders.js, Schülergruppen erstellen eigene Präsentationen) hängen über ihr Feld parent im selben Baum.
 * - Ordner löschen: Unterordner, Gruppenordner und Präsentationen rücken eine Ebene höher – es geht nichts verloren.
 */
const path = require('path');
const Curriculum = require('./public/curriculum');

const MAX_DIRS = 300;
const MAX_DEPTH = 12;

module.exports = function dirs(app) {
  const { route, auth, send, str, id } = app;
  const FILE = path.join(app.DATA, 'dirs.json');
  const loadAll = () => app.readJson(FILE, {}, { backup: true });
  /** Ordnung einer Lehrkraft (immer mit dirs und place) */
  const of = (all, tid) => {
    const t = all[tid] || (all[tid] = {});
    // ohne Prototyp: „__proto__“ als Ordner-ID darf nichts finden (und schon gar nichts verändern)
    for (const k of ['dirs', 'place']) t[k] = Object.setPrototypeOf(t[k] && typeof t[k] === 'object' ? t[k] : {}, null);
    return t;
  };
  const save = (all) => app.writeJson(FILE, all, { backup: true });
  const ID_RE = /^\w{1,24}$/;

  /** Ordner-ID der Lehrkraft oder null (oberste Ebene); undefined = ungültig */
  function target(t, v) {
    if (v == null || v === '' || v === 'root') return null;
    const d = String(v);
    return ID_RE.test(d) && t.dirs[d] ? d : undefined;
  }
  const depth = (t, d) => { let n = 0; for (let x = d; x && t.dirs[x] && n <= MAX_DEPTH + 2; x = t.dirs[x].parent) n++; return n; };
  /** Liegt d in (oder ist) Ordner anc? */
  function inside(t, d, anc) {
    for (let x = d, n = 0; x && n < 100; x = t.dirs[x] && t.dirs[x].parent, n++) if (x === anc) return true;
    return false;
  }
  /** Tiefe des Teilbaums unter d (d selbst = 1) */
  function height(t, d) {
    const kids = Object.values(t.dirs).filter((x) => x.parent === d);
    return 1 + (kids.length ? Math.max(...kids.map((k) => height(t, k.id))) : 0);
  }
  const info = (d) => ({ id: d.id, name: d.name, parent: d.parent || null, createdAt: d.createdAt, ...(d.curriculum ? { curriculum: d.curriculum } : {}) });

  /** Gibt es den Ordner (für Gruppenordner und neue Präsentationen)? */
  const has = (tid, d) => !!target(of(loadAll(), tid), d);
  /** Ordner der Präsentationen einer Lehrkraft: { surveyId: dirId } (nur vorhandene Ordner) */
  function places(tid) {
    const t = of(loadAll(), tid);
    const out = {};
    for (const [sid, d] of Object.entries(t.place)) if (t.dirs[d]) out[sid] = d;
    return out;
  }
  /** Neue Präsentation in Ordner d legen (ungültiger Ordner = oberste Ebene) */
  function place(tid, sid, d) {
    const all = loadAll();
    const t = of(all, tid);
    if (target(t, d)) { t.place[sid] = d; save(all); }
  }
  /** Präsentation gelöscht: Eintrag weg */
  function unplace(tid, sid) {
    const all = loadAll();
    if (all[tid] && all[tid].place && all[tid].place[sid]) { delete all[tid].place[sid]; save(all); }
  }
  function removeTeacher(tid) {
    const all = loadAll();
    if (all[tid]) { delete all[tid]; save(all); }
  }

  route('GET', '/api/dirs', auth((req, res, { teacher }) => {
    const t = of(loadAll(), teacher.id);
    send(res, 200, Object.values(t.dirs).map(info));
  }));
  route('POST', '/api/dirs', auth((req, res, { teacher, body }) => {
    const name = str(body.name, 60);
    if (!name) return send(res, 400, { error: 'Bitte einen Namen für den Ordner angeben.' });
    const all = loadAll();
    const t = of(all, teacher.id);
    const parent = target(t, body.parent);
    if (parent === undefined) return send(res, 404, { error: 'Den übergeordneten Ordner gibt es nicht (mehr).' });
    if (Object.keys(t.dirs).length >= MAX_DIRS) return send(res, 400, { error: `Höchstens ${MAX_DIRS} Ordner.` });
    if (depth(t, parent) >= MAX_DEPTH) return send(res, 400, { error: `Höchstens ${MAX_DEPTH} Ebenen.` });
    const cur = Curriculum.folder(body.curriculum); // Fach, Klasse, Kompetenzen (public/curriculum.js)
    const d = { id: id(6), name, parent, createdAt: Date.now(), ...(cur ? { curriculum: cur } : {}) };
    t.dirs[d.id] = d;
    save(all);
    send(res, 200, info(d));
  }));
  route('PUT', '/api/dirs/:id', auth((req, res, { teacher, params, body }) => {
    const all = loadAll();
    const t = of(all, teacher.id);
    const d = t.dirs[params.id];
    if (!d) return send(res, 404, { error: 'Ordner nicht gefunden' });
    if (body.name != null) { const n = str(body.name, 60); if (!n) return send(res, 400, { error: 'Bitte einen Namen angeben.' }); d.name = n; }
    if (body.curriculum !== undefined) { const cur = Curriculum.folder(body.curriculum); if (cur) d.curriculum = cur; else delete d.curriculum; }
    save(all);
    send(res, 200, info(d));
  }));
  /** Struktur Fach > Stufe > Oberthema anlegen oder ergänzen (Curriculum.plan) → { base, path, made, topics } */
  function structure(tid, c, topics, gradeName, root = null) {
    const all = loadAll(), t = of(all, tid), list = Array.isArray(topics) ? topics.slice(0, 60) : [];
    const P = Curriculum.plan(Object.values(t.dirs), c, list, str(gradeName, 60), target(t, root));
    const fail = (error) => { throw Object.assign(new Error(error), { status: 400 }); };
    if (!P) fail('Bitte ein Fach angeben.');
    if (Object.keys(t.dirs).length + P.add.length > MAX_DIRS) fail(`Höchstens ${MAX_DIRS} Ordner.`);
    const ids = new Map(P.add.map((d) => [d.id, id(6)])), real = (x) => ids.get(x) || x;
    for (const d of P.add) t.dirs[real(d.id)] = { id: real(d.id), name: d.name, parent: d.parent ? real(d.parent) : null, createdAt: Date.now(), ...(d.curriculum ? { curriculum: d.curriculum } : {}) };
    if (P.add.some((d) => depth(t, real(d.id)) > MAX_DEPTH)) { for (const d of P.add) delete t.dirs[real(d.id)]; fail(`Höchstens ${MAX_DEPTH} Ebenen.`); }
    for (const d of P.set) t.dirs[d.id].curriculum = d.curriculum;
    if (P.add.length || P.set.length) save(all);
    const names = [];
    for (let d = t.dirs[real(P.base.id)]; d && names.length < 50; d = t.dirs[d.parent]) names.unshift(d.name);
    return { base: real(P.base.id), path: names, made: P.add.length, topics: P.topics.map((x) => ({ id: real(x.dir.id), name: x.dir.name, made: x.made, goals: x.goals })) };
  }
  route('POST', '/api/dirs/structure', auth((req, res, { teacher, body }) => {
    let r;
    try { r = structure(teacher.id, body.curriculum, body.topics, body.gradeName, body.root); } catch (e) { if (e.status) return send(res, e.status, { error: e.message }); throw e; }
    send(res, 200, r);
  }));
  /** Passender vorhandener Ordner für neues Material der KI, sonst null */
  const fitting = (tid, c) => Curriculum.place(Object.values(of(loadAll(), tid).dirs), c)?.id || null;
  // Löschen: Inhalt rückt eine Ebene höher
  route('DELETE', '/api/dirs/:id', auth((req, res, { teacher, params }) => {
    const all = loadAll();
    const t = of(all, teacher.id);
    const d = t.dirs[params.id];
    if (!d) return send(res, 404, { error: 'Ordner nicht gefunden' });
    const up = d.parent || null;
    for (const x of Object.values(t.dirs)) if (x.parent === d.id) x.parent = up;
    for (const [sid, p] of Object.entries(t.place)) if (p === d.id) { if (up) t.place[sid] = up; else delete t.place[sid]; }
    delete t.dirs[d.id];
    save(all);
    app.folderParents(teacher.id, d.id, up);
    send(res, 200, { ok: true, parent: up });
  }));
  // Verschieben (auch mehrere auf einmal): { to, surveys: [id], dirs: [id], folders: [id] }
  route('POST', '/api/dirs/move', auth((req, res, { teacher, body }) => {
    const all = loadAll();
    const t = of(all, teacher.id);
    const to = target(t, body.to);
    if (to === undefined) return send(res, 404, { error: 'Den Zielordner gibt es nicht (mehr).' });
    const list = (v) => (Array.isArray(v) ? v.slice(0, 500).map(String).filter((x) => ID_RE.test(x)) : []);
    const sids = list(body.surveys), dids = list(body.dirs), fids = list(body.folders);
    for (const did of dids) {
      if (!t.dirs[did]) return send(res, 404, { error: 'Ordner nicht gefunden' });
      if (to && inside(t, to, did)) return send(res, 400, { error: `„${t.dirs[did].name}“ kann nicht in sich selbst verschoben werden.` });
      if (depth(t, to) + height(t, did) > MAX_DEPTH) return send(res, 400, { error: `Höchstens ${MAX_DEPTH} Ebenen.` });
    }
    // Präsentationen: eigene und gemeinsam bearbeitete (die Zuordnung gilt nur für diese Lehrkraft)
    const own = app.loadSurveys(teacher.id);
    const mine = (sid) => (own[sid] && !own[sid].folder) || app.sharedWithIds(teacher.id).has(sid);
    if (sids.some((sid) => !mine(sid))) return send(res, 404, { error: 'Präsentation nicht gefunden' });
    if (fids.length && !app.moveFolders(teacher.id, fids, to)) return send(res, 404, { error: 'Gruppenordner nicht gefunden' });
    for (const did of dids) t.dirs[did].parent = to;
    for (const sid of sids) { if (to) t.place[sid] = to; else delete t.place[sid]; }
    save(all);
    send(res, 200, { ok: true });
  }));

  /** Fach, Klasse und Kompetenzen eines Ordners samt allem, was er von oben erbt */
  const curriculum = (tid, d) => Curriculum.ofDir(Object.values(of(loadAll(), tid).dirs), d);
  /** Ganze Ordnung eines Kontos (localorgs.js) */
  const dump = (tid) => ({ dirs: Object.values(of(loadAll(), tid).dirs).map(info), map: places(tid) });
  return { has, structure, fitting, curriculum, places, place, unplace, removeTeacher, dump };
};
