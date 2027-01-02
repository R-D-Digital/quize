/* QuizE – gemeinsame Helfer für Schüler- und Lehreransicht */
'use strict';

// append()/replaceChildren()/prepend() ignorieren null/undefined/false (statt "null" als Text einzufügen)
for (const proto of [Element.prototype, DocumentFragment.prototype]) {
  for (const m of ['append', 'prepend', 'replaceChildren']) {
    const orig = proto[m];
    proto[m] = function (...nodes) { return orig.apply(this, nodes.filter((n) => n != null && n !== false).map(tx)); }; // tx: ‹Lehrkraft› → Wort der Organisation (words.js)
  }
}
const $ = (sel, root = document) => root.querySelector(sel);
/*
 * Eigene 2D-Icons (statt System-Emojis): 24er-Raster, Linienstärke 2, runde Enden.
 * Farbe = currentColor → jedes Design färbt sie selbst. Kürzel je Element:
 *   p Linie · P Fläche (zart gefüllt) + Linie · F gefüllt · c/C/f Kreis „cx cy r“ · r/R/Fr Rechteck „x y w h rx“
 */
const ICONS = {
  joinCode: [['p', 'M2 7V4a2 2 0 0 1 2-2h3m10 0h3a2 2 0 0 1 2 2v3M2 17v3a2 2 0 0 0 2 2h3m10 0h3a2 2 0 0 0 2-2v-3'], ['r', '6.5 6.5 3.5 3.5 .5'], ['r', '14 6.5 3.5 3.5 .5'], ['r', '6.5 14 3.5 3.5 .5'], ['p', 'M14 14h.1m3.4 0v3.5H14']],
  camera: [['p', 'M4 6h4l2-3h4l2 3h4a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2Z'], ['c', '12 13 4']],
  gamepad: [['R', '2.5 6.5 19 11.5 5.5'], ['p', 'M8 10v4.5'], ['p', 'M5.75 12.25h4.5'], ['f', '15 13.6 1.2'], ['f', '18 10.9 1.2']],
  qa: [['P', 'M5 2.75h14A2.75 2.75 0 0 1 21.75 5.5v9.75A2.75 2.75 0 0 1 19 18h-7.2l-4.6 3.6a.6.6 0 0 1-.95-.48V18H5a2.75 2.75 0 0 1-2.75-2.75V5.5A2.75 2.75 0 0 1 5 2.75Z'], ['p', 'M9.55 8.4a2.5 2.5 0 1 1 3.55 2.27c-.68.32-1.1.9-1.1 1.6v.48'], ['f', '12 15.25 1.25']],
  people: [['C', '9 8 3.3'], ['P', 'M2.75 20c0-3.6 2.8-6 6.25-6s6.25 2.4 6.25 6Z'], ['p', 'M15.6 4.85a3.3 3.3 0 0 1 0 6.3'], ['p', 'M17.3 14.3c2.3.6 3.95 2.6 3.95 5.7']],
  person: [['C', '12 8 3.7'], ['P', 'M4.75 20.25c0-4 3.25-6.75 7.25-6.75s7.25 2.75 7.25 6.75Z']],
  class: [['C', '12 7.5 2.9'], ['P', 'M7.25 19.5c0-3 2.1-5 4.75-5s4.75 2 4.75 5Z'], ['c', '5.25 9.75 2'], ['c', '18.75 9.75 2'], ['p', 'M2.25 18.5c0-2.1 1.2-3.5 3-3.75'], ['p', 'M21.75 18.5c0-2.1-1.2-3.5-3-3.75']],
  lock: [['R', '4.75 10.5 14.5 10.25 2.5'], ['p', 'M8 10.5V7.75a4 4 0 0 1 8 0v2.75'], ['f', '12 15.6 1.35']],
  unlock: [['R', '4.75 10.5 14.5 10.25 2.5'], ['p', 'M8 10.5V7.75a4 4 0 0 1 7.75-1.4'], ['f', '12 15.6 1.35']],
  eye: [['P', 'M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Z'], ['c', '12 12 3']],
  eyeOff: [['P', 'M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Z'], ['c', '12 12 3'], ['p', 'M4 3.5 20 20.5']],
  trophy: [['P', 'M7.5 3.75h9V9a4.5 4.5 0 0 1-9 0Z'], ['p', 'M7.5 5.75H5.25a1 1 0 0 0-1 1A3.75 3.75 0 0 0 7.7 10.5'], ['p', 'M16.5 5.75h2.25a1 1 0 0 1 1 1 3.75 3.75 0 0 1-3.45 3.75'], ['p', 'M12 13.5v3.5'], ['p', 'M8.5 20.25h7'], ['p', 'M10 17h4']],
  flag: [['p', 'M5 21V3.75'], ['P', 'M5 4.5c2.2-1.2 4.2-1.2 6.5 0s4.3 1.2 7.5 0v9c-3.2 1.2-5.2 1.2-7.5 0s-4.3-1.2-6.5 0Z']],
  timer: [['C', '12 13.5 7.75'], ['p', 'M12 13.5V9.75'], ['p', 'M9.75 2.75h4.5'], ['p', 'M12 2.75v3'], ['p', 'M18.25 7.25l1.5-1.5']],
  hourglass: [['p', 'M6.5 3h11'], ['p', 'M6.5 21h11'], ['P', 'M8 3v3.25c0 1.3.6 2.5 1.6 3.3L12 12l2.4-2.45A4.2 4.2 0 0 0 16 6.25V3Z'], ['p', 'M8 21v-3.25c0-1.3.6-2.5 1.6-3.3L12 12l2.4 2.45a4.2 4.2 0 0 1 1.6 3.3V21']],
  pause: [['Fr', '6.25 4.75 4 14.5 1.3'], ['Fr', '13.75 4.75 4 14.5 1.3']],
  copy: [['R', '8.75 8.75 12 12 2.25'], ['p', 'M15.25 5.5V5.25a2 2 0 0 0-2-2H5.25a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h.25']],
  trash: [['p', 'M3.75 6.25h16.5'], ['p', 'M9 6.25V4.5a1.25 1.25 0 0 1 1.25-1.25h3.5A1.25 1.25 0 0 1 15 4.5v1.75'], ['P', 'M5.75 6.25l.9 13a2 2 0 0 0 2 1.85h6.7a2 2 0 0 0 2-1.85l.9-13Z'], ['p', 'M10 10.5v6'], ['p', 'M14 10.5v6']],
  play: [['F', 'M8 5.3v13.4a1.1 1.1 0 0 0 1.68.94l10.7-6.7a1.1 1.1 0 0 0 0-1.88L9.68 4.36A1.1 1.1 0 0 0 8 5.3Z']],
  stop: [['Fr', '5.75 5.75 12.5 12.5 2.2']],
  volume: [['P', 'M3.75 9.25h3.5L12 5.25v13.5l-4.75-4H3.75Z'], ['p', 'M15.75 9a4.25 4.25 0 0 1 0 6'], ['p', 'M18.5 6.25a8 8 0 0 1 0 11.5']],
  volumeLow: [['P', 'M3.75 9.25h3.5L12 5.25v13.5l-4.75-4H3.75Z'], ['p', 'M15.75 9a4.25 4.25 0 0 1 0 6']],
  mute: [['P', 'M3.75 9.25h3.5L12 5.25v13.5l-4.75-4H3.75Z'], ['p', 'M16 9.5l5 5'], ['p', 'M21 9.5l-5 5']],
  music: [['p', 'M9 17.5V5.75l11-2.25V15.5'], ['C', '6.5 17.5 2.5'], ['C', '17.5 15.5 2.5']],
  phone: [['R', '6.25 2.5 11.5 19 2.6'], ['p', 'M10.5 18.25h3']],
  monitor: [['R', '2.5 4 19 13 2.2'], ['p', 'M8.5 21h7'], ['p', 'M12 17v4']],
  notes: [['R', '4.75 3 14.5 18 2.2'], ['p', 'M8.5 8h7'], ['p', 'M8.5 12h7'], ['p', 'M8.5 16h4']],
  ballot: [['p', 'M8 12.5V4.25a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v8.25'], ['p', 'M10 7.75l1.5 1.5 2.75-3'], ['P', 'M3.5 12.5h17v6.75a1.5 1.5 0 0 1-1.5 1.5H5a1.5 1.5 0 0 1-1.5-1.5Z'], ['p', 'M9 16.5h6']],
  image: [['R', '3 4.5 18 15 2.2'], ['c', '8.5 9.5 1.7'], ['p', 'M21 15.5l-5-5L7.25 19.25']],
  pace: [['p', 'M3.75 17a8.25 8.25 0 1 1 16.5 0'], ['p', 'M12 17l4.25-5'], ['f', '12 17 1.6'], ['p', 'M6.2 11.2l1.1.8'], ['p', 'M12 8.75v1.3']],
  home: [['p', 'M3.25 11.25 12 4l8.75 7.25'], ['P', 'M5.75 9.5V20h12.5V9.5L12 4.5Z'], ['p', 'M10 20v-5h4v5']],
  'fullscreen-exit': [['p', 'M9 4v5H4'], ['p', 'M20 9h-5V4'], ['p', 'M15 20v-5h5'], ['p', 'M4 15h5v5']],
  fullscreen: [['p', 'M4 9V4h5'], ['p', 'M15 4h5v5'], ['p', 'M20 15v5h-5'], ['p', 'M9 20H4v-5']],
  reset: [['p', 'M4.75 12a7.25 7.25 0 1 0 2.1-5.1'], ['p', 'M4.5 3.75v4.5H9']],
  warning: [['P', 'M10.3 4.1a2 2 0 0 1 3.4 0l7.6 13.2a2 2 0 0 1-1.7 3H4.4a2 2 0 0 1-1.7-3Z'], ['p', 'M12 9.5v4.5'], ['f', '12 17.1 1.2']],
  qr: [['R', '3.5 3.5 7 7 1.5'], ['R', '13.5 3.5 7 7 1.5'], ['R', '3.5 13.5 7 7 1.5'], ['Fr', '13.5 13.5 3 3 .6'], ['Fr', '17.5 17.5 3 3 .6'], ['Fr', '17.5 13.5 3 3 .6'], ['Fr', '13.5 17.5 3 3 .6']],
  close: [['p', 'M6 6l12 12'], ['p', 'M18 6 6 18']],
  check: [['p', 'M4.5 12.5l5 5L19.5 7']],
  prev: [['p', 'M15 5l-7 7 7 7']],
  next: [['p', 'M9 5l7 7-7 7']],
  up: [['p', 'M5 15l7-7 7 7']],
  down: [['p', 'M5 9l7 7 7-7']],
  arrowRight: [['p', 'M4 12h15'], ['p', 'M13 6l6 6-6 6']],
  arrowLeft: [['p', 'M20 12H5'], ['p', 'M11 6l-6 6 6 6']],
  plus: [['p', 'M12 5v14'], ['p', 'M5 12h14']],
  edit: [['P', 'M4 20l1-4.5L15.5 5a2.12 2.12 0 0 1 3 3L8 18.5Z'], ['p', 'M13.5 7l3 3']],
  star: [['P', 'M12 3.25l2.7 5.5 6.05.88-4.38 4.27 1.03 6.03L12 17.08l-5.4 2.85 1.03-6.03L3.25 9.63l6.05-.88Z']],
  target: [['C', '12 12 8.75'], ['c', '12 12 5'], ['f', '12 12 1.9']],
  book: [['P', 'M2.75 5.5c3.1-1.3 6.2-1.1 9.25.9 3.05-2 6.15-2.2 9.25-.9v13.25c-3.1-1.3-6.2-1.1-9.25.9-3.05-2-6.15-2.2-9.25-.9Z'], ['p', 'M12 6.4v13.25']],
  film: [['R', '2.75 4.75 18.5 14.5 2.4'], ['F', 'M10 9.1v5.8a.6.6 0 0 0 .9.5l4.6-2.9a.6.6 0 0 0 0-1l-4.6-2.9a.6.6 0 0 0-.9.5Z']],
  repeat: [['p', 'M17 3.5l3 3-3 3'], ['p', 'M20 6.5H8.5a4.5 4.5 0 0 0-4.5 4.5v.5'], ['p', 'M7 20.5l-3-3 3-3'], ['p', 'M4 17.5h11.5a4.5 4.5 0 0 0 4.5-4.5v-.5']],
  slide: [['R', '2.75 4.25 18.5 12.5 2'], ['p', 'M12 16.75V20'], ['p', 'M8.5 20h7'], ['p', 'M7 9h6'], ['p', 'M7 12.25h9']],
  slides: [['R', '2.75 4.5 18.5 15 2'], ['p', 'M9 4.5v15'], ['p', 'M5.5 8.5h1'], ['p', 'M5.5 12h1'], ['p', 'M5.5 15.5h1']],
  folder: [['P', 'M3 7a2 2 0 0 1 2-2h3.8a1.5 1.5 0 0 1 1.17.56L11.2 7.5H19a2 2 0 0 1 2 2V18a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z']],
  ban: [['c', '12 12 8.5'], ['p', 'M6 6l12 12']],
  sparkle: [['P', 'M11 3.5c.7 4.5 3 6.8 7.5 7.5-4.5.7-6.8 3-7.5 7.5-.7-4.5-3-6.8-7.5-7.5 4.5-.7 6.8-3 7.5-7.5Z'], ['F', 'M19 15.5c.3 1.7 1 2.4 2.75 2.75-1.75.3-2.45 1-2.75 2.75-.3-1.75-1-2.45-2.75-2.75 1.75-.35 2.45-1.05 2.75-2.75Z']],
  shirt: [['P', 'M8.25 3.5 3.5 6.25l2 4.25 2.25-1.1v11.1h8.5V9.4l2.25 1.1 2-4.25L15.75 3.5c-.6 1.6-2 2.5-3.75 2.5s-3.15-.9-3.75-2.5Z']],
  choice: [['Fr', '3.5 13 4.25 7.5 1'], ['Fr', '9.9 5 4.25 15.5 1'], ['Fr', '16.25 9.5 4.25 11 1']],
  'cloud-off': [['p', 'M2 2l20 20M6.5 6.5A6 6 0 0 0 5 10a4.5 4.5 0 0 0 2 9h10M10 4.2A6.5 6.5 0 0 1 18 10a4.5 4.5 0 0 1 2.5 7']],
  cloud: [['P', 'M7 19a4.5 4.5 0 0 1-.6-8.96A6 6 0 0 1 17.9 9.2 4.9 4.9 0 0 1 17.5 19Z']],
  scale: [['p', 'M4 12h16'], ['C', '14.5 12 2.75'], ['p', 'M4 7h3'], ['p', 'M4 17h3'], ['p', 'M17 7h3'], ['p', 'M17 17h3']],
  match: [['Fr', '3 4 6.5 5.5 1.5'], ['Fr', '14.5 14.5 6.5 5.5 1.5'], ['R', '14.5 4 6.5 5.5 1.5'], ['R', '3 14.5 6.5 5.5 1.5'], ['p', 'M9.5 7.2 14.5 16.8']],
  baskets: [['Fr', '9.250 2.750 5.500 4.500 1.250'], ['p', 'M12 9.500v2.500'], ['P', 'M3 14.500h7.500l-1 6h-5.500Z'], ['P', 'M13.500 14.500H21l-1 6h-5.500Z']],
  gap: [['p', 'M3 8.5h4'], ['R', '9 5.75 8 5.5 1.5'], ['p', 'M19.5 8.5H21'], ['p', 'M3 16h9'], ['p', 'M15 16h6']],
  ranking: [['p', 'M9.5 6.5h10'], ['p', 'M9.5 12h10'], ['p', 'M9.5 17.5h10'], ['f', '5 6.5 1.6'], ['f', '5 12 1.6'], ['f', '5 17.5 1.6']],
  link: [['p', 'M10 13.5a4.5 4.5 0 0 0 6.8.5l2.9-2.9a4.5 4.5 0 0 0-6.4-6.4l-1.6 1.6'], ['p', 'M14 10.5a4.5 4.5 0 0 0-6.8-.5l-2.9 2.9a4.5 4.5 0 0 0 6.4 6.4l1.6-1.6']],
  file: [['P', 'M14 2.75H7A2.25 2.25 0 0 0 4.75 5v14A2.25 2.25 0 0 0 7 21.25h10A2.25 2.25 0 0 0 19.25 19V8Z'], ['p', 'M14 2.75V8h5.25'], ['p', 'M8.5 13h7'], ['p', 'M8.5 16.5h5']],
  send: [['P', 'M21 3 3 10.5l7.25 2.25L12.5 20Z'], ['p', 'M21 3 10.25 12.75']],
  palette: [['p', 'M12 3.5a8.5 8.5 0 1 0 0 17c1.5 0 2-1.100 1.500-2.200-.6-1.300.300-2.500 1.800-2.500h2c1.900 0 3.200-1.500 3.200-3.500C20.500 7.200 16.700 3.500 12 3.500z'], ['c', '7.800 11.500 .8'], ['c', '11 7.700 .8'], ['c', '15.600 8.700 .8']],
  outline: [['c', '5 6 1.9'], ['p', 'M10 6h10.5'], ['c', '5 12 1.9'], ['p', 'M10 12h10.5'], ['c', '5 18 1.9'], ['p', 'M10 18h10.5']],
  tools: [['P', 'M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94Z']],
  groups: [['C', '7 7.5 2.4'], ['C', '17 7.5 2.4'], ['C', '12 15 2.4'], ['p', 'M3 13.5c.4-1.6 1.9-2.6 4-2.6'], ['p', 'M21 13.5c-.4-1.6-1.9-2.6-4-2.6'], ['p', 'M7.5 21.25c.4-1.9 2.2-3.1 4.5-3.1s4.1 1.2 4.5 3.1']],
  globe: [['c', '12 12 8.75'], ['p', 'M3.5 12h17'], ['p', 'M12 3.25c5 5 5 12.500 0 17.500'], ['p', 'M12 3.250c-5 5-5 12.500 0 17.500']],
  medal: [['p', 'M8.75 10.75 6 3.25h4l2 5'], ['p', 'M15.25 10.75 18 3.25h-4l-1.25 3.1'], ['C', '12 15 5.75']],
};
/** icon('people') → <svg class="ico ico-people"> (dekorativ; Bedeutung steht im Text, title oder aria-label daneben) */
function icon(name, cls = '') {
  const ns = 'http://www.w3.org/2000/svg';
  const el = (tag, at) => { const n = document.createElementNS(ns, tag); for (const k in at) n.setAttribute(k, at[k]); return n; };
  const svg = el('svg', { viewBox: '0 0 24 24', class: `ico ico-${name}${cls ? ' ' + cls : ''}`, 'aria-hidden': 'true', focusable: 'false',
    fill: 'none', stroke: 'currentColor', 'stroke-width': '2', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' });
  const duo = { fill: 'currentColor', 'fill-opacity': '.16' }, solid = { fill: 'currentColor', stroke: 'none' };
  if (typeof LUCIDE_ICONS !== 'undefined' && Object.hasOwn(LUCIDE_ICONS, name)) {
    for (const [tag, attrs] of LUCIDE_ICONS[name]) svg.append(el(tag, attrs));
    return svg;
  }
  for (const [k, v] of ICONS[name] || []) {
    const n = v.split(' ');
    if (k === 'p' || k === 'P' || k === 'F') svg.append(el('path', { d: v, ...(k === 'P' ? duo : k === 'F' ? solid : {}) }));
    else if (/^[cCf]$/.test(k)) svg.append(el('circle', { cx: n[0], cy: n[1], r: n[2], ...(k === 'C' ? duo : k === 'f' ? solid : {}) }));
    else svg.append(el('rect', { x: n[0], y: n[1], width: n[2], height: n[3], rx: n[4] || 0, ...(k === 'R' ? duo : k === 'Fr' ? solid : {}) }));
  }
  return svg;
}
/**
 * Sprache der Oberfläche: Standard ist die der Organisation (follow), eine eigene Wahl gilt für dieses Gerät (set). Der Server liefert Skripte und Seiten dann übersetzt aus
 * (lang.js, lang/*.json). Ohne Server-Angabe (App-Pakete) gibt es nur Deutsch und keine Auswahl.
 */
const Lang = {
  now: document.documentElement.lang || 'de',
  list: (document.documentElement.dataset.langs || '').split(' ').filter((l) => /^[a-z]{2}$/.test(l)),
  /** Name einer Sprache, ohne Angabe in ihr selbst („English“) */
  name(l, as = l) { try { const n = new Intl.DisplayNames([as], { type: 'language' }).of(l); return n[0].toUpperCase() + n.slice(1); } catch { return l; } },
  set(l) {
    if (l === this.now) return;
    if (window.QZ_APP) { // lokaler Modus der App: eine fertige Seite je Sprache, config.js merkt sich die Wahl (app/tools/copy-web.js)
      try { localStorage.setItem('quize:lang', l); } catch { /* gilt dann bis zum Verlassen */ }
      return location.replace(`bauen${l === 'de' ? '' : '-' + l}.html${location.hash}`);
    }
    this.hold('');
    document.cookie = `qz_lang=${l}; path=/; max-age=2592000; samesite=lax`;
    location.reload();
  },
  /** Standardsprache l der Organisation übernehmen, außer es wurde selbst eine gewählt. true = die Seite lädt neu (url: diese Adresse) */
  follow(l, url = '') {
    if (window.QZ_APP || document.querySelector('meta[name=quize-player]')) return false;
    if (!l || l === this.now || !this.list.includes(l) || this.playing() || /(^|; )qz_lang=/.test(document.cookie)) return false;
    document.cookie = `qz_org=${l}; path=/; samesite=lax`;
    if (!document.cookie.includes('qz_org=' + l)) return false; // Cookies gesperrt: nicht endlos neu laden
    if (url) location.replace(url); else location.reload();
    return true;
  },
  /** Sprache der laufenden Sitzung (Cookie qz_play), solange sie von der sonst gültigen abweicht */
  playing: () => (/(?:^|; )qz_play=([a-z]{2})/.exec(document.cookie) || [])[1] || '',
  hold(l) { if (l !== this.playing()) document.cookie = `qz_play=${l}; path=/; samesite=lax${l ? '' : '; max-age=0'}`; },
  /** Beim Start festgelegte Sprache einer Sitzung übernehmen (info aus /api/s/…); ohne info oder ohne feste Sprache gilt wieder die übliche. true = die Seite lädt neu */
  session(info, url = '') {
    if (window.QZ_APP || document.querySelector('meta[name=quize-player]')) return false;
    const l = info?.langFixed && this.list.includes(info.lang) ? info.lang : '';
    if (l ? l === this.now : !this.playing()) return l ? false : this.follow(info?.lang, url);
    this.hold(l);
    if (this.playing() !== l) return false; // Cookies gesperrt: nicht endlos neu laden
    if (url) location.replace(url); else location.reload();
    return true;
  },
};
/** Version der Schnittstelle zwischen Teilnehmeransicht und Server, geht beim Beitreten mit. Dieselbe Zahl steht in server.js; nur erhöhen, wenn alte und neue Fassung nicht mehr zusammen spielen können */
const PLAYER_API = 1;
/**
 * Veraltete Teilnehmeransicht (Tab war beim Update des Servers offen): still neu laden, nie mitten im Spiel.
 * own = Fingerabdruck dieser Seite, vom Server eingesetzt. In der mitgelieferten Ansicht der App fehlt er, dort hilft Neuladen nicht.
 */
const Front = {
  own: (/^[0-9a-f]{16}$/.exec(document.documentElement.dataset.front || '') || [''])[0],
  latest: null,
  old(front = this.latest) { return !!(this.own && front?.v && front.v !== this.own && window.parent === window); },
  /** true = die Seite lädt neu (url: diese Adresse). Je Stand nur einmal, damit ein Zwischenspeicher unterwegs keine Schleife auslöst */
  reload(front = this.latest, url = '') {
    if (!this.old(front)) return false;
    try {
      if (sessionStorage.getItem('qz:front') === front.v) return false;
      sessionStorage.setItem('qz:front', front.v);
    } catch { return false; } // Speicher gesperrt: lieber alt als endlos neu laden
    if (url) location.replace(url); else location.reload();
    return true;
  },
};
{ // Zwei Tabs, zwei Sprachen: Nachgeladene Skripte sollen zu der Seite passen, die gerade benutzt wird
  const held = Lang.playing();
  addEventListener('focus', () => { if (!window.QZ_APP) Lang.hold(held); });
}
/** Flaggen der Sprachauswahl: Streifen [quer?, Farben …] oder eigene Zeichnung; ohne Eintrag erscheint die Weltkugel */
const FLAGS = {
  de: [1, '#1c1c1e', '#d8232a', '#ffce00'], fr: [0, '#1f3f9a', '#fff', '#e1343f'], it: [0, '#12924a', '#fff', '#ce2b37'], nl: [1, '#ae1c28', '#fff', '#21468b'],
  es: [1, '#c60b1e', '#ffc400', '#c60b1e'], pl: [1, '#fff', '#dc143c'], uk: [1, '#0057b7', '#ffd700'],
  en: '<path fill="#1f3a7d" d="M0 0h24v16H0z"/><path stroke="#fff" stroke-width="3.2" d="m0 0 24 16M24 0 0 16"/><path stroke="#cf2438" stroke-width="1.2" d="m0 0 24 16M24 0 0 16"/><path stroke="#fff" stroke-width="5.4" d="M12 0v16M0 8h24"/><path stroke="#cf2438" stroke-width="3" d="M12 0v16M0 8h24"/>',
};
function langFlag(l) {
  const f = FLAGS[l];
  if (!f) return icon('globe');
  const [row, ...c] = f, n = c.length;
  const el = h('span.lang-flag', { 'aria-hidden': 'true' });
  el.innerHTML = `<svg viewBox="0 0 24 16">${typeof f === 'string' ? f : c.map((x, i) => (row ? `<path fill="${x}" d="M0 ${16 * i / n}h24v${16 / n}H0z"/>` : `<path fill="${x}" d="M${24 * i / n} 0h${24 / n}v16h-${24 / n}z"/>`)).join('')}</svg>`;
  return el;
}
/** Sprachauswahl oben in der Ecke (Mitmachen, Anmelden): Flagge und Kürzel, beim Antippen klappt die Liste auf */
function langPick() {
  if (Lang.list.length < 2) return null;
  const face = (l) => [langFlag(l), h('b', l.toUpperCase())];
  const btn = h('button.btn.ghost', { type: 'button', 'aria-haspopup': 'true', 'aria-expanded': 'false', 'aria-label': `Langue : ${Lang.name(Lang.now)}`, title: 'Langue' }, face(Lang.now), icon('down'));
  const items = Lang.list.map((l) => h('button' + (l === Lang.now ? '.on' : ''), { type: 'button', lang: l, title: Lang.name(l), 'aria-label': Lang.name(l), 'aria-current': l === Lang.now ? 'true' : null,
    onclick: () => { toggle(false); Lang.set(l); } }, face(l)));
  const list = h('div.lang-list', { hidden: true }, items);
  const el = h('div.lang-pick', { onkeydown: (e) => {
    const step = { ArrowDown: 1, ArrowUp: -1 }[e.key];
    if (e.key === 'Escape' && !list.hidden) { toggle(false); btn.focus(); }
    if (!step) return;
    e.preventDefault();
    toggle(true);
    const at = items.indexOf(document.activeElement);
    items[at < 0 ? Lang.list.indexOf(Lang.now) : (at + step + items.length) % items.length].focus();
  } }, btn, list);
  const outside = (e) => { if (!el.contains(e.target)) toggle(false); };
  function toggle(on) {
    list.hidden = !on;
    btn.setAttribute('aria-expanded', String(on));
    document[on ? 'addEventListener' : 'removeEventListener']('pointerdown', outside);
  }
  btn.addEventListener('click', () => toggle(list.hidden));
  return el;
}
const qaIcon = () => icon('qa', 'i-qa');
/**
 * Arbeitsformen (Werkzeug „Arbeitsform“ beim Präsentieren): Symbol unten links am Beamer und auf allen Handys.
 * Symbole 48×48, Linien in currentColor (wie ICONS): p Linie · P Fläche zart + Linie · C Kreis zart · f Punkt · t Zahl „x y n“
 */
const METHODS = {
  einzel: { name: 'Travail individuel', hint: 'Chacun pour soi', d: [['C', '24 14 5'], ['p', 'M14 31v-3a10 10 0 0 1 20 0v3'], ['R', '8 31 32 10 2']] },
  partner: { name: 'Travail en binôme', hint: 'Travailler à deux', d: [['C', '15.5 15 4.5'], ['C', '32.5 15 4.5'], ['p', 'M7 31v-2.5a8.5 8.5 0 0 1 17 0V31'], ['p', 'M24 31v-2.5a8.5 8.5 0 0 1 17 0V31'], ['R', '4 31 40 10 2']] },
  gruppe: { name: 'Travail en groupe', hint: 'Travailler en groupe', d: [['C', '10.5 17.5 4'], ['C', '37.5 17.5 4'], ['p', 'M3 31v-2a7.5 7.5 0 0 1 11.2-6.5'], ['p', 'M45 31v-2a7.5 7.5 0 0 0-11.2-6.5'], ['C', '24 13 4.5'], ['p', 'M15.5 31v-3.5a8.5 8.5 0 0 1 17 0V31'], ['R', '3 31 42 10 2']] },
  plenum: { name: 'En plénière', hint: 'En discuter ensemble', d: [['P', 'M6 6h20a3 3 0 0 1 3 3v10a3 3 0 0 1-3 3H15l-6 5v-5H6a3 3 0 0 1-3-3V9a3 3 0 0 1 3-3Z'], ['f', '10 14 1.5'], ['f', '16 14 1.5'], ['f', '22 14 1.5'], ['P', 'M24 24h18a3 3 0 0 1 3 3v9a3 3 0 0 1-3 3h-2v5l-6-5H24a3 3 0 0 1-3-3v-9a3 3 0 0 1 3-3Z'], ['p', 'M27 31.5h12']] },
  kreis: { name: 'Discussion en cercle', hint: 'Tout le monde entre dans le cercle', d: [['P', 'M24 15a9 9 0 1 1 0 18 9 9 0 0 1 0-18Z'], ['C', '41 24 3.5'], ['C', '32.5 38.7 3.5'], ['C', '15.5 38.7 3.5'], ['C', '7 24 3.5'], ['C', '15.5 9.3 3.5'], ['C', '32.5 9.3 3.5']] },
  vortrag: { name: 'Écouter', hint: 'Regard vers l’avant', d: [['R', '17 6 27 20 2'], ['p', 'M22 12h11'], ['p', 'M22 17h17'], ['p', 'M22 21.5h8'], ['C', '10 24 4'], ['p', 'M3 42v-4a7 7 0 0 1 14 0v4'], ['p', 'M14.5 32 21 25.5']] },
  still: { name: 'Travail silencieux', hint: 'Travailler en silence', d: [['P', 'M8 18h6l9-7v26l-9-7H8a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2Z'], ['p', 'M31 19l10 10'], ['p', 'M41 19 31 29']] },
  lesen: { name: 'Temps de lecture', hint: 'Lire tranquillement', d: [['P', 'M24 12c-4-3-10-4-18-3v27c8-1 14 0 18 3Z'], ['P', 'M24 12c4-3 10-4 18-3v27c-8-1-14 0-18 3Z'], ['p', 'M29 16.5h8'], ['p', 'M29 21.5h8'], ['p', 'M29 26.5h8'], ['p', 'M11 16.5h8'], ['p', 'M11 21.5h6']] },
  frei: { name: 'Travail autonome', hint: 'Choisissez votre tâche', d: [['P', 'M7 11l16-3 4.5 25-16 3Z'], ['R', '13 14 19 26 1.5'], ['p', 'M17.5 33c2-7 5-7 4.5-1.5s3.2.5 4.5-2'], ['P', 'M38.5 6.5l4 3.5L30 27l-5.5 2.5 1.5-6Z'], ['p', 'M36 10l4 3.5']] },
  woche: { name: 'Plan de travail de la semaine', hint: 'Poursuivre le plan de travail de la semaine', d: [['R', '5 9 38 32 3'], ['p', 'M5 17h38'], ['p', 'M14 5v7'], ['p', 'M34 5v7'], ['p', 'M14.5 17v24'], ['p', 'M24 17v24'], ['p', 'M33.5 17v24'], ['p', 'M8 22l3.5 3.5M11.5 22 8 25.5'], ['p', 'M26.5 23.5l2.3 2.3 4-4.6'], ['p', 'M17.5 31l3.5 3.5M21 31l-3.5 3.5'], ['p', 'M37 30l3.5 3.5M40.5 30 37 33.5']] },
  stationen: { name: 'Ateliers tournants', hint: 'De station en station', d: [['d', 'M14 33 16 19M22 14l7 15M36 29l3-12'], ['C', '11 37 5'], ['C', '18 13 5'], ['C', '32.5 33 5'], ['C', '40 12 5'], ['t', '11 39.4 1'], ['t', '18 15.4 2'], ['t', '32.5 35.4 3'], ['t', '40 14.4 4']] },
  recherche: { name: 'Recherche', hint: 'Chercher des informations', d: [['R', '5 5 26 37 3'], ['f', '18 37.5 1.3'], ['p', 'M10 12h16'], ['p', 'M10 17h10'], ['P', 'M33 19a8 8 0 1 1 0 16 8 8 0 0 1 0-16Z'], ['p', 'M39 33l5.5 5.5']] },
  experiment: { name: 'Expérience', hint: 'Essayer et observer', d: [['p', 'M18 6h12'], ['P', 'M21 6v11L10.3 36.8A3 3 0 0 0 13 41.5h22a3 3 0 0 0 2.7-4.7L27 17V6'], ['p', 'M14.5 29.5h19'], ['f', '21 35 1.6'], ['f', '27 33.5 1.1'], ['f', '25 24 1']] },
  pause: { name: 'Pause', hint: 'Reprenez votre souffle', d: [['P', 'M8 20h25v8a10 10 0 0 1-10 10h-5A10 10 0 0 1 8 28Z'], ['p', 'M33 23h2.5a4 4 0 0 1 0 8H33'], ['p', 'M15 8c-2 2.7 2 4.6 0 7.5'], ['p', 'M21 8c-2 2.7 2 4.6 0 7.5'], ['p', 'M27 8c-2 2.7 2 4.6 0 7.5'], ['p', 'M5 43h31']] },
};
/** methodIcon('partner') → <svg class="m-ico"> (dekorativ; der Name steht daneben) */
function methodIcon(key) {
  const ns = 'http://www.w3.org/2000/svg';
  const el = (tag, at) => { const n = document.createElementNS(ns, tag); for (const k in at) n.setAttribute(k, at[k]); return n; };
  const svg = el('svg', { viewBox: '0 0 48 48', class: 'm-ico', 'aria-hidden': 'true', focusable: 'false',
    fill: 'none', stroke: 'currentColor', 'stroke-width': '2.2', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' });
  const duo = { fill: 'currentColor', 'fill-opacity': '.14' };
  for (const [k, v] of (METHODS[key] || {}).d || []) {
    const n = v.split(' ');
    if (k === 'p' || k === 'P') svg.append(el('path', { d: v, ...(k === 'P' ? duo : {}) }));
    else if (k === 'd') svg.append(el('path', { d: v, 'stroke-dasharray': '1 4.2', opacity: '.75' }));
    else if (k === 'C' || k === 'f') svg.append(el('circle', { cx: n[0], cy: n[1], r: n[2], ...(k === 'C' ? duo : { fill: 'currentColor', stroke: 'none' }) }));
    else if (k === 'R') svg.append(el('rect', { x: n[0], y: n[1], width: n[2], height: n[3], rx: n[4] || 0, ...duo }));
    else if (k === 't') { const t = el('text', { x: n[0], y: n[1], 'text-anchor': 'middle', 'font-size': '7', 'font-weight': '900', fill: 'currentColor', stroke: 'none' }); t.textContent = n[2]; svg.append(t); }
  }
  return svg;
}
/** Plätze für eine nach Punkten absteigend sortierte Liste (oder deren Anfang): gleiche Punkte = gleicher Platz,
 *  danach zählt die Anzahl davor (10, 10, 8 → 1, 1, 3). Ein mitgelieferter Platz (rank vom Server) hat Vorrang. */
function withRanks(list) {
  let rank = 0, last = null;
  return (list || []).map((p, i) => { if (p.score !== last) { rank = i + 1; last = p.score; } return { ...p, rank: p.rank || rank }; });
}
/** Medaille mit Platzzahl (1–3: Gold, Silber, Bronze) */
function medalIcon(rank) {
  const svg = icon('medal', 'medal-' + rank);
  const t = document.createElementNS('http://www.w3.org/2000/svg', 'text');
  for (const [k, v] of Object.entries({ x: 12, y: 17.6, 'text-anchor': 'middle', 'font-size': 7.5, 'font-weight': 900, fill: 'currentColor', stroke: 'none' })) t.setAttribute(k, v);
  t.textContent = String(rank);
  svg.append(t);
  return svg;
}
const kindIcon = (q) => icon(qInfo(q).icon || 'qa');
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

// Rennwagen von der Seite, Fahrtrichtung rechts.
const RACE_CAR = '<svg viewBox="0 0 128 46"><path d="M4 8h20v5h-7l3 13H9L11 13H4z" fill="#ffd45c"/><path d="M8 26c16-9 28-11 40-11l9-8h15l11 10c17 1 31 6 39 14v5H8z" fill="#ff4f5e"/><path d="M56 15l6-5h8l7 6z" fill="#17213f"/><g class="helmet"><circle cx="66" cy="9" r="6" fill="#fff"/><path d="M66 7h6v4h-5z" fill="#17213f"/></g><path d="M44 25h44" stroke="#fff" stroke-width="4" stroke-linecap="round"/><g fill="#11182c" stroke="#dfe6f7" stroke-width="3"><circle cx="28" cy="34" r="10"/><circle cx="100" cy="34" r="10"/></g></svg>';
function sprintRoad(car = h('span.mg-car', { html: RACE_CAR })) {
  return h('span.mg-road', { 'aria-hidden': 'true' }, car);
}

/** Element-Builder: h('div.card#x', {onclick}, 'Text', child) – Texte immer als textContent (XSS-sicher) */
function h(tag, attrs, ...children) {
  const m = tag.match(/^([a-z0-9]+)?((?:[.#][\w-]+)*)$/i);
  const el = document.createElement(m[1] || 'div');
  (m[2].match(/[.#][\w-]+/g) || []).forEach((p) => (p[0] === '.' ? el.classList.add(p.slice(1)) : (el.id = p.slice(1))));
  if (attrs && (typeof attrs !== 'object' || attrs instanceof Node || Array.isArray(attrs))) { children.unshift(attrs); attrs = null; }
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'style' && typeof v === 'object') {
      for (const [sk, sv] of Object.entries(v)) {
        if (sv == null) continue;
        if (sk.startsWith('--')) el.style.setProperty(sk, String(sv)); // CSS-Variablen
        else el.style[sk] = sv;
      }
    }
    else if (k === 'class') el.className += ' ' + v;
    else if (k === 'html') el.innerHTML = v; // nur für eigene, statische Icons verwenden!
    else if (k in el && k !== 'list' && typeof v !== 'string') el[k] = v;
    else el.setAttribute(k, v === true ? '' : k === 'value' ? v : tx(v)); // value: eigene Eingaben nie ändern
  }
  for (const c of children.flat(Infinity)) {
    if (c == null || c === false) continue;
    el.append(c instanceof Node ? c : document.createTextNode(tx(String(c))));
  }
  return el;
}

// ---------------------------------------------------------------- Plattform: Browser oder App
// Im Browser kommt die Oberfläche vom Schulserver selbst: Server-Aufrufe bleiben relativ (wie bisher).
// In der App läuft sie unter eigener Herkunft (capacitor://localhost); die Hülle setzt vor allen Skripten
// window.__QZ_SERVER__ auf die Adresse des Schulservers. Siehe docs/App-Plan.md.
//   QZ.url('/api/…')  Server-Aufrufe, Bilder, Seiten des Servers – im Browser unverändert relativ
//   QZ.link('/123456') Adressen für andere Geräte (QR-Codes, Teilen) – immer vollständig
//   QZ.host           Server zum Anzeigen („quize.schule.de“)
const QZ = (() => {
  const own = typeof location !== 'undefined' ? location.origin : 'http://localhost';
  let server = own;
  let given = typeof window !== 'undefined' ? window.__QZ_SERVER__ : null;
  if (typeof window !== 'undefined' && window.QZ_APP && /\/bauen(-[a-z]{2})?\.html$/.test(location.pathname)) {
    try { given = sessionStorage.getItem('qa:session-server'); } catch { /* lokal */ }
  }
  if (typeof given === 'string' && given) {
    try {
      const u = new URL(given);
      // nur HTTPS – zum Entwickeln auch ein Server auf diesem Rechner
      if (u.protocol === 'https:' || (u.protocol === 'http:' && /^(localhost|127\.0\.0\.1|\[::1\])$/.test(u.hostname))) server = u.origin;
    } catch { /* ungültige Adresse: eigene Herkunft */ }
  }
  const active = () => typeof window !== 'undefined' && window.LocalWork?.server?.() || server;
  const isPath = (p) => typeof p === 'string' && p.startsWith('/') && !p.startsWith('//');
  return Object.freeze({
    get origin() { return active(); },
    get host() { return new URL(active()).host; },
    get https() { return active().startsWith('https:'); },
    get remote() { return active() !== own; },
    url: (p) => (active() !== own && isPath(p) ? active() + p : p),
    link: (p) => (isPath(p) ? active() + p : p),
  });
})();

// QuizE-App, Teilnehmer-Ansicht: Die Hülle öffnet Seiten dieses Servers in einer eigenen WebView ohne Zugriff auf
// native Funktionen. Erkennbar an „QuizEApp/<Version>“ in der Browser-Kennung. Nachrichten an die Hülle gehen über
// einen Kanal, den die Hülle nur für diesen Server freischaltet (iOS: webkit.messageHandlers.quizeApp,
// Android: QuizeApp). Im Browser passiert nichts.
const IN_APP = typeof navigator !== 'undefined' && /\bQuizEApp\/\d/.test(navigator.userAgent || '');
const platformAsset = path => (globalThis.__QZ_ASSETS__ === 'quize-assets://bundle' ? globalThis.__QZ_ASSETS__ : '') + path;
function appNotify(type, data = {}) {
  if (!IN_APP) return false;
  const msg = { type, ...data };
  try {
    if (window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.quizeApp) { window.webkit.messageHandlers.quizeApp.postMessage(msg); return true; }
    if (window.QuizeApp && typeof window.QuizeApp.postMessage === 'function') { window.QuizeApp.postMessage(JSON.stringify(msg)); return true; }
  } catch { /* Hülle ohne Kanal (ältere Version) */ }
  return false;
}
/** Schülerpräsentationen dieses Geräts als dauerhafte Kacheln an die App geben (nach Anlegen, Code, Öffnen) */
async function appSavePupilKeys() {
  if (!IN_APP) return;
  try { const r = await api('/api/pupil/app-keys', { body: {} }); if (r.items && r.items.length) appNotify('pupil-saved', { items: r.items }); } catch { /* nächstes Mal */ }
}

/** Lernlandkarten (Feature-Paket): Nur wenn der Server die Bilder hat, gibt es sie. on kommt mit dem Konto und mit jedem Spielstand.
 *  Seiten, die nicht vom Server selbst stammen (lokaler Modus), erreichen die Bilder nicht. */
const LearnMaps = { on: false, use(d) { if (d && typeof d.mapsOn === 'boolean') this.on = d.mapsOn && !QZ.remote; } };

/** Wahr/Falsch: gespeichert und verschickt wird immer Deutsch, angezeigt in der Sprache dieses Geräts.
 *  Läuft über alles, was vom Server kommt (api, liveStream, Aufgabenpaket), und erkennt auch schon übersetzte Wörter. */
const TF_WORDS = ['Vrai', /*@tf*/'Faux'];
const isTfNo = (o) => /^(Fa(lsch|lse|ux|lso)|Wrong)$/.test(o);
function tfWords(x) {
  if (!x || typeof x !== 'object') return x;
  if (x.tf === true && Array.isArray(x.options) && x.options.length === 2) x.options = x.options.map((o) => TF_WORDS[isTfNo(o) ? 1 : 0]);
  for (const k in x) if (x[k] && typeof x[k] === 'object') tfWords(x[k]);
  return x;
}

async function api(path, opts = {}) {
  const method = opts.method || (opts.body ? 'POST' : 'GET');
  const write = method !== 'GET'; // schreibende Anfragen immer als JSON (Server-seitiger CSRF-Schutz)
  const res = await fetch(QZ.url(path), {
    method,
    signal: opts.signal,
    headers: { ...(write ? { 'Content-Type': 'application/json' } : {}), ...(opts.headers || {}) },
    body: write ? JSON.stringify(opts.body || {}) : undefined,
    credentials: opts.anonymous ? 'omit' : 'same-origin',
    redirect: opts.anonymous ? 'error' : 'follow',
  });
  let data = {};
  try { data = await res.json(); } catch { /* leer */ }
  if (!res.ok) throw Object.assign(new Error(data.error || 'Erreur ' + res.status), { status: res.status, data });
  LearnMaps.use(data);
  if (path === '/api/me' && method === 'GET') {
    Words.use(data.words || 'school'); // ältere Server kennen nur Schulen
    // erste Antwort nach dem Laden oder Anmelden: Sprache der Organisation. Später nicht mehr, das würde beim Arbeiten neu laden
    if (!Lang.settled) { Lang.settled = true; if (Lang.follow(data.lang)) await new Promise(() => {}); }
  }
  return tfWords(data);
}

// Die App setzt nur in der mitgelieferten Teilnahmeansicht die aktuelle Auswahl ein.
// Name, Figuren und Voreinstellungen bleiben im Arbeitsspeicher dieser Ansicht.
const appPlayer = (() => {
  const tag = typeof document !== 'undefined' && document.querySelector?.('meta[name=quize-player]');
  if (!tag || !tag.content || tag.content.startsWith('__')) return null;
  try {
    const data = JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(tag.content), c => c.charCodeAt(0))));
    tag.content = '';
    return data;
  } catch { return null; }
})();
const playerOptions = appPlayer ? {
  'ms:theme': appPlayer.theme || 'light',
  'ms:playerAudio': appPlayer.audio || {},
} : {};
const store = {
  get(k, d = null) { if (Object.hasOwn(playerOptions, k)) return playerOptions[k]; try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { if (Object.hasOwn(playerOptions, k)) { playerOptions[k] = v; return; } try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* privat-Modus */ } },
  del(k) { try { localStorage.removeItem(k); } catch { /* egal */ } },
};

// ---------------------------------------------------------------- Hell/Dunkel
// Standard ist Hell; der Schalter wählt Dunkel (pro Gerät gespeichert).
const isDark = () => store.get('ms:theme', 'light') === 'dark';
function applyTheme() {
  document.documentElement.dataset.theme = isDark() ? 'dark' : 'light';
  document.querySelectorAll('meta[name="theme-color"]').forEach((el) => { el.content = isDark() ? '#0e0f12' : '#f4f5f7'; });
}
/** Knopf zum Umschalten; zeigt, wohin er schaltet */
function themeButton(sel = 'button.btn.ghost') {
  const b = h(sel + '.theme-btn', { type: 'button' });
  const draw = () => {
    const label = isDark() ? 'Clair' : 'Sombre';
    b.replaceChildren(icon(isDark() ? 'sun' : 'moon'));
    b.title = `Affichage : ${label}`;
    b.setAttribute('aria-label', `Passer à l’affichage ${label}`);
  };
  b.addEventListener('click', () => { store.set('ms:theme', isDark() ? 'light' : 'dark'); applyTheme(); appNotify('look', { dark: isDark() }); document.querySelectorAll('.theme-btn').forEach((x) => x._draw && x._draw()); });
  b._draw = draw;
  draw();
  return b;
}
applyTheme();

function vibrate(p) {
  try {
    // Browser erlauben Vibration erst nach der ersten Berührung; iOS kann es gar nicht
    if (navigator.vibrate && (!navigator.userActivation || navigator.userActivation.hasBeenActive)) navigator.vibrate(p);
  } catch { /* egal */ }
}

function toast(msg, type = '') {
  let wrap = $('#toasts');
  if (!wrap) { wrap = h('div#toasts', { 'aria-live': 'polite' }); document.body.append(wrap); }
  const t = h('div.toast' + (type ? '.' + type : ''), msg);
  wrap.append(t);
  setTimeout(() => { t.classList.add('out'); setTimeout(() => t.remove(), 400); }, 2600);
}

const prefersReducedMotion = () => window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Konfetti auf Canvas – ohne Bibliothek */
function confetti(opts = {}) {
  if (prefersReducedMotion()) return;
  const cv = h('canvas.confetti');
  document.body.append(cv);
  const ctx = cv.getContext('2d');
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const W = (cv.width = innerWidth * dpr), H = (cv.height = innerHeight * dpr);
  const colors = ['#6c4cf1', '#ff4f8b', '#ffc531', '#14c8b0', '#2f80ff', '#ff7a2f'];
  const n = opts.count || 160;
  const parts = Array.from({ length: n }, () => ({
    x: (opts.x != null ? opts.x : 0.5) * W + (Math.random() - 0.5) * W * 0.3,
    y: (opts.y != null ? opts.y : 0.35) * H,
    vx: (Math.random() - 0.5) * 22 * dpr,
    vy: (-Math.random() * 20 - 6) * dpr,
    r: (Math.random() * 6 + 4) * dpr,
    c: colors[(Math.random() * colors.length) | 0],
    a: Math.random() * Math.PI,
    va: (Math.random() - 0.5) * 0.4,
    shape: Math.random() < 0.5,
  }));
  let frame = 0;
  (function tick() {
    ctx.clearRect(0, 0, W, H);
    let alive = false;
    for (const p of parts) {
      p.vy += 0.55 * dpr; p.vx *= 0.985; p.x += p.vx; p.y += p.vy; p.a += p.va;
      if (p.y < H + 40) alive = true;
      ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.a); ctx.fillStyle = p.c;
      if (p.shape) ctx.fillRect(-p.r, -p.r / 2, p.r * 2, p.r); else { ctx.beginPath(); ctx.arc(0, 0, p.r / 1.4, 0, 7); ctx.fill(); }
      ctx.restore();
    }
    if (alive && frame++ < 400) requestAnimationFrame(tick); else cv.remove();
  })();
}

/** Einstieg: Umschalter „Code eingeben“ (Teilnehmende, /) ↔ „Erstellen“ (Gerät oder verbundener Server).
 *  Die Markierung gleitet beim Klick hinüber; nach dem Seitenwechsel gleitet sie von der anderen Seite herein. */
function entrySwitch(active, onSelect) {
  const KEY = 'ms:entry-swap';
  const tabs = [['code', 'Saisir le code', '/'], ['login', 'Créer', '/bauen.html#einsteigen']];
  const pill = h('i.es-pill', { 'aria-hidden': 'true' });
  const el = h('nav.entry-switch', { 'aria-label': 'Introduction', 'data-on': active }, pill,
    tabs.map(([k, label, href]) => h('a', { href, 'aria-current': k === active ? 'page' : null, class: k === active ? 'on' : '',
      onclick: (e) => {
        if (onSelect) {
          e.preventDefault();
          if (k === active) return;
          try { sessionStorage.setItem(KEY, active); } catch { /* privat */ }
          return onSelect(k);
        }
        if (k === active || e.metaKey || e.ctrlKey || e.shiftKey) return;
        e.preventDefault();
        if (window.lessonStore && k === 'code' && appNotify('close')) return;
        el.dataset.on = k; el.querySelectorAll('a').forEach((a) => a.classList.toggle('on', a === e.currentTarget));
        try { sessionStorage.setItem(KEY, active); } catch { /* egal */ }
        setTimeout(() => { location.href = href; }, prefersReducedMotion() ? 0 : 230);
      } }, label)));
  // Seitenwechsel über den Umschalter: Markierung startet auf der alten Seite und gleitet herüber
  let from = null; try { from = sessionStorage.getItem(KEY); sessionStorage.removeItem(KEY); } catch { /* egal */ }
  if (from && from !== active && !prefersReducedMotion()) {
    el.dataset.on = from; el.classList.add('no-anim');
    requestAnimationFrame(() => requestAnimationFrame(() => { el.classList.remove('no-anim'); el.dataset.on = active; }));
  }
  return el;
}

/** QR-Code als SVG-Element (nutzt vendor/qrcode.js) */
/** Beitrittslink für den QR-Code; key (vom Server) hält das Scannen auch dann frei, wenn aus demselben Netz jemand Codes durchprobiert */
const joinLink = (code, key) => QZ.link('/' + code + (key ? '?k=' + key : ''));
function qrSvg(text, { ecc = 'M', dark = '#111', light = '#fff', margin = 2 } = {}) {
  const qr = qrcode(0, ecc);
  qr.addData(text, 'Byte');
  qr.make();
  const n = qr.getModuleCount(), size = n + margin * 2;
  let d = '';
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (qr.isDark(r, c)) d += `M${c + margin},${r + margin}h1v1h-1z`;
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', `0 0 ${size} ${size}`);
  svg.setAttribute('shape-rendering', 'crispEdges');
  svg.classList.add('qr');
  const bg = document.createElementNS(ns, 'rect');
  bg.setAttribute('width', size); bg.setAttribute('height', size); bg.setAttribute('fill', light);
  const p = document.createElementNS(ns, 'path');
  p.setAttribute('d', d); p.setAttribute('fill', dark);
  svg.append(bg, p);
  svg.dataset.modules = n;
  return svg;
}

// ---- Komprimierung für QR-Teilen (deflate-raw + base64url)
function unb64url(s) {
  const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}
async function streamBytes(bytes, stream) {
  const out = new Response(new Blob([bytes]).stream().pipeThrough(stream));
  return new Uint8Array(await out.arrayBuffer());
}
async function unpackSurvey(str) {
  const kind = str[0], bytes = unb64url(str.slice(1));
  const raw = kind === 'z' ? await streamBytes(bytes, new DecompressionStream('deflate-raw')) : bytes;
  const o = JSON.parse(new TextDecoder().decode(raw));
  return { format: 'quize', version: 1, title: o.t, questions: o.q };
}

function downloadFile(name, content, type = 'application/json') {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const a = h('a', { href: url, download: name });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
const safeFileName = (s) => (s || 'praesentation').replace(/[^\wäöüÄÖÜß -]+/g, '').trim().replace(/\s+/g, '_').slice(0, 60) || 'praesentation';

const formatCode = (c) => String(c).replace(/^(\d{3})(\d{3})$/, '$1 $2');

// ---- Formeln & Formatierung
// $…$ = Formel im Text, $$…$$ = abgesetzte Formel (LaTeX), **fett**, *kursiv*, __unterstrichen__
// Absätze: "- " Aufzählung, "1. " Nummerierung, "# " Überschrift, "> " Zitat
// Aufzählungen: "- "/"• " Punkte, "– " Striche, "✓ " Häkchen, "→ " Pfeile, "1. "/"1) " Zahlen, "a) "/"A) " Buchstaben,
// "i) "/"I) " römisch; Unterpunkte mit zwei Leerzeichen (oder Tab) eingerückt, bis zu drei Ebenen
// KaTeX wird nur geladen, wenn wirklich eine Formel vorkommt.
let katexState = 0; // 0 = nicht geladen, 1 = lädt, 2 = bereit
const mathWaiting = new Set();
function loadKatex() {
  if (katexState) return;
  katexState = 1;
  document.head.append(h('link', { rel: 'stylesheet', href: platformAsset('/vendor/katex/katex.min.css') }));
  const sc = h('script', { src: platformAsset('/vendor/katex/katex.min.js') });
  sc.onload = () => { katexState = 2; const list = [...mathWaiting]; mathWaiting.clear(); list.forEach((fn) => fn()); };
  sc.onerror = () => { katexState = 0; };
  document.head.append(sc);
}
/** Formelsatz geladen (oder gar nicht nötig) */
const mathReady = async () => { while (katexState === 1) await new Promise((r) => setTimeout(r, 30)); };
const MATH_RE = /\$\$([\s\S]+?)\$\$|\$([^\s$](?:[^$\n]*?[^\s$])?)\$/g;
const hasMath = (t) => { MATH_RE.lastIndex = 0; return MATH_RE.test(String(t || '')); };
function renderTex(el, tex, display) {
  // Brüche, Summen … auch im Fließtext in voller Größe – auf Handy und Beamer sonst kaum lesbar
  // Formeln im Fließtext kompakt (Textstil), damit sie die Zeile nicht sprengen; Brüche dafür etwas größer gesetzt
  // (CSS .math-frac), sonst wären Zähler/Nenner am Beamer zu klein. Groß nur auf Wunsch: \dfrac bzw. \displaystyle.
  if (!display && /\\(frac|binom)(?![a-zA-Z])/.test(tex)) el.classList.add('math-frac');
  try {
    katex.render(tex, el, { displayMode: display, throwOnError: false, trust: false, strict: 'ignore', maxSize: 30, maxExpand: 300, output: 'htmlAndMathml' });
  } catch { el.textContent = tex; }
}
function mathNode(tex, display) {
  const el = h(display ? 'span.math.math-block' : 'span.math');
  if (window.katex) renderTex(el, tex, display);
  else {
    el.textContent = tex;
    el.classList.add('math-pending');
    mathWaiting.add(() => { el.classList.remove('math-pending'); el.textContent = ''; renderTex(el, tex, display); el.dispatchEvent(new Event('mathready', { bubbles: true })); });
    loadKatex();
  }
  return el;
}
/**
 * Eine Zeile zerlegen: Formeln ($…$, $$…$$) und **fett**, *kursiv*, __unterstrichen__ – auch verschachtelt
 * (***fett und kursiv***, __**…**__, *a **b** c*) und um Formeln herum (**$x^2$** = fette Formel).
 * * und _ innerhalb von Formeln zählen nicht. Von Anzeige (inlineNodes) und Editor (rtInput) gemeinsam genutzt.
 * → [{ t: 'text', a, b } | { t: 'math', a, b, tex, display } | { t: 'b'|'i'|'u', a, b, k, kids }], a/b = Stellen in s
 */
function inlineParse(s) {
  s = String(s == null ? '' : s);
  const math = [];
  let m, mk = s;
  MATH_RE.lastIndex = 0;
  while ((m = MATH_RE.exec(s))) math.push({ t: 'math', a: m.index, b: m.index + m[0].length, tex: m[1] != null ? m[1] : m[2], display: m[1] != null });
  for (const x of math) mk = mk.slice(0, x.a) + '\u0001'.repeat(x.b - x.a) + mk.slice(x.b); // Formeln maskieren
  const run = (i, c, end) => { let n = 0; while (i + n < end && mk[i + n] === c) n++; return n; };
  const sp = (ch) => ch == null || /\s/.test(ch);
  /** schließende Zeichen ab Inhaltsbeginn i → Stelle oder -1 */
  function close(i, end, c, k) {
    let ital = false;
    for (let j = i; j < end; j++) {
      if (mk[j] !== c) continue;
      const n = run(j, c, end);
      // unterstrichen: genau __ direkt nach Text; ___ und längere Striche sind Platzhalter (Lücken), keine Formatierung
      if (c === '_') { if (n === 2 && j > i && !sp(mk[j - 1])) return j; j += n - 1; continue; }
      if (k === 1) { // kursiv: einzelnes * direkt nach Text; ein ** darin gehört zu einem fetten Teil
        if (n === 2) { j++; continue; }
        if (j > i && !sp(mk[j - 1])) return j;
        j += n - 1; continue;
      }
      // fett: einzelne * im Inhalt sind kursive Teile; schließt *** beides, gehört das erste * zum Kursiven
      if (n === 1) { ital = !ital; continue; }
      if (j > i) { if (!ital) return j; if (n >= 3) return j + 1; }
      j += n - 1;
    }
    return -1;
  }
  function parse(a, end) {
    const out = [];
    let from = a, i = a;
    const flush = (to) => { if (to > from) out.push({ t: 'text', a: from, b: to }); };
    while (i < end) {
      const c = mk[i];
      if (c === '\u0001') { const x = math.find((y) => y.a === i); flush(i); out.push(x); i = from = x.b; continue; }
      if (c !== '*' && c !== '_') { i++; continue; }
      const n = run(i, c, end), k = c === '_' ? (n === 2 ? 2 : 0) : n >= 2 ? 2 : 1;
      if (k && !((k === 1 || c === '_') && sp(mk[i + k]))) {
        const j = close(i + k, end, c, k);
        if (j > i + k) {
          flush(i);
          out.push({ t: c === '_' ? 'u' : k === 2 ? 'b' : 'i', a: i, b: j + k, k, kids: parse(i + k, j) });
          i = from = j + k;
          continue;
        }
      }
      i += n;
    }
    flush(end);
    return out;
  }
  return parse(0, s.length);
}
/** Bildnachweis mit Links: [Linktext](https://…) wird zum Link mit diesem Text, eine nackte Adresse zeigt nur den
 *  Seitennamen (z. B. „commons.wikimedia.org“) statt der ganzen Adresse. XSS-sicher: nur http(s), Text als Textknoten. */
const CREDIT_LINK_RE = /\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)|(https?:\/\/[^\s<>"'\]]+[^\s<>"'\].,;:!?)])/g;
function creditNodes(text) {
  const s = String(text == null ? '' : text);
  const out = [];
  let last = 0;
  for (const m of s.matchAll(CREDIT_LINK_RE)) {
    if (m.index > last) out.push(s.slice(last, m.index));
    const url = m[2] || m[3];
    let label = m[1] ? m[1].trim() : '';
    if (!label) { try { label = new URL(url).hostname.replace(/^www\./, ''); } catch { label = url; } }
    out.push(h('a.credit-link', { href: url, target: '_blank', rel: 'noopener noreferrer', title: url, onclick: (e) => e.stopPropagation() }, label));
    last = m.index + m[0].length;
  }
  if (last < s.length) out.push(s.slice(last));
  return out;
}
/** Zeile am Bild: Titel fett, daneben der Nachweis. Mehrere Bilder („ / “) bekommen je ihren eigenen Titel, wenn die Anzahl passt. */
function creditLine(title, credit) {
  const cut = (v) => String(v || '').split(' / ').map((x) => x.trim());
  const t = cut(title), c = cut(credit), pairs = title && credit && t.length === c.length ? t.map((x, i) => [x, c[i]]) : [[title, credit]];
  return pairs.map(([name, by], i) => [i ? ' / ' : '', name ? h('span.credit-name', h('b', creditNodes(name)), by ? ' · ' : '') : '', creditNodes(by)]);
}
const FMT_TAG = { b: 'strong', i: 'em', u: 'u' };
/** Formel in fettem Text: fett gesetzt */
const boldTex = (tex) => `\\boldsymbol{${tex}}`;
/** Inline-Text mit Formeln und Hervorhebungen → DOM-Knoten (XSS-sicher) */
function inlineNodes(text) {
  const s = String(text == null ? '' : text);
  // Zeilenumbrüche, die die Lehrkraft im Titel gesetzt hat: <br class="mbr"> – wirkt nur in Überschriften (CSS),
  // sonst (Folienliste, Knöpfe …) steht dort ein Leerzeichen
  if (s.includes('\n')) {
    const lines = s.replace(/\$\$[\s\S]+?\$\$/g, (m) => m.replace(/\n/g, ' ')).split('\n');
    return lines.flatMap((l, i) => (i ? [' ', h('br.mbr'), ...inlineNodes(l)] : inlineNodes(l)));
  }
  const build = (items, bold) => items.map((x) => (x.t === 'text' ? document.createTextNode(s.slice(x.a, x.b))
    : x.t === 'math' ? mathNode(bold ? boldTex(x.tex) : x.tex, x.display)
    : h(FMT_TAG[x.t], build(x.kids, bold || x.t === 'b'))));
  return build(inlineParse(s), false);
}
// ---- Aufzählungen
function toRoman(n) {
  let s = '';
  for (const [v, r] of [[100, 'c'], [90, 'xc'], [50, 'l'], [40, 'xl'], [10, 'x'], [9, 'ix'], [5, 'v'], [4, 'iv'], [1, 'i']]) while (n >= v) { s += r; n -= v; }
  return s;
}
function fromRoman(s) { const t = String(s).toLowerCase(); for (let n = 1; n < 200; n++) if (toRoman(n) === t) return n; return 0; }
const toAlpha = (n) => { let s = ''; while (n > 0) { n--; s = String.fromCharCode(97 + (n % 26)) + s; n = Math.floor(n / 26); } return s; };
const ORDERED_KINDS = /^[1aAiI]$/;
/**
 * Zeile einer Aufzählung erkennen → { depth, ind, mark, kind, n, paren, text } oder null.
 * kind: '-' Punkt, '–' Strich, '✓' Häkchen, '→' Pfeil, '1' Zahl, 'a'/'A' Buchstabe, 'i'/'I' römisch; n = Wert, paren = mit ")".
 * prevOf(depth) = Art der offenen Liste auf dieser Ebene: entscheidet, ob "i)" ein Buchstabe oder römisch ist.
 */
function parseListLine(line, prevOf) {
  const m = /^([ \t]*)(?:([-*•])|([–✓✔→➜])|(\d{1,4})([.)])|([a-zA-Z]{1,6})\))[ \t]+(.*)$/.exec(line);
  if (!m) return null;
  const depth = Math.min(2, Math.floor(m[1].replace(/\t/g, '  ').length / 2));
  const prev = prevOf ? prevOf(depth) : null;
  let kind, n = 1, paren = false, mark = m[2] || m[3] || '';
  if (m[2]) kind = '-';
  else if (m[3]) { kind = m[3] === '✔' ? '✓' : m[3] === '➜' ? '→' : m[3]; mark = kind; }
  else if (m[4]) { kind = '1'; n = parseInt(m[4], 10); paren = m[5] === ')'; }
  else {
    const t = m[6], low = t.toLowerCase(), up = t !== low;
    if (up && t !== t.toUpperCase()) return null; // gemischt, z. B. "Ab)"
    const roman = /^[ivxlc]+$/.test(low) ? fromRoman(low) : 0;
    paren = true;
    if (t.length === 1 && prev === (up ? 'A' : 'a')) { kind = up ? 'A' : 'a'; n = low.charCodeAt(0) - 96; }
    else if (roman && (t.length > 1 || low === 'i' || prev === (up ? 'I' : 'i'))) { kind = up ? 'I' : 'i'; n = roman; }
    else if (t.length === 1) { kind = up ? 'A' : 'a'; n = low.charCodeAt(0) - 96; }
    else return null;
  }
  return { depth, ind: m[1], mark, kind, n, paren, text: m[7] };
}
/** Marker für den Wert n einer Listenart (für das Weiterführen im Editor) */
function listMarker(kind, n, paren) {
  if (kind === '1') return n + (paren ? ')' : '.');
  if (kind === 'a' || kind === 'A') { const s = toAlpha(n); return (kind === 'A' ? s.toUpperCase() : s) + ')'; }
  if (kind === 'i' || kind === 'I') { const s = toRoman(n); return (kind === 'I' ? s.toUpperCase() : s) + ')'; }
  return kind;
}
// Zeilenumbrüche innerhalb einer Formel beginnen keinen neuen Listenpunkt.
const blockLines = text => String(text ?? '').replace(/\$\$[\s\S]+?\$\$/g, m => m.replace(/\n/g, ' ')).split('\n');
/** Mehrzeiliger Text mit Absätzen, Listen (auch verschachtelt), Überschriften, Zitaten */
function richBlock(text) {
  const frag = h('div.rich');
  let para = [], stack = []; // offene Listen: { depth, kind, paren, el, li }
  const flushPara = () => { if (para.length) { const p = h('p'); para.forEach((l, i) => { if (i) p.append(h('br')); p.append(...inlineNodes(l)); }); frag.append(p); para = []; } };
  const mkList = (it) => {
    if (!ORDERED_KINDS.test(it.kind)) return h('ul' + ({ '–': '.l-dash', '✓': '.l-check', '→': '.l-arrow' }[it.kind] || ''));
    const el = h('ol' + (it.paren ? '.l-paren' : ''));
    if (it.kind !== '1') { el.setAttribute('type', it.kind); el.dataset.k = { a: 'la', A: 'ua', i: 'lr', I: 'ur' }[it.kind]; }
    if (it.n !== 1) el.start = it.n;
    return el;
  };
  for (const line of blockLines(text)) {
    let m;
    const it = parseListLine(line, (d) => { const s = stack.find((x) => x.depth === d); return s ? s.kind : null; });
    if (it) {
      flushPara();
      while (stack.length && stack[stack.length - 1].depth > it.depth) stack.pop();
      let top = stack[stack.length - 1];
      if (top && top.depth === it.depth && (top.kind !== it.kind || top.paren !== it.paren)) { stack.pop(); top = stack[stack.length - 1]; }
      if (!top || top.depth < it.depth) {
        const el = mkList(it);
        if (top && top.li) top.li.append(el); else frag.append(el);
        top = { depth: it.depth, kind: it.kind, paren: it.paren, el, li: null };
        stack.push(top);
      }
      top.li = h('li', ...inlineNodes(it.text));
      top.el.append(top.li);
    } else if (stack.length && /^[ \t]+\S/.test(line)) { // eingerückte Folgezeile gehört zum letzten Punkt
      const top = stack[stack.length - 1];
      top.li.append(h('br'), ...inlineNodes(line.trim()));
    } else if ((m = line.match(/^#{1,3}\s+(.*)$/))) { flushPara(); stack = []; frag.append(h('h3', ...inlineNodes(m[1]))); }
    else if ((m = line.match(/^>\s?(.*)$/))) { flushPara(); stack = []; frag.append(h('blockquote', ...inlineNodes(m[1]))); }
    else if (!line.trim()) { flushPara(); stack = []; }
    else { stack = []; para.push(line); }
  }
  flushPara();
  return frag;
}
/** Element mit formatiertem Text erzeugen: rich('h1.title', text) bzw. rich('div', text, true) für Absätze */
function rich(tag, text, block = false) {
  const el = h(tag);
  if (block) el.append(richBlock(text)); else el.append(...inlineNodes(text));
  return el;
}
/** Text ohne Formatierungszeichen (für Tooltips, Listen, Dateinamen) */
/** Lernheft des Tabellen-Spiels als Liste: offene Fragen mit ✕, verbesserte durchgestrichen mit ✓. meta(Eintrag) = Zusatz unter der Frage, fold: Lösung erst nach einem Klick */
/** Gleicher Satz in anderer Schreibweise (wie same() in error-book.js) */
const errKey = (m) => String(m || '').normalize('NFKC').toLowerCase().replace(/[„“”"‚‘’'»«]/g, '').replace(/\s+/g, ' ').replace(/[\s.!]+$/, '').trim();
/** Fundorte einer Fehlvorstellung als kleine Marken: Quiz und Stufe, je häufiger, desto kräftiger. Nur wenn es mehr als einen Ort gibt oder Stufen */
function errPlaces(where, levels, max = 4) {
  if (!where || (where.length < 2 && !levels)) return null;
  const top = Math.max(...where.map((w) => w.n));
  return h('span.er-at', where.slice(0, max).map((w) => h('span', { style: { '--p': w.n / top } }, plain(w.title), levels ? ` · ${w.name}` : '', h('b', String(w.n)))), where.length > max ? h('em', `${where.length - max} autres`) : null);
}
/** Kompetenz je Stufe: Anteil richtiger Antworten */
const errSteps = (steps) => (steps && steps.length ? h('span.er-at.er-steps', steps.map((s) => h('span', { style: { '--p': s.ok / s.of } }, s.name, h('b', `${Math.round(s.ok / s.of * 100)} %`)))) : null);
/** Eigene Kompetenzen, schwächste zuerst: Balken = richtig beantwortete Fragen */
function errGoalsOwn(goals) {
  if (!goals || !goals.length) return null;
  return h('section.er-mis.eb-goals', h('div.er-hd', h('b', 'Compétences')), h('ol', [...goals].sort((a, b) => a.ok / a.of - b.ok / b.of).map((g) => h('li.lg-v.er-m.er-goal' + (g.low ? '.low' : ''),
    h('b.er-no', { 'aria-hidden': 'true' }, icon(g.low ? 'target' : 'check')), rich('span.er-mt', g.t), h('strong', `${Math.round(g.ok / g.of * 100)} %`),
    h('i.lg-mb', { 'aria-hidden': 'true' }, h('i', { style: { width: g.ok / g.of * 100 + '%' } })), h('small', `${g.ok} justes sur ${g.of}`), errSteps(g.steps)))));
}
/** Gewählte Antwort und Lösung als Felder. skip: diese Fehlvorstellung steht schon darüber */
function errTiles(x, { fold, host, skip = '' }) {
  const sol = x.sol && x.sol.length ? h('ul.eb-sol', x.sol.map((s) => rich('li', s))) : null;
  return [x.mine ? h('ul.eb-mine', x.mine.map((m) => h('li', h('small', host ? 'Choisi : ' : 'Votre réponse : '), m.o ? rich('span', m.o) : null, m.img ? h('img.eb-img', { src: mediaUrl(m.img), alt: '' }) : null,
    m.m && errKey(m.m) !== skip ? h('div.eb-slip', h('small', 'Conception erronée possible : '), m.m) : null))) : null,
  sol ? (fold ? h('details', h('summary', 'Solution'), sol) : h('div.eb-s', h('small', 'Solution'), sol)) : null];
}
/** Lernheft einer Person: zuerst, was dahinterstecken könnte – je Fehlvorstellung die Fragen, in denen sie sich zeigt –, dann die Kompetenzen.
 *  Alle übrigen Fehler stehen zugeklappt darunter. source(e): Beleg, nur für den Host */
function errFocus({ list, slips, goals }, { levels, meta, fold = false, host = false, source = null } = {}) {
  const all = list.flatMap((g) => g.items.map((x) => ({ x, from: list.length > 1 && g.title ? plain(g.title) + (levels ? ` · ${g.name}` : '') : '' }))), used = new Set();
  const why = slips && slips.length ? h('section.er-top.lg-v.eb-why', h('div.eb-why-h', h('i.eb-why-ic', { 'aria-hidden': 'true' }, icon('target')),
    h('div', h('b', host ? 'Conceptions erronées possibles' : 'Ce qui peut l’expliquer'), host ? null : h('small', 'Des pistes de réflexion, pas un jugement.'))),
  h('ul.er-slips', slips.map((e) => {
    const key = errKey(e.m), seen = all.filter(({ x }) => x.open && !used.has(x) && x.about?.some((m) => errKey(m) === key));
    for (const { x } of seen) used.add(x);
    return h('li' + (e.sure ? '.multi' : ''), h('span', e.m), h('small', host ? `dans ${e.hit} questions sur ${e.of} à ce sujet${e.sure ? ', probable' : ''}` : e.hit > 1 ? `dans ${e.hit} questions` : 'dans 1 question'), errPlaces(e.where, levels), source ? source(e) : null,
      seen.length ? h('ul.eb-ev', seen.map(({ x, from }) => h('li', h('div.eb-t', rich('b', x.t || `Question ${x.no}`), x.gap ? h('span.eb-gap', x.gap) : null, from ? h('small', from) : null, errTiles(x, { fold, host, skip: key }))))) : null);
  }))) : null;
  const rest = list.map((g) => ({ ...g, items: g.items.filter((x) => !used.has(x)) })).filter((g) => g.items.length), n = rest.reduce((k, g) => k + g.items.length, 0);
  const book = n ? errBook(rest, { levels, meta, fold, host }) : null;
  return [why, errGoalsOwn(goals), book && why ? h('details.eb-more', { 'data-k': 'rest' }, h('summary', `Autres questions (${n})`), book) : book].filter(Boolean);
}
function errBook(list, { levels, meta, fold = false, host = false } = {}) {
  return h('div.eb', list.map((g) => h('section.eb-g', g.title ? h('h3', h('span', plain(g.title)), levels ? h('small', g.name) : null) : null,
    h('ul', g.items.map((x) => {
      const ok = !x.open;
      return h('li.lg-v' + (ok ? '.ok' : ''), h('i.eb-ic', { role: 'img', 'aria-label': ok ? 'corrigée' : 'à revoir' }, icon(ok ? 'check' : 'close')),
        h('div.eb-t', rich(ok ? 'del' : 'b', x.t || `Question ${x.no}`), x.gap ? h('span.eb-gap', x.gap) : null, h('small', meta(x)), errTiles(x, { fold, host })));
    })))));
}
const plain = (t) => String(t == null ? '' : t).replace(/\$\$?([^$]+?)\$\$?/g, '$1').replace(/\*\*|_{2,}/g, (m) => (m.length > 2 && m[0] === '_' ? m : '')).replace(/(^|\s)\*(\S[^*]*?)\*/g, '$1$2');
/** Längenklasse für automatische Schriftgröße bei langen Texten */
const lenClass = (t, a = 70, b = 150) => { const n = plain(t).length; return n > b ? 'len-xl' : n > a ? 'len-l' : ''; };

// ---- Logo: Zeichen und Schriftzug (Farbe des E: --logo-e in style.css)
const logoMark = () => h('span.logo-mark', { 'aria-hidden': 'true' });
const logoName = () => h('span', 'QuizE'.slice(0, 4), h('span.logo-e', 'E'));
/** Logo golden (angemeldet und mit der Plattform verbunden) oder weiß; der Wechsel zu Gold läuft einmal als Animation */
let gildTimer;
function platformLogo(connected) {
  const classes = document.documentElement.classList;
  if (connected === classes.contains('platform-connected')) return;
  clearTimeout(gildTimer);
  classes.toggle('platform-connected', connected);
  classes.toggle('platform-gilding', connected);
  if (connected) gildTimer = setTimeout(() => classes.remove('platform-gilding'), 1050);
}
/** Logo beim Beitreten (Host-Warteraum, Schülergerät vor dem Start): Zeichen und E in der Farbe der Präsentation, Schriftzug bleibt */
const logoThemed = (cls = '') => h('div.logo.logo-themed' + cls, { 'aria-label': 'QuizE' }, logoMark(), logoName());

// ---- Farbthemes (für Präsentation und Schülergeräte)
/** Farben der Präsentation: [Schlüssel, Name, Haupt-, Zweitfarbe], nach Farbton sortiert (Rot über Grün und Blau bis Rosa, Neutrales am Schluss).
 *  Neue Farbe: auch THEMES in server.js, ki.js, SCHEMA.md, public/logos und die Logos in style.css ergänzen (test/app-cards.js prüft es) */
const THEME_LIST = [
  ['bordeaux', 'Bordeaux', '#9f1239', '#d97706'],
  ['koralle', 'Corail', '#f43f5e', '#f97316'],
  ['terrakotta', 'Terre cuite', '#c2410c', '#0f766e'],
  ['kakao', 'Cacao', '#7c4a2d', '#d97706'],
  ['sonne', 'Soleil', '#f59e0b', '#ef4444'],
  ['gelb', 'Jaune', '#eac400', '#ea580c'],
  ['oliv', 'Olive', '#6b7a12', '#d97706'],
  ['limette', 'Citron vert', '#65a30d', '#0ea5e9'],
  ['wald', 'Forêt', '#16a34a', '#0ea5e9'],
  ['mint', 'Menthe', '#1bbf94', '#6366f1'],
  ['petrol', 'Pétrole', '#0f766e', '#f59e0b'],
  ['nacht', 'Nuit', '#0891b2', '#fbbf24'], // dunkel mit Türkis (früher Lila – zu nah an „Violett“)
  ['himmel', 'Bleu ciel', '#38a9f0', '#f472b6'],
  ['ozean', 'Océan', '#1677ff', '#14b8a6'],
  ['marine', 'Marine', '#1e3a8a', '#0ea5e9'],
  ['violett', 'Violet', '#6c4cf1', '#ff4f8b'],
  ['flieder', 'Lilas', '#a855f7', '#ec4899'],
  ['beere', 'Baie', '#b5179e', '#f59e0b'],
  ['rosa', 'Rose', '#ec4899', '#8b5cf6'],
  ['papier', 'Papier', '#334155', '#d97706'],
];
/** Farbe zum Schlüssel (oder fertiger Eintrag wie in THEME_LIST); unbekannt oder ohne Angabe: Violett */
const themeOf = (k) => Array.isArray(k) ? k : THEME_LIST.find((x) => x[0] === k) || THEME_LIST.find((x) => x[0] === 'violett');
/** Folien-Designs: [Schlüssel, Name, Kurzbeschreibung]; ohne Design = bisheriges Aussehen */
const DESIGN_LIST = [
  ['klar', 'Net', 'Beaucoup de blanc, lumière plissée, grands caractères'],
  ['nacht', 'Nuit', 'Ciel sombre, arêtes lumineuses et surfaces calmes'],
  ['tafel', 'Tableau noir', 'Tableau noir teinté de votre couleur, cadre sombre'],
  ['magazin', 'Magazine', 'Impression bicolore, trames et gros titres'],
  ['pop', 'Pop', 'Couleurs vives, cartes'],
  ['pinnwand', 'Tableau d’affichage', 'Panneau de liège avec cartes épinglées'],
  ['formen', 'Formes', 'Formes géométriques colorées'],
  ['heft', 'Cahier', 'Papier quadrillé et surligneur'],
  ['campus', 'Prisme', 'Portraits sans bord, cadres fins et dégradés'],
  ['sanft', 'Doux', 'Teintes légères, cartes douces'],
  ['legende', 'Légende', 'Jeu de rôle fantastique avec cadres dorés, parchemin et gemmes'],
  ['comic', 'BD', 'Contours épais, réponses colorées et une étoile souriante'],
  ['papier', 'Monde de papier', 'Paysage en couches de papier, teinté dans votre couleur'],
  ['filz', 'Feutre et fil', 'Couverture en feutre avec coutures, pièces cousues et fleurs'],
  ['pixel', 'PixelArt', 'Quatre mondes de jeu en pixels dans votre couleur'],
];
/** Designs mit mehreren Hintergründen: [gespeicherter Schlüssel, Name, data-ground]. Der Schlüssel beginnt mit dem Design, der erste je Design ist die Vorgabe */
const GROUNDS = [['legende', 'Pierre', ''], ['legende-holz', 'Bois', 'holz'], ['legende-ruine', 'Ruine', 'ruine'], ['legende-karte', 'Carte au trésor', 'karte'],
  ['pixel', 'Monde de jeu', ''], ['pixel-abenteuer', 'Aventure', 'abenteuer'], ['pixel-konsole', 'Console', 'konsole'], ['pixel-karte', 'Carte du monde', 'karte']];
/** Rahmen von „Legende“, auf jedem Hintergrund: [data-frame, Name]. Der gespeicherte Schlüssel endet darauf (legende-kristall, legende-holz-schlicht …), ohne Endung = Edelstein */
const FRAMES = [['schlicht', 'Sobre'], ['', 'Pierre précieuse'], ['kristall', 'Cristal']];
const frameOf = (d) => /^legende(?:-[a-z]+)?-(kristall|schlicht)$/.exec(d || '')?.[1] || '';
const withFrame = (ground, frame) => ground + (frame ? '-' + frame : '');
/** Schlüssel, wenn ein Design neu gewählt wird: „Legende“ beginnt mit dem Rahmen „Schlicht“. Gespeichertes „legende“ bleibt Edelstein */
const freshDesign = (k) => (k === 'legende' ? withFrame(k, 'schlicht') : k);
const groundKey = (d) => (frameOf(d) ? d.slice(0, -frameOf(d).length - 1) : d);
/** Frühere Designs: gespeicherte Umfragen bekommen statt „Farbe“ die „Pinnwand“ und statt „Schiefer“ die „Legende“ */
const designKey = (d) => (d === 'farbe' ? 'pinnwand' : d === 'schiefer' ? 'legende' : GROUNDS.some((g) => g[0] === groundKey(d)) ? d.split('-')[0] : d);
const setDesign = (el, design) => {
  const k = designKey(design);
  if (DESIGN_LIST.some((d) => d[0] === k)) el.dataset.design = k; else delete el.dataset.design;
  const ground = GROUNDS.find((g) => g[0] === groundKey(design))?.[2];
  if (ground) el.dataset.ground = ground; else delete el.dataset.ground;
  if (frameOf(design)) el.dataset.frame = frameOf(design); else delete el.dataset.frame;
};
/** Wahl des Hintergrunds unter den Design-Kacheln, nur bei „Legende“ und „PixelArt“ (sonst null), bei „Legende“ dazu die Wahl des Rahmens */
const groundPick = (design, onPick) => {
  const own = GROUNDS.filter((g) => g[0].split('-')[0] === designKey(design)), frame = frameOf(design);
  const cur = own.some((g) => g[0] === groundKey(design)) ? groundKey(design) : own[0]?.[0];
  return !own.length ? null : h('div.ground-pick', h('span', 'Arrière-plan'),
    h('div.seg', { role: 'group', 'aria-label': 'Arrière-plan' }, own.map(([k, label]) => {
      const on = k === cur;
      return h('button' + (on ? '.on' : ''), { type: 'button', 'aria-pressed': String(on), onclick: () => onPick(withFrame(k, frame)) }, label);
    })),
    cur.startsWith('legende') ? h('div.frame-pick', h('span', 'Cadre'),
      h('div.seg', { role: 'group', 'aria-label': 'Cadre' }, FRAMES.map(([k, label]) => h('button' + (k === frame ? '.on' : ''), { type: 'button', 'aria-pressed': String(k === frame),
        onclick: (e) => { const at = e.currentTarget.closest('.ground-pick').parentNode; onPick(withFrame(cur, k)); at.querySelector('.frame-pick .on')?.focus({ preventScroll: true }); } /* wird neu gezeichnet: Tastatur bleibt an der Wahl */ }, label)))) : null);
};
// ---- Design „PixelArt“: Landschaften aus Pixeln in der gewählten Farbe
/** Zeichnet die vier Welten in fester Pixelgröße und liefert je Welt und Farbe eine CSS-Regel ([data-px]) mit Farbtönen (--p-…) und Bildern (--px-…).
 *  Erst bei Bedarf und je Kombination nur einmal. Die Bilder sind kleine GIFs als data:-URL: ohne Canvas (Tor und Brave verfälschen das Auslesen) und im PDF-Export nutzbar. */
const Pixel = (() => {
  const lin = (v) => ((v /= 255) <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4), gam = (v) => (v <= .0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - .055);
  const hexRgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  function toLch(hex) {
    const [r, g, b] = hexRgb(hex).map(lin);
    const l = Math.cbrt(.4122214708 * r + .5363325363 * g + .0514459929 * b), m = Math.cbrt(.2119034982 * r + .6806995451 * g + .1073969566 * b), s = Math.cbrt(.0883024619 * r + .2817188376 * g + .6299787005 * b);
    const A = 1.9779984951 * l - 2.428592205 * m + .4505937099 * s, B = .0259040371 * l + .7827717662 * m - .808675766 * s;
    return [Math.hypot(A, B), Math.atan2(B, A)];
  }
  function toHex(L, C, h) {
    for (; ; C *= .94) { // Sättigung senken, bis der Bildschirm den Ton darstellen kann
      const a = C * Math.cos(h), b = C * Math.sin(h), l = (L + .3963377774 * a + .2158037573 * b) ** 3, m = (L - .1055613458 * a - .0638541728 * b) ** 3, s = (L - .0894841775 * a - 1.291485548 * b) ** 3;
      const v = [4.0767416621 * l - 3.3077115913 * m + .2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - .3413193965 * s, -.0041960863 * l - .7034186147 * m + 1.707614701 * s];
      if (C < .002 || v.every((x) => x > -.001 && x < 1.001)) return '#' + v.map((x) => Math.round(255 * gam(Math.min(1, Math.max(0, x)))).toString(16).padStart(2, '0')).join('');
    }
  }
  /** Töne mit fester Helligkeit im Farbton der Präsentation: jede Farbe bleibt gleich gut lesbar. shift = Akzenthelligkeit (-1 … 1) */
  function tones(hex, shift) {
    const [c, h] = toLch(hex), warm = h > 1 && h < 2; // Gelb: hell und satt mischen (sonst schlammig), dunkel als Braun (sonst Oliv)
    const t = (L, k = 1) => {
      if (L > .5 && L < .9) L += shift * (shift > 0 ? .1 : .16);
      if (warm && L > .5) { L += (1 - L) * .45 * Math.min(1, (L - .5) / .13); k *= 1.25; }
      return toHex(L, c * k, warm && L < .7 ? h - (.7 - L) * 1.1 * (h - .75) : h);
    };
    return { t, l0: t(.975, .12), l1: t(.94, .28), l2: t(.89, .45), l3: t(.81, .65), m3: t(.73, .85), m2: t(.63), m1: t(.53), c1: t(.41 + shift * (shift > 0 ? .1 : .16), .85) /* wie d1, folgt der Akzenthelligkeit */, d1: t(.41, .85), d2: t(.27, .55), d3: t(.23, .5) };
  }

  // Zeichenfläche: ein Byte je Pixel (Nummer der Farbe)
  let W, H, px, colors, P;
  const ink = (c) => { let i = colors.get(c); if (i === undefined) colors.set(c, i = Math.min(255, colors.size)); return i; };
  function R(c, x, y, w = 1, h = 1) {
    x |= 0; y |= 0; w |= 0; h |= 0;
    const i = ink(c), x0 = Math.max(0, x), x1 = Math.min(W, x + w);
    if (x1 > x0) for (let j = Math.max(0, y); j < Math.min(H, y + h); j++) px.fill(i, j * W + x0, j * W + x1);
  }
  const rnd = (a, b) => { let n = (a * 374761393 + b * 668265263) | 0; n = Math.imul(n ^ (n >>> 13), 1274126177); return ((n ^ (n >>> 16)) >>> 0) / 4294967296; };
  const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
  /** Himmel in wenigen Stufen, Übergänge gerastert */
  function sky(cols, end) {
    const n = cols.length - 1;
    for (let j = 0; j < end; j++) for (let i = 0; i < W; i++) { const f = j / end * n, k = Math.floor(f), d = Math.max(0, (f - k - .7) / .3); R(cols[Math.min(n, k + (d > (BAYER[(j & 3) * 4 + (i & 3)] + .5) / 16 ? 1 : 0))], i, j); }
  }
  const SPRITES = {
    slime: ['.....kkkkkk.....', '...kkbbbbbbkk...', '..kbbllbbbbbbk..', '.kbblllbbbbbbbk.', '.kblllbbbbbbbbk.', 'kbbbbbkbbbbkbbbk', 'kbbbbbkbbbbkbbbk', 'kbbbbbbbbbbbbbbk', 'kbbbpbbkkbbpbbbk', 'kdbbbbbbbbbbbbdk', '.kddddddddddddk.', '..kkkkkkkkkkkk..'],
    coin: ['..kkkk..', '.kyyyyk.', 'kywyyyok', 'kywyyyok', 'kywyyyok', 'kywyyyok', '.kyyyok.', '..kkkk..'],
    chest: ['..kkkkkkkkkkkk..', '.knnnnnnnnnnnnk.', 'knmmmmmmmmmmmmnk', 'knmmmmmmmmmmmmnk', 'kyyyyyykkyyyyyyk', 'kkkkkkkyykkkkkkk', 'knmmmmkyykmmmmnk', 'knmmmmmkkmmmmmnk', 'knmmmmmmmmmmmmnk', 'knnnnnnnnnnnnnnk', 'kkkkkkkkkkkkkkkk'],
    tree: ['....kkkk....', '..kkggggkk..', '.kgglgggggk.', '.kglggggggk.', 'kgglgggggghk', 'kggggggggghk', 'kgggggggghhk', '.kggggghhhk.', '..kkhhhhkk..', '....knnk....', '....knnk....', '....kkkk....'],
    flag: ['kk......', 'krrk....', 'krrrrk..', 'krrrrrrk', 'krrrrk..', 'krrk....', 'kk......', 'k.......', 'k.......', 'k.......', 'k.......'],
  };
  function sprite(name, x, y, o = {}, s = 1) {
    const C = { k: P.d2, b: P.m2, l: P.l2, d: P.m1, p: '#ff9eb0', y: '#ffd23f', w: '#ffffff', o: '#e09a12', r: '#ef4458', n: '#7a4a26', m: '#b9763d', g: P.m1, h: P.d1, ...o };
    SPRITES[name].forEach((row, j) => [...row].forEach((c, i) => { if (c !== '.') R(C[c], Math.round(x) + i * s, Math.round(y) + j * s, s, s); }));
  }
  const cloud = (x, y, s, c, c2) => { R(c, x + 4 * s, y, 8 * s, 3 * s); R(c, x + 2 * s, y + 2 * s, 14 * s, 3 * s); R(c, x, y + 4 * s, 19 * s, 3 * s); R(c2, x + 2 * s, y + 6 * s, 15 * s, s); };
  const hills = (base, amp, f, ph, c, top) => { for (let i = 0; i < W; i++) { const q = i >> 1 << 1, y = Math.round((base - amp * (Math.sin(q * f + ph) * .6 + Math.sin(q * f * 2.3 + ph * 2) * .4)) / 2) * 2; R(c, i, y, 1, H - y); R(top, i, y, 1, 2); } };
  function stars(n, end) { for (let i = 0; i < n; i++) { const a = rnd(i, 3) * W | 0, b = rnd(i, 4) * end | 0; R(i % 4 ? P.l3 : '#ffffff', a, b); if (i % 15 === 0) { R('#ffffff', a - 1, b, 3, 1); R('#ffffff', a, b - 1, 1, 3); } } }
  function moon(mx, my, r) {
    for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) if (i * i + j * j <= r * r + r * .6) R((i - r * .35) ** 2 + (j - r * .3) ** 2 > r * r * .95 ? '#fff9e3' : '#f6e6b4', mx + i, my + j);
    const s = r / 20; for (const [a, b, z] of [[-6, -4, 4], [4, 5, 5], [5, -8, 3]]) R('#dcc88f', mx + a * s, my + b * s, z * s, (z - 1) * s);
  }
  /** kind: title, a und b (Figuren links/rechts), sec (Kapitel), tall (Hochformat) */
  const SCENES = {
    spielwelt(kind) {
      const { t } = P, g = H - 22, eve = kind === 'sec', T = (day, dusk, k = .8) => (eve ? t(dusk, k) : t(...day));
      sky(eve ? [t(.24, .6), t(.32, .75), t(.42, .85), t(.53, .9), t(.66, .85)] : [t(.79, .75), t(.84, .62), t(.88, .48), t(.92, .34), t(.95, .2)], g - 18);
      if (eve) { stars(60, H * .45); moon(W * .86, 34, 16); } else for (const [x, y, s] of [[.06, 22, 2], [.8, 14, 2], [.47, 9, 1], [.88, 62, 1]]) cloud(W * x, y, s, '#ffffff', P.l1);
      hills(g - 30, 14, .028, 1, T([.84, .6], .46), T([.88, .5], .52)); hills(g - 15, 12, .04, 3.4, T([.75, .8], .36), T([.8, .7], .42));
      if (eve) { // Burg am Horizont
        const x = W - 92, y = g - 62, c = t(.3, .6), c2 = t(.38, .7);
        R(c, x, y + 22, 66, 40); for (let i = 0; i < 66; i += 10) R(c, x + i, y + 17, 6, 5);
        for (const a of [-4, 26, 56]) { const top = a === 26 ? y - 14 : y + 4; R(c2, x + a, top, 14, g - top); for (let i = 0; i < 14; i += 5) R(c2, x + a + i, top - 4, 4, 4); R('#ffd23f', x + a + 5, top + 9, 4, 6); }
        sprite('flag', x + 32, y - 29); R(t(.18, .4), x + 25, g - 20, 16, 20); R(t(.18, .4), x + 27, g - 23, 12, 3);
      }
      R('#9a6238', 0, g, W, 30);
      for (let i = 0; i < W; i++) { const d = 4 + (rnd(i >> 1, 1) * 4 | 0); R(eve ? P.m1 : P.m2, i, g, 1, d); R(P.d1, i, g + d); R(eve ? P.m2 : P.m3, i, g, 1, 2); }
      R(P.d2, 0, g - 1, W, 1);
      for (let i = 0; i < W / 5; i++) R(i % 2 ? '#7d4c29' : '#b67c4c', rnd(i, 7) * W, g + 11 + rnd(i, 8) * 10, 3, 2);
      if (!eve) for (let a = 9; a < W; a += 23) { const i = a % 3; R(P.d2, a + 1, g - 5, 1, 4); R(i ? '#ffffff' : '#ffd23f', a, g - 7, 3, 3); R(i ? '#ffd23f' : '#ffffff', a + 1, g - 6); }
      if (kind === 'title') { sprite('tree', 8, g - 12); sprite('slime', 34, g - 12); for (const a of [62, 74, 86]) sprite('coin', a, g - 15); sprite('chest', W - 52, g - 11); sprite('flag', W - 22, g - 11); }
      else if (kind === 'a') { sprite('slime', 16, g - 12); sprite('tree', W - 24, g - 12); } else if (kind === 'b') { sprite('tree', 12, g - 12); sprite('slime', W - 34, g - 12); } else if (kind === 'tall') { sprite('slime', 12, g - 12); sprite('tree', W - 22, g - 12); }
    },
    abenteuer(kind) {
      const { t } = P, k = { k: t(.13, .4) }, sec = kind === 'sec';
      sky([t(.17, .45), t(.23, .6), t(.3, .75), t(.38, .85), t(.48, .9)], H - 30); stars(W * H / 640, H * .56);
      if (sec) moon(W * .82, 62, 40); else moon(kind === 'b' ? W * .1 : W * .9, kind === 'title' ? 24 : 18, kind === 'title' ? 19 : 14);
      const peaks = (b, s, c, hi, o) => { for (let i = 0; i < W; i++) { const q = (i + o) % s, h = Math.abs(q - s / 2), y = b + Math.round(h * .8) + (rnd((i + o) / s | 0, o) * 12 | 0); R(c, i, y, 1, H - y); if (h < s * .16) R(hi, i, y, 1, Math.max(1, 5 - h * .5 + (i % 3))); } };
      peaks(H - 92, 88, t(.42, .7), t(.7, .5), 10); peaks(H - 68, 64, t(.33, .7), t(.45, .6), 40);
      for (let i = -6; i < W; i += 11) { const h = 18 + (rnd(i, 5) * 12 | 0), b = H - 16; for (let j = 0; j < h; j++) { const w = 1 + (j % 6) + (j / 4 | 0); R(t(.21, .55), i + 6 - (w >> 1), b - h + j, w, 1); } }
      R(t(.16, .45), 0, H - 18, W, 18); for (let i = 0; i < W; i += 3) R(t(.21, .55), i, H - 19 - (rnd(i, 9) * 2 | 0), 2, 2);
      const fire = (x, y) => { R('#7a4a26', x - 2, y + 8, 14, 3); R('#5a3418', x, y + 11, 10, 2); R('#ef7d1a', x, y, 10, 8); R('#ffd23f', x + 2, y + 2, 6, 6); R('#fff3b0', x + 4, y + 4, 2, 4); R('#ef7d1a', x + 3, y - 4, 3, 4); };
      if (kind === 'title' || sec) { fire(sec ? W - 74 : 30, H - 22); sprite('slime', sec ? W - 54 : 48, H - 22, k); sprite('chest', W - 30, H - 21, k); }
      else if (kind === 'b') sprite('slime', W - 32, H - 21, k); else sprite('slime', 16, H - 21, k);
    },
    /** Himmel, Hügel, Gras und Schleim in der gewählten Farbe; Stein (Grau mit einem Hauch davon), Ziegel, Sand, Gold und Holz behalten ihre eigene */
    konsole(kind) {
      const { t } = P, g = H - 20, sec = kind === 'sec', dim = (day, dusk) => (sec ? dusk : day), leaf = { g: '#5fae5b', h: '#3f8748', l: '#b5e08f' };
      R(sec ? P.l3 : P.l1, 0, 0, W, H); for (let j = 0; j < H; j += 16) for (let i = 0; i < W; i += 16) { if (((i + j) / 16) & 1) R(sec ? t(.785, .7) : t(.925, .33), i, j, 16, 16); R(sec ? P.m3 : P.l2, i + 7, j + 7, 2, 2); }
      for (const [x, y, s] of kind === 'tall' ? [[.08, 26, 2], [.62, 58, 2]] : [[.05, 20, 2], [.78, 12, 2], [.5, 8, 1]]) cloud(W * x, y, s, dim('#ffffff', '#fff3dc'), dim(P.l2, '#f3d3a8'));
      hills(H - 48, 15, .034, 2, dim(P.l3, P.m3), dim(P.l2, P.l3));
      const [s1, s2, s3] = sec ? [t(.6, .12), t(.7, .1), t(.47, .14)] : [t(.79, .09), t(.87, .07), t(.68, .11)], [b1, b2] = dim(['#e3a184', '#c97f62'], ['#b96a4e', '#96503a']), [d1, d2] = dim(['#f1dcb2', '#dcbd86'], ['#d9b377', '#b98f55']), glow = dim('#fff3b0', '#ffd23f');
      for (let i = -4, n = 0; i < W; i += 30, n++) { // Türme aus Stein, Häuser aus Ziegeln und Sand
        const h = 16 + (rnd(n, 2) * 12 | 0), y = g - h, k = n % 3;
        if (k === 0) { R(s1, i + 2, y - 8, 18, h + 8); R(s3, i + 17, y - 8, 3, h + 8); for (let x = 0; x < 20; x += 8) R(s1, i + 1 + x, y - 13, 5, 5); R(s2, i + 1, y - 8, 20, 2); for (let q = 0; q < 5; q++) R(s2, i + 4 + (rnd(n, q) * 9 | 0), y + q * 6, 4, 2); R(glow, i + 9, y - 1, 4, 6); R(s3, i + 9, y - 2, 4, 1); }
        else {
          const [w1, w2, r1, r2] = k === 1 ? [d1, d2, b1, b2] : [b1, b2, P.m2, P.m1];
          R(w1, i + 3, y, 18, h); R(w2, i + 18, y, 3, h); if (k === 2) for (let q = 3; q < h; q += 4) R(w2, i + 3 + (q & 4), y + q, 9, 1);
          for (let q = 0; q < 5; q++) R(q ? r1 : r2, i + 8 - q * 2, y - 10 + q * 2, 8 + q * 4, 2); R(r2, i, y - 1, 24, 1);
          R(glow, i + 6, y + 4, 4, 4); R(glow, i + 13, y + 4, 4, 4); if (h > 21) R(w2, i + 9, g - 8, 6, 8);
        }
      }
      // Mauer aus versetzten grauen Steinen, obenauf Gras
      const m = [t(.66, .1), t(.7, .09), t(.61, .12)];
      R(t(.42, .14), 0, g, W, 20);
      for (let r = 0; r < 3; r++) for (let i = r & 1 ? -8 : 0, n = 0; i < W; i += 16, n++) { const y = g + 3 + r * 6, q = rnd(n, r + 20); R(m[q * 3 | 0], i, y, 15, 5); R(t(.8, .07), i, y, 15, 1); R(t(.53, .13), i + 14, y + 1, 1, 4); if (q > .8) { R(t(.53, .13), i + 5, y + 2, 3, 1); R(t(.53, .13), i + 7, y + 3); } else if (q < .14) R(P.m2, i + 2, y, 6, 2); }
      R(P.d1, 0, g, W, 1); R(P.m3, 0, g + 1, W, 1); for (let i = 0; i < W; i += 2) R(P.m2, i, g + 2, 2, 1 + (rnd(i, 6) * 4 | 0));
      const block = (x, y) => { R('#8a5a12', x, y, 14, 14); R('#f7bf33', x + 1, y + 1, 12, 12); R('#ffe28a', x + 1, y + 1, 12, 2); R('#d18f16', x + 1, y + 11, 12, 2); R('#fff3b0', x + 5, y + 5, 4, 4); for (const [i, j] of [[2, 3], [11, 3], [2, 10], [11, 10]]) R('#8a5a12', x + i, y + j); };
      const bricks = (x, y, n) => { for (let i = 0; i < n; i++) { R('#7d3f2c', x + i * 14, y, 14, 14); R('#cf7a5a', x + i * 14, y + 1, 13, 6); R('#cf7a5a', x + i * 14, y + 8, 6, 5); R('#cf7a5a', x + i * 14 + 7, y + 8, 6, 5); R('#eba686', x + i * 14, y + 1, 13, 1); } };
      if (sec) { sprite('slime', W - 92, g - 60, {}, 5); sprite('coin', W - 112, g - 8); bricks(W - 60, 30, 1); block(W - 46, 30); bricks(W - 32, 30, 1); }
      else if (kind === 'title') { sprite('tree', 8, g - 12, leaf); sprite('slime', 28, g - 12); for (const a of [54, 65, 76]) sprite('coin', a, g - 14); sprite('chest', W - 46, g - 11); sprite('tree', W - 22, g - 12, leaf); bricks(8, 84, 1); block(22, 84); sprite('coin', 25, 72); block(W - 36, 62); bricks(W - 22, 62, 1); }
      else if (kind === 'b') { sprite('tree', 12, g - 12, leaf); sprite('slime', W - 32, g - 12); } else { sprite('slime', 14, g - 12); sprite('tree', W - 24, g - 12, leaf); }
    },
    karte(kind) {
      const { t } = P, dot = (x, y, w) => { R(t(.72, .85), x, y, w, 1); R(t(.72, .85), x + 2, y - 1, w - 2, 1); };
      R(t(.66, .95), 0, 0, W, H); for (let i = 0; i < W * H / 380; i++) { const a = rnd(i, 1) * W, b = rnd(i, 2) * H; if (i % 3) dot(a, b, 5); else { R(t(.61), a, b, 5, 1); R(t(.61), a + 2, b - 1, 3, 1); } }
      const x = W - 320, y = H - 180; // Inseln hängen an den Ecken: [Mitte x, y, Halbachsen]
      const isles = kind === 'title' ? [[36, y + 160, 74, 30], [x + 286, y + 148, 62, 38], [W / 2, H + 8, 120, 24], [x + 300, 10, 48, 20], [14, 12, 42, 22]] : kind === 'sec' ? [[x + 262, y + 96, 58, 62], [-6, H - 4, 90, 26], [40, -4, 60, 18]] : [[-4, H - 6, 62, 30], [x + 324, H - 8, 64, 34], [x + 326, 4, 40, 22], [-6, 4, 36, 20]];
      const inside = (i, j, e) => isles.some(([a, b, r, s]) => { const n = 1 + .12 * Math.sin(i * .11 + j * .07) + .08 * Math.sin(j * .23 - i * .05); return ((i - a) / (r * n + e)) ** 2 + ((j - b) / (s * n + e)) ** 2 < 1; });
      for (let j = 0; j < H; j += 2) for (let i = 0; i < W; i += 2) { const c = inside(i, j, -7) ? ((i + j) % 14 ? t(.83, .65) : t(.78, .75)) : inside(i, j, -1) ? '#f3dca6' : inside(i, j, 2) ? '#ffffff' : inside(i, j, 7) ? t(.76, .75) : ''; if (c) R(c, i, j, 2, 2); }
      const o = { g: t(.55), h: t(.42) }, trees = (l) => { for (const [a, b] of l) sprite('tree', a, b, o); };
      if (kind === 'title') {
        trees([[4, H - 44], [20, H - 50], [W - 24, H - 58], [W - 44, H - 60], [8, 4], [24, 0], [W - 26, 0]]);
        for (let i = 0; i < 13; i++) { const a = 44 + i * (W - 110) / 12, b = H - 11 - Math.max(0, Math.abs(i - 6) - 4) * 5, s = i % 4 === 0; R('#4a3424', a - 1, b - 1, s ? 9 : 5, s ? 7 : 4); R(s ? (i ? P.m1 : '#ffd23f') : '#fff8e6', a, b, s ? 7 : 3, s ? 5 : 2); }
        sprite('slime', 38, H - 38); sprite('flag', W - 60, H - 42); sprite('chest', W - 44, H - 40);
      } else if (kind === 'sec') { trees([[x + 222, y + 66], [x + 236, y + 56], [x + 290, y + 78], [x + 226, y + 112], [6, H - 20], [30, H - 18]]); sprite('flag', x + 254, y + 66, {}, 4); sprite('slime', x + 270, y + 122); }
      else { trees([[4, H - 30], [18, H - 22], [W - 20, H - 32], [W - 34, H - 26], [W - 14, 0]]); sprite('slime', kind === 'b' ? W - 34 : 30, H - 15); }
    },
  };
  /** GIF aus Farbnummern (LZW), als data:-URL */
  function gif() {
    const out = [71, 73, 70, 56, 57, 97, W & 255, W >> 8, H & 255, H >> 8, 0xf7, 0, 0], table = new Uint8Array(768);
    for (const [c, i] of colors) table.set(hexRgb(c), i * 3);
    out.push(...table, 44, 0, 0, 0, 0, W & 255, W >> 8, H & 255, H >> 8, 0, 8);
    const data = []; let bits = 0, n = 0, size = 9, next = 258, dict = new Map(), cur = px[0];
    const emit = (code) => { bits |= code << n; n += size; while (n >= 8) { data.push(bits & 255); bits >>>= 8; n -= 8; } };
    emit(256);
    for (let i = 1; i < px.length; i++) {
      const key = cur << 8 | px[i], hit = dict.get(key);
      if (hit !== undefined) { cur = hit; continue; }
      emit(cur); cur = px[i];
      if (next === 4096) { emit(256); dict = new Map(); next = 258; size = 9; } else { if (next >= 1 << size) size++; dict.set(key, next++); }
    }
    emit(cur); emit(257); if (n) data.push(bits & 255);
    for (let i = 0; i < data.length; i += 255) { const part = data.slice(i, i + 255); out.push(part.length, ...part); }
    out.push(0, 59);
    let s = ''; for (const b of out) s += String.fromCharCode(b);
    return 'data:image/gif;base64,' + btoa(s);
  }
  const rules = new Map(); let sheet;
  /** Schlüssel für data-px; legt die Regel beim ersten Mal an */
  function use(ground, hex, light = 0) {
    const step = Math.round(light / 20), world = SCENES[ground] ? ground : 'spielwelt', key = world + hex.replace('#', '-') + (step ? (step > 0 ? 'h' : 'd') + Math.abs(step) : '');
    if (!rules.has(key)) {
      P = tones(hex, step / 5);
      let css = '';
      for (const k of ['l0', 'l1', 'l2', 'l3', 'm3', 'm2', 'm1', 'c1', 'd1', 'd2', 'd3']) css += `--p-${k}:${P[k]};`;
      for (const kind of ['title', 'a', 'b', 'sec', 'tall']) { [W, H] = kind === 'tall' ? [160, 320] : [320, 180]; px = new Uint8Array(W * H); colors = new Map(); SCENES[world](kind); css += `--px-${kind}:url(${gif()});`; }
      const rule = `[data-px="${key}"]{${css}}`;
      rules.set(key, rule);
      if (!sheet) { sheet = document.createElement('style'); document.head.append(sheet); }
      sheet.sheet.insertRule(rule, sheet.sheet.cssRules.length);
    }
    return key;
  }
  return { use, css: (root) => [root, ...root.querySelectorAll('[data-px]')].map((e) => rules.get(e.dataset.px) || '').filter((r, i, l) => l.indexOf(r) === i).join('\n') };
})();

/** Akzentfarbe aufhellen oder abdunkeln. Die hellste Stufe bleibt auf Weiß lesbar. */
const accentMix = (color, light) => (light ? `color-mix(in oklab, ${color}, ${light > 0 ? 'white' : 'black'} ${Math.abs(light) * (light > 0 ? .18 : .58)}%)` : color);
/** Farbe (Akzent) und Design auf ein Element anwenden; light = Akzenthelligkeit, ground = Hintergrundhelligkeit der Folie (je -100 … 100), blur = Unschärfe des Hintergrunds in vier Stufen (0 = aus) */
function applyAccent(el, theme, design, light, ground, blur) {
  // Nur der Hintergrund des Designs wird heller oder dunkler (style.css → „Hintergrundhelligkeit“), 0 = Original
  if (ground) { el.dataset.bgl = ground > 0 ? 'clair' : 'sombre'; el.style.setProperty('--bgn', String(Math.min(100, Math.abs(ground)) / 100)); }
  else { delete el.dataset.bgl; el.style.removeProperty('--bgn'); }
  if (blur > 0) { el.dataset.bgb = ''; el.style.setProperty('--bgb', String(Math.min(4, blur) / 4)); } // kostet Leistung: ohne Unschärfe entsteht keine Ebene
  else { delete el.dataset.bgb; el.style.removeProperty('--bgb'); }
  if (design !== undefined) setDesign(el, design);
  const t = themeOf(theme);
  // Pinnwand: nur der Akzent auf dem Papier, der Kork behält seinen Ton. Sonst folgen alle Töne des Designs der Farbe.
  const pin = el.dataset.design === 'pinnwand', brand = pin ? t[2] : accentMix(t[2], light);
  el.style.setProperty('--brand', brand);
  el.style.setProperty('--al', String((light || 0) / 100)); // für Akzente mit fester Helligkeit (style.css)
  el.style.setProperty('--brand-2', `color-mix(in srgb, ${brand} 75%, white)`);
  el.style.setProperty('--brand-ink', `color-mix(in srgb, ${brand} 80%, var(--text))`);
  el.style.setProperty('--pink', pin ? t[3] : accentMix(t[3], light));
  for (const [name, base] of [['--paper-line', '--pin-c'], ['--paper-ink', '--acc']]) {
    if (pin && light) el.style.setProperty(name, accentMix(`var(${base})`, light)); else el.style.removeProperty(name);
  }
  brandInk(el, t[2], light);
  if (ground && el.style.getPropertyValue('--on-brand') !== '#fff') el.dataset.bgi = 'sombre'; else delete el.dataset.bgi; // dunkle Schrift auf der Farbe
  if (el.dataset.design === 'pixel') el.dataset.px = Pixel.use(el.dataset.ground, t[2], light); else delete el.dataset.px;
  el.dataset.accent = t[0];
  el.querySelectorAll('img[data-diagram]').forEach(showDiagram);
}
const BRAND_PROPS = ['--brand', '--brand-2', '--brand-ink', '--pink', '--on-brand', '--brand-deep', '--brand-btn', '--al'];
/** Lesbar auf jeder Farbe: Schrift auf der Farbe (--on-brand, dunkel auf Sonne, Gelb, Mint und Himmelblau), die Farbe so weit abgedunkelt,
 *  dass sie sich von Weiß klar abhebt (--brand-deep, mind. 4,5 : 1), und die Fläche großer Knöpfe (--brand-btn).
 *  Beide folgen der Akzenthelligkeit (light) wie --brand, z. B. das Schild unter dem Titel */
function brandInk(el, hex, light = 0) {
  const lin = (v) => ((v /= 255) <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4);
  const white = (c) => 1.05 / (.2126 * lin(c[0]) + .7152 * lin(c[1]) + .0722 * lin(c[2]) + .05);
  const rgb = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)), bright = white(rgb) < 2.7 && light > -15;
  let deep = rgb;
  while (white(deep) < 4.5) deep = deep.map((v) => v * .97);
  deep = `rgb(${deep.map(Math.round).join(' ')})`;
  el.style.setProperty('--on-brand', bright ? '#1f1a0a' : '#fff');
  el.style.setProperty('--brand-deep', accentMix(deep, light));
  el.style.setProperty('--brand-btn', accentMix(bright ? hex : deep, light));
}

// ---- Bilder
/** Schrift auf einer Fläche in dieser Farbe (#rrggbb): Dunkel oder Weiß, was besser zu lesen ist (Kontrast nach WCAG) */
function textOn(hex) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((x) => (x <= .04045 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4));
  const l = .2126 * r + .7152 * g + .0722 * b;
  return 1.05 / (l + .05) >= (l + .05) / .0577 ? '#ffffff' : '#16181d';
}
let mediaAs = null; // solange eine Miniatur gezeichnet wird: Name → kleines Vorschaubild (Thumbs in teacher.js)
const mediaUrl = (name) => mediaAs?.(name) || originalUrl(name);
const originalUrl = (name) => String(name).startsWith('data:image/svg+xml,') ? name /* Platzhalter: frontBlank */ : globalThis.quizeImage?.(name) || QZ.url('/media/' + encodeURIComponent(name) + '?v=2'); // v=2: Browser hielten Bilder früher ein Jahr vor, gesperrte wären dort geblieben
// Nur das Bild tönen und weichzeichnen. Nachweise und Folieninhalt liegen darüber.
/** „X“ oben rechts in Popups (Dialoge, Blätter, Ton-Feld) */
const closeBtn = (close, cls = '') => h('button.btn.icon.ghost' + cls, { type: 'button', title: 'Fermer', 'aria-label': 'Fermer', onclick: close }, icon('close'));
function applyBgOverlay(el, overlay) {
  el.classList.toggle('has-overlay', !!overlay?.enabled);
  if (!overlay?.enabled) return;
  const rgb = overlay.color === 'white' ? '255 255 255' : '0 0 0';
  el.style.setProperty('--overlay-color', 'rgb(' + rgb + ' / ' + overlay.opacity + '%)');
  el.style.setProperty('--overlay-blur', overlay.blur);
}

/** Hintergrundbild einer Folie auf der Handy-Karte (Kästen darüber hell oder dunkel) */
function slideCardBg(card, q, design) {
  if (design) setDesign(card, design);
  if (!q.bg) return card;
  card.classList.add('has-bg');
  applyBgOverlay(card, q.bgOverlay);
  if (q.bgStyle === 'dark') card.classList.add('bg-dark');
  card.style.setProperty('--bg-img', `url("${mediaUrl(q.bg)}")`);
  return card;
}
function blobToDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result);
    r.onerror = () => reject(r.error);
    r.readAsDataURL(blob);
  });
}
/** Durchsichtiges Bild mit den Maßen des Originals: hält auf Tablets den Platz frei, wenn Bilder nur beim Host erscheinen */
const frontBlank = ([w, h] = [1200, 800]) => 'data:image/svg+xml,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${+w}" height="${+h}"/>`);
// Zoom in Sitzungen sperren (Teilnahmeseite, Präsentieren, Fernbedienung): Aufziehen mit zwei Fingern, Doppeltippen oder Strg + Mausrad
// vergrößert sonst die Seite, Knöpfe und Timer rutschen aus dem Bild. Scrollen bleibt erlaubt (touch-action: pan-x pan-y).
// Android: Viewport mit maximum-scale=1 (verhindert auch das Vergrößern beim Tippen in ein Eingabefeld);
// iOS übergeht „user-scalable=no“, daher dort zusätzlich die Gesten selbst abfangen.
// Gilt auch über Minispielen: Beim Puzzle zoomte der Browser trotz touch-action: none, statt das Teil zu drehen (etwa wenn
// der zweite Finger neben dem Spielfeld aufsetzt, oder in Safari). preventDefault verhindert nur das Zoomen des Browsers –
// die Pointer-Events, mit denen Puzzle, 3D-Welt und Steuerung die Finger lesen, kommen weiter an.
const [lockZoom, resetZoom] = (() => {
  const stopPinch = (e) => { if (e.touches.length > 1) e.preventDefault(); };
  const stopWheel = (e) => { if (e.ctrlKey) e.preventDefault(); }; // auch Aufziehen auf dem Touchpad
  const stopGesture = (e) => e.preventDefault();
  let locked = false, free = '';
  const content = () => (locked ? `${free}, maximum-scale=1, user-scalable=no` : free);
  const lock = (on) => {
    if (on === locked) return;
    locked = on;
    document.documentElement.classList.toggle('no-zoom', on);
    const meta = document.querySelector('meta[name=viewport]');
    if (meta && on) free = meta.content;
    if (meta) meta.content = content();
    const fn = on ? 'addEventListener' : 'removeEventListener';
    document[fn]('touchmove', stopPinch, { passive: false }); // nicht touchstart: sonst gingen Tipps mit dem zweiten Daumen verloren
    document[fn]('wheel', stopWheel, { passive: false });
    for (const ev of ['gesturestart', 'gesturechange']) document[fn](ev, stopGesture, { passive: false });
  };
  /** Doch vergrößert (Bedienungshilfen, ältere Browser)? Zurück auf 100 %. Browser setzen den Zoom zurück, sobald sich die Startgröße
   *  im Viewport ändert, deshalb kurz 1.01 (alle drei Werte, sonst übergeht Chrome es). Ohne Zoom passiert nichts. Browserzoom (Strg +) lässt sich so nicht ändern. */
  const reset = () => {
    const meta = document.querySelector('meta[name=viewport]');
    if (!locked || !meta || !(globalThis.visualViewport?.scale > 1.01)) return;
    meta.content = free.replace('initial-scale=1', 'initial-scale=1.01, minimum-scale=1.01, maximum-scale=1.01');
    setTimeout(() => { meta.content = content(); }, 60);
  };
  return [lock, reset];
})();
/** Bild bildschirmfüllend zeigen; Tippen/Klicken/Esc schließt */
function zoomImage(src, slide) {
  const ov = h('div.img-zoom' + (slide ? '.slide-zoom' : ''), { role: 'dialog', 'aria-label': slide ? 'Diapositive agrandie' : 'Image agrandie' }, slide || h('img', { src, alt: '' }), h('button.btn.icon', { 'aria-label': 'Fermer' }, icon('close')));
  const close = () => { ov.remove(); document.removeEventListener('keydown', esc); };
  const esc = (e) => { if (e.key === 'Escape') close(); };
  ov.addEventListener('click', close);
  document.addEventListener('keydown', esc);
  document.body.append(ov);
}

/** Zahl animiert hochzählen */
function countUp(el, to, { dec = 0, ms = 700, group = false } = {}) {
  const from = parseFloat(el.dataset.v || '0');
  el.dataset.v = to;
  // group: Tausenderpunkte (12.500)
  const show = (v) => (group ? Number(v.toFixed(dec)).toLocaleString('fr-FR', { minimumFractionDigits: dec, maximumFractionDigits: dec }) : v.toFixed(dec).replace('.', DEC));
  if (prefersReducedMotion() || from === to) { el.textContent = show(to); return; }
  const t0 = performance.now();
  (function step(t) {
    const k = Math.min(1, (t - t0) / ms), e = 1 - Math.pow(1 - k, 3);
    el.textContent = show(from + (to - from) * e);
    if (k < 1) requestAnimationFrame(step);
  })(t0);
}

/** Zahl hochzählen, ab delay. Am Ende steht immer genau fmt(to), auch wenn der Tab im Hintergrund keine Bilder zeichnet */
function rollNumber(el, from, to, { delay = 0, ms = 900, fmt = fmtNum, round = Math.round } = {}) {
  if (prefersReducedMotion() || from === to) { el.textContent = fmt(to); return; }
  el.textContent = fmt(from);
  let done = false;
  setTimeout(() => {
    const t0 = performance.now();
    (function step(t) {
      const k = Math.max(0, (t - t0) / ms);
      if (done || k >= 1) return;
      el.textContent = fmt(round(from + (to - from) * (1 - Math.pow(1 - k, 3))));
      requestAnimationFrame(step);
    })(t0);
  }, delay);
  setTimeout(() => { done = true; el.textContent = fmt(to); }, delay + ms);
}
/** Ablauf in jeder Tabelle: alter Stand → „+12“ erscheint → wird dazugezählt → Plätze wechseln (Millisekunden) */
const TALLY = { chip: 700, count: 1250, ms: 950, slide: 2350, move: 1100 };
/** Rangliste direkt nach einem Minispiel: kurz der alte Stand, dann zählen die Bonuspunkte dazu, währenddessen wechseln schon die Plätze */
const TALLY_GAME = { chip: 1000, count: 1500, ms: 2200, slide: 1800, move: 1700 };
/** Punktestand mit Zugewinn: „+12“ vor die Zahl setzen und dazuzählen. prev fehlt oder unverändert = nur die Zahl */
function tallyScore(el, prev, score, opts = {}) {
  const fmt = opts.fmt || fmtNum, diff = score - prev, time = opts.time || TALLY;
  if (prev == null || !diff) { el.textContent = fmt(score); return; }
  const chip = h('em.plus', (diff > 0 ? '+' : '−') + fmt(Math.abs(diff)));
  el.before(chip);
  if (!prefersReducedMotion()) chip.style.animationDelay = time.chip + 'ms';
  rollNumber(el, prev, score, { ...opts, delay: time.count, ms: time.ms });
}
/** Zeilen stehen bis zum Platzwechsel auf ihren alten Plätzen (prevPos) und gleiten dann auf die neuen.
 *  Aufrufen, sobald sie im Dokument stehen. after() läuft zu Beginn des Platzwechsels */
function tallySlide(rows, els, after, time = TALLY) {
  if (prefersReducedMotion() || !els.length || !els[0].isConnected) { if (after) after(); return; }
  if (after) setTimeout(after, time.slide);
  const slots = els.map((el) => [el.offsetLeft, el.offsetTop]); // Layout-Position, unabhängig vom Überblenden
  const old = rows.map((_, i) => i).sort((a, b) => rows[a].prevPos - rows[b].prevPos); // alter Platz → Zeile
  old.forEach((i, from) => {
    const dx = slots[from][0] - slots[i][0], dy = slots[from][1] - slots[i][1];
    if (!dx && !dy) return;
    const zIndex = i < from ? 2 : 1; // Aufsteiger gleiten über die anderen
    els[i].animate([{ translate: `${dx}px ${dy}px`, zIndex }, { translate: '0px 0px', zIndex }],
      { duration: time.move, delay: time.slide, easing: 'cubic-bezier(.6,0,.2,1)', fill: 'backwards' });
  });
}

/**
 * Rangliste, die sich live ändert: Zeilen werden wiederverwendet und gleiten bei Platzwechseln
 * an ihre neue Stelle (FLIP). make(item) baut eine Zeile, fill(row, item, index, isNew) füllt sie.
 */
function rankList(el, make, fill) {
  const rows = new Map();
  return (items) => {
    const before = new Map();
    rows.forEach((r, k) => before.set(k, r.getBoundingClientRect().top));
    const keep = new Set(items.map((x) => x.id));
    rows.forEach((r, k) => { if (!keep.has(k)) { r.remove(); rows.delete(k); } });
    items.forEach((x, i) => {
      let r = rows.get(x.id);
      const isNew = !r;
      if (isNew) { r = make(x); rows.set(x.id, r); }
      fill(r, x, i, isNew);
      if (el.children[i] !== r) el.insertBefore(r, el.children[i] || null);
    });
    if (prefersReducedMotion()) return;
    rows.forEach((r, k) => {
      const old = before.get(k);
      if (old == null) return;
      const dy = old - r.getBoundingClientRect().top;
      if (Math.abs(dy) < 2) return;
      r.animate([{ transform: `translateY(${dy}px)` }, { transform: 'none' }], { duration: 700, easing: 'cubic-bezier(.16,1,.3,1)' });
      // wer aufsteigt, leuchtet kurz auf
      if (dy > 0) r.animate([{ boxShadow: '0 0 0 4px color-mix(in srgb, var(--green) 70%, transparent)' }, { boxShadow: '0 0 0 0 transparent' }], { duration: 1400, easing: 'ease-out' });
    });
  };
}

/** Uhrabgleich Server ↔ Gerät für Countdown */
let clockOffset = 0;
const syncClock = (serverNow) => { if (serverNow) clockOffset = serverNow - Date.now(); };
const serverTime = () => Date.now() + clockOffset;

/** Farben der Antworten, immer als --c gesetzt: Ein Design kann sie über --opt-1 … --opt-8 ersetzen (Comic: Rosa, Mint, Gelb, Hellblau …) */
const OPTION_HEX = ['#6c4cf1', '#ff4f8b', '#14b8a6', '#ff9f1c', '#2f80ff', '#e0457b', '#8bc34a', '#9b51e0']; // feste Farben für Zeichenflächen (3D-Welt), die kein var() verstehen
const OPTION_COLORS = OPTION_HEX.map((c, i) => `var(--opt-${i + 1}, ${c})`);
/** Kategorien und Begriffe beim Zuordnen: ohne Rot und Grün, denn diese Farben zeigen in der Auflösung falsch und richtig */
const SORT_COLORS = ['#2468d8', '#d97706', '#8b3fd9', '#0a8fb8', '#a0692b', '#4b4fc4', '#b8860b', '#5b6678'];
/** Skala mit mehreren Aussagen: höchstens so viele Aussagen (wie im Server) */
const MAX_STATEMENTS = 6;

/**
 * Skala mit mehreren Aussagen: je Aussage ein Schieberegler (Farbe wie auf dem Beamer).
 * start: bisherige Antwort (Array) oder null → alle Regler in der Mitte.
 * onChange(values, k) bei jeder Bewegung. disabled → nur Ansicht (Vorschau im Editor).
 */
function scaleSliders(q, start, { onChange, disabled } = {}) {
  const span = q.max - q.min || 1;
  const mid = q.min + Math.floor(span / 2);
  const vals = q.statements.map((_, k) => (Array.isArray(start) && Number.isInteger(start[k]) ? start[k] : mid));
  const ticks = Array.from({ length: q.max - q.min + 1 }, (_, i) => q.min + i);
  const items = q.statements.map((st, k) => {
    const range = h('input.sl-range', { type: 'range', min: q.min, max: q.max, step: 1, value: vals[k], disabled: !!disabled, 'aria-label': plain(st || `Affirmation ${k + 1}`) });
    const bubble = h('output.sl-val', String(vals[k]));
    const wrap = h('div.sl-wrap', range, bubble);
    const item = h('div.sl-item' + (Array.isArray(start) ? '' : '.fresh'), { style: { '--c': OPTION_COLORS[k % OPTION_COLORS.length] } },
      rich('div.sl-text', st || `Affirmation ${k + 1}`), wrap,
      h('div.sl-ticks', { 'aria-hidden': 'true' }, ticks.map((t) => h('span', { style: { '--t': (t - q.min) / span } }, String(t)))));
    const show = () => {
      wrap.style.setProperty('--pn', String((vals[k] - q.min) / span));
      bubble.textContent = String(vals[k]);
      range.setAttribute('aria-valuetext', `${vals[k]}${vals[k] === q.min && q.labels[0] ? ' – ' + plain(q.labels[0]) : vals[k] === q.max && q.labels[1] ? ' – ' + plain(q.labels[1]) : ''}`);
    };
    show();
    range.addEventListener('input', () => {
      const v = Number(range.value);
      if (v !== vals[k]) vibrate(6);
      vals[k] = v; item.classList.remove('fresh'); show();
      if (onChange) onChange(vals.slice(), k);
    });
    return item;
  });
  const labels = (q.labels[0] || q.labels[1]) ? h('div.scale-labels.sl-legend', rich('span', q.labels[0] ? `${q.min} = ${q.labels[0]}` : ''), rich('span', q.labels[1] ? `${q.max} = ${q.labels[1]}` : '')) : null;
  return { el: h('div.sl-list', labels, items), values: () => vals.slice() };
}
const LETTERS = 'ABCDEFGH';

/** Emoji-Reaktionen in der Lobby (Reihenfolge = Index für den Server) */
const REACTIONS = ['👍', '❤️', '😂', '🔥', '🎉', '👋']; // Reihenfolge wie auf dem Server (Index)
/** Fragen mit Lösung, Punkten und Auflösung: Multiple Choice / Wahr-Falsch im Quiz-Modus (type 'quiz')
 *  und Schätzfragen, solange der Quiz-Schalter nicht aus ist (quiz: false); Ranking nur mit quiz: true.
 *  Lückentext, Zuordnen und Gruppieren haben immer eine Lösung */
const isScored = (q) => !!q && (['quiz', 'gap', 'match', 'group'].includes(q.type) || (q.type === 'estimate' && q.quiz !== false) || (q.type === 'ranking' && q.quiz === true));
/** Aufgaben mit mehreren Teilen (Punkte anteilig): Lückentext, Zuordnen, Gruppieren, Ranking mit Punkten, Mehrfachauswahl im Quiz */
const isPartial = (q) => isScored(q) && (q.type === 'quiz' ? !!q.multi : q.type !== 'estimate');
/** Wortwolke/offene Frage: wie viele Einträge gehen noch? (Wortwolke mit „Mehrfach senden“: je Absenden wieder maxEntries,
 *  insgesamt höchstens 60 wie auf dem Server) */
const entriesLeft = (q, n) => (q.type === 'wordcloud' && q.repeat ? Math.min(q.maxEntries || 3, 60 - n) : (q.maxEntries || 1) - n);
/** Dezimalzeichen der Sprache: „,“ oder „.“ */
const DEC = (1.5).toLocaleString('fr-FR')[1];
/** Eingetippte Zahl lesen (dec = erlaubte Nachkommastellen), sonst null: „12.500“ und „3,5“, auf Englisch „12,500“ und „3.5“ */
function parseNum(t, dec = 0) {
  let s = String(t).replace(/\s/g, '');
  if (DEC === ',') s = dec ? s : s.replace(/\./g, '');
  else s = s.replace(/,(?=\d{3}(?:\D|$))/g, '');
  const n = Number(s.replace(',', '.'));
  return Number.isFinite(n) ? n : null;
}
/** Zahl formatieren (Tausenderpunkte, Komma; je nach Sprache) */
const classPoints = n => Number(n).toLocaleString('fr-FR', { maximumFractionDigits: 1 });
const classGain = row => tx('‹Classe› +') + classPoints(row.points) + ' sur ' + classPoints(row.max) + ' points';
function fmtNum(n, dec = 0) {
  if (n == null || !Number.isFinite(Number(n))) return '–';
  // Tausenderpunkte erst ab 5 Stellen (Jahreszahlen wie 1989 bleiben ohne Punkt)
  return Number(n).toLocaleString('fr-FR', { minimumFractionDigits: dec, maximumFractionDigits: dec, useGrouping: Math.abs(Number(n)) >= 10000 });
}
/**
 * Lückentext: Lücken stehen im Text in eckigen Klammern („Die [Photosynthese] findet …“). Höchstens GAP_MAX Lücken,
 * jedes Wort nur einmal – doppelte oder überzählige Klammern bleiben normaler Text (wie gapParse in server.js).
 */
const GAP_MAX = 4;
/** Anweisung, wenn der Lückentext keinen eigenen Titel hat */
const GAP_TITLE = 'Complétez les trous.';
const defaultTitle = (q) => ({ gap: GAP_TITLE, match: 'Qu’est-ce qui va ensemble ?', group: 'Triez les cartes.' })[q.type] || '';
/** Zuordnen: höchstens so viele Paare; Gruppieren: höchstens so viele Gruppen (Karten wie Antworten: 8) */
const PAIR_MAX = 6, BASKET_MAX = 4;
/** gemischte Reihenfolge, fest je Frage und nie die gespeicherte (wie matchOrder in server.js) */
function mixOrder(id, n) {
  let x = 7;
  for (const c of String(id)) x = (x * 31 + c.charCodeAt(0)) >>> 0;
  const order = Array.from({ length: n }, (_, i) => i);
  for (let i = n - 1; i > 0; i--) { x = (Math.imul(x, 1103515245) + 12345) >>> 0; const j = (x >>> 8) % (i + 1); [order[i], order[j]] = [order[j], order[i]]; }
  if (n > 1 && order.every((o, i) => o === i)) order.push(order.shift());
  return order;
}
const matchOrder = (q) => mixOrder(q.id, q.pairs.length);
/** Ranking mit Punkten: Optionen in der richtigen Reihenfolge (ohne correct die gespeicherte) */
const rankRight = (q) => (Array.isArray(q.correct) && q.correct.length === q.options.length && new Set(q.correct).size === q.options.length ? q.correct : q.options.map((_, i) => i));
/** Übliche Antwortzeit in s (Vorgabe im Editor und für Importe): Grundzeit + Zeit je Karte, Lücke bzw. Antwort */
function fairSec(q) {
  const n = (q.options || []).length, len = String(q.text || '').length;
  const s = q.type === 'match' ? 20 + 8 * n : q.type === 'group' ? 20 + 6 * n : q.type === 'gap' ? 20 + 8 * gapParse(q.text).words.length + len / 20
    : q.type === 'ranking' ? 20 + 6 * n : q.type === 'quiz' && q.multi ? 20 + 4 * n : q.type === 'estimate' ? 30 : 20;
  return [20, 30, 45, 60, 90].find((x) => s <= x) || 120;
}
/** 3D: so lange ist eine Frage mit Zeitlimit mindestens offen – umsehen, Schilder lesen, je Karte hin- und herlaufen.
 *  Reine Laufzeit mit perfekter Steuerung (test/world-parts-browser.js): 8 Karten gruppieren 26 s, 6 Paare 19 s → gut das Vierfache */
function worldMinSec(q) {
  const n = (q.options || []).length, len = String(q.text || '').length;
  const s = q.type === 'match' ? 20 + 12 * n : q.type === 'group' ? 20 + 11 * n : q.type === 'gap' ? 25 + 12 * (q.words || gapParse(q.text).words).length + len / 20
    : q.type === 'ranking' ? 25 + 8 * n : q.type === 'quiz' && q.multi ? 25 + 7 * n : 0;
  return Math.max(45, Math.ceil(s / 5) * 5);
}
function gapParse(text) {
  const t = String(text == null ? '' : text);
  const segs = [''], words = [], extra = [];
  const re = /\[([^[\]\n]{1,80})\]/g;
  let last = 0, m;
  while ((m = re.exec(t))) {
    segs[segs.length - 1] += t.slice(last, m.index);
    last = re.lastIndex;
    const w = m[1].replace(/\s+/g, ' ').trim().slice(0, 40);
    if (w && words.length < GAP_MAX && !words.some((x) => x.toLowerCase() === w.toLowerCase())) { words.push(w); segs.push(''); } else { segs[segs.length - 1] += m[1]; if (w) extra.push(w); }
  }
  segs[segs.length - 1] += t.slice(last);
  return { segs, words, extra };
}
/** Wörter gemischt, fest je Frage (wie gapBank in server.js) – nie in der Reihenfolge der Lösung */
function gapBank(q) {
  const { words } = gapParse(q.text);
  let x = 0;
  for (const c of String(q.id)) x = (x * 31 + c.charCodeAt(0)) >>> 0;
  const order = words.map((_, i) => i);
  for (let i = order.length - 1; i > 0; i--) { x = (Math.imul(x, 1103515245) + 12345) >>> 0; const j = x % (i + 1); [order[i], order[j]] = [order[j], order[i]]; }
  if (order.length > 1 && order.every((o, i) => o === i)) order.push(order.shift());
  return order.map((i) => words[i]);
}
/** Frage, wie die Handys sie sehen: ohne Lösung (Lückentext: Textstücke + gemischte Wörter, Karten und Ranking gemischt) */
function publicTask(q) {
  if (q && q.type === 'match') { const { pairs, ...rest } = q; return { ...rest, cards: matchOrder(q).map((i) => pairs[i]) }; }
  if (q && (q.type === 'group' || (q.type === 'ranking' && isScored(q)))) {
    const order = mixOrder(q.id, q.options.length);
    return { ...q, options: order.map((i) => q.options[i]), ...(q.optionImages ? { optionImages: order.map((i) => q.optionImages[i]) } : {}) };
  }
  if (!q || q.type !== 'gap') return q;
  const { text, ...rest } = q;
  return { ...rest, segs: gapParse(text).segs, words: gapBank(q) };
}
const TYPE_INFO = {
  choice: { label: 'Choix multiple', icon: 'choice', desc: 'Voter' },
  quiz: { label: 'Choix multiple · Quiz', icon: 'trophy', desc: 'Avec points' },
  wordcloud: { label: 'Nuage de mots', icon: 'cloud', desc: 'Recueillir des termes' },
  open: { label: 'Question ouverte', icon: 'edit', desc: 'Réponses libres' },
  scale: { label: 'Échelle', icon: 'scale', desc: 'Noter de 1 à 10' },
  ranking: { label: 'Classement', icon: 'ranking', desc: 'Trier' },
  estimate: { label: 'Estimation', icon: 'target', desc: 'Estimer un nombre, points selon la proximité' },
  gap: { label: 'Texte à trous', icon: 'gap', desc: 'Glisser les mots dans les trous' },
  match: { label: 'Associer', icon: 'match', desc: 'Trouver les paires' },
  group: { label: 'Regrouper', icon: 'baskets', desc: 'Trier les cartes en groupes' },
  content: { label: 'Diapositive', icon: 'slide', desc: 'Texte, image, formules' },
  video: { label: 'Quiz vidéo', icon: 'film', desc: 'Vidéo avec arrêts' },
};
/**
 * Fragetypen, wie Lehrkräfte sie sehen. „Quiz“ ist kein eigener Typ, sondern ein Schalter (mit Punkten):
 * Multiple Choice und Wahr/Falsch werden dabei intern zu type 'quiz' (mit correct), Schätzfragen behalten ihren Typ.
 */
const KINDS = {
  choice: { label: 'Choix multiple', icon: 'choice', desc: 'Une ou plusieurs réponses' },
  truefalse: { label: 'Vrai / Faux', icon: 'check', desc: 'C’est juste ?' },
  wordcloud: TYPE_INFO.wordcloud,
  open: TYPE_INFO.open,
  scale: TYPE_INFO.scale,
  ranking: TYPE_INFO.ranking,
  estimate: { label: 'Estimation', icon: 'target', desc: 'Estimer un nombre' },
  gap: TYPE_INFO.gap,
  match: TYPE_INFO.match,
  group: TYPE_INFO.group,
  content: TYPE_INFO.content,
  video: TYPE_INFO.video,
};
/** 3D-Abenteuer: höchstens so viele Antwort-Tore je Raum – eine der 8 Wände ist der Eingang, eine trägt die Frage,
 * mit Bild noch eine das Bild (wie maxGates in public/world/room.js und worldRoom in server.js) */
const w3MaxGates = (q) => (q && q.image ? 5 : 6);
/** Quiz/Umfrage mit mehr Antworten, als im 3D-Raum Tore frei sind (erscheint dort als Karte statt als Raum) */
const w3TooMany = (q) => !!q && !q.during && (q.type === 'quiz' || q.type === 'choice') && Array.isArray(q.options) && q.options.length > w3MaxGates(q);
/** Diese Typen lassen sich als Quiz spielen (Schalter im Editor) */
const QUIZ_KINDS = new Set(['choice', 'truefalse', 'estimate', 'ranking']);
/** Kennzeichen einer Antwort: A, B, C … – bei Wahr/Falsch ✓ und ✗ */
/** Farbe einer Antwort: bei Wahr/Falsch immer Grün und Rot (--tf-yes/--tf-no, im Ton des Designs), sonst der Reihe nach */
const optColor = (q, i) => (q && q.tf ? `var(--tf-${tfNo(q, i) ? 'no' : 'yes'})` : OPTION_COLORS[i]);
/** „Falsch“? Ältere Sitzungen haben auch Wahr/Falsch gemischt, darum zählt der Text und nicht der Platz */
const tfNo = (q, i) => (isTfNo(q.options?.[0]) ? !i : !!i);
const optMark = (q, i) => (q && q.tf ? (tfNo(q, i) ? '✗' : '✓') : LETTERS[i]);
const qKind = (q) => (!q ? 'choice' : q.tf && (q.type === 'choice' || q.type === 'quiz') ? 'truefalse' : q.type === 'quiz' ? 'choice' : q.type);
/** Anzeige einer Frage: Symbol und Name inkl. Quiz-Kennzeichen */
function qInfo(q) {
  if (q?.mini) return { kind: 'choice', quiz: true, icon: MiniDemo.info(q.mini).icon, label: MiniDemo.info(q.mini).name };
  const k = qKind(q), base = KINDS[k] || TYPE_INFO[q && q.type] || { label: '', icon: '' };
  const quiz = QUIZ_KINDS.has(k) && isScored(q);
  return { kind: k, quiz, icon: quiz ? 'trophy' : base.icon, label: base.label + (quiz ? ' · Quiz' : '') };
}

// ---- Video-Quiz
/** Sekunden → "1:23" bzw. "1:02:03" */
function fmtTime(sec) {
  const s = Math.max(0, Math.floor(Number(sec) || 0));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), r = String(s % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${r}` : `${m}:${r}`;
}
/** "1:23", "83", "1m23s" → Sekunden (oder null) */
function parseTimeStr(v) {
  const s = String(v == null ? '' : v).trim().replace(',', '.');
  if (!s) return null;
  if (/^\d+(\.\d+)?$/.test(s)) return parseFloat(s);
  if (/^\d+(:\d{1,2}){1,2}(\.\d+)?$/.test(s)) return s.split(':').reduce((a, p) => a * 60 + parseFloat(p), 0);
  const m = s.match(/^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?$/i);
  return m && (m[1] || m[2] || m[3]) ? (+m[1] || 0) * 3600 + (+m[2] || 0) * 60 + (+m[3] || 0) : null;
}
function youTubeId(v) {
  const s = String(v == null ? '' : v).trim();
  if (/^[A-Za-z0-9_-]{11}$/.test(s)) return s;
  const m = s.match(/(?:youtu\.be\/|[?&]v=|\/embed\/|\/shorts\/|\/live\/|\/v\/)([A-Za-z0-9_-]{11})/);
  return m ? m[1] : '';
}
/** Quelle eines Video-Quiz in einheitlicher Form (wie in server.js): YouTube-ID, https://vimeo.com/ID[/Schlüssel] oder die https-Adresse
 *  einer Videodatei. Nextcloud-Freigaben werden zum direkten Abruf (/s/…/download). '' = nicht brauchbar, auch Moodle-Adressen mit
 *  persönlichem Schlüssel: Den bekämen sonst alle Geräte. */
function videoSource(v) {
  if (/^quize:unter-null:(neutral|tafel|kontrast)$/.test(String(v).trim())) return String(v).trim();
  let s = String(v == null ? '' : v).trim();
  if (/^[A-Za-z0-9_-]{11}$/.test(s)) return s;
  s = ((s.match(/https?:\/\/[^\s"'<>]+/i) || [])[0] || (/^[\w-]+(\.[\w-]+)+\//.test(s) ? 'https://' + s : '')).replace(/&amp;/g, '&');
  let u;
  try { u = new URL(s); } catch { return ''; }
  const host = u.hostname.replace(/^(www|m|music)\./, '');
  if (/^(youtu\.be|youtube\.com|youtube-nocookie\.com)$/.test(host)) return youTubeId(s);
  if (s.length > 1500 || u.protocol !== 'https:' || u.username || u.password || u.pathname === '/') return '';
  if (/^(player\.)?vimeo\.com$/.test(host)) {
    const m = u.pathname.match(/\/(\d+)(?:\/([0-9a-z]+))?\/?$/i), key = m && (m[2] || u.searchParams.get('h'));
    return m ? `https://vimeo.com/${m[1]}${/^[0-9a-z]+$/i.test(key || '') ? '/' + key : ''}` : '';
  }
  if (/\/tokenpluginfile\.php|\/webservice\/pluginfile\.php/.test(u.pathname)) return '';
  if (/\/s\/[A-Za-z0-9_-]{6,}\/?$/.test(u.pathname)) u.pathname = u.pathname.replace(/\/$/, '') + '/download';
  u.hash = '';
  return u.href;
}
const videoKind = (v) => (/^quize:unter-null:(neutral|tafel|kontrast)$/.test(v) ? 'style' : /^[A-Za-z0-9_-]{11}$/.test(v || '') ? 'youtube' : /^https:\/\/vimeo\.com\//.test(v || '') ? 'vimeo' : 'file');
/** Anbieter zum Anzeigen: YouTube, Vimeo oder der Server der Videodatei */
const videoName = (v) => ({ style: 'StyledVideo · Unter null', youtube: 'YouTube', vimeo: 'Vimeo' }[videoKind(v)] || (() => { try { return new URL(v).hostname; } catch { return ''; } })());
const videoLink = (v) => (v && videoKind(v) === 'youtube' ? 'https://youtu.be/' + v : v || '');
/** So viele Sekunden setzt das Video nach einem Stopp früher wieder ein (im Editor einstellbar, fehlt = 2) */
const rewindOf = (v) => v.rewind ?? 2;
/** Eigenes Tempo (wie in server.js): Stück des Videos nach dem Stopp i (Frage oder Folie), bis zur nächsten Frage oder zum Ende (to 0 = bis Schluss) */
function videoTail(qs, i) {
  if (!qs[i] || qs[i].at == null) return null;
  let j = i;
  while (j >= 0 && qs[j].at != null) j--;
  const v = qs[j], n = qs[i + 1];
  if (!v || v.type !== 'video' || !v.video) return null;
  const to = n && n.at != null ? n.at : v.end || 0;
  return to && to - qs[i].at < 0.5 ? null : { v, from: Math.max(v.start || 0, qs[i].at - rewindOf(v)), to, n };
}
/** Video als Schritt im eigenen Tempo: ganzes Stück bis zur ersten Frage */
const videoHead = (qs, i) => ({ v: qs[i], from: qs[i].start || 0, to: qs[i + 1] && qs[i + 1].at != null ? qs[i + 1].at : qs[i].end || 0, n: qs[i + 1] });
/** next = was am Ende des Stücks kommt: 'question', 'slide' oder '' (Video zu Ende) */
const videoPart = (id, { v, from, to, n }) => ({ id, type: 'video', title: v.title, video: v.video, ...(v.aiGenerated === true ? { aiGenerated: true } : {}), start: v.start || 0, from, to, next: !n || n.at == null ? '' : n.type === 'content' ? 'slide' : 'question' });

function quizMaterialVideo(source) {
  try {
    const url = new URL(source);
    return url.origin === QZ.origin && !url.username && !url.password &&
      /^\/api\/material\/[a-f0-9]{24}\.mp4$/.test(url.pathname);
  } catch { return false; }
}
// Der erste ausgelieferte Hafenfilm enthielt noch keine KI-Kennung.
function knownAiVideo(source) {
  return videoKind(source) === 'style' || (quizMaterialVideo(source) &&
    new URL(source).pathname === '/api/material/a0157744720b4231049aa939.mp4');
}
/**
 * Player für das Video-Quiz: YouTube und Vimeo über die postMessage-Schnittstelle ihrer Einbettung (kein externes Skript nötig), sonst
 * eine Videodatei im <video>. Externe Quellen laden erst nach Zustimmung.
 * Werbung: now() ist immer die Zeit im Video selbst. YouTube nennt dessen Länge schon vor dem Start; meldet der Player danach eine andere
 * Länge oder ein anderes Video, läuft Werbung (ad) und seine Zeiten zählen nicht. Ohne neue Zeitangabe steht die Uhr nach 0,6 s still.
 */
function videoPlayer(source, { start = 0, aiGenerated = false, autoplay = false, fadeIn = 0, allowed = new Set(), skip, skipLabel = 'Passer la vidéo' } = {}) {
  const kind = videoKind(source), name = videoName(source);
  const styled = kind === 'style', nativeMedia = styled || kind === 'file';
  let disposeStyle;
  const localVideo = styled || quizMaterialVideo(source);
  const el = h('div.yt-host');
  let showLabel = aiGenerated || knownAiVideo(source);
  let clearLabel;
  function labelFirstPlayback() {
    if (!showLabel || state !== 1 || ad || !media) return;
    showLabel = false;
    const label = h('div.video-ai', { role: 'status' }, icon('sparkle'), 'Généré par IA');
    el.append(label);
    const film = el.querySelector('.yt');
    const place = () => {
      const w = film.clientWidth, h = film.clientHeight;
      const ratio = media.videoWidth ? media.videoWidth / media.videoHeight : 16 / 9;
      const pictureHeight = h - (styled ? media.offsetHeight : 0);
      const width = Math.min(w, pictureHeight * ratio);
      const height = width / ratio;
      label.style.right = ((el.clientWidth - width) / 2 + width * .02) + 'px';
      label.style.bottom = ((el.clientHeight - height + h - pictureHeight) / 2 +
        Math.min(height * .24, styled ? 14 : 60)) + 'px';
    };
    const observer = new ResizeObserver(place);
    observer.observe(el);
    observer.observe(film);
    place();
    clearLabel = () => { observer.disconnect(); label.remove(); clearLabel = null; };
    timers.push(setTimeout(clearLabel, 3000));
  }
  const subs = new Set();
  let media = null, time = start, stamp = performance.now(), state = -1, duration = 0, real = 0, sure = false, ad = false, ready = false;
  let vol = 100, fadeTimer = 0, faded = !fadeIn, sought = null, timers = [];
  const tell = () => { labelFirstPlayback(); subs.forEach((fn) => fn(api)); };
  const button = (text, onclick) => h('button.btn', { type: 'button', onclick }, text);
  const revoke = button('Déconnecter la vidéo', () => { allowed.delete(source); unload(); promptVideo(); });
  revoke.classList.add('yt-revoke');
  revoke.hidden = true;
  const without = () => (skip ? button(skipLabel, () => skip()) : button('Modifier sans vidéo', () => el.replaceChildren(button('Options vidéo', promptVideo))));
  function unload() {
    clearInterval(fadeTimer); timers.forEach(clearTimeout); timers = [];
    revoke.hidden = true;
    clearLabel?.();
    disposeStyle?.(); disposeStyle = null;
    if (media) { if (nativeMedia) { media.pause(); media.removeAttribute('src'); media.load(); } media.remove(); }
    media = null; ready = false; state = -1; real = 0; sure = false; ad = false;
  }
  function promptVideo() {
    el.replaceChildren(h('div.yt-consent', { role: 'group', 'aria-label': 'Vidéo externe' },
      h('b', `Vidéo externe de ${name}`),
      h('p', kind === 'youtube' ? 'Si vous acceptez, Google reçoit votre adresse IP et des données de navigateur et peut enregistrer ou lire des données sur votre appareil. Un transfert vers les États-Unis est possible.'
        : kind === 'vimeo' ? 'Si vous acceptez, Vimeo reçoit votre adresse IP et les données de votre navigateur et peut enregistrer ou lire des données sur votre appareil. Un transfert vers les États-Unis est possible.'
          : 'Si vous acceptez, la vidéo est chargée directement depuis ce serveur. Il reçoit votre adresse IP et les données de votre navigateur.'),
      h('p', 'L’autorisation vaut pour cette vidéo dans cette vue. Vous pouvez la retirer avec “Déconnecter la vidéo”.'),
      h('div.yt-actions', h('button.btn.primary', { type: 'button', onclick: () => { allowed.add(source); load(); } }, 'Accepter et charger la vidéo'), without())));
  }
  function fail() {
    if (!media) return;
    unload();
    el.replaceChildren(h('div.yt-consent', { role: 'alert' }, h('b', 'Impossible de lire la vidéo'),
      h('p', styled ? 'Cette version de QuizE ne contient pas cette StyledVideo.' : kind === 'file' ? 'Le lien doit mener directement à un fichier vidéo, sans connexion (de préférence MP4). Nextcloud : partagez le fichier seul, sans mot de passe. Moodle : le fichier doit être accessible sans connexion.'
        : 'Elle est peut-être privée, supprimée ou interdite de lecture sur d’autres sites.'),
      h('div.yt-actions', button('Réessayer', load), without())));
    tell();
  }
  /** Zeit im Video. Direkt nach einem Sprung kommen noch alte Zeiten an, sie zählen nicht. */
  function report(t) {
    if (typeof t !== 'number' || !Number.isFinite(t)) return;
    if (sought && performance.now() < sought.until && Math.abs(t - sought.to) > 1.5) return;
    if (t !== time) { time = t; stamp = performance.now(); }
  }
  function setState(s) {
    if (s === state) return;
    state = s; stamp = performance.now();
    // sanfter Start: erst stumm, sobald es läuft in fadeIn ms auf volle Lautstärke
    if (!faded && s === 1) { faded = true; api.fade(100, fadeIn); }
  }
  // ---- YouTube
  const post = (m) => { try { media.contentWindow.postMessage(JSON.stringify(m), kind === 'vimeo' ? 'https://player.vimeo.com' : '*'); } catch { /* noch nicht geladen */ } };
  const yt = (func, args = []) => post({ event: 'command', func, args, id: 1, channel: 'widget' });
  function fromYouTube(d) {
    if (d.event === 'onReady') { ready = true; if (!faded) { vol = 0; yt('setVolume', [0]); } }
    if (d.event === 'onError') return fail();
    const info = d.info && typeof d.info === 'object' ? d.info : null;
    if (info) {
      const len = info.duration > 0 ? info.duration : info.progressState && info.progressState.duration > 0 ? info.progressState.duration : 0;
      const vid = info.videoData && info.videoData.video_id;
      if (len) {
        if (d.event === 'initialDelivery') { real = len; sure = true; } else if (!real || (!sure && len > real + 2)) real = len; // Werbung ist fast immer kürzer
        ad = !(info.videoData && info.videoData.isLive) && Math.abs(len - real) > 2;
        if (!ad) duration = len;
      }
      if (vid) ad = vid !== source || (ad && len > 0);
      // Beim Laden meldet YouTube kurz 0:00, bevor zur Startstelle gesprungen wird – ignorieren
      if (!ad && !(start > 1 && state !== 1 && info.currentTime < 0.5)) report(info.currentTime);
      if (typeof info.playerState === 'number') setState(info.playerState);
    }
    if (d.event === 'onStateChange' && typeof d.info === 'number') setState(d.info);
  }
  // ---- Vimeo
  const vimeo = (method, value) => post(value === undefined ? { method } : { method, value });
  function fromVimeo(d) {
    const x = d.data || {};
    if (d.event === 'ready' && !ready) {
      ready = true;
      for (const e of ['timeupdate', 'play', 'playing', 'pause', 'ended', 'bufferstart', 'bufferend', 'error']) vimeo('addEventListener', e);
      if (!faded) { vol = 0; vimeo('setVolume', 0); }
      if (time) api.seek(time);
      if (autoplay) api.play();
    }
    if (d.event === 'error' && /^(NotFound|Privacy|Password)Error$/.test(x.name || '')) return fail();
    if (x.duration > 0) duration = x.duration;
    if (d.event === 'timeupdate' || d.event === 'playProgress') { // Vimeo nennt timeupdate selbst playProgress, ended auch finish
      report(x.seconds); if (state !== 2 && state !== 0) setState(1); }
    if (d.event === 'play' || d.event === 'playing' || d.event === 'bufferend') setState(1);
    if (d.event === 'bufferstart') setState(3);
    if (d.event === 'pause') setState(2);
    if (d.event === 'ended' || d.event === 'finish') { report(x.seconds); setState(0); }
  }
  const onMsg = (e) => {
    if (!media || nativeMedia || !media.contentWindow || e.source !== media.contentWindow) return;
    let d;
    try { d = typeof e.data === 'string' ? JSON.parse(e.data) : e.data; } catch { return; }
    if (!d || typeof d !== 'object') return;
    if (kind === 'vimeo') fromVimeo(d); else fromYouTube(d);
    tell();
  };
  window.addEventListener('message', onMsg);
  // ---- Videodatei
  /** Kann der Server zu Stellen springen (Teilabrufe)? Sonst setzt der Browser das Video beim Sprung auf 0:00 zurück – dann läuft es einfach weiter, wo es steht */
  const canSeek = () => { const r = media.seekable; return r.length > 0 && r.end(r.length - 1) > 0.5; };
  function loadFile() {
    const on = (names, fn) => names.split(' ').forEach((n) => media.addEventListener(n, () => { if (!media) return; fn(); tell(); }));
    const v = media = h(styled ? 'audio' : 'video.yt', { controls: true, playsinline: true, preload: 'auto', src: styled ? '/styledvideos/unter-null.mp3' : source });
    on('loadedmetadata', () => { ready = true; duration = Number.isFinite(v.duration) ? v.duration : 0; if (time && canSeek()) v.currentTime = time; if (autoplay) api.play(); });
    on('timeupdate seeked', () => { sought = null; report(v.currentTime); });
    on('playing', () => { time = v.currentTime; setState(1); });
    on('waiting', () => setState(3));
    on('pause', () => { if (!v.ended) setState(2); });
    on('ended', () => { time = v.currentTime; setState(0); });
    on('error', fail);
    if (!faded) vol = v.volume = 0;
  }
  function load() {
    unload();
    if (nativeMedia) loadFile();
    else {
      // origin = Herkunft dieser Seite (für postMessage), nicht QZ.origin – in der App sind beide verschieden
      const [, id, key] = kind === 'vimeo' ? source.match(/com\/(\d+)(?:\/(\w+))?/) : ['', source];
      const src = kind === 'vimeo' ? `https://player.vimeo.com/video/${id}?dnt=1&playsinline=1${key ? '&h=' + key : ''}${autoplay ? '&autoplay=1' : ''}`
        : `https://www.youtube-nocookie.com/embed/${id}?enablejsapi=1&rel=0&modestbranding=1&playsinline=1&iv_load_policy=3`
          + `&origin=${encodeURIComponent(location.origin)}${autoplay ? '&autoplay=1' : ''}&start=${Math.floor(time)}`;
      media = h('iframe.yt', { title: `Vidéo de ${name}`, src, allow: 'autoplay; encrypted-media; picture-in-picture; fullscreen', allowfullscreen: true,
        referrerpolicy: 'strict-origin-when-cross-origin' }); // YouTube verlangt einen Referrer, sonst Fehler 153
      if (kind === 'youtube') media.addEventListener('load', () => {
        const listen = () => { if (media && !ready) post({ event: 'listening', id: 1, channel: 'widget' }); };
        listen(); timers.push(...[300, 1000, 2500].map((t) => setTimeout(listen, t)));
      });
    }
    if (styled) {
      const audio = media;
      el.replaceChildren(h('div.yt.style-film', audio));
      import('./styledvideos/unter-null.mjs').then(({ mount }) => {
        if (audio === media) disposeStyle = mount(audio, source.split(':')[2]);
      }).catch(() => { if (audio === media) fail(); });
    } else el.replaceChildren(media);
    revoke.hidden = localVideo;
  }
  const api = {
    el, source, revoke,
    /** Zeit im Video, zwischen den Meldungen des Players kurz hochgerechnet */
    now: () => (state === 1 && !ad ? time + Math.min(0.6, (performance.now() - stamp) / 1000) : time),
    get state() { return ad ? 3 : state; }, // 1 läuft, 2 pausiert, 0 zu Ende, 3 lädt oder Werbung
    get duration() { return duration; },
    get ad() { return ad; },
    /** Soll laufen, das Video selbst kommt aber nicht voran: Werbung oder Laden */
    get waiting() { return !!media && (ad || state === 3 || (state === -1 && autoplay) || (state === 1 && performance.now() - stamp > 1500)); },
    /** Zu Ende: das Video selbst, nicht eine Werbung davor */
    get ended() { return state === 0 && !ad && (!duration || time > duration - 3); },
    play: () => { if (!media) return; if (nativeMedia) media.play().catch(() => {}); else if (kind === 'vimeo') vimeo('play'); else yt('playVideo'); },
    pause: () => {
      time = api.now();
      if (!media) return;
      if (nativeMedia) media.pause(); else if (kind === 'vimeo') vimeo('pause'); else yt('pauseVideo');
      state = 2;
    },
    toggle: () => (state === 1 ? api.pause() : api.play()),
    seek: (s) => {
      if (nativeMedia && ready && media && !canSeek()) { time = media.currentTime; return; }
      time = s; stamp = performance.now(); sought = { to: s, until: stamp + 1500 };
      if (state === 0) state = 2;
      if (!media) return;
      if (nativeMedia) { if (ready) media.currentTime = s; } else if (kind === 'vimeo') vimeo('setCurrentTime', s); else yt('seekTo', [s, true]);
    },
    /** Lautstärke weich ändern (die Player kennen nur feste Werte → in kleinen Schritten) */
    fade: (to, ms, done) => {
      clearInterval(fadeTimer);
      const from = vol, t0 = performance.now();
      const set = (v) => { vol = v; if (!media) return; if (nativeMedia) media.volume = v / 100; else if (kind === 'vimeo') vimeo('setVolume', v / 100); else yt('setVolume', [v]); };
      if (ms <= 0) { set(to); if (done) done(); return; }
      fadeTimer = setInterval(() => {
        const k = Math.min(1, (performance.now() - t0) / ms);
        set(Math.round(from + (to - from) * k));
        if (k >= 1) { clearInterval(fadeTimer); if (done) done(); }
      }, 40);
    },
    on: (fn) => { subs.add(fn); return () => subs.delete(fn); },
    destroy: () => { unload(); window.removeEventListener('message', onMsg); subs.clear(); el.remove(); },
  };
  if (localVideo || allowed.has(source)) load(); else promptVideo();
  return api;
}
/** Haltepunkte eines Videos: die direkt folgenden Fragen und Folien mit "at", nach Zeit sortiert */
function videoStops(questions, vIdx) {
  const out = [];
  for (let i = vIdx + 1; i < questions.length && questions[i].type !== 'video' && questions[i].at != null; i++) out.push({ index: i, at: questions[i].at, q: questions[i] });
  return out.sort((a, b) => a.at - b.at);
}


/** Einfacher Live-Stream mit automatischem Wiederverbinden und Status-Callback */
/**
 * Positionen der Figuren (3D) zusammenführen: { w } = ganze Liste (ältere Server), { w2: { f, u, m, g } } = nur Änderungen.
 * Liefert immer die ganze Liste; Zeilen wie in pushWorld (server.js).
 */
function worldMerge(list, msg) {
  const d = msg.w2;
  if (!d) return msg.w;
  const map = new Map(d.f ? [] : (list || []).map((r) => [r[0], r]));
  for (const r of d.u || []) map.set(r[0], r);
  for (const [pid, x, z, r, m, dt, vx, vz, w, tx, tz] of d.m || []) {
    const o = map.get(pid);
    if (o) map.set(pid, [...o.slice(0, 5), x, z, r, m, ...o.slice(9, 13), msg.now + dt, tx ?? null, tz ?? null, vx, vz, w]);
  }
  for (const pid of d.g || []) map.delete(pid);
  return [...map.values()];
}
/**
 * Ladebild der 3D-Welt (Handy und Beamer). Der Balken folgt den wirklich geladenen Dateien und den Bauschritten; dazwischen
 * kriecht er langsam weiter. Alles bewegt sich nur über transform/opacity: das läuft auch weiter, während das Gerät rechnet.
 *   step('build') = Welt entsteht · step('room') = erster Raum · done() = fertig · remove() = sofort weg · painted() = sichtbar?
 */
function worldLoader(mount) {
  const FILES = 26, BYTES = 1.27e6; // public/world + three.js, ungefähr (nur für den Balken)
  const text = h('span.wl-text', 'Chargement du monde …'), fill = h('div.wl-fill', h('i.wl-shine'), h('i.wl-spark'));
  const bar = h('div.wl-bar', { role: 'progressbar', 'aria-label': 'Chargement du monde …', 'aria-valuemin': '0', 'aria-valuemax': '100' }, h('div.wl-track', fill));
  const art = h('div.wl-art', { 'aria-hidden': 'true' });
  const ticks = Array.from({ length: 24 }, (_, i) => `<path d="M100 ${i % 3 ? 12 : 9}V${i % 3 ? 19 : 25}" transform="rotate(${i * 15} 100 100)"/>`).join('');
  const runes = ['M-5 7V-7L5 0', 'M-5 7V-7M-5-3L5 7M5-7V7', 'M0-8L6 0L0 8L-6 0Z', 'M-5-7L5 7M5-7L-5 7', 'M0 8V-8L6-2M0-1L6 5', 'M-6 7V-4L0-8L6-4V7'].map((d, i) => `<path d="${d}" transform="rotate(${i * 60} 100 100) translate(100 45)"/>`).join('');
  art.innerHTML = `<svg class="wl-hills far" viewBox="0 0 800 200" preserveAspectRatio="none"><path d="M0 200V120L70 70L120 105L210 30L290 110L360 75L440 125L530 45L610 115L690 65L800 130V200Z"/></svg>`
    + `<svg class="wl-hills" viewBox="0 0 800 200" preserveAspectRatio="none"><path d="M0 200V150L60 120L130 155L200 100L300 160L380 125L470 165L560 105L650 155L730 120L800 150V200Z"/></svg>`
    + `<div class="wl-portal"><i class="wl-glow"></i><svg class="wl-ring" viewBox="0 0 200 200"><circle cx="100" cy="100" r="94"/><circle cx="100" cy="100" r="78"/>${ticks}</svg>`
    + `<svg class="wl-ring in" viewBox="0 0 200 200"><circle cx="100" cy="100" r="66"/>${runes}</svg>`
    + '<svg class="wl-gem" viewBox="0 0 60 90"><path d="M30 2L56 34L30 88L4 34Z" fill="#39b7f0"/><path d="M30 2L56 34H30Z" fill="#9be8ff"/><path d="M30 2L4 34H30Z" fill="#d8f8ff"/><path d="M30 34H56L30 88Z" fill="#1b7fc4"/></svg></div>'
    + Array.from({ length: 12 }, (_, i) => `<i class="wl-ember" style="--x:${(i * 37 + 9) % 100}%;--d:${(i * 0.73) % 5}s;--t:${4 + (i % 4)}s;--s:${3 + (i % 3) * 2}px"></i>`).join('');
  const el = h('div.w-load', { role: 'status' }, art, h('div.wl-box', bar, text));
  mount.append(el);
  let gone = false, target = 0, creepT = 0, bytes = 0, files = 0, paint = null;
  // Feste Startzeiten statt CSS-Übergängen: Rechnet das Gerät länger, läuft der Balken auf dem Bildschirm weiter. Ein neuer
  // Übergang begänne beim älteren Stand und der Balken spränge zurück. Deshalb vor dem Ablesen auf die echte Zeit stellen.
  let anim = null, started = 0, last = 0;
  const now = () => {
    if (anim) anim.currentTime = Math.max(0, performance.now() - started);
    const m = new DOMMatrix(getComputedStyle(fill).transform), w = fill.offsetWidth;
    return last = Math.max(last, w ? 1 + m.m41 / w : target);
  };
  const run = (v, ms, ease) => {
    const at = (x) => ({ transform: `translateX(${(x - 1) * 100}%)` }), from = Math.min(now(), v), old = anim;
    started = performance.now();
    anim = fill.animate([at(from), at(v)], { duration: ms, easing: ease, fill: 'both' });
    anim.startTime = started;
    if (old) old.cancel();
  };
  /** Balken bis v füllen, danach langsam Richtung `limit` weiterkriechen */
  const to = (v, limit, ms = 450) => {
    if (gone) return;
    target = Math.max(target, v);
    bar.setAttribute('aria-valuenow', String(Math.round(target * 100)));
    clearTimeout(creepT);
    if (target > now()) run(target, ms, 'ease-out'); else ms = 0;
    creepT = setTimeout(() => run(Math.max(limit, target), 14000, 'cubic-bezier(.12,.6,.3,1)'), ms);
  };
  let watch = null;
  const seen = (list) => {
    for (const e of list) if (/\/(world|vendor\/three)\/[\w.-]+\.js/.test(e.name)) { files++; bytes += e.decodedBodySize || 0; }
    to(0.04 + 0.56 * Math.min(1, Math.max(bytes / BYTES, files / FILES)), 0.6);
  };
  try { watch = new PerformanceObserver((l) => seen(l.getEntries())); watch.observe({ type: 'resource', buffered: true }); } catch { /* dann kriecht er nur */ }
  requestAnimationFrame(() => { if (!target) to(0.04, 0.6); });
  const slow = setTimeout(() => { if (!gone) text.textContent = 'Votre appareil travaille encore – un instant …'; }, 9000);
  const stop = () => { gone = true; clearTimeout(creepT); clearTimeout(slow); watch?.disconnect(); };
  return {
    el,
    get gone() { return gone; },
    /** erst weiterrechnen, wenn das Ladebild wirklich zu sehen ist (im Hintergrund-Tab gibt es keine Bilder → Zeitgrenze) */
    painted: () => paint ||= new Promise((ok) => { setTimeout(ok, 150); requestAnimationFrame(() => requestAnimationFrame(ok)); }),
    step(name) {
      if (gone) return;
      text.textContent = name === 'build' ? 'Création du paysage et des portes …' : 'Ça commence bientôt …';
      if (name === 'build') to(0.68, 0.8); else to(0.84, 0.97, 900);
    },
    done() {
      if (gone) return;
      stop();
      run(1, 220, 'ease-out');
      bar.setAttribute('aria-valuenow', '100');
      setTimeout(() => el.classList.add('out'), 240);
      setTimeout(() => el.remove(), 900);
    },
    remove() { if (!gone) stop(); el.remove(); },
  };
}
/** figures: was dieses Gerät an Figurenpositionen haben will (2 = Änderungen, 0 = keine; siehe worldVersion in server.js) */
function liveStream(url, onData, onStatus, figures = null) {
  let es, closed = false, retry = 1000, timer, seen = 0, pings = false;
  function open() {
    if (closed) return;
    if (es) es.close();
    const src = window.LocalWork?.streamUrl(url) || url;
    es = new EventSource(QZ.url(figures == null ? src : src + (src.includes('?') ? '&' : '?') + 'w=' + figures));
    seen = Date.now(); pings = false;
    es.onopen = () => { retry = 1000; seen = Date.now(); onStatus && onStatus('online'); };
    es.onmessage = (e) => { seen = Date.now(); try { const d = JSON.parse(e.data); LearnMaps.use(d); onData(e.data.includes('"tf":true') ? tfWords(d) : d); } catch (err) { console.error(err); } };
    // Lebenszeichen des Servers (alle 25 s)
    es.addEventListener('ping', () => { seen = Date.now(); pings = true; });
    // Stand der Teilnehmeransicht, kommt bei jedem Verbinden – also auch gleich nach einem Update
    es.addEventListener('front', (e) => { try { Front.latest = JSON.parse(e.data); } catch { return; } Front.changed?.(); });
    es.onerror = () => {
      onStatus && onStatus('offline');
      if (es.readyState === EventSource.CLOSED) { // z. B. 403/404 → selbst neu versuchen
        clearTimeout(timer);
        timer = setTimeout(open, retry);
        retry = Math.min(retry * 2, 10000);
      }
    };
  }
  open();
  // Stumm abgerissene Verbindung (WLAN-Wechsel, Standby, Router): der Browser meldet keinen Fehler,
  // es kommt einfach nichts mehr. Bleiben die Lebenszeichen über 70 s aus → neu verbinden (holt den aktuellen Stand).
  const stale = () => pings && Date.now() - seen > 70e3;
  const watch = setInterval(() => {
    if (closed) return clearInterval(watch);
    if (es && es.readyState !== EventSource.CLOSED && stale()) { onStatus && onStatus('offline'); clearTimeout(timer); open(); }
  }, 10e3);
  // Handy war im Standby bzw. wieder im Netz → sofort neu verbinden
  const wake = () => {
    if (closed || document.hidden || !es) return;
    if (es.readyState === EventSource.CLOSED || stale()) { clearTimeout(timer); open(); }
  };
  document.addEventListener('visibilitychange', wake);
  window.addEventListener('online', wake);
  return { close() { closed = true; clearTimeout(timer); clearInterval(watch); es && es.close(); document.removeEventListener('visibilitychange', wake); window.removeEventListener('online', wake); } };
}

// ---------------------------------------------------------------- Teams gegeneinander (Index wie auf dem Server)
/** Geteilte Inhalte (Werkzeug „Teilen“): Größe lesbar, Symbol je Art */
const fmtSize = (b) => (b >= 1048576 ? `${(b / 1048576).toFixed(b >= 10485760 ? 0 : 1).replace('.', DEC)} Mo` : `${Math.max(1, Math.round(b / 1024))} Ko`);
const handoutIcon = (x) => icon(x.kind === 'link' ? 'link' : ['png', 'jpg', 'jpeg', 'gif', 'webp'].includes(x.ext) ? 'image' : 'file');
const handoutSub = (x) => (x.kind === 'link' ? x.url.replace(/^https?:\/\/(www\.)?/, '').slice(0, 60) : `${x.ext.toUpperCase()} · ${fmtSize(x.size)}`);
/** Gruppen (Werkzeug während der Sitzung): Farbe je Gruppe, Name „Gruppe 1“ … */
const GROUP_COLORS = ['#e5484d', '#3b82f6', '#22a06b', '#f0a020', '#8b5cf6', '#0ea5a4', '#ec4899', '#64748b', '#f97316', '#84cc16', '#06b6d4', '#a855f7'];
const groupColor = (i) => GROUP_COLORS[i % GROUP_COLORS.length];
// Teamname = Farbe; color = CSS-Variable (--team-N in style.css), hex = derselbe Ton für die 3D-Welt (Trikot, Namensschild);
// tint = Figurfarbe (AVATAR_TINTS), wie TEAM_TINTS im Server. Höchstens 6 Teams (TEAM_MAX im Server).
const TEAMS = [
  { name: 'Rouge', icon: '🔴', hex: '#d93036', tint: 1 },
  { name: 'Bleu', icon: '🔵', hex: '#2563eb', tint: 0 },
  { name: 'Vert', icon: '🟢', hex: '#15803d', tint: 2 },
  { name: 'Jaune', icon: '🟡', hex: '#b7791f', tint: 4 },
  { name: 'Violet', icon: '🟣', hex: '#7c3aed', tint: 3 },
  { name: 'Noir', icon: '⚫', hex: '#334155', tint: 5 },
].map((t, i) => ({ ...t, color: `var(--team-${i})` }));
/** Teamwertung: Platz, Wappen, Name, Mitglieder, Balken, Ø Punkte (mine = eigenes Team hervorheben) */
function teamBoardEl(board, { mine = null, big = false, time = TALLY } = {}) {
  const max = Math.max(1, ...board.map((t) => t.avg));
  const moves = board.some((t) => t.prev != null && t.prev !== t.avg); // neue Punkte seit der letzten Tabelle
  const width = (v) => `${Math.round((v / max) * 100)}%`;
  const els = board.map((t, k) => {
    const d = TEAMS[t.i] || TEAMS[0];
    const bar = h('i', { style: { width: width(moves && !prefersReducedMotion() ? t.prev : t.avg) } }), score = h('span', fmtNum(t.avg));
    const total = h('strong.tb-sc', score, t.completed == null ? h('small', 'Ø') : null);
    if (moves) {
      tallyScore(score, t.prev, t.avg, { time });
      setTimeout(() => { bar.style.width = width(t.avg); }, time.count);
    }
    return h('div.tb-row' + (t.i === mine ? '.me' : '') + (k === 0 && t.avg > 0 ? '.lead' : ''), { style: { '--c': d.color, '--i': k } },
      h('b.tb-rk', (t.completed == null ? k + 1 : board.findIndex(x => x.avg === t.avg && x.completed === t.completed) + 1) + '.'), h('span.tb-ic', d.icon),
      h('span.tb-nm', d.name, h('small', `${t.n} ${t.n === 1 ? 'membre' : 'membres'}`)),
      h('span.tb-bar', bar), total);
  });
  if (moves) queueMicrotask(() => tallySlide(board, els, null, time));
  return h('div.tb' + (big ? '.big' : '') + (moves ? '.moves' : ''), els);
}

// ---------------------------------------------------------------- Start-Countdown im Warteraum (Beamer und Handys)
const LAUNCH_MS = 10000;
/**
 * 10 … 1 → „Los!“ groß über allem. sync(launchAt) bei jedem neuen Stand aufrufen:
 * Zeitpunkt gesetzt → Countdown läuft; danach 0 → „Los!“ (bzw. still weg, wenn abgebrochen).
 * onTick(n) je Sekunde (n = 0 bei „Los!“), z. B. für Ton und Vibration.
 */
function launchCountdown({ parent = document.body, cls = '', label = 'Ça commence bientôt !', onTick } = {}) {
  let el = null, num = null, arc = null, at = 0, timer = 0, shown = null;
  const C = 2 * Math.PI * 46;
  function build() {
    arc = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
    for (const [k, v] of Object.entries({ cx: 50, cy: 50, r: 46, class: 'lc-arc', 'stroke-dasharray': C.toFixed(1) })) arc.setAttribute(k, v);
    const ring = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    ring.setAttribute('viewBox', '0 0 100 100'); ring.setAttribute('aria-hidden', 'true'); ring.classList.add('lc-svg');
    const bg = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
    for (const [k, v] of Object.entries({ cx: 50, cy: 50, r: 46, class: 'lc-track' })) bg.setAttribute(k, v);
    ring.append(bg, arc);
    num = h('div.lc-num');
    el = h('div.launch-cd' + cls, { role: 'status', 'aria-live': 'polite' }, h('div.lc-box', h('div.lc-kicker', typeof label === 'function' ? label() : label), h('div.lc-ring', ring, num)));
    parent.append(el);
  }
  function tick() {
    const left = at - serverTime();
    const n = Math.max(0, Math.ceil(left / 1000));
    arc.style.strokeDashoffset = (C * (1 - Math.max(0, Math.min(1, left / LAUNCH_MS)))).toFixed(1);
    if (n !== shown) {
      shown = n;
      num.replaceChildren(h('span' + (n ? '' : '.go'), n ? String(n) : 'Partez !'));
      el.classList.toggle('hot', n > 0 && n <= 3);
      el.classList.toggle('go', !n);
      if (onTick) onTick(n);
    }
    if (left > 0) timer = setTimeout(tick, Math.min(100, left));
  }
  function remove(fade) {
    clearTimeout(timer);
    const e = el; el = null; at = 0; shown = null;
    if (!e) return;
    if (!fade) { e.remove(); return; }
    e.classList.add('out');
    setTimeout(() => e.remove(), 650);
  }
  return {
    get active() { return !!el; },
    sync(launchAt) {
      if (launchAt && launchAt !== at) {
        if (!el) build();
        at = launchAt; shown = null;
        el.classList.remove('out');
        clearTimeout(timer); tick();
      } else if (!launchAt && el) {
        // Zeit abgelaufen → „Los!“ kurz stehen lassen; vorzeitig weg → abgebrochen bzw. sofort gestartet
        const ended = at - serverTime() < 1500;
        if (ended && shown !== 0) { shown = null; at = serverTime(); tick(); }
        const e = el;
        clearTimeout(timer);
        setTimeout(() => { if (el === e) remove(true); }, ended ? 700 : 0);
      }
    },
    destroy() { remove(false); },
  };
}

// ---- Figuren (2D und 3D): Reihenfolge wie HEROES in public/world/hero.js.
// Bilder: public/img/avatars.webp – eine Zeile je Figur, eine Spalte je Farbe (neu erzeugen: node tools/avatars/render.mjs)
const AVATAR_NAMES = ['Skateuse', 'Basketteur', 'Gameuse', 'Musicien', 'Exploratrice', 'Photographe', 'Danseuse', 'Footballeur',
  'Surfeuse', 'Grimpeur', 'Astronaute', 'Cuisinier', 'Renard', 'Panda', 'Chat', 'Chien', 'Lapin', 'Manchot', 'Ours', 'Grenouille'];
const AVATAR_TINTS = ['#2f6bd6', '#c8332b', '#2f9a5c', '#8a46b8', '#e09a1c', '#2b3a55'];
const AVATAR_TINT_NAMES = ['Bleu', 'Rouge', 'Vert', 'Violet', 'Or', 'Nuit'];
// ---- Emoji-Figuren (2D-Sitzungen): { e, t } statt { c, t }; Anzahl wie EMOJIS in server.js
const EMOJI_AVATARS = ['😎', '🤓', '🥳', '🤠', '🤖', '👽', '👻', '🦄', '🐲', '🦊', '🐼', '🐱', '🐶', '🐰', '🐧', '🐸', '🦁', '🐵', '🐙', '🦉'];
const EMOJI_NAMES = ['Cool', 'Malin', 'Fête', 'Cow-boy', 'Robot', 'Extraterrestre', 'Fantôme', 'Licorne', 'Dragon', 'Renard',
  'Panda', 'Chat', 'Chien', 'Lapin', 'Manchot', 'Grenouille', 'Lion', 'Singe', 'Pieuvre', 'Hibou'];
const tintOk = (a) => Number.isInteger(a.t) && a.t >= 0 && a.t < AVATAR_TINTS.length;
/** 3D-Figur (Bild aus dem Bilderbogen, in der Welt als Spielfigur) */
const isFigure = (a) => !!a && Number.isInteger(a.c) && a.c >= 0 && a.c < AVATAR_NAMES.length && tintOk(a);
/** Emoji-Figur (nur 2D) */
const isEmojiAva = (a) => !!a && !isFigure(a) && Number.isInteger(a.e) && a.e >= 0 && a.e < EMOJI_AVATARS.length && tintOk(a);
const isAvatar = (a) => isFigure(a) || isEmojiAva(a);
/** Bild einer Figur (Ausschnitt aus dem Bilderbogen) bzw. Emoji auf farbigem Grund; Klasse .ava-pic/.ava-emo bzw. zusammen mit .avatar */
/**
 * Wie weit das Emoji-Bild (die sichtbare Tinte) neben der Mitte seines Schriftfelds sitzt, in em.
 * Jede Emoji-Schrift (Windows, Android, iPhone) setzt die Bilder etwas anders – deshalb einmal je Emoji mit der
 * Schrift des Geräts ausmessen statt fest auszugleichen. Muss zur Schrift von .ava-emo > i in style.css passen.
 */
const EMOJI_FONT = '"Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", "Twemoji Mozilla", sans-serif';
const emojiShift = (() => {
  const cache = new Map(); let ctx = null;
  return (ch) => {
    if (cache.has(ch)) return cache.get(ch);
    let o = null;
    try {
      ctx = ctx || document.createElement('canvas').getContext('2d');
      ctx.font = '100px ' + EMOJI_FONT; ctx.textBaseline = 'alphabetic'; ctx.textAlign = 'left';
      const m = ctx.measureText(ch);
      if (m.fontBoundingBoxAscent > 0 && m.actualBoundingBoxAscent > 0) {
        // Zeile mit line-height: 1 – Grundlinie und Mitte der Tinte, gemessen von oben (in em)
        const base = (1 - (m.fontBoundingBoxAscent + m.fontBoundingBoxDescent) / 100) / 2 + m.fontBoundingBoxAscent / 100;
        const inkY = base - (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 200;
        const inkX = (m.actualBoundingBoxRight - m.actualBoundingBoxLeft) / 200;
        const clamp = (v) => Math.max(-0.2, Math.min(0.2, v));
        o = { dx: clamp(m.width / 200 - inkX), dy: clamp(0.5 - inkY) };
      }
    } catch { /* ohne Messung gilt der Ausgleich aus style.css */ }
    cache.set(ch, o);
    return o;
  };
})();
function avatarPic(a, cls = '') {
  if (isEmojiAva(a)) {
    const ch = EMOJI_AVATARS[a.e], s = emojiShift(ch);
    return h('span.ava-emo' + cls, { role: 'img', 'aria-label': EMOJI_NAMES[a.e], style: { '--c': AVATAR_TINTS[a.t] } },
      h('i', { 'aria-hidden': 'true', style: s ? { '--edx': s.dx.toFixed(3) + 'em', '--edy': s.dy.toFixed(3) + 'em' } : {} }, ch));
  }
  return h('span.ava-pic' + cls, { role: 'img', 'aria-label': AVATAR_NAMES[a.c], style: { '--ax': a.t, '--ay': a.c } });
}
/** Ohne gewählte Figur: feste Emoji-Figur im Farbkreis aus dem Namen (überall gleich: Beamer, Handy, Bestenliste) – statt Buchstabe */
function nameAvatar(name) {
  let x = 7;
  for (const ch of String(name || '?').trim().toLowerCase()) x = (x * 31 + ch.codePointAt(0)) >>> 0;
  return { e: x % EMOJI_AVATARS.length, t: Math.floor(x / EMOJI_AVATARS.length) % AVATAR_TINTS.length };
}
/** Emoji-Figur für die Minispiele: gewählte, ohne Wahl die feste zum Namen; null = 3D-Figur gewählt (dort bleibt die neutrale Spielfigur) */
const emojiFigure = (a, name) => isEmojiAva(a) ? a : isFigure(a) ? null : nameAvatar(name);
const randomAvatar = () => ({ c: Math.floor(Math.random() * AVATAR_NAMES.length), t: Math.floor(Math.random() * AVATAR_TINTS.length) });
const randomEmojiAva = () => ({ e: Math.floor(Math.random() * EMOJI_AVATARS.length), t: Math.floor(Math.random() * AVATAR_TINTS.length) });

// ---------------------------------------------------------------- Wortwolke (gemeinsam für Beamer, PDF und 3D-Welt)
const CLOUD_INTERVAL = 2000;
const CLOUD_COLORS = ['#6c4cf1', '#ff4f8b', '#14b8a6', '#ff9f1c', '#2f80ff', '#9b51e0', '#e0457b', '#16a34a'];
const CLOUD_FONT = 'ui-rounded, "SF Pro Rounded", "Nunito", "Segoe UI Variable Display", "Segoe UI", system-ui, -apple-system, Roboto, sans-serif';
const cloudKey = (w) => String(w || '').toLowerCase().replace(/\s+/g, ' ').trim();
const cloudHash = (s) => { let x = 7; for (const c of s) x = (x * 31 + c.codePointAt(0)) >>> 0; return x; };
function cloudColor(word) {
  let x = 0;
  for (const ch of cloudKey(word)) x = (x * 31 + ch.charCodeAt(0)) >>> 0;
  return CLOUD_COLORS[x % CLOUD_COLORS.length];
}
/**
 * Layout einer Wortwolke: häufige Wörter groß in der Mitte, seltene klein außen, jedes dritte kleine
 * Wort senkrecht (fest je Wort). Archimedische Spirale mit Kollisionsprüfung.
 * measure(text, px, weight) → Breite in px. Ergebnis: [{ w, size, weight, vert, x, y, box }] (Mitte = 0,0)
 * maxZoom: wie stark eine kleine Wolke auf die Fläche hochskaliert werden darf
 */
function cloudLayout(list, W, H, measure, maxZoom = 1.6, host = false) {
  if (!W || !H || !list || !list.length) return [];
  const max = Math.max(...list.map((w) => w.n)), min = Math.min(...list.map((w) => w.n));
  const sorted = [...list].sort((a, b) => b.n - a.n || a.w.localeCompare(b.w));
  // Größen: das häufigste Wort ~ 1/5 der Höhe, seltene Wörter mindestens gut lesbar
  let big = Math.min(H * 0.2, W * 0.12) * (sorted.length > 40 ? 0.7 : sorted.length > 20 ? 0.85 : 1);
  const small = Math.max(9, Math.min(H, W) * 0.04);
  for (let attempt = 0; attempt < 8; attempt++) {
    const placed = [];
    let ok = true;
    const last = attempt === 7; // letzter Versuch: was nicht passt, wird weggelassen
    for (let i = 0; i < sorted.length; i++) {
      const w = sorted[i];
      const f = max === min ? (sorted.length === 1 ? 1 : 0.6) : (w.n - min) / (max - min);
      // Auf dem Beamer auch seltene Antworten lesbar halten und lange Begriffe einzeln einpassen.
      let size = Math.max(small * 0.8, small + (big - small) * Math.pow(f, host ? 0.72 : 1.25));
      const weight = host ? (f >= 0.75 ? 900 : f >= 0.35 ? 800 : 700) : i === 0 ? 900 : 800;
      let tw = measure(w.w, size, weight) + size * 0.3;
      if (host && tw > W * 0.94) {
        size *= W * 0.94 / tw;
        tw = measure(w.w, size, weight) + size * 0.3;
      }
      const th = size * 1.08;
      const vert = !host && i > 2 && f < 0.7 && sorted.length > 4 && cloudHash(cloudKey(w.w)) % 3 === 0;
      const bw = vert ? th : tw, bh = vert ? tw : th;
      if (bw > W * 0.98 || bh > H * 0.98) { if (last) continue; ok = false; break; }
      const ar = W / H, start = (cloudHash(w.w) % 360) * Math.PI / 180;
      let pos = null;
      for (let t = 0; t < 2400; t++) {
        const a = start + t * 0.35, r = t * 0.9 * Math.max(1, Math.min(W, H) / 600);
        const x = Math.cos(a) * r * Math.sqrt(ar), y = Math.sin(a) * r / Math.sqrt(ar);
        const box = { x0: x - bw / 2, x1: x + bw / 2, y0: y - bh / 2, y1: y + bh / 2 };
        if (box.x0 < -W / 2 || box.x1 > W / 2 || box.y0 < -H / 2 || box.y1 > H / 2) { if (r > Math.max(W, H)) break; continue; }
        if (placed.some((p) => box.x0 < p.box.x1 && box.x1 > p.box.x0 && box.y0 < p.box.y1 && box.y1 > p.box.y0)) continue;
        pos = { x, y, box };
        break;
      }
      if (!pos) { if (last) continue; ok = false; break; }
      placed.push({ w, size, weight, vert, ...pos });
    }
    if (ok || last) {
      if (!placed.length) return [];
      if (host) {
        // Die belegte Fläche zentrieren, auch bei asymmetrischen Wortlängen.
        const dx = (Math.min(...placed.map(p => p.box.x0)) + Math.max(...placed.map(p => p.box.x1))) / 2;
        const dy = (Math.min(...placed.map(p => p.box.y0)) + Math.max(...placed.map(p => p.box.y1))) / 2;
        for (const p of placed) {
          p.x -= dx; p.box.x0 -= dx; p.box.x1 -= dx;
          p.y -= dy; p.box.y0 -= dy; p.box.y1 -= dy;
        }
      }
      // Wolke auf die verfügbare Fläche hochskalieren (sie füllt die ganze Fläche)
      const ex = Math.max(...placed.map((p) => Math.max(-p.box.x0, p.box.x1)), 1);
      const ey = Math.max(...placed.map((p) => Math.max(-p.box.y0, p.box.y1)), 1);
      const z = Math.max(1, Math.min((W / 2) * 0.94 / ex, (H / 2) * 0.9 / ey, maxZoom));
      for (const p of placed) { p.size *= z; p.x *= z; p.y *= z; p.box = { x0: p.box.x0 * z, x1: p.box.x1 * z, y0: p.box.y0 * z, y1: p.box.y1 * z }; }
      return placed;
    }
    big *= 0.85;
  }
  return [];
}

/** Klassenname für h(): leer oder ".name" */
const cls = (c) => (c ? '.' + c : '');

// ===================================================== Folien-Bühne (Beamer, Vorschau, Miniaturen, Tablet der Klasse)
function slideLayout(q) {
  if (q.layout && q.layout !== 'auto') return q.layout;
  const t = plain(q.text).trim();
  if (q.image && q.image2 && !t) return 'duo'; // zwei Bilder ohne Text: nebeneinander
  if (q.image && !t && !plain(q.title).trim()) return 'image';
  if (q.image && t) return 'split';
  if (q.image) return 'image';
  if (!t || (t.length < 90 && !/\n/.test(q.text || ''))) return 'title';
  return 'text';
}
/** Seitenverhältnis geladener Bilder (für „Text + Bild“: Hochformat schmal, Querformat breit) */
const IMG_ASPECT = new Map();
const aspectClass = (r) => (r < 0.85 ? 'img-tall' : r > 1.45 ? 'img-wide' : '');
/** Zwei Bilder (.s-pics): sind beide Hochformat, stehen sie auch in der Bildspalte nebeneinander statt untereinander */
function picsAspect(p) {
  const rs = [...p.querySelectorAll(':scope > .s-img img, :scope > .s-img > img')].map((i) => IMG_ASPECT.get(i.getAttribute('src')));
  const all = (f) => rs.length > 1 && rs.every((r) => r && f(r));
  p.classList.toggle('pics-tall', all((r) => r < 0.85));
}
/** Höhe, die die Bilder eines .s-pics tatsächlich einnehmen (oberes bis unteres Bild) */
function picsHeight(p) {
  const r = [...p.querySelectorAll('img')].map((i) => i.getBoundingClientRect()).filter((b) => b.height);
  if (!r.length) return 0;
  const z = p.getBoundingClientRect().height / (p.offsetHeight || 1) || 1; // Vorschau verkleinert (transform: scale)
  return (Math.max(...r.map((b) => b.bottom)) - Math.min(...r.map((b) => b.top))) / z;
}
// Bild und Nachweis getrennt ausrichten. Auch die Zelle beobachten: Bei gleich großem
// Bild kann sich dessen Position nach einem Wechsel der Spaltenbreite ändern.
function observeStageImage(box, onSize) {
  const img = box.firstElementChild, credit = img.nextElementSibling;
  if (typeof ResizeObserver !== 'function') return;
  const placeCredit = () => {
    // Gedrehte Collagen und skalierte Vorschauen: sichtbare Kanten in lokale Koordinaten umrechnen.
    const r = img.getBoundingClientRect(), b = box.getBoundingClientRect();
    if (!b.width || !b.height) return;
    const x = (r.left + r.width / 2 - b.left) * box.offsetWidth / b.width;
    const y = (r.bottom - b.top) * box.offsetHeight / b.height;
    const half = credit.offsetWidth / 2;
    credit.style.setProperty('--image-center', Math.max(half, Math.min(x, box.offsetWidth - half)) + 'px');
    credit.style.setProperty('--image-bottom', y + 'px');
  };
  const observer = new ResizeObserver(() => {
    if (!img.offsetHeight) return;
    // Lokale Bildkante vor Drehung und Verschiebung. Nadel (Pinnwand) und Klebestreifen (Heft) folgen ihr in CSS.
    if (box.closest('.stage:is([data-design="pinnwand"], [data-design="heft"])')) {
      box.style.setProperty('--photo-x', (img.offsetLeft + img.offsetWidth / 2) + 'px');
      box.style.setProperty('--photo-y', img.offsetTop + 'px');
      box.style.setProperty('--photo-half', img.offsetHeight / 2 + 'px');
    }
    if (credit) placeCredit();
    onSize();
  });
  observer.observe(img);
  observer.observe(box);
  if (credit) {
    observer.observe(credit);
    img.addEventListener('animationend', placeCredit);
  }
}

/** Nur eigens markierte QuizE-Grafiken. Die Originaldatei bleibt für Export und andere Designs erhalten.
 * Nie SVG in das Seitendokument einsetzen. Ersetzt werden ausschließlich Farben in den Bildattributen. */
const diagramSources = new WeakMap();
function diagramImage(name, attrs = {}) {
  const src = mediaUrl(name);
  const img = h('img', { src, alt: '', ...attrs });
  if (/^[a-f0-9]{24}\.svg$/.test(name)) prepareDiagram(img,src);
  return img;
}
function diagramSvg(svg, design, accent) {
  const [, , main, second] = themeOf(accent);
  const dark = design === 'tafel' || design === 'nacht' || design === 'pixel';
  const base = ({ tafel:'#103833', nacht:'#101d39', pixel:'#171a32', legende:'#fff0cc', pinnwand:'#fff7dd',
    heft:'#f9fbff', comic:'#fff9eb', filz:'#fff1df', papier:'#fffdf1', magazin:'#fffdfa' })[design] || '#ffffff';
  const mix = (a,b,t) => '#' + [1,3,5].map(i=>Math.round(parseInt(a.slice(i,i+2),16)*(1-t)+parseInt(b.slice(i,i+2),16)*t).toString(16).padStart(2,'0')).join('');
  const paper = mix(base,main,design==='sanft' || design==='formen' ? .08 : .035);
  const ink = dark ? '#ffffff' : design==='legende' ? '#3b1b05' : '#101c2e';
  const colors = {
    '#f7fafc':paper, '#15334a':ink,
    '#006d67':design==='legende' ? '#66400e' : mix(main,ink,dark ? .67 : .52),
    '#ab3e18':design==='legende' ? '#923410' : mix(second,ink,dark ? .67 : .52),
    '#d4eee9':mix(paper,main,.13), '#ffe3cd':mix(paper,second,.13),
    '#d4e0e9':mix(paper,ink,.09), '#d7eaf6':mix(paper,main,.12)
  };
  const legacy = /<svg\b[^>]*\bid="quize-math-v1"/i.test(svg);
  return svg.replace(/\b(fill|stroke)="(#[\da-f]{6})"/gi,(all,key,hex)=>colors[hex.toLowerCase()] ? key+'="'+colors[hex.toLowerCase()]+'"' : all)
    // Die erste Textzeile ist die Überschrift, auch bei älteren Grafiken mit Akzentfarbe.
    .replace(/(<text\b[^>]*?\bfill=")#[a-f0-9]{6}"/i, (all,prefix)=>legacy ? prefix+ink+'"' : all)
    .replace(/rx="\d+"/g,r=>legacy && design==='pixel'?'rx="0"':r)
    .replace(/stroke-width="4"/g,w=>legacy && (design==='comic'||design==='pop')?'stroke-width="6"':w);
}
function showDiagram(img) {
  const owner=img.closest('[data-accent]');
  const source=diagramSources.get(img);
  if (!source || !owner) return;
  const {design,accent}=owner.dataset;
  const key=(design||'')+':'+accent;
  if (img.dataset.diagram===key) return;
  img.dataset.diagram=key;
  const svg=diagramSvg(source,design,accent);
  const url='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(svg);
  img.style.setProperty('--pic','url("'+url+'")');
  img.src=url;
}
async function prepareDiagram(img,src) {
  // Auch lokal gespeicherte SVGs haben in der App eine Blob-Adresse.
  try {
    const res=await fetch(src);
    if (!res.ok || !res.headers.get('Content-Type')?.startsWith('image/svg+xml') || +res.headers.get('Content-Length')>409600) return;
    const svg=await res.text();
    if (!/<svg\b[^>]*\bid="quize-(?:math|design)-v1"/i.test(svg) || svg.length>409600) return;
    diagramSources.set(img,svg);
    if (img.closest('[data-accent]')) showDiagram(img); else requestAnimationFrame(()=>showDiagram(img));
  } catch { /* Bei fehlender Verbindung bleibt die Originalgrafik sichtbar. */ }
}
/** Bild auch als Hintergrund bereitstellen: So kann ein Design (Legende) seinen Rahmen darüberlegen, siehe --pic in style.css */
function framedImg(img, src, name) {
  if (/^[a-f0-9]{24}\.svg$/.test(name)) prepareDiagram(img,src);
  img.style.setProperty('--pic', `url("${new URL(src, location.href).href.replace(/["\\\n]/g, encodeURIComponent)}")`);
  return img;
}
function slideImg(q, zoomable, key = 'image', creditKey = 'credit') {
  const src = mediaUrl(q[key]);
  const img = framedImg(h('img', { src, alt: '', decoding: 'async' }), src, q[key]);
  if (zoomable) img.addEventListener('click', () => zoomImage(img.src));
  img.addEventListener('load', () => {
    if (!img.naturalWidth || !img.naturalHeight) return;
    const r = img.naturalWidth / img.naturalHeight;
    IMG_ASPECT.set(src, r);
    const slide = img.closest('.slide');
    if (slide && !img.closest('.s-pics, .title-pics')) setPortrait(slide, r);
    const p = img.closest('.s-pics');
    if (p) { picsAspect(p); return; }
    const tp = img.closest('.tp-one');
    if (tp) { tpAspect(tp, r); return; }
    const g = img.closest('.s-grid');
    if (g) { g.classList.remove('img-tall', 'img-wide'); const c = aspectClass(r); if (c) g.classList.add(c); }
  });
  // Höhe des Bildes messen → die Textfläche daneben wird mindestens gleich hoch (CSS: --img-h)
  const box = h('div.s-img', img, q[creditKey] || q[creditKey + 'Title'] ? h('small.s-credit', creditLine(q[creditKey + 'Title'], q[creditKey])) : null);
  observeStageImage(box, () => {
    const g = img.closest('.s-grid'), p = img.closest('.s-pics');
    const ih = p ? picsHeight(p) : img.offsetHeight;
    if (g && ih) g.style.setProperty('--img-h', Math.round(ih) + 'px');
  });
  return box;
}
/** „Titel + Bild“: Hochformat und Quadrat (< 1,05) → Titel neben dem Bild (.tp-tall, Bildspalte nach --tp-ar);
 *  Querformat → Bild gerahmt unter dem Titel, bei Ausrichtung „Unten“ darüber (die ganze Folie füllt nur das Hintergrundbild) */
const TP_SPLIT = 1.05;
function tpAspect(el, r) {
  el.classList.toggle('tp-tall', r < TP_SPLIT);
  el.style.setProperty('--tp-ar', String(Math.round(r * 1000) / 1000));
}
/** Schriftgröße des Folientexts in früheren Präsentationen und von der KI: Schlüssel, Name, Faktor zur normalen Größe (heute Prozent, siehe sizeOf) */
const TEXT_SIZES = [['s', 'Petit', 0.8], ['m', 'Normale', 1], ['l', 'Grand', 1.3], ['xl', 'Très grand', 1.65]];
/** Senkrechte Ausrichtung des Folientexts; ohne Angabe gilt die des Layouts (Text: oben, sonst Mitte) */
const V_ALIGNS = [['top', 'En haut'], ['middle', 'Milieu'], ['bottom', 'En bas']];
const defaultVAlign = (layout) => (layout === 'text' || layout === 'agenda' || layout === 'sources' || layout === 'titelbild' ? 'top' : 'middle');
/** Größe von Titel und Text einer Folie in Prozent der automatischen Größe (titleSize, textSize als Zahl) */
const SIZE_MIN = 50, SIZE_MAX = 200;
const sizeOf = (v) => (Number.isFinite(v) ? Math.min(SIZE_MAX, Math.max(SIZE_MIN, v)) / 100 : 1);
/** Breite, die das längste Wort eines Titels ungetrennt braucht (Bruchteile von Pixeln zählen: sonst bricht der letzte Buchstabe um) */
function wordWidth(el) {
  const keep = el.style.cssText;
  Object.assign(el.style, { width: 'min-content', minWidth: '0', maxWidth: 'none', hyphens: 'none', overflowWrap: 'normal', wordBreak: 'normal' });
  const w = parseFloat(getComputedStyle(el).width) || 0;
  el.style.cssText = keep;
  return w;
}
/** Schriftgrößen einer Folie: Der Titel wird kleiner, bis kein Wort mehr getrennt wird (höchstens auf 60 %), dann gilt der
 *  Prozentwert aus dem Editor. Passt der Inhalt nicht auf die Folie, wird erst der Text, dann der Titel schrittweise kleiner –
 *  höchstens bis zur Hälfte. Rechnet neu, wenn sich Breiten oder die Größe der Folie ändern (Fenstergröße, Bild oder Schrift geladen). */
function fitSlideText(slide, title, text, titleSize, textSize) {
  const els = [title, text].filter(Boolean);
  if (!els.length || typeof ResizeObserver !== 'function') return;
  for (const el of els) el.style.transition = 'none'; // „weniger Bewegung“ gibt allem einen Mini-Übergang: Gemessen würde sonst noch die alte Größe
  // Stand nach dem letzten Anpassen: nur wenn sich davon etwas unterscheidet, wird neu gerechnet –
  // die eigenen Größenänderungen durch fit() lösen so keine Schleife aus.
  let last = '';
  const state = () => [slide.clientWidth, slide.clientHeight, ...els.flatMap((el) => [el.clientWidth, el.clientHeight, el.scrollHeight])].join('|');
  const px = (el) => parseFloat(getComputedStyle(el).fontSize) || 0;
  // Überlauf: im Text selbst (schneidet ab) oder Inhalte der Folie ragen unten heraus, Titel und Text auch oben.
  // Gemessen an den Kindern, nicht an slide.scrollHeight (Schatten und Bögen der Designs ragen etwas hinaus), und ohne
  // getBoundingClientRect: Vorschaubilder sind beim ersten Messen noch auf 0 skaliert.
  const over = () => {
    // Zitat: Das große Anführungszeichen ragt über den Kasten hinaus, deshalb zählt dort nur der Kasten
    if (text && !text.matches('.s-q') && text.scrollHeight > text.clientHeight + 2) return true;
    return [...slide.children].some((c) => {
      const top = c.offsetTop - (c.offsetParent === slide ? 0 : slide.offsetTop);
      return top + c.offsetHeight > slide.clientHeight + 2 || (top < -2 && els.some((el) => c.contains(el)));
    });
  };
  const shrink = (el, base) => { for (let f = 0.95; base && f >= 0.5 && over(); f -= 0.05) el.style.fontSize = (base * f).toFixed(2) + 'px'; };
  const fit = () => {
    if (!els[0].isConnected || !els[0].clientWidth) return;
    for (const el of els) el.style.fontSize = '';
    let tb = 0, xb = 0;
    if (title) {
      const full = px(title);
      tb = full;
      for (let i = 0; i < 4 && tb > full * 0.6; i++) {
        const room = parseFloat(getComputedStyle(title).width) || 0, need = wordWidth(title);
        if (!room || need <= room + 0.05) break;
        tb = Math.max(full * 0.6, tb * Math.min(0.97, room / need));
        title.style.fontSize = tb.toFixed(2) + 'px';
      }
      tb *= titleSize;
      if (tb !== full) title.style.fontSize = tb.toFixed(2) + 'px';
    }
    if (text) {
      xb = px(text) * textSize;
      if (textSize !== 1) text.style.fontSize = xb.toFixed(2) + 'px';
      shrink(text, xb);
    }
    if (title) shrink(title, tb);
    last = state();
  };
  const check = () => { if (state() !== last) fit(); };
  const ro = new ResizeObserver(check);
  for (const el of [slide, ...els]) ro.observe(el);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { last = ''; check(); });
}
// ---------------------------------------------------------------- Gliederung
/** Farben der Abschnitte zur Auswahl – die Farbwerte stehen als --sec-… in style.css (:root) */
const SEC_COLORS = [['blau', 'Bleu'], ['tuerkis', 'Turquoise'], ['gruen', 'Vert'], ['oliv', 'Olive'], ['ocker', 'Ocre'], ['orange', 'Orange'], ['rot', 'Rouge'], ['pink', 'Rose vif'], ['violett', 'Violet'], ['grau', 'Gris'],
  ['azur', 'Azur'], ['cyan', 'Cyan'], ['petrol', 'Pétrole'], ['smaragd', 'Émeraude'], ['bernstein', 'Ambre'],
  ['koralle', 'Corail'], ['himbeere', 'Framboise'], ['flieder', 'Lilas'], ['lila', 'Violet'], ['schiefer', 'Ardoise'],
  // passend zum Folien-Design (je Design fünf Farben in style.css: --dsec-1 … --dsec-5)
  ['design1', 'Couleur du design 1'], ['design2', 'Couleur du design 2'], ['design3', 'Couleur du design 3'], ['design4', 'Couleur du design 4'], ['design5', 'Couleur du design 5'],
  // passend zum Farbthema der Präsentation (Haupt- und Zweitfarbe, kräftig und hell)
  ['stil', 'Couleur du thème'], ['stil2', 'Couleur secondaire du thème'], ['stilhell', 'Couleur du thème, claire'], ['stil2hell', 'Couleur secondaire du thème, claire'],
  // hell wie Diagramme und Wortwolke (dunkle Schrift)
  ['gelb', 'Jaune'], ['apricot', 'Abricot'], ['rosa', 'Rose'], ['lavendel', 'Lavande'], ['himmel', 'Bleu ciel'], ['mint', 'Menthe'], ['limette', 'Citron vert'], ['hellgrau', 'Gris clair']];
/** Farbauswahl in Gruppen, kräftige Farben nach Farbton (neue Abschnitte bekommen weiter zuerst die ersten zehn Farben von SEC_COLORS) */
const SEC_COLOR_GROUPS = [
  ['Assorti au design', ['design1', 'design2', 'design3', 'design4', 'design5']],
  ['Assorti au thème de couleurs', ['stil', 'stil2', 'stilhell', 'stil2hell']],
  ['Intense', ['blau', 'azur', 'cyan', 'tuerkis', 'petrol', 'gruen', 'smaragd', 'oliv', 'ocker', 'bernstein',
    'orange', 'koralle', 'rot', 'himbeere', 'pink', 'flieder', 'violett', 'lila', 'schiefer', 'grau']],
  ['Clair', ['gelb', 'apricot', 'rosa', 'lavendel', 'himmel', 'mint', 'limette', 'hellgrau']],
];
// Farben des Themas: --sbr/--spk setzt der Editor (Thema der Präsentation), sonst gelten --brand/--pink der Bühne bzw. Karte.
// Kräftig abgedunkelt, damit weiße Schrift lesbar bleibt (auch bei „Sonne“); hell aufgehellt mit dunkler Schrift.
const SEC_THEME = {
  stil: 'color-mix(in srgb, var(--sbr, var(--brand)) 72%, #000)', stil2: 'color-mix(in srgb, var(--spk, var(--pink)) 72%, #000)',
  stilhell: 'color-mix(in srgb, var(--sbr, var(--brand)) 34%, #fff)', stil2hell: 'color-mix(in srgb, var(--spk, var(--pink)) 34%, #fff)',
};
const SEC_LIGHT = new Set(['stilhell', 'stil2hell', 'gelb', 'apricot', 'rosa', 'lavendel', 'himmel', 'mint', 'limette', 'hellgrau']);
/** Farbe (--sc) und Schriftfarbe darauf (--sct) eines Abschnitts als Style */
const secColor = (s) => {
  const d = /^design([1-5])$/.exec(s.color || '');
  if (d) return { '--sc': `var(--dsec-${d[1]})`, '--sct': `var(--dsect-${d[1]})` };
  return { '--sc': SEC_THEME[s.color] || `var(--sec-${s.color})`, '--sct': SEC_LIGHT.has(s.color) ? '#1f2330' : '#fff' };
};
/** Vorschlag für neue Abschnitte: zuerst die Farben des Designs, dann die bekannten kräftigen Farben */
const SEC_SUGGEST = ['design1', 'design2', 'design3', 'design4', 'design5', 'blau', 'tuerkis', 'gruen', 'oliv', 'ocker', 'orange', 'rot', 'pink', 'violett', 'grau'];
/** Abschnitte in der Reihenfolge ihrer ersten Folie (ohne Folien: ans Ende) – gleiche Regel wie in server.js */
function sectionList(outline, qs) {
  const first = new Map();
  (qs || []).forEach((q, i) => { if (q.sec && !first.has(q.sec)) first.set(q.sec, i); });
  const pos = (s, i) => (first.has(s.id) ? first.get(s.id) : 1e6 + i);
  return (outline || []).map((s, i) => [s, pos(s, i)]).sort((a, b) => a[1] - b[1]).map(([s]) => s);
}
/** Frage zu einer Folie (during) bzw. Frage oder Folie an einer Videostelle (at) */
const isSlide = (q) => q.type === 'content' || q.type === 'video';
const isChild = (q) => q && q.type !== 'video' && (q.at != null || (!isSlide(q) && q.during));
/** Angezeigte Nummer: Folien und eigene Fragen zählen durch, Fragen zu Folie/Video 3 heißen 3.1, 3.2 … – gleiche Regel wie in server.js */
function slideNo(list, i) {
  let n = 0, sub = 0;
  for (let j = 0; j <= i && j < list.length; j++) if (j && isChild(list[j])) sub++; else { n++; sub = 0; }
  return sub ? `${n}.${sub}` : String(n);
}
/** Anzahl der durchgezählten Folien und Fragen (ohne 3.1, 3.2 …) */
const slideCount = (list) => (list.length ? parseInt(slideNo(list, list.length - 1), 10) : 0);
/** Themen für eine Gliederungsfolie; bei Stufen nur die Abschnitte, die in dieser Stufe vorkommen */
const agendaItems = (outline, qs, usedOnly) => sectionList(outline, qs).filter((s) => !usedOnly || qs.some((q) => q.sec === s.id))
  .map(({ title, color, tag }) => ({ title, color, ...(tag ? { tag } : {}) }));
/** Liste der Themen: farbige Nummer, Titel, optional Kurztext als Badge (Beamer und Geräte) */
const agendaList = (items) => h('ul.s-agenda', items.map((x, i) => h('li', { style: secColor(x) },
  h('span.ag-n', String(i + 1)), h('span.ag-t', ...inlineNodes(x.title)), x.tag ? h('span.ag-tag', x.tag) : null)));
/** Gliederungsfolie als Lernlandkarte? Sonst Liste (auch ohne Feature-Paket) */
const agendaMap = (q) => !!(LearnMaps.on && q.layout === 'agenda' && q.map && q.agenda?.length);
/** Themen als Orte auf dem Weg einer Landschaft: Bild in ganzer Größe, je Thema Plakette mit Nummer und Schild. Maße in Bildpunkten des
 *  Bilds (1920 × 1080), style.css rechnet sie auf die Bühne um. Die Bilder und das Aussehen der Schilder kommen vom Design (.gm-…) */
function mapAgenda(q) {
  // Bild der Landschaft; „schlicht“ zeichnet plain-maps.js über den Folienhintergrund, in der Liste (list) ohne Weg
  const ground = (box, R, style, list) => {
    const bg = box.querySelector('.gm-bg'), plain = map === 'schlicht';
    bg.className = `gm-bg ${map}-${R.far ? 'weit' : 'nah'}`; box.classList.toggle('plain', plain);
    if (plain) PlainMaps.paint(bg, style, R, list);
  };
  const items = q.agenda, n = items.length, map = q.map /* gemerkt: „Liste“ löscht q.map, während noch gemessen wird */, paint = (box) => {
    if (box.closest('.map-list')) return paint.list(box);
    const style = box.closest('[data-design]')?.dataset.design || '', R = MapRoutes.route(style, map, n);
    const k = sizeOf(q.textSize), M = { W: 1920, H: 1080, s: 1, r: MapRoutes.wide(style), l: 3, ...(R.far ? n > 9 ? { m: 114, b: 384, f: 33 } : { m: 124, b: 440, f: 36 } : n <= 3 ? { m: 206, b: 430, f: 46 } : { m: 180, b: 332, f: 39 }) };
    MapRoutes.place(R, n, M);
    ground(box, R, style);
    for (const [key, v] of Object.entries({ m: M.m, b: M.b, f: M.f * k })) box.style.setProperty('--u' + key, v);
    [...box.querySelectorAll('.gm-spot')].forEach((li, i) => { li.style.setProperty('--px', R.spots[i][0].toFixed(1)); li.style.setProperty('--py', R.spots[i][1].toFixed(1)); });
    paint.fit(box);
  };
  // Handy und Tablet hochkant (student.js): Schilder als Liste über der Landschaft. Reicht der Platz nicht, wird der Rahmen höher (Handy) oder alles etwas kleiner
  paint.list = (box) => {
    const frame = box.closest('.map-list'), list = box.querySelector('.s-agenda'), fixed = !!frame.closest('.tab-full'), W = box.clientWidth, wide = W > box.clientHeight * 1.2, style = box.closest('[data-design]')?.dataset.design || '';
    ground(box, MapRoutes.route(style, map, n), style, true);
    box.style.setProperty('--cols', !wide || n < 4 ? 1 : n < 9 ? 2 : 3);
    const low = () => list.scrollHeight - list.clientHeight;
    for (let z = 1; z > .55; z -= .04) { box.style.setProperty('--z', z.toFixed(2)); if (low() <= 1 || (!fixed && z < .93)) break; }
    if (!fixed && low() > 1) frame.style.height = frame.clientHeight + low() + 4 + 'px';
  };
  // Lange Wörter bleiben ganz (Schrift kleiner), Schilder am unteren Rand rücken ins Bild. Gemessen ohne die Verkleinerung der Vorschaubilder
  paint.fit = (box) => {
    const H = box.clientHeight, sk = Math.max(box.clientWidth / 1920, H / 1080);
    // Titel so groß wie möglich, aber nie über einer Plakette: aus den Maßen gerechnet, damit laufende Einblendungen nicht stören
    const head = box.querySelector('.s-mhead'), W = box.clientWidth, m = parseFloat(box.style.getPropertyValue('--um')) * sk * .76, spot0 = box.querySelector('.gm-spot');
    head.style.removeProperty('--ht');
    if (spot0 && getComputedStyle(spot0).position === 'absolute') {
      const at = [...box.querySelectorAll('.gm-spot')].map((li) => [W / 2 + (parseFloat(li.style.getPropertyValue('--px')) - 960) * sk, H / 2 + (parseFloat(li.style.getPropertyValue('--py')) - 540) * sk - m]);
      const over = () => { const w = head.offsetWidth / 2 + m, low = head.offsetTop + head.offsetHeight + 10 * sk; return at.some(([x, y]) => Math.abs(x - W / 2) < w && y < low); };
      for (let k = 1; over() && k > .45;) { k -= .04; head.style.setProperty('--ht', k.toFixed(2)); }
    }
    for (const li of box.querySelectorAll('.gm-spot')) {
      const name = li.querySelector('.gm-name'), t = name.firstChild;
      name.style.removeProperty('--nf');
      name.style.overflowWrap = t.style.overflowWrap = 'normal'; t.style.wordBreak = 'normal';
      const wide = t.scrollWidth, room = name.clientWidth - 2 * parseFloat(getComputedStyle(name).paddingLeft);
      name.style.overflowWrap = t.style.overflowWrap = t.style.wordBreak = '';
      if (wide > room + 1 && room > 0) name.style.setProperty('--nf', Math.max(.55, room / wide * .97).toFixed(3));
      if (getComputedStyle(li).position !== 'absolute') continue;
      const s = li.getBoundingClientRect(), b = box.getBoundingClientRect(), z = b.height / H || 1, low = (Math.max(s.bottom, name.getBoundingClientRect().bottom) - b.bottom) / z + 12 * sk;
      if (low > 0) li.style.setProperty('--py', (parseFloat(li.style.getPropertyValue('--py')) - low / sk).toFixed(1));
    }
    // Schild ragt in einen anderen Ort oder ist abgeschnitten: Schrift Schritt für Schritt etwas kleiner
    const spots = [...box.querySelectorAll('.gm-spot')], R = (e) => e.getBoundingClientRect(), hit = (a, b) => a.right > b.left && b.right > a.left && a.bottom > b.top && b.bottom > a.top;
    for (let k = 0; k < 6; k++) {
      const tight = spots.filter((li) => { const name = li.querySelector('.gm-name'), t = name.firstChild, r = R(name); return t.scrollHeight > t.clientHeight + parseFloat(getComputedStyle(t).fontSize) * .5 || spots.some((x) => x !== li && hit(r, R(x.querySelector('.gm-medal')))); });
      if (!tight.length) break;
      for (const li of tight) { const name = li.querySelector('.gm-name'); name.style.setProperty('--nf', ((parseFloat(name.style.getPropertyValue('--nf')) || 1) * .95).toFixed(3)); }
    }
  };
  const spots = h('ul.s-agenda.gm-map', items.map((x, i) => { const c = secColor(x); return h('li.gm-spot', { style: { ...c, '--lf': c['--sc'], '--lt': c['--sct'], '--li': i } },
    h('span.ag-n.gm-medal.neu', h('b', String(i + 1))),
    h('span.ag-t.gm-name' + cls(lenClass(x.title, 24, 42)), h('span', ...inlineNodes(x.title)), x.tag ? h('small.ag-tag', x.tag) : null)); }));
  return { nodes: [h('div.gm-bg', { 'aria-hidden': 'true' }), h('div.s-txt', spots)], paint };
}
/** Bilder mit Nachweis samt Foliennummern; dasselbe Bild auf mehreren Folien nur einmal (gleiche Regel wie in server.js) */
function imageSources(qs) {
  const found = new Map();
  const put = (img, title = '', credit = '', no) => {
    if (!img || (!title && !credit)) return;
    const key = JSON.stringify([img, title, credit]), x = found.get(key);
    if (!x) found.set(key, { ...(title ? { title } : {}), ...(credit ? { credit } : {}), slides: [no] });
    else if (!x.slides.includes(no)) x.slides.push(no);
  };
  qs.forEach((q, i) => {
    const no = slideNo(qs, i), imgs = [q.image, ...(q.optionImages || [])].filter(Boolean);
    // mehrere Bilder einer Frage: Nachweise sind mit „ / “ getrennt; passt die Anzahl, bekommt jedes Bild seinen eigenen Eintrag
    const cut = (v) => { const p = String(v || '').split(' / ').map((x) => x.trim()); return !v ? [] : p.length === imgs.length ? p : null; };
    const c = cut(q.credit), t = cut(q.creditTitle);
    const own = q.optionCredits; // Antwortbilder mit eigener Quelle: „credit“ gehört dann zum Fragebild
    if (own) { put(q.image || imgs.join(), q.creditTitle, q.credit, no); (q.optionImages || []).forEach((img, k) => put(img, own[k]?.title, own[k]?.credit, no)); }
    else if (imgs.length > 1 && c && t) imgs.forEach((img, k) => put(img, t[k], c[k], no));
    else put(imgs.join(), q.creditTitle, q.credit, no);
    put(q.image2, q.credit2Title, q.credit2, no);
    put(q.bg, q.bgCreditTitle, q.bgCredit, no);
  });
  return [...found.values()];
}
/** Lange Quellenlisten auf Folien verteilen: höchstens 15 Einträge und so viele Zeilen, dass die Schrift gut lesbar bleibt.
 *  Geschätzt wird mit dem sichtbaren Text in zwei Spalten (Foliennummern zählen pauschal, damit sie nichts verschieben). */
const SOURCES_MAX = 15, SOURCES_LINES = 44;
function splitSources(all) {
  const lines = (x) => {
    const shown = [x.title, x.credit, x.text, x.url && x.url.slice(0, 60)].filter(Boolean).join(' · ').replace(/\[([^\]\n]+)\]\([^\s)]+\)/g, '$1');
    return Math.ceil((shown.length + (x.slides ? 9 : 0)) / 48) + 0.4;
  };
  const pages = [];
  let used = 0;
  for (const x of all) {
    const n = lines(x);
    if (!pages.length || pages[pages.length - 1].length >= SOURCES_MAX || used + n > SOURCES_LINES) { pages.push([]); used = 0; }
    pages[pages.length - 1].push(x); used += n;
  }
  return pages;
}
const isSourcesSlide = (q) => q.type === 'content' && q.layout === 'sources';
/** Quellenfolien füllen: erst Bilder, dann eigene Quellen, durchgezählt. Mehrere Quellenfolien teilen sich die Liste. */
function fillSources(qs, own) {
  const slides = qs.filter(isSourcesSlide);
  if (!slides.length) return;
  const all = [...imageSources(qs), ...(own || [])].map((x, i) => ({ n: i + 1, ...x }));
  const pages = splitSources(all), per = Math.ceil(all.length / slides.length);
  slides.forEach((q, k) => {
    q.sources = pages.length < slides.length ? all.slice(k * per, (k + 1) * per)
      : k === slides.length - 1 ? pages.slice(k).flat() : pages[k];
  });
}
/** Folgefolien (srcPart) hinter der letzten Quellenfolie anlegen oder entfernen, je nach Länge der Liste; ändert qs selbst (gleiche Regel wie in server.js).
 *  Überschrift und Aussehen folgen der ersten Quellenfolie. */
function pageSources(qs, own) {
  const parts = new Map();
  for (let i = qs.length - 1; i >= 0; i--) if (isSourcesSlide(qs[i]) && qs[i].srcPart) { parts.set(qs[i].id, qs[i]); qs.splice(i, 1); }
  const main = qs.filter(isSourcesSlide);
  if (main.length) {
    const first = main[0], more = splitSources([...imageSources(qs), ...(own || [])]).length - main.length;
    let at = qs.indexOf(main[main.length - 1]) + 1;
    while (at < qs.length && qs[at].type !== 'content' && qs[at].type !== 'video' && (qs[at].during || qs[at].at != null)) at++;
    for (let k = 0; k < more; k++) {
      const id = `${first.id.slice(0, 20)}s${k + 2}`, q = parts.get(id) || { id, type: 'content', title: '', text: '', layout: 'sources', srcPart: true };
      for (const key of ['title', 'pinLight', 'bgLight', 'bgBlur', 'titleSize', 'textSize', 'valign', 'sec', 'lvl', 'bg', 'bgCredit', 'bgCreditTitle', 'bgStyle', 'bgOverlay']) {
        if (first[key] === undefined) delete q[key]; else q[key] = first[key];
      }
      qs.splice(at + k, 0, q);
    }
  }
  fillSources(qs, own);
}
/** Adresse einer Quelle, lesbar gekürzt (ohne https:// und www.) */
const shortUrl = (u) => { const s = u.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, ''); return s.length > 60 ? s.slice(0, 59) + '…' : s; };
/** Text einer Quelle: Bild mit Titel und Nachweis oder eigene Quelle mit Link */
function sourceNodes(x) {
  const link = x.url ? [h('a.credit-link', { href: x.url, target: '_blank', rel: 'noopener noreferrer', title: x.url, onclick: (e) => e.stopPropagation() }, shortUrl(x.url))] : [];
  const parts = [x.title, x.credit, x.text].filter(Boolean).map(creditNodes).concat(link.length ? [link] : []);
  return parts.flatMap((p, i) => (i ? [' · ', ...p] : p));
}
/** Nummerierte Quellen mit Foliennummern (Beamer, Geräte und Dialog im Editor) */
const sourcesList = (items) => h('ol.s-sources', items.map((x) => h('li', h('span.sr-n', String(x.n)),
  h('span.sr-t', ...sourceNodes(x), x.slides ? h('span.sr-s', `Diapositive ${x.slides.join(', ')}`) : null))));
