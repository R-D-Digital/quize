/* Fehlvorstellungen für das Fehlerheft, jede in der Quelle nachgelesen. Ohne Beleg bleibt eine Aufgabe ohne Fehlvorstellung.
 * Zweck (aim) und Erkenntnisse (insights) stehen bei den Fragen, Zeichen (sign) wie in slip-signs.js der Plattform. */
const slips={
  geo:'Die Sonne kreist um die Erde.',
  moon:'Der Mond leuchtet selbst wie ein Stern.',
  star:'Die Sonne ist kein Stern.',
  light:'Licht braucht keine Zeit, um sich auszubreiten.'
};
const lisanti='https://cms.zdv.uni-mainz.de/fb08-schule-physik/wp-content/uploads/sites/262/2024/07/Handreichung_Doris_Lisanti.pdf';
const demoSources=[
  {text:slips.geo,source:'Doris Lisanti: Astronomie in der Orientierungsstufe – Schülervorstellungen, S. 13 und 32, '+lisanti},
  {text:slips.moon,source:'Doris Lisanti: Astronomie in der Orientierungsstufe – Schülervorstellungen, S. 20, '+lisanti},
  {text:slips.star,source:'Doris Lisanti: Astronomie in der Orientierungsstufe – Schülervorstellungen, S. 18, '+lisanti},
  {text:slips.light,source:'Ihssan Ghanem: Auge und Sehen im Schülerlabor (2014), S. 26, http://thomas-wilhelm.net/arbeiten/LaborAuge.pdf'}
];
const demoQuestions=[
  {id:'quiz',type:'quiz',label:'Multiple Choice',title:'Welche Planeten haben Ringe?',multi:true,options:['Mars','Saturn','Jupiter','Venus'],correct:[1,2],why:'Saturn und Jupiter haben Ringe. Auch Uranus und Neptun besitzen Ringsysteme.',
   aim:'Prüft, ob Ringe als Merkmal der großen Gasplaneten bekannt sind.',insights:['Fehlt Jupiter, ist oft nur der auffällige Ring des Saturn bekannt.','Mars oder Venus deuten auf Raten hin: Gesteinsplaneten haben keine Ringe.']},
  {id:'cloud',type:'wordcloud',label:'Wortwolke',title:'Was fällt dir zum Weltall ein?',maxEntries:3,repeat:true},
  {id:'gap',type:'gap',label:'Lückentext',title:'Wie entstehen Tag und Nacht?',text:'Tag und Nacht entstehen, weil sich die [Erde] um ihre [Achse] dreht. Die [Sonne] beleuchtet immer nur eine Hälfte.',why:'Die Erde dreht sich um ihre Achse. Auf der Sonnenseite ist Tag.',
   aim:'Prüft, ob Tag und Nacht mit der Drehung der Erde erklärt werden.',insights:['Bewegt sich in der Vorstellung die Erde oder die Sonne?','Wird die Achse als gedachte Drehachse verstanden?'],misconceptions:[slips.geo],sign:'1 → Sonne'},
  {id:'tf',type:'quiz',tf:true,label:'Wahr / Falsch',title:'Der Mond leuchtet aus eigener Kraft.',options:['Wahr','Falsch'],correct:[1],why:'Der Mond reflektiert das Licht der Sonne.',
   aim:'Unterscheidet selbstleuchtende und beleuchtete Himmelskörper.',insights:['Grundlage für die Mondphasen: Nur wer das Sonnenlicht mitdenkt, kann sie erklären.'],misconceptions:[slips.moon,'']},
  {id:'estimate',type:'estimate',label:'Schätzfrage',title:'Wie lange braucht das Sonnenlicht bis zur Erde?',min:0,max:30,decimals:1,correct:8.3,unit:'Minuten',why:'Im Mittel sind es etwa 8 Minuten und 20 Sekunden.',
   aim:'Macht erfahrbar, dass Licht für große Strecken Zeit braucht.',insights:['Werte nahe null: Licht gilt als sofort überall.','Sehr hohe Werte: Die Entfernung wird überschätzt oder das Licht für langsamer gehalten.'],misconceptions:[slips.light],sign:'0–1'},
  {id:'ranking',type:'ranking',quiz:true,label:'Ranking',title:'Sortiere von der Sonne aus nach außen.',options:['Merkur','Venus','Erde','Mars'],why:'Von der Sonne aus folgen Merkur, Venus, Erde und Mars.',correct:[0,1,2,3],
   aim:'Prüft den Aufbau des inneren Sonnensystems.',insights:['Steht die Erde ganz innen, wird sie vielleicht als Mittelpunkt gedacht.','Sind nur Nachbarn vertauscht, fehlt meist nur die Reihenfolge.'],misconceptions:[slips.geo],sign:'Erde → Merkur'},
  {id:'match',type:'match',label:'Zuordnen',title:'Welcher Mond gehört zu welchem Planeten?',options:['Titan','Europa','Phobos'],pairs:['Saturn','Jupiter','Mars'],why:'Titan umkreist Saturn, Europa den Jupiter und Phobos den Mars.',
   aim:'Zeigt, dass nicht nur die Erde einen Mond hat.',insights:['Hier geht es um Wissen. Zu vertauschten Paaren ist keine Fehlvorstellung hinterlegt.']},
  {id:'group',type:'group',label:'Gruppieren',title:'Planet oder Stern?',options:['Sonne','Venus','Sirius','Mars'],groups:['Planet','Stern'],correct:[1,0,1,0],why:'Sonne und Sirius sind Sterne. Venus und Mars sind Planeten.',
   aim:'Prüft, ob die Sonne als Stern erkannt wird.',insights:['Wird die Sonne als Sonderfall gesehen?','Venus als Stern: Am Himmel sieht sie wie ein heller Stern aus.'],misconceptions:[slips.star],sign:'Sonne → Planet'},
  {id:'scale',type:'scale',label:'Skala',title:'Wie sicher kannst du Tag und Nacht erklären?',min:1,max:10,labels:['Noch unsicher','Sehr sicher']},
  {id:'open',type:'open',label:'Offene Frage',title:'Was würdest du eine Astronautin fragen?',maxEntries:20}
];


