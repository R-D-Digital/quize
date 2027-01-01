/* QuizE – Teilnehmer-App (Handy / Tablet) */
'use strict';

const app = $('#app');
const SKEY = 'ms:session';
const JOIN_PROFILE = 'ms:quickJoin';
const DAY_MS = 86400000;
function joinProfile() {
  if (appPlayer) return appPlayer.nick ? appPlayer : null;
  const saved = store.get(JOIN_PROFILE);
  if (saved?.until > Date.now() && typeof saved.nick === 'string') return saved;
  if (saved) store.del(JOIN_PROFILE);
  return null;
}
function forgetJoin(redraw) {
  return h('button.btn.ghost.block.join-forget', { type: 'button', onclick: () => {
    store.del(JOIN_PROFILE);
    redraw();
  } }, icon('trash'), ' Gespeicherten Namen und Avatar löschen');
}
// Eine Sperre oder neutrale Umbenennung gilt auch nach erneutem Beitritt zur selben Sitzung.
// Der Startzeitpunkt trennt wiederverwendete Codes. Keine gemeinsame Geräte-ID.
function moderationKey(code, createdAt) {
  return JSON.stringify([QZ.origin, code, createdAt || 0]);
}
function moderationIds(drop) {
  const all = store.get('ms:moderation', {});
  const fresh = Object.fromEntries(Object.entries(all || {}).filter(([k, v]) => k !== drop && v?.until > Date.now()));
  if (Object.keys(fresh).length) store.set('ms:moderation', fresh);
  else store.del('ms:moderation');
  return fresh;
}
function sessionId(key) {
  const ids = moderationIds();
  if (ids[key]) return ids[key].id;
  const id = [...crypto.getRandomValues(new Uint8Array(12))].map(b => b.toString(16).padStart(2, '0')).join('');
  ids[key] = { id, until: Date.now() + 2 * DAY_MS };
  store.set('ms:moderation', ids);
  return id;
}
let me = null;           // { code, pid, token, name }
let state = null;        // letzter Stand vom Server
let stream = null;
let screenKey = '';
let rafTimer = 0;
let wakeLock = null;
let lastRevealKey = '';
let editing = null;      // ID der Frage, deren Antwort gerade geändert / ergänzt wird
let qaInline = false;    // Bildschirm zeigt den „Frage stellen“-Knopf selbst (dann nicht zusätzlich oben)
let viewSlide = null;   // ID der Folie, die gerade angesehen wird (statt der Fragen dazu)
let active = null;       // Frage, die gerade beantwortet wird
let navDir = 0;          // eigenes Tempo: Richtung des letzten Blätterns (für die Animation)
let navPct = 0;          // eigenes Tempo: zuletzt gezeigter Fortschritt
/** Vorschau im Editor (Tablet/Smartphone): dieselbe Seite eingebettet, Stand kommt per postMessage vom Editor –
 *  keine Sitzung, nichts wird gesendet oder gespeichert; Antworten werden nur hier im Rahmen „angenommen“ */
const EMBED = window.parent !== window && new URLSearchParams(location.search).has('preview');
let probeCode = '';      // Code des Spieler-Tests
let PREVIEW = EMBED; // false im Spieler-Test: dort wird wirklich geantwortet und geblättert (probeMode)

// ---------------------------------------------------------------- Hilfen
/** Figur als Bild (wenn gewählt), sonst feste Emoji-Figur im Farbkreis aus dem Namen (wie am Beamer) */
function avatar(name, a) {
  return avatarPic(isAvatar(a) ? a : nameAvatar(name), '.avatar');
}
function codeFromUrl() {
  const p = location.pathname.match(/^\/(\d{6})$/);
  if (p) return p[1];
  const q = new URLSearchParams(location.search).get('c');
  return q && /^\d{6}$/.test(q.replace(/\s/g, '')) ? q.replace(/\s/g, '') : null;
}
/** Schlüssel aus dem QR-Code (?k=…), gilt nur für den Code in der Adresse */
const scanKey = { code: codeFromUrl(), k: /^[\w-]{8}$/.exec(new URLSearchParams(location.search).get('k') || '')?.[0] || '' };
const codePath = (code, sub = '') => `/api/s/${code}${sub}` + (scanKey.k && scanKey.code === code ? '?k=' + scanKey.k : '');
const joinError = (e, gone) => (e.status === 404 ? gone : e.data?.code === 'CODE_LIMIT' ? e.message : 'Keine Verbindung. Bitte nochmal versuchen.');
function setScreen(key, build) {
  if (key === screenKey) return false;
  screenKey = key;
  document.querySelectorAll('.sheet-bg.dock-sheet, .slide-zoom').forEach((el) => el.click()); // Liste und Vergrößerung der vorigen Folie
  qaInline = false;
  cancelAnimationFrame(rafTimer);
  app.replaceChildren(...[].concat(build()));
  placeTimer();
  if (navDir) navAnim(); else enterAnim();
  return true;
}
// ---------------------------------------------------------------- Tablet: alles ohne Scrollen
/** Tablet (und größer): Aufgabe, „Gesendet“ und Auflösung passen immer ganz auf den Bildschirm. Schrift und Abstände hängen
 *  an --f (style.css → „Tablet ohne Scrollen“); gesucht wird die Aufteilung, die den größten Wert erlaubt. */
const TABLET = window.matchMedia('(min-width: 700px) and (min-height: 540px), (min-width: 900px) and (min-height: 501px)'); // auch flache Android-Tablets, Handys sind quer niedriger
const FIT_MIN = 0.4, FIT_MAX = 1.2;
/** Feste Anordnung (.dock): Antworten und Eingaben stehen immer unten, bei jeder Frage gleich groß; das Bild darüber nimmt den Rest.
 *  Aus in den 3D-Welten, bei Minispielen und wenn Verwaltung → Plattform die frühere Anordnung wählt (config.answersFree) */
const docked = (q) => !!q && !q.mini && !!state && !state.answersFree && !state.world && !document.body.classList.contains('in-world');
let fitEl = null, fitCap = FIT_MAX, fitSize = '';
/** Höhe der Seite ohne Tastatur: innerHeight schrumpft auf dem iPad mit, sobald sie aufgeht */
const viewH = () => document.documentElement.clientHeight;
function fitBox() {
  if (!TABLET.matches || document.body.classList.contains('in-world')) return null;
  // Beitritt (.join-card) bleibt eine normale Seite: Hier geht gleich die Tastatur auf, und festgesetzt wäre sie auf dem iPad unten abgeschnitten
  return app.querySelector('.reveal') || app.querySelector('.s-main:not(.tab-full):has(> :is(.screen-in, .s-center)):not(:has(.join-card))');
}
/** Mögliche Aufteilungen, die gewohnte zuerst: side = Bild links neben der Aufgabe. Der Titel steht immer darüber, über die ganze Breite (wie am Beamer) */
function fitLayouts(root) {
  const img = root.querySelector('.q-head .q-img'), land = innerWidth > viewH();
  const ratio = img && img.naturalWidth ? img.naturalWidth / img.naturalHeight : 1.5;
  const places = !img ? [''] : land || ratio < 0.8 ? ['side', ''] : ['', 'side'];
  const list = root.querySelector('.opts, .so-fields, .so-static, .rank-static, .sl-list');
  const n = list ? list.children.length : 0;
  let cols = [0];
  if (root.querySelector('.dock')) {
    // Spalten hängen nur von Gerät und Art ab, nicht von der Anzahl: So ist ein Feld bei zwei Antworten so groß wie bei vier
    if (list?.matches('.opts')) cols = !list.matches('.with-img') || list.matches('.long') ? [2] : land ? [4] : n > 4 ? [2, 4] : [2];
    else if (list?.matches('.group > .so-fields')) cols = [n];
    else if (list) cols = list.matches('.so-fields') ? [2, 1] : list.matches('.sl-list') ? [2, 1, 3] : [1];
    return cols.map((col) => ({ place: '', col }));
  }
  // Reihen so voll wie möglich: 3 Antworten nebeneinander, 5 als 3 + 2, 7 als 4 + 3 (Rest steht mittig, style.css → „Letzte Reihe“)
  if (list?.matches('.opts')) cols = list.matches('.two, .with-img') ? (n === 3 ? (land ? [3, 2, 1] : [2, 3, 1]) : n === 5 || n === 6 ? (land ? [3, 2, 1] : [2, 3, 1]) : n > 6 ? [2, 4, 3, 1] : n > 2 ? [2, 1, 4] : [2, 1]) : n > 3 ? [1, 2] : [1];
  else if (list?.matches('.group > .so-fields, .so-static.group')) cols = n > 2 ? [n, 2] : [n];
  else if (list) cols = list.matches('.so-fields, .so-static') ? [2, 1] : list.matches('.sl-list') ? [1, 2, 3] : [1, 2];
  return places.flatMap((place) => cols.map((col) => ({ place, col })));
}
/** Handy: Reicht die Höhe nicht, wird das Bild zur Frage kleiner, bis alle Antworten ohne Scrollen zu sehen sind – Antippen zeigt es groß */
const PHONE_IMG_MIN = 72;
function fitPhoneImage() {
  const dock = app.querySelector('.s-main > .dock');
  if (dock) return fitPhoneDock(dock);
  const wrap = document.body.classList.contains('in-world') ? null : app.querySelector('.s-main .q-head > .q-img-wrap'), img = wrap?.querySelector('.q-img');
  if (!img) return;
  const head = wrap.parentElement;
  wrap.classList.remove('small'); head.classList.remove('beside');
  const page = document.documentElement, over = () => page.scrollHeight - page.clientHeight;
  if (over() <= 0 || !img.naturalWidth) return;
  const set = (px) => wrap.style.setProperty('--pimg', px + 'px');
  const top = Math.floor(img.offsetHeight);
  const search = () => { let lo = PHONE_IMG_MIN, hi = Math.max(lo, top); while (hi - lo > 3) { const px = Math.round((lo + hi) / 2); set(px); if (over() <= 0) lo = px; else hi = px; } set(lo); };
  wrap.classList.add('small');
  search();
  if (over() > 0) { head.classList.add('beside'); search(); } // reicht das nicht: Bild neben die Frage
}
/** Handy mit fester Anordnung: Wird es eng, gibt zuerst das Bild nach, dann der freie Platz unter den Antworten, zuletzt werden alle
 *  Felder gleichmäßig flacher. Die Frage hat immer eine eigene Zeile, das Bild steht darunter (Antippen zeigt es groß). */
const DOCK_STEPS = [{ img: 72 }, { gap: false, img: 72 }, { img: 56, k: 0.86 }, { gap: false, img: 56, k: 0.86 }, { img: 56, k: 0.86, dense: true }, { gap: false, img: 44, k: 0.74 }, { gap: false, img: 44, k: 0.74, dense: true }];
function fitPhoneDock(dock) {
  // Ab fünf kurzen Antworten dürfen zwei nebeneinander stehen (quer vier), bevor alles sehr flach wird
  const list = dock.querySelector('.opts:not(.long)'), short = !!list && list.children.length > 4 && [...list.querySelectorAll('.otext')].every((t) => t.textContent.length <= 16);
  const wrap = dock.querySelector('.q-head > .q-img-wrap'), img = wrap?.querySelector('.q-img');
  const page = document.documentElement, over = () => page.scrollHeight - page.clientHeight;
  const set = (px) => wrap.style.setProperty('--pimg', px + 'px');
  freezeBank(dock, false);
  wrap?.classList.add('small');
  const apply = ({ img: min, gap = true, k = 1, dense = false }) => {
    dock.classList.toggle('no-gap', !gap); dock.classList.toggle('dense', dense && short); dock.style.setProperty('--k', k);
    if (wrap) set(viewH() < 500 ? Math.min(min, 40) : min); // Handy quer: flacher Bildschirm
    return over() <= 0;
  };
  const fits = DOCK_STEPS.some(apply);
  if (!fits) apply({ ...DOCK_STEPS[3], img: 110, dense: short }); // zu viel Text für einen Bildschirm: gut lesbar lassen und scrollen
  if (fits && img?.naturalWidth) {
    let lo = parseFloat(wrap.style.getPropertyValue('--pimg')), hi = Math.max(lo, Math.floor(viewH() * 0.5));
    while (hi - lo > 3) { const px = Math.round((lo + hi) / 2); set(px); if (over() <= 0) lo = px; else hi = px; }
    set(lo);
  }
  if (fits) freezeBank(dock, true, () => over() <= 0);
}
/** Vorrat an Karten behält seine Höhe, solange Platz ist: Sonst rutschten die Felder darüber bei jeder gelegten Karte nach unten */
function freezeBank(dock, on, fits) {
  const bank = dock.querySelector('.so-bank');
  if (!bank) return;
  bank.style.minHeight = bank.style.marginBottom = '';
  if (!on) return;
  if (!bank.classList.contains('empty') && !dock.querySelector('.so-fields .so-card')) bank.fullH = bank.offsetHeight;
  if (!bank.fullH) return;
  bank.style.minHeight = bank.fullH + 'px'; bank.style.marginBottom = '0'; // leer hat er sonst einen negativen Rand
  if (!fits()) bank.style.minHeight = bank.style.marginBottom = '';
}
function fitScreen() {
  // Tastatur offen (sie verdeckt den unteren Teil): Eingaben rücken direkt unter die Frage
  const vv = window.visualViewport, field = document.activeElement?.matches?.('.dock :is(.text-entry .input, .est-input)');
  app.querySelector('.dock')?.classList.toggle('typing', !!(field && vv && vv.scale < 1.05 && vv.height < Math.max(viewH(), innerHeight) * 0.8));
  const root = fitBox(), body = document.body;
  body.classList.toggle('tab-fit', !!root);
  if (!root) { fitEl?.classList.remove('fit'); fitEl = null; return fitPhoneImage(); }
  body.style.setProperty('--tab-h', viewH() + 'px'); // ältere iPads kennen dvh nicht
  const size = innerWidth + 'x' + viewH(), fresh = root !== fitEl || size !== fitSize;
  fitEl = root; fitSize = size;
  root.classList.add('fit');
  // Lückentext: Einsetzen ändert keine Größen. Neu messen, während ein Wort noch fliegt, ließe die Schrift schrumpfen
  if (!fresh && root.fitLayout && root.querySelector('.gap-q')) return;
  const reveal = root.matches('.reveal'), dock = root.querySelector('.dock'), top = dock ? 1 : FIT_MAX;
  if (dock) freezeBank(dock, false);
  const setF = (f) => root.style.setProperty('--f', f.toFixed(3));
  const setLayout = ({ place, col }) => {
    root.classList.toggle('fit-side', place === 'side');
    root.style.setProperty('--cols', col || 1); root.dataset.cols = col || 1;
    root.style.setProperty('--orows', Math.ceil((root.querySelector('.opts')?.children.length || 1) / (col || 1)));
    root.style.setProperty('--rows', Math.ceil((root.querySelector('.rank-static')?.children.length || 1) / (col || 1)));
  };
  // Höhen ohne Verschiebung messen (offsetHeight): Beim Einblenden sind die Teile noch unterwegs
  const room = () => {
    if (reveal) return viewH() - root.offsetHeight;
    const cs = getComputedStyle(root);
    return root.fitRoom - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom) - [...root.children].reduce((sum, el) => sum + el.offsetHeight, 0);
  };
  const words = () => ![...root.querySelectorAll('.q-title, .otext, .rank-item .txt, .rank-static .txt, .so-txt, .so-basket .so-name, .so-static .so-card, .gap-text, .sl-text, .fb-answer span, .scale-labels span')].some((el) => el.scrollWidth > el.clientWidth + 1);
  const fits = (f) => { setF(f); return room() >= 0 && words(); };
  if (!reveal) root.fitRoom = root.clientHeight;
  // Bild: erst so klein wie nötig, danach bekommt es den Platz, der übrig ist
  const wrap = root.querySelector('.q-head .q-img-wrap');
  if (wrap) wrap.style.removeProperty('--img-h');
  root.classList.add('fitting');
  const setT = (t) => root.style.setProperty('--tf', t);
  const search = (layouts, max, best = null) => {
    for (const l of layouts) {
      setLayout(l);
      const need = best ? best.f * 1.08 : FIT_MIN; // eine andere Aufteilung muss sich lohnen
      if (need > max || !fits(need)) continue;
      let lo = need, hi = max;
      if (fits(max)) lo = max;
      else while (hi - lo > 0.015) { const f = (lo + hi) / 2; if (fits(f)) lo = f; else hi = f; }
      best = { ...l, f: lo };
      if (lo === max) break;
    }
    return best;
  };
  let best;
  if (fresh) {
    root.classList.remove('fit-break', 'fit-over', 'fit-flat');
    const layouts = fitLayouts(root);
    setT(1);
    best = search(layouts, top);
    // Auflösung mit vielen falschen Paaren: im Querformat Antwort und Lösung nebeneinander, bevor etwas aus dem Bild rutscht
    if (!best && innerWidth > viewH() && root.querySelector('.so-static.match')) {
      root.classList.add('fit-flat');
      best = search([{ place: '', col: 1 }], top);
    }
    // Volle Aufgabe: Zuerst gibt der Titel nach, wenn dadurch alles andere spürbar größer wird
    if (root.querySelector('.q-title')) {
      let tf = 1;
      for (const t of [0.8, 0.62]) {
        if (best && best.f >= 0.95) break;
        setT(t);
        const b = search(layouts, top, best);
        if (b !== best) { best = b; tf = t; }
      }
      setT(tf);
    }
    // Wörter, die für ihr Feld zu lang sind, erst dann mitten im Wort trennen, wenn die Schrift sonst zu klein würde
    if (!best || best.f < 0.62) { root.classList.add('fit-break'); const b = search(layouts, top); if (b && (!best || b.f > best.f * 1.15)) best = b; else root.classList.toggle('fit-break', !best); }
    root.fitLayout = best || layouts.at(-1);
    fitCap = best ? best.f : FIT_MIN;
  } else {
    // Karten verschoben o. Ä.: Aufteilung bleibt, die Schrift gibt nur nach, wenn es sein muss
    best = search([root.fitLayout], fitCap);
    // Reicht das nicht (volle Körbe mit langen Wörtern): lieber anders aufteilen als Wörter zerteilen
    if (!best) best = search(fitLayouts(root), fitCap);
    if (!best) { root.classList.add('fit-break'); best = search(fitLayouts(root), fitCap); }
    if (best) root.fitLayout = best;
  }
  setLayout(root.fitLayout);
  setF(best ? best.f : FIT_MIN);
  root.classList.toggle('fit-over', !best); // passt selbst klein nicht: ausnahmsweise scrollen
  if (dock && best) freezeBank(dock, true, () => room() >= 0);
  if (wrap && best && !dock && !root.matches('.fit-side')) {
    const img = wrap.firstElementChild, full = img.naturalWidth ? root.clientWidth * img.naturalHeight / img.naturalWidth : Infinity;
    wrap.style.setProperty('--img-h', Math.floor(Math.min(wrap.offsetHeight + Math.max(0, room()) * 0.8, viewH() * 0.42, full)) + 'px');
  }
  root.classList.remove('fitting');
  // Das Bild steht mittig in seinem Feld: Lupe und Nadel sitzen an seiner Kante, nicht am Rand des Feldes
  if (wrap) {
    const img = wrap.firstElementChild;
    wrap.style.setProperty('--photo-y', img.offsetTop + 'px');
    wrap.style.setProperty('--zoom-r', wrap.clientWidth - img.offsetLeft - img.offsetWidth + 8 + 'px');
    wrap.style.setProperty('--zoom-b', wrap.clientHeight - img.offsetTop - img.offsetHeight + 8 + 'px');
  }
}
// Jede Änderung am Inhalt (neue Frage, verschobene Karte, neue Wertung) wird noch vor dem nächsten Bild eingepasst
new MutationObserver(fitScreen).observe(app, { childList: true, subtree: true, characterData: true });
app.addEventListener('load', (e) => { if (e.target.matches?.('.q-img')) { fitEl = null; fitScreen(); } }, true);
window.addEventListener('resize', () => {
  fitScreen();
  for (const ms of [120, 400]) setTimeout(() => { if (fitEl && fitSize !== innerWidth + 'x' + viewH()) fitScreen(); }, ms); // iPads melden beim Drehen erst die alte Höhe
  // Beim Drehen mitten im Einblenden ließ Chrome einzelne Antworten unsichtbar: Bewegungen sofort beenden
  if (fitEl) for (const a of document.getAnimations?.() || []) if (app.contains(a.effect?.target) && a.effect.getComputedTiming().iterations !== Infinity) a.finish();
});
window.visualViewport?.addEventListener('resize', () => { if (app.querySelector('.dock :is(.text-entry, .est)')) fitScreen(); });
app.addEventListener('focusout', () => setTimeout(() => { if (app.querySelector('.dock.typing')) fitScreen(); }, 60));
document.fonts?.addEventListener?.('loadingdone', () => { fitEl = null; fitScreen(); });

/** Neuer Bildschirm: Frage, Eingaben und Knöpfe steigen nacheinander auf (einmal beim Aufbau, nicht beim Umsortieren).
 *  Eigene Eigenschaften translate/scale, damit sich Ziehen und Platzwechsel (transform) nicht stören */
function enterAnim() {
  if (prefersReducedMotion() || document.body.classList.contains('in-world')) return;
  const all = [...app.querySelectorAll('.q-head > *, .rank-list > *, .so-fields > *, .gap-text:not(.gap-static), .text-entry, .est-row, .est-ends, .scale-labels, .submit-bar > *, .slide-card :is(h2, h3, p, li, blockquote, img), .s-center.screen-in:not(.scene) > :not(.big-emoji, .check-circle, .mini-board)')]
    .filter((el, i, l) => !l.some((o) => o !== el && o.contains(el)) && !el.closest('.reveal'));
  all.slice(0, 16).forEach((el, i) => el.animate([{ opacity: 0, translate: '0 20px', scale: '.97' }, { opacity: 1, translate: '0 0', scale: '1' }],
    { duration: 420, delay: Math.min(i, 9) * 45, easing: 'cubic-bezier(.16,1,.3,1)', fill: 'backwards' }));
}
/** Kurzer Druck-Effekt auf einer gewählten Antwort */
const pressAnim = (el) => { if (el && !prefersReducedMotion()) el.animate([{ scale: '1' }, { scale: '.95' }, { scale: '1.035' }, { scale: '1' }], { duration: 340, easing: 'ease-out' }); };
/** Eigenes Tempo: neue Seite gleitet aus der Blätterrichtung herein */
function navAnim() {
  if (!navDir) return;
  const m = app.querySelector('.s-main');
  if (m) m.classList.add(navDir > 0 ? 'nav-next' : 'nav-prev');
  navDir = 0;
}
const showsScore = () => state && ((state.self && state.self.players) || state.reveal || state.leaderboard || isScored(state.question) || (state.tasks || []).some(isScored));
let playerAudio=null, soundState=null;
function updatePlayerSound(st) {
  if (!(window.AudioContext||window.webkitAudioContext)) return;
  playerAudio ||= createAudio(true);
  const q=st.question, key=st.index+'/'+q?.id+'/'+!!st.secondChance;
  const active=!st.leaderboard && !st.self?.done && !st.spectator && st.phase!=='ended';
  const playing=active && st.phase==='open' && !st.reveal && isScored(q) && !q.during;
  playerAudio.scene(playing?'quiz':active && st.phase==='lobby'?'lobby':null,st,key);
  const prev=soundState;
  const votes=st.coop || st.pace;
  const majority=active && !st.classScoring && !st.secret && st.phase==='open' && votes?.team>0 &&
    votes.counts?.some(n=>n>votes.team/2);
  const tie=active && st.phase==='open' && !st.secret && !!st.pace?.settleAt;
  // Nur öffentliche Wechsel melden. Wiederholte Serverstände bleiben still.
  soundState={key,majority,tie,answered:st.myAnswer!=null,reveal:!!st.reveal,done:st.phase==='ended'||!!st.self?.done};
  if (!prev) return;
  if (soundState.done && !prev.done) playerAudio.sfx('outro');
  else if (active && key!==prev.key && st.secondChance) playerAudio.sfx('chance');
  else if (active && key===prev.key) {
    if (st.reveal && !prev.reveal) {
      const ok=st.classScoring ? st.reveal.wasCorrect : st.reveal.team?.ok ?? st.reveal.wasCorrect;
      playerAudio.sfx(ok==null?'reveal':ok?'correct':'retry');
    } else if (tie && !prev.tie) playerAudio.sfx('tie');
    else if (majority && !prev.majority) playerAudio.sfx('majority');
    else if (soundState.answered && !prev.answered) playerAudio.sfx('answer');
  }
}
function playerSoundControls() {
  const audio=playerAudio;
  if (!audio) return null;
  const box=h('div.player-sound');
  function draw() {
    const option=(key,label)=>h('button.pill.'+key,{type:'button','aria-pressed':String(audio.settings[key]),
      onclick:()=>{
        audio.set({[key]:!audio.settings[key],muted:false});
        if(key==='sfx') audio.sfx('correct');
        draw();
      }},label);
    const mute=h('button.pill.w-chime',{type:'button','aria-pressed':String(!audio.muted),onclick:()=>{
      audio.toggleMute(); audio.sfx('correct'); draw();
    }},icon(audio.muted?'mute':'volume'),audio.muted?'Ton an':'Stumm');
    const vol=h('input',{type:'range',min:0,max:100,value:Math.round(audio.settings.volume*100),
      'aria-label':'Lautstärke',oninput:e=>audio.set({volume:e.target.value/100}),onchange:draw});
    document.querySelectorAll('.snd-btn').forEach((b) => b.draw?.()); // Schalter in der Kopfzeile zeigt denselben Stand
    box.replaceChildren(h('div',mute,vol),h('div',option('music','Musik'),option('sfx','Effekte'),state.world?option('ambience','Umgebung'):null));
  }
  draw(); return box;
}
/** Vollbild im Menü am Namen: umschalten und das Menü schließen */
function fullOption() {
  const b = Full.btn('.wm-btn.wm-full');
  b?.addEventListener('click', () => closeOptions());
  return b;
}
/** Ton an/aus mit einem Tipp: beim Beitreten. In der Sitzung liegt der Ton im Menü am Namen */
function soundButton(cls) {
  if (!(window.AudioContext || window.webkitAudioContext)) return null;
  const audio = playerAudio ||= createAudio(true);
  const btn = h('button' + cls + '.snd-btn', { type: 'button', 'aria-label': 'Ton auf diesem Gerät', onclick: () => {
    closeOptions();
    audio.toggleMute(); audio.sfx('correct'); btn.draw();
  } });
  btn.draw = () => {
    btn.setAttribute('aria-pressed', String(!audio.muted));
    btn.title = audio.muted ? 'Ton aus' : 'Ton an';
    btn.replaceChildren(icon(audio.muted ? 'mute' : 'volume'));
  };
  btn.draw();
  return btn;
}
/** Optionen am eigenen Namen. Das Menü hängt am body: Die Kopfzeile wird bei jeder Folie neu gebaut, es bleibt dabei offen */
let options = null;
function closeOptions(focus) {
  if (!options) return;
  options.off.abort();
  options.el.remove();
  options = null;
  const btn = app.querySelector('.who-btn');
  btn?.setAttribute('aria-expanded', 'false');
  if (focus) btn?.focus();
}
const optionBtn = (cls, name, label, onclick, on) => h('button.wm-btn' + cls, { type: 'button', title: label, 'aria-label': label, ...(on == null ? {} : { 'aria-pressed': String(on) }), onclick }, icon(name));
/** Menü am Namen: senkrecht, nur Symbole. Ton und Verlassen öffnen statt des Menüs eine Leiste am unteren Rand */
const optionList = (el) => [
  (playerAudio ||= window.AudioContext || window.webkitAudioContext ? createAudio(true) : null) && optionBtn('.wm-sound', playerAudio.muted ? 'mute' : 'volume', 'Ton auf diesem Gerät', () => soundBar(el)),
  fullOption(),
  state?.world && wMode === 'hud' && helpOption(),
  !PREVIEW && (state?.lg?.attempt // im Tabellen-Spiel führt der Knopf aus dem Quiz zurück zur Auswahl, erst dort aus der Sitzung
    ? optionBtn('.wm-leave', 'log-out', 'Quiz abbrechen', () => { closeOptions(); lgQuit(); }) : optionBtn('.wm-leave', 'log-out', 'Sitzung verlassen', () => leaveBar(el))),
].filter(Boolean);
/** Aus dem Menü wird die Leiste: dasselbe Element, damit Escape, Tippen daneben und Folienwechsel gleich wirken */
function optionBar(el, label, ...nodes) {
  el.className = 'who-menu who-bar';
  el.removeAttribute('style');
  el.setAttribute('aria-label', label);
  el.replaceChildren(...nodes.filter(Boolean));
}
function soundBar(el) {
  const audio = playerAudio, sound = audio.settings;
  const flip = (key, name, label) => optionBtn('.wm-' + key, name, label, () => {
    audio.set({ [key]: !sound[key], muted: false });
    if (key === 'sfx') audio.sfx('correct');
    show();
  }, sound[key]);
  const mute = optionBtn('.w-chime', 'volume', 'Ton an', () => { audio.toggleMute(); audio.sfx('correct'); show(); }, true);
  const vol = h('input', { type: 'range', min: 0, max: 100, title: 'Lautstärke', 'aria-label': 'Lautstärke',
    // Regler bewegen heißt hören wollen: hebt „stumm“ auf und schaltet die Effekte ein, wenn sonst nichts an ist
    oninput: () => { audio.set({ volume: vol.value / 100, muted: false, ...(sound.music || sound.sfx || sound.ambience ? {} : { sfx: true }) }); show(); },
    onchange: () => audio.sfx('correct') });
  const keys = { music: flip('music', 'music', 'Musik'), sfx: flip('sfx', 'bell', 'Effekte'), ...(state?.world ? { ambience: flip('ambience', 'leaf', 'Umgebung') } : {}) };
  const show = () => {
    const off = audio.muted;
    mute.replaceChildren(icon(off ? 'mute' : sound.volume < .35 ? 'volumeLow' : 'volume'));
    mute.title = off ? 'Ton aus' : 'Ton an'; mute.setAttribute('aria-pressed', String(!off)); mute.setAttribute('aria-label', 'Ton auf diesem Gerät');
    vol.classList.toggle('off', off);
    if (document.activeElement !== vol) vol.value = Math.round(sound.volume * 100);
    for (const k in keys) keys[k].setAttribute('aria-pressed', String(sound[k]));
    document.querySelectorAll('.snd-btn').forEach((b) => b.draw?.()); // Schalter im Warteraum zeigt denselben Stand
  };
  optionBar(el, 'Ton auf diesem Gerät', mute, vol, ...Object.values(keys), optionBtn('.wm-close', 'close', 'Schließen', () => closeOptions(true)));
  show();
  mute.focus({ preventScroll: true });
}
/** Rückfrage; zurück geht es danach über die Karte auf der Beitrittsseite (lgCards in league.js) */
function leaveBar(el) {
  const stay = optionBtn('.wm-close', 'close', 'Abbrechen', () => closeOptions(true));
  optionBar(el, 'Sitzung verlassen?', h('div.wm-ask', { role: 'status' }, h('b', 'Sitzung verlassen?'), state && state.phase !== 'ended' && !EMBED ? h('small', 'Du kannst später weitermachen, dein Stand bleibt.') : null),
    stay, optionBtn('.wm-go', 'check', 'Verlassen', () => leave('')));
  stay.focus({ preventScroll: true });
}
function toggleOptions(btn) {
  if (options) return closeOptions();
  const at = btn.getBoundingClientRect(), off = new AbortController();
  const el = h('div.who-menu', { role: 'dialog', 'aria-label': 'Optionen', style: { left: Math.max(8, at.left) + 'px', top: at.bottom + 8 + 'px' } });
  el.append(...optionList(el));
  options = { el, off };
  document.body.append(el);
  btn.setAttribute('aria-expanded', 'true');
  document.addEventListener('pointerdown', (e) => { if (!el.contains(e.target) && !e.target.closest?.('.who-btn')) closeOptions(); }, { signal: off.signal });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeOptions(true); }, { signal: off.signal });
  addEventListener('resize', () => closeOptions(), { signal: off.signal });
  el.querySelector('button')?.focus({ preventScroll: true });
}

