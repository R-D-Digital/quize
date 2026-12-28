'use strict';
/*
 * Speicher für Konten, Organisationen und KI-Verbindungen: SQLite (in Node eingebaut), je Organisation eine eigene Datei
 *
 *   data/plattform.db            Admins, Konten ohne Organisation, Liste der Organisationen, KI-Apps (ohne Personen)
 *   data/orgs/<id>/konten.db     alles einer Organisation: ihre Konten samt KI-Verbindungen, Mitglieder, Codes, Schlüssel, Protokoll
 *
 * - Jedes Konto liegt an genau einem Ort: Admins und Konten ohne Organisation in plattform.db, alle anderen in ihrer
 *   Stammorganisation (die, in der sie schon liegen, sonst die älteste ihrer Organisationen). Weitere Organisationen
 *   kennen nur ID und Rolle. Ändert sich das, zieht das Konto beim nächsten Speichern um.
 * - Gearbeitet wird im Arbeitsspeicher (teachers, orgs, oauth). flush() schreibt nur geänderte Zeilen. Umzug: erst in die neue
 *   Datei, dann aus der alten. Bricht es dazwischen ab, gewinnt beim nächsten Start die neuere Fassung (rev).
 * - Neben jeder Datei liegt eine Kopie des letzten Stands (.bak). Ist die Datei beschädigt oder weg, kommt die Kopie zurück.
 *   Geht das nicht: Ohne plattform.db startet QuizE nicht. Ohne die Datei einer Organisation ist nur diese gesperrt (locked);
 *   sie wird nie leer neu angelegt oder überschrieben.
 * - Umstellung: Beim ersten Start übernimmt QuizE teachers.json, orgs.json und oauth.json, vergleicht alles und benennt sie in
 *   ….vor-sqlite um. Nach 14 Tagen werden sie gelöscht (sonst blieben gelöschte Konten darin stehen).
 * - Node ohne SQLite (vor 22.13): Es bleibt bei den drei JSON-Dateien. Die Umstellung folgt von selbst mit neuerem Node.
 * - admin.js ändert die Dateien bei laufendem Server und meldet das über data/konten.stand (sync).
 */
const fs = require('fs');
const path = require('path');
const { isDeepStrictEqual } = require('util');
const store = require('./store');

let sqlite = null;
{
  const warn = process.emitWarning; // Node 22 meldet SQLite bei jedem Start als „experimental“
  process.emitWarning = () => {};
  try { sqlite = require('node:sqlite'); } catch { /* älteres Node: JSON-Dateien */ }
  process.emitWarning = warn;
}

const VERSION = 1; // Aufbau der Dateien (PRAGMA user_version)
const TABLES = ['info', 'organisation', 'konto', 'mitglied', 'ki'];
const OLD = ['teachers.json', 'orgs.json', 'oauth.json'];
const KEEP_OLD_MS = 14 * 864e5;
const LOG_MS = 90 * 864e5; // so lange bleibt ein Eintrag im Protokoll
const ID_RE = /^[a-z0-9]{1,40}$/i;
const PLATFORM = ''; // Schlüssel der Plattform-Datei, sonst die ID der Organisation

const dict = (o) => Object.setPrototypeOf(o || {}, null); // ohne Prototyp: „__proto__“ als ID findet nichts
const plain = (o) => JSON.parse(JSON.stringify(o));
const emptyTables = () => Object.fromEntries(TABLES.map((t) => [t, new Map()]));
const rm = (f) => fs.rmSync(f, { force: true });

// ------------------------------------------------------------------ eine Datei
/** Beschädigt (Kopie holen) oder nur gerade nicht lesbar (Rechte, gesperrt, Platte)? */
const isDamage = (e) => e.damaged || [11, 26].includes(e.errcode & 0xff); // SQLITE_CORRUPT, SQLITE_NOTADB
const damage = (text) => Object.assign(new Error(text), { damaged: true });

