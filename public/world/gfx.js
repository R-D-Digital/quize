/* QuizE 3D – Grafik-Grundlagen: Zufall, Rauschen, handgemalte Texturen, Shader, Geometrie-Helfer */
import * as THREE from '../vendor/three/three.module.min.js';

export { THREE };

// ---------------------------------------------------------------- Zufall (deterministisch: alle sehen denselben Raum)
export function hashStr(s) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}
export function rng(seed) {
  let a = seed >>> 0 || 1;
  const r = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  r.range = (a0, b0) => a0 + (b0 - a0) * r();
  r.int = (a0, b0) => Math.floor(a0 + (b0 - a0 + 1) * r());
  r.pick = (arr) => arr[Math.floor(r() * arr.length)];
  return r;
}

// Wert-Rauschen (für Gelände und Verformungen)
function hash2(x, y) {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return s - Math.floor(s);
}
export function noise2(x, y) {
  const xi = Math.floor(x), yi = Math.floor(y);
  const xf = x - xi, yf = y - yi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  const a = hash2(xi, yi), b = hash2(xi + 1, yi), c = hash2(xi, yi + 1), d = hash2(xi + 1, yi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
export function fbm2(x, y, oct = 4) {
  let f = 0, amp = 0.5;
  for (let i = 0; i < oct; i++) { f += amp * noise2(x, y); x *= 2.03; y *= 2.03; amp *= 0.5; }
  return f;
}

// ---------------------------------------------------------------- Farben
export const col = (c) => new THREE.Color(c);
export function mixHex(a, b, t) { return '#' + col(a).lerp(col(b), t).getHexString(); }
export function jitterHex(c, r, amt = 0.08) {
  const k = col(c);
  const hsl = {};
  k.getHSL(hsl);
  k.setHSL((hsl.h + (r() - 0.5) * amt * 0.3 + 1) % 1, Math.min(1, Math.max(0, hsl.s + (r() - 0.5) * amt)), Math.min(1, Math.max(0, hsl.l + (r() - 0.5) * amt)));
  return '#' + k.getHexString();
}

// ---------------------------------------------------------------- Canvas-Malerei (Pinseltupfer → „handgemalt“)
export function canvas(w, h = w) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return c;
}
/** unregelmäßiger, weicher Pinseltupfer */
export function dab(ctx, x, y, rx, ry, ang, color, alpha) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(ang);
  ctx.globalAlpha = alpha;
  ctx.fillStyle = color;
  ctx.beginPath();
  const n = 9;
  for (let i = 0; i <= n; i++) {
    const a = (i / n) * Math.PI * 2;
    const k = 0.82 + 0.18 * Math.sin(a * 3 + x * 0.13 + y * 0.07);
    const px = Math.cos(a) * rx * k, py = Math.sin(a) * ry * k;
    if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}
/** kachelbare Maltextur: Grundfarbe + Schichten aus Tupfern */
export function paintTile(size, base, layers, r, opts = {}) {
  const c = canvas(size);
  const ctx = c.getContext('2d');
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, size, size);
  for (const L of layers) {
    const n = Math.round(L.n * (size / 512) * (size / 512));
    for (let i = 0; i < n; i++) {
      const x = r() * size, y = r() * size;
      const rad = (L.r[0] + r() * (L.r[1] - L.r[0])) * size / 512;
      const ry = rad * (L.stretch || 0.55 + r() * 0.4);
      const ang = L.angle != null ? L.angle + (r() - 0.5) * 0.5 : r() * Math.PI;
      const color = L.colors[Math.floor(r() * L.colors.length)];
      const a = L.a[0] + r() * (L.a[1] - L.a[0]);
      for (const ox of [-size, 0, size]) for (const oy of [-size, 0, size]) {
        if (x + ox < -rad * 2 || x + ox > size + rad * 2 || y + oy < -rad * 2 || y + oy > size + rad * 2) continue;
        dab(ctx, x + ox, y + oy, rad, ry, ang, color, a);
      }
    }
  }
  if (opts.after) opts.after(ctx, size);
  return texFrom(c, opts.repeat || 1);
}
export function texFrom(c, repeat = 1, srgb = true) {
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeat, repeat);
  t.anisotropy = 4;
  return t;
}

/** gemalte Steinquader (Tore, Säule, Mauern) */
export function stoneTexture(r, pal, size = 512) {
  const c = canvas(size);
  const ctx = c.getContext('2d');
  ctx.fillStyle = pal.mortar;
  ctx.fillRect(0, 0, size, size);
  const rows = 4, rh = size / rows;
  for (let row = 0; row < rows; row++) {
    const cols = 3 + (row % 2);
    const off = row % 2 ? rh * 0.6 : 0;
    const cw = size / cols;
    for (let k = -1; k <= cols; k++) {
      const x = k * cw + off, y = row * rh;
      const g = 5;
      const base = jitterHex(pal.stone, r, 0.12);
      ctx.fillStyle = base;
      roundRect(ctx, x + g, y + g, cw - g * 2, rh - g * 2, 14);
      ctx.fill();
      // Licht oben links, Schatten unten rechts (gemalte Kanten)
      ctx.lineWidth = 6;
      ctx.strokeStyle = 'rgba(255,255,255,.16)';
      ctx.beginPath(); ctx.moveTo(x + g + 8, y + rh - g - 6); ctx.lineTo(x + g + 6, y + g + 6); ctx.lineTo(x + cw - g - 8, y + g + 6); ctx.stroke();
      ctx.strokeStyle = 'rgba(0,0,0,.28)';
      ctx.beginPath(); ctx.moveTo(x + cw - g - 5, y + g + 8); ctx.lineTo(x + cw - g - 5, y + rh - g - 5); ctx.lineTo(x + g + 8, y + rh - g - 5); ctx.stroke();
      for (let d = 0; d < 26; d++) {
        dab(ctx, x + g + r() * (cw - g * 2), y + g + r() * (rh - g * 2), 6 + r() * 18, 4 + r() * 8, r() * 3, r() < 0.5 ? pal.light : pal.dark, 0.08 + r() * 0.12);
      }
      if (pal.moss && r() < 0.35) for (let d = 0; d < 10; d++) dab(ctx, x + g + r() * cw * 0.8, y + g + r() * 14, 6 + r() * 14, 3 + r() * 6, r(), pal.moss, 0.35);
    }
  }
  return texFrom(c);
}
export function roundRect(ctx, x, y, w, h, rad) {
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}
/** Vier einzelne Werksteine für die Torbögen. Lichtkanten und Kerben
 * gehören zum Stein und drehen sich beim Versetzen mit ihm. */
export function gateTexture(pal, seed) {
  const c = canvas(512), ctx = c.getContext('2d'), r = rng(seed);
  const polygon = (color, ...points) => {
    ctx.fillStyle = color;
    ctx.beginPath();
    for (let i = 0; i < points.length; i += 2) ctx.lineTo(points[i], points[i + 1]);
    ctx.closePath(); ctx.fill();
  };
  for (let i = 0; i < 4; i++) {
    ctx.save();
    ctx.translate((i % 2) * 256, Math.floor(i / 2) * 256);
    ctx.beginPath(); ctx.rect(0, 0, 256, 256); ctx.clip();
    ctx.fillStyle = mixHex(pal.dark, '#20192c', 0.53);
    ctx.fillRect(0, 0, 256, 256);
    const stone = jitterHex(pal.stone, r, 0.075);
    const top = mixHex(pal.light, '#ffe2ac', 0.23);
    const edge = mixHex(pal.dark, stone, 0.27);
    polygon(edge, 5, 23, 16, 5, 237, 5, 251, 19, 251, 235, 231, 251, 18, 251, 5, 234);
    polygon(top, 5, 23, 16, 5, 237, 5, 251, 19, 227, 25, 28, 29, 19, 230, 5, 234);
    const wash = ctx.createLinearGradient(64, 12, 144, 244);
    wash.addColorStop(0, mixHex(stone, top, 0.35));
    wash.addColorStop(0.45, stone);
    wash.addColorStop(1, mixHex(stone, pal.dark, 0.57));
    polygon(wash, 17, 34, 30, 18, 218, 16, 240, 33, 236, 214, 218, 234, 38, 237, 16, 222);
    for (let j = 0; j < 108; j++) {
      const x = r.range(19, 233), y = r.range(22, 231), w = r.range(3, 32);
      ctx.globalAlpha = r.range(0.04, 0.19);
      polygon(r() < 0.52 ? top : pal.dark, x - w, y + 6, x, y - 6, x + w, y - 10, x + w * 0.3, y + 2);
    }
    ctx.globalAlpha = 1;
    const x = r.range(48, 204);
    polygon(edge, x - 14, 5, x + 17, 5, x + 4, 23, x + 11, 40, x - 9, 77, x + 4, 41, x - 5, 27);
    polygon(top, x + 4, 23, x + 19, 6, x + 11, 40);
    for (let j = 0; j < 26; j++) {
      const u = r.range(25, 225), v = r.range(24, 226), w = r.range(1, 5);
      polygon(edge, u - w, v, u + w, v - 2, u, v + w);
      polygon(top, u, v + w, u + w, v - 2, u + 2, v + w + 1);
    }
    if (pal.moss && i === 1) for (let j = 0; j < 32; j++)
      dab(ctx, r.range(12, 92), r.range(10, 32), r.range(4, 16), r.range(3, 8), r(), pal.moss, 0.43);
    ctx.restore();
  }
  return texFrom(c);
}

