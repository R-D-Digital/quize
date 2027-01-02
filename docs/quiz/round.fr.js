/* Fehlvorstellungen für das Lernheft, jede in der Quelle nachgelesen. Ohne Beleg bleibt eine Aufgabe ohne Fehlvorstellung.
 * Zweck (aim) und Erkenntnisse (insights) stehen bei den Fragen, Zeichen (sign) wie in slip-signs.js der Plattform. */
const slips={
  geo:'Le Soleil tourne autour de la Terre.',
  moon:'La Lune brille d’elle-même, comme une étoile.',
  star:'Le Soleil n’est pas une étoile.',
  light:'La lumière se propage sans mettre de temps.'
};
const lisanti='https://cms.zdv.uni-mainz.de/fb08-schule-physik/wp-content/uploads/sites/262/2024/07/Handreichung_Doris_Lisanti.pdf';
const demoSources=[
  {text:slips.geo,source:'Doris Lisanti: Astronomie in der Orientierungsstufe – Schülervorstellungen, p. 13 et 32, '+lisanti},
  {text:slips.moon,source:'Doris Lisanti: Astronomie in der Orientierungsstufe – Schülervorstellungen, p. 20, '+lisanti},
  {text:slips.star,source:'Doris Lisanti: Astronomie in der Orientierungsstufe – Schülervorstellungen, p. 18, '+lisanti},
  {text:slips.light,source:'Ihssan Ghanem: Auge und Sehen im Schülerlabor (2014), p. 26, http://thomas-wilhelm.net/arbeiten/LaborAuge.pdf'}
];
const demoQuestions=[
  {id:'quiz',type:'quiz',label:'Choix multiple',title:'Quelles planètes ont des anneaux ?',multi:true,options:['Mars','Saturne','Jupiter','Vénus'],correct:[1,2],why:'Saturne et Jupiter ont des anneaux. Uranus et Neptune possèdent aussi des systèmes d’anneaux.',
   aim:'Vérifie si les anneaux sont connus comme une caractéristique des grandes planètes gazeuses.',insights:['Si Jupiter manque, on ne connaît souvent que les anneaux spectaculaires de Saturne.','Mars ou Vénus indiquent une réponse au hasard : ces planètes rocheuses n’ont pas d’anneaux.']},
  {id:'cloud',type:'wordcloud',label:'Nuage de mots',title:'À quoi vous fait penser l’espace ?',maxEntries:3,repeat:true},
  {id:'gap',type:'gap',label:'Texte à trous',title:'Comment naissent le jour et la nuit ?',text:'Le jour et la nuit se succèdent parce que [la Terre] tourne sur [son axe]. À tout moment, [le Soleil] n’éclaire qu’une moitié.',why:'La Terre tourne sur son axe. Il fait jour du côté du Soleil.',
   aim:'Vérifie si le jour et la nuit sont expliqués par la rotation de la Terre.',insights:['Qui est en mouvement dans leur représentation : la Terre ou le Soleil ?','L’axe est-il compris comme un axe de rotation imaginaire ?'],misconceptions:[slips.geo],sign:'1 → le Soleil'},
  {id:'tf',type:'quiz',tf:true,label:'Vrai / Faux',title:'La Lune brille de sa propre lumière.',options:['Vrai','Faux'],correct:[1],why:'La Lune réfléchit la lumière du Soleil.',
   aim:'Distingue les astres qui émettent leur propre lumière de ceux qui sont éclairés.',insights:['La base des phases de la Lune : on ne peut les expliquer qu’en tenant compte de la lumière du Soleil.'],misconceptions:[slips.moon,'']},
  {id:'estimate',type:'estimate',label:'Estimation',title:'Combien de temps la lumière du Soleil met-elle pour atteindre la Terre ?',min:0,max:30,decimals:1,correct:8.3,unit:'minutes',why:'En moyenne, il lui faut environ 8 minutes et 20 secondes.',
   aim:'Fait comprendre que la lumière met du temps à parcourir de grandes distances.',insights:['Valeurs proches de zéro : la lumière est censée être partout immédiatement.','Valeurs très élevées : la distance est surestimée ou la lumière est jugée plus lente.'],misconceptions:[slips.light],sign:'0–1'},
  {id:'ranking',type:'ranking',quiz:true,label:'Classement',title:'Classez en partant du Soleil.',options:['Mercure','Vénus','Terre','Mars'],why:'En partant du Soleil, on trouve Mercure, Vénus, la Terre et Mars.',correct:[0,1,2,3],
   aim:'Vérifie la structure du système solaire interne.',insights:['Si la Terre est placée en premier, elle est peut-être vue comme le centre.','Si seules des voisines sont inversées, il ne manque souvent que l’ordre.'],misconceptions:[slips.geo],sign:'Terre → Mercure'},
  {id:'match',type:'match',label:'Associer',title:'Quelle lune appartient à quelle planète ?',options:['Titan','Europe','Phobos'],pairs:['Saturne','Jupiter','Mars'],why:'Titan tourne autour de Saturne, Europe autour de Jupiter et Phobos autour de Mars.',
   aim:'Montre que la Terre n’est pas la seule planète à avoir une lune.',insights:['Il s’agit ici de connaissances. Aucune conception erronée n’est associée aux paires inversées.']},
  {id:'group',type:'group',label:'Regrouper',title:'Planète ou étoile ?',options:['Soleil','Vénus','Sirius','Mars'],groups:['Planète','Étoile'],correct:[1,0,1,0],why:'Le Soleil et Sirius sont des étoiles. Vénus et Mars sont des planètes.',
   aim:'Vérifie si le Soleil est reconnu comme une étoile.',insights:['Le Soleil est-il vu comme un cas particulier ?','Vénus comme étoile : dans le ciel, elle ressemble à une étoile brillante.'],misconceptions:[slips.star],sign:'Soleil → Planète'},
  {id:'scale',type:'scale',label:'Échelle',title:'Avec quelle assurance pouvez-vous expliquer le jour et la nuit ?',min:1,max:10,labels:['Pas encore sûr','Très sûr']},
  {id:'open',type:'open',label:'Question ouverte',title:'Que demanderiez-vous à une astronaute ?',maxEntries:20}
];


