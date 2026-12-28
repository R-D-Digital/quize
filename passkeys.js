'use strict';
/*
 * Passkeys (WebAuthn) für Lehrkräfte – zusätzlich zum Passwort, ohne Abhängigkeiten
 *
 * - Gespeichert wird je Passkey nur der öffentliche Schlüssel (t.passkeys): Kennung, Schlüssel, Zähler, Domain, Name, Zeiten.
 * - Ein Passkey ersetzt Passwort UND Anmeldecode: Das Gerät prüft Fingerabdruck, Gesicht oder PIN (Nutzerverifikation ist Pflicht).
 * - Jede Challenge gilt 5 Minuten und einmal – auch nach einem Fehlversuch braucht es eine neue.
 * - Gebunden an die Adresse der Schule (RP-ID = Hostname). Zieht QuizE auf eine andere Domain um, müssen neue Passkeys her;
 *   das Passwort geht weiter. Ohne https (außer localhost) und unter einer IP-Adresse gibt es keine Passkeys.
 * - Einrichten nur mit Passwort (sonst könnte ein offenes Gerät dauerhaft Zugang bekommen) – oder in den ersten 10 Minuten
 *   nach einer Anmeldung mit Passwort (logins.isFresh), damit das Angebot gleich danach ohne zweite Eingabe geht. Läuft der E-Mail-Versand,
 *   kommt danach ein Hinweis an die Anmelde-E-Mail.
 *
 * QuizE-App: In ihrer Ansicht (WebView) gibt es Passkeys nur für Domains, die der App bekannt sind – bei iOS fest eingebaut.
 * Schulen haben eigene Domains. Deshalb öffnet die App den Browser des Geräts auf /teacher#/app-passkey/…:
 *   Anmelden:  App merkt sich ein Geheimnis und gibt nur dessen Hash mit (wie PKCE). Nach dem Passkey bekommt der Browser
 *              einen Einmal-Code (2 Minuten) und reicht ihn über quize:// zurück. Der Code gilt nur mit dem Geheimnis.
 *   Einrichten: App bestätigt das Passwort und bekommt ein Ticket (5 Minuten, einmalig) für den Browser.
 * Android kann es auch direkt, sobald der Fingerabdruck des App-Schlüssels in app-links.json steht (/.well-known/assetlinks.json).
 */
const crypto = require('crypto');
const net = require('net');

const CHALLENGE_MS = 5 * 60e3;
const CODE_MS = 2 * 60e3;
const MAX_KEYS = 10;
const MAX_OPEN = 5000; // offene Challenges insgesamt (Speicher)
const ALGS = [-7, -8, -257]; // ES256, EdDSA, RS256

const sha256 = (b) => crypto.createHash('sha256').update(b).digest();
const rnd = (n = 32) => crypto.randomBytes(n).toString('base64url');
const B64 = /^[A-Za-z0-9_-]+$/;
const fail = (message, status = 400) => Object.assign(new Error(message), { status });
function unb64(s, max, what) {
  if (typeof s !== 'string' || !s || s.length > max || !B64.test(s)) throw fail(`Ungültige Antwort des Passkeys (${what}).`);
  return Buffer.from(s, 'base64url');
}

