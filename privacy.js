'use strict';
// Die Fristen betreffen nur Daten, die genau einer Organisation gehören.
const { createHash } = require('node:crypto');
const DAY = 86400000;
const limits = { schoolAddress: 300, privacyContact: 300, authority: 500, legalBasis: 2000, privacyExtra: 8000 };
const defaults = { accountDays: 0, courseDays: 0, requestDays: 0 };
const fields = o => ({ ...defaults, ...o.privacy });
const digest = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const days = n => n ? (n === 1 ? '1 Tag' : n + ' Tage') : 'keine automatische Löschung';
function clean(body, o) {
  const values = fields(o);
  for (const k of Object.keys(defaults)) if (Object.hasOwn(body, k)) {
    const n = body[k];
    if (!Number.isInteger(n) || n < 0 || n > 3650) return null;
    values[k] = n;
  }
  for (const [k, max] of Object.entries(limits)) {
    const s = body[k] ?? values[k] ?? '';
    if (typeof s !== 'string' || s.length > max) return null;
    values[k] = s.replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, '').trim();
  }
  return values;
}
function purge(o, now = Date.now()) {
  const d = o.students;
  if (!d || !o.privacy) return false;
  const { accountDays, courseDays, requestDays } = o.privacy;
  const expired = (n, t) => !!n && !!t && t + n * DAY <= now;
  const deleted = new Set(d.accounts.filter(a => expired(accountDays, a.active || a.created)).map(a => a.id));
  const before = d.courses.length;
  d.accounts = d.accounts.filter(a => !deleted.has(a.id));
  d.courses = d.courses.filter(c => !expired(courseDays, c.active));
  let changed = deleted.size > 0 || before !== d.courses.length;
  for (const c of d.courses) {
    c.members = c.members.filter(uid => !deleted.has(uid));
    c.pending = c.pending.filter(uid => {
      if (!deleted.has(uid) && !expired(requestDays, c.requested?.[uid])) return true;
      delete c.requested?.[uid];
      changed = true;
      return false;
    });
  }
  return changed;
}

