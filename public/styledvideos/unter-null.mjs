const themes=[
['#f5f7f8','#162d44','#006f75','#aa481f','#dce9ec','Segoe UI'],
['#143934','#fffef2','#88efdb','#ffcd88','#28524b','Georgia'],
['#080808','#ffffff','#65e8ff','#ffe361','#292929','Arial']];
export const subs=[[0,'Morgens am Hamburger Hafen.'],[2.4,'Das Thermometer zeigt zwei Grad über null.'],[5.5,'In der Nacht wird es kälter.'],[7.4,'Ein Grad.'],[8.5,'Null Grad.'],[9.8,'Und noch ein Grad weniger.'],[11.9,'Welche Temperatur haben wir jetzt?'],[14.3,'Genau, minus ein Grad.'],[17,'Das Minus vor der Eins zeigt uns, dass wir unter null sind.'],[21.4,'Jetzt drehen wir die Skala.'],[23.4,'Aus dem Thermometer wird eine Zahlengerade.'],[26.5,'Links von der Null liegen die negativen Zahlen.'],[29.6,'Rechts liegen die positiven.'],[32,'Schau dir diese beiden Temperaturen an.'],[34.6,'Minus vier Grad und minus zwei Grad.'],[38,'Wo ist es wärmer?'],[39.5,'Bei minus zwei Grad.'],[41.2,'Geh von minus vier zwei Schritte nach rechts.'],[44.7,'So kommst du zu minus zwei.'],[47,'Auf der Zahlengeraden gilt immer:'],[49.4,'Weiter rechts bedeutet größer.'],[52,'Und was ist dazwischen?'],[53.7,'Wir vergrößern den Abschnitt von minus zwei bis minus eins.'],[58.5,'Welche Zahl liegt genau in der Mitte?'],[61,'Minus eins Komma fünf.'],[63.1,'Das kannst du auch als Bruch schreiben: minus drei Halbe.'],[67.6,'Alle Zahlen, die sich als Bruch aus zwei ganzen Zahlen'],[70.8,'schreiben lassen, heißen rationale Zahlen.'],[74.2,'Unten im Bruch darf dabei keine Null stehen.'],[77.3,'Jetzt bist du dran.'],[78.8,'Wo würdest du minus ein Halb eintragen?']];
export function draw(g,t,style){
const [bg,ink,teal,rust,pale,font]=themes[style];
function ease(s,d=1){let u=Math.min(1,Math.max(0,(t-s)/d));return u*u*(3-2*u)}
function label(x,y,v,size,color=ink,w=650,align='center'){g.font=w+' '+size+'px "'+font+'"';g.fillStyle=color;g.textAlign=align;g.textBaseline='middle';g.fillText(v,x,y)}
function line(x,y,X,Y,col=ink,w=4){g.strokeStyle=col;g.lineWidth=w;g.lineCap='round';g.beginPath();g.moveTo(x,y);g.lineTo(X,Y);g.stroke()}
function dot(x,y,r,col){g.fillStyle=col;g.beginPath();g.arc(x,y,r,0,Math.PI*2);g.fill()}
function num(x){return String(x).replace('-','−').replace('.',',')}
g.fillStyle=bg;g.fillRect(0,0,1280,720);
let k=t<21.4?0:t<32?1:t<52?2:t<67.6?3:4;
label(66,58,'RATIONALE ZAHLEN',22,teal,700,'left');
for(let i=0;i<5;i++)line(994+i*46,58,1026+i*46,58,i<=k?teal:pale,7)
let turn=ease(21.6,2),z=ease(54,3)*(1-ease(76.9,1.8)),cx=894-254*turn,cy=350+63*turn,step=46+58*turn+494*z;
if(turn<1){
g.globalAlpha=1-turn;
label(72,190,'Hamburg  /  Hafen',32,teal,600,'left');
const temperature=t<7.4?2:t<8.5?1:t<9.8?0:t<14.5?null:-1;
const heading=temperature===null?'Wie kalt ist es?':temperature<0?'Unter null':temperature===0?'Genau null':t<5.5?'Über null':'Es wird kälter.';
label(68,278,heading,66,ink,700,'left');
label(70,404,(temperature===null?'?':(temperature>0?'+':'')+num(temperature))+' °C',116,teal,700,'left');
for(let i=0;i<3;i++)line(73+i*19,598+i*15,625-i*63,598+i*15,pale,6);
for(let x of [140,260,380,500]){line(x,582,x+15,529,pale,7);line(x+15,529,x+94,498,pale,7);line(x+15,529,x+47,582,pale,7);line(x+78,506,x+78,545,pale,3)}
g.globalAlpha=1}
if(turn===1) label(640,158,t<32?'Die Zahlengerade':t<38?'Zwei Temperaturen':t<39.6?'Wo ist es wärmer?':t<47?'−2 > −4':t<52?'Weiter rechts heißt größer.':t<61.1?'Genau in der Mitte':t<63.1?'−1,5':t<67.6?'−1,5  =  −3/2':t<77.3?'Rationale Zahlen':'Wo liegt −½?',54);
let angle=(turn-1)*Math.PI/2,dx=Math.cos(angle),dy=Math.sin(angle);
function pt(n,h=0){let s=(n+1.5*z)*step;return [cx+s*dx-h*dy,cy+s*dy+h*dx]}
let L=5-4*z;
line(...pt(-L-1.5*z),...pt(L-1.5*z),ink,5);
if(turn<1){let v=2-ease(6.9,.5)-ease(8,.5)-ease(9.8,.9);
g.save();
g.globalAlpha=1-turn;
g.translate(cx,cy);g.rotate(angle+Math.PI/2);
const y=n=>-step*n;
function casing(x,top,w,h,r,color){
 g.fillStyle=color;g.beginPath();g.roundRect(x,top,w,h,r);g.fill()
}
casing(-107,-301,216,608,38,ink);
casing(-103,-297,208,600,35,bg);
label(25,-265,'°C',27,ink);
for(let i=-49;i<=49;i++)if(i%10)line(i%5?-6:-12,y(i/10),0,y(i/10),ink,1.3);
const tube=-39;
for(let [r,col] of [[16,ink],[13,pale],[8,rust]]){
 const top=r===8?y(v):-265;
 casing(tube-r,top,2*r,266-top,r===8?2:r,col);
 dot(tube,257,r+12,col);
}
line(tube-5,-252,tube-5,249,'rgba(255,255,255,.48)',3);
dot(tube-7,249,5,'rgba(255,255,255,.5)');
g.restore()}
else{for(let h of [-12,12])line(...pt(L-1.5*z),...pt(L-1.5*z-19/step,h))}
for(let i=-5;i<=5;i++){
if(Math.abs(i+1.5*z)>L+.001)continue;
line(...pt(i,-11),...pt(i,13),ink,4);
if(t<14.5&&i===-1){if(t>=9.8)label(...pt(i,51),'?',28,teal);continue}
label(...pt(i,51),num(i),28+8*turn,i===0?ink:i<0&&t>26.5?teal:i>0&&t>29.6?rust:ink)}
if(t<21.5&&t>=15)dot(...pt(-1),7,rust);
if(t>=26.5&&t<32){label(367,300,'negativ',36,teal);if(t>=29.6)label(912,300,'positiv',36,rust)}
if(t>=34.6&&t<52){
for(let i of [-4,-2]){if(i===-2&&t<36)continue;let col=i===-4?rust:teal;dot(...pt(i),14,col);label(...pt(i,-140),num(i)+' °C',37,col)}
if(t>41.3){let u=ease(41.8,1.2)+ease(43.2,1.2);
for(let i=0;i<u*60;i++){let v=i/60;dot(...pt(-4+v,-75*Math.abs(Math.sin(v*Math.PI))),3,teal)}
dot(...pt(-4+u,-75*Math.abs(Math.sin(u*Math.PI))),11,teal)}}
if(t>=52&&t<77.3){line(...pt(-2),...pt(-1),teal,8);for(let n of [-2,-1])dot(...pt(n),12,teal);
if(z>.98){dot(...pt(-1.5),15,rust);label(640,324,t<61.1?'?':'−1,5',48,rust);
if(t>=67.6)label(640,575,t<74.2?'Bruch aus zwei ganzen Zahlen':'Der Nenner darf nicht 0 sein.',35,teal)}}

}

