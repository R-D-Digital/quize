const demoQuestions=[
  {id:'quiz',type:'quiz',label:'Opción múltiple',title:'¿Qué planetas tienen anillos?',multi:true,options:['Marte','Saturno','Júpiter','Venus'],correct:[1,2],why:'Saturno y Júpiter tienen anillos. Urano y Neptuno también tienen sistemas de anillos.'},
  {id:'cloud',type:'wordcloud',label:'Nube de palabras',title:'¿Qué se te ocurre al pensar en el espacio?',maxEntries:3,repeat:true},
  {id:'gap',type:'gap',label:'Texto con huecos',title:'¿Cómo se producen el día y la noche?',text:'La [Tierra] gira sobre su [eje]. En el lado orientado al Sol es de [día].',why:'La Tierra gira sobre su eje. En el lado del Sol es de día.'},
  {id:'tf',type:'quiz',tf:true,label:'Verdadero / Falso',title:'La Luna brilla con luz propia.',options:['Verdadero','Falso'],correct:[1],why:'La Luna refleja la luz del Sol.'},
  {id:'estimate',type:'estimate',label:'Estimación',title:'¿Cuánto tarda la luz del Sol en llegar a la Tierra?',min:0,max:30,decimals:1,correct:8.3,unit:'minutos',why:'De media son unos 8 minutos y 20 segundos.'},
  {id:'ranking',type:'ranking',quiz:true,label:'Ranking',title:'Ordena desde el Sol hacia fuera.',options:['Mercurio','Venus','Tierra','Marte'],why:'Desde el Sol siguen Mercurio, Venus, la Tierra y Marte.'},
  {id:'match',type:'match',label:'Emparejar',title:'¿Qué luna pertenece a cada planeta?',options:['Titán','Europa','Fobos'],pairs:['Saturno','Júpiter','Marte'],why:'Titán gira alrededor de Saturno, Europa de Júpiter y Fobos de Marte.'},
  {id:'group',type:'group',label:'Agrupar',title:'¿Planeta o estrella?',options:['Sol','Venus','Sirio','Marte'],groups:['Planeta','Estrella'],correct:[1,0,1,0],why:'El Sol y Sirio son estrellas. Venus y Marte son planetas.'},
  {id:'scale',type:'scale',label:'Escala',title:'¿Con qué seguridad puedes explicar el día y la noche?',min:1,max:10,labels:['Con dudas todavía','Con mucha seguridad']},
  {id:'open',type:'open',label:'Pregunta abierta',title:'¿Qué le preguntarías a una astronauta?',maxEntries:20}
];


const demoResults=new Map();
// Pro Abfrage 24 feste Beispiele. Eigene Einsendungen nur einmal hinzufügen.
const classroom={
  scale:[2,3,4,4,5,5,5,6,6,6,6,7,7,7,7,7,8,8,8,8,9,9,9,10],
  wordcloud:'Estrellas Sol Luna Planetas Cohete Estrellas Marte Sol Luna Tierra Estrellas Saturno Sol Cohete Estrellas Galaxia Luna Cometa Sol Planetas Estrellas Meteorito Astronauta Tierra'.split(' '),
  open:[
    '¿Cómo se duerme sin gravedad?', '¿Qué ves por la ventana?', '¿Se puede llorar en el espacio?',
    '¿A qué sabe la comida?', '¿Qué le pasa a una gota de agua?', '¿Qué se siente en el despegue?',
    '¿Puedes ver tu casa desde arriba?', '¿Cómo entrenas en la estación espacial?', '¿Te mareas a veces?',
    '¿Cuántas veces ves salir el Sol?', '¿Cómo te lavas los dientes?', '¿Puedes escuchar música en el espacio?',
    '¿Cuánto dura el vuelo de vuelta?', '¿Cuánto pesa el traje espacial?', '¿Qué haces en tu tiempo libre?',
    '¿Cómo hablas con tu familia?', '¿Cómo llega el aire a la estación?', '¿Hay plantas allí?',
    '¿Qué echas de menos de la Tierra?', '¿Qué frío hace fuera?', '¿Se puede cocinar en el espacio?',
    '¿Cómo te lavas el pelo?', '¿Cuál fue tu mejor momento?', '¿Viajarías a Marte?'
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
  const label={wordcloud:'Enviar más palabras',open:'Enviar otra respuesta',scale:'Votar otra vez'}[q.type];
  setScreen('poll:'+q.id+':'+record.values.length,()=>shell(
    demoPanel(record),
    h('div.demo-buttons',
      more?h('button.btn.big.demo-more',{onclick:()=>{editing=q.id;screenKey='';render();}},icon('plus'),label):null,
      nextBtn(state.self.step===state.self.steps?'Resultados':'Siguiente'))));
}
function showDemoSummary(){
  setScreen('poll-summary',()=>shell(
    h('div.demo-summary',h('div.demo-frame.d-frame.demo-plate',h('h1','Tus encuestas'),h('p',state.score+' puntos')),
      ...[...demoResults.values()].map(demoPanel),
      h('button.btn.primary.big.demo-end',{onclick:()=>{
        demoResults.clear();
        screenKey='';
        render();
        scrollTo(0,0);
      }},'Terminar la ronda'))));
}
function demoFinished(){
  const fin=app.querySelector('.fin');
  if(!fin || fin.querySelector('.demo-again'))return;
  // Ohne Sitzung gibt es keinen Code: „Noch einmal spielen“ ersetzt den Knopf zur Code-Eingabe
  const again=h('button.btn.primary.demo-again',{onclick:()=>location.reload()},'Jugar otra vez');
  const code=fin.querySelector('.btn.primary');
  if(code)code.replaceWith(again);else fin.append(again);
  fin.querySelector('.fin-note')?.remove();
}

(() => {
  const first=demoQuestions.find(q=>'#'+q.id===location.hash);
  const list=first?[first,...demoQuestions.filter(q=>q!==first)]:demoQuestions;
  const lesson={title:'Nuestro sistema solar',theme:'bordeaux',design:DESIGN_LIST.some(d=>d[0]==='comic')?'comic':'heft',
    questions:list.map(q=>({...q,time:0,readTime:0,points:100}))};
  let run=PlayerTest.engine(lesson,{name:'Demo',avatar:{e:0,t:0},change:true});
  me={name:'Demo',code:'000000',pid:'probe',token:''};
  api=async(path,opts={})=>{
    if(!run)throw Error('Esta ronda ha terminado.');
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
  const toggle=h('button.btn',{type:'button','aria-expanded':'false'},'Ampliar');
  const area=h('section.demo-presenter',{'aria-label':'Presenter-Ansicht'},
    h('div.demo-head',h('strong','Vista del proyector'),toggle),stage,
    next);
  function expand(value){
    area.classList.toggle('expanded',value);
    toggle.setAttribute('aria-expanded',String(value));
    toggle.textContent=value?'Reducir':'Ampliar';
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


