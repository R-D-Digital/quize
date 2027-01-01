/* QuizE – Fach, Oberthema, Jahrgangsstufe, Land und Kompetenzen von Ordnern und Präsentationen (Server und Browser)
 *
 * Feld "curriculum": { country, region, school, subject, topic, grade, goals: [{ id, text, note }] }, leere Angaben fehlen.
 * Ordner vererben ihre Angaben an alles, was darin liegt und selbst nichts anderes sagt (merge). Fragen nennen in "goal" die
 * Kennung einer Kompetenz ihrer Präsentation: Daraus zeigt das Fehlerheft, welche Kompetenz noch nicht sitzt (error-book.js). */
'use strict';

const Curriculum = (() => {
  const TEXT = { country: 40, region: 60, school: 60, subject: 60, topic: 120, grade: 20 };
  const MAX_GOALS = 40, GOAL = 200, NOTE = 600, MAX_SUBJECTS = 60, ID = /^[a-z0-9]{1,16}$/i;
  const line = (v, n) => (typeof v === 'string' || typeof v === 'number' ? String(v) : '').replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n);
  const key = (v) => line(v, 300).toLowerCase().replace(/[\s.!]+$/, '');
  const newId = () => 'k' + Math.random().toString(36).slice(2, 9);

  /** Kompetenzen bereinigen: jede einmal, mit eindeutiger Kennung */
  function goals(list) {
    const out = [], ids = new Set(), seen = new Set();
    for (const x of Array.isArray(list) ? list : []) {
      const o = x && typeof x === 'object' ? x : { text: x }, text = line(o.text ?? o.title, GOAL), note = line(o.note, NOTE);
      if (!text || seen.has(key(text)) || out.length >= MAX_GOALS) continue;
      seen.add(key(text));
      let id = String(o.id ?? '');
      if (!ID.test(id) || ids.has(id)) do id = newId(); while (ids.has(id));
      ids.add(id);
      out.push({ id, text, ...(note ? { note } : {}) });
    }
    return out;
  }
  /** Angaben bereinigen, null = nichts angegeben */
  function clean(c) {
    if (!c || typeof c !== 'object' || Array.isArray(c)) return null;
    const out = {};
    for (const [k, n] of Object.entries(TEXT)) { const v = line(c[k], n); if (v) out[k] = v; }
    const g = goals(c.goals);
    if (g.length) out.goals = g;
    return Object.keys(out).length ? out : null;
  }
  // Nur am Ordner speichern. In Präsentationen gehören ausschließlich ausgewählte, belegte Beispiele.
  function folder(c) {
    const out = clean(c);
    if (!out?.topic) return out;
    const content = line(c.content, 1600);
    if (content) out.content = content;
    const slips = [];
    for (const x of Array.isArray(c.misconceptions) ? c.misconceptions : []) {
      const text = line(x?.text,160), source = line(x?.source,400);
      if (!text || !/https?:\/\/[^\s<>]+/i.test(source) || /[<>]/.test(source) || slips.some(s => same(s.text,text))) continue;
      slips.push({text,source});
      if (slips.length === 12) break;
    }
    if (slips.length) out.misconceptions = slips;
    return out;
  }
  const same = (a, b) => key(a) === key(b);
  /** Eigene Angaben, Fehlendes vom Ordner darüber. Bei anderem Fach gelten dessen Oberthema und Kompetenzen nicht */
  function merge(own, up) {
    const a = own || {}, b = up || {}, out = { ...a };
    const subject = !a.subject || same(a.subject, b.subject), grade = !a.grade || same(a.grade, b.grade), topic = subject && (!a.topic || same(a.topic, b.topic));
    for (const k of ['country', 'region', 'school', 'grade']) if (!out[k] && b[k]) out[k] = b[k];
    if (a.country && b.country && !same(a.country, b.country) && !a.region) delete out.region;
    if (subject && b.subject) out.subject ||= b.subject;
    if (topic && b.topic) out.topic ||= b.topic;
    if (topic && grade) {
      for (const k of ['goals','content','misconceptions']) if (!a[k]?.length && b[k]?.length) out[k] = b[k];
    }
    return Object.keys(out).length ? out : null;
  }
  /** Angaben eines Ordners samt allem, was er von oben erbt. dirs: [{ id, parent, curriculum }] */
  function ofDir(dirs, id) {
    const by = new Map(dirs.map((d) => [d.id, d])), chain = [];
    for (let d = by.get(id); d && chain.length < 50 && !chain.includes(d); d = by.get(d.parent)) chain.push(d);
    return chain.reverse().reduce((up, d) => merge(d.curriculum, up), null);
  }
  /** Eigene Angaben ohne das, was der Ordner darüber ohnehin vorgibt: Es soll sich weiter mit ihm ändern */
  function own(c, up, keep = {}) {
    const out = { ...(c?.goals ? { goals: c.goals } : {}) };
    for (const k of Object.keys(TEXT)) if (c?.[k] && (keep[k] || !up || !same(c[k], up[k]))) out[k] = c[k];
    if (c?.topic && same(c.topic,keep.topic)) {
      out.content = keep.content;
      out.misconceptions = keep.misconceptions;
    }
    return folder(out);
  }
  /** Kurzfassung für die Übersicht, mit den Kompetenzen, die in Fragen vorkommen */
  const brief = (c, questions = []) => (c ? { ...(c.subject ? { subject: c.subject } : {}), ...(c.topic ? { topic: c.topic } : {}), ...(c.grade ? { grade: c.grade } : {}), ...(c.goals && questions.some((q) => q.goal) ? { goals: c.goals.map((g) => g.id).filter((id) => questions.some((q) => q.goal === id)) } : {}) } : null);
  /** Fragen auf vorhandene Kompetenzen verweisen lassen. Die KI nennt Kennung oder Text, Unbekanntes entfällt.
   *  raw: Angaben vor dem Bereinigen, falls sich dabei eine Kennung geändert hat */
  function link(c, questions, raw) {
    const by = new Map();
    for (const g of c?.goals || []) by.set(key(g.text), g.id);
    for (const x of Array.isArray(raw?.goals) ? raw.goals : []) if (x && x.id != null && by.has(key(x.text))) by.set('#' + String(x.id), by.get(key(x.text)));
    for (const g of c?.goals || []) if (!by.has('#' + g.id)) by.set('#' + g.id, g.id);
    for (const q of questions) if (q.goal != null) { const id = by.get('#' + q.goal) || by.get(key(q.goal)); if (id) q.goal = id; else delete q.goal; }
  }
  /** Ordnerstruktur Fach > Stufe > Oberthema: Passendes weiterverwenden, Fehlendes ergänzen. Ändert nichts, sondern sagt, was zu tun ist:
   *  { base, add: neue Ordner (vorläufige Kennung), set: vorhandene mit ergänzten Angaben, topics: [{ dir, made, goals }] }, null ohne Fach.
   *  c: Angaben, topics: [{ title, goals }], gradeName: Name eines neuen Ordners der Stufe, root: nur in diesem Ordner des Fachs */
  function plan(dirs, c, topics = [], gradeName = '', root = null) {
    const cur = clean(c) || {}, list = dirs.map((d) => ({ ...d })), add = [], set = new Set();
    if (!cur.subject) return null;
    const eff = (d) => (d ? ofDir(list, d.id) : null) || {}, top = root && list.find((d) => d.id === root), S = search(list, cur, top), PLACE = ['country', 'region', 'school'];
    const change = (d, more) => { d.curriculum = folder({ ...d.curriculum, ...more }); if (!add.includes(d)) set.add(d); };
    const level = (up, field, value, names) => {
      const parent = up?.id || null, want = own({ ...Object.fromEntries([...PLACE, 'subject', 'grade'].filter((k) => k !== 'grade' || field !== 'subject').map((k) => [k, cur[k]])), [field]: value }, eff(up));
      // Ein Ordner mit passendem Namen, aber ohne diese Angabe, bekommt sie nachgetragen
      let d = list.find((x) => (x.parent || null) === parent && names.some((n) => same(n, x.name)) && !eff(x)[field] && S.fits(eff(x)));
      if (d) change(d, want); else { d = { id: 'neu' + add.length, name: names[0].slice(0, 60), parent, curriculum: want }; list.push(d); add.push(d); }
      return d;
    };
    const subject = () => top || S.find('', '') || level(null, 'subject', cur.subject, [cur.subject]);
    const base = cur.grade ? S.find(cur.grade, '') || level(subject(), 'grade', cur.grade, [gradeName || cur.grade, cur.grade, `Jahrgang ${cur.grade}`, `Klasse ${cur.grade}`]) : subject();
    const lack = PLACE.filter((k) => cur[k] && !eff(base)[k]);
    if (lack.length) change(base, Object.fromEntries(lack.map((k) => [k, cur[k]])));
    const done = [];
    for (const x of topics) {
      const title = line(x?.title, TEXT.topic);
      if (!title) continue;
      const n = add.length, d = S.find(cur.grade, title) || level(base, 'topic', title, [title]), was = d.curriculum?.goals || [], all = goals([...was, ...goals(x.goals)]);
      const extra = folder({ topic:title, content:d.curriculum?.content || x.content,
        misconceptions:[...(d.curriculum?.misconceptions || []), ...(Array.isArray(x.misconceptions) ? x.misconceptions : [])] });
      if (all.length > was.length || extra.content !== d.curriculum?.content ||
          (extra.misconceptions?.length || 0) > (d.curriculum?.misconceptions?.length || 0)) change(d, { ...extra, goals:all });
      done.push({ dir: d, made: add.length > n, goals: all.length - was.length });
    }
    return { base, add, set: [...set], topics: done };
  }
  const search = (list, c, top) => {
    const fits = (e) => ['country', 'region', 'school'].every((k) => !c[k] || !e[k] || same(c[k], e[k]));
    const deep = (d) => { let n = 0; for (let x = d; x && n < 50; x = list.find((y) => y.id === x.parent)) n++; return n; };
    const within = (d) => { for (let x = d, n = 0; x && n < 50; x = list.find((y) => y.id === x.parent), n++) if (x === top) return true; return !top; };
    /** Oberster Ordner mit genau dieser Stufe und diesem Oberthema */
    const find = (grade, topic) => list.filter((d) => { if (!within(d)) return false; const e = ofDir(list, d.id) || {}; return same(e.subject, c.subject) && same(e.grade, grade) && same(e.topic, topic) && fits(e); }).sort((a, b) => deep(a) - deep(b))[0] || null;
    return { fits, find };
  };
  /** Nur die Ordnerstruktur und die vererbten fachlichen Angaben für den eigenen Bestand. */
  function catalog(dirs) {
    const byId = new Map(dirs.map(d => [d.id,d]));
    return dirs.map(d => {
      const chain = [];
      for (let x = d; x && chain.length < 50 && !chain.includes(x); x = byId.get(x.parent)) chain.unshift(x);
      return { id:d.id, path:chain.map(x => x.name), ancestors:chain.slice(0,-1).map(x => x.id),
        curriculum:chain.reduce((up,x) => merge(x.curriculum,up),null) || {} };
    });
  }
  function destination(entries, c, id) {
    const fits = d => Object.keys(TEXT).every(k => !c?.[k] || !d.curriculum[k] || same(d.curriculum[k],c[k]));
    if (id !== undefined) return entries.find(d => d.id === id && fits(d));
    if (!c?.subject && !c?.topic) return;
    const matches = entries.filter(d => fits(d) && (!c.subject || same(d.curriculum.subject,c.subject)) &&
      (c.topic && !c.grade || same(d.curriculum.grade,c.grade)) && same(d.curriculum.topic,c.topic));
    // Ein untergeordneter Ordner mit nur geerbten Angaben ist kein zweiter Treffer.
    const ids = new Set(matches.map(d => d.id));
    const roots = matches.filter(d => !d.ancestors.some(x => ids.has(x)));
    return roots.length === 1 ? roots[0] : null;
  }
  function place(dirs,c) {
    const target = destination(catalog(dirs),c);
    return target ? dirs.find(d => d.id === target.id) : null;
  }
  /** Eigene Fächerliste */
  function subjects(list) {
    const out = [];
    for (const x of Array.isArray(list) ? list : []) { const v = line(x, TEXT.subject); if (v && !out.some((y) => same(y, v))) out.push(v); }
    return out.slice(0, MAX_SUBJECTS);
  }
  return { plan, place, catalog, destination, folder, clean, goals, merge, own, ofDir, brief, link, subjects, same, MAX_GOALS, MAX_SUBJECTS, GOAL, NOTE, TEXT };
})();
if (typeof module !== 'undefined') module.exports = Curriculum;
