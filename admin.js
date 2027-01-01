#!/usr/bin/env node
/*
 * QuizE – Verwaltung auf der Kommandozeile (für die Schul-Admin)
 *
 *   node admin.js list                      Lehrkräfte auflisten
 *   node admin.js reset-password <e-mail>   neues Passwort setzen (wird angezeigt)
 *   node admin.js delete <e-mail>           Lehrkraft samt Präsentationen und Ergebnissen löschen
 *   node admin.js make-admin <e-mail>       Konto zur Admin ernennen (verwaltet die Konten in QuizE)
 *   node admin.js remove-admin <e-mail>     Admin-Rechte entziehen (mindestens zwei Admins bleiben)
 *   node admin.js set-email <alt> <neu>     E-Mail-Adresse eines Kontos ändern (Postfach nicht mehr erreichbar)
 *   node admin.js protokoll                 Verwaltungsaktionen der letzten 90 Tage (wer hat was geändert)
 *   node admin.js code                      Registrierungscode anzeigen
 *   node admin.js new-code [CODE]           neuen Registrierungscode setzen (ohne Angabe: zufällig)
 *   node admin.js school "Name der Schule"  Schulnamen setzen
 *   node admin.js mail-off                  E-Mail-Versand ausschalten (Notfall: kommt kein Anmeldecode an,
 *                                           geht die Anmeldung danach wieder nur mit Passwort)
 *
 * Das erste Konto ist automatisch Admin; Admins verwalten die Konten auch direkt in QuizE
 * (Menü oben rechts → Verwaltung) und ernennen dort weitere Admins – es braucht mindestens zwei.
 * Admins müssen eine zweite E-Mail-Adresse angeben; über sie geht auch „Passwort vergessen“.
 *
 * Notfall – die (letzte) Admin kommt nicht mehr ins Konto, z. B. weil das E-Mail-Postfach weg ist
 * (Anmeldecode und „Passwort vergessen“ gehen an diese Adresse):
 *   node admin.js set-email alt@schule.de neu@schule.de   erreichbare Adresse eintragen
 *   node admin.js reset-password neu@schule.de            neues Passwort (wird angezeigt)
 * oder einfach eine andere Lehrkraft ernennen:  node admin.js make-admin kollegin@schule.de
 * Kommt gar keine E-Mail an (SMTP kaputt):        node admin.js mail-off
 *
 * Änderungen an Lehrkräften wirken sofort. Nach Änderungen an config.json (Code, Schulname)
 * den Server neu starten (z. B. `systemctl restart quize-<domain>`).
 */
'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const store = require('./store');

const ROOT = __dirname;
const DATA = process.env.DATA_DIR ? path.resolve(process.env.DATA_DIR) : path.join(ROOT, 'data');
const CONFIG_FILE = process.env.CONFIG_FILE ? path.resolve(process.env.CONFIG_FILE) : path.join(ROOT, 'config.json');

const read = (f, d) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return d; } };
const saveConfig = () => store.writeJson(CONFIG_FILE, config, { pretty: true });
/** Konten speichern wie der Server (konten.js) und ihm Bescheid geben; text = Eintrag im Protokoll */
function save(text, tid) { konten.note('Kommandozeile', text, { tid }); konten.flush(); konten.touch(); }
const findByEmail = (teachers, email) => Object.values(teachers).find((t) => t.email === String(email || '').toLowerCase().trim());
const die = (msg) => { console.error(msg); process.exit(1); };

const [cmd, arg, arg2] = process.argv.slice(2);
let konten, teachers, config;
try {
  config = store.readJson(CONFIG_FILE, {});
  if (!['mail-off', 'code', 'new-code', 'school', undefined].includes(cmd)) { // diese brauchen keine Konten und gehen auch, wenn dort etwas kaputt ist
    konten = require('./konten').open(DATA, { create: false });
    teachers = konten.teachers;
    for (const [oid, l] of konten.locked) console.error(`Achtung: Die Daten der Organisation „${l.name}“ (data/orgs/${oid}) sind nicht lesbar. Ihre Konten fehlen hier.`);
  }
} catch (e) { die(e.file ? `${e.file} ist nicht lesbar oder beschädigt. Es wurde nichts geändert.` : e.message); }

