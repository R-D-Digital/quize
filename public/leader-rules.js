'use strict';
/**
 * Minispiele mit Spielleitung: In jeder Runde lost der Server eine Person aus, die etwas auslöst. Alle anderen reagieren darauf.
 * Reine Regeln ohne Zeitgeber und Netz: step() rückt bis „jetzt“ vor, input() nimmt Eingaben an, view() sagt, was ein Gerät
 * wissen darf. Jede Aufgabe der Spielleitung hat eine Frist; danach (oder wenn ihr Gerät weg ist) löst die Automatik aus.
 * Bei weniger als drei verbundenen Personen (Ampelstart: zwei) leitet von vornherein die Automatik. Alle spielen dann mit.
 * Jede Runde bringt höchstens 3 Punkte, im Hütchenspiel 5, bei Ochs am Berg 5 für die Strecke und 2 für den Sieg. Die Spielleitung wählt vorher eine Vertrauensperson und bekommt am Ende der Runde
 * dieselben Punkte wie sie. Wen sie gewählt hat, erfahren die anderen erst im Ergebnis.
 */
const LeaderRules = (() => {
  const SECOND = 1000, MAX = 3, PEARL = 5, WAY = 5, WIN = 2, HUMANS = 3;
  // duration = ungefähre Dauer mit drei Runden (für Kacheln und Startknopf)
  const games = {
    signal: { title: 'Ampelstart', minPlayers: 2, leader: true, keys: [], goal: MAX, duration: 55000,
      hint: 'Gib Gas, sobald die Ampel grün wird. Wann das ist, bestimmt die Spielleitung.',
      lead: 'Schalte die Ampel auf Grün, wann du willst. Einmal darfst du mit Gelb antäuschen.', play: 'Tippe erst bei Grün. Wer zu früh tippt, ist in dieser Runde raus.' },
    ochs: { title: 'Ochs am Berg', leader: true, keys: [], goal: WAY + WIN, duration: 105000,
      hint: 'Lauf zum Ziel, solange der Ochse wegschaut. Wer zuerst ankommt, beendet die Runde.',
      lead: 'Dreh den Ochsen halb um und lass die anderen zappeln. Spätestens nach 3 Sekunden schaut er hin. Du darfst auch antäuschen.', play: 'Halte den Knopf gedrückt, um zu laufen. Ist der Ochse halb gedreht, wird es riskant: Wen er laufen sieht, der muss ein Stück zurück.' },
    shell: { title: 'Hütchenspiel', leader: true, keys: [], goal: PEARL, duration: 75000,
      hint: 'Zwei Perlen, drei Hütchen: Behalte sie beim Mischen im Auge!',
      lead: 'Leg zwei Perlen unter die Hütchen und misch sie kräftig durch. Einmal darfst du antäuschen.', play: 'Merk dir, wo die Perlen liegen. Tippe nach dem Mischen auf ein Hütchen mit Perle: 5 Punkte.' },
    order: { title: 'Kommando!', leader: true, keys: [], goal: MAX, duration: 85000,
      hint: 'Folge dem Pfeil nur, wenn „Kommando!“ dabeisteht.',
      lead: 'Gib drei Befehle, mit oder ohne „Kommando!“. Bring die anderen durcheinander.', play: 'Mit „Kommando!“: Tippe die Richtung. Ohne: Finger weg!' },
    lava: { title:'Lava-Inseln', leader:true, keys:[], goal:MAX, duration:65000,
      hint:'Eine Insel versinkt! Von den beiden sicheren Inseln bringt die mit weniger Leuten mehr Punkte.',
      lead:'Versenke heimlich eine Insel. Deine Vertrauensperson sollte woanders landen!',
      play:'Wähle eine Insel. Nach der ersten Zählung kannst du wechseln. Weniger Leute bringen 3 Punkte, mehr 1, Gleichstand 2.' },
    pizza: { title:'Pizza-Panik', leader:true, keys:[], goal:MAX, duration:92000,
      hint:'Finde den bestellten Belag dreimal auf der Pizza. Jede Bestellung wird schneller!',
      lead:'Wähle für jede Pizza einen Belag. Die anderen müssen ihn zwischen den falschen Zutaten finden.',
      play:'Tippe alle drei passenden Zutaten für einen Punkt an. Ein falscher Tipp verdirbt diese Pizza.' },
  };
  const T = {
    islands:6000, change:4000, eruption:2400, menu:3500, bake:[3800,3000,2300], served:650,
    draw: 3400, drawAuto: 1800, result: 3800,
    lead: { trust: 8000, signal: 5000, ochs: 5000, shell: 6000, order: 4000 }, // Fristen der Spielleitung
    ready: 600,      // so lange ist der Auslöser nach Beginn gesperrt
    gone: 1200,      // Spielleitung nicht mehr verbunden
    sync: 350,       // Vorlauf, damit das Signal auf allen Geräten im selben Moment erscheint
    go: 2600, departure: 950, show: 2400, guess: 6000, idle: 900, act: 1800, check: 1200, fake: 700,
    run: 35000,      // Ochs am Berg: höchstens so lange, sonst endet die Runde mit der ersten Person im Ziel
    // Der Ochse schaut weg, steht halb gedreht (turn: höchstens so lange) und schaut hin (look). Danach bleibt er mindestens rest abgewandt.
    turn: 3000, turnMin: 400, look: 1600, lag: 250, rest: 1000, won: 1800, snap: 200,
  };
  const SPEED = 12.5 / SECOND, GOAL = 100, BACK = 30, CUPS = 3, ORDERS = 3;
  // Hütchenspiel: Welche zwei Plätze tauschen, wie oft und wie schnell je Runde (wird immer schneller)
  const PAIRS = [[0, 1], [0, 2], [1, 2]], SWAPS = [5, 7, 8, 9, 10], PACE = [600, 480, 390, 330, 290];

  function create(kind, rounds = 3) {
    return { kind, v: 0, round: 0, rounds: rounds === 5 ? 5 : 3, phase: 'start', from: 0, until: 0, leader: null };
  }
  const isLeader = (L, row) => row.id === L.leader;
  const playersOf = (g) => g.rows.filter((r) => !isLeader(g.live, r));
  const dice = (rnd, a, b) => a + Math.floor(rnd() * (b - a));
  function phase(L, name, from, ms) { L.phase = name; L.from = from; L.until = from + ms; L.v++; }

  /** Nächste Runde: wer noch nicht geleitet hat, kommt zuerst dran */
  function draw(g, now, online, rnd) {
    const L = g.live;
    delete L.sink; delete L.counts; delete L.topping; delete L.pie;
    L.round++;
    for (const k of ['auto', 'own', 'goAt', 'fakeAt', 'faked', 'look', 'free', 'empty', 'idle', 'swaps', 'count', 'pace', 'tail', 'cmd', 'turn', 'reals', 'fooled', 'ends', 'plan', 'won', 'over', 'trust', 'trustAuto', 'pool']) delete L[k];
    for (const r of g.rows) { r.r = {}; delete r.got; }
    const here = g.rows.filter((r) => online(r.id));
    const least = Math.min(...here.map((r) => r.led || 0)), pool = here.filter((r) => (r.led || 0) === least);
    const next = here.length >= (games[L.kind].minPlayers || HUMANS) ? pool[dice(rnd, 0, pool.length)] : null;
    L.leader = next ? next.id : null;
    if (next) next.led = (next.led || 0) + 1;
    phase(L, 'draw', now, next ? T.draw : T.drawAuto);
  }
  /** Wer gerade verbunden ist und nicht selbst leitet */
  const others = (g, online) => playersOf(g).filter((r) => online(r.id));
  /** Vertrauensperson wählen lassen. pool = Nummern, die zur Wahl stehen */
  function askTrust(g, now, online) {
    g.live.pool = others(g, online).map((r) => r.no);
    phase(g.live, 'trust', now, T.lead.trust);
  }
  function anyTrust(g, online, rnd) {
    const here = others(g, online), list = here.length ? here : playersOf(g);
    g.live.trust = list[dice(rnd, 0, list.length)].id;
    g.live.trustAuto = true;
  }
  function begin(g, now, rnd) {
    const L = g.live;
    if (L.kind === 'lava') phase(L,'islands',now,T.islands);
    else if (L.kind === 'pizza') { L.turn=0; menu(L,now); }
    else if (L.kind === 'signal') phase(L, 'wait', now, L.leader == null ? dice(rnd, 1500, 4500) : T.lead.signal);
    else if (L.kind === 'shell') L.leader == null ? hide(g, now, randomStart(L, rnd), true) : phase(L, 'hide', now, T.lead.shell);
    else if (L.kind === 'order') { L.turn = 0; L.reals = 0; askOrder(L, now, rnd); }
    else { phase(L, 'run', now, T.run); L.ends = now + T.run; release(L, now, rnd); }
  }
  // Nur zwei öffentliche Zählungen. Dazwischen bleiben Wechsel geheim.
  function countIslands(g) {
    const counts=[0,0,0];
    for (const {r} of playersOf(g)) if(r.key!=null) counts[r.key]++;
    g.live.counts=counts;
  }
  function islandPoints(L,key) {
    if(key==null || key===L.sink) return 0;
    const other=3-L.sink-key; // 0 + 1 + 2
    return 2+Math.sign(L.counts[other]-L.counts[key]);
  }
  function menu(L,now) {
    delete L.pie; delete L.topping;
    phase(L,'menu',now,L.leader==null?500:T.menu);
  }
  function bake(g,now,key,rnd) {
    const L=g.live;
    L.topping=key;
    const rest=[0,1,2,3,4,5].filter(n=>n!==key);
    const pie=L.pie=[key,key,key,...rest,rest[dice(rnd,0,rest.length)]];
    for(let i=pie.length-1;i>0;i--){
      const j=dice(rnd,0,i+1);
      [pie[i],pie[j]]=[pie[j],pie[i]];
    }
    for (const {r} of g.rows) { r.picks=[]; delete r.ok; }
    phase(L,'bake',now+T.sync,T.bake[L.turn]);
  }
  // ---- Ampelstart
  function green(L, at, auto) { L.goAt = at; if (auto) L.auto = true; else L.own = true; phase(L, 'go', L.from, 0); L.until = at + T.go; }
  // ---- Hütchenspiel
  // Erst alle Startbilder ausspielen, auch am Blockwechsel keine direkte Wiederholung.
  function randomStart(L, rnd) {
    if (!L.starts?.length) L.starts = [0, 1, 2];
    const choices = L.starts.filter(i => i !== L.lastStart);
    return choices[dice(rnd, 0, choices.length)];
  }
  function randomPair(swaps, rnd) {
    const last = swaps.at(-1), real = last?.fake ? swaps.at(-2) : last;
    const same = (m, pair) => m && pair.includes(m.a) && pair.includes(m.b);
    const choices = PAIRS.filter(pair => !same(last, pair) && !same(real, pair));
    return PAIRS.indexOf(choices[dice(rnd, 0, choices.length)]);
  }
  /** Zwei Perlen liegen; empty = der leere Platz. Alle sehen kurz, wo sie sind */
  function hide(g, now, empty, auto) {
    const L = g.live;
    L.empty = L.lastStart = empty;
    L.starts = (L.starts?.length ? L.starts : [0, 1, 2]).filter(i => i !== empty);
    if (auto) L.auto = true; else L.own = true;
    phase(L, 'show', now + T.sync, T.show);
  }
  function mix(L) {
    L.swaps = []; L.count = SWAPS[L.round - 1]; L.pace = PACE[L.round - 1]; L.tail = L.until;
    phase(L, 'mix', L.until, 0);
  }
  /** Tausch anhängen. Alle Geräte spielen ihn ab „at“ gleichzeitig ab */
  function swap(L, now, pair, rnd, fake = false) {
    // a läuft vorne, b hinten. Auf allen Geräten dieselbe Bahn anzeigen.
    const [a, b] = rnd() < .5 ? PAIRS[pair] : [...PAIRS[pair]].reverse(), at = Math.max(now + T.sync, L.tail + 50);
    if (fake) L.faked = true;
    L.swaps.push({ at, a, b, ...(fake ? { fake: true } : {}) });
    L.tail = at + L.pace;
    if (!fake) L.empty = L.empty === a ? b : L.empty === b ? a : L.empty;
    L.v++;
  }
  // ---- Kommando!
  function askOrder(L, now, rnd) { phase(L, 'order', now, L.leader == null ? dice(rnd, 500, 1600) : T.lead.order); }
  /** Mindestens ein echtes Kommando je Runde: Nach zwei falschen muss das dritte echt sein */
  const mustReal = (L) => L.turn === ORDERS - 1 && !L.reals;
  function command(g, now, dir, real, auto) {
    const L = g.live;
    L.cmd = { dir, real: real || mustReal(L) };
    if (L.cmd.real) L.reals++;
    if (auto) L.auto = true; else L.own = true;
    for (const r of g.rows) { delete r.r.key; delete r.r.ok; }
    phase(L, 'act', now + T.sync, T.act);
  }
  // ---- Ochs am Berg
  function release(L, now, rnd) {
    L.free = now; L.look = null; delete L.fakeAt; L.v++;
    L.plan = L.leader == null ? now + dice(rnd, T.rest, 4200) : now + T.lead.ochs + dice(rnd, 0, 900);
  }
  /** Halb umdrehen. Wann er hinschaut (at), entscheidet die Spielleitung oder der Zufall. Bis dahin kennt nur der Server die Frist (due) */
  function turnOx(L, now, auto, rnd) {
    const start = now + 150;
    L.look = { start, at: null, to: null, due: start + (rnd ? dice(rnd, T.turnMin, T.turn - T.snap) : T.turn - T.snap), dice: !!rnd, seen: false };
    if (auto) L.auto = true; else L.own = true;
    L.v++;
  }
  /** Er schaut hin: kurzer Vorlauf, damit es auf allen Geräten im selben Moment geschieht */
  function stare(L, now) { L.look.at = now + T.snap; L.look.to = L.look.at + T.look; L.v++; }
  /** Wann eine laufende Person im Ziel ist. null, wenn der Ochse sie vorher sieht */
  function arrival(L, r) {
    const t = r.since + (GOAL - (r.pos || 0)) / SPEED, look = L.look;
    return look && look.at != null && !look.seen && r.since < look.at && t > look.at ? null : t;
  }
  /** Die erste Person ist im Ziel: Alle bleiben stehen, wo sie in diesem Moment waren */
  function finishRun(g, now) {
    const L = g.live, list = playersOf(g), first = Math.min(...list.filter((r) => r.r.fin).map((r) => r.r.fin));
    for (const { r } of list) {
      if (r.fin > first) { r.pos = GOAL - (r.fin - first) * SPEED; delete r.fin; }
      else if (r.since != null) { r.pos = Math.min(GOAL - .1, (r.pos || 0) + Math.max(0, first - r.since) * SPEED); }
      r.since = null;
    }
    L.won = list.filter((r) => r.r.fin).map((r) => r.no); L.over = now + T.won; L.v++;
  }
  /** Laufstrecke bis t aufrechnen; merkt sich den Moment im Ziel */
  function advance(row, t) {
    const r = row.r;
    if (r.since == null || r.fin) return;
    const left = GOAL - (r.pos || 0), need = left / SPEED;
    if (t - r.since >= need) { r.fin = Math.round(r.since + need); r.pos = GOAL; r.since = null; return; }
    r.pos = (r.pos || 0) + Math.max(0, t - r.since) * SPEED;
    r.since = Math.max(t, r.since);
  }
  function caught(L, row, t) {
    advance(row, t);
    if (row.r.fin) return;
    row.r.pos = Math.max(0, (row.r.pos || 0) - BACK);
    row.r.since = null; row.r.hit = (row.r.hit || 0) + 1; row.r.hitAt = L.look.at;
  }

  // ---- Wertung einer Runde
  function score(g, now, online, rnd) {
    const L = g.live, list = playersOf(g), n = Math.max(1, list.length);
    const give = (r, p) => { r.got = p; r.hits += p; };
    /** Schnellstes Drittel 3, übrige 2 Punkte (Gleichstand teilt sich den besseren Platz) */
    const quick = (rows, key, rest) => rows.forEach((r) => {
      const before = rows.filter((x) => key(x) < key(r)).length;
      give(r, before < Math.ceil(rows.length / 3) ? 3 : rest);
    });
    let fooled = 0;
    if (L.kind === 'lava') {
      for (const row of list) give(row,islandPoints(L,row.r.key));
    } else if (L.kind === 'pizza') {
      for (const row of list) give(row,row.r.good||0);
    } else if (L.kind === 'signal') {
      const ok = list.filter((r) => r.r.ms > 0);
      fooled = list.filter((r) => r.r.ms === -1).length / n;
      quick(ok, (r) => r.r.ms, 2);
    } else if (L.kind === 'shell') {
      const done = list.filter((r) => r.r.key != null);
      fooled = done.length ? done.filter((r) => r.r.key === L.empty).length / done.length : 0;
      for (const r of done) if (r.r.key !== L.empty) give(r, PEARL);
    } else if (L.kind === 'order') {
      // Nur stillhalten zählt nicht: Wer kein einziges Mal auf ein echtes Kommando getippt hat, spielt gerade nicht mit
      for (const r of list) give(r, r.r.active ? r.r.good || 0 : 0);
      const active = list.filter((r) => r.r.active);
      fooled = active.length ? active.reduce((sum, r) => sum + ORDERS - (r.r.good || 0), 0) / (ORDERS * active.length) : 0;
    } else {
      // Je 20 % der Strecke 1 Punkt, wer zuerst im Ziel ist, bekommt 2 dazu
      if (!L.won) for (const r of list) advance(r, now);
      fooled = list.filter((r) => r.r.hit).length / n;
      for (const r of list) give(r, Math.floor((r.r.pos || 0) * WAY / GOAL) + (r.r.fin ? WIN : 0));
      for (const r of list) r.r.since = null;
    }
    for (const r of list) if (r.got == null) give(r, 0);
    L.fooled = Math.round(fooled * 100); // nur zur Anzeige
    const boss = g.rows.find((r) => isLeader(L, r));
    if (boss) {
      if (!online(L.trust)) anyTrust(g, online, rnd); // Vertrauensperson ist inzwischen weg
      give(boss, g.rows.find((r) => r.id === L.trust).got);
    }
    phase(L, 'result', now, T.result);
  }

  const mixDue = (L) => L.tail + (L.leader == null || L.idle ? -T.sync : T.idle);
  /** Bis „jetzt“ vorrücken. true = es hat sich etwas geändert. online(id) = Gerät verbunden */
  function step(g, now, online, rnd = Math.random) {
    const L = g.live, v = L.v;
    const gone = () => L.leader != null && !online(L.leader) && now >= L.from + T.gone;
    const all = (has) => { const here = playersOf(g).filter((r) => online(r.id)); return here.length > 0 && here.every(has); };
    for (let i = 0; i < 12; i++) {
      const before = L.v, due = now >= L.until;
      if (L.phase === 'start') { if (now >= g.start) draw(g, now, online, rnd); }
      else if (L.phase === 'draw' && due) {
        if (L.leader == null) begin(g, now, rnd);
        else if (L.kind === 'signal' && others(g, online).length <= 1) {
          anyTrust(g, online, rnd);
          begin(g, now, rnd);
        } else askTrust(g, now, online);
      }
      else if (L.phase === 'trust') { if (L.trust != null || due || gone()) { if (L.trust == null) anyTrust(g, online, rnd); begin(g, now, rnd); } }
      else if (L.phase==='islands' && due) {
        if(L.sink==null){ L.sink=dice(rnd,0,3); L.auto=true; }
        countIslands(g);
        phase(L,'change',now,T.change);
      } else if (L.phase==='change' && due) {
        countIslands(g);
        phase(L,'eruption',now,T.eruption);
      } else if (L.phase==='eruption' && due) score(g,now,online,rnd);
      else if (L.phase==='menu' && (due || gone())) { L.auto=true; bake(g,now,dice(rnd,0,6),rnd); }
      else if (L.phase==='bake' && (due || all(({r})=>r.ok!=null))) phase(L,'served',now,T.served);
      else if (L.phase==='served' && due) {
        if(L.turn===2) score(g,now,online,rnd);
        else { L.turn++; menu(L,now); }
      }
      else if (L.phase === 'wait') { if (all((r) => r.r.ms != null)) score(g, now, online, rnd); else if (due || gone()) green(L, now + (L.leader == null ? T.sync : T.sync + dice(rnd, 0, 1200)), true); }
      else if (L.phase === 'go') { if (due || (now >= L.goAt + (g.rows.length <= 2 ? T.departure : 0) && all((r) => r.r.ms != null))) score(g, now, online, rnd); }
      else if (L.phase === 'hide') { if (due || gone()) hide(g, now, randomStart(L, rnd), true); }
      else if (L.phase === 'show') { if (due) mix(L); }
      else if (L.phase === 'mix') {
        // Macht die Spielleitung eine Pause, mischt die Automatik flott weiter, bis sie selbst wieder tippt
        if (L.swaps.length >= L.count) { if (now >= L.tail + 250) phase(L, 'guess', now, T.guess); }
        else if (now >= mixDue(L) || gone()) {
          L.idle = L.auto = true;
          const n = L.swaps.length;
          const fake = L.leader == null && !L.faked && n > 0 && n < L.count - 1 && rnd() < .16;
          swap(L, now, randomPair(L.swaps, rnd), rnd, fake);
        }
      }
      else if (L.phase === 'guess') { if (due || all((r) => r.r.key != null)) score(g, now, online, rnd); }
      else if (L.phase === 'order') { if (due || gone()) command(g, now, dice(rnd, 0, 4), rnd() < .6, true); }
      else if (L.phase === 'act') {
        if (now >= L.until + T.lag || (L.cmd.real && all((r) => r.r.key != null))) {
          for (const r of playersOf(g)) {
            r.r.ok = L.cmd.real ? r.r.key === L.cmd.dir : r.r.key == null;
            if (L.cmd.real && r.r.key != null) r.r.active = true;
            if (r.r.ok) r.r.good = (r.r.good || 0) + 1;
          }
          phase(L, 'check', now, T.check);
        }
      } else if (L.phase === 'check') { if (due) { if (++L.turn < ORDERS) askOrder(L, now, rnd); else score(g, now, online, rnd); } }
      else if (L.phase === 'run') stepRun(g, now, gone, all, online, rnd);
      else if (L.phase === 'result') { if (due) { if (L.round < L.rounds) draw(g, now, online, rnd); else phase(L, 'end', now, 0); } }
      if (L.v === before) break;
    }
    return L.v !== v;
  }
  function stepRun(g, now, gone, all, online, rnd) {
    const L = g.live;
    if (L.won) { if (now >= L.over) score(g, now, online, rnd); return; }
    for (const r of playersOf(g)) { // im Ziel angekommen, ohne loszulassen
      if (r.r.since == null) continue;
      const t = arrival(L, r.r);
      if (t != null && now >= t) { advance(r, now); L.v++; }
    }
    if (playersOf(g).some((r) => r.r.fin)) return finishRun(g, now);
    if (L.look && L.look.at == null) { // halb gedreht
      if (gone() && !L.look.dice) { L.look.dice = true; L.look.due = Math.min(L.look.due, now + dice(rnd, T.turnMin, T.turn - T.snap)); }
      if (now >= L.look.due) stare(L, now);
      return;
    }
    if (L.look) {
      if (!L.look.seen && now >= L.look.at + T.lag) {
        L.look.seen = true; L.v++;
        for (const r of playersOf(g)) if (r.r.since != null) caught(L, r, L.look.at);
      }
      if (now < L.look.to) return;
      if (!L.look.seen) return;
    }
    if (now >= L.ends) return score(g, now, online, rnd);
    if (L.look) return release(L, now, rnd);
    if (now < L.ends - T.rest && now >= L.free + T.rest && (now >= L.plan || gone())) turnOx(L, now, true, L.leader == null || gone() ? rnd : null);
  }
  /** Wann muss step() spätestens wieder laufen? */
  function next(g, now) {
    const L = g.live;
    if (L.phase === 'start') return g.start;
    if (L.phase === 'act') return L.until + T.lag;
    if (L.phase === 'mix') return L.swaps.length >= L.count ? L.tail + 250 : mixDue(L);
    if (L.phase !== 'run') return L.until;
    if (L.won) return L.over;
    const at = [L.look && L.look.at == null ? L.look.due : L.look ? (L.look.seen ? L.look.to : L.look.at + T.lag) : L.plan > now ? Math.min(L.plan, L.ends) : L.ends];
    for (const r of g.rows) if (r.r?.since != null) { const t = arrival(L, r.r); if (t != null) at.push(Math.ceil(t)); }
    return Math.max(now, Math.min(...at));
  }

  /** Eingabe vom Handy. true = angenommen. Danach step() aufrufen */
  function input(g, row, body, now, rnd=Math.random) {
    const L = g.live, act = body.act;
    if (!row || g.done || body.round !== L.round) return false;
    const r = row.r ||= {}, dir = Number.isInteger(body.key) && body.key >= 0 && body.key < 4;
    if(L.phase==='islands' || L.phase==='change'){
      if(now>=L.until || act!==L.phase || !dir || body.key>=3) return false;
      if(isLeader(L,row)){
        if(L.phase!=='islands' || L.sink!=null) return false;
        L.sink=body.key; L.own=true;
      } else {
        if(r.key===body.key) return false;
        r.key=body.key;
      }
      L.v++;
      return true;
    }
    if(L.phase==='menu' || L.phase==='bake'){
      if(now<L.from || now>=L.until || body.turn!==L.turn || !Number.isInteger(body.key) || body.key<0) return false;
      if(isLeader(L,row)){
        if(L.phase!=='menu' || act!=='menu' || body.key>=6) return false;
        L.own=true; bake(g,now,body.key,rnd);
      } else {
        if(L.phase!=='bake' || act!=='pick' || body.key>=9 || r.ok!=null || r.picks.includes(body.key)) return false;
        r.picks.push(body.key);
        if(L.pie[body.key]!==L.topping) r.ok=false;
        else if(r.picks.length===3){ r.ok=true; r.good=(r.good||0)+1; }
        L.v++;
      }
      return true;
    }
    if (isLeader(L, row)) {
      if (L.phase === 'trust') {
        const mate = act === 'trust' && L.trust == null && L.pool.includes(body.key) && g.rows.find((x) => x.no === body.key);
        if (!mate) return false;
        L.trust = mate.id; L.v++;
        return true;
      }
      if (L.phase === 'wait') {
        if (now < L.from + T.ready) return false;
        if (act === 'go') { green(L, now + T.sync, false); return true; }
        if (act === 'fake' && !L.faked) { L.faked = L.own = true; L.fakeAt = now + 150; L.v++; return true; }
      } else if (L.phase === 'run' && !L.look && now >= L.free + T.rest && now < L.ends - T.rest) {
        if (act === 'go' && !L.won) { turnOx(L, now, false); return true; }
        if (act === 'fake' && !(now < L.fakeAt + 1500)) { L.fakeAt = now + 150; L.v++; return true; }
      } else if (L.phase === 'run' && act === 'look' && !L.won && L.look && L.look.at == null && now >= L.look.start) { stare(L, now); return true; }
      else if (L.phase === 'hide' && act === 'random') { hide(g, now, randomStart(L, rnd), false); return true; }
      else if (L.phase === 'hide' && act === 'cup' && dir && body.key < CUPS) { hide(g, now, body.key, false); return true; }
      else if (L.phase === 'mix' && L.swaps.length < L.count && L.tail - now <= 2 * L.pace) { // höchstens zwei Züge im Voraus
        if (act === 'swap' && dir && body.key < PAIRS.length) { L.idle = false; swap(L, now, body.key, rnd); return true; }
        if (act === 'random' || (act === 'fake' && !L.faked)) {
          L.idle = false; swap(L, now, randomPair(L.swaps, rnd), rnd, act === 'fake'); return true;
        }
      }
      else if (L.phase === 'order' && act === 'order' && dir && body.turn === L.turn) { command(g, now, body.key, body.real === true, false); return true; }
      return false;
    }
    if (L.kind === 'signal' && act === 'tap' && (L.phase === 'wait' || L.phase === 'go') && r.ms == null) {
      // Das Handy misst ab dem Moment, in dem es Grün gezeigt hat. Vorher getippt = Fehlstart
      const ms = Number.isInteger(body.ms) ? body.ms : -1;
      if (ms >= 0 && (L.phase !== 'go' || now < L.goAt - T.lag)) return false;
      r.ms = ms < 80 ? -1 : Math.min(ms, T.go);
      // Zeit für die Abfahrt, auch wenn nur eine Person fährt.
      if (g.rows.length <= 2 && L.phase === 'go') L.until = Math.min(L.until, Math.max(now, L.goAt + T.departure));
      L.v++;
      return true;
    }
    if (L.phase === 'guess' && act === 'tap' && dir && body.key < CUPS && r.key == null) {
      r.key = body.key; L.v++;
      return true;
    }
    if (L.phase === 'act' && act === 'tap' && dir && r.key == null && body.turn === L.turn) { r.key = body.key; L.v++; return true; }
    if (L.phase === 'run' && (act === 'down' || act === 'up') && !r.fin && !L.won) {
      const at = Math.round(Number.isFinite(body.at) ? Math.min(now, Math.max(now - 400, body.at)) : now), look = L.look;
      if (act === 'up') {
        if (r.since == null) return false;
        if (look && look.at != null && !look.seen && at > look.at) return true; // zu spät losgelassen: step() erwischt die Person
        advance(row, at); r.since = null; L.v++;
        return true;
      }
      if (r.since != null) return false;
      if (look && look.at != null && at >= look.at && at < look.to) { // losgelaufen, während der Ochse schaut
        if (r.hitAt === look.at) return false;
        r.since = at; caught(L, row, at); L.v++;
        return true;
      }
      r.since = at; L.v++;
      return true;
    }
    return false;
  }

  /** Was ein Gerät wissen darf. id = Person (Handy), ohne = Beamer. Wo die Perlen nach dem Mischen liegen, steht erst im Ergebnis */
  const card = (r) => ({ no: r.no, name: r.name, ...(r.avatar ? { avatar: r.avatar } : {}) });
  function view(g, id) {
    const L = g.live, boss = g.rows.find((r) => isLeader(L, r)), out = { v: L.v, kind: L.kind, round: L.round, rounds: L.rounds, phase: L.phase,
      from: L.from, until: L.until, leader: boss ? card(boss) : null };
    for (const k of ['auto', 'own', 'goAt', 'fakeAt', 'faked', 'look', 'free', 'swaps', 'count', 'pace', 'tail', 'cmd', 'turn', 'fooled', 'ends', 'won']) if (L[k] !== undefined) out[k] = L[k];
    if (L.look) { const { start, at, to, seen, due } = L.look; out.look = { start, at, to, seen, ...(boss?.id === id && id != null && at == null ? { due } : {}) }; } // Frist nur für die Spielleitung
    const shown = L.phase === 'result' || L.phase === 'end';
    if(L.counts) out.counts=L.counts.slice();
    if(L.sink!=null && (shown || L.phase==='eruption' || boss?.id===id && id!=null)) out.sink=L.sink;
    if(L.pie) { out.pie=L.pie.slice(); out.topping=L.topping; }
    if ((shown || L.phase === 'show') && L.empty != null) out.empty = L.empty;
    const mate = L.trust != null && g.rows.find((r) => r.id === L.trust);
    const trust = () => { if (mate) { out.trust = card(mate); if (L.trustAuto) out.trustAuto = true; } };
    if (shown) trust();
    if (L.phase === 'order') delete out.cmd;
    const pub = (r, own) => {
      const x = r.r || {};
      const base = { hits: r.hits, ...(r.got != null ? { got: r.got } : {}) };
      if(L.kind==='lava') return {...base,...(x.key==null?{}:own || shown || L.phase==='eruption'?{key:x.key}:{done:true})};
      if(L.kind==='pizza') return {...base,good:x.good||0,...(L.pie?{ok:x.ok,found:x.picks.length,...(own?{picks:x.picks.slice()}:{})}:{})};
      if (L.kind === 'ochs') return { ...base, pos: Math.round((x.pos || 0) * 10) / 10, since: x.since ?? null, ...(x.fin ? { fin: x.fin } : {}), ...(x.hitAt ? { hitAt: x.hitAt, hit: x.hit } : {}) };
      if (L.kind === 'signal') return { ...base, ...(x.ms != null ? { ms: x.ms } : {}) };
      const open = own || shown || L.phase === 'check';
      return { ...base, ...(x.key != null ? (open ? { key: x.key } : { done: true }) : {}), ...(x.ok != null && L.phase !== 'act' ? { ok: x.ok } : {}), ...(L.kind === 'order' ? { good: x.good || 0 } : {}) };
    };
    if (id === undefined) return { ...out, rows: g.rows.map((r) => pub(r, false)) };
    const mine = g.rows.find((r) => r.id === id);
    if (!mine) return out;
    if (isLeader(L, mine)) {
      out.lead = true;
      trust();
      if (L.phase === 'trust') out.pool = g.rows.filter((r) => L.pool.includes(r.no)).map(card);
      if (L.phase === 'order') out.mustReal = mustReal(L);
    }
    return { ...out, me: pub(mine, true) };
  }
  const leads = (g, row) => isLeader(g.live, row);
  // Die kurze Vorschau verwendet dieselben Bahnen und dieselbe Auflösung wie das Spiel.
  function shellPreview(previous, rnd = Math.random) {
    const L = { lastStart: previous?.start, swaps: [], tail: 1250, pace: 450, v: 0 };
    const start = L.empty = randomStart(L, rnd);
    for (let i = 0; i < 3; i++) swap(L, 0, randomPair(L.swaps, rnd), rnd);
    return { start, moves: L.swaps, hit: (L.empty + 1 + dice(rnd, 0, 2)) % CUPS };
  }
  return { leads, games, T, GOAL, SPEED, CUPS, PAIRS, SWAPS, PACE, PEARL, WAY, WIN, ORDERS, MAX, HUMANS, create, step, next, input, view, islandPoints, shellPreview };
})();
if (typeof module !== 'undefined') module.exports = LeaderRules;
