/* QuizE – 3D-Abenteuer: Verbindung zwischen Schüler-App (student.js) und 3D-Welt (world/world.js).
   Spielarten: Quiz/Umfrage mit 2–6 Antworten → Tore (mit Bild bis 5; das Südtor ist der Eingang), Wortwolke → Runen-Brunnen, Skala → Trittsteine. Alles andere erscheint als
   Karte über der Landschaft. Frage, Nummer und Antworten stehen nur auf der Tafel in der Mitte;
   das HUD zeigt nur noch eine Statuszeile. Ohne WebGL (oder bei Fehlern) bleibt die normale Ansicht. */
'use strict';

let wDense = false, W = null, WM = null, wLoading = null, wFailed = false, wPicking = false, wPlayers = null, wMode = '', wMenu = false, wEventAt = 0;
const W_VER = (() => { const s = document.currentScript && document.currentScript.src; const m = s && s.match(/[?&]v=([\w-]+)/); return m ? m[1] : ''; })();
const W_OK = (() => { try { const c = document.createElement('canvas'); return !!(window.WebGLRenderingContext && (c.getContext('webgl2') || c.getContext('webgl'))); } catch { return false; } })();

function worldLoad() {
  if (W || wLoading) return wLoading;
  wLoading = import(platformAsset('/world/world.js') + (W_VER ? '?v=' + W_VER : '')).then(async (mod) => {
    WM = mod;
    if (wLoader) { wLoader.step('build'); await wLoader.painted(); }
    W = mod.createWorld({
      onSound: (name,value) => playerAudio?.sfx(name,value),
      onChoose: worldChoose, onSend: worldSend, onZoom: (u) => zoomImage(u), onQuestion: worldQuestionZoom,
      onReady: () => { wReady = true; wLoader?.done(); wLoader = null; },
      // im neuen Raum angekommen → HUD neu zeichnen
      onArrive: () => { screenKey = ''; if (state) render(); },
      // Mehrfachauswahl/Ranking: lokale Auswahl geändert → Statuszeile aktualisieren
      onSelect: () => { screenKey = ''; if (state) render(); vibrate(10); },
      onShield: worldShield,
      onProgress(value) {
        const status = document.querySelector('.w-hud-wrap .w-bar .w-status');
        if (status) status.style.setProperty('--hold', String(value));
      },
    });
    W.hide();
    if (new URLSearchParams(location.search).has('w3debug')) window.__W3 = W; // nur zum Testen
    screenKey = '';
    render();
  }).catch((e) => {
    console.error(e);
    wFailed = true;
    toast('3D-Welt konnte nicht geladen werden – normale Ansicht.', 'error');
    worldOff();
    screenKey = '';
    render();
  });
  return wLoading;
}

/** Ladebild zeigen, bis der erste Raum zu sehen ist (auch nach der Figurenwahl, während das Gerät ihn baut) */
let wLoader = null, wPainted = false, wReady = false, wReadyT = 0;
function worldLoaderOff() { wLoader?.remove(); wLoader = null; }
function worldBody(mode) {
  if (mode === wMode) return;
  wMode = mode;
  const b = document.body.classList;
  b.toggle('in-world', !!mode);
  b.toggle('w-hud', mode === 'hud');
  b.toggle('w-overlay', mode === 'overlay' || mode === 'finish');
  b.toggle('w-finish', mode === 'finish');
  b.toggle('w-picking', mode === 'pick');
}
// Lokale Übung nur nach einer bereits gewerteten, falschen Einzelantwort.
let practice = null;
function canPractice(st) {
  return !!(!st.secondChance && st.self && !st.self.done && !st.teamPace && !st.coop && !st.leaderboard &&
    st.question?.type==='quiz' && st.myAnswer!=null && st.reveal?.wasCorrect===false &&
    Array.isArray(st.reveal.correct) && st.reveal.correct.length && WM?.gameOf(st.question)==='gate');
}
function worldOff() {

  journey=null;
  practice=null;
  worldBody('');
  worldLoaderOff();
  if (W) W.hide();
  worldNext(0);
}

/**
 * Aus render() aufgerufen. true = Bildschirm erledigt (3D + HUD), false = normale Ansicht zeichnen
 * (bei aktivem 3D-Modus als Karte über der Landschaft).
 */
function worldRender(st) {
  const finish=st.layout==='adventure' && st.phase==='ended' && !st.lg && W && isFigure(st.avatar);
  if (!st.world || wFailed || !W_OK || (st.phase === 'ended' && !finish)) { worldOff(); return false; }
  // noch keine Spielfigur (z. B. in 2D mit Emoji-Figur beigetreten) bzw. „Avatar wechseln“: Bilderliste, Welt lädt nebenher
  if (!isFigure(st.avatar) || wPicking) {
    worldLoad();
    if (!wPicking) worldPick(null);
    return true;
  }
  if (!W) {
    worldBody('pick');
    wLoader ||= worldLoader(document.body);
    worldLoad();
    setScreen('w-loading', () => h('div.w-loading'));
    return true;
  }
  if (!wReady && !wReadyT) {
    // erst das Ladebild zeichnen, dann den Raum bauen (das blockiert schwache Geräte kurz)
    wLoader ||= worldLoader(document.body);
    wLoader.step('room');
    wReadyT = setTimeout(() => { wReady = true; wLoader?.done(); wLoader = null; }, 20000); // Notausgang
    wLoader.painted().then(() => { wPainted = true; screenKey = ''; if (state) render(); });
  }
  if (!wReady && !wPainted) { worldBody('pick'); setScreen('w-loading', () => h('div.w-loading')); return true; }
  W.show();
  W.setDense(wDense);
  W.setMe({ pid: me.pid, name: me.name, avatar: st.avatar, team: st.team != null ? st.team : -1 });
  if (practice && (!canPractice(st) || practice.qid!==st.question.id)) practice=null;
  if (practice) {
    const chosen=practice.choice;
    st={...st,practice:true,deadline:0,deadlineTotal:0,startsAt:0,phase:chosen==null?'open':'closed',
      myAnswer:chosen==null?null:[chosen],wEvent:null,shield:null,shields:{key:'q'+practice.qid,list:[]},
      reveal:chosen==null?null:{correct:st.reveal.correct,wasCorrect:st.reveal.correct.includes(chosen),points:0}};
  }
  const d = worldDesc(st);
  W.setScene(d);
  // Ereignis der Lehrkraft (Erdbeben, Eis, …): kurz vibrieren, wenn es losgeht
  const ev = st.wEvent || null;
  if (ev && ev.at !== wEventAt) { wEventAt = ev.at; vibrate([60, 40, 60]); }
  W.setEvent(ev);
  if (st.shields) W.setShields(st.shields.key, st.shields.list);
  W.setMyShield(st.shield || null);
  if(d.finish) W.setPlayers((st.party || []).map(({c,t},i)=>{
    const side=i%2?1:-1;
    return ['party'+i,'',c,t,d.key,side*(i<2?1.55:2.55),i<2?-.6:-2,-side*.22,5];
  }));
  else if (practice) W.setPlayers([]);
  else if (wPlayers) W.setPlayers(wPlayers);
  worldNext(worldNextAt(st, d));
  W.setControl(st.control, !!d.hud);
  if (d.hud) { worldBody('hud'); worldHud(st, d); return true; }
  worldBody(d.finish?'finish':'overlay');
  return false;
}