/** Badge unten links auf der Bühne: Abschnitt der Folie q. Ohne Abschnitt kein Badge; sonst endet der Inhalt darüber.
 *  onLeave(el) = bevor ein altes Badge verschwindet (Beamer: weich ausblenden) */
function syncSecBadge(stage, inner, q, sections, onLeave) {
  const i = q && q.sec ? sections.findIndex((s) => s.id === q.sec) : -1;
  const s = sections[i];
  const key = s ? [i, s.title, s.color, s.tag].join('|') : '';
  let el = stage.querySelector(':scope > .sec-badge:not(.fade-off)');
  // Titel-, Kapitel- und Zitatfolien sind mittig gesetzt (teils mit randloser Fläche): dort bleibt der Inhalt stehen
  if (s && q.type === 'content' && agendaMap(q)) { el?.remove(); inner.classList.remove('has-sec'); return; } // Lernlandkarte: zeigt die Abschnitte selbst
  const free = s && q.type === 'content' && !q.valign && ['title', 'section', 'quote'].includes(slideLayout(q));
  inner.classList.toggle('has-sec', !!s && !free);
  if (el && el.dataset.key === key) return;
  if (el && onLeave) onLeave(el);
  if (!s) { if (el) el.remove(); return; }
  const fresh = h('div.sec-badge', { 'data-key': key, style: secColor(s), title: `Section ${i + 1} : ${plain(s.title)}` },
    h('span.sb-n', String(i + 1)), h('span.sb-t', ...inlineNodes(s.title)), s.tag ? h('span.sb-tag', s.tag) : null);
  if (el) el.replaceWith(fresh); else stage.append(fresh);
}
function setPortrait(slide, ratio) {
  if (!slide.querySelector(':scope > .s-img, :scope > .s-grid > .s-img')) return;
  if (!slide.querySelector('.s-h, .s-txt, .s-cap, .slide-empty')) {
    slide.classList.toggle('portrait-only', ratio < 1);
    return;
  }
  slide.classList.toggle('portrait', ratio < 1);
  slide.style.setProperty('--portrait-ar', String(ratio));
}

