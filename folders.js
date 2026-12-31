'use strict';
/*
 * Gruppenordner (früher „Schülerordner“): Lehrkräfte erlauben Schülergruppen, selbst Präsentationen/Präsentationen zu erstellen.
 *
 * - Die Lehrkraft legt einen Ordner an und gibt ihn per QR-Code frei (Link /teacher#/f/<token>, der Token
 *   steht hinter # und landet so in keinem Server-Protokoll).
 * - Schülergruppen legen dort ohne Konto eine Präsentation an (Namen der Gruppe, mind. 2 Buchstaben) und bekommen
 *   einen 4-stelligen Code (Buchstaben + Ziffern). Mit QR-Code + Code kommen sie später wieder an ihre Präsentation.
 * - Ein Gerät merkt sich bis zu 8 Präsentationen 30 Tage lang (auch aus Ordnern verschiedener Lehrkräfte).
 * - Eine Gruppe sieht nur ihre eigene Präsentation: bearbeiten, präsentieren (als Host), nichts sonst.
 *   Die Lehrkraft sieht alle Präsentationen des Ordners. Ist die Freigabe beendet, kommt keine Gruppe mehr hinein.
 * - Die Präsentationen liegen im Konto der ‹Lehrkraft› (Felder folder, group, pupilCode).
 * - Gruppenordner stehen im Ordnerbaum der Lehrkraft (dirs.js): Feld parent = Ordner-ID oder null (oberste Ebene).
 */
const path = require('path');
const crypto = require('crypto');
const Curriculum = require('./public/curriculum');

const CODE_ABC = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // ohne I, O, 0, 1 (verwechselbar)
const CODE_RE = /^[A-HJ-NP-Z2-9]{4}$/;
const TOKEN_RE = /^[a-f0-9]{16}$/;
const PUPIL_COOKIE = 'ms_pupil';
const TEMP_COOKIE = 'ms_pupil_session';
const PUPIL_DAYS = 30; // so lange merkt sich ein Gerät eine Präsentation – danach wieder mit Code
const PUPIL_MAX = 8; // so viele Präsentationen merkt sich ein Gerät (z. B. bei verschiedenen Lehrkräften)
const MAX_FOLDERS = 50;
const MAX_IN_FOLDER = 150;