/** Skala mit mehreren Aussagen im 3D: bisher gewählte Werte (nur lokal, abgesendet wird erst nach der letzten Aussage) */
let wSteps = { qid: null, vals: [] };
function worldSteps(q) {
  if (wSteps.qid !== q.id) wSteps = { qid: q.id, vals: [] };
  return wSteps;
}

/** Spielstand → Szenenbeschreibung für die Welt */
function worldDesc(st) {
  const q = st.question;
  if (st.layout==='adventure' && (st.phase==='ended' || st.self?.done)) {
    const finish=st.cooperative || st.teamPace || st.leaderboard?.team ? 'grotto' : 'treasury';
    return {key:'finish-'+finish,kind:'final',finish,layout:st.layout,hud:false,state:{}};
  }
  if (st.leaderboard || (st.self && st.self.done)) {
    return { key: 'final', kind: 'final', title: st.self && st.self.done ? 'Geschafft!' : 'Zwischenstand', sub: plain(st.title), hud: false, state: {} };
  }
  if (st.phase === 'lobby' || !q) {
    // Start-Countdown: Zeitpunkt in die lokale Uhr der Welt umrechnen (das Nordtor lädt sich auf)
    const launch = st.phase === 'lobby' && st.launchAt ? { launchEnd: performance.now() + (st.launchAt - serverTime()), launchTotal: LAUNCH_MS } : {};
    return { key: 'lobby', kind: 'lobby', title: plain(st.title) || 'QuizE', sub: 'Gleich geht’s los!', hud: true, lobby: true, state: launch };
  }
  const d = WM.describe(q, st.self ? { index: st.index, num: st.self.step, of: st.self.steps } : { index: st.index, num: st.no, of: st.count });
  d.layout = st.layout;
  d.stop = st.stop;
  d.cooperative = !!st.cooperative;
  const votes = st.pace || st.coop;
  d.coopProgress = st.phase === 'closed' ? 1 : votes?.team ? votes.answered / votes.team : 0;
  d.hud = !!d.game;
  d.qboard = true;             // Frage als Pergament-Rolle an der Wand (live zusätzlich groß beim Host)
  // Lückentext: der Server kennt die Wörter, die Welt die Nummern der Karten
  const cardNo = (v) => (q.type === 'gap' && Array.isArray(v) ? v.map((w) => q.words.indexOf(w)) : v);
  const my = cardNo(st.myAnswer);
  const reveal = q.type === 'quiz' && st.reveal ? st.reveal : null;
  const reading = !!(st.startsAt && st.phase === 'open' && st.startsAt - serverTime() > 50);
  // Teamspiel: Wahl bis zum Auflösen änderbar; alle sehen live, wo das Team steht
  const live = st.phase === 'open' && st.coop ? st.coop : null;
  const team = st.reveal && st.reveal.team ? st.reveal.team : null;
  d.change = !!live;
  // Host hat „Antworten ändern“ ausgeschaltet: nach dem Absenden ist die Wahl fest (Teamspiel ausgenommen)
  const fixed = !!st.lockAnswers && !live && my != null;
  // Stimmung (Bildnachbearbeitung): Lesezeit gespannt, offene Frage leicht fokussiert, sonst ruhig
  d.mood = reading ? 'reading' : st.phase === 'open' && d.game ? 'open' : 'calm';
  // Zeitlimit in der lokalen Uhr der Welt: bei 0 wird noch eingeloggt, wo man gerade steht
  const deadlineEnd = st.phase === 'open' && st.deadline && my == null && !reading ? performance.now() + (st.deadline - serverTime()) : 0;
  // Aufgaben mit mehreren Teilen (Ranking, Mehrfachauswahl, Zuordnen, Gruppieren, Lückentext): anteilige Punkte
  const rv = isScored(q) && st.reveal ? st.reveal : null;
  const parts = { deadlineEnd, correct: rv ? cardNo(rv.correct) : null, points: rv ? rv.points : 0 };
  if (d.game === 'gate') {
    const chosen = Array.isArray(my) ? my[0] : typeof my === 'number' ? my : null;
    // Tore bleiben zu; bei der Auflösung (correct) öffnen sich alle – mit grüner bzw. roter Wand dahinter
    d.state = { locked: !!st.spectator || reading || (st.phase === 'closed' && chosen == null && !reveal), chosen, correct: reveal ? reveal.correct : null, points: reveal ? reveal.points : 0, done: !!reveal || (q.type === 'choice' && chosen != null), canChoose: st.phase === 'open', deadlineEnd,
      counts: live && !reading && !st.secret ? live.counts : null,
      majority: !st.classScoring && live?.counts && !reading && !st.secret ? Math.floor(live.team/2)+1 : null, teamOk: team && !team.average ? team.ok : null };
  } else if (d.game === 'estimate') {
    const chosen = typeof my === 'number' ? my : null;
    // ohne Wertung (Quiz-Schalter aus): keine Auflösung – weiter, sobald geschätzt; Schätzung bleibt änderbar
    const free = !isScored(q);
    d.state = { locked: reading || st.phase !== 'open', chosen, correct: rv ? rv.correct : null, points: rv ? rv.points : 0, canChoose: st.phase === 'open' && (live || (free && !fixed) ? true : chosen == null) && !rv, done: !!rv || (free && chosen != null), deadlineEnd,
      team: live ? live.median : team ? team.median : null, teamOk: team && !team.average ? team.ok : null };
  } else if (d.game === 'multi') {
    const chosen = Array.isArray(my) ? my.slice() : null;
    d.state = { locked: reading || st.phase !== 'open', chosen, done: !!rv || !!(chosen && chosen.length), canChoose: st.phase === 'open' && !fixed && !(isScored(q) && chosen), ...parts };
  } else if (d.game === 'rank') {
    const chosen = Array.isArray(my) ? my.slice() : null;
    d.state = { locked: reading || st.phase !== 'open', chosen, canChoose: st.phase === 'open' && !fixed && !(isScored(q) && chosen), done: !!rv || !!chosen, ...parts };
  } else if (d.game === 'carry') {
    const chosen = Array.isArray(my) ? my.slice() : null;
    d.state = { locked: reading || st.phase !== 'open', chosen, canChoose: st.phase === 'open' && !chosen, done: !!rv || !!chosen, ...parts };
  } else if (d.game === 'well') {
    // Wortwolke: live die Wörter der Klasse (wie auf dem Beamer), im eigenen Tempo nur die eigenen
    const mine = Array.isArray(my) ? my : [];
    const done = mine.length > 0;
    // chosen = Anzahl eigener Wörter (HUD neu zeichnen), locked = Lesezeit/geschlossen
    d.state = { words: st.words || mine.map((w) => ({ w, n: 1 })), mine, chosen: mine.length, locked: reading || st.phase !== 'open', done, canChoose: st.phase === 'open' && !reading && entriesLeft(q, mine.length) > 0 };
  } else if (d.game === 'scale' && q.statements) {
    // eine Aussage nach der anderen an der Wand; fertig = Antwort beim Server
    const n = q.statements.length, done = Array.isArray(my) && my.length === n;
    if (!done && worldSteps(q).vals.length >= n) wSteps.vals = []; // z. B. Antworten zurückgesetzt → von vorn
    const k = done ? n - 1 : Math.min(n - 1, worldSteps(q).vals.length);
    d.step = done ? 'done' : k;
    d.title = plain(q.statements[k] || '') || `Aussage ${k + 1}`;
    d.rawTitle = q.statements[k] || '';
    d.sub = `Aussage ${k + 1} von ${n} · ${plain(q.title) || 'Skala'}`;
    d.multiScale = { k, n, done };
    const chosen = done ? my[k] - q.min : null;
    d.state = { locked: reading || st.phase !== 'open', chosen, canChoose: st.phase === 'open' && !done, done };
  } else if (d.game === 'scale') {
    const chosen = typeof my === 'number' ? my - q.min : null;
    d.state = { locked: reading || st.phase !== 'open', chosen, canChoose: st.phase === 'open' && !fixed, done: chosen != null };
  } else {
    const done = q.type === 'content' || q.type === 'video' || (my != null && (!Array.isArray(my) || my.length > 0));
    d.state = { done };
  }
  // Ende des Raums (live: Frage geschlossen) – die Kamera fährt zum richtigen Tor bzw. zeigt die ganze Skala
  if ((!st.self || st.teamPace) && st.phase === 'closed') d.state.ended = true;
  return d;
}