// Bilder zu den Fragen: website/pics/<id>.svg, eigene Zeichnungen
globalThis.quizeImage=name=>'pics/'+name;
for(const q of demoQuestions)q.image=q.id+'.svg';
const demoResults=new Map();
const demoAnswers=new Map(); // Quizantworten der Runde für das Lernheft, in der Reihenfolge von demoQuestions
let bookSeen=false;
// Pro Abfrage 24 feste Beispiele. Eigene Einsendungen nur einmal hinzufügen.
const classroom={
  scale:[2,3,4,4,5,5,5,6,6,6,6,7,7,7,7,7,8,8,8,8,9,9,9,10],
  wordcloud:'Étoiles Soleil Lune Planètes Fusée Étoiles Mars Soleil Lune Terre Étoiles Saturne Soleil Fusée Étoiles Galaxie Lune Comète Soleil Planètes Étoiles Météore Astronaute Terre'.split(' '),
  open:[
    'Comment dort-on sans pesanteur ?', 'Que voyez-vous par le hublot ?', 'Peut-on pleurer dans l’espace ?',
    'Quel goût a la nourriture ?', 'Que devient une goutte d’eau ?', 'Que ressent-on au décollage ?',
    'Reconnaissez-vous votre maison d’en haut ?', 'Comment vous entraînez-vous dans la station spatiale ?', 'Avez-vous parfois le vertige ?',
    'Combien de fois voyez-vous le Soleil se lever ?', 'Comment vous brossez-vous les dents ?', 'Peut-on écouter de la musique dans l’espace ?',
    'Combien de temps dure le retour ?', 'Combien pèse la combinaison spatiale ?', 'Que faites-vous pendant votre temps libre ?',
    'Comment parlez-vous à votre famille ?', 'Comment l’air arrive-t-il dans la station ?', 'Y a-t-il des plantes là-haut ?',
    'Qu’est-ce qui vous manque de la Terre ?', 'Quel froid fait-il dehors ?', 'Peut-on cuisiner dans l’espace ?',
    'Comment vous lavez-vous les cheveux ?', 'Quel a été votre plus beau moment ?', 'Iriez-vous sur Mars ?'
  ].map(text=>({text}))
};
// 24 simulierte Antworten je Quizfrage, Platz = Person. Beameransicht und Lernheft rechnen mit denselben Antworten.
const several=(...list)=>list.flatMap(([n,value])=>Array(n).fill(value));
const pupils={
  quiz:several([6,[1]],[2,[0,1]],[2,[1,3]],[1,[0,2]],[1,[2,3]],[1,[0]],[11,[1,2]]),
  gap:several([5,[2,1,0]],[3,[0,2,1]],[1,[1,0,2]],[15,[0,1,2]]).map(order=>order.map(i=>gapParse(demoQuestions.find(q=>q.type==='gap').text).words[i])),
  tf:several([3,[1]],[6,[0]],[15,[1]]),
  estimate:[8.3,0.1,5,20,0.5,8,1,3,8.3,12,0,7,8.2,10,2,9,5,15,8,6,10,25,9,14],
  ranking:several([2,[0,1,2,3]],[4,[2,0,1,3]],[5,[0,2,1,3]],[2,[0,1,3,2]],[11,[0,1,2,3]]),
  match:several([9,[0,1,2]],[5,[1,0,2]],[3,[0,2,1]],[2,[2,1,0]],[5,[0,1,2]]),
  group:several([6,[1,0,1,0]],[4,[0,0,1,0]],[3,[1,1,1,0]],[2,[1,0,0,0]],[9,[1,0,1,0]])
};
const solutionOf=q=>q.type==='gap'?gapParse(q.text).words:q.type==='match'?q.pairs.map((_,i)=>i):q.correct;
const isRight=(q,value)=>q.type==='estimate'?Math.abs(value-q.correct)<=.03*(q.max-q.min):String(value)===String(solutionOf(q));
// Eigene Antwort ohne die gemischte Reihenfolge dieser Runde
function plainAnswer(shown,value){
  const q=demoQuestions.find(d=>d.id===shown.id),at=i=>q.options.indexOf(shown.options[i]);
  if(q.type==='quiz')return value.map(at).sort((a,b)=>a-b);
  if(q.type==='ranking')return value.map(at);
  if(q.type==='group')return q.options.map(label=>value[shown.options.indexOf(label)]);
  if(q.type==='match')return value.map(card=>matchOrder(q)[card]);
  return value;
}
function collectDemoPoll({question:q,myAnswer:value,reveal}){
  if(isScored(q)){
    if(reveal&&value!=null)demoAnswers.set(q.id,{value:plainAnswer(q,value),correct:reveal.wasCorrect});
    return;
  }
  const record=demoResults.get(q.id)||{q,values:[]};
  // Die Engine liefert Texte als kumulierte Liste, die Skala als einzelne Stimme.
  if(q.type==='scale')record.values.push(value);
  else record.values=value.slice();
  demoResults.set(q.id,record);
}
function demoPanel({q,values:mine}){
  const values=[...mine,...classroom[q.type]];
  const result={answered:values.length};
  if(q.type==='scale'){
    result.counts=Array(q.max-q.min+1).fill(0);
    for(const n of values)result.counts[n-q.min]++;
    result.avg=values.reduce((sum,n)=>sum+n,0)/values.length;
  }else if(q.type==='wordcloud'){
    const groups=new Map();
    for(const w of values){
      const key=cloudKey(w),entry=groups.get(key)||{w,n:0};
      entry.n++;
      groups.set(key,entry);
    }
    result.words=[...groups.values()].sort((a,b)=>b.n-a.n);
  }else result.entries=values.map(({text},i)=>({k:String(i),t:text}));
  // dieselbe Bühne wie am Beamer: Titel, Karte und Ergebnis im gewählten Design
  const {nodes,viz}=stageContent(q,{});
  const panel=h('div.stage.demo-viz',h('div.st-inner',...nodes));
  applyAccent(panel,state.theme,state.design);
  requestAnimationFrame(()=>{
    if(panel.isConnected)viz.update(result,{showResults:true,preview:true});
  });
  return h('section.demo-result',{'aria-label':q.title},h('div.demo-frame.d-frame',panel)); // Rahmen je Design: style.css
}
function showDemoPoll(q){
  const record=demoResults.get(q.id);
  const more=record.values.length<({scale:Infinity,wordcloud:60,open:q.maxEntries})[q.type];
  const label={wordcloud:'Envoyer d’autres mots',open:'Envoyer une autre réponse',scale:'Voter à nouveau'}[q.type];
  setScreen('poll:'+q.id+':'+record.values.length,()=>shell(
    demoPanel(record),
    h('div.demo-buttons',
      more?h('button.btn.big.demo-more',{onclick:()=>{editing=q.id;screenKey='';render();}},icon('plus'),label):null,
      nextBtn(state.self.step===state.self.steps?'Résultats':'Continuer'))));
}
function showDemoSummary(){
  setScreen('poll-summary',()=>shell(
    h('div.demo-summary',h('div.demo-frame.d-frame.demo-plate',h('h1','Vos sondages'),h('p',state.score+' points de quiz')),
      ...[...demoResults.values()].map(demoPanel),
      h('button.btn.primary.big.demo-end',{onclick:()=>{
        demoResults.clear();
        screenKey='';
        render();
        scrollTo(0,0);
      }},'Continuer vers le carnet d’apprentissage'))));
}
// Lernheft wie nach einer Sitzung: Auswertung und Ansichten stammen aus der Plattform (error-book.js, errBook, error-host.js).
function bookData(){
  const everyone=[...pupils.quiz.keys(),'me'],done=()=>true;
  const session={
    survey:{questions:lessonOrder(),misconceptions:demoSources},
    participants:new Map(everyone.map(id=>[id,{id,name:''}])),
    answers:new Map(demoQuestions.filter(isScored).map(q=>{
      const list=new Map(pupils[q.id].map((value,id)=>[id,{value,correct:isRight(q,value)}]));
      if(demoAnswers.has(q.id))list.set('me',demoAnswers.get(q.id));
      return [q.id,list];
    }))
  };
  const me=session.participants.get('me');
  const own={list:ErrorBook.person(session,me,done,{own:true}),slips:ErrorBook.personSlips(session,me,done)};
  // Übersprungenes zählt im eigenen Heft, aber nicht in der Klasse
  return {own,all:ErrorBook.session(session,(q,p)=>p.id!=='me'||demoAnswers.has(q.id))};
}
function showDemoBook(){
  setScreen('book',()=>{
    const {own,all}=bookData(),count=own.list.reduce((n,g)=>n+g.items.length,0);
    const body=h('div.er-body'),views={
      own:()=>[...count?errFocus(own,{meta:x=>x.none?'sans réponse':''}):[h('p.demo-clean','Tout est juste ! Votre carnet d’apprentissage est vide.')]],
      all:()=>[h('p.er-hint','Voici comment l’enseignant voit toute la classe, sans noms. Ici, il y a 24 réponses simulées et les vôtres. « Questions une par une » en montre l’objectif et la solution.'),
        ...errSum(all.list,all.slips,all.all,'')]
    };
    const show=key=>{
      body.replaceChildren(...views[key]().filter(Boolean));
      const first=body.querySelector('.er details');
      if(first)first.open=true;
    };
    show('own');
    return shell(h('div.demo-summary',
      h('div.demo-frame.d-frame.demo-plate',h('h1','Carnet d’apprentissage'),h('p',count===0?'Aucune question à revoir':count===1?'1 question à revoir':count+' questions à revoir')),
      h('section.demo-book',seg([['own','Vos erreurs'],['all','Toute la classe']],'own',show),body),
      h('button.btn.primary.big.demo-end',{onclick:()=>{
        demoAnswers.clear();
        bookSeen=true;
        screenKey='';
        render();
        scrollTo(0,0);
      }},'Terminer la partie')));
  });
}
function demoFinished(){
  const fin=app.querySelector('.fin');
  if(!fin || fin.querySelector('.demo-again'))return;
  // Ohne Sitzung gibt es keinen Code: „Noch einmal spielen“ ersetzt den Knopf zur Code-Eingabe
  const again=h('button.btn.primary.demo-again',{onclick:()=>location.reload()},'Rejouer');
  const code=fin.querySelector('.btn.primary');
  if(code)code.replaceWith(again);else fin.append(again);
  fin.querySelector('.fin-note')?.remove();
}