/** Lesezeit einer Frage in ms; an einem Video-Stopp mindestens 5 s */
const readMsOf = (q) => Math.max(q.at == null ? 0 : 5, q.readTime || 0) * 1000;
/** Lesezeit: Die Frage steht schon wie später da, die Antworten sind verdeckt (Klasse rd-on), an ihrer Stelle läuft dieser Timer
 *  im Material des Designs (style.css → „Countdown“). startsAt() = Ende der Lesezeit, each(s) je Sekunde, done() am Ende */
function readTimer(q, startsAt, { each, frame, done } = {}) {
  const num = h('span'), ring = h('div.s-timer.rd-timer', num);
  const el = h('div.rd', { role: 'timer' }, ring);
  const total = readMsOf(q) || 1;
  let raf = 0, end = 0, shown = 0, over = false;
  const stop = () => { over = true; cancelAnimationFrame(raf); clearTimeout(end); };
  const tick = () => {
    cancelAnimationFrame(raf); clearTimeout(end);
    if (over) return;
    const left = startsAt() - serverTime();
    if (left <= 0) { stop(); if (done) done(); return; }
    ring.style.setProperty('--f', Math.min(1, left / total).toFixed(4));
    const n = Math.ceil(left / 1000);
    if (n !== shown) {
      shown = n; num.textContent = n;
      if (!matchMedia('(prefers-reduced-motion: reduce)').matches) num.animate([{ transform: 'scale(1.22)' }, { transform: 'none' }], { duration: 320, easing: 'cubic-bezier(.16, 1, .3, 1)' });
      if (each) each(n);
    }
    if (frame) frame();
    raf = requestAnimationFrame(tick); end = setTimeout(tick, Math.min(250, left)); // verdeckte Fenster zeichnen nicht: Zeitgeber als Rückhalt
  };
  return { el, start: tick, stop };
}
/** Antworten nach der Lesezeit einblenden */
function answersIn(els) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  for (const x of els) x.animate([{ opacity: 0, translate: '0 14px' }, { opacity: 1, translate: '0 0' }], { duration: 420, easing: 'cubic-bezier(.16, 1, .3, 1)' });
}

