/* QuizE 3D – Laub, Nadeln, Palmwedel und Gras. Der Baum bleibt ein einziges Mesh: Die Blattbüschel sind kleine Flächen
   mit ausgestanztem Umriss, die auf den Kronen sitzen (gemeinsame Bildtafel, Teil CARD in der Texturkoordinate). */
import { THREE, U, NOISE_GLSL, canvas, col, rng, texFrom } from './gfx.js';
import { LEAF, WOOD, layerUniforms } from './surfaces.js';

export const CARD = 12;
export const CLUMP = 0, BOUGH = 1, FROND = 2;
let ATLAS = null;
function atlas() {
  if (ATLAS) return ATLAS;
  const S = 512, H = S / 2, c = canvas(S), ctx = c.getContext('2d'), r = rng(2024);
  const leaf = (x, y, s, a, v, slim = 0.62) => {
    ctx.save(); ctx.translate(x, y); ctx.rotate(a);
    const g = ctx.createLinearGradient(-s * 0.4, 0, s * 0.4, 0); g.addColorStop(0, `rgb(${v + 22},${v + 22},${v + 4})`); g.addColorStop(0.5, `rgb(${v},${v},${v - 12})`); g.addColorStop(1, `rgb(${v - 30},${v - 28},${v - 24})`);
    ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(0, -s); ctx.quadraticCurveTo(s * slim, -s * 0.1, 0, s * 0.8); ctx.quadraticCurveTo(-s * slim, -s * 0.1, 0, -s); ctx.fill(); ctx.restore();
  };
  // Büschel: Blätter zeigen vom Zentrum nach außen, vorn hell
  for (let i = 0; i < 90; i++) { const k = i / 90, d = (1 - k * 0.8) * H * 0.35 * Math.sqrt(0.25 + r() * 0.75), a = r() * 6.28; leaf(H / 2 + Math.cos(a) * d, H / 2 + Math.sin(a) * d, H * (0.085 + r() * 0.05), a + Math.PI / 2 + (r() - 0.5) * 0.9, 120 + k * 100 + r() * 22); }
  // Tannenzweig: wächst nach oben, Nadeln seitlich
  ctx.save(); ctx.translate(H, 0);
  for (let j = 0; j < 5; j++) { const lean = (j - 2) * 0.42, bx = H * 0.5, by = H * 0.97, L = H * (0.92 - Math.abs(j - 2) * 0.13);
    for (let i = 0; i < 46; i++) { const f = i / 46, x = bx + Math.sin(lean) * L * f, y = by - Math.cos(lean) * L * f, l = H * 0.13 * (1 - f * 0.62), v = 128 + f * 90 + r() * 26;
      for (const s of [-1, 1]) { ctx.strokeStyle = `rgb(${v},${v},${v - 8})`; ctx.lineWidth = H / 58; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + Math.sin(lean + s * 0.95) * l, y - Math.cos(lean + s * 0.95) * l); ctx.stroke(); } } }
  ctx.restore();
  // Palmwedel: Mittelrippe, lange schmale Fiedern
  ctx.save(); ctx.translate(0, H);
  for (let i = 0; i < 40; i++) { const f = i / 40, y = H * (0.98 - f * 0.93), l = H * 0.47 * Math.sin(Math.PI * Math.min(1, 0.16 + f * 0.86)), v = 150 + (i % 3) * 26 + r() * 20;
    for (const s of [-1, 1]) { ctx.fillStyle = `rgb(${v},${v},${v - 18})`; ctx.beginPath(); ctx.moveTo(H / 2, y); ctx.quadraticCurveTo(H / 2 + s * l * 0.6, y - H * 0.055, H / 2 + s * l, y - H * 0.02 + H * 0.05); ctx.quadraticCurveTo(H / 2 + s * l * 0.55, y - H * 0.01, H / 2, y + H * 0.032); ctx.fill(); } }
  ctx.strokeStyle = '#d6d2b4'; ctx.lineWidth = H / 46; ctx.beginPath(); ctx.moveTo(H / 2, H); ctx.lineTo(H / 2, H * 0.05); ctx.stroke(); ctx.restore();
  // Farbe unter den durchsichtigen Rand ziehen, sonst entstehen dunkle Säume
  const im = ctx.getImageData(0, 0, S, S), d = im.data;
  for (let i = 0; i < d.length; i += 4) if (d[i + 3] < 8) { d[i] = 150; d[i + 1] = 150; d[i + 2] = 138; d[i + 3] = 1; }
  ctx.putImageData(im, 0, 0);
  ATLAS = texFrom(c, 1); ATLAS.wrapS = ATLAS.wrapT = THREE.ClampToEdgeWrapping; ATLAS.userData.shared = true;
  return ATLAS;
}