// Bilder zu den Fragen: website/pics/<id>.svg, eigene Zeichnungen
globalThis.quizeImage=name=>'pics/'+name;
for(const q of demoQuestions)q.image=q.id+'.svg';
const demoResults=new Map();
const demoAnswers=new Map(); // Quizantworten der Runde für das Fehlerheft, in der Reihenfolge von demoQuestions
let bookSeen=false;
// Pro Abfrage 24 feste Beispiele. Eigene Einsendungen nur einmal hinzufügen.
const classroom={
  scale:[2,3,4,4,5,5,5,6,6,6,6,7,7,7,7,7,8,8,8,8,9,9,9,10],
  wordcloud:'Sterne Sonne Mond Planeten Rakete Sterne Mars Sonne Mond Erde Sterne Saturn Sonne Rakete Sterne Galaxie Mond Komet Sonne Planeten Sterne Milchstraße Astronautin Erde'.split(' '),
  open:[
    'Wie schläft man ohne Schwerkraft?', 'Was siehst du aus dem Fenster?', 'Kann man im All weinen?',
    'Wie schmeckt das Essen?', 'Was passiert mit einem Wassertropfen?', 'Wie fühlt sich der Start an?',
    'Kannst du dein Zuhause von oben erkennen?', 'Wie trainierst du auf der Raumstation?', 'Wird dir manchmal schwindelig?',
    'Wie oft siehst du die Sonne aufgehen?', 'Wie putzt du dir die Zähne?', 'Kannst du im All Musik hören?',
    'Wie lange dauert der Rückflug?', 'Wie schwer ist der Raumanzug?', 'Was machst du in deiner Freizeit?',
    'Wie redest du mit deiner Familie?', 'Wie kommt die Luft in die Station?', 'Gibt es dort Pflanzen?',
    'Was vermisst du von der Erde?', 'Wie kalt ist es draußen?', 'Kann man im All kochen?',
    'Wie wäscht du deine Haare?', 'Was war dein schönster Moment?', 'Würdest du zum Mars fliegen?'
  ].map(text=>({text}))
};
// 24 simulierte Antworten je Quizfrage, Platz = Person. Beameransicht und Fehlerheft rechnen mit denselben Antworten.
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
  const label={wordcloud:'Weitere Begriffe senden',open:'Weitere Antwort senden',scale:'Weitere Stimme abgeben'}[q.type];
  setScreen('poll:'+q.id+':'+record.values.length,()=>shell(
    demoPanel(record),
    h('div.demo-buttons',
      more?h('button.btn.big.demo-more',{onclick:()=>{editing=q.id;screenKey='';render();}},icon('plus'),label):null,
      nextBtn(state.self.step===state.self.steps?'Ergebnisse':'Weiter'))));
}
function showDemoSummary(){
  setScreen('poll-summary',()=>shell(
    h('div.demo-summary',h('div.demo-frame.d-frame.demo-plate',h('h1','Deine Abfragen'),h('p',state.score+' Quizpunkte')),
      ...[...demoResults.values()].map(demoPanel),
      h('button.btn.primary.big.demo-end',{onclick:()=>{
        demoResults.clear();
        screenKey='';
        render();
        scrollTo(0,0);
      }},'Weiter zum Fehlerheft'))));
}
// Fehlerheft wie nach einer Sitzung: Auswertung und Ansichten stammen aus der Plattform (error-book.js, errBook, error-host.js).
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
      own:()=>[...count?errFocus(own,{meta:x=>x.none?'nicht beantwortet':''}):[h('p.demo-clean','Alles richtig! Dein Fehlerheft ist leer.')]],
      all:()=>[h('p.er-hint','So sieht die Lehrkraft die ganze Klasse, ohne Namen. Hier sind es 24 simulierte Antworten und deine. Unter „Einzelne Fragen“ stehen Zweck und Lösung.'),
        ...errSum(all.list,all.slips,all.all,'')]
    };
    const show=key=>{
      body.replaceChildren(...views[key]().filter(Boolean));
      const first=body.querySelector('.er details');
      if(first)first.open=true;
    };
    show('own');
    return shell(h('div.demo-summary',
      h('div.demo-frame.d-frame.demo-plate',h('h1','Fehlerheft'),h('p',count===0?'Keine offenen Fragen':count===1?'1 offene Frage':count+' offene Fragen')),
      h('section.demo-book',seg([['own','Deine Fehler'],['all','Ganze Klasse']],'own',show),body),
      h('button.btn.primary.big.demo-end',{onclick:()=>{
        demoAnswers.clear();
        bookSeen=true;
        screenKey='';
        render();
        scrollTo(0,0);
      }},'Runde abschließen')));
  });
}
function demoFinished(){
  const fin=app.querySelector('.fin');
  if(!fin || fin.querySelector('.demo-again'))return;
  // Ohne Sitzung gibt es keinen Code: „Noch einmal spielen“ ersetzt den Knopf zur Code-Eingabe
  const again=h('button.btn.primary.demo-again',{onclick:()=>location.reload()},'Noch einmal spielen');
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
  const lesson={title:'Unser Sonnensystem',theme:'bordeaux',design:DESIGN_LIST.some(d=>d[0]==='comic')?'comic':'heft',
    questions:list.map(q=>({...q,time:0,readTime:0,points:100}))};
  let run=PlayerTest.engine(lesson,{name:'Demo',avatar:{e:0,t:0},change:true});
  me={name:'Demo',code:'000000',pid:'probe',token:''};
  api=async(path,opts={})=>{
    if(!run)throw Error('Diese Runde ist beendet.');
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
  const toggle=h('button.btn',{type:'button','aria-expanded':'false'},'Vergrößern');
  const area=h('section.demo-presenter',{'aria-label':'Presenter-Ansicht'},
    h('div.demo-head',h('strong','Beameransicht'),toggle),stage,
    next);
  function expand(value){
    area.classList.toggle('expanded',value);
    toggle.setAttribute('aria-expanded',String(value));
    toggle.textContent=value?'Verkleinern':'Vergrößern';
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


