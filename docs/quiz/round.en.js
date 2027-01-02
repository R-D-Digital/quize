/* Fehlvorstellungen für das Lernheft, jede in der Quelle nachgelesen. Ohne Beleg bleibt eine Aufgabe ohne Fehlvorstellung.
 * Zweck (aim) und Erkenntnisse (insights) stehen bei den Fragen, Zeichen (sign) wie in slip-signs.js der Plattform. */
const slips={
  geo:'The Sun moves around the Earth.',
  moon:'The Moon shines by itself like a star.',
  star:'The Sun is not a star.',
  light:'Light needs no time to travel.'
};
const lisanti='https://cms.zdv.uni-mainz.de/fb08-schule-physik/wp-content/uploads/sites/262/2024/07/Handreichung_Doris_Lisanti.pdf';
const demoSources=[
  {text:slips.geo,source:'Doris Lisanti: Astronomie in der Orientierungsstufe – Schülervorstellungen, pp. 13 and 32, '+lisanti},
  {text:slips.moon,source:'Doris Lisanti: Astronomie in der Orientierungsstufe – Schülervorstellungen, p. 20, '+lisanti},
  {text:slips.star,source:'Doris Lisanti: Astronomie in der Orientierungsstufe – Schülervorstellungen, p. 18, '+lisanti},
  {text:slips.light,source:'Ihssan Ghanem: Auge und Sehen im Schülerlabor (2014), p. 26, http://thomas-wilhelm.net/arbeiten/LaborAuge.pdf'}
];
const demoQuestions=[
  {id:'quiz',type:'quiz',label:'Multiple choice',title:'Which planets have rings?',multi:true,options:['Mars','Saturn','Jupiter','Venus'],correct:[1,2],why:'Saturn and Jupiter have rings. Uranus and Neptune have ring systems too.',
   aim:'Checks whether rings are known as a feature of the giant gas planets.',insights:['If Jupiter is missing, often only Saturn’s striking rings are known.','Mars or Venus suggests guessing: these rocky planets have no rings.']},
  {id:'cloud',type:'wordcloud',label:'Word cloud',title:'What comes to mind when you think of space?',maxEntries:3,repeat:true},
  {id:'gap',type:'gap',label:'Gap text',title:'What causes day and night?',text:'We have day and night because the [Earth] rotates on its [axis]. The [Sun] only ever lights up one half.',why:'The Earth rotates on its axis. It is day on the side facing the Sun.',
   aim:'Checks whether day and night are explained by the Earth’s rotation.',insights:['Is it the Earth or the Sun that is thought to move?','Is the axis understood as an imaginary line of rotation?'],misconceptions:[slips.geo],sign:'1 → Sun'},
  {id:'tf',type:'quiz',tf:true,label:'True / false',title:'The Moon produces its own light.',options:['True','False'],correct:[1],why:'The Moon reflects the light of the Sun.',
   aim:'Distinguishes objects that shine by themselves from those that are lit up.',insights:['The basis for the phases of the Moon: you can only explain them if you take sunlight into account.'],misconceptions:[slips.moon,'']},
  {id:'estimate',type:'estimate',label:'Estimate',title:'How long does sunlight take to reach the Earth?',min:0,max:30,decimals:1,correct:8.3,unit:'minutes',why:'On average it is about 8 minutes and 20 seconds.',
   aim:'Shows that light needs time to cover long distances.',insights:['Values close to zero: light is thought to be everywhere at once.','Very high values: the distance is overestimated or light is thought to be slower.'],misconceptions:[slips.light],sign:'0–1'},
  {id:'ranking',type:'ranking',quiz:true,label:'Ranking',title:'Sort from the Sun outwards.',options:['Mercury','Venus','Earth','Mars'],why:'From the Sun outwards come Mercury, Venus, Earth and Mars.',correct:[0,1,2,3],
   aim:'Checks the structure of the inner solar system.',insights:['If the Earth comes first, it may be seen as the centre.','If only neighbours are swapped, usually just the order is missing.'],misconceptions:[slips.geo],sign:'Earth → Mercury'},
  {id:'match',type:'match',label:'Matching',title:'Which moon belongs to which planet?',options:['Titan','Europa','Phobos'],pairs:['Saturn','Jupiter','Mars'],why:'Titan orbits Saturn, Europa orbits Jupiter and Phobos orbits Mars.',
   aim:'Shows that the Earth is not the only planet with a moon.',insights:['This is about knowledge. No misconception is assigned to swapped pairs.']},
  {id:'group',type:'group',label:'Grouping',title:'Planet or star?',options:['Sun','Venus','Sirius','Mars'],groups:['Planet','Star'],correct:[1,0,1,0],why:'The Sun and Sirius are stars. Venus and Mars are planets.',
   aim:'Checks whether the Sun is recognised as a star.',insights:['Is the Sun seen as a special case?','Venus as a star: in the sky it looks like a bright star.'],misconceptions:[slips.star],sign:'Sun → Planet'},
  {id:'scale',type:'scale',label:'Scale',title:'How confidently can you explain day and night?',min:1,max:10,labels:['Still unsure','Very confident']},
  {id:'open',type:'open',label:'Open question',title:'What would you ask an astronaut?',maxEntries:20}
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
  wordcloud:'Stars Sun Moon Planets Rocket Stars Mars Sun Moon Earth Stars Saturn Sun Rocket Stars Galaxy Moon Comet Sun Planets Stars Meteor Astronaut Earth'.split(' '),
  open:[
    'How do you sleep without gravity?', 'What do you see from the window?', 'Can you cry in space?',
    'What does the food taste like?', 'What happens to a drop of water?', 'What does the launch feel like?',
    'Can you spot your home from up there?', 'How do you exercise on the space station?', 'Do you sometimes feel dizzy?',
    'How often do you see the Sun rise?', 'How do you brush your teeth?', 'Can you listen to music in space?',
    'How long does the flight back take?', 'How heavy is the spacesuit?', 'What do you do in your free time?',
    'How do you talk to your family?', 'How does air get into the station?', 'Are there plants up there?',
    'What do you miss about Earth?', 'How cold is it outside?', 'Can you cook in space?',
    'How do you wash your hair?', 'What was your best moment?', 'Would you fly to Mars?'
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
  const label={wordcloud:'Send more words',open:'Send another answer',scale:'Vote again'}[q.type];
  setScreen('poll:'+q.id+':'+record.values.length,()=>shell(
    demoPanel(record),
    h('div.demo-buttons',
      more?h('button.btn.big.demo-more',{onclick:()=>{editing=q.id;screenKey='';render();}},icon('plus'),label):null,
      nextBtn(state.self.step===state.self.steps?'Results':'Next'))));
}
function showDemoSummary(){
  setScreen('poll-summary',()=>shell(
    h('div.demo-summary',h('div.demo-frame.d-frame.demo-plate',h('h1','Your polls'),h('p',state.score+' quiz points')),
      ...[...demoResults.values()].map(demoPanel),
      h('button.btn.primary.big.demo-end',{onclick:()=>{
        demoResults.clear();
        screenKey='';
        render();
        scrollTo(0,0);
      }},'Continue to the learning journal'))));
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
      own:()=>[...count?errFocus(own,{meta:x=>x.none?'not answered':''}):[h('p.demo-clean','All correct! Your learning journal is empty.')]],
      all:()=>[h('p.er-hint','This is how the teacher sees the whole class, without names. Here it is 24 simulated answers plus yours. “Individual questions” shows their purpose and solution.'),
        ...errSum(all.list,all.slips,all.all,'')]
    };
    const show=key=>{
      body.replaceChildren(...views[key]().filter(Boolean));
      const first=body.querySelector('.er details');
      if(first)first.open=true;
    };
    show('own');
    return shell(h('div.demo-summary',
      h('div.demo-frame.d-frame.demo-plate',h('h1','Learning journal'),h('p',count===0?'Nothing left to work on':count===1?'1 question to work on':count+' questions to work on')),
      h('section.demo-book',seg([['own','Your mistakes'],['all','Whole class']],'own',show),body),
      h('button.btn.primary.big.demo-end',{onclick:()=>{
        demoAnswers.clear();
        bookSeen=true;
        screenKey='';
        render();
        scrollTo(0,0);
      }},'Finish round')));
  });
}
function demoFinished(){
  const fin=app.querySelector('.fin');
  if(!fin || fin.querySelector('.demo-again'))return;
  // Ohne Sitzung gibt es keinen Code: „Noch einmal spielen“ ersetzt den Knopf zur Code-Eingabe
  const again=h('button.btn.primary.demo-again',{onclick:()=>location.reload()},'Play again');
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
  const lesson={title:'Our solar system',theme:'bordeaux',design:DESIGN_LIST.some(d=>d[0]==='comic')?'comic':'heft',
    questions:list.map(q=>({...q,time:0,readTime:0,points:100}))};
  let run=PlayerTest.engine(lesson,{name:'Demo',avatar:{e:0,t:0},change:true});
  me={name:'Demo',code:'000000',pid:'probe',token:''};
  api=async(path,opts={})=>{
    if(!run)throw Error('This round is over.');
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
  const toggle=h('button.btn',{type:'button','aria-expanded':'false'},'Enlarge');
  const area=h('section.demo-presenter',{'aria-label':'Presenter-Ansicht'},
    h('div.demo-head',h('strong','Projector view'),toggle),stage,
    next);
  function expand(value){
    area.classList.toggle('expanded',value);
    toggle.setAttribute('aria-expanded',String(value));
    toggle.textContent=value?'Shrink':'Enlarge';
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


