/*
 * QuizE – Auslastung messen (für die Verwaltung → „Auslastung“)
 *
 * Misst ohne Zusatzpakete und löscht nach Alter (Datenschutz, siehe public/datenschutz.html und README):
 *  - je Live-Sitzung / Tabellen-Spiel über die GANZE DAUER (auch mehrere Tage), gelöscht 24 STUNDEN NACH DEM ENDE:
 *    Anfragen, Traffic, Live-Nachrichten (SSE), Server-Zeit, Spitzen bei Teilnehmenden und Verbindungen, Aufschlüsselung
 *    nach Schnittstelle (Route) und Verlauf (30-s-Schritte; bei langen Sitzungen gröber, damit alles hineinpasst)
 *  - für den ganzen Server je Minute, höchstens 24 STUNDEN: CPU, Verzögerung der Event-Loop, Arbeitsspeicher, Traffic
 *  - für den ganzen Server je Stunde, höchstens 7 TAGE: Zusammenfassung ohne jeden Bezug zu einzelnen Sitzungen
 *
 * Gespeichert werden nur Zahlen, Sitzungscode, Art, Startzeit und Dauer und die IDs der Organisationen: bei Sitzungen
 * mit Konto die der startenden Person, bei Gast-Sitzungen (ohne Konto) die, deren Schlüssel benutzt wurde.
 * Bewusst NICHT: Titel, Namen von Schülerinnen und Schülern, IP-Adressen, Geräte. Bitte hier nichts davon ergänzen.
 */
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { monitorEventLoopDelay, performance } = require('perf_hooks');

const BUCKET = 30e3; // Verlauf je Sitzung
const SERVER_BUCKET = 60e3; // Verlauf des Servers
const HOUR = 3600e3;
const DAY_KEEP = 24 * HOUR; // Minutenwerte des Servers; Sitzungen: ab ihrem Ende
const WEEK_KEEP = 7 * 24 * HOUR; // Zusammenfassung je Stunde (ohne Sitzungen)
const FORMAT = 3; // ältere Dateien enthielten Titel und Lehrkraft – deren Sitzungen werden verworfen
const SESSION_MAX = 200;
const SERIES_MAX = 480; // Schritte je Sitzung: bis 4 h je 30 s, danach verdoppelt sich die Schrittweite
const ROUTES_MAX = 60;
const CODE_RE = /^\/api\/(?:s|sessions|leagues)\/(\d{6})(?:\/|$)/;

