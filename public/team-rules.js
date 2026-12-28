'use strict';
/**
 * Teamspiele: zwei bis vier Teams gegeneinander (ein Quiz mit fünf oder sechs Teams darf mitspielen).
 * Der Server rechnet, der Beamer zeichnet, die Handys sind die Tasten. Was ein Team schafft, zählt immer je Person,
 * ein kleines Team hat also dieselben Chancen wie ein großes. Läuft auf dem Server, am Beamer und im Solo-Training.
 */
const TeamRules = (() => {
  const games = {
    tug: { title: 'Tauziehen', team: true, keys: [], goal: 9, duration: 55000,
      hint: 'Tippt so schnell ihr könnt! Das Team, das den Ring über seine Linie zieht, gewinnt die Runde.',
      play: 'Jeder Tipp zieht am Tau. Es zählt der Durchschnitt im Team, also zieht alle mit!' },
    boat: { title: 'Drachenboot', team: true, keys: [], goal: 6, duration: 55000,
      hint: 'Schlagt genau im Takt der Trommel! Das Boot, das am weitesten kommt, gewinnt die Runde.',
      play: 'Tippt, wenn sich der Ring schließt. Trifft fast das ganze Team denselben Schlag, gibt es extra Schub.' },
    balloon: { title: 'Ballonfahrt', team: true, keys: [], goal: 6, duration: 55000,
      hint: 'Steuert euren Ballon gemeinsam zu den Sternen und weicht den Gewitterwolken aus!',
      play: 'Halten heizt, Loslassen lässt sinken. Je mehr aus dem Team halten, desto schneller steigt ihr.' },
  };
  const MIN = 2, MAX = 4;
  const ROUNDS = { tug: 3, boat: 2, balloon: 2 };
  const TICK = 50, FRAME = 100;
  const T = { ready: 2600, result: 4200, grace: 350, play: { tug: 12000, boat: 20000, balloon: 20000 } };

  // ---- Tauziehen
  const RATE = 12;      // mehr Tipps pro Sekunde zählen nicht (Schutz vor Auto-Klickern)
  const TAU = 700;      // so lange wirkt ein Tipp nach (ms)
  const PULL = 0.125;   // Weg pro Sekunde, wenn ein Team pro Person einen Tipp pro Sekunde mehr schafft
  // Bei vier Teams ziehen zwei am selben Tau gegeneinander. In drei Runden hat so jedes Team jedes andere einmal gegenüber.
  const FACING = [[0, 1, 2, 3], [0, 2, 1, 3], [0, 1, 3, 2]];
  /** Richtungen der Taue als Winkel (0 = rechts, im Uhrzeigersinn) */
  function angles(n) {
    if (n === 2) return [Math.PI, 0];
    if (n === 4) return [-3, -1, 1, 3].map((x) => (x * Math.PI) / 4);
    return Array.from({ length: n }, (_, i) => -5 * Math.PI / 6 + (i * 2 * Math.PI) / n);
  }

  // ---- Drachenboot: Schläge als ms seit Rundenstart, das Tempo steigt
  const beats = [];
  for (let t = 1500, gap = 900; t < T.play.boat - 250; gap = Math.max(560, gap - 14)) { beats.push(Math.round(t)); t += gap; }
  const GOAL = 26;      // Schläge bis ins Ziel
  const SYNC = 0.3;     // Schub, wenn mindestens drei Viertel des Teams denselben Schlag gut treffen
  function beatAt(t) {
    let i = 0;
    while (i < beats.length - 1 && Math.abs(beats[i + 1] - t) <= Math.abs(beats[i] - t)) i++;
    return i;
  }
  /** Güte eines Schlags nach Abweichung in ms */
  const judge = (off) => ((off = Math.abs(off)) <= 80 ? 1 : off <= 150 ? 0.7 : off <= 220 ? 0.3 : 0);

  // ---- Ballonfahrt: Höhe 0 (Boden) bis 1
  const LOW = 0.05, HIGH = 0.95, CATCH = 0.11, LIFT = 1.5, DRAG = 2.6;
  function course(rnd) {
    const items = [];
    let h = 0.45, dir = rnd() < 0.5 ? 1 : -1;
    for (let i = 0, t = 2600; t < T.play.balloon - 400; i++, t += 740) {
      h += dir * (0.1 + 0.2 * rnd());
      if (h > 0.8 || h < 0.24) { h = Math.max(0.24, Math.min(0.8, h)); dir = -dir; } else if (rnd() < 0.22) dir = -dir;
      items.push({ t, h: Math.round(h * 1000) / 1000 });
      // Gewitter neben dem Weg: trifft nur, wer zu hoch oder zu tief fliegt
      if (i % 4 === 2) items.push({ t: t + 370, h: Math.round((h > 0.52 ? h - 0.36 : h + 0.36) * 1000) / 1000, bad: true });
    }
    return items;
  }

  // ================================================================ Aufstellung
  const mix = (list, rnd) => { for (let i = list.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [list[i], list[j]] = [list[j], list[i]]; } return list; };
  /** So viele Teams lost QuizE aus, wenn niemand eine Zahl gewählt hat */
  const teamCount = (n) => (n < 6 ? 2 : n < 12 ? 3 : 4);
  /** Teams in zufälliger Reihenfolge gleichmäßig füllen */
  function draw(players, teams, rnd = Math.random) {
    const order = mix(players.map((_, i) => i), rnd), list = players.slice();
    order.forEach((index, i) => { list[index] = { ...players[index], team: i % teams }; });
    return list;
  }
  /** Fehlen Teams, werden sie ausgelost. Steht nur ein Team am Start, bekommt es die Automatik als Gegner */
  function line(players, teams) {
    const list = teams && players.every((p) => p.team != null) ? players.slice() : draw(players, Math.min(teamCount(players.length), Math.max(1, players.length)));
    if (list.length && new Set(list.map((p) => p.team)).size < MIN)
      list.push({ id: 'bot', name: 'Automatik', team: list[0].team === 0 ? 1 : 0, bot: true });
    return list;
  }

  // ================================================================ Ablauf
  const create = (kind) => ({ kind, rounds: ROUNDS[kind], round: 0, phase: 'start', from: 0, until: 0, v: 0, teams: [] });
  const members = (g, team) => g.rows.filter((r) => r.team === team);
  function enter(L, phase, now, ms) { L.phase = phase; L.from = now; L.until = now + ms; L.v++; }
  function begin(g, now, rnd) {
    const L = g.live;
    if (!L.teams.length) L.teams = [...new Set(g.rows.map((r) => r.team))].sort((a, b) => a - b)
      .map((team) => ({ team, bot: members(g, team).every((r) => r.bot), pts: 0 }));
    L.round++;
    const n = L.teams.length, turn = FACING[(L.round - 1) % FACING.length];
    const at = angles(n);
    for (const r of g.rows) r.r = {};
    L.teams.forEach((t, i) => Object.assign(t, { n: members(g, t.team).length, sum: 0, got: 0, place: 0, dir: at[n === 4 ? turn.indexOf(i) : (i + (n === 2 ? 0 : L.round - 1)) % n],
      ...(L.kind === 'tug' ? { e: 0, f: 0 } : L.kind === 'boat' ? { b: -1, good: 0, sync: 0, syncAt: 0, fin: 0 } : { y: 0.1, vy: 0, hold: 0, res: [] }) }));
    if (L.kind === 'tug') L.ring = [0, 0];
    if (L.kind === 'balloon') L.course = course(rnd);
    delete L.won;
    enter(L, 'ready', now, T.ready);
  }

  /** Ein Zeitschritt. online(id) = Gerät verbunden: Wer weg ist, zählt nicht in den Durchschnitt */
  function tick(g, t, dt, online, rnd) {
    const L = g.live;
    for (const team of L.teams) team.n = Math.max(1, team.bot ? 1 : members(g, team.team).filter((r) => online(r.id)).length);
    if (L.kind === 'tug') {
      for (const team of L.teams) {
        if (team.bot) { // Automatik: mal stärker, mal schwächer
          const taps = ((4.7 + 1.5 * Math.sin(t / 900 + L.round * 2)) * dt) / 1000;
          team.e += taps; team.sum += taps;
        }
        team.f = team.e / (TAU / 1000);
        team.e *= Math.exp(-dt / TAU);
        L.ring[0] += (Math.cos(team.dir) * team.f * PULL * dt) / 1000;
        L.ring[1] += (Math.sin(team.dir) * team.f * PULL * dt) / 1000;
      }
      if (L.teams.some((x) => edge(L, x) >= 1)) L.won = t;
    } else if (L.kind === 'boat') {
      for (const team of L.teams) {
        if (team.bot && beats[team.b + 1] <= t - L.from) {
          team.b++;
          const q = [1, 0.7, 0.7, 0.3, 0][Math.floor(rnd() * 5)];
          team.sum += q;
        }
        if (!team.fin && team.sum >= GOAL) team.fin = t;
      }
      if (L.teams.every((x) => x.fin)) L.won = t;
    } else {
      const at = t - L.from, before = at - dt;
      for (const team of L.teams) {
        let share;
        if (team.bot) {
          const next = L.course.find((x) => !x.bad && x.t > at);
          share = next && team.y + team.vy * 0.35 < next.h - 0.02 + 0.2 * Math.sin(t / 700 + L.round) ? 1 : 0;
          team.hold = share;
        } else {
          team.hold = members(g, team.team).filter((r) => r.r.hold && online(r.id)).length;
          share = team.hold / team.n;
        }
        team.vy += ((LIFT * (2 * share - 1) - DRAG * team.vy) * dt) / 1000;
        team.y += (team.vy * dt) / 1000;
        if (team.y <= LOW) { team.y = LOW; team.vy = Math.max(0, team.vy); }
        if (team.y >= HIGH) { team.y = HIGH; team.vy = Math.min(0, team.vy); }
        L.course.forEach((x, i) => {
          if (x.t <= before || x.t > at) return;
          const hit = Math.abs(team.y - x.h) <= CATCH;
          team.res[i] = hit ? (x.bad ? -1 : 1) : 0;
          if (hit) team.sum = Math.max(0, team.sum + (x.bad ? -1 : 1));
        });
      }
    }
  }
  /** Wie nah der Ring der Linie eines Teams ist (1 = darüber) */
  const edge = (L, team) => L.ring[0] * Math.cos(team.dir) + L.ring[1] * Math.sin(team.dir);
  /** Womit ein Team in dieser Runde verglichen wird */
  const value = (L, team) => Math.round(1000 * (L.kind === 'tug' ? edge(L, team) : L.kind === 'boat' && team.fin ? 1000 + (L.until - team.fin) / 1000 : team.sum)) / 1000;
  /** Platz 1: 3 Punkte, Platz 2: 2 (bei zwei Teams 1), alle weiteren 1. Wer nichts schafft, bekommt nichts */
  const reward = (place, n) => (place === 1 ? 3 : place === 2 && n > 2 ? 2 : 1);
  function finish(g, now) {
    const L = g.live, n = L.teams.length, all = L.teams.map((x) => value(L, x));
    L.teams.forEach((team, i) => {
      team.place = 1 + all.filter((x) => x > all[i]).length;
      team.got = team.sum > 0 ? reward(team.place, n) : 0;
      team.pts += team.got;
    });
    for (const r of g.rows) r.hits += L.teams.find((x) => x.team === r.team).got;
    enter(L, 'result', now, T.result);
  }

  /** Spielstand bis jetzt vorrücken. Gibt true bei einem neuen Abschnitt zurück, 'frame' bei neuem Stand für den Beamer, sonst false */
  function step(g, now, online = () => true, rnd = Math.random) {
    const L = g.live;
    let out = false;
    for (let guard = 0; guard < 40; guard++) {
      if (L.phase === 'start') { if (now < g.start) break; begin(g, now, rnd); }
      else if (L.phase === 'ready') {
        if (now < L.until) break;
        enter(L, 'play', now, T.play[L.kind]);
        L.sim = L.shown = now;
      } else if (L.phase === 'play') {
        const end = Math.min(now, L.until);
        while (!L.won && L.sim + TICK <= end) { L.sim += TICK; tick(g, L.sim, TICK, online, rnd); }
        // späte Eingaben kurz vor Schluss noch abwarten
        if (!L.won && now < L.until + T.grace) {
          if (!out && L.sim - L.shown >= FRAME) { L.shown = L.sim; L.v++; out = 'frame'; }
          break;
        }
        finish(g, now);
      } else if (L.phase === 'result') {
        if (now < L.until) break;
        if (L.round < L.rounds) begin(g, now, rnd); else enter(L, 'end', now, 0);
      } else break;
      out = true;
    }
    return out;
  }
  /** Wann step() das nächste Mal laufen soll */
  function next(g, now) {
    const L = g.live;
    if (L.phase === 'start') return g.start;
    return L.phase === 'play' ? now + FRAME : L.until;
  }

  /** Eingabe eines Handys. Tippen kommt gebündelt als Gesamtzahl der Runde, so schadet eine verlorene Nachricht nicht */
  function input(g, row, body, now) {
    const L = g.live;
    if (!row || row.bot || g.done || L.phase !== 'play' || body.round !== L.round || now < L.from || L.won) return false;
    const r = row.r, team = L.teams.find((x) => x.team === row.team);
    if (L.kind === 'tug') {
      if (body.act !== 'pull' || !Number.isInteger(body.n) || body.n <= (r.n || 0) || now > L.until + T.grace) return false;
      const want = body.n - (r.n || 0);
      r.left = Math.min(9, (r.left ?? 4) + (RATE * (now - (r.at || L.from))) / 1000);
      const taps = Math.min(want, Math.floor(r.left));
      r.left -= taps; r.n = body.n; r.at = now;
      row.sum = (row.sum || 0) + taps;
      r.act = taps;
      team.e += taps / team.n; team.sum += taps / team.n;
      return true;
    }
    if (L.kind === 'boat') {
      if (body.act !== 'stroke') return false;
      // Es zählt, was beim Tippen zu sehen war: Laufzeit im Netz bis 250 ms ausgleichen
      const t = (Number.isFinite(body.at) ? Math.min(now, Math.max(now - 250, body.at)) : now) - L.from;
      const i = beatAt(t), off = t - beats[i];
      if (t < 0 || t > T.play.boat || i <= (r.b ?? -1) || Math.abs(off) > 450) return false;
      const q = judge(off);
      Object.assign(r, { b: i, q, at: now });
      if (team.fin) return true;
      team.sum += q / team.n;
      if (i > team.b) { team.b = i; team.good = 0; }
      if (q >= 0.7) {
        row.sum = (row.sum || 0) + 1;
        if (i === team.b && ++team.good === Math.ceil(team.n * 0.75)) { team.sum += SYNC; team.sync++; team.syncAt = now; }
      }
      return true;
    }
    if (body.act !== 'down' && body.act !== 'up') return false;
    r.hold = body.act === 'down';
    return true;
  }

  /** Stand für Beamer (ohne id) oder Handy. Geheimnisse gibt es hier keine, das Handy bekommt nur weniger */
  function view(g, id) {
    const L = g.live, all = id === undefined;
    const round3 = (x) => Math.round(x * 1000) / 1000;
    const teams = L.teams.map((t) => ({ team: t.team, bot: t.bot, n: t.n, pts: t.pts, got: t.got, place: t.place, dir: round3(t.dir), sum: round3(t.sum),
      ...(L.kind === 'tug' ? { f: round3(t.f) } : L.kind === 'boat' ? { b: t.b, sync: t.sync, syncAt: t.syncAt, fin: t.fin } : { y: round3(t.y), vy: round3(t.vy), hold: t.hold, ...(all ? { res: t.res } : {}) }) }));
    return { kind: L.kind, rounds: L.rounds, round: L.round, phase: L.phase, from: L.from, until: L.until, v: L.v, teams,
      ...(L.ring ? { ring: L.ring.map(round3) } : {}),
      ...(all ? { sim: L.sim, ...(L.course ? { course: L.course } : {}),
        acts: g.rows.map((r) => (!r.r ? 0 : L.kind === 'tug' ? (L.phase === 'play' && r.r.at > L.sim - 600 ? r.r.act || 1 : 0) : L.kind === 'boat' ? [r.r.b ?? -1, r.r.q || 0] : r.r.hold ? 1 : 0)) } : {}) };
  }
  /** Ausgleich bei ungleich großen Teams: So viel mal stärker zählt jede Person im Vergleich zum größten Team.
   *  Dafür sorgt das Teilen durch team.n in tick() und input(); hier steht nur die Zahl zum Anzeigen. */
  const boost = (L, team) => (team.bot ? 1 : Math.max(...L.teams.map((t) => (t.bot ? 1 : t.n))) / team.n);
  const leads = () => false;
  return { games, T, MIN, MAX, RATE, GOAL, CATCH, beats, beatAt, judge, angles, edge, teamCount, draw, line, create, step, next, input, view, boost, leads };
})();
if (typeof module !== 'undefined') module.exports = TeamRules;