function connect(file, create) {
  if (create) {
    fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
    fs.closeSync(fs.openSync(file, 'wx', 0o600));
    const dir = path.dirname(file), up = path.dirname(dir);
    if (path.basename(file) === 'konten.db') { store.keepOwner(up, path.join(path.dirname(up), '-')); store.keepOwner(dir, path.join(up, '-')); }
    store.keepOwner(file, path.join(dir, '-'));
  } else fs.accessSync(file, fs.constants.R_OK | fs.constants.W_OK); // SQLite würde eine fehlende Datei leer anlegen
  const db = new sqlite.DatabaseSync(file);
  try {
    // secure_delete: gelöschte Daten werden überschrieben, nicht nur freigegeben
    db.exec('PRAGMA busy_timeout=5000; PRAGMA journal_mode=DELETE; PRAGMA synchronous=FULL; PRAGMA secure_delete=ON;');
    if (create) {
      db.exec(`BEGIN; ${TABLES.map((t) => `CREATE TABLE ${t} (id TEXT PRIMARY KEY, rev INTEGER NOT NULL, daten TEXT NOT NULL);`).join(' ')}
        CREATE TABLE protokoll (at INTEGER NOT NULL, daten TEXT NOT NULL); PRAGMA user_version=${VERSION}; COMMIT;`);
    }
    return db;
  } catch (e) { db.close(); throw e; }
}
/** Alles lesen und prüfen → { info: Map(id → { rev, json }), … } */
function readTables(file) {
  const db = connect(file);
  try {
    const check = db.prepare('PRAGMA quick_check').get().quick_check;
    if (check !== 'ok') throw damage(check);
    const v = db.prepare('PRAGMA user_version').get().user_version;
    if (v > VERSION) throw new Error('stammt aus einer neueren QuizE-Version');
    if (v < VERSION) throw damage('unvollständig');
    const out = emptyTables();
    for (const t of TABLES) for (const r of db.prepare(`SELECT id, rev, daten FROM ${t} ORDER BY rowid`).all()) {
      try { JSON.parse(r.daten); } catch { throw damage(`Eintrag in ${t} nicht lesbar`); }
      out[t].set(r.id, { rev: Number(r.rev), json: r.daten });
    }
    return out;
  } finally { db.close(); }
}
/** Kopie des letzten Stands; die Schreibsperre hält die Datei dabei unverändert */
function copyDb(db, file) {
  const bak = file + '.bak', tmp = `${bak}.${process.pid}.tmp`;
  try {
    db.exec('BEGIN IMMEDIATE');
    try { fs.copyFileSync(file, tmp); } finally { db.exec('ROLLBACK'); }
    fs.chmodSync(tmp, 0o600);
    store.keepOwner(tmp, file);
    fs.renameSync(tmp, bak);
  } catch (e) {
    try { rm(tmp); rm(bak); } catch { /* egal */ } // lieber keine Kopie als eine veraltete
    console.error(`[QuizE] Kopie ${bak} nicht gespeichert: ${e.message}`);
  }
}
const mtime = (f) => { try { return fs.statSync(f).mtimeMs; } catch { return -1; } };
/** Lesen; beschädigt oder verschwunden → Kopie zurückholen, sonst Fehler */
function loadFile(file) {
  let err;
  try {
    const t = readTables(file);
    if (mtime(file + '.bak') < mtime(file)) { const db = connect(file); try { copyDb(db, file); } finally { db.close(); } }
    return t;
  } catch (e) { err = e; }
  const missing = err.code === 'ENOENT';
  if (missing || isDamage(err)) {
    let t = null;
    try { t = readTables(file + '.bak'); } catch { /* unten */ }
    if (t) {
      const tmp = `${file}.${process.pid}.tmp`;
      fs.copyFileSync(file + '.bak', tmp);
      fs.chmodSync(tmp, 0o600);
      store.keepOwner(tmp, file + '.bak');
      if (!missing) fs.renameSync(file, file + '.defekt');
      rm(file + '-journal'); // gehört zur alten Datei und darf nicht auf die Kopie angewendet werden
      fs.renameSync(tmp, file);
      console.error(`[QuizE] ${file} ${missing ? 'fehlte' : 'war beschädigt'}. Der letzte gute Stand ist wiederhergestellt${missing ? '' : `, die beschädigte Datei liegt unter ${file}.defekt`}.`);
      return t;
    }
  }
  console.error(`[QuizE] ${file} ${missing ? 'fehlt' : `ist nicht lesbar (${err.message})`}. Es wird nichts überschrieben. Bitte die Datei aus einer Datensicherung zurückholen.`);
  throw new store.DataError(file, err);
}

