'use strict';
const player=document.getElementById('player');
const bar=document.querySelector('.top-tabs');
const toneBar=document.querySelector('.tone');
const looks=document.getElementById('looks');
// Jedes Design startet in einer Farbe, die es gut zeigt.
const tones=JSON.parse(bar.dataset.tones);
const look={design:'comic',theme:tones.comic};
// Designs mit mehreren Hintergründen (GROUNDS in shared.js): zuletzt gewählter je Design
const grounds={legende:'legende-holz-schlicht',pixel:'pixel'};
const skin=design=>grounds[design]||design;
const legalBox=document.getElementById('legal');
const helpBox=document.getElementById('instructions');
document.getElementById('help').onclick=()=>helpBox.showModal();
document.getElementById('closeHelp').onclick=()=>helpBox.close();
// Rahmen und Spiel folgen Design und Farbe.
function paint(){
  document.body.dataset.skin=look.design;
  // Kopf in der Farbe wie im Editor (edAccent in teacher.js)
  const color=themeOf(look.theme)[2];
  document.body.dataset.edTheme=look.theme;
  document.body.style.setProperty('--brand',color);
  brandInk(document.body,color);
  document.body.style.setProperty('--tile','url(quiz/logos/'+look.theme+'.svg)');
  applyAccent(looks,look.theme);
  applyAccent(legalBox,look.theme,skin(look.design)); // Popups im Stil des Designs (.present in style.css)
  player.contentWindow?.postMessage({design:skin(look.design),theme:look.theme},location.protocol==='file:'?'*':location.origin);
}
// Auswahl aus der Übersicht: Fehlt sie im Kopf, nimmt sie den vierten Platz ein.
function mark(box,key,fill){
  const items=[...box.querySelectorAll('button:not(.more)')];
  let item=items.find(x=>x.value===key);
  if(!item){item=items.at(-1);item.value=key;fill(item)}
  for(const x of items){
    x.classList.toggle('on',x===item);
    x.setAttribute('aria-pressed',x===item);
  }
  return item;
}
function setTone(theme){
  look.theme=theme;
  mark(toneBar,theme,dot=>{
    const [,name,a,b]=themeOf(theme);
    dot.title=name;
    dot.setAttribute('aria-label',name);
    dot.style.setProperty('--a',a);
    dot.style.setProperty('--b',b);
  });
  paint();
  drawLooks();
}
function choose(design){
  const previous=bar.querySelector('.on');
  const from=previous.getBoundingClientRect();
  bar.querySelector('.tab-glide')?.remove();
  bar.classList.remove('gliding');
  const tab=mark(bar,design,x=>{
    const [,name,info]=DESIGN_LIST.find(d=>d[0]===design);
    x.textContent=name;
    x.title=info;
  });
  look.design=design;
  setTone(tones[design]||'violett');
  // Gleiche gleitende Markierung wie in teacher.js (glideTabs).
  if(previous!==tab&&!matchMedia('(prefers-reduced-motion: reduce)').matches){
    const box=bar.getBoundingClientRect(),to=tab.getBoundingClientRect(),css=getComputedStyle(tab);
    const origin=box.left+bar.clientLeft;
    const pill=document.createElement('i');
    pill.className='tab-glide';
    pill.setAttribute('aria-hidden','true');
    Object.assign(pill.style,{left:to.left-origin+'px',top:to.top-box.top-bar.clientTop+'px',
      width:to.width+'px',height:to.height+'px',background:css.background,boxShadow:css.boxShadow});
    bar.prepend(pill);
    bar.classList.add('gliding');
    const end=()=>{if(pill.isConnected){pill.remove();bar.classList.remove('gliding')}};
    pill.animate([{left:from.left-origin+'px',width:from.width+'px'},{left:to.left-origin+'px',width:to.width+'px'}],
      {duration:260,easing:'cubic-bezier(.3,.7,.2,1)'}).finished.then(end,end);
  }
}
// Übersicht wie in den Einstellungen von QuizE: Farbpunkte und Design-Kacheln mit Vorschau.
function preview(design){
  const stage=h('div.stage');
  applyAccent(stage,look.theme,skin(design));
  stage.append(h('div.st-inner',...stageContent({type:'content',layout:'title',title:'Notre système solaire',text:'Un voyage vers les planètes'}).nodes));
  Object.assign(stage.style,{width:'1280px',height:'720px'});
  const frame=h('div.mini-viewport',{'aria-hidden':'true'},stage);
  new ResizeObserver(([entry])=>{
    const {width,height}=entry.contentRect;
    if(width&&height)stage.style.transform='scale('+width/1280+','+height/720+')';
  }).observe(frame);
  return frame;
}
function drawLooks(){
  if(!looks.open)return;
  for(const x of looks.querySelectorAll('.theme-dot,.design-tile')){
    const on=x.value===(x.matches('.theme-dot')?look.theme:look.design);
    x.classList.toggle('on',on);
    x.setAttribute('aria-pressed',on);
    if(x.matches('.design-tile')&&x.dataset.look!==look.theme+skin(x.value)){
      x.dataset.look=look.theme+skin(x.value);
      x.firstElementChild.replaceChildren(preview(x.value));
    }
  }
  const box=looks.querySelector('.ground-box'),again=box.contains(document.activeElement);
  box.replaceChildren(...[groundPick(skin(look.design),key=>{grounds[look.design]=key;paint();drawLooks()})].filter(Boolean));
  if(again)box.querySelector('.on')?.focus();
}
function openLooks(part){
  if(!looks.firstChild)looks.append(
    h('div.modal-head',h('h2',{id:'looksTitle'},icon('palette'),' Design et couleur'),closeBtn(()=>looks.close(),'.sd-x')),
    h('div.field',h('span','Couleur'),h('div.theme-dots',THEME_LIST.map(([key,name,a,b])=>
      h('button.theme-dot',{type:'button',value:key,title:name,'aria-label':name,style:{'--a':a,'--b':b},onclick:()=>setTone(key)})))),
    h('div.field',h('span','Design'),h('div.design-pick',DESIGN_LIST.map(([key,name,info])=>
      h('button.design-tile',{type:'button',value:key,title:info,onclick:()=>{if(look.design!==key)choose(key)}},h('div.design-prev'),h('b',name),h('small',info)))),h('div.ground-box')),
    h('div.looks-end',h('button.btn.primary',{type:'button',onclick:()=>looks.close()},'Terminé')));
  looks.showModal();
  drawLooks();
  const current=looks.querySelector(part==='color'?'.theme-dot.on':'.design-tile.on');
  current.focus({preventScroll:true});
  if(part==='color')looks.scrollTop=0;
  else current.scrollIntoView({block:'nearest'});
}
// Rechtliches als Popup: Die Runde läuft dahinter weiter. Ohne Skript führen die Links zur Startseite.
for(const link of document.querySelectorAll('[data-legal]')){
  const box=document.getElementById(link.dataset.legal);
  box.prepend(h('div.modal-head',h('h2',box.getAttribute('aria-label')),closeBtn(()=>box.close(),'.sd-x')));
  link.onclick=e=>{
    if(e.ctrlKey||e.metaKey||e.shiftKey)return;
    e.preventDefault();
    box.showModal();
    box.scrollTop=0;
  };
}
for(const a of legalBox.querySelectorAll('a:not([href^="mailto:"])'))a.target='_blank'; // sonst ginge die Runde verloren
for(const box of [looks,...legalBox.children])box.addEventListener('mousedown',e=>{
  if(e.target!==box)return;
  const r=box.getBoundingClientRect();
  if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)box.close();
});
for(const more of document.querySelectorAll('.more')){
  more.append(icon(more.dataset.open==='color'?'palette':'layout-grid'));
  more.onclick=()=>openLooks(more.dataset.open);
}
bar.addEventListener('click',e=>{const tab=e.target.closest('button:not(.more)');if(tab)choose(tab.value)});
toneBar.addEventListener('click',e=>{const dot=e.target.closest('button:not(.more)');if(dot)setTone(dot.value)});
// Wie in einer Sitzung: kein Zoom, und vor jeder Aufgabe zurück auf 100 % (lockZoom, resetZoom in shared.js)
lockZoom(true);
window.addEventListener('message',e=>{if(e.source===player.contentWindow&&e.data?.demoTask)resetZoom()});
player.onload=paint;
paint();
function loadDemo(){player.src='quiz/player.fr.html?v=1b9f330c30'+location.hash}
window.addEventListener('pageshow',e=>{if(e.persisted)loadDemo()});
window.addEventListener('pagehide',()=>player.removeAttribute('src'));
loadDemo();
