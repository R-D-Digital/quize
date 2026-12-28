/* QuizE 3D – gemalte Oberflächen. Alle Kulissenteile eines Raums liegen in einem Mesh und werden in einem Zug gezeichnet.
   Welches Material ein Teil hat (Fels, Putz, Holz, Stroh, Ziegel …), steht in der Texturkoordinate: u + 64 × Nummer.
   Der Shader liest daraus die Lage der gemeinsamen Textur. */
import { THREE, U, canvas, dab, rng, rockTexture, leafTexture, texFrom } from './gfx.js';

export const ROCK = 0, PLASTER = 1, WOOD = 2, STRAW = 3, TILES = 4, STONE = 5, BRICK = 6, CLOTH = 7, LEAF = 8, PLAIN = 9, GLASS = 10;
const LAYERS = 10, STEP = 64;
//              Fels Putz  Holz  Stroh Ziegel Stein Mauer Stoff Laub  glatt Glas
const SCALE = [0.17, 0.22, 0.42, 0.34, 0.36, 0.3, 0.3, 0.5, 0.42, 0.1, 0.1]; // Kacheln je Meter

/** Teil einer Kulisse kennzeichnen. round: gewölbte Form behält weiche Normalen (Früchte, Säulen) */
export function surf(geo, kind, round = false) { geo.userData.surface = [[0, geo.attributes.position.count, kind, round]]; return geo; }

const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _n = new THREE.Vector3(), _u = new THREE.Vector3(), _v = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);
/**
 * Texturkoordinaten für eine zusammengefasste Kulisse: v läuft die Fläche hinauf (Stroh und Ziegel fallen richtig),
 * Holz folgt der langen Seite des Balkens. Ohne Kennzeichnung gilt `kind`.
 */
export function surfaceUV(geo, kind = ROCK) {
  if (geo.index) geo = Object.assign(geo.toNonIndexed(), { userData: geo.userData });
  const p = geo.attributes.position, n = geo.attributes.normal, uv = new Float32Array(p.count * 2);
  const parts = geo.userData.surface || [[0, p.count, kind, false]];
  let at = 0;
  const run = (from, to, k, round, id) => {
    const s = SCALE[k], du = (id * 0.377) % 1, dv = (id * 0.619) % 1;
    for (let i = from; i < to; i += 3) {
      _a.fromBufferAttribute(p, i); _b.fromBufferAttribute(p, i + 1); _c.fromBufferAttribute(p, i + 2);
      _u.subVectors(_b, _a); _v.subVectors(_c, _a); _n.crossVectors(_u, _v);
      if (_n.lengthSq() < 1e-14) _n.set(0, 1, 0); else _n.normalize();
      if (k > GLASS) { for (let j = i; j < i + 3; j++) { uv[j * 2] = geo.attributes.uv.getX(j); uv[j * 2 + 1] = geo.attributes.uv.getY(j); } continue; } // ausgestanzte Blätter bringen ihre Lage mit
      if (!round) for (let j = i; j < i + 3; j++) n.setXYZ(j, _n.x, _n.y, _n.z);
      if (k === WOOD) { // Maserung entlang der längeren Kante (die Diagonale zählt nicht)
        const e = [_u.clone(), _v.clone(), _c.clone().sub(_b)].sort((x, y) => y.lengthSq() - x.lengthSq());
        _v.copy(e[1]).normalize();
        if (_v.y < -0.01 || (Math.abs(_v.y) <= 0.01 && (_v.x < -0.01 || (Math.abs(_v.x) <= 0.01 && _v.z < 0)))) _v.negate(); // beide Hälften einer Fläche gleich ausrichten
      } else if (Math.abs(_n.y) > 0.985) _v.set(0, 0, -Math.sign(_n.y) || 1);
      else _v.copy(UP).addScaledVector(_n, -_n.y).normalize();
      _u.crossVectors(_v, _n).normalize();
      for (const [j, q] of [[i, _a], [i + 1, _b], [i + 2, _c]]) {
        const x = q.dot(_u) * s * (k === WOOD ? 1.9 : 1) + du, y = q.dot(_v) * s * (k === WOOD ? 0.55 : 1) + dv;
        uv[j * 2] = Math.max(-31, Math.min(31, x)) + STEP * k; uv[j * 2 + 1] = y;
      }
    }
  };
  parts.forEach(([start, count, k, round], id) => {
    if (start > at) run(at, start, kind, false, 0);
    run(start, start + count, k, round, k === ROCK || k === BRICK || k === STRAW || k === TILES ? 0 : id + 1);
    at = start + count;
  });
  if (at < p.count) run(at, p.count, kind, false, 0);
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  n.needsUpdate = true;
  return geo;
}