/** Platz 1–4 der Figur eines Designs (data-spot), 0 = ohne Figur (etwa jede zweite Folie): je Folie verschieden, aber überall gleich (Beamer, Vorschau, Miniatur) */
const figureSpot = (q) => { let n = 7; for (const c of String(q.id || '') + q.type + plain(q.title)) n = (n * 31 + c.codePointAt(0)) >>> 0; return Math.max(0, (n ^ (n >>> 9)) % 8 - 3); };

/** Inhaltsfolie */
function slideView(q, { placeholder, zoomable, animate, stepped } = {}) {
  const L = slideLayout(q);
  const hasT = !!plain(q.title).trim(), hasX = !!plain(q.text).trim();
  // Schriftgröße des Texts aus dem Editor (fehlt = automatisch nach Textlänge) und senkrechte Ausrichtung
  const fs = TEXT_SIZES.find(([k]) => k === q.textSize);
  const lc = (t, a, b) => (fs ? '' : cls(lenClass(t, a, b)));
  const title = hasT ? rich('h2.s-h' + cls(lenClass(q.title, 50, 110)), q.title) : null;
  const text = hasX ? rich('div.s-txt' + lc(q.text, 260, 560), q.text, true) : null;
  const ph = (t) => (placeholder ? h('div.slide-empty', t) : null);
  // Gliederungsfolie: Themenliste anstelle des Texts – Aufbau wie „Text“ bzw. mit Bild wie „Text + Bild“
  const agenda = L === 'agenda';
  // Zweites Bild (image2): die Bildfläche des Layouts zeigt beide Bilder (.s-pics); „Bild + Bild“ baut auf „Bild“ auf
  const hasImg = !!(q.image || q.image2), two = !!(q.image && q.image2);
  const imgList = (phs) => [['image', 'credit', ' Image 1'], ['image2', 'credit2', ' Image 2']]
    .map(([k, c, label]) => (q[k] ? slideImg(q, zoomable, k, c) : phs ? h('div.s-img.s-img-ph', ph([icon('image'), label])) : null)).filter(Boolean);
  const picsBox = () => { const list = imgList(false); return list.length > 1 ? h('div.s-pics', ...list) : list[0] || null; };
  // Seitenverhältnis-Klasse der Bildspalte nur bei einem Bild (zwei Bilder ordnen sich selbst an)
  const aspOf = () => (q.image && !q.image2 ? aspectClass(IMG_ASPECT.get(mediaUrl(q.image)) || 1) : '');
  const base = L === 'sources' ? 'text.l-sources' : agenda ? (hasImg ? 'split' : 'text') + '.l-agenda' : L === 'duo' ? 'image.l-duo' : L === 'titelbild' ? 'title.l-titelbild' : L;
  const el = h('div.slide.l-' + base + (q.bg ? '.has-bg' + (q.bgStyle === 'dark' ? '.bg-dark' : '') : '') + (fs ? '.fs' : '') + (V_ALIGNS.some(([k]) => k === q.valign) ? '.va-' + q.valign : ''));
  el.dataset.spot = figureSpot(q);
  if (fs) el.style.setProperty('--fs', fs[2]);
  if (L === 'sources') {
    // Quellenfolie: Bildnachweise und eigene Quellen, ab neun Einträgen in zwei Spalten
    const items = q.sources || [];
    el.append(title || h('h2.s-h', 'Sources'), items.length ? h('div.s-txt' + (items.length > 8 ? '.many' : ''), sourcesList(items)) : ph('Pas encore de sources') || h('div.s-txt'));
  } else if (agenda) {
    const items = q.agenda || [], onMap = agendaMap(q) && mapAgenda(q);
    if (onMap) {
      el.className = 'slide l-agenda s-mapped gmx';
      el.append(...onMap.nodes, h('div.s-mhead.gm-name' + (q.mapHead === 'neutral' ? '.neutral' : ''), title || h('h2.s-h', 'Plan')));
      // Weg und Plätze hängen vom Design der Bühne ab: rechnen, sobald die Folie darin hängt (vor dem ersten Bild)
      if (typeof ResizeObserver === 'function') new ResizeObserver(() => onMap.paint(el)).observe(el); else requestAnimationFrame(() => onMap.paint(el));
    }
    const list = items.length ? h('div.s-txt' + (items.length > 6 ? '.many' : ''), agendaList(items)) : ph('Pas encore de sections – bouton “Plan”') || h('div.s-txt');
    const img = hasImg ? picsBox() : null;
    const asp = aspOf();
    if (!onMap) el.append(title || h('h2.s-h', 'Plan'), img ? h('div.s-grid' + (q.imageFirst ? '.img-first' : '') + (asp ? '.' + asp : ''), ...(q.imageFirst ? [img, list] : [list, img])) : list);
  } else if ((L === 'title' || L === 'titelbild') && two) {
    // Titelfolie mit zwei Bildern: Titel in einem eigenen Kasten in der Mitte, die Bilder links und rechts auf dem Hintergrund
    el.classList.add('title-pics');
    const [a, b] = imgList(false);
    a.classList.add('tp-a'); b.classList.add('tp-b');
    el.append(a, h('div.s-tbox' + (q.bg ? '.s-card' : ''), ...[title || (placeholder ? h('h2.s-h.slide-empty', 'Titre de la diapositive') : null), text].filter(Boolean)), b);
  } else if (L === 'titelbild') {
    // Titel + Bild: Querformat – Titelkasten breit über (Ausrichtung „Unten“: unter) dem Bild;
    // Hochformat – Titel neben dem Bild, das die volle Höhe nutzt (imageFirst: Bild links)
    el.classList.add('title-pics', 'tp-one');
    if (q.imageFirst) el.classList.add('img-first');
    const img = hasImg ? imgList(false)[0] : h('div.s-img.s-img-ph', ph([icon('image'), ' Ajouter une image']));
    const r = hasImg && IMG_ASPECT.get(mediaUrl(q.image || q.image2));
    if (r) tpAspect(el, r);
    el.append(h('div.s-tbox' + (q.bg ? '.s-card' : ''), ...[title || (placeholder ? h('h2.s-h.slide-empty', 'Titre de la diapositive') : null), text].filter(Boolean)), img);
  } else if (L === 'title' || L === 'section') {
    el.append(...[L === 'title' && hasImg ? picsBox() : null, title || (!hasX && !hasImg && placeholder ? h('h2.s-h.slide-empty', 'Titre de la diapositive') : null), text].filter(Boolean));
  } else if (L === 'text') {
    el.append(...[title, text || ph('Texte de la diapositive')].filter(Boolean));
  } else if (L === 'split') {
    const img = hasImg ? picsBox() : ph([icon('image'), ' Image']);
    const content = (q.imageFirst ? [img, text || ph('Texte de la diapositive')] : [text || ph('Texte de la diapositive'), img]).filter(Boolean);
    const asp = aspOf();
    el.append(...[title, h('div.s-grid' + (content.length < 2 ? (img ? '.img-only' : '.txt-only') : '') + (q.imageFirst ? '.img-first' : '') + (asp ? '.' + asp : ''), ...content)].filter(Boolean));
  } else if (L === 'duo') {
    // Bild + Bild: feste Reihenfolge, im Editor Platzhalter für ein fehlendes Bild; sonst füllt ein einzelnes Bild den Platz
    const list = imgList(placeholder);
    el.append(...[title, h('div.s-pics' + (list.length < 2 ? '.one' : ''), ...list), hasX ? rich('div.s-cap', q.text) : null].filter(Boolean));
  } else if (L === 'image') {
    if (!hasT && !two) el.classList.add('no-title');
    el.append(...[title, hasImg ? picsBox() : h('div.s-img', ph([icon('image'), ' Ajouter une image'])), hasX ? rich('div.s-cap', q.text) : null].filter(Boolean));
  } else if (L === 'quote') {
    el.append(rich('div.s-q' + lc(q.text, 120, 260), hasX ? q.text : (placeholder ? 'Citation …' : '')), hasT ? rich('div.s-by', q.title) : null);
  }
  // Mit Hintergrundbild: Titel + Text (bzw. Zitat + Quelle) liegen gemeinsam in einem Glas-Kasten
  const mapped = el.classList.contains('s-mapped');
  if (q.bg && !mapped && L !== 'split' && L !== 'image' && L !== 'duo' && !(agenda && hasImg) && !el.classList.contains('title-pics')) {
    const kids = [...el.children].filter((c) => !c.classList.contains('s-img') && !c.classList.contains('s-pics'));
    if (kids.length) { const card = h('div.s-card'); el.insertBefore(card, kids[0]); card.append(...kids); }
  }
  // Bildformat schon vor dem nächsten load-Ereignis aus dem Cache übernehmen
  if (hasImg && !two && !mapped && !el.classList.contains('title-pics')) {
    const ratio = IMG_ASPECT.get(mediaUrl(q.image || q.image2));
    if (ratio) setPortrait(el, ratio);
  }
  // Größe aus dem Editor; getrennte Wörter im Titel und zu langer Text: Schrift automatisch verkleinern
  if (!mapped) fitSlideText(el, el.querySelector('.s-h, .s-by'), el.querySelector('.s-txt, .s-q, .s-cap'), sizeOf(q.titleSize), sizeOf(q.textSize));
  else if (sizeOf(q.titleSize) !== 1) el.style.setProperty('--hk', sizeOf(q.titleSize));
  if (stepped) prepareReveals(el, q);
  else if (animate && q.listAnim !== false && L !== 'sources') { // Quellen: Bewegung würde die Schriftanpassung stören
    const items = el.querySelectorAll('li');
    if (items.length) { el.classList.add('list-anim'); items.forEach((li, i) => li.style.setProperty('--li', Math.min(i, 24))); }
  }
  return el;
}
/** Hintergrundbild einer Folie: füllt die ganze Bühne (unter dem Rand der Bühne), Bildnachweis klein unten rechts */
function slideBg(q) {
  const bg = h('div.s-bg' + (q.bgStyle === 'dark' ? '.bg-dark' : ''), { style: { backgroundImage: `url("${mediaUrl(q.bg)}")` } },
    q.bgCredit || q.bgCreditTitle ? h('small.s-bg-credit', creditLine(q.bgCreditTitle, q.bgCredit)) : null);
  applyBgOverlay(bg, q.bgOverlay);
  return bg;
}
/** Folientext in Schritte teilen. Mit Liste: items = Punkte, texts = zusammenhängender Text davor, dazwischen oder danach.
 *  Ohne Liste: paras = Absätze (Zwischenüberschrift gehört zum folgenden Absatz, Zitatzeilen gehören zusammen).
 *  Liest die Zeilen nach denselben Regeln wie richBlock; die Elemente dazu liefert textStepNodes. */
