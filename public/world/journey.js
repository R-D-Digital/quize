import { courtyardType } from './blueprints.js';
import { BIOMES } from './biomes.js';

// Dieselbe Ortsbezeichnung für die Vorschau, die aktuelle Station und den Rückblick.
const names={
  wald:     {village:'Eichenmühl',  market:'Lindenmarkt',  castle:'Burg Falkenstein', temple:'Hirschtempel',    canyon:'Wolfsklamm',    trail:'Hirschpfad'},
  herbst:   {village:'Goldmühle',   market:'Apfelmarkt',   castle:'Burg Rotlaub',     temple:'Tempel der Ernte',canyon:'Bernsteinklamm',trail:'Fuchspfad'},
  frost:    {village:'Schneetal',  market:'Wintermarkt',  castle:'Eiswacht',         temple:'Frostschrein',    canyon:'Eisspalte',     trail:'Schneepass'},
  glut:     {village:'Aschenmühl',  market:'Kohlenmarkt',  castle:'Burg Glutstein',   temple:'Feuertempel',     canyon:'Lavakluft',     trail:'Aschepfad'},
  wueste:   {village:'Dünenruh',    market:'Gewürzbasar',  castle:'Sandzitadelle',    temple:'Sonnentempel',    canyon:'Geierklamm',    trail:'Karawanenweg'},
  moor:     {village:'Nebelried',   market:'Kräutermarkt', castle:'Burg Rabenfels',   temple:'Mondschrein',     canyon:'Nebelkluft',    trail:'Irrlichtpfad'},
  kristall: {village:'Silberquell',  market:'Edelsteinmarkt',castle:'Burg Amethyst',   temple:'Prismenschrein',  canyon:'Splitterkluft',  trail:'Quarzpfad'},
  kueste:   {village:'Möwenwiek',   market:'Salzmarkt',    castle:'Sturmwacht',       temple:'Gezeitentempel',  canyon:'Brandungsklamm',trail:'Klippenweg'}
};
const placeName=stop=>names[stop.biome]?.[stop.place] || 'Wegstation';

export function destination(d) {
  const biome=BIOMES.find(b=>b.id===d.stop?.biome) || BIOMES[d.index%BIOMES.length];
  const place=placeName(d.stop || {biome:biome.id,place:courtyardType(d) || 'trail'});
  return {place,region:biome.name,color:biome.accent,prev:d.stop?.prev,next:d.stop?.next};
}

// Nur der aktuelle Ausschnitt wird gemalt, auch bei sehr langen Präsentationen.
export function journeyMap(step,total,stop,done) {
  const canvas=document.createElement('canvas');
  canvas.width=900; canvas.height=366;
  const c=canvas.getContext('2d');
  c.scale(2,2);
  const brown='#543322', cream='#fff1bc', jade='#24594c';
  const fill=(color)=>{c.fillStyle=color;c.fill();};
  function path(points,color,width=0) {
    c.beginPath();
    for(const [x,y] of points) c.lineTo(x,y);
    if(width){c.strokeStyle=color;c.lineWidth=width;c.stroke();} else fill(color);
  }
  function disk(x,y,r,color) {
    c.beginPath();c.arc(x,y,r,0,Math.PI*2);fill(color);
  }
  function text(str,x,y,size,color,maxWidth=450) {
    c.textAlign='center'; c.fillStyle=color;
    c.font='bold '+size+'px Georgia, serif'; c.fillText(str,x,y,maxWidth);
  }
  const paper=c.createRadialGradient(225,85,32,225,85,255);
  paper.addColorStop(0,'#ffeabe');paper.addColorStop(.83,'#e6bf7c');paper.addColorStop(1,'#b08147');
  c.fillStyle=paper; c.fillRect(0,0,450,183);
  c.strokeStyle='#916332';c.lineWidth=1;c.strokeRect(5,5,440,173);
  c.save();
  c.beginPath();c.rect(6,6,438,171);c.clip();
  c.globalAlpha=.54;
  for(let i=0;i<7;i++) {
    const x=5+i*19, y=57+(i%3)*8, h=24+i*13%36;
    path([[x-28,y],[x,y-h],[x+24,y]],'#a16b40');
    path([[x,y-h],[x+24,y],[x+2,y-6]],'#664b40');
    path([[x-9,y-h*.68],[x,y-h],[x+8,y-h*.67],[x,y-h*.8]],cream);
  }
  for(let i=0;i<25;i++) {
    const x=i<15?305+(i*29)%142:8+(i*31)%120, y=i<15?25+i*11%41:150+i*9%35;
    path([[x,y],[x,y+8]],brown,2);
    for(let k=0;k<2;k++) path([[x-7,y-k*6],[x,y-15-k*6],[x+7,y-k*6]],i%2?jade:'#66713f');
  }
  for(const [w,color] of [[15,'#926d49'],[12,'#72a7a5'],[2,cream]]) {
    c.beginPath();c.moveTo(359,190);c.bezierCurveTo(289,125,454,181,463,114);
    c.strokeStyle=color;c.lineWidth=w;c.stroke();
  }
  c.restore();
  text(stop.place,225,32,21,brown,218);
  text(stop.region,225,51,14,jade);
  const n=Math.min(total,7), first=Math.max(1,Math.min(step-3,total-n+1));
  const points=Array.from({length:n},(_,i)=>[225+(i-(n-1)/2)*Math.min(60,354/Math.max(1,n-1)),96+Math.sin((first+i)*1.8)*14]);
  c.lineCap='round';
  c.setLineDash([3,6]);path(points,'#9b7955',4);c.setLineDash([]);
  path(points.slice(0,step-first+1),jade,5);
  for(const [i,[x,y]] of points.entries()) {
    const num=first+i, now=num===step, past=num<step || (now&&done);
    if(now) {
      disk(x,y,21,brown);disk(x,y,19,'#ffcb48');
      path([[x-6,y-29],[x,y-21],[x+6,y-29]],brown);
    }
    disk(x,y,15,brown);disk(x,y,13,past?jade:now?stop.color:cream);
    if(past) path([[x-6,y],[x-1,y+5],[x+7,y-5]],cream,3);
    else text(String(num),x,y+5,num>99?11:15,brown);
  }
  text(step===total && done?'Ziel erreicht':('Station '+step+' von '+total),225,158,17,brown);
  for (const [stopAt,x,dir] of [[stop.prev,76,'✓ '],[stop.next,374,'']]) {
    if (!stopAt) continue;
    const label=dir+placeName(stopAt)+(dir?'':' ›');
    c.fillStyle=cream; c.beginPath(); c.roundRect(x-66,135,132,39,9); c.fill();
    text(label,x,151,14,brown,123);
    text(BIOMES.find(b=>b.id===stopAt.biome)?.name || '',x,166,12,jade);
  }
  return canvas;
}