/** Sammelt ausgestanzte Flächen; done() liefert die Geometrie (beide Seiten, gleiche weiche Normale) */
export function cardSet() {
  const P = [], N = [], C = [], T = [];
  const tri = (pts, nor, cols, uvs) => { for (let i = 0; i < 3; i++) { P.push(pts[i].x, pts[i].y, pts[i].z); N.push(nor[i].x, nor[i].y, nor[i].z); C.push(cols[i].r, cols[i].g, cols[i].b); T.push(CARD * 64 + uvs[i][0], uvs[i][1]); } };
  const cell = (kind, u, v) => [(kind % 2) * 0.5 + 0.004 + u * 0.492, (kind < 2 ? 0.5 : 0) + 0.004 + v * 0.492];
  return {
    /** Viereck aus vier Eckpunkten (unten links, unten rechts, oben rechts, oben links) */
    quad(kind, q, nor, low, high, v0 = 0, v1 = 1) {
      const n = Array.isArray(nor) ? nor : [nor, nor, nor, nor], c = [low, low, high, high], u = [cell(kind, 0, v0), cell(kind, 1, v0), cell(kind, 1, v1), cell(kind, 0, v1)];
      for (const o of [[0, 1, 2], [0, 2, 3], [2, 1, 0], [3, 2, 0]]) tri(o.map((i) => q[i]), o.map((i) => n[i]), o.map((i) => c[i]), o.map((i) => u[i]));
    },
    done() {
      const g = new THREE.BufferGeometry();
      for (const [k, a, s] of [['position', P, 3], ['normal', N, 3], ['color', C, 3], ['uv', T, 2]]) g.setAttribute(k, new THREE.Float32BufferAttribute(a, s));
      g.userData.surface = [[0, P.length / 3, CARD, true]];
      return g;
    },
  };
}
let lite = false;
/** auf Handys weniger, dafür größere Blattbüschel */
export function foliageDetail(hi) { lite = !hi; }
/** Blattbüschel rund um eine Kronenkugel */
export function leafCards(r, rad, x, y, z, dark, light, n = 13) {
  const set = cardSet(), a = col(dark), b = col(light), d = new THREE.Vector3(), t = new THREE.Vector3(), u = new THREE.Vector3(), v = new THREE.Vector3(), turn = r() * 6.28, big = lite ? 1.2 : 1;
  if (lite) n = Math.ceil(n * 0.65);
  for (let i = 0; i < n; i++) {
    const h = 0.96 - (i / (n - 1)) * 1.5, w = Math.sqrt(Math.max(0, 1 - h * h)), an = i * 2.4 + turn;
    d.set(Math.cos(an) * w, h, Math.sin(an) * w);
    const p = new THREE.Vector3(x, y, z).addScaledVector(d, rad * 0.9); p.y -= d.y * rad * 0.1;
    t.copy(d).add(new THREE.Vector3(r() - 0.5, r() - 0.2, r() - 0.5)).normalize();
    u.set(-t.z, 0, t.x); if (u.lengthSq() < 1e-3) u.set(1, 0, 0); u.normalize().applyAxisAngle(t, r() * 6.28); v.crossVectors(t, u);
    const s = rad * r.range(0.52, 0.7) * big, at = (su, sv) => p.clone().addScaledVector(u, su * s).addScaledVector(v, sv * s);
    const nor = d.clone(); nor.y = nor.y * 0.8 + 0.3; nor.normalize();
    const k = Math.pow(h * 0.5 + 0.5, 0.8), c0 = a.clone().lerp(b, k * 0.8), c1 = a.clone().lerp(b, Math.min(1, k * 0.9 + 0.22));
    const q = [at(-1, -1), at(1, -1), at(1, 1), at(-1, 1)];
    const cy = q.map((e) => e.y), hiTop = (cy[2] + cy[3]) >= (cy[0] + cy[1]);
    set.quad(CLUMP, q, nor, hiTop ? c0 : c1, hiTop ? c1 : c0);
  }
  return set.done();
}
/** Kranz aus Tannenzweigen: von (innen, oben) nach (außen, unten) */
export function boughs(r, inner, outer, y0, y1, n, dark, light, snow = 0) {
  const set = cardSet(), a = col(dark), b = col(light), w = col('#f3f8ff'), turn = r() * 6.28;
  for (let i = 0; i < n; i++) {
    const an = turn + (i / n) * Math.PI * 2 + (r() - 0.5) * 0.25, cx = Math.cos(an), cz = Math.sin(an), hw = outer * r.range(0.42, 0.56), o = outer * r.range(0.92, 1.12), dy = (r() - 0.5) * 0.3;
    const at = (d, s, y) => new THREE.Vector3(cx * d - cz * s, y, cz * d + cx * s), nor = new THREE.Vector3(cx * 0.55, 0.84, cz * 0.55).normalize();
    const c0 = a.clone().lerp(b, 0.25), c1 = b.clone().lerp(w, snow && r() < 0.8 ? snow : 0); if (snow) c0.lerp(w, snow * 0.45);
    set.quad(BOUGH, [at(inner, -hw, y0 + dy), at(inner, hw, y0 + dy), at(o, hw * 0.9, y1 + dy), at(o, -hw * 0.9, y1 + dy)], nor, c0, c1);
  }
  return set.done();
}
/** ein Palmwedel: gebogener Streifen ab (x, y, z) in Richtung an */
export function frond(x, y, z, an, len, rise, drop, dark, light) {
  const set = cardSet(), a = col(dark), b = col(light), n = 5, cx = Math.cos(an), cz = Math.sin(an), row = [];
  for (let i = 0; i <= n; i++) { const f = i / n, d = len * f * (1 - 0.14 * f), h = rise * f - drop * f * f, w = len * 0.2; row.push([-1, 1].map((s) => new THREE.Vector3(x + cx * d - cz * s * w, y + h - 0.1 * len * 0.5, z + cz * d + cx * s * w))); }
  const nor = new THREE.Vector3(cx * 0.25, 0.95, cz * 0.25).normalize();
  for (let i = 0; i < n; i++) set.quad(FROND, [row[i][0], row[i][1], row[i + 1][1], row[i + 1][0]], nor, a.clone().lerp(b, 0.25 + 0.7 * i / n), a.clone().lerp(b, 0.25 + 0.7 * (i + 1) / n), i / n, (i + 1) / n);
  return set.done();
}