// ------------------------------------------------------------------ alle Dateien eines Datenordners
/** Gemeinsamer Stand im Arbeitsspeicher; dieselben Objekte bleiben über sync() hinweg gültig */
const newState = () => ({ teachers: dict(), orgs: dict(), oauth: { clients: dict(), grants: dict(), tokens: dict() }, meta: {}, locked: new Map() });
function refill(target, from) { for (const k of Object.keys(target)) delete target[k]; Object.assign(target, from); }
/** Abgelaufene Tokens und Verbindungen ohne Konto nicht mehr aufheben */
function pruneOauth(state) {
  const { grants, tokens } = state.oauth, now = Date.now();
  for (const [k, g] of Object.entries(grants)) if (!state.teachers[g.tid]) delete grants[k];
  for (const [h, t] of Object.entries(tokens)) if (t.exp < now || !grants[t.grantId]) delete tokens[h];
}

function sqlEngine(base, state) {
  const file = (key) => (key ? path.join(base, 'orgs', key, 'konten.db') : path.join(base, 'plattform.db'));
  let known = new Map(); // Datei → was darin steht (Tabelle → Map(id → JSON))
  let place = new Map(); // Konto → Datei
  let lastRev = 0;
  const logs = [];

  function load() {
    const disk = new Map([[PLATFORM, loadFile(file(PLATFORM))]]);
    const listed = new Map([...disk.get(PLATFORM).organisation].map(([oid, r]) => [oid, JSON.parse(r.json)]));
    let dirs = [];
    try { dirs = fs.readdirSync(path.join(base, 'orgs')).filter((d) => ID_RE.test(d)); } catch { /* noch keine */ }
    const locked = new Map();
    for (const oid of new Set([...listed.keys(), ...dirs])) {
      const f = file(oid);
      if (!listed.has(oid) && !fs.existsSync(f) && !fs.existsSync(f + '.bak')) continue; // leerer Ordner
      try {
        const t = loadFile(f);
        if (!t.info.has('org')) throw new store.DataError(f, new Error('ohne Organisation'));
        disk.set(oid, t);
      } catch { locked.set(oid, { name: (listed.get(oid) || {}).name || oid }); }
    }
    // Ein Eintrag in zwei Dateien (Umzug unterbrochen, einzelne Datei zurückgeholt): Die neuere Fassung gilt, flush() löscht die andere
    const pick = (table) => {
      const best = new Map();
      for (const [key, t] of disk) for (const [id, r] of t[table]) { const b = best.get(id); if (!b || r.rev > b.rev) best.set(id, { ...r, key }); }
      return best;
    };
    const accounts = pick('konto'), ki = pick('ki');
    place = new Map([...accounts].map(([id, r]) => [id, r.key]));
    refill(state.teachers, Object.fromEntries([...accounts].map(([id, r]) => [id, JSON.parse(r.json)]).sort((a, b) => (a[1].createdAt || 0) - (b[1].createdAt || 0))));
    refill(state.orgs, Object.fromEntries([...disk].filter(([key]) => key).map(([oid, t]) => [oid,
      { ...JSON.parse(t.info.get('org').json), members: Object.fromEntries([...t.mitglied].map(([id, r]) => [id, JSON.parse(r.json)])) }])));
    const part = (p) => Object.fromEntries([...ki].filter(([id]) => id.startsWith(p + ':')).map(([id, r]) => [id.slice(2), JSON.parse(r.json)]));
    refill(state.oauth.clients, part('c')); refill(state.oauth.grants, part('g')); refill(state.oauth.tokens, part('t'));
    const stand = disk.get(PLATFORM).info.get('stand');
    refill(state.meta, stand ? JSON.parse(stand.json) : {});
    state.locked.clear();
    for (const [k, v] of locked) state.locked.set(k, v);
    known = new Map([...disk].map(([key, t]) => [key, Object.fromEntries(TABLES.map((n) => [n, new Map([...t[n]].map(([id, r]) => { lastRev = Math.max(lastRev, r.rev); return [id, r.json]; }))]))]));
  }

  /** In welche Datei gehört das Konto? */
  function homeOf(t, orgs) {
    const mine = t.admin ? [] : orgs.filter((o) => o.members[t.id]);
    if (!mine.length) return PLATFORM;
    const now = place.get(t.id);
    return (mine.find((o) => o.id === now) || mine[0]).id;
  }
  function wanted() {
    const want = new Map([[PLATFORM, emptyTables()]]);
    const orgs = Object.values(state.orgs).sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
    const root = want.get(PLATFORM);
    root.info.set('stand', JSON.stringify(state.meta));
    for (const o of orgs) {
      const { members, ...info } = o, t = emptyTables();
      t.info.set('org', JSON.stringify(info));
      for (const [tid, role] of Object.entries(members)) t.mitglied.set(tid, JSON.stringify(role));
      want.set(o.id, t);
      root.organisation.set(o.id, JSON.stringify({ name: o.name }));
    }
    for (const [oid, l] of state.locked) root.organisation.set(oid, JSON.stringify({ name: l.name })); // gesperrt heißt nicht gelöscht
    const home = new Map();
    for (const t of Object.values(state.teachers)) {
      const key = homeOf(t, orgs);
      home.set(t.id, key);
      want.get(key).konto.set(t.id, JSON.stringify(t));
    }
    const { clients, grants, tokens } = state.oauth;
    for (const [id, c] of Object.entries(clients)) root.ki.set('c:' + id, JSON.stringify(c));
    for (const [id, g] of Object.entries(grants)) want.get(home.get(g.tid)).ki.set('g:' + id, JSON.stringify(g));
    for (const [id, t] of Object.entries(tokens)) want.get(home.get(grants[t.grantId].tid)).ki.set('t:' + id, JSON.stringify(t));
    return { want, home };
  }

  /** Zeilen einer Datei in einem Zug schreiben und löschen: ganz oder gar nicht */
  function write(key, rows, gone, notes) {
    const f = file(key), create = !known.has(key);
    let db;
    try {
      db = connect(f, create);
      db.exec('BEGIN IMMEDIATE');
      try {
        for (const [table, id, json] of rows) db.prepare(`INSERT INTO ${table} (id, rev, daten) VALUES (?, ?, ?) ON CONFLICT(id) DO UPDATE SET rev = excluded.rev, daten = excluded.daten`).run(id, lastRev, json);
        for (const [table, id] of gone) db.prepare(`DELETE FROM ${table} WHERE id = ?`).run(id);
        if (notes.length) db.prepare('DELETE FROM protokoll WHERE at < ?').run(Date.now() - LOG_MS);
        for (const n of notes) db.prepare('INSERT INTO protokoll (at, daten) VALUES (?, ?)').run(n.at, JSON.stringify(n));
        db.exec('COMMIT');
      } catch (e) { try { db.exec('ROLLBACK'); } catch { /* schon beendet */ } throw e; }
      if (create) known.set(key, emptyTables());
      const k = known.get(key);
      for (const [table, id, json] of rows) k[table].set(id, json);
      for (const [table, id] of gone) k[table].delete(id);
      copyDb(db, f);
    } catch (e) {
      if (create && !known.has(key)) { try { if (db) db.close(); db = null; rm(f); } catch { /* egal */ } }
      console.error(`[QuizE] ${f} nicht gespeichert: ${e.message}`);
      throw new store.DataError(f, e);
    } finally { if (db) db.close(); }
  }

  function flush() {
    pruneOauth(state);
    const { want, home } = wanted();
    lastRev = Math.max(Date.now(), lastRev + 1);
    const later = new Map(), steps = [];
    for (const [key, w] of want) {
      const k = known.get(key) || emptyTables(), rows = [], gone = [];
      for (const table of TABLES) {
        for (const [id, json] of w[table]) if (k[table].get(id) !== json) rows.push([table, id, json]);
        for (const id of k[table].keys()) {
          if (w[table].has(id)) continue;
          const moved = (table === 'konto' || table === 'ki') && [...want.values()].some((x) => x[table].has(id));
          if (!moved) gone.push([table, id]); else { if (!later.has(key)) later.set(key, []); later.get(key).push([table, id]); }
        }
      }
      const notes = logs.filter((n) => (n.oid && want.has(n.oid) ? n.oid : home.get(n.tid) || PLATFORM) === key);
      if (rows.length || gone.length || notes.length || !known.has(key)) steps.push([key, rows, gone, notes]);
    }
    // neue Organisationen vor der Plattform-Datei: Was in der Liste steht, gibt es dann auch
    for (const [key, rows, gone, notes] of steps.sort((a, b) => known.has(a[0]) - known.has(b[0]))) {
      write(key, rows, gone, notes.map(({ at, by, text }) => ({ at, by, text })));
      for (const n of notes) logs.splice(logs.indexOf(n), 1);
    }
    for (const [key, gone] of later) write(key, [], gone, []);
    place = home;
    for (const key of [...known.keys()]) if (!want.has(key)) { fs.rmSync(path.dirname(file(key)), { recursive: true, force: true }); known.delete(key); }
  }

  /** Protokoll aller lesbaren Dateien, neueste zuerst: [{ at, by, text, org }] */
  function history() {
    const out = [];
    for (const key of known.keys()) {
      const db = connect(file(key));
      try { for (const r of db.prepare('SELECT daten FROM protokoll WHERE at >= ?').all(Date.now() - LOG_MS)) out.push({ ...JSON.parse(r.daten), org: key ? (state.orgs[key] || {}).name || key : null }); } finally { db.close(); }
    }
    return out.sort((a, b) => b.at - a.at);
  }
  /** Alte Einträge auch ohne neue löschen (täglich) */
  function purgeLog() {
    for (const key of known.keys()) {
      const db = connect(file(key));
      try { if (db.prepare('DELETE FROM protokoll WHERE at < ?').run(Date.now() - LOG_MS).changes) copyDb(db, file(key)); } finally { db.close(); }
    }
  }
  return { load, flush, history, purgeLog, note: (n) => logs.push(n), homeOf: (tid) => place.get(tid) };
}