function textSteps(text) {
  let items = 0, texts = 0, paras = 0, inList = false, inText = false, inPara = false, prev = '';
  for (const line of blockLines(text)) {
    if (parseListLine(line)) { items++; inList = true; inText = false; }
    else if (!line.trim()) inList = inPara = false;
    else if (!(inList && /^[ \t]/.test(line))) { // sonst: Folgezeile des Punkts
      if (!inText) texts++;
      inText = true; inList = false;
      const kind = /^#{1,3}\s+/.test(line) ? 'H3' : line[0] === '>' ? 'BLOCKQUOTE' : 'P';
      if (!(kind === 'P' && inPara) && newPara(prev, kind)) paras++;
      inPara = kind === 'P'; prev = kind;
    }
  }
  return items ? { items, texts, paras: 0 } : { items, texts: 0, paras };
}
/** Beginnt zwischen zwei Elementen des Folientexts ein neuer Absatz-Schritt? */
const newPara = (prev, kind) => prev !== 'H3' && !(prev === 'BLOCKQUOTE' && kind === prev);
/** Elemente je Schritt, in Lesereihenfolge (Gegenstück zu textSteps); byPara = Text ohne Liste Absatz für Absatz */
function textStepNodes(target, byPara) {
  const groups = [];
  let run = null;
  for (const el of (target.querySelector(':scope > .rich') || target).children) {
    if (el.matches('ul, ol')) { run = null; groups.push(...[...el.querySelectorAll('li')].map(li => [li])); }
    else if (run && !(byPara && newPara(run[run.length - 1].tagName, el.tagName))) run.push(el);
    else groups.push(run = [el]);
  }
  return groups;
}
/** Ein Ablauf für Editor, Navigation, Bühne und Mobilgeräte. Nur sichtbare Layout-Felder zählen. */
function revealPlan(q) {
  if (!q || q.type !== 'content') return { parts: [], steps: 0 };
  const slide = q.frontSlots ? { ...q, image: q.frontSlots.includes('image'), image2: q.frontSlots.includes('image2') } : q;
  const layout = slideLayout(slide), agenda = layout === 'agenda', quote = layout === 'quote', sources = layout === 'sources';
  const caption = ['image', 'duo'].includes(layout);
  const fields = [];
  if (agenda || sources || plain(q.title).trim()) fields.push({ key: 'title', label: quote ? 'Source' : 'Titre' });
  if (sources) { if (q.sources?.length) fields.push({ key: 'text', items: 0, texts: 0, paras: 0, label: 'Sources' }); }
  else if (agenda ? q.agenda?.length : plain(q.text).trim()) {
    const { items, texts, paras } = agenda ? { items: q.agenda.length, texts: 0, paras: 0 } : !caption && !quote ? textSteps(q.text) : { items: 0, texts: 0, paras: 0 };
    fields.push({ key: 'text', items, texts, paras, label: agenda ? 'Thèmes' : quote ? 'Citation' : caption ? 'Légende de l’image' : !items ? 'Texte' : texts ? 'Texte avec liste' : 'Liste' });
  }
  if (!['section', 'text', 'quote', 'sources'].includes(layout) && !agendaMap(q)) { // Lernlandkarte: nur Überschrift und Themen
    if (slide.image) fields.push({ key: 'image', label: slide.image2 ? 'Image 1' : 'Image' });
    if (slide.image2) fields.push({ key: 'image2', label: 'Image 2' });
  }
  const order = Array.isArray(q.reveal) ? [...new Set(q.reveal)] : [];
  // Einzeln: Listen standardmäßig (listAnim: false schaltet es ab), Absätze nur auf Wunsch (paraAnim: true)
  const each = f => (f.items ? q.listAnim !== false : f.paras > 1 && q.paraAnim === true);
  if (fields.some(each) && !order.includes('text')) order.push('text');
  let steps = 0;
  const parts = fields.sort((a, b) => order.indexOf(a.key) - order.indexOf(b.key));
  for (const part of parts) {
    part.each = each(part);
    part.count = order.includes(part.key) ? (part.each ? part.items + part.texts + part.paras : 1) : 0;
    part.start = steps + 1;
    steps += part.count;
  }
  return { parts, steps };
}
const revealSteps = q => revealPlan(q).steps;

