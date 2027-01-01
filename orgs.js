'use strict';
/*
 * Organisationen auf der Plattform (z. B. Fachschaften, Schulen, Projektgruppen)
 *
 * - Zusammenarbeit (Kolleg:innen finden, Kopie schicken, gemeinsam bearbeiten, Teilen-Links) geht nur zwischen
 *   Konten, die mindestens eine Organisation gemeinsam haben (canTeam in server.js). Ein Konto kann in mehreren
 *   Organisationen sein – als Mitglied oder als Leitung.
 * - Isoliert = in keiner Organisation: QuizE allein nutzen (auch Gruppenordner für Schüler:innen), aber mit
 *   niemandem teilen oder zusammenarbeiten. Bestehende Zusammenarbeit ruht nur und ist wieder da, sobald beide
 *   wieder eine Organisation gemeinsam haben.
 * - Admins legen Organisationen an, löschen sie, wählen den Standard und bestimmen die Leitungen.
 * - Leitungen verwalten nur ihre Organisation: umbenennen, Mitglieder ansehen, per E-Mail hinzufügen, entfernen (nicht andere
 *   Leitungen), neues Passwort schicken (nicht an Admins/Leitungen) und eigener Einladungs-Link/QR-Code.
 * - Jede Organisation hat einen eigenen Einladungs-Code (Link/QR-Code). Admins sehen alle, Leitungen nur die ihrer
 *   Organisationen. Registrieren mit dem Code → Mitglied dort; wer schon ein Konto hat, tritt mit demselben Link bei.
 *   Allgemeiner Code → isoliertes Konto. Ausnahme: Das allererste Konto kommt in die Standard-Organisation.
 * - Standard-Organisation (config.defaultOrg): Ihre Sprache gilt vor dem Anmelden, neue Organisationen übernehmen Art und Sprache.
 * - Beim ersten Start entsteht aus dem bisherigen Kollegium die Standard-Organisation (Name der Schule).
 *
 * - Gast-Sitzungen (ohne Konto): Admins und Leitungen legen je Organisation einen Schlüssel fest, dazu wahlweise erlaubte
 *   IP-Adressen. Ohne Schlüssel startet niemand. Ein Gerät gibt ihn einmal ein und nutzt danach ein Token (server.js);
 *   ein neuer Schlüssel macht alle Token ungültig. Einschalten für die ganze Plattform: Verwaltung → Plattform.
 *   Gleichzeitige Gast-Sitzungen: Admins setzen je Organisation eine Obergrenze (guestCap, 0 = aus), Leitungen darunter eine
 *   eigene Grenze (guestMax). Es gilt der kleinere Wert (guestLimit).
 *
 * Daten (konten.js, je Organisation eine Datei data/orgs/<id>/konten.db): { [id]: { id, name, code, members: { [tid]: 'lead' | 'member' }, createdAt,
 *   type?: 'school' | 'uni' | 'other' (bestimmt die Bezeichnungen, siehe public/words.js; fehlt = Schule; nur Admins ändern sie),
 *   lang?: 'de' | 'en' | … (Standardsprache, siehe lang.js; fehlt = config.language; nur Admins ändern sie),
 *   color: '#rrggbb' (nur in der Verwaltung zu sehen, nur Admins ändern sie),
 *   logo?: { file: Bild in data/media, at, by: wer die Rechte am Bild bestätigt hat } (steht beim Laden neben dem QuizE-Logo),
 *   net?: { ips: ['192.0.2.0/24', …], login: Anmelden nur von dort, join: Beitreten zu Sitzungen nur von dort, at, by },
 *   noErrors?: true (Fehlerheft abgeschaltet: Mitglieder und Gäste können es nicht einschalten; nur Admins ändern das; fehlt = erlaubt),
 *   local?: { at, by } (lokale Organisation: Präsentationen und Ergebnisse nur auf den Geräten, siehe localorgs.js; nur Admins ändern das),
 *   keep?: 0 | 1 | 7 | … (Tage, die Ergebnisse nach dem Ende bleiben, siehe KEEP_DAYS; 0 = nichts speichern; nur Admins ändern es; fehlt = serverDays, länger geht nie),
 *   guest?: { h: Hash des Schlüssels, hint?: 'ab***yz', v: Stand, at }, guestIps?: ['192.0.2.1', '2001:db8::/64'],
 *   guestCap?: Obergrenze (nur Admins; fehlt = GUEST_CAP), guestMax?: eigene Grenze (fehlt = Obergrenze) } }
 */
const crypto = require('crypto');
const Langs = require('./lang');
const { STAATEN, REGIONEN, SCHULARTEN } = require('./ki');
const Curriculum = require('./public/curriculum');

function educationProfile(input = {}) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return null;
  for (const [k, v] of Object.entries(input)) {
    if (!['country', 'region', 'school'].includes(k) || typeof v !== 'string' || v.length > Curriculum.TEXT[k]) return null;
  }
  const profile = Curriculum.clean(input) || {};
  const { country, region, school } = profile;
  if (country && !STAATEN.includes(country)) return null;
  if (region && (!country || (REGIONEN[country] && !REGIONEN[country].includes(region)))) return null;
  if (school && !SCHULARTEN.includes(school)) return null;
  return profile;
}

const MAX_ORGS = 200;
const KEEP_DAYS = [0, 1, 2, 7, 14, 30]; // Auswahl für die Speicherdauer der Ergebnisse
/** Speicherdauer des Servers in Tagen (config.resultDays, sonst 2): zugleich Standard und Obergrenze für alle Organisationen */
const serverDays = (config) => (Number.isInteger(config.resultDays) && config.resultDays >= 0 && config.resultDays <= 30 ? config.resultDays : 2);
const MAX_LOGO = 1024 * 1024;
const GUEST_CAP = 5, GUEST_TOP = 50; // gleichzeitige Gast-Sitzungen je Organisation: ohne Angabe, höchstens einstellbar
/** Vorgabefarben neuer Organisationen, reihum; Admins können jede andere wählen */
const { KINDS, merge } = require('./public/words');
const COLORS = ['#2563eb', '#dc2626', '#15803d', '#f59e0b', '#7c3aed', '#0891b2', '#db2777', '#65a30d', '#ea580c', '#475569', '#14b8a6', '#92400e'];