let ROCK = null, LEAF = null, ROOF = null;
const keep = (t) => { t.userData.shared = true; return t; };
/** Gemalter Fels: breite, schräge Pinselflächen, kühle Schatten, warme Lichtkanten (für alle Räume dieselbe Textur) */
export function rockTexture() {
  if (ROCK) return ROCK;
  const r = rng(4711);
  return ROCK = keep(paintTile(512, '#dcd6dc', [
    { colors: ['#b3a8bd', '#c9c0cc', '#fff4e2'], n: 150, r: [40, 95], a: [0.25, 0.5], angle: -0.9, stretch: 0.42 },
    { colors: ['#fffaf0', '#f4e6d2'], n: 210, r: [14, 44], a: [0.35, 0.7], angle: -0.9, stretch: 0.2 },
    { colors: ['#94899f', '#a397ae'], n: 60, r: [26, 70], a: [0.2, 0.4], angle: -0.9, stretch: 0.2 },
    { colors: ['#ffffff'], n: 40, r: [12, 34], a: [0.4, 0.7], angle: -0.9, stretch: 0.13 },
  ], r));
}
/** Gemaltes Laub: Büschel aus einzelnen Blättern, oben hell, in den Lücken dunkel */
export function leafTexture() {
  if (LEAF) return LEAF;
  const r = rng(815), leaf = (ctx, x, y, s, a, color) => {
    ctx.save(); ctx.translate(x, y); ctx.rotate(a); ctx.fillStyle = color;
    ctx.beginPath(); ctx.moveTo(0, -s); ctx.quadraticCurveTo(s * 0.62, -s * 0.1, 0, s); ctx.quadraticCurveTo(-s * 0.62, -s * 0.1, 0, -s); ctx.fill(); ctx.restore();
  };
  return LEAF = keep(paintTile(256, '#8d8a96', [], r, { after(ctx, S) {
    for (let i = 0; i < 300; i++) {
      const x = r() * S, y = r() * S, s = 19 + r() * 17, a = (r() - 0.5) * 2.4, k = i / 300, v = Math.round(150 + k * 105 - r() * 24);
      for (const ox of [-S, 0, S]) for (const oy of [-S, 0, S]) if (x + ox > -30 && x + ox < S + 30 && y + oy > -30 && y + oy < S + 30) {
        leaf(ctx, x + ox + 2, y + oy + 4, s, a, 'rgba(60,50,80,.35)'); leaf(ctx, x + ox, y + oy, s, a, `rgb(${v},${v},${v - 14})`);
      }
    }
  } }));
}
/** Dachziegel (Schuppen) mit Lichtkante, für die Türmchen der Tore */
export function roofTexture() {
  if (ROOF) return ROOF;
  const c = canvas(256), ctx = c.getContext('2d'), r = rng(99);
  ctx.fillStyle = '#5f5870'; ctx.fillRect(0, 0, 256, 256);
  for (let row = 0; row < 7; row++) for (let i = -1; i < 7; i++) {
    const w = 256 / 6, x = i * w + (row % 2 ? w / 2 : 0), y = row * 42 - 26, v = 196 + Math.round(r() * 44);
    const g = ctx.createLinearGradient(0, y, 0, y + 62); g.addColorStop(0, `rgb(${v - 80},${v - 84},${v - 60})`); g.addColorStop(1, `rgb(${v + 14},${v + 14},${v + 10})`);
    ctx.beginPath(); ctx.moveTo(x + 1, y); ctx.lineTo(x + w - 1, y); ctx.lineTo(x + w - 1, y + 44); ctx.quadraticCurveTo(x + w / 2, y + 76, x + 1, y + 44); ctx.closePath();
    ctx.fillStyle = g; ctx.fill(); ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(40,28,60,.6)'; ctx.stroke();
  }
  return ROOF = keep(texFrom(c));
}

/** Holzbretter mit Maserung (Torflügel) */
export function woodTexture(r, base = '#7a4a26', size = 512) {
  const c = canvas(size);
  const ctx = c.getContext('2d');
  const planks = 5, pw = size / planks;
  for (let i = 0; i < planks; i++) {
    const timber = jitterHex(base, r, 0.085);
    const grain = ctx.createLinearGradient(i * pw, 0, (i + 1) * pw, 0);
    grain.addColorStop(0, '#331c1b');
    grain.addColorStop(0.08, mixHex(timber, '#ffc57c', 0.32));
    grain.addColorStop(0.15, mixHex(timber, '#ffc57c', 0.12));
    grain.addColorStop(0.74, timber);
    grain.addColorStop(1, mixHex(timber, '#291522', 0.69));
    ctx.fillStyle = grain;
    ctx.fillRect(i * pw, 0, pw, size);
    for (let k = 0; k < 40; k++) {
      const x = i * pw + 6 + r() * (pw - 12);
      ctx.strokeStyle = r() < 0.5 ? 'rgba(40,20,8,.25)' : 'rgba(255,220,170,.12)';
      ctx.lineWidth = 1 + r() * 3;
      ctx.beginPath();
      ctx.moveTo(x, 0);
      for (let y = 0; y <= size; y += 32) ctx.lineTo(x + Math.sin(y * 0.02 + k) * 3, y);
      ctx.stroke();
    }
    ctx.fillStyle = 'rgba(20,10,5,.55)';
    ctx.fillRect(i * pw, 0, 4, size);
    ctx.fillStyle = 'rgba(255,230,190,.12)';
    ctx.fillRect(i * pw + 4, 0, 3, size);
  }
  // Schatten unter den Beschlägen und am Boden, oben etwas dunkler im Bogen.
  const shade = ctx.createLinearGradient(0, 0, 0, size);
  shade.addColorStop(0, 'rgba(25,12,24,.65)');
  shade.addColorStop(0.35, 'rgba(25,12,24,0)');
  shade.addColorStop(0.8, 'rgba(25,12,24,0)');
  shade.addColorStop(1, 'rgba(25,12,24,.65)');
  ctx.fillStyle = shade; ctx.fillRect(0, 0, size, size);
  // Neutraler Abtastpunkt für Metallteile desselben Meshes.
  ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, 12, 12);
  return texFrom(c);
}

