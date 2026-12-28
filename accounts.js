'use strict';
/*
 * Konten und Verwaltung
 *
 * - Das erste Konto ist Admin. Admins sind normale Lehrer-Konten und können zusätzlich:
 *   Lehrkräfte auflisten, löschen, ihnen ein neues Passwort per E-Mail schicken und ihre E-Mail-Adresse ändern,
 *   andere zu Admins ernennen oder ihnen die Admin-Rechte entziehen (es bleiben immer mindestens zwei Admins),
 *   einen Einladungs-Link/QR-Code (Registrierungscode schon ausgefüllt) zeigen und erneuern,
 *   den Schulnamen ändern und den E-Mail-Versand (SMTP) einrichten.
 *   Der allgemeine Einladungs-Link legt immer isolierte Konten an (in keiner Organisation, siehe orgs.js); in eine
 *   Organisation führt nur deren eigener Link.
 * - Zweite E-Mail-Adresse (Pflicht für Admins, für alle möglich): per Code bestätigt; „Passwort vergessen“ geht
 *   auch über sie – falls das eigentliche Postfach nicht mehr erreichbar ist.
 * - Notfall (niemand kommt mehr hinein): auf dem Server `node admin.js …` (set-email, reset-password, make-admin).
 * - Jede Lehrkraft kann ihr Profil (Vor-/Nachname, E-Mail) und ihr Passwort ändern (Anmeldung, Geräte, Passwort vergessen: logins.js).
 * - Gibt es (z. B. nach einem Update) noch kein Admin-Konto, wird das älteste Konto Admin.
 */
const store = require('./store');
const crypto = require('crypto');

const MIN_ADMINS = 2; // weniger dürfen es nicht werden (entziehen, löschen) – fehlt eine, wird dazu aufgefordert
const RECOVERY_MS = 15 * 60e3; // so lange gilt der Code zum Bestätigen der zweiten E-Mail-Adresse

