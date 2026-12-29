'use strict';
/*
 * Updates ohne SSH: QuizE fragt regelmäßig bei der Update-Adresse nach, ob es eine neuere Version gibt.
 * Admins sehen den Hinweis beim Anmelden und installieren das Update in der Verwaltung (Tab „Update“).
 *
 * - Update-Adresse: config.updateUrl (Standard: https://updates.quize.net/latest.json); config.updates = false schaltet ab.
 * - latest.json: { version, file, size, sha256, date, notes, sig }. sig ist eine Ed25519-Signatur über die übrigen Felder,
 *   erzeugt von tools/release.js mit dem privaten Schlüssel (tools/keys/, bleibt auf dem Rechner der Entwicklung).
 *   Die öffentlichen Schlüssel (Haupt- und Notfallschlüssel) liegen in update-key.pem neben server.js. Ohne gültige Signatur wird nichts installiert –
 *   egal, wer die Update-Adresse kontrolliert. Weiterleitungen sind nicht erlaubt.
 * - Die höchste je angebotene Version steht in data/update-seen.json. Bietet die Adresse später eine ältere an, wird sie nicht angeboten,
 *   und die Verwaltung zeigt eine Warnung (jemand könnte ein altes, echtes Paket mit bekannten Lücken zurückgelegt haben).
 * - Installieren: Paket laden, Größe + SHA-256 prüfen, entpacken (nur Programmdateien, nie data/ oder config.json),
 *   Node-Version (engines in package.json) und Server-Dateien mit `node --check` prüfen, alte Dateien nach .update/backup-<version>-<zeit>/ verschieben,
 *   neue an ihre Stelle setzen. Danach beendet sich QuizE sauber (Sitzungen werden gesichert); PM2 bzw. systemd
 *   starten es sofort mit der neuen Version neu.
 * - Vorher wird geprüft, ob der Server die Anforderungen erfüllt (problems): Node-Version, Schreibrechte, Speicherplatz. Fehlt etwas,
 *   startet das Update nicht, und die Verwaltung zeigt, was zu tun ist. latest.json nennt die Node-Version dafür in `node`. Das Feld
 *   ist nicht signiert (ältere Server kennen es nicht) und dient nur als früher Hinweis; verbindlich ist package.json im Paket.
 *   Die Verwaltung zeigt die Liste schon beim Abgleich der Version (requirements), bei einer Datei vor dem Hochladen (…/ready).
 * - Alternativ (Server ohne Internet): Admin lädt die Datei quize-<version>.update hoch (Tab „Update“). Sie enthält
 *   die signierte Ankündigung und das Paket in einem: "QUIZE-UPDATE 1\n" + latest.json (eine Zeile) + "\n" + .tar.gz.
 *   Eine reine .tar.gz wird nur angenommen, wenn sie zur zuletzt online gefundenen, signierten Ankündigung passt.
 * - Rückweg: die Dateien aus dem letzten .update/backup-…/ zurückkopieren und neu starten (README).
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const zlib = require('zlib');
const { spawnSync } = require('child_process');

const DEFAULT_URL = 'https://updates.quize.net/latest.json';
const CHECK_EVERY = 6 * 3600e3;
const MAX_PACKAGE = 60 * 1024 * 1024;
const BUNDLE_MAGIC = 'QUIZE-UPDATE 1\n';
/** Felder von latest.json, die signiert sind – in genau dieser Reihenfolge */
const SIGNED = ['version', 'file', 'size', 'sha256', 'date', 'notes'];
const signedText = (m) => JSON.stringify(SIGNED.map((k) => [k, m[k] == null ? null : m[k]]));

const semver = (v) => (/^\d+\.\d+\.\d+$/.test(String(v)) ? String(v).split('.').map(Number) : null);
function newer(a, b) { // a > b?
  const x = semver(a), y = semver(b);
  if (!x || !y) return false;
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] > y[i];
  return false;
}

/** Alle öffentlichen Schlüssel einer PEM-Datei; fehlt sie, leer */
function readKeys(file) {
  try { return (fs.readFileSync(file, 'utf8').match(/-----BEGIN PUBLIC KEY-----[^-]+-----END PUBLIC KEY-----/g) || []).map((k) => crypto.createPublicKey(k)).filter((k) => k.asymmetricKeyType === 'ed25519'); } catch { return []; }
}
/** Stammt die Signatur von einem dieser Schlüssel? */
function verifySig(text, sig, keys) {
  const s = Buffer.from(String(sig || ''), 'base64');
  return [].concat(keys).some((k) => { try { return crypto.verify(null, Buffer.from(text), k, s); } catch { return false; } });
}