const WIND = (strength, scale) => `{
    float bend = max(0., position.y * ${scale.toFixed(3)}); bend *= bend;
    float w = sin(uTime * 1.7 + wPos.x * .35 + wPos.z * .27) * .6 + sin(uTime * 3.1 + wPos.x * .9) * .25;
    transformed.x += w * ${strength.toFixed(3)} * bend;
    transformed.z += cos(uTime * 1.3 + wPos.z * .4) * ${(strength * 0.6).toFixed(3)} * bend;
    float gst = uGust * (.75 + .25 * sin(uTime * 6. + wPos.x * .5));
    transformed.xz += uWindDir * gst * ${(strength * 5).toFixed(3)} * bend + vec2(w, -w) * gst * ${(strength * 2).toFixed(3)} * bend;
  }`;
const HEAD = 'uniform float uTime, uGust; uniform vec2 uWindDir; varying vec2 vS; varying vec3 vWp; varying float vTone;\n';
const POS = `vec4 wPos = vec4(transformed, 1.); vTone = 0.;
  #ifdef USE_INSTANCING
    wPos = instanceMatrix * wPos; vTone = fract(instanceMatrix[3].x * 1.37 + instanceMatrix[3].z * 2.11);
  #endif
  wPos = modelMatrix * wPos; vWp = wPos.xyz;`;
