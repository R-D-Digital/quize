/* QuizE Demo, 2027-01-01 · AGPL-3.0-only · lokale Pfade, Self-Pace ohne Netzwerk, 3D und Ton */
/* Fehlerheft: gemeinsame Auswertung für Live-Sitzungen, eigenes Tempo und Tabellen-Spiel.
 * Gewertet sind Aufgaben mit Punkten, ohne Minispiele. Aus der Antwort zählt nur, welche falsche Möglichkeit gewählt war, bei Lückentext, Zuordnen,
 * Gruppieren, Reihenfolge und Schätzen nur, ob sie das eine hinterlegte Zeichen einer Fehlvorstellung zeigt (sign, siehe public/slip-signs.js):
 * Dazu gehört in der Frage die Fehlvorstellung, die dahinterstecken könnte ("misconceptions", in der Reihenfolge der Antworten).
 * Zweck und Aspekte der Fragen (aim, insights) bekommt nur der Host. Mögliche Fehlvorstellungen sieht jede Person am Ende nur für sich selbst. */
'use strict';
const makeErrorBook = ({ scored, askText, solveText, matchOrder = (q) => q.pairs.map((_, i) => i) }) => {
  const counts = (q) => scored(q) && !q.mini;
  /** Zeichen der Fehlvorstellung bei Aufgaben ohne Antwortmöglichkeiten, null = keins oder unpassend */
  const signed = (q) => (q.type !== 'quiz' && q.sign && q.misconceptions?.[0] ? SlipSigns.read(q, q.sign) : null);
  /** gewählte falsche Möglichkeiten; bei Aufgaben mit Zeichen [0], wenn die Antwort es zeigt */
  const picks = (q, a) => (a && signed(q) ? (SlipSigns.shows(q, a.value, q.sign, q.type === 'match' ? (c) => matchOrder(q)[c] : undefined) ? [0] : []) : q.type === 'quiz' && a && Array.isArray(a.value) ? a.value.filter((i) => Number.isInteger(i) && i >= 0 && i < q.options.length && !q.correct.includes(i)) : []);
  const picked = (q, i) => (q.type !== 'quiz' ? { o: q.type === 'gap' ? signed(q).b : q.sign } : { o: q.options[i] || '', ...(q.optionImages?.[i] ? { img: q.optionImages[i] } : {}) });
  /** Nummern der Fragen wie auf den Geräten: Folien und Videos zählen nicht mit */
  function numbered(questions) {
    let no = 0;
    return questions.map((q) => ({ q, no: q.type === 'content' || q.type === 'video' ? 0 : ++no })).filter(({ q }) => counts(q));
  }
  /** Zeile im eigenen Heft. solved: mit Lösung, host: dazu die mögliche Fehlvorstellung */
  function item(q, no, { n = 1, open = true, none = false, wrong = [] }, { solved = false, host = false, own = false } = {}) {
    const mine = (own && !host && q.type === 'estimate' ? [] : wrong).filter((i) => (q.type === 'quiz' ? q.options[i] != null : signed(q))).map((i) => ({ ...picked(q, i), ...(host && q.misconceptions?.[i] ? { m: q.misconceptions[i] } : {}) }));
    // Fehlvorstellungen hinter der Antwort: So stehen im Heft die Fragen bei ihrer Fehlvorstellung
    const about = host || own ? [...new Set(wrong.map((i) => q.misconceptions?.[i]).filter(Boolean))] : [];
    return { no, ...askText(q), n, open, ...(about.length ? { about } : {}), ...(none ? { none: true } : {}), ...(solved ? { sol: solveText(q) } : {}), ...(mine.length && (host || own) ? { mine } : {}) };
  }
  /** Platz in der Rangliste für die ganze Gruppe, ohne Namen. tally: Möglichkeit → Anzahl der Personen */
  function row(q, no, { open = 0, fixed = 0, none = 0, of = 0, tally = new Map() }) {
    const slips = q.type === 'quiz'
      ? q.options.map((_, i) => ({ ...picked(q, i), m: q.misconceptions?.[i] || '', n: tally.get(i) || 0, i })).filter((x) => !q.correct.includes(x.i) && (x.n || x.m)).sort((a, b) => b.n - a.n || a.i - b.i).map(({ i, ...x }) => x)
      : signed(q) ? [{ ...picked(q, 0), m: q.misconceptions[0], n: tally.get(0) || 0 }] : (q.misconceptions || []).filter(Boolean).map((m) => ({ m }));
    return { no, ...askText(q), open, fixed, none, of, sol: solveText(q), ...(q.aim ? { aim: q.aim } : {}), ...(q.insights ? { insights: q.insights } : {}), ...(slips.length ? { slips } : {}) };
  }
  /** häufigste Fehler zuerst: noch offene vor schon verbesserten */
  const rank = (rows) => rows.filter((r) => r.open + r.fixed > 0).sort((a, b) => b.open - a.open || b.fixed - a.fixed || a.no - b.no);

  // ---- Diagnose über mehrere Fragen: Dieselbe Fehlvorstellung kann in mehreren Fragen stecken. Wer sie mehrfach wählt, hat sie eher als bei einem einzelnen Treffer
  /** Gleicher Satz, andere Schreibweise (Punkt am Ende, Großschreibung, Anführungszeichen): zählt über mehrere Quizze als dieselbe Fehlvorstellung oder Kompetenz */
  const same = (m) => String(m || '').normalize('NFKC').toLowerCase().replace(/[„“”"‚‘’'»«]/g, '').replace(/\s+/g, ' ').replace(/[\s.!]+$/, '').trim();
  const offers = (q) => new Set((q.type === 'quiz' ? q.misconceptions || [] : signed(q) ? [q.misconceptions[0]] : []).filter(Boolean).map(same));
  /** Münzwurf: Wer es nicht weiß, zeigt die Fehlvorstellung hier schon in der Hälfte der Fälle zufällig */
  const coin = (q) => (q.type === 'quiz' ? q.options.length <= 2 : q.type === 'ranking' || (q.type === 'group' && q.groups.length <= 2) || (q.type === 'gap' && (q.text.match(/\[[^\[\]]+\]/g) || []).length <= 2) || (q.type === 'match' && q.pairs.length <= 2));
  /** Treffer einer Person. wrong: [[Frage, gewählte falsche Möglichkeiten]] → Fehlvorstellung → Text, Anzahl der Fragen (hit), davon ohne Münzwurf (firm), Fragen (qs) */
  function hits(wrong) {
    const out = new Map();
    for (const [q, list] of wrong) {
      const said = new Map(list.map((i) => q.misconceptions?.[i]).filter(Boolean).map((m) => [same(m), m]));
      for (const [k, m] of said) { const e = out.get(k) || { m, hit: 0, firm: 0, qs: [] }; e.hit++; e.qs.push(q); if (!coin(q)) e.firm++; out.set(k, e); }
    }
    return out;
  }
  const tested = (questions) => { const n = new Map(); for (const q of questions) for (const k of offers(q)) n.set(k, (n.get(k) || 0) + 1); return n; };
  /** Belastbar ist ein Hinweis, wenn er in mindestens zwei Fragen und mindestens der Hälfte der Fragen dazu gewählt war. In der Simulation (test/diagnosis.js)
   *  stimmt er dann in rund 9 von 10 Fällen, ein einzelner Treffer nur in gut der Hälfte. Nur aus Münzwurf-Aufgaben braucht es drei Treffer */
  const sure = ({ hit, firm }, of) => hit * 2 >= of && (hit >= 3 || (hit === 2 && firm > 0));
  /** Bei vielen Fragen trifft fast jede Person irgendwann eine Fehlvorstellung aus Versehen. Ein Hinweis zählt deshalb ab einem Drittel der Fragen dazu
   *  (Simulation eines Tabellen-Spiels: stimmt dann in 84 statt 38 % der Fälle) */
  const counted = (hit, of) => hit * 3 >= of;
  /** Fundorte zählen: place(Frage) = { title, name } (Quiz und Stufe) → [{ title, name, n }], häufigste zuerst */
  function places(qs, place) {
    const sum = new Map();
    for (const q of qs) { const p = place(q), k = JSON.stringify([p.title, p.name]), e = sum.get(k) || { ...p, n: 0 }; e.n++; sum.set(k, e); }
    return [...sum.values()].sort((a, b) => b.n - a.n);
  }
  /** eine Person: in wie vielen der Fragen dazu (of) die Fehlvorstellung gewählt war (hit). questions: nur, was diese Person beantwortet hat –
   *  sonst drücken nie gespielte Quizze und Stufen jeden Hinweis auf „möglich“ */
  function slipsOne(questions, wrong, place = null) {
    const of = tested(questions);
    return [...hits(wrong)].map(([k, h]) => { const n = Math.max(h.hit, of.get(k) || 0); return { m: h.m, hit: h.hit, of: n, ...(sure(h, n) ? { sure: true } : {}), ...(place ? { where: places(h.qs, place) } : {}) }; })
      .filter((x) => counted(x.hit, x.of)).sort((a, b) => !!b.sure - !!a.sure || b.hit - a.hit || a.of - b.of);
  }
  /** alle zusammen, ohne Namen, häufigste zuerst: n von all Personen, die Fragen dazu beantwortet haben (total: alle Aktiven), bei sure davon ist der Hinweis
   *  belastbar; of = Fragen dazu. people: je Person die falschen Antworten oder { seen: beantwortete Fragen, wrong } */
  function slipsAll(questions, people, total = people.length, place = null) {
    const of = tested(questions), sum = new Map(), met = new Map();
    for (const p of people) {
      const wrong = Array.isArray(p) ? p : p.wrong, mine = Array.isArray(p) ? of : tested(p.seen), found = hits(wrong);
      for (const k of new Set([...mine.keys(), ...found.keys()])) met.set(k, (met.get(k) || 0) + 1);
      for (const [k, h] of found) { if (!counted(h.hit, mine.get(k) || 0)) continue; const e = sum.get(k) || { m: h.m, n: 0, sure: 0, of: of.get(k) || 1, qs: [], k }; e.n++; if (sure(h, Math.max(h.hit, mine.get(k) || 0))) e.sure++; if (place) e.qs.push(...new Map(h.qs.map((q) => [JSON.stringify(place(q)), q])).values()); sum.set(k, e); }
    }
    return [...sum.values()].map(({ qs, k, ...e }) => ({ ...e, all: met.get(k) || e.n, total: Math.max(total, met.get(k) || 0), ...(place ? { where: places(qs, place) } : {}) })).sort((a, b) => b.n - a.n || b.sure - a.sure);
  }

  // ---- Kompetenzen: Fragen verweisen in goal auf eine Kompetenz ihrer Präsentation. Unsicher ist, wer höchstens die Hälfte der Fragen dazu richtig hat
  const goalText = (survey, q) => (q.goal && survey.curriculum?.goals?.find((g) => g.id === q.goal)?.text) || '';
  /** je Stufe: { Stufe: [richtig, Fragen] } → [{ name, ok, of }] in der Reihenfolge der Stufen, nur bei mehreren */
  const steps = (by) => { const l = Object.entries(by).map(([lv, [name, ok, of]]) => ({ lv: +lv, name, ok, of })).sort((a, b) => a.lv - b.lv).map(({ lv, ...x }) => x); return l.length > 1 ? { steps: l } : {}; };
  const addStep = (by, lv, name, ok, of) => { const e = by[lv] || (by[lv] = [name, 0, 0]); e[1] += ok; e[2] += of; };
  /** eine Person. answers: [[Kompetenz, richtig?, Stufe?, Name der Stufe?]] → [{ t, ok, of, low?, steps? }], unsichere zuerst */
  function goalsRaw(answers) {
    const sum = new Map();
    for (const [t, right, lv, name] of answers) if (t) { const e = sum.get(same(t)) || { t, ok: 0, of: 0, by: {} }; e.of++; if (right) e.ok++; if (name) addStep(e.by, lv, name, right ? 1 : 0, 1); sum.set(same(t), e); }
    return [...sum.values()].map((e) => ({ ...e, ...(e.ok * 2 <= e.of ? { low: true } : {}) })).sort((a, b) => a.ok / a.of - b.ok / b.of || b.of - a.of);
  }
  const goalsOne = (answers) => goalsRaw(answers).map(({ by, ...e }) => ({ ...e, ...steps(by) }));
  /** alle zusammen, ohne Namen: bei low von all Personen noch unsicher, ok von of Antworten richtig */
  function goalsAll(people) {
    const sum = new Map();
    for (const answers of people) for (const g of goalsRaw(answers)) {
      const e = sum.get(same(g.t)) || { t: g.t, low: 0, all: 0, ok: 0, of: 0, by: {} }; e.all++; if (g.low) e.low++; e.ok += g.ok; e.of += g.of;
      for (const [lv, [name, ok, of]] of Object.entries(g.by)) addStep(e.by, lv, name, ok, of);
      sum.set(same(g.t), e);
    }
    return [...sum.values()].map(({ by, ...e }) => ({ ...e, ...steps(by) })).sort((a, b) => b.low / b.all - a.low / a.all || a.ok / a.of - b.ok / b.of);
  }

  /** Beleg der Fehlvorstellung aus der Sammlung der Präsentation dazu, für den Host */
  function sourced(slips, surveys) {
    const by = new Map(surveys.flatMap((v) => v.misconceptions || []).filter((x) => x.source).map((x) => [same(x.text), x.source]));
    return slips.map((x) => (by.has(same(x.m)) ? { ...x, src: by.get(same(x.m)) } : x));
  }

  // ---- Sitzung (live, eigenes Tempo, Teams): alles steht schon in den Antworten, es wird nichts Zusätzliches gespeichert
  /** done(q, p): Aufgabe ist für diese Person vorbei, auch ohne Antwort */
  function person(s, p, done, opts) {
    const items = [];
    for (const { q, no } of numbered(s.survey.questions)) {
      const a = s.answers.get(q.id)?.get(p.id);
      if (!done(q, p) || (a && a.correct)) continue;
      items.push(item(q, no, { none: !a, wrong: picks(q, a) }, { solved: true, ...opts }));
    }
    return items.length ? [{ items }] : [];
  }
  const wrongOf = (s, p, done) => numbered(s.survey.questions).filter(({ q }) => done(q, p)).map(({ q }) => [q, s.answers.get(q.id)?.get(p.id)]).filter(([, a]) => a && !a.correct).map(([q, a]) => [q, picks(q, a)]);
  const seenBy = (s, p, done) => numbered(s.survey.questions).map(({ q }) => q).filter((q) => done(q, p) && s.answers.get(q.id)?.has(p.id));
  const personSlips = (s, p, done) => slipsOne(seenBy(s, p, done), wrongOf(s, p, done));
  const goalsOf = (s, p, done) => numbered(s.survey.questions).filter(({ q }) => q.goal && done(q, p) && s.answers.get(q.id)?.has(p.id)).map(({ q }) => [goalText(s.survey, q), !!s.answers.get(q.id).get(p.id).correct]);
  const personGoals = (s, p, done) => goalsOne(goalsOf(s, p, done));
  function session(s, done) {
    const rows = [], people = new Map([...s.participants.values()].map((p) => [p.id, { id: p.id, name: p.name, avatar: p.avatar || null, open: 0, fixed: 0 }]));
    for (const { q, no } of numbered(s.survey.questions)) {
      const x = { open: 0, none: 0, of: 0, tally: new Map() };
      for (const p of s.participants.values()) {
        if (!done(q, p)) continue;
        const a = s.answers.get(q.id)?.get(p.id);
        if (a && a.correct) { x.of++; continue; }
        people.get(p.id).open++;
        if (!a) { x.none++; continue; }
        x.of++; x.open++;
        for (const i of picks(q, a)) x.tally.set(i, (x.tally.get(i) || 0) + 1);
      }
      rows.push(row(q, no, x));
    }
    const ps = [...s.participants.values()], asked = numbered(s.survey.questions).map(({ q }) => q).filter((q) => ps.some((p) => done(q, p)));
    const active = ps.filter((p) => asked.some((q) => done(q, p) && s.answers.get(q.id)?.has(p.id))).length;
    return { all: active, goals: goalsAll(ps.map((p) => goalsOf(s, p, done))), ...(s.survey.curriculum ? { curriculum: s.survey.curriculum } : {}), list: rank(rows), slips: sourced(slipsAll(asked, ps.map((p) => ({ seen: seenBy(s, p, done), wrong: wrongOf(s, p, done) })), active), [s.survey]), people: [...people.values()].sort((a, b) => b.open - a.open || a.name.localeCompare(b.name, 'de')) };
  }
  return { counts, picks, numbered, item, row, rank, person, personSlips, personGoals, session, goalText, goalsOne, goalsAll, slipsOne, slipsAll, sourced };
};
const askText = (q) => ({ t: q.title || '', ...(q.type === 'gap' ? { gap: gapParse(q.text).segs.join(' ___ ').replace(/\s+/g, ' ').trim().slice(0, 300) } : {}) });
function solveText(q) {
  if (q.mini) return [];
  if (q.type === 'estimate') return [[String(q.correct).replace('.', ','), q.unit].filter(Boolean).join(' ')];
  if (q.type === 'gap') return gapParse(q.text).words;
  if (q.type === 'ranking') return rankRight(q).map((i, k) => `${k + 1}. ${q.options[i]}`);
  if (q.type === 'match') return q.pairs.map((p, i) => `${q.options[i]} → ${p}`);
  if (q.type === 'group') return q.options.map((o, i) => `${o} → ${q.groups[q.correct[i]]}`);
  return (q.correct || []).map((i) => q.options[i]).filter(Boolean);
}
// Zuordnungen stehen in der Demo schon als Partner in den Antworten (plainAnswer in round.js)
const ErrorBook = makeErrorBook({ scored: isScored, askText, solveText });
