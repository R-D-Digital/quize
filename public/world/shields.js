/* QuizE 3D-Abenteuer – Schild-Powerups: schweben im Raum, wer drüberläuft, sammelt einen ein (höchstens einen).
   Kommt ein Ereignis, schützt der Schild vor allen Folgen – sichtbar als schimmernde Kuppel um die Figur. */
import { THREE, U, merge, solidColor, place } from './gfx.js';

// ---------------------------------------------------------------- Bauteile (einmal erzeugt, von allen geteilt)
let GEO = null, MAT = null, BUBBLE_GEO = null, BUBBLE_MAT = null, GLOW_TEX = null;
/** Wappenschild: blaue Fläche, goldener Rand, Stern in der Mitte (Höhe ~1, Mitte im Ursprung) */
export function shieldGeo() {
  if (GEO) return GEO;
  const outline = (s) => {
    const sh = new THREE.Shape();
    sh.moveTo(-0.5 * s, 0.5 * s);
    sh.lineTo(0.5 * s, 0.5 * s);
    sh.lineTo(0.5 * s, 0.05 * s);
    sh.quadraticCurveTo(0.48 * s, -0.32 * s, 0, -0.56 * s);
    sh.quadraticCurveTo(-0.48 * s, -0.32 * s, -0.5 * s, 0.05 * s);
    sh.closePath();
    return sh;
  };
  const rim = new THREE.ExtrudeGeometry(outline(1), { depth: 0.1, bevelEnabled: true, bevelSize: 0.03, bevelThickness: 0.03, bevelSegments: 1, curveSegments: 8 });
  rim.translate(0, 0, -0.08);
  const face = new THREE.ExtrudeGeometry(outline(0.82), { depth: 0.06, bevelEnabled: false, curveSegments: 8 });
  face.translate(0, 0.01, 0.02);
  const star = new THREE.Shape();
  for (let i = 0; i < 10; i++) { const a = Math.PI / 2 + (i * Math.PI) / 5, r = i % 2 ? 0.08 : 0.2; i ? star.lineTo(Math.cos(a) * r, Math.sin(a) * r) : star.moveTo(Math.cos(a) * r, Math.sin(a) * r); }
  const emb = new THREE.ExtrudeGeometry(star, { depth: 0.05, bevelEnabled: false });
  emb.translate(0, 0.04, 0.08);
  const L = [solidColor(rim.toNonIndexed(), '#e8b54a'), solidColor(face.toNonIndexed(), '#2f6fe0'), solidColor(emb.toNonIndexed(), '#ffe07a')];
  const band = place(solidColor(new THREE.BoxGeometry(0.66, 0.08, 0.02), '#f4d27a'), 0, 0.28, 0.085);
  L.push(band);
  GEO = merge(L);
  return GEO;
}
export function shieldMat() {
  return MAT || (MAT = new THREE.MeshLambertMaterial({ vertexColors: true, emissive: '#1a3a90', emissiveIntensity: 0.35 }));
}
function glowTex() {
  if (GLOW_TEX) return GLOW_TEX;
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.35, 'rgba(255,255,255,.35)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, 64, 64);
  GLOW_TEX = new THREE.CanvasTexture(c);
  return GLOW_TEX;
}
let RING_TEX = null;
/** Lichtkreis am Boden: weicher Schein, zwei Ringe und Strahlen */
function ringTex() {
  if (RING_TEX) return RING_TEX;
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const x = c.getContext('2d'); x.translate(128, 128);
  const g = x.createRadialGradient(0, 0, 10, 0, 0, 126); g.addColorStop(0, 'rgba(255,255,255,.75)'); g.addColorStop(0.5, 'rgba(255,255,255,.22)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g; x.fillRect(-128, -128, 256, 256);
  x.strokeStyle = '#fff'; x.lineWidth = 6; x.beginPath(); x.arc(0, 0, 92, 0, 7); x.stroke(); x.lineWidth = 2.5; x.beginPath(); x.arc(0, 0, 70, 0, 7); x.stroke();
  x.fillStyle = '#fff'; for (let i = 0; i < 12; i++) { x.rotate(Math.PI / 6); const l = i % 3 ? 84 : 116; x.beginPath(); x.moveTo(-5, 74); x.lineTo(0, l); x.lineTo(5, 74); x.fill(); }
  RING_TEX = new THREE.CanvasTexture(c);
  return RING_TEX;
}
/** Schutzkuppel: Waben, die über die Kugel wandern, heller Rand (Fresnel), pulsiert */
export function bubble() {
  if (!BUBBLE_GEO) BUBBLE_GEO = new THREE.SphereGeometry(1, 32, 20);
  if (!BUBBLE_MAT) {
    BUBBLE_MAT = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, toneMapped: false,
      uniforms: { uTime: U.uTime, c: { value: new THREE.Color('#6fc8ff') } },
      vertexShader: `varying vec3 vN; varying vec3 vV; varying vec3 vP;
        void main(){ vP = position; vec4 mv = modelViewMatrix * vec4(position, 1.); vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `uniform float uTime; uniform vec3 c; varying vec3 vN; varying vec3 vV; varying vec3 vP;
        void main(){
          float fr = pow(1. - abs(dot(vN, vV)), 2.2);
          vec2 uv = vec2(atan(vP.z, vP.x) * 2.5, vP.y * 4.5 - uTime * .6);
          vec2 g = vec2(uv.x + uv.y * .5, uv.y * .866); vec2 f = fract(g) - .5; // Wabenraster
          float hex = smoothstep(.42, .48, max(abs(f.x), abs(f.y)));
          float sweep = pow(max(0., sin(vP.y * 3. - uTime * 3.)), 8.);
          float a = fr * .9 + hex * .22 + sweep * .25 + .05;
          a *= .8 + .2 * sin(uTime * 5.);
          gl_FragColor = vec4(c * a * 1.4, 1.);
          #include <colorspace_fragment>
        }`,
    });
  }
  return new THREE.Mesh(BUBBLE_GEO, BUBBLE_MAT);
}

/**
 * Schilde im Raum. set(list) mit [{id, x, z}] (nur freie), near(x, z) → id des Schilds in Reichweite,
 * take(id) spielt das Einsammeln ab (Funkenwirbel), update(dt, t) jede Bildrunde.
 */
export function createPickups(scene, host) {
  const g = new THREE.Group();
  scene.add(g);
  const items = new Map(); // id → { grp, x, z, t0, out }
  const ringMat = new THREE.MeshBasicMaterial({ map: ringTex(), color: '#7fd0ff', transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
  // Lichtsäule: unten hell, nach oben und an den Rändern weich auslaufend, Schleier steigen auf
  const beamMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, toneMapped: false,
    uniforms: { uTime: U.uTime, c: { value: new THREE.Color('#5fb8ff') } },
    vertexShader: 'varying vec2 vU; varying float vF; void main(){ vU = uv; vec4 mv = modelViewMatrix * vec4(position, 1.); vF = abs(dot(normalize(normalMatrix * normal), normalize(-mv.xyz))); gl_Position = projectionMatrix * mv; }',
    fragmentShader: `uniform float uTime; uniform vec3 c; varying vec2 vU; varying float vF;
      void main(){
        float up = pow(max(0., 1. - vU.y), 1.7), veil = .55 + .45 * sin(vU.x * 25.13 + sin(vU.y * 5. - uTime * 1.6) * 1.4 + uTime * .8);
        gl_FragColor = vec4(c * up * veil * smoothstep(0., .75, vF) * .75, 1.);
        #include <colorspace_fragment>
      }`,
  });
  const sparkMat = new THREE.SpriteMaterial({ map: glowTex(), color: '#bfe8ff', transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
  const bursts = [];
  const sc = host ? 1.8 : 1.15; // Beamer von oben: größer
  function add(o) {
    const grp = new THREE.Group();
    const s = new THREE.Mesh(shieldGeo(), shieldMat()); s.scale.setScalar(sc); s.castShadow = true;
    const ring = new THREE.Mesh(new THREE.PlaneGeometry(2.6 * sc, 2.6 * sc), ringMat.clone()); // je Schild eigene Deckkraft
    ring.rotation.x = -Math.PI / 2; ring.position.y = 0.07;
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.72 * sc, 0.78 * sc, 3.4, 24, 1, true), beamMat); beam.position.y = 1.7;
    const sparks = [];
    for (let i = 0; i < 6; i++) { const sp = new THREE.Sprite(sparkMat.clone()); sp.scale.setScalar(0.25); grp.add(sp); sparks.push(sp); }
    grp.add(ring, beam, s);
    grp.position.set(o.x, 0, o.z);
    g.add(grp);
    items.set(o.id, { grp, s, ring, sparks, x: o.x, z: o.z, t0: performance.now() / 1000, out: 0 });
  }
  /** eigene Geometrien/Materialien freigeben (Schild-Bauplan ist geteilt) */
  function drop(it) {
    g.remove(it.grp);
    it.grp.traverse((m) => { if (m.geometry && m.geometry !== GEO) m.geometry.dispose(); if (m.material && m.material !== MAT && m.material !== beamMat) m.material.dispose(); });
  }
  function remove(id, burst) {
    const it = items.get(id);
    if (!it) return;
    items.delete(id);
    if (burst) { it.out = 0.001; bursts.push(it); } else drop(it);
  }
  return {
    set(list) {
      const keep = new Set((list || []).map((o) => o.id));
      for (const id of [...items.keys()]) if (!keep.has(id)) remove(id, true); // von jemand anderem eingesammelt
      for (const o of list || []) if (!items.has(o.id)) add(o);
    },
    clear() { for (const id of [...items.keys()]) remove(id, false); },
    near(x, z, r = 1.3) { for (const [id, it] of items) if (Math.hypot(x - it.x, z - it.z) < r) return id; return null; },
    take(id) { remove(id, true); },
    update(dt, t) {
      for (const it of items.values()) {
        const a = Math.min(1, (performance.now() / 1000 - it.t0) / 0.6); // erscheint mit Plopp
        it.s.position.y = 1.3 + Math.sin(t * 2 + it.x) * 0.18;
        if (host) { it.s.rotation.order = 'YXZ'; it.s.rotation.x = -0.95; } // Beamer schaut von oben: Schild zur Kamera kippen
        it.s.rotation.y = t * 1.4 + it.z;
        it.s.scale.setScalar(sc * (a < 1 ? Math.sin(a * Math.PI * 0.5) * (1 + Math.sin(a * Math.PI) * 0.3) : 1));
        it.ring.rotation.z = t * 0.5; it.ring.material.opacity = 0.7 + 0.25 * Math.sin(t * 3 + it.x);
        it.sparks.forEach((sp, i) => { const an = t * 1.5 + (i / 6) * Math.PI * 2; const h = ((t * 0.6 + i / 6) % 1); sp.position.set(Math.cos(an) * 0.8 * sc, 0.3 + h * 2.6, Math.sin(an) * 0.8 * sc); sp.material.opacity = 1 - h; });
      }
      // eingesammelt: Schild schnellt hoch, dreht sich und zerstiebt in Funken
      for (let i = bursts.length - 1; i >= 0; i--) {
        const it = bursts[i]; it.out += dt / 0.6;
        const f = Math.min(1, it.out);
        it.s.position.y = 1.3 + f * 2.5; it.s.rotation.y += dt * 20; it.s.scale.setScalar(sc * (1 + f * 0.6) * (1 - f));
        it.ring.scale.setScalar(1 + f * 2); it.ring.material.opacity = 1 - f;
        it.sparks.forEach((sp, j) => { const an = (j / 6) * Math.PI * 2; sp.position.set(Math.cos(an) * f * 3, 1.3 + f * 2, Math.sin(an) * f * 3); sp.scale.setScalar(0.25 + f * 0.6); });
        if (f >= 1) { bursts.splice(i, 1); drop(it); }
      }
    },
    dispose() { this.clear(); scene.remove(g); },
  };
}
