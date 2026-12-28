/* QuizE 3D-Abenteuer – Ereignisse, die die Lehrkraft auslöst (20 s).
   Vier gibt es überall, dazu je Landschaft zwei passende. Alle Abläufe (wo ein Schneeball rollt,
   wann ein Blitz einschlägt …) hängen nur von Startzeit und Zufallswert des Servers ab → auf allen
   Handys und dem Beamer gleich. Wirkung auf die eigene Figur (langsamer, ausrutschen, umgeworfen)
   rechnet jedes Handy selbst; die Haltung der Figur geht wie Emojis an die anderen. */
import { THREE, U, rng, col, mixHex, canvas, texFrom, particles, disposeDeep, merge, place, solidColor, fbm2 } from './gfx.js';
import { A, R8, PILLAR_R } from './room.js';

export { EVENTS, EVENT_BY_ID, eventsFor } from './event-list.js';
import { EVENT_BY_ID } from './event-list.js';

const clamp01 = (v) => Math.max(0, Math.min(1, v));
const IN = A - 1.6; // begehbarer Radius (ungefähr)
const UP = new THREE.Vector3(0, 1, 0);

// ---------------------------------------------------------------- Bausteine
function softTex(inner = 'rgba(255,255,255,1)', mid = 'rgba(255,255,255,.35)') {
  const c = canvas(64);
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, inner); g.addColorStop(0.35, mid); g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, 64, 64);
  return texFrom(c, 1, false);
}
/**
 * Fliegende Teilchen (Regen, Sand, Blätter, Funken) in einem Kasten um die Raummitte, mit Wind.
 * shape: 0 rund, 1 Blatt, 2 senkrechter Strich (Regen), 3 waagrechter Strich (Böen)
 */
function flyers(count, color, { R = 28, H = 14, size = 6, shape = 0, wob = 0.4, additive = false, y0 = 0 } = {}) {
  const g = new THREE.BufferGeometry();
  const pos = new Float32Array(count * 3), rnd = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) {
    pos[i * 3] = (Math.random() * 2 - 1) * R; pos[i * 3 + 1] = Math.random() * H; pos[i * 3 + 2] = (Math.random() * 2 - 1) * R;
    for (let j = 0; j < 4; j++) rnd[i * 4 + j] = Math.random();
  }
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('rnd', new THREE.BufferAttribute(rnd, 4));
  const m = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, fog: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    uniforms: { uTime: U.uTime, off: { value: new THREE.Vector3() }, c: { value: col(color) }, op: { value: 0 }, R: { value: R }, H: { value: H }, Y0: { value: y0 }, sz: { value: size }, wob: { value: wob }, px: { value: Math.min(2, window.devicePixelRatio || 1) } },
    vertexShader: `attribute vec4 rnd; uniform float uTime, R, H, Y0, sz, wob, px; uniform vec3 off; varying vec4 vR;
      void main(){
        vR = rnd;
        vec3 p = position + off * (0.75 + rnd.w * 0.5);
        p += vec3(sin(uTime*1.3+rnd.x*20.), sin(uTime*1.7+rnd.y*20.)*.5, cos(uTime*1.1+rnd.z*20.)) * wob;
        p.x = mod(p.x + R, 2.*R) - R; p.z = mod(p.z + R, 2.*R) - R; p.y = Y0 + mod(p.y, H);
        vec4 mv = modelViewMatrix * vec4(p, 1.);
        gl_PointSize = sz * (0.6 + rnd.w * 0.8) * px * (12. / max(1., -mv.z));
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `uniform vec3 c; uniform float op; varying vec4 vR;
      void main(){
        vec2 q = gl_PointCoord * 2. - 1.;
        float a;
        vec3 cc = c;
        ${shape === 1 ? `float ang = vR.x * 6.28; vec2 r = vec2(cos(ang)*q.x - sin(ang)*q.y, sin(ang)*q.x + cos(ang)*q.y);
          a = 1. - smoothstep(.7, .85, length(r * vec2(1., 2.2))); cc = mix(c, c * vec3(1.25, .75, .45), vR.y);`
        : shape === 2 ? `a = (1. - smoothstep(.04, .12, abs(q.x))) * (1. - abs(q.y));`
        : shape === 3 ? `a = (1. - smoothstep(.03, .1, abs(q.y))) * (1. - abs(q.x)) * .8;`
        : `a = pow(max(0., 1. - length(q)), 1.8);`}
        gl_FragColor = vec4(cc, a * op);
        #include <colorspace_fragment>
      }`,
  });
  const pts = new THREE.Points(g, m);
  pts.frustumCulled = false;
  pts.renderOrder = 8;
  return pts;
}
// ---------------------------------------------------------------- Shader-Bausteine (Texturen werden im Shader gemalt → scharf, bewegt, ohne Bilddateien)
const GLSL_NOISE = `
float hs(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
vec2 hs2(vec2 p){ p = vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3))); return fract(sin(p) * 43758.5453); }
float vn(vec2 p){ vec2 i = floor(p), f = fract(p); vec2 u = f*f*(3.-2.*f); return mix(mix(hs(i), hs(i+vec2(1,0)), u.x), mix(hs(i+vec2(0,1)), hs(i+vec2(1,1)), u.x), u.y); }
float fb(vec2 p){ float s = 0., a = .5; for (int i = 0; i < 4; i++) { s += a * vn(p); p = p * 2.03 + 7.1; a *= .5; } return s; }
// Voronoi: x = Abstand zur Zellmitte, y = Abstand zur Zellkante, z = Zufall der Zelle
vec3 vor(vec2 x, float t){ vec2 n = floor(x), f = fract(x); float d1 = 8., d2 = 8., id = 0.;
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) { vec2 g = vec2(float(i), float(j)); vec2 o = hs2(n + g);
    vec2 r = g + .5 + .42 * sin(t + 6.2831 * o) - f; float d = dot(r, r);
    if (d < d1) { d2 = d1; d1 = d; id = hs(n + g); } else if (d < d2) d2 = d; }
  return vec3(sqrt(d1), sqrt(d2) - sqrt(d1), id); }
`;
/**
 * Bodenfläche mit eigenem Shader (Nebel der Szene inklusive). body setzt vec4 col; zur Verfügung stehen
 * q (−1…1 über die Fläche), vU (UV), vW (Weltposition), uTime, op (Deckkraft) und eigene Uniforms.
 */
function decalMat(body, uniforms = {}, { additive = false, toneMapped = true, decl = '' } = {}) {
  const m = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, fog: true, toneMapped, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog]),
    vertexShader: `varying vec2 vU; varying vec3 vW;
      #include <fog_pars_vertex>
      void main(){ vU = uv; vec4 wp = modelMatrix * vec4(position, 1.); vW = wp.xyz; vec4 mvPosition = viewMatrix * wp; gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: `uniform float uTime, op; varying vec2 vU; varying vec3 vW; ${decl}
      ${GLSL_NOISE}
      #include <fog_pars_fragment>
      void main(){ vec2 q = vU * 2. - 1.; vec4 col = vec4(0.);
        ${body}
        if (col.a < .004) discard;
        gl_FragColor = col;
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`,
  });
  Object.assign(m.uniforms, { uTime: U.uTime, op: { value: 0 } }, uniforms); // ohne Kopie: uTime bleibt die gemeinsame Uhr
  return m;
}
/** flache Scheibe am Boden mit Shader */
function decal(mat, r = 1, y = 0.04, seg = 40) {
  const m = new THREE.Mesh(new THREE.CircleGeometry(r, seg), mat);
  m.rotation.x = -Math.PI / 2; m.position.y = y; m.renderOrder = 3;
  return m;
}
/** Textur aus Rauschen (klein rechnen, weich hochskalieren) */
function noiseCanvas(size, px, seed = 0) {
  const c = canvas(size); const ctx = c.getContext('2d');
  const s = 96, img = ctx.createImageData(s, s);
  for (let y = 0; y < s; y++) for (let x = 0; x < s; x++) {
    const [r, g, b, a] = px(x / s, y / s, fbm2(x / s * 6 + seed, y / s * 6 - seed));
    const i = (y * s + x) * 4; img.data[i] = r; img.data[i + 1] = g; img.data[i + 2] = b; img.data[i + 3] = a;
  }
  const tmp = canvas(s); tmp.getContext('2d').putImageData(img, 0, 0);
  ctx.imageSmoothingEnabled = true; ctx.drawImage(tmp, 0, 0, size, size);
  return c;
}
/** Wolke/Staub: weicher Fleck mit Rauschen (für Nebelbänke, Staub- und Schneewolken) */
function puffTex(seed = 0, rgb = [255, 255, 255]) {
  return texFrom(noiseCanvas(128, (x, y, n) => {
    const d = Math.hypot(x - 0.5, y - 0.5) * 2;
    const a = Math.max(0, 1 - d) ** 1.4 * Math.min(1, Math.max(0, n * 1.9 - 0.25));
    return [rgb[0], rgb[1], rgb[2], Math.round(255 * a)];
  }, seed), 1, false);
}
/** Wölkchen, die aufsteigen, wachsen und verblassen (Staub beim Erdbeben, Schneegischt, Einschläge) */
function puffPool(n, tex, color, { life = 1.2, grow = 3, rise = 1.2, opacity = 0.75 } = {}) {
  const g = new THREE.Group();
  const items = [];
  for (let i = 0; i < n; i++) {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, color, transparent: true, depthWrite: false, opacity: 0 }));
    s.visible = false; g.add(s); items.push({ s, t: 9, x: 0, y: 0, z: 0, sz: 1, rot: 0 });
  }
  let next = 0;
  return {
    group: g,
    spawn(x, y, z, sz = 1) { const it = items[next]; next = (next + 1) % n; Object.assign(it, { t: 0, x, y, z, sz, rot: Math.random() * 6.28 }); it.s.visible = true; },
    update(dt) {
      for (const it of items) {
        if (it.t >= life) { it.s.visible = false; continue; }
        it.t += dt; const f = Math.min(1, it.t / life);
        const sc = it.sz * (0.6 + grow * Math.sqrt(f));
        it.s.scale.set(sc, sc, 1); it.s.position.set(it.x, it.y + rise * f, it.z);
        it.s.material.opacity = opacity * (1 - f) * Math.min(1, f * 8); it.s.material.rotation = it.rot + f * 0.8;
      }
    },
  };
}
/** Regentropfen bzw. Wellen: Ringe, die sich auf dem Boden/Wasser ausbreiten */
function ripples(n, color, R, rate = 1.3, size = 26) {
  const g = new THREE.BufferGeometry();
  const pos = new Float32Array(n * 3), rnd = new Float32Array(n);
  for (let i = 0; i < n; i++) { const a = Math.random() * 6.28, d = Math.sqrt(Math.random()) * R; pos[i * 3] = Math.cos(a) * d; pos[i * 3 + 2] = Math.sin(a) * d; rnd[i] = Math.random(); }
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('rnd', new THREE.BufferAttribute(rnd, 1));
  const m = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { uTime: U.uTime, c: { value: col(color) }, op: { value: 0 }, px: { value: Math.min(2, window.devicePixelRatio || 1) } },
    vertexShader: `attribute float rnd; uniform float uTime, px; varying float vP;
      void main(){ vP = fract(uTime * ${rate.toFixed(2)} * (.7 + rnd * .6) + rnd * 13.); vec4 mv = modelViewMatrix * vec4(position, 1.);
        gl_PointSize = ${size.toFixed(1)} * (.3 + vP) * px * (12. / max(1., -mv.z)); gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `uniform vec3 c; uniform float op; varying float vP;
      void main(){ vec2 q = gl_PointCoord * 2. - 1.; q.y *= 1.9; float d = length(q); float ring = smoothstep(.16, 0., abs(d - .8));
        gl_FragColor = vec4(c, ring * (1. - vP) * op);
        #include <colorspace_fragment>
      }`,
  });
  const p = new THREE.Points(g, m); p.frustumCulled = false; p.renderOrder = 7;
  return p;
}
/** Kreis auf dem Boden (Warnung, Schatten, Strudel) */
function disc(color, opacity = 0.6, r = 1, seg = 28) {
  const m = new THREE.Mesh(new THREE.CircleGeometry(r, seg), new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, fog: true }));
  m.rotation.x = -Math.PI / 2;
  m.renderOrder = 3;
  return m;
}
function ring(color, r0, r1, opacity = 0.8) {
  const m = new THREE.Mesh(new THREE.RingGeometry(r0, r1, 32), new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, side: THREE.DoubleSide }));
  m.rotation.x = -Math.PI / 2;
  m.renderOrder = 4;
  return m;
}
const lam = (c, o = {}) => new THREE.MeshLambertMaterial({ color: c, flatShading: true, ...o });
/** Punkt im Raum (nicht an der Säule, nicht zu nah an der Wand) */
function spot(r, rMin = PILLAR_R + 2, rMax = IN - 2) {
  const a = r() * Math.PI * 2, d = Math.sqrt(r.range((rMin / rMax) ** 2, 1)) * rMax;
  return { x: Math.cos(a) * d, z: Math.sin(a) * d };
}
/** gerade Bahn quer durch den Raum, an der Säule vorbei */
function chord(r) {
  const ang = r() * Math.PI * 2, d = (r() < 0.5 ? -1 : 1) * r.range(PILLAR_R + 2.2, IN - 3);
  const dx = Math.cos(ang), dz = Math.sin(ang);
  const L = Math.sqrt(Math.max(4, A * A - d * d));
  return { dx, dz, ox: -dz * d, oz: dx * d, L };
}
/** Abstand Punkt–Figur und Richtung weg davon */
function away(px, pz, x, z) { const dx = px - x, dz = pz - z, d = Math.hypot(dx, dz) || 1; return { d, x: dx / d, z: dz / d }; }

/** Bienenschwarm: gelb-schwarz gestreifte Punkte, die schnell um die Mitte schwirren */
function swarm(n) {
  const g = new THREE.BufferGeometry();
  const pos = new Float32Array(n * 3), rnd = new Float32Array(n * 4);
  for (let i = 0; i < n * 4; i++) rnd[i] = Math.random();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('rnd', new THREE.BufferAttribute(rnd, 4));
  const m = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { uTime: U.uTime, px: { value: Math.min(2, window.devicePixelRatio || 1) } },
    vertexShader: `attribute vec4 rnd; uniform float uTime, px; varying vec4 vR;
      void main(){ vR = rnd; float t = uTime * (2.5 + rnd.w * 3.);
        vec3 p = vec3(sin(t + rnd.x * 30.) * (0.6 + rnd.y * 1.4), sin(t * 1.7 + rnd.z * 20.) * 0.7, cos(t * 1.3 + rnd.y * 25.) * (0.6 + rnd.x * 1.4));
        vec4 mv = modelViewMatrix * vec4(p, 1.); gl_PointSize = 13. * px * (12. / max(1., -mv.z)); gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `varying vec4 vR;
      void main(){ vec2 q = gl_PointCoord * 2. - 1.; float d = length(q * vec2(1., 1.5)); if (d > 1.) discard;
        vec3 c = mod(floor((q.x + 1.) * 2.5), 2.) < 1. ? vec3(1., .8, .1) : vec3(.08, .06, .02);
        if (q.y < -.35 && abs(q.x) < .6) c = vec3(.85, .92, 1.); // Flügel
        gl_FragColor = vec4(c, 1.);
        #include <colorspace_fragment>
      }`,
  });
  const p = new THREE.Points(g, m); p.frustumCulled = false;
  return p;
}

