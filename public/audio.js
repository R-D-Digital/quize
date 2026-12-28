/*
 * QuizE – Musik & Soundeffekte für Beamer und Spielergeräte
 * Alle Stücke sind eigene Kompositionen und werden live per Web Audio erzeugt:
 * keine Audiodateien, keine Lizenzfragen, keine externen Server, funktioniert offline.
 * Lobby- und Quizmusik sind standardmäßig aus. Minispiele haben einen eigenen Musikschalter.
 */
'use strict';

const LOBBY_TRACKS = [['funk', 'Quizfunk', 'federnd'], ['sunny', 'Sonnenschein', 'fröhlich'], ['chill', 'Chillig', 'entspannt']];

const BIOME_TRACKS = {
  wald:'Sonnenwald', herbst:'Herbsthain', frost:'Frostgipfel', glut:'Glutschlucht',
  wueste:'Wüstenruinen', moor:'Pilzmoor', kristall:'Kristallgrotte', kueste:'Smaragdküste'
};

function createAudio(player=false) {
  const storageKey=player?'ms:playerAudio':'ms:audio';
  const settings=Object.assign({music:false, sfx:!player, ambience:false, muted:false, volume:player ? 0.42:.6, lobby:'funk'},store.get(storageKey,{}));
  settings.arcadeMusic ??= store.get(storageKey,{})?.music ?? true;
  let ctx = null, master, drumBus, bassWave, musicBus, focus, echo, sfxBus, revIn, noise;
  let track = null, trackName = null, timer = null, step = 0, nextTime = 0, previewTimer = 0;

  // ---------------------------------------------------------------- Grundlagen
  const PC = { C: 0, 'C#': 1, Db: 1, D: 2, 'D#': 3, Eb: 3, E: 4, F: 5, 'F#': 6, Gb: 6, G: 7, 'G#': 8, Ab: 8, A: 9, 'A#': 10, Bb: 10, B: 11 };
  const midi = (n) => { if (typeof n === 'number') return n; const m = /^([A-G][#b]?)(-?\d)$/.exec(n); return PC[m[1]] + (Number(m[2]) + 1) * 12; };
  const hz = (n) => 440 * Math.pow(2, (midi(n) - 69) / 12);

  function ensure() {
    if (closed) return null;
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      try { ctx = new AC(); } catch { return null; }
      ctx.onstatechange=()=>{ if (ctx.state==='running') wake(); };
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -16; comp.ratio.value = 3; comp.attack.value = 0.01; comp.release.value = 0.2;
      master = ctx.createGain();
      master.gain.value=0; master.connect(comp); comp.connect(ctx.destination);
      sfxBus = ctx.createGain(); sfxBus.connect(master);
      // Hall: erzeugte Impulsantwort (kein Download nötig)
      const rev = ctx.createConvolver();
      const len = Math.floor(ctx.sampleRate * 2.2);
      const ir = ctx.createBuffer(2, len, ctx.sampleRate);
      for (let c = 0; c < 2; c++) { const d = ir.getChannelData(c); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3.2); }
      rev.buffer = ir;
      revIn = ctx.createGain(); revIn.gain.value = 0.22;
      revIn.connect(rev); rev.connect(sfxBus);
      noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
      const d = noise.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      applyVolume();
    }
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    return ctx;
  }
  function applyVolume() {
    if (!ctx) return;
    master.gain.setTargetAtTime(quiet()?0:settings.volume * settings.volume * 0.9, ctx.currentTime, 0.009);
    sfxBus.gain.setTargetAtTime(settings.sfx ? 1 : 0, ctx.currentTime, 0.05);
  }
  // Ton erst nach einer Interaktion erlaubt → beim ersten Klick/Tastendruck freischalten
  const unlock = () => {
    if (!quiet() && (settings.sfx || settings.music || (!player && settings.arcadeMusic) || settings.ambience || preview) && ctx?.state!=='running') ensure();
  };
  document.addEventListener('visibilitychange',wake);
  document.addEventListener('pointerdown', unlock, true);
  document.addEventListener('keydown', unlock, true);

  // ---------------------------------------------------------------- Instrumente
  /** Ausgang mit optionalem Hall-Anteil */
  function out(bus, send) {
    const g = ctx.createGain();
    g.connect(bus);
    if (send && bus===musicBus) {
      const tap=ctx.createGain(); tap.gain.value=send*.38;
      g.connect(tap).connect(echo);
    }
    if (send && bus===sfxBus) { const s = ctx.createGain(); s.gain.value = send; g.connect(s); s.connect(revIn); }
    return g;
  }
  function partial(dest, t, f, decay, gain, { type = 'sine', attack = 0.003 } = {}) {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type; o.frequency.value = f;
    o.connect(g); g.connect(dest);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
    o.start(t); o.stop(t + attack + decay + 0.05);
  }
  /** Marimba/Glockenspiel-artige Melodiestimme: warm, rund, freundlich */
  function mallet(bus, t, n, dur, gain = 0.2, send = 0.35) {
    const f = hz(n), o = out(bus, send), d = Math.min(1.1, 0.35 + dur * 0.6);
    partial(o, t, f, d, gain);
    partial(o, t, f * 2, d * 0.5, gain * 0.22);
    partial(o, t, f * 3.98, 0.09, gain * 0.16); // kurzer "Holz"-Anschlag
  }
  /** Weiche E-Piano-Akkorde */
  function keys(bus, t, notes, dur, gain = 0.045, send = 0.4) {
    const o = out(bus, send);
    for (const n of notes) {
      const f = hz(n);
      for (const [mul, type, g, det] of [[1, 'sine', 1, 0], [1, 'triangle', 0.35, 6], [2, 'sine', 0.18, 0]]) {
        const osc = ctx.createOscillator(), gg = ctx.createGain();
        osc.type = type; osc.frequency.value = f * mul; osc.detune.value = det;
        osc.connect(gg); gg.connect(o);
        gg.gain.setValueAtTime(0.0001, t);
        gg.gain.exponentialRampToValueAtTime(gain * g, t + 0.012);
        gg.gain.exponentialRampToValueAtTime(gain * g * 0.35, t + 0.35);
        gg.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.25);
        osc.start(t); osc.stop(t + dur + 0.3);
      }
    }
  }
  // Grundton plus gezielt dosierte Obertöne für kleine Lautsprecher.
  function bass(bus, t, n, dur, gain = 0.2) {
    bassWave ??= ctx.createPeriodicWave(new Float32Array(7), new Float32Array([0,1,.48,.32,.11,.08,.04]));
    const osc=ctx.createOscillator(), g=ctx.createGain(), f=hz(n);
    osc.setPeriodicWave(bassWave);
    osc.frequency.setValueAtTime(f*1.04,t);
    osc.frequency.exponentialRampToValueAtTime(f,t+.025);
    osc.connect(g).connect(bus);
    g.gain.setValueAtTime(0,t);
    g.gain.linearRampToValueAtTime(gain*1.65,t+.012);
    g.gain.exponentialRampToValueAtTime(gain*.96,t+dur*.78);
    g.gain.exponentialRampToValueAtTime(.0001,t+dur+.035);
    osc.start(t); osc.stop(t+dur+.04);
  }

  // Kurzer, zweistimmiger Synth mit weichem Tonansatz und bewegtem Filter.
  function lead(t,n,dur,level,bright=false) {
    const f=hz(n), filter=ctx.createBiquadFilter(), env=ctx.createGain();
    filter.Q.value=1.6;
    filter.frequency.setValueAtTime(f*(bright?6:3.6),t);
    filter.frequency.exponentialRampToValueAtTime(f*1.25,t+dur*.7);
    filter.connect(env).connect(out(musicBus,.47));
    env.gain.setValueAtTime(0,t);
    env.gain.linearRampToValueAtTime(level,t+.009);
    env.gain.exponentialRampToValueAtTime(level*.54,t+dur*.65);
    env.gain.exponentialRampToValueAtTime(.0001,t+dur+.085);
    for(const detune of [-6,6]) {
      const o=ctx.createOscillator();
      o.type=detune<0?'triangle':'sawtooth';
      o.detune.value=detune;
      o.frequency.setValueAtTime(f*.965,t);
      o.frequency.exponentialRampToValueAtTime(f,t+.028);
      o.connect(filter); o.start(t); o.stop(t+dur+.09);
    }
  }
  function strum(t,notes,dur,level) {
    const dest=out(musicBus,.32);
    notes.forEach((n,j)=>{
      const start=t+j*.006;
      partial(dest,start,hz(n),dur,level,{type:'triangle',attack:.008});
      partial(dest,start,hz(n)*2.006,dur*.45,level*.29);
    });
  }
  /** Staccato-Streicher-artiger Puls (Quiz) */
  function pulse(bus, t, n, dur, gain = 0.05) {
    const o = ctx.createOscillator(), lp = ctx.createBiquadFilter(), g = ctx.createGain();
    o.type = 'sawtooth'; o.frequency.value = hz(n);
    lp.type = 'lowpass'; lp.frequency.setValueAtTime(2400, t); lp.frequency.exponentialRampToValueAtTime(700, t + dur);
    o.connect(lp); lp.connect(g); g.connect(out(bus, 0.15));
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(gain, t + 0.006); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.start(t); o.stop(t + dur + 0.05);
  }
  function kick(bus, t, gain = 0.6) {
    const o = ctx.createOscillator(), g = ctx.createGain();
    // Der Kick bleibt mittig. Bass und Akkorde machen kurz Platz.
    const dest=bus===musicBus ? drumBus : bus;
    if (bus===musicBus) {
      bus.gain.setValueAtTime(1,t);
      bus.gain.linearRampToValueAtTime(.49,t+.012);
      bus.gain.exponentialRampToValueAtTime(1,t+.145);
    }
    o.frequency.setValueAtTime(176,t);
    o.frequency.exponentialRampToValueAtTime(68,t+.032);
    o.frequency.exponentialRampToValueAtTime(49,t+.14);
    o.connect(g).connect(dest);
    g.gain.setValueAtTime(0,t);
    g.gain.linearRampToValueAtTime(gain,t+.003);
    g.gain.exponentialRampToValueAtTime(gain*.48,t+.085);
    g.gain.exponentialRampToValueAtTime(.0001,t+.29);
    o.start(t); o.stop(t+.3);
    partial(dest,t,154,.145,gain*.23,{type:'triangle'});
    noiseHit(dest,t,{hp:1300,lp:5200,dur:.032,gain:gain*.19});
  }
  function noiseHit(bus, t, { dur = 0.05, gain = 0.05, hp = 7000, lp = 16000, send = 0 } = {}) {
    const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), f2 = ctx.createBiquadFilter(), g = ctx.createGain();
    s.buffer = noise; f.type = 'highpass'; f.frequency.value = hp; f2.type = 'lowpass'; f2.frequency.value = lp;
    s.connect(f); f.connect(f2); f2.connect(g); g.connect(out(bus, send));
    g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.start(t, Math.random() * 0.5); s.stop(t + dur + 0.02);
  }
  const hat = (bus, t, gain = 0.035, open = false) => noiseHit(bus, t, { dur: open ? 0.24 : 0.064, gain, hp: 6450, lp: 12400 });
  const shaker = (bus, t, gain = 0.018) => noiseHit(bus, t, { dur: 0.05, gain, hp: 5500, lp: 11000 });
  const snare = (bus, t, gain = 0.12) => { noiseHit(bus, t, { dur: 0.24, gain: gain*1.36, hp: 1000, lp: 9800, send: 0.2 }); partial(bus, t, 199, 0.19, gain * 1.12, { type: 'triangle' }); };
  const clap = (bus, t, gain = 0.06) => { [0, 0.011, 0.023].forEach((d) => noiseHit(bus, t + d, { dur: d>.02 ? .32 : .075, gain: gain*1.65, hp: 920, lp: 7200, send: 0.25 })); };
  const rim = (bus, t, gain = 0.07) => { partial(bus, t, 1700, 0.03, gain, { type: 'square' }); partial(bus, t, 820, 0.04, gain * 0.6); };
  const wood = (bus, t, gain = 0.09, hi = true) => { partial(bus, t, hi ? 1250 : 940, 0.06, gain); partial(bus, t, hi ? 2900 : 2200, 0.025, gain * 0.35); };

  // ---------------------------------------------------------------- Stücke (eigene Kompositionen)
  // Notation: [Sechzehntel im Takt, Ton, Länge in Sechzehnteln]
  const C = { C: ['E4', 'G4', 'C5'], Am: ['E4', 'A4', 'C5'], Dm: ['F4', 'A4', 'D5'], G: ['D4', 'G4', 'B4'], F: ['F4', 'A4', 'C5'], Em: ['E4', 'G4', 'B4'], G7: ['D4', 'F4', 'B4'] };
  const ROOT = { C: 'C2', Am: 'A1', Dm: 'D2', G: 'G1', F: 'F1', Em: 'E2', G7: 'G1' };

  /** "Sonnenschein": fröhliche Lobby, C-Dur, Form A A' B A'' (16 Takte) */
  const SUNNY = {
    bpm: 112, level:.59,
    chords: ['C', 'Am', 'Dm', 'G', 'C', 'Am', 'Dm', 'C', 'F', 'G', 'Em', 'Am', 'Dm', 'G', 'C', 'G7'],
    melody: [
      [[0, 'G4', 2], [2, 'C5', 2], [4, 'E5', 4], [8, 'D5', 2], [10, 'C5', 2], [12, 'E5', 4]],
      [[0, 'A4', 2], [2, 'C5', 2], [4, 'E5', 4], [8, 'D5', 2], [10, 'C5', 2], [12, 'A4', 4]],
      [[0, 'F4', 2], [2, 'A4', 2], [4, 'D5', 4], [8, 'F5', 2], [10, 'E5', 2], [12, 'D5', 2], [14, 'C5', 2]],
      [[0, 'B4', 3], [3, 'C5', 1], [4, 'D5', 4], [8, 'G4', 6]],
      [[0, 'G4', 2], [2, 'C5', 2], [4, 'E5', 4], [8, 'D5', 2], [10, 'C5', 2], [12, 'G5', 4]],
      [[0, 'A5', 2], [2, 'G5', 2], [4, 'E5', 4], [8, 'D5', 2], [10, 'C5', 2], [12, 'A4', 4]],
      [[0, 'F5', 2], [2, 'E5', 2], [4, 'D5', 2], [6, 'C5', 2], [8, 'B4', 2], [10, 'D5', 2], [12, 'G5', 4]],
      [[0, 'E5', 4], [4, 'C5', 2], [6, 'G4', 2], [8, 'C5', 6]],
      [[0, 'A5', 3], [3, 'G5', 1], [4, 'F5', 4], [8, 'C5', 2], [10, 'F5', 2], [12, 'A5', 4]],
      [[0, 'B5', 3], [3, 'A5', 1], [4, 'G5', 4], [8, 'D5', 2], [10, 'G5', 2], [12, 'B5', 4]],
      [[0, 'C6', 4], [4, 'B5', 2], [6, 'G5', 2], [8, 'E5', 4], [12, 'G5', 4]],
      [[0, 'A5', 6], [6, 'E5', 2], [8, 'C5', 2], [10, 'E5', 2], [12, 'A5', 4]],
      [[0, 'F5', 2], [2, 'E5', 2], [4, 'D5', 2], [6, 'F5', 2], [8, 'A5', 4], [12, 'F5', 4]],
      [[0, 'G5', 2], [2, 'F5', 2], [4, 'D5', 2], [6, 'B4', 2], [8, 'D5', 4], [12, 'G5', 2], [14, 'F5', 2]],
      [[0, 'E5', 4], [4, 'G5', 2], [6, 'E5', 2], [8, 'C5', 4], [12, 'D5', 2], [14, 'E5', 2]],
      [[0, 'D5', 2], [2, 'F5', 2], [4, 'G5', 2], [6, 'B5', 2], [8, 'D6', 4]],
    ],
    play(i, t, s) {
      const bar = Math.floor(i / 16) % 16, st = i % 16, ch = this.chords[bar], root = midi(ROOT[ch]);
      // Bass: hüpfend, Grundton – Quinte – Oktave
      const b = { 0: [root, 3], 3: [root, 1], 6: [root + 7, 2], 8: [root + 12, 2], 11: [root, 1], 12: [root + 7, 2], 14: [root + 12, 2] }[st];
      if (b) bass(musicBus, t, b[0], s * b[1]);
      // Akkorde auf den Offbeats (gibt den "Bounce")
      if (st === 2 || st === 6 || st === 10 || st === 14) keys(musicBus, t + s * 0.08, C[ch], s * 1.4);
      for (const [at, n, l] of this.melody[bar]) if (at === st) mallet(musicBus, t, n, s * l);
      // Glitzer im B-Teil
      if (bar >= 8 && bar < 12 && st === 0) mallet(musicBus, t, midi(C[ch][2]) + 12, s * 2, 0.05, 0.6);
      // Schlagzeug
      if (st === 0 || st === 8 || (st === 10 && bar % 2)) kick(musicBus, t, 0.5);
      if (st === 4 || st === 12) clap(musicBus, t);
      if (st % 2 === 0) hat(musicBus, t + (st % 4 === 2 ? s * 0.12 : 0), st % 4 === 2 ? 0.035 : 0.022);
      shaker(musicBus, t + (st % 2 ? s * 0.1 : 0));
      if (bar === 15 && st >= 12) snare(musicBus, t, 0.05 + (st - 12) * 0.02); // Überleitung
    },
  };

  /** "Chillig": entspannte Lo-Fi-Lobby, D-Dur, Jazz-Akkorde, Swing (8 Takte) */
  const CH = { D: ['F#4', 'A4', 'C#5', 'E5'], Bm: ['F#4', 'A4', 'B4', 'D5'], G: ['F#4', 'G4', 'B4', 'D5'], A: ['E4', 'G4', 'C#5', 'E5'] };
  const CROOT = { D: 'D2', Bm: 'B1', G: 'G1', A: 'A1' };
  const CHILL = {
    bpm: 84, level:.89,
    chords: ['D', 'Bm', 'G', 'A', 'D', 'Bm', 'G', 'A'],
    melody: [
      [[4, 'F#5', 4], [8, 'E5', 2], [10, 'D5', 2], [12, 'A4', 4]],
      [[2, 'B4', 2], [4, 'D5', 4], [8, 'F#5', 6]],
      [[0, 'G5', 4], [4, 'F#5', 2], [6, 'E5', 2], [8, 'D5', 4], [12, 'B4', 4]],
      [[0, 'C#5', 4], [4, 'E5', 2], [6, 'A5', 6], [12, 'G5', 4]],
      [[4, 'A5', 4], [8, 'F#5', 2], [10, 'E5', 2], [12, 'D5', 4]],
      [[2, 'F#5', 2], [4, 'E5', 2], [6, 'D5', 2], [8, 'B4', 8]],
      [[0, 'B4', 2], [2, 'D5', 2], [4, 'G5', 4], [8, 'F#5', 4], [12, 'E5', 4]],
      [[0, 'E5', 6], [6, 'C#5', 2], [8, 'A4', 8]],
    ],
    play(i, t, s) {
      const bar = Math.floor(i / 16) % 8, st = i % 16, ch = this.chords[bar], root = midi(CROOT[ch]);
      const sw = st % 4 === 2 ? s * 0.22 : 0; // Swing auf den Achtel-Offbeats
      if (st === 0) keys(musicBus, t, CH[ch], s * 7, 0.04, 0.55);
      if (st === 8) keys(musicBus, t + sw, CH[ch], s * 6, 0.03, 0.55);
      if (st === 0) bass(musicBus, t, root, s * 5, 0.18);
      if (st === 7) bass(musicBus, t + s * 0.2, root + 7, s * 2, 0.12);
      if (st === 10) bass(musicBus, t + sw, root + 12, s * 3, 0.14);
      for (const [at, n, l] of this.melody[bar]) if (at === st) mallet(musicBus, t + (at % 4 === 2 ? s * 0.22 : 0), n, s * l, 0.15, 0.5);
      if (st === 0 || st === 10) kick(musicBus, t + (st === 10 ? sw : 0), 0.42);
      if (st === 4 || st === 12) rim(musicBus, t, 0.05);
      if (st % 2 === 0) hat(musicBus, t + sw, st % 4 === 2 ? 0.02 : 0.03);
    },
  };

  // „Quizfunk“ – 120 BPM. Ein Viertel dauert genau eine halbe Sekunde.
  // Der letzte Takt führt zurück zum ersten. Die Uhr und Hallfahnen laufen durch.
  const changes = [
    [38, 53,57,60,64], [43, 53,59,62,64], [36, 52,55,59,62], [33, 52,55,58,61],
    [38, 53,57,60,64], [34, 53,57,60,62], [43, 53,55,58,62], [33, 52,55,57,61]
  ];
  // Auftakt, Antwort und kurze Pausen für die rhythmischen Akkorde.
  const hooks = [
    {0:69,3:72,6:74,10:77,13:76}, {2:74,5:71,8:67,14:69},
    {0:72,3:76,6:79,11:76,14:74}, {2:73,6:69,12:64,14:67},
    {0:69,3:72,6:74,9:77,12:81}, {2:77,5:74,8:72,14:69},
    {0:70,3:74,6:77,10:74,13:70}, {0:69,6:67,10:64,14:73}
  ];
  // Lobby in F-Dur. Die letzten zwei Schläge bereiten den Neustart vor.
  const lobbyChanges=[
    [41,53,57,60,64], [36,52,55,60,62], [38,53,57,60,64], [34,53,57,60,62],
    [41,53,57,60,64], [33,52,55,57,60], [43,53,55,58,62], [36,52,55,58,62]
  ];
  const lobbyHooks=[
    {0:72,3:69,6:72,10:77,12:76,14:72}, {2:67,5:69,8:72,11:74},
    {0:69,3:65,6:69,10:74,12:72,14:69}, {2:65,6:70,9:69,14:67},
    {0:69,3:72,6:77,10:81,14:79}, {0:76,5:72,8:69,14:72},
    {0:74,3:70,6:67,10:65,14:67}, {0:64,4:67,7:70,10:74,14:76}
  ];
  // Acht Takte pro Stück. Die Zahlen in den Melodien sind MIDI-Noten,
  // die Schlüssel die Sechzehntel im Takt. Der Basston steht jeweils vorn.
  const harmony = {
    Dm:changes[0], G:changes[1], C:changes[2], A7:changes[7], Bb:changes[5], Gm:changes[6],
    F:lobbyChanges[0], Am:lobbyChanges[5], C7:lobbyChanges[7],
    Eb:[39, 51,55,58,62], D:[38, 50,57,62,66], E7:[40, 52,56,59,62],
    Em:[40, 52,55,59,62], Bm:[35, 54,57,59,62], A:[33, 52,57,61,64]
  };
  const songs = {
    wald:{
      chords:['C','G','Am','F','C','Em','F','G'],
      melody:[
        {0:67,3:72,6:76,10:74,12:72},{2:71,6:67,9:69,14:71},
        {0:72,3:76,6:81,11:76},{0:77,4:76,7:72,14:69},
        {0:67,3:72,6:76,10:79,13:76},{2:71,6:76,10:74},
        {0:72,3:69,6:65,10:69,12:72},{2:74,6:71,10:69,14:67}
      ]
    },
    herbst:{
      chords:['F','Am','Bb','C7','Dm','Am','Gm','C7'],
      melody:[
        {0:69,2:72,5:69,8:65,14:67},{0:69,5:64,8:60},
        {2:62,5:65,8:70,11:69},{0:67,6:64,12:67,14:70},
        {0:69,2:74,5:72,8:69,14:65},{0:64,5:69,8:72},
        {2:70,5:69,8:67,11:62},{0:64,6:67,10:70,14:67}
      ]
    },
    frost:{
      chords:['Bm','G','D','A','Bm','Em','G','A'],
      melody:[
        {0:78,6:74,11:81},{2:79,8:74},{0:76,4:78,10:81},{2:76,8:73,14:69},
        {0:78,6:83,11:81},{2:79,8:76,13:74},{0:71,4:74,10:79},{2:76,8:73,14:76}
      ]
    },
    glut:{
      chords:['Dm','Eb','Dm','A7','Bb','Gm','Eb','A7'],
      melody:[
        {0:62,3:62,6:69,7:65,12:62},{0:63,3:63,6:70,10:67},
        {0:65,3:62,6:69,7:74,12:69},{0:64,3:61,6:57,14:61},
        {0:62,3:62,6:70,7:65,12:62},{0:67,3:67,6:74,10:70},
        {0:70,3:67,6:63,7:62,12:63},{0:64,3:67,6:69,10:64,14:61}
      ]
    },
    wueste:{
      chords:['D','Eb','Gm','D','Bb','Eb','Gm','D'],
      melody:[
        {0:62,2:63,3:66,6:69,10:70,11:69},{2:67,5:63,8:62,14:63},
        {0:67,2:69,3:70,6:74,10:70},{0:69,3:67,5:66,8:62},
        {0:70,2:69,3:67,6:65,10:62},{2:63,5:67,8:70,14:75},
        {0:74,2:72,3:70,6:67,10:69},{0:66,3:63,5:62,8:57,14:60}
      ]
    },
    moor:{
      chords:['Am','Em','F','E7','Am','Dm','F','E7'],
      melody:[
        {2:64,5:69,9:72,14:71},{0:67,6:64,11:59},
        {2:60,5:65,9:69,14:67},{0:68,6:64,11:62,14:59},
        {2:60,5:64,9:69,14:72},{0:74,6:69,11:65},
        {2:69,5:65,9:60,14:57},{0:59,6:62,11:64,14:68}
      ]
    },
    kristall:{
      chords:['Dm','Bb','F','C','Gm','Bb','C','A7'],
      melody:[
        {0:74,4:81,7:84,12:76},{0:77,7:74,12:69},
        {0:72,4:77,7:81,12:79},{0:76,7:74,12:72},
        {0:70,4:74,7:79,12:81},{0:82,7:77,12:74},
        {0:76,4:79,7:84,12:81},{0:79,7:76,12:73}
      ]
    },
    kueste:{
      chords:['G','C','D','G','Em','Am','D','G'],
      melody:[
        {0:71,3:74,6:79,9:74,14:71},{2:72,6:76,9:79,12:76},
        {0:74,3:78,6:81,9:78,14:76},{2:74,6:71,9:67},
        {0:67,3:71,6:76,9:79,14:76},{2:72,6:69,9:72,12:76},
        {0:78,3:76,6:74,9:69,14:66},{2:67,6:71,9:74,14:79}
      ]
    }
  };
  // Anschlag, Obertöne und Ausklang unterscheiden die Instrumente auch
  // auf kleinen Lautsprechern. Pro Note höchstens vier kurze Stimmen.
  function playTheme(id,t,n,strong) {
    const f=hz(n), o=out(musicBus,id==='kristall' ? .64 : .21);
    const voice=(ratio,duration,level,type='sine',attack=.006)=>
      partial(o,t,f*ratio,duration,level*(strong?1:.86),{type,attack});
    switch (id) {
      case 'wald': // gezupfte Doppelsaiten
        voice(1,.73,.106,'triangle'); voice(1.005,.46,.06);
        voice(2,.29,.05); voice(4,.063,.029); break;
      case 'herbst': // warme Holzstäbe mit tiefem Resonator
        voice(1,.56,.165); voice(.5,.32,.052);
        voice(3.96,.14,.056); voice(5.2,.045,.02); break;
      case 'frost': // luftige Flöte mit gläsernem Anschlag
        voice(1,1.04,.136,'sine',.051); voice(2,.51,.027,'sine',.065);
        voice(3.01,.18,.018); voice(1.006,.83,.038,'sine',.044); break;
      case 'glut': // kurze, raue Bläser
        voice(1,.39,.128,'triangle',.014); voice(2,.28,.056,'triangle');
        voice(.5,.31,.06); voice(3,.165,.029); break;
      case 'wueste': // kurzer Lautenanschlag
        voice(1,.48,.123,'triangle'); voice(2.006,.31,.071);
        voice(3,.17,.047); voice(5,.082,.021); break;
      case 'moor': // schwebendes E-Piano
        voice(1,.78,.149,'sine',.025); voice(1.012,.7,.062,'sine',.016);
        voice(2,.24,.05); voice(3,.12,.028); break;
      case 'kristall': // inharmonische Glocken
        voice(1,1.42,.124); voice(2.012,.84,.042);
        voice(2.71,.32,.021); voice(4.09,.12,.009); break;
      case 'kueste': // Steelpan
        voice(1,.51,.154); voice(2.018,.33,.06);
        voice(3.014,.14,.031); voice(.5,.33,.036); break;
    }
  }
  function themeRhythm(id,beat,t,root) {
    switch (id) {
      case 'wald':
        if (beat===3 || beat===11) wood(musicBus,t,.043,beat===3);
        break;
      case 'herbst':
        if (beat%4===2) shaker(musicBus,t,.057);
        break;
      case 'frost':
        if (beat===0) partial(musicBus,t,hz(root+19),1.82,.047,{attack:.18});
        break;
      case 'glut':
        if ([3,7,10,14].includes(beat)) partial(musicBus,t,beat===7?146:109,.24,.135,{type:'triangle'});
        break;
      case 'wueste':
        if ([0,6,10].includes(beat)) partial(musicBus,t,151,.29,.158);
        if ([3,7,12,14,15].includes(beat)) {
          partial(musicBus,t,373,.11,.08);
          noiseHit(musicBus,t,{hp:1300,lp:5500,dur:.073,gain:.088});
        }
        break;
      case 'moor':
        if (beat===5 || beat===13) partial(musicBus,t,hz(root+24),.32,.072,{attack:.042});
        break;
      case 'kristall':
        if (beat===10) partial(out(musicBus,.47),t,hz(root+31),1.25,.04,{attack:.075});
        break;
      case 'kueste':
        if ([0,3,6,10,12].includes(beat)) wood(musicBus,t,.052,beat<8);
        break;
    }
  }
  // Spiele mit Spielleitung und Teamspiele: Stücke der übrigen Minispiele in eigenem Tempo
  const LEAD={signal:['flash',132],ochs:['hop',118],shell:['puzzle',98],order:['math',138],lava:['hop',126],pizza:['puzzle',144],tug:['flash',150],boat:['math',112],balloon:['dive',92]};
  function groove(i,t,s,left,lobby=false) {
    const beat=i%16, bar=Math.floor(i/16)%8;
    const id=previewBiome || biome;
    const theme=lobby ? null : songs[id];
    const variant=lobby || theme ? 0 : room%3;
    const b=(bar+(variant===1?4:0))%8;
    const [root,...voicing]=theme ? harmony[theme.chords[b]] : (lobby?lobbyChanges:changes)[b];
    const finish=!lobby && left<=5, drive=lobby || left<=12 || (!Number.isFinite(left) && bar>=4);
    const swing=beat%2?s*.105:0;
    const when=t+swing;
    // Vor dem nächsten Refrain kurz aussetzen. Die Quizuhr läuft durch.
    const bridge=lobby && Math.floor(i/128)%3===1 && bar<4;
    if (lobby && bar%4===3 && beat>=12) {
      if (beat===12) strum(t,voicing,.62,.064);
      if (beat!==13) snare(musicBus,t,.052+(beat-12)*.024);
      if (beat===15) bass(musicBus,t,lobbyChanges[(bar+1)%8][0]-1,s,.105);
      return;
    }
    if (beat===0 || beat===8 || beat===6 && bar%2 || drive && !bridge && beat===11 || finish && beat%4===0) kick(musicBus,t,.46);
    if (beat===4 || beat===12) {
      snare(musicBus,t+.008,.095);
      if (drive) clap(musicBus,t+.012,.044);
    }
    if (beat%2===0) hat(musicBus,t,beat%4 ? 0.061:.027,drive && beat===14);
    else if (drive && !bridge) shaker(musicBus,when,.029);
    if (beat===7 || beat===15 && bar%2) rim(musicBus,when,.026);
    const low={0:0,3:12,6:7,8:0,10:12,13:7,15:12}[beat];
    if (low!=null && (!bridge || beat%4===0) && (beat!==15 || bar%2)) bass(musicBus,when,root+low,s*(beat%8===0?2.85:1.55),.112);
    if ([2,9,14].includes(beat) || drive && beat===6) {
      strum(when,voicing,beat===9 ? .62:.39,lobby ? .064:.047);
    }
    if (theme) themeRhythm(id,beat,when,root);
    const note=(theme ? theme.melody : lobby ? lobbyHooks : hooks)[b][beat];
    if (note && (drive || bar%2===0 || beat<9)) {
      if (theme) playTheme(id,when,note,beat%4===0);
      else if (variant===2) mallet(musicBus,when,note,.32,.115,.16);
      else if (bridge) mallet(musicBus,when,note-12,.52,.16,.55);
      else lead(when,note,s*(beat%3===0 ? 2.45:1.55),lobby ? .099:.073,lobby);
    }
    if (drive && !bridge && beat%4===2) pulse(musicBus,t,voicing[(beat-2)/4]+12,.124,.026);
    if (finish && beat%2===0) {
      partial(musicBus,t,hz(voicing[beat/2%4]+12),.11,.056);
      if (left<=1.05) snare(musicBus,t,.035+.055*(1-left));
    }
  }
  const QUIZ={bpm:120,level:.71,play:groove};
  const FUNK={bpm:120,level:.8,play:(i,t,s)=>groove(i,t,s,Infinity,true)};
  const TRACKS={sunny:SUNNY,chill:CHILL,funk:FUNK,quiz:QUIZ};

  // Achtelmelodien über vier Takte. 0 steht für eine Pause.
  // Die Wellen werden schneller, die Begleitung hält den Grundpuls.
  const scores = {
    puzzle: { bpm:112, roots:[36,33,41,43], tune:[
      64,0,67,0,72,71,0,67, 69,0,64,67,0,64,0,0,
      65,69,0,72,0,69,67,0, 62,0,67,71,0,69,67,0] },
    flash: { bpm:144, roots:[41,38,34,36], tune:[
      77,81,0,84,81,77,0,72, 74,77,81,0,86,81,77,0,
      82,0,77,74,77,82,0,86, 84,79,76,0,72,76,79,0] },
    math: { bpm:128, roots:[36,41,38,43], tune:[
      64,67,0,72,71,0,67,64, 65,0,69,72,0,69,67,0,
      62,65,69,0,72,69,65,62, 67,0,71,74,0,71,67,0] },
    hop: { bpm:140, roots:[38,35,43,45], tune:[
      74,0,78,81,0,78,76,74, 71,74,0,78,81,0,78,0,
      79,0,78,74,71,74,79,83, 81,0,76,73,0,76,81,0] },
    dive: { bpm:80, roots:[38,34,41,36], tune:[
      69,0,0,72,76,0,74,0, 65,0,69,0,72,0,0,69,
      72,0,0,69,67,0,65,0, 64,0,67,0,74,0,0,72] },
    orbit: { bpm:160, roots:[40,36,43,38], tune:[
      76,71,79,71,83,0,79,0, 72,67,76,67,79,0,76,74,
      71,67,74,67,79,83,86,0, 81,78,74,69,78,0,74,0] }
  };
  // Antwortphrasen ab Takt fünf, jeweils über dieselben vier Akkorde.
  const answers={
    puzzle:[72,0,76,0,74,72,0,67, 69,72,0,76,0,72,69,0,
            69,0,65,0,67,69,0,72, 71,0,74,0,67,0,62,0],
    flash:[69,0,72,77,0,76,72,69, 65,69,0,72,74,0,72,69,
           70,0,74,77,0,74,72,70, 67,72,0,76,74,0,72,0],
    math: [72,0,67,0,64,67,69,0, 72,69,0,65,0,67,69,0,
           74,0,72,69,0,65,69,0, 71,74,0,79,0,74,71,0],
    hop:  [78,0,74,0,69,74,76,0, 78,0,81,83,0,81,78,74,
           71,0,74,79,0,78,74,0, 73,76,0,81,0,76,73,0],
    dive: [74,0,69,0,65,69,0,72, 70,0,0,65,62,0,65,0,
           69,0,72,0,77,76,0,72, 67,0,64,0,67,72,0,0],
    orbit:[71,0,76,79,0,83,79,76, 67,0,72,76,0,79,76,72,
           74,0,71,74,79,0,83,0, 81,0,78,74,0,69,74,0]
  };
  const thirds={puzzle:[4,3,4,4],flash:[4,3,4,4],math:[4,4,3,4],hop:[4,3,4,4],dive:[3,4,4,4],orbit:[3,4,4,4]};
  const levels={puzzle:.88,flash:.84,math:.92,hop:.98,dive:.94,orbit:.78};
  for (const [kind,score] of Object.entries(scores)) {
    TRACKS['arcade-'+kind] = {bpm:score.bpm,level:levels[kind],play(i,t,s,left) {
      if (left<=.06) return;
      const bar=Math.floor(i/16)%4, beat=i%16, root=score.roots[bar];
      const section=Math.floor(i/64), bus=musicBus;
      const n=(section%2 ? answers[kind] : score.tune)[(i>>1)%32];
      const chord=[root+12+thirds[kind][bar],root+19,root+26];
      const last=left<=s*32, lift=section>0 || last;
      const off=beat%4===2, back=beat%8===4;
      if (kind==='puzzle'){
        const when=t+(off?s*.13:0);
        if(beat%8===0) kick(bus,t,.34);
        if([0,7,10].includes(beat)) bass(bus,t,root+(beat===7?7:0),s*(beat?2:4),.12);
        if(back) { rim(bus,t,.046); if(section%3!==2) clap(bus,t,.056); }
        if(beat===2 || beat===9) strum(when,chord,.84,.062);
        if(off) shaker(bus,when,.052);
        if(n && beat%2===0){
          if(section%3===1) lead(when,n,s*1.72,.068);
          else mallet(bus,when,n,.58,.14,.53);
        }
      } else if (kind==='dive') {
        // Erst schwebende Akkorde, dann ein schneller gebrochener Beat.
        if (!beat) keys(bus,t,chord,s*14,.058,.72);
        if (beat%8===0) bass(bus,t,root,s*5,.137);
        if (beat%2===0 && n) mallet(bus,t,n,.88,.155,.86);
        if (beat===0 || beat===10 || lift && beat===6) kick(bus,t,.37);
        if (back) { rim(bus,t,.046); if (lift) clap(bus,t,.069); }
        if (off || lift && beat%2) shaker(bus,t,off ? .062:.034);
        if (lift && [3,7,11,14].includes(beat)) pulse(bus,t,chord[beat%3]+12,s*2,.057);
      } else if (kind==='orbit') {
        // Halftime zum Start, danach gerader Dance-Beat und pulsierender Bass.
        if (beat%8===0 || lift && back) kick(bus,t,.44);
        if (back) clap(bus,t,.068);
        if (off) { bass(bus,t,root,s*1.72,.14); hat(bus,t,.068,lift); }
        if (beat%2===0 && n) lead(t,n-12,s*1.56,.09,true);
        if (lift && (beat===3 || beat===11)) strum(t,chord,.5,.067);
        if (section>=2 && beat%4===0 && n) mallet(bus,t,n,.24,.084);
      } else if (kind==='flash') {
        if (beat%8===0 || beat===11) kick(bus,t,.4);
        if (back) { clap(bus,t,.085); snare(bus,t,.067); }
        if ([0,6,10,13].includes(beat)) bass(bus,t,root+(beat===13?12:0),s*2.35,.123);
        if (off) hat(bus,t,.055,beat===14);
        if (beat%2===0 && n) lead(t,n-(section%2?0:12),s*1.42,.092,true);
        if (beat===3 || beat===9) strum(t,chord,.42,.056);
      } else if (kind==='hop') {
        // Bei langen Rekordläufen alle 16 Takte ein ruhigerer Zwischenpart.
        const pause=section%4===3 && bar<2;
        const when=t+(off?s*.19:0);
        if ([0,6,8,14].includes(beat)) bass(bus,when,root+(beat%8?7:0),s*1.91,.127);
        if (beat%8===0 && !pause) kick(bus,t,.41);
        if (back) clap(bus,t,.085);
        if (off) { strum(when,chord,.37,.056); hat(bus,when,.05); }
        if (beat%2===0 && n) {
          if (section%4===2) lead(when,n-12,s*1.8,.097);
          else mallet(bus,when,n,.32,.161,.46);
        }
      } else {
        const when=t+(off?s*.115:0);
        if (beat%8===0) { bass(bus,t,root,s*3.65,.134); kick(bus,t,.36); }
        if (beat===6 || beat===13) bass(bus,t,root+7,s*1.64,.092);
        if (back) { wood(bus,t,.058,beat===4); clap(bus,t,.06); }
        if (off) shaker(bus,when,.052);
        if (beat%2===0 && n) mallet(bus,when,n,.35,.135,.34);
        if (beat===3 || beat===10) keys(bus,when,chord,s*3,.042);
      }
      if (bar===3 && beat>=13 && (beat!==14 || last)) snare(bus,t,.04+(beat-13)*.018);
      if (last && beat%2===0) hat(bus,t,.04);
    }};
  }

  // Reihenfolge wie BIOMES in world/biomes.js. [Hochpass, Tiefpass, Pegel, Wellenperiode]
  const landscapes={
    wald:[460,2400,.052,6], herbst:[820,3800,.052,4], frost:[320,920,.076,7],
    glut:[46,300,.22,3], wueste:[160,1300,.081,5], moor:[90,680,.083,8],
    kristall:[500,1600,.038,9], kueste:[140,2800,.093,5.5]
  };
  let bed=null, nextDetail=0;
  function setBed(id) {
    if ((bed?.id || null)===id) return;
    const now=ctx.currentTime;
    if (bed) {
      bed.bus.gain.setTargetAtTime(0,now,.16);
      bed.source.stop(now+1); bed.wave.stop(now+1);
      bed=null;
    }
    if (!id) return;
    const [hp,lp,level,period]=landscapes[id];
    const source=ctx.createBufferSource(), low=ctx.createBiquadFilter(), high=ctx.createBiquadFilter();
    const wave=ctx.createOscillator(), depth=ctx.createGain(), air=ctx.createGain(), bus=ctx.createGain();
    source.buffer=noise; source.loop=true; source.playbackRate.value=.83;
    low.frequency.value=lp; high.type='highpass'; high.frequency.value=hp;
    wave.frequency.value=1/period; depth.gain.value=level*(id==='kueste' ? 0.87:.43);
    wave.connect(depth).connect(air.gain); air.gain.value=level;
    source.connect(low).connect(high).connect(air).connect(bus).connect(master);
    bus.gain.value=0; bus.gain.setTargetAtTime(1,now,.32);
    wave.start(now); source.start(now); bed={id,bus,source,wave};
    nextDetail=now+.58;
  }
  function detail({id,bus},t) {
    const tone=(d,f,to,len,v)=>{
      const o=ctx.createOscillator(), g=ctx.createGain(), a=t+d;
      o.frequency.setValueAtTime(f,a); o.frequency.exponentialRampToValueAtTime(to,a+len);
      g.gain.setValueAtTime(0,a); g.gain.linearRampToValueAtTime(v,a+.017);
      g.gain.exponentialRampToValueAtTime(.0001,a+len);
      o.connect(g).connect(bus); o.start(a); o.stop(a+len+.01);
    };
    const rustle=(d,hp,dur,gain)=>noiseHit(bus,t+d,{hp,dur,gain,lp:6500});
    const f=1+Math.random()*.09;
    switch(id) {
      case 'wald': tone(0,1800*f,3100*f,.19,.021); tone(.21,2320*f,1700*f,.21,.018); break;
      case 'herbst': for(let j=0;j<7;j++) rustle(j*.098,2100,.29,.034); break;
      case 'frost': tone(0,1175,1175,1.3,.018); tone(.32,1760,1760,1,.014); break;
      case 'glut': for(let j=0;j<5;j++) rustle(Math.random()*.8,630,.035,.063); tone(0,115,53,.54,.055); break;
      case 'wueste': tone(0,430*f,520*f,1.3,.014); rustle(.4,3200,.48,.024); break;
      case 'moor': for(let j=0;j<3;j++) tone(j*.18,230*f,550*f,.13,.034); break;
      case 'kristall': [74,81,88].forEach((n,j)=>tone(j*.18,hz(n),hz(n),1.6,.022)); break;
      case 'kueste': tone(0,830*f,1320*f,.26,.013); tone(.21,1320*f,640*f,.53,.013); break;
    }
  }
  let room=0, biome=null, end=0, readUntil=0, lastTick=0, sceneKey='', preview=null, closed=false;
  const quiet=()=>settings.muted || !settings.volume || (player && document.hidden);
  function schedule() {
    const now=ctx.currentTime;
    if (bed && now+.12>=nextDetail && (!end || end-now>5)) {
      detail(bed,Math.max(now+.01,nextDetail));
      nextDetail=now+2.6+Math.random()*2.9;
    }
    if (player && end && settings.sfx && !quiet()) {
      const n=Math.ceil(end-now);
      if (n>0 && n<=5 && n!==lastTick && now>=readUntil) {
        lastTick=n; api.sfx(n<=3?'tock':'tick');
      }
    }
    if (!track) { if (!bed && end<=now) { clearInterval(timer); timer=null; } return; }
    const s=15/track.bpm;
    // Bei pausiertem Tab keine verpassten Takte auf einmal abspielen.
    if (nextTime<now-.02) {
      const missed=Math.ceil((now-nextTime)/s);
      step+=missed; nextTime+=missed*s;
    }
    while (nextTime<now+.22) {
      const left=preview ? 10-step*s : end ? end-nextTime : Infinity;
      if (track!==QUIZ || left>.075) {
        if (track===QUIZ && !preview && nextTime<readUntil) {
          if (step%8===0) mallet(musicBus,nextTime,step%16?69:62,.35,.064,.1);
        } else track.play(step,nextTime,s,left);
      }
      nextTime+=s; step++;
    }
  }
  function reconcile(restart=false) {
    if (closed) return;
    const musicOn=trackName?.startsWith('arcade-') ? settings.arcadeMusic : settings.music;
    const wanted=quiet()?null:preview || (musicOn && trackName);
    const landscape=!quiet() && settings.ambience && biome;
    if (!ctx && !wanted && !landscape && !(player && end && settings.sfx && !quiet())) return;
    if (!ensure() || ctx.state!=='running') return;
    setBed(landscape || null);
    const next=wanted ? TRACKS[wanted==='lobby'?settings.lobby:wanted] || FUNK : null;
    const now=ctx.currentTime;
    if (next!==track || restart) {
      if (drumBus) drumBus.gain.setTargetAtTime(0,now,.047);
      track=next;
      if (track) {
        musicBus=ctx.createGain(); focus=ctx.createGain();
        drumBus=ctx.createGain();
        musicBus.connect(drumBus).connect(focus).connect(master);
        // Ein kurzes, rhythmisches Stereo-Echo pro Stück, auch über die Taktgrenze hinweg.
        echo=ctx.createDelay(1);
        echo.delayTime.value=45/track.bpm;
        const tone=ctx.createBiquadFilter();
        tone.frequency.value=4100;
        echo.connect(tone);
        if (ctx.createStereoPanner) {
          const right=ctx.createStereoPanner(), left=ctx.createStereoPanner();
          right.pan.value=.65; left.pan.value=-.65;
          const tail=ctx.createDelay(1), decay=ctx.createGain();
          tail.delayTime.value=30/track.bpm; decay.gain.value=.56;
          tone.connect(right).connect(musicBus);
          tone.connect(tail).connect(decay).connect(left).connect(musicBus);
        } else tone.connect(musicBus);
        drumBus.gain.value=0; drumBus.gain.setTargetAtTime(track.level ?? .84,now,.055);
        step=0; nextTime=now+.04;
        // Die Sekundenimpulse liegen auf Viertelschlägen, auch beim späten Einstieg.
        if (track===QUIZ && end && !preview && end>nextTime) nextTime+=(end-nextTime)%.125;
        if (wanted.startsWith('arcade-') && end && !preview) {
          const unit=15/track.bpm;
          const origin=ctx.currentTime+(startsAt-serverTime())/1000;
          step=Math.max(0,Math.ceil((now-origin-.025)/unit));
          nextTime=Math.max(now,origin+step*unit);
        }
      }
    }
    if (track || bed || player && end>now && settings.sfx && !quiet()) {
      if (!timer) timer=setInterval(schedule,35);
      schedule();
    } else { clearInterval(timer); timer=null; }
  }

  // ---------------------------------------------------------------- Effekte
  /** gefiltertes Rauschen mit An- und Abschwellen (Grollen, Wind) */
  function swell(t, dur, { lp = 300, hp = 20, gain = 0.3, attack = 0.3, sweep = 0, send = 0.2 } = {}) {
    const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), f2 = ctx.createBiquadFilter(), g = ctx.createGain();
    s.buffer = noise; s.loop = true;
    f.type = 'lowpass'; f.frequency.setValueAtTime(lp, t);
    if (sweep) { f.frequency.linearRampToValueAtTime(lp * sweep, t + dur * 0.5); f.frequency.linearRampToValueAtTime(lp, t + dur); }
    f2.type = 'highpass'; f2.frequency.value = hp;
    s.connect(f); f.connect(f2); f2.connect(g); g.connect(out(sfxBus, send));
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(gain, t + attack); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.start(t, Math.random() * 0.5); s.stop(t + dur + 0.05);
  }
  // Schritte und kurze Rückmeldungen bleiben unter dem Pegel der Auflösung.
  const surfaces={
    wald:[155,1250,.12], herbst:[126,2100,.18], frost:[208,3400,.14], glut:[118,700,.07],
    wueste:[112,1800,.21], moor:[96,430,.18], kristall:[235,2800,.085], kueste:[145,1050,.16],
    wood:[177,680,.075]
  };
  let foot=0, nextAction=0;
  function footfall(t,surface) {
    const [base,hp,dur]=surfaces[surface] || surfaces.wald;
    const f=base*(.95+Math.random()*.1);
    const v=(++foot%2 ? .049 : .04);
    partial(sfxBus,t,f,.105,v,{type:'triangle',attack:.006});
    noiseHit(sfxBus,t,{hp,lp:6500,gain:v*.8,dur});
    if (surface==='moor' || surface==='kueste') partial(sfxBus,t+.044,f*2.7,.1,.016);
    if (surface==='kristall' || surface==='frost') partial(sfxBus,t+.022,f*5,.13,.012);
    if (surface==='herbst' || surface==='wueste') noiseHit(sfxBus,t+.036,{hp,dur,gain:.023});
  }
  function scatter(t,count,gap,hp,dur,gain) {
    for(let i=0;i<count;i++) noiseHit(sfxBus,t+(i+Math.random()*.36)*gap,{hp,lp:7800,dur,gain,send:.09});
  }
  function cascade(t,notes,gap,level) {
    notes.forEach((n,i)=>mallet(sfxBus,t+i*gap,n,.34,level,.28));
  }
  for(const [kind,[base,bpm]] of Object.entries(LEAD)) TRACKS['arcade-'+kind]={...TRACKS['arcade-'+base],bpm};
  const SFX = {
    arcadeSurprise(t) {
      cascade(t,[67,71,74,79,83,86],.082,.14);
      keys(sfxBus,t+.49,[55,62,69,71],.9,.05);
      clap(sfxBus,t+.49,.07);
    },
    arcadeReveal(t) { noiseHit(sfxBus,t,{hp:500,lp:5200,dur:.5,gain:.05}); cascade(t+.05,[62,69,74,81,86],.045,.09); },
    arcadeHit(t,kind) {
      if(kind==='puzzle' || LEAD[kind]) cascade(t,[72,76,79,84],.064,.12);
      if (kind==='flash') { pulse(sfxBus,t,77,.105,.065); cascade(t+.03,[81,89],.04,.104); }
      if (kind==='math') { wood(sfxBus,t,.06); cascade(t,[76,79],.06,.105); }
      if (kind==='hop') cascade(t,[74,81,86],.043,.098);
      if (kind==='dive') {
        cascade(t,[81,88,93],.075,.092);
        noiseHit(sfxBus,t,{hp:1300,lp:4400,dur:.22,gain:.047});
      }
      if (kind==='orbit') [76,83,88].forEach((n,i)=>pulse(sfxBus,t+i*.045,n,.16,.074));
    },
    arcadeDrum(t,strong) { kick(sfxBus,t,strong?.62:.46); partial(sfxBus,t,strong?98:123,.3,.16,{type:'triangle'}); wood(sfxBus,t,.05); },
    arcadeStar(t,n) { cascade(t,[79+(n%5)*2,86+(n%5)*2],.05,.1); },
    arcadeMiss(t) { partial(sfxBus,t,246,.13,.09,{type:'triangle'}); partial(sfxBus,t+.09,185,.18,.065); },
    arcadeReady(t,n) { mallet(sfxBus,t,72+(3-n)*2,.26,.16,.15); wood(sfxBus,t,.06); },
    arcadeStart(t,kind) { cascade(t,[0,7,12].map(i=>scores[LEAD[kind]?.[0] || kind].roots[0]+24+i),.059,.14); },
    arcadeVictory(t,kind) {
      const root=scores[LEAD[kind]?.[0] || kind].roots[0];
      const third=kind==='orbit'||kind==='dive'?3:4;
      cascade(t,[0,third,7,12,7,12,14,12].map(i=>root+24+i),.115,.16);
      keys(sfxBus,t+.81,[root+12,root+24+third,root+31,root+36],1.45,.063);
      kick(sfxBus,t+.81,.38); clap(sfxBus,t+.81,.08); clap(sfxBus,t+1.05,.05);
    },
    step(t,material) { footfall(t,material || biome); },
    gate(t) {
      partial(sfxBus,t,148,.22,.076,{type:'triangle'});
      noiseHit(sfxBus,t,{hp:640,lp:2800,dur:.13,gain:.055});
      partial(sfxBus,t+.049,740,.29,.033);
    },
    select(t) { wood(sfxBus,t,.049); partial(sfxBus,t,587,.16,.053); },
    undo(t) { wood(sfxBus,t,.042,false); partial(sfxBus,t,392,.135,.039); },
    scale(t,fraction) {
      const i=Math.round(Math.max(0,Math.min(1,fraction || 0))*7);
      mallet(sfxBus,t,[60,62,64,67,69,72,74,76][i],.17,.087,.11);
    },
    majority(t) { cascade(t,[62,69,74],.068,.083); },
    tie(t) { wood(sfxBus,t,.069,false); wood(sfxBus,t+.155,.056,false); },
    // Klänge zu den Ereignissen aus world/events.js
    fog(t) { swell(t,2.2,{lp:490,hp:180,gain:.14,attack:.9}); partial(sfxBus,t,147,1.8,.044,{attack:.48}); },
    night(t) { for(const d of [0,.38]) partial(sfxBus,t+d,392-d*130,.49,.042,{attack:.062}); },
    ice(t) { scatter(t,5,.048,3100,.073,.064); cascade(t,[86,93,98],.085,.045); },
    avalanche(t) { swell(t,2.65,{lp:630,gain:.29,attack:.54,sweep:2}); scatter(t,13,.108,810,.25,.068); },
    lava(t) { scatter(t,9,.135,580,.13,.061); for(let j=0;j<6;j++) partial(sfxBus,t+j*.208,83+Math.random()*65,.28,.086); },
    ashfall(t) { swell(t,2,{lp:2100,hp:810,gain:.072,attack:.52}); scatter(t,13,.117,1800,.042,.054); },
    flood(t) { for(const d of [0,.61]) swell(t+d,1.58,{hp:135,lp:940,sweep:3.1,attack:.32,gain:.148}); },
    crabs(t) { for(let i=0;i<5;i++) { rim(sfxBus,t+i*.23,.032); wood(sfxBus,t+i*.23+.059,.042,false); } },
    sandstorm(t) { swell(t,2.6,{hp:520,lp:1620,sweep:2.5,gain:.12,attack:.38}); scatter(t,16,.095,2840,.065,.028); },
    quicksand(t) { scatter(t,8,.106,600,.22,.046); [246,196,147,110].forEach((f,i)=>partial(sfxBus,t+i*.21,f,.26,.067)); },
    shrooms(t) { cascade(t,[62,74,69,81],.126,.074); },
    boars(t) { for(let i=0;i<6;i++) { footfall(t+i*.18,'wood'); footfall(t+i*.18+.066,'glut'); } },
    leafwhirl(t) { for(const d of [0,.48,1]) swell(t+d,.68,{hp:1300,lp:2650,attack:.19,sweep:2,gain:.069}); },
    chestnuts(t) { [0,.19,.3,.67,.82,.91].forEach((d,i)=>{ wood(sfxBus,t+d,.056,i%2); partial(sfxBus,t+d,190+i*24,.134,.067); }); },
    crystals(t) { cascade(t,[74,81,86,88,93],.128,.069); },
    float(t) { [294,440,587,880].forEach((f,i)=>partial(out(sfxBus,.42),t+i*.13,f,1.25,.04,{attack:.21})); },
    rumble(t) { swell(t, 3.2, { lp: 140, gain: 0.55, attack: 0.5 }); for (let i = 0; i < 6; i++) kick(sfxBus, t + 0.2 + i * 0.42 + Math.random() * 0.1, 0.35); },
    wind(t) { swell(t, 4, { lp: 700, hp: 200, gain: 0.16, attack: 1.2, sweep: 2.4, send: 0.3 }); swell(t + 1.2, 3.5, { lp: 900, hp: 300, gain: 0.1, attack: 1, sweep: 2 }); },
    thunder(t) { swell(t, 0.35, { lp: 4000, hp: 600, gain: 0.25, attack: 0.01, send: 0.4 }); swell(t + 0.08, 2.6, { lp: 160, gain: 0.6, attack: 0.15, send: 0.5 }); kick(sfxBus, t + 0.05, 0.5); },
    frogs(t) { for (let i = 0; i < 6; i++) { const d = t + i * 0.28 + Math.random() * 0.1, f = 150 + Math.random() * 90; partial(out(sfxBus, 0.2), d, f, 0.09, 0.06, { type: 'square' }); partial(out(sfxBus, 0.2), d + 0.1, f * 0.8, 0.12, 0.05, { type: 'square' }); } },
    buzz(t) { for (const f of [196, 201, 207]) partial(out(sfxBus, 0.1), t, f, 1.8, 0.025, { type: 'sawtooth', attack: 0.3 }); },
    answer(t) { mallet(sfxBus,t,69,.13,.096,.1); wood(sfxBus,t,.036,false); },
    correct(t) { [72,76,79].forEach((n,i)=>partial(sfxBus,t+.083*i,hz(n),.46,.125,{type:'triangle'})); },
    retry(t) { [69,65].forEach((n,i)=>mallet(sfxBus,t+.13*i,n,.24,.093,.13)); },
    chance(t) { [62,69,74].forEach((n,i)=>mallet(sfxBus,t+.095*i,n,.42,.125,.23)); },
    pop(t) { mallet(sfxBus, t, 'G5', 0.1, 0.16, 0.2); mallet(sfxBus, t + 0.06, 'D6', 0.12, 0.13, 0.2); },
    tick(t) { wood(sfxBus, t, 0.12, true); },
    tock(t) { wood(sfxBus, t, 0.16, false); partial(sfxBus, t, 440, 0.12, 0.05); },
    // Timer abgelaufen: tiefer Gong – unharmonische Teiltöne, weicher Schlegel, langes Ausklingen
    gong(t) {
      const o = out(sfxBus, 0.55), f = 98;
      [[1, 0.34, 5.5], [1.5, 0.16, 4.2], [2.02, 0.13, 3.6], [2.44, 0.08, 3], [2.98, 0.07, 2.4], [3.6, 0.05, 1.8], [4.3, 0.035, 1.3], [5.4, 0.02, 0.9]]
        .forEach(([r, g, d]) => { partial(o, t, f * r, d, g, { attack: 0.012 }); partial(o, t, f * r * 1.004, d * 0.9, g * 0.5, { attack: 0.02 }); });
      swell(t, 0.6, { lp: 1800, hp: 200, gain: 0.05, attack: 0.005, send: 0.5 }); // Anschlag
      kick(sfxBus, t, 0.25);
    },
    // Start-Countdown vorbei: Tor auf, los geht's
    go(t) {
      kick(sfxBus, t, 0.6); clap(sfxBus, t, 0.09);
      ['C5', 'E5', 'G5', 'C6', 'E6'].forEach((n, i) => mallet(sfxBus, t + i * 0.05, n, 0.5 + i * 0.1, 0.16, 0.45));
      keys(sfxBus, t + 0.1, ['C4', 'G4', 'C5', 'E5'], 1.4, 0.07, 0.5);
      bass(sfxBus, t, 'C2', 1.2);
    },
    reveal(t) {
      ['A4', 'D5', 'F5', 'A5'].forEach((n, i) => mallet(sfxBus, t + i * 0.07, n, 0.3, 0.17, 0.4));
      keys(sfxBus, t + 0.28, ['D4', 'F4', 'A4', 'C5'], 0.9, 0.06, 0.5);
      kick(sfxBus, t + 0.28, 0.35);
    },
    // Siegerehrung: langer, anschwellender Trommelwirbel …
    drumroll(t) { for (let i = 0; i < 34; i++) snare(sfxBus, t + i * 0.058, 0.015 + i * 0.0035); },
    // … und der Tusch für den Sieg
    win(t) {
      const h = t;
      kick(sfxBus, h, 0.7); clap(sfxBus, h, 0.1); clap(sfxBus, h + 0.48, 0.07);
      [['G4', 0, 0.16], ['C5', 0.16, 0.16], ['E5', 0.32, 0.16], ['G5', 0.48, 0.5], ['E5', 0.72, 0.12], ['G5', 0.84, 0.3], ['C6', 1.1, 1.2]].forEach(([n, d, l]) => mallet(sfxBus, h + d, n, l * 4, 0.18, 0.45));
      keys(sfxBus, h + 0.48, ['C4', 'E4', 'G4', 'C5'], 2, 0.06, 0.5);
      bass(sfxBus, h + 0.48, 'C2', 1.8); kick(sfxBus, h + 1.1, 0.45);
    },
    fanfare(t) {
      for (let i = 0; i < 16; i++) snare(sfxBus, t + i * 0.065, 0.03 + i * 0.006); // Trommelwirbel
      const h = t + 1.05;
      kick(sfxBus, h, 0.6); clap(sfxBus, h, 0.08);
      [['G4', 0, 0.16], ['C5', 0.16, 0.16], ['E5', 0.32, 0.16], ['G5', 0.48, 0.5], ['E5', 0.72, 0.12], ['G5', 0.84, 0.9]].forEach(([n, d, l]) => mallet(sfxBus, h + d, n, l * 4, 0.18, 0.45));
      keys(sfxBus, h + 0.48, ['C4', 'E4', 'G4', 'C5'], 1.3, 0.06, 0.5);
      bass(sfxBus, h + 0.48, 'C2', 1.3);
    },
    outro(t) {
      [['E5', 0], ['D5', 0.16], ['C5', 0.32], ['G5', 0.52], ['C6', 0.74]].forEach(([n, d]) => mallet(sfxBus, t + d, n, d === 0.74 ? 4 : 0.6, 0.16, 0.45));
      keys(sfxBus, t + 0.74, ['C4', 'E4', 'G4', 'C5'], 1.5, 0.06, 0.5);
      bass(sfxBus, t + 0.74, 'C2', 1.5); kick(sfxBus, t + 0.74, 0.4);
    },
  };

  // ---------------------------------------------------------------- Öffentliche Schnittstelle
  let deadline=0, startsAt=0;
  function syncClock() {
    if (!ctx) return;
    const now=serverTime();
    end=deadline ? ctx.currentTime+(deadline-now)/1000 : 0;
    readUntil=startsAt ? ctx.currentTime+(startsAt-now)/1000 : 0;
  }
  function wake() {
    if (closed) return;
    syncClock(); applyVolume(); reconcile();
  }
  let previewBiome=null;
  function cancelPreview() {
    previewBiome=null;
    clearTimeout(previewTimer); preview=null;
  }
  // Stück in einem anderen Fenster gewechselt → hier mitwechseln.
  // Lautstärke und Stummschaltung bleiben pro Fenster, sonst ließe sich doppelter Ton nicht abstellen.
  function onStorage(e) {
    if (e.key!==storageKey) return;
    const lobby=store.get(storageKey,{})?.lobby;
    if (!Object.hasOwn(TRACKS,lobby) || lobby===settings.lobby) return;
    settings.lobby=lobby; cancelPreview(); reconcile();
  }
  window.addEventListener('storage',onStorage);
  const api={
    settings,
    scene(name,st,key) {
      const changed=key!==sceneKey || name!==trackName;
      if (changed) { cancelPreview(); lastTick=0; }
      sceneKey=key; trackName=name;
      room=Math.max(0,st.index||0);
      biome=st.world && st.index>=0 && !st.leaderboard && st.phase!=='ended' && !st.self?.done
        ? st.stop?.biome || Object.keys(BIOME_TRACKS)[room%8] : null;
      const limit=(!st.secret && st.pace?.settleAt) || st.deadline;
      deadline=st.phase==='open' && !st.leaderboard && !st.spectator && !st.reveal && !st.self?.done ? limit || 0 : 0;
      startsAt=st.startsAt || 0;
      if (!ctx && !quiet() && (settings.music || settings.ambience || player && settings.sfx)) ensure();
      syncClock(); reconcile(changed);
    },
    sfx(name,value) {
      if (closed || quiet() || !settings.sfx || !ensure() || ctx.state!=='running') return;
      // Im Countdown bleiben die letzten Sekunden klar hörbar.
      const now=ctx.currentTime;
      if (name==='step' && end && end-now<=5) return;
      if (name==='gate' || name==='scale' || name==='select' || name==='undo') {
        if (now<nextAction) return;
        nextAction=now+.115;
      }
      // Teamhinweise bekommen kurz Platz, ohne das Taktraster zu verändern.
      if (track && (name==='majority' || name==='tie' || name==='chance')) {
        focus.gain.cancelScheduledValues(now);
        focus.gain.setTargetAtTime(.48,now,.019);
        focus.gain.setTargetAtTime(1,now+.36,.15);
      }
      if (Object.hasOwn(SFX,name)) SFX[name](now+.02,value);
    },
    preview(name,id=null) {
      if (quiet()) return;
      cancelPreview(); preview=name;
      if (name==='quiz' && Object.hasOwn(songs,id)) previewBiome=id;
      reconcile(true);
      previewTimer=setTimeout(()=>{ cancelPreview(); reconcile(true); },10000);
    },
    set(patch) {
      Object.assign(settings,patch);
      // Eine neue Auswahl gilt sofort, auch während des Probehörens.
      if ('music' in patch || 'arcadeMusic' in patch || 'lobby' in patch || quiet()) cancelPreview();
      store.set(storageKey,settings);
      syncClock(); applyVolume(); reconcile();
    },
    get muted() { return quiet() || !(settings.music || settings.sfx || settings.ambience || (!player && settings.arcadeMusic)); },
    toggleMute() {
      if (api.muted) api.set({muted:false,volume:settings.volume || .6,
        sfx:settings.sfx || !(settings.music || settings.ambience || (!player && settings.arcadeMusic))});
      else api.set({muted:true});
    },
    destroy() {
      closed=true; clearInterval(timer); cancelPreview();
      document.removeEventListener('pointerdown',unlock,true);
      document.removeEventListener('keydown',unlock,true);
      document.removeEventListener('visibilitychange',wake);
      window.removeEventListener('storage',onStorage);
      if (ctx) ctx.close().catch(()=>{});
    }
  };
  return api;
}
