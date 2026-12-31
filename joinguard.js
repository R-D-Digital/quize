'use strict';
/*
 * Schutz des Beitritts – so gebaut, dass Klassen hinter einer gemeinsamen Adresse (Schulnetz) nichts davon merken.
 *
 * codeGuard: Durchprobieren von Codes
 * - Gezählt werden je Adresse nur verschiedene falsche Codes. Vertippen, alte Links und richtige Codes zählen nicht mit.
 * - Danach gehen von dort nur noch Codes, zu denen es einen Bezug gibt: Schlüssel aus dem QR-Code, eigene Teilnahme oder
 *   jemand aus demselben Netz ist schon dabei (Host oder Mitspielende). Im Klassenraum geht das Eintippen also weiter.
 *   Für alles andere ist die Antwort dieselbe, egal ob es den Code gibt.
 * - Adressen stehen nur im Arbeitsspeicher, als gekürzte HMAC-Werte mit einem Schlüssel, der jeden Neustart wechselt.
 *
 * joinGate: Warteraum bei auffällig vielen Beitritten, für Sitzungen und Tabellen-Spiele (g = Sitzung bzw. Spiel)
 * - '' (normal): Alle sind sofort dabei.
 * - 'check' (unsichtbar): Es kommen sehr viele Beitritte oder viele, die sich nie verbinden (Skript). Neue zählen erst mit,
 *   wenn ihre Seite verbunden ist. Echte Geräte tun das sofort und merken nichts.
 * - 'hold': Auch die verbundenen Geräte sind auffällig viele. Neue warten, bis der Host sie einlässt. Ist kein Host da
 *   (Hausaufgabe), kommen sie nach und nach von selbst hinein. Mit g.noGate (Schalter „Einlass“ beim Starten aus) gibt es diesen Modus nicht.
 * - Wer schon dabei ist, bleibt es. Nur wer in der auffälligen Zeit dazukam und noch nichts beantwortet hat, wartet mit.
 */
const crypto = require('node:crypto');
const { group } = require('./keyguard');

const SEC = 1e3, MIN = 60e3;

function codeGuard({ secret, now = Date.now, max = 200, window = 10 * MIN, keep = 20000 } = {}) {
  const salt = crypto.randomBytes(16);
  const tag = (ip) => crypto.createHmac('sha256', salt).update(group(ip)).digest('base64url').slice(0, 16);
  const wrong = new Map(); // Adresse → { at, codes }
  const nets = new Map();  // Code → Adressen, aus denen jemand dabei ist
  /** Schlüssel im QR-Code: aus Code und Startzeit berechnet, gespeichert wird nichts */
  const keyOf = (code, createdAt) => crypto.createHmac('sha256', secret).update(`quize-join.${code}.${createdAt}`).digest('base64url').slice(0, 8);
  const keyOk = (code, createdAt, key) => {
    const a = Buffer.from(String(key || '')), b = Buffer.from(keyOf(code, createdAt));
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  };
  function trust(ip, code) {
    if (!nets.has(code)) nets.set(code, new Set());
    const set = nets.get(code);
    if (set.size < 1000) set.add(tag(ip));
  }
  /** Darf diese Adresse etwas über den Code erfahren? createdAt = null: Den Code gibt es nicht. member() = gültige Teilnahme */
  function allow(ip, code, { createdAt = null, key = '', member = () => false } = {}) {
    const t = tag(ip), now_ = now();
    let w = wrong.get(t);
    if (w && now_ - w.at > window) { wrong.delete(t); w = null; }
    if (createdAt == null) {
      if (!w) {
        if (wrong.size >= keep) wrong.delete(wrong.keys().next().value);
        wrong.set(t, w = { at: now_, codes: new Set() });
      }
      if (w.codes.size < max) w.codes.add(code); // darüber nicht weiter merken
      return w.codes.size < max;
    }
    if ((key && keyOk(code, createdAt, key)) || member()) { trust(ip, code); return true; }
    return !w || w.codes.size < max || !!nets.get(code)?.has(t);
  }
  /** Regelmäßig: Abgelaufenes und beendete Codes vergessen */
  function prune(exists) {
    for (const [t, w] of wrong) if (now() - w.at > window) wrong.delete(t);
    for (const code of nets.keys()) if (!exists(code)) nets.delete(code);
  }
  return { allow, trust, keyOf, prune };
}