function prepareReveals(root, q) {
  const images = root.querySelectorAll('.s-img:not(.s-img-ph), .q-img-wrap');
  const targets = {
    title: root.querySelector('.s-h, .s-by, h2, .by, .q-title'),
    text: root.querySelector('.s-txt, .s-q, .s-cap, .slide-text, blockquote'),
    image: images[0], image2: images[q.image ? 1 : 0]
  };
  for (const part of revealPlan(q).parts) {
    const target = targets[part.key];
    if (!part.count || !target) continue;
    // Punkt für Punkt: Der erste Schritt zeigt den Kasten mit dem Text vor der Liste (ohne Text: mit dem ersten Punkt),
    // danach folgen einzeln die Punkte und der Text unter der Liste. Absatz für Absatz: Kasten mit dem ersten Absatz, dann die übrigen
    const groups = part.each ? [[target], ...textStepNodes(target, !!part.paras).slice(1)] : [[target]];
    groups.forEach((nodes, i) => nodes.forEach(node => { node.dataset.revealStep = part.start + i; }));
  }
  // Glas- oder Titelkasten, dessen Inhalt komplett wartet: erscheint mit dem ersten Element statt vorher leer
  root.querySelectorAll('.s-card, .s-tbox').forEach(box => {
    const kids = [...box.children];
    if (!kids.length || kids.some(kid => !kid.dataset.revealStep)) return;
    const first = kids.reduce((a, b) => (+b.dataset.revealStep < +a.dataset.revealStep ? b : a));
    box.dataset.revealStep = first.dataset.revealStep;
    delete first.dataset.revealStep;
  });
  showReveals(root, 0);
}
function showReveals(root, step) {
  root.querySelectorAll('[data-reveal-step]').forEach(node => {
    const waiting = +node.dataset.revealStep > step;
    node.classList.toggle('reveal-wait', waiting);
    node.toggleAttribute('inert', waiting);
  });
}
/** Figurenwahl als Bilderliste (Namenseingabe und „Avatar wechseln“); zuletzt gewählte Figur ist vorausgewählt.
 *  team: Teamspiel – keine Farbwahl (die Figur bekommt die Teamfarbe); team.tint = Farbe des eigenen Teams, falls schon bekannt
 *  emoji: 2D-Sitzung – Emoji-Figuren statt der 3D-Figuren (eigener Speicherplatz, beides bleibt gemerkt)
 *  onPick(figur): bei jeder Änderung und einmal am Anfang, z. B. für eine große Vorschau */
