// Gleiche Rätsel auf allen Geräten. Der Server prüft die Spielzüge selbst.
const MiniGames = (() => {
  const INTRO = 10; // Sekunden Anleitung mit Countdown vor jedem Spiel, wenn kein Host startet (eigenes Tempo, Team-Pace)
  const games = {
    sprint: { name: 'Feu vert', icon: 'timer', time: 45, rule: 'Accélérez dès que le feu passe au vert ! Le plus petit total sur trois manches gagne. Faux départ ou raté ? La manche compte 500 ms. Aucune manche ne coûte plus.', team: 'Pour l’équipe, c’est le temps total moyen qui compte. Chaque personne joue trois manches.' },
    echo: { name: 'Suite de sons', icon: 'music', time: 30, rule: 'Retenez les touches qui s’allument et rejouez la suite.', team: 'Partagez-vous la suite. Retenez chacun le début ou la fin.' },
    lights: { name: 'Lumières éteintes', icon: 'sparkle', time: 45, rule: 'Éteignez toutes les lumières. Chaque appui change aussi les voisines directes, la diagonale ne compte pas.', team: 'Une personne prévoit les coups, les autres vérifient les cases voisines.' },
    trail: { name: 'Chemin d’étoiles', icon: 'target', time: 60, rule: 'Reliez les nombres dans l’ordre. Passez par chaque case exactement une fois, sans pas en diagonale.', team: 'Planifiez ensemble depuis les deux extrémités. Où les chemins se rejoignent-ils ?' },
  };
  const options = ['Résolu', 'Passé'];
  const adjacent = (a, b, size) => Math.abs(a % size - b % size) + Math.abs(Math.floor(a / size) - Math.floor(b / size)) === 1;
  function toggle(mask, i) {
    for (let j = 0; j < 9; j++) if (i === j || adjacent(i, j, 3)) mask ^= 1 << j;
    return mask;
  }
  function puzzle(q) {
    let seed = 2166136261;
    for (const c of q.id) seed = Math.imul(seed ^ c.charCodeAt(0), 16777619);
    const pick = (n) => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) >>> 8) % n;
    const level = q.difficulty ?? 1;
    if (q.mini === 'echo') return { size: 2, sequence: Array.from({ length: 4 + 2 * level }, () => pick(4)) };
    if (q.mini === 'lights') {
      // Rückwärts vom leeren Feld aus erzeugen. Jeder Schalter ist sein eigenes Inverses.
      const pool = Array.from({ length: 9 }, (_, i) => i);
      let mask = 0;
      for (let i = 0; i < 2 + level * 2; i++) mask = toggle(mask, pool.splice(pick(pool.length), 1)[0]);
      return { size: 3, mask };
    }
    // Zufälliger vollständiger Weg. Nur die nummerierten Stationen sind vorgegeben.
    const path = [pick(16)];
    function extend() {
      if (path.length === 16) return true;
      const next = [];
      for (let i = 0; i < 16; i++) if (!path.includes(i) && adjacent(path.at(-1), i, 4)) next.push(i);
      while (next.length) {
        path.push(next.splice(pick(next.length), 1)[0]);
        if (extend()) return true;
        path.pop();
      }
      return false;
    }
    extend();
    const marks = [[0, 5, 10, 15], [0, 3, 7, 11, 15], [0, 2, 5, 8, 11, 13, 15]][level];
    return { size: 4, stops: marks.map(i => path[i]) };
  }
  function canVisit(stops, moves, i) {
    if (!moves.length) return i === stops[0];
    if (moves.includes(i) || !adjacent(moves.at(-1), i, 4)) return false;
    if (!stops.includes(i)) return true;
    return stops.find(s => !moves.includes(s)) === i && (i !== stops.at(-1) || moves.length === 15);
  }
  function solved(q, moves) {
    if (q.mini === 'sprint') return false;
    if (!Array.isArray(moves) || !moves.length || moves.length > 16) return false;
    const p = puzzle(q);
    if (!moves.every(i => Number.isInteger(i) && i >= 0 && i < p.size ** 2)) return false;
    if (p.sequence) return moves.length === p.sequence.length && moves.every((i, k) => i === p.sequence[k]);
    if (p.stops) return moves.length === 16 && moves.every((i, k) => canVisit(p.stops, moves.slice(0, k), i));
    return moves.reduce(toggle, p.mask) === 0;
  }
  // Ampelstart: Keine Runde zählt mehr als PENALTY. So wirft ein Fehlstart niemanden aus dem Rennen,
  // lohnt sich aber auch nicht gegenüber langsamem Tippen. Das Gerät meldet Fehlstart und Verpasst als MISSED.
  const PENALTY = 500, MISSED = 3000, WORST = 3 * PENALTY;
  function race(times) {
    if (!Array.isArray(times) || times.length !== 3 || !times.every(t => Number.isInteger(t) && t >= 100 && t <= MISSED)) return null;
    const counted = times.map(t => Math.min(t, PENALTY));
    return { times: counted, ms: counted.reduce((a, b) => a + b, 0), hit: times.some(t => t < MISSED) };
  }
  /** Anteil der Punkte: 300 ms gesamt = alles, 1.500 ms = die Hälfte, ohne einen Treffer nichts */
  const raceShare = r => (r.hit ? 1 - (r.ms - 300) / (WORST - 300) / 2 : 0);
  function ranking(participants, answers, teams) {
    const players = [], groups = new Map();
    for (const p of participants) {
      const a = answers.get(p.id);
      if (a?.times && a.hit) players.push({ name: p.name, times: a.times, ms: a.ms });
      if (!teams || p.team == null) continue;
      if (!groups.has(p.team)) groups.set(p.team, { team: p.team, n: 0, sum: 0, hit: false });
      const group = groups.get(p.team);
      group.n++;
      group.sum += a?.ms ?? WORST;
      group.hit ||= !!a?.hit;
    }
    const ranked = rows => {
      rows.sort((a, b) => a.ms - b.ms);
      rows.forEach((r, i) => { r.rank = i && r.ms === rows[i-1].ms ? rows[i-1].rank : i + 1; });
      return rows;
    };
    const board = [...groups.values()].filter(g => g.hit).map(g => ({ team: g.team, ms: g.sum / g.n }));
    return { players: ranked(players), teams: ranked(board) };
  }
  // Eine gemeinsame Auswahl pro Abstimmung. Nur die Vorschau lost im Browser aus.
  const randomIndex = n => Math.floor(Math.random()*n);
  function ballotOptions(available, pick=randomIndex) {
    const pool=[...new Set(available)];
    if(pool.length<2) throw new RangeError('Un vote nécessite au moins deux jeux différents.');
    return Array.from({length:Math.min(4,pool.length)},()=>pool.splice(pick(pool.length),1)[0]);
  }
  function ballotResult(choices, votes, now, pick=randomIndex) {
    const counts=Object.fromEntries(choices.map(k=>[k,0]));
    let total=0;
    for (const key of votes) if (choices.includes(key)) { counts[key]++; total++; }
    const max=Math.max(...Object.values(counts));
    const leaders=choices.filter(k=>counts[k]===max);
    const winner=leaders[pick(leaders.length)];
    const revealAt=now+(leaders.length>1?3300:800);
    return {counts,total,leaders,winner,revealAt,until:revealAt+2200};
  }
  return { INTRO, games, options, puzzle, toggle, canVisit, solved, race, raceShare, PENALTY, MISSED, ranking, ballotOptions, ballotResult };
})();
if (typeof module !== 'undefined') module.exports = MiniGames;