// ---------------------------------------------------------------- Texte als Textur (Säulen-Tafel, Torschilder, Namen)
const FONT = '"Trebuchet MS", "Segoe UI", system-ui, sans-serif';
const SERIF = 'Georgia, "Times New Roman", serif';
export function wrapLines(ctx, text, maxW) {
  const out = [];
  for (const para of String(text).split('\n')) {
    const words = para.split(/\s+/).filter(Boolean);
    let line = '';
    for (const w of words) {
      const t = line ? line + ' ' + w : w;
      if (ctx.measureText(t).width > maxW && line) { out.push(line); line = w; } else line = t;
    }
    if (line) out.push(line);
  }
  return out;
}
/** Text so groß wie möglich in eine Box setzen */
export function fitText(ctx, text, maxW, maxH, maxSize, minSize, weight = '800', family = FONT) {
  let size = maxSize, lines;
  for (; size >= minSize; size -= 4) {
    ctx.font = `${weight} ${size}px ${family}`;
    lines = wrapLines(ctx, text, maxW);
    if (lines.length * size * 1.18 <= maxH && lines.every((l) => ctx.measureText(l).width <= maxW)) break;
  }
  if (size < minSize) { size = minSize; ctx.font = `${weight} ${size}px ${family}`; lines = wrapLines(ctx, text, maxW); }
  return { size, lines };
}
/** Pergament-Tafel mit Frage (über der Säule); legend = Antworten (Farbe/Symbol) bzw. Skala */
export function scrollTexture(title, sub, accent = '#2f7fe0', legend = null) {
  const W = 2048;
  const LH = legend ? (legend.options ? (legend.options.length > 2 ? 380 : 210) : 300) : 0;
  const H = 1152 + LH;
  const c = canvas(W, H);
  const ctx = c.getContext('2d');
  const r = rng(hashStr(title || 'x'));
  parchment(ctx, 70, 70, W - 140, H - 140, r);
  const stud = goldFrame(ctx, 8, 8, W - 16, H - 16, 100, accent);
  for (const x of [W / 2]) for (const y of [70, H - 70]) stud(x, y, 74, accent);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  let top = 170;
  if (sub) {
    ctx.font = `700 64px ${SERIF}`;
    ctx.fillStyle = '#8a5a22';
    ctx.fillText(sub, W / 2, 205);
    top = 250;
  }
  const qH = H - LH - top - 165;
  const { size, lines } = fitText(ctx, title || '', W - 330, qH, 200, 48, '800');
  const lh = size * 1.18;
  const y0 = top + (qH - lines.length * lh) / 2 + lh / 2;
  lines.forEach((l, i) => {
    ctx.fillStyle = 'rgba(255,250,225,.75)'; ctx.fillText(l, W / 2, y0 + i * lh + 5);
    ctx.fillStyle = '#3b1d0c'; ctx.fillText(l, W / 2, y0 + i * lh);
  });
  if (legend) drawLegend(ctx, legend, 170, H - LH - 110, W - 340, LH);
  const t = texFrom(c, 1);
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  t.anisotropy = 8;
  t.userData = { aspect: W / H };
  return t;
}
/** Antwort-Legende unten auf der Tafel: Farbe + Symbol + Text (passt zu den Toren) bzw. Skala */
function drawLegend(ctx, lg, x, y, w, h) {
  ctx.save();
  if (lg.options) {
    const n = lg.options.length, cols = n > 2 ? 2 : n, rows = Math.ceil(n / cols);
    const gap = 28, cw = (w - gap * (cols - 1)) / cols, ch = (h - gap * (rows - 1)) / rows;
    lg.options.forEach((o, i) => {
      const cx = x + (i % cols) * (cw + gap), cy = y + Math.floor(i / cols) * (ch + gap);
      ctx.fillStyle = 'rgba(255,255,255,.55)';
      roundRect(ctx, cx, cy, cw, ch, 30); ctx.fill();
      ctx.lineWidth = 8; ctx.strokeStyle = o.color;
      roundRect(ctx, cx, cy, cw, ch, 30); ctx.stroke();
      ctx.fillStyle = o.color;
      roundRect(ctx, cx + 14, cy + 14, ch - 28, ch - 28, 22); ctx.fill();
      ctx.fillStyle = '#fff';
      drawShape(ctx, o.shape, cx + ch / 2, cy + ch / 2 + 4, (ch - 28) * 0.3);
      ctx.fillStyle = '#2b1a0c';
      ctx.textAlign = 'left';
      const { size, lines } = fitText(ctx, o.text, cw - ch - 30, ch - 24, 76, 30, '800');
      const lh = size * 1.1;
      lines.forEach((l, j) => ctx.fillText(l, cx + ch + 6, cy + ch / 2 - ((lines.length - 1) * lh) / 2 + j * lh));
    });
  } else if (lg.scale) {
    const { min, max, labels } = lg.scale;
    const n = max - min + 1, by = y + 40, bh = 90;
    const g = ctx.createLinearGradient(x, 0, x + w, 0);
    g.addColorStop(0, '#e0533d'); g.addColorStop(0.5, '#f2c14e'); g.addColorStop(1, '#3fb56a');
    ctx.fillStyle = g;
    roundRect(ctx, x, by, w, bh, 45); ctx.fill();
    ctx.font = `900 64px ${FONT}`;
    ctx.fillStyle = '#fff';
    ctx.textAlign = 'center';
    for (let i = 0; i < n; i++) {
      const px = x + 60 + (i / Math.max(1, n - 1)) * (w - 120);
      ctx.fillText(String(min + i), px, by + bh / 2 + 4);
    }
    ctx.fillStyle = '#5a3a18';
    ctx.font = `700 60px ${FONT}`;
    ctx.textAlign = 'left';
    if (labels && labels[0]) ctx.fillText('◀ ' + labels[0], x + 10, by + bh + 80, w / 2 - 20);
    ctx.textAlign = 'right';
    if (labels && labels[1]) ctx.fillText(labels[1] + ' ▶', x + w - 10, by + bh + 80, w / 2 - 20);
  }
  ctx.restore();
}
export function drawShape(ctx, shape, x, y, s) {
  ctx.beginPath();
  if (shape === 0) { ctx.moveTo(x, y - s); ctx.lineTo(x + s * 0.95, y + s * 0.75); ctx.lineTo(x - s * 0.95, y + s * 0.75); }
  else if (shape === 1) { ctx.moveTo(x, y - s); ctx.lineTo(x + s, y); ctx.lineTo(x, y + s); ctx.lineTo(x - s, y); }
  else if (shape === 2) ctx.arc(x, y, s * 0.85, 0, Math.PI * 2);
  else if (shape === 4) { for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, rr = i % 2 ? s * 0.42 : s; ctx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); } } // Stern
  else if (shape === 5) { for (let i = 0; i < 6; i++) { const a = i * Math.PI / 3; ctx.lineTo(x + Math.cos(a) * s * 0.9, y + Math.sin(a) * s * 0.9); } } // Sechseck
  else if (shape === 6) { for (let i = 0; i < 5; i++) { const a = -Math.PI / 2 + i * 2 * Math.PI / 5; ctx.lineTo(x + Math.cos(a) * s * 0.92, y + Math.sin(a) * s * 0.92); } } // Fünfeck
  else { const k = s * 0.78; ctx.rect(x - k, y - k, k * 2, k * 2); }
  ctx.closePath();
  ctx.fill();
}
// ---------------------------------------------------------------- Antwortschilder im Stil der Landschaft
const SIGN_DEFAULT = { edge: '#5a3218', gem: '#2f7fe0' };
/** Text so setzen, dass er in die Breite passt; liefert Zeilen + Schriftgröße für eine gegebene Höhe */
function layoutText(ctx, text, maxW, maxH, maxSize, minSize) {
  for (let size = maxSize; size >= minSize; size -= 4) {
    ctx.font = `800 ${size}px ${FONT}`;
    const lines = wrapLines(ctx, text, maxW);
    if (lines.length * size * 1.16 <= maxH && lines.every((l) => ctx.measureText(l).width <= maxW)) return { size, lines, ok: true };
  }
  ctx.font = `800 ${minSize}px ${FONT}`;
  return { size: minSize, lines: wrapLines(ctx, text, maxW), ok: false };
}
/** Gegossener Goldrahmen mit Eckbeschlägen und Edelsteinen. t = Breite, gem = Farbe der Steine */
export function goldFrame(ctx, x, y, w, h, t, gem = '#2f7fe0', wood = '#5a3218') {
  const ring = (d, lw, color) => { ctx.lineWidth = lw; ctx.strokeStyle = color; roundRect(ctx, x + d, y + d, w - 2 * d, h - 2 * d, t * 0.3); ctx.stroke(); };
  const gold = ctx.createLinearGradient(x, y, x + w * 0.25, y + h);
  for (const [f, c] of [[0, '#fff0b0'], [0.16, '#f2b843'], [0.5, '#c97f22'], [0.78, '#f0b545'], [1, '#8a4a14']]) gold.addColorStop(f, c);
  ring(t / 2, t, '#25110a');
  ring(t / 2, t * 0.8, gold);
  ring(t * 0.5, t * 0.4, '#2c150c');
  ring(t * 0.5, t * 0.3, wood);
  ring(t * 0.42, t * 0.06, mixHex(wood, '#ffd796', 0.45));
  ring(t * 0.14, t * 0.07, '#fff3c0');
  ring(t * 0.98, t * 0.14, 'rgba(50,22,8,.55)');
  const plate = (cx, cy, s, stone) => {
    const dia = (k, color) => { ctx.fillStyle = color; ctx.beginPath(); ctx.moveTo(cx, cy - k); ctx.lineTo(cx + k, cy); ctx.lineTo(cx, cy + k); ctx.lineTo(cx - k, cy); ctx.closePath(); ctx.fill(); };
    const facet = (k, a, b, color) => { ctx.fillStyle = color; ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(cx + a[0] * k, cy + a[1] * k); ctx.lineTo(cx + b[0] * k, cy + b[1] * k); ctx.closePath(); ctx.fill(); };
    const N = [0, -1], O = [1, 0], S = [0, 1], W = [-1, 0];
    dia(s * 1.12, '#25110a');
    facet(s, W, N, '#fff0b0'); facet(s, N, O, '#f2b843'); facet(s, O, S, '#96531a'); facet(s, S, W, '#d08a2a');
    dia(s * 0.6, '#2c150c');
    const k = s * 0.5;
    facet(k, W, N, mixHex(stone, '#ffffff', 0.65)); facet(k, N, O, mixHex(stone, '#ffffff', 0.2)); facet(k, O, S, mixHex(stone, '#120618', 0.45)); facet(k, S, W, stone);
  };
  for (const cx of [x + t * 0.62, x + w - t * 0.62]) for (const cy of [y + t * 0.62, y + h - t * 0.62]) plate(cx, cy, t * 0.95, gem);
  return plate;
}
/** Pergament mit gebräunten Rändern (tint = eingefärbtes Papier, z. B. grün für die Lösung) */
export function parchment(ctx, x, y, w, h, r, tint = null) {
  ctx.save();
  ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip();
  const g = ctx.createLinearGradient(0, y, 0, y + h);
  g.addColorStop(0, tint ? mixHex(tint, '#ffffff', 0.14) : '#f9dfa0'); g.addColorStop(0.55, tint || '#eec778'); g.addColorStop(1, tint ? mixHex(tint, '#0a0614', 0.3) : '#d79f4c');
  ctx.fillStyle = g; ctx.fillRect(x, y, w, h);
  const hi = tint ? mixHex(tint, '#ffffff', 0.3) : '#ffeebb', lo = tint ? mixHex(tint, '#0a0614', 0.35) : '#bf8238';
  for (let i = 0; i < 90; i++) dab(ctx, x + r() * w, y + r() * h, 24 + r() * 90, 8 + r() * 26, (r() - 0.5) * 0.7, r() < 0.55 ? hi : lo, 0.07 + r() * 0.1);
  // gebräunte, unruhige Ränder
  const dark = tint ? mixHex(tint, '#0a0614', 0.6) : '#8a4d1c';
  for (let i = 0; i < 190; i++) {
    const e = i % 4, f = r(), rad = 14 + r() * 38;
    dab(ctx, e < 2 ? x + f * w : e === 2 ? x : x + w, e < 2 ? (e ? y + h : y) : y + f * h, rad * (e < 2 ? 1.7 : 0.7), rad * (e < 2 ? 0.7 : 1.7), 0, dark, 0.13);
  }
  ctx.restore();
}
/** Wappenschild mit Goldrand und Buchstabe bzw. ✓/✗ in der Antwortfarbe; s = halbe Höhe */
export function paintCrest(ctx, cx, cy, s, color, letter) {
  const path = (k) => {
    const w = s * 0.86 * k, h = s * k;
    ctx.beginPath();
    ctx.moveTo(cx, cy - h); ctx.quadraticCurveTo(cx + w * 0.5, cy - h * 0.8, cx + w, cy - h * 0.86);
    ctx.quadraticCurveTo(cx + w * 1.06, cy + h * 0.42, cx, cy + h);
    ctx.quadraticCurveTo(cx - w * 1.06, cy + h * 0.42, cx - w, cy - h * 0.86);
    ctx.quadraticCurveTo(cx - w * 0.5, cy - h * 0.8, cx, cy - h);
    ctx.closePath();
  };
  const gold = ctx.createLinearGradient(cx - s, cy - s, cx + s, cy + s);
  for (const [f, c] of [[0, '#fff3bd'], [0.35, '#f0b33e'], [0.7, '#b96f1d'], [1, '#7a3f12']]) gold.addColorStop(f, c);
  path(1); ctx.fillStyle = '#25110a'; ctx.fill();
  path(0.95); ctx.fillStyle = gold; ctx.fill();
  path(0.8); ctx.fillStyle = '#25110a'; ctx.fill();
  const g = ctx.createLinearGradient(0, cy - s, 0, cy + s);
  g.addColorStop(0, mixHex(color, '#ffffff', 0.3)); g.addColorStop(0.45, color); g.addColorStop(1, mixHex(color, '#12061c', 0.5));
  path(0.75); ctx.fillStyle = g; ctx.fill();
  // gemalter Lichtstreifen auf der linken Hälfte
  ctx.save(); path(0.75); ctx.clip();
  ctx.fillStyle = 'rgba(255,255,255,.14)'; ctx.fillRect(cx - s, cy - s, s, s * 2);
  ctx.restore();
  if (!letter) return;
  ctx.save();
  ctx.font = `900 ${Math.round(s * (letter.length > 1 ? 0.62 : 0.95))}px ${FONT}`;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
  ctx.lineWidth = s * 0.17; ctx.strokeStyle = 'rgba(30,10,20,.8)';
  ctx.strokeText(letter, cx, cy - s * 0.06); ctx.fillStyle = '#fffaf0'; ctx.fillText(letter, cx, cy - s * 0.06);
  ctx.restore();
}
const FRAME = 62;
/** Schild: Pergament im Goldrahmen; Rahmenholz und Edelsteine je Landschaft */
function paintSignBase(ctx, W, H, st, r) {
  parchment(ctx, FRAME * 0.7, FRAME * 0.7, W - FRAME * 1.4, H - FRAME * 1.4, r, st.paper || null);
  goldFrame(ctx, 6, 6, W - 12, H - 12, FRAME, st.gem || '#2f7fe0', st.edge || '#5a3218');
}
/** Schrift: dunkle Tinte auf Pergament mit heller Kante, auf farbigem Papier hell mit dunklem Rand */
function signInk(ctx, st, text, x, y, size = 80) {
  if (st.paper) {
    ctx.lineJoin = 'round'; ctx.lineWidth = Math.max(5, size * 0.12); ctx.strokeStyle = 'rgba(12,8,20,.7)';
    ctx.strokeText(text, x, y); ctx.fillStyle = '#fffaf0'; ctx.fillText(text, x, y);
  } else {
    ctx.fillStyle = 'rgba(255,250,225,.75)'; ctx.fillText(text, x, y + Math.max(2, size * 0.03));
    ctx.fillStyle = '#3b1d0c'; ctx.fillText(text, x, y);
  }
}
// Antwortschild im Hochformat (füllt die Nische neben dem Tor): Text mittig – welches Tor gemeint ist, sieht man an der Nische
export const SIGN_TEX_W = 1024, SIGN_TEX_H = 1072, SIGN_WIDE_H = 610; // SIGN_WIDE_H: Querformat für den Beamer
/** Bereich für Text/Bild (innerhalb des Rahmens) */
const CREST = 112; // halbe Höhe des Wappens oben auf dem Schild
const signArea = (W, H, crest) => { const y = crest ? CREST * 2 + 34 : 84; const m = H < W * 0.8 ? 62 : 84; return { x: m, y, w: W - 2 * m, h: H - y - m }; }; // Querformat: schmalerer Rand
/** Wappen in der Antwortfarbe oben auf dem Schild – dasselbe wie am Tor und in den Knöpfen am Handy */
function signCrest(ctx, W, opt) { if (opt.color) paintCrest(ctx, W / 2, CREST + 20, CREST, opt.color, opt.letter); }
function finishSign(c) {
  const t = texFrom(c, 1);
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  t.anisotropy = 8;
  t.userData = { aspect: c.width / c.height };
  return t;
}
/** Antwortschild (einfacher Text, sofort). Formeln/Bilder folgen über answerSignRich. */
export function answerSignTexture(opt, sign, wide = false) {
  const st = { ...SIGN_DEFAULT, ...(sign || {}) };
  const W = SIGN_TEX_W, H = wide ? SIGN_WIDE_H : SIGN_TEX_H;
  const c = canvas(W, H);
  const ctx = c.getContext('2d');
  const text = opt.text || (opt.image ? '' : opt.letter) || '';
  paintSignBase(ctx, W, H, st, rng(hashStr(text + st.edge)));
  signCrest(ctx, W, opt);
  const a = signArea(W, H, !!opt.color);
  if (text) {
    // lange Einzelwörter werden schmaler gesetzt statt winzig (aus der letzten Reihe lesbar)
    const sx = /\S{12,}/.test(text) ? 0.8 : 1;
    const L = layoutText(ctx, text, a.w / sx, a.h, text.length <= 6 ? 250 : 190, 40);
    ctx.font = `800 ${L.size}px ${FONT}`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    const lh = L.size * 1.16;
    const y0 = a.y + a.h / 2 - ((L.lines.length - 1) * lh) / 2;
    ctx.save(); ctx.translate(W / 2, 0); ctx.scale(sx, 1);
    L.lines.forEach((l, k) => signInk(ctx, st, l, 0, y0 + k * lh, L.size));
    ctx.restore();
  }
  return finishSign(c);
}
/** Schild an den Enden der Skala (Zahl groß, Beschriftung darunter) im selben Stil */
export function scaleSignTexture(text, num, sign) {
  const st = { ...SIGN_DEFAULT, ...(sign || {}) };
  const W = 768, meas = canvas(8).getContext('2d');
  let H = 320, L = null;
  for (const h of [320, 400, 490]) { L = layoutText(meas, text || '', W - 120, h - 210, 70, 40); H = h; if (L.ok) break; }
  const c = canvas(W, H);
  const ctx = c.getContext('2d');
  paintSignBase(ctx, W, H, st, rng(hashStr(text + num)));
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  // Nur eine Zahl: groß und mittig (gut lesbar aus der Ferne); mit Beschriftung: Zahl oben
  const fit = (max) => { ctx.font = `900 ${max}px ${FONT}`; const w = ctx.measureText(String(num)).width; return Math.max(40, Math.min(max, Math.floor(max * (W - 130) / (w || 1)))); };
  if (!text) {
    ctx.font = `900 ${fit(190)}px ${FONT}`;
    signInk(ctx, st, num, W / 2, H / 2 + 6, 190);
  } else {
    ctx.font = `900 ${fit(126)}px ${FONT}`;
    signInk(ctx, st, num, W / 2, 118, 126);
  }
  ctx.font = `800 ${L.size}px ${FONT}`;
  const lh = L.size * 1.14;
  L.lines.forEach((l, i) => signInk(ctx, st, l, W / 2, 164 + (H - 236) / 2 - ((L.lines.length - 1) * lh) / 2 + i * lh));
  const t = texFrom(c, 1);
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  t.userData = { aspect: W / H };
  return t;
}
// ---------------------------------------------------------------- Formeln & Formatierung auf Texturen
// KaTeX erzeugt HTML. Für WebGL braucht es ein Bild: Der Text wird unsichtbar im DOM gesetzt (gleiche
// Schrift, KaTeX-Schriften), dann werden Zeichen, Bruchstriche und Wurzel-Pfade an ihren gemessenen
// Positionen auf die Leinwand gemalt. Keine fremde Bibliothek, kein „verschmutztes“ Canvas.
const RICH_RE = /\$|\*\*|__|(^|\s)\*\S/;
export const needsRich = (t) => RICH_RE.test(String(t || ''));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function katexReady() {
  if (typeof loadKatex !== 'function') return false;
  loadKatex();
  for (let i = 0; i < 150; i++) {
    if (typeof katexState !== 'undefined' && katexState === 2) return true;
    await sleep(100);
  }
  return false;
}
function overflowClip(el, stop) {
  for (let p = el.parentElement; p && p !== stop; p = p.parentElement) {
    const cs = getComputedStyle(p);
    if (cs.overflow === 'hidden' || cs.overflowX === 'hidden') return p.getBoundingClientRect();
  }
  return null;
}
/**
 * Formatierten Text (Markdown-Fett, LaTeX) in eine Box der Leinwand setzen – so groß wie möglich.
 * paint(text, x, y, size) zeichnet einen Textabschnitt (Grundlinie y) im Stil des Schilds,
 * fill = Farbe für Linien/Pfade. Rückgabe: { ok, size }.
 */
