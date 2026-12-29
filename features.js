'use strict';
/*
 * Feature-Pakete: große Zusätze, die nicht im Update stecken. Fehlen sie, läuft QuizE ohne sie weiter.
 * Zurzeit gibt es Lumas Stimme, je Sprache ein Paket (luma-de, luma-en …), und die Lernlandkarten (karten). Admins laden sie unter Verwaltung → Update.
 *
 * - features.json liegt neben latest.json (config.updateUrl): { packages: [Ankündigung, …] }.
 *   Ankündigung: { id, version, file, size, sha256, date, sig }. sig ist eine Ed25519-Signatur mit einem Schlüssel der Updates
 *   (update-key.pem) über die übrigen Felder. Der Vorspann MAGIC gehört dazu, damit sich Updates und Pakete nicht verwechseln lassen.
 * - Paketdatei <id>-<version>.feature: MAGIC + Ankündigung (eine Zeile) + "\n" + .tar.gz. Dieselbe Datei dient zum Laden und zum Hochladen.
 *   Sie enthält nur Dateien, die KINDS erlaubt, ohne Unterordner. Ausgeführt wird daraus nichts.
 * - Installiert wird nach features/<id>/ neben server.js: Updates tauschen public/ komplett aus und lassen diesen Ordner in Ruhe.
 *   feature.json darin nennt den Stand. Ein Neustart ist nicht nötig.
 * - Gebaut werden die Pakete von tools/features.js (Teil von npm run release).
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const zlib = require('zlib');
const { untar, readKeys, verifySig } = require('./updater');

const MAGIC = 'QUIZE-FEATURE 1\n';
const MAX = 60 * 1024 * 1024, HEAD = 64 * 1024;
const CHECK_EVERY = 6 * 3600e3;
const SIGNED = ['id', 'version', 'file', 'size', 'sha256', 'date'];
const signedText = (m) => MAGIC + JSON.stringify(SIGNED.map((k) => [k, m[k] == null ? null : m[k]]));
/** Arten von Paketen: welche Kennung und welche Dateien erlaubt sind */
const KINDS = [
  { id: /^luma-[a-z]{2}$/, file: /^[a-z0-9]{5,16}\.mp3$/, ok: (b) => b.length > 500 && (b.toString('latin1', 0, 3) === 'ID3' || (b[0] === 0xff && (b[1] & 0xe0) === 0xe0)) },
  { id: /^karten$/, file: /^landkarte(-[a-z]{2,12}){1,2}-(nah|weit|klein)\.webp$/, ok: (b) => b.length > 500 && b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP' },
];
const kindOf = (id) => (typeof id === 'string' && KINDS.find((k) => k.id.test(id))) || null;
const sha256 = (b) => crypto.createHash('sha256').update(b).digest('hex');

/** Ankündigung prüfen (Form und Signatur) */
function verify(m, keys) {
  if (!m || typeof m !== 'object' || !kindOf(m.id)) throw new Error('Dieses Feature-Paket kennt diese QuizE-Version nicht. Bitte zuerst QuizE aktualisieren.');
  if (!Number.isInteger(m.version) || m.version < 1 || m.file !== `${m.id}-${m.version}.feature` || !Number.isInteger(m.size) || m.size <= 0 || m.size > MAX || !/^[a-f0-9]{64}$/.test(String(m.sha256))) throw new Error('Feature-Paket ist beschädigt.');
  if (![].concat(keys).length) throw new Error('Der Schlüssel zum Prüfen fehlt (update-key.pem). Bitte einmal von Hand aktualisieren.');
  if (!verifySig(signedText(m), m.sig, keys)) throw new Error('Die Signatur des Feature-Pakets stimmt nicht – es wird nicht installiert.');
  return { id: m.id, version: m.version, file: m.file, size: m.size, sha256: m.sha256, date: typeof m.date === 'string' ? m.date.slice(0, 40) : '' };
}

/** Paketdatei → { m, files }; wirft, wenn irgendetwas nicht stimmt */
function parse(buf, keys) {
  if (buf.subarray(0, MAGIC.length).toString('latin1') !== MAGIC) throw new Error('Das ist kein Feature-Paket (erwartet: eine Datei mit der Endung .feature).');
  const end = buf.indexOf(0x0a, MAGIC.length);
  let raw;
  try { if (end < 0 || end > HEAD) throw 0; raw = JSON.parse(buf.toString('utf8', MAGIC.length, end)); } catch { throw new Error('Feature-Paket ist beschädigt.'); }
  const m = verify(raw, keys), tgz = buf.subarray(end + 1), kind = kindOf(m.id);
  if (tgz.length !== m.size || sha256(tgz) !== m.sha256) throw new Error('Feature-Paket ist beschädigt.');
  let files;
  try { files = untar(zlib.gunzipSync(tgz, { maxOutputLength: 200 * 1024 * 1024 })); } catch { throw new Error('Feature-Paket ist beschädigt.'); }
  if (!files.length || files.some((f) => !kind.file.test(f.name) || !kind.ok(f.data))) throw new Error('Feature-Paket enthält unerlaubte Dateien.');
  return { m, files };
}

module.exports = function features({ ROOT, PUB, config = {}, route, auth, send, langs = () => [], url = '', log = console }) {
  const DIR = path.join(ROOT, 'features');
  const enabled = config.updates !== false;
  const keys = readKeys(path.join(ROOT, 'update-key.pem')); // ohne Schlüssel keine Pakete
  const state = { checkedAt: 0, error: '', offers: [], busy: '', load: null };
  const installed = new Map(); // Kennung → { version, date, size, at, files: Set }

  const listFiles = (id, dir) => { const k = kindOf(id); return new Set(fs.readdirSync(dir).filter((f) => k.file.test(f))); };
  function scan() {
    installed.clear();
    let names = [];
    try { names = fs.readdirSync(DIR); } catch { return; }
    // Absturz mitten im Austausch: das alte Paket zurückholen, Reste entfernen
    for (const n of names.filter((x) => x.startsWith('.old-'))) {
      const id = n.slice(5);
      try { if (kindOf(id) && !fs.existsSync(path.join(DIR, id))) fs.renameSync(path.join(DIR, n), path.join(DIR, id)); else fs.rmSync(path.join(DIR, n), { recursive: true, force: true }); } catch { /* bleibt liegen */ }
    }
    for (const n of names.filter((x) => x.startsWith('.new-'))) try { fs.rmSync(path.join(DIR, n), { recursive: true, force: true }); } catch { /* bleibt liegen */ }
    for (const id of fs.readdirSync(DIR).filter(kindOf)) try {
      const dir = path.join(DIR, id), info = JSON.parse(fs.readFileSync(path.join(dir, 'feature.json'), 'utf8'));
      if (Number.isInteger(info.version)) installed.set(id, { version: info.version, date: info.date || '', size: info.size || 0, at: info.at || 0, files: listFiles(id, dir) });
    } catch { /* unvollständig: gilt als nicht installiert */ }
  }
  scan();

  // ---- Lumas Stimme ausliefern: aus dem Paket, im Projekt selbst aus public/luma/<Sprache>
  const loose = (lang) => { try { return fs.readdirSync(path.join(PUB, 'luma', lang)).filter((f) => f.endsWith('.mp3')); } catch { return []; } };
  /** Datei zu einer Adresse /luma/<Sprache>/<Kennung>.mp3 oder /img/landkarte-….webp aus einem installierten Paket, sonst null */
  function fileOf(pathname) {
    if (pathname.startsWith('/img/landkarte-')) { const f = pathname.slice(5); return installed.get('karten')?.files.has(f) ? path.join(DIR, 'karten', f) : null; }
    const r = /^\/luma\/([a-z]{2})\/([a-z0-9]{5,16}\.mp3)$/.exec(pathname), p = r && installed.get('luma-' + r[1]);
    return p && p.files.has(r[2]) ? path.join(DIR, 'luma-' + r[1], r[2]) : null;
  }
  /** luma-clips.js für eine Sprache: nur Aufnahmen, die es auf diesem Server wirklich gibt */
  function clipsJs(lang) {
    const p = installed.get('luma-' + lang), ids = new Set([...(p ? p.files : []), ...loose(lang)].map((f) => f.slice(0, -4)));
    return `const LUMA_CLIPS = ' ${[...ids].sort().join(' ')} ';\n`;
  }

  /** Lernlandkarten: Sind die Bilder da (Paket, im Projekt selbst public/img)? Nur dann gibt es sie im Tabellen-Spiel und in der Gliederung */
  const looseMaps = fs.existsSync(path.join(PUB, 'img', 'landkarte-dorf-nah.webp'));
  const maps = () => looseMaps || installed.has('karten');

  // ---- Suchen, installieren, entfernen
  async function load(name, max, ms, total) {
    const u = new URL(name, url);
    if (u.protocol !== 'https:' && !(u.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(u.hostname))) throw new Error('Update-Adresse muss mit https:// beginnen.');
    if (name === 'features.json') u.searchParams.set('t', Date.now());
    const r = await fetch(u, { redirect: 'error', signal: AbortSignal.timeout(ms), headers: { 'User-Agent': 'QuizE' } });
    if (r.status === 404 && name === 'features.json') return null; // noch keine Pakete veröffentlicht
    if (!r.ok) throw new Error(`Feature-Pakete konnten nicht geladen werden (${r.status}).`);
    if (Number(r.headers.get('content-length') || 0) > max) throw new Error('Feature-Paket ist zu groß.');
    const parts = []; let n = 0;
    for await (const c of r.body) { n += c.length; if (n > max) throw new Error('Feature-Paket ist zu groß.'); parts.push(c); if (total) state.load = { done: Math.min(n, total), total }; }
    state.load = null;
    return Buffer.concat(parts);
  }
  const netError = (e) => (e.name === 'TimeoutError' ? 'Update-Adresse nicht erreichbar (Zeitüberschreitung).' : e instanceof TypeError ? 'Update-Adresse nicht erreichbar.' : e.message);
  let checking = null;
  function check() {
    if (!enabled) return Promise.resolve();
    return checking ||= (async () => {
      try {
        const buf = await load('features.json', 1024 * 1024, 15e3), offers = [];
        let list = [];
        if (buf) try { list = JSON.parse(buf.toString('utf8')).packages; } catch { throw new Error('Liste der Feature-Pakete ist ungültig.'); }
        if (!Array.isArray(list)) throw new Error('Liste der Feature-Pakete ist ungültig.');
        for (const m of list) if (kindOf(m && m.id)) offers.push(verify(m, keys)); // Arten, die erst eine neuere Version kennt, auslassen
        state.offers = offers; state.error = '';
      } catch (e) { state.error = netError(e); }
      state.checkedAt = Date.now();
    })().finally(() => { checking = null; });
  }
  function status() {
    const known = [...langs().map((l) => 'luma-' + l), 'karten'];
    const ids = [...new Set([...known, ...installed.keys(), ...state.offers.map((o) => o.id)])].filter((id) => installed.has(id) || state.offers.some((o) => o.id === id));
    return {
      enabled, checkedAt: state.checkedAt, error: state.error, busy: state.busy, mapsOn: maps(),
      packages: ids.map((id) => {
        const p = installed.get(id), o = state.offers.find((x) => x.id === id);
        return { id, ...(id.startsWith('luma-') ? { lang: id.slice(-2) } : {}), installed: p ? { version: p.version, date: p.date, size: p.size } : null, offer: o ? { version: o.version, date: o.date, size: o.size } : null, update: !!(p && o && o.version > p.version) };
      }),
    };
  }
  function install({ m, files }, teacher) {
    const have = installed.get(m.id);
    if (have && m.version <= have.version) throw new Error(m.version === have.version ? 'Dieses Feature-Paket ist bereits installiert.' : 'Dieses Feature-Paket ist älter als das installierte.');
    try { fs.mkdirSync(DIR, { recursive: true }); } catch { throw new Error('QuizE darf den Ordner „features“ nicht anlegen. Er muss dem Benutzer gehören, unter dem QuizE läuft.'); }
    try { const f = fs.statfsSync(DIR); if (f.bavail * f.bsize < m.size * 2 + 50 * 1024 * 1024) throw Object.assign(new Error('Auf dem Server ist zu wenig Speicherplatz frei.'), { full: true }); } catch (e) { if (e.full) throw e; }
    const stage = path.join(DIR, '.new-' + m.id), old = path.join(DIR, '.old-' + m.id), to = path.join(DIR, m.id);
    try {
      fs.rmSync(stage, { recursive: true, force: true }); fs.rmSync(old, { recursive: true, force: true });
      fs.mkdirSync(stage);
      for (const f of files) fs.writeFileSync(path.join(stage, f.name), f.data, { mode: 0o644 });
      fs.writeFileSync(path.join(stage, 'feature.json'), JSON.stringify({ id: m.id, version: m.version, date: m.date, size: m.size, sha256: m.sha256, at: Date.now() }));
      if (fs.existsSync(to)) fs.renameSync(to, old);
      try { fs.renameSync(stage, to); } catch (e) { if (fs.existsSync(old)) fs.renameSync(old, to); throw e; }
    } catch (e) {
      fs.rmSync(stage, { recursive: true, force: true });
      throw new Error(`Feature-Paket konnte nicht gespeichert werden (${e.code || e.message}).`);
    }
    try { fs.rmSync(old, { recursive: true, force: true }); } catch { /* räumt der nächste Start weg */ }
    scan();
    log.log(`Feature-Paket ${m.id} ${m.version} installiert (${teacher.email}).`);
  }
  async function busy(id, fn) {
    if (state.busy) throw new Error('Ein Feature-Paket wird gerade installiert. Bitte kurz warten.');
    state.busy = id;
    try { await fn(); } finally { state.busy = ''; state.load = null; }
  }

  if (route) {
    const admin = (fn) => auth(async (req, res, ctx) => {
      if (!ctx.teacher.admin) return send(res, 403, { error: 'Nur für Admins.' });
      try { await fn(ctx); send(res, 200, status()); } catch (e) { send(res, 400, { error: e.message }); }
    });
    route('GET', '/api/admin/features', admin(async () => { if (Date.now() - state.checkedAt > CHECK_EVERY) await check(); }));
    // für den Fortschrittsdialog, wie /api/admin/update/progress
    route('GET', '/api/admin/features/progress', auth(async (req, res, ctx) => (ctx.teacher.admin ? send(res, 200, { busy: state.busy, load: state.load }) : send(res, 403, { error: 'Nur für Admins.' }))));
    route('POST', '/api/admin/features/check', admin(check));
    route('POST', '/api/admin/features/install', admin(({ teacher, body }) => busy(String(body.id), async () => {
      if (!enabled) throw new Error('Updates sind in config.json abgeschaltet.');
      await check();
      if (state.error) throw new Error(state.error);
      const o = state.offers.find((x) => x.id === body.id);
      if (!o) throw new Error('Dieses Feature-Paket wird zurzeit nicht angeboten.');
      let p;
      try { p = parse(await load(o.file, MAX + HEAD + MAGIC.length, 300e3, o.size), keys); } catch (e) { throw new Error(netError(e)); }
      if (p.m.id !== o.id || p.m.sha256 !== o.sha256) throw new Error('Feature-Paket passt nicht zur Ankündigung.');
      install(p, teacher);
    })));
    route('POST', '/api/admin/features/remove', admin(({ teacher, body }) => busy(String(body.id), async () => {
      if (!installed.has(body.id)) throw new Error('Dieses Feature-Paket ist nicht installiert.');
      try { fs.rmSync(path.join(DIR, body.id), { recursive: true, force: true }); } catch (e) { throw new Error(`Feature-Paket konnte nicht entfernt werden (${e.code}).`); } finally { scan(); }
      log.log(`Feature-Paket ${body.id} entfernt (${teacher.email}).`);
    })));
    // Server ohne Internet: Paketdatei hochladen, als base64 in JSON wie beim Update
    route('POST', '/api/admin/features/upload', admin(({ teacher, body }) => busy('upload', async () => {
      const buf = typeof body.data === 'string' ? Buffer.from(body.data, 'base64') : null;
      if (!buf || !buf.length) throw new Error('Keine Datei erhalten.');
      install(parse(buf, keys), teacher);
    })), { limit: Math.ceil((MAX + HEAD) * 4 / 3) + 4096 });
    if (enabled) { setTimeout(check, 25e3).unref(); setInterval(check, CHECK_EVERY).unref(); }
  }
  return { fileOf, clipsJs, maps, status, check };
};
Object.assign(module.exports, { MAGIC, signedText, verify, parse, kindOf, sha256 });