// ---------------------------------------------------------------- Geometrien der Tiere & Dinge
function crabGeo() {
  const L = [];
  L.push(place(solidColor(new THREE.SphereGeometry(0.42, 8, 5), '#d6402a'), 0, 0.28, 0, 0, 0, 0, 1, 0.55, 0.8));
  for (const s of [-1, 1]) {
    L.push(place(solidColor(new THREE.SphereGeometry(0.16, 6, 4), '#e85a3a'), s * 0.5, 0.32, 0.32, 0, 0, 0, 1.3, 0.8, 1));
    L.push(place(solidColor(new THREE.SphereGeometry(0.07, 5, 4), '#111'), s * 0.14, 0.52, 0.28));
    for (let i = 0; i < 3; i++) L.push(place(solidColor(new THREE.CylinderGeometry(0.03, 0.03, 0.42, 4), '#b8321f'), s * 0.42, 0.14, -0.2 + i * 0.16, 0, 0, s * 1.1));
  }
  return merge(L);
}
function frogGeo() {
  const L = [];
  L.push(place(solidColor(new THREE.SphereGeometry(0.34, 8, 6), '#4fae3a'), 0, 0.26, 0, 0, 0, 0, 1, 0.7, 1.15));
  for (const s of [-1, 1]) {
    L.push(place(solidColor(new THREE.SphereGeometry(0.11, 6, 5), '#e8f5c0'), s * 0.15, 0.48, 0.2));
    L.push(place(solidColor(new THREE.SphereGeometry(0.055, 5, 4), '#111'), s * 0.16, 0.5, 0.29));
    L.push(place(solidColor(new THREE.SphereGeometry(0.13, 6, 4), '#3d8f2c'), s * 0.3, 0.12, -0.2, 0, 0, 0, 1.4, 0.6, 1.6));
  }
  return merge(L);
}
function boarGeo() {
  const L = [];
  L.push(place(solidColor(new THREE.BoxGeometry(1.0, 0.85, 1.7), '#5a3b26'), 0, 0.95, 0));
  L.push(place(solidColor(new THREE.BoxGeometry(0.4, 0.3, 1.2), '#2e1d12'), 0, 1.45, -0.1)); // Borsten
  L.push(place(solidColor(new THREE.BoxGeometry(0.72, 0.66, 0.7), '#4a3020'), 0, 0.9, 1.1));
  L.push(place(solidColor(new THREE.BoxGeometry(0.42, 0.34, 0.3), '#c48a72'), 0, 0.78, 1.5));
  for (const s of [-1, 1]) {
    L.push(place(solidColor(new THREE.ConeGeometry(0.06, 0.32, 4), '#f4ecd8'), s * 0.22, 0.75, 1.55, -1.2));
    L.push(place(solidColor(new THREE.ConeGeometry(0.13, 0.3, 4), '#3a2418'), s * 0.26, 1.32, 0.95));
  }
  return merge(L);
}
function legGeo() { return place(solidColor(new THREE.BoxGeometry(0.2, 0.6, 0.2), '#3a2418'), 0, -0.3, 0); }
function mushroomGeo(cap) {
  const L = [];
  L.push(place(solidColor(new THREE.CylinderGeometry(0.16, 0.22, 0.8, 7), '#f1ead8'), 0, 0.4, 0));
  L.push(place(solidColor(new THREE.SphereGeometry(0.62, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), cap), 0, 0.72, 0, 0, 0, 0, 1, 0.7, 1));
  for (let i = 0; i < 5; i++) { const a = i * 1.3; L.push(place(solidColor(new THREE.SphereGeometry(0.08, 5, 4), '#ffffff'), Math.cos(a) * 0.38, 1.0, Math.sin(a) * 0.38)); }
  return merge(L);
}
function crystalGeo(r) {
  const L = [];
  for (let i = 0; i < 4; i++) {
    const h = r.range(1.6, 3.2), a = r() * 6.28, tilt = i ? r.range(0.25, 0.6) : 0;
    L.push(place(solidColor(new THREE.OctahedronGeometry(1, 0), mixHex('#b78cff', '#7ff0ff', r())), Math.cos(a) * 0.35 * (i ? 1 : 0), h * 0.45, Math.sin(a) * 0.35 * (i ? 1 : 0), Math.sin(a) * tilt, 0, Math.cos(a) * tilt, 0.38, h, 0.38));
  }
  return merge(L);
}
function chestnutGeo() {
  const g = new THREE.IcosahedronGeometry(0.32, 1);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { const v = new THREE.Vector3().fromBufferAttribute(p, i); const s = 1 + (i % 3 === 0 ? 0.55 : 0); v.multiplyScalar(s); p.setXYZ(i, v.x, v.y, v.z); }
  g.computeVertexNormals();
  return solidColor(g, '#6f8f2a');
}

