'use strict';
/*
 * Anmeldung der Lehrkräfte
 *
 * - Sitzung: Cookie „ms_auth“ (12 Stunden, endet mit dem Browser). Signiert und an den Passwort-Hash
 *   gebunden → nach einer Passwortänderung sofort ungültig.
 * - Gemerkte Geräte („Dieses Gerät merken“): Cookie „ms_dev“ = Geräte-ID + Geheimnis, 365 Tage gültig.
 *   Auf dem Server liegt nur der Hash. Läuft die Sitzung ab, meldet das Gerät automatisch wieder an und
 *   bekommt dabei ein NEUES Geheimnis (Rotation). Taucht später ein altes Geheimnis wieder auf, wurde das
 *   Cookie kopiert → das Gerät wird sofort gesperrt. Abmelden beendet nur die Sitzung; das Gerät bleibt
 *   vertrauenswürdig (kein E-Mail-Code nötig), meldet sich aber nicht mehr von selbst an.
 * - Bekannter Browser: Cookie „ms_seen“ (180 Tage, signiert) nach jeder Anmeldung. Er meldet nicht an und erspart keinen Code.
 *   Er gibt dem Browser nur ein eigenes Kontingent an Fehlversuchen: Rät jemand anderes am Passwort, auch aus demselben
 *   Schulnetz, sperrt das die Lehrkraft an ihrem Gerät nicht aus.
 * - E-Mail-Code (2. Faktor): Ist der E-Mail-Versand eingerichtet und hat schon einmal funktioniert,
 *   verlangt die Anmeldung auf einem nicht gemerkten Gerät zusätzlich einen 6-stelligen Code per E-Mail.
 * - Authenticator-App (2. Faktor, wählbar unter „Mein Konto“): statt des E-Mail-Codes ein 6-stelliger Code
 *   aus einer App (TOTP, RFC 6238: 30 Sekunden, SHA-1). Gilt auch ohne E-Mail-Versand. Das Geheimnis liegt
 *   verschlüsselt im Konto; jeder Code gilt nur einmal. Dazu 8 Notfall-Codes (nur als Hash gespeichert).
 * - Passkeys (statt Passwort und Code): siehe passkeys.js. Sie überstehen ein neues Passwort; die Antwort nennt ihre Zahl.
 * - Neues Gerät: Hinweis per E-Mail (Gerät und Zeit), außer der E-Mail-Code kam gerade selbst per E-Mail.
 * - Frisch mit Passwort angemeldet: 10 Minuten lang lässt sich ohne erneute Passwort-Eingabe ein Passkey einrichten
 *   (passkeys.js; das Angebot erscheint gleich nach dem Anmelden).
 * - Netz der Organisation (orgs.js): Erlaubt eine Organisation die Anmeldung nur aus ihren Netzen, gilt jede Sitzung
 *   und jedes gemerkte Gerät außerhalb nicht. Admins sind ausgenommen.
 * - Passwort vergessen: Link per E-Mail (30 Minuten, einmalig). Danach sind alle Geräte abgemeldet.
 *   Mit Authenticator-App fragt QuizE danach noch nach dem App-Code.
 */
const crypto = require('crypto');
const { group } = require('./keyguard');

const SESSION_MS = 12 * 3600e3;
const DEVICE_MS = 365 * 864e5;
const SEEN_MS = 180 * 864e5;
const TRY_MS = 15 * 60e3; // Fehlversuche beim Passwort: je bekanntem Browser 10, sonst je E-Mail und Netz 10, je E-Mail aus allen Netzen 30
const GRACE_MS = 60e3; // gleichzeitige Anfragen mit dem gerade ersetzten Geheimnis sind kein Diebstahl
const CODE_MS = 10 * 60e3;
const RESET_MS = 30 * 60e3;
const MAX_DEVICES = 20;
const FRESH_MS = 10 * 60e3;

const sha = (s) => crypto.createHash('sha256').update(String(s)).digest('hex');
const rnd = (n = 32) => crypto.randomBytes(n).toString('base64url');

/** „Chrome · Windows“ aus dem User-Agent */
function uaLabel(ua) {
  ua = String(ua || '');
  const b = /Edg\//.test(ua) ? 'Edge' : /OPR\/|Opera/.test(ua) ? 'Opera' : /Firefox\/|FxiOS/.test(ua) ? 'Firefox'
    : /SamsungBrowser/.test(ua) ? 'Samsung Internet' : /Chrome\/|CriOS/.test(ua) ? 'Chrome' : /Safari\//.test(ua) ? 'Safari' : 'Browser';
  const o = /iPad/.test(ua) ? 'iPad' : /iPhone/.test(ua) ? 'iPhone' : /Android/.test(ua) ? (/Mobile/.test(ua) ? 'Android-Handy' : 'Android-Tablet')
    : /Windows/.test(ua) ? 'Windows' : /CrOS/.test(ua) ? 'Chromebook' : /Mac OS X|Macintosh/.test(ua) ? 'Mac' : /Linux/.test(ua) ? 'Linux' : '';
  return o ? `${b} · ${o}` : b;
}
/** t***@schule.de */
const maskMail = (e) => String(e).replace(/^(.)[^@]*(@.*)$/, (m, a, d) => `${a}***${d}`);