// ---------------------------------------------------------------- HUD: nur eine Statuszeile + Emotes
let wCdTimer = 0;
// Behalte die Übersicht bei Team-Updates, aber nie über einen Aufgabenwechsel.
let journey=null;
function journeyHeader(st,d) {
  const bar=topBar();
  if(d.layout!=='adventure' || !d.game) { journey=null; return bar; }
  const step=d.stop?.step ?? st.self?.step ?? st.index+1, total=d.stop?.total ?? st.self?.steps ?? st.total;
  if (!total || step<1 || step>total) return bar;
  const done=!!(st.practice || st.phase==='closed' || st.pace?.resolved || (!st.pace && st.self && d.state.done));
  const key=[me.code,d.key,step,total].join('/');
  if(journey?.key!==key) journey={key,open:false,stop:WM.destination(d)};
  const route=journey;
  if(route.done!==done) { route.done=done; route.map=null; }
  const label=route.stop.place+' · '+route.stop.region;
  const button=h('button.pill.w-route',{type:'button',title:label,'aria-label':'Reisekarte · '+label,
    'aria-expanded':'false'},
    h('span',{'aria-hidden':'true'},'🗺'),h('span.w-place',route.stop.place));
  const close=()=>{route.open=false;button.setAttribute('aria-expanded','false');panel.remove();};
  const panel=h('button.w-chart',{type:'button','aria-label':label+' · Karte schließen',onclick:close});
  function open() {
    route.open=true;
    route.map ||= WM.journeyMap(step,total,route.stop,done);
    panel.replaceChildren(route.map);
    button.setAttribute('aria-expanded','true');
    bar.append(panel);
  }
  button.onclick=()=>route.open?close():open();
  bar.addEventListener('keydown',e=>{if(e.key==='Escape') close();});
  bar.insertBefore(button,bar.lastElementChild);
  if(gatePanel?.open || wMenu) route.open=false;
  if(route.open) open();
  return bar;
}

