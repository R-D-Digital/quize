'use strict';
/*
 * Präsentationen mit anderen Lehrkräften teilen.
 *
 * - „Kopie schicken“: Die Empfängerin bekommt den Stand von jetzt (Schnappschuss). Sie sieht ihn in ihrer
 *   Übersicht unter der Glocke und übernimmt ihn in die eigene Sammlung oder verwirft ihn.
 * - „Gemeinsam bearbeiten“: Es gibt nur eine Präsentation – im Konto der Erstellerin. Wer die Einladung annimmt,
 *   sieht sie in der eigenen Übersicht und kann darin arbeiten und sie präsentieren (Sitzungen und Ergebnisse
 *   gehören der Person, die startet). Löscht die Erstellerin die Präsentation, ist sie für alle weg; vorher kann
 *   sich jede:r eine Kopie in die eigene Sammlung holen.
 *
 * Wer etwas bekommt, sieht es unter der Glocke in der Übersicht und erhält eine E-Mail (falls der Versand eingerichtet ist).
 * Mit „Übernehmen“ oder „Verwerfen“ ist die Benachrichtigung weg.
 *
 * Isolierte Konten (siehe server.js, canTeam): erscheinen nirgends und sehen niemanden; Einladungen und Zusammenarbeit
 * mit ihnen ruhen (werden beim Lesen ausgeblendet, nicht gelöscht) – nach Aufheben der Isolierung sind sie wieder da.
 *
 * Daten: data/invites/invites.json – [{ id, kind: 'copy'|'collab', from, to, sid, title, at, accepted?, survey? }]
 * (Ordner wird beim Aufräumen nicht mehr benutzter Bilder mit durchsucht, damit Schnappschüsse ihre Bilder behalten.)
 */
const fs = require('fs');
const path = require('path');

const MAX_PER_SURVEY = 50; // Einladungen/Mitglieder je Präsentation
const MAX_PENDING_COPIES = 50; // offene Kopien je Empfänger:in