// ---------------------------------------------------------------- TOTP (Authenticator-App)
const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
function b32(buf) {
  let bits = 0, val = 0, out = '';
  for (const b of buf) {
    val = ((val << 8) | b) & 0xffff; bits += 8;
    while (bits >= 5) { out += B32[(val >>> (bits - 5)) & 31]; bits -= 5; }
  }
  return bits ? out + B32[(val << (5 - bits)) & 31] : out;
}
const TOTP_STEP = 30e3;
/** 6-stelliger Code für einen Zeitschritt (RFC 4226/6238) */
function hotp(key, step) {
  const msg = Buffer.alloc(8);
  msg.writeBigUInt64BE(BigInt(step));
  const mac = crypto.createHmac('sha1', key).update(msg).digest();
  const o = mac[mac.length - 1] & 15;
  return String((mac.readUInt32BE(o) & 0x7fffffff) % 1e6).padStart(6, '0');
}
const BACKUP_COUNT = 8;
/** Notfall-Code: 10 Zeichen ohne Verwechsler, angezeigt als „abcde-fghij“ */
const newBackup = () => { const s = b32(crypto.randomBytes(7)).toLowerCase().slice(0, 10); return `${s.slice(0, 5)}-${s.slice(5)}`; };
const normBackup = (s) => String(s || '').toLowerCase().replace(/[^a-z2-7]/g, '');

