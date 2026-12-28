'use strict';
// Dieselbe Zeitachse für Beamer und Server. Die Handys senden nur Tastendrücke.
const ArcadeRules = (() => {
  const leader = typeof module !== 'undefined' ? require('./leader-rules') : LeaderRules; // Spiele mit Spielleitung
  const team = typeof module !== 'undefined' ? require('./team-rules') : TeamRules; // Teamspiele: Team gegen Team
  const isLeader = kind => Object.hasOwn(leader.games,kind), isTeam = kind => Object.hasOwn(team.games,kind);
  /** Spiele, die der Server in Abschnitten führt (g.live), und ihr Regelmodul mit create, step, next, input und view */
  const isLive = kind => isLeader(kind) || isTeam(kind), live = kind => isTeam(kind) ? team : leader;
  const duration = 30000, intro = 6000, countdown = 3000;
  const announcement = 2400;
  // Ein Los pro gewerteter Aufgabe. Folien und Wiederholungen verändern die Chance nicht.
  function plan(ids) {
    return {ids,limit:Math.floor(ids.length/5),used:0,checked:[]};
  }
  function probability(position,total) {
    return .02 + .52 * (position/total)**2;
  }
  function draw(schedule, completed, random=Math.random) {
    if(schedule.used>=schedule.limit) return false;
    let selected=false;
    for (const id of completed) {
      const position=schedule.ids.indexOf(id)+1;
      if(!position || schedule.checked.includes(id)) continue;
      schedule.checked.push(id);
      if(random()<probability(position,schedule.ids.length)) selected=true;
    }
    return selected;
  }
  // 25 Wellen in 30 Sekunden: 14 werden von 2,8 auf 0,64 Sekunden kürzer, dann folgen 11 schnelle (0,6 bis 0,48).
  // Dieselben Grenzen für Server und Anzeige.
  const waves = 25, starts = [0];
  for(let i=0,sum=0;i<waves;i++) {
    sum+=i<14 ? 2800-i*2160/13 : 600-(i-14)*(1360/110);
    starts.push(Math.round(sum));
  }
  function waveAt(t) {
    let turn=0;
    while(turn<waves-1 && t>=starts[turn+1]) turn++;
    const start=starts[turn], length=starts[turn+1]-start;
    return {turn,start,length,phase:(t-start)/length};
  }
  // Jeder Sprung hat eine reproduzierbare Richtung, ohne eine Liste zu speichern.
  function cloud(seed,index) {
    if(index<0) return -1;
    let n=Math.imul(seed+index,0x9e3779b1);
    n=Math.imul(n^(n>>>16),0x7feb352d);
    return (n^(n>>>15)) & 1;
  }
  const isMath = kind => kind==='math' || kind==='flash';
  const games = {
    puzzle: { title:'Drehwerk', hint:'Fülle das Feld lückenlos. Ein gelöstes Feld zählt so viele Punkte, wie es Teile hat. Gespielt wird auf dem Handy.', keys:[], goal:10, duration:60000 },
    math: { title: '1×1-Sprint', hint: 'Tippe auf das richtige Ergebnis. Richtig: +1 Punkt, falsch: −1 Punkt.', keys: ['A','B','C'], goal: 20, duration: 30000 },
    flash: { title: 'Zahlenblitz', hint: 'Welche Rechnung ergibt mehr? Richtig: +1 Punkt, falsch: −1 Punkt.', keys: ['←','→'], goal: 15, duration: 20000 },
    hop: { title: 'Wolkenlauf', hint: 'Spring zur goldenen Wolke! Je 5 Wolken gibt es Punkte, für Platz 1 einen Bonus nach Vorsprung.', keys: ['←', '→'], goal: 30, duration:30000 },
    dive: { title: 'Perlentaucher', hint: 'Fange die Perle im Ring. Jede Welle wird schneller!', keys: ['Fangen'], goal: waves },
    orbit: { title: 'Sternenflug', hint: 'Wähle für jeden Stern eine Spur, auch für die Mitte. Das Tempo steigt!', keys: ['1','2','3'], goal: waves },
    ...leader.games,
    ...team.games
  };
  function rotate(cells,turns=1) {
    for(let i=0;i<turns;i++) cells=cells.map(([x,y])=>[-y,x]);
    const minX=Math.min(...cells.map(p=>p[0])), minY=Math.min(...cells.map(p=>p[1]));
    return cells.map(([x,y])=>[x-minX,y-minY]).sort(([x,y],[a,b])=>y-b||x-a);
  }
  const shapes = new Map();
  for(const rows of [['1111'],['11','11'],['111','010'],['111','100'],['111','001'],['011','110'],['110','011']]){
    const cells=rows.flatMap((line,y)=>[...line].flatMap((v,x)=>v==='1'?[[x,y]]:[]));
    for(let i=0;i<4;i++){
      const piece=rotate(cells,i);
      shapes.set(JSON.stringify(piece),piece);
    }
  }
  function shuffle(list) {
    for(let i=list.length-1;i>0;i--){
      const j=Math.floor(Math.random()*(i+1));
      [list[i],list[j]]=[list[j],list[i]];
    }
    return list;
  }
  /** Teile im n-ten Feld (ab 0): zwei Felder mit 2 Teilen, zwei mit 3 … ab dem neunten immer 6. So viele Punkte zählt es auch. */
  const pieceCount = level => Math.min(6,2+Math.floor(level/2));
  // Erst vollständig kacheln, dann die Lösung verwerfen. Jeder erhält dieselben Teile.
  function puzzle(level) {
    const height=pieceCount(level), width=4, full=(1<<(width*height))-1;
    const dead=new Set(), pieces=[];
    function tile(mask) {
      if(mask===full) return true;
      if(dead.has(mask)) return false;
      let first=0;
      while(mask & (1<<first)) first++;
      for(const piece of shuffle([...shapes.values()])){
        const x=first%width-piece[0][0], y=Math.floor(first/width);
        if(x<0 || piece.some(([a,b])=>x+a>=width || y+b>=height)) continue;
        const bits=piece.reduce((m,[a,b])=>m | (1<<((y+b)*width+x+a)),0);
        if(mask & bits || !tile(mask|bits)) continue;
        pieces.push(rotate(piece,Math.floor(Math.random()*4)));
        return true;
      }
      dead.add(mask);
      return false;
    }
    tile(0);
    return {height,width,pieces:shuffle(pieces)};
  }
  // Auch alternative Lösungen zählen. Position und Drehung werden je Teil geprüft.
  function fits(board,moves) {
    if(!Array.isArray(moves) || moves.length!==board.pieces.length) return false;
    const used=new Set();
    for(const [i,piece] of board.pieces.entries()){
      const move=moves[i];
      if(!Array.isArray(move) || move.length!==3 || !move.every(Number.isInteger)) return false;
      const [x,y,r]=move;
      if(x<0 || y<0 || r<0 || r>3) return false;
      for(const [a,b] of rotate(piece,r)){
        const pos=(y+b)*board.width+x+a;
        if(x+a>=board.width || y+b>=board.height || used.has(pos)) return false;
        used.add(pos);
      }
    }
    return used.size===board.width*board.height;
  }
  function comparisonDeck() {
    function expression(value) {
      if(value===20 || Math.random()<.5){
        const n=1+Math.floor(Math.random()*(value-1));
        return (value-n)+' + '+n;
      }
      const n=1+Math.floor(Math.random()*(20-value));
      return (value+n)+' − '+n;
    }
    return Array.from({length:60},(_,i)=>{
      const distance=1+Math.floor(Math.random()*Math.max(2,10-i));
      const low=2+Math.floor(Math.random()*(19-distance));
      const values=Math.random()<.5?[low,low+distance]:[low+distance,low];
      return {values,choices:values.map(expression)};
    });
  }
  function solution(card) {
    return card.values ? Number(card.values[1]>card.values[0]) : card.choices.indexOf(card.a*card.b);
  }
  // Gleiche Reihenfolge für alle. 100 Karten reichen auch bei 350 ms pro Treffer.
  function multiplicationDeck() {
    const cards = [];
    for (let a=1; a<=10; a++) for (let b=1; b<=10; b++) {
      const product = a*b;
      const wrong = [...new Set([a,b,1,2,10].flatMap(d=>[product-d,product+d]))]
        .filter(n=>n>0 && n<=100);
      const pick = () => wrong.splice(Math.floor(Math.random()*wrong.length),1)[0];
      const choices = [pick(),pick()];
      choices.splice(Math.floor(Math.random()*3),0,product);
      cards.push({a,b,choices});
    }
    for (let i=cards.length-1;i>0;i--) {
      const j = Math.floor(Math.random()*(i+1));
      [cards[i],cards[j]] = [cards[j],cards[i]];
    }
    return cards;
  }
  const catchRadius = .165;
  const pause = (kind,row) => kind==='hop' ? (row.ok ? 310 : 850) : (row.ok ? 350 : 1300);
  function mathTurn(row, now) {
    const feedback = row.turn >= 0 && now-row.at < pause('math',row);
    return feedback ? row.turn : row.turn+1;
  }
  function create(kind, id, now, quizMax, players, teams=false, rounds=3) {
    const {goal, keys} = games[kind];
    if(isTeam(kind)) { players=team.line(players,teams); teams=true; }
    const path = kind==='puzzle' ? [puzzle(0)] : kind === 'math' ? multiplicationDeck() : kind==='flash' ? comparisonDeck() : kind==='hop' || isLive(kind) ? [] : Array.from({length:goal}, () => kind === 'dive'
      ? .31 + Math.random() * .38 : Math.floor(Math.random() * keys.length));
    const seed=kind==='hop'?Math.floor(Math.random()*0x100000000):undefined;
    return { kind, id, teams, seed, ...(isLive(kind)?{live:live(kind).create(kind,rounds)}:{}), local:kind==='puzzle' || isLive(kind), start:now + intro + countdown, duration:games[kind].duration===undefined?duration:games[kind].duration, quizMax, cap:Math.round(quizMax/10), path, done:false,
      rows:players.map(({id,name,avatar,team,cloudBest,bot},i) => ({id,name,no:i+1,...(bot?{bot}:{}),...(avatar?{avatar:{...avatar}}:{}),...(teams?{team}:{}),...(kind==='hop'?{record:cloudBest||0}:{}),hits:0,turn:-1,at:0,key:-1,ok:false})) };
  }
  /** Spiele, deren Rundenpunkte direkt als Quizpunkte zählen */
  const isDirect = kind => isMath(kind) || kind==='puzzle' || isLive(kind);
  /** Wertung einer Person in der Runde: Kopfrechnen = richtige minus falsche Aufgaben (nie unter 0),
   *  Drehwerk = Teile aller gelösten Felder, sonst die Treffer */
  function points(kind, row) {
    if(kind==='puzzle') {
      let sum=0;
      for(let i=0;i<row.hits;i++) sum+=pieceCount(i);
      return sum;
    }
    return isMath(kind) ? Math.max(0, 2*row.hits-row.turn-1) : row.hits;
  }
  /** Quizpunkte im Wolkenlauf, immer ganze Zahlen und jede Runde für sich.
   *  Basis: 1 Punkt je 5 erreichte Wolken. Platz 1 bekommt dazu 2 Punkte und 1 Punkt je angefangene 2 Wolken
   *  Vorsprung auf die nächstniedrigere Höhe (gezählt bis 20 Wolken). Bei großen Quizzen wachsen alle Beträge mit (unit). */
  const hopUnit = quizMax => Math.max(1,Math.round(quizMax/200));
  function hopPoints(hits, all, quizMax=0) {
    const best=Math.max(...all), below=all.filter(n=>n<best);
    const lead=hits===best && below.length ? Math.min(20,best-Math.max(...below)) : 0;
    return hopUnit(quizMax)*(Math.floor(hits/5) + (lead ? 2+Math.ceil(lead/2) : 0));
  }
  /** Reihenfolge nach points, im Team nach dem Durchschnitt */
  function ranking(g) {
    let rows = g.rows.map(r=>({...r,points:points(g.kind,r)}));
    if (g.teams) {
      const groups = new Map();
      for (const r of rows) {
        if (!groups.has(r.team)) groups.set(r.team,{team:r.team,points:0,n:0});
        const group = groups.get(r.team);
        group.points+=r.points;
        group.n++;
      }
      rows = [...groups.values()].map(r=>({...r,points:r.points/r.n}));
    }
    return rows.sort((a,b)=>b.points-a.points);
  }
  function press(g, row, key, now, question) {
    const t = now - g.start, game = games[g.kind];
    if (!row || g.done || t < 0 || t >= g.duration) return false;
    if(g.kind==='puzzle'){
      if(question!==row.hits || !fits(g.path[row.hits],key)) return false;
      Object.assign(row,{turn:row.hits,at:now,ok:true});
      row.hits++;
      g.path[row.hits] ??= puzzle(row.hits);
      return true;
    }
    if (!Number.isInteger(key) || key < 0 || key >= game.keys.length) return false;
    if (isMath(g.kind)) {
      const turn = row.turn+1;
      if (question !== turn || mathTurn(row,now) !== turn) return false;
      const ok = key===solution(g.path[turn]);
      Object.assign(row,{turn,at:now,key,ok});
      if (ok) row.hits++;
      return true;
    }
    const hop = g.kind === 'hop', wave=waveAt(t), turn = hop ? row.hits : wave.turn;
    if (hop ? row.at && now-row.at < pause('hop',row) : row.turn === turn) return false;
    if (!hop && row.turn > turn) return false; // verspätet angekommen, die nächste Welle zählt schon
    const ok = hop ? key===cloud(g.seed,turn) : g.kind === 'dive' ? Math.abs(wave.phase-g.path[turn]) <= catchRadius : key === g.path[turn];
    Object.assign(row, {turn, at:now, key, ok});
    if (ok) row.hits++;
    return true;
  }
  function settle(g, participants, now) {
    if (g.done || now < g.start + g.duration) return false;
    g.done = true;
    const sorted = ranking(g), heights = g.rows.map(r=>r.hits);
    const winners = new Set(sorted.filter(r=>r.points>0 && r.points===sorted[0].points).map(r=>g.teams?r.team:r.id));
    for (const row of g.rows) {
      const own = sorted.find(r=>g.teams?r.team===row.team:r.id===row.id);
      row.place = 1+sorted.filter(r=>r.points>own.points).length;
      row.places = sorted.length;
      row.won = winners.has(g.teams?row.team:row.id);
      const p = participants.get(row.id);
      if (!p) continue;
      if(g.kind==='hop') {
        row.newRecord=row.hits>row.record;
        p.cloudBest=row.record=Math.max(row.record,row.hits);
        row.gain=hopPoints(row.hits,heights,g.quizMax);
        row.bonus=row.gain-hopUnit(g.quizMax)*Math.floor(row.hits/5); // Anteil für den Vorsprung
        p.score+=row.gain;
        continue;
      }
      if(isDirect(g.kind)) { // jede Runde zählt für sich, unabhängig von Quizgröße und Bonus der anderen Spiele
        row.gain=points(g.kind,row);
        p.score+=row.gain;
        continue;
      }
      // Erst den persönlichen Anteil runden, auch bei z. B. 24 Quizpunkten.
      const goal = games[g.kind].goal;
      const bonus = Math.round(g.quizMax * Math.min(row.hits,goal) / (10 * goal));
      row.gain = Math.max(0, bonus - (p.arcadeBest || 0));
      p.score += row.gain;
      p.arcadeBest = (p.arcadeBest || 0) + row.gain;
      row.kept = row.gain < bonus; // ein Teil war schon in einer früheren Runde geholt
    }
    return true;
  }
  return {duration, intro, countdown, announcement, plan, probability, draw, games, create, press, settle, mathTurn, points, hopPoints, hopUnit, ranking, waveAt, starts, cloud, isMath, isDirect, isLeader, isTeam, isLive, live, pieceCount, solution, rotate, puzzle, fits, pause, catchRadius};
})();
if (typeof module !== 'undefined') module.exports = ArcadeRules;
