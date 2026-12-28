/* QuizE – Luma, die Assistentin der Tutorials: Figur, Schreibanimation und Stimme. Eingebaut in tour.js, begrüßt im lokalen Modus (local.js).
 *
 * Figur:  public/luma/*.gif. Spricht die Stimme, laufen die Bewegungen aus TALK in zufälliger Reihenfolge, sonst steht
 *         Luma still und zwinkert ab und zu. Weitere GIFs: Datei ablegen und unten eintragen.
 * Text:   erscheint Buchstabe für Buchstabe, mit Stimme in ihrem Tempo. Ein Klick darauf zeigt ihn sofort ganz.
 * Stimme: public/luma/<Sprache>/<Kennung>.mp3, die Kennung entsteht aus dem angezeigten Text. Ändert sich ein Text, bleibt er
 *         stumm, bis er neu aufgenommen ist (tools/luma/voice.js) – Luma sagt also nie etwas Veraltetes.
 *         Vertont werden Deutsch, Englisch, Französisch und Spanisch, je für alle Arten von Organisationen und den lokalen Modus.
 * Bei „weniger Bewegung“ steht der Text sofort da und Luma bewegt sich nicht. */
'use strict';

const Luma = (() => {
  const TALK = ['talk1', 'talk3'], WINK = 'wink', CLAP = 'clap';
  const SPEED = 42; // Buchstaben je Sekunde ohne Stimme
  const TEMPO = 1.1; // Stimme etwas schneller als aufgenommen, Tonhöhe bleibt
  const KEY = 'quize:luma-voice';

  /** Begrüßung im Willkommen-Fenster des lokalen Modus: neutrale Wörter, keine „Beschriftungen“ */
  const HELLO = 'Hallo, ich bin Luma! Mit QuizE baust du Präsentationen mit Folien, Fragen, Quizzen und Minispielen, bei denen alle live mitmachen. Wenn du nicht weiterweißt, tippe auf das Fragezeichen. Dann erkläre ich dir alles.';

  /** Text eines Schritts. Der lokale Modus gehört zu keiner Schule: neutrale Wörter, nur „Beschriftungen“ wie auf der Seite */
  function words(s, kind, local, W) {
    if (!local) return W.text(s, kind);
    return s.split(/(„[^“]*“|“[^”]*”)/).map((x) => W.text(x, /^[„“]/.test(x) ? kind : 'other')).join('');
  }
  /** Kennung einer Aufnahme (cyrb53) */
  function id(s) {
    let a = 0xdeadbeef, b = 0x41c6ce57;
    for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677); }
    a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
    b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
    return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36);
  }
  if (typeof module !== 'undefined') return { words, id, HELLO };

  const base = () => (window.LocalWork ? 'luma/' : '/luma/'); // lokaler Modus: Dateien liegen neben der Seite (auch in der App)
  let clips = typeof LUMA_CLIPS === 'string' ? LUMA_CLIPS : '';
  const has = (clip) => clips.includes(' ' + clip + ' ');
  /** Nach dem Installieren oder Entfernen eines Feature-Pakets: Aufnahmen neu einlesen, ohne die Seite zu laden */
  async function reload() {
    const m = /'([^']*)'/.exec(await (await fetch('/luma-clips.js', { cache: 'no-cache' })).text());
    if (m) clips = m[1];
  }
  const clipOf = (text) => { const c = id(text); return has(c) ? c : ''; };

  // ---- Figur: Jeder Durchlauf bekommt eine eigene Adresse, damit das GIF beim ersten Bild beginnt
  const gifs = new Map();
  function gif(name) {
    if (!gifs.has(name)) gifs.set(name, (async () => {
      const r = await fetch(base() + name + '.gif');
      if (!r.ok) throw new Error(name);
      const blob = await r.blob(), b = new Uint8Array(await blob.arrayBuffer());
      let ms = 0;
      for (let i = 0; i < b.length - 7; i++) if (b[i] === 0x21 && b[i + 1] === 0xf9 && b[i + 2] === 4 && b[i + 7] === 0) ms += (b[i + 4] + b[i + 5] * 256) * 10;
      return { blob, ms: Math.max(300, ms) };
    })().catch((e) => { gifs.delete(name); throw e; }));
    return gifs.get(name);
  }

  /** Luma im Rahmen und das Textfeld: { el, sound, say(text, letzter Schritt), stop() }; quiet: Stimme erst auf Knopfdruck */
  function box({ texts, quiet, calm }) {
    const img = h('img', { alt: '', draggable: false });
    const pic = h('div.luma', { 'aria-hidden': 'true' }, h('div.luma-pic', img), h('b', 'Luma'));
    const full = h('p#tour-p.sr-only'); // für Vorleseprogramme: gleich der ganze Text
    const type = h('p.tour-type', { 'aria-hidden': 'true', onclick: () => finish() });
    const audio = new Audio();
    audio.preload = 'auto';
    audio.defaultPlaybackRate = audio.playbackRate = TEMPO;
    let on = !quiet && store.get(KEY) !== false, gone = false;
    let now = '', chars = [], shown = 0, raf = 0, talking = false, mode = 0, timer = 0, url = '', still = '';
    const sound = !texts.some(clipOf) ? null : h('button.btn.ghost.luma-sound', { type: 'button', onclick: () => {
      on = !on;
      if (!quiet) store.set(KEY, on);
      label();
      if (on) say(now); else { audio.pause(); finish(); }
    } });
    function label() {
      if (!sound) return;
      const t = on ? 'Lumas Stimme ausschalten' : 'Lumas Stimme einschalten';
      sound.title = t; sound.setAttribute('aria-label', t); sound.setAttribute('aria-pressed', String(on));
      sound.classList.toggle('off', !on);
      sound.replaceChildren(icon('volume'));
    }
    label();

    // ---- Bewegung
    const rest = () => { clearTimeout(timer); if (still) img.src = still; };
    async function play(name, then) {
      const my = ++mode;
      try {
        const g = await gif(name);
        if (gone || my !== mode) return;
        const old = url;
        img.src = url = URL.createObjectURL(g.blob);
        if (old) setTimeout(() => URL.revokeObjectURL(old), 500);
        clearTimeout(timer);
        timer = setTimeout(() => { if (!gone && my === mode) then(); }, g.ms);
      } catch { /* bleibt beim Standbild */ }
    }
    const talk = () => play(TALK[Math.floor(Math.random() * TALK.length)], talk);
    function idle() {
      mode++; rest();
      if (!calm && !gone) timer = setTimeout(() => play(WINK, idle), 3500 + Math.random() * 4500);
    }
    function speaking(yes) {
      if (yes === talking || gone) return;
      talking = yes;
      pic.classList.toggle('talks', yes);
      if (calm) return;
      if (yes) talk(); else idle();
    }
    gif(TALK[0]).then(async (g) => { // Standbild = erstes Bild
      const bmp = await createImageBitmap(g.blob), c = h('canvas', { width: bmp.width, height: bmp.height });
      c.getContext('2d').drawImage(bmp, 0, 0);
      still = c.toDataURL();
      if (!img.src) img.src = still;
      if (!talking && !timer) idle();
    }).catch(() => { pic.hidden = true; }); // ältere Server ohne Luma
    if (!calm) for (const n of [...TALK.slice(1), WINK, CLAP]) gif(n).catch(() => {});

    // ---- Text und Stimme
    function until(n) {
      n = Math.min(chars.length, Math.floor(n));
      for (; shown < n; shown++) chars[shown].classList.add('on');
      if (shown === chars.length) type.classList.add('done');
    }
    function finish() { cancelAnimationFrame(raf); until(chars.length); }
    audio.onplaying = () => { if (sound) sound.hidden = false; speaking(true); };
    audio.onpause = audio.onended = () => speaking(false);
    audio.onerror = () => { if (sound && audio.getAttribute('src')) sound.hidden = true; speaking(false); }; // App: Der Server hat das Paket mit dieser Stimme nicht

    /** Text setzen (in voller Höhe, noch unsichtbar), damit das Fenster gleich seine Größe hat */
    function set(text) {
      cancelAnimationFrame(raf);
      audio.pause();
      now = full.textContent = text;
      chars = []; shown = 0;
      type.classList.remove('done');
      // „Beschriftungen“ aus der Oberfläche fett; Wörter bleiben beim Umbruch ganz
      type.replaceChildren(...text.split(/(„[^“]+“|“[^”]+”)/).filter(Boolean).map((x) => {
        const cs = [...x].map((c) => h('i', c));
        chars.push(...cs);
        return h(/^[„“]/.test(x) ? 'b' : 'span', cs);
      }));
      if (calm) finish();
    }
    function say(text, last) {
      set(text);
      type.classList.toggle('last', !!last); // ohne Pfeil: Es folgt nichts mehr
      const clip = on && clipOf(text), start = performance.now();
      let late = !clip; // keine Stimme, oder sie lässt auf sich warten
      if (clip) {
        audio.src = `${base()}${document.documentElement.lang || 'de'}/${clip}.mp3`;
        audio.play().catch((e) => {
          late = true; speaking(false);
          // Ohne Klick auf der Seite sperrt der Browser den Ton: Der Lautsprecher zeigt „aus“, ein Klick darauf spricht. Die Einstellung bleibt
          if (e.name === 'NotAllowedError' && now === text && !gone) { on = false; label(); }
        });
      } else if (last && !calm) play(CLAP, idle);
      if (calm) return;
      let from = start + 120, was = 0;
      const step = (t) => {
        if (!late && !audio.currentTime && t - start > 1500) { late = true; from = t; }
        const voice = clip && audio.currentTime && audio.duration ? (audio.currentTime / audio.duration) * 1.06 * chars.length : 0;
        until(was = Math.max(was, late ? ((t - from) / 1000) * SPEED : 0, voice));
        if (shown < chars.length) raf = requestAnimationFrame(step);
      };
      raf = requestAnimationFrame(step);
      if (clip && last) audio.addEventListener('ended', () => { if (now === text && !gone) play(CLAP, idle); }, { once: true });
    }
    function stop() {
      gone = true; mode++;
      cancelAnimationFrame(raf); clearTimeout(timer);
      audio.pause(); audio.removeAttribute('src');
      if (url) URL.revokeObjectURL(url);
    }
    return { pic, full, type, sound, set, say, stop };
  }
  return { words: (s) => words(s, Words.kind, !!window.LocalWork, Words), id, HELLO, box, reload };
})();

if (typeof module !== 'undefined') module.exports = Luma;
