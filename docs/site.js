'use strict';
const byId = id => document.getElementById(id);
const reduceMotion=matchMedia('(prefers-reduced-motion: reduce)');
function animateChange(el,frames,duration=320){
  if(!reduceMotion.matches)el.animate(frames,{duration,easing:'ease-out'});
}
const fadeIn=[{opacity:.35,translate:'0 6px'},{opacity:1,translate:'0 0'}];
const menu = byId('menu'), toggle = byId('toggle');
function showMenu(open) {
  menu.classList.toggle('open',open);
  toggle.setAttribute('aria-expanded',open);
  toggle.setAttribute('aria-label',open?'Menü schließen':'Menü öffnen');
}
toggle.onclick = () => showMenu(!menu.classList.contains('open'));
menu.onclick = () => showMenu(false);
document.addEventListener('keydown',e => { if(e.key==='Escape') showMenu(false) });
document.addEventListener('click',e=>{
  if(menu.classList.contains('open')&&!e.target.closest('header'))showMenu(false);
});
const header=document.querySelector('header');
const anchors=[...menu.children].map(link=>[link,document.querySelector(link.hash)]);
let pending=false,active;
function syncNav(){
  pending=false;
  const atEnd=scrollY+innerHeight>=document.documentElement.scrollHeight-2;
  const selected=atEnd?anchors.at(-1):anchors.findLast(([,section])=>section.getBoundingClientRect().top<=135);
  header.classList.toggle('scrolled',scrollY>5);
  if(active===selected)return;
  active?.[0].removeAttribute('aria-current');
  selected?.[0].setAttribute('aria-current','location');
  active=selected;
}
function scheduleNav(){
  if(!pending){ pending=true; requestAnimationFrame(syncNav); }
}
window.addEventListener('scroll',scheduleNav,{passive:true});
new ResizeObserver(scheduleNav).observe(document.body);