const RULES = {
  burst: [60, 5 * SEC],     // so viele in so kurzer Zeit gelten als auffällig …
  many: [200, MIN],         // … oder so viele auf längere Sicht
  easy: 4, easyFor: 15 * MIN, // nach „Alle einlassen“ erst wieder beim Vierfachen
  ghosts: 12, ghostAge: 15 * SEC, // Beitritte, die sich so lange nicht verbunden haben
  recent: 2 * MIN,          // so lange zählen Beitritte als neu
  calm: 30 * SEC, calmHold: 2 * MIN, // ohne neue Beitritte wieder normal
  lost: MIN,                // wartet, ist aber nicht (mehr) verbunden: vergessen
  room: 600,                // Plätze im Warteraum
  tabs: 8,                  // offene Verbindungen je wartender Person
  alone: 30 * SEC, step: 2 * SEC, // ohne Host: danach alle zwei Sekunden eine Person einlassen
};

/**
 * enter(g, p, clients): Person aufnehmen, ihre offenen Verbindungen gehören ab jetzt zur Sitzung. pull(g, pid): wieder herausnehmen → { p, clients }
 * oder null (hat schon mitgemacht). full(g): kein Platz mehr. wait(g, p, clients): Warteansicht senden. bye(clients, gone): verabschieden. changed(g): Host-Ansicht neu.
 */