export async function drawRich(ctx, text, box, { paint, fill, maxSize = 104, minSize = 40, align = 'left', measureOnly = false }) {
  if (/\$/.test(text)) await katexReady();
  const host = document.createElement('div');
  host.style.cssText = `position:fixed;left:-20000px;top:0;width:${box.w}px;opacity:0;pointer-events:none;font-family:${FONT};font-weight:800;line-height:1.16;text-align:${align};overflow-wrap:normal;word-break:normal;hyphens:manual;white-space:normal;`;
  const el = typeof rich === 'function' ? rich('div', text) : Object.assign(document.createElement('div'), { textContent: text });
  host.append(el);
  document.body.append(host);
  try {
    const fits = (size) => { host.style.fontSize = size + 'px'; return host.scrollHeight <= box.h && host.scrollWidth <= box.w + 1; };
    let size = maxSize;
    fits(size);
    if (document.fonts && document.fonts.ready) { try { await document.fonts.ready; } catch { /* egal */ } }
    while (size > minSize && !fits(size)) size -= 4;
    const ok = fits(size);
    // passt ein einzelnes Wort selbst in der kleinsten Schrift nicht, darf es umbrechen
    if (!ok) { host.style.overflowWrap = 'anywhere'; fits(size); }
    if (measureOnly) return { ok, size, h: host.scrollHeight };
    const base = host.getBoundingClientRect();
    const ox = box.x - base.left, oy = box.y + Math.max(0, (box.h - host.scrollHeight) / 2) - base.top;
    ctx.save();
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    // Linien (Bruchstrich, Über-/Unterstreichung)
    for (const e of host.querySelectorAll('*')) {
      if (e.closest('.katex-mathml')) continue;
      const cs = getComputedStyle(e);
      for (const side of ['Bottom', 'Top']) {
        const bw = parseFloat(cs['border' + side + 'Width']);
        if (!(bw > 0) || cs['border' + side + 'Style'] === 'none') continue;
        const r = e.getBoundingClientRect();
        if (r.width < 1) continue;
        ctx.fillStyle = fill;
        ctx.fillRect(r.left + ox, (side === 'Bottom' ? r.bottom - bw : r.top) + oy, r.width, Math.max(1.5, bw));
      }
    }
    // SVG-Teile von KaTeX (Wurzel, lange Pfeile, Klammern)
    for (const svg of host.querySelectorAll('svg')) {
      if (svg.closest('.katex-mathml')) continue;
      const r = svg.getBoundingClientRect();
      if (r.width < 1 || r.height < 1) continue;
      const vb = (svg.getAttribute('viewBox') || `0 0 ${r.width} ${r.height}`).split(/[\s,]+/).map(Number);
      const par = svg.getAttribute('preserveAspectRatio') || 'xMidYMid meet';
      let sx = r.width / vb[2], sy = r.height / vb[3];
      if (!/none/.test(par)) { const s = /slice/.test(par) ? Math.max(sx, sy) : Math.min(sx, sy); sx = sy = s; }
      const clip = overflowClip(svg, host);
      ctx.save();
      ctx.beginPath();
      if (clip) ctx.rect(clip.left + ox, clip.top + oy, clip.width, clip.height); else ctx.rect(r.left + ox, r.top + oy, r.width, r.height);
      ctx.clip();
      ctx.translate(r.left + ox, r.top + oy);
      ctx.scale(sx, sy);
      ctx.translate(-vb[0], -vb[1]);
      ctx.fillStyle = fill;
      for (const pth of svg.querySelectorAll('path')) { try { ctx.fill(new Path2D(pth.getAttribute('d'))); } catch { /* alter Browser */ } }
      ctx.restore();
    }
    // Text: Zeichen für Zeichen messen, zu Abschnitten je Zeile zusammenfassen
    const walker = document.createTreeWalker(host, NodeFilter.SHOW_TEXT);
    const range = document.createRange();
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      if (!n.nodeValue.trim() || (n.parentElement && n.parentElement.closest('.katex-mathml'))) continue;
      const cs = getComputedStyle(n.parentElement);
      ctx.font = `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
      const fs = parseFloat(cs.fontSize);
      let run = '', rx = 0, rtop = null;
      const flush = () => {
        if (run.trim()) {
          const m = ctx.measureText(run);
          const asc = m.fontBoundingBoxAscent || fs * 0.8;
          paint(run, rx + ox, rtop + asc + oy, fs);
        }
        run = '';
      };
      const s = n.nodeValue;
      for (let i = 0; i < s.length; i++) {
        range.setStart(n, i); range.setEnd(n, i + 1);
        const rr = range.getClientRects()[0];
        if (!rr) continue;
        if (rtop === null || Math.abs(rr.top - rtop) > fs * 0.4) { flush(); rx = rr.left; rtop = rr.top; }
        run += s[i];
      }
      flush();
    }
    ctx.restore();
    return { ok, size };
  } finally {
    host.remove();
  }
}
function loadImg(url) {
  return new Promise((resolve) => {
    if (!url) return resolve(null);
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = url;
  });
}
/** Bild im Rahmen aufs Schild (passend skaliert) */
function drawFramedImage(ctx, img, x, y, w, h, st) {
  const s = Math.min(w / img.width, h / img.height);
  const iw = img.width * s, ih = img.height * s;
  const ix = x + (w - iw) / 2, iy = y + (h - ih) / 2;
  ctx.fillStyle = 'rgba(0,0,0,.35)'; roundRect(ctx, ix - 8, iy - 2, iw + 20, ih + 20, 16); ctx.fill();
  ctx.fillStyle = '#fff6dc'; roundRect(ctx, ix - 10, iy - 10, iw + 20, ih + 20, 14); ctx.fill();
  ctx.drawImage(img, ix, iy, iw, ih);
  ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(0,0,0,.25)'; ctx.strokeRect(ix, iy, iw, ih);
}
/**
 * Antwortschild mit Formeln und/oder Bild (gleiches Hochformat). Liefert eine neue Textur oder null.
 * Wird nachgeladen: zuerst steht das einfache Schild, dann wird es ersetzt.
 */
export async function answerSignRich(opt, sign, wide = false) {
  const st = { ...SIGN_DEFAULT, ...(sign || {}) };
  const raw = opt.raw != null ? String(opt.raw) : opt.text || '';
  const img = await loadImg(opt.image);
  if (!img && !needsRich(raw)) return null;
  const W = SIGN_TEX_W, H = wide ? SIGN_WIDE_H : SIGN_TEX_H;
  const hasText = !!raw.trim();
  const c = canvas(W, H);
  const ctx = c.getContext('2d');
  paintSignBase(ctx, W, H, st, rng(hashStr(raw + st.edge)));
  signCrest(ctx, W, opt);
  const a = signArea(W, H, !!opt.color);
  let ta = a;
  if (img) {
    const ih = hasText ? Math.round(a.h * 0.52) : a.h;
    drawFramedImage(ctx, img, a.x + 20, a.y + 10, a.w - 40, ih - 20, st);
    ta = { x: a.x, y: a.y + ih + 10, w: a.w, h: a.h - ih - 10 };
  }
  if (hasText) {
    const paint = (t, x, y, fs) => signInk(ctx, st, t, x, y, fs);
    await drawRich(ctx, raw, ta, { paint, fill: st.paper ? '#fffaf0' : '#3b1d0c', maxSize: img ? 104 : 160, minSize: 36, align: 'center' });
  }
  return finishSign(c);
}
/** Frage mit Formeln auf der Pergament-Tafel (eigenes Tempo) */
export async function scrollRich(title, sub) {
  if (!needsRich(title)) return null;
  const tex = scrollTexture('', sub, undefined, null);
  const c = tex.image;
  const ctx = c.getContext('2d');
  const top = sub ? 250 : 170;
  await drawRich(ctx, title, { x: 165, y: top, w: c.width - 330, h: c.height - top - 165 }, {
    paint: (t, x, y) => { ctx.fillStyle = '#3a2410'; ctx.fillText(t, x, y); },
    fill: '#3a2410', maxSize: 200, minSize: 48, align: 'center',
  });
  tex.needsUpdate = true;
  return tex;
}
/** Namensschild über einer Figur; team = { color } (Teams gegeneinander): Schild in hellerer Teamfarbe mit dunkler
 *  Schrift in derselben Farbfamilie (ohne Symbol – die Farbe sagt alles), das eigene zusätzlich mit kräftigem Rand */
export function nameTexture(name, mine, team = null) {
  const c = canvas(512, 128);
  const ctx = c.getContext('2d');
  ctx.font = `800 64px ${FONT}`;
  const w = Math.min(480, ctx.measureText(name).width + 60);
  ctx.fillStyle = team ? mixHex(team.hex || team.color, '#ffffff', 0.62) : mine ? 'rgba(255,200,60,.95)' : 'rgba(20,16,30,.62)';
  roundRect(ctx, 256 - w / 2, 18, w, 92, 46); ctx.fill();
  if (team && mine) { ctx.lineWidth = 10; ctx.strokeStyle = team.hex || team.color; ctx.stroke(); }
  ctx.fillStyle = team ? mixHex(team.hex || team.color, '#000000', 0.62) : mine ? '#2b1a00' : '#fff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(name, 256, 66, 440);
  const t = texFrom(c, 1);
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  return t;
}

// ---------------------------------------------------------------- Shader-Bausteine
export const U = { uTime: { value: 0 }, uGust: { value: 0 }, uWindDir: { value: new THREE.Vector2(1, 0) } }; // gemeinsame Zeit für Wind, Wasser, Portale …; Sturm-Ereignis biegt Pflanzen

export const NOISE_GLSL = `
float h21(vec2 p){ p = fract(p*vec2(123.34, 456.21)); p += dot(p, p+45.32); return fract(p.x*p.y); }
float vnoise(vec2 p){ vec2 i=floor(p), f=fract(p); vec2 u=f*f*(3.-2.*f);
  return mix(mix(h21(i),h21(i+vec2(1,0)),u.x), mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),u.x), u.y); }
