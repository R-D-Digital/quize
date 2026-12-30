/* Spieler-Test: eine Präsentation allein im eigenen Tempo ausprobieren (Startdialog → Testen → Spieler).
 *
 * - Gezeigt wird die echte Teilnehmer-Seite bildschirmfüllend auf dem Gerät, auf dem getestet wird (Gegenstück: probeMode in student.js).
 * - Der Test läuft immer lokal: engine() übernimmt die Rolle des Servers für genau eine Person. Regeln und Punkte wie dort (selfStudentState,
 *   submitAnswer und gradeParts in server.js) – wer sie ändert, ändert sie auch hier. Vergleich: test/player-test-browser.js
 * - Ältere Apps starten Tests noch als Sitzung mit „test: true“. Der Server speichert davon keine Ergebnisse. */
'use strict';
window.PlayerTest = (() => {
  const LATE = 700; // wie LATE_MS in server.js

  // Lesezeit und Schutz vor Durchklicken wie in server.js (Vergleich: test/pace-guard.js)
  /** Zeichen, die man bei einer Aufgabe lesen muss (Bilder zählen wie ein paar Wörter); head = auch die Frage (ohne eigene Lesezeit) */
  function readChars(q, head) {
    const n = (list) => (Array.isArray(list) ? list : []).reduce((a, x) => a + String(x == null ? '' : typeof x === 'object' ? x.text || '' : x).length, 0);
    return (head ? String(q.title || '').length + (q.image ? 25 : 0) : 0) + String(q.text || '').length + (q.optionImages || []).filter(Boolean).length * 12 + n(q.options) + n(q.pairs) + n(q.groups) + n(q.statements);
  }
  /** Handgriffe: So viele Sekunden braucht ein Teil (Karte, Paar, Lücke, Kreuz), wenn man es gut kann. In 3D kommt der Weg dazu */
  const PART_SEC = { quiz: .4, group: .9, gap: 1.2, match: 1.2, ranking: 1.2 };
  /** So lange gibt es die vollen Punkte – knapp bemessen, nur wer es wirklich kann, schafft das: 1,5 s ankommen, schnell lesen (35 Zeichen je s),
   *  dazu die Handgriffe je nach Aufgabe (Schätzfrage 1,5 s, sonst PART_SEC je Teil). Höchstens 40 % der Zeit. Minispiele: ein Viertel der Zeit.
   *  world = 3D: Frage und Weg zählen dazu */
  function graceMs(q, total, world) {
    if (q.mini) return total * .25;
    const parts = !isPartial(q) ? 0 : q.type === 'gap' ? gapParse(q.text).words.length : (q.options || []).length;
    const sec = 1.5 + readChars(q, world || q.during || !q.readTime) / 35 + (q.type === 'estimate' ? 1.5 : parts * (world ? 3.5 : PART_SEC[q.type])) + (world ? 3 : 0);
    return Math.min(total * .4, sec * 1000);
  }
  /** Punkte, die jetzt noch zu holen sind: in der ersten Phase (graceMs) alle, danach sofort mindestens einer weniger und gleichmäßig sinkend
   *  bis auf die Hälfte beim Ablauf. Ohne Zeitlimit (total 0) immer alle */
  function pointsLeft(q, max, left, total, world) {
    if (!total) return max;
    const grace = graceMs(q, total, world);
    if (total - left <= grace) return max;
    return Math.max(1, Math.min(max - 1, Math.round(max * (0.5 + 0.5 * Math.max(0, left) / (total - grace)))));
  }
  /** Eigenes Tempo, Schutz vor Durchklicken: Antworten sind erst 1 s nach dem Erscheinen wählbar, nach dem Antworten geht es erst nach 1 s weiter.
   *  Nicht bei Minispielen und beim Schreiben (dort dauert es ohnehin länger). Mit Lesezeit sind die Antworten sofort nach deren Ende frei,
   *  „Weiter“ ist nach einer Umfrage („Danke!“) und nach der letzten Aufgabe sofort frei */
  const lockMs = (q) => (q.mini || ['content', 'video', 'wordcloud', 'open'].includes(q.type) ? 0 : 1000);

  const shuffled = (n) => {
    const a = [...Array(n).keys()];
    for (let i = n - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
    return a;
  };
  /** Kopie der Fragen, gemischt wie beim Start einer Sitzung (mixTasks und shuffleSurvey) */
  function prepare(questions, mix) {
    const list = JSON.parse(JSON.stringify(questions));
    if (window.EstRange) EstRange.renew(list); // die Demo der Webseite hat feste Bereiche
    for (const q of list) {
      if (q.type === 'match' || q.type === 'group') { // ganz leere Zeilen aus dem Editor nicht mitspielen
        const keep = q.options.map((_, i) => i).filter((i) => q.options[i] || q.optionImages?.[i] || q.pairs?.[i]);
        if (keep.length >= 2 && keep.length < q.options.length) for (const k of ['options', 'optionImages', 'optionCredits', 'pairs', 'correct']) if (q[k]) q[k] = keep.map((i) => q[k][i]);
      }
      const rank = q.type === 'ranking' && isScored(q);
      const choice = mix && q.type === 'quiz' && !q.mini && !q.tf && q.options.length > 1;
      if (!rank && !choice && q.type !== 'group') continue;
      const right = rank ? rankRight(q) : null;
      let perm = shuffled(q.options.length);
      if (rank && perm.every((o, i) => o === right[i])) perm = [...perm.slice(1), perm[0]]; // nie schon fertig sortiert
      q.options = perm.map((i) => q.options[i]);
      for (const k of ['optionImages', 'optionCredits', ...(q.type === 'quiz' ? ['misconceptions'] : [])]) if (q[k]) q[k] = perm.map((i) => q[k][i]);
      if (q.type === 'group') q.correct = perm.map((i) => q.correct[i]);
      else q.correct = (rank ? right : q.correct).map((o) => perm.indexOf(o));
      if (choice) q.correct.sort((a, b) => a - b);
    }
    return list;
  }
  /** Frage ohne Lösung (publicQuestion) */
  function pub(q) {
    const { correct, keptCorrect, notes, video, start, end, hostTimer, material, creditTitle, credit2Title, bgCreditTitle, optionCredits, aim, insights, misconceptions, sign, ...rest } =
      q.type === 'gap' || q.type === 'match' ? publicTask(q) : q; // Gruppieren und Ranking sind schon gemischt
    return q.type === 'content' ? { ...rest, creditTitle, credit2Title, bgCreditTitle } : rest;
  }
  function solution(q) {
    if (q.type === 'gap') return gapParse(q.text).words;
    if (q.type === 'ranking') return rankRight(q);
    if (q.type !== 'match') return q.correct;
    const order = matchOrder(q);
    return q.pairs.map((_, i) => order.indexOf(i));
  }
  const isOrder = (list, n) => list.length === n && new Set(list).size === n && list.every((x) => Number.isInteger(x) && x >= 0 && x < n);
  const fail = (message) => { throw new Error(message); };
  /** Aufgabe mit mehreren Teilen (gradeParts) */
  function gradeParts(q, v) {
    const list = Array.isArray(v) ? v : [v];
    const done = (value, hits, of, wrong = 0) => ({ value, hits, of, share: Math.max(0, hits - wrong) / of, correct: hits === of && !wrong });
    if (q.type === 'gap') {
      const { words } = gapParse(q.text);
      if (!words.length) fail('Ce texte à trous n’a pas de trous.');
      const got = list.slice(0, words.length).map((x) => words.find((w) => w.toLowerCase() === String(x ?? '').trim().toLowerCase()));
      if (got.length !== words.length || got.some((x) => !x)) fail('Remplissez tous les trous.');
      if (new Set(got).size !== got.length) fail('Chaque mot ne peut apparaître qu’une fois.');
      return done(got, got.filter((w, i) => w === words[i]).length, words.length);
    }
    const n = q.options.length;
    if (q.type === 'quiz') {
      const got = [...new Set(list.filter((x) => Number.isInteger(x) && x >= 0 && x < n))].sort((a, b) => a - b);
      if (!got.length) fail('Choisissez une réponse.');
      const hits = got.filter((x) => q.correct.includes(x)).length;
      return done(got, hits, q.correct.length, got.length - hits);
    }
    if (q.type === 'ranking') {
      if (!isOrder(list, n)) fail('Triez toutes les options.');
      const right = rankRight(q);
      return done(list, list.filter((x, i) => x === right[i]).length, n);
    }
    if (q.type === 'match') {
      if (!isOrder(list, n)) fail('Associez tous les éléments.');
      const order = matchOrder(q), key = (x) => String(x).trim().toLowerCase();
      return done(list, list.filter((c, i) => key(q.pairs[order[c]]) === key(q.pairs[i])).length, n);
    }
    if (list.length !== n || list.some((g) => !Number.isInteger(g) || g < 0 || g >= q.groups.length)) fail('Classez toutes les cartes.');
    return done(list, list.filter((g, i) => g === q.correct[i]).length, n);
  }

  /** Sitzung im eigenen Tempo für eine Person, nur im Arbeitsspeicher. push(stand) meldet abgelaufene Zeit. */
  function engine(deck, { mix = true, change = true, guard = true, push = () => {}, name = 'Test', avatar = randomEmojiAva() } = {}) {
    const qs = prepare(deck.questions, mix), len = qs.length;
    // wie im eigenen Tempo: Videos nur mit Link, ohne Spielpausen der Live-Sitzung
    const steps = qs.map((_, i) => i).filter((i) => (qs[i].type !== 'video' || qs[i].video) && !(qs[i].type === 'content' && qs[i].mini));
    const quiz = qs.some(isScored), answers = new Map(), seen = new Map(), timers = new Set();
    let pos = steps[0] ?? len, score = 0, seq = 0, clip = false, hold = null; // hold = gerade erst geantwortet (p.hold in server.js), clip = Stück Video nach der Haltepunkt-Frage (wie p.clip in server.js)
    const video = () => (qs[pos]?.type === 'video' ? videoPart(qs[pos].id, videoHead(qs, pos)) : clip && videoTail(qs, pos) ? videoPart(qs[pos].id + ':v', videoTail(qs, pos)) : null);

    function timing(q) {
      const at = seen.get(q.id);
      if (!at || q.type === 'content') return { startsAt: 0, deadline: 0, total: 0, openAt: 0 };
      const lead = (q.mini ? MiniGames.INTRO : q.readTime || 0) * 1000, open = at + lead; // Minispiele: erst die Anleitung (wie selfLead in server.js)
      const total = isScored(q) && q.time && !q.during ? q.time * 1000 : 0;
      return { open, startsAt: lead ? open : 0, deadline: total ? open + total : 0, total, openAt: guard && !q.mini ? open + (lead ? 0 : lockMs(q)) : 0 };
    }
    function touch(q) {
      if (q.type === 'content' || seen.has(q.id)) return;
      seen.set(q.id, Date.now());
      const t = timing(q);
      if (!t.deadline) return;
      const id = setTimeout(() => { timers.delete(id); push(state()); }, t.deadline - Date.now() + LATE + 50);
      timers.add(id);
    }
    const over = (q) => { const t = timing(q); return !!t.deadline && Date.now() >= t.deadline + LATE; };
    /** kleinster Schritt, zu dem man zurück darf: nicht hinter eine aufgelöste Quizfrage */
    const floor = () => steps.reduce((f, i, k) => (isScored(qs[i]) && (answers.has(qs[i].id) || over(qs[i])) ? k + 1 : f), 0);
    /** wie selfMayBack in server.js: zurück nur zu einer Umfrage, deren Antwort sich noch ändern lässt */
    const changeable = (q) => change && !!q && !isScored(q) && ['choice', 'scale', 'ranking'].includes(q.type);
    const mayBack = (k) => !isScored(qs[steps[k]]) && steps.slice(floor(), Math.max(0, k)).some((i) => changeable(qs[i]));
    const stepAt = () => (pos >= len ? steps.length : steps.indexOf(pos));

    function state() {
      const q = qs[pos] || null, k = stepAt();
      const st = {
        role: 'student', seq: ++seq, now: serverTime(), words: Words.kind, title: deck.title, theme: deck.theme, design: deck.design || null,
        world: false, qa: false, hasQuiz: quiz, name, avatar, ...(typeof user !== 'undefined' && user?.answersFree ? { answersFree: true } : {}), ...(change ? {} : { lockAnswers: true }),
        ...(deck.outline ? { outline: sectionList(deck.outline, qs) } : {}),
        index: pos, total: len, no: '0', count: slideCount(qs), phase: 'open', question: q && pub(q), score,
        deadline: 0, deadlineTotal: 0, startsAt: 0,
        self: { step: q ? k + 1 : k, steps: steps.length, done: !q, back: mayBack(k), ...(quiz ? { players: 1 } : {}),
          ...(quiz && !q ? { rank: 1 } : {}) },
      };
      if (!q) return st;
      if (video()) { st.question = video(); st.myAnswer = null; if (clip) st.self.back = changeable(q); return st; }
      if (q.type === 'content') {
        const mats = (q.material || []).map((id) => (deck.materials || []).find((m) => m.id === id)).filter((m) => m && m.url);
        if (mats.length) st.slideMaterial = mats;
        return st;
      }
      touch(q);
      const t = timing(q), a = answers.get(q.id), clock = (ms) => (ms ? ms - Date.now() + serverTime() : 0);
      st.myAnswer = a ? a.value : null;
      if (isScored(q) && (a || over(q))) {
        st.reveal = { correct: isPartial(q) ? solution(q) : q.correct, wasCorrect: !!a?.correct, points: a?.points || 0, ...(a?.secs != null ? { secs: a.secs } : {}),
          ...(isPartial(q) ? { hits: a?.hits || 0, of: solution(q).length } : {}), ...(a?.times ? { times: a.times, ms: a.ms } : {}) };
        if (q.type === 'estimate') {
          const off = a ? Math.abs(a.value - q.correct) : null;
          Object.assign(st.reveal, { unit: q.unit || '', value: a ? a.value : null, off, offPct: a ? Math.round((off / (q.max - q.min || 1)) * 1000) / 10 : null });
        }
      } else if (!a) Object.assign(st, { startsAt: clock(t.startsAt), deadline: clock(t.deadline), deadlineTotal: t.total, ...(Date.now() < t.openAt ? { openAt: clock(t.openAt) } : {}) });
      if (a && hold?.qid === q.id && Date.now() < hold.to) st.holdTo = clock(hold.to);
      return st;
    }

    function nav({ dir, qid, video: end }) {
      if (end && qid !== video()?.id) return;
      const k = stepAt();
      if (dir !== -1 && !clip && hold && hold.qid === qs[pos]?.id && Date.now() < hold.to - 200) fail('Encore un instant …');
      if (dir === -1 && !(clip ? changeable(qs[pos]) : mayBack(k))) fail('Ici, on ne peut qu’avancer.');
      if (clip && dir === -1) { clip = false; return; }
      const next = Math.max(0, Math.min(steps.length, k + (dir === -1 ? -1 : 1)));
      if (dir !== -1 && !clip && videoTail(qs, pos)) { clip = true; return; }
      clip = false;
      pos = steps[next] ?? len;
    }

    function answer({ qid, value: v }) {
      const q = qs[pos];
      if (!q || q.type === 'content' || q.type === 'video' || clip || (qid && qid !== q.id)) fail('Cette question n’est pas ouverte actuellement.');
      touch(q);
      const t = timing(q), now = Date.now(), prev = answers.get(q.id);
      if (t.startsAt && now < t.startsAt - 200) fail('Ça commence bientôt …');
      if (now < t.openAt - 200) fail('Lisez d’abord, répondez ensuite.');
      if (t.deadline && now > t.deadline + LATE) fail('Le temps est écoulé.');
      const many = q.type === 'wordcloud' || q.type === 'open';
      if (prev && !many && (isScored(q) || !change)) fail('Vous avez déjà répondu.');
      const full = q.points || 10, max = pointsLeft(q, full, t.deadline - now, t.deadline ? t.total : 0);
      const secs = Math.round(Math.max(0, now - t.open) / 100) / 10;
      const save = (a) => {
        score += a.points || 0; answers.set(q.id, a);
        const ms = guard && !prev && isScored(q) && steps.at(-1) !== pos ? lockMs(q) : 0;
        hold = ms ? { qid: q.id, to: now + ms } : null;
      };
      const number = () => {
        const n = Number(String(v ?? '').replace(',', '.'));
        if (!Number.isFinite(n) || String(v ?? '').trim() === '') fail('Saisissez un nombre.');
        const f = 10 ** (q.decimals || 0);
        return Math.round(Math.max(q.min, Math.min(q.max, n)) * f) / f;
      };
      if (q.mini === 'sprint') {
        const race = MiniGames.race(v?.times);
        if (!race) fail('Trois manches valides doivent être envoyées ensemble. Un seul essai par personne.');
        return save({ ...race, value: [race.hit ? 0 : 1], correct: race.hit, points: Math.round(full * MiniGames.raceShare(race)) });
      }
      if (q.mini) {
        if (v?.pass === true) v = [1];
        else if (MiniGames.solved(q, v?.moves)) v = [0];
        else fail('L’énigme n’est pas encore résolue.');
      }
      if (isPartial(q)) {
        const g = gradeParts(q, v);
        return save({ ...g, secs, points: Math.round(max * g.share) });
      }
      if (q.type === 'choice' || q.type === 'quiz') {
        let list = [...new Set((Array.isArray(v) ? v : [v]).filter((n) => Number.isInteger(n) && n >= 0 && n < q.options.length))];
        if (!(q.type === 'choice' && q.multi)) list = list.slice(0, 1);
        if (!list.length) fail('Choisissez une réponse.');
        const correct = q.type === 'quiz' && q.correct.includes(list[0]);
        return save(q.type === 'quiz' ? { value: list, correct, secs, points: correct ? max : 0 } : { value: list });
      }
      if (q.type === 'estimate') {
        const n = number();
        if (!isScored(q)) return save({ value: n });
        const d = Math.abs(n - q.correct) / (q.max - q.min || 1); // Glockenkurve um die richtige Zahl (estPoints)
        return save({ value: n, correct: d <= 0.03, secs, points: d >= 0.15 ? 0 : Math.round(max * Math.exp(-((d / 0.06) ** 2) / 2)) });
      }
      if (q.type === 'scale') {
        const list = q.statements ? v : [v];
        if (!Array.isArray(list) || list.length !== (q.statements?.length || 1)) fail('Évaluez chaque affirmation.');
        const nums = list.map(Number);
        if (nums.some((n) => !Number.isInteger(n) || n < q.min || n > q.max)) fail('Valeur non valide.');
        return save({ value: q.statements ? nums : nums[0] });
      }
      if (q.type === 'ranking') {
        if (!Array.isArray(v) || !isOrder(v, q.options.length)) fail('Triez toutes les options.');
        return save({ value: v });
      }
      const texts = (Array.isArray(v) ? v : [v]).map((x) => String(x ?? '').trim().slice(0, q.type === 'open' ? 500 : 40)).filter(Boolean);
      if (!texts.length) fail(q.type === 'open' ? 'Saisissez quelque chose.' : 'Saisissez un mot.');
      const old = prev ? prev.value : [], room = (q.type === 'wordcloud' && q.repeat ? 60 : q.maxEntries || 1) - old.length;
      if (room <= 0) fail('Nombre maximal atteint.');
      save({ value: [...old, ...texts.slice(0, room).map((text) => (q.type === 'open' ? { text } : text))] });
    }

    return {
      state,
      /** Aufruf der Teilnehmer-Seite, die sonst /api/s/CODE/… fragt */
      call(path, body = {}) {
        if (path.endsWith('/nav')) nav(body);
        else if (path.endsWith('/answer')) answer(body);
        else if (!path.endsWith('/state')) return {};
        return { ok: true, state: state() };
      },
      destroy() { timers.forEach(clearTimeout); },
    };
  }

  /** Die Teilnehmer-Seite füllt den ganzen Bildschirm, ab dem Beitreten wie für echte Teilnehmende. Vom Test selbst ist nur ein
   *  kleiner Knopf am Rand zu sehen. */
  function show({ deck, title, lang, mix, change }) {
    const LOCAL = '000000';
    if (lang && lang !== Lang.now && !window.QZ_APP) Lang.hold(lang); // Sprache aus dem Startdialog, nur für die Teilnehmer-Seite
    const frame = h('iframe.probe-frame', { src: playerPage(lang || undefined), title: 'Test en tant que joueur', allow: 'fullscreen; autoplay; encrypted-media; picture-in-picture; screen-wake-lock' });
    // Profil wie beim normalen Beitreten: aus „Mein Konto“, ohne Konto von diesem Gerät. Fehlt es, wird die Eingabe im Test
    // im Konto gespeichert; ohne Konto (oft geteilte Schulgeräte) nur mit „Namen und Avatar merken“
    const account = typeof user !== 'undefined' && !!user?.email && !user.pupil;
    const info = () => ({ title: deck.title, theme: deck.theme || null, design: deck.design || null, ...(account ? { account, you: user.play || null } : {}) });
    const keepProfile = ({ name, avatar }) => {
      const dev = store.get('ms:quickJoin'), own = dev?.until > Date.now() ? dev : null, play = user.play || {};
      if ((play.nick || own?.nick) && (isEmojiAva(play.avatar) || isEmojiAva(own?.emoji))) return;
      user.play = { nick: name, avatar };
      api('/api/me', { method: 'PUT', body: { nick: name, avatar } }).then((r) => { user.play = r.play; }).catch(() => { user.play = play.nick || play.avatar ? play : null; });
    };
    let run = null, joined = null;
    const post = (m) => frame.contentWindow?.postMessage(m, location.origin);
    const withMaps = (state) => state && { ...state, mapsOn: LearnMaps.on }; // Lernlandkarten gibt es im Test wie in der Sitzung
    const restart = () => { run?.destroy(); run = joined = null; frame.src = playerPage(lang || undefined); };
    /** Server-Rolle im lokalen Test. Die Zeit läuft wie sonst erst ab dem Beitreten */
    const local = (path, body = {}) => {
      if (path === '/api/s/' + LOCAL) return info();
      if (!path.startsWith(`/api/s/${LOCAL}/`)) throw Object.assign(new Error('Cette session n’existe pas (ou plus).'), { status: 404 });
      if (path.endsWith('/join')) {
        run?.destroy();
        run = engine(deck, { mix, change, name: body.name, avatar: body.avatar, push: (state) => post({ type: 'quize-probe-state', state: withMaps(state) }) });
        if (account) keepProfile(body);
        return { pid: 'probe', token: '', name: body.name };
      }
      const r = run ? run.call(path, body) : {};
      return r.state ? { ...r, state: withMaps(r.state) } : r;
    };
    const onMsg = (e) => {
      const m = e.data;
      if (e.source !== frame.contentWindow || e.origin !== location.origin || !m) return;
      if (m.type === 'quize-preview-ready') { post({ type: 'quize-probe', code: LOCAL, info: info(), me: joined, state: joined && withMaps(run?.state()) }); frame.focus(); }
      else if (m.type === 'quize-probe-me') joined = m.me; // nach dem Neuladen spielt dieselbe Person weiter
      else if (m.type === 'quize-probe-exit') route();
      else if (m.type === 'quize-probe-call') {
        const reply = { type: 'quize-probe-reply', id: m.id };
        try { reply.data = local(m.path, m.body); } catch (err) { reply.error = err.message; reply.status = err.status; }
        post(reply);
      }
    };
    const box = h('dialog.probe-box', { 'aria-label': 'Test en tant que joueur', onclick: (e) => { if (e.target === box) box.close(); } },
      h('div.probe-card',
        h('div.probe-title', h('b', 'Test en tant que joueur'), h('span', plain(title || ''))),
        h('button.btn.block', { type: 'button', onclick: () => { box.close(); restart(); } }, icon('reset'), ' Recommencer'),
        h('button.btn.primary.block.exit-test', { type: 'button', onclick: () => route() }, icon('close'), ' Terminer le test'),
        h('small', 'Aucun résultat n’est enregistré pendant le test.')));
    view(h('div.probe.local-test', frame,
      h('button.probe-tab', { type: 'button', title: 'Terminer le test et plus', 'aria-label': 'Terminer le test et plus', onclick: () => box.showModal() }, icon('ellipsis')),
      box));
    addEventListener('message', onMsg);
    const onKey = (e) => { if (e.key === 'ArrowRight' && !e.repeat && !box.open) post({ type: 'quize-probe-next' }); };
    addEventListener('keydown', onKey);
    cleanup.push(() => {
      removeEventListener('message', onMsg);
      removeEventListener('keydown', onKey);
      run?.destroy();
      if (lang && !window.QZ_APP) Lang.hold('');
    });
  }

  return { engine, show, prepare, graceMs, lockMs };
})();