/** Node ohne SQLite: dieselben Daten in den bisherigen JSON-Dateien */
function jsonEngine(base, state) {
  const F = OLD.map((n) => path.join(base, n)), B = { backup: true };
  let last = [];
  const parts = () => [state.teachers, state.orgs, state.oauth];
  return {
    load() {
      const [t, o, a] = F.map((f) => store.readJson(f, null, B));
      refill(state.teachers, t || {}); refill(state.orgs, o || {});
      for (const k of ['clients', 'grants', 'tokens']) refill(state.oauth[k], (a && a[k]) || {});
      refill(state.meta, { orgs: !!o });
      last = parts().map((x) => JSON.stringify(x));
      if (!o) last[1] = null;
    },
    flush() {
      pruneOauth(state);
      parts().forEach((x, i) => { const s = JSON.stringify(x); if (s === last[i] || (i === 1 && !state.meta.orgs)) return; store.writeJson(F[i], x, B); last[i] = s; });
    },
    history: () => [], purgeLog() {}, note() {}, homeOf: () => PLATFORM,
  };
}

// ------------------------------------------------------------------ Umstellung von den JSON-Dateien
function migrate(DATA) {
  const stage = path.join(DATA, '.umstellung'), orgsDir = path.join(DATA, 'orgs');
  if (fs.existsSync(orgsDir)) {
    // Mit .umstellung: abgebrochener Versuch. Ohne: plattform.db ist verloren gegangen – nie mit alten Daten überschreiben
    if (!fs.existsSync(stage)) throw new Error('data/plattform.db fehlt, aber data/orgs gibt es. Bitte plattform.db aus einer Datensicherung zurückholen.');
    fs.rmSync(orgsDir, { recursive: true, force: true });
  }
  fs.rmSync(stage, { recursive: true, force: true });
  fs.mkdirSync(stage, { recursive: true, mode: 0o700 });
  const from = newState();
  jsonEngine(DATA, from).load(); // beschädigt und ohne Kopie: Fehler, nichts wird angefasst
  const old = OLD.some((n) => fs.existsSync(path.join(DATA, n)));
  if (old) from.meta.since = Date.now();
  sqlEngine(stage, from).flush();
  const check = newState();
  sqlEngine(stage, check).load();
  for (const k of ['teachers', 'orgs', 'oauth', 'meta']) if (!isDeepStrictEqual(plain(check[k]), plain(from[k]))) throw new Error(`Umstellung auf SQLite abgebrochen: ${k} stimmt nach dem Übernehmen nicht überein. Die alten Dateien sind unverändert.`);
  if (fs.existsSync(path.join(stage, 'orgs'))) fs.renameSync(path.join(stage, 'orgs'), orgsDir);
  for (const n of ['plattform.db.bak', 'plattform.db']) if (fs.existsSync(path.join(stage, n))) fs.renameSync(path.join(stage, n), path.join(DATA, n)); // plattform.db zuletzt: ab hier gilt SQLite
  if (old) console.error(`[QuizE] Konten auf SQLite umgestellt: ${Object.keys(from.teachers).length} Konten, ${Object.keys(from.orgs).length} Organisationen.`);
}
/** Alte JSON-Dateien beiseitelegen und nach 14 Tagen samt Kopien löschen */
function retireOld(DATA, state) {
  const since = state.meta.since || 0;
  fs.rmSync(path.join(DATA, '.umstellung'), { recursive: true, force: true });
  for (const n of OLD) {
    const f = path.join(DATA, n);
    if (fs.existsSync(f)) {
      if (mtime(f) > since) { console.error(`[QuizE] ${f} ist neuer als die Umstellung auf SQLite und wird nicht benutzt. Bitte prüfen und die Datei entfernen.`); continue; }
      fs.renameSync(f, f + '.vor-sqlite');
      try { fs.chmodSync(f + '.vor-sqlite', 0o600); } catch { /* Rechte je nach Dateisystem */ }
    }
    if (!since) continue;
    rm(f + '.bak');
    if (Date.now() - since > KEEP_OLD_MS) { rm(f + '.vor-sqlite'); rm(f + '.defekt'); }
  }
}