// ---------------------------------------------------------------- Malen (alles kachelt)
/** draw(x, y) an allen Stellen wiederholen, an denen die Form über den Rand ragt */
function tiled(S, x, y, rad, draw) {
  for (const ox of [-S, 0, S]) for (const oy of [-S, 0, S]) if (x + ox > -rad && x + ox < S + rad && y + oy > -rad && y + oy < S + rad) draw(x + ox, y + oy);
}
const grey = (v, a = 1) => `rgba(${v | 0},${v | 0},${v | 0},${a})`;
/** unregelmäßige Platte mit Lichtkante oben links und Schatten unten rechts */
function plate(ctx, x, y, w, h, r, face, { lip = 3, rough = 0.12, turn = 0, light = 0.55, dark = 0.45 } = {}) {
  const pts = [], n = 9;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + turn, k = 1 - r() * rough;
    const c = Math.cos(a), s = Math.sin(a), q = 1 / Math.pow(Math.pow(Math.abs(c), 4) + Math.pow(Math.abs(s), 4), 0.25); // abgerundetes Rechteck
    pts.push([x + c * q * w * 0.5 * k, y + s * q * h * 0.5 * k]);
  }
  const path = () => { ctx.beginPath(); pts.forEach(([px, py], i) => { const [qx, qy] = pts[(i + 1) % n]; i ? ctx.quadraticCurveTo(px, py, (px + qx) / 2, (py + qy) / 2) : ctx.moveTo((px + qx) / 2, (py + qy) / 2); }); const [fx, fy] = pts[0], [gx, gy] = pts[1]; ctx.quadraticCurveTo(fx, fy, (fx + gx) / 2, (fy + gy) / 2); ctx.closePath(); };
  relief(ctx, path, face, lip, light, dark);
}
/** Fläche mit Lichtkante oben links und Schatten unten rechts */
function relief(ctx, path, face, lip, light = 0.55, dark = 0.45) {
  ctx.save(); ctx.translate(lip * 0.7, lip); path(); ctx.fillStyle = `rgba(30,22,40,${dark})`; ctx.fill(); ctx.restore();
  path(); ctx.fillStyle = face; ctx.fill();
  ctx.save(); path(); ctx.clip(); ctx.lineWidth = lip * 2;
  ctx.translate(lip * 0.6, lip * 0.6); path(); ctx.strokeStyle = `rgba(255,252,240,${light})`; ctx.stroke();
  ctx.translate(-lip * 1.4, -lip * 1.4); path(); ctx.strokeStyle = `rgba(40,30,52,${dark * 0.7})`; ctx.stroke();
  ctx.restore();
}
/**
 * Lückenlos ineinandergreifende, kantige Platten: n × n versetzte Punkte (n gerade), jeder bekommt die Fläche, die ihm am
 * nächsten liegt, abzüglich der Fuge. soft: Ecken abrunden (Kopfsteine), sonst nur leicht gebrochen.
 */
