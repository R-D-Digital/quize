'use strict';
/*
 * Sprachen der Oberfläche. Der Quelltext bleibt deutsch; für andere Sprachen setzt der Server beim Ausliefern der
 * Skripte und Seiten die Übersetzungen aus lang/<Kürzel>.json ein (deutscher Text → Übersetzung).
 *
 * Ersetzt werden nur ganze Textkonstanten im Quelltext, nie eigene Inhalte (Titel, Fragen, Antworten, Namen).
 * Texte mit Werten stehen mit Platzhaltern im Wörterbuch: `Noch ${n} Plätze` → "Noch {0} Plätze": "{0} places left".
 * Mehrdeutige Texte: "teacher.js|Stand" gilt nur in dieser Datei, "@title|Personen" nur, wo der Kommentar @title direkt vor dem Text
 * steht (Überschrift „People“, sonst „3 people“). Fehlt ein Eintrag, bleibt der deutsche Text.
 * Neue Sprache: lang/<Kürzel>.json anlegen – sie erscheint von selbst in der Auswahl. Prüfen: node test/lang.js
 */
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

// Im Release liegt das Wörterbuch im vom Updater ersetzten public/-Baum.
// Eine ältere Installation kann daneben noch ein veraltetes lang/ enthalten.
const bundled = path.join(__dirname, 'public', 'lang');
const DIR = fs.existsSync(bundled) ? bundled : path.join(__dirname, 'lang');
const KEYWORD = /(?:^|[^\w$.])(?:return|typeof|case|in|of|delete|void|throw|new|else|do|await|yield)$/;

/** Textkonstanten eines Skripts: [{ start, end, key, exprs, prop, cmp, ctx }]; exprs = Bereiche der ${…} */
function literals(src) {
  const out = [];
  let i = 0, last = ''; // last = letztes Zeichen, das kein Leerraum und kein Kommentar ist
  let lastAt = -1;
  const esc = (raw, q) => raw.replace(/\\(u\{[0-9a-fA-F]+\}|u[0-9a-fA-F]{4}|x[0-9a-fA-F]{2}|\r\n|[^])/g, (m, c) => {
    if (c[0] === 'u') return String.fromCodePoint(parseInt(c.replace(/[u{}]/g, ''), 16));
    if (c[0] === 'x' && c.length === 3) return String.fromCharCode(parseInt(c.slice(1), 16));
    return { n: '\n', t: '\t', r: '\r', b: '\b', f: '\f', v: '\v', 0: '\0', '\n': '', '\r\n': '' }[c] ?? c;
  });
  const next = (k) => { // nächstes bedeutsames Zeichen
    for (;;) {
      while (k < src.length && /\s/.test(src[k])) k++;
      if (src.startsWith('//', k)) { k = src.indexOf('\n', k); if (k < 0) return ''; } else if (src.startsWith('/*', k)) k = src.indexOf('*/', k) + 2; else return src.slice(k, k + 3);
    }
  };
  function run(stop) { // bis zur schließenden Klammer eines ${…} oder zum Ende
    let depth = 0;
    while (i < src.length) {
      const c = src[i];
      if (/\s/.test(c)) { i++; continue; }
      if (c === '/' && src[i + 1] === '/') { i = src.indexOf('\n', i); if (i < 0) i = src.length; continue; }
      if (c === '/' && src[i + 1] === '*') { i = src.indexOf('*/', i) + 2; continue; }
      if (stop && c === '}' && !depth) return;
      if (c === '{') depth++; else if (c === '}') depth--;
      const before = { last, tail: src.slice(Math.max(0, lastAt - 11), lastAt + 1) };
      if (c === '/' && (!last || /[(,=:[!&|?{};+\-*%~^<>]/.test(last) || KEYWORD.test(before.tail))) {
        let k = i + 1, cls = false;
        for (; k < src.length && (src[k] !== '/' || cls); k++) { if (src[k] === '\\') k++; else if (src[k] === '[') cls = true; else if (src[k] === ']') cls = false; }
        i = k + 1; last = ')'; lastAt = k; continue;
      }
      if (c === "'" || c === '"') {
        const start = i;
        for (i++; src[i] !== c; i++) if (src[i] === '\\') i++;
        i++;
        add({ start, end: i, key: esc(src.slice(start + 1, i - 1)), exprs: null }, before);
        last = c; lastAt = i - 1; continue;
      }
      if (c === '`') {
        const start = i, exprs = [];
        let key = '', from = ++i;
        for (; src[i] !== '`';) {
          if (src[i] === '\\') { i += 2; continue; }
          if (src[i] === '$' && src[i + 1] === '{') {
            key += esc(src.slice(from, i)) + `{${exprs.length}}`;
            i += 2; const a = i; last = '('; lastAt = i - 1;
            run(true);
            exprs.push([a, i]); from = ++i; continue;
          }
          i++;
        }
        key += esc(src.slice(from, i)); i++;
        const tagged = /[\w$)\]]/.test(before.last) && !KEYWORD.test(before.tail);
        if (!tagged) add({ start, end: i, key, exprs }, before);
        last = '`'; lastAt = i - 1; continue;
      }
      last = c; lastAt = i; i++;
    }
  }
  function add(l, { last: p, tail }) {
    const n = next(l.end);
    l.prop = n[0] === ':' && (p === '{' || p === ',');
    l.ctx = (/\/\*(@\w+)\*\/$/.exec(src.slice(Math.max(0, l.start - 24), l.start)) || [])[1] || '';
    l.cmp = /[=!]==?$/.test(tail) || /^[=!]==?/.test(n) || /(^|\W)case$/.test(tail);
    out.push(l);
  }
  run(false);
  return out;
}

