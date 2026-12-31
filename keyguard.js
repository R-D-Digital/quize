'use strict';
/*
 * Schutz der Schlüssel gegen Durchprobieren: Startschlüssel des Session-Servers und Gast-Schlüssel der Organisationen.
 *
 * - Gezählt werden nur falsche Schlüssel. Richtige Schlüssel, Geräte-Token und fehlende Eingaben zählen nie.
 * - Je Adresse (IPv6: das /64-Netz, sonst wechselt ein Angreifer einfach die Adresse): ein paar Fehlversuche frei,
 *   danach eine Sperre, die bei jedem Wiederholen länger wird (1, 5, 15, 60 Minuten). Nach einer Sperre gibt es
 *   zwei neue Versuche. Die Stufe verfällt nach einem Tag ohne Fehlversuch.
 * - Adressen, von denen in den letzten 30 Tagen richtig gestartet wurde (etwa das Schulnetz hinter NAT), haben mehr
 *   freie Versuche und bleiben vom Angriffsmodus unberührt.
 * - Angriffsmodus: Kommen von vielen Adressen zusammen viele Fehlversuche (verteilter Angriff), haben unbekannte
 *   Adressen 30 Minuten lang nur zwei Versuche und werden mindestens 15 Minuten gesperrt. Bekannte Netze und Geräte
 *   mit Token starten weiter. Niemand kann so alle aussperren.
 * - Unbekannte Adressen haben zusammen ein Budget an Schlüsselprüfungen je Minute: Das Prüfen (scrypt) kostet
 *   Rechenzeit, eine Flut legt den Server sonst lahm.
 * - Gesperrte Anfragen prüfen den Schlüssel gar nicht erst und verlängern die Sperre nicht: Wer sich hinter
 *   derselben Adresse vertippt und erneut versucht, wartet nicht endlos.
 * - Bekannte Netze stehen nur als gekürzte HMAC-Werte im Speicher und in der Datei.
 * - Protokoll für Admins (Verwaltung → Sicherheit): Sperren, Angriffsmodus und Überlastung mit Zeit, Bereich und
 *   Netz der Quelle (IPv4-Adresse bzw. IPv6-/64-Netz), dazu Tageszahlen richtiger und falscher Schlüssel.
 *   Einträge verfallen nach 30 Tagen. Dieselben Meldungen stehen im Serverprotokoll (stderr), damit der Betrieb
 *   Quellen z. B. per Firewall dauerhaft sperren kann.
 */
const crypto = require('node:crypto');
const net = require('node:net');

const MIN = 60e3, DAY = 1440 * MIN;
const RULES = {
  free: 5,            // Fehlversuche je Adresse, bevor gesperrt wird
  freeKnown: 10,      // dasselbe für bekannte Netze (viele Geräte hinter einer Adresse)
  window: 15 * MIN,   // Zeitraum, in dem Fehlversuche zusammengezählt werden
  after: 2,           // Versuche nach Ablauf einer Sperre
  locks: [1, 5, 15, 60].map((m) => m * MIN),
  forget: DAY,        // Sperrstufe verfällt nach einem Tag ohne Fehlversuch
  known: 30 * DAY,    // so lange gilt eine Adresse nach einem richtigen Start als bekannt
  attack: 40,         // Fehlversuche aller Adressen in 10 Minuten → Angriffsmodus
  attackFor: 30 * MIN,
  strictFree: 2,      // Versuche unbekannter Adressen im Angriffsmodus
  strictLock: 15 * MIN,
  budget: 60,         // Schlüsselprüfungen je Minute für alle unbekannten Adressen zusammen
  max: 20000,         // höchstens so viele Adressen merken (Schutz des Arbeitsspeichers)
  keepLog: 30 * DAY,  // Protokoll für Admins
  maxLog: 500,
};

/** Adresse → Gruppe: IPv4 einzeln, IPv6 als /64-Netz; IPv4 in IPv6 (::ffff:1.2.3.4) zählt als IPv4 */
function group(ip) {
  ip = String(ip || '').replace(/%.*$/, '');
  const v4 = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(ip);
  if (v4) return v4[1];
  if (net.isIPv4(ip)) return ip;
  if (!net.isIPv6(ip)) return '?';
  let [head, tail = ''] = ip.toLowerCase().split('::');
  const h = head ? head.split(':') : [], t = tail ? tail.split(':') : [];
  if (t.length && t[t.length - 1].includes('.')) t.splice(-1, 1, '0', '0'); // eingebettetes IPv4 am Ende: für /64 egal
  const all = ip.includes('::') ? [...h, ...Array(8 - h.length - t.length).fill('0'), ...t] : h;
  return all.slice(0, 4).map((x) => parseInt(x, 16).toString(16)).join(':') + '::/64';
}