function cells(ctx, S, r, n, { jump = 0.5, gap = 6, soft = 0.12, lip = 3, tone = [160, 60], light, dark, tint = [0, -4, -2] }) {
  const w = S / n, at = (i, k) => { const [x, y] = pts[((k % n) + n) % n][((i % n) + n) % n]; return [x + Math.floor(i / n) * S, y + Math.floor(k / n) * S]; };
  const pts = Array.from({ length: n }, (_, k) => Array.from({ length: n }, (_, i) => [(i + (k % 2) * 0.5 + 0.25 + (r() - 0.5) * jump) * w, (k + 0.5 + (r() - 0.5) * jump) * w]));
  for (let k = 0; k < n; k++) for (let i = 0; i < n; i++) {
    const [cx, cy] = at(i, k); let poly = [[-2, -2], [2, -2], [2, 2], [-2, 2]].map(([a, b]) => [a * w, b * w]);
    for (let dk = -2; dk <= 2; dk++) for (let di = -2; di <= 2; di++) {
      if (!dk && !di) continue;
      const [ox, oy] = at(i + di, k + dk), dx = ox - cx, dy = oy - cy, len = Math.hypot(dx, dy), nx = dx / len, ny = dy / len, lim = len / 2 - gap / 2, next = [];
      poly.forEach((a, q) => { const b = poly[(q + 1) % poly.length], da = a[0] * nx + a[1] * ny - lim, db = b[0] * nx + b[1] * ny - lim; if (da <= 0) next.push(a); if (da * db < 0) { const f = da / (da - db); next.push([a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f]); } });
      poly = next; if (poly.length < 3) break;
    }
    if (poly.length < 3) continue;
    const v = tone[0] + r() * tone[1], face = `rgb(${v + tint[0]},${v + tint[1]},${v + tint[2]})`, m = poly.length;
    tiled(S, cx, cy, w * 1.6, (x, y) => relief(ctx, () => {
      ctx.beginPath();
      for (let q = 0; q < m; q++) { const a = poly[(q + m - 1) % m], b = poly[q], c = poly[(q + 1) % m]; ctx.lineTo(x + b[0] + (a[0] - b[0]) * soft, y + b[1] + (a[1] - b[1]) * soft); ctx.quadraticCurveTo(x + b[0], y + b[1], x + b[0] + (c[0] - b[0]) * soft, y + b[1] + (c[1] - b[1]) * soft); }
      ctx.closePath();
    }, face, lip, light, dark));
  }
}
/** Farbflecken auf Stein */
function mottle(ctx, S, r, n, size, a = 0.16) { for (let i = 0; i < n; i++) { const x = r() * S, y = r() * S, w = S * size * (0.4 + r()); tiled(S, x, y, w * 2, (ox, oy) => dab(ctx, ox, oy, w, w * 0.5, x, i % 2 ? '#ffffff' : '#6f6678', a)); } }
function crack(ctx, S, r, len, width, alpha) {
  let x = r() * S, y = r() * S, a = r() * 6.28; const pts = [[x, y]];
  for (let i = 0; i < 7; i++) { a += (r() - 0.5) * 1.3; x += Math.cos(a) * len; y += Math.sin(a) * len; pts.push([x, y]); }
  for (const [dx, k] of [[width * 0.8, 'rgba(255,255,255,'], [0, 'rgba(38,28,50,']]) tiled(S, pts[0][0], pts[0][1], len * 8, (ox, oy) => {
    ctx.beginPath(); pts.forEach(([px, py], i) => { ctx.lineWidth = width; const q = [px - pts[0][0] + ox + dx, py - pts[0][1] + oy + dx]; i ? ctx.lineTo(...q) : ctx.moveTo(...q); }); ctx.strokeStyle = k + alpha + ')'; ctx.stroke();
  });
}
const PAINT = {
  [ROCK](ctx, S, r) {
    ctx.drawImage(rockTexture().image, 0, 0, S, S);
    // ruhigere Grundfläche: die schrägen Striche der alten Maltextur nur noch als Andeutung
    ctx.fillStyle = 'rgba(206,200,210,.55)'; ctx.fillRect(0, 0, S, S);
    // große, kantige Bruchflächen, darüber kleinere Splitter
    ctx.globalAlpha = 0.55; cells(ctx, S, r, 4, { jump: 0.95, gap: 0, soft: 0.05, lip: S / 130, tone: [178, 58], light: 0.6, dark: 0.36, tint: [0, -4, 4] });
    ctx.globalAlpha = 0.3; cells(ctx, S, r, 8, { jump: 1, gap: 0, soft: 0.05, lip: S / 260, tone: [176, 70], light: 0.5, dark: 0.3, tint: [0, -3, 3] });
    ctx.globalAlpha = 1;
    for (let i = 0; i < 7; i++) crack(ctx, S, r, S / 22, S / 200, 0.4);
  },
  [PLASTER](ctx, S, r) {
    ctx.fillStyle = '#ece8e2'; ctx.fillRect(0, 0, S, S);
    for (let i = 0; i < 90; i++) { const x = r() * S, y = r() * S, w = S * (0.05 + r() * 0.12), v = r() < 0.5 ? 255 : 196; tiled(S, x, y, w * 2, (ox, oy) => dab(ctx, ox, oy, w, w * 0.5, 0.2, grey(v), 0.1 + r() * 0.1)); }
    // abgeplatzter Putz: darunter schauen Steine hervor
    for (let k = 0; k < 2; k++) {
      const x = r() * S, y = r() * S, w = S * (0.14 + r() * 0.08), seed = 5 + k * 31;
      tiled(S, x, y, w, (ox, oy) => {
        const q = rng(seed); plate(ctx, ox, oy, w, w * 0.62, q, '#a9a097', { lip: -S / 170, rough: 0.35, light: 0.7 });
        for (let j = 0; j < 5; j++) plate(ctx, ox + (j % 3 - 1) * w * 0.25 + (j > 2 ? w * 0.12 : 0), oy + (j > 2 ? 1 : -1) * w * 0.12, w * 0.21, w * 0.17, q, grey(196 + q() * 34), { lip: S / 260, rough: 0.2 });
      });
    }
    for (let i = 0; i < 4; i++) crack(ctx, S, r, S / 26, S / 260, 0.3);
  },
  [WOOD](ctx, S, r) {
    ctx.fillStyle = '#d8cfc6'; ctx.fillRect(0, 0, S, S);
    for (let i = 0; i < 90; i++) {
      const x = r() * S, w = S * (0.004 + r() * 0.018), dark = r() < 0.6, a1 = S * (0.006 + r() * 0.02), ph = r() * 6.28;
      ctx.strokeStyle = dark ? `rgba(66,40,44,${0.1 + r() * 0.22})` : `rgba(255,248,232,${0.12 + r() * 0.3})`; ctx.lineWidth = w;
      for (const ox of [-S, 0, S]) { ctx.beginPath(); for (let y = -8; y <= S + 8; y += S / 32) ctx.lineTo(x + ox + Math.sin((y / S) * Math.PI * 2 + ph) * a1, y); ctx.stroke(); }
    }
    for (let i = 0; i < 5; i++) { // Astlöcher
      const x = r() * S, y = r() * S, w = S * (0.02 + r() * 0.02);
      tiled(S, x, y, w * 4, (ox, oy) => { for (const [k, c] of [[2.1, 'rgba(255,246,226,.35)'], [1.5, 'rgba(80,48,48,.35)'], [0.9, 'rgba(56,30,38,.75)']]) { ctx.beginPath(); ctx.ellipse(ox, oy, w * k * 0.7, w * k * 1.5, 0, 0, 7); ctx.fillStyle = c; ctx.fill(); } });
    }
    for (let i = 0; i < 9; i++) { const x = r() * S, y = r() * S, l = S * (0.06 + r() * 0.16); tiled(S, x, y, l, (ox, oy) => { ctx.lineWidth = S / 190; for (const [d, c] of [[S / 200, 'rgba(255,248,232,.55)'], [0, 'rgba(46,24,34,.7)']]) { ctx.strokeStyle = c; ctx.beginPath(); ctx.moveTo(ox + d, oy - l / 2); ctx.lineTo(ox + d + 2, oy + l / 2); ctx.stroke(); } }); }
  },
  [STRAW](ctx, S, r) {
    ctx.fillStyle = '#8d8078'; ctx.fillRect(0, 0, S, S);
    const rows = 4, h = S / rows;
    for (let k = -1; k <= rows; k++) { // jede Lage hängt über die nächste
      const q = rng(77 + ((k + rows) % rows) * 13), y0 = k * h;
      ctx.fillStyle = 'rgba(44,28,40,.3)'; ctx.fillRect(0, y0 + h * 1.0, S, h * 0.3);
      for (let i = 0; i < 230; i++) {
        const x = q() * S, l = h * (0.8 + q() * 0.72), v = 176 + q() * 79, lean = (q() - 0.5) * h * 0.2, w = S * (0.004 + q() * 0.008);
        const g = ctx.createLinearGradient(0, y0, 0, y0 + l); g.addColorStop(0, `rgba(${v * 0.6},${v * 0.55},${v * 0.55},.9)`); g.addColorStop(0.75, `rgb(${v},${v - 4},${v - 14})`); g.addColorStop(1, `rgb(${v},${v},${v - 6})`);
        ctx.strokeStyle = g; ctx.lineWidth = w;
        for (const ox of [-S, 0, S]) { if (x + ox < -20 || x + ox > S + 20) continue; ctx.beginPath(); ctx.moveTo(x + ox, y0); ctx.lineTo(x + ox + lean, y0 + l); ctx.stroke(); }
      }
    }
  },
  [TILES](ctx, S) { ctx.drawImage(tileCanvas(S), 0, 0); },
  [STONE](ctx, S, r) {
    ctx.fillStyle = '#dedae0'; ctx.fillRect(0, 0, S, S);
    for (let i = 0; i < 70; i++) { const x = r() * S, y = r() * S, w = S * (0.03 + r() * 0.1), v = r() < 0.55 ? 250 : 172; tiled(S, x, y, w * 2, (ox, oy) => dab(ctx, ox, oy, w, w * 0.6, r() * 3, `rgb(${v},${v - 3},${v})`, 0.16)); }
    for (let i = 0; i < 60; i++) { const x = r() * S, y = r() * S, w = S * (0.004 + r() * 0.012); tiled(S, x, y, w * 3, (ox, oy) => { ctx.fillStyle = 'rgba(255,255,250,.75)'; ctx.beginPath(); ctx.ellipse(ox + w * 0.4, oy + w * 0.5, w * 1.2, w * 0.8, 0.3, 0, 7); ctx.fill(); ctx.fillStyle = 'rgba(60,48,72,.5)'; ctx.beginPath(); ctx.ellipse(ox, oy, w * 1.1, w * 0.7, 0.3, 0, 7); ctx.fill(); }); }
    for (let i = 0; i < 5; i++) crack(ctx, S, r, S / 28, S / 240, 0.42);
  },
  [BRICK](ctx, S, r) { stones(ctx, S, r, 6, 5, '#6d6470'); },
  [CLOTH](ctx, S, r) {
    ctx.fillStyle = '#e8e4e0'; ctx.fillRect(0, 0, S, S);
    for (let k = 0; k < 4; k++) { const x = (k + 0.5) * S / 4, g = ctx.createLinearGradient(x - S / 8, 0, x + S / 8, 0); g.addColorStop(0, 'rgba(50,34,60,.3)'); g.addColorStop(0.35, 'rgba(255,252,244,.5)'); g.addColorStop(0.7, 'rgba(255,252,244,0)'); g.addColorStop(1, 'rgba(50,34,60,.3)'); ctx.fillStyle = g; ctx.fillRect(x - S / 8, 0, S / 4, S); }
    ctx.lineWidth = 1; for (let i = 0; i < S; i += S / 64) { ctx.strokeStyle = i % (S / 32) ? 'rgba(60,44,66,.1)' : 'rgba(255,255,255,.18)'; ctx.beginPath(); ctx.moveTo(0, i); ctx.lineTo(S, i); ctx.moveTo(i, 0); ctx.lineTo(i, S); ctx.stroke(); }
    for (let i = 0; i < 24; i++) { const x = r() * S, y = r() * S, w = S * (0.03 + r() * 0.06); tiled(S, x, y, w * 2, (ox, oy) => dab(ctx, ox, oy, w * 0.5, w, 0, r() < 0.5 ? '#ffffff' : '#b5a8ae', 0.16)); }
  },
  [LEAF](ctx, S) { const im = leafTexture().image; ctx.drawImage(im, 0, 0, S, S); },
  [PLAIN](ctx, S, r) {
    ctx.fillStyle = '#eeeeee'; ctx.fillRect(0, 0, S, S);
    for (let i = 0; i < 24; i++) { const x = r() * S, y = r() * S, w = S * (0.08 + r() * 0.12); tiled(S, x, y, w * 2, (ox, oy) => dab(ctx, ox, oy, w, w * 0.6, r() * 3, r() < 0.5 ? '#ffffff' : '#d8d4da', 0.2)); }
  },
};
/** Mauerwerk aus unregelmäßigen Steinen */
function stones(ctx, S, r, rows, cols, joint) {
  ctx.fillStyle = joint; ctx.fillRect(0, 0, S, S);
  const h = S / rows;
  for (let k = 0; k < rows; k++) {
    const cut = [0]; while (cut.at(-1) < 1) cut.push(cut.at(-1) + (0.75 + r() * 0.5) / cols); cut.pop(); if (1 - cut.at(-1) < 0.5 / cols) cut.pop(); cut.push(1);
    const off = r();
    for (let i = 0; i + 1 < cut.length; i++) {
      const w = (cut[i + 1] - cut[i]) * S, x = ((cut[i] + cut[i + 1]) / 2 + off) % 1 * S, y = (k + 0.5) * h, v = 190 + r() * 60, seed = 9 + (r() * 1e6 | 0);
      const q = rng(seed), j = () => (q() - 0.5) * h * 0.13, W2 = w / 2 - S / 170, H2 = h / 2 - S / 170, c = h * 0.14;
      const P = [[-W2 + c, -H2 + j()], [W2 - c, -H2 + j()], [W2 + j(), -H2 + c], [W2 + j(), H2 - c], [W2 - c, H2 + j()], [-W2 + c, H2 + j()], [-W2 + j(), H2 - c], [-W2 + j(), -H2 + c]];
      tiled(S, x, y, w, (ox, oy) => relief(ctx, () => { ctx.beginPath(); P.forEach(([a, b]) => ctx.lineTo(ox + a, oy + b)); ctx.closePath(); }, `rgb(${v},${v - 4},${v - 2})`, S / 150));
    }
  }
  for (let i = 0; i < 80; i++) { const x = r() * S, y = r() * S, w = S * (0.01 + r() * 0.03); tiled(S, x, y, w * 2, (ox, oy) => dab(ctx, ox, oy, w, w * 0.5, r() * 3, r() < 0.5 ? '#ffffff' : '#7f7688', 0.16)); }
}
function tileCanvas(S) { // Dachziegel: gleiche Schuppen wie auf den Türmchen, auf eine nahtlose Kachel gelegt
  const c = canvas(S), ctx = c.getContext('2d'), r = rng(512), rows = 6, cols = 6, w = S / cols, h = S / rows;
  ctx.fillStyle = '#5f5870'; ctx.fillRect(0, 0, S, S);
  const tone = Array.from({ length: rows * cols }, () => 186 + r() * 62);
  for (let k = -2; k <= rows; k++) for (let i = -1; i <= cols; i++) {
    const row = (k + rows * 2) % rows, v = tone[row * cols + (i + cols) % cols], x = i * w + (row % 2 ? w / 2 : 0), y = k * h;
    const g = ctx.createLinearGradient(0, y, 0, y + h * 1.5); g.addColorStop(0, `rgb(${v - 88},${v - 92},${v - 76})`); g.addColorStop(0.75, `rgb(${v},${v},${v - 4})`); g.addColorStop(1, `rgb(${Math.min(255, v + 26)},${Math.min(255, v + 24)},${v + 6})`);
    ctx.beginPath(); ctx.moveTo(x + 1, y); ctx.lineTo(x + w - 1, y); ctx.lineTo(x + w - 1, y + h * 1.05); ctx.quadraticCurveTo(x + w / 2, y + h * 1.7, x + 1, y + h * 1.05); ctx.closePath();
    ctx.fillStyle = g; ctx.fill(); ctx.lineWidth = S / 130; ctx.strokeStyle = 'rgba(40,28,60,.62)'; ctx.stroke();
  }
  return c;
}

