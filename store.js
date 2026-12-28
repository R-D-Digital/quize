'use strict';
/*
 * Lesen und Speichern der JSON-Dateien in data/ (Konten, Organisationen und KI-Verbindungen: konten.js)
 *
 * - Fehlt eine Datei, gilt der Vorgabewert. Ist sie da, aber nicht lesbar oder beschädigt, gibt es einen Fehler –
 *   nie leere Daten: Sonst würde das nächste Speichern alles überschreiben, und ohne Konten würde die nächste
 *   Registrierung Admin.
 * - backup: true (wichtige Dateien, die für alle gelten): Neben der Datei liegt eine Kopie des letzten guten Stands
 *   (<datei>.bak). Ist die Datei beschädigt oder verschwunden, holt QuizE die Kopie zurück und schreibt das ins Protokoll.
 *   Die beschädigte Datei bleibt als <datei>.defekt liegen (nur die letzte). Wer die Datei absichtlich löscht, löscht auch die Kopie.
 * - lenient: true (kurzlebige Daten): beschädigt = Vorgabewert. Lesefehler des Systems bleiben auch hier Fehler.
 * - Geschrieben wird in eine temporäre Datei, die auf der Platte ist, bevor sie die alte ersetzt (sync: false = ohne Warten).
 *   Alle Dateien sind nur für das Konto lesbar, unter dem QuizE läuft.
 */
const fs = require('fs');
const path = require('path');

class DataError extends Error {
  constructor(file, cause) {
    super('Die gespeicherten Daten lassen sich gerade nicht lesen. Es wurde nichts geändert. Bitte wende dich an die Administration.');
    this.name = 'DataError';
    this.status = 503;
    this.file = file;
    this.cause = cause;
  }
}

const logged = new Map(); // Datei → Zeitpunkt (dieselbe Meldung höchstens einmal je Minute)
function report(file, text) {
  if (Date.now() - (logged.get(file) || 0) < 60e3) return;
  logged.set(file, Date.now());
  console.error(`[QuizE] ${text}`);
}

/** Datei lesen → { value } oder { missing } oder { damaged: Fehler }; andere Lesefehler (Rechte, zu viele offene Dateien) werfen */
function load(file) {
  let text;
  try { text = fs.readFileSync(file, 'utf8'); } catch (e) {
    if (e.code === 'ENOENT') return { missing: true };
    report(file, `${file} ist nicht lesbar (${e.code || e.message}).`);
    throw new DataError(file, e);
  }
  try {
    const value = JSON.parse(text);
    if (!value || typeof value !== 'object') throw new Error('kein Objekt und keine Liste');
    return { value };
  } catch (e) { return { damaged: e }; }
}

/** Als root ausgeführt (admin.js) muss QuizE die Datei weiter lesen können: Besitzer der alten Datei bzw. des Ordners übernehmen */
function keepOwner(tmp, file) {
  if (!process.getuid || process.getuid() !== 0) return;
  let st;
  try { st = fs.statSync(file); } catch { st = fs.statSync(path.dirname(file)); }
  fs.chownSync(tmp, st.uid, st.gid);
}

function replace(file, text, sync) {
  const tmp = `${file}.${process.pid}.tmp`;
  try {
    const fd = fs.openSync(tmp, 'w', 0o600);
    try {
      fs.writeFileSync(fd, text);
      if (sync) fs.fsyncSync(fd);
    } finally { fs.closeSync(fd); }
    keepOwner(tmp, file);
    fs.renameSync(tmp, file);
  } catch (e) {
    try { fs.rmSync(tmp, { force: true }); } catch { /* egal */ }
    throw e;
  }
  if (sync && process.platform !== 'win32') { // auch das Umbenennen soll einen Stromausfall überstehen
    try { const d = fs.openSync(path.dirname(file), 'r'); try { fs.fsyncSync(d); } finally { fs.closeSync(d); } } catch { /* nicht überall möglich */ }
  }
}

function saveCopy(file, text) {
  const bak = file + '.bak';
  try { replace(bak, text, false); } catch (e) {
    try { fs.rmSync(bak, { force: true }); } catch { /* egal */ } // lieber keine Kopie als eine veraltete
    console.error(`[QuizE] Kopie ${bak} nicht gespeichert: ${e.message}`);
  }
}

function writeJson(file, obj, { backup = false, sync = true, pretty = false } = {}) {
  const text = JSON.stringify(obj, null, pretty ? 2 : 0) + (pretty ? '\n' : '');
  replace(file, text, sync);
  if (backup) saveCopy(file, text);
}

const mtime = (f) => { try { return fs.statSync(f).mtimeMs; } catch { return -1; } };

function readJson(file, fallback, { backup = false, lenient = false } = {}) {
  const r = load(file);
  const bak = file + '.bak';
  if (r.value) {
    if (backup && mtime(bak) < mtime(file)) saveCopy(file, JSON.stringify(r.value)); // erste Kopie bzw. Datei von Hand geändert
    return r.value;
  }
  if (backup) {
    const b = load(bak);
    if (b.value) {
      if (r.damaged) fs.renameSync(file, file + '.defekt');
      replace(file, JSON.stringify(b.value), true);
      console.error(`[QuizE] ${file} ${r.damaged ? 'war beschädigt' : 'fehlte'}. Der letzte gute Stand ist wiederhergestellt${r.damaged ? `, die beschädigte Datei liegt unter ${file}.defekt` : ''}.`);
      return b.value;
    }
    if (r.missing && b.damaged) { report(bak, `${file} fehlt und die Kopie ${bak} ist beschädigt.`); throw new DataError(file, b.damaged); }
  }
  if (r.missing) return fallback;
  if (lenient) { report(file, `${file} ist beschädigt (${r.damaged.message}) und wird neu angelegt.`); return fallback; }
  report(file, `${file} ist beschädigt (${r.damaged.message}). Es wird nichts überschrieben. Bitte die Datei aus einer Datensicherung zurückholen.`);
  throw new DataError(file, r.damaged);
}

module.exports = { readJson, writeJson, keepOwner, DataError };
