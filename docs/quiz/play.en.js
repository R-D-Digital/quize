// Touch-Spiele für die Teilnehmeransicht und die eingebettete Handyvorschau.
const lastRace = new Map();
function renderSprintFinal() {
  const { mine, team } = state.sprintFinal;
  setScreen('sprint-final:' + state.phase + ':' + mine?.rank + ':' + team?.rank, () => shell(h('div.s-center.screen-in',
    h('h2', !mine ? 'No valid time' : mine.rank === 1 ? 'Traffic Light Start won!' : 'Rank ' + mine.rank + ' in Traffic Light Start'),
    raceSummary(mine), team ? h('b', 'Team rank ' + team.rank + ' · Ø ' + team.ms.toLocaleString('en-GB') + ' ms') : null,
    state.phase === 'ended' ? h('button.btn.primary', { onclick: () => leave('') }, 'New code') : null)));
}
function raceSummary(race) {
  if (!race?.times) return null;
  return h('div.mg-summary', h('strong', race.ms.toLocaleString('en-GB') + ' ms'),
    h('div', race.times.map(t => t.toLocaleString('en-GB')).join(' + ') + ' ms'));
}

function buildMiniGame(q) {
  const game = MiniGames.games[q.mini];
  const status = h('div.mg-status', { role: 'status' });
  const tools = h('div.mg-tools');
  const root = h('div.mg', h('p.mg-rule', game.rule), status);
  const action = (label, run) => h('button.btn', { type: 'button', onclick: run }, label);
  let busy = false;
  async function finish(value) {
    if (busy || !root.isConnected || active !== q) return;
    busy = true;
    root.classList.add('sending');
    status.textContent = 'Sending …';
    const ok = await sendAnswer(PREVIEW ? [value.pass ? 1 : 0] : value);
    if (!ok && root.isConnected) {
      busy = false;
      root.classList.remove('sending');
      status.textContent = 'Sending failed';
      tools.replaceChildren(action('Send again', () => finish(value)));
    }
  }
  if (q.mini === 'sprint') {
    root.append(racePad(q, status, finish), tools);
    return root;
  }
  const p = MiniGames.puzzle(q);
  const moves = [];
  const history = [];
  const progress = h('div.mg-progress', { 'aria-hidden': 'true' },
    Array.from({length:p.sequence?.length || 0}, () => h('i')));
  const replay = action('Play it', play);
  const undo = action('↶ Undo', () => {
    if (!ready || busy) return;
    if (p.stops) moves.pop();
    else if (history.length) return tap(history.pop(), true);
    draw();
  });
  const board = h('div.mg-grid.' + q.mini, { style: { '--size': p.size } });
  let playing = false, ready, mask = p.mask;
  const cells = Array.from({ length: p.size ** 2 }, (_, i) =>
    h('button.mg-cell', { type: 'button', style: { '--tone': ['#7043de','#087b73','#bd375e','#995100'][i % 4] },
      onclick: p.stops ? null : () => tap(i) }));
  board.append(...cells);
  /** Klangfolge: Vor und während des Vorspielens sind die Tasten gesperrt und blass, sonst tippt man ins Leere */
  function setReady(on) {
    ready = on;
    if (p.sequence) cells.forEach(c => { c.disabled = !on; });
  }
  setReady(!p.sequence);
  function pulse(el, frames, duration = 270, delay = 0) {
    if (!el.animate || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    el.getAnimations().filter(a => a.id === 'mg').forEach(a => a.cancel());
    el.animate(frames, { id:'mg', duration, delay });
  }
  const pop = {scale:['1','.88','1.05','1']};
  function sequenceAt(n) {
    Array.from(progress.children).forEach((el,k) => el.classList.toggle('filled', k<n));
  }
  function draw() {
    const next = p.stops?.findIndex(i => !moves.includes(i));
    undo.disabled = !(p.stops ? moves : history).length;
    if (p.sequence) sequenceAt(moves.length);
    cells.forEach((cell, i) => {
      const step = moves.indexOf(i);
      const on = p.stops ? step >= 0 : !!(mask & (1 << i));
      cell.classList.toggle('on', on);
      cell.classList.toggle('head', !!p.stops && moves.at(-1) === i);
      if (p.stops) {
        cell.classList.toggle('next', p.stops[next] === i);
        for (const [dir,delta] of Object.entries({east:1,west:-1,north:-4,south:4}))
          cell.classList.toggle(dir, on && moves[step+1] === i+delta);
      }
      if (p.mask) cell.setAttribute('aria-pressed', String(on));
      const number = p.stops ? p.stops.indexOf(i) + 1 : 0;
      cell.textContent = p.sequence ? ['●','▲','◆','■'][i] : p.stops ? number || (on ? '✦' : '·') : on ? '☀' : '○';
      cell.setAttribute('aria-label', p.sequence ? 'Button ' + (i + 1) : 'Square ' + (i + 1) +
        (p.stops ? (number ? ', stop ' + number : '') + (on ? ', visited' : '') : on ? ', on' : ', off'));
    });
    const lit = mask?.toString(2).replaceAll('0', '').length;
    status.textContent = p.stops ? (!moves.length ? 'Start at 1 · Drag or tap' :
      moves.length + '/16 Felder' + (next<0 ? ' · Finish!' : ' · Continue to ' + (next+1))) :
      p.sequence ? (ready ? moves.length + ' / ' + p.sequence.length + ' buttons' : 'Tap “Play it”') :
      lit + (lit===1 ? ' light on' : ' lights on') + ' · ' + history.length + (history.length===1?' move':' moves');
  }
  function flash(i) {
    const cell = cells[i];
    clearTimeout(cell.flashTimer);
    pulse(cell,pop);
    cell.classList.add('flash');
    playerAudio?.sfx('scale', i / 3);
    cell.flashTimer = setTimeout(() => cell.classList.remove('flash'), 310);
  }
  async function play() {
    if (playing || busy) return;
    playing = true;
    replay.disabled = true;
    replay.textContent = 'Listen …';
    setReady(false);
    moves.length = 0;
    sequenceAt(0);
    cells.forEach(c => c.classList.remove('flash'));
    status.textContent = 'Remember the sequence …';
    await new Promise(resolve => setTimeout(resolve, 360));
    for (const [k,i] of p.sequence.entries()) {
      if (!root.isConnected || busy) return;
      sequenceAt(k+1);
      flash(i);
      await new Promise(resolve => setTimeout(resolve, 535));
    }
    playing = false;
    if (busy) return;
    replay.disabled = false;
    replay.textContent = 'Repeat';
    sequenceAt(0);
    setReady(true);
    status.textContent = 'Your turn!';
  }
  function tap(i, reversing = false) {
    if (!ready || busy) return;
    if (p.sequence) {
      flash(i);
      if (p.sequence[moves.length] !== i) {
        moves.length = 0;
        sequenceAt(0);
        pulse(board,{translate:['0','-5px','5px','-3px','0']});
        status.textContent = 'From the start again!';
        vibrate(70);
        return;
      }
      moves.push(i);
    } else if (p.stops) {
      if (moves.at(-1) === i) return draw();
      if (moves.length > 1 && moves.at(-2) === i) moves.pop();
      else if (MiniGames.canVisit(p.stops, moves, i)) moves.push(i);
      else {
        pulse(cells[i],{scale:['1','.86','1']});
        status.textContent = !moves.length ? 'Start at 1' : moves.includes(i) ? 'Already visited · go back a step?' :
          i === p.stops.at(-1) && moves.length<15 ? 'The finish comes last' :
          p.stops.includes(i) && i!==p.stops.find(s=>!moves.includes(s)) ? 'Mind the order' : 'Only horizontally or vertically';
        return;
      }
      pulse(cells[i],pop,180);
    } else {
      if (!reversing) history.push(i);
      const before = mask;
      mask = MiniGames.toggle(mask, i);
      cells.forEach((c,j) => { if ((before^mask) & (1<<j)) pulse(c,pop,300,j===i?0:60); });
      // Zweimal derselbe Schalter hebt sich auf, die Reihenfolge ist egal.
      if (moves.includes(i)) moves.splice(moves.indexOf(i), 1);
      else moves.push(i);
    }
    vibrate(12);
    draw();
    if (MiniGames.solved(q, moves)) {
      setReady(false);
      finish({ moves: moves.slice() });
    }
  }
  if (p.stops) {
    let pointer = null, last = -1;
    const visit = e => {
      const i = cells.indexOf(document.elementFromPoint(e.clientX, e.clientY));
      if (i >= 0 && i !== last) { last = i; tap(i); }
    };
    board.onpointerdown = e => {
      if (!e.isPrimary || e.button !== 0) return;
      board.setPointerCapture(e.pointerId);
      pointer = e.pointerId;
      last = -1;
      visit(e);
    };
    board.onpointermove = e => {
      if (pointer !== e.pointerId) return;
      // Bei schnellen Bewegungen auch die zwischen zwei Bildern erfassten Felder prüfen.
      for (const point of e.getCoalescedEvents?.() || []) visit(point);
      visit(e);
    };
    board.onlostpointercapture = () => { pointer = null; };
    cells.forEach((c, i) => { c.onclick = e => { if (!e.detail) tap(i); }; });
  } else if (p.mask) {
    function preview(index) {
      const affected = index<0 ? 0 : MiniGames.toggle(0,index);
      cells.forEach((c,j) => c.classList.toggle('affected',!!(affected & (1<<j))));
    }
    cells.forEach((cell,i) => {
      cell.onpointerenter = e => { if(e.pointerType==='mouse') preview(i); };
      cell.onpointerleave = cell.onblur = () => preview(-1);
      cell.onfocus = () => { if(cell.matches(':focus-visible')) preview(i); };
    });
  }
  if (p.sequence) {
    root.append(progress);
    replay.classList.add('primary');
  } else tools.append(undo);
  tools.append(p.sequence ? replay : action('Restart', () => {
    if (busy) return;
    history.length = 0;
    moves.length = 0;
    mask = p.mask;
    draw();
  }));
  if (p.sequence && playerAudio) {
    const enabled = () => playerAudio.settings.sfx && !playerAudio.muted;
    const sound = action('', () => {
      const on = !enabled();
      playerAudio.set(on ? { sfx: true, muted: false } : { sfx: false });
      sound.textContent = on ? 'Sound off' : 'Sound on';
    });
    sound.textContent = enabled() ? 'Sound off' : 'Sound on';
    tools.append(sound);
  }
  const pass = action('Pass', () => {
    if (pass.dataset.confirm) return finish({ pass: true });
    pass.dataset.confirm = '1';
    pass.textContent = 'Really pass?';
    setTimeout(() => { delete pass.dataset.confirm; pass.textContent = 'Pass'; }, 2600);
  });
  tools.append(pass);
  root.append(board, tools);
  if (state.team != null || state.classScoring) root.append(h('small.muted', game.team));
  draw();
  return root;
}

// Rennwagen von der Seite, Fahrtrichtung rechts.
const RACE_CAR = '<svg viewBox="0 0 128 46"><path d="M4 8h20v5h-7l3 13H9L11 13H4z" fill="#ffd45c"/><path d="M8 26c16-9 28-11 40-11l9-8h15l11 10c17 1 31 6 39 14v5H8z" fill="#ff4f5e"/><path d="M56 15l6-5h8l7 6z" fill="#17213f"/><g class="helmet"><circle cx="66" cy="9" r="6" fill="#fff"/><path d="M66 7h6v4h-5z" fill="#17213f"/></g><path d="M44 25h44" stroke="#fff" stroke-width="4" stroke-linecap="round"/><g fill="#11182c" stroke="#dfe6f7" stroke-width="3"><circle cx="28" cy="34" r="10"/><circle cx="100" cy="34" r="10"/></g></svg>';
/** Auto mit der eigenen Emoji-Figur am Steuer; in der Vorschau und bei 3D-Figuren mit Helm */
function raceCar() {
  const own = !PREVIEW && me?.name ? emojiFigure(state?.avatar, me.name) : null;
  return h('span.mg-car' + (own ? '.own' : ''), own ? avatarPic(own, '.mg-driver') : null, h('span', { html: RACE_CAR }));
}
function racePad(q, status, finish) {
  const times = [];
  const label = h('strong', 'Start');
  const track = h('div.mg-track', [1,2,3].map(n => h('span', 'Round ' + n)));
  const pad = h('button.mg-launch', { type: 'button' },
    h('span.mg-lights', { 'aria-hidden': 'true' }, h('i'), h('i'), h('i')), label,
    h('span.mg-road', { 'aria-hidden': 'true' }, raceCar()));
  let phase = 'ready', start = 0, timer;
  status.textContent = 'Three rounds · Tap the large area';
  function wait() {
    if (!pad.isConnected) return;
    phase = 'wait';
    track.children[times.length].classList.add('current');
    pad.dataset.phase = phase;
    delete pad.dataset.result;
    label.textContent = 'Wait …';
    status.textContent = 'Round ' + (times.length + 1) + ' of 3';
    timer = setTimeout(() => requestAnimationFrame(() => {
      if (phase !== 'wait' || !pad.isConnected) return;
      phase = 'go';
      pad.dataset.phase = phase;
      label.textContent = 'GO!';
      start = performance.now();
      timer = setTimeout(() => record(MiniGames.MISSED, 'Missed'), MiniGames.MISSED);
    }), 1200 + Math.random() * 2000);
  }
  function record(ms, reason) {
    if (!pad.isConnected) return;
    clearTimeout(timer);
    phase = 'pause';
    pad.dataset.phase = phase;
    pad.dataset.result = reason ? 'miss' : 'hit';
    label.textContent = reason || ms + ' ms';
    const round = track.children[times.length];
    round.className = reason ? 'miss' : 'hit';
    const counted = Math.min(ms, MiniGames.PENALTY);
    round.textContent = (reason ? '× ' : '✓ ') + counted + ' ms';
    round.setAttribute('aria-label', 'Round '+(times.length+1)+', '+(reason || 'Hits')+', '+counted+' ms');
    times.push(ms);
    status.textContent = 'Total · ' + times.reduce((a,b) => a+Math.min(b, MiniGames.PENALTY), 0) + ' ms';
    vibrate(reason ? 80 : 15);
    if (times.length === 3) {
      lastRace.clear();
      lastRace.set(q.id, MiniGames.race(times));
      pad.disabled = true;
      finish({ times });
    } else timer = setTimeout(wait, 1100);
  }
  function hit() {
    if (phase === 'ready') return wait();
    if (phase === 'wait') return record(MiniGames.MISSED, 'False start');
    if (phase !== 'go') return;
    const ms = Math.round(performance.now() - start);
    if (ms < 100) record(MiniGames.MISSED, 'False start');
    else if (ms >= MiniGames.MISSED) record(MiniGames.MISSED, 'Missed');
    else record(ms);
  }
  pad.onpointerdown = e => { if (e.isPrimary && e.button === 0) hit(); };
  pad.onclick = e => { if (!e.detail) hit(); };
  return h('div.mg-flight', pad, track);
}
