const demoQuestions=[
  {id:'quiz',type:'quiz',label:'Multiple choice',title:'Which planets have rings?',multi:true,options:['Mars','Saturn','Jupiter','Venus'],correct:[1,2],why:'Saturn and Jupiter have rings. Uranus and Neptune have ring systems too.'},
  {id:'cloud',type:'wordcloud',label:'Word cloud',title:'What comes to mind when you think of space?',maxEntries:3,repeat:true},
  {id:'gap',type:'gap',label:'Gap text',title:'What causes day and night?',text:'The [Earth] rotates on its [axis]. On the side facing the Sun, it is [day].',why:'The Earth rotates on its axis. It is day on the side facing the Sun.'},
  {id:'tf',type:'quiz',tf:true,label:'True / false',title:'The Moon produces its own light.',options:['True','False'],correct:[1],why:'The Moon reflects the light of the Sun.'},
  {id:'estimate',type:'estimate',label:'Estimate',title:'How long does sunlight take to reach the Earth?',min:0,max:30,decimals:1,correct:8.3,unit:'minutes',why:'On average it is about 8 minutes and 20 seconds.'},
  {id:'ranking',type:'ranking',quiz:true,label:'Ranking',title:'Sort from the Sun outwards.',options:['Mercury','Venus','Earth','Mars'],why:'From the Sun outwards come Mercury, Venus, Earth and Mars.'},
  {id:'match',type:'match',label:'Matching',title:'Which moon belongs to which planet?',options:['Titan','Europa','Phobos'],pairs:['Saturn','Jupiter','Mars'],why:'Titan orbits Saturn, Europa orbits Jupiter and Phobos orbits Mars.'},
  {id:'group',type:'group',label:'Grouping',title:'Planet or star?',options:['Sun','Venus','Sirius','Mars'],groups:['Planet','Star'],correct:[1,0,1,0],why:'The Sun and Sirius are stars. Venus and Mars are planets.'},
  {id:'scale',type:'scale',label:'Scale',title:'How confidently can you explain day and night?',min:1,max:10,labels:['Still unsure','Very confident']},
  {id:'open',type:'open',label:'Open question',title:'What would you ask an astronaut?',maxEntries:20}
];


const demoResults=new Map();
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
      }},'Finish round'))));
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

(() => {
  const first=demoQuestions.find(q=>'#'+q.id===location.hash);
  const list=first?[first,...demoQuestions.filter(q=>q!==first)]:demoQuestions;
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


