/* QuizE – geführte Tutorials (Mechanik). Die Texte und Schritte stehen in tutorials.js.
 *
 * Ein Schritt zeigt auf ein Element mit data-tour="…". Fehlt es gerade (leere Übersicht, schmaler Bildschirm,
 * andere Rechte), entfällt der Schritt. Die Tour verändert keine Daten: Sie öffnet nur Menüs (menu) und wechselt
 * Reiter (show). Mit home geht es vorher zurück auf die erste Seite des Dialogs (Knopf mit data-tour-at = offener Bereich); alle Klicks und Tasten für die App dahinter sind solange abgefangen.
 * Bewegung: Das Fenster wächst aus dem „?“ heraus, Schritte gleiten in Laufrichtung herein, am Ende zieht es sich ins „?“ zurück.
 * Den Text schreibt und spricht Luma (luma.js).
 * Bei „weniger Bewegung“ erscheint und verschwindet alles sofort. */
'use strict';

const SOFT = 'cubic-bezier(.2, .8, .25, 1)';
let tourEnd = null; // läuft gerade eine Tour? → beenden

/** „?“-Knopf: key = Name des Tutorials oder Funktion, die ihn liefert. In einem Dialog gilt die Tour nur für diesen Dialog. */
function tourBtn(key) {
  return h('button.btn.icon.ghost.tour-help', {
    type: 'button', title: 'Tutorial: diese Ansicht erklären', 'aria-label': 'Tutorial starten', 'data-tour': 'tour.help',
    onclick: (e) => startTour(typeof key === 'function' ? key() : key, e.currentTarget.closest('.modal')),
  }, '?');
}

/** Markierung an ein fertiges Element setzen (wo h() nicht direkt erreichbar ist) */
function tourMark(name, el) { el.dataset.tour = name; return el; }

