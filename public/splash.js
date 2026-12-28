/* Ladebild der Lehrkraft-Seiten (teacher.html, bauen.html), der Mitmachen-Seite (index.html, auch per QR-Code) und der App-Startseite (app/launcher): Logo in der Mitte, darunter ein Ladekreis, bis die nächste Ansicht vollständig ist.
 *
 * - Steht schon im HTML, ist also ab dem ersten Bild da. Die Ansicht baut sich unsichtbar darunter auf.
 * - Überall gleich groß an gleicher Stelle, der Ring dreht nach der Uhr: Folgt eine Seite auf die andere, läuft es ohne Bruch weiter.
 *   Deshalb steht das Skript direkt hinter dem Ladebild und nicht am Ende der Seite.
 * - html.splash-intro (Start der App): Das Zeichen erscheint in der Mitte, dann kommen Name und Ring dazu. html.splash-skip: kein Ladebild.
 * - cover(theme): Ladebild einblenden (nach dem Anmelden). Das Logo wandert von seinem Platz in die Mitte. theme: hell oder dunkel wie die
 *   nächste Seite, falls sie anders ist als diese (App-Startseite).
 * - arrive(fertig, mindestens): Ansicht steht. Ist `fertig` erfüllt (ohne Angabe: keine Ladeanzeige mehr in der Ansicht) und sind Bilder und
 *   Schriften da, wandert das Logo an seinen Platz in der Ansicht und der Inhalt erscheint. Der letzte Aufruf zählt.
 *   mindestens: so viele Millisekunden steht das Logo (ohne Angabe eine Sekunde, vor der Übersicht länger; 0 beim Wiederkommen in eine laufende Sitzung).
 * - then(fn): Dialoge und Hinweise erst zeigen, wenn das Ladebild weg ist.
 * - logos: Funktion, die die Logos der eigenen Organisationen liefert ([{ name, src }], setzt teacher.js). Sie stehen gerahmt über dem QuizE-Logo.
 * Solange es steht, sind die Einblend-Animationen darunter angehalten (html.splashing in style.css). */