module.exports = function privacy(app, { keepOf, typeOf, managed }) {
  const { legal, konten, route, auth, send } = app;
  const all = () => Object.values(konten.orgs);
  const scope = o => ({
    ...fields(o), name: o.name, kind: typeOf(o), keep: keepOf(o), local: !!o.local,
    errors: !o.noErrors, enabled: !!o.students?.enabled, mode: o.students?.mode || 'id',
  });
  const fingerprint = o => digest([scope(o), legal.privacySource(o.privacy)]);
  function publish(o, before) {
    const hash = fingerprint(o);
    if (before === hash && o.notice?.hash === hash) return false;
    // Bei einer zweiten Änderung darf eine bereits offene Bestätigung nicht verschwinden.
    // Es genügt die zeitliche Folge seit der ältesten noch gültigen Anmeldung (12 h).
    const at = Date.now(), old = o.notice;
    const history = old ? [...(old.history || []), old.at] : [];
    while (history.length > 1 && history[1] < at - DAY) history.shift();
    o.notice = { hash, at, history, version: app.id(16) };
    delete o.privacyBase;
    return true;
  }
  // Auch eine neue Vorlage, geänderte geerbte Angaben oder eine neue Servergrenze zählen.
  function sync() {
    let changed = false;
    for (const o of all()) {
      const current = fingerprint(o);
      if ((o.notice?.hash || o.privacyBase) === current) continue;
      if (!o.notice && !o.privacyBase) o.privacyBase = current;
      else publish(o);
      changed = true;
    }
    if (changed) konten.flush();
  }
  const url = o => '/datenschutz?org=' + encodeURIComponent(o.id);
  const info = o => ({ id: o.id, name: o.name, url: url(o), version: o.notice?.version || '', at: o.notice?.at || 0 });
  function pending(o, account, issued) {
    const n = o.notice, accepted = account.privacyAccepted?.[o.id];
    if (!n || accepted?.version === n.version) return false;
    return n.at <= issued || n.history?.some(at => at <= issued && at > (accepted?.at || 0));
  }
  const missing = (teacher, issued) => all().filter(o => o.members[teacher.id] && pending(o, teacher, issued)).map(info);
  function accept(res, account, o, b) {
    if (!o?.notice || b.id !== o.id || b.version !== o.notice.version) {
      return send(res, 409, { error: 'Der Text hat sich geändert. Bitte die Seite neu laden.' });
    }
    (account.privacyAccepted ||= {})[o.id] = { version: b.version, at: Date.now() };
    konten.flush();
    send(res, 200, { ok: true });
  }
  route('POST', '/api/me/privacy', auth((req, res, { teacher, body }) => {
    const o = konten.orgs[body.id];
    if (!o?.members?.[teacher.id]) return send(res, 404, { error: 'Organisation nicht gefunden.' });
    accept(res, teacher, o, body);
  }));
  function render(o) {
    const v = scope(o);
    const mode = { id: 'Kennung und Passwort', email: 'E-Mail und Passwort', both: 'Kennung oder E-Mail und Passwort' }[v.mode];
    const summary = [
      ['Ergebnisse und beendete Tabellen-Spiele', v.keep ? days(v.keep) + ' nach Ende, bei mehreren Organisationen gilt die kürzeste Frist' : 'sofortige Löschung beim Ende'],
      ['Fehlerheft', v.errors ? 'zulässig, wenn keine weitere Organisation es ausschließt' : 'deaktiviert'],
      ['Präsentationen und Ergebnisse', v.local ? 'Speicherung auf den Geräten der Mitglieder' : 'Serverbetrieb, bei weiterer lokaler Mitgliedschaft gilt die Gerätespeicherung'],
      ['Lernkonten', v.enabled ? 'aktiviert. Neue Konten verwenden ' + mode : 'Anmeldung und Registrierung deaktiviert'],
      ['Lernkonten nach letzter Anmeldung', days(v.accountDays)],
      ['Kurse nach letzter Bearbeitung oder Aufnahme', days(v.courseDays)],
      ['Offene Kursanfragen ab Eingang', days(v.requestDays)],
    ];
    const card = '<div class="card"><h2>Datenschutz für {{schoolName}}</h2><ul>' +
      summary.map(([k, s]) => '<li><strong>' + k + '</strong> – ' + s + '</li>').join('') +
      '</ul><p>Beim Löschen eines Kurses entfallen seine Mitgliedschaften und Anfragen. Ein Lernkonto wird dadurch nicht gelöscht. Beim Löschen des Kontos entfallen alle seine Kurszuordnungen. Die Prüfung läuft beim Serverstart und alle zehn Minuten, auch bei abgeschaltetem Zugang.</p>' +
      '<p>QuizE speichert für die Bestätigung dieser Hinweise die Fassung und den Zeitpunkt im Konto. Mit der Bestätigung erteilst du keine zusätzliche Einwilligung.</p>' +
      (o.notice ? '<p>Fassung vom ' + new Date(o.notice.at).toLocaleString('de-DE', { timeZone: 'Europe/Berlin' }) + ' · ' + o.notice.version.slice(0, 8) + '</p>' : '') + '</div>';
    return legal.organizationPage(v, card);
  }
  function serve(req, res, oid) {
    const o = konten.orgs[oid];
    if (!o || !Object.hasOwn(konten.orgs, oid)) return send(res, 404, { error: 'Organisation nicht gefunden.' });
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'private, no-store', 'X-Privacy-Version': o.notice?.version || '', 'Access-Control-Expose-Headers': 'X-Privacy-Version' });
    res.end(req.method === 'HEAD' ? undefined : render(o));
  }
  let notify;
  function sweep() {
    app.syncTeachers();
    const changed = all().filter(o => purge(o));
    if (changed.length) konten.flush();
    for (const o of changed) notify(o);
  }
  function start(fn) {
    notify = fn;
    sync();
    sweep();
    setInterval(() => {
      try { sweep(); } catch (e) { console.error('Löschfristen:', e.message); }
    }, 600000).unref();
  }
  route('PUT', '/api/orgs/:oid/privacy', auth((req, res, { teacher, params, body }) => {
    const o = managed(res, teacher, params.oid);
    if (!o) return;
    const values = clean(body, o);
    if (!values) return send(res, 400, { error: 'Ungültige Angabe.' });
    if (body.version !== (o.notice?.version || '')) return send(res, 409, { error: 'Der Text hat sich geändert. Bitte die Seite neu laden.' });
    const before = fingerprint(o);
    o.privacy = values;
    if (publish(o, before)) {
      const now = Date.now();
      for (const c of o.students?.courses || []) {
        c.active ||= now;
        c.requested ||= {};
        for (const uid of c.pending) c.requested[uid] ||= now;
      }
      const changed = purge(o, now);
      konten.flush();
      if (changed) notify(o);
      konten.note(teacher.name, 'Datenschutzhinweise aktualisiert', { oid: o.id });
    }
    send(res, 200, { ...info(o), ...fields(o) });
  }), { limit: 65536 });
  return { info, fields, sync, start, serve, missing, pending, accept, fingerprint, publish, url };
};
module.exports.purge = purge;