// ---------------------------------------------------------------- gemeinsame Textur und Material
const uLayers = { value: null }, uGain = { value: [] };
export function layerUniforms(hi) { layers(hi); return { uLayers, uGain }; }
/** Pixel eines Bildes auslesen, dazu der Kehrwert der mittleren Helligkeit (damit jede Lage gleich hell wirkt) */
function pixels(c) {
  const d = c.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, c.width, c.height).data; let sum = 0, n = 0;
  for (let i = 0; i < d.length; i += 52) { sum += Math.pow((d[i] + d[i + 1] + d[i + 2]) / 765, 2.2); n++; }
  return [d, n / sum];
}
function layers(hi) {
  if (uLayers.value) return;
  const S = hi ? 512 : 384, data = new Uint8Array(S * S * 4 * LAYERS);
  for (let k = 0; k < LAYERS; k++) {
    const c = canvas(S); PAINT[k](c.getContext('2d', { willReadFrequently: true }), S, rng(300 + k * 7));
    const [d, gain] = pixels(c); data.set(d, k * S * S * 4); uGain.value[k] = gain;
  }
  const t = new THREE.DataArrayTexture(data, S, S, LAYERS);
  t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = true; t.anisotropy = hi ? 4 : 2; t.flipY = false; t.needsUpdate = true; t.userData.shared = true;
  uLayers.value = t;
}
// Weiches Rauschen als kleine Textur (32 Einheiten je Kachel): ein Zugriff statt vieler Rechenschritte je Bildpunkt
let NOISE = null;
function noiseTexture() {
  if (NOISE) return NOISE;
  const n = 32, S = 128, r = rng(64), g = Array.from({ length: n * n }, () => r()), d = new Uint8Array(S * S * 4), at = (x, y) => g[(y % n) * n + x % n];
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const u = x / 4, v = y / 4, i = u | 0, j = v | 0, a = u - i, b = v - j, p = a * a * (3 - 2 * a), q = b * b * (3 - 2 * b), k = (y * S + x) * 4;
    d[k] = d[k + 1] = d[k + 2] = 255 * ((at(i, j) * (1 - p) + at(i + 1, j) * p) * (1 - q) + (at(i, j + 1) * (1 - p) + at(i + 1, j + 1) * p) * q); d[k + 3] = 255;
  }
  NOISE = new THREE.DataTexture(d, S, S); NOISE.wrapS = NOISE.wrapT = THREE.RepeatWrapping; NOISE.minFilter = NOISE.magFilter = THREE.LinearFilter; NOISE.needsUpdate = true; NOISE.userData.shared = true;
  return NOISE;
}
const NOISE_TEX = 'uniform sampler2D uNoise; float vnoise(vec2 p){ return texture2D(uNoise, p * .03125).r; }\n';
// Weltposition für alle Shader dieses Moduls
const V_HEAD = 'uniform float uTime; varying vec2 vS; varying vec3 vWp;\n';
const V_POS = `vec4 wPos = vec4(transformed, 1.);
  #ifdef USE_INSTANCING
    wPos = instanceMatrix * wPos;
  #endif
  vWp = (modelMatrix * wPos).xyz;`;