function joinGate({ enter, pull, full, wait, bye, changed, now = Date.now, rules = {}, timer = true }) {
  const R = { ...RULES, ...rules };
  const all = new WeakMap(), busy = new Set(); // busy: Sitzungen im Modus check oder hold
  const of = (g) => {
    let G = all.get(g);
    if (!G) all.set(g, G = { mode: '', joins: [], links: [], fresh: new Map(), waiting: new Map(), easy: 0, last: 0, alone: 0, stepped: 0 });
    return G;
  };
  const here = (w) => w.clients.size > 0;
  const lined = (G) => [...G.waiting.values()].filter(here);
  /** Fenster (ms), in dem es auffällig viele waren, sonst 0. list = aufsteigende Zeitpunkte */
  function rush(G, list) {
    const t = now(), f = G.easy > t ? R.easy : 1;
    while (list.length && t - list[0] > R.many[1]) list.shift();
    if (list.length > R.many[0] * f) return R.many[1];
    let n = 0;
    for (let i = list.length - 1; i >= 0 && t - list[i] <= R.burst[1]; i--) n++;
    return n > R.burst[0] * f ? R.burst[1] : 0;
  }
  const note = (list, limit) => { list.push(now()); if (list.length > limit) list.shift(); };
  const LOG = R.many[0] * R.easy + 100;
  function setMode(g, G, mode) {
    G.mode = mode; G.alone = 0;
    if (mode || G.waiting.size) busy.add(g); else busy.delete(g);
  }
  /** Beruhigt? Dann wieder normal; Verlorene vergessen */
  function settle(g, G) {
    const t = now();
    for (const [pid, w] of G.waiting) if (!here(w) && t - w.at > R.lost) G.waiting.delete(pid);
    if (G.mode && !G.waiting.size && t - G.last > (G.mode === 'hold' ? R.calmHold : R.calm)) setMode(g, G, '');
  }
  function letIn(g, G, pid) {
    const w = G.waiting.get(pid);
    if (!w || full(g)) return false;
    G.waiting.delete(pid);
    enter(g, w.p, w.clients);
    return true;
  }
  /** Mitgezogene aus der auffälligen Zeit: ohne Antwort zurück in den Warteraum */
  function pullBack(g, G, since) {
    for (const [pid, f] of G.fresh) {
      if (f.at < since) continue;
      const x = pull(g, pid);
      G.fresh.delete(pid);
      if (!x) continue;
      G.waiting.set(pid, { p: x.p, at: now(), clients: x.clients });
    }
  }
  function hold(g, G, span) {
    setMode(g, G, 'hold');
    pullBack(g, G, now() - span);
    for (const w of lined(G)) wait(g, w.p, w.clients);
    changed(g);
  }
  const api = {
    /** Neue Person: 'in' (sofort aufnehmen), 'wait' (vorgemerkt) oder 'full' */
    arrive(g, p) {
      const G = of(g), t = now();
      settle(g, G);
      G.last = t;
      note(G.joins, LOG);
      for (const [pid, f] of G.fresh) if (t - f.at > R.recent) G.fresh.delete(pid);
      if (!G.mode) {
        const ghosts = [...G.fresh.values()].filter((f) => !f.linked && t - f.at > R.ghostAge).length;
        if (rush(G, G.joins) || ghosts >= R.ghosts) {
          setMode(g, G, 'check');
          for (const [pid, f] of [...G.fresh]) if (!f.linked) { // was sich nie verbunden hat, zählt erst einmal nicht mehr mit
            const x = pull(g, pid);
            G.fresh.delete(pid);
            if (x) G.waiting.set(pid, { p: x.p, at: f.at, clients: x.clients });
          }
        }
      }
      if (!G.mode) { G.fresh.set(p.id, { at: t, linked: false }); return 'in'; }
      if (G.waiting.size >= R.room) {
        const lost = [...G.waiting].find(([, w]) => !here(w));
        if (!lost) return 'full';
        G.waiting.delete(lost[0]);
      }
      G.waiting.set(p.id, { p, at: t, clients: new Set() });
      return 'wait';
    },
    /** Wartende Person mit diesem Zugang (ok prüft das Token) */
    find(g, pid, ok) { const w = all.get(g)?.waiting.get(String(pid || '')); return w && ok(w.p) ? w.p : null; },
    names: (g) => [...(all.get(g)?.waiting.values() || [])].map((w) => w.p.name),
    /** Verbindung einer wartenden Person steht → true, wenn sie jetzt dabei ist (enter wurde aufgerufen) */
    link(g, pid, res) {
      const G = of(g), w = G.waiting.get(pid);
      const first = !here(w);
      w.clients.add(res);
      if (w.clients.size > R.tabs) { const old = w.clients.values().next().value; w.clients.delete(old); old.end(); }
      if (G.mode !== 'hold') {
        if (first) note(G.links, LOG);
        const span = !g.noGate && rush(G, G.links);
        if (!span) {
          if (letIn(g, G, pid)) { G.fresh.set(pid, { at: now(), linked: true }); return true; }
        } else { hold(g, G, span); return false; } // sendet auch dieser Verbindung den Wartestand
      }
      wait(g, w.p, [res]);
      if (first) changed(g);
      return false;
    },
    /** Verbindung einer Person, die schon dabei ist */
    linked(g, pid) {
      const G = all.get(g), f = G?.fresh.get(pid);
      if (!f || f.linked) return;
      f.linked = true;
      note(G.links, LOG);
      const span = !g.noGate && rush(G, G.links);
      if (span && G.mode !== 'hold') hold(g, G, span);
    },
    /** Verbindung einer wartenden Person weg */
    unlink(g, pid, res) {
      const G = all.get(g), w = G?.waiting.get(pid);
      if (!w || !w.clients.delete(res)) return;
      if (!here(w)) { w.at = now(); if (G.mode === 'hold') changed(g); }
    },
    /** Host: eine Person oder alle einlassen. Alle: Danach ist es wieder wie immer */
    admit(g, pid) {
      const G = of(g);
      let n = 0;
      if (pid) { if (letIn(g, G, pid)) n++; } else {
        G.easy = now() + R.easyFor;
        setMode(g, G, '');
        for (const w of lined(G)) if (letIn(g, G, w.p.id)) n++;
      }
      changed(g);
      return n;
    },
    refuse(g, pid) {
      const G = of(g);
      const list = pid ? [G.waiting.get(pid)].filter(Boolean) : lined(G);
      for (const w of list) { G.waiting.delete(w.p.id); bye(w.clients, false); }
      changed(g);
      return list.length;
    },
    /** Für den Host: nur verbundene Geräte, die auf ihn warten */
    room(g) {
      const G = all.get(g);
      if (!G || G.mode !== 'hold') return null;
      const list = lined(G);
      return list.length ? { n: list.length, list: list.slice(0, 60).map(({ p }) => ({ id: p.id, name: p.name, ...(p.avatar ? { avatar: p.avatar } : {}) })) } : null;
    },
    clients: (g) => [...(all.get(g)?.waiting.values() || [])].flatMap((w) => [...w.clients]),
    /** Sitzung vorbei */
    close(g) {
      const G = all.get(g);
      if (!G) return;
      for (const w of G.waiting.values()) bye(w.clients, true);
      busy.delete(g); all.delete(g);
    },
    tick() {
      for (const g of busy) {
        const G = of(g), t = now();
        settle(g, G);
        if (G.mode !== 'hold') { for (const w of lined(G)) letIn(g, G, w.p.id); if (!G.mode && !G.waiting.size) busy.delete(g); continue; } // war gerade voll: nachrücken
        if (g.teacherClients.size) { G.alone = 0; continue; }
        G.alone ||= t;
        const next = t - G.alone >= R.alone && lined(G)[0];
        if (next) letIn(g, G, next.p.id);
      }
    },
    mode: (g) => all.get(g)?.mode || '',
  };
  if (timer) setInterval(() => api.tick(), R.step).unref();
  return api;
}

module.exports = { codeGuard, joinGate, RULES };
