'use strict';
/*
 * Gemeinsam bearbeiten: mehrere Geräte arbeiten gleichzeitig an derselben Umfrage.
 *
 * - Jede Umfrage hat eine Versionsnummer. Der Editor schickt beim Speichern mit, auf welcher Version
 *   seine Änderungen beruhen; hat inzwischen ein anderes Gerät gespeichert, antwortet der Server mit 409
 *   und dem aktuellen Stand. Der Editor führt dann Folie für Folie zusammen (eigene Änderungen gewinnen
 *   nur bei den Folien, die er selbst geändert hat) und speichert erneut.
 * - Live-Kanal pro Umfrage (Server-Sent Events): „neue Version“ und wer gerade welche Folie bearbeitet.
 * - Zugriff wie beim Lesen der Umfrage: Lehrkraft (eigenes Konto) oder Schülergruppe (eigene Umfrage).
 */
const MAX_EDITORS = 30;

module.exports = function collab(app) {
  const { route, send, str, sseOpen, sseAll, ownerOf, mayStill } = app;
  const rooms = new Map(); // `${tid}/${sid}` -> Map(cid -> { name, ini, q, res: Set })
  const key = (tid, sid) => `${tid}/${sid}`;
  const cleanName = (v) => String(v == null ? '' : v).replace(/[\u0000-\u001f<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, 24) || 'Gast';
  const cleanIni = (v) => (str(v, 8).match(/\p{L}/gu) || []).slice(0, 2).join('').toUpperCase(); // zwei Buchstaben für den Kreis, leer = aus dem Namen
  const editors = (room) => [...room.entries()].map(([cid, e]) => ({ cid, name: e.name, ini: e.ini, q: e.q,
    ...(e.pupil ? { pupil: true } : {}), ...(e.fixed ? { fixed: true } : {}) }));
  const broadcast = (room, msg) => sseAll([...room.values()].flatMap((e) => [...e.res]), msg);
  const presence = (room) => broadcast(room, { type: 'presence', editors: editors(room) });

  route('GET', '/api/surveys/:id/live', (req, res, ctx) => {
    const tid = ownerOf(ctx, ctx.params.id);
    if (!tid) return send(res, ctx.teacher || ctx.pupil ? 404 : 401, { error: 'Nicht gefunden' });
    if (!app.loadSurveys(tid)[ctx.params.id]) return send(res, 404, { error: 'Nicht gefunden' });
    const cid = str(ctx.query.get('cid'), 24);
    if (!/^[\w-]{4,24}$/.test(cid)) return send(res, 400, { error: 'cid fehlt' });
    const k = key(tid, ctx.params.id);
    const room = rooms.get(k) || new Map();
    if (!room.has(cid) && room.size >= MAX_EDITORS) return send(res, 429, { error: 'Zu viele Geräte gleichzeitig.' });
    rooms.set(k, room);
    const e = room.get(cid) || { res: new Set(), pupil: !ctx.teacher };
    if (!e.fixed) {
      e.name = cleanName(ctx.query.get('name'));
      e.ini = cleanIni(ctx.query.get('ini'));
    }
    e.q = str(ctx.query.get('q'), 24);
    e.res.add(res);
    room.set(cid, e);
    res._may = () => mayStill(req, ctx, tid, ctx.params.id); // Zugriff beim Senden erneut prüfen (Chat)
    sseOpen(res);
    presence(room);
    req.on('close', () => {
      e.res.delete(res);
      if (!e.res.size) room.delete(cid);
      if (!room.size) rooms.delete(k); else presence(room);
    });
  });
  // Welche Folie bearbeite ich gerade? (und Name ändern)
  route('POST', '/api/surveys/:id/presence', (req, res, ctx) => {
    const tid = ownerOf(ctx, ctx.params.id);
    if (!tid) return send(res, 404, { error: 'Nicht gefunden' });
    const room = rooms.get(key(tid, ctx.params.id));
    const e = room && room.get(str(ctx.body.cid, 24));
    if (!e) return send(res, 200, { ok: false });
    if (ctx.body.q != null) e.q = str(ctx.body.q, 24);
    if (!e.fixed && ctx.body.name != null) { e.name = cleanName(ctx.body.name); e.ini = cleanIni(ctx.body.ini); }
    presence(room);
    send(res, 200, { ok: true });
  });

  // Nur die Eigentümerin bzw. der Eigentümer des Gruppenordners darf Gästen einen Namen zuweisen.
  route('POST', '/api/surveys/:id/editor-name', app.auth((req, res, { teacher, params, body }) => {
    const room = rooms.get(key(teacher.id, params.id));
    const e = room?.get(str(body.cid, 24));
    if (!e?.pupil || !app.loadSurveys(teacher.id)[params.id]?.folder) return send(res, 404, { error: 'Gerät nicht gefunden.' });
    const { name, status, error } = app.playerName(room, e, body);
    if (error) return send(res, status, { error });
    Object.assign(e, { name, ini: '', fixed: true });
    presence(room);
    send(res, 200, { name });
  }));
  /** Nach dem Speichern: alle anderen Geräte holen sich den neuen Stand */
  function changed(tid, sid, version, by) {
    const room = rooms.get(key(tid, sid));
    if (room) broadcast(room, { type: 'version', version, by: by || '' });
  }
  /** KI-Freigabe geändert: offene Editoren zeigen den neuen Stand */
  function aiAccess(tid, sid, aiUntil) {
    const room = rooms.get(key(tid, sid));
    if (room) broadcast(room, { type: 'ki', aiUntil });
  }
  /** Chat und Kommentare (talk.js): Wem der Zugriff inzwischen entzogen ist, bekommt nichts mehr, seine Verbindung endet */
  function talk(tid, sid, msg) {
    const room = rooms.get(key(tid, sid));
    if (!room) return;
    const all = [...room.values()].flatMap((e) => [...e.res]), ok = all.filter((r) => { try { return r._may(); } catch { return false; } });
    sseAll(ok, msg);
    for (const r of all) if (!ok.includes(r)) r.end();
  }
  /** Keep-alive für Proxies */
  function ping() { for (const room of rooms.values()) for (const e of room.values()) for (const r of e.res) { try { r.write('event: ping\ndata: 1\n\n'); } catch { /* weg */ } } }
  function groupChanged(tid, sid, group) {
    talk(tid, sid, { type: 'groupName', group });
  }
  return { changed, aiAccess, talk, ping, groupChanged };
};
