'use strict';
/*
 * Tabellen-Spiel: mehrere Quizze aus einem Ordner, je Schwierigkeitsstufe eine Tabelle, alle spielen im eigenen Tempo.
 *
 * - Die Lehrkraft wählt im Ordner Quizze aus – entweder nur Quizze mit Stufen (je gewählter Stufe eine Tabelle)
 *   oder nur Quizze ohne Stufen (eine Tabelle) – und legt die Dauer fest (Minuten bis Tage).
 * - Spieler treten mit dem Code bei, wählen eine Stufe und darin ein Quiz. Ein Durchlauf ist eine Sitzung im eigenen
 *   Tempo (dieselbe Logik und Anzeige wie sonst, siehe blankSession/submitAnswer in server.js) – nur nicht in der
 *   Sitzungsliste, und die Updates gehen an das Tabellen-Spiel (s.host).
 * - Punkte = richtige Antworten (Quizfrage richtig, Schätzung höchstens 5 % daneben), z. B. 30/41.
 *   Quizze lassen sich beliebig oft spielen; je Quiz und Stufe zählt nur das beste Ergebnis.
 * - Wer ein Quiz startet, steht in der Tabelle dieser Stufe, auch ohne Ergebnis. Der erste Start in einer höheren Stufe
 *   hebt die Person sofort dorthin (enter). Man steht also immer nur in einer Tabelle – der höchsten gestarteten Stufe.
 * - Leichtere Stufen bleiben spielbar und zählen mit, je Stufe Abstand zur eigenen Tabelle nur halb so viel
 *   (weight: 50 %, 25 %, 12,5 %). Bei einem Aufstieg gehen Punkte also nicht verloren, sie zählen nur weniger.
 * - Live ist nur die Host-Ansicht; Handys bekommen ihren Stand, wenn sie etwas tun (und bei Platzänderungen).
 * - Läuft über Tage: alles steht in data/leagues.json und übersteht Neustarts, beendete Spiele in data/leagues-ended.json.
 * - Nach dem Ende: Antworten zu einzelnen Fragen sind sofort weg, der Verlauf der Durchläufe nach 24 Stunden. Tabellen und
 *   Bestwerte (mit Spitznamen) bleiben 2 Tage: für die Lehrkraft ganz, für Spieler ab 24 Stunden nur die eigene Zeile.
 *   Danach wird alles gelöscht. So kommt auch an sein Ergebnis, wer am Ende nicht verbunden war.
 * - Fehlerheft (L.errors, vom Host eingeschaltet, sonst wird nichts erhoben): je Person und Frage nur „offen“ oder „verbessert“ und die Anzahl
 *   der Fehlversuche. Bei Multiple Choice steht dabei, welche falsche Möglichkeit zuletzt gewählt war (für die mögliche Fehlvorstellung; die Person selbst sieht sie erst nach dem Ende),
 *   aber nur, solange die Frage offen ist. Eine Uhrzeit gibt es nicht. Sehen dürfen es nur die Person selbst und der Host. Ausschalten löscht alles.
 */
const path = require('path');
const Curriculum = require('./public/curriculum');

const MAX_MIN = 30 * 24 * 60; // höchstens 30 Tage
const KEEP_MS = 2 * 24 * 3600e3; // Tabellen und Bestwerte nach dem Ende, wenn die Frist noch nicht am Spiel steht; sonst app.keepMs (je Organisation, orgs.js)
const OLD_KEEP_MS = 14 * 24 * 3600e3; // so lange war es Spielen versprochen, die vor der Umstellung endeten
const DETAIL_MS = 24 * 3600e3; // Verlauf der Durchläufe und fremde Zeilen auf den Handys nach dem Ende
const MAX_PLAYERS = 500;
const MAX_SURVEYS = 30;
const FEED = 100;
const NO_LEVEL = -1; // Quizze ohne Stufen: eine einzige Tabelle