let gatePanel = null;
// Hilfen (Steuerung, „Bleib im Kreis …“): beim ersten 3D-Abenteuer auf diesem Gerät an, danach aus. Das „?“ im Menü am Namen schaltet
// sie für die laufende Sitzung um. ms:w3help = { code: erste Sitzung mit Antwort, show: { code, on } }
function helpOn() {
  const p = store.get('ms:w3help') || {};
  return p.show?.code === me?.code ? p.show.on : !p.code || p.code === me?.code;
}
function helpOption() {
  const on = helpOn(), label = on ? 'Hilfen ausblenden' : 'Hilfen anzeigen';
  return h('button.wm-btn.w-helpbtn', { type: 'button', title: label, 'aria-label': label, 'aria-pressed': String(on), onclick: () => {
    closeOptions();
    store.set('ms:w3help', { ...store.get('ms:w3help'), show: { code: me.code, on: !on } });
    screenKey = ''; render();
  } }, '?');
}
/** Steuerung in einer Zeile (Handy/Tablet oder PC) */
function controlHint(st) {
  const touch = window.matchMedia && matchMedia('(pointer: coarse)').matches;
  return st.control === 'stick' ? touch ? '🕹️ Links lenken · rechts wischen = umsehen' : '🕹️ W A S D oder Pfeiltasten = laufen · Maus ziehen oder Q/E = umsehen'
    : touch ? '👆 Antippen = hinlaufen · Wischen = umsehen' : '👆 Klicken = hinlaufen · Maus ziehen oder Q/E = umsehen';
}
function worldHud(st, d) {
  const q = st.question;
  const s = d.state;
  const reveal = q && isScored(q) && st.reveal ? st.reveal : null;
  const partial = !!q && isPartial(q), sentFinal = partial && s.chosen != null; // mit Punkten: abgegeben ist abgegeben
  const kind = reveal ? (s.chosen == null ? 'late' : reveal.wasCorrect ? 'good' : (q.type === 'estimate' || partial) && reveal.points > 0 ? 'near' : 'bad') : '';
  const reading = !!(q && s.locked && st.startsAt && st.startsAt - serverTime() > 50);
  const picks = ['multi', 'rank', 'carry'].includes(d.game), local = picks ? W.localSel : [];
  const dirty = picks ? W.localDirty : false;
  const carry = d.game === 'carry' ? W.localCarry : null;
  const live = d.change && st.coop ? st.coop : null;
  const team = reveal && reveal.team ? reveal.team : null;
  const council = d.game==='gate' && !st.secret && !reading && live?.suggestions;
  const proposals = council ? council.reduce((a,b)=>a+b,0) : 0;
  const courtyard = !st.spectator && d.game === 'gate' && (council || WM.courtyardType(d)) && st.phase === 'open' && !reveal && (s.chosen == null || live);
  if (!courtyard) gatePanel = null;
  else if (gatePanel?.key !== d.key) {
    const budget = st.deadlineTotal || (st.deadline ? st.deadline - Math.max(serverTime(), st.startsAt || 0) : 0);
    gatePanel = {key:d.key, open:budget > 0 && budget <= 10000};
  }
  const help = helpOn();
  if (s.chosen != null && !st.practice && !store.get('ms:w3help')?.code) store.set('ms:w3help', { ...store.get('ms:w3help'), code: me.code }); // hat gespielt
  const key = `w:${help ? 1 : 0}:${st.self?.step}:${st.self?.steps}:${st.total}:${canPractice(st)?1:0}:${st.practice?1:0}:${st.secret?1:0}:${gatePanel?.open}:${d.key}:${d.lobby && st.launchAt ? 'L' + st.launchAt : ''}:${s.chosen}:${kind}:${reading ? 1 : 0}:${st.phase}:${st.score}:${state.qa ? 1 : 0}:${wMenu ? 1 : 0}:${local.join('.')}:${dirty ? 1 : 0}:${carry ? carry.held + '/' + carry.done : ''}:${live ? JSON.stringify(live) : ''}:${team ? team.points : ''}:${JSON.stringify(st.pace)}`;
  const built = setScreen(key, () => {
    let status;
    const tip = (text) => h('div.w-status.go', help ? text : ''); // reine Hilfe: ohne Hilfen bleibt die Zeile weg
    if (d.lobby) {
      const tm = st.team != null ? TEAMS[st.team] : null;
      if (st.launchAt) status = h('div.w-status.go', '🚀 Gleich öffnet sich das große Tor!', help ? [h('br'), h('small', 'Stell dich davor – dahinter wartet die erste Frage.')] : null);
      else status = h('div.w-status', tm ? `${tm.icon} Du spielst im Team ${tm.name}! Gleich geht’s los.` : '⛺ Du bist dabei! Gleich geht’s los.',
        st.secret ? [h('br'), h('small', '🕵 Geheimer Modus: Die anderen siehst du nicht – nur die ‹Lehrkraft›.')] : null,
        help ? [h('br'), h('small', controlHint(st))] : null);
    }
    else if (reading) status = h('div.w-status.read', st.self ? '📖 Lies die Frage ' : '⏳ Gleich geht’s los ', h('b.w-cd'));
    else if (st.pace && team && team.avg) { // Team-Pace „Durchschnitt“: eigenes Ergebnis, dazu der Team-Durchschnitt
      status = h('div.w-status.' + (reveal.wasCorrect ? 'good' : 'bad'), reveal.wasCorrect ? 'Richtig' : q.tf ? 'Daneben' : 'Leider falsch', h('b', ' · +' + (reveal.points || 0) + ' Punkte'),
        h('small', ' · Team-Ø +' + team.points + ' · ' + team.hit + '/' + team.n + ' richtig'));
    } else if (reveal && partial) {
      status = h('div.w-status.' + (kind === 'near' ? 'good' : kind),
        kind === 'late' ? '⏰ Zu spät' : kind === 'good' ? '✓ Alles richtig! ' : `${reveal.hits || 0} von ${reveal.of} richtig `,
        // Mehrfachauswahl: falsche Kreuze kosten Punkte
        q.type === 'quiz' && s.chosen?.length > reveal.hits ? `· ${s.chosen.length - reveal.hits} falsch ` : null,
        reveal.points ? h('b', '+' + reveal.points) : null);
    } else if (st.pace && team) {
      const info = q.type === 'estimate' ? (team.median == null ? 'Keine Schätzung' : 'Median ' + fmtNum(team.median)) :
        team.majority < 0 ? 'Keine Mehrheit' : 'Teamwahl ' + optMark(q, team.majority);
      status = h('div.w-status.' + (team.ok ? 'good' : 'bad'), info, h('b', ' · +' + team.points + ' Punkte'),
        h('small', ' · Lösung ' + (q.type === 'estimate' ? fmtNum(reveal.correct, q.decimals || 0) + ' ' + (q.unit || '') : reveal.correct.map(i => optMark(q, i)).join(', '))));
    } else if (sentFinal && st.phase === 'open' && !st.pace?.resolved) status = h('div.w-status.ok', '🔒 Eingeloggt');
    else if (st.pace?.resolved) status = h('div.w-status.ok', '✓ Gemeinsam geschafft');
    else if (st.pace?.settleAt) status = h('div.w-status.go', 'Keine Mehrheit · Tor wechseln · ', h('b.w-cd'), ' s');
    else if (st.pace && live && d.game === 'estimate') status = h('div.w-status.go',
      live.median == null ? 'Schätzt gemeinsam auf dem Zahlenpfad' : 'Team-Median ' + fmtNum(live.median) + ' ' + (q.unit || ''));
    else if (team?.average) {
      status = h('div.w-status.' + (reveal.wasCorrect ? 'good' : 'bad'), classGain(team),
        h('small', ' · Du +' + (reveal.points || 0) + (q.type === 'estimate' ? ' · Lösung ' + fmtNum(reveal.correct, q.decimals || 0) : '')));
    } else if (live && st.classScoring) {
      status = h('div.w-status.go', s.chosen == null ? 'Jede Antwort zählt' : 'Antwort gewählt · Ändern möglich',
        h('small', ' · ' + live.answered + '/' + live.team + ' geantwortet'));
    } else if (team && q.type === 'estimate') {
      const u = q.unit ? ' ' + q.unit : '', dec = q.decimals || 0;
      status = h('div.w-status.' + (team.ok ? 'good' : 'bad'),
        team.median == null ? '🤝 Noch keine Schätzung' : `🤝 ‹Kurs›: ${fmtNum(team.median, dec)}${u} `,
        team.points ? h('b', '+' + team.points) : null,
        h('small', ` · richtig: ${fmtNum(reveal.correct, dec)}${u}`));
    } else if (team) {
      status = h('div.w-status.' + (team.ok ? 'good' : 'bad'),
        team.ok ? ['🤝 ‹Kurs geschafft!› ', h('b', '+' + team.points)] : '🤝 Nicht geschafft',
        h('small', ` · ${team.hit} von ${team.n} am richtigen Tor`));
    } else if (live && d.game === 'estimate') {
      const u = q.unit ? ' ' + q.unit : '', dec = q.decimals || 0;
      status = h('div.w-status.' + (s.chosen != null ? 'ok' : 'go'),
        live.median != null ? `🤝 ‹Kurs›: ${fmtNum(live.median, dec)}${u}` : '🤝 Schätzt gemeinsam – der Median zählt',
        h('small', s.chosen != null ? ` · deine: ${fmtNum(s.chosen, dec)}${u} · ändern geht` : ` · ${live.answered}/${live.team} geschätzt`));
    } else if (live) {
      const need = Math.floor(live.team / 2) + 1;
      const missing = s.chosen!=null && s.counts ? Math.max(0, need-s.counts[s.chosen]) : null;
      status = h('div.w-status.' + (s.chosen != null ? 'ok' : 'go'),
        s.chosen != null ? `🤝 Tor ${d.options[s.chosen]?.letter || s.chosen + 1} gewählt – wechseln geht` : '🤝 Einigt euch auf ein Tor',
        h('small', missing==null ? ` · Mehrheit ab ${need} von ${live.team}`
          : missing===0 ? ' · Mehrheit erreicht' : ` · Noch ${missing} ${missing===1?'Stimme':'Stimmen'} zur Mehrheit`));
    } else if (reveal && q.type === 'estimate') {
      const u = q.unit ? ' ' + q.unit : '', dec = q.decimals || 0;
      status = h('div.w-status.' + (kind === 'near' ? 'good' : kind),
        kind === 'late' ? '⏰ Zu spät' : kind === 'good' ? [icon('target'), ' ', 'Volltreffer!', ' '] : kind === 'near' ? [icon('target'), ' ', 'Gut geschätzt!', ' '] : '✗ Daneben ',
        reveal.points ? h('b', '+' + reveal.points) : null,
        h('small', ` · richtig: ${fmtNum(reveal.correct, dec)}${u}`));
    } else if (reveal) {
      status = h('div.w-status.' + kind,
        kind === 'good' ? ['✓ Richtig! ', h('b', '+' + reveal.points)] : kind === 'bad' ? (q.tf ? '✗ Daneben ' : '✗ Leider falsch') : '⏰ Zu spät'); // der Platz steht als Badge unten rechts
    } else if (d.game === 'estimate') {
      const u = q.unit ? ' ' + q.unit : '';
      status = s.chosen != null ? h('div.w-status.ok', `🔒 Eingeloggt: ${fmtNum(s.chosen, q.decimals || 0)}${u}`)
        : st.phase !== 'open' ? h('div.w-status', '🔒 Schätzung geschlossen')
          : tip('Lauf auf dem Zahlenpfad zu deiner Schätzung und bleib stehen');
    } else if (d.game === 'multi') {
      status = st.phase !== 'open' ? h('div.w-status', partial ? '🔒 Antworten geschlossen' : '🔒 Abstimmung geschlossen')
        : dirty ? h('div.w-status.go', `${local.length} gewählt – zum Altar an der Säule`)
          : s.chosen ? h('div.w-status.ok', `✓ ${s.chosen.length} abgegeben – ändern geht noch`)
            : tip('Stell dich in die Kreise deiner Antworten (an/aus)');
    } else if (d.game === 'rank') {
      const n = q.options.length;
      status = st.phase !== 'open' ? h('div.w-status', partial ? '🔒 Antworten geschlossen' : '🔒 Abstimmung geschlossen')
        : partial && local.length === n ? h('div.w-status.go', 'Reihenfolge steht – zum Altar an der Säule')
        : s.chosen && !dirty ? h('div.w-status.ok', '✓ Reihenfolge abgegeben – neu ordnen am Altar')
          : h('div.w-status.go', help ? `Platz ${Math.min(n, local.length + 1)} von ${n}: lauf zur passenden Platte` : `Platz ${Math.min(n, local.length + 1)} von ${n}`);
    } else if (d.game === 'carry') {
      const { many, cards } = d.carry, total = many ? cards.length : d.carry.fields.length, laid = local.filter((f) => f >= 0).length;
      const text = carry.held >= 0 ? cards[carry.held].text : '';
      status = st.phase !== 'open' ? h('div.w-status', '🔒 Antworten geschlossen')
        : carry.done ? h('div.w-status.go', 'Alles verteilt – zum Altar an der Säule')
          : h('div.w-status.go', carry.held >= 0 ? h('b', text.length > 28 ? text.slice(0, 27) + '…' : text || 'Bild') : null, carry.held >= 0 ? ' · ' : null, `${laid} von ${total}`,
            help ? h('small', ' · ' + (carry.held < 0 ? 'Stell dich an eine Karte, um sie zu nehmen' : many ? 'Trag sie zur passenden Gruppe' : q.type === 'gap' ? 'Trag sie zur passenden Lücke' : 'Trag sie zum passenden Partner')) : null);
    } else if (d.game === 'well') {
      const n = (s.mine || []).length, max = q.maxEntries || 3;
      status = st.phase !== 'open' ? h('div.w-status', '🔒 Wortwolke geschlossen')
        : q.repeat ? n ? h('div.w-status.ok', help ? `✓ ${n} im Brunnen – wirf gern weitere hinein` : `✓ ${n} im Brunnen`) : tip('Wirf Wörter in den Runen-Brunnen')
        : n >= max ? h('div.w-status.ok', `✓ ${n} von ${max} Wörtern im Brunnen`)
          : n ? h('div.w-status.go', `✓ ${n} von ${max} – noch ein Wort?`) : tip('Wirf ein Wort in den Runen-Brunnen');
    } else if (d.game === 'scale' && d.multiScale) {
      const m = d.multiScale;
      status = m.done ? h('div.w-status.ok', `✓ Alle ${m.n} Aussagen bewertet`)
        : st.phase === 'open' ? h('div.w-status.go', help ? `Aussage ${m.k + 1} von ${m.n}: stell dich auf deinen Stein` : `Aussage ${m.k + 1} von ${m.n}`) : h('div.w-status', '🔒 Abstimmung geschlossen');
    } else if (d.game === 'scale') {
      status = s.chosen != null
        ? h('div.w-status.ok', s.canChoose === false ? `✓ ${q.min + s.chosen} gewählt` : `✓ ${q.min + s.chosen} gewählt – wechseln geht noch`)
        : st.phase === 'open' ? tip('Stell dich auf den Stein deiner Wahl') : h('div.w-status', '🔒 Abstimmung geschlossen');
    } else if (s.chosen != null) status = h('div.w-status.ok', q.type === 'quiz' ? `🔒 Tor ${d.options[s.chosen]?.letter || s.chosen + 1} eingeloggt` : '✓ Danke!');
    else if (st.phase === 'closed') status = h('div.w-status', '🔒 Abstimmung geschlossen');
    else status = tip('Bleib im Kreis vor deinem Tor, bis der Balken voll ist');
    // Mehrfachauswahl: „Abgeben“ auch per Knopf; Ranking: „Neu“ per Knopf (statt zum Altar zu laufen)
    const act = d.game === 'estimate' && (s.chosen == null || live) && !reveal && st.phase === 'open' && !s.locked
      ? h('button.w-emote', { type: 'button', onclick: (e) => { e.currentTarget.blur(); worldEstimateInput(q, !!live); }, title: 'Zahl genau eingeben', 'aria-label': 'Zahl genau eingeben' }, icon('keyboard'))
      : d.game === 'well' && s.canChoose
      ? h('button.w-pass', { type: 'button', onclick: (e) => { e.currentTarget.blur(); worldWordInput(q); } }, icon('edit'), ' Wort')
      : ((d.game === 'multi' && dirty) || (carry?.done && dirty) || (d.game === 'rank' && partial && local.length === q.options.length)) && st.phase === 'open' && !sentFinal
      ? h('button.w-pass', { type: 'button', onclick: () => W.submitLocal() }, icon('check'), ' Abgeben')
      : d.game === 'rank' && local.length && st.phase === 'open'
        ? h('button.w-emote', { type: 'button', onclick: () => W.resetLocal(), title: 'Reihenfolge neu beginnen', 'aria-label': 'Reihenfolge neu beginnen' }, icon('reset'))
        : null;
    // eigenes Tempo: weiter zur nächsten Aufgabe (nach der Quiz-Auflösung geht es auch von selbst weiter)
    if (st.pace && !st.pace.resolved && !reading) {
      status.append(h('small', (status.textContent ? ' · ' : '') + st.pace.answered + '/' + st.pace.team + ' abgestimmt'));
    }
    if(st.secondChance && st.phase==='open') {
      status=h('div.w-status.go',st.protectedAnswer?'✓ Schon richtig · Punkte gesichert':st.spectator?'Zweite Chance · Zuschauen':
        s.chosen!=null?'✓ Neuer Versuch abgegeben':'Zweite Chance · Korrigiere deine Antwort');
      status.append(h('small',' · ',h('b.w-cd'),' s'));
    } else if(st.secondChance && !team) {
      status=h('div.w-status.'+(st.protectedAnswer || reveal?.wasCorrect?'good':'ok'),
        st.protectedAnswer?'✓ Punkte gesichert':st.spectator?'Zweite Chance beendet':reveal?.wasCorrect?
          '✓ Korrigiert · +'+reveal.points+' Punkte':'Erste Antwort bleibt bestehen');
    }
    if (st.practice) {
      status = reveal
        ? h('div.w-status.'+kind,reveal.wasCorrect?'✓ Richtig geübt':'Lösung · '+reveal.correct.map(i=>d.options[i].text||d.options[i].letter).join(' / '),
          h('small',' · Ohne Wertung'))
        : h('div.w-status.go','Übung ohne Wertung · Wähle dein Tor');
    }
    const retry = !st.practice && canPractice(st) ? h('button.w-pass.w-practice',{
      type:'button', 'aria-label':'Noch einmal ohne Wertung üben', onclick:()=>{
        if(state?.question?.id!==q.id || !canPractice(state)) return;
        worldNext(0);
        practice={qid:q.id,choice:null};
        screenKey=''; render();
      }
    },'Üben') : null;
    const pass = st.self && !st.teamPace && (s.done || st.practice) && !act
      ? holdNext(h('button.w-pass', { type: 'button', onclick: () => { if (holdLeft('holdTo')) return; worldNext(0); selfNav(1); }, 'aria-label': 'Weiter zur nächsten Aufgabe' }, 'Weiter ', icon('arrowRight')))
      : null;
    function toggleGates() {
      gatePanel.open = !gatePanel.open;
      wMenu = false;
      screenKey = '';
      render();
    }
    const propose = council && s.chosen!=null ? h('button.w-suggest',{
      type:'button','aria-pressed':String(!!live.suggested),
      onclick:async e=>{
        const button=e.currentTarget;
        button.disabled=true;
        try {
          const r=await api('/api/s/'+me.code+'/suggest',{body:{pid:me.pid,token:me.token,qid:q.id,gate:s.chosen,active:!live.suggested}});
          if (r.state && state?.question?.id===q.id) onState(r.state);
        } catch (err) { toast(err.message,'error'); }
        finally { button.disabled=false; }
      }
    },live.suggested?'Vorschlag zurücknehmen':'Tor '+d.options[s.chosen].letter+' vorschlagen') : null;
    const gates = courtyard && !wMenu && gatePanel.open ? h('section.w-gates', {'aria-label':'Tore'},
      rich('strong', q.title || ''),
      d.image ? h('img',{src:d.image,alt:'Fragebild'}) : null,
      help ? h('small', council ? 'Tor antippen zum Hinlaufen · ★ Vorschläge aus der Gruppe' : 'Zum Tor laufen · ab der Mitte ca. 4 s bis zur Abgabe') : null,
      h('div', d.options.map((o,i) => h('button', { type:'button', disabled:reading, onclick:() => {
        if (W.routeToGate(d.key,i)) toggleGates();
      }}, h('b',o.letter), o.image ? h('img',{src:o.image,alt:''}) : null, rich('span',o.raw || o.text),
        council ? h('span.w-votes', (s.counts?.[i] || 0)+'/'+s.majority, council[i] ? h('b',' ★'+council[i]) : null) : null))),
      propose
    ) : null;
    const gateButton = courtyard ? h('button.w-pass.w-gate-toggle', {
      type:'button', 'aria-expanded':String(!!gates), onclick:toggleGates
    }, gates ? 'Schließen' : council ? 'Teamrat'+(proposals?' ★'+proposals:'') : 'Tore') : null;
    // eigens eingeblendet: auch während einer Frage die Steuerung zeigen (sonst steht sie nur im Warteraum)
    if (help && !d.lobby && !reveal && st.phase === 'open' && s.chosen == null && store.get('ms:w3help')?.show?.code === me.code) status.append(h('br'), h('small', controlHint(st)));
    if (!status.textContent) status = null;
    return [journeyHeader(st,d), h('main.s-main', h('div.w-hud-wrap', gates,

      wMenu ? worldMenu() : null,
      h('div.w-bar', status, gateButton, act, retry, pass, retry || st.practice ? null : h('button.w-emote.w-menu-btn' + (wMenu ? '.on' : ''), { type: 'button', 'aria-label': 'Emojis und Ton', 'aria-expanded': wMenu ? 'true' : 'false', onclick: () => { wMenu = !wMenu; screenKey = ''; render(); } }, wMenu ? icon('close') : icon('smile')))))];
  });
  if (!reveal && q && lastRevealKey === 'w' + q.id) lastRevealKey = ''; // zurückgesetzt → bei der nächsten Auflösung wieder vibrieren
  if (built && reveal && lastRevealKey !== 'w' + q.id) {
    lastRevealKey = 'w' + q.id;
    const success=team && !team.average ? team.ok : kind==='good';
    vibrate(success ? [30,50,30] : 200);

  }
  // Lesezeit und verbleibende Zeit bei einem Patt.
  const settle = !st.pace?.resolved && st.pace?.settleAt;
  const until = st.secondChance && st.phase==='open' ? st.deadline : reading ? st.startsAt : settle ? Math.min(settle, st.deadline || Infinity) : 0;
  clearTimeout(wCdTimer);
  if (until) {
    (function tick() {
      const el = document.querySelector('.w-cd');
      const left = until - serverTime();
      if (el) el.textContent = String(Math.max(0, Math.ceil(left / 1000)));
      if (left > 0) wCdTimer = setTimeout(tick, Math.min(250, left));
      else if (reading) { screenKey = ''; render(); }
    })();
  }
}
/** kleines Menü: Emojis (die Figur zeigt sie, das Emoji steigt vom Kopf auf – alle sehen es), Avatar wechseln */
// Auf Schülergeräten nur nach bewusstem Einschalten. Die Beamer-Musik bleibt separat.
function worldMenu() {
  const b = (icon, label, fn) => h('button.w-emote', { type: 'button', 'aria-label': label, title: label, onclick: fn }, icon);
  const em = WM.EMOJIS;
  return h('div.w-menu',
    playerSoundControls(),
    h('div.w-row', em.slice(0, 4).map((e, i) => b(e, `${e} zeigen`, () => { W.emoji(i); vibrate(8); }))),
    h('div.w-row', em.slice(4).map((e, i) => b(e, `${e} zeigen`, () => { W.emoji(i + 4); vibrate(8); })),
      b(icon('shirt'), 'Avatar wechseln', () => { wMenu = false; worldPick(state && state.avatar); })));
}
// ---------------------------------------------------------------- Nach der Auflösung: dezenter 5-s-Countdown
// Live gibt der Server den Zeitpunkt vor (nextAt, alle gleichzeitig); im eigenen Tempo zählt das Handy nach der
// eigenen Auflösung selbst herunter und blättert dann weiter. Die nächste Aufgabe beginnt wieder im Gang.
const W_NEXT_HOLD = 2500, W_NEXT_CD = 5000;
let wNextEl = null, wNextT = 0, wNextEnd = 0, wSelfNext = { qid: null, at: 0 };
/** Zeitpunkt (lokale Uhr, ms) für „weiter“, 0 = keiner */
function worldNextAt(st, d) {
  if (st.practice) return 0;
  const q = st.question;
  if (!st.self || st.teamPace) return st.nextAt ? Date.now() + (st.nextAt - serverTime()) : 0;
  // eigenes Tempo: nur im 3D-Raum einer gewerteten Frage, einmal je Frage ab der Auflösung
  if (!q || !d.hud || !isScored(q) || !st.reveal || st.self.done) return 0;
  if (wSelfNext.qid !== q.id) wSelfNext = { qid: q.id, at: Date.now() + W_NEXT_HOLD + W_NEXT_CD };
  return wSelfNext.at;
}
function worldNext(at) {
  if (at === wNextEnd && (at === 0 || wNextEl)) return;
  wNextEnd = at;
  clearTimeout(wNextT);
  if (!at) { if (wNextEl) { wNextEl.remove(); wNextEl = null; } return; }
  if (!wNextEl) { wNextEl = h('div.w-next', { role: 'status', 'aria-live': 'off' }); document.body.append(wNextEl); }
  const qid = state && state.question ? state.question.id : null;
  const step = state?.self?.step ?? state?.index+1;
  const total = state?.self?.steps ?? state?.total;
  const nextLabel = state?.layout==='adventure' && total
    ? (step<total?'Weiter zu Station '+(step+1):'Zum Ziel') : 'Nächste Aufgabe';
  (function tick() {
    const left = wNextEnd - Date.now();
    if (!wNextEl) return;
    // erst jubeln (Countdown noch unsichtbar), dann 5 … 1
    wNextEl.classList.toggle('on', left <= W_NEXT_CD);
    wNextEl.replaceChildren(h('span', nextLabel), h('b', String(Math.max(1, Math.ceil(left / 1000)))));
    wNextEl.style.setProperty('--p', Math.max(0, Math.min(1, left / W_NEXT_CD)).toFixed(3));
    if (left > 0) { wNextT = setTimeout(tick, Math.min(200, left)); return; }
    const self = state && state.self;
    worldNext(0);
    if (self && !state.teamPace && state.question && state.question.id === qid) selfNav(1); // live und im Team schaltet der Server weiter
  })();
}

