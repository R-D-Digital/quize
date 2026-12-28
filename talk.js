'use strict';
/*
 * Chat und Kommentare zu gemeinsam bearbeiteten Präsentationen (Editor, siehe public/talk.js).
 *
 * - Alles liegt getrennt von der Präsentation in data/talk/<Konto>_<Präsentation>.json. Kopien, Exporte, geteilte Links,
 *   Sitzungen und die KI bekommen davon nichts mit.
 * - Namen werden nicht gespeichert, nur das Kürzel. Wer etwas geschrieben hat, erkennt der Server an einem Prüfwert, der in
 *   jeder Präsentation ein anderer ist: bei Lehrkräften aus dem Konto, bei Gruppen aus einem zufälligen Schlüssel des Geräts.
 * - Gelöscht wird von selbst: Chat und erledigte Kommentare nach 30 Tagen, offene nach 180 Tagen ohne neue Antwort,
 *   alles zusammen mit der Präsentation, dem Gruppenordner oder dem Konto.
 * - Zugriff wie auf die Präsentation (ownerOf). Neues geht über den Live-Kanal des Editors (collab.js) an alle, die offen haben.
 *
 * Eintrag: { id, n, v, a, ini, host?, at, text, q?, re?, react?, done? }
 *   n = laufende Nummer (für „ungelesen“), v = Nummer der letzten Änderung, a = Prüfwert, host = Rückmeldung der Lehrkraft im Gruppenordner,
 *   q = Folie (dann ist es ein Kommentar), re = Kommentar, auf den das antwortet, react = { Emoji: [a] }, done = { ini, at }
 */
const fs = require('fs');
const path = require('path');

const DAY = 864e5;
const KEEP_CHAT = 30 * DAY, KEEP_DONE = 30 * DAY, KEEP_OPEN = 180 * DAY;
const MAX_TEXT = 1000, MAX_ITEMS = 400, MAX_REPLIES = 100;
const EMOJI = [/* wie TALK_EMOJI in public/talk.js */ '👍', '❤️', '👏', '😄', '💡', '🤔'];