// Außerhalb von #app bleibt der Zähler auch beim Wechsel der Frage erhalten.
let scoreBadge = null, rankBadge = null;
function syncScoreBadge(st) {
  const visible = st && st.phase !== 'ended' && !st.self?.done && (!st.lg || st.lg.attempt)
    && (st.hasQuiz ?? (isScored(st.question) || st.tasks?.some(isScored) || st.reveal || st.score > 0));
  document.body.classList.toggle('has-quiz-score', !!visible);
  if (!visible) {
    scoreBadge?.parentElement?.remove();
    scoreBadge = rankBadge = null;
    return;
  }
  const max = st.lg?.attempt?.max;
  const fmt = n => n.toLocaleString('de-DE');
  const label = (st.teamPace ? 'Team' : 'Gesamt') + 'punkte: ' + fmt(st.score ?? 0) + (max != null ? ' von ' + fmt(max) : '');
  if (!scoreBadge) {
    scoreBadge = h('div.quiz-score', { role: 'status', 'aria-atomic': 'true' });
    rankBadge = h('div.quiz-rank', { role: 'status' }, icon('trophy'), h('b'));
    document.body.append(h('div.quiz-stats', scoreBadge, rankBadge));
  }
  const total = st.score ?? 0, prev = scoreBadge.total;
  // Zugewinn auf der Auflösung: Sterne fliegen von „+10 Punkte“ in den Zähler, erst danach wechselt der Platz
  const gain = prev != null && total > prev && !prefersReducedMotion() ? app.querySelector('.reveal .points') : null;
  const flight = gain ? scoreFlight(total - prev, Number(gain.closest('.reveal').dataset.wait) || 0) : null;
  const rank = st.rank ?? st.reveal?.rank ?? st.leaderboard?.rank;
  const open = !rank && st.rank === null; // 3D: noch keine Wertung
  rankBadge.hidden = !rank && !open;
  if (open && rankBadge.title !== 'Noch kein Platz') {
    rankBadge.title = 'Noch kein Platz';
    rankBadge.setAttribute('aria-label', 'Noch kein Platz');
    clearTimeout(rankBadge.timer); rankBadge.rank = null;
    rankBadge.querySelector('b').textContent = '–';
  }
  if (rank) {
    const players = st.players ?? st.reveal?.players ?? st.leaderboard?.players;
    const title = 'Platz ' + rank + (players ? ' von ' + players : '');
    if (rankBadge.title !== title) {
      rankBadge.title = title;
      rankBadge.setAttribute('aria-label', title);
      turnRank(rank, flight ? flight.end + 150 : 0);
    }
  }
  const space = rank || open ? String(rank || '–').length : 0; // Breite nur messen, wenn sie sich ändern kann
  if (rankBadge.space !== space) {
    rankBadge.space = space;
    document.body.style.setProperty('--rank-w', space ? rankBadge.offsetWidth + 8 + 'px' : '0px');
  }
  if (scoreBadge.getAttribute('aria-label') === label) return;
  scoreBadge.total = total;
  scoreBadge.setAttribute('aria-label', label);
  // Ein neuer Zahlenknoten trennt schnelle Folgefragen von noch laufenden Animationen.
  const value = h('b', { 'aria-hidden': 'true' });
  scoreBadge.replaceChildren(icon('star'), st.teamPace ? 'Team' : '', value, max != null ? '/ ' + fmt(max) : '');
  scoreBadge.getAnimations().forEach(a => a.cancel());
  if (prev == null || total <= prev || prefersReducedMotion()) {
    value.textContent = fmt(total);
    return;
  }
  if (gain) return flyScore(gain, scoreBadge, value, prev, total, flight, fmt);
  rollNumber(value, prev, total, { ms: 460, fmt, round: n => Math.floor(n * 10) / 10 });
  scoreBadge.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.14)', filter: 'brightness(1.15)' }, { transform: 'scale(1)' }], { duration: 440 });
}
/** Neuer Platz: Zahl kippt um, ein Pfeil zeigt kurz die Richtung */
function turnRank(rank, wait) {
  const b = rankBadge.querySelector('b'), badge = rankBadge, was = badge.rank;
  badge.rank = rank;
  clearTimeout(badge.timer);
  if (was == null || was === rank || prefersReducedMotion()) { b.textContent = String(rank); return; }
  badge.timer = setTimeout(() => {
    b.textContent = String(rank);
    const up = rank < was, arrow = h('i.rank-turn' + (up ? '.up' : ''), { 'aria-hidden': 'true' }, up ? '▲' : '▼');
    b.animate([{ translate: `0 ${up ? 14 : -14}px`, opacity: 0 }, { translate: '0 0', opacity: 1 }], { duration: 320, easing: 'cubic-bezier(.34,1.56,.64,1)' });
    badge.append(arrow);
    arrow.animate([{ opacity: 0, translate: `0 ${up ? 8 : -8}px` }, { opacity: 1, translate: '0 0', offset: .2 }, { opacity: 1, translate: '0 0', offset: .75 }, { opacity: 0, translate: `0 ${up ? -8 : 8}px` }], { duration: 1500 }).onfinish = () => arrow.remove();
    if (up) vibrate(20);
  }, wait);
}

/** Zähler unten rechts: Folien und Fragen zusammen, der Rand füllt sich mit dem Fortschritt (im 3D-Abenteuer steht dort der eigene Platz) */
const showNo = (st) => !!st && !st.world && !st.arcade && !!st.question && (st.self ? !st.self.done : !st.lg && !st.leaderboard && !['lobby', 'ended'].includes(st.phase) && !!st.count);
const noText = (st) => (st.self ? `${st.self.step} / ${st.self.steps}` : `${st.no} / ${st.count}`);
const noPct = (st) => Math.round(100 * Math.min(1, Math.max(0, st.self ? st.self.step / Math.max(1, st.self.steps) : (st.index + 1) / Math.max(1, st.total))));
/** Badge mit umlaufendem Zähler. Der Rand ist ein Pfad ab der Mitte oben im Uhrzeigersinn, mit den Ecken des Designs */
function noBox(cls) {
  const NS = 'http://www.w3.org/2000/svg', svg = document.createElementNS(NS, 'svg'), num = h('b');
  const lines = ['no-rail', 'no-fill'].map((c) => { const l = document.createElementNS(NS, 'path'); l.setAttribute('class', c); l.setAttribute('pathLength', '100'); svg.append(l); return l; });
  svg.setAttribute('aria-hidden', 'true');
  const el = h('div' + cls, { role: 'progressbar', 'aria-label': 'Fortschritt', 'aria-valuemin': 0, 'aria-valuemax': 100 }, svg, num);
  const draw = () => {
    const w = el.clientWidth, t = el.clientHeight, css = getComputedStyle(el), edge = parseFloat(css.borderTopWidth) || 0, round = parseFloat(css.borderTopLeftRadius) || 0;
    const m = 1.5 + (round && !edge ? 2 : 0); // halbe Strichstärke; ohne Kontur etwas Abstand, sonst verschwimmt der Rand mit dem Hintergrund
    if (!w || !t) return;
    const q = Math.max(0, Math.min(round - edge, t / 2, w / 2) - m), a = q ? `a${q} ${q} 0 0 1 ` : '';
    const right = w - m, low = t - m;
    svg.setAttribute('viewBox', `0 0 ${w} ${t}`);
    const d = `M${w / 2} ${m}H${right - q}${a && a + `${q} ${q}`}V${low - q}${a && a + `${-q} ${q}`}H${m + q}${a && a + `${-q} ${-q}`}V${m + q}${a && a + `${q} ${-q}`}Z`;
    for (const l of lines) l.setAttribute('d', d);
  };
  new ResizeObserver(draw).observe(el);
  el.show = (st) => { num.textContent = noText(st); el.setAttribute('aria-valuenow', noPct(st)); el.setAttribute('aria-valuetext', noText(st)); el.style.setProperty('--no', noPct(st)); draw(); };
  return el;
}
/** Eigenes Tempo: Pfeile neben dem Zähler, nur wenn es sonst keinen Knopf dafür gibt. „Zurück“, solange dahinter eine Antwort änderbar ist
 *  (self.back vom Server), „Überspringen“ bei offenen Fragen; auf Folien und nach der Antwort steht dort „Weiter“. */
const noArrow = (dir) => h('button.no-go', { type: 'button', onclick: () => selfNav(dir), 'aria-label': dir < 0 ? 'Zurück' : 'Weiter (überspringen)', title: dir < 0 ? 'Zurück' : 'Weiter (überspringen)' }, icon(dir < 0 ? 'prev' : 'next'));
let noBadge = null;
function syncNoBadge(st) {
  const on = showNo(st);
  document.body.classList.toggle('has-slide-no', on);
  if (!on) { noBadge?.remove(); noBadge = null; return; }
  if (!noBadge) {
    noBadge = h('div.quiz-stats.no-stats', noArrow(-1), noBox('.no-box'), noArrow(1));
    document.body.append(noBadge);
  }
  const [back, box, skip] = noBadge.children, solo = st.self && !st.teamPace;
  back.hidden = !solo || !st.self.back;
  skip.hidden = !solo || !!app.querySelector('.self-next, .reveal-next');
  box.show(st);
}

/** Zeitplan der Sterne in Millisekunden: bis 9 Punkte ein Stern je Punkt; land = erster, end = letzter Stern im Zähler */
function scoreFlight(diff, wait) {
  const n = Math.min(9, Math.max(1, Math.round(diff))), start = 620 + wait, step = 80, ms = 680;
  return { n, start, step, ms, land: start + ms, end: start + ms + (n - 1) * step };
}
/** Sterne springen aus „+10 Punkte“ heraus und fliegen im Bogen in den Zähler; jeder erhöht den Stand, der dabei größer wird */
function flyScore(gain, badge, value, prev, total, f, fmt) {
  const box = badge.parentElement, big = document.body.classList.contains('in-world') ? 1 : 1.45;
  const unit = Number.isInteger(prev) && Number.isInteger(total) ? 1 : 10; // ganze Punkte zählen ohne Komma
  value.textContent = fmt(prev);
  gain.animate([{ scale: '1' }, { scale: '1.12' }, { scale: '1' }], { delay: f.start, duration: 420, easing: 'ease-out' });
  if (big > 1) {
    const span = f.end - f.start + 1500, at = (t) => Math.min(1, (t - f.start) / span);
    box.animate([{ scale: '1' }, { scale: String(big), offset: at(f.start + 420) }, { scale: String(big), offset: at(f.end + 1100) }, { scale: '1' }], { delay: f.start, duration: span, easing: 'ease-in-out' });
  }
  const live = () => value.isConnected; // nächste Frage mit neuem Stand: alte Zeitgeber zählen nicht mehr mit
  setTimeout(() => {
    if (!live() || !gain.isConnected) return;
    const a = gain.getBoundingClientRect(), z = badge.getBoundingClientRect(), k = big; // Ziel im vergrößerten Zähler (wächst von links unten)
    const x = a.left + a.width / 2, y = a.top + a.height / 2, dx = z.left + 18 * k - x, dy = z.bottom - z.height * k / 2 - y;
    for (let i = 0; i < f.n; i++) {
      const w = (i / f.n) * Math.PI * 2 - Math.PI / 2, bx = Math.cos(w) * (a.width / 2 + 14), by = Math.sin(w) * (a.height / 2 + 26); // rund um das Schild, die Zahl bleibt lesbar
      const star = h('div.quiz-score-flight', { 'aria-hidden': 'true', style: { left: x + 'px', top: y + 'px' } }, icon('star'));
      document.body.append(star);
      star.animate([
        { transform: 'scale(.3)', opacity: 0, easing: 'cubic-bezier(.16,1,.3,1)' },
        { transform: `translate(${bx}px,${by}px) rotate(${bx > 0 ? 40 : -40}deg)`, opacity: 1, offset: .38, easing: 'cubic-bezier(.5,0,.9,.5)' },
        { transform: `translate(${dx * .72 + bx * .5}px,${dy * .55 + by * .4}px) rotate(${bx > 0 ? 160 : -160}deg) scale(.85)`, opacity: 1, offset: .74, easing: 'linear' },
        { transform: `translate(${dx}px,${dy}px) rotate(${bx > 0 ? 300 : -300}deg) scale(.55)`, opacity: 1 },
      ], { delay: i * f.step, duration: f.ms, fill: 'both' }).onfinish = () => star.remove();
    }
  }, f.start);
  for (let i = 0; i < f.n; i++) setTimeout(() => {
    if (!live()) return;
    const last = i === f.n - 1;
    value.textContent = fmt(last ? total : Math.floor((prev + (total - prev) * (i + 1) / f.n) * unit) / unit);
    value.animate([{ scale: '1.3' }, { scale: '1' }], { duration: 200, easing: 'ease-out' });
    if (last) badge.animate([{ boxShadow: '0 0 0 0 #ffd34d', filter: 'brightness(1.35)' }, { boxShadow: '0 0 0 12px #ffd34d00', filter: 'none' }], { duration: 620, easing: 'ease-out' });
    if (!i || last) vibrate(last ? 18 : 8);
  }, f.land + i * f.step);
}

function topBar() {
  const who = () => [avatar(me.name, state && state.avatar), h('span', me.name)];
  return h('header.s-top',
    h('div.who', me && me.name ? [h('button.who-btn', { type: 'button', title: 'Optionen', 'aria-label': `${me.name}: Optionen`, 'aria-haspopup': 'dialog', 'aria-expanded': String(!!options), onclick: (e) => toggleOptions(e.currentTarget) }, who(), icon('down')), state && state.team != null && TEAMS[state.team] ? h('button.team-pill', { type: 'button', style: { '--c': TEAMS[state.team].color }, title: 'Dein Team – antippen und hochhalten', onclick: () => teamSheet() }, TEAMS[state.team].icon, h('span.lbl', ' ' + TEAMS[state.team].name)) : null] : h('a.logo', { href: '/' }, logoMark(), logoName())),
    h('div', { style: { display: 'flex', gap: '8px', alignItems: 'center' } },
      state && (state.qa || state.qaMuted) && !qaInline ? h('button.pill.qa-btn', { type: 'button', onclick: qaSheet, 'aria-label': 'Frage an die ‹Lehrkraft› stellen' }, qaIcon(), ' Frage') : null,
      null)); // Ton, Vollbild und die Hilfen in 3D liegen im Menü am Namen, Hell/Dunkel gibt es nur vor dem Beitreten (joinHead)
}

async function requestWakeLock() {
  try {
    if ('wakeLock' in navigator && !wakeLock && !document.hidden) {
      wakeLock = await navigator.wakeLock.request('screen');
      wakeLock.addEventListener('release', () => { wakeLock = null; });
    }
  } catch { /* nicht unterstützt */ }
}
document.addEventListener('visibilitychange', () => { if (!document.hidden && me) requestWakeLock(); });

// ---------------------------------------------------------------- Fragen an die Lehrkraft
let qaWas = null, qaNoteT = 0; // letzter Stand der Fragensperre (null = noch keiner: beim Laden kein Hinweis)
/** Host verbietet dieser Person das Fragen oder erlaubt es wieder: Knopf blendet aus bzw. ein, dazu ein kurzer Hinweis oben */
function syncQaMuted() {
  const off = !!state?.qaMuted, was = qaWas;
  if (!state || state.phase === 'ended') { qaWas = null; document.querySelector('.qa-note')?.remove(); document.body.classList.remove('qa-muted', 'qa-gone'); return; }
  if (off === was) return;
  qaWas = off;
  document.body.classList.toggle('qa-muted', off);
  document.body.classList.toggle('qa-gone', off && was === null);
  clearTimeout(qaNoteT);
  if (was === null || (!off && !state.qa)) return;
  if (off) { document.querySelector('.sheet-bg.qa-sheet')?.remove(); vibrate(20); }
  document.querySelector('.qa-note')?.remove();
  const note = h('div.qa-note' + (off ? '.off' : ''), { role: 'status' }, h('span.qa-note-ic', { 'aria-hidden': 'true' }, qaIcon()), h('span', off ? 'Du kannst in dieser Sitzung keine Fragen mehr stellen.' : 'Du kannst wieder Fragen stellen.'));
  document.body.append(note);
  if (off) setTimeout(() => { if (qaWas) document.body.classList.add('qa-gone'); }, 420);
  qaNoteT = setTimeout(() => { note.classList.add('out'); setTimeout(() => note.remove(), 420); }, 5200);
}
function qaSheet() {
  const bg = h('div.sheet-bg.qa-sheet');
  const ta = h('textarea.input', { rows: 3, maxlength: 300, placeholder: 'Deine Frage …', 'aria-label': 'Deine Frage', enterkeyhint: 'send' });
  const send = h('button.btn.primary.big.block', { type: 'submit', disabled: true }, 'Senden');
  const close = () => bg.remove();
  ta.addEventListener('input', () => { send.disabled = !ta.value.trim(); });
  const form = h('form.sheet', {
    onsubmit: async (e) => {
      e.preventDefault();
      send.disabled = true;
      try {
        await api(`/api/s/${me.code}/qa`, { body: { pid: me.pid, token: me.token, text: ta.value.trim() } });
        close();
        toast([icon('check'), ' Frage gesendet'], 'ok');
        vibrate(20);
      } catch (er) { toast(er.message, 'error'); send.disabled = false; }
    },
  }, h('div.row-between', h('b', qaIcon(), ' Frage an die ‹Lehrkraft›'), h('button.btn.icon.ghost', { type: 'button', onclick: close, 'aria-label': 'Schließen' }, icon('close'))),
  h('p', { style: { margin: '0 0 10px', color: 'var(--muted)', fontSize: '.9rem', fontWeight: 600 } }, state && state.qaAnon ? 'Ohne Namen' : 'Die ‹Lehrkraft› sieht deinen Namen'), ta, h('div', { style: { height: '10px' } }), send);
  bg.addEventListener('mousedown', (e) => { if (e.target === bg) close(); });
  bg.append(form);
  document.body.append(bg);
  setTimeout(() => ta.focus(), 50);
}

// ---------------------------------------------------------------- Beitreten
/** Kopfzeile beim Beitreten: Logo links, Sprache (und Hell/Dunkel ohne Design) rechts; Aussehen je Design in style.css */
function joinHead(tour, logo = logoThemed(), fixed = false) {
  const lang = fixed ? null : langPick(); // fest: die Sprache wurde beim Start gewählt
  if (lang) lang.dataset.tour = 'join.lang';
  const sound = soundButton('.btn.ghost');
  if (sound) sound.dataset.tour = 'join.sound';
  return h('header.join-head', logo, h('div.join-tools', tour ? joinHelp(tour) : null, sound, lang, themeButton('button.btn.ghost.theme-corner')));
}
/** „?“ beim Beitreten: Texte und Mechanik der Tutorials lädt erst der Klick, damit die Seite am Handy klein bleibt */
let tourFiles = null;
function joinHelp(tour) {
  const load = (name) => new Promise((ok, bad) => {
    const s = h('script', { src: document.querySelector('script[src*="/student.js"]').src.replace('/student.js', '/' + name) });
    s.onload = ok; s.onerror = bad;
    document.head.append(s);
  });
  return h('button.btn.ghost.tour-help', { type: 'button', title: 'Tutorial: diese Ansicht erklären', 'aria-label': 'Tutorial starten', 'data-tour': 'tour.help',
    onclick: async (e) => {
      const btn = e.currentTarget;
      try { await (tourFiles ||= ['luma-clips.js', 'luma.js', 'tour.js'].reduce((p, f) => p.then(() => load(f)), load('tutorials.js'))); } catch { tourFiles = null; toast('Keine Verbindung. Bitte nochmal versuchen.', 'error'); return; }
      if (btn.isConnected) startTour(tour);
    } }, '?');
}
function showJoin(prefill = '', err = '') {
  screenKey = 'join';
  prefill ||= probeCode;
  if (document.body.dataset.design && !state) { document.body.classList.remove('lg-skin'); delete document.body.dataset.design; BRAND_PROPS.forEach((k) => document.body.style.removeProperty(k)); delete document.body.dataset.accent; applyTheme(); skinStatusBar(); } // Design der vorigen Sitzung weg
  if (stream) { stream.close(); stream = null; }
  const input = h('input.code-input', {
    inputmode: 'numeric', pattern: '[0-9 ]*', autocomplete: 'off', maxlength: 7, placeholder: '123 456',
    'aria-label': 'Code', 'data-tour': 'join.code', value: prefill ? formatCode(prefill) : '',
  });
  const errEl = h('div.error-msg', { role: 'alert' }, err);
  const btn = h('button.btn.primary.big.block', { type: 'submit' }, 'Beitreten');
  input.addEventListener('input', () => {
    const d = input.value.replace(/\D/g, '').slice(0, 6);
    input.value = d.length > 3 ? d.slice(0, 3) + ' ' + d.slice(3) : d;
    errEl.textContent = '';
    if (d.length === 6) { if (form.requestSubmit) form.requestSubmit(); else submit(); }
  });
  // Nicht in der App (eigener Scanner auf ihrer Startseite) und nicht eingebettet (dort ohne Kamera)
  const scan = IN_APP || appPlayer || window.parent !== window ? null : h('button.btn.icon', { type: 'button', 'data-tour': 'join.scan', title: 'QR-Code scannen', 'aria-label': 'QR-Code scannen',
    onclick: () => qrScanDialog(({ code, k, invitation }) => {
      if (invitation) { location.assign(invitation); return; }
      Object.assign(scanKey, { code, k }); input.value = formatCode(code); errEl.textContent = ''; submit();
    }, raw => {
      const parsed = QuizeQR.parseScan(raw, { dev: true });
      return parsed.kind === 'student' && parsed.server === QZ.origin ? { value: { invitation: parsed.url } } : qrSessionCode(raw);
    }) }, icon('qr'));
  async function submit(e) {
    if (e) e.preventDefault();
    const code = input.value.replace(/\D/g, '');
    if (code.length !== 6) { errEl.textContent = 'Der Code hat 6 Ziffern.'; input.classList.remove('shake'); void input.offsetWidth; input.classList.add('shake'); return; }
    btn.disabled = true;
    try {
      if (await lgKnown(code)) return;
      const info = await api(codePath(code));
      if (!EMBED && Lang.session(info, '/?c=' + code)) return; // Sprache der Sitzung oder Organisation, dann geht es dort weiter
      if (Front.reload(info.front, '/?c=' + code)) return; // Seite von vor einem Update: neu laden, bevor ein Name eingegeben ist
      showName(code, info);
    } catch (er) {
      errEl.textContent = joinError(er, 'Diesen Code gibt es nicht.');
      input.classList.remove('shake'); void input.offsetWidth; input.classList.add('shake');
      vibrate(80);
    } finally { btn.disabled = false; }
  }
  const form = h('form.card.join-card.screen-in', { onsubmit: submit, novalidate: true },
    h('div', { 'data-tour': 'join.switch' }, entrySwitch('code')),
    h('h1', 'Mitmachen'),
    h('div.code-scan', input, scan), h('div', { style: { height: '10px' } }), errEl, btn,
    !appPlayer && joinProfile() ? forgetJoin(() => showJoin(input.value.replace(/\D/g, ''))) : null,
  );
  const foot = h('p.s-foot', h('a', { href: QZ.url('/datenschutz') }, 'Datenschutz'), ' · ', h('a', { href: QZ.url('/impressum') }, 'Impressum'), ' · ', h('a', { href: QZ.url('/nutzungsbedingungen#melden') }, 'Verstoß melden'), ' · ', h('a', { href: QZ.url('/licenses/index.html') }, 'Lizenz und Quellcode'));
  if (!appPlayer && !IN_APP && window.parent === window) api('/api/info').then(info => {
    if (info.learning && form.isConnected) form.append(h('div.auth-links', h('a', { href: QZ.url('/teacher#/student') }, '‹Schülerkonto›')));
  }).catch(() => {});
  const again = lgCards();
  // Schülergruppen: auf diesem Gerät gemerkte eigene Präsentationen (Gruppenordner) direkt anbieten
  const mine = h('div.pupil-join-wrap');
  fetch(QZ.url('/api/pupil/items'), { credentials: 'same-origin' }).then((r) => (r.ok ? r.json() : null)).then((me) => {
    if (!me || !me.items || !me.items.length || screenKey !== 'join') return;
    mine.replaceChildren(h('div.card.pupil-join', h('h2', icon('folder'), ' Eure Präsentationen'),
      me.items.map((x) => h('a.pupil-join-item', { href: '/teacher#/edit/' + x.surveyId },
        h('b', String(x.title || 'Ohne Titel').replace(/\*\*|__|\$/g, '')), h('small', icon('people'), ` ${x.group} · ${x.folder}`), h('span', icon('arrowRight'))))));
  }).catch(() => {});
  app.replaceChildren(joinHead('joincode', h('a.logo', { href: '/' }, logoMark(), logoName())), h('main.s-main', h('div.s-center', again.top, form, again.rest, mine, foot)));
  Splash.arrive(); // Ladebild weg, sobald die Ansicht steht
  if (!prefill && !again.top.firstChild) setTimeout(() => input.focus(), 50); // mit Rückkehr-Karte keine Tastatur darüber
}