// ---------------------------------------------------------------- Die Ereignisse
// Jedes liefert: group, update(e, k, dt, ctx), und optional speedMul, drift, slip, hit, collide, floor, pose, shake, env, sound.
const BUILD = {
  quake(c) {
    const g = new THREE.Group();
    // Risse: R = wann das Stück aufreißt (0…1), G = Kern (tief) / Rand (aufgeworfen)
    const S = 1024, cv = canvas(S), ctx = cv.getContext('2d');
    ctx.lineCap = ctx.lineJoin = 'round';
    const r = c.r, segs = [];
    const crack = (x, y, a, w, n, p0, p1) => {
      const pts = [[x, y]];
      for (let j = 0; j < n; j++) { a += r.range(-0.55, 0.55); x += Math.cos(a) * r.range(18, 34); y += Math.sin(a) * r.range(18, 34); pts.push([x, y]); }
      for (const [pass, wMul, gch] of [[0, 2, 110], [1, 1, 255]]) {
        for (let j = 1; j < pts.length; j++) {
          const p = p0 + (p1 - p0) * (j / pts.length);
          ctx.strokeStyle = `rgb(${Math.round(p * 255)},${gch},0)`;
          ctx.lineWidth = Math.max(1.2, w * 0.75 * (1 - j / pts.length * 0.75)) * wMul;
          ctx.beginPath(); ctx.moveTo(...pts[j - 1]); ctx.lineTo(...pts[j]); ctx.stroke();
          if (pass && j % 3 === 0) segs.push({ p, x: (pts[j][0] / S * 2 - 1) * R8, z: (pts[j][1] / S * 2 - 1) * R8 });
        }
      }
      return pts;
    };
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * 6.28 + r.range(-0.3, 0.3);
      const pts = crack(512 + Math.cos(a) * 80, 512 + Math.sin(a) * 80, a, r.range(9, 14), r.int(12, 17), r.range(0, 0.15), r.range(0.55, 0.85));
      const k = r.int(3, pts.length - 3); // Seitenast
      crack(pts[k][0], pts[k][1], a + (r() < 0.5 ? 1 : -1) * r.range(0.6, 1.1), r.range(5, 8), r.int(5, 9), 0.35, 0.95);
    }
    const tex = texFrom(cv, 1, false);
    const ground = col(c.b.ground.base);
    const mat = decalMat(`
      vec4 tx = texture2D(map, vU);
      float show = step(tx.r, uGrow) * tx.a;
      float core = smoothstep(.6, .95, tx.g);
      float j = vn(vW.xz * 6.) * .3 + vn(vW.xz * 21.) * .15;
      vec3 lip = mix(uGround, vec3(.5, .42, .32), .12) * (1.15 + j);
      vec3 deep = mix(vec3(.02, .015, .01), vec3(.12, .06, .03), j) * (1. + .6 * uPulse);
      col = vec4(mix(lip, deep, core), show * op * (.55 + core * .45));`, { map: { value: tex }, uGrow: { value: 0 }, uGround: { value: ground }, uPulse: { value: 0 } }, { decl: 'uniform sampler2D map; uniform float uGrow, uPulse; uniform vec3 uGround;' });
    const plane = new THREE.Mesh(new THREE.CircleGeometry(R8, 8, Math.PI / 8), mat);
    plane.rotation.x = -Math.PI / 2; plane.position.y = 0.045; plane.renderOrder = 2;
    const dustCol = mixHex(c.b.ground.base, '#cdb89c', 0.65);
    const puffs = puffPool(c.hi ? 22 : 14, puffTex(c.seed % 97), dustCol, { life: 1.6, grow: 3.4, rise: 1.6, opacity: 0.8 });
    const dust = flyers(c.hi ? 200 : 110, dustCol, { R: A, H: 3, size: 14, wob: 1.2 });
    g.add(plane, puffs.group, dust);
    let amp = 0, grow = 0;
    return {
      group: g,
      update(e, k, dt) {
        amp = k * (0.55 + 0.45 * Math.abs(Math.sin(e * 2.3) * Math.sin(e * 0.9 + 1)));
        const ng = Math.min(1, e / 3.5);
        for (const s of segs) if (s.p > grow && s.p <= ng) puffs.spawn(s.x, 0.4, s.z, 1.2); // Staub, wo es gerade aufreißt
        if (Math.random() < dt * 3 * amp && segs.length) { const s = segs[Math.floor(Math.random() * segs.length)]; if (s.p < ng) puffs.spawn(s.x, 0.3, s.z, 0.8); }
        grow = ng;
        mat.uniforms.uGrow.value = grow; mat.uniforms.uPulse.value = amp; mat.uniforms.op.value = k;
        puffs.update(dt);
        dust.material.uniforms.op.value = 0.45 * k;
        dust.material.uniforms.off.value.y += dt * 0.6;
      },
      speedMul: () => 0.5,
      shake: () => amp * (c.host ? 0.9 : 0.3),
      sound: 'rumble',
    };
  },

  storm(c) {
    const g = new THREE.Group();
    const r = c.r, a0 = r() * 6.28;
    const id = c.b.id;
    const [pc, shape, sz] = id === 'frost' ? ['#ffffff', 0, 5] : id === 'wueste' ? ['#e0b878', 0, 4] : id === 'glut' ? ['#ff8a3a', 0, 4] : id === 'kristall' ? ['#c8b8ff', 0, 4] : id === 'kueste' ? ['#e8fbff', 0, 4] : [c.b.leaf ? c.b.leaf[1] : '#9bd04a', 1, 10];
    const bits = flyers(c.hi ? 420 : 220, pc, { R: 30, H: 12, size: sz, shape, wob: 0.8, additive: id === 'glut' });
    const gusts = flyers(c.hi ? 120 : 70, '#ffffff', { R: 30, H: 10, size: 46, shape: 3, wob: 0.2 });
    // Wolkenfetzen, die tief über den Raum jagen
    const scud = [];
    const scMat = new THREE.SpriteMaterial({ map: puffTex(7), color: '#9aa3ab', transparent: true, opacity: 0, depthWrite: false, fog: false });
    for (let i = 0; i < 9; i++) { const s = new THREE.Sprite(scMat); const sc = r.range(18, 30); s.scale.set(sc, sc * 0.5, 1); g.add(s); scud.push({ s, x: r.range(-60, 60), z: r.range(-60, 60), y: r.range(16, 24) }); }
    g.add(bits, gusts);
    const dir = new THREE.Vector2(1, 0);
    let gust = 0;
    return {
      group: g,
      update(e, k, dt) {
        const a = a0 + Math.sin(e * 0.25) * 0.5;
        dir.set(Math.cos(a), Math.sin(a));
        gust = k * (0.65 + 0.35 * Math.sin(e * 1.4) * Math.sin(e * 0.53 + 2));
        U.uGust.value = gust; U.uWindDir.value.copy(dir);
        bits.material.uniforms.off.value.x += dir.x * 16 * gust * dt; bits.material.uniforms.off.value.z += dir.y * 16 * gust * dt;
        gusts.material.uniforms.off.value.x += dir.x * 30 * gust * dt; gusts.material.uniforms.off.value.z += dir.y * 30 * gust * dt;
        bits.material.uniforms.op.value = 0.95 * k; gusts.material.uniforms.op.value = 0.28 * gust;
        scMat.opacity = 0.55 * k;
        for (const s of scud) { s.x += dir.x * 14 * dt; s.z += dir.y * 14 * dt; if (Math.hypot(s.x, s.z) > 70) { s.x = -s.x * 0.95; s.z = -s.z * 0.95; } s.s.position.set(s.x, s.y, s.z); }
      },
      drift: (x, z, out) => out.set(dir.x * 2.6 * gust, dir.y * 2.6 * gust),
      env: { fog: '#8a96a0', fogMix: 0.35, far: 0.75, light: 0.75 },
      sound: 'wind',
      dispose() { U.uGust.value = 0; },
    };
  },

  fog(c) {
    const g = new THREE.Group();
    // Nebelbänke: echte Wolkenstruktur (Rauschen), drehen sich langsam und ziehen durch den Raum
    const mats = [0, 1, 2].map((i) => new THREE.SpriteMaterial({ map: puffTex(c.seed % 50 + i * 17), color: '#e6ecef', transparent: true, opacity: 0, depthWrite: false, fog: false }));
    const banks = [];
    for (let i = 0; i < (c.hi ? 26 : 16); i++) {
      const s = new THREE.Sprite(mats[i % 3]);
      const p = spot(c.r, 0, A + 4);
      const sc = c.r.range(9, 17);
      s.scale.set(sc, sc * 0.5, 1);
      s.position.set(p.x, c.r.range(0.6, 3.4), p.z);
      banks.push({ s, x: p.x, z: p.z, v: c.r.range(0.3, 0.9), ph: c.r() * 6 });
      g.add(s);
    }
    const wisps = flyers(c.hi ? 160 : 90, '#ffffff', { R: A, H: 2.5, size: 60, wob: 1.5 });
    g.add(wisps);
    return {
      group: g,
      update(e, k, dt, ctx) {
        mats.forEach((m, i) => { m.opacity = 0.42 * k * ctx.veil; m.rotation += dt * (i - 1) * 0.04; });
        wisps.material.uniforms.op.value = 0.12 * k * ctx.veil; wisps.material.uniforms.off.value.x += dt * 0.6;
        for (const b of banks) { b.s.position.x = ((b.x + e * b.v + A + 6) % (2 * A + 12)) - A - 6; b.s.position.z = b.z + Math.sin(e * 0.3 + b.ph) * 2; }
      },
      // Kamera hängt ~16 m hinter der Figur: die eigene Figur bleibt klar, ab ~15 m dahinter verschwindet alles
      env: { fog: '#dfe6ea', fogMix: 0.75, nearAbs: c.host ? 38 : 13, farAbs: c.host ? 90 : 34, light: 0.9 },
    };
  },

  night(c) {
    const g = new THREE.Group();
    const r = c.r;
    // dunkler Himmel vor Sonne und Bergen (Gelände bleibt davor)
    const dome = new THREE.Mesh(new THREE.SphereGeometry(110, 24, 12), new THREE.MeshBasicMaterial({ color: '#070a18', side: THREE.BackSide, transparent: true, opacity: 0, depthWrite: false, fog: false }));
    dome.renderOrder = -8;
    const rain = flyers(c.hi ? 700 : 360, '#a9bfff', { R: 26, H: 22, size: 26, shape: 2, wob: 0 });
    // Laternen: Leuchten an allen Figuren, echtes Licht nur an der eigenen
    const halo = new THREE.SpriteMaterial({ map: softTex('rgba(255,230,170,1)', 'rgba(255,190,90,.35)'), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0 });
    const pool = [];
    for (let i = 0; i < 32; i++) { const s = new THREE.Sprite(halo); s.scale.setScalar(c.host ? 5 : 3.2); s.visible = false; pool.push(s); g.add(s); }
    const lamp = new THREE.PointLight('#ffd08a', 0, 16, 1.4);
    g.add(lamp);
    // Blitze
    const strikes = [];
    let t = 1.2;
    while (t < 22) { strikes.push({ t, x: 0, z: 0, ...(() => { const a = r() * 6.28, d = r.range(30, 55); return { x: Math.cos(a) * d, z: Math.sin(a) * d }; })() }); t += r.range(2.2, 4.6); }
    const boltMat = new THREE.MeshBasicMaterial({ color: '#e8f0ff', transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
    const bolt = new THREE.Group();
    function makeBolt(rr) {
      for (const ch of [...bolt.children]) { bolt.remove(ch); ch.geometry.dispose(); }
      let x = 0, y = 70, z = 0;
      const parts = [];
      while (y > 0) {
        const nx = x + rr.range(-5, 5), ny = Math.max(0, y - rr.range(6, 11)), nz = z + rr.range(-3, 3);
        const len = Math.hypot(nx - x, ny - y, nz - z);
        const seg = new THREE.Mesh(new THREE.BoxGeometry(0.55, len, 0.55), boltMat);
        seg.position.set((x + nx) / 2, (y + ny) / 2, (z + nz) / 2);
        seg.quaternion.setFromUnitVectors(UP, new THREE.Vector3(nx - x, ny - y, nz - z).normalize());
        parts.push(seg);
        x = nx; y = ny; z = nz;
      }
      bolt.add(...parts);
    }
    const splash = ripples(c.hi ? 160 : 90, '#cfe0ff', IN, 1.6, 30);
    splash.position.y = 0.06;
    g.add(dome, rain, bolt, splash);
    let flash = 0, last = -1;
    return {
      group: g,
      update(e, k, dt, ctx) {
        dome.material.opacity = 0.93 * k * (1 - flash * 0.6) * ctx.veil;
        rain.material.uniforms.op.value = 0.55 * k;
        splash.material.uniforms.op.value = (0.45 + flash * 0.4) * k;
        rain.material.uniforms.off.value.y -= dt * 24; rain.material.uniforms.off.value.x += dt * 2.5;
        // Blitz?
        const i = strikes.findIndex((s) => e >= s.t && e < s.t + 0.5);
        if (i >= 0 && i !== last && k > 0.3) {
          last = i;
          makeBolt(rng(c.seed + i * 131));
          bolt.position.set(strikes[i].x, 0, strikes[i].z);
          if (ctx.sound) ctx.sound('thunder');
        }
        flash = i >= 0 ? Math.max(0, 1 - (e - strikes[i].t) / 0.45) * (0.7 + 0.3 * Math.sin((e - strikes[i].t) * 60)) : 0;
        boltMat.opacity = flash * k;
        // Laternen
        halo.opacity = 0.9 * k;
        let n = 0;
        for (const h of ctx.heroes) {
          if (n >= pool.length) break;
          const s = pool[n++];
          s.visible = true;
          s.position.set(h.x + Math.cos(h.r) * 0.55, h.y + h.height * 0.62, h.z - Math.sin(h.r) * 0.55);
          if (h.mine) { lamp.position.copy(s.position); lamp.position.y += 0.6; }
        }
        for (; n < pool.length; n++) pool[n].visible = false;
        lamp.intensity = c.host ? 0 : 26 * k;
      },
      // Beamer: von weit oben – heller und ohne dichten Nebel, damit die Klasse den Raum noch sieht
      env: () => (c.host ? { fog: '#141a30', fogMix: 0.6, far: 1.1, light: 0.5 + flash * 1.5 } : { fog: '#0b1022', fogMix: 0.92, far: 0.7, light: 0.14 + flash * 1.8 }),
    };
  },

  ice(c) {
    const g = new THREE.Group();
    // Eisplatte: bläuliche Schlieren (Rauschen), weiße Bruchlinien und Eisblumen; im Shader: wächst von der Mitte aus, Glanz wandert darüber
    const cv = noiseCanvas(1024, (x, y, n) => { const t = Math.min(1, Math.max(0, n * 1.6 - 0.3)); return [Math.round(110 + 110 * t), Math.round(185 + 55 * t), Math.round(232 + 20 * t), 255]; }, c.seed % 91);
    const ctx = cv.getContext('2d');
    const r = c.r;
    ctx.lineCap = 'round';
    for (let i = 0; i < 46; i++) { // Bruchlinien
      let x = r() * 1024, y = r() * 1024, a = r() * 6.28;
      ctx.strokeStyle = `rgba(255,255,255,${r.range(0.35, 0.8).toFixed(2)})`; ctx.lineWidth = r.range(1, 3);
      ctx.beginPath(); ctx.moveTo(x, y);
      for (let j = 0, n = r.int(3, 8); j < n; j++) { a += r.range(-0.7, 0.7); x += Math.cos(a) * r.range(20, 60); y += Math.sin(a) * r.range(20, 60); ctx.lineTo(x, y); }
      ctx.stroke();
    }
    for (let i = 0; i < 60; i++) { // Eisblumen
      const x = r() * 1024, y = r() * 1024, s = r.range(6, 18);
      ctx.strokeStyle = 'rgba(255,255,255,.7)'; ctx.lineWidth = 1.5;
      for (let k = 0; k < 6; k++) { const a = k * Math.PI / 3; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + Math.cos(a) * s, y + Math.sin(a) * s); ctx.stroke();
        for (const b of [0.5, 0.75]) { const bx = x + Math.cos(a) * s * b, by = y + Math.sin(a) * s * b; for (const sgn of [-1, 1]) { ctx.beginPath(); ctx.moveTo(bx, by); ctx.lineTo(bx + Math.cos(a + sgn * 0.7) * s * 0.3, by + Math.sin(a + sgn * 0.7) * s * 0.3); ctx.stroke(); } } }
    }
    const mat = decalMat(`
      float d = length(q);
      float front = uGrow - d;
      if (front < 0.) discard;
      vec3 cc = texture2D(map, vU).rgb;
      float band = pow(max(0., sin((vW.x + vW.z) * .11 - uTime * 1.1)), 22.) * .6;
      float glint = pow(vn(vW.xz * 2.2 + vec2(uTime * .4, 0.)), 14.) * 2.5;
      cc += vec3(.85, .95, 1.) * (band + glint);
      float rim = 1. - smoothstep(0., .05, front);
      cc = mix(cc, vec3(1.), rim * .9);
      col = vec4(cc, op * (.8 + rim * .2));`, { map: { value: texFrom(cv, 1, true) }, uGrow: { value: 0 } }, { decl: 'uniform sampler2D map; uniform float uGrow;' });
    const sheet = new THREE.Mesh(new THREE.CircleGeometry(R8 + 0.4, 8, Math.PI / 8), mat);
    sheet.rotation.x = -Math.PI / 2; sheet.position.y = 0.035; sheet.renderOrder = 2;
    const glint = particles('sparkle', c.hi ? 140 : 70, '#ffffff', { r: IN, h: 0.6 });
    const breath = flyers(c.hi ? 120 : 70, '#eaf6ff', { R: A, H: 1.2, size: 40, wob: 0.8 }); // kalter Bodennebel
    g.add(sheet, glint, breath);
    return {
      group: g,
      update(e, k, dt) {
        mat.uniforms.uGrow.value = Math.min(1.12, e / 2.2) * (k < 1 && e > 3 ? k : 1);
        mat.uniforms.op.value = 0.85 * k;
        breath.material.uniforms.op.value = 0.16 * k; breath.material.uniforms.off.value.x += dt * 0.4;
        glint.visible = k > 0.2;
      },
      slip: 1.3,
      hit(x, z, sp, dt) { return sp > 2.5 && Math.random() < dt * 0.3 ? { mode: 10, stun: 2 } : null; },
      env: { light: 1.05 },
    };
  },

  avalanche(c) {
    const g = new THREE.Group();
    const snowTex = texFrom(noiseCanvas(256, (x, y, n) => { const v = Math.round(215 + 40 * n); return [v, Math.min(255, v + 12), 255, 255]; }, 5), 1, true);
    const geo = new THREE.IcosahedronGeometry(1, 2), mat = new THREE.MeshLambertMaterial({ map: snowTex, color: '#ffffff', emissive: '#8fb4d8', emissiveIntensity: 0.18 });
    { const p = geo.attributes.position; for (let i = 0; i < p.count; i++) { const v = new THREE.Vector3().fromBufferAttribute(p, i); v.multiplyScalar(1 + (fbm2(v.x * 2 + 3, v.y * 2 + v.z) - 0.5) * 0.25); p.setXYZ(i, v.x, v.y, v.z); } geo.computeVertexNormals(); }
    const balls = [];
    for (let i = 0; i < 26; i++) {
      const rr = rng(c.seed + i * 977), ch = chord(rr);
      balls.push({ t0: 0.8 + i * 0.8 + rr.range(0, 0.4), v: rr.range(8, 11), ...ch });
    }
    const pool = [];
    for (let i = 0; i < 8; i++) { const m = new THREE.Mesh(geo, mat); m.castShadow = c.hi; m.visible = false; pool.push(m); g.add(m); }
    const spray = puffPool(c.hi ? 40 : 24, puffTex(11), '#ffffff', { life: 0.9, grow: 2.2, rise: 0.8, opacity: 0.85 });
    const snow = particles('snow', c.hi ? 300 : 150, '#ffffff', { r: A, h: 14 });
    g.add(snow, spray.group);
    const live = [];
    let acc = 0;
    return {
      group: g,
      update(e, k, dt) {
        live.length = 0;
        let n = 0;
        acc += dt;
        const puff = acc > 0.08; if (puff) acc = 0;
        for (const b of balls) {
          const s = (e - b.t0) * b.v - b.L - 3;
          if (s < -b.L - 3 || s > b.L + 3 || n >= pool.length) continue;
          const m = pool[n++];
          const rad = 0.7 + clamp01((s + b.L) / (2 * b.L)) * 0.65;
          const over = Math.max(0, -(s + b.L - 1)); // kommt über die Mauer
          m.visible = true;
          m.scale.setScalar(rad);
          m.position.set(b.ox + b.dx * s, rad + over * 1.6, b.oz + b.dz * s);
          m.rotation.set(s / rad * b.dz, 0, -s / rad * b.dx);
          if (puff && !over) spray.spawn(m.position.x - b.dx * rad, 0.3, m.position.z - b.dz * rad, rad * 0.9); // Schneegischt
          live.push({ x: m.position.x, z: m.position.z, r: rad, dx: b.dx, dz: b.dz, y: m.position.y });
        }
        for (; n < pool.length; n++) pool[n].visible = false;
        spray.update(dt);
      },
      hit(x, z) {
        for (const b of live) if (b.y < b.r + 1 && Math.hypot(x - b.x, z - b.z) < b.r + 0.55) return { mode: 12, stun: 2, push: [b.dx * 4, b.dz * 4] };
        return null;
      },
    };
  },

  lava(c) {
    const g = new THREE.Group();
    // Lavalache: Krustenplatten (Voronoi) treiben langsam, dazwischen glühende Risse; die Mitte ist offen und
    // fließt, Blasen steigen auf und platzen; der Rand ist ausgekühlt und rau; darunter glüht der Boden
    const lavaBody = `
      float d = length(q);
      float dd = d + (fb(q * 3. + seed) - .5) * .24;
      if (dd > 1.) discard;
      float t = uTime;
      float a = t * .04 + seed; vec2 p = mat2(cos(a), -sin(a), sin(a), cos(a)) * q * 2.2 + seed;
      vec3 v = vor(p, t * .3);
      float flow = fb(p * 1.2 + vec2(t * .22, -t * .16));
      float molten = smoothstep(.8, .1, dd);
      float w = .06 + .2 * molten;
      float crack = 1. - smoothstep(w * .35, w, v.y);
      float grain = vn(p * 9.) * .55 + vn(p * 25.) * .3;
      vec3 crust = mix(vec3(.03, .014, .01), vec3(.13, .06, .035), grain) * (1. - .4 * smoothstep(.6, 1., dd));
      crust += vec3(1., .25, .03) * pow(1. - smoothstep(0., .3, v.y), 2.) * .6;
      vec3 hot = mix(vec3(.8, .1, .0), vec3(1., .5, .06), flow);
      hot = mix(hot, vec3(1., .93, .6), smoothstep(.62, .88, flow) * molten);
      float pulse = .82 + .18 * sin(t * 2.2 + v.z * 6.28);
      float m = max(crack, molten * smoothstep(.25, .55, flow + molten * .5));
      vec3 cc = mix(crust, hot * pulse * 1.6, m);
      vec2 bp = q * 3.2 + seed; vec2 bc = floor(bp); vec2 bf = fract(bp) - .5; float bh = hs(bc + 3.1);
      float ph = fract(t * (.3 + bh * .35) + bh);
      float ring = smoothstep(.06, 0., abs(length(bf) - ph * .34)) * step(.5, bh) * molten * (1. - ph);
      cc += vec3(1., .88, .5) * ring * 1.4;
      cc = mix(cc, vec3(.045, .02, .015), smoothstep(.84, .99, dd) * .9);
      col = vec4(cc, (1. - smoothstep(.96, 1., dd)) * op);`;
    const glowMat = decalMat(`float d = length(q); float f = pow(max(0., 1. - d), 2.2) * (.75 + .25 * sin(uTime * 2.6 + vW.x));
      col = vec4(vec3(1., .32, .05) * f * op, 1.);`, {}, { additive: true, toneMapped: false });
    const pools = [];
    for (let i = 0; i < 6; i++) {
      const r = rng(c.seed + i * 313);
      const p = new THREE.Group();
      const mat = decalMat(lavaBody, { seed: { value: r.range(0, 50) } }, { toneMapped: false, decl: 'uniform float seed;' });
      const lv = decal(mat, 1, 0.05, 48);
      const gl = decal(glowMat, 1.9, 0.03, 32); gl.renderOrder = 2;
      const emb = particles('embers', c.hi ? 28 : 16, '#ffb04a', { r: 0.9, h: 3.5 });
      p.add(gl, lv, emb);
      g.add(p);
      pools.push({ p, mat, R: r.range(2, 3.1), cx: r.range(-1, 1), cz: r.range(-1, 1), fx: r.range(0.08, 0.16), fz: r.range(0.07, 0.15), ph: r() * 6, rad: 0, x: 0, z: 0 });
    }
    const smoke = flyers(c.hi ? 90 : 50, '#3a2620', { R: A, H: 10, size: 50, wob: 1, y0: 1 });
    g.add(smoke);
    return {
      group: g,
      update(e, k, dt) {
        glowMat.uniforms.op.value = 0.55 * k;
        smoke.material.uniforms.op.value = 0.18 * k; smoke.material.uniforms.off.value.y += dt * 0.9;
        for (const q of pools) {
          let x = Math.sin(e * q.fx + q.ph) * 12 + q.cx * 3, z = Math.cos(e * q.fz + q.ph * 1.3) * 12 + q.cz * 3;
          const d = Math.hypot(x, z);
          if (d < PILLAR_R + 2.5) { x *= (PILLAR_R + 2.5) / (d || 1); z *= (PILLAR_R + 2.5) / (d || 1); }
          q.x = x; q.z = z;
          q.rad = q.R * k * (0.94 + 0.06 * Math.sin(e * 1.7 + q.ph)); // atmet leicht
          q.p.position.set(x, 0, z);
          q.p.scale.setScalar(Math.max(0.01, q.rad));
          q.mat.uniforms.op.value = 1;
        }
      },
      hit(x, z) {
        for (const q of pools) { const a = away(x, z, q.x, q.z); if (a.d < q.rad * 0.9) return { mode: 13, stun: 0.8, push: [a.x * 8, a.z * 8] }; }
        return null;
      },
      env: { fog: '#5a1a0a', fogMix: 0.2, light: 0.9 },
    };
  },

  ashfall(c) {
    const g = new THREE.Group();
    // Glutbrocken: dunkles Gestein mit glühenden Adern (Textur), Rauchfahne, Einschlag mit Staub, Glutkrater kühlt ab
    const rc = canvas(256); const rx = rc.getContext('2d');
    rx.fillStyle = '#1a0d08'; rx.fillRect(0, 0, 256, 256);
    rx.lineCap = 'round';
    for (let i = 0; i < 26; i++) { let x = Math.random() * 256, y = Math.random() * 256, a = Math.random() * 6.28; rx.strokeStyle = i % 3 ? '#ff6a1a' : '#ffd060'; rx.lineWidth = 1 + Math.random() * 3; rx.beginPath(); rx.moveTo(x, y); for (let j = 0; j < 5; j++) { a += Math.random() - 0.5; x += Math.cos(a) * 18; y += Math.sin(a) * 18; rx.lineTo(x, y); } rx.stroke(); }
    const rockTex = texFrom(rc, 1, true);
    const rockGeo = new THREE.DodecahedronGeometry(0.8, 1);
    { const p = rockGeo.attributes.position; for (let i = 0; i < p.count; i++) { const v = new THREE.Vector3().fromBufferAttribute(p, i); v.multiplyScalar(1 + (fbm2(v.x * 3, v.y * 3 + v.z) - 0.5) * 0.5); p.setXYZ(i, v.x, v.y, v.z); } rockGeo.computeVertexNormals(); }
    const rockMat = new THREE.MeshLambertMaterial({ map: rockTex, emissiveMap: rockTex, emissive: '#ffffff', emissiveIntensity: 1.2, flatShading: true });
    const fireMat = new THREE.SpriteMaterial({ map: softTex('rgba(255,220,120,1)', 'rgba(255,90,20,.45)'), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
    const craterBody = `float d = length(q); float n = fb(q * 4. + seed); float dd = d + (n - .5) * .3;
      if (dd > 1.) discard;
      vec3 v = vor(q * 3. + seed, 0.);
      float embers = (1. - smoothstep(0., .12, v.y)) * smoothstep(.9, .2, dd) * uHeat;
      vec3 cc = mix(vec3(.05, .03, .02), vec3(.18, .1, .07), n) + vec3(1., .4, .08) * embers * 1.6 + vec3(1., .6, .2) * pow(max(0., 1. - dd * 1.6), 2.) * uHeat * 1.2;
      col = vec4(cc, op * (1. - smoothstep(.75, 1., dd)));`;
    const items = [];
    for (let i = 0; i < 40; i++) { const r = rng(c.seed + i * 211); items.push({ t0: 0.6 + i * 0.5 + r.range(0, 0.3), ...spot(r) }); }
    const warnMat = decalMat(`float d = length(q); float ring = smoothstep(.07, 0., abs(d - .86)) + smoothstep(.05, 0., abs(d - .55)) * .6;
      float inner = (1. - smoothstep(0., .85, d)) * .35; float a = atan(q.y, q.x); float dash = step(.0, sin(a * 10. + uTime * 4.));
      col = vec4(vec3(1., .22, .06), (ring * mix(.5, 1., dash) + inner) * op);`, {}, { toneMapped: false });
    const pool = [];
    for (let i = 0; i < 6; i++) {
      const warn = decal(warnMat, 1, 0.07), shadow = disc('#1a0a05', 0.45, 1);
      const rock = new THREE.Mesh(rockGeo, rockMat); rock.castShadow = c.hi;
      const tr = new THREE.Sprite(fireMat); tr.scale.set(1.8, 4.5, 1);
      const boom = new THREE.Sprite(fireMat);
      const cm = decalMat(craterBody, { seed: { value: i * 7.3 }, uHeat: { value: 1 } }, { toneMapped: false, decl: 'uniform float seed, uHeat;' });
      const scorch = decal(cm, 1.6, 0.045, 32);
      const grp = new THREE.Group(); grp.add(warn, shadow, rock, tr, boom, scorch); grp.visible = false;
      pool.push({ grp, warn, shadow, rock, tr, boom, scorch, cm }); g.add(grp);
    }
    const puffs = puffPool(c.hi ? 16 : 10, puffTex(23), '#5a4a44', { life: 1.8, grow: 4, rise: 2.5, opacity: 0.7 });
    const ash = particles('snow', c.hi ? 260 : 130, '#6a5a55', { r: A, h: 14 });
    g.add(ash, puffs.group);
    const WARN = 1.3, FALL = 0.45;
    let impacts = [];
    return {
      group: g,
      update(e, k, dt) {
        let n = 0; impacts = [];
        warnMat.uniforms.op.value = k;
        for (const it of items) {
          const a = e - it.t0;
          if (a < 0 || a > WARN + 3 || n >= pool.length) continue;
          const o = pool[n++]; o.grp.visible = true; o.grp.position.set(it.x, 0, it.z);
          const w = clamp01(a / WARN);
          o.warn.visible = o.shadow.visible = a < WARN;
          o.warn.scale.setScalar(2.3 - w * 0.9);
          o.shadow.scale.setScalar(0.4 + w * 1.1); o.shadow.position.y = 0.05;
          const f = (a - (WARN - FALL)) / FALL;
          o.rock.visible = o.tr.visible = f > 0 && f < 1;
          if (o.rock.visible) { o.rock.position.set(-6 * (1 - f), 30 * (1 - f) + 0.6, -3 * (1 - f)); o.rock.rotation.set(e * 5, e * 3, 0); o.tr.position.set(o.rock.position.x - 1.2, o.rock.position.y + 2.4, o.rock.position.z - 0.6); }
          const b = a - WARN;
          if (b > 0 && b < dt + 0.001) puffs.spawn(it.x, 0.6, it.z, 1.6);
          o.boom.visible = b > 0 && b < 0.6; if (o.boom.visible) { o.boom.scale.setScalar(1 + b * 9); o.boom.position.y = 0.8; }
          o.scorch.visible = b > 0;
          o.cm.uniforms.uHeat.value = clamp01(1 - b / 2.6); o.cm.uniforms.op.value = clamp01(1 - (b - 2) / 1);
          if (b > 0 && b < 0.15) impacts.push(it);
        }
        for (; n < pool.length; n++) pool[n].grp.visible = false;
        puffs.update(dt);
      },
      hit(x, z) {
        for (const it of impacts) { const a = away(x, z, it.x, it.z); if (a.d < 1.9) return { mode: 10, stun: 2, push: [a.x * 6, a.z * 6] }; }
        return null;
      },
      env: { fog: '#5a2a1a', fogMix: 0.3, far: 0.85, light: 0.85 },
      shake: () => (impacts.length ? (c.host ? 0.4 : 0.15) : 0),
    };
  },

  flood(c) {
    const g = new THREE.Group();
    // Meerwasser: Tiefe/Untiefe (Rauschen), Lichtnetz am Grund (Voronoi), Glitzern, Schaum an den Mauern
    const mat = decalMat(`
      float d = length(q); vec2 p = vW.xz * .18; float t = uTime;
      float n = fb(p * 1.5 + vec2(t * .08, t * .05));
      vec3 cc = mix(vec3(.03, .24, .42), vec3(.1, .55, .68), n);
      vec2 wp = p * 2.4 + vec2(fb(p * 2. + t * .15), fb(p * 2. - t * .12 + 4.)) * 1.1; // verzerrt → wellige Lichtadern
      float caust = pow(1. - smoothstep(0., .09, vor(wp, t * .7).y), 2.) * .55 + pow(1. - smoothstep(0., .07, vor(wp * 1.9 + 3., t * .9).y), 2.) * .3;
      cc += vec3(.6, .92, 1.) * caust * .3;
      cc += vec3(1.) * pow(vn(vW.xz * 4.5 + vec2(t * .9, -t * .6)) * vn(vW.xz * 3.1 - vec2(t * .5, 0.)), 6.) * 3.;
      float edge = smoothstep(.85, .95, d + (vn(vW.xz * .8 + t) - .5) * .05);
      cc = mix(cc, vec3(.92, .98, 1.), edge * (.6 + .4 * sin(t * 2. + vW.x)));
      col = vec4(cc, op * (.84 + caust * .1));`);
    const water = new THREE.Mesh(new THREE.CircleGeometry(R8 + 0.5, 8, Math.PI / 8), mat);
    water.rotation.x = -Math.PI / 2; water.renderOrder = 6;
    const fishGeo = merge([place(solidColor(new THREE.SphereGeometry(0.3, 7, 5), '#ff9a3a'), 0, 0, 0, 0, 0, 0, 0.55, 0.8, 1.4), place(solidColor(new THREE.ConeGeometry(0.25, 0.4, 4), '#ff7a1a'), 0, 0, -0.55, Math.PI / 2)]);
    const fish = [];
    for (let i = 0; i < 6; i++) { const m = new THREE.Mesh(fishGeo, lam('#ffffff', { vertexColors: true })); m.visible = false; g.add(m); fish.push(m); }
    const jumps = [];
    for (let i = 0; i < 40; i++) { const r = rng(c.seed + i * 71); jumps.push({ t0: 2 + i * 0.45 + r() * 0.3, ...spot(r, 4, IN - 1), a: r() * 6.28 }); }
    const spray = particles('dust', c.hi ? 80 : 40, '#e8fbff', { r: IN, h: 1.2 });
    const rip = ripples(c.hi ? 90 : 50, '#f2fdff', IN, 0.8, 70);
    g.add(water, spray, rip);
    let level = 0;
    return {
      group: g,
      update(e, k) {
        level = -0.25 + 1.0 * k * clamp01(e / 4) + Math.sin(e * 1.3) * 0.05 * k; // Dünung
        water.position.y = level; rip.position.y = level + 0.02; mat.uniforms.op.value = clamp01(k * 3);
        rip.material.uniforms.op.value = 0.55 * k;
        let n = 0;
        for (const j of jumps) {
          const a = e - j.t0;
          if (a < 0 || a > 0.9 || n >= fish.length) continue;
          const m = fish[n++]; m.visible = true;
          const f = a / 0.9;
          m.position.set(j.x + Math.cos(j.a) * (f - 0.5) * 2.4, level + Math.sin(f * Math.PI) * 1.6, j.z + Math.sin(j.a) * (f - 0.5) * 2.4);
          m.rotation.set(-(f - 0.5) * 2.2, -j.a + Math.PI / 2, 0, 'YXZ');
        }
        for (; n < fish.length; n++) fish[n].visible = false;
      },
      speedMul: () => (level > 0.3 ? 0.55 : 0.8),
    };
  },

  crabs(c) {
    const g = new THREE.Group();
    const geo = crabGeo(), mat = lam('#ffffff', { vertexColors: true });
    const crabs = [];
    for (let i = 0; i < 12; i++) {
      const r = rng(c.seed + i * 53), p = spot(r, PILLAR_R + 3, IN - 2);
      const m = new THREE.Mesh(geo, mat); m.castShadow = c.hi; g.add(m);
      crabs.push({ m, ...p, a: r() * 6.28, sp: r.range(0.35, 0.6), rr: r.range(2.5, 5), ph: r() * 6, x: 0, z: 0 });
    }
    return {
      group: g,
      update(e, k) {
        for (const q of crabs) {
          const t = e * q.sp + q.ph;
          let x = q.x0 ?? (q.x0 = q.x), z = q.z0 ?? (q.z0 = q.z);
          x += Math.cos(q.a) * Math.sin(t) * q.rr; z += Math.sin(q.a) * Math.sin(t) * q.rr; // seitwärts hin und her
          x += Math.sin(t * 0.37) * 2; z += Math.cos(t * 0.29) * 2;
          q.x = x; q.z = z;
          q.m.position.set(x, 0, z);
          q.m.rotation.y = -q.a + Math.sin(t * 6) * 0.15;
          const sk = Math.max(0.01, k) * 1.25;
          q.m.scale.set(sk * (1 + 0.07 * Math.max(0, Math.sin(t * 11))), sk * (1 + 0.05 * Math.sin(t * 22)), sk); // Scheren klappern
        }
      },
      hit(x, z) {
        for (const q of crabs) { const a = away(x, z, q.x, q.z); if (a.d < 1.0) return { mode: 13, stun: 0.7, push: [a.x * 6, a.z * 6] }; }
        return null;
      },
    };
  },

  sandstorm(c) {
    const g = new THREE.Group();
    const r = c.r, a0 = r() * 6.28;
    const sand = flyers(c.hi ? 700 : 360, '#d9a35a', { R: 26, H: 9, size: 7, wob: 0.6 });
    const streak = flyers(c.hi ? 160 : 90, '#f0cf8f', { R: 26, H: 7, size: 50, shape: 3 });
    const roll = flyers(c.hi ? 70 : 40, '#d9a35a', { R: 26, H: 3, size: 110, wob: 1.2 }); // Sandwalzen am Boden
    g.add(roll, sand, streak);
    const dir = new THREE.Vector2();
    return {
      group: g,
      update(e, k, dt, ctx) {
        const a = a0 + Math.sin(e * 0.2) * 0.4; dir.set(Math.cos(a), Math.sin(a));
        k *= ctx.veil; // nur die Sicht – Wirkung auf die Figur regelt world.js
        U.uGust.value = 0.7 * k; U.uWindDir.value.copy(dir);
        for (const [p, v] of [[sand, 18], [streak, 28], [roll, 9]]) { p.material.uniforms.off.value.x += dir.x * v * dt; p.material.uniforms.off.value.z += dir.y * v * dt; }
        sand.material.uniforms.op.value = 0.85 * k; streak.material.uniforms.op.value = 0.35 * k; roll.material.uniforms.op.value = 0.3 * k;
      },
      drift: (x, z, out) => out.set(dir.x * 1.4, dir.y * 1.4),
      speedMul: () => 0.75,
      pose: 16,
      env: { fog: '#d49a52', fogMix: 0.9, nearAbs: c.host ? 40 : 12, farAbs: c.host ? 95 : 36, light: 0.8 },
      dispose() { U.uGust.value = 0; },
    };
  },

  quicksand(c) {
    const g = new THREE.Group();
    // Strudel: Sandkörnung, Spiralarme, dunkler Schlund, aufgeworfener Rand, Luftblasen
    const mat = decalMat(`
      float d = length(q); float n = fb(q * 4. + 3.);
      float dd = d + (n - .5) * .12;
      if (dd > 1.) discard;
      float a = atan(q.y, q.x);
      float sw = a * 3. + log(d + .05) * 5. - uTime * 2.4 + n * 2.;
      float arms = .5 + .5 * sin(sw);
      float grain = vn(vW.xz * 18.) * .6 + vn(vW.xz * 47.) * .4;
      vec3 cc = mix(uA, uB, arms * .65 + grain * .35);
      cc *= mix(.35, 1.05, smoothstep(0., .75, d));
      cc += vec3(.16, .12, .06) * smoothstep(.72, .9, dd) * (1. - smoothstep(.9, 1., dd));
      vec2 bp = q * 3.; vec2 bf = fract(bp) - .5; float bh = hs(floor(bp) + 1.7); float ph = fract(uTime * .45 + bh);
      cc *= 1. - smoothstep(.04, 0., abs(length(bf) - ph * .25)) * step(.6, bh) * (1. - ph) * .45 * (1. - d);
      col = vec4(cc, op * (1. - smoothstep(.93, 1., dd)));`, { uA: { value: col('#9a6c34') }, uB: { value: col('#e6c27e') } }, { decl: 'uniform vec3 uA, uB;' });
    const pits = [];
    [1, 3, 5, 7].forEach((side, i) => {
      const r = rng(c.seed + i * 17);
      const a = side * Math.PI / 4 - Math.PI / 2 + r.range(-0.25, 0.25), d = r.range(9, 13.5);
      const m = new THREE.Mesh(new THREE.CircleGeometry(1, 40), mat);
      m.rotation.x = -Math.PI / 2; m.position.set(Math.cos(a) * d, 0.04, Math.sin(a) * d); m.renderOrder = 2;
      g.add(m);
      pits.push({ m, x: m.position.x, z: m.position.z, R: r.range(2.6, 3.3), rad: 0 });
    });
    const dust = particles('dust', c.hi ? 90 : 50, '#e2bd78', { r: IN, h: 1.5 });
    g.add(dust);
    const inside = (x, z) => { for (const p of pits) { const d = Math.hypot(x - p.x, z - p.z); if (d < p.rad) return { p, f: 1 - d / p.rad, d }; } return null; };
    return {
      group: g,
      update(e, k) { mat.uniforms.op.value = 0.95 * k; for (const p of pits) { p.rad = p.R * clamp01(e / 1.5) * (k < 1 && e > 3 ? k : 1); p.m.scale.setScalar(Math.max(0.01, p.rad)); } },
      speedMul: (x, z) => (inside(x, z) ? 0.3 : 1),
      drift(x, z, out) { const q = inside(x, z); if (!q) return out.set(0, 0); const a = away(q.p.x, q.p.z, x, z); return out.set(a.x * 2.2 * q.f, a.z * 2.2 * q.f); },
      floor(x, z) { const q = inside(x, z); return q ? -0.75 * Math.min(1, q.f * 1.6) : 0; },
    };
  },

  shrooms(c) {
    const g = new THREE.Group();
    const caps = ['#3ff0e0', '#ff4ad8', '#b6ff3a', '#ffb43a'];
    const shrooms = [];
    for (let i = 0; i < 16; i++) {
      const r = rng(c.seed + i * 29), p = spot(r, PILLAR_R + 2, IN - 2.5), cap = caps[i % caps.length];
      const m = new THREE.Mesh(mushroomGeo(cap), lam('#ffffff', { vertexColors: true, emissive: cap, emissiveIntensity: 0.5 }));
      const s = r.range(0.9, 1.5);
      m.position.set(p.x, 0, p.z); m.scale.setScalar(0.01);
      g.add(m);
      shrooms.push({ m, ...p, s, t0: 0.2 + i * 0.12, hit: -9 });
    }
    const spores = particles('spores', c.hi ? 140 : 70, '#c8ff9a', { r: IN, h: 5 });
    // leuchtender Hof unter jedem Pilz (pulsiert), Sporenwolke beim Berühren
    const glowMats = caps.map((cc) => new THREE.MeshBasicMaterial({ map: softTex(), color: cc, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0 }));
    shrooms.forEach((q, i) => { const gl = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), glowMats[i % caps.length]); gl.rotation.x = -Math.PI / 2; gl.position.set(q.x, 0.05, q.z); gl.renderOrder = 3; q.gl = gl; g.add(gl); });
    const puffs = puffPool(8, puffTex(31), '#d8ff9a', { life: 1.4, grow: 3, rise: 1.5, opacity: 0.8 });
    g.add(spores, puffs.group);
    let tNow = 0;
    return {
      group: g,
      update(e, k, dt) {
        tNow = e;
        for (const q of shrooms) {
          const a = clamp01((e - q.t0) / 0.6);
          const pop = a < 1 ? Math.sin(a * Math.PI * 0.5) * (1 + Math.sin(a * Math.PI) * 0.35) : 1;
          const sq = e - q.hit < 0.5 ? 1 - Math.sin((e - q.hit) / 0.5 * Math.PI) * 0.4 : 1;
          q.m.scale.set(q.s * pop * k, q.s * pop * k * sq, q.s * pop * k);
          q.m.material.emissiveIntensity = 0.45 + 0.35 * Math.sin(e * 3 + q.x);
          q.gl.scale.setScalar(Math.max(0.01, q.s * pop * k * (3.2 + 0.4 * Math.sin(e * 3 + q.x))));
        }
        glowMats.forEach((m, i) => { m.opacity = (0.55 + 0.25 * Math.sin(e * 2.2 + i)) * k; });
        puffs.update(dt);
      },
      hit(x, z) {
        for (const q of shrooms) if (Math.hypot(x - q.x, z - q.z) < 0.6 + q.s * 0.45 && tNow > q.t0 + 0.4) { q.hit = tNow; puffs.spawn(q.x, 1, q.z, 1.4); return { mode: 14, stun: 1.6 }; }
        return null;
      },
      env: { light: 0.8 },
    };
  },

  frogs(c) {
    const g = new THREE.Group();
    const geo = frogGeo(), mat = lam('#ffffff', { vertexColors: true });
    const frogs = [];
    for (let i = 0; i < 16; i++) {
      const r = rng(c.seed + i * 41);
      let p = spot(r);
      const land = 0.3 + i * 0.22;
      const hops = [{ t: land, x: p.x, z: p.z }];
      let t = land + r.range(0.6, 1.4);
      while (t < 22) {
        const a = r() * 6.28, d = r.range(1.5, 3);
        let x = p.x + Math.cos(a) * d, z = p.z + Math.sin(a) * d;
        const dd = Math.hypot(x, z);
        if (dd > IN - 1.5 || dd < PILLAR_R + 1) { x = p.x - Math.cos(a) * d; z = p.z - Math.sin(a) * d; }
        p = { x, z }; hops.push({ t, x, z, a });
        t += r.range(0.9, 1.6);
      }
      const m = new THREE.Mesh(geo, mat); m.castShadow = c.hi; m.scale.setScalar(1.3); g.add(m);
      frogs.push({ m, hops, land, x: 0, z: 0, y: 0 });
    }
    return {
      group: g,
      update(e, k) {
        for (const f of frogs) {
          if (e < f.land - 1) { f.m.visible = false; continue; }
          f.m.visible = k > 0.05;
          let i = 0; while (i + 1 < f.hops.length && f.hops[i + 1].t <= e) i++;
          const h = f.hops[i];
          if (e < f.land) { f.x = h.x; f.z = h.z; f.y = (f.land - e) * 25; }
          else {
            const nx = f.hops[i + 1], hopT = 0.45;
            if (nx && e > nx.t - hopT) { const a = (e - (nx.t - hopT)) / hopT; f.x = h.x + (nx.x - h.x) * a; f.z = h.z + (nx.z - h.z) * a; f.y = Math.sin(a * Math.PI) * 1.2; f.m.rotation.y = Math.atan2(nx.x - h.x, nx.z - h.z); }
            else { f.x = h.x; f.z = h.z; f.y = 0; }
          }
          f.m.position.set(f.x, f.y, f.z);
          f.m.scale.set(1.3, 1.3 * (f.y > 0.05 ? 1.15 : 1), 1.3);
        }
      },
      hit(x, z) {
        for (const f of frogs) if (f.m.visible && f.y < 0.6 && Math.hypot(x - f.x, z - f.z) < 0.8) return { mode: 8, stun: 0.7 };
        return null;
      },
      env: { fog: '#2a4a3a', fogMix: 0.25, light: 0.85 },
      sound: 'frogs',
    };
  },

  boars(c) {
    const g = new THREE.Group();
    const geo = boarGeo(), lg = legGeo(), mat = lam('#ffffff', { vertexColors: true });
    const waves = [];
    for (let i = 0; i < 7; i++) {
      const r = rng(c.seed + i * 401), ch = chord(r);
      const n = r.int(3, 4), herd = [];
      for (let j = 0; j < n; j++) herd.push({ lat: (j - (n - 1) / 2) * 1.9 + r.range(-0.3, 0.3), back: r.range(0, 2.5) });
      waves.push({ t0: 1.5 + i * 3.1, v: 12, ...ch, herd });
    }
    const pool = [];
    for (let i = 0; i < 4; i++) {
      const b = new THREE.Group(); b.add(new THREE.Mesh(geo, mat));
      const legs = [];
      for (const [x, z] of [[-0.32, 0.55], [0.32, 0.55], [-0.32, -0.55], [0.32, -0.55]]) { const l = new THREE.Mesh(lg, mat); l.position.set(x, 0.62, z); b.add(l); legs.push(l); }
      b.traverse((o) => { o.castShadow = c.hi; });
      b.visible = false; b.scale.setScalar(1.25); g.add(b); pool.push({ b, legs });
    }
    const warn = new THREE.Sprite(new THREE.SpriteMaterial({ map: (() => { const cv = canvas(128); const x = cv.getContext('2d'); x.font = '900 110px sans-serif'; x.textAlign = 'center'; x.fillStyle = '#ff3a1a'; x.strokeStyle = '#fff'; x.lineWidth = 8; x.strokeText('!', 64, 108); x.fillText('!', 64, 108); return texFrom(cv, 1, true); })(), transparent: true, depthTest: false, fog: false }));
    warn.scale.set(3, 3, 1); warn.renderOrder = 30; warn.visible = false;
    const dust = flyers(c.hi ? 120 : 60, '#b08852', { R: 3, H: 1.5, size: 30, wob: 0.6 });
    const kick = puffPool(c.hi ? 30 : 18, puffTex(41), mixHex(c.b.path ? c.b.path.base : '#b08852', '#d8c6a8', 0.4), { life: 1.1, grow: 2.6, rise: 0.9, opacity: 0.75 });
    g.add(warn, dust, kick.group);
    let kAcc = 0;
    const live = [];
    let near = 0;
    return {
      group: g,
      update(e, k, dt) {
        kick.update(dt); kAcc += dt; const doKick = kAcc > 0.12; if (doKick) kAcc = 0;
        live.length = 0; let n = 0; warn.visible = false; near = 0; dust.material.uniforms.op.value = 0;
        for (const w of waves) {
          const s0 = (e - w.t0) * w.v - w.L - 4;
          if (s0 > -w.L - 12 && s0 < -w.L - 3 && k > 0.3) { // Warnung am Rand
            warn.visible = true; warn.position.set(w.ox - w.dx * (w.L - 2.5), 3 + Math.abs(Math.sin(e * 8)) * 0.5, w.oz - w.dz * (w.L - 2.5));
          }
          for (const h of w.herd) {
            const s = s0 - h.back;
            if (s < -w.L - 4 || s > w.L + 4 || n >= pool.length) continue;
            const o = pool[n++]; o.b.visible = true;
            const x = w.ox + w.dx * s - w.dz * h.lat, z = w.oz + w.dz * s + w.dx * h.lat;
            o.b.position.set(x, Math.abs(Math.sin(e * 14 + h.lat)) * 0.15, z);
            o.b.rotation.y = Math.atan2(w.dx, w.dz);
            o.legs.forEach((l, i) => { l.rotation.x = Math.sin(e * 16 + i * Math.PI / 2 + h.lat) * 0.7; });
            live.push({ x, z, dx: w.dx, dz: w.dz });
            if (doKick && Math.abs(s) < w.L) kick.spawn(x - w.dx * 1.4, 0.3, z - w.dz * 1.4, 1); // Staub hinter den Hufen
            near = 1;
            if (n === 1) { dust.position.set(x, 0, z); dust.material.uniforms.op.value = 0.5 * k; }
          }
        }
        for (; n < pool.length; n++) pool[n].b.visible = false;
      },
      hit(x, z) {
        for (const b of live) { const a = away(x, z, b.x, b.z); if (a.d < 1.5) { const side = a.x * -b.dz + a.z * b.dx >= 0 ? 1 : -1; return { mode: 10, stun: 2, push: [b.dx * 7 - b.dz * side * 5, b.dz * 7 + b.dx * side * 5] }; } }
        return null;
      },
      shake: () => near * (c.host ? 0.2 : 0.07),
    };
  },

  bees(c) {
    const g = new THREE.Group();
    const cloudMat = new THREE.SpriteMaterial({ map: softTex('rgba(40,30,0,.5)', 'rgba(60,45,0,.18)'), transparent: true, depthWrite: false });
    const swarms = [];
    for (let i = 0; i < 2; i++) {
      const r = rng(c.seed + i * 97);
      const pts = swarm(c.hi ? 70 : 50);
      const cloud = new THREE.Sprite(cloudMat); cloud.scale.set(5, 3.6, 1);
      const grp = new THREE.Group(); grp.add(cloud, pts); g.add(grp);
      swarms.push({ grp, fx: r.range(0.17, 0.25), fz: r.range(0.13, 0.21), ph: r() * 6, R: r.range(9, 13), x: 0, z: 0 });
    }
    return {
      group: g,
      update(e, k) {
        for (const s of swarms) {
          s.x = Math.sin(e * s.fx + s.ph) * s.R; s.z = Math.sin(e * s.fz * 1.3 + s.ph * 2) * s.R;
          const d = Math.hypot(s.x, s.z); if (d < PILLAR_R + 2) { s.x *= (PILLAR_R + 2) / (d || 1); s.z *= (PILLAR_R + 2) / (d || 1); }
          s.grp.position.set(s.x, 1.2 + Math.sin(e * 3) * 0.3, s.z);
          s.grp.scale.setScalar(Math.max(0.01, k));
        }
      },
      hit(x, z) {
        for (const s of swarms) { const a = away(x, z, s.x, s.z); if (a.d < 2.4) return { mode: 15, stun: 0, dur: 2.6, push: [a.x * 5, a.z * 5] }; }
        return null;
      },
      sound: 'buzz',
    };
  },

  leafwhirl(c) {
    const g = new THREE.Group();
    const whirls = [];
    for (let i = 0; i < 3; i++) {
      const r = rng(c.seed + i * 59);
      const n = c.hi ? 160 : 90;
      const geo = new THREE.BufferGeometry();
      const pos = new Float32Array(n * 3), rnd = new Float32Array(n * 4);
      for (let j = 0; j < n; j++) for (let q = 0; q < 4; q++) rnd[j * 4 + q] = Math.random();
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('rnd', new THREE.BufferAttribute(rnd, 4));
      const mat = new THREE.ShaderMaterial({
        transparent: true, depthWrite: false,
        uniforms: { uTime: U.uTime, c: { value: col(c.b.leaf ? c.b.leaf[1] : '#f6ad3c') }, op: { value: 0 }, px: { value: Math.min(2, window.devicePixelRatio || 1) } },
        vertexShader: `attribute vec4 rnd; uniform float uTime, px; varying vec4 vR;
          void main(){ vR = rnd; float h = rnd.y * 6.; float rad = .4 + h * .35 + rnd.z * .4; float a = rnd.x * 6.28 + uTime * (5. - h * .4);
            vec3 p = vec3(cos(a) * rad, h + sin(uTime * 3. + rnd.w * 9.) * .2, sin(a) * rad);
            vec4 mv = modelViewMatrix * vec4(p, 1.); gl_PointSize = (9. + rnd.w * 6.) * px * (12. / max(1., -mv.z)); gl_Position = projectionMatrix * mv; }`,
        fragmentShader: `uniform vec3 c; uniform float op; varying vec4 vR;
          void main(){ vec2 q = gl_PointCoord * 2. - 1.; float ang = vR.x * 6.28 + vR.w * 3.; vec2 r = vec2(cos(ang)*q.x - sin(ang)*q.y, sin(ang)*q.x + cos(ang)*q.y);
            float a = 1. - smoothstep(.7, .85, length(r * vec2(1., 2.2))); vec3 cc = mix(c, c * vec3(1.2, .6, .35), vR.y);
            gl_FragColor = vec4(cc, a * op);
            #include <colorspace_fragment>
          }`,
      });
      const pts = new THREE.Points(geo, mat); pts.frustumCulled = false;
      g.add(pts);
      whirls.push({ pts, mat, fx: r.range(0.14, 0.22), fz: r.range(0.11, 0.19), ph: r() * 6, R: r.range(8, 13), x: 0, z: 0 });
    }
    const fall = particles('leaves', c.hi ? 200 : 100, c.b.leaf ? c.b.leaf[1] : '#e8742a', { r: A, h: 12 });
    g.add(fall);
    return {
      group: g,
      update(e, k) {
        for (const w of whirls) {
          w.x = Math.sin(e * w.fx + w.ph) * w.R; w.z = Math.cos(e * w.fz + w.ph * 1.7) * w.R;
          const d = Math.hypot(w.x, w.z); if (d < PILLAR_R + 2) { w.x *= (PILLAR_R + 2) / (d || 1); w.z *= (PILLAR_R + 2) / (d || 1); }
          w.pts.position.set(w.x, 0, w.z); w.mat.uniforms.op.value = k;
        }
      },
      hit(x, z) {
        for (const w of whirls) { const a = away(x, z, w.x, w.z); if (a.d < 1.7) return { mode: 17, stun: 1.4, push: [-a.z * 7 + a.x * 3, a.x * 7 + a.z * 3] }; }
        return null;
      },
    };
  },

  chestnuts(c) {
    const g = new THREE.Group();
    const geo = chestnutGeo(), mat = lam('#ffffff', { vertexColors: true });
    const items = [];
    for (let i = 0; i < 60; i++) { const r = rng(c.seed + i * 151); items.push({ t0: 0.5 + i * 0.32 + r.range(0, 0.2), ...spot(r) }); }
    const pool = [];
    for (let i = 0; i < 8; i++) { const sh = disc('#1a1208', 0.5, 0.7), nut = new THREE.Mesh(geo, mat); const grp = new THREE.Group(); grp.add(sh, nut); grp.visible = false; g.add(grp); pool.push({ grp, sh, nut }); }
    const WARN = 0.9;
    const puffs = puffPool(10, puffTex(53), mixHex(c.b.ground.base, '#e8d0a0', 0.5), { life: 0.8, grow: 1.6, rise: 0.5, opacity: 0.7 });
    g.add(puffs.group);
    let impacts = [];
    return {
      group: g,
      update(e, k, dt) {
        let n = 0; impacts = [];
        for (const it of items) {
          const a = e - it.t0;
          if (a < 0 || a > WARN + 1.4 || n >= pool.length) continue;
          const o = pool[n++]; o.grp.visible = true; o.grp.position.set(it.x, 0, it.z);
          o.sh.visible = a < WARN; o.sh.position.y = 0.05; o.sh.scale.setScalar(0.4 + clamp01(a / WARN) * 0.8);
          const f = a / WARN;
          const b = a - WARN;
          const y = f < 1 ? 18 * (1 - f * f) + 0.35 : 0.35 + Math.max(0, Math.sin(Math.min(1, b / 0.35) * Math.PI)) * 0.6;
          o.nut.position.set(0, y, 0); o.nut.rotation.set(e * 4, e * 3, 0);
          o.nut.scale.setScalar(b > 0.9 ? Math.max(0.01, 1 - (b - 0.9) / 0.5) : 1);
          if (b > 0 && b < 0.12) { if (!it.puffed) { it.puffed = true; puffs.spawn(it.x, 0.3, it.z, 0.8); } impacts.push(it); }
        }
        for (; n < pool.length; n++) pool[n].grp.visible = false;
        puffs.update(dt);
      },
      hit(x, z) {
        for (const it of impacts) if (Math.hypot(x - it.x, z - it.z) < 1.15) return { mode: 11, stun: 1.5 };
        return null;
      },
    };
  },

  crystals(c) {
    const g = new THREE.Group();
    const items = [];
    for (let i = 0; i < 24; i++) { const r = rng(c.seed + i * 271); items.push({ t0: 0.6 + i * 0.8, ...spot(r, PILLAR_R + 2.5, IN - 2.5), geo: crystalGeo(r) }); }
    const mat = new THREE.MeshLambertMaterial({ vertexColors: true, emissive: '#8a5aff', emissiveIntensity: 0.55, flatShading: true, transparent: true, opacity: 0.92 });
    // Warnung: leuchtender Kreis mit drehenden Strahlen und Rissen; danach glimmt der Boden am Kristall nach
    const glowBody = `float d = length(q); float a = atan(q.y, q.x);
      float ring = smoothstep(.06, 0., abs(d - .82)) + smoothstep(.04, 0., abs(d - .6)) * .6;
      float rays = pow(max(0., sin(a * 6. + uTime * 3.)), 18.) * smoothstep(.85, .2, d);
      vec3 v = vor(q * 3.5 + 9., 0.); float cr = (1. - smoothstep(0., .07, v.y)) * smoothstep(.95, .3, d);
      float core = pow(max(0., 1. - d), 2.);
      col = vec4(vec3(.78, .62, 1.) * (ring + rays + cr * .8 + core) * uI * op, 1.);`;
    const pool = [];
    for (let i = 0; i < 9; i++) {
      const m = new THREE.Mesh(items[0].geo, mat); m.castShadow = c.hi;
      const gm = decalMat(glowBody, { uI: { value: 0 } }, { additive: true, toneMapped: false, decl: 'uniform float uI;' });
      const w = decal(gm, 1.5, 0.06, 32);
      const grp = new THREE.Group(); grp.add(m, w); grp.visible = false; g.add(grp); pool.push({ grp, m, w, gm });
    }
    const sparks = particles('sparkle', c.hi ? 140 : 70, '#e8d8ff', { r: IN, h: 4 });
    const shards = puffPool(12, softTex('rgba(235,220,255,1)', 'rgba(170,130,255,.4)'), '#ffffff', { life: 0.7, grow: 3, rise: 1.2, opacity: 0.9 });
    g.add(sparks, shards.group);
    const WARN = 1.0, GROW = 0.25, STAY = 5;
    const live = []; let growNear = 0;
    return {
      group: g,
      update(e, k, dt) {
        live.length = 0; let n = 0; growNear = 0;
        mat.emissiveIntensity = 0.5 + 0.3 * Math.sin(e * 3.1); // Kristalle pulsieren
        shards.update(dt);
        for (const it of items) {
          const a = e - it.t0;
          if (a < 0 || a > WARN + GROW + STAY + 0.5 || n >= pool.length) continue;
          const o = pool[n++]; o.grp.visible = true; o.grp.position.set(it.x, 0, it.z);
          if (o.m.geometry !== it.geo) o.m.geometry = it.geo;
          const gr = clamp01((a - WARN) / GROW), end = clamp01((a - WARN - GROW - STAY) / 0.5);
          o.w.visible = end < 1;
          o.gm.uniforms.op.value = k; o.gm.uniforms.uI.value = a < WARN ? 0.5 + 0.5 * Math.abs(Math.sin(a * 9)) : 0.35 * (1 - end);
          if (end > 0 && !it.burst) { it.burst = true; shards.spawn(it.x, 1.5, it.z, 2); } // zerspringt
          o.m.visible = gr > 0 && end < 1;
          o.m.scale.set(1 - end * 0.6, Math.max(0.01, gr * (1 - end)), 1 - end * 0.6);
          o.m.rotation.y = it.t0;
          if (gr > 0 && end < 1) live.push({ x: it.x, z: it.z, growing: a < WARN + GROW + 0.1 });
          if (gr > 0 && gr < 1) growNear = 1;
        }
        for (; n < pool.length; n++) pool[n].grp.visible = false;
      },
      hit(x, z) {
        for (const q of live) if (q.growing) { const a = away(x, z, q.x, q.z); if (a.d < 1.5) return { mode: 10, stun: 1.2, push: [a.x * 7, a.z * 7] }; }
        return null;
      },
      collide(x, z) {
        for (const q of live) { const a = away(x, z, q.x, q.z); if (a.d < 1.25) { x = q.x + a.x * 1.25; z = q.z + a.z * 1.25; } }
        return [x, z];
      },
      shake: () => growNear * (c.host ? 0.25 : 0.08),
    };
  },

  float(c) {
    const g = new THREE.Group();
    const stones = [];
    const geo = new THREE.DodecahedronGeometry(0.5, 0), mat = lam('#8a82b0', { emissive: '#5a3aa8', emissiveIntensity: 0.3 });
    for (let i = 0; i < 16; i++) { const r = rng(c.seed + i * 19), p = spot(r, PILLAR_R + 1, IN); const m = new THREE.Mesh(geo, mat); m.scale.setScalar(r.range(0.5, 1.4)); g.add(m); stones.push({ m, ...p, h: r.range(1.5, 6), ph: r() * 6 }); }
    const sparks = particles('sparkle', c.hi ? 200 : 100, '#ffffff', { r: A, h: 10 });
    g.add(sparks);
    let kk = 0, ee = 0;
    return {
      group: g,
      update(e, k) {
        kk = k; ee = e;
        for (const s of stones) { s.m.position.set(s.x, s.h * k + Math.sin(e * 0.8 + s.ph) * 0.4, s.z); s.m.rotation.set(e * 0.3 + s.ph, e * 0.2, 0); }
      },
      slip: 1.1,
      speedMul: () => 0.85,
      floor: (x, z) => kk * (1.3 + Math.sin(ee * 1.1 + x * 0.25 + z * 0.2) * 0.45),
      pose: 18,
      env: { light: 0.9 },
    };
  },
};