function avatarChooser(current, team = null, emoji = false, onPick = null) {
  const ok = emoji ? isEmojiAva : isFigure, f = emoji ? 'e' : 'c', names = emoji ? EMOJI_NAMES : AVATAR_NAMES;
  let sel = ok(current) ? { ...current } : null;
  if (!ok(sel)) sel = emoji ? randomEmojiAva() : randomAvatar();
  const shown = () => (team && team.tint != null ? team.tint : sel.t); // Vorschau-Farbe der Bilder
  const label = h('span.ava-name', { 'aria-live': 'polite' });
  const opts = names.map((n, i) => h('button.ava-opt', { type: 'button', title: n, 'aria-label': n, onclick: () => { sel[f] = i; draw(); vibrate(10); } }, avatarPic({ [f]: i, t: sel.t })));
  const tints = AVATAR_TINTS.map((col, t) => h('button', { type: 'button', style: { '--c': col }, 'aria-label': 'Couleur ' + AVATAR_TINT_NAMES[t], onclick: () => { sel.t = t; draw(); vibrate(10); } }));
  function draw() {
    opts.forEach((b, i) => {
      b.setAttribute('aria-pressed', String(i === sel[f]));
      if (emoji) b.firstChild.style.setProperty('--c', AVATAR_TINTS[shown()]); else b.firstChild.style.setProperty('--ax', shown());
    });
    tints.forEach((b, t) => b.setAttribute('aria-pressed', String(t === sel.t)));
    label.textContent = names[sel[f]];
    onPick?.({ [f]: sel[f], t: shown() });
  }
  draw();
  const el = h('div.ava-choose',
    h('h2', 'Choisissez votre avatar'),
    h('div.ava-grid', { role: 'group', 'aria-label': 'Avatar' }, opts),
    h('div.ava-foot', label, team
      ? h('span.ava-team', icon('shirt'), team.tint != null ? ' Couleur de votre équipe' : ' Votre équipe vous donne votre couleur')
      : h('div.ava-tints', { role: 'group', 'aria-label': 'Couleur' }, tints)));
  return { el, get value() { return { [f]: sel[f], t: sel.t }; } };
}

