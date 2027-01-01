'use strict';
/** Kacheln aller Minispiele: kleiner Bildschirm mit Vorschau, darunter der Name. 📱 = läuft immer auf den eigenen Geräten, 👑 = mit Spielleitung. Oben stehen die Teamspiele */
function arcadeChoices(onPick, pool = MiniDemo.keys(), used = []) {
  const card = (kind,tour,pic,title,sub,pick) => h('button.arcade-choice.arcade-vote',{'data-tour':tour,type:'button',style:{'--game':MiniDemo.colors[kind]},onclick:pick},
    h('span.arcade-screen',pic),h('span',h('b',title),h('small',sub)));
  const choice = kind => {
    const game=MiniDemo.info(kind);
    const own=kind==='puzzle' || Object.hasOwn(MiniGames.games,kind);
    return h('button.arcade-choice',{'data-tour':'game.choice',type:'button',style:{'--game':MiniDemo.colors[kind]},title:game.rule+' ('+MiniDemo.length(kind)+')',onclick:()=>kind==='sprint' ? sprintMode(onPick, pool.includes('sprint')) : onPick(kind)},
      h('span.arcade-screen',MiniDemo.movie(kind),ArcadeRules.isLeader(kind)?h('i',{role:'img','aria-label':'mit Spielleitung'},'👑'):own?h('i',{role:'img','aria-label':'immer auf den Handys'},'📱'):null),h('b',game.name));
  };
  return h('div.arcade-choices',
    card('hop','game.random',icon('dices'),'Zufälliges Spiel','QuizE lost eines aller Spiele aus.',()=>{ // keines, das in der Sitzung schon dran war, und nicht zweimal dasselbe hintereinander
      const fresh=pool.filter(k=>!used.includes(k)), rest=(fresh.length?fresh:pool).filter((k,_,all)=>all.length<2 || k!==lastDrawn);
      onPick(lastDrawn=rest[Math.floor(Math.random()*rest.length)]);
    }),
    card('vote','game.vote',MiniDemo.movie('vote'),'‹Kurs abstimmen lassen›','Alle sehen dieselben vier zufälligen Spiele und haben 10 Sekunden zum Abstimmen. Das Spiel mit den meisten Stimmen gewinnt.',()=>onPick('vote')),
    h('p.arcade-own','Oder selbst auswählen:'),
    h('h3.arcade-sec','Team gegen Team'),MiniDemo.keys().filter(ArcadeRules.isTeam).map(choice),
    h('h3.arcade-sec','Einzeln oder in Teams'),MiniDemo.keys().filter(k=>!ArcadeRules.isTeam(k)).map(choice));
}
function sprintMode(pick, automatic = true) {
  if (!automatic) return pick('signal');
  modal(close => [
    h('h2','Ampelstart'),
    ...['sprint','signal'].map(kind => h('button.btn.sprint-mode' + (kind === 'sprint' ? '.primary' : '.ghost'),
      {type:'button', onclick:()=>{ close(); pick(kind); }},
      MiniDemo.movie(kind), h('span', h('b',kind === 'sprint' ? 'Automatik' : '👑 Mit Spielleitung'),
        h('small',kind === 'sprint' ? 'Drei Starts pro Person. Die kürzeste Gesamtzeit gewinnt.' :
          'Ab zwei Personen schaltet ein Mitspieler auf Grün und darf mit Gelb antäuschen. Ihr sammelt Rundenpunkte.'))))
  ], {small:true, x:true});
}
let lastDrawn = null; // zuletzt ausgelostes Spiel
const closeX = close => h('button.btn.icon.ghost.sd-x',{type:'button',title:'Schließen','aria-label':'Schließen',onclick:close},icon('close'));
const arcadeScreen = () => h('select',{'aria-label':'Spielfeld'},
  h('option',{value:'host'},'Beamer · Handys als Controller'),
  h('option',{value:'local'},'Handys · Live-Rangliste am Beamer'));