export function mount(audio, initial) {
  const box = audio.parentElement;
  const canvas = document.createElement('canvas');
  canvas.width = 1920;
  canvas.height = 1080;
  const ctx = canvas.getContext('2d');
  ctx.scale(1.5, 1.5);
  const pick = document.createElement('select');
  pick.setAttribute('aria-label', 'StyledVideo – Stil');
  for (const name of ['Neutral', 'Tafel', 'Kontrast']) pick.add(new Option(name, name.toLowerCase()));
  pick.value = initial;
  const caption = document.createElement('div');
  caption.className = 'sv-caption';
  const cc = document.createElement('button');
  cc.type = 'button';
  cc.textContent = 'UT';
  cc.setAttribute('aria-label', 'Untertitel');
  cc.setAttribute('aria-pressed', 'false');
  const controls = document.createElement('div');
  controls.className = 'sv-controls';
  controls.append(pick, cc);
  box.prepend(canvas, controls, caption);
  let frame;
  function paint() {
    cancelAnimationFrame(frame);
    const t = audio.currentTime;
    draw(ctx, t, pick.selectedIndex);
    const text = cc.getAttribute('aria-pressed') === 'true' ? subs.findLast(([s]) => s <= t)[1] : '';
    if (caption.textContent !== text) caption.textContent = text;
    if (!audio.paused && !audio.ended) frame = requestAnimationFrame(paint);
  }
  cc.onclick = () => { cc.setAttribute('aria-pressed', String(cc.getAttribute('aria-pressed') !== 'true')); paint(); };
  pick.onchange = paint;
  const events = ['playing', 'pause', 'seeked', 'ended', 'loadedmetadata'];
  events.forEach(name => audio.addEventListener(name, paint));
  paint();
  return () => {
    cancelAnimationFrame(frame);
    events.forEach(name => audio.removeEventListener(name, paint));
  };
}
