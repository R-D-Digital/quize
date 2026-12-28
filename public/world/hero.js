/* QuizE 3D – prozedurale Figuren mit zwei Detailstufen und gemeinsam genutzten Geometrien. */
import { THREE, merge, place, solidColor, rng, nameTexture, canvas, texFrom } from './gfx.js';
import { shieldGeo, shieldMat, bubble } from './shields.js';

// Die Rollen bleiben unabhängig vom gemeinsamen, gemalten Grafikstil.
export const HEROES = [
  { name: 'Skaterin', desc: 'Hoodie, Cap, Board' },
  { name: 'Basketballer', desc: 'Trikot, Stirnband, Ball' },
  { name: 'Gamerin', desc: 'Headset und Brille' },
  { name: 'Musiker', desc: 'Gitarre und Mütze' },
  { name: 'Entdeckerin', desc: 'Rucksack und Fischerhut' },
  { name: 'Fotograf', desc: 'Kamera und Locken' },
  { name: 'Tänzerin', desc: 'Trainingsjacke und Zopf' },
  { name: 'Fußballer', desc: 'Trikot und Ball' },
  { name: 'Surferin', desc: 'Neoprenanzug und Brett' },
  { name: 'Kletterer', desc: 'Helm, Gurt und Seil' },
  { name: 'Astronautin', desc: 'Raumanzug und Rucksack' },
  { name: 'Koch', desc: 'Kochmütze und Schöpflöffel' },
  { name: 'Fuchs', desc: 'Spitze Ohren, weiße Schnauze', animal: true },
  { name: 'Panda', desc: 'Schwarz-weiß', animal: true },
  { name: 'Katze', desc: 'Schnurrhaare', animal: true },
  { name: 'Hund', desc: 'Schlappohren', animal: true },
  { name: 'Hase', desc: 'Lange Ohren', animal: true },
  { name: 'Pinguin', desc: 'Schal und Schnabel', animal: true },
  { name: 'Bär', desc: 'Runde Ohren', animal: true },
  { name: 'Frosch', desc: 'Große Glubschaugen', animal: true },
];
/** Tierfiguren (ab Archetyp 12): Fell, helle Schnauze/Bauch, Fell an Armen/Beinen, Pfoten */
const ANIMALS = [
  { fur: '#e0782e', light: '#f6efe6', paw: '#3a2216' },                  // Fuchs
  { fur: '#f4f2ee', light: '#f4f2ee', limb: '#22222a', paw: '#22222a' }, // Panda
  { fur: '#a3a3ab', light: '#efece6', paw: '#8a8a92' },                  // Katze
  { fur: '#c8955a', light: '#f1e3cc', paw: '#a87a46' },                  // Hund
  { fur: '#f1ebe2', light: '#ffffff', paw: '#e2d8cc' },                  // Hase
  { fur: '#262a3a', light: '#f4f2ee', paw: '#f2a22c' },                  // Pinguin
  { fur: '#7a5230', light: '#c9a27a', paw: '#5a3a20' },                  // Bär
  { fur: '#62b84a', light: '#d9eaa0', paw: '#4f9a3a' },                  // Frosch
];
export const TINTS = ['#2f6bd6', '#c8332b', '#2f9a5c', '#8a46b8', '#e09a1c', '#2b3a55'];
export const TINT_NAMES = ['Blau', 'Rot', 'Grün', 'Violett', 'Gold', 'Nacht'];
const SKINS = ['#f2c79a', '#e2a877', '#c4874f', '#8f5a34', '#f7d7b8', '#d59b6e'];
const HAIRS = ['#2a1a12', '#5a3a22', '#c98a3a', '#e8c872', '#8a2f1f', '#141414', '#7a5530'];