float fbm(vec2 p){ float f=0., a=.5; for(int i=0;i<4;i++){ f+=a*vnoise(p); p*=2.03; a*=.5; } return f; }
`;

/** Wind: Gras, Blätter und Fahnen wiegen sich (Lambert-Material erweitern) */
export function windify(mat, strength = 0.12, heightScale = 1) {
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = U.uTime;
    sh.uniforms.uGust = U.uGust;
    sh.uniforms.uWindDir = U.uWindDir;
    sh.vertexShader = 'uniform float uTime, uGust; uniform vec2 uWindDir;\n' + sh.vertexShader.replace('#include <begin_vertex>', `
      #include <begin_vertex>
      {
        vec3 wp = position;
        #ifdef USE_INSTANCING
          wp = (instanceMatrix * vec4(position, 1.0)).xyz;
        #endif
        wp = (modelMatrix * vec4(wp, 1.0)).xyz;
        float bend = max(0.0, position.y * ${heightScale.toFixed(3)});
        bend *= bend;
        float w = sin(uTime * 1.7 + wp.x * 0.35 + wp.z * 0.27) * 0.6 + sin(uTime * 3.1 + wp.x * 0.9) * 0.25;
        transformed.x += w * ${strength.toFixed(3)} * bend;
        transformed.z += cos(uTime * 1.3 + wp.z * 0.4) * ${(strength * 0.6).toFixed(3)} * bend;
        // Sturm (Ereignis): stark in Windrichtung biegen, böig flattern
        float gst = uGust * (0.75 + 0.25 * sin(uTime * 6.0 + wp.x * 0.5));
        transformed.xz += uWindDir * gst * ${(strength * 5).toFixed(3)} * bend + vec2(w, -w) * gst * ${(strength * 2).toFixed(3)} * bend;
      }`);
  };
  mat.customProgramCacheKey = () => 'wind' + strength + ':' + heightScale;
  return mat;
}

/** Himmelskuppel: Verlauf, Sonne, gemalte Wolken, Sterne */
export function skyMaterial(p) {
  return new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: {
      uTime: U.uTime,
      top: { value: col(p.top) }, mid: { value: col(p.mid) }, bot: { value: col(p.bottom) },
      sunDir: { value: new THREE.Vector3(...p.sunDir).normalize() }, sunCol: { value: col(p.sunColor) },
      cloudCol: { value: col(p.cloud || '#ffffff') }, cloudAmt: { value: p.clouds ?? 0.6 }, stars: { value: p.stars || 0 },
      aurora: { value: p.aurora || 0 },
    },
    vertexShader: `varying vec3 vDir; void main(){ vDir = position; vec4 p = projectionMatrix * modelViewMatrix * vec4(position,1.); gl_Position = p.xyww; }`,
    fragmentShader: `${NOISE_GLSL}
      varying vec3 vDir; uniform vec3 top, mid, bot, sunDir, sunCol, cloudCol; uniform float uTime, cloudAmt, stars, aurora;
      void main(){
        vec3 d = normalize(vDir); float h = d.y;
        vec3 c = h > 0. ? mix(mid, top, pow(clamp(h,0.,1.), .55)) : mix(mid, bot, pow(clamp(-h,0.,1.), .4));
        float s = max(dot(d, normalize(sunDir)), 0.);
        c += sunCol * (pow(s, 900.) * 3. + pow(s, 12.) * .35 + pow(s, 3.) * .12);
        if (h > -0.05) {
          vec2 cp = d.xz / (h + .18) * 1.4 + vec2(uTime * .006, uTime * .002);
          float n = fbm(cp) * .75 + fbm(cp * 2.7 + 3.1) * .35;
          float cl = smoothstep(.48, .85, n) * smoothstep(-.02, .25, h) * cloudAmt;
          vec3 lit = mix(cloudCol * .78, cloudCol * 1.08 + sunCol * .25 * pow(s, 4.), smoothstep(.5, .9, n));
          c = mix(c, lit, cl);
        }
        if (stars > 0.) {
          vec3 g = floor(d * 160.); float st = step(.9975, h21(g.xy + g.z * 7.1)) * smoothstep(0., .3, h);
          st *= .6 + .4 * sin(uTime * 2. + g.x * 3.);
          c += vec3(st) * stars;
        }
        if (aurora > 0. && h > 0.) {
          float band = sin(d.x * 5. + fbm(d.xz * 3. + uTime * .05) * 4.) * .5 + .5;
          float a = smoothstep(.05, .35, h) * (1. - smoothstep(.35, .8, h)) * band;
          c += mix(vec3(.1, .9, .6), vec3(.6, .3, 1.), d.z * .5 + .5) * a * aurora * .55;
        }
        gl_FragColor = vec4(c, 1.);
        #include <colorspace_fragment>
      }`,
  });
}

/** Wasser- bzw. Lavafläche (stilisiert, bewegt) */
export function liquidMaterial(p) {
  const lava = !!p.lava;
  const m = new THREE.ShaderMaterial({
    fog: true, transparent: !lava, depthWrite: lava,
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {
      cA: { value: col(p.a) }, cB: { value: col(p.b) }, cF: { value: col(p.foam) }, lava: { value: lava ? 1 : 0 }, alpha: { value: p.alpha ?? 0.92 },
    }]),
    vertexShader: `varying vec2 vW;
      #include <fog_pars_vertex>
      void main(){
        vec4 wp = modelMatrix * vec4(position, 1.);
        vW = wp.xz;
        vec4 mvPosition = viewMatrix * wp;
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: `${NOISE_GLSL}
      uniform float uTime, lava, alpha; uniform vec3 cA, cB, cF; varying vec2 vW;
      #include <fog_pars_fragment>
      void main(){
        vec2 p = vW * .09;
        float t = uTime * (lava > .5 ? .05 : .12);
        float n = fbm(p + vec2(t, t * .7)) + fbm(p * 2.3 - vec2(t * 1.3, t * .4)) * .5;
        vec3 c = mix(cA, cB, smoothstep(.45, 1.15, n));
        float band = smoothstep(.44, .49, abs(fract(n * 3. - uTime * (lava > .5 ? .05 : .15)) - .5)); // nur schmale Schaumlinien
        c = mix(c, cF, band * (lava > .5 ? .9 : .55));
        if (lava > .5) { float hot = smoothstep(.7, 1.2, n); c += cF * hot * .8; }
        gl_FragColor = vec4(c, lava > .5 ? 1. : alpha);
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`,
  });
  m.uniforms.uTime = U.uTime;
  return m;
}

