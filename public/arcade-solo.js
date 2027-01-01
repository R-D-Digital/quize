if (location.protocol === 'file:' && new URLSearchParams(location.search).has('preview')) document.documentElement.removeAttribute('data-training');

(() => {
  const params = new URLSearchParams(location.search);
  const audio = createAudio();
  const controls = $('#controls');
  let timer,g,members;
  const records = new Map();
  const arena = createArcadeHost($('#host'), () => {
    clearInterval(timer);
    controls.replaceChildren();
    arena.show(null);
    audio.scene(null,{},'menu');
    g=null;
    if (document.documentElement.hasAttribute('data-training')) location.replace('minigames.html');
  },audio);
  function frame() {
    arena.frame({arcadeFrame:g.id,frame:g.rows.map(r=>[r.hits,r.turn,r.at,r.key,r.ok])});
  }
  function play(kind) {
    const n=kind==='puzzle'?1:Math.max(1,Math.min(80,Number(params.get('n'))||6));
    const players=Array.from({length:n},(_,i)=>({id:i,score:0,avatar:i%3===2?undefined:i%2?{e:i%20,t:i%6}:{c:i%20,t:i%6},team:i%2,name:['Du','Alex','Kai','Sam','Cleo','Maike'][i]||'Kind '+(i+1)}));
    for (const p of players) p.cloudBest=records.get(p.id);
    g=ArcadeRules.create(kind,'test',Date.now(),200,players,$('#teams').checked && n>1);
    if (document.documentElement.hasAttribute('data-training')) {
      g.training = true;
      g.start = Date.now() + ArcadeRules.countdown;
    }
    if(params.has('surprise')){
      g.automatic=true;
      g.start+=ArcadeRules.announcement;
      g.continueLabel='Weiter';
    }
    members=new Map(players.map(p=>[p.id,p]));
    g.local=kind==='puzzle' || params.has('local');
    g.pad=!g.local; // Tasten unter dem Feld
    if(document.documentElement.hasAttribute('data-training')) g.continueLabel='Zur Spielauswahl';
    arena.show(structuredClone(g));
    if(g.pad){ // Tasten direkt unter dem Spielfeld
      const panel=document.querySelector('.arcade-host');
      controls.className=kind+'-play';
      panel.classList.toggle('single',n===1);
      panel.append(controls);
    }
    const game=ArcadeRules.games[kind];
    const buttons=game.keys.map((text,key)=>h('button',{onclick:()=>{
      if(ArcadeRules.press(g,g.rows[0],key,serverTime(),Number(buttons[key].dataset.turn))) frame();
    }},text));
    timer=setInterval(()=>{
      const now=serverTime();
      if(now<g.start) return;
      if(ArcadeRules.settle(g,members,now)){
        if(kind==='hop') for(const p of members.values()) records.set(p.id,p.cloudBest);
        document.querySelector('.puzzle-play')?.remove();
        clearInterval(timer);
        controls.replaceChildren();
        arena.show(g);
        return;
      }
      if(kind==='puzzle'){
        if(!document.querySelector('.puzzle-play')){
          const label=h('strong');
          const pad=h('section.arcade-pad',h('b','Drehwerk'),label);
          document.body.append(pad);
          const row=()=>({...g.rows[0],current:g.path[g.rows[0].hits]});
          playPuzzle(pad,label,{...g,row:row()},(key,question)=>{
            const accepted=ArcadeRules.press(g,g.rows[0],key,serverTime(),question);
            if(accepted) frame();
            return {accepted,row:row()};
          });
        }
        return;
      }
      if(!controls.childElementCount && !g.local){
        controls.append(...buttons);
        const field=document.querySelector('.arcade-host canvas');
        if(field && g.rows.length===1) field.onpointerdown=e=>{ if(e.button===0) buttons[arcadeTouch(field,e,kind)]?.click(); };
      }
      if(ArcadeRules.isMath(kind)){
        const turn=ArcadeRules.mathTurn(g.rows[0],now);
        buttons.forEach((b,i)=>{
          b.dataset.turn=turn;
          b.textContent=g.path[turn].choices[i];
          b.disabled=g.rows[0].turn===turn;
        });
      }
      let changed=false;
      for(const r of g.rows.slice(g.local?0:1)){
        if(Math.random()>.052) continue;
        const task=g.path[r.turn+1];
        const key=ArcadeRules.isMath(kind) && Math.random()<.66 ? ArcadeRules.solution(task) : Math.floor(Math.random()*game.keys.length);
        if(ArcadeRules.press(g,r,key,now,r.turn+1)) changed=true;
      }
      if(changed) frame();
    },50);
  }
  function select(kind){
    if(ArcadeRules.isLive(kind) || MiniGames.games[kind]) location.assign('minigames.html?game='+kind);
    else play(kind);
  }
  $('#options').append(MiniDemo.buttons(select));
  addEventListener('keydown',e=>{
    if(!g || e.repeat) return;
    const i={ArrowLeft:0,ArrowRight:1,' ':0,'1':0,'2':1,'3':2}[e.key];
    if(i!=null){e.preventDefault();controls.children[i]?.click();}
  });
  if(['signal', ...MiniDemo.keys()].includes(params.get('game'))) select(params.get('game'));
})();
