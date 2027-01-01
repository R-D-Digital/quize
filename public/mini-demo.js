// Quadratische Spielanleitungen. Alle sichtbaren Vorschauen teilen sich eine Uhr.
const MiniDemo = (() => {
  const active = new Set();
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  const colors = { random: '#b3541e', vote: '#6b3fd6', sprint: '#5651d9', echo: '#ad3e8b', lights: '#c46313', trail: '#087b76',
    math: '#2b62c9', flash: '#8d5a12', hop: '#3a7bd0', dive: '#0c7f9c', orbit: '#763baf', puzzle: '#2c8656',
    signal: '#b23b3b', ochs: '#4f7f1c', shell: '#7d4b20', order: '#a3266b',lava:'#a53721',pizza:'#a54a10',tug:'#3d7d35',boat:'#0f6a94',balloon:'#3566c4' };
  const duration = { random: 4800, vote: 4200, sprint: 4300, echo: 6100, lights: 4300, trail: 6300, math: 4400, flash: 4400, hop: 4600, dive: 3880, orbit: 3880, puzzle: 5000,
    signal: 4600, ochs: 5200, shell: 5000, order: 5200, lava:5100,pizza:4400,tug:4600,boat:4800,balloon:5200 };
  const clamp = x => Math.max(0, Math.min(1, x));
  const trail = [0,1,5,4,8,12,13,9,10,14,15,11,7,6,2,3];
  const switches = [0,5,7];
  const sequence = [0,3,1,2];
  const symbols = { sprint:'🏎️',echo:'🎵',lights:'💡',trail:'⭐',math:'🔢',flash:'⚡',hop:'☁️',dive:'🫧',orbit:'🚀',puzzle:'🧩',
    signal:'🚦',ochs:'🐂',shell:'🎩',order:'📣',lava:'🌋',pizza:'🍕',tug:'💪',boat:'🐲',balloon:'🎈' };
  // Spiele für den Beamer: dieselbe Grafik wie in der Runde (arcade-tile.js), ein gedachter Spieler trifft immer.
  function scene(ctx, key, t) {
    const row = { no:1, name:'', hits:0, key:-1, turn:-1, at:0, ok:false };
    const g = { kind:key, id:'demo', start:0, seed:5, path:key==='dive' ? [.44,.6] : [2,0] };
    // Ausschnitt um die Mitte; Wolken und Spuren brauchen mehr Breite
    const [x,scale,top] = { dive:[58,1.3,0], hop:[43,1.12,33], orbit:[16,.9,38] }[key];
    if (key==='hop') {
      row.hits = Math.max(0,Math.min(5,Math.floor((t-100)/700)));
      if (row.hits) Object.assign(row,{ at:100+row.hits*700, ok:true });
    } else {
      t *= 1.4;
      const { turn, start, length } = ArcadeRules.waveAt(t);
      const at = start+length*(key==='dive' ? g.path[turn] : .4);
      row.hits = turn;
      if (t>=at) Object.assign(row,{ hits:turn+1, turn, at:Math.max(1,at), ok:true, key:key==='dive' ? 0 : g.path[turn] });
    }
    ctx.save();
    ctx.beginPath(); ctx.rect(0,0,240,194); ctx.clip();
    if (key==='orbit') { ctx.fillStyle='#763baf'; ctx.fillRect(0,100,240,94); }
    ctx.save(); ctx.translate(0,top); ctx.scale(scale,scale); ctx.translate(-x,-36);
    ctx.beginPath(); ctx.rect(0,36,300,144); ctx.clip(); // ohne Namenszeile
    arcadeTile(ctx,g,row,t,0);
    ctx.restore();
    if (top) { // Himmel nach oben fortsetzen, weich in die Szene übergehen
      const sky = ctx.createLinearGradient(0,top,0,top+26), color = key==='hop' ? '#4a86e8' : '#231553';
      sky.addColorStop(0,color); sky.addColorStop(1,color+'00');
      ctx.fillStyle=sky; ctx.fillRect(0,0,240,top+26);
    }
    ctx.restore();
  }
  // Spiele mit Spielleitung: oben (👑) löst jemand aus, darunter reagieren die anderen. Gibt die Bildunterschrift zurück
  function led(key, t, { ctx, box, circle, text, tap, preview }) {
    const ease = (a, ms) => { const p = clamp((t-a)/ms); return p*p*(3-2*p); };
    if(key==='lava'){
      const fall=ease(3150,500);
      text('🌋',120,47,80);
      box(0,104,240,92,0,'#e84426');
      for(let i=0;i<10;i++) circle((29*i+t/80)%240,146+24*Math.sin(i+t/350),5,'#ff9944');
      ['🌴','🗿','💎'].forEach((icon,i)=>{
        const x=42+i*78,y=114+3*Math.sin(t/240+i)+(i===1?fall*110:0);
        box(x-32,y,64,28,12,'#853743'); box(x-32,y-4,64,15,7,'#90ef9a');
        text(icon,x,y-24,38);
        if(t>1200) text(fall===1?(i?'+1':'+3'):['1','3','4'][i],x,y+40,21,'#fff');
      });
      if(t>1600 && t<2300) tap(44,100,t-1600);
      if(t>3100) text('💥',120,113,54);
      return t<1200?'Insel wählen':t<3100?'Noch wechseln?':'Gerettet! +3';
    }
    if(key==='pizza'){
      text('👑  3 × 🍍',120,22,25);
      circle(120,116,76,'#e99241'); circle(120,116,67,'#ffdc76');
      ['🍅','🍍','🥦','🍓','🍍','🍄','🌶️','🍅','🍍'].forEach((icon,i)=>{
        const x=120+(i===8?0:50*Math.sin(i*Math.PI/4)),y=116-(i===8?0:50*Math.cos(i*Math.PI/4));
        const step=[1,8,4].indexOf(i), age=t-750-step*840;
        if(step>=0 && age>0) circle(x,y,18,'#65fbbc');
        text(icon,x,y,27);
        if(step>=0 && age>0 && age<550) tap(x,y,age);
      });
      return t<2450?'Finde 3 × Ananas':'Perfekt! +1';
    }
    if (key==='signal') {
      const yellow = t>=700 && t<1400, green = t>=2300;
      text('👑',34,34,28);
      box(62,12,62,44,12,'#ffe56b'); text('Grün!',93,35,18,'#3a2500');
      if (t>=2150) tap(104,42,t-2150);
      box(146,12,82,44,20,'#0c1226');
      ['#ff4757','#ffd23f','#4dffa6'].forEach((c,i) => circle(167+i*20,34,8,(i===0 && !green && !yellow) || (i===1 && yellow) || (i===2 && green) ? c : '#343d5c'));
      [['🐱','#79f4d0',2520,900],['🦊','#ffc265',2640,1000],['🐼','#aeafff',900,0]].forEach(([e,c,at,ms],i) => {
        const y = 76+i*39, out = !ms && t>=at;
        box(0,y,240,35,0,'#252c43'); box(0,y,240,2,0,'#ffffff33');
        const x = 34 + (ms ? 230*ease(at,ms) : out ? 16*ease(at,200) : 0);
        box(x-22,y+9,44,18,9,c); circle(x-12,y+28,5,'#0c1226'); circle(x+12,y+28,5,'#0c1226'); text(e,x,y+13,18);
        if (out) text('Fehlstart!',142,y+18,17,'#ff9aa6');
      });
      return yellow ? 'Angetäuscht!' : green ? 'Jetzt Gas!' : 'Wann wird es grün?';
    }
    if (key==='ochs') {
      const look = t>=2600 && t<3700, turn = t>=1500 && t<2600; // halb gedreht: Die Katze bleibt stehen, der Fuchs läuft weiter
      box(0,150,240,44,0,'#3f6a14'); box(176,64,64,130,14,'#68992a');
      text('👑',208,40,24); text('🐂',208,84,38);
      if (look) text('👀',208,112,28); else if (turn) text('👁️',208+Math.sin(t/28)*2,112,20+8*clamp((t-1500)/1100));
      const a = 24 + 78*clamp(t/1600) + 54*clamp((t-3900)/1000);
      const b = 24 + 124*clamp(t/2600) - 80*ease(2750,500) + 30*clamp((t-3900)/900);
      [['🐱',a,104],['🦊',b,150]].forEach(([e,x,y],i) => {
        const caught = i && t>=2650 && t<3700, still = look || turn && !i;
        if (caught) circle(x,y,20,'#ff4757');
        text(e,x,y-(still ? 0 : Math.abs(Math.sin(t/90))*5),32);
        if (caught) text('Zurück!',x+58,y,17,'#ffd0d5');
      });
      return look ? 'Stillhalten!' : turn ? 'Riskant!' : 'Lauf!';
    }
    if (key==='shell') {
      // zwei Perlen zeigen, dreimal schnell tauschen, richtig tippen
      const spot = [{x:0,y:0},{x:1,y:0},{x:2,y:0}], at = [0,1,2];
      for (const {at:m,a,b} of preview.moves) {
        if (t<m) break;
        const p = ease(m,450), i = at.indexOf(a), j = at.indexOf(b), arc = Math.sin(Math.PI*p)*20;
        spot[i] = { x:a+(b-a)*p, y:arc }; spot[j] = { x:b-(b-a)*p, y:-arc };
        if (p>=1) { at[i] = b; at[j] = a; }
      }
      const open = t>=3700;
      [0,1,2].sort((i,j) => spot[i].y-spot[j].y).forEach(i => {
        const x = 48+spot[i].x*72, y = spot[i].y, up = 40*(1-ease(850,300)) + 40*ease(3700,300);
        if (i!==preview.start && up>2) circle(x,y+144,11,'#fff4dd');
        ctx.fillStyle = open && i!==preview.start ? '#ffe56b' : '#ff5a6e';
        ctx.beginPath(); ctx.moveTo(x-17,y+84-up); ctx.lineTo(x+17,y+84-up); ctx.lineTo(x+30,y+154-up); ctx.lineTo(x-30,y+154-up); ctx.fill();
      });
      const hitX = 48+preview.hit*72;
      if (t>=3200 && t<3700) tap(hitX,128,t-3200);
      if (open) text('+5',hitX,178,26,'#7bffac');
      return t<1150 ? 'Zwei Perlen merken' : t<2900 ? 'Nicht blinzeln!' : open ? 'Perle gefunden!' : 'Wo liegt eine Perle?';
    }
    const second = t>=2600, s = t%2600;
    text('👑',30,32,24);
    if (second) text('(ohne)',130,32,19,'#ffffffa0'); else { box(58,14,150,36,12,'#ffe56b'); text('Kommando!',133,32,21,'#3a2500'); }
    text(second ? '←' : '→',120,86,64);
    ['←','↑','→','↓'].forEach((a,i) => { const hit = !second && i===2 && s>=1000; box(14+i*54,128,48,48,12,hit ? '#7bffac' : '#ffffff26'); text(a,38+i*54,152,26,hit ? '#111831' : '#fff'); });
    if (!second && s>=900) tap(152,160,s-900);
    if (second && s>=900) text('✋',120,152,44);
    return second ? 'Finger weg!' : 'Sofort tippen!';
  }
  // Teamspiele: zwei Teams in Rot und Blau, unten die Tipps der Handys. Gibt die Bildunterschrift zurück
  function crews(key, t, { ctx, box, circle, text, tap }) {
    const RED = '#f0545b', BLUE = '#4b8bff', wave = (ms, off = 0) => Math.sin(t/ms+off);
    const rope = (x1,y1,x2,y2,width,color) => { ctx.beginPath(); ctx.moveTo(x1,y1); ctx.lineTo(x2,y2); ctx.lineWidth=width; ctx.lineCap='round'; ctx.strokeStyle=color; ctx.stroke(); };
    if (key==='tug') {
      const won = t>=3500, pull = won ? -46 : -4-30*clamp((t-900)/2600)+7*wave(210);
      box(0,0,240,194,0,'#6ab35c'); box(0,116,240,78,0,'#4f9a4b');
      rope(74,72,74,134,5,RED); rope(166,72,166,134,5,BLUE);
      rope(22+pull,96,218+pull,96,6,'#e8c48a');
      circle(120+pull,96,9,'#7a4a00'); circle(120+pull,96,6,'#ffe56b');
      [['🐱',-1,0],['🦊',-1,1],['🐼',1,0],['🐸',1,1]].forEach(([e,side,i]) => {
        const x = 120+pull+side*(40+i*34), lean = side*(side<0 ? .34 : .16)+.05*wave(80,i*2);
        ctx.save(); ctx.translate(x,124); ctx.rotate(lean);
        rope(-5,-14,-9-side*4,0,5,'#111831'); rope(5,-14,9-side*4,0,5,'#111831');
        box(-9,-36,18,24,7,side<0 ? RED : BLUE); text(e,0,-48,26);
        ctx.restore();
      });
      [0,1].forEach(i => { box(52+i*84,146,52,38,12,i ? BLUE : RED); if (!won) tap(78+i*84+6*(Math.floor(t/240)%2),165,(t+i*90)%(i ? 330 : 240)); });
      if (won) text('🏆',52,30,34);
      return won ? 'Team Rot gewinnt!' : 'So schnell ihr könnt!';
    }
    if (key==='boat') {
      const beat = 800, since = t%beat, hit = Math.exp(-since/170), done = Math.floor(t/beat)+1-Math.exp(-since/120);
      [['🐱','🦊','🐰',RED,1],['🐼','🐸','🐧',BLUE,.72]].forEach(([a,b,c,color,speed],i) => {
        const y = i*66, x = 4+done*15*speed, swing = i ? Math.exp(-((since+beat-190)%beat)/170) : hit;
        box(0,y,240,66,0,i ? '#157fae' : '#1d90bd');
        for (let j=0;j<6;j++) rope((j*47+i*20-t/30+400)%260-10,y+14+j*9,(j*47+i*20-t/30+400)%260,y+14+j*9,2,'#ffffff40');
        [a,b,c].forEach((e,j) => text(e,x+22+j*25,y+25-swing*3,23));
        ctx.beginPath(); ctx.moveTo(x,y+33); ctx.lineTo(x+104,y+33); ctx.lineTo(x+96,y+51); ctx.lineTo(x+12,y+51); ctx.closePath(); ctx.fillStyle=color; ctx.fill();
        ctx.save(); ctx.translate(x+112,y+26); ctx.scale(-1,1); text('🐲',0,0,28); ctx.restore();
        [0,1,2].forEach(j => { const a2=-.7+1.3*swing; rope(x+24+j*25,y+32,x+24+j*25-Math.sin(a2)*27,y+32+Math.cos(a2)*27,3,'#ffd9a0'); });
        box(228,y,6,66,0,'#fff'); box(234,y,6,66,0,'#111831');
      });
      box(0,132,240,62,0,'#101532');
      for (let j=0;j<3;j++) [-1,1].forEach(s => circle(120+s*(j*beat+beat-since)/beat*38,163,5,'#ffe56b'));
      circle(120,163,21+4*hit,hit>.3 ? '#ffe56b' : '#3a4270'); text('🥁',120,164,26);
      if (since<470) [62,178].forEach(x => tap(x,163,since));
      return since<330 ? 'Alle im Takt!' : 'Hört auf die Trommel';
    }
    const path = x => 84-34*Math.sin(x/46), run = t*.05, y = path(run+64)+5*wave(300), up = Math.cos((run+64)/46)>0;
    box(0,0,240,194,0,'#5aa6ee'); box(0,120,240,74,0,'#9bd3ff');
    for (let j=0;j<5;j++) circle((j*70-t/45+700)%330-40,196,34,j%2 ? '#4f9d54' : '#62b163');
    for (let j=0;j<9;j++) {
      const at = j*46+20, x = at-run;
      if (x<64 || x>250) continue;
      if (j%3===2) { const cy = path(at)>84 ? 34 : 134; circle(x-9,cy,10,'#46506e'); circle(x+10,cy,11,'#46506e'); circle(x,cy-4,13,'#46506e'); text('⚡',x,cy+12,17); }
      text('★',x,path(at),27,'#ffe56b');
    }
    if (up) { ctx.beginPath(); ctx.ellipse(64,y+26,6,12+2*wave(40),0,0,7); ctx.fillStyle='#ff8a2b'; ctx.fill(); }
    rope(52,y+14,56,y+38,2,'#5b3a1c'); rope(76,y+14,72,y+38,2,'#5b3a1c');
    circle(64,y-6,27,RED); ctx.beginPath(); ctx.ellipse(64,y-6,8,27,0,0,7); ctx.fillStyle='#ffffff66'; ctx.fill();
    text('🐱',57,y+37,17); text('🦊',72,y+37,17); box(50,y+42,28,12,4,'#9a6430');
    box(150,150,74,36,12,up ? '#4de08b' : '#79f4d0'); text(up ? 'Halten' : '…',187,168,16,'#121733');
    return up ? 'Gemeinsam heizen' : 'Loslassen = sinken';
  }
  // Drehwerk: zwei Teile füllen das Feld, das zweite wird vorher zweimal gedreht. [Zellen, Mitte, Farbe]
  const pieces = [[[[0,0],[1,0],[2,0],[0,1]],[1.5,1],'#ffb749'],[[[3,0],[1,1],[2,1],[3,1]],[2.5,1],'#ff759b']];
  function draw(canvas, elapsed) {
    const key = canvas.dataset.demo;
    const t = elapsed % duration[key];
    const ctx = canvas.getContext('2d');
    const scale=canvas.width/240;
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    const box = (x,y,w,h,r,fill) => {
      ctx.fillStyle = fill;
      ctx.beginPath(); ctx.roundRect(x,y,w,h,r); ctx.fill();
    };
    const circle = (x,y,r,fill) => {
      ctx.fillStyle = fill;
      ctx.beginPath(); ctx.arc(x,y,r,0,Math.PI*2); ctx.fill();
    };
    const text = (value,x,y,size,fill = '#fff') => {
      ctx.fillStyle = fill; ctx.font = '800 '+size+'px system-ui, sans-serif';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(value,x,y);
    };
    function tap(x,y,age) {
      const progress = clamp(age / 470);
      ctx.save();
      ctx.globalAlpha = 1 - progress;
      circle(x,y,12 + 19*progress,'#ffffff82');
      circle(x,y,10,'#182446'); circle(x,y,7,'white');
      ctx.restore();
    }
    const bg = ctx.createLinearGradient(0,0,210,265);
    bg.addColorStop(0,'#101831'); bg.addColorStop(1,colors[key]);
    ctx.fillStyle = bg; ctx.fillRect(0,0,240,240);
    let caption;
    if (key === 'sprint') {
      const green = t>=1850, drive = clamp((t-2220)/650);
      if (green) { ctx.fillStyle = '#007958'; ctx.fillRect(0,0,240,240); }
      box(56,22,128,46,23,'#0c1226');
      for (let j=0;j<3;j++) circle(82+j*38,45,15,green ? '#4dffa6' : t>=300+j*350 ? '#ff4757' : '#343d5c');
      box(0,132,240,62,0,'#252c43'); box(0,132,240,3,0,'#ffffff99');
      for (let j=0;j<5;j++) box(8+j*50,178,26,4,2,'#ffffff99');
      ctx.save();
      ctx.translate(20+300*drive*drive,112);
      if (drive) for (let j=0;j<3;j++) box(-70+j*9,12+j*11,52,4,2,'#ffffffaa');
      box(2,4,22,6,2,'#ffd45c'); box(9,8,7,18,0,'#ffd45c');
      ctx.fillStyle = '#ff4f5e';
      ctx.beginPath(); ctx.moveTo(6,24); ctx.lineTo(48,14); ctx.lineTo(58,5); ctx.lineTo(72,5);
      ctx.lineTo(84,15); ctx.lineTo(122,30); ctx.lineTo(122,36); ctx.lineTo(6,36); ctx.fill();
      circle(65,7,7,'white'); box(66,4,7,5,1,'#17213f');
      box(42,22,46,4,2,'white');
      for (const wheel of [28,100]) { circle(wheel,36,11,'#dfe6f7'); circle(wheel,36,8,'#11182c'); }
      ctx.restore();
      caption = !green ? 'Warten …' : t<2220 ? 'GAS!' : '370 ms';
      if (t>=2220 && t<2900) tap(170,100,t-2220);
      if (t>=2870) text('✓',120,101,52);
    } else if (key === 'random') {
      // Los: Die Spiele laufen durch, werden langsamer und eines bleibt stehen
      const names = keys(), p = clamp(t/2300), run = 14*(1-(1-p)**3), step = Math.floor(run);
      const base = Math.floor(elapsed/duration.random)*15, at = i => symbols[names[(base+i)%names.length]];
      const shift = p<1 ? (run-step)*96 : 0;
      box(0,0,240,240,0,'#2b1a4d'); box(24,62,192,116,24,'#fff');
      ctx.save(); ctx.beginPath(); ctx.roundRect(24,62,192,116,24); ctx.clip();
      text(at(step),120,122-shift,76); text(at(step+1),120,218-shift,76);
      ctx.restore();
      if (p===1) { ctx.strokeStyle='#ffc93c'; ctx.lineWidth=8; ctx.beginPath(); ctx.roundRect(24,62,192,116,24); ctx.stroke(); }
      text('?',58,32,34,'#ffc93c'); text('?',120,28,42,'#ffc93c'); text('?',182,32,34,'#ffc93c');
      caption = p===1 ? 'Ausgelost ✓' : 'Spiel wird ausgelost';
    } else if (key === 'vote') {
      // Vier Karten sammeln Stimmen, eine gewinnt
      const done = t>=2900, shown = [[500,2],[800,1],[1150,2],[1500,0],[1800,2],[2100,3],[2400,1]].filter(v => t>=v[0]);
      const cycle=Math.floor(elapsed/duration.vote);
      if(canvas.cycle!==cycle){
        canvas.cycle=cycle;
        canvas.sample=MiniGames.ballotOptions(keys());
      }
      canvas.sample.forEach((game,i) => {
        const x = 30+i%2*94, y = 14+Math.floor(i/2)*90, win = done && i===2;
        ctx.globalAlpha = done && !win ? .35 : 1;
        if (win) box(x-5,y-5,96,92,19,'#ffe56b');
        box(x,y,86,82,15,colors[game]);
        text(symbols[game],x+43,y+32,32);
        shown.filter(v => v[1]===i).forEach((v,j) => circle(x+25+j*18,y+65,6.5*clamp((t-v[0])/160),'#fff'));
        ctx.globalAlpha = 1;
      });
      caption = done ? 'Mehrheit gewinnt ✓' : 'Alle stimmen ab';
    } else if (key === 'math') {
      const second = t>=2200, s = t%2200, done = s>=1100;
      const [task,sum,choices,hit] = second ? ['8 × 4',32,[28,32,36],1] : ['6 × 7',42,[36,48,42],2];
      text(task+' = '+(done ? sum : '?'),120,72,40);
      choices.forEach((n,i) => {
        box(12+i*74,122,68,58,13,done && i===hit ? '#7bffac' : ['#79f4d0','#ffc265','#aeafff'][i]);
        text(n,46+i*74,152,30,'#111831');
      });
      if (done) { tap(52+hit*74,160,s-1100); text('+1',204,28-12*clamp((s-1100)/700),24,'#ffe56b'); }
      caption = done ? 'Richtig ✓' : 'Ergebnis antippen';
    } else if (key === 'flash') {
      const second = t>=2200, s = t%2200, done = s>=1100, win = second ? 1 : 0;
      const cards = second ? [['9 + 2',11],['20 − 6',14]] : [['8 + 5',13],['16 − 7',9]];
      cards.forEach(([task,value],i) => {
        const x = 10+i*114, y = done && i===win ? 44 : 52;
        box(x,y+6,106,118,15,'#111831');
        box(x,y,106,118,15,done ? i===win ? '#83ffbd' : '#ffb3c1' : i ? '#ffc265' : '#79f4d0');
        text(task,x+53,y+46,28,'#111831');
        text(done ? '= '+value : i ? '→' : '←',x+53,y+86,26,'#111831');
      });
      if (done) tap(70+win*114,140,s-1100);
      caption = done ? 'Richtig ✓' : 'Was ergibt mehr?';
    } else if (key === 'puzzle') {
      const size = 44, full = t>=3900;
      const cell = (x,y,color) => { box(x+2,y+2,size-4,size-4,8,color); if (color[0]==='#' && color!=='#2b3859') box(x+8,y+7,size-20,4,2,'#ffffff66'); };
      for (let i=0;i<8;i++) cell(32+i%4*size,24+Math.floor(i/4)*size,'#2b3859');
      pieces.forEach(([cells,mid,color],i) => {
        const go = clamp((t-(i ? 3200 : 700))/550), ease = go*go*(3-2*go);
        if (i && t<1300) return;
        // liegt erst verkehrt herum und wird mit zwei Tipps passend gedreht
        const turn = i ? 2-clamp((t-1800)/220)-clamp((t-2500)/220) : 0;
        const zoom = .62+.38*ease;
        ctx.save();
        ctx.translate(120+(32+mid[0]*size-120)*ease,156+(24+mid[1]*size-156)*ease);
        ctx.rotate(-turn*Math.PI/2); ctx.scale(zoom,zoom);
        for (const [x,y] of cells) cell((x-mid[0])*size,(y-mid[1])*size,full ? '#50e5cc' : color);
        ctx.restore();
      });
      if (t>=1750 && t<2230) tap(128,164,t-1750);
      if (t>=2450 && t<2930) tap(128,164,t-2450);
      caption = full ? 'Feld voll ✓' : t>=1300 && t<3100 ? 'Drehen' : 'Einsetzen';
    } else if (ArcadeRules.isLeader(key)) {
      const cycle = Math.floor(elapsed/duration[key]);
      if (key==='shell' && canvas.cycle!==cycle) {
        canvas.cycle=cycle;
        canvas.preview=ArcadeRules.live(key).shellPreview(canvas.preview);
      }
      caption = led(key,t,{ctx,box,circle,text,tap,preview:canvas.preview});
    } else if (ArcadeRules.isTeam(key)) {
      caption = crews(key,t,{ctx,box,circle,text,tap});
    } else if (['hop','dive','orbit'].includes(key)) {
      scene(ctx,key,t);
      caption = { hop:'Zur goldenen Wolke', dive:'Perle im Ring fangen', orbit:'Sterne auffangen' }[key];
    } else {
      const n = key==='trail' ? 4 : key==='lights' ? 3 : 2;
      const step = 184/n;
      const x = i => 120 + (i%n-(n-1)/2)*step;
      const y = i => 106 + (Math.floor(i/n)-(n-1)/2)*step;
      const pos = (t-430)/315;
      const beat = t<3100 ? (t-300)/620 : (t-3100)/620;
      const lightStep = Math.min(3, Math.max(0, Math.floor((t-860)/900)+1));
      const mask = switches.slice(lightStep).reduce(MiniGames.toggle,0);
      for (let i=0;i<n*n;i++) {
        const half=step/2-3;
        const tile = color => box(x(i)-half,y(i)-half,half*2,half*2,10,color);
        if (key==='echo') {
          const lit = sequence[Math.floor(beat)]===i && beat%1<.68;
          tile(lit ? 'white' : ['#7043de','#087b73','#bd375e','#995100'][i]);
          text(['●','▲','◆','■'][i],x(i),y(i),33,lit?'#232046':'white');
        } else if (key==='lights') {
          const on = mask & (1<<i);
          tile(on?'#ffdf72':'#293551');
          text(on?'☀':'○',x(i),y(i),30,on?'#643605':'#a0b2d8');
        } else tile(pos>=trail.indexOf(i)?'#0d837d':'#2b3859');
      }
      if (key==='trail') {
        const progress = Math.max(0,Math.min(15,pos));
        const index = Math.floor(progress), a=trail[index], b=trail[Math.min(15,index+1)];
        const px=x(a)+(x(b)-x(a))*(progress-index), py=y(a)+(y(b)-y(a))*(progress-index);
        ctx.beginPath(); ctx.moveTo(x(0),y(0));
        for (const i of trail.slice(0,index+1)) ctx.lineTo(x(i),y(i));
        ctx.lineTo(px,py); ctx.lineWidth=7; ctx.lineJoin='round'; ctx.strokeStyle='#7bf4cc'; ctx.stroke();
        [0,3,7,11,15].forEach((k,j)=>{
          const i=trail[k];
          circle(x(i),y(i),15,'#112442'); text(j+1,x(i),y(i),19);
        });
        if (pos>=0 && pos<15) { circle(px,py,10,'#101b38'); circle(px,py,7,'white'); }
        caption=pos>=15?'Alle 16 Felder ✓':'Zahlen verbinden';
      } else if (key==='lights') {
        const i=switches[lightStep-1];
        if (lightStep) tap(x(i),y(i),t-860-(lightStep-1)*900);
        caption=mask?'Lichter löschen':'Alles aus ✓';
      } else {
        const i=sequence[Math.floor(beat)];
        if (t>=3100 && i!=null) tap(x(i)+10,y(i)+13,(beat%1)*620);
        caption=t<3100?'Merken':beat<4?'Nachspielen':'Geschafft ✓';
      }
    }
    text(caption,120,218,18);
  }
  // Name, Regel und Dauer aller Minispiele an einer Stelle (minigames.js und arcade-rules.js)
  function info(key) {
    if (Object.hasOwn(open,key)) return open[key];
    const own = MiniGames.games[key];
    if (own) return own;
    const d = ArcadeRules.games[key];
    return { name:d.title, icon:'gamepad', rule:d.hint, time:(d.duration || ArcadeRules.duration)/1000, ...(d.leader || d.team ? {about:true} : {}), team:d.team ? 'Zwei, drei oder vier Teams gegeneinander. Es zählt der Durchschnitt im Team.' : 'Für das Team zählt der Durchschnitt aller Mitglieder.' };
  }
  // Im Editor einsetzbar, ohne ein Spiel festzulegen
  const open = {
    random: { name:'Zufälliges Minispiel', icon:'dices', rule:'QuizE lost das Spiel beim Start der Sitzung aus.', length:'ausgelost' },
    vote: { name:'Abstimmung', icon:'gamepad', rule:'Alle stimmen 10 Sekunden lang über vier zufällige Spiele ab.', length:'4 zufällige Spiele' }
  };
  /** Reihenfolge der Auswahl: erst die Spiele, die auch auf dem Beamer laufen. together = Klasse spielt gemeinsam */
  function keys(together = false) {
    const own = Object.keys(MiniGames.games);
    return together ? own : [...Object.keys(ArcadeRules.games).filter(k => k!=='puzzle' && k!=='signal'), 'puzzle', ...own];
  }
  /** Spieldauer als Text; Spiele mit Spielleitung und Teamspiele dauern je nach Runden und Tempo verschieden lang */
  const length = key => { const d = info(key); return d.length || (d.about ? 'ca. ' : '')+d.time+' s'; };
  let frame = 0;
  function tick(now) {
    frame = 0;
    for (const c of active) {
      if (!c.isConnected) { active.delete(c); observer.unobserve(c); continue; }
      if (now-c.lastPaint >= 40) { draw(c,now-c.epoch); c.lastPaint=now; }
    }
    if (active.size && !motion.matches) frame=requestAnimationFrame(tick);
  }
  const observer = new IntersectionObserver(entries => {
    for (const {target, isIntersecting} of entries) {
      if (!isIntersecting || !target.isConnected || target.paused) {
        active.delete(target);
        if (!target.isConnected) observer.unobserve(target);
      } else {
        target.epoch = performance.now(); target.lastPaint = 0;
        active.add(target);
      }
    }
    if (!frame && active.size && !motion.matches) frame=requestAnimationFrame(tick);
  });
  motion.addEventListener('change', () => {
    if (!motion.matches && !frame && active.size) frame=requestAnimationFrame(tick);
  });
  function movie(key, card) {
    const size = card ? 240 : 480;
    const canvas = h('canvas.mg-movie', { width:size, height:size, 'data-demo':key, 'aria-hidden':'true' });
    const still = { random:2600, sprint:1300, echo:450, lights:330, trail:3100, vote:1900, math:400, flash:400, hop:1300, dive:700, orbit:700, puzzle:1500, signal:900, ochs:2900, shell:2300, order:1200,lava:1900,pizza:1900,tug:2300,boat:1640,balloon:1500 }[key];
    draw(canvas,still);
    if (!card) observer.observe(canvas);
    else {
      // In der Folienliste bleibt nur die gerade betrachtete Karte in Bewegung.
      const start = () => { canvas.paused=false; observer.observe(canvas); };
      const stop = () => {
        if(card.matches(':hover,:focus')) return;
        canvas.paused=true;
        observer.unobserve(canvas);
        active.delete(canvas);
        draw(canvas,still);
      };
      card.addEventListener('mouseenter',start);
      card.addEventListener('mouseleave',stop);
      card.addEventListener('focus',start);
      card.addEventListener('blur',stop);
    }
    return canvas;
  }
  function buttons(choose, shortcuts = false, list = keys()) {
    return h('div.mg-picks'+(list.length>4 ? '.many' : ''), list.map((key,i) => [key,info(key),i]).map(([key,g,i]) =>
      h('button.mg-pick',{type:'button', title:g.rule, style:{'--game':colors[key]}, onclick:()=>choose(key)},
        movie(key), h('b',g.name), h('small',g.about ? h('span',{role:'img','aria-label':'Mit Spielleitung'},'👑 ') : null,length(key)), shortcuts && i<10 ? h('kbd',String((i+1)%10)) : null)));
  }
  // Eine gemeinsame Zeitachse hält auch später beigetretene Geräte im gleichen Lostakt.
  function ballot(poll, vote, now = serverTime) {
    const title = h('strong', { 'aria-live':'polite' });
    const time = h('b'), bar = h('i'), hint = h('div.mg-hint');
    let busy = false, previous = '';
    async function select(key) {
      if (busy || poll.result || now() >= poll.deadline || poll.mine === key) return;
      busy = true;
      try { await vote(key); }
      catch (err) { toast(err.message); }
      finally { busy = false; }
    }
    const cards = poll.options.map((key,i) => {
      const badge = h('span.mg-tally');
      const card = h((vote ? 'button' : 'div')+'.mg-pick', {
        style:{'--game':colors[key], '--i':i},
        ...(vote ? {type:'button', onclick:()=>select(key)} : {})
      }, movie(key), h('b',info(key).name), badge);
      return {key,card,badge};
    });
    const el = h('div.mg-vote'+(vote ? '.personal' : '.public'),
      h('div.mg-head', title, time), h('div.mg-clock',bar),
      h('div.mg-picks',cards.map(c=>c.card)), hint);
    function paint() {
      const t = now(), left = Math.max(0,poll.deadline-t), r = poll.result;
      const done = r && t >= r.revealAt, draw = r && r.leaders.length > 1;
      let focus = done ? r.winner : '';
      if (draw && !done && !motion.matches) {
        const n = r.leaders.length, progress = clamp(1-(r.revealAt-t)/3300);
        const steps = Math.ceil(12/n)*n + r.leaders.indexOf(r.winner);
        focus = r.leaders[Math.floor(steps*(1-(1-progress)**2)) % n];
      }
      bar.style.transform = 'scaleX('+clamp(left/10000)+')';
      const seconds = Math.ceil(left/1000);
      const keyframe = [seconds,poll.mine,poll.total,!!r,focus,done].join('/');
      if (keyframe === previous) return;
      previous = keyframe;
      el.classList.toggle('urgent', !r && seconds <= 3);
      el.classList.toggle('resolved', !!r);
      el.classList.toggle('won', !!done);
      title.textContent = done ? '✦ '+info(r.winner).name+' ✦'
        : draw ? (r.total ? 'Gleichstand!' : 'Keine Stimmen')
        : r || !left ? 'Auszählung …' : vote ? 'Wähle dein Spiel' : 'Was spielen wir?';
      time.textContent = r ? '' : seconds+' s';
      hint.textContent = done ? (draw ? 'Das Los hat entschieden' : 'Die meisten Stimmen')
        : draw ? 'Das Los entscheidet …' : r || !left ? 'Die Wahl ist beendet'
        : vote ? (poll.mine ? 'Stimme zählt · Änderung noch möglich' : 'Tippe auf deinen Favoriten')
        : (poll.total || 0)+(poll.total === 1 ? ' Stimme' : ' Stimmen')+' · Jetzt auf dem Gerät wählen';
      for (const {key,card,badge} of cards) {
        const mine = !r && poll.mine === key;
        if (vote) {
          card.disabled = !left || !!r;
          card.setAttribute('aria-pressed',String(mine));
        }
        badge.textContent = r ? String(r.counts[key]) : mine ? '✓' : '';
        card.classList.toggle('marked',mine || focus === key);
        card.classList.toggle('out',!!r && !(done ? focus===key : r.leaders.includes(key)));
      }
    }
    function tick() {
      if (!el.isConnected) return;
      paint();
      if (!poll.result || now() < poll.result.revealAt) requestAnimationFrame(tick);
    }
    paint();
    requestAnimationFrame(tick);
    return {el, update(next) { poll=next; paint(); }};
  }
  return { movie, buttons, ballot, colors, info, length, keys };
})();
