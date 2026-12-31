'use strict';
/*
 * Einsammeln per QR-Code: Alle geben ihre Präsentation ab, die Lehrkraft bekommt eine Kopie.
 *
 * - Die Lehrkraft startet in der Übersicht („+“) und legt fest, in welchen Ordner die Kopien kommen. Es entsteht ein
 *   6-stelliger Code wie bei Sitzungen (derselbe QR-Code https://schule/123456).
 * - Wer abgibt, braucht kein Konto: Name der Präsentation, eigener Name, Senden. Das Original bleibt beim Absender.
 * - Jede Abgabe ist danach eine eigene Präsentation der Lehrkraft mit dem Titel „Titel (Name)“.
 * - Gibt dasselbe Gerät dieselbe Präsentation noch einmal ab, ersetzt sie die vorige Kopie. Hat die Lehrkraft
 *   die Kopie inzwischen geändert, bleibt diese erhalten und die neue Abgabe kommt als weitere Kopie dazu.
 * - Läuft höchstens 24 Stunden (data/collects.json, übersteht Neustarts). Danach sind Code und Namensliste gelöscht,
 *   die Kopien bleiben.
 *
 * Außerdem (/api/device): Wer ohne Anmeldung gebaut hat und sich dann anmeldet, übernimmt das Gebaute ins eigene Konto.
 * Die angemeldete Seite holt einen Einmal-Schlüssel (nur im Arbeitsspeicher, 10 Minuten), damit lädt der Browser bzw. die
 * Startseite der App hoch. Noch einmal übernehmen aktualisiert die eigene Fassung, solange sie im Konto unverändert ist.
 */
const path = require('path');
const crypto = require('crypto');

const KEEP_MS = 24 * 3600e3;
const MAX_OPEN = 5; // gleichzeitig je Lehrkraft
const MAX_ITEMS = 200; // Abgaben je Sammlung
const MAX_BYTES = 25 * 1024 * 1024;
const SLOTS = 10; // so viele Abgaben liegen gleichzeitig im Arbeitsspeicher, weitere warten

