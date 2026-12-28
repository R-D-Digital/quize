/* QuizE 3D-Abenteuer – Welt-Engine: Renderer, Räume wechseln, Steuerung, Kamera, Mitspieler.
   Wird von student.js per import() geladen. Kommuniziert nur über Rückrufe (onChoose, onSend, onZoom, …).
   Ablauf je Aufgabe: Start im Gang (Süden), ein paar Schritte in den Raum; alle Tore zu. Bei der Auflösung öffnen
   sich alle Antworttore, direkt dahinter steht eine grüne (richtig) bzw. rote (falsch) Wand; die Figuren jubeln.
   Die nächste Aufgabe (live vom Server, im eigenen Tempo vom Handy nach dem Countdown) beginnt wieder im Gang. */
import { THREE, U, particles } from './gfx.js';
import { buildHero } from './hero.js';
export { destination, journeyMap } from './journey.js';
export { courtyardType } from './blueprints.js';
import { canyonWidth } from './canyon.js';
import { createReporter, createTrack, stickHeading, followTurn, createPacer, follow } from './motion.js';
import { createStick } from './stick.js';
import { buildRoom, A, GW, RUNE_R, PILLAR_R, CL, CORR_END, sideDir, sideTan, studentCamRig, maxGates, BASE_GATES, ENTRY_SIDE } from './room.js';
import { BIOMES, LOBBY, FINAL, STAGE } from './biomes.js';
import { createEvents } from './events.js';
import { createPickups } from './shields.js';
import { createPost } from './post.js';
import { createCeremony } from './ceremony.js';


const SPEED = 7.2; // größere Räume
// jede Aufgabe beginnt im Gang hinter dem Eingangstor im Süden (ENTRY_SIDE, ohne Antwort; Blick nach Norden in den Raum)
const EMOTE_TIME = { 2: 2.2, 3: 6, 4: 2.7, 5: 2.5, 6: 2.2, 7: 2.4, 8: 1.8, 9: 2.0 };
/** Emojis im Menü – jedes mit passender Bewegung der Figur */
export const EMOJIS = ['👋', '👍', '❤️', '😂', '😮', '🔥', '🎉', '😢'];
const EMOJI_MODE = [2, 9, 5, 7, 8, 4, 3, 6];
const wrapAng = (a) => { while (a > Math.PI) a -= Math.PI * 2; while (a < -Math.PI) a += Math.PI * 2; return a; };

/**
 * Welche Spielart hat ein Element? 'gate' (Quiz/Umfrage mit 2–6 Antworten → Tore),
 * 'scale' (Skala → Trittsteine im Halbkreis) oder null (Karte über der Landschaft)
 */
export function gameOf(q) {
  if (!q || q.during || q.mini) return null;
  // Tore: bis 5 Antworten mit Bild, bis 6 ohne (je eine Wand für Eingang, Frage und Bild)
  const nGate = Array.isArray(q.options) ? q.options.length : 0, maxG = maxGates(!!q.image);
  if ((q.type === 'quiz' || q.type === 'choice') && !q.multi && nGate >= 2 && nGate <= maxG) return 'gate';
  if ((q.type === 'choice' || q.type === 'quiz') && q.multi && nGate >= 2 && nGate <= maxG) return 'multi';
  if (q.type === 'wordcloud') return 'well'; // Runen-Brunnen: Wort eintippen, es fliegt als Rune hinein
  if (q.type === 'ranking' && Array.isArray(q.options) && q.options.length >= 2 && q.options.length <= 8) return 'rank';
  // Zuordnen, Gruppieren, Lückentext: Karten aufnehmen und an ihren Platz tragen (carry.js)
  if ((q.type === 'match' || q.type === 'group') && nGate >= 2) return 'carry';
  if (q.type === 'gap' && ((q.words || []).length || (q.text && gapParse(q.text).words.length))) return 'carry';
  if (q.type === 'estimate' && q.max > q.min) return 'estimate';
  // Skala mit mehreren Aussagen: ein Raum, die Aussagen kommen nacheinander an die Wand (immer nur eine Skala im Raum)
  if (q.type === 'scale' && q.max - q.min >= 1 && q.max - q.min <= 10) return 'scale';
  return null;
}
/** Trage-Raum: Felder (Begriffe, Gruppen, Lücken) und Karten – am Beamer aus der ganzen Frage, am Handy aus der gemischten */
function carryOf(q, opt) {
  const card = (t, i, im) => ({ ...opt(t, i, im), letter: '', color: null });
  if (q.type === 'group') return { many: true, fields: q.groups.map((t, i) => ({ ...opt(t, i, []), letter: LETTERS[i] })), cards: q.options.map((t, i) => card(t, i)) };
  const p = q.cards || q.segs ? q : publicTask(q);
  if (q.type === 'match') return { many: false, fields: q.options.map((t, i) => ({ ...opt(t, i), letter: LETTERS[i] })), cards: p.cards.map((t, i) => card(t, i, [])) };
  // Lücke auf dem Schild: die Wörter direkt davor und danach
  const words = (s) => String(s || '').split(/\s+/).filter(Boolean);
  const near = (i) => [...words(p.segs[i]).slice(-2), '___', ...words(p.segs[i + 1]).slice(0, 2)].join(' ');
  return { many: false, gaps: p.segs, fields: p.segs.slice(1).map((_, i) => ({ ...opt(near(i), i, []), letter: String(i + 1) })), cards: p.words.map((t, i) => card(t, i, [])) };
}
/** Raumbeschreibung aus einer Frage (für Schüler und Beamer gleich → gleicher Raum) */
export function describe(q, { index = 0, num = index + 1, of = 0 } = {}) {
  const game = gameOf(q);
  const plainT = (t) => (typeof plain === 'function' ? plain(t) : String(t || ''));
  const kind = q.type === 'content' ? 'Station' : q.tf ? 'Wahr oder falsch?' : q.type === 'quiz' ? 'Quizfrage' : q.type === 'scale' ? 'Skala' : q.type === 'ranking' ? 'Reihenfolge' : q.type === 'estimate' ? 'Schätzfrage' : q.type === 'gap' ? 'Lückentext' : q.type === 'match' ? 'Zuordnen' : q.type === 'group' ? 'Gruppieren' : 'Frage';
  const opt = (t, i, im = q.optionImages) => ({
    letter: optMark(q, i), shape: i, color: q.tf ? (tfNo(q, i) ? '#d32f3a' : '#1f9d4d') : OPTION_HEX[i], // Wahr grün, Falsch rot
    text: plainT(t) || (im && im[i] ? '' : LETTERS[i]),
    raw: t || '', // mit Formeln/Fettdruck – wird nachträglich gesetzt
    image: im && im[i] ? (typeof mediaUrl === 'function' ? mediaUrl(im[i]) : '/media/' + im[i]) : null,
  });
  let title = plainT(q.title);
  if (q.type === 'content' && !title.trim()) title = plainT(q.text).split('\n')[0].slice(0, 140);
  let rawTitle = q.type === 'content' ? '' : q.title || '';
  const carry = game === 'carry' ? carryOf(q, opt) : null;
  if (carry) {
    if (!title.trim()) title = rawTitle = defaultTitle(q);
    // Lückentext: der ganze Text steht mit nummerierten Lücken auf der Fragetafel
    if (carry.gaps) { rawTitle = carry.gaps.map((s, i) => (i ? ` ${'①②③④⑤⑥⑦⑧'[i - 1]} ____ ` : '') + s).join('').replace(/\s+([.,;:!?])/g, '$1').trim(); title = plainT(rawTitle); }
  }
  return {
    key: 'q' + q.id, kind: 'q', index, game,
    title: title || (q.onlyFront ? 'Schau nach vorne' : 'Frage'),
    rawTitle,
    label: kind, sub: `${kind} ${num}${of ? ' von ' + of : ''}`,
    image: q.image ? (typeof mediaUrl === 'function' ? mediaUrl(q.image) : '/media/' + q.image) : null,
    options: game === 'gate' || game === 'multi' ? q.options.map((t, i) => opt(t, i)) : null,
    multi: game === 'multi',
    rank: game === 'rank' ? q.options.map((t, i) => opt(t, i)) : null,
    carry, scored: isScored(q),
    well: game === 'well' ? { max: q.maxEntries || 3 } : null,
    est: game === 'estimate' ? { min: q.min, max: q.max, unit: q.unit || '', decimals: q.decimals || 0 } : null,
    scale: game === 'scale' ? { min: q.min, max: q.max, labels: (q.labels || []).map(plainT) } : null,
  };
}

function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
}