// ---------------------------------------------------------------- Steuerung
/**
 * Ereignis-Motor für eine Welt. scene: THREE.Scene, host: Beamer, hi: hohe Qualität.
 * Ablauf: set(serverEvent) bei jedem Zustand, attach(room, biome) bei jedem Raumwechsel, update(dt) je Bild.
 */
export function createEvents({ scene, host = false, hi = false, onSound = null, onBanner = null }) {
  let ev = null, fx = null, room = null, biome = null, base = null, k = 0;
  const now = () => (typeof serverTime === 'function' ? serverTime() : Date.now()); // eslint-disable-line no-undef
  const tmp2 = new THREE.Vector2();
  function drop(env = true) {
    if (!fx) return;
    if (fx.group) { scene.remove(fx.group); disposeDeep(fx.group); }
    if (fx.dispose) fx.dispose();
    fx = null;
    if (env) restore(); else U.uGust.value = 0; // neuer Raum: Licht und Nebel hat der Raum schon neu gesetzt
    if (onBanner) onBanner(null);
  }
  function restore() {
    if (!base || !room) return;
    if (scene.fog) { scene.fog.color.copy(base.fog); scene.fog.near = base.near; scene.fog.far = base.far; }
    if (scene.background && scene.background.isColor) scene.background.copy(base.fog);
    if (room.lights) { room.lights.hemi.intensity = base.hemi; room.lights.sun.intensity = base.sun; if (room.lights.rim) room.lights.rim.intensity = base.rim; }
    U.uGust.value = 0;
  }
  function build() {
    drop();
    if (!ev || !room || !biome) return;
    const d = EVENT_BY_ID[ev.kind];
    if (!d || (d.biome && d.biome !== biome.id) || !BUILD[ev.kind]) return;
    base = { fog: scene.fog ? scene.fog.color.clone() : new THREE.Color('#888'), near: scene.fog ? scene.fog.near : 30, far: scene.fog ? scene.fog.far : 100, hemi: room.lights ? room.lights.hemi.intensity : 1, sun: room.lights ? room.lights.sun.intensity : 1, rim: room.lights && room.lights.rim ? room.lights.rim.intensity : 0 };
    fx = BUILD[ev.kind]({ b: biome, seed: ev.seed, r: rng(ev.seed), host, hi });
    fx.def = d;
    if (fx.group) scene.add(fx.group);
    if (onBanner) onBanner(d, ev);
    if (onSound) onSound(fx.sound || ev.kind);
  }
  const fogTmp = new THREE.Color(), fogTo = new THREE.Color();
  let wantClear = false, clr = 0, kEnv = 0;
  function applyEnv() {
    if (!fx || !fx.env || !base) return;
    const v = typeof fx.env === 'function' ? fx.env() : fx.env;
    const k = kEnv; // mit Schild: nur ein Hauch Tönung, klare Sicht
    if (scene.fog) {
      if (v.fog) { fogTmp.copy(base.fog).lerp(fogTo.set(v.fog), (v.fogMix ?? 0.5) * k); scene.fog.color.copy(fogTmp); if (scene.background && scene.background.isColor) scene.background.copy(fogTmp); }
      const nearT = v.nearAbs != null ? v.nearAbs : base.near * (v.near ?? 1), farT = v.farAbs != null ? v.farAbs : base.far * (v.far ?? 1);
      scene.fog.near = base.near + (nearT - base.near) * k;
      scene.fog.far = base.far + (farT - base.far) * k;
    }
    if (room.lights && v.light != null) { const m = 1 + (v.light - 1) * k; room.lights.hemi.intensity = base.hemi * m; room.lights.sun.intensity = base.sun * m; if (room.lights.rim) room.lights.rim.intensity = base.rim * m; }
  }
  return {
    /** Stand vom Server (null = keins) */
    set(e) {
      if (!e) { if (ev && ev.until > now() + 1200) ev = { ...ev, until: now() + 1200 }; return; } // sanft ausblenden
      if (ev && e.kind === ev.kind && e.at === ev.at) return;
      ev = { ...e };
      build();
    },
    /** neuer Raum: Szenerie neu aufbauen (passt das Ereignis zur Landschaft?) */
    attach(r, b) { drop(false); room = r; biome = b; base = null; if (ev && ev.until > now()) build(); },
    get active() { return !!fx && k > 0.02; },
    get kind() { return fx ? ev.kind : null; },
    /** Stärke 0…1 und Ablauf */
    update(dt, heroes) {
      if (!ev) return;
      const t = now();
      const e = (t - ev.at) / 1000;
      k = clamp01(e / 1.5) * clamp01((ev.until - t) / 1500);
      if (t > ev.until) { ev = null; drop(); k = 0; return; }
      if (!fx) return;
      clr += ((wantClear && !host ? 1 : 0) - clr) * Math.min(1, dt * 3); // Schild aufgenommen/verloren: sanft umblenden
      kEnv = k * (1 - 0.85 * clr);
      fx.update(e, k, dt, { heroes: heroes || [], sound: onSound, veil: 1 - 0.8 * clr });
      applyEnv();
    },
    /** Wirkung auf die eigene Figur */
    speedMul(x, z) { return fx && fx.speedMul ? 1 + (fx.speedMul(x, z) - 1) * k : 1; },
    get slip() { return fx && fx.slip && k > 0.3 ? fx.slip : 0; },
    drift(x, z) { if (!fx || !fx.drift) return tmp2.set(0, 0); fx.drift(x, z, tmp2); return tmp2.multiplyScalar(k); },
    hit(x, z, speed, dt) { return fx && fx.hit && k > 0.25 ? fx.hit(x, z, speed, dt) : null; },
    collide(x, z) { return fx && fx.collide ? fx.collide(x, z) : [x, z]; },
    floor(x, z) { return fx && fx.floor ? fx.floor(x, z) : 0; },
    get pose() { return fx && fx.pose && k > 0.3 ? fx.pose : 0; },
    get shake() { return fx && fx.shake ? fx.shake() * (1 - clr) : 0; },
    /** eigene Figur hat einen Schild: Hinweis ja, aber Nebel, Dunkelheit, Sand und Wackeln fast weg */
    set clear(v) { wantClear = !!v; },
    /** Rest in Sekunden (für die Anzeige) */
    get left() { return ev ? Math.max(0, (ev.until - now()) / 1000) : 0; },
    dispose() { ev = null; drop(); },
  };
}