module.exports = function collect(app) {
  const { codes, joinKey, route, auth, send, str, id, limited, clientIp, httpError, sseOpen, sseSend, sseAll } = app;
  const FILE = path.join(app.DATA, 'collects.json');
  const all = new Map(); // code -> Sammlung
  const clients = new Map(); // code -> offene Host-Ansichten
  for (const c of app.readJson(FILE, [], { lenient: true })) if (c && c.code && c.endsAt > Date.now() && Array.isArray(c.items)) all.set(c.code, c);
  const save = () => app.writeJson(FILE, [...all.values()]);
  const mine = (teacher, code) => { const c = all.get(code); return c && teacher && c.teacherId === teacher.id ? c : null; };

  /** Ordner kann inzwischen gelöscht sein – dann steht hier null (oberste Ebene) */
  const dirOf = (c) => (c.dir && app.dirs.has(c.teacherId, c.dir) ? c.dir : null);
  const state = (c) => ({
    code: c.code, joinKey: joinKey(c.code), dir: dirOf(c), createdAt: c.createdAt, endsAt: c.endsAt, now: Date.now(),
    items: c.items.map(({ sid, name, title, count, at, again }) => ({ sid, name, title, count, at, ...(again ? { again } : {}) })),
  });
  const push = (c) => sseAll(clients.get(c.code) || [], state(c));
  function end(c) {
    all.delete(c.code);
    for (const r of clients.get(c.code) || []) { sseSend(r, { ended: true, items: c.items.length, dir: dirOf(c) }); r.end(); }
    clients.delete(c.code);
  }
  setInterval(() => {
    const old = [...all.values()].filter((c) => c.endsAt <= Date.now());
    if (old.length) { old.forEach(end); save(); }
  }, 60e3).unref();
  setInterval(() => { for (const set of clients.values()) for (const r of set) r.write('event: ping\ndata: 1\n\n'); }, 25e3).unref();

  // ------------------------------------------------------------ Lehrkraft
  route('POST', '/api/collects', auth((req, res, { teacher, body }) => {
    const dir = body.dir ? str(body.dir, 24) : null;
    if (dir && !app.dirs.has(teacher.id, dir)) return send(res, 404, { error: 'Den gewählten Ordner gibt es nicht (mehr).' });
    if ([...all.values()].filter((c) => c.teacherId === teacher.id).length >= MAX_OPEN) return send(res, 400, { error: `Du sammelst schon ${MAX_OPEN}-mal gleichzeitig ein. Bitte eine Sammlung beenden.` });
    const now = Date.now();
    const c = { code: app.newCode(), teacherId: teacher.id, dir, createdAt: now, endsAt: now + KEEP_MS, items: [] };
    all.set(c.code, c);
    save();
    send(res, 200, { code: c.code });
  }));
  route('GET', '/api/collects', auth((req, res, { teacher }) => {
    send(res, 200, [...all.values()].filter((c) => c.teacherId === teacher.id).sort((a, b) => b.createdAt - a.createdAt)
      .map((c) => ({ code: c.code, dir: dirOf(c), createdAt: c.createdAt, endsAt: c.endsAt, count: c.items.length })));
  }));
  route('GET', '/api/collects/:code/stream', (req, res, { teacher, params }) => {
    const c = mine(teacher, params.code);
    if (!c) return send(res, teacher ? 404 : 401, { error: teacher ? 'Diese Sammlung ist beendet.' : 'Bitte anmelden.' });
    sseOpen(res);
    if (!clients.has(c.code)) clients.set(c.code, new Set());
    const set = clients.get(c.code);
    set.add(res);
    codes.trust(clientIp(req), c.code);
    sseSend(res, state(c));
    req.on('close', () => set.delete(res));
  });
  route('POST', '/api/collects/:code/end', auth((req, res, { teacher, params }) => {
    const c = mine(teacher, params.code);
    if (!c) return send(res, 404, { error: 'Diese Sammlung ist schon beendet.' });
    end(c);
    save();
    send(res, 200, { ok: true });
  }));

  // ------------------------------------------------------------ Abgeben (ohne Konto)
  const GONE = 'Hier wird nicht (mehr) eingesammelt. Bitte den Code prüfen.';
  let busy = 0;
  const waiting = [];
  const release = () => { const next = waiting.shift(); if (next) next(); else busy--; };
  /** Vor dem Empfangen: Gibt es die Sammlung? Danach warten, bis Platz im Arbeitsspeicher ist. */
  const guard = (check) => async (req, res, { params }) => {
    if (limited('collect:' + clientIp(req), 600, 3600e3)) throw httpError(429, 'Zu viele Abgaben in kurzer Zeit. Bitte später erneut.');
    check(params);
    if (Number(req.headers['content-length']) > MAX_BYTES) throw httpError(413, 'Die Präsentation ist zu groß (höchstens 25 MB). Bitte weniger oder kleinere Bilder verwenden.');
    if (busy < SLOTS) busy++; else await new Promise((r) => waiting.push(r));
    if (res.destroyed || req.destroyed) { release(); throw httpError(400, 'Abgebrochen'); }
    res.once('close', release);
  };
  /** Nur eingebettete Bilder annehmen: Wer ohne Konto abgibt, darf den Server keine Adressen abrufen lassen */
  function embeddedOnly(questions) {
    let bytes = 0;
    const isData = (x) => typeof x === 'string' && x.startsWith('data:image/');
    const count = (x) => { bytes += Math.floor(x.length * 0.75); return x; };
    const list = questions.slice(0, 320).filter((q) => q && typeof q === 'object' && !Array.isArray(q)).map((q) => {
      const out = { ...q };
      for (const k of ['image', 'image2', 'image2Url', 'bg', 'svg', 'svg2', 'grafik', 'skizze', ...app.IMAGE_LINK_KEYS]) delete out[k];
      for (const k of ['imageData', 'image2Data', 'bgData']) if (isData(out[k])) count(out[k]); else delete out[k];
      if (Array.isArray(out.optionImages)) out.optionImages = out.optionImages.slice(0, 8).map((x) => (isData(x) ? count(x) : ''));
      return out;
    });
    return { list, bytes };
  }
  /** Inhalt vom Gerät prüfen wie beim Import, Bilder ablegen → Präsentation ohne Kennung */
  async function accept(t, src, title, full, device = false) {
    const { list, bytes } = embeddedOnly(src.questions);
    // Dateien nur über den autorisierten Geräte-Import, niemals über einen Sammelcode.
    const files = device && Array.isArray(src.materials) ? src.materials.filter(m => m?.kind === 'file') : [];
    if (files.length && (src.materials.length > 30 || src.rights !== true)) throw httpError(400, 'Dateirechte oder Anzahl prüfen.');
    const uploads = files.map(m => app.uploadedFile(m));
    if (app.quotaLeft(t) < bytes + uploads.reduce((n, x) => n + x.buf.length, 0)) throw httpError(413, full);
    const s = { title, theme: src.theme, design: src.design, qa: src.qa === true, levels: src.levels === true, outline: src.outline, sources: src.sources, misconceptions: src.misconceptions, questions: list,
      materials: (Array.isArray(src.materials) ? src.materials : []).filter((m) => m && m.kind === 'link') };
    if (uploads.length) {
      let i = 0;
      s.materials = src.materials.map(m => m?.kind === 'file' ? { ...app.saveMaterial(t, uploads[i++]), id: m.id, title: m.title } : m);
    }
    await app.absorbMedia(s);
    const clean = app.cleanSurvey(s);
    if (!clean.questions.length) throw httpError(400, 'Die Präsentation ist leer.');
    return clean;
  }
  /** Ins Konto legen: prev (unveränderte frühere Fassung) ersetzen oder neu anlegen */
  function place(t, surveys, clean, prev, newSid, full) {
    if (!prev && Object.keys(surveys).length >= 500) throw httpError(400, full);
    const now = Date.now();
    const s = prev ? { ...clean, id: prev.id, ...app.keepMeta(prev), version: (prev.version || 0) + 1, createdAt: prev.createdAt, updatedAt: now }
      : { ...clean, id: newSid, createdAt: now, updatedAt: now };
    surveys[s.id] = s;
    app.saveSurveys(t.id, surveys);
    if (prev) app.changed(t.id, s.id, s.version);
    return s;
  }
  function keepOlder(t, surveys, older, near) {
    const { shareId, aiUntil, ...rest } = older;
    const s = place(t, surveys, { ...rest, title: older.title.slice(0, 100) + ' (ältere Fassung)' }, null, id(6), 'Dein Konto ist voll (500 Präsentationen).');
    const dir = app.dirs.places(t.id)[near.id];
    if (dir) app.dirs.place(t.id, s.id, dir);
  }
  route('POST', '/api/c/:code/submit', async (req, res, { params, body }) => {
    const c = all.get(params.code);
    const t = c && app.teachers()[c.teacherId];
    if (!t) return send(res, 404, { error: GONE });
    const name = str(body.name, 60).replace(/\s+/g, ' ').trim();
    if (!name) return send(res, 400, { error: 'Bitte deinen Namen eingeben.' });
    const src = body.survey && typeof body.survey === 'object' ? body.survey : {};
    if (!Array.isArray(src.questions) || !src.questions.length) return send(res, 400, { error: 'Die Präsentation ist leer.' });
    const key = /^[a-f0-9]{32}$/.test(body.key || '') ? crypto.createHash('sha256').update(body.key).digest('hex').slice(0, 32) : '';
    const known = () => (key ? c.items.find((x) => x.key === key) : null);
    if (!known() && c.items.length >= MAX_ITEMS) return send(res, 400, { error: `Es sind schon ${MAX_ITEMS} Präsentationen angekommen. Bitte bei der ‹Lehrkraft› melden.` });
    const title = str(body.title, 120) || str(src.title, 120) || 'Ohne Titel';
    const clean = await accept(t, src, `${title.slice(0, 117 - name.length)} (${name})`, 'Der Speicher der ‹Lehrkraft› ist voll. Bitte bei ihr melden.');
    if (all.get(c.code) !== c) return send(res, 404, { error: GONE }); // inzwischen beendet
    const surveys = app.loadSurveys(t.id);
    const old = known(), prev = old && surveys[old.sid];
    const replace = !!prev && (prev.version || 0) === old.ver;
    const s = place(t, surveys, clean, replace ? prev : null, id(6), 'Das Konto der ‹Lehrkraft› ist voll. Bitte bei ihr melden.');
    if (!replace && dirOf(c)) app.dirs.place(t.id, s.id, c.dir);
    const item = { key, sid: s.id, ver: s.version || 0, name, title, count: s.questions.length, at: s.updatedAt, ...(old ? { again: true } : {}) };
    c.items = [item, ...c.items.filter((x) => !(replace && x === old)).map((x) => (x === old ? { ...x, key: '' } : x))];
    save();
    push(c);
    send(res, 200, { ok: true, replaced: replace });
  }, { limit: MAX_BYTES, guard: guard((p) => { if (!all.has(p.code)) throw httpError(404, GONE); }) });

  // ------------------------------------------------------------ Ohne Anmeldung Gebautes ins eigene Konto übernehmen
  const EXPIRED = 'Die Übertragung ist abgelaufen. Bitte noch einmal auf „Hochladen“ tippen.';
  const DEVICE_MS = 10 * 60e3;
  // Gelöschte Präsentationen je Konto { Konto: { Kennung: Zeit } }: Nur was hier steht, räumen andere Geräte beim Abgleich weg.
  // Fehlt etwas aus einem anderen Grund (alte Sicherung eingespielt), bleibt die Kopie auf dem Gerät erhalten.
  const GONE_FILE = path.join(app.DATA, 'deleted.json'), GONE_MAX = 3000;
  const goneAll = () => app.readJson(GONE_FILE, {});
  function setGone(tid, sid, on) {
    const all = goneAll(), mine = { ...all[tid] };
    if (!on && !Object.hasOwn(mine, sid)) return;
    delete mine[sid];
    if (on) mine[sid] = Date.now();
    all[tid] = Object.fromEntries(Object.entries(mine).slice(-GONE_MAX));
    app.writeJson(GONE_FILE, all);
  }
  route('GET', '/api/deleted', auth((req, res, { teacher }) => send(res, 200, { ids: Object.keys(goneAll()[teacher.id] || {}) })));
  const tickets = new Map(); // Einmal-Schlüssel -> { teacherId, total, until, ok: [Kennung], failed: [Meldung] }
  const ticket = (token) => { const x = tickets.get(token); if (x && x.until > Date.now()) return x; tickets.delete(token); return null; };
  const full = (x) => x.ok.length + x.failed.length >= x.total;
  route('POST', '/api/device', auth((req, res, { teacher, body }) => {
    for (const [k, x] of tickets) if (x.until <= Date.now() || x.teacherId === teacher.id) tickets.delete(k); // je Konto nur einer
    const token = crypto.randomBytes(24).toString('hex');
    tickets.set(token, { teacherId: teacher.id, total: Math.max(1, Math.min(200, Math.floor(Number(body.total)) || 1)), until: Date.now() + DEVICE_MS, ok: [], failed: [], sids: {} });
    send(res, 200, { token, serverNow: Date.now() });
  }));
  route('GET', '/api/device/:token', auth((req, res, { teacher, params }) => {
    const x = ticket(params.token);
    if (!x || x.teacherId !== teacher.id) return send(res, 404, { error: EXPIRED });
    send(res, 200, { ok: x.ok, failed: x.failed, sids: x.sids });
  }));
  route('POST', '/api/device/:token', async (req, res, { params, body }) => {
    const x = ticket(params.token), t = x && app.teachers()[x.teacherId];
    if (!t || full(x)) return send(res, 404, { error: EXPIRED });
    if (!/^local_[a-f0-9]{32}$/.test(body.key || '') || x.ok.includes(body.key)) return send(res, 400, { error: 'Ungültige Anfrage.' });
    x.until = Date.now() + DEVICE_MS;
    if (body.failed) { x.failed.push(str(body.failed, 200)); return send(res, 200, { ok: true }); }
    const src = body.survey && typeof body.survey === 'object' ? body.survey : {};
    if (!Array.isArray(src.questions) || !src.questions.length) return send(res, 400, { error: 'Die Präsentation ist leer.' });
    const clean = await accept(t, src, str(body.title, 120) || 'Ohne Titel', 'Der Speicher deines Kontos ist voll.', true);
    if (ticket(params.token) !== x || full(x) || x.ok.includes(body.key)) return send(res, 404, { error: EXPIRED });
    const surveys = app.loadSurveys(t.id);
    // Feste Kennung je Gerät und Präsentation: Geht nur die Antwort verloren, entsteht beim Wiederholen keine zweite
    const sid = crypto.createHash('sha256').update(`${t.id}:device:${body.key}`).digest('hex').slice(0, 12);
    const known = Object.hasOwn(surveys, String(body.sid)) ? surveys[body.sid] : surveys[sid];
    const ver = Number.isInteger(body.ver) ? body.ver : clean.version || 0; // Antwort verloren: gilt als unverändert, solange es die erste Fassung ist
    // Nur bereits verknüpfte eigene Dateien vergleichen. Die Uhrzeit der Übertragung
    // ist kein Hinweis darauf, wann offline zuletzt bearbeitet wurde.
    const linked = known && body.sid === known.id && !known.folder && !app.collaborative(t.id, known.id);
    const editedAt = Number.isSafeInteger(body.editedAt) && body.editedAt > 0 ? Math.min(Date.now(), body.editedAt) : 0;
    if (linked && editedAt && (known.version || 0) !== ver && (known.editedAt || known.updatedAt) >= editedAt) {
      if (known.editedAt !== editedAt) keepOlder(t, surveys, clean, known); // sonst: dieselbe Fassung, nur die Antwort ging verloren
      x.ok.push(body.key);
      x.sids[body.key] = known.id;
      return send(res, 200, { sid: known.id, ver: known.version || 0, serverWon: true });
    }
    const prev = known && ((known.version || 0) === ver || (linked && editedAt)) && !known.folder && !app.collaborative(t.id, known.id) ? known : null;
    if (editedAt) clean.editedAt = editedAt;
    // Beide Seiten geändert: Die spätere Bearbeitung gilt, die andere bleibt als eigene Präsentation erhalten
    if (prev && (prev.version || 0) !== ver && prev.editedAt !== editedAt) keepOlder(t, surveys, prev, prev);
    const s = place(t, surveys, clean, prev, surveys[sid] ? id(6) : sid, 'Dein Konto ist voll (500 Präsentationen).');
    x.ok.push(body.key);
    x.sids[body.key] = s.id;
    setGone(t.id, s.id, false);
    send(res, 200, { sid: s.id, ver: s.version || 0, replaced: !!prev });
  }, { limit: MAX_BYTES, guard: guard((p) => { const x = ticket(p.token); if (!x || full(x)) throw httpError(404, EXPIRED); }) });

  return {
    hostOf: (code) => all.get(code)?.teacherId,
    startOf: (code) => all.get(code)?.createdAt,
    has: (code) => all.has(code),
    /** Präsentation gelöscht: Andere Geräte entfernen ihre unveränderte Kopie beim nächsten Abgleich */
    gone: (tid, sid) => setGone(tid, sid, true),
    /** Antwort auf „Gibt es den Code?“ (Beitrittsseite und App) */
    peek(req, res, { params }) {
      const t = app.teachers()[all.get(params.code).teacherId];
      if (!t) return send(res, 404, { error: 'Diese Sitzung gibt es nicht (mehr).' });
      send(res, 200, { collect: true, lang: app.codeLang(params.code), title: 'Präsentation abgeben', ended: false, teacher: app.teacherName(t) });
    },
    join: (req, res) => send(res, 409, { error: 'Hier werden Präsentationen eingesammelt. Bitte die Seite neu laden oder die QuizE-App aktualisieren.' }),
    /** Ordner gelöscht: Sein Inhalt rückt eine Ebene höher, neue Abgaben auch */
    reparent(tid, from, to) {
      let hit = false;
      for (const c of all.values()) if (c.teacherId === tid && c.dir === from) { c.dir = to || null; hit = true; push(c); }
      if (hit) save();
    },
    /** Laufende Sammlungen eines Kontos */
    openOf: (tid) => [...all.values()].filter((c) => c.teacherId === tid).length,
    removeTeacher(tid) {
      const rest = goneAll();
      if (rest[tid]) { delete rest[tid]; app.writeJson(GONE_FILE, rest); }
      const own = [...all.values()].filter((c) => c.teacherId === tid);
      own.forEach(end);
      for (const [k, x] of tickets) if (x.teacherId === tid) tickets.delete(k);
      if (own.length) save();
    },
  };
};