/** Verspielte Animationen der Minispiele, gemeinsam für Beamer und Geräte. Die Bewegungen stehen in style.css (Block „Minispiele · Bewegung“).
 *  Wer weniger Bewegung eingestellt hat, sieht dieselben Inhalte ohne Animation. */
const ArcadeFx = (() => {
  const icons = { puzzle: '🧩', math: '🔢', flash: '⚡', hop: '☁️', dive: '🫧', orbit: '🚀', signal: '🚦', ochs: '🐂', shell: '🎩', order: '📣', lava: '🌋', pizza: '🍕', tug: '💪', boat: '🐲', balloon: '🎈' };
  const COLORS = ['#ffe56b', '#82ffdb', '#ff8fb4', '#8fb7ff', '#ffb35c', '#c7a4ff'];
  /** Wort aus einzeln hüpfenden Buchstaben; vorgelesen wird es am Stück */
  const letters = (text) => h('strong.fx-word', { 'aria-label': text }, [...text].map((c, i) => h('span', { 'aria-hidden': 'true', style: { '--i': i } }, c)));
  /** Ansage „Minispiel“ als Overlay: Die Folie bzw. Frage bleibt darunter sichtbar, Banner und Symbol des Spiels springen herein.
   *  Nach `ms` haben Farbkreise aus dem Symbol alles verdeckt, dann öffnet reveal() an derselben Stelle den Blick auf das Spiel. */
  function sign(root, kind, ms) {
    const icon = icons[kind] || '🎮', bits = 16;
    const el = h('section.arcade-surprise', { style: { '--end': Math.round(ms) + 'ms' } },
      h('div.fx-veil', { 'aria-hidden': 'true' }, h('i')),
      h('div.fx-rain', { 'aria-hidden': 'true' }, Array.from({ length: bits }, (_, i) => {
        const a = (i / bits) * Math.PI * 2 + (i % 3) * .12, d = i % 2 ? 1 : .76; // zwei Ringe um das Symbol, bis an den Rand
        return h('i', { style: { '--i': i, '--x': (Math.cos(a) * d * 45).toFixed(1) + 'vw', '--y': (Math.sin(a) * d * 44).toFixed(1) + 'vh', fontSize: 5 + (i * 5) % 6 + 'vmin' } }, i % 3 ? icon : '⭐');
      })),
      h('div.fx-band', h('i'), h('i'), h('div', letters('Mini-jeu'))),
      h('div.fx-cover', { 'aria-hidden': 'true' }), h('div.fx-cover', { 'aria-hidden': 'true' }), h('div.fx-cover', { 'aria-hidden': 'true' }),
      h('div.fx-orb', { 'aria-hidden': 'true' }, h('i'), h('i'), h('span', icon)));
    root.classList.add('announcing');
    root.append(el);
    return el;
  }
  /** Ansage vorbei: Das Spiel darunter wird sichtbar, der Kreis öffnet sich */
  function reveal(el) {
    if (!el || el.classList.contains('out')) return;
    el.parentElement?.classList.remove('announcing');
    leave(el, 700);
  }
  /** Blendet ein Element verspielt aus und entfernt es dann */
  function leave(el, ms = 420) {
    if (!el || el.classList.contains('out')) return;
    if (prefersReducedMotion()) { el.remove(); return; }
    el.classList.add('out');
    setTimeout(() => el.remove(), ms);
  }
  /** Zahl des Countdowns bzw. „Los!“ mit Druckwelle und wegfliegenden Sternen */
  function digit(text, go = false) {
    return h('div.fx-digit' + (go ? '.go' : ''), { style: { '--c': go ? '#82ffdb' : COLORS[{ 3: 2, 2: 4, 1: 0 }[text] ?? 3] } },
      h('i.fx-ring'), h('i.fx-ring'),
      Array.from({ length: 10 }, (_, i) => h('i.fx-spark', { 'aria-hidden': 'true', style: { '--a': i * 36 + 'deg' } }, '★')),
      h('strong', text));
  }
  /** 3 · 2 · 1 · Los! über dem Spielfeld eines Geräts. g.start wird erst fest, wenn der Host startet */
  function countdown(root, g) {
    const box = h('div.fx-count', { 'aria-hidden': 'true' });
    let shown = '';
    (function step() {
      if (!root.isConnected) return;
      const t = serverTime() - g.start;
      if (t > 550) { box.remove(); return; }
      const text = t < -3000 ? '' : t < 0 ? String(Math.ceil(-t / 1000)) : 'Partez !';
      if (text !== shown) {
        if (!shown) root.append(box);
        shown = text;
        box.classList.toggle('go', t >= 0);
        box.replaceChildren(digit(text, t >= 0));
        vibrate(t < 0 ? 12 : [20, 30, 40]);
      }
      requestAnimationFrame(step);
    })();
  }
  /** Sterne und Punkte sprühen aus einem Element, z. B. nach einem Treffer */
  function burst(el, { count = 14, reach = 90, chars = ['★', '●', '✦'] } = {}) {
    if (prefersReducedMotion() || !el?.isConnected || !el.animate) return;
    const r = el.getBoundingClientRect();
    if (!r.width) return;
    const layer = h('div.fx-burst', { 'aria-hidden': 'true', style: { left: r.left + r.width / 2 + 'px', top: r.top + r.height / 2 + 'px' } });
    document.body.append(layer);
    for (let i = 0; i < count; i++) {
      const bit = h('i', { style: { color: COLORS[i % COLORS.length], fontSize: 13 + (i * 7) % 15 + 'px' } }, chars[i % chars.length]);
      const a = (i / count) * Math.PI * 2 + Math.random() * .5, d = reach * (.65 + Math.random() * .7), x = Math.cos(a) * (d + r.width * .3), y = Math.sin(a) * d;
      layer.append(bit);
      bit.animate([{ transform: 'translate(-50%,-50%) scale(.3)', opacity: 1 },
        { transform: `translate(calc(-50% + ${x}px),calc(-50% + ${y}px)) scale(1.1) rotate(${200 - i * 40}deg)`, opacity: 1, offset: .6 },
        { transform: `translate(calc(-50% + ${x * 1.1}px),calc(-50% + ${y + 50}px)) scale(.2) rotate(${300 - i * 60}deg)`, opacity: 0 }],
      { duration: 620 + Math.random() * 260, easing: 'cubic-bezier(.15,.7,.4,1)', fill: 'forwards' });
    }
    setTimeout(() => layer.remove(), 950);
  }
  /** Startkarte am Gerät, während der Beamer die Anleitung zeigt: Spiel, eigenes Schild, Team und eine kleine Leinwand.
   *  Mit Startnummer verschwindet sie zum Countdown, wer nur zuschaut, behält sie. */
  function intro(root, g, me, title) {
    const team = g.team == null ? null : TEAMS[g.team], plays = !!g.no, end = () => g.start - ArcadeRules.countdown, from = serverTime();
    if (plays && from >= end()) return;
    const bar = h('i'), icon = icons[g.kind] || '🎮';
    const card = h('div.fx-intro' + (team ? '.team' : '') + (plays ? '' : '.idle'), h('div.fx-card',
      h('div.fx-game', h('span.fx-badge', { 'aria-hidden': 'true' }, icon), letters(title)),
      plays ? h('div.fx-me', h('b', '#' + g.no), avatarPic(isAvatar(me.avatar) ? me.avatar : nameAvatar(me.name), '.avatar'), h('span', me.name)) : null,
      team ? h('div.fx-team', h('span', { 'aria-hidden': 'true' }, team.icon), h('b', 'Équipe ' + team.name), ArcadeRules.isTeam(g.kind) ? h('p', 'Levez votre appareil et cherchez les autres de la même couleur.') : null) : null,
      h('div.fx-watch', h('div.fx-tv', { 'aria-hidden': 'true' }, h('span', icon)), h('span.fx-eyes', { 'aria-hidden': 'true' }, '👀'),
        h('strong', plays ? 'Regardez les instructions sur le grand écran' : 'Regarder le grand écran')),
      plays ? h('div.fx-bar' + (g.wait ? '.wait' : ''), { role: 'presentation' }, bar) : null));
    root.append(card);
    if (!plays) return;
    (function step() {
      if (!card.isConnected) return;
      const now = serverTime();
      if (now >= end()) return leave(card, 320);
      if (!g.wait) { bar.parentElement.classList.remove('wait'); bar.style.transform = 'scaleX(' + Math.min(1, (now - from) / (end() - from)) + ')'; }
      requestAnimationFrame(step);
    })();
  }
  return { icons, sign, reveal, leave, digit, countdown, intro, burst };
})();

/** Vollbild der ganzen Seite, beim Host und bei den Teilnehmenden. Browser erlauben den Start nur direkt nach einem Tipp oder
 *  Klick; wo es nicht geht (z. B. iPhone, eingebettet ohne Erlaubnis), ist can() falsch und die Knöpfe entfallen. */
const Full = {
  can: () => !!(document.fullscreenEnabled || document.webkitFullscreenEnabled),
  on: () => (document.fullscreenElement || document.webkitFullscreenElement) === document.documentElement,
  set(want) {
    if (!Full.can() || want === Full.on()) return;
    const d = document, el = d.documentElement;
    try { Promise.resolve(want ? (el.requestFullscreen || el.webkitRequestFullscreen).call(el) : (d.exitFullscreen || d.webkitExitFullscreen).call(d)).catch(() => {}); } catch { /* bleibt, wie es ist */ }
  },
  toggle: () => Full.set(!Full.on()),
  /** Knopf nur mit Symbol; zeigt immer, was der nächste Klick tut */
  btn(cls = '.btn.icon', key = '') {
    if (!Full.can()) return null;
    const b = h('button' + cls + '.fs-btn', { type: 'button', onclick: () => Full.toggle() });
    b.draw = () => {
      b.title = (Full.on() ? 'Quitter le plein écran' : 'Passer en plein écran') + key;
      b.setAttribute('aria-label', b.title);
      b.replaceChildren(icon(Full.on() ? 'fullscreen-exit' : 'fullscreen'));
    };
    b.draw();
    return b;
  },
};
for (const e of ['fullscreenchange', 'webkitfullscreenchange']) document.addEventListener(e, () => document.querySelectorAll('.fs-btn').forEach((b) => b.draw?.()));