/**
 * Datenordner öffnen. create: false (admin.js) legt nichts an und stellt nicht um – das macht der Server.
 * → { teachers, orgs, oauth, meta, locked, flush, sync, touch, note, history, tidy, sql, homeOf }
 */
function open(DATA, { create = true } = {}) {
  const root = path.join(DATA, 'plattform.db'), mark = path.join(DATA, 'konten.stand');
  const exists = fs.existsSync(root) || fs.existsSync(root + '.bak');
  if (!sqlite && exists) throw new Error(`Die Konten liegen in SQLite-Dateien. Dafür braucht QuizE Node.js 22.13 oder neuer, hier läuft ${process.versions.node}.`);
  if (sqlite && !exists) {
    if (!create) throw new Error('Die Konten sind noch nicht angelegt oder umgestellt. Bitte QuizE zuerst einmal starten.');
    migrate(DATA);
  }
  if (!sqlite && create) console.error(`[QuizE] Node.js ${process.versions.node} hat kein SQLite. Konten bleiben in JSON-Dateien, bis Node.js 22.13 oder neuer läuft.`);
  const state = newState();
  const engine = (sqlite ? sqlEngine : jsonEngine)(DATA, state);
  let seen = mtime(mark);
  engine.load();
  if (sqlite && create) { retireOld(DATA, state); engine.flush(); } // flush: doppelte Einträge nach einem unterbrochenen Umzug auflösen
  return {
    ...state, sql: !!sqlite, flush: engine.flush, history: engine.history, homeOf: engine.homeOf,
    /** Eintrag im Protokoll, geschrieben mit dem nächsten flush(). Wohin: Organisation oid, sonst die Datei des Kontos tid */
    note: (by, text, { oid, tid } = {}) => engine.note({ at: Date.now(), by, text, oid, tid }),
    /** Hat admin.js etwas geändert? Dann neu lesen → true */
    sync() { const m = mtime(mark); if (m === seen) return false; engine.load(); seen = m; return true; },
    touch() { fs.writeFileSync(mark, String(Date.now()), { mode: 0o600 }); store.keepOwner(mark, path.join(DATA, '-')); },
    tidy() { if (sqlite) { retireOld(DATA, state); engine.purgeLog(); } },
  };
}

module.exports = { open };
