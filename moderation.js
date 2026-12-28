'use strict';
/*
 * Bildrechte und Sperren.
 *
 * - Erklärung zu den Bildrechten: Vor dem ersten eigenen Bild bestätigt jede Lehrkraft einmal, dass sie für ihre Bilder
 *   verantwortlich ist. Am Konto steht imageRights: { v, at } (Fassung und Zeitpunkt). Ändert sich der Text, bekommt er hier
 *   eine neue Fassung und in public/teacher.js (IMAGE_RIGHTS) denselben Wortlaut; dann fragt QuizE alle noch einmal.
 *   Frühere Fassungen bleiben stehen, damit sich nachlesen lässt, was bestätigt wurde.
 * - Sperren (nur Admins): einzelne Bilder oder ganze Präsentationen, mit Grund und jederzeit aufhebbar.
 *   Daten: data/sperren.json – { images: { name: { at, by, reason } }, decks: { surveyId: { at, by, reason, title } } }
 */
const fs = require('fs');
const path = require('path');

const RIGHTS = [
  { v: 1, from: '2026-12-21', text: 'Ich bin für die Bilder in meinen Präsentationen selbst verantwortlich. Ich verwende nur Bilder, die ich für den jeweiligen Zweck nutzen darf: eigene, frei lizenzierte, mit Erlaubnis oder im gesetzlich erlaubten Rahmen ‹des Unterrichts›. Nötige Quellen gebe ich an. Bilder mit erkennbaren Personen verwende ich nur, wenn ich das darf.' },
];
const RIGHTS_V = RIGHTS[RIGHTS.length - 1].v;