module.exports = function folders(app) {
  const { route, auth, send, str, id, sign, safeEqual, limited, clientIp, parseCookies, isHttps } = app;
  const FILE = path.join(app.DATA, 'folders.json');
  const load = () => app.readJson(FILE, {}, { backup: true });
  const save = (all) => app.writeJson(FILE, all, { backup: true });
  const byToken = (token) => (TOKEN_RE.test(String(token || '')) ? Object.values(load()).find((f) => f.token === token) || null : null);

  /** Namen der Gruppe: Buchstaben und Leerzeichen (auch - ' , & .), mindestens 2 Buchstaben */
  function cleanGroup(v) {
    const g = String(v == null ? '' : v).normalize('NFC').replace(/\s+/g, ' ').trim().slice(0, 80);
    if (!/^[\p{L}\p{M} '’,&.-]+$/u.test(g)) return '';
    return (g.match(/\p{L}/gu) || []).length >= 2 ? g : '';
  }
  function newCode(taken) {
    let c;
    do { c = Array.from(crypto.randomBytes(4), (b) => CODE_ABC[b % CODE_ABC.length]).join(''); }
    while (!/[A-Z]/.test(c) || !/[2-9]/.test(c) || taken.has(c)); // immer Buchstaben UND Ziffern
    return c;
  }
  const inFolder = (tid, fid) => Object.values(app.loadSurveys(tid)).filter((s) => s.folder === fid);

  // ---------------------------------------------------------------- Schüler-Zugang
  // Ein Cookie merkt sich bis zu 8 Präsentationen (auch aus Ordnern verschiedener Lehrkräfte), jede 30 Tage lang.
  // Eintrag: tid.fid.sid.ablauf.signatur – jeder Eintrag gilt nur für genau diese eine Präsentation.
  const pupilSig = (tid, fid, sid, exp, cookie) => sign(`${cookie === TEMP_COOKIE ? 'temporary' : 'pupil'}.${tid}.${fid}.${sid}.${exp}`);
  function addCookie(res, c) {
    const prev = res.getHeader('Set-Cookie');
    res.setHeader('Set-Cookie', [...(Array.isArray(prev) ? prev : prev ? [prev] : []).filter((x) => !x.startsWith(c.split('=')[0] + '=')), c]);
  }
  /** Signierte, nicht abgelaufene Einträge aus dem Cookie (ohne Prüfung von Ordner/Präsentation) */
  function readGrants(req, cookie) {
    const raw = parseCookies(req)[cookie];
    if (!raw) return [];
    const now = Date.now();
    return raw.split('~').slice(0, PUPIL_MAX * 2).map((e) => {
      const [tid, fid, sid, exp, sig] = e.split('.');
      if (!tid || !fid || !sid || !sig || !(Number(exp) > now) || !safeEqual(sig, pupilSig(tid, fid, sid, exp, cookie))) return null;
      return { tid, fid, sid, exp: Number(exp), remember: cookie === PUPIL_COOKIE };
    }).filter(Boolean);
  }
  function grants(req) {
    return [...readGrants(req, TEMP_COOKIE), ...readGrants(req, PUPIL_COOKIE)]
      .sort((a, b) => b.exp - a.exp).slice(0, PUPIL_MAX);
  }
  function writeGrants(req, res, list) {
    list = list.slice(0, PUPIL_MAX);
    for (const cookie of [PUPIL_COOKIE, TEMP_COOKIE]) {
      const entries = list.filter(g => g.remember === (cookie === PUPIL_COOKIE));
      if (entries.length || parseCookies(req)[cookie]) writeCookie(req, res, entries, cookie);
    }
  }
  function writeCookie(req, res, list, cookie) {
    const v = list.slice(0, PUPIL_MAX).map((g) => `${g.tid}.${g.fid}.${g.sid}.${g.exp}.${pupilSig(g.tid, g.fid, g.sid, g.exp, cookie)}`).join('~');
    const age = !v ? '; Max-Age=0' : cookie === TEMP_COOKIE ? '' : '; Max-Age=' + Math.max(0, Math.ceil((list[0].exp - Date.now()) / 1000));
    addCookie(res, `${cookie}=${v}; Path=/; HttpOnly; SameSite=Lax${age}` + (isHttps(req) ? '; Secure' : ''));
  }
  /** Präsentation merken (neueste zuerst, gleiche Präsentation nur einmal, Ablauf neu ab heute) */
  function addPupil(req, res, tid, fid, sid, remember) {
    const g = { tid, fid, sid, remember, exp: Date.now() + PUPIL_DAYS * 86400e3 };
    writeGrants(req, res, [g, ...grants(req).filter((x) => x.sid !== sid)]);
    return g;
  }
  /** Gültige Zugänge dieses Geräts: [{ tid, fid, sid, exp, group, code, title, folder, teacher }] – Ordner zu/gelöscht oder Präsentation weg = nicht dabei */
  function pupilsOf(req) {
    const list = grants(req);
    if (!list.length) return [];
    const folders = load();
    const out = [];
    for (const g of list) {
      const f = folders[g.fid];
      const t = app.teachers()[g.tid];
      if (!f || f.tid !== g.tid || !f.open || !t) continue;
      const s = app.loadSurveys(g.tid)[g.sid];
      if (!s || s.folder !== g.fid) continue;
      out.push({ ...g, group: s.group, code: s.pupilCode, title: s.title, folder: f, teacher: t.name });
    }
    return out;
  }

  // Einstieg über den QR-Code: Ordner zeigen, neue Präsentation anlegen oder mit Code weitermachen
  route('GET', '/api/f/:token', (req, res, { params }) => {
    if (limited('fold:' + clientIp(req), 300, 600e3)) return send(res, 429, { error: 'Zu viele Anfragen. Bitte kurz warten.' });
    const f = byToken(params.token);
    if (!f || !app.teachers()[f.tid]) return send(res, 404, { error: 'Diesen Ordner gibt es nicht (mehr).' });
    res._words = app.wordsOf(f.tid);
    if (!f.open) return send(res, 403, { error: 'Dieser Ordner ist gerade nicht freigegeben. Bitte bei der ‹Lehrkraft› nachfragen.' });
    send(res, 200, { name: f.name, words: app.wordsOf(f.tid), schoolName: app.config.schoolName });
  });
  route('POST', '/api/f/:token/new', (req, res, { params, body }) => {
    const f = byToken(params.token);
    if (!f || !f.open || !app.teachers()[f.tid]) return send(res, 404, { error: 'Dieser Ordner ist nicht (mehr) freigegeben.' });
    if (limited('fnew:' + clientIp(req), 30, 3600e3) || limited('fnewf:' + f.id, 200, 3600e3)) return send(res, 429, { error: 'Zu viele neue Präsentationen in kurzer Zeit. Bitte später erneut.' });
    res._words = app.wordsOf(f.tid);
    const group = cleanGroup(body.group);
    if (!group) return send(res, 400, { error: 'Bitte eure Namen eingeben (mindestens 2 Buchstaben, nur Buchstaben und Leerzeichen).' });
    const all = app.loadSurveys(f.tid);
    const mine = Object.values(all).filter((s) => s.folder === f.id);
    if (mine.length >= MAX_IN_FOLDER) return send(res, 400, { error: 'Der Ordner ist voll. Bitte bei der ‹Lehrkraft› melden.' });
    if (Object.keys(all).length >= 500) return send(res, 400, { error: 'Das Konto der ‹Lehrkraft› ist voll. Bitte bei der ‹Lehrkraft› melden.' });
    const code = newCode(new Set(mine.map((s) => s.pupilCode)));
    const s = { ...app.cleanSurvey({ title: 'Neue Präsentation', questions: [{ type: 'content', layout: 'title', title: '' }] }),
      id: id(6), folder: f.id, group, pupilCode: code, createdAt: Date.now(), updatedAt: Date.now() };
    all[s.id] = s;
    app.saveSurveys(f.tid, all);
    addPupil(req, res, f.tid, f.id, s.id, body.remember === true);
    send(res, 200, { code, surveyId: s.id, group });
  });
  route('POST', '/api/f/:token/login', (req, res, { params, body }) => {
    // Bremse gegen Durchprobieren der Codes: pro Gerät und pro Ordner
    if (limited('fcode:' + clientIp(req), 20, 600e3)) return send(res, 429, { error: 'Zu viele Versuche. Bitte in 10 Minuten erneut.' });
    const f = byToken(params.token);
    if (!f || !f.open || !app.teachers()[f.tid]) return send(res, 404, { error: 'Dieser Ordner ist nicht (mehr) freigegeben.' });
    if (limited('fcodef:' + f.id, 300, 600e3)) return send(res, 429, { error: 'Zu viele Versuche. Bitte in 10 Minuten erneut.' });
    const norm = str(body.code, 12).toUpperCase().replace(/[\s-]/g, '');
    const s = CODE_RE.test(norm) ? inFolder(f.tid, f.id).find((x) => x.pupilCode === norm) : null;
    if (!s) return send(res, 404, { error: 'Diesen Code gibt es in diesem Ordner nicht. Bitte genau prüfen.' });
    addPupil(req, res, f.tid, f.id, s.id, body.remember === true);
    send(res, 200, { code: s.pupilCode, surveyId: s.id, group: s.group });
  });
  // Auf diesem Gerät vergessen: eine Präsentation (surveyId) oder alle
  route('POST', '/api/pupil/logout', (req, res, { body }) => {
    const sid = str(body.surveyId, 24);
    writeGrants(req, res, sid ? grants(req).filter((g) => g.sid !== sid) : []);
    send(res, 200, { ok: true });
  });

  // ---------------------------------------------------------------- QuizE-App: dauerhafter Zugang als Kachel
  // Die App merkt sich Schülerpräsentationen ohne Ablauf (das Cookie gilt nur 30 Tage, höchstens 8 Einträge).
  // Schlüssel: p1.<tid>.<fid>.<sid>.<code-tag>.<signatur> – gilt, solange der Ordner freigegeben ist, die Präsentation
  // darin liegt und ihr Code gleich ist. Die Lehrkraft behält also die Kontrolle wie beim Cookie.
  const codeTag = (code) => sign('pupil-code.' + code).slice(0, 12);
  const appKeySig = (tid, fid, sid, tag) => sign(`pupil-app.${tid}.${fid}.${sid}.${tag}`);
  const appKey = (g) => { const tag = codeTag(g.code); return ['p1', g.tid, g.fid, g.sid, tag, appKeySig(g.tid, g.fid, g.sid, tag)].join('.'); };
  /** Schlüssel prüfen → { tid, fid, sid, s, f } | { error, status } */
  function checkAppKey(key) {
    const parts = (typeof key === 'string' ? key : '').slice(0, 300).split('.');
    const [v, tid, fid, sid, tag, sig] = parts;
    if (parts.length !== 6 || v !== 'p1' || !tid || !fid || !sid || !tag || !sig || !safeEqual(sig, appKeySig(tid, fid, sid, tag))) return { status: 400, error: 'Ungültiger Zugang.' };
    const f = load()[fid];
    const s = f && f.tid === tid && app.teachers()[tid] ? app.loadSurveys(tid)[sid] : null;
    if (!f || !f.open || !s || s.folder !== fid || !safeEqual(tag, codeTag(s.pupilCode))) return { status: 410, error: 'Diese Präsentation ist nicht mehr freigegeben. Bitte bei der ‹Lehrkraft› nachfragen.', words: app.teachers()[tid] ? app.wordsOf(tid) : undefined };
    return { tid, fid, sid, s, f };
  }
  const tile = (g) => ({ key: appKey(g), surveyId: g.sid, title: g.title, group: g.group, folder: g.folder.name, teacher: g.teacher });
  // Schlüssel für alle Präsentationen, die dieses Gerät gerade (per Cookie) öffnen darf
  route('POST', '/api/pupil/app-keys', (req, res) => {
    if (limited('pkeys:' + clientIp(req), 120, 600e3)) return send(res, 429, { error: 'Zu viele Anfragen. Bitte kurz warten.' });
    send(res, 200, { items: pupilsOf(req).filter(g => g.remember).map(tile) });
  });
  // Kachel in der App angetippt: Schlüssel gegen ein frisches Cookie tauschen
  route('POST', '/api/pupil/resume', (req, res, { body }) => {
    if (limited('presume:' + clientIp(req), 60, 600e3)) return send(res, 429, { error: 'Zu viele Versuche. Bitte in 10 Minuten erneut.' });
    const r = checkAppKey(body.key);
    if (r.words) res._words = r.words;
    if (r.error) return send(res, r.status, { error: r.error, gone: r.status === 410 });
    addPupil(req, res, r.tid, r.fid, r.sid, true);
    const t = app.teachers()[r.tid];
    send(res, 200, { surveyId: r.sid, title: r.s.title, group: r.s.group, folder: r.f.name, teacher: t ? t.name : '' });
  });

  // ---------------------------------------------------------------- Lehrkraft: Ordner verwalten
  const mineOnly = (teacher, fid) => { const f = load()[fid]; return f && f.tid === teacher.id ? f : null; };
  const info = (f) => ({ id: f.id, name: f.name, token: f.token, open: !!f.open, parent: f.parent && app.dirOk(f.tid, f.parent) ? f.parent : null, createdAt: f.createdAt, count: inFolder(f.tid, f.id).length, ...(f.curriculum ? { curriculum: f.curriculum } : {}) });
  route('GET', '/api/folders', auth((req, res, { teacher }) => {
    const list = Object.values(load()).filter((f) => f.tid === teacher.id).sort((a, b) => b.createdAt - a.createdAt);
    const surveys = Object.values(app.loadSurveys(teacher.id));
    send(res, 200, list.map((f) => ({ ...info(f), count: surveys.filter((s) => s.folder === f.id).length })));
  }));
  route('POST', '/api/folders', auth((req, res, { teacher, body }) => {
    const name = str(body.name, 60);
    if (!name) return send(res, 400, { error: 'Bitte einen Namen für den Ordner angeben (z. B. „7b Referate“).' });
    const parent = body.parent ? String(body.parent) : null;
    if (parent && !app.dirOk(teacher.id, parent)) return send(res, 404, { error: 'Den übergeordneten Ordner gibt es nicht (mehr).' });
    const all = load();
    if (Object.values(all).filter((f) => f.tid === teacher.id).length >= MAX_FOLDERS) return send(res, 400, { error: `Höchstens ${MAX_FOLDERS} Ordner.` });
    let token;
    do { token = id(8); } while (Object.values(all).some((f) => f.token === token));
    const cur = Curriculum.clean(body.curriculum);
    const f = { id: id(6), tid: teacher.id, name, token, open: true, parent, createdAt: Date.now(), ...(cur ? { curriculum: cur } : {}) };
    all[f.id] = f;
    save(all);
    send(res, 200, info(f));
  }));
  route('POST', '/api/folders/:id/groups/:sid', auth((req, res, { teacher, params, body }) => {
    const f = mineOnly(teacher, params.id);
    const all = app.loadSurveys(teacher.id);
    const s = all[params.sid];
    if (!f || !s || s.folder !== f.id) return send(res, 404, { error: 'Gruppe nicht gefunden.' });
    const groups = Object.values(all).filter((x) => x.folder === f.id);
    const group = body.action === 'neutralName' ? app.neutralName(groups.map((x) => x.group)) : cleanGroup(body.name);
    if (!group) return send(res, 400, { error: 'Bitte einen Gruppennamen mit mindestens zwei Buchstaben eingeben.' });
    if (groups.some((x) => x !== s && x.group.toLowerCase() === group.toLowerCase())) return send(res, 409, { error: 'Dieser Gruppenname ist schon vergeben.' });
    s.group = group;
    app.saveSurveys(teacher.id, all);
    app.groupChanged(teacher.id, s.id, group);
    send(res, 200, { group });
  }));
  route('GET', '/api/folders/:id', auth((req, res, { teacher, params }) => {
    const f = mineOnly(teacher, params.id);
    if (!f) return send(res, 404, { error: 'Ordner nicht gefunden' });
    const surveys = inFolder(teacher.id, f.id).sort((a, b) => b.updatedAt - a.updatedAt).map((s) => ({
      id: s.id, title: s.title, group: s.group, code: s.pupilCode, count: s.questions.length, createdAt: s.createdAt || 0, updatedAt: s.updatedAt, theme: s.theme || 'violett',
      slides: s.questions.filter((q) => q.type === 'content' || q.type === 'video').length,
      types: [...new Set(s.questions.map((q) => q.type))], quiz: s.questions.some((q) => app.scored(q)), first: s.questions[0] || null, ...(s.levels ? { levels: [0, 1, 2, 3].map((l) => s.questions.filter((q) => q.lvl === l).length), levelQs: [0, 1, 2, 3].map((l) => s.questions.filter((q) => q.lvl === l && q.type !== 'content' && q.type !== 'video').length) } : {}),
    }));
    send(res, 200, { ...info(f), surveys });
  }));
  // Sicherung wiederherstellen: Präsentation einer Gruppe zurück in einen eigenen Gruppenordner
  // (Gruppe bleibt; der Code bleibt, wenn er in diesem Ordner noch frei ist – sonst ein neuer)
  route('POST', '/api/folders/:id/restore', auth(async (req, res, { teacher, params, body }) => {
    if (!mineOnly(teacher, params.id)) return send(res, 404, { error: 'Ordner nicht gefunden' });
    const src = body.survey && typeof body.survey === 'object' && !Array.isArray(body.survey) ? body.survey : {};
    const warnings = await app.absorbMedia(src);
    const all = app.loadSurveys(teacher.id); // nach dem Laden der Bilder neu lesen
    const mine = Object.values(all).filter((x) => x.folder === params.id);
    if (mine.length >= MAX_IN_FOLDER) return send(res, 400, { error: 'Der Ordner ist voll.' });
    if (Object.keys(all).length >= 500) return send(res, 400, { error: 'Zu viele Präsentationen.' });
    const taken = new Set(mine.map((x) => x.pupilCode));
    const want = str(body.code, 12).toUpperCase();
    const code = CODE_RE.test(want) && !taken.has(want) ? want : newCode(taken);
    const s = { ...app.cleanSurvey(src), id: id(6), folder: params.id, group: cleanGroup(body.group) || 'Gruppe', pupilCode: code, createdAt: Date.now(), updatedAt: Date.now() };
    all[s.id] = s;
    app.saveSurveys(teacher.id, all);
    send(res, 200, { id: s.id, group: s.group, code, ...(warnings.length ? { warnings } : {}) });
  }), { limit: 40 * 1024 * 1024 });
  route('PUT', '/api/folders/:id', auth((req, res, { teacher, params, body }) => {
    const all = load();
    const f = all[params.id];
    if (!f || f.tid !== teacher.id) return send(res, 404, { error: 'Ordner nicht gefunden' });
    if (body.name != null) { const n = str(body.name, 60); if (!n) return send(res, 400, { error: 'Bitte einen Namen angeben.' }); f.name = n; }
    if (body.curriculum !== undefined) { const cur = Curriculum.clean(body.curriculum); if (cur) f.curriculum = cur; else delete f.curriculum; }
    if (body.open != null) f.open = !!body.open;
    if (body.newLink) { let t; do { t = id(8); } while (Object.values(all).some((x) => x.token === t)); f.token = t; } // alter QR-Code wird ungültig
    save(all);
    send(res, 200, info(f));
  }));
  route('DELETE', '/api/folders/:id', auth((req, res, { teacher, params }) => {
    const all = load();
    const f = all[params.id];
    if (!f || f.tid !== teacher.id) return send(res, 404, { error: 'Ordner nicht gefunden' });
    const surveys = app.loadSurveys(teacher.id);
    const gone = Object.values(surveys).filter((s) => s.folder === f.id).map((s) => s.id);
    for (const sid of gone) delete surveys[sid];
    app.saveSurveys(teacher.id, surveys);
    for (const sid of gone) app.surveyGone(teacher.id, sid);
    delete all[f.id];
    save(all);
    send(res, 200, { ok: true });
  }));

  /** Konto gelöscht: seine Ordner mit entfernen */
  function removeTeacher(tid) {
    const all = load();
    let changed = false;
    for (const f of Object.values(all)) if (f.tid === tid) { delete all[f.id]; changed = true; }
    if (changed) save(all);
  }

  /** Ordnerbaum: Gruppenordner fids in Ordner to (null = oberste Ebene) – false, wenn einer nicht dieser Lehrkraft gehört */
  function moveFolders(tid, fids, to) {
    const all = load();
    if (fids.some((fid) => !all[fid] || all[fid].tid !== tid)) return false;
    for (const fid of fids) all[fid].parent = to || null;
    save(all);
    return true;
  }
  /** Ordner gelöscht: seine Gruppenordner rücken eine Ebene höher */
  function reparent(tid, from, to) {
    const all = load();
    let changed = false;
    for (const f of Object.values(all)) if (f.tid === tid && f.parent === from) { f.parent = to || null; changed = true; }
    if (changed) save(all);
  }

  /** Gruppenordner eines Kontos (localorgs.js) */
  const dump = (tid) => Object.values(load()).filter((f) => f.tid === tid).map((f) => ({ id: f.id, name: f.name, parent: f.parent || null }));
  return { dump, pupilsOf, cleanGroup, removeTeacher, moveFolders, reparent, CODE_RE, PUPIL_DAYS };
};