// Die auf der Startseite gewählte Aufgabe steht vorn.
function lessonOrder(first=demoQuestions.find(q=>'#'+q.id===location.hash)){
  return first?[first,...demoQuestions.filter(q=>q!==first)]:demoQuestions;
}
(() => {
  const first=demoQuestions.find(q=>'#'+q.id===location.hash);
  const list=lessonOrder(first);
  const lesson={title:'Notre système solaire',theme:'bordeaux',design:DESIGN_LIST.some(d=>d[0]==='comic')?'comic':'heft',
    questions:list.map(q=>({...q,time:0,readTime:0,points:100}))};
  let run=PlayerTest.engine(lesson,{name:'Démo',avatar:{e:0,t:0},change:true});
  me={name:'Démo',code:'000000',pid:'probe',token:''};
  api=async(path,opts={})=>{
    if(!run)throw Error('Cette partie est terminée.');
    const reply=run.call(path,opts.body);
    if(path.endsWith('/answer'))collectDemoPoll(reply.state);
    if(reply.state?.self.done){
      reply.state.self.back=false;
      run.destroy();run=null;
      active=null;
    }
    return reply;
  };
  window.addEventListener('message',e=>{
    if(e.source!==parent || (location.protocol!=='file:' && e.origin!==location.origin) ||
      !DESIGN_LIST.some(d=>d[0]===designKey(e.data?.design)) || !THEME_LIST.some(t=>t[0]===e.data.theme))return;
    lesson.theme=e.data.theme;
    lesson.design=e.data.design;
    state.theme=lesson.theme;state.design=lesson.design;
    applyAccent(document.body,lesson.theme,lesson.design);
    for(const panel of app.querySelectorAll(".demo-viz,.demo-screen"))applyAccent(panel,lesson.theme,lesson.design); skinStatusBar();
  });
  window.addEventListener('pagehide',()=>{demoResults.clear();demoAnswers.clear();run?.destroy();run=null;state=active=me=null;app.replaceChildren()});
  state=run.state();
  render();
})();