/** Fragetafel angetippt: Frage groß zum Lesen (Formeln mit KaTeX) */
function worldQuestionZoom() {
  const q = state && state.question;
  if (!q) return;
  const ov = h('div.img-zoom.q-zoom', { role: 'dialog', 'aria-label': 'Frage' },
    h('div.q-zoom-card', h('div.w-kicker', icon('notes'), ' Frage'), rich('div.q-zoom-t', q.title || ''), q.image ? h('img', { src: mediaUrl(q.image), alt: '' }) : null),
    h('button.btn.icon', { 'aria-label': 'Schließen' }, icon('close')));
  const close = () => { ov.remove(); document.removeEventListener('keydown', esc); };
  const esc = (e) => { if (e.key === 'Escape') close(); };
  ov.addEventListener('click', close);
  document.addEventListener('keydown', esc);
  document.body.append(ov);
}

/** Schätzfrage: Zahl genau eintippen (statt auf dem Pfad zu laufen) */
function worldEstimateInput(q, change) {
  const dec = q.decimals || 0;
  const bg = h('div.sheet-bg');
  const inp = h('input.input.est-input', { type: 'text', inputmode: dec ? 'decimal' : 'numeric', placeholder: 'Deine Schätzung', 'aria-label': 'Deine Schätzung', enterkeyhint: 'send' });
  const btn = h('button.btn.primary.big.block', { type: 'submit', disabled: true }, icon('target'), ' Einloggen');
  const close = () => bg.remove();
  const parse = () => { const n = inp.value.trim() ? parseNum(inp.value, dec) : null; return n == null ? null : Math.round(n * 10 ** dec) / 10 ** dec; };
  inp.addEventListener('input', () => { btn.disabled = parse() == null; });
  const form = h('form.sheet', {
    onsubmit: (e) => { e.preventDefault(); const n = parse(); if (n == null) return; close(); worldChoose(Math.max(q.min, Math.min(q.max, n))); },
  }, h('div.row-between', h('b', icon('target'), ' Schätzung eingeben'), h('button.btn.icon.ghost', { type: 'button', onclick: close, 'aria-label': 'Schließen' }, icon('close'))),
  h('p', { style: { margin: '0 0 10px', color: 'var(--muted)', fontSize: '.9rem', fontWeight: 600 } }, `Zwischen ${fmtNum(q.min, dec)} und ${fmtNum(q.max, dec)}${q.unit ? ' ' + q.unit : ''} · ${change ? 'ändern geht bis zum Auflösen' : 'nur ein Versuch'}`),
  h('div.est-row', inp, q.unit ? h('span.input.est-unit', q.unit) : null), h('div', { style: { height: '10px' } }), btn);
  bg.addEventListener('mousedown', (e) => { if (e.target === bg) close(); });
  bg.append(form);
  document.body.append(bg);
  setTimeout(() => inp.focus(), 50);
}