'use strict';
const Splash = (() => {
  const root = document.documentElement, el = document.getElementById('splash');
  const bg = el.querySelector('.splash-bg'), logo = el.querySelector('.logo'), mark = el.querySelector('.logo-mark'), name = mark.nextElementSibling, note = el.querySelector('.splash-note'), spin = el.querySelector('.splash-spin');
  const org = document.createElement('div');
  org.className = 'splash-org';
  el.append(org);
  const api = { logos: () => [] };
  let orgSig = '', orgAt = -1e9;
  const ORG_HOLD = 1200; // so lange sind die Logos der Organisationen mindestens zu sehen
  const HOLD = 1000, DASH_HOLD = 1550; // etwas Luft, damit es auch auf langsamen Geräten volle 1,5 Sekunden sind; so lange steht das Logo mindestens, vor der Übersicht länger (Logo der Organisation)
  const IN = 280, OUT = 480;
  const EASE = 'cubic-bezier(.22, .8, .24, 1)';
  let state = 'on', since = performance.now(), run = 0, covering = null, slowT = 0;
  const later = [];
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const frame = () => Promise.race([new Promise((r) => requestAnimationFrame(r)), wait(100)]); // im Hintergrund stehen die Bilder still
  const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  const done = (anims, ms) => Promise.race([Promise.allSettled(anims.map((a) => a.finished)), wait(ms + 1500)]); // Notbremse: Auf langsamen Geräten beginnt die Bewegung später
  const place = () => [...document.querySelectorAll('#app .t-top .logo, #app .auth-card .logo, #app .join-head .logo, #app .wrap > .card > .logo')].find((x) => x.checkVisibility());

  /** Verschiebung, mit der das große Logo genau auf `to` liegt (beide sind gleich aufgebaut, gemessen am Zeichen; noch ohne Verschiebung) */
  function offset(to) {
    const b = to.querySelector('.logo-mark').getBoundingClientRect(), k = b.width / mark.offsetWidth;
    const box = logo.getBoundingClientRect();
    return `translate(${b.left - box.left - mark.offsetLeft * k}px, ${b.top - box.top - mark.offsetTop * k}px) scale(${k})`;
  }
  /** Name nur mitnehmen, wenn er am Ziel auch steht (schmale Kopfzeile zeigt nur das Zeichen) */
  const named = (to) => to.querySelector('.logo-mark').nextElementSibling.getBoundingClientRect().width > 1;
  function slow() {
    clearTimeout(slowT);
    note.textContent = '';
    slowT = setTimeout(() => { note.textContent = 'Lädt noch …'; note.animate([{ opacity: 0 }, { opacity: 1 }], IN); }, 5000);
  }
  function reset() {
    for (const x of [bg, logo, mark, name, spin, org]) x.getAnimations().filter((a) => !(a instanceof CSSAnimation)).forEach((a) => a.cancel());
  }

  /** Ring nach der Uhr drehen: Auf der nächsten Seite steht er genau da, wo er hier war */
  function turn() {
    const a = spin.getAnimations().find((x) => x instanceof CSSAnimation);
    if (a) a.startTime = performance.now() - Date.now() % a.effect.getTiming().duration;
  }
  const tone = (theme) => { if (theme) el.dataset.theme = theme; else delete el.dataset.theme; };

  /** Start der App: Das native Startbild zeigt nur das Zeichen in der Mitte auf hellem Grund. Von dort geht es weiter. */
  function intro() {
    const opt = { duration: 520, easing: EASE, fill: 'backwards' }, fade = [{ opacity: 0 }, { opacity: 1 }];
    root.classList.remove('splash-intro'); // bis hierhin unsichtbar auf hellem Grund (style.css)
    const dark = getComputedStyle(bg).backgroundColor;
    const anims = [bg.animate([{ backgroundColor: '#f4f5f7' }, { backgroundColor: dark }], { duration: 320, easing: 'ease' })];
    if (reduced()) anims.push(logo.animate(fade, { ...opt, duration: IN }), spin.animate(fade, { ...opt, duration: IN }));
    else {
      const box = logo.getBoundingClientRect(), m = mark.getBoundingClientRect(), dx = box.left + box.width / 2 - m.left - m.width / 2;
      anims.push(mark.animate(fade, { duration: 160, fill: 'backwards' }),
        mark.animate([{ transform: `translateX(${dx}px) scale(1.2)` }, { transform: 'none' }], { ...opt, delay: 160 }),
        name.animate([{ opacity: 0, transform: 'translateX(-18px)' }, { opacity: 1, transform: 'none' }], { ...opt, delay: 260, duration: 420 }),
        spin.animate(fade, { ...opt, delay: 420, duration: 260 }));
    }
    return done(anims, 680);
  }

  /** Logos der Organisationen zeigen, sobald das Konto bekannt ist (höchstens drei) → fertig, wenn sie geladen sind */
  async function orgs() {
    const list = api.logos().slice(0, 3), sig = list.map((x) => x.src).join();
    if (sig === orgSig) return;
    orgSig = sig;
    const imgs = list.map((x) => { const i = new Image(); i.src = x.src; i.alt = x.name; return i; });
    org.replaceChildren();
    const ok = await Promise.race([Promise.all(imgs.map((i) => i.decode().then(() => i, () => null))), wait(4000).then(() => [])]);
    if (sig !== orgSig || state !== 'on') { if (sig === orgSig) orgSig = ''; return; }
    const seen = ok.filter(Boolean);
    if (!seen.length) return;
    org.replaceChildren(...seen.map((i) => { const f = document.createElement('span'); f.append(i); return f; }));
    org.style.setProperty('--n', seen.length);
    orgAt = performance.now();
    org.animate(reduced() ? [{ opacity: 0 }, { opacity: 1 }] : [{ opacity: 0, transform: 'translateY(10px) scale(.96)' }, { opacity: 1, transform: 'none' }], { duration: 420, easing: EASE });
  }
  function cover(theme) {
    if (state === 'on') return covering || Promise.resolve();
    run++;
    state = 'on';
    since = performance.now();
    reset();
    tone(theme);
    const from = place();
    root.classList.add('splashing');
    el.hidden = false;
    turn();
    slow();
    if (org.firstChild) orgAt = since;
    orgs();
    const opt = { duration: IN, easing: EASE, fill: 'backwards' };
    const anims = [bg, spin, org].map((x) => x.animate([{ opacity: 0 }, { opacity: 1 }], opt));
    if (from && !reduced()) {
      anims.push(logo.animate([{ transform: offset(from) }, { transform: 'none' }], opt));
      if (!named(from)) anims.push(name.animate([{ opacity: 0 }, { opacity: 1 }], opt));
      from.style.visibility = 'hidden'; // sonst stünde es kurz doppelt da
    } else anims.push(logo.animate([{ opacity: 0 }, { opacity: 1 }], opt));
    covering = done(anims, IN).then(() => { covering = null; since = performance.now(); });
    return covering;
  }

  /** Ansicht ohne eigene Meldung: fertig, sobald keine Ladeanzeige mehr zu sehen ist */
  async function settled() {
    await null; // erst fertig zeichnen lassen
    for (const end = performance.now() + 8000; performance.now() < end; await wait(40)) {
      if (![...document.querySelectorAll('#app .spinner')].some((x) => x.checkVisibility())) return;
    }
  }
  /** Schriften und sichtbare Bilder (auch Hintergründe der Vorschauen); `max` ist nur die Notbremse, falls eines nie ankommt */
  function painted(max) {
    const seen = (x) => { const r = x.getBoundingClientRect(); return r.width && r.bottom > 0 && r.top < innerHeight; };
    const list = [document.fonts ? document.fonts.ready : null];
    if (typeof Thumbs !== 'undefined') list.push(Thumbs.settled()); // Vorschaubilder der Übersicht
    for (const img of document.querySelectorAll('#app img')) if (!img.complete && seen(img)) list.push(new Promise((r) => { img.addEventListener('load', r, { once: true }); img.addEventListener('error', r, { once: true }); }));
    for (const x of document.querySelectorAll('#app .thumb [style*="url("]')) {
      const m = /url\("?([^")]+)"?\)/.exec(x.style.backgroundImage);
      if (m && seen(x)) { const i = new Image(); i.src = m[1]; list.push(i.decode().catch(() => {})); }
    }
    return Promise.race([Promise.allSettled(list), wait(max)]);
  }
  async function arrive(ready, min) {
    if (state !== 'on') return;
    const mine = ++run, now = () => mine === run && state === 'on';
    await Promise.allSettled([ready || settled(), covering, orgs()]);
    if (!now()) return;
    await painted(min === 0 ? 1500 : 8000); // zurück in eine laufende Sitzung: nicht auf Bilder warten
    const hold = min ?? (document.querySelector('#app .dash-wrap') ? DASH_HOLD : HOLD);
    await wait(Math.max(0, hold - (performance.now() - since), ORG_HOLD - (performance.now() - orgAt)));
    await frame(); await frame();
    if (now()) reveal(mine);
  }
  async function reveal(mine) {
    state = 'out';
    clearTimeout(slowT);
    note.textContent = '';
    if (typeof appNotify === 'function') appNotify('look', { dark: root.dataset.theme === 'dark' }); // App: Streifen hinter der Statusleiste wechselt mit
    const to = place();
    // Anmeldekarte: erscheint mit dem Hintergrund, ihre eigene Bewegung würde das Ziel des Logos verschieben
    document.querySelectorAll('#app .screen-in').forEach((x) => x.getAnimations().forEach((a) => a.finish()));
    root.classList.remove('splashing');
    const opt = { duration: OUT, easing: EASE, fill: 'forwards' };
    const anims = [bg.animate([{ opacity: 1 }, { opacity: 0 }], opt), spin.animate([{ opacity: 1 }, { opacity: 0 }], { ...opt, duration: 180 }), org.animate([{ opacity: 1 }, { opacity: 0 }], { ...opt, duration: 240 })];
    if (to && !reduced()) {
      anims.push(logo.animate([{ transform: 'none' }, { transform: offset(to) }], opt));
      if (!named(to)) anims.push(name.animate([{ opacity: 1 }, { opacity: 0, offset: .5 }, { opacity: 0 }], opt));
      // Beitreten mit dem Logo in der Farbe der Sitzung: am Ziel weich überblenden, sonst wechselte die Farbe mit einem Schlag
      if (to.matches('[data-accent] .logo-themed')) anims.push(logo.animate([{ opacity: 1 }, { opacity: 1, offset: .5 }, { opacity: 0 }], opt), to.animate([{ opacity: 0 }, { opacity: 0, offset: .4 }, { opacity: 1 }], { ...opt, fill: 'none' }));
      else to.style.visibility = 'hidden';
    } else anims.push(logo.animate([{ opacity: 1 }, { opacity: 0 }], opt));
    await done(anims, OUT);
    if (to) to.style.visibility = '';
    if (mine !== run || state !== 'out') return; // inzwischen wieder eingeblendet
    state = 'off';
    el.hidden = true;
    reset();
    tone();
    later.splice(0).forEach((fn) => fn());
  }
  if (root.classList.contains('splash-skip')) {
    root.classList.remove('splash-skip', 'splashing');
    el.hidden = true;
    state = 'off';
  } else {
    const first = root.classList.contains('splash-intro');
    tone(root.dataset.splash || root.dataset.theme); // fest, damit das Design einer Sitzung (am body) das Ladebild nicht umfärbt
    turn();
    slow();
    // die Zeit zählt ab dem ersten sichtbaren Bild
    covering = frame().then(frame).then(() => { since = performance.now(); return first ? intro() : null; }).then(() => { covering = null; });
  }
  // Zurück aus einer anderen Seite, die der Browser aufgehoben hat: Das Ladebild vom Weggehen löst sich auf
  addEventListener('pageshow', (e) => { if (e.persisted) api.arrive(); });
  return Object.assign(api, { cover, arrive, then: (fn) => { if (state === 'off') fn(); else later.push(fn); }, on: () => state === 'on' });
})();