module.exports = function league(app) {
  const { codes, joinKey, route, auth, send, str, int, id, safeEqual, limited, sseOpen, sseSend, sseAll, scored, errorBook, LEVEL_NAMES } = app;
  const FILE = path.join(app.DATA, 'leagues.json');
  const ENDED = path.join(app.DATA, 'leagues-ended.json'); // eigene Datei, damit laufende Spiele nicht jedes Mal alte mitschreiben
  const leagues = new Map(); // code -> Tabellen-Spiel
  const lvName = (lv) => (lv === NO_LEVEL ? 'Wertung' : LEVEL_NAMES[lv]);
  const tkey = (sid, lv) => sid + ':' + lv;
  const isOpen = (L) => L.phase !== 'ended';
  const keepUntil = (L) => (isOpen(L) || L.gone ? 0 : L.keep || L.endedAt + KEEP_MS);
  const isLate = (L) => !isOpen(L) && Date.now() - L.endedAt > DETAIL_MS;

  // ------------------------------------------------------------ Durchläufe (je Quiz und Stufe eine Sitzung im eigenen Tempo)
  function makeTrack(L, sid, lv) {
    const v = L.surveys.find((x) => x.sid === sid);
    const t = app.blankSession(L.teacherId, v.versions[lv].survey, '');
    t.noVideo = true; // im Tabellen-Spiel ohne Videos
    Object.assign(t, { mode: 'self', phase: 'open', startedAt: L.createdAt, host: L.hooks, lgKey: tkey(sid, lv), shuffle: L.shuffle !== false });
    L.tracks.set(t.lgKey, t);
    return t;
  }
  const trackOf = (L, P) => (P.cur ? L.tracks.get(tkey(P.cur.sid, P.cur.lv)) || null : null);
  /** Wie weit im laufenden Quiz: k von n Schritten erledigt (Folien zählen mit) */
  function progress(L, P) {
    const t = trackOf(L, P), tp = t && t.participants.get(P.id);
    if (!tp) return { k: 0, n: 0 };
    const steps = app.selfSteps(t), pos = app.selfPos(t, tp), q = t.survey.questions[pos];
    return { k: q ? Math.max(0, steps.indexOf(pos)) + (t.answers.get(q.id)?.has(P.id) ? 1 : 0) : steps.length, n: steps.length };
  }
  /** Antworten der Person aus dem Durchlauf entfernen (Neustart bzw. nach der Abgabe) */
  function clearRun(t, pid) {
    for (const ans of t.answers.values()) ans.delete(pid);
    if (t.selfTimers) for (const [k, tm] of t.selfTimers) if (k.startsWith(pid + ':')) { clearTimeout(tm); t.selfTimers.delete(k); }
    t.participants.delete(pid);
  }
  /** erreichte Punkte / Höchstpunktzahl (je Quizfrage einstellbar, mit Zeitabzug); done = alle gewerteten Fragen beantwortet oder abgelaufen */
  function tally(t, pid) {
    let pts = 0, max = 0, done = true;
    const tp = t.participants.get(pid);
    for (const q of t.survey.questions) {
      if (!scored(q)) continue;
      max += app.maxPoints(q);
      const a = (t.answers.get(q.id) || new Map()).get(pid);
      if (a) pts += a.points || 0;
      if (!a) {
        const tm = tp ? app.selfTiming(t, tp, q) : null;
        if (!(tm && tm.deadline && Date.now() > tm.deadline + app.LATE_MS)) done = false;
      }
    }
    return { pts, max, done };
  }

  // ------------------------------------------------------------ Fehlerheft: P.err = { 'sid:lv': { Frage: [Fehlversuche, 1 = offen | 0 = verbessert, gewählte falsche Möglichkeiten (nur offen)] } }
  /** Fragen des laufenden Durchlaufs eintragen, die seit dem letzten Mal beantwortet wurden oder abgelaufen sind; end = Abgabe, Offenes zählt als nicht gelöst */
  function book(L, P, t = trackOf(L, P), end = false) {
    const tp = L.errors && t && t.participants.get(P.id);
    if (!tp) return;
    const done = tp.booked || (tp.booked = {});
    for (const q of t.survey.questions) {
      if (!errorBook.counts(q) || done[q.id]) continue;
      const a = (t.answers.get(q.id) || new Map()).get(P.id), d = a ? 0 : app.selfTiming(t, tp, q).deadline;
      if (!a && !end && !(d && Date.now() > d + app.LATE_MS)) continue;
      done[q.id] = 1;
      const old = P.err?.[t.lgKey]?.[q.id];
      if (a && a.correct) { if (old && old[1]) { old[1] = 0; old.length = 2; tp.fixed = (tp.fixed || 0) + 1; } continue; }
      if (!P.err) P.err = {};
      if (!P.err[t.lgKey]) P.err[t.lgKey] = {};
      const wrong = errorBook.picks(q, a);
      P.err[t.lgKey][q.id] = [(old ? old[0] : 0) + 1, 1, ...(wrong.length ? [wrong] : [])];
    }
    L.dirty = true;
  }
  /** Ein- und ausschalten. Beim Einschalten zählt nur, was danach beantwortet wird; beim Ausschalten wird alles gelöscht */
  function setErrors(L, on) {
    if (!!L.errors === on) return;
    if (on) L.errors = true; else delete L.errors;
    for (const P of L.players.values()) { delete P.err; if (P.last) delete P.last.err; }
    for (const t of L.tracks.values()) for (const tp of t.participants.values()) {
      delete tp.fixed; delete tp.booked;
      if (on) { tp.booked = {}; for (const q of t.survey.questions) if (t.answers.get(q.id)?.has(tp.id) || (scored(q) && app.selfTiming(t, tp, q).deadline && Date.now() > app.selfTiming(t, tp, q).deadline)) tp.booked[q.id] = 1; }
    }
  }
  const openIn = (P, key) => Object.values(P.err?.[key] || {}).reduce((n, e) => n + e[1], 0);
  const errSum = (P) => { let open = 0, fixed = 0; for (const m of Object.values(P.err || {})) for (const e of Object.values(m)) if (e[1]) open++; else fixed++; return { open, fixed }; };
  /** Fehlerheft in der Reihenfolge der Quizze, je Quiz und Stufe eine Gruppe; line(Schlüssel, Frage, Nummer) liefert die Zeile oder null */
  function errList(L, line) {
    const out = [];
    for (const v of L.surveys) for (const lv of L.tiers) {
      if (!v.versions[lv]) continue;
      const items = errorBook.numbered(v.versions[lv].survey.questions).map(({ q, no }) => line(tkey(v.sid, lv), q, no)).filter(Boolean);
      if (items.length) out.push({ sid: v.sid, lv, title: v.title, name: lvName(lv), items });
    }
    return out;
  }
  /** einer Person: Offenes zuerst. Dazu die gewählte falsche Möglichkeit, für den Host auch die mögliche Fehlvorstellung */
  function errsOf(L, P, opts) {
    const list = errList(L, (key, q, no) => { const e = P.err?.[key]?.[q.id]; return e ? errorBook.item(q, no, { n: e[0], open: !!e[1], wrong: e[2] || [] }, opts) : null; });
    for (const g of list) g.items.sort((a, b) => b.open - a.open || a.no - b.no);
    return list;
  }
  /** für die ganze Gruppe ohne Namen: bei wie vielen eine Frage offen bzw. verbessert ist, häufigste zuerst */
  function errsAll(L) {
    return errList(L, (key, q, no) => {
      const x = { open: 0, fixed: 0, tally: new Map() };
      for (const P of L.players.values()) {
        const e = P.err?.[key]?.[q.id];
        if (!e) continue;
        if (!e[1]) { x.fixed++; continue; }
        x.open++;
        for (const i of e[2] || []) x.tally.set(i, (x.tally.get(i) || 0) + 1);
      }
      return x.open + x.fixed ? errorBook.row(q, no, x) : null;
    }).map((g) => ({ ...g, items: errorBook.rank(g.items) }));
  }

  /** Personen, die schon etwas beantwortet haben */
  const activeIn = (L) => [...L.players.values()].filter((p) => Object.keys(p.best || {}).length || Object.keys(p.err || {}).length).length;
  /** Diagnose über alle Quizze und Stufen: offene Fehler mit Fehlvorstellung, für eine Person oder alle ohne Namen. Gezählt wird je Person nur, was sie beantwortet hat.
   *  Verbesserte Fragen sagen nichts mehr aus: Beim zweiten Anlauf ist die Lösung vielleicht nur gemerkt */
  function slipsOf(L, P) {
    const qs = L.surveys.flatMap((v) => L.tiers.filter((lv) => v.versions[lv]).flatMap((lv) => errorBook.numbered(v.versions[lv].survey.questions).map(({ q }) => ({ sid: v.sid, lv, title: v.title, key: tkey(v.sid, lv), q })))), at = new Map(qs.map((x) => [x.q, { title: x.title, name: lvName(x.lv) }])), place = (q) => at.get(q);
    const seen = (p) => { const t = trackOf(L, p), now = t?.participants.get(p.id)?.booked || {}; return qs.filter(({ sid, lv, key, q }) => { const e = p.err?.[key]?.[q.id]; return e ? e[1] : p.best?.[sid]?.[lv] || (t?.lgKey === key && now[q.id]); }).map((x) => x.q); };
    const wrong = (p) => qs.map(({ key, q }) => [q, p.err?.[key]?.[q.id]]).filter(([, e]) => e && e[1] && e[2]).map(([q, e]) => [q, e[2]]);
    return errorBook.sourced(P ? errorBook.slipsOne(seen(P), wrong(P), place) : errorBook.slipsAll(qs.map((x) => x.q), [...L.players.values()].map((p) => ({ seen: seen(p), wrong: wrong(p) })), activeIn(L), place), L.surveys.flatMap((v) => Object.values(v.versions).map((x) => x.survey)));
  }

  /** Kompetenzen über alle Quizze: Beantwortet ist, was gespielt wurde, richtig, was nicht (mehr) offen ist */
  function goalsOfLeague(L, P) {
    const qs = L.surveys.flatMap((v) => L.tiers.filter((lv) => v.versions[lv]).flatMap((lv) => errorBook.numbered(v.versions[lv].survey.questions).map(({ q }) => ({ sid: v.sid, lv, q, t: errorBook.goalText(v.versions[lv].survey, q) })))).filter((x) => x.t);
    const of = (p) => qs.flatMap(({ sid, lv, q, t }) => { const e = p.err?.[tkey(sid, lv)]?.[q.id]; return e || p.best?.[sid]?.[lv] ? [[t, !(e && e[1]), lv, lvName(lv)]] : []; });
    return P ? errorBook.goalsOne(of(P)) : errorBook.goalsAll([...L.players.values()].map(of));
  }
  /** Angaben, die für alle Quizze gleich sind (für neue Aufgaben aus dem Fehlerheft) */
  function curriculumOf(L) {
    const list = L.surveys.flatMap((v) => Object.values(v.versions).map((x) => x.survey.curriculum || {})), first = list[0] || {}, out = {};
    for (const k of Object.keys(first)) if (k !== 'goals' && list.every((c) => c[k] === first[k])) out[k] = first[k];
    return Object.keys(out).length ? { curriculum: Curriculum.clean({ ...out, goals: list.flatMap((c) => c.goals || []) }) } : {};
  }

  // ------------------------------------------------------------ Wertung
  /** Anteil, mit dem Punkte der Stufe lv in der Tabelle tier zählen: je Stufe Abstand die Hälfte; Höheres zählt nie */
  const weight = (lv, tier) => (lv > tier ? 0 : 0.5 ** (tier - lv));
  /** gewertete Punkte (jedes Ergebnis für sich gerundet, damit angezeigte Beiträge zusammen die Summe ergeben) */
  const worth = (pts, lv, tier) => Math.round(pts * weight(lv, tier));
  /** Punkte einer Person in ihrer Tabelle: beste Ergebnisse dieser Stufe voll, leichtere anteilig (extra); played = Quizze dieser Stufe */
  function standing(L, P) {
    let score = 0, extra = 0, played = 0, at = 0;
    for (const v of L.surveys) for (const lv of L.tiers) {
      const b = lv <= P.tier && P.best[v.sid] && P.best[v.sid][lv];
      if (!b) continue;
      const n = worth(b.pts, lv, P.tier);
      score += n;
      if (lv === P.tier) played++; else extra += n;
      if (n || lv === P.tier) at = Math.max(at, b.at);
    }
    return { score, extra, played, at };
  }
  /** Tabellen: je Stufe alle, die dort spielen – Punkte, bei Gleichstand wer den Stand früher erreicht hat */
  function tables(L) {
    const out = L.tiers.map((lv) => ({ lv, rows: [] }));
    for (const P of L.players.values()) {
      if (P.tier == null) continue;
      const tb = out.find((x) => x.lv === P.tier);
      if (tb) tb.rows.push({ id: P.id, ...standing(L, P), joinedAt: P.joinedAt });
    }
    for (const tb of out) {
      tb.rows.sort((a, b) => b.score - a.score || (a.at || Infinity) - (b.at || Infinity) || a.joinedAt - b.joinedAt);
      let rank = 0;
      tb.rows.forEach((r, i) => { if (!i || r.score !== tb.rows[i - 1].score) rank = i + 1; r.rank = rank; delete r.joinedAt; });
    }
    return out;
  }
  const tierMax = (L, lv) => L.surveys.reduce((s, v) => s + (v.versions[lv] ? v.versions[lv].max : 0), 0);
  /** höchste Punktzahl einer Tabelle: eigene Stufe voll, leichtere anteilig */
  const tableMax = (L, tier) => L.surveys.reduce((s, v) => s + L.tiers.reduce((n, lv) => n + (v.versions[lv] ? worth(v.versions[lv].max, lv, tier) : 0), 0), 0);
  const tierCount = (L, lv) => L.surveys.filter((v) => v.versions[lv]).length;

  /** Lernlandkarten: vom Host gewählt und Feature-Paket vorhanden. Sonst Listen auf den Geräten, Tabellen ohne Landschaft */
  const mapsOf = (L) => !!L.maps && app.mapsOn();

  // ------------------------------------------------------------ Zustand für den Host
  function teacherState(L) {
    const tabs = tables(L);
    return {
      role: 'teacher', league: true, code: L.code, title: L.title, theme: L.theme, design: L.design || null, maps: mapsOf(L), mapsOn: app.mapsOn(), phase: L.phase, createdAt: L.createdAt, endsAt: L.endsAt, endedAt: L.endedAt || 0, keepUntil: keepUntil(L), now: Date.now(),
      levels: L.tiers[0] !== NO_LEVEL,
      tiers: L.tiers.map((lv) => ({ lv, name: lvName(lv), max: tierMax(L, lv), total: tableMax(L, lv), surveys: tierCount(L, lv) })),
      surveys: L.surveys.map((v) => ({ sid: v.sid, title: v.title, lv: Object.fromEntries(Object.entries(v.versions).map(([lv, x]) => [lv, { max: x.max, q: x.q }])) })),
      players: [...L.players.values()].map((P) => ({
        id: P.id, name: P.name, avatar: P.avatar || null, joinedAt: P.joinedAt, tier: P.tier, best: P.best,
        ...(L.errors ? { errs: errSum(P).open } : {}),
        online: (L.studentClients.get(P.id) || new Set()).size > 0, cur: P.cur ? { sid: P.cur.sid, lv: P.cur.lv, ...progress(L, P) } : null,
      })),
      tables: tabs,
      errors: !!L.errors, ...(app.errorsOff(L.teacherId) ? { errorsOff: true } : {}),
      keepDays: app.keepMs(L.teacherId) / 864e5,
      feed: L.feed,
      ...(leagues.has(L.code) ? { joinKey: joinKey(L.code) } : {}), ...(gate.room(L) ? { waitRoom: gate.room(L) } : {}),
    };
  }

  // ------------------------------------------------------------ Zustand für das Handy
  function menuInfo(L, P, tabs) {
    const tb = P.tier != null ? tabs.find((x) => x.lv === P.tier) : null;
    let table = null;
    if (tb) {
      const at = tb.rows.findIndex((r) => r.id === P.id);
      const me = tb.rows[at];
      const show = tb.rows.map((r, pos) => ({ ...r, pos })).filter((r) => (isLate(L) ? r.pos === at : r.pos < 5 || Math.abs(r.pos - at) <= 1));
      table = { lv: tb.lv, rank: me.rank, n: tb.rows.length, score: me.score, max: tableMax(L, tb.lv),
        rows: show.map((r) => { const x = L.players.get(r.id); return { id: r.id, name: x.name, avatar: x.avatar || null, score: r.score, rank: r.rank, pos: r.pos }; }) };
    }
    return {
      ...(mapsOf(L) ? { maps: true } : {}),
      title: L.title, endsAt: L.endsAt, ended: !isOpen(L), keepUntil: keepUntil(L), keepDays: app.keepMs(L.teacherId) / 864e5, levels: L.tiers[0] !== NO_LEVEL,
      tiers: L.tiers.map((lv) => ({ lv, name: lvName(lv), max: tierMax(L, lv), w: P.tier == null ? null : weight(lv, P.tier) })),
      tier: P.tier,
      surveys: L.surveys.map((v) => ({ sid: v.sid, title: v.title, lv: Object.fromEntries(Object.entries(v.versions).map(([lv, x]) => {
        const b = P.best[v.sid] && P.best[v.sid][lv];
        return [lv, { q: x.q, max: x.max, best: b ? { pts: b.pts, tries: b.tries } : null, ...(L.errors ? { open: openIn(P, tkey(v.sid, lv)) } : {}) }];
      })) })),
      table,
      attempt: P.cur ? { sid: P.cur.sid, lv: P.cur.lv, title: (L.surveys.find((v) => v.sid === P.cur.sid) || {}).title || '', name: lvName(P.cur.lv) } : null,
      last: P.last || null,
      ...(L.errors ? { errs: { ...errSum(P), ...(isOpen(L) ? {} : { list: errsOf(L, P, { solved: true, own: true }), slips: slipsOf(L, P), goals: goalsOfLeague(L, P) }) } } : {}),
    };
  }
  /** tabs = tables(L), wenn schon berechnet (beim Verteilen an viele Handys nur einmal nötig) */
  function studentState(L, P, tabs = tables(L)) {
    const t = isOpen(L) ? trackOf(L, P) : null;
    if (t && t.participants.has(P.id)) {
      // im Quiz: Anzeige wie im eigenen Tempo (Punkte dieses Durchlaufs), Design des Tabellen-Spiels, keine Platzierung im Durchlauf
      const st = app.studentState(t, P.id);
      const tl = tally(t, P.id);
      st.qa = false;
      st.lockAnswers = false;
      st.avatar = P.avatar || null;
      st.name = P.name;
      st.score = tl.pts;
      st.theme = L.theme;
      st.design = L.design || null;
      if (st.self) { delete st.self.rank; delete st.self.players; delete st.self.top; }
      if (st.reveal) { delete st.reveal.rank; delete st.reveal.players; }
      st.words = app.wordsOf(L.teacherId);
      st.lg = menuInfo(L, P, tabs);
      st.mapsOn = app.mapsOn();
      st.lg.attempt.max = tl.max;
      return st;
    }
    return {
      seq: app.nextSeq(), role: 'student', mapsOn: app.mapsOn(), words: app.wordsOf(L.teacherId), title: L.title, theme: L.theme, design: L.design || null, name: P.name, avatar: P.avatar || null,
      phase: isOpen(L) ? 'open' : 'ended', now: Date.now(), score: 0, lg: menuInfo(L, P, tabs),
    };
  }

  // ------------------------------------------------------------ Live-Updates
  function hooksFor(L) {
    return {
      pushTeacher: () => pushTeacher(L),
      pushStudent: (pid) => { const P = L.players.get(pid); if (P) book(L, P); pushStudent(L, pid); }, // auch bei Zeitablauf
    };
  }
  function pushTeacher(L) {
    L.dirty = true;
    if (L._tT) return;
    L._tT = setTimeout(() => {
      L._tT = null;
      if (!L.teacherClients.size) return;
      app.timed(L.code, () => sseAll(L.teacherClients, teacherState(L)));
    }, 150);
  }
  function pushStudent(L, pid, tabs) {
    const set = L.studentClients.get(pid);
    const P = L.players.get(pid);
    if (!set || !set.size || !P) return;
    app.timed(L.code, () => sseAll(set, studentState(L, P, tabs)));
  }
  /** an alle Handys (filter: nur an diese) */
  function pushStudents(L, filter) {
    const tabs = L.studentClients.size ? tables(L) : null;
    for (const pid of L.studentClients.keys()) if (!filter || filter(L.players.get(pid))) pushStudent(L, pid, tabs);
  }
  /** alle Handys, die gerade nicht im Quiz sind (Platz in der Tabelle kann sich geändert haben) – gebündelt */
  function pushMenus(L) {
    if (L._mT) return;
    L._mT = setTimeout(() => {
      L._mT = null;
      pushStudents(L, (P) => P && (!P.cur || !isOpen(L)));
    }, 400);
  }

  // ------------------------------------------------------------ Einstieg und Aufstieg
  function addEvent(L, ev) {
    L.feed.push(ev);
    if (L.feed.length > FEED) L.feed.splice(0, L.feed.length - FEED);
  }
  /** Start eines Quiz: in die Tabelle dieser Stufe einsteigen bzw. aufsteigen. Ergebnis: vorherige Stufe, 'new' oder null (bleibt) */
  function enter(L, P, sid, lv) {
    if (P.tier != null && lv <= P.tier) return null;
    const from = P.tier == null ? 'new' : P.tier;
    P.tier = lv;
    addEvent(L, { id: ++L.evSeq, at: Date.now(), pid: P.id, name: P.name, avatar: P.avatar || null, sid, title: (L.surveys.find((x) => x.sid === sid) || {}).title || '', lv, from });
    return from;
  }

  // ------------------------------------------------------------ Abgabe eines Durchlaufs
  function finish(L, P, t) {
    const { sid, lv } = P.cur;
    const { pts, max } = tally(t, P.id);
    book(L, P, t, true);
    const err = L.errors ? { open: openIn(P, t.lgKey), fixed: t.participants.get(P.id)?.fixed || 0 } : null;
    const now = Date.now();
    const v = L.surveys.find((x) => x.sid === sid);
    if (!P.best[sid]) P.best[sid] = {};
    const old = P.best[sid][lv];
    const improved = !old || pts > old.pts;
    P.best[sid][lv] = improved ? { pts, max, at: now, tries: (old ? old.tries : 0) + 1 } : { ...old, tries: old.tries + 1 };
    const from = enter(L, P, sid, lv) ?? P.cur.from ?? null; // mit diesem Durchlauf eingestiegen/aufgestiegen (enter hier nur für Durchläufe von vor der Regeländerung)
    P.cur = null;
    clearRun(t, P.id);
    const tb = tables(L).find((x) => x.lv === P.tier);
    const me = tb ? tb.rows.find((r) => r.id === P.id) : null;
    const gain = improved ? worth(pts, lv, P.tier) - (old ? worth(old.pts, lv, P.tier) : 0) : 0; // Zuwachs in der eigenen Tabelle
    const ev = { id: ++L.evSeq, at: now, pid: P.id, name: P.name, avatar: P.avatar || null, sid, title: v ? v.title : '', lv, pts, max, best: improved, prev: old ? old.pts : null, from: null, gain };
    addEvent(L, ev);
    P.last = { ...ev, from, w: weight(lv, P.tier), rank: me ? me.rank : 0, n: tb ? tb.rows.length : 0, tier: P.tier, ...(err ? { err } : {}) };
    L.lastActivity = now;
    pushTeacher(L);
    pushMenus(L);
  }

  /** Ende (Zeit abgelaufen oder von Hand): fertig bearbeitete Durchläufe zählen noch, angefangene verfallen */
  function endLeague(L, at = Date.now()) {
    if (!isOpen(L)) return;
    if (ready) gate.close(L); // beim Wiederherstellen wartet noch niemand
    for (const P of L.players.values()) {
      const t = trackOf(L, P);
      if (t && t.participants.has(P.id) && tally(t, P.id).done) finish(L, P, t);
      else { book(L, P, t); if (t) clearRun(t, P.id); P.cur = null; }
    }
    for (const t of L.tracks.values()) app.clearSelfTimers(t);
    L.tracks.clear();
    L.phase = 'ended';
    L.endedAt = at;
    const ms = app.keepMs(L.teacherId);
    L.keep = at + ms;
    L.rev = (L.rev || 0) + 1;
    if (!ms) return letGo(L);
    pushTeacher(L);
    pushStudents(L);
  }

  /** Nichts speichern (Organisation): Die offenen Geräte bekommen ein letztes Mal alles, dann ist das Spiel aus Speicher und Datei weg */
  let ready = false; // beim Wiederherstellen erst speichern, wenn alle Spiele gelesen sind
  function letGo(L) {
    L.gone = true;
    clearTimeout(L._tT); clearTimeout(L._mT);
    if (L.teacherClients.size) sseAll(L.teacherClients, { ...teacherState(L), gone: true, ...(L.errors ? { finalErrors: { all: hostErrors(L), people: Object.fromEntries([...L.players.values()].map((P) => [P.id, hostErrors(L, P)])) } } : {}) });
    for (const r of L.teacherClients) r.end();
    const tabs = tables(L);
    for (const [pid, set] of L.studentClients) {
      const P = L.players.get(pid);
      for (const r of set) { if (P) sseSend(r, { ...studentState(L, P, tabs), ephemeral: true }); r.end(); }
    }
    leagues.delete(L.code);
    if (ready) save();
  }

  // ------------------------------------------------------------ Speichern (übersteht Neustarts, läuft ggf. tagelang)
  function serialize(L) {
    return {
      code: L.code, teacherId: L.teacherId, title: L.title, theme: L.theme, design: L.design || null, dir: L.dir || null, ...(L.lang ? { lang: L.lang } : {}), ...(L.shuffle === false ? { shuffle: false } : {}), ...(L.noGate ? { noGate: true } : {}), ...(L.full ? { full: true } : {}), ...(L.maps ? { maps: true } : {}), ...(L.errors ? { errors: true } : {}), createdAt: L.createdAt, endsAt: L.endsAt, phase: L.phase, endedAt: L.endedAt || 0, ...(isOpen(L) ? {} : { keep: keepUntil(L) }), rev: L.rev || 0,
      tiers: L.tiers, surveys: L.surveys, evSeq: L.evSeq, feed: L.feed, lastActivity: L.lastActivity,
      players: [...L.players.values()],
      tracks: [...L.tracks.values()].filter((t) => t.participants.size).map((t) => ({ key: t.lgKey, parts: [...t.participants.values()], answers: [...t.answers].map(([qid, m]) => [qid, [...m]]) })),
    };
  }
  let endedCodes = ''; // Spiele in leagues-ended.json
  function save() {
    const open = [], done = [];
    for (const L of leagues.values()) (isOpen(L) ? open : done).push(L);
    const write = (file, list) => app.writeJson(file, { savedAt: Date.now(), leagues: list.map(serialize) }, { sync: false });
    const codes = done.map((L) => L.code).join(), old = endedCodes.split(',');
    const saveEnded = () => { if (codes !== endedCodes || done.some((L) => L.dirty)) { write(ENDED, done); endedCodes = codes; } };
    // Wechselt ein Spiel die Datei, steht es erst in der neuen, dann nicht mehr in der alten (bei einem Absturz dazwischen gilt rev)
    const back = open.some((L) => old.includes(L.code));
    try { if (!back) saveEnded(); write(FILE, open); if (back) saveEnded(); } catch (e) { console.error('Tabellen-Spiele nicht gesichert:', e.message); }
    for (const L of leagues.values()) L.dirty = false;
  }
  function revive(d) {
    const L = {
      ...d, players: new Map(d.players.map((p) => [p.id, p])), tracks: new Map(),
      teacherClients: new Set(), studentClients: new Map(), feed: d.feed || [], evSeq: d.evSeq || 0, lastActivity: d.lastActivity || Date.now(),
    };
    L.hooks = hooksFor(L);
    for (const tr of d.tracks || []) {
      const [sid, lv] = [tr.key.slice(0, tr.key.lastIndexOf(':')), Number(tr.key.slice(tr.key.lastIndexOf(':') + 1))];
      if (!L.surveys.some((v) => v.sid === sid && v.versions[lv])) continue;
      const t = makeTrack(L, sid, lv);
      t.participants = new Map(tr.parts.map((p) => [p.id, p]));
      t.answers = new Map(tr.answers.map(([qid, arr]) => [qid, new Map(arr)]));
    }
    for (const P of L.players.values()) if (P.cur && !(trackOf(L, P) || { participants: new Map() }).participants.has(P.id)) P.cur = null;
    return L;
  }
  (function restore() {
    const [open, done] = [FILE, ENDED].map((f) => { const s = app.readJson(f, null, { lenient: true }); return s && Array.isArray(s.leagues) ? s.leagues : []; });
    endedCodes = done.map((d) => d.code).join();
    let expired = false;
    for (const d of [...open, ...done]) {
      try {
        if (leagues.has(d.code) && (leagues.get(d.code).rev || 0) >= (d.rev || 0)) continue;
        // Vor der Umstellung auf 2 Tage beendet: ab jetzt noch höchstens 2 Tage, damit die Warnung vor dem Löschen zu sehen ist
        const old = d.phase === 'ended' && !d.keep;
        if (old) d.keep = Math.min(d.endedAt + OLD_KEEP_MS, Date.now() + KEEP_MS);
        if (d.phase === 'ended' && Date.now() > d.keep) { expired = true; continue; }
        const L = revive(d);
        if (old) L.dirty = true;
        leagues.set(L.code, L);
        if (isOpen(L) && Date.now() >= L.endsAt) endLeague(L, L.endsAt);
        if (L.gone) expired = true;
      } catch (e) { console.error('Tabellen-Spiel nicht wiederhergestellt:', e.message); }
    }
    ready = true;
    if (expired) save(); // Frist lief ab, während der Server aus war: gleich auch aus der Datei
    if (leagues.size) console.log(`${leagues.size} Tabellen-Spiel(e) wiederhergestellt.`);
  })();
  // Zeit abgelaufen → beenden; alte Auswertungen löschen; Lebenszeichen für die Verbindungen; geändert → speichern
  const PING = 'event: ping\ndata: 1\n\n';
  let tick = 0;
  setInterval(() => {
    const now = Date.now();
    let changed = false;
    for (const [code, L] of leagues) {
      if (isOpen(L) && now >= L.endsAt) { endLeague(L, L.endsAt); changed = true; if (L.gone) continue; }
      if (isLate(L) && (L.feed.length || [...L.players.values()].some((P) => P.last))) { L.feed = []; for (const P of L.players.values()) P.last = null; L.dirty = true; }
      if ((!isOpen(L) && now > keepUntil(L)) || app.hostGone(L.teacherId)) { drop(L); leagues.delete(code); changed = true; continue; }
      if (L.dirty) changed = true;
    }
    if (++tick % 5 === 0) for (const L of leagues.values()) {
      for (const r of L.teacherClients) r.write(PING);
      for (const r of gate.clients(L)) r.write(PING);
      for (const set of L.studentClients.values()) for (const r of set) r.write(PING);
    }
    if (changed) save();
  }, 5e3).unref();
  function drop(L) {
    gate.close(L);
    for (const r of L.teacherClients) r.end();
    for (const set of L.studentClients.values()) for (const r of set) { sseSend(r, { role: 'student', kicked: true, gone: true }); r.end(); }
    for (const t of L.tracks.values()) app.clearSelfTimers(t);
    clearTimeout(L._tT); clearTimeout(L._mT);
  }

  // ------------------------------------------------------------ Lehrkraft
  /** Farbe + Design des Tabellen-Spiels (gilt für Beamer, Menü und alle Quizze); fehlt = wie das erste Quiz */
  function styleOf(body, fallback = {}) {
    const theme = app.THEMES.includes(body.theme) ? body.theme : app.THEMES.includes(fallback.theme) ? fallback.theme : 'violett';
    const bd = app.designOf(body.design), fd = app.designOf(fallback.design);
    const d = body.design === '' ? null : app.DESIGNS.includes(bd) ? bd : app.DESIGNS.includes(fd) ? fd : null;
    return { theme, design: d };
  }
  const mine = (teacher, code) => { const L = leagues.get(code); return L && teacher && L.teacherId === teacher.id ? L : null; };

  /**
   * Starten: { surveyIds: [...], levels: [0..3] (optional), single (optional), pick: { sid: Stufe } (optional), minutes, title, dir }
   * Das erste Quiz entscheidet: mit Stufen → je Stufe eine Tabelle, dann nur Quizze mit Stufen;
   * ohne Stufen (oder single: true) → eine Tabelle, Quizze mit Stufen spielen darin genau eine Stufe (pick[sid]).
   */
  route('POST', '/api/leagues', auth((req, res, ctx) => {
    const { teacher, body } = ctx;
    const ids = [...new Set((Array.isArray(body.surveyIds) ? body.surveyIds : []).map((x) => str(x, 24)).filter(Boolean))].slice(0, MAX_SURVEYS);
    if (!ids.length) return send(res, 400, { error: 'Bitte mindestens ein Quiz auswählen.' });
    const minutes = int(body.minutes, 5, MAX_MIN, 90);
    const running = [...leagues.values()].filter((L) => L.teacherId === teacher.id && isOpen(L));
    if (running.length >= 5) return send(res, 400, { error: 'Du hast schon 5 laufende Tabellen-Spiele. Bitte eines beenden.' });
    const list = [];
    for (const sid of ids) {
      const tid = app.ownerOf(ctx, sid);
      const s = tid && app.loadSurveys(tid)[sid];
      if (!s) return send(res, 404, { error: 'Ein Quiz wurde nicht gefunden.' });
      if (app.deckBlocked(s.id)) return send(res, 403, { error: `„${s.title}“ ist gesperrt. Den Grund siehst du im Editor.` });
      if (!s.questions.some(scored)) return send(res, 400, { error: `„${s.title}“ hat keine Quizfragen.` });
      list.push(s);
    }
    const tiered = body.single !== true && !!list[0].levels;
    if (tiered && list.some((s) => !s.levels)) return send(res, 400, { error: 'Mit mehreren Stufen lassen sich keine Quizze ohne Stufen mitspielen.' });
    const pick = body.pick && typeof body.pick === 'object' ? body.pick : {};
    const want = Array.isArray(body.levels) ? new Set(body.levels.map((x) => int(x, 0, 3, -9)).filter((x) => x >= 0)) : null;
    const surveys = [];
    for (const s of list) {
      const versions = {};
      const one = !tiered && s.levels ? int(pick[s.id], 0, 3, -9) : NO_LEVEL; // eine Tabelle: gewählte Stufe dieses Quizzes
      if (one === -9) return send(res, 400, { error: `Bitte für „${str(s.title, 80) || 'Ohne Titel'}“ eine Stufe wählen.` });
      const lvs = tiered ? [0, 1, 2, 3].filter((l) => !want || !want.size || want.has(l)) : [NO_LEVEL];
      for (const lv of lvs) {
        const fl = tiered ? lv : one; // Fragen dieser Stufe (NO_LEVEL = alle)
        const src = fl === NO_LEVEL ? s : { ...s, levels: false, questions: s.questions.filter((q) => q.lvl === fl).map(({ lvl, ...q }) => q) };
        const survey = app.cleanSurvey(src);
        app.renewRanges(survey.questions); // ein Bereich für das ganze Spiel, damit die Tabelle fair bleibt
        const max = survey.questions.reduce((n, q) => n + app.maxPoints(q), 0);
        if (max) versions[lv] = { survey, max, q: survey.questions.filter((q) => q.type !== 'content' && q.type !== 'video').length };
      }
      if (one !== NO_LEVEL && !versions[NO_LEVEL]) return send(res, 400, { error: `In „${str(s.title, 80) || 'Ohne Titel'}“ hat die Stufe „${LEVEL_NAMES[one]}“ keine Quizfragen.` });
      if (Object.keys(versions).length) surveys.push({ sid: s.id, title: str(s.title, 200) || 'Ohne Titel', versions });
    }
    const tiers = [...new Set(surveys.flatMap((v) => Object.keys(v.versions).map(Number)))].sort((a, b) => a - b);
    if (!tiers.length) return send(res, 400, { error: 'In den gewählten Stufen gibt es keine Quizfragen.' });
    const now = Date.now();
    const L = {
      code: app.newCode(), teacherId: teacher.id, title: str(body.title, 80) || 'Tabellen-Spiel', ...styleOf(body, list[0]), dir: str(body.dir, 24) || null, ...(app.knownLang(body.lang) ? { lang: body.lang } : {}), ...(body.shuffle === false ? { shuffle: false } : {}), ...(body.gate === false ? { noGate: true } : {}), ...(body.full === true ? { full: true } : {}), ...(body.maps === true && app.mapsOn() ? { maps: true } : {}), ...(body.errors === true && !app.errorsOff(teacher.id) ? { errors: true } : {}),
      createdAt: now, endsAt: now + minutes * 60e3, phase: 'open', endedAt: 0, tiers, surveys, players: new Map(), tracks: new Map(),
      teacherClients: new Set(), studentClients: new Map(), feed: [], evSeq: 0, lastActivity: now, dirty: true,
    };
    L.hooks = hooksFor(L);
    leagues.set(L.code, L);
    save();
    send(res, 200, { code: L.code });
  }));
  route('GET', '/api/leagues', auth((req, res, { teacher }) => {
    send(res, 200, [...leagues.values()].filter((L) => L.teacherId === teacher.id).sort((a, b) => b.createdAt - a.createdAt)
      .map((L) => ({ code: L.code, title: L.title, phase: L.phase, createdAt: L.createdAt, endsAt: L.endsAt, endedAt: L.endedAt || 0, keepUntil: keepUntil(L), players: L.players.size, tiers: L.tiers.map(lvName), levels: L.tiers[0] !== NO_LEVEL, now: Date.now() })));
  }));
  route('GET', '/api/leagues/:code/stream', (req, res, { teacher, params }) => {
    const L = mine(teacher, params.code);
    if (!L) return send(res, teacher ? 404 : 401, { error: teacher ? 'Tabellen-Spiel nicht gefunden' : 'Bitte anmelden.' });
    sseOpen(res);
    L.teacherClients.add(res);
    codes.trust(app.clientIp(req), L.code);
    sseSend(res, teacherState(L));
    req.on('close', () => L.teacherClients.delete(res));
  });
  /** Fehlerheft: mit ?pid= für eine Person, sonst für alle zusammen ohne Namen */
  route('GET', '/api/leagues/:code/errors', auth((req, res, { teacher, params, query }) => {
    const L = mine(teacher, params.code), pid = str(query.get('pid'), 40);
    if (!L) return send(res, 404, { error: 'Tabellen-Spiel nicht gefunden' });
    const P = pid ? L.players.get(pid) : null;
    send(res, 200, !L.errors || (pid && !P) ? { list: [], slips: [] } : hostErrors(L, P));
  }));
  const hostErrors = (L, P = null) => ({ ...(P ? {} : { all: activeIn(L), ...curriculumOf(L) }), goals: goalsOfLeague(L, P), list: P ? errsOf(L, P, { solved: true, host: true }) : errsAll(L), slips: slipsOf(L, P) });
  route('POST', '/api/leagues/:code/control', auth((req, res, { teacher, params, body }) => {
    const L = mine(teacher, params.code);
    if (!L) return send(res, 404, { error: 'Tabellen-Spiel nicht gefunden' });
    switch (body.action) {
      case 'admit':
      case 'refuse': { // Warteraum (joinguard.js)
        const n = gate[body.action](L, str(body.pid, 40));
        if (!n && body.action === 'admit' && L.players.size >= MAX_PLAYERS) return send(res, 409, { error: 'Das Spiel ist voll.' });
        return send(res, 200, { ok: true, n });
      }
      case 'end': endLeague(L); break;
      case 'style': {
        Object.assign(L, styleOf(body, L));
        if (typeof body.maps === 'boolean') L.maps = body.maps && app.mapsOn();
        L.dirty = true;
        pushTeacher(L);
        pushStudents(L);
        break;
      }
      case 'errors': {
        if (typeof body.on !== 'boolean') return send(res, 400, { error: 'Unbekannte Aktion' });
        if (body.on && app.errorsOff(L.teacherId)) return send(res, 403, { error: 'Das Fehlerheft ist in deiner Organisation abgeschaltet.' });
        setErrors(L, body.on);
        save(); // Ausgeschaltet: auch aus der Datei
        pushTeacher(L);
        pushStudents(L);
        break;
      }
      case 'extend': {
        // Zeit ändern (+/− Minuten); nach dem Ende geht es damit weiter (neue Endzeit ab jetzt)
        const m = int(body.minutes, -MAX_MIN, MAX_MIN, 0);
        const now = Date.now();
        if (!isOpen(L)) { if (m <= 0) return send(res, 400, { error: 'Bitte eine Dauer angeben.' }); L.phase = 'open'; L.endedAt = 0; L.keep = 0; L.rev = (L.rev || 0) + 1; L.endsAt = now + m * 60e3; }
        else L.endsAt = Math.min(L.createdAt + MAX_MIN * 60e3, Math.max(now + 60e3, L.endsAt + m * 60e3));
        pushTeacher(L);
        pushStudents(L);
        break;
      }
      case 'neutralName':
      case 'rename': {
        const P = L.players.get(str(body.pid, 40));
        if (!P) return send(res, 404, { error: 'Diese Person ist nicht mehr im Spiel.' });
        const { name, status, error } = app.playerName(L.players, P, body);
        if (error) return send(res, status, { error });
        P.name = name;
        if (P.last) P.last.name = name;
        for (const e of L.feed) if (e.pid === P.id) e.name = name;
        const participant = trackOf(L, P)?.participants.get(P.id);
        if (participant) participant.name = name;
        pushTeacher(L);
        pushStudents(L);
        break;
      }
      case 'kick': {
        const P = L.players.get(str(body.pid, 40));
        if (!P) break;
        const t = trackOf(L, P);
        if (t) clearRun(t, P.id);
        L.players.delete(P.id);
        const set = L.studentClients.get(P.id);
        if (set) for (const r of set) { sseSend(r, { role: 'student', kicked: true }); r.end(); }
        L.studentClients.delete(P.id);
        L.feed = L.feed.filter((e) => e.pid !== P.id);
        pushTeacher(L);
        pushMenus(L);
        break;
      }
      case 'delete': {
        if (isOpen(L)) return send(res, 409, { error: 'Bitte zuerst beenden.' });
        drop(L);
        leagues.delete(L.code);
        save();
        break;
      }
      default: return send(res, 400, { error: 'Unbekannte Aktion' });
    }
    L.dirty = true;
    send(res, 200, { ok: true });
  }));

  // ------------------------------------------------------------ Spieler (dieselben Adressen wie bei Sitzungen, server.js leitet weiter)
  const player = (L, pid, token) => { const P = L && L.players.get(String(pid || '')); return P && safeEqual(P.token, String(token || '')) ? P : null; };
  const waiter = (L, pid, token) => (L ? gate.find(L, pid, (P) => safeEqual(P.token, String(token || ''))) : null);
  const freeName = (L, base, waiting = true) => {
    const taken = new Set([...[...L.players.values()].map((p) => p.name), ...(waiting ? gate.names(L) : [])].map((x) => x.toLowerCase()));
    let name = base, n = 2;
    while (taken.has(name.toLowerCase())) name = `${base.slice(0, 17)} ${n++}`;
    return name;
  };
  const gate = app.joinGate({
    enter(L, P, clients) {
      P.name = freeName(L, P.name, false);
      L.players.set(P.id, P);
      if (clients.size) { L.studentClients.set(P.id, clients); sseAll(clients, studentState(L, P)); }
      pushTeacher(L);
    },
    pull(L, pid) {
      const P = L.players.get(pid);
      if (!P || P.cur || P.last || Object.keys(P.best).length) return null;
      const clients = L.studentClients.get(pid) || new Set();
      L.players.delete(pid); L.studentClients.delete(pid);
      pushTeacher(L);
      return { p: P, clients };
    },
    full: (L) => L.players.size >= MAX_PLAYERS,
    wait: (L, P, clients) => sseAll(clients, app.waitState(L, P)),
    bye: app.byeClients,
    changed: (L) => pushTeacher(L),
  });
  /** Platz und Punkte für die Rückkehr-Karte auf dem Gerät */
  function standOf(L, P) {
    const tb = P.tier == null ? null : tables(L).find((x) => x.lv === P.tier), me = tb && tb.rows.find((r) => r.id === P.id);
    return me ? { rank: me.rank, n: tb.rows.length, score: me.score } : null;
  }
  function peek(req, res, { params, query, more }) {
    const L = leagues.get(params.code);
    const P = player(L, query.get('pid'), query.get('token')) || waiter(L, query.get('pid'), query.get('token'));
    if (!isOpen(L) && !P) return send(res, 404, { error: 'Diese Sitzung gibt es nicht (mehr).' });
    // ein beendetes Spiel bleibt für Mitspielende sichtbar (Endstand), ended nur für die anderen
    send(res, 200, { front: app.playerInfo(true), title: L.title, lang: app.codeLang(params.code), ...(app.knownLang(L.lang) ? { langFixed: true } : {}), ended: !isOpen(L) && !P, league: true, ...(L.full ? { full: true } : {}), teams: false, world: false, member: !!P, name: P?.name, endsAt: L.endsAt, ...(P ? { over: !isOpen(L), keepUntil: keepUntil(L), keepDays: app.keepMs(L.teacherId) / 864e5, now: Date.now(), theme: L.theme, design: L.design || null, maps: mapsOf(L), avatar: P.avatar || null, stand: standOf(L, P) } : {}), ...more });
  }
  function join(req, res, { params, body }) {
    const L = leagues.get(params.code);
    if (!isOpen(L)) return send(res, 404, { error: 'Diese Sitzung gibt es nicht (mehr).' });
    if (L.players.size >= MAX_PLAYERS) return send(res, 400, { error: 'Das Spiel ist voll.' });
    let name = str(body.name, 20);
    if (!name) return send(res, 400, { error: 'Bitte einen Spitznamen eingeben.' });
    name = freeName(L, name);
    const P = { id: id(6), token: id(16), name, joinedAt: Date.now(), tier: null, best: {}, cur: null, last: null };
    if (body.avatar && typeof body.avatar === 'object') P.avatar = app.avatarOf(body.avatar);
    const how = gate.arrive(L, P);
    if (how === 'full') return send(res, 400, { error: 'Das Spiel ist voll.' });
    codes.trust(app.clientIp(req), L.code);
    if (how === 'in') { L.players.set(P.id, P); pushTeacher(L); }
    send(res, 200, { pid: P.id, token: P.token, name: P.name });
  }
  function stream(req, res, { params, query }) {
    const L = leagues.get(params.code);
    const waits = waiter(L, query.get('pid'), query.get('token'));
    const P = waits || player(L, query.get('pid'), query.get('token'));
    if (!P) return send(res, 403, { error: 'Nicht (mehr) Teil der Sitzung.' });
    sseOpen(res, true);
    if (waits) gate.link(L, P.id, res); // lässt gleich ein oder zeigt die Warteansicht
    else {
      if (!L.studentClients.has(P.id)) L.studentClients.set(P.id, new Set());
      app.addStream(L.studentClients.get(P.id), res);
      sseSend(res, studentState(L, P));
      pushTeacher(L);
      gate.linked(L, P.id);
    }
    req.on('close', () => {
      gate.unlink(L, P.id, res);
      const set = L.studentClients.get(P.id);
      if (set) { set.delete(res); if (!set.size) L.studentClients.delete(P.id); }
      pushTeacher(L);
    });
  }
  /** Antwort im laufenden Durchlauf (gleiche Prüfung und Auswertung wie im eigenen Tempo) */
  function answer(req, res, { params, body }) {
    const L = leagues.get(params.code);
    const P = player(L, body.pid, body.token);
    if (!P) return send(res, 403, { error: 'Nicht (mehr) Teil der Sitzung.' });
    if (limited('ans:' + P.id, 30, 10e3)) return send(res, 429, { error: 'Langsam :)' });
    const t = isOpen(L) ? trackOf(L, P) : null;
    if (!t) return send(res, 409, { error: isOpen(L) ? 'Wähle zuerst ein Quiz.' : 'Das Spiel ist beendet.' });
    const r = app.submitAnswer(t, P.id, body);
    if (r.error) return send(res, 400, r);
    book(L, P, t);
    L.lastActivity = Date.now();
    pushTeacher(L);
    send(res, 200, { ok: true, state: studentState(L, P) });
  }
  /** vor/zurück im Durchlauf; hinter der letzten Frage = Ergebnis abgeben */
  function nav(req, res, { params, body }) {
    const L = leagues.get(params.code);
    const P = player(L, body.pid, body.token);
    if (!P) return send(res, 403, { error: 'Nicht (mehr) Teil der Sitzung.' });
    if (limited('nav:' + P.id, 40, 10e3)) return send(res, 429, { error: 'Langsam :)' });
    const t = isOpen(L) ? trackOf(L, P) : null;
    const tp = t && t.participants.get(P.id);
    if (!tp) return send(res, 409, { error: 'Gerade nicht möglich.' });
    const steps = app.selfSteps(t);
    const len = t.survey.questions.length;
    const pos = app.selfPos(t, tp);
    const k = pos >= len ? steps.length : steps.indexOf(pos);
    // nur vorwärts, außer eine Umfrage weiter hinten lässt sich noch ändern
    if (body.dir === 1 && app.onHold(tp, t.survey.questions[pos])) return send(res, 409, { error: 'Einen Moment noch …' });
    if (body.dir === -1 && !app.selfMayBack(t, tp, k)) return send(res, 409, { error: 'Hier geht es nur vorwärts.' });
    const nk = Math.max(0, Math.min(steps.length, k + (body.dir === -1 ? -1 : 1)));
    tp.pos = nk >= steps.length ? len : steps[nk];
    if (tp.pos >= len) finish(L, P, t); else pushTeacher(L);
    const st = studentState(L, P);
    for (const r of L.studentClients.get(P.id) || []) sseSend(r, st);
    send(res, 200, { ok: true, state: st });
  }
  /** Quiz starten (bzw. neu starten): { sid, lv } */
  route('POST', '/api/s/:code/lg-play', (req, res, { params, body }) => {
    const L = leagues.get(params.code);
    const P = player(L, body.pid, body.token);
    if (!P) return send(res, 403, { error: 'Nicht (mehr) Teil der Sitzung.' });
    if (!isOpen(L)) return send(res, 409, { error: 'Das Spiel ist beendet.' });
    if (limited('lgp:' + P.id, 20, 60e3)) return send(res, 429, { error: 'Langsam :)' });
    const sid = str(body.sid, 24);
    const lv = int(body.lv, NO_LEVEL, 3, -9);
    const v = L.surveys.find((x) => x.sid === sid);
    if (!v || !v.versions[lv]) return send(res, 404, { error: 'Dieses Quiz gibt es hier nicht.' });
    const old = trackOf(L, P);
    book(L, P, old);
    if (old) clearRun(old, P.id);
    const t = L.tracks.get(tkey(sid, lv)) || makeTrack(L, sid, lv);
    clearRun(t, P.id);
    t.participants.set(P.id, { id: P.id, name: P.name, score: 0, joinedAt: Date.now(), pos: null, seen: {} });
    P.cur = { sid, lv, at: Date.now(), from: enter(L, P, sid, lv) };
    P.last = null;
    L.lastActivity = Date.now();
    pushTeacher(L);
    if (P.cur.from != null) pushMenus(L); // Plätze der anderen können sich ändern
    const st = studentState(L, P);
    for (const r of L.studentClients.get(P.id) || []) sseSend(r, st);
    send(res, 200, { ok: true, state: st });
  });
  /** eigenes Fehlerheft; die Lösungen kommen erst nach dem Ende dazu */
  route('POST', '/api/s/:code/lg-errors', (req, res, { params, body }) => {
    const L = leagues.get(params.code);
    const P = player(L, body.pid, body.token);
    if (!P) return send(res, 403, { error: 'Nicht (mehr) Teil der Sitzung.' });
    if (limited('lge:' + P.id, 30, 60e3)) return send(res, 429, { error: 'Langsam :)' });
    send(res, 200, { list: L.errors ? errsOf(L, P, { solved: !isOpen(L), own: !isOpen(L) }) : [], slips: L.errors && !isOpen(L) ? slipsOf(L, P) : [], goals: L.errors && !isOpen(L) ? goalsOfLeague(L, P) : [] });
  });
  /** Quiz abbrechen (zählt nicht) bzw. Ergebnis-Anzeige schließen */
  route('POST', '/api/s/:code/lg-quit', (req, res, { params, body }) => {
    const L = leagues.get(params.code);
    const P = player(L, body.pid, body.token);
    if (!P) return send(res, 403, { error: 'Nicht (mehr) Teil der Sitzung.' });
    const t = trackOf(L, P);
    book(L, P, t);
    if (t) clearRun(t, P.id);
    P.cur = null;
    if (body.seen) P.last = null;
    pushTeacher(L);
    const st = studentState(L, P);
    for (const r of L.studentClients.get(P.id) || []) sseSend(r, st);
    send(res, 200, { ok: true, state: st });
  });

  return {
    /** Sperren (moderation.js): Präsentationen hinter einem Code; laufende Spiele mit einer gesperrten beenden */
    decksOf: (code) => (leagues.get(code)?.surveys || []).map((v) => v.sid),
    endDeck: (sid) => { for (const L of leagues.values()) if (L.surveys.some((v) => v.sid === sid)) endLeague(L); },
    /** Organisation hat das Fehlerheft abgeschaltet: Gesammeltes in allen Spielen ihrer Mitglieder löschen */
    dropErrors() {
      let n = 0;
      for (const L of leagues.values()) if (app.errorsOff(L.teacherId)) { if (L.errors) { setErrors(L, false); L.dirty = true; pushStudents(L); n++; } pushTeacher(L); }
      if (n) save(); // auch aus der Datei
    },
    /** Organisation hat die Speicherdauer verkürzt: gilt auch für beendete Spiele; laufende richten sich beim Ende danach */
    trim() {
      for (const L of [...leagues.values()]) {
        const ms = app.keepMs(L.teacherId);
        if (isOpen(L)) { pushTeacher(L); pushStudents(L); continue; }
        if (!ms) { letGo(L); continue; }
        L.keep = Math.min(keepUntil(L), L.endedAt + ms);
        pushTeacher(L); pushStudents(L);
      }
      save();
    },
    /** Laufende Spiele eines Kontos */
    openOf: (tid) => [...leagues.values()].filter((L) => L.teacherId === tid && isOpen(L)).length,
    /** Konto speichert nicht mehr auf dem Server (localorgs.js): beendete Spiele samt Ergebnissen löschen */
    removeTeacher(tid) { for (const L of [...leagues.values()]) if (L.teacherId === tid) letGo(L); save(); },
    hostOf: (code) => leagues.get(code)?.teacherId,
    startOf: (code) => leagues.get(code)?.createdAt,
    isMember: (code, pid, token) => !!(player(leagues.get(code), pid, token) || waiter(leagues.get(code), pid, token)),
    langOf: (code) => leagues.get(code)?.lang,
    has: (code) => leagues.has(code),
    codes: () => leagues.keys(),
    /** Kennzahlen für die Auslastungs-Messung (metrics.js) */
    stats: (code) => {
      const L = leagues.get(code);
      if (!L) return null;
      let conns = L.teacherClients.size;
      for (const set of L.studentClients.values()) conns += set.size;
      return { kind: 'league', teacherId: L.teacherId, createdAt: L.createdAt, participants: L.players.size, conns, phase: L.phase, endedAt: L.endedAt || 0 };
    },
    save,
    /** Bilder der Quizze gelten als benutzt (gcMedia in server.js) */
    media: () => JSON.stringify([...leagues.values()].map((L) => L.surveys)),
    peek, join, stream, answer, nav,
  };
};
