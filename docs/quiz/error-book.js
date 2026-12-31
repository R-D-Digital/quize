/* QuizE Demo, 2026-12-31 · AGPL-3.0-only · lokale Pfade, Self-Pace ohne Netzwerk, 3D und Ton */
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
    return { no, ...askText(q), n, open, ...(none ? { none: true } : {}), ...(solved ? { sol: solveText(q) } : {}), ...(mine.length && (host || own) ? { mine } : {}) };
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
  const offers = (q) => (q.type === 'quiz' ? new Set((q.misconceptions || []).filter(Boolean)) : new Set(signed(q) ? [q.misconceptions[0]] : []));
  /** Münzwurf: Wer es nicht weiß, zeigt die Fehlvorstellung hier schon in der Hälfte der Fälle zufällig */
  const coin = (q) => (q.type === 'quiz' ? q.options.length <= 2 : q.type === 'ranking' || (q.type === 'group' && q.groups.length <= 2) || (q.type === 'gap' && (q.text.match(/\[[^\[\]]+\]/g) || []).length <= 2) || (q.type === 'match' && q.pairs.length <= 2));
  /** Treffer einer Person. wrong: [[Frage, gewählte falsche Möglichkeiten]] → Fehlvorstellung → Anzahl der Fragen (hit), davon ohne Münzwurf (firm) */
  function hits(wrong) {
    const out = new Map();
    for (const [q, list] of wrong) for (const m of new Set(list.map((i) => q.misconceptions?.[i]).filter(Boolean))) { const e = out.get(m) || { hit: 0, firm: 0 }; e.hit++; if (!coin(q)) e.firm++; out.set(m, e); }
    return out;
  }
  const tested = (questions) => { const n = new Map(); for (const q of questions) for (const m of offers(q)) n.set(m, (n.get(m) || 0) + 1); return n; };
  /** Belastbar ist ein Hinweis, wenn er in mindestens zwei Fragen und mindestens der Hälfte der Fragen dazu gewählt war. In der Simulation (test/diagnosis.js)
   *  stimmt er dann in rund 9 von 10 Fällen, ein einzelner Treffer nur in gut der Hälfte. Nur aus Münzwurf-Aufgaben braucht es drei Treffer */
  const sure = ({ hit, firm }, of) => hit * 2 >= of && (hit >= 3 || (hit === 2 && firm > 0));
  /** eine Person: in wie vielen der Fragen dazu (of) die Fehlvorstellung gewählt war (hit) */
  function slipsOne(questions, wrong) {
    const of = tested(questions);
    return [...hits(wrong)].map(([m, h]) => { const n = Math.max(h.hit, of.get(m) || 0); return { m, hit: h.hit, of: n, ...(sure(h, n) ? { sure: true } : {}) }; }).sort((a, b) => b.hit - a.hit || a.of - b.of);
  }
  /** alle zusammen, ohne Namen, häufigste zuerst: n von all Personen, bei sure davon ist der Hinweis belastbar; of = Fragen dazu */
  function slipsAll(questions, people, all = people.length) {
    const of = tested(questions), sum = new Map();
    for (const wrong of people) for (const [m, hit] of hits(wrong)) { const e = sum.get(m) || { m, n: 0, sure: 0, of: of.get(m) || 1, all }; e.n++; if (sure(hit, e.of)) e.sure++; sum.set(m, e); }
    return [...sum.values()].sort((a, b) => b.n - a.n || b.sure - a.sure);
  }

  // ---- Kompetenzen: Fragen verweisen in goal auf eine Kompetenz ihrer Präsentation. Unsicher ist, wer höchstens die Hälfte der Fragen dazu richtig hat
  const goalText = (survey, q) => (q.goal && survey.curriculum?.goals?.find((g) => g.id === q.goal)?.text) || '';
  /** eine Person. answers: [[Kompetenz, richtig?]] → [{ t, ok, of, low? }], unsichere zuerst */
  function goalsOne(answers) {
    const sum = new Map();
    for (const [t, right] of answers) if (t) { const e = sum.get(t) || { t, ok: 0, of: 0 }; e.of++; if (right) e.ok++; sum.set(t, e); }
    return [...sum.values()].map((e) => ({ ...e, ...(e.ok * 2 <= e.of ? { low: true } : {}) })).sort((a, b) => a.ok / a.of - b.ok / b.of || b.of - a.of);
  }
  /** alle zusammen, ohne Namen: bei low von all Personen noch unsicher, ok von of Antworten richtig */
  function goalsAll(people) {
    const sum = new Map();
    for (const answers of people) for (const g of goalsOne(answers)) { const e = sum.get(g.t) || { t: g.t, low: 0, all: 0, ok: 0, of: 0 }; e.all++; if (g.low) e.low++; e.ok += g.ok; e.of += g.of; sum.set(g.t, e); }
    return [...sum.values()].sort((a, b) => b.low / b.all - a.low / a.all || a.ok / a.of - b.ok / b.of);
  }

  /** Beleg der Fehlvorstellung aus der Sammlung der Präsentation dazu, für den Host */
  function sourced(slips, surveys) {
    const by = new Map(surveys.flatMap((v) => v.misconceptions || []).filter((x) => x.source).map((x) => [x.text, x.source]));
    return slips.map((x) => (by.has(x.m) ? { ...x, src: by.get(x.m) } : x));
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
  const personSlips = (s, p, done) => slipsOne(numbered(s.survey.questions).map(({ q }) => q).filter((q) => done(q, p) && s.answers.get(q.id)?.has(p.id)), wrongOf(s, p, done));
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
    return { all: active, goals: goalsAll(ps.map((p) => goalsOf(s, p, done))), ...(s.survey.curriculum ? { curriculum: s.survey.curriculum } : {}), list: rank(rows), slips: sourced(slipsAll(asked, ps.map((p) => wrongOf(s, p, done)), active), [s.survey]), people: [...people.values()].sort((a, b) => b.open - a.open || a.name.localeCompare(b.name, 'de')) };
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