function switchProfile(code, draft = () => ({})) {
  return h('button.btn.block', { type: 'button', onclick: () => appNotify('profile-select', { code, ...draft() }) }, icon('people'), ' Profil wechseln');
}
function showName(code, info = {}, edit = false, guest = false) {
  if (info.collect) { location.replace(QZ.url('/bauen.html#/abgeben/' + code)); return; } // Präsentation abgeben statt beitreten (local.js)
  const { title, teams = false, world = false } = info;
  screenKey = 'name';
  // Design der Präsentation schon beim Beitreten (wie danach in der Sitzung)
  const design = world ? null : info.design || null;
  document.body.classList.toggle('lg-skin', !!design);
  applyAccent(document.body, info.theme || null, design);
  skinStatusBar();
  // zuletzt verwendeter Spitzname (nur auf diesem Gerät) ist schon eingetragen – ändern geht, loslegen auch
  // Angemeldet: Spitzname und Emoji aus „Mein Profil“ gehen vor (info.you); die 3D-Figur kommt weiter von diesem Gerät
  const saved = joinProfile(), you = !guest && !appPlayer?.nick && info.you || null;
  const profile = guest ? null : you ? { ...saved, ...(you.nick ? { nick: you.nick } : {}), ...(you.avatar ? { emoji: you.avatar } : {}) } : saved;
  const fromAccount = (!!info.account && !saved) || (!!you?.nick && !world); // steht im Konto (im Spieler-Test auch gleich dort gespeichert): auf dem Gerät nichts merken
  const nick = profile?.nick || '';
  const kind = world ? 'figure' : 'emoji';
  const lastAva = profile?.[kind];
  const remember = h('input', { type: 'checkbox', name: 'rememberJoin', checked: !!saved,
    onchange: () => { if (!remember.checked) store.del(JOIN_PROFILE); } });
  // schon einmal mitgemacht: Name und Avatar von zuletzt – direkt teilnehmen oder ändern
  if (!edit && nick && (world ? isFigure(lastAva) : isEmojiAva(lastAva))) return welcomeBack(code, info, nick, lastAva);
  const input = h('input.input', { maxlength: 20, autocomplete: 'off', autocapitalize: 'words', enterkeyhint: 'go', 'aria-label': 'Dein Spitzname', placeholder: 'Dein Spitzname', value: nick });
  const errEl = h('div.error-msg', { role: 'alert' });
  const btn = h('button.btn.primary.big.block', { type: 'submit', 'data-tour': 'join.go' }, 'Los geht’s ', icon('arrowRight'));
  const face = h('span.join-me', { 'aria-hidden': 'true' }); // große Vorschau: So sehen dich die anderen
  const ava = avatarChooser(lastAva, teams ? {} : null, !world, (a) => face.replaceChildren(avatarPic(a, '.avatar')));
  for (const [sel, name] of [['.ava-grid', 'join.figure'], ['.ava-tints', 'join.tint']]) { const el = ava.el.querySelector(sel); if (el) el.dataset.tour = name; }
  if (edit) setTimeout(() => { input.focus(); input.select(); }, 60);
  async function submit(e) {
    e.preventDefault();
    const name = input.value.trim();
    if (!name) { errEl.textContent = 'Bitte gib einen Spitznamen ein.'; input.classList.remove('shake'); void input.offsetWidth; input.classList.add('shake'); input.focus(); return; }
    btn.disabled = true;
    try {
      const selected = ava.value;
      await joinAs(code, name, selected, info);
      if (!appPlayer && !fromAccount && remember.checked) store.set(JOIN_PROFILE, { ...joinProfile(), nick: name, [kind]: selected, until: Date.now() + 90 * DAY_MS });
    } catch (er) {
      errEl.textContent = er.message;
      btn.disabled = false;
      if (er.status === 404) setTimeout(() => showJoin('', er.message), 1200);
    }
  }
  const form = h('form.card.join-card.with-ava.screen-in', { onsubmit: submit, novalidate: true },
    title ? rich('div.join-title', title) : null,
    h('div.join-who', { 'data-tour': 'join.name' }, h('h1', 'Wie willst du genannt werden?'), h('div.name-row', face, input)),
    ava.el,
    appPlayer || fromAccount ? null : h('label.remember.join-remember', { 'data-tour': 'join.remember' }, remember, h('span', h('b', 'Namen und Avatar merken'),
      h('small', '90 Tage auf diesem Gerät für den Schnellbeitritt. Nur auf privaten Geräten.', ' ',
        h('a', { href: QZ.url((info.privacyUrl || '/datenschutz') + '#geraetespeicher'), target: '_blank', rel: 'noopener noreferrer' }, 'Datenschutz')))),
    errEl, btn,
    appPlayer ? switchProfile(code, () => ({nick:input.value, avatar:ava.value})) : null,
    h('button.btn.ghost.block', { type: 'button', 'data-tour': 'join.other', onclick: () => showJoin(), style: { marginTop: '8px' } }, icon('arrowLeft'), ' Anderer Code'),
  );
  app.replaceChildren(joinHead('join', undefined, info.langFixed), h('main.s-main', h('div.s-center', form)));
  Splash.arrive();
  // schon eingetragen: keine Tastatur aufklappen, Enter/Tippen auf „Los geht’s“ reicht
  if (!edit) setTimeout(() => (nick ? btn.focus({ preventScroll: true }) : input.focus()), 50);
}
async function joinAs(code, name, avatar, info) {
  if (info.full && !EMBED) Full.set(true); // vom Host gewählt; muss vor dem ersten await stehen, sonst zählt der Tipp nicht mehr
  const key = info.league ? null : moderationKey(code, info.createdAt);
  const r = await api(codePath(code, '/join'), { body: { name, avatar, api: PLAYER_API, ...(key ? { dev: sessionId(key) } : {}) } }).catch(async (e) => {
    if (e.status === 412 && Front.reload(e.data?.front, '/?c=' + code)) await new Promise(() => {}); // Update während der Namenseingabe
    throw e;
  });
  const resume = { ...(appPlayer ? { since:appPlayer.since } : {}), code, pid: r.pid, token: r.token, key, ...(info.full ? { full: true } : {}), origin: QZ.origin, until: Date.now() + (info.league ? LG_STORE : 2 * DAY_MS) };
  me = { ...resume, name: r.name };
  store.set(SKEY, resume);
  if (!EMBED) lgKeep(me, info);
  if (EMBED) parent.postMessage({ type: 'quize-probe-me', me }, location.origin); else history.replaceState(null, '', '/?c=' + code);
  requestWakeLock();
  vibrate(20);
  connect();
}
/** Wiedererkannt (Name und Avatar von zuletzt auf diesem Gerät): mit einem Tipp teilnehmen – oder ändern */
function welcomeBack(code, info, nick, ava) {
  const mine = !appPlayer?.nick && !!info.you?.nick;
  const errEl = h('div.error-msg', { role: 'alert' });
  const change = () => showName(code, info, true);
  const act = (name, sym, label, onclick) => h('button.btn.wb-change', { type: 'button', title: label, 'aria-label': label, 'data-tour': name, onclick }, icon(sym));
  const go = h('button.btn.primary.big.block', { type: 'button', 'data-tour': 'back.go' }, 'Teilnehmen ', icon('arrowRight'));
  go.onclick = async () => {
    go.disabled = true;
    try { await joinAs(code, nick, ava, info); } catch (er) {
      errEl.textContent = er.message;
      go.disabled = false;
      if (er.status === 404) setTimeout(() => showJoin('', er.message), 1200);
      else if (er.status === 409 || er.status === 400) setTimeout(() => showName(code, info, true), 1400); // z. B. Name schon vergeben → ändern
    }
  };
  const card = h('div.card.join-card.wb-card.screen-in',
    info.title ? rich('div.join-title', info.title) : null,
    h('p.wb-kicker', mine ? 'Dein Profil aus „Mein Profil“' : 'Schön, dass du wieder dabei bist!'),
    h('button.wb-who', { type: 'button', title: 'Name oder Avatar ändern', 'aria-label': nick + ': Name oder Avatar ändern', 'data-tour': 'back.who', onclick: change }, avatarPic(ava, '.avatar.wb-ava'), h('b.wb-name', nick)),
    errEl,
    go,
    appPlayer ? [switchProfile(code), h('button.btn.ghost.block', { type: 'button', onclick: () => showName(code, info, true, true) }, 'Als Gast teilnehmen')] : null,
    h('div.wb-acts',
      act('back.other', 'arrowLeft', 'Anderer Code', () => showJoin()),
      act('back.edit', 'edit', 'Name oder Avatar ändern', change),
      appPlayer || (mine && !joinProfile()) ? null : act('back.forget', 'trash', 'Gespeicherten Namen und Avatar löschen', () => { store.del(JOIN_PROFILE); change(); })));
  app.replaceChildren(joinHead('joinback', undefined, info.langFixed), h('main.s-main', h('div.s-center', card)));
  Splash.arrive();
  setTimeout(() => go.focus({ preventScroll: true }), 50);
}

// ---------------------------------------------------------------- Live-Verbindung
let banner = null, offlineTimer = null;
function connStatus(s) {
  if (s === 'online') {
    clearTimeout(offlineTimer);
    if (banner) { banner.remove(); banner = null; }
    return;
  }
  clearTimeout(offlineTimer);
  offlineTimer = setTimeout(async () => {
    if (!banner) { banner = h('div.conn-banner', h('span.spinner'), 'Verbinde neu …'); document.body.append(banner); }
    Splash.arrive(null, 0); // Hinweis zeigen statt endlos zu laden
    try {
      const info = await api(`/api/s/${me.code}?pid=${encodeURIComponent(me.pid)}&token=${encodeURIComponent(me.token)}`);
      if (!info.member) leave('Du bist nicht mehr in dieser Sitzung. Tritt einfach neu bei.', me.code, true);
    } catch (e) {
      if (e.status === 404) leave('Diese Sitzung ist beendet.', '', true);
    }
  }, 1500);
}
/** Sitzung im Vollbild, Seite neu geladen: Der Browser hat es beendet, der erste Tipp startet es wieder. Danach entscheidet nur noch das Menü am Namen */
function fullAgain() {
  if (!me?.full || EMBED || !Full.can() || Full.on()) return;
  const off = new AbortController(), pid = me.pid;
  document.addEventListener('click', (e) => {
    if (e.target.closest?.('.who-btn')) return; // erst das Menü öffnen lassen
    off.abort();
    if (me?.pid === pid && !e.target.closest?.('.who-menu')) Full.set(true);
  }, { capture: true, signal: off.signal });
}
/** gone: Der Server kennt die Teilnahme nicht mehr oder sie soll weg, auch ein gemerktes Tabellen-Spiel (league.js) */
function leave(msg, prefill = '', gone = false) {
  if (EMBED) return parent.postMessage({ type: 'quize-probe-exit' }, location.origin);
  if (gone) lgForget(me);
  clearDeck();
  store.del(SKEY);
  if (stream) { stream.close(); stream = null; }
  if (banner) { banner.remove(); banner = null; }
  clearTimeout(offlineTimer);
  if (me?.full) Full.set(false);
  me = null; state = null;
  syncScoreBadge(null);
  syncNoBadge(null);
  closeOptions();
  playerAudio?.destroy(); playerAudio=null; soundState=null;
  launchCd.destroy();
  worldOff();
  updateTimer({});
  selfVideo.close();
  document.body.classList.remove('lg-skin');
  delete document.body.dataset.design;
  applyTheme();
  showJoin(prefill, msg);
}
lockZoom(true); // die ganze Teilnahmeseite, auch Beitritt und Warteraum
// Nur Arbeitsspeicher. Eine zweite Verbindung desselben Teilnehmers erhält
// weiterhin vollständige Fragen, bis sie ihr eigenes Paket bestätigt hat.
let deck = null;
function clearDeck() {
  if (!deck) return;
  deck.abort.abort();
  for (const url of deck.images.values()) URL.revokeObjectURL(url);
  deck = null;
}
// Vorschau im Editor: noch nicht hochgeladene Bilder (App, bauen.html) kennt nur die Seite darüber
window.quizeImage = name => deck?.images.get(name) || (EMBED ? parent.quizeImage?.(name) : undefined);
async function warmImages(cache, names) {
  let index = 0, bytes = 0;
  async function next() {
    while (deck === cache && index < names.length && bytes < 64 * 1024 * 1024) {
      const name = names[index++];
      try {
        const res = await fetch(mediaUrl(name), { priority: 'low', cache: 'no-store', signal: cache.abort.signal });
        if (!res.ok || !res.headers.get('content-type')?.startsWith('image/')) continue;
        const blob = await res.blob();
        if (deck !== cache) return;
        bytes += blob.size;
        cache.images.set(name, URL.createObjectURL(blob));
      } catch { /* reguläres Nachladen bleibt möglich */ }
    }
  }
  await Promise.all([next(), next()]);
}
async function prepareDeck(cache) {
  const { pid, token, code } = me;
  const path = '/api/s/' + code + '/deck';
  try {
    if (!cache.pack) {
      cache.pack = await api(path, { body: { pid, token } });
      if (deck !== cache) return;
      warmImages(cache, cache.pack.images);
    }
    await api(path, { body: { pid, token, ready: cache.pack.id, client: cache.client } });
  } catch { /* Server liefert ohne Bestätigung weiterhin vollständige Folien. */ }
}
async function unpackSlide(cache, st) {
  const [index, raw] = st.slideRef;
  const bytes = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
  if (!cache.decoded.has(index)) {
    const data = bytes(cache.pack.slides[index]);
    const key = await crypto.subtle.importKey('raw', bytes(raw), 'AES-GCM', false, ['decrypt']);
    const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: data.subarray(0, 12) }, key, data.subarray(12));
    cache.decoded.set(index, new TextDecoder().decode(plain));
  }
  st.question = tfWords(JSON.parse(cache.decoded.get(index)));
  if (deck === cache) onState(st);
}
function connect(preload = true) {
  if (stream) stream.close();
  clearDeck();
  const url = `/api/s/${me.code}/stream?pid=${encodeURIComponent(me.pid)}&token=${encodeURIComponent(me.token)}`;
  if (!preload || !window.crypto?.subtle || !crypto.randomUUID) {
    stream = liveStream(url, onState, connStatus, 2);
    return;
  }
  const cache = deck = { client: crypto.randomUUID(), decoded: new Map(), images: new Map(), abort: new AbortController() };
  stream = liveStream(url + '&client=' + cache.client, st => {
    if (!st.slideRef) return onState(st);
    if (deck === cache) unpackSlide(cache, st).catch(() => { if (deck === cache) connect(false); });
  }, status => {
    connStatus(status);
    if (status === 'online' && deck === cache) prepareDeck(cache);
  }, 2);
}
function onState(st) {
  if (st.w || st.w2) return worldPlayers(st); // 3D-Abenteuer: Positionen der Figuren
  if (st.react) return reactionRain(st.react); // Emojis der anderen im Warteraum
  if (st.arcadeLive) { if (state?.arcade?.id === st.arcadeLive) app.querySelector('.arcade-pad')?.syncLive?.(st.live); return; } // Spiel mit Spielleitung
  if (st.kicked) return leave(st.banned ? 'Du wurdest aus dieser Sitzung ausgeschlossen.' : st.gone ? 'Diese Sitzung ist beendet.' : 'Du wurdest aus der Sitzung entfernt.', '', true);
  if (st.waiting) return waitScreen(st);
  syncClock(st.now);
  if (state && state.seq > st.seq) return; // veraltet
  LearnMaps.use(st); // Vorschau und Spieler-Test: Stand kommt nicht über den Server
  state = st;
  if (st.phase === 'ended') { clearDeck(); if (st.ephemeral) { stream?.close(); stream = null; } }
  if (st.name && me) me.name = st.name;
  lgSync(st);
  if (st.phase === 'ended' && me?.key) moderationIds(me.key);
  render();
  Splash.arrive(null, 0); // Neuladen mitten in der Sitzung: keine Zeit verlieren
  freshFront();
}
/** Es treten gerade ungewöhnlich viele bei: warten, bis der Host einlässt. Geht von selbst weiter */
function waitScreen(st) {
  if (state) { // war schon in der Sitzung und wartet jetzt mit
    state = null;
    worldOff(); updateTimer({}); launchCd.destroy(); clearDeck(); syncScoreBadge(null); syncNoBadge(null); closeOptions();
  }
  if (st.name && me) me.name = st.name;
  document.body.classList.toggle('lg-skin', !!st.design);
  applyAccent(document.body, st.theme || null, st.design || null);
  skinStatusBar();
  setScreen('waitroom', () => [joinHead(null), h('main.s-main', h('div.s-center', h('div.card.join-card.wb-card', { role: 'status' },
    h('h1', 'Gleich geht’s los'), h('p.wb-kicker', 'Gerade kommen sehr viele dazu. Du bist angemeldet und wirst gleich eingelassen. Lass diese Seite offen.'), h('span.spinner'), h('b', st.name || ''))))]);
  Splash.arrive(Promise.resolve(), 0); // der Kringel hier gehört zur Ansicht
}
/** Stört Neuladen gerade niemanden? Im Warteraum, im Menü des Tabellen-Spiels und zwischen zwei Fragen – nicht beim Tippen, mit offenem Fenster, im Minispiel oder in der 3D-Welt */
function frontIdle(st = state) {
  if (!me || !st || EMBED || !['lobby', 'closed', 'open'].includes(st.phase)) return false;
  if (document.querySelector('.sheet-bg, dialog[open]') || document.activeElement?.matches('input, textarea, [contenteditable]')) return false;
  if (st.phase === 'lobby') return !st.launchAt;
  if (st.phase === 'open') return !!st.lg && !st.lg.attempt && !st.question;
  return !st.world && !st.secondChance && !(st.arcade && !st.arcade.done) && !(st.nextAt && st.nextAt - serverTime() < 5000) && !(st.tasks || []).some((t) => t.myAnswer == null);
}
let frontTimer = 0;
/** Update während der Sitzung: im nächsten ruhigen Moment neu laden, die Geräte leicht versetzt. Der Zugang ist gemerkt, Name und Punkte bleiben */
function freshFront() {
  if (frontTimer || !Front.old() || !frontIdle()) return;
  frontTimer = setTimeout(() => { frontTimer = 0; if (frontIdle() && store.get(SKEY)?.pid === me.pid) Front.reload(); }, 400 + Math.random() * 2000);
}
Front.changed = freshFront;

// ---------------------------------------------------------------- Bildschirme
/** Ergebnis passt immer ganz auf den Bildschirm: --k verkleinert Symbol, Schrift und Karten gemeinsam, auch nach Drehen oder mit Adressleiste */
function fitArcadeResult(pad) {
  const fit=()=>{
    if(!pad.isConnected || !pad.clientHeight) return;
    const cs=getComputedStyle(pad), top=parseFloat(cs.paddingTop), low=pad.clientHeight-parseFloat(cs.paddingBottom), wide=pad.clientWidth-parseFloat(cs.paddingRight);
    const parts=[...pad.children].filter(el=>el.offsetHeight && !el.matches('.arcade-surprise,.fx-count,.fx-intro'));
    // offsetTop kennt keine Verschiebung: Die Karten sind beim Messen noch unterwegs
    const fits=k=>{ pad.style.setProperty('--k',k); return parts.every(el=>el.offsetTop>=top-1 && el.offsetTop+el.offsetHeight<=low+1 && el.offsetLeft+el.offsetWidth<=wide+1); };
    let k=1;
    while(!fits(k) && k>.3) k=Math.round((k-.03)*100)/100;
  };
  fit();
  if(typeof ResizeObserver==='function') new ResizeObserver(fit).observe(pad);
}
/** Ende eines Minispiels auf dem Handy: Auftritt des Symbols, Punkte zählen hoch, Druckwelle und Konfetti, dann die Einzelheiten.
 *  Es geht nur um den Gewinn aus diesem Spiel, die Gesamtpunkte zählt danach die Tabelle zusammen. */