/** Wie oft in den Spielen mit 👑 gespielt wird, bevor der Sieger feststeht */
const arcadeRounds = value => h('select',{'aria-label':'Runden bei 👑'},[3,5].map(n=>h('option',{value:String(n),selected:n===value},n+' Runden')));
/** Anzahl der Teams in den Spielen „Team gegen Team“. quiz = es gibt Quizteams zum Übernehmen */
const arcadeCrews = (value, quiz) => h('select',{'aria-label':'Teams bei „Team gegen Team“'},quiz?h('option',{value:'quiz'},'Quizteams übernehmen'):null,
  [2,3,4].map(n=>h('option',{value:String(n),selected:n===value},n+' Teams auslosen')));
const ARCADE_NOTE = '📱 und 👑 laufen immer auf den Handys, abgestimmte Spiele auch. 👑 heißt: In jeder Runde leitet jemand anderes. Im Team zählt der Durchschnitt. Bei „Team gegen Team“ ist der Beamer das Spielfeld, die Handys sind die Tasten.';
/** Übersicht → ＋ → Minispiel starten: Auswahl, danach der Warteraum. start({kind,local,teams,rounds}) legt die Sitzung an */
function arcadeStartDialog(start) {
  const screen=arcadeScreen(), rounds=arcadeRounds(3), crews=arcadeCrews(2);
  const mode=h('select',{'aria-label':'Wertung'},h('option',{value:'0'},'Einzeln'),
    Array.from({length:5},(_,i)=>h('option',{value:String(i+2)},(i+2)+' Teams auslosen')));
  let busy=false;
  modal(close => [
    h('div.sd-head',h('div.sd-title',h('h2','Minispiel starten')),tourBtn('game'),
      closeX(close)),
    h('p','Nach der Auswahl öffnet sich der Warteraum mit QR-Code. Dort startest du das Spiel, sobald alle da sind.'),
    h('div.arcade-settings',{'data-tour': 'game.settings'},h('label.arcade-mode','Spielfeld',screen),h('label.arcade-mode','Wertung',mode),h('label.arcade-mode',{'data-tour':'game.rounds'},'Runden bei 👑',rounds),h('label.arcade-mode',{'data-tour':'game.teams'},'Team gegen Team',crews)),
    arcadeChoices(kind=>{
      if(busy) return;
      busy=true;
      close();
      start({kind,local:kind==='puzzle' || screen.value==='local',teams:Number((ArcadeRules.isTeam(kind)?crews:mode).value),rounds:Number(rounds.value)});
    }),
    h('p.arcade-note',ARCADE_NOTE)
  ],{wide:true,tour:'game'});
}
/** Beschriftung von „Weiter“ nach einem Minispiel. Der Server nennt das Ziel (`to`), der Text steht hier, damit er übersetzt wird */
const arcadeNext = (g) => ({ end: 'Zur Siegerehrung', board: 'Zur Rangliste', lobby: 'Zum Warteraum', next: 'Weiter' })[g.to] || g.continueLabel || 'Zurück zum Quiz';
const arcadeTeam = i => TEAMS[i].icon+' Team '+TEAMS[i].name;
const arcadeAverage = r => 'Ø '+r.points.toLocaleString('de-DE',{maximumFractionDigits:2});
const arcadePerHead = g => ArcadeRules.isDirect(g.kind) ? 'Punkte pro Person' : 'Treffer pro Person';
/** Ergebnis einer Runde für die Tabelle: Überschrift, Glückwunsch und je Zeile Platz, Name, Einzelheiten und der hochzuzählende Wert */
function arcadeResult(g) {
  const sorted=ArcadeRules.ranking(g), nameOf=r=>r.name ?? arcadeTeam(r.team);
  const winners=sorted.filter(r=>r.points>0 && r.points===sorted[0].points);
  const title=winners.length===0?'Gut versucht!':winners.length>3?
    'Glückwunsch an alle '+winners.length+' auf Platz 1!':'Glückwunsch, '+winners.map(nameOf).join(' & ')+'!';
  const best=sorted[0].points;
  const units={puzzle:['Punkt','Punkte'],math:['Punkt','Punkte'],flash:['Punkt','Punkte'],hop:['Sprung','Sprünge'],orbit:['Stern','Sterne'],dive:['Perle','Perlen']}, unitOf=units[g.kind] || ['Punkt','Punkte'];
  const crew=ArcadeRules.isTeam(g.kind); // dort bekommen alle im Team dieselben Punkte
  const result=g.teams && !crew ? arcadeAverage(sorted[0])+' '+arcadePerHead(g) : best+' '+unitOf[best===1?0:1];
  // Nur das Ergebnis aus diesem Spiel. Die Gesamtpunkte zählt danach die Rangliste zusammen.
  const goal=ArcadeRules.games[g.kind].goal, u=ArcadeRules.hopUnit(g.quizMax);
  const scoring=!g.teams && (!g.solo || g.kind==='hop' || ArcadeRules.isDirect(g.kind)); // ohne Quiz gibt es für Perlen und Sterne keine Punkte
  const detail=r=>g.kind==='puzzle'?r.hits+(r.hits===1?' Feld':' Felder'):ArcadeRules.isMath(g.kind)?'✓ '+r.hits+'  ✗ '+(r.turn+1-r.hits):
    g.kind==='hop'?r.hits+(r.hits===1?' Sprung':' Sprünge'):ArcadeRules.isLeader(g.kind)?(r.led?'👑 '+r.led+'×':''):r.hits+' von '+goal;
  const info=crew?'Punkte aus allen Runden, für jede Person im Team':g.teams?'Teamwertung · '+arcadePerHead(g):scoring?'Punkte aus diesem Spiel':'Treffer';
  const rule=g.teams?'':g.kind==='hop'?'Je 5 Wolken +'+u+' · Platz 1 bekommt +'+2*u+' und je 2 Wolken Vorsprung +'+u:
    sorted.some(r=>r.kept)?'Schon früher geholter Bonus ist abgezogen':'';
  let place=1;
  const rows=sorted.map((r,i)=>{
    if(i && sorted[i-1].points!==r.points) place=i+1;
    const plus=n=>'+'+fmtNum(n);
    const [note,value,fmt]=g.teams ? [g.rows.some(x=>x.bot && x.team===r.team)?'🤖':r.n+' Pers.',r.points,crew?n=>'+'+n:n=>arcadeAverage({points:n})] :
      scoring ? [detail(r),r.gain || 0,plus] : ['',r.hits,n=>detail({...r,hits:n})];
    return {row:r,name:nameOf(r)+(r.newRecord?' ★':''),place,won:r.points>0,note,value,fmt,
      from:g.teams?r.team:g.rows.findIndex(x=>x.id===r.id)}; // Reihenfolge vor dem Zählen
  });
  return {winners:winners.length,title,result,info,rule,rows,scoring,round:g.teams && !crew ? v=>v : Math.round};
}
/** bar = Knöpfe und Endstand übernimmt die Präsentation (untere Leiste, Tabelle auf der Bühne) */
function createArcadeHost(root, ctl, audio, {bar = false} = {}) {
  const {games, isDirect} = ArcadeRules;
  let game, shown, panel, live = null, local = false, laps = 3, crew = 2, lastSound=0;
  const teamName = arcadeTeam;
  const nameOf = r => r.name ?? teamName(r.team);
  const average = arcadeAverage;
  const unit = g => isDirect(g.kind) ? 'Punkten' : 'Treffern';
  const perHead = arcadePerHead;
  function choose(st) {
      if (st.nextAt) ctl('holdNext');
      const screen = arcadeScreen();
      screen.value = (st.game ? st.game.local : local) ? 'local' : 'host';
      const rounds = arcadeRounds(st.game?.rounds || laps);
      const online = st.participants.filter(p=>p.online);
      const q = st.questions?.[st.index], video = q?.type==='video' || q?.at!=null; // dort gehen nur die Live-Spiele
      const existing = st.teams && new Set(online.map(p=>p.team)).size>=2;
      const mode = h('select',{'aria-label':'Wertung'},
        h('option',{value:'0'},'Einzeln'),
        existing ? h('option',{value:'quiz',selected:true},'Quizteams übernehmen') : null,
        Array.from({length:Math.max(0,Math.min(6,online.length)-1)},(_,i)=>
          h('option',{value:String(i+2)},(i+2)+' Teams auslosen')));
      const crews = arcadeCrews(ArcadeRules.isTeam(st.game?.kind) ? st.game.teams : crew, existing);
      modal(close => [
        h('div.sd-head',h('div.sd-title',h('h2','Minispiele')),closeX(close)),
        h('div.arcade-settings',h('label.arcade-mode','Spielfeld',screen),h('label.arcade-mode','Wertung',mode),h('label.arcade-mode','Runden bei 👑',rounds),h('label.arcade-mode','Team gegen Team',crews)),
        arcadeChoices(async kind=>{
            if(st.phase==='open' && !await confirmBox('Die laufende Frage wird geschlossen und ausgewertet. Minispiel starten?','Frage schließen und starten',{safe:true})) return;
            local=screen.value==='local'; laps=Number(rounds.value);
            const picked=(ArcadeRules.isTeam(kind)?crews:mode).value, teams=picked==='quiz'?'quiz':Number(picked);
            if(ArcadeRules.isTeam(kind) && teams!=='quiz') crew=teams;
            close(); ctl('arcade',{kind,local:kind==='puzzle' || local,teams,rounds:laps,index:st.index,closeQuestion:st.phase==='open'});
          },video ? [...MiniDemo.keys().filter(k=>!Object.hasOwn(MiniGames.games,k)), 'signal'] : MiniDemo.keys(),st.miniUsed),
        h('p.arcade-note',ARCADE_NOTE),
        st.game ? null : h('details.arcade-note',h('summary','Punkte und Teams'),
        h('p','Kopfrechnen (1×1-Sprint, Zahlenblitz): +1 Punkt je richtiger, −1 je falscher Aufgabe. Drehwerk: je gelöstem Feld so viele Punkte, wie es Teile hat. Wolkenlauf: Punkte je 5 Wolken, für Platz 1 ein Bonus nach Vorsprung. Das zählt in jeder Runde.'),
        h('p','Spiele mit 👑: Je Runde gibt es bis zu 3 Punkte, im Hütchenspiel 5 für jede gefundene Perle. Bei Ochs am Berg zählt die Strecke bis zu 5 Punkte, der Sieg bringt 2 dazu. Die Spielleitung wählt vorher eine Vertrauensperson und bekommt dieselben Punkte wie sie.'),
        h('p','Team gegen Team (Tauziehen, Drachenboot, Ballonfahrt): In jeder Runde bekommen alle im besten Team 3 Punkte. Bei drei oder vier Teams gibt es für Platz 2 noch 2 Punkte, sonst 1 Punkt. Es zählt der Durchschnitt, große und kleine Teams haben also dieselben Chancen. Wer allein ist, spielt gegen die Automatik.'),
        h('p','Perlentaucher und Sternenflug: Dein bestes Ergebnis zählt als Bonus für das ganze Quiz. ' +
          (Math.round(st.arcadeCap) ? 'Bis zu ' + Math.round(st.arcadeCap) + ' Bonuspunkte (10 % gerundet).' : 'Bei weniger als 5 Quizpunkten spielt ihr ohne Bonus.')),
        h('p','Ampelstart, Klangfolge, Licht aus und Sternpfad zählen wie eine Quizfrage bis zu 10 Punkte. Für sie und für abgestimmte Spiele gelten „Spielfeld“ und „Wertung“ nicht: Quizteams spielen zusammen, sonst alle einzeln.'))
      ],{wide:true});
  }
  function frame(msg) {
    if (game?.id !== msg.arcadeFrame || game.done) return;
    if (msg.live) { game.live = msg.live; live?.update(msg.live); return; }
    let hit=false, miss=false;
    msg.frame.forEach(([hits,turn,at,key,ok],i) => {
      if (at>game.rows[i].at) { if(ok) hit=true; else miss=true; }
      Object.assign(game.rows[i],{hits,turn,at,key,ok});
    });
    // Bei großen Gruppen höchstens ein gemeinsamer Klang pro Akzent.
    const now=serverTime();
    if (now-lastSound>Math.min(650,120+game.rows.length*25) && (hit || (miss && game.rows.length<4))) {
      audio?.sfx(hit?'arcadeHit':'arcadeMiss',game.kind);
      lastSound=now;
    }
  }
  function standings(box, goal) {
    const count = Math.min(8,ArcadeRules.ranking(game).length);
    const board = h('div.arcade-live');
    const lines = Array.from({length:count}, () => {
      const rank = h('b'), name = h('span'), fill = h('i'), score = h('strong');
      const line = h('div',h('span',rank,name),h('div',fill),score);
      line.style.height = 100/count+'%';
      board.append(line);
      return {name,rank,fill,score};
    });
    box.append(board);
    let last = '';
    return () => {
      const key = game.rows.map(r=>ArcadeRules.points(game.kind,r)).join(',');
      if (key===last) return;
      last=key;
      let place=1;
      const sorted = ArcadeRules.ranking(game);
      sorted.slice(0,count).forEach((r,i)=>{
        if (i && sorted[i-1].points!==r.points) place=i+1;
        const {name,rank,fill,score} = lines[i];
        name.textContent=nameOf(r);
        rank.textContent=place+'. ';
        fill.style.backgroundColor = game.teams ? TEAMS[r.team].hex : 'hsl('+(r.no*137)%360+',95%,68%)';
        fill.style.width=r.points/Math.max(goal,sorted[0].points)*100+'%';
        score.textContent=game.teams ? average(r) : isDirect(game.kind) || game.kind==='hop' ? String(r.points) : r.hits+' / '+goal;
      });
    };
  }
  function instructions(g) {
    // Ein festes Beispiel nutzt dieselbe Grafik wie die Runde, ohne die erste Aufgabe zu verraten.
    const example = {
      puzzle:{keys:['↻','Ziehen'],key:0,action:'Antippen dreht ein Teil, auch auf dem Feld. Ziehe es in die Lücke. Passt es noch nicht, bleibt es liegen und du drehst weiter.'},
      math: {path:[{a:6,b:7,choices:[36,42,49]}],keys:['36','42','49'],key:1,action:'6 × 7 ergibt 42. Tippe auf 42.'},
      flash: {path:[{choices:['8 + 5','16 − 7'],values:[13,9]}],key:0,action:'13 ist größer als 9. Tippe links!'},
      hop: {key:1,action:'Gold ist rechts. Spring mit → nach rechts.'},
      dive: {path:[.5],key:0,action:'Die Perle ist im Ring. Jetzt fangen!'},
      orbit: {path:[2],key:2,action:'Der Stern fällt auf Spur 3. Tippe auf 3.'}
    }[g.kind];
    const picture=h('canvas',{width:900,height:540,'aria-label':example.action});
    const ctx=picture.getContext('2d');
    ctx.scale(3,3);
    if(g.kind==='puzzle'){
      ctx.fillStyle='#19234d';ctx.fillRect(0,0,300,180);
      function square(x,y,color){
        ctx.fillStyle=color;ctx.beginPath();ctx.roundRect(x,y,34,34,6);ctx.fill();
        ctx.fillStyle='#ffffff55';ctx.fillRect(x+5,y+4,20,3);
      }
      for(let y=0;y<2;y++) for(let x=0;x<4;x++) square(138+38*x,54+38*y,x+y*2<3?'#50e5cc':'#3e4c76');
      for(const [x,y] of [[0,0],[1,0],[1,1],[1,2]]) square(10+x*38,34+y*38,'#ffb749');
      ctx.fillStyle='#fff';ctx.font='bold 34px system-ui';ctx.fillText('↻',90,100);
    } else arcadeTile(ctx,{kind:g.kind,path:example.path,start:0,example:true,pad:g.pad || g.local},
      {no:1,name:'Beispiel',hits:0,key:-1,turn:-1,at:0,ok:false},1300,0);
    const buttons=(example.keys || (g.kind==='flash' && (g.pad || g.local) ? example.path[0].choices : games[g.kind].keys)).map((text,i)=>
      h('b'+(i===example.key?'.chosen':''),text));
    return h('div.arcade-guide',
      h('div.arcade-example',picture,h('div.arcade-example-keys',buttons)),
      h('div.arcade-how',h('small',g.duration/1000+' SEKUNDEN'+' · '+(g.teams?'TEAMRUNDE':'EINZELRUNDE')),
        h('strong',games[g.kind].hint),h('p',example.action),
        h('span',g.training?'Solo-Training · Tippe unten auf die Tasten.':g.local?'Spiele auf deinem Handy.':'Finde deine Nummer auf dem Beamer.'),
        g.teams?h('span','Das Team mit den meisten '+unit(g)+' pro Person gewinnt.'):null));
  }
  function finish(box,g) {
    const {winners,title,result,info,rule,rows,scoring,round}=arcadeResult(g);
    const celebration=h('div.arcade-celebrate'+(winners?'.won':''),h('i.fx-rays'),h('span',winners?'🏆':'👏'),h('strong',title),
      h('p',winners?result:'Beim nächsten Mal klappt es bestimmt.'));
    box.append(celebration);
    if(winners) setTimeout(()=>{ if(celebration.isConnected){ confetti({count:130,x:.2,y:.45}); confetti({count:130,x:.8,y:.45}); } },450);
    audio?.sfx(winners?'arcadeVictory':'outro',g.kind);
    setTimeout(()=>celebration.remove(),3200);
    const cols=rows.length>16?3:rows.length>8?2:1;
    box.append(h('p',info,rule?h('small',rule):null),
      h('div.arcade-results.cols-'+cols,{style:{'--rows':Math.ceil(rows.length/cols)}},rows.map((r,i)=>{
        const end=h('b'), first=r.place===1 && r.won;
        if(scoring) rollNumber(end,0,r.value,{delay:3000,ms:1100,fmt:r.fmt,round}); // sobald der Glückwunsch ausblendet
        else end.textContent=r.fmt(r.value);
        return h(first?'div.first':'div',{style:{'--i':Math.min(i,16)}},h('b',first?'🏆':r.place+'.'),h('strong',r.name),h('span',r.note),end);
      })));
  }
  function soundControls() {
    if(!audio) return null;
    const music=h('button',{onclick:()=>{
      const on=!audio.settings.arcadeMusic || audio.settings.muted || !audio.settings.volume;
      audio.set({arcadeMusic:on,...(on?{muted:false,volume:audio.settings.volume||.6}:{})});
      refresh();
    }});
    const mute=h('button',{onclick:()=>{
      if(audio.settings.muted || !audio.settings.volume) audio.set({muted:false,volume:audio.settings.volume||.6});
      else audio.set({muted:true});
      refresh();
    }});
    function refresh(){
      const silent=audio.settings.muted || !audio.settings.volume;
      music.textContent=audio.settings.arcadeMusic && !silent?'♫ Musik an':'♫ Musik aus';
      mute.textContent=silent?'Ton an':'Stumm';
    }
    refresh();
    return [music,mute];
  }
  /** Ab hier steht die Erklärung. Ältere Server nennen nur den Start */
  const explainFrom = g => g.from ?? g.start-ArcadeRules.intro-ArcadeRules.countdown;
  /** Knopf unter der Erklärung: startet den Countdown */
  const addStart = (guide,g) => { if(g.wait) guide.querySelector('.arcade-how').append(
    h('button.arcade-go',{type:'button',title:'Countdown starten (→)',onclick:()=>ctl('arcadeGo',{id:g.id})},'Spiel starten',h('kbd',{'aria-hidden':'true'},'→'))); };
  /** Lange Teamlisten und Hochformat: Die Erklärung schrumpft, bis sie samt Knopf ganz ins Bild passt */
  function fitGuide(box,guide) {
    if(typeof ResizeObserver!=='function') return;
    const fit=()=>{
      if(!guide.offsetHeight) return; // während der Ansage noch verborgen
      guide.style.zoom='';
      const cs=getComputedStyle(box), room=box.clientHeight-parseFloat(cs.paddingTop)-parseFloat(cs.paddingBottom)-parseFloat(cs.rowGap)-box.querySelector('header').offsetHeight;
      const k=Math.floor(Math.min(1,room/guide.offsetHeight)*100)/100;
      guide.style.zoom=k<1 ? String(k) : '';
    };
    const watch=new ResizeObserver(()=>guide.isConnected ? fit() : watch.disconnect());
    watch.observe(box); watch.observe(guide);
  }
  const clockText = (g,t) => g.wait ? '' : 'Start in '+Math.ceil(-t/1000);
  /** Ansage vorbei: Der Kreis öffnet sich zum Spiel (läuft je Bild, wirkt nur einmal) */
  function announced(sign) {
    if(!sign?.isConnected || sign.matches('.out')) return;
    ArcadeFx.reveal(sign);
    audio?.sfx('arcadeReveal');
  }
  /** Spiele mit Spielleitung und Teamspiele: Erklärung und Countdown wie sonst, danach zeichnen leader.js bzw. team-play.js die Runden */
  function leadGame(box,g,clock,sign) {
    const d=games[g.kind], crew=ArcadeRules.isTeam(g.kind), count=h('div.arcade-count');
    const guide=crew ? h('div.arcade-guide',h('div.arcade-example.ld-movie',MiniDemo.movie(g.kind)),
      h('div.arcade-how',h('small',g.live.rounds+' RUNDEN · TEAM GEGEN TEAM'),h('strong',d.hint),h('span',d.play),TeamPlay.roster(g.rows))) : h('div.arcade-guide',h('div.arcade-example.ld-movie',MiniDemo.movie(g.kind)),
      h('div.arcade-how',h('small',g.live.rounds+' RUNDEN · '+(g.teams?'TEAMRUNDE':'EINZELRUNDE')),h('strong',d.hint),
        h('p','👑 '+d.lead),h('span',d.play),
        h('span',g.kind==='signal' && g.rows.length<=2 ? (g.rows.length===2 ? 'Ihr wechselt euch an der Ampel ab und sammelt gemeinsam Punkte.' : 'Die Automatik schaltet auf Grün.') : g.rows.length<LeaderRules.HUMANS?'Ab drei Personen lost QuizE die Spielleitung aus. Diesmal leitet die Automatik.':
          'Vor jeder Runde wird die Spielleitung ausgelost. Sie wählt eine Vertrauensperson und bekommt dieselben Punkte.')));
    addStart(guide,g);
    box.append(guide); fitGuide(box,guide);
    let phase='';
    function draw() {
      if(!box.isConnected) return;
      const t=serverTime()-g.start;
      if(sign && !sign.matches('.out') && serverTime()<explainFrom(g)) { requestAnimationFrame(draw); return; }
      announced(sign);
      if(t>=0) {
        guide.remove(); count.remove(); box.querySelector('.tm-roster')?.remove(); box.classList.remove('explaining');
        if(g.kind!=='boat') audio?.scene('arcade-'+g.kind,{phase:'open',startsAt:g.start},g.id); // im Drachenboot gibt die Trommel den Takt vor
        live=(crew?TeamPlay:LeaderPlay).host(box,game,audio,clock);
        return;
      }
      const explain=t<-ArcadeRules.countdown, left=String(Math.ceil(-t/1000));
      box.classList.toggle('explaining',explain);
      if(clock.textContent!==clockText(g,t)) clock.textContent=clockText(g,t);
      if(!explain && phase!==left) {
        if(!phase) { guide.remove(); box.append(count); if(crew) box.append(TeamPlay.roster(g.rows)); }
        phase=left; count.replaceChildren(ArcadeFx.digit(left)); audio?.sfx('arcadeReady',Number(left));
      }
      requestAnimationFrame(draw);
    }
    draw();
  }
  function show(g) {
    const same = g && g.id === game?.id && g.done === game.done;
    game = g;
    if (same) {
      shown.start=g.start; shown.wait=g.wait; // Host hat den Countdown gestartet
      if (g.live) live?.update(g.live);
      return;
    }
    live = null; shown = g;
    panel?.remove();
    if (!g) return;
    const d = games[g.kind], clock = h('b'), duration = g.duration;
    const back = h('button'+(g.done && (g.automatic || g.slot)?'.arcade-score':''),{onclick:()=>ctl('arcadeClose',{id:g.id})},
      g.done ? arcadeNext(g) : 'Abbrechen');
    const box = panel = h('section.arcade-host',h('header',h('strong',d.title),clock,bar?null:h('div',soundControls(),back)));
    root.append(box);
    audio?.scene(null,{},g.id+'-pause');
    if (g.done) return finish(box,g);
    const ahead = g.automatic ? explainFrom(g)-serverTime() : 0;
    const sign = ahead>0 ? ArcadeFx.sign(box,g.kind,ahead) : null;
    if(sign) audio?.sfx('arcadeSurprise');
    if (g.live) return leadGame(box,g,clock,sign);
    const guide=instructions(g), count=h('div.arcade-count');
    const hint=h('p',g.teams?'Teamwertung · '+perHead(g):g.local ?
      'Live · Top '+Math.min(8,g.rows.length)+' von '+g.rows.length+' · '+d.hint : d.hint);
    addStart(guide,g);
    box.append(guide,count,hint); fitGuide(box,guide);
    const strip=g.teams && !g.local ? h('div.arcade-strip') : null;
    if(strip) box.append(strip);
    let phase='', lastTeams='';
    const update = g.local ? standings(box,d.goal) : null;
    const canvas = h('canvas'), ctx = canvas.getContext('2d');
    if (!update) box.append(canvas);
    function draw() {
      if (!box.isConnected) return;
      const t = serverTime() - game.start;
      if(sign?.isConnected && !sign.matches('.out')){
        if(serverTime()<explainFrom(g)) {
          requestAnimationFrame(draw);
          return;
        }
        announced(sign);
      }
      if (t < -ArcadeRules.countdown) {
        box.classList.add('explaining');
        const label=clockText(g,t);
        if(clock.textContent!==label) clock.textContent=label;
        requestAnimationFrame(draw);
        return;
      }
      if (guide.isConnected) {
        guide.remove(); box.classList.remove('explaining');
      }
      const next = t<0 ? String(Math.ceil(-t/1000)) : 'Los!';
      if (phase!==next) {
        phase=next;
        if(t<0) audio?.sfx('arcadeReady',Number(next));
        else {
          audio?.scene('arcade-'+g.kind,{phase:'open',startsAt:g.start,deadline:g.start+duration},g.id);
          if(t<500) audio?.sfx('arcadeStart',g.kind);
        }
        count.replaceChildren(ArcadeFx.digit(next,t>=0));
      }
      if(t>=0) count.classList.add('go');
      if(t>600 && count.isConnected) count.remove();
      if(strip){
        const values=ArcadeRules.ranking(game).map(r=>teamName(r.team)+' '+average(r));
        if(lastTeams!==values.join()) {
          lastTeams=values.join();
          strip.replaceChildren(...values.map(v=>h('span',v)));
        }
      }
      const seconds = t < 0 ? 'Start in '+Math.ceil(-t/1000) : Math.max(0,Math.ceil((duration-t)/1000))+' s';
      if (clock.textContent !== seconds) clock.textContent = seconds;
      if (update) {
        update();
        requestAnimationFrame(draw);
        return;
      }
      const scale = Math.min(2,devicePixelRatio);
      const w = Math.round(canvas.clientWidth*scale), height = Math.round(canvas.clientHeight*scale);
      if (canvas.width!==w || canvas.height!==height) {canvas.width=w; canvas.height=height;}
      ctx.clearRect(0,0,w,height);
      const n = game.rows.length;
      let cols=1, size=0;
      for(let j=1;j<=n;j++){
        const s=Math.min(w/j/310,height/Math.ceil(n/j)/190);
        if(s>size){cols=j;size=s;}
      }
      const best = Math.max(...game.rows.map(r=>ArcadeRules.points(game.kind,r)));
      game.rows.forEach((r,i)=>{
        const col=i%cols, line=Math.floor(i/cols);
        const count=Math.min(cols,n-line*cols);
        ctx.save();
        ctx.translate(w/2+((col-count/2)*310+5)*size,height/2+((line-Math.ceil(n/cols)/2)*190+5)*size);
        ctx.scale(size,size);
        arcadeTile(ctx,game,r,Math.min(game.kind==='hop'?t:Math.max(0,t),duration-1),best);
        ctx.restore();
      });
      requestAnimationFrame(draw);
    }
    draw();
  }
  return {choose,frame,show};
}