switch (cmd) {
  case 'mail-off': {
    try { fs.unlinkSync(path.join(DATA, 'mail.json')); console.log('E-Mail-Versand ausgeschaltet. Anmeldung jetzt ohne E-Mail-Code; in QuizE unter Verwaltung neu einrichten.'); }
    catch { console.log('Der E-Mail-Versand war nicht eingerichtet.'); }
    break;
  }
  case 'list': {
    const list = Object.values(teachers).sort((a, b) => a.createdAt - b.createdAt);
    if (!list.length) { console.log('Noch keine Lehrkräfte registriert.'); break; }
    for (const t of list) {
      const surveys = Object.keys(read(path.join(DATA, 'surveys', t.id + '.json'), {})).length;
      console.log(`${t.email.padEnd(36)} ${t.name.padEnd(28)} ${String(surveys).padStart(3)} Präsentationen  seit ${new Date(t.createdAt).toLocaleDateString('de-DE')}${t.admin ? '  [Admin]' : ''}${t.recoveryEmail ? `  2. E-Mail: ${t.recoveryEmail}${t.recoveryOk ? '' : ' (unbestätigt)'}` : t.admin ? '  (2. E-Mail fehlt)' : ''}`);
    }
    console.log(`\n${list.length} Lehrkräfte`);
    break;
  }
  case 'reset-password': {
    const t = findByEmail(teachers, arg) || die('Keine Lehrkraft mit dieser E-Mail gefunden.');
    const pw = crypto.randomBytes(6).toString('base64url');
    t.salt = crypto.randomBytes(16).toString('hex');
    t.hash = crypto.scryptSync(pw, t.salt, 64).toString('hex');
    delete t.devices; delete t.reset; t.sv = (t.sv || 0) + 1; // alle Geräte abmelden
    save(`${t.name}: neues Passwort gesetzt`, t.id);
    console.log(`Neues Passwort für ${t.email}: ${pw}\n(Bitte sicher weitergeben – gilt sofort.)`);
    break;
  }
  case 'delete': {
    const t = findByEmail(teachers, arg) || die('Keine Lehrkraft mit dieser E-Mail gefunden.');
    if (t.admin && Object.values(teachers).filter((x) => x.admin).length - 1 < 2) die('Das ist eine Admin – es müssen mindestens zwei bleiben. Bitte zuerst eine weitere Lehrkraft ernennen (make-admin).');
    require('./ai-vault')(DATA).forget('personal/' + t.id);
    delete teachers[t.id];
    for (const o of Object.values(konten.orgs)) {
      delete o.members[t.id];
      if (o.students) o.students.courses = o.students.courses.filter(c => c.owner !== t.id);
    }
    save(`Konto ${t.id} gelöscht`);
    for (const dir of ['surveys', 'results']) { try { fs.unlinkSync(path.join(DATA, dir, t.id + '.json')); } catch { /* nicht vorhanden */ } }
    console.log(`${t.email} gelöscht (inkl. Präsentationen und Ergebnisse).`);
    break;
  }
  case 'make-admin': {
    const t = findByEmail(teachers, arg) || die('Keine Lehrkraft mit dieser E-Mail gefunden.');
    t.admin = true;
    save(`${t.name}: zur Admin ernannt`, t.id);
    const admins = Object.values(teachers).filter((x) => x.admin).map((x) => x.email);
    console.log(`${t.email} ist jetzt Admin.\nAdmins: ${admins.join(', ')}`);
    break;
  }
  case 'remove-admin': {
    const t = findByEmail(teachers, arg) || die('Keine Lehrkraft mit dieser E-Mail gefunden.');
    if (!t.admin) die(`${t.email} ist keine Admin.`);
    if (Object.values(teachers).filter((x) => x.admin).length - 1 < 2) die('Es müssen mindestens zwei Admins bleiben – bitte zuerst eine weitere Lehrkraft ernennen (make-admin).');
    delete t.admin;
    save(`${t.name}: Admin-Rechte entzogen`, t.id);
    console.log(`${t.email} ist keine Admin mehr.`);
    break;
  }
  case 'set-email': {
    const t = findByEmail(teachers, arg) || die('Keine Lehrkraft mit dieser E-Mail gefunden.');
    const email = String(arg2 || '').toLowerCase().trim();
    if (konten.locked.size) die('Das geht erst, wenn alle Organisationen wieder lesbar sind (sonst könnte es die Adresse doppelt geben).');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 120) die('Bitte die neue E-Mail-Adresse angeben: node admin.js set-email alt@schule.de neu@schule.de');
    if (Object.values(teachers).some((x) => x.id !== t.id && (x.email === email || x.recoveryEmail === email))) die('Diese E-Mail ist schon registriert.');
    if (email === t.recoveryEmail) { delete t.recoveryEmail; delete t.recoveryOk; } // war die zweite Adresse → jetzt die Anmelde-E-Mail
    const old = t.email;
    t.email = email;
    delete t.reset; // „Passwort vergessen“-Link an die alte Adresse gilt nicht mehr
    save(`${t.name}: E-Mail-Adresse geändert`, t.id);
    console.log(`E-Mail geändert: ${old} → ${email}${t.admin ? '  [Admin]' : ''}\nAnmeldecode und „Passwort vergessen“ gehen jetzt an die neue Adresse.`);
    break;
  }
  case 'protokoll': {
    const list = konten.history();
    if (!konten.sql) console.log('Das Protokoll gibt es erst mit Node.js 22.13 oder neuer.');
    else if (!list.length) console.log('Noch keine Einträge.');
    for (const x of list) console.log(`${new Date(x.at).toLocaleString('de-DE', { dateStyle: 'short', timeStyle: 'short' })}  ${x.org || 'Plattform'}  ${x.by}: ${x.text}`);
    break;
  }
  case 'code':
    console.log('Registrierungscode:', config.registrationCode || '(noch keiner – Server einmal starten)');
    break;
  case 'new-code': {
    config.registrationCode = (arg || crypto.randomBytes(4).toString('hex')).toUpperCase();
    saveConfig();
    console.log('Neuer Registrierungscode:', config.registrationCode, '\nBitte Server neu starten.');
    break;
  }
  case 'school': {
    if (!arg) die('Bitte Schulnamen angeben, z. B.: node admin.js school "Goethe-Gymnasium"');
    config.schoolName = arg;
    saveConfig();
    console.log('Schulname gesetzt:', arg, '\nBitte Server neu starten.');
    break;
  }
  default:
    console.log(fs.readFileSync(__filename, 'utf8').split('*/')[0].replace(/^#!.*\n\/\*/, '').replace(/^ \* ?/gm, ''));
}