module.exports = function metrics({ DATA, info, codes, orgName = () => null, extra = () => ({}) }) {
  const FILE = path.join(DATA, 'metrics.json');
  let saved = {};
  try { saved = JSON.parse(fs.readFileSync(FILE, 'utf8')); } catch { /* noch nichts gemessen */ }
  /** code:Startzeit -> Messwerte einer Sitzung */
  const recs = new Map((saved.v === FORMAT && Array.isArray(saved.sessions) ? saved.sessions : []).map((r) => [r.code + ':' + r.createdAt, r]));
  const live = new Map(); // code -> Schlüssel des laufenden Eintrags
  for (const [k, r] of recs) if (!r.endedAt) live.set(r.code, k); // nach Neustart: läuft sie noch? (prüft sample)
  const serverSeries = Array.isArray(saved.server) ? saved.server : [];
  const week = Array.isArray(saved.week) ? saved.week : []; // Zusammenfassung je Stunde
  const routeHours = []; // ganzer Server: Schnittstellen in Stunden-Blöcken (nur im Arbeitsspeicher)
  const startedAt = Date.now();
  let openStreams = 0;
  let dirty = false;

  const blankRoute = () => ({ n: 0, in: 0, out: 0, ms: 0, max: 0, msgs: 0, err: 0, lim: 0 });
  /** Werte zu einer Schnittstelle addieren (max = langsamste einzelne Anfrage) */
  function addRoute(map, key, d) {
    if (!map[key] && Object.keys(map).length >= ROUTES_MAX) key = 'andere';
    const r = map[key] || (map[key] = blankRoute());
    for (const k of ['n', 'in', 'out', 'ms', 'msgs', 'err', 'lim']) r[k] += d[k] || 0;
    r.max = Math.max(r.max, d.max || 0);
  }
  const hourOf = (t) => Math.floor(t / HOUR) * HOUR;
  /** Block der laufenden Stunde (am Ende der Liste), bei Bedarf neu */
  function hourBlock(list, blank) {
    const t = hourOf(Date.now());
    let b = list[list.length - 1];
    if (!b || b.t !== t) { b = { t, ...blank() }; list.push(b); }
    return b;
  }
  const blankTotals = () => ({ reqs: 0, in: 0, out: 0, msgs: 0, ms: 0, max: 0, pushMs: 0, pushN: 0, pushMax: 0, err: 0, lim: 0, peakP: 0, peakC: 0, routes: {} });
  const MAXED = new Set(['max', 'pushMax', 'peakP', 'peakC']);
  const routeHour = () => hourBlock(routeHours, () => ({ routes: {} })).routes;
  function mergeRoutes(hours) {
    const out = {};
    for (const h of hours) for (const [k, d] of Object.entries(h.routes)) addRoute(out, k, d);
    return out;
  }
  // Dateien aus 1.0.55 hatten Stunden-Blöcke je Sitzung: zu einer Summe zusammenfassen
  for (const r of recs.values()) {
    if (r.sum) continue;
    r.sum = blankTotals(); r.step = BUCKET;
    const hours = r.hours || [];
    for (const h of hours) for (const k of Object.keys(r.sum)) if (k !== 'routes') r.sum[k] = MAXED.has(k) ? Math.max(r.sum[k], h[k]) : r.sum[k] + h[k];
    r.sum.routes = mergeRoutes(hours);
    delete r.hours;
  }
  // sess/parts/started: alle Sitzungen; gSess/gParts/gStarted: davon Gast-Sitzungen
  const blankWeek = () => ({ n: 0, cpu: 0, cpuMax: 0, lagMax: 0, rss: 0, reqs: 0, out: 0, err: 0, sess: 0, parts: 0, started: 0, gSess: 0, gParts: 0, gStarted: 0 });
  const weekHour = () => hourBlock(week, blankWeek);

  /** Alles löschen, was seine Frist überschritten hat – nach Alter, nicht nach Anzahl */
  function purge(now = Date.now()) {
    const day = now - DAY_KEEP;
    const trim = (list, at, cut) => { let n = 0; while (n < list.length && !(at(list[n]) >= cut)) n++; if (n) { list.splice(0, n); dirty = true; } };
    trim(serverSeries, (e) => e.t, day);
    trim(routeHours, (h) => h.t, day);
    trim(week, (h) => h.t, now - WEEK_KEEP);
    // Sitzungen: laufende bleiben vollständig, beendete verschwinden 24 h nach dem Ende ganz
    for (const [k, r] of recs) if (r.endedAt && r.endedAt < day) { recs.delete(k); dirty = true; }
    if (recs.size > SESSION_MAX) {
      const old = [...recs].filter(([, r]) => r.endedAt).sort((a, b) => a[1].endedAt - b[1].endedAt);
      for (const [k] of old.slice(0, recs.size - SESSION_MAX)) recs.delete(k);
      dirty = true;
    }
  }

  /** Eintrag der laufenden Sitzung mit diesem Code (legt ihn bei Bedarf an); null = unbekannt oder schon beendet */
  function rec(code) {
    const k = live.get(code);
    if (k && recs.has(k)) { const r = recs.get(k); return r.endedAt ? null : r; } // nach dem Ende nichts mehr zählen
    const i = info(code);
    if (!i) return null; // unbekannter Code (Tippfehler beim Beitreten) – nicht mitzählen
    const r = {
      code, createdAt: i.createdAt || Date.now(), kind: i.kind, lastAt: Date.now(), endedAt: 0, sum: blankTotals(), step: BUCKET, series: [], recent: [],
      ...(i.guest ? { guest: true, org: i.org || null } : {}),
      ...(!i.guest && Array.isArray(i.orgs) && i.orgs.length ? { orgs: i.orgs.slice(0, 5) } : {}),
    };
    const key = code + ':' + r.createdAt;
    if (recs.has(key)) { live.set(code, key); return recs.get(key).endedAt ? null : recs.get(key); } // nach Neustart fortsetzen
    if (i.phase === 'ended') return null; // beendet und schon gelöscht, aber noch abrufbar: nicht neu anlegen
    recs.set(key, r); live.set(code, key);
    const w = weekHour();
    w.started++;
    if (r.guest) w.gStarted = (w.gStarted || 0) + 1;
    return r;
  }
  // Schritt: [Zeit, Anfragen, Bytes raus, Server-ms, Push-ms, Teilnehmende, Verbindungen] – die letzten beiden sind Spitzen
  const ADD = [1, 2, 3, 4], PEAK = [5, 6];
  function stepAt(list, t) {
    let b = list[list.length - 1];
    if (!b || b[0] !== t) { b = [t, 0, 0, 0, 0, 0, 0]; list.push(b); }
    return b;
  }
  function into(b, v) {
    for (const i of ADD) b[i] += v[i];
    for (const i of PEAK) b[i] = Math.max(b[i], v[i]);
  }
  /** Werte in den Verlauf einer Sitzung eintragen. Wird er zu lang, verdoppelt sich die Schrittweite (nichts fällt weg). */
  function note(r, now, { reqs = 0, out = 0, ms = 0, push = 0, parts = 0, conns = 0 }) {
    const v = [0, reqs, out, ms, push, parts, conns];
    into(stepAt(r.series, Math.floor(now / r.step) * r.step), v);
    while (r.series.length > SERIES_MAX) {
      r.step *= 2;
      const old = r.series; r.series = [];
      for (const b of old) into(stepAt(r.series, Math.floor(b[0] / r.step) * r.step), b);
    }
    // die letzten 30-s-Schritte extra: für „Last gerade eben“, auch wenn der Verlauf schon gröber ist
    if (!r.recent) r.recent = [];
    into(stepAt(r.recent, Math.floor(now / BUCKET) * BUCKET), v);
    while (r.recent.length > 4) r.recent.shift();
  }

  // ---------------------------------------------------------------- Server gesamt (je Minute)
  const loop = monitorEventLoopDelay({ resolution: 10 });
  loop.enable();
  let cpu = process.cpuUsage();
  let cpuAt = performance.now();
  let cur = { reqs: 0, out: 0, in: 0, ms: 0, pushMs: 0, err: 0 };
  const blankConc = () => ({ sess: 0, parts: 0, gsess: 0, gparts: 0 });
  let conc = blankConc(); // Spitze gleichzeitig aktiver Sitzungen/Teilnehmender in der laufenden Minute (g… = davon Gast)
  /** aktiv = läuft und mindestens ein Gerät verbunden (vergessene, leere Sitzungen zählen nicht) */
  const active = (r) => !r.endedAt && r.phase !== 'ended' && r.nowC > 0;
  function serverTick() {
    const now = performance.now();
    const c = process.cpuUsage(cpu);
    cpu = process.cpuUsage();
    const pct = ((c.user + c.system) / 1000) / Math.max(1, now - cpuAt) * 100;
    cpuAt = now;
    const mem = process.memoryUsage();
    const entry = {
      t: Math.floor(Date.now() / SERVER_BUCKET) * SERVER_BUCKET,
      cpu: Math.round(pct * 10) / 10,
      lag: Math.round(loop.percentile(99) / 1e5) / 10, // ms (p99)
      lagMax: Math.round(loop.max / 1e5) / 10,
      rss: Math.round(mem.rss / 1048576),
      heap: Math.round(mem.heapUsed / 1048576),
      conns: openStreams,
      sess: conc.sess, parts: conc.parts, gsess: conc.gsess, gparts: conc.gparts,
      ...cur,
      ms: Math.round(cur.ms), pushMs: Math.round(cur.pushMs),
    };
    loop.reset();
    cur = { reqs: 0, out: 0, in: 0, ms: 0, pushMs: 0, err: 0 };
    conc = blankConc();
    sample(); // gleich wieder einen Wert für die neue Minute
    serverSeries.push(entry);
    const w = weekHour();
    w.cpu = Math.round((w.cpu * w.n + entry.cpu) / (w.n + 1) * 10) / 10; w.n++; // Durchschnitt der Minuten
    for (const [k, v] of [['cpuMax', entry.cpu], ['lagMax', entry.lag], ['rss', entry.rss], ['sess', entry.sess], ['parts', entry.parts], ['gSess', entry.gsess], ['gParts', entry.gparts]]) w[k] = Math.max(w[k] || 0, v);
    w.reqs += entry.reqs; w.out += entry.out; w.err += entry.err;
    purge();
    dirty = true;
  }
  setInterval(serverTick, SERVER_BUCKET).unref();

  // Teilnehmende/Verbindungen der laufenden Sitzungen abtasten, beendete abschließen
  function sample() {
    const now = Date.now();
    for (const [code, key] of live) {
      const r = recs.get(key);
      const i = info(code);
      if (!r || !i || (i.createdAt && i.createdAt !== r.createdAt)) { if (r && !r.endedAt) r.endedAt = r.lastAt; live.delete(code); dirty = true; continue; }
      // Frist zählt ab dem echten Ende, auch wenn die Sitzung danach noch abrufbar ist; „Weiterspielen“ öffnet sie wieder
      if (i.phase === 'ended') { if (!r.endedAt) { r.endedAt = i.endedAt || now; dirty = true; } } else r.endedAt = 0;
      r.phase = i.phase;
      r.nowP = i.participants; r.nowC = i.conns;
      if (r.endedAt) continue;
      r.sum.peakP = Math.max(r.sum.peakP, i.participants); r.sum.peakC = Math.max(r.sum.peakC, i.conns);
      note(r, now, { parts: i.participants, conns: i.conns });
    }
    for (const code of codes()) if (!live.has(code)) rec(code);
    const now2 = blankConc();
    for (const key of live.values()) {
      const r = recs.get(key);
      if (!r || !active(r)) continue;
      now2.sess++; now2.parts += r.nowP || 0;
      if (r.guest) { now2.gsess++; now2.gparts += r.nowP || 0; }
    }
    for (const k of Object.keys(conc)) if (now2[k] > conc[k]) conc[k] = now2[k];
    purge(now);
  }
  setInterval(sample, 5e3).unref();

  function save() {
    if (!dirty) return;
    dirty = false;
    try {
      const t = FILE + '.tmp';
      fs.writeFileSync(t, JSON.stringify({ v: FORMAT, sessions: [...recs.values()], server: serverSeries, week }));
      fs.renameSync(t, FILE);
    } catch (e) { console.error('Messwerte nicht gespeichert:', e.message); }
  }
  setInterval(save, 60e3).unref();
  // Beim Start sofort aufräumen: Abgelaufenes (Server war aus) und alte Dateien mit Titel/Lehrkraft nicht erst später überschreiben
  purge();
  if (saved.sessions || saved.server) { dirty = true; save(); }

  // ---------------------------------------------------------------- Anfragen messen
  /**
   * Am Anfang jeder HTTP-Anfrage aufrufen. Zählt Bytes, die über res.write/res.end gehen
   * (auch spätere Live-Nachrichten auf offenen SSE-Verbindungen), und die Dauer bis zur Antwort.
   */
  function track(req, res, pathname) {
    const t0 = performance.now();
    const m = CODE_RE.exec(pathname);
    const code = m ? m[1] : null;
    const bytesIn = Number(req.headers['content-length']) || 0;
    let out = 0, sse = false, r = null, done = false;
    const routeKey = () => (res._mRoute || (pathname.startsWith('/api/') ? req.method + ' ?' : pathname === '/mcp' || pathname.startsWith('/oauth') || pathname.startsWith('/.well-known') ? 'KI-Connector' : 'Dateien'));
    const target = () => { if (code && !r) r = rec(code); return r; };
    const count = (chunk, enc) => {
      if (chunk == null) return 0;
      return typeof chunk === 'string' ? Buffer.byteLength(chunk, typeof enc === 'string' ? enc : 'utf8') : chunk.length || 0;
    };
    const write = res.write, end = res.end;
    /** Bytes einer Ausgabe verbuchen (bei offenen Live-Kanälen sofort, sonst beim Abschluss der Anfrage) */
    function book(n) {
      if (!sse && /event-stream/.test(String(res.getHeader('content-type') || ''))) { sse = true; openStreams++; finish(); }
      if (!sse) { out += n; return; }
      // Live-Nachricht nach dem Öffnen: sofort verbuchen (Verbindung bleibt lange offen)
      const x = target();
      cur.out += n;
      if (x) { const hr = x.sum; hr.out += n; hr.msgs++; x.lastAt = Date.now(); note(x, x.lastAt, { out: n }); addRoute(hr.routes, routeKey(), { out: n, msgs: 1 }); }
      addRoute(routeHour(), routeKey(), { out: n, msgs: 1 });
    }
    res.write = function (chunk, enc, cb) {
      if (!this.writableEnded && !this.destroyed) book(count(chunk, enc));
      return write.call(this, chunk, enc, cb);
    };
    res.end = function (chunk, enc, cb) {
      if (chunk != null && typeof chunk !== 'function' && !this.writableEnded && !this.destroyed) book(count(chunk, enc));
      const ret = end.call(this, chunk, enc, cb);
      finish();
      return ret;
    };
    res.on('close', () => { if (sse) { sse = false; openStreams--; } finish(); });

    function finish() {
      if (done) return;
      done = true;
      const ms = performance.now() - t0;
      const st = res.statusCode;
      const d = { n: 1, in: bytesIn, out, ms, max: ms, err: st >= 500 ? 1 : 0, lim: st === 429 ? 1 : 0 };
      cur.reqs++; cur.in += bytesIn; cur.out += out; cur.ms += ms; cur.err += d.err;
      addRoute(routeHour(), routeKey(), d);
      const x = target();
      if (!x) return;
      const hr = x.sum;
      hr.reqs++; hr.in += bytesIn; hr.out += out; hr.ms += ms; hr.err += d.err; hr.lim += d.lim; hr.max = Math.max(hr.max, ms);
      x.lastAt = Date.now();
      note(x, x.lastAt, { reqs: 1, out, ms });
      addRoute(hr.routes, routeKey(), d);
      dirty = true;
    }
  }

  /** Rechenzeit für Live-Updates (Zustand berechnen + verschicken) einer Sitzung verbuchen */
  function push(code, ms) {
    cur.pushMs += ms;
    const x = code && rec(code);
    if (!x) return;
    const hr = x.sum;
    hr.pushMs += ms; hr.pushN++; hr.pushMax = Math.max(hr.pushMax, ms);
    note(x, Date.now(), { push: ms });
  }
  /** misst fn() und verbucht die Zeit als Live-Update der Sitzung */
  function timed(code, fn) {
    const t = performance.now();
    try { return fn(); } finally { push(code, performance.now() - t); }
  }

  // ---------------------------------------------------------------- Ausgabe für die Verwaltung
  const round = (r) => ({ ...r, ms: Math.round(r.ms), max: Math.round(r.max * 10) / 10 });
  const routeList = (obj) => Object.entries(obj).map(([route, r]) => ({ route, ...round(r) })).sort((a, b) => b.out + b.ms * 1000 - (a.out + a.ms * 1000));
  const tenth = (n) => Math.round(n * 10) / 10;
  /** Anfragen je Schritt für die Kachel einer laufenden Sitzung: höchstens 40 abgeschlossene Schritte, Lücken = 0 */
  function beat(r) {
    const end = Math.floor(Date.now() / r.step) * r.step; // laufender Schritt ist noch unvollständig
    const from = Math.max(end - 40 * r.step, Math.floor(r.createdAt / r.step) * r.step);
    const by = new Map(r.series.slice(-41).map((b) => [b[0], b[1]]));
    const v = [];
    for (let t = from; t < end; t += r.step) v.push(by.get(t) || 0);
    return { from, step: r.step, v };
  }
  function summary(r) {
    const { routes: _routes, ...t } = r.sum;
    return {
      code: r.code, kind: r.kind, createdAt: r.createdAt, lastAt: r.lastAt, endedAt: r.endedAt,
      ...(r.guest ? { guest: true, org: orgName(r.org) || null } : {}),
      orgs: (r.guest ? [r.org] : r.orgs || []).map(orgName).filter(Boolean), // Namen der Organisationen (Gast: deren Schlüssel)
      running: !r.endedAt && r.phase !== 'ended' && live.get(r.code) === r.code + ':' + r.createdAt, active: active(r), phase: r.phase || null,
      // letzte Minute (zwei 30-s-Schritte): für den Vergleich gleichzeitiger Sitzungen
      ...(() => { const cut = Date.now() - 60e3 - BUCKET; const bs = (r.recent || []).filter((b) => b[0] > cut); return { minOut: bs.reduce((a, b) => a + b[2], 0), minMs: Math.round(bs.reduce((a, b) => a + b[3] + b[4], 0)), minReqs: bs.reduce((a, b) => a + b[1], 0) }; })(),
      ...t, ms: Math.round(t.ms), max: tenth(t.max), pushMs: Math.round(t.pushMs), pushMax: tenth(t.pushMax),
      nowP: r.nowP || 0, nowC: r.nowC || 0,
      ...(active(r) ? { beat: beat(r) } : {}),
    };
  }
  /** Rechner: Kerne, Last, Arbeitsspeicher und freier Platz im Datenordner (statfs gibt es erst ab Node 18.15) */
  function system() {
    let disk = null;
    try { const st = fs.statfsSync(DATA); disk = { total: st.blocks * st.bsize, free: st.bavail * st.bsize }; } catch { /* älteres Node oder kein Zugriff */ }
    return { cores: (os.availableParallelism ? os.availableParallelism() : os.cpus().length) || 1, load: os.loadavg()[0], memTotal: os.totalmem(), memFree: os.freemem(), disk, platform: os.platform() };
  }
  function overview() {
    sample();
    const mem = process.memoryUsage();
    const last = serverSeries[serverSeries.length - 1];
    return {
      now: Date.now(), startedAt, uptime: Math.round(process.uptime()),
      server: {
        cpu: last ? last.cpu : null, lag: Math.round(loop.percentile(99) / 1e5) / 10, lagMax: Math.round(loop.max / 1e5) / 10,
        rss: Math.round(mem.rss / 1048576), heap: Math.round(mem.heapUsed / 1048576), conns: openStreams, node: process.version,
      },
      system: system(),
      ...extra(),
      current: { reqs: cur.reqs, out: cur.out, ...conc }, // laufende Minute (noch nicht im Verlauf)
      // [Zeit, CPU, Verzögerung, Volumen, Anfragen, Verbindungen, Speicher, Verzögerung max, Sitzungen, Teilnehmende, Fehler, davon Gast: Sitzungen, Teilnehmende]
      series: serverSeries.map((e) => [e.t, e.cpu, e.lag, e.out, e.reqs, e.conns, e.rss, e.lagMax, e.sess || 0, e.parts || 0, e.err || 0, e.gsess || 0, e.gparts || 0]),
      week, // je Stunde, höchstens 7 Tage
      sessions: [...recs.values()].sort((a, b) => b.createdAt - a.createdAt).map(summary),
      routes: routeList(mergeRoutes(routeHours)).slice(0, 25), // letzte 24 h, höchstens seit dem Start
    };
  }
  function detail(code, createdAt) {
    purge();
    const r = recs.get(code + ':' + createdAt);
    if (!r) return null;
    return { ...summary(r), step: r.step, series: r.series.map((b) => [b[0], b[1], b[2], Math.round(b[3]), Math.round(b[4]), b[5], b[6]]), routes: routeList(r.sum.routes) };
  }
  function reset() {
    for (const [k, r] of recs) if (r.endedAt) recs.delete(k);
    routeHours.length = serverSeries.length = week.length = 0;
    dirty = true; save();
  }

  return { track, push, timed, overview, detail, reset, save, tick: serverTick, route: (res, key) => { res._mRoute = key; } };
};
