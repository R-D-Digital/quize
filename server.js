'use strict';
if (process.platform !== 'win32') process.umask(0o077);
/*
 * QuizE – schlanker Live-Umfrage-Server
 * Keine Abhängigkeiten, keine Datenbank. Kopieren, `node server.js`, fertig.
 * Daten: ./data (Lehrer + gespeicherte Präsentationen), Live-Sitzungen nur im RAM.
 */
const http = require('http');
const MiniGames = require('./public/minigames');
const https = require('https');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const zlib = require('zlib');
const dns = require('dns').promises;
const net = require('net');
const { pipeline } = require('stream');
const ki = require('./ki');
const Words = require('./public/words');
const Curriculum = require('./public/curriculum');
const EstRange = require('./public/est-range');
const Langs = require('./lang');
const store = require('./store');

const SESSION_ONLY = process.env.QUIZE_SESSION_ONLY === '1' || process.argv.includes('--session-only');
const hostKey = SESSION_ONLY && process.env.QUIZE_HOST_KEY;
if (SESSION_ONLY && (!hostKey || hostKey.length < 20 || hostKey.length > 256 || !/^[!-~]+$/.test(hostKey))) throw Error('QUIZE_HOST_KEY erforderlich (20–256 druckbare ASCII-Zeichen ohne Leerzeichen).');
const ROOT = __dirname;
const DATA = process.env.DATA_DIR ? path.resolve(process.env.DATA_DIR) : path.join(ROOT, 'data');
const PUB = path.join(ROOT, 'public');
const CONFIG_FILE = process.env.CONFIG_FILE ? path.resolve(process.env.CONFIG_FILE) : path.join(ROOT, 'config.json');
if (!SESSION_ONLY) fs.mkdirSync(DATA, { recursive: true, mode: 0o700 }); // neu angelegt: nur für das Konto lesbar, unter dem QuizE läuft
if (!SESSION_ONLY) fs.mkdirSync(path.join(DATA, 'surveys'), { recursive: true });
if (!SESSION_ONLY) fs.mkdirSync(path.join(DATA, 'favorites'), { recursive: true });
const MEDIA = path.join(DATA, 'media');
/** Zeitlimit: Antworten, die bis so lange nach 0 ankommen, zählen noch (3D: bei 0 wird eingeloggt, wo man steht; dazu Netz-Laufzeit) */
const LATE_MS = 700;
const SHARES = path.join(DATA, 'shares');
if (!SESSION_ONLY) fs.mkdirSync(MEDIA, { recursive: true });
if (!SESSION_ONLY) fs.mkdirSync(SHARES, { recursive: true });
// Kleine Vorschaubilder für Übersicht und Folienliste (siehe /api/media-thumb), je Konto ein Ordner
const THUMBS = path.join(DATA, 'thumbs');
const thumbDir = (tid) => path.join(THUMBS, String(tid).replace(/[^\w-]/g, ''));
// Während der Sitzung verteilte Dateien (Werkzeug „Teilen“) liegen nur im Arbeitsspeicher – nie auf der Platte, nie im Backup.
// Ordner aus älteren Versionen (Dateien auf der Platte) beim Start restlos löschen.
if (!SESSION_ONLY) fs.rmSync(path.join(DATA, 'handouts'), { recursive: true, force: true });
// Material einer Präsentation (PDFs, Arbeitsblätter …): bleibt mit der Präsentation, Teilen per Klick in der Sitzung
const MATERIAL = path.join(DATA, 'material');
if (!SESSION_ONLY) fs.mkdirSync(MATERIAL, { recursive: true });
// Dateitypen zum Teilen und als Material (keine HTML/SVG – nichts, was im Browser Code ausführt): [Typ, im Browser öffnen?]
const HO_TYPES = {
  pdf: ['application/pdf', true], png: ['image/png', true], jpg: ['image/jpeg', true], jpeg: ['image/jpeg', true], gif: ['image/gif', true], webp: ['image/webp', true],
  txt: ['text/plain; charset=utf-8', true], mp3: ['audio/mpeg', true], mp4: ['video/mp4', true], m4a: ['audio/mp4', true],
  csv: ['text/csv; charset=utf-8', false], rtf: ['application/rtf', false], zip: ['application/zip', false], ggb: ['application/vnd.geogebra.file', false],
  doc: ['application/msword', false], docx: ['application/vnd.openxmlformats-officedocument.wordprocessingml.document', false],
  xls: ['application/vnd.ms-excel', false], xlsx: ['application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', false],
  ppt: ['application/vnd.ms-powerpoint', false], pptx: ['application/vnd.openxmlformats-officedocument.presentationml.presentation', false],
  odt: ['application/vnd.oasis.opendocument.text', false], ods: ['application/vnd.oasis.opendocument.spreadsheet', false], odp: ['application/vnd.oasis.opendocument.presentation', false],
};
const MAT_RE = /^[a-f0-9]{24}\.([a-z0-9]{1,5})$/;
const matNameOk = (f) => !SESSION_ONLY && typeof f === 'string' && MAT_RE.test(f) && !!HO_TYPES[f.split('.')[1]];
const matFileOk = (f) => matNameOk(f) && fs.existsSync(path.join(MATERIAL, f));
/** Material-Liste einer Präsentation bereinigen: Links (http/https) und vorhandene Dateien, höchstens 30 */
/**
 * Gliederung einer Präsentation: Abschnitte mit Titel, Farbe und optionalem Kurztext. Folien verweisen per `sec` darauf,
 * die Reihenfolge ergibt sich aus der ersten Folie je Abschnitt (gleiche Regeln wie in public/shared.js).
 */
const SEC_COLORS = ['blau', 'tuerkis', 'gruen', 'oliv', 'ocker', 'orange', 'rot', 'pink', 'violett', 'grau',
  'azur', 'cyan', 'petrol', 'smaragd', 'bernstein', 'koralle', 'himbeere', 'flieder', 'lila', 'schiefer',
  // passend zum Farbthema der Präsentation (Haupt-/Zweitfarbe, kräftig/hell) und helle Farben wie Diagramme/Wortwolke
  'stil', 'stil2', 'stilhell', 'stil2hell', 'design1', 'design2', 'design3', 'design4', 'design5', 'gelb', 'apricot', 'rosa', 'lavendel', 'himmel', 'mint', 'limette', 'hellgrau'];
const MAX_SECTIONS = 12;
function cleanOutline(list) {
  if (!Array.isArray(list)) return [];
  const seen = new Set(), out = [];
  for (const x of list) {
    if (!x || typeof x !== 'object' || out.length >= MAX_SECTIONS) continue;
    const title = str(x.title, 60).trim();
    if (!title) continue;
    const sid = typeof x.id === 'string' && /^[a-z0-9]{1,16}$/i.test(x.id) && !seen.has(x.id) ? x.id : id(4);
    seen.add(sid);
    const tag = str(x.tag, 20).trim();
    out.push({ id: sid, title, color: SEC_COLORS.includes(x.color) ? x.color : SEC_COLORS[out.length % SEC_COLORS.length], ...(tag ? { tag } : {}) });
  }
  return out;
}
/** Angezeigte Nummer: Fragen zu Folie/Video 3 heißen 3.1, 3.2 … (gleiche Regel wie in shared.js) */
function slideNo(list, i) {
  const child = (q) => q.type !== 'video' && (q.at != null || (q.type !== 'content' && q.during));
  let n = 0, sub = 0;
  for (let j = 0; j <= i && j < list.length; j++) if (j && child(list[j])) sub++; else { n++; sub = 0; }
  return sub ? `${n}.${sub}` : String(n);
}
const slideCount = (list) => (list.length ? parseInt(slideNo(list, list.length - 1), 10) : 0);
function sectionList(outline, qs) {
  const first = new Map();
  qs.forEach((q, i) => { if (q.sec && !first.has(q.sec)) first.set(q.sec, i); });
  const pos = (s, i) => (first.has(s.id) ? first.get(s.id) : 1e6 + i);
  return outline.map((s, i) => [s, pos(s, i)]).sort((a, b) => a[1] - b[1]).map(([s]) => s);
}
/** Themen für eine Gliederungsfolie; bei Stufen nur die Abschnitte, die in dieser Stufe vorkommen */
function agendaItems(outline, qs, usedOnly) {
  return sectionList(outline, qs).filter((s) => !usedOnly || qs.some((q) => q.sec === s.id))
    .map(({ title, color, tag }) => ({ title, color, ...(tag ? { tag } : {}) }));
}
/** Eigene Quellen der Präsentation (Quellenfolie): Text, optional mit Link – oder nur ein Link */
const MAX_SOURCES = 60;
function cleanSources(list) {
  if (!Array.isArray(list)) return [];
  const out = [];
  for (const x of list) {
    if (!x || typeof x !== 'object' || out.length >= MAX_SOURCES) continue;
    const text = str(x.text, 400), url = str(x.url, 1000);
    const link = /^https?:\/\/[^\s<>"]+$/i.test(url) ? url : '';
    if (text || link) out.push({ ...(text ? { text } : {}), ...(link ? { url: link } : {}) });
  }
  return out;
}
/** Bilder mit Nachweis samt Foliennummern; dasselbe Bild auf mehreren Folien nur einmal (gleiche Regel wie in shared.js) */
function imageSources(qs) {
  const found = new Map();
  const put = (img, title = '', credit = '', no) => {
    if (!img || (!title && !credit)) return;
    const key = JSON.stringify([img, title, credit]), x = found.get(key);
    if (!x) found.set(key, { ...(title ? { title } : {}), ...(credit ? { credit } : {}), slides: [no] });
    else if (!x.slides.includes(no)) x.slides.push(no);
  };
  qs.forEach((q, i) => {
    const no = slideNo(qs, i), imgs = [q.image, ...(q.optionImages || [])].filter(Boolean);
    // mehrere Bilder einer Frage: Nachweise sind mit „ / “ getrennt; passt die Anzahl, bekommt jedes Bild seinen eigenen Eintrag
    const cut = (v) => { const p = String(v || '').split(' / ').map((x) => x.trim()); return !v ? [] : p.length === imgs.length ? p : null; };
    const c = cut(q.credit), t = cut(q.creditTitle);
    const own = q.optionCredits; // Antwortbilder mit eigener Quelle: „credit“ gehört dann zum Fragebild
    if (own) { put(q.image || imgs.join(), q.creditTitle, q.credit, no); (q.optionImages || []).forEach((img, k) => put(img, own[k]?.title, own[k]?.credit, no)); }
    else if (imgs.length > 1 && c && t) imgs.forEach((img, k) => put(img, t[k], c[k], no));
    else put(imgs.join(), q.creditTitle, q.credit, no);
    put(q.image2, q.credit2Title, q.credit2, no);
    put(q.bg, q.bgCreditTitle, q.bgCredit, no);
  });
  return [...found.values()];
}
/** Lange Quellenlisten auf Folien verteilen: höchstens 15 Einträge und so viele Zeilen, dass die Schrift gut lesbar bleibt.
 *  Geschätzt wird mit dem sichtbaren Text in zwei Spalten (Foliennummern zählen pauschal, damit sie nichts verschieben). */
const SOURCES_MAX = 15, SOURCES_LINES = 44;
function splitSources(all) {
  const lines = (x) => {
    const shown = [x.title, x.credit, x.text, x.url && x.url.slice(0, 60)].filter(Boolean).join(' · ').replace(/\[([^\]\n]+)\]\([^\s)]+\)/g, '$1');
    return Math.ceil((shown.length + (x.slides ? 9 : 0)) / 48) + 0.4;
  };
  const pages = [];
  let used = 0;
  for (const x of all) {
    const n = lines(x);
    if (!pages.length || pages[pages.length - 1].length >= SOURCES_MAX || used + n > SOURCES_LINES) { pages.push([]); used = 0; }
    pages[pages.length - 1].push(x); used += n;
  }
  return pages;
}
const isSourcesSlide = (q) => q.type === 'content' && q.layout === 'sources';
/** Quellenfolien füllen: erst Bilder, dann eigene Quellen, durchgezählt. Mehrere Quellenfolien teilen sich die Liste. */
function fillSources(qs, own) {
  const slides = qs.filter(isSourcesSlide);
  if (!slides.length) return;
  const all = [...imageSources(qs), ...(own || [])].map((x, i) => ({ n: i + 1, ...x }));
  const pages = splitSources(all), per = Math.ceil(all.length / slides.length);
  slides.forEach((q, k) => {
    q.sources = pages.length < slides.length ? all.slice(k * per, (k + 1) * per)
      : k === slides.length - 1 ? pages.slice(k).flat() : pages[k];
  });
}
/** Folgefolien (srcPart) hinter der letzten Quellenfolie anlegen oder entfernen, je nach Länge der Liste; ändert qs selbst.
 *  Überschrift und Aussehen folgen der ersten Quellenfolie. */
function pageSources(qs, own) {
  const parts = new Map();
  for (let i = qs.length - 1; i >= 0; i--) if (isSourcesSlide(qs[i]) && qs[i].srcPart) { parts.set(qs[i].id, qs[i]); qs.splice(i, 1); }
  const main = qs.filter(isSourcesSlide);
  if (main.length) {
    const first = main[0], more = splitSources([...imageSources(qs), ...(own || [])]).length - main.length;
    let at = qs.indexOf(main[main.length - 1]) + 1;
    while (at < qs.length && qs[at].type !== 'content' && qs[at].type !== 'video' && (qs[at].during || qs[at].at != null)) at++;
    for (let k = 0; k < more; k++) {
      const id = `${first.id.slice(0, 20)}s${k + 2}`, q = parts.get(id) || { id, type: 'content', title: '', text: '', layout: 'sources', srcPart: true };
      for (const key of ['title', 'pinLight', 'bgLight', 'bgBlur', 'titleSize', 'textSize', 'valign', 'sec', 'lvl', 'bg', 'bgCredit', 'bgCreditTitle', 'bgStyle', 'bgOverlay']) {
        if (first[key] === undefined) delete q[key]; else q[key] = first[key];
      }
      qs.splice(at + k, 0, q);
    }
  }
  fillSources(qs, own);
}
/** onDevice: lokale Organisation – die Dateien liegen auf dem Gerät, nicht hier */
function cleanMaterials(list, onDevice) {
  if (!Array.isArray(list)) return [];
  const seen = new Set();
  const out = [];
  for (const m of list.slice(0, 30)) {
    if (!m || typeof m !== 'object') continue;
    let mid = typeof m.id === 'string' && /^[a-z0-9]{6,16}$/.test(m.id) ? m.id : id(4);
    if (seen.has(mid)) mid = id(4);
    seen.add(mid);
    const title = str(m.title, 100).trim();
    if (m.kind === 'link') {
      let u; try { u = new URL(String(m.url || '').trim()); } catch { continue; }
      if (!/^https?:$/.test(u.protocol) || u.href.length > 2000) continue;
      out.push({ id: mid, kind: 'link', title: title || u.hostname.replace(/^www\./, ''), url: u.href });
    } else if (m.kind === 'file' && (onDevice ? matNameOk : matFileOk)(m.file)) {
      const ext = m.file.split('.')[1];
      const name = path.basename(str(m.name, 120).trim()).replace(/[\u0000-\u001f"\\/]/g, '') || 'Datei.' + ext;
      let size = int(m.size, 0, 15 * 1024 * 1024, 0); try { size = fs.statSync(path.join(MATERIAL, m.file)).size; } catch { /* liegt nur auf dem Gerät */ }
      out.push({ id: mid, kind: 'file', title: title || name.replace(/\.[^.]+$/, ''), file: m.file, name, ext, size });
    }
  }
  return out;
}

// ---------------------------------------------------------------- Konfiguration
let config = SESSION_ONLY ? { schoolName: 'QuizE Session-Server', fileUploadsOff: true } : {};
if (!SESSION_ONLY && fs.existsSync(CONFIG_FILE)) {
  config = JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf8'));
}
let changed = false;
if (!config.registrationCode) { config.registrationCode = crypto.randomBytes(4).toString('hex').toUpperCase(); changed = true; }
if (!config.secret) { config.secret = crypto.randomBytes(32).toString('hex'); changed = true; }
if (!config.schoolName) { config.schoolName = 'Meine Schule'; changed = true; }
if (!config.port) { config.port = 3000; changed = true; }
if (changed && !SESSION_ONLY) {
  fs.writeFileSync(CONFIG_FILE, JSON.stringify(config, null, 2), { mode: 0o600 });
  console.log('Konfiguration gespeichert. Der Registrierungscode für Lehrkräfte steht in config.json.');
}
const PORT = Number(process.env.PORT) || config.port;
// E-Mail-Versand (SMTP, von der Admin-Person in QuizE eingerichtet)
const mail = SESSION_ONLY ? null : require('./mail')({ file: path.join(DATA, 'mail.json'), secret: config.secret, hostname: config.domain, schoolName: () => config.schoolName });
const HOST = process.env.HOST || config.host || '127.0.0.1';
const tls = SESSION_ONLY && (process.env.QUIZE_TLS_CERT || process.env.QUIZE_TLS_KEY);
if (tls && !(process.env.QUIZE_TLS_CERT && process.env.QUIZE_TLS_KEY)) throw Error('QUIZE_TLS_CERT und QUIZE_TLS_KEY zusammen angeben.');
if (SESSION_ONLY && !tls && !['127.0.0.1', '::1', 'localhost'].includes(HOST)) {
  throw Error('Für den LAN-Betrieb TLS-Zertifikat und Schlüssel angeben oder einen HTTPS-Proxy vor localhost verwenden.');
}

// ---------------------------------------------------------------- Dateispeicher
/** Nachschlagewerk nach ID: ohne Prototyp, damit „__proto__“ oder „constructor“ als ID nie etwas findet oder verändert */
const dict = (o) => (o && typeof o === 'object' && !Array.isArray(o) ? Object.setPrototypeOf(o, null) : o);
/** Lesen und Speichern (store.js): Eine beschädigte oder nicht lesbare Datei ist ein Fehler, nie ein leerer Bestand */
function readJson(file, fallback, opts) {
  return dict(SESSION_ONLY ? fallback : store.readJson(file, fallback, opts));
}
function writeJson(file, obj, opts) {
  if (!SESSION_ONLY) store.writeJson(file, obj, opts);
}
/** Konten, Organisationen und KI-Verbindungen: SQLite, je Organisation eine eigene Datei (konten.js) */
let konten = null;
if (!SESSION_ONLY) {
  try { konten = require('./konten').open(DATA); } catch (e) { console.error('[QuizE] Start abgebrochen:', e.cause ? `${e.file} ist nicht lesbar.` : e.message); process.exit(1); }
  setInterval(() => { try { konten.tidy(); } catch (e) { console.error('Alte Kontendaten nicht aufgeräumt:', e.message); } }, 12 * 3600e3).unref();
}
const teachers = konten ? konten.teachers : dict({}); // immer dasselbe Objekt, sync() füllt es neu
const saveTeachers = () => konten.flush();
/** Ist eine Organisation gesperrt, sind ihre Adressen unbekannt: keine neuen Konten und Adressen, sonst gäbe es sie später doppelt */
function needAllOrgs() {
  if (konten.locked.size) throw httpError(503, 'Das geht gerade nicht, weil die Daten einer Organisation nicht lesbar sind. Bitte wende dich an die Administration.');
}
// Änderungen durch admin.js (Passwort-Reset, Löschen) ohne Neustart übernehmen
function syncTeachers() {
  if (konten && konten.sync() && acct) acct.ensureAdmin();
}
let localOrgs = null; // Lokale Organisationen (localorgs.js), wird weiter unten eingerichtet
let acct = null; // Konten & Verwaltung (accounts.js), wird weiter unten eingerichtet
/** Vor- und Nachname einer Lehrkraft (ältere Konten haben nur "name": erstes Wort = Vorname) */
function nameParts(t) {
  if (t.firstName) return { firstName: t.firstName, lastName: t.lastName || '' };
  const [first, ...rest] = String(t.name || '').trim().split(/\s+/);
  return { firstName: first || '', lastName: rest.join(' ') };
}
const surveyFile = (tid) => path.join(DATA, 'surveys', tid.replace(/[^a-z0-9]/gi, '') + '.json');
// Konten lokaler Organisationen: nie auf die Platte, nur im Arbeitsspeicher (localorgs.js)
const loadSurveys = (tid) => (localOrgs?.on(tid) ? localOrgs.loadDecks(tid) : readJson(surveyFile(tid), {}));
const saveSurveys = (tid, s) => (localOrgs?.on(tid) ? localOrgs.saveDecks(tid, s) : writeJson(surveyFile(tid), s));
/** Favoriten: eigene Standardfolien (z. B. „Ablauf“) einer Lehrkraft, mit Namen, in jede Präsentation einfügbar */
const favFile = (tid) => path.join(DATA, 'favorites', tid.replace(/[^a-z0-9]/gi, '') + '.json');
const loadFavs = (tid) => { const l = readJson(favFile(tid), []); return Array.isArray(l) ? l : []; };
const saveFavs = (tid, l) => { if (localOrgs?.on(tid)) throw httpError(403, localOrgs.BLOCKED); writeJson(favFile(tid), l); };

// ---------------------------------------------------------------- Hilfsfunktionen
const id = (n = 8) => crypto.randomBytes(n).toString('hex');
const str = (v, max) => String(v == null ? '' : v).replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, max);
const multiline = (v, max) => String(v == null ? '' : v).replace(/\r\n?/g, '\n').replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, ' ').replace(/\n{3,}/g, '\n\n').trim().slice(0, max);
/** Titel: einzeilig, aber mit höchstens 3 von der Lehrkraft gesetzten Zeilenumbrüchen (bessere Umbrüche am Beamer) */
const titleStr = (v, max) => {
  const t = String(v == null ? '' : v).replace(/\r\n?/g, '\n').replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, ' ')
    .replace(/(?<![ \t])[ \t]*\n\s*/g, '\n').trim().slice(0, max);
  let n = 0;
  return t.replace(/\n/g, () => (++n <= 3 ? '\n' : ' '));
};
const int = (v, min, max, def) => { const n = parseInt(v, 10); return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : def; };

/** Zu leicht zu erratende Passwörter → Fehlertext oder '' (Länge, häufige Passwörter, Name oder E-Mail darin) */
const COMMON_PW = new Set(('12345678 123456789 1234567890 0123456789 87654321 11111111 00000000 12341234 11223344 12121212 qwertzui qwertz123 qwertyuiop '
  + 'qwerty123 asdfghjk asdfasdf yxcvbnm1 passwort passwort1 passwort123 password password1 password123 iloveyou sommer2024 sommer2025 sommer2026 '
  + 'winter2025 winter2026 hallo123 hallo1234 schule123 schule2025 schule2026 lehrer123 lehrerin quize123 quizequize abcd1234 abc12345 test1234 '
  + 'testtest geheim123 willkommen willkommen1 welcome1 letmein1 fussball schalke04 dortmund09 bayern123 sonnenschein schatz123 hallohallo').split(' '));
function weakPassword(pw, t = {}) {
  pw = String(pw || '');
  if (pw.length < 8) return 'Das Passwort braucht mindestens 8 Zeichen.';
  const low = pw.toLowerCase(), plain = low.replace(/[^a-z0-9äöüß]/g, '');
  const parts = [String(t.email || '').split('@')[0], t.firstName, t.lastName, ...String(t.name || '').split(/\s+/), 'quize'].map((x) => String(x || '').toLowerCase()).filter((x) => x.length >= 4);
  if (COMMON_PW.has(low) || COMMON_PW.has(plain) || /^(.)\1+$/.test(pw) || /^(?:0123456789|1234567890|abcdefghij|qwertzuiop|9876543210)/.test(low)
    || new Set(pw).size < 4 || parts.some((x) => plain === x || (plain.includes(x) && plain.length - x.length < 4))) {
    return 'Dieses Passwort ist zu leicht zu erraten. Nimm zum Beispiel drei bis vier Wörter, die nichts miteinander zu tun haben.';
  }
  return '';
}
function hashPassword(pw, salt) {
  return crypto.scryptSync(pw, salt, 64).toString('hex');
}
function sign(value) {
  return crypto.createHmac('sha256', config.secret).update(value).digest('base64url');
}
function safeEqual(a, b) {
  const x = Buffer.from(String(a)), y = Buffer.from(String(b));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}
/** Schlüssel vergleichen, ohne über die Laufzeit die Länge zu verraten (beide Seiten erst hashen) */
function keyEqual(a, b) {
  const hash = (v) => crypto.createHash('sha256').update(String(v)).digest();
  return crypto.timingSafeEqual(hash(a), hash(b)) && String(a) === String(b);
}
/** Schlüssel zum Starten aus der Kopfzeile (URL-kodiert, weil Kopfzeilen keine Umlaute erlauben) */
function headerKey(req) {
  try { return decodeURIComponent(String(req.headers['x-quize-host'] || '')).normalize('NFC').trim().slice(0, 128); } catch { return ''; }
}
/**
 * Geräte-Token: Wer einmal mit dem richtigen Schlüssel gestartet hat, startet danach ohne ihn.
 * Enthält Geltungsbereich (Organisation bzw. 'server') und Zeitpunkt, signiert samt Stand des Schlüssels:
 * Ein neuer Schlüssel macht alle Token ungültig. Gespeichert wird nichts je Gerät; nur eine laufende
 * Gast-Sitzung kennt die Zufallszahl ihres Geräts (guestDevice), um gleichzeitige Geräte zu zählen.
 */
const DEVICE_MS = 365 * 864e5;
const deviceSign = (scope, version, at, rnd) => crypto.createHmac('sha256', SESSION_ONLY ? hostKey : config.secret).update(`quize-guest.${scope}.${version}.${at}.${rnd}`).digest('base64url');
const deviceRnd = (token) => String(token).split('.')[3];
function deviceToken(scope, version, rnd = crypto.randomBytes(9).toString('base64url')) {
  const at = Date.now().toString(36);
  return `qzg1.${scope}.${at}.${rnd}.${deviceSign(scope, version, at, rnd)}`;
}
/** → Geltungsbereich oder null; versionOf(scope) liefert den Stand des Schlüssels (null = keiner) */
function readDeviceToken(token, versionOf) {
  const m = /^qzg1\.(\w{1,40})\.([0-9a-z]{1,12})\.([\w-]{12})\.([\w-]{43})$/.exec(String(token || ''));
  if (!m) return null;
  const age = Date.now() - parseInt(m[2], 36), version = versionOf(m[1]);
  return version != null && age > -6e4 && age < DEVICE_MS && safeEqual(m[4], deviceSign(m[1], version, m[2], m[3])) ? m[1] : null;
}
const KEY_OLD = 'Dieses Gerät ist nicht mehr freigegeben. Bitte gib den aktuellen Schlüssel ein.';
/** Schutz der Schlüssel gegen Durchprobieren (keyguard.js); Protokoll unter Verwaltung → Sicherheit */
const KEYGUARD_FILE = path.join(DATA, 'keyguard.json');
let keyAlerted = 0;
const keyGuard = require('./keyguard')({
  secret: SESSION_ONLY ? hostKey : config.secret,
  read: SESSION_ONLY ? null : () => store.readJson(KEYGUARD_FILE, {}),
  write: SESSION_ONLY ? null : (obj) => store.writeJson(KEYGUARD_FILE, obj),
  alert: (ev) => { // Angriffsmodus bei Gast-Schlüsseln: Admins höchstens einmal am Tag per E-Mail
    if (SESSION_ONLY || ev.scope !== 'guest' || Date.now() - keyAlerted < 864e5 || !mail?.configured()) return;
    keyAlerted = Date.now();
    for (const t of Object.values(teachers).filter((x) => x.admin)) mail.send({
      to: t.email, subject: 'QuizE: Viele falsche Schlüssel für Gast-Sitzungen – ' + config.schoolName,
      title: 'Viele falsche Schlüssel für Gast-Sitzungen',
      text: `In den letzten 10 Minuten wurden ${ev.fails} falsche Schlüssel für Gast-Sitzungen eingegeben, von ${ev.nets} verschiedenen Adressen. Jemand versucht vermutlich, einen Schlüssel zu erraten. QuizE begrenzt unbekannte Adressen jetzt 30 Minuten lang strenger. Bekannte Netze und Geräte, die schon gestartet haben, sind nicht betroffen.`,
      footer: 'Unter Verwaltung → Sicherheit stehen die Einzelheiten. Dort kannst du Gast-Sitzungen ausschalten oder auf die Netze deiner Organisationen begrenzen lassen.',
    }).catch((e) => console.warn('[QuizE] Hinweis an Admins nicht gesendet:', e.message));
  },
});
/** Gesperrt → 429 mit Wartezeit; busy = zu viele Prüfungen von unbekannten Adressen */
function keyLocked(res, { wait, busy }) {
  const min = Math.max(1, Math.ceil(wait / 60e3));
  res.setHeader('Retry-After', String(Math.ceil(wait / 1000)));
  return send(res, 429, { code: 'KEY_LOCKED', wait: Math.ceil(wait / 1000), error: busy
    ? 'Gerade gehen sehr viele Schlüssel ein. Bitte versuche es in einer Minute erneut.'
    : `Zu viele falsche Schlüssel von diesem Netz. Bitte warte ${min} Min. und versuche es dann erneut.` });
}
/** Falscher Schlüssel: zählen; kurz vor der Sperre warnen, bei Sperre gleich 429 */
function keyWrong(res, scope, ip, error) {
  const r = keyGuard.fail(scope, ip);
  if (r.wait) return keyLocked(res, r);
  if (r.left > 2) return send(res, 403, { code: 'HOST_KEY', error });
  const warn = r.left === 1 ? 'Noch 1 Versuch, dann wird dieses Netz kurz gesperrt.' : `Noch ${r.left} Versuche, dann wird dieses Netz kurz gesperrt.`;
  const lang = res._lang || 'de'; // beide Sätze einzeln übersetzen, zusammen stehen sie nicht im Wörterbuch
  return send(res, 403, { code: 'HOST_KEY', left: r.left, error: Langs.message(error, lang) + ' ' + Langs.message(warn, lang) });
}
function parseCookies(req) {
  const out = {};
  (req.headers.cookie || '').split(';').forEach((p) => {
    const i = p.indexOf('=');
    if (i <= 0) return;
    const v = p.slice(i + 1).trim();
    try { out[p.slice(0, i).trim()] = decodeURIComponent(v); } catch { out[p.slice(0, i).trim()] = v; } // kaputtes %-Zeichen: kein Serverfehler
  });
  return out;
}
function isHttps(req) {
  return req.headers['x-forwarded-proto'] === 'https' || !!req.socket.encrypted;
}
// Anmeldung (Sitzung, gemerkte Geräte, E-Mail-Code, Passwort vergessen) → logins.js
let logins = null;
const setAuthCookie = (req, res, tid) => logins.setSession(req, res, teachers[tid]);
const getTeacher = (req, res) => logins.authenticate(req, res);

// Einfache Bremse gegen Durchprobieren (Login, Beitritt)
const hits = new Map();
const HITS_KEEP = 3600e3; // längstes Zeitfenster aller limited()-Aufrufe
function limited(key, max, windowMs) {
  const now = Date.now();
  const h = hits.get(key) || { n: 0, t: now };
  if (now - h.t > windowMs) { h.n = 0; h.t = now; }
  h.n++;
  hits.set(key, h);
  return h.n > max;
}
/** Wie limited(), aber ohne zu zählen: Kontingent verbraucht? */
function reached(key, max, windowMs) {
  const h = hits.get(key);
  return !!h && Date.now() - h.t <= windowMs && h.n >= max;
}
// ---- Beitritt: Bremse gegen Durchprobieren von Codes und Warteraum bei auffällig vielen Beitritten, siehe joinguard.js
const { codeGuard, joinGate } = require('./joinguard');
const codes = codeGuard({ secret: SESSION_ONLY ? hostKey : config.secret });
/** Startzeit zu einem Code (Sitzung, Tabellen-Spiel oder Sammlung), null = gibt es nicht */
const codeStart = (code) => sessions.get(code)?.createdAt ?? league.startOf?.(code) ?? collect.startOf?.(code) ?? null;
/** Schlüssel für den QR-Code des Hosts */
const joinKey = (code) => { const at = codeStart(code); return at == null ? '' : codes.keyOf(code, at); };
/** Darf diese Anfrage etwas über den Code erfahren? Prüft Schlüssel (?k=) und Teilnahme (?pid=&token=) */
const codeAllowed = (req, code, query) => codes.allow(clientIp(req), code, { createdAt: codeStart(code), key: query.get('k'),
  member: () => !!(sessions.has(code) ? studentAuth(sessions.get(code), query.get('pid'), query.get('token')) || waiterAuth(sessions.get(code), query.get('pid'), query.get('token')) : league.isMember?.(code, query.get('pid'), query.get('token'))) });
/** Höchstens so viele offene Verbindungen je Person; die älteste geht (meist längst abgerissen, etwa nach einem WLAN-Wechsel) */
const MAX_STREAMS = 8;
function addStream(set, res) {
  set.add(res);
  while (set.size > MAX_STREAMS) { const old = set.values().next().value; set.delete(old); old.end(); }
}
// Optionale IP-Grenze vor allen Routen. IPv4 und IPv6 getrennt halten
// (ein IPv6-Präfix wie ::/0 soll keine IPv4-Clients einschließen).
function addressFamily(ip) {
  return typeof ip === 'string' && !ip.includes('%') && net.isIP(ip);
}
function addressList(name, singleOnly = false) {
  const value = process.env[name];
  if (value === undefined) return null;
  return ipMatcher(value.split(','), name, singleOnly);
}
/** Adressen und CIDR-Netze → Prüffunktion; wirft bei einem ungültigen Eintrag */
function ipMatcher(entries, name, singleOnly = false) {
  const lists = { 4: new net.BlockList(), 6: new net.BlockList() };
  for (const entry of entries) {
    const [ip, bits, ...extra] = entry.trim().split('/');
    const family = addressFamily(ip), max = family === 4 ? 32 : 128;
    const prefix = bits === undefined ? max : Number(bits);
    if (!family || extra.length || (bits !== undefined && (singleOnly || !/^(0|[1-9]\d{0,2})$/.test(bits) || prefix > max))) {
      throw Error(name + ' enthält einen ungültigen Eintrag. Bitte IP-Adressen' + (singleOnly ? '' : ' oder CIDR-Netze') + ' mit Komma trennen.');
    }
    lists[family].addSubnet(ip, prefix, family === 4 ? 'ipv4' : 'ipv6');
  }
  return ip => {
    const family = addressFamily(ip);
    return !!family && lists[family].check(ip, family === 4 ? 'ipv4' : 'ipv6');
  };
}
const allowedIPs = addressList('QUIZE_ALLOWED_IPS');
const guestHostIPs = addressList('QUIZE_GUEST_HOST_IPS');
const trustedProxies = addressList('QUIZE_TRUSTED_PROXIES', true);
function accessIP(req) {
  const peer = (req.socket.remoteAddress || '').replace(/^::ffff:(?=\d+\.)/i, '');
  if (!trustedProxies?.(peer)) return peer;
  // Genau ein vorgeschalteter Proxy, der rechts die tatsächliche Gegenstelle einträgt.
  const chain = String(req.headers['x-forwarded-for'] || '');
  const last = chain.slice(chain.lastIndexOf(',') + 1).trim();
  return addressFamily(last) ? last : '';
}
function denyNetwork(req, res, path, error = 'Dieses Netzwerk ist nicht freigegeben. Bitte ‹mit dem Schulnetz› verbinden oder die Administration fragen.') {
  res.setHeader('Cache-Control', 'no-store');
  if (path.startsWith('/api/')) {
    if (path === '/api/guest/info' || appOrigin(req.headers.origin)) res.setHeader('Access-Control-Allow-Origin', '*');
    return send(res, 403, { error, code: 'NETWORK_DENIED' });
  }
  res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
  res.end(Words.text(Langs.message(error, res._lang || 'de'), res._words || wordsOf()));
}

/** IP des Geräts: hinter einem Webserver der letzte X-Forwarded-For-Eintrag – den hängen nginx, Apache und Caddy selbst an.
 *  X-Real-IP nur, wenn er fehlt: Apache und Caddy reichen diese Kopfzeile ungeprüft vom Gerät durch.
 *  Kopfzeilen nur vom lokalen Proxy glauben – sonst ließen sie sich fälschen. */
function clientIp(req) {
  if (allowedIPs || guestHostIPs || trustedProxies) return accessIP(req);
  const ra = req.socket.remoteAddress || '';
  if (!/^(127\.|::1$|::ffff:127\.)/.test(ra)) return ra;
  const xff = String(req.headers['x-forwarded-for'] || '');
  return xff.slice(xff.lastIndexOf(',') + 1).trim() || String(req.headers['x-real-ip'] || '').trim() || ra;
}

// ---------------------------------------------------------------- Präsentations-Schema
// Format siehe SCHEMA.md. Bewusst tolerant, damit auch KI-generiertes JSON ohne Nacharbeit funktioniert.
const TYPES = ['choice', 'quiz', 'wordcloud', 'open', 'scale', 'ranking', 'estimate', 'gap', 'match', 'group', 'content', 'video'];
const MAX_STATEMENTS = 6; // Skala mit mehreren Aussagen: höchstens so viele Schieberegler
/** Fragen mit richtiger Lösung, Punkten, Timer und Auflösung: 'quiz' (Multiple Choice oder Wahr/Falsch
 *  im Quiz-Modus), Lückentext, Zuordnen, Gruppieren, Schätzfragen, außer mit quiz: false (dann nur Meinungsbild
 *  ohne Punkte), und Ranking mit quiz: true (richtige Reihenfolge) */
const scored = (q) => !!q && (['quiz', 'gap', 'match', 'group'].includes(q.type) || (q.type === 'estimate' && q.quiz !== false) || (q.type === 'ranking' && q.quiz === true));
/** Aufgaben mit mehreren Teilen: Punkte anteilig je richtigem Teil. Jede:r löst sie für sich (keine Mehrheit am Tor) */
const partial = (q) => scored(q) && (q.type === 'quiz' ? !!q.multi : q.type !== 'estimate');
/*
 * Lückentext: Im Text stehen die Lücken in eckigen Klammern – "Die [Photosynthese] findet in den [Chloroplasten] statt."
 * Höchstens GAP_MAX Lücken, jedes Wort nur einmal (Groß-/Kleinschreibung egal); doppelte oder überzählige
 * Klammern werden zu normalem Text. Die Teilnehmenden ziehen die gemischten Wörter in die Lücken.
 */
const GAP_MAX = 4, GAP_LEN = 40;
function gapParse(text) {
  const t = String(text == null ? '' : text);
  const segs = [''], words = [];
  const re = /\[([^[\]\n]{1,80})\]/g;
  let last = 0, m;
  while ((m = re.exec(t))) {
    segs[segs.length - 1] += t.slice(last, m.index);
    last = re.lastIndex;
    const w = m[1].replace(/\s+/g, ' ').trim().slice(0, GAP_LEN);
    if (w && words.length < GAP_MAX && !words.some((x) => x.toLowerCase() === w.toLowerCase())) { words.push(w); segs.push(''); } else segs[segs.length - 1] += m[1];
  }
  segs[segs.length - 1] += t.slice(last);
  return { segs, words };
}
/** Wörter eines Lückentexts gemischt – fest je Frage (Beamer und alle Handys zeigen dieselbe Reihenfolge), nie in Lösungsreihenfolge */
function gapBank(q) {
  const { words } = gapParse(q.text);
  let h = 0;
  for (const c of String(q.id)) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  const order = words.map((_, i) => i);
  for (let i = order.length - 1; i > 0; i--) { h = (Math.imul(h, 1103515245) + 12345) >>> 0; const j = h % (i + 1); [order[i], order[j]] = [order[j], order[i]]; }
  if (order.length > 1 && order.every((o, i) => o === i)) order.push(order.shift());
  return order.map((i) => words[i]);
}
/*
 * Zuordnen: options[i] (Text und/oder Bild) gehört zu pairs[i]. Die Geräte bekommen pairs gemischt als „cards“,
 * die Antwort nennt je Option die Stelle in „cards“. Gleiche Texte zählen als gleich.
 * Gruppieren: options sind Karten, correct[i] die Nummer der Gruppe in groups.
 */
const PAIR_MAX = 6, BASKET_MAX = 4, CARD_LEN = 120, GROUP_LEN = 60;
/** Reihenfolge der Karten beim Zuordnen: fest je Frage und nie die der Lösung (wie matchOrder in public/shared.js) */
function matchOrder(q) {
  let h = 7;
  for (const c of String(q.id)) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  const order = q.pairs.map((_, i) => i);
  for (let i = order.length - 1; i > 0; i--) { h = (Math.imul(h, 1103515245) + 12345) >>> 0; const j = (h >>> 8) % (i + 1); [order[i], order[j]] = [order[j], order[i]]; }
  if (order.length > 1 && order.every((o, i) => o === i)) order.push(order.shift());
  return order;
}
const sameCard = (a, b) => String(a).trim().toLowerCase() === String(b).trim().toLowerCase();
/** Ranking mit Punkten: Optionen in der richtigen Reihenfolge (fehlt correct, ist es die gespeicherte) */
const isOrder = (list, n) => Array.isArray(list) && list.length === n && new Set(list).size === n && list.every((x) => Number.isInteger(x) && x >= 0 && x < n);
const rankRight = (q) => (isOrder(q.correct, q.options.length) ? q.correct : q.options.map((_, i) => i));
/** Lösung einer Aufgabe mit mehreren Teilen in derselben Form wie die Antwort */
function solution(q) {
  if (q.type === 'gap') return gapParse(q.text).words;
  if (q.type === 'ranking') return rankRight(q);
  if (q.type !== 'match') return q.correct;
  const order = matchOrder(q);
  return q.pairs.map((_, i) => order.indexOf(i));
}
/** Antwort auf eine Aufgabe mit mehreren Teilen prüfen: { value, hits, of, share (0–1), correct } oder { error } */
function gradeParts(q, v) {
  const list = Array.isArray(v) ? v.slice(0, 20) : [v];
  const done = (value, hits, of, wrong = 0) => ({ value, hits, of, share: Math.max(0, hits - wrong) / of, correct: hits === of && !wrong });
  if (q.type === 'gap') {
    // je Lücke ein Wort aus der Wortliste, jedes Wort genau einmal
    const { words } = gapParse(q.text);
    if (!words.length) return { error: 'Dieser Lückentext hat keine Lücken.' };
    const got = list.slice(0, words.length).map((x) => words.find((w) => w.toLowerCase() === String(x == null ? '' : x).trim().toLowerCase()));
    if (got.length !== words.length || got.some((x) => !x)) return { error: 'Bitte alle Lücken füllen.' };
    if (new Set(got).size !== got.length) return { error: 'Jedes Wort darf nur einmal vorkommen.' };
    return done(got, got.filter((w, g) => w === words[g]).length, words.length);
  }
  const n = q.options.length;
  if (q.type === 'quiz') {
    // Mehrfachauswahl: jedes falsche Kreuz hebt ein richtiges auf – alles anzukreuzen lohnt sich nicht
    const got = [...new Set(list.filter((x) => Number.isInteger(x) && x >= 0 && x < n))].sort((a, b) => a - b);
    if (!got.length) return { error: 'Bitte eine Antwort wählen.' };
    const hits = got.filter((x) => q.correct.includes(x)).length;
    return done(got, hits, q.correct.length, got.length - hits);
  }
  if (q.type === 'ranking') {
    if (!isOrder(list, n)) return { error: 'Bitte alle Optionen sortieren.' };
    const right = rankRight(q);
    return done(list, list.filter((x, pos) => x === right[pos]).length, n);
  }
  if (q.type === 'match') {
    if (!isOrder(list, n)) return { error: 'Bitte alles zuordnen.' };
    const order = matchOrder(q);
    return done(list, list.filter((c, i) => sameCard(q.pairs[order[c]], q.pairs[i])).length, n);
  }
  if (list.length !== n || list.some((g) => !Number.isInteger(g) || g < 0 || g >= q.groups.length)) return { error: 'Bitte alle Karten einsortieren.' };
  return done(list, list.filter((g, i) => g === q.correct[i]).length, n);
}
/** Höchstpunktzahl einer Quizfrage (einstellbar je Frage, Standard 10) */
const DEF_POINTS = 10, MAX_POINTS = 10000;
const maxPoints = (q) => (scored(q) ? q.points || DEF_POINTS : 0);
const arcade = require('./public/arcade-rules');
const liveRules = (g) => arcade.live(g.kind); // Regeln der Spiele mit Spielleitung und der Teamspiele (laufen wie die übrigen aus arcade-rules.js als Runde)
const { MIN: CREW_MIN, MAX: CREW_MAX } = require('./public/team-rules');
function arcadeQuizMax(s) {
  if (s.host || isSelf(s) || s.coop || s.chance || s.launchAt ||
      !['closed','lobby','open'].includes(s.phase)) return null;
  return quizPoints(s);
}
const quizPoints = (s) => s.survey.questions.reduce((sum,q) => sum + maxPoints(q), 0);
// „Minispiel starten“ bietet zwei Sorten an: die Spiele aus arcade-rules.js und die zum Einfügen aus minigames.js (laufen als Aufgabe auf den Geräten)
const isPadGame = (kind) => typeof kind === 'string' && Object.hasOwn(MiniGames.games, kind);
// 'vote' = die Gruppe entscheidet vor jeder Runde
const VOTE = 'vote';
// Im Editor eingesetzt, ohne das Spiel festzulegen: ausgelost beim Start der Sitzung bzw. Abstimmung, sobald die Folie dran ist
const OPEN_SLOTS = { random: 'Zufälliges Minispiel', [VOTE]: 'Minispiel-Abstimmung' };
// Nur bei inkompatiblen Änderungen an Start, Steuerung oder Spielzustand erhöhen.
const liveInfo = {
  version: require('./package.json').version, protocol: 1, finalResults: true,
  games: [VOTE, 'random', ...Object.keys(arcade.games), ...Object.keys(MiniGames.games)]
};
const inSlot = (kind) => kind === VOTE || isPadGame(kind); // läuft über einen eigenen Platz im Ablauf statt als Runde über der Folie
const gameTitle = (kind) => (kind === VOTE ? 'Minispiel-Abstimmung' : isPadGame(kind) ? MiniGames.games[kind].name : typeof kind === 'string' && Object.hasOwn(arcade.games, kind) ? arcade.games[kind].title : null);
/** Sitzung nur für ein Minispiel (ohne Präsentation): Einstellungen prüfen, null = ungültig */
function cleanGame(x) {
  if (!x || typeof x !== 'object' || !gameTitle(x.kind)) return null;
  const teams = arcade.isTeam(x.kind) ? int(x.teams, CREW_MIN, CREW_MAX, CREW_MIN) : int(x.teams, 0, TEAM_MAX, 0);
  return { kind:x.kind, local:x.kind==='puzzle' || inSlot(x.kind) || arcade.isLive(x.kind) || x.local===true, teams:teams>=2 ? teams : 0, rounds:x.rounds===5 ? 5 : 3 };
}
function arcadePad(s, pid, g = s.arcade) {
  const row = g.rows.find(r => r.id === pid);
  return {id:g.id, kind:g.kind, start:g.start, from:g.from, ...(g.wait ? {wait:true} : {}), duration:g.duration, done:g.done, no:row?.no, team:row?.team,
    automatic:!!g.automatic, won:!!row?.won, gain:row?.gain, kept:!!row?.kept, ...(g.done ? {place:row?.place,places:row?.places} : {}), ...(g.solo ? {solo:true} : {}), ...(g.done ? {hits:row?.hits} : {}),
    ...(g.live ? {local:true,live:liveRules(g).view(g,pid),...(row ? {row:{hits:row.hits,led:row.led||0,sum:row.sum||0}} : {})} :
      g.kind==='puzzle' && row ? {local:true,row:{...row,current:g.path[row.hits]}} :
      g.kind==='hop' && row ? {seed:g.seed,local:g.local,row} :
      arcade.isMath(g.kind) && row ? {local:g.local,row:mathView(g,row)} :
      g.local && row && !g.done ? {path:g.path, row} : {})};
}
function mathView(g,row) {
  // Nur die zuletzt beantwortete und die aktuelle Aufgabe ans eigene Gerät.
  return {...row,previous:g.path[row.turn],current:g.path[row.turn+1]};
}
/** Minispiele, die in dieser Sitzung schon dran waren oder fest im Ablauf stehen. Offene Plätze (Host wählt, Abstimmung) tragen nur einen Platzhalter */
function usedGames(s, exceptQid) {
  const used = new Set(s.arcadeSeen);
  for (const q of s.survey.questions) if (q.mini && q.id !== exceptQid && !['pick', VOTE].includes(s.miniBreaks?.[q.id])) used.add(q.mini);
  if (used.has('signal')) used.add('sprint');
  if (used.has('sprint')) used.add('signal');
  return used;
}
/** Kein Minispiel zweimal in einer Sitzung: Spiele, die noch nicht dran waren. Ohne Präsentation ist jede Runde für sich, dort gilt das nicht */
function freshGames(s, exceptQid) {
  const used = s.game ? new Set() : usedGames(s, exceptQid);
  return breakGames(s).filter(k => !used.has(k));
}
/** Spiele zur Wahl auf einem eigenen Platz. Bleibt keine Wahl mehr, stehen wieder alle bereit */
function choiceGames(s, qid) {
  const fresh = freshGames(s, qid);
  return fresh.length > 1 ? fresh : breakGames(s);
}
/** Die (höchstens) vier ausgelosten Spiele, aus denen der Host wählt. Sie bleiben gleich, auch nach „Andere Wahl“ und einem Neustart */
function pickOptions(s, q) {
  const all = choiceGames(s, q.id), list = (s.miniOptions ||= {})[q.id];
  if (!list || list.some(k => !all.includes(k))) s.miniOptions[q.id] = MiniGames.ballotOptions(all, crypto.randomInt);
  return s.miniOptions[q.id];
}
/** Spiel aus minigames.js, Abstimmung ('vote') oder Auswahl durch den Host ('pick') sofort: als eigener Platz hinter der aktuellen Folie, mit Erklärung bzw. Spielwahl */
function startPadGame(s, kind) {
  const qs = s.survey.questions, cur = currentQ(s);
  let at = nextLiveIndex(s);
  while (qs[at]?.during) at++; // Fragen zur Folie bleiben bei ihrer Folie
  const game = slotGame(isPadGame(kind) ? kind : 'sprint', id(6), cur?.sec);
  qs.splice(at, 0, game);
  fillSources(qs, s.survey.sources); // Foliennummern rücken mit
  (s.miniBreaks ||= {})[game.id] = isPadGame(kind) ? 'intro' : kind;
  // Abenteuerlevel: Die Stationen der folgenden Fragen rücken mit
  if (s.route) s.route = Object.fromEntries(Object.entries(s.route).map(([i, stop]) => [Number(i) >= at ? Number(i) + 1 : i, stop]));
  if (s.arcadePlan) { // zählt wie jede selbst gestartete Runde
    s.arcadePlan.used++;
    for (const t of completedArcadeTasks(s)) if (!s.arcadePlan.checked.includes(t)) s.arcadePlan.checked.push(t);
  }
  delete s.chancePending;
  gotoQuestion(s, at, undefined, { resumed: true });
}
/** Minispiel ohne Präsentation: gespielte Aufgabe, Punkte und ausgeloste Teams vor der nächsten Runde entfernen */
function clearPadGame(s) {
  s.survey.questions = [];
  s.answers.clear(); s.revealed.clear(); s.coopQs.clear();
  delete s.miniBreaks; delete s.miniOptions;
  s.teams = 0;
  s.index = -1; s.phase = 'lobby'; s.leaderboard = false;
  for (const p of s.participants.values()) { p.score = 0; delete p.team; }
}
function closeArcade(s) {
  clearTimeout(s._arcadeEnd);
  clearTimeout(s._arcadeFrame);
  s._arcadeFrame = null;
  s.arcadeNext = null;
  s.arcade = null;
}
/** „Rangliste nach jeder Frage“ ist nur vorne zu sehen: Auf den Geräten bleibt „Richtig“ oder „Falsch“ stehen, bis es gemeinsam weitergeht */
const boardFrontOnly = (s) => !!s.boardEach && s.phase !== 'ended';
/** Kommt nach dieser Runde die Rangliste? Nur mit „Rangliste nach jeder Frage“; nach der letzten Frage folgt direkt die Siegerehrung */
const boardAfterArcade = (s, next) => !!s.boardEach && hasQuiz(s) && !next?.end && (!!next || nextLiveIndex(s)<s.survey.questions.length);
/** Rangliste nach einer Runde zeigen. boardGo = wohin „Weiter“ danach führt ({} = zurück zur Folie, von der aus gestartet wurde) */
function showArcadeBoard(s,next) {
  if(next) s.boardGo={index:next.index,pos:next.pos,...next.opts};
  else if(!s.leaderboard) s.boardGo={};
  s.leaderboard=true;
  s.boardDone=true; // zu dieser Frage nicht noch einmal
  pushAll(s);
}
/** Mit „Rangliste nach jeder Frage“ geht es ohne eigene Tabelle direkt zur Rangliste, dort kommen die Bonuspunkte dazu.
 *  Gemeinsam als Klasse zählt das Spiel nicht zum Stand, deshalb bleibt dort die Tabelle des Spiels */
const straightToBoard = (s) => !s.coop && !s.classScoring && boardAfterArcade(s,s.arcadeNext);
/** Runde gewertet: Tabelle des Spiels oder gleich die Rangliste zeigen */
function arcadeSettled(s) {
  if(!straightToBoard(s)) return pushAll(s);
  leaveArcade(s,s.arcade);
}
/** Runde verlassen: weiter zu Rangliste, nächster Folie oder Siegerehrung; abgebrochen: zurück zur bisherigen Frage.
 *  shown = Spiel, dessen Ergebnis auf den Geräten stehen bleibt, solange vorne die Rangliste steht */
function leaveArcade(s,shown=null) {
  const done=s.arcade.done, next=done && s.arcadeNext;
  // Folgt die Tabelle, startet sie mit dem Stand vor der Runde: addiert wird genau der Gewinn aus dem Minispiel
  if(next?.board || (done && boardAfterArcade(s,next))) boardSeen(s,Object.fromEntries(s.arcade.rows.map(r=>[r.id,r.gain || 0])));
  closeArcade(s);
  if(shown) s.arcadeShown=shown;
  if(next?.end) endLiveSession(s);
  else if(next?.board) { s.leaderboard=true; pushAll(s); }
  else if(done && boardAfterArcade(s,next)) showArcadeBoard(s,next);
  else if(next) gotoQuestion(s,next.index,next.pos,{...next.opts,resumed:true});
  else pushAll(s);
}
function arcadePlayers(s) {
  return [...s.participants.values()].filter(p=>s.studentClients.get(p.id)?.size);
}
/** Teams nur für diese Runde auslosen: verändert weder die Quizteams noch die Avatare */
function drawTeams(players,teams) {
  shuffled(players.length).forEach((index,i)=>{ players[index]={...players[index],team:i%teams}; });
}
function completedArcadeTasks(s) {
  const q=currentQ(s);
  const tasks=q?.type==='content' ? duringOf(s,s.index) : [q];
  return tasks.filter(x=>scored(x) && s.revealed.has(x.id)).map(x=>x.id);
}
function nextLiveIndex(s) {
  return s.index+1+(currentQ(s)?.type==='content'?duringOf(s,s.index).length:0);
}
function endLiveSession(s) {
  gate.close(s); // wer noch wartet, sieht „Diese Sitzung ist beendet.“
  stopLaunch(s); stopTaskTimers(s); stopNext(s);
  clearTimeout(s.timer); clearTimeout(s._evT); clearTimeout(s._rndT);
  s.wEvent=null;
  const q=currentQ(s);
  if(s.phase==='open' && isCoop(s,q)) coopScore(s,q);
  s.phase='ended';
  delete s.banned; delete s.fixedNames; if (s.qaMuted) s.qaMuted = s.qaMuted.map(({ key, ...m }) => m);
  for (const p of s.participants.values()) delete p.dev;
  s.leaderboard=hasQuiz(s);
  if(s.local || (!s.ephemeral && !s.test && !keepMs(s.teacherId))) s.noKeep=true;
  if(!s.game && (!s.ephemeral || s.local)) archiveResults(s); // reines Minispiel: keine Fragen, also nichts auszuwerten
  if(s.handouts?.length) s.handouts=[];
  s.method=null;
  pushAll(s);
  if (s.ephemeral || s.noKeep) letGo(s);
}
/** Nichts bleibt auf dem Server (Gast-Sitzung oder Organisation ohne Speicherung): Die offenen Geräte bekommen den Endstand, dann ist die Sitzung weg */
function letGo(s) {
  sessions.delete(s.code);
  clearTimeout(s._tTimer);
  clearTimeout(s._sTimer);
  clearTimeout(s._rTimer);
  clearTimeout(s._wTimer);
  clearTimeout(s._cpTimer);
  clearTimeout(s._fTimer);
  clearTimeout(chanceTimers.get(s));
  for (const p of s.participants.values()) clearTimeout(chanceTimers.get(p));
  closeArcade(s);
  if (s.teacherClients.size) {
    // Nur die steuernde Präsentationsansicht erhält den Export vor dem Aufräumen.
    const state = { ...teacherState(s), ...(s.noKeep ? { gone: true, ...(s.errors ? { finalErrors: allErrors(s) } : {}) } : {}) };
    const clients = [...s.teacherClients];
    const exporting = clients.filter(r => (r.finalResults || s.noKeep) && !s.game);
    sseAll(clients.filter(r => !exporting.includes(r)), state);
    if (exporting.length) {
      try {
        const report = sessionReport(s);
        if (s.ephemeral) report.images = {}; // sonst liegen die Bilder weiter in data/media
        // Reine Inhaltsfolien gehören nicht zum Ergebnis-PDF, nur die Titelfolie am Anfang (wie titleSlide in public/export.js).
        const isTitle = (q, i) => !i && q.type === 'content' && !q.mini && (['title', 'titelbild'].includes(q.layout) || (q.layout === 'auto' && !q.image));
        const images = new Set();
        if (s.ephemeral) for (const [i, q] of report.questions.entries()) {
          if ((q.type === 'content' || q.type === 'video') && !isTitle(q, i)) continue;
          for (const name of [q.image, q.image2, q.bg, ...(q.optionImages || [])]) if (s.images?.has(name)) images.add(name);
        }
        for (const name of images) {
          const buf = s.images.get(name);
          report.images[name] = 'data:' + MEDIA_MIME[name.split('.')[1]] + ';base64,' + buf.toString('base64');
        }
        sseAll(exporting, { ...state, finalResults: report });
      } catch (e) {
        console.error('Ergebnisexport fehlgeschlagen:', e.message);
        sseAll(exporting, state);
      }
    }
  }
  clearSelfTimers(s);
  s.images?.clear();
  for (const r of s.teacherClients) r.end();
  for (const set of s.studentClients.values()) for (const r of set) r.end();
  if (s.noKeep) snapshotSessions(); // auch aus der Sicherungsdatei
}
/**
 * Zufällige Minispiele einrichten. pick = wer das Spiel auswählt, wenn eines kommt: random | host | vote.
 * Gelost wird nach jeder Quizfrage, höchstens eines je fünf Quizfragen (arcade.plan). Eingesetzte Spiele zählen nicht als Frage.
 */
function planArcade(s,pick) {
  const plan=arcade.plan(s.survey.questions.filter(q=>scored(q) && !q.mini).map(q=>q.id));
  if(plan.limit) s.arcadePlan={...plan,pick};
}
function maybeArcade(s,next) {
  const plan=s.arcadePlan;
  if(!plan || s.arcade || s.phase!=='closed' || s.host || isSelf(s) || s.chance || s.launchAt) return false;
  if(next.index!=null && s.survey.questions[next.index]?.mini) return false; // dort kommt schon ein eingefügtes Spiel
  const players=arcadePlayers(s);
  if(!players.length) return false;
  if(arcade.draw(plan,completedArcadeTasks(s))) plan.due=true;
  if(!plan.due || plan.used>=plan.limit) return false;
  const q=currentQ(s), pick=plan.pick || 'random';
  if(pick!=='random' || s.coop) {
    // Spielwahl und gemeinsame Spiele brauchen einen eigenen Platz im Ablauf. Mitten im Video geht das nicht, dann kommt das Spiel danach
    if(q.at!=null || q.type==='video' || s.survey.questions.length>=200) return false;
    delete plan.due;
    const kinds=freshGames(s);
    if(!kinds.length) return false; // alle Spiele waren schon dran
    const kind=pick!=='random' && kinds.length>1 ? pick==='vote' ? VOTE : 'pick' : kinds[crypto.randomInt(kinds.length)];
    if(kind!==VOTE && kind!=='pick' && !isPadGame(kind)) return false; // nur noch ein Live-Spiel übrig: hier keine Wahl mehr
    startPadGame(s,kind);
    return true;
  }
  delete plan.due;
  const quizMax=quizPoints(s);
  const choices=freshGames(s).filter(k=>!isPadGame(k));
  if(!choices.length) return false; // alle Spiele waren schon dran
  const kind=choices[crypto.randomInt(choices.length)];
  startArcade(s,kind,quizMax,players,true,teamsPlay(s,players),next);
  return true;
}
/** Spielen die Quizteams diese Runde gegeneinander? */
const teamsPlay = (s,players) => !!s.teams && players.every(p=>p.team!=null) && new Set(players.map(p=>p.team)).size>1;
/** Gewähltes Spiel aus arcade-rules.js in einer Spielpause starten. Danach geht es mit der nächsten Folie weiter (ohne Präsentation: Warteraum) */
function startSlotArcade(s, crews = 0) {
  const index=s.index+1;
  const next=s.game ? {slot:true,index:-1} : index<s.survey.questions.length ? {slot:true,index} : {slot:true,end:true};
  const players=arcadePlayers(s);
  if(!players.length) { // z. B. beim Durchsehen ohne Klasse: Pause überspringen
    if(next.end) endLiveSession(s); else gotoQuestion(s,next.index,undefined,{resumed:true});
    return false;
  }
  let teams=teamsPlay(s,players);
  if(!teams && crews && arcade.isTeam(currentQ(s).mini)) { drawTeams(players,Math.min(crews,players.length)); teams=true; }
  startArcade(s,currentQ(s).mini,quizPoints(s),players,true,teams,next,s.game?.rounds);
  return true;
}
function startArcade(s, kind, quizMax, players, local, teams, next=null, rounds=3) {
  stopNext(s);
  if(s.leaderboard) boardSeen(s); // die Rangliste danach zeigt nur den Zugewinn aus der Runde
  const g = s.arcade = arcade.create(kind, id(), Date.now(), quizMax, players, teams, rounds);
  g.local ||= local;
  if(!s.game && !s.arcadeSeen?.includes(kind)) (s.arcadeSeen ||= []).push(kind);
  if(s.arcadePlan && !next?.slot) {
    const plan=s.arcadePlan;
    plan.used++;
    for(const id of completedArcadeTasks(s)) if(!plan.checked.includes(id)) plan.checked.push(id);
  }
  if(next) {
    s.arcadeNext=next;
    if(next.slot) { g.slot=true; g.start-=arcade.intro; } // die Erklärung stand schon da
    else { g.automatic=true; g.start+=arcade.announcement; }
    g.continueLabel=next.end?'Zur Siegerehrung':next.board?'Zur Rangliste':'Weiter'; g.to=next.end?'end':next.board?'board':'next';
  }
  if(!g.slot) g.from=g.start-arcade.intro-arcade.countdown; // ab hier steht die Erklärung (nach der Ansage)
  if(s.arcadeWait && !g.slot) { g.wait=true; g.start=g.from+365*864e5; } // … bis der Host den Countdown startet (beginArcade)
  if(boardAfterArcade(s,next)) { g.continueLabel='Zur Rangliste'; g.to='board'; }
  if(s.game) { g.solo=true; g.continueLabel='Zum Warteraum'; g.to='lobby'; } // Minispiel ohne Präsentation
  armArcade(s);
  pushAll(s);
}
/** Host hat „Spiel starten“ gewählt: Die Erklärung ist vorbei, 3 · 2 · 1. Der kleine Vorlauf gleicht den Weg zu den Geräten aus */
function beginArcade(s) {
  const g=s.arcade;
  if(!g.wait) return; // zweiter Klick oder zweites Gerät
  delete g.wait;
  g.start=Math.max(Date.now(),g.from)+arcade.countdown+250;
  armArcade(s);
  pushAll(s);
}
/** Neuer Stand eines Spiels mit Spielleitung oder Teamspiels an Beamer und Handys; jedes Handy bekommt nur, was es wissen darf */
function pushLive(s, phones = true) {
  const g=s.arcade;
  sseAll(s.teacherClients,{arcadeFrame:g.id,live:liveRules(g).view(g)});
  if(phones) for(const [pid,clients] of s.studentClients) sseAll(clients,{arcadeLive:g.id,live:liveRules(g).view(g,pid)});
}
/** Spiel mit Spielleitung oder Teamspiel bis jetzt vorrücken und den nächsten Termin stellen (auch die Fristen der Spielleitung) */
function runLive(s) {
  const g=s.arcade;
  clearTimeout(s._arcadeEnd);
  if(!g?.live || g.done || g.wait || s.phase==='ended') return;
  const changed=liveRules(g).step(g,Date.now(),id=>!!s.studentClients.get(id)?.size);
  if(g.live.phase==='end') {
    g.duration=Date.now()-g.start;
    arcade.settle(g,s.participants,Date.now());
    return arcadeSettled(s);
  }
  if(changed) pushLive(s,changed!=='frame'); // Zwischenstände braucht nur der Beamer
  s._arcadeEnd=setTimeout(()=>{ if(s.arcade===g) runLive(s); },Math.max(4,Math.min(500,liveRules(g).next(g,Date.now())-Date.now())));
}
function armArcade(s) {
  const g=s.arcade;
  if(g.wait) return;
  if(g.live) return runLive(s);
  function finish() {
    if (s.arcade !== g || s.phase === 'ended') return;
    if (!arcade.settle(g, s.participants, Date.now())) {
      s._arcadeEnd = setTimeout(finish, Math.max(1, g.start + g.duration - Date.now()));
      return;
    }
    arcadeSettled(s);
  }
  if(!g.done) finish();
}
// Lesezeit und Schutz vor Durchklicken – dieselben Regeln stehen in public/player-test.js (Vergleich: test/pace-guard.js)
/** Zeichen, die man bei einer Aufgabe lesen muss (Bilder zählen wie ein paar Wörter); head = auch die Frage (ohne eigene Lesezeit) */
function readChars(q, head) {
  const n = (list) => (Array.isArray(list) ? list : []).reduce((a, x) => a + String(x == null ? '' : typeof x === 'object' ? x.text || '' : x).length, 0);
  return (head ? String(q.title || '').length + (q.image ? 25 : 0) : 0) + String(q.text || '').length + (q.optionImages || []).filter(Boolean).length * 12 + n(q.options) + n(q.pairs) + n(q.groups) + n(q.statements);
}
/** Handgriffe: So viele Sekunden braucht ein Teil (Karte, Paar, Lücke, Kreuz), wenn man es gut kann. In 3D kommt der Weg dazu */
const PART_SEC = { quiz: .4, group: .9, gap: 1.2, match: 1.2, ranking: 1.2 };
/** So lange gibt es die vollen Punkte – knapp bemessen, nur wer es wirklich kann, schafft das: 1,5 s ankommen, schnell lesen (35 Zeichen je s),
 *  dazu die Handgriffe je nach Aufgabe (Schätzfrage 1,5 s, sonst PART_SEC je Teil). Höchstens 40 % der Zeit. Minispiele: ein Viertel der Zeit.
 *  world = 3D: Frage und Weg zählen dazu */
function graceMs(q, total, world) {
  if (q.mini) return total * .25;
  const parts = !partial(q) ? 0 : q.type === 'gap' ? gapParse(q.text).words.length : (q.options || []).length;
  const sec = 1.5 + readChars(q, world || q.during || !q.readTime) / 35 + (q.type === 'estimate' ? 1.5 : parts * (world ? 3.5 : PART_SEC[q.type])) + (world ? 3 : 0);
  return Math.min(total * .4, sec * 1000);
}
/** Punkte, die jetzt noch zu holen sind: in der ersten Phase (graceMs) alle, danach sofort mindestens einer weniger und gleichmäßig sinkend
 *  bis auf die Hälfte beim Ablauf. Ohne Zeitlimit (total 0) immer alle */
function pointsLeft(q, max, left, total, world) {
  if (!total) return max;
  const grace = graceMs(q, total, world);
  if (total - left <= grace) return max;
  return Math.max(1, Math.min(max - 1, Math.round(max * (0.5 + 0.5 * Math.max(0, left) / (total - grace)))));
}
/** Eigenes Tempo, Schutz vor Durchklicken: Antworten sind erst 1 s nach dem Erscheinen wählbar, nach dem Antworten geht es erst nach 1 s weiter.
 *  Nicht bei Minispielen und beim Schreiben (dort dauert es ohnehin länger). Mit Lesezeit sind die Antworten sofort nach deren Ende frei,
 *  „Weiter“ ist nach einer Umfrage („Danke!“) und nach der letzten Aufgabe sofort frei */
const lockMs = (q) => (q.mini || ['content', 'video', 'wordcloud', 'open'].includes(q.type) ? 0 : 1000);
/** Schutz vor Durchklicken; nur Tests schalten ihn ab (MS_GUARD=off) */
const GUARD = process.env.MS_GUARD !== 'off';
/** Höchstpunkte einer Antwort in diesem Moment (pointsLeft). Ohne Zeitlimit (Zeit ausgeschaltet, oder Frage während einer Folie): volle Punkte – live wie im eigenen Tempo */
function pointsNow(s, q, deadline, total) {
  const sec = q.during ? q.taskTime : q.time, all = sec && deadline ? total || sec * 1000 : 0;
  return pointsLeft(q, maxPoints(q), deadline - Date.now(), all, !!s.world && !q.during && worldRoom(q));
}
/** YouTube-Video-ID aus Link oder ID (watch?v=, youtu.be/, shorts/, embed/, live/) */
function youTubeId(v) {
  const s = String(v == null ? '' : v).trim();
  if (/^[A-Za-z0-9_-]{11}$/.test(s)) return s;
  const m = s.match(/(?:youtu\.be\/|[?&]v=|\/embed\/|\/shorts\/|\/live\/|\/v\/)([A-Za-z0-9_-]{11})/);
  return m ? m[1] : '';
}
/** Quelle eines Video-Quiz in einheitlicher Form (wie in public/shared.js): YouTube-ID, https://vimeo.com/ID[/Schlüssel] oder die https-Adresse
 *  einer Videodatei. Nextcloud-Freigaben werden zum direkten Abruf (/s/…/download). '' = nicht brauchbar, auch Moodle-Adressen mit
 *  persönlichem Schlüssel: Den bekämen sonst alle Geräte. */
function videoSource(v) {
  if (/^quize:unter-null:(neutral|tafel|kontrast)$/.test(String(v).trim())) return String(v).trim();
  let s = String(v == null ? '' : v).trim();
  if (/^[A-Za-z0-9_-]{11}$/.test(s)) return s;
  s = ((s.match(/https?:\/\/[^\s"'<>]+/i) || [])[0] || (/^[\w-]+(\.[\w-]+)+\//.test(s) ? 'https://' + s : '')).replace(/&amp;/g, '&');
  let u;
  try { u = new URL(s); } catch { return ''; }
  const host = u.hostname.replace(/^(www|m|music)\./, '');
  if (/^(youtu\.be|youtube\.com|youtube-nocookie\.com)$/.test(host)) return youTubeId(s);
  if (s.length > 1500 || u.protocol !== 'https:' || u.username || u.password || u.pathname === '/') return '';
  if (/^(player\.)?vimeo\.com$/.test(host)) {
    const m = u.pathname.match(/\/(\d+)(?:\/([0-9a-z]+))?\/?$/i), key = m && (m[2] || u.searchParams.get('h'));
    return m ? `https://vimeo.com/${m[1]}${/^[0-9a-z]+$/i.test(key || '') ? '/' + key : ''}` : '';
  }
  if (/\/tokenpluginfile\.php|\/webservice\/pluginfile\.php/.test(u.pathname)) return '';
  if (/\/s\/[A-Za-z0-9_-]{6,}\/?$/.test(u.pathname)) u.pathname = u.pathname.replace(/\/$/, '') + '/download';
  u.hash = '';
  return u.href;
}
/** So viele Sekunden setzt das Video nach einem Stopp früher wieder ein (im Editor einstellbar, fehlt = 2) */
const rewindOf = (v) => v.rewind ?? 2;
/** Eigenes Tempo (wie in public/shared.js): Stück des Videos nach dem Stopp i (Frage oder Folie), bis zur nächsten Frage oder zum Ende (to 0 = bis Schluss) */
function videoTail(qs, i) {
  if (!qs[i] || qs[i].at == null) return null;
  let j = i;
  while (j >= 0 && qs[j].at != null) j--;
  const v = qs[j], n = qs[i + 1];
  if (!v || v.type !== 'video' || !v.video) return null;
  const to = n && n.at != null ? n.at : v.end || 0;
  return to && to - qs[i].at < 0.5 ? null : { v, from: Math.max(v.start || 0, qs[i].at - rewindOf(v)), to, n };
}
/** Video als Schritt im eigenen Tempo: ganzes Stück bis zur ersten Frage */
const videoHead = (qs, i) => ({ v: qs[i], from: qs[i].start || 0, to: qs[i + 1] && qs[i + 1].at != null ? qs[i + 1].at : qs[i].end || 0, n: qs[i + 1] });
/** Rohes Element (Datei, KI) mit fertigen Zeiten und geprüftem Video-Link, für die Prüfung der Stopps in ki.js */
function videoFields(raw) {
  const q = normalizeQuestion(raw);
  const at = parseTime(pick(q.at, q.time_stop, q.stopAt, q.timestamp, q.zeitpunkt));
  return { type: q.type, title: q.title, layout: q.layout, mini: q.mini, ...(q.type === 'video' ? { video: videoSource(pick(q.video, q.url, q.youtube, q.link, q.src)), start: parseTime(q.start) || 0, end: parseTime(q.end) || 0 } : at != null ? { at } : {}) };
}
/** next = was am Ende des Stücks kommt: 'question', 'slide' oder '' (Video zu Ende) */
const videoPart = (id, { v, from, to, n }) => ({ id, type: 'video', title: v.title, video: v.video, ...(v.aiGenerated === true ? { aiGenerated: true } : {}), start: v.start || 0, from, to, next: !n || n.at == null ? '' : n.type === 'content' ? 'slide' : 'question' });

/** Zeitangabe in Sekunden: 83, "83", "1:23", "1:02:03", "1m23s" */
function parseTime(v) {
  if (typeof v === 'number') return Number.isFinite(v) ? Math.max(0, Math.round(v * 10) / 10) : null;
  const s = String(v == null ? '' : v).trim();
  if (!s) return null;
  if (/^\d+(\.\d+)?$/.test(s)) return Math.round(parseFloat(s) * 10) / 10;
  if (/^\d+(:\d{1,2}){1,2}(\.\d+)?$/.test(s)) return s.split(':').reduce((a, p) => a * 60 + parseFloat(p), 0);
  const m = s.match(/^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?$/i);
  if (m && (m[1] || m[2] || m[3])) return (+m[1] || 0) * 3600 + (+m[2] || 0) * 60 + (+m[3] || 0);
  return null;
}
// duo = „Bild + Bild“ (zwei Bilder nebeneinander); ein zweites Bild (image2) geht auch in den anderen Layouts mit Bild
const LAYOUTS = ['auto', 'title', 'text', 'split', 'image', 'quote', 'section', 'agenda', 'duo', 'titelbild', 'sources'];
const MAP_LANDS = ['schlicht', 'dorf', 'wald', 'wueste', 'dschungel']; // Lernlandkarten der Gliederung (map-routes.js)
const THEMES = ['bordeaux', 'koralle', 'terrakotta', 'kakao', 'sonne', 'gelb', 'oliv', 'limette', 'wald', 'mint', 'petrol', 'nacht', 'himmel', 'ozean', 'marine', 'violett', 'flieder', 'beere', 'rosa', 'papier']; // wie THEME_LIST in public/shared.js
/** Folien-Designs (Hintergrund, Schrift, Kästen); fehlt = „Ohne Design“ */
/** frühere Design-Namen → heutige (das Design „Farbe“ wurde durch „Pinnwand“ ersetzt) */
const designOf = (d) => (d === 'farbe' ? 'pinnwand' : d === 'schiefer' ? 'legende' : d);
const DESIGNS = ['klar', 'nacht', 'tafel', 'magazin', 'pop', 'pinnwand', 'formen', 'heft', 'campus', 'sanft', 'legende', 'legende-holz', 'legende-ruine', 'legende-karte', 'legende-kristall', 'legende-holz-kristall', 'legende-ruine-kristall', 'legende-karte-kristall', 'legende-schlicht', 'legende-holz-schlicht', 'legende-ruine-schlicht', 'legende-karte-schlicht', 'comic', 'papier', 'filz', 'pixel', 'pixel-abenteuer', 'pixel-konsole', 'pixel-karte']; // „Legende“ mit Holz, überwucherter Ruine bzw. Schatzkarte statt Stein, „-kristall“ = mit Kristallrahmen, „-schlicht“ = mit schlichter Goldleiste, „PixelArt“ mit vier Welten (GROUNDS in shared.js)
const TYPE_ALIASES = {
  'multiple-choice': 'choice', multiplechoice: 'choice', mc: 'choice', poll: 'choice', umfrage: 'choice', single: 'choice', 'single-choice': 'choice', auswahl: 'choice', abstimmung: 'choice',
  'word-cloud': 'wordcloud', words: 'wordcloud', wortwolke: 'wordcloud', cloud: 'wordcloud',
  'open-ended': 'open', openended: 'open', freitext: 'open', offen: 'open', 'open-text': 'open', 'free-text': 'open', textantwort: 'open',
  rating: 'scale', likert: 'scale', skala: 'scale', slider: 'scale', bewertung: 'scale',
  rank: 'ranking', order: 'ranking', reihenfolge: 'ranking', sort: 'ranking', sortieren: 'ranking',
  youtube: 'video', 'video-quiz': 'video', videoquiz: 'video', clip: 'video',
  slide: 'content', folie: 'content', info: 'content', infofolie: 'content', 'text-slide': 'content', heading: 'content', inhalt: 'content',
  'quiz-question': 'quiz', test: 'quiz',
  'true-false': 'truefalse', truefalse: 'truefalse', 'wahr-falsch': 'truefalse', wahrfalsch: 'truefalse', 'richtig-falsch': 'truefalse', boolean: 'truefalse', tf: 'truefalse',
  schaetzfrage: 'estimate', 'schätzfrage': 'estimate', schaetzen: 'estimate', 'schätzen': 'estimate', schaetzung: 'estimate', 'schätzung': 'estimate',
  guess: 'estimate', estimation: 'estimate', number: 'estimate', numeric: 'estimate', zahl: 'estimate',
  lueckentext: 'gap', 'lückentext': 'gap', luecke: 'gap', 'lücke': 'gap', cloze: 'gap', 'fill-in': 'gap', fillin: 'gap', 'fill-in-the-blank': 'gap', 'fill-in-the-blanks': 'gap',
  'fill-the-gap': 'gap', 'gap-fill': 'gap', gapfill: 'gap', gaps: 'gap', blanks: 'gap', 'drag-and-drop': 'gap', dragdrop: 'gap',
  zuordnen: 'match', zuordnung: 'match', matching: 'match', pairs: 'match', paare: 'match', 'match-pairs': 'match', verbinden: 'match',
  gruppieren: 'group', gruppierung: 'group', grouping: 'group', groups: 'group', categorize: 'group', kategorien: 'group', kategorisieren: 'group', einordnen: 'group', 'group-sort': 'group', buckets: 'group',
};
const pick = (...vals) => vals.find((v) => v != null);
// Obergrenzen vor der Auswertung (weit über dem, was gespeichert wird) – übergroße Eingaben dürfen den Server nicht blockieren
const RAW_TEXT = 20000, RAW_TITLE = 4000, RAW_LIST = 50;
const rawText = (v, max) => (v == null ? v : String(v).slice(0, max));
/** Enthält der Text eine [Lücke]? */
const HAS_GAP = /\[[^[\]\n]+\]/;

/** Zuordnen/Gruppieren aus KI-Schreibweisen: Paare als Objekte oder Listen, Gruppen mit ihren Karten */
function normalizeSorting(q, t) {
  const text = (x) => rawText(x && typeof x === 'object' ? pick(x.text, x.label, x.name, x.title, '') : x == null ? '' : x, 1000);
  if (t === 'match') {
    let list = pick(q.pairs, q.matches, q.paare);
    if (list && typeof list === 'object' && !Array.isArray(list)) list = Object.entries(list);
    if (!Array.isArray(list)) list = [];
    list = list.slice(0, RAW_LIST);
    if (!list.some((p) => p && typeof p === 'object')) { q.pairs = list.map(text); return; }
    const two = list.map((p) => (Array.isArray(p) ? p : [pick(p?.left, p?.a, p?.from, p?.term, p?.question, p?.links, p?.option), pick(p?.right, p?.b, p?.to, p?.match, p?.definition, p?.answer, p?.rechts, p?.pair)]));
    q.options = two.map((p) => text(p[0]));
    q.pairs = two.map((p) => text(p[1]));
    return;
  }
  let list = pick(q.groups, q.categories, q.gruppen, q.kategorien);
  if (list && typeof list === 'object' && !Array.isArray(list)) list = Object.entries(list).map(([name, items]) => ({ name, items }));
  if (!Array.isArray(list)) list = [];
  list = list.slice(0, BASKET_MAX);
  const cards = list.map((g) => pick(g?.items, g?.cards, g?.options, g?.karten));
  q.groups = list.map(text);
  if (!cards.some(Array.isArray)) {
    // je Karte die Gruppe als Nummer oder Name
    const c = pick(q.correct, q.correctAnswers, q.solution, q.answers && q.options !== q.answers ? q.answers : null);
    q.correct = (Array.isArray(c) ? c.slice(0, RAW_LIST) : []).map((x) => { const i = q.groups.findIndex((g) => sameCard(g, x)); return i >= 0 ? i : int(x, 0, BASKET_MAX - 1, 0); });
    // Karten ohne gültige Gruppe (nur für den Hinweis an die KI, wird nicht gespeichert)
    q.lost = (Array.isArray(q.options) ? q.options : []).filter((_, i) => { const x = Array.isArray(c) ? c[i] : null; return !q.groups.some((g) => sameCard(g, x)) && !(x != null && x !== '' && Number.isInteger(Number(x)) && Number(x) >= 0 && Number(x) < q.groups.length); }).length;
    return;
  }
  q.options = []; q.correct = [];
  // reihum, damit bei mehr als 8 Karten jede Gruppe welche behält
  for (let k = 0; k < RAW_LIST; k++) cards.forEach((c, g) => { if (Array.isArray(c) && c[k] != null) { q.options.push(text(c[k])); q.correct.push(g); } });
}

/** Zuordnen/Gruppieren als Textzeilen: „Frankreich ↔ Paris“ bzw. „Nomen: Haus, Baum“ (Ersatzschreibweise aus ki.js) */
function sortingLines(text) {
  const lines = String(text || '').split('\n').map((l) => l.replace(/^\s*[-*•]\s+/, '').trim()).filter(Boolean).slice(0, RAW_LIST);
  if (lines.length < 2) return null;
  for (const cut of [/\s*(?:↔|<->|⇔)\s*/, /\s+=\s+/]) {
    const two = lines.map((l) => { const m = cut.exec(l); return m && m.index ? [l.slice(0, m.index), l.slice(m.index + m[0].length)] : null; });
    if (two.every((p) => p && p[0] && p[1])) return { type: 'match', pairs: two };
  }
  const sets = lines.map((l) => /^([^:]{1,60}):\s*(\S.*)$/.exec(l));
  return sets.every(Boolean) ? { type: 'group', groups: sets.map((m) => ({ name: m[1].trim(), items: m[2].split(/\s*[,;]\s*/).filter(Boolean) })) } : null;
}

/** Wandelt gängige Varianten (Synonyme, Objekt-Optionen, richtige Antwort als Text/Buchstabe) in das Standardformat um */
/** Didaktischer Hintergrund einer Frage, nur für die Lehrkraft (publicQuestion lässt ihn weg): Zweck, was sich daran erkennen lässt,
 *  mögliche Fehlvorstellungen. Bei Quizfragen steht misconceptions[i] zur Antwort i (richtige leer), sonst ist es eine einfache Liste */
function didactics(q, out) {
  if (['content', 'video'].includes(out.type) || out.mini) return;
  const SLIP = 160; // ein kompakter Satz
  const list = (v, n, len) => (Array.isArray(v) ? v : typeof v === 'string' ? v.split('\n') : []).slice(0, n).map((x) => (typeof x === 'string' ? str(x, len) : ''));
  const aim = str(pick(q.aim, q.purpose, q.zweck), 300), insights = list(pick(q.insights, q.erkenntnisse), 4, 160).filter(Boolean);
  if (aim) out.aim = aim;
  if (insights.length) out.insights = insights;
  const goal = str(pick(q.goal, q.kompetenz), Curriculum.GOAL); // Kompetenz: Kennung oder Text, cleanSurvey prüft sie
  if (goal) out.goal = goal;
  let wrong = pick(q.misconceptions, q.fehlvorstellungen);
  if (wrong == null) return;
  if (out.type === 'quiz' || out.type === 'choice') {
    // Wahr/Falsch: ein einzelner Text gehört zur falschen der beiden Antworten
    if (out.tf && out.type === 'quiz') { const one = list(wrong, 2, SLIP).filter(Boolean); if (one.length === 1) { wrong = ['', '']; wrong[1 - out.correct[0]] = one[0]; } }
    let by = list(wrong, 8, SLIP);
    if (out.type === 'quiz' && by.length === out.options.length - out.correct.length) { let k = 0; by = out.options.map((_, i) => (out.correct.includes(i) ? '' : by[k++])); } // ohne den leeren Eintrag der richtigen
    wrong = out.options.map((_, i) => (out.type === 'quiz' && out.correct.includes(i) ? '' : by[i] || ''));
  } else { // höchstens eine Fehlvorstellung, dazu das Zeichen, an dem sie in der Antwort zu erkennen ist (public/slip-signs.js)
    wrong = scored(out) ? list(wrong, 6, SLIP).filter(Boolean).slice(0, 1) : [];
    const sign = str(Array.isArray(q.sign) ? q.sign[0] : q.sign, 160);
    if (wrong.length && sign) out.sign = sign;
  }
  if (wrong.some(Boolean)) out.misconceptions = wrong;
}
function normalizeQuestion(raw) {
  const q = raw && typeof raw === 'object' && !Array.isArray(raw) ? { ...raw } : { title: String(raw == null ? '' : raw) };
  let t = String(q.type || q.kind || '').toLowerCase().trim().replace(/[_\s]+/g, '-');
  t = TYPE_ALIASES[t] || TYPE_ALIASES[t.replace(/-/g, '')] || t;
  q.title = rawText(pick(q.title, q.question, q.prompt, q.frage, q.heading, ''), RAW_TITLE);
  q.options = pick(q.options, q.answers, q.choices, q.antworten, q.optionen);
  if (Array.isArray(q.options)) q.options = q.options.slice(0, RAW_LIST);
  q.text = rawText(pick(q.text, q.body, q.content, q.subtitle, q.description, q.inhalt), RAW_TEXT);
  q.time = pick(q.time, q.timeLimit, q.seconds, q.timer, q.zeit);
  q.notes = pick(q.notes, q.speakerNotes, q.notizen);
  let correct = pick(q.correct, q.correctAnswer, q.correctAnswers, q.answer, q.solution, q.richtig, q.loesung);
  if (Array.isArray(correct)) correct = correct.slice(0, RAW_LIST);
  if (Array.isArray(q.options)) {
    const fromObjects = [];
    q.options = q.options.map((o, i) => {
      if (o && typeof o === 'object') {
        if (o.correct || o.isCorrect || o.richtig) fromObjects.push(i);
        return pick(o.text, o.label, o.title, o.option, o.value, '');
      }
      return o;
    });
    if (fromObjects.length && correct == null) correct = fromObjects;
  }
  // Ersatzschreibweise aus der KI-Anleitung (ki.js): KI-Apps mit gespeicherter alter Werkzeugliste dürfen "gap" nicht senden
  // und schicken "quiz" ohne Antworten mit den [Lücken] in "text"
  if (t === 'quiz' && q.tf !== true && HAS_GAP.test(q.text || '') && !(Array.isArray(q.options) && q.options.some((o) => String(o == null ? '' : o).trim()))) t = 'gap';
  // ebenso Zuordnen und Gruppieren: "quiz" mit "pairs"/"groups" oder ohne Antworten mit Zeilen „A ↔ B“ bzw. „Gruppe: a, b“
  if (t === 'quiz' && q.tf !== true && !q.mini) {
    if (Array.isArray(q.groups) && q.groups.length) t = 'group';
    else if (Array.isArray(q.pairs) && q.pairs.length) t = 'match';
  }
  const bare = !(Array.isArray(q.options) && q.options.some((o) => String(o == null ? '' : o).trim()));
  if (bare && !q.mini && q.tf !== true && ((t === 'quiz' && typeof correct !== 'boolean') || (t === 'match' && !q.pairs) || (t === 'group' && !q.groups))) {
    const got = sortingLines(q.text);
    if (got) { t = got.type; q.pairs = got.pairs; q.groups = got.groups; q.text = undefined; }
  }
  if (t === 'truefalse' || q.tf === true || ((t === 'quiz' || !t) && !Array.isArray(q.options) && typeof correct === 'boolean')) {
    // Wahr/Falsch: feste Antworten; richtig als true/false, "wahr"/"falsch", Index oder Buchstabe
    q.tf = true;
    q.options = ['Wahr', 'Falsch'];
    if (correct != null) {
      const c = Array.isArray(correct) ? correct[0] : correct;
      const s = String(c).trim().toLowerCase();
      correct = c === false || c === 1 || ['falsch', 'false', 'f', 'nein', 'no', 'b', '1'].includes(s) ? 1 : 0;
    }
    t = q.quiz === false || correct == null ? 'choice' : 'quiz';
  }
  // Quiz-Schalter ausdrücklich aus: Multiple Choice ohne Wertung
  if (t === 'quiz' && q.quiz === false) { t = 'choice'; correct = null; }
  if (t === 'gap') {
    // Lücken auch getrennt angegeben: Text mit ___ / … / {} als Platzhalter und "gaps"/"words"/"answers" in derselben Reihenfolge
    const list = pick(q.gaps, q.words, q.blanks, q.luecken, Array.isArray(correct) ? correct : null, q.options);
    // KI schreibt den Satz manchmal in den Titel: dann wird er zum Lückentext (nur wenn er Lücken hat bzw. Wörter dazu)
    const fromTitle = (q.text == null || q.text === '') && (HAS_GAP.test(q.title) || q.title.includes('__') || (Array.isArray(list) && list.length > 0));
    const txt = fromTitle ? q.title : q.text == null ? '' : q.text;
    if (!HAS_GAP.test(txt) && Array.isArray(list) && list.length) {
      const words = list.slice(0, RAW_LIST).map((w) => rawText(w == null ? '' : w, 200).replace(/[[\]]/g, '').trim()).filter(Boolean);
      let k = 0, out = txt.replace(/_{2,}|…+|\.{3,}|\{\s*\}|\(\s*\)/g, (m) => (k < words.length ? `[${words[k++]}]` : m));
      // keine Platzhalter: das jeweils erste Vorkommen des Worts im Text wird zur Lücke
      if (!k) for (const w of words) out = out.replace(new RegExp(`(^|[^\\p{L}\\p{N}])(${w.replace(/[.*+?^${}()|\\]/g, '\\$&')})(?![\\p{L}\\p{N}])`, 'iu'), '$1[$2]');
      q.text = out;
    } else q.text = txt;
    if (fromTitle) q.title = '';
    delete q.options; correct = null;
  }
  if (t === 'match' || t === 'group') { normalizeSorting(q, t); correct = null; }
  if (t === 'estimate') {
    if (correct != null) q.correct = Array.isArray(correct) ? correct[0] : correct;
    q.unit = pick(q.unit, q.einheit, '');
  } else if (correct != null && Array.isArray(q.options)) {
    q.correct = (Array.isArray(correct) ? correct : [correct]).map((c) => {
      if (typeof c === 'number') return c;
      const s = String(c).trim();
      const byText = q.options.findIndex((o) => String(o).trim().toLowerCase() === s.toLowerCase());
      if (byText >= 0) return byText; // Antworttext hat Vorrang (z. B. "7" bei Optionen 4/7/9)
      if (/^\d+$/.test(s)) return Number(s);
      if (/^[A-Ha-h]$/.test(s)) return s.toUpperCase().charCodeAt(0) - 65;
      return -1;
    }).filter((n) => Number.isInteger(n) && n >= 0 && n < q.options.length);
    // Eine markierte richtige Antwort bedeutet: Quiz (auch wenn "multiple-choice" angegeben ist) – außer quiz: false
    if (q.quiz === false) { if (!TYPES.includes(t) || t === 'quiz') t = 'choice'; delete q.correct; }
    else if (!TYPES.includes(t) || (t === 'choice' && q.correct.length)) t = 'quiz';
  }
  if (t === 'ranking' && q.quiz == null && q.correct && isOrder(q.correct, q.options?.length)) q.quiz = true; // richtige Reihenfolge angegeben
  if (!TYPES.includes(t)) t = Array.isArray(q.options) && q.options.length ? 'choice' : q.text ? 'content' : 'open';
  if (t === 'scale' && !Array.isArray(q.labels)) q.labels = [pick(q.minLabel, q.labelMin, ''), pick(q.maxLabel, q.labelMax, '')];
  if ((t === 'choice' || t === 'quiz') && q.multi == null) q.multi = pick(q.multiple, q.multipleChoice, q.mehrfach, false);
  if (q.during == null) q.during = pick(q.duringSlide, q.withSlide, q.zurFolie, false);
  q.type = t;
  return q;
}

/*
 * Schwierigkeitsstufen: Ein Quiz kann vier Stufen haben (jede mit eigenen Fragen). Gespeichert als eine Liste,
 * jede Frage mit "lvl" (0 grundlegend … 3 schwer); die Lehrkraft wählt beim Start, welche Stufe gespielt wird.
 * Von KIs kommt "level": "mittel" (auch "stufe"/"niveau", Zahl 0–3) – oder "levels": { "leicht": [...], ... }.
 */
const LEVEL_NAMES = ['Grundlegend', 'Leicht', 'Mittel', 'Schwer'];
function levelOf(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const v = pick(raw.lvl, raw.level, raw.stufe, raw.niveau);
  if (typeof v === 'number') return Number.isInteger(v) && v >= 0 && v <= 3 ? v : null;
  if (typeof v !== 'string') return null;
  const t = v.trim().toLowerCase();
  if (/^[0-3]$/.test(t)) return Number(t);
  if (/^(grund|basis|g$)/.test(t)) return 0;
  if (/^(leicht|einfach|l$)/.test(t)) return 1;
  if (/^(mittel|m$)/.test(t)) return 2;
  if (/^(schwer|anspruchsvoll|s$)/.test(t)) return 3;
  return null;
}
function cleanQuestion(raw, liveImages) {
  const q = normalizeQuestion(raw);
  const type = q.type;
  const qid = str(q.id, 24);
  const out = { id: qid && !(qid in Object.prototype) ? qid : id(4), type, title: titleStr(q.title, 400) };
  for (const k of ['pinLight', 'bgLight']) if (Number.isFinite(q[k])) out[k] = Math.max(-100, Math.min(100, Math.round(q[k]))); // Helligkeit von Akzent und Hintergrund
  if (Number.isFinite(q.bgBlur)) out.bgBlur = Math.max(0, Math.min(4, Math.round(q.bgBlur)));
  if (type === 'choice' || type === 'quiz' || type === 'ranking') {
    out.options = (Array.isArray(q.options) ? q.options : []).slice(0, 8).map((o) => str(o, 200));
    if (out.options.length < 2) out.options.push(...['', ''].slice(out.options.length));
  }
  if (type === 'ranking' && q.quiz === true) {
    out.quiz = true;
    if (isOrder(q.correct, out.options.length)) out.correct = q.correct; // laufende Sitzung: gemischt gespeichert
    out.time = int(q.time, 0, 300, fairSec(out));
  }
  if (type === 'match') {
    out.options = (Array.isArray(q.options) ? q.options : []).slice(0, PAIR_MAX).map((o) => str(o, CARD_LEN));
    while (out.options.length < 2) out.options.push('');
    out.pairs = out.options.map((_, i) => str(Array.isArray(q.pairs) ? q.pairs[i] : '', CARD_LEN));
    out.time = int(q.time, 0, 300, fairSec(out));
  }
  if (type === 'group') {
    out.groups = (Array.isArray(q.groups) ? q.groups : []).slice(0, BASKET_MAX).map((g) => str(g, GROUP_LEN));
    while (out.groups.length < 2) out.groups.push('');
    out.options = (Array.isArray(q.options) ? q.options : []).slice(0, 8).map((o) => str(o, CARD_LEN));
    while (out.options.length < 2) out.options.push('');
    out.correct = out.options.map((_, i) => int(Array.isArray(q.correct) ? q.correct[i] : 0, 0, out.groups.length - 1, 0));
    out.time = int(q.time, 0, 300, fairSec(out));
  }
  if ((type === 'choice' || type === 'quiz') && q.tf) { out.tf = true; out.options = ['Wahr', 'Falsch']; }
  if (type === 'choice') {
    out.multi = !out.tf && !!q.multi;
    // Quiz-Schalter aus: die richtige Antwort bleibt fürs Wiedereinschalten gemerkt (nur Editor, nie an Schüler)
    const kept = (Array.isArray(q.keptCorrect) ? q.keptCorrect : []).filter((n) => Number.isInteger(n) && n >= 0 && n < out.options.length);
    if (kept.length) out.keptCorrect = [...new Set(kept)];
  }
  // Ergebnis am Beamer: fehlt = automatisch, 'col' = Säulen, 'bar' = waagerechte Balken
  if ((type === 'choice' || type === 'quiz') && (q.chart === 'col' || q.chart === 'bar')) out.chart = q.chart;
  if (type === 'quiz') {
    out.correct = (Array.isArray(q.correct) ? q.correct : [q.correct]).map((n) => int(n, 0, 7, 0)).filter((n) => n < out.options.length);
    if (!out.correct.length) out.correct = [0];
    out.correct = out.tf ? [out.correct[0]] : [...new Set(out.correct)];
    if (q.multi === true && !out.tf) out.multi = true; // Mehrfachauswahl: alle richtigen ankreuzen, Punkte anteilig
    if (typeof q.mini === 'string' && Object.hasOwn(MiniGames.games, q.mini)) {
      out.mini = q.mini;
      out.difficulty = int(q.difficulty, 0, 2, 1);
      out.options = q.mini === 'sprint' ? ['Im Ziel', 'Ohne Treffer'] : MiniGames.options.slice();
      out.correct = [0];
      delete out.tf; delete out.multi;
    }
    out.time = int(q.time, 0, 300, out.mini ? MiniGames.games[out.mini].time : fairSec(out));
  }
  if (type === 'estimate') {
    // Schätzfrage: Bereich, richtige Zahl, Einheit, Nachkommastellen
    const numv = (v, d) => { const n = Number(String(v == null ? '' : v).replace(',', '.')); return Number.isFinite(n) ? n : d; };
    out.decimals = int(q.decimals, 0, 3, 0);
    const rnd = (n) => Math.round(n * 10 ** out.decimals) / 10 ** out.decimals;
    // „Automatisch“ (auch, wenn nur die Lösung angegeben ist): Bereich passt immer zur Lösung und wird bei jedem Start neu gesetzt
    const known = (v) => numv(v, null) != null && v !== '' && v != null;
    out.min = rnd(Math.max(-1e9, Math.min(1e9, numv(q.min, 0))));
    out.max = rnd(Math.max(-1e9, Math.min(1e9, numv(q.max, 100))));
    if (out.max <= out.min) out.max = rnd(out.min + 100);
    out.unit = str(q.unit, 20);
    if (q.quiz === false) {
      out.quiz = false; // ohne Wertung: nur Verteilung der Schätzungen
      if (Number.isFinite(q.keptCorrect)) out.keptCorrect = q.keptCorrect;
    } else {
      if (q.rangeAuto === true || (!known(q.min) && !known(q.max) && known(q.correct))) {
        out.rangeAuto = true;
        out.correct = rnd(Math.max(-EstRange.MAX, Math.min(EstRange.MAX, numv(q.correct, 50))));
        if (!EstRange.fits(out)) Object.assign(out, EstRange.roll(out));
      } else out.correct = rnd(Math.max(out.min, Math.min(out.max, numv(q.correct, (out.min + out.max) / 2))));
      out.time = int(q.time, 0, 300, 30);
    }
  }
  if (type === 'gap') {
    // Lückentext: Text mit [Lücken]; die Anweisung steht im Titel (fehlt = Standardtext auf dem Beamer)
    out.text = multiline(q.text, 1500);
    out.time = int(q.time, 0, 300, fairSec(out));
  }
  if (type === 'scale') {
    out.min = int(q.min, 0, 10, 1);
    out.max = int(q.max, out.min + 1, 10, 5);
    out.labels = [str((q.labels || [])[0], 60), str((q.labels || [])[1], 60)];
    // Mehrere Aussagen (Likert): jede wird per Schieberegler auf derselben Skala bewertet
    const st = pick(q.statements, q.items, q.aussagen);
    if (Array.isArray(st) && st.length) out.statements = st.slice(0, MAX_STATEMENTS).map((s) => str(s, 200));
  }
  if (type === 'wordcloud') {
    out.maxEntries = int(q.maxEntries, 1, 5, 3);
    // Mehrfach senden: nach dem Absenden gleich wieder bis zu maxEntries neue Begriffe (Einstellung des Hosts)
    if (q.repeat === true) out.repeat = true;
  }
  if (type === 'open') out.maxEntries = int(q.maxEntries, 1, 5, 1);
  if (type === 'content') {
    if (typeof q.mini==='string' && (Object.hasOwn(arcade.games,q.mini) || Object.hasOwn(OPEN_SLOTS,q.mini))) {
      out.mini=q.mini;
      out.title=OPEN_SLOTS[q.mini] || gameTitle(q.mini);
    }
    out.text = multiline(q.text, 4000);
    out.layout = LAYOUTS.includes(q.layout) ? q.layout : 'auto';
    if (out.layout === 'sources' && q.srcPart === true) out.srcPart = true; // Folgefolie, siehe pageSources
    // Anordnung bei „Text + Bild“: true = Bild zuerst (links bzw. oben), false = Text zuerst; fehlt = Standard
    if (typeof q.imageFirst === 'boolean') out.imageFirst = q.imageFirst;
    // Gliederungsfolie als Lernlandkarte: Landschaft; fehlt = Liste. Bleibt gespeichert, auch wenn das Feature-Paket gerade fehlt
    if (out.layout === 'agenda' && MAP_LANDS.includes(q.map)) out.map = q.map;
    if (out.layout === 'agenda' && q.mapHead === 'neutral') out.mapHead = 'neutral'; // Titel der Karte: fehlt = in der Farbe der Präsentation
    // Aufzählung am Beamer nacheinander einblenden: Standard an, false = alle Punkte sofort
    if (q.listAnim === false) out.listAnim = false;
    // Text ohne Liste Absatz für Absatz einblenden: Standard aus
    if (q.paraAnim === true) out.paraAnim = true;
    if (Array.isArray(q.reveal)) {
      const order = [...new Set(q.reveal.filter(k => ['title', 'text', 'image', 'image2'].includes(k)))];
      if (order.length) out.reveal = order;
    }
    // Fragen an die Lehrkraft während dieser Folie erlauben (Standard aus)
    if (q.qa === true) out.qa = true;
    // Größe von Titel und Text in Prozent der automatischen Größe (fehlt = automatisch; Text auch s, m, l, xl) und senkrechte Ausrichtung (fehlt = wie das Layout)
    for (const key of ['titleSize', 'textSize']) if (Number.isFinite(q[key]) && Math.round(q[key]) !== 100) out[key] = Math.min(200, Math.max(50, Math.round(q[key])));
    if (['s', 'm', 'l', 'xl'].includes(q.textSize)) out.textSize = q.textSize;
    if (['top', 'middle', 'bottom'].includes(q.valign)) out.valign = q.valign;
    // Fragen zur Folie erst per Knopf „Aufgabe starten“ (Host) öffnen statt gleich zu Beginn der Folie
    if (pick(q.askStart, q.startButton, q.fragenPerKnopf) === true) out.askStart = true;
  } else if (type === 'video') {
    // Video-Quiz: YouTube, Vimeo oder Videodatei (videoSource), das an den Haltepunkten der folgenden Fragen ("at") stoppt
    out.video = videoSource(pick(q.video, q.url, q.youtube, q.link, q.src));
    out.start = Math.min(86400, parseTime(q.start) || 0);
    out.end = Math.min(86400, parseTime(q.end) || 0);
    if (out.end && out.end <= out.start) out.end = 0;
    // nach einem Stopp so viele Sekunden wiederholen (fehlt = 2)
    const rw = int(pick(q.rewind, q.wiederholen), 0, 60, 2);
    if (rw !== 2) out.rewind = rw;
    if (q.aiGenerated === true) out.aiGenerated = true;
  } else {
    if (q.during) {
      out.during = true;
      // Zeit für die Aufgabe (läuft ab „Aufgabe stellen“; danach endet sie von selbst). 0 = ohne Zeit
      const tt = int(pick(q.taskTime, q.aufgabenZeit), 0, 600, 0);
      if (tt) out.taskTime = tt;
    }
    // Lesezeit vor dem Antworten: 5, 7 oder 10 Sekunden (andere Werte → nächster erlaubter)
    const rt = int(pick(q.readTime, q.readingTime, q.lesezeit), 0, 10, 0);
    if (rt > 0) out.readTime = [5, 7, 10].reduce((a, b) => (Math.abs(b - rt) < Math.abs(a - rt) ? b : a));
  }
  // Stopp im Video: Frage oder Folie an dieser Stelle (cleanSurvey prüft, ob ein Video davor steht)
  if (type !== 'video') {
    const at = parseTime(pick(q.at, q.time_stop, q.stopAt, q.timestamp, q.zeitpunkt));
    if (at != null) out.at = Math.min(86400, at);
  }
  // Abschnitt der Gliederung (ID; cleanSurvey prüft, ob es ihn gibt)
  if (typeof q.sec === 'string' && /^[a-z0-9]{1,16}$/i.test(q.sec)) out.sec = q.sec;
  const notes = multiline(q.notes, 3000);
  if (notes) out.notes = notes;
  didactics(q, out);
  // Material zum Teilen auf dieser Folie (IDs aus dem Material der Präsentation)
  if (Array.isArray(q.material)) { const ms = [...new Set(q.material.filter((x) => typeof x === 'string' && /^[a-z0-9]{6,16}$/.test(x)))].slice(0, 10); if (ms.length) out.material = ms; }
  // vorbereiteter Timer beim Präsentieren (nur Host, oben rechts, startet von Hand): 5 s bis 99:59
  const ht = int(q.hostTimer, 0, 5999, 0);
  if (ht >= 5) out.hostTimer = ht;
  const media = (x) => (typeof x === 'string' && MEDIA_RE.test(x) && (liveImages instanceof Map ? liveImages.has(x) : mediaHas(x)) ? x : '');
  if (media(q.image)) {
    out.image = q.image;
  }
  // Zweites Bild einer Folie (teilt sich die Bildfläche mit dem ersten; „Bild + Bild“ nebeneinander) mit eigenem Bildnachweis
  if (type === 'content' && media(q.image2)) {
    out.image2 = q.image2;
    const c2 = str(pick(q.credit2, q.image2Credit), 800);
    if (c2) out.credit2 = c2;
    const t2 = str(q.credit2Title, 1200);
    if (t2) out.credit2Title = t2;
  }
  // Folie mit Hintergrundbild (füllt die Bühne); Titel/Text liegen in hellen (Standard) oder dunklen Glas-Kästen darüber
  if (type === 'content' && media(q.bg)) {
    out.bg = q.bg;
    const bc = str(q.bgCredit, 800);
    if (bc) out.bgCredit = bc;
    const bt = str(q.bgCreditTitle, 1200);
    if (bt) out.bgCreditTitle = bt;
    if (q.bgStyle === 'dark') out.bgStyle = 'dark';
    const overlay = q.bgOverlay;
    if (overlay && ['white', 'black'].includes(overlay.color)) {
      out.bgOverlay = {
        enabled: overlay.enabled === true, color: overlay.color,
        opacity: int(overlay.opacity, 0, 100, 35), blur: int(overlay.blur, 0, 24, 6),
      };
    }
  }
  // Bilder in Antworten: parallel zu options (leer = kein Bild)
  if (out.options && Array.isArray(q.optionImages)) {
    const imgs = out.options.map((_, i) => media(q.optionImages[i]));
    if (imgs.some(Boolean)) out.optionImages = imgs;
    // Quelle und Lizenz je Antwortbild (parallel zu optionImages): nie auf der Folie, nur im Quellenverzeichnis
    if (Array.isArray(q.optionCredits)) {
      const by = imgs.map((img, i) => {
        const x = img && q.optionCredits[i], title = str(x?.title, 1200), credit = str(x?.credit, 800);
        return title || credit ? { ...(title ? { title } : {}), ...(credit ? { credit } : {}) } : null;
      });
      if (by.some(Boolean)) out.optionCredits = by;
    }
  }
  // Bildnachweis (z. B. Wikimedia Commons: Urheber, Lizenz) – klein am Bild. Titel und Fundort stehen nur auf der
  // Quellenfolie. Bei mehreren Bildern (Antwortbilder) jeweils mit „ / “ getrennt
  if (out.image || out.optionImages) {
    const credit = str(pick(q.credit, q.imageCredit, q.bildquelle, q.source), 3000);
    if (credit) out.credit = credit;
    const title = str(q.creditTitle, 6000);
    if (title) out.creditTitle = title;
  }
  // Höchstpunktzahl einer Quizfrage (fehlt = 10); mit Ablauf der Zeit gibt es weniger (siehe pointsLeft)
  if (scored(out)) {
    const pts = int(pick(q.points, q.maxPoints, q.punkte), 1, MAX_POINTS, DEF_POINTS);
    if (pts !== DEF_POINTS) out.points = pts;
  }
  const lvl = levelOf(raw);
  if (lvl != null) out.lvl = lvl;
  return out;
}

// ---------------------------------------------------------------- Bilder
// Bilder liegen lokal in data/media (Name = Prüfsumme → gleiche Bilder nur einmal gespeichert).
// Auch Bilder von Weblinks werden einmal heruntergeladen, damit Schülergeräte nie fremde Server kontaktieren.
const MEDIA_RE = /^[a-f0-9]{24}\.(jpg|png|webp|gif|svg)$/;
const MAX_IMG = 8 * 1024 * 1024;
const MEDIA_MIME = { jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif', svg: 'image/svg+xml' };
const httpError = (status, message) => Object.assign(new Error(message), { status });
function sniffImage(buf) {
  if (buf.length < 12) return null;
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return 'png';
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'jpg';
  if (buf.toString('latin1', 0, 4) === 'GIF8') return 'gif';
  if (buf.toString('latin1', 0, 4) === 'RIFF' && buf.toString('latin1', 8, 12) === 'WEBP') return 'webp';
  return null; // SVG nur über sanitizeSvg (siehe unten)
}
const SVG_START = /^﻿?\s*(<\?xml[^>]*>\s*)?(<!--(?:(?!-->)[\s\S])*-->\s*)*(<!DOCTYPE[^>]*>\s*)?<svg[\s>]/i;
const IMAGE_BLOCKED = 'Dieses Bild ist gesperrt und lässt sich nicht verwenden.';
/** Bild lesen: aus dem Arbeitsspeicher (lokale Organisationen) oder von der Platte */
const mediaBuf = (name) => localOrgs?.image(name) || fs.readFileSync(path.join(MEDIA, name));
const mediaHas = (name) => !!localOrgs?.image(name) || fs.existsSync(path.join(MEDIA, name));
function putMedia(name, buf) {
  if (localOrgs?.putImage(name, buf)) return;
  const file = path.join(MEDIA, name);
  if (!fs.existsSync(file)) fs.writeFileSync(file, buf);
}
/** Von cropMedia erzeugte Datei: nur ein Rasterbild mit Ausschnitt und Drehung. Sie bleibt beim erneuten Hochladen unverändert, sanitizeSvg würde das Bild entfernen */
const CROPPED = /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" xmlns:xlink="http:\/\/www\.w3\.org\/1999\/xlink" viewBox="0 0 [\d.]+ [\d.]+" width="[\d.]+" height="[\d.]+"><g(?: transform="(?:translate\([\d. ]+\) )?rotate\(\d+\)")?><image x="-?[\d.]+" y="-?[\d.]+" width="\d+" height="\d+" preserveAspectRatio="none" href="(data:image\/(?:jpeg|png|webp|gif);base64,[A-Za-z0-9+/=]+)" xlink:href="([^"]+)"\/><\/g><\/svg>$/;
function cleanSvg(buf) {
  const src = buf.toString('utf8'), m = buf.length <= MAX_IMG * 1.4 && CROPPED.exec(src);
  return m && m[1] === m[2] && sniffImage(Buffer.from(m[1].slice(m[1].indexOf(',') + 1), 'base64')) ? buf : Buffer.from(sanitizeSvg(src), 'utf8');
}
function storeImage(buf) {
  if (buf.length > MAX_IMG) throw httpError(413, 'Das Bild ist zu groß (max. 8 MB).');
  let ext = sniffImage(buf);
  if (!ext && SVG_START.test(buf.toString('utf8', 0, 2000))) { buf = cleanSvg(buf); ext = 'svg'; }
  if (!ext) throw httpError(415, 'Bitte ein Bild im Format JPG, PNG, WebP, GIF oder SVG verwenden.');
  const name = crypto.createHash('sha256').update(buf).digest('hex').slice(0, 24) + '.' + ext;
  if (blocks.imageBlocked(name)) throw httpError(403, IMAGE_BLOCKED);
  putMedia(name, buf);
  return name;
}
function storeDataUrl(d) {
  const m = /^data:image\/[a-z0-9.+-]+;base64,([A-Za-z0-9+/=\s]+)$/i.exec(String(d || ''));
  if (!m) throw httpError(400, 'Ungültige Bilddaten.');
  return storeImage(Buffer.from(m[1], 'base64'));
}
/** IPv6-Adresse → 8 Zahlen (auch mit eingebetteter IPv4-Adresse und „::“), sonst null */
function ipv6Groups(ip) {
  let s = ip;
  const v4 = /^(.*:)(\d+\.\d+\.\d+\.\d+)$/.exec(s);
  if (v4) { const [a, b, c, d] = v4[2].split('.').map(Number); s = v4[1] + ((a << 8) | b).toString(16) + ':' + ((c << 8) | d).toString(16); }
  const [head, tail] = s.split('::');
  const h = head ? head.split(':') : [], t = tail ? tail.split(':') : [];
  const g = s.includes('::') ? [...h, ...Array(8 - h.length - t.length).fill('0'), ...t] : h;
  if (g.length !== 8) return null;
  const n = g.map((x) => parseInt(x || '0', 16));
  return n.some((x) => !Number.isFinite(x)) ? null : n;
}
const v4From = (hi, lo) => [hi >> 8, hi & 255, lo >> 8, lo & 255].join('.');
/** Interne, lokale oder sonst nicht öffentliche Adresse? (Schutz vor Anfragen ins Schulnetz) */
function isPrivateIp(ip) {
  ip = String(ip || '').replace(/^\[|\]$/g, '').toLowerCase().replace(/%.*$/, '');
  if (net.isIPv4(ip)) {
    const [a, b, c] = ip.split('.').map(Number);
    return a === 0 || a === 10 || a === 127 || a >= 224 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || (a === 192 && b === 0 && c === 0) || (a === 198 && (b === 18 || b === 19));
  }
  if (!net.isIPv6(ip)) return true; // unbekanntes Format: lieber nicht
  const g = ipv6Groups(ip);
  if (!g) return true;
  if (g.slice(0, 6).every((x) => x === 0)) return isPrivateIp(v4From(g[6], g[7])); // ::, ::1, ::a.b.c.d
  if (g.slice(0, 5).every((x) => x === 0) && g[5] === 0xffff) return isPrivateIp(v4From(g[6], g[7])); // ::ffff:a.b.c.d (auch hex)
  if (g[0] === 0x64 && g[1] === 0xff9b) return isPrivateIp(v4From(g[6], g[7])); // NAT64
  if (g[0] === 0x2002) return isPrivateIp(v4From(g[1], g[2])); // 6to4
  return (g[0] & 0xfe00) === 0xfc00 || (g[0] & 0xffc0) === 0xfe80 || (g[0] & 0xffc0) === 0xfec0 || (g[0] & 0xff00) === 0xff00;
}
/** DNS-Auflösung für ausgehende Anfragen: lehnt interne Adressen ab. Wird beim Verbinden selbst benutzt,
 *  damit ein Name nicht zwischen Prüfung und Abruf auf eine interne Adresse umspringen kann (DNS-Rebinding). */
function publicLookup(hostname, opts, cb) {
  if (typeof opts === 'function') { cb = opts; opts = {}; }
  dns.lookup(hostname, { all: true }).then((addrs) => {
    if (!addrs.length) return cb(Object.assign(new Error('nicht gefunden'), { code: 'ENOTFOUND' }));
    if (addrs.some((a) => isPrivateIp(a.address))) return cb(Object.assign(new Error('interne Adresse'), { code: 'EPRIVATE' }));
    if (opts && opts.all) return cb(null, addrs);
    cb(null, addrs[0].address, addrs[0].family);
  }, cb);
}
/** GET auf eine öffentliche Adresse (nie ins interne Netz), ohne Weiterleitungen zu folgen → { status, headers, body } */
function safeGet(url, { timeout = 12000, maxBytes = MAX_IMG, headers = {} } = {}) {
  return new Promise((resolve, reject) => {
    let u;
    try { u = new URL(url); } catch { return reject(httpError(400, 'Das ist kein gültiger Link.')); }
    if (!/^https?:$/.test(u.protocol)) return reject(httpError(400, 'Nur http(s)-Links sind erlaubt.'));
    if (u.username || u.password) return reject(httpError(400, 'Dieser Link ist nicht erlaubt.'));
    const host = u.hostname.replace(/^\[|\]$/g, '');
    if (net.isIP(host) && isPrivateIp(host)) return reject(Object.assign(new Error('interne Adresse'), { code: 'EPRIVATE' }));
    let done = false;
    const finish = (fn, v) => { if (!done) { done = true; clearTimeout(timer); fn(v); } };
    const req = (u.protocol === 'https:' ? https : http).get(u, { headers, lookup: publicLookup }, (r) => {
      if (r.statusCode >= 300 && r.statusCode < 400) { r.resume(); return finish(resolve, { status: r.statusCode, headers: r.headers, body: Buffer.alloc(0) }); }
      if (Number(r.headers['content-length'] || 0) > maxBytes) { r.destroy(); return finish(reject, Object.assign(new Error('zu groß'), { code: 'TOO_BIG' })); }
      const chunks = [];
      let size = 0;
      r.on('data', (c) => { size += c.length; if (size > maxBytes) { r.destroy(); finish(reject, Object.assign(new Error('zu groß'), { code: 'TOO_BIG' })); } else chunks.push(c); });
      r.on('end', () => finish(resolve, { status: r.statusCode, headers: r.headers, body: Buffer.concat(chunks) }));
      r.on('error', (e) => finish(reject, e));
    });
    const timer = setTimeout(() => { req.destroy(); finish(reject, Object.assign(new Error('Zeit abgelaufen'), { code: 'TIMEOUT' })); }, timeout);
    req.on('error', (e) => finish(reject, e));
  });
}
async function fetchImage(url, hops = 0) {
  let r;
  try {
    // Schutz: keine Anfragen ins interne Netz (Router, Schulserver …) – geprüft bei jeder Verbindung (safeGet)
    r = await safeGet(url, { timeout: 12000, maxBytes: MAX_IMG, headers: { 'User-Agent': 'QuizE/1.0 (Schul-Umfragetool, Bildimport)', Accept: 'image/*' } });
  } catch (e) {
    if (e.status) throw e;
    if (e.code === 'EPRIVATE') throw httpError(400, 'Dieser Link ist nicht erlaubt.');
    if (e.code === 'ENOTFOUND' || e.code === 'EAI_AGAIN') throw httpError(400, 'Der Server des Links wurde nicht gefunden.');
    if (e.code === 'TOO_BIG') throw httpError(413, 'Das Bild ist zu groß (max. 8 MB).');
    if (e.code === 'TIMEOUT') throw httpError(400, 'Das Laden des Bildes hat zu lange gedauert.');
    throw httpError(400, 'Das Bild konnte nicht geladen werden.');
  }
  if (r.status >= 300 && r.status < 400 && r.headers.location) {
    if (hops >= 3) throw httpError(400, 'Zu viele Weiterleitungen.');
    return fetchImage(new URL(r.headers.location, url).href, hops + 1);
  }
  if (r.status < 200 || r.status >= 300) throw httpError(400, `Das Bild konnte nicht geladen werden (Fehler ${r.status}).`);
  return storeImage(r.body);
}
/** Breite und Höhe eines Rasterbilds aus dem Dateikopf (wie angezeigt, also mit EXIF-Drehung bei JPEG) */
function imageSize(buf) {
  const ext = sniffImage(buf);
  try {
    if (ext === 'png') return { w: buf.readUInt32BE(16), h: buf.readUInt32BE(20) };
    if (ext === 'gif') return { w: buf.readUInt16LE(6), h: buf.readUInt16LE(8) };
    if (ext === 'webp') {
      const kind = buf.toString('latin1', 12, 16);
      if (kind === 'VP8X') return { w: 1 + buf.readUIntLE(24, 3), h: 1 + buf.readUIntLE(27, 3) };
      if (kind === 'VP8L') { const b = buf.readUInt32LE(21); return { w: 1 + (b & 0x3fff), h: 1 + ((b >> 14) & 0x3fff) }; }
      if (kind === 'VP8 ') return { w: buf.readUInt16LE(26) & 0x3fff, h: buf.readUInt16LE(28) & 0x3fff };
    }
    if (ext === 'jpg') {
      let i = 2, orient = 1, size = null;
      while (i + 9 < buf.length) {
        if (buf[i] !== 0xff) { i++; continue; }
        const m = buf[i + 1], len = buf.readUInt16BE(i + 2);
        if (m === 0xe1 && buf.toString('latin1', i + 4, i + 8) === 'Exif') { // Ausrichtung (Handyfotos)
          const t = i + 10, le = buf.toString('latin1', t, t + 2) === 'II';
          const u16 = (o) => (le ? buf.readUInt16LE(o) : buf.readUInt16BE(o)), u32 = (o) => (le ? buf.readUInt32LE(o) : buf.readUInt32BE(o));
          const ifd = t + u32(t + 4), n = u16(ifd);
          for (let k = 0; k < Math.min(n, 100); k++) { const e = ifd + 2 + k * 12; if (u16(e) === 0x0112) orient = u16(e + 8); }
        }
        if (m >= 0xc0 && m <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(m)) { size = { w: buf.readUInt16BE(i + 7), h: buf.readUInt16BE(i + 5) }; break; }
        i += 2 + len;
      }
      if (size && orient >= 5 && orient <= 8) size = { w: size.h, h: size.w };
      return size;
    }
  } catch { /* defekter Kopf */ }
  return null;
}
/**
 * Bild zuschneiden und/oder drehen – ohne Bildbibliothek: Das Original wird unverändert in ein SVG eingebettet,
 * dessen Ausschnitt (viewBox) und Drehung den Zuschnitt bestimmen. crop in Prozent { x, y, w, h }, rotate 0/90/180/270.
 */
function cropMedia(name, crop, rotate) {
  if (!MEDIA_RE.test(name)) throw httpError(400, 'Unbekanntes Bild.');
  if (blocks.imageBlocked(name)) throw httpError(403, IMAGE_BLOCKED);
  const buf = mediaBuf(name);
  const ext = sniffImage(buf);
  if (!ext) throw httpError(400, 'Zuschneiden und Drehen geht nur bei Fotos (JPG, PNG, WebP, GIF), nicht bei Grafiken.');
  const dim = imageSize(buf);
  if (!dim || !dim.w || !dim.h) throw httpError(400, 'Die Bildgröße konnte nicht bestimmt werden.');
  const num = (v, d) => (Number.isFinite(Number(v)) ? Number(v) : d);
  let x = 0, y = 0, w = 100, h = 100;
  if (crop && typeof crop === 'object') {
    x = Math.min(99, Math.max(0, num(crop.x, 0))); y = Math.min(99, Math.max(0, num(crop.y, 0)));
    w = Math.min(100 - x, Math.max(1, num(crop.w, 100 - x))); h = Math.min(100 - y, Math.max(1, num(crop.h, 100 - y)));
  }
  const rot = [90, 180, 270].includes(Number(rotate)) ? Number(rotate) : 0;
  if (x === 0 && y === 0 && w === 100 && h === 100 && !rot) return name;
  const r = (v) => Math.round(v * 100) / 100;
  const cx = r(dim.w * x / 100), cy = r(dim.h * y / 100), cw = r(dim.w * w / 100), ch = r(dim.h * h / 100);
  const [ow, oh] = rot === 90 || rot === 270 ? [ch, cw] : [cw, ch];
  const tf = rot === 90 ? `translate(${ch} 0) rotate(90)` : rot === 180 ? `translate(${cw} ${ch}) rotate(180)` : rot === 270 ? `translate(0 ${cw}) rotate(270)` : '';
  const href = `data:${MEDIA_MIME[ext]};base64,${buf.toString('base64')}`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 ${ow} ${oh}" width="${ow}" height="${oh}">`
    + `<g${tf ? ` transform="${tf}"` : ''}><image x="${-cx}" y="${-cy}" width="${dim.w}" height="${dim.h}" preserveAspectRatio="none" href="${href}" xlink:href="${href}"/></g></svg>`;
  const out = Buffer.from(svg, 'utf8');
  if (out.length > MAX_IMG * 1.4) throw httpError(413, 'Das Bild ist zu groß zum Zuschneiden.');
  // selbst erzeugt (nur das eingebettete Rasterbild) → direkt speichern, nicht durch sanitizeSvg (das <image> entfernen würde)
  const out_name = crypto.createHash('sha256').update(out).digest('hex').slice(0, 24) + '.svg';
  putMedia(out_name, out);
  return out_name;
}

// ---- Bilder-Ablage für die KI: Lehrkraft lädt eigene Bilder hoch, die KI (MCP) verwendet sie in Präsentationen
const KIIMG = path.join(DATA, 'kibilder');
if (!SESSION_ONLY) fs.mkdirSync(KIIMG, { recursive: true });
const KIIMG_TTL = 14 * 864e5, KIIMG_MAX = 60;
const kiImgFile = (tid) => path.join(KIIMG, String(tid).replace(/[^\w-]/g, '') + '.json');
function kiImages(tid) {
  if (localOrgs?.on(tid)) return localOrgs.loadKi(tid);
  const list = readJson(kiImgFile(tid), []);
  return (Array.isArray(list) ? list : []).filter((x) => x && MEDIA_RE.test(x.media) && Date.now() - x.at < KIIMG_TTL && fs.existsSync(path.join(MEDIA, x.media)));
}
function saveKiImages(tid, list) { if (localOrgs?.on(tid)) localOrgs.saveKi(tid, list.slice(-KIIMG_MAX)); else writeJson(kiImgFile(tid), list.slice(-KIIMG_MAX)); }
/** Von einer Bild-KI? Übliche Dateinamen oder die Herkunftsangabe (C2PA/IPTC) in der Datei */
const aiMade = (fileName, buf) => /^(ChatGPT[ _]Image|DALL.?E|Gemini_Generated_Image)/i.test(String(fileName || '')) || !!buf && buf.includes('trainedAlgorithmicMedia');
/** Bild (schon in data/media) in die Ablage legen; gleiches Bild nur einmal. ai: von der KI erzeugt (wird am Bild gekennzeichnet) */
function addKiImage(tid, media, fileName, source, ai) {
  const list = kiImages(tid);
  let dim = null, buf = null;
  try { buf = mediaBuf(media); dim = imageSize(buf); } catch { /* egal */ }
  ai = ai === true || aiMade(fileName, buf);
  const had = list.find((x) => x.media === media);
  if (had) {
    if (ai && !had.ai) { had.ai = true; saveKiImages(tid, list); }
    return had;
  }
  const entry = { id: 'b' + crypto.randomBytes(4).toString('hex').slice(0, 6), media, name: str(fileName, 80) || 'Bild', w: dim ? dim.w : 0, h: dim ? dim.h : 0, at: Date.now(), ...(source ? { source } : {}), ...(ai ? { ai: true } : {}) };
  list.push(entry);
  saveKiImages(tid, list);
  return entry;
}
function removeKiImage(tid, id) {
  const list = kiImages(tid);
  const keep = list.filter((x) => x.id !== id);
  if (keep.length === list.length) return false;
  saveKiImages(tid, keep);
  return true;
}

function surveyItems(body) {
  if (Array.isArray(body)) return body;
  if (!body || typeof body !== 'object') return [];
  const list = pick(body.questions, body.slides, body.items, body.folien, body.fragen);
  let out = Array.isArray(list) ? list : [];
  // Stufen auch gruppiert: "levels": { "grundlegend": [...], "leicht": [...], ... } (Elemente werden mit ihrer Stufe markiert)
  if (body.levels && typeof body.levels === 'object' && !Array.isArray(body.levels)) {
    for (const [k, arr] of Object.entries(body.levels)) {
      const l = levelOf({ level: k });
      if (l == null || !Array.isArray(arr)) continue;
      const items = arr.filter((x) => x && typeof x === 'object');
      for (const x of items) x.lvl = l;
      out = out.concat(items);
    }
  }
  return out;
}
// ---------------------------------------------------------------- SVG (z. B. Skizzen, die eine KI zeichnet)
// SVG kann Skripte und Verweise auf fremde Server enthalten. Deshalb bleibt nur eine Positivliste
// harmloser Zeichen-Elemente und -Attribute übrig; ausgeliefert wird zusätzlich mit einer CSP ohne Skripte.
const SVG_TAGS = new Set(['svg', 'g', 'defs', 'title', 'desc', 'path', 'line', 'polyline', 'polygon', 'rect', 'circle', 'ellipse',
  'text', 'tspan', 'marker', 'linearGradient', 'radialGradient', 'stop', 'clipPath', 'pattern', 'symbol', 'use']);
const SVG_STYLE = new Set(['fill', 'fill-opacity', 'fill-rule', 'stroke', 'stroke-width', 'stroke-opacity', 'stroke-dasharray',
  'stroke-dashoffset', 'stroke-linecap', 'stroke-linejoin', 'stroke-miterlimit', 'opacity', 'font-size', 'font-family', 'font-weight',
  'font-style', 'text-anchor', 'dominant-baseline', 'alignment-baseline', 'baseline-shift', 'letter-spacing', 'word-spacing',
  'text-decoration', 'display', 'visibility', 'paint-order', 'stop-color', 'stop-opacity', 'vector-effect', 'color']);
const SVG_ATTRS = new Set([...SVG_STYLE, 'id', 'x', 'y', 'x1', 'y1', 'x2', 'y2', 'cx', 'cy', 'r', 'rx', 'ry', 'fx', 'fy', 'width', 'height',
  'd', 'points', 'viewBox', 'preserveAspectRatio', 'transform', 'dx', 'dy', 'rotate', 'textLength', 'lengthAdjust',
  'marker-start', 'marker-mid', 'marker-end', 'markerWidth', 'markerHeight', 'markerUnits', 'refX', 'refY', 'orient',
  'offset', 'gradientUnits', 'gradientTransform', 'spreadMethod', 'clip-path', 'clipPathUnits', 'patternUnits',
  'patternContentUnits', 'patternTransform', 'pathLength', 'style', 'href']);
const SVG_MAX = 400 * 1024;
const svgText = (s) => s.replace(/&(?!(?:amp|lt|gt|quot|apos|#\d{1,7}|#x[0-9a-f]{1,6});)/gi, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
function svgValue(v) {
  v = v.replace(/[\u0000-\u001f\u007f]/g, ' ');
  const low = v.toLowerCase().replace(/\s+/g, '');
  if (/javascript:|data:|expression\(|@import|\\/.test(low)) return null;
  // nur Verweise innerhalb der Grafik (url(#verlauf)), nie auf Dateien oder Server
  if (low.replace(/url\(['"]?#[\w.:-]+['"]?\)/g, '').includes('url(')) return null;
  return svgText(v).replace(/"/g, '&quot;');
}
function svgAttrs(raw, isRoot) {
  const out = new Map();
  const re = /([^\s=/>]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g;
  let m;
  while ((m = re.exec(raw))) {
    let name = m[1];
    const val = pick(m[2], m[3], m[4], '');
    if (name === 'xlink:href') name = 'href';
    if (!SVG_ATTRS.has(name)) continue;
    if (name === 'href' && !/^#[\w.:-]+$/.test(val.trim())) continue;
    if (name === 'style') {
      const st = val.split(';').map((d) => {
        const i = d.indexOf(':');
        if (i < 0) return null;
        const p = d.slice(0, i).trim().toLowerCase(), v = svgValue(d.slice(i + 1).trim());
        return SVG_STYLE.has(p) && v ? `${p}:${v}` : null;
      }).filter(Boolean).join(';');
      if (st) out.set('style', st);
      continue;
    }
    const v = svgValue(val);
    if (v != null) out.set(name, v);
  }
  if (isRoot) {
    // Ohne Größe zeigt der Browser die Grafik winzig an → aus viewBox übernehmen
    const vb = (out.get('viewBox') || '').split(/[\s,]+/).map(Number);
    const vbOk = vb.length === 4 && vb[2] > 0 && vb[3] > 0;
    if (!out.has('width') && !out.has('height')) {
      if (vbOk) { out.set('width', String(vb[2])); out.set('height', String(vb[3])); } else { out.set('width', '800'); out.set('height', '600'); }
    }
    if (!out.has('viewBox') && /^\d+(\.\d+)?$/.test(out.get('width') || '') && /^\d+(\.\d+)?$/.test(out.get('height') || '')) {
      out.set('viewBox', `0 0 ${out.get('width')} ${out.get('height')}`);
    }
    // weißer Hintergrund, damit schwarze Linien auch auf dunklen Designs lesbar bleiben
    out.set('style', 'background:#fff' + (out.get('style') ? ';' + out.get('style') : ''));
  }
  return [...out].map(([k, v]) => ` ${k}="${v}"`).join('');
}
/** Abschnitte von open bis close entfernen; ein Anfang ohne Ende bleibt stehen. Linear, auch bei tausenden offenen Anfängen. */
function stripBetween(s, open, close) {
  let out = '', pos = 0;
  for (let i; (i = s.indexOf(open, pos)) >= 0;) {
    const j = s.indexOf(close, i + open.length);
    if (j < 0) break;
    out += s.slice(pos, i);
    pos = j + close.length;
  }
  return out + s.slice(pos);
}
const SVG_STRAY_MAX = 300; // so viele „<“, die kein Element beginnen (hält die Rechenzeit klein)
function sanitizeSvg(src) {
  let s = String(src || '');
  if (s.length > SVG_MAX) throw httpError(413, 'Die Grafik ist zu groß (max. 400 KB).');
  s = stripBetween(stripBetween(stripBetween(s, '<?', '?>'), '<!--', '-->'), '<![CDATA[', ']]>');
  const dt = s.search(/<!DOCTYPE/i);
  if (dt >= 0) s = s.slice(0, dt) + s.slice(dt).replace(/^<!DOCTYPE[^[>]*(\[[\s\S]*?\])?\s*>/i, '');
  const out = [];
  const stack = [];
  let skip = 0, count = 0, stray = 0, m;
  // Jedes Zeichen passt nur auf genau eine Weise (Anführungszeichen immer paarweise) – so kann die Suche nicht explodieren
  const re = /<(\/?)([A-Za-z][\w:.-]*)(?=[\s/>])((?:[^"'<>]|"[^"]*"|'[^']*')*)>|([^<]+)|(<)/g;
  while ((m = re.exec(s))) {
    if (m[5] && ++stray > SVG_STRAY_MAX) throw httpError(400, 'Die Grafik (SVG) ist fehlerhaft.');
    if (m[4] != null || m[5]) { if (!skip && stack.length) out.push(m[5] ? '&lt;' : svgText(m[4])); continue; }
    const [, close, rawName, rawAttrs] = m;
    const selfClose = rawAttrs.endsWith('/');
    const attrs = selfClose ? rawAttrs.slice(0, -1) : rawAttrs;
    const name = rawName.replace(/^svg:/, '');
    if (close) {
      const top = stack.pop();
      if (!top || top.name !== name) throw httpError(400, 'Die Grafik (SVG) ist fehlerhaft.');
      if (top.skip) skip--; else out.push(`</${name}>`);
      if (!stack.length) break; // alles nach dem Wurzelelement ignorieren
      continue;
    }
    if (!stack.length && name !== 'svg') throw httpError(400, 'Die Grafik muss mit <svg> beginnen.');
    if (++count > 5000) throw httpError(413, 'Die Grafik ist zu aufwendig.');
    if (skip || !SVG_TAGS.has(name)) { if (!selfClose) { stack.push({ name, skip: true }); skip++; } continue; }
    const isRoot = !stack.length;
    out.push('<' + name + (isRoot ? ' xmlns="http://www.w3.org/2000/svg"' : '') + svgAttrs(attrs, isRoot) + (selfClose ? '/>' : '>'));
    if (!selfClose) stack.push({ name, skip: false });
    else if (isRoot) break;
  }
  if (stack.length || !out.length) throw httpError(400, 'Die Grafik (SVG) ist unvollständig.');
  return out.join('');
}
function storeSvg(src) {
  return storeImage(Buffer.from(String(src || '').trim(), 'utf8'));
}

/** Links zu Wikimedia-Commons-Dateiseiten (oder großen Originalen) → verkleinerte Bilddatei */
function imageLink(u) {
  const page = /^https?:\/\/(?:commons\.(?:m\.)?wikimedia|[a-z-]{2,12}\.(?:m\.)?wikipedia)\.org\/wiki\/(?:File|Datei|Image|Bild):([^?#]+)/i.exec(u);
  if (page) return `https://commons.wikimedia.org/wiki/Special:FilePath/${page[1]}?width=1200`;
  const up = /^https?:\/\/upload\.wikimedia\.org\/wikipedia\/commons\/[0-9a-f]\/[0-9a-f]{2}\/([^/?#]+)$/i.exec(u);
  if (up) return `https://commons.wikimedia.org/wiki/Special:FilePath/${up[1]}?width=1200`;
  return u;
}
/** KIs schreiben Commons-Dateinamen manchmal leicht falsch (eine Ziffer, ein Wort). Dann die ähnlichste
 *  vorhandene Datei suchen – nur bei großer Übereinstimmung, damit kein fremdes Motiv erscheint. */
async function commonsLookalike(link) {
  const m = /^https?:\/\/(?:commons\.(?:m\.)?wikimedia|[a-z-]{2,12}\.(?:m\.)?wikipedia)\.org\/wiki\/(?:File|Datei|Image|Bild):([^?#]+)/i.exec(link);
  if (!m) return null;
  let name;
  try { name = decodeURIComponent(m[1]); } catch { name = m[1]; }
  const words = (s) => new Set(s.toLowerCase().replace(/\.(jpe?g|png|svg|gif|webp|tiff?)$/i, '').split(/[^\p{L}\p{N}]+/u).filter((w) => w.length > 1));
  const want = words(name);
  if (want.size < 2) return null;
  const search = async (terms) => {
    const api = 'https://commons.wikimedia.org/w/api.php?action=query&list=search&srnamespace=6&srlimit=5&format=json&srsearch=' + encodeURIComponent(terms.join(' '));
    const r = await fetch(api, { headers: { 'User-Agent': 'QuizE/1.0 (Schul-Umfragetool, Bildimport)' }, signal: AbortSignal.timeout(8000) });
    return ((await r.json()).query || {}).search || [];
  };
  try {
    // erst mit allen Wörtern, dann ohne Nummern (meist ist genau eine Ziffer falsch)
    let hits = await search([...want]);
    const letters = [...want].filter((w) => !/\d/.test(w));
    if (!hits.length && letters.length >= 2 && letters.length < want.size) hits = await search(letters);
    let best = null, score = 0;
    for (const hit of hits) {
      const got = words(hit.title.replace(/^File:/, ''));
      const common = [...want].filter((w) => got.has(w)).length;
      const s = common / (want.size + got.size - common);
      if (s > score) { score = s; best = hit.title.replace(/^File:/, ''); }
    }
    return score >= 0.6 ? best : null;
  } catch { return null; }
}
/** Bilder aus Wikimedia Commons: Titel für die Quellenfolie und (falls ohne Lizenz-Link) den Bildnachweis eintragen */
async function addCredits({ q, image, image2, options }) {
  const set = async (links, key) => {
    if (!links.length || q[key + 'Title'] || !links.every((x) => x && commons.fileOf(x))) return;
    const found = await Promise.all(links.map((x) => commons.lookup(x)));
    if (!found.every(Boolean)) return;
    q[key + 'Title'] = found.map((x) => x.creditTitle).join(' / ');
    if (!/\]\(https?:/.test(q[key] || '')) q[key] = found.map((x) => x.credit).join(' / ');
  };
  const shown = [q.image ? image || null : undefined, ...(q.optionImages || []).map((x, j) => (x ? options[j] || null : undefined))].filter((x) => x !== undefined);
  await Promise.all([set(shown, 'credit'), q.image2 && image2 ? set([image2], 'credit2') : null]);
}
const IMAGE_LINK_KEYS =['imageUrl', 'imageURL', 'image_url', 'imageLink', 'bildUrl', 'bildLink', 'bild'];
const isLink = (v) => typeof v === 'string' && /^https?:\/\/\S+$/i.test(v.trim());
/** Bilder aus einer neuen/geänderten Präsentation übernehmen: data-URLs, SVG-Code und Weblinks → data/media.
 *  Liefert Hinweise zu Bildern, die nicht übernommen werden konnten. */
async function absorbMedia(body, {verifySources=false}={}) {
  const proofs = new Map();
  const warnings = [];
  const jobs = [];
  const commonsLinks = []; // je Element die Weblinks seiner Bilder → Titel, Urheber und Lizenz nachschlagen
  surveyItems(body).slice(0, 320).forEach((q, i) => {
    if (!q || typeof q !== 'object') return;
    const warn = (e) => warnings.push(`Element ${i + 1}: ${e.message}`);
    const from = { q, options: [] };
    // Für Suchtreffer die Quelle unmittelbar vor dem Laden neu prüfen. Keine vom Modell erfundenen Nachweise.
    const licensed = (value, slot, option) => {
      const url = value.trim(), ref = imageLibrary.reference(url);
      if (!ref) {
        if (verifySources && imageLibrary.safePreview(url)) {
          warn(new Error('Vorschaubild ausgelassen. Bitte den Quellenlink imageUrl aus search_images verwenden.'));
          return true;
        }
        if (verifySources) warn(new Error('Externer Direktlink ohne automatische Lizenzprüfung. Bildrechte und Nachweis bitte selbst prüfen.'));
        return false;
      }
      if (ref[0]==='commons' && !verifySources) return false;
      if (option==null) {
        const field=slot==='image2'?'credit2':'credit';
        delete q[field]; delete q[field+'Title'];
      }
      jobs.push(async () => {
        try {
          const key = JSON.stringify(ref);
          if (!proofs.has(key)) proofs.set(key, imageLibrary.verify(ref));
          const hit = await proofs.get(key);
          if (!hit || (ref[0]==='cleveland' && hit.imageUrl!==url)) {
            warn(new Error('Bild ausgelassen, keine bestätigte Freigabe ('+ref[0]+').'));
            return;
          }
          const file = await fetchImage(hit.download || imageLink(hit.imageUrl));
          if (option!=null) {
            q.optionImages[option]=file;
            if (!Array.isArray(q.optionCredits)) q.optionCredits=[];
            q.optionCredits[option]={title:hit.creditTitle,credit:hit.credit};
          } else {
            const field=slot==='image2'?'credit2':'credit';
            q[slot]=file; q[field]=hit.credit; q[field+'Title']=hit.creditTitle;
          }
        } catch(e) { warn(new Error('Bild ausgelassen, Quelle oder Datei nicht erreichbar ('+ref[0]+').')); }
      });
      return true;
    };
    if (Array.isArray(q.optionImages) && q.optionImages.some(x=>isLink(x) && imageLibrary.reference(x.trim()))) {
      // Bei gemischten Bildern bestehende Nachweise den einzelnen Karten zuordnen.
      const main=!!(q.image || q.svg || q.imageUrl || q.imageData);
      const n=q.optionImages.filter(Boolean).length + Number(main);
      for (const [k,target] of [['credit','credit'],['creditTitle','title']]) {
        const parts=String(q[k]||'').split(' / ');
        if (!q[k] || parts.length!==n) continue;
        if(!Array.isArray(q.optionCredits)) q.optionCredits=[];
        if(main) q[k]=parts.shift(); else delete q[k];
        q.optionImages.forEach((v,j)=>{
          if(v)q.optionCredits[j]={...q.optionCredits[j],[target]:parts.shift()};
        });
      }
    }
    if (q.optionImages != null && !Array.isArray(q.optionImages)) delete q.optionImages; // Unsinn statt Liste
    commonsLinks.push(from);
    if (typeof q.imageData === 'string') { try { q.image = storeDataUrl(q.imageData); } catch (e) { warn(e); } }
    if (typeof q.bgData === 'string') { try { q.bg = storeDataUrl(q.bgData); } catch (e) { warn(e); } delete q.bgData; }
    // zweites Folienbild: eingebettet (.quize-Datei), als SVG-Code oder als Weblink
    if (typeof q.image2Data === 'string') { try { q.image2 = storeDataUrl(q.image2Data); } catch (e) { warn(e); } }
    if (typeof q.svg2 === 'string' && q.svg2.trim()) { try { q.image2 = storeSvg(q.svg2); } catch (e) { warn(e); } }
    const link2 = isLink(q.image2) ? q.image2 : isLink(q.image2Url) ? q.image2Url : null;
    for (const k of ['image2Data', 'svg2', 'image2Url']) delete q[k];
    if (link2) {
      delete q.image2;
      from.image2 = link2;
      if (!licensed(link2,"image2")) jobs.push(() => fetchImage(imageLink(link2.trim())).then((name) => { q.image2 = name; }, (e) => warn(new Error(`Zweites Bild nicht geladen (${e.message}) – ${link2.slice(0, 120)}`))));
    }
    const svg = pick(q.svg, q.grafik, q.skizze);
    if (typeof svg === 'string' && svg.trim()) { try { q.image = storeSvg(svg); } catch (e) { warn(e); } }
    const link = isLink(q.image) ? q.image : IMAGE_LINK_KEYS.map((k) => q[k]).find(isLink);
    for (const k of ['imageData', 'svg', 'grafik', 'skizze', ...IMAGE_LINK_KEYS]) delete q[k];
    if (link && !(typeof q.image === 'string' && MEDIA_RE.test(q.image))) {
      delete q.image;
      from.image = link;
      if (!licensed(link,"image")) jobs.push(async () => {
        try { q.image = await fetchImage(imageLink(link.trim())); return; } catch (e) {
          const alt = await commonsLookalike(link.trim());
          if (alt) {
            try {
              q.image = await fetchImage(`https://commons.wikimedia.org/wiki/Special:FilePath/${encodeURIComponent(alt)}?width=1200`);
              from.image = 'https://commons.wikimedia.org/wiki/File:' + encodeURIComponent(alt);
              warn(new Error(`Bild unter dem genannten Namen nicht gefunden, ähnlichstes verwendet: „${alt}“ – bitte Motiv und Bildnachweis prüfen`));
              return;
            } catch { /* weiter unten melden */ }
          }
          warn(new Error(`Bild nicht geladen (${e.message}) – ${link.slice(0, 120)}`));
        }
      });
    }
    if (Array.isArray(q.optionImages)) {
      q.optionImages = q.optionImages.slice(0, 8).map((x, j) => {
        if (typeof x !== 'string') return '';
        if (SVG_START.test(x.slice(0, 2000))) { try { return storeSvg(x); } catch (e) { warn(e); return ''; } }
        if (x.startsWith('data:')) { try { return storeDataUrl(x); } catch (e) { warn(e); return ''; } } // aus .quize-Dateien
        if (isLink(x)) { from.options[j] = x; if (!licensed(x,"optionImages",j)) jobs.push(() => fetchImage(imageLink(x.trim())).then((name) => { q.optionImages[j] = name; }, (e) => warn(new Error(`Antwortbild nicht geladen (${e.message})`)))); return ''; }
        return x;
      });
    }
  });
  if (jobs.length > 40) { warnings.push(`Nur die ersten 40 Bilder aus Weblinks wurden geladen.`); jobs.length = 40; }
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(4, jobs.length) }, async () => { while (next < jobs.length) await jobs[next++](); }));
  await Promise.all(commonsLinks.map(addCredits));
  return warnings;
}

// Ältere Skalen mit sieben oder acht Aussagen beim Öffnen und Starten vollständig erhalten.
function splitScales(questions, limit) {
  const result = [];
  const slides = questions.slice(0, limit);
  let spare = limit - slides.length;
  for (const q of slides) {
    if (q?.type !== 'scale' || !Array.isArray(q.statements) || q.statements.length <= MAX_STATEMENTS) {
      result.push(q);
      continue;
    }
    for (let i = 0; i < q.statements.length; i += MAX_STATEMENTS) {
      if (i && spare-- <= 0) break;
      const partId = i && typeof q.id === 'string' ? crypto.createHash('sha256').update(q.id + ':' + i).digest('hex').slice(0, 16) : q.id;
      result.push({ ...q, id: partId, statements: q.statements.slice(i, i + MAX_STATEMENTS) });
    }
  }
  return result;
}

/** Sammlung der Fehlvorstellungen einer Präsentation als { text, source }: alle aus den Fragen und noch nicht verwendete, jede einmal. Gleiche Texte
 *  (ohne Groß/Klein und Punkt) werden vereinheitlicht, damit das Lernheft sie über mehrere Fragen zusammenzählt. Die KI gibt { id, text, source } an
 *  und nennt in den Fragen die id; ohne Beleg nimmt QuizE von ihr nichts an (ki.sourcedOnly) */
function collectMisconceptions(raw, questions) {
  const key = (t) => t.toLowerCase().replace(/\s+/g, ' ').replace(/[\s.!]+$/, ''), all = new Map(), ids = new Map();
  const add = (v, source) => {
    const t = str(v, 160), src = str(source, 400);
    if (!t) return '';
    if (!all.has(key(t))) all.set(key(t), { text: t });
    const e = all.get(key(t));
    if (src && !e.source) e.source = src;
    return e.text;
  };
  for (const x of (Array.isArray(raw) ? raw : []).slice(0, 80)) { const o = x && typeof x === 'object' ? x : { text: x }, t = add(o.text, o.source); if (t && o.id != null) ids.set(key(String(o.id)), t); }
  for (const q of questions) if (q.misconceptions) q.misconceptions = q.misconceptions.map((t) => ids.get(key(t)) || add(t));
  return [...all.values()].slice(0, 80);
}
function cleanSurvey(body, sessionCopy = false, liveImages) {
  const s = body && typeof body === 'object' && !Array.isArray(body) ? body : {};
  const raw = surveyItems(body);
  const levels = !!s.levels || raw.some((x) => levelOf(x) != null);
  // Sicherungen können zusätzlich bis zu 50 Spielpausen enthalten.
  let questions = splitScales(raw, levels ? 320 : sessionCopy === true ? 200 : 150).map(q => cleanQuestion(q, liveImages));
  const [pinDefault, bgDefault] = [s.pinDefault, s.bgDefault].map((n) => (Number.isFinite(n) ? Math.max(-100, Math.min(100, Math.round(n))) : 0));
  if (pinDefault) for (const q of questions) q.pinLight ??= pinDefault;
  if (bgDefault) for (const q of questions) q.bgLight ??= bgDefault;
  const blurDefault = Number.isFinite(s.blurDefault) ? Math.max(0, Math.min(4, Math.round(s.blurDefault))) : 0;
  if (blurDefault) for (const q of questions) q.bgBlur ??= blurDefault;
  if (levels) {
    for (const q of questions) if (q.lvl == null) q.lvl = 2; // ohne Angabe: mittel
    questions = [0, 1, 2, 3].flatMap((l) => questions.filter((q) => q.lvl === l)); // nach Stufen geordnet
  } else for (const q of questions) delete q.lvl;
  // "during" (Frage erscheint schon während der Folie) gilt nur direkt nach einer Inhaltsfolie,
  // "at" (Haltepunkt im Video, Frage oder Folie) nur direkt nach einem Video – jeweils innerhalb derselben Stufe.
  // Quellenfolien und Minispiele sind nie ein Stopp: Sie bekommen Folgefolien bzw. einen eigenen Ablauf
  let afterSlide = false, inVideo = false, lastLvl;
  for (const q of questions) {
    if (q.lvl !== lastLvl) { afterSlide = false; inVideo = false; lastLvl = q.lvl; }
    if (q.type === 'content' && q.at != null && inVideo && !q.mini && q.layout !== 'sources') afterSlide = false;
    else if (q.type === 'content') { afterSlide = !q.mini; inVideo = false; delete q.at; }
    else if (q.type === 'video') { inVideo = true; afterSlide = false; }
    else if (q.at != null && inVideo) delete q.during;
    else {
      delete q.at; inVideo = false;
      if (!(q.during && afterSlide)) { delete q.during; afterSlide = false; }
    }
  }
  // Material der Präsentation; Folien verweisen per ID darauf (Teilen-Symbol beim Präsentieren)
  const mats = cleanMaterials(s.materials, liveImages?.onDevice || localOrgs?.scopedNow());
  const mids = new Set(mats.map((m) => m.id));
  for (const q of questions) {
    if (!q.material) continue;
    q.material = q.material.filter((x) => mids.has(x));
    if (!q.material.length) delete q.material;
  }
  // Gliederung: Fragen zu einer Folie gehören immer zum Abschnitt der Folie; Gliederungsfolien bekommen ihre Themen
  const outline = cleanOutline(s.outline);
  const sids = new Set(outline.map((x) => x.id));
  let head = null;
  for (const q of questions) {
    if (!q.during && q.at == null) head = q; else if (head) { if (head.sec) q.sec = head.sec; else delete q.sec; }
    if (!sids.has(q.sec)) delete q.sec;
  }
  for (const q of questions) {
    if (q.type === 'content' && q.layout === 'agenda') q.agenda = agendaItems(outline, levels ? questions.filter((x) => x.lvl === q.lvl) : questions, levels);
  }
  const misconceptions = collectMisconceptions(s.misconceptions, questions);
  // Fach, Oberthema, Klasse, Kompetenzen; Fragen verweisen in goal auf eine davon
  const curriculum = Curriculum.clean(s.curriculum);
  Curriculum.link(curriculum, questions, s.curriculum);
  const sources = cleanSources(s.sources);
  // Laufende Sitzungen behalten ihre Folien, sonst kommen bei langen Listen Folgefolien dazu
  const place = sessionCopy === true ? fillSources : pageSources;
  if (levels) questions = [0, 1, 2, 3].flatMap((l) => { const list = questions.filter((q) => q.lvl === l); place(list, sources); return list; });
  else place(questions, sources);
  return {
    format: 'quize',
    version: 2,
    title: str(pick(s.title, s.name, s.titel), 120) || 'Neue Präsentation',
    theme: THEMES.includes(s.theme) ? s.theme : 'violett',
    ...(DESIGNS.includes(designOf(s.design)) ? { design: designOf(s.design) } : {}),
    ...(pinDefault ? { pinDefault } : {}), ...(bgDefault ? { bgDefault } : {}), ...(blurDefault ? { blurDefault } : {}),
    qa: !!s.qa, // Fragen an die Lehrkraft: standardmäßig aus
    ...(levels ? { levels: true } : {}),
    ...(mats.length ? { materials: mats } : {}),
    ...(outline.length ? { outline } : {}),
    ...(sources.length ? { sources } : {}),
    ...(misconceptions.length ? { misconceptions } : {}),
    ...(curriculum ? { curriculum } : {}),
    questions,
  };
}
/** Anzahl Fragen je Stufe (nur bei Quizzen mit Stufen) */
const levelCounts = (s) => (s.levels ? [0, 1, 2, 3].map((l) => s.questions.filter((q) => q.lvl === l).length) : null);
/** Anzahl Fragen (ohne Folien/Videos) je Stufe – für „4 Niveaus · je 15 Fragen“ in der Übersicht */
const levelQuestionCounts = (s) => [0, 1, 2, 3].map((l) => s.questions.filter((q) => q.lvl === l && q.type !== 'content' && q.type !== 'video').length);

// ---------------------------------------------------------------- Live-Sitzungen
const sessions = new Map(); // code -> session
let metrics = null; // Auslastung messen (metrics.js), wird weiter unten gesetzt
/** Rechenzeit eines Live-Updates der Sitzung messen */
const timed = (code, fn) => (metrics ? metrics.timed(code, fn) : fn());

function newCode() {
  let c;
  do { c = String(crypto.randomInt(100000, 1000000)); } while (sessions.has(c) || league.has(c) || collect.has(c)); // Tabellen-Spiele und Sammlungen teilen sich die Codes
  return c;
}

function createSession(teacher, survey, liveImages) {
  const s = blankSession(teacher.id, survey, newCode(), liveImages);
  if (teacher.ephemeral) { s.ephemeral = true; s.guest = !!teacher.guest; s.guestOrg = teacher.guestOrg || null; s.guestDevice = teacher.guestDevice || null; }
  // Bezeichnungen für die Teilnehmenden: von der Person, die startet (Gast: Organisation des Schlüssels)
  s.words = s.guestOrg ? orgs.typeOf(orgs.get(s.guestOrg)) : wordsOf(teacher.id);
  sessions.set(s.code, s);
  return s;
}
/** Sitzungs-Objekt ohne Anmeldung in der Liste (auch für die Durchläufe im Tabellen-Spiel, siehe league.js) */
function blankSession(teacherId, survey, code, liveImages) {
  return {
    code,
    teacherId,
    survey: cleanSurvey(survey, false, liveImages),
    index: -1, // -1 = Lobby
    phase: 'lobby', // lobby | mini (Auswahl/Erklärung) | open | closed | ended
    showResults: true,
    leaderboard: false,
    participants: new Map(),
    answers: new Map(), // qid -> Map(pid -> answer)
    deadline: 0,
    qStart: 0,
    timer: null,
    teacherClients: new Set(),
    studentClients: new Map(), // pid -> Set(res)
    revealed: new Set(), // Quizfragen, deren Lösung schon gezeigt wurde
    qa: [], // Fragen an die Lehrkraft (ohne Namen)
    qaShown: null,
    startedAt: 0,
    lastActivity: Date.now(),
    createdAt: Date.now(),
    remoteKey: id(12), // Fernbedienung per Link/QR (z. B. eigenes Handy ohne Anmeldung)
    mode: 'live', // live = alle gleichzeitig (Lehrkraft steuert) | self = jede/r im eigenen Tempo
    world: false, // 3D-Abenteuer: Schüler laufen mit Figuren durch Landschaften und wählen Tore
    coop: false, // Teamspiel (live): die Klasse punktet gemeinsam – Mehrheit am richtigen Tor, Median bei Schätzfragen
    coopQs: new Set(), // Fragen, die im Teamspiel geöffnet wurden (Umschalten gilt ab der nächsten Frage)
    coopRes: {}, // qid -> Team-Ergebnis nach dem Auflösen
  };
}

// ---------------------------------------------------------------- Eigenes Tempo (asynchron)
// Jede/r Teilnehmende hat eine eigene Position (p.pos = Index in survey.questions, Länge = fertig).
// Lesezeit und Quiz-Timer laufen pro Person ab dem ersten Anzeigen (p.seen[qid]).
// Videos laufen auf dem Gerät (nach Zustimmung) und halten an ihren Fragen: Erst kommt das Stück bis zur ersten Frage als eigener Schritt,
// nach jeder Frage das nächste Stück. Dabei bleibt die Position bei der Frage, p.clip bzw. run.clip merkt sich das laufende Stück.
const isSelf = (s) => s.mode === 'self';
const forwardOnly = s => s.world && s.layout === 'adventure';
const selfSteps = (s) => s.survey.questions.map((q, i) =>
  (q.type === 'video' && (!q.video || s.noVideo)) || (q.type === 'content' && q.mini) /* Platz für ein ausgelostes oder gemeinsames Spiel: läuft nur live (Tabellen-Spiel) */ || (s.miniBreaks && Object.hasOwn(s.miniBreaks, q.id)) ? -1 : i).filter(i => i >= 0);
const answerOf = (s, q, pid) => (s.answers.get(q.id) || new Map()).get(pid);
/** aktuelle Position; beim ersten Mal die erste noch nicht beantwortete Frage (z. B. nach Wechsel aus dem Live-Modus) */
function selfPos(s, p) {
  if (s.paces) return s.paces[p.team].pos;
  const steps = selfSteps(s);
  if (p.pos === s.survey.questions.length || steps.includes(p.pos)) return p.pos;
  const now = Date.now();
  let k = steps.findIndex((i) => {
    const q = s.survey.questions[i];
    if (q.type === 'content' || q.type === 'video' || answerOf(s, q, p.id)) return false;
    const t = selfTiming(s, p, q);
    return !(t.deadline && now > t.deadline + LATE_MS); // abgelaufene Quizfrage zählt als erledigt
  });
  if (k < 0) k = 0;
  // Folien direkt davor gehören dazu (Einleitung zur Frage)
  while (k > 0 && ['content', 'video'].includes(s.survey.questions[steps[k - 1]].type)) k--;
  p.pos = steps.length ? steps[k] : s.survey.questions.length;
  return p.pos;
}
/**
 * Eigenes Tempo: Nach einer aufgelösten Quizfrage (beantwortet oder Zeit abgelaufen – die Lösung war zu sehen) geht es
 * nicht mehr zurück. Liefert den kleinsten Schritt (Index in selfSteps), zu dem man noch zurück darf.
 */
function selfBackFloor(s, p) {
  const steps = selfSteps(s);
  const now = Date.now();
  let floor = 0;
  steps.forEach((i, k) => {
    const q = s.survey.questions[i];
    if (!scored(q)) return;
    const t = selfTiming(s, p, q);
    if (answerOf(s, q, p.id) || (t.deadline && now >= t.deadline + LATE_MS)) floor = k + 1;
  });
  return floor;
}
/** Antwort nach dem Absenden änderbar? (Umfragen; beim Start mit „Antworten ändern erlauben“ abschaltbar) */
const changeable = (s, q) => !s.lockAnswers && !!q && !scored(q) && ['choice', 'scale', 'ranking'].includes(q.type);
/** Eigenes Tempo geht nur vorwärts. Ausnahme: Weiter hinten liegt eine Umfrage, deren Antwort sich noch ändern lässt. Von einer Quizfrage aus nie. k = aktueller Schritt */
function selfMayBack(s, p, k) {
  if (forwardOnly(s) || s.lockAnswers || scored(s.survey.questions[selfSteps(s)[k]])) return false;
  return selfSteps(s).slice(selfBackFloor(s, p), Math.max(0, k)).some((i) => changeable(s, s.survey.questions[i]));
}
// ---- Antworten mischen (Standard an; beim Start abschaltbar): bei Quizfragen nie immer dieselbe Reihenfolge,
// damit man beim Wiederholen nicht einfach die Farben in der gemerkten Reihenfolge drückt.
const mixable = (q) => !!q && !q.mini && !q.tf /* Wahr steht immer vor Falsch */ && q.type === 'quiz' && Array.isArray(q.options) && q.options.length > 1;
function shuffled(n) {
  const a = [...Array(n).keys()];
  for (let i = n - 1; i > 0; i--) { const j = crypto.randomInt(i + 1); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}
const invert = (perm) => { const inv = []; perm.forEach((o, i) => { inv[o] = i; }); return inv; };
/** Ranking mit Punkten und Gruppieren sind in Lösungsreihenfolge gespeichert: beim Start immer mischen, für alle gleich */
function mixTasks(s) {
  EstRange.renew(s.survey.questions); // Schätzfragen mit automatischem Bereich: Lösung liegt jedes Mal woanders
  for (const q of s.survey.questions) {
    if (q.type === 'match' || q.type === 'group') {
      // ganz leere Zeilen aus dem Editor nicht mitspielen
      const keep = q.options.map((_, i) => i).filter((i) => q.options[i] || q.optionImages?.[i] || q.pairs?.[i]);
      if (keep.length >= 2 && keep.length < q.options.length) for (const k of ['options', 'optionImages', 'optionCredits', 'pairs', 'correct']) if (q[k]) q[k] = keep.map((i) => q[k][i]);
    }
    const rank = q.type === 'ranking' && scored(q);
    if (!rank && q.type !== 'group') continue;
    const right = rank ? rankRight(q) : null;
    let perm = shuffled(q.options.length);
    if (rank && perm.every((o, i) => o === right[i])) perm = [...perm.slice(1), perm[0]]; // nie schon fertig sortiert
    const inv = invert(perm);
    q.options = perm.map((i) => q.options[i]);
    for (const k of ['optionImages', 'optionCredits']) if (q[k]) q[k] = perm.map((i) => q[k][i]);
    q.correct = rank ? right.map((o) => inv[o]) : perm.map((i) => q.correct[i]);
  }
}
/** live: Reihenfolge je Quizfrage einmal für die ganze Sitzung mischen (Beamer und Handys zeigen dasselbe) */
function shuffleSurvey(s) {
  for (const q of s.survey.questions) {
    if (!mixable(q)) continue;
    const perm = shuffled(q.options.length), inv = invert(perm);
    q.options = perm.map((i) => q.options[i]);
    for (const k of ['optionImages', 'optionCredits', 'misconceptions']) if (q[k]) q[k] = perm.map((i) => q[k][i]);
    if (Array.isArray(q.correct)) q.correct = q.correct.map((c) => inv[c]).sort((a, b) => a - b);
  }
}
/** eigenes Tempo: eigene Reihenfolge je Person und Frage (bleibt für diese Person gleich; im Tabellen-Spiel je Durchlauf neu) */
function permOf(s, p, q) {
  if (s.paces) return null; // dieselbe Torbelegung für das ganze Team
  if (!p || !isSelf(s) || s.shuffle === false || !mixable(q)) return null;
  if (!p.perm) p.perm = {};
  let perm = p.perm[q.id];
  if (!Array.isArray(perm) || perm.length !== q.options.length) perm = p.perm[q.id] = shuffled(q.options.length);
  return perm;
}
/** Zustand fürs Handy in die eigene Reihenfolge übersetzen (Optionen, eigene Antwort, Lösung) */
function permState(s, p, q, st) {
  const perm = permOf(s, p, q);
  if (!perm || !st.question) return st;
  const inv = invert(perm);
  st.question = { ...st.question, options: perm.map((i) => q.options[i]), ...(q.optionImages && st.question.optionImages ? { optionImages: perm.map((i) => q.optionImages[i]) } : {}) };
  if (Array.isArray(st.myAnswer)) st.myAnswer = st.myAnswer.map((i) => inv[i]);
  if (st.reveal && Array.isArray(st.reveal.correct)) st.reveal = { ...st.reveal, correct: st.reveal.correct.map((i) => inv[i]).sort((a, b) => a - b) };
  return st;
}
/** Übliche Antwortzeit in s (wie in shared.js; Vorgabe im Editor und für Importe): Grundzeit + Zeit je Karte, Lücke bzw. Antwort */
function fairSec(q) {
  const n = (q.options || []).length, len = String(q.text || '').length;
  const s = q.type === 'match' ? 20 + 8 * n : q.type === 'group' ? 20 + 6 * n : q.type === 'gap' ? 20 + 8 * gapParse(q.text).words.length + len / 20
    : q.type === 'ranking' ? 20 + 6 * n : q.type === 'quiz' && q.multi ? 20 + 4 * n : q.type === 'estimate' ? 30 : 20;
  return [20, 30, 45, 60, 90].find((x) => s <= x) || 120;
}
/** 3D: so lange ist eine Frage mit Zeitlimit mindestens offen – umsehen, Schilder lesen, je Karte hin- und herlaufen.
 *  Reine Laufzeit mit perfekter Steuerung (test/world-parts-browser.js): 8 Karten gruppieren 26 s, 6 Paare 19 s → gut das Vierfache */
function worldMinSec(q) {
  const n = (q.options || []).length, len = String(q.text || '').length;
  const s = q.type === 'match' ? 20 + 12 * n : q.type === 'group' ? 20 + 11 * n : q.type === 'gap' ? 25 + 12 * (q.words || gapParse(q.text).words).length + len / 20
    : q.type === 'ranking' ? 25 + 8 * n : q.type === 'quiz' && q.multi ? 25 + 7 * n : 0;
  return Math.max(45, Math.ceil(s / 5) * 5);
}
/** Zeitlimit der Frage in s (0 = keins). extra = Lesezeit, die in 3D zur Antwortzeit zählt; Fragen ohne eigenen Raum behalten ihre Zeit */
function limitSec(s, q, extra = 0) {
  if (!scored(q) || !q.time || q.during) return 0;
  const sec = q.time + extra;
  return s.world && worldRoom(q) ? Math.max(worldMinSec(q), sec) : sec;
}
/** Eigenes Tempo und Team-Pace: Vorlauf vor der Uhr in ms. Bei Minispielen steht so lange die Anleitung auf dem Gerät, sonst die Lesezeit */
const selfLead = (q) => (q.mini ? MiniGames.INTRO : q.readTime || 0) * 1000;
function selfTiming(s, p, q) {
  const seen = s.paces ? s.paces[p.team].since : p.seen && p.seen[q.id];
  if (!seen || q.type === 'content') return { startsAt: 0, deadline: 0, total: 0, openAt: 0 };
  const lead = selfLead(q), startsAt = seen + lead;
  const total = limitSec(s, q) * 1000;
  return { startsAt: lead ? startsAt : 0, deadline: total ? startsAt + total : 0, total, openAt: GUARD && !q.mini ? startsAt + (lead ? 0 : lockMs(q)) : 0 };
}
/** Frage wird zum ersten Mal angezeigt → Lesezeit/Timer starten; bei Zeitablauf Handy aktualisieren */
function selfTouch(s, p, q) {
  if (s.paces) return;
  if (!q || q.type === 'content') return;
  if (!p.seen) p.seen = {};
  if (p.seen[q.id]) return;
  p.seen[q.id] = Date.now();
  const t = selfTiming(s, p, q);
  if (!t.deadline) return;
  if (!s.selfTimers) s.selfTimers = new Map();
  const k = p.id + ':' + q.id;
  clearTimeout(s.selfTimers.get(k));
  s.selfTimers.set(k, setTimeout(() => { s.selfTimers.delete(k); if (isSelf(s)) { pushStudent(s, p.id); pushTeacher(s); if (s.classScoring) pushFinished(s); } }, t.deadline - Date.now() + LATE_MS + 50));
}
/** Eigenes Tempo: Gerade erst geantwortet? Dann geht es noch nicht weiter */
const onHold = (p, q) => !!(q && p.hold && p.hold.qid === q.id && Date.now() < p.hold.to - 200);
function clearSelfTimers(s) {
  if (!s.selfTimers) return;
  for (const t of s.selfTimers.values()) clearTimeout(t);
  s.selfTimers.clear();
}
function selfProgress(s) {
  const steps = selfSteps(s);
  const len = s.survey.questions.length;
  let done = 0;
  const at = {};
  for (const p of s.participants.values()) {
    const pos = selfPos(s, p);
    if (pos >= len) done++;
    else at[pos] = (at[pos] || 0) + 1;
  }
  return { steps: steps.length, done, at };
}
/** Schrittnummer (1-basiert) einer Position; fertig = Anzahl Schritte */
function selfStep(s, pos) {
  const steps = selfSteps(s);
  return pos >= s.survey.questions.length ? steps.length : steps.indexOf(pos) + 1;
}

const currentQ = (s) => (s.index >= 0 ? s.survey.questions[s.index] : null);
/** Fragen an die Lehrkraft: möglich, bis die Sitzung endet – außer beim Start ausgeschaltet („Fragen zulassen“) */
const qaAnywhere = (s) => !s.qaOff;
const qaOpenAt = (s) => !s.qaOff && s.phase !== 'ended';
/** Fragen für einzelne Personen gesperrt (Fragen-Menü des Hosts): Sie bleiben in der Sitzung, die Sperre gilt auch nach erneutem Beitreten mit dem Gerät */
const qaMuteOf = (s, p) => (s.qaMuted || []).find((m) => m.key === pupilKey(p)) || null;
const qaForPupil = (s, p) => (!qaOpenAt(s) ? { qa: false } : p && qaMuteOf(s, p) ? { qa: false, qaMuted: true } : { qa: true });
/** Fragen gesperrter Personen sind beim Host ausgeblendet; nach „Erlauben“ sind sie wieder da.
 *  Ohne Namen (qaAnon) gibt es zwei getrennte Sperren: über eine Frage (byQ, blendet aus, bleibt in der Fragenliste) und über die
 *  Teilnehmerliste (byP, blendet nichts aus) – sonst wäre zu sehen, wer welche Frage geschickt hat */
const qaHidden = (s, x) => (s.qaMuted || []).some((m) => m.pid === x.pid && (!s.qaAnon || m.byQ));
const qaOffAt = (s, p) => ((s.qaMuted || []).some((m) => m.byP && (m.key === pupilKey(p) || m.pid === p.id)) ? { qaOff: true } : {});
function muteQa(s, p, by) {
  let m = qaMuteOf(s, p);
  if (!m) (s.qaMuted ||= []).push(m = { id: id(4), key: pupilKey(p) });
  Object.assign(m, { pid: p.id, name: p.name, [by]: true });
  if (s.qaShown && s.qa.some((x) => x.id === s.qaShown && qaHidden(s, x))) s.qaShown = null;
}
function allowQa(s, m, by) {
  if (m) delete m[by];
  s.qaMuted = (s.qaMuted || []).filter((x) => x.byP || x.byQ);
}
/** aktuelle Frage/Folie eines Teilnehmenden (eigenes Tempo: seine Position, live: die der Lehrkraft) */
const qOfPupil = (s, p) => (isSelf(s) ? s.survey.questions[selfPos(s, p)] || null : currentQ(s));
/** Teilnehmende/n entfernen; mit Sperre kommt das Gerät nicht wieder in die Sitzung */
function kickPupil(s, pid, ban = false) {
  const p = s.participants.get(pid);
  if (ban && p) {
    if (!s.banned) s.banned = [];
    s.banned.push(p.dev || 'pid:' + p.id);
    if (s.banned.length > 500) s.banned.shift();
    s.qa = s.qa.filter((x) => x.pid !== pid);
    if (s.qaShown && !s.qa.some((x) => x.id === s.qaShown)) s.qaShown = null;
  }
  s.participants.delete(pid);
  if (s.miniPoll?.votes) delete s.miniPoll.votes[pid];
  for (const ans of s.answers.values()) ans.delete(pid);
  const set = s.studentClients.get(pid);
  if (set) for (const r of set) { sseSend(r, { role: 'student', kicked: true, ...(ban ? { banned: true } : {}) }); r.end(); }
  s.studentClients.delete(pid);
  if (s.paces && p) updatePace(s, p.team);
  autoClose(s);
}
/** Neutrale Anzeigenamen für die laufende Sitzung */
const NEUTRAL_NAMES = ['Komet', 'Kiesel', 'Ahorn', 'Pixel', 'Welle', 'Funke', 'Meteor', 'Atlas', 'Orbit', 'Quarz', 'Echo', 'Nova', 'Birke', 'Fjord',
  'Krater', 'Magnet', 'Opal', 'Prisma', 'Radar', 'Saturn', 'Tundra', 'Lotse', 'Polar', 'Delta', 'Bambus', 'Zirkon', 'Nebel', 'Kompass', 'Anker', 'Lava',
  'Aurora', 'Kosmos', 'Venus', 'Jupiter', 'Neptun', 'Pluto', 'Merkur', 'Mars', 'Mond', 'Galaxie',
  'Sternbild', 'Sternschnuppe', 'Milchstraße', 'Sonnenwind', 'Polarlicht', 'Nordstern', 'Orion', 'Sirius', 'Vega', 'Andromeda',
  'Rubin', 'Saphir', 'Smaragd', 'Topas', 'Jade', 'Bernstein', 'Amethyst', 'Türkis', 'Achat', 'Onyx',
  'Granit', 'Marmor', 'Basalt', 'Gold', 'Silber', 'Kupfer', 'Kristall', 'Diamant', 'Perle', 'Koralle',
  'Düne', 'Oase', 'Atoll', 'Lagune', 'Insel', 'Küste', 'Riff', 'Muschel', 'Seestern', 'Strand',
  'Brise', 'Passat', 'Nordwind', 'Südwind', 'Regenbogen', 'Wolke', 'Blitz', 'Schneeflocke', 'Sonnenschein', 'Morgentau',
  'Gipfel', 'Alm', 'Tal', 'Hügel', 'Vulkan', 'Gletscher', 'Schlucht', 'Wasserfall', 'Quelle', 'Bach',
  'Fluss', 'See', 'Teich', 'Wiese', 'Wald', 'Lichtung', 'Moos', 'Farn', 'Schilf', 'Klee',
  'Eiche', 'Buche', 'Esche', 'Tanne', 'Fichte', 'Zeder', 'Pappel', 'Lärche', 'Weide', 'Kastanie',
  'Lavendel', 'Jasmin', 'Krokus', 'Tulpe', 'Lotus', 'Orchidee', 'Mohn', 'Hibiskus', 'Sonnenblume', 'Magnolie',
  'Segel', 'Kajak', 'Kanu', 'Katamaran', 'Horizont', 'Leuchtturm', 'Hafen', 'Fernglas', 'Teleskop', 'Sonnenuhr',
  'Melodie', 'Rhythmus', 'Piano', 'Harfe', 'Cello', 'Gitarre', 'Ukulele', 'Marimba', 'Klang', 'Akkord',
  'Mosaik', 'Pastell', 'Aquarell', 'Origami', 'Indigo', 'Azur', 'Kobalt', 'Spirale', 'Symmetrie', 'Panorama'];
const pupilKey = (p) => p.dev || 'pid:' + p.id;
/** Freier Name in der Sitzung; waiting: auch Namen im Warteraum gelten als vergeben */
function freeName(s, base, waiting = true) {
  const taken = new Set([...[...s.participants.values()].map((p) => p.name), ...(waiting ? gate.names(s) : [])].map((n) => n.toLowerCase()));
  let name = base, n = 2;
  while (taken.has(name.toLowerCase())) name = `${base.slice(0, 17)} ${n++}`;
  return name;
}
function neutralName(names) {
  const taken = new Set(names.map((name) => name.toLowerCase()));
  const free = NEUTRAL_NAMES.filter((n) => !taken.has(n.toLowerCase()));
  if (free.length) return free[Math.floor(Math.random() * free.length)];
  const pick = NEUTRAL_NAMES[Math.floor(Math.random() * NEUTRAL_NAMES.length)];
  let n = 2;
  while (taken.has(pick.toLowerCase() + ' ' + n)) n++;
  return pick + ' ' + n;
}
function playerName(players, p, body) {
  const list = [...players.values()];
  if (body.action === 'neutralName') return { name: neutralName(list.map((x) => x.name)) };
  const name = typeof body.name === 'string' && str(body.name, 21);
  if (!name || name.length > 20) return { status: 400, error: 'Bitte einen Namen mit 1 bis 20 Zeichen eingeben.' };
  if (list.some((x) => x !== p && x.name.toLowerCase() === name.toLowerCase())) return { status: 409, error: 'Dieser Name ist schon vergeben.' };
  return { name };
}
function setParticipantName(s, p, name) {
  p.name = name;
  for (const q of s.qa) if (q.pid === p.id && Object.hasOwn(q, 'name')) q.name = name;
  for (const m of s.qaMuted || []) if (m.pid === p.id) m.name = name;
  if (!s.fixedNames) s.fixedNames = {};
  s.fixedNames[pupilKey(p)] = name;
  const keys = Object.keys(s.fixedNames);
  if (keys.length > 500) delete s.fixedNames[keys[0]];
  pushAll(s);
  if (s.world) pushWorld(s);
}
/** Werkzeuge ▸ Abfrage hinzufügen: diese Arten lassen sich spontan zur aktuellen Folie stellen */
const ADD_TASK_TYPES = ['wordcloud', 'choice', 'open', 'scale'];
/** Ergebnisfolie einer Frage zur Folie, noch nicht aufgelöst (Beamer: „Auflösen“, Handys: noch keine Lösung) */
const heldQ = (s, q) => !!(q && q.during && s.phase === 'closed' && !s.revealed.has(q.id));
/** Fragen, die direkt nach Folie idx stehen und schon während der Folie beantwortet werden */
function duringOf(s, idx) {
  const list = [];
  for (let i = idx + 1; i < s.survey.questions.length && s.survey.questions[i].during; i++) list.push(s.survey.questions[i]);
  return list;
}
/**
 * Fragen zur Folie beim aktuellen Besuch der Folie: Der Host stellt sie einzeln per „Frage stellen“.
 * open = gerade offen (auf den Handys), shown = schon gestellt (kleines Fenster am Beamer, in dieser Reihenfolge),
 * seen = Ergebnis wurde schon groß gezeigt, big = gerade groß gezeigte Frage (oder null).
 */
function slideTasks(s) {
  if (!s.tk || !Array.isArray(s.tk.open)) s.tk = { open: [], shown: [], seen: [], big: null };
  if (!s.tk.dl || typeof s.tk.dl !== 'object') s.tk.dl = {}; // Aufgaben mit Zeit: id → [Ende, Gesamtdauer in ms]
  return s.tk;
}
const freshTasks = (s) => { stopTaskTimers(s); s.tk = { open: [], shown: [], seen: [], big: null, dl: {} }; return s.tk; };
function stopTaskTimers(s, ids) {
  if (!s.tkT) return;
  for (const [k, t] of s.tkT) if (!ids || ids.includes(k)) { clearTimeout(t); s.tkT.delete(k); }
}
/** Aufgabe mit Zeit: nach Ablauf (plus Kulanz) endet sie von selbst – wie eine Quizfrage mit Zeit */
function armTask(s, k) {
  const tk = slideTasks(s), d = tk.dl[k];
  stopTaskTimers(s, [k]);
  if (!d) return;
  if (!s.tkT) s.tkT = new Map();
  const slide = s.index;
  s.tkT.set(k, setTimeout(() => {
    s.tkT.delete(k);
    if (s.index !== slide || !slideTasks(s).open.includes(k)) return;
    closeTasks(s, [k]); pushAll(s);
  }, Math.max(0, d[0] - Date.now()) + LATE_MS));
}
/** Ende und Dauer der Zeit einer offenen Aufgabe (0, wenn ohne Zeit) */
const taskClock = (s, k) => { const d = s.tk && s.tk.dl && s.tk.open.includes(k) ? s.tk.dl[k] : null; return d ? { deadline: d[0], total: d[1] } : { deadline: 0, total: 0 }; };
/** Fragen zur Folie stellen (ids = welche; leer = alle der Folie) */
function askTasks(s, ids) {
  const tk = slideTasks(s);
  for (const x of duringOf(s, s.index)) {
    if (ids && !ids.includes(x.id)) continue;
    if (!tk.open.includes(x.id)) {
      tk.open.push(x.id);
      if (x.taskTime) { tk.dl[x.id] = [Date.now() + x.taskTime * 1000, x.taskTime * 1000]; armTask(s, x.id); } // Zeit läuft ab jetzt
    }
    if (!tk.shown.includes(x.id)) tk.shown.push(x.id);
    tk.seen = tk.seen.filter((k) => k !== x.id); // neu gestellt: das Ergebnis ändert sich wieder
    if (scored(x)) s.revealed.delete(x.id); // Quiz: Lösung wieder verdecken
  }
  s.phase = tk.open.length ? 'open' : 'closed';
  s.showResults = true;
}
/** Fragen zur Folie beenden (ids leer = alle offenen): Quiz wird aufgelöst, das Ergebnis steht fest */
function closeTasks(s, ids) {
  const tk = slideTasks(s);
  for (const k of [...tk.open]) {
    if (ids && !ids.includes(k)) continue;
    tk.open = tk.open.filter((x) => x !== k);
    delete tk.dl[k]; stopTaskTimers(s, [k]);
    const q = s.survey.questions.find((x) => x.id === k);
    if (q && scored(q)) { coopScore(s, q); s.revealed.add(q.id); }
    if (tk.big === k && !tk.seen.includes(k)) tk.seen.push(k); // groß zu sehen, als das Ergebnis kam
  }
  if (!tk.open.length) { s.phase = 'closed'; clearTimeout(s.timer); s.timer = null; s.deadline = 0; }
}
/** Welche Fragen dürfen gerade beantwortet werden? */
function openQuestions(s) {
  const q = currentQ(s);
  if (!q || s.phase !== 'open') return [];
  if (q.type === 'content') { const tk = slideTasks(s); return duringOf(s, s.index).filter((x) => tk.open.includes(x.id)); }
  return [q];
}

/** Wortwolke mit „Mehrfach senden“: höchstens so viele Begriffe je Person insgesamt */
const WC_REPEAT_MAX = 60;
function normWord(w) {
  return w.toLowerCase().replace(/\s+/g, ' ').trim();
}

function results(s, q, archive = false) {
  if (!q) return null;
  const ans = s.answers.get(q.id) || new Map();
  const r = { answered: ans.size };
  if (q.mini === 'sprint') {
    r.race = MiniGames.ranking(s.participants.values(), ans, s.teams);
    if (archive) r.race.players.forEach(p => { p.name = 'Platz ' + p.rank; });
  }
  if (q.type === 'choice' || q.type === 'quiz') {
    r.counts = q.options.map(() => 0);
    for (const a of ans.values()) for (const i of a.value) if (r.counts[i] != null) r.counts[i]++;
    // Quiz: wie viele haben genau die richtige(n) Antwort(en) gewählt (für Übersicht/Export)
    if (q.type === 'quiz' && Array.isArray(q.correct) && q.correct.length) {
      const ok = new Set(q.correct);
      r.right = [...ans.values()].filter((a) => a.value.length === ok.size && a.value.every((i) => ok.has(i))).length;
    }
  } else if (q.type === 'scale' && q.statements) {
    // je Aussage: Verteilung über die Skala und Durchschnitt
    r.rows = q.statements.map((_, k) => {
      const counts = [];
      for (let v = q.min; v <= q.max; v++) counts.push(0);
      let sum = 0, n = 0;
      for (const a of ans.values()) {
        const v = Array.isArray(a.value) ? a.value[k] : null;
        if (!Number.isInteger(v) || v < q.min || v > q.max) continue;
        counts[v - q.min]++; sum += v; n++;
      }
      return { counts, avg: n ? sum / n : null, n };
    });
  } else if (q.type === 'scale') {
    r.counts = [];
    for (let v = q.min; v <= q.max; v++) r.counts.push(0);
    let sum = 0, n = 0;
    for (const a of ans.values()) { if (!Number.isInteger(a.value)) continue; r.counts[a.value - q.min]++; sum += a.value; n++; }
    r.avg = n ? sum / n : null;
  } else if (q.type === 'estimate') {
    // 20 Fächer über den Bereich, Mittelwert, Median
    const vals = [...ans.values()].map((a) => a.value).filter((v) => typeof v === 'number').sort((a, b) => a - b);
    const B = 20, span = q.max - q.min || 1;
    r.bins = Array.from({ length: B }, () => 0);
    for (const v of vals) r.bins[Math.min(B - 1, Math.max(0, Math.floor(((v - q.min) / span) * B)))]++;
    r.avg = vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : null;
    r.median = vals.length ? (vals.length % 2 ? vals[(vals.length - 1) / 2] : (vals[vals.length / 2 - 1] + vals[vals.length / 2]) / 2) : null;
    r.min = vals.length ? vals[0] : null;
    r.max = vals.length ? vals[vals.length - 1] : null;
  } else if (q.type === 'gap') {
    // je Lücke: wie viele das richtige Wort hineingezogen haben; dazu alles richtig
    const words = solution(q);
    r.gaps = words.map(() => 0);
    r.right = 0;
    for (const a of ans.values()) {
      if (!Array.isArray(a.value)) continue;
      words.forEach((w, g) => { if (a.value[g] === w) r.gaps[g]++; });
      if (a.correct) r.right++;
    }
  } else if (q.type === 'ranking') {
    // Borda-Punkte: Platz 1 bekommt n Punkte, letzter Platz 1 Punkt
    const n = q.options.length;
    r.points = q.options.map(() => 0);
    for (const a of ans.values()) a.value.forEach((opt, pos) => { r.points[opt] += n - pos; });
    if (scored(q)) {
      // Quiz: je Option, wie viele sie auf den richtigen Platz gesetzt haben
      const right = solution(q);
      r.hits = q.options.map((_, o) => [...ans.values()].filter((a) => a.value[right.indexOf(o)] === o).length);
      r.right = [...ans.values()].filter((a) => a.correct).length;
    }
  } else if (q.type === 'match' || q.type === 'group') {
    // je Paar bzw. Karte, wie viele sie richtig zugeordnet haben
    const right = solution(q), order = q.type === 'match' ? matchOrder(q) : null;
    const ok = (g, i) => g === right[i] || (!!order && sameCard(q.pairs[order[g]], q.pairs[i]));
    r.hits = q.options.map((_, i) => [...ans.values()].filter((a) => ok(a.value[i], i)).length);
    r.right = [...ans.values()].filter((a) => a.correct).length;
  } else if (q.type === 'wordcloud') {
    r.words = cloudWords(ans.values(), 80);
  } else if (q.type === 'open') {
    const list = [];
    for (const a of ans.values()) for (const t of a.value) list.push({ t: t.text, at: t.at, k: t.k });
    r.entries = list.sort((a, b) => b.at - a.at).slice(0, 200);
  }
  return r;
}

// Reihenfolge: Punkte, bei Gleichstand wer früher fertig war (eigenes Tempo), dann wer früher beigetreten ist
const byScore = (a, b) => b.score - a.score || (a.doneAt || Infinity) - (b.doneAt || Infinity) || a.joinedAt - b.joinedAt;
const ranked = (s) => [...s.participants.values()].sort(byScore);
/** Platz nach Punkten: gleiche Punkte = gleicher Platz, danach geht es mit der Anzahl davor weiter (10, 10, 8 → 1, 1, 3).
 *  Die Reihenfolge innerhalb eines Gleichstands (byScore) bestimmt nur, wer zuerst gelistet wird. */
function placeOf(s, score) {
  let n = 1;
  for (const p of s.participants.values()) if (p.score > score) n++;
  return n;
}
/** Plätze für eine nach Punkten absteigend sortierte Liste (oder deren Anfang) */
function withPlaces(list) {
  let rank = 0, last = null;
  return list.map((p, i) => { if (p.score !== last) { rank = i + 1; last = p.score; } return { ...p, rank }; });
}
function leaderboard(s, n = 10) {
  // Figur mitschicken (2D: Bild in der Bestenliste, 3D: Siegerehrung auf dem Podest)
  return withPlaces(ranked(s).slice(0, n).map((p) => ({ id: p.id, name: p.name, score: p.score, ...(p.avatar ? { avatar: p.avatar } : {}), ...(s.teams && p.team != null ? { team: p.team } : {}) })));
}
/** Rangliste für den Beamer; während sie gezeigt wird mit dem Stand der zuletzt gezeigten Rangliste (prev, prevRank),
 *  damit die Plätze animiert vom alten zum neuen Stand wechseln */
function boardTop(s, n = 10) {
  const top = leaderboard(s, n);
  if (!s.leaderboard || isSelf(s)) return top;
  const base = s.boardBase || {};
  const all = [...s.participants.values()].map((p) => ({ id: p.id, prev: base[p.id] || 0, joinedAt: p.joinedAt }))
    .sort((a, b) => b.prev - a.prev || a.joinedAt - b.joinedAt);
  const before = new Map(); // id → bisheriger Platz und Stelle in der Liste
  let r = 0, last = null;
  all.forEach((x, i) => { if (x.prev !== last) { r = i + 1; last = x.prev; } before.set(x.id, { prevRank: r, prevPos: i }); });
  return top.map((x) => ({ ...x, prev: base[x.id] || 0, ...before.get(x.id) }));
}
/** Rangliste wurde gezeigt → ab jetzt ist das der Ausgangsstand für die nächste */
function boardSeen(s, gains = {}) {
  delete s.arcadeShown;
  s.boardNo = (s.boardNo || 0) + 1;
  s.boardBase = Object.fromEntries([...s.participants.values()].map((p) => [p.id, p.score - (gains[p.id] || 0)]));
  if (s.coop) s.boardClass = teamStats(s).score;
}
/** Teamwertung bzw. Klassenstand mit dem Stand der zuletzt gezeigten Tabelle (prev) – nur solange sie gezeigt wird */
function boardTeams(s) {
  const now = teamBoard(s);
  if (!now || !s.leaderboard || isSelf(s)) return now;
  const before = teamBoard(s, (p) => (s.boardBase || {})[p.id] || 0);
  return now.map((t) => { const k = before.findIndex((x) => x.i === t.i); return { ...t, prev: before[k].avg, prevPos: k }; });
}
function boardClass(s) {
  const t = teamStats(s);
  return s.leaderboard && !isSelf(s) && s.phase !== 'ended' ? { ...t, prev: s.boardClass || 0 } : t;
}
function rankOf(s, pid) {
  const p = s.participants.get(pid);
  return p ? placeOf(s, p.score) : 0;
}
/** Live-Wertung im eigenen Tempo: alle mit Punkten und Stand (fertig / bei Schritt x) */
function selfRanking(s, n = 50) {
  const len = s.survey.questions.length;
  return withPlaces(ranked(s).slice(0, n).map((p) => {
    const pos = selfPos(s, p);
    return { id: p.id, name: p.name, score: p.score, done: pos >= len, step: selfStep(s, pos), ...(p.avatar ? { avatar: p.avatar } : {}) };
  }));
}
/** Wer fertig ist, sieht die Wertung live (im 3D-Abenteuer auch alle, deren Platz sich ändert) – bei neuen Punkten oder neuen Fertigen aktualisieren (gebündelt) */
function pushFinished(s) {
  if (s._fTimer) return;
  s._fTimer = setTimeout(() => {
    s._fTimer = null;
    if (!isSelf(s) || s.phase === 'ended') return;
    const len = s.survey.questions.length;
    const batch = s.world && !s.paces && !s.classScoring && hasQuiz(s) ? { places: visiblePlaces(s) } : undefined, before = s._places;
    s._places = batch?.places;
    for (const pid of s.studentClients.keys()) {
      const p = s.participants.get(pid);
      if (p && (p.pos >= len || (batch && before?.get(pid) !== batch.places.get(pid)))) pushStudent(s, pid, batch);
    }
  }, 250);
}
const hasQuiz = (s) => s.survey.questions.some((q) => scored(q));
const answerCount = (s, q) => (s.answers.get(q.id) || new Map()).size;

// Ein reines Reaktionsspiel wird auch im Endstand nach Millisekunden entschieden.
function sprintFinal(s) {
  if ((!s.leaderboard && s.phase !== 'ended') || s.classScoring) return null;
  const scoredQs = s.survey.questions.filter(scored);
  if (scoredQs.length !== 1 || scoredQs[0].mini !== 'sprint') return null;
  return results(s, scoredQs[0]).race;
}
/** Quellen für den Beamer ohne Fragen (3D-Team-Pace): Bildtitel der Quizfragen erst nach dem Ende, sie können die Lösung verraten */
function boardSources(s) {
  const qs = s.phase === 'ended' ? s.survey.questions : s.survey.questions.map((q) => (!scored(q) ? q
    : { ...q, creditTitle: '', ...(q.optionCredits ? { optionCredits: q.optionCredits.map((x) => (x ? { credit: x.credit } : null)) } : {}) }));
  return [...imageSources(qs), ...(s.survey.sources || [])];
}
/** Stand für den Host, dazu Schlüssel für den QR-Code und wer auf Einlass wartet */
function teacherState(s) {
  const waitRoom = gate.room(s);
  return { ...hostState(s), ...(sessions.has(s.code) ? { joinKey: joinKey(s.code) } : {}), ...(waitRoom ? { waitRoom } : {}) };
}
function hostState(s) {
  // 2D-Team-Pace: normale Beamer-Ansicht (Design, Leiste, Warteraum) – vorne steht statt Folien der Teamstand
  if (s.paces && !s.world) return {
    ...liveTeacherState(s, null, null),
    mode: 'self', index: -1, leaderboard: false, results: null, tasks: [], waitStart: false, qaHere: false, ...(s.paceAvg ? { paceAvg: true } : {}),
    hasQuiz: hasQuiz(s), top: [], deadline: 0, deadlineTotal: 0, startsAt: 0, launchAt: 0,
  };
  // 3D: Der Beamer braucht nur die Teamtabelle und die Quellen, auch bei langen Präsentationen.
  if (s.paces) return {
    chancePending:s.paces.some(o=>o.chancePending), teamPace: true, mode: 'self', phase: s.phase, title: s.survey.title, world: true, layout: s.layout, ...(s.errors ? { errors: true } : {}),
    now: Date.now(), index: -1, teams: teamBoard(s), theme: s.survey.theme, design: s.survey.design || null, ...(s.paceAvg ? { paceAvg: true } : {}),
    ...(s.test ? { test: true } : {}), sourceList: boardSources(s),
  };
  const q = currentQ(s);
  const shown = s.qaShown ? s.qa.find((x) => x.id === s.qaShown) : null;
  const qaShown = shown ? { id: shown.id, text: shown.text, at: shown.at } : null; // ohne Teilnehmer-ID
  const self = isSelf(s) && s.phase !== 'ended' && !s.paces;
  if (self) {
    // Eigenes Tempo: die Lehrkraft blättert frei und sieht überall die Live-Ergebnisse (auch beim Quiz die
    // Verteilung); die richtige Antwort markiert erst „Auflösen“ (sonst sieht die Klasse sie vorne)
    const quiz = scored(q);
    return {
      ...liveTeacherState(s, q, qaShown),
      mode: 'self',
      phase: quiz && s.revealed.has(q.id) ? 'closed' : 'open',
      showResults: s.showResults,
      tasks: [],
      deadline: 0, deadlineTotal: 0, startsAt: 0,
      progress: selfProgress(s),
      ranking: hasQuiz(s) && !s.classScoring ? selfRanking(s, 50) : [],
      participants: [...s.participants.values()].map((p) => {
        const pos = selfPos(s, p);
        return { id: p.id, name: p.name, score: p.score, online: (s.studentClients.get(p.id) || new Set()).size > 0, ...qaOffAt(s, p), pos, step: selfStep(s, pos), done: pos >= s.survey.questions.length, ...(s.teams ? { team: p.team } : {}), ...(p.avatar ? { avatar: p.avatar } : {}) };
      }),
    };
  }
  const st=liveTeacherState(s,q,qaShown);
  const max = arcadeQuizMax(s);
  if(max!=null) st.arcadeCap = max / 10;
  if (s.arcade && s.phase !== 'ended') st.arcade = s.arcade.live ? { ...s.arcade, live: liveRules(s.arcade).view(s.arcade), rows: s.arcade.rows.map(({ r, ...row }) => row) } : s.arcade;
  return s.chance && s.phase!=='ended' ? chanceView(s,s.chance,st) : st;
}
function liveTeacherState(s, q, qaShown) {
  return {
    miniBreak: s.phase === 'mini' ? s.miniBreaks?.[q?.id] : undefined,
    ...(s.phase === 'mini' && s.miniBreaks?.[q?.id] === 'pick' ? { miniOptions: pickOptions(s, q) } : {}),
    miniUsed: s.game ? undefined : [...usedGames(s)], // „Zufälliges Spiel“ lost nur unter den übrigen
    miniPoll: pollView(s),
    sprintFinal: sprintFinal(s),
    stop:s.route?.[s.index], layout: s.layout || 'round', teamPace: !!s.paces,
    mode: s.mode || 'live',
    ...(s.test ? { test: true } : {}),
    world: !!s.world,
    secret: !!s.secret,
    wEvent: worldEvent(s),
    chancePending: chanceOwners(s).some(o=>o.chancePending),
    autoEvents: s.autoEvents !== false,
    shields: s.world && q ? { key: 'q' + q.id, list: shieldsFor(s, q).filter((o) => !o.by).map(({ id: i, x, z }) => ({ id: i, x, z })) } : null,
    role: 'teacher', mapsOn: features.maps(),
    ...(s.errors ? { errors: true } : {}),
    code: s.code,
    title: s.survey.title,
    name: s.name || null,
    ...(s.game ? { game: s.game } : {}),
    level: s.level != null ? LEVEL_NAMES[s.level] : null,
    theme: s.survey.theme,
    design: s.survey.design || null,
    ...(s.phase === 'ended' ? { curriculum: s.survey.curriculum, pinDefault: s.survey.pinDefault,
      bgDefault: s.survey.bgDefault, blurDefault: s.survey.blurDefault } : {}),
    outline: s.survey.outline || [],
    ...(s.survey.sources ? { sources: s.survey.sources } : {}), // eigene Quellen für „Quellen“ in der Leiste
    qaEnabled: qaAnywhere(s),
    qaHere: s.mode === 'self' ? qaAnywhere(s) && s.phase !== 'ended' : qaOpenAt(s, q), // Knopf „💬 Fragen“ am Beamer
    questions: s.miniBreaks ? s.survey.questions.map(x => ['pick','vote'].includes(s.miniBreaks[x.id])
      ? { ...x, title: 'Minispiel', miniPending: s.miniBreaks[x.id] } : x) : s.survey.questions,
    index: s.index,
    phase: heldQ(s, q) ? 'held' : s.phase, // held: Ergebnisfolie einer Frage zur Folie, Lösung noch nicht gezeigt
    launchAt: s.phase === 'lobby' ? s.launchAt || 0 : 0,
    showResults: s.showResults,
    leaderboard: s.leaderboard,
    hasQuiz: hasQuiz(s),
    participants: [...s.participants.values()].map((p) => ({ id: p.id, name: p.name, score: p.score, online: (s.studentClients.get(p.id) || new Set()).size > 0, ...qaOffAt(s, p), ...(s.teams ? { team: p.team } : {}), ...(p.avatar ? { avatar: p.avatar } : {}) })),
    teams: boardTeams(s),
    results: results(s, q),
    // Fragen zur Folie: jede startet erst mit „Frage stellen“; gestellte stehen klein rechts am Beamer, eine davon ggf. groß
    tasks: q && q.type === 'content' ? duringOf(s, s.index).map((x) => {
      const tk = slideTasks(s);
      const c = taskClock(s, x.id);
      return { id: x.id, type: x.type, title: x.title, answered: answerCount(s, x), open: s.phase === 'open' && tk.open.includes(x.id), asked: tk.shown.includes(x.id), seen: tk.seen.includes(x.id), ...(x.taskTime ? { time: x.taskTime } : {}), ...(c.deadline ? c : {}) };
    }) : [],
    taskBig: q && q.type === 'content' ? slideTasks(s).big || null : null,
    taskRes: q && q.type === 'content' ? Object.fromEntries(slideTasks(s).shown.map((k) => [k, results(s, s.survey.questions.find((x) => x.id === k))]).filter(([, r]) => r)) : null,
    // ohne Teilnehmer-ID; mit Namen, außer der Host hat beim Start „Namen bei Fragen anzeigen“ ausgeschaltet
    qa: s.qa.filter((x) => !x.done && !qaHidden(s, x)).slice(-100).map(({ pid, name, ...x }) => ({ ...x, ...(s.qaAnon ? {} : { name: (s.participants.get(pid) || {}).name || name || '' }) })),
    qaMuted: (s.qaMuted || []).filter((m) => m.byQ || !s.qaAnon).map((m) => ({ id: m.id, name: s.qaAnon ? '' : (s.participants.get(m.pid) || {}).name || m.name || '' })),
    qaAnon: !!s.qaAnon,
    reactOff: !!s.reactOff,
    hostImages: !!s.hostImages,
    fullSlides: !!s.fullSlides,
    groups: s.groups ? { at: s.groups.at, by: s.groups.by, n: s.groups.n, list: groupBoard(s) } : null,
    handouts: publicHandouts(s),
    method: s.method || null,
    materials: (s.survey.materials || []).map((m) => (m.kind === 'file' ? { ...m, url: '/api/material/' + m.file } : m)),
    files: filesFor(s),
    qaShown: qaShown || null,
    top: hasQuiz(s) && !s.classScoring ? boardTop(s) : [],
    boardEach: !!s.boardEach,
    boardGo: s.leaderboard ? s.boardGo || null : null, boardDone: !!s.boardDone, boardNo: s.boardNo || 0, // nach einem Minispiel, siehe showArcadeBoard
    boardGame: !!(s.leaderboard && s.arcadeShown), // Rangliste direkt nach einem Minispiel: Bonuspunkte kommen dazu
    coop: !!s.coop,
    team: s.coop ? boardClass(s) : null,
    classScoring: s.classScoring,
    coopQ: s.classScoring && !isSelf(s) && scored(q)
      ? { live: s.phase === 'open' && isCoop(s, q) ? coopLive(s, q) : null, res: classContribution(s, q) }
      : q && isCoop(s, q) ? { live: s.phase === 'open' ? coopLive(s, q) : null, res: s.coopRes[q.id] || null } : null,
    deadline: s.deadline,
    startedAt: s.startedAt || 0,
    videoPos: s.videoPos || 0,
    videoAfter: s.videoAfter || 0,
    step: s.step || 0, // Folie mit Aufzählung: so viele Punkte sind am Beamer schon eingeblendet
    startsAt: s.startsAt || 0,
    nextAt: s.nextAt || 0, // 3D live: automatisch weiter zur nächsten Aufgabe (Countdown)
    deadlineTotal: s.deadline ? s.deadlineTotal || 0 : 0,
    remoteKey: s.remoteKey,
    now: Date.now(),
  };
}

/** Maße eines gespeicherten Bilds [Breite, Höhe] – damit Tablets seinen Platz freihalten, ohne es zu laden („Bilder nur beim Host“) */
const mediaDims = new Map();
function mediaDim(name) {
  if (!MEDIA_RE.test(name || '')) return null;
  if (mediaDims.has(name)) return mediaDims.get(name);
  let d = null;
  try {
    const buf = fs.readFileSync(path.join(MEDIA, name));
    if (name.endsWith('.svg')) {
      const tag = (/<svg\b[^>]*>/i.exec(buf.toString('utf8', 0, 4096)) || [''])[0];
      const num = (k) => +(new RegExp(`\\s${k}=["']([\\d.]+)(?:px)?["']`).exec(tag) || [])[1] || 0;
      const vb = (/\sviewBox=["']([^"']+)["']/.exec(tag) || ['', ''])[1].trim().split(/[\s,]+/).map(Number);
      const w = num('width') || vb[2], hh = num('height') || vb[3];
      if (w > 0 && hh > 0) d = [Math.round(w), Math.round(hh)];
    } else { const s = imageSize(buf); if (s && s.w > 0 && s.h > 0) d = [s.w, s.h]; }
  } catch { /* Bild fehlt: Gerät nimmt ein übliches Querformat an */ }
  if (mediaDims.size > 5000) mediaDims.clear();
  mediaDims.set(name, d);
  return d;
}
function publicQuestion(q, noImg = false) {
  if (!q) return null;
  // richtige Antwort und Notizen nie an Schüler; die Quelle des Videos nur im eigenen Tempo (selfVideo), live läuft es vorne
  // (Titel der Bilder nur bei Folien: Bei Fragen könnten sie die Lösung verraten)
  const { correct, keptCorrect, notes, video, start, end, hostTimer, material, creditTitle, credit2Title, bgCreditTitle, optionCredits, aim, insights, misconceptions, sign, goal, ...rest } = q;
  if (q.type === 'content') for (const k of ['creditTitle', 'credit2Title', 'bgCreditTitle']) if (q[k]) rest[k] = q[k];
  // „Bilder nur beim Host“: Bilder, Hintergründe und Antwortbilder bleiben auf dem Beamer
  if (noImg && (rest.image || rest.image2 || rest.bg || rest.optionImages)) {
    if (rest.image || rest.image2 || (rest.optionImages || []).some(Boolean)) rest.imgFront = true; // Handy zeigt „Das Bild siehst du vorne“
    // Platz im Ablauf erhalten, auch wenn das Gerät die Bilder selbst nicht bekommt.
    if (q.type === 'content' && rest.imgFront) { rest.frontSlots = ['image', 'image2'].filter(k => q[k]); rest.frontDims = rest.frontSlots.map(k => mediaDim(q[k])); }
    if (q.type === 'content' && rest.bg) rest.frontBg = true; // Kästen wie vorne, nur ohne das Foto
    delete rest.image; delete rest.image2; delete rest.bg; delete rest.credit; delete rest.credit2; delete rest.optionImages;
    delete rest.creditTitle; delete rest.credit2Title; delete rest.bgCreditTitle;
  }
  // Lückentext: ohne Lösung – nur die Textstücke zwischen den Lücken und die gemischten Wörter
  if (q.type === 'gap') {
    delete rest.text;
    rest.segs = gapParse(q.text).segs;
    rest.words = gapBank(q);
  }
  // Zuordnen: rechte Seite gemischt
  if (q.type === 'match') {
    delete rest.pairs;
    rest.cards = matchOrder(q).map((i) => q.pairs[i]);
  }
  return rest;
}
/** Auflösung fürs Handy: bei Aufgaben mit mehreren Teilen dazu die Anzahl Treffer */
const revealOf = (q, a) => (partial(q)
  ? { correct: solution(q), hits: a ? a.hits || 0 : 0, of: solution(q).length }
  : { correct: q.correct, ...(q.type === 'estimate' ? estReveal(q, a) : {}), ...(a?.times ? { times: a.times, ms: a.ms } : {}) });
/** Frage fürs Handy dieser Sitzung */
function pubQ(s, q) {
  if (isSelf(s)) return publicQuestion(q); // eigenes Tempo: kein Beamer → alles aufs Gerät
  const x = publicQuestion(q, !!s.hostImages && !s.world);
  if (!x || q.mini) return x;
  // „Folien auf den Geräten: Keine“: Inhalt gar nicht erst mitschicken, nur dass vorne etwas läuft
  if (q.type === 'content' || q.type === 'video') return s.noSlides ? { id: q.id, type: q.type, title: '', text: '', onlyFront: true, ...(q.pinLight ? { pinLight: q.pinLight } : {}), ...(q.bgLight ? { bgLight: q.bgLight } : {}), ...(q.bgBlur ? { bgBlur: q.bgBlur } : {}) } : x;
  // „Nur Antworten auf den Geräten“: Fragetext und Bild zur Frage bleiben vorne, Antwortbilder gehören zur Antwort
  if (s.answersOnly && !s.world) {
    x.title = ''; x.onlyFront = true;
    delete x.image; delete x.image2; delete x.imgFront;
    if (!x.optionImages) delete x.credit;
  }
  return x;
}

/** Schätzfrage: Abstand zur richtigen Zahl (für die Auflösung auf dem Handy) */
function estReveal(q, a) {
  const span = q.max - q.min || 1;
  const v = a && typeof a.value === 'number' ? a.value : null;
  return { unit: q.unit || '', value: v, off: v == null ? null : Math.abs(v - q.correct), offPct: v == null ? null : Math.round((Math.abs(v - q.correct) / span) * 1000) / 10 };
}
/**
 * Punkte für eine Schätzung nach Normalverteilung (Glockenkurve) um die richtige Zahl:
 * genau = Höchstpunktzahl, σ = 6 % des Bereichs (5 % daneben ≈ 70 %, 10 % ≈ 25 %), ab 15 % des Bereichs = 0; bis 3 % = Volltreffer.
 * Dieselben Werte stehen in public/player-test.js (Testmodus und Demo der Webseite)
 */
const EST_SIGMA = 0.06, EST_CUTOFF = 0.15, EST_BULL = 0.03;
const estBull = (q, v) => Math.abs(v - q.correct) / (q.max - q.min || 1) <= EST_BULL;
function estPoints(q, v, max = maxPoints(q)) {
  const span = q.max - q.min || 1;
  const d = Math.abs(v - q.correct) / span;
  if (d >= EST_CUTOFF) return 0;
  return Math.round(max * Math.exp(-((d / EST_SIGMA) ** 2) / 2));
}

// ---------------------------------------------------------------- Teamspiel (kooperativ, nur live)
// Die Klasse punktet gemeinsam; Antworten lassen sich bis zum Auflösen ändern, Punkte gibt es erst dann.
// Tor-Quiz: steht die Mehrheit des Teams am richtigen Tor, erhalten alle Mitspielenden Höchstpunktzahl × Anteil am richtigen Tor.
// Schätzfrage: Team-Schätzung = Median aller Schätzungen → alle erhalten die Glockenkurven-Punkte des Medians.
// Präsentationen (ohne richtige Antwort) bleiben ohne Punkte.
const isCoop = (s, q) => !!q && q.mini !== 'sprint' && scored(q) && !isSelf(s) && s.coopQs.has(q.id);
function median(list) {
  const a = list.slice().sort((x, y) => x - y), m = a.length >> 1;
  return !a.length ? null : a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2;
}
/** Team = alle, die geantwortet haben, plus alle, die gerade verbunden sind (wer nur zuschaut, zählt mit) */
function coopTeamSize(s, ans) {
  let n = ans.size;
  for (const [pid, set] of s.studentClients) if (set.size && !ans.has(pid) && s.participants.has(pid)) n++;
  return n;
}
// Ein Vorschlag gehört zur aktuellen Stimme. Wechsel und neue Fragen ersetzen das Antwortobjekt.
const recommendedVotes = new WeakSet();
function teamCouncil(s, p, q, st) {
  if (!s.world || s.secret || !st.coop || q?.type !== 'quiz' || partial(q) || st.phase !== 'open') return st;
  const suggestions = q.options.map(() => 0);
  for (const [pid, answer] of s.answers.get(q.id) || []) {
    if (s.paces && s.participants.get(pid)?.team !== p.team) continue;
    if (recommendedVotes.has(answer)) suggestions[answer.value[0]]++;
  }
  st.coop.suggestions = suggestions;
  st.coop.suggested = recommendedVotes.has(answerOf(s,q,p.id));
  return st;
}
function coopLive(s, q) {
  const ans = s.answers.get(q.id) || new Map();
  const team = s.classScoring ? [...s.participants.values()].filter(p => p.classTasks?.[q.id] || ans.has(p.id)).length : coopTeamSize(s, ans);
  if (q.type === 'quiz') {
    const counts = q.options.map(() => 0);
    for (const a of ans.values()) if (counts[a.value[0]] != null) counts[a.value[0]]++;
    return { counts, answered: ans.size, team };
  }
  const m = median([...ans.values()].map((a) => a.value));
  const f = 10 ** (q.decimals || 0);
  return { median: m == null ? null : Math.round(m * f) / f, answered: ans.size, team };
}
/** beim Auflösen: Team-Ergebnis berechnen und allen Mitspielenden gutschreiben (einmal je Frage) */
function coopScore(s, q) {
  if (s.classScoring || !isCoop(s, q) || s.coopRes[q.id]) return;
  const ans = s.answers.get(q.id) || new Map();
  const live = coopLive(s, q);
  let res;
  if (q.type === 'quiz') {
    const hit = [...ans.values()].filter((a) => a.correct).length;
    const n = Math.max(1, live.team);
    const ok = hit * 2 > n;
    res = { hit, n: live.team, ok, points: ok ? Math.round((maxPoints(q) * hit) / n) : 0 };
  } else {
    const m = live.median;
    const points = m == null ? 0 : estPoints(q, m);
    res = { median: m, n: ans.size, ok: points > 0, bull: m != null && estBull(q, m), points };
  }
  for (const [pid, a] of ans) { a.points = res.points; const p = s.participants.get(pid); if (p) p.score += res.points; }
  s.coopRes[q.id] = res;
}
// ---- Teams gegeneinander (2–6): zufällig und ausgeglichen beim Beitreten; Teamwertung = Durchschnitt der
// Punkte der Mitglieder (fair bei ungleich großen Teams). Namen/Farben stehen im Client (shared.js TEAMS).
function assignTeam(s, p) {
  if (!s.teams || p.team != null) return;
  const n = Array.from({ length: s.teams }, () => 0);
  for (const x of s.participants.values()) if (x !== p && x.team != null && x.team < s.teams) n[x.team]++;
  // Nachzügler möglichst in ein Team mit einer noch offenen Aufgabe aufnehmen.
  const teams = n.map((_, i) => i);
  const playing = s.paces ? teams.filter(i => s.paces[i].pos < s.survey.questions.length) : teams;
  const pool = playing.length ? playing : teams;
  const min = Math.min(...pool.map(i => n[i]));
  const cand = pool.filter(i => n[i] === min);
  p.team = cand[crypto.randomInt(cand.length)];
}
// ---------------------------------------------------------------- Gruppen (Werkzeug der Lehrkraft während der Sitzung)
// Zufällige Gruppen aus allen Teilnehmenden: nach Größe (Zweier, Dreier, Vierer) oder nach Anzahl (2, 3, 4 Gruppen).
// Punkte zählen ab der Bildung: je Mitglied Punkte jetzt minus Punkte beim Eintritt (base).
const GROUP_MAX = 60;
function formGroups(s, by, n) {
  const ids = [...s.participants.keys()];
  for (let i = ids.length - 1; i > 0; i--) { const j = crypto.randomInt(i + 1); [ids[i], ids[j]] = [ids[j], ids[i]]; }
  const count = Math.max(1, Math.min(GROUP_MAX, ids.length, by === 'count' ? n : Math.floor(ids.length / n) || 1));
  const list = Array.from({ length: count }, () => ({ members: [], base: {} }));
  ids.forEach((pid, k) => { const g = list[k % count]; g.members.push(pid); g.base[pid] = s.participants.get(pid).score; });
  s.groups = { at: Date.now(), by: by === 'count' ? 'count' : 'size', n, list };
}
/** Nachzügler: in die kleinste Gruppe (Punkte ab jetzt) */
function joinGroup(s, p) {
  if (!s.groups || !s.groups.list.length) return;
  const live = (g) => g.members.filter((x) => s.participants.has(x)).length;
  const g = s.groups.list.reduce((a, b) => (live(b) < live(a) ? b : a));
  g.members.push(p.id); g.base[p.id] = p.score;
}
/** Stand der Gruppen; score(p) = sichtbare Punkte (Handy) bzw. alle Punkte (Lehrkraft) */
function groupBoard(s, score = (p) => p.score) {
  if (!s.groups) return null;
  return s.groups.list.map((g, i) => {
    const ms = g.members.map((pid) => s.participants.get(pid)).filter(Boolean);
    return { i, members: ms.map((p) => ({ id: p.id, name: p.name })), points: ms.reduce((a, p) => a + Math.max(0, score(p) - (g.base[p.id] || 0)), 0) };
  });
}
function teamBoard(s, score = (p) => p.score) {
  if (!s.teams) return null;
  if (s.paces) {
    const steps = selfSteps(s);
    return s.paces.map((run, i) => {
      const members = [...s.participants.values()].filter(p => p.team === i);
      const done = run.pos >= s.survey.questions.length;
      return { i, n: members.length, online: members.filter(p => s.studentClients.has(p.id)).length,
        secondChance:!!run.chance, avg: run.score, sum: run.score, completed: run.completed, steps: steps.length, done, pos: run.pos,
        step: s.phase === 'lobby' ? 0 : done ? steps.length : steps.indexOf(run.pos) + 1 };
    }).sort((a, b) => b.avg - a.avg || b.completed - a.completed || a.i - b.i);
  }
  const t = Array.from({ length: s.teams }, (_, i) => ({ i, n: 0, sum: 0, avg: 0 }));
  for (const p of s.participants.values()) if (p.team != null && t[p.team]) { t[p.team].n++; t[p.team].sum += score(p); }
  for (const x of t) x.avg = x.n ? Math.round(x.sum / x.n) : 0;
  return t.sort((a, b) => b.avg - a.avg || b.sum - a.sum || a.i - b.i);
}
// Teilnahme bleibt über Verbindungsabbrüche und Neustarts hinweg an der Person.
function markClassTasks(s, p) {
  if (!s.classScoring || isSelf(s) || !p) return;
  for (const q of openQuestions(s)) if (scored(q)) (p.classTasks ||= {})[q.id] = true;
}
function classContribution(s, q, final = false) {
  const self = isSelf(s), ans = s.answers.get(q.id);
  if (!scored(q) || (!self && !final && s.phase !== 'ended' && !s.revealed.has(q.id))) return null;
  let sum = 0, n = 0;
  for (const p of s.participants.values()) {
    const a = ans?.get(p.id);
    if (!a && !p.classTasks?.[q.id]) {
      if (!self) continue;
      const deadline = p.seen?.[q.id] && selfTiming(s, p, q).deadline;
      if (!((final || s.phase === 'ended') && p.classStarted) && !(deadline && Date.now() >= deadline + LATE_MS)) continue;
    }
    sum += a?.points || 0;
    n++;
  }
  return n ? { average: true, n, points: sum / n, max: maxPoints(q), ok: sum > 0 } : null;
}
function classStats(s, final = false, details = false) {
  let score = 0, max = 0, played = 0, total = 0;
  const contributions = {};
  for (const q of s.survey.questions) {
    if (!scored(q)) continue;
    max += maxPoints(q); total++;
    const row = classContribution(s, q, final);
    if (!row) continue;
    if (details) contributions[q.id] = row;
    score += row.points; played++;
  }
  return { average: true, score, max, played, total, ...(details ? { contributions } : {}) };
}
function teamStats(s) {
  if (s.classScoring) return classStats(s);
  let score = 0, solved = 0, played = 0;
  for (const q of s.survey.questions) {
    const r = s.coopRes[q.id];
    if (!r) continue;
    played++; score += r.points; if (r.ok) solved++;
  }
  return { score, solved, played, total: s.survey.questions.filter(scored).length };
}
/** Teamspiel: alle sehen live, wer wo steht bzw. die Team-Schätzung (gebündelt) */
function coopPush(s) {
  if (s._cpTimer) return;
  s._cpTimer = setTimeout(() => {
    s._cpTimer = null;
    for (const pid of s.studentClients.keys()) pushStudent(s, pid);
  }, 350);
}

/** Punkte aus Quizfragen, deren Auflösung noch aussteht, nicht verraten */
function visibleScore(s, p, questions = s.survey.questions) {
  // eigenes Tempo: Feedback kam sofort auf dem Handy; nach dem Ende ist ohnehin alles aufgelöst
  if (s.mode === 'self' || s.phase === 'ended') return p.score;
  let hidden = 0;
  for (const q of questions) {
    if (!scored(q) || s.revealed.has(q.id)) continue;
    const a = s.answers.get(q.id)?.get(p.id);
    if (a) hidden += a.points || 0;
  }
  return p.score - hidden;
}

// Auch der Platz darf vor der Auflösung keine Antwort verraten.
// Bei einem Rundruf teilen sich alle Handys dieselbe Momentaufnahme.
function visiblePlaces(s) {
  const pending = s.survey.questions.filter(q => s.answers.get(q.id)?.size && scored(q) && !s.revealed.has(q.id));
  const rows = [...s.participants.values()].map(p => ({ id: p.id, score: visibleScore(s, p, pending) }));
  return new Map(withPlaces(rows.sort((a, b) => b.score - a.score)).map(row => [row.id, row.rank]));
}

// Fortlaufende Nummer je Zustand: das Handy verwirft ältere Zustände (z. B. eine
// Antwort-Antwort, die erst nach dem Live-Update "nächste Frage" ankommt).
let stateSeq = Date.now() * 1000;
/** Lernheft der Sitzung: Aufgabe vorbei? Live nach der Auflösung, im eigenen Tempo, sobald die Person weiter ist oder geantwortet hat */
const errDone = (s) => (q, p) => {
  const got = s.answers.get(q.id);
  if (got?.has(p.id)) return isSelf(s) || s.phase === 'ended' || s.revealed.has(q.id);
  if (s.paces) return s.phase === 'ended' && !!got && [...got.keys()].some((id) => s.participants.get(id)?.team === p.team);
  if (isSelf(s)) { // ohne Antwort weiter: erst werten, wenn die Zeit um ist oder die Sitzung endet, sonst stünde die Lösung zu früh da
    const end = selfTiming(s, p, q).deadline;
    return selfPos(s, p) > s.survey.questions.indexOf(q) && (s.phase === 'ended' || (!!end && Date.now() > end + LATE_MS));
  }
  return s.revealed.has(q.id) && !!got && [...got.values()].some((a) => a.at >= p.joinedAt); // wer später kam, hat nichts versäumt
};
/** für gespeicherte Ergebnisse und Excel: Fehler und mögliche Fehlvorstellungen ohne Namen */
const errsKept = (s) => { if (!s.errors) return {}; const { list, slips, goals } = errorBook.session(s, errDone(s)); return { errors: list, errorSlips: slips, ...(goals.length ? { errorGoals: goals } : {}), ...(s.survey.curriculum ? { curriculum: s.survey.curriculum } : {}) }; };
const errsOf = (s, p) => ({ list: errorBook.person(s, p, errDone(s), { own: true }), slips: errorBook.personSlips(s, p, errDone(s)), goals: errorBook.personGoals(s, p, errDone(s)) });
function studentState(s, pid, batch = {}) {
  const p = s.participants.get(pid);
  const q = currentQ(s);
  const mine = (x) => { const a = (s.answers.get(x.id) || new Map()).get(pid); return a ? a.value : null; };
  const st = {
    stop:s.route?.[p ? roomIndexOf(s,p) : s.index], layout: s.layout || 'round', teamPace: !!s.paces, ...(s.paceAvg ? { paceAvg: true } : {}), cooperative: !!((s.paces && !s.paceAvg) || s.coop),
    seq: ++stateSeq,
    role: 'student', mapsOn: features.maps(), words: s.words || 'school', classScoring: s.classScoring, hasQuiz: hasQuiz(s),
    ...(s.phase !== 'ended' && (s.arcade || (s.leaderboard && s.arcadeShown)) ? {arcade:arcadePad(s,pid,s.arcade || s.arcadeShown)} : {}),
    world: !!s.world, ...(s.world && s.control ? { control: s.control } : {}),
    secret: !!s.secret,
    wEvent: worldEvent(s),
    avatar: p && p.avatar ? p.avatar : null,
    title: s.survey.title,
    theme: s.survey.theme,
    design: s.survey.design || null,
    ...qaForPupil(s, p),
    ...(s.qaAnon ? { qaAnon: true } : {}),
    ...(s.reactOff ? { reactOff: true } : {}), // Emojis im Warteraum ausgeschaltet
    ...(config.answersFree ? { answersFree: true } : {}), // Antworten nicht fest unten (Verwaltung → Plattform)
    ...(s.hostImages && !s.world && !isSelf(s) ? { hostImages: true } : {}),
    ...(s.fullSlides ? { fullSlides: true } : {}), // Live: ganze Folie auf den Handys statt nur Titel (eigenes Tempo: immer ganz)
    ...(s.survey.outline && (!s.noSlides || isSelf(s)) ? { outline: sectionList(s.survey.outline, s.survey.questions) } : {}), // Abschnitts-Badge auf der Folie (Tablet)
    ...(s.handouts && s.handouts.length ? { handouts: publicHandouts(s) } : {}),
    ...(s.method && s.phase !== 'ended' ? { method: s.method } : {}),
    name: p ? p.name : null,
    index: s.index,
    total: s.survey.questions.length,
    no: s.index >= 0 ? slideNo(s.survey.questions, s.index) : '0', count: slideCount(s.survey.questions),
    phase: s.phase,
    question: pubQ(s, q),
    deadline: s.deadline,
    deadlineTotal: s.deadline ? s.deadlineTotal || 0 : 0,
    startsAt: s.startsAt || 0,
    launchAt: s.phase === 'lobby' ? s.launchAt || 0 : 0,
    nextAt: s.nextAt || 0,
    now: Date.now(),
    score: p ? visibleScore(s, p) : 0,
  };
  if (isSelf(s) && s.phase === 'ended') st.selfPace = true; // Endstand auf dem Gerät ohne Tabelle
  if (s.errors && s.phase === 'ended' && p) st.errs = errsOf(s, p);
  if (s.lockAnswers) st.lockAnswers = true; // Host hat „Antworten ändern“ ausgeschaltet
  if (s.phase === 'mini') {
    st.miniBreak = s.miniBreaks[q.id];
    st.miniPoll = pollView(s, pid);
  }
  const finalRace = p && !boardFrontOnly(s) && sprintFinal(s);
  if (finalRace) {
    const mine = finalRace.players.find(r => r.name === p.name);
    st.sprintFinal = { mine, team: finalRace.teams.find(r => r.team === p.team) };
  }
  if (s.teams && p) { st.team = p.team; st.teams = teamBoard(s); }
  if (s.phase === 'lobby') st.players = s.participants.size; // Warteraum: „12 sind dabei“
  if (p && s.world && !s.secret && s.layout==='adventure' && (s.coop || s.teams) &&
      (s.phase==='ended' || (s.paces && selfPos(s,p)>=s.survey.questions.length))) {
    // Nur die Figuren der eigenen Gruppe, ohne Namen oder Positionsdaten.
    st.party=[...s.participants.values()].filter(o=>o!==p && (!s.teams || o.team===p.team) && hasFigure(o))
      .slice(0,4).map(o=>({c:o.avatar.c,t:o.avatar.t}));
  }
  // 3D-Abenteuer: eigener Platz durchgehend, auch im eigenen Tempo; null = noch keine Wertung (das Handy zeigt „–“)
  if (p && s.world && st.hasQuiz && !s.classScoring && !s.paces && s.phase !== 'lobby' && s.phase !== 'ended') {
    batch.places ??= visiblePlaces(s);
    const rated = s.revealed.size || (isSelf(s) && [...s.participants.values()].some((o) => o.score > 0));
    st.rank = rated ? batch.places.get(pid) : null;
    st.players = s.participants.size;
  }
  const owner=p && chanceOwner(s,p);
  if(owner?.chance && s.phase!=='ended') return chanceView(s,owner.chance,st,p);
  if (s.paces && p) {
    st.score = s.paces[p.team].score;
    st.qa = false; delete st.qaMuted;
    if (s.phase === 'ended') st.leaderboard = { teams: st.teams };
    if (s.phase !== 'open') return st;
    return paceStudent(s, p, st);
  }
  if (p && isSelf(s) && s.phase !== 'ended') return withShields(s, p, selfStudentState(s, p, st));
  if (p && st.hasQuiz && !s.classScoring && !isSelf(s) && s.phase !== 'lobby' && s.phase !== 'ended'
      && (s.revealed.size || st.score > 0)) {
    batch.places ??= visiblePlaces(s);
    st.rank = batch.places.get(pid);
    st.players = s.participants.size;
  }
  if (q && p) {
    if (q.type === 'content') {
      st.tasks = openQuestions(s).map((x) => ({ ...pubQ(s, x), myAnswer: mine(x), ...taskClock(s, x.id) }));
      const due = st.tasks.find((t) => t.myAnswer == null);
      if (due && due.deadline && !s.deadline) { st.deadline = due.deadline; st.deadlineTotal = due.total; } // Countdown oben = Zeit der offenen Aufgabe
      st.step = s.step || 0; // Aufzählung: so viele Punkte sind vorne schon eingeblendet
      // Quiz zur Folie groß aufgelöst (Beamer): die Handys zeigen dazu ihr Ergebnis, danach wieder die Folie
      const tk = slideTasks(s), bq = tk.big && !tk.open.includes(tk.big) ? duringOf(s, s.index).find((x) => x.id === tk.big) : null;
      if (bq && scored(bq) && s.revealed.has(bq.id) && s.phase === 'closed') {
        const a = (s.answers.get(bq.id) || new Map()).get(pid);
        st.question = pubQ(s, bq); st.myAnswer = a ? a.value : null; st.tasks = [];
        st.reveal = { ...revealOf(bq, a), wasCorrect: !!(a && a.correct), points: a ? a.points : 0, rank: rankOf(s, pid), players: s.participants.size };
        if (s.classScoring) { delete st.reveal.rank; st.reveal.team = classContribution(s, bq); }
        else if (isCoop(s, bq)) st.reveal.team = s.coopRes[bq.id] || null;
      }
    } else {
      const a = (s.answers.get(q.id) || new Map()).get(pid);
      st.myAnswer = a ? a.value : null;
      if (a?.times) st.race = { times: a.times, ms: a.ms };
      const coop = isCoop(s, q);
      if (coop && s.phase === 'open') { st.coop = coopLive(s, q); teamCouncil(s,p,q,st); }
      // 3D-Runen-Brunnen: dieselben Wörter wie auf dem Beamer (nur wenn dort sichtbar; ausgeblendete fehlen)
      if (s.world && q.type === 'wordcloud') st.words = s.showResults ? results(s, q).words.slice(0, 40) : null;
      if (scored(q) && s.phase === 'closed' && !heldQ(s, q)) {
        st.reveal = { ...revealOf(q, a), wasCorrect: !!(a && a.correct), points: a ? a.points : 0, rank: rankOf(s, pid), players: s.participants.size };
        if (q.mini === 'sprint' && a?.hit) {
          st.reveal.raceRank = 1 + [...s.answers.get(q.id).values()].filter(other => other.ms < a.ms).length;
        }
        if (s.classScoring) { delete st.reveal.rank; st.reveal.team = classContribution(s, q); }
        else if (coop) st.reveal.team = s.coopRes[q.id] || null;
      }
    }
  }
  if (s.leaderboard && p && !boardFrontOnly(s)) {
    st.leaderboard = s.classScoring ? { team: boardClass(s), players: s.participants.size } : { top: boardTop(s, 5), prev: (s.boardBase || {})[pid] || 0, rank: rankOf(s, pid), players: s.participants.size, ...(s.coop ? { team: boardClass(s) } : {}), ...(s.teams ? { teams: boardTeams(s) } : {}) };
  }
  if (st.selfPace && st.leaderboard) delete st.leaderboard.top; // eigenes Tempo: keine Namen der anderen
  if (s.coop) st.coopMode = true;
  addGroup(s, p, st);
  return s.phase === 'ended' ? st : withShields(s, p, st);
}
/** Zustand im eigenen Tempo: eigene Frage, eigener Timer, Quiz-Feedback sofort nach der Antwort */
/** eigene Gruppe fürs Handy: Nummer, Mitglieder, Punkte seit der Bildung, Platz */
function addGroup(s, p, st) {
  if (!s.groups || !p) return st;
  const board = groupBoard(s, (x) => visibleScore(s, x));
  const g = board.find((x) => x.members.some((m) => m.id === p.id));
  if (!g) return st;
  const rank = 1 + board.filter((x) => x.points > g.points).length;
  st.group = { i: g.i, n: board.length, members: g.members.map((m) => m.name), points: g.points, rank, at: s.groups.at || 0 }; // at: Zeitpunkt der Einteilung (Handy: Farbe kurz kräftig zum Finden)
  return st;
}
/** Eigenes Tempo: Stück des Videos, das an dieser Stelle zu sehen ist (sonst null). clip = Stück nach der Haltepunkt-Frage */
function selfVideo(s, pos, clip) {
  const qs = s.survey.questions, q = qs[pos];
  if (!q || s.noVideo) return null;
  if (q.type === 'video') return q.video ? videoPart(q.id, videoHead(qs, pos)) : null;
  const part = clip ? videoTail(qs, pos) : null;
  return part && videoPart(q.id + ':v', part);
}
function selfStudentState(s, p, st) {
  const pos = selfPos(s, p);
  const q = s.survey.questions[pos] || null;
  const quiz = st.hasQuiz;
  st.index = pos;
  st.phase = 'open';
  st.score = p.score;
  const k = q ? selfSteps(s).indexOf(pos) : selfSteps(s).length;
  st.self = { step: selfStep(s, pos), steps: selfSteps(s).length, done: !q, back: selfMayBack(s, p, k), ...(quiz ? { players: s.participants.size } : {}) };
  // Fertig: nur das eigene Ergebnis – die Tabelle mit den Namen steht allein beim Host.
  // Platz erst im Endergebnis (fertig) – während der Fragen zählt nur die eigene Rückmeldung
  if (s.classScoring && q) p.classStarted = true;
  if (!q && s.classScoring) st.self.team = classStats(s);
  if (!q && quiz && !s.classScoring) st.self.rank = rankOf(s, p.id);
  st.question = pubQ(s, q);
  addGroup(s, p, st);
  Object.assign(st, qaForPupil(s, p));
  if (s.qaAnon) st.qaAnon = true; // Fragen ohne Namen (beim Start gewählt)
  if (s.handouts && s.handouts.length) st.handouts = publicHandouts(s);
  if (s.method && s.phase !== 'ended') st.method = s.method;
  st.deadline = 0; st.deadlineTotal = 0; st.startsAt = 0;
  if (!q) { if (s.errors) st.errs = errsOf(s, p); return st; }
  const video = selfVideo(s, pos, p.clip === q.id);
  if (video) { st.question = video; st.myAnswer = null; if (p.clip === q.id) st.self.back = !forwardOnly(s) && changeable(s, q); return st; }
  // Material der Folie: live teilt es die Lehrkraft von Hand – im eigenen Tempo gibt es niemanden vorne, also liegt es an der Folie
  if (q.type === 'content') { const mats = selfMaterials(s, q); if (mats.length) st.slideMaterial = mats; }
  selfTouch(s, p, q);
  const t = selfTiming(s, p, q);
  // Erst selfTouch setzt beim ersten Abruf den Beginn der Anleitung.
  st.now = Date.now();
  const a = answerOf(s, q, p.id);
  st.myAnswer = a ? a.value : null;
  if (!a) { st.startsAt = t.startsAt; st.deadline = t.deadline; st.deadlineTotal = t.total; if (Date.now() < t.openAt) st.openAt = t.openAt; }
  else if (p.hold && p.hold.qid === q.id && Date.now() < p.hold.to) st.holdTo = p.hold.to;
  if (scored(q) && (a || (t.deadline && Date.now() >= t.deadline + LATE_MS))) {
    st.reveal = { ...revealOf(q, a), wasCorrect: !!(a && a.correct), points: a ? a.points : 0, ...(a && a.secs != null ? { secs: a.secs } : {}) }; // ohne Platz (kommt erst am Ende)
    st.deadline = 0;
  }
  return permState(s, p, q, st);
}

// Team-Pace. Fortschritt und Uhr gehören dem Team, einzelne Antworten bleiben
// in der normalen Präsentationsauswertung. Nur der Server wechselt die Aufgabe.
function cloudWords(votes, limit) {
  const m = new Map();
  for (const a of votes) for (const w of a.value) {
    const k = normWord(w);
    const e = m.get(k) || { w, n: 0 };
    e.n++;
    m.set(k, e);
  }
  return [...m.values()].sort((a, b) => b.n - a.n).slice(0, limit);
}
/** Aufgabe des Teams: Frage, Folie oder das laufende Stück Video */
const paceItem = (s, run) => selfVideo(s, run.pos, run.clip) || s.survey.questions[run.pos];
const readyStep = (q) => q.type === 'content' || q.type === 'video'; // ohne Antwort: Das Team geht weiter, wenn alle bereit sind
function paceVotes(s, i, q) {
  const run = s.paces[i], votes = [];
  let team = 0;
  for (const p of s.participants.values()) {
    if (p.team !== i) continue;
    const a = readyStep(q) ? run.ready.includes(p.id) : answerOf(s, q, p.id);
    if (a) votes.push(a);
    if (a || !p.offlineAt || Date.now() - p.offlineAt < 8000 || s.studentClients.has(p.id)) team++;
  }
  const counts = q.type === 'quiz' && !partial(q) ? q.options.map(() => 0) : null;
  if (counts) for (const a of votes) counts[a.value[0]]++;
  const m = q.type === 'estimate' ? median(votes.map(a => a.value)) : null;
  return { votes, live: { team, answered: votes.length, counts, median: m } };
}
function paceStudent(s, p, st) {
  const run = s.paces[p.team], q = paceItem(s, run);
  st.index = run.pos;
  st.self = { step: selfStep(s, run.pos), steps: selfSteps(s).length, done: !q, back: false };
  if (!q) return st;
  st.question = q.type === 'video' ? q : pubQ(s, q);
  const { live, votes } = paceVotes(s, p.team, q);
  if (q.type === 'wordcloud') st.words = cloudWords(votes, 40);
  // Durchschnitt: jede:r antwortet für sich – das Team sieht nur, wie viele schon geantwortet haben
  st.pace = s.paceAvg ? { team: live.team, answered: live.answered, ready: run.ready.includes(p.id), settleAt: 0, resolved: !!run.result }
    : { ...live, ready: run.ready.includes(p.id), settleAt: run.settleAt, resolved: !!run.result };
  st.nextAt = run.nextAt;
  const a = answerOf(s, q, p.id);
  st.myAnswer = a ? a.value : null;
  if (q.type === 'content') st.slideMaterial = selfMaterials(s, q);
  if (run.result) {
    st.phase = 'closed';
    const teamAnswer = q.type === 'estimate' ? { value: run.result.median } : a;
    if (scored(q) && run.result.avg) st.reveal = { ...revealOf(q, a || { value: null }), points: a ? a.points || 0 : 0, wasCorrect: !!(a && a.correct),
      ...(a && a.secs != null ? { secs: a.secs } : {}), team: { ...run.result, ok: !!(a && a.correct) } };
    else if (scored(q)) st.reveal = { ...revealOf(q, teamAnswer), points: run.result.points, wasCorrect: run.result.ok,
      ...(partial(q) ? {} : { team: run.result }) };
  } else {
    const t = selfTiming(s, p, q);
    st.startsAt = t.startsAt; st.deadline = t.deadline; st.deadlineTotal = t.total;
    if (!a && Date.now() < t.openAt) st.openAt = t.openAt;
    if (!s.paceAvg) {
      if (scored(q) && !partial(q)) st.coop = live;
      teamCouncil(s,p,q,st);
    }
  }
  return st;
}
function freshPace(pos, score = 0, completed = 0) {
  return { pos, score, completed, since: 0, ready: [], settleAt: 0, nextAt: 0, result: null };
}
function updatePace(s, i) {
  if (!s.paces || s.phase !== 'open') return;
  if (!s.selfTimers) s.selfTimers = new Map();
  clearTimeout(s.selfTimers.get(i));
  s.selfTimers.delete(i);
  const now = Date.now(), members = [...s.participants.values()].filter(p => p.team === i);
  let run = s.paces[i];
  if(run.chance) return;
  if (run.nextAt && now >= run.nextAt) {
    if(!run.chanceChecked) {
      run.chanceChecked=true;
      if(beginChance(s,run,run.pos)) return;
    }
    const steps = selfSteps(s), more = !run.clip && !s.noVideo && videoTail(s.survey.questions, run.pos);
    // nach einer Haltepunkt-Frage erst das nächste Stück Video (chanceChecked: Die zweite Chance zu dieser Frage war schon)
    run = s.paces[i] = more ? { ...freshPace(run.pos, run.score, run.completed), clip: true, chanceChecked: true } : freshPace(steps[steps.indexOf(run.pos) + 1] ?? s.survey.questions.length, run.score, run.completed);
    for (const p of members) p.w = null;
  }
  const q = paceItem(s, run);
  let wake = run.nextAt;
  if (q && members.length && !run.result) {
    const { votes, live } = paceVotes(s, i, q);
    if (!run.since && live.team) run.since = now;
    const t = selfTiming(s, members[0], q);
    const expired = t.deadline && now >= t.deadline + LATE_MS;
    const all = live.team > 0 && live.answered === live.team;
    const majority = live.counts && !s.paceAvg ? live.counts.findIndex(n => n * 2 > live.team) : -1;
    if (all && live.counts && majority < 0 && !s.paceAvg && q.mini !== 'sprint') run.settleAt ||= now + 12000;
    else run.settleAt = 0;
    if (expired || (all && (!run.settleAt || now >= run.settleAt))) {
      let points = 0, ok = false, pick = majority;
      if (s.paceAvg || q.mini === 'sprint') {
        // Durchschnitt: Punkte jeder Person wie allein (mit Zeitbonus); fürs Team zählt der Durchschnitt aller Mitspielenden
        // (wer verbunden ist, aber nicht antwortet, zählt mit 0)
        if (scored(q)) points = Math.round(votes.reduce((sum, a) => sum + (a.points || 0), 0) / Math.max(1, live.team));
        ok = votes.length > 0 && votes.filter(a => a.correct).length * 2 > live.team;
      } else if (partial(q)) {
        // Anteil der richtigen Teile, gemittelt über alle Mitspielenden
        points = Math.round(votes.reduce((sum, a) => sum + (a.share ?? a.hits / solution(q).length), 0) * maxPoints(q) / Math.max(1, live.team));
        ok = all && votes.every(a => a.correct);
      } else if (q.type === 'quiz') {
        // keine absolute Mehrheit (nach der Einigungsfrist oder bei Zeitablauf): es zählt die Antwort mit den meisten Stimmen;
        // nur bei echtem Gleichstand an der Spitze gibt es keine Teamantwort
        if (pick < 0 && live.counts) {
          const top = Math.max(...live.counts);
          if (top > 0 && live.counts.filter((n) => n === top).length === 1) pick = live.counts.indexOf(top);
        }
        ok = pick >= 0 && q.correct.includes(pick);
        if (ok) points = maxPoints(q);
      } else if (q.type === 'estimate' && scored(q) && live.median != null) {
        points = estPoints(q, live.median);
        ok = estBull(q, live.median);
      }
      run.result = s.paceAvg || q.mini === 'sprint' ? { avg: true, points, ok, hit: votes.filter(a => a.correct).length, n: live.team, answered: votes.length }
        : { points, ok, hit: votes.filter(a => a.correct).length, n: live.team, median: live.median, majority: pick, ...(pick >= 0 && majority < 0 ? { plurality: true } : {}) };
      if (!run.clip) run.completed++;
      run.score += points;
      run.nextAt = now + (scored(q) ? 5500 : 1600);
      for (const p of members) {
        if (run.result.avg) continue; // Durchschnitt: eigene Punkte bleiben bei der Person
        p.score = run.score;
        const a = answerOf(s, q, p.id);
        if (a && scored(q)) {
          a.points = points;
          if(q.type==='quiz') a.teamSize=live.team;
        }
      }
      wake = run.nextAt;
    } else {
      const times = [run.settleAt, t.deadline && t.deadline + LATE_MS,
        ...members.map(p => p.offlineAt && p.offlineAt + 8000)].filter(at => at > now);
      if (times.length) wake = Math.min(...times);
    }
  }
  if (wake) s.selfTimers.set(i, setTimeout(() => updatePace(s, i), Math.max(1, wake - now)));
  for (const p of members) pushStudent(s, p.id);
  pushTeacher(s);
}

// ---- Server-Sent Events
function sseOpen(res, player = false) {
  res.writeHead(200, {
    'Content-Type': 'text/event-stream; charset=utf-8',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no',
  });
  res.write('retry: 2000\n\n');
  if (player) res.write(`event: front\ndata: ${JSON.stringify(playerInfo())}\n\n`); // Stand der Teilnehmeransicht (Front in shared.js); ältere Ansichten übergehen das Ereignis
}
const sseSend = (res, data) => sseAll([res], data);
/** An mehrere Verbindungen: nur einmal in Text umwandeln */
function sseAll(list, data) {
  let msg;
  for (const res of list) { try { res.write(msg ||= `data: ${JSON.stringify(data)}\n\n`); } catch { /* Verbindung weg */ } }
}

function pushTeacher(s) {
  if (s.host) return s.host.pushTeacher(); // Durchlauf im Tabellen-Spiel: dessen Host-Ansicht aktualisieren
  if (s._tTimer) return;
  s._tTimer = setTimeout(() => {
    s._tTimer = null;
    if (s.teacherClients.size) timed(s.code, () => sseAll(s.teacherClients, teacherState(s)));
  }, 120);
}
function pushStudent(s, pid, batch) {
  if (s.host) return s.host.pushStudent(pid);
  const set = s.studentClients.get(pid);
  if (!set || !set.size) return;
  timed(s.code, () => {
    const state = studentState(s, pid, batch);
    if ((s.ephemeral || s.noKeep) && s.phase === 'ended') state.ephemeral = true;
    const pack = sessionPacks.get(s);
    const entry = pack?.entries.get(state.question?.id);
    // Bei spontanen Änderungen, gemischten Optionen oder alten Apps den vollen Stand senden.
    if (!entry || entry.json !== JSON.stringify(state.question)) return sseAll(set, state);
    const compact = { ...state, question: null, slideRef: entry.ref };
    for (const client of set) sseSend(client, client.packReady === pack.id ? compact : state);
  });
}
function pushAll(s) {
  if (s.classScoring && !isSelf(s)) for (const [pid, clients] of s.studentClients) {
    if (clients.size) markClassTasks(s, s.participants.get(pid));
  }
  s.lastActivity = Date.now();
  pushTeacher(s);
  const batch = {};
  for (const pid of s.studentClients.keys()) pushStudent(s, pid, batch);
}

/** Start-Countdown im Warteraum (3D: danach öffnet sich das Tor zur ersten Frage) */
const LAUNCH_SEC = 10;
function stopLaunch(s) { clearTimeout(s._launchT); s._launchT = null; s.launchAt = 0; }
function armLaunch(s) {
  clearTimeout(s._launchT);
  s._launchT = setTimeout(() => { s._launchT = null; if (s.launchAt && s.phase === 'lobby') gotoQuestion(s, 0); }, Math.max(0, s.launchAt - Date.now()));
}

/**
 * 3D live: nach der Auflösung (Tore öffnen sich, Figuren jubeln) geht es nach einem dezenten 5-s-Countdown
 * von selbst zur nächsten Aufgabe – alle starten dort wieder im Gang. Nach der letzten Frage: Bestenliste.
 * Die Lehrkraft kann vorher weiterschalten oder anhalten (holdNext).
 */
const NEXT_HOLD_MS = Number(process.env.MS_NEXT_HOLD ?? 2500), NEXT_CD_MS = Number(process.env.MS_NEXT_CD ?? 5000);
function stopNext(s) { clearTimeout(s._nextT); s._nextT = null; s.nextAt = 0; }
const {planRoute} = require('./adventure-route');
const secondChance = require('./second-chance');
const commons = require('./commons');
const imageLibrary = require('./image-sources');
const chanceTimers = new WeakMap();
function chanceOwners(s) {
  return s.paces || (isSelf(s) ? [...s.participants.values()] : [s]);
}
function chanceOwner(s,p) {
  return s.paces ? s.paces[p.team] : isSelf(s) ? p : s;
}
function chanceMembers(s,owner) {
  if(s.paces) return [...s.participants.values()].filter(p=>s.paces[p.team]===owner);
  return owner===s ? [...s.participants.values()] : [owner];
}
function advanceLive(s) {
  if(s.index>=s.survey.questions.length-1) {
    if(!maybeArcade(s,{board:true})) {s.leaderboard=true;pushAll(s);}
  }
  else gotoQuestion(s,s.index+1);
}
function scheduleChance(s,owner) {
  const c=owner.chance;
  clearTimeout(chanceTimers.get(owner));
  if(!c || (c.closed && !c.nextAt)) return;
  const timer=setTimeout(()=>{
    if(owner.chance!==c || s.phase==='ended' || sessions.get(s.code)!==s) return;
    if(!c.closed) return resolveChance(s,owner);
    delete owner.chance;
    if(owner===s) advanceLive(s);
    else if(s.paces) updatePace(s,s.paces.indexOf(owner));
  },Math.max(1,(c.nextAt||c.deadline)-Date.now()));
  chanceTimers.set(owner,timer);
}
function beginChance(s,owner,index) {
  if(!s.world || s.host || !worldRoom(s.survey.questions[index])) return false;
  const automatic=(s.paces ? s.paceEvents : s.autoEvents!==false) && index>0 &&
    Math.random()<Number(process.env.MS_CHANCE_P ?? .12);
  const c=secondChance.create({s,owner,members:chanceMembers(s,owner),index,automatic,worldRoom,id,minSec:worldMinSec});
  if(!c) return false;
  if(owner===s) { stopNext(s); clearTimeout(s._rndT); s.wEvent=null; }
  scheduleChance(s,owner);
  pushAll(s);
  return true;
}
function resolveChance(s,owner) {
  const c=owner.chance;
  if(!c || c.closed) return;
  secondChance.settle(s,c,chanceMembers(s,owner),s.paces?owner:null,maxPoints);
  if(owner===s || s.paces) c.nextAt=Date.now()+NEXT_HOLD_MS+NEXT_CD_MS;
  scheduleChance(s,owner);
  pushAll(s);
}
function chanceAnswer(s,p,body,owner) {
  const c=owner.chance, q=s.survey.questions[c.pos];
  const points=pointsNow(s,q,c.deadline,c.total);
  const error=secondChance.record(c,q,p.id,body,permOf(s,p,q),points);
  if(error) return {error};
  if(c.eligible.every(pid=>c.attempts[pid] || !s.participants.has(pid))) resolveChance(s,owner);
  else pushAll(s);
  return {ok:true,state:studentState(s,p.id)};
}
function chanceView(s,c,st,p) {
  const q=s.survey.questions[c.pos];
  const copy={...q,id:c.id,title:'Zweite Chance · '+q.title,time:c.total/1000,readTime:0};
  Object.assign(st,{secondChance:true,phase:c.closed?'closed':'open',deadline:c.closed?0:c.deadline,
    deadlineTotal:c.total,startsAt:0,nextAt:c.nextAt||0,wEvent:null,shields:{key:'q'+c.id,list:[]}});
  if(!p) {
    st.questions=st.questions.slice();
    st.questions[s.index]=copy;
    st.showResults=c.closed;
    st.coopQ=null;
    st.results=results({...s,answers:new Map([[c.id,new Map(Object.entries(c.attempts))]])},copy);
    return st;
  }
  if(isSelf(s)) {
    const pos=selfPos(s,p);
    st.index=pos;
    st.self={step:selfStep(s,pos),steps:selfSteps(s).length,done:false,back:false};
  }
  const a=c.attempts[p.id], previous=answerOf(s,q,p.id);
  st.question=pubQ(s,copy);
  st.myAnswer=a?.value || null;
  st.spectator=!c.eligible.includes(p.id);
  st.protectedAnswer=!!previous?.correct && st.spectator;
  st.lockAnswers=true;
  if(c.closed) {
    st.myAnswer=(a || previous)?.value || null;
    st.reveal={correct:q.correct,wasCorrect:!!(a || previous)?.correct,points:a?.points||0};
    if(c.result) st.reveal.team=c.result;
  }
  return permState(s,p,q,st);
}

function armNext(s) {
  stopNext(s);
  const q = currentQ(s);
  if (!s.world || isSelf(s) || !scored(q) || q.during || q.at != null) return; // Video-Haltepunkte: weiter im Video per Hand
  const idx = s.index;
  s.nextAt = Date.now() + NEXT_HOLD_MS + NEXT_CD_MS;
  s._nextT = setTimeout(() => {
    s._nextT = null; s.nextAt = 0;
    if (s.index !== idx || s.phase !== 'closed' || s.leaderboard) return;
    if (beginChance(s,s,idx)) return;
    advanceLive(s);
  }, NEXT_HOLD_MS + NEXT_CD_MS);
}

/** Eigenständige Quizfrage: Haben alle aktiven (gerade verbundenen) Teilnehmenden geantwortet? Wer offline ist, wird nicht abgewartet. */
function allAnswered(s, q) {
  const ans = s.answers.get(q.id);
  if (!ans || !ans.size) return false;
  for (const pid of s.participants.keys()) if (!ans.has(pid) && s.studentClients.has(pid)) return false;
  return true;
}
/** Alle Aktiven haben geantwortet → automatisch auflösen (nicht im eigenen Tempo, nicht bei Fragen zur Folie, nicht im Teamspiel) */
function autoClose(s, ms = 600) {
  const q = currentQ(s);
  if (!scored(q) || q.during || isSelf(s) || isCoop(s, q) || s.phase !== 'open') return;
  setTimeout(() => { if (currentQ(s) === q && s.phase === 'open' && allAnswered(s, q)) closeQuestion(s); }, ms);
}

function closeQuestion(s) {
  clearTimeout(s.timer);
  s.timer = null;
  const wasOpen = s.phase === 'open';
  if (wasOpen) { s.phase = 'closed'; s.boardDone = false; } // neu gespielt: Rangliste wieder möglich
  const q = currentQ(s);
  if (q && q.type === 'content') { closeTasks(s); pushAll(s); return; } // Timer auf einer Folie: gestellte Fragen beenden
  if (scored(q)) { coopScore(s, q); s.revealed.add(q.id); }
  s.deadline = 0;
  if (wasOpen && !scored(q) && beginChance(s,s,s.index)) return;
  if (wasOpen) armNext(s);
  pushAll(s);
}

function gotoQuestion(s, index, pos, opts = {}) {
  if (s.test && index < 0 && s.survey.questions.length) index = 0; // Test: nie in den Warteraum
  if (s.miniPoll && s.index === index && s.phase === 'mini') return;
  if (s.arcadePlan && !opts.resumed && s.index>=0 && index<s.survey.questions.length) {
    const q=currentQ(s);
    const resumeVideo=q?.at!=null && opts.after===q.at && index<s.index;
    if ((index===nextLiveIndex(s) || resumeVideo) && maybeArcade(s,{index,pos,opts})) return;
  }
  leaveMiniPoll(s);
  clearTimeout(s.timer);
  clearTimeout(s._rndT);
  stopLaunch(s);
  stopNext(s);
  s.timer = null;
  if (s.leaderboard) boardSeen(s);
  s.leaderboard = false;
  s.boardGo = null; s.boardDone = false;
  s.step = int(opts.step, 0, 999, 0); // Aufzählung: zurückgeblättert = schon alle Punkte da, sonst von vorn
  s.deadline = 0;
  s.deadlineTotal = 0;
  s.startsAt = 0;
  // Teamspiel: eine offen verlassene Frage wird beim Weiterblättern gewertet
  const left = currentQ(s);
  if (left && left.type === 'content' && s.tk && s.tk.open.length) closeTasks(s); // Folie verlassen: offene Fragen zur Folie enden (Quiz aufgelöst)
  if (s.phase === 'open' && index !== s.index && (isCoop(s, left) || (s.classScoring && scored(left)))) { coopScore(s, left); s.revealed.add(left.id); }
  if (!s.startedAt && index >= 0) s.startedAt = Date.now();
  if (index < 0) { if (s.game && s.index >= 0) clearPadGame(s); s.index = -1; s.phase = 'lobby'; pushAll(s); return; }
  if (index >= s.survey.questions.length) index = s.survey.questions.length - 1;
  s.index = index;
  const q = currentQ(s);
  if (s.miniBreaks && Object.hasOwn(s.miniBreaks, q.id)) {
    if (s.coop && s.miniBreaks[q.id] === 'intro' && !isPadGame(q.mini)) s.survey.questions[index] = slotGame(shuffledGames(choiceGames(s, q.id))[0], q.id, q.sec); // inzwischen spielt die Klasse gemeinsam
    s.phase = 'mini';
    s.showResults = false;
    if (s.miniBreaks[q.id] === 'vote') {
      s.miniPoll = { qid: q.id, id: id(6), options: MiniGames.ballotOptions(choiceGames(s, q.id),crypto.randomInt),
        votes: {}, deadline: Date.now() + 10000 };
      armMiniPoll(s);
    }
    pushAll(s);
    return;
  }
  const already = s.answers.get(q.id);
  if (q.type === 'content') {
    // Folie: zugehörige Fragen starten erst, wenn der Host „Frage stellen“ drückt (auch beim Zurückblättern)
    freshTasks(s);
    s.phase = 'closed';
    s.showResults = true;
  } else if (q.type === 'video') {
    // Video läuft auf dem Beamer; pos = Stelle, an der es weitergeht (nach einer Frage)
    s.phase = 'closed';
    s.showResults = true;
    const p = Number(pos);
    s.videoPos = Number.isFinite(p) && p >= 0 ? Math.min(86400, p) : q.start || 0;
    // after = Haltepunkte bis hierhin sind erledigt (das Video startet zum Wiedereinstieg etwas früher)
    const a = Number(opts.after);
    s.videoAfter = Number.isFinite(a) && a >= s.videoPos ? Math.min(86400, a) : s.videoPos;
  } else if (q.during) {
    // Ergebnisfolie zu einer Frage, die schon während der Folie beantwortet wurde: erst die Frage,
    // Lösung bzw. Ergebnis kommt mit „Auflösen“ (control: reveal) – schon aufgelöst (Zurückblättern): gleich sichtbar
    s.phase = 'closed';
    s.showResults = s.revealed.has(q.id);
  } else if (scored(q) && already && already.size) {
    // beantwortetes Quiz (Zurückblättern)
    s.phase = 'closed';
    s.showResults = true;
    coopScore(s, q); s.revealed.add(q.id);
  } else {
    s.phase = 'open';
    // Teamspiel gilt für Fragen, die im Teamspiel geöffnet werden
    if (scored(q) && !partial(q) && s.coop && !isSelf(s)) s.coopQs.add(q.id); else s.coopQs.delete(q.id);
    delete s.coopRes[q.id];
    // Vorlauf: Lesezeit der Frage (5/7/10 s) bzw. Countdown beim Video-Stopp – erst danach sind
    // die Antworten zu sehen und der Quiz-Timer läuft. Beim erneuten Öffnen mit Antworten kein Vorlauf.
    // 3D live: keine eigene Lesezeit (die Frage steht im Raum an der Wand) – sie wird zur Antwortzeit addiert;
    // es bleibt nur die kurze Zeit, um vom Gang aus in den neuen Raum zu laufen, bevor die Tore aktiv werden
    const fresh = !(already && already.size);
    const rt = fresh ? q.readTime || 0 : 0;
    const read = !fresh ? 0 : s.world ? (worldRoom(q) ? WORLD_TRAVEL : 0) : rt;
    // Stopp im Video: Vor der Lesezeit steht 2,6 s lang die Ansage „Gleich kommt eine Frage“
    const ask = Number(opts.countdown) || 0;
    const lead = Math.max(0, Math.min(12.6, Math.max(Math.min(10, ask), ask && q.at != null && read ? read + 2.6 : read))) * 1000;
    const time = limitSec(s, q, s.world ? rt : 0) * 1000;
    if (lead) s.startsAt = Date.now() + lead;
    s.qStart = Date.now() + lead;
    s.deadline = time ? Date.now() + lead + time : 0;
    s.deadlineTotal = time;
    if (s.deadline) s.timer = setTimeout(() => closeQuestion(s), lead + time + LATE_MS);
    s.showResults = !scored(q);
    if (s.world && q.type !== 'content' && q.type !== 'video') scheduleRandomEvent(s, index, lead);
  }
  pushAll(s);
}

function submitAnswer(s, pid, raw) {
  const pace = s.paces && s.paces[s.participants.get(pid).team];
  if (pace && (s.phase !== 'open' || pace.result || pace.clip || raw.qid !== s.survey.questions[pace.pos]?.id))
    return { error: 'Diese Teamaufgabe ist nicht mehr offen.' };
  let q, deadline = s.deadline, total = s.deadlineTotal, selfStart = 0;
  const self = isSelf(s) && s.phase !== 'ended';
  if (self) {
    // Eigenes Tempo: nur die Frage, bei der die Person gerade ist
    const p = s.participants.get(pid);
    q = s.survey.questions[selfPos(s, p)];
    if (!q || q.type === 'content' || q.type === 'video' || (raw && raw.qid && String(raw.qid) !== q.id)) return { error: 'Diese Frage ist gerade nicht offen.' };
    selfTouch(s, p, q); // falls die Frage noch nie angezeigt wurde (Uhr startet jetzt)
    const t = selfTiming(s, p, q);
    if (t.startsAt && Date.now() < t.startsAt - 200) return { error: 'Gleich geht’s los …' };
    if (Date.now() < t.openAt - 200) return { error: 'Erst lesen, dann antworten.' };
    if (t.deadline && Date.now() > t.deadline + LATE_MS) return { error: 'Die Zeit ist abgelaufen.' };
    deadline = t.deadline; total = t.total;
    selfStart = (pace ? pace.since : p.seen[q.id]) + selfLead(q);
  } else {
    const open = openQuestions(s);
    q = raw && raw.qid ? open.find((x) => x.id === String(raw.qid)) : open[0];
    if (!q) return { error: 'Abstimmung ist gerade geschlossen.' };
    if (q.during) {
      const c = taskClock(s, q.id);
      if (c.deadline && Date.now() > c.deadline + LATE_MS) return { error: 'Die Zeit ist abgelaufen.' };
      if (c.deadline) { deadline = c.deadline; total = c.total; }
    }
    if (s.startsAt && Date.now() < s.startsAt - 200 && q === currentQ(s)) return { error: 'Gleich geht’s los …' };
  }
  const perm = self ? permOf(s, s.participants.get(pid), q) : null;
  if (perm && raw && raw.value != null) {
    const orig = (n) => { const k = Number(n); return Number.isInteger(k) && perm[k] != null ? perm[k] : -1; };
    raw = { ...raw, value: Array.isArray(raw.value) ? raw.value.map(orig) : orig(raw.value) };
  }
  if (!s.answers.has(q.id)) s.answers.set(q.id, new Map());
  const ans = s.answers.get(q.id);
  const prev = ans.get(pid);
  let v = raw && raw.value;
  if (q.mini && q.mini !== 'sprint') {
    if (v?.pass === true) v = [1];
    else if (MiniGames.solved(q, v?.moves)) v = [0];
    else return { error: 'Das Rätsel ist noch nicht gelöst.' };
  }
  // „Antworten ändern“ ausgeschaltet: einmal abgesendet bleibt es (Wortwolke/offene Frage: weitere Einträge gehen weiter,
  // Teamspiel: das Tor wechseln gehört zum Absprechen dazu)
  if (s.lockAnswers && prev && q.type !== 'wordcloud' && q.type !== 'open' && !isCoop(s, q)) return { error: 'Du hast schon geantwortet.' };

  if (q.mini === 'sprint') {
    const race = MiniGames.race(v?.times);
    if (!race || prev) return { error: 'Drei gültige Runden müssen zusammen eingereicht werden. Nur ein Versuch pro Person.' };
    const points = Math.round(maxPoints(q) * MiniGames.raceShare(race));
    ans.set(pid, { ...race, value: [race.hit ? 0 : 1], correct: race.hit, points, at: Date.now() });
    s.participants.get(pid).score += points;
    if (self) pushFinished(s);
    else autoClose(s);
  } else if (partial(q)) {
    if (prev) return { error: 'Du hast schon geantwortet.' };
    const g = gradeParts(q, v);
    if (g.error) return g;
    const secs = self ? Math.max(0, Date.now() - selfStart) / 1000 : undefined;
    // Punkte anteilig je richtigem Teil (sinkt mit der Zeit wie beim Quiz)
    const points = g.share && (!pace || s.paceAvg) ? Math.round(pointsNow(s, q, deadline, total) * g.share) : 0;
    ans.set(pid, { ...g, points, at: Date.now(), ...(self ? { secs: Math.round(secs * 10) / 10 } : {}) });
    if (self && (!pace || s.paceAvg)) pushFinished(s);
    s.participants.get(pid).score += points;
    if (!self) autoClose(s);
  } else if (q.type === 'choice' || q.type === 'quiz') {
    let list = (Array.isArray(v) ? v : [v]).map((n) => int(n, 0, q.options.length - 1, -1)).filter((n) => n >= 0);
    list = [...new Set(list)];
    if (!(q.type === 'choice' && q.multi)) list = list.slice(0, 1);
    if (!list.length) return { error: 'Bitte eine Antwort wählen.' };
    if (q.type === 'quiz' && pace && !s.paceAvg) {
      ans.set(pid, { value: list, correct: q.correct.includes(list[0]), points: 0, at: Date.now() });
    } else if (q.type === 'quiz' && isCoop(s, q) && s.classScoring) {
      if (prev?.value[0] !== list[0]) {
        const correct = q.correct.includes(list[0]);
        const points = correct ? pointsNow(s, q, deadline, total) : 0;
        s.participants.get(pid).score += points - (prev?.points || 0);
        ans.set(pid, { value: list, correct, points, at: Date.now() });
        coopPush(s);
      }
    } else if (q.type === 'quiz' && isCoop(s, q)) {
      // Teamspiel: Tor wechseln erlaubt (absprechen!), Punkte erst beim Auflösen; kein Auto-Auflösen
      ans.set(pid, { value: list, correct: q.correct.includes(list[0]), points: 0, at: Date.now() });
      coopPush(s);
    } else if (q.type === 'quiz') {
      if (prev) return { error: 'Du hast schon geantwortet.' };
      const correct = q.correct.includes(list[0]);
      let points = 0;
      // Eigenes Tempo: gemessen ab dem ersten Anzeigen der Frage (nach der Lesezeit) – Überspringen hält die Uhr nicht an
      const secs = self ? Math.max(0, Date.now() - selfStart) / 1000 : undefined;
      if (correct) points = pointsNow(s, q, deadline, total);
      ans.set(pid, { value: list, correct, points, at: Date.now(), ...(self ? { secs: Math.round(secs * 10) / 10 } : {}) });
      if (self) pushFinished(s);
      s.participants.get(pid).score += points;
      // Alle Aktiven haben geantwortet → automatisch auflösen (nur bei eigenständigen Quizfragen)
      if (!self) autoClose(s);
    } else {
      ans.set(pid, { value: list, at: Date.now() });
    }
  } else if (q.type === 'scale' && q.statements) {
    // ein Wert je Aussage (Schieberegler), alle auf derselben Skala
    if (!Array.isArray(v) || v.length !== q.statements.length) return { error: 'Bitte jede Aussage bewerten.' };
    const vals = v.map((x) => (typeof x === 'number' || (typeof x === 'string' && x.trim() !== '') ? Number(x) : NaN));
    if (vals.some((x) => !Number.isInteger(x) || x < q.min || x > q.max)) return { error: 'Ungültiger Wert.' };
    ans.set(pid, { value: vals, at: Date.now() });
  } else if (q.type === 'scale') {
    const n = int(v, q.min, q.max, null);
    if (n == null) return { error: 'Ungültiger Wert.' };
    ans.set(pid, { value: n, at: Date.now() });
  } else if (q.type === 'estimate' && !scored(q)) {
    // Schätzfrage ohne Wertung: wie eine Skala – Schätzung darf geändert werden
    const n = Number(String(v == null ? '' : v).replace(',', '.'));
    if (!Number.isFinite(n)) return { error: 'Bitte eine Zahl eingeben.' };
    const f = 10 ** (q.decimals || 0);
    ans.set(pid, { value: Math.round(Math.max(q.min, Math.min(q.max, n)) * f) / f, at: Date.now() });
  } else if (q.type === 'estimate') {
    const coop = isCoop(s, q) || (!!pace && !s.paceAvg);
    if (prev && !coop) return { error: 'Du hast schon geschätzt.' };
    let n = Number(String(v == null ? '' : v).replace(',', '.'));
    if (!Number.isFinite(n)) return { error: 'Bitte eine Zahl eingeben.' };
    const f = 10 ** (q.decimals || 0);
    n = Math.round(Math.max(q.min, Math.min(q.max, n)) * f) / f;
    if (coop && s.classScoring) {
      if (prev?.value === n) return { ok: true, state: studentState(s, pid) };
      s.participants.get(pid).score -= prev?.points || 0;
      coopPush(s);
    } else if (coop) {
      // Teamspiel: Schätzung änderbar, gewertet wird der Median aller beim Auflösen
      ans.set(pid, { value: n, correct: estBull(q, n), points: 0, at: Date.now() });
      if (pace) updatePace(s, s.participants.get(pid).team);
      else coopPush(s);
      s.lastActivity = Date.now();
      pushTeacher(s);
      return { ok: true, state: studentState(s, pid) };
    }
    const secs = self ? Math.max(0, Date.now() - selfStart) / 1000 : undefined;
    const points = estPoints(q, n, pointsNow(s, q, deadline, total));
    ans.set(pid, { value: n, correct: estBull(q, n), points, at: Date.now(), ...(self ? { secs: Math.round(secs * 10) / 10 } : {}) });
    if (self) pushFinished(s);
    s.participants.get(pid).score += points;
    if (!self) autoClose(s);
  } else if (q.type === 'ranking') {
    const list = (Array.isArray(v) ? v : []).map((n) => int(n, 0, q.options.length - 1, -1));
    if (list.length !== q.options.length || new Set(list).size !== list.length || list.includes(-1)) return { error: 'Bitte alle Optionen sortieren.' };
    ans.set(pid, { value: list, at: Date.now() });
  } else if (q.type === 'wordcloud') {
    // ein Begriff oder mehrere auf einmal (je Feld einer, leere Felder zählen nicht)
    const list = (Array.isArray(v) ? v.slice(0, q.maxEntries) : [v]).map((x) => str(x, 40)).filter(Boolean);
    if (!list.length) return { error: 'Bitte ein Wort eingeben.' };
    const words = prev ? prev.value : [];
    // ohne „Mehrfach senden“: insgesamt höchstens maxEntries; mit: je Absenden maxEntries (Obergrenze gegen Spam)
    const room = (q.repeat ? WC_REPEAT_MAX : q.maxEntries) - words.length;
    if (room <= 0) return { error: 'Maximale Anzahl erreicht.' };
    words.push(...list.slice(0, room));
    ans.set(pid, { value: words, at: Date.now() });
  } else if (q.type === 'open') {
    const t = str(v, 500);
    if (!t) return { error: 'Bitte etwas eingeben.' };
    const list = prev ? prev.value : [];
    if (list.length >= q.maxEntries) return { error: 'Maximale Anzahl erreicht.' };
    list.push({ text: t, at: Date.now(), k: id(3) });
    ans.set(pid, { value: list, at: Date.now() });
  } else {
    return { error: 'Hier gibt es nichts zu beantworten.' };
  }
  if (GUARD && self && !pace && !prev) { // kurz die Rückmeldung ansehen, bevor es weitergeht (im Team steht sie ohnehin 5,5 s)
    const p = s.participants.get(pid), ms = scored(q) && selfSteps(s).at(-1) !== selfPos(s, p) ? lockMs(q) : 0;
    if (ms) p.hold = { qid: q.id, to: Date.now() + ms }; else delete p.hold;
  }
  s.lastActivity = Date.now();
  pushTeacher(s);
  if (pace) updatePace(s, s.participants.get(pid).team);
  if (s.world && q.type === 'wordcloud' && !self) pushStudentsSoon(s); // Brunnen bei allen wachsen lassen
  return { ok: true, state: studentState(s, pid) };
}
/** alle Handys gebündelt aktualisieren (z. B. neue Wörter im Runen-Brunnen; 30 Klicks/s → 2 Updates/s) */
function pushStudentsSoon(s) {
  if (s._sTimer) return;
  s._sTimer = setTimeout(() => { s._sTimer = null; const batch = {}; for (const pid of s.studentClients.keys()) pushStudent(s, pid, batch); }, 500);
}

// ---------------------------------------------------------------- Sicherung über Neustarts
// Live-Sitzungen werden regelmäßig in data/sessions.json gesichert, damit ein Server-Neustart
// (Update, Absturz, Neustart des Servers) keine laufende Unterrichtsstunde abbricht.
const SESS_FILE = path.join(DATA, 'sessions.json');
function snapshotSessions() {
  if (SESSION_ONLY) return;
  const list = [...sessions.values()].filter(s => !s.ephemeral && !s.noKeep).map((s) => ({
    code: s.code, teacherId: s.teacherId, words: s.words, ...(s.lang ? { lang: s.lang } : {}), survey: s.survey, index: s.index, phase: s.phase,
    showResults: s.showResults, leaderboard: s.leaderboard, deadline: s.deadline, qStart: s.qStart,
    lastActivity: s.lastActivity, createdAt: s.createdAt, startedAt: s.startedAt, videoPos: s.videoPos, videoAfter: s.videoAfter, step: s.step || 0, startsAt: s.startsAt, launchAt: s.launchAt || 0, deadlineTotal: s.deadlineTotal, remoteKey: s.remoteKey, mode: s.mode, world: !!s.world, secret: !!s.secret, autoEvents: s.autoEvents !== false, ...(s.shuffle === false ? { shuffle: false } : {}), ...(s.name ? { name: s.name } : {}), ...(s.test ? { test: true } : {}),
    classScoring: s.classScoring, coop: !!s.coop, coopQs: [...s.coopQs], coopRes: s.coopRes, teams: s.teams || 0,
    ...(s.deckId ? { deckId: s.deckId } : {}), layout: s.layout, ...(s.control ? { control: s.control } : {}), route:s.route, paces: s.paces, ...(s.paceAvg ? { paceAvg: true } : {}), lockAnswers: !!s.lockAnswers, ...(s.noGate ? { noGate: true } : {}), ...(s.full ? { full: true } : {}), ...(s.errors ? { errors: true } : {}),
    chance:s.chance, chancePending:s.chancePending, paceEvents:s.paceEvents, miniBreaks:s.miniBreaks, miniOptions:s.miniOptions, miniPoll:s.miniPoll,
    game:s.game, arcadePlan:s.arcadePlan, arcadeSeen:s.arcadeSeen, arcadeWait:s.arcadeWait, boardGo:s.boardGo, boardDone:s.boardDone, boardNo:s.boardNo, boardClass:s.boardClass, ...(s.arcade?.automatic || s.arcade?.slot ? {arcade:s.arcade,arcadeNext:s.arcadeNext} : {}),
    revealed: [...s.revealed], ...(s.tk ? { tk: s.tk } : {}), qa: s.qa, qaShown: s.qaShown, ...(s.qaOff ? { qaOff: true } : {}), ...(s.qaAnon ? { qaAnon: true } : {}), ...(s.reactOff ? { reactOff: true } : {}), ...(s.hostImages ? { hostImages: true } : {}), ...(s.fullSlides ? { fullSlides: true } : {}), ...(s.noSlides ? { noSlides: true } : {}), ...(s.answersOnly ? { answersOnly: true } : {}), ...(s.boardEach ? { boardEach: true } : {}), ...(s.boardBase ? { boardBase: s.boardBase } : {}), ...(s.groups ? { groups: s.groups } : {}), ...(s.handouts && s.handouts.some(hoKeep) ? { handouts: s.handouts.filter(hoKeep) } : {}), ...(s.method ? { method: s.method } : {}), ...(s.banned ? { banned: s.banned } : {}), ...(s.qaMuted?.length ? { qaMuted: s.qaMuted } : {}), ...(s.fixedNames ? { fixedNames: s.fixedNames } : {}),
    participants: [...s.participants.values()],
    answers: [...s.answers].map(([qid, m]) => [qid, [...m]]),
  }));
  try { writeJson(SESS_FILE, { savedAt: Date.now(), sessions: list }, { sync: false }); } catch (e) { console.error('Sicherung fehlgeschlagen:', e.message); }
}
function restoreSessions() {
  const snap = readJson(SESS_FILE, null, { lenient: true });
  if (!snap || !Array.isArray(snap.sessions)) return;
  let n = 0;
  for (const d of snap.sessions) {
    if (Date.now() - d.lastActivity > 6 * 3600e3 || sessions.has(d.code)) continue;
    const s = {
      ...d,
      participants: new Map(d.participants.map((p) => [p.id, p])),
      answers: new Map(d.answers.map(([qid, arr]) => [qid, new Map(arr)])),
      timer: null, teacherClients: new Set(), studentClients: new Map(),
      revealed: new Set(d.revealed || []), qa: d.qa || [], qaShown: d.qaShown || null,
      coop: !!d.coop, coopQs: new Set(d.coopQs || []), coopRes: d.coopRes && typeof d.coopRes === 'object' ? d.coopRes : {},
      remoteKey: d.remoteKey || id(12), mode: d.mode === 'self' ? 'self' : 'live',
      survey: cleanSurvey(d.survey, !!d.miniBreaks),
    };
    { const q = currentQ(s); if (q && q.type === 'content' && s.phase === 'open' && !(s.tk && s.tk.open && s.tk.open.length)) s.phase = 'closed'; } // ältere Sicherung: Fragen zur Folie neu stellen
    if (s.tk && Array.isArray(s.tk.open)) { const tk = slideTasks(s); for (const k of Object.keys(tk.dl)) { if (!tk.open.includes(k)) delete tk.dl[k]; else if (tk.dl[k][0] + LATE_MS <= Date.now()) closeTasks(s, [k]); else armTask(s, k); } }
    if (s.launchAt && s.phase === 'lobby') { if (s.launchAt < Date.now() + 1000) s.launchAt = Date.now() + 1000; armLaunch(s); } else s.launchAt = 0;
    if (s.phase === 'open' && s.deadline) {
      const left = s.deadline - Date.now();
      if (left <= 0) { s.phase = 'closed'; s.deadline = 0; const q = currentQ(s); if (scored(q)) { coopScore(s, q); s.revealed.add(q.id); } }
      else s.timer = setTimeout(() => closeQuestion(s), left + LATE_MS);
    }
    sessions.set(s.code, s);
    if((s.arcade?.automatic || s.arcade?.slot) && s.phase!=='ended') armArcade(s);
    if (s.phase === 'mini' && s.miniPoll) armMiniPoll(s);
    for(const owner of chanceOwners(s)) if(owner.chance) scheduleChance(s,owner);
    if (s.paces && s.phase === 'open') {
      for (const p of s.participants.values()) p.offlineAt = Date.now();
      s.paces.forEach((_, i) => updatePace(s, i));
    }
    n++;
  }
  if (n) console.log(`${n} laufende Sitzung(en) wiederhergestellt.`);
}
if (!SESSION_ONLY) restoreSessions();
let lastSnap = '';
if (!SESSION_ONLY) setInterval(() => {
  // nur schreiben, wenn sich etwas geändert hat
  const sig = [...sessions.values()].map((s) => s.code + ':' + s.lastActivity).join(',');
  if (sig !== lastSnap) { lastSnap = sig; snapshotSessions(); }
}, 5e3).unref();
function shutdown(sig) {
  announcement?.kill();
  if (SESSION_ONLY) process.exit(0);
  console.log(`${sig} empfangen – sichere Sitzungen und beende.`);
  snapshotSessions();
  league.save();
  if (metrics) metrics.save();
  process.exit(0);
}
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));

// ---------------------------------------------------------------- Ergebnis-Archiv
// Beim Beenden werden die Ergebnisse (ohne Namen der Schüler) beim Lehrer gespeichert –
// zum Herunterladen (PDF/Excel), danach werden sie automatisch gelöscht. Wie lange, legt die Organisation fest, höchstens config.resultDays (orgs.js, keepDays).
// Die Frist steht am Ergebnis (keep): Wird die Dauer später verlängert, bleibt es beim angekündigten Termin.
const DAY_MS = 24 * 3600e3;
/** So lange bleiben Ergebnisse dieses Kontos nach dem Ende (0 = nichts speichern) */
const keepMs = (tid) => (orgs ? orgs.keepDays(tid) : 2) * DAY_MS;
const resultUntil = (r) => r.keep ?? (r.endedAt || r.createdAt || 0) + DAY_MS; // ohne keep: gespeichert, als noch 24 Stunden galten
const resultsFile = (tid) => path.join(DATA, 'results', tid.replace(/[^a-z0-9]/gi, '') + '.json');
if (!SESSION_ONLY) fs.mkdirSync(path.join(DATA, 'results'), { recursive: true });
const fresh = (r, now = Date.now()) => resultUntil(r) > now;
/** Ergebnisse einer Lehrkraft – abgelaufene werden dabei gleich gelöscht */
function teacherResults(tid) {
  const f = resultsFile(tid);
  const all = readJson(f, [], { lenient: true });
  const keep = all.filter((r) => fresh(r));
  if (keep.length !== all.length) {
    if (keep.length) writeJson(f, keep); else { try { fs.unlinkSync(f); } catch { /* weg */ } }
  }
  return keep;
}
function purgeResults() {
  let files = [];
  try { files = fs.readdirSync(path.join(DATA, 'results')).filter((f) => f.endsWith('.json')); } catch { /* leer */ }
  for (const f of files) { try { teacherResults(f.slice(0, -5)); } catch { /* gerade nicht lesbar: beim nächsten Mal */ } }
}
/** Die Organisation hat die Speicherdauer verkürzt: Das gilt auch für schon Gespeichertes */
function trimResults() {
  for (const tid of Object.keys(teachers)) {
    const f = resultsFile(tid);
    if (!fs.existsSync(f)) continue;
    const all = teacherResults(tid), ms = keepMs(tid), late = (r) => (r.endedAt || r.createdAt) + ms;
    if (all.some((r) => resultUntil(r) > late(r))) { writeJson(f, all.map((r) => ({ ...r, keep: Math.min(resultUntil(r), late(r)) }))); teacherResults(tid); }
  }
  for (const s of [...sessions.values()]) if (s.phase === 'ended' && !s.ephemeral && !s.test && !keepMs(s.teacherId)) { s.noKeep = true; pushAll(s); letGo(s); }
  league.trim();
}
if (!SESSION_ONLY) setTimeout(() => { if (config.resultDays != null) trimResults(); purgeResults(); }, 5e3).unref(); // die Einstellung des Servers kann kürzer geworden sein
if (!SESSION_ONLY) setInterval(purgeResults, 10 * 60e3).unref();
// ---- Speicher je Lehrkraft: Bilder und Material ihrer Präsentationen und Favoriten (jede Datei einmal gezählt)
// Schnell auch bei vielen Konten: Ergebnis je Konto gemerkt, neu gezählt nur, wenn sich dessen Dateien geändert haben;
// Dateigrößen gemerkt (Dateinamen sind Prüfsummen, der Inhalt ändert sich also nie).
const MB = 1024 * 1024;
const QUOTA_DEFAULT_MB = 1024; // 1 GB, Admin kann es ändern (für alle und je Konto)
const FILE_RE = /[a-f0-9]{24}\.[a-z0-9]{1,5}/g;
const sizeCache = new Map();
const usageCache = new Map(); // tid → { sig, bytes, files }
function fileSize(name) {
  if (sizeCache.has(name)) return sizeCache.get(name);
  let n = 0;
  for (const dir of [MEDIA, MATERIAL]) { try { n = fs.statSync(path.join(dir, name)).size; break; } catch { /* nicht hier */ } }
  if (n) sizeCache.set(name, n);
  return n;
}
const statSig = (f) => { try { const s = fs.statSync(f); return s.mtimeMs + ':' + s.size; } catch { return '-'; } };
/** belegter Speicher eines Kontos in Bytes */
function usageOf(tid) {
  const files = [surveyFile(tid), favFile(tid)];
  const sig = files.map(statSig).join('|');
  const c = usageCache.get(tid);
  if (c && c.sig === sig) return c;
  const names = new Set();
  let surveys = 0;
  files.forEach((f, i) => {
    let txt = '';
    try { txt = fs.readFileSync(f, 'utf8'); } catch { return; } // keine Datei
    for (const m of txt.match(FILE_RE) || []) names.add(m);
    if (!i) { try { surveys = Object.keys(JSON.parse(txt)).length; } catch { /* kaputt */ } }
  });
  let bytes = 0;
  for (const n of names) bytes += fileSize(n);
  const out = { sig, bytes, files: names.size, names, surveys };
  usageCache.set(tid, out);
  return out;
}
/** Kontingent in Bytes (0 = unbegrenzt): eigenes des Kontos, sonst das der Schule */
function quotaOf(t) {
  const mb = t && Number.isFinite(t.quotaMB) ? t.quotaMB : Number.isFinite(config.storageQuotaMB) ? config.storageQuotaMB : QUOTA_DEFAULT_MB;
  return mb > 0 ? mb * MB : 0;
}
const storageOf = (t) => { const u = usageOf(t.id); return { used: u.bytes, quota: quotaOf(t) }; };
/** Passt eine neue Datei (Name, Größe) noch ins Kontingent? Sonst Fehler 413 mit verständlicher Meldung */
function checkQuota(t, name, size) {
  if (!t) return;
  const q = quotaOf(t);
  if (!q) return;
  const u = usageOf(t.id);
  if (u.names.has(name)) return; // schon in einer eigenen Präsentation → zählt nicht doppelt
  if (u.bytes + size > q) {
    throw httpError(413, `Dein Speicher ist voll: ${fmtBytes(u.bytes)} von ${fmtBytes(q)} belegt, die Datei braucht ${fmtBytes(size)}. `
      + 'Lösche nicht mehr benötigte Präsentationen, Bilder oder Materialien – oder bitte eine Admin um mehr Speicher.');
  }
}
/** Dateien hochladen (Material, in der Sitzung teilen): Admin kann es für die Schule oder je Konto sperren – dann gehen nur Links */
const filesAllowed = (t) => !config.fileUploadsOff && !(t && t.fileUploadsOff);
/*
 * Zusammenarbeit (Kolleg:innen-Liste, Teilen, Links, gemeinsam bearbeiten) nur innerhalb gemeinsamer Organisationen.
 * Isoliert = in keiner Organisation: QuizE allein nutzen (auch Gruppenordner), aber mit niemandem teilen. Siehe orgs.js.
 */
const isIsolated = (t) => !!t && !orgs.of(t.id).length;
// Konten lokaler Organisationen haben auf dem Server nichts, was sich teilen ließe
const canTeam = (a, b) => !!a && !!b && (a.id === b.id || (orgs.share(a.id, b.id) && !localOrgs.on(a.id) && !localOrgs.on(b.id)));
/** Dateien in dieser Sitzung? Gast-Sitzungen: nie, lokale Organisationen: ja, sie bleiben im Arbeitsspeicher */
const filesFor = (s) => (!s.ephemeral || !!s.local) && filesAllowed(teachers[s.teacherId]);
const FILES_OFF = 'Das Hochladen von Dateien ist ‹an deiner Schule› bzw. für dein Konto ausgeschaltet – teilen kannst du Links.';
const fmtBytes = (b) => (b >= 1024 * MB ? `${(b / 1024 / MB).toFixed(1).replace('.', ',').replace(',0', '')} GB` : b >= MB ? `${Math.round(b / MB)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`);

// Nicht mehr verwendete Bilder und Material-Dateien löschen (Schonfrist 24 h, z. B. für gerade hochgeladene, noch nicht gespeicherte)
/** gone: Namen, die gerade mit einem Konto gelöscht wurden – sie warten nicht den einen Tag ab, der frisch Hochgeladenes schützt */
function gcMedia(gone = null) {
  const used = new Set();
  const scan = (txt) => { for (const m of String(txt).match(/[a-f0-9]{24}\.[a-z0-9]{1,5}/g) || []) used.add(m); };
  for (const dir of ['surveys', 'shares', 'results', 'invites', 'favorites', 'kibilder']) {
    let files = [];
    try { files = fs.readdirSync(path.join(DATA, dir)); } catch { /* leer */ }
    for (const f of files) {
      try {
        const txt = fs.readFileSync(path.join(DATA, dir, f), 'utf8');
        // Bilder-Ablage: abgelaufene Einträge zählen nicht mehr
        const json = JSON.parse(txt);
        scan(dir === 'kibilder' ? JSON.stringify((json || []).filter((x) => x && Date.now() - x.at < KIIMG_TTL)) : txt);
      } catch (e) {
        if (e.code === 'ENOENT' || f.endsWith('.tmp') || f.endsWith('.defekt')) continue;
        console.error(`Ungenutzte Dateien nicht gelöscht: ${dir}/${f} ist nicht lesbar.`); // ihre Bilder wären sonst weg
        return;
      }
    }
  }
  if (konten.locked.size) return; // Logo einer gesperrten Organisation unbekannt → lieber nichts löschen
  scan(JSON.stringify(konten.orgs)); // Logos der Organisationen
  for (const s of sessions.values()) scan(JSON.stringify(s.survey));
  if (league.media) scan(league.media()); // Tabellen-Spiele, auch beendete: lassen sich wieder öffnen
  let removed = 0;
  for (const dir of [MEDIA, MATERIAL]) for (const f of fs.readdirSync(dir)) {
    if (used.has(f)) continue;
    try {
      const p = path.join(dir, f);
      if (gone?.has(f) || Date.now() - fs.statSync(p).mtimeMs > 24 * 3600e3) { fs.unlinkSync(p); sizeCache.delete(f); removed++; }
    } catch { /* egal */ }
  }
  // Vorschaubilder gelöschter Bilder
  let dirs = [];
  try { dirs = fs.readdirSync(THUMBS); } catch { /* noch keine */ }
  for (const d of dirs) {
    try { for (const f of fs.readdirSync(path.join(THUMBS, d))) if (!fs.existsSync(path.join(MEDIA, f))) fs.unlinkSync(path.join(THUMBS, d, f)); } catch { /* egal */ }
  }
  if (removed) console.log(`${removed} ungenutzte Dateien gelöscht.`);
}
if (!SESSION_ONLY) setTimeout(() => gcMedia(), 60e3).unref();
if (!SESSION_ONLY) setInterval(() => gcMedia(), 12 * 3600e3).unref();

/** Arbeitsformen fürs Werkzeug „Arbeitsform“ (Symbole und Namen: public/shared.js, METHODS) */
const METHODS = ['einzel', 'partner', 'gruppe', 'plenum', 'kreis', 'vortrag', 'still', 'lesen', 'frei', 'woche', 'stationen', 'recherche', 'experiment', 'pause'];
/** Bezeichnung einer Sitzung für Archiv und Export: Name (z. B. „Klasse 5e“) · Präsentation · Stufe · Gruppe */
const sessLabel = (s) => [s.name, s.survey.title, s.level != null ? LEVEL_NAMES[s.level] : '', s.group].filter(Boolean).join(' · ');
function archiveResults(s) {
  if ((s.ephemeral && !s.local) || s.test || SESSION_ONLY || !keepMs(s.teacherId)) return; // test: Testsitzung aus dem Startdialog
  // Lokale Organisation: Das Ergebnis holt die App ab, auf der Platte landet es nie
  try { if (s.local) { if (!s.boxed) localOrgs.putResult(s.teacherId, resultRecord(s), s.images); s.boxed = true; } else addResults(s); } catch (e) { console.error('Ergebnisse nicht gespeichert:', e.message); } // läuft auch über Timer: darf den Server nicht beenden
}
function addResults(s) {
  const all = teacherResults(s.teacherId);
  if (all.some((r) => r.code === s.code && r.createdAt === s.createdAt)) return;
  all.unshift(resultRecord(s));
  writeJson(resultsFile(s.teacherId), all.slice(0, 300));
}
function resultRecord(s) {
  return {
    id: id(6), code: s.code, createdAt: s.createdAt, endedAt: Date.now(), keep: Date.now() + keepMs(s.teacherId), title: sessLabel(s), ...(s.name ? { name: s.name, survey: s.survey.title } : {}), theme: s.survey.theme, design: s.survey.design || null,
    participants: s.participants.size,
    ...(s.survey.outline ? { outline: s.survey.outline } : {}),
    ...(s.classScoring ? { classScore: classStats(s, true, true) } : {}),
    questions: s.survey.questions.map((q) => ({ ...q, results: results(s, q, true) })),
    qa: s.qa.map((x) => x.text),
    ...errsKept(s), // Rangliste ohne Namen
  };
}

// Aufräumen: beendete Sitzungen nach 15 min, inaktive nach 6 h
setInterval(() => {
  const now = Date.now();
  for (const [code, s] of sessions) {
    const idle = now - s.lastActivity;
    if (s.ephemeral && !s.local && (now - s.createdAt > 6 * 3600e3 || (!s.teacherClients.size && now - (s.noHostSince ||= now) > 10 * 60e3))) {
      endLiveSession(s);
      continue;
    }
    if (s.ephemeral && s.teacherClients.size) s.noHostSince = 0;
    // Testsitzung ohne Verbindung (Tab geschlossen): nach 10 Minuten beenden, sonst zählt sie weiter zu den laufenden
    if (s.test && (!s.ephemeral || s.local) && s.phase !== 'ended') {
      if (s.teacherClients.size || s.studentClients.size) s.idleSince = 0;
      else if (now - (s.idleSince ||= now) > 10 * 60e3) { endLiveSession(s); continue; }
    }
    // Läuft unabhängig vom Host: solange noch jemand verbunden ist (z. B. Stillarbeit im eigenen Tempo), bleibt die Sitzung offen (max. 2 Tage)
    const inUse = s.phase !== 'ended' && (s.teacherClients.size || s.studentClients.size) && now - s.createdAt < 48 * 3600e3;
    if ((s.phase === 'ended' && idle > 15 * 60e3) || (idle > 6 * 3600e3 && !inUse)) {
      if (s.phase !== 'ended' && s.answers.size) archiveResults(s); // vergessene Sitzung: Ergebnisse trotzdem sichern
      gate.close(s);
      for (const r of s.teacherClients) r.end();
      for (const set of s.studentClients.values()) for (const r of set) r.end();
      clearTimeout(s.timer); clearSelfTimers(s); stopNext(s);
      sessions.delete(code); // geteilte Dateien (nur im RAM) gehen mit der Sitzung
    }
  }
  codes.prune((code) => codeStart(code) != null);
  for (const [k, h] of hits) if (now - h.t > HITS_KEEP) hits.delete(k); // sonst wächst der Speicher mit jeder neuen E-Mail/IP
}, 60e3).unref();

// Keep-alive für Proxies (nginx schließt sonst nach 60 s). Als echtes Ereignis „ping“ (nicht nur Kommentar),
// damit der Browser eine stumm abgerissene Verbindung (WLAN-Wechsel, Standby, Router) bemerkt und neu verbindet.
const SSE_PING = 'event: ping\ndata: 1\n\n';
setInterval(() => {
  for (const s of sessions.values()) {
    for (const r of s.teacherClients) r.write(SSE_PING);
    for (const r of gate.clients(s)) r.write(SSE_PING);
    for (const set of s.studentClients.values()) for (const r of set) r.write(SSE_PING);
  }
  collab?.ping();
}, 25e3).unref();

// ---------------------------------------------------------------- HTTP
/** Bezeichnungen (public/words.js): Art der Organisation eines Kontos; ohne Konto die der Plattform */
/** Standardsprache: Konto tid bzw. Plattform (orgs.js); Session-Server und erster Start: config.language */
const langOf = (tid) => (SESSION_ONLY || !orgs ? Langs.clean(config.language) : tid ? orgs.langFor(tid) : orgs.platformLang());
/** Beim Start festgelegte Sprache einer Sitzung oder eines Tabellen-Spiels: gilt für Host und Teilnehmende, auch vor der eigenen Wahl am Gerät */
const fixedLang = (code) => Langs.known(sessions.get(code)?.lang || league.langOf?.(code));
/** Sprache einer Sitzung, eines Tabellen-Spiels oder einer Sammlung: festgelegt oder Standard; unbekannter Code: null */
function codeLang(code) {
  const fixed = fixedLang(code);
  if (fixed) return fixed;
  const s = sessions.get(code), host = s?.teacherId || league.hostOf?.(code) || collect.hostOf?.(code);
  return s?.guestOrg ? orgs.langOf(orgs.get(s.guestOrg)) : s || host ? langOf(host) : null;
}
const wordsOf = (tid) => (SESSION_ONLY || !orgs ? 'other' : tid ? orgs.wordsOf(tid) : orgs.platformWords());
function send(res, status, obj) {
  // Fehlertexte mit ‹Lehrkraft› usw.: res._words = Art, sonst nach dem angemeldeten Konto (res._tid)
  if (obj && typeof obj.error === 'string' && (obj.error.includes('‹') || (res._lang || 'de') !== 'de')) obj = { ...obj, error: Words.text(Langs.message(obj.error, res._lang || 'de'), res._words || wordsOf(res._tid)) };
  const body = JSON.stringify(obj);
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(body);
}
const BODY_MAX = 512 * 1024;
function readBody(req, limit = BODY_MAX) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (c) => {
      size += c.length;
      if (size > limit) { reject(Object.assign(new Error('Zu groß'), { status: 413 })); req.destroy(); return; }
      chunks.push(c);
    });
    req.on('end', () => {
      if (!size) return resolve({});
      try { const v = JSON.parse(Buffer.concat(chunks).toString('utf8')); resolve(v && typeof v === 'object' ? v : {}); /* null, Zahl, Text: wie leer */ } catch { reject(Object.assign(new Error('Ungültiges JSON'), { status: 400 })); }
    });
    req.on('error', reject);
  });
}

const MIME = {
  '.mp4': 'video/mp4', '.jpg': 'image/jpeg',
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.json': 'application/json',
  '.gif': 'image/gif', '.mp3': 'audio/mpeg', '.webp': 'image/webp', '.webmanifest': 'application/manifest+json', '.woff2': 'font/woff2', '.mjs': 'text/javascript; charset=utf-8', '.md': 'text/markdown; charset=utf-8', '.txt': 'text/plain; charset=utf-8',
};
const PAGES = { '/': 'index.html', '/teacher': 'teacher.html', '/import': 'teacher.html', '/datenschutz': 'datenschutz.html', '/nutzungsbedingungen': 'nutzungsbedingungen.html' };

// Statische Dateien: mit ETag (304), gzip und Brotli, im RAM zwischengespeichert
const staticCache = new Map();
const PlayerVersion = require('./player-version');
const { ASSET_RE, fileHash } = PlayerVersion;
/** Adresszusatz ?v= einer Datei: Inhalt und bei Skripten die Sprache */
const fileVersion = (file, lang) => fileHash(file) + (lang === 'de' || !file.endsWith('.js') ? '' : '-' + Langs.version(lang));
let assetV = { at: 0, all: '', player: '' }, partsV = { at: 0, v: null };
/** all = Stand aller Skripte und Styles, player = Stand der Teilnehmeransicht (player-version.js); höchstens einmal je Sekunde geprüft */
function assetVersions() {
  if (Date.now() - assetV.at < 1000) return assetV;
  const own = fs.readdirSync(PUB).filter((f) => /\.(js|css)$/.test(f)).sort();
  assetV = { at: Date.now(), all: PlayerVersion.sum(PUB, [...new Set([...own, ...PlayerVersion.pageFiles(PUB)])]), player: PlayerVersion.player(PUB) };
  return assetV;
}
/** Stand der Ordner mit großen Dateien (für die App); höchstens einmal je Minute geprüft */
function assetParts() {
  if (Date.now() - partsV.at > 60e3) partsV = { at: Date.now(), v: PlayerVersion.parts(PUB) };
  return partsV.v;
}
setImmediate(assetParts); // liest einmal alles, nicht erst beim ersten Beitritt
// Version der Schnittstelle zwischen Teilnehmeransicht und Server; dieselbe Zahl steht in public/shared.js (PLAYER_API).
// Nur erhöhen, wenn alte und neue Fassung wirklich nicht mehr zusammen spielen können. PLAYER_MIN = älteste Fassung, die noch beitreten darf.
const PLAYER_API = 1, PLAYER_MIN = 1;
/** Stand der Teilnehmeransicht für /api/info, /api/s/:code und die Live-Verbindung; parts nur für den Vergleich in der App */
const playerInfo = (parts = false) => ({ v: assetVersions().player, api: PLAYER_API, min: PLAYER_MIN, ...(parts ? { parts: assetParts() } : {}) });
/** Passt die Ansicht, die beitreten will? null = ja, sonst der Hinweis. Ansichten ohne Angabe (vor 1.0.152) gelten als 1 */
function playerRefused(req, api) {
  const n = Number.isInteger(api) ? api : 1;
  if (n >= PLAYER_MIN && n <= PLAYER_API) return null;
  if (!/\bQuizEApp\/\d/.test(req.headers['user-agent'] || '')) return 'Diese Seite ist veraltet. Bitte lade sie neu.';
  return n < PLAYER_MIN ? 'Deine QuizE-App ist zu alt für diesen Server. Bitte aktualisiere sie oder mach im Browser mit.' : 'Deine QuizE-App ist neuer als dieser Server. Bitte mach im Browser mit.';
}
/** Datei ausliefern; bricht das Gerät ab oder fehlt die Datei, wird sie sauber geschlossen */
const pipeFile = (file, res) => pipeline(fs.createReadStream(file), res, () => { /* Verbindung weg */ });
/** Download (Material, geteilte Dateien) mit Dateinamen; buf = Inhalt aus dem Arbeitsspeicher statt von der Platte */
function sendFile(res, { file, buf, ext, name, cache }) {
  const [type, inline] = HO_TYPES[ext] || ['application/octet-stream', false];
  name = name.replace(/\p{Cs}/gu, '_'); // halbe Emojis (nach dem Kürzen) kann encodeURIComponent nicht
  res.writeHead(200, {
    'Content-Type': type, 'Content-Length': buf ? buf.length : fs.statSync(file).size, 'Cache-Control': cache,
    'Content-Disposition': `${inline ? 'inline' : 'attachment'}; filename="${name.replace(/[^\x20-\x7e]/g, '_').replace(/["\\]/g, '')}"; filename*=UTF-8''${encodeURIComponent(name)}`,
    'X-Content-Type-Options': 'nosniff', // nur Dateitypen ohne HTML/SVG; kein CSP-sandbox, sonst zeigt Chrome keine PDFs
  });
  if (buf) res.end(buf); else pipeFile(file, res);
}
const BLOCKED_SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 300" width="400" height="300"><rect width="400" height="300" fill="#e5e7eb"/><g fill="none" stroke="#6b7280" stroke-width="14" stroke-linecap="round"><circle cx="200" cy="150" r="62"/><path d="M157 107l86 86"/></g></svg>';
function serveMedia(req, res, name) {
  const file = path.join(MEDIA, name);
  if (!MEDIA_RE.test(name)) { res.writeHead(404); return res.end(); }
  if (blocks.imageBlocked(name)) { // Platzhalter statt Bild (Browser zeigen ihn auch bei Status 410)
    res.writeHead(410, { 'Content-Type': 'image/svg+xml', 'Cache-Control': 'no-store', 'Content-Security-Policy': "default-src 'none'; sandbox" });
    return res.end(BLOCKED_SVG);
  }
  fs.stat(file, (err, st) => {
    if (err) { res.writeHead(404); return res.end(); }
    const etag = '"' + name + '"';
    const headers = { 'Content-Type': MEDIA_MIME[name.split('.').pop()], 'Cache-Control': 'public, max-age=60', ETag: etag, 'Content-Length': st.size }; // kurz, damit Sperren gleich greifen; danach reicht ein 304
    // SVG direkt geöffnet: nichts Aktives ausführen (zusätzlich zur Bereinigung beim Speichern)
    if (name.endsWith('.svg')) headers['Content-Security-Policy'] = "default-src 'none'; img-src data:; style-src 'unsafe-inline'; sandbox"; // img-src: zugeschnittene Fotos (cropMedia)
    if (req.headers['if-none-match'] === etag) { res.writeHead(304, headers); return res.end(); }
    res.writeHead(200, headers);
    if (req.method === 'HEAD') return res.end();
    pipeFile(file, res);
  });
}
// Smart App Banner (Safari auf iPhone/iPad): config.appStoreId = ID der QuizE-App im App Store, sonst aus
const APP_BANNER_FILE = path.join(PUB, 'index.html');
const appBannerId = () => (/^\d{6,12}$/.test(String(config.appStoreId || '')) ? String(config.appStoreId) : '');
function appBannerMeta(id, req, pathname) {
  const host = String(req.headers.host || '');
  const arg = /^[\w.:\[\]-]{1,200}$/.test(host) && /^\/(\d{6})?$/.test(pathname) ? `${isHttps(req) ? 'https' : 'http'}://${host}${pathname}` : '';
  return `<meta name="apple-itunes-app" content="app-id=${id}${arg ? ', app-argument=' + arg : ''}">`;
}
async function serveStatic(req, res, pathname) {
  if (pathname.startsWith('/media/')) {
    const name = pathname.slice(7);
    for (const session of sessions.values()) {
      const buf = session.images?.get(name);
      if (!buf) continue;
      res.writeHead(200, { 'Content-Type': MEDIA_MIME[name.split('.')[1]], 'Cache-Control': 'no-store', 'Content-Security-Policy': "default-src 'none'; img-src data:; style-src 'unsafe-inline'; sandbox" });
      return res.end(buf);
    }
    const ram = localOrgs?.image(name); // lokale Organisationen: für die KI hochgeladen
    if (ram && !blocks.imageBlocked(name)) {
      res.writeHead(200, { 'Content-Type': MEDIA_MIME[name.split('.')[1]], 'Cache-Control': 'no-store', 'Content-Security-Policy': "default-src 'none'; img-src data:; style-src 'unsafe-inline'; sandbox" });
      return res.end(ram);
    }
    return SESSION_ONLY ? send(res, 404, {}) : serveMedia(req, res, name);
  }
  if (SESSION_ONLY && /^\/(teacher|teacher.html|impressum|nutzungsbedingungen(\.html)?)$/.test(pathname)) { res.writeHead(302, { Location: '/bauen.html' }); return res.end(); }
  // Angemeldete Lehrkräfte starten direkt in der Übersicht. Nur beim Öffnen von „/“ selbst, nicht für Vorschau, Teilnahme (/?…) und eingebettete Seiten
  if (pathname === '/' && !SESSION_ONLY && !req.url.includes('?') && !req.url.startsWith('/guest') && (req.headers['sec-fetch-dest'] || 'document') === 'document' && getTeacher(req, res)) {
    res.writeHead(302, { Location: '/teacher', 'Cache-Control': 'no-store', Vary: 'Cookie, Sec-Fetch-Dest' });
    return res.end();
  }
  if (orgs && (pathname === '/datenschutz' || pathname === '/datenschutz.html')) {
    const query = new URL(req.url, 'http://localhost').searchParams;
    if (query.has('org')) return orgs.privacy.serve(req, res, query.get('org'));
    const t = getTeacher(req);
    const oid = t && orgs.context(t.id).workOrgId;
    if (oid) return orgs.privacy.serve(req, res, oid);
  }
  if (pathname === '/impressum') return legal.serveImprint(req, res);
  let rel = PAGES[pathname] || pathname.replace(/^\/+/, '');
  if (/^\d{6}$/.test(rel)) rel = 'index.html'; // schule.de/123456 → direkt beitreten
  if (/^i\/[A-Za-z0-9]{8}$/.test(rel)) rel = 'teacher.html'; // Kurzlink zum Teilen einer Präsentation
  let file;
  try { file = path.normalize(path.join(PUB, decodeURIComponent(rel))); } catch { res.writeHead(400); return res.end(); }
  if (!file.startsWith(PUB + path.sep) || file.includes('\0')) { res.writeHead(404); return res.end(); }
  if (pathname === '/luma-clips.js') { // Lumas Aufnahmen auf diesem Server, in der Sprache der Seite
    const js = Buffer.from(features.clipsJs(Langs.clean(res._lang))), headers = { 'Content-Type': MIME['.js'], 'Cache-Control': 'no-cache', ETag: '"' + crypto.createHash('sha256').update(js).digest('hex').slice(0, 24) + '"', Vary: 'Cookie' };
    if (req.headers['if-none-match'] === headers.ETag) { res.writeHead(304, headers); return res.end(); }
    res.writeHead(200, { ...headers, 'Content-Length': js.length });
    return res.end(req.method === 'HEAD' ? undefined : js);
  }
  file = features.fileOf(pathname) || file; // Aufnahme oder Landkarte aus einem Feature-Paket
  const st = await fs.promises.stat(file).catch(() => null);
  if (!st || !st.isFile()) { res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }); return res.end('Nicht gefunden'); }
  const ext = path.extname(file);
  if (ext === '.html') {
    // Link mit Sitzungscode (/123456, /?c=123456): gleich in der festgelegten Sprache, sonst in der ihrer Organisation; Skripte und Meldungen folgen dem Cookie
    let code = (/^\/(\d{6})$/.exec(pathname) || /[?&]c=(\d{6})(?:&|$)/.exec(req.url) || [])[1];
    if (code && !codeAllowed(req, code, new URL(req.url, 'http://x').searchParams)) code = ''; // auch die Sprache verriete, ob es den Code gibt
    const fixed = code && fixedLang(code), set = [];
    if (fixed) {
      if (fixed !== res._lang) { res._lang = fixed; set.push(`qz_play=${fixed}; Path=/; SameSite=Lax`); }
    } else {
      if (code && Langs.playing(req)) { res._lang = Langs.ofRequest(req, langOf(), false); set.push('qz_play=; Path=/; Max-Age=0; SameSite=Lax'); } // Rest einer früheren Sitzung
      const l = !Langs.chosen(req) && codeLang(code);
      if (l && l !== res._lang) { res._lang = l; set.push(`qz_org=${l}; Path=/; SameSite=Lax`); }
    }
    if (set.length) res.setHeader('Set-Cookie', set);
  }
  const version = ext === '.html' ? assetVersions().all + assetVersions().player : '', words = ext === '.html' ? wordsOf() : '';
  // Skripte und Seiten in der gewählten Sprache; Rechtstexte bleiben deutsch
  const lang = /^\.(js|html)$/.test(ext) && !legal.isPrivacyFile(file) && !/[\\/](vendor|licenses)[\\/]/.test(file) ? Langs.clean(res._lang) : 'de';
  const banner = file === APP_BANNER_FILE && appBannerId(); // Smart App Banner nur auf der Beitrittsseite
  const etag = '"' + st.size.toString(36) + '-' + st.mtimeMs.toString(36) + (version && '-' + version + '-' + words) + (legal.isPrivacyFile(file) ? '-' + legal.version() : '') + (banner ? '-a' + banner : '') + (lang === 'de' ? '' : '-' + Langs.version(lang)) + (ext === '.html' ? '-' + Langs.codes().length : '') + '"';
  const headers = { 'Content-Type': MIME[ext] || 'application/octet-stream', 'Cache-Control': 'no-cache', ETag: etag, Vary: 'Accept-Encoding, Cookie' };
  // Mit passendem Fingerabdruck in der Adresse ändert sich der Inhalt nie: Der Browser behält die Datei und fragt nicht mehr nach
  const asked = /\.(js|css)$/.test(ext) && /[?&]v=([\w-]+)/.exec(req.url);
  if (asked && asked[1] === fileVersion(file, lang)) { headers['Cache-Control'] = 'private, max-age=31536000, immutable'; headers.Vary = 'Accept-Encoding'; }
  if (req.headers['if-none-match'] === etag) { res.writeHead(304, headers); return res.end(); }
  if (ext === '.mp3' || ext === '.mp4') { // Safari verlangt Teilabrufe (Range) für Audio und Video
    headers['Accept-Ranges'] = 'bytes';
    const r = !req.headers['if-range'] && /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || '');
    let from = 0, to = st.size - 1;
    if (r && (r[1] || r[2])) {
      from = r[1] ? Number(r[1]) : Math.max(0, st.size - Number(r[2]));
      if (r[1] && r[2]) to = Math.min(to, Number(r[2]));
      if (from > to) { res.writeHead(416, { 'Content-Range': `bytes */${st.size}` }); return res.end(); }
      headers['Content-Range'] = `bytes ${from}-${to}/${st.size}`;
    }
    headers['Content-Length'] = to - from + 1;
    res.writeHead(headers['Content-Range'] ? 206 : 200, headers);
    if (req.method === 'HEAD') return res.end();
    return fs.createReadStream(file, { start: from, end: to }).on('error', () => res.destroy()).pipe(res);
  }
  const cacheKey = lang === 'de' ? file : file + '|' + lang;
  let c = staticCache.get(cacheKey);
  if (!c || c.etag !== etag) {
    let buf = fs.readFileSync(file);
    // Cache-Busting: __V__ in HTML wird durch den Fingerabdruck der jeweiligen Datei ersetzt, __FRONT__ durch den der Teilnehmeransicht
    if (ext === '.html') buf = Buffer.from(buf.toString('utf8').replace(ASSET_RE, (m, q, f) => m.replace('__V__', fileVersion(path.join(PUB, f), lang))).replace('__FRONT__', assetVersions().player).replace('__WORDS__', words).replace('__LANGS__', Langs.codes().join(' ')));
    if (lang !== 'de') buf = Buffer.from(Langs.file(buf.toString('utf8'), lang, ext, path.basename(file)));
    if (legal.isPrivacyFile(file)) buf = Buffer.from(legal.fillPrivacy(buf.toString('utf8')));
    c = { etag, buf, gz: /^\.(html|js|mjs|css|svg|json|webmanifest|md)$/.test(ext) ? zlib.gzipSync(buf, { level: 9 }) : null };
    staticCache.set(cacheKey, c);
    // Brotli ist rund 15 % kleiner, braucht aber länger: nebenher packen, bis dahin gilt gzip
    if (c.gz && buf.length > 2048) {
      const entry = c;
      zlib.brotliCompress(buf, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 9, [zlib.constants.BROTLI_PARAM_SIZE_HINT]: buf.length } },
        (err, br) => { if (!err && br.length < entry.gz.length) entry.br = br; });
    }
  }
  const accepts = req.headers['accept-encoding'] || '';
  const useBr = !banner && c.br && /\bbr\b/.test(accepts), useGz = !useBr && c.gz && /\bgzip\b/.test(accepts);
  if (useBr || useGz) headers['Content-Encoding'] = useBr ? 'br' : 'gzip';
  let body = useBr ? c.br : useGz ? c.gz : c.buf;
  if (banner) { // app-argument: genau diese Adresse (mit Code), damit die App direkt beitritt
    const html = c.buf.toString('utf8').replace('<!--QZ-APP-BANNER-->', appBannerMeta(banner, req, pathname));
    body = useGz ? zlib.gzipSync(html) : Buffer.from(html);
  }
  headers['Content-Length'] = body.length;
  res.writeHead(200, headers);
  res.end(req.method === 'HEAD' ? undefined : body);
}

const routes = [];
const route = (method, pattern, handler, opts = {}) => routes.push({ method, pattern, re: new RegExp('^' + pattern.replace(/:(\w+)/g, '(?<$1>[^/]+)') + '$'), handler, limit: opts.limit, guard: opts.guard });

// ---- Öffentliche Infos
// app: was dieser Server für die QuizE-App kann (docs/App-Plan.md) – api steigt bei inkompatiblen Änderungen
route('GET', '/api/info', (req, res) => send(res, 200, SESSION_ONLY ? { sessionOnly: true, schoolName: config.schoolName, mail: false, app: { api: 1, player: playerInfo(), live: liveInfo, features: ['join'] } } : { guestSessions: config.guestSessions === true && orgs.guestReady(), guestKey: true, ...(orgs.all().some(o => o.students?.enabled) ? { learning: true } : {}), schoolName: config.schoolName, mail: mail.configured(), app: { api: 1, player: playerInfo(), live: liveInfo, features: ['join', 'pupilKey', 'passkey', 'collect', 'device', 'deviceFiles'] }, passkeys: passkeys.info(req) }));

// ---- Lehrer-Konto
route('POST', '/api/register', async (req, res, { body }) => {
  syncTeachers();
  if (limited('reg:' + clientIp(req), 40, 3600e3)) return send(res, 429, { error: 'Zu viele Versuche. Bitte später erneut.' });
  needAllOrgs();
  // Vor- und Nachname; ältere Werkzeuge schicken nur "name"
  const legacy = !body.firstName && body.name ? nameParts({ name: str(body.name, 60) }) : null;
  const firstName = legacy ? legacy.firstName : str(body.firstName, 40), lastName = legacy ? legacy.lastName : str(body.lastName, 40);
  const name = `${firstName} ${lastName}`.trim(), email = str(body.email, 120).toLowerCase();
  let pw = String(body.password || '');
  // Codes: der einer Organisation, sonst der allgemeine (→ isoliertes Konto); der frühere eigene Code für isolierte Konten gilt weiter, bis es einen neuen allgemeinen gibt
  const code = str(body.code, 40).toUpperCase();
  const org = orgs.byCode(code);
  if (!org && ![config.registrationCode, config.isolatedCode].some((c) => c && safeEqual(code, String(c).toUpperCase()))) return send(res, 403, { error: 'Registrierungscode ist falsch.' });
  if (!firstName || (!legacy && !lastName)) return send(res, 400, { error: 'Bitte Vor- und Nachnamen angeben.' });
  if (!mail.validEmail(email)) return send(res, 400, { error: 'Bitte eine gültige E-Mail-Adresse angeben.' });
  if (body.terms !== true) return send(res, 400, { code: 'TERMS', error: 'Bitte den Nutzungsbedingungen zustimmen. Fehlt das Kästchen, registriere dich im Browser oder aktualisiere die App.' });
  // Einladung ohne Passwort: QuizE schickt eines per E-Mail (bestätigt nebenbei die Adresse)
  const byMail = !pw && mail.configured() && Object.keys(teachers).length > 0;
  const weak = !byMail && weakPassword(pw, { email, firstName, lastName });
  if (weak) return send(res, 400, { error: weak });
  if (Object.values(teachers).some((t) => t.email === email)) return send(res, 409, { error: 'Diese E-Mail ist schon registriert.' });
  if (byMail) {
    pw = acct.newPassword();
    try {
      await mail.send({
        to: email,
        subject: `Dein QuizE-Konto – ${config.schoolName}`,
        title: 'Willkommen bei QuizE',
        text: `Hallo ${firstName},\n\ndein QuizE-Konto ist angelegt. Mit diesen Daten kannst du dich anmelden.`,
        credentials: { email, password: pw },
        action: { label: 'Bei QuizE anmelden', url: acct.loginUrl(req) },
        note: 'Bitte ändere das Passwort nach der ersten Anmeldung unter „Mein Konto → Passwort ändern“.',
      });
    } catch (e) { return send(res, 502, { error: 'Die E-Mail mit dem Passwort konnte nicht gesendet werden. Bitte die Adresse prüfen oder später erneut versuchen.' }); }
    syncTeachers();
    if (Object.values(teachers).some((t) => t.email === email)) return send(res, 409, { error: 'Diese E-Mail ist schon registriert.' });
  }
  const salt = id(16);
  const t = { id: id(8), name, firstName, lastName, email, salt, hash: hashPassword(pw, salt), createdAt: Date.now(), terms: legal.acceptTerms() };
  const first = !Object.keys(teachers).length;
  if (first) t.admin = true; // das erste Konto verwaltet die anderen
  teachers[t.id] = t;
  const into = org ? org.id : first ? config.defaultOrg : null; // keine Organisation = isoliert
  if (into) orgs.add(into, t.id); // vor dem Speichern: Das Konto kommt gleich in die Datei seiner Organisation
  saveTeachers();
  const appOnly = !!localOrgs.loginBlock(t, req); // lokale Organisation: Weiter geht es in der App
  if (byMail) return send(res, 200, { mailed: true, email, ...(appOnly ? { appOnly } : {}) });
  if (appOnly) return send(res, 200, { appOnly, email });
  send(res, 200, logins.finishLogin(req, res, t, !!body.remember, { login: false }));
});

/** Auf diesem Gerät gemerkte Präsentationen der Schülergruppen */
const pupilItems = (pupil) => (pupil ? pupil.list.map((g) => ({
  surveyId: g.sid, title: g.title, group: g.group, code: g.code, folder: g.folder.name, token: g.folder.token, teacher: g.teacher, until: g.remember ? g.exp : null,
})) : []);
route('GET', '/api/pupil/items', (req, res, ctx) => send(res, 200, { items: ctx.teacher ? [] : pupilItems(ctx.pupil) }));
/** Spitzname und Figur aus „Mein Konto“ (PUT /api/me): wer angemeldet beitritt, bekommt sie vorgeschlagen. Nur für die Person selbst. */
const playOf = (teacher) => (teacher && teacher.play ? { you: teacher.play } : {});
route('GET', '/api/me', (req, res, { teacher, pupil }) => {
  if (!teacher && pupil) return send(res, 200, { pupil: true, words: wordsOf(pupil.list[0].tid), lang: langOf(pupil.list[0].tid), schoolName: config.schoolName, items: pupilItems(pupil), files: filesAllowed(null), mapsOn: features.maps() });
  if (!teacher) return send(res, 401, { error: 'Nicht angemeldet' });
  send(res, 200, { serverNow: Date.now(), mapsOn: features.maps(), id: teacher.id, name: teacher.name, ...nameParts(teacher), email: teacher.email, schoolName: config.schoolName, ...(config.answersFree ? { answersFree: true } : {}), words: wordsOf(teacher.id), lang: langOf(teacher.id), admin: !!teacher.admin, remembered: logins.currentDid(req) !== '0',
    recoveryEmail: teacher.recoveryEmail || null, recoveryOk: !!teacher.recoveryOk,
    ...(teacher.startPrefs ? { startPrefs: teacher.startPrefs } : {}), ...(teacher.subjects ? { subjects: teacher.subjects } : {}), ...(teacher.inactiveSubjects ? { inactiveSubjects: teacher.inactiveSubjects } : {}), subjectRevision: teacher.subjectRevision || 0, ...(teacher.play ? { play: teacher.play } : {}),
    privacyPending: orgs.privacy.missing(teacher, req.authIssued),
    imageRights: !blocks.rightsMissing(teacher), termsMissing: legal.termsMissing(teacher),
    storage: storageOf(teacher), files: filesAllowed(teacher), orgs: orgs.of(teacher.id), ...orgs.context(teacher.id), ...(orgs.errorsOff(teacher.id) ? { errorsOff: true } : {}), keepDays: orgs.keepDays(teacher.id), ...localOrgs.info(teacher), ...(isIsolated(teacher) ? { isolated: true } : {}),
    ...(teacher.admin ? { reportMissing: legal.reportMissing(), admins: Object.values(teachers).filter((t) => t.admin).length, minAdmins: acct.MIN_ADMINS, teacherCount: Object.keys(teachers).length } : {}) });
});

// ---- Präsentationen (nur Lehrer)
function auth(handler) {
  return (req, res, ctx) => (ctx.teacher ? handler(req, res, ctx) : send(res, 401, { error: 'Bitte anmelden.' }));
}

/** Nutzungsbedingungen nachträglich akzeptieren (Konten von früher, neuer Wortlaut) */
route('POST', '/api/me/terms', auth((req, res, { teacher, body }) => {
  const v = legal.termsMissing(teacher);
  if (v && body.v !== v) return send(res, 409, { error: 'Der Text hat sich geändert. Bitte die Seite neu laden.' });
  if (v) { teacher.terms = legal.acceptTerms(); saveTeachers(); }
  send(res, 200, { ok: true });
}));

/** Eigene Fächerliste für den Filter in der Übersicht (gilt auf allen Geräten) */
route('PUT', '/api/me/subjects', auth((req, res, { teacher, body }) => {
  const snapshot = () => ({ subjects:teacher.subjects || [], inactiveSubjects:teacher.inactiveSubjects || [], subjectRevision:teacher.subjectRevision || 0 });
  const auto = Array.isArray(body.activate);
  if (body.revision != null && body.revision !== (teacher.subjectRevision || 0)) {
    if (auto) return send(res,200,snapshot());
    return send(res,409,{ error:'Die Fächer wurden inzwischen geändert. Bitte lade die Seite neu.' });
  }
  const names = Curriculum.subjects(auto ? body.activate : body.subjects);
  const has = (list,name) => list.some(x => Curriculum.same(x,name));
  const list = auto ? Curriculum.subjects([...(teacher.subjects || []),...names]) : names;
  const inactive = [];
  let total = 0;
  for (const entry of (Array.isArray(body.inactiveSubjects) && !auto ? body.inactiveSubjects : teacher.inactiveSubjects || [])) {
    const [name] = Curriculum.subjects([entry?.name]);
    if (!name || has(list,name) || (auto && has(names,name)) || inactive.some(x => Curriculum.same(x.name,name))) continue;
    const seen = Array.isArray(entry.seen) ? [...new Set(entry.seen.filter(id => typeof id === 'string' && /^[dfs]:[a-zA-Z0-9_-]{1,100}$/.test(id)))] : [];
    total += seen.length;
    if (inactive.length >= 120 || total > 5000) return send(res,400,{error:'Zu viele ausgeblendete Fächer oder Zuordnungen.'});
    inactive.push({name,seen});
  }
  if (list.length) teacher.subjects = list; else delete teacher.subjects;
  if (inactive.length) teacher.inactiveSubjects = inactive; else delete teacher.inactiveSubjects;
  teacher.subjectRevision = (teacher.subjectRevision || 0) + 1;
  saveTeachers();
  send(res,200,snapshot());
}), { limit: 512 * 1024 });
/** Zuletzt gewählte Start-Optionen je Lehrkraft (gelten auf allen Geräten) */
const START_BOOL = ['world', 'events', 'secret', 'change', 'mix', 'qa', 'qaNames', 'hostImages', 'fullSlides', 'noSlides', 'answersOnly', 'boardEach', 'randomArcade', 'qrSmall', 'errors', 'gate', 'full'];
route('PUT', '/api/me/start-prefs', auth((req, res, { teacher, body }) => {
  const b = body || {};
  const p = {};
  if (['live', 'self', 'pace'].includes(b.mode)) p.mode = b.mode;
  if (['solo', 'teams', 'class'].includes(b.play)) p.play = b.play;
  if (b.layout != null) p.layout = b.layout === 'adventure' ? 'adventure' : 'round';
  if (b.control != null) p.control = b.control === 'stick' ? 'stick' : 'tap';
  if ([2, 3, 4, 5, 6].includes(b.teams)) p.teams = b.teams;
  if (['vote', 'avg'].includes(b.paceScore)) p.paceScore = b.paceScore; // Team-Pace: Votum oder Durchschnitt
  if (['off', 'random', 'host', 'vote'].includes(b.miniMode)) p.miniMode = b.miniMode;
  p.lang = Langs.known(b.lang) || ''; // Sprache der Präsentation, leer = automatisch
  for (const k of START_BOOL) if (typeof b[k] === 'boolean') p[k] = b[k];
  teacher.startPrefs = p;
  saveTeachers();
  send(res, 200, { startPrefs: p });
}));

// ---- Konten & Verwaltung (Admins, Einladung, E-Mail), siehe accounts.js
/** Lehrkraft samt Präsentationen, geteilten Links und Ergebnissen löschen; laufende Sitzungen enden */
function deleteTeacher(tid) {
  for (const s of sessions.values()) {
    if (s.teacherId !== tid || s.phase === 'ended') continue;
    stopLaunch(s); stopNext(s); clearTimeout(s.timer); clearTimeout(s._evT); clearTimeout(s._rndT); clearSelfTimers(s);
    s.phase = 'ended'; s.leaderboard = false;
    pushAll(s);
    if (s.local) letGo(s);
  }
  wipeContent(tid);
  localOrgs.remove(tid);
  delete teachers[tid];
  aiChat?.removeUser(tid);
  orgs.removeTeacher(tid);
  saveTeachers();
  acct.ensureAdmin();
}
/** Alles, was ein Konto außer den Kontodaten auf dem Server hat, löschen */
function wipeContent(tid) {
  let own = {};
  try { own = loadSurveys(tid); } catch { console.error(`[QuizE] Konto ${tid} wird gelöscht, seine Präsentationen sind nicht lesbar. Geteilte Links bleiben in data/shares liegen, sind aber nicht mehr abrufbar.`); }
  for (const sv of Object.values(own)) {
    if (sv.shareId && SHARE_RE.test(sv.shareId)) { try { fs.unlinkSync(shareFile(sv.shareId)); } catch { /* schon weg */ } }
  }
  try { fs.rmSync(thumbDir(tid), { recursive: true, force: true }); } catch { /* egal */ }
  for (const f of [surveyFile(tid), resultsFile(tid), favFile(tid), kiImgFile(tid)]) { try { fs.unlinkSync(f); } catch { /* nicht vorhanden */ } }
  folders.removeTeacher(tid);
  dirs.removeTeacher(tid);
  team.removeTeacher(tid);
  talk.removeTeacher(tid);
  collect.removeTeacher(tid);
  usageCache.delete(tid);
}
// ---- Lokale Organisationen: Umstellung (siehe localorgs.js)
const sig = (x) => crypto.createHash('sha256').update(JSON.stringify(x) || '').digest('hex').slice(0, 16);
/** Bestand eines Kontos: Kennung und Prüfsumme je Teil. Lesefehler werfen */
function contentOf(tid) {
  const own = Object.values(readJson(surveyFile(tid), {})), t = teachers[tid], ord = dirs.dump(tid), groups = folders.dump(tid);
  const open = [...sessions.values()].filter((s) => s.teacherId === tid && s.phase !== 'ended').length + league.openOf(tid) + collect.openOf(tid);
  return {
    surveys: own.map((s) => ({ id: s.id, v: sig(s) })),
    shared: team.sharedWith(tid).map(({ s }) => ({ id: s.id, v: sig(s) })),
    invites: team.pending(tid).map(({ id, survey }) => ({ id, v: sig(survey) })),
    results: readJson(resultsFile(tid), []).filter((r) => fresh(r)).map((r) => ({ id: r.id, v: r.id })),
    favorites: readJson(favFile(tid), []).map((f) => ({ id: f.id, v: sig(f) })),
    dirs: [...ord.dirs.map((d) => ({ id: d.id, v: sig([d, ord.map]) })), ...groups.map((g) => ({ id: g.id, v: sig([g.name, g.parent]) }))],
    ...(t && open ? { busy: 'Bitte beende zuerst deine laufenden Sitzungen, Tabellen-Spiele und Sammlungen.' } : {}),
  };
}
/** Wer an eigenen Präsentationen mitarbeitet, verliert sie nicht: Alle bekommen eine Kopie */
function handOver(tid) {
  const own = loadSurveys(tid);
  for (const [sid, list] of team.membersOf(tid)) {
    if (!own[sid] || own[sid].folder) continue;
    for (const to of list) {
      if (!teachers[to]) continue;
      const all = loadSurveys(to), now = Date.now(), copy = { ...cleanSurvey(own[sid]), id: id(6), createdAt: now, updatedAt: now };
      all[copy.id] = copy;
      saveSurveys(to, all);
    }
  }
}
const legal = SESSION_ONLY ? { isPrivacyFile: () => false } : require('./legal')({ DATA, PUB, config, route, auth, send, words: () => wordsOf() });
logins = SESSION_ONLY ? null : require('./logins')({
  words: (t, s) => Words.text(s, wordsOf(t.id)), // Bezeichnungen in E-Mails
  route, auth, send, str, config, mail, sign, safeEqual, hashPassword, weakPassword, limited, reached, clientIp, parseCookies, isHttps, syncTeachers, saveTeachers,
  netBlock: (t, req) => (orgs ? orgs.loginBlock(t, clientIp(req)) || localOrgs.loginBlock(t, req) : ''), // Netz der Organisation (orgs.js), nur in der App (localorgs.js)
  appOnly: (t, req) => (localOrgs ? localOrgs.loginBlock(t, req) : ''),
  teachers: () => teachers, konten, setPassword: (t, pw) => acct.setPassword(t, pw), loginUrl: (req) => acct.loginUrl(req),
});
acct = SESSION_ONLY ? null : require('./accounts')({
  words: (t, s) => Words.text(s, wordsOf(t.id)), // Bezeichnungen in E-Mails
  answersMoved() { for (const s of sessions.values()) if (s.phase !== 'ended') pushAll(s); }, // laufende Sitzungen stellen sofort um
  guestChanged() {
    if (!config.guestSessions) for (const s of sessions.values()) if (s.guest) endLiveSession(s);
    advertise();
  },
  route, auth, send, str, config, mail, CONFIG_FILE, hashPassword, weakPassword, setAuthCookie, safeEqual, limited, syncTeachers, saveTeachers, loadSurveys, deleteTeacher, nameParts,
  usageOf, quotaOf, QUOTA_DEFAULT_MB, filesAllowed,
  teachers: () => teachers, logins, orgs: () => orgs, konten, needAllOrgs, avatarOf,
});
if (!SESSION_ONLY) acct.ensureAdmin();
// ---- Passkeys: anmelden ohne Passwort, im Browser und in der QuizE-App, siehe passkeys.js
const passkeys = SESSION_ONLY ? null : require('./passkeys')({
  route, auth, send, str, config, mail, safeEqual, limited, clientIp, syncTeachers, saveTeachers, teachers: () => teachers, logins, requestOrigin: (req) => acct.requestOrigin(req),
});
// ---- Organisationen: Zusammenarbeit nur innerhalb, Leitungen verwalten sie, siehe orgs.js
const orgs = SESSION_ONLY ? null : require('./orgs')({
  aiChat: () => aiChat, local: () => localOrgs, konten, legal, sign, isHttps, parseCookies, route, auth, send, str, id, limited, config, mail, safeEqual, clientIp, syncTeachers, saveTeachers, usageOf, storeDataUrl, weakPassword,
  teachers: () => teachers, ipMatcher, dropErrors: () => dropErrors(), trimResults: () => trimResults(), endGuests(oid) { for (const s of sessions.values()) if (s.guestOrg === oid) endLiveSession(s); },
  /** Gast-Sitzungen einer Organisation gerade jetzt: Sitzungen, Geräte, die präsentieren, und verbundene Teilnehmende */
  guestsNow(oid) {
    const live = [...sessions.values()].filter((s) => s.guestOrg === oid && s.phase !== 'ended');
    return { sessions: live.length, devices: new Set(live.map((s) => s.guestDevice || s.code)).size, pupils: live.reduce((n, s) => n + s.studentClients.size, 0) };
  },
  saveConfig: () => acct.saveConfig(), inviteUrl: (req, code) => acct.inviteUrl(req, code), guestUrl: (req, token) => acct.guestUrl(req, token), mailNewPassword: (...a) => acct.mailNewPassword(...a),
});

// ---- Gruppenordner: Gruppen erstellen ohne Konto eigene Präsentationen (nur die eigene sichtbar), siehe folders.js
const folders = SESSION_ONLY ? null : require('./folders')({
  neutralName,
  groupChanged(tid, sid, group) {
    for (const s of sessions.values()) if (s.teacherId === tid && s.pupilSid === sid) {
      s.group = group;
      if (s.survey) s.survey.group = group;
      pushTeacher(s);
    }
    collab.groupChanged(tid, sid, group);
  },
  wordsOf, DATA, config, route, auth, send, str, id, sign, safeEqual, limited, clientIp, parseCookies, isHttps, readJson, writeJson,
  loadSurveys, saveSurveys, cleanSurvey, absorbMedia, scored, teachers: () => teachers, dirOk: (tid, d) => dirs.has(tid, d), surveyGone: (tid, sid) => talk.remove(tid, sid),
});
// ---- Ordner und Unterordner der Übersicht (wie Nextcloud), siehe dirs.js
const dirs = SESSION_ONLY ? null : require('./dirs')({
  DATA, route, auth, send, str, id, readJson, writeJson, loadSurveys,
  sharedWithIds: (tid) => new Set(team.sharedWith(tid).map(({ s }) => s.id)),
  moveFolders: (tid, fids, to) => folders.moveFolders(tid, fids, to),
  folderParents: (tid, from, to) => { folders.reparent(tid, from, to); collect.reparent(tid, from, to); },
});
// ---- Mit Lehrkräften teilen: Kopie schicken oder gemeinsam bearbeiten, siehe teamshare.js
const team = SESSION_ONLY ? null : require('./teamshare')({
  DATA, route, auth, send, str, id, limited, readJson, writeJson, loadSurveys, saveSurveys, cleanSurvey, scored, nameParts, teachers: () => teachers, canTeam, deckBlocked: (sid) => blocks.deckBlocked(sid),
  mail, teacherUrl: (req) => (config.domain && !config.publicUrl ? `https://${config.domain}/teacher` : acct.loginUrl(req)), // Link in E-Mails: wenn möglich nicht aus dem Host-Header
});
/** Schüler-Zugänge eines Geräts (mehrere Präsentationen möglich) oder null */
function pupilSet(list) {
  if (!list.length) return null;
  return { list, grant: (sid) => list.find((g) => g.sid === sid) || null };
}
/**
 * Wem gehört die Präsentation? Lehrkraft: ihr Konto – oder das Konto der Kollegin, mit der sie gemeinsam daran arbeitet;
 * Schülergruppe: nur eigene Präsentationen (im Konto der jeweiligen Lehrkraft)
 */
function ownerOf({ teacher, pupil }, surveyId) {
  if (teacher) {
    if (surveyId == null || loadSurveys(teacher.id)[surveyId]) return teacher.id;
    return team.collabOwner(teacher.id, surveyId) || teacher.id;
  }
  const g = pupil && pupil.grant(surveyId);
  return g ? g.tid : null;
}
// ---- Gemeinsam bearbeiten (mehrere Geräte, Versionen, wer bearbeitet welche Folie), siehe collab.js
const collab = SESSION_ONLY ? null : require('./collab')({ route, auth, send, str, sseOpen, sseAll, ownerOf, loadSurveys, playerName,
  mayStill: (req, ctx, tid, sid) => (ctx.teacher ? !!teachers[ctx.teacher.id] && ownerOf({ teacher: ctx.teacher }, sid) === tid : ownerOf({ pupil: pupilSet(folders.pupilsOf(req)) }, sid) === tid) && !!loadSurveys(tid)[sid] });
// ---- Chat und Kommentare zu gemeinsamen Präsentationen (getrennt gespeichert), siehe talk.js
const talk = SESSION_ONLY ? null : require('./talk')({ DATA, route, send, str, multiline, id, sign, limited, readJson, writeJson, ownerOf, loadSurveys, nameParts,
  broadcast: (tid, sid, msg) => collab.talk(tid, sid, msg) });
/** Felder, die beim Speichern erhalten bleiben (Ordner, Gruppe, Code, Kurzlink, KI-Freigabe) */
const keepMeta = (old) => ({ shareId: old.shareId, ...(old.aiUntil ? { aiUntil: old.aiUntil } : {}), ...(old.folder ? { folder: old.folder, group: old.group, pupilCode: old.pupilCode } : {}) });

// ---- Lokale Organisationen: Präsentationen und Ergebnisse nur auf den Geräten, siehe localorgs.js
localOrgs = SESSION_ONLY ? null : require('./localorgs')({
  route, auth, send, str, limited, reached, clientIp, mail, MEDIA_MIME, absorbMedia, cleanSurvey, nameParts, saveTeachers, contentOf, handOver,
  teachers: () => teachers, orgs: () => orgs, loginUrl: (req) => acct.loginUrl(req), words: (t, s) => Words.text(s, wordsOf(t.id)),
  /** Die App hat alles gesichert: vom Server löschen, auch beendete Sitzungen und Tabellen-Spiele samt Ergebnissen */
  wipeContent(tid) {
    const gone = new Set();
    for (const f of [surveyFile(tid), resultsFile(tid), favFile(tid), kiImgFile(tid)]) { try { for (const m of fs.readFileSync(f, 'utf8').match(/[a-f0-9]{24}\.[a-z0-9]{1,5}/g) || []) gone.add(m); } catch { /* nicht vorhanden */ } }
    for (const s of [...sessions.values()]) if (s.teacherId === tid) { s.noKeep = true; pushAll(s); letGo(s); }
    league.removeTeacher(tid);
    wipeContent(tid);
    setTimeout(() => gcMedia(gone), 3e3).unref(); // Bilder und Dateien, die sonst niemand benutzt
  },
});

// ---- KI-Connector für Claude, ChatGPT, Gemini … (MCP + OAuth), siehe mcp.js
const aiChat = SESSION_ONLY ? null : require('./ai-chat')({ DATA, mail, isHttps, parseCookies, orgs, route, auth, send, limited, konten, config, teachers: () => teachers, prompt: (p, t) => ki.buildPrompt(p, 'chat', wordsOf(t.id)) });
const connector = SESSION_ONLY ? null : require('./mcp')({
  TYPES, LAYOUTS, MAP_LANDS, THEMES, DESIGNS, MAX_SECTIONS, MAX_SOURCES, SEC_COLORS, normalizeQuestion, videoFields, filesAllowed, saveMaterial, storageOf,
  konten, config, ki, wordsOf, route, auth, send, id, str, limited, clientIp, safeEqual, sign, hashPassword, setAuthCookie, getTeacher, syncTeachers,
  teachers: () => teachers, loadSurveys, saveSurveys, cleanSurvey, absorbMedia, isPrivateIp, safeGet, checkPassword: (t, pw) => logins.checkPassword(t, pw), loginGuard: (req, email, t) => logins.guard(req, email, t), netBlock: (t, req) => (orgs ? orgs.loginBlock(t, clientIp(req)) : ''), mailWorks: () => mail.works(),
  kiImages, addKiImage, cropMedia, fetchImage, mediaBuf, localMode: (t) => localOrgs.mode(t), scoped: (tid, fn) => localOrgs.scoped(tid, fn), localCode: (req, code) => localOrgs.byCode(req, code), anyLocal: () => orgs.all().some((o) => o.local), MEDIA_RE,
  surveyChanged: (tid, sid, version) => collab.changed(tid, sid, version, 'ki'),
  dirs: () => dirs, putFolders: (tid, x) => localOrgs.putFolders(tid, x), langOf,
  accessChanged: (tid, sid, aiUntil) => collab.aiAccess(tid, sid, aiUntil),
});
/** Frage in Worten für das Lernheft des Tabellen-Spiels, beim Lückentext mit Strichen statt Lösung */
const askText = (q) => ({ t: q.title || '', ...(q.type === 'gap' ? { gap: gapParse(q.text).segs.join(' ___ ').replace(/\s+/g, ' ').trim().slice(0, 300) } : {}) });
/** Lösung in Worten, je Teil eine Zeile; leer, wenn sie sich nur zeigen lässt (Bilder, Minispiele) */
function solveText(q) {
  if (q.mini) return [];
  if (q.type === 'estimate') return [[String(q.correct).replace('.', ','), q.unit].filter(Boolean).join(' ')];
  if (q.type === 'gap') return gapParse(q.text).words;
  if (q.type === 'ranking') return rankRight(q).map((i, k) => `${k + 1}. ${q.options[i]}`);
  if (q.type === 'match') return q.pairs.map((p, i) => `${q.options[i]} → ${p}`);
  if (q.type === 'group') return q.options.map((o, i) => `${o} → ${q.groups[q.correct[i]]}`);
  return (q.correct || []).map((i) => q.options[i]).filter(Boolean);
}
/** Hat die Organisation dieser Sitzung das Lernheft abgeschaltet? */
const noErrors = (s) => !!orgs && orgs.errorsOff(s.teacherId, s.guestOrg);
/** Nach dem Abschalten: Auswertung in allen betroffenen Sitzungen und Tabellen-Spielen beenden, Gesammeltes löschen (siehe orgs.js) */
function dropErrors() {
  let n = 0;
  for (const s of sessions.values()) if (s.errors && noErrors(s)) { delete s.errors; pushAll(s); n++; }
  if (n) snapshotSessions();
  league.dropErrors();
}
const errorBook = require('./error-book')({ scored, askText, solveText, matchOrder });
// ---- Tabellen-Spiel: mehrere Quizze eines Ordners, je Stufe eine Tabelle, alle im eigenen Tempo, siehe league.js
const league = SESSION_ONLY ? { has: () => false } : require('./league')({
  playerName, codes, joinKey, joinGate, addStream, waitState: (L, P) => waitState(L, P), byeClients: (c, gone) => byeClients(c, gone),
  playerInfo, DATA, route, auth, send, str, int, id, safeEqual, limited, clientIp, readJson, writeJson, sseOpen, sseSend, sseAll,
  loadSurveys, cleanSurvey, renewRanges: EstRange.renew, scored, maxPoints, THEMES, DESIGNS, designOf, ownerOf, avatarOf, LEVEL_NAMES, LATE_MS,
  deckBlocked: (sid) => blocks.deckBlocked(sid), blankSession, submitAnswer, studentState, wordsOf, errorsOff: (tid) => orgs.errorsOff(tid), keepMs, codeLang, knownLang: Langs.known, selfPos, selfSteps, selfTiming, selfMayBack, onHold, clearSelfTimers, errorBook, newCode: () => newCode(), nextSeq: () => ++stateSeq, timed, mapsOn: () => features.maps(),
  hostGone: (tid) => !konten.locked.size && !teachers[tid], // Konto gelöscht (auch über admin.js): Spiele samt Ergebnissen weg
});
// ---- Einsammeln per QR-Code: Präsentationen ohne Konto abgeben, die Lehrkraft bekommt Kopien, siehe collect.js
const collect = SESSION_ONLY ? { has: () => false } : require('./collect')({
  codes, joinKey,
  DATA, route, auth, send, str, id, limited, clientIp, httpError, readJson, writeJson, sseOpen, sseSend, sseAll,
  collaborative: (tid, sid) => !!team.accessInfo(tid, tid, sid).members,
  saveMaterial, uploadedFile, loadSurveys, saveSurveys, cleanSurvey, keepMeta, absorbMedia, IMAGE_LINK_KEYS, dirs, teachers: () => teachers,
  codeLang, teacherName: (t) => `${nameParts(t).firstName} ${nameParts(t).lastName}`.trim(),
  quotaLeft: (t) => { const { used, quota } = storageOf(t); return quota ? quota - used : Infinity; },
  newCode: () => newCode(), changed: (tid, sid, version) => collab.changed(tid, sid, version, 'collect'),
});
// ---- Updates ohne SSH: Hinweis für Admins, Laden und Installieren in der Verwaltung, siehe updater.js
const updater = SESSION_ONLY ? null : require('./updater')({ ROOT, DATA, config, route, auth, send, restart: (why) => shutdown(why) });
// ---- Feature-Pakete (Lumas Stimme je Sprache, Lernlandkarten): eigene Downloads neben dem Update, siehe features.js. Der Session-Server liefert nur aus.
const features = require('./features')({ ROOT, PUB, config, langs: Langs.codes, ...(SESSION_ONLY ? {} : { route, auth, send, url: updater.url }) });
// ---- Auslastung je Sitzung (Traffic, Server-Zeit, Verbindungen) für die Verwaltung, siehe metrics.js
metrics = SESSION_ONLY ? null : require('./metrics')({
  DATA,
  codes: () => [...sessions.keys(), ...league.codes()],
  info: (code) => {
    const s = sessions.get(code);
    let i = null;
    if (s?.ephemeral && !s.guest && !s.local) return null;
    if (s) {
      let conns = s.teacherClients.size;
      for (const set of s.studentClients.values()) conns += set.size;
      i = { kind: s.mode === 'self' ? 'self' : 'live', createdAt: s.createdAt, participants: s.participants.size, conns, phase: s.phase, ...(s.guest ? { guest: true, org: s.guestOrg } : {}) };
    } else i = league.stats(code);
    if (!i) return null;
    const tid = s ? s.teacherId : i.teacherId;
    const { teacherId, ...stats } = i;
    // Organisationen der startenden Person (nur IDs, keine Person)
    if (!stats.guest && tid && orgs) stats.orgs = orgs.of(tid).map((o) => o.id);
    return stats;
  },
  orgName: (oid) => (oid && orgs ? orgs.get(oid)?.name : null) || null,
  // Gast-Plätze aller Organisationen mit Schlüssel; full = Organisationen, deren Grenze gerade erreicht ist
  extra: () => {
    const on = orgs.all().filter((o) => o.guest && orgs.guestLimit(o.id) > 0);
    return { guests: { enabled: config.guestSessions === true, max: on.reduce((a, o) => a + orgs.guestLimit(o.id), 0), now: temporaryCount(), full: on.filter((o) => guestCount(o.id) >= orgs.guestLimit(o.id)).map((o) => o.name) } };
  },
});
const adminOnly = (handler) => auth((req, res, ctx) => (ctx.teacher.admin ? handler(req, res, ctx) : send(res, 403, { error: 'Nur für Admins.' })));
// ---- Erklärung zu den Bildrechten, Bilder und Präsentationen sperren, siehe moderation.js
const DECK_BLOCKED = 'Diese Präsentation ist gesperrt. Den Grund siehst du im Editor.';
const blocks = SESSION_ONLY ? { imageBlocked: () => null, deckBlocked: () => null, rightsMissing: () => false, stateOf: () => ({}) } : require('./moderation')({
  DATA, MEDIA, MEDIA_RE, route, auth, adminOnly, send, str, konten, loadSurveys, readJson, writeJson, saveTeachers, teachers: () => teachers,
  readShare: (sid) => readShare(sid), fullName: (t) => team.fullName(t),
  decksOfCode: (code) => { const s = sessions.get(code); return s ? [s.deckId].filter(Boolean) : league.decksOf(code); },
  endDeck(sid) {
    for (const s of [...sessions.values()]) if (s.deckId === sid && s.phase !== 'ended') { clearSelfTimers(s); endLiveSession(s); }
    league.endDeck(sid);
  },
});
route('GET', '/api/admin/metrics', adminOnly((req, res) => send(res, 200, metrics.overview())));
route('GET', '/api/admin/metrics/:code/:at', adminOnly((req, res, { params }) => {
  const d = metrics.detail(params.code, Number(params.at));
  if (!d) return send(res, 404, { error: 'Keine Messwerte für diese Sitzung.' });
  send(res, 200, d);
}));
route('DELETE', '/api/admin/metrics', adminOnly((req, res) => { metrics.reset(); send(res, 200, metrics.overview()); }));
// Verwaltung → Sicherheit: falsche Schlüssel, Sperren, Angriffsmodus (keyguard.js) und wie Gast-Sitzungen gerade freigegeben sind
const securityOut = () => ({
  ...keyGuard.report(),
  guestSessions: config.guestSessions === true,
  orgs: orgs.all().filter((o) => o.guest && orgs.guestLimit(o.id) > 0).map((o) => ({ id: o.id, name: o.name, ips: (o.guestIps || []).length, weak: !!o.guest.weak })),
});
route('GET', '/api/admin/security', adminOnly((req, res) => send(res, 200, securityOut())));
route('DELETE', '/api/admin/security', adminOnly((req, res, { teacher }) => {
  keyGuard.clearLog();
  konten.note(teacher.name, 'Sicherheitsprotokoll geleert');
  send(res, 200, securityOut());
}));
route('GET', '/api/surveys', auth((req, res, { teacher }) => {
  const all = loadSurveys(teacher.id);
  const members = team.memberCounts(teacher.id);
  const place = dirs.places(teacher.id);
  const row = (s, extra) => ({
    id: s.id, title: s.title, ...(s.folder ? { folder: s.folder, group: s.group } : {}), ...(place[s.id] ? { dir: place[s.id] } : {}), ...(s.curriculum ? { cur: Curriculum.brief(s.curriculum, s.questions) } : {}), count: s.questions.length, createdAt: s.createdAt || 0, updatedAt: s.updatedAt, slides: s.questions.filter((q) => q.type === 'content' || q.type === 'video').length, theme: s.theme || 'violett', design: s.design || null,
    types: [...new Set(s.questions.map((q) => q.type))], quiz: s.questions.some((q) => scored(q)), first: s.questions[0] || null, w3big: s.questions.filter((q) => !q.during && (q.type === 'quiz' || q.type === 'choice') && Array.isArray(q.options) && q.options.length > worldMaxGates(q)).length,
    quizCounts:s.levels ? [0,1,2,3].map(l=>s.questions.filter(q=>q.lvl===l && scored(q) && !q.mini).length) : [s.questions.filter(q=>scored(q) && !q.mini).length],
    ...(s.levels ? { levels: levelCounts(s), levelQs: levelQuestionCounts(s) } : {}), ...(blocks.deckBlocked(s.id) ? { blocked: blocks.deckBlocked(s.id).reason } : {}), ...extra,
  });
  const own = Object.values(all).map((s) => row(s, { ...(members[s.id] ? { members: members[s.id] } : {}), ...(connector.aiUntil(s) ? { aiUntil: s.aiUntil } : {}) }));
  // gemeinsam bearbeitete Präsentationen anderer (liegen im Konto der Erstellerin)
  const shared = team.sharedWith(teacher.id).filter(({ s }) => !all[s.id]).map(({ s, by }) => row(s, { sharedBy: by }));
  send(res, 200, [...own, ...shared].sort((a, b) => b.updatedAt - a.updatedAt));
}));
route('GET', '/api/surveys/:id', (req, res, ctx) => {
  const tid = ownerOf(ctx, ctx.params.id);
  if (!tid) return send(res, ctx.pupil ? 404 : 401, { error: ctx.pupil ? 'Nicht gefunden' : 'Bitte anmelden.' });
  const s = loadSurveys(tid)[ctx.params.id];
  if (!s) return send(res, 404, { error: 'Nicht gefunden' });
  if (Array.isArray(s.questions)) s.questions = splitScales(s.questions, Infinity);
  const state = blocks.stateOf(s);
  send(res, 200, ctx.teacher ? { ...s, ...state, access: team.accessInfo(ctx.teacher.id, tid, s.id) } : { ...s, ...state });
});
route('POST', '/api/surveys', auth(async (req, res, { teacher, body }) => {
  // Derselbe Entwurf erhält bei einem Verbindungsabbruch keine zweite Präsentation.
  const draft = /^local_[a-f0-9]{32}$/.test(body.offlineDraft || '') ? body.offlineDraft : null;
  const sid = draft ? crypto.createHash('sha256').update(teacher.id + ':' + draft).digest('hex').slice(0, 12) : id(6);
  const warnings = await absorbMedia(body);
  const all = loadSurveys(teacher.id); // nach dem Laden der Bilder neu lesen (inzwischen evtl. geändert)
  if (draft && all[sid]) {
    if (all[sid].draftRevision && all[sid].draftRevision === body.draftRevision) return send(res, 200, all[sid]);
    return send(res, 409, { error: 'Dieser Entwurf wurde bereits übertragen und geändert.' });
  }
  if (Object.keys(all).length >= 500) return send(res, 400, { error: 'Zu viele Präsentationen.' });
  // Neu in einem Ordner: Fach, Klasse und Kompetenzen des Ordners gelten auch hier, soweit nichts anderes angegeben ist
  if (body.dir) body.curriculum = Curriculum.merge(Curriculum.clean(body.curriculum), dirs.curriculum(teacher.id, body.dir));
  const s = { ...cleanSurvey(body), id: sid, createdAt: Date.now(), updatedAt: Date.now() };
  if (draft) {
    s.draftRevision = str(body.draftRevision, 40);
    if (Number.isSafeInteger(body.editedAt) && body.editedAt > 0) s.editedAt = Math.min(s.updatedAt, body.editedAt);
  }
  all[s.id] = s;
  saveSurveys(teacher.id, all);
  if (body.dir) dirs.place(teacher.id, s.id, body.dir); // im gerade offenen Ordner anlegen
  send(res, 200, warnings.length ? { ...s, warnings } : s);
}), { limit: 40 * 1024 * 1024 });
// ---- KI: Prompt für eine externe KI (Lehrplan-Recherche, Niveau, Bilder) – gleiche Anleitung wie für den Connector
route('GET', '/api/ai/meta', auth((req, res, { teacher }) => send(res, 200, { staaten: ki.STAATEN, regionen: ki.REGIONEN, laender: ki.LAENDER, schularten: ki.SCHULARTEN, niveaus: ki.NIVEAUS, phasen: ki.PHASEN[wordsOf(teacher.id)], veranstaltungen: Object.keys(ki.VERANSTALTUNGEN), sprachen: Object.keys(ki.SPRACHEN),
  labels: res._lang === 'de' ? {} : Object.fromEntries([...ki.STAATEN, ...Object.values(ki.REGIONEN).flat(), ...ki.LAENDER, ...ki.SCHULARTEN, ...Object.values(ki.PHASEN).flat(), ...Object.keys(ki.VERANSTALTUNGEN)].map((x) => [x, Langs.message(x, res._lang)])) })));
route('POST', '/api/ai/prompt', auth((req, res, { body, teacher }) => {
  const kind = wordsOf(teacher.id);
  send(res, 200, { prompt: ki.buildPrompt(body, 'chat', kind), params: ki.normalize(body, kind) });
}));
// Auftrag an die KI: Fächer, Oberthemen eines Fachs oder Kompetenzen eines Oberthemas aus dem Lehrplan suchen
route('POST', '/api/ai/curriculum', auth((req, res, { body, teacher }) => {
  const kind = wordsOf(teacher.id);
  send(res, 200, { prompt: ki.curriculumPrompt(body, kind), linked: body.linked ? ki.curriculumPrompt(body, kind, true) : undefined });
}));

route('PUT', '/api/surveys/:id', async (req, res, ctx) => {
  const { body, params } = ctx;
  const tid = ownerOf(ctx, params.id);
  if (!tid) return send(res, ctx.pupil ? 404 : 401, { error: ctx.pupil ? 'Nicht gefunden' : 'Bitte anmelden.' });
  if (!loadSurveys(tid)[params.id]) return send(res, 404, { error: 'Nicht gefunden' });
  const slideLimit = body.levels ? 320 : 150;
  if (Array.isArray(body.questions) && body.questions.length > slideLimit && body.questions.some(q => q?.type === 'scale' && q.statements)) {
    return send(res, 400, { error: `Nach dem Aufteilen der Skalen sind es zu viele Folien. Bitte auf höchstens ${slideLimit} Folien kürzen.` });
  }
  const warnings = await absorbMedia(body);
  const all = loadSurveys(tid);
  const old = all[params.id];
  if (!old) return send(res, 404, { error: 'Nicht gefunden' });
  if (body.offlineSync && old.draftRevision && old.draftRevision === body.draftRevision) return send(res, 200, old);
  if (body.offlineSync && (!ctx.teacher || ctx.teacher.id !== tid || old.folder || team.accessInfo(ctx.teacher.id, tid, old.id).members)) {
    return send(res, 409, { error: 'Gemeinsame Präsentationen können nur online bearbeitet werden.' });
  }
  // Inzwischen von einem anderen Gerät gespeichert → aktuellen Stand zurück, der Editor führt zusammen
  const version = old.version || 0;
  if (body.baseVersion != null && Number(body.baseVersion) !== version) return send(res, 409, { error: 'Inzwischen auf einem anderen Gerät geändert.', survey: old });
  if (body.curriculum === undefined && old.curriculum) body.curriculum = old.curriculum; // ältere App kennt die Angabe nicht (null = entfernt)
  all[params.id] = { ...cleanSurvey(body), id: old.id, ...keepMeta(old), version: version + 1, createdAt: old.createdAt, updatedAt: Date.now() };
  if (body.offlineSync) {
    const saved = all[params.id];
    saved.draftRevision = str(body.draftRevision, 40);
    // Der Upload kann Stunden nach der Bearbeitung erfolgen. updatedAt dient weiter als Cache-Version.
    if (Number.isSafeInteger(body.editedAt) && body.editedAt > 0) saved.editedAt = Math.min(saved.updatedAt, body.editedAt);
  }
  saveSurveys(tid, all);
  collab.changed(tid, old.id, version + 1, str(body.cid, 24));
  send(res, 200, warnings.length ? { ...all[params.id], warnings } : all[params.id]);
}, { limit: 40 * 1024 * 1024 });

// ---- Favoriten: Folien (oder Fragen) mit eigenem Namen merken und in jede Präsentation einfügen. Gespeichert wird nur der
// Inhalt – Farbe und Design kommen beim Einfügen von der Präsentation, in die die Folie kommt.
const FAV_MAX = 100;
const favOut = (f) => ({ id: f.id, name: f.name, q: f.q, at: f.at });
/** Element für die Favoriten: bereinigt, ohne Bezug zur alten Präsentation (Haltepunkt, „während der Folie“, Stufe) */
function favQuestion(raw) {
  const q = cleanQuestion(raw && typeof raw === 'object' ? raw : {});
  delete q.at; delete q.during; delete q.lvl;
  return q;
}
route('GET', '/api/favorites', auth((req, res, { teacher }) => send(res, 200, loadFavs(teacher.id).map(favOut))));
route('POST', '/api/favorites', auth((req, res, { teacher, body }) => {
  const list = loadFavs(teacher.id);
  if (list.length >= FAV_MAX) return send(res, 400, { error: `Höchstens ${FAV_MAX} Favoriten – bitte erst einen löschen.` });
  const name = str(body.name, 60).trim();
  if (!name) return send(res, 400, { error: 'Bitte einen Namen eingeben.' });
  if (!body.question || typeof body.question !== 'object') return send(res, 400, { error: 'Keine Folie übergeben.' });
  const f = { id: id(5), name, q: favQuestion(body.question), at: Date.now() };
  list.unshift(f);
  saveFavs(teacher.id, list);
  send(res, 200, favOut(f));
}), { limit: 2 * 1024 * 1024 });
route('PUT', '/api/favorites/:id', auth((req, res, { teacher, params, body }) => {
  const list = loadFavs(teacher.id);
  const f = list.find((x) => x.id === params.id);
  if (!f) return send(res, 404, { error: 'Favorit nicht gefunden.' });
  if (body.name != null) { const name = str(body.name, 60).trim(); if (!name) return send(res, 400, { error: 'Bitte einen Namen eingeben.' }); f.name = name; }
  if (body.question && typeof body.question === 'object') { f.q = favQuestion(body.question); f.at = Date.now(); }
  saveFavs(teacher.id, list);
  send(res, 200, favOut(f));
}), { limit: 2 * 1024 * 1024 });
route('DELETE', '/api/favorites/:id', auth((req, res, { teacher, params }) => {
  const list = loadFavs(teacher.id);
  const keep = list.filter((x) => x.id !== params.id);
  if (keep.length === list.length) return send(res, 404, { error: 'Favorit nicht gefunden.' });
  saveFavs(teacher.id, keep);
  send(res, 200, { ok: true });
}));

// ---- Bilder (Lehrer): Upload als data-URL (aus dem Browser verkleinert) oder per Weblink
/** Erst die Erklärung zu den Bildrechten (moderation.js); der Editor fragt dann nach */
const needRights = (res) => send(res, 403, { code: 'IMAGE_RIGHTS', error: 'Bitte zuerst die Erklärung zu den Bildrechten bestätigen. QuizE fragt danach, wenn du im Browser ein Bild einfügst.' });
route('POST', '/api/media', async (req, res, { teacher, pupil, body }) => {
  if (!teacher && !pupil) return send(res, 401, { error: 'Bitte anmelden.' });
  if (teacher && blocks.rightsMissing(teacher)) return needRights(res);
  if (limited('media:' + (teacher ? teacher.id : 'p' + pupil.list[0].sid), teacher ? 120 : 60, 3600e3)) return send(res, 429, { error: 'Zu viele Bilder in kurzer Zeit.' });
  const [name, info] = body.url ? await Promise.all([fetchImage(imageLink(String(body.url).trim())), commons.lookup(body.url)]) : [storeDataUrl(body.data)];
  const buf = mediaBuf(name), size = buf.length;
  // Lokale Organisation: Der Server holt das Bild nur vom Link, gespeichert wird es auf dem Gerät
  if (teacher && localOrgs.on(teacher.id)) return send(res, 200, { id: name, size, data: `data:${MEDIA_MIME[name.split('.')[1]]};base64,${buf.toString('base64')}`, ...info });
  checkQuota(teacher, name, size); // zu viel → Datei bleibt ungenutzt liegen und wird später aufgeräumt
  send(res, 200, { id: name, size, ...info }); // Wikimedia Commons: mit Bildnachweis und Titel
}, { limit: 12 * 1024 * 1024 });

// ---- Vorschaubilder für Übersicht und Folienliste. Der Server kann Bilder nicht verkleinern (keine Bildbibliothek), das macht der
// Browser beim ersten Anzeigen und legt das Ergebnis hier ab. Je Konto, damit niemand anderen ein falsches Vorschaubild unterschieben kann.
// Datei: Breite und Höhe des Originals (je 2 Byte), dann das kleine Bild. Zählt nicht zum Speicherplatz des Kontos.
const THUMB_MAX = 400 * 1024;
route('GET', '/api/media-thumb/:name', auth((req, res, { teacher, params: { name } }) => {
  if (!MEDIA_RE.test(name)) return send(res, 404, { error: 'Bild nicht gefunden.' });
  if (blocks.imageBlocked(name)) return send(res, 410, { error: IMAGE_BLOCKED });
  let buf;
  try { buf = fs.readFileSync(path.join(thumbDir(teacher.id), name)); } catch { res.writeHead(204, { 'Cache-Control': 'no-store' }); return res.end(); }
  const headers = { 'Cache-Control': 'private, no-cache', ETag: `"${teacher.id}-${name}"`, 'X-Image-Size': buf.readUInt16BE(0) + 'x' + buf.readUInt16BE(2) };
  if (req.headers['if-none-match'] === headers.ETag) { res.writeHead(304, headers); return res.end(); }
  res.writeHead(200, { ...headers, 'Content-Type': MEDIA_MIME[sniffImage(buf.subarray(4))] || 'application/octet-stream', 'X-Content-Type-Options': 'nosniff', 'Content-Length': buf.length - 4 });
  res.end(buf.subarray(4));
}));
route('POST', '/api/media-thumb/:name', auth((req, res, { teacher, params: { name }, body }) => {
  if (!MEDIA_RE.test(name) || !fs.existsSync(path.join(MEDIA, name))) return send(res, 404, { error: 'Bild nicht gefunden.' });
  if (blocks.imageBlocked(name)) return send(res, 403, { error: IMAGE_BLOCKED });
  if (limited('thumb:' + teacher.id, 3000, 3600e3)) return send(res, 429, { error: 'Zu viele Bilder in kurzer Zeit.' });
  const buf = Buffer.from(String(body.data || '').replace(/^data:[^,]*,/, ''), 'base64'), size = [body.w, body.h];
  if (!sniffImage(buf) || buf.length > THUMB_MAX || !size.every((n) => Number.isInteger(n) && n > 0 && n < 65536)) return send(res, 400, { error: 'Bild nicht gefunden.' });
  const head = Buffer.alloc(4);
  head.writeUInt16BE(size[0], 0); head.writeUInt16BE(size[1], 2);
  fs.mkdirSync(thumbDir(teacher.id), { recursive: true });
  const file = path.join(thumbDir(teacher.id), name);
  if (!fs.existsSync(file)) fs.writeFileSync(file, Buffer.concat([head, buf]));
  send(res, 200, { ok: true });
}), { limit: 700 * 1024 });

// ---- Bilder-Ablage für die KI (siehe oben): ansehen, hochladen (im Browser verkleinert), entfernen
route('GET', '/api/ki-images', auth((req, res, { teacher }) => {
  send(res, 200, { images: kiImages(teacher.id).map(({ id, media, name, w, h, at }) => ({ id, media, name, w, h, at })), days: localOrgs.on(teacher.id) ? 1 : KIIMG_TTL / 864e5, max: KIIMG_MAX });
}));
route('POST', '/api/ki-images', auth((req, res, { teacher, body }) => {
  if (blocks.rightsMissing(teacher)) return needRights(res);
  if (limited('kiimg:' + teacher.id, 120, 3600e3)) return send(res, 429, { error: 'Zu viele Bilder in kurzer Zeit.' });
  if (kiImages(teacher.id).length >= KIIMG_MAX) return send(res, 400, { error: `Die Ablage ist voll (${KIIMG_MAX} Bilder). Bitte erst alte Bilder entfernen.` });
  const name = storeDataUrl(body.data);
  if (!localOrgs.on(teacher.id)) checkQuota(teacher, name, fs.statSync(path.join(MEDIA, name)).size);
  const e = addKiImage(teacher.id, name, body.name);
  send(res, 200, { id: e.id, media: e.media, name: e.name, w: e.w, h: e.h, at: e.at });
}), { limit: 12 * 1024 * 1024 });
route('DELETE', '/api/ki-images/:id', auth((req, res, { teacher, params }) => {
  if (!removeKiImage(teacher.id, params.id)) return send(res, 404, { error: 'Bild nicht gefunden.' });
  send(res, 200, { ok: true });
}));

// ---- Online teilen per Kurzlink (z. B. für Präsentationen mit Bildern)
const shareFile = (sid) => path.join(SHARES, sid + '.json');
const SHARE_RE = /^[A-Za-z0-9]{8}$/;
function newShareId() {
  const abc = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789'; // ohne leicht verwechselbare Zeichen
  let sid;
  do { sid = Array.from(crypto.randomBytes(8), (b) => abc[b % abc.length]).join(''); } while (fs.existsSync(shareFile(sid)));
  return sid;
}
/*
 * Nur Lehrkräfte mit Konto können den Link öffnen. Art des Links (beim Teilen gewählt):
 *  - copy:   Wer übernimmt, bekommt eine eigene Kopie (Stand beim letzten Öffnen des Teilen-Dialogs)
 *  - collab: Wer übernimmt, arbeitet in derselben Präsentation mit (wie „Gemeinsam bearbeiten“, siehe teamshare.js)
 */
const readShare = (sid) => (SHARE_RE.test(sid) ? readJson(shareFile(sid), null) : null);
route('POST', '/api/shares', auth((req, res, { teacher, body }) => {
  const all = loadSurveys(teacher.id);
  const s = all[str(body.surveyId, 24)];
  if (!s) return send(res, 404, { error: 'Präsentation nicht gefunden' });
  if (blocks.deckBlocked(s.id)) return send(res, 403, { error: DECK_BLOCKED });
  if (isIsolated(teacher)) return send(res, 403, { error: 'Dein Konto ist isoliert – Teilen mit anderen ‹Lehrkräften› ist nicht möglich. Als Datei (.quize) geht es weiterhin.' });
  if (!s.shareId || !SHARE_RE.test(s.shareId)) { s.shareId = newShareId(); saveSurveys(teacher.id, all); }
  const old = readShare(s.shareId);
  // ohne Angabe bleibt die Art des bestehenden Links; Präsentationen aus Gruppenordnern nur als Kopie
  let kind = body.kind === 'collab' || body.kind === 'copy' ? body.kind : (old && old.kind) || 'copy';
  if (s.folder) kind = 'copy';
  // Kopie-Link zeigt den Stand zum Zeitpunkt des letzten Teilens
  writeJson(shareFile(s.shareId), { id: s.shareId, owner: teacher.id, sid: s.id, kind, sharedAt: Date.now(), survey: cleanSurvey(s) });
  send(res, 200, { id: s.shareId, kind });
}));
/** Link abschalten (nur die Erstellerin) – wer schon mitarbeitet, bleibt dabei */
route('DELETE', '/api/shares/:sid', auth((req, res, { teacher, params }) => {
  const sh = readShare(params.sid);
  if (!sh || sh.owner !== teacher.id) return send(res, 404, { error: 'Link nicht gefunden' });
  try { fs.unlinkSync(shareFile(sh.id)); } catch { /* schon weg */ }
  const all = loadSurveys(teacher.id);
  const s = Object.values(all).find((x) => x.shareId === sh.id);
  if (s) { delete s.shareId; saveSurveys(teacher.id, all); }
  send(res, 200, { ok: true });
}));
/** Geteilte Präsentation für die Vorschau: Kopie → Schnappschuss, gemeinsam → aktueller Stand; null = ungültig oder nicht für viewer (isoliert) */
function shareView(sh, viewer) {
  if (blocks.deckBlocked(sh.sid)) return null;
  if (!canTeam(teachers[sh.owner], viewer)) return null;
  if (sh.kind !== 'collab') return sh.survey;
  const live = teachers[sh.owner] && loadSurveys(sh.owner)[sh.sid];
  return live && !live.folder ? cleanSurvey(live) : null;
}
route('GET', '/api/shares/:sid', auth((req, res, { teacher, params }) => {
  if (limited('share:' + clientIp(req), 600, 60e3)) return send(res, 429, { error: 'Zu viele Anfragen.' });
  const sh = readShare(params.sid);
  const s = sh && shareView(sh, teacher);
  if (!s) return send(res, 404, { error: 'Dieser Link ist ungültig oder wurde entfernt.' });
  const kind = sh.kind === 'collab' ? 'collab' : 'copy';
  send(res, 200, {
    ...s, sharedAt: sh.sharedAt, kind, from: team.fullName(teachers[sh.owner]),
    own: sh.owner === teacher.id, member: kind === 'collab' && (sh.owner === teacher.id || !!team.collabOwner(teacher.id, sh.sid)),
  });
}));
/** Übernehmen: Kopie in die eigene Sammlung oder als Mitarbeitende:r in die gemeinsame Präsentation */
route('POST', '/api/shares/:sid/accept', auth((req, res, { teacher, params }) => {
  const sh = readShare(params.sid);
  const s = sh && shareView(sh, teacher);
  if (!s) return send(res, 404, { error: 'Dieser Link ist ungültig oder wurde entfernt.' });
  if (sh.kind === 'collab') {
    if (sh.owner === teacher.id) return send(res, 200, { surveyId: sh.sid, kind: 'collab' });
    if (!team.join(sh.owner, teacher.id, sh.sid, s.title)) return send(res, 400, { error: 'An dieser Präsentation arbeiten schon zu viele ‹Lehrkräfte› mit.' });
    return send(res, 200, { surveyId: sh.sid, kind: 'collab' });
  }
  if (limited('shareCopy:' + teacher.id, 120, 3600e3)) return send(res, 429, { error: 'Zu viele Kopien in kurzer Zeit.' });
  const all = loadSurveys(teacher.id);
  if (Object.keys(all).length >= 500) return send(res, 400, { error: 'Zu viele Präsentationen.' });
  const now = Date.now();
  const c = { ...cleanSurvey(s), id: id(6), createdAt: now, updatedAt: now };
  all[c.id] = c;
  saveSurveys(teacher.id, all);
  send(res, 200, { surveyId: c.id, kind: 'copy' });
}));
route('DELETE', '/api/surveys/:id', auth((req, res, { teacher, params }) => {
  const all = loadSurveys(teacher.id);
  const old = all[params.id];
  if (old && old.shareId && SHARE_RE.test(old.shareId)) { try { fs.unlinkSync(shareFile(old.shareId)); } catch { /* schon weg */ } }
  delete all[params.id];
  saveSurveys(teacher.id, all);
  if (old) team.removeSurvey(teacher.id, params.id); // gemeinsame Bearbeitung endet für alle
  if (old) talk.remove(teacher.id, params.id);
  dirs.unplace(teacher.id, params.id);
  if (old) collect.gone(teacher.id, params.id);
  send(res, 200, { ok: true });
}));

// ---- Sitzungen steuern (Lehrer)
// Nur während der synchronen Normalisierung sichtbar, danach gehören Bilder genau einer Sitzung.
const temporaryCount = () => [...sessions.values()].filter(s => s.ephemeral).length;
const guestCount = (oid) => [...sessions.values()].filter((s) => s.guestOrg === oid && s.phase !== 'ended').length;
const TEMP_MAX = 5; // Session-Server: gleichzeitige Sitzungen. Auf der Plattform gilt die Grenze der Organisation (orgs.js)
/** Ist für diese Person ohne Konto kein Platz mehr? → Antwort gesendet */
function guestFull(res, teacher) {
  if (!teacher.guestOrg) return temporaryCount() >= TEMP_MAX && (send(res, 429, { error: 'Session-Server ausgelastet.' }), true);
  const max = orgs.guestLimit(teacher.guestOrg);
  if (!max) return send(res, 403, { code: 'GUEST_OFF', error: 'Für deine Organisation sind Gast-Sitzungen ausgeschaltet.' }), true;
  if (guestCount(teacher.guestOrg) < max) return false;
  send(res, 429, { code: 'GUEST_LIMIT', error: `Deine Organisation hat schon die höchste Zahl gleichzeitiger Gast-Sitzungen erreicht (${max}). Bitte zuerst eine beenden.` });
  return true;
}
let pendingStarts = 0;
/** files: nur lokale Organisationen – Dateien aus dem Material (data als Data-URL) bleiben ebenfalls im Arbeitsspeicher */
function sessionSurvey(input, images, files) {
  if (!Array.isArray(input?.questions) || input.questions.length > 320) throw httpError(400, 'Ungültige Präsentation.');
  function image(data) {
    if (!data) return '';
    const match = /^data:image\/[a-z+.-]+;base64,([A-Za-z0-9+/=]+)$/i.exec(data);
    if (!match) throw httpError(400, 'Ungültiges Bild.');
    let buf = Buffer.from(match[1], 'base64');
    if (buf.length > MAX_IMG) throw httpError(413, 'Bild zu groß.');
    let ext = sniffImage(buf);
    if (!ext && SVG_START.test(buf.toString('utf8', 0, 2000))) {
      buf = cleanSvg(buf);
      ext = 'svg';
    }
    if (!ext) throw httpError(415, 'Ungültiges Bildformat.');
    if (files && blocks.imageBlocked(crypto.createHash('sha256').update(buf).digest('hex').slice(0, 24) + '.' + ext)) throw httpError(403, IMAGE_BLOCKED);
    const name = crypto.randomBytes(12).toString('hex') + '.' + ext;
    images.set(name, buf);
    return name;
  }
  for (const q of input.questions) {
    if (!q || typeof q !== 'object') throw httpError(400, 'Ungültige Folie.');
    q.image = image(q.imageData);
    q.image2 = image(q.image2Data);
    q.bg = image(q.bgData);
    if (Array.isArray(q.optionImages)) q.optionImages = q.optionImages.map(image);
  }
  let room = HO_TOTAL_MAX;
  input.materials = (Array.isArray(input.materials) ? input.materials : []).filter((m) => {
    if (m?.kind === 'link') return true;
    if (!files || m?.kind !== 'file' || !m.data) return false;
    const { ext, buf } = uploadedFile(m);
    if ((room -= buf.length) < 0) throw httpError(413, 'Zu viele Dateien in dieser Sitzung (zusammen höchstens 80 MB).');
    m.file = crypto.createHash('sha256').update(buf).digest('hex').slice(0, 24) + '.' + ext;
    m.size = buf.length;
    delete m.data;
    files.set(m.file, buf);
    return true;
  });
  return cleanSurvey(input, false, images);
}
const tooManySessions = (tid) => [...sessions.values()].filter((x) => x.teacherId === tid && !x.pupilSid && x.phase !== 'ended').length >= 5;
route('POST', '/api/sessions', (req, res, ctx) => {
  const { body, pupil } = ctx;
  // Lokale Organisation: Die App schickt die Präsentation mit, die Sitzung lebt nur im Arbeitsspeicher
  const isLocal = !!ctx.teacher && !SESSION_ONLY && localOrgs.on(ctx.teacher.id);
  const ephemeral = !!ctx.teacher?.ephemeral || isLocal;
  if (ctx.guest && !config.guestSessions) return send(res, 403, { error: 'Gastbetrieb wurde deaktiviert.' });
  if (ephemeral && !isLocal && guestFull(res, ctx.teacher)) return;
  // Minispiel ohne Präsentation (Übersicht → ＋ → Minispiel starten): direkt in den Warteraum
  if (body.game !== undefined) {
    if (!ctx.teacher) return send(res, 401, { error: 'Bitte anmelden.' });
    const game = cleanGame(body.game);
    if (!game) return send(res, 400, { error: 'Dieses Minispiel gibt es nicht.' });
    if (tooManySessions(ctx.teacher.id)) return send(res, 400, { error: 'Du hast schon 5 laufende Sitzungen. Bitte eine beenden.' });
    const g = createSession(ctx.teacher, { title: gameTitle(game.kind), questions: [] });
    g.game = game;
    if (isLocal) g.ephemeral = g.local = true;
    if (body.arcadeWait === true) g.arcadeWait = true;
    g.qaOff = true;
    return send(res, 200, { code: g.code, ...(ephemeral && !isLocal ? { key: g.remoteKey, device: ctx.device } : {}) });
  }
  const sid = str(body.surveyId, 24);
  const tid = ephemeral ? ctx.teacher.id : ownerOf(ctx, sid);
  if (!tid) return send(res, pupil ? 404 : 401, { error: pupil ? 'Präsentation nicht gefunden' : 'Bitte anmelden.' });
  const teacher = ctx.teacher || teachers[tid]; // Sitzung gehört der Person, die startet (auch bei gemeinsamen Präsentationen)
  const images = ephemeral ? new Map() : null, files = isLocal && filesAllowed(teacher) ? new Map() : null;
  if (isLocal) images.onDevice = true;
  const s = ephemeral ? sessionSurvey(body.survey, images, files) : loadSurveys(tid)[sid];
  if (!s) return send(res, 404, { error: 'Präsentation nicht gefunden' });
  if (!ephemeral && blocks.deckBlocked(s.id)) return send(res, 403, { error: DECK_BLOCKED });
  if (!s.questions.length) return send(res, 400, { error: 'Die Präsentation hat noch keine Folien.' });
  // Quiz mit Stufen: nur die Fragen der gewählten Stufe (ohne Angabe: die erste Stufe mit Fragen)
  let src = s, level = null;
  if (s.levels) {
    const has = (l) => s.questions.some((q) => q.lvl === l);
    if (body.level != null) {
      level = int(body.level, 0, 3, 0);
      if (!has(level)) return send(res, 400, { error: `Die Stufe „${LEVEL_NAMES[level]}“ hat noch keine Fragen.` });
    } else level = [0, 1, 2, 3].find(has);
    src = { ...s, levels: false, questions: s.questions.filter((q) => q.lvl === level).map(({ lvl, ...q }) => q) };
    if (s.outline) src.outline = s.outline.filter((x) => src.questions.some((q) => q.sec === x.id)); // nur Abschnitte dieser Stufe
  }
  if (!ctx.teacher) {
    // Schülergruppe: mehrere Sitzungen (z. B. zum Ausprobieren), aber nicht beliebig viele
    const run = [...sessions.values()].filter((x) => x.pupilSid === sid && x.phase !== 'ended');
    if (run.length >= 5) return send(res, 400, { error: 'Ihr habt schon 5 laufende Sitzungen. Bitte eine beenden.' });
  } else {
    if (tooManySessions(teacher.id)) return send(res, 400, { error: 'Du hast schon 5 laufende Sitzungen. Bitte eine beenden.' });
  }
  const sess = createSession(teacher, src, images);
  if (ephemeral) sess.images = images; else sess.deckId = s.id; // für Sperren (moderation.js)
  if (isLocal) { sess.ephemeral = sess.local = true; if (files) sess.files = files; }
  if (ephemeral && !isLocal && !sess.guestOrg && Object.hasOwn(Words.KINDS, body.words)) sess.words = body.words; // Session-Server kennt keine Organisationen
  // Im Klassenmodus ein gemeinsames Spiel wählen, anstatt ein festes Live-Spiel zufällig zu ersetzen.
  const together = int(body.teams, 0, TEAM_MAX, 0) < 2 && (body.coop || body.classScoring === 'average');
  const solo = body.mode === 'self' || !!body.teamPace; // dort laufen nur die Spiele, die eine Aufgabe sind
  const fixed = sess.survey.questions;
  const taken = new Set(fixed.map(q => q.mini === 'signal' ? 'sprint' : q.mini));
  fixed.forEach((q, i) => {
    if (q.type!=='content' || !q.mini) return;
    let how = together ? 'pick' : 'intro';
    if (q.mini === 'random') { // jetzt auslosen, möglichst kein Spiel doppelt
      const all = breakGames({ coop: together || solo }), rest = all.filter(k => !taken.has(k));
      const kind = shuffledGames(rest.length ? rest : all)[0];
      taken.add(kind);
      fixed[i] = { ...slotGame(kind, q.id, q.sec), ...(q.lvl != null ? { lvl: q.lvl } : {}) };
      if (solo) return; // eine gewöhnliche Aufgabe
      how = 'intro';
    } else if (q.mini === VOTE) {
      how = VOTE;
      if (!solo) fixed[i] = { ...slotGame('sprint', q.id, q.sec), ...(q.lvl != null ? { lvl: q.lvl } : {}) }; // Platzhalter bis zur Wahl
    }
    (sess.miniBreaks ||= {})[q.id] = how;
  });
  if (level != null) sess.level = level;
  if (body.arcadeWait === true) sess.arcadeWait = true; // Minispiele: Die Erklärung bleibt stehen, bis der Host startet. Ältere Oberflächen kennen das nicht, dort läuft der Countdown von selbst
  if (Langs.known(body.lang)) sess.lang = body.lang; // Sprache für Host und Teilnehmende (Startdialog)
  if (body.test === true) sess.test = true; // Testen im Startdialog: Ergebnisse werden nicht gespeichert
  if (s.folder) { sess.pupilSid = s.id; sess.group = s.group; } // auch wenn die Lehrkraft eine Schüler-Präsentation startet
  // direkt im eigenen Tempo starten (z. B. Übung / Hausaufgabe ohne Beamer)
  if (body.mode === 'self') { sess.mode = 'self'; sess.phase = 'open'; sess.startedAt = Date.now(); }
  if (body.world) sess.world = true;
  // Minispiele kommen zufällig, miniMode = wer das Spiel dann auswählt (randomArcade: frühere Angabe für „Zufall“)
  const miniMode = isSelf(sess) || body.teamPace ? null : ['random', 'host', 'vote'].includes(body.miniMode) ? body.miniMode : body.randomArcade === true ? 'random' : null;
  // 3D: Fragen zur Folie werden nicht per „Aufgabe stellen“ gestellt, sondern wie normale Fragen nacheinander gespielt (je ein Raum)
  if (sess.world) for (const q of sess.survey.questions) delete q.during;
  sess.layout = body.layout === 'adventure' ? 'adventure' : 'round';
  if (sess.world && body.control === 'stick') sess.control = 'stick'; // Steuerung: Joystick statt Antippen
  if (sess.world && sess.layout==='adventure') sess.route=planRoute(sess.survey.questions,worldRoom);
  if (body.hostImages && !sess.world) sess.hostImages = true; // Bilder nur auf dem Beamer, nicht auf den Handys
  if (body.fullSlides && sess.mode !== 'self') sess.fullSlides = true; // Live: Handys zeigen die ganze Folie (sonst nur den Titel)
  else if (body.noSlides && sess.mode !== 'self') sess.noSlides = true; // Live: Folien nur vorne, die Handys zeigen nur Fragen
  if (body.answersOnly && !sess.world && sess.mode !== 'self') sess.answersOnly = true; // Live: Frage und Bild nur vorne, auf den Handys nur die Antworten
  if (body.boardEach && !sess.world && sess.mode !== 'self') sess.boardEach = true; // Live: nach jeder Quizfrage die Rangliste (Plätze wechseln animiert)
  if (body.qa === false) sess.qaOff = true; // „Fragen zulassen“ aus: keine Fragen aus der Klasse (Standard: an)
  if (body.full === true) sess.full = true; // im Vollbild starten: Die Geräte erfahren es vor dem Beitreten
  if (body.gate === false) sess.noGate = true; // „Einlass bei Andrang“ aus: Auch bei sehr vielen Beitritten wartet niemand (Standard: an)
  if (body.qaAnon) sess.qaAnon = true; // Fragen aus der Klasse ohne Namen anzeigen (Standard: mit Namen)
  const errorsOff = body.errors === true && noErrors(sess); // von der Organisation abgeschaltet: Die Sitzung startet ohne
  if (body.errors === true && !errorsOff) sess.errors = true; // Lernheft: am Ende sieht jede Person ihre Fehler, der Host die häufigsten
  if (body.lockAnswers) sess.lockAnswers = true; // Antworten dürfen nach dem Absenden nicht mehr geändert werden
  if (body.events === false) sess.autoEvents = false; // Zufalls-Ereignisse (Standard: an)
  const name = str(body.name, 60);
  if (name) sess.name = name; // optionaler Name (z. B. „Klasse 5e“) – zum späteren Einordnen der Ergebnisse
  mixTasks(sess);
  if (body.shuffle === false) sess.shuffle = false; // Antworten mischen (Standard: an)
  else if (sess.mode !== 'self') shuffleSurvey(sess); // live: einmal für alle; im eigenen Tempo je Person (permOf)
  if (body.secret && sess.world) sess.secret = true; // geheim: die Handys sehen keine anderen Figuren, nur der Host
  const teams = int(body.teams, 0, TEAM_MAX, 0);
  if (teams >= 2) sess.teams = teams; // Teams gegeneinander (live und im eigenen Tempo)
  else if (body.classScoring === 'average' && hasQuiz(sess) && !body.teamPace) {
    sess.classScoring = 'average';
    sess.coop = true;
    sess.secret = false;
  }
  else if (body.coop && sess.mode !== 'self') sess.coop = true; // gemeinsam als Klasse nur live (alle gleichzeitig im selben Raum)
  if (body.teamPace && teams >= 2) { // Team-Pace: 3D-Abenteuer oder klassisch (2D)
    if (sess.mode === 'self' && sess.shuffle !== false) shuffleSurvey(sess);
    sess.mode = 'self'; sess.phase = 'lobby'; sess.startedAt = 0;
    if (body.paceScore === 'avg') sess.paceAvg = true; // Durchschnitt statt Votum: jede:r antwortet selbst (mit Zeitbonus), es zählt der Team-Durchschnitt
    sess.paceEvents = !!sess.world && body.events !== false && !sess.paceAvg; // zweite Chance (Teamvotum wiederholen) gibt es nur im 3D-Abenteuer mit Votum
    delete sess.hostImages; delete sess.fullSlides; delete sess.noSlides; delete sess.answersOnly; delete sess.boardEach;
    sess.secret = false; sess.autoEvents = false; sess.lockAnswers = false;
    sess.paces = Array.from({ length: teams }, () => freshPace(selfSteps(sess)[0] ?? sess.survey.questions.length));
  }
  if (miniMode) planArcade(sess, miniMode);
  send(res, 200, { code: sess.code, ...(errorsOff ? { errorsOff: true } : {}), ...(ephemeral && !isLocal ? { key: sess.remoteKey, device: ctx.device } : {}) });
}, { limit: 60 * 1024 * 1024 }); // so groß nur für lokale Organisationen, siehe handle()
route('GET', '/api/sessions/:code/status', (req, res, { teacher, params }) => {
  const s = controlledSession(teacher, params.code, req.headers['x-remote-key']);
  if (!s?.ephemeral) return send(res, 404, {});
  send(res, 200, { code: s.code, title: s.survey.title, survey: s.survey.title, name: s.name, createdAt: s.createdAt, ...(s.test ? { test: true } : {}),
    phase: s.phase, participants: s.participants.size, mode: s.mode, world: s.world, teams: s.teams,
    ...(isSelf(s) ? { done: selfProgress(s).done, online: s.studentClients.size } : {}) });
});
route('GET', '/api/sessions', (req, res, { teacher, pupil }) => {
  if (!teacher && !pupil) return send(res, 401, { error: 'Bitte anmelden.' });
  send(res, 200, [...sessions.values()].filter((x) => (teacher ? x.teacherId === teacher.id : ownSession(null, x.code, pupil)) && x.phase !== 'ended')
    .map((x) => ({ code: x.code, name: x.name || null, survey: x.survey.title, phase: x.phase, title: x.survey.title + (x.level != null ? ' · ' + LEVEL_NAMES[x.level] : ''), level: x.level != null ? LEVEL_NAMES[x.level] : null, group: x.group || null, surveyId: x.pupilSid || null, participants: x.participants.size, createdAt: x.createdAt, ...(x.test ? { test: true } : {}), ...(!isSelf(x) && x.index >= 0 ? { at: x.index + 1, of: x.survey.questions.length } : {}), mode: x.mode || 'live', world: !!x.world, secret: !!x.secret, coop: !!x.coop, teams: x.teams || 0,
      // eigenes Tempo: Teilnehmende kommen zu verschiedenen Zeiten → wie viele gerade verbunden und wie viele fertig sind
      ...(isSelf(x) ? { online: [...x.participants.keys()].filter((id) => (x.studentClients.get(id) || new Set()).size > 0).length, done: selfProgress(x).done } : {}) })));
});
/** Sitzung der Lehrkraft – oder der Schülergruppe, die sie mit ihrer eigenen Präsentation gestartet hat */
function bonusGame(key, qid, sec) {
  const game = MiniGames.games[key];
  return { ...cleanQuestion({ id: qid, type: 'quiz', mini: key, title: game.name, time: game.time, difficulty: 1 }),
    ...(sec ? { sec } : {}) };
}
/** Platz für ein beliebiges Minispiel. Spiele aus arcade-rules.js laufen dort als Runde; der Platz selbst ist keine Aufgabe */
const slotGame = (key, qid, sec) => (isPadGame(key) ? bonusGame(key, qid, sec)
  : { ...cleanQuestion({ id: qid, type: 'content', title: gameTitle(key) }), mini: key, ...(sec ? { sec } : {}) });
/** Spiele zur Auswahl auf einem eigenen Platz im Ablauf. Als Klasse gemeinsam geht es nur mit denen, die als Aufgabe laufen */
const breakGames = (s) => [...(s.coop ? [] : Object.keys(arcade.games).filter(k => k !== 'signal')), ...Object.keys(MiniGames.games)];
const shuffledGames = (keys) => shuffled(keys.length).map(i => keys[i]);
// Keine Einzelstimmen übertragen. Die Verteilung erscheint erst mit Ende der Wahl.
function pollView(s, pid) {
  const poll = s.miniPoll;
  if (!poll || s.phase !== 'mini') return;
  const { id, options, deadline, result } = poll;
  return { id, options, deadline, result, total: result?.total ?? Object.keys(poll.votes).length,
    mine: pid ? poll.votes?.[pid] : undefined };
}
function leaveMiniPoll(s) {
  const poll = s.miniPoll;
  if (!poll) return;
  // Auch beim Weiterblättern während der Animation bleibt die Wahl verbindlich.
  if (poll.result && currentQ(s)?.id === poll.qid) {
    s.survey.questions[s.index] = slotGame(poll.result.winner, poll.qid, currentQ(s).sec);
    s.miniBreaks[poll.qid] = 'intro';
  }
  delete s.miniPoll;
}
function armMiniPoll(s) {
  const poll = s.miniPoll;
  const until = poll.result?.until ?? poll.deadline;
  s.timer = setTimeout(() => {
    if (s.phase !== 'mini' || s.miniPoll !== poll || currentQ(s)?.id !== poll.qid) return;
    if (Date.now() < until) return armMiniPoll(s);
    if (!poll.result) {
      poll.result = MiniGames.ballotResult(poll.options,Object.values(poll.votes),Date.now(),crypto.randomInt);
      delete poll.votes;
      armMiniPoll(s);
    } else {
      leaveMiniPoll(s);
      s.timer = null;
    }
    pushAll(s);
  }, Math.max(0, until - Date.now()));
}

function ownSession(teacher, code, pupil) {
  const s = sessions.get(code);
  if (!s) return null;
  if (teacher) return s.teacherId === teacher.id ? s : null;
  const g = pupil && s.pupilSid && pupil.grant(s.pupilSid);
  return g && g.tid === s.teacherId ? s : null;
}
/** Lehrkraft (angemeldet), Schülergruppe (eigene Sitzung) oder Fernbedienung mit dem geheimen Schlüssel der Sitzung */
function controlledSession(teacher, code, key, pupil) {
  const s = sessions.get(code);
  if (!s) return null;
  if (teacher && s.teacherId === teacher.id) return s;
  if (pupil && ownSession(null, code, pupil)) return s;
  return key && s.remoteKey && safeEqual(String(key), s.remoteKey) ? s : null;
}
route('GET', '/api/sessions/:code/stream', (req, res, { teacher, pupil, params, query }) => {
  const s = controlledSession(teacher, params.code, query.get('key'), pupil);
  if (!s) return send(res, teacher || pupil || query.get('key') ? 404 : 401, { error: teacher || pupil ? 'Sitzung nicht gefunden' : 'Bitte anmelden.' });
  sseOpen(res);
  res.worldV = worldVersion(query);
  res.finalResults = s.ephemeral && query.get('results') === 'pdf';
  s.teacherClients.add(res);
  codes.trust(clientIp(req), s.code);
  sseSend(res, teacherState(s));
  if (s.world) pushWorld(s); // Figuren sofort zeigen, nicht erst bei der nächsten Bewegung
  req.on('close', () => s.teacherClients.delete(res));
});
route('POST', '/api/sessions/:code/control', (req, res, { teacher, pupil, params, body }) => {
  const s = controlledSession(teacher, params.code, req.headers['x-remote-key'], pupil);
  if (!s) return send(res, teacher || pupil || req.headers['x-remote-key'] ? 404 : 401, { error: teacher || pupil ? 'Sitzung nicht gefunden' : 'Bitte anmelden.' });
  if (s.phase === 'ended' && body.action !== 'leaderboard') return send(res, 409, { error: 'Die Sitzung ist bereits beendet.' });
  // Warteraum: geht immer, auch mitten im Minispiel
  if (body.action === 'admit' || body.action === 'refuse') {
    const n = gate[body.action](s, str(body.pid, 40));
    if (!n && body.action === 'admit' && s.participants.size >= MAX_PEOPLE) return send(res, 409, { error: 'Die Sitzung ist voll.' });
    return send(res, 200, { ok: true, n });
  }
  if (body.action === 'arcadeClose') {
    if (!s.arcade || body.id !== s.arcade.id) return send(res,409,{error:'Diese Runde ist vorbei.'});
    leaveArcade(s);
    return send(res,200,{ok:true});
  }
  if (body.action === 'arcadeGo') {
    if (!s.arcade || s.arcade.done || body.id !== s.arcade.id) return send(res,409,{error:'Diese Runde ist vorbei.'});
    beginArcade(s);
    return send(res,200,{ok:true});
  }
  if (s.arcade && s.phase !== 'ended') {
    if (body.action !== 'end' || body.advance) return send(res,409,{error:'Bitte zuerst das Minispiel schließen.'});
    closeArcade(s);
  }
  if (body.action === 'arcade') {
    let saved = false;
    const quizMax = arcadeQuizMax(s);
    const players = arcadePlayers(s);
    // Start im Warteraum eines Minispiels: gewählte Einstellungen, Teams höchstens so viele wie Personen
    if (s.game && body.kind === undefined) {
      const n = Math.min(s.game.teams, players.length);
      saved = true;
      body = { ...body, ...s.game, teams: n>=2 ? n : 0 };
    }
    if (quizMax==null || !gameTitle(body.kind))
      return send(res,409,{error:'Minispiele sind gerade nicht verfügbar.'});
    if (body.index!=null && body.index!==s.index) return send(res,409,{error:'Die Folie hat gewechselt. Bitte erneut auswählen.'});
    if (s.phase==='open' && (body.closeQuestion!==true || body.index!==s.index))
      return send(res,409,{error:'Bitte zuerst die laufende Frage schließen.'});
    if (!players.length) return send(res,409,{error:'Noch niemand verbunden.'});
    if (inSlot(body.kind) && !s.game) {
      // in der Sitzung: eine Aufgabe wie jede andere, mit den Teams des Quiz
      const q = currentQ(s);
      if (q && (q.type === 'video' || q.at != null)) return send(res,409,{error:'Dieses Spiel geht erst nach dem Video.'});
      if (s.survey.questions.length >= 200) return send(res,409,{error:'Die Sitzung hat schon zu viele Folien.'});
      if (s.phase === 'open') {
        closeQuestion(s);
        if (s.chance) return send(res,409,{error:'Zuerst die zweite Chance abschließen.'});
      }
      startPadGame(s, body.kind);
      return send(res,200,{ok:true});
    }
    const crew = arcade.isTeam(body.kind); // Team gegen Team: immer zwei bis vier Teams, allein gegen die Automatik
    let teams = body.teams ?? 0;
    if (crew && teams !== 'quiz') {
      if (teams !== 0 && (!Number.isInteger(teams) || teams<CREW_MIN || teams>CREW_MAX)) return send(res,409,{error:'Wähle zwei, drei oder vier Teams.'});
      teams = Math.min(teams || arcade.live(body.kind).teamCount(players.length), players.length);
    }
    const chosen = crew ? int(body.teams, CREW_MIN, CREW_MAX, CREW_MIN) : teams;
    if (teams === 'quiz') {
      if (!s.teams || players.some(p=>p.team==null) || new Set(players.map(p=>p.team)).size<2)
        return send(res,409,{error:'Mindestens zwei Quizteams müssen verbunden sein.'});
    } else if (teams !== 0) {
      if (!crew && (!Number.isInteger(teams) || teams<2 || teams>Math.min(TEAM_MAX,players.length)))
        return send(res,409,{error:'Wähle mindestens zwei Teams und höchstens eines pro Person.'});
      drawTeams(players,teams);
    }
    if(s.phase==='open') {
      closeQuestion(s);
      if(s.chance) return send(res,409,{error:'Zuerst die zweite Chance abschließen.'});
    }
    if (s.game && !saved) { // anderes Minispiel gewählt: gilt auch für die nächste Runde
      s.game = cleanGame({ ...body, teams: chosen });
      s.survey.title = gameTitle(s.game.kind);
    }
    if (s.game && s.index >= 0) clearPadGame(s); // vorher lief ein Spiel als Aufgabe
    if (inSlot(body.kind)) {
      s.teams = teams;
      players.forEach(p => { const x = s.participants.get(p.id); x.score = 0; if (teams) x.team = p.team; else delete x.team; });
      for (const p of s.participants.values()) assignTeam(s, p); // gerade nicht verbunden: kommt beim Zurückkehren mit ins Spiel
      startPadGame(s, body.kind);
      return send(res,200,{ok:true});
    }
    startArcade(s,body.kind,quizMax,players,body.local === true,teams!==0,null,body.rounds===5 ? 5 : 3);
    return send(res,200,{ok:true});
  }
  if (s.phase === 'mini' && s.miniPoll && ['miniStart','leaderboard','timer','startNow'].includes(body.action))
    return send(res, 409, { error: 'Die Spielwahl läuft noch.' });
  if (['miniPick', 'miniStart', 'miniBack'].includes(body.action)) {
    const q = currentQ(s);
    if (s.phase !== 'mini' || s.leaderboard || !q || body.qid !== q.id || !s.miniBreaks?.[q.id])
      return send(res, 409, { error: 'Die Auswahl ist nicht mehr offen.' });
    if (body.action === 'miniPick') {
      if (s.miniBreaks[q.id] !== 'pick' || !pickOptions(s, q).includes(!s.coop && body.game === 'signal' ? 'sprint' : body.game))
        return send(res, 400, { error: 'Bitte ein verfügbares Spiel wählen.' });
      s.survey.questions[s.index] = slotGame(body.game, q.id, q.sec);
      s.miniBreaks[q.id] = 'chosen';
    } else if (body.action === 'miniBack') {
      if (s.miniBreaks[q.id] !== 'chosen') return send(res, 409, { error: 'Keine manuelle Auswahl.' });
      s.miniBreaks[q.id] = 'pick';
    } else {
      if (!['intro','chosen'].includes(s.miniBreaks[q.id]) || body.game !== q.mini) return send(res, 409, { error: 'Bitte zuerst das Spiel auswählen.' });
      if (!isPadGame(q.mini)) {
        if (s.coop) return send(res, 409, { error: 'Dieses Spiel geht nicht, wenn alle gemeinsam spielen.' });
        return send(res, 200, startSlotArcade(s, int(body.teams, 0, CREW_MAX, 0)) ? { ok: true } : { ok: true, skipped: true });
      }
      delete s.miniBreaks[q.id];
      gotoQuestion(s, s.index);
      return send(res, 200, { ok: true });
    }
    pushAll(s);
    return send(res, 200, { ok: true });
  }
  if (s.phase === 'mini' && ['close', 'open', 'reset', 'reveal'].includes(body.action))
    return send(res, 409, { error: 'Das Minispiel wartet auf den Start.' });
  if (body.action === 'reactions') {
    // Emojis im Warteraum an/aus (Schalter am Beamer, nur auf der Join-Anzeige) – gegen Emoji-Spam
    s.reactOff = body.on === undefined ? !s.reactOff : !body.on;
    if (s.reactOff) { clearTimeout(s._rTimer); s._rTimer = null; s.reactBuf = null; }
    pushAll(s);
    return send(res, 200, { ok: true, reactions: !s.reactOff });
  }
  if (body.action==='event' && body.kind==='secondChance') {
    if(!s.world || s.phase==='lobby' || s.leaderboard || (!isSelf(s) && !worldRoom(currentQ(s))))
      return send(res,409,{error:'Erst eine 3D-Aufgabe starten.'});
    if (s.paceAvg) return send(res,409,{error:'Die zweite Chance gibt es nur beim Teamvotum.'});
    const owners=chanceOwners(s).filter(o=>!o.chance && (o===s || (s.paces?o.pos:selfPos(s,o))<s.survey.questions.length));
    if(!owners.length) return send(res,409,{error:'Keine laufende Aufgabe.'});
    for(const o of owners) o.chancePending=body.cancel!==true;
    pushAll(s);
    return send(res,200,{ok:true,queued:!body.cancel});
  }
  if (body.action==='chanceNow') {
    if(isSelf(s) || s.phase!=='closed' || !s.chancePending || s.chance)
      return send(res,409,{error:'Keine zweite Chance vorgemerkt.'});
    if(!beginChance(s,s,s.index)) {
      stopNext(s); advanceLive(s);
    }
    return send(res,200,{ok:true});
  }
  if(isSelf(s) && ['mode','reset','end'].includes(body.action)) {
    for(const owner of chanceOwners(s)) {
      if(owner.chance) {
        resolveChance(s,owner);
        clearTimeout(chanceTimers.get(owner));
        delete owner.chance;
      }
      delete owner.chancePending;
    }
  }
  if(s.chance) {
    if(body.action==='close') { resolveChance(s,s); return send(res,200,{ok:true}); }
    if(['goto','leaderboard','end'].includes(body.action)) {
      resolveChance(s,s);
      delete s.chance;
      clearTimeout(chanceTimers.get(s));
    } else if(!['kick','ban','neutralName','rename','qaDone','qaDelete','qaMute','qaAllow'].includes(body.action))
      return send(res,409,{error:'Zuerst die zweite Chance abschließen.'});
  }
  if (s.paces) {
    if (body.action === 'teamStart' && s.phase === 'lobby') {
      s.startedAt = Date.now(); s.phase = 'open';
      s.paces.forEach((_, i) => updatePace(s, i));
      pushAll(s);
      return send(res, 200, { ok: true });
    }
    if (!['end', 'kick', 'ban', 'neutralName', 'rename', 'team', 'qaDone', 'qaDelete', 'qaMute', 'qaAllow', 'method'].includes(body.action))
      return send(res, 409, { error: 'Die Teams steuern ihren Fortschritt gemeinsam.' });
  }
  if (body.action === 'mode') {
    // Umschalten: live (alle gleichzeitig) ↔ self (jede/r im eigenen Tempo). Antworten bleiben erhalten.
    const to = body.mode === 'self' ? 'self' : 'live';
    if (to === s.mode) return send(res, 200, { ok: true });
    clearTimeout(s.timer); s.timer = null;
    clearSelfTimers(s);
    stopNext(s);
    s.leaderboard = false;
    s.mode = to;
    if (to === 'self') {
      leaveMiniPoll(s);
      s.deadline = 0; s.deadlineTotal = 0; s.startsAt = 0;
      s.phase = 'open';
      s.showResults = true; // im eigenen Tempo sieht die Lehrkraft die Ergebnisse live
      if (!s.startedAt) s.startedAt = Date.now();
      const q = currentQ(s);
      if (q && q.type === 'video') s.index = -1;
      for (const p of s.participants.values()) p.pos = null; // Startpunkt neu bestimmen (erste offene Frage)
      pushAll(s);
    } else gotoQuestion(s, s.index);
    return send(res, 200, { ok: true });
  }
  if (body.action === 'event') {
    // 3D-Ereignis (Erdbeben, Eis, …): ersetzt ein laufendes, endet nach 20 s von selbst; kind leer = jetzt beenden
    if (!s.world) return send(res, 409, { error: 'Kein 3D-Modus.' });
    const kind = str(body.kind, 20);
    if (kind && !WORLD_EVENTS.has(kind)) return send(res, 400, { error: 'Unbekanntes Ereignis.' });
    startWorldEvent(s, kind || null);
    return send(res, 200, { ok: true, event: s.wEvent });
  }
  if (body.action === 'autoEvents') {
    s.autoEvents = s.autoEvents === false; // an ↔ aus
    if (!s.autoEvents) clearTimeout(s._rndT);
    pushTeacher(s);
    return send(res, 200, { ok: true, autoEvents: s.autoEvents });
  }
  if (body.action === 'method') {
    // Arbeitsform (Einzel-, Partner-, Gruppenarbeit …): Symbol unten links am Beamer und auf allen Handys; key: null = ausblenden
    const k = body.key == null ? null : String(body.key);
    if (k && !METHODS.includes(k)) return send(res, 400, { error: 'Diese Arbeitsform gibt es nicht.' });
    s.method = k ? { k, at: Date.now() } : null;
    pushAll(s);
    return send(res, 200, { ok: true });
  }
  if (body.action === 'groups') {
    // Gruppen bilden (by: size|count, n: 2–4) oder mit off: true auflösen – live und im eigenen Tempo
    if (body.off) { s.groups = null; pushAll(s); return send(res, 200, { ok: true }); }
    if (s.teams || s.coop) return send(res, 409, { error: 'Diese Sitzung spielt schon in Teams.' });
    if (s.participants.size < 2) return send(res, 409, { error: 'Für Gruppen braucht es mindestens 2 Teilnehmende.' });
    formGroups(s, body.by === 'count' ? 'count' : 'size', int(body.n, 2, 4, 2));
    pushAll(s);
    return send(res, 200, { ok: true, groups: s.groups.list.length });
  }
  if (body.action === 'step') {
    // Aufzählung auf der aktuellen Folie Punkt für Punkt einblenden (→) bzw. zurücknehmen (←) – nur der Beamer
    s.step = int(body.step, 0, 999, 0);
    pushAll(s); // auch die Geräte der Klasse zeigen die Punkte im selben Takt
    return send(res, 200, { ok: true, step: s.step });
  }
  if (isSelf(s)) {
    // Eigenes Tempo: die Lehrkraft blättert nur für sich (Beamer), die Handys bleiben, wo sie sind
    switch (body.action) {
      case 'goto': {
        const i = int(body.index, -1, s.survey.questions.length - 1, 0);
        let to = i >= 0 && s.survey.questions[i].type === 'video' ? -1 : i;
        if (s.test && to < 0) to = selfSteps(s)[0] ?? -1; // Test: nie in den Warteraum
        if (to !== s.index) s.showResults = true; // „Verbergen“ gilt nur für die eine Folie (wie live)
        s.index = to;
        s.step = int(body.step, 0, 999, 0);
        s.leaderboard = false;
        pushTeacher(s);
        return send(res, 200, { ok: true });
      }
      case 'reveal': {
        // Quiz-Lösung vorne zeigen/verbergen (die Handys zeigen ihr Feedback sowieso direkt)
        const q = currentQ(s);
        if (!scored(q)) return send(res, 409, { error: 'Hier gibt es nichts aufzulösen.' });
        if (s.revealed.has(q.id)) s.revealed.delete(q.id); else s.revealed.add(q.id);
        pushTeacher(s);
        return send(res, 200, { ok: true });
      }
      case 'reset': {
        const q = currentQ(s);
        if (q) {
          const ans = s.answers.get(q.id);
          if (ans) for (const [pid, a] of ans) { const p = s.participants.get(pid); if (p && a.points) p.score -= a.points; }
          s.answers.delete(q.id);
          s.revealed.delete(q.id); delete s.coopRes[q.id];
          for (const p of s.participants.values()) {
            if (p.seen) delete p.seen[q.id];
            if (p.classTasks) delete p.classTasks[q.id];
            if (s.selfTimers) { clearTimeout(s.selfTimers.get(p.id + ':' + q.id)); s.selfTimers.delete(p.id + ':' + q.id); }
          }
          pushAll(s);
        }
        return send(res, 200, { ok: true });
      }
      case 'close': case 'open': case 'timer': case 'startNow': case 'launch':
        return send(res, 409, { error: 'Im eigenen Tempo nicht möglich.' });
      case 'end': clearSelfTimers(s); break; // weiter unten wie im Live-Modus
      default: break;
    }
  }
  switch (body.action) {
    case 'launch': {
      // Start-Countdown (10 s) im Warteraum; nochmal = abbrechen, now = sofort los
      if (s.phase !== 'lobby' || s.index >= 0 || !s.survey.questions.length) return send(res, 409, { error: 'Nur im Warteraum möglich.' });
      if (body.now) { gotoQuestion(s, 0); break; }
      if (s.launchAt || body.cancel) { stopLaunch(s); pushAll(s); break; }
      s.launchAt = Date.now() + int(body.sec, 3, 30, LAUNCH_SEC) * 1000;
      armLaunch(s);
      pushAll(s);
      return send(res, 200, { ok: true, launchAt: s.launchAt });
    }
    case 'goto':
      if (!isSelf(s) && Number(body.index)===s.index+1 && (s.chancePending || (s.phase==='open' && !scored(currentQ(s)))) && worldRoom(currentQ(s))) {
        if(s.phase==='open') {
          clearTimeout(s.timer); s.phase='closed';s.deadline=0;
          if(scored(currentQ(s))) { coopScore(s,currentQ(s));s.revealed.add(currentQ(s).id); }
        }
        if(beginChance(s,s,s.index)) break;
      }
      delete s.chancePending;
      gotoQuestion(s, int(body.index, -1, 999, 0), body.pos, { after: body.after, countdown: body.countdown, step: body.step }); break;
    case 'close': closeQuestion(s); break;
    case 'reveal': { // Ergebnisfolie einer Frage zur Folie auflösen (Quiz: Lösung, Abfrage: Ergebnis)
      const q = currentQ(s);
      if (!heldQ(s, q)) return send(res, 409, { error: 'Hier gibt es nichts aufzulösen.' });
      if (scored(q)) coopScore(s, q);
      s.revealed.add(q.id);
      s.showResults = true;
      pushAll(s);
      break;
    }
    case 'ask': { // Folie: Frage(n) zur Folie stellen (id = eine bestimmte, ohne id = alle)
      const q = currentQ(s);
      if (isSelf(s)) return send(res, 409, { error: 'Im eigenen Tempo nicht möglich.' });
      if (!q || q.type !== 'content' || s.leaderboard || !duringOf(s, s.index).length) return send(res, 409, { error: 'Zu dieser Folie gibt es keine Fragen.' });
      if (body.id != null && !duringOf(s, s.index).some((x) => x.id === body.id)) return send(res, 404, { error: 'Diese Frage gehört nicht zur Folie.' });
      askTasks(s, body.id != null ? [body.id] : null);
      pushAll(s);
      break;
    }
    case 'closeTask': { // Frage(n) zur Folie beenden (id oder all) – big: danach diese Frage groß zeigen
      const q = currentQ(s);
      if (isSelf(s)) return send(res, 409, { error: 'Im eigenen Tempo nicht möglich.' });
      if (!q || q.type !== 'content') return send(res, 409, { error: 'Hier gibt es keine Fragen zur Folie.' });
      const tk = slideTasks(s);
      if (body.big != null && tk.shown.includes(body.big)) tk.big = body.big;
      closeTasks(s, body.all ? null : [body.id]);
      if (tk.big && !tk.open.includes(tk.big) && !tk.seen.includes(tk.big)) tk.seen.push(tk.big);
      pushAll(s);
      break;
    }
    case 'taskBig': { // Frage zur Folie groß zeigen (id) bzw. zurück zur Folie (null)
      const q = currentQ(s);
      if (isSelf(s)) return send(res, 409, { error: 'Im eigenen Tempo nicht möglich.' });
      if (!q || q.type !== 'content') return send(res, 409, { error: 'Hier gibt es keine Fragen zur Folie.' });
      const tk = slideTasks(s);
      if (body.id == null) tk.big = null;
      else if (tk.shown.includes(body.id)) { tk.big = body.id; if (!tk.open.includes(body.id) && !tk.seen.includes(body.id)) tk.seen.push(body.id); }
      else return send(res, 404, { error: 'Diese Frage wurde noch nicht gestellt.' });
      pushAll(s);
      break;
    }
    case 'open': {
      const q = currentQ(s);
      if (q && q.type === 'content') { if (duringOf(s, s.index).length && !s.leaderboard) { askTasks(s, null); pushAll(s); } break; } // Folie: alle Fragen stellen
      const can = q && (q.type === 'content' ? duringOf(s, s.index).length > 0 : !scored(q) || q.during);
      if (can) { if (scored(q)) s.revealed.delete(q.id); s.phase = 'open'; pushAll(s); } // Quiz zur Folie: Lösung wieder verdecken
      break;
    }
    case 'world': s.world = !s.world; if (!s.world) { clearTimeout(s._evT); s.wEvent = null; stopNext(s); } pushAll(s); break;
    case 'coop': if (s.classScoring) break; s.coop = !s.coop; pushAll(s); break; // gilt ab der nächsten geöffneten Frage
    case 'qaShow': s.qaShown = s.qaShown === body.id ? null : str(body.id, 20) || null; pushTeacher(s); break;
    case 'qaDone': {
      const e = s.qa.find((x) => x.id === body.id);
      if (e) e.done = true;
      if (s.qaShown === body.id) s.qaShown = null;
      pushTeacher(s);
      break;
    }
    case 'qaDoneAll': { // alle offenen Fragen auf einmal erledigt
      for (const e of s.qa) if (!qaHidden(s, e)) e.done = true;
      s.qaShown = null;
      pushTeacher(s);
      break;
    }
    case 'results': {
      const q = currentQ(s);
      if (heldQ(s, q) && !scored(q)) { s.revealed.add(q.id); s.showResults = true; } // „Zeigen“ auf der Ergebnisfolie = auflösen
      else s.showResults = !s.showResults;
      pushAll(s); break;
    }
    case 'leaderboard': stopNext(s); if (s.leaderboard) boardSeen(s); s.leaderboard = !s.leaderboard; if (s.boardGo && s.boardGo.index == null) s.boardGo = null; pushAll(s); break;
    case 'holdNext': stopNext(s); pushAll(s); break; // 3D: automatisches Weiter nach der Auflösung anhalten
    case 'reset': {
      const q = currentQ(s);
      if (q) {
        const ans = s.answers.get(q.id);
        if (ans) for (const [pid, a] of ans) { const p = s.participants.get(pid); if (p && a.points) p.score -= a.points; }
        s.answers.delete(q.id);
        s.revealed.delete(q.id); delete s.coopRes[q.id];
        if (s.classScoring) for (const p of s.participants.values()) if (p.classTasks) delete p.classTasks[q.id];
        if (q.during) { s.phase = 'open'; s.showResults = true; pushAll(s); break; } // Ergebnisfolie: wieder für Antworten öffnen
        gotoQuestion(s, s.index);
      }
      break;
    }
    case 'hideEntry': {
      // groß gezeigte Frage zur Folie: Eintrag dort ausblenden (qid)
      const q = currentQ(s) && currentQ(s).type === 'content' && body.qid ? duringOf(s, s.index).find((x) => x.id === body.qid) : currentQ(s);
      const ans = q && s.answers.get(q.id);
      if (ans) for (const a of ans.values()) if (Array.isArray(a.value)) a.value = a.value.filter((e) => (typeof e === 'string' ? normWord(e) !== normWord(String(body.word || '')) : e.k !== body.k));
      pushTeacher(s);
      if (s.world && q && q.type === 'wordcloud') pushStudentsSoon(s); // ausgeblendetes Wort verschwindet auch im Brunnen
      break;
    }
    case 'addTask': { // Werkzeuge ▸ Abfrage hinzufügen: spontane Abfrage zur aktuellen Folie, sofort offen (nur diese Sitzung)
      const slide = currentQ(s);
      if (!slide || slide.type !== 'content' || s.phase === 'mini' || s.world || s.leaderboard) return send(res, 409, { error: 'Abfragen lassen sich nur auf einer Folie hinzufügen.' });
      const type = ADD_TASK_TYPES.includes(body.type) ? body.type : null;
      if (!type) return send(res, 400, { error: 'Diese Art von Abfrage gibt es hier nicht.' });
      if (!str(body.title, 400).trim()) return send(res, 400, { error: 'Bitte eine Frage eingeben.' });
      const options = type === 'choice' ? (Array.isArray(body.options) ? body.options : []).map((o) => str(o, 200).trim()).filter(Boolean).slice(0, 8) : undefined;
      if (type === 'choice' && options.length < 2) return send(res, 400, { error: 'Bitte mindestens zwei Antworten angeben.' });
      const during = duringOf(s, s.index);
      if (during.length >= 12 || s.survey.questions.length >= 320) return send(res, 409, { error: 'Zu dieser Folie gibt es schon genug Fragen.' });
      const nq = cleanQuestion({ type, title: body.title, ...(options ? { options, multi: !!body.multi } : {}) });
      while (s.survey.questions.some((x) => x.id === nq.id)) nq.id = id(4);
      nq.during = true;
      { const tt = int(body.time, 0, 600, 0); if (tt) nq.taskTime = tt; }
      if (slide.sec) nq.sec = slide.sec;
      if (slide.lvl != null) nq.lvl = slide.lvl;
      s.survey.questions.splice(s.index + 1 + during.length, 0, nq); // hinter die Fragen zur Folie (die Folie selbst bleibt an ihrem Platz)
      askTasks(s, [nq.id]); // gleich gestellt – wie „Frage stellen“ (kleines Fenster rechts am Beamer)
      pushAll(s);
      return send(res, 200, { ok: true, id: nq.id });
    }
    case 'kick': kickPupil(s, str(body.pid, 40)); pushTeacher(s); break;
    case 'ban': kickPupil(s, str(body.pid, 40), true); pushTeacher(s); break;
    case 'rename':
    case 'neutralName': {
      const p = s.participants.get(str(body.pid, 40));
      if (!p) return send(res, 404, { error: 'Diese Person ist nicht mehr in der Sitzung.' });
      const { name, status, error } = playerName(s.participants, p, body);
      if (error) return send(res, status, { error });
      setParticipantName(s, p, name);
      return send(res, 200, { ok: true, name });
    }
    case 'team': {
      // Warteraum: Person in ein anderes Team setzen. Im eigenen Tempo ist der Warteraum auch nach dem Start
      // sichtbar (jede:r sammelt eigene Punkte); bei Team-Pace hängt der Fortschritt am Team → nur vor dem Start.
      if (!s.teams) return send(res, 409, { error: 'Diese Sitzung spielt nicht in Teams.' });
      if (s.phase !== 'lobby' && (!isSelf(s) || s.paces || s.phase === 'ended')) return send(res, 409, { error: 'Teams lassen sich nur im Warteraum ändern.' });
      const p = s.participants.get(str(body.pid, 40));
      if (!p) return send(res, 404, { error: 'Diese Person ist nicht mehr in der Sitzung.' });
      if (!Number.isInteger(body.team) || body.team < 0 || body.team >= s.teams) return send(res, 400, { error: 'Dieses Team gibt es nicht.' });
      if (p.team !== body.team) {
        p.team = body.team;
        teamTint(s, p);
        pushAll(s);
        if (s.world) pushWorld(s);
      }
      return send(res, 200, { ok: true });
    }
    case 'qaDelete': {
      // unpassende Frage ganz entfernen (kommt auch nicht ins Ergebnis-Archiv)
      s.qa = s.qa.filter((x) => x.id !== body.id);
      if (s.qaShown === body.id) s.qaShown = null;
      pushTeacher(s);
      break;
    }
    case 'qaMute': {
      // Absender/in einer Frage (id) oder Person aus der Teilnehmerliste (pid) darf keine Fragen mehr stellen, bleibt aber in der Sitzung
      const byP = body.pid != null, e = byP ? null : s.qa.find((x) => x.id === body.id), p = s.participants.get(byP ? str(body.pid, 40) : e?.pid);
      if (!byP && !e) return send(res, 404, { error: 'Diese Frage gibt es nicht mehr.' });
      if (!p) return send(res, 404, { error: 'Diese Person ist nicht mehr in der Sitzung.' });
      muteQa(s, p, byP || !s.qaAnon ? 'byP' : 'byQ');
      pushAll(s);
      break;
    }
    case 'qaAllow': {
      const p = body.pid != null ? s.participants.get(str(body.pid, 40)) : null;
      allowQa(s, p ? qaMuteOf(s, p) : (s.qaMuted || []).find((m) => m.id === body.id), p || !s.qaAnon ? 'byP' : 'byQ');
      pushAll(s);
      break;
    }
    case 'qaBan': {
      // Absender/in einer Frage aus der Sitzung entfernen und sperren (die Lehrkraft erfährt den Namen nicht)
      const e = s.qa.find((x) => x.id === body.id);
      if (!e) return send(res, 404, { error: 'Diese Frage gibt es nicht mehr.' });
      if (e.pid && s.participants.has(e.pid)) kickPupil(s, e.pid, true);
      else { s.qa = s.qa.filter((x) => x.pid !== e.pid && x.id !== e.id); if (s.qaShown === e.id) s.qaShown = null; }
      pushTeacher(s);
      break;
    }
    case 'end':
      if(body.advance===true && s.index>=0 && nextLiveIndex(s)>=s.survey.questions.length && maybeArcade(s,{end:true})) break;
      endLiveSession(s); break;
    case 'startNow': {
      // Lesezeit/Countdown vorzeitig beenden: Frage sofort freigeben, Quiz-Timer rückt entsprechend vor
      const early = s.startsAt - Date.now();
      if (s.phase !== 'open' || early <= 0) break;
      s.startsAt = 0;
      s.qStart -= early;
      if (s.deadline) {
        s.deadline -= early;
        clearTimeout(s.timer);
        s.timer = setTimeout(() => closeQuestion(s), Math.max(0, s.deadline - Date.now()) + LATE_MS);
      }
      pushAll(s);
      break;
    }
    case 'timer': {
      // Countdown von Hand (z. B. 30 s) – danach ist die Abstimmung zu. sec = 0 bricht ab.
      const q = currentQ(s);
      const timedQuiz = scored(q) && q.time && !q.during;
      if (!q || s.phase !== 'open' || s.leaderboard || timedQuiz || q.type === 'video') return send(res, 409, { error: 'Hier gibt es keinen Countdown.' });
      clearTimeout(s.timer); s.timer = null;
      const sec = int(body.sec, 0, 600, 30);
      s.deadline = sec ? Date.now() + sec * 1000 : 0;
      s.deadlineTotal = sec * 1000;
      if (sec) s.timer = setTimeout(() => closeQuestion(s), sec * 1000 + LATE_MS);
      pushAll(s);
      break;
    }
    default: return send(res, 400, { error: 'Unbekannte Aktion' });
  }
  send(res, 200, { ok: true });
});
/** Lernheft für den Host: Rangliste ohne Namen und alle Personen, mit ?pid= die Fehler einer Person */
route('GET', '/api/sessions/:code/errors', (req, res, { teacher, pupil, params, query }) => {
  const s = controlledSession(teacher, params.code, req.headers['x-remote-key'], pupil);
  if (!s) return send(res, 404, { error: 'Sitzung nicht gefunden' });
  if (!s.errors) return send(res, 200, { list: [], people: [] });
  const pid = query.get('pid');
  if (!pid && query.get('summary') === '1') {
    const { list, slips, goals, curriculum } = errorBook.session(s, errDone(s));
    return send(res, 200, { list: list.map(({ t, open }) => ({ t, open })),
      slips: slips.map(({ m, n, sure }) => ({ m, n, sure })), goals, curriculum });
  }
  send(res, 200, pid ? personErrors(s, s.participants.get(pid)) : errorBook.session(s, errDone(s)));
});
/** Lernheft einer Person für den Host */
function personErrors(s, p) {
  return { list: p ? errorBook.person(s, p, errDone(s), { host: true }) : [], slips: p ? errorBook.sourced(errorBook.personSlips(s, p, errDone(s)), [s.survey]) : [], goals: p ? errorBook.personGoals(s, p, errDone(s)) : [], ...(s.survey.curriculum ? { curriculum: s.survey.curriculum } : {}) };
}
/** Das ganze Lernheft auf einmal, wenn danach nichts mehr auf dem Server bleibt */
const allErrors = (s) => ({ all: errorBook.session(s, errDone(s)), people: Object.fromEntries([...s.participants.values()].map((p) => [p.id, personErrors(s, p)])) });
route('GET', '/api/sessions/:code/export', (req, res, { teacher, pupil, params }) => {
  const s = ownSession(teacher, params.code, pupil);
  if (!s) return send(res, 404, { error: 'Sitzung nicht gefunden' });
  send(res, 200, sessionReport(s));
});
function sessionReport(s) {
  return {
    title: sessLabel(s), theme: s.survey.theme, design: s.survey.design || null,
    date: new Date(s.createdAt).toISOString(),
    createdAt: s.createdAt,
    qa: s.qa.map((x) => x.text),
    participants: s.participants.size,
    ...(s.survey.outline ? { outline: s.survey.outline } : {}),
    questions: s.survey.questions.map((q) => ({ ...q, results: results(s, q) })),
    ...(s.classScoring ? { classScore: classStats(s, false, true) } : {}),
    leaderboard: hasQuiz(s) && !s.classScoring ? leaderboard(s, 1000) : undefined,
    ...errsKept(s),
  };
}

// ---- Ergebnis-Archiv (Lehrer)
route('GET', '/api/results', auth((req, res, { teacher }) => {
  send(res, 200, teacherResults(teacher.id).map((r) => ({ id: r.id, title: r.title, name: r.name || null, survey: r.survey || null, createdAt: r.createdAt, endedAt: r.endedAt, expiresAt: resultUntil(r), participants: r.participants, ...(r.errors ? { errors: r.errors.length } : {}), ...(r.classScore ? { classScore: { score: r.classScore.score, max: r.classScore.max } } : {}), count: r.questions.length })));
}));
route('GET', '/api/results/:id', auth((req, res, { teacher, params }) => {
  const r = teacherResults(teacher.id).find((x) => x.id === params.id);
  r ? send(res, 200, { ...r, expiresAt: resultUntil(r) }) : send(res, 404, { error: 'Nicht mehr vorhanden. Die Ergebnisse wurden gelöscht.' });
}));
route('DELETE', '/api/results/:id', auth((req, res, { teacher, params }) => {
  const keep = teacherResults(teacher.id).filter((x) => x.id !== params.id);
  if (keep.length) writeJson(resultsFile(teacher.id), keep); else { try { fs.unlinkSync(resultsFile(teacher.id)); } catch { /* weg */ } }
  send(res, 200, { ok: true });
}));

// ---- Material zur Präsentation: Datei hochladen (Rechte bestätigt) und abrufen
/** Hochgeladene Datei (Name + base64) prüfen → { name, ext, buf } oder Fehler mit verständlicher Meldung */
function uploadedFile(body) {
  const name = path.basename(str(body.name, 120).trim()).replace(/[\u0000-\u001f"\\/]/g, '') || 'Datei';
  const ext = ((name.match(/\.([A-Za-z0-9]{1,5})$/) || [])[1] || '').toLowerCase();
  if (!Object.hasOwn(HO_TYPES, ext)) throw httpError(400, 'Dieser Dateityp geht nicht. Möglich: PDF, Word, Excel, PowerPoint, OpenDocument, Bilder, Text, ZIP, Audio, Video.');
  const m = /^(?:data:[^;,]*;base64,)?([A-Za-z0-9+/=\s]+)$/.exec(String(body.data || ''));
  if (!m) throw httpError(400, 'Datei fehlt.');
  const buf = Buffer.from(m[1], 'base64');
  if (!buf.length) throw httpError(400, 'Die Datei ist leer.');
  if (buf.length > HO_FILE_MAX) throw httpError(413, 'Die Datei ist zu groß (höchstens 15 MB).');
  if (ext === 'pdf' && buf.subarray(0, 5).toString('latin1') !== '%PDF-') throw httpError(400, 'Das ist keine gültige PDF-Datei.');
  return { name, ext, buf };
}
route('POST', '/api/material', (req, res, { teacher, pupil, body }) => {
  if (!teacher && !pupil) return send(res, 401, { error: 'Bitte anmelden.' });
  if (limited('mat:' + (teacher ? teacher.id : 'p' + pupil.list[0].sid), 60, 3600e3)) return send(res, 429, { error: 'Zu viele Dateien in kurzer Zeit.' });
  if (!filesAllowed(teacher)) return send(res, 403, { error: FILES_OFF });
  if (body.rights !== true) return send(res, 400, { error: 'Bitte bestätigen, dass du die Rechte an der Datei besitzt.' });
  send(res, 200, saveMaterial(teacher, uploadedFile(body)));
}, { limit: 22 * 1024 * 1024 });
function saveMaterial(teacher, { name, ext, buf }) {
  if (!filesAllowed(teacher)) throw httpError(403, FILES_OFF);
  const file = crypto.createHash('sha256').update(buf).digest('hex').slice(0, 24) + '.' + ext; // gleiche Datei → gleicher Name
  checkQuota(teacher, file, buf.length);
  const f = path.join(MATERIAL, file);
  if (!fs.existsSync(f)) fs.writeFileSync(f, buf); else fs.utimesSync(f, new Date(), new Date());
  return { kind: 'file', file, name, ext, size: buf.length, title: name.replace(/\.[^.]+$/, ''), url: '/api/material/' + file };
}
route('GET', '/api/material/:file', (req, res, { params, query }) => {
  if (!matFileOk(params.file)) return send(res, 404, { error: 'Diese Datei gibt es nicht (mehr).' });
  const f = path.join(MATERIAL, params.file);
  const ext = params.file.split('.')[1];
  const name = String(query.get('name') || 'Material.' + ext).replace(/[\u0000-\u001f"\\/]/g, '').slice(0, 120);
  sendFile(res, { file: f, ext, name, cache: 'private, max-age=86400' });
});

// ---- Teilen während der Sitzung: Links und Dateien gehen sofort an alle Geräte.
// Hochgeladene Dateien werden nur durchgereicht: Inhalt im Arbeitsspeicher der Sitzung (x.buf), nie auf der Platte, nicht in
// data/sessions.json und damit in keinem Backup. Weg mit dem Entfernen, dem Ende der Sitzung oder einem Neustart des Servers.
// Material der Präsentation liegt ohnehin dauerhaft in data/material und wird von dort gelesen (x.mfile), nicht kopiert.
const HO_MAX = 20, HO_FILE_MAX = 15 * 1024 * 1024, HO_TOTAL_MAX = 80 * 1024 * 1024;
const HO_RAM_MAX = (Number(process.env.QUIZE_HANDOUT_RAM_MB) || 400) * 1024 * 1024; // alle Sitzungen zusammen
const HO_ID = /^[0-9a-f]{16}$/;
/** Was die Ausfall-Sicherung behalten darf: Links und Material der Präsentation – hochgeladene Dateien (nur RAM) nie */
function hoKeep(x) { return x.kind !== 'file' || !!x.mfile; }
function handoutRam() { let n = 0; for (const x of sessions.values()) for (const h of x.handouts || []) if (h.buf) n += h.buf.length; return n; }
const hoUrl = (s, x) => `/api/s/${s.code}/h/${x.id}`;
/** eigenes Tempo: Material, das an der Folie q hängt (Dateien nur, wenn Datei-Uploads für die Lehrkraft erlaubt sind) */
function selfMaterials(s, q) {
  if (!q || !Array.isArray(q.material) || !q.material.length) return [];
  const files = filesFor(s);
  return q.material.map((mid) => (s.survey.materials || []).find((m) => m.id === mid)).filter((m) => m && (m.kind === 'link' || files))
    .map((m) => (m.kind === 'link' ? { id: m.id, kind: 'link', title: m.title, url: m.url }
      : { id: m.id, kind: 'file', title: m.title, name: m.name, ext: m.ext, size: m.size || 0, url: `/api/s/${s.code}/sm/${m.id}` }));
}
function publicHandouts(s) {
  return (s.handouts || []).map((x) => (x.kind === 'link' ? { id: x.id, kind: 'link', title: x.title, url: x.url, at: x.at }
    : { id: x.id, kind: 'file', title: x.title, name: x.name, ext: x.ext, size: x.size, url: hoUrl(s, x), at: x.at })).map((y, i) => (s.handouts[i].mid ? { ...y, mid: s.handouts[i].mid } : y));
}
route('POST', '/api/sessions/:code/handouts', (req, res, { teacher, pupil, params, body }) => {
  const s = controlledSession(teacher, params.code, req.headers['x-remote-key'], pupil);
  if (!s) return send(res, teacher || pupil ? 404 : 401, { error: teacher || pupil ? 'Sitzung nicht gefunden' : 'Bitte anmelden.' });
  if (s.phase === 'ended') return send(res, 409, { error: 'Die Sitzung ist bereits beendet.' });
  if (!s.handouts) s.handouts = [];
  if (s.handouts.length >= HO_MAX) return send(res, 400, { error: `Höchstens ${HO_MAX} geteilte Inhalte je Sitzung – ältere zuerst entfernen.` });
  const title = str(body.title, 100).trim();
  const x = { id: id(8), at: Date.now() }; // 16 Hex-Zeichen
  if (body.material) {
    // Material der Präsentation teilen (Rechte wurden beim Anhängen bestätigt); schon geteilt → nichts doppelt
    const m = (s.survey.materials || []).find((y) => y.id === body.material);
    if (!m) return send(res, 404, { error: 'Dieses Material gibt es nicht mehr.' });
    const had = s.handouts.find((y) => y.mid === m.id);
    if (had) return send(res, 200, { ...publicHandouts(s).find((y) => y.id === had.id), again: true });
    if (m.kind === 'link') Object.assign(x, { kind: 'link', url: m.url, title: m.title });
    else {
      if (!filesFor(s)) return send(res, 403, { error: FILES_OFF });
      const src = path.join(MATERIAL, m.file), ram = s.files?.get(m.file);
      if (s.local ? !ram : !fs.existsSync(src)) return send(res, 404, { error: 'Die Datei fehlt.' });
      if (ram) Object.defineProperty(x, 'buf', { value: ram, enumerable: false });
      Object.assign(x, { kind: 'file', name: m.name, ext: m.ext, size: ram ? ram.length : fs.statSync(src).size, title: m.title, ...(ram ? {} : { mfile: m.file }) });
    }
    x.mid = m.id;
    s.handouts.push(x);
    pushAll(s);
    return send(res, 200, publicHandouts(s).find((h) => h.id === x.id));
  }
  if (body.kind === 'link') {
    let u;
    try { u = new URL(String(body.url || '').trim()); } catch { return send(res, 400, { error: 'Bitte einen gültigen Link eingeben (https://…).' }); }
    if (!/^https?:$/.test(u.protocol) || String(body.url).length > 2000) return send(res, 400, { error: 'Nur Links mit http:// oder https:// sind möglich.' });
    Object.assign(x, { kind: 'link', url: u.href, title: title || u.hostname.replace(/^www\./, '') });
  } else {
    if (!filesFor(s)) return send(res, 403, { error: FILES_OFF });
    if (body.rights !== true) return send(res, 400, { error: 'Bitte bestätigen, dass du die Rechte an der Datei besitzt.' });
    const { name, ext, buf } = uploadedFile(body);
    const used = s.handouts.reduce((a, h) => a + (h.size || 0), 0);
    if (used + buf.length > HO_TOTAL_MAX) return send(res, 413, { error: 'Zu viele Dateien in dieser Sitzung (zusammen höchstens 80 MB).' });
    if (handoutRam() + buf.length > HO_RAM_MAX) return send(res, 503, { error: 'Der Server teilt gerade sehr viele Dateien – bitte später noch einmal versuchen oder einen Link teilen.' });
    Object.defineProperty(x, 'buf', { value: buf, enumerable: false }); // nie mitserialisieren (Stand, Sicherung)
    Object.assign(x, { kind: 'file', name, ext, size: buf.length, title: title || name.replace(/\.[^.]+$/, '') });
  }
  s.handouts.push(x);
  pushAll(s);
  send(res, 200, publicHandouts(s).find((h) => h.id === x.id));
}, { limit: 22 * 1024 * 1024 });
route('DELETE', '/api/sessions/:code/handouts/:id', (req, res, { teacher, pupil, params }) => {
  const s = controlledSession(teacher, params.code, req.headers['x-remote-key'], pupil);
  if (!s) return send(res, teacher || pupil ? 404 : 401, { error: teacher || pupil ? 'Sitzung nicht gefunden' : 'Bitte anmelden.' });
  const x = (s.handouts || []).find((h) => h.id === params.id);
  if (!x) return send(res, 404, { error: 'Nicht gefunden.' });
  s.handouts = s.handouts.filter((h) => h !== x);
  pushAll(s);
  send(res, 200, { ok: true });
});
// Datei abrufen: die ID ist nicht zu erraten (wie ein geheimer Link) – ohne Anmeldung, damit sie sich im neuen Tab öffnen lässt
route('GET', '/api/s/:code/h/:id', (req, res, { params }) => {
  const s = sessions.get(params.code);
  const x = s && HO_ID.test(params.id) && (s.handouts || []).find((h) => h.id === params.id && h.kind === 'file');
  const f = x && x.mfile && path.join(MATERIAL, x.mfile);
  if (!x || !(x.buf || (f && fs.existsSync(f)))) return send(res, 404, { error: 'Diese Datei gibt es nicht mehr.' });
  sendFile(res, { file: f, buf: x.buf, ext: x.ext, name: x.name, cache: 'private, no-store' });
});

// Eigenes Tempo: Datei aus dem Material einer Folie (nur solange die Sitzung im eigenen Tempo läuft, nur Material, das an einer Folie hängt)
route('GET', '/api/s/:code/sm/:mid', (req, res, { params }) => {
  const s = sessions.get(params.code);
  const ok = s && isSelf(s) && s.phase !== 'ended' && filesFor(s) && /^[a-z0-9]{6,16}$/.test(params.mid)
    && s.survey.questions.some((q) => q.type === 'content' && Array.isArray(q.material) && q.material.includes(params.mid));
  const m = ok && (s.survey.materials || []).find((y) => y.id === params.mid && y.kind === 'file');
  const f = m && matFileOk(m.file) && path.join(MATERIAL, m.file), ram = m && s.files?.get(m.file);
  if (!ram && (s?.local || !f || !fs.existsSync(f))) return send(res, 404, { error: 'Diese Datei gibt es nicht (mehr).' });
  sendFile(res, { file: f, ...(ram ? { buf: ram } : {}), ext: m.ext, name: m.name, cache: 'private, no-store' });
});

// ---- Schüler
route('GET', '/api/s/:code', (req, res, { params, query, teacher }) => {
  if (limited('peek:' + clientIp(req), 3000, 60e3)) return send(res, 429, { error: 'Zu viele Versuche.' });
  const host = sessions.get(params.code);
  const ownerId = host?.teacherId || league.hostOf?.(params.code);
  const orgId = host?.guestOrg || (orgs && ownerId && orgs.context(ownerId).workOrgId);
  const privacyLink = orgId && orgs ? { privacyUrl: orgs.privacy.url({ id: orgId }) } : {};
  if (league.has(params.code)) return league.peek(req, res, { params, query, more: { ...playOf(teacher), ...privacyLink } });
  if (collect.has(params.code)) return collect.peek(req, res, { params });
  const s = sessions.get(params.code);
  if (!s || (s.phase === 'ended' && !query.get('pid'))) return send(res, 404, { error: 'Diese Sitzung gibt es nicht (mehr).' });
  const member = studentAuth(s, query.get('pid'), query.get('token')) || waiterAuth(s, query.get('pid'), query.get('token'));
  send(res, 200, { front: playerInfo(true), title: s.survey.title, lang: codeLang(s.code), ...(fixedLang(s.code) ? { langFixed: true } : {}), createdAt: s.createdAt, ended: s.phase === 'ended', teams: !!s.teams, world: !!s.world, ...(s.full ? { full: true } : {}), member: !!member, name: member?.name, ...(member ? { self: isSelf(s), avatar: member.avatar || null } : {}),
    theme: s.survey.theme || null, design: s.world ? null : s.survey.design || null, ...playOf(teacher), ...privacyLink }); // Design schon beim Beitreten
});
route('POST', '/api/s/:code/join', async (req, res, { params, body }) => {
  if (limited('join:' + clientIp(req), 1000, 60e3)) return send(res, 429, { error: 'Zu viele Versuche.' });
  const refused = playerRefused(req, body.api);
  if (refused) return send(res, 412, { error: refused, front: playerInfo() });
  if (league.has(params.code)) return league.join(req, res, { params, body });
  if (collect.has(params.code)) return collect.join(req, res);
  const s = sessions.get(params.code);
  if (!s || s.phase === 'ended') return send(res, 404, { error: 'Diese Sitzung gibt es nicht (mehr).' });
  if (s.participants.size >= MAX_PEOPLE) return send(res, 400, { error: 'Die Sitzung ist voll.' });
  const dev = str(body.dev, 40); // zufällige Kennung dieser Sitzung für Sperren und Umbenennungen
  if (dev && s.banned && s.banned.includes(dev)) return send(res, 403, { error: 'Du wurdest aus dieser Sitzung ausgeschlossen.', banned: true });
  let name = str(body.name, 20);
  if (!name) return send(res, 400, { error: 'Bitte einen Spitznamen eingeben.' });
  const fixed = dev && s.fixedNames && Object.hasOwn(s.fixedNames, dev) && s.fixedNames[dev]; // Der vom Host vergebene Name bleibt beim erneuten Beitritt bestehen.
  name = freeName(s, fixed || name);
  const p = { id: id(6), token: id(16), name, score: 0, joinedAt: Date.now(), ...(dev ? { dev } : {}) };
  // Figur gleich bei der Namenseingabe gewählt (3D-Figur bzw. in 2D-Sitzungen ein Emoji)
  if (body.avatar && typeof body.avatar === 'object') p.avatar = avatarOf(body.avatar);
  const how = gate.arrive(s, p);
  if (how === 'full') return send(res, 400, { error: 'Die Sitzung ist voll.' });
  codes.trust(clientIp(req), s.code);
  if (how === 'in') enterSession(s, p);
  send(res, 200, { pid: p.id, token: p.token, name: p.name, ...(p.team != null ? { team: p.team } : {}) });
});
const MAX_PEOPLE = 500;
/** Neue Person in die Sitzung aufnehmen */
function enterSession(s, p) {
  assignTeam(s, p);
  if (s.paces) { if (!s.paceAvg) p.score = s.paces[p.team].score; p.offlineAt = Date.now(); }
  teamTint(s, p);
  s.participants.set(p.id, p);
  if (s.paces) updatePace(s, p.team);
  joinGroup(s, p);
  pushTeacher(s);
  if (s.phase === 'lobby') pushStudentsSoon(s); // Warteraum: Anzahl bei allen aktualisieren
}
/** Verbindung steht: Aufgaben vormerken, Team-Pace, Stand senden */
function greetStudent(s, p, clients) {
  markClassTasks(s, p);
  if (s.paces) { delete p.offlineAt; updatePace(s, p.team); }
  sseAll(clients, studentState(s, p.id));
  pushTeacher(s);
  if (s.world) pushWorld(s);
}
/** Wartet auf Einlass: Name und Aussehen, sonst nichts aus der Sitzung */
const waitState = (g, p) => ({ role: 'student', waiting: true, now: Date.now(), name: p.name, theme: g.theme || null, design: g.design || null });
const byeClients = (clients, gone) => { for (const r of clients) { sseSend(r, { role: 'student', kicked: true, ...(gone ? { gone: true } : {}) }); r.end(); } };
const gate = joinGate({
  enter(s, p, clients) {
    p.name = freeName(s, p.name, false);
    enterSession(s, p);
    if (!clients.size) return;
    s.studentClients.set(p.id, clients);
    greetStudent(s, p, clients);
  },
  pull(s, pid) {
    const p = s.participants.get(pid);
    if (!p || [...s.answers.values()].some((m) => m.has(pid))) return null;
    const clients = s.studentClients.get(pid) || new Set();
    s.participants.delete(pid); s.studentClients.delete(pid);
    if (s.miniPoll?.votes) delete s.miniPoll.votes[pid];
    for (const g of s.groups?.list || []) { g.members = g.members.filter((x) => x !== pid); delete g.base[pid]; }
    if (s.paces) updatePace(s, p.team);
    delete p.team;
    pushTeacher(s);
    return { p, clients };
  },
  full: (s) => s.participants.size >= MAX_PEOPLE,
  wait: (s, p, clients) => sseAll(clients, waitState({ theme: s.survey.theme, design: s.world ? null : s.survey.design }, p)),
  bye: byeClients,
  changed: (s) => pushTeacher(s),
});
function studentAuth(s, pid, token) {
  const p = s && s.participants.get(String(pid || ''));
  return p && safeEqual(p.token, String(token || '')) ? p : null;
}
/** wie studentAuth(), für Personen im Warteraum */
const waiterAuth = (s, pid, token) => (s ? gate.find(s, pid, (p) => safeEqual(p.token, String(token || ''))) : null);
// Pro Sitzung einmal erstellen. Schlüssel bleiben bis zur jeweiligen Freigabe auf
// dem Server. Keine Lösungen, Lehrkraftnotizen oder gesperrten Materialdateien.
const sessionPacks = new WeakMap();
function sessionPack(s) {
  let pack = sessionPacks.get(s);
  if (pack) return pack;
  const entries = new Map(), slides = [], images = new Set();
  for (const question of s.survey.questions) {
    const q = pubQ(s, question);
    if (!q) continue;
    for (const name of [q.image, q.image2, q.bg, ...(q.optionImages || [])]) if (MEDIA_RE.test(name)) images.add(name);
    const json = JSON.stringify(q);
    const key = crypto.randomBytes(32), iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
    const data = Buffer.concat([iv, cipher.update(json, 'utf8'), cipher.final(), cipher.getAuthTag()]);
    entries.set(q.id, { json, ref: [slides.length, key.toString('base64')] });
    slides.push(data.toString('base64'));
  }
  const packId = id(12);
  pack = { id: packId, entries, payload: JSON.stringify({ id: packId, slides, images: [...images] }) };
  sessionPacks.set(s, pack);
  return pack;
}
route('POST', '/api/s/:code/deck', (req, res, { params, body }) => {
  const s = sessions.get(params.code);
  const p = studentAuth(s, body.pid, body.token);
  if (!p || s.phase === 'ended') return send(res, 403, { error: 'Keine aktive Teilnahme.' });
  if (limited('deck:' + p.id, 40, 60e3)) return send(res, 429, { error: 'Langsam :)' });
  const pack = sessionPack(s);
  if (body.ready) {
    if (pack.id !== body.ready) return send(res, 409, { error: 'Neue Präsentation.' });
    for (const client of s.studentClients.get(p.id) || []) {
      if (client.deckClient && client.deckClient === body.client) client.packReady = pack.id;
    }
    return send(res, 200, { ok: true });
  }
  res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'private, no-store' });
  res.end(pack.payload);
});
route('GET', '/api/s/:code/stream', (req, res, { params, query }) => {
  if (league.has(params.code)) return league.stream(req, res, { params, query });
  const s = sessions.get(params.code);
  const waits = waiterAuth(s, query.get('pid'), query.get('token'));
  const p = waits || studentAuth(s, query.get('pid'), query.get('token'));
  if (!p) return send(res, 403, { error: 'Nicht (mehr) Teil der Sitzung.' });
  sseOpen(res, true);
  res.worldV = worldVersion(query);
  res.deckClient = str(query.get('client'), 48);
  if (waits) gate.link(s, p.id, res); // lässt gleich ein oder zeigt die Warteansicht
  else {
    if (!s.studentClients.has(p.id)) s.studentClients.set(p.id, new Set());
    addStream(s.studentClients.get(p.id), res);
    greetStudent(s, p, [res]);
    gate.linked(s, p.id);
  }
  req.on('close', () => {
    gate.unlink(s, p.id, res);
    if (!s.participants.has(p.id)) return;
    const set = s.studentClients.get(p.id);
    if (set) { set.delete(res); if (!set.size) s.studentClients.delete(p.id); }
    if (s.paces && !s.studentClients.has(p.id)) { p.offlineAt = Date.now(); updatePace(s, p.team); }
    pushTeacher(s);
    if (s.world) pushWorld(s);
    autoClose(s, 5000); // wer offline geht, wird nicht mehr abgewartet (Gnadenfrist fürs Neuladen)
  });
});
route('POST', '/api/s/:code/arcade', (req,res,{params,body}) => {
  const s = sessions.get(params.code), p = studentAuth(s,body.pid,body.token);
  if (!p) return send(res,403,{error:'Nicht Teil der Sitzung.'});
  const g = s.arcade;
  if (!g || g.id !== body.id || s.phase === 'ended') return send(res,409,{error:'Runde vorbei.'});
  if (limited('arcade:'+p.id, 80, 10000)) return send(res,429,{error:'Langsamer tippen.'});
  const row = g.rows.find(r => r.id === p.id);
  if (g.live) {
    const rules = liveRules(g), accepted = rules.input(g,row,body,Date.now()), v = g.live.v;
    if (accepted && !arcade.isTeam(g.kind)) { // Teamspiele rechnet der laufende Takt weiter
      runLive(s); // rückt vor, wenn damit alle fertig sind
      if (g.live.v===v && rules.leads(g,row)) pushLive(s); // Auslöser der Spielleitung: sofort an alle
      else if (s.arcade===g && !g.done && g.live.v===v && !s._arcadeFrame) s._arcadeFrame = setTimeout(() => { // sonst nur den Beamer auffrischen, gebündelt
        s._arcadeFrame = null;
        if (s.arcade===g && !g.done) pushLive(s,false);
      },60);
    }
    return send(res,200,{accepted,live:rules.view(g,p.id)});
  }
  // In den schnellen Wellen zählt, was beim Tippen zu sehen war: Laufzeit im Netz bis 250 ms ausgleichen
  const now = Date.now(), seen = ['dive','orbit'].includes(g.kind) && Number.isFinite(body.at) ? Math.round(Math.min(now,Math.max(now-250,body.at))) : now;
  const accepted = arcade.press(g,row,body.key,seen,body.question);
  // Eingaben bündeln, ohne die komplette Präsentation oder die Handys neu zu rendern.
  if (accepted && !s._arcadeFrame) s._arcadeFrame = setTimeout(() => {
    s._arcadeFrame = null;
    if (s.arcade !== g || g.done) return;
    const frame = g.rows.map(r => [r.hits,r.turn,r.at,r.key,r.ok]);
    sseAll(s.teacherClients,{arcadeFrame:g.id,frame});
  },40);
  send(res,200,{accepted,...(row && g.kind==='puzzle' ? {row:arcadePad(s,p.id).row} : row && arcade.isMath(g.kind) ? {row:mathView(g,row)} : (g.local || g.kind==='hop') && row ? {row} : {})});
});
route('POST', '/api/s/:code/mini-vote', (req, res, { params, body }) => {
  const s = sessions.get(params.code);
  const p = studentAuth(s, body.pid, body.token);
  if (!p) return send(res, 403, { error: 'Nicht Teil der Sitzung.' });
  const poll = s.miniPoll;
  if (s.phase !== 'mini' || !poll || poll.id !== body.poll || poll.result || Date.now() >= poll.deadline)
    return send(res, 409, { error: 'Die Wahl ist beendet.' });
  if (!poll.options.includes(body.game)) return send(res, 400, { error: 'Unbekanntes Spiel.' });
  if (limited('mini:' + p.id, 30, 10000)) return send(res, 429, { error: 'Kurz warten …' });
  poll.votes[p.id] = body.game;
  pushStudent(s, p.id);
  pushTeacher(s);
  send(res, 200, { ok: true });
});
route('POST', '/api/s/:code/answer', async (req, res, { params, body }) => {
  if (league.has(params.code)) return league.answer(req, res, { params, body });
  const s = sessions.get(params.code);
  const p = studentAuth(s, body.pid, body.token);
  if (!p) return send(res, 403, { error: 'Nicht (mehr) Teil der Sitzung.' });
  if (limited('ans:' + p.id, 30, 10e3)) return send(res, 429, { error: 'Langsam :)' });
  const owner=chanceOwner(s,p);
  const r = owner?.chance && s.phase!=='ended' ? chanceAnswer(s,p,body,owner) : submitAnswer(s, p.id, body);
  send(res, r.error ? 400 : 200, r);
});
// Eigenes Tempo: vor/zurück (dir = 1 | -1). Überspringen ist erlaubt.
route('POST', '/api/s/:code/nav', async (req, res, { params, body }) => {
  if (league.has(params.code)) return league.nav(req, res, { params, body });
  const s = sessions.get(params.code);
  const p = studentAuth(s, body.pid, body.token);
  if (!p) return send(res, 403, { error: 'Nicht (mehr) Teil der Sitzung.' });
  if (!isSelf(s) || s.phase === 'ended') return send(res, 409, { error: 'Gerade nicht möglich.' });
  if (forwardOnly(s) && body.dir !== 1) return send(res, 409, { error: 'Auf der Abenteuerreise geht es nur vorwärts.' });
  if (limited('nav:' + p.id, 40, 10e3)) return send(res, 429, { error: 'Langsam :)' });
  if (s.paces) {
    const run = s.paces[p.team], q = paceItem(s, run);
    if (s.phase !== 'open' || body.dir !== 1 || !q || !readyStep(q) || q.id !== body.qid || run.result)
      return send(res, 409, { error: 'Dein Team geht gemeinsam weiter.' });
    if (!run.ready.includes(p.id)) run.ready.push(p.id);
    updatePace(s, p.team);
    return send(res, 200, { ok: true, state: studentState(s, p.id) });
  }
  const steps = selfSteps(s);
  const len = s.survey.questions.length;
  const pos = selfPos(s, p);
  const k = pos >= len ? steps.length : steps.indexOf(pos);
  const here = s.survey.questions[pos], clip = !!here && p.clip === here.id;
  /** Stand an alle Geräte dieser Person und als Antwort */
  const done = () => {
    s.lastActivity = Date.now();
    pushTeacher(s);
    const st = studentState(s, p.id);
    for (const r of s.studentClients.get(p.id) || []) sseSend(r, st);
    send(res, 200, { ok: true, state: st });
  };
  // Ende eines Videostücks, das auf einem anderen Gerät schon vorbei ist: nicht noch einen Schritt weiter
  const video = selfVideo(s, pos, clip);
  if (body.dir === 1 && !clip && !p.chance && onHold(p, here)) return send(res, 409, { error: 'Einen Moment noch …' });
  if (!p.chance && body.video && body.qid !== video?.id) return send(res, 200, { ok: true, state: studentState(s, p.id) });
  if (body.dir === -1 && !(clip ? changeable(s, here) : selfMayBack(s, p, k))) return send(res, 409, { error: 'Hier geht es nur vorwärts.' });
  if (clip && body.dir === -1) { delete p.clip; return done(); } // aus dem Video zurück zur Frage
  if(p.chance) {
    if(!p.chance.closed || body.qid!==p.chance.id || body.dir!==1)
      return send(res,409,{error:'Die zweite Chance läuft noch.'});
    delete p.chance;
  } else if(body.qid && body.qid!==s.survey.questions[pos]?.id && String(body.qid).startsWith('retry')) {
    return send(res,409,{error:'Die zweite Chance ist bereits vorbei.'});
  } else if(body.dir===1 && !clip && beginChance(s,p,pos)) {
    return send(res,200,{ok:true,state:studentState(s,p.id)});
  }
  const dir = body.dir === -1 ? -1 : 1;
  const nk = Math.max(0, Math.min(steps.length, k + dir));
  if (s.classScoring && dir > 0 && scored(s.survey.questions[pos])) {
    (p.classTasks ||= {})[s.survey.questions[pos].id] = true;
    pushFinished(s);
  }
  // nach einer Haltepunkt-Frage läuft erst das nächste Stück Video
  if (dir > 0 && here && !clip && selfVideo(s, pos, true)?.id === here.id + ':v') { p.clip = here.id; return done(); }
  delete p.clip;
  p.pos = nk >= steps.length ? len : steps[nk];
  if (p.pos >= len && !p.doneAt) { p.doneAt = Date.now(); pushFinished(s); } // zählt bei Punktgleichstand
  done();
});
// ---- 3D-Abenteuer: Figur wählen und Positionen der Figuren austauschen
// Jede Figur meldet ~6× pro Sekunde ihren Raum (Frage-ID bzw. lobby/final) und ihre Position.
// Gesammelt an alle verteilt (gebündelt alle 150 ms); jedes Handy zeigt nur die Figuren im selben Raum.
const AVATARS = 20, EMOJIS = 20, TINTS = 6, WORLD_TRAVEL = 3;
/** höchstens so viele Antwort-Tore im 3D-Raum: Eingang, Fragetafel und ggf. Bild brauchen je eine der 8 Wände (wie maxGates in public/world/room.js) */
function worldMaxGates(q) { return q && q.image ? 5 : 6; } // Funktion (nicht const): beim Wiederherstellen ruft updatePace → beginChance → worldRoom schon vor dieser Zeile
/** Hat die Frage im 3D-Modus einen eigenen Raum (Tore, Skala, Brunnen …)? Wie gameOf in public/world/world.js */
function worldRoom(q) {
  if (!q || q.during || q.mini) return false;
  const n = Array.isArray(q.options) ? q.options.length : 0, maxG = worldMaxGates(q);
  if ((q.type === 'quiz' || q.type === 'choice') && n >= 2 && n <= maxG) return true;
  if (q.type === 'wordcloud') return true;
  if (q.type === 'ranking') return n >= 2 && n <= 8;
  if (q.type === 'match' || q.type === 'group') return n >= 2;
  if (q.type === 'gap') return gapParse(q.text).words.length > 0;
  if (q.type === 'estimate') return q.max > q.min;
  if (q.type === 'scale') return q.max - q.min >= 1 && q.max - q.min <= 10;
  return false;
}
/** Figur aus Eingaben: { c, t } = 3D-Figur (auch als Bild in 2D), { e, t } = Emoji-Figur (nur 2D) – wie EMOJI_AVATARS in public/shared.js */
function avatarOf(b) {
  const t = int(b.t, 0, TINTS - 1, 0);
  return b.c == null && b.e != null ? { e: int(b.e, 0, EMOJIS - 1, 0), t } : { c: int(b.c, 0, AVATARS - 1, 0), t };
}
/** hat eine 3D-Spielfigur (Emoji-Figuren müssen in der Welt erst eine wählen) */
const hasFigure = (p) => !!p.avatar && p.avatar.c != null;
// Teams gegeneinander: Figurfarbe = Teamfarbe (Team Rot, Blau, Grün, Gelb, Lila, Schwarz → Figurfarbe 1, 0, 2, 4, 3, 5)
const TEAM_TINTS = [1, 0, 2, 4, 3, 5];
const TEAM_MAX = TEAM_TINTS.length; // höchstens 6 Teams (wie TEAMS in public/shared.js)
function teamTint(s, p) { if (s.teams && p.avatar && TEAM_TINTS[p.team] != null) p.avatar.t = TEAM_TINTS[p.team]; } // wie AVATAR_NAMES/AVATAR_TINTS in public/shared.js
// Ereignisse im 3D-Abenteuer (Lehrkraft löst aus, 20 s): allgemeine und je Landschaft zwei.
// Gleiche Liste wie public/world/events.js (EVENTS) – Anzeige und Wirkung entscheidet das Handy.
// Wert = Landschaft (null = überall); Reihenfolge der Landschaften wie public/world/biomes.js (Frage i → BIOME_ORDER[i % 8])
const WORLD_EVENTS = new Map([['quake', null], ['storm', null], ['fog', null], ['night', null], ['ice', 'frost'], ['avalanche', 'frost'],
  ['lava', 'glut'], ['ashfall', 'glut'], ['flood', 'kueste'], ['crabs', 'kueste'], ['sandstorm', 'wueste'], ['quicksand', 'wueste'],
  ['shrooms', 'moor'], ['frogs', 'moor'], ['boars', 'wald'], ['bees', 'wald'], ['leafwhirl', 'herbst'], ['chestnuts', 'herbst'], ['crystals', 'kristall'], ['float', 'kristall']]);
const BIOME_ORDER = ['wald', 'herbst', 'frost', 'glut', 'wueste', 'moor', 'kristall', 'kueste'];
const WORLD_EVENT_MS = 20e3;
// Zufalls-Ereignisse (beim Start abschaltbar): live je Frage mit 20 % Chance, im eigenen Tempo höchstens alle 60 s mit 20 %
const RANDOM_EVENT_P = Number(process.env.MS_EVENT_P || 0.2), RANDOM_SELF_EVERY = 60e3;
const RANDOM_EVENT_DELAY = process.env.MS_EVENT_DELAY ? Number(process.env.MS_EVENT_DELAY) : null; // nur für Tests
function startWorldEvent(s, kind, auto = false) {
  clearTimeout(s._evT);
  const now = Date.now();
  s.wEvent = kind ? { kind, at: now, until: now + WORLD_EVENT_MS, seed: crypto.randomInt(1, 2 ** 30), ...(auto ? { auto: true } : {}) } : null;
  // Schilde im betroffenen Raum fangen das Ereignis ab (und sind danach verbraucht)
  if (kind) for (const p of s.participants.values()) if (p.shield && eventHits(s, p, kind)) { p.shield = false; p.shieldAt = now; }
  if (kind) pushWorld(s);
  if (kind) s._evT = setTimeout(() => { s.wEvent = null; pushAll(s); }, WORLD_EVENT_MS + 50);
  pushAll(s);
}
/** zufälliges Ereignis, das zur Landschaft passt (biome null = nur die allgemeinen) */
function pickEvent(biome) {
  const list = [...WORLD_EVENTS].filter(([, b]) => !b || b === biome).map(([k]) => k);
  return list[crypto.randomInt(list.length)];
}
// ---- Schild-Powerups: je Raum 1–5 (nach Spielerzahl), jede/r trägt höchstens einen; ein Ereignis im eigenen Raum
// verbraucht ihn und schützt für dessen Dauer vor allen Folgen (langsamer, umgeworfen, eingefroren …)
const SHIELD_PICK_DIST = 4; // Toleranz zur zuletzt gemeldeten Position (auf dem Kurs weitergerechnet)
function shieldsFor(s, q) {
  if (!q || q.type === 'content' || q.type === 'video') return [];
  if (!s.shieldMap) s.shieldMap = {};
  if (!s.shieldMap[q.id]) {
    const players = Math.max(1, s.participants.size);
    const pos=s.survey.questions.findIndex(item=>item.id===q.id);
    const market = s.layout === 'adventure' && (s.route ? s.route[pos]?.place==='market' : pos%3===1) &&
      (q.type === 'quiz' || q.type === 'choice' ? q.options?.length <= 4 : ['scale','ranking','match','group','gap','estimate','wordcloud'].includes(q.type));
    const n = Math.max(1, Math.min(5, Math.ceil(players / 6) + crypto.randomInt(-1, 2)));
    const list = [];
    for (let tries = 0; list.length < n && tries < 60; tries++) {
      // zwischen Säule/Brunnen und den Runenkreisen vor den Toren, nicht zu dicht beieinander
      const a = (crypto.randomInt(3600) / 3600) * Math.PI * 2, r = 5 + (crypto.randomInt(900) / 100);
      const x = Math.round(Math.cos(a) * r * 100) / 100, z = Math.round(Math.sin(a) * r * 100) / 100;
      // Abstand zur Innenecke des Markts (5, -2) und den Auslagen halten.
      if (market && x > 4 && z > -3) continue;
      if (list.some((o) => Math.hypot(o.x - x, o.z - z) < 3.5)) continue;
      list.push({ id: id(4), x, z, by: null });
    }
    s.shieldMap[q.id] = list;
  }
  return s.shieldMap[q.id];
}
/** Frage, in deren Raum die Person gerade ist (live: die aktuelle; eigenes Tempo: die eigene) */
const roomQOf = (s, p) => (isSelf(s) ? s.survey.questions[selfPos(s, p)] : currentQ(s)) || null;
const roomIndexOf = (s, p) => (isSelf(s) ? selfPos(s, p) : s.index);
/** trifft das Ereignis den Raum der Person? (Landschafts-Ereignisse nur in ihrer Landschaft) */
function eventHits(s, p, kind) {
  const biome = WORLD_EVENTS.get(kind);
  if (!biome) return true;
  const i = roomIndexOf(s, p);
  return i >= 0 && i < s.survey.questions.length && (s.route?.[i]?.biome || BIOME_ORDER[i % BIOME_ORDER.length]) === biome;
}
const shieldActive = (s, p) => { const e = worldEvent(s); return !!(e && p.shieldAt === e.at); };
/** Schildstand für Handy bzw. Beamer: freie Schilde im Raum + eigener Schild */
function withShields(s, p, st) {
  if (!s.world || !p) return st;
  const q = roomQOf(s, p);
  if (q) st.shields = { key: 'q' + q.id, list: shieldsFor(s, q).filter((o) => !o.by).map(({ id: i, x, z }) => ({ id: i, x, z })) };
  st.shield = { has: !!p.shield, active: shieldActive(s, p) };
  return st;
}
const autoEventsOn = (s) => s.world && s.autoEvents !== false && s.phase !== 'ended' && !worldEvent(s);
/** live: beim Öffnen einer Frage würfeln; wenn ja, irgendwann während der Frage (nach der Lesezeit) */
function scheduleRandomEvent(s, index, lead) {
  clearTimeout(s._rndT);
  if (!autoEventsOn(s) || isSelf(s) || Math.random() >= RANDOM_EVENT_P) return;
  const q = s.survey.questions[index];
  s._rndT = setTimeout(() => {
    if (!autoEventsOn(s) || isSelf(s) || s.index !== index || s.phase !== 'open' || currentQ(s) !== q) return;
    startWorldEvent(s, pickEvent(s.route?.[index]?.biome || BIOME_ORDER[index % BIOME_ORDER.length]), true);
  }, RANDOM_EVENT_DELAY ?? lead + 4000 + crypto.randomInt(10000));
}
/** eigenes Tempo: alle stehen in verschiedenen Räumen → nur allgemeine Ereignisse, angestoßen durch Bewegung */
function maybeRandomSelfEvent(s) {
  const now = Date.now();
  if (!isSelf(s) || now - (s._rndAt || s.startedAt || now) < RANDOM_SELF_EVERY) { if (!s._rndAt) s._rndAt = now; return; }
  s._rndAt = now;
  if (!autoEventsOn(s) || Math.random() >= RANDOM_EVENT_P) return;
  startWorldEvent(s, pickEvent(null), true);
}
/** laufendes Ereignis (oder null) für den Zustand an Handys und Beamer */
function worldEvent(s) {
  const e = s.world && s.wEvent;
  return e && e.until > Date.now() ? e : null;
}
route('POST', '/api/s/:code/avatar', async (req, res, { params, body }) => {
  const s = sessions.get(params.code);
  const p = studentAuth(s, body.pid, body.token);
  if (!p) return send(res, 403, { error: 'Nicht (mehr) Teil der Sitzung.' });
  if (limited('ava:' + p.id, 20, 60e3)) return send(res, 429, { error: 'Langsam :)' });
  p.avatar = avatarOf(body);
  teamTint(s, p);
  s.lastActivity = Date.now();
  pushStudent(s, p.id);
  pushTeacher(s);
  pushWorld(s);
  send(res, 200, { ok: true, state: studentState(s, p.id) });
});
const num = (v, lim) => { const n = Number(v); return Number.isFinite(n) ? Math.max(-lim, Math.min(lim, Math.round(n * 100) / 100)) : 0; };
/**
 * Zeitpunkt einer Position in Server-Zeit, aus der Uhr des Handys (ct = dessen performance.now()) –
 * so stört das Schwanken des WLANs (Handy im Stromsparmodus, 0–150 ms) nicht: die anderen Geräte
 * spielen die Bewegung im Abstand auf, in dem sie wirklich passiert ist. Versatz = schnellste
 * Übertragung (Minimum), steigt langsam nach (Uhren laufen minimal auseinander); nach Neuladen neu.
 */
const hasTarget = (b) => Number.isFinite(b.tx) && Number.isFinite(b.tz);
function posStale(p, ct, arrived) {
  const c = Number(ct);
  if (!Number.isFinite(c) || c < 0 || p._wCt == null || p._wOff == null) return false;
  return c <= p._wCt && arrived - c - p._wOff <= 2000; // sonst: Seite neu geladen (Uhr beginnt bei 0)
}
function posTime(p, ct, arrived) {
  const c = Number(ct);
  if (!Number.isFinite(c) || c < 0) return arrived;
  p._wCt = c;
  const d = arrived - c;
  if (p._wOff == null || d < p._wOff || d - p._wOff > 2000) p._wOff = d;
  else p._wOff += (d - p._wOff) * 0.01;
  const at = Math.min(arrived, Math.round(c + p._wOff));
  p._wAt = Math.max(at, (p._wAt || 0) + 1); // nie rückwärts
  return p._wAt;
}
const WORLD_TICK = 100; // ms: so oft gehen die Figuren höchstens an alle
/** Was das Gerät an Figuren versteht: 2 = nur Änderungen mit Kurs, 1 = ganze Liste (ältere Seiten und Apps), 0 = keine (Fernbedienung) */
const worldVersion = (query) => ({ 0: 0, 2: 2 })[query.get('w')] ?? 1;
route('POST', '/api/s/:code/pos', async (req, res, { params, body }) => {
  const s = sessions.get(params.code);
  const p = studentAuth(s, body.pid, body.token);
  if (!p) return send(res, 403, { error: 'Nicht (mehr) Teil der Sitzung.' });
  if (!s.world) return send(res, 409, { error: 'Kein 3D-Modus.' });
  if (limited('pos:' + p.id, 80, 4e3)) return send(res, 429, { error: 'Langsam :)' });
  const arrived = Date.now();
  // überholt (WLAN: ältere Anfrage kommt nach einer neueren an) → verwerfen, sonst springt die Figur zurück
  if (posStale(p, body.ct, arrived)) return send(res, 200, { ok: true });
  p.w = { room: str(body.room, 30), x: num(body.x, 40), z: num(body.z, 40), r: num(body.r, 7), m: int(body.m, 0, 19, 0), e: int(body.e, 0, 15, 0), es: int(body.es, 0, 1e9, 0), t: arrived, at: posTime(p, body.ct, arrived),
    // Laufziel (Antippen): wohin die Figur gerade läuft – null = steht
    tx: hasTarget(body) ? num(body.tx, 40) : null, tz: hasTarget(body) ? num(body.tz, 40) : null,
    // Kurs (Geschwindigkeit, Drehung): damit rechnen alle weiter, bis die nächste Meldung kommt – ältere Geräte senden keinen
    ...(Number.isFinite(body.vx) && Number.isFinite(body.vz) ? { vx: num(body.vx, 15), vz: num(body.vz, 15), w: num(body.w, 4) } : {}) };
  pushWorld(s);
  maybeRandomSelfEvent(s);
  send(res, 200, { ok: true });
});
// Schild aufsammeln: wer zuerst kommt; höchstens einer pro Person
route('POST', '/api/s/:code/suggest', async (req, res, { params, body }) => {
  const s = sessions.get(params.code);
  const p = studentAuth(s, body.pid, body.token);
  if (!p) return send(res, 403, { error: 'Nicht Teil der Sitzung.' });
  if (limited('suggest:' + p.id, 6, 10e3)) return send(res, 429, {error:'Bitte kurz warten.'});
  const q = roomQOf(s,p);
  const run = s.paces?.[p.team];
  const deadline = run && q ? selfTiming(s,p,q).deadline : s.deadline;
  if (!s.world || s.secret || s.phase !== 'open' || q?.type !== 'quiz' || partial(q) || q.id !== body.qid ||
      (deadline && Date.now() >= deadline) || (run ? run.result : !isCoop(s,q)))
    return send(res,409,{error:'Teamrat geschlossen.'});
  const a = answerOf(s,q,p.id);
  if (!a || a.value[0] !== body.gate) return send(res,409,{error:'Wähle zuerst dieses Tor.'});
  if (body.active) recommendedVotes.add(a);
  else recommendedVotes.delete(a);
  coopPush(s);
  send(res,200,{ok:true,state:studentState(s,p.id)});
});
route('POST', '/api/s/:code/shield', async (req, res, { params, body }) => {
  const s = sessions.get(params.code);
  const p = studentAuth(s, body.pid, body.token);
  if (!p) return send(res, 403, { error: 'Nicht (mehr) Teil der Sitzung.' });
  if (!s.world || s.phase === 'ended') return send(res, 409, { error: 'Kein 3D-Modus.' });
  if (limited('shield:' + p.id, 10, 10e3)) return send(res, 429, { error: 'Langsam :)' });
  const q = roomQOf(s, p);
  const o = shieldsFor(s, q).find((x) => x.id === str(body.id, 10));
  if (!o || o.by) return send(res, 409, { error: 'Schon weg.', state: studentState(s, p.id) });
  if (p.shield) return send(res, 409, { error: 'Du hast schon einen Schild.', state: studentState(s, p.id) });
  const at = p.w && courseAt(p.w, Date.now() - (p.w.at || p.w.t)); // wo die Figur jetzt ist (gemeldet wird nur bei Kursänderung)
  if (!p.w || p.w.room !== 'q' + q.id || Math.min(Math.hypot(at[0] - o.x, at[1] - o.z), Math.hypot(p.w.x - o.x, p.w.z - o.z)) > SHIELD_PICK_DIST) return send(res, 409, { error: 'Zu weit weg.', state: studentState(s, p.id) });
  o.by = p.id;
  p.shield = true;
  pushTeacher(s); pushStudentsSoon(s); pushWorld(s);
  send(res, 200, { ok: true, state: studentState(s, p.id) });
});
/** Ort nach ms Millisekunden auf dem gemeldeten Kurs – gleiche Rechnung wie advance() in public/world/motion.js */
function courseAt(w, ms) {
  const t = Math.max(0, Math.min(1500, ms)) / 1000, v = Math.hypot(w.vx || 0, w.vz || 0);
  if (!v || !t) return [w.x, w.z];
  const h = Math.atan2(w.vx, w.vz), k = w.w || 0;
  if (Math.abs(k) < 0.05) return [w.x + w.vx * t, w.z + w.vz * t];
  return [w.x + (v / k) * (Math.cos(h) - Math.cos(h + k * t)), w.z + (v / k) * (Math.sin(h + k * t) - Math.sin(h))];
}
const WORLD_BACKLOG = 48 * 1024; // so viel darf bei einem langsamen Gerät noch unterwegs sein, sonst Pause und danach voller Stand
/**
 * Figuren verteilen. Geräte mit ?w=2 bekommen einmal den vollen Stand (f) und danach nur Änderungen:
 * u = neue/geänderte Figuren (ganze Zeile), m = neuer Kurs ([id, x, z, r, Haltung, Zeit − now, vx, vz, Drehung, Zielx, Zielz]),
 * g = nicht mehr da. Zusammengeführt wird in public/shared.js (worldMerge). Ältere Geräte bekommen wie früher immer die
 * ganze Liste; solange sich jemand bewegt, rechnet der Server ihnen die Zwischenpunkte aus.
 */
function pushWorld(s) {
  if (s._wTimer) return;
  // sofort, wenn der letzte Versand lange genug her ist – sonst zum nächsten Takt (gebündelt)
  s._wTimer = setTimeout(() => {
    s._wTimer = null;
    const now = Date.now(), t0 = performance.now();
    s._wLast = now;
    const self = isSelf(s) && !s.paces, prev = s._wRows || new Map(), rows = new Map();
    const groupOf = (p) => s.paces ? 't' + p.team : self ? p.w?.room ?? null : 'all'; // wer sieht wen: Team, Raum, alle
    let moving = false;
    for (const p of s.participants.values()) {
      if (!p.w || !hasFigure(p) || now - p.w.t > 120e3 || !s.studentClients.has(p.id)) continue;
      const w = p.w, at = w.at || w.t;
      // [13] = Zeitpunkt der Position (Server-ms): damit spielen die Geräte die Bewegung gleichmäßig ab
      // [14], [15] = Laufziel (null = keins); [16]–[18] = Kurs (null = älteres Gerät ohne Kurs)
      const row = [p.id, p.name, p.avatar.c, p.avatar.t, w.room, w.x, w.z, w.r, w.m, w.e || 0, w.es || 0, shieldActive(s, p) ? 2 : p.shield ? 1 : 0, p.team != null ? p.team : -1, at, w.tx ?? null, w.tz ?? null, w.vx ?? null, w.vz ?? null, w.w || 0];
      const course = !!(w.vx || w.vz) && now - at < 1500;
      moving ||= course;
      rows.set(p.id, { row, w, course, group: groupOf(p), sig: JSON.stringify([row.slice(1, 5), row.slice(9, 13)]) });
    }
    s._wRows = rows;
    const text = (v) => 'data: ' + JSON.stringify(v) + '\n\n';
    const cache = new Map();
    const packet = (kind, group) => {
      const key = kind + group;
      if (cache.has(key)) return cache.get(key);
      const mine = (x) => group === '*' || x.group === group;
      let out;
      if (kind === 'old') {
        const list = [];
        for (const x of rows.values()) if (mine(x)) {
          const r = x.row.slice(0, 16);
          if (x.course) { const [px, pz] = courseAt(x.w, now - r[13]); r[5] = Math.round(px * 100) / 100; r[6] = Math.round(pz * 100) / 100; r[13] = Math.max(now, r[13]); }
          list.push(r);
        }
        out = text({ w: list, now });
      } else if (kind === 'full') out = text({ w2: { f: 1, u: [...rows.values()].filter(mine).map((x) => x.row) }, now });
      else {
        const u = [], m = [], g = [];
        for (const [pid, x] of rows) {
          if (!mine(x)) continue;
          const o = prev.get(pid);
          if (!o || o.sig !== x.sig || !mine(o)) u.push(x.row);
          else if (o.w !== x.w) { const r = x.row; m.push([pid, r[5], r[6], r[7], r[8], r[13] - now, r[16], r[17], r[18], ...(r[14] != null ? [r[14], r[15]] : [])]); }
        }
        for (const [pid, o] of prev) if (mine(o)) { const x = rows.get(pid); if (!x || !mine(x)) g.push(pid); }
        out = u.length || m.length || g.length ? text({ w2: { ...(u.length ? { u } : {}), ...(m.length ? { m } : {}), ...(g.length ? { g } : {}) }, now }) : '';
      }
      cache.set(key, out);
      return out;
    };
    let old = false;
    const out = (client, group) => {
      if (group == null || client.worldV === 0) { client.worldG = null; return; }
      if (client.writableLength > WORLD_BACKLOG) { client.worldG = null; return; } // langsames Gerät: nichts aufstauen
      const v2 = client.worldV === 2, kind = !v2 ? 'old' : client.worldG === group ? 'diff' : 'full';
      if (v2) client.worldG = group; else old = true;
      const data = packet(kind, !v2 && self ? '*' : group);
      if (data) try { client.write(data); } catch { /* Verbindung weg */ }
    };
    // geheimer Modus: die Handys bekommen die anderen Figuren gar nicht erst (nicht nur ausgeblendet)
    const hidden = s.secret && !s.paces;
    for (const [pid, set] of s.studentClients) {
      const p = s.participants.get(pid);
      if (p) for (const client of set) out(client, hidden ? null : !self || client.worldV === 2 ? groupOf(p) : 'all');
    }
    // Beamer: 3D-Überblick (im Teamtempo bekommt er keine Positionen)
    if (!s.paces) for (const client of s.teacherClients) out(client, '*');
    if (old && moving) pushWorld(s); // ältere Geräte brauchen laufend Zwischenpunkte
    if (metrics) metrics.push(s.code, performance.now() - t0);
  }, Math.max(0, WORLD_TICK - (Date.now() - (s._wLast || 0))));
}

// Emoji-Reaktionen aus der Lobby: gesammelt und gebündelt an den Beamer (auch bei 30 Klicks/Sekunde)
const REACTIONS = 6; // wie REACTIONS in public/shared.js
route('POST', '/api/s/:code/react', async (req, res, { params, body }) => {
  const s = sessions.get(params.code);
  const p = studentAuth(s, body.pid, body.token);
  if (!p) return send(res, 403, { error: 'Nicht (mehr) Teil der Sitzung.' });
  if (s.phase !== 'lobby') return send(res, 409, { error: 'Gerade nicht möglich.' });
  if (s.reactOff) return send(res, 409, { error: 'Emojis sind gerade ausgeschaltet.' });
  const e = body.e;
  if (!Number.isInteger(e) || e < 0 || e >= REACTIONS) return send(res, 400, { error: 'Unbekannt.' });
  if (limited('react:' + p.id, 12, 6e3)) return send(res, 429, { error: 'Langsam :)' });
  if (!s.reactBuf) s.reactBuf = new Array(REACTIONS).fill(0);
  s.reactBuf[e]++;
  if (!s._rTimer) {
    s._rTimer = setTimeout(() => {
      s._rTimer = null;
      const counts = s.reactBuf; s.reactBuf = null;
      // einmal serialisieren: Beamer und alle Handys im Warteraum sehen die Emojis fliegen
      const data = 'data: ' + JSON.stringify({ react: counts }) + '\n\n';
      const out = (r) => { try { r.write(data); } catch { /* Verbindung weg */ } };
      for (const r of s.teacherClients) out(r);
      for (const set of s.studentClients.values()) for (const r of set) out(r);
    }, 250);
  }
  send(res, 200, { ok: true });
});
// Fragen an die Lehrkraft – in jeder Sitzung; der Host sieht den Namen (außer beim Start ausgeschaltet)
route('POST', '/api/s/:code/qa', async (req, res, { params, body }) => {
  const s = sessions.get(params.code);
  const p = studentAuth(s, body.pid, body.token);
  if (!p) return send(res, 403, { error: 'Nicht (mehr) Teil der Sitzung.' });
  const q = qOfPupil(s, p);
  if (!qaOpenAt(s, q)) return send(res, 403, { error: 'Fragen sind gerade nicht möglich.' });
  if (qaMuteOf(s, p)) return send(res, 403, { error: 'Du kannst in dieser Sitzung keine Fragen mehr stellen.' });
  if (limited('qa:' + p.id, 3, 60e3)) return send(res, 429, { error: 'Bitte kurz warten.' });
  const text = str(body.text, 300);
  if (!text) return send(res, 400, { error: 'Bitte eine Frage eingeben.' });
  s.qa.push({ id: id(4), text, at: Date.now(), done: false, pid: p.id, ...(s.qaAnon ? {} : { name: p.name }), qid: q ? q.id : 'lobby' }); // qid: Folie, auf der gefragt wurde
  if (s.qa.length > 300) s.qa.shift();
  s.lastActivity = Date.now();
  pushTeacher(s);
  send(res, 200, { ok: true });
});

/** Herkünfte der QuizE-App (iOS, Android) – zum Entwickeln auch ein Server auf diesem Rechner */
const appOrigin = (o) => o === 'capacitor://localhost' || o === 'https://localhost' || /^http:\/\/(localhost|127\.0\.0\.1)(:\d{1,5})?$/.test(String(o || ''));
const APP_CORS = /^\/api\/(info|s\/\d{6})$/;
const APP_SEND = /^\/api\/(c\/\d{6}\/submit|device\/[a-f0-9]{48})$/; // Präsentation abgeben oder ins Konto übernehmen (collect.js)
async function handle(req, res) {
  // Sprache (lang.js). Die App fragt ohne Cookies an, ihre mitgelieferte Oberfläche ist deutsch
  res._lang = /^(capacitor|https):\/\/localhost$/.test(req.headers.origin || '') ? 'de' : Langs.ofRequest(req, langOf());
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
  let url;
  try { url = new URL(req.url, 'http://x'); } catch { res.writeHead(400); return res.end(); } // z. B. „GET //“
  if (allowedIPs && !allowedIPs(accessIP(req))) return denyNetwork(req, res, url.pathname);
  if (guestHostIPs && (url.pathname === '/api/guest/info' || url.pathname.startsWith('/api/guest/sessions') ||
      (url.pathname.startsWith('/api/sessions') && (SESSION_ONLY || sessions.get(url.pathname.split('/')[3])?.guest))) &&
      !guestHostIPs(accessIP(req))) {
    return denyNetwork(req, res, url.pathname);
  }
  // Gast-API ist auf Start und die Steuerung der eigenen RAM-Sitzung begrenzt.
  // Gleiche Zugangs- und Netzprüfung wie beim Start, aber ohne Präsentation oder Sitzung.
  const connectOnly = url.pathname === '/api/guest/sessions/connect' && ['POST', 'OPTIONS'].includes(req.method);
  const transientPath = connectOnly || /^\/api\/guest\/sessions(?:\/\d{6}\/(?:status|stream|control|handouts(?:\/[a-f0-9]{16})?))?$/.test(url.pathname);
  const guest = transientPath && !SESSION_ONLY;
  const pathname = connectOnly ? '/api/sessions' : transientPath ? url.pathname.replace('/guest/', '/') : url.pathname;
  metrics?.track(req, res, pathname); // Gast-Sitzungen zählen mit (in der Auslastung als „Gast“ gekennzeichnet)
  // Einbetten verboten – Ausnahme: Teilnehmer-Ansicht als Vorschau im Editor (/?preview), nur von der eigenen Adresse
  const embed = pathname === '/' && (url.searchParams.has('preview') ||
    (url.searchParams.get('join') === '1' && /^\d{6}$/.test(url.searchParams.get('c') || '')));
  res.setHeader('X-Frame-Options', embed ? 'SAMEORIGIN' : 'DENY');
  res.setHeader('Content-Security-Policy', `default-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; connect-src 'self'; frame-src 'self' https://www.youtube-nocookie.com https://player.vimeo.com; media-src 'self' blob: https:; object-src 'none'; base-uri 'self'; frame-ancestors ${embed ? "'self'" : "'none'"}`);
  // Nur noch HTTPS (ohne Subdomains, damit andere Seiten der Schul-Domain nicht betroffen sind)
  if (isHttps(req)) res.setHeader('Strict-Transport-Security', 'max-age=15552000');
  if (pathname === '/bauen.html') {
    res.setHeader('Content-Security-Policy', "default-src 'self'; img-src 'self' https: data: blob:; style-src 'self' 'unsafe-inline'; connect-src 'self' https:; frame-src 'self' https://www.youtube-nocookie.com https://player.vimeo.com; media-src 'self' blob: https:; object-src 'none'; base-uri 'self'; frame-ancestors 'none'");
  }
  if (pathname === '/api/guest/info' && req.method === 'GET') {
    res.setHeader('Access-Control-Allow-Origin', '*');
    return send(res, 200, { schoolName: config.schoolName, sessionOnly: SESSION_ONLY, guestSessions: !SESSION_ONLY && config.guestSessions === true && orgs.guestReady(), guestKey: true, canConnect: true, live: liveInfo, api: 1 });
  }
  if (connector && await connector.handle(req, res, url)) return;
  // QuizE-App: Startoberfläche (eigene Herkunft) darf Schulserver und Code prüfen – nur lesen, ohne Cookies
  if (req.method === 'GET' && APP_CORS.test(pathname) && appOrigin(req.headers.origin)) {
    res.setHeader('Access-Control-Allow-Origin', req.headers.origin);
    res.setHeader('Vary', 'Origin');
  }
  // … und eine Präsentation abgeben, ebenfalls ohne Cookies. Die Vorab-Anfrage (OPTIONS) stellt der Browser selbst.
  if ((transientPath || (SESSION_ONLY && appOrigin(req.headers.origin))) && /^\/api\/sessions(?:\/|$)/.test(pathname)) {
    res.setHeader('Access-Control-Allow-Origin', transientPath ? '*' : req.headers.origin);
    res.setHeader('Vary', 'Origin');
    if (req.method === 'OPTIONS') {
      res.writeHead(204, { 'Access-Control-Allow-Methods': 'GET, POST, DELETE', 'Access-Control-Allow-Headers': 'Content-Type, X-Quize-Host, X-Remote-Key' });
      return res.end();
    }
  }
  if (APP_SEND.test(pathname) && appOrigin(req.headers.origin)) {
    res.setHeader('Access-Control-Allow-Origin', req.headers.origin);
    res.setHeader('Vary', 'Origin');
    if (req.method === 'OPTIONS') {
      res.writeHead(204, { 'Access-Control-Allow-Methods': 'POST', 'Access-Control-Allow-Headers': 'Content-Type', 'Access-Control-Max-Age': '600' });
      return res.end();
    }
  }
  if (!pathname.startsWith('/api/')) {
    if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405); return res.end(); }
    if (passkeys?.wellKnown(req, res, pathname)) return;
    return serveStatic(req, res, pathname);
  }
  // Durchprobieren von Codes: Nach vielen verschiedenen falschen Codes gibt es dafür keine Auskunft mehr (joinguard.js)
  const askedCode = /^\/api\/(?:s|c)\/(\d{6})(?:\/|$)/.exec(pathname);
  if (askedCode && !codeAllowed(req, askedCode[1], url.searchParams)) {
    return send(res, 429, { code: 'CODE_LIMIT', error: 'Aus diesem Netz kamen zu viele falsche Codes. Bitte scanne den QR-Code oder versuche es in 10 Minuten erneut.' });
  }
  // Gast-Sitzung einer Organisation mit erlaubten Adressen: Steuern und Teilnehmen nur von dort
  const liveCode = /^\/api\/(?:s|sessions)\/(\d{6})(?:\/|$)/.exec(pathname);
  const guestOrg = liveCode && sessions.get(liveCode[1])?.guestOrg;
  if (guestOrg) res._words = orgs.typeOf(orgs.get(guestOrg));
  if (guestOrg && !orgs.guestIpOk(guestOrg, clientIp(req))) return denyNetwork(req, res, pathname, 'Diese Sitzung geht nur im freigegebenen Netz, zum Beispiel ‹im WLAN der Schule›.');
  // Organisation erlaubt das Beitreten nur aus ihrem Netz: gilt für Sitzungen, Tabellen-Spiele und das Einsammeln ihrer Mitglieder
  const joinCode = /^\/api\/(?:s|c)\/(\d{6})(?:\/|$)/.exec(pathname);
  const joinHost = joinCode && !guestOrg && (sessions.get(joinCode[1])?.teacherId || league.hostOf?.(joinCode[1]) || collect.hostOf?.(joinCode[1]));
  if (joinHost && orgs) res._words = wordsOf(joinHost);
  if (joinHost && orgs && !orgs.joinIpOk(joinHost, clientIp(req))) return denyNetwork(req, res, pathname, 'Diese Sitzung geht nur ‹im Netz der Schule›, zum Beispiel ‹im WLAN der Schule›.');
  if (SESSION_ONLY || guest) {
    const allowed = /^\/api\/(info|s\/\d{6}(?:\/[a-z-]+)?|sessions(?:\/\d{6}\/(?:status|stream|control|handouts(?:\/[a-f0-9]{16})?))?)$/;
    if (!allowed.test(pathname)) return send(res, 404, { error: 'Nur Live-Sitzungen verfügbar.' });
    const ip = clientIp(req);
    // Flutbremse je Adresse und Sitzung: Mehrere Klassen hinter einer Adresse bremsen sich nicht gegenseitig.
    // Codes und Beitritte begrenzt joinguard.js, Eingaben jede Route je Person.
    if (limited('lan:' + ip + (liveCode ? ':' + liveCode[1] : ''), 4000, 10000) || limited('lanall:' + ip, 20000, 10000)) return send(res, 429, { error: 'Zu viele Anfragen. Bitte kurz warten.' });
  }
  // Schutz vor CSRF: schreibende Anfragen nur als JSON (erzwingt CORS-Preflight). Genau der Medientyp zählt –
  // „text/plain; x=application/json“ gilt im Browser als einfache Anfrage ohne Preflight.
  if (req.method !== 'GET' && String(req.headers['content-type'] || '').split(';')[0].trim().toLowerCase() !== 'application/json') {
    return send(res, 415, { error: 'JSON erwartet' });
  }
  for (const r of routes) {
    if (r.method !== req.method) continue;
    const m = pathname.match(r.re);
    if (!m) continue;
    try {
      res._mRoute = r.method + ' ' + r.pattern;
      const ctx = { guest, body: {}, params: m.groups || {}, query: url.searchParams, teacher: null };
      let pupil; // Schüler-Zugänge dieses Geräts – erst bei Bedarf prüfen (liest Dateien)
      Object.defineProperty(ctx, 'pupil', { enumerable: true, get: () => (pupil !== undefined ? pupil : (pupil = SESSION_ONLY || guest || ctx.teacher ? null : pupilSet(folders.pupilsOf(req)))) });
      if (SESSION_ONLY || guest) {
        if (pathname.startsWith('/api/sessions')) {
          const cookie = transientPath ? [] : (parseCookies(req).qzHost || '').split('.');
          if (/^[a-f0-9]{32}$/.test(cookie[0]) && safeEqual(cookie[1], sign('session-host.' + hostKey + '.' + cookie[0]))) ctx.teacher = { id: cookie[0], ephemeral: true };
          const start = pathname === '/api/sessions' && req.method === 'POST';
          if (guest) {
            if (start) {
              if (config.guestSessions !== true) return send(res, 403, { error: 'Dieser Server erlaubt keine Gast-Sitzungen.' });
              const ip = clientIp(req), given = headerKey(req), device = readDeviceToken(given, orgs.guestVersion);
              const known = device || orgs.guestByQr(given); // Token des Geräts oder Zugang aus dem QR-Code der Organisation
              // Flutbremse je Adresse. Geräte mit Token zählen getrennt: Wer Schlüssel durchprobiert, sperrt sie nicht aus.
              if (device ? limited('guest-start:' + ip, 12, 60000) : limited('guest-key:' + ip, 30, 60000)) return send(res, 429, { error: 'Zu viele Starts. Bitte eine Minute warten.' });
              if (!given) return send(res, 403, { code: 'HOST_KEY', error: 'Zum Starten brauchst du den Schlüssel deiner Organisation. Fehlt das Eingabefeld, aktualisiere bitte die App.' });
              // Ungültige Token zählen nicht als Rateversuch: Fälschen geht nicht, und nach einem neuen Schlüssel melden sich alle Geräte einmal mit dem alten
              if (!known && given.startsWith('qzq1.')) return send(res, 403, { code: 'QR_OLD', error: 'Dieser QR-Code gilt nicht mehr. Bitte frage die Leitung deiner Organisation nach dem aktuellen.' });
              if (!known && given.startsWith('qzg1.')) return send(res, 403, { code: 'HOST_KEY', error: KEY_OLD });
              if (!known) {
                // Erlaubt keine Organisation mit Schlüssel dieses Netz, gibt es hier nichts zu raten
                if (!orgs.guestIpAny(ip)) return send(res, 403, { code: 'NETWORK_DENIED', error: 'Deine Organisation erlaubt Gast-Sitzungen nur in freigegebenen Netzen. Bitte ‹mit dem Schulnetz› verbinden.' });
                const lock = keyGuard.check('guest', ip);
                if (lock) return keyLocked(res, lock);
              }
              const oid = known || orgs.guestByKey(given);
              if (!oid) return keyWrong(res, 'guest', ip, 'Der Schlüssel stimmt nicht.');
              if (!known) keyGuard.ok('guest', ip);
              res._words = orgs.typeOf(orgs.get(oid));
              if (!orgs.guestIpOk(oid, ip)) return send(res, 403, { code: 'NETWORK_DENIED', error: 'Deine Organisation erlaubt Gast-Sitzungen nur in freigegebenen Netzen. Bitte ‹mit dem Schulnetz› verbinden.' });
              if (!orgs.guestLimit(oid)) return guestFull(res, { guestOrg: oid }); // ausgeschaltet: schon beim Verbinden melden
              ctx.device = deviceToken(oid, orgs.guestVersion(oid), device ? deviceRnd(given) : undefined); // dasselbe Gerät behält seine Zufallszahl
              ctx.teacher = { id: 'guest_' + id(16), ephemeral: true, guest: true, guestOrg: oid, guestDevice: deviceRnd(ctx.device) };
            } else if (!sessions.get(ctx.params.code)?.guest) return send(res, 404, { error: 'Gast-Sitzung nicht gefunden.' });
          }
          if (start && !ctx.teacher) {
            const ip = clientIp(req);
            if (limited('host:' + ip, 12, 60000)) return send(res, 429, { error: 'Zu viele Versuche.' });
            const given = String(req.headers['x-quize-host'] || '');
            if (!readDeviceToken(given, (scope) => (scope === 'server' ? '' : null))) {
              if (!given) return send(res, 403, { code: 'HOST_KEY', error: 'Startschlüssel erforderlich.' });
              if (given.startsWith('qzg1.')) return send(res, 403, { code: 'HOST_KEY', error: KEY_OLD }); // zählt nicht (siehe Gast-Sitzungen)
              const lock = keyGuard.check('host', ip);
              if (lock) return keyLocked(res, lock);
              if (!keyEqual(given, hostKey)) return keyWrong(res, 'host', ip, 'Der Startschlüssel stimmt nicht.');
              keyGuard.ok('host', ip);
            }
            const key = crypto.randomBytes(16).toString('hex');
            ctx.teacher = { id: key, ephemeral: true };
            if (!transientPath) res.setHeader('Set-Cookie', 'qzHost=' + key + '.' + sign('session-host.' + hostKey + '.' + key) + '; HttpOnly; SameSite=Strict; Path=/api/sessions' + (isHttps(req) ? '; Secure' : ''));
          }
          if (!ctx.teacher && !controlledSession(null, ctx.params.code, pathname.endsWith('/stream') ? ctx.query.get('key') : req.headers['x-remote-key'])) return send(res, 403, { error: 'Keine Steuerberechtigung.' });
          if (start && SESSION_ONLY) ctx.device = deviceToken('server', '');
          if (connectOnly) {
            await readBody(req, 1024);
            return send(res, 200, { device: ctx.device });
          }
          if (start) {
            if (limited('starts:' + ctx.teacher.id, 12, 60000)) return send(res, 429, { error: 'Zu viele Starts.' });
            if (guestFull(res, ctx.teacher)) return;
            if (pendingStarts >= 2) return send(res, 429, { error: 'Session-Server ausgelastet.' });
            pendingStarts++;
            try {
              ctx.body = await readBody(req, (guest ? 8 : 25) * 1024 * 1024);
              if (ctx.body?.liveProtocol != null && ctx.body.liveProtocol !== liveInfo.protocol)
                return send(res, 409, { error: 'App und Server verwenden verschiedene Sitzungsprotokolle. Bitte die ältere Version aktualisieren.' });
              return r.handler(req, res, ctx);
            } finally { pendingStarts--; }
          }
        }
        if (req.method !== 'GET') ctx.body = await readBody(req, Math.min(r.limit || BODY_MAX, BODY_MAX));
      } else if (r.limit > BODY_MAX) {
        // Große Uploads (bis 80 MB): erst die Anmeldung prüfen, dann annehmen – sonst könnte jeder den Speicher füllen
        ctx.teacher = getTeacher(req, res);
        const remote = req.headers['x-remote-key'];
        if (r.guard) await r.guard(req, res, ctx); // Abgeben ohne Konto: Der Code der Sammlung ist der Zugang
        else if (!ctx.teacher && !ctx.pupil && !(remote && ctx.params.code && controlledSession(null, ctx.params.code, remote, null))) return send(res, 401, { error: 'Bitte anmelden.' });
        // Große Präsentationen beim Start schicken nur die Apps lokaler Organisationen
        ctx.body = await readBody(req, r.pattern === '/api/sessions' && !(ctx.teacher && localOrgs.on(ctx.teacher.id)) ? BODY_MAX : r.limit);
        syncTeachers();
        if (ctx.teacher) ctx.teacher = teachers[ctx.teacher.id] || null; // inzwischen gelöscht oder neu geladen?
      } else {
        if (req.method !== 'GET') ctx.body = await readBody(req, r.limit);
        ctx.teacher = getTeacher(req, res);
      }
      if (ctx.teacher) { res._tid = ctx.teacher.id; if (!ctx.teacher.ephemeral) res._words = undefined; } // eigene Bezeichnungen vor denen der Sitzung
      // Erst nach einer neuen Anmeldung sperren. Laufende Unterrichtsstunden bleiben offen.
      if (orgs && ctx.teacher && !ctx.teacher.ephemeral && !['/api/me', '/api/me/privacy', '/api/logout', '/api/info', '/api/login', '/api/login/code'].includes(r.pattern)
        && !r.pattern.startsWith('/api/student/') && orgs.privacy.missing(ctx.teacher, req.authIssued).length) {
        return send(res, 428, { code: 'PRIVACY', error: 'Bitte bestätige die Datenschutzhinweise.' });
      }
      const no = ctx.teacher && localOrgs?.deny(ctx.teacher, r.method, r.pattern); // lokale Organisation: nur ausdrücklich erlaubte Wege
      if (no) return send(res, no.status, no.body);
      if (ctx.teacher && localOrgs && /^\/api\/(media|ki-images|local)(\/|$)/.test(r.pattern)) await localOrgs.scoped(ctx.teacher.id, () => r.handler(req, res, ctx)); // Bilder bleiben im Arbeitsspeicher
      else await r.handler(req, res, ctx);
    } catch (e) {
      if (!res.headersSent) send(res, e.status || 500, { error: e.status ? e.message : 'Serverfehler' });
      if (!e.status) console.error(e);
    }
    return;
  }
  send(res, 404, { error: 'Unbekannte Route' });
}
// Kein Fehler bei einer einzelnen Anfrage darf den Server (und damit alle laufenden Sitzungen) beenden
function serveRequest(req, res) {
  handle(req, res).catch((e) => {
    console.error(e);
    if (!res.headersSent) res.writeHead(500);
    res.end();
  });
}
const server = tls ? https.createServer({
  cert: fs.readFileSync(process.env.QUIZE_TLS_CERT),
  key: fs.readFileSync(process.env.QUIZE_TLS_KEY),
  minVersion: 'TLSv1.2'
}, serveRequest) : http.createServer(serveRequest);
process.on('unhandledRejection', (e) => console.error('Unbehandelter Fehler:', e));
if (SESSION_ONLY) { server.maxConnections = 2500; server.requestTimeout = 30000; } // mehrere volle Sitzungen: je Gerät eine Verbindung für den Stand und kurz weitere
server.keepAliveTimeout = 65e3;
server.on('error', (e) => {
  if (e.code === 'EADDRINUSE') console.error(`Port ${PORT} ist schon belegt. Einfach „sudo bash install.sh“ erneut ausführen – es sucht automatisch einen freien Port.`);
  else console.error('Server-Fehler:', e.message);
  process.exit(1);
});
// Nur eine explizit konfigurierte HTTPS-Adresse im lokalen Netz bekannt machen.
let announcement = null;
function advertise() {
  announcement?.kill();
  announcement = null;
  if (!process.env.QUIZE_LAN_URL || !(SESSION_ONLY || config.guestSessions === true)) return;
  let url;
  try { url = new URL(process.env.QUIZE_LAN_URL); } catch { /* unten prüfen */ }
  if (!url || url.protocol !== 'https:' || url.username || url.password || url.pathname !== '/' || url.search || url.hash || url.origin.length > 240) {
    console.warn('LAN-Suche aus: QUIZE_LAN_URL muss eine HTTPS-Adresse ohne Pfad sein.');
    return;
  }
  const proc = require('child_process').spawn('avahi-publish-service',
    ['QuizE ' + url.host.slice(0, 55), '_quize._tcp', url.port || '443', 'url=' + url.origin], { stdio: 'ignore' });
  announcement = proc;
  proc.on('error', () => console.warn('LAN-Suche aus: avahi-utils und avahi-daemon prüfen.'));
  proc.on('exit', () => {
    if (announcement === proc) { announcement = null; console.warn('Die LAN-Ankündigung wurde beendet. Avahi prüfen.'); }
  });
}
server.listen(PORT, HOST, () => {
  console.log(`QuizE läuft auf ${tls ? 'https' : 'http'}://${HOST}:${PORT}`);
  advertise();
});
