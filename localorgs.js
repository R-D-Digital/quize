'use strict';
/*
 * Lokale Organisation: Präsentationen und Ergebnisse liegen nur auf den Geräten der Mitglieder, nicht auf dem Server.
 *
 * Admins schalten das je Organisation ein (orgs.js, PUT /api/orgs/:id { local: true }). Am Konto steht dann t.local:
 *   { until }  Umstellung: Bis dahin geht alles weiter wie bisher. Die App sichert die Inhalte auf das Gerät und meldet das hier
 *              (/api/local/finish). Erst danach löscht der Server sie.
 *   { done }   umgestellt: Der Server speichert von diesem Konto nur noch Kontodaten.
 * Zustände (mode): '' normal · 'moving' in der Frist · 'locked' Frist vorbei, noch nicht gesichert · 'on' umgestellt.
 * Konten ohne Inhalte, auch neue, sind sofort 'on'. Gelöscht wird nie von selbst: 'locked' erlaubt nur noch das Sichern.
 *
 * Was ein umgestelltes Konto auf dem Server braucht, liegt nur im Arbeitsspeicher, nie auf der Platte und in keinem Backup:
 *   - laufende Sitzungen samt Bildern (server.js, s.local). Beim Ende kommt das Ergebnis ins Postfach.
 *   - Präsentationen, die für die KI freigegeben sind oder die sie anlegt (2 Stunden, siehe mcp.js).
 *   - das Postfach: Ergebnisse und Präsentationen der KI, bis die App sie abgeholt hat, höchstens KEEP_MS.
 * loadSurveys/saveSurveys und die Bilder-Ablage leiten dafür hierher um. Alle übrigen Wege sind gesperrt, solange sie nicht
 * ausdrücklich in OPEN stehen: Eine neue Funktion kann so nicht versehentlich Inhalte speichern.
 */
const crypto = require('crypto');
const { AsyncLocalStorage } = require('async_hooks');

const MOVE_DAYS = 14;
const APP_MIN = [1, 0, 156]; // ab dieser App-Version kann die App Inhalte selbst verwalten (app/offline.js)
const KEEP_MS = 24 * 3600e3;
const MB = 1024 * 1024;
const RAM_ONE = 120 * MB, RAM_ALL = 800 * MB;
const CODE_MS = 10 * 60e3;

/** Wege, die ein umgestelltes Konto weiter benutzt (Muster der Routen, siehe route() in server.js) */
const OPEN = [
  /^\/api\/(?:info|version|invite-info|login|logout|register|password|passkey-ticket|devices|me|connector|orgs|admin|ai|s|c|f|pupil|deleted|local)(?:\/|$)/,
  /^\/api\/sessions(?:\/|$)/, /^\/api\/ki-images(?:\/|$)/, /^\/api\/media$/,
];
/** Leere Listen statt einer Absage, damit die Übersicht (auch die von Admins im Browser) lädt */
const EMPTY = new Set(['/api/surveys', '/api/dirs', '/api/folders', '/api/results', '/api/favorites', '/api/invites', '/api/leagues', '/api/collects']);
/** Frist vorbei, noch nicht gesichert: nur lesen, was gesichert werden muss, und beenden, was noch läuft */
const LOCKED = [/^\/api\/(?:info|version|invite-info|login|logout|password|passkey-ticket|devices|me|orgs|admin|s|c|f|pupil|deleted|local)(?:\/|$)/];
const LOCKED_READ = /^\/api\/(?:surveys(?:\/:id(?:\/talk)?)?|dirs|folders|results(?:\/:id)?|favorites|invites(?:\/:id)?|material\/:file|media-thumb\/:name|sessions(?:\/.*)?|leagues(?:\/.*)?|collects(?:\/.*)?)$/;
const LOCKED_END = new Set(['/api/sessions/:code/control', '/api/leagues/:code/control', '/api/collects/:code/end']);

const APP_ONLY = 'Deine Organisation speichert Präsentationen und Ergebnisse nur auf den Geräten. Bitte melde dich in der QuizE-App an.';
const APP_OLD = 'Deine Organisation speichert Präsentationen und Ergebnisse nur auf den Geräten. Dafür ist deine QuizE-App zu alt. Bitte aktualisiere sie.';
const BLOCKED = 'Das geht in deiner Organisation nicht, weil Präsentationen und Ergebnisse nur auf den Geräten gespeichert werden.';
const EXPIRED = 'Die Frist zum Sichern ist vorbei. Sichere zuerst deine Präsentationen und Ergebnisse in der QuizE-App, danach geht es weiter.';