function arcadeResult(pad, g, game) {
  const math=ArcadeRules.isMath(g.kind), row=g.row;
  const counts=!g.solo || g.kind==='hop' || ArcadeRules.isDirect(g.kind); // ohne Quiz gibt es für Perlen und Sterne keine Punkte
  const total=counts ? g.gain : g.hits, good=g.won || total>0;
  const icon=ArcadeFx.icons[g.kind];
  const title=g.won ? (g.team==null?'Gewonnen!':'Dein Team gewinnt!') : g.place<=3 && good ? 'Stark gespielt!' : good ? 'Gut gemacht!' : 'Nächstes Mal klappt’s!';
  const card=(value,text,cls='')=>h('div'+cls,h('b',String(value)),h('small',text));
  const cards=[g.places>1?card(g.place+'.','Platz von '+g.places+(g.team==null?'':' Teams'),g.won?'.gold':''):null];
  if(g.kind==='hop') {
    cards.push(card(row.hits,row.hits===1?'Sprung':'Sprünge'));
    if(row.bonus) cards.push(card('+'+fmtNum(row.bonus),'Siegerbonus','.gold'));
    cards.push(row.newRecord?card('★','Neuer Rekord!','.gold'):card(row.record,'Dein Rekord'));
  } else if(math) cards.push(card('✓ '+row.hits,'richtig'),card('✗ '+(row.turn+1-row.hits),'falsch'));
  else if(g.kind==='puzzle') cards.push(card(row.hits,row.hits===1?'Feld gelöst':'Felder gelöst'));
  else if(ArcadeRules.isLeader(g.kind)) { if(row?.led) cards.push(card('👑 '+row.led+'×','Spielleitung')); }
  else if(ArcadeRules.isTeam(g.kind)) { if(row?.sum) cards.push(card(row.sum,g.kind==='tug'?'deine Züge':'gute Schläge')); }
  else if(counts) cards.push(card(g.hits+'/'+game.goal,'Treffer'));
  const number=h('b.ar-num'), stage=h('div.ar-stage',
    h('i.ar-rays'),h('i.ar-wave'),h('i.ar-wave'),
    Array.from({length:14},(_,i)=>h('i.ar-star',{style:{'--a':(i*360/14+(i%3)*9)+'deg','--i':i,'--d':(34+i%4*5)+'vmin'}},i%3?'✦':'★')),
    h('div.ar-coin',h('span',g.won?'🏆':icon)));
  pad.classList.add('result');
  if(g.won) pad.classList.add('won');
  if(!good) pad.classList.add('calm');
  pad.append(stage,h('h2.ar-title',title),
    h('div.ar-points',number,h('small',counts?(total===1?'Punkt':'Punkte'):'Treffer von '+game.goal)),
    h('div.ar-cards',cards),
    g.kept?h('p.ar-note','Dein früherer Bonus ist schon verrechnet.'):null);
  fitArcadeResult(pad);
  const fmt=n=>(counts?'+':'')+fmtNum(n);
  rollNumber(number,0,total,{delay:650,ms:1100,fmt});
  if(prefersReducedMotion() || !good) return;
  setTimeout(()=>{
    if(!pad.isConnected) return;
    pad.classList.add('burst');
    confetti({count:g.won?220:70,y:.42});
    vibrate(g.won?[40,60,40,60,80]:[25,40,25]);
  },1750);
}
function arcadeController(g) {
  playerAudio?.scene(null,{},g.id);
  const game = ArcadeRules.games[g.kind];
  const math = ArcadeRules.isMath(g.kind), duration = g.duration;
  const playHere = g.row && (g.local ?? !math);
  const label = h('strong');
  const team = g.team==null ? '' : ' · '+TEAMS[g.team].icon+' Team '+TEAMS[g.team].name;
  const pad = h('section.arcade-pad', h('b', game.title+team),
    h('span', g.no ? '#' + g.no + ' · ' + me.name : 'Zuschauen am Beamer'), label);
  if(g.team!=null) { // Teamfarbe als Rahmen, auch wenn die Teams nur für dieses Spiel ausgelost sind
    pad.classList.add('in-team');
    pad.style.setProperty('--team',TEAMS[g.team].hex);
  }
  app.append(pad);
  const intro=()=>{ if(!g.done && pad.isConnected) ArcadeFx.intro(pad,g,{name:me.name,avatar:state.avatar},game.title); };
  const remaining=g.automatic && !g.done ? (g.from ?? g.start-ArcadeRules.intro-ArcadeRules.countdown)-serverTime() : 0;
  pad.begin=next=>{ g.start=next.start; g.wait=next.wait; }; // Host hat den Countdown gestartet
  if(remaining<=0) intro();
  else {
    const sign=ArcadeFx.sign(pad,g.kind,remaining);
    setTimeout(()=>{ intro(); ArcadeFx.reveal(sign); },remaining);
  }
  pad.classList.add(g.kind+'-play');
  if (math) pad.classList.add('math-play');
  if (!g.no) return;
  if (g.done) {
    arcadeResult(pad,g,game);
    return;
  }
  ArcadeFx.countdown(pad,g);
  if(g.live) {
    const play=(ArcadeRules.isTeam(g.kind)?TeamPlay:LeaderPlay).pad(pad,g,{name:me.name,avatar:state.avatar},body=>
      api('/api/s/'+me.code+'/arcade',{body:{pid:me.pid,token:me.token,id:g.id,...body}}));
    pad.syncLive=play.sync;
    return;
  }
  if(g.kind==='puzzle') return playPuzzle(pad,label,g,(key,question)=>
    api('/api/s/'+me.code+'/arcade',{body:{pid:me.pid,token:me.token,id:g.id,key,question}}));
  if (g.row) pad.syncPlayer = row => { if (row.at >= g.row.at) g.row = row; };
  if (playHere) {
    pad.classList.add('local-play');
    const canvas = h('canvas',{width:900,height:540}), ctx = canvas.getContext('2d');
    const field = Object.assign(Object.create(g),{pad:true}); // folgt g.start
    pad.append(canvas);
    canvas.onpointerdown = e => { if (e.button===0) buttons[arcadeTouch(canvas,e,g.kind)]?.click(); };
    function draw() {
      if (!pad.isConnected) return;
      const t = Math.min(serverTime()-g.start,duration-1);
      ctx.save();
      ctx.scale(3,3);
      arcadeTile(ctx,field,g.row,math || g.kind==='hop'?t:Math.max(0,t),0);
      ctx.restore();
      requestAnimationFrame(draw);
    }
    draw();
  }
  let question = -1, pending = false;
  const buttons = game.keys.map((key,i) => {
    function press() {
      const t = serverTime() - g.start;
      if (t < 0 || t >= duration || state?.arcade?.id !== g.id || btn.disabled || pending) return;
      if (math) pending = true;
      if (!matchMedia('(prefers-reduced-motion: reduce)').matches)
        btn.animate?.([{transform:'scale(.94)'},{transform:'scale(1)'}],160);
      api('/api/s/' + me.code + '/arcade', {body:{pid:me.pid,token:me.token,id:g.id,key:i,at:Math.round(serverTime()),...(math?{question}:{})}})
        .then(reply => { if (reply.row) pad.syncPlayer(reply.row); })
        .catch(() => { if (pad.isConnected) toast('Eingabe nicht angekommen.', 'error'); })
        .finally(() => { pending = false; });
    }
    const btn = h('button', {type:'button', 'aria-label':g.kind==='hop' ? ['Links','Rechts'][i] : key,
      onpointerdown:e => { if (e.button===0) press(); }, onclick:e => { if (!e.detail) press(); }}, key);
    return btn;
  });
  pad.append(h('div.arcade-controls', buttons));
  // Dieselben Tasten wie in der Vorschau, auch wenn noch kein Knopf fokussiert ist.
  const shortcuts = buttons.length===1 ? [' '] : buttons.length===2 ? ['ArrowLeft','ArrowRight'] : ['1','2','3'];
  buttons.forEach((btn,i)=>btn.setAttribute('aria-keyshortcuts',shortcuts[i]===' '?'Space':shortcuts[i]));
  function shortcut(e) {
    if (!pad.isConnected || e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey ||
        e.target.isContentEditable || e.target.closest?.('input,textarea,select,[role=dialog]')) return;
    const btn = buttons[shortcuts.indexOf(e.key)];
    if (!btn) return;
    e.preventDefault();
    if (!e.repeat) btn.click();
  }
  document.addEventListener('keydown',shortcut);
  function tick() {
    if (!pad.isConnected) return document.removeEventListener('keydown',shortcut);
    const t = serverTime() - g.start;
    const hint = playHere ? game.hint : 'Schau zum Beamer';
    const seconds = Math.ceil((duration-t)/1000)+' s · ';
    const hop = g.kind==='hop';
    const wave = !math && !hop && ArcadeRules.waveAt(t);
    const locked = !math && g.row && (hop ? g.row.at && g.start+t-g.row.at < ArcadeRules.pause('hop',g.row)
      : wave.turn===g.row.turn);
    const message = t < -ArcadeRules.countdown ? 'Schau zur Anleitung auf dem Beamer' :
      t < 0 ? 'Start in ' + Math.ceil(-t/1000) + ' · ' + hint :
      t >= duration ? 'Geschafft!' : hop ? seconds+g.row.hits+' Sprünge · Rekord '+Math.max(g.row.record,g.row.hits) :
      g.row ? seconds+(math ? (playHere ? ArcadeRules.points(g.kind,g.row)+' Punkte' : hint) :
        'Welle '+(wave.turn+1)+'/'+game.goal+' · '+g.row.hits+' Treffer') : hint;
    if (label.textContent!==message) label.textContent=message;
    if (math) {
      question = ArcadeRules.mathTurn(g.row,g.start+t);
      const feedback = question === g.row.turn;
      const card = feedback ? g.row.previous : g.row.current;
      buttons.forEach((btn,i)=>{
        const answer = g.kind==='flash' && !playHere?game.keys[i]:card.choices[i]; // sonst stehen die Rechnungen auf dem Beamer
        const mark = feedback && i===ArcadeRules.solution(card) ? '✓ ' : feedback && i===g.row.key ? '× ' : '';
        const text = t<0 ? '–' : mark+answer;
        if (btn.textContent !== text) {
          btn.textContent = text;
          btn.classList.toggle('correct',mark==='✓ ');
          btn.classList.toggle('miss',mark==='× ');
          if(mark==='✓ ' && g.row.ok && i===g.row.key) ArcadeFx.burst(btn);
          btn.setAttribute('aria-label',text);
        }
      });
    }
    buttons.forEach((btn,i)=>{
      if(!math){
        const result = locked && g.row.key===i ? (g.row.ok?'hit':'miss') : '';
        if(btn.dataset.result!==result) { btn.dataset.result=result; if(result==='hit') ArcadeFx.burst(btn); }
      }
      const disabled = t < 0 || t >= duration || !!locked || (math && question === g.row.turn);
      if(btn.disabled!==disabled) btn.disabled=disabled;
    });
    if (t < duration) setTimeout(tick, math || locked ? 25 : 60);
    else document.removeEventListener('keydown',shortcut);
  }
  tick();
}
let zoomView = '';
/** Vor jeder Frage, jedem Minispiel und jeder Auflösung wieder 100 % Zoom, nicht bei jeder neuen Antwort */
function freshZoom(st) {
  const key = JSON.stringify([st?.phase, st?.no, st?.question?.id, st?.question?.mini, st?.self?.step, !!st?.reveal, st?.arcade?.id, st?.arcade?.done, !!st?.leaderboard]);
  if (key === zoomView) return;
  zoomView = key;
  resetZoom();
}
function render() {
  freshZoom(state);
  syncQaMuted();
  if (state) Words.use(state.words || 'school'); // Bezeichnungen der Organisation (ältere Server: Schule)
  if (state?.arcade) { syncScoreBadge(state); syncNoBadge(state); }
  const pad = app.querySelector('.arcade-pad');
  if (state?.arcade) {
    if (pad && pad.dataset.round === state.arcade.id + state.arcade.done) {
      pad.begin?.(state.arcade);
      if (state.arcade.live) pad.syncLive?.(state.arcade.live);
      if (state.arcade.row) pad.syncPlayer?.(state.arcade.row);
      return;
    }
    pad?.remove();
    arcadeController(state.arcade);
    app.querySelector('.arcade-pad').dataset.round = state.arcade.id + state.arcade.done;
    return;
  }
  pad?.remove();
  renderMain();
  syncScoreBadge(state);
  syncNoBadge(state);
  if (state?.pace) {
    const p = state.pace, slide = state.question?.type === 'content';
    const el = document.querySelector('.pace-status');
    if (el) el.textContent = p.resolved ? 'Gleich geht es weiter' : p.settleAt ? 'Keine klare Mehrheit · gleich zählen die meisten Stimmen' :
      'Team ' + TEAMS[state.team].name + ' · ' + p.answered + '/' + p.team + (slide ? ' bereit' : state.paceAvg ? ' geantwortet' : ' abgestimmt');
    for (const btn of document.querySelectorAll('.self-next,.reveal-next')) {
      btn.hidden = !slide;
      if (slide) { const label = p.ready ? 'Auf das Team warten' : 'Ich bin bereit'; btn.disabled = p.ready; if (btn.matches('.dock-ic')) { btn.title = label; btn.ariaLabel = label; btn.replaceChildren(icon(p.ready ? 'hourglass' : 'check')); } else btn.textContent = label; }
    }
    paceVotes(p);
  } else if (state?.coop && !state.world) paceVotes(state.coop, true); // 2D „Gemeinsam als Klasse“
  syncGroup();
  syncTeamColor();
  syncHandouts();
  syncMethod();
}

/** 2D-Team-Pace: Abstimmung im eigenen Team (Quiz: Stimmen je Antwort, Mehrheit markiert; Schätzfrage: Team-Median) */
function paceVotes(p, cls = false) {
  const el = document.querySelector('.pace-votes');
  const q = state.question;
  if (!el || !q) return;
  const key = JSON.stringify([q.id, p.counts, p.median, p.answered, p.team, state.myAnswer]);
  if (el.dataset.k === key) return;
  el.dataset.k = key;
  const head = h('div.pv-head', icon('people'), cls ? ` ‹Kurs›: ${p.answered} von ${p.team} abgestimmt` : ` Team ${TEAMS[state.team].name}: ${p.answered} von ${p.team} ${state.paceAvg ? 'geantwortet' : 'abgestimmt'}`);
  if (q.type === 'quiz' && Array.isArray(p.counts)) {
    const mine = Array.isArray(state.myAnswer) ? state.myAnswer[0] : null;
    const max = Math.max(1, ...p.counts);
    el.replaceChildren(head, ...q.options.map((o, i) => h('div.pv-row' + (!state.classScoring && p.counts[i] * 2 > p.team ? '.maj' : '') + (i === mine ? '.mine' : ''),
      h('b.pv-l', q.tf ? '' : LETTERS[i]), h('span.pv-t', ...inlineNodes(o)),
      h('span.pv-meter', h('i', { style: { width: Math.round((100 * p.counts[i]) / max) + '%' } })), h('b.pv-n', String(p.counts[i])))),
      h('small.pv-hint', state.classScoring ? 'Jede Antwort zählt für ‹den Kursdurchschnitt›. Ändern geht bis zur Auflösung.' : cls ? 'Stimmt mehr als die Hälfte richtig, punktet ‹der ganze Kurs› – je mehr richtig, desto mehr Punkte. Ändern geht bis zum Auflösen.'
        : p.counts.some((n) => n * 2 > p.team) ? 'Die Mehrheit zählt für das ganze Team.'
        : 'Noch keine Mehrheit – sprecht euch ab! Sonst zählt die Antwort mit den meisten Stimmen, bei Gleichstand gibt es keine Punkte.'));
  } else if (q.type === 'estimate' && p.median != null) {
    el.replaceChildren(head, h('div.pv-med', state.classScoring ? 'Bisheriger Median zur Orientierung: ' : cls ? '‹Kurs-Median›: ' : 'Team-Median: ', h('b', fmtNum(p.median, q.decimals || 0) + (q.unit ? ' ' + q.unit : ''))));
  } else el.replaceChildren(head);
}

// ---------------------------------------------------------------- Arbeitsform (Werkzeug der Lehrkraft): Symbol unten links
// Neue Arbeitsform → kurz groß als Blatt, danach bleibt sie klein unten links (antippen = wieder groß)
let methodShown = null;
function syncMethod() {
  const m = state && state.method && METHODS[state.method.k] ? state.method : null;
  let el = document.querySelector('.s-method');
  document.body.classList.toggle('has-method', !!m);
  if (!m) { el?.remove(); document.querySelector('.sheet-bg.method-sheet')?.remove(); return; }
  if (!el || el.dataset.k !== m.k) {
    const nu = h('button.s-method', { type: 'button', 'data-k': m.k, title: 'Arbeitsform: ' + METHODS[m.k].name, 'aria-label': 'Arbeitsform: ' + METHODS[m.k].name, onclick: () => methodSheet() },
      h('span.mb-ic', methodIcon(m.k)), h('b', METHODS[m.k].name));
    if (el) el.replaceWith(nu); else document.body.append(nu);
    el = nu;
  }
  const key = m.k + ':' + m.at;
  if (methodShown == null) methodShown = sessionStorage.getItem('ms:method') || '';
  if (key !== methodShown) { methodShown = key; sessionStorage.setItem('ms:method', key); vibrate([20, 60, 20]); methodSheet(); }
}
function methodSheet() {
  document.querySelector('.sheet-bg.method-sheet')?.remove();
  const m = state && state.method && METHODS[state.method.k];
  if (!m) return;
  const bg = h('div.sheet-bg.method-sheet');
  const close = () => bg.remove();
  bg.append(h('div.sheet', { role: 'dialog', 'aria-label': 'Arbeitsform' },
    h('div.ms-tile', methodIcon(state.method.k)),
    h('small.ms-kicker', 'Jetzt'),
    h('h2', m.name),
    h('p.muted', m.hint),
    h('button.btn.primary.big.block', { type: 'button', onclick: close }, 'Alles klar')));
  bg.addEventListener('click', (e) => { if (e.target === bg) close(); });
  document.body.append(bg);
}

// ---------------------------------------------------------------- Geteilte Links und Dateien (Werkzeug „Teilen“ der Lehrkraft)
// Neues erscheint sofort als Blatt; danach bleibt alles über den 📎-Chip in der Kopfzeile erreichbar.
let hoSeen = null;
function syncHandouts() {
  const hs = (state && state.handouts) || [];
  const bar = app.querySelector('.s-top > div:last-child');
  const old = app.querySelector('.s-top .ho-pill');
  if (!hs.length || !bar) old?.remove();
  else if (!old || old.dataset.n !== String(hs.length)) {
    const pill = h('button.pill.ho-pill', { type: 'button', 'data-n': hs.length, title: 'Von der ‹Lehrkraft› geteilt', 'aria-label': `${hs.length} geteilte Inhalte öffnen`, onclick: () => handoutSheet() }, icon('link'), ' ', String(hs.length));
    if (old) old.replaceWith(pill); else bar.prepend(pill);
  }
  if (!me) return;
  const key = 'ms:ho:' + me.code;
  if (hoSeen == null) { try { hoSeen = new Set(JSON.parse(sessionStorage.getItem(key) || '[]')); } catch { hoSeen = new Set(); } }
  const fresh = hs.filter((x) => !hoSeen.has(x.id));
  const open = document.querySelector('.sheet-bg.ho-sheet');
  if (open && open._draw) open._draw(open._fresh ? new Set([...open._fresh, ...fresh.map((x) => x.id)]) : null);
  if (!fresh.length) { if (open && !hs.length) open.remove(); return; }
  fresh.forEach((x) => hoSeen.add(x.id));
  sessionStorage.setItem(key, JSON.stringify([...hoSeen]));
  if (!open) { vibrate([20, 60, 20]); handoutSheet(new Set(fresh.map((x) => x.id))); }
}
/** Liste der geteilten Inhalte; fresh = gerade neu angekommen (oben, hervorgehoben) */
function handoutSheet(fresh = null) {
  document.querySelector('.sheet-bg.ho-sheet')?.remove();
  const bg = h('div.sheet-bg.ho-sheet');
  const close = () => bg.remove();
  bg._draw = (f = fresh) => {
    bg._fresh = f;
    const hs = [...((state && state.handouts) || [])].reverse();
    if (!hs.length) return close();
    const news = f ? hs.filter((x) => f.has(x.id)) : [];
    const rest = hs.filter((x) => !news.includes(x));
    const row = (x, isNew) => {
      const dl = x.kind === 'file' && !['pdf', 'png', 'jpg', 'jpeg', 'gif', 'webp', 'txt', 'mp3', 'm4a', 'mp4'].includes(x.ext); // Office & Co.: herunterladen
      return h('a.ho-item' + (isNew ? '.new' : ''), { href: x.url, target: '_blank', rel: 'noopener noreferrer', ...(dl ? { download: x.name } : {}) },
        h('span.ho-ic', handoutIcon(x)), h('span.ho-t', h('b', x.title), h('small', handoutSub(x))), h('span.ho-go', dl ? 'Laden' : 'Öffnen'));
    };
    bg.replaceChildren(h('div.sheet', { role: 'dialog', 'aria-label': 'Von der ‹Lehrkraft› geteilt' },
      h('div.row-between', h('h2', news.length ? (news.length === 1 ? [icon('paperclip'), ' Neu von der ‹Lehrkraft›'] : [icon('paperclip'), ` ${news.length} neue Inhalte`]) : [icon('paperclip'), ' Geteilt']), h('button.btn.icon.ghost', { type: 'button', 'aria-label': 'Schließen', onclick: close }, icon('close'))),
      h('div.ho-items', news.map((x) => row(x, true)), news.length && rest.length ? h('div.ho-sep', 'Schon geteilt') : null, rest.map((x) => row(x, false))),
      hs.some((x) => x.kind === 'file') ? h('p.ho-note', 'ⓘ Dateien werden nicht gespeichert und sind nur während der Sitzung abrufbar – bei Bedarf jetzt auf dem Gerät sichern.') : null));
  };
  bg.addEventListener('click', (e) => { if (e.target === bg) close(); });
  bg._draw();
  document.body.append(bg);
}

// ---------------------------------------------------------------- Gruppen (von der Lehrkraft während der Sitzung gebildet)
// Chip in der Kopfzeile („Gruppe 3“); bei neuer Einteilung einmal das Blatt mit den Mitgliedern.
let groupShown = null;
const groupKey = (g) => (g ? `${me && me.code}:${g.i}/${g.n}:${g.members.join('|')}` : '');
/** Team bzw. Gruppe finden: farbiger Rahmen ums ganze Display – nur während der Gruppenfindung (Teams: im Warteraum,
 *  Gruppen: die erste Minute nach der Einteilung). Danach bleibt die Farbe nur dezent in der Pille oben. Nicht im 3D-Abenteuer. */
const FIND_MS = 60000;
let teamColorT = 0;
function syncTeamColor() {
  const g = state && state.group, tm = state && state.team != null ? TEAMS[state.team] : null;
  const groupLeft = g && g.at ? FIND_MS - (serverTime() - g.at) : 0;
  const finding = state && !state.world && ((tm && state.phase === 'lobby') || (!tm && groupLeft > 0));
  const c = finding ? (tm ? tm.color : groupColor(g.i)) : null;
  clearTimeout(teamColorT);
  if (finding && !tm) teamColorT = setTimeout(syncTeamColor, groupLeft + 50); // nach der Minute wieder dezent
  document.body.classList.toggle('has-team', !!c);
  if (c) document.body.style.setProperty('--team-c', c); else document.body.style.removeProperty('--team-c');
}
/** Vollbild in der Teamfarbe zum Hochhalten („Wer ist noch Rot?“) */
function teamSheet() {
  const tm = state && state.team != null ? TEAMS[state.team] : null;
  if (!tm) return;
  document.querySelector('.sheet-bg.group-sheet')?.remove();
  const bg = h('div.sheet-bg.group-sheet.team-sheet');
  const close = () => bg.remove();
  bg.append(h('div.sheet', { role: 'dialog', 'aria-label': 'Dein Team', style: { '--c': tm.color } },
    h('div.gs-badge', h('span', 'Team'), h('b.ts-icon', tm.icon)),
    h('h2.ts-name', tm.name),
    h('p.ts-hint', 'Halte dein Handy hoch und such die anderen mit derselben Farbe.'),
    h('button.btn.primary.big.block', { type: 'button', onclick: close }, 'Zurück')));
  bg.addEventListener('click', (e) => { if (e.target === bg) close(); });
  document.body.append(bg);
}
function syncGroup() {
  const g = state && state.group;
  const who = app.querySelector('.s-top .who');
  const old = app.querySelector('.s-top .group-pill');
  const pill = g && who ? h('button.pill.group-pill', { type: 'button', style: { '--c': groupColor(g.i) }, title: 'Deine Gruppe', onclick: () => groupSheet() }, h('i.gp-dot'), h('span', 'Gruppe ' + (g.i + 1))) : null;
  if (old && pill && old.textContent === pill.textContent) { /* unverändert */ } else { if (old) old.remove(); if (pill) who.append(pill); }
  if (!g) { if (groupShown) { groupShown = null; document.querySelector('.sheet-bg.group-sheet')?.remove(); } return; }
  const key = groupKey(g);
  if (groupShown == null) groupShown = sessionStorage.getItem('ms:grp') || '';
  if (key !== groupShown) { groupShown = key; sessionStorage.setItem('ms:grp', key); groupSheet(); }
  else { const open = document.querySelector('.sheet-bg.group-sheet'); if (open && open._draw) open._draw(); }
}
function groupSheet() {
  document.querySelector('.sheet-bg.group-sheet')?.remove();
  const bg = h('div.sheet-bg.group-sheet');
  const close = () => bg.remove();
  bg._draw = () => {
    const g = state && state.group;
    if (!g) return close();
    const sh = h('div.sheet', { role: 'dialog', 'aria-label': 'Deine Gruppe', style: { '--c': groupColor(g.i) } },
      h('div.gs-badge', h('span', 'Gruppe'), h('b', String(g.i + 1))),
      h('h2', 'Ihr seid ein Team!'),
      h('ul.gs-members', g.members.map((n) => h('li' + (me && n === me.name ? '.me' : ''), avatar(n), h('span', n), me && n === me.name ? h('small', 'du') : null))),
      g.points > 0 || showsScore() ? h('p.gs-score', h('b', String(g.points)), ' Punkte seit der Einteilung', g.n > 1 ? [' · ', h('b', `Platz ${g.rank}`), ` von ${g.n}`] : null) : null,
      h('button.btn.primary.big.block', { type: 'button', onclick: close }, 'Los geht’s'));
    bg.replaceChildren(sh);
  };
  bg.addEventListener('click', (e) => { if (e.target === bg) close(); });
  bg._draw();
  document.body.append(bg);
}

function renderMain() {
  const st = state;
  if (!st) return;
  updatePlayerSound(st);
  updateTimer(st);
  // Design der Präsentation (bzw. des Tabellen-Spiels) gilt auf dem Handy für den ganzen Bildschirm – Fragen, Antworten, Folien.
  // Das 3D-Abenteuer hat eine eigene Darstellung.
  const design = st.world ? null : st.design || null;
  document.body.classList.toggle('plain-slides', !design && !st.world);
  document.body.classList.toggle('lg-skin', !!st.lg || !!design);
  applyAccent(document.body, lgResTheme(st) || st.theme, design, st.world ? 0 : st.question?.pinLight, st.world ? 0 : st.question?.bgLight, st.world ? 0 : st.question?.bgBlur);
  skinStatusBar();
  launchCd.sync(st.phase === 'lobby' ? st.launchAt || 0 : 0);
  if (selfVideo.sync(st)) return; // Video auf dem eigenen Gerät liegt über allem, auch über der 3D-Welt
  if (worldRender(st)) return; // 3D-Abenteuer (world-ui.js)
  if (st.lg && (!st.lg.attempt || st.phase === 'ended')) return lgRender(); // Tabellen-Spiel: Stufen, Quizze, Ergebnis (league.js)
  if (st.phase === 'ended') return renderEnded();
  if (st.leaderboard) return renderBoard();
  if (st.self && st.self.done) return renderFinished();
  if (st.phase === 'lobby' || !st.question) return renderLobby();
  const q = st.question;
  if (st.miniPoll) {
    const poll = st.miniPoll;
    setScreen('vote:' + poll.id, () => {
      const ballot = MiniDemo.ballot(poll, game => api('/api/s/' + me.code + '/mini-vote',
        { body: { pid: me.pid, token: me.token, poll: poll.id, game } }));
      return shell(Object.assign(ballot.el, { updatePoll: ballot.update }));
    });
    document.querySelector('.mg-vote')?.updatePoll(poll);
    return;
  }
  if (st.miniBreak) {
    const pick = st.miniBreak === 'pick';
    const game = MiniDemo.info(q.mini);
    return setScreen('mini:' + q.id + ':' + st.miniBreak + ':' + q.mini, () => shell(h('div.s-center.mg-before',
      h('h2', pick ? 'Gleich geht’s los!' : game.name),
      pick ? null : MiniDemo.movie(q.mini),
      h('p', pick ? 'Die Spielleitung wählt das Minispiel aus.' : game.rule),
      !pick && st.team != null ? h('small', game.team) : null,
      pick ? null : h('b', 'Warte auf das Startsignal'))));
  }
  if(st.secondChance && st.spectator && st.phase==='open')
    return setScreen('chance:'+q.id,()=>shell(h('div.s-center',h('h2','Zweite Chance'),h('p',st.protectedAnswer?'Du hast schon richtig geantwortet. Deine Punkte bleiben erhalten.':'Die anderen spielen gerade ihre zweite Chance.'))));
  if (st.self && q.type === 'content') return renderSlide(q, []);
  if (q.type === 'content') {
    // Folie: zugehörige Fragen nacheinander, danach die Folie zum Mitlesen
    const tasks = st.tasks || [];
    if (viewSlide && viewSlide !== q.id) viewSlide = null;
    const edit = tasks.find((t) => t.id === editing);
    const pending = tasks.find((t) => t.myAnswer == null);
    const target = edit || (!viewSlide ? pending : null);
    if (target) return renderQuestion(target, target.myAnswer, { task: tasks.indexOf(target), of: tasks.length, slide: q });
    return renderSlide(q, tasks);
  }
  if (q.type === 'video') return renderVideo(q);
  if (st.startsAt && st.phase === 'open' && st.startsAt - serverTime() > 50) return renderCountdown(q, st.startsAt);
  endReading();
  if (isScored(q) && st.reveal) return q.type === 'estimate' ? renderEstimateReveal(q) : isPartial(q) ? renderPartsReveal(q) : renderReveal(q);
  if (st.phase === 'closed') return renderClosed(q);
  const my = st.myAnswer;
  const entries = Array.isArray(my) ? my.length : 0;
  const multiEntry = q.type === 'wordcloud' || q.type === 'open';
  if (multiEntry && entriesLeft(q, entries) <= 0) return renderSent(q, my);
  if (my != null && editing !== q.id) return renderSent(q, my);
  renderQuestion(q, my);
}