module.exports = function accounts(app) {
  const { route, auth, send, str, config, mail, logins } = app;

  /** Sorgt dafür, dass es mindestens eine Admin gibt, sobald es Konten gibt */
  function ensureAdmin() {
    const list = Object.values(app.teachers());
    if (!list.length || list.some((t) => t.admin) || app.konten.locked.size) return false;
    list.sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0))[0].admin = true;
    app.saveTeachers();
    return true;
  }
  const adminOnly = (handler) => auth((req, res, ctx) => (ctx.teacher.admin ? handler(req, res, ctx) : send(res, 403, { error: 'Nur für Admins.' })));
  /** Gut lesbares Zufallspasswort (ohne leicht verwechselbare Zeichen) */
  function newPassword(n = 12) {
    const abc = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    return Array.from(crypto.randomBytes(n), (b) => abc[b % abc.length]).join('');
  }
  function setPassword(t, pw) {
    t.salt = crypto.randomBytes(16).toString('hex');
    t.hash = app.hashPassword(pw, t.salt);
  }
  /** Adresse, unter der diese Anfrage ankam (Kopfzeilen nur vom lokalen Proxy) */
  const requestOrigin = (req) => {
    const local = /^(127\.|::1$|::ffff:127\.)/.test(req.socket.remoteAddress || '');
    const proto = local && req.headers['x-forwarded-proto'] ? String(req.headers['x-forwarded-proto']).split(',')[0].trim() : (req.socket.encrypted ? 'https' : 'http');
    const host = (local && req.headers['x-forwarded-host'] ? String(req.headers['x-forwarded-host']).split(',')[0].trim() : req.headers.host) || 'localhost';
    return `${proto === 'https' ? 'https' : 'http'}://${host.replace(/[^\w.:[\]-]/g, '')}`;
  };
  const origin = (req) => (config.publicUrl ? String(config.publicUrl).replace(/\/+$/, '') : requestOrigin(req));
  // Einladung: Code steht im Teil hinter # → wird nicht an den Server übertragen und landet in keinem Protokoll
  const inviteUrl = (req, code = config.registrationCode) => `${origin(req)}/teacher#/register/${encodeURIComponent(code)}`;
  /** Inhalt des QR-Codes für Gast-Sitzungen (orgs.js). Der Zugang steht hinter #, also in keinem Server-Protokoll */
  const guestUrl = (req, token) => `${origin(req)}/bauen.html#/gast/${token}`;
  const newRegCode = () => app.orgs().newCode(); // verschieden vom allgemeinen Code und denen der Organisationen
  const settingsOut = (req) => ({ guestSessions: config.guestSessions === true, schoolName: config.schoolName, registrationCode: config.registrationCode, inviteUrl: inviteUrl(req), mail: mail.publicSettings(), storageQuotaMB: defaultQuotaMB(), filesOff: !!config.fileUploadsOff, answersFree: !!config.answersFree });
  function saveConfig() {
    const c = store.readJson(app.CONFIG_FILE, { ...config }); // beschädigt: Fehler statt Geheimnis und Port zu verlieren
    Object.assign(c, { schoolName: config.schoolName, registrationCode: config.registrationCode });
    if (Number.isFinite(config.storageQuotaMB)) c.storageQuotaMB = config.storageQuotaMB;
    if (config.guestSessions === true) c.guestSessions = true; else delete c.guestSessions;
    if (config.fileUploadsOff) c.fileUploadsOff = true; else delete c.fileUploadsOff;
    if (config.answersFree) c.answersFree = true; else delete c.answersFree;
    delete c.isolateNew; // ersetzt durch defaultOrg (siehe orgs.js)
    if (config.defaultOrg) c.defaultOrg = config.defaultOrg; else delete c.defaultOrg;
    if (config.isolatedCode) c.isolatedCode = config.isolatedCode; else delete c.isolatedCode; // früherer zweiter Code, gilt bis zum nächsten neuen Code
    store.writeJson(app.CONFIG_FILE, c, { pretty: true });
  }
  const loginUrl = (req) => origin(req) + '/teacher';

  // ---------------------------------------------------------------- Eigenes Konto
  // Löschen: Mit funktionierendem E-Mail-Versand gibt ein Code an die Anmelde-E-Mail das Löschen frei, sonst reicht die Bestätigung.
  const delPending = new Map(); // Lehrkraft-ID → { h, exp, tries, sent, email }
  const codeHash = (tid, code) => crypto.createHash('sha256').update('delete.' + tid + '.' + code).digest('hex');
  const lastAdmins = (t) => t.admin && adminCount() <= MIN_ADMINS;
  const LAST_ADMINS = 'Bitte zuerst die Administration an eine weitere ‹Lehrkraft:Konto› übertragen.';
  route('POST', '/api/me/delete-code', auth(async (req, res, { teacher }) => {
    if (lastAdmins(teacher)) return send(res, 400, { error: LAST_ADMINS });
    if (!mail.works()) return send(res, 200, { code: false });
    const old = delPending.get(teacher.id);
    if (old && Date.now() - old.sent < 30e3) return send(res, 429, { error: 'Bitte einen Moment warten, bevor du einen neuen Code anforderst.' });
    if (app.limited('delcode:' + teacher.id, 5, 3600e3)) return send(res, 429, { error: 'Zu viele Codes angefordert. Bitte später erneut.' });
    const code = String(crypto.randomInt(0, 1e6)).padStart(6, '0'), email = teacher.email;
    try {
      await mail.send({
        to: email,
        subject: `${code} – Code zum Löschen deines QuizE-Kontos`,
        title: 'Konto löschen',
        text: `Hallo ${app.nameParts(teacher).firstName},\n\ndu möchtest dein QuizE-Konto löschen. Gib dazu diesen Code in QuizE ein. Deine Präsentationen und Ergebnisse werden dabei unwiderruflich gelöscht.`,
        code,
        note: 'Der Code gilt 15 Minuten.',
        footer: 'Warst du das nicht? Dann gib den Code nicht weiter und ändere dein Passwort. Ohne den Code bleibt dein Konto bestehen.',
      });
    } catch (e) {
      console.error('[QuizE] Code zum Löschen nicht gesendet:', e.message);
      return send(res, 502, { error: 'Der Code konnte nicht per E-Mail gesendet werden. Bitte später erneut versuchen.' });
    }
    delPending.set(teacher.id, { h: codeHash(teacher.id, code), exp: Date.now() + RECOVERY_MS, tries: 0, sent: Date.now(), email });
    send(res, 200, { code: true, to: email });
  }), { limit: 1024 });
  route('DELETE', '/api/me', auth((req, res, { teacher, body }) => {
    if (body.confirm !== teacher.id) return send(res, 403, { error: 'Bitte bestätige, dass du dein Konto löschen möchtest.' });
    if (lastAdmins(teacher)) return send(res, 400, { error: LAST_ADMINS });
    const p = delPending.get(teacher.id);
    if (p || mail.works()) {
      if (!p) return send(res, 403, { error: 'Bitte fordere unter „Mein Konto“ einen Code per E-Mail an.' });
      if (p.exp < Date.now() || p.email !== teacher.email) { delPending.delete(teacher.id); return send(res, 410, { error: 'Der Code ist abgelaufen. Bitte fordere einen neuen an.' }); }
      if (!app.safeEqual(codeHash(teacher.id, String(body.code || '').replace(/\D/g, '')), p.h)) {
        if (++p.tries >= 5) { delPending.delete(teacher.id); return send(res, 410, { error: 'Zu viele falsche Codes. Bitte fordere einen neuen an.' }); }
        return send(res, 403, { error: `Der Code stimmt nicht (noch ${5 - p.tries} Versuche).` });
      }
    }
    delPending.delete(teacher.id);
    app.deleteTeacher(teacher.id);
    send(res, 200, { ok: true });
  }), { limit: 1024 });
  route('POST', '/api/password', auth((req, res, { teacher, body }) => {
    if (app.limited('pwchange:' + teacher.id, 10, 15 * 60e3)) return send(res, 429, { error: 'Zu viele Versuche. Bitte in 15 Minuten erneut.' });
    if (!app.safeEqual(app.hashPassword(String(body.current || ''), teacher.salt), teacher.hash)) return send(res, 401, { error: 'Das bisherige Passwort stimmt nicht.' });
    const next = String(body.password || '');
    const weak = app.weakPassword(next, teacher);
    if (weak) return send(res, 400, { error: weak });
    const cur = logins.currentDid(req);
    setPassword(teacher, next);
    logins.logoutOthers(teacher, cur); // dieses Gerät bleibt angemeldet (und gemerkt), alle anderen werden abgemeldet
    app.saveTeachers();
    logins.setSession(req, res, teacher, cur);
    send(res, 200, { ok: true });
  }));

  // Profil: Vor- und Nachname, E-Mail (E-Mail nur mit dem Passwort, sonst könnte ein offenes Gerät das Konto übernehmen)
  route('PUT', '/api/me', auth((req, res, { teacher, body }) => {
    if (app.limited('profile:' + teacher.id, 20, 15 * 60e3)) return send(res, 429, { error: 'Zu viele Versuche. Bitte in 15 Minuten erneut.' });
    if (body.firstName == null && body.lastName == null && body.email == null && body.nick != null) { // nur Spitzname und Avatar (Spieler-Test)
      app.syncTeachers();
      const t = app.teachers()[teacher.id], nick = str(body.nick, 20), avatar = body.avatar?.e != null ? app.avatarOf({ e: body.avatar.e, t: body.avatar.t }) : t?.play?.avatar;
      if (!t) return send(res, 401, { error: 'Bitte anmelden.' });
      if (nick || avatar) t.play = { ...(nick ? { nick } : {}), ...(avatar ? { avatar } : {}) }; else delete t.play;
      app.saveTeachers();
      return send(res, 200, { play: t.play || null });
    }
    const firstName = str(body.firstName, 40), lastName = str(body.lastName, 40);
    if (!firstName || !lastName) return send(res, 400, { error: 'Bitte Vor- und Nachnamen angeben.' });
    const email = body.email == null ? teacher.email : str(body.email, 120).toLowerCase();
    if (!mail.validEmail(email)) return send(res, 400, { error: 'Bitte eine gültige E-Mail-Adresse angeben.' });
    app.syncTeachers();
    const t = app.teachers()[teacher.id];
    if (!t) return send(res, 401, { error: 'Bitte anmelden.' });
    if (email !== t.email) {
      if (!body.current) return send(res, 400, { error: 'Zum Ändern der E-Mail-Adresse bitte dein Passwort eingeben.' });
      if (!app.safeEqual(app.hashPassword(String(body.current), t.salt), t.hash)) return send(res, 401, { error: 'Das Passwort stimmt nicht.' });
      app.needAllOrgs();
      if (emailTaken(email, t.id)) return send(res, 409, { error: 'Diese E-Mail ist schon registriert.' });
      if (email === t.recoveryEmail) return send(res, 400, { error: 'Das ist deine zweite E-Mail-Adresse – bitte dort erst eine andere eintragen.' });
    }
    Object.assign(t, { firstName, lastName, name: `${firstName} ${lastName}`, email });
    // Spitzname und Emoji-Figur für 2D-Sitzungen (freiwillig; fehlt ein Feld in der Anfrage, bleibt es unverändert)
    const nick = body.nick == null ? t.play?.nick : str(body.nick, 20), avatar = body.avatar && body.avatar.e != null ? app.avatarOf({ e: body.avatar.e, t: body.avatar.t }) : t.play?.avatar;
    if (nick || avatar) t.play = { ...(nick ? { nick } : {}), ...(avatar ? { avatar } : {}) }; else delete t.play;
    app.saveTeachers();
    send(res, 200, { name: t.name, firstName, lastName, email, play: t.play || null });
  }));

  // ---------------------------------------------------------------- Zweite E-Mail-Adresse (für den Notfall)
  // Mit Passwort (sonst könnte ein offenes Gerät eine fremde Adresse eintragen und darüber das Passwort zurücksetzen).
  // Ist der E-Mail-Versand aktiv, kommt ein Code an die neue Adresse – erst damit gilt sie (so ist sicher, dass sie ankommt).
  const recPending = new Map(); // Lehrkraft-ID → { email, h, exp, tries }
  const sha = (s) => crypto.createHash('sha256').update(s).digest('hex');
  route('POST', '/api/me/recovery', auth(async (req, res, { teacher, body }) => {
    if (app.limited('recovery:' + teacher.id, 10, 15 * 60e3)) return send(res, 429, { error: 'Zu viele Versuche. Bitte in 15 Minuten erneut.' });
    app.syncTeachers();
    const t = app.teachers()[teacher.id];
    if (!t) return send(res, 401, { error: 'Bitte anmelden.' });
    if (!app.safeEqual(app.hashPassword(String(body.current || ''), t.salt), t.hash)) return send(res, 401, { error: 'Das Passwort stimmt nicht.' });
    const email = str(body.email, 120).toLowerCase();
    if (!mail.validEmail(email)) return send(res, 400, { error: 'Bitte eine gültige E-Mail-Adresse angeben.' });
    if (email === t.email) return send(res, 400, { error: 'Bitte eine andere Adresse als deine Anmelde-E-Mail angeben – sonst hilft sie im Notfall nicht.' });
    app.needAllOrgs();
    if (emailTaken(email, t.id)) return send(res, 409, { error: 'Diese E-Mail gehört schon zu einem anderen Konto.' });
    if (!mail.works()) { // ohne (funktionierenden) Versand: direkt speichern, später bestätigen
      Object.assign(t, { recoveryEmail: email, recoveryOk: false });
      app.saveTeachers();
      return send(res, 200, { recoveryEmail: email, recoveryOk: false });
    }
    const code = String(crypto.randomInt(0, 1e6)).padStart(6, '0');
    try {
      await mail.send({
        to: email,
        subject: `${code} – Code für deine zweite E-Mail-Adresse bei QuizE`,
        title: 'Zweite E-Mail-Adresse bestätigen',
        text: `Hallo ${app.nameParts(t).firstName},\n\ndu möchtest diese Adresse als zweite E-Mail-Adresse für dein QuizE-Konto eintragen. Gib dazu diesen Code in QuizE ein.`,
        code,
        note: 'Der Code gilt 15 Minuten. Über diese Adresse kannst du später dein Passwort zurücksetzen, falls deine Anmelde-E-Mail nicht mehr erreichbar ist.',
        footer: 'Warst du das nicht? Dann ignoriere diese E-Mail.',
      });
    } catch (e) { return send(res, 502, { error: 'An diese Adresse konnte keine E-Mail gesendet werden. Bitte prüfen und erneut versuchen.' }); }
    recPending.set(t.id, { email, h: sha(t.id + code), exp: Date.now() + RECOVERY_MS, tries: 0 });
    send(res, 200, { code: true, to: email });
  }), { limit: 4096 });
  route('POST', '/api/me/recovery/confirm', auth((req, res, { teacher, body }) => {
    const p = recPending.get(teacher.id);
    if (!p || p.exp < Date.now()) { recPending.delete(teacher.id); return send(res, 410, { error: 'Der Code ist abgelaufen. Bitte die Adresse noch einmal eintragen.' }); }
    if (!app.safeEqual(sha(teacher.id + String(body.code || '').replace(/\D/g, '')), p.h)) {
      if (++p.tries >= 5) { recPending.delete(teacher.id); return send(res, 410, { error: 'Zu viele falsche Codes. Bitte die Adresse noch einmal eintragen.' }); }
      return send(res, 401, { error: `Der Code stimmt nicht (noch ${5 - p.tries} Versuche).` });
    }
    recPending.delete(teacher.id);
    app.syncTeachers();
    const t = app.teachers()[teacher.id];
    if (!t) return send(res, 401, { error: 'Bitte anmelden.' });
    app.needAllOrgs();
    if (emailTaken(p.email, t.id)) return send(res, 409, { error: 'Diese E-Mail gehört inzwischen zu einem anderen Konto.' });
    Object.assign(t, { recoveryEmail: p.email, recoveryOk: true });
    app.saveTeachers();
    send(res, 200, { recoveryEmail: t.recoveryEmail, recoveryOk: true });
  }), { limit: 1024 });
  // Entfernen: nur ohne Admin-Rechte (für Admins ist sie Pflicht)
  route('DELETE', '/api/me/recovery', auth((req, res, { teacher }) => {
    app.syncTeachers();
    const t = app.teachers()[teacher.id];
    if (!t) return send(res, 401, { error: 'Bitte anmelden.' });
    if (t.admin) return send(res, 400, { error: 'Für Admins ist die zweite E-Mail-Adresse Pflicht – sie lässt sich nur ändern.' });
    delete t.recoveryEmail; delete t.recoveryOk;
    app.saveTeachers();
    send(res, 200, { recoveryEmail: null, recoveryOk: false });
  }));

  // ---------------------------------------------------------------- Verwaltung (nur Admin)
  route('GET', '/api/admin/teachers', adminOnly((req, res, { teacher }) => {
    app.syncTeachers();
    const list = Object.values(app.teachers()).sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0)).map((t) => adminRow(t, teacher));
    send(res, 200, { teachers: list, mail: mail.configured(), storage: storageInfo(list) });
  }));
  route('DELETE', '/api/admin/teachers/:id', adminOnly((req, res, { teacher, params }) => {
    app.syncTeachers();
    const t = app.teachers()[params.id];
    if (!t) return send(res, 404, { error: 'Konto nicht gefunden.' });
    if (t.id === teacher.id) return send(res, 400, { error: 'Das eigene Konto kann hier nicht gelöscht werden.' });
    if (t.admin && adminCount() - 1 < MIN_ADMINS) return send(res, 400, { error: `Es müssen mindestens ${MIN_ADMINS} Admins bleiben. Bitte zuerst eine weitere ‹Lehrkraft:Konto› zur Admin ernennen.` });
    app.konten.note(teacher.name, `Konto ${t.id} gelöscht`); // ohne Namen: gelöscht heißt gelöscht
    app.deleteTeacher(t.id);
    send(res, 200, { ok: true });
  }));
  const adminCount = () => Object.values(app.teachers()).filter((x) => x.admin).length;
  /** E-Mail schon vergeben (als Anmelde- oder zweite Adresse eines anderen Kontos)? */
  const emailTaken = (email, tid) => Object.values(app.teachers()).some((x) => x.id !== tid && (x.email === email || x.recoveryEmail === email));
  const adminRow = (t, me) => ({
    id: t.id, name: t.name, email: t.email, admin: !!t.admin, me: t.id === me.id, recovery: !!t.recoveryEmail, recoveryOk: !!t.recoveryOk, app2fa: !!t.totp, passkeys: (t.passkeys || []).length,
    createdAt: t.createdAt || null, lastLoginAt: t.lastLoginAt || null, surveys: app.usageOf(t.id).surveys,
    used: app.usageOf(t.id).bytes, quota: app.quotaOf(t), quotaMB: Number.isFinite(t.quotaMB) ? t.quotaMB : null, filesOff: !!t.fileUploadsOff,
    orgs: app.orgs().of(t.id, true),
  });
  /** Speicher: Vorgabe der Schule und Summe */
  const defaultQuotaMB = () => (Number.isFinite(config.storageQuotaMB) ? config.storageQuotaMB : app.QUOTA_DEFAULT_MB);
  const storageInfo = (rows) => ({ defaultMB: defaultQuotaMB(), used: rows.reduce((n, r) => n + r.used, 0), filesOff: !!config.fileUploadsOff });
  /** Kontingent in MB prüfen: 0 = unbegrenzt, sonst 10 MB … 1 TB */
  const quotaMB = (v) => { const n = Math.round(Number(v)); return Number.isFinite(n) && (n === 0 || (n >= 10 && n <= 1048576)) ? n : null; };
  // Admin ernennen / Admin-Rechte entziehen (auch sich selbst, wenn es noch andere gibt) und E-Mail-Adresse ändern
  // (z. B. wenn jemand sein Postfach nicht mehr erreicht – danach „Neues Passwort senden“ an die neue Adresse)
  route('PUT', '/api/admin/teachers/:id', adminOnly(async (req, res, { teacher, params, body }) => {
    if (app.limited('admedit:' + teacher.id, 60, 15 * 60e3)) return send(res, 429, { error: 'Zu viele Änderungen. Bitte kurz warten.' });
    app.syncTeachers();
    const all = app.teachers();
    const t = all[params.id];
    if (!t) return send(res, 404, { error: 'Konto nicht gefunden.' });
    let oldEmail = null;
    const wasAdmin = !!t.admin;
    if (body.email != null) {
      if (t.id === teacher.id) return send(res, 400, { error: 'Die eigene E-Mail-Adresse bitte unter „Mein Konto“ ändern (mit Passwort).' });
      const email = str(body.email, 120).toLowerCase();
      if (!mail.validEmail(email)) return send(res, 400, { error: 'Bitte eine gültige E-Mail-Adresse angeben.' });
      if (email !== t.email) app.needAllOrgs();
      if (emailTaken(email, t.id)) return send(res, 409, { error: 'Diese E-Mail ist schon registriert.' });
      if (email === t.recoveryEmail) return send(res, 400, { error: 'Das ist die zweite E-Mail-Adresse dieses Kontos – bitte eine andere angeben.' });
      if (email !== t.email) { oldEmail = t.email; t.email = email; delete t.reset; } // offener „Passwort vergessen“-Link an die alte Adresse gilt nicht mehr
    }
    if (body.filesOff != null) { if (body.filesOff) t.fileUploadsOff = true; else delete t.fileUploadsOff; } // Datei-Upload für dieses Konto sperren
    if (body.quotaMB !== undefined) { // null = wie die Schule, 0 = unbegrenzt
      if (body.quotaMB === null) delete t.quotaMB;
      else { const q = quotaMB(body.quotaMB); if (q == null) return send(res, 400, { error: 'Bitte ein gültiges Kontingent angeben (mindestens 10 MB).' }); t.quotaMB = q; }
    }
    if (body.admin != null) {
      if (body.admin) t.admin = true;
      else if (t.admin) {
        if (adminCount() - 1 < MIN_ADMINS) return send(res, 400, { error: `Es müssen mindestens ${MIN_ADMINS} Admins bleiben. Bitte zuerst eine weitere ‹Lehrkraft:Konto› zur Admin ernennen.` });
        delete t.admin;
      }
    }
    const did = [oldEmail && 'E-Mail-Adresse geändert', !!t.admin !== wasAdmin && (t.admin ? 'zur Admin ernannt' : 'Admin-Rechte entzogen')].filter(Boolean);
    if (did.length) app.konten.note(teacher.name, `${t.name}: ${did.join(', ')}`, { tid: t.id });
    app.saveTeachers();
    if (oldEmail && mail.configured()) { // Hinweis an die alte Adresse (falls sie doch noch erreichbar ist)
      mail.send({
        to: oldEmail,
        subject: `QuizE: E-Mail-Adresse deines Kontos geändert – ${config.schoolName}`,
        title: 'E-Mail-Adresse geändert',
        text: `Hallo ${app.nameParts(t).firstName},\n\n${teacher.name} (Admin) hat die E-Mail-Adresse deines QuizE-Kontos von ${oldEmail} auf ${t.email} geändert. Melde dich ab jetzt mit der neuen Adresse an.`,
        footer: app.words(t, 'Warst du das nicht? Dann melde dich bitte bei der Admin ‹deiner Schule›.'),
      }).catch((e) => console.warn('[QuizE] Hinweis zur E-Mail-Änderung nicht gesendet:', e.message));
    }
    send(res, 200, adminRow(t, teacher));
  }), { limit: 4096 });
  /** Neues Passwort per E-Mail schicken und erst danach setzen (sonst wäre das Konto ohne bekanntes Passwort); by = wer es auslöst */
  async function mailNewPassword(req, t, by) {
    const err = (status, message) => Object.assign(new Error(message), { status });
    if (!mail.configured()) throw err(400, 'Zuerst den E-Mail-Versand einrichten.');
    if (app.limited('pwreset:' + by.id, 30, 3600e3)) throw err(429, 'Zu viele Versuche. Bitte später erneut.');
    const pw = newPassword();
    await mail.send({
      to: t.email,
      subject: `Neues Passwort für QuizE – ${config.schoolName}`,
      title: 'Dein neues Passwort',
      text: `Hallo ${app.nameParts(t).firstName},\n\nfür dein QuizE-Konto wurde ein neues Passwort gesetzt.`,
      credentials: { email: t.email, password: pw },
      action: { label: 'Bei QuizE anmelden', url: loginUrl(req) },
      note: 'Bitte ändere es nach der Anmeldung unter „Mein Konto → Passwort ändern“. Verbindungen zu KI-Apps musst du neu herstellen.',
      footer: `Diese E-Mail wurde von ${by.name} (${by.admin ? 'Admin' : 'Leitung'}) über QuizE ausgelöst.`,
    });
    app.syncTeachers();
    const cur = app.teachers()[t.id];
    if (!cur) throw err(404, 'Konto inzwischen gelöscht.');
    setPassword(cur, pw);
    logins.logoutOthers(cur, null); // alle Geräte abmelden
    delete cur.reset;
    app.konten.note(by.name, `${cur.name}: neues Passwort geschickt`, { tid: cur.id });
    app.saveTeachers();
  }
  route('POST', '/api/admin/teachers/:id/reset', adminOnly(async (req, res, { teacher, params }) => {
    app.syncTeachers();
    const t = app.teachers()[params.id];
    if (!t) return send(res, 404, { error: 'Konto nicht gefunden.' });
    try { await mailNewPassword(req, t, teacher); } catch (e) { return send(res, e.status || 502, { error: e.message }); }
    send(res, 200, { ok: true });
  }), { limit: 4096 });

  // Authenticator-App zurücksetzen (Handy und Notfall-Codes verloren) → Anmeldung wieder mit E-Mail-Code
  route('POST', '/api/admin/teachers/:id/2fa-off', adminOnly((req, res, { teacher, params }) => {
    app.syncTeachers();
    const t = app.teachers()[params.id];
    if (!t) return send(res, 404, { error: 'Konto nicht gefunden.' });
    if (t.id === teacher.id) return send(res, 400, { error: 'Deine eigene Authenticator-App schaltest du unter „Mein Konto“ ab.' });
    if (t.totp) { delete t.totp; app.konten.note(teacher.name, `${t.name}: Authenticator-App zurückgesetzt`, { tid: t.id }); logins.logoutOthers(t, null); app.saveTeachers(); }
    send(res, 200, adminRow(t, teacher));
  }));

  // Alle Passkeys eines Kontos entfernen (Gerät verloren oder fremder Passkey) – danach geht es nur noch mit dem Passwort
  route('POST', '/api/admin/teachers/:id/passkeys-off', adminOnly((req, res, { teacher, params }) => {
    app.syncTeachers();
    const t = app.teachers()[params.id];
    if (!t) return send(res, 404, { error: 'Konto nicht gefunden.' });
    if (t.id === teacher.id) return send(res, 400, { error: 'Deine eigenen Passkeys entfernst du unter „Mein Konto“.' });
    if (t.passkeys) { delete t.passkeys; app.konten.note(teacher.name, `${t.name}: Passkeys entfernt`, { tid: t.id }); logins.logoutOthers(t, null); app.saveTeachers(); }
    send(res, 200, adminRow(t, teacher));
  }));

  // Gast-Sitzungen an/aus für die ganze Plattform. Schlüssel und erlaubte Adressen gehören zur Organisation (orgs.js).
  let changingGuests = false;
  route('PUT', '/api/admin/guest-sessions', adminOnly(async (req, res, { teacher, body }) => {
    if (changingGuests) return send(res, 409, { error: 'Die Einstellung wird gerade geändert.' });
    if (typeof body.enabled !== 'boolean') return send(res, 400, { error: 'Bitte An oder Aus wählen.' });
    const was = config.guestSessions === true;
    if (body.enabled === was) return send(res, 200, { guestSessions: was });
    changingGuests = true;
    try {
      if (body.enabled) {
        if (body.confirmPublicAccess !== true) return send(res, 400, { error: 'Bitte die Warnung zum öffentlichen Zugriff bestätigen.' });
        if (!mail.works()) return send(res, 409, { error: 'Bitte zuerst unter E-Mail den Versand einrichten und erfolgreich testen.' });
        if (app.limited('guest-toggle:' + teacher.id, 5, 3600e3)) return send(res, 429, { error: 'Zu viele Aktivierungen. Bitte später erneut versuchen.' });
        const admins = Object.values(app.teachers()).filter(t => t.admin);
        const sent = await Promise.allSettled(admins.map(t => mail.send({
          to: t.email, subject: 'QuizE: Gast-Sitzungen aktiviert – ' + config.schoolName,
          title: 'Gast-Sitzungen aktiviert',
          text: teacher.name + ' hat die Gast-Sitzungen für ' + config.schoolName + ' aktiviert. Wer den Schlüssel einer Organisation kennt oder ihren QR-Code hat und den Server erreicht, kann ohne Konto eigene Inhalte präsentieren und Personen einladen. Schlüssel und erlaubte Adressen legen Admins und Leitungen in ihrer Organisation fest. Ohne Schlüssel startet niemand. Die QR-Codes nicht ins Netz stellen, nicht öffentlich aufhängen und nicht an Unbefugte weitergeben.',
          footer: 'Unerwartete Änderung? Unter Verwaltung → Plattform → Gast-Sitzungen sofort ausschalten. Bei einem Versandfehler an andere Admins bleibt die Freigabe gesperrt.'
        })));
        if (!sent.length || sent.some(r => r.status === 'rejected')) return send(res, 502, { error: 'Nicht alle Admins konnten per E-Mail benachrichtigt werden. Gast-Sitzungen bleiben aus.' });
        app.syncTeachers();
        if (!app.teachers()[teacher.id]?.admin) return send(res, 403, { error: 'Die Admin-Berechtigung fehlt.' });
      }
      config.guestSessions = body.enabled;
      try { saveConfig(); } catch (e) { config.guestSessions = was; throw e; }
      app.konten.note(teacher.name, `Gast-Sitzungen ${body.enabled ? 'eingeschaltet' : 'ausgeschaltet'}`);
      app.saveTeachers();
      app.guestChanged();
      send(res, 200, { guestSessions: config.guestSessions });
    } finally { changingGuests = false; }
  }), { limit: 2048 });
  route('GET', '/api/admin/settings', adminOnly((req, res) => {
    send(res, 200, settingsOut(req));
  }));
  route('PUT', '/api/admin/settings', adminOnly((req, res, { body }) => {
    if (body.filesOff != null) { config.fileUploadsOff = !!body.filesOff; saveConfig(); } // Datei-Upload für die ganze Schule
    if (body.answersFree != null) { config.answersFree = !!body.answersFree; saveConfig(); app.answersMoved(); } // frühere Anordnung der Antworten
    if (body.storageQuotaMB != null) {
      const q = quotaMB(body.storageQuotaMB);
      if (q == null) return send(res, 400, { error: 'Bitte ein gültiges Kontingent angeben (mindestens 10 MB).' });
      config.storageQuotaMB = q;
      saveConfig();
    }
    if (body.schoolName != null) {
      const name = str(body.schoolName, 80);
      if (!name) return send(res, 400, { error: 'Bitte einen Namen angeben.' });
      config.schoolName = name;
      saveConfig();
    }
    if (body.mail === null) mail.remove();
    else if (body.mail && typeof body.mail === 'object') {
      try { mail.update(body.mail); } catch (e) { return send(res, e.status || 400, { error: e.message }); }
    }
    send(res, 200, settingsOut(req));
  }));
  // Neuer allgemeiner Code; der frühere eigene Code für isolierte Konten gilt dann auch nicht mehr
  route('POST', '/api/admin/code', adminOnly((req, res) => {
    config.registrationCode = newRegCode();
    delete config.isolatedCode;
    saveConfig();
    send(res, 200, { registrationCode: config.registrationCode, inviteUrl: inviteUrl(req) });
  }));
  route('POST', '/api/admin/mail-test', adminOnly(async (req, res, { teacher, body }) => {
    if (app.limited('mailtest:' + teacher.id, 20, 3600e3)) return send(res, 429, { error: 'Zu viele Test-E-Mails. Bitte später erneut.' });
    const to = str(body.to, 120) || teacher.email;
    try {
      await mail.send({
        to, subject: `QuizE: Test-E-Mail (${config.schoolName})`,
        title: 'Test-E-Mail',
        text: `Hallo ${app.nameParts(teacher).firstName},\n\nder E-Mail-Versand von QuizE funktioniert.`,
        action: { label: 'QuizE öffnen', url: loginUrl(req) },
      });
    } catch (e) { return send(res, e.status || 502, { error: e.message }); }
    send(res, 200, { ok: true, to });
  }));

  return { ensureAdmin, requestOrigin, newPassword, setPassword, loginUrl, inviteUrl, guestUrl, saveConfig, mailNewPassword, MIN_ADMINS };
};
