/* QuizE – schlichte Lernlandkarten der Gliederung („Schlicht“, shared.js → mapAgenda): Landschaft und Weg als SVG über dem echten Folienhintergrund.
 * Alle Designs haben dieselbe Einteilung (Weg aus map-routes.js, Start unten links, Ziel mit Fahne), gezeichnet im Material des Designs (PENS).
 * Die Farben stehen in style.css („Schlichte Karten“): --m1 … --m5 Hügel von hinten nach vorn, --b1 … --b5 Bäume darauf, --ml Linien, --mw Weg, --mr Rand, --mp Zeichnung darauf, --mo2 zweite Farbe. */
'use strict';

const PlainMaps = (() => {
  const W = 1920, H = 1080, f1 = (n) => Math.round(n * 10) / 10;
  let seed = 1;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const line = (p, close) => 'M' + p.map(([x, y]) => f1(x) + ' ' + f1(y)).join('L') + (close ? 'Z' : '');
  const P = (d, cls, more = '') => `<path d="${d}" class="${cls}"${more}/>`;
  // ---- Formen als Punktlisten, damit jedes Design sie umzeichnen kann (wackelig, gestickt, Pixel …)
  const circle = (x, y, r, ry = r, n = 30) => Array.from({ length: n }, (_, i) => [x + r * Math.cos(i / n * 6.2832), y + ry * Math.sin(i / n * 6.2832)]);
  const box = (x, y, w, h) => [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];
  const jag = (p, step) => p.flatMap((a, i) => { const b = p[(i + 1) % p.length], n = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / step)); return Array.from({ length: n }, (_, k) => [a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n]); });
  const shake = (p, by) => p.map(([x, y]) => [x + (rnd() - .5) * by, y + (rnd() - .5) * by]);
  /** Fläche auf ein Raster gebracht (PixelArt): Zeile für Zeile, was innen liegt */
  const grid = (p, g = 8) => { let d = ''; const ys = p.map((q) => q[1]), y0 = Math.max(0, Math.floor(Math.min(...ys) / g) * g), y1 = Math.min(H, Math.max(...ys));
    for (let y = y0; y < y1; y += g) { const c = y + g / 2, xs = []; p.forEach((a, i) => { const b = p[(i + 1) % p.length]; if ((a[1] > c) !== (b[1] > c)) xs.push(a[0] + (c - a[1]) / (b[1] - a[1]) * (b[0] - a[0])); }); xs.sort((a, b) => a - b);
      for (let i = 0; i + 1 < xs.length; i += 2) { const a = Math.round(xs[i] / g) * g, b = Math.round(xs[i + 1] / g) * g; if (b > a) d += `M${a} ${y}h${b - a}v${g}h${a - b}z`; } }
    return d; };

  // ---- Stifte: S(Punkte, Klasse) zeichnet eine Form im Material des Designs
  const flat = (p, c) => P(line(p, 1), c);
  const PENS = {
    flat: { S: flat },
    line: { S: (p, c) => P(line(p, 1), c + ' ln') }, // feine Linie, fast ohne Fläche
    ink: { S: (p, c) => (/^m/.test(c) ? '' : P(line(p.map(([x, y]) => [x + 6, y + 7]), 1), 'ink')) + P(line(p, 1), c + ' out') }, // Comic: Kontur und harter Schatten
    chalk: { S: (p, c) => { const j = jag(p, 26); return P(line(j, 1), c + ' no') + P(line(shake(j, 5), 1), 'ln') + P(line(shake(j, 7), 1), 'ln thin'); } },
    pen: { S: (p, c) => { const j = jag(p, 34); return P(line(j, 1), c + ' no') + P(line(shake(j, 5), 1), 'ln'); } },
    felt: { S: (p, c) => P(line(p.map(([x, y]) => [x + 2, y + 6]), 1), 'sh') + P(line(p, 1), c) + P(line(p, 1), 'st') }, // Filz: Schatten und Naht
    cut: { S: (p, c) => P(line(p.map(([x, y]) => [x + 3, y + 5]), 1), 'sh') + P(line(p, 1), c + ' cut') }, // aufgeklebtes Papier
    pixel: { px: 1, S: (p, c) => P(grid(p), c) },
  };

  // ---- Motive; l = Ebene (1 hinten … 5 vorn)
  const ridge = (y, amp, len, ph) => (x) => y + amp * Math.sin(x / len + ph) + amp * .45 * Math.sin(x / len * 2.3 + ph * 1.7);
  const kit = (S, o) => ({
    hill: (y, amp, len, ph, l) => { const p = [], at = ridge(y, amp, len, ph); for (let x = -60; x <= W + 60; x += o.geo ? 60 : 24) p.push([x, at(x)]); if (o.sheet) return P(line(p.filter(([x]) => x > 100 && x < W - 100)), 'ho'); return S([...p, [W + 60, H + 60], [-60, H + 60]], 'm' + l); },
    fir: (x, y, s, l) => S(box(x - 6 * s, y - 14 * s, 12 * s, 22 * s), 'bt') + S([[x, y - 112 * s], [x + 46 * s, y - 8 * s], [x - 46 * s, y - 8 * s]], 'b' + l) + (o.geo ? '' : S([[x, y - 124 * s], [x + 34 * s, y - 58 * s], [x - 34 * s, y - 58 * s]], 'b' + l)),
    oak: (x, y, s, l) => S(box(x - 6 * s, y - 44 * s, 12 * s, 52 * s), 'bt') + S(circle(x, y - 72 * s, 40 * s), 'b' + l),
    // Der Fuß endet am Hügel davor (at), sonst scheint er bei Kreide und Stift durch
    peak: (x, y, w, h, l, at) => S(jag([[x - w, y], [x, y - h], [x + w, y]], 20).map(([a, b]) => [a, Math.min(b, at(a) + 4)]), 'm' + l) + (o.facet ? S([[x, y - h], [x + w, y], [x + w * .12, y]], 'fa') : '') + S([[x, y - h], [x + w * .3, y - h * .7], [x + w * .12, y - h * .76], [x - w * .04, y - h * .64], [x - w * .15, y - h * .75], [x - w * .3, y - h * .7]], 'sn'),
    house: (x, y, s, l) => S(box(x - 38 * s, y - 54 * s, 76 * s, 56 * s), 'hw') + S([[x - 52 * s, y - 52 * s], [x, y - 102 * s], [x + 52 * s, y - 52 * s]], 'b' + l) + S(box(x - 11 * s, y - 32 * s, 22 * s, 34 * s), 'hd'),
    cloud: (x, y, s) => S([...circle(x - 46 * s, y, 26 * s, 24 * s).slice(7, 24), ...circle(x - 8 * s, y - 20 * s, 38 * s, 36 * s).slice(16, 27), ...circle(x + 42 * s, y - 4 * s, 30 * s, 28 * s).slice(19, 30), ...circle(x + 42 * s, y - 4 * s, 30 * s, 28 * s).slice(0, 8)], 'cl'),
    lake: (x, y, w, h) => S(circle(x, y, w, h), 'wa') + S(box(x - w * .5, y - h * .2, w * .55, Math.max(5, h * .1)), 'wl') + S(box(x - w * .1, y + h * .25, w * .5, Math.max(5, h * .1)), 'wl'),
    sun: (x, y, r) => S(circle(x, y, r), 'su'),
    flag: (x, y, s) => S(box(x - 5 * s, y - 132 * s, 10 * s, 138 * s), 'fp') + S([[x + 5 * s, y - 130 * s], [x + 88 * s, y - 130 * s], [x + 66 * s, y - 100 * s], [x + 88 * s, y - 70 * s], [x + 5 * s, y - 70 * s]], 'fl'),
  });
  /** Bis 5 Orte: Berge und Hügel über dem Weg, Dorf und Wald dahinter, See und Bäume davor */
  const NEAR = [345, 32, 260, .4], FAR = [168, 14, 260, .4];
  const near = (K, o, at = ridge(...NEAR)) => (o.sun === false ? '' : K.sun(1745, 118, 58)) + (o.clouds === false ? '' : K.cloud(190, 150, 1.25) + K.cloud(1500, 205, .9)) + K.peak(395, 440, 235, 265, 1, at) + K.peak(620, 445, 170, 170, 1, at) + K.peak(1345, 440, 215, 225, 1, at)
    + K.hill(...NEAR, 2) + K.hill(470, 26, 210, 2.2, 3) + K.fir(95, 470, .9, 3) + K.fir(182, 486, .7, 3) + K.house(790, 492, .95, 3) + K.house(905, 500, .75, 3) + K.oak(1010, 505, .8, 3) + K.fir(1495, 480, .8, 3) + K.fir(1578, 492, 1, 3) + K.oak(1682, 478, .8, 3)
    + K.hill(745, 20, 300, 1, 4) + K.lake(1130, 965, 215, 46) + K.oak(110, 925, 1.1, 4) + K.oak(222, 958, .85, 4) + K.fir(640, 972, .95, 4) + K.fir(725, 990, .72, 4) + K.fir(1690, 945, 1.1, 4) + K.fir(1795, 965, .85, 4) + (o.front === false ? '' : K.hill(1025, 14, 240, .5, 5)) + K.flag(1800, 500, 1);
  /** Bis 12 Orte: unten See und Wiese, in der Mitte Dorf und Wald, oben Berge und Ziel; Motive nur am Rand, wo keine Schilder liegen */
  const far = (K, o, at = ridge(...FAR)) => (o.clouds === false ? '' : K.cloud(130, 80, .8)) + (o.sun === false ? '' : K.sun(1455, 66, 36)) + K.peak(345, 205, 160, 130, 1, at) + K.peak(500, 208, 110, 84, 1, at) + K.peak(1610, 208, 150, 118, 1, at)
    + K.hill(...FAR, 2) + K.fir(70, 330, .8, 2) + K.fir(145, 350, .62, 2) + K.fir(1862, 372, .85, 2) + K.hill(440, 18, 330, .9, 3) + K.house(1800, 560, .9, 3) + K.oak(1878, 590, .62, 3) + K.oak(82, 600, .95, 3) + K.oak(166, 636, .66, 3)
    + K.hill(725, 18, 300, 2.7, 4) + K.lake(118, 905, 98, 34) + K.fir(1800, 880, .95, 4) + K.fir(1870, 900, .7, 4) + (o.front === false ? '' : K.hill(1040, 10, 260, .5, 5)) + K.flag(1792, 236, .92);

  /** Dieselben Motive auf dem Pergament („Legende“): alles mindestens 90 Punkte vom Bildrand, damit nichts auf der ausgefransten Kante liegt */
  const nearSheet = (K, at = ridge(...NEAR)) => K.sun(1735, 150, 54) + K.cloud(215, 160, 1.2) + K.cloud(1500, 205, .9) + K.peak(395, 440, 235, 265, 1, at) + K.peak(620, 445, 170, 170, 1, at) + K.peak(1345, 440, 215, 225, 1, at)
    + K.hill(...NEAR, 2) + K.hill(470, 26, 210, 2.2, 3) + K.fir(155, 470, .9, 3) + K.fir(232, 486, .7, 3) + K.house(790, 492, .95, 3) + K.house(905, 500, .75, 3) + K.oak(1010, 505, .8, 3) + K.fir(1475, 480, .8, 3) + K.fir(1558, 492, 1, 3) + K.oak(1648, 478, .8, 3)
    + K.hill(745, 20, 300, 1, 4) + K.lake(1130, 945, 215, 46) + K.oak(160, 925, 1.1, 4) + K.oak(268, 955, .85, 4) + K.fir(590, 965, .95, 4) + K.fir(675, 980, .72, 4) + K.fir(1665, 940, 1.1, 4) + K.fir(1765, 960, .85, 4) + K.flag(1718, 498, 1);
  const farSheet = (K, at = ridge(...FAR)) => K.cloud(180, 138, .8) + K.sun(1375, 132, 36) + K.peak(365, 205, 160, 118, 1, at) + K.peak(520, 208, 110, 80, 1, at) + K.peak(1550, 208, 145, 112, 1, at)
    + K.hill(...FAR, 2) + K.fir(145, 335, .8, 2) + K.fir(210, 355, .62, 2) + K.fir(1762, 405, .85, 2) + K.hill(440, 18, 330, .9, 3) + K.house(1757, 565, .9, 3)
    + K.hill(725, 18, 300, 2.7, 4) + K.oak(150, 712, .9, 3) + K.oak(218, 738, .62, 3) + K.lake(220, 930, 98, 34) + K.fir(1760, 900, .95, 4) + K.fir(1690, 928, .7, 4) + K.flag(1722, 232, .92);

  // ---- Weg: gleiche Linie wie auf den gemalten Karten
  const quad = (a, c, b, n = 20) => Array.from({ length: n }, (_, i) => { const t = (i + 1) / n, u = 1 - t; return [0, 1].map((k) => u * u * a[k] + 2 * u * t * c[k] + t * t * b[k]); });
  const track = (R, edge, sheet) => { const e = R.path[R.path.length - 1], p = R.far ? [[285, R.path[0][1] - 3], ...R.path, ...(sheet ? quad(e, [1660, e[1] + 1], [1690, e[1] - 48]) : quad(e, [e[0] + 117, e[1] + 3], [1752, e[1] - 59]))] : [...R.path, ...quad(e, [1790, e[1] - 26], [1980, e[1] - 34])]; return edge ? p.filter(([x]) => x > edge && x < W - edge) : p; };
  /** Punkte im festen Abstand auf dem Weg: [x, y, Richtung] */
  const walk = (p, step, from = step / 2) => { const out = []; let left = from; for (let i = 1; i < p.length; i++) { const [a, b] = p[i - 1], dx = p[i][0] - a, dy = p[i][1] - b, n = Math.hypot(dx, dy) || 1; let at = left; for (; at <= n; at += step) out.push([a + dx * at / n, b + dy * at / n, Math.atan2(dy, dx)]); left = at - n; } return out; };
  /** Punkt neben dem Weg: u in Laufrichtung, v quer dazu */
  const by = ([x, y, a], u, v) => [x + u * Math.cos(a) - v * Math.sin(a), y + u * Math.sin(a) + v * Math.cos(a)];
  const side = (p, v, step = 14) => line(walk(p, step, 1).map((q) => by(q, 0, v)));
  const run = (d, cls, w, dash, more = '') => P(d, cls, ` stroke-width="${f1(w)}"${dash ? ` stroke-dasharray="${dash}"` : ''}${more}`);
  const butt = ' style="stroke-linecap:butt"';
  const wobble = (p, v, much, step = 30) => line(shake(walk(p, step, 1).map((q) => by(q, 0, v)), much));
  const dots = (p, step, r) => P(walk(p, step).map((q) => line(circle(q[0], q[1], r, r, 18), 1)).join(''), 'fp1');
  /** Je Design ein Weg aus dessen Material, immer ruhig: ein Band und höchstens ein Detail Ton in Ton, damit die Schilder im Vordergrund stehen.
   * p = Punkte, w = Breite, d = Linie. wr Rand, wf Belag, wp Zeichnung, wo zweite Farbe, f… = gefüllt */
  const WAYS = {
    // Straße mit Mittelstreifen
    '': (p, w, d) => run(d, 'wr', w * .9) + run(d, 'wf', w * .8) + run(d, 'wp', w * .05, `${f1(w * .3)} ${f1(w * .5)}`),
    // Linienplan: schlanke, glatte Linie
    klar: (p, w, d) => run(d, 'wr', w * .42) + run(d, 'wf', w * .28),
    // Leuchtspur mit einzelnen Lichtern
    nacht: (p, w, d) => run(d, 'wo', w * .7, 0, ' opacity=".16"') + run(d, 'wo', w * .42, 0, ' opacity=".3"') + run(d, 'wf', w * .08) + dots(p, w * 1.3, w * .085),
    // Weiches, breites Band
    sanft: (p, w, d) => run(d, 'wr', w * .84) + run(d, 'wf', w * .7),
    // Einfarbiges Band mit wenigen großen Punkten
    pop: (p, w, d) => run(d, 'wr', w * .92) + run(d, 'wf', w * .8) + dots(p, w * 1.05, w * .13),
    // Glattes Band mit wenigen Quadraten
    formen: (p, w, d) => { const r = w * .11; return run(d, 'wf', w * .74, 0, butt) + P(walk(p, w * 1.05).map((q) => line([[-r, -r], [r, -r], [r, r], [-r, r]].map(([a, b]) => by(q, a, b)), 1)).join(''), 'fp1'); },
    // Mit dem Stift gezogen, innen leicht ausgemalt
    heft: (p, w, d) => run(d, 'wo', w * .7, 0, butt) + [-1, 1].map((k) => run(wobble(p, k * w * .36, 4, 34), 'wf', 5)).join(''),
    // Zwei Kreidestriche
    tafel: (p, w, d) => run(d, 'wo', w * .7, 0, butt) + [-1, 1].map((k) => run(wobble(p, k * w * .36, 4, 26), 'wf', 6)).join(''),
    // Schwarzes Band mit feiner Linie
    magazin: (p, w, d) => run(d, 'wf', w * .6, 0, butt) + run(d, 'wp', w * .035, 0, butt),
    // Garnschnur
    pinnwand: (p, w, d) => run(d, 'wr', w * .33) + run(d, 'wf', w * .28) + P(walk(p, w * .22).map((q) => line([by(q, -w * .07, w * .09), by(q, w * .07, -w * .09)])).join(''), 'wp', ` stroke-width="${f1(w * .035)}"`),
    // Geschliffenes Band: zwei Flächen, die Licht und Schatten zeigen
    campus: (p, w, d) => run(d, 'wr', w * .8, 0, butt) + run(d, 'wf', w * .7, 0, butt) + run(side(p, w * .175), 'wp', w * .35, 0, butt),
    // Filzband mit Naht an beiden Kanten
    filz: (p, w, d) => run(d, 'wf', w * .9) + [-1, 1].map((s) => run(side(p, s * w * .34), 'wp', 3.2, '13 12', ' opacity=".7"')).join(''),
    // Comic: dicke Kontur, zarter Mittelstreifen
    comic: (p, w, d) => run(d, 'wr', w * .92) + run(d, 'wf', w * .78) + run(d, 'wp', w * .05, `${f1(w * .3)} ${f1(w * .55)}`),
    // Papierstreifen in zwei Lagen
    papier: (p, w, d) => run(d, 'wo', w * .92) + run(d, 'wf', w * .64),
    // Schatzkarte: ausgetretener Pfad mit gestrichelter Tintenspur
    legende: (p, w, d) => run(wobble(p, 0, 7), 'wo', w * .72) + run(d, 'wf', w * .11, `${f1(w * .3)} ${f1(w * .32)}`),
    // Sandpfad ohne Rand: ausgefranste Kante, einzelne Steinchen
    pixel: (p, w) => {
      const g = 8, set = new Map(), r = w * .4; for (const [x, y] of p) for (let j = Math.floor((y - r - g) / g); j <= (y + r + g) / g; j++) for (let i = Math.floor((x - r - g) / g); i <= (x + r + g) / g; i++) { const q = Math.hypot(i * g + 4 - x, j * g + 4 - y), key = i + ',' + j; if (q <= r + g && q < (set.get(key) ?? 1e9)) set.set(key, q); }
      const rows = new Map(), spots = ['', '']; for (const [key, q] of set) { const [i, j] = key.split(',').map(Number), n = rnd(); if (q > r && n > .4) continue; (rows.get(j) || rows.set(j, []).get(j)).push(i); if (q < r - g && n < .035) spots[n < .018 ? 0 : 1] += `M${i * g} ${j * g}h8v8h-8z`; }
      let d = ''; for (const [j, v] of rows) { v.sort((a, b) => a - b); for (let a = 0; a < v.length;) { let b = a; while (v[b + 1] === v[b] + 1) b++; d += `M${v[a] * g} ${j * g}h${(b - a + 1) * g}v${g}h${-(b - a + 1) * g}z`; a = b + 1; } }
      return P(d, 'fw') + P(spots[0], 'fp1') + P(spots[1], 'fo');
    },
  };

  // ---- Besonderheiten je Design
  const rings = (x, y, r, n) => Array.from({ length: n }, (_, i) => { const k = (n - i) / n; return P(line(circle(x, y, 1, 1, 48).map(([a, b], j) => [x + (a - x) * r * k * (1 + .1 * Math.sin(j / 48 * 12.566 + 1)), y + (b - y) * r * .62 * k * (1 + .08 * Math.cos(j / 48 * 18.85))]), 1), 'ho'); }).join('');
  const DESIGN = {
    '': { pen: 'flat' }, pop: { pen: 'flat', sun: false }, sanft: { pen: 'flat' },
    klar: { pen: 'line', back: (isFar) => (isFar ? [[960, 440, 150], [110, 470, 150], [1840, 720, 170]] : [[960, 300, 250], [260, 960, 240], [1560, 930, 260]]).map((r) => rings(...r, 5)).join('') },
    nacht: { pen: 'flat', back: () => { let d = ''; for (let i = 0; i < 70; i++) { const r = 1.5 + rnd() * 2.6; d += `M${f1(rnd() * W)} ${f1(rnd() * 330)}m${-r} 0a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0`; } return P(d, 'sr'); } },
    tafel: { pen: 'chalk', edge: 62, front: false },
    heft: { pen: 'pen', front: false },
    magazin: { pen: 'flat', geo: 1 }, formen: { pen: 'flat', geo: 1, facet: 1, sun: false }, campus: { pen: 'flat', geo: 1, facet: 1 },
    pinnwand: { pen: 'cut', edge: 46 }, filz: { pen: 'felt', edge: 62 },
    comic: { pen: 'ink' }, pixel: { pen: 'pixel', sea: 1 },
    legende: { pen: 'line', edge: 135, sheet: 1 },
    papier: { pen: 'cut', sun: false, clouds: false },
  };
  /** Pergament, auf dem die Karte bei „Legende“ liegt: ausgefranster Rand */
  const sheet = () => { const e = shake(jag(box(34, 24, W - 68, H - 48), 34), 16); return P(line(e.map(([x, y]) => [x + 4, y + 12]), 1), 'sh') + P(line(e, 1), 'pg') + P(line(e, 1), 'pe'); };
  /** PixelArt: Meer und Inseln wie auf der „Weltkarte“ (shared.js → SCENES.karte), in allen Welten. Die große Insel folgt dem Weg, kleine Inseln tragen Berge, Dorf und Wald */
  function sea(K, R) {
    let last; const g = 8, p = track(R).filter((q) => !last || Math.hypot(q[0] - last[0], q[1] - last[1]) > 36 ? (last = q) : false), wide = R.far ? 98 : 142, rows = [[], [], [], []];
    const isles = R.far ? [[150, 70, 250, 78], [1800, 60, 150, 60], [20, 575, 190, 120], [1880, 590, 130, 130], [20, 985, 180, 95], [1890, 965, 180, 130]] : [[330, 215, 330, 120], [1560, 205, 270, 105], [120, 985, 300, 110], [1010, 1010, 270, 74], [1800, 985, 260, 120]];
    for (let j = 0; j < H / g; j++) for (let i = 0; i < W / g; i++) {
      const x = i * g + 4, y = j * g + 4, n = 14 * Math.sin(x / 74 + y / 113) + 9 * Math.sin(y / 41 - x / 97); let d = 1e9;
      for (const [a, b] of p) { const q = (x - a) * (x - a) + (y - b) * (y - b); if (q < d) d = q; } d = Math.sqrt(d) - wide - n * .55;
      for (const [a, b, r, s] of isles) d = Math.min(d, (Math.sqrt(((x - a) / r) ** 2 + ((y - b) / s) ** 2) - 1) * Math.min(r, s));
      d += n; (R.far ? [26, 11, 0, -17] : [34, 14, 0, -24]).forEach((e, k) => { if (d < e) { const l = rows[k][j] ||= [], q = l[l.length - 1]; if (q && q[1] === i) q[1]++; else l.push([i, i + 1]); } });
    }
    const layer = (k) => P(rows[k].map((l, j) => (l || []).map(([a, b]) => `M${a * g} ${j * g}h${(b - a) * g}v${g}h${(a - b) * g}z`).join('')).join(''), 'i' + k);
    let light = '', dark = ''; for (let i = 0; i < 150; i++) { const x = Math.round(rnd() * W / g) * g, y = Math.round(rnd() * H / g) * g, d = `M${x} ${y}h32v8h-32zM${x + 16} ${y - 8}h16v8h-16z`; if (i % 3) light += d; else dark += d; }
    const top = () => 1e9, big = (x, y, w, h) => K.peak(x, y, w, h, 1, top);
    return P(`M0 0H${W}V${H}H0z`, 'se') + P(light, 'w1') + P(dark, 'w2') + [0, 1, 2, 3].map(layer).join('') + (R.far
      ? big(150, 108, 92, 96) + big(262, 112, 66, 64) + K.oak(62, 118, .6, 3) + K.house(76, 600, .9, 3) + K.oak(158, 622, .62, 3) + K.oak(1866, 560, .8, 3) + K.oak(1822, 640, .6, 3) + K.fir(48, 990, .8, 3) + K.fir(122, 1010, .62, 3) + K.house(1866, 960, .85, 3) + K.fir(1806, 1020, .6, 3) + K.flag(1792, 236, .92)
      : big(270, 262, 130, 170) + big(420, 266, 96, 112) + K.oak(130, 250, .8, 3) + K.house(1490, 232, 1, 3) + K.house(1602, 244, .8, 3) + K.oak(1706, 240, .85, 3) + K.fir(70, 985, 1, 3) + K.fir(160, 1012, .8, 3) + K.oak(262, 1010, .8, 3) + K.oak(900, 1030, .8, 3) + K.fir(1010, 1040, .8, 3) + K.oak(1110, 1030, .65, 3) + K.fir(1730, 1000, .95, 3) + K.house(1836, 1010, .9, 3) + K.flag(1800, 540, 1));
  }
  const cache = new Map();
  /** Landschaft und Weg für ein Design, R = Weg aus MapRoutes; { land, road } als SVG-Text */
  function make(style, R) {
    const key = (style || '') + (R.far ? 1 : 0); if (cache.has(key)) return cache.get(key);
    const way = (p, w) => (WAYS[style || ''] || WAYS[''])(p, w, line(p));
    seed = 11 + key.length * 7; const o = DESIGN[style || ''] || DESIGN[''], pen = PENS[o.pen], K = kit(pen.S, o);
    const svg = (cls, body) => `<svg class="pm ${cls}" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true"${pen.px ? ' shape-rendering="crispEdges"' : ''}>${body}</svg>`;
    const body = (o.sheet ? sheet() : '') + (o.back ? o.back(R.far) : '') + (o.sea ? sea(K, R) : o.sheet ? (R.far ? farSheet : nearSheet)(K) : (R.far ? far : near)(K, o));
    const out = { land: svg('pm-land', body), road: svg('pm-road', way(track(R, o.edge, o.sheet), R.far ? 84 : 100)) };
    cache.set(key, out); return out;
  }
  /** In das Bildfeld der Karte zeichnen; ohne Weg in der Liste der Geräte */
  function paint(bg, style, R, list) {
    const m = make(style, R), key = (style || '') + (R.far ? 1 : 0) + (list ? 'l' : '');
    if (bg.dataset.plain === key) return; bg.dataset.plain = key; bg.innerHTML = m.land + (list ? '' : m.road);
  }
  return { paint };
})();