// ---------------------------------------------------------------- CBOR (nur, was WebAuthn braucht)
/** Einen Wert lesen → [Wert, Ende]; Maps werden zu Map. Wirft bei allem Unerwarteten. */
function cbor(buf, at = 0, depth = 0) {
  const bad = () => fail('Ungültige Antwort des Passkeys (CBOR).');
  if (depth > 8 || at >= buf.length) throw bad();
  const type = buf[at] >> 5, info = buf[at] & 31;
  at += 1;
  if (type === 7) {
    if (info === 20 || info === 21) return [info === 21, at];
    if (info === 22) return [null, at];
    throw bad();
  }
  let n = info;
  if (info >= 24) {
    const size = { 24: 1, 25: 2, 26: 4 }[info]; // 8-Byte-Längen und unbestimmte Längen kommen hier nicht vor
    if (!size || at + size > buf.length) throw bad();
    n = buf.readUIntBE(at, size);
    at += size;
  }
  if (type === 0) return [n, at];
  if (type === 1) return [-1 - n, at];
  if (type === 2 || type === 3) {
    if (at + n > buf.length) throw bad();
    const b = buf.subarray(at, at + n);
    return [type === 2 ? b : b.toString('utf8'), at + n];
  }
  if (type === 4) {
    const out = [];
    for (let i = 0; i < n; i++) { const [v, e] = cbor(buf, at, depth + 1); out.push(v); at = e; }
    return [out, at];
  }
  if (type === 5) {
    const out = new Map();
    for (let i = 0; i < n; i++) {
      const [k, e] = cbor(buf, at, depth + 1);
      const [v, e2] = cbor(buf, e, depth + 1);
      if (out.has(k)) throw bad();
      out.set(k, v); at = e2;
    }
    return [out, at];
  }
  throw bad();
}

/** COSE-Schlüssel → { alg, key } (KeyObject). Nur ES256, EdDSA (Ed25519) und RS256. */
function coseKey(m) {
  const bad = () => fail('Diese Art von Passkey wird nicht unterstützt.');
  const bytes = (k, len) => { const v = m.get(k); if (!Buffer.isBuffer(v) || (len && v.length !== len)) throw bad(); return v.toString('base64url'); };
  const kty = m.get(1), alg = m.get(3);
  let jwk;
  if (alg === -7 && kty === 2 && m.get(-1) === 1) jwk = { kty: 'EC', crv: 'P-256', x: bytes(-2, 32), y: bytes(-3, 32) };
  else if (alg === -8 && kty === 1 && m.get(-1) === 6) jwk = { kty: 'OKP', crv: 'Ed25519', x: bytes(-2, 32) };
  else if (alg === -257 && kty === 3) jwk = { kty: 'RSA', n: bytes(-1), e: bytes(-2) };
  else throw bad();
  let key;
  try { key = crypto.createPublicKey({ key: jwk, format: 'jwk' }); } catch { throw bad(); }
  if (alg === -257 && key.asymmetricKeyDetails.modulusLength < 2048) throw bad();
  return { alg, key };
}

/** Daten des Authenticators: Domain-Hash, Merkmale, Zähler und (beim Einrichten) Kennung und Schlüssel */
function parseAuthData(b) {
  const bad = () => fail('Ungültige Antwort des Passkeys (Daten).');
  if (b.length < 37) throw bad();
  const flags = b[32];
  const out = { rpIdHash: b.subarray(0, 32), up: !!(flags & 1), uv: !!(flags & 4), be: !!(flags & 8), bs: !!(flags & 16), count: b.readUInt32BE(33) };
  let at = 37;
  if (flags & 64) {
    if (b.length < at + 18) throw bad();
    const len = b.readUInt16BE(at + 16);
    at += 18;
    if (!len || len > 1023 || b.length < at + len) throw bad();
    out.credId = b.subarray(at, at + len);
    const [cose, end] = cbor(b, at + len);
    if (!(cose instanceof Map)) throw bad();
    Object.assign(out, coseKey(cose));
    at = end;
  }
  if (flags & 128) at = cbor(b, at)[1]; // Erweiterungen: gelesen, nicht genutzt
  if (at !== b.length) throw bad();
  return out;
}