/** Countdown oben rechts neben der Kopfzeile, im Stil des Designs (style.css → „Countdown“; Quiz-Zeit oder 30-s-Countdown der Lehrkraft) – unabhängig vom Bildschirm,
 *  damit Eingaben beim Start des Countdowns nicht verloren gehen */
let timerEl = null, timerKey = '', timerRaf = 0;
/** links neben den Knöpfen der Kopfzeile: Die bleiben mit und ohne Countdown an derselben Stelle */
function placeTimer() {
  const tools = app.querySelector('.s-top > :last-child');
  if (timerEl) document.body.style.setProperty('--tools', (tools?.offsetWidth ? tools.offsetWidth + 10 : 0) + 'px');
}
addEventListener('resize', placeTimer);
document.fonts?.ready.then(placeTimer);
function updateTimer(st) {
  const on = st.deadline && st.phase === 'open' && !st.leaderboard && !st.reveal && !(st.startsAt && st.startsAt > serverTime() + 50);
  const k = on ? String(st.deadline) : '';
  if (k === timerKey) return;
  timerKey = k;
  cancelAnimationFrame(timerRaf);
  if (!on) { if (timerEl) { timerEl.remove(); timerEl = null; } return; }
  if (!timerEl) { timerEl = h('div.s-timer', { role: 'timer' }, h('span')); document.body.append(timerEl); }
  placeTimer();
  const num = timerEl.lastChild;
  const total = st.deadlineTotal || ((st.question && st.question.time) || 30) * 1000;
  const deadline = st.deadline;
  (function tick() {
    const left = Math.min(total, Math.max(0, deadline - serverTime()));
    const f = left / total;
    timerEl.style.setProperty('--f', f.toFixed(4)); // Rest als Ring
    num.textContent = Math.ceil(left / 1000);
    timerEl.classList.toggle('low', left < 5000);
    if (left > 0) timerRaf = requestAnimationFrame(tick);
  })();
}

/** Statusleiste des Handys in der Hintergrundfarbe des Designs (sonst wie Hell/Dunkel) – wirkt wie Vollbild */
function skinStatusBar() {
  if (!document.body.dataset.design) return applyTheme();
  const c = getComputedStyle(document.body).backgroundColor;
  document.querySelectorAll('meta[name="theme-color"]').forEach((el) => { el.content = c; });
}

function shell(...content) {
  return [topBar(), ...(hasSelfBar() ? [selfBar()] : []), h('main.s-main', ...content)];
}

// ---------------------------------------------------------------- Eigenes Tempo
/** Leiste oben: im 3D-Abenteuer Fortschritt mit Vor/Zurück, bei Team-Pace der Stand des Teams. Sonst zählt das Badge unten rechts (syncNoBadge) */
const hasSelfBar = () => !!state?.self && !!(state.world || state.teamPace);
const forwardJourney = () => state?.world && state.layout === 'adventure';
function selfBar() {
  const s = state.self;
  if (state.teamPace) return h('nav.self-nav', state.world ? h('b.sn-txt', s.step + ' / ' + s.steps) : null, h('span.pace-status'));
  const pct = s.done ? 100 : Math.round(((s.step - 1) / Math.max(1, s.steps)) * 100);
  const fill = h('i', { style: { width: navPct + '%' } });
  requestAnimationFrame(() => requestAnimationFrame(() => { fill.style.width = pct + '%'; }));
  navPct = pct;
  return h('nav.self-nav', { 'aria-label': 'Fortschritt' },
    forwardJourney() ? null : h('button.sn-btn', { type: 'button', disabled: !s.back, onclick: () => selfNav(-1), 'aria-label': 'Zurück', title: s.back ? 'Zurück' : 'Hier geht es nur vorwärts.' }, icon('prev')),
    h('div.sn-track', { role: 'progressbar', 'aria-valuemin': 0, 'aria-valuemax': s.steps, 'aria-valuenow': s.done ? s.steps : s.step - 1 }, fill),
    h('span.sn-txt', ...(s.done ? [icon('check'), ' Fertig'] : [`${s.step} / ${s.steps}`])),
    h('button.sn-btn', { type: 'button', disabled: s.done, onclick: () => selfNav(1), 'aria-label': 'Weiter (überspringen)' }, icon('next')));
}
let navBusy = false;
/** Schutz vor Durchklicken (eigenes Tempo): ms bis zur Freigabe der Antworten (openAt) bzw. von „Weiter“ nach dem Antworten (holdTo) */
const holdLeft = (k) => (!PREVIEW && state?.[k] ? Math.max(0, state[k] - serverTime()) : 0);
/** Sperre vorbei: Die Teile werden kräftig und federn der Reihe nach einmal kurz. Die Einblendung des Designs läuft dabei nicht noch einmal */
function wake(parts, items = parts) {
  if (prefersReducedMotion()) return;
  parts.forEach((x) => x.animate([{ opacity: .6 }, { opacity: 1 }], { duration: 180, easing: 'ease-out' }));
  items.forEach((x, i) => x.animate([{ scale: 1 }, { scale: 1.035, offset: .4 }, { scale: 1 }], { duration: 260, delay: Math.min(i, 7) * 35, easing: 'ease-out' }));
}
/** Knopf „Weiter“: nach dem Antworten erst nach einer Sekunde, solange ist er blass. Nicht „disabled“: Daran hängen Größe, Rahmen und Einblendung, sie sprängen sonst beim Freigeben. Zu frühes Tippen fängt selfNav ab */
function holdNext(btn) {
  const ms = holdLeft('holdTo');
  if (!ms) return btn;
  btn.setAttribute('aria-disabled', 'true'); btn.classList.add('holding');
  setTimeout(() => { btn.removeAttribute('aria-disabled'); btn.classList.remove('holding'); wake([btn]); }, ms);
  return btn;
}
/** Antworten schon lesbar, aber erst nach kurzer Zeit wählbar. Mit Lesezeit nicht nötig: Dort erscheinen sie erst danach (renderReading) */
function holdAnswers(box) {
  const ms = holdLeft('openAt'), parts = [...box.children].slice(1);
  if (!ms || !parts.length || state.startsAt) return;
  box.classList.add('hold-on');
  parts.forEach((x) => { x.inert = true; });
  setTimeout(() => { box.classList.remove('hold-on'); parts.forEach((x) => { x.inert = false; }); wake(parts, parts.flatMap((x) => { const o = [...x.querySelectorAll('.opt')]; return o.length ? o : [x]; })); }, ms);
}
async function selfNav(dir, extra = {}) {
  if (dir !== 1 && (forwardJourney() || !state?.self?.back)) return;
  if (state?.teamPace && (!['content', 'video'].includes(state.question?.type) || state.pace?.ready)) return;
  if (navBusy || (dir === 1 && holdLeft('holdTo') > 0)) return; // gerade erst geantwortet
  navBusy = true;
  navDir = dir;
  try {
    const r = await api(`/api/s/${me.code}/nav`, { body: { pid: me.pid, token: me.token, dir, qid: state.question?.id, ...extra } });
    vibrate(8);
    editing = null; viewSlide = null;
    // Der gleiche Stand kommt auch live an – nur neu zeichnen, wenn er nicht schon da ist
    if (r.state && (!state || r.state.seq > state.seq)) { state = r.state; screenKey = ''; render(); }
  } catch (e) {
    navDir = 0;
    toast(e.message, 'error');
    if (e.status === 403) connStatus('offline');
  } finally { navBusy = false; }
}
/** Eigenes Tempo, alles durch: zurück zur Eingabe des Codes, ohne auf das Ende der Sitzung zu warten. Auf der letzten Folie zählt sie dabei als bearbeitet. */
const codeBtn = (cls = '') => state.lg ? lgBackBtn(cls) : h('button.btn' + cls, { type: 'button', onclick: async () => { if (state.self && !state.self.done) await selfNav(1); leave(''); } }, icon('qr'), ' Zur Code-Eingabe');
const lastSources = (q) => !!state.self && !state.teamPace && q?.layout === 'sources' && state.self.step >= state.self.steps;
/** Knopf der flachen Leiste unter der Folie: nur ein Symbol, die Beschriftung steht im Tooltip */
const dockBtn = (label, ic, onclick, cls = '') => h('button.btn.dock-ic' + cls, { type: 'button', title: label, 'aria-label': label, onclick }, icon(ic));
const nextBtn = (label = 'Weiter') => holdNext(h('button.btn.primary.big.self-next', { type: 'button', onclick: () => selfNav(1) }, label, ' ', icon('arrowRight')));
/** Platz des eigenen Teams nach Ø Punkten (gleiche Punkte = gleicher Platz) */
const teamPlace = (teams) => 1 + teams.filter((t) => t.avg > (teams.find((x) => x.i === state.team)?.avg ?? 0)).length;
/** Eigene Punktzahl groß: zählt hoch, danach landet sie Ziffer für Ziffer mit der Bewegung des Designs (style.css → „Eigene Punktzahl“) */
function finScore(points) {
  const num = h('b.fin-num'), box = h('div.fin-pts', num), quick = prefersReducedMotion();
  rollNumber(num, 0, points, { delay: 600, ms: 1100 });
  setTimeout(() => {
    num.replaceChildren(...[...fmtNum(points)].map((c, i) => h('i', { style: { '--i': i } }, c)));
    box.classList.add('landed');
    if (points > 0 && box.isConnected && !quick) { confetti({ count: 120 }); vibrate([30, 50, 30]); }
  }, quick ? 0 : 1800);
  return h('div.fin-score', { role: 'img', 'aria-label': `${fmtNum(points)} ${points === 1 ? 'Punkt' : 'Punkte'}` }, box, h('span.fin-unit', points === 1 ? 'Punkt' : 'Punkte'));
}
/** Knopf zum eigenen Fehlerheft (nur, wenn der Host es eingeschaltet hat und etwas darin steht) */
function errOwn() {
  const list = state.errs?.list || [], n = list.reduce((k, g) => k + g.items.length, 0);
  if (!n) return null;
  const open = () => {
    const bg = h('div.sheet-bg'), close = () => bg.remove();
    bg.addEventListener('mousedown', (e) => { if (e.target === bg) close(); });
    bg.append(h('div.sheet.lg-sheet.lg-err-sheet', { role: 'dialog', 'aria-label': 'Fehlerheft' }, h('b', 'Fehlerheft'),
      h('p', 'Schau dir an, was noch nicht geklappt hat. Diese Liste sehen nur du und die ‹Lehrkraft›.'),
      h('div.er-own', errFocus(state.errs, { meta: (x) => (x.none ? 'nicht beantwortet' : '') })),
      h('div.lg-sheet-btns', h('button.btn.primary', { type: 'button', onclick: close }, 'Schließen'))));
    document.body.append(bg);
  };
  return h('button.btn.err-own', { type: 'button', onclick: open }, icon('clipboard-list'), n === 1 ? ' 1 Fehler ansehen' : ` ${n} Fehler ansehen`);
}
// ---- App: das eigene Ergebnis auf dem Gerät behalten. Es geht nur an die App, nie an den Server, und nur auf Knopfdruck.
let ownKept = '';
const OWN_APP = IN_APP && (() => { const v = (/QuizEApp\/(\d+)\.(\d+)\.(\d+)/.exec(navigator.userAgent) || []).slice(1).map(Number); return v.length === 3 && v[0] * 1e6 + v[1] * 1e3 + v[2] >= 1000156; })();
function ownResult({ title, score = state.score, max, rank, players, errs = state.errs, group }) {
  const cut = (t, n = 240) => { const s = String(t ?? ''); return s.length > n ? s.slice(0, n - 1) + '…' : s; };
  let room = 40;
  return { title: cut(title, 120), name: cut(me.name, 60), at: Date.now(), score, max, rank, players, group,
    slips: (errs?.slips || []).slice(0, 8).map((e) => ({ m: cut(e.m), hit: e.hit, sure: !!e.sure })),
    goals: (errs?.goals || []).slice(0, 12).map((g) => ({ t: cut(g.t), ok: g.ok, of: g.of, low: !!g.low })),
    errs: (errs?.list || []).map((g) => ({ title: cut(g.title, 120), name: cut(g.name, 40), items: g.items.slice(0, room).map((x) => (room--, {
      t: cut(x.t), no: x.no, open: !!x.open, none: !!x.none, gap: cut(x.gap), about: (x.about || []).slice(0, 3).map((m) => cut(m)), sol: (x.sol || []).slice(0, 6).map((s) => cut(s, 160)), mine: (x.mine || []).slice(0, 6).map((m) => ({ o: cut(m.o, 160), m: cut(m.m) })).filter((m) => m.o || m.m) })) })).filter((g) => g.items.length) };
}
/** Knopf „Mein Ergebnis behalten“, nur in der App */
function keepOwn(data) {
  if (!OWN_APP || EMBED || PREVIEW || !me?.pid) return null;
  const key = me.code + ':' + me.pid, sig = key + JSON.stringify([data.score, data.rank, data.errs]);
  const btn = h('button.btn.own-keep', { type: 'button', disabled: ownKept === sig, onclick: async () => {
    btn.disabled = true;
    const token = [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, '0')).join('');
    const ok = await new Promise((done) => {
      const end = (v) => { clearTimeout(t); removeEventListener('quize-storage', got); done(v); }, got = (e) => { if (e.detail?.token === token) end(!!e.detail.ok); }, t = setTimeout(() => end(false), 5000);
      addEventListener('quize-storage', got);
      if (!appNotify('own-result', { token, key, item: data })) end(false);
    });
    if (ok) { ownKept = sig; label(true); } else { btn.disabled = false; toast('Speichern hat nicht geklappt. Bitte versuche es noch einmal.', 'error'); }
  } });
  const label = (kept) => btn.replaceChildren(icon(kept ? 'check' : 'download'), kept ? ' Auf dem Gerät gespeichert' : ' Mein Ergebnis behalten');
  label(ownKept === sig);
  return btn;
}
/** Alles bearbeitet – nur die eigene Punktzahl; Plätze und Tabelle zeigt der Host */
function renderFinished() {
  const s = state.self;
  if (s.team?.average) return renderTeamBoard(s.team, false);
  if (state.teamPace) return setScreen('pace-finished:' + state.score, () => shell(
    h('div.s-center.screen-in', h('div.big-emoji', TEAMS[state.team].icon), h('h2', 'Team ' + TEAMS[state.team].name + ' ist im Ziel!'),
      h('p', state.score + ' Punkte · ' + s.steps + ' Aufgaben abgeschlossen'))));
  const quiz = !!s.rank;
  setScreen(`fin:${quiz ? state.score : ''}:${state.qa ? 1 : 0}:${s.back ? 1 : 0}:${state.errs?.list[0]?.items.length || 0}`, () => shell(sceneEl('.fin',
    emblemEl('.big-emoji.good', icon('check')),
    [h('h2', 'Geschafft!'), quiz ? finScore(state.score) : h('p', 'Du hast alles bearbeitet.')],
    null,
    quiz ? null : h('p.fin-note', 'Das Ergebnis kommt, wenn die ‹Lehrkraft› beendet.'),
    errOwn(), quiz ? keepOwn(ownResult({ title: state.title })) : null,
    !forwardJourney() && s.back ? h('button.btn.ghost', { type: 'button', onclick: () => selfNav(-1) }, icon('prev'), ' Nochmal ansehen') : null, codeBtn('.primary'))));
}

/** Warteraum, Rangliste und Schluss als Bühne: Emblem, Titeltafel und gerahmtes Feld im Stil des Designs (style.css → „Bühne“).
 *  Im 3D-Abenteuer bleibt der Aufbau schlicht: Ohne .scene lösen sich die Rahmen auf (display: contents). */
function sceneEl(cls, emblem, plate, panel, ...foot) {
  const world = document.body.classList.contains('in-world');
  return h('div.s-center.screen-in' + (world ? '' : '.scene') + cls,
    world ? null : h('div.sc-dust', { 'aria-hidden': 'true' }, Array.from({ length: 16 }, (_, i) => h('i', { style: { '--x': (i * 37 + 5) % 100 + '%', '--d': -(i * 1.7 % 9).toFixed(1) + 's', '--t': 7 + i * 5 % 6 + 's', '--z': 4 + i * 3 % 6 + 'px', '--dx': (i * 29 % 60) - 30 + 'px' } }))),
    h('div.sc-hero', emblem, h('div.sc-plate', plate)),
    panel ? h('div.sc-panel', panel) : null, ...foot);
}
/** Mitte der Bühne: Ringe und Strahlen drehen sich um das Zeichen (Symbol, Medaille oder eigener Platz) */
const emblemEl = (cls, inner) => h('div.emblem' + cls, h('i.em-rays'), h('i.em-ring'), h('i.em-ring.two'), h('i.em-disc'), inner);

/** Start-Countdown (10 … 1 → Los!), den die Lehrkraft auslöst – im 3D-Lager öffnet sich danach das Tor */
const launchCd = launchCountdown({ onTick: (n) => vibrate(n === 0 ? [40, 40, 90] : n <= 3 ? 25 : 0) });

/** Warteraum: wer ist dabei, Emojis an die Tafel (fliegen auch bei allen anderen durchs Bild) */
function renderLobby() {
  const tm = state.team != null ? TEAMS[state.team] : null;
  const reactOn = !state.reactOff; // der Host kann die Emojis auf der Join-Anzeige ausschalten
  setScreen('lobby:' + (state.qa ? 1 : 0) + ':' + (tm ? state.team : '') + ':' + (reactOn ? 1 : 0) + ':' + (state.world ? 1 : 0), () => shell(sceneEl('.s-lobby',
    [logoThemed(), tm ? null : emblemEl('.big-emoji.gem', icon('sparkle'))], // Team: die Teamkarte zeigt die Farbe schon – kein zweiter großer Kreis
    [h('h2', 'Du bist dabei!'), h('div.lobby-wait', h('div.pulse-dots', h('i'), h('i'), h('i')), h('span', 'Warte auf den Start'))],
    [tm ? h('button.team-tag', { type: 'button', style: { '--c': tm.color }, onclick: () => teamSheet(), title: 'Antippen und hochhalten' },
      h('span.tt-ic', tm.icon), h('span.tt-txt', h('small', 'Du spielst im Team'), h('b', tm.name)), h('small.tt-hint', 'Such die anderen mit derselben Farbe')) : null,
    h('div.lobby-count', { 'aria-live': 'polite' }),
    reactOn ? h('div.react-bar', { role: 'group', 'aria-label': 'Emoji an die Tafel senden' },
      REACTIONS.map((e, i) => h('button.react-btn', { type: 'button', style: { '--i': i }, 'aria-label': `${e} senden`, onclick: (ev) => sendReaction(i, ev.currentTarget) }, e))) : null,
    reactOn ? h('p.react-hint', 'Schick ein Emoji – es fliegt bei allen durchs Bild!') : null],
  )));
  // Anzahl ohne Neuaufbau aktualisieren (sonst springen die Knöpfe beim Tippen)
  const c = document.querySelector('.lobby-count');
  const n = state.players || 0;
  if (c && c.dataset.n !== String(n)) {
    const grew = c.dataset.n && n > Number(c.dataset.n);
    c.dataset.n = String(n);
    c.replaceChildren(h('span', icon('people')), h('b', String(n)), n === 1 ? ' ist dabei' : ' sind dabei');
    if (grew) c.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.18)' }, { transform: 'scale(1)' }], { duration: 380, easing: 'ease-out' });
  }
}
let reactBlockedUntil = 0;
const reactMine = new Array(REACTIONS.length).fill(0); // eigene Emojis fliegen schon lokal – nicht doppelt zeigen
/** Emojis der Klasse steigen über den ganzen Bildschirm auf (gedeckelt) */
function reactionRain(counts) {
  if (!document.querySelector('.s-lobby') || document.hidden || prefersReducedMotion()) { reactMine.fill(0); return; }
  let budget = Math.max(0, 24 - document.querySelectorAll('.react-rain').length);
  counts.forEach((n0, i) => {
    const own = Math.min(n0, reactMine[i] || 0);
    reactMine[i] = 0;
    const n = Math.min(n0 - own, 6);
    for (let j = 0; j < n && budget > 0; j++, budget--) {
      const el = h('span.react-rain', { style: {
        left: (6 + Math.random() * 88).toFixed(1) + 'vw',
        '--dx': (Math.random() * 16 - 8).toFixed(1) + 'vw',
        '--rot': (Math.random() * 50 - 25).toFixed(0) + 'deg',
        '--s': (0.8 + Math.random() * 0.7).toFixed(2),
        animationDelay: (j * 140 + Math.random() * 200).toFixed(0) + 'ms',
        animationDuration: (3000 + Math.random() * 1400).toFixed(0) + 'ms',
      } }, REACTIONS[i] || '');
      el.addEventListener('animationend', () => el.remove());
      document.body.append(el);
    }
  });
}
/** Emoji fliegt auf dem Handy hoch und erscheint animiert an der Tafel */
function sendReaction(i, btn) {
  const r = btn.getBoundingClientRect();
  const fly = h('span.react-fly', { style: { left: r.left + r.width / 2 + 'px', top: r.top + 'px', '--dx': (Math.random() * 60 - 30).toFixed(0) + 'px' } }, REACTIONS[i]);
  document.body.append(fly);
  fly.addEventListener('animationend', () => fly.remove());
  btn.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.25)' }, { transform: 'scale(1)' }], { duration: 260, easing: 'ease-out' });
  vibrate(8);
  if (Date.now() < reactBlockedUntil || state.reactOff) return;
  reactMine[i]++;
  api(`/api/s/${me.code}/react`, { body: { pid: me.pid, token: me.token, e: i } }).catch((e) => { if (e.status === 429) reactBlockedUntil = Date.now() + 3000; });
}

/** Bild zur Frage – antippen zum Vergrößern */
function questionImage(q) {
  // „Bilder nur beim Host“: Hinweis statt Bild – alle schauen nach vorne
  if (!q.image) return q.imgFront && !q.onlyFront ? h('p.img-front', '🖼 Das Bild siehst du vorne') : null;
  const src = mediaUrl(q.image);
  return h('div.q-img-wrap', framedImg(h('img.q-img', { src, alt: 'Bild – antippen zum Vergrößern', decoding: 'async', onclick: () => zoomImage(src) }), src));
}

/** Handy: Bild(er) einer Folie – mit zweitem Bild beide nebeneinander */
function slideImages(q) {
  if (!q.image2) return questionImage(q);
  if (!q.image) return questionImage({ image: q.image2 });
  return h('div.q-img-pair', questionImage(q), questionImage({ image: q.image2 }));
}
/** Folie zum Mitlesen (+ Status der Fragen dazu) */
/** Tablet (quer oder hochkant) und größer: Folie genau wie vorne (dieselbe Bühne wie Presenter/Beamer) */
const WIDE = window.matchMedia('(min-width: 820px) and (orientation: landscape), (min-width: 700px) and (min-height: 900px) and (orientation: portrait)');
/** Handy quer: im eigenen Tempo füllt die Folie den Bildschirm wie auf dem Tablet */
const LAND = window.matchMedia('(orientation: landscape)');
/** Handy quer: keine Zeile über der Folie, die Knöpfe oben rechts stehen neben ihr */
const FLAT = window.matchMedia('(orientation: landscape) and (max-height: 500px)');
for (const m of [WIDE, LAND, FLAT]) m.addEventListener('change', () => { if (state && state.question && state.question.type === 'content') { screenKey = ''; render(); } });
function renderSlide(q, tasks) {
  // „Folien auf den Geräten: Keine“: ruhiger Wartebildschirm, der beim Blättern stehen bleibt; nur Fragen zur Folie erscheinen
  if (q.onlyFront) {
    return setScreen(`slide:front:${tasks.map((t) => t.id + '=' + (t.myAnswer == null ? 0 : Array.isArray(t.myAnswer) ? t.myAnswer.length : 1)).join(',')}:${state.qa ? 1 : 0}`, () => slideScreen(h('article.slide-focus.only-front.screen-in',
      h('div.big-emoji', icon('eye')), h('h1.q-title', 'Schau nach vorne'), h('p', 'Fragen erscheinen hier von selbst.')), tasks));
  }
  // Eigenes Tempo und Team-Pace: auch das Handy zeigt die Folie genau wie vorne, zum Wiedererkennen
  // Lernlandkarte: auf jedem Gerät als Karte. Hochkant und auf dem Handy quer stehen die Schilder als Liste über der Landschaft, sonst wären sie zu klein
  const onMap = agendaMap(q), signs = onMap && (!LAND.matches || FLAT.matches);
  const wide = WIDE.matches || !!state.self || onMap;
  // Bildschirmfüllend mit flacher Leiste; das Tabellen-Spiel (eigene Kopfleiste) und live das 3D-Abenteuer behalten den Rahmen
  const full = (WIDE.matches || LAND.matches) && !state.lg && (!state.world || !!state.self);
  const key = `slide:${q.id}:${wide ? (full ? (FLAT.matches ? 'ff' : 'f') : 'w') + (signs ? 'l' : '') : 'n'}:${state.self ? 's' : ''}:${(state.slideMaterial || []).map((m) => m.id).join(',')}:${tasks.map((t) => (t.myAnswer == null ? 0 : Array.isArray(t.myAnswer) ? t.myAnswer.length : 1)).join(',')}:${state.qa ? 1 : 0}`;
  /** dieselbe Folie wie am Beamer (gleiche Bühne, gleicher Aufbau); Aufzählung im Takt der Lehrkraft.
   *  Was der Host nicht freigibt, bleibt unsichtbar an seinem Platz: titleOnly = nur Überschrift, Abschnitt und Gliederung,
   *  imgFront/frontBg = Bilder bzw. Hintergrundfoto nur vorne (Platzhalter mit denselben Maßen) */
  const tabSlide = (s, titleOnly) => {
    const stepped = slideSteps(s), noPics = !!s.imgFront, noBg = !!s.frontBg;
    if (noPics) {
      const blank = {};
      (s.frontSlots || []).forEach((k, i) => { blank[k] = frontBlank((s.frontDims || [])[i] || undefined); });
      s = { ...s, ...blank, frontSlots: undefined };
    }
    if (noBg) s = { ...s, bg: frontBlank(), bgOverlay: null };
    const stage = h('div.stage');
    applyAccent(stage, state.theme, state.design || null, s.pinLight, s.bgLight, s.bgBlur);
    const bg = s.bg ? slideBg(s) : null;
    if (bg && noBg) bg.classList.add('front-only');
    stage.append(h('div.st-inner', ...[bg, slideView(s, { zoomable: full && !noPics, stepped })].filter(Boolean)));
    syncSecBadge(stage, stage.firstChild, s, state.outline || []); // Gliederung: Abschnitt unten links wie vorne
    return slideScreen(h('div.tab-stage.d-frame.screen-in' + (signs ? '.map-list' : '') + (titleOnly ? '.title-only' : '') + (noPics ? '.no-pics' : ''), stage), tasks, full);
  };
  setScreen(key, () => {
    const agenda = q.layout === 'agenda', sources = q.layout === 'sources';
    if (agenda) q = { ...q, title: q.title || 'Gliederung', text: '' };
    if (sources) q = { ...q, title: q.title || 'Quellen', text: '', image: '', image2: '' };
    const hasTitle = !!plain(q.title).trim(), hasText = !!plain(q.text).trim();
    const titleOnly = !state.self && !state.fullSlides;
    if (wide) return tabSlide(q, titleOnly);
    // Live (auch in der Vorschau), wenn beim Start nicht „Ganze Folie“ gewählt ist: nur Foliennummer und Titel im Kasten des Designs – der Inhalt läuft vorne,
    // die Aufmerksamkeit soll bei der Lehrkraft liegen. Im eigenen Tempo gibt es kein „vorne“ → ganze Folie.
    if (titleOnly) {
      const title = hasTitle && q.layout !== 'quote' ? q.title : '';
      const focus = h('article.slide-focus.screen-in',
        title ? rich('h1.q-title' + cls(lenClass(title, 90, 180)), title) : h('h1.q-title', 'Folie ' + state.no),
      );
      if (title && slideSteps(q)) prepareReveals(focus, q);
      return slideScreen(focus, tasks);
    }
    // Handy: Folie als Karte, Bild und Text untereinander
    const card = q.layout === 'quote' && hasText
      ? h('article.slide-card.quote.screen-in', rich('blockquote', q.text), hasTitle ? rich('div.by', '— ' + q.title) : null)
      : h('article.slide-card.screen-in',
      hasTitle ? rich('h2' + cls(lenClass(q.title, 60, 120)), q.title) : null,
      // Anordnung aus dem Editor: ausdrücklich „Text, dann Bild“ → Text oben; sonst (Standard) Bild oben
      ...(q.imageFirst === false ? [hasText ? rich('div.slide-text', q.text, true) : null, slideImages(q)]
        : [slideImages(q), hasText ? rich('div.slide-text', q.text, true) : null]),
      agenda ? h('div.slide-text', agendaList(q.agenda || [])) : null,
      sources ? h('div.slide-text', sourcesList(q.sources || [])) : null,
      !hasTitle && !q.image && !q.image2 && !hasText ? h('div.big-emoji', icon('eye')) : null);
    slideCardBg(card, q, state.design);
    if (slideSteps(q)) prepareReveals(card, q);
    return slideScreen(card, tasks);
  });
  showReveals(document, state.step || 0);
}
/** Tablet quer: Liste (Fragen oder Material zur Folie) als Blatt über der Folie */
function dockSheet(content) {
  document.querySelector('.sheet-bg.dock-sheet')?.remove();
  const bg = h('div.sheet-bg.dock-sheet', { onclick: (e) => { if (e.target === bg || e.target.closest('.task-item:not(.locked)')) bg.remove(); } },
    h('div.sheet', { role: 'dialog' }, content, h('button.btn.big.block', { type: 'button', onclick: () => bg.remove() }, 'Schließen')));
  document.body.append(bg);
}
/** Rahmen um die Folie: Hinweis „nach vorne schauen“, Fragen zur Folie, Frage an die Lehrkraft.
 *  full = Tablet: 16:9-Folie wie am Beamer. Kopfzeile wie bei den Fragen, Blättern und Fragen zur Folie schweben unten rechts */