const questions = [
 ['Welcher Planet ist das?', ['Mars','Saturn','Jupiter','Venus'],1],
 ['Was ist die Sonne?', ['Ein Stern','Ein Mond','Ein Planet','Ein Komet'],0],
 ['Wie viele Monde hat die Erde?', ['Drei','Keinen','Zwei','Einen'],3],
 ['Welcher Planet ist der größte?', ['Neptun','Erde','Jupiter','Uranus'],2]
];
const colors=['#ff9baf','#79e9c2','#ffda5c','#93c8ff'];
const answers=byId('answers'), title=byId('question');
let current=0, score=0;
function button(text,color,handler) {
  const b=document.createElement('button');
  b.textContent=text;
  b.style.setProperty('--color',color);
  b.onclick=handler;
  return b;
}
function renderQuiz(focus=false){
  const [q,options,correct] = questions[current];
  document.querySelectorAll('.body-art').forEach((el,i)=>el.style.display=i===current?'inline':'none');
  document.querySelector('.planet svg').setAttribute('aria-label',['Planet mit einem breiten Ringsystem','Sonne','Erde und Mond','Gestreifter Planet mit rotem Fleck'][current]);
  if(focus)animateChange(title,fadeIn);
  title.textContent=q;
  byId('counter').textContent='Frage '+(current+1)+' / 4';
  byId('score').textContent='⭐ '+score+' Pkt.';
  document.querySelectorAll('.progress i').forEach((el,i)=>el.classList.toggle('on',i<=current));
  answers.replaceChildren();
  options.forEach((value,i)=>{
    const b=button(value,colors[i],()=>{
      const right=i===correct, last=current===questions.length-1;
      if(right) score+=100;
      byId('score').textContent='⭐ '+score+' Pkt.';
      title.textContent=right?'Richtig! +100 Punkte':'Richtig ist: '+options[correct];
      answers.replaceChildren();
      const next=button(last?'Noch mal spielen ↻':'Nächste Frage →','#ffdf60',()=>{
        current=last?0:current+1;
        if(last) score=0;
        renderQuiz(true);
      });
      next.className='next';
      const feedback=document.createElement('strong');
      feedback.style.cssText='grid-column:span 2;text-align:center;padding:6px';
      feedback.textContent=last?score+' von 400 Punkten':[
        'Saturn hat ein besonders großes Ringsystem.',
        'Die Sonne erzeugt ihr eigenes Licht.',
        'Der Mond umkreist die Erde.'
      ][current];
      answers.append(feedback,next);
      animateChange(feedback,fadeIn);
      if(right)animateChange(byId('score'),[{scale:1},{scale:1.22},{scale:1}],410);
      next.focus({preventScroll:true});
      if(right&&!matchMedia('(prefers-reduced-motion: reduce)').matches){
        for(let j=0;j<30;j++){
          const piece=document.createElement('i');
          piece.style.cssText='position:absolute;pointer-events:none;left:50%;top:60%;width:9px;height:15px;background:'+colors[j%4];
          document.querySelector('.card').append(piece);
          const x=(Math.random()-.5)*490;
          piece.animate([{transform:'scale(0)'},{transform:'translate('+x+'px,-220px) rotate(140deg)',offset:.45},{transform:'translate('+x*1.3+'px,120px) rotate(540deg)',opacity:0}],800+Math.random()*550).onfinish=()=>piece.remove();
        }
      }
    });
    const badge=document.createElement('b');
    badge.textContent='ABCD'[i];
    b.prepend(badge);
    answers.append(b);
  });
  if(focus)answers.firstChild.focus({preventScroll:true});
}
renderQuiz();
const levels=[
 ['Grundlegend','Erkennen','Auf welchem Planeten leben wir?','Wir leben auf der Erde.'],
 ['Leicht','Ordnen','Ordne Erde, Merkur und Venus nach ihrer Entfernung zur Sonne. Beginne ganz innen.','Merkur → Venus → Erde.'],
 ['Mittel','Erklären','Warum wechseln sich auf der Erde Tag und Nacht ab?','Die Erde dreht sich um ihre Achse. Unser Standort bewegt sich dabei von der beleuchteten Seite auf die Schattenseite und zurück.'],
 ['Schwer','Übertragen','Was würde sich an unseren Jahreszeiten ändern, wenn die Erdachse senkrecht zur Bahnebene stünde?','Sonnenhöhe und Tageslänge blieben am jeweiligen Ort über das Jahr fast gleich. Die ausgeprägten Jahreszeiten durch die Achsneigung entfielen.']
];
const solution=byId('solution'), result=byId('result');
function reveal(show){
  result.hidden=!show;
  if(show)animateChange(result,fadeIn);
  solution.textContent=show?'Lösung verbergen':'Lösung anzeigen';
  solution.setAttribute('aria-expanded',show);
}
solution.onclick=()=>reveal(result.hidden);
levels.forEach(([level,kind,example,answer],i)=>{
  const b=button(level,colors[3-i],()=>{
    for(const tab of byId('tabs').children)tab.setAttribute('aria-pressed',tab===b);
    byId('kind').textContent=kind;
    byId('example').textContent=example;
    animateChange(byId('example'),fadeIn);
    reveal(false);
    result.textContent=answer;
  });
  byId('tabs').append(b);
});
byId('tabs').firstChild.click();
function legal(){
  for(const d of document.querySelectorAll('dialog')){
    if('#'+d.id===location.hash && !d.open)d.showModal();
    else if('#'+d.id!==location.hash && d.open)d.close();
  }
}
document.querySelectorAll('dialog').forEach(d=>{
  d.onclose=()=>{if(location.hash==='#'+d.id)history.replaceState(null,'',location.pathname+location.search)};
});
window.addEventListener('hashchange',legal);
legal();
const observer=new IntersectionObserver(entries=>{
  for(const entry of entries)if(entry.isIntersecting){
    entry.target.classList.add('reveal');
    observer.unobserve(entry.target);
  }
});
document.querySelectorAll('.pair article, ol li, .block h2, #aufgaben h2, .gem').forEach(el=>observer.observe(el));

