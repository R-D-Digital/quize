'use strict';
// Separate Identitäten. Niemals in teachers, o.members oder ctx.teacher eintragen.
const crypto = require('node:crypto');
const scrypt = require('node:util').promisify(crypto.scrypt);

module.exports = function students(app, netAllowed) {
  const { route, auth, send, id, limited, clientIp, sign, parseCookies, safeEqual, isHttps, konten } = app;
  const all = () => Object.values(konten.orgs);
  const recoveries = new Map(); // Prüfcode → Anfrage, nur im RAM und für zehn Minuten
  const sessions = new Map(); // absichtlich nur im RAM, Neustart meldet ab
  const fail = (res, status, error = 'Zugriff nicht möglich.') => send(res, status, { error });
  const denied = res => fail(res, 401, 'Bitte erneut anmelden.');
  const clean = (x, max = 40) => typeof x === 'string' && x.length <= max && !/[\p{C}<>@＠]/u.test(x) ? x.trim().normalize('NFC') : '';
  const nick = x => /^[\p{L}\p{N}][\p{L}\p{N}_-]{1,23}$/u.test(clean(x, 24)) ? clean(x, 24) : '';
  const names = b => ({ firstName: clean(b.firstName), lastName: clean(b.lastName) });
  const codeOf = x => clean(x).toLowerCase();
  const byId = (list, key) => list.find(x => x.id === key);
  const allowed = (o, req) => o?.students?.enabled && netAllowed(o, clientIp(req));
  const tooMany = (req, res, key, n) => {
    if (!limited('students:' + key + ':' + clientIp(req), n, 60000)) return false;
    fail(res, 429, 'Bitte kurz warten.'); return true;
  };
  function close(token) {
    const s = sessions.get(token);
    if (!s) return;
    sessions.delete(token);
    for (const r of s.streams) r.end('data: logout\n\n');
  }
  function notify(o, revoke = false, affected = null) {
    for (const [code, r] of recoveries) if (r.org === o.id && (revoke || !o.students?.enabled ||
      !byId(o.students.accounts, r.uid) || (r.course && !byId(o.students.courses, r.course)?.members.includes(r.uid)))) recoveries.delete(code);
    for (const [token, s] of sessions) if (s.org === o.id) {
      if (revoke || !o.students.enabled || s.version !== o.students.version || !byId(o.students.accounts, s.uid)) close(token);
      else if (!affected || affected.has(s.uid)) for (const r of s.streams) r.write('data: refresh\n\n');
    }
  }
  function save(o, affected) { konten.flush(); notify(o, false, affected); }
  function peers(o, uid) {
    const ids = new Set([uid]);
    for (const c of o.students.courses) if (c.members.includes(uid)) for (const k of c.members) ids.add(k);
    return ids;
  }
  function settings(req, o) {
    const d = o.students;
    return { enabled: !!d?.enabled, mode: d?.mode || 'id', count: d?.accounts.length || 0, courseCount: d?.courses.length || 0,
      ...(d?.enabled ? { code: d.code, url: app.inviteUrl(req, d.code).replace('#/register/', '#/student/') } : {}) };
  }
  route('PUT', '/api/orgs/:oid/students', auth((req, res, { teacher, params, body }) => {
    const o = konten.orgs[params.oid];
    if (!teacher.admin || !o) return fail(res, 403);
    if (typeof body.enabled !== 'boolean' || !['id', 'email', 'both'].includes(body.mode)) return fail(res, 400);
    const beforePrivacy = app.privacy.fingerprint(o);
    const d = o.students ||= { accounts: [], courses: [], enabled: false };
    if (d.enabled !== body.enabled) d.version = id(16);
    if (body.enabled && (!d.enabled || body.rotate || body.mode !== d.mode)) d.code = id(12);
    if (!body.enabled) delete d.code;
    d.enabled = body.enabled;
    d.mode = body.mode;
    if (beforePrivacy !== app.privacy.fingerprint(o)) app.privacy.publish(o, beforePrivacy);
    save(o);
    konten.note(teacher.name, d.enabled ? 'Lernkonten eingerichtet' : 'Lernkonten deaktiviert', { oid: o.id });
    send(res, 200, settings(req, o));
  }));
  const invitation = (b, req) => all().find(o => allowed(o, req) && o.students.code === codeOf(b.code));
  route('POST', '/api/student/invite', (req, res, { body }) => {
    if (tooMany(req, res, 'invite', 100)) return;
    const o = invitation(body, req);
    if (!o) return fail(res, 404, 'Einladung ungültig oder abgelaufen.');
    send(res, 200, { name: o.name, mode: o.students.mode, privacyUrl: app.privacy.url(o) });
  });
  const cookie = req => parseCookies(req).qzStudent;
  function start(req, res, o, a) {
    close(cookie(req));
    a.active = Date.now();
    konten.flush();
    const token = id(32);
    sessions.set(token, { org: o.id, uid: a.id, issued: Date.now(), version: o.students.version, until: Date.now() + 12 * 3600000, streams: new Set() });
    res.setHeader('Set-Cookie', 'qzStudent=' + token + '; Path=/api/student; HttpOnly; SameSite=Strict; Max-Age=43200' + (isHttps(req) ? '; Secure' : ''));
    send(res, 200, { ok: true });
  }
  // Nur Vergleichswert, kein Versand, kein Klartext in Konten, Listen oder Protokollen.
  const keyOf = x => sign('student-login:' + x);
  const find = key => {
    for (const o of all()) {
      const a = o.students?.accounts.find(x => x.key === key);
      if (a) return { o, a };
    }
    return {};
  };
  const password = b => typeof b.password === 'string' && b.password.length <= 256 ? b.password : '';
  const identifier = x => typeof x === 'string' && x.length <= 120 ? x.trim().toLowerCase() : '';
  route('POST', '/api/student/register', async (req, res, { body }) => {
    if (tooMany(req, res, 'register', 80)) return;
    const initial = invitation(body, req);
    if (!initial) return fail(res, 404, 'Einladung ungültig oder abgelaufen.');
    if (body.terms !== true) return fail(res, 400, 'Bitte akzeptiere die Nutzungsbedingungen.');
    const { firstName, lastName } = names(body), nickname = nick(body.nickname), pw = password(body);
    if (!firstName || !lastName || !nickname) return fail(res, 400, 'Bitte Namen und Nickname prüfen.');
    const mode = initial.students.mode, email = identifier(body.email);
    if ((email && (mode === 'id' || !app.mail.validEmail(email))) || (!email && mode === 'email')) return fail(res, 400, 'Bitte die Anmeldeart prüfen.');
    const weak = app.weakPassword(pw, { firstName, lastName, email });
    if (weak) return fail(res, 400, weak);
    const login = email ? null : id(6), key = keyOf(email || login), salt = id(16);
    const hash = (await scrypt(pw, salt, 64)).toString('hex');
    app.syncTeachers();
    const o = invitation(body, req);
    if (!o || o.id !== initial.id || find(key).a) return fail(res, 409, 'Registrierung nicht möglich. Bitte prüfe deine Angaben.');
    const a = { id: id(16), key, login, firstName, lastName, nickname, salt, hash, terms: app.legal.acceptTerms(), created: Date.now() };
    o.students.accounts.push(a);
    konten.flush();
    start(req, res, o, a);
  });
  route('POST', '/api/student/login', async (req, res, { body }) => {
    if (tooMany(req, res, 'login', 120)) return;
    const key = keyOf(identifier(body.login)), pw = password(body);
    if (limited('student-key:' + key, 10, 60000)) return fail(res, 429, 'Bitte kurz warten.');
    const before = find(key);
    const version = before.o?.students.version;
    const hash = (await scrypt(pw, before.a?.salt || id(16), 64)).toString('hex');
    app.syncTeachers();
    const { o, a } = find(key);
    if (!a || !safeEqual(hash, a.hash) || !allowed(o, req) || version !== o.students.version) return fail(res, 401, 'Anmeldung nicht möglich. Bitte Zugangsdaten prüfen.');
    start(req, res, o, a);
  });
  function current(token, req) {
    const s = sessions.get(token), o = s && konten.orgs[s.org];
    if (s && s.until > Date.now() && allowed(o, req) && s.version === o.students.version) {
      const a = byId(o.students.accounts, s.uid);
      if (a) return { s, o, a };
    }
    close(token);
  }
  const student = fn => (req, res, ctx) => {
    const state = current(cookie(req), req);
    if (!state) return denied(res);
    if (app.privacy.pending(state.o, state.a, state.s.issued) &&
      !['/api/student/me', '/api/student/privacy'].includes(req.url.split('?')[0])) {
      return fail(res, 428, 'Bitte bestätige die Datenschutzhinweise.');
    }
    return fn(req, res, ctx.body, state);
  };
  route('POST', '/api/student/logout', (req, res) => {
    close(cookie(req));
    res.setHeader('Set-Cookie', 'qzStudent=; Path=/api/student; HttpOnly; SameSite=Strict; Max-Age=0');
    send(res, 200, { ok: true });
  });
  route('GET', '/api/student/events', student((req, res, b, { s }) => {
    if (s.streams.size >= 8) return fail(res, 429);
    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', 'X-Accel-Buffering': 'no' });
    s.streams.add(res);
    res.on('close', () => s.streams.delete(res));
    res.write('data: refresh\n\n');
  }));
  setInterval(() => {
    for (const [code, r] of recoveries) if (r.until <= Date.now()) recoveries.delete(code);
    if (!sessions.size) return;
    app.syncTeachers();
    for (const [token, s] of sessions) {
      if (s.until <= Date.now()) close(token);
      else for (const r of s.streams) if (current(token, r.req)) r.write(': ping\n\n');
    }
  }, 15000).unref();
  const profile = a => ({ firstName: a.firstName, lastName: a.lastName, nickname: a.nickname, locked: !!a.locked });
  route('POST', '/api/student/privacy', student((req, res, b, { o, a }) => app.privacy.accept(res, a, o, b)));
  route('GET', '/api/student/me', student((req, res, b, { o, a, s }) => {
    if (app.privacy.pending(o, a, s.issued)) return send(res, 200, { privacyPending: [app.privacy.info(o)] });
    const courses = [];
    for (const c of o.students.courses) {
      if (!o.members[c.owner]) continue;
      if (c.members.includes(a.id)) courses.push({ name: c.name, nicknames: o.students.accounts.filter(x => c.members.includes(x.id)).map(x => x.nickname).sort() });
      else if (c.pending.includes(a.id)) courses.push({ name: c.name, pending: true });
    }
    send(res, 200, { ...profile(a), login: a.login, org: o.name, privacyUrl: app.privacy.url(o), courses });
  }));
  route('PUT', '/api/student/profile', student((req, res, b, { o, a }) => {
    const nickname = nick(b.nickname), n = names(b);
    if (a.locked && (b.firstName !== undefined || b.lastName !== undefined)) return fail(res, 403, 'Der Name ist gesperrt.');
    if (!nickname || (!a.locked && (!n.firstName || !n.lastName))) return fail(res, 400, 'Bitte Namen und Nickname prüfen.');
    if (!a.locked) Object.assign(a, n);
    a.nickname = nickname;
    save(o, peers(o, a.id));
    send(res, 200, { ok: true });
  }));
  // Alte Kurse ohne Frist bleiben geschlossen. Auch nach der Vorschau erneut prüfen.
  const isOpen = c => !!c.code && Number.isSafeInteger(c.joinUntil) && c.joinUntil > Date.now();
  function invitedCourse(o, code) {
    const key = codeOf(code);
    return o.students.courses.find(c => isOpen(c) && c.code === key && o.members[c.owner]);
  }
  route('POST', '/api/student/course', student((req, res, b, { o, a }) => {
    if (tooMany(req, res, 'course:' + a.id, 30)) return;
    const c = invitedCourse(o, b.code);
    if (!c) return fail(res, 404, 'Kurscode ungültig oder abgelaufen.');
    send(res, 200, { name: c.name, joined: c.members.includes(a.id) || c.pending.includes(a.id) });
  }));
  route('POST', '/api/student/join', student((req, res, b, { o, a }) => {
    if (tooMany(req, res, 'join:' + a.id, 12)) return;
    const c = invitedCourse(o, b.code);
    if (!c) return fail(res, 404, 'Kurscode ungültig oder abgelaufen.');
    if (!c.members.includes(a.id) && !c.pending.includes(a.id)) {
      c.pending.push(a.id);
      (c.requested ||= {})[a.id] = Date.now();
    }
    save(o, new Set([a.id]));
    send(res, 200, { ok: true });
  }));
  // Der sichtbare Prüfcode allein reicht nie. Das zweite Geheimnis bleibt ausschließlich
  // im Arbeitsspeicher der Seite, auf der die Anfrage begonnen wurde.
  route('POST', '/api/student/forgot', (req, res, { body }) => {
    if (tooMany(req, res, 'forgot', 40)) return;
    const key = keyOf(identifier(body.login)), { o, a } = find(key);
    const ticket = id(32);
    let code;
    do code = id(5); while (recoveries.has(code));
    if (a && allowed(o, req) && !limited('forgot:' + key, 5, 600000)) {
      recoveries.set(code, { ticket, uid: a.id, org: o.id, version: o.students.version, hash: a.hash, until: Date.now() + 600000 });
    }
    // Gleiche Antwort bei unbekannter Kennung, deaktivierter Organisation und ohne Kurs.
    send(res, 200, { code, ticket });
  });
  route('POST', '/api/student/reset', async (req, res, { body }) => {
    if (tooMany(req, res, 'reset', 80)) return;
    const code = codeOf(body.code), r = recoveries.get(code);
    const ready = () => {
      if (!r?.course || r.until <= Date.now() || recoveries.get(code) !== r || !safeEqual(r.ticket, body.ticket)) return;
      const o = konten.orgs[r.org];
      if (!allowed(o, req) || o.students.version !== r.version || !o.members[r.owner]) return;
      const c = byId(o.students.courses, r.course), a = byId(o.students.accounts, r.uid);
      if (c?.owner === r.owner && c.members.includes(r.uid) && a?.hash === r.hash) return a;
    };
    const a = ready();
    if (!a) return fail(res, 403, 'Freigabe fehlt oder ist abgelaufen.');
    const pw = password(body), weak = app.weakPassword(pw, a);
    if (weak) return fail(res, 400, weak);
    const salt = id(16), hash = (await scrypt(pw, salt, 64)).toString('hex');
    app.syncTeachers();
    if (ready() !== a) return fail(res, 403);
    recoveries.delete(code);
    Object.assign(a, { hash, salt });
    konten.flush();
    for (const [token, s] of sessions) if (s.uid === a.id) close(token);
    send(res, 200, { ok: true });
  });
  route('PUT', '/api/student/password', student(async (req, res, b, { a }) => {
    if (tooMany(req, res, 'password:' + a.id, 5)) return;
    const pw = password(b), weak = app.weakPassword(pw, a);
    if (weak) return fail(res, 400, weak);
    const previous = a.hash, salt = id(16);
    const check = (await scrypt(password({ password: b.current }), a.salt, 64)).toString('hex');
    if (!safeEqual(check, previous)) return fail(res, 403, 'Das bisherige Passwort stimmt nicht.');
    const hash = (await scrypt(pw, salt, 64)).toString('hex');
    app.syncTeachers();
    if (current(cookie(req), req)?.a !== a || previous !== a.hash) return denied(res);
    Object.assign(a, { hash, salt });
    konten.flush();
    for (const [token, s] of sessions) if (s.uid === a.id && token !== cookie(req)) close(token);
    send(res, 200, { ok: true });
  }));
  route('DELETE', '/api/student/me', student(async (req, res, b, { o, a }) => {
    if (tooMany(req, res, 'delete:' + a.id, 5)) return;
    const hash = (await scrypt(password(b), a.salt, 64)).toString('hex');
    app.syncTeachers();
    const fresh = current(cookie(req), req);
    if (fresh?.a !== a || !safeEqual(hash, a.hash)) return fail(res, 403);
    const affected = peers(o, a.id);
    o.students.accounts = o.students.accounts.filter(x => x !== a);
    for (const c of o.students.courses) {
      delete c.requested?.[a.id];
      for (const k of ['members', 'pending']) c[k] = c[k].filter(x => x !== a.id);
    }
    save(o, affected);
    send(res, 200, { ok: true });
  }));
  // Nur die tatsächliche Kursleitung darf lesen oder ändern. Auch ein Admin braucht Mitgliedschaft.
  const member = fn => auth((req, res, { teacher, params, body }) => {
    const o = konten.orgs[params.oid];
    if (!o?.students?.enabled || !o.members[teacher.id]) return fail(res, 404);
    fn(res, o, teacher.id, body, req);
  });
  route('GET', '/api/orgs/:oid/courses', member((res, o, tid, body, req) => {
    const roster = ids => o.students.accounts.filter(a => ids.includes(a.id)).map(a => ({ id: a.id, ...profile(a) }));
    send(res, 200, { now: Date.now(), courses: o.students.courses.filter(c => c.owner === tid).map(c => ({
      id: c.id, name: c.name,
      ...(isOpen(c) ? { joinUntil: c.joinUntil, code: c.code, url: app.inviteUrl(req, c.code).replace('#/register/', '#/course/') } : {}),
      members: roster(c.members), pending: roster(c.pending)
    })) });
  }));
  route('POST', '/api/orgs/:oid/courses', member((res, o, tid, b) => {
    const affected = new Set();
    const list = o.students.courses, name = clean(b.name, 80);
    if (b.action === 'create' && name) {
      list.push({ name, active: Date.now(), requested: {}, id: id(12), owner: tid, pending: [], members: [] });
    } else {
      const c = byId(list, b.course);
      if (!c || c.owner !== tid) return fail(res, 404);
      for (const uid of [...c.members, ...c.pending]) affected.add(uid);
      if (b.action === 'delete') list.splice(list.indexOf(c), 1);
      else if (b.action === 'rotate') {
        if (![1, 12, 24, 168].includes(b.hours)) return fail(res, 400, 'Ungültige Beitrittsdauer.');
        c.code = id(5);
        c.joinUntil = Date.now() + b.hours * 3600000;
      } else if (b.action === 'close') {
        delete c.code;
        delete c.joinUntil;
      }
      else if (b.action === 'rename' && name) c.name = name;
      else {
        const a = byId(o.students.accounts, b.student);
        if (!a) return fail(res, 404);
        if (b.action === 'recovery' && c.members.includes(a.id)) {
          if (limited('course-recovery:' + tid, 30, 60000)) return fail(res, 429, 'Bitte kurz warten.');
          const r = recoveries.get(codeOf(b.code));
          if (!r || r.course || r.org !== o.id || r.uid !== a.id || r.hash !== a.hash || r.version !== o.students.version || r.until <= Date.now()) {
            return fail(res, 400, 'Prüfcode ungültig oder abgelaufen.');
          }
          r.course = c.id;
          r.owner = tid;
          konten.note(app.teachers()[tid].name, 'Passwortänderung für ein Lernkonto freigegeben', { oid: o.id });
          return send(res, 200, { ok: true });
        }
        if (b.action === 'approve' && c.pending.includes(a.id)) {
          c.pending.splice(c.pending.indexOf(a.id), 1);
          delete c.requested?.[a.id];
          c.members.push(a.id);
        } else if (b.action === 'remove' && (c.pending.includes(a.id) || c.members.includes(a.id))) {
          delete c.requested?.[a.id];
          for (const k of ['members', 'pending']) c[k] = c[k].filter(x => x !== a.id);
        } else if (b.action === 'correct' && c.members.includes(a.id)) {
          const n = names(b);
          if (!n.firstName || !n.lastName) return fail(res, 400);
          Object.assign(a, n, { locked: true, correctedBy: tid, correctedAt: Date.now() });
        } else return fail(res, 403);
      }
      c.active = Date.now();
    }
    save(o, affected);
    send(res, 200, { ok: true });
  }));
  return { settings, notify };
};
