'use strict';
// Wolkenlauf: Himmel, Wolken und Figur. Zeichnet in die Kachel aus arcade-tile.js (300 × 180) und nutzt deren Werkzeuge.
/** Zeit seit der letzten Eingabe. Gezählt wird ab der Ankunft auf diesem Gerät: So beginnt jeder Sprung am Absprung, auch bei langsamem Netz. */
const arcadeSince = (() => {
  let id, seen = new Map();
  return (g,r,now) => {
    if (id!==g.id) { id=g.id; seen=new Map(); }
    let s = seen.get(r.no);
    if (s?.at!==r.at) {
      s = {at:r.at, from:s && now-r.at<700 ? now : r.at};
      seen.set(r.no,s);
    }
    return r.at ? Math.max(0,now-s.from) : 1e9; // keine Eingabe: sehr lange her (nicht Infinity, sonst entsteht NaN)
  };
})();
// Vom Tag über den Abend bis ins All: [Höhe, oben, unten]
const HOP_SKY = [[0,[67,143,234],[255,207,164]],[10,[104,92,222],[255,160,172]],[20,[42,34,116],[190,84,160]],[34,[8,10,38],[52,42,124]]];
function arcadeHop(c,g,r,t,{rect,oval,label,buddy,star}) {
  const JUMP=290, FALL=430, BACK=700, STEP=67;
  const gold='#ffe56b', ink='#111831', white='#fff';
  const since=arcadeSince(g,r,g.start+t), hits=r.hits;
  const j=r.ok ? Math.min(1,since/JUMP) : 1;              // Fortschritt des Sprungs
  const falling=!r.ok && since<BACK;
  const land=since-(r.ok ? JUMP : BACK);                  // Zeit seit der Landung
  const ease=j*j*(3-2*j), arc=Math.sin(j*Math.PI);
  const cam=hits-1+ease;                                  // Höhe der Kamera in Wolken
  const side=k=>k===0?78:222;
  const xOf=i=>i<=0 ? 150 : side(ArcadeRules.cloud(g.seed,i-1));
  const bob=i=>Math.sin(t/420+i*1.7)*2.5;
  const yOf=i=>155-STEP*(i-cam)+bob(i);
  const goal=g.example ? 222 : xOf(hits+1), look=goal<xOf(hits) ? -1 : goal>xOf(hits) ? 1 : 0;
  const mod=(v,n)=>((v%n)+n)%n;

  // ---- Himmel: Farbe nach Höhe, Sonne sinkt, Sterne und Mond kommen
  let k=0;
  while(k<HOP_SKY.length-2 && cam>=HOP_SKY[k+1][0]) k++;
  const [h0,top0,low0]=HOP_SKY[k], [h1,top1,low1]=HOP_SKY[k+1];
  const mix=Math.max(0,Math.min(1,(cam-h0)/(h1-h0)));
  const tone=(a,b)=>'rgb('+a.map((v,i)=>Math.round(v+(b[i]-v)*mix))+')';
  const sky=c.createLinearGradient(0,32,0,180);
  sky.addColorStop(0,tone(top0,top1)); sky.addColorStop(1,tone(low0,low1));
  rect(0,32,300,148,0,sky);
  const night=Math.max(0,Math.min(1,(cam-9)/12));
  if(night) {
    for(let i=0;i<22;i++) {
      c.globalAlpha=night*(.55+.45*Math.sin(t/500+i*2.3));
      const size=1+i%3*.6;
      oval(mod(i*89+r.no*31,300),34+mod(i*47+cam*5,146),size,size,white);
    }
    c.globalAlpha=night;
    const my=Math.max(62,130-cam*3);
    oval(252,my,15,15,'#fff4cf'); oval(246,my-4,12,12,tone(top0,top1));
    c.globalAlpha=1;
  }
  const sunY=66+cam*7;
  if(sunY<215) {
    const glow=1+.05*Math.sin(t/700);
    oval(150,sunY,34*glow,34*glow,'#fff8df28'); oval(150,sunY,27*glow,27*glow,'#fff8df38'); oval(150,sunY,20,20,'#fff8dfb0');
  }
  if(cam<4) { // Hügel am Boden
    const y=cam*44;
    oval(60,200+y,130,44,'#5fb98a'); oval(250,204+y,120,50,'#46a37b'); oval(150,212+y,190,42,'#7fd08f');
  }
  c.globalAlpha=1-.65*night; // ferne Wolken in drei Tiefen
  for(let i=0;i<6;i++) {
    const depth=.5+i%3*.35, x=mod(i*93+t*.011*depth+40*r.no,410)-55, y=20+mod(i*37+cam*19*depth,190);
    oval(x,y,44*depth,8*depth,'#ffffff4a'); oval(x+6*depth,y-6*depth,20*depth,11*depth,'#ffffff3c');
  }
  c.globalAlpha=1;

  // ---- Wolken
  function cloud(i,glow) { // glow: 1 = Ziel (golden), 0 = weiß
    const x=g.example && i===hits+1 ? goal : xOf(i), y=yOf(i);
    if(y>205 || y<10) return;
    const press=i===hits && land>=0 ? Math.exp(-land/150)*Math.sin(land/55) : 0;
    c.save(); c.translate(x,y+9*press); c.scale(1+.1*press,1-.16*press);
    const shape=(fill,shade)=>{
      rect(-43,0,86,14,7,shade);
      rect(-43,-4,86,14,7,fill);
      for(const dx of [-20,0,20]) oval(dx,-4,18,dx?11:16,fill);
      oval(-7,-12,9,3.5,'#ffffff90');
    };
    if(glow<1) shape(white,'#8fc5f8');
    if(glow>0) {
      c.globalAlpha=glow*(.22+.12*Math.sin(t/230));
      oval(0,0,60,29,gold);
      c.globalAlpha=glow;
      shape(gold,'#e6842e');
      c.globalAlpha=1;
    }
    if(r.record>0 && i===r.record) { // Fähnchen auf der Wolke des bisherigen Rekords
      rect(31,-34,2.5,32,1,ink);
      c.fillStyle='#ff4f7b'; c.beginPath(); c.moveTo(33,-34);
      c.quadraticCurveTo(43,-36+2*Math.sin(t/160),52,-29); c.lineTo(33,-21); c.fill();
    }
    c.restore();
  }
  if(j<1) cloud(hits-1,0);
  cloud(hits,hits ? r.ok ? j<1 ? 1 : Math.max(0,1-land/260) : 0 : 0);
  cloud(hits+1,1);
  const way=goal<150 ? -1 : 1;
  if(!g.pad) label(way<0?'←':'→',goal+way*2.5*Math.sin(t/170),yOf(hits+1)+4,32,ink);
  // Fünf Sprünge bilden eine Wertungsstufe.
  rect(96,158,108,19,10,'#111831d9');
  for(let i=0;i<5;i++){
    const filled=i<hits%5 || (hits>0 && hits%5===0 && since<500);
    const bounce=filled && i===(hits-1)%5 ? Math.sin(Math.PI*Math.min(1,since/300)) : 0;
    oval(110+20*i,167,5+2*bounce,5+2*bounce,filled?gold:'#ffffff50');
  }

  // ---- Figur
  const home=121+bob(hits);
  let x=xOf(hits), y=home, stretch=1+.025*Math.sin(t/260), tilt=0, arms=.12*Math.sin(t/260), mood='';
  const from=xOf(hits-1), dir=Math.sign(x-from);
  const pathX=p=>from+(x-from)*p;
  const pathY=p=>121+bob(hits-1)*(1-p)+bob(hits)*p-STEP*(hits-1+p-cam)-44*Math.sin(p*Math.PI);
  if(j<1) {
    const landing=x;
    for(let n=3;n>0;n--) if(j>n*.1) { // Schweif
      c.globalAlpha=.3-.07*n;
      oval(pathX(j-n*.1),pathY(j-n*.1),15-2*n,15-2*n,white);
    }
    c.globalAlpha=1-j; // Wölkchen am Absprung
    for(let i=-2;i<=2;i++) oval(from+i*(10+22*j),yOf(hits-1)-12-4*j,6-3*j,5-3*j,white);
    c.globalAlpha=1;
    x=from+(landing-from)*j; y=pathY(j);
    stretch=1+.2*arc; arms=1.5*arc; mood='happy';
    tilt=hits%5===0 ? (dir||1)*2*Math.PI*ease : dir*.28*arc; // jeder fünfte Sprung ist ein Salto
  } else if(falling) {
    const way=r.key===0 ? -1 : 1, start=x;
    if(since<FALL) { // daneben gesprungen: abrutschen …
      const u=since/FALL, end=side(r.key)===start ? start+way*66 : side(r.key);
      x=start+(end-start)*Math.min(1,u*1.25); y=home-230*u+390*u*u;
      tilt=way*u*u*4.5; arms=1.3+.5*Math.sin(since/25);
    } else { // … und von oben zurück auf die Wolke
      const v=(since-FALL)/(BACK-FALL);
      y=-20+(home+20)*v*v; stretch=1.14; arms=1.5;
    }
    mood='dizzy';
  } else if(land<420) {
    y+=9*Math.exp(-land/150)*Math.sin(land/55);
    stretch=1-.24*Math.exp(-land/95)*Math.cos(land/48);
    arms=.9*Math.exp(-land/140); mood=r.ok?'happy':'dizzy';
    if(land<320) {
      c.globalAlpha=1-land/320;
      for(const i of [-3,-2,-1,1,2,3]) oval(x+i*(9+land*.035),home+16-Math.abs(i)-land*.02,6-land*.012,4.5-land*.008,white);
      c.globalAlpha=1;
    }
  }
  const idle=j===1 && !falling && land>3500; // vor dem ersten Sprung und beim Zögern winken
  buddy(x,y,{stretch,tilt,arms,look,mood,feet:true,wave:idle && mod(t+r.no*370,3600)<1900});

  // ---- Wirkung
  const record=r.record>0 && hits===r.record+1, party=r.ok && hits>0 && (record || hits%10===0);
  const spark=r.ok ? land : 1e9, span=party ? 1300 : 420;
  if(spark>=0 && spark<span) {
    const p=spark/span, n=party ? 20 : 9;
    for(let i=0;i<n;i++) {
      const a=i*2.4, d=(party?20+85*Math.sqrt(p):18+48*p);
      c.globalAlpha=1-p;
      const sx=x+Math.cos(a)*d, sy=home+Math.sin(a)*d*.8+(party?60*p*p:0);
      if(party) { c.save(); c.translate(sx,sy); c.rotate(a+p*9); rect(-3,-2,6,4,1,['#ffe56b','#ff759b','#50e5cc','#ffffff'][i%4]); c.restore(); }
      else oval(sx,sy,3.5,3.5,i%2?gold:white);
    }
    c.globalAlpha=1;
    if(party) {
      const pop=Math.min(1,spark/180), tx=300-goal, size=(record?21:34)*(1.35-.35*pop);
      c.globalAlpha=Math.min(1,pop,(1-p)*3);
      label(record?'Rekord!':hits+'!',tx+1.5,79.5-8*p,size,ink,140);
      label(record?'Rekord!':hits+'!',tx,78-8*p,size,gold,140);
      if(record) star(tx,50-8*p,10);
      c.globalAlpha=1;
    }
  }
  if(!r.ok && since<320) rect(0,32,300,148,0,'rgba(255,53,94,'+(.42*(1-since/320)).toFixed(3)+')');
}