// großflächige Farbunterschiede und dunkler Fuß: Wände wiederholen sich nicht sichtbar und stehen fest auf dem Boden
const GROUNDED = `diffuseColor.rgb *= mix(.8, 1.14, vnoise(vWp.xz * .27 + vWp.y * .31)) * mix(.62, 1., smoothstep(-.15, 1.25, vWp.y));`;

/** Material der Kulisse (Fels, Häuser, Stände …). Stoff und Laub bewegen sich im Wind, Fenster flackern warm. */
export function surfaceMaterial(hi) {
  layers(hi);
  const m = new THREE.MeshLambertMaterial({ vertexColors: true });
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, { uTime: U.uTime, uGust: U.uGust, uLayers, uGain, uNoise: { value: noiseTexture() } });
    sh.vertexShader = V_HEAD + 'uniform float uGust;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      vS = uv; ${V_POS}
      { float kind = floor((uv.x + 32.) / 64.);
        float amt = kind == 7. ? .055 : kind == 8. ? .05 : 0.;
        transformed.y += sin(uTime * 2.3 + vWp.x * 1.7 + vWp.z * 1.3) * amt * (1. + uGust * 2.);
        transformed.xz += vec2(sin(uTime * 1.9 + vWp.x + vWp.z * 2.1), cos(uTime * 1.6 + vWp.x * 2.1)) * amt * (.8 + uGust * 2.); }`);
    sh.fragmentShader = `uniform float uTime; uniform sampler2DArray uLayers; uniform float uGain[${LAYERS}]; varying vec2 vS; varying vec3 vWp;\n${NOISE_TEX}` + sh.fragmentShader
      .replace('#include <map_fragment>', `float kind = floor((vS.x + 32.) / 64.); int layer = int(min(kind, ${LAYERS - 1}.) + .5);
        diffuseColor.rgb *= texture(uLayers, vec3(vS.x - kind * 64., vS.y, float(layer))).rgb * uGain[layer];`)
      .replace('#include <color_fragment>', `#include <color_fragment>\n${GROUNDED}`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        if (kind > 9.5) totalEmissiveRadiance += diffuseColor.rgb * (.62 + .16 * sin(uTime * 2.1 + floor(vWp.x) * 1.7 + floor(vWp.z) * 2.3) + .07 * sin(uTime * 7.3 + floor(vWp.z)));`);
  };
  m.customProgramCacheKey = () => 'surface';
  return m;
}
/** vorhandenes Lambert-Material (Quadermauern, Tore) mit großflächigen Farbunterschieden und dunklem Fuß */
export function grounded(m) {
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uNoise = { value: noiseTexture() };
    sh.vertexShader = 'varying vec3 vWp;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>\n${V_POS}`);
    sh.fragmentShader = `varying vec3 vWp;\n${NOISE_TEX}` + sh.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>\n${GROUNDED}`);
  };
  m.customProgramCacheKey = () => 'grounded';
  return m;
}

// ---------------------------------------------------------------- Boden
const GROUND = {
  grass(ctx, S, r) {
    ctx.fillStyle = '#a7aca0'; ctx.fillRect(0, 0, S, S);
    for (let i = 0; i < 60; i++) { const x = r() * S, y = r() * S, w = S * (0.05 + r() * 0.1); tiled(S, x, y, w * 2, (ox, oy) => dab(ctx, ox, oy, w, w * 0.7, r() * 3, r() < 0.5 ? '#c9cfb8' : '#7f8a80', 0.28)); }
    for (let i = 0; i < 620; i++) { // Büschel aus kurzen Halmen
      const x = r() * S, y = r() * S, l = S * (0.022 + r() * 0.035), k = i / 620, a = (r() - 0.5) * 1.5, v = 118 + k * 118 + r() * 18, n = 3;
      for (let j = 0; j < n; j++) { const b = a + (j - 1) * 0.42; tiled(S, x, y, l * 2, (ox, oy) => { ctx.beginPath(); ctx.moveTo(ox - l * 0.1, oy); ctx.quadraticCurveTo(ox + Math.sin(b) * l * 0.4, oy - l * 0.6, ox + Math.sin(b) * l, oy - Math.cos(b) * l); ctx.quadraticCurveTo(ox + Math.sin(b) * l * 0.55, oy - l * 0.4, ox + l * 0.13, oy); ctx.fillStyle = `rgba(${v},${v + 4},${v - 22},.85)`; ctx.fill(); }); }
    }
  },
  leaves(ctx, S, r) {
    GROUND.grass(ctx, S, r);
    const hue = ['#f2b04e', '#e07a3a', '#c9512f', '#ffd272', '#b5763a'];
    for (let i = 0; i < 74; i++) { const x = r() * S, y = r() * S, l = S * (0.02 + r() * 0.018), a = r() * 6.28, c = hue[r() * 5 | 0]; tiled(S, x, y, l * 2, (ox, oy) => { ctx.save(); ctx.translate(ox, oy); ctx.rotate(a); for (const [d, k] of [[l * 0.18, 'rgba(50,30,40,.4)'], [0, c]]) { ctx.beginPath(); ctx.moveTo(d, d - l); ctx.quadraticCurveTo(d + l * 0.8, d, d, d + l); ctx.quadraticCurveTo(d - l * 0.8, d, d, d - l); ctx.fillStyle = k; ctx.fill(); } ctx.strokeStyle = 'rgba(80,36,24,.6)'; ctx.lineWidth = S / 380; ctx.beginPath(); ctx.moveTo(0, -l * 0.8); ctx.lineTo(0, l * 1.2); ctx.stroke(); ctx.restore(); }); }
  },
  snow(ctx, S, r) {
    ctx.fillStyle = '#d3dae4'; ctx.fillRect(0, 0, S, S);
    for (let i = 0; i < 90; i++) { const x = r() * S, y = r() * S, w = S * (0.06 + r() * 0.13); tiled(S, x, y, w * 2, (ox, oy) => { dab(ctx, ox, oy + w * 0.12, w, w * 0.32, 0.12, '#a9bbd2', 0.2); dab(ctx, ox, oy, w, w * 0.28, 0.12, '#ffffff', 0.3); }); }
    for (let i = 0; i < 130; i++) { const x = r() * S, y = r() * S, w = S * (0.002 + r() * 0.004); tiled(S, x, y, w * 2, (ox, oy) => { ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.arc(ox, oy, w, 0, 7); ctx.fill(); }); }
  },
  sand(ctx, S, r) {
    ctx.fillStyle = '#cfcac2'; ctx.fillRect(0, 0, S, S);
    for (let k = 0; k < 15; k++) { // Windrippel
      const y0 = (k + 0.5) * S / 15, ph = r() * 6.28, am = S * 0.012;
      for (const [d, c, w] of [[S * 0.012, 'rgba(120,96,92,.15)', 0.022], [0, 'rgba(255,252,240,.26)', 0.02]]) for (const oy of [-S, 0, S]) { ctx.strokeStyle = c; ctx.lineWidth = S * w; ctx.beginPath(); for (let x = -8; x <= S + 8; x += S / 40) ctx.lineTo(x, y0 + oy + d + Math.sin((x / S) * Math.PI * 4 + ph) * am * 1.4 + Math.sin((x / S) * Math.PI * 2 + k * 0.4) * am * 3); ctx.stroke(); }
    }
    for (let i = 0; i < 90; i++) { const x = r() * S, y = r() * S, w = S * (0.003 + r() * 0.006), v = 130 + r() * 90; tiled(S, x, y, w * 3, (ox, oy) => plate(ctx, ox, oy, w * 2, w * 1.6, rng(i + 3), grey(v), { lip: S / 400 })); }
  },
  dirt(ctx, S, r) {
    ctx.fillStyle = '#a69e98'; ctx.fillRect(0, 0, S, S);
    for (let i = 0; i < 90; i++) { const x = r() * S, y = r() * S, w = S * (0.04 + r() * 0.09); tiled(S, x, y, w * 2, (ox, oy) => dab(ctx, ox, oy, w, w * 0.55, r() * 3, r() < 0.5 ? '#c8c0b4' : '#7c7478', 0.26)); }
    for (let i = 0; i < 70; i++) { // Kiesel: kantig, einzeln und in Nestern
      const x = r() * S, y = r() * S, w = S * (0.006 + r() * r() * 0.026), v = 176 + r() * 60, m = 5 + (i % 3), q = rng(i + 11), P = Array.from({ length: m }, (_, k) => { const a = (k / m) * 6.283 + q() * 0.5, d = w * (0.8 + q() * 0.4); return [Math.cos(a) * d * 1.25, Math.sin(a) * d * 0.85]; });
      tiled(S, x, y, w * 3, (ox, oy) => relief(ctx, () => { ctx.beginPath(); P.forEach(([a, b]) => ctx.lineTo(ox + a, oy + b)); ctx.closePath(); }, `rgb(${v},${v - 5},${v - 9})`, S / 330, 0.7, 0.5));
    }
  },
  cobble(ctx, S, r) { ctx.fillStyle = '#6a6068'; ctx.fillRect(0, 0, S, S); cells(ctx, S, r, 8, { jump: 0.42, gap: S / 80, soft: 0.34, lip: S / 150, tone: [166, 76], tint: [0, -5, -4] }); mottle(ctx, S, r, 90, 0.022); },
  slabs(ctx, S, r) { ctx.fillStyle = '#756c74'; ctx.fillRect(0, 0, S, S); cells(ctx, S, r, 4, { jump: 0.5, gap: S / 75, soft: 0.09, lip: S / 170, tone: [178, 56] }); mottle(ctx, S, r, 90, 0.035, 0.13); for (let i = 0; i < 7; i++) crack(ctx, S, r, S / 30, S / 260, 0.4); },
  basalt(ctx, S, r) { ctx.fillStyle = '#6a606c'; ctx.fillRect(0, 0, S, S); cells(ctx, S, r, 4, { jump: 0.9, gap: S / 130, soft: 0.05, lip: S / 190, tone: [156, 50], light: 0.4, dark: 0.4, tint: [0, -4, 2] }); mottle(ctx, S, r, 120, 0.035, 0.15); for (let i = 0; i < 12; i++) crack(ctx, S, r, S / 32, S / 280, 0.42); },
};
const tiles = new Map();
function groundTile(kind, hi) {
  if (tiles.has(kind)) return tiles.get(kind);
  const S = 512, c = canvas(S); GROUND[kind](c.getContext('2d', { willReadFrequently: true }), S, rng(900 + kind.length * 17));
  const [, gain] = pixels(c), t = texFrom(c, 1); t.anisotropy = hi ? 8 : 2; t.userData.shared = true; t.userData.gain = gain;
  tiles.set(kind, t);
  return t;
}
const SOIL = { wald: ['grass', 'dirt'], herbst: ['leaves', 'dirt'], frost: ['snow', 'snow'], glut: ['basalt', 'dirt'], wueste: ['sand', 'sand'], moor: ['grass', 'dirt'], kristall: ['basalt', 'dirt'], kueste: ['grass', 'sand'] };
const PAVED = { market: ['cobble', 0.8], castle: ['slabs', 0.62], temple: ['slabs', 0.5] };
/** Untergrund eines Raums: [Wiese, Weg, Anteil gepflasterter Fläche] */
export function soil(biome, place) {
  const [ground, path] = SOIL[biome.id] || SOIL[biome.id === 'lager' ? 'wald' : 'herbst'], p = PAVED[place];
  return { ground, path: p ? p[0] : path, paved: p ? p[1] : 0 };
}
export const SUNNY = { wald: 0.3, herbst: 0.24, frost: 0.2, wueste: 0.16, kueste: 0.3, ziel: 0.2 };
/**
 * Boden mit feiner Struktur: Wiese und Weg haben je eine gemalte Kachel, die Maske trennt beide entlang der Steine.
 * Wolkenschatten ziehen darüber, Lava pulsiert in den Rissen. Ohne Maske (Umland) nur die Wiese. hi = false (Handy): weniger
 * Texturzugriffe je Bildpunkt, der Boden füllt dort das halbe Bild.
 */
export function groundMaterial(m, biome, kinds, mask = null, hi = true) {
  const A = groundTile(kinds.ground, hi), B = mask ? groundTile(kinds.path, hi) : A;
  if (mask) m.pathMask = mask; // wird mit dem Material freigegeben
  const u = { tA: { value: A }, tB: { value: B }, tM: { value: mask }, uG: { value: new THREE.Vector2(A.userData.gain, B.userData.gain) }, uShade: { value: SUNNY[biome.id] || 0 } };
  const scaleB = { cobble: 0.27, slabs: 0.2 }[kinds.path] || 0.24;
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, u, { uTime: U.uTime, uNoise: { value: noiseTexture() } });
    sh.vertexShader = 'varying vec3 vWp;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>\n${V_POS}`);
    sh.fragmentShader = `uniform float uTime, uShade; uniform sampler2D tA, tB, tM; uniform vec2 uG; varying vec3 vWp;\n${NOISE_TEX}` + sh.fragmentShader
      .replace('#include <map_fragment>', `#include <map_fragment>
        { vec2 w = vWp.xz; float big = vnoise(w * .16);
          vec3 a = texture2D(tA, w * .24).rgb * uG.x;
          ${hi ? '// zweite, gedrehte Lage: die Kachel wiederholt sich nicht sichtbar\n a = mix(a, texture2D(tA, mat2(.8, .6, -.6, .8) * w * .15 + .37).rgb * uG.x, smoothstep(.35, .7, big));' : ''}
          ${mask ? `vec3 b = texture2D(tB, w * ${scaleB}).rgb * uG.y; vec3 mk = texture2D(tM, vMapUv).rgb; float k = mk.r;
          k = smoothstep(.38, .62, k + (dot(b, vec3(.33)) - 1.) * .3${hi ? ' + (vnoise(w * 2.3) - .5) * .2' : ''});
          a = mix(mix(a, b, k), vec3(1.), smoothstep(.3, .7, mk.b));` : ''}
          diffuseColor.rgb *= mix(vec3(1.), a, .86) * mix(.88, 1.1, big); }`)
      .replace('#include <emissivemap_fragment>', !m.emissiveMap ? '' : `#include <emissivemap_fragment>
        totalEmissiveRadiance *= .55 + .9 * vnoise(vWp.xz * .55 + vec2(uTime * .45, -uTime * .3)) + .12 * sin(uTime * 1.7);`)
      .replace('#include <opaque_fragment>', `${u.uShade.value ? '' : '//'} outgoingLight *= 1. - uShade * smoothstep(.42, .68, vnoise(vWp.xz * .07 + uTime * vec2(.055, .03)));
        #include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => ['ground', mask ? scaleB : '', hi, !!m.emissiveMap, !!u.uShade.value].join();
  return m;
}