/** Wortwolke: Wort eintippen → fliegt als Rune in den Brunnen */
function worldWordInput(q) {
  const bg = h('div.sheet-bg');
  const inp = h('input.input', { type: 'text', maxlength: 40, placeholder: 'Dein Wort', 'aria-label': 'Dein Wort', enterkeyhint: 'send', autocomplete: 'off', autocapitalize: 'off' });
  const btn = h('button.btn.primary.big.block', { type: 'submit', disabled: true }, icon('sparkle'), ' In den Brunnen werfen');
  const close = () => bg.remove();
  inp.addEventListener('input', () => { btn.disabled = !inp.value.trim(); });
  const mine = (state && Array.isArray(state.myAnswer)) ? state.myAnswer.length : 0, max = q.maxEntries || 3;
  const form = h('form.sheet', {
    onsubmit: async (e) => {
      e.preventDefault();
      const w = inp.value.trim(); if (!w) return;
      close();
      if (W) W.throwWord();
      vibrate(25);
      try {
        const r = await api(`/api/s/${me.code}/answer`, { body: { pid: me.pid, token: me.token, value: w, qid: q.id } });
        vibrate([15, 40, 15]);
        if (r.state && (!state || !(state.seq > r.state.seq))) state = r.state;
        screenKey = ''; render();
      } catch (err) { toast(err.message, 'error'); }
    },
  }, h('div.row-between', h('b', icon('sparkle'), ' Wort für die Wortwolke'), h('button.btn.icon.ghost', { type: 'button', onclick: close, 'aria-label': 'Schließen' }, icon('close'))),
  h('p', { style: { margin: '0 0 10px', color: 'var(--muted)', fontSize: '.9rem', fontWeight: 600 } }, q.repeat ? `Wort ${mine + 1} · ohne Namen` : `Wort ${mine + 1} von ${max} · ohne Namen`),
  inp, h('div', { style: { height: '10px' } }), btn);
  bg.addEventListener('mousedown', (e) => { if (e.target === bg) close(); });
  bg.append(form);
  document.body.append(bg);
  setTimeout(() => inp.focus(), 50);
}