function readClientData(raw) {
  let c;
  try { c = JSON.parse(raw.toString('utf8')); } catch { c = null; }
  if (!c || typeof c !== 'object' || typeof c.challenge !== 'string') throw fail('Ungültige Antwort des Passkeys (Browser-Daten).');
  return c;
}
/** Gemeinsame Prüfungen: Vorgang, Challenge, Herkunft, Domain, Anwesenheit und Nutzerverifikation */
function checkCommon(client, auth, { type, challenge, origins, rpId }) {
  if (client.type !== type || client.challenge !== challenge) throw fail('Die Antwort des Passkeys passt nicht zur Anfrage.', 401);
  if (!origins.includes(client.origin) || client.crossOrigin === true || client.topOrigin) throw fail('Der Passkey wurde unter einer anderen Adresse benutzt.', 401);
  if (!crypto.timingSafeEqual(auth.rpIdHash, sha256(rpId))) throw fail('Der Passkey gehört zu einer anderen Adresse.', 401);
  if (!auth.up || !auth.uv) throw fail('Das Gerät hat dich nicht geprüft. Bitte Fingerabdruck, Gesicht oder PIN verwenden.', 401);
  if (auth.bs && !auth.be) throw fail('Ungültige Antwort des Passkeys (Merkmale).', 401);
}

/** Neuer Passkey → { id, k, a, n, be, bs }. Die Attestation (Hersteller des Geräts) wird weder verlangt noch ausgewertet. */
function verifyRegistration({ clientDataJSON, attestationObject }, expect) {
  const client = readClientData(clientDataJSON);
  const [att, end] = cbor(attestationObject);
  if (!(att instanceof Map) || end !== attestationObject.length || !Buffer.isBuffer(att.get('authData'))) throw fail('Ungültige Antwort des Passkeys (Attestation).');
  const auth = parseAuthData(att.get('authData'));
  checkCommon(client, auth, { ...expect, type: 'webauthn.create' });
  if (!auth.credId) throw fail('Ungültige Antwort des Passkeys (kein Schlüssel).');
  return { id: auth.credId.toString('base64url'), k: auth.key.export({ type: 'spki', format: 'der' }).toString('base64'), a: auth.alg, n: auth.count, be: auth.be, bs: auth.bs };
}
/** Anmeldung mit gespeichertem Passkey p prüfen → { n, bs } (neuer Zählerstand) */
function verifyAssertion({ clientDataJSON, authenticatorData, signature }, p, expect) {
  const client = readClientData(clientDataJSON);
  const auth = parseAuthData(authenticatorData);
  checkCommon(client, auth, { ...expect, type: 'webauthn.get' });
  const key = crypto.createPublicKey({ key: Buffer.from(p.k, 'base64'), format: 'der', type: 'spki' });
  const data = Buffer.concat([authenticatorData, sha256(clientDataJSON)]);
  let ok = false;
  try { ok = crypto.verify(p.a === -8 ? null : 'sha256', data, key, signature); } catch { /* unlesbare Signatur */ }
  if (!ok) throw fail('Die Signatur des Passkeys stimmt nicht.', 401);
  if (auth.be !== !!p.be) throw fail('Ungültige Antwort des Passkeys (Merkmale).', 401);
  // Zähler: Synchronisierte Passkeys melden immer 0. Zählt ein Gerät, muss er steigen – sonst wurde der Schlüssel kopiert.
  if ((auth.count || p.n) && auth.count <= p.n) throw Object.assign(fail('Dieser Passkey wurde möglicherweise kopiert. Bitte mit dem Passwort anmelden und ihn unter „Mein Konto“ entfernen.', 401), { cloned: true });
  return { n: auth.count, bs: auth.bs };
}

// ---------------------------------------------------------------- Verknüpfung mit der App
const FINGERPRINT = /^([0-9A-F]{2}:){31}[0-9A-F]{2}$/;
/** app-links.json (gilt für die QuizE-App, kommt mit jedem Update) – config.appLinks ersetzt es, z. B. für eine eigene App */
function appLinks(config) {
  let file = {};
  try { file = require('./app-links.json'); } catch { /* ohne App */ }
  const c = config.appLinks || file;
  const a = c.android || {}, i = c.ios || {};
  const pkg = /^[A-Za-z]\w*(\.[A-Za-z]\w*)+$/.test(a.package || '') ? a.package : null;
  const prints = pkg ? [].concat(a.sha256 || []).map((s) => String(s).trim().toUpperCase()).filter((s) => FINGERPRINT.test(s)) : [];
  const ios = /^[A-Z0-9]{10}$/.test(i.teamId || '') && /^[\w.-]+$/.test(i.bundleId || '') ? `${i.teamId}.${i.bundleId}` : null;
  return { pkg, prints, ios, origins: prints.map((s) => 'android:apk-key-hash:' + Buffer.from(s.replace(/:/g, ''), 'hex').toString('base64url')) };
}