/** leuchtender Runenkreis vor einem Tor (Fortschritt beim Draufstehen) */
export function runeMaterial(color) {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, premultipliedAlpha: true, fog: false,
    uniforms: { uTime: U.uTime, c: { value: col(color) }, prog: { value: 0 }, act: { value: 1 }, hot: { value: 0 }, bad: { value: 0 } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }',
    fragmentShader: `varying vec2 vUv; uniform float uTime, prog, act, hot, bad; uniform vec3 c;
      float band(float r, float a, float b, float s){ return smoothstep(a - s, a, r) * (1. - smoothstep(b, b + s, r)); }
      void main(){
        vec2 p = vUv * 2. - 1.; float r = length(p); float a = atan(p.y, p.x);
        float outer = band(r, .88, .93, .02);
        float inner = band(r, .62, .655, .015);
        float runes = band(r, .7, .82, .015) * step(.35, fract(a * 9.5492 + uTime * .15)) * (.55 + .45 * sin(a * 40.));
        float spin = band(r, .955, .975, .012) * step(.5, fract(a * 3.8197 - uTime * .6));
        float pr = band(r, .86, .98, .02) * step(fract(-a / 6.28318 + .25), prog);
        float glow = (1. - smoothstep(0., 1., r)) * .22;
        float pulse = .75 + .25 * sin(uTime * 3.);
        vec3 cc = mix(c, vec3(1., .2, .15), bad);
        vec3 o = cc * (outer + inner * .8 + runes * .7 + spin * .5 + glow * (1. + hot * 2.)) * pulse * (0.35 + act * 0.65);
        o += mix(vec3(1., .95, .7), cc, .3) * pr * 1.6;
        o *= 1. + hot * .8;
        // Leuchten addieren, darunter den Boden nur im Runenband abdunkeln.
        float shade = band(r, .60, .94, .055) * .52;
        gl_FragColor = vec4(o, shade);
      }`,
  });
}