module.exports = function teamShare(app) {
  const { DATA, route, auth, send, str, id, limited, readJson, writeJson, loadSurveys, saveSurveys, cleanSurvey, scored, nameParts, canTeam } = app;
  const DIR = path.join(DATA, 'invites');
  fs.mkdirSync(DIR, { recursive: true });
  const FILE = path.join(DIR, 'invites.json');
  const load = () => readJson(FILE, [], { backup: true });
  const save = (list) => writeJson(FILE, list, { backup: true });
  const teacher = (tid) => app.teachers()[tid] || null;
  /** Nur Einträge zwischen Konten, die zusammenarbeiten dürfen (nicht isoliert) – zum Lesen, nie zum Speichern */
  // Gesperrte Präsentationen (moderation.js): offene Einladungen ruhen, bis die Sperre aufgehoben ist
  const live = () => load().filter((e) => canTeam(teacher(e.from), teacher(e.to)) && (e.accepted || !app.deckBlocked(e.sid)));
  const fullName = (t) => { if (!t) return 'Unbekannt'; const n = nameParts(t); return `${n.firstName} ${n.lastName}`.trim() || t.email || 'Ohne Namen'; };
  const summary = (s) => ({
    count: s.questions.length, slides: s.questions.filter((q) => q.type === 'content' || q.type === 'video').length,
    types: [...new Set(s.questions.map((q) => q.type))], quiz: s.questions.some((q) => scored(q)), first: s.questions[0] || null, theme: s.theme || 'violett', ...(s.levels ? { levels: [0, 1, 2, 3].map((l) => s.questions.filter((q) => q.lvl === l).length), levelQs: [0, 1, 2, 3].map((l) => s.questions.filter((q) => q.lvl === l && q.type !== 'content' && q.type !== 'video').length) } : {}),
  });

  /** Gemeinsam bearbeiten: wem gehört die Präsentation, an der tid mitarbeitet? (sonst null) */
  function collabOwner(tid, sid) {
    const e = live().find((x) => x.kind === 'collab' && x.accepted && x.to === tid && x.sid === sid);
    return e && teacher(e.from) && loadSurveys(e.from)[sid] ? e.from : null;
  }
  /** Präsentationen anderer, an denen tid mitarbeitet – für die Übersicht */
  function sharedWith(tid) {
    const out = [];
    for (const e of live()) {
      if (e.kind !== 'collab' || !e.accepted || e.to !== tid) continue;
      const s = teacher(e.from) && loadSurveys(e.from)[e.sid];
      if (s && !s.folder) out.push({ s, by: fullName(teacher(e.from)) });
    }
    return out;
  }
  /** Anzahl Mitarbeitender je eigener Präsentation */
  function memberCounts(tid) {
    const m = {};
    for (const e of live()) if (e.kind === 'collab' && e.accepted && e.from === tid) m[e.sid] = (m[e.sid] || 0) + 1;
    return m;
  }
  /** Für den Editor: wer arbeitet mit? */
  function accessInfo(viewer, owner, sid) {
    if (viewer !== owner) return { shared: true, ownerName: fullName(teacher(owner)) };
    const n = live().filter((e) => e.kind === 'collab' && e.accepted && e.from === owner && e.sid === sid).length;
    return { shared: false, members: n };
  }
  /** Präsentation gelöscht → gemeinsame Bearbeitung endet (geschickte Kopien bleiben, sie sind Schnappschüsse) */
  function removeSurvey(owner, sid) {
    const list = load();
    const keep = list.filter((e) => !(e.kind === 'collab' && e.from === owner && e.sid === sid));
    if (keep.length !== list.length) save(keep);
  }
  /** Über einen Link „gemeinsam bearbeiten“ beitreten (offene Einladung wird dabei angenommen); false = Grenze erreicht */
  function join(from, to, sid, title) {
    if (!canTeam(teacher(from), teacher(to))) return false;
    const list = load();
    const e = list.find((x) => x.kind === 'collab' && x.from === from && x.to === to && x.sid === sid);
    if (e) { if (!e.accepted) { e.accepted = true; e.acceptedAt = Date.now(); save(list); } return true; }
    if (list.filter((x) => x.from === from && x.sid === sid).length >= MAX_PER_SURVEY) return false;
    list.push({ id: id(8), kind: 'collab', from, to, sid, title, at: Date.now(), accepted: true, acceptedAt: Date.now(), via: 'link' });
    save(list);
    return true;
  }
  function removeTeacher(tid) {
    const list = load();
    const keep = list.filter((e) => e.from !== tid && e.to !== tid);
    if (keep.length !== list.length) save(keep);
  }

  // Kolleg:innen zum Auswählen (nur Name)
  route('GET', '/api/colleagues', auth((req, res, { teacher: me }) => {
    const all = Object.values(app.teachers()).filter((t) => t.id !== me.id && canTeam(me, t)); // isoliert: niemand
    const names = all.map((t) => ({ id: t.id, name: fullName(t) }));
    // gleiche Namen unterscheidbar machen
    const dup = new Set(names.map((n) => n.name).filter((n, i, a) => a.indexOf(n) !== i));
    send(res, 200, names.map((n) => (dup.has(n.name) ? { ...n, name: `${n.name} (${String(app.teachers()[n.id].email || '').replace(/^(.).*@/, '$1…@')})` } : n))
      .sort((a, b) => a.name.localeCompare(b.name, 'de')));
  }));

  /** Hinweis per E-Mail, nacheinander im Hintergrund: Das Teilen wartet nicht darauf und scheitert nicht daran */
  async function notify(me, entries, base) {
    if (!app.mail.configured()) return;
    for (const e of entries) {
      const t = teacher(e.to);
      if (!t || !app.mail.validEmail(t.email) || limited(`sharemail:${me.id}:${t.id}`, 10, 3600e3)) continue;
      const title = String(e.title || '').replace(/\*\*|__|\$/g, '').replace(/\s+/g, ' ').trim().slice(0, 100) || 'Ohne Titel';
      try {
        await app.mail.send({
          to: t.email,
          subject: `QuizE: ${fullName(me)} hat „${title}“ mit dir geteilt`,
          title: 'Mit dir geteilt',
          text: `Hallo ${nameParts(t).firstName},\n\n${fullName(me)} ${e.kind === 'collab' ? `möchte die Präsentation „${title}“ gemeinsam mit dir bearbeiten.` : `hat dir eine Kopie der Präsentation „${title}“ geschickt.`} Sieh sie dir an und entscheide, ob du sie übernimmst.`,
          action: { label: 'Präsentation ansehen', url: `${base}#/invite/${e.id}` },
          footer: 'Du findest sie auch in deiner Übersicht unter der Glocke.',
        });
      } catch (err) { console.warn('[QuizE] Hinweis auf geteilte Präsentation nicht gesendet:', err.message); }
    }
  }

  // Teilen (nur die Erstellerin)
  route('POST', '/api/surveys/:id/share', auth((req, res, { teacher: me, params, body }) => {
    const s = loadSurveys(me.id)[params.id];
    if (!s) return send(res, 404, { error: 'Präsentation nicht gefunden' });
    if (app.deckBlocked(s.id)) return send(res, 403, { error: 'Diese Präsentation ist gesperrt. Den Grund siehst du im Editor.' });
    if (s.folder) return send(res, 400, { error: 'Präsentationen aus Gruppenordnern lassen sich nicht teilen – erst in die eigenen Präsentationen kopieren.' });
    const kind = body.kind === 'collab' ? 'collab' : 'copy';
    const to = [...new Set((Array.isArray(body.to) ? body.to : []).map((x) => str(x, 40)))].filter((t) => t !== me.id && canTeam(me, teacher(t))).slice(0, 30);
    if (!to.length) return send(res, 400, { error: 'Bitte mindestens eine ‹Lehrkraft:Konto› auswählen.' });
    if (limited('teamshare:' + me.id, 120, 3600e3)) return send(res, 429, { error: 'Zu viele Freigaben in kurzer Zeit.' });
    const list = load();
    if (list.filter((e) => e.from === me.id && e.sid === s.id).length + to.length > MAX_PER_SURVEY) return send(res, 400, { error: 'Mit zu vielen Personen geteilt.' });
    const added = [];
    for (const t of to) {
      if (kind === 'collab') {
        if (list.some((e) => e.kind === 'collab' && e.from === me.id && e.to === t && e.sid === s.id)) continue; // schon eingeladen / dabei
        list.push({ id: id(8), kind, from: me.id, to: t, sid: s.id, title: s.title, at: Date.now() });
      } else {
        if (list.filter((e) => e.kind === 'copy' && e.to === t).length >= MAX_PENDING_COPIES) continue;
        list.push({ id: id(8), kind, from: me.id, to: t, sid: s.id, title: s.title, at: Date.now(), survey: cleanSurvey(s) });
      }
      added.push(list[list.length - 1]);
    }
    save(list);
    send(res, 200, { added: added.length });
    notify(me, added, app.teacherUrl(req));
  }));
  // Wer hat Zugriff / wem wurde geschickt? (Erstellerin)
  route('GET', '/api/surveys/:id/share', auth((req, res, { teacher: me, params }) => {
    if (!loadSurveys(me.id)[params.id]) return send(res, 404, { error: 'Präsentation nicht gefunden' });
    send(res, 200, live().filter((e) => e.from === me.id && e.sid === params.id)
      .map((e) => ({ id: e.id, kind: e.kind, to: e.to, name: fullName(teacher(e.to)), accepted: !!e.accepted, at: e.at })));
  }));

  // Eingang: mit mir geteilt, noch nicht übernommen
  route('GET', '/api/invites', auth((req, res, { teacher: me }) => {
    const out = [];
    for (const e of live()) {
      if (e.to !== me.id || e.accepted) continue;
      const s = e.kind === 'copy' ? e.survey : teacher(e.from) && loadSurveys(e.from)[e.sid];
      if (!s) continue; // gemeinsame Präsentation inzwischen gelöscht
      out.push({ id: e.id, kind: e.kind, from: fullName(teacher(e.from)), title: s.title || e.title, at: e.at, ...summary(s) });
    }
    send(res, 200, out.sort((a, b) => b.at - a.at));
  }));
  // Ansehen vor der Entscheidung: alle Folien und Fragen
  route('GET', '/api/invites/:id', auth((req, res, { teacher: me, params }) => {
    const e = live().find((x) => x.id === params.id && x.to === me.id && !x.accepted);
    const s = e && (e.kind === 'copy' ? e.survey : teacher(e.from) && loadSurveys(e.from)[e.sid]);
    if (!s) return send(res, 404, { error: 'Diese Präsentation ist nicht mehr für dich freigegeben.' });
    send(res, 200, { id: e.id, kind: e.kind, from: fullName(teacher(e.from)), at: e.at, ...cleanSurvey(s), title: s.title || e.title });
  }));
  // Übernehmen: Kopie → eigene Präsentation; gemeinsam → erscheint in der eigenen Übersicht
  route('POST', '/api/invites/:id/accept', auth((req, res, { teacher: me, params }) => {
    const list = load();
    const e = list.find((x) => x.id === params.id && x.to === me.id);
    if (!e || !canTeam(me, teacher(e.from)) || app.deckBlocked(e.sid)) return send(res, 404, { error: 'Nicht mehr vorhanden' });
    if (e.kind === 'collab') {
      if (!(teacher(e.from) && loadSurveys(e.from)[e.sid])) { save(list.filter((x) => x !== e)); return send(res, 404, { error: 'Die Präsentation wurde inzwischen gelöscht.' }); }
      e.accepted = true; e.acceptedAt = Date.now();
      save(list);
      return send(res, 200, { surveyId: e.sid, kind: 'collab' });
    }
    const all = loadSurveys(me.id);
    if (Object.keys(all).length >= 500) return send(res, 400, { error: 'Zu viele Präsentationen.' });
    const now = Date.now();
    const s = { ...cleanSurvey(e.survey), id: id(6), createdAt: now, updatedAt: now };
    all[s.id] = s;
    saveSurveys(me.id, all);
    save(list.filter((x) => x !== e));
    send(res, 200, { surveyId: s.id, kind: 'copy' });
  }));
  // Verwerfen (Empfänger:in), Zusammenarbeit verlassen (Mitarbeitende) oder Zugriff entziehen (Erstellerin)
  route('DELETE', '/api/invites/:id', auth((req, res, { teacher: me, params }) => {
    const list = load();
    const e = list.find((x) => x.id === params.id && (x.to === me.id || x.from === me.id));
    if (!e) return send(res, 404, { error: 'Nicht mehr vorhanden' });
    save(list.filter((x) => x !== e));
    send(res, 200, { ok: true });
  }));
  // Mitarbeitende: gemeinsame Präsentation verlassen (über die Präsentation statt über die Einladung)
  route('POST', '/api/surveys/:id/leave', auth((req, res, { teacher: me, params }) => {
    const list = load();
    const keep = list.filter((x) => !(x.kind === 'collab' && x.to === me.id && x.sid === params.id));
    if (keep.length === list.length) return send(res, 404, { error: 'Nicht gefunden' });
    save(keep);
    send(res, 200, { ok: true });
  }));

  /** Offene Einladungen an tid mit ihrem Inhalt (localorgs.js) */
  const pending = (tid) => live().filter((e) => e.to === tid && !e.accepted)
    .map((e) => ({ id: e.id, survey: e.kind === 'copy' ? e.survey : teacher(e.from) && loadSurveys(e.from)[e.sid] })).filter((x) => x.survey);
  /** Wer arbeitet an den Präsentationen von tid mit? → Map(sid → [Konten]) */
  function membersOf(tid) {
    const m = new Map();
    for (const e of live()) if (e.kind === 'collab' && e.accepted && e.from === tid) m.set(e.sid, [...(m.get(e.sid) || []), e.to]);
    return m;
  }
  return { pending, membersOf, collabOwner, sharedWith, memberCounts, accessInfo, removeSurvey, removeTeacher, join, fullName };
};