/** Reicht diese Node-Version für „engines.node“ (Form „>=22.13“) aus package.json? Ohne Angabe: ja */
function nodeOk(range, version = process.versions.node) {
  if (range == null) return true;
  const m = /^>=\s*(\d+)(?:\.(\d+))?(?:\.(\d+))?$/.exec(String(range).trim());
  if (!m) return false;
  const have = String(version).split('.').map((x) => parseInt(x, 10) || 0);
  for (let i = 0; i < 3; i++) { const need = Number(m[i + 1] || 0); if (have[i] !== need) return have[i] > need; }
  return true;
}

/** Freier Speicherplatz, den ein Update braucht: geladenes Paket, entpackte Dateien, Reserve für Daten */
const spaceNeed = (size) => size * 6 + 50 * 1024 * 1024;

/** Pfad aus dem Paket: nur Programmdateien im Hauptordner oder unter public/ – keine Daten, keine Ausbrüche */
function safeRel(name) {
  if (typeof name !== 'string' || !name || name.length > 300) return null;
  if (name.includes('\\') || name.includes('\0') || name.startsWith('/') || /^[a-z]:/i.test(name)) return null;
  const parts = name.split('/');
  if (parts.some((p) => !p || p === '.' || p === '..' || p.startsWith('.'))) return null;
  if (parts.length === 1) return /^[\w-]+(\.[\w-]+)*$/.test(name) && name !== 'config.json' ? name : null;
  return parts[0] === 'public' ? name : null;
}

/** ustar-Archiv (wie es tools/release.js schreibt) → [{ name, data, mode }] */
function untar(buf) {
  const out = [];
  let off = 0;
  const str = (o, l) => buf.toString('utf8', o, o + l).replace(/\0[\s\S]*$/, '');
  while (off + 512 <= buf.length) {
    const head = buf.subarray(off, off + 512);
    if (head.every((b) => b === 0)) break;
    let sum = 0;
    for (let i = 0; i < 512; i++) sum += i >= 148 && i < 156 ? 32 : head[i];
    if (parseInt(str(off + 148, 8).trim(), 8) !== sum) throw new Error('Paket beschädigt (Prüfsumme).');
    const name = str(off, 100), prefix = str(off + 345, 155);
    const size = parseInt(str(off + 124, 12).trim() || '0', 8);
    const mode = parseInt(str(off + 100, 8).trim() || '644', 8);
    const type = String.fromCharCode(head[156] || 48);
    const full = prefix ? prefix + '/' + name : name;
    off += 512;
    if (off + size > buf.length) throw new Error('Paket unvollständig.');
    if (type === '0') {
      const rel = safeRel(full);
      if (!rel) throw new Error('Unerlaubte Datei im Paket: ' + full);
      out.push({ name: rel, data: buf.subarray(off, off + size), mode });
    } else if (type !== '5') throw new Error('Unerlaubter Eintrag im Paket: ' + full);
    off += Math.ceil(size / 512) * 512;
  }
  return out;
}