function slideScreen(slideEl, tasks, full = false) {
  const pending = tasks.filter((t) => t.myAnswer == null);
  const taskBox = tasks.length ? h('section.task-list',
    h('div.task-head', ...(pending.length ? [icon('notes'), ` ${pending.length} offen`] : [icon('check'), ' Alles beantwortet'])),
    ...tasks.map((t, i) => {
      const done = t.myAnswer != null;
      const more = (t.type === 'wordcloud' || t.type === 'open') && done && entriesLeft(t, t.myAnswer.length) > 0;
      const changeable = done && !state.lockAnswers && !isScored(t) && (t.type === 'choice' || t.type === 'scale' || t.type === 'ranking');
      return h('button.task-item' + (done ? '.done' : '') + (done && !more && !changeable ? '.locked' : ''), {
        type: 'button',
        onclick: () => { if (done && !more && !changeable) return; editing = done ? t.id : null; viewSlide = null; screenKey = ''; render(); },
      }, h('span.task-ic', done ? icon('check') : String(i + 1)), rich('span.task-t', t.title || qInfo(t).label),
      h('span.task-go', done ? (more ? icon('plus') : changeable ? icon('edit') : '') : icon('next')));
    })) : null;
  // Live: Hinweis „nach vorne schauen“; Fragen an die Lehrkraft (falls erlaubt) als großer Knopf statt oben in der Leiste
  const follow = state.self ? null : h('div.follow-hint', { role: 'status' }, h('span.fh-ic', { 'aria-hidden': 'true' }, icon('eye')), h('span', 'Folge der Präsentation vorne'));
  const ask = (!full || FLAT.matches) && (state.qa || state.qaMuted) /* gesperrt: nur versteckt, damit eine Freigabe sofort wirkt */ ? h('button.btn.big.block.qa-ask', { type: 'button', onclick: qaSheet }, qaIcon(), ' Frage stellen') : null;
  qaInline = !!ask;
  // Eigenes Tempo: Material der Folie (Links, Dateien) direkt darunter – live teilt es die Lehrkraft von Hand
  const mats = state.self ? state.slideMaterial || [] : [];
  const matBox = mats.length ? h('section.slide-mats', h('div.task-head', icon('file'), mats.length === 1 ? ' Material zur Folie' : ` ${mats.length} Materialien zur Folie`),
    h('div.ho-items', mats.map((x) => {
      const dl = x.kind === 'file' && !['pdf', 'png', 'jpg', 'jpeg', 'gif', 'webp', 'txt', 'mp3', 'm4a', 'mp4'].includes(x.ext); // Office & Co.: herunterladen
      return h('a.ho-item', { href: x.url, target: '_blank', rel: 'noopener noreferrer', ...(dl ? { download: x.name } : {}) },
        h('span.ho-ic', handoutIcon(x)), h('span.ho-t', h('b', x.title), h('small', handoutSub(x))), h('span.ho-go', dl ? 'Laden' : 'Öffnen'));
    }))) : null;
  if (full) {
    const dock = h('div.tab-dock', slideEl.matches('.title-only, .no-pics') ? follow : null, hasSelfBar() ? selfBar() : null,
      state.self?.back && !hasSelfBar() ? dockBtn('Zurück', 'prev', () => selfNav(-1)) : null,
      matBox ? dockBtn('Material zur Folie', 'file', () => dockSheet(matBox)) : null,
      taskBox ? dockBtn(pending.length ? `${pending.length} offen` : 'Alles beantwortet', pending.length ? 'notes' : 'check', () => dockSheet(taskBox), pending.length ? '.primary' : '') : null,
      ask, lastSources(state.question) ? codeBtn('.dock-code') : null, state.self ? dockBtn('Weiter', 'arrowRight', () => selfNav(1), '.primary.self-next') : null);
    if (showNo(state)) { const no = noBox('.slide-no.no-box'); no.show(state); dock.append(no); }
    return [topBar(), h('main.s-main.tab-full', slideEl), dock];
  }
  const focus = slideEl.classList.contains('slide-focus');
  // Kleine 16:9-Folie: antippen vergrößert sie, hochkant um 90° gedreht; nochmal antippen verkleinert sie wieder (zoomImage)
  const zoom = slideEl.matches('.tab-stage') ? () => zoomImage(null, slideEl.firstChild.cloneNode(true)) : null;
  if (zoom) {
    slideEl.classList.add('can-zoom');
    Object.assign(slideEl, { tabIndex: 0, role: 'group', ariaLabel: 'Folie vergrößern' });
    slideEl.addEventListener('click', zoom);
    slideEl.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target === slideEl && !document.querySelector('.slide-zoom')) { e.preventDefault(); zoom(); } });
  }
  return shell(h('div.slide-wrap' + (tasks.length ? '' : '.solo') + (focus ? '.focus' : ''), focus ? null : follow, slideEl, focus && !slideEl.matches('.only-front') ? follow : null, taskBox, matBox, ask, state.self ? h('div.submit-bar', nextBtn(), lastSources(state.question) ? codeBtn('.big') : null) : null));
}
/** In der Vorschau und im eigenen Tempo ist die Folie immer vollständig. */
function slideSteps(q) {
  return !PREVIEW && !state.self && revealSteps(q) > 0;
}

/**
 * Eigenes Tempo und Team-Pace: Das Video läuft auf diesem Gerät bis zur nächsten Frage (question.from – question.to, 0 = bis Schluss).
 * Eigene Ebene über dem Bildschirm: Während der Fragen ist sie nur versteckt und der Player bleibt geladen (keine neue Werbung).
 */
const selfVideo = (() => {
  const allowed = new Set();
  let el = null, box, head, hint, bar, player = null, off = null, part = '', to = 0, over = false, tickT = 0, footKey = '', sayT = 0, say = null, fading = false, leaving = null;
  const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  const unsay = () => { clearTimeout(sayT); sayT = 0; if (say) say.remove(); say = null; };
  /** Ebene weich ausblenden, dahinter steht schon die Frage bzw. Folie */
  function fadeAway(layer, then) {
    if (still()) { then(); return null; }
    const a = layer.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'scale(1.03)' }], { duration: 320, easing: 'ease-in', fill: 'forwards' });
    let done = false;
    const end = () => { if (!done && a.playState !== 'idle') { done = true; then(); a.cancel(); } };
    a.finished.then(end, () => {}); setTimeout(end, 450);
    return a;
  }
  function close(now = true) {
    clearInterval(tickT); clearTimeout(sayT); sayT = 0;
    if (off) off();
    const old = el, p = player;
    if (leaving) { leaving.cancel(); leaving = null; }
    el = player = off = say = null; part = footKey = '';
    app.inert = false;
    if (!old) return;
    const gone = () => { p.destroy(); old.remove(); };
    if (now || old.hidden) return gone();
    p.pause(); old.style.pointerEvents = 'none';
    fadeAway(old, gone);
  }
  function hide() {
    if (!el || el.hidden || leaving) return;
    clearInterval(tickT); clearTimeout(sayT); sayT = 0;
    player.pause();
    const e = el;
    part = footKey = ''; app.inert = false; e.style.pointerEvents = 'none';
    leaving = fadeAway(e, () => { e.hidden = true; leaving = null; unsay(); });
  }
  const go = () => { clearTimeout(sayT); sayT = 0; over = true; selfNav(1, { video: true }); };
  /** „Gleich kommt eine Frage“ groß über dem Video, danach die Frage selbst (die Lesezeit läuft erst dann) */
  function announce() {
    const slide = state.question.next === 'slide';
    say = h('div.sv-say', { role: 'status' }, h('div.stop-badge-big', h('i'), h('i'), h('span', icon(slide ? 'slide' : 'qa'))), h('h2', slide ? 'Gleich kommt eine Folie' : 'Gleich kommt eine Frage'));
    el.append(say); el.classList.add('saying');
    vibrate(12);
    sayT = setTimeout(go, slide ? 1100 : 1700);
  }
  /** Stück zu Ende: weiter zur Frage. Im Team wartet das Gerät auf die anderen. */
  function check() {
    if (over || !part || !player) return;
    const left = to ? to - player.now() : 9;
    if (!fading && player.state === 1 && left < 0.7 && left > 0) { fading = true; player.fade(0, left * 1000); el.classList.add('stopping'); }
    if (!(to && player.state === 1 && player.now() >= to) && !player.ended) return;
    over = true;
    player.pause();
    if (document.fullscreenElement && !Full.on()) document.exitFullscreen().catch(() => {}); // nur das Video verkleinern, nicht die Sitzung
    if (state?.question?.next) announce(); else go();
  }
  function foot(st) {
    const q = st.question, wait = st.teamPace && st.pace?.ready, asks = !!player.el.querySelector('.yt-consent'); // Zustimmung oder Fehler: eigener Knopf zum Überspringen
    const text = wait ? `Warte auf dein Team (${st.pace.answered} von ${st.pace.team})` : asks ? '' : player.waiting ? 'Werbung oder Laden …' : q.next === 'question' ? 'Gleich kommt eine Frage' : q.next ? 'Gleich kommt eine Folie' : 'Schau dir das Video an';
    const key = [part, text, !!wait, asks, st.self.back].join('|');
    if (wait && say) { unsay(); el.classList.remove('saying'); }
    if (key === footKey) return;
    footKey = key;
    hint.textContent = text;
    bar.replaceChildren(...[st.self.back && !st.teamPace ? h('button.btn', { type: 'button', onclick: () => selfNav(-1) }, icon('prev'), ' Zurück') : null,
      wait || asks ? null : h('button.btn', { type: 'button', onclick: go }, 'Video überspringen ', icon('next'))].filter(Boolean));
  }
  /** true = Video ist dran und liegt über dem Bildschirm */
  function sync(st) {
    const q = st.question;
    if (!st.self || st.self.done || st.phase === 'ended' || st.phase === 'lobby' || st.leaderboard || q?.type !== 'video') {
      if (el && (!q || q.at == null || st.phase === 'ended')) close(st.phase === 'ended'); else hide(); // Stopp im Video: Player behalten
      return false;
    }
    if (player && player.source !== q.video) close();
    const next = `${q.id}:${q.from}:${q.to}`;
    const from = q.from; // nach einem Stopp schon etwas früher (Einstellung am Video)
    if (el && part !== next) { if (leaving) { leaving.cancel(); leaving = null; } unsay(); fading = false; el.classList.remove('stopping', 'saying'); el.style.pointerEvents = ''; }
    const enters = !el || el.hidden;
    if (!el) {
      head = h('div.sv-head'); box = h('div.sv-box'); hint = h('p.sv-hint', { role: 'status' }); bar = h('div.sv-bar');
      el = h('section.self-video', { 'aria-label': 'Video' }, head, box, hint, bar);
      player = videoPlayer(q.video, { start: from, autoplay: true, allowed, skip: go });
      box.append(player.el);
      off = player.on(check);
      document.body.append(el);
    } else if (part !== next) { player.fade(0, 0); player.seek(from); player.play(); player.fade(100, 700); }
    if (part !== next) {
      part = next; to = q.to; over = false;
      head.replaceChildren(plain(q.title).trim() ? rich('h2', q.title) : h('h2', 'Video'), h('span', `${st.self.step} / ${st.self.steps}`));
      el.hidden = false; app.inert = true;
      if (enters && !still()) el.animate([{ opacity: 0, transform: 'scale(.97)' }, { opacity: 1, transform: 'none' }], { duration: 420, easing: 'cubic-bezier(.16, 1, .3, 1)' });
      clearInterval(tickT);
      tickT = setInterval(() => { check(); if (state?.question?.type === 'video') foot(state); }, 200);
    }
    foot(st);
    return true;
  }
  return { sync, close };
})();

/** Live läuft das Video auf dem Beamer – das Handy lädt es nicht */
function renderVideo(q) {
  setScreen(`video:${q.id}:${state.qa ? 1 : 0}`, () => shell(h('div.s-center.screen-in',
    h('div.big-emoji.video-pulse', icon('film')),
    plain(q.title).trim() ? rich('h2', q.title) : h('h2', 'Video läuft'),
    h('p', 'Schau nach vorne – gleich kommen Fragen.'),
    h('div.pulse-dots', h('i'), h('i'), h('i')),
  )));
}

/** Lesezeit: Die Frage steht schon wie später da, Antworten und Knöpfe sind verdeckt und gesperrt, an ihrer Stelle zählt der Timer herunter */
let reading = null;
function renderReading(q) {
  renderQuestion(q, null);
  const box = app.querySelector('.s-main > .screen-in');
  if (!box || (reading && reading.box === box)) return;
  endReading();
  const gap = box.querySelector(':scope > .gap-q'); // der Lückentext gehört zur Frage und bleibt zu lesen
  const parts = [...box.children].filter((x) => !x.matches('.q-head'));
  const hidden = parts.filter((x) => x !== gap);
  const main = hidden.filter((x) => !x.matches('.submit-bar')); // „Absenden“ läuft über die ganze Breite, auch unter dem Bild
  let last = '';
  // Fläche der Antworten, soweit sie auf dem Bildschirm zu sehen ist. Kein Platz (lange Frage): kleiner Timer unten rechts
  const frame = () => {
    const c = box.getBoundingClientRect(), rects = (a) => a.map((x) => x.getBoundingClientRect()).filter((r) => r.height);
    let rs = rects(main); if (!rs.length) rs = rects(hidden);
    if (!rs.length) return;
    const top = gap ? gap.getBoundingClientRect().bottom : Math.min(...rs.map((r) => r.top)), bottom = Math.min(Math.max(...rs.map((r) => r.bottom)), viewH() - 8);
    const left = Math.min(...rs.map((r) => r.left)), right = Math.max(...rs.map((r) => r.right));
    const tiny = bottom - top < 92;
    const key = tiny ? 'tiny' : [top - c.top, left - c.left, right - left, bottom - top].map(Math.round).join();
    if (key === last) return;
    last = key;
    timer.el.classList.toggle('tiny', tiny);
    const [t, l, w, hh] = tiny ? [] : key.split(',');
    Object.assign(timer.el.style, tiny ? { top: '', left: '', width: '', height: '' } : { top: t + 'px', left: l + 'px', width: w + 'px', height: hh + 'px' });
  };
  const timer = readTimer(q, () => (state && state.startsAt) || 0, { frame, each: () => vibrate(12), done: render });
  reading = { box, timer, parts, hidden };
  box.classList.add('rd-on');
  parts.forEach((x) => { x.inert = true; });
  box.append(timer.el);
  timer.start();
}
function endReading() {
  if (!reading) return;
  const { box, timer, parts, hidden } = reading;
  reading = null;
  timer.stop(); timer.el.remove();
  parts.forEach((x) => { x.inert = false; });
  box.classList.remove('rd-on');
  if (box.isConnected) answersIn(hidden);
}

/** Ansage am Video-Stopp (wie vorne). Minispiele haben keine Antwortfläche: dort steht die Anleitung, während der Countdown läuft */
let cdTimer = 0;
function renderCountdown(q, startsAt) {
  const num = h('div.cd-num'), game = q.mini && MiniDemo.info(q.mini);
  const readMs = readMsOf(q);
  const ask = q.at != null && !state.self && startsAt - serverTime() > readMs + 60;
  if (!ask && !q.mini) { clearTimeout(cdTimer); return renderReading(q); }
  if (!setScreen(`cd:${q.id}:${startsAt}:${ask ? 'a' : ''}`, () => shell(ask
    ? h('div.s-center.screen-in.cd-phone', h('div.stop-badge-big', h('i'), h('i'), h('span', icon('qa'))), h('h2', 'Gleich kommt eine Frage'))
    : h('div.s-center.screen-in.cd-phone.mg-before.mg-count',
      h('h2', game.name),
      MiniDemo.movie(q.mini),
      h('div.mg-say', h('p', game.rule), state.team != null ? h('small', game.team) : null),
      h('div.cd-ring', { role: 'timer' }, num))))) return;
  if (ask) { clearTimeout(cdTimer); cdTimer = setTimeout(render, Math.max(50, startsAt - serverTime() - readMs)); return; }
  clearTimeout(cdTimer);
  let shown = 0;
  (function tick() {
    const left = startsAt - serverTime();
    const n = Math.ceil(left / 1000);
    if (n > 0 && n !== shown) { shown = n; num.replaceChildren(h('span', String(n))); vibrate(12); }
    if (left > 0) cdTimer = setTimeout(tick, Math.min(250, left));
    else render(); // los geht's – die Frage erscheint
  })();
}

function renderClosed(q) {
  const answered = state.myAnswer != null;
  setScreen('closed:' + q.id + ':' + answered, () => shell(h('div.s-center.screen-in',
    h('div.big-emoji', icon(answered ? 'eye' : 'lock')),
    h('h2', answered ? 'Ergebnis vorne' : 'Abstimmung geschlossen'),
    answered ? h('p', 'Danke für deine Antwort!') : null,
  )));
}

function renderSent(q, my) {
  const entries = Array.isArray(my) ? my : [];
  const multiEntry = q.type === 'wordcloud' || q.type === 'open';
  const remaining = multiEntry ? entriesLeft(q, entries.length) : 0;
  const again = q.type === 'wordcloud' && q.repeat;
  const changeable = !isPartial(q) && (state.classScoring && state.coop && ['quiz','estimate'].includes(q.type) || !state.lockAnswers && (q.type === 'choice' || q.type === 'scale' || q.type === 'ranking' || (((state.teamPace && !state.paceAvg) || state.coop) && ['quiz', 'estimate'].includes(q.type))));
  setScreen(`sent:${q.id}:${entries.length}:${state.qa ? 1 : 0}:${state.self ? state.self.step : ''}`, () => shell(h('div.s-center.screen-in',
    h('div.check-circle', icon('check')),
    h('h2', q.mini === 'sprint' ? 'Im Ziel!' : q.mini ? q.options[my[0]] : isScored(q) ? 'Eingeloggt!' : 'Danke!'),
    q.mini === 'sprint' ? raceSummary(state.race || lastRace.get(q.id)) : null,
    state.lockAnswers && !isScored(q) && !multiEntry ? h('p.muted', icon('lock'), ' Deine Antwort ist gespeichert und lässt sich nicht mehr ändern.') : null,
    q.type === 'estimate' && typeof my === 'number' ? h('div.est-sent', icon('target'), ' ', fmtNum(my, q.decimals || 0), q.unit ? ' ' + q.unit : '') : null,
    isPartial(q) && Array.isArray(my) ? partsView(q, my) : null,
    multiEntry && entries.length ? h('div.chips', entries.map((e) => rich(typeof e === 'string' ? 'span.chip' : 'span.chip.long', typeof e === 'string' ? e : e.text))) : null,
    remaining > 0 ? h('button.btn.big' + (state.self ? '' : '.primary'), { onclick: () => { editing = q.id; screenKey = ''; render(); } }, ...(again ? [icon('repeat'), ' Weitere Begriffe senden'] : [icon('plus'), ` Noch ${remaining === 1 ? 'eine' : remaining}`])) : null,
    (state.teamPace || state.coop) && !state.world && q.mini !== 'sprint' ? h('div.pace-votes', { 'aria-live': 'polite' }) : null, // 2D-Team-Pace bzw. als Klasse: so stimmt das Team gerade ab
    changeable && q.mini !== 'sprint' ? h('button.btn.ghost', { onclick: () => { editing = q.id; screenKey = ''; render(); } }, icon('edit'), ' Ändern') : null,
    state.self ? nextBtn(state.self.step >= state.self.steps ? 'Fertig' : 'Weiter') : null,
  )));
}

function qHead(q, meta) {
  // Art, Quiz und Punkte stehen hier bewusst nicht: Sie lenken nur von der Frage ab
  const no = state.world && !state.self ? h('span.kind-badge', `${state.no} / ${state.count}`) : null;
  // Folie nur vorne: statt zur Folie führt der Knopf zur Liste der Aufgaben (bei nur einer unnötig)
  const back = meta && (!meta.slide.onlyFront || meta.of > 1 || editing === q.id);
  const head = h('div.q-head',
    no || back ? h('div.kind-row', no,
      back ? h('button.pill-mini', { type: 'button', onclick: () => { viewSlide = meta.slide.id; editing = null; screenKey = ''; render(); } }, ...(meta.slide.onlyFront ? [icon('notes'), ' Aufgaben'] : [icon('slide'), ' Folie'])) : null) : null,
    q.onlyFront ? h('p.img-front.q-front', icon('eye'), ' Die Frage siehst du vorne') : rich('h1.q-title' + cls(lenClass(q.title, 90, 180)), q.title || defaultTitle(q) || '…'),
    questionImage(q),
  );
  return head;
}

async function sendAnswer(value, btn) {
  if (PREVIEW) return previewAnswer(value);
  if (btn) btn.disabled = true;
  try {
    const r = await api(`/api/s/${me.code}/answer`, { body: { pid: me.pid, token: me.token, value, qid: active ? active.id : undefined } });
    vibrate([15, 40, 15]);
    editing = null;
    // nur übernehmen, wenn nicht schon ein neuerer Live-Zustand da ist
    if (r.state && (!state || !(state.seq > r.state.seq))) state = r.state;
    screenKey = '';
    render();
    return true;
  } catch (e) {
    toast(e.message, 'error');
    vibrate(120);
    if (btn) btn.disabled = false;
    if (e.status === 403) connStatus('offline');
    return false;
  }
}

function renderQuestion(q, my, meta = null) {
  const key = `q:${q.id}:${Array.isArray(my) ? my.length : my != null ? 'a' : '-'}:${state.qa ? 1 : 0}:${docked(q) ? 'd' : ''}`;
  if (key === screenKey) return;
  screenKey = key;
  document.querySelectorAll('.sheet-bg.dock-sheet, .slide-zoom').forEach((el) => el.click()); // Liste und Vergrößerung der vorigen Folie
  active = q;
  cancelAnimationFrame(rafTimer);
  const builders = { choice: buildChoice, quiz: buildChoice, scale: buildScale, wordcloud: buildText, open: buildText, ranking: buildRanking, estimate: buildEstimate, gap: buildGap, match: () => sortBoard(q, sendAnswer), group: () => sortBoard(q, sendAnswer) };
  app.replaceChildren(...shell(h('div.screen-in' + (docked(q) ? '.dock' : ''), { style: { display: 'flex', flexDirection: 'column', flex: '1' } }, qHead(q, meta), builders[q.type](q, my))));
  $('.s-main').style.display = 'flex';
  if (my == null) holdAnswers($('.s-main > .screen-in'));
  navAnim();
}

function buildChoice(q, my) {
  if (q.mini) return buildMiniGame(q);
  const multi = !!q.multi;
  const instant = q.type === 'quiz' && !multi;
  const lens = q.options.map((o) => plain(o).length);
  const long = lens.some((n) => n > 40);
  let sel = new Set(Array.isArray(my) ? my : []);
  const imgs = q.optionImages || [];
  const hasImg = imgs.some(Boolean);
  const wrap = h('div.opts' + ((q.options.length > 2 && lens.every((n) => n < 28)) || hasImg ? '.two' : '') + (q.type === 'quiz' && !long ? '.quiz' : '') + (q.tf ? '.tf' : '') + (long ? '.long' : '') + (hasImg ? '.with-img' : ''));
  const submit = h('button.btn.primary.big.block', { disabled: !sel.size, onclick: () => sendAnswer([...sel].sort((a, b) => a - b), submit) }, multi && !sel.size ? 'Mehrere Antworten möglich' : 'Absenden');
  q.options.forEach((o, i) => {
    const b = h('button.opt', { type: 'button', style: { '--c': optColor(q, i), '--i': i }, 'aria-pressed': sel.has(i) ? 'true' : 'false' },
      h('span.letter', h('span.ltr', optMark(q, i))), optImg(imgs[i]), o || !imgs[i] ? rich('span.otext', o || '—') : null);
    if (sel.has(i)) b.classList.add('selected');
    b.addEventListener('click', () => {
      vibrate(10);
      if (instant) {
        sel = new Set([i]);
        [...wrap.children].forEach((c, j) => c.classList.toggle('selected', j === i));
        pressAnim(b);
        wrap.classList.add('locked');
        sendAnswer([i]).then((ok) => { if (!ok) wrap.classList.remove('locked'); });
        return;
      }
      if (multi) { if (sel.has(i)) sel.delete(i); else sel.add(i); } else sel = new Set([i]);
      playerAudio?.sfx(sel.has(i)?'select':'undo');
      pressAnim(b);
      [...wrap.children].forEach((c, j) => { c.classList.toggle('selected', sel.has(j)); c.setAttribute('aria-pressed', sel.has(j)); });
      submit.disabled = !sel.size;
      submit.textContent = multi && !sel.size ? 'Mehrere Antworten möglich' : 'Absenden';
    });
    wrap.append(b);
  });
  return [wrap, instant ? (docked(q) ? h('div.submit-bar.dock-gap') : null) : h('div.submit-bar', submit)]; // freier Platz statt „Absenden“: Die Felder stehen bei jeder Frage auf gleicher Höhe
}

