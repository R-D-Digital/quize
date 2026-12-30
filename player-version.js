'use strict';
/*
 * Stand der Teilnehmeransicht als Fingerabdruck. Server (server.js) und App-Bau (app/tools/copy-web.js) rechnen hier mit denselben
 * Regeln: Stimmen die Werte überein, nimmt die App beim Beitritt ihre eingebaute Ansicht, sonst die des Servers.
 */
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const isMap = (file) => require('./features').kindOf('karten').file.test(path.basename(file)); // Lernlandkarten: Feature-Paket, nicht in der App

const fileHashes = new Map(); // Datei → { mtime, size, v }
/** Fingerabdruck einer Datei aus ihrem Inhalt (nicht aus dem Datum: gleicher Stand = gleicher Wert, auch auf anderen Servern). Neu gelesen nur nach einer Änderung */
function fileHash(file) {
  const st = fs.statSync(file), old = fileHashes.get(file);
  if (old && old.mtime === st.mtimeMs && old.size === st.size) return old.v;
  const v = crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex').slice(0, 12);
  fileHashes.set(file, { mtime: st.mtimeMs, size: st.size, v });
  return v;
}
/** Ein Wert für mehrere Dateien (Pfade ab pub, mit /) */
function sum(pub, files) {
  const h = crypto.createHash('sha256');
  for (const f of files) h.update(f + ':' + fileHash(path.join(pub, f)) + '\n');
  return h.digest('hex').slice(0, 16);
}
const ASSET_RE = /(["'])\/([\w./-]+\.(?:js|css))\?v=__V__\1/g;
/** Skripte und Styles, die index.html einbindet */
const pageFiles = (pub) => [...fs.readFileSync(path.join(pub, 'index.html'), 'utf8').matchAll(ASSET_RE)].map((m) => m[2]);
const walk = (pub, dir) => fs.readdirSync(path.join(pub, dir), { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(pub, dir + '/' + e.name) : [dir + '/' + e.name]));
/** Teilnehmeransicht: index.html, ihre Dateien und die 3D-Welt */
const player = (pub) => sum(pub, ['index.html', ...pageFiles(pub), ...fs.readdirSync(path.join(pub, 'world')).filter((f) => f.endsWith('.js')).sort().map((f) => 'world/' + f)]);
/** Ordner mit großen Dateien, die auch in der App liegen: Name → Fingerabdruck. Gleiche Ordner lädt die Android-App nie vom Server */
const PARTS = ['world', 'vendor', 'img', 'logos', 'fonts'];
const parts = (pub) => Object.fromEntries(PARTS.map((dir) => [dir, sum(pub, walk(pub, dir).filter((f) => !isMap(f)).sort())]));

module.exports = { ASSET_RE, fileHash, sum, pageFiles, player, parts };
