'use strict';
// Ältere Geräte (z. B. iPad vor iOS 16) kennen roundRect nicht – ohne Ersatz bliebe das Spielfeld dort leer
if (typeof CanvasRenderingContext2D!=='undefined' && !CanvasRenderingContext2D.prototype.roundRect) {
  CanvasRenderingContext2D.prototype.roundRect=function(x,y,w,h,r=0) {
    r=Math.max(0,Math.min(r,w/2,h/2));
    this.moveTo(x+r,y);
    this.arcTo(x+w,y,x+w,y+h,r); this.arcTo(x+w,y+h,x,y+h,r);
    this.arcTo(x,y+h,x,y,r); this.arcTo(x,y,x+w,y,r);
    this.closePath();
  };
}
// Emoji-Figur der Person als fertiges Bild mit weißem Rand
const arcadeAvatar=(()=>{
  const cache=new Map(), size=160;
  const layer=()=>{ const el=document.createElement('canvas'); el.width=el.height=size; return [el,el.getContext('2d')]; };
  return e=>{
    if(cache.has(e)) return cache.get(e);
    const [pic,p]=layer(), [white,w]=layer(), [out,o]=layer(), ch=EMOJI_AVATARS[e];
    p.font='112px '+EMOJI_FONT;
    const m=p.measureText(ch); // nach der sichtbaren Tinte mittig setzen, jede Emoji-Schrift sitzt etwas anders
    p.fillText(ch,(size-m.actualBoundingBoxRight+m.actualBoundingBoxLeft)/2,(size+m.actualBoundingBoxAscent-m.actualBoundingBoxDescent)/2);
    w.drawImage(pic,0,0); w.globalCompositeOperation='source-in'; w.fillStyle='#fff'; w.fillRect(0,0,size,size);
    for(let i=0;i<12;i++) o.drawImage(white,4.5*Math.cos(i*Math.PI/6),4.5*Math.sin(i*Math.PI/6));
    o.drawImage(pic,0,0);
    cache.set(e,out);
    return out;
  };
})();
/** Tippen aufs Spielfeld zählt wie die passende Taste: links/rechts, Spur oder irgendwo. −1 = keine. Rechenspiele haben nur ihre Tasten */
function arcadeTouch(canvas,e,kind) {
  const box=canvas.getBoundingClientRect(), scale=Math.min(box.width/300,box.height/180);
  const x=(e.clientX-box.left-box.width/2)/scale+150, y=(e.clientY-box.top-box.height/2)/scale+90;
  if(x<0 || x>300 || y<0 || y>180) return -1;
  return kind==='hop' ? Number(x>=150) : kind==='orbit' ? (x<105?0:x<195?1:2) : kind==='dive' ? 0 : -1;
}
// Logische Größe 300 × 180, sowohl im Beamer-Raster als auch auf dem Handy.
// g.pad: Die echten Tasten stehen daneben. Dann malt das Feld keine Tasten, Nummern und Pfeile, die man für drückbar hält.
function arcadeTile(c,g,r,t,best) {
  const hop = g.kind==='hop', dive = g.kind==='dive';
  const {turn,phase,start,length} = ArcadeRules.waveAt(t);
  const age = r.at ? Math.max(0,t+g.start-r.at) : Infinity;
  const hue = (r.no*137)%360, color = 'hsl('+hue+',95%,68%)';
  const gold='#ffe56b', ink='#111831', white='#fff', bar='#33448c'; // bar: Kopfzeile, heller als der Hintergrund der Seite
  const playerName = r.team==null ? r.name : TEAMS[r.team].icon+' '+r.name;
  if (ArcadeRules.isMath(g.kind)) {
    const turn = ArcadeRules.mathTurn(r,g.start+t);
    const feedback = turn===r.turn;
    const card = g.path ? g.path[turn] : feedback ? r.previous : r.current;
    const tint = feedback ? r.ok ? '#116754' : '#812e52' : '#243a70';
    rect(0,0,300,180,16,tint); c.clip();
    for(let i=0;i<300;i+=20) rect(i,34,1,146,0,'#ffffff0d');
    for(let i=34;i<180;i+=20) rect(0,i,300,1,0,'#ffffff0d');
    rect(0,0,300,34,0,bar); rect(0,33,300,1.5,0,'#ffffff59');
    label('#'+r.no,26,24,19,color,46);
    label(playerName,139,24,21,white,172);
    const points = ArcadeRules.points(g.kind,r);
    label('★ '+points,265,24,20,gold,64);
    if(t<0) {
      if(!g.pad) label('Start in '+Math.ceil(-t/1000),150,120,40,gold); // auf Geräten zählt ArcadeFx.countdown
      return;
    }
    const pulse = Math.max(0,1-age/300);
    // Neue Aufgabe federt herein; nach der Antwort steigt der Punkt zum Punktestand auf
    const delay = ArcadeRules.pause(g.kind,r);
    if(feedback) rect(0,175,300*Math.max(0,1-age/delay),5,2,white);
    const fresh = feedback || !r.at ? 1 : Math.min(1,Math.max(0,(age-delay)/180));
    const pop = 1+.26*(fresh-1)**3+.16*(fresh-1)**2;
    const shake = feedback && !r.ok ? 7*Math.sin(age/26)*Math.max(0,1-age/380) : 0;
    const gain = () => {
      if(!feedback || age>700) return;
      c.globalAlpha=Math.min(1,(1-age/700)*2);
      label(r.ok?'+1':'−1',265,53-12*age/700,20,white,60);
      c.globalAlpha=1;
    };
    if(g.kind==='flash' && g.pad){ // Die Rechnungen stehen auf den Tasten
      if(feedback) {
        label(card.values.join(card.values[0]>card.values[1]?' > ':' < '),150+shake,128,54+5*pulse,white,275);
        gain();
      } else label('Was ist mehr?',150,120,36*pop,white,275);
      return;
    }
    if(g.kind==='flash'){
      const correct=ArcadeRules.solution(card);
      for (let i=0;i<2;i++) {
        const x=10+i*148+(i?1:-1)*150*(1-pop)+shake, win=feedback && i===correct;
        const y=54+(win?-pulse*9:0);
        rect(x,y+5,132,100,14,ink);
        rect(x,y,132,100,14,feedback?(win?'#83ffbd':'#ffb3c1'):(i?'#ffc265':'#79f4d0'));
        label(card.choices[i],x+66,y+44,32,ink,120);
        label(feedback?(win?'✓ ':'')+'= '+card.values[i]:i?'→':'←',x+66,y+82,29,ink);
      }
      oval(150,105,17,17,ink);
      label(feedback ? (correct===0?'>' : '<') : '?',150,113,24+3*pulse,gold);
      gain();
      if(best && points===best){rect(2,2,296,176,15,'transparent');c.lineWidth=4;c.strokeStyle=gold;c.stroke();}
      return;
    }
    const product = card.a*card.b;
    const equation = card.a+' × '+card.b+' = '+(feedback?product:'?');
    const baseline = g.pad?124:95;
    const size = ((g.pad?54:43)+5*pulse)*pop;
    label(equation,150+shake,baseline+3,size,ink,275);
    label(equation,150+shake,baseline,size,white,275);
    gain();
    if(g.pad) return; // Auf dem Handy stehen die Ergebnisse auf den Tasten.
    card.choices.forEach((n,i)=>{
      const x=10+i*96;
      const tick=feedback && n===product;
      const miss=feedback && r.key===i && !tick;
      rect(x,116,88,49,12,tick?'#7bffac':miss?'#ff8b93':['#79f4d0','#ffc265','#aeafff'][i]);
      label((tick?'✓ ':miss?'× ':'')+n,x+44,151,31,ink,79);
    });
    if(best && points===best){rect(2,2,296,176,15,'transparent');c.lineWidth=4;c.strokeStyle=gold;c.stroke();}
    return;
  }
  const wave = Math.sin(t/240+r.no), mod=(v,n)=>((v%n)+n)%n;
  function oval(x,y,w,h,fill) {
    c.fillStyle=fill; c.beginPath(); c.ellipse(x,y,w,h,0,0,Math.PI*2); c.fill();
  }
  function rect(x,y,w,h,rad,fill) {
    c.beginPath(); c.roundRect(x,y,w,h,rad); c.fillStyle=fill; c.fill();
  }
  function label(txt,x,y,size,fill,max=300) {
    c.font='900 '+size+'px system-ui'; c.fillStyle=fill; c.textAlign='center'; c.fillText(txt,x,y,max);
  }
  function star(x,y,radius) {
    c.save(); c.translate(x,y); c.rotate(.18*wave);
    c.beginPath();
    for(let i=0;i<10;i++){
      const a=i*Math.PI/5, d=i%2?radius*.52:radius;
      c.lineTo(Math.sin(a)*d,-Math.cos(a)*d);
    }
    c.closePath(); c.fillStyle=gold; c.fill();
    oval(-3,-4,3,2,white); c.restore();
  }
  // Beispiele und Vorschauen behalten die neutrale Figur
  const ava=g.example || !r.name ? null : emojiFigure(r.avatar,r.name);
  /** Figur: Emoji der Person mit Armen und Füßen, sonst die neutrale Spielfigur. tilt = Neigung, arms = Arme (0 unten … 1.5 oben), look = Blick (−1 links, 1 rechts), mood = '', 'happy', 'dizzy' */
  function buddy(x,y,{stretch=1,tilt=0,arms=0,look=0,mood='',feet=false,wave=false}={}) {
    c.save(); c.translate(x,y+17); c.scale(1/stretch,stretch); c.translate(0,-17); c.rotate(tilt);
    const pic=ava && arcadeAvatar(ava.e), sleeve=pic ? AVATAR_TINTS[TEAMS[r.team]?.tint ?? ava.t] : ink;
    if(feet) for(const s of [-1,1]) oval(s*7,16.5,5.5,3.4,ink);
    c.lineCap='round';
    for(const s of [-1,1]) {
      const lift=wave && s===1 ? 1.25+.35*Math.sin(t/90) : arms;
      const hx=s*(16+8*Math.cos(lift)), hy=7-13*Math.sin(lift)+4*Math.max(0,1-lift);
      c.strokeStyle=sleeve; c.lineWidth=5; c.beginPath(); c.moveTo(s*13,6); c.lineTo(hx,hy); c.stroke();
      if(pic) oval(hx,hy,4.6,4.6,ink);
      oval(hx,hy,3.6,3.6,pic ? white : color);
    }
    if(pic) {
      c.drawImage(pic,-23+look*1.5,-28,46,46);
      if(mood==='dizzy') for(let i=0;i<3;i++) { // Sternchen kreisen um den Kopf
        const a=t/170+i*2.094;
        label('★',17*Math.cos(a),-22+4*Math.sin(a),10,gold);
      }
      c.restore();
      return;
    }
    c.strokeStyle=ink; c.lineWidth=2.5; c.beginPath(); c.moveTo(0,-14); c.lineTo(look*2,-22); c.stroke();
    oval(look*2,-23,3.2,3.2,gold);
    oval(0,0,17,17,ink); oval(0,-1,15,14,color);
    rect(-12,-7,24,14,7,ink);
    const blink = mod(t+r.no*211,2700)<100;
    for(const dx of [-5,5]) {
      const ex=dx+look*1.6;
      if(mood==='happy') {
        c.strokeStyle=white; c.lineWidth=2; c.beginPath(); c.arc(ex,.8,2.8,Math.PI*1.05,Math.PI*1.95); c.stroke();
      } else if(mood==='dizzy') {
        c.strokeStyle=white; c.lineWidth=1.8; c.beginPath();
        c.moveTo(ex-2,-3); c.lineTo(ex+2,1); c.moveTo(ex+2,-3); c.lineTo(ex-2,1); c.stroke();
      } else oval(ex,-1,2.4,blink?.7:3.8,white);
    }
    oval(-7,-11,3,1.4,'#ffffffaa');
    c.restore();
  }
  const header=score=>{
    rect(0,0,300,34,0,bar); rect(0,33,300,1.5,0,'#ffffff59');
    label('#'+r.no,26,24,19,color,46);
    label(playerName,139,24,21,white,172);
    label(score,264,24,20,gold,66);
    if(best && r.hits===best){rect(2,2,296,176,15,'transparent');c.lineWidth=4;c.strokeStyle=gold;c.stroke();}
  };
  if(hop) {
    rect(0,0,300,180,16,ink); c.clip();
    arcadeHop(c,g,r,t,{rect,oval,label,buddy,star});
    return header('↑ '+r.hits);
  }
  const bg=c.createLinearGradient(0,32,0,180);
  bg.addColorStop(0,dive?'#17c3d6':'#231553');
  bg.addColorStop(1,dive?'#073285':'#763baf');
  rect(0,0,300,180,16,bg); c.clip();
  const hit = r.turn===turn, flash = Math.max(0,1-age/420);
  if (dive) {
    for(let i=0;i<4;i++){
      const x=i*92+22+Math.sin(t*.001+i)*12;
      c.fillStyle='#befffa1c';
      c.beginPath(); c.moveTo(x,30); c.lineTo(x+17,30);
      c.lineTo(x-3,180); c.lineTo(x-55,180); c.fill();
    }
    for(const x of [10,33,268,292]){
      for(let j=0;j<4;j++) oval(x+Math.sin(t*.003+j+x)*j*2,176-8*j,4,8,'#32daaf88');
    }
  } else {
    oval(260,123,33,33,'#ed92ff40');
    c.save(); c.translate(260,123); c.rotate(-.43);
    oval(0,0,50,8,'#ed92ff33');
    c.restore();
  }
  for(let i=0;i<14;i++){
    const x=(i*89+r.no*31)%300, y=(i*47+t*(dive?-.03:.045)+1500)%150+30;
    oval(x,y,1+i%3,1+i%3,'#ffffff55');
    if(dive) oval(x,y,i%3,i%3,'#157eb3');
  }
  let px,py;
  if(dive){
    const target=30+240*g.path[turn];
    for(let i=0;i<7;i++) oval(i*52,182,43,16+6*Math.sin(i), '#09205d');
    const x=30+240*(hit?(r.at-g.start-start)/length:phase);
    if(!hit) for(let j=1;j<=4;j++) oval(x-10*j,91+4*wave,13-2*j,13-2*j,'#ffe9ff33');
    rect(23,89,254,5,2,'#06255b77');
    const radius=240*ArcadeRules.catchRadius;
    const inside=Math.abs(x-target)<=radius;
    const rim=hit ? (r.ok?'#85ffbd':'#ff9baf') : inside ? white : gold;
    const glow=1+.05*Math.sin(t/160)+(hit && r.ok?.22*flash:0);
    oval(target,91,47*glow,43*glow,'#ffe97b24');
    oval(target,91,radius,36,inside?'#ffffff52':'#ffe97b46');
    c.strokeStyle=rim;c.lineWidth=5;c.stroke();
    if(hit && !r.ok) label(x<target?'Zu früh':'Zu spät',target,54,16,white);
    px=x; py=91+4*wave;
    oval(px,py,16,16,'#c9b0ff');oval(px-2,py-3,13,12,'#ffecfe');oval(px-5,py-7,5,4,white);
    // Beim Fang springt die Figur zur Perle, daneben schaut sie benommen
    const leap=hit && r.ok ? Math.sin(Math.min(1,age/420)*Math.PI) : 0;
    buddy(target+(px-target)*leap,150+wave*3-34*leap,{arms:hit?(r.ok?1.4:.2):.35+.35*wave,look:Math.sign(Math.round((px-target)/12)),
      mood:hit?(r.ok?'happy':'dizzy'):'',stretch:1+.12*leap,tilt:hit && !r.ok ? .16*Math.sin(age/45)*flash : 0});
    if(hit) label(r.ok?'✓':'×',px,py+8,26,ink);
  } else {
    const lane=k=>60+90*k;
    for(let i=0;i<3;i++){
      rect(lane(i)-39,37,78,138,12,i===g.path[turn]?'#ffcd594a':'#ffffff26');
      const active=i===g.path[turn];
      rect(lane(i)-32,166,64,5,2,active?gold:'#ffffff80');
      if(active && !hit) rect(lane(i)-32,166,64*phase,5,2,white);
    }
    // Vor der Wahl ist jede Spur leer, auch die Mitte.
    px=hit?lane(r.key):0; py=140;
    const sx=lane(g.path[turn]), sy=77+phase*66;
    if(!hit || !r.ok) {
      for(let j=3;j>0;j--) oval(sx+Math.sin(t/70+j*2)*2,sy-13*j,9-2*j,12,'rgba(255,187,99,'+(.5-.11*j)+')');
      star(sx,sy,19);
    } else label('✓',sx,98,32,gold);
    if(!g.pad) for(let i=0;i<3;i++){
      const chosen=hit && i===r.key;
      oval(lane(i),54,15,15,chosen?(r.ok?'#85ffbd':'#ff9baf'):ink);
      label(String(i+1),lane(i),61,20,chosen?ink:white);
    }
    if(hit){
      const rise=Math.max(0,1-age/220);
      py+=54*rise*rise*rise;
      const fire=3*Math.sin(t/38);
      oval(px,py+18,7,15+fire,'#ff8956');oval(px,py+14,5,9+fire/2,gold);
      oval(px,py+7,26,6,'#76daff');
      buddy(px,py+wave*2,{arms:r.ok?1.3:.1,mood:r.ok?'happy':'dizzy',tilt:r.ok?0:.2*Math.sin(age/40)*flash});
    }
  }
  if(flash>0 && hit){
    c.globalAlpha=flash;
    if(r.ok) for(let j=0;j<9;j++){
      const a=j*2.4, d=22+55*(1-flash);
      oval(px+Math.cos(a)*d,py+Math.sin(a)*d,4,4,j%2?gold:white);
    }
    else rect(0,32,300,148,0,'#ff355e66');
    c.globalAlpha=1;
  }
  header(r.hits+'/'+ArcadeRules.games[g.kind].goal);
  rect(0,32,300*(1-phase),4,2,gold);
}