function startTour(key, dialog = null) {
  const tour = TUTORIALS[key];
  if (!tour) return;
  if (tourEnd) tourEnd();
  const opener = document.activeElement;
  let steps = window.LocalWork ? tour.steps.map((s) => (s.local ? { ...s, p: s.local } : s)) : tour.steps; // bauen.html: eigene Texte
  let at = 0, lost = 0, drawn = '', raf = 0, grow = null, full = 0;
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const tabsBefore = []; // Reiter, der vor der Tour offen war
  let homeBefore = null; // Bereich eines Dialogs mit Übersicht, der vor der Tour offen war ('' = Übersicht)

  // ---- Elemente finden
  const visible = (el) => {
    if (el.checkVisibility && !el.checkVisibility({ visibilityProperty: true })) return false;
    const r = el.getBoundingClientRect();
    return r.width > 2 && r.height > 2;
  };
  const marked = (name, root = dialog || document) => [...root.querySelectorAll(`[data-tour="${name}"]`)].filter(visible);
  // Bei schmaler Ansicht steuern die Schaltflächen der ausgeblendeten Seitenleiste dieselben Bereiche wie das Menü.
  const tabControl = name => marked(name)[0] || (!dialog && document.querySelector(`.profile-page .adm-nav [data-tour="${name}"]`));
  const menuEl = () => document.querySelector('.menu-pop');
  /** Elemente eines Schritts ([] = nichts davon zu sehen) */
  function targets(s) {
    if (s.t === '@menu') return menuEl() ? [menuEl()] : [];
    const root = s.menu ? menuEl() : undefined;
    if (s.menu && !root) return [];
    return [].concat(s.t).flatMap((name) => (s.all ? marked(name, root) : marked(name, root).slice(0, 1)));
  }
  /** Lässt sich der Schritt voraussichtlich zeigen? (Menüs und Reiter öffnen sich erst unterwegs) */
  const possible = (s) => {
    if (s.home && marked(s.home).length) return true;
    if (s.show) { const b = tabControl(s.show); return !!b && !b.disabled; }
    if (s.menu) return marked(s.menu).length > 0;
    return !s.t || targets(s).length > 0;
  };

  // ---- Oberfläche
  const ring = h('i');
  const hole = h('div.tour-hole', { 'aria-hidden': 'true' }, ring);
  const count = h('span.tour-count');
  const head = h('h3#tour-h');
  // Beitreten: viele Handys in einem Raum, dort spricht Luma erst auf Knopfdruck
  const luma = Luma.box({ texts: steps.map((s) => Luma.words(s.p)), quiet: /^join/.test(key), calm });
  const bar = h('i');
  const back = h('button.btn', { type: 'button', onclick: () => move(-1) }, 'Zurück');
  const next = h('button.btn.primary', { type: 'button', onclick: () => move(1) });
  const body = h('div.tour-body', { 'aria-live': 'polite' }, head, luma.full, luma.type);
  const card = h('div.tour-card', { role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'tour-h', 'aria-describedby': 'tour-p' },
    h('div.tour-top', h('span', tour.title), luma.sound, count),
    h('div.tour-bar', { 'aria-hidden': 'true' }, bar),
    h('div.tour-talk', luma.pic, body),
    h('div.tour-acts', h('button.btn.ghost.tour-quit', { type: 'button', title: 'Tutorial beenden (Esc)', onclick: () => end() }, 'Beenden'), back, next));
  const layer = h('div.tour', hole, card);

  // ---- Ablauf
  function closeMenu() { const m = menuEl(); if (m && m._close) m._close(); }
  /** Menü bzw. Reiter für den Schritt öffnen → ist das Ziel zu sehen? */
  function prepare(s) {
    const anchor = s.menu && marked(s.menu)[0];
    const m = menuEl();
    if (m && m._anchor !== anchor) closeMenu();
    const homeBtn = s.home && marked(s.home)[0];
    if (homeBtn && homeBtn.dataset.tourAt !== s.show) homeBtn.click();
    if (s.show && !(homeBtn && homeBtn.isConnected)) {
      const b = tabControl(s.show);
      if (!b || b.disabled) return false;
      if (!b.classList.contains('on')) {
        const was = b.parentElement.querySelector('.on[data-tour]');
        if (was && !tabsBefore.length) tabsBefore.push(was.dataset.tour);
        b.click();
      }
    }
    if (s.menu) {
      if (!anchor) return false;
      if (!menuEl()) { reveal([anchor]); anchor.click(); }
    }
    return !s.t || targets(s).length > 0;
  }
  function move(dir) {
    if (at + dir >= steps.length) return end();
    if (at + dir < 0) return;
    show(at + dir, dir);
  }
  function show(i, dir) {
    while (steps.length) {
      if (i < 0) { i = 0; dir = 1; }
      if (i >= steps.length) return end();
      if (prepare(steps[i])) break;
      steps = steps.filter((_, j) => j !== i); // gerade nicht zu sehen
      if (dir < 0) i--;
    }
    if (!steps.length) return end();
    at = i; lost = 0; drawn = '';
    const s = steps[at], was = card.offsetHeight;
    if (grow) grow.cancel();
    count.textContent = `${at + 1} / ${steps.length}`;
    bar.style.width = ((at + 1) / steps.length) * 100 + '%';
    head.textContent = Luma.words(s.h);
    luma.set(Luma.words(s.p));
    back.disabled = at === 0;
    next.textContent = at === steps.length - 1 ? 'Fertig' : 'Weiter';
    full = card.offsetHeight;
    if (s.t) reveal(targets(s));
    if (!calm && begun) {
      // Höhe wächst mit, der neue Text kommt aus der Laufrichtung, der Rahmen pulst am Ziel
      if (was !== full) grow = card.animate([{ height: was + 'px', overflow: 'hidden' }, { height: full + 'px', overflow: 'hidden' }], { duration: 280, easing: SOFT });
      body.animate([{ opacity: 0, transform: `translateX(${dir * 26}px)` }, { opacity: 1, transform: 'none' }], { duration: 320, easing: SOFT });
      pulse(240);
    }
    paint();
    next.focus({ preventScroll: true });
    luma.say(Luma.words(s.p), at === steps.length - 1);
  }
  const pulse = (delay) => ring.animate([{ opacity: 0, transform: 'scale(1)' }, { opacity: .9, offset: .2 }, { opacity: 0, transform: `scale(${1 + 26 / Math.max(80, hole.offsetWidth)}, ${1 + 26 / Math.max(80, hole.offsetHeight)})` }], { duration: 900, delay, iterations: 2, easing: 'ease-out' });
  const narrow = () => innerWidth <= 640;
  function box(els) {
    const rs = els.map((el) => el.getBoundingClientRect());
    const b = { left: Math.min(...rs.map((r) => r.left)), top: Math.min(...rs.map((r) => r.top)), right: Math.max(...rs.map((r) => r.right)), bottom: Math.max(...rs.map((r) => r.bottom)) };
    return { ...b, height: b.bottom - b.top };
  }
  /** Liegt das Ziel unter einer mitlaufenden Leiste (Kopfzeile, Folienstreifen am Handy)? → deren Unterkante, sonst 0 */
  function coveredTo(el) {
    const r = el.getBoundingClientRect(), x = Math.max(1, Math.min(innerWidth - 1, (r.left + r.right) / 2));
    for (const y of [r.top + 3, (r.top + r.bottom) / 2]) {
      let c = document.elementsFromPoint(x, y).find((n) => !layer.contains(n));
      if (!c || el.contains(c) || c.contains(el)) continue;
      for (; c && !c.contains(el); c = c.parentElement) if (/sticky|fixed/.test(getComputedStyle(c).position)) return c.getBoundingClientRect().bottom;
    }
    return 0;
  }
  function stickyParent(el) {
    for (let p = el; p && p !== document.body; p = p.parentElement) if (getComputedStyle(p).position === 'sticky') return p;
    return null;
  }
  /** Ziel in den sichtbaren Bereich holen (schmal: nach oben, denn unten liegt die Erklärung) */
  function reveal(els) {
    const el = els[0];
    if (!el) return;
    const m = el.closest('.menu-pop');
    if (m && m !== el) { // langes Menü: Einträge im Menü ganz zeigen
      const b = box(els), c = m.getBoundingClientRect();
      if (b.bottom > c.bottom - 8) m.scrollTop += b.bottom - c.bottom + 8;
      else if (b.top < c.top + 8) m.scrollTop -= c.top - b.top + 8;
    }
    const cover = () => {
      for (let i = 0, to; i < 3 && (to = coveredTo(el)); i++) {
        if (stickyParent(el)) scrollTo({ top: 0, behavior: 'instant' }); // die Leiste selbst steckt unter der Kopfzeile
        else { el.style.scrollMarginBlock = to + 14 + 'px 24px'; el.scrollIntoView({ block: 'start', inline: 'nearest', behavior: 'instant' }); el.style.scrollMarginBlock = ''; }
      }
    };
    const r = box(els);
    let room = innerHeight - (narrow() ? card.offsetHeight + 24 : 16), head = el.closest('.t-top') || dialog ? 8 : 72; // nicht unter die feste Kopfzeile
    for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) { // nicht aus einem scrollenden Bereich gerutscht (Seitenleiste im Editor)
      if (p.scrollHeight <= p.clientHeight || !/auto|scroll/.test(getComputedStyle(p).overflowY)) continue;
      const c = p.getBoundingClientRect(); head = Math.max(head, c.top); room = Math.min(room, c.bottom);
    }
    if (r.top >= head && r.bottom <= room && r.left >= 0 && r.right <= innerWidth) return cover();
    el.style.scrollMarginBlock = '84px 24px';
    el.scrollIntoView({ block: narrow() || r.height > innerHeight * .5 ? 'start' : 'center', inline: 'nearest', behavior: 'instant' });
    el.style.scrollMarginBlock = '';
    cover();
  }
  /** Rahmen und Erklärung an das Ziel setzen; läuft mit jedem Bild mit (Scrollen, Drehen, Neuzeichnen) */
  function paint() {
    const s = steps[at], W = innerWidth, H = innerHeight, gap = 14;
    const cw = card.offsetWidth, ch = grow && grow.playState === 'running' ? full : card.offsetHeight;
    let r = null;
    if (s.t) {
      const els = targets(s);
      if (!els.length) { if (++lost > 40) show(at, 1); return; } // wird gerade neu gezeichnet – oder ist weg
      lost = 0;
      const b = box(els);
      const c = dialog && !s.menu ? dialog.getBoundingClientRect() : { left: 0, top: 0, right: W, bottom: H };
      r = { left: Math.max(b.left - 6, c.left, 4), top: Math.max(b.top - 6, c.top, 4), right: Math.min(b.right + 6, c.right, W - 4), bottom: Math.min(b.bottom + 6, c.bottom, H - 4) };
    }
    const sig = [W, H, cw, ch, ...(r ? [r.left, r.top, r.right, r.bottom].map(Math.round) : [])].join();
    if (sig === drawn) return;
    drawn = sig;
    hole.classList.toggle('none', !r);
    const set = (el, o) => { for (const k in o) el.style[k] = o[k] + 'px'; };
    if (!r) {
      set(hole, { left: W / 2, top: H / 2, width: 0, height: 0 });
      return set(card, { left: (W - cw) / 2, top: Math.max(8, (H - ch) / 2) });
    }
    set(hole, { left: r.left, top: r.top, width: Math.max(0, r.right - r.left), height: Math.max(0, r.bottom - r.top) });
    const x = Math.max(12, Math.min(W - cw - 12, (r.left + r.right - cw) / 2));
    const y = Math.max(12, Math.min(H - ch - 12, (r.top + r.bottom - ch) / 2));
    const low = H - ch - 12;
    // schmal: unten, außer das Ziel liegt dort und oben ist mehr Platz
    if (narrow()) return set(card, { left: (W - cw) / 2, top: r.bottom > low && r.top > H - r.bottom ? 12 : low });
    if (r.bottom + gap + ch <= H - 8) return set(card, { left: x, top: r.bottom + gap });
    if (r.top - gap - ch >= 8) return set(card, { left: x, top: r.top - gap - ch });
    if (r.right + gap + cw <= W - 8) return set(card, { left: r.right + gap, top: y });
    if (r.left - gap - cw >= 8) return set(card, { left: r.left - gap - cw, top: y });
    // Nirgends Platz: oben oder unten, links oder rechts, wo am wenigsten verdeckt ist. Füllt das Ziel fast alles: innen unten rechts
    const cut = (l, t) => Math.max(0, Math.min(l + cw, r.right) - Math.max(l, r.left)) * Math.max(0, Math.min(t + ch, r.bottom) - Math.max(t, r.top));
    const spots = [[Math.max(12, Math.min(W - cw - 12, r.right - cw - 12)), low], [W - cw - 12, low], [12, low], [x, 12], [W - cw - 12, 12], [12, 12]];
    const [left, top] = spots.reduce((m, p) => (cut(...p) < cut(...m) * .8 ? p : m));
    set(card, { left, top: Math.max(8, top) });
  }
  function loop() {
    if (dialog && !dialog.isConnected) return end();
    paint();
    if (tourEnd === end) raf = requestAnimationFrame(loop);
  }

  // ---- Tastatur und Zeiger: alles geht an die Tour, nichts an die App dahinter
  function onKeydown(e) {
    e.stopImmediatePropagation();
    if (e.key === 'Escape') { e.preventDefault(); return end(); }
    if (e.ctrlKey || e.metaKey || e.altKey || /^F\d+$/.test(e.key)) { // Browser-Kürzel bleiben, die des Editors nicht
      if (/^[sdfmyz]$/i.test(e.key)) e.preventDefault();
      return;
    }
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { e.preventDefault(); return move(e.key === 'ArrowRight' ? 1 : -1); }
    if (e.key === 'Tab') {
      e.preventDefault();
      const btns = [...card.querySelectorAll('button:not(:disabled)')];
      const i = btns.indexOf(document.activeElement) + (e.shiftKey ? -1 : 1);
      return btns[(i + btns.length) % btns.length].focus();
    }
    if ((e.key === 'Enter' || e.key === ' ') && card.contains(e.target)) return;
    e.preventDefault();
  }
  const onPointer = (e) => e.stopImmediatePropagation(); // sonst schließt ein Klick auf „Weiter“ das offene Menü
  const onPaste = (e) => { e.stopImmediatePropagation(); e.preventDefault(); };
  const onFocus = (e) => { if (!card.contains(e.target)) next.focus({ preventScroll: true }); };
  /** Weg vom Fenster zum „?“, aus dem es kommt und in dem es verschwindet */
  function toOpener() {
    const el = opener && opener.isConnected && visible(opener) ? opener : marked('tour.help')[0];
    const a = card.getBoundingClientRect(), b = el ? el.getBoundingClientRect() : { left: innerWidth / 2, top: innerHeight, width: 0, height: 0 };
    return `translate(${Math.round(b.left + b.width / 2 - a.left - a.width / 2)}px, ${Math.round(b.top + b.height / 2 - a.top - a.height / 2)}px) scale(.08)`;
  }
  function enter() {
    if (calm) return;
    card.animate([{ opacity: 0, transform: toOpener() }, { opacity: 1, offset: .35 }, { opacity: 1, transform: 'none' }], { duration: 520, easing: 'cubic-bezier(.2, 1.25, .35, 1)' });
    hole.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 320, easing: 'ease-out' });
    [...card.children].forEach((el, i) => el.animate([{ opacity: 0, transform: 'translateY(12px)' }, { opacity: 1, transform: 'none' }], { duration: 340, delay: 50 + i * 45, easing: SOFT, fill: 'backwards' }));
    pulse(420);
  }
  function leave() {
    if (calm) return layer.remove();
    layer.inert = true;
    layer.classList.add('out');
    hole.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 260, easing: 'ease-in', fill: 'forwards' });
    const a = card.animate([{ opacity: 1, transform: 'none' }, { opacity: 1, transform: 'scale(1.03)', offset: .22 }, { opacity: 0, transform: toOpener() }], { duration: 340, easing: 'cubic-bezier(.5, 0, .75, .4)', fill: 'forwards' });
    a.onfinish = a.oncancel = () => layer.remove();
    setTimeout(() => layer.remove(), 600); // Tab im Hintergrund
  }
  function end() {
    if (tourEnd !== end) return;
    tourEnd = null;
    luma.stop();
    cancelAnimationFrame(raf);
    removeEventListener('keydown', onKeydown, true);
    removeEventListener('pointerdown', onPointer, true);
    removeEventListener('paste', onPaste, true);
    removeEventListener('hashchange', end);
    document.removeEventListener('focusin', onFocus);
    leave();
    closeMenu();
    if (homeBefore != null) prepare({ home: homeKey, show: homeBefore || undefined });
    if (tabsBefore.length) { const b = tabControl(tabsBefore[0]); if (b && !b.classList.contains('on')) b.click(); }
    // Dialoge zeichnen ihren Kopf neu: dann den neuen „?“-Knopf nehmen
    const to = opener && opener.isConnected ? opener : marked('tour.help')[0];
    if (to) to.focus({ preventScroll: true });
  }

  const homeKey = steps.find((s) => s.home)?.home;
  if (homeKey) homeBefore = marked(homeKey)[0]?.dataset.tourAt || '';
  steps = steps.filter(possible);
  closeMenu();
  document.body.append(layer);
  tourEnd = end;
  addEventListener('keydown', onKeydown, true);
  addEventListener('pointerdown', onPointer, true);
  addEventListener('paste', onPaste, true);
  addEventListener('hashchange', end);
  document.addEventListener('focusin', onFocus);
  let begun = false;
  show(0, 1);
  begun = true;
  if (tourEnd === end) enter();
  raf = requestAnimationFrame(loop);
}