module.exports = function orgs(app) {
  const { konten, route, auth, send, str, id, limited, config, mail, safeEqual, clientIp } = app;
  const teachers = () => app.teachers();
  const db = konten.orgs; // immer dasselbe Objekt; nach Änderungen durch admin.js neu gefüllt
  const save = () => konten.flush();

  // ---- Codes: allgemeiner Code, der frühere für isolierte Konten und je Organisation einer – alle verschieden
  const codeTaken = (c) => c === String(config.registrationCode || '').toUpperCase() || c === String(config.isolatedCode || '').toUpperCase()
    || Object.values(db).some((o) => o.code === c);
  function newCode() { let c; do c = crypto.randomBytes(4).toString('hex').toUpperCase(); while (codeTaken(c)); return c; }

  // ---- Erster Start: bisheriges Kollegium wird die Standard-Organisation (früher isolierte Konten bleiben draußen)
  if (!konten.meta.orgs) {
    konten.meta.orgs = true;
    const o = { id: id(8), name: String(config.schoolName || 'Kollegium').slice(0, 80), code: null, members: {}, createdAt: Date.now() };
    o.code = newCode();
    let touched = false;
    for (const t of Object.values(teachers())) {
      if (t.isolated) { delete t.isolated; touched = true; } else o.members[t.id] = 'member';
    }
    db[o.id] = o;
    save();
    config.defaultOrg = config.isolateNew ? null : o.id;
    delete config.isolateNew;
    app.saveConfig();
    if (touched) app.saveTeachers();
  }

  /** am seltensten benutzte Vorgabefarbe */
  function nextColor() {
    const n = (c) => Object.values(db).filter((o) => o.color === c).length;
    return COLORS.reduce((a, b) => (n(b) < n(a) ? b : a));
  }
  // Organisationen aus älteren Versionen haben noch keine Farbe
  if (Object.values(db).some((o) => !o.color)) { for (const o of Object.values(db)) if (!o.color) o.color = nextColor(); save(); }

  const all = () => Object.values(db).sort((a, b) => a.name.localeCompare(b.name, 'de'));
  const get = (oid) => db[oid] || null;
  /** Organisationen eines Kontos: [{ id, name, lead, logo? }]; color nur für die Verwaltung */
  const of = (tid, color = false) => all().filter((o) => o.members[tid]).map((o) => ({ id: o.id, name: o.name, ...(o.students?.enabled ? { courses: true } : {}), lead: o.members[tid] === 'lead', ...(o.logo ? { logo: o.logo.file } : {}), ...(color ? { color: o.color } : {}) }));
  // Die persönliche Auswahl gilt nur für Vorgaben. Rechte und Schutzregeln prüfen weiter alle Mitgliedschaften.
  function workOrg(tid) {
    const chosen = get(teachers()[tid]?.workOrgId);
    if (chosen?.members?.[tid]) return chosen;
    const mine = Object.values(db).filter((o) => o.members[tid]);
    return mine.length === 1 ? mine[0] : null;
  }
  function context(tid) {
    const o = workOrg(tid);
    return { workOrgId: o?.id || null, education: o?.education || {} };
  }
  function clearChoice(tid, oid) {
    const t = teachers()[tid];
    if (t?.workOrgId === oid) delete t.workOrgId;
    if (t?.privacyAccepted) delete t.privacyAccepted[oid];
  }
  route('PUT', '/api/me/work-org', auth((req, res, { teacher, body }) => {
    const o = typeof body.id === 'string' && get(body.id);
    if (!o?.members?.[teacher.id]) return send(res, 403, { error: 'Nicht (mehr) Mitglied.' });
    teacher.workOrgId = o.id;
    save();
    send(res, 200, context(teacher.id));
  }), { limit: 1024 });
  // ---- Bezeichnungen: Schule, Universität oder Sonstige (public/words.js)
  const typeOf = (o) => (o && KINDS[o.type] ? o.type : 'school');
  /** Konto → Art seiner Organisationen (verschiedene oder keine: neutral) */
  const wordsOf = (tid) => { const o = workOrg(tid); return o ? typeOf(o) : merge(Object.values(db).filter((x) => x.members[tid]).map(typeOf)); };
  /** Vor dem Anmelden: Art aller Organisationen der Plattform; noch keine: Schule wie bisher */
  const platformWords = () => { const list = Object.values(db); return list.length ? merge(list.map(typeOf)) : 'school'; };
  // ---- Standardsprache (lang.js); wer am Gerät selbst eine wählt, behält sie
  const langOf = (o) => Langs.known(o && o.lang) || Langs.clean(config.language);
  const only = (list) => { const l = new Set(list.map(langOf)); return l.size === 1 ? [...l][0] : null; };
  /** Ohne Konto und Sitzung: Standard-Organisation, sonst die gemeinsame Sprache aller, sonst config.language (install.sh) */
  const platformLang = () => (get(config.defaultOrg) ? langOf(get(config.defaultOrg)) : only(Object.values(db)) || Langs.clean(config.language));
  /** Konto → Sprache seiner Organisationen (verschiedene oder keine: Plattform) */
  const langFor = (tid) => { const o = workOrg(tid); return o ? langOf(o) : only(Object.values(db).filter((x) => x.members[tid])) || platformLang(); };
  /** Fehlerheft abgeschaltet? Es genügt eine Organisation des Kontos; bei Gast-Sitzungen (oid) zählt nur deren Organisation */
  const errorsOff = (tid, oid = null) => (oid ? !!get(oid)?.noErrors : Object.values(db).some((o) => o.noErrors && o.members[tid]));
  const keepMax = () => serverDays(config), keepChoices = () => [...KEEP_DAYS.filter((d) => d < keepMax()), keepMax()];
  const keepOf = (o) => (KEEP_DAYS.includes(o.keep) ? Math.min(o.keep, keepMax()) : keepMax());
  /** So viele Tage bleiben Ergebnisse eines Kontos nach dem Ende (0 = nicht speichern). Bei mehreren Organisationen gilt die kürzeste Dauer */
  const keepDays = (tid) => { const l = Object.values(db).filter((o) => o.members[tid]).map(keepOf); return l.length ? Math.min(...l) : keepMax(); };
  /** Lokale Organisation? Bei mehreren genügt eine */
  const inLocal = (tid) => Object.values(db).some((o) => o.local && o.members[tid]);
  /** Haben a und b eine Organisation gemeinsam? */
  const share = (a, b) => Object.values(db).some((o) => o.members[a] && o.members[b]);
  const byCode = (code) => { const c = String(code || '').toUpperCase(); return c ? Object.values(db).find((o) => o.code && safeEqual(o.code, c)) || null : null; };
  function add(oid, tid, role = 'member') {
    const o = get(oid);
    if (!o) return false;
    // A rejoin must never revive an old individual AI grant, even if the vault was locked on exit.
    if (!o.members[tid]) (o.aiMembership ||= {})[tid] = id(16);
    if (o.members[tid] !== 'lead' || role === 'lead') o.members[tid] = role;
    save();
    if (o.noErrors) app.dropErrors(); // laufende Sitzungen des neuen Mitglieds
    return true;
  }
  function dropCourses(o, tid) {
    if (!o.students) return;
    o.students.courses = o.students.courses.filter(c => c.owner !== tid);
    students.notify(o);
  }
  function removeTeacher(tid) { let n = 0; for (const o of Object.values(db)) if (o.members[tid]) { delete o.aiMembership?.[tid]; delete o.members[tid]; dropCourses(o, tid); n++; } if (n) save(); return n; }

  // ---- Gast-Sitzungen: Schlüssel und erlaubte Adressen
  // Der Schlüssel bestimmt die Organisation, deshalb für alle dasselbe Salz (aus dem Server-Geheimnis) und keine zwei gleichen Schlüssel.
  const guestSalt = crypto.createHmac('sha256', config.secret).update('quize-guest-key').digest('hex');
  const guestHash = (key) => crypto.scryptSync(key, guestSalt, 64).toString('hex');
  const cleanKey = (v) => String(v).normalize('NFC').trim();
  /** Schlüssel zum Wiedererkennen: die ersten und letzten zwei Zeichen */
  const keyHint = (k) => { const c = [...k]; return c.slice(0, 2).join('') + '***' + c.slice(-2).join(''); };
  const guestCap = (o) => o.guestCap ?? GUEST_CAP;
  /** So viele Gast-Sitzungen darf die Organisation gleichzeitig haben (0 = ausgeschaltet) */
  const guestLimit = (oid) => { const o = guestOrg(oid); return o ? Math.min(guestCap(o), o.guestMax ?? GUEST_TOP) : 0; };
  /** Kann gerade irgendeine Organisation Gast-Sitzungen starten? */
  const guestReady = () => Object.values(db).some((o) => o.guest && guestLimit(o.id) > 0);
  /**
   * Zu leicht zu erratende Schlüssel → Fehlertext oder ''. Strenger als bei Passwörtern: Ein Gast-Schlüssel gilt für viele Geräte.
   * Name der Organisation und der Plattform, naheliegende Wörter, Jahreszahlen und eine kurze Zahl am Ende zählen nicht mit –
   * übrig bleiben müssen mindestens 8 Zeichen, insgesamt mindestens 6 verschiedene.
   */
  const KEY_WORDS = ['quize', 'schule', 'schul', 'gast', 'gäste', 'schlüssel', 'schluessel', 'passwort', 'password', 'lehrer', 'lehrerin', 'klasse', 'test', 'sitzung', 'session', 'start', 'geheim', 'hallo', 'willkommen', 'qwertz', 'qwerty', 'asdf', 'abcd'];
  function weakKey(key, o) {
    const k = String(key || ''), low = k.toLowerCase();
    const msg = 'Dieser Schlüssel ist zu leicht zu erraten. Nimm drei bis vier Wörter, die nichts miteinander zu tun haben, oder tippe auf „Zufällig“.';
    if (app.weakPassword(k, { name: o ? o.name : '' })) return msg;
    const names = [o && o.name, config.schoolName].flatMap((x) => String(x || '').toLowerCase().split(/[^a-zäöüß0-9]+/)).filter((w) => w.length >= 4);
    let rest = low.replace(/[^a-zäöüß0-9]/g, '');
    for (const w of [...names, ...KEY_WORDS].sort((a, b) => b.length - a.length)) rest = rest.split(w).join('');
    rest = rest.replace(/(?:19|20)\d\d/g, '').replace(/0123|1234|2345|3456|4567|5678|6789|9876|8765|7654|6543|5432|4321/g, '');
    if (/^\D+\d{1,4}$/.test(rest)) rest = rest.replace(/\d+$/, ''); // Wort mit angehängter Zahl („Pinguin12“)
    if (rest.length < 8 || new Set(low.replace(/\s/g, '')).size < 6) return msg;
    return '';
  }
  /** Schlüssel → Organisations-ID oder null */
  function guestByKey(key) {
    const k = cleanKey(key);
    if (!k || !Object.values(db).some((o) => o.guest)) return null;
    const hash = guestHash(k);
    const o = Object.values(db).find((x) => x.guest && safeEqual(x.guest.h, hash));
    if (o && !o.guest.hint) { o.guest.hint = keyHint(k); save(); } // Schlüssel aus älteren Versionen: beim ersten Benutzen nachtragen
    // Schlüssel von vor der Prüfung: beim ersten Benutzen bewerten, die Verwaltung warnt dann (der Server kennt nur den Hash)
    if (o && o.guest.weak === undefined) { o.guest.weak = !!weakKey(k, o); save(); }
    return o ? o.id : null;
  }
  const guestOrg = (oid) => (Object.hasOwn(db, oid) ? db[oid] : null);
  const guestVersion = (oid) => guestOrg(oid)?.guest?.v ?? null;
  /**
   * Zugang im QR-Code: verbindet ein Gerät ohne Eingabe des Schlüssels. Er enthält den Schlüssel nicht (der Server kennt nur dessen
   * Hash), sondern Organisation und Signatur über den Stand des Schlüssels: Ein neuer Schlüssel macht auch den QR-Code ungültig.
   */
  const guestQr = (o) => `qzq1.${o.id}.${crypto.createHmac('sha256', config.secret).update(`quize-guest-qr.${o.id}.${o.guest.v}`).digest('base64url')}`;
  /** Zugang aus dem QR-Code → Organisations-ID oder null */
  function guestByQr(token) {
    const o = guestOrg(/^qzq1\.(\w{1,40})\.[\w-]{43}$/.exec(String(token || ''))?.[1]);
    return o && o.guest && safeEqual(token, guestQr(o)) ? o.id : null;
  }
  const plainIp = (ip) => String(ip || '').replace(/^::ffff:(?=\d+\.)/i, '');
  const matchers = new WeakMap(); // Liste → Prüffunktion (beim Speichern entsteht eine neue Liste)
  function guestIpOk(oid, ip) {
    const list = guestOrg(oid)?.guestIps;
    if (!list || !list.length) return true;
    if (!matchers.has(list)) matchers.set(list, app.ipMatcher(list, 'Erlaubte Adressen'));
    return matchers.get(list)(plainIp(ip));
  }
  /** Darf von dieser Adresse überhaupt eine Organisation mit Schlüssel starten? (Ohne Schlüssel: ja, dann scheitert der Schlüssel) */
  function guestIpAny(ip) {
    const withKey = Object.values(db).filter((o) => o.guest);
    return !withKey.length || withKey.some((o) => guestIpOk(o.id, ip));
  }
  /** Vorschlag zum Eintragen: IPv4 einzeln, IPv6 als /64-Netz (Geräte wechseln den hinteren Teil) */
  function ipHint(ip) {
    const a = plainIp(ip);
    if (!a.includes(':') || a === '::1') return a;
    const [left, right] = a.split('::');
    const l = left ? left.split(':') : [], r = right ? right.split(':') : [];
    const full = right === undefined ? l : [...l, ...Array(Math.max(0, 8 - l.length - r.length)).fill('0'), ...r];
    return full.slice(0, 4).join(':') + '::/64';
  }
  /** Netz der Organisation */
  function netOk(list, ip) {
    if (!matchers.has(list)) matchers.set(list, app.ipMatcher(list, 'Netz'));
    return matchers.get(list)(plainIp(ip));
  }
  /** Anmelden: Gilt für ein Konto eine Grenze, muss die Adresse zu einer seiner Organisationen mit Grenze passen → '' oder Grund */
  function loginBlock(t, ip) {
    if (!t || t.admin) return ''; // Admins nie aussperren (sie können Fehler beheben)
    const strict = Object.values(db).filter((o) => o.members[t.id] && o.net && o.net.login && o.net.ips.length);
    if (!strict.length || strict.some((o) => netOk(o.net.ips, ip))) return '';
    return `„${strict[0].name}“ erlaubt die Anmeldung nur in freigegebenen Netzen, zum Beispiel ‹im WLAN der Schule›.`;
  }
  /** Beitreten zu einer Sitzung dieser Lehrkraft von hier aus erlaubt? */
  function joinIpOk(tid, ip) {
    const strict = Object.values(db).filter((o) => o.members[tid] && o.net && o.net.join && o.net.ips.length);
    return !strict.length || strict.some((o) => netOk(o.net.ips, ip));
  }
  const netOut = (req, o) => { const n = o.net || { ips: [] }; return { ips: n.ips, login: !!n.login, join: !!n.join, at: n.at || null, suggest: ipHint(clientIp(req)), here: !!n.ips.length && netOk(n.ips, clientIp(req)) }; };
  /** Adressen prüfen → bereinigte Liste oder Fehlertext */
  function cleanIps(list) {
    if (!Array.isArray(list) || list.length > 50 || list.some((x) => typeof x !== 'string')) return 'Höchstens 50 Einträge.';
    const ips = [...new Set(list.map((x) => x.trim()).filter(Boolean))];
    for (const ip of ips) {
      try { app.ipMatcher([ip], ''); } catch { return `„${ip.slice(0, 60)}“ ist keine gültige IP-Adresse. Erlaubt sind Adressen wie 192.0.2.10 und Bereiche wie 192.0.2.0/24.`; }
    }
    return ips;
  }
  const guestOut = (req, o) => ({ on: config.guestSessions === true, key: !!o.guest, hint: (o.guest && o.guest.hint) || null, weak: !!(o.guest && o.guest.weak), at: o.guest ? o.guest.at : null, ips: o.guestIps || [], limit: guestLimit(o.id), cap: guestCap(o), max: o.guestMax ?? null, top: GUEST_TOP, now: app.guestsNow(o.id), suggest: ipHint(clientIp(req)) });

  // ---- Rechte
  const isLead = (t, o) => !!(t && o && o.members[t.id] === 'lead');
  const canManage = (t, o) => !!(t && o && (t.admin || isLead(t, o)));
  const nameOf = (t) => (t ? t.name || t.email : 'Unbekannt');
  const privacy = require('./privacy')(app, { keepOf, typeOf, managed });
  const students = require('./students')({ ...app, privacy }, (o, ip) => !o.net?.login || !o.net.ips.length || netOk(o.net.ips, ip));
  privacy.start(students.notify);
  app.legal.onPrivacy(privacy.sync);
  const inviteUrl = (req, o) => app.inviteUrl(req, o.code);
  /** Kurzfassung; Einladungs-Code und -Link nur für Admins und Leitungen dieser Organisation */
  const summary = (o, me, req) => {
    const ids = Object.keys(o.members).filter((tid) => teachers()[tid]);
    return { id: o.id, name: o.name, type: typeOf(o), lang: langOf(o), education: o.education || {}, errors: !o.noErrors, localOnly: !!o.local, keep: keepOf(o), keepChoices: keepChoices(), count: ids.length, leads: ids.filter((tid) => o.members[tid] === 'lead').map((tid) => nameOf(teachers()[tid])).sort((a, b) => a.localeCompare(b, 'de')),
      ...(o.logo ? { logo: o.logo.file } : {}), ...(me.admin ? { color: o.color } : {}),
      lead: o.members[me.id] === 'lead', member: !!o.members[me.id], isDefault: config.defaultOrg === o.id,
      ...(req && canManage(me, o) ? { code: o.code, inviteUrl: inviteUrl(req, o), guestKey: !!o.guest, guestLimit: guestLimit(o.id), guestUrl: o.guest ? app.guestUrl(req, guestQr(o)) : null } : {}) };
  };
  function detail(req, o, me) {
    const members = Object.entries(o.members).map(([tid, role]) => [teachers()[tid], role]).filter(([t]) => t).map(([t, role]) => ({
      id: t.id, name: t.name, email: t.email, ...(o.students?.courses.some(c => c.owner === t.id) ? { ownsCourses: true } : {}), lead: role === 'lead', admin: !!t.admin, me: t.id === me.id,
      createdAt: t.createdAt || null, lastLoginAt: t.lastLoginAt || null, surveys: app.usageOf(t.id).surveys,
      orgs: of(t.id).length, ...app.local().memberState(o, t),
    })).sort((a, b) => (b.lead - a.lead) || a.name.localeCompare(b.name, 'de'));
    return { ...summary(o, me, req), members, privacy: { ...privacy.info(o), ...privacy.fields(o) }, ...(me.admin ? { students: students.settings(req, o) } : {}), guest: guestOut(req, o), net: netOut(req, o), admin: !!me.admin, mail: mail.configured(), schoolName: config.schoolName };
  }
  /** Organisation aus der Adresse, nur für Admins oder ihre Leitungen – sonst Antwort 404 */
  function managed(res, teacher, oid) {
    app.syncTeachers();
    const o = get(oid);
    if (!canManage(teacher, o)) { send(res, 404, { error: 'Organisation nicht gefunden.' }); return null; }
    return o;
  }
  const adminOnly = (h) => auth((req, res, ctx) => (ctx.teacher.admin ? h(req, res, ctx) : send(res, 403, { error: 'Nur für Admins.' })));
  const cleanName = (v) => str(v, 80).replace(/[\u0000-\u001f<>]/g, '').trim();

  // ---- Übersicht: Admins alle, Leitungen ihre
  route('GET', '/api/orgs', auth((req, res, { teacher }) => {
    app.syncTeachers();
    send(res, 200, all().filter((o) => teacher.admin || isLead(teacher, o)).map((o) => summary(o, teacher, req)));
  }));

  // ---- Einladungs-Link öffnen: Wohin führt der Code? (für die Registrierungsseite; Code im Body, nicht in der Adresse)
  route('POST', '/api/invite-info', (req, res, { body }) => {
    if (limited('invinfo:' + clientIp(req), 60, 600e3)) return send(res, 429, { error: 'Zu viele Anfragen. Bitte kurz warten.' });
    const code = str(body.code, 40).toUpperCase();
    const o = byCode(code);
    if (o) return send(res, 200, { kind: 'org', name: o.name, lang: langOf(o), ...(body.privacy ? { privacyUrl: privacy.url(o) } : {}) });
    if ([config.registrationCode, config.isolatedCode].some((c) => c && safeEqual(code, String(c).toUpperCase()))) return send(res, 200, { kind: 'general' });
    send(res, 404, { error: 'Diesen Einladungs-Code gibt es nicht (mehr).' });
  }, { limit: 1024 });
  // Mit bestehendem Konto über den Einladungs-Link einer Organisation beitreten (dry: nur nachsehen)
  route('POST', '/api/orgs/join', auth((req, res, { teacher, body }) => {
    if (limited('orgjoin:' + teacher.id, 30, 600e3)) return send(res, 429, { error: 'Zu viele Versuche. Bitte kurz warten.' });
    const o = byCode(str(body.code, 40));
    if (!o) return send(res, 404, { error: 'Dieser Einladungs-Code gehört zu keiner Organisation (mehr).' });
    const member = !!o.members[teacher.id];
    if (!body.dry && !member) add(o.id, teacher.id);
    send(res, 200, { id: o.id, name: o.name, member: member || !body.dry, joined: !body.dry && !member });
  }), { limit: 1024 });
  route('GET', '/api/orgs/:id', auth((req, res, { teacher, params }) => {
    const o = managed(res, teacher, params.id);
    if (o) send(res, 200, detail(req, o, teacher));
  }));

  // ---- Admin: anlegen, löschen, Standard; umbenennen dürfen auch die Leitungen
  route('POST', '/api/orgs', adminOnly((req, res, { teacher, body }) => {
    const name = cleanName(body.name);
    if (!name) return send(res, 400, { error: 'Bitte einen Namen angeben.' });
    if (Object.keys(db).length >= MAX_ORGS) return send(res, 400, { error: 'Zu viele Organisationen.' });
    if (all().some((o) => o.name.toLowerCase() === name.toLowerCase())) return send(res, 409, { error: 'Eine Organisation mit diesem Namen gibt es schon.' });
    if (body.type != null && !Object.hasOwn(KINDS, body.type)) return send(res, 400, { error: 'Unbekannte Art der Organisation.' });
    if (body.lang != null && !Langs.known(body.lang)) return send(res, 400, { error: 'Diese Sprache gibt es nicht.' });
    const education = educationProfile(body.education);
    if (!education) return send(res, 400, { error: 'Ungültige Angabe.' });
    const o = { id: id(8), name, education, type: body.type || 'school', lang: body.lang || platformLang(), code: newCode(), members: {}, color: nextColor(), createdAt: Date.now(), ...(body.local === true ? { local: { at: Date.now(), by: teacher.id } } : {}) };
    o.privacyBase = privacy.fingerprint(o);
    db[o.id] = o;
    konten.note(teacher.name, `Organisation „${name}“ angelegt`, { oid: o.id });
    save();
    send(res, 200, detail(req, o, teacher));
  }), { limit: 4096 });
  route('PUT', '/api/orgs/:id', auth((req, res, { teacher, params, body }) => {
    const o = managed(res, teacher, params.id);
    if (!o) return;
    if ((body.education !== undefined || body.isDefault != null || body.color != null || body.type != null || body.lang != null || body.errors != null || body.local != null) && !teacher.admin) return send(res, 403, { error: 'Nur für Admins.' });
    const education = educationProfile(body.education);
    if (!education) return send(res, 400, { error: 'Ungültige Angabe.' });
    if (body.color != null && !/^#[0-9a-f]{6}$/i.test(body.color)) return send(res, 400, { error: 'Ungültige Farbe.' });
    if (body.type != null && !Object.hasOwn(KINDS, body.type)) return send(res, 400, { error: 'Unbekannte Art der Organisation.' });
    if (body.lang != null && !Langs.known(body.lang)) return send(res, 400, { error: 'Diese Sprache gibt es nicht.' });
    if (body.errors != null && typeof body.errors !== 'boolean') return send(res, 400, { error: 'Ungültige Angabe.' });
    if (body.local != null && typeof body.local !== 'boolean') return send(res, 400, { error: 'Ungültige Angabe.' });
    if (body.keep != null && !keepChoices().includes(body.keep)) return send(res, 400, { error: body.keep > keepMax() ? 'So lange speichert dieser Server keine Ergebnisse.' : 'Ungültige Angabe.' });
    const beforePrivacy = privacy.fingerprint(o);
    if (body.name != null) {
      const name = cleanName(body.name);
      if (!name) return send(res, 400, { error: 'Bitte einen Namen angeben.' });
      if (all().some((x) => x.id !== o.id && x.name.toLowerCase() === name.toLowerCase())) return send(res, 409, { error: 'Eine Organisation mit diesem Namen gibt es schon.' });
      o.name = name;
    }
    if (body.color != null) o.color = body.color.toLowerCase();
    if (body.type != null) o.type = body.type;
    if (body.education !== undefined) o.education = education;
    if (body.lang != null) o.lang = body.lang;
    if (body.errors != null && body.errors === !!o.noErrors) {
      if (body.errors) delete o.noErrors; else o.noErrors = true;
      konten.note(teacher.name, `Fehlerheft ${body.errors ? 'erlaubt' : 'abgeschaltet'}`, { oid: o.id });
    }
    const shorter = body.keep != null && body.keep < keepOf(o);
    if (body.keep != null && body.keep !== keepOf(o)) {
      if (body.keep === keepMax()) delete o.keep; else o.keep = body.keep;
      konten.note(teacher.name, body.keep ? `Speicherdauer der Ergebnisse: ${body.keep} ${body.keep === 1 ? 'Tag' : 'Tage'}` : 'Ergebnisse werden nicht mehr gespeichert', { oid: o.id });
    }
    if (body.isDefault != null) { config.defaultOrg = body.isDefault ? o.id : config.defaultOrg === o.id ? null : config.defaultOrg; app.saveConfig(); }
    const localNew = body.local != null && body.local !== !!o.local;
    if (localNew) {
      if (body.local) o.local = { at: Date.now(), by: teacher.id }; else delete o.local;
      konten.note(teacher.name, body.local ? 'Präsentationen und Ergebnisse nur noch auf den Geräten' : 'Präsentationen und Ergebnisse wieder auf dem Server', { oid: o.id });
    }
    if (beforePrivacy !== privacy.fingerprint(o)) privacy.publish(o, beforePrivacy);
    save();
    const mailed = localNew ? app.local().announce(o, req) : undefined;
    if (body.errors === false) app.dropErrors();
    if (shorter) app.trimResults(); // gilt auch für schon Gespeichertes; länger gilt nur für Neues
    send(res, 200, { ...detail(req, o, teacher), ...(mailed != null ? { mailed } : {}) });
  }), { limit: 4096 });
  route('DELETE', '/api/orgs/:id', adminOnly((req, res, { teacher, params }) => {
    if (!get(params.id)) return send(res, 404, { error: 'Organisation nicht gefunden.' });
    students.notify(get(params.id), true);
    app.endGuests(params.id);
    konten.note(teacher.name, `Organisation „${get(params.id).name}“ gelöscht`);
    app.aiChat?.()?.removeOrg(params.id);
    for (const tid of Object.keys(db[params.id].members)) clearChoice(tid, params.id);
    delete db[params.id];
    save();
    if (config.defaultOrg === params.id) { config.defaultOrg = null; app.saveConfig(); }
    send(res, 200, { ok: true });
  }));

  // ---- Admin und Leitungen: Einladungs-Code, Mitglieder
  route('POST', '/api/orgs/:id/code', auth((req, res, { teacher, params }) => {
    const o = managed(res, teacher, params.id);
    if (!o) return;
    o.code = newCode();
    konten.note(teacher.name, 'Einladungs-Code erneuert', { oid: o.id });
    save();
    send(res, 200, { code: o.code, inviteUrl: inviteUrl(req, o) });
  }));
  // Logo: nur mit bestätigten Rechten am Bild (wer bestätigt hat, wird gespeichert)
  route('POST', '/api/orgs/:id/logo', auth((req, res, { teacher, params, body }) => {
    const o = managed(res, teacher, params.id);
    if (!o) return;
    if (body.rights !== true) return send(res, 400, { error: 'Bitte bestätige, dass du die Rechte an diesem Logo hast.' });
    if (limited('orglogo:' + teacher.id, 20, 3600e3)) return send(res, 429, { error: 'Zu viele Bilder in kurzer Zeit.' });
    if (String(body.data || '').length > MAX_LOGO * 1.4) return send(res, 413, { error: 'Das Logo ist zu groß (max. 1 MB).' });
    o.logo = { file: app.storeDataUrl(body.data), at: Date.now(), by: teacher.id };
    save();
    send(res, 200, detail(req, o, teacher));
  }), { limit: 2 * 1024 * 1024 });
  route('DELETE', '/api/orgs/:id/logo', auth((req, res, { teacher, params }) => {
    const o = managed(res, teacher, params.id);
    if (!o) return;
    delete o.logo; // die Datei räumt gcMedia in server.js auf
    save();
    send(res, 200, detail(req, o, teacher));
  }));
  /** Alle Leitungen über einen geänderten Gast-Schlüssel informieren (ohne den Schlüssel) → Zahl der E-Mails */
  function mailKeyChange(o, by, what, ended) {
    if (!mail.configured()) return 0;
    const leads = Object.keys(o.members).filter((tid) => o.members[tid] === 'lead').map((tid) => teachers()[tid]).filter(Boolean);
    const when = new Date().toLocaleString('de-DE', { timeZone: 'Europe/Berlin', dateStyle: 'long', timeStyle: 'short' });
    for (const t of leads) {
      mail.send({
        to: t.email,
        subject: `QuizE: Schlüssel für Gast-Sitzungen ${what} – ${o.name}`,
        title: `Schlüssel für Gast-Sitzungen ${what}`,
        text: `Hallo ${t.firstName || nameOf(t)},\n\n${nameOf(by)} hat am ${when} Uhr den Schlüssel für Gast-Sitzungen von „${o.name}“ ${what}. `
          + (what === 'entfernt' ? 'Ohne Schlüssel kann niemand mehr Gast-Sitzungen dieser Organisation starten.' : 'Alle Geräte brauchen beim nächsten Start den neuen Schlüssel. Er steht aus Sicherheitsgründen nicht in dieser E-Mail.\n\nZum Verbinden gibt es in QuizE unter „Meine Organisation“ → „Gast-Sitzungen“ auch einen QR-Code. Ein früherer gilt nicht mehr. Wer den QR-Code hat, kann ohne Konto Sitzungen starten. Stelle ihn deshalb nicht ins Netz, hänge ihn nur in einem abgeschlossenen Raum auf, zu dem nur Berechtigte Zutritt haben, und gib ihn nicht an Unbefugte weiter.')
          + (ended ? ' Laufende Gast-Sitzungen wurden beendet.' : ''),
        footer: 'Unerwartete Änderung? Lege in QuizE unter „Meine Organisation“ → „Gast-Sitzungen“ einen neuen Schlüssel fest und frage bei deiner Admin nach.',
      }).catch((e) => console.warn('[QuizE] Hinweis zum Gast-Schlüssel nicht gesendet:', e.message));
    }
    return leads.length;
  }
  // Netz der Organisation: ips (Liste), login / join (an oder aus)
  route('PUT', '/api/orgs/:id/net', auth((req, res, { teacher, params, body }) => {
    const o = managed(res, teacher, params.id);
    if (!o) return;
    const n = { ...(o.net || { ips: [] }) };
    if (body.ips !== undefined) { const ips = cleanIps(body.ips); if (typeof ips === 'string') return send(res, 400, { error: ips }); n.ips = ips; }
    for (const k of ['login', 'join']) if (body[k] !== undefined) n[k] = body[k] === true;
    if (!n.ips.length) { n.login = n.join = false; }
    // nicht selbst aussperren: Wer die Grenze setzt, muss gerade in einem der Netze sein (Admins sind ohnehin ausgenommen)
    if (n.login && !teacher.admin && !netOk(n.ips, clientIp(req))) {
      return send(res, 409, { error: `Dein Gerät ist gerade in keinem dieser Netze (${ipHint(clientIp(req))}). Du würdest dich selbst aussperren. Nimm zuerst dein Netz in die Liste auf.` });
    }
    if (n.ips.length || n.login || n.join) o.net = { ...n, at: Date.now(), by: teacher.id }; else delete o.net;
    konten.note(teacher.name, 'Netz der Organisation geändert', { oid: o.id });
    save();
    send(res, 200, detail(req, o, teacher));
  }), { limit: 8192 });
  // Wie viele Geräte nutzen den Gast-Zugang gerade? (fragt die Verwaltung regelmäßig ab)
  route('GET', '/api/orgs/:id/guest-now', auth((req, res, { teacher, params }) => {
    const o = managed(res, teacher, params.id);
    if (o) send(res, 200, app.guestsNow(o.id));
  }));
  // Gast-Sitzungen: key = neuer Schlüssel ('' = entfernen), end = dabei laufende Gast-Sitzungen beenden, ips = erlaubte Adressen ([] = alle),
  // cap = Obergrenze gleichzeitiger Gast-Sitzungen (nur Admins, 0 = aus), max = eigene Grenze darunter (null = wie Obergrenze)
  route('PUT', '/api/orgs/:id/guest', auth((req, res, { teacher, params, body }) => {
    const o = managed(res, teacher, params.id);
    if (!o) return;
    if (limited('orgguest:' + teacher.id, 20, 15 * 60e3)) return send(res, 429, { error: 'Zu viele Änderungen. Bitte in 15 Minuten erneut.' });
    let ips = null, key = null;
    if (body.cap !== undefined) {
      if (!teacher.admin) return send(res, 403, { error: 'Nur für Admins.' });
      if (!Number.isInteger(body.cap) || body.cap < 0 || body.cap > GUEST_TOP) return send(res, 400, { error: `Bitte eine ganze Zahl von 0 bis ${GUEST_TOP} eingeben.` });
    }
    const cap = body.cap ?? guestCap(o);
    if (body.max != null && (!Number.isInteger(body.max) || body.max < 0 || body.max > cap)) return send(res, 400, { error: `Bitte eine ganze Zahl von 0 bis ${cap} eingeben.` });
    if (body.ips !== undefined) {
      ips = cleanIps(body.ips);
      if (typeof ips === 'string') return send(res, 400, { error: ips });
    }
    if (body.key !== undefined) {
      if (typeof body.key !== 'string') return send(res, 400, { error: 'Ungültiger Schlüssel.' });
      key = cleanKey(body.key);
      if (key && (key.length < 10 || key.length > 64)) return send(res, 400, { error: 'Der Schlüssel braucht 10 bis 64 Zeichen.' });
      if (/^qz[gq]1\./.test(key)) return send(res, 400, { error: 'Bitte einen anderen Schlüssel wählen.' });
      const weak = key && weakKey(key, o);
      if (weak) return send(res, 400, { error: weak });
    }
    const had = !!o.guest;
    if (key) {
      const h = guestHash(key);
      if (Object.values(db).some((x) => x.id !== o.id && x.guest && safeEqual(x.guest.h, h))) return send(res, 409, { error: 'Bitte einen anderen Schlüssel wählen.' });
      o.guest = { h, hint: keyHint(key), v: id(8), at: Date.now(), weak: false };
    } else if (key === '') delete o.guest;
    if (body.cap !== undefined) { o.guestCap = cap; konten.note(teacher.name, `Obergrenze für Gast-Sitzungen: ${cap}`, { oid: o.id }); }
    if (body.max !== undefined) {
      if (body.max === null) delete o.guestMax; else o.guestMax = body.max;
      konten.note(teacher.name, `Eigene Grenze für Gast-Sitzungen: ${body.max ?? 'wie Obergrenze'}`, { oid: o.id });
    }
    if (ips) { if (ips.length) o.guestIps = ips; else delete o.guestIps; }
    if (key || (key === '' && had)) konten.note(teacher.name, `Schlüssel für Gast-Sitzungen ${!key ? 'entfernt' : had ? 'geändert' : 'festgelegt'}`, { oid: o.id });
    if (ips) konten.note(teacher.name, 'Erlaubte Adressen für Gast-Sitzungen geändert', { oid: o.id });
    save();
    const ended = key === '' || (key && body.end === true);
    if (ended || !guestLimit(o.id)) app.endGuests(o.id);
    const mailed = key || (key === '' && had) ? mailKeyChange(o, teacher, !key ? 'entfernt' : had ? 'geändert' : 'festgelegt', ended) : 0;
    send(res, 200, { ...detail(req, o, teacher), mailed });
  }), { limit: 8192 });
  // Hinzufügen gibt es hier nicht: Wer dazugehört, tritt selbst über QR-Code oder Link bei (/api/orgs/join) – so bleiben fremde Konten unsichtbar
  // Leitung ernennen / entziehen (nur Admins)
  route('PUT', '/api/orgs/:id/members/:tid', adminOnly((req, res, { teacher, params, body }) => {
    const o = get(params.id);
    if (!o || !o.members[params.tid]) return send(res, 404, { error: 'Nicht gefunden.' });
    o.members[params.tid] = body.lead ? 'lead' : 'member';
    konten.note(teacher.name, `${nameOf(teachers()[params.tid])}: ${body.lead ? 'Leitung' : 'keine Leitung mehr'}`, { oid: o.id });
    save();
    send(res, 200, detail(req, o, teacher));
  }), { limit: 4096 });
  route('DELETE', '/api/orgs/:id/members/:tid', auth((req, res, { teacher, params }) => {
    const o = managed(res, teacher, params.id);
    if (!o) return;
    if (!o.members[params.tid]) return send(res, 404, { error: 'Nicht (mehr) Mitglied.' });
    if (!teacher.admin && o.members[params.tid] === 'lead') return send(res, 403, { error: 'Leitungen kann nur eine Admin entfernen.' });
    app.aiChat?.()?.leave(o.id, params.tid);
    delete o.aiMembership?.[params.tid];
    clearChoice(params.tid, o.id);
    delete o.members[params.tid];
    dropCourses(o, params.tid);
    konten.note(teacher.name, `${nameOf(teachers()[params.tid])} aus der Organisation entfernt`, { oid: o.id });
    save();
    send(res, 200, detail(req, o, teacher));
  }));
  // Neues Passwort per E-Mail (Leitungen: nur an normale Mitglieder, nicht an Admins oder Leitungen)
  route('POST', '/api/orgs/:id/members/:tid/reset', auth(async (req, res, { teacher, params }) => {
    const o = managed(res, teacher, params.id);
    if (!o) return;
    const t = o.members[params.tid] && teachers()[params.tid];
    if (!t) return send(res, 404, { error: 'Nicht (mehr) Mitglied.' });
    if (!teacher.admin && (t.admin || o.members[t.id] === 'lead')) return send(res, 403, { error: 'Admins und Leitungen bekommen ein neues Passwort nur über eine Admin.' });
    try { await app.mailNewPassword(req, t, teacher); } catch (e) { return send(res, e.status || 502, { error: e.message }); }
    send(res, 200, { ok: true });
  }));

  return { privacy, context, inLocal, errorsOff, keepDays, typeOf, wordsOf, platformWords, langOf, langFor, platformLang, loginBlock, joinIpOk, guestByKey, guestByQr, guestVersion, guestReady, guestLimit, guestIpOk, guestIpAny, all, get, of, share, byCode, add, removeTeacher, newCode, codeTaken };
};