const scope = new AsyncLocalStorage(); // Konto, für das gerade Bilder im Arbeitsspeicher bleiben
const httpError = (status, message) => Object.assign(new Error(message), { status });
const clone = (x) => JSON.parse(JSON.stringify(x));
const sha = (x) => crypto.createHash('sha256').update(x).digest('hex');

module.exports = localOrgs;
module.exports.OPEN = OPEN;
function localOrgs(app) {
  const { route, auth, send, str, limited, clientIp } = app;
  const teachers = () => app.teachers();
  const orgs = () => app.orgs();

  // ---------------------------------------------------------------- Zustand eines Kontos
  const inLocal = (tid) => orgs().inLocal(tid);
  function mode(t) {
    if (!t || !orgs()) return '';
    if (!inLocal(t.id)) { // ausgetreten oder wieder umgestellt: normales Konto
      if (t.local) { delete t.local; app.saveTeachers(); }
      return '';
    }
    if (t.local?.done) return 'on';
    if (!t.local) { // gerade erst dazugekommen: ohne Inhalte gleich lokal, sonst läuft die Frist
      let any = true;
      try { any = stock(t.id).any; } catch { /* nicht lesbar: gilt nie als leer */ }
      t.local = any ? { until: Date.now() + MOVE_DAYS * 864e5 } : { done: Date.now() };
      app.saveTeachers();
      if (!any) return 'on';
    }
    return Date.now() < t.local.until ? 'moving' : 'locked';
  }
  /** Schnelle Prüfung für jeden Zugriff auf Präsentationen */
  const on = (tid) => !!teachers()[tid]?.local?.done && inLocal(tid);
  /** Für /api/me */
  const info = (t) => {
    let m = mode(t);
    if (m === 'moving' || m === 'locked') try { if (!stock(t.id).any) { t.local = { done: Date.now() }; app.saveTeachers(); m = 'on'; } } catch { /* nicht lesbar */ }
    return m ? { local: { state: m, ...(t.local.until ? { until: t.local.until } : {}) } } : {};
  };

  /** Was liegt von diesem Konto noch auf dem Server? Lesefehler werfen: Ein beschädigter Bestand gilt nie als leer */
  function stock(tid) {
    const x = app.contentOf(tid);
    return { ...x, any: ['surveys', 'shared', 'results', 'favorites', 'dirs', 'invites'].some((k) => x[k].length) || !!x.busy };
  }
  const stamp = (x) => sha(JSON.stringify([x.surveys, x.shared, x.results, x.favorites, x.dirs, x.invites]));

  // ---------------------------------------------------------------- Anmelden nur in der App
  function appOk(req) {
    const m = /\bQuizEApp\/(\d+)\.(\d+)\.(\d+)/.exec(req.headers['user-agent'] || '');
    if (!m) return null;
    for (let i = 0; i < 3; i++) if (Number(m[i + 1]) !== APP_MIN[i]) return Number(m[i + 1]) > APP_MIN[i];
    return true;
  }
  /** '' oder Grund. Admins dürfen auch im Browser hinein, dort aber nur verwalten (deny) */
  function loginBlock(t, req) {
    if (!t || t.admin || !['on', 'locked'].includes(mode(t))) return '';
    const ok = appOk(req);
    return ok ? '' : ok === null ? APP_ONLY : APP_OLD;
  }
  /** Darf dieses Konto diesen Weg benutzen? → null oder { status, body } */
  function deny(t, method, pattern) {
    const m = mode(t);
    if (m === 'on') {
      if (method === 'GET' && EMPTY.has(pattern)) return { status: 200, body: [] };
      return OPEN.some((re) => re.test(pattern)) ? null : { status: 403, body: { code: 'LOCAL_ORG', error: BLOCKED } };
    }
    if (m === 'locked') {
      if (LOCKED.some((re) => re.test(pattern)) || (method === 'GET' ? LOCKED_READ.test(pattern) : LOCKED_END.has(pattern))) return null;
      return { status: 403, body: { code: 'LOCAL_LOCKED', error: EXPIRED } };
    }
    return null;
  }

  // ---------------------------------------------------------------- Arbeitsspeicher
  const rooms = new Map(); // tid → { decks, images: Map(name → Buffer), ki: [], box: Map(id → { kind, at, data?, sid? }) }
  const room = (tid) => { let r = rooms.get(tid); if (!r) rooms.set(tid, r = { decks: {}, images: new Map(), fresh: new Map(), ki: [], box: new Map() }); return r; };
  const sizeOf = (r) => { let n = 0; for (const b of r.images.values()) n += b.length; for (const x of r.box.values()) n += x.size || 0; return n; };
  const NAME = /[a-f0-9]{24}\.[a-z0-9]{1,5}/g;
  const namesIn = (x) => new Set(JSON.stringify(x).match(NAME) || []);
  const scoped = (tid, fn) => (on(tid) ? scope.run(tid, fn) : fn());
  /** Bild ablegen: true, wenn es im Arbeitsspeicher bleibt */
  function putImage(name, buf) {
    const tid = scope.getStore();
    if (!tid) return false;
    const r = room(tid);
    if (r.images.has(name)) return true;
    let all = 0;
    for (const x of rooms.values()) all += sizeOf(x);
    if (sizeOf(r) + buf.length > RAM_ONE || all + buf.length > RAM_ALL) throw httpError(413, 'Der Zwischenspeicher ist voll. Bitte öffne die QuizE-App, damit sie Fertiges abholt, und versuche es dann erneut.');
    r.images.set(name, buf);
    r.fresh.set(name, Date.now() + 10 * 60e3); // gerade geholt, noch in keiner Präsentation
    return true;
  }
  function image(name) { for (const r of rooms.values()) { const b = r.images.get(name); if (b) return b; } return null; }
  const loadDecks = (tid) => { const d = Object.create(null); return Object.assign(d, clone(rooms.get(tid)?.decks || {})); };
  /** Präsentationen eines umgestellten Kontos sichern: neue und von der KI geänderte kommen ins Postfach */
  function saveDecks(tid, all) {
    const r = room(tid), old = r.decks;
    r.decks = clone(all);
    for (const [sid, s] of Object.entries(r.decks)) {
      if (old[sid] && old[sid].updatedAt === s.updatedAt && (old[sid].version || 0) === (s.version || 0)) continue;
      r.box.set('deck_' + sid, { kind: 'deck', sid, at: Date.now() });
    }
    for (const sid of Object.keys(old)) if (!r.decks[sid]) r.box.delete('deck_' + sid);
  }
  /** Ergebnisse warten so lange, wie die Organisation sie aufbewahrt (mindestens einen Tag): Ein Spiel im eigenen Tempo endet auch am Wochenende */
  const boxUntil = (x) => Math.max(x.at + KEEP_MS, x.data?.record?.keep || 0);
  /** Bilder ohne Verwendung und Abgelaufenes entfernen */
  function tidy(now = Date.now()) {
    for (const [tid, r] of rooms) {
      for (const [k, x] of r.box) if (now > boxUntil(x)) r.box.delete(k);
      for (const [sid, s] of Object.entries(r.decks)) if (!(s.aiUntil > now) && !r.box.has('deck_' + sid)) delete r.decks[sid];
      r.ki = r.ki.filter((x) => now - x.at < KEEP_MS);
      const used = namesIn([r.decks, r.ki]);
      for (const name of r.images.keys()) if (!used.has(name) && !(r.fresh.get(name) > now)) { r.images.delete(name); r.fresh.delete(name); }
      if (!teachers()[tid] || (!Object.keys(r.decks).length && !r.ki.length && !r.box.size && !r.images.size)) rooms.delete(tid);
    }
    for (const [k, c] of codes) if (c.exp < now) codes.delete(k);
  }
  setInterval(tidy, 60e3).unref();
  /** Ergebnis einer beendeten Sitzung bereitlegen; images: Map(name → Buffer) der Sitzung */
  function putResult(tid, record, images) {
    const r = room(tid), pics = {};
    for (const name of namesIn(record)) { const b = images?.get(name); if (b) pics[name] = dataUrl(name, b); }
    const data = { record, images: pics };
    r.box.set('result_' + record.id, { kind: 'result', at: Date.now(), data, size: JSON.stringify(data).length });
  }
  /** Ordner der KI: Die Ordnung liegt auf dem Gerät, die App legt sie beim Abholen an */
  const putFolders = (tid, folders) => { const data = { folders }; room(tid).box.set('folders_' + crypto.randomUUID(), { kind: 'folders', at: Date.now(), data, size: JSON.stringify(data).length }); };
  const dataUrl = (name, buf) => `data:${app.MEDIA_MIME[name.split('.').pop()] || 'application/octet-stream'};base64,${buf.toString('base64')}`;

  // ---------------------------------------------------------------- Wege der App
  const inApp = (h) => auth((req, res, ctx) => (appOk(req) ? h(req, res, ctx) : send(res, 403, { code: 'LOCAL_APP', error: APP_ONLY })));
  const onlyOn = (h) => inApp((req, res, ctx) => (mode(ctx.teacher) === 'on' ? h(req, res, ctx) : send(res, 409, { error: 'Dein Konto speichert noch auf dem Server.' })));

  /** Bestand vor dem Sichern */
  route('GET', '/api/local/stock', inApp((req, res, { teacher }) => {
    const m = mode(teacher);
    if (m !== 'moving' && m !== 'locked') return send(res, 409, { error: 'Hier gibt es nichts zu sichern.' });
    const x = stock(teacher.id);
    send(res, 200, { ...x, stamp: stamp(x), until: teacher.local.until });
  }));
  /**
   * Die App hat alles auf dem Gerät: saved nennt, was sie gespeichert und wieder gelesen hat. Fehlt etwas oder hat sich
   * inzwischen etwas geändert (stamp), bleibt alles auf dem Server, und die App sichert noch einmal.
   */
  route('POST', '/api/local/finish', inApp((req, res, { teacher, body }) => {
    const m = mode(teacher);
    if (m === 'on') return send(res, 200, { ok: true }); // Antwort ging verloren: schon erledigt
    if (!m) return send(res, 409, { error: 'Deine Organisation speichert wieder auf dem Server.' });
    const x = stock(teacher.id);
    if (x.busy) return send(res, 409, { code: 'BUSY', error: x.busy });
    const saved = body.saved && typeof body.saved === 'object' ? body.saved : {};
    const has = (k, ids) => { const s = new Set(Array.isArray(saved[k]) ? saved[k] : []); return ids.every((i) => s.has(i)); };
    if (body.stamp !== stamp(x) || !['surveys', 'shared', 'results', 'favorites', 'dirs', 'invites'].every((k) => has(k, x[k].map((y) => y.id)))) {
      return send(res, 409, { code: 'CHANGED', error: 'Inzwischen hat sich etwas geändert. Es wurde nichts gelöscht. Bitte sichere noch einmal.' });
    }
    app.handOver(teacher.id); // wer an eigenen Präsentationen mitarbeitet, behält eine Kopie
    app.wipeContent(teacher.id);
    teacher.local = { done: Date.now() };
    app.saveTeachers();
    send(res, 200, { ok: true });
  }), { limit: 2 * MB });

  /** Postfach: was die App abholen soll */
  route('GET', '/api/local/box', inApp((req, res, { teacher }) => {
    const r = rooms.get(teacher.id);
    send(res, 200, { items: r ? [...r.box].map(([id, x]) => ({ id, kind: x.kind, at: x.at, until: boxUntil(x) })) : [] });
  }));
  route('GET', '/api/local/box/:id', inApp((req, res, { teacher, params }) => {
    const r = rooms.get(teacher.id), x = r?.box.get(params.id);
    const deck = x?.kind === 'deck' ? r.decks[x.sid] : null;
    if (!x || (x.kind === 'deck' && !deck)) return send(res, 404, { error: 'Nicht mehr vorhanden.' });
    if (!deck) return send(res, 200, { kind: x.kind, at: x.at, ...x.data });
    const images = {};
    for (const name of namesIn(deck)) { const b = r.images.get(name); if (b) images[name] = dataUrl(name, b); }
    send(res, 200, { kind: 'deck', at: x.at, deck, images });
  }));
  // at: nur bestätigen, was wirklich abgeholt wurde – inzwischen Geändertes bleibt liegen
  route('POST', '/api/local/box/:id/done', inApp((req, res, { teacher, params, body }) => {
    const r = rooms.get(teacher.id), x = r?.box.get(params.id);
    if (x && x.at === body.at) r.box.delete(params.id);
    send(res, 200, { ok: true });
  }));

  /** Neue Inhalte prüfen (Import, KI-Text): verlinkte Bilder holen, Skizzen zeichnen, bereinigen. Nichts davon bleibt hier */
  route('POST', '/api/local/clean', onlyOn(async (req, res, { teacher, body }) => {
    if (!body.survey || typeof body.survey !== 'object') return send(res, 400, { error: 'Ungültige Präsentation.' });
    if (limited('localclean:' + teacher.id, 300, 3600e3)) return send(res, 429, { error: 'Zu viele Änderungen in kurzer Zeit. Bitte später erneut.' });
    const warnings = await app.absorbMedia(body.survey), survey = app.cleanSurvey(body.survey), images = {};
    for (const name of namesIn(survey)) { const b = image(name); if (b) images[name] = dataUrl(name, b); }
    tidy();
    send(res, 200, { survey, images, warnings });
  }), { limit: 40 * MB });

  /** Präsentation für die KI freigeben (2 Stunden) oder die freigegebene Fassung nach einer Änderung auf dem Gerät erneuern */
  route('PUT', '/api/local/ai/:sid', onlyOn(async (req, res, { teacher, params, body }) => {
    if (!/^[a-z0-9_]{6,60}$/.test(params.sid) || !Array.isArray(body.survey?.questions)) return send(res, 400, { error: 'Ungültige Präsentation.' });
    if (limited('localai:' + teacher.id, 600, 3600e3)) return send(res, 429, { error: 'Zu viele Änderungen in kurzer Zeit. Bitte später erneut.' });
    const old = room(teacher.id).decks[params.sid], now = Date.now();
    if (body.renew !== true && !(old?.aiUntil > now)) return send(res, 409, { code: 'AI_OFF', error: 'Die Freigabe für die KI ist abgelaufen.' });
    if (old && room(teacher.id).box.has('deck_' + params.sid)) return send(res, 409, { code: 'AI_NEWER', error: 'Die KI hat die Präsentation inzwischen geändert.' });
    await app.absorbMedia(body.survey);
    const r = room(teacher.id); // nach dem Laden der Bilder neu lesen
    if (r.box.has('deck_' + params.sid)) return send(res, 409, { code: 'AI_NEWER', error: 'Die KI hat die Präsentation inzwischen geändert.' });
    const deck = { ...app.cleanSurvey(body.survey), id: params.sid, version: (r.decks[params.sid]?.version || 0) + 1, createdAt: Number(body.survey.createdAt) || now, updatedAt: now,
      aiUntil: body.renew === true ? now + 2 * 3600e3 : r.decks[params.sid]?.aiUntil || 0 };
    r.decks[params.sid] = clone(deck); // nicht über saveDecks: Die App hat diesen Stand schon
    send(res, 200, { aiUntil: deck.aiUntil });
  }), { limit: 40 * MB });
  route('DELETE', '/api/local/ai/:sid', onlyOn((req, res, { teacher, params }) => {
    const r = rooms.get(teacher.id);
    if (r?.decks[params.sid]) { delete r.decks[params.sid].aiUntil; tidy(); }
    send(res, 200, { aiUntil: 0 });
  }));

  // ---- KI verbinden: Die Zustimmung läuft im Browser, dort ist keine Anmeldung möglich. Die App zeigt dafür einen Einmal-Code
  const codes = new Map(); // Hash → { tid, exp }
  route('POST', '/api/local/ai-code', onlyOn((req, res, { teacher }) => {
    if (limited('localcode:' + teacher.id, 20, 3600e3)) return send(res, 429, { error: 'Zu viele Versuche. Bitte später erneut.' });
    for (const [k, c] of codes) if (c.tid === teacher.id) codes.delete(k); // es gilt nur der neueste
    const abc = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    const code = Array.from({ length: 10 }, () => abc[crypto.randomInt(abc.length)]).join('');
    codes.set(sha(code), { tid: teacher.id, exp: Date.now() + CODE_MS });
    send(res, 200, { code, until: Date.now() + CODE_MS });
  }));
  /** Code aus der App einlösen → Konto, null (falsch) oder 'limit' */
  function byCode(req, given) {
    if (app.reached('aicode:' + clientIp(req), 20, 15 * 60e3)) return 'limit';
    const k = sha(str(given, 40).toUpperCase().replace(/[^A-Z0-9]/g, '')), c = codes.get(k);
    codes.delete(k);
    const t = c && c.exp > Date.now() && on(c.tid) ? teachers()[c.tid] : null;
    if (!t) limited('aicode:' + clientIp(req), 20, 15 * 60e3);
    return t;
  }

  // ---------------------------------------------------------------- Organisation umstellen (orgs.js)
  /** Alle Mitglieder benachrichtigen (o.local: umgestellt, sonst: wieder auf dem Server), nacheinander im Hintergrund. → Zahl der Empfänger */
  function announce(o, req) {
    const list = Object.keys(o.members).map((tid) => teachers()[tid]).filter(Boolean), url = app.loginUrl(req);
    const modes = list.map((t) => mode(t)); // legt auch die Frist fest
    if (!app.mail.configured()) return 0;
    (async () => {
      for (const [i, t] of list.entries()) {
        const until = t.local?.until && new Date(t.local.until).toLocaleDateString('de-DE', { timeZone: 'Europe/Berlin', dateStyle: 'long' });
        try {
          await app.mail.send({
            to: t.email,
            ...(!o.local ? {
              subject: `QuizE: „${o.name}“ speichert wieder auf dem Server`,
              title: 'QuizE speichert wieder auf dem Server',
              text: `Hallo ${app.nameParts(t).firstName || t.name},\n\n„${o.name}“ speichert Präsentationen und Ergebnisse wieder auf dem Server. Du kannst dich also auch wieder im Browser anmelden.\n\nHast du inzwischen Präsentationen in der QuizE-App erstellt? Dann öffne die App und tippe in der Übersicht auf „Jetzt hochladen“. Bis dahin liegen sie nur auf deinem Gerät.`,
            } : {
            subject: modes[i] === 'moving' ? `QuizE: Bitte bis ${until} deine Präsentationen sichern – ${o.name}` : `QuizE: „${o.name}“ speichert nur noch auf den Geräten`,
            title: modes[i] === 'moving' ? 'Bitte sichere deine Präsentationen' : 'QuizE läuft jetzt in der App',
            text: `Hallo ${app.nameParts(t).firstName || t.name},\n\n„${o.name}“ speichert Präsentationen und Ergebnisse künftig nur noch auf euren Geräten und nicht mehr auf dem Server. Das ist besser für den Datenschutz. Dein Konto bleibt bestehen.\n\n`
              + (modes[i] === 'moving'
                ? `Was du bis zum ${until} tun musst:\n1. Installiere die QuizE-App auf dem Gerät, mit dem du künftig arbeitest.\n2. Melde dich dort mit deinem gewohnten Konto an.\n3. Tippe in der Übersicht auf „Jetzt sichern“.\n\nErst danach löscht der Server deine Präsentationen und Ergebnisse. Nach der Frist kannst du nur noch sichern, bis das erledigt ist. Gelöscht wird nichts ohne deine Sicherung.`
                : 'Bitte installiere die QuizE-App und melde dich dort mit deinem gewohnten Konto an. Im Browser ist die Anmeldung nicht mehr möglich.'),
            }),
            note: `Adresse deiner Plattform: ${url}`,
          });
        } catch (e) { console.warn('[QuizE] Hinweis zur lokalen Organisation nicht gesendet:', e.message); }
      }
    })();
    return list.length;
  }
  /** Stand der Mitglieder für die Verwaltung */
  function memberState(o, t) { return o.local ? { local: mode(t), ...(t.local?.until ? { localUntil: t.local.until } : {}) } : {}; }

  return { scopedNow: () => !!scope.getStore(), mode, on, info, loginBlock, deny, scoped, putImage, image, loadDecks, saveDecks, putResult, putFolders, announce, memberState, byCode, tidy,
    loadKi: (tid) => clone(rooms.get(tid)?.ki || []), saveKi: (tid, list) => { room(tid).ki = clone(list); },
    remove: (tid) => rooms.delete(tid), MOVE_DAYS, OPEN, EMPTY, LOCKED, BLOCKED };
}