const uAtlas = { value: null };
/** Kronen und Stämme: Laub schwankt mit dem Baum, die Büschel flattern einzeln. mesh.customDepthMaterial = m.userData.depth */
export function leafMaterial(hi) {
  uAtlas.value = atlas();
  const L = layerUniforms(hi), m = new THREE.MeshLambertMaterial({ vertexColors: true });
  const vert = (s, wind) => HEAD + NOISE_GLSL + s.replace('#include <begin_vertex>', `#include <begin_vertex>
      vS = uv; ${POS} ${wind}
      if (uv.x > ${CARD * 64 - 32}.) { float f = uTime * 3.4 + wPos.x * 2.3 + wPos.z * 1.9 + wPos.y * 2.7; transformed += vec3(sin(f), sin(f * 1.3) * .6, cos(f * .9)) * (.028 + uGust * .09); }
      vTone = vTone * .3 + vnoise(wPos.xz * .5 + wPos.y * .4) * .7;`);
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, L, { uAtlas, uTime: U.uTime, uGust: U.uGust, uWindDir: U.uWindDir });
    sh.vertexShader = vert(sh.vertexShader, WIND(0.05, 0.25));
    sh.fragmentShader = `uniform float uTime; uniform sampler2DArray uLayers; uniform sampler2D uAtlas; uniform float uGain[10]; varying vec2 vS; varying vec3 vWp; varying float vTone;\n` + sh.fragmentShader
      .replace('#include <map_fragment>', `float kind = floor((vS.x + 32.) / 64.);
        if (kind > ${CARD - 1}.5) { vec4 t = texture2D(uAtlas, vec2(vS.x - ${CARD * 64}., vS.y)); if (t.a < .42) discard; diffuseColor.rgb *= t.rgb * 2.1; }
        else { int layer = kind == ${WOOD}. ? ${WOOD} : ${LEAF}; diffuseColor.rgb *= texture(uLayers, vec3(vS.x - kind * 64., vS.y, float(layer))).rgb * uGain[layer]; if (kind != ${WOOD}.) diffuseColor.rgb *= .82; }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        if (kind != ${WOOD}.) diffuseColor.rgb *= mix(vec3(.74, .8, .72), vec3(1.26, 1.18, 1.04), vTone);`);
  };
  m.customProgramCacheKey = () => 'foliage';
  if (hi) { // Schatten mit dem Umriss der Blätter
    const d = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
    d.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, { uAtlas, uTime: U.uTime, uGust: U.uGust, uWindDir: U.uWindDir });
      sh.vertexShader = vert(sh.vertexShader, WIND(0.05, 0.25));
      sh.fragmentShader = 'uniform sampler2D uAtlas; varying vec2 vS;\n' + sh.fragmentShader.replace('#include <map_fragment>', `if (vS.x > ${CARD * 64 - 32}. && texture2D(uAtlas, vec2(vS.x - ${CARD * 64}., vS.y)).a < .42) discard;`);
    };
    d.customProgramCacheKey = () => 'foliage-depth';
    m.userData.depth = d;
    m.addEventListener('dispose', () => d.dispose());
  }
  return m;
}