/**
 * secret: Schlüssel für die HMAC-Werte der Adressen. read/write: bekannte Netze laden und sichern (optional).
 * log: Meldungen für den Betrieb. now: Uhr (für Tests).
 */
module.exports = keyGuard;
module.exports.group = group;
function keyGuard({ secret = crypto.randomBytes(32), read, write, log = (m) => console.warn(m), alert = () => {}, now = Date.now, rules = {} } = {}) {
  const R = { ...RULES, ...rules };
  const tagOf = (ip) => crypto.createHmac('sha256', secret).update('keyguard.' + group(ip)).digest('base64url').slice(0, 22);
  const state = new Map();  // scope:tag → { n, start, last, level, until }
  const known = new Map();  // tag → Zeitpunkt des letzten richtigen Starts
  const fails = [];         // Fehlversuche aller Adressen, je Minute: [minute, Anzahl]
  let events = [];          // Protokoll für Admins, neueste zuletzt
  let days = {};            // 'JJJJ-MM-TT' → { scope: { ok, fail, lock } }
  let attackUntil = 0, attackScope = '', spent = { minute: 0, n: 0 }, busyNoted = 0, pruned = 0, saved = 0, dirty = false;

  try {
    const d = (read && read()) || {};
    for (const [t, at] of Object.entries(d.known || {})) if (typeof at === 'number' && now() - at < R.known) known.set(t, at);
    if (Array.isArray(d.events)) events = d.events.filter((e) => e && typeof e.at === 'number' && now() - e.at < R.keepLog).slice(-R.maxLog);
    if (d.days && typeof d.days === 'object') days = d.days;
  } catch { /* fehlt oder kaputt: neu beginnen */ }
  const save = () => {
    if (!write) return;
    saved = now(); dirty = false;
    try { write({ known: Object.fromEntries(known), events, days }); } catch { /* nächster Versuch beim nächsten Ereignis */ }
  };
  const dayOf = (t) => new Date(t).toISOString().slice(0, 10);
  function count(scope, what) {
    const d = (days[dayOf(now())] ||= {}), c = (d[scope] ||= { ok: 0, fail: 0, lock: 0 });
    c[what]++; dirty = true;
  }
  /** Ereignis ins Protokoll; Sperren und Angriffe sofort sichern, sonst höchstens alle 10 Minuten */
  function note(e, text) {
    events.push({ at: now(), ...e });
    if (events.length > R.maxLog) events = events.slice(-R.maxLog);
    log('[Schlüsselschutz] ' + text);
    save();
  }

  const isKnown = (tag) => { const at = known.get(tag); return at !== undefined && now() - at < R.known; };
  const attack = () => now() < attackUntil;
  function failsRecent() {
    const m = Math.floor(now() / MIN);
    while (fails.length && fails[0][0] <= m - 10) fails.shift();
    return fails.reduce((s, [, n]) => s + n, 0);
  }
  /** Abgelaufenes vergessen; zu viele Einträge: die am längsten unbenutzten zuerst (Map hält die Reihenfolge) */
  function prune() {
    const t = now();
    if (t - pruned < MIN && state.size < R.max) return;
    pruned = t;
    for (const [k, e] of state) if (e.until <= t && t - e.last > Math.max(R.forget, R.window)) state.delete(k);
    for (const [k, at] of known) if (t - at >= R.known) known.delete(k);
    while (events.length && t - events[0].at >= R.keepLog) events.shift();
    const oldest = dayOf(t - R.keepLog);
    for (const k of Object.keys(days)) if (k < oldest) delete days[k];
    if (dirty && t - saved > 10 * MIN) save();
    for (const k of state.keys()) { if (state.size <= R.max) break; state.delete(k); }
    for (const k of known.keys()) { if (known.size <= R.max) break; known.delete(k); }
  }
  function entry(key) {
    const e = state.get(key) || { n: 0, start: now(), last: 0, level: 0, until: 0 };
    state.delete(key); state.set(key, e); // ans Ende: zuletzt benutzt
    return e;
  }
  const allowed = (e, tag) => (e.level ? R.after : isKnown(tag) ? R.freeKnown : attack() ? R.strictFree : R.free);

  return {
    group,
    /** Vor dem Prüfen: null = prüfen; sonst { wait: ms, busy } – dann den Schlüssel gar nicht erst prüfen */
    check(scope, ip) {
      prune();
      const tag = tagOf(ip), e = state.get(scope + ':' + tag), t = now();
      if (e && e.until > t) return { wait: e.until - t, busy: false };
      if (!isKnown(tag)) {
        const minute = Math.floor(t / MIN);
        if (spent.minute !== minute) spent = { minute, n: 0 };
        if (++spent.n > R.budget) {
          if (t - busyNoted > 10 * MIN) { busyNoted = t; note({ kind: 'busy', scope }, `${scope}: mehr als ${R.budget} Schlüsselprüfungen je Minute von unbekannten Adressen. Weitere warten bis zur nächsten Minute.`); }
          return { wait: (minute + 1) * MIN - t, busy: true };
        }
      }
      return null;
    },
    /** Falscher Schlüssel: { left } = Versuche bis zur Sperre, { wait } = jetzt gesperrt */
    fail(scope, ip) {
      const tag = tagOf(ip), e = entry(scope + ':' + tag), t = now();
      if (e.level && t - e.last > R.forget) e.level = 0;
      if (t - e.start > R.window) { e.n = 0; e.start = t; }
      e.n++; e.last = t;
      count(scope, 'fail');
      const m = Math.floor(t / MIN);
      if (fails.length && fails[fails.length - 1][0] === m) fails[fails.length - 1][1]++; else fails.push([m, 1]);
      const recent = failsRecent();
      if (!attack() && recent >= R.attack) {
        attackUntil = t + R.attackFor; attackScope = scope;
        const nets = new Set([...state].filter(([k, x]) => k.startsWith(scope + ':') && t - x.last < 10 * MIN).map(([k]) => k)).size;
        const ev = { kind: 'attack', scope, fails: recent, nets, until: attackUntil };
        note(ev, `${scope}: ${recent} falsche Schlüssel in 10 Minuten von ${nets} Adressen – Angriffsmodus bis ${new Date(attackUntil).toISOString()}. Unbekannte Adressen sind strenger begrenzt, bekannte Netze und Geräte mit Token starten weiter.`);
        try { alert(ev); } catch { /* Hinweis an Admins ist eine Zugabe */ }
      }
      const max = allowed(e, tag);
      if (e.n < max) return { left: max - e.n };
      let wait = R.locks[Math.min(e.level, R.locks.length - 1)];
      if (attack() && !isKnown(tag)) wait = Math.max(wait, R.strictLock);
      e.until = t + wait; e.level++; e.n = 0; e.start = t;
      count(scope, 'lock');
      const net = group(ip), inside = isKnown(tag);
      note({ kind: 'lock', scope, net, inside, level: e.level, min: Math.round(wait / MIN) },
        `${scope}: ${net} nach zu vielen falschen Schlüsseln für ${Math.round(wait / MIN)} min gesperrt (${e.level}. Sperre${inside ? ', bekanntes Netz' : ''}).`);
      return { wait };
    },
    /** Richtiger Schlüssel: Fehlversuche dieser Adresse vergessen, Adresse gilt als bekannt. Die Sperrstufe bleibt bis zum Verfallen. */
    ok(scope, ip) {
      const tag = tagOf(ip), e = state.get(scope + ':' + tag);
      if (e) { e.n = 0; e.start = now(); }
      count(scope, 'ok');
      const fresh = !isKnown(tag) || now() - known.get(tag) > DAY;
      known.delete(tag); known.set(tag, now());
      if (fresh || now() - saved > 10 * MIN) save();
    },
    /** Für die Verwaltung: Zustand, Protokoll (neueste zuerst) und Tageszahlen der letzten 30 Tage */
    report() {
      prune();
      const t = now();
      return {
        attack: attack() ? { until: attackUntil, scope: attackScope } : null,
        locked: [...state.values()].filter((e) => e.until > t).length,
        known: [...known.values()].filter((at) => t - at < R.known).length,
        events: events.slice().reverse(),
        days: Object.entries(days).sort(([a], [b]) => (a < b ? 1 : -1)).map(([day, s]) => ({ day, ...s })),
        rules: { free: R.free, freeKnown: R.freeKnown, locks: R.locks.map((x) => x / MIN), attack: R.attack, keepDays: R.keepLog / DAY },
      };
    },
    /** Protokoll leeren (Admin); Sperren und bekannte Netze bleiben */
    clearLog() { events = []; days = {}; save(); },
    status: () => ({ attack: attack(), addresses: state.size, known: known.size }),
  };
};
module.exports.group = group;
module.exports.RULES = RULES;
