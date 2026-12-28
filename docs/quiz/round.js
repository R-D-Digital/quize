const demoQuestions=[
  {id:'quiz',type:'quiz',label:'Multiple Choice',title:'Welche Planeten haben Ringe?',multi:true,options:['Mars','Saturn','Jupiter','Venus'],correct:[1,2],why:'Saturn und Jupiter haben Ringe. Auch Uranus und Neptun besitzen Ringsysteme.'},
  {id:'cloud',type:'wordcloud',label:'Wortwolke',title:'Was fällt dir zum Weltall ein?',maxEntries:3,repeat:true},
  {id:'gap',type:'gap',label:'Lückentext',title:'Wie entstehen Tag und Nacht?',text:'Die [Erde] dreht sich um ihre [Achse]. Auf der Seite, die der Sonne zugewandt ist, ist [Tag].',why:'Die Erde dreht sich um ihre Achse. Auf der Sonnenseite ist Tag.'},
  {id:'tf',type:'quiz',tf:true,label:'Wahr / Falsch',title:'Der Mond leuchtet aus eigener Kraft.',options:['Wahr','Falsch'],correct:[1],why:'Der Mond reflektiert das Licht der Sonne.'},
  {id:'estimate',type:'estimate',label:'Schätzfrage',title:'Wie lange braucht das Sonnenlicht bis zur Erde?',min:0,max:30,decimals:1,correct:8.3,unit:'Minuten',why:'Im Mittel sind es etwa 8 Minuten und 20 Sekunden.'},
  {id:'ranking',type:'ranking',quiz:true,label:'Ranking',title:'Sortiere von der Sonne aus nach außen.',options:['Merkur','Venus','Erde','Mars'],why:'Von der Sonne aus folgen Merkur, Venus, Erde und Mars.'},
  {id:'match',type:'match',label:'Zuordnen',title:'Welcher Mond gehört zu welchem Planeten?',options:['Titan','Europa','Phobos'],pairs:['Saturn','Jupiter','Mars'],why:'Titan umkreist Saturn, Europa den Jupiter und Phobos den Mars.'},
  {id:'group',type:'group',label:'Gruppieren',title:'Planet oder Stern?',options:['Sonne','Venus','Sirius','Mars'],groups:['Planet','Stern'],correct:[1,0,1,0],why:'Sonne und Sirius sind Sterne. Venus und Mars sind Planeten.'},
  {id:'scale',type:'scale',label:'Skala',title:'Wie sicher kannst du Tag und Nacht erklären?',min:1,max:10,labels:['Noch unsicher','Sehr sicher']},
  {id:'open',type:'open',label:'Offene Frage',title:'Was würdest du eine Astronautin fragen?',maxEntries:20}
];


const demoResults=new Map();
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
function collectDemoPoll({question:q,myAnswer:value}){
  if(isScored(q))return;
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
      }},'Runde abschließen'))));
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

(() => {
  const first=demoQuestions.find(q=>'#'+q.id===location.hash);
  const list=first?[first,...demoQuestions.filter(q=>q!==first)]:demoQuestions;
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
      ![...DESIGN_LIST,...GROUNDS].some(d=>d[0]===e.data?.design) || !THEME_LIST.some(t=>t[0]===e.data.theme))return;
    lesson.theme=e.data.theme;
    lesson.design=e.data.design;
    state.theme=lesson.theme;state.design=lesson.design;
    applyAccent(document.body,lesson.theme,lesson.design);
    for(const panel of app.querySelectorAll(".demo-viz,.demo-screen"))applyAccent(panel,lesson.theme,lesson.design); skinStatusBar();
  });
  window.addEventListener('pagehide',()=>{demoResults.clear();run?.destroy();run=null;state=active=me=null;app.replaceChildren()});
  state=run.state();
  render();
})();



function presenterResults(q,st){
  const mine=st.myAnswer,correct=st.reveal.correct;
  const result={answered:25};
  if(q.type==='quiz'){
    const votes={quiz:[4,21,13,3],tf:[6,18]}[q.id], source=demoQuestions.find(d=>d.id===q.id).options;
    result.counts=q.options.map((label,i)=>votes[source.indexOf(label)]+Number(mine.includes(i)));
  }else if(q.type==='estimate'){
    const values=[1,2,3,4,5,5,6,6,7,7.5,8,8,8.2,8.3,8.3,9,9,10,10,12,14,15,20,25,mine].sort((a,b)=>a-b);
    result.bins=Array(20).fill(0);
    for(const n of values)result.bins[Math.min(19,Math.floor(20*(n-q.min)/(q.max-q.min)))]++;
    result.avg=values.reduce((sum,n)=>sum+n,0)/values.length;
    result.median=values[12];
  }else if(q.type==='ranking'){
    // Richtige Position je Option, auch nach dem Mischen.
    result.hits=q.options.map((_,i)=>[21,16,15,20][correct.indexOf(i)]+Number(mine.indexOf(i)===correct.indexOf(i)));
  }else{
    const hits={gap:[23,17,21],match:[19,16,15],group:[22,20,16,21]}[q.type];
    result[q.type==='gap'?'gaps':'hits']=correct.map((value,i)=>{
      const source=q.type==='group'?demoQuestions.find(d=>d.id===q.id).options.indexOf(q.options[i]):i;
      return hits[source]+Number(mine[i]===value);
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