// ---------------------------------------------------------------- Heldenwahl
function worldPick(current) {
  if (wPicking) return;
  wPicking = true;
  worldBody('');
  if (W) W.hide();
  const myTeam = state && state.team != null && TEAMS[state.team] ? TEAMS[state.team] : null;
  const ch = avatarChooser(current, myTeam ? { tint: myTeam.tint } : (state && state.teams ? {} : null));
  const done = () => { wPicking = false; screenKey = ''; render(); };
  const btn = h('button.btn.primary.big.block', { type: 'button', onclick: async () => {
    btn.disabled = true;
    const a = ch.value;
    try {
      const r = await api(`/api/s/${me.code}/avatar`, { body: { pid: me.pid, token: me.token, c: a.c, t: a.t } });
      const profile = joinProfile();
      if (profile && !appPlayer) store.set(JOIN_PROFILE, { ...profile, figure: a });
      if (r.state && (!state || !(state.seq > r.state.seq))) state = r.state;
      vibrate([15, 40, 15]);
    } catch (e) { toast(e.message, 'error'); btn.disabled = false; return; }
    done();
  } }, current ? ['Übernehmen ', icon('check')] : ['Los geht’s ', icon('rocket')]);
  screenKey = '';
  setScreen('w-pick', () => [topBar(), h('main.s-main', h('div.s-center', h('div.card.join-card.with-ava.screen-in', ch.el, h('div', { style: { height: '8px' } }), btn,
    current ? h('button.btn.ghost.block', { type: 'button', onclick: done, style: { marginTop: '8px' } }, 'Abbrechen') : null)))]);
}