// Beispiel zur Zusammenarbeit: Kommentare abhaken, reagieren, Design wechseln
const studio=document.querySelector('.studio'), notes=[...studio.querySelectorAll('.note')];
const sheet=n=>studio.querySelector('#slides [data-slide="'+n+'"]');
let shown;
function pick(n){
  shown=n;
  for(const b of byId('slides').children){b.classList.toggle('on',b.dataset.slide===n);b.setAttribute('aria-pressed',b.dataset.slide===n)}
  for(const note of notes)note.hidden=note.dataset.slide!==n;
  byId('calm').hidden=notes.some(note=>!note.hidden);
}
function countOpen(){
  let all=0;
  for(const b of byId('slides').children){
    const open=notes.filter(n=>n.dataset.slide===b.dataset.slide&&!n.classList.contains('done')).length;
    all+=open;
    b.querySelector('.dot')?.remove();
    if(!open)continue;
    const dot=document.createElement('span');
    dot.className='dot';
    dot.textContent=open;
    dot.title='Offener Kommentar';
    b.append(dot);
  }
  byId('open').textContent=all?all+(all===1?' Kommentar offen':' Kommentare offen'):'Alles erledigt ✓';
}
for(const note of notes){
  const acts=document.createElement('div'), like=document.createElement('button'), done=document.createElement('button');
  let liked=false;
  const drawLike=()=>{like.textContent='👍 '+(liked?2:1);like.setAttribute('aria-pressed',liked)};
  acts.className='acts';
  like.onclick=()=>{liked=!liked;drawLike();if(liked)animateChange(like,[{scale:1},{scale:1.25},{scale:1}])};
  done.className='tick';
  done.textContent='✓ Erledigt';
  done.onclick=()=>{
    const is=note.classList.toggle('done');
    done.textContent=is?'Wieder öffnen':'✓ Erledigt';
    countOpen();
  };
  drawLike();
  acts.append(like,done);
  note.lastElementChild.append(acts);
}
for(const b of studio.querySelectorAll('.jump'))b.onclick=()=>{
  pick(b.dataset.to);
  animateChange(sheet(shown),[{scale:1},{scale:1.06},{scale:1}]);
};
for(const b of byId('slides').children)b.onclick=()=>pick(b.dataset.slide);
for(const b of byId('looks').children)b.onclick=()=>{
  studio.dataset.look=b.dataset.look;
  for(const x of byId('looks').children)x.setAttribute('aria-pressed',x===b);
};
pick('2');
countOpen();

const film=byId('film'), scene=byId('scene');
const tableClip=film.getAttribute('src'); // Versionskennung beim Zurückwechseln behalten
const tablePoster=film.getAttribute('poster');
const scenes={
  tabelle:scene.textContent,
  unterricht:'Motiviere deine Klasse mit interaktiven Präsentationen und Quizzen. Sammle Ideen in einer Wortwolke, lass alle abstimmen und zeig die Ergebnisse als Säulen. Zum Abschluss füllt die Klasse Lücken und ordnet Monde ihren Planeten zu.',
};
film.oncontextmenu=e=>e.preventDefault(); // Videos nur ansehen, kein „Speichern unter“
for(const opener of document.querySelectorAll('#filme button')){
  const modal=byId(opener.getAttribute('aria-controls'));
  const video=modal.querySelector('video');
  video.oncontextmenu=film.oncontextmenu;
  opener.onclick=()=>{
    film.pause();
    modal.showModal();
    video.play().catch(()=>{});
  };
  modal.addEventListener('close',()=>video.pause());
  modal.addEventListener('click',e=>{if(e.target===modal)modal.close()});
}
const clips=document.querySelectorAll('.chapters button');
for(const choice of clips) choice.onclick=()=>{
  const key=choice.dataset.clip;
  clips.forEach(b=>b.setAttribute('aria-pressed',b===choice));
  film.poster=key==='tabelle'?tablePoster:'media/'+key+'.jpg';
  film.src=key==='tabelle'?tableClip:'media/'+key+'.mp4';
  film.setAttribute('aria-label',choice.innerText);
  scene.textContent=scenes[key];
  animateChange(scene,fadeIn);
  animateChange(film,[{opacity:.55},{opacity:1}]);
  film.play().catch(()=>{});
};
new IntersectionObserver(([entry])=>{
  if(!entry.isIntersecting) film.pause();
  else if(!film.currentTime && !reduceMotion.matches && !navigator.connection?.saveData) film.play().catch(()=>{});
},{threshold:.45}).observe(film);
// Installationsanleitung: zum Abschnitt springen und Befehle kopieren
for(const b of document.querySelectorAll('.guide [data-step]'))b.onclick=()=>document.getElementById(b.dataset.step).scrollIntoView({behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'});
for(const pre of document.querySelectorAll('.guide pre')){
  const text=pre.textContent,b=document.createElement('button');
  b.type='button';b.className='copy-cmd';b.textContent='Kopieren';
  b.onclick=async()=>{
    try{await navigator.clipboard.writeText(text);b.textContent='Kopiert'}
    catch{getSelection().selectAllChildren(pre.firstElementChild||pre);b.textContent='Markiert'}
    setTimeout(()=>{b.textContent='Kopieren'},1800);
  };
  pre.replaceChildren(Object.assign(document.createElement('span'),{textContent:text}),b);
}
// Sprachwahl: Abschnitt oder offenes Pop-up beibehalten
const languages=document.querySelector('.lang');
for(const a of languages.querySelectorAll('a'))a.onclick=()=>{a.hash=location.hash};
document.addEventListener('click',e=>{if(!languages.contains(e.target))languages.open=false});
languages.onkeydown=e=>{if(e.key==='Escape'){languages.open=false;languages.firstElementChild.focus()}};
