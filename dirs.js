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
  const info = (d) => ({ id: d.id, name: d.name, parent: d.parent || null, createdAt: d.createdAt });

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
    const d = { id: id(6), name, parent, createdAt: Date.now() };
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
    save(all);
    send(res, 200, info(d));
  }));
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

  return { has, places, place, unplace, removeTeacher };
};