module.exports = function logins(app) {
  const { route, auth, send, str, config, mail, sign, safeEqual, hashPassword, limited, clientIp, parseCookies, isHttps } = app;
  const fresh = new Map(); // Sitzungs-Cookie (Konto.Ablauf) → bis wann ohne Passwort ein Passkey eingerichtet werden darf
  const teachers = () => app.teachers();

  /** Passwort prüfen – ohne Konto wird trotzdem gerechnet, damit die Antwortzeit nicht verrät, ob es die E-Mail gibt */
  const DUMMY_SALT = crypto.randomBytes(16).toString('hex');
  function checkPassword(t, pw) {
    const h = hashPassword(String(pw || ''), t ? t.salt : DUMMY_SALT);
    return !!t && safeEqual(h, t.hash);
  }

  // ---------------------------------------------------------------- Cookies
  function addCookie(res, c) {
    const prev = res.getHeader('Set-Cookie');
    res.setHeader('Set-Cookie', [...(Array.isArray(prev) ? prev : prev ? [prev] : []).filter((x) => !x.startsWith(c.split('=')[0] + '=')), c]);
  }
  const attrs = (req) => '; Path=/; HttpOnly; SameSite=Lax' + (isHttps(req) ? '; Secure' : '');
  const authSig = (t, exp, did) => sign(`auth.${t.id}.${exp}.${did}.${t.hash.slice(0, 16)}.${t.sv || 0}`);
  /** Sitzungs-Cookie setzen; did = gemerktes Gerät (oder '0') */
  function setSession(req, res, t, did = '0') {
    const exp = Date.now() + SESSION_MS;
    req.authIssued = exp - SESSION_MS;
    addCookie(res, `ms_auth=${t.id}.${exp}.${did}.${authSig(t, exp, did)}${attrs(req)}`);
    setSeen(req, res, t);
    return exp;
  }
  function setDeviceCookie(req, res, did, secret, exp) {
    addCookie(res, `ms_dev=${did}.${secret}${attrs(req)}; Max-Age=${Math.max(0, Math.floor((exp - Date.now()) / 1000))}`);
  }
  const clearSession = (req, res) => addCookie(res, `ms_auth=${attrs(req)}; Max-Age=0`);
  const clearDevice = (req, res) => addCookie(res, `ms_dev=${attrs(req)}; Max-Age=0`);

  /** Bekannter Browser (siehe oben): Zufallswert und Signatur, an das Konto gebunden */
  const seenSig = (t, n, exp) => sign(`seen.${t.id}.${n}.${exp}`);
  function setSeen(req, res, t) {
    const n = seenBy(req, t) || rnd(9), exp = Date.now() + SEEN_MS;
    addCookie(res, `ms_seen=${n}.${exp}.${seenSig(t, n, exp)}${attrs(req)}; Max-Age=${SEEN_MS / 1000}`);
  }
  /** Zufallswert des Browsers, wenn sich dieses Konto hier schon angemeldet hat */
  function seenBy(req, t) {
    const [n, exp, sig] = (parseCookies(req).ms_seen || '').split('.');
    return t && n && sig && Number(exp) > Date.now() && safeEqual(sig, seenSig(t, n, exp)) ? n : null;
  }
  /**
   * Bremse gegen Durchprobieren des Passworts. Gezählt werden nur Fehlversuche (fail), Anmeldungen einer ganzen Schule
   * hinter einer Adresse also nicht. stop: Kontingent verbraucht, das Passwort wird nicht mehr geprüft.
   */
  function guard(req, email, t) {
    const ip = group(clientIp(req)), seen = seenBy(req, t);
    const keys = seen ? [['login:seen:' + seen, 10]] : [[`login:${ip}:${email}`, 10], ['login:' + email, 30], ['loginip:' + ip, 200]];
    return {
      stop: limited('loginall:' + ip, 1500, TRY_MS) || keys.some(([k, n]) => app.reached(k, n, TRY_MS)), // loginall: Notbremse, das Prüfen kostet Rechenzeit
      fail: () => { for (const [k, n] of keys) limited(k, n, TRY_MS); },
    };
  }

  /** gültige Sitzung → { t, did } */
  function readSession(req) {
    const c = parseCookies(req).ms_auth;
    if (!c) return null;
    const [tid, exp, did, sig] = c.split('.');
    if (!tid || !exp || !did || !sig) return null;
    const t = teachers()[tid];
    if (!t || Number(exp) < Date.now() || !safeEqual(sig, authSig(t, exp, did))) return null;
    if (did !== '0') {
      const d = t.devices && t.devices[did];
      if (!d || d.out || d.exp < Date.now()) return null; // Gerät gesperrt / abgemeldet → Sitzung sofort weg
    }
    return { t, did, exp };
  }
  /** Cookie „ms_dev“ prüfen → { t, did, d, fresh } (fresh = aktuelles Geheimnis, nicht das gerade ersetzte) */
  function readDevice(req, res) {
    const raw = parseCookies(req).ms_dev;
    if (!raw) return null;
    const [did, secret] = raw.split('.');
    if (!did || !secret) return null;
    const t = Object.values(teachers()).find((x) => x.devices && x.devices[did]);
    const d = t && t.devices[did];
    if (!d) return null;
    if (d.exp < Date.now()) { delete t.devices[did]; app.saveTeachers(); return null; }
    const h = sha(secret);
    if (safeEqual(h, d.h)) return { t, did, d, fresh: true };
    if (d.ph && safeEqual(h, d.ph)) {
      if (Date.now() - d.rt < GRACE_MS) return { t, did, d, fresh: false };
      // altes Geheimnis nach der Rotation noch einmal benutzt → Cookie wurde kopiert: Gerät sperren
      console.warn(`[QuizE] Gemerktes Gerät gesperrt (altes Geheimnis wiederverwendet): Konto ${t.email}, ${d.label}`);
      delete t.devices[did];
      app.saveTeachers();
      if (res) clearDevice(req, res);
    }
    return null;
  }
  /** neues Geheimnis für ein Gerät (Rotation) und Cookie setzen */
  function rotate(req, res, t, did) {
    const d = t.devices[did];
    const secret = rnd();
    d.ph = d.h; d.h = sha(secret); d.rt = Date.now(); d.u = Date.now();
    app.saveTeachers();
    setDeviceCookie(req, res, did, secret, d.exp);
  }
  function addDevice(req, res, t) {
    t.devices = t.devices || {};
    const now = Date.now();
    for (const [k, d] of Object.entries(t.devices)) if (d.exp < now) delete t.devices[k];
    const list = Object.entries(t.devices).sort((a, b) => (a[1].u || 0) - (b[1].u || 0));
    while (list.length >= MAX_DEVICES) delete t.devices[list.shift()[0]];
    const did = rnd(9);
    const secret = rnd();
    t.devices[did] = { h: sha(secret), ph: '', rt: now, c: now, u: now, exp: now + DEVICE_MS, label: uaLabel(req.headers['user-agent']) };
    app.saveTeachers();
    setDeviceCookie(req, res, did, secret, t.devices[did].exp);
    return did;
  }

  /**
   * Wer fragt? Sitzung prüfen; ohne gültige Sitzung meldet ein gemerktes Gerät automatisch wieder an
   * (mit Rotation). Ohne res (z. B. nur lesen) keine automatische Anmeldung.
   */
  function authenticate(req, res) {
    app.syncTeachers();
    const s = readSession(req);
    if (s) { req.authIssued = s.exp - SESSION_MS; return app.netBlock(s.t, req) ? null : s.t; } // außerhalb des Netzes der Organisation gilt die Sitzung nicht
    if (!res || !parseCookies(req).ms_dev) return null;
    const dv = readDevice(req, res);
    if (!dv || dv.d.out || app.netBlock(dv.t, req)) return null;
    if (dv.fresh) rotate(req, res, dv.t, dv.did);
    setSession(req, res, dv.t, dv.did);
    return dv.t;
  }
  const currentDid = (req) => { const s = readSession(req); return s ? s.did : '0'; };

  /** Nach erfolgreicher Anmeldung: merken (neues Gerät bzw. vorhandenes wieder aktivieren) oder nur Sitzung */
  /** Darf diese Person sich hier anmelden? Sonst Antwort 403 senden → true */
  function netDenied(req, res, t) {
    const why = app.netBlock(t, req);
    if (why) send(res, 403, { error: why, code: app.appOnly(t, req) ? 'APP_ONLY' : 'NETWORK_DENIED' });
    return !!why;
  }
  /** Gerade mit Passwort angemeldet (höchstens 10 Minuten her)? */
  function isFresh(req, t) {
    const s = readSession(req), k = s && s.t.id === t.id && `${t.id}.${s.exp}`;
    return !!k && (fresh.get(k) || 0) > Date.now();
  }
  /** Hinweis an die Anmelde-E-Mail: neues Gerät */
  function mailNewDevice(req, t) {
    const when = new Date().toLocaleString('de-DE', { timeZone: 'Europe/Berlin', dateStyle: 'long', timeStyle: 'short' });
    mail.send({
      to: t.email,
      subject: `Neue Anmeldung bei QuizE – ${config.schoolName}`,
      title: 'Neue Anmeldung',
      text: `Hallo ${t.name},\n\ndein QuizE-Konto wurde gerade auf einem Gerät angemeldet, das QuizE noch nicht kannte.`,
      note: `${uaLabel(req.headers['user-agent'])} · ${when} Uhr`,
      footer: 'Warst du das nicht? Dann ändere sofort dein Passwort und melde unter „Mein Konto → Geräte“ alle anderen Geräte ab.',
    }).catch((e) => console.warn('[QuizE] Hinweis zur neuen Anmeldung nicht gesendet:', e.message));
  }
  /** via: 'password' (darf danach ohne Passwort einen Passkey einrichten), 'mail' (Code kam per E-Mail: kein weiterer Hinweis), 'passkey', 'app' */
  function finishLogin(req, res, t, remember, { login = true, via = '' } = {}) {
    if (login) t.lastLoginAt = Date.now(); // Registrierung zählt nicht als Anmeldung (Verwaltung: „noch nie angemeldet“)
    const dv = readDevice(req, res);
    const mine = dv && dv.t.id === t.id ? dv : null;
    if (login && !mine && via !== 'mail' && mail.works()) mailNewDevice(req, t);
    let did = '0';
    if (remember) {
      if (mine) { mine.d.out = false; if (mine.fresh) rotate(req, res, t, mine.did); did = mine.did; }
      else did = addDevice(req, res, t);
    } else if (mine) { delete t.devices[mine.did]; clearDevice(req, res); } // bewusst nicht merken → Gerät vergessen
    app.saveTeachers();
    const exp = setSession(req, res, t, did);
    if (via === 'password' || via === 'mail') {
      for (const [k, until] of fresh) if (until < Date.now()) fresh.delete(k);
      fresh.set(`${t.id}.${exp}`, Date.now() + FRESH_MS);
    }
    return { id: t.id, name: t.name, email: t.email };
  }
  /**
   * Zweiten Faktor verlangen? Nicht auf gemerkten Geräten. 'app' = Authenticator-App (falls eingerichtet),
   * 'mail' = E-Mail-Code (Versand eingerichtet und schon einmal erfolgreich), sonst false.
   */
  function needsCode(req, t) {
    if (!t.totp && !mail.works()) return false;
    const dv = readDevice(req, null);
    if (dv && dv.t.id === t.id) return false;
    return t.totp ? 'app' : 'mail';
  }

  // ---------------------------------------------------------------- Authenticator-App
  // Geheimnis verschlüsselt speichern (AES-256-GCM, Schlüssel aus dem Server-Geheimnis)
  const totpKey = crypto.createHash('sha256').update('quize-totp.' + sign('quize-totp-key')).digest();
  const encKey = (buf) => {
    const iv = crypto.randomBytes(12);
    const c = crypto.createCipheriv('aes-256-gcm', totpKey, iv);
    const out = Buffer.concat([c.update(buf), c.final()]);
    return [iv, c.getAuthTag(), out].map((b) => b.toString('base64')).join('.');
  };
  const decKey = (s) => {
    try {
      const [iv, tag, data] = String(s || '').split('.').map((x) => Buffer.from(x, 'base64'));
      const d = crypto.createDecipheriv('aes-256-gcm', totpKey, iv);
      d.setAuthTag(tag);
      return Buffer.concat([d.update(data), d.final()]);
    } catch { return null; }
  };
  /** Code prüfen (±1 Zeitschritt für ungenaue Uhren) → Zeitschritt oder 0; last = zuletzt benutzter Schritt (kein zweites Mal) */
  function totpStep(key, code, last = 0) {
    if (!key || !/^\d{6}$/.test(code)) return 0;
    const now = Math.floor(Date.now() / TOTP_STEP);
    let hit = 0;
    for (const s of [now - 1, now, now + 1]) if (s > last && safeEqual(hotp(key, s), code)) hit = s;
    return hit;
  }
  const backupHash = (t, c) => sha(t.id + '.' + normBackup(c));
  function freshBackups(t) {
    const list = Array.from({ length: BACKUP_COUNT }, newBackup);
    t.totp.backup = list.map((c) => backupHash(t, c));
    return list;
  }
  /** App-Code oder Notfall-Code für ein Konto mit Authenticator-App prüfen (verbraucht ihn) → 'app' | 'backup' | '' */
  function checkSecond(t, input) {
    if (!t.totp) return '';
    const digits = String(input || '').replace(/\s/g, '');
    if (/^\d{6}$/.test(digits)) {
      const s = totpStep(decKey(t.totp.k), digits, t.totp.last || 0);
      if (!s) return '';
      t.totp.last = s; app.saveTeachers();
      return 'app';
    }
    if (normBackup(input).length !== 10) return '';
    const h = backupHash(t, input);
    const i = (t.totp.backup || []).findIndex((x) => safeEqual(x, h));
    if (i < 0) return '';
    t.totp.backup.splice(i, 1); app.saveTeachers();
    return 'backup';
  }
  const twoFaOut = (t) => ({
    app: !!t.totp, since: t.totp ? t.totp.at || null : null, backupLeft: t.totp ? (t.totp.backup || []).length : 0, mail: mail.works(),
  });
  const setups = new Map(); // tid → { key, exp } (Einrichtung läuft, 10 Minuten)
  const pwOk = (t, pw) => safeEqual(hashPassword(String(pw || ''), t.salt), t.hash);

  route('GET', '/api/me/2fa', auth((req, res, { teacher }) => send(res, 200, twoFaOut(teacher))));
  // 1. Schritt: mit Passwort bestätigen → neues Geheimnis (als QR-Code bzw. zum Abtippen)
  route('POST', '/api/me/2fa/app/setup', auth((req, res, { teacher, body }) => {
    if (limited('2fa:' + teacher.id, 10, 15 * 60e3)) return send(res, 429, { error: 'Zu viele Versuche. Bitte in 15 Minuten erneut.' });
    if (!pwOk(teacher, body.current)) return send(res, 401, { error: 'Das Passwort stimmt nicht.' });
    const key = crypto.randomBytes(20);
    setups.set(teacher.id, { key, exp: Date.now() + CODE_MS, tries: 0 });
    const secret = b32(key);
    const label = encodeURIComponent(`QuizE (${config.schoolName || 'Plattform'}):${teacher.email}`);
    send(res, 200, { secret, uri: `otpauth://totp/${label}?secret=${secret}&issuer=QuizE&algorithm=SHA1&digits=6&period=30` });
  }));
  // 2. Schritt: ersten Code aus der App eingeben → eingeschaltet, Notfall-Codes einmalig zeigen
  route('POST', '/api/me/2fa/app/confirm', auth((req, res, { teacher, body }) => {
    const p = setups.get(teacher.id);
    if (!p || p.exp < Date.now()) { setups.delete(teacher.id); return send(res, 410, { error: 'Die Einrichtung ist abgelaufen. Bitte noch einmal beginnen.' }); }
    const s = totpStep(p.key, String(body.code || '').replace(/\s/g, ''));
    if (!s) {
      if (++p.tries >= 5) { setups.delete(teacher.id); return send(res, 410, { error: 'Zu viele falsche Codes. Bitte noch einmal beginnen.' }); }
      return send(res, 401, { error: 'Der Code stimmt nicht. Prüfe, ob die Uhrzeit auf dem Handy stimmt.' });
    }
    setups.delete(teacher.id);
    teacher.totp = { k: encKey(p.key), last: s, at: Date.now() };
    const backup = freshBackups(teacher);
    app.saveTeachers();
    send(res, 200, { ...twoFaOut(teacher), backup });
  }));
  // neue Notfall-Codes (die alten gelten nicht mehr)
  route('POST', '/api/me/2fa/backup', auth((req, res, { teacher, body }) => {
    if (!teacher.totp) return send(res, 400, { error: 'Die Authenticator-App ist nicht eingerichtet.' });
    if (limited('2fa:' + teacher.id, 10, 15 * 60e3)) return send(res, 429, { error: 'Zu viele Versuche. Bitte in 15 Minuten erneut.' });
    if (!pwOk(teacher, body.current)) return send(res, 401, { error: 'Das Passwort stimmt nicht.' });
    const backup = freshBackups(teacher);
    app.saveTeachers();
    send(res, 200, { ...twoFaOut(teacher), backup });
  }));
  // zurück zum E-Mail-Code
  route('POST', '/api/me/2fa/app/off', auth((req, res, { teacher, body }) => {
    if (limited('2fa:' + teacher.id, 10, 15 * 60e3)) return send(res, 429, { error: 'Zu viele Versuche. Bitte in 15 Minuten erneut.' });
    if (!pwOk(teacher, body.current)) return send(res, 401, { error: 'Das Passwort stimmt nicht.' });
    delete teacher.totp;
    app.saveTeachers();
    send(res, 200, twoFaOut(teacher));
  }));
  /** Alle gemerkten Geräte abmelden (außer keep) und andere Sitzungen beenden */
  function logoutOthers(t, keep) {
    for (const k of Object.keys(t.devices || {})) if (k !== keep) delete t.devices[k];
    t.sv = (t.sv || 0) + 1;
  }

  // ---------------------------------------------------------------- Anmelden mit E-Mail-Code
  const pending = new Map(); // ticket → { tid, h, exp, tries, remember, sent }
  const prune = () => { for (const [k, p] of pending) if (p.exp < Date.now()) pending.delete(k); };
  /** Zweiter Schritt mit Authenticator-App: Ticket ohne E-Mail */
  function appTicket(t, remember) {
    const p = { ticket: rnd(18), tid: t.id, remember, app: true, exp: Date.now() + CODE_MS, tries: 0, sent: Date.now() };
    pending.set(p.ticket, p);
    return { code: true, app: true, ticket: p.ticket };
  }
  async function sendCode(req, t, p) {
    const code = String(crypto.randomInt(0, 1e6)).padStart(6, '0');
    p.h = sha(p.ticket + code); p.exp = Date.now() + CODE_MS; p.tries = 0; p.sent = Date.now();
    await mail.send({
      to: t.email,
      subject: `${code} ist dein QuizE-Anmeldecode`,
      title: 'Dein Anmeldecode',
      text: `Hallo ${t.name},\n\ngib diesen Code bei QuizE ein, um dich anzumelden.`,
      code,
      note: 'Der Code gilt 10 Minuten. Gerät: ' + uaLabel(req.headers['user-agent']),
      footer: 'Warst du das nicht? Dann kennt jemand dein Passwort – bitte ändere es sofort unter „Mein Konto“.',
    });
  }

  route('POST', '/api/login', async (req, res, { body }) => {
    const email = str(body.email, 120).toLowerCase();
    app.syncTeachers();
    const t = Object.values(teachers()).find((x) => x.email === email), tries = guard(req, email, t);
    if (tries.stop) return send(res, 429, { error: 'Zu viele Versuche. Bitte in 15 Minuten erneut.' });
    if (!checkPassword(t, body.password)) { tries.fail(); return send(res, 401, { error: 'E-Mail oder Passwort falsch.' + (app.konten.locked.size ? ' Die Daten einer Organisation sind gerade nicht lesbar. Gehörst du dazu, wende dich bitte an die Administration.' : '') }); }
    if (netDenied(req, res, t)) return;
    const remember = !!body.remember;
    const need = needsCode(req, t);
    if (!need) return send(res, 200, finishLogin(req, res, t, remember, { via: 'password' }));
    prune();
    if (need === 'app') return send(res, 200, appTicket(t, remember));
    const p = { ticket: rnd(18), tid: t.id, remember };
    try { await sendCode(req, t, p); } catch (e) {
      console.error('[QuizE] Anmeldecode nicht gesendet:', e.message);
      return send(res, 502, { error: 'Der Anmeldecode konnte nicht per E-Mail gesendet werden. Bitte später erneut versuchen oder die Admin ‹deiner Schule› fragen.' });
    }
    pending.set(p.ticket, p);
    send(res, 200, { code: true, ticket: p.ticket, to: maskMail(t.email) });
  });
  route('POST', '/api/login/code', (req, res, { body }) => {
    if (limited('codeip:' + clientIp(req), 60, 15 * 60e3)) return send(res, 429, { error: 'Zu viele Versuche. Bitte in 15 Minuten erneut.' });
    const ticket = str(body.ticket, 40);
    const p = pending.get(ticket);
    if (!p || p.exp < Date.now()) { pending.delete(ticket); return send(res, 410, { error: 'Der Code ist abgelaufen. Bitte neu anmelden.' }); }
    app.syncTeachers();
    let used = '';
    if (p.app) { // Authenticator-App: Code aus der App oder ein Notfall-Code
      const t = teachers()[p.tid];
      // je Konto begrenzt, damit neue Tickets kein Raten erlauben
      if (limited('totp:' + p.tid, 15, 15 * 60e3)) return send(res, 429, { error: 'Zu viele Versuche. Bitte in 15 Minuten erneut.' });
      used = t ? checkSecond(t, body.code) : '';
    } else {
      const code = String(body.code || '').replace(/\D/g, '');
      used = safeEqual(sha(ticket + code), p.h) ? 'mail' : '';
    }
    if (!used) {
      if (++p.tries >= 5) { pending.delete(ticket); return send(res, 410, { error: 'Zu viele falsche Codes. Bitte neu anmelden.' }); }
      return send(res, 401, { error: `Der Code stimmt nicht (noch ${5 - p.tries} Versuche).` });
    }
    pending.delete(ticket);
    const t = teachers()[p.tid];
    if (!t) return send(res, 410, { error: 'Konto nicht gefunden.' });
    if (netDenied(req, res, t)) return;
    const out = finishLogin(req, res, t, p.remember, { via: used === 'mail' ? 'mail' : 'password' });
    send(res, 200, used === 'backup' ? { ...out, backupLeft: (t.totp.backup || []).length } : out);
  });
  route('POST', '/api/login/resend', async (req, res, { body }) => {
    const p = pending.get(str(body.ticket, 40));
    if (!p || p.exp < Date.now()) return send(res, 410, { error: 'Bitte neu anmelden.' });
    if (p.app) return send(res, 400, { error: 'Den Code zeigt deine Authenticator-App – er wird nicht verschickt.' });
    if (Date.now() - p.sent < 30e3) return send(res, 429, { error: 'Bitte einen Moment warten, bevor du einen neuen Code anforderst.' });
    if (limited('resend:' + p.tid, 5, 3600e3)) return send(res, 429, { error: 'Zu viele Codes angefordert. Bitte später erneut.' });
    const t = teachers()[p.tid];
    if (!t) return send(res, 410, { error: 'Konto nicht gefunden.' });
    try { await sendCode(req, t, p); } catch (e) { return send(res, 502, { error: 'Der Code konnte nicht gesendet werden.' }); }
    send(res, 200, { ok: true });
  });

  route('POST', '/api/logout', (req, res) => {
    // Gerät bleibt gemerkt (kein Code nötig), meldet sich aber nicht mehr selbst an
    const s = readSession(req);
    if (s && s.did !== '0' && s.t.devices && s.t.devices[s.did]) { s.t.devices[s.did].out = true; app.saveTeachers(); }
    clearSession(req, res);
    send(res, 200, { ok: true });
  });

  // ---------------------------------------------------------------- Passwort vergessen
  const resetBase = (req) => {
    if (config.publicUrl) return String(config.publicUrl).replace(/\/+$/, '') + '/teacher';
    if (config.domain) return `https://${config.domain}/teacher`; // nie den Host-Header nehmen (Link-Fälschung)
    return app.loginUrl(req);
  };
  route('POST', '/api/password/forgot', (req, res, { body }) => {
    if (!mail.configured()) return send(res, 400, { error: 'Der E-Mail-Versand ist nicht eingerichtet. Bitte wende dich an die Admin ‹deiner Schule›.' });
    const email = str(body.email, 120).toLowerCase();
    if (!mail.validEmail(email)) return send(res, 400, { error: 'Bitte eine gültige E-Mail-Adresse angeben.' });
    if (limited('forgotip:' + clientIp(req), 20, 3600e3)) return send(res, 429, { error: 'Zu viele Anfragen. Bitte später erneut.' });
    app.syncTeachers();
    // Anmelde-E-Mail – oder die zweite E-Mail-Adresse (falls das eigentliche Postfach nicht mehr erreichbar ist)
    const all = Object.values(teachers());
    const t = all.find((x) => x.email === email) || all.find((x) => x.recoveryEmail === email);
    // Antwort immer gleich (und sofort) – verrät nicht, ob es das Konto gibt
    send(res, 200, { ok: true });
    if (!t || limited('forgot:' + email, 3, 3600e3)) return;
    const viaSecond = t.email !== email;
    const token = rnd();
    t.reset = { h: sha(token), exp: Date.now() + RESET_MS, ...(viaSecond ? { via: email } : {}) };
    app.saveTeachers();
    mail.send({
      to: email,
      subject: `Passwort zurücksetzen – QuizE (${config.schoolName})`,
      title: 'Passwort zurücksetzen',
      text: `Hallo ${t.name},\n\nfür dein QuizE-Konto ${viaSecond ? `(Anmelde-E-Mail ${t.email}) ` : ''}wurde ein neues Passwort angefordert${viaSecond ? ' – über deine zweite E-Mail-Adresse' : ''}.`,
      action: { label: 'Neues Passwort wählen', url: `${resetBase(req)}#/reset/${token}` },
      note: 'Der Link gilt 30 Minuten und nur einmal. Nach der Änderung wirst du auf allen Geräten abgemeldet.',
      footer: 'Hast du das nicht angefordert? Dann ignoriere diese E-Mail – dein Passwort bleibt unverändert.',
    }).catch((e) => console.error('[QuizE] Link zum Zurücksetzen nicht gesendet:', e.message));
  });
  route('POST', '/api/password/reset', (req, res, { body }) => {
    if (limited('resetip:' + clientIp(req), 30, 3600e3)) return send(res, 429, { error: 'Zu viele Versuche. Bitte später erneut.' });
    const h = sha(str(body.token, 100));
    app.syncTeachers();
    const t = Object.values(teachers()).find((x) => x.reset && x.reset.exp > Date.now() && safeEqual(x.reset.h, h));
    if (!t) return send(res, 410, { error: 'Der Link ist ungültig oder abgelaufen. Bitte fordere einen neuen an.' });
    const pw = String(body.password || '');
    const weak = app.weakPassword(pw, t);
    if (weak) return send(res, 400, { error: weak });
    app.setPassword(t, pw);
    const via = t.reset.via;
    delete t.reset;
    logoutOthers(t, null); // alle Geräte und Sitzungen abmelden
    if (via) { // über die zweite Adresse zurückgesetzt → Hinweis an die Anmelde-E-Mail (falls doch erreichbar)
      mail.send({
        to: t.email,
        subject: `Dein QuizE-Passwort wurde geändert – ${config.schoolName}`,
        title: 'Passwort geändert',
        text: `Hallo ${t.name},\n\ndein QuizE-Passwort wurde gerade über deine zweite E-Mail-Adresse (${via}) neu gesetzt. Alle Geräte wurden abgemeldet.`,
        footer: app.words(t, 'Warst du das nicht? Dann melde dich bitte sofort bei der Admin ‹deiner Schule›.'),
      }).catch((e) => console.warn('[QuizE] Hinweis zum neuen Passwort nicht gesendet:', e.message));
    }
    // der Link kam per E-Mail → zählt als zweiter Faktor, direkt anmelden – außer mit Authenticator-App:
    // dann ist die E-Mail nicht der zweite Faktor, also noch den App-Code (oder einen Notfall-Code) verlangen
    if (app.netBlock(t, req)) { app.saveTeachers(); return send(res, 403, { error: 'Dein Passwort ist geändert. ' + app.netBlock(t, req), code: app.appOnly(t, req) ? 'APP_ONLY' : 'NETWORK_DENIED' }); }
    if (t.totp) { app.saveTeachers(); prune(); return send(res, 200, { ...appTicket(t, !!body.remember), passkeys: (t.passkeys || []).length }); }
    send(res, 200, { ...finishLogin(req, res, t, !!body.remember, { via: 'mail' }), passkeys: (t.passkeys || []).length });
  });

  // ---------------------------------------------------------------- Gemerkte Geräte
  route('GET', '/api/devices', auth((req, res, { teacher }) => {
    const cur = currentDid(req);
    const list = Object.entries(teacher.devices || {}).filter(([, d]) => d.exp > Date.now())
      .map(([id, d]) => ({ id, label: d.label, createdAt: d.c, lastUsedAt: d.u, expiresAt: d.exp, out: !!d.out, current: id === cur }))
      .sort((a, b) => b.current - a.current || b.lastUsedAt - a.lastUsedAt);
    send(res, 200, { devices: list, code: mail.works(), app: !!teacher.totp });
  }));
  route('DELETE', '/api/devices/:id', auth((req, res, { teacher, params }) => {
    if (!teacher.devices || !teacher.devices[params.id]) return send(res, 404, { error: 'Gerät nicht gefunden.' });
    const cur = currentDid(req) === params.id;
    delete teacher.devices[params.id];
    app.saveTeachers();
    if (cur) { clearDevice(req, res); setSession(req, res, teacher, '0'); } // hier angemeldet bleiben, aber nicht mehr gemerkt
    send(res, 200, { ok: true });
  }));
  route('POST', '/api/devices/logout-others', auth((req, res, { teacher }) => {
    const cur = currentDid(req);
    logoutOthers(teacher, cur);
    app.saveTeachers();
    setSession(req, res, teacher, cur);
    send(res, 200, { ok: true });
  }));

  return { authenticate, setSession, finishLogin, netDenied, isFresh, logoutOthers, currentDid, needsCode, uaLabel, checkPassword, guard, totp: { hotp, b32, step: TOTP_STEP } };
};
