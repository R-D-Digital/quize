/* Fehlvorstellungen für das Lernheft, jede in der Quelle nachgelesen. Ohne Beleg bleibt eine Aufgabe ohne Fehlvorstellung.
 * Zweck (aim) und Erkenntnisse (insights) stehen bei den Fragen, Zeichen (sign) wie in slip-signs.js der Plattform. */
const slips={
  geo:'El Sol gira alrededor de la Tierra.',
  moon:'La Luna brilla por sí misma, como una estrella.',
  star:'El Sol no es una estrella.',
  light:'La luz no necesita tiempo para propagarse.'
};
const lisanti='https://cms.zdv.uni-mainz.de/fb08-schule-physik/wp-content/uploads/sites/262/2024/07/Handreichung_Doris_Lisanti.pdf';
const demoSources=[
  {text:slips.geo,source:'Doris Lisanti: Astronomie in der Orientierungsstufe – Schülervorstellungen, págs. 13 y 32, '+lisanti},
  {text:slips.moon,source:'Doris Lisanti: Astronomie in der Orientierungsstufe – Schülervorstellungen, pág. 20, '+lisanti},
  {text:slips.star,source:'Doris Lisanti: Astronomie in der Orientierungsstufe – Schülervorstellungen, pág. 18, '+lisanti},
  {text:slips.light,source:'Ihssan Ghanem: Auge und Sehen im Schülerlabor (2014), pág. 26, http://thomas-wilhelm.net/arbeiten/LaborAuge.pdf'}
];
const demoQuestions=[
  {id:'quiz',type:'quiz',label:'Opción múltiple',title:'¿Qué planetas tienen anillos?',multi:true,options:['Marte','Saturno','Júpiter','Venus'],correct:[1,2],why:'Saturno y Júpiter tienen anillos. Urano y Neptuno también tienen sistemas de anillos.',
   aim:'Comprueba si se sabe que los anillos son propios de los grandes planetas gaseosos.',insights:['Si falta Júpiter, a menudo solo se conocen los llamativos anillos de Saturno.','Marte o Venus apuntan a una respuesta al azar: estos planetas rocosos no tienen anillos.']},
  {id:'cloud',type:'wordcloud',label:'Nube de palabras',title:'¿Qué se te ocurre al pensar en el espacio?',maxEntries:3,repeat:true},
  {id:'gap',type:'gap',label:'Texto con huecos',title:'¿Cómo se producen el día y la noche?',text:'El día y la noche se suceden porque [la Tierra] gira sobre [su eje]. En cada momento, [el Sol] ilumina solo una mitad.',why:'La Tierra gira sobre su eje. En el lado del Sol es de día.',
   aim:'Comprueba si el día y la noche se explican por la rotación de la Tierra.',insights:['¿Qué se mueve en su idea: la Tierra o el Sol?','¿Se entiende el eje como un eje de rotación imaginario?'],misconceptions:[slips.geo],sign:'1 → el Sol'},
  {id:'tf',type:'quiz',tf:true,label:'Verdadero / Falso',title:'La Luna brilla con luz propia.',options:['Verdadero','Falso'],correct:[1],why:'La Luna refleja la luz del Sol.',
   aim:'Distingue los astros con luz propia de los que son iluminados.',insights:['La base de las fases lunares: solo se pueden explicar si se tiene en cuenta la luz del Sol.'],misconceptions:[slips.moon,'']},
  {id:'estimate',type:'estimate',label:'Estimación',title:'¿Cuánto tarda la luz del Sol en llegar a la Tierra?',min:0,max:30,decimals:1,correct:8.3,unit:'minutos',why:'De media son unos 8 minutos y 20 segundos.',
   aim:'Muestra que la luz necesita tiempo para recorrer grandes distancias.',insights:['Valores cercanos a cero: se cree que la luz está en todas partes al instante.','Valores muy altos: se sobrestima la distancia o se cree que la luz es más lenta.'],misconceptions:[slips.light],sign:'0–1'},
  {id:'ranking',type:'ranking',quiz:true,label:'Ranking',title:'Ordena desde el Sol hacia fuera.',options:['Mercurio','Venus','Tierra','Marte'],why:'Desde el Sol siguen Mercurio, Venus, la Tierra y Marte.',correct:[0,1,2,3],
   aim:'Comprueba la estructura del sistema solar interior.',insights:['Si la Tierra está en primer lugar, quizá se vea como el centro.','Si solo se intercambian vecinos, normalmente solo falta el orden.'],misconceptions:[slips.geo],sign:'Tierra → Mercurio'},
  {id:'match',type:'match',label:'Emparejar',title:'¿Qué luna pertenece a cada planeta?',options:['Titán','Europa','Fobos'],pairs:['Saturno','Júpiter','Marte'],why:'Titán gira alrededor de Saturno, Europa de Júpiter y Fobos de Marte.',
   aim:'Muestra que la Tierra no es el único planeta con luna.',insights:['Aquí se trata de conocimientos. No hay ninguna idea errónea asignada a las parejas intercambiadas.']},
  {id:'group',type:'group',label:'Agrupar',title:'¿Planeta o estrella?',options:['Sol','Venus','Sirio','Marte'],groups:['Planeta','Estrella'],correct:[1,0,1,0],why:'El Sol y Sirio son estrellas. Venus y Marte son planetas.',
   aim:'Comprueba si se reconoce el Sol como una estrella.',insights:['¿Se ve el Sol como un caso especial?','Venus como estrella: en el cielo parece una estrella brillante.'],misconceptions:[slips.star],sign:'Sol → Planeta'},
  {id:'scale',type:'scale',label:'Escala',title:'¿Con qué seguridad puedes explicar el día y la noche?',min:1,max:10,labels:['Con dudas todavía','Con mucha seguridad']},
  {id:'open',type:'open',label:'Pregunta abierta',title:'¿Qué le preguntarías a una astronauta?',maxEntries:20}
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
      }},'Ir al cuaderno de aprendizaje'))));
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
      own:()=>[...count?errFocus(own,{meta:x=>x.none?'sin responder':''}):[h('p.demo-clean','¡Todo correcto! Tu cuaderno de aprendizaje está vacío.')]],
      all:()=>[h('p.er-hint','Así ve el docente a toda la clase, sin nombres. Aquí son 24 respuestas simuladas y las tuyas. En «Preguntas una a una» verás su finalidad y la solución.'),
        ...errSum(all.list,all.slips,all.all,'')]
    };
    const show=key=>{
      body.replaceChildren(...views[key]().filter(Boolean));
      const first=body.querySelector('.er details');
      if(first)first.open=true;
    };
    show('own');
    return shell(h('div.demo-summary',
      h('div.demo-frame.d-frame.demo-plate',h('h1','Cuaderno de aprendizaje'),h('p',count===0?'Ninguna pregunta pendiente':count===1?'1 pregunta pendiente':count+' preguntas pendientes')),
      h('section.demo-book',seg([['own','Tus errores'],['all','Toda la clase']],'own',show),body),
      h('button.btn.primary.big.demo-end',{onclick:()=>{
        demoAnswers.clear();
        bookSeen=true;
        screenKey='';
        render();
        scrollTo(0,0);
      }},'Terminar la ronda')));
  });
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

// Die auf der Startseite gewählte Aufgabe steht vorn.
function lessonOrder(first=demoQuestions.find(q=>'#'+q.id===location.hash)){
  return first?[first,...demoQuestions.filter(q=>q!==first)]:demoQuestions;
}
(() => {
  const first=demoQuestions.find(q=>'#'+q.id===location.hash);
  const list=lessonOrder(first);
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