/** wirbelndes Portal im geöffneten Tor */
export function portalMaterial(colorA, colorB) {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false,
    uniforms: { uTime: U.uTime, a: { value: col(colorA) }, b: { value: col(colorB) }, open: { value: 0 }, aspect: { value: 0.8 } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }',
    fragmentShader: `${NOISE_GLSL}
      varying vec2 vUv; uniform float uTime, open, aspect; uniform vec3 a, b;
      void main(){
        vec2 q = vUv * 2. - 1.; q.x *= aspect;
        // Bogenform: unten rechteckig, oben rund
        float top = 1. - aspect;
        float inside = q.y < top ? step(abs(q.x), aspect) : step(length(vec2(q.x, q.y - top)), aspect);
        vec2 c = vec2(q.x, q.y - top * .5);
        float r = length(c); float ang = atan(c.y, c.x);
        float sw = sin(ang * 3. + r * 9. - uTime * 3.2 + fbm(c * 3. + uTime * .3) * 3.) * .5 + .5;
        vec3 col = mix(a, b, sw);
        col += vec3(1.) * pow(max(0., 1. - r * 1.1), 3.) * .9;
        float edge = smoothstep(1.3, .2, r);
        float al = inside * open * (.55 + .45 * sw) * (.35 + .65 * edge);
        gl_FragColor = vec4(col * (1.2 + .4 * sin(uTime * 2.)), al);
        #include <colorspace_fragment>
      }`,
  });
}

/** Flamme: eine Fläche (FLAME_W × FLAME_H), die sich zur Kamera dreht – mit Glutkern, Zungen, Lichtschein und Funken */
export const FLAME_W = 2.4, FLAME_H = 3.4;
export function flameMaterial(c1 = '#ff5a12', c2 = '#ffe38a') {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, premultipliedAlpha: true, side: THREE.DoubleSide, fog: false,
    uniforms: { uTime: U.uTime, c1: { value: col(c1) }, c2: { value: col(c2) }, seed: { value: Math.random() * 10 } },
    vertexShader: `varying vec2 vP; void main(){
      vP = position.xy; vec3 c = (modelMatrix * vec4(0., 0., 0., 1.)).xyz;
      vec3 to = normalize(cameraPosition - c), side = normalize(vec3(to.z, 0., -to.x) + vec3(1e-4, 0., 0.));
      vec3 up = normalize(mix(vec3(0., 1., 0.), cross(to, side), .35)); // von oben gesehen kippt sie etwas mit
      gl_Position = projectionMatrix * viewMatrix * vec4(c + side * position.x * length(modelMatrix[0].xyz) + up * position.y * length(modelMatrix[1].xyz), 1.); }`,
    fragmentShader: `${NOISE_GLSL}
      varying vec2 vP; uniform float uTime, seed; uniform vec3 c1, c2;
      void main(){
        float t = uTime + seed * 7.; vec2 p = vP; float y = (p.y + .72) / 1.5;
        float n = fbm(vec2(p.x * 2.6 + seed, p.y * 1.9 - t * 2.4));
        p.x += (n - .47) * .75 * clamp(y, 0., 1.2) + sin(t * 3.1 + p.y * 2.) * .05 * y;
        float tip = y + (vnoise(vec2(p.x * 5. + seed, t * 2.7)) - .4) * .55 * y;       // einzelne Zungen
        float w = .34 * smoothstep(-.06, .16, y) * pow(max(0., 1. - tip), .72);
        float f = w > .004 ? clamp(1. - abs(p.x) / w, 0., 1.) : 0.;
        float a = smoothstep(.0, .16, f), mid = smoothstep(.3, .46, f), core = smoothstep(.62, .8, f) * (1. - smoothstep(.45, .8, y));
        vec3 c = c1 * 1.15 * a; c = mix(c, mix(c1, c2, .4) * 1.2, mid); c = mix(c, mix(c2, c1, .12) * 1.3, core);
        float r = length(vP + vec2(0., .28)), glow = pow(max(0., 1. - r / 1.2), 2.2) * (.26 + .05 * sin(t * 9.) + .04 * sin(t * 5.3));
        c += mix(c1, c2, .35) * glow * (1. - a);
        for (int i = 0; i < 4; i++) { float k = float(i), u = fract(t * (.34 + k * .06) + k * .27 + seed), q = h21(vec2(k, floor(t * (.34 + k * .06) + k * .27 + seed)));
          vec2 e = vec2((q - .5) * .7 + sin(t * 2. + k * 2.) * .12, -.5 + u * 2.1); c += c2 * smoothstep(.038, .0, length(vP - e)) * (1. - u) * 2.2; }
        gl_FragColor = vec4(c, a * .82);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
}

/** Partikel (Glühwürmchen, Schnee, Blätter, Glut, Staub, Funkeln) – komplett im Shader animiert */
export function particles(kind, count, color, area) {
  const g = new THREE.BufferGeometry();
  const pos = new Float32Array(count * 3), rnd = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) {
    pos[i * 3] = (Math.random() * 2 - 1) * area.r;
    pos[i * 3 + 1] = Math.random() * area.h;
    pos[i * 3 + 2] = (Math.random() * 2 - 1) * area.r;
    rnd[i * 4] = Math.random(); rnd[i * 4 + 1] = Math.random(); rnd[i * 4 + 2] = Math.random(); rnd[i * 4 + 3] = Math.random();
  }
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('rnd', new THREE.BufferAttribute(rnd, 4));
  const K = { fireflies: 0, snow: 1, leaves: 2, embers: 3, dust: 4, sparkle: 5, pollen: 6, spores: 7 }[kind] || 0;
  const additive = K === 0 || K === 3 || K === 5 || K === 7;
  const m = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, fog: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    uniforms: { uTime: U.uTime, c: { value: col(color) }, H: { value: area.h }, R: { value: area.r }, px: { value: Math.min(2, window.devicePixelRatio || 1) } },
    vertexShader: `attribute vec4 rnd; uniform float uTime, H, R, px; varying float vA; varying vec4 vR;
      void main(){
        vec3 p = position; float t = uTime; vR = rnd; float k = ${K}.;
        float sz = 6.;
        if (k == 0. || k == 7.) { p += vec3(sin(t*.5+rnd.x*30.)*1.6, sin(t*.7+rnd.y*20.)*.8, cos(t*.4+rnd.z*25.)*1.6); vA = .5+.5*sin(t*(2.+rnd.w*3.)+rnd.x*40.); sz = k == 7. ? 9. : 7.; }
        else if (k == 1.) { p.y = H - mod(t*(.6+rnd.w*.6)*1.4 + rnd.y*H, H); p.x += sin(t*.8+rnd.x*20.)*.6; p.z += cos(t*.6+rnd.z*20.)*.6; vA = .9; sz = 5.+rnd.w*5.; }
        else if (k == 2.) { p.y = H - mod(t*(.5+rnd.w*.4) + rnd.y*H, H); p.x += sin(t*1.2+rnd.x*20.)*1.4; p.z += cos(t*.9+rnd.z*20.)*1.2; vA = 1.; sz = 9.+rnd.w*6.; }
        else if (k == 3.) { p.y = mod(t*(.8+rnd.w)*1.2 + rnd.y*H, H); p.x += sin(t*1.5+rnd.x*20.)*.5; vA = 1. - p.y / H; sz = 4.+rnd.w*4.; }
        else if (k == 4. || k == 6.) { p += vec3(sin(t*.15+rnd.x*30.)*2., sin(t*.3+rnd.y*20.)*.6, cos(t*.12+rnd.z*25.)*2.); vA = .5+.3*sin(t+rnd.x*9.); sz = k == 6. ? 5. : 4.; }
        else { vA = pow(max(0., sin(t*(1.+rnd.w*2.)+rnd.x*50.)), 6.); sz = 9.; }
        vec4 mv = modelViewMatrix * vec4(p, 1.);
        gl_PointSize = sz * px * (12. / -mv.z);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `uniform vec3 c; varying float vA; varying vec4 vR;
      void main(){
        vec2 q = gl_PointCoord * 2. - 1.;
        float k = ${K}.;
        float d = length(q);
        float a;
        vec3 cc = c;
        if (k == 2.) { // Blatt: schräge Ellipse
          float ang = vR.x * 6.28; vec2 r = vec2(cos(ang)*q.x - sin(ang)*q.y, sin(ang)*q.x + cos(ang)*q.y);
          a = 1. - smoothstep(.7, .85, length(r * vec2(1., 2.2)));
          cc = mix(c, c * vec3(1.2, .7, .4), vR.y);
        } else if (k == 1.) a = 1. - smoothstep(.5, 1., d);
        else if (k == 5.) a = max(1. - smoothstep(0., .25, abs(q.x)) * 1. , 0.) * (1. - abs(q.y)) + max(1. - smoothstep(0., .25, abs(q.y)), 0.) * (1. - abs(q.x));
        else a = pow(max(0., 1. - d), 2.2);
        gl_FragColor = vec4(cc * (k == 0. || k == 7. ? 1.8 : 1.), a * vA);
        #include <colorspace_fragment>
      }`,
  });
  const pts = new THREE.Points(g, m);
  pts.frustumCulled = false;
  return pts;
}

