'use strict';
/** Anzeige der Spiele mit Spielleitung: pad() = Handy, host() = Beamer. Regeln und Fristen stehen in leader-rules.js */
const LeaderPlay = (() => {
  const { games, T, GOAL, SPEED, CUPS, PAIRS } = LeaderRules;
  const ARROWS = ['←', '↑', '→', '↓'], WAYS = ['Links', 'Oben', 'Rechts', 'Unten'];
  const AUTO = 'Die Automatik';
  const SPIN = 1900; // so lange dreht sich die Auslosung
  const CUP = '<svg viewBox="0 0 100 92" aria-hidden="true"><ellipse cx="50" cy="84" rx="42" ry="7" fill="#0003"/><path d="M33 8h34c5 0 8 3 9 8l13 62c0 5-78 5-78 0l13-62c1-5 4-8 9-8z" fill="var(--cup,#ff5a6e)"/><path d="M18 62h64l3.4 16c0 5-70.8 5-70.8 0z" fill="#ffffff3d"/><path d="M35 14h9l-9 58h-9z" fill="#ffffff45"/></svg>';
  const face = (p, cls = '') => avatarPic(isAvatar(p.avatar) ? p.avatar : nameAvatar(p.name), '.avatar' + cls);
  const bossName = (L) => (L.leader ? L.leader.name : AUTO);
  /** Ampel: dieselbe Ansicht vor und nach Grün */
  const phaseKey = (L) => [L.round, L.phase === 'go' ? 'wait' : L.phase, L.turn, L.lead].join();
  const part = (left, total) => Math.max(0, Math.min(1, left / total));
  const points = (n) => n + (n === 1 ? ' Punkt' : ' Punkte');
  /** Ein Hütchen. Die Perle liegt dahinter und wird erst mit der Klasse .up sichtbar */
  const cup = (pearl) => h('span.ld-cup', pearl ? h('em.ld-pearl', { role: 'img', 'aria-label': /*@title*/'Perle' }) : null, h('i', { html: CUP }));
  const slots = (make) => Array.from({ length: CUPS }, (_, i) => make(i));
  /** Alle sehen, wo die Perlen liegen; kurz vor dem Mischen gehen die Hütchen herunter */
  function openCups(L) {
    const el = h('div.ld-cups', slots((i) => h('div.ld-slot.up', cup(i !== L.empty))));
    return { el, set(t) { const up = t < L.until - 550; for (const c of el.children) c.classList.toggle('up', up); } };
  }
  /** Hütchen, die nach dem Plan der Runde tauschen. Keine Nummern darauf: Man soll mit den Augen folgen */
  function mixCups() {
    const els = slots(() => h('div.ld-slot', cup()));
    return { el: h('div.ld-cups', els), set(L, t) {
      const at = [0, 1, 2], spot = at.map((x) => ({ x, y: 0, s: 1 }));
      for (const m of L.swaps || []) {
        const i = at.indexOf(m.a), j = at.indexOf(m.b), p = (t - m.at) / L.pace;
        if (p < 0) break;
        if (p >= 1) { if (!m.fake) { at[i] = m.b; at[j] = m.a; spot[i].x = m.b; spot[j].x = m.a; } continue; }
        const go = m.fake ? 0.4 * Math.sin(Math.PI * p) : p * p * (3 - 2 * p), arc = Math.sin(Math.PI * p) * (m.fake ? 0.6 : 1);
        spot[i] = { x: m.a + (m.b - m.a) * go, y: 32 * arc, s: 1 + 0.09 * arc };
        spot[j] = { x: m.b - (m.b - m.a) * go, y: -32 * arc, s: 1 - 0.12 * arc };
      }
      spot.forEach(({ x, y, s }, i) => { els[i].style.transform = 'translate(calc(' + (x - i).toFixed(4) + '*(100% + var(--gap))),' + y.toFixed(2) + '%) scale(' + s.toFixed(3) + ')'; els[i].style.zIndex = y > 0 ? 2 : 1; });
    } };
  }
  const lamps = () => h('div.ld-lamps', { 'aria-hidden': 'true' }, h('i.red'), h('i.yellow'), h('i.green'));
  const ox = () => h('div.ld-ox', { 'aria-hidden': 'true' }, h('span', '🐂'), h('em', '👁️'), h('b', '👀'));
  /** Farbe der Ampel zum Zeitpunkt t */
  const lightAt = (L, t) => (L.goAt && t >= L.goAt ? 'green' : L.fakeAt && t >= L.fakeAt && t < L.fakeAt + T.fake ? 'yellow' : 'red');
  /** Was der Ochse gerade tut */
  const oxAt = (L, t) => (L.look?.at && t >= L.look.at && t < L.look.to ? 'look' : L.look && t >= L.look.start && !(t >= L.look.at && L.look.at) ? 'turn'
    : L.fakeAt && t >= L.fakeAt && t < L.fakeAt + 450 ? 'twitch' : 'away');
  /** Spannung, solange der Ochse halb gedreht ist: 0 bis 1 in drei Sekunden. Wann er hinschaut, weiß hier niemand */
  const thrill = (L, t) => part(t - L.look.start, T.turn);
  /** Strecke einer Person. Schaut der Ochse schon, zählt nur der Weg bis dahin */
  function posAt(L, r, t) {
    if (r.since == null) return r.pos || 0;
    const stop = L.look?.at && t > L.look.at && r.since < L.look.at ? L.look.at : t;
    return Math.min(GOAL, (r.pos || 0) + Math.max(0, stop - r.since) * SPEED);
  }
  function say(el, text) { if (el.textContent !== text) el.textContent = text; }
  const islands = [['🌴','Palme'],['🗿','Statue'],['💎','Kristall']];
  const food = [['🍅','Tomate'],['🍍','Ananas'],['🍄','Pilz'],['🥦','Brokkoli'],['🌶️','Chili'],['🍓','Erdbeere']];
  const orderName = L => 'Pizza '+(L.turn+1)+'/3';
  function archipelago(L, choose) {
    const reveal=L.phase==='eruption';
    const tiles=islands.map(([icon,name],i)=>{
      const sinks=reveal && i===L.sink;
      const tile=h((choose?'button':'div')+'.ld-isle'+(sinks?'.sinks':''),choose?{type:'button',onclick:()=>choose(i)}:{},
        h('span.ld-rock',h('span',icon)),h('b',name),
        h('small',reveal ? (sinks?'🌋 0':'+'+LeaderRules.islandPoints(L,i))+' · 👤'+L.counts[i] :
          L.counts?'👤 '+L.counts[i]:'?'));
      return tile;
    });
    const el=h('div.ld-sea',h('span.ld-volcano',{'aria-hidden':'true'},'🌋'),tiles);
    return {el,mark(key){
      tiles.forEach((tile,i)=>{
        tile.classList.toggle('mine',key===i);
        if(choose) tile.setAttribute('aria-pressed',String(key===i));
      });
    }};
  }
  function pizza(L,choose) {
    const tiles=L.pie.map((key,i)=>{
      const a=i*Math.PI/4;
      return h((choose?'button':'span')+'.ld-slice',{
        style:{left:(i===8?50:50+33*Math.sin(a))+'%',top:(i===8?50:50-33*Math.cos(a))+'%'},
        ...(choose?{type:'button','aria-label':food[key][1],onclick:()=>choose(i)}:{})
      },food[key][0]);
    });
    return {el:h('div.ld-pie',tiles),tiles};
  }

  // ================================================================ Handy
  /** send(body) schickt eine Eingabe und liefert den neuen Stand. me = { name, avatar }. Gibt { sync } zurück */
  function pad(root, g, me, send) {
    let L = g.live, key = '', tick = null, queue = Promise.resolve();
    const box = h('div.ld');
    root.classList.add('ld-pad');
    root.append(box);
    function sync(next) { if (next && next.v >= L.v) L = next; } // sonst überholte Antwort
    function act(name, extra = {}) {
      const body = { act: name, round: L.round, turn: L.turn, at: Math.round(serverTime()), ...extra };
      queue = queue.then(() => send(body)).then((r) => {
        sync(r.live);
        return r.accepted;
      }).catch(() => {
        if (root.isConnected) toast('Eingabe nicht angekommen.', 'error');
        return false;
      });
      return queue;
    }
    const press = (fn) => ({ type: 'button', onpointerdown: (e) => { if (e.button === 0) fn(e); }, onclick: (e) => { if (!e.detail) fn(e); } });
    /** Frist der Spielleitung: Ring mit Sekunden, danach übernimmt die Automatik */
    function ring() {
      const num = h('b'), el = h('div.ld-ring', { role: 'timer', 'aria-label': 'Restzeit' }, num);
      return { el, set(left, total) { el.style.setProperty('--p', part(left, total)); el.classList.toggle('low', left < 2000); say(num, String(Math.max(0, Math.ceil(left / 1000)))); } };
    }
    const note = (big, small, emoji) => h('div.ld-note', emoji ? h('span.ld-emoji', emoji) : null, h('strong', big), small ? h('p', small) : null);
    function waiting(text, emoji, small) { box.replaceChildren(note(text, small, emoji)); return null; }

    const screens = {
      start() {
        const el = note(' ', '', ArcadeFx.icons[g.kind]), big = el.querySelector('strong');
        box.replaceChildren(el);
        return (t) => say(big, t < g.start - ArcadeRules.countdown ? 'Schau zur Anleitung auf dem Beamer' : 'Start in ' + Math.max(1, Math.ceil((g.start - t) / 1000)));
      },
      draw() {
        const G = games[L.kind];
        let shown = false;
        waiting('Wer leitet die Runde?', '🎲', 'Runde ' + L.round + ' von ' + L.rounds);
        return (t) => {
          if (shown || (L.leader && t < L.from + SPIN)) return;
          shown = true;
          box.classList.toggle('boss', !!L.lead);
          if (L.lead) { vibrate([60, 50, 120]); requestAnimationFrame(() => ArcadeFx.burst(box.querySelector('.ld-emoji'), { count: 20, reach: 130, chars: ['👑', '★', '✦'] })); }
          box.replaceChildren(L.lead ? note('Du bist die Spielleitung!', G.lead, '👑')
            : h('div.ld-note', L.leader ? face(L.leader, '.ld-face') : h('span.ld-emoji', '🤖'), h('strong', bossName(L) + ' leitet'), h('p', G.play)));
        };
      },
      trust() { return L.lead ? leadTrust() : waiting(bossName(L) + ' wählt eine Vertrauensperson …', '🤝', 'Vielleicht dich? Das erfährst du am Ende der Runde.'); },
      wait() { return L.lead ? leadLight() : race(); },
      hide() { return L.lead ? leadPearls() : waiting(bossName(L) + ' legt zwei Perlen …', '🤫'); },
      show() {
        const c = openCups(L);
        box.replaceChildren(h('strong', L.lead ? 'Gleich mischst du!' : 'Merk dir, wo die Perlen liegen!'), c.el);
        return (t) => c.set(t);
      },
      mix() { return L.lead ? leadMix() : watchMix(); },
      guess() { return L.lead ? waiting('Wer hat aufgepasst?', '😏') : guess(); },
      order() { return L.lead ? leadOrder() : waiting('Achtung …', '👂'); },
      act() { return L.lead ? waiting((L.cmd.real ? 'Kommando ' : 'Ohne Kommando ') + ARROWS[L.cmd.dir], '📣') : follow(); },
      check() {
        if (L.lead) return waiting('Ausgewertet', '📣');
        const ok = L.me?.ok;
        vibrate(ok ? 20 : 120);
        box.replaceChildren(h('div.ld-note' + (ok ? '.good' : '.bad'), h('span.ld-emoji', ok ? '✓' : '✗'),
          h('strong', ok ? 'Richtig!' : !L.cmd.real ? 'Hereingefallen!' : L.me?.key == null ? 'Zu langsam!' : 'Falsche Richtung!'),
          h('p', L.cmd.real ? 'Kommando ' + ARROWS[L.cmd.dir] : 'Ohne „Kommando!“ heißt es: Finger weg.')));
        if (ok) ArcadeFx.burst(box.querySelector('.ld-emoji'));
        return null;
      },
      run() { return L.lead ? leadOx() : runner(); },
      islands: islandPad, change: islandPad, eruption: islandPad,
      menu() {
        if(!L.lead) return waiting(orderName(L),'🍕','Gleich dreimal denselben Belag finden!');
        const timer=ring();
        const choices=h('div.ld-menu',food.map(([icon,name],key)=>h('button',{type:'button',onclick:()=>{
          if(serverTime()>=L.until) return;
          act('menu',{key}); vibrate(15);
        }},h('span',icon),name)));
        box.replaceChildren(h('div.ld-top',h('strong',orderName(L)),timer.el),h('strong','Was kommt drauf?'),choices);
        return t=>timer.set(L.until-t,T.menu);
      },
      bake: pizzaPad, served: pizzaPad,
      result() {
        const mine = L.me, got = mine?.got || 0;
        const why = L.lead ? (L.trust ? 'So viel wie ' + L.trust.name : '')
          : L.kind === 'signal' ? (mine?.ms > 0 ? mine.ms.toLocaleString('de-DE') + ' ms' : mine?.ms === -1 ? 'Fehlstart' : 'Nicht getippt')
          : L.kind === 'shell' ? (mine?.key == null ? 'Nicht getippt' : mine.key !== L.empty ? 'Perle gefunden!' : 'Knapp! Hier lag keine Perle.')
          : L.kind === 'order' ? (mine?.good || 0) + ' von 3 richtig'
          : L.kind === 'lava' ? (mine?.key==null?'Keine Insel gewählt':mine.key===L.sink?'In der Lava gelandet!':'Gerettet auf '+islands[mine.key][1]+'!')
          : L.kind === 'pizza' ? got+' von 3 Pizzen geschafft'
          : mine?.fin ? 'Zuerst im Ziel! +2 extra' : Math.floor(mine?.pos || 0) + ' % der Strecke';
        const trusted = !L.lead && L.leader && L.trust?.no === g.no;
        if (got) vibrate(25);
        box.replaceChildren(h('div.ld-note' + (got ? '.good' : ''), h('span.ld-plus', '+' + got), h('strong', why),
          trusted ? h('p.ld-mate', '🤝 ' + L.leader.name + (L.trustAuto ? ' hat dich zugelost bekommen.' : ' hat dir vertraut.')) : null,
          L.lead && L.trustAuto ? h('p.ld-mate', 'Deine Vertrauensperson wurde ausgelost.') : null,
          h('p', 'Runde ' + L.round + ' von ' + L.rounds + ' · insgesamt ' + points(mine?.hits || 0))));
        if (got) ArcadeFx.burst(box.querySelector('.ld-plus'), { count: 8 + 4 * Math.min(got, 5), reach: 120 });
        return null;
      },
      end() { return waiting('Geschafft!', '🏁'); },
    };
    function islandPad() {
      const phase=L.phase, lead=L.lead, reveal=phase==='eruption';
      const timer=ring(), line=h('p',{role:'status'});
      const title=reveal?islands[L.sink][1]+' versinkt!':lead?(phase==='islands'?'Welche Insel versinkt?':'Letzte Wechsel …'):
        phase==='change'?'Bleiben oder wechseln?':'Auf welche Insel springst du?';
      let key=lead?L.sink:L.me?.key;
      function select(i) {
        if(phase!==L.phase || serverTime()>=L.until || key===i || (lead && key!=null)) return;
        key=i; board.mark(i); vibrate(18);
        act(phase,{key:i}).then(ok=>{
          if(!ok && board.el.isConnected && key===i && phase===L.phase){
            key=lead?L.sink:L.me?.key;
            board.mark(key); hint();
          }
        });
        hint();
      }
      const board=archipelago(L,reveal || (lead && phase==='change') ? null : select);
      function hint(){
        say(line,reveal ? (lead?'So hat sich die Gruppe verteilt':key==null?'Keine Insel gewählt':key===L.sink?'Platsch!': 'Gerettet! +'+LeaderRules.islandPoints(L,key)) :
          lead ? (key==null?'Deine Wahl ist geheim und endgültig.':islands[key][1]+' wird versenkt. Geheim halten!') :
          phase==='change'?'Erste Zählung · Weniger Leute auf der sicheren Insel bringen 3 Punkte.':
          key==null?'Tippe auf eine Insel. Eine wird versenkt!':'Du bist auf '+islands[key][1]+'. Gleich wird gezählt.');
      }
      board.mark(key); hint();
      box.replaceChildren(h('div.ld-top',h('strong',title),timer.el),board.el,line);
      return t=>timer.set(L.until-t,T[phase]);
    }
    function pizzaPad() {
      const served=L.phase==='served', timer=ring(), line=h('p',{role:'status'});
      const target=L.topping, picks=new Set(L.me?.picks||[]);
      const title=h('strong',orderName(L)), header=h('div.ld-top',title,timer.el);
      let shown=false, done=false;
      function choose(i){
        if(done || !shown || L.phase!=='bake' || serverTime()>=L.until || picks.has(i)) return;
        picks.add(i);
        vibrate(L.pie[i]===target?15:80);
        paint();
        if(!miss() && picks.size===3) ArcadeFx.burst(board.el,{count:20,reach:120,chars:['🍕','★',food[target][0]]});
        act('pick',{key:i}).then(ok=>{
          if(!ok && board.el.isConnected && L.phase==='bake' && !L.me?.picks?.includes(i)){
            picks.delete(i); paint();
          }
        });
      }
      const board=pizza(L,L.lead || served ? null : choose);
      const miss=()=>[...picks].some(i=>L.pie[i]!==target);
      function paint(){
        done=miss() || picks.size===3 || served;
        board.tiles.forEach((tile,i)=>{
          tile.classList.toggle('picked',picks.has(i));
          tile.classList.toggle('wrong',picks.has(i) && L.pie[i]!==target);
          tile.classList.toggle('answer',done && L.pie[i]===target);
          if(!L.lead && !served) tile.disabled=done || picks.has(i);
        });
        say(line,L.lead?'Die Gruppe sucht deinen Belag!':miss()?'Falsche Zutat!':picks.size===3?'Perfekt! 🍕 +1':served?'Zeit vorbei!':picks.size+' / 3 gefunden');
      }
      box.replaceChildren(header,h('span.ld-emoji','🍽️'),line);
      return t=>{
        if(!shown && t>=L.from){
          shown=true;
          say(title,orderName(L)+' · 3 × '+food[target].join(' '));
          box.replaceChildren(header,board.el,line);
          paint();
        }
        timer.set(L.until-t,L.until-L.from);
      };
    }
    // ---- Vertrauensperson wählen (antippen statt sofort beim Berühren, damit man in langen Listen scrollen kann)
    function leadTrust() {
      const r = ring();
      let used = false;
      const list = L.pool.slice().sort((a, b) => a.name.localeCompare(b.name, 'de')).map((p) => {
        const btn = h('button.ld-person', { type: 'button', onclick: () => {
          if (used) return;
          used = true; btn.classList.add('chosen'); vibrate(20); act('trust', { key: p.no });
        } }, face(p), h('span', p.name));
        return btn;
      });
      box.replaceChildren(h('div.ld-top', h('strong', 'Wem vertraust du?'), r.el), h('p', 'Du bekommst in dieser Runde dieselben Punkte wie diese Person.'), h('div.ld-people', list));
      return (t) => r.set(L.until - t, T.lead.trust);
    }
    // ---- Ampelstart
    function leadLight() {
      const r = ring(), light = lamps(), hint = h('p'), road = sprintRoad();
      let sent = false, tricked = false;
      const go = h('button.ld-go', press(() => { if (go.disabled) return; sent = go.disabled = true; vibrate(30); act('go'); }), 'Grün!');
      const fake = h('button.ld-fake', press(() => { if (fake.disabled) return; tricked = fake.disabled = true; act('fake'); }), 'Antäuschen');
      box.replaceChildren(h('div.ld-top', light, r.el), road, hint, h('div.ld-keys', go, fake));
      return (t) => {
        const wait = L.phase === 'wait', open = wait && !sent && t >= L.from + T.ready;
        const on = lightAt(L, t);
        if (light.dataset.on !== on) road.dataset.on = light.dataset.on = on;
        go.disabled = !open;
        fake.disabled = !open || tricked || !!L.faked;
        r.set(wait ? L.until - t : 0, T.lead.signal);
        say(hint, on === 'green' ? 'Alle geben Gas!' : on === 'yellow' ? 'Gelb …' : 'Wann wird es grün? Du entscheidest.');
      };
    }
    function race() {
      const text = h('strong'), sub = h('p'), light = lamps();
      let seen = 0, done = null;
      const btn = h('button.ld-race', press(() => {
        if (done != null) return;
        const ms = seen ? Math.round(performance.now() - seen) : -1;
        done = ms < 80 ? -1 : ms;
        act('tap', { ms: done });
        vibrate(done < 0 ? 150 : 20);
      }), light, text, sub, sprintRoad());
      box.replaceChildren(btn);
      return (t) => {
        const on = lightAt(L, t);
        if (on === 'green' && !seen) seen = performance.now();
        if (done == null && L.me?.ms != null) done = L.me.ms; // nach dem Neuladen
        if (light.dataset.on !== on) btn.dataset.on = light.dataset.on = on;
        btn.classList.toggle('recorded', done != null);
        btn.classList.toggle('out', done === -1);
        say(text, done === -1 ? 'Fehlstart!' : done != null ? done.toLocaleString('de-DE') + ' ms' : on === 'green' ? 'GAS!' : on === 'yellow' ? 'Gelb …' : 'Warten …');
        say(sub, done != null ? (done < 0 ? 'Nächste Runde klappt es.' : '✓ Zeit erfasst') : on === 'green' ? 'Jetzt tippen!' : 'Tippe erst bei Grün');
      };
    }
    // ---- Hütchenspiel
    function leadPearls() {
      const r = ring(), chosen = new Set(), hint = h('p', 'Tippe auf zwei Hütchen.');
      const all = slots((i) => h('button.ld-cupkey', { ...press(() => {
        if (chosen.size === 2) return;
        if (chosen.has(i)) { chosen.delete(i); random.disabled = false; all[i].classList.remove('up', 'chosen'); say(hint,'Tippe auf zwei Hütchen.'); return; }
        random.disabled = true;
        chosen.add(i); all[i].classList.add('up', 'chosen'); vibrate(20);
        say(hint,chosen.size===1?'Noch ein Hütchen wählen':'Beide Perlen versteckt');
        if (chosen.size === 2) { all.forEach((x) => { x.disabled = true; }); act('cup', { key: slots((x) => x).find((x) => !chosen.has(x)) }); }
      }), 'aria-label': 'Hütchen ' + (i + 1) }, cup(true)));
      const random = h('button', press(() => {
        if (chosen.size || random.disabled) return;
        random.disabled = true; act('random');
      }), 'Zufällig verstecken');
      box.replaceChildren(h('div.ld-top', h('strong', 'Wo legst du die zwei Perlen hin?'), r.el), h('div.ld-cups', all), hint, h('div.ld-shuffle', random));
      return (t) => r.set(L.until - t, T.lead.shell);
    }
    function leadMix() {
      const c = mixCups(), left = h('strong'), NAMES = ['Links', 'Mitte', 'Rechts'];
      const keys = PAIRS.map(([a, b], i) => h('button.ld-swap', { ...press((e) => { if (e.currentTarget.disabled) return; vibrate(12); act('swap', { key: i }); }), 'aria-label': NAMES[a] + ' und ' + NAMES[b] + ' tauschen' },
        h('span', { 'aria-hidden': 'true' }, slots((x) => h('i' + (x === a || x === b ? '.on' : '')))), h('small', NAMES[a] + ' ⇄ ' + NAMES[b])));
      const fake = h('button.ld-fake', press(() => { if (fake.disabled) return; fake.disabled = true; act('fake'); }), 'Antäuschen');
      const random = h('button', press(() => { if (!random.disabled) { vibrate(12); act('random'); } }), 'Zufallstausch');
      box.replaceChildren(left, c.el, h('div.ld-swaps', keys), h('div.ld-shuffle', random, fake));
      return (t) => {
        const rest = L.count - L.swaps.length, open = rest > 0 && L.tail - t <= 2 * L.pace;
        c.set(L, t);
        say(left, rest > 0 ? 'Misch! Noch ' + rest + '×' : 'Fertig gemischt!');
        keys.forEach((b) => { b.disabled = !open; });
        random.disabled = !open;
        fake.disabled = !open || !!L.faked;
      };
    }
    function watchMix() {
      const c = mixCups();
      box.replaceChildren(h('strong', 'Nicht aus den Augen lassen!'), c.el);
      return (t) => c.set(L, t);
    }
    function guess() {
      const time = h('i');
      let used = L.me?.key;
      const all = slots((i) => h('button.ld-cupkey', { ...press(() => { if (used != null) return; used = i; mark(); vibrate(20); act('tap', { key: i }); }), 'aria-label': 'Hütchen ' + (i + 1) }, cup()));
      const prompt = h('strong');
      const mark = () => {
        say(prompt,used==null?'Wo liegt eine Perle?':'✓ Tipp gespeichert');
        all.forEach((b, i) => { b.classList.toggle('chosen', i === used); b.disabled = used != null; });
      };
      box.replaceChildren(prompt, h('div.ld-cups', all), h('div.ld-time', time));
      mark();
      return (t) => { time.style.transform = 'scaleX(' + part(L.until - t, T.guess) + ')'; };
    }
    // ---- Kommando!
    function leadOrder() {
      const r = ring(), must = L.mustReal;
      let used = false;
      const row = (real) => h('div.ld-orders' + (real ? '.real' : ''), h('b', real ? 'Mit „Kommando!“' : 'Ohne'), h('div', ARROWS.map((a, i) => {
        const btn = h('button', { ...press(() => { if (used || btn.disabled) return; used = true; btn.classList.add('chosen'); vibrate(20); act('order', { key: i, real }); }),
          disabled: !real && must, 'aria-label': (real ? 'Kommando ' : 'Ohne Kommando ') + WAYS[i] }, a);
        return btn;
      })));
      box.replaceChildren(h('div.ld-top', h('strong', 'Befehl ' + (L.turn + 1) + ' von 3'), r.el), row(true), row(false), must ? h('p', 'Der letzte Befehl muss echt sein.') : '');
      return (t) => r.set(L.until - t, T.lead.order);
    }
    function follow() {
      const { dir, real } = L.cmd, from = L.from, head = h('strong.ld-call', 'Achtung …'), time = h('i');
      let used = L.me?.key, shown = false;
      const keys = h('div.ld-cross', ARROWS.map((a, i) => {
        const btn = h('button', { ...press(() => {
          if (used != null || serverTime() < from) return;
          used = i; mark(); vibrate(20); act('tap', { key: i });
        }), 'aria-label': WAYS[i] }, a);
        return btn;
      }));
      const mark = () => Array.from(keys.children).forEach((b,i)=>{
        b.classList.toggle('chosen',i===used);
        b.disabled = used!=null || !shown;
      });
      mark();
      keys.append(h('span.ld-step', (L.turn+1)+' / 3'));
      box.replaceChildren(head, h('div.ld-time', time), keys);
      return (t) => {
        if (!shown && t >= from) { shown = true; mark(); head.replaceChildren(...(real ? [h('mark', 'Kommando!')] : []), h('b', ARROWS[dir])); }
        time.style.transform = 'scaleX(' + part(L.until - t, T.act) + ')';
      };
    }
    // ---- Ochs am Berg
    function leadOx() {
      const r = ring(), beast = ox(), hint = h('p');
      let sent = -1, stared = 0; // für welche Laufstrecke schon umgedreht und hingeschaut wurde
      const go = h('button.ld-go', press(() => {
        if (go.disabled) return;
        go.disabled = true; vibrate(30);
        if (L.look) { stared = L.look.start; act('look'); } else { sent = L.free; act('go'); }
      }), 'Umdrehen!');
      const fake = h('button.ld-fake', press(() => { if (fake.disabled) return; fake.disabled = true; act('fake'); }), 'Antäuschen');
      box.replaceChildren(h('div.ld-top', beast, r.el), hint, h('div.ld-keys', go, fake));
      return (t) => {
        const open = !L.look && !L.won && sent !== L.free && t >= L.free + T.rest && t < L.ends - T.rest;
        const half = !!L.look && !L.look.at && !L.won, is = oxAt(L, t);
        if (box.dataset.ox !== is) box.dataset.ox = beast.dataset.is = is;
        box.style.setProperty('--d', is === 'turn' ? thrill(L, t).toFixed(3) : 0);
        go.disabled = half ? stared === L.look.start || t < L.look.start + 100 : !open;
        go.classList.toggle('stare', half);
        say(go, half || is === 'look' ? 'Hinschauen!' : 'Umdrehen!');
        fake.disabled = !open || !!(L.fakeAt && t < L.fakeAt + 1500);
        if (half) r.set((L.look.due || t) + T.snap - t, T.turn); else r.set(L.look || L.won ? 0 : Math.min(L.free + T.lead.ochs, L.ends) - t, T.lead.ochs);
        say(hint, L.won ? 'Runde vorbei!' : half ? 'Lass sie zappeln … und dann schau hin!' : L.look ? 'Wen erwischst du?' : 'Wann drehst du dich um?');
      };
    }
    function runner() {
      const beast = ox(), bar = h('i'), man = h('span.ld-me', face(me)), text = h('strong'), hold = h('span', 'Halten zum Laufen');
      let held = false, over = false, hitAt = L.me?.hitAt || 0, hurt = 0, beat = 0;
      function down() {
        if (held || over || L.won || (L.me?.hitAt && L.me.hitAt === L.look?.at)) return; // schon erwischt: erst wieder, wenn der Ochse wegschaut
        held = true; btn.classList.add('held'); act('down');
      }
      function up() { if (!held) return; held = false; btn.classList.remove('held'); if (!over) act('up'); }
      const release = e => { if (e.isPrimary) up(); };
      const btn = h('button.ld-hold', { type: 'button', onpointerup: release, onpointercancel: release, onlostpointercapture: release, onblur: up, oncontextmenu: (e) => e.preventDefault(),
        onpointerdown: (e) => { if (e.button !== 0 || !e.isPrimary) return; try { btn.setPointerCapture(e.pointerId); } catch { /* Zeiger schon weg */ } down(); },
        onkeydown: (e) => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); if (!e.repeat) down(); } }, onkeyup: (e) => { if (e.key === ' ' || e.key === 'Enter') up(); } }, hold);
      box.replaceChildren(h('div.ld-top', beast, text), h('div.ld-track', bar, man, h('b', '🏁')), btn);
      return (t) => {
        const r = L.me || {}, is = oxAt(L, t), at = posAt(L, r, t), risk = is === 'turn' && !L.won;
        if (box.dataset.ox!==is) { box.dataset.ox = beast.dataset.is = is; beat = 0; if (is === 'look' && held) vibrate(40); }
        box.style.setProperty('--d', risk ? thrill(L, t).toFixed(3) : 0);
        if (risk && held && t >= beat) { beat = t + 620 - 380 * thrill(L, t); vibrate(18); } // Herzklopfen, wer jetzt noch läuft
        man.classList.toggle('run', held && !over && !L.won && is !== 'look');
        man.style.left = bar.style.width = at + '%';
        if (r.hitAt && r.hitAt !== hitAt) { hitAt = r.hitAt; held = false; hurt = t + 1100; btn.classList.remove('held'); vibrate([80, 40, 80]); }
        btn.classList.toggle('caught', t < hurt);
        if (L.won && !r.fin) { over = false; held = false; btn.disabled = true; btn.classList.remove('held'); } // jemand war schneller
        else if ((r.fin || at >= GOAL) && !over) { over = true; btn.disabled = true; vibrate(40); ArcadeFx.burst(btn, { count: 20, reach: 120, chars: ['🏁', '★', '✦'] }); }
        say(text, over ? 'Im Ziel!' : L.won ? 'Runde vorbei!' : t < hurt ? 'Erwischt! Zurück!' : is === 'look' ? 'Stillhalten!' : risk ? 'Riskant! Weiter oder stehen?' : 'Lauf! · '+Math.floor(at)+' %');
        say(hold, over || L.won ? '🏁' : t < hurt ? 'Erwischt!' : is === 'look' ? (held ? 'Loslassen!' : 'Stillhalten!') : held ? 'Du läufst …' : 'Halten zum Laufen');
      };
    }
    function frame() {
      if (!root.isConnected) return;
      const k = phaseKey(L);
      if (k !== key) {
        key = k;
        box.className = 'ld ld-' + L.kind + ' is-' + L.phase + (L.lead && L.phase !== 'draw' ? ' boss' : '');
        delete box.dataset.ox;
        tick = screens[L.phase === 'go' ? 'wait' : L.phase]();
      }
      tick?.(serverTime());
      requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
    return { sync };
  }

  // ================================================================ Beamer
  /** Gibt { update(live) } zurück. Die Personen stehen in derselben Reihenfolge wie live.rows */
  function host(box, g, audio, clock) {
    let L = g.live, key = '', tick = null;
    const stage = h('div.ld-stage');
    box.append(stage);
    const people = g.rows, nth = (no) => people.findIndex((p) => p.no === no);
    const isBoss = (i) => !!L.leader && people[i].no === L.leader.no;
    const bossChip = () => h('div.ld-boss', h('span', '👑'), L.leader ? face(L.leader) : h('span', '🤖'), h('b', bossName(L)));
    const center = (...kids) => h('div.ld-center', kids);
    /** Alle Mitspielenden als kleine Schilder; set(i, Text, Klasse) */
    function chips() {
      const list = people.map((p, i) => {
        if (isBoss(i)) return null;
        const state = h('span');
        return { state, el: h('div', face(p), h('b', p.name), state), was: '' };
      });
      const el = h('div.ld-chips' + (people.length > 24 ? '.many' : ''), list.filter(Boolean).map((c) => c.el));
      return { el, set(i, text, cls = '') { const c = list[i]; if (!c || c.was === text + cls) return; c.was = text + cls; c.state.textContent = text; c.el.className = cls; } };
    }
    const marks = (c) => () => L.rows.forEach((r, i) => c.set(i, r.done ? '•' : '✓'.repeat(r.good || 0)));
    function scene(c, ...kids) { stage.replaceChildren(bossChip(), center(...kids), c.el); }
    function islandsHost(){
      const c=chips(), bar=h('i'), reveal=L.phase==='eruption';
      scene(c,h('strong',reveal?islands[L.sink][1]+' versinkt!':L.phase==='change'?'Erste Zählung · Jetzt wechseln?':'Wählt eure Insel!'),
        archipelago(L).el,h('div.ld-time',bar));
      if(reveal) audio?.sfx('arcadeHit','lava');
      return t=>{
        bar.style.transform='scaleX('+part(L.until-t,T[L.phase])+')';
        L.rows.forEach((r,i)=>c.set(i,reveal && r.key!=null?islands[r.key][0]+' +'+LeaderRules.islandPoints(L,r.key):r.done?'✓':''));
      };
    }
    function pizzaHost(){
      const c=chips(), bar=h('i'), title=h('strong',orderName(L)), plate=h('div.ld-plate',h('span','🍕'));
      scene(c,title,plate,h('div.ld-time',bar));
      let shown=false;
      return t=>{
        if(!shown && L.pie && t>=L.from){
          shown=true;
          say(title,orderName(L)+' · 3 × '+food[L.topping].join(' '));
          const board=pizza(L);
          if(L.phase==='served') board.tiles.forEach((tile,i)=>tile.classList.toggle('answer',L.pie[i]===L.topping));
          plate.replaceChildren(board.el);
          if(L.phase==='bake') audio?.sfx('arcadeHit','pizza');
        }
        bar.style.transform='scaleX('+part(L.until-t,L.until-L.from)+')';
        L.rows.forEach((r,i)=>c.set(i,!L.pie?'★ '+r.good:r.ok?'✓':r.ok===false?'×':r.found+'/3',r.ok?'good':r.ok===false?'bad':''));
      };
    }

    const screens = {
      islands:islandsHost, change:islandsHost, eruption:islandsHost,
      menu:pizzaHost, bake:pizzaHost, served:pizzaHost,
      start() { stage.replaceChildren(); return null; },
      draw() {
        const name = h('strong'), pic = h('div.ld-wheel'), text = h('p', ' '), card = h('div.ld-draw', h('small', 'Runde ' + L.round + ' von ' + L.rounds), pic, name, text);
        const win = L.leader ? nth(L.leader.no) : -1, n = people.length;
        let last = -1, landed = false;
        stage.replaceChildren(card);
        const show = (p) => { pic.replaceChildren(face(p)); name.textContent = p.name; };
        return (t) => {
          if (landed) return;
          const p = part(t - L.from, SPIN);
          if (L.leader && p < 1 && !prefersReducedMotion()) { // wird langsamer und bleibt bei der ausgelosten Person stehen
            const left = Math.floor(Math.max(1, Math.ceil(16 / n)) * n * (1 - p) ** 2.2), i = (((win - left) % n) + n) % n;
            if (i !== last) { last = i; show(people[i]); audio?.sfx('arcadeReady', 3); }
            return;
          }
          landed = true;
          if (L.leader) { show(people[win]); name.textContent = '👑 ' + L.leader.name + ' leitet diese Runde!'; audio?.sfx('arcadeSurprise'); }
          else { pic.replaceChildren(h('span', '🤖')); name.textContent = 'Die Automatik leitet diese Runde'; }
          card.classList.add('landed');
          text.textContent = games[L.kind].play;
        };
      },
      trust() {
        const time = h('i');
        stage.replaceChildren(bossChip(), center(h('div.ld-emoji', '🤝'), h('strong', bossName(L) + ' wählt eine Vertrauensperson …'),
          h('p', 'Beide bekommen in dieser Runde dieselben Punkte. Wer es ist, erfahrt ihr am Ende.'), h('div.ld-time', time)));
        return (t) => { time.style.transform = 'scaleX(' + part(L.until - t, T.lead.trust) + ')'; };
      },
      wait() {
        const light = lamps(), text = h('strong'), c = chips(), road = sprintRoad();
        let was = '';
        scene(c, light, text, road);
        return (t) => {
          const on = lightAt(L, t);
          if (on !== was) {
            was = on; road.dataset.on = light.dataset.on = stage.dataset.on = on;
            text.textContent = on === 'green' ? 'GAS!' : on === 'yellow' ? 'Gelb …?' : 'Warten …';
            if (on === 'green') audio?.sfx('arcadeHit', L.kind); else if (on === 'yellow') audio?.sfx('arcadeReady', 1);
          }
          L.rows.forEach((r, i) => c.set(i, r.ms == null ? '' : r.ms < 0 ? 'Fehlstart' : r.ms + ' ms', r.ms == null ? '' : r.ms < 0 ? 'bad' : 'good'));
        };
      },
      hide() { scene(chips(), h('div.ld-cups', slots(() => h('div.ld-slot', cup()))), h('strong', bossName(L) + ' legt zwei Perlen …')); return null; },
      show() {
        const c = openCups(L);
        scene(chips(), c.el, h('strong', 'Merkt euch, wo die Perlen liegen!'));
        audio?.sfx('arcadeHit', L.kind);
        return (t) => c.set(t);
      },
      mix() {
        const c = mixCups();
        let heard = 0;
        scene(chips(), c.el, h('strong', 'Nicht aus den Augen lassen!'));
        return (t) => {
          c.set(L, t);
          const begun = L.swaps.filter((m) => t >= m.at).length;
          if (begun > heard) { heard = begun; audio?.sfx('arcadeReady', 1 + (begun % 3)); }
        };
      },
      guess() {
        const c = chips(), time = h('i');
        scene(c, h('div.ld-cups', slots(() => h('div.ld-slot', cup()))), h('strong', 'Wo liegt eine Perle?'), h('div.ld-time', time));
        return (t) => {
          time.style.transform = 'scaleX(' + part(L.until - t, T.guess) + ')';
          L.rows.forEach((r, i) => c.set(i, r.done ? '✓' : '', r.done ? 'good' : ''));
        };
      },
      order() { const c = chips(); scene(c, h('strong', 'Befehl ' + (L.turn + 1) + ' von 3'), h('div.ld-big', '…')); return marks(c); },
      act() {
        const c = chips(), big = h('div.ld-big', '…'), call = h('strong', 'Achtung …'), paint = marks(c);
        let shown = false;
        scene(c, call, big);
        return (t) => {
          if (!shown && t >= L.from) {
            shown = true; big.textContent = ARROWS[L.cmd.dir]; big.classList.toggle('real', L.cmd.real); call.textContent = L.cmd.real ? 'Kommando!' : ' ';
            audio?.sfx('arcadeReady', L.cmd.real ? 1 : 3);
          }
          paint();
        };
      },
      check() {
        const c = chips();
        scene(c, h('strong', L.cmd.real ? 'Kommando!' : 'Kein Kommando!'), h('div.ld-big' + (L.cmd.real ? '.real' : ''), ARROWS[L.cmd.dir]));
        L.rows.forEach((r, i) => c.set(i, r.ok ? '✓' : '✗', r.ok ? 'good' : 'bad'));
        audio?.sfx('arcadeHit', L.kind);
        return null;
      },
      run() {
        const beast = ox(), text = h('strong'), field = h('div.ld-field');
        const lanes = people.map((p, i) => { if (isBoss(i)) return null; const r = h('div.ld-runner', face(p), h('b', p.name)); field.append(h('div', r)); return r; });
        if (lanes.length > 13) field.classList.add('many');
        let was = '', beat = 0, won = false;
        const meadow = h('div.ld-meadow', field, h('div.ld-hill', beast, text), h('div.ld-gaze', { 'aria-hidden': 'true' }));
        stage.replaceChildren(bossChip(), meadow);
        return (t) => {
          const is = L.won ? 'away' : oxAt(L, t), d = is === 'turn' ? thrill(L, t) : 0;
          stage.style.setProperty('--d', d.toFixed(3));
          if (is === 'turn' && t >= beat) { beat = t + 640 - 400 * d; audio?.sfx('arcadeDrum', d > .5); } // Herzklopfen, immer schneller
          if (L.won && !won) {
            won = true;
            const first = people.filter((p) => L.won.includes(p.no));
            stage.classList.add('won');
            meadow.append(h('div.ld-win', h('span', '🏁'), first.slice(0, 4).map((p) => face(p)), h('strong', first.length === 1 ? first[0].name + ' ist im Ziel!' : 'Im Ziel!'), h('em', '+' + LeaderRules.WIN)));
            ArcadeFx.burst(meadow.lastChild, { count: 34, reach: 320, chars: ['🏁', '★', '✦', '🎉'] });
            audio?.sfx('arcadeHit', 'ochs');
          }
          if (is !== was) {
            was = is; beast.dataset.is = stage.dataset.ox = is;
            text.textContent = is === 'look' ? 'Stillhalten!' : is === 'turn' ? 'Achtung!' : '';
            if (is === 'look') audio?.sfx('arcadeMiss'); else if (is === 'turn') { beat = t + 500; audio?.sfx('arcadeReady', 1); }
          }
          L.rows.forEach((r, i) => {
            if (!lanes[i]) return;
            lanes[i].style.left = posAt(L, r, t) + '%';
            lanes[i].classList.toggle('run', r.since != null && is !== 'look');
            lanes[i].classList.toggle('risk', r.since != null && is === 'turn');
            lanes[i].classList.toggle('fin', !!r.fin);
            lanes[i].classList.toggle('caught', !!r.hitAt && t < r.hitAt + 1700);
          });
        };
      },
      result() {
        const rows = L.rows.map((r, i) => ({ ...r, p: people[i], boss: isBoss(i) })), players = rows.filter((r) => !r.boss);
        const top = {
          lava() { return ['🌋',islands[L.sink][1]+' versenkt · '+players.filter(r=>r.got).length+' gerettet']; },
          pizza() { return ['🍕','Pizzen geschafft · '+players.reduce((sum,r)=>sum+r.got,0)]; },
          signal() { const a = players.filter((r) => r.ms > 0).sort((x, y) => x.ms - y.ms)[0]; return a ? ['⚡', a.p.name + ' war am schnellsten: ' + a.ms + ' ms'] : ['🙈', 'Niemand ist losgefahren']; },
          shell() { const n = players.filter((r) => r.key != null && r.key !== L.empty).length; return ['', n ? n + (n === 1 ? ' Person hat' : ' Personen haben') + ' eine Perle gefunden' : 'Niemand hat eine Perle gefunden']; },
          order() { const n = players.filter((r) => r.got === 3).length; return ['📣', n ? n + (n === 1 ? ' Person hatte' : ' Personen hatten') + ' alles richtig' : 'Niemand hatte alles richtig']; },
          ochs() { const a = players.filter((r) => r.fin).sort((x, y) => x.fin - y.fin)[0]; return a ? ['🏁', a.p.name + ' war zuerst im Ziel'] : ['🐂', 'Niemand kam ins Ziel']; },
        }[L.kind]();
        const votes = (i) => { const n = players.filter((r) => r.key === i).length; return n + (n === 1 ? ' Stimme' : ' Stimmen'); };
        const cups = L.kind === 'shell' ? h('div.ld-cups', slots((i) => h('div.ld-slot.up' + (i !== L.empty ? '.win' : ''), cup(i !== L.empty), h('small', votes(i))))) : null;
        const boss = rows.find((r) => r.boss), sorted = rows.slice().sort((a, b) => b.hits - a.hits), best = Math.max(1, sorted[0].hits);
        stage.replaceChildren(h('div.ld-sum',
          h('div.ld-head', cups || h('span.ld-emoji', top[0]), h('strong', top[1]),
            boss && L.trust ? h('div.ld-pair', h('span', '👑'), face(L.leader), h('b', L.leader.name), h('span', L.trustAuto ? '🎲' : '🤝'), face(L.trust), h('b', L.trust.name), h('em', 'je +' + boss.got)) : null,
            L.own && L.fooled ? h('p', L.fooled + (L.kind === 'shell' ? ' % lagen daneben' : ' % sind hereingefallen')) : null),
          h('div.ld-table', h('small', 'Stand nach Runde ' + L.round + ' von ' + L.rounds), sorted.slice(0, 8).map((r) =>
            h('div', face(r.p), h('b', r.p.name), h('i', h('u', { style: { width: (100 * r.hits) / best + '%' } })), h('span', r.got ? '+' + r.got : ''), h('strong', String(r.hits)))))));
        audio?.sfx('arcadeHit', L.kind);
        return null;
      },
      end() { stage.replaceChildren(); return null; },
    };
    function frame() {
      if (!box.isConnected) return;
      const k = phaseKey(L);
      if (k !== key) {
        key = k;
        stage.className = 'ld-stage ld-' + L.kind + ' is-' + L.phase;
        delete stage.dataset.on; delete stage.dataset.ox;
        tick = screens[L.phase === 'go' ? 'wait' : L.phase]();
        if (L.round) say(clock, 'Runde ' + L.round + ' von ' + L.rounds);
      }
      tick?.(serverTime());
      requestAnimationFrame(frame);
    }
    frame();
    return { update(next) { if (next.v >= L.v) L = next; } };
  }
  return { pad, host };
})();