// ---- Grundformen (bereits eingefärbt, nicht indiziert)
const C = (g, c) => solidColor(g, c);
// ---- Material: gemalter Look – Toon-Schattierung (4 Stufen), feine Pinselstruktur, warmer Lichtsaum am Rand
let GRAD = null, DETAIL = null;
function toonGradient() {
  if (GRAD) return GRAD;
  const d = new Uint8Array([42, 42, 42, 255, 104, 104, 104, 255, 185, 185, 185, 255, 255, 255, 255, 255]);
  GRAD = new THREE.DataTexture(d, 4, 1, THREE.RGBAFormat);
  GRAD.minFilter = GRAD.magFilter = THREE.NearestFilter;
  GRAD.generateMipmaps = false;
  GRAD.needsUpdate = true;
  return GRAD;
}
function detailTex() {
  if (DETAIL) return DETAIL;
  const c = canvas(128);
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#f4f4f4'; ctx.fillRect(0, 0, 128, 128);
  const r = rng(77);
  for (let i = 0; i < 190; i++) {
    const v = r() < 0.45 ? 204 : 255;
    ctx.fillStyle = `rgba(${v},${v},${v},${r.range(0.24, 0.56).toFixed(2)})`;
    ctx.save(); ctx.translate(r() * 128, r() * 128); ctx.rotate(r.range(-0.8, 0.15));
    const w = r.range(5, 21), h = r.range(1, 4);
    ctx.beginPath(); ctx.moveTo(-w, h); ctx.lineTo(-w * 0.6, -h);
    ctx.lineTo(w, -h * 0.5); ctx.lineTo(w * 0.35, h); ctx.fill(); ctx.restore();
  }
  // Neutrale Probe für Haut und Augen im selben Material wie der Stoff.
  ctx.fillStyle = '#f4f4f4'; ctx.fillRect(60, 60, 8, 8);
  DETAIL = texFrom(c, 2, true);
  return DETAIL;
}
/** Figuren-Material (geteilt): Toon + Pinselstruktur + Lichtsaum; ghost = blass/durchsichtig */
function heroMaterial(ghost = false) {
  const m = new THREE.MeshToonMaterial({ vertexColors: true, map: detailTex(), gradientMap: toonGradient(), ...(ghost ? { transparent: true, opacity: 0.28, depthWrite: false } : {}) });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uRim = { value: new THREE.Color('#ffe2b0') };
    sh.fragmentShader = 'uniform vec3 uRim;\n' + sh.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      { float rimF = 1. - clamp(dot(normal, normalize(vViewPosition)), 0., 1.);
        totalEmissiveRadiance += uRim * pow(rimF, 3.) * (.09 + .24 * max(normal.y, 0.)); }`);
  };
  m.customProgramCacheKey = () => 'hero-toon' + (ghost ? '-g' : '');
  return m;
}

function shade(hex, f) { const k = new THREE.Color(hex); k.multiplyScalar(f); return '#' + k.getHexString(); }

// Lasuren direkt auf die vorhandenen Eckpunkte malen. Dadurch bleiben auch
// im Fernmodell kühle Tiefen und warme, helle Kanten ohne weitere Texturen.
function paintPart(g) {
  if (!g.boundingBox) g.computeBoundingBox();
  const { min, max } = g.boundingBox;
  const { position: p, color: col, normal: n, uv } = g.attributes;
  const smooth = g.userData.smooth;
  const height = Math.max(0.001, max.y - min.y);
  for (let i = 0; i < p.count; i++) {
    const up = (p.getY(i) - min.y) / height;
    if (smooth) uv.setXY(i, 0.25, 0.25); // Textur wiederholt sich zweimal
    const light = THREE.MathUtils.clamp(smooth ? 0.37 + 0.34 * up + 0.13 * n.getY(i) - 0.08 * n.getX(i)
      : 0.22 + 0.54 * up + 0.31 * n.getY(i) - 0.15 * n.getX(i), 0, 1);
    col.setXYZ(i, col.getX(i) * (0.44 + 1.24 * light),
      col.getY(i) * (0.48 + 1.02 * light), col.getZ(i) * (0.73 + 0.65 * light));
  }
  return g;
}

let blobTex = null, blobGeo = null, blobMat = null;
function blobShadow() {
  if (!blobTex) {
    const c = canvas(128);
    const ctx = c.getContext('2d');
    const g = ctx.createRadialGradient(64, 64, 4, 64, 64, 62);
    g.addColorStop(0, 'rgba(0,0,0,.55)'); g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, 128, 128);
    blobTex = texFrom(c, 1, false);
    blobTex.wrapS = blobTex.wrapT = THREE.ClampToEdgeWrapping;
  }
  if (!blobGeo) { blobGeo = new THREE.PlaneGeometry(1.6, 1.6); blobMat = new THREE.MeshBasicMaterial({ map: blobTex, transparent: true, depthWrite: false }); }
  const m = new THREE.Mesh(blobGeo, blobMat);
  m.rotation.x = -Math.PI / 2;
  m.position.y = 0.03;
  m.renderOrder = 1;
  return m;
}

/**
 * Figur bauen. c = Archetyp (0–19: 12 Jugendliche, 8 Tiere), t = Farbvariante (0–5)
 * Rückgabe: { root, update(dt, speed, mode), setName(name, mine), dispose() }
 */
const TEMPLATES = new Map();
const NAME_TEX = new Map();
function heroTemplate(c, t, far = false) {
  const key = c + ':' + t + (far ? ':far' : '');
  let T = TEMPLATES.get(key);
  if (!T) { T = makeTemplate(c, t, far); TEMPLATES.set(key, T); }
  return T;
}
function makeTemplate(c, t, far) {
  // Gleiche Silhouette und Ausstattung in beiden Detailstufen.
  const sphere = (r, w, h, ...angles) => new THREE.SphereGeometry(r, far ? Math.min(w, r >= 0.35 ? 8 : 5) : w, far ? Math.min(h, r >= 0.35 ? 5 : 3) : h, ...angles);
  const cylinder = (a, b, h, n, ...rest) => new THREE.CylinderGeometry(a, b, h, far ? Math.min(n, 6) : n, ...rest);
  const capsule = (r, h, m, n) => new THREE.CapsuleGeometry(r, h, far ? 1 : 2, far ? 5 : n);
  const ring = (r, t, m, n, ...rest) => new THREE.TorusGeometry(r, t, far ? 3 : m, far ? Math.min(n, 8) : n, ...rest);
  const sph = (r, c, x, y, z, sx = 1, sy = sx, sz = sx, seg = 9) => place(C(sphere(r, seg, Math.max(4, seg - 4)), c), x, y, z, 0, 0, 0, sx, sy, sz);
  const cyl = (rt, rb, h, c, x, y, z, seg = 8, rx = 0, ry = 0, rz = 0, sz = 1) => place(C(cylinder(rt, rb, h, seg), c), x, y, z, rx, ry, rz, 1, 1, sz);
  const box = (w, h, d, c, x, y, z, rx = 0, ry = 0, rz = 0) => place(C(new THREE.BoxGeometry(w, h, d), c), x, y, z, rx, ry, rz);
  const cone = (r, h, c, x, y, z, seg = 8, rx = 0, ry = 0, rz = 0) => place(C(new THREE.ConeGeometry(r, h, seg), c), x, y, z, rx, ry, rz);
  const cap = (r, len, c, x, y, z, rx = 0, rz = 0) => place(C(capsule(r, len, 3, 7), c), x, y, z, rx, 0, rz);

  /** Gesicht: Augen mit Glanzpunkt + Augenbrauen */
  function face(L, hy, hr, skin, opts = {}) {
    const start = L.length;
    const ez = hr * 0.88, ey = hy + hr * 0.08, ex = hr * 0.36;
    if (!opts.noEyes) for (const side of [-1, 1]) {
      const x = side * ex;
      if (!far && !AN) L.push(sph(hr * 0.18, '#fff8ec', x, ey, ez - 0.008, 1, 1.14, 0.54, 9));
      L.push(sph(hr * (AN || far ? 0.15 : 0.121), '#241923', x, ey, ez + 0.014, 1, 1.27, 0.64, 8));
      if (!far) L.push(sph(hr * 0.046, '#ffffff', x - 0.012, ey + 0.021, ez + 0.04, 1, 1, 0.58, 6));
    }
    if (!AN) {
      // Schmaler Mundbogen, Enden folgen der Wölbung der Wangen.
      const smile = new THREE.TorusGeometry(hr * 0.31, hr * 0.032, 4, far ? 5 : 10, 1.65);
      L.push(place(C(smile, '#592433'), 0, hy - hr * 0.066, hr * 0.842, -0.3, 0, -Math.PI / 2 - 0.825));
    }
    if (!opts.noBrow && !far) {
      const brow = opts.brow || shade(skin, 0.45);
      for (const side of [-1, 1]) {
        const arch = cylinder(0.009, 0.029, hr * 0.49, 5);
        L.push(place(C(arch, brow), side * ex, ey + hr * (side === 1 ? 0.32 : 0.35),
          ez - 0.019, 0, side * 0.38, -side * 1.43));
      }
    }
    if (!far && !opts.noNose) L.push(sph(hr * 0.13, shade(skin, 0.9), 0, hy - hr * 0.12, hr * 0.97, 1, 0.9, 0.8, 8));
    if (!far && !opts.noCheeks) L.push(sph(hr * 0.12, '#ff9a8a', -hr * 0.6, hy - hr * 0.25, hr * 0.72, 1, 0.6, 0.4, 6), sph(hr * 0.12, '#ff9a8a', hr * 0.6, hy - hr * 0.25, hr * 0.72, 1, 0.6, 0.4, 6));
    for (let i = start; i < L.length; i++) L[i].userData.smooth = true;
  }

  const tint = TINTS[t % TINTS.length];
  const tintD = shade(tint, 0.6), tintL = shade(tint, 1.35);
  const skin = SKINS[t % SKINS.length];
  const S = { torso: [], armL: [], armR: [], legL: [], legR: [], shinL: [], shinR: [], foreL: [], foreR: [], glow: [] };
  let HH = 0.78, TH = 0.82, SW = 0.5, HR = 0.38, legR = 0.14, armR = 0.12, armLen = 0.5, wide = 1;
  const glowColor = null;
  const AN = c >= 12 ? ANIMALS[c - 12] : null;
  const skinC = AN ? AN.fur : skin;
  const limbC = AN ? AN.limb || AN.fur : skin; // Fell an Armen/Beinen (Panda: schwarz)
  const hair = HAIRS[(t + c * 2) % HAIRS.length];
  const white = '#f4f2ee', dark = '#2a2b33', denim = '#3d5a8a', khaki = '#b59a6a';
  if (c === 1 || c === 7 || c === 9) { SW = 0.52; armR = 0.125; } // sportlich
  if (c === 6 || c === 8) { SW = 0.46; HH = 0.82; wide = 0.92; }
  if (c === 17) { HH = 0.62; SW = 0.56; wide = 1.08; } // Pinguin: kurze Beine, rund
  if (c === 18) { SW = 0.56; armR = 0.135; wide = 1.06; } // Bär: kräftig
  const headY = TH + HR * (AN ? 0.95 : 1.08);
  if (!AN) { HH += 0.12; armLen += 0.09; SW *= 1.075; }
  const shoulderY = TH - 0.1;
  const knee = HH * 0.46, elbow = armLen * 0.51;
  const hy = headY;
  const T = S.torso;

  // ---- Beine: Hose bzw. kurze Hose, Socken, Sneaker
  const suit = '#1f2430', space = '#eef0f2';
  const pants = AN ? tintD : c === 0 ? '#4a4d57' : c === 2 ? denim : c === 3 || c === 11 ? dark : c === 4 ? khaki : c === 5 ? '#c9b48a' : c === 6 ? '#26262e'
    : c === 8 ? suit : c === 9 ? '#6b7a58' : c === 10 ? space : tint;
  const shorts = c === 1 || c === 4 || c === 7 || (!!AN && c !== 17);
  const shoe = AN ? AN.paw : c === 6 ? tint : c === 1 ? tintL : c === 4 ? '#6b4a2e' : c === 7 || c === 11 ? '#222' : c === 8 ? skinC : c === 9 ? '#c84a3a' : c === 10 ? '#8a8f99' : white;
  const sole = c === 4 ? '#3a2a1c' : c === 8 ? shade(skinC, 0.9) : c === 9 || c === 10 ? dark : '#ffffff';
  const sock = AN ? null : c === 7 ? tint : c === 4 ? '#e8e2d4' : white;
  const stripe = !AN && c !== 4 && c !== 7 && c !== 8 && c !== 9 && c !== 11;
  for (const side of [-1, 1]) {
    const L = side < 0 ? S.legL : S.legR;
    const len = HH;
    const lower = side < 0 ? S.shinL : S.shinR;
    const radius = legR + ([0, 2, 10, 17].includes(c) ? 0.03 : 0);
    const fabric = c === 17 ? limbC : c === 7 ? white : pants;
    L.push(cap(shorts ? legR + 0.035 : radius, knee - 0.09, fabric, 0, -knee / 2 + 0.035, 0));
    lower.push(cap(shorts ? legR * 0.9 : radius * 0.94, Math.max(0.03, len - knee - 0.19), shorts ? limbC : fabric, 0, -(len + knee) / 2 + 0.075, 0));
    if (shorts && sock) lower.push(cyl(legR * 0.98, legR * 0.98, len * 0.3, sock, 0, -len * 0.72, 0, 9));
    lower.push(place(C(sphere(legR + 0.06, 8, 5), shoe), 0, -len + 0.13, 0.07, 0, 0, 0, c === 17 ? 1.3 : 0.93, 0.7, c === 17 ? 1.9 : 1.6)); // Schuh bzw. Pfote
    if (!AN) lower.push(place(C(cylinder(legR + 0.07, legR + 0.08, 0.07, 10), sole), 0, -len + 0.035, 0.08, 0, 0, 0, 1, 1, 1.55)); // Sohle
    if (stripe) lower.push(place(C(new THREE.BoxGeometry(0.05, 0.03, 0.16), c === 6 ? white : tint), side * (legR + 0.02), -len + 0.15, 0.1)); // Streifen am Schuh
    if (c === 10) lower.push(cyl(legR + 0.07, legR + 0.06, 0.1, tint, 0, -len + 0.3, 0, 10)); // Stiefelrand
  }

  // ---- Rumpf: Oberteil je Stil
  const top = c === 3 || c === 11 ? white : c === 4 ? '#7d8a5a' : c === 8 ? suit : c === 10 ? space : c === 17 ? skinC : tint;
  // Saum, Taille, Brust und abfallende Schulter in einer geschlossenen Kontur.
  const profile = [[0, 0], [0.69, 0], [0.72, 0.09], [0.63, 0.32], [0.8, 0.72],
    [0.86, 0.9], [0.72, 0.99], [0.38, 1.055], [0, 1.055]];
  const contour = profile.filter((_, i) => !far || (i !== 2 && i !== 4))
    .map(([r, y]) => new THREE.Vector2(SW * r, TH * y));
  T.push(C(new THREE.LatheGeometry(contour, far ? 7 : 12).scale(1, 1, 0.72), top));
  T.push(sph(HR * 0.45, skinC, 0, TH + 0.08, 0, 1, 1, 1, 8)); // Hals
  const skull = sphere(HR, 14, 10);
  if (!AN) {
    // Ausgeprägte Wangen, schmalere Kieferlinie und ein leicht vorgezogenes Kinn.
    const p = skull.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const jaw = THREE.MathUtils.smoothstep(-p.getY(i) / HR, 0.16, 0.94);
      p.setXYZ(i, p.getX(i) * (1 - 0.22 * jaw), p.getY(i), p.getZ(i) + jaw * 0.048);
    }
    skull.computeVertexNormals();
  }
  T.push(place(C(skull, skinC), 0, headY, 0, c === 19 ? 1.14 : 1, c === 19 ? 0.86 : AN ? 1 : 1.08, 0.95));
  T[T.length - 1].userData.smooth = !AN;
  if (!AN) for (const s of [-1, 1]) T.push(sph(HR * 0.16, skinC, s * HR * 0.98, hy - 0.02, 0, 0.6, 1, 0.9, 7)); // Ohren

  // ---- Arme: lange Ärmel, T-Shirt oder ärmellos (Tiere: T-Shirt, Fellarme; Pinguin: Flossen)
  const sleeve = c === 1 || c === 17 ? null : c === 5 || c === 7 || c === 9 || AN ? 'short' : 'long';
  const sleeveC = c === 3 ? tintD : top;
  const handC = c === 10 ? tint : AN ? limbC : skinC;
  for (const side of [-1, 1]) {
    const A = side < 0 ? S.armL : S.armR;
    if (c === 17) { A.push(place(C(capsule(armR * 1.2, armLen - armR + 0.06, 3, 7), skinC), 0, -armLen / 2 - 0.06, 0, 0, 0, side * 0.12, 0.55, 1, 1.25)); continue; } // Flosse
    const fore = side < 0 ? S.foreL : S.foreR;
    const radius = sleeve === 'long' ? armR + 0.018 : armR * 0.97;
    const cloth = sleeve === 'long' ? sleeveC : limbC;
    const upper = capsule(radius, elbow - 0.045, 2, 7);
    const p = upper.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const taper = 0.84 + 0.4 * THREE.MathUtils.smoothstep(p.getY(i), -0.14, 0.13);
      p.setXYZ(i, p.getX(i) * taper, p.getY(i), p.getZ(i) * taper);
    }
    A.push(place(C(upper, cloth), 0, -elbow / 2, 0));
    fore.push(cap(radius * 0.94, armLen - elbow - 0.065, cloth, 0, -(armLen + elbow) / 2, 0));
    if (sleeve === 'short') A.push(cap(armR * 1.4, 0.09, sleeveC, 0, -0.04, 0));
    if (!far && sleeve) {
      // Abgesetzte Ärmelbündchen, auch von hinten gut erkennbar.
      if (sleeve === 'short') A.push(cyl(armR * 1.41, armR * 1.34, 0.06, shade(sleeveC, 0.44), 0, -0.163, 0));
      else fore.push(cyl(radius * 1.11, radius, 0.095, shade(sleeveC, 0.42), 0, -armLen + 0.028, 0));
    }
    if (!AN && !far) fore.push(sph(armR * 0.46, handC, -side * 0.06, -armLen - 0.07, 0.102, 1, 1.25, 1, 6)); // Daumen
    fore.push(sph(armR * (c === 10 ? 1.25 : 1.12), handC, 0, -armLen - 0.1, 0.02, 0.88, 1.12, 1, 8)); // Hand / Handschuh / Pfote
    if (c === 1) fore.push(cyl(armR * 1.08, armR * 1.08, 0.1, white, 0, -armLen + 0.02, 0.01, 9)); // Schweißband
    if (c === 10) fore.push(cyl(armR * 1.3, armR * 1.2, 0.1, space, 0, -armLen + 0.02, 0.01, 9)); // Handschuh-Stulpe
  }

  // ---- Haare (Grundformen)
  const crop = (col, yScale = 0.62) => T.push(place(C(sphere(HR * 1.07, 12, 8, 0, Math.PI * 2, 0, Math.PI / 1.84), col), 0, hy + 0.032, -0.032, -0.56, 0, 0, 1, yScale + 0.52, 1.09));
  const back = (col, len) => T.push(place(C(capsule(HR * 0.78, len, 3, 8), col), 0, hy - len / 2 - 0.02, -HR * 0.5, 0.08, 0, 0, 1.18, 1, 0.55));

  // Seitenscheitel und Schläfen rahmen das Gesicht ein, die Augen bleiben frei.
  if (!AN && c !== 5) {
    for (const side of [-1, 1]) T.push(sph(0.082, hair, side * HR * 0.9, hy + 0.088, 0.058, 0.85, 2.15, 1.75, 7));
    if ([2, 6, 8, 10].includes(c)) {
      const dir = c === 8 ? -1 : 1;
      T.push(place(C(sphere(0.12, 9, 5), hair), -dir * 0.105, hy + 0.26, 0.232, 0, -dir * 0.32, dir * 0.42, 2.06, 0.83, 0.95));
      T.push(place(C(sphere(0.1, 8, 5), shade(hair, 1.16)), dir * 0.19, hy + 0.24, 0.212, 0, dir * 0.4, -dir * 0.64, 1.68, 0.85, 1));
    }
  }

  // Stoffsaum, sportliche Kontrastnähte und zweifarbige Kapuze.
  if (!far && c !== 17 && c !== 11) {
    T.push(place(C(cylinder(SW * 0.74, SW * 0.72, 0.083, 12, 1, true), shade(top, 0.38)), 0, 0.055, 0, 0, 0, 0, 1, 1, 0.73));
  }
  if (c === 0 || c === 2) {
    T.push(place(C(ring(SW * 0.53, 0.112, 5, 12), tintD), 0, TH - 0.046, -0.115, 1.93, 0, 0, 1.08, 0.91, 1));
    for (const side of [-1, 1]) {
      T.push(cyl(0.017, 0.011, 0.26, white, side * 0.098, TH * 0.69, SW * 0.59, 4, 0.1, 0, side * 0.12));
      if (!far) T.push(cyl(0.022, 0.021, 0.054, '#e9a845', side * 0.082, TH * 0.53, SW * 0.57, 5));
    }
  }

  if (c === 0) { // Skaterin: Hoodie mit Tasche und Kapuze, Kappe nach hinten, Skateboard
    T.push(box(SW * 1.0, 0.26, 0.05, tintD, 0, TH * 0.3, SW * 0.56)); // Bauchtasche
    back(hair, 0.35);
    T.push(place(C(sphere(HR * 1.06, 12, 7, 0, Math.PI * 2, 0, Math.PI / 2), tintL), 0, hy + HR * 0.44, 0)); // Kappe
    T.push(place(C(cylinder(HR * 0.6, HR * 0.6, 0.04, 12, 1, false, 0, Math.PI), tintL), 0, hy + HR * 0.44, -HR * 0.95, 0, Math.PI / 2, 0, 1, 1, 1.2)); // Schirm hinten
    // Skateboard in der linken Hand (senkrecht)
    S.foreL.push(place(C(new THREE.BoxGeometry(0.36, 0.05, 1.05), dark), 0.12, -armLen - 0.12, 0.05, Math.PI / 2, 0, 0));
    S.foreL.push(place(C(new THREE.BoxGeometry(0.3, 0.012, 0.8), tintL), 0.12, -armLen - 0.12, 0.085, Math.PI / 2, 0, 0)); // Design auf dem Brett
    for (const dz of [-0.36, 0.36]) for (const dx of [-0.14, 0.14]) S.foreL.push(place(C(cylinder(0.055, 0.055, 0.06, 10), '#f2d36b'), 0.12 + dx, -armLen - 0.12 + dz, -0.03, 0, 0, Math.PI / 2));
  } else if (c === 1) { // Basketballer: Trikot mit Nummer, Stirnband, Ball
    T.push(box(SW * 0.62, 0.3, 0.04, white, 0, TH * 0.52, SW * 0.58)); // Nummernfeld
    T.push(box(0.06, 0.2, 0.05, tintD, -0.05, TH * 0.52, SW * 0.6)); T.push(box(0.06, 0.2, 0.05, tintD, 0.06, TH * 0.52, SW * 0.6));
    T.push(place(C(ring(SW * 0.5, 0.035, 5, 16, Math.PI), white), 0, TH * 0.92, SW * 0.2, -1.2, 0, Math.PI)); // Ausschnitt
    crop(hair, 0.5);
    for (let i = -2; i <= 2; i++) T.push(cone(0.12, 0.27 - 0.026 * Math.abs(i), shade(hair, 1.1 + i * 0.13),
      i * 0.093, hy + HR * (1.01 - 0.043 * Math.abs(i)), 0.025, 5, -0.45, 0, -0.65));
    T.push(cyl(HR * 1.06, HR * 1.06, 0.1, white, 0, hy + HR * 0.57, 0, 14)); // Stirnband
    S.foreR.push(sph(0.26, '#e8762c', 0, -armLen - 0.32, 0.12, 1, 1, 1, 12)); // Basketball
    S.foreR.push(place(C(ring(0.262, 0.012, 4, 20), '#3a1d0c'), 0, -armLen - 0.32, 0.12, 0, 0, 0));
    S.foreR.push(place(C(ring(0.262, 0.012, 4, 20), '#3a1d0c'), 0, -armLen - 0.32, 0.12, Math.PI / 2, 0, 0));
  } else if (c === 2) { // Gamerin: Hoodie, Headset, Brille, lange Haare
    back(hair, 0.55);
    crop(hair, 0.66);
    T.push(place(C(ring(HR * 1.08, 0.04, 6, 20, Math.PI), dark), 0, hy + 0.065, 0, 0, 0, 0)); // Bügel
    for (const s of [-1, 1]) T.push(place(C(cylinder(0.15, 0.15, 0.1, 12), dark), s * HR * 1.06, hy, 0, 0, 0, Math.PI / 2));
    for (const s of [-1, 1]) T.push(place(C(cylinder(0.1, 0.1, 0.11, 12), tintL), s * HR * 1.08, hy, 0, 0, 0, Math.PI / 2));
    T.push(place(C(cylinder(0.015, 0.015, 0.3, 4), dark), -HR * 0.8, hy - 0.16, HR * 0.6, -0.9, 0.5, 0)); // Mikro
    for (const s of [-1, 1]) T.push(place(C(ring(HR * 0.19, 0.022, 5, 14), dark), s * HR * 0.36, hy + HR * 0.1, HR * 0.98)); // Brille
    T.push(box(HR * 0.2, 0.025, 0.02, dark, 0, hy + HR * 0.12, HR * 1.0));
    T.push(box(SW * 1.0, 0.24, 0.05, tintD, 0, TH * 0.3, SW * 0.56)); // Bauchtasche
  } else if (c === 3) { // Musiker: offene Jacke, Mütze, Gitarre auf dem Rücken
    for (const s of [-1, 1]) T.push(place(C(new THREE.BoxGeometry(SW * 0.5, TH * 0.95, 0.06), tintD), s * SW * 0.52, TH * 0.48, SW * 0.5, 0, s * 0.28, 0)); // Jackenhälften
    T.push(box(0.1, TH * 0.95, 0.03, '#d8d0c0', 0, TH * 0.48, SW * 0.57)); // Shirt-Mitte
    T.push(place(C(cylinder(SW * 0.84, SW * 0.84, TH * 0.95, 12, 1, true), tintD), 0, TH * 0.48, -0.04, 0, 0, 0, 1, 1, 0.66)); // Jacke hinten
    crop(hair, 0.55);
    T.push(place(C(sphere(HR * 1.1, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), tint), 0, hy + HR * 0.44, 0, 0, 0, 0, 1, 1.25, 1)); // Mütze
    T.push(cyl(HR * 1.12, HR * 1.12, 0.14, tintL, 0, hy + HR * 0.54, 0, 14)); // Umschlag
    // Gitarre schräg auf dem Rücken
    const gx = 0, gz = -SW * 0.62;
    T.push(place(C(sphere(0.34, 12, 8), '#a8642a'), gx + 0.05, TH * 0.3, gz, 0, 0, 0.5, 1, 1.2, 0.35));
    T.push(place(C(sphere(0.26, 12, 8), '#a8642a'), gx - 0.12, TH * 0.62, gz, 0, 0, 0.5, 1, 1.1, 0.35));
    T.push(place(C(cylinder(0.1, 0.1, 0.03, 12), '#3a2210'), gx, TH * 0.45, gz - 0.13, Math.PI / 2, 0, 0));
    T.push(place(C(new THREE.BoxGeometry(0.09, 0.95, 0.05), '#5a3418'), gx - 0.38, TH * 1.05, gz, 0, 0, 0.5));
    T.push(place(C(new THREE.BoxGeometry(0.06, 1.25, 0.04), dark), gx + 0.2, TH * 0.62, SW * 0.55, 0, 0, 0.62)); // Gurt vorn
  } else if (c === 4) { // Entdeckerin: Fischerhut, Rucksack, Weste, Zöpfe
    for (const s of [-1, 1]) T.push(place(C(new THREE.BoxGeometry(SW * 0.48, TH * 0.75, 0.05), khaki), s * SW * 0.45, TH * 0.45, SW * 0.52, 0, s * 0.22, 0)); // Weste
    for (const s of [-1, 1]) T.push(box(0.14, 0.12, 0.03, shade(khaki, 0.8), s * SW * 0.45, TH * 0.32, SW * 0.58)); // Taschen
    T.push(box(SW * 1.1, TH * 0.8, 0.32, tint, 0, TH * 0.5, -SW * 0.62)); // Rucksack
    T.push(box(SW * 0.8, 0.28, 0.12, tintD, 0, TH * 0.3, -SW * 0.85)); // Fronttasche
    T.push(place(C(cylinder(0.1, 0.1, SW * 1.3, 10), '#c84a3a'), 0, TH * 0.95, -SW * 0.7, 0, 0, Math.PI / 2)); // Isomatte
    for (const s of [-1, 1]) T.push(place(C(new THREE.BoxGeometry(0.07, TH * 0.9, 0.05), tintD), s * SW * 0.42, TH * 0.55, SW * 0.56, 0.1, 0, 0)); // Träger
    crop(hair, 0.6);
    for (const s of [-1, 1]) T.push(place(C(capsule(0.08, 0.38, 3, 6), hair), s * HR * 0.85, hy - HR * 0.75, -0.04, 0, 0, s * 0.15)); // Zöpfe
    T.push(place(C(cylinder(HR * 0.95, HR * 1.08, HR * 0.55, 14), khaki), 0, hy + HR * 0.83, 0)); // Hut
    T.push(place(C(cylinder(HR * 1.55, HR * 1.6, 0.05, 16), shade(khaki, 0.9)), 0, hy + HR * 0.6, 0)); // Krempe
  } else if (c === 5) { // Fotograf: Locken, Kamera um den Hals
    crop(hair, 0.55);
    for (let i = 0; i < 14; i++) { const a = (i / 14) * Math.PI * 2, rr = HR * (i % 2 ? 0.72 : 0.92); T.push(sph(HR * 0.34, hair, Math.cos(a) * rr * 0.95, hy + HR * 0.55 + (i % 3) * 0.04, Math.sin(a) * rr * 0.9 - 0.06, 1, 0.9, 1, 7)); }
    T.push(sph(HR * 0.55, hair, 0, hy + HR * 0.75, -0.05, 1.3, 0.7, 1.2, 8));
    T.push(place(C(ring(SW * 0.48, 0.02, 4, 16), dark), 0, TH * 0.8, SW * 0.12, Math.PI / 2 - 0.5, 0, 0)); // Kameragurt
    T.push(box(0.36, 0.22, 0.14, dark, 0, TH * 0.55, SW * 0.68)); // Kamera
    T.push(place(C(cylinder(0.09, 0.1, 0.14, 12), '#45464f'), 0.04, TH * 0.55, SW * 0.68 + 0.13, Math.PI / 2, 0, 0)); // Objektiv
    T.push(place(C(cylinder(0.06, 0.06, 0.02, 12), '#7fb0d8'), 0.04, TH * 0.55, SW * 0.68 + 0.21, Math.PI / 2, 0, 0));
    T.push(box(0.07, 0.04, 0.05, '#e8e2d4', -0.11, TH * 0.55 + 0.13, SW * 0.68));
  } else if (c === 6) { // Tänzerin: Pferdeschwanz, Trainingsjacke mit Streifen
    crop(hair, 0.66);
    T.push(sph(HR * 0.35, hair, 0, hy + HR * 0.75, -HR * 0.55, 1, 1, 1, 8)); // Haargummi-Knoten
    T.push(place(C(capsule(0.11, 0.55, 3, 7), hair), 0, hy + HR * 0.2, -HR * 1.05, 0.35, 0, 0)); // Pferdeschwanz
    T.push(cyl(0.05, 0.05, 0.06, tintL, 0, hy + HR * 0.68, -HR * 0.72, 8, 0.9));
    T.push(box(0.04, TH * 0.9, 0.04, white, 0, TH * 0.47, SW * 0.58)); // Reißverschluss
    T.push(place(C(ring(SW * 0.48, 0.07, 6, 16), tintD), 0, TH * 0.98, 0, Math.PI / 2, 0, 0)); // Kragen
    for (const s of [-1, 1]) { const A = s < 0 ? S.armL : S.armR; A.push(box(0.035, elbow * 0.95, 0.035, white, s * (armR + 0.01), -elbow / 2, 0)); } // Streifen
  } else if (c === 7) { // Fußballer: Trikot mit Kragen, Ball unter dem Arm
    T.push(place(C(ring(SW * 0.45, 0.05, 5, 16), white), 0, TH * 0.97, 0, Math.PI / 2, 0, 0)); // Kragen
    T.push(box(SW * 1.55, 0.09, 0.02, white, 0, TH * 0.72, SW * 0.56)); // Brustbalken
    T.push(box(0.07, 0.2, 0.04, white, 0.05, TH * 0.45, SW * 0.6)); // Nummer
    crop(hair, 0.45);
    for (let i = 0; i < 5; i++) T.push(cone(0.08, 0.2, hair, (i - 2) * 0.09, hy + HR * 0.92, 0.05 - Math.abs(i - 2) * 0.03, 5, -0.3, 0, (i - 2) * -0.15)); // Stachelfrisur
    S.foreL.push(sph(0.24, white, 0.08, -armLen - 0.18, 0.12, 1, 1, 1, 12)); // Fußball
    for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2; S.foreL.push(sph(0.07, '#1d1d22', 0.08 + Math.cos(a) * 0.2, -armLen - 0.18 + Math.sin(a) * 0.2, 0.12 + (i % 2 ? 0.08 : -0.06), 1, 1, 0.6, 5)); }
  } else if (c === 8) { // Surferin: Neoprenanzug mit Farbstreifen, lange Haare, Brett unter dem Arm
    for (const s of [-1, 1]) T.push(box(0.06, TH * 0.9, 0.06, tint, s * SW * 0.8, TH * 0.48, 0, 0, 0, s * 0.18)); // Seitenstreifen
    T.push(box(0.04, TH * 0.6, 0.03, '#8a8f99', 0, TH * 0.62, -SW * 0.57)); // Rückenreißverschluss
    T.push(place(C(ring(SW * 0.42, 0.05, 5, 16), tint), 0, TH * 0.98, 0, Math.PI / 2, 0, 0)); // Kragen
    back(hair, 0.62); crop(hair, 0.62);
    T.push(sph(0.08, '#ff7aa8', HR * 0.78, hy + HR * 0.45, HR * 0.35, 1, 1, 0.7, 7)); // Blüte im Haar
    for (const s of [-1, 1]) { const A = s < 0 ? S.armL : S.armR; A.push(box(0.035, elbow * 0.95, 0.035, tint, s * (armR + 0.01), -elbow / 2, 0)); }
    S.foreR.push(place(C(sphere(1, 14, 10), tintL), 0.2, -armLen - 0.12, 0.05, 0, 0, 0, 0.27, 0.82, 0.055)); // Surfbrett
    S.foreR.push(box(0.045, 1.4, 0.02, white, 0.2, -armLen - 0.12, 0.1));
    S.foreR.push(place(C(new THREE.ConeGeometry(0.1, 0.16, 3), dark), 0.2, -armLen - 0.75, -0.04, Math.PI / 2, 0, 0)); // Finne
  } else if (c === 9) { // Kletterer: Helm, Gurt mit Karabinern, Seil über der Schulter
    crop(hair, 0.4);
    T.push(place(C(sphere(HR * 1.12, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), tintL), 0, hy + HR * 0.45, 0, 0, 0, 0, 1, 0.95, 1.05)); // Helm
    for (let i = 0; i < 3; i++) T.push(box(0.06, 0.02, 0.18, tintD, (i - 1) * 0.14, hy + HR * 1.51, 0)); // Lüftungsschlitze
    for (const s of [-1, 1]) T.push(box(0.03, HR * 0.9, 0.03, dark, s * HR * 0.92, hy - HR * 0.2, HR * 0.1)); // Kinnriemen
    T.push(place(C(ring(SW * 0.72, 0.05, 5, 18), dark), 0, TH * 0.1, 0, Math.PI / 2, 0, 0, 1, 0.75, 1)); // Hüftgurt
    for (let i = 0; i < 3; i++) T.push(place(C(ring(0.06, 0.016, 4, 10), i === 1 ? '#f2c84a' : '#c9ccd4'), -SW * 0.55 + i * 0.12, TH * 0.02, SW * 0.42)); // Karabiner
    T.push(place(C(ring(SW * 0.62, 0.075, 6, 18), '#e8b84a'), SW * 0.05, TH * 0.58, 0, 0.2, 0, 0.75, 1, 1.25, 0.62)); // Seil schräg
    T.push(place(C(ring(SW * 0.62, 0.03, 4, 18), '#c84a3a'), SW * 0.05, TH * 0.58, 0.02, 0.2, 0, 0.75, 1, 1.25, 0.62));
  } else if (c === 10) { // Astronautin: Raumanzug, Kragenring, Bedienfeld, Lebenserhaltungs-Rucksack
    crop(hair, 0.62);
    T.push(sph(HR * 0.34, hair, 0, hy + HR * 0.72, -HR * 0.55, 1, 1, 1, 8)); // Dutt
    T.push(place(C(ring(SW * 0.5, 0.08, 6, 18), '#b8bec8'), 0, TH * 1.0, 0, Math.PI / 2, 0, 0)); // Kragenring
    T.push(box(SW * 0.75, 0.3, 0.07, '#cfd3da', 0, TH * 0.55, SW * 0.56)); // Bedienfeld
    ['#e8402c', tint, '#3ac46a'].forEach((col, i) => T.push(cyl(0.035, 0.035, 0.04, col, (i - 1) * 0.12, TH * 0.57, SW * 0.6, 8, Math.PI / 2)));
    T.push(box(SW * 1.2, TH * 0.9, 0.36, space, 0, TH * 0.52, -SW * 0.66)); // Rucksack
    T.push(box(SW * 0.9, 0.12, 0.38, '#b8bec8', 0, TH * 0.75, -SW * 0.66));
    for (const s of [-1, 1]) T.push(cyl(0.06, 0.06, 0.2, '#8a8f99', s * SW * 0.4, TH * 0.95, -SW * 0.66, 8)); // Ventile
    T.push(place(C(sphere(0.1, 10, 6), tint), -SW * 0.86, TH * 0.82, 0.06, 0, 0, 0, 0.4, 1, 1)); // Abzeichen am Ärmel
  } else if (c === 11) { // Koch: Kochjacke, Halstuch, Schürze, hohe Mütze, Schöpflöffel
    for (let k = 0; k < 3; k++) for (const s of [-1, 1]) T.push(sph(0.035, '#2a2b33', s * 0.12, TH * (0.72 - k * 0.17), SW * 0.6, 1, 1, 0.6, 6)); // Knopfreihen
    T.push(place(C(ring(SW * 0.42, 0.07, 6, 16), tint), 0, TH * 0.98, 0, Math.PI / 2, 0, 0)); // Halstuch
    T.push(box(SW * 1.25, TH * 0.48, 0.04, tint, 0, TH * 0.2, SW * 0.56)); // Schürze
    T.push(box(SW * 1.5, 0.05, 0.04, tintD, 0, TH * 0.44, SW * 0.5)); // Schürzenband
    crop(hair, 0.45);
    T.push(cyl(HR * 0.9, HR * 0.95, HR * 0.65, white, 0, hy + HR * 0.85, 0, 14)); // Kochmütze
    T.push(place(C(sphere(HR * 1.05, 12, 8), white), 0, hy + HR * 1.35, 0, 0, 0, 0, 1, 0.6, 1));
    S.foreR.push(cyl(0.025, 0.025, 0.7, '#c9ccd4', 0.05, -armLen - 0.12, 0.12, 6, 0.35)); // Schöpflöffel
    S.foreR.push(place(C(sphere(0.1, 10, 6, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), '#c9ccd4'), 0.05, -armLen - 0.43, 0.24));
  } else if (c === 12) { // Fuchs: Ohren mit dunklen Spitzen, weiße Schnauze und Wangen
    for (const s of [-1, 1]) {
      T.push(cone(HR * 0.3, HR * 0.72, skinC, s * HR * 0.55, hy + HR * 0.95, 0, 4, 0, 0, -s * 0.32));
      T.push(cone(HR * 0.13, HR * 0.3, AN.paw, s * HR * 0.69, hy + HR * 1.22, 0, 4, 0, 0, -s * 0.32));
      T.push(sph(HR * 0.36, AN.light, s * HR * 0.58, hy - HR * 0.36, HR * 0.38, 1, 0.75, 0.8, 8));
    }
    T.push(sph(HR * 0.42, AN.light, 0, hy - HR * 0.3, HR * 0.78, 1.05, 0.75, 1.2, 9)); // Schnauze
    T.push(sph(HR * 0.11, '#1d1410', 0, hy - HR * 0.2, HR * 1.25, 1, 0.9, 0.9, 7)); // Nase
    T.push(sph(SW * 0.45, AN.light, 0, TH * 0.98, SW * 0.4, 1, 0.6, 0.5, 8)); // Brustfell
  } else if (c === 13) { // Panda: schwarze Ohren und Augenflecken
    for (const s of [-1, 1]) {
      T.push(sph(HR * 0.28, limbC, s * HR * 0.72, hy + HR * 0.75, 0, 1, 1, 0.6, 9));
      T.push(sph(HR * 0.25, limbC, s * HR * 0.36, hy + HR * 0.04, HR * 0.78, 1, 1.3, 0.5, 9)); // Augenfleck
    }
    T.push(sph(HR * 0.3, AN.light, 0, hy - HR * 0.32, HR * 0.8, 1.2, 0.8, 1, 9)); // Schnauze
    T.push(sph(HR * 0.12, '#1d1410', 0, hy - HR * 0.22, HR * 1.08, 1.2, 0.8, 0.8, 7)); // Nase
  } else if (c === 14) { // Katze: spitze Ohren, Stirnstreifen, Schnurrhaare
    const stripeC = shade(skinC, 0.62);
    for (const s of [-1, 1]) {
      T.push(cone(HR * 0.3, HR * 0.55, skinC, s * HR * 0.56, hy + HR * 0.9, 0, 4, 0, 0, -s * 0.35));
      T.push(cone(HR * 0.16, HR * 0.3, '#f4b6c2', s * HR * 0.58, hy + HR * 0.88, HR * 0.1, 4, 0, 0, -s * 0.35));
      for (let k = 0; k < 2; k++) T.push(box(HR * 0.62, 0.012, 0.012, '#f4f2ee', s * HR * 0.62, hy - HR * (0.26 + k * 0.12), HR * 0.9, 0, -s * 0.25, s * (0.12 - k * 0.22)));
    }
    for (let i = -1; i <= 1; i++) T.push(box(0.05, HR * 0.34, 0.05, stripeC, i * 0.1, hy + HR * 0.72, HR * 0.55, -0.7, 0, 0));
    T.push(sph(HR * 0.34, AN.light, 0, hy - HR * 0.3, HR * 0.78, 1.15, 0.75, 1, 9)); // Schnauze
    T.push(sph(HR * 0.08, '#e87a92', 0, hy - HR * 0.18, HR * 1.07, 1.3, 0.8, 0.8, 7)); // Nase
  } else if (c === 15) { // Hund: Schlappohren, lange Schnauze, Halsband
    const earC = shade(skinC, 0.62);
    for (const s of [-1, 1]) T.push(place(C(capsule(HR * 0.2, HR * 0.6, 3, 7), earC), s * HR * 0.98, hy - HR * 0.12, -HR * 0.05, 0, 0, s * 0.28, 1, 1, 0.5));
    T.push(sph(HR * 0.4, AN.light, 0, hy - HR * 0.28, HR * 0.84, 1, 0.78, 1.2, 9)); // Schnauze
    T.push(sph(HR * 0.14, '#1d1410', 0, hy - HR * 0.1, HR * 1.3, 1.1, 0.85, 0.9, 7)); // Nase
    T.push(sph(HR * 0.1, '#e87a92', 0, hy - HR * 0.52, HR * 1.05, 1, 0.6, 0.6, 6)); // Zunge
    T.push(place(C(ring(HR * 0.48, 0.045, 5, 16), tintL), 0, TH + 0.1, 0, Math.PI / 2, 0, 0)); // Halsband
    T.push(sph(0.06, '#f2c84a', 0, TH + 0.04, HR * 0.5, 1, 1, 0.6, 7)); // Marke
  } else if (c === 16) { // Hase: lange Ohren, Nagezähne
    for (const s of [-1, 1]) {
      T.push(place(C(capsule(HR * 0.17, HR * 1.15, 3, 8), skinC), s * HR * 0.32, hy + HR * 1.5, -0.02, 0, 0, -s * 0.12, 1, 1, 0.55));
      T.push(place(C(capsule(HR * 0.09, HR * 0.95, 3, 7), '#f4b6c2'), s * HR * 0.32, hy + HR * 1.5, 0.05, 0, 0, -s * 0.12, 1, 1, 0.4));
      T.push(sph(HR * 0.2, AN.light, s * HR * 0.17, hy - HR * 0.3, HR * 0.88, 1, 0.8, 0.8, 8)); // Wangen
    }
    T.push(sph(HR * 0.09, '#e87a92', 0, hy - HR * 0.17, HR * 1.0, 1.2, 0.8, 0.8, 7)); // Nase
    T.push(box(HR * 0.22, HR * 0.2, 0.03, '#ffffff', 0, hy - HR * 0.5, HR * 0.92)); // Zähne
  } else if (c === 17) { // Pinguin: weiße Gesichtsmaske und Bauch, Schnabel, Schal in der Lieblingsfarbe
    T.push(sph(HR * 0.8, AN.light, 0, hy - HR * 0.06, HR * 0.3, 1, 0.95, 0.85, 12)); // Maske
    T.push(cone(HR * 0.17, HR * 0.45, AN.paw, 0, hy - HR * 0.2, HR * 1.12, 6, Math.PI / 2, 0, 0)); // Schnabel
    T.push(sph(SW * 0.62, AN.light, 0, TH * 0.45, SW * 0.28, 1, 1.25, 0.6, 10)); // Bauch
    T.push(place(C(ring(HR * 0.55, 0.09, 6, 16), tint), 0, TH + 0.04, 0, Math.PI / 2, 0, 0)); // Schal
    T.push(box(0.14, 0.42, 0.06, tint, SW * 0.32, TH * 0.78, SW * 0.5, 0.15, 0, 0.15));
    T.push(box(0.14, 0.05, 0.065, tintD, SW * 0.32, TH * 0.66, SW * 0.52, 0.15, 0, 0.15));
  } else if (c === 18) { // Bär: runde Ohren, helle Schnauze
    for (const s of [-1, 1]) {
      T.push(sph(HR * 0.26, skinC, s * HR * 0.7, hy + HR * 0.78, 0, 1, 1, 0.6, 9));
      T.push(sph(HR * 0.14, AN.light, s * HR * 0.7, hy + HR * 0.78, HR * 0.1, 1, 1, 0.4, 7));
    }
    T.push(sph(HR * 0.38, AN.light, 0, hy - HR * 0.3, HR * 0.78, 1.15, 0.8, 1.05, 9)); // Schnauze
    T.push(sph(HR * 0.14, '#1d1410', 0, hy - HR * 0.18, HR * 1.12, 1.2, 0.85, 0.85, 7)); // Nase
  } else if (c === 19) { // Frosch: Glubschaugen oben, breites Lächeln, heller Bauch
    for (const s of [-1, 1]) {
      T.push(sph(HR * 0.32, AN.fur, s * HR * 0.44, hy + HR * 0.66, HR * 0.3, 1, 1, 1, 10)); // Augenhügel
      T.push(sph(HR * 0.27, '#f6f4ee', s * HR * 0.44, hy + HR * 0.72, HR * 0.42, 1, 1, 0.9, 10));
      T.push(sph(HR * 0.13, '#1d1410', s * HR * 0.44, hy + HR * 0.74, HR * 0.64, 1, 1.2, 0.6, 8));
      T.push(sph(HR * 0.045, '#ffffff', s * HR * 0.44 + 0.02, hy + HR * 0.8, HR * 0.7, 1, 1, 1, 6));
    }
    T.push(place(C(ring(HR * 0.52, 0.025, 4, 16, Math.PI), '#2f5a24'), 0, hy - HR * 0.02, HR * 0.82, -0.25, 0, Math.PI)); // Lächeln
    T.push(sph(HR * 0.6, AN.light, 0, hy - HR * 0.42, HR * 0.4, 1.1, 0.6, 0.9, 10)); // Kehle
  }
  if (AN) face(T, hy, HR, skinC, { noBrow: true, noNose: true, noEyes: c === 19, noCheeks: c === 13 || c === 17 });
  else face(T, hy, HR, skinC, { brow: shade(hair, 0.9) });

  // Kopf als eigenes Gelenk (umsehen, nicken): alle Rumpfteile, deren Mitte über dem Hals liegt; Drehpunkt am Hals
  const neckY = TH + 0.1;
  S.head = [];
  S.torso = S.torso.filter((g) => {
    g.computeBoundingBox();
    const cy = (g.boundingBox.min.y + g.boundingBox.max.y) / 2;
    if (cy > TH + HR * 0.5) { g.translate(0, -neckY, 0); S.head.push(g); return false; }
    return true;
  });
  // Entfernte Figuren: Kopf und Unterglieder mit ihren Eltern zusammen zeichnen.
  for (const side of ['L', 'R']) {
    for (const [part, parent, pivot] of [['shin', 'leg', knee], ['fore', 'arm', elbow]]) {
      const pieces = S[part + side];
      if (far) { S[parent + side].push(...pieces); pieces.length = 0; }
      else for (const g of pieces) g.translate(0, pivot, 0);
    }
  }
  if (far) {
    for (const g of S.head) S.torso.push(g.translate(0, neckY, 0));
    S.head.length = 0;
  }
  const geo = {};
  for (const k of Object.keys(S)) if (k !== 'glow' && S[k].length) geo[k] = merge(S[k].map(paintPart));
  const height = HH + headY + HR + (c === 16 ? 0.85 : c === 11 ? 0.6 : c === 4 ? 0.45 : c === 5 || c === 7 || c === 12 || c === 14 || c === 19 ? 0.35 : 0.25);
  return {
    geo, knee, elbow, glow: S.glow, glowColor, HH, SW, TH, neckY, shoulderY, wide, height, seed: c * 31 + t * 7 + 1,
    mat: heroMaterial(),
    glowMat: glowColor ? new THREE.MeshBasicMaterial({ color: glowColor }) : null,
  };
}

/**
 * Figur aufstellen (Bauplan geteilt). c = Archetyp (0–19), t = Farbvariante (0–5)
 * Rückgabe: { root, update(dt, speed, mode), setName(name, mine), dispose(), height }
 */
export function buildHero(c, t, opts = {}) {
  let far = !!opts.far;
  const T = heroTemplate(c, t, far);
  const { HH, SW, TH, shoulderY, wide, glowColor, height, mat } = T;
  const r = rng(T.seed + Math.floor(Math.random() * 1000));
  // Geist: andere Spieler in Einzelrunden (Mehrfachauswahl/Ranking) – blass, ohne Schatten
  if (opts.ghost && !T.ghostMat) T.ghostMat = heroMaterial(true);
  const useMat = opts.ghost ? T.ghostMat : mat;
  const mk = (g) => { const m = new THREE.Mesh(g, useMat); m.castShadow = !opts.ghost; return m; };

  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  const legL = new THREE.Group(), legRt = new THREE.Group();
  legL.position.set(-SW * 0.36, HH, 0); legRt.position.set(SW * 0.36, HH, 0);

  const torso = new THREE.Group();
  torso.position.y = HH;

  const head = new THREE.Group();
  head.position.y = T.neckY;

  torso.add(head);
  const armL = new THREE.Group(), armRt = new THREE.Group();
  armL.position.set(-SW * 0.89, shoulderY, 0); armRt.position.set(SW * 0.89, shoulderY, 0);
  const shinL = new THREE.Group(), shinR = new THREE.Group(), foreL = new THREE.Group(), foreR = new THREE.Group();
  shinL.position.y = shinR.position.y = -T.knee;
  foreL.position.y = foreR.position.y = -T.elbow;
  legL.add(shinL); legRt.add(shinR); armL.add(foreL); armRt.add(foreR);
  const joints = { torso, head, armL, armR: armRt, legL, legR: legRt, shinL, shinR, foreL, foreR };
  const meshes = {};
  function dress(geo) {
    for (const key of Object.keys(joints)) {
      let mesh = meshes[key];
      if (geo[key] && !mesh) { mesh = meshes[key] = mk(geo[key]); joints[key].add(mesh); }
      if (!mesh) continue;
      mesh.visible = !!geo[key];
      if (mesh.visible) mesh.geometry = geo[key];
      mesh.castShadow = !far && !opts.ghost;
    }
  }
  dress(T.geo);
  function setFar(next) {
    if (next === far) return;
    far = next;
    dress(heroTemplate(c, t, far).geo);
  }
  torso.add(armL, armRt);
  body.add(legL, legRt, torso);
  const glows = [];
  if (glowColor) {
    for (const g of T.glow) {
      const m = new THREE.Mesh(g.geo, T.glowMat);
      m.position.set(...g.pos);
      (g.seg === 'armR' ? armRt : armL).add(m);
      glows.push(m);
      if (!T.haloMat) T.haloMat = new THREE.SpriteMaterial({ map: haloTex(), color: glowColor, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
      const halo = new THREE.Sprite(T.haloMat);
      halo.scale.set(0.9, 0.9, 1);
      m.add(halo);
    }
  }
  if (!opts.ghost) {
    const shadow = blobShadow();
    shadow.scale.setScalar(wide);
    root.add(shadow);
  }
  if (opts.scale) root.scale.setScalar(opts.scale);

  // ---- Animation
  let phase = opts.phase ?? r() * 10, walk = 0, run = 0, clock = r() * 10, modeT = 0, lastMode = 0, label = null;
  let lastYaw = null, lean = 0, glance = 0, glanceT = 2 + r() * 4, glanceTo = 0;
  // geglättete Pose: jede Haltung geht weich in die nächste über (statt zu springen)
  const SM = [[shinL.rotation, 'x'], [shinR.rotation, 'x'], [foreL.rotation, 'x'], [foreR.rotation, 'x'], [legL.rotation, 'x'], [legRt.rotation, 'x'], [armL.rotation, 'x'], [armL.rotation, 'z'], [armRt.rotation, 'x'], [armRt.rotation, 'z'],
    [torso.rotation, 'x'], [torso.rotation, 'y'], [torso.rotation, 'z'], [torso.scale, 'y'], [body.position, 'y'], [body.position, 'x'],
    [body.rotation, 'x'], [body.rotation, 'y'], [body.rotation, 'z'], [head.rotation, 'x'], [head.rotation, 'y'], [head.rotation, 'z']];
  let smPrev = null;
  function update(dt, speed, mode = 0) {
    clock += dt;
    if (mode !== lastMode) { lastMode = mode; modeT = 0; }
    modeT += dt;
    const moving = speed > 0.15;
    walk += ((moving ? 1 : 0) - walk) * Math.min(1, dt * 8);
    run += ((speed > 4.5 ? Math.min(1, (speed - 4.5) / 2.5) : 0) - run) * Math.min(1, dt * 5); // Laufen → Rennen
    phase += dt * (3 + Math.min(speed, 8) * 1.55);
    const s = Math.sin(phase);
    const breathe = Math.sin(clock * 2.2) * 0.02;
    // in Kurven nach innen lehnen (Drehgeschwindigkeit der Figur)
    const yaw = root.rotation.y;
    if (lastYaw != null && dt > 0) { let dy = yaw - lastYaw; while (dy > Math.PI) dy -= Math.PI * 2; while (dy < -Math.PI) dy += Math.PI * 2; lean += (Math.max(-0.32, Math.min(0.32, -(dy / dt) * 0.05)) * walk - lean) * Math.min(1, dt * 6); }
    lastYaw = yaw;
    const swing = 0.58 + run * 0.29, armSw = 0.48 + run * 0.29;
    const stride = Math.cos(phase);
    const bend = mode >= 10 ? 0 : walk * (0.54 + run * 0.64);
    const tuck = !moving && mode === 4 ? Math.sin((modeT % 0.9) * Math.PI / 0.9) * 0.95 : 0;
    shinL.rotation.x = Math.max(0, -stride) * bend + tuck;
    shinR.rotation.x = Math.max(0, stride) * bend + tuck;
    const pump = mode >= 10 ? 0 : 0.12 + walk * (0.32 + run * 0.52);
    foreL.rotation.x = -pump - s * bend * 0.12;
    foreR.rotation.x = -pump + s * bend * 0.12;
    legL.rotation.x = s * swing * walk;
    legRt.rotation.x = -s * swing * walk;
    let aL = -s * armSw * walk, aR = s * armSw * walk, zL = -0.08 - breathe - run * 0.12, zR = 0.08 + breathe + run * 0.12;
    const bounce = stride * stride;
    body.position.y = (bounce * (0.075 + run * 0.09) - 0.045) * walk;
    body.rotation.set(0, 0, lean + Math.sin(clock * 0.7) * 0.022 * (1 - walk)); // Gewicht verlagern im Stand
    body.position.x = Math.sin(clock * 0.7) * 0.025 * (1 - walk);
    torso.rotation.set(0.07 * walk + run * 0.2 + breathe * 0.5, s * (0.12 + run * 0.06) * walk, 0);
    torso.scale.y = 1 + breathe * 0.5 - (1 - bounce) * 0.035 * walk; // leichtes Stauchen beim Auftreten
    // Kopf: im Stand ab und zu umsehen, beim Gehen nach vorn (gleicht die Drehung des Rumpfs aus)
    glanceT -= dt;
    if (glanceT <= 0) { glanceT = 2.5 + r() * 4; glanceTo = r() < 0.35 ? 0 : (r() - 0.5) * 1.3; }
    glance += (glanceTo - glance) * Math.min(1, dt * 3);
    head.rotation.set(Math.sin(clock * 0.6) * 0.04 + bounce * 0.03 * walk - run * 0.12, glance * (1 - walk) - s * 0.1 * walk, Math.sin(clock * 0.5) * 0.03 * (1 - walk));
    if (!moving) {
      if (mode === 2) { zR = 2.7 + Math.sin(modeT * 11) * 0.3; aR = 0; head.rotation.z = Math.sin(modeT * 5.5) * 0.1; } // winken
      else if (mode === 3) { // tanzen
        const d = modeT * 7;
        body.position.y = Math.abs(Math.sin(d)) * 0.18;
        body.rotation.y = Math.sin(d * 0.5) * 0.5;
        zL = -2.4 - Math.sin(d) * 0.4; zR = 2.4 - Math.sin(d) * 0.4;
        legL.rotation.x = Math.max(0, Math.sin(d)) * 0.5; legRt.rotation.x = Math.max(0, -Math.sin(d)) * 0.5;
      } else if (mode === 4) { // springen
        const j = (modeT % 0.9) / 0.9;
        body.position.y = Math.sin(j * Math.PI) * 1.1;
        zL = -0.6 - Math.sin(j * Math.PI) * 1.4; zR = 0.6 + Math.sin(j * Math.PI) * 1.4;
        legL.rotation.x = legRt.rotation.x = -Math.sin(j * Math.PI) * 0.5;
      } else if (mode === 5) { // jubeln
        head.rotation.x = -0.35;
        const j = (modeT % 0.7) / 0.7;
        body.position.y = Math.sin(j * Math.PI) * 0.5;
        zL = -2.8 + Math.sin(modeT * 14) * 0.15; zR = 2.8 - Math.sin(modeT * 14) * 0.15;
      } else if (mode === 6) { // enttäuscht
        // Kurzes Schulterzucken, dann geht der Blick wieder zur Lösung.
        const shrug=Math.sin(Math.PI*Math.min(1,modeT/1.35));
        torso.rotation.x=.18*shrug;
        zL=-.12-.88*shrug; zR=-zL; aL=aR=-.49*shrug;
        head.rotation.set(.24*shrug,Math.sin(modeT*5)*.23*shrug,.2*shrug);
      } else if (mode === 7) { // lachen: Hände an den Bauch, schütteln
        body.position.y = Math.abs(Math.sin(modeT * 16)) * 0.08;
        torso.rotation.x = -0.15 + Math.sin(modeT * 16) * 0.05;
        head.rotation.x = -0.3 + Math.sin(modeT * 16) * 0.12;
        torso.rotation.z = Math.sin(modeT * 9) * 0.08;
        aL = aR = -0.75; zL = 0.35; zR = -0.35;
      } else if (mode === 8) { // staunen: zurücklehnen, Arme hoch
        const k = Math.min(1, modeT * 6);
        torso.rotation.x = -0.25 * k; head.rotation.x = -0.35 * k;
        zL = -1.9 * k; zR = 1.9 * k; aL = aR = -0.3 * k;
        body.position.y = Math.max(0, Math.sin(Math.min(1, modeT * 3) * Math.PI)) * 0.25;
      } else if (mode === 9) { // Daumen hoch: rechten Arm nach vorne oben
        const k = Math.min(1, modeT * 5);
        head.rotation.x = Math.sin(modeT * 9) * 0.12; // nicken
        aR = -2.1 * k + Math.sin(modeT * 6) * 0.08; zR = 0.15;
        body.position.y = Math.abs(Math.sin(modeT * 5)) * 0.05;
      }
    }
    // Ereignis-Haltungen (10–18): gelten auch in Bewegung (z. B. weggeschleudert, Sandsturm)
    if (mode >= 10) {
      const k = Math.min(1, modeT * 5);
      if (mode === 10) { // hingefallen: nach hinten umkippen, nach ~1,4 s wieder aufstehen
        const down = modeT < 1.4 ? Math.min(1, modeT * 5) : Math.max(0, 1 - (modeT - 1.4) * 2.2);
        body.rotation.x = -1.35 * down; body.position.y = 0.25 * down;
        zL = -1.2 * down; zR = 1.2 * down; aL = aR = -0.4 * down;
        legL.rotation.x = -0.5 * down; legRt.rotation.x = -0.2 * down;
      } else if (mode === 11) { // benommen: torkeln
        torso.rotation.z = Math.sin(modeT * 5) * 0.25; body.rotation.y = Math.sin(modeT * 3) * 0.4;
        head.rotation.set(Math.sin(modeT * 4) * 0.2, 0, Math.sin(modeT * 6) * 0.3); // benommen
        zL = -0.9 + Math.sin(modeT * 6) * 0.3; zR = 0.9 + Math.sin(modeT * 6 + 1) * 0.3;
      } else if (mode === 12) { // eingefroren: steif, Arme abgespreizt
        zL = -0.7; zR = 0.7; aL = aR = 0; torso.rotation.set(0, 0, 0); body.position.y = 0;
        legL.rotation.x = legRt.rotation.x = 0;
      } else if (mode === 13) { // heiße Füße: wildes Hüpfen
        body.position.y = Math.abs(Math.sin(modeT * 18)) * 0.45;
        legL.rotation.x = Math.sin(modeT * 18) * 0.9; legRt.rotation.x = -Math.sin(modeT * 18) * 0.9;
        zL = -2.6 + Math.sin(modeT * 20) * 0.3; zR = 2.6 - Math.sin(modeT * 20) * 0.3;
      } else if (mode === 14) { // durchgeschüttelt
        body.position.x = Math.sin(modeT * 40) * 0.08 * (1 - modeT / 1.8);
        body.position.y = Math.abs(Math.sin(modeT * 25)) * 0.12;
        zL = -1.6 + Math.sin(modeT * 30) * 0.5; zR = 1.6 - Math.sin(modeT * 31) * 0.5;
      } else if (mode === 15) { // fuchteln (Bienen)
        zL = -2.5 + Math.sin(clock * 22) * 0.5; zR = 2.5 + Math.sin(clock * 22 + 2) * 0.5; aL = Math.sin(clock * 17) * 0.6; aR = -aL;
      } else if (mode === 16) { // Arme vors Gesicht, vorgebeugt (Sandsturm)
        aL = aR = -1.7 * k; zL = 0.45 * k; zR = -0.45 * k; torso.rotation.x = 0.3 * k;
      } else if (mode === 17) { // herumgewirbelt
        body.rotation.y = modeT * 16; body.position.y = Math.sin(Math.min(1, modeT / 1.4) * Math.PI) * 0.9;
        zL = -1.5; zR = 1.5;
      } else if (mode === 18) { // schweben: Arme ausgebreitet, Beine paddeln langsam
        zL = -1.3 + Math.sin(clock * 1.6) * 0.25; zR = 1.3 - Math.sin(clock * 1.6) * 0.25; aL = aR = 0;
        legL.rotation.x = Math.sin(clock * 1.3) * 0.35; legRt.rotation.x = -Math.sin(clock * 1.3) * 0.35;
        torso.rotation.x = 0.1; body.rotation.z = Math.sin(clock * 0.9) * 0.12;
      }
    }
    fx(mode);
    shieldTick(dt);
    armL.rotation.set(aL, 0, zL);
    armRt.rotation.set(aR, 0, zR);
    // Pose glätten: Ziel steht jetzt in den Gelenken → weich dorthin (Zeitkonstante ~45 ms)
    const kS = 1 - Math.exp(-dt * 22);
    if (!smPrev) smPrev = SM.map(([o, k]) => o[k]);
    SM.forEach(([o, k], i) => {
      if ((mode === 14 && o === body.position && k === 'x') || (mode === 17 && o === body.rotation && k === 'y')) { smPrev[i] = o[k]; return; }
      const v = smPrev[i] + (o[k] - smPrev[i]) * kS;
      o[k] = v; smPrev[i] = v;
    });
    for (const g of glows) { g.rotation.y += dt * 2; g.position.y += Math.sin(clock * 3) * 0.002; }
  }
  // Effekte zu den Haltungen: Sterne (benommen), Eisblock (eingefroren), Regenbogen-Leuchten (Pilz)
  let fxStars = null, fxIce = null, fxGlow = null;
  function fx(mode) {
    if (mode === 11 && !fxStars) {
      fxStars = new THREE.Group();
      for (let i = 0; i < 3; i++) { const m = new THREE.Mesh(FX.star(), FX.starMat()); m.position.set(Math.cos(i * 2.1) * 0.5, 0, Math.sin(i * 2.1) * 0.5); fxStars.add(m); }
      fxStars.position.y = height + 0.15;
      root.add(fxStars);
    }
    if (fxStars) { fxStars.visible = mode === 11; if (fxStars.visible) { fxStars.rotation.y = clock * 5; fxStars.children.forEach((m, i) => { m.rotation.y = clock * 6 + i; }); } }
    if (mode === 12 && !fxIce) {
      fxIce = new THREE.Mesh(FX.ice(), FX.iceMat());
      fxIce.scale.set(wide * 0.9, height * 0.62, wide * 0.9);
      fxIce.position.y = height * 0.48;
      root.add(fxIce);
    }
    if (fxIce) { fxIce.visible = mode === 12; if (fxIce.visible) { const g = Math.min(1, modeT * 6); fxIce.scale.set(wide * 0.9 * g, height * 0.62 * g, wide * 0.9 * g); } }
    if (mode === 14 && !fxGlow) {
      fxGlow = new THREE.Sprite(new THREE.SpriteMaterial({ map: haloTex(), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
      fxGlow.scale.set(3.2, 3.2, 1);
      fxGlow.position.y = height * 0.55;
      root.add(fxGlow);
    }
    if (fxGlow) { fxGlow.visible = mode === 14; if (fxGlow.visible) fxGlow.material.color.setHSL((clock * 0.8) % 1, 1, 0.6); }
  }
  // Teams gegeneinander: Trikot in Teamfarbe über dem Rumpf (Gürtel bis Schultern) + heller Wappenkreis vorn
  let jersey = null;
  function setTeam(team) {
    if (jersey) { torso.remove(jersey); jersey = null; }
    if (!team) return;
    jersey = new THREE.Group();
    const m = jerseyMat(team.hex || team.color);
    const body = new THREE.Mesh(jerseyGeo(SW, TH), m);
    const emb = new THREE.Mesh(EMBLEM_GEO || (EMBLEM_GEO = new THREE.CircleGeometry(1, 20)), jerseyMat('#ffffff'));
    emb.scale.setScalar(SW * 0.28); emb.position.set(0, TH * 0.58, SW * 0.82 * 0.78 * 0.98 + 0.01);
    body.castShadow = true;
    jersey.add(body, emb);
    torso.add(jersey);
  }
  // Schild-Powerup: 1 = auf dem Rücken getragen, 2 = schützt gerade (Kuppel um die Figur)
  let backShield = null, dome = null, shieldLv = 0, domeT = 0;
  function setShield(lv) {
    if (lv === shieldLv) return;
    shieldLv = lv;
    if (lv === 1 && !backShield) {
      backShield = new THREE.Mesh(shieldGeo(), shieldMat());
      backShield.scale.setScalar(0.62); backShield.rotation.y = Math.PI; backShield.rotation.x = -0.12;
      backShield.position.set(0, shoulderY - 0.25, -SW * 0.62);
      torso.add(backShield);
    }
    if (backShield) backShield.visible = lv === 1;
    if (lv === 2 && !dome) { dome = bubble(); dome.position.y = height * 0.5; root.add(dome); }
    if (dome) { dome.visible = lv === 2; domeT = 0; }
  }
  function shieldTick(dt) {
    if (!dome || !dome.visible) return;
    domeT += dt;
    const pop = Math.min(1, domeT / 0.35);
    const s = height * 0.72 * (pop < 1 ? Math.sin(pop * Math.PI * 0.5) * (1 + Math.sin(pop * Math.PI) * 0.25) : 1 + Math.sin(domeT * 4) * 0.025);
    dome.scale.set(s * 1.05, s, s * 1.05);
  }
  function setName(name, mine, team = null) {
    if (label) { root.remove(label); label.material.dispose(); }
    // Namensschilder zwischenspeichern: beim Raumwechsel kommen dieselben 30 Figuren wieder
    const nk = (mine ? '1' : '0') + (team ? team.icon : '') + name;
    let tex = NAME_TEX.get(nk);
    if (!tex) { tex = nameTexture(name, mine, team); NAME_TEX.set(nk, tex); if (NAME_TEX.size > 200) { const [k0, t0] = NAME_TEX.entries().next().value; t0.dispose(); NAME_TEX.delete(k0); } }
    label = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, opacity: opts.ghost ? 0.45 : 1 }));
    label.scale.set(2.6, 0.65, 1);
    label.position.y = height + 0.35;
    label.renderOrder = mine ? 6 : 5;
    if (mine) label.material.depthTest=false;
    root.add(label);
  }
  /** nur das Namensschild gehört der Figur allein – Bauplan, Schatten und Leuchten sind geteilt */
  function dispose() {
    if (label) { label.material.dispose(); label = null; }
    if (fxGlow) { fxGlow.material.dispose(); fxGlow = null; }
  }
  update(0, 0, 0);
  if (opts.team) setTeam(opts.team);
  return { root, update, setFar, setName, setShield, setTeam, dispose, height, get label() { return label; } };
}

/** Trikot: etwas weiter als der Rumpf (gleiche Form), offen; je Figurgröße und Teamfarbe einmal erzeugt */
const JERSEY_GEO = new Map(), JERSEY_MAT = new Map();
let EMBLEM_GEO = null;
function jerseyGeo(SW, TH) {
  const k = SW.toFixed(2) + ':' + TH.toFixed(2);
  if (!JERSEY_GEO.has(k)) {
    const y0 = 0.17, y1 = TH - 0.04, f = 1.08;
    const g = new THREE.CylinderGeometry(SW * 0.82 * f, SW * (0.62 + 0.2 * (y0 / TH)) * f, y1 - y0, 14, 1, true);
    g.translate(0, (y0 + y1) / 2, 0);
    const cap = new THREE.SphereGeometry(SW * 0.82 * f, 14, 6, 0, Math.PI * 2, 0, Math.PI / 2);
    cap.scale(1, 0.34, 1); cap.translate(0, y1, 0);
    const m = merge([g.toNonIndexed(), cap.toNonIndexed()].map((x) => { x.deleteAttribute('uv'); return x; }));
    m.scale(1, 1, 0.78);
    m.computeVertexNormals();
    JERSEY_GEO.set(k, m);
  }
  return JERSEY_GEO.get(k);
}
function jerseyMat(color) {
  if (!JERSEY_MAT.has(color)) JERSEY_MAT.set(color, new THREE.MeshLambertMaterial({ color, side: THREE.DoubleSide, emissive: color, emissiveIntensity: 0.12 }));
  return JERSEY_MAT.get(color);
}
/** geteilte Bauteile der Effekte (einmal erzeugt) */
const FX = {
  _star: null, _starMat: null, _ice: null, _iceMat: null,
  star() { return this._star || (this._star = new THREE.OctahedronGeometry(0.16, 0)); },
  starMat() { return this._starMat || (this._starMat = new THREE.MeshBasicMaterial({ color: '#ffe14a' })); },
  ice() { return this._ice || (this._ice = new THREE.IcosahedronGeometry(1, 0)); },
  iceMat() { return this._iceMat || (this._iceMat = new THREE.MeshLambertMaterial({ color: '#dff4ff', emissive: '#4a88b8', emissiveIntensity: 0.35, transparent: true, opacity: 0.6, flatShading: true, depthWrite: false })); },
};

let haloT = null;
function haloTex() {
  if (haloT) return haloT;
  const c = canvas(64);
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.3, 'rgba(255,255,255,.4)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, 64, 64);
  haloT = texFrom(c, 1, false);
  return haloT;
}
export { haloTex };