module.exports = function updater(app) {
  const { ROOT, DATA, config, route, auth, send, restart, log = console } = app;
  const pkgVersion = () => { try { return JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')).version; } catch { return '0.0.0'; } };
  const CURRENT = pkgVersion();
  const KEY_FILE = path.join(ROOT, 'update-key.pem');
  const WORK = path.join(ROOT, '.update');
  const LOG_FILE = path.join(DATA, 'update.json');
  const enabled = config.updates !== false;
  const manifestUrl = String(config.updateUrl || DEFAULT_URL);
  // Neustart übernimmt systemd (INVOCATION_ID), bei älteren Installationen PM2 (pm_id); ohne die beiden bliebe QuizE nach dem Beenden aus
  const managed = !!(process.env.pm_id || process.env.INVOCATION_ID || process.env.QUIZE_RESTARTS);
  const pubKeys = readKeys(KEY_FILE); // ohne Schlüssel keine Updates
  const SEEN_FILE = path.join(DATA, 'update-seen.json');
  let seen = '';
  try { seen = JSON.parse(fs.readFileSync(SEEN_FILE, 'utf8')).version; } catch { /* noch nichts gesehen */ }

  const state = { checkedAt: 0, latest: null, error: '', busy: '', step: '', load: null }; // load: { done, total } in Bytes, solange der Server das Paket holt

  function urlOk(u) {
    try {
      const x = new URL(u);
      if (x.protocol === 'https:') return true;
      return x.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(x.hostname); // nur zum Testen
    } catch { return false; }
  }
  function verify(m) {
    if (!m || typeof m !== 'object') throw new Error('Antwort der Update-Adresse ist ungültig.');
    if (!semver(m.version)) throw new Error('Versionsnummer fehlt oder ist ungültig.');
    if (typeof m.file !== 'string' || !/^[\w.-]+\.tar\.gz$/.test(m.file)) throw new Error('Dateiname des Pakets ist ungültig.');
    if (!Number.isInteger(m.size) || m.size <= 0 || m.size > MAX_PACKAGE) throw new Error('Paketgröße ist ungültig.');
    if (typeof m.sha256 !== 'string' || !/^[a-f0-9]{64}$/.test(m.sha256)) throw new Error('Prüfsumme fehlt.');
    if (!pubKeys.length) throw new Error('Der Schlüssel zum Prüfen fehlt (update-key.pem). Bitte einmal von Hand aktualisieren.');
    if (!verifySig(signedText(m), m.sig, pubKeys)) throw new Error('Die Signatur des Updates stimmt nicht – es wird nicht installiert.');
    return { version: m.version, file: m.file, size: m.size, sha256: m.sha256, date: typeof m.date === 'string' ? m.date.slice(0, 40) : '', notes: typeof m.notes === 'string' ? m.notes.slice(0, 4000) : '', ...(typeof m.node === 'string' && /^>=\s*\d+(\.\d+){0,2}$/.test(m.node) ? { node: m.node } : {}) };
  }

  async function check() {
    if (!enabled) return null;
    if (!urlOk(manifestUrl)) { state.error = 'Update-Adresse muss mit https:// beginnen.'; return null; }
    try {
      const r = await fetch(manifestUrl + (manifestUrl.includes('?') ? '&' : '?') + 't=' + Date.now(), { redirect: 'error', signal: AbortSignal.timeout(15000), headers: { 'User-Agent': 'QuizE/' + CURRENT, Accept: 'application/json' } });
      if (!r.ok) throw new Error(`Update-Adresse antwortet mit ${r.status}.`);
      const text = await r.text();
      if (text.length > 64 * 1024) throw new Error('Antwort der Update-Adresse ist zu groß.');
      let m;
      try { m = JSON.parse(text); } catch { throw new Error('Antwort der Update-Adresse ist kein gültiges JSON.'); }
      try { state.latest = verify(m); } catch (e) { state.latest = null; throw e; } // ungültige Ankündigung: nichts anbieten
      if (newer(seen, m.version)) {
        state.latest = null;
        throw new Error(`Die Update-Adresse bietet Version ${m.version} an, obwohl es schon Version ${seen} gab. Ältere Versionen werden nicht angeboten. Bitte prüfen, ob dort jemand etwas verändert hat.`);
      }
      if (seen !== m.version) { seen = m.version; try { fs.writeFileSync(SEEN_FILE, JSON.stringify({ version: seen, at: Date.now() })); } catch { /* gilt dann bis zum Neustart */ } }
      state.error = '';
    } catch (e) {
      state.error = e.name === 'TimeoutError' ? 'Update-Adresse nicht erreichbar (Zeitüberschreitung).' : e instanceof TypeError ? 'Update-Adresse nicht erreichbar.' : e instanceof SyntaxError ? 'Antwort der Update-Adresse ist kein gültiges JSON.' : e.message;
    }
    state.checkedAt = Date.now();
    return state.latest;
  }
  const available = () => !!(state.latest && newer(state.latest.version, CURRENT));

  /** Was dieses Update vom Server verlangt und was er mitbringt: [{ id: 'node' | 'space' | 'write', ok, have, need, dirs }] */
  function requirements(node, size) {
    const out = [];
    if (node != null) out.push({ id: 'node', ok: nodeOk(node), have: process.versions.node, need: String(node).replace(/^>=\s*/, '') });
    // Ordner werden beim Austausch verschoben, dafür müssen sie selbst beschreibbar sein
    const locked = ['.', '.update', 'public', 'data'].filter((d) => {
      const dir = d === 'data' ? DATA : path.join(ROOT, d);
      if (!fs.existsSync(dir)) return false;
      try { fs.accessSync(dir, fs.constants.W_OK); return false; } catch { return true; }
    });
    out.push({ id: 'write', ok: !locked.length, dirs: locked.map((d) => (d === 'data' ? DATA : path.join(ROOT, d))) });
    try {
      const f = fs.statfsSync(ROOT), have = f.bavail * f.bsize, need = spaceNeed(size);
      out.push({ id: 'space', ok: have >= need, have, need });
    } catch { /* älteres Node oder Dateisystem ohne Angabe: nicht prüfbar */ }
    return out;
  }
  /** nur das, was fehlt; leer = alles passt */
  const problems = (node, size) => requirements(node, size).filter((r) => !r.ok);
  /** Fehlt etwas, bricht das Update hier ab. Die Seite zeigt die Liste */
  function requireReady(m, node) {
    const list = problems(node, m.size);
    if (list.length) throw Object.assign(new Error(`Version ${m.version} kann noch nicht installiert werden: Der Server erfüllt nicht alle Anforderungen. Es wurde nichts geändert.`), { problems: list });
  }

  function history() { try { return JSON.parse(fs.readFileSync(LOG_FILE, 'utf8')); } catch { return []; } }
  function status() {
    const last = history().slice(-1)[0] || null;
    const need = available() ? requirements(state.latest.node, state.latest.size) : [];
    return {
      enabled, current: CURRENT, url: manifestUrl, checkedAt: state.checkedAt, error: state.error, busy: state.busy, step: state.step,
      available: available(), latest: state.latest, requirements: need, problems: need.filter((r) => !r.ok),
      bundleUrl: state.latest ? (() => { try { return new URL(state.latest.file.replace(/\.tar\.gz$/, '.update'), manifestUrl).toString(); } catch { return ''; } })() : '', canRestart: managed, keyOk: !!pubKeys.length, last,
    };
  }

  async function download(m) {
    const url = new URL(m.file, manifestUrl).toString();
    if (!urlOk(url)) throw new Error('Paket-Adresse muss mit https:// beginnen.');
    const r = await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(120000), headers: { 'User-Agent': 'QuizE/' + CURRENT } });
    if (!r.ok) throw new Error(`Paket konnte nicht geladen werden (${r.status}).`);
    const len = Number(r.headers.get('content-length') || 0);
    if (len && len !== m.size) throw new Error('Paket hat eine unerwartete Größe.');
    const parts = [], load = state.load = { done: 0, total: m.size };
    for await (const c of r.body) { load.done += c.length; if (load.done > m.size) throw new Error('Paket hat eine unerwartete Größe.'); parts.push(c); }
    const buf = Buffer.concat(parts);
    state.load = null;
    if (buf.length !== m.size) throw new Error('Paket hat eine unerwartete Größe.');
    if (crypto.createHash('sha256').update(buf).digest('hex') !== m.sha256) throw new Error('Prüfsumme des Pakets stimmt nicht – es wird nicht installiert.');
    return buf;
  }

  /** Paket entpacken, prüfen und die Programmdateien austauschen (alte bleiben in .update/backup-…) */
  function apply(m, tgz) {
    let files;
    try { files = untar(zlib.gunzipSync(tgz, { maxOutputLength: 200 * 1024 * 1024 })); } catch (e) { throw new Error(e.message.startsWith('Un') || e.message.startsWith('Paket') ? e.message : 'Paket lässt sich nicht entpacken.'); }
    const names = new Set(files.map((f) => f.name));
    if (!names.has('server.js') || !names.has('package.json') || !names.has('public/index.html')) throw new Error('Paket ist unvollständig.');
    let pkg = {};
    try { pkg = JSON.parse(files.find((f) => f.name === 'package.json').data.toString('utf8')) || {}; } catch { /* unten */ }
    if (pkg.version !== m.version) throw new Error('Version im Paket passt nicht zur Ankündigung.');
    // vor dem Austausch: Mit zu altem Node würde QuizE nach dem Neustart nicht mehr starten
    const need = pkg.engines && pkg.engines.node;
    requireReady(m, need);

    fs.mkdirSync(WORK, { recursive: true });
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const stage = path.join(WORK, `new-${m.version}-${stamp}`);
    const backup = path.join(WORK, `backup-${CURRENT}-${stamp}`);
    for (const f of files) {
      const t = path.join(stage, f.name);
      fs.mkdirSync(path.dirname(t), { recursive: true });
      fs.writeFileSync(t, f.data, { mode: f.mode & 0o111 ? 0o755 : 0o644 });
    }
    // Server-Dateien vorab übersetzen lassen: ein Tippfehler im Paket darf QuizE nicht lahmlegen
    for (const f of files) {
      if (f.name.includes('/') || !f.name.endsWith('.js')) continue;
      const r = spawnSync(process.execPath, ['--check', path.join(stage, f.name)], { encoding: 'utf8', timeout: 30000 });
      if (r.status !== 0) { fs.rmSync(stage, { recursive: true, force: true }); throw new Error(`Fehler in ${f.name} – Update abgebrochen, nichts geändert.`); }
    }
    // Austausch: erst alles Alte zur Seite, dann das Neue an seinen Platz; bei einem Fehler zurück
    const moved = [];
    const mv = (from, to) => { fs.mkdirSync(path.dirname(to), { recursive: true }); fs.renameSync(from, to); moved.push([from, to]); };
    try {
      const top = [...new Set(files.map((f) => f.name.split('/')[0]))];
      for (const n of top) if (fs.existsSync(path.join(ROOT, n))) mv(path.join(ROOT, n), path.join(backup, n));
      for (const n of top) mv(path.join(stage, n), path.join(ROOT, n));
    } catch (e) {
      for (const [from, to] of moved.reverse()) { try { fs.renameSync(to, from); } catch { /* weiter versuchen */ } }
      throw new Error('Dateien konnten nicht ausgetauscht werden (' + e.code + ') – alte Version bleibt aktiv.');
    } finally {
      fs.rmSync(stage, { recursive: true, force: true });
    }
    // nur die letzten beiden Sicherungen behalten
    const old = fs.readdirSync(WORK).filter((d) => d.startsWith('backup-')).sort();
    for (const d of old.slice(0, -2)) fs.rmSync(path.join(WORK, d), { recursive: true, force: true });
    return backup;
  }

  const checkPackage = (m, tgz) => {
    if (tgz.length !== m.size) throw new Error('Paket hat eine unerwartete Größe.');
    if (crypto.createHash('sha256').update(tgz).digest('hex') !== m.sha256) throw new Error('Prüfsumme des Pakets stimmt nicht – es wird nicht installiert.');
  };
  /** hochgeladene Datei → { m, tgz }; nur mit gültiger Signatur */
  function parseUpload(buf) {
    if (buf.subarray(0, BUNDLE_MAGIC.length).toString('latin1') === BUNDLE_MAGIC) {
      const end = buf.indexOf(0x0a, BUNDLE_MAGIC.length);
      if (end < 0 || end - BUNDLE_MAGIC.length > 64 * 1024) throw new Error('Update-Datei ist beschädigt.');
      let raw;
      try { raw = JSON.parse(buf.toString('utf8', BUNDLE_MAGIC.length, end)); } catch { throw new Error('Update-Datei ist beschädigt.'); }
      const m = verify(raw);
      const tgz = buf.subarray(end + 1);
      checkPackage(m, tgz);
      return { m, tgz };
    }
    if (buf[0] === 0x1f && buf[1] === 0x8b) { // reine .tar.gz: nur, wenn sie genau zur signierten Online-Ankündigung passt
      const sha = crypto.createHash('sha256').update(buf).digest('hex');
      if (state.latest && state.latest.sha256 === sha && state.latest.size === buf.length) return { m: state.latest, tgz: buf };
      throw new Error('Diese .tar.gz-Datei trägt keine Signatur. Bitte die Datei „quize-<version>.update“ hochladen.');
    }
    throw new Error('Das ist keine QuizE-Update-Datei (erwartet: quize-<version>.update).');
  }

  /** gemeinsamer Teil für Online-Update und Hochladen */
  async function install(teacher, getPackage, source) {
    if (state.busy) throw new Error('Ein Update läuft bereits.');
    state.busy = 'install'; state.step = 'Prüfe das Update …'; state.load = null;
    try {
      const { m, tgz } = await getPackage();
      if (!newer(m.version, CURRENT)) throw new Error(m.version === CURRENT ? `Version ${m.version} ist bereits installiert.` : `Version ${m.version} ist älter als die installierte (${CURRENT}).`);
      state.step = 'Installiere …';
      const backup = apply(m, tgz);
      const h = history();
      h.push({ from: CURRENT, to: m.version, at: Date.now(), by: teacher.name || teacher.email, source, backup: path.relative(ROOT, backup) });
      try { fs.writeFileSync(LOG_FILE, JSON.stringify(h.slice(-20), null, 1)); } catch { /* nur Protokoll */ }
      log.log(`Update ${CURRENT} → ${m.version} installiert (${source}, ${teacher.email}).`);
      state.busy = 'restart'; state.step = managed ? 'Starte neu …' : 'Installiert – bitte QuizE neu starten.';
      return { version: m.version, restart: managed };
    } catch (e) {
      state.busy = ''; state.step = ''; state.load = null;
      throw e;
    }
  }
  const installOnline = (teacher) => install(teacher, async () => {
    const m = await check();
    if (!m) throw new Error(state.error || 'Keine Update-Information gefunden.');
    if (!newer(m.version, CURRENT)) throw new Error('Es gibt keine neuere Version.');
    requireReady(m, m.node); // vor dem Laden, damit nichts umsonst übertragen wird
    state.step = `Lade Version ${m.version} …`;
    return { m, tgz: await download(m) };
  }, 'online');

  const adminOnly = (handler) => auth((req, res, ctx) => (ctx.teacher.admin ? handler(req, res, ctx) : send(res, 403, { error: 'Nur für Admins.' })));
  route('GET', '/api/admin/update', adminOnly(async (req, res) => {
    if (enabled && !state.busy && Date.now() - state.checkedAt > CHECK_EVERY) await check(); // nach dem Start noch nie gesucht
    send(res, 200, status());
  }));
  route('POST', '/api/admin/update/check', adminOnly(async (req, res) => { await check(); send(res, 200, status()); }));
  route('POST', '/api/admin/update/install', adminOnly(async (req, res, { teacher }) => {
    if (!enabled) return send(res, 400, { error: 'Updates sind in config.json abgeschaltet.' });
    try {
      const r = await installOnline(teacher);
      send(res, 200, { ok: true, ...r });
      if (r.restart) setTimeout(() => restart(`Update auf ${r.version}`), 600); // Antwort erst ausliefern
    } catch (e) { send(res, 400, { error: e.message, ...(e.problems ? { problems: e.problems } : {}) }); }
  }));
  // Update-Datei hochladen (z. B. Server ohne Internetzugang) – als base64 in JSON, wie alle schreibenden Anfragen
  route('POST', '/api/admin/update/upload', adminOnly(async (req, res, { teacher, body }) => {
    const data = typeof body.data === 'string' ? Buffer.from(body.data, 'base64') : null;
    if (!data || !data.length) return send(res, 400, { error: 'Keine Datei erhalten.' });
    if (data.length > MAX_PACKAGE + 70 * 1024) return send(res, 413, { error: 'Datei ist zu groß.' });
    try {
      const r = await install(teacher, () => parseUpload(data), 'Datei' + (typeof body.name === 'string' ? ' ' + body.name.slice(0, 80) : ''));
      send(res, 200, { ok: true, ...r });
      if (r.restart) setTimeout(() => restart(`Update auf ${r.version}`), 600);
    } catch (e) { send(res, 400, { error: e.message, ...(e.problems ? { problems: e.problems } : {}) }); }
  }), { limit: Math.ceil((MAX_PACKAGE + 70 * 1024) * 4 / 3) + 4096 });
  // für den Fortschrittsdialog: fragt mehrmals je Sekunde, sucht deshalb nie nach Updates
  route('GET', '/api/admin/update/progress', adminOnly(async (req, res) => send(res, 200, { busy: state.busy, load: state.load })));
  // vor dem Hochladen: Die Seite schickt nur die Kopfzeile der Datei, der Server sagt, ob er dafür bereit ist
  route('POST', '/api/admin/update/ready', adminOnly(async (req, res, { body }) => {
    try {
      const m = verify(body.manifest);
      send(res, 200, { version: m.version, requirements: requirements(m.node, m.size) });
    } catch (e) { send(res, 400, { error: e.message }); }
  }));
  // für den Neustart: woran die Seite erkennt, dass die neue Version läuft
  route('GET', '/api/version', (req, res) => send(res, 200, { version: CURRENT }));

  if (enabled) {
    setTimeout(check, 20e3).unref();
    setInterval(check, CHECK_EVERY).unref();
  }
  return { status, check, version: CURRENT, url: manifestUrl };
};
module.exports.untar = untar;
module.exports.signedText = signedText;
module.exports.newer = newer;
module.exports.nodeOk = nodeOk;
module.exports.readKeys = readKeys;
module.exports.verifySig = verifySig;
module.exports.DEFAULT_URL = DEFAULT_URL;
module.exports.BUNDLE_MAGIC = BUNDLE_MAGIC;
module.exports.MAX_PACKAGE = MAX_PACKAGE;