function presenterResults(q,st){
  const mine=st.myAnswer,correct=st.reveal.correct;
  const result={answered:25};
  if(q.type==='quiz'){
    const source=demoQuestions.find(d=>d.id===q.id).options;
    result.counts=q.options.map((label,i)=>pupils[q.id].filter(v=>v.includes(source.indexOf(label))).length+Number(mine.includes(i)));
  }else if(q.type==='estimate'){
    const values=[...pupils.estimate,mine].sort((a,b)=>a-b);
    result.bins=Array(20).fill(0);
    for(const n of values)result.bins[Math.min(19,Math.floor(20*(n-q.min)/(q.max-q.min)))]++;
    result.avg=values.reduce((sum,n)=>sum+n,0)/values.length;
    result.median=values[12];
  }else if(q.type==='ranking'){
    // Richtige Position je Option, auch nach dem Mischen.
    result.hits=q.options.map((_,i)=>{
      const place=correct.indexOf(i);
      return pupils.ranking.filter(v=>v[place]===place).length+Number(mine.indexOf(i)===place);
    });
  }else{
    const original=demoQuestions.find(d=>d.id===q.id),right=solutionOf(original);
    result[q.type==='gap'?'gaps':'hits']=correct.map((value,i)=>{
      const source=q.type==='group'?original.options.indexOf(q.options[i]):i;
      return pupils[q.id].filter(v=>v[source]===right[source]).length+Number(mine[i]===value);
    });
  }
  return result;
}