module.exports = function talk(app) {
  const { route, send, str, multiline, id, sign, limited, readJson, writeJson, ownerOf, loadSurveys, nameParts } = app;
  const DIR = path.join(app.DATA, 'talk');
  fs.mkdirSync(DIR, { recursive: true });
  const safe = (x) => String(x).replace(/[^a-z0-9]/gi, '');
  const file = (tid, sid) => path.join(DIR, `${safe(tid)}_${safe(sid)}.json`);
  const rm = (f) => { try { fs.unlinkSync(f); } catch { /* nicht vorhanden */ } };

  /** Abgelaufenes entfernen (Antworten gehen mit ihrem Kommentar) */
  function prune(d) {
    const now = Date.now(), last = new Map();
    for (const x of d.items) if (x.re) last.set(x.re, Math.max(last.get(x.re) || 0, x.at));
    const gone = (x) => (!x.q ? x.at < now - KEEP_CHAT : x.done ? x.done.at < now - KEEP_DONE : Math.max(x.at, last.get(x.id) || 0) < now - KEEP_OPEN);
    const roots = new Set(d.items.filter((x) => !x.re && !gone(x)).map((x) => x.id));
    const items = d.items.filter((x) => roots.has(x.re || x.id));
    const changed = items.length !== d.items.length;
    d.items = items;
    return changed;
  }
  function load(tid, sid) {
    const d = readJson(file(tid, sid), { tid, sid, n: 0, items: [] }, { lenient: true });
    prune(d);
    return d;
  }
  const save = (d) => writeJson(file(d.tid, d.sid), d);
  /** Kürzel: höchstens drei Buchstaben oder Ziffern */
  const cleanIni = (v) => (str(v, 12).match(/[\p{L}\p{N}]/gu) || []).slice(0, 3).join('').toUpperCase();
  const authorOf = (sid, who) => sign(`talk.${sid}.${who}`).slice(0, 16);

  /** Zugriff prüfen → { tid, sid, survey, me, ini, host, owner } oder null (Antwort ist dann schon gesendet) */
  function access(res, ctx, write) {
    const sid = ctx.params.id, tid = ownerOf(ctx, sid), survey = tid && loadSurveys(tid)[sid];
    if (!survey) { send(res, ctx.teacher || ctx.pupil ? 404 : 401, { error: 'Nicht gefunden' }); return null; }
    const t = ctx.teacher;
    if (t) {
      const { firstName, lastName } = nameParts(t);
      return { tid, sid, survey, me: authorOf(sid, 't.' + t.id), ini: cleanIni([...firstName].slice(0, 1).join('') + [...lastName].slice(0, 1).join('')) || '?', host: !!survey.folder, owner: t.id === tid };
    }
    if (!write) return { tid, sid, survey, me: '', ini: '', host: false, owner: false };
    const key = String(ctx.body.key || ''), ini = cleanIni(ctx.body.ini);
    if (!/^[\w-]{16,40}$/.test(key)) { send(res, 400, { error: 'Bitte die Seite neu laden.' }); return null; }
    return { tid, sid, survey, me: authorOf(sid, 'p.' + key), ini, host: false, owner: false };
  }
  /** Bremse je Person und Präsentation */
  const tooFast = (res, u) => limited(`talk:${u.sid}:${u.me}`, 40, 60e3) && (send(res, 429, { error: 'Das waren viele Nachrichten. Bitte kurz warten.' }), true);
  const push = (u, msg) => app.broadcast(u.tid, u.sid, { type: 'talk', ...msg });

  route('GET', '/api/surveys/:id/talk', (req, res, ctx) => {
    const u = access(res, ctx, false);
    if (!u) return;
    const d = load(u.tid, u.sid);
    send(res, 200, { me: u.me, n: d.n, items: d.items });
  });

  // Schreiben: Nachricht im Chat, Kommentar zu einer Folie (q) oder Antwort auf einen Kommentar (re)
  route('POST', '/api/surveys/:id/talk', (req, res, ctx) => {
    const u = access(res, ctx, true);
    if (!u) return;
    const { body } = ctx, text = multiline(body.text, MAX_TEXT);
    if (!text) return send(res, 400, { error: 'Bitte einen Text eingeben.' });
    if (!u.ini) return send(res, 400, { error: 'Bitte dein Kürzel eingeben.' });
    if (tooFast(res, u)) return;
    const d = load(u.tid, u.sid), re = str(body.re, 24), q = re ? '' : str(body.q, 24);
    if (re) {
      const root = d.items.find((x) => x.id === re && x.q);
      if (!root) return send(res, 404, { error: 'Diesen Kommentar gibt es nicht mehr.' });
      if (d.items.filter((x) => x.re === re).length >= MAX_REPLIES) return send(res, 400, { error: 'Zu diesem Kommentar gibt es schon sehr viele Antworten.' });
    } else {
      // Voll: Das älteste aus dem Chat bzw. der älteste erledigte Kommentar macht Platz, offene Kommentare nie
      const roots = d.items.filter((x) => !x.re);
      if (roots.length >= MAX_ITEMS) {
        const old = roots.find((x) => !x.q || x.done);
        if (!old) return send(res, 400, { error: 'Es gibt zu viele offene Kommentare. Bitte zuerst einige erledigen.' });
        d.items = d.items.filter((x) => x !== old && x.re !== old.id);
        push(u, { gone: old.id });
      }
    }
    const n = ++d.n;
    const item = { id: id(6), n, v: n, a: u.me, ini: u.ini, ...(u.host ? { host: true } : {}), at: Date.now(), text, ...(re ? { re } : {}), ...(q ? { q } : {}) };
    d.items.push(item);
    save(d);
    push(u, { item });
    send(res, 200, { ...item, me: u.me });
  });

  // Reagieren (react, on) und Erledigt-Haken (done)
  route('POST', '/api/surveys/:id/talk/:mid', (req, res, ctx) => {
    const u = access(res, ctx, true);
    if (!u || tooFast(res, u)) return;
    const { body } = ctx, d = load(u.tid, u.sid), item = d.items.find((x) => x.id === ctx.params.mid);
    if (!item) return send(res, 404, { error: 'Diese Nachricht gibt es nicht mehr.' });
    if (body.react != null) {
      if (!EMOJI.includes(body.react)) return send(res, 400, { error: 'Diese Reaktion gibt es nicht.' });
      const who = ((item.react || {})[body.react] || []).filter((a) => a !== u.me);
      if (body.on) who.push(u.me);
      item.react = { ...item.react, [body.react]: who };
      if (!who.length) delete item.react[body.react];
      if (!Object.keys(item.react).length) delete item.react;
    }
    if (body.done != null) {
      if (!item.q) return send(res, 400, { error: 'Nur Kommentare lassen sich erledigen.' });
      if (body.done) item.done = item.done || { ini: u.ini || '?', at: Date.now() }; else delete item.done;
    }
    item.v = ++d.n;
    save(d);
    push(u, { item });
    send(res, 200, { ...item, me: u.me });
  });

  // Löschen: Eigenes, die Besitzerin der Präsentation alles
  route('DELETE', '/api/surveys/:id/talk/:mid', (req, res, ctx) => {
    const u = access(res, ctx, true);
    if (!u) return;
    const d = load(u.tid, u.sid), item = d.items.find((x) => x.id === ctx.params.mid);
    if (!item) return send(res, 200, { ok: true });
    if (item.a !== u.me && !u.owner) return send(res, 403, { error: 'Löschen kannst du nur eigene Nachrichten.' });
    d.items = d.items.filter((x) => x !== item && x.re !== item.id);
    save(d);
    push(u, { gone: item.id });
    send(res, 200, { ok: true });
  });

  /** Präsentation gelöscht */
  const remove = (tid, sid) => rm(file(tid, sid));
  /** Konto gelöscht */
  function removeTeacher(tid) { for (const f of fs.readdirSync(DIR)) if (f.startsWith(safe(tid) + '_')) rm(path.join(DIR, f)); }
  /** Aufräumen: Abgelaufenes und Reste gelöschter Präsentationen */
  function sweep() {
    for (const f of fs.readdirSync(DIR)) {
      if (!f.endsWith('.json')) continue;
      try {
        const p = path.join(DIR, f), d = readJson(p, null, { lenient: true });
        if (!d || !d.items) { rm(p); continue; }
        if (!loadSurveys(d.tid)[d.sid]) { rm(p); continue; }
        if (prune(d)) { if (d.items.length) save(d); else rm(p); }
      } catch (e) { console.error(`[QuizE] Chat ${f} nicht aufgeräumt: ${e.message}`); }
    }
  }
  setTimeout(sweep, 90e3).unref();
  setInterval(sweep, 12 * 3600e3).unref();
  return { remove, removeTeacher, sweep };
};