// ---------------------------------------------------------------- Rückrufe der Welt
async function worldChoose(v) {
  const q = state && state.question;
  const game = q && WM ? WM.gameOf(q) : null;
  if (!game) return;
  if (practice) {
    if (canPractice(state) && practice.qid===q.id && practice.choice==null && Number.isInteger(v)) {
      practice.choice=v;
      playerAudio?.sfx(state.reveal.correct.includes(v)?'correct':'retry');
      screenKey=''; render();
    }
    return;
  }
  vibrate(25);
  if (state.spectator) return;
  if (game === 'scale' && q.statements) {
    // nächste Aussage – erst nach der letzten geht alles zusammen an den Server
    const ms = worldSteps(q);
    ms.vals.push(v);
    if (ms.vals.length < q.statements.length) { screenKey = ''; render(); return; }
    v = ms.vals.slice();
  }
  if (q.type === 'gap') v = v.map((c) => q.words[c]);
  try {
    if (holdLeft('openAt')) await new Promise((r) => setTimeout(r, holdLeft('openAt'))); // Tor vor der Lesezeit erreicht: Antwort geht gleich danach ab
    const r = await api(`/api/s/${me.code}/answer`, { body: { pid: me.pid, token: me.token, value: game === 'scale' || game === 'multi' || game === 'rank' || game === 'carry' || game === 'estimate' ? v : [v], qid: q.id } });
    vibrate([15, 40, 15]);
    if (r.state && (!state || !(state.seq > r.state.seq))) state = r.state;
    screenKey = '';
    render();
  } catch (e) {
    toast(e.message, 'error');
    if (q.statements && wSteps.qid === q.id) wSteps.vals.pop(); // letzte Aussage noch einmal wählen
    if (W) W.clearChoice();
    screenKey = ''; render();
    if (e.status === 403) connStatus('offline');
  }
}
/** Schild eingesammelt → beim Server anmelden (wer zuerst kommt); bei „schon weg“ zeigt der Stand es wieder richtig */
async function worldShield(id) {
  if (practice) return;
  vibrate([20, 30, 40]);
  try {
    const r = await api(`/api/s/${me.code}/shield`, { body: { pid: me.pid, token: me.token, id } });
    if (r.state && (!state || !(state.seq > r.state.seq))) state = r.state;
  } catch (e) {
    if (e.data && e.data.state && (!state || !(state.seq > e.data.state.seq))) state = e.data.state;
  }
  screenKey = ''; render();
}
// Höchstens zwei Meldungen gleichzeitig unterwegs; bei zähem WLAN wartet nur die neueste (nichts staut sich auf)
let wSending = 0, wNextPos = null;
function worldSend(p) {
  if (!me || practice) return;
  if (wSending >= 2) { wNextPos = p; return; }
  wSending++;
  fetch(QZ.url(`/api/s/${me.code}/pos`), {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'same-origin',
    body: JSON.stringify({ pid: me.pid, token: me.token, ...p }),
    ...(AbortSignal.timeout ? { signal: AbortSignal.timeout(4000) } : {}),
  }).then((r) => r.ok, () => false).then((ok) => {
    wSending--;
    const next = wNextPos;
    wNextPos = null;
    if (next) worldSend(next);
    else if (!ok && W) setTimeout(() => W && W.resend(), 1000); // verloren gegangen: die anderen kennen den Kurs nicht
  });
}
/** Positionen aller Figuren (vom Server gebündelt) */
function worldPlayers(msg) {
  wDense = !msg.w2; // Server ohne Kurse (ältere Version): Position wieder dicht senden
  if (W) W.setDense(wDense);
  const list = wPlayers = worldMerge(wPlayers, msg);
  if (W && !wPicking && !practice && !state?.self?.done && state?.phase!=='ended') W.setPlayers(list);
}