function moderation(app) {
  const { DATA, MEDIA, MEDIA_RE, route, auth, adminOnly, send, str, konten, loadSurveys, readJson, writeJson, saveTeachers } = app;
  const FILE = path.join(DATA, 'sperren.json');
  const data = { images: {}, decks: {}, ...readJson(FILE, {}, { backup: true }) };
  const save = () => writeJson(FILE, data, { backup: true });
  const has = (o, k) => (typeof k === 'string' && Object.hasOwn(o, k) ? o[k] : null);
  const imageBlocked = (name) => has(data.images, name);
  const deckBlocked = (sid) => has(data.decks, sid);

  const imagesOf = (s) => {
    const out = new Set();
    for (const q of s.questions || []) for (const x of [q.image, q.image2, q.bg, ...(q.optionImages || [])]) if (typeof x === 'string' && MEDIA_RE.test(x)) out.add(x);
    return [...out];
  };
  /** Alle Präsentationen, für die test(s) stimmt. Unlesbare Konten werden übersprungen. */
  function decks(test) {
    const out = [];
    for (const t of Object.values(app.teachers())) {
      let all;
      try { all = loadSurveys(t.id); } catch { continue; }
      for (const s of Object.values(all)) if (test(s)) out.push({ t, s });
    }
    return out;
  }
  const row = ({ t, s }) => ({ id: s.id, title: s.title, teacher: app.fullName(t), email: t.email, ...(s.group ? { group: s.group } : {}), count: s.questions.length, blocked: deckBlocked(s.id) });

  /** Gemeldete Adresse, Sitzungscode oder Kurzlink → betroffene Präsentationen (und das Bild selbst) */
  function find(q) {
    const image = (/(?:^|\/media\/)([a-f0-9]{24}\.[a-z]+)(?:$|[?#\s])/.exec(q) || [])[1];
    if (image && MEDIA_RE.test(image)) return { image, list: decks((s) => imagesOf(s).includes(image)) };
    const code = (/(?:^|[/=])(\d{6})(?:$|[?&#\s])/.exec(q) || [])[1];
    if (code) { const ids = app.decksOfCode(code); return { list: decks((s) => ids.includes(s.id)) }; }
    const link = (/\/i\/([A-Za-z0-9]{8})(?:$|[?#\s])/.exec(q) || /^([A-Za-z0-9]{8})$/.exec(q) || [])[1];
    const share = link && app.readShare(link);
    if (share) return { list: decks((s) => s.id === share.sid) };
    const sid = (/#\/edit\/([\w-]+)/.exec(q) || /^([\w-]{6,24})$/.exec(q) || [])[1];
    return { list: sid ? decks((s) => s.id === sid) : [] };
  }
  /** Sperrliste; Einträge gelöschter Präsentationen fallen dabei weg */
  function overview() {
    const all = decks((s) => deckBlocked(s.id) || imagesOf(s).some(imageBlocked));
    return {
      decks: Object.keys(data.decks).map((id) => all.find((x) => x.s.id === id)).filter(Boolean).map(row).sort((a, b) => b.blocked.at - a.blocked.at),
      images: Object.entries(data.images).map(([id, b]) => ({ id, blocked: b, used: all.filter((x) => imagesOf(x.s).includes(id)).map((x) => ({ title: x.s.title, teacher: app.fullName(x.t) })) })).sort((a, b) => b.blocked.at - a.blocked.at),
    };
  }
  /** Das Bild und alle daraus zugeschnittenen Fassungen (cropMedia bettet das Original in ein SVG ein) */
  function versions(name) {
    const out = [name];
    let raw;
    try { raw = fs.readFileSync(path.join(MEDIA, name)).toString('base64'); } catch { return out; }
    for (const f of fs.readdirSync(MEDIA)) if (f !== name && f.endsWith('.svg') && fs.readFileSync(path.join(MEDIA, f), 'latin1').includes(raw)) out.push(f);
    return out;
  }

  route('POST', '/api/me/image-rights', auth((req, res, { teacher, body }) => {
    if (body.v !== RIGHTS_V) return send(res, 409, { error: 'Der Text hat sich geändert. Bitte die Seite neu laden.' });
    teacher.imageRights = { v: RIGHTS_V, at: Date.now() };
    saveTeachers();
    send(res, 200, { imageRights: teacher.imageRights });
  }));

  route('GET', '/api/admin/blocks', adminOnly((req, res) => send(res, 200, overview())));
  route('POST', '/api/admin/blocks/find', adminOnly((req, res, { body }) => {
    const q = str(body.q, 500).trim();
    if (!q) return send(res, 400, { error: 'Bitte einen Link oder Code eingeben.' });
    const { image, list } = find(q);
    send(res, 200, { decks: list.map(row), ...(image && (list.length || fs.existsSync(path.join(MEDIA, image))) ? { image: { id: image, blocked: imageBlocked(image) } } : {}) });
  }));
  // Gemeldete Präsentation ansehen: ohne die privaten Notizen, mit Eintrag im Protokoll
  route('GET', '/api/admin/decks/:id', adminOnly((req, res, { teacher, params }) => {
    const x = decks((s) => s.id === params.id)[0];
    if (!x) return send(res, 404, { error: 'Präsentation nicht gefunden' });
    konten.note(teacher.name, `Präsentation „${x.s.title}“ von ${app.fullName(x.t)} zur Prüfung angesehen`, { tid: x.t.id });
    send(res, 200, { ...row(x), theme: x.s.theme, design: x.s.design, questions: x.s.questions.map(({ notes, ...q }) => q), images: imagesOf(x.s).map((id) => ({ id, blocked: imageBlocked(id) })) });
  }));
  route('PUT', '/api/admin/blocks', adminOnly((req, res, { teacher, body }) => {
    const deck = body.kind === 'deck', id = str(body.id, 40), on = body.blocked === true, reason = str(body.reason, 300).trim();
    if (!deck && !MEDIA_RE.test(id)) return send(res, 400, { error: 'Unbekanntes Bild.' });
    if (on && !reason) return send(res, 400, { error: 'Bitte einen Grund angeben.' });
    const list = deck ? data.decks : data.images;
    if (!on) {
      const old = has(list, id);
      if (!old) return send(res, 404, { error: 'Diese Sperre gibt es nicht mehr.' });
      delete list[id];
      if (!deck) for (const [k, b] of Object.entries(data.images)) if (b.of === id) delete data.images[k];
      save();
      konten.note(teacher.name, deck ? `Präsentation „${old.title}“ freigegeben` : `Bild ${id} freigegeben`, deck && old.tid ? { tid: old.tid } : {});
      return send(res, 200, overview());
    }
    const entry = { at: Date.now(), by: teacher.name, reason };
    if (deck) {
      const x = decks((s) => s.id === id)[0];
      if (!x) return send(res, 404, { error: 'Präsentation nicht gefunden' });
      list[id] = { ...entry, title: x.s.title, tid: x.t.id };
      save();
      app.endDeck(id);
      konten.note(teacher.name, `Präsentation „${x.s.title}“ von ${app.fullName(x.t)} gesperrt: ${reason}`, { tid: x.t.id });
    } else {
      if (!fs.existsSync(path.join(MEDIA, id))) return send(res, 404, { error: 'Bild nicht gefunden.' });
      for (const name of versions(id)) if (name === id || !list[name]) list[name] = { ...entry, ...(name === id ? {} : { of: id }) };
      save();
      konten.note(teacher.name, `Bild ${id} gesperrt: ${reason}`);
    }
    send(res, 200, overview());
  }));

  return {
    imageBlocked, deckBlocked,
    /** Muss diese Lehrkraft die (aktuelle) Erklärung noch bestätigen? */
    rightsMissing: (t) => !(t.imageRights && t.imageRights.v === RIGHTS_V),
    /** Für den Editor: Sperre der Präsentation und Gründe gesperrter Bilder */
    stateOf(s) {
      const images = Object.fromEntries(imagesOf(s).filter(imageBlocked).map((id) => [id, imageBlocked(id).reason]));
      const b = deckBlocked(s.id);
      return { ...(b ? { blocked: b.reason } : {}), ...(Object.keys(images).length ? { blockedImages: images } : {}) };
    },
  };
}
module.exports = Object.assign(moderation, { RIGHTS, RIGHTS_V });