/** kleines Bild in einer Antwort (bewusst klein gehalten, lädt nur das Vorschaubild) */
function optImg(id) {
  return id ? h('span.opt-img', h('img', { src: mediaUrl(id), alt: '', loading: 'lazy', decoding: 'async', draggable: false })) : null;
}
const FACES = ['😖', '😕', '😐', '🙂', '😍'];
function buildScale(q, my) {
  if (q.statements) {
    // mehrere Aussagen: je Aussage ein Schieberegler, alle zusammen absenden (später änderbar)
    const sl = scaleSliders(q, Array.isArray(my) ? my : null);
    const submit = h('button.btn.primary.big.block', { onclick: () => sendAnswer(sl.values(), submit) }, Array.isArray(my) ? 'Speichern' : 'Absenden');
    return [h('div', { style: { flex: '1' } }, sl.el), h('div.submit-bar', submit)];
  }
  let val = typeof my === 'number' ? my : null;
  const n = q.max - q.min + 1;
  const cols = n > 6 ? Math.ceil(n / 2) : n;
  const face = h('div.scale-emoji', val == null ? '🤔' : FACES[Math.round(((val - q.min) / (n - 1)) * 4)]);
  const submit = h('button.btn.primary.big.block', { disabled: val == null, onclick: () => sendAnswer(val, submit) }, 'Absenden');
  const grid = h('div.scale-btns', { style: { '--n': cols }, role: 'radiogroup' });
  for (let v = q.min; v <= q.max; v++) {
    const b = h('button', { type: 'button', role: 'radio', 'aria-checked': v === val ? 'true' : 'false', style: { '--i': v - q.min } }, String(v));
    if (v === val) b.classList.add('on');
    b.addEventListener('click', () => {
      if (val!==v) playerAudio?.sfx('scale',(v-q.min)/Math.max(1,n-1));
      val = v; vibrate(8);
      [...grid.children].forEach((c) => { c.classList.toggle('on', c === b); c.setAttribute('aria-checked', c === b); });
      face.textContent = FACES[Math.round(((v - q.min) / (n - 1)) * 4)];
      pressAnim(b);
      face.animate([{ transform: 'scale(.6)' }, { transform: 'scale(1.15)' }, { transform: 'scale(1)' }], { duration: 350, easing: 'ease-out' });
      submit.disabled = false;
    });
    grid.append(b);
  }
  return [
    h('div.s-center', { style: { flex: '1', gap: '14px' } }, face,
      h('div', { style: { width: '100%' } }, grid,
        (q.labels[0] || q.labels[1]) ? h('div.scale-labels', rich('span', q.labels[0] ? `${q.min} = ${q.labels[0]}` : ''), rich('span', q.labels[1] ? `${q.max} = ${q.labels[1]}` : '')) : null)),
    h('div.submit-bar', submit),
  ];
}

/** Textstück eines Lückentexts mit Formatierung und Zeilenumbrüchen */
const gapSeg = (t) => String(t || '').split('\n').flatMap((line, i) => [i ? h('br') : null, ...inlineNodes(line)]).filter(Boolean);
/** Lückentext zum Ansehen (Gesendet / Auflösung): je Lücke ein Wort, optional mit richtig/falsch */
function gapSentence(q, fill, sol = null) {
  const segs = q.segs || [''];
  const out = h('div.gap-text.gap-static');
  segs.forEach((s, g) => {
    out.append(...gapSeg(s));
    if (g >= segs.length - 1) return;
    const w = fill ? fill[g] : null;
    if (!sol) { out.append(h('span.gap-slot.filled', h('span.gap-word.placed', w || '…'))); return; }
    const ok = w != null && w === sol[g];
    out.append(h('span.gap-slot.filled.' + (ok ? 'ok' : 'bad'), { style: { '--i': g } },
      w ? h('span.gap-word.placed', w) : null, ok ? null : h('span.gap-fix', sol[g])));
  });
  return out;
}
/**
 * Lückentext: Wörter aus der Wortleiste per Finger/Maus in die Lücken ziehen. Ein Wort, das auf eine belegte Lücke
 * fällt, tauscht den Platz; daneben fallen lassen bringt es zurück in die Leiste. Antippen geht auch: ein Wort aus
 * der Leiste springt in die erste freie Lücke, ein eingesetztes Wort zurück. Alle Wege sind animiert (FLIP).
 */
function buildGap(q) {
  const words = q.words || [];
  const n = Math.max(0, (q.segs || ['']).length - 1);
  const place = Array.from({ length: n }, () => null); // Lücke → Index in words
  const text = h('div.gap-text');
  const slots = [];
  // Unsichtbar liegen alle Wörter in jeder Lücke: So sind alle so groß wie das breiteste Wort, und beim Einsetzen bricht der Text nie neu um
  (q.segs || ['']).forEach((s, g) => {
    text.append(...gapSeg(s));
    if (g < n) { const sl = h('span.gap-slot', { 'data-g': g, 'aria-label': `Lücke ${g + 1}` }, words.map((w) => h('span.gap-word.gap-ghost', { 'aria-hidden': 'true' }, w))); slots.push(sl); text.append(sl); }
  });
  const cells = words.map(() => h('span.gap-cell'));
  const chips = words.map((w, i) => h('button.gap-word', { type: 'button', 'data-w': i, style: { '--i': i } }, w));
  chips.forEach((c, i) => { cells[i].append(c); enable(c, i); });
  const bank = h('div.gap-bank', { role: 'group', 'aria-label': 'Wörter' }, cells);
  const submit = h('button.btn.primary.big.block', { disabled: true, onclick: () => sendAnswer(place.map((i) => words[i]), submit) }, 'Absenden');
  // Anleitung nur für Vorleseprogramme: Der Platz gehört Aufgabe und Antworten
  const wrap = h('div.gap-q', { role: 'group', 'aria-label': 'Ziehe die Wörter in die passenden Lücken.' }, text, n ? null : h('p.gap-hint.muted', 'Dieser Lückentext hat noch keine Lücken.'));
  const bar = h('div.submit-bar.gap-bar', bank, submit);
  const slotOf = (i) => place.indexOf(i);
  // Die Plätze in der Wortleiste behalten ihre Größe, wenn ein Wort herausgezogen ist (nichts rutscht nach)
  requestAnimationFrame(() => {
    // in Schriftgrößen der Wörter, damit es nach dem Einpassen auf dem Tablet (--f) noch stimmt
    const ws = chips.map((c) => c.offsetWidth / parseFloat(getComputedStyle(c).fontSize));
    cells.forEach((c, i) => { if (ws[i]) { const fs = parseFloat(getComputedStyle(chips[i]).fontSize); c.style.width = (ws[i] * fs / parseFloat(getComputedStyle(c).fontSize)).toFixed(2) + 'em'; c.style.height = (chips[i].offsetHeight / parseFloat(getComputedStyle(c).fontSize)).toFixed(2) + 'em'; } });
    fitEl = null; fitScreen();
  });

  /** Element an neuen Platz hängen und von seiner bisherigen Bildschirmposition dorthin gleiten lassen */
  function flip(el, parent, { pop = false } = {}) {
    const r0 = el.getBoundingClientRect();
    el.style.transform = '';
    el.classList.remove('dragging');
    parent.append(el);
    const r1 = el.getBoundingClientRect();
    const dx = r0.left + r0.width / 2 - (r1.left + r1.width / 2), dy = r0.top + r0.height / 2 - (r1.top + r1.height / 2);
    const sc = r1.width ? r0.width / r1.width : 1;
    if (Math.abs(dx) < 1 && Math.abs(dy) < 1 && Math.abs(sc - 1) < 0.01) return;
    el.animate([{ transform: `translate(${dx}px, ${dy}px) scale(${sc})` }, ...(pop ? [{ transform: 'translate(0, 0) scale(1.08)', offset: 0.75 }] : []), { transform: 'none' }],
      { duration: pop ? 380 : 320, easing: 'cubic-bezier(.22,1,.36,1)' });
  }
  function sync() {
    slots.forEach((sl, g) => sl.classList.toggle('filled', place[g] != null));
    cells.forEach((c, i) => c.classList.toggle('vacant', slotOf(i) >= 0));
    const full = n > 0 && place.every((x) => x != null);
    submit.disabled = !full;
  }
  /** Wort i in Lücke g setzen (g = -1: zurück in die Leiste); ein Wort dort tauscht mit dem bisherigen Platz */
  function put(i, g) {
    const from = slotOf(i);
    if (g === from) { flip(chips[i], g < 0 ? cells[i] : slots[g]); return; }
    if (from >= 0) place[from] = null;
    if (g >= 0) {
      const other = place[g];
      place[g] = i;
      if (other != null) {
        if (from >= 0) { place[from] = other; flip(chips[other], slots[from]); } else flip(chips[other], cells[other]);
      }
      flip(chips[i], slots[g], { pop: true });
      slots[g].animate([{ boxShadow: '0 0 0 0 color-mix(in srgb, var(--brand) 45%, transparent)' }, { boxShadow: '0 0 0 12px transparent' }], { duration: 450, easing: 'ease-out' });
      vibrate(12);
    } else { flip(chips[i], cells[i]); vibrate(6); }
    sync();
  }
  function enable(chip, i) {
    chip.addEventListener('click', (e) => {
      if (chip.dataset.dragged) { delete chip.dataset.dragged; return; }
      e.preventDefault();
      // Antippen: aus der Leiste in die erste freie Lücke, aus einer Lücke zurück in die Leiste
      if (slotOf(i) >= 0) put(i, -1);
      else { const g = place.indexOf(null); if (g >= 0) put(i, g); }
    });
    chip.addEventListener('pointerdown', (e) => {
      if (e.button > 0) return;
      const sx = e.clientX, sy = e.clientY, sy0 = window.scrollY, by0 = bar.getBoundingClientRect().top;
      // Wörter in der (angehefteten) Leiste bewegen sich mit ihr, Wörter im Text mit der Seite → Weg ausgleichen
      const pinned = !!chip.closest('.gap-bar');
      let dragging = false, over = -1, lx = sx, ly = sy, raf = 0;
      const place2 = () => {
        const dx = lx - sx, dy = ly - sy + (pinned ? by0 - bar.getBoundingClientRect().top : window.scrollY - sy0);
        chip.style.transform = `translate(${dx}px, ${dy}px) scale(1.08) rotate(${Math.max(-4, Math.min(4, dx / 40))}deg)`;
        const g = hit(lx, ly);
        if (g !== over) { if (over >= 0) slots[over].classList.remove('over'); over = g; if (g >= 0) { slots[g].classList.add('over'); vibrate(4); } }
      };
      // am oberen Rand bzw. über der Wortleiste automatisch scrollen (lange Texte, Bild darüber, kleine Handys)
      const autoScroll = () => {
        const top = 70, bottom = Math.min(innerHeight, bar.getBoundingClientRect().top + 10) - 50;
        const v = ly < top ? -Math.ceil((top - ly) / 5) : ly > bottom && !pinnedOver() ? Math.ceil((ly - bottom) / 5) : 0;
        if (v) { const y = window.scrollY; window.scrollBy(0, v); if (window.scrollY !== y) place2(); }
        raf = requestAnimationFrame(autoScroll);
      };
      // über der Wortleiste selbst (zurücklegen) nicht scrollen
      const pinnedOver = () => ly > bar.getBoundingClientRect().top + 10;
      const hit = (x, y) => {
        let best = -1, bd = Infinity;
        slots.forEach((sl, g) => {
          const r = sl.getBoundingClientRect();
          const dx = Math.max(r.left - x, 0, x - r.right), dy = Math.max(r.top - y, 0, y - r.bottom);
          const d = Math.hypot(dx, dy);
          if (d < bd) { bd = d; best = g; }
        });
        return bd <= 28 ? best : -1;
      };
      const onMove = (ev) => {
        const dx = ev.clientX - sx, dy = ev.clientY - sy;
        if (!dragging) {
          if (Math.hypot(dx, dy) < 6) return; // Antippen ist kein Ziehen
          dragging = true;
          chip.classList.add('dragging');
          try { chip.setPointerCapture(e.pointerId); } catch { /* egal */ }
          wrap.classList.toggle('lift', !pinned); // Wort aus dem Text liegt beim Ziehen über der Wortleiste
          vibrate(8);
          raf = requestAnimationFrame(autoScroll);
        }
        ev.preventDefault();
        lx = ev.clientX; ly = ev.clientY;
        place2();
      };
      let ended = false;
      const onUp = (ev) => {
        if (ended || strayCapture(ev, chip)) return;
        ended = true;
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        window.removeEventListener('pointercancel', onUp);
        chip.removeEventListener('lostpointercapture', onUp);
        cancelAnimationFrame(raf);
        if (!dragging) return;
        wrap.classList.remove('lift');
        chip.dataset.dragged = '1'; // der folgende click gehört zum Ziehen
        setTimeout(() => { delete chip.dataset.dragged; }, 0);
        if (over >= 0) slots[over].classList.remove('over');
        put(i, over);
      };
      window.addEventListener('pointermove', onMove, { passive: false });
      window.addEventListener('pointerup', onUp);
      window.addEventListener('pointercancel', onUp);
      chip.addEventListener('lostpointercapture', onUp);
    });
  }
  sync();
  // Wortleiste unten angeheftet, „Absenden“ steht darunter am Ende der Seite: Wörter immer erreichbar, auch wenn Bild und Text länger als der Bildschirm sind
  return [wrap, bar];
}

/** Schätzfrage: Zahl eintippen oder mit dem Regler wählen (beides synchron) */
function buildEstimate(q, my) {
  const dec = q.decimals || 0;
  const step = 1 / 10 ** dec;
  const span = q.max - q.min;
  let val = typeof my === 'number' ? my : null;
  const input = h('input.input.est-input', { type: 'text', inputmode: dec ? 'decimal' : 'numeric', autocomplete: 'off', placeholder: 'Deine Schätzung', 'aria-label': 'Deine Schätzung', enterkeyhint: 'send' });
  const slider = h('input.est-range', { type: 'range', min: q.min, max: q.max, step: span / step > 100000 ? span / 1000 : step, value: q.min + span / 2, 'aria-label': 'Schätzung mit dem Regler' });
  // Schiene und Füllung liegen unter dem Regler: So bekommen sie das Material des Fortschrittsbalkens
  const slide = h('div.est-slide', h('div.est-track', { 'aria-hidden': 'true' }, h('i')), slider);
  const paint = () => slide.style.setProperty('--pn', String((Number(slider.value) - q.min) / (span || 1)));
  const submit = h('button.btn.primary.big.block', { disabled: true, onclick: () => { if (val != null) sendAnswer(val, submit); } }, icon('target'), ' Schätzung abgeben');
  const hint = h('div.est-hint');
  const parse = (t) => parseNum(t, dec);
  const set = (n, from) => {
    if (n == null) { val = null; submit.disabled = true; hint.textContent = ''; return; }
    const f = 10 ** dec;
    const c = Math.round(Math.max(q.min, Math.min(q.max, n)) * f) / f;
    val = c;
    submit.disabled = false;
    if (from !== 'slider') slider.value = c;
    paint();
    if (from !== 'input') input.value = fmtNum(c, dec);
    hint.textContent = c !== n ? `Erlaubt: ${fmtNum(q.min, dec)} bis ${fmtNum(q.max, dec)}` : '';
  };
  input.addEventListener('input', () => set(input.value.trim() ? parse(input.value) : null, 'input'));
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter' && val != null) sendAnswer(val, submit); });
  slider.addEventListener('input', () => { set(Number(slider.value), 'slider'); vibrate(4); });
  paint();
  if (val != null) set(val);
  return [
    h('div.s-center.est', { style: { flex: '1', gap: '14px' } },
      h('div.est-row', input, q.unit ? h('span.input.est-unit', q.unit) : null),
      hint,
      h('div', { style: { width: '100%' } }, slide,
        h('div.est-ends', h('span.input', fmtNum(q.min, dec)), h('span.input', fmtNum(q.max, dec))))),
    h('div.submit-bar', submit),
  ];
}

function buildText(q, my) {
  const entries = Array.isArray(my) ? my : [];
  const chips = entries.length ? h('div.chips', { style: { justifyContent: 'flex-start' } }, entries.map((e) => rich('span.chip', typeof e === 'string' ? e : e.text))) : null;
  if (q.type === 'wordcloud') return buildCloud(q, entries, chips);
  const max = 500;
  const input = h('textarea.input', { maxlength: max, placeholder: 'Deine Antwort …', rows: 4, autocapitalize: 'sentences', enterkeyhint: 'send', 'aria-label': 'Antwort' });
  const counter = h('div.counter', '');
  const nth = q.maxEntries > 1 ? ` (${entries.length + 1}/${q.maxEntries})` : '';
  const submit = h('button.btn.primary.big.block', { type: 'submit', disabled: true }, 'Absenden' + nth);
  input.addEventListener('input', () => {
    counter.textContent = input.value.length > max * 0.7 ? `${input.value.length} / ${max}` : '';
    submit.disabled = !input.value.trim();
  });
  const form = h('form.text-entry', {
    onsubmit: async (e) => {
      e.preventDefault();
      const v = input.value.trim();
      if (!v) return;
      if (await sendAnswer(v, submit)) input.value = '';
    },
  }, input, counter, chips, h('div.submit-bar', submit));
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) form.requestSubmit(); });
  setTimeout(() => input.focus({ preventScroll: true }), 300);
  return form;
}

/** Wortwolke: so viele Felder wie Begriffe erlaubt sind – leere Felder dürfen frei bleiben, alles geht mit einem Absenden */
function buildCloud(q, entries, chips) {
  const n = Math.max(1, entriesLeft(q, entries.length));
  const inputs = Array.from({ length: n }, (_, i) => h('input.input.wc-input', {
    maxlength: 40, placeholder: n > 1 ? `Begriff ${i + 1}` : 'Begriff', autocomplete: 'off', autocapitalize: 'sentences',
    enterkeyhint: i < n - 1 ? 'next' : 'send', 'aria-label': n > 1 ? `Begriff ${i + 1}` : 'Begriff',
  }));
  const words = () => inputs.map((x) => x.value.trim()).filter(Boolean);
  const submit = h('button.btn.primary.big.block', { type: 'submit', disabled: true }, 'Absenden');
  const sync = () => { const k = words().length; submit.disabled = !k; submit.textContent = k > 1 ? `${k} Begriffe absenden` : 'Absenden'; };
  inputs.forEach((x, i) => {
    x.addEventListener('input', sync);
    // Enter springt ins nächste Feld; im letzten (oder wenn nichts mehr folgen soll) wird abgesendet
    x.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' || i === n - 1 || !x.value.trim()) return;
      e.preventDefault();
      inputs[i + 1].focus();
    });
  });
  const form = h('form.text-entry.wc-entry', {
    onsubmit: async (e) => {
      e.preventDefault();
      const list = words();
      if (!list.length) return;
      if (await sendAnswer(list, submit)) inputs.forEach((x) => { x.value = ''; });
    },
  }, h('div.wc-inputs', inputs), chips, h('div.submit-bar', submit));
  setTimeout(() => inputs[0].focus({ preventScroll: true }), 300);
  return form;
}

function buildRanking(q, my) {
  let order = Array.isArray(my) && my.length === q.options.length ? [...my] : q.options.map((_, i) => i);
  const list = h('ol.rank-list' + (q.options.some((o) => plain(o).length > 40) ? '.long' : ''), { 'aria-label': 'Reihenfolge – Platz 1 oben' });
  const submit = h('button.btn.primary.big.block', { onclick: () => sendAnswer(order, submit) }, 'Absenden');

  function move(from, to) {
    if (to < 0 || to >= order.length) return;
    const [x] = order.splice(from, 1);
    order.splice(to, 0, x);
    if (from!==to) playerAudio?.sfx('scale',to/Math.max(1,order.length-1));
    vibrate(8);
    draw(x);
  }
  function draw(focusOpt) {
    // FLIP-Animation: alte Positionen merken
    const before = new Map([...list.children].map((li) => [li.dataset.o, li.getBoundingClientRect().top]));
    list.replaceChildren(...order.map((opt, pos) => {
      const up = h('button', { type: 'button', 'aria-label': 'Nach oben', disabled: pos === 0, onclick: () => move(pos, pos - 1) }, icon('up'));
      const down = h('button', { type: 'button', 'aria-label': 'Nach unten', disabled: pos === order.length - 1, onclick: () => move(pos, pos + 1) }, icon('down'));
      const li = h('li.rank-item', { 'data-o': opt, style: { '--c': OPTION_COLORS[opt] } }, h('span.grip', { 'aria-hidden': 'true' }, '⠿'), h('span.pos', h('span.ltr', String(pos + 1))), optImg((q.optionImages || [])[opt]), rich('span.txt', q.options[opt] || (q.optionImages && q.optionImages[opt] ? '' : '—')), h('span.moves', up, down));
      enableDrag(li);
      return li;
    }));
    [...list.children].forEach((li) => {
      const old = before.get(li.dataset.o);
      if (old == null) return;
      const dy = old - li.getBoundingClientRect().top;
      if (dy) li.animate([{ transform: `translateY(${dy}px)` }, { transform: 'none' }], { duration: 260, easing: 'cubic-bezier(.16,1,.3,1)' });
    });
    if (focusOpt != null) { const el = list.querySelector(`[data-o="${focusOpt}"]`); if (el) el.animate([{ background: 'color-mix(in srgb, var(--c) 18%, var(--surface))' }, { background: 'var(--surface)' }], { duration: 500 }); }
  }
  // Ziehen per Finger/Maus – die ganze Zeile ist anfassbar (außer den ▲▼-Knöpfen)
  function enableDrag(li) {
    li.addEventListener('pointerdown', (e) => {
      if (e.button > 0 || e.target.closest('button')) return;
      const startY = e.clientY;
      const startScroll = window.scrollY;
      const from = order.indexOf(Number(li.dataset.o));
      // Zeilen sind je nach Text verschieden hoch: Platz über die echten Maße bestimmen
      const rows = [...list.children], tops = rows.map((el) => el.offsetTop), tall = rows.map((el) => el.offsetHeight);
      const hgt = tall[from] + (parseFloat(getComputedStyle(list).rowGap) || 0);
      let dragging = false, lastY = startY, scrollRaf = 0;
      const update = () => {
        const offset = lastY - startY + (window.scrollY - startScroll);
        li.style.transform = `translateY(${offset}px) scale(1.03)`;
        // weiter, sobald die Kante der gezogenen Zeile die Mitte der nächsten überschreitet
        let target = from;
        while (target < rows.length - 1 && tops[from] + offset + tall[from] > tops[target + 1] + tall[target + 1] / 2) target++;
        if (target === from) while (target > 0 && tops[from] + offset < tops[target - 1] + tall[target - 1] / 2) target--;
        [...list.children].forEach((other, idx) => {
          if (other === li) return;
          let shift = 0;
          if (from < target && idx > from && idx <= target) shift = -hgt;
          if (from > target && idx < from && idx >= target) shift = hgt;
          other.style.transform = shift ? `translateY(${shift}px)` : '';
        });
        li.dataset.target = target;
      };
      // Am Bildschirmrand automatisch scrollen (lange Listen auf kleinen Handys)
      const autoScroll = () => {
        const edge = 70;
        const v = lastY < edge ? -Math.ceil((edge - lastY) / 6) : lastY > innerHeight - edge ? Math.ceil((lastY - innerHeight + edge) / 6) : 0;
        if (v) { window.scrollBy(0, v); update(); }
        scrollRaf = requestAnimationFrame(autoScroll);
      };
      const onMove = (ev) => {
        lastY = ev.clientY;
        if (!dragging) {
          if (Math.abs(lastY - startY) < 6) return; // kurzes Antippen ist kein Ziehen
          dragging = true;
          li.classList.add('dragging');
          try { li.setPointerCapture(e.pointerId); } catch { /* egal */ }
          vibrate(8);
          scrollRaf = requestAnimationFrame(autoScroll);
        }
        ev.preventDefault();
        update();
      };
      let ended = false;
      const onUp = (ev) => {
        if (ended || strayCapture(ev, li)) return;
        ended = true;
        cancelAnimationFrame(scrollRaf);
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        window.removeEventListener('pointercancel', onUp);
        li.removeEventListener('lostpointercapture', onUp);
        if (!dragging) return;
        li.classList.remove('dragging');
        [...list.children].forEach((o) => { o.style.transform = ''; });
        const target = li.dataset.target != null ? Number(li.dataset.target) : from;
        delete li.dataset.target;
        if (target !== from) move(from, target);
      };
      window.addEventListener('pointermove', onMove, { passive: false });
      window.addEventListener('pointerup', onUp);
      window.addEventListener('pointercancel', onUp);
      li.addEventListener('lostpointercapture', onUp);
    });
  }
  draw();
  return [list, h('div.submit-bar', submit)];
}

function revealGain(r) {
  return h('div.fb-badges', h('span.points', icon('star'), '+' + r.points.toLocaleString('de-DE') + (r.points === 1 ? ' Punkt' : ' Punkte')));
}


function revealSolution(q, correct) {
  return h('div.fb-solution',
    h('small', q.tf ? 'Die richtige Antwort ist:' : correct.length === 1 ? 'Richtige Antwort' : 'Richtige Antworten'),
    correct.map(i => h('div.fb-answer',
      q.tf ? null : h('b', h('span.ltr', LETTERS[i])),
      optImg(q.optionImages?.[i]),
      q.options[i] ? h('span', inlineNodes(q.options[i])) : null)));
}