const quote = (s) => "'" + s.replace(/[\\']/g, '\\$&').replace(/\n/g, '\\n').replace(/\r/g, '\\r').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029') + "'";
const lookup = (dict, file, key) => dict[file + '|' + key] ?? dict[key];

/** Skript mit übersetzten Textkonstanten */
function translateJs(src, dict, file) {
  const list = literals(src).filter((l) => !l.prop).sort((a, b) => a.start - b.start);
  const part = (from, to) => {
    let s = '', at = from;
    for (const l of list) {
      if (l.start < at || l.end > to) continue;
      const t = l.key && ((l.ctx && dict[l.ctx + '|' + l.key]) || lookup(dict, file, l.key));
      if (l.exprs) {
        s += src.slice(at, l.start);
        if (typeof t === 'string') s += '`' + t.replace(/[\\`]/g, '\\$&').replace(/\$\{/g, '\\${').replace(/\{(\d+)\}/g, (m, n) => (l.exprs[n] ? '${' + part(...l.exprs[n]) + '}' : m)) + '`';
        else { let a = l.start; for (const [x, y] of l.exprs) { s += src.slice(a, x) + part(x, y); a = y; } s += src.slice(a, l.end); }
      } else s += src.slice(at, l.start) + (typeof t === 'string' ? quote(t) : src.slice(l.start, l.end));
      at = l.end;
    }
    return s + src.slice(at, to);
  };
  return part(0, src.length);
}

const ent = { '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&nbsp;': '\u00a0', '&#39;': "'" };
const plain = (s) => s.replace(/&(amp|lt|gt|quot|nbsp|#39);/g, (m) => ent[m]);
const html = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
/** Texte und Beschriftungen einer Seite: fn(Text) → Ersatz oder undefined */
function eachHtml(src, fn) {
  return src.split(/(<!--[^]*?-->|<script[^]*?<\/script>|<style[^]*?<\/style>)/).map((p, i) => (i % 2 ? p : p
    .replace(/(>|^)([^<>]*[A-Za-zÄÖÜäöüß][^<>]*)(?=<|$)/g, (m, a, t, at, all) => { const k = t.trim(), r = all.startsWith('<span class="logo-e">', at + m.length) ? null : fn(plain(k)); return r == null ? m : a + t.replace(k, () => html(r)); })
    .replace(/(\s(?:title|aria-label|placeholder|alt|content)=")([^"]*)"/g, (m, a, t) => { const r = fn(plain(t)); return r == null ? m : a + html(r) + '"'; }))).join('');
}
function translateHtml(src, dict, file, lang) {
  return eachHtml(src, (t) => lookup(dict, file, t)).replace(/<html lang="de"/, `<html lang="${lang}"`);
}

// ---- geladene Wörterbücher; geänderte Dateien werden neu gelesen
const loaded = new Map();
let listed = { at: 0, codes: ['de'] };
/** Verfügbare Sprachen: Deutsch und jede Datei in lang/ */
function codes() {
  if (Date.now() - listed.at > 5000) {
    let files = [];
    try { files = fs.readdirSync(DIR); } catch { /* nur Deutsch */ }
    listed = { at: Date.now(), codes: ['de', ...files.filter((f) => /^[a-z]{2}\.json$/.test(f)).map((f) => f.slice(0, 2)).sort()] };
  }
  return listed.codes;
}
const clean = (l) => (codes().includes(l) ? l : 'de');
function load(lang) {
  const file = path.join(DIR, lang + '.json'), at = fs.statSync(file).mtimeMs;
  let d = loaded.get(lang);
  if (!d || d.at !== at) {
    const text = fs.readFileSync(file, 'utf8'), dict = JSON.parse(text);
    d = { at, dict, v: crypto.createHash('sha256').update(text).digest('hex').slice(0, 10), pats: null }; // v aus dem Inhalt: Ein Update ohne neue Texte behält die Adressen
    loaded.set(lang, d);
  }
  return d;
}
const known = (l) => (codes().includes(l) ? l : null);
const cookie = (req, name) => known((new RegExp('(?:^|;\\s*)' + name + '=([a-z]{2})(?:;|$)').exec(req.headers.cookie || '') || [])[1]);
/** Am Gerät selbst gewählte Sprache (Cookie qz_lang) oder null */
const chosen = (req) => cookie(req, 'qz_lang');
/** Sprache der laufenden Sitzung (Cookie qz_play), beim Start festgelegt; gibt es nur, solange sie von der sonst gültigen abweicht */
const playing = (req) => cookie(req, 'qz_play');
/**
 * Sprache der Anfrage: die der laufenden Sitzung (qz_play), sonst selbst gewählt (qz_lang), sonst die der Organisation, die das Gerät gerade benutzt
 * (qz_org, bis der Browser schließt; nur wenn sie von der Plattform abweicht), sonst die der Plattform.
 */
const ofRequest = (req, platform = 'de', play = true) => (play && playing(req)) || chosen(req) || cookie(req, 'qz_org') || clean(platform);
/** Meldung des Servers übersetzen (fertiger Text, auch mit eingesetzten Werten) */
function message(text, lang) {
  if (lang === 'de' || typeof text !== 'string') return text;
  const d = load(lang);
  if (typeof d.dict[text] === 'string') return d.dict[text];
  d.pats ||= Object.entries(d.dict).filter(([k]) => /\{0\}/.test(k) && !k.includes('|') && k.replace(/\{\d\}/g, '').trim().length > 7)
    .map(([k, v]) => [new RegExp('^' + k.split(/\{\d+\}/).map((x) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('([^]*?)') + '$'), v]);
  for (const [re, v] of d.pats) { const m = re.exec(text); if (m) return v.replace(/\{(\d+)\}/g, (x, n) => m[Number(n) + 1] ?? x); }
  return text;
}

module.exports = {
  literals, eachHtml, translateJs, codes, known, clean, chosen, playing, ofRequest, message,
  dict: (lang) => load(lang).dict,
  version: (lang) => (lang === 'de' ? '' : lang + load(lang).v),
  /** Datei in der Sprache lang; ext = '.js' oder '.html' */
  file: (src, lang, ext, name) => (lang === 'de' ? src : ext === '.html' ? translateHtml(src, load(lang).dict, name, lang) : translateJs(src, load(lang).dict, name)),
};