// Genau wie im Editor, aber mit der Antwortreihenfolge dieser Demo-Runde.
function showPresenter(st){
  if(app.querySelector('.demo-presenter') || !app.querySelector('.reveal'))return;
  const original=demoQuestions.find(q=>q.id===st.question.id);
  if(!original||!isScored(original))return;
  const q={...original};
  if(['quiz','ranking','group'].includes(q.type)){
    q.options=st.question.options;
    q.correct=st.reveal.correct;
  }
  const stage=h('div.stage.demo-screen');
  applyAccent(stage,st.theme,st.design);
  const c=stageContent(q,{animate:true});
  stage.append(h('div.st-inner',...c.nodes));
  const next=app.querySelector('.reveal-next');
  next.classList.add('primary'); // neben der Bühne statt auf Grün oder Rot: Hauptknopf im gewählten Design
  const toggle=h('button.btn',{type:'button','aria-expanded':'false'},'Agrandir');
  const area=h('section.demo-presenter',{'aria-label':'Presenter-Ansicht'},
    h('div.demo-head',h('strong','Vue du vidéoprojecteur'),toggle),stage,
    next);
  function expand(value){
    area.classList.toggle('expanded',value);
    toggle.setAttribute('aria-expanded',String(value));
    toggle.textContent=value?'Réduire':'Agrandir';
    app.querySelector('.reveal').inert=value;
  }
  toggle.onclick=()=>expand(!area.classList.contains('expanded'));
  area.onkeydown=e=>{if(e.key==='Escape')expand(false)};
  app.append(area);
  const res=presenterResults(q,st);
  const update=phase=>c.viz.update(res,{phase,showResults:true,preview:lessMotion()});
  requestAnimationFrame(()=>{
    if(!stage.isConnected)return;
    if(lessMotion())return update('closed');
    update('open');
    setTimeout(()=>{if(stage.isConnected)update('closed')},650);
  });
}