// ---------------------------------------------------------------- Geometrie-Helfer
/** Geometrie einfärben (Verlauf von unten nach oben + Zufall) */
export function paintGeo(geo, bottom, topC, r, opts = {}) {
  if (geo.index) geo = geo.toNonIndexed();
  geo.computeBoundingBox();
  const bb = geo.boundingBox;
  const pos = geo.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const a = col(bottom), b = col(topC), tmp = new THREE.Color();
  const per = opts.perFace ?? 0.06;
  for (let i = 0; i < pos.count; i += 3) {
    const f = per ? (r() - 0.5) * per : 0;
    for (let k = 0; k < 3; k++) {
      const y = pos.getY(i + k);
      let t = (y - bb.min.y) / Math.max(1e-4, bb.max.y - bb.min.y);
      if (opts.pow) t = Math.pow(t, opts.pow);
      tmp.copy(a).lerp(b, t);
      tmp.r += f; tmp.g += f; tmp.b += f;
      colors[(i + k) * 3] = tmp.r; colors[(i + k) * 3 + 1] = tmp.g; colors[(i + k) * 3 + 2] = tmp.b;
    }
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return geo;
}
export function solidColor(geo, c) {
  if (geo.index) geo = geo.toNonIndexed();
  const k = col(c);
  const n = geo.attributes.position.count;
  const arr = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { arr[i * 3] = k.r; arr[i * 3 + 1] = k.g; arr[i * 3 + 2] = k.b; }
  geo.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  return geo;
}
/** Vertices zufällig verschieben (organische Formen) */
export function jitter(geo, amt, seed = 1) {
  const pos = geo.attributes.position;
  const v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    const n = noise2(v.x * 2.1 + seed * 7.3 + v.z * 1.3, v.y * 2.3 + v.z * 1.7 + seed) - 0.5;
    const n2 = noise2(v.z * 1.9 + seed * 3.1, v.x * 1.7 - v.y) - 0.5;
    pos.setXYZ(i, v.x + n * amt, v.y + n2 * amt, v.z + (n - n2) * amt * 0.7);
  }
  pos.needsUpdate = true;
  return geo;
}
/** Normalen kugelförmig von einem Zentrum aus (weiche „Laubwolken“) */
export function puffNormals(geo, center = new THREE.Vector3()) {
  const pos = geo.attributes.position;
  const nor = new Float32Array(pos.count * 3);
  const v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i).sub(center).normalize();
    v.y = v.y * 0.8 + 0.25; v.normalize();
    nor[i * 3] = v.x; nor[i * 3 + 1] = v.y; nor[i * 3 + 2] = v.z;
  }
  geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  return geo;
}
/** mehrere Geometrien (mit Farben) zu einer zusammenfassen → wenige Draw-Calls */
export function merge(list) {
  const parts = list.filter(Boolean).map((g) => (g.index ? Object.assign(g.toNonIndexed(), { userData: g.userData }) : g));
  let n = 0;
  for (const g of parts) n += g.attributes.position.count;
  const P = new Float32Array(n * 3), N = new Float32Array(n * 3), C = new Float32Array(n * 3), UV = new Float32Array(n * 2);
  let o = 0, surface = null; // Kennzeichnung der Oberflächen (surfaces.js) bleibt beim Zusammenfassen erhalten
  for (const g of parts) {
    if (!g.attributes.normal) g.computeVertexNormals();
    const c = g.attributes.position.count;
    P.set(g.attributes.position.array.subarray(0, c * 3), o * 3);
    N.set(g.attributes.normal.array.subarray(0, c * 3), o * 3);
    if (g.attributes.color) C.set(g.attributes.color.array.subarray(0, c * 3), o * 3); else C.fill(1, o * 3, (o + c) * 3);
    if (g.attributes.uv) UV.set(g.attributes.uv.array.subarray(0, c * 2), o * 2);
    for (const [s, k, ...rest] of g.userData.surface || []) (surface ||= []).push([o + s, k, ...rest]);
    o += c;
  }
  const out = new THREE.BufferGeometry();
  if (surface) out.userData.surface = surface;
  out.setAttribute('position', new THREE.BufferAttribute(P, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(N, 3));
  out.setAttribute('color', new THREE.BufferAttribute(C, 3));
  out.setAttribute('uv', new THREE.BufferAttribute(UV, 2));
  out.computeBoundingSphere();
  return out;
}
/** Geometrie transformieren (Position, Rotation, Skalierung) – gibt dieselbe Geometrie zurück */
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler();
export function place(geo, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx) {
  _q.setFromEuler(_e.set(rx, ry, rz));
  _m.compose(new THREE.Vector3(x, y, z), _q, new THREE.Vector3(sx, sy, sz));
  geo.applyMatrix4(_m);
  return geo;
}

/** alles im Objekt freigeben (Geometrien, Materialien, Texturen) */
export function disposeDeep(obj) {
  obj.traverse((o) => {
    if (o.isInstancedMesh) o.dispose();
    if (o.geometry) o.geometry.dispose();
    const mats = o.material ? (Array.isArray(o.material) ? o.material : [o.material]) : [];
    for (const m of mats) {
      for (const k of Object.keys(m)) { const v = m[k]; if (v && v.isTexture && !v.userData.shared) v.dispose(); }
      if (m.uniforms) for (const u of Object.values(m.uniforms)) if (u && u.value && u.value.isTexture) u.value.dispose();
      m.dispose();
    }
  });
}