function renderReveal(q) {
  const r = state.reveal;
  if (q.mini === 'sprint') return setScreen('sprint:' + q.id, () => shell(h('div.s-center.screen-in',
    h('h2', r.times ? 'Deine Gesamtzeit' : 'Zeit abgelaufen'), raceSummary(r),
    r.raceRank ? h('b', 'Platz ' + r.raceRank + ' beim Ampelstart') : null,
    h('div.score-pill', icon('star'), ' +' + r.points + ' Punkte'),
    state.self && !state.teamPace ? nextBtn(state.self.step >= state.self.steps ? 'Fertig' : 'Weiter') : null)));
  const answered = state.myAnswer != null;
  const kind = !answered ? 'none' : r.wasCorrect ? 'good' : 'bad';
  const key = `reveal:${q.id}`;
  if (!setScreen(key, () => h('div.reveal.' + kind,
    h('h2', { role: 'status' }, (state.teamPace && !state.paceAvg && kind !== 'none' ? 'Team: ' : '') + (kind === 'good' ? (q.mini ? 'Gelöst!' : 'Richtig!') : kind === 'bad' ? (q.mini ? 'Nicht gelöst' : q.tf ? 'Daneben' /* „Falsch“ ist hier auch eine Antwort */ : 'Falsch') : 'Zu spät')),
    kind === 'good' ? revealGain(r) : q.mini ? null : revealSolution(q, r.correct),
    r.team?.average ? h('p.muted.pv-why', classGain(r.team)) : !state.teamPace && r.team && q.type === 'quiz' ? h('p.muted.pv-why', icon('class'), r.team.ok ? ` ‹Kurs›: ${r.team.hit} von ${r.team.n} richtig – geschafft, +${r.team.points} für alle` : ` ‹Kurs›: ${r.team.hit} von ${r.team.n} richtig – keine Mehrheit, keine Punkte`) : null,
    state.teamPace && r.team ? h('p.muted.pv-why', r.team.avg ? paceAvgWhy(r.team) : r.team.majority < 0 ? 'Gleichstand im Team – keine gemeinsame Antwort' : r.team.plurality ? 'Ohne klare Mehrheit zählte die Antwort mit den meisten Stimmen.' : 'Euer Team hat mit Mehrheit entschieden.') : null,
    state.self ? holdNext(h('button.btn.big.reveal-next', { type: 'button', onclick: () => selfNav(1) }, state.self.step >= state.self.steps ? 'Fertig' : 'Weiter', ' ', icon('arrowRight'))) : null,
  ))) return;
  if (lastRevealKey !== key) {
    lastRevealKey = key;
    vibrate(kind === 'good' ? [30, 50, 30] : 200);
  }
}
/** Team-Pace „Durchschnitt“: was das Team für diese Aufgabe bekommt */
const paceAvgWhy = (t) => `Team-Ø für diese Aufgabe: +${t.points} ${t.points === 1 ? 'Punkt' : 'Punkte'} · ${t.hit} von ${t.n} richtig`;
/** Schätzfrage aufgelöst: richtige Zahl, eigene Schätzung, Punkte */
function renderEstimateReveal(q) {
  const r = state.reveal;
  const dec = q.decimals || 0;
  const u = q.unit ? ' ' + q.unit : '';
  const answered = r.value != null;
  const kind = !answered ? 'none' : r.wasCorrect ? 'good' : r.points > 0 ? 'near' : 'bad';
  const key = `reveal:${q.id}`;
  if (!setScreen(key, () => h('div.reveal.' + (kind === 'near' ? 'good' : kind),
    h('h2', { role: 'status' }, kind === 'good' ? 'Volltreffer!' : kind === 'near' ? 'Gut geschätzt!' : kind === 'bad' ? 'Daneben' : 'Zu spät'),
    h('div.est-result', h('div', h('small', 'Richtig'), h('b', fmtNum(r.correct, dec) + u)), answered ? h('div', h('small', state.teamPace && !state.paceAvg ? 'Team-Median' : 'Deine Schätzung'), h('b', fmtNum(r.value, dec) + u)) : null),
    r.points ? revealGain(r) : null,
    state.teamPace && r.team && r.team.avg ? h('p.muted.pv-why', paceAvgWhy(r.team)) : null,
    r.team?.average ? h('p.muted.pv-why', classGain(r.team)) : !state.teamPace && r.team && r.team.median !== undefined ? h('p.muted.pv-why', icon('class'), ` ‹Kurs-Median›: ${r.team.median == null ? '–' : fmtNum(r.team.median, dec) + u} · ${r.team.points ? '+' + r.team.points + ' für alle' : 'keine Punkte'}`) : null,
    state.self ? holdNext(h('button.btn.big.reveal-next', { type: 'button', onclick: () => selfNav(1) }, state.self.step >= state.self.steps ? 'Fertig' : 'Weiter', ' ', icon('arrowRight'))) : null,
  ))) return;
  if (lastRevealKey !== key) { lastRevealKey = key; vibrate(kind === 'good' || kind === 'near' ? [30, 50, 30] : 200); }
}
/** Ranking mit Punkten: eigene bzw. (mit Lösung) richtige Reihenfolge, je Platz richtig/falsch mit dem eigenen Platz */
function rankStatic(q, my, sol = null) {
  const list = sol || my || [];
  return h('ol.rank-static', list.map((o, pos) => {
    const was = my ? my.indexOf(o) : -1, ok = was === pos;
    return h('li' + (sol && my ? (ok ? '.ok' : '.bad') : ''), { style: { '--c': OPTION_COLORS[o], '--i': pos } }, h('b.pos', h('span.ltr', String(pos + 1))), optImg((q.optionImages || [])[o]), rich('span.txt', q.options[o] || ''),
      sol && my && !ok ? h('small', `Bei dir: ${was + 1}`) : null);
  }));
}
/** Mehrfachauswahl: eigene Kreuze; mit Lösung alle richtigen und dazu die falsch angekreuzten */
function multiStatic(q, my, sol = null) {
  const mine = my || [];
  return h('ul.rank-static.multi', q.options.map((t, i) => {
    const has = mine.includes(i), right = sol && sol.includes(i);
    if (!has && !right) return null;
    return h('li' + (sol && my ? (has && right ? '.ok' : '.bad') : ''), { style: { '--c': optColor(q, i), '--i': i } }, h('b.pos', sol ? icon(right ? 'check' : 'close') : h('span.ltr', LETTERS[i])), optImg((q.optionImages || [])[i]), rich('span.txt', t || ''),
      sol && has !== right && my ? h('small', right ? 'nicht angekreuzt' : 'falsch angekreuzt') : null);
  }));
}
/** Antwort auf eine Aufgabe mit mehreren Teilen zum Ansehen, mit Lösung je Teil richtig/falsch */
const partsView = (q, my, sol) => (q.type === 'gap' ? gapSentence(q, my || [], sol) : q.type === 'ranking' ? rankStatic(q, my, sol) : q.type === 'quiz' ? multiStatic(q, my, sol) : sortStatic(q, my, sol));
/** Aufgabe mit mehreren Teilen aufgelöst: eigene Antwort mit richtig/falsch je Teil, Treffer, Punkte */
function renderPartsReveal(q) {
  const r = state.reveal;
  const my = Array.isArray(state.myAnswer) ? state.myAnswer : null;
  const n = r.of || (r.correct || []).length;
  // falsche Kreuze heben richtige auf
  const extra = q.type === 'quiz' && my ? my.length - r.hits : 0;
  const kind = !my ? 'none' : r.wasCorrect ? 'good' : r.hits > extra ? 'near' : 'bad';
  const key = `reveal:${q.id}`;
  const wait = 200 + Math.min(n, 8) * 110; // erst lösen sich die Teile nacheinander auf, dann kommen die Punkte
  if (!setScreen(key, () => h('div.reveal.gap-reveal.' + (kind === 'near' ? 'good' : kind), { 'data-wait': wait, style: { '--wait': wait + 'ms' } },
    h('h2', { role: 'status' }, kind === 'good' ? 'Alles richtig!' : kind === 'near' ? `${r.hits} von ${n} richtig` : kind === 'bad' ? 'Leider falsch' : 'Zu spät'),
    partsView(q, my, r.correct || []),
    kind === 'bad' && extra && r.hits ? h('p.muted.pv-why', 'Jedes falsche Kreuz hebt ein richtiges auf.') : null,
    r.team?.average ? h('p.muted.pv-why', classGain(r.team)) : null,
    r.points ? revealGain(r) : null,
    state.self ? holdNext(h('button.btn.big.reveal-next', { type: 'button', onclick: () => selfNav(1) }, state.self.step >= state.self.steps ? 'Fertig' : 'Weiter', ' ', icon('arrowRight'))) : null,
  ))) return;
  if (lastRevealKey !== key) { lastRevealKey = key; vibrate(kind === 'good' || kind === 'near' ? [30, 50, 30] : 200); }
}
/** Eigener Platz groß; hat er sich geändert, kippt er zusammen mit den Zeilen der Liste um */
function myRankEl(row, rank) {
  const el = h('div.my-rank', rank + '.'), was = row?.prevRank;
  if (!was || was === rank || prefersReducedMotion()) return el;
  el.textContent = was + '.';
  setTimeout(() => {
    el.textContent = rank + '.';
    el.animate([{ scale: '.6', opacity: .2 }, { scale: '1.18', opacity: 1, offset: .6 }, { scale: '1' }], { duration: 520, easing: 'ease-out' });
  }, TALLY.slide);
  return el;
}
function renderBoard() {
  if (state.sprintFinal) return renderSprintFinal();
  const lb = state.leaderboard;
  if (lb.team) return renderTeamBoard(lb.team, false);
  if (lb.teams) return renderTeamsBoard(lb, false);
  const rows = withRanks(lb.top), mine = h('span'), list = h('div.mini-board');
  const moves = rows.some((p) => p.prev != null && p.prev !== p.score);
  const build = () => {
    const els = rows.map((p, i) => {
      const score = h('strong');
      const el = h('div.row' + (p.id === me.pid ? '.me' : ''), { style: { '--i': i }, 'data-r': moves ? p.prevRank : p.rank }, h('b', h('span', String(moves ? p.prevRank : p.rank))), avatar(p.name, p.avatar), h('span', p.name), score);
      tallyScore(score, p.prev, p.score);
      return el;
    });
    list.append(...els);
    const own = h('p', `von ${lb.players} · `, icon('star'), ' ', mine);
    tallyScore(mine, lb.prev, state.score);
    if (moves) queueMicrotask(() => tallySlide(rows, els, () => rows.forEach((p, i) => { els[i].querySelector('b > span').textContent = els[i].dataset.r = p.rank; })));
    return own;
  };
  setScreen(`board:${state.index}:${lb.rank}:${state.score}`, () => shell(sceneEl('.s-board.has-list' + (lb.rank === 1 && state.score > 0 ? '.top' : ''),
    emblemEl('', myRankEl(rows.find((p) => p.id === me.pid), lb.rank)),
    [h('p.sc-title', 'Dein Platz'), build()],
    list,
  )));
}

/** Teams gegeneinander: Teamwertung (Ø Punkte) mit dem eigenen Team hervorgehoben, darunter der eigene Platz */
function renderTeamsBoard(lb, final) {
  const mine = state.team;
  const my = lb.teams.find(t => t.i === mine);
  const place = final && state.selfPace ? teamPlace(lb.teams) : lb.teams.findIndex(t => state.teamPace ? t.avg === my.avg && t.completed === my.completed : t.i === mine) + 1;
  const tm = TEAMS[mine] || TEAMS[0];
  const won = final && place === 1 && lb.teams[0].avg > 0;
  const mineEl = h('span', ` ${state.score}`), own = h('p', `Du: Platz ${lb.rank} von ${lb.players} · `, icon('star'), ' ', mineEl);
  if (!final && !state.teamPace) tallyScore(mineEl, lb.prev, state.score);
  return setScreen(`teams:${final ? 1 : 0}:${lb.teams.map((t) => t.i + '=' + t.avg).join(',')}:${lb.rank}:${state.score}`, () => shell(sceneEl((final && state.selfPace ? '' : '.has-list') + (won ? '.winner' : ''),
    emblemEl('.big-emoji' + (won ? '.medal' : ''), won ? icon('trophy') : h('span.em-txt', tm.icon)),
    [h('h2', state.teamPace ? `Team ${tm.name} · Platz ${place}` : final ? (won ? `Team ${tm.name} gewinnt!` : `Team ${TEAMS[lb.teams[0].i].name} gewinnt!`) : `Team ${tm.name}: Platz ${place}`),
    state.teamPace ? null : own],
    final && state.selfPace ? null : teamBoardEl(lb.teams, { mine }), // eigenes Tempo: Tabelle nur beim Host
    final ? errOwn() : null,
    final ? keepOwn(ownResult({ title: state.title, group: state.teamPace ? '' : `Team ${tm.name}`, ...(state.teamPace ? {} : { rank: lb.rank, players: lb.players }) })) : null,
    final ? h('button.btn.primary', { onclick: () => leave('') }, 'Neuer Code') : null)));
}

/** Klassenpunkte, der Zugewinn seit dem letzten Klassenstand wird dazugezählt */
function classTotal(t, final, fmt, round) {
  const el = h('span', fmt(t.score)), box = h('div.my-rank', el);
  if (!final) tallyScore(el, t.prev, t.score, { fmt, round });
  return box;
}
/** gemeinsam als Klasse: gemeinsamer Stand statt Platzierung */
function renderTeamBoard(t, final) {
  if (t.average) return setScreen('class:' + [final,t.score,t.played].join(':'), () => shell(sceneEl(final ? '.winner' : '',
    emblemEl('.big-emoji', icon('class')),
    h('h2', final ? 'Gemeinsam im Ziel!' : state.self ? '‹Vorläufiger Kursstand›' : '‹Kursstand›'),
    [classTotal(t, final, classPoints, (v) => v),
    h('p', 'von ' + classPoints(t.max) + ' ‹Kurspunkten›'),
    h('progress.class-progress', { max: t.max || 1, value: t.score, 'aria-label': '‹Kurspunkte›' })],
    !final && state.self ? h('p.fin-note', '‹Der Punktestand des Kurses› kann sich bis zum Ende der Sitzung noch ändern.') : null,
    !final && state.self?.back && !forwardJourney() ? h('button.btn.ghost', { onclick: () => selfNav(-1) }, icon('prev'), ' Nochmal ansehen') : null,
    !final && state.self && !state.teamPace ? codeBtn('.primary') : null,
    final || state.self ? errOwn() : null,
    final ? keepOwn(ownResult({ title: state.title })) : null,
    final ? h('button.btn.primary', { onclick: () => leave('') }, 'Neuer Code') : null)));
  return setScreen(`team:${final ? 1 : 0}:${t.score}:${t.solved}`, () => shell(sceneEl(final ? '.winner' : '',
    emblemEl('.big-emoji', icon('class')),
    h('h2', final ? '‹Geschafft – als Kurs!›' : '‹Kursstand›'),
    [classTotal(t, final, fmtNum),
    h('p', `‹Kurspunkte› · ${t.solved} von ${t.played} gemeinsam gelöst`)],
    final ? errOwn() : null,
    final ? keepOwn(ownResult({ title: state.title })) : null,
    final ? h('button.btn.primary', { onclick: () => leave('') }, 'Neuer Code') : null)));
}

/** Nichts bleibt auf dem Server: Das Ergebnis steht nur noch auf diesem Bildschirm */
const goneNote = () => (state.ephemeral && !EMBED && !PREVIEW ? h('p.muted.gone-note', 'Auf dem Server ist nichts mehr gespeichert. Du siehst dein Ergebnis, solange diese Seite offen ist.') : null);
function renderEnded() {
  if (state.sprintFinal) {
    renderSprintFinal();
    store.del(SKEY);
    if (wakeLock) wakeLock.release().catch(() => {});
    return;
  }
  const lb = state.leaderboard;
  if (lb && lb.team) {
    if (renderTeamBoard(lb.team, true)) {
      if (lb.team.solved || lb.team.score > 0) { confetti({ count: 160 }); vibrate([40, 60, 40]); }
      store.del(SKEY);
      if (wakeLock) wakeLock.release().catch(() => {});
    }
    return;
  }
  if (lb && lb.teams && (!state.selfPace || state.teamPace)) {
    if (renderTeamsBoard(lb, true)) {
      if (lb.teams[0].i === state.team && lb.teams[0].avg > 0) { confetti({ count: 200 }); vibrate([40, 60, 40, 60, 80]); }
      store.del(SKEY);
      if (wakeLock) wakeLock.release().catch(() => {});
    }
    return;
  }
  // Eigenes Tempo: wie auf „Geschafft!“ nur die eigene Punktzahl
  if (lb && state.selfPace) {
    if (setScreen('ended', () => shell(sceneEl('.s-end.fin', emblemEl('.big-emoji.good', icon('check')), [h('h2', 'Geschafft!'), finScore(state.score)], null, errOwn(), keepOwn(ownResult({ title: state.title })), goneNote(),
      h('button.btn.primary', { onclick: () => leave('') }, 'Neuer Code'))))) {
      store.del(SKEY);
      if (wakeLock) wakeLock.release().catch(() => {});
    }
    return;
  }
  // Gefeiert wird am Ende – nur für die Sieger (Plätze 1–3 im Quiz)
  const winner = lb && lb.rank <= 3 && state.score > 0;
  if (setScreen('ended', () => shell(sceneEl('.s-end' + (winner ? '.winner.m' + lb.rank : ''),
    emblemEl('.big-emoji' + (winner ? '.medal' : ''), winner ? medalIcon(lb.rank) : icon('sparkle')),
    h('h2', winner ? (lb.rank === 1 ? 'Gewonnen!' : `Platz ${lb.rank}!`) : 'Danke fürs Mitmachen!'),
    lb ? [h('div.sc-me', avatar(me.name, state.avatar), h('b', me.name)), h('p', ...(winner ? [icon('star'), ` ${state.score} Punkte · ${lb.players} Teilnehmende`] : [`Platz ${lb.rank} von ${lb.players} · `, icon('star'), ` ${state.score}`]))] : null,
    errOwn(), lb || state.errs?.list?.length ? keepOwn(ownResult({ title: state.title, ...(lb ? { rank: lb.rank, players: lb.players } : {}) })) : null, goneNote(),
    h('button.btn.primary', { onclick: () => leave('') }, 'Neuer Code'),
  )))) {
    if (winner) { confetti({ count: lb.rank === 1 ? 220 : 140 }); vibrate([40, 60, 40, 60, 80]); }
    store.del(SKEY);
    if (wakeLock) wakeLock.release().catch(() => {});
  }
}

// ---------------------------------------------------------------- Vorschau im Editor
/** Antwort in der Vorschau: wie nach dem Absenden aussehen lassen (Danke/Eingeloggt, Aufgabe erledigt), ohne Server */
function previewAnswer(value) {
  const q = active;
  if (!q || !state) return false;
  const multi = q.type === 'wordcloud' || q.type === 'open';
  const put = (old) => (multi ? [...(Array.isArray(old) ? old : []), ...(Array.isArray(value) ? value : [value])] : value);
  if (state.question && state.question.type === 'content') state.tasks = (state.tasks || []).map((t) => (t.id === q.id ? { ...t, myAnswer: put(t.myAnswer) } : t));
  else state.myAnswer = put(state.myAnswer);
  state.seq++;
  editing = null;
  screenKey = '';
  vibrate([15, 40, 15]);
  render();
  return true;
}
function previewMode() {
  me = { code: '000000', pid: 'preview', token: '', name: 'Max' };
  document.documentElement.classList.add('pv-embed');
  let lastQ = null;
  addEventListener('message', (e) => {
    if (e.origin !== location.origin || e.source !== parent || !e.data) return;
    if (e.data.type === 'quize-probe') return probeMode(e.data);
    if (e.data.type !== 'quize-preview') return;
    const st = e.data.state;
    const qid = st && st.question ? st.question.id : null;
    // gleiche Frage/Folie nur geändert (Tippen im Editor): ruhig neu zeichnen, ohne Einblend-Animationen, Scrollposition bleibt
    const same = qid && qid === lastQ;
    document.documentElement.classList.toggle('pv-quiet', !!same);
    const y = same ? scrollY : 0;
    lastQ = qid;
    state = null; editing = null; viewSlide = null; screenKey = '';
    onState({ ...st, seq: 1, now: Date.now() });
    scrollTo(0, y);
    requestAnimationFrame(() => requestAnimationFrame(() => parent.postMessage({ type: 'quize-preview-shown' }, location.origin))); // steht jetzt auf dem Bildschirm
  });
  parent.postMessage({ type: 'quize-preview-ready' }, location.origin);
}

/** Spieler-Test: weiter per Pfeiltaste. Nicht beim Tippen, in offenen Fenstern, in Minispielen und nicht, solange sie im 3D-Spiel die Figur steuert */
function probeNext(at) {
  if (!state?.self || state.self.done || state.arcade || state.teamPace || (state.question?.mini && !state.reveal)) return false;
  if (at?.closest?.('input, textarea, select, [contenteditable], [role="slider"]') || document.querySelector('.modal-bg, .sheet-bg, .img-zoom, dialog[open]')) return false;
  if (document.body.classList.contains('in-world') && ![...document.querySelectorAll('.self-next, .reveal-next')].some((b) => b.checkVisibility())) return false;
  selfNav(1);
  return true;
}
/** Spieler-Test der Lehrkraft (player-test.js): ab dem Beitreten wie für echte Teilnehmende. Die Seite darüber beantwortet alle Aufrufe.
 *  Gespeichert wird nur im Arbeitsspeicher, damit eine eigene Teilnahme in diesem Browser gemerkt bleibt. Ausnahme: Name und Avatar (JOIN_PROFILE). */
async function probeMode({ code, info, me: known, state: running }) {
  if (!PREVIEW) return;
  PREVIEW = false;
  probeCode = code;
  document.documentElement.classList.remove('pv-embed');
  // Unten rechts immer erreichbar: Test beenden. Pfeil nach rechts blättert weiter (auch wenn der Rahmen den Fokus nicht hat)
  document.body.classList.add('probe-page');
  const end = h('button.btn.probe-end', { type: 'button', title: 'Test beenden', 'aria-label': 'Test beenden', onclick: () => parent.postMessage({ type: 'quize-probe-exit' }, location.origin) }, icon('close'), h('span', 'Test beenden'));
  document.body.append(end);
  // links neben dem Folienzähler: auf Folien steht er in der Leiste, bei Fragen allein
  let planned = 0;
  const place = () => {
    planned = 0;
    const el = [...document.querySelectorAll('.tab-dock, .no-stats')].find((x) => x.offsetWidth);
    end.style.right = el ? document.documentElement.clientWidth - el.offsetLeft + 8 + 'px' : '';
  };
  const plan = () => { planned ||= requestAnimationFrame(place); };
  new MutationObserver(plan).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['hidden', 'class'] });
  addEventListener('resize', plan);
  document.fonts?.ready.then(plan);
  addEventListener('keydown', (e) => { if (e.key === 'ArrowRight' && !e.repeat && !e.defaultPrevented && !e.ctrlKey && !e.metaKey && !e.altKey && !e.shiftKey && probeNext(e.target)) e.preventDefault(); });
  addEventListener('message', (e) => { if (e.origin === location.origin && e.source === parent && e.data?.type === 'quize-probe-next') probeNext(document.activeElement); });
  const mem = new Map(), { get, set, del } = store;
  store.get = (k, d) => (mem.has(k) ? mem.get(k) ?? d : k === SKEY ? d : get.call(store, k, d));
  store.set = (k, v) => { if (k === JOIN_PROFILE) set.call(store, k, v); else mem.set(k, v); };
  store.del = (k) => { if (k === JOIN_PROFILE) del.call(store, k); else mem.set(k, undefined); };
  if (info) {
    const calls = new Map();
    let n = 0;
    api = (path, opts = {}) => new Promise((good, bad) => { calls.set(++n, { good, bad }); parent.postMessage({ type: 'quize-probe-call', id: n, path, body: opts.body }, location.origin); });
    connect = async () => { onState((await api(`/api/s/${code}/state`)).state); };
    addEventListener('message', (e) => {
      if (e.origin !== location.origin || e.source !== parent || !e.data) return;
      if (e.data.type === 'quize-probe-state') return onState(e.data.state);
      if (e.data.type !== 'quize-probe-reply') return;
      const c = calls.get(e.data.id);
      calls.delete(e.data.id);
      if (e.data.error) c?.bad(Object.assign(new Error(e.data.error), { status: e.data.status })); else c?.good(e.data.data);
    });
  }
  if (known) { me = known; if (running) onState(running); else connect(); return; } // Seite neu geladen: dieselbe Person spielt weiter
  try { showName(code, info || await api('/api/s/' + code)); } catch (e) { showJoin(code, e.message); }
}

// ---------------------------------------------------------------- Start
/** Beim Laden keine Verbindung: warten und neu versuchen, statt die Teilnahme zu vergessen. true = neuer Code gewünscht */
function waitForNet(saved) {
  return new Promise((done) => {
    let timer = 0;
    const go = (stop) => { clearTimeout(timer); removeEventListener('online', again); if (stop) { showJoin(); } done(stop); };
    const again = () => go(false);
    setScreen('nonet', () => [joinHead(null, h('a.logo', { href: '/' }, logoMark(), logoName())), h('main.s-main', h('div.s-center', h('div.card.join-card.wb-card',
      h('h1', 'Keine Verbindung'), h('p.wb-kicker', 'Du bist weiter dabei. Sobald der Server erreichbar ist, geht es hier weiter.'), h('span.spinner'),
      h('button.btn.primary.block', { type: 'button', onclick: again }, 'Nochmal versuchen'), h('button.btn.ghost.block', { type: 'button', onclick: () => go(true) }, 'Neuer Code'))))]);
    Splash.arrive(Promise.resolve(), 0); // der Kringel hier gehört zur Ansicht
    addEventListener('online', again);
    timer = setTimeout(again, 4000);
  });
}
(async function start() {
  if (PREVIEW) return previewMode();
  for (const old of ['ms:dev', 'ms:nick', 'ms:avatar', 'ms:emoji', 'ms:editorName']) store.del(old);
  moderationIds();
  joinProfile();
  const urlCode = codeFromUrl();
  let saved = store.get(SKEY);
  if (saved && ((appPlayer && saved.since !== appPlayer.since) || saved.until <= Date.now() || (saved.origin && saved.origin !== QZ.origin))) {
    store.del(SKEY);
    saved = null;
  }
  if (saved && !saved.until) {
    delete saved.name;
    saved.until = Date.now() + 2 * DAY_MS;
    saved.origin = QZ.origin;
    store.set(SKEY, saved);
  }
  if (saved && saved.pid && (!urlCode || urlCode === saved.code)) {
    // Wiederverbinden (z. B. nach Neuladen oder Standby)
    let info = null, gone = false;
    while (!info) try {
      info = await api(`/api/s/${saved.code}?pid=${encodeURIComponent(saved.pid)}&token=${encodeURIComponent(saved.token)}`);
      if (Lang.session(info)) return;
      if (info.member && !info.ended) { me = { ...saved, name: info.name, ...(info.full ? { full: true } : {}) }; connect(); requestWakeLock(); fullAgain(); return; }
      if (info.ended && saved.key) moderationIds(saved.key);
    } catch (e) {
      if (info || (e.status && e.status < 500 && e.status !== 429)) { gone = e.status === 404; break; } // Der Server hat geantwortet: weiter zum Beitreten
      if (await waitForNet(saved)) return; // Server gerade nicht erreichbar: Zugang behalten, gleich nochmal
    }
    store.del(SKEY);
    if (gone || (info && (!info.member || info.ended))) lgForget(saved);
  }
  if (urlCode) {
    try { if (await lgKnown(urlCode)) return; const info = await api(codePath(urlCode)); if (Front.reload(info.front, '/?c=' + urlCode)) return; return showName(urlCode, info); }
    catch (e) { return showJoin(urlCode, joinError(e, 'Diesen Code gibt es nicht (mehr).')); }
  }
  if (Lang.playing() && Lang.session(null)) return; // die Sitzung mit eigener Sprache ist vorbei
  showJoin();
})();