/** Grasbüschel: schmale, gebogene Halme */
export function grassTuft(r, low, high, n = 7) {
  const P = [], C = [], a = col(low), b = col(high);
  for (let i = 0; i < n; i++) {
    const an = (i / n) * Math.PI * 2 + r() * 0.8, h = r.range(0.26, 0.62), w = r.range(0.022, 0.04), d = r() * 0.17, ox = Math.cos(an) * d, oz = Math.sin(an) * d, lean = r.range(0.06, 0.26), px = -Math.sin(an) * w, pz = Math.cos(an) * w;
    const at = (f, s) => [ox + Math.cos(an) * lean * f * f + px * s * (1 - f * 0.55), h * f, oz + Math.sin(an) * lean * f * f + pz * s * (1 - f * 0.55)];
    const A = at(0, -1), B = at(0, 1), D = at(0.55, -1), E = at(0.55, 1), T = at(1, 0), shade = r.range(0.86, 1.1);
    const c = [0, 0.62, 1].map((f) => a.clone().lerp(b, f).multiplyScalar(shade));
    for (const [p, q] of [[A, 0], [B, 0], [E, 1], [A, 0], [E, 1], [D, 1], [D, 1], [E, 1], [T, 2]]) { P.push(...p); C.push(c[q].r, c[q].g, c[q].b); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(P.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
  return g;
}
/** Blume mit fünf gewölbten Blütenblättern, Stiel und zwei Blättern */
export function flower(r, color) {
  const P = [], C = [], push = (pts, cs) => pts.forEach((p, i) => { P.push(...p); const c = cs[i]; C.push(c.r, c.g, c.b); });
  const petal = col(color), deep = petal.clone().multiplyScalar(0.62), green = col('#4d8a30'), dark = col('#2f6126'), eye = col('#ffe27a'), H = 0.4;
  const w = 0.012;
  for (const [x, z] of [[w, 0], [0, w]]) push([[-x, 0, -z], [x, 0, z], [x, H, z], [-x, 0, -z], [x, H, z], [-x, H, -z]], [dark, dark, green, dark, green, green]);
  for (const s of [-1, 1]) push([[0, 0.1, 0], [s * 0.09, 0.2, 0.035], [s * 0.17, 0.17, 0]], [dark, green, green]);
  const n = 5, R = 0.125;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2, s = 0.56, p = (d, da, y) => { const x = Math.cos(a + da) * d; return [x, H + y + x * 0.55, Math.sin(a + da) * d]; }; // Blüte schaut leicht zur Seite
    const c = [0, 0, 0], l = p(R * 0.72, -s, 0.035), q = p(R * 0.72, s, 0.035), t = p(R * 1.12, 0, 0.012); c[1] = H;
    push([c, l, t, c, t, q], [deep, petal, petal, deep, petal, petal]);
  }
  const e = 0.036; for (let i = 0; i < 5; i++) { const a = (i / 5) * 6.283, b = ((i + 1) / 5) * 6.283; push([[-0.01, H + 0.05, 0], [Math.cos(a) * e, H + 0.02 + Math.cos(a) * e * 0.55, Math.sin(a) * e], [Math.cos(b) * e, H + 0.02 + Math.cos(b) * e * 0.55, Math.sin(b) * e]], [eye, eye, eye]); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(P.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
  return g;
}
/** Gras und Blumen: von beiden Seiten gleich hell, Farbe folgt den Flecken der Wiese, Böen laufen als Wellen durch */
export function grassMaterial(shade = 0) {
  const m = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, { uTime: U.uTime, uGust: U.uGust, uWindDir: U.uWindDir, uShade: { value: shade } });
    sh.vertexShader = 'uniform float uShade; varying float vLight;\n' + HEAD + NOISE_GLSL + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      vS = vec2(position.y, 0.); ${POS} ${WIND(0.3, 2.2)}
      { float wave = smoothstep(.45, .8, vnoise(wPos.xz * .22 - vec2(uTime * .9, uTime * .35))); transformed.xz += vec2(.34, .16) * wave * position.y; transformed.y -= wave * position.y * .12; vS.y = wave;
        vTone = mix(.84, 1.14, vnoise(wPos.xz * .16)) * mix(.88, 1.1, vTone) * (1. + wave * .16);
        vLight = 1. - uShade * smoothstep(.42, .68, vnoise(wPos.xz * .07 + uTime * vec2(.055, .03))); }`);
    sh.fragmentShader = 'varying vec2 vS; varying float vTone, vLight;\n' + sh.fragmentShader
      .replace('#include <normal_fragment_begin>', 'float faceDirection = 1.; vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;')
      .replace('#include <color_fragment>', `#include <color_fragment>
        diffuseColor.rgb *= vTone * mix(.7, 1., smoothstep(0., .2, vS.x));`)
      .replace('#include <opaque_fragment>', `outgoingLight *= vLight;
        #include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => 'grass';
  return m;
}