export function createWorld(cb = {}) {
  const host = !!cb.host; // Beamer: Überblick über den Raum, keine eigene Figur
  const mount = cb.mount || null;
  const touch = matchMedia('(pointer: coarse)').matches;
  const qParam = new URLSearchParams(location.search).get('q3d');
  let quality = qParam || (host || (!touch && Math.min(screen.width, screen.height) >= 700) ? 'high' : 'low');
  const hi = quality === 'high';

  // ---------------------------------------------------------------- Renderer
  const wrap = el('div', host ? 'w3d w3d-host' : 'w3d');
  const cvs = el('canvas', 'w3d-canvas');
  wrap.append(cvs);
  const fade = el('div', 'w3d-fade');
  wrap.append(fade);
  if (mount) mount.prepend(wrap); else document.body.prepend(wrap);
  const wantPost = !new URLSearchParams(location.search).has('nopost');
  const renderer = new THREE.WebGLRenderer({ canvas: cvs, antialias: !wantPost, powerPreference: 'high-performance' }); // mit Nachbearbeitung glättet der Puffer
  let dprCap = hi ? 2 : 1.6;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, dprCap));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = hi;
  renderer.shadowMap.type = THREE.PCFShadowMap;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(55, 1, cb.host ? 1 : 0.3, 700);
  // Bildnachbearbeitung (Leuchten, Farbstimmung, Vignette, Quiz-Stimmung); ?nopost schaltet sie zum Vergleich ab
  let post = null;
  try { if (wantPost) post = createPost(renderer, { hi }); } catch (e) { console.warn('Nachbearbeitung aus:', e); post = null; }
  const _db = new THREE.Vector2();
  // Alle Zeichenpässe eines Bildes zählen, einschließlich der Nachbearbeitung.
  renderer.info.autoReset = false;
  function draw(dt) {
    renderer.info.reset();
    if (post) post.render(scene, camera, dt);
    else renderer.render(scene, camera);
  }
  camera.position.set(0, 7, 14);

  function resize() {
    const w = mount ? mount.clientWidth : window.innerWidth, h = mount ? mount.clientHeight : window.innerHeight;
    if (!w || !h) return; // Seite (noch) ohne Größe, z. B. Hintergrund-Tab
    renderer.setSize(w, h, false);
    if (post) { renderer.getDrawingBufferSize(_db); post.setSize(_db.x, _db.y); }
    camera.aspect = w / h;
    camera.fov = host ? 42 : studentCamRig(w / h).fov;
    camera.updateProjectionMatrix();
  }
  resize();
  window.addEventListener('resize', resize);
  let ro = null;
  if (mount && window.ResizeObserver) { ro = new ResizeObserver(resize); ro.observe(mount); }

  // ---------------------------------------------------------------- Zustand
  let room = null, roomKey = '', desc = null, incoming = null, stoneBlock = -1;
  let me = null;           // { pid, name, avatar:{c,t} }
  let hero = null, heroSig = '';
  const P = { x: 0, z: 5, r: Math.PI, vx: 0, vz: 0, speed: 0, mode: 0, modeUntil: 0, ax: 0, az: 0, kx: 0, kz: 0, stunUntil: 0, immuneUntil: 0 };
  let yaw = 0, yawTarget = 0;
  // Kamera immer hinter der Figur (3rd person), folgt der Laufrichtung sanft; nach eigenem Umsehen
  // (Wischen, Maus ziehen, Q/E) kurz nicht. Gelaufen wird je nach Sitzung per Antippen (Ziel mit Kreismarker)
  // oder frei mit dem Joystick (stick.js, am PC auch W A S D und Pfeiltasten).
  let control = 'tap', back = 0, stoppedAt = 0;
  let view = 0; // Blickrichtung, wie sie im Bild wirkt: wie yaw, außer Mauern halten die Kamera fest (Abenteuerlevel)
  let stride=0;
  let manualAt = -1e9, readUntil = 0, wasWalking = false;
  const FOLLOW = 4;
  /** Umsehen (Wischen, Maus ziehen, Q/E): dreht Kamera und Figur gemeinsam */
  function turnBy(da) {
    yawTarget += da;
    manualAt = performance.now() / 1000; readUntil = 0;
  }
  /** Lesehilfe: steht man vor einer Wand mit Inhalt (Tor + Schild, Frage-Tafel, Bild), dreht die Kamera gerade davor */
  function readSide() {
    if (!room) return -1;
    const fx = Math.sin(P.r), fz = Math.cos(P.r);
    let best = -1, bestDot = 0.45;
    const sides = room.plan.court ? room.gates.map(g=>g.side) : [...gateSides()];
    if (room.qboard) sides.push(room.qSide);
    if (room.image) sides.push(room.plan.court ? 6 : 7);
    for (const k of sides) {
      const d = sideDir(k);
      if (d.x * P.x + d.z * P.z < A - 10) continue;        // zu weit weg von dieser Wand
      const dot = fx * d.x + fz * d.z;                       // schaut die Figur dorthin?
      if (dot > bestDot) { bestDot = dot; best = k; }
    }
    return best;
  }
  let target = null;       // Laufziel (Antippen / Tor-Knopf) – wird mitgesendet
  let stuckT = 0;          // so lange kommt die Figur schon nicht vom Fleck
  let progress = 0, progressGate = -1, choiceSent = -1;
  // Zeit abgelaufen: einmal pro Raum wird noch eingeloggt, wo man steht (bzw. der Kreis ganz in der Nähe)
  let lastCallKey = '';
  const LAST_LEAD = 150, LAST_NEAR = 2.5;
  function lastCall(st) {
    if (!st.deadlineEnd || lastCallKey === desc.key || performance.now() < st.deadlineEnd - LAST_LEAD) return false;
    lastCallKey = desc.key;
    return true;
  }
  let transitioning = false;
  let entering = -1; // Seite des Gangs, aus dem man gerade in den Raum läuft (−1 = schon drin)
  let emojiIdx = 0, emojiSeq = 0;
  // Mehrfachauswahl: an/aus-Kreise; Ranking: abgelaufene Reihenfolge (lokal, bis abgegeben)
  let sel = new Set(), order = [], localTouched = false, toggleLock = -1, altarT = 0, sentSig = '';
  // Trage-Raum: where[Karte] = Feld (−1 = Ständer), held = Karte über dem Kopf
  let where = [], held = -1;
  // Schätzfrage: Wert unter der Figur, Stillstehen loggt ein
  let estVal = null, estStill = 0, estSent = false, estLast = null, valTag = null, valTagText = '';
  const floatEmojis = [];
  let visible = true, running = true;
  const others = new Map(); // pid → { hero, sig, tx, tz, tr, m, x, z, r, seen }
  const keys = new Set();
  const reporter = createReporter(); // meldet den eigenen Kurs nur, wenn die anderen ihn nicht mehr vorhersagen können
  // Andere Figuren flüssig: Positionen kommen mit Zeitstempel (Server-ms) und werden mit kleinem Puffer
  // gleichmäßig nachgespielt (Interpolation zwischen zwei Stützpunkten) statt dem letzten Wert hinterherzuspringen.
  let denseUntil = 0;      // bis dahin senden Geräte ohne Kurs mit (die brauchen einen Sendeabstand mehr Puffer)
  // Puffer passt sich an: größte Verspätung der letzten Sekunden + Reserve, 120–450 ms –
  // im ruhigen Schul-WLAN klein (kaum Verzögerung), bei wackligem WLAN größer (dafür kein Stocken)
  let playDelay = 180, lateMax = 100;
  let clockOff = null;     // Server-ms → performance.now(): Minimum über alle Ankünfte (schnellster Weg)
  const camPos = new THREE.Vector3(0, 8, 16), camLook = new THREE.Vector3();
  const floatTexts = [];

  // ---------------------------------------------------------------- Ereignisse (Lehrkraft löst aus)
  const evEl = el('div', 'w3d-ev');
  evEl.hidden = true;
  const evHead = el('div', 'w3d-ev-head'), evHint = el('div', 'w3d-ev-hint'), evBar = el('i', 'w3d-ev-bar');
  evEl.append(evHead, evHint, evBar);
  wrap.append(evEl);
  let evShown = 0;
  const events = createEvents({
    scene, host, hi,
    onSound: (n) => { if (cb.onSound) cb.onSound(n); },
    onBanner(d) {
      evEl.hidden = !d;
      if (!d) return;
      evHead.textContent = `${d.icon} ${d.name}`;
      evHint.textContent = d.hint; evHint.dataset.hint = d.hint; evEl.classList.remove('shielded');
      evEl.classList.remove('mini');
      evShown = performance.now();
    },
  });

  // ---------------------------------------------------------------- Schild-Powerups
  const pickups = createPickups(scene, host);
  const shieldLists = new Map(); // Raum → freie Schilde [{id, x, z}]
  let myShield = { has: false, active: false }, claiming = null;
  const shEl = el('div', 'w3d-shield');
  shEl.hidden = true;
  if (!host) wrap.append(shEl);
  function paintShield() {
    if (hero) hero.setShield(myShield.active ? 2 : myShield.has ? 1 : 0);
    shEl.hidden = !(myShield.has || myShield.active);
    shEl.classList.toggle('on', !!myShield.active);
    shEl.textContent = myShield.active ? '🛡 Dein Schild schützt dich!' : '🛡 Schild dabei';
  }
  /** geschützt: das laufende Ereignis hat keine Folgen für die eigene Figur */
  const shielded = () => !!myShield.active;

  // ---------------------------------------------------------------- Räume
  function biomeFor(d) {
    if (d.kind === 'lobby') return LOBBY;
    if (d.podium || d.finish) return STAGE; // Siegerehrung: Goldene Lichtung am Abend
    if (d.kind === 'final') return FINAL;
    if (d.stop) return BIOMES.find(b=>b.id===d.stop.biome) || BIOMES[0];
    return BIOMES[((d.index || 0) % BIOMES.length + BIOMES.length) % BIOMES.length];
  }
  let failNext = 0; // nur zum Testen (debugFailBuild)
  function makeRoom(d) {
    if (failNext > 0) { failNext--; throw new Error('Test: Raum-Aufbau scheitert'); }
    const b = biomeFor(d);
    return buildRoom({ key: d.key, index:d.index, stop:d.stop, layout: d.layout, cooperative: d.cooperative, biome: b, options: d.options || null, scale: d.scale || null, image: d.image, title: d.title, rawTitle: d.rawTitle, sub: d.sub, quality, host, tablet: d.tablet, qboard: !host && d.qboard, multi: d.multi, rank: d.rank, carry: d.carry, est: d.est, well: d.well, podium: !!d.podium, finish:d.finish });
  }
  function applyEnv(r) {
    // Beamer schaut von weit oben: Nebel später beginnen lassen
    scene.fog = new THREE.Fog(r.env.fog[0], r.env.fog[1] + (host ? 35 : 0), r.env.fog[2] + (host ? 45 : 0));
    scene.background = new THREE.Color(r.env.fog[0]);
    renderer.toneMappingExposure = r.env.exposure;
  }
  let ceremony = null; // Siegerehrung (Beamer, am Ende)
  function enterRoom(d, entry = null) {
    if (ceremony) { ceremony.dispose(); ceremony = null; }
    if (room) { scene.remove(room.group); room.dispose(); }
    room = null; // schlägt der Neubau fehl, bleibt kein halb entsorgter Raum stehen
    for (const o of others.values()) { scene.remove(o.hero.root); o.hero.dispose(); }
    others.clear();
    for (const f of floatEmojis.splice(0)) scene.remove(f.s);
    room = makeRoom(d);
    // Siegerehrung: Show-Bühne mit Podest in den Raum bauen (statt der Säule)
    if (d.podium) { ceremony = createCeremony((d.state && d.state.podium) || [], { title: d.title, onSound: (n) => { if (cb.onSound) cb.onSound(n); } }); room.group.add(ceremony.group); }
    roomKey = d.key;
    desc = d;
    scene.add(room.group);
    applyEnv(room);
    events.attach(room, biomeFor(d));
    if (post) post.setGrade(biomeFor(d).id);
    pickups.clear(); claiming = null;
    if (shieldLists.has(d.key)) pickups.set(shieldLists.get(d.key));
    P.kx = P.kz = P.vx = P.vz = 0; P.stunUntil = 0;
    target = null; progress = 0; progressGate = -1; choiceSent = -1; stoneBlock = -1; revealKey = ''; serverChose = false; finale = null;
    sel = new Set(); order = []; localTouched = false; toggleLock = -1; altarT = 0; sentSig = '';
    where = (d.carry?.cards || []).map(() => -1); held = -1;
    estVal = null; estStill = 0; estSent = false; estLast = null; setValTag(null);
    if (d.finish && !host) { entering=-1; P.x=P.z=P.r=0; }
    else if (entry != null) placeInCorridor(entry);
    else {
      entering = -1;
      const sp = room.spawn((me ? me.pid : 'x') + d.key);
      P.x = sp.x; P.z = sp.z; P.r = sp.r;
      yaw = yawTarget = 0;
    }
    P.speed = 0;
    snapCamera();
    reporter.reset();
  }
  /** im Gang starten und ein paar Schritte in den Raum laufen (Torflügel stehen dafür schon offen) */
  function placeInCorridor(entry) {
    if (room.plan.court) {
      Object.assign(P, room.spawn((me?.pid || 'x') + roomKey));
      entering = -1;
      target = null;
      yaw = yawTarget = 0;
      return;
    }
    const dd = sideDir(entry), tt = sideTan(entry);
    const side = (Math.random() - 0.5) * 2.2, spread = (Math.random() - 0.5) * 6;
    const start = A + 4.5 + Math.random() * 2;
    P.x = dd.x * start + tt.x * side; P.z = dd.z * start + tt.z * side;
    P.r = Math.atan2(-dd.x, -dd.z);
    const into = A - 4.5 - Math.random() * 2.5;
    target = { x: dd.x * into + tt.x * spread, z: dd.z * into + tt.z * spread };
    yaw = yawTarget = Math.atan2(dd.x, dd.z);
    const g = room.gates.find((x) => x.k === entry);
    if (g) g.setPassage(true, true);
    entering = entry;
  }
  /**
   * Skala mit mehreren Aussagen: nächste Aussage im selben Raum – Text an der Wand tauschen, Steine wieder frei.
   * Der Stein, auf dem man gerade steht, zählt erst, wenn man ihn einmal verlassen hat (sonst wählt man sofort dasselbe).
   */
  function restep(d) {
    if (room.qboard && room.qboard.setText) room.qboard.setText(d.title, d.sub, d.rawTitle);
    stoneBlock = -1;
    if (room.targets) room.targets.forEach((t, i) => { if (Math.hypot(P.x - t.x, P.z - t.z) < t.r) stoneBlock = i; });
    choiceSent = -1; progress = 0; progressGate = -1;
    if (room.targets) room.targets.forEach((t) => { t.setHot(0); t.setProgress(0); });
    fade.style.background = `radial-gradient(circle at 50% 50%, rgba(255,255,255,.55) 0%, ${biomeFor(d).accent}55 60%, transparent 100%)`;
    fade.classList.add('on', 'flash');
    setTimeout(() => fade.classList.remove('on', 'flash'), 160);
  }
  // Die Mitte bleibt beim Wechsel frei. Kein zweiter 3D-Raum, kein Warten auf die Animation.
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  let passage;
  function crossBiome(from,d) {
    passage?.cancel();
    if (reducedMotion.matches || !fade.animate) return;
    fade.style.background = 'radial-gradient(ellipse at center, transparent 24%, '+biomeFor(d).accent+'77 55%, '+from+'bb 85%)';
    passage = fade.animate([
      {opacity:.85,transform:'scale(1)'},
      {opacity:0,transform:'scale(1.65)'}
    ],{duration:480,easing:'ease-out'});
  }
  function swapTo(d) {
    const from = biomeFor(desc).accent;
    fade.classList.remove('on','flash');
    passage?.cancel();
    const built = buildScene(d, ENTRY_SIDE);
    if (built && d.layout!=='adventure' && !reducedMotion.matches) {
      fade.style.background = 'radial-gradient(circle, #fff, '+biomeFor(d).accent+' 60%, #fff9)';
      fade.classList.add('on','flash');
      setTimeout(() => fade.classList.remove('on','flash'),140);
    }
    if (built && d.layout==='adventure' && !d.podium && !finale) {
      crossBiome(from,d);
      if (!reducedMotion.matches && room.plan.court) {
        // Von oben in den Hof gleiten. Die normale Kameraführung übernimmt sofort.
        camera.position.y += 3.2;
        camera.position.x += d.index%2 ? -1.25 : 1.25;
        avoidShop(camera.position);
        camera.lookAt(camLook);
      }
    }
    if (cb.onArrive) cb.onArrive();
  }
  /**
   * Raum aufbauen. Klappt das nicht (schwacher Grafikchip, verlorener WebGL-Kontext …), bliebe die Welt ohne Raum
   * und damit schwarz (am Beamer z. B. die ganze Lobby bis zum Start). Darum: kurz danach erneut versuchen,
   * beim zweiten Mal ohne Schatten (niedrige Qualität), beim dritten Mal zusätzlich ohne Nachbearbeitung.
   */
  let buildFails = 0, retryT = 0;
  function buildScene(d, entry = null) {
    clearTimeout(retryT);
    try {
      enterRoom(d, entry); applyState(d);
      renderer.compile(scene, camera); // Shader jetzt übersetzen, nicht beim ersten Bild (kein Ruckeln)
      warmUp();
      buildFails = 0; brightN = 0; blackT = performance.now();
      if (!transitioning) ready(); // erst im zweiten Anlauf geklappt
      return true;
    } catch (e) {
      console.error('[QuizE 3D] Raum ließ sich nicht aufbauen (Versuch ' + (buildFails + 1) + '):', e);
      if (++buildFails > 3) return false;
      if (buildFails >= 1) lowerQuality();
      if (buildFails >= 2) dropPost();
      retryT = setTimeout(() => { if (running && !room) buildScene(incoming && incoming.key ? incoming : d, entry); }, 600);
      return false;
    }
  }
  /**
   * Einmal alles zeichnen, auch was gerade außerhalb des Bildes oder noch verborgen ist (durchsichtige Tore, Auflösung):
   * Texturen und Shader sind dann schon auf der Grafikkarte und lassen das Bild beim ersten Umsehen nicht stocken.
   */
  function warmUp() {
    if (!post?.warm) return;
    const undo = [];
    scene.traverse((o) => {
      if (o.isLight || o.isCamera) return;
      if (!o.visible && !(o.isSprite && !o.material.map)) { o.visible = true; undo.push(() => { o.visible = false; }); }
      if (o.frustumCulled) { o.frustumCulled = false; undo.push(() => { o.frustumCulled = true; }); }
    });
    try {
      for (const g of room.gates) g.setGhost?.(true);
      post.warm(scene, camera);
      for (const g of room.gates) g.setGhost?.(false);
      post.warm(scene, camera);
    } finally { for (const f of undo) f(); }
  }
  /** Notbremse für schwache Geräte: keine Schatten, geringere Auflösung */
  function lowerQuality() {
    if (quality === 'low') return;
    console.warn('[QuizE 3D] Schalte auf niedrige Qualität (ohne Schatten).');
    quality = 'low';
    renderer.shadowMap.enabled = false;
    dprCap = Math.min(dprCap, 1.25);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, dprCap));
    resize();
  }
  /** Nachbearbeitung abschalten (direkt zeichnen) – z. B. wenn sie auf diesem Grafikchip nur Schwarz liefert */
  function dropPost() {
    if (!post) return;
    console.warn('[QuizE 3D] Nachbearbeitung aus (Ersatzdarstellung).');
    try { post.dispose(); } catch { /* egal */ }
    post = null;
  }
  // WebGL-Kontext verloren (Grafiktreiber, zu wenig Grafikspeicher, Standby): wiederherstellen lassen und den Raum neu bauen
  let ctxLost = false;
  cvs.addEventListener('webglcontextlost', (e) => { e.preventDefault(); ctxLost = true; console.warn('[QuizE 3D] WebGL-Kontext verloren – warte auf Wiederherstellung.'); });
  cvs.addEventListener('webglcontextrestored', () => {
    ctxLost = false; probe = probeBuf = null; brightN = 0;
    console.warn('[QuizE 3D] WebGL-Kontext wieder da – baue den Raum neu.');
    if (post) { try { post.dispose(); } catch { /* egal */ } post = null; try { post = createPost(renderer, { hi: quality === 'high' }); } catch { post = null; } }
    resize();
    if (desc) buildScene(desc);
  });
  // Schwarzbild-Wächter: alle 2 s ein paar Bildpunkte prüfen. Ist das Bild mit Raum wiederholt komplett schwarz
  // (kein Raum hat schwarzen Himmel), erst die Nachbearbeitung abschalten, dann den Raum neu bauen.
  const _px = new Uint8Array(20);
  let probe = null, probeBuf = null, brightN = 0;
  let blackT = 0, blackN = 0, lastPx = -1;
  function checkBlack() {
    const t = performance.now();
    if (probe) { readProbe(); return; }
    if (t - blackT < (brightN < 3 ? 2000 : 20000)) return; // echte Zeit; läuft der Raum, reicht seltenes Nachsehen
    blackT = t;
    const w = cvs.width, h = cvs.height;
    if (!w || !h || !room || transitioning || events.kind) { blackN = 0; return; } // Nacht & Co. dürfen dunkel sein
    const gl = renderer.getContext();
    renderer.setRenderTarget(null);
    // Nur anstoßen: Die Grafikkarte legt die Punkte in einen Puffer, abgeholt wird erst, wenn sie fertig ist (kein Warten)
    if (!probeBuf) { probeBuf = gl.createBuffer(); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, probeBuf); gl.bufferData(gl.PIXEL_PACK_BUFFER, 20, gl.STREAM_READ); }
    else gl.bindBuffer(gl.PIXEL_PACK_BUFFER, probeBuf);
    [[0.5, 0.5], [0.25, 0.3], [0.75, 0.3], [0.25, 0.75], [0.75, 0.75]].forEach(([fx, fy], i) => gl.readPixels(Math.floor(w * fx), Math.floor(h * fy), 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, i * 4));
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
    probe = { sync: gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0), room };
    gl.flush();
  }
  function readProbe() {
    const gl = renderer.getContext(), st = gl.clientWaitSync(probe.sync, 0, 0);
    if (st === gl.TIMEOUT_EXPIRED) return;
    gl.deleteSync(probe.sync);
    const same = probe.room === room && st !== gl.WAIT_FAILED;
    probe = null;
    if (!same) return;
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, probeBuf);
    gl.getBufferSubData(gl.PIXEL_PACK_BUFFER, 0, _px);
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
    lastPx = 0;
    for (let i = 0; i < 20; i += 4) lastPx = Math.max(lastPx, _px[i] + _px[i + 1] + _px[i + 2]);
    if (lastPx > 30) { blackN = 0; brightN++; return; } // Filmkorn/Vignette heben echtes Schwarz leicht an
    blackN++;
    if (blackN === 2) { console.warn('[QuizE 3D] Bild bleibt schwarz.'); if (post) dropPost(); else { lowerQuality(); if (desc) buildScene(desc); } }
    else if (blackN === 4 && desc) { lowerQuality(); buildScene(desc); }
  }

  /** erster Raum steht und ist gezeichnet → Ladebild weg */
  let readySent = false;
  function ready() {
    if (readySent || !room) return;
    readySent = true;
    let n = 0;
    const next = () => { if (n++) return; cb.onReady && cb.onReady(); };
    requestAnimationFrame(() => requestAnimationFrame(next)); setTimeout(next, 1500);
  }
  function transitionTo(d) {
    if (room && host && d.layout==='adventure' && !d.podium) {
      const from = biomeFor(desc).accent;
      if (buildScene(d)) crossBiome(from,d);
      if (cb.onArrive) cb.onArrive();
      return;
    }
    transitioning = true;
    fade.style.background = `radial-gradient(circle at 50% 50%, #ffffff 0%, ${biomeFor(d).accent} 45%, #1a1030 100%)`;
    fade.classList.add('on');
    setTimeout(() => {
      const dd = incoming && incoming.key ? incoming : d; // inzwischen angekommener, neuerer Stand
      buildScene(dd);
      setTimeout(() => {
        fade.classList.remove('on');
        transitioning = false;
        ready();
        if (incoming && incoming.key !== roomKey) { roomKey = incoming.key; transitionTo(incoming); }
        if (cb.onArrive) cb.onArrive();
      }, 60);
    }, room ? 420 : 30);
  }

  // ---------------------------------------------------------------- Torzustände aus dem Spielstand
  let revealKey = '';
  // ---- Ende eines Raums: die Kamera gleitet (auf allen Geräten) zum richtigen Tor bzw. zeigt die ganze Skala
  let finale = null; // { kind: 'gate', i } | { kind: 'arc' } + Startzeit und Ausgangsbild
  const FINALE_IN = 2.4; // s für die Fahrt
  function startFinale(f) {
    if (finale || !room || ceremony) return;
    finale = { ...f, t0: performance.now() / 1000, from: camera.position.clone(), fromLook: camLook.clone() };
    if (f.kind === 'gate' && room.targets) room.targets.forEach((g) => g.setFinale && g.setFinale(true));
  }
  const _fl = new THREE.Vector3();
  /** Zielbild der Abschlussfahrt; t = s seit Beginn (danach treibt die Kamera ganz langsam weiter) */
  function finaleShot(out, look, t) {
    const aspect = Number.isFinite(camera.aspect) && camera.aspect > 0 ? camera.aspect : 1.6;
    const tall = aspect < 0.8;
    if (finale.kind === 'gate') {
      // vom Raum aus leicht schräg von oben: Runenkreis mit den jubelnden Figuren, offenes Tor, Schild, grüne Wand
      const gate = room.targets[finale.i], d = sideDir(gate.side), tn = sideTan(gate.side);
      // Beamer: Schild und ✓ sind für die Draufsicht groß → weiter weg und höher (über die Säule hinweg)
      const back = host ? 30 : tall ? 19 : 14, side = (host ? 4.5 : tall ? 2 : 3.2) + Math.sin(t * 0.3) * 1.2;
      const hh = host ? 15 : tall ? 11 : 8;
      // Blick zwischen Tor und Antwortschild (Nische rechts daneben) – im Hochformat passt so beides ins Bild
      const lx = (tall ? 2.6 : 1.2) * (room.plan.court?.gates[gate.k]?.left ? -1 : 1);
      const {x,z} = gate.group.position;
      out.set(x - d.x * back + tn.x * side, hh + Math.sin(t * 0.22) * 0.4, z - d.z * back + tn.z * side);
      look.set(x - d.x * 1.5 + tn.x * lx, 2.6, z - d.z * 1.5 + tn.z * lx);
    } else if (finale.kind === 'gates') {
      // mehrere richtige Tore: von der Raummitte her schräg von oben, so weit weg, dass alle ins Bild passen
      const pts = finale.list.map((i) => room.targets[i].group.position), k = 1 / pts.length;
      const cx = pts.reduce((a, p) => a + p.x, 0) * k, cz = pts.reduce((a, p) => a + p.z, 0) * k;
      const R = Math.max(...pts.map((p) => Math.hypot(p.x - cx, p.z - cz))) + 5.5;
      const vf = THREE.MathUtils.degToRad(camera.fov || 50), hf = Math.atan(Math.tan(vf / 2) * aspect);
      const dist = Math.max(R / Math.tan(hf), (R * 0.8) / Math.tan(vf / 2)) * 1.05, el = 0.9;
      look.set(cx + Math.sin(t * 0.2) * 0.6, 1.5, cz);
      out.set(look.x + Math.sin(t * 0.15) * 1.5, Math.sin(el) * dist, look.z + Math.cos(el) * dist);
    } else {
      // ganze Skala: Halbkreis (Radius 12) im Norden – von Süden schräg oben, so weit weg, dass alles ins Bild passt
      const R = host ? 24 : 12 + (room.isCarry || room.isRank ? 4.2 : 2.6); // Beamer: die Zahlenschilder stehen weiter außen als der Steg
      const vf = THREE.MathUtils.degToRad(camera.fov || 50);
      const hf = Math.atan(Math.tan(vf / 2) * aspect);
      const dist = Math.max(R / Math.tan(hf), (R * 0.75) / Math.tan(vf / 2)) * 1.08;
      const el = 0.95; // ~54° von oben
      look.set(Math.sin(t * 0.2) * 0.6, 0.5, -R * 0.42);
      out.set(look.x + Math.sin(t * 0.15) * 1.5, Math.sin(el) * dist, look.z + Math.cos(el) * dist);
    }
  }
  let serverChose = false; // hat der Server in diesem Raum schon eine eigene Antwort bestätigt?
  /** eigene Wahl vergessen (Lehrkraft hat die Antworten zurückgesetzt) → Kreise, Pfad, Platten wieder frei */
  function forgetChoice() {
    choiceSent = -1; progress = 0; progressGate = -1; stoneBlock = -1;
    estSent = false; estLast = null; estStill = 0; if (room && room.track) room.track.lock(null);
    sel = new Set(); order = []; sentSig = ''; localTouched = false; toggleLock = -1; altarT = 0;
    where = where.map(() => -1); held = -1;
    room?.clearReaction();
    lastCallKey = ''; revealKey = ''; finale = null;
    if (room && room.targets) room.targets.forEach((g) => g.setFinale && g.setFinale(false));
    if (room && room.targets) room.targets.forEach((t) => { t.setHot(0); t.setProgress(0); });
  }
  function gateOf(i) { return room && room.targets ? room.targets[i] || null : null; }
  /** Mehrfachauswahl/Ranking: Kreise bzw. Platten nach dem lokalen Stand zeichnen */
  function paintSelection() {
    if (!room) return;
    const st = (desc && desc.state) || {};
    if (room.isMulti) {
      room.targets.forEach((g, i) => {
        const on = sel.has(i);
        if (progressGate !== i) { g.setHot(on ? 1 : 0); g.setProgress(on ? 1 : 0); }
        g.setActive(st.locked ? 0.15 : on ? 1 : 0.7);
      });
      if (room.altar) {
        const dirty = sel.size > 0 && [...sel].sort().join(',') !== sentSig;
        room.altar.setActive(st.locked || !dirty ? 0.25 : 1);
      }
    } else if (room.isRank) {
      room.targets.forEach((g, i) => {
        const k = order.indexOf(i) + 1;
        g.setRank(k);
        if (progressGate !== i) { g.setHot(k ? 1 : 0); g.setProgress(k ? 1 : 0); }
        g.setActive(st.locked ? 0.15 : k ? 1 : 0.75);
      });
      if (room.altar) {
        // mit Punkten wird am Ende bewusst abgegeben, sonst sendet die letzte Platte
        const label = desc.scored && order.length === room.targets.length ? '✓ Abgeben' : '↺ Neu ordnen';
        if (room.altar.text !== label) { room.altar.setLabel(label); room.altar.text = label; }
        room.altar.setActive(order.length && !st.locked && st.canChoose !== false ? 1 : 0.25);
      }
    } else if (room.isCarry) {
      const off = st.locked || st.canChoose === false;
      room.targets.forEach((g, i) => {
        const on = where.includes(i);
        if (progressGate !== i) { g.setHot(on ? 0.6 : held >= 0 ? 0.35 : 0); g.setProgress(0); }
        g.setActive(off ? 0.2 : held >= 0 ? 1 : on ? 0.8 : 0.5);
      });
      room.carry.stands.forEach((s, i) => {
        const on = where[i] < 0 && held !== i;
        if (progressGate !== room.targets.length + i) { s.setHot(0); s.setProgress(0); }
        s.setActive(off ? 0.1 : on ? (held < 0 ? 1 : 0.45) : 0.08);
      });
      room.carry.show(where, held);
      if (room.altar) room.altar.setActive(carryDone() && !off && where.join() !== sentSig ? 1 : 0.25);
    }
  }
  /** Antwort im Format des Servers: Gruppen je Karte das Feld, sonst je Feld die Karte */
  const carryAnswer = () => (desc.carry.many ? where.slice() : desc.carry.fields.map((_, f) => where.indexOf(f)));
  const carryFrom = (v) => (desc.carry.many ? v.slice() : desc.carry.cards.map((_, c) => v.indexOf(c)));
  const carryDone = () => !!desc?.carry && held < 0 && carryAnswer().every((x) => x >= 0);
  const pctText = (f) => Math.round(f * 100) + '%';
  /** Stand im Trage-Raum. Auflösung: erst die eigenen Karten bewerten, danach fliegen alle an ihren richtigen Platz */
  function applyCarry(d, st) {
    const { many, cards } = d.carry, name = (c) => String(cards[c]?.raw || '').trim().toLowerCase();
    if (Array.isArray(st.chosen)) {
      sentSig = carryFrom(st.chosen).join();
      if (!localTouched || st.canChoose === false) { where = carryFrom(st.chosen); held = -1; }
    }
    if (!st.correct) {
      room.carry.mark(null);
      room.targets.forEach((g) => g.setVerdict(null));
      paintSelection();
      if (st.ended) startFinale({ kind: 'arc' });
      return;
    }
    const rk = d.key + ':' + st.correct.join(',');
    if (rk !== revealKey) {
      revealKey = rk; held = -1;
      const right = carryFrom(st.correct), mine = !!st.chosen;
      const good = right.map((f, c) => (!mine || where[c] < 0 ? null : many ? where[c] === f : name(c) === name(st.correct[where[c]])));
      room.carry.show(where); room.carry.mark(good);
      room.targets.forEach((g, i) => {
        const own = good.filter((x, c) => x != null && (many ? right[c] : where[c]) === i);
        // Gruppen: Anteil je Karte → Schnitt der Karten, die hierher gehören
        const part = st.share ? (many ? st.share.filter((_, c) => right[c] === i) : [st.share[i]]) : [];
        const pct = part.length ? part.reduce((a, x) => a + x, 0) / part.length : null;
        g.setVerdict(pct != null ? pct >= 0.5 : own.length ? own.every(Boolean) : null, pct != null ? pctText(pct) : '');
      });
      setTimeout(() => {
        if (!room?.carry || roomKey !== d.key || revealKey !== rk) return;
        room.carry.show(right);
        room.carry.mark(right.map((f, c) => (f < 0 ? null : many && mine ? good[c] : true)));
      }, mine ? 2200 : 300);
      if (post) post.flash(!mine || st.points > 0 ? 'gold' : 'red');
      if (mine) cheer(st.points > 0, st.points);
    }
    startFinale({ kind: 'arc' });
  }
  function applyState(d) {
    if (!room) return;
    const st = d.state || {};
    room.setProgress(d.coopProgress || 0);
    if (post) post.setMood(d.mood || 'calm');
    // „Antworten zurücksetzen“: der Server hatte die eigene Antwort schon, jetzt ist sie weg → neu wählen lassen
    const chose = st.chosen != null && !(Array.isArray(st.chosen) && !st.chosen.length);
    // Figur startet wie bei einer neuen Aufgabe im Gang – sonst stünde sie noch im alten Kreis und wählte sofort dasselbe
    if (serverChose && !chose && !room.well) {
      forgetChoice(); P.kx = P.kz = P.vx = P.vz = 0; P.speed = 0;
      if (!host && !d.podium) { placeInCorridor(ENTRY_SIDE); snapCamera(); }
    }
    serverChose = chose;
    if (room.well) { room.well.setWords(st.words || [], st.mine || []); return; }
    if (room.track) {
      if (typeof st.chosen === 'number') { estSent = true; room.track.lock(st.chosen); } else if (!estSent) room.track.lock(null);
      room.track.setTeam(typeof st.team === 'number' ? st.team : null);
      room.track.setCorrect(typeof st.correct === 'number' ? st.correct : null);
      room.track.setBins(st.bins || null);
      const rk = d.key + ':' + st.correct + ':' + st.chosen;
      if (typeof st.correct === 'number' && rk !== revealKey) {
        revealKey = rk;
        const good = st.teamOk != null ? st.teamOk : st.points > 0;
        if (!reducedMotion.matches) room.react(st.correct,good,st.teamOk!=null);
        if (typeof st.chosen === 'number') cheer(good, st.points);
        if (post) post.flash(host || typeof st.chosen !== 'number' || good ? 'gold' : 'red');
      }
      if (typeof st.correct === 'number' || st.ended) startFinale({ kind: 'arc' });
      return;
    }
    if (room.isCarry) return applyCarry(d, st);
    if (room.isMulti || room.isRank) {
      // Stand vom Server übernehmen, solange man nicht gerade selbst etwas ändert
      if (Array.isArray(st.chosen)) {
        sentSig = room.isMulti ? [...st.chosen].sort().join(',') : st.chosen.join(',');
        if (!localTouched) { if (room.isMulti) sel = new Set(st.chosen); else order = st.chosen.slice(); }
      }
      if (room.setCounts) room.setCounts(st.correct && room.isRank ? null : st.counts || null,st.majority);
      paintSelection();
      if (st.correct) revealParts(d, st); else room.targets.forEach((g) => { g.setVerdict(null); g.shut(); });
      return;
    }
    const chosen = st.chosen != null ? st.chosen : null;
    if (chosen != null) choiceSent = chosen;
    const scale = room.isScale;
    room.targets.forEach((g, i) => {
      const isChosen = chosen === i || (chosen == null && choiceSent === i);
      const any = chosen != null || choiceSent >= 0;
      g.setActive(st.locked ? 0.15 : any ? (isChosen ? 1 : scale || d.change ? 0.55 : 0.2) : 1);
      if (progressGate !== i || isChosen) { g.setHot(isChosen ? 1 : 0); g.setProgress(isChosen ? 1 : 0); }
      // Tore bleiben zu bis zur Auflösung; dann öffnen sich alle – dahinter grüne (richtig) bzw. rote (falsch) Wand
      if (st.correct && !scale) { g.setVerdict(st.correct.includes(i)); g.open(); } else { g.setVerdict(null); g.shut(); }
    });
    if (room.setCounts) room.setCounts(st.counts || null,st.majority);
    // Auflösung (einmal je Raum): Figur jubelt (richtig) bzw. ist enttäuscht, Punkte steigen auf
    const rk = d.key + ':' + (st.correct ? st.correct.join(',') : '') + ':' + chosen;
    if (st.correct && rk !== revealKey) {
      revealKey = rk;
      const good = st.teamOk != null ? st.teamOk : chosen != null && st.correct.includes(chosen);
      if (post) post.flash(chosen == null || good ? 'gold' : 'red');
      if (!reducedMotion.matches) room.react(st.correct.includes(chosen)?chosen:st.correct[0],good,st.teamOk!=null);
      if (chosen != null || st.teamOk===true) cheer(good, good ? st.points : 0);
    }
    if (st.correct && st.correct.length && !scale) startFinale({ kind: 'gate', i: st.correct.includes(chosen)?chosen:st.correct[0] });
    else if (scale && st.ended) startFinale({ kind: 'arc' });
  }
  /** Auflösung von Ranking mit Punkten (Platten zeigen die richtige Reihenfolge) und Mehrfachauswahl (alle Tore auf) */
  function revealParts(d, st) {
    const mine = Array.isArray(st.chosen) ? st.chosen : null;
    room.targets.forEach((g, i) => {
      if (room.isMulti) { g.setVerdict(st.correct.includes(i)); g.open(); return; }
      const at = st.correct.indexOf(i), pct = st.share ? st.share[at] : null;
      g.setRank(at + 1); g.setHot(1); g.setProgress(1); g.setActive(1);
      g.setVerdict(pct != null ? pct >= 0.5 : mine ? mine[at] === i : null, pct != null ? pctText(pct) : '');
    });
    const rk = d.key + ':' + st.correct.join(',');
    if (rk !== revealKey) {
      revealKey = rk;
      if (post) post.flash(!mine || st.points > 0 ? 'gold' : 'red');
      if (mine) cheer(st.points > 0, st.points);
    }
    // Beamer: bei mehreren richtigen Toren bleibt die Draufsicht, dort sind alle Schilder mit ✓/✗ zu sehen
    if (!(host && room.isMulti && st.correct.length > 1)) startFinale(!room.isMulti ? { kind: 'arc' } : st.correct.length > 1 ? { kind: 'gates', list: st.correct.slice() } : { kind: 'gate', i: st.correct[0] });
  }
  /** Auflösung: richtig → jubeln (🎉 steigt auf, alle sehen es) und Punkte; falsch → enttäuscht */
  function cheer(good, points) {
    if (host || !hero) return;
    if (good) {
      emote(5, 7);
      emojiIdx = 6; emojiSeq++; spawnEmoji(hero, 6); // 🎉
      reporter.reset();
      if (points) floatText('+' + points, '#ffd84a');
    } else emote(6, 2.6);
  }

  // ---------------------------------------------------------------- Figuren
  /** Teams gegeneinander: Wappen + Farbe (aus shared.js) */
  const teamOf = (i) => (i != null && i >= 0 && typeof TEAMS !== 'undefined' ? TEAMS[i] || null : null); // eslint-disable-line no-undef
  function ensureHero() {
    if (!me || !me.avatar) return;
    const sig = me.avatar.c + ':' + me.avatar.t + ':' + me.name + ':' + (me.team != null ? me.team : -1);
    if (sig === heroSig) return;
    if (hero) { scene.remove(hero.root); hero.dispose(); }
    hero = buildHero(me.avatar.c, me.avatar.t);
    hero.setName(me.name, true, teamOf(me.team));
    hero.setTeam(teamOf(me.team)); // Trikot in Teamfarbe
    scene.add(hero.root);
    hero.setShield(myShield.active ? 2 : myShield.has ? 1 : 0);
    heroSig = sig;
  }
  function emote(m, dur) {
    P.mode = m;
    P.modeUntil = performance.now() / 1000 + (dur || EMOTE_TIME[m] || 2);
  }
  const emojiTex = new Map();
  function emojiTexture(i) {
    if (emojiTex.has(i)) return emojiTex.get(i);
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const ctx = c.getContext('2d');
    ctx.font = '96px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(EMOJIS[i] || '❓', 64, 70);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    emojiTex.set(i, t);
    return t;
  }
  /** Emoji steigt vom Kopf einer Figur auf */
  function spawnEmoji(h, i) {
    if (!h) return;
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: emojiTexture(i), transparent: true, depthWrite: false, fog: false }));
    s.renderOrder = 21;
    scene.add(s);
    floatEmojis.push({ s, h, t0: performance.now() / 1000, dx: (Math.random() - 0.5) * 0.6 });
    if (floatEmojis.length > 40) { const f = floatEmojis.shift(); scene.remove(f.s); f.s.material.dispose(); }
  }
  function updateEmojis(now) {
    for (let i = floatEmojis.length - 1; i >= 0; i--) {
      const f = floatEmojis[i], age = now - f.t0;
      const p = f.h.root.position;
      const pop = age < 0.25 ? age / 0.25 * 1.25 : Math.max(1, 1.25 - (age - 0.25) * 1.2);
      const sc = (host ? 2.2 : 1.3) * pop;
      f.s.scale.set(sc, sc, 1);
      f.s.position.set(p.x + f.dx + Math.sin(age * 5) * 0.18, f.h.height + 0.6 + age * 1.5, p.z);
      f.s.material.opacity = Math.max(0, 1 - Math.max(0, age - 1.3) / 0.7);
      if (age > 2) { scene.remove(f.s); f.s.material.dispose(); floatEmojis.splice(i, 1); }
    }
  }
  let lastEmoji = 0;
  function emoji(i) {
    if (host || !hero) return;
    const nowMs = performance.now();
    if (nowMs - lastEmoji < 600) return;
    lastEmoji = nowMs;
    emote(EMOJI_MODE[i] || 2);
    emojiIdx = i; emojiSeq++;
    spawnEmoji(hero, i);
    // geht sofort raus: die Nummer (es) hat sich geändert
  }
  function setValTag(text) {
    if (!text) { if (valTag) valTag.visible = false; valTagText = ''; return; }
    if (text === valTagText && valTag) { valTag.visible = true; return; }
    valTagText = text;
    const c = document.createElement('canvas');
    c.width = 512; c.height = 140;
    const ctx = c.getContext('2d');
    ctx.font = '900 84px "Trebuchet MS", system-ui, sans-serif';
    const w = Math.min(500, ctx.measureText(text).width + 60);
    ctx.fillStyle = 'rgba(24,18,40,.88)';
    ctx.beginPath(); ctx.roundRect ? ctx.roundRect(256 - w / 2, 12, w, 116, 58) : ctx.rect(256 - w / 2, 12, w, 116); ctx.fill();
    ctx.lineWidth = 6; ctx.strokeStyle = '#ffd84a'; ctx.stroke();
    ctx.fillStyle = '#fff8e0'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(text, 256, 74, 470);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    if (!valTag) {
      valTag = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, transparent: true, depthTest: false, fog: false }));
      valTag.material.toneMapped = false;
      valTag.scale.set(3.4, 0.93, 1);
      valTag.renderOrder = 22;
      scene.add(valTag);
    } else { valTag.material.map.dispose(); valTag.material.map = t; valTag.material.needsUpdate = true; }
    valTag.visible = true;
  }
  /** Schätzfrage: auf dem Pfad zeigt die Figur ihren Wert; ~1,5 s stehen bleiben = einloggen */
  function checkTrack(dt) {
    const st = desc.state || {};
    const tr = room.track;
    const v = tr.valueAt(P.x, P.z);
    // Teamspiel: Schätzung änderbar – erneut stehen bleiben an einem anderen Wert
    const can = !st.locked && st.canChoose !== false && (desc.change ? v !== st.chosen && v !== estLast : !estSent && typeof st.chosen !== 'number');
    if (v == null || !can) {
      estStill = 0;
      if (!estSent) tr.preview(null, 0);
      else if (desc.change && typeof st.chosen === 'number') tr.lock(st.chosen); // Vorschau verlassen → zurück zur eigenen Schätzung
      setValTag(v != null && (!estSent || desc.change) && !st.locked && st.canChoose !== false ? fmtV(v) : null);
      estVal = v;
      return;
    }
    if (estVal !== v) estStill = Math.min(estStill, 0.3);
    estVal = v;
    estStill = P.speed < 0.2 ? estStill + dt : 0;
    // Zeit vorbei, noch nichts eingeloggt → der Wert, auf dem man gerade steht, zählt
    if (!estSent && typeof st.chosen !== 'number' && lastCall(st)) estStill = 1.5;
    if (estStill>=.45 && estStill-dt<.45 && estStill<1.5) cb.onSound?.('select');
    const prog = Math.min(1, estStill / 1.5);
    tr.preview(v, prog);
    setValTag(fmtV(v));
    if (prog >= 1) {
      estSent = true; estStill = 0; estLast = v;
      tr.lock(v);
      setValTag(null);
      emote(9);
      if (cb.onChoose) cb.onChoose(v);
    }
  }
  const fmtV = (v) => {
    const e = room && room.track ? room.track.est : { decimals: 0, unit: '' };
    const t = typeof fmtNum === 'function' ? fmtNum(v, e.decimals || 0) : String(v);
    return '🎯 ' + t + (e.unit ? ' ' + e.unit : '');
  };
  function floatText(text, color) {
    const c = document.createElement('canvas');
    c.width = 512; c.height = 160;
    const ctx = c.getContext('2d');
    ctx.font = '900 120px "Trebuchet MS", system-ui, sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.lineWidth = 16; ctx.strokeStyle = 'rgba(60,30,0,.85)';
    ctx.strokeText(text, 256, 84);
    ctx.fillStyle = color; ctx.fillText(text, 256, 84);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, transparent: true, depthTest: false, fog: false }));
    s.scale.set(3.2, 1, 1);
    s.position.set(P.x, 3.2, P.z);
    s.renderOrder = 20;
    scene.add(s);
    floatTexts.push({ s, t0: performance.now() / 1000 });
  }

  // Begrenzte Zahl detaillierter Mitspieler, auch wenn alle am selben Tor stehen.
  // Bereits nahe Figuren bekommen etwas Vorrang, damit die Stufe am Rand stabil bleibt.
  const byDistance = [];
  // Namen in Bildschirmkoordinaten prüfen. Eigene Figur zuerst, dann die nahen.
  const projectedName=new THREE.Vector3(), nameRects=[];
  function placeName(h,mine=false) {
    const tag=h.label;
    if (!tag) return;
    projectedName.copy(h.root.position);
    projectedName.y+=tag.position.y;
    projectedName.applyMatrix4(camera.matrixWorldInverse);
    const depth=-projectedName.z;
    if(depth<=camera.near) { tag.visible=mine; return; }
    projectedName.applyMatrix4(camera.projectionMatrix);
    const {x,y}=projectedName;
    const w=tag.scale.x*camera.projectionMatrix.elements[0]*.52/depth;
    const height=tag.scale.y*camera.projectionMatrix.elements[5]*.55/depth;
    if(!mine && nameRects.some(o=>Math.abs(x-o.x)<o.w+w && Math.abs(y-o.y)<o.height+height)) {
      tag.visible=false;
      return;
    }
    tag.visible=true;
    nameRects.push({x,y,w,height});
  }
  let detailTimer = 0;
  function updateDetail(dt) {
    detailTimer -= dt;
    if (detailTimer > 0) return;
    detailTimer = 0.2;
    byDistance.length = 0;
    for (const o of others.values()) {
      o.distance = camera.position.distanceToSquared(o.hero.root.position) * (o.near ? 0.8 : 1);
      byDistance.push(o);
    }
    byDistance.sort((a, b) => a.distance - b.distance);
    camera.updateMatrixWorld();
    nameRects.length=0;
    if(hero && !host) placeName(hero,true);
    const limit = quality === 'high' ? 5 : 2;
    for (let i = 0; i < byDistance.length; i++) {
      const o = byDistance[i];
      o.near = i < limit && o.distance < 196;
      o.hero.setFar(!o.near);
      placeName(o.hero);
    }
    byDistance.length = 0;
  }

  const _w = {};
  /** Zeitpunkt (Server-ms), den die anderen Figuren gerade zeigen */
  const playTime = () => performance.now() - (clockOff || 0) - playDelay;
  function setPlayers(list) {
    if (!room || (!me && !host)) return;
    const seen = new Set();
    const recv = performance.now();
    for (const [id, name, c, t, rk, x, z, r, m, e, es, sh, tm, at, gx, gz, vx, vz, w] of list) {
      if ((me && id === me.pid) || rk !== roomKey) continue;
      seen.add(id);
      let o = others.get(id);
      const sig = c + ':' + t + ':' + name + ':' + (tm != null ? tm : -1);
      if (o && o.sig !== sig) { scene.remove(o.hero.root); o.hero.dispose(); others.delete(id); o = null; }
      if (!o) {
        // Einzelrunden (Mehrfachauswahl/Ranking): jede/r wählt für sich – die anderen nur als Geister
        const hh = buildHero(c, t, { far: true, ghost: !host && room && !room.plan.cooperative && (room.isMulti || room.isRank || room.isCarry) });
        if(name) hh.setName(name, false, teamOf(tm));
        hh.setTeam(teamOf(tm));
        hh.root.position.set(x, 0, z);
        hh.root.rotation.y = r;
        scene.add(hh.root);
        o = { hero: hh, sig, x, z, r, tx: x, tz: z, tr: r, m, speed: 0, es, track: createTrack(), ex: 0, ez: 0 };
        others.set(id, o);
      }
      if (es != null && o.es != null && es !== o.es) spawnEmoji(o.hero, e);
      o.es = es;
      o.tx = x; o.tz = z; o.tr = r; o.m = m; o.sh = sh || 0;
      // Stützpunkt merken (dieselbe Liste kommt evtl. noch einmal → nur neue Zeitpunkte)
      const st = Number.isFinite(at) ? at : null;
      const last = o.track.last;
      if (st != null && (!last || st > last.t)) {
        const cand = recv - st;
        if (clockOff == null || cand < clockOff || cand - clockOff > 3000) clockOff = cand;
        else if (cand - clockOff > lateMax) lateMax = cand - clockOff; // so spät kam dieser Stützpunkt
        // Sprung (Wiedereinstieg, Neuladen): nicht quer durch den Raum gleiten
        if (last && Math.hypot(x - last.x, z - last.z) > 12) { o.track.clear(); o.ex = o.ez = 0; o.x = x; o.z = z; o.r = r; }
        if (vx == null) denseUntil = recv + 4000;
        const rt = playTime(), was = o.track.at(rt, _w), wasX = was?.x, wasZ = was?.z;
        o.track.add({ t: st, x, z, r, vx: vx ?? null, vz: vz ?? null, w: w || 0, gx: gx ?? null, gz: gz ?? null });
        if (was && vx != null) { const n = o.track.at(rt, _w); o.ex += wasX - n.x; o.ez += wasZ - n.z; }
      } else if (st == null) { o.track.clear(); o.track.add({ t: -Infinity, x, z, r, vx: null }); } // ohne Zeitstempel: letzter Wert
      o.hero.setShield(o.sh);
    }
    for (const [id, o] of others) if (!seen.has(id)) { scene.remove(o.hero.root); o.hero.dispose(); others.delete(id); }
  }

  // ---------------------------------------------------------------- Bewegung & Kollision
  const along = (k, x, z) => { const d = sideDir(k); return d.x * x + d.z * z; };
  /** Seiten mit Tor (und Gang) im aktuellen Raum – ab 5 Antworten auch schräge Wände */
  const gateSides = () => (room && room.gateSides) || BASE_GATES;
  const across = (k, x, z) => { const t = sideTan(k); return t.x * x + t.z * z; };
  /** Gang/Torbogen, in dem (x, z) liegt (−1 = im Raum) */
  function corridorAt(x, z, margin = 1.3) {
    if (room?.plan.court) return -1;
    for (const k of gateSides()) if (along(k, x, z) > A - margin && Math.abs(across(k, x, z)) < GW / 2) return k;
    return -1;
  }
  const gateAt = (k) => (room ? room.gates.find((g) => g.k === k) : null);
  function collide(nx, nz) {
    // im Gang (nur beim Start einer Aufgabe): seitlich begrenzt, hinten das Fallgitter. Zurück in einen Gang
    // geht es nicht – alle Tore bleiben zu bzw. haben nach der Auflösung eine Wand dahinter.
    const k = entering;
    if (k >= 0 && along(k, nx, nz) > A - 1.25) {
      const d = sideDir(k), t = sideTan(k);
      let al = along(k, nx, nz), ac = across(k, nx, nz);
      const lim = GW / 2 - 0.45;
      ac = Math.max(-lim, Math.min(lim, ac));
      al = Math.min(al, CORR_END - 1.3);
      return [d.x * al + t.x * ac, d.z * al + t.z * ac];
    }
    if (k >= 0) entering = -1; // im Raum angekommen
    return collideRoom(nx, nz);
  }
  /** Hindernisse und Wände im Raum (auch für die Vorhersage der anderen Figuren) */
  function collideRoom(nx, nz) {
    // Säule
    const dc = Math.hypot(nx, nz);
    if ((room.pillar || room.well) && dc < PILLAR_R + 0.45) { const kk = (PILLAR_R + 0.45) / (dc || 1); nx *= kk; nz *= kk; }
    // Lagerfeuer
    if (room && room.fire) {
      const fx = nx - room.fire.x, fz = nz - room.fire.z, fd = Math.hypot(fx, fz);
      if (fd < 1.8) { nx = room.fire.x + (fx / (fd || 1)) * 1.8; nz = room.fire.z + (fz / (fd || 1)) * 1.8; }
    }
    // Burghof mit zurückgesetzter Nordwand. Flügel und Fragetafel freihalten.
    const court = room.plan.court;
    if (court) {
      const north = Math.abs(nx) > court.inset-1 ? court.front-1.25 : A-2.8;
      nx = THREE.MathUtils.clamp(nx,1.25-court.west,court.west-1.25);
      nz = THREE.MathUtils.clamp(nz,-north,court.back-1.25);
      if (court.taper) {
        const limit=canyonWidth(court,nz)-1.4;
        nx=THREE.MathUtils.clamp(nx,-limit,limit);
      }
      for (const c of court.corners) {
        const over=(nx-c.x)*c.sign;
        if (over<=0 || nz<=c.z) continue;
        if (over < nz-c.z) nx=c.x;
        else nz=c.z;
      }
      return [nx,nz];
    }
    // Wände (Achteck)
    for (let kk = 0; kk < 8; kk++) {
      const d = sideDir(kk);
      const al = d.x * nx + d.z * nz;
      const lim = room.limits[kk] - 1.25;
      if (al > lim) { nx -= d.x * (al - lim); nz -= d.z * (al - lim); }
    }
    return [nx, nz];
  }
  /** um die Säule (und das Lagerfeuer) herumlaufen statt dagegen */
  function steer(dx, dz, dist) {
    // Gesperrte Direktwege durch die Marktstände oder Tempelmauern umgehen.
    for (const c of room?.plan.court?.corners || []) {
      if (!target || !(((P.x-c.x)*c.sign>0 && target.z>c.z) ||
          (P.z>c.z && (target.x-c.x)*c.sign>0))) continue;
      const t = (c.x-P.x)/(target.x-P.x);
      if (P.z+t*(target.z-P.z)>c.z) {
        const x=c.x-.45*c.sign-P.x, z=c.z-.45-P.z, len=Math.hypot(x,z);
        return [x/len,z/len];
      }
    }
    const obs = room?.pillar || room?.well ? [[0, 0, PILLAR_R + 0.9]] : [];
    if (room && room.fire) obs.push([room.fire.x, room.fire.z, 2.4]);
    for (const [ox, oz, R] of obs) {
      const px = P.x - ox, pz = P.z - oz;
      const t = -(px * dx + pz * dz);
      if (t <= 0 || t > dist) continue;
      const cx = px + dx * t, cz = pz + dz * t, cd = Math.hypot(cx, cz);
      if (cd >= R) continue;
      const dp = Math.hypot(px, pz) || 1;
      let tx = -pz / dp, tz = px / dp;
      // Seite wählen, auf der das Ziel liegt
      if (tx * cx + tz * cz < 0 || (Math.abs(cd) < 1e-3 && tx * dx + tz * dz < 0)) { tx = -tx; tz = -tz; }
      const w = Math.min(1, (1 - cd / R) * 1.6) * Math.min(1, (R + 2.5) / dp);
      dx = dx * (1 - w) + tx * w; dz = dz * (1 - w) + tz * w;
      const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
    }
    return [dx, dz];
  }
  /** Auslenkung des Joysticks; am PC auch W A S D und Pfeiltasten */
  function stickInput() {
    if (stick?.value) return stick.value;
    const has = (...k) => k.some((x) => keys.has(x));
    const x = has('d', 'arrowright') - has('a', 'arrowleft'), y = has('w', 'arrowup') - has('s', 'arrowdown');
    const l = Math.hypot(x, y);
    return l ? { x: x / l, y: y / l, mag: 1 } : null;
  }
  /** Joystick: Kreise zählen nur, wenn man darin (fast) steht – durchlaufen wählt nichts aus */
  const dwell = (dt) => (control === 'stick' && P.speed > 1.6 ? 0 : dt);
  function movePlayer(dt, now) {
    if (!hero) return;
    if (desc?.finish) {
      hero.root.position.set(0,.5,0); hero.root.rotation.y=0;
      hero.update(dt,0,5);
      return;
    }
    let dir = null;
    if (target) {
      const dx = target.x - P.x, dz = target.z - P.z, d = Math.hypot(dx, dz);
      if (d < 0.25) target = null;
      else { const [sx, sz] = steer(dx / d, dz / d, d); dir = { x: sx, z: sz, mag: Math.min(1, d / 0.8) }; }
    }
    // Joystick bzw. Tasten: Richtung bezogen auf den Blick der Kamera; hat Vorrang vor einem Laufziel
    const push = control === 'stick' && !transitioning ? stickInput() : null;
    if (push) { target = null; dir = stickHeading(push, view); }
    if (transitioning) dir = null;
    if (now < P.stunUntil) dir = null; // hingefallen, eingefroren …
    // Ereignis trifft die eigene Figur?
    if (!transitioning && now > P.immuneUntil && !shielded()) {
      const h = events.hit(P.x, P.z, P.speed, dt);
      if (h) {
        P.mode = h.mode; P.modeUntil = now + (h.dur || h.stun || 1.5);
        P.stunUntil = now + (h.stun || 0); P.immuneUntil = P.modeUntil + 0.8;
        if (h.push) { P.kx = h.push[0]; P.kz = h.push[1]; }
        if (h.stun) { dir = null; P.vx *= 0.3; P.vz *= 0.3; }
      }
    }
    // gewünschte Geschwindigkeit; auf Eis/schwerelos nur langsam erreichbar (Rutschen)
    let wx = 0, wz = 0;
    const prot = shielded();
    if (dir) { const s = SPEED * dir.mag * (prot ? 1 : events.speedMul(P.x, P.z)); wx = dir.x * s; wz = dir.z * s; }
    const slip = prot ? 0 : events.slip;
    if (slip) { const a = Math.min(1, dt * slip); P.vx += (wx - P.vx) * a; P.vz += (wz - P.vz) * a; } else if (control === 'stick') {
      // kurz anlaufen und auslaufen: wirkt weich, und die Kamera ruckt nicht
      const a = 1 - Math.exp(-dt / (dir ? 0.07 : 0.05));
      P.vx += (wx - P.vx) * a; P.vz += (wz - P.vz) * a;
      if (!dir && Math.hypot(P.vx, P.vz) < 0.4) P.vx = P.vz = 0;
    } else { P.vx = wx; P.vz = wz; }
    if (!Number.isFinite(P.vx + P.vz + P.kx + P.kz)) P.vx = P.vz = P.kx = P.kz = 0;
    const dr = prot ? { x: 0, y: 0 } : events.drift(P.x, P.z);
    const kd = Math.exp(-dt * 4); P.kx *= kd; P.kz *= kd;
    if (Math.abs(P.kx) + Math.abs(P.kz) < 0.05) P.kx = P.kz = 0;
    const mx = P.vx + dr.x + P.kx, mz = P.vz + dr.y + P.kz;
    let speed = 0;
    P.ax = P.az = 0; // tatsächliche Geschwindigkeit (nach Wänden) – daraus rechnen die anderen Geräte weiter
    if (!transitioning && Math.abs(mx) + Math.abs(mz) > 1e-3) {
      let nx = P.x + mx * dt, nz = P.z + mz * dt;
      [nx, nz] = collide(nx, nz);
      [nx, nz] = events.collide(nx, nz);
      const moved = Math.hypot(nx - P.x, nz - P.z) / Math.max(dt, 1e-4);
      if (dt > 0) { P.ax = (nx - P.x) / dt; P.az = (nz - P.z) / dt; }
      P.x = nx; P.z = nz;
      speed = dir || (control === 'stick' && !slip && (P.vx || P.vz)) ? moved : 0; // geschoben/gerutscht ohne Eingabe: Figur läuft nicht
    }
    // hängt an einem Hindernis fest → Ziel aufgeben (sonst läuft sie ewig auf der Stelle, Marker bleibt)
    if (target && dir && !transitioning && now >= P.stunUntil) {
      stuckT = speed < Math.hypot(wx, wz) * 0.25 ? stuckT + dt : 0; // kommt kaum voran (gemessen am gewollten Tempo)
      if (stuckT > 1.2) { target = null; stuckT = 0; }
    } else stuckT = 0;
    if (dir) {
      const want = Math.atan2(dir.x, dir.z);
      let dr = want - P.r;
      while (dr > Math.PI) dr -= Math.PI * 2;
      while (dr < -Math.PI) dr += Math.PI * 2;
      P.r += dr * Math.min(1, dt * 12);
      if (P.mode && P.mode < 10 && speed > 0.5) P.mode = 0;
      if (push) {
        // Joystick: Kamera dreht nur beim seitlichen Lenken sanft mit, nicht kurz nach eigenem Umsehen
        if (now - manualAt > 0.8) yawTarget += followTurn(push) * Math.min(1, speed / (SPEED * push.mag)) * dt;
      } else if (speed > 0.5) { // Antippen: Kamera schwenkt sanft hinter die Figur – immer, auch beim Zurück- oder Seitwärtslaufen
        const d = wrapAng(want + Math.PI - yawTarget);
        yawTarget += d * Math.min(1, dt * FOLLOW * Math.max(0.35, Math.min(1, speed / SPEED)));
      }
      // im Gang: Kamera hinter die Figur (Blick in Laufrichtung)
      const kc = corridorAt(P.x, P.z, -0.5);
      if (kc >= 0 && speed > 1 && !push) {
        const dd = sideDir(kc);
        const out = dir.x * dd.x + dir.z * dd.z > 0;
        const want = out ? Math.atan2(-dd.x, -dd.z) : Math.atan2(dd.x, dd.z);
        yawTarget = yaw + wrapAng(want - yaw);
      }
    }
    // stehen geblieben → kurz die Lesehilfe (nicht, wenn man sich gerade selbst umsieht)
    const walking = speed > 0.5;
    // Nur die tatsächlich zurückgelegte Strecke der eigenen Figur zählt.
    if (!walking) stride=0;
    else if (cb.onSound) {
      stride+=speed*dt;
      if (stride>=1.94) {
        stride%=1.94;
        const boards=room?.isScale && room.targets.some(p=>Math.hypot(P.x-p.x,P.z-p.z)<p.r*1.35);
        cb.onSound('step',boards?'wood':undefined);
      }
    }
    if (wasWalking && !walking) { stoppedAt = now; readUntil = now + (control === 'stick' ? 2.4 : 1.8); }
    wasWalking = walking;
    // im Stand schaut die Figur immer von der Kamera weg (Kamera bleibt hinter ihr, auch beim Umsehen)
    // (Joystick: sie bleibt stehen, wie sie gelaufen ist, und dreht sich erst beim Umsehen mit)
    if (!dir && !P.mode && (control !== 'stick' || now - manualAt < 0.6)) P.r += wrapAng(yaw + Math.PI - P.r) * Math.min(1, dt * 10);
    if (!walking && now < readUntil && (control !== 'stick' || now - stoppedAt > 0.45) && now - manualAt > 1.2 && !transitioning) {
      const k = readSide();
      if (k >= 0) {
        const d = sideDir(k);
        const want = Math.atan2(-d.x, -d.z);
        yawTarget += wrapAng(want - yawTarget) * Math.min(1, dt * 2.4);
      }
    }
    P.speed = speed;
    if (P.mode && now > P.modeUntil) P.mode = 0;
    hero.root.position.set(P.x, liftY(hero.root.position.y, P.x, P.z, dt, prot), P.z);
    hero.root.rotation.y = P.r;
    if (room?.carry) room.carry.follow(P.x, hero.root.position.y + hero.height + 1.15, P.z, yaw);
    hero.update(dt, speed, P.mode || (prot ? 0 : events.pose));
    // Schild aufsammeln: drüberlaufen (höchstens einer; der Server entscheidet, wer zuerst da war)
    if (!myShield.has && !claiming && !transitioning && cb.onShield) {
      const id = pickups.near(P.x, P.z);
      if (id) { claiming = id; pickups.take(id); myShield = { ...myShield, has: true }; paintShield(); emote(5); cb.onShield(id); }
    }
  }

  // Runenkreise: Stehenbleiben wählt die Antwort
  function submitLocal() {
    if (!room || !cb.onChoose) return;
    const st = (desc && desc.state) || {};
    if (st.locked || st.canChoose === false) return;
    if (room.isMulti && sel.size) { const v = [...sel].sort((a, b) => a - b); sentSig = v.join(','); localTouched = false; emote(5); cb.onChoose(v); }
    else if (room.isRank && order.length === room.targets.length) { sentSig = order.join(','); localTouched = false; emote(5); cb.onChoose(order.slice()); }
    else if (room.isCarry && carryDone()) { sentSig = where.join(); localTouched = false; emote(5); cb.onChoose(carryAnswer()); }
    paintSelection();
  }
  function resetLocal() {
    if (!room || !room.isRank) return;
    if (order.length) cb.onSound?.('undo');
    order = []; localTouched = true; toggleLock = -1;
    paintSelection();
    if (cb.onSelect) cb.onSelect();
  }
  /** Mehrfachauswahl: Kreis betreten + kurz stehen = an/aus; Altar = abgeben. Ranking: Platten in Reihenfolge ablaufen. */
  function checkSelect(dt) {
    const st = desc.state || {};
    const can = !st.locked && st.canChoose !== false;
    let on = -1;
    room.targets.forEach((t, i) => { if (Math.hypot(P.x - t.x, P.z - t.z) < t.r) on = i; });
    if (on !== toggleLock) toggleLock = -1; // Kreis verlassen → darf wieder schalten
    const busy = on >= 0 && on !== toggleLock && can && !(room.isRank && order.includes(on));
    if (on !== progressGate) { const prevG = gateOf(progressGate); progressGate = busy ? on : -1; progress = 0; if (prevG) paintSelection(); }
    if (busy) {
      progress = Math.min(1, progress + dwell(dt) / (room.isRank ? 0.5 : 0.6));
      const g = gateOf(on);
      g.setProgress(progress); g.setHot(progress);
      if (progress >= 1) {
        progress = 0; progressGate = -1; toggleLock = on; localTouched = true;
        if (room.isMulti) { if (sel.has(on)) sel.delete(on); else sel.add(on); }
        else order.push(on);
        if (room.isRank) cb.onSound?.('scale',(order.length-1)/Math.max(1,room.targets.length-1));
        else cb.onSound?.(sel.has(on)?'select':'undo');
        emote(room.isRank ? 4 : 9);
        paintSelection();
        if (room.isRank && order.length === room.targets.length && !desc.scored) submitLocal();
        if (cb.onSelect) cb.onSelect();
      }
    }
    // Altar
    const al = room.altar;
    if (!al) return;
    const onAltar = Math.hypot(P.x - al.x, P.z - al.z) < al.r;
    const ready = can && (room.isMulti ? sel.size > 0 && [...sel].sort().join(',') !== sentSig : order.length > 0);
    if (onAltar && ready) {
      altarT = Math.min(1, altarT + dwell(dt) / 0.9);
      al.setProgress(altarT); al.setHot(altarT);
      if (altarT >= 1) { altarT = 0; al.setProgress(0); al.setHot(0); if (room.isMulti || (desc.scored && order.length === room.targets.length)) submitLocal(); else resetLocal(); }
    } else if (altarT) { altarT = 0; al.setProgress(0); al.setHot(0); }
  }
  /**
   * Trage-Raum: am Ständer stehen bleiben = Karte nehmen (mit einer Karte in der Hand: tauschen bzw. zurückstellen),
   * am Feld = ablegen. Belegtes Feld: die Karten tauschen. Mit leeren Händen nimmt man die Karte dort wieder auf.
   */
  function checkCarry(dt) {
    const st = desc.state || {}, n = room.targets.length, zones = [...room.targets, ...room.carry.stands];
    const can = !st.locked && !st.correct && st.canChoose !== false, many = desc.carry.many;
    let on = -1;
    zones.forEach((t, i) => { if (Math.hypot(P.x - t.x, P.z - t.z) < t.r) on = i; });
    if (on !== toggleLock) toggleLock = -1; // erst den Kreis verlassen, dann wirkt er wieder
    const c = on >= n ? on - n : -1, there = c < 0 && on >= 0 ? where.lastIndexOf(on) : -1;
    let act = '';
    if (can && on >= 0 && on !== toggleLock) {
      if (c >= 0) act = held === c || (held >= 0 && where[c] >= 0) ? 'back' : where[c] < 0 ? 'take' : '';
      else act = held >= 0 ? 'put' : there >= 0 ? 'lift' : '';
    }
    // Angetipptes Ziel weiter weg: im Vorbeilaufen passiert nichts
    if (act && target && Math.hypot(target.x - zones[on].x, target.z - zones[on].z) > zones[on].r) act = '';
    if ((act ? on : -1) !== progressGate) { progressGate = act ? on : -1; progress = 0; paintSelection(); }
    if (act) {
      progress = Math.min(1, progress + dwell(dt) / (act === 'lift' ? 0.9 : 0.38));
      zones[on].setProgress(progress); zones[on].setHot(progress);
      if (progress >= 1) {
        progress = 0; progressGate = -1; toggleLock = on; localTouched = true;
        if (act === 'take') held = c;
        else if (act === 'back') held = -1;
        else if (act === 'lift') { held = there; where[there] = -1; }
        else { const old = many ? -1 : there; where[held] = on; if (old >= 0) where[old] = -1; held = old; }
        cb.onSound?.(act === 'back' ? 'undo' : act === 'put' ? 'gate' : 'select');
        emote(act === 'put' ? 4 : 9);
        paintSelection();
        if (cb.onSelect) cb.onSelect();
      }
    }
    const al = room.altar;
    if (Math.hypot(P.x - al.x, P.z - al.z) < al.r && can && carryDone() && where.join() !== sentSig) {
      altarT = Math.min(1, altarT + dwell(dt) / 0.9);
      al.setProgress(altarT); al.setHot(altarT);
      if (altarT >= 1) { altarT = 0; al.setProgress(0); al.setHot(0); submitLocal(); }
    } else if (altarT) { altarT = 0; al.setProgress(0); al.setHot(0); }
  }
  function checkRunes(dt) {
    if (room && desc && room.track) { checkTrack(dt); if (valTag && valTag.visible) valTag.position.set(P.x, (hero ? hero.height : 2.4) + 1.3, P.z); return; }
    if (!room || !desc || !room.targets || !room.targets.length) return;
    if (room.isMulti || room.isRank || room.isCarry) {
      // Zeit abgelaufen: was fertig ist, wird noch abgegeben
      if (desc.scored && desc.state?.chosen == null && lastCall(desc.state || {})) submitLocal();
      return room.isCarry ? checkCarry(dt) : checkSelect(dt);
    }
    const st = desc.state || {};
    const current = st.chosen != null ? st.chosen : choiceSent;
    const change = room.isScale || !!desc.change; // Skala und Teamspiel: Wahl lässt sich wechseln
    const canChoose = !st.locked && !st.correct && st.canChoose !== false && (change || (st.chosen == null && choiceSent < 0));
    let on = -1;
    room.targets.forEach((t, i) => { if (Math.hypot(P.x - t.x, P.z - t.z) < t.r) on = i; });
    if (stoneBlock >= 0) { if (on === stoneBlock) on = -1; else stoneBlock = -1; } // nach neuer Aussage: erst runter vom Stein
    if (change && on === current) on = -1; // steht schon auf der eigenen Wahl
    const reset = (i) => { const g = gateOf(i); if (g && i !== current) { g.setProgress(0); g.setHot(0); } };
    if (!canChoose) { if (progressGate >= 0) reset(progressGate); progress = 0; progressGate = -1; return; }
    // Zeit vorbei, noch nichts eingeloggt → der Kreis, in dem (oder ganz nah an dem) man steht, zählt sofort
    if (current < 0 && lastCall(st)) {
      let pick = on, best = LAST_NEAR;
      if (pick < 0) room.targets.forEach((t, i) => { const d = Math.hypot(P.x - t.x, P.z - t.z) - t.r; if (d < best) { best = d; pick = i; } });
      if (pick >= 0) { if (progressGate >= 0 && progressGate !== pick) reset(progressGate); progressGate = pick; progress = 1; on = pick; }
    }
    if (on !== progressGate) { if (progressGate >= 0) reset(progressGate); progressGate = on; progress = 0; }
    if (on < 0) return;
    const g = gateOf(on);
    const before=progress;
    progress = Math.min(1, progress + dwell(dt) / (room.isScale ? 0.9 : 1.1));
    if (before<.28 && progress>=.28) {
      if (room.isScale) cb.onSound?.('scale',on/Math.max(1,room.targets.length-1));
      else cb.onSound?.('gate');
    }
    g.setProgress(progress);
    g.setHot(progress);
    if (progress >= 1) {
      const prev = current;
      choiceSent = on;
      stoneBlock = on; // Bis zur Serverantwort nicht erneut vom selben Feld senden.
      progressGate = -1; progress = 0;
      room.targets.forEach((t, i) => { t.setActive(i === on ? 1 : change ? 0.55 : 0.2); if (i === prev) { t.setHot(0); t.setProgress(0); } });
      if (room.isScale) emote(4);
      if (cb.onChoose) cb.onChoose(room.isScale ? desc.scale.min + on : on);
    }
  }
  /** Torflügel stehen offen, solange jemand aus dem Gang hereinkommt (Start einer Aufgabe) – sonst zu */
  function updatePassages() {
    if (room?.plan.court) return;
    if (!room) return;
    const people = [[P.x, P.z]];
    for (const o of others.values()) people.push([o.x, o.z]);
    for (const g of room.gates) {
      let pass = false;
      for (const [x, z] of people) if (along(g.k, x, z) > A - 0.6 && Math.abs(across(g.k, x, z)) < GW / 2 + 0.3) { pass = true; break; }
      g.setPassage(pass);
    }
    // Warteraum: Start-Countdown lädt das Nordtor auf (bei 0 geht es los – alle starten im Gang der ersten Aufgabe)
    if (desc && desc.kind === 'lobby') {
      const g = gateAt(0), st = desc.state || {};
      if (g && g.setCharge) g.setCharge(st.launchEnd ? 1 - (st.launchEnd - performance.now()) / (st.launchTotal || 10000) : 0);
    }
  }

  /** Bodenhöhe unter einer Figur (Schätz-Steg), sanft angeglichen */
  function liftY(y, x, z, dt, prot = false) {
    const want = (room && room.track && room.track.floorAt ? room.track.floorAt(x, z) : room?.floorAt?.(x,z) || 0) + (prot ? 0 : events.floor(x, z));
    return Math.abs(want - y) < 0.005 ? want : y + (want - y) * Math.min(1, dt * 14);
  }

  // ---------------------------------------------------------------- Kamera
  /** Beamer: hoch über dem Raum, sanft hin und her schwenkend */
  const _cl = new THREE.Vector3();
  function hostCam(out, look) {
    const t = U.uTime.value;
    if (ceremony) { ceremony.camera(out, look || _cl, camera.aspect); return out; }
    const a = Math.sin(t * 0.06) * 0.32;
    const wide = camera.aspect > 1.5;
    const k = A / 15; // Raumgröße
    if (room && room.isCarry) {
      // Trage-Raum: alles spielt um die Säule – näher und flacher, damit Felder und Karten am Beamer lesbar sind
      const far = wide ? 1 : 1.25;
      out.set(Math.sin(a * 0.4) * 25 * far, 37 * far, Math.cos(a * 0.4) * 25 * far - 5);
      if (look) look.set(Math.sin(a * 0.4) * -1, 0, -5.5);
      return out;
    }
    // steil von oben, damit der ganze (große) Raum samt Toren ins Bild passt
    const R = (wide ? 17 : 24) * k, H = (wide ? 56 : 52) * k;
    out.set(Math.sin(a) * R, H, Math.cos(a) * R);
    // nach Norden schauen: der Raum rückt unter das Fragebanner, unten bleibt Platz für die Bedienleiste
    if (look) look.set(Math.sin(a) * -2 * k, 0, (wide ? -4.5 : -3) * k);
    return out;
  }
  function camWanted(out) {
    if (host) return hostCam(out);
    // Hochformat (Handy): höher und weiter weg, damit links/rechts die Tore zu sehen sind
    const a = Number.isFinite(camera.aspect) && camera.aspect > 0 ? camera.aspect : 1;
    const t = THREE.MathUtils.clamp((a - 0.55) / 0.75, 0, 1); // 0 = schmal, 1 = breit
    const rig = studentCamRig(a), h0 = rig.h0;
    const dist = rig.dist * (1 + 0.18 * back); // auf die Kamera zulaufen: etwas weiter weg, damit man sieht, wohin
    // mittig hinter der Figur (in Blickrichtung), von schräg oben
    const cx = P.x + Math.sin(yaw) * dist, cz = P.z + Math.cos(yaw) * dist;
    // außerhalb des Raums: über Mauern und Tore hinweg schauen
    let out2 = 0;
    for (let k = 0; k < 8; k++) { const d = sideDir(k); out2 = Math.max(out2, d.x * cx + d.z * cz - (room.limits[k] - 3.4)); }
    const h = h0 + Math.max(0, out2) * (t > 0.5 ? 0.75 : 0.35);
    if (room.plan.court) {
      // Innerhalb der Mauern bleiben, auch beim Zurückschauen auf der Treppe.
      const {west,front,back} = room.plan.court;
      out.set(THREE.MathUtils.clamp(cx,1-west,west-1), h0, THREE.MathUtils.clamp(cz,1-front,back-1));
      if (room.plan.court.taper) {
        const width=canyonWidth(room.plan.court,out.z)-1.2;
        out.x=THREE.MathUtils.clamp(out.x,-width,width);
      }
      // Die Kamera auf der Spielerseite der Ecksäulen halten.
      const wing=room.plan.court.wing;
      if (wing && out.z>wing.z-1) {
        if (P.z>wing.z-1) out.x=THREE.MathUtils.clamp(out.x,wing.left+1,wing.right-1);
        else if (out.x<wing.left+1 || out.x>wing.right-1) out.z=wing.z-1;
      }
      view = Math.atan2(out.x - (P.x - Math.sin(yaw) * 4.5), out.z - (P.z - Math.cos(yaw) * 4.5));
    } else { out.set(cx, Math.min(h, 17), cz); view = yaw; }
    return out;
  }
  // Die Sichtlinie zur Figur darf das Eckhaus auch während eines Schwenks
  // nicht schneiden. Bis zum ersten Eintritt in die Hausecke zurückfahren.
  function avoidShop(eye) {
    const c=room?.plan.court?.corner;
    if (!c || host) return;
    let enter=0, exit=1;
    for (const axis of ['x','z']) {
      const delta=eye[axis]-P[axis], gap=c[axis]+.75-P[axis];
      if (Math.abs(delta)<1e-6) { if (gap>0) return; }
      else if (delta>0) enter=Math.max(enter,gap/delta);
      else exit=Math.min(exit,gap/delta);
    }
    if (enter>=exit) return;
    eye.x=P.x+(eye.x-P.x)*enter;
    eye.z=P.z+(eye.z-P.z)*enter;
  }
  /** 0 = Kamera hat den üblichen Abstand, 1 = eine Hofmauer hält sie dicht hinter der Figur */
  function crampedCam() {
    if (host || !room?.plan.court || desc?.finish) return 0;
    const full = studentCamRig(camera.aspect).dist, d = Math.hypot(camera.position.x - P.x, camera.position.z - P.z);
    return THREE.MathUtils.clamp(1 - d / full, 0, 0.62);
  }
  /** Blick: etwas vor die Figur in Blickrichtung der Kamera – was vor einem liegt (Schild, Tafel, Bild), steht mittig im Bild */
  function lookTarget(out) {
    // Figur in der Bildmitte, Blick etwas vor sie
    let ahead=room?.plan.court?.corner ? Math.min(4.5,.4*Math.hypot(camera.position.x-P.x,camera.position.z-P.z)) : 4.5;
    if (!room?.plan.court) ahead *= 1 - 1.3 * back;
    // Ist hinter der Kamera kein Platz, höher und weiter blicken: Die Fragetafel bleibt auch vom Start aus lesbar.
    const near = crampedCam(), rig = studentCamRig(camera.aspect), tall = (rig.h0 - 7.8) / 6.2, fov = rig.fov + near * 18 * (1 - tall);
    if (!host && Math.abs(camera.fov - fov) > 0.02) { camera.fov = fov; camera.updateProjectionMatrix(); }
    return out.set(P.x - Math.sin(yaw)*ahead, 3.4 + near * (1.8 + 1.6 * tall), P.z - Math.cos(yaw)*ahead);
  }
  // Ziele des letzten Bildes (follow)
  const camGoal = new THREE.Vector3(), lookGoal = new THREE.Vector3();
  let yawGoal = 0;
  function snapCamera() {
    yawGoal = yawTarget;
    camWanted(camPos);
    camGoal.copy(camPos);
    camera.position.copy(camPos);
    avoidShop(camera.position);
    if (host) hostCam(camPos, camLook); else lookTarget(camLook);
    lookGoal.copy(camLook);
    camera.lookAt(camLook);
  }
  function glide(v, goal, next, rate, dt) {
    v.set(follow(v.x, goal.x, next.x, rate, dt), follow(v.y, goal.y, next.y, rate, dt), follow(v.z, goal.z, next.z, rate, dt));
    goal.copy(next);
  }
  const _v = new THREE.Vector3();
  function updateCamera(dt) {
    if (!host && desc?.finish) {
      camera.position.set(0,4.4,camera.aspect<.82?14:10);
      camLook.set(0,.45,0);
      camera.lookAt(camLook);
      return;
    }
    const pull = control === 'stick' && P.speed > 1 ? Math.max(0, Math.sin(P.r) * Math.sin(yaw) + Math.cos(P.r) * Math.cos(yaw)) : 0;
    back += (pull - back) * Math.min(1, dt * 2.5);
    if (keys.has('q')) turnBy(dt * 2);
    if (keys.has('e')) turnBy(-dt * 2);
    yaw = follow(yaw, yawGoal, yawTarget, 8, dt);
    yawGoal = yawTarget;
    if (finale && room) {
      const t = performance.now() / 1000 - finale.t0, u = Math.min(1, t / FINALE_IN);
      const e = u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2; // sanft an- und auslaufen
      finaleShot(_v, _fl, t);
      camera.position.copy(finale.from).lerp(_v, e);
      camLook.copy(finale.fromLook).lerp(_fl, e);
      camera.lookAt(camLook);
      return;
    }
    if (host) { hostCam(camera.position, camLook); camera.lookAt(camLook); return; }
    camWanted(_v);
    if (!Number.isFinite(camera.position.x + camera.position.y + camera.position.z)) camera.position.copy(_v);
    if (!Number.isFinite(_v.x + _v.y + _v.z)) return;
    glide(camera.position, camGoal, _v, 6, dt);
    avoidShop(camera.position);
    lookTarget(_v);
    glide(camLook, lookGoal, _v, 10, dt);
    camera.lookAt(camLook);
  }

  // ---------------------------------------------------------------- Eingabe
  // Steuerung „Antippen“ (Schüler): Boden antippen = dorthin laufen (Kreismarker bis zur Ankunft),
  // Tor/Stein/Tafel antippen = hin bzw. vergrößern, seitlich wischen (Maus ziehen, Q/E) = umsehen.
  // Steuerung „Joystick“: laufen mit Joystick/Tasten, Wischen = umsehen, Antippen nur für Tafel und Bild.
  const ptrs = new Map();
  const ray = new THREE.Raycaster();
  function tapAt(cx, cy) {
    if (!room) return;
    const ndc = new THREE.Vector2((cx / window.innerWidth) * 2 - 1, -(cy / window.innerHeight) * 2 + 1);
    if (host) return;
    ray.setFromCamera(ndc, camera);
    if (room.qboard && room.qboard.plane && cb.onQuestion) {
      const hit = ray.intersectObject(room.qboard.plane, false)[0];
      if (hit) { cb.onQuestion(); return; }
    }
    if (room.image) {
      const hit = ray.intersectObject(room.image.img, false)[0];
      if (hit && cb.onZoom) { cb.onZoom(room.image.img.userData.zoom); return; }
    }
    if (control === 'stick') return;
    for (const g of room.gates) {
      const hit = ray.intersectObject(g.group, true)[0];
      if (hit && hit.distance < 60) {
        const i = room.isScale ? -1 : room.targets.indexOf(g);
        if (i >= 0) { walkToGate(i); return; }
      }
    }
    // Boden (Ebene y = 0)
    const t = -ray.ray.origin.y / ray.ray.direction.y;
    if (t > 0) {
      const p = ray.ray.origin.clone().addScaledVector(ray.ray.direction, t);
      const [x, z] = collide(p.x, p.z);
      target = { x, z };
      showTapMark(x, z, target);
    }
  }
  // Kreismarker am Ziel: pulsiert, bis die Figur angekommen ist (oder ein anderes Ziel gilt), dann blendet er aus
  let tapMark = null;
  function showTapMark(x, z, tg) {
    if (!tapMark) {
      tapMark = new THREE.Mesh(new THREE.RingGeometry(0.3, 0.45, 32), new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.9, depthWrite: false }));
      tapMark.rotation.x = -Math.PI / 2;
      scene.add(tapMark);
    }
    tapMark.position.set(x, 0.06, z);
    tapMark.userData.t = 1;
    tapMark.userData.tgt = tg;
  }
  cvs.addEventListener('contextmenu', (e) => e.preventDefault());
  // Beamer: Wort im Runen-Brunnen anklicken = ausblenden (wie in der normalen Wortwolke)
  if (host) cvs.addEventListener('click', (e) => {
    if (!room || !room.well || !cb.onWordClick) return;
    const r = cvs.getBoundingClientRect();
    ray.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), camera);
    ray.camera = camera;
    const hit = ray.intersectObjects(room.well.sprites(), false)[0];
    const word = hit && hit.uv ? room.well.wordAt(hit.uv) : null;
    if (word) cb.onWordClick(word);
  });
  if (!host) cvs.addEventListener('pointerdown', (e) => {
    cvs.setPointerCapture(e.pointerId);
    ptrs.set(e.pointerId, { x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY, t0: performance.now(), moved: false });
  });
  const ptrMove = (e) => {
    const p = ptrs.get(e.pointerId);
    if (!p) return;
    const dx = e.clientX - p.x, dist = Math.hypot(e.clientX - p.x0, e.clientY - p.y0);
    p.x = e.clientX; p.y = e.clientY;
    if (dist > 10) p.moved = true;
    if (p.moved) turnBy(-dx * 0.008); // seitlich wischen = umsehen (Figur dreht mit)
  };
  const end = (e) => {
    const p = ptrs.get(e.pointerId);
    if (!p) return;
    ptrs.delete(e.pointerId);
    if (!p.moved && performance.now() - p.t0 < 450 && e.type === 'pointerup') tapAt(e.clientX, e.clientY);
  };
  if (!host) {
    cvs.addEventListener('pointermove', ptrMove);
    cvs.addEventListener('pointerup', end);
    cvs.addEventListener('pointercancel', end);
  }
  const stick = host ? null : createStick(wrap, tapAt);
  // Tastatur: Q/E = umsehen, bei „Joystick“ zusätzlich W A S D und Pfeiltasten = laufen
  const WALK_KEYS = new Set(['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright']);
  const kd = (e) => {
    if (!visible || e.target.closest && e.target.closest('input, textarea, select, [contenteditable]')) return;
    const k = e.key.toLowerCase();
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (k === 'q' || k === 'e' || (control === 'stick' && stickOn && WALK_KEYS.has(k))) { keys.add(k); e.preventDefault(); }
  };
  const ku = (e) => keys.delete(e.key.toLowerCase());
  if (!host) {
    window.addEventListener('keydown', kd);
    window.addEventListener('keyup', ku);
  }
  let stickOn = false;
  const letGo = () => { keys.clear(); stick?.release(); };
  const onHide = () => { if (document.hidden) letGo(); };
  window.addEventListener('blur', letGo);
  document.addEventListener('visibilitychange', onHide);

  function walkToGate(i) {
    if (!room || !room.targets || !room.targets[i]) return;
    const g = gateOf(i);
    const j = () => (Math.random() - 0.5);
    if (room.isScale || room.isRank || room.isCarry) { target = { x: g.x + j() * 0.9, z: g.z + j() * 0.9 }; return; }
    // auf den Runenkreis vor dem Tor (durch die Tore geht es nicht – dahinter ist bei der Auflösung eine Wand)
    target = { x: g.x + j() * RUNE_R, z: g.z + j() * RUNE_R };
  }

  // ---------------------------------------------------------------- Netzwerk
  function maybeSend(now) {
    if (desc?.finish || host || !me || !roomKey || !cb.onSend || transitioning) return;
    const c = reporter.due(now, { room: roomKey, x: P.x, z: P.z, r: P.r, vx: P.ax, vz: P.az, m: P.mode || 0, es: emojiSeq, tg: target });
    if (!c) return;
    // tx, tz: Laufziel (nur für ältere Geräte); ct: eigene Uhr – der Server rechnet damit aus, wann die Position
    // wirklich war (WLAN-Schwankungen raus)
    cb.onSend({ room: roomKey, x: c.x, z: c.z, r: c.r, vx: c.vx, vz: c.vz, w: c.w, m: c.m, e: emojiIdx, es: emojiSeq, ct: Math.round(performance.now()),
      ...(target ? { tx: +target.x.toFixed(2), tz: +target.z.toFixed(2) } : {}) });
  }

  // ---------------------------------------------------------------- Ereignisse je Bild
  const _sh = new THREE.Vector3();
  function updateEvents(dt) {
    const list = [];
    if (hero && !host) list.push({ x: P.x, y: hero.root.position.y, z: P.z, r: P.r, height: hero.height, mine: true });
    for (const o of others.values()) list.push({ x: o.x, y: o.hero.root.position.y, z: o.z, r: o.r, height: o.hero.height, mine: false });
    events.clear = !host && shielded();
    events.update(dt, list);
    if (ceremony) ceremony.update(dt, U.uTime.value);
    pickups.update(dt, U.uTime.value);
    if (!evEl.hidden) {
      const prot = shielded() && events.active;
      if (prot !== evEl.classList.contains('shielded')) { evEl.classList.toggle('shielded', prot); evHint.textContent = prot ? '🛡 Dein Schild schützt dich – dir passiert nichts!' : evHint.dataset.hint || ''; if (prot) evEl.classList.remove('mini'); }
      evBar.style.transform = `scaleX(${Math.min(1, events.left / 20).toFixed(3)})`;
      if (!host && performance.now() - evShown > 6000) evEl.classList.add('mini'); // Hinweis einklappen, Anzeige bleibt
    }
  }

  // ---------------------------------------------------------------- Schleife
  const pacer = createPacer();
  let lastProgress = 0;
  let fpsT = 0, fpsN = 0, lowCount = 0, trial = null, sharp = false;
  function setSharpness(cap) {
    dprCap = cap;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, dprCap));
    resize();
  }
  /** Läuft es dauerhaft langsamer als der Bildschirm kann, die Auflösung etwas senken – aber nur, wenn das wirklich hilft */
  function watchSpeed(fps) {
    if (trial) {
      if (fps < trial.fps * 1.07 && fps >= 28) { setSharpness(trial.cap); sharp = true; } // half nicht: wieder scharf
      trial = null; lowCount = 0;
      return;
    }
    const floor = fps < 28 ? 1 : 1.15, now = Math.min(window.devicePixelRatio || 1, dprCap);
    if (now <= floor || !(fps < 28 || (!sharp && fps < Math.min(60, 1 / pacer.period) * 0.85))) { lowCount = 0; return; }
    if (++lowCount < 2) return;
    trial = { fps, cap: dprCap };
    setSharpness(Math.max(floor, now - 0.3));
  }
  function frame(ts) {
    if (!running) return;
    requestAnimationFrame(frame);
    if (!visible || document.hidden || ctxLost) { pacer.step(ts); fpsT = fpsN = 0; return; }
    const elapsed = pacer.step(ts);
    const dt = Math.min(0.05, elapsed);
    const now = performance.now() / 1000;
    U.uTime.value += dt;
    if (room) {
      if (!host) {
        movePlayer(dt, now);
        checkRunes(dt);
        if (cb.onProgress && (progress || lastProgress)) {
          lastProgress = progress;
          cb.onProgress(progress);
        }
      }
      updatePassages();
      updateEmojis(now);
      updateCamera(dt);
      updateEvents(dt);
      room.update(dt, U.uTime.value, camera);
      // andere Figuren: leicht verzögert zwischen zwei Stützpunkten abspielen (gleichmäßige Bewegung)
      if (clockOff != null) clockOff += dt; // Uhren laufen minimal auseinander: Minimum darf langsam steigen
      lateMax = Math.max(20, lateMax - dt * 25); // alte Ausreißer vergessen (~25 ms pro Sekunde)
      // Puffer = größte Verspätung + Reserve (alte Geräte: + Abstand bis zum nächsten Stützpunkt)
      const dense = performance.now() < denseUntil ? 100 : 0;
      playDelay += (Math.min(450, Math.max(120, lateMax + 40 + dense)) - playDelay) * Math.min(1, dt * 1.5);
      const rt = playTime();
      for (const o of others.values()) {
        const w = o.track.at(rt, _w);
        if (w) {
          // Vorausberechnetes läuft nicht durch Wände (nur im Raum; im Gang gelten andere Grenzen)
          if (rt > o.track.last.t && o.track.last.vx != null && corridorAt(w.x, w.z, 0) < 0) [w.x, w.z] = collideRoom(w.x, w.z);
          // Neue Meldung korrigiert die Vorhersage: den kleinen Sprung in ~0,15 s ausgleichen statt zu springen
          const fade = Math.exp(-dt / 0.12);
          o.ex *= fade; o.ez *= fade;
        }
        const wx = w ? w.x + o.ex : o.tx, wz = w ? w.z + o.ez : o.tz, wr = w ? w.r : o.tr;
        // ganz leicht nachglätten (~40 ms): fängt verspätete Pakete ab, ohne merklich zu verzögern
        const k = Math.min(1, dt * 25);
        const ox = o.x, oz = o.z;
        o.x += (wx - o.x) * k; o.z += (wz - o.z) * k;
        let dr = wr - o.r;
        while (dr > Math.PI) dr -= Math.PI * 2;
        while (dr < -Math.PI) dr += Math.PI * 2;
        o.r += dr * Math.min(1, dt * 15);
        const sp = Math.hypot(o.x - ox, o.z - oz) / Math.max(dt, 1e-4);
        o.speed += (sp - o.speed) * Math.min(1, dt * 6);
        const level=desc?.finish ? (Math.abs(o.x) < 2 ? .5 : .15) : liftY(o.hero.root.position.y, o.x, o.z, dt, o.sh === 2);
        o.hero.root.position.set(o.x,level,o.z);
        o.hero.root.rotation.y = o.r;
        o.hero.update(dt, o.speed, o.m || (o.sh === 2 ? 0 : events.pose));
      }
      updateDetail(dt);
      for (let i = floatTexts.length - 1; i >= 0; i--) {
        const f = floatTexts[i], age = now - f.t0;
        f.s.position.set(P.x, 3.2 + age * 1.2, P.z);
        f.s.material.opacity = Math.max(0, 1 - Math.max(0, age - 1.2) / 0.8);
        if (age > 2) { scene.remove(f.s); f.s.material.map.dispose(); f.s.material.dispose(); floatTexts.splice(i, 1); }
      }
      if (tapMark && tapMark.userData.t > 0) {
        if (target && target === tapMark.userData.tgt) {
          // unterwegs: Marker bleibt am Ziel und pulsiert sanft
          const pu = Math.sin(U.uTime.value * 5);
          tapMark.material.opacity = 0.75 + 0.2 * pu;
          tapMark.scale.setScalar(1.05 + 0.12 * pu);
        } else {
          // angekommen (oder anderes Ziel): ausblenden
          tapMark.userData.t -= dt * 2.5;
          tapMark.material.opacity = Math.max(0, tapMark.userData.t) * 0.9;
          tapMark.scale.setScalar(1.1 + (1 - tapMark.userData.t) * 0.6);
        }
      }
      maybeSend(now);
      // Erdbeben & Co.: Kamera wackelt (nur für dieses Bild)
      const sh = events.shake;
      if (sh > 0.002) {
        const t = U.uTime.value;
        _sh.set((Math.sin(t * 47) + Math.sin(t * 29.3)) * sh * 0.5, (Math.sin(t * 53.1) + Math.sin(t * 23.7)) * sh * 0.35, (Math.sin(t * 41.3) + Math.sin(t * 31.1)) * sh * 0.5);
        camera.position.add(_sh);
        camera.rotateZ(Math.sin(t * 37) * sh * 0.04);
        draw(dt);
        camera.position.sub(_sh);
        camera.rotateZ(-Math.sin(t * 37) * sh * 0.04);
      } else draw(dt);
      checkBlack();
    }
    // Leistung beobachten: bei Ruckeln Auflösung senken
    fpsT += elapsed; fpsN++;
    if (fpsT > 2) {
      const fps = fpsN / fpsT;
      fpsT = 0; fpsN = 0;
      watchSpeed(fps);
    }
  }
  requestAnimationFrame(frame);

  // ---------------------------------------------------------------- öffentliche Schnittstelle
  return {
    quality,
    setMe(m) { me = m; ensureHero(); },
    /** Steuerung der Sitzung: 'tap' (Ziel antippen) oder 'stick' (Joystick); on = gerade spielbar (kein Fenster darüber) */
    setControl(kind, on = true) {
      const next = kind === 'stick' ? 'stick' : 'tap';
      if (next !== control) { control = next; target = null; letGo(); }
      stickOn = on && control === 'stick';
      stick?.show(stickOn);
      if (!stickOn) letGo();
    },
    /** Server ohne Kurse: Position wieder dicht senden */
    setDense(on) { reporter.dense = !!on; },
    /** letzte Meldung ging verloren → noch einmal senden */
    resend() { reporter.reset(); },
    /** Szene setzen; neuer Schlüssel → Übergang in den nächsten Raum */
    setScene(d) {
      incoming = d;
      if (!host && (!me || !me.avatar)) return;
      if (!host) ensureHero();
      if (transitioning) return; // der Übergang nimmt den neuesten Stand
      if (!room) { roomKey = d.key; transitionTo(d); return; }
      if (d.key === roomKey) { if (d.step != null && desc && d.step !== desc.step) restep(d); desc = d; applyState(d); return; }
      if (host) { roomKey = d.key; transitionTo(d); return; }
      // nächste Aufgabe (live: der Server schaltet nach dem Countdown weiter; eigenes Tempo: das Handy) → Start im Gang
      roomKey = d.key;
      swapTo(d);
    },
    /** Mehrfachauswahl/Ranking: lokale Auswahl (für das HUD) */
    get localSel() { return room && room.isMulti ? [...sel] : room && room.isRank ? order.slice() : room && room.isCarry ? where.slice() : []; },
    /** Trage-Raum: Karte über dem Kopf (−1 = keine) und ob alles liegt */
    get localCarry() { return { held: room?.isCarry ? held : -1, done: !!room?.isCarry && carryDone() }; },
    get localDirty() { return room && room.isMulti ? sel.size > 0 && [...sel].sort().join(',') !== sentSig : room && room.isRank ? order.length > 0 && order.join(',') !== sentSig : room && room.isCarry ? localTouched && where.join() !== sentSig : false; },
    submitLocal, resetLocal,
    emoji,
    setPlayers,
    /** Wortwolke: eingeworfenes Wort fliegt als Rune von der Figur in den Brunnen */
    throwWord() { if (room && room.well) { room.well.splash(P.x, P.z, hero ? hero.height : 2); emote(9); } },
    /** Schilde: freie im Raum (key = Raum) und der eigene Stand { has, active } */
    setShields(key, list) { if (!key) return; shieldLists.set(key, list || []); if (key === roomKey) pickups.set(list || []); },
    setMyShield(st) { const n = { has: !!(st && st.has), active: !!(st && st.active) }; claiming = null; if (n.has !== myShield.has || n.active !== myShield.active) { myShield = n; paintShield(); } },
    /** Ereignis vom Server ({ kind, at, until, seed } oder null) */
    setEvent(e) { events.set(e || null); },
    emote,
    walkToGate,
    routeToGate(key,i) {
      if (desc?.key !== key || roomKey !== key || !room?.targets[i] || desc.state?.locked || !desc.state?.canChoose) return false;
      walkToGate(i);
      return true;
    },
    /** Antwort wurde nicht angenommen → Runenkreise wieder freigeben */
    clearChoice() { choiceSent = -1; stoneBlock = -1; progress = 0; progressGate = -1; estSent = false; estLast = null; if (room && room.track) room.track.lock(null); if (desc) applyState(desc); },
    get debug() { return { reaction:room?.reaction, plan: room?.plan, ev: events.kind, P: { ...P }, target, transitioning, roomKey, control, yawTarget, view, stick: stick?.value || null, playDelay, keys: [...keys], cam: camera.position.toArray(), look: camLook.toArray(), calls: renderer.info.render.calls, tris: renderer.info.render.triangles, yaw }; },
    show() { if (visible) return; visible = true; wrap.hidden = false; resize(); },
    get roomKey() { return roomKey; },
    /** nur zum Testen: Szene ansehen */
    get debugScene() { return scene; },
    get debugGL() { return { renderer, camera, room }; },
    get debugPost() { return post; },
    /** nur zum Testen: Stand der Notfall-Mechanik */
    get debugSafety() { return { quality, post: !!post, room: !!room, buildFails, ctxLost, blackN, lastPx }; },
    /** nur zum Testen: Raum-Aufbau scheitern lassen (n Versuche) */
    debugFailBuild(n = 1) { failNext = n; },
    /** nur zum Testen: Figur zu einem Punkt laufen lassen */
    debugWalk(x, z) { target = { x, z }; },
    debugTargets() { return room && room.targets ? room.targets.map((t) => ({ x: +t.x.toFixed(2), z: +t.z.toFixed(2), r: t.r })) : []; },
    /** nur zum Testen: Blickrichtung (Bogenmaß) setzen */
    debugLook(y) { if (y != null) yawTarget = y; },
    /** nur zum Testen: n Bilder rechnen + zeichnen und die CPU-Zeit messen */
    /** Debug: wo die anderen Figuren gerade gezeichnet werden (zum Messen, wie flüssig sie laufen) */
    debugPeers() { return [...others].map(([id, o]) => ({ id, x: +o.x.toFixed(3), z: +o.z.toFixed(3), buf: o.track.buf.length, m: o.m, label: !!o.hero.label?.visible, near: !!o.near })); },
    debugPerf(n = 30) {
      const t0 = performance.now();
      for (let i = 0; i < n; i++) {
        const dt = 1 / 60, now = performance.now() / 1000;
        U.uTime.value += dt;
        if (!host) { movePlayer(dt, now); checkRunes(dt); }
        updateCamera(dt); room.update(dt, U.uTime.value, camera);
        updateDetail(i === 0 ? 1 : dt);
        for (const o of others.values()) o.hero.update(dt, o.speed, o.m);
        updatePassages(); updateEmojis(now);
        draw(dt);
      }
      const gl = renderer.getContext(); gl.finish();
      return { post: !!post, msPerFrame: +((performance.now() - t0) / n).toFixed(2), calls: renderer.info.render.calls, tris: renderer.info.render.triangles, others: others.size, geos: renderer.info.memory.geometries, tex: renderer.info.memory.textures, quality };
    },
    /** nur zum Testen (?w3debug): Spiellogik n Schritte à 50 ms ohne Rendern weiterrechnen */
    debugStep(n = 20) {
      for (let i = 0; i < n; i++) { const now = performance.now() / 1000; movePlayer(0.05, now); checkRunes(0.05); updatePassages(); updateCamera(0.05); }
      return { x: P.x, z: P.z, target, choiceSent, roomKey, gatesOpen: room && room.targets ? room.targets.map((g) => !!g.isOpen) : [] };
    },
    hide() { visible = false; wrap.hidden = true; letGo(); },
    destroy() {
      running = false;
      window.removeEventListener('resize', resize);
      window.removeEventListener('keydown', kd);
      window.removeEventListener('keyup', ku);
      window.removeEventListener('blur', letGo);
      document.removeEventListener('visibilitychange', onHide);
      if (ro) ro.disconnect();
      events.dispose(); pickups.dispose(); if (post) post.dispose();
      if (room) { scene.remove(room.group); room.dispose(); }
      for (const o of others.values()) o.hero.dispose();
      if (hero) hero.dispose();
      renderer.dispose();
      wrap.remove();
    },
  };
}