module.exports = function passkeys(app) {
  const { route, auth, send, str, config, mail, safeEqual, limited, clientIp, logins } = app;
  const teachers = () => app.teachers();
  const links = appLinks(config);

  // ---------------------------------------------------------------- Adresse der Schule
  /** Herkunft und RP-ID: feste Adresse aus config.json, sonst die der Anfrage; null = hier gehen keine Passkeys */
  function site(req) {
    const own = app.requestOrigin(req);
    const fixed = [config.publicUrl, config.domain && `https://${config.domain}`].filter(Boolean).map((u) => { try { return new URL(u).origin; } catch { return null; } }).filter(Boolean);
    const origin = !fixed.length || fixed.includes(own) ? own : fixed[0];
    let u;
    try { u = new URL(origin); } catch { return null; }
    const local = u.hostname === 'localhost' || u.hostname.endsWith('.localhost');
    if ((u.protocol !== 'https:' && !local) || net.isIP(u.hostname.replace(/^\[|\]$/g, ''))) return null;
    return { origin: u.origin, rpId: u.hostname };
  }
  const NO_SITE = { error: 'Passkeys brauchen eine eigene Domain mit https.' };

  // ---------------------------------------------------------------- Challenges, Tickets und Codes (nur im Speicher)
  const open = new Map(); // Challenge → { kind: 'login' | 'add', tid, viaTicket, origin, rpId, exp }
  const tickets = new Map(); // Ticket → { tid, exp }: Einrichten aus der App im Browser
  const codes = new Map(); // Einmal-Code → { tid, hash, exp }: Anmelden aus der App
  function put(map, key, v, ms) {
    const now = Date.now();
    for (const [k, x] of map) if (x.exp < now) map.delete(k);
    while (map.size >= MAX_OPEN) map.delete(map.keys().next().value);
    map.set(key, { ...v, exp: now + ms });
  }
  /** holen und sofort verbrauchen */
  function take(map, key) {
    const v = map.get(key);
    map.delete(key);
    return v && v.exp >= Date.now() ? v : null;
  }
  function challenge(req, v) {
    const s = site(req);
    if (!s) return null;
    const c = rnd();
    put(open, c, { ...v, ...s }, CHALLENGE_MS);
    return { c, ...s };
  }
  /** Antwort des Browsers: Felder prüfen, die passende Challenge verbrauchen */
  function readCredential(cred, kind) {
    const r = cred && typeof cred === 'object' && cred.response;
    if (!r || cred.type !== 'public-key') throw fail('Ungültige Antwort des Passkeys.');
    const clientDataJSON = unb64(r.clientDataJSON, 8192, 'Browser-Daten');
    const ch = readClientData(clientDataJSON).challenge;
    const o = take(open, ch);
    if (!o || o.kind !== kind) throw fail('Die Anfrage ist abgelaufen. Bitte noch einmal versuchen.', 410);
    return { r, clientDataJSON, o, expect: { challenge: ch, rpId: o.rpId, origins: [o.origin, ...links.origins] } };
  }
  const keysOf = (t) => (Array.isArray(t.passkeys) ? t.passkeys : []);
  const shortId = (p) => sha256(p.id).toString('hex').slice(0, 16); // Kennung für Adressen (die echte kann 1 KB lang sein)
  const listOut = (t, req) => {
    const s = site(req);
    return {
      passkeys: keysOf(t).map((p) => ({ id: shortId(p), name: p.name, createdAt: p.c, lastUsedAt: p.u || null, ...(s && s.rpId === p.rp ? {} : { otherHost: p.rp }) })),
      max: MAX_KEYS,
    };
  };

  // ---------------------------------------------------------------- Anmelden
  route('POST', '/api/login/passkey/options', (req, res) => {
    if (limited('pkopt:' + clientIp(req), 300, 15 * 60e3)) return send(res, 429, { error: 'Zu viele Versuche. Bitte in 15 Minuten erneut.' });
    const c = challenge(req, { kind: 'login' });
    if (!c) return send(res, 400, NO_SITE);
    // ohne allowCredentials: Das Gerät zeigt selbst, welche Passkeys es für diese Adresse hat – der Server verrät keine Konten
    send(res, 200, { challenge: c.c, rpId: c.rpId, timeout: CHALLENGE_MS, userVerification: 'required' });
  }, { limit: 1024 });

  route('POST', '/api/login/passkey', (req, res, { body }) => {
    if (limited('pkip:' + clientIp(req), 200, 15 * 60e3)) return send(res, 429, { error: 'Zu viele Versuche. Bitte in 15 Minuten erneut.' });
    const cred = body.credential;
    const { r, clientDataJSON, expect } = readCredential(cred, 'login');
    const id = unb64(cred.id, 1400, 'Kennung').toString('base64url');
    app.syncTeachers();
    const t = Object.values(teachers()).find((x) => keysOf(x).some((p) => p.id === id));
    const p = t && keysOf(t).find((x) => x.id === id);
    if (!p || p.rp !== expect.rpId) return send(res, 401, { error: 'Diesen Passkey kennt QuizE nicht (mehr). Bitte mit dem Passwort anmelden.', unknown: true });
    // Kennung des Kontos, die das Gerät gespeichert hat, muss passen
    if (r.userHandle && Buffer.from(String(r.userHandle), 'base64url').toString('utf8') !== t.id) return send(res, 401, { error: 'Der Passkey passt nicht zu diesem Konto.' });
    let ok;
    try {
      ok = verifyAssertion({ clientDataJSON, authenticatorData: unb64(r.authenticatorData, 8192, 'Daten'), signature: unb64(r.signature, 2048, 'Signatur') }, p, expect);
    } catch (e) {
      if (e.cloned) console.warn(`[QuizE] Passkey abgelehnt (Zähler nicht gestiegen, evtl. kopiert): Konto ${t.email}, ${p.name}`);
      throw e;
    }
    Object.assign(p, { n: ok.n, bs: ok.bs, u: Date.now() });
    if (body.app != null) { // Anmeldung für die App: kein Cookie in diesem Browser, sondern ein Einmal-Code
      if (typeof body.app !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(body.app)) return send(res, 400, { error: 'Ungültige Anfrage der App.' });
      const code = rnd();
      put(codes, code, { tid: t.id, hash: body.app }, CODE_MS);
      app.saveTeachers();
      return send(res, 200, { code, package: links.pkg });
    }
    if (logins.netDenied(req, res, t)) { app.saveTeachers(); return; }
    send(res, 200, logins.finishLogin(req, res, t, !!body.remember, { via: 'passkey' })); // speichert auch den Zähler
  }, { limit: 32768 });

  // zurück in der App: Einmal-Code + Geheimnis → Sitzung in der App-Ansicht
  route('POST', '/api/login/passkey/app', (req, res, { body }) => {
    if (limited('pkapp:' + clientIp(req), 200, 15 * 60e3)) return send(res, 429, { error: 'Zu viele Versuche. Bitte in 15 Minuten erneut.' });
    const c = take(codes, str(body.code, 60));
    if (!c || !safeEqual(sha256(str(body.verifier, 100)).toString('base64url'), c.hash)) return send(res, 410, { error: 'Die Anmeldung ist abgelaufen. Bitte noch einmal versuchen.' });
    app.syncTeachers();
    const t = teachers()[c.tid];
    if (!t) return send(res, 410, { error: 'Konto nicht gefunden.' });
    if (logins.netDenied(req, res, t)) return;
    send(res, 200, logins.finishLogin(req, res, t, !!body.remember, { via: 'passkey' }));
  }, { limit: 1024 });

  // ---------------------------------------------------------------- Einrichten
  const tooMany = (t) => (keysOf(t).length >= MAX_KEYS ? { error: `Höchstens ${MAX_KEYS} Passkeys je Konto. Bitte zuerst einen entfernen.` } : null);
  function creationOptions(req, t, viaTicket) {
    const c = challenge(req, { kind: 'add', tid: t.id, viaTicket });
    if (!c) return null;
    return {
      challenge: c.c, timeout: CHALLENGE_MS, attestation: 'none',
      rp: { id: c.rpId, name: 'QuizE' },
      user: { id: Buffer.from(t.id).toString('base64url'), name: t.email, displayName: t.name },
      pubKeyCredParams: ALGS.map((alg) => ({ type: 'public-key', alg })),
      authenticatorSelection: { residentKey: 'required', requireResidentKey: true, userVerification: 'required' },
      excludeCredentials: keysOf(t).filter((p) => p.rp === c.rpId).map((p) => ({ type: 'public-key', id: p.id, transports: p.tr || [] })),
    };
  }
  function addKey(req, res, body, allowed) {
    const { r, clientDataJSON, o, expect } = readCredential(body.credential, 'add');
    if (!allowed(o)) return send(res, 403, { error: 'Diese Anfrage gehört zu einem anderen Konto.' });
    app.syncTeachers();
    const t = teachers()[o.tid];
    if (!t) return send(res, 410, { error: 'Konto nicht gefunden.' });
    const full = tooMany(t);
    if (full) return send(res, 400, full);
    const k = verifyRegistration({ clientDataJSON, attestationObject: unb64(r.attestationObject, 24000, 'Attestation') }, expect);
    if (Object.values(teachers()).some((x) => keysOf(x).some((p) => p.id === k.id))) return send(res, 409, { error: 'Dieser Passkey ist schon eingerichtet.' });
    const tr = (Array.isArray(r.transports) ? r.transports : []).filter((x) => typeof x === 'string' && /^[a-z-]{2,20}$/.test(x)).slice(0, 8);
    const name = str(body.name, 60) || logins.uaLabel(req.headers['user-agent']);
    t.passkeys = [...keysOf(t), { ...k, rp: o.rpId, tr, name, c: Date.now() }];
    app.saveTeachers();
    if (mail.works()) {
      mail.send({
        to: t.email,
        subject: `Neuer Passkey für dein QuizE-Konto – ${config.schoolName}`,
        title: 'Neuer Passkey',
        text: `Hallo ${t.name},\n\nfür dein QuizE-Konto wurde gerade der Passkey „${name}“ eingerichtet. Damit kann man sich ohne Passwort anmelden.`,
        footer: 'Warst du das nicht? Dann ändere sofort dein Passwort und entferne den Passkey unter „Mein Konto → Passkeys“.',
      }).catch((e) => console.warn('[QuizE] Hinweis zum neuen Passkey nicht gesendet:', e.message));
    }
    send(res, 200, o.viaTicket ? { ok: true } : listOut(t, req)); // ohne Sitzung kein Einblick in das Konto
  }

  route('GET', '/api/me/passkeys', auth((req, res, { teacher }) => send(res, 200, listOut(teacher, req))));
  // 1. Schritt: mit Passwort bestätigen → Optionen für den Browser bzw. (app) Ticket für den Weg über den Browser
  route('POST', '/api/me/passkeys/options', auth((req, res, { teacher, body }) => {
    if (limited('pkadd:' + teacher.id, 10, 15 * 60e3)) return send(res, 429, { error: 'Zu viele Versuche. Bitte in 15 Minuten erneut.' });
    if (!(body.current == null && logins.isFresh(req, teacher)) && !logins.checkPassword(teacher, body.current)) {
      return send(res, 401, body.current == null ? { error: 'Bitte gib zur Sicherheit dein Passwort ein.', password: true } : { error: 'Das Passwort stimmt nicht.' });
    }
    const full = tooMany(teacher);
    if (full) return send(res, 400, full);
    if (body.app) {
      if (!site(req)) return send(res, 400, NO_SITE);
      const ticket = rnd();
      put(tickets, ticket, { tid: teacher.id, name: str(body.name, 60) }, CHALLENGE_MS);
      return send(res, 200, { ticket });
    }
    const o = creationOptions(req, teacher, false);
    send(res, o ? 200 : 400, o || NO_SITE);
  }), { limit: 4096 });
  route('POST', '/api/me/passkeys', auth((req, res, { teacher, body }) => addKey(req, res, body, (o) => o.tid === teacher.id && !o.viaTicket)), { limit: 65536 });
  // dasselbe aus der App: im Browser gibt es keine Sitzung, das Ticket weist das Konto aus
  route('POST', '/api/passkey-ticket/options', (req, res, { body }) => {
    if (limited('pktick:' + clientIp(req), 60, 15 * 60e3)) return send(res, 429, { error: 'Zu viele Versuche. Bitte in 15 Minuten erneut.' });
    const k = take(tickets, str(body.ticket, 60));
    app.syncTeachers();
    const t = k && teachers()[k.tid];
    if (!t) return send(res, 410, { error: 'Der Link ist abgelaufen. Bitte in der App noch einmal auf „Passkey hinzufügen“ tippen.' });
    const o = creationOptions(req, t, true);
    send(res, o ? 200 : 400, o ? { options: o, name: k.name, package: links.pkg } : NO_SITE);
  }, { limit: 1024 });
  route('POST', '/api/passkey-ticket', (req, res, { body }) => {
    if (limited('pktick:' + clientIp(req), 60, 15 * 60e3)) return send(res, 429, { error: 'Zu viele Versuche. Bitte in 15 Minuten erneut.' });
    return addKey(req, res, body, (o) => !!o.viaTicket);
  }, { limit: 65536 });

  route('PUT', '/api/me/passkeys/:id', auth((req, res, { teacher, params, body }) => {
    const p = keysOf(teacher).find((x) => shortId(x) === params.id);
    if (!p) return send(res, 404, { error: 'Passkey nicht gefunden.' });
    const name = str(body.name, 60);
    if (!name) return send(res, 400, { error: 'Bitte einen Namen angeben.' });
    p.name = name;
    app.saveTeachers();
    send(res, 200, listOut(teacher, req));
  }), { limit: 1024 });
  route('DELETE', '/api/me/passkeys/:id', auth((req, res, { teacher, params }) => {
    const rest = keysOf(teacher).filter((x) => shortId(x) !== params.id);
    if (rest.length === keysOf(teacher).length) return send(res, 404, { error: 'Passkey nicht gefunden.' });
    if (rest.length) teacher.passkeys = rest; else delete teacher.passkeys;
    app.saveTeachers();
    send(res, 200, listOut(teacher, req));
  }));

  // ---------------------------------------------------------------- /.well-known: Verknüpfung mit der App
  function wellKnown(req, res, pathname) {
    let body = null;
    if (pathname === '/.well-known/assetlinks.json' && links.prints.length) {
      body = [{ relation: ['delegate_permission/common.get_login_creds'], target: { namespace: 'android_app', package_name: links.pkg, sha256_cert_fingerprints: links.prints } }];
    } else if (pathname === '/.well-known/apple-app-site-association' && links.ios) body = { webcredentials: { apps: [links.ios] } };
    if (!body) return false;
    send(res, 200, body);
    return true;
  }
  /** für /api/info: Adresse, unter der Passkeys gehen (oder null), und ob die Android-App sie direkt nutzen kann */
  const info = (req) => { const s = site(req); return { origin: s ? s.origin : null, appDirect: links.prints.length > 0 }; };
  return { wellKnown, info, count: (t) => keysOf(t).length };
};
Object.assign(module.exports, { cbor, coseKey, parseAuthData, verifyRegistration, verifyAssertion, appLinks });
