if (location.protocol === 'file:' && new URLSearchParams(location.search).has('preview')) document.documentElement.removeAttribute('data-training');

  const solo = document.documentElement.hasAttribute('data-training');
  const PREVIEW = false, me = { name: 'Du' }, state = {}, playerAudio = createAudio(true);
  if (!solo) document.querySelector('#home').remove();
  else document.querySelector('#home').hidden = false;
  const host = document.querySelector('section');
  const back = document.querySelector('#back');
  let active, timer;
  function choose() {
    clearTimeout(timer);
    active = null;
    back.hidden = true;
    if (solo) {
      document.querySelector('h1').textContent = 'Minispiele ausprobieren';
      host.replaceChildren(h('p', 'Solo-Training · Die Spielleitung und das gegnerische Team übernimmt die App. Für eine gemeinsame Runde müssen alle den QuizE-Server erreichen.'),
        MiniDemo.buttons(explain, true));
      return;
    }
    document.querySelector('h1').textContent = 'Welches Spiel kommt jetzt?';
    host.replaceChildren(h('button.btn.primary#trial', {onclick: trial}, '‹Kurs abstimmen lassen› · 4 zufällige Spiele'),
      MiniDemo.buttons(explain, true));
  }
  function trial() {
    back.hidden = false;
    document.querySelector('h1').textContent = 'Abstimmung ausprobieren · 1 Gerät';
    const options = MiniGames.ballotOptions(MiniDemo.keys());
    const poll = {options, deadline:Date.now()+10000};
    const ballot = MiniDemo.ballot(poll, key => {
      poll.mine=key;
      ballot.update(poll);
    }, Date.now);
    host.replaceChildren(ballot.el);
    timer=setTimeout(()=>{
      const result=MiniGames.ballotResult(options,poll.mine?[poll.mine]:[],Date.now());
      ballot.update({...poll,result});
      timer=setTimeout(()=>explain(result.winner),result.until-Date.now());
    },10000);
  }
  function explain(key) {
    const game = MiniDemo.info(key);
    back.hidden = false;
    document.querySelector('h1').textContent = game.name;
    host.replaceChildren(h('div.mg-before', MiniDemo.movie(key), h('p', game.rule), h('small', ArcadeRules.isLive(key)?ArcadeRules.games[key].play:game.team),
      h('button.btn.primary.big', { onclick: () => start(key) }, 'Spiel starten')));
  }
  back.onclick = choose;
  document.addEventListener('keydown', e => {
    if (back.hidden && /^[0-9]$/.test(e.key)) explain(MiniDemo.keys()[(Number(e.key)+9)%10]);
  });
  function start(mini) {
    if (ArcadeRules.isLive(mini)) return practice(mini);
    if (Object.hasOwn(ArcadeRules.games,mini)) return location.assign('arcade.html?game='+mini+(solo?'&n=1':''));
    active = { mini, id: Math.random().toString(36).slice(2), difficulty: 1 };
    document.querySelector('h1').textContent = MiniGames.games[mini].name;
    host.replaceChildren(buildMiniGame(active));
  }
  // Einzeltraining mit den echten Rundenregeln. Die Automatik übernimmt die Spielleitung, im Teamspiel das andere Team.
  function practice(kind) {
    clearTimeout(timer);
    const g=ArcadeRules.create(kind,'demo',serverTime(),200,[{id:1,name:me.name,avatar:{e:0,t:0}}]);
    g.start=serverTime();
    const pad=h('section.arcade-pad',h('b',ArcadeRules.games[kind].title),h('span','Training · Automatik'));
    host.replaceChildren(pad);
    const rules=ArcadeRules.live(kind), crew=ArcadeRules.isTeam(kind);
    const view=()=>rules.view(g,1);
    const step=()=>rules.step(g,serverTime(),()=>true);
    step();
    // Im Teamspiel ist sonst der Beamer das Spielfeld: hier steht es über der Taste
    const screen=crew?TeamPlay.host(pad,{...g,live:rules.view(g)},null,null):null;
    const play=(crew?TeamPlay:LeaderPlay).pad(pad,{practice:true,live:view(),no:1,team:g.rows[0].team,start:g.start},me,async body=>{
      const accepted=rules.input(g,g.rows[0],body,serverTime());
      step();
      return {accepted,live:view()};
    });
    function tick(){
      if(!pad.isConnected) return;
      if(step()) { play.sync(view()); screen?.update(rules.view(g)); }
      if(g.live.phase==='end'){
        host.replaceChildren(h('h2',g.rows[0].hits+' Punkte'),h('button.btn.primary',{onclick:()=>practice(kind)},'Noch einmal'));
        return;
      }
      timer=setTimeout(tick,40);
    }
    tick();
  }
  function sendAnswer(value) {
    const result = MiniGames.race(value.times);
    const ok = result ? result.hit : MiniGames.solved(active, value.moves);
    host.replaceChildren(h('div.mg', h('h2', result ? 'Deine Gesamtzeit' : ok ? 'Gelöst!' : 'Gepasst'),
      raceSummary(result), h('button.btn.primary.big', { onclick: () => start(active.mini) }, 'Noch einmal')));
    return true;
  }
  choose();
  const requested=new URLSearchParams(location.search).get('game');
  if(['signal', ...MiniDemo.keys()].includes(requested)) explain(requested);
