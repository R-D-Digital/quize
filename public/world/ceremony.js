/* QuizE 3D-Abenteuer – Siegerehrung am Ende (wie bei Kahoot): eine Show-Bühne mit LED-Wand, Traversen und Podest,
   aufgebaut in einem Raum der Spielwelt (Goldene Lichtung in der Abenddämmerung). Nacheinander erscheinen Platz 3, 2 und 1 – mit Figur, Name, Punkten,
   Scheinwerfern, Fanfare, Funkenfontänen und Konfetti. Plätze 4–10 stehen als Publikum vor der Bühne.
   world.js hängt group in den Raum, ruft update(dt, t) je Bild und holt die Beamer-Kamera über camera(). */
import { THREE, canvas, texFrom, merge, place, solidColor, mixHex } from './gfx.js';
import { buildHero } from './hero.js';

const STAGE_Y = 0.45; // Bühnenboden
const PLACES = [
  // Platz 1 in der Mitte (am höchsten), 2 links, 3 rechts – von der Kamera (Süden) aus gesehen
  { x: 0, h: 2.1, col: '#f2c14e', edge: '#b8860b', led: '#ffcc33', medal: '🥇', light: '#ffe08a' },
  { x: -3.3, h: 1.45, col: '#cfd6de', edge: '#8c96a3', led: '#9fd0ff', medal: '🥈', light: '#e8f1ff' },
  { x: 3.3, h: 0.95, col: '#d9925a', edge: '#8f5428', led: '#ff9a4a', medal: '🥉', light: '#ffc89a' },
];
// Zeitplan (Sekunden ab Start): Platz 3, dann 2, dann 1 (mit Trommelwirbel davor)
const REVEAL = [5.6, 3.4, 1.8]; // Index = Platz-1
const DRUM = REVEAL[0] - 1.05; // Fanfare-Sound: 1 s Trommelwirbel, dann der Höhepunkt ≈ REVEAL[0]
const FONT = '"Trebuchet MS", system-ui, sans-serif';
const EMOJI = '"Segoe UI Emoji","Apple Color Emoji","Noto Color Emoji",sans-serif';
const fmt = (n) => Number(n || 0).toLocaleString('de-DE');

function fitFont(ctx, text, maxW, size, min, weight = 900) {
  ctx.font = `${weight} ${size}px ${FONT}`;
  while (ctx.measureText(text).width > maxW && size > min) { size -= 4; ctx.font = `${weight} ${size}px ${FONT}`; }
  return size;
}
function numberTex(n, col) {
  const c = canvas(256);
  const ctx = c.getContext('2d');
  ctx.fillStyle = col; ctx.fillRect(0, 0, 256, 256);
  ctx.font = `900 190px ${FONT}`;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.lineWidth = 14; ctx.strokeStyle = 'rgba(60,35,0,.55)';
  ctx.strokeText(String(n), 128, 140);
  ctx.fillStyle = '#fffaf0'; ctx.fillText(String(n), 128, 140);
  return texFrom(c, 1, true);
}
/** Schild über der Figur: Medaille, Name, Punkte */
function labelTex(medal, name, score) {
  const c = canvas(512, 220);
  const ctx = c.getContext('2d');
  ctx.fillStyle = 'rgba(20,14,38,.88)';
  ctx.beginPath(); ctx.roundRect ? ctx.roundRect(10, 10, 492, 200, 40) : ctx.rect(10, 10, 492, 200); ctx.fill();
  ctx.lineWidth = 8; ctx.strokeStyle = '#ffd84a'; ctx.stroke();
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.font = `800 64px ${EMOJI}`;
  ctx.fillText(medal, 256, 62);
  fitFont(ctx, name, 460, 62, 28);
  ctx.fillStyle = '#fff8e0'; ctx.fillText(name, 256, 128);
  ctx.font = `800 40px ${FONT}`;
  ctx.fillStyle = '#ffd84a'; ctx.fillText(`${fmt(score)} Punkte`, 256, 180);
  return texFrom(c, 1, true);
}
/** kleines Schild fürs Publikum: Platz, Name, Punkte */
function smallLabelTex(rank, name, score) {
  const c = canvas(384, 112);
  const ctx = c.getContext('2d');
  ctx.fillStyle = 'rgba(20,14,38,.82)';
  ctx.beginPath(); ctx.roundRect ? ctx.roundRect(6, 6, 372, 100, 30) : ctx.rect(6, 6, 372, 100); ctx.fill();
  ctx.textBaseline = 'middle'; ctx.textAlign = 'left';
  ctx.fillStyle = '#ffd84a'; ctx.font = `900 40px ${FONT}`;
  ctx.fillText(rank + '.', 24, 44);
  ctx.fillStyle = '#fff'; fitFont(ctx, name, 270, 40, 22, 800); ctx.fillText(name, 84, 44);
  ctx.fillStyle = '#c9b8ff'; ctx.font = `700 28px ${FONT}`; ctx.fillText(`${fmt(score)} Punkte`, 84, 84);
  return texFrom(c, 1, true);
}
/** Schrift für die LED-Wand: Pokal, großer Titel, darunter das Quiz */
function wallTex(title) {
  const c = canvas(2048, 720);
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, 2048, 720);
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.font = `800 170px ${EMOJI}`;
  ctx.fillStyle = '#fff';
  ctx.fillText('🏆', 1024, 160);
  ctx.shadowColor = 'rgba(0,0,0,.45)'; ctx.shadowBlur = 24;
  fitFont(ctx, 'SIEGEREHRUNG', 1900, 230, 120);
  ctx.fillText('SIEGEREHRUNG', 1024, 390);
  if (title) { fitFont(ctx, title, 1800, 96, 44, 700); ctx.fillStyle = '#ffe9a8'; ctx.fillText(title, 1024, 585); }
  return texFrom(c, 1, true);
}
function glowTex() {
  const c = canvas(64);
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.3, 'rgba(255,255,255,.4)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, 64, 64);
  return texFrom(c, 1, false);
}

/** LED-Wand: wandernde Farbverläufe in Pixelrasterung, darüber die Schrift */
function ledWall(title) {
  const tex = wallTex(title);
  const m = new THREE.ShaderMaterial({
    fog: false, toneMapped: false,
    uniforms: { uT: { value: 0 }, uMap: { value: tex }, uBoost: { value: 0 }, uGold: { value: 0 } },
    vertexShader: 'varying vec2 vU; void main(){ vU = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: `uniform float uT, uBoost, uGold; uniform sampler2D uMap; varying vec2 vU;
      void main(){
        vec2 u = vU;
        float w = sin(u.x * 6. + uT * .9) * .5 + .5;
        float d = sin((u.x + u.y) * 9. - uT * 1.6) * .5 + .5;
        vec3 a = vec3(.32, .1, .7), b = vec3(.05, .35, .85), c = vec3(.9, .2, .55);
        vec3 bg = mix(mix(a, b, w), c, d * .45);
        bg = mix(bg, vec3(1., .72, .2), uGold * (.55 + .45 * d));
        bg *= .55 + .25 * sin(u.y * 3.14159);
        bg += uBoost * .35;
        vec2 g = fract(u * vec2(256., 90.)) - .5; // LED-Raster
        float px = smoothstep(.5, .28, length(g));
        vec4 t = texture2D(uMap, u);
        vec3 col = mix(bg * (.45 + .55 * px), vec3(1.) * (1.05 + uBoost * .3), t.a);
        gl_FragColor = vec4(col, 1.);
        #include <colorspace_fragment>
      }`,
  });
  return { mesh: new THREE.Mesh(new THREE.PlaneGeometry(22, 7.7), m), mat: m, tex };
}

/** Traverse (Fachwerk) entlang der x-Achse: vier Rohre, dazwischen Zickzack-Streben */
function trussGeo(len, s = 0.5) {
  const L = [];
  const n = Math.max(2, Math.round(len / s));
  const st = len / n;
  for (const [y, z] of [[-s / 2, -s / 2], [-s / 2, s / 2], [s / 2, -s / 2], [s / 2, s / 2]]) {
    L.push(place(new THREE.CylinderGeometry(0.045, 0.045, len, 6), 0, y, z, 0, 0, Math.PI / 2));
  }
  const dl = Math.hypot(st, s);
  const ang = Math.atan2(s, st);
  for (let i = 0; i < n; i++) {
    const x = -len / 2 + st * (i + 0.5);
    const f = i % 2 ? 1 : -1;
    for (const z of [-s / 2, s / 2]) L.push(place(new THREE.CylinderGeometry(0.025, 0.025, dl, 4), x, 0, z, 0, 0, Math.PI / 2 + ang * f));
    for (const y of [-s / 2, s / 2]) L.push(place(new THREE.CylinderGeometry(0.025, 0.025, dl, 4), x, y, 0, 0, ang * f, Math.PI / 2));
  }
  return merge(L);
}

/** Lichtkegel (additiv): Rand und Anfang weich, wird zum Boden hin breiter */
function beamMaterial(color) {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false, toneMapped: false,
    uniforms: { uC: { value: new THREE.Color(color) }, uA: { value: 0 } },
    vertexShader: `varying float vL; varying vec3 vN; varying vec3 vV;
      void main(){
        vL = 1. - uv.y;
        vec4 mv = modelViewMatrix * vec4(position, 1.);
        vN = normalMatrix * normal;
        vV = -mv.xyz;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `uniform vec3 uC; uniform float uA; varying float vL; varying vec3 vN; varying vec3 vV;
      void main(){
        float f = abs(dot(normalize(vN), normalize(vV)));
        float a = uA * f * f * smoothstep(0., .1, vL) * pow(1. - vL, 1.3);
        gl_FragColor = vec4(uC * a, a);
      }`,
  });
}
/** Kegel mit der Spitze im Ursprung, zeigt nach -y */
function beamGeo(len, r) {
  const g = new THREE.CylinderGeometry(0.12, r, len, 28, 1, true);
  g.translate(0, -len / 2, 0);
  return g;
}
const _up = new THREE.Vector3(0, 1, 0), _dir = new THREE.Vector3(), _q = new THREE.Quaternion();
/** Objekt so drehen, dass seine -y-Achse von seiner Position zum Ziel zeigt */
function pointDown(o, tx, ty, tz) {
  _dir.set(o.position.x - tx, o.position.y - ty, o.position.z - tz).normalize();
  o.quaternion.copy(_q.setFromUnitVectors(_up, _dir));
}

/** Funkenfontäne (Bühnen-Effekt): Funken schießen nach oben, fallen zurück und verglühen; uOn blendet ein/aus */
function fountain(tex, n = 150) {
  const g = new THREE.BufferGeometry();
  const pos = new Float32Array(n * 3), v = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2, r = Math.random() * 0.7;
    v[i * 4] = Math.cos(a) * r; v[i * 4 + 1] = 6.5 + Math.random() * 3; v[i * 4 + 2] = Math.sin(a) * r; v[i * 4 + 3] = Math.random();
  }
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('aV', new THREE.BufferAttribute(v, 4));
  const m = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, fog: false,
    uniforms: { uT: { value: 0 }, uOn: { value: 0 }, uMap: { value: tex }, px: { value: Math.min(2, window.devicePixelRatio || 1) } },
    vertexShader: `attribute vec4 aV; uniform float uT, uOn, px; varying float vA;
      void main(){
        float life = 1.2;
        float tt = mod(uT + aV.w * life, life);
        vec3 p = vec3(aV.x * tt, aV.y * tt - 5.2 * tt * tt, aV.z * tt);
        vA = uOn * (1. - tt / life);
        vec4 mv = modelViewMatrix * vec4(p, 1.);
        gl_PointSize = (5. + 7. * (1. - tt / life)) * px * (16. / max(1., -mv.z)) * step(.001, uOn);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `uniform sampler2D uMap; varying float vA;
      void main(){ float a = texture2D(uMap, gl_PointCoord).a * vA; gl_FragColor = vec4(vec3(1., .8, .45) * (1.1 + vA), a);
        #include <colorspace_fragment>
      }`,
  });
  const p = new THREE.Points(g, m);
  p.frustumCulled = false;
  return p;
}

/** Konfetti: viele kleine Papierstreifen, die flatternd fallen (alles im Shader, ein Zeichenaufruf) */
function confetti(n = 520) {
  const base = new THREE.PlaneGeometry(0.2, 0.11);
  const g = new THREE.InstancedBufferGeometry();
  g.index = base.index;
  g.setAttribute('position', base.attributes.position);
  g.instanceCount = n;
  const P = new Float32Array(n * 3), R = new Float32Array(n * 4), C = new Float32Array(n * 3);
  const COLS = ['#ffd84a', '#ff5a8a', '#5ad8ff', '#8aff7a', '#ffffff', '#ff9a3a', '#c88aff', '#3b82f6'].map((c) => new THREE.Color(c));
  for (let i = 0; i < n; i++) {
    P[i * 3] = (Math.random() - 0.5) * 30; P[i * 3 + 1] = Math.random(); P[i * 3 + 2] = -7 + Math.random() * 17;
    R[i * 4] = 1.1 + Math.random() * 1.1; R[i * 4 + 1] = Math.random(); R[i * 4 + 2] = 0.6 + Math.random() * 1.6; R[i * 4 + 3] = Math.random();
    const c = COLS[i % COLS.length]; C[i * 3] = c.r; C[i * 3 + 1] = c.g; C[i * 3 + 2] = c.b;
  }
  g.setAttribute('aP', new THREE.InstancedBufferAttribute(P, 3));
  g.setAttribute('aR', new THREE.InstancedBufferAttribute(R, 4));
  g.setAttribute('aC', new THREE.InstancedBufferAttribute(C, 3));
  const m = new THREE.ShaderMaterial({
    side: THREE.DoubleSide, toneMapped: false, fog: false,
    uniforms: { uT: { value: -1 } },
    vertexShader: `attribute vec3 aP; attribute vec4 aR; attribute vec3 aC; uniform float uT; varying vec3 vC; varying float vS;
      mat3 rx(float a){ float c = cos(a), s = sin(a); return mat3(1.,0.,0., 0.,c,s, 0.,-s,c); }
      mat3 ry(float a){ float c = cos(a), s = sin(a); return mat3(c,0.,-s, 0.,1.,0., s,0.,c); }
      void main(){
        float H = 16.;
        float d = uT * aR.x - aP.y * 9.; // jedes Stück startet etwas später
        float y = d < 0. ? H + 2. - d : H - mod(d, H);
        if (uT < 0.) y = 80.;
        float t = uT + aR.w * 10.;
        vec3 p = rx(t * aR.z * 4.) * ry(t * 2.3 + aR.w * 6.28) * position;
        vec3 w = vec3(aP.x + sin(t * 1.3 + aR.w * 9.) * .6, y, aP.z + cos(t * 1.1 + aR.w * 5.) * .5);
        vS = abs(cos(t * aR.z * 4.)) * .6 + .4; // Glanz beim Drehen
        vC = aC;
        gl_Position = projectionMatrix * viewMatrix * vec4(w + p, 1.);
      }`,
    fragmentShader: `varying vec3 vC; varying float vS;
      void main(){ gl_FragColor = vec4(vC * vS, 1.);
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new THREE.Mesh(g, m);
  mesh.frustumCulled = false;
  return { mesh, mat: m, base };
}

/**
 * Siegerehrung (Bühne im Raum). top = [{ name, score, avatar: {c, t} }] (Platz 1 zuerst; 4.–10. werden Publikum).
 * onSound(name) spielt Töne (Beamer). Rückgabe: { group, camera(out, look, aspect), update(dt, t), dispose() }.
 */
export function createCeremony(top, { title = '', onSound } = {}) {
  const g = new THREE.Group();
  const glow = glowTex();

  // Frontlicht für Podest und Figuren (der Raum bringt Himmel, Sonne und Umgebungslicht mit)
  const key = new THREE.DirectionalLight('#fff0dc', 0.9);
  key.position.set(3, 12, 18);
  key.target.position.set(0, 1.5, 0);
  g.add(key, key.target);

  // Boden: roter Teppich durchs Publikum, Bühne mit glänzendem Belag und Stufe
  const ground = new THREE.Mesh(merge([place(solidColor(new THREE.BoxGeometry(2.6, 0.04, 14), '#a8203a'), 0, 0.02, 11.5)]), new THREE.MeshLambertMaterial({ vertexColors: true }));
  ground.receiveShadow = true;
  g.add(ground);
  const stage = new THREE.Mesh(merge([
    place(new THREE.BoxGeometry(28, STAGE_Y, 11), 0, STAGE_Y / 2, -2.5),
    place(new THREE.BoxGeometry(5, STAGE_Y * 0.5, 1.2), 0, STAGE_Y * 0.25, 3.6), // Stufe
  ]), new THREE.MeshPhongMaterial({ color: '#2a2140', specular: '#6a5a9a', shininess: 70 }));
  stage.receiveShadow = true;
  g.add(stage);
  // Lichtleisten an der Bühnenkante: Farbwelle, beim Sieger golden
  const stripMat = new THREE.ShaderMaterial({
    toneMapped: false, fog: false, uniforms: { uT: { value: 0 }, uP: { value: 0 } },
    vertexShader: 'varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position, 1.); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: `uniform float uT, uP; varying vec3 vW;
      void main(){
        float k = sin(vW.x * .55 + vW.z * .55 - uT * 3.) * .5 + .5;
        vec3 c = mix(vec3(.55, .2, 1.), vec3(.1, .75, 1.), k);
        c = mix(c, vec3(1., .78, .25), uP);
        gl_FragColor = vec4(c * 1.6, 1.);
        #include <colorspace_fragment>
      }`,
  });
  const strips = new THREE.Mesh(merge([
    place(new THREE.BoxGeometry(28, 0.08, 0.08), 0, STAGE_Y - 0.03, 3.03),
    place(new THREE.BoxGeometry(0.08, 0.08, 11), -14.03, STAGE_Y - 0.03, -2.5),
    place(new THREE.BoxGeometry(0.08, 0.08, 11), 14.03, STAGE_Y - 0.03, -2.5),
  ]), stripMat);
  g.add(strips);

  // LED-Wand mit schwarzem Rahmen
  const wall = ledWall(title);
  wall.mesh.position.set(0, 7.45, -7.6);
  g.add(wall.mesh);
  const frame = new THREE.Mesh(new THREE.BoxGeometry(22.8, 8.4, 0.5), new THREE.MeshLambertMaterial({ color: '#0d0a14' }));
  frame.position.set(0, 7.45, -7.9);
  g.add(frame);

  // Traversen: zwei Türme mit Brücke darüber, Lautsprecher seitlich der Bühne
  const tH = 12, tX = 12.8, tZ = -4.2;
  const trussLen = tX * 2 + 0.5;
  const truss = new THREE.Mesh(merge([
    place(trussGeo(tH - STAGE_Y), -tX, STAGE_Y + (tH - STAGE_Y) / 2, tZ, 0, 0, Math.PI / 2),
    place(trussGeo(tH - STAGE_Y), tX, STAGE_Y + (tH - STAGE_Y) / 2, tZ, 0, 0, Math.PI / 2),
    place(trussGeo(trussLen), 0, tH, tZ),
    place(trussGeo(trussLen), 0, tH, tZ - 3.2),
    place(trussGeo(3.2), -tX, tH, tZ - 1.6, 0, Math.PI / 2, 0),
    place(trussGeo(3.2), tX, tH, tZ - 1.6, 0, Math.PI / 2, 0),
  ]), new THREE.MeshPhongMaterial({ color: '#9aa0ad', specular: '#ffffff', shininess: 60 }));
  g.add(truss);
  const speakers = new THREE.Mesh(merge([-1, 1].flatMap((s) => [
    place(solidColor(new THREE.BoxGeometry(1.6, 4.2, 1.4), '#15111d'), s * 15.6, 2.1, 1.4),
    place(solidColor(new THREE.CylinderGeometry(0.5, 0.5, 0.06, 18), '#3a3346'), s * 15.6, 3.1, 2.11, Math.PI / 2),
    place(solidColor(new THREE.CylinderGeometry(0.5, 0.5, 0.06, 18), '#3a3346'), s * 15.6, 1.6, 2.11, Math.PI / 2),
    place(solidColor(new THREE.CylinderGeometry(0.22, 0.22, 0.06, 14), '#3a3346'), s * 15.6, 0.55, 2.11, Math.PI / 2),
  ])), new THREE.MeshLambertMaterial({ vertexColors: true }));
  speakers.castShadow = true;
  g.add(speakers);

  // Moving-Heads an der Traverse (ihr Licht wandert als Kreise über die Hallenwände)
  const lampGeo = new THREE.CylinderGeometry(0.2, 0.28, 0.55, 12);
  const lampMat = new THREE.MeshLambertMaterial({ color: '#22202a' });
  const heads = [-10, -6, -2, 2, 6, 10].map((x, i) => {
    const lamp = new THREE.Mesh(lampGeo, lampMat);
    lamp.position.set(x, tH - 0.5, tZ);
    g.add(lamp);
    return { lamp, i };
  });

  // Podest auf der Bühne: drei Blöcke mit Zahlen, Kanten in Gold/Silber/Bronze, Leuchtleiste
  const podG = new THREE.Group();
  podG.position.y = STAGE_Y;
  g.add(podG);
  // Gleichstand: Höhe, Farbe, Medaille und Zeitpunkt der Enthüllung kommen vom Platz (zwei Erste = zwei Goldblöcke,
  // gemeinsam enthüllt), die Stelle (Mitte, links, rechts) von der Reihenfolge
  const rk = [];
  top.slice(0, 10).forEach((p, i) => { rk[i] = i && p.score === top[i - 1].score ? rk[i - 1] : i + 1; });
  const SLOTS = PLACES.map((pl, i) => { const r = top[i] ? Math.min(3, rk[i]) : i + 1; return { ...PLACES[r - 1], x: pl.x, r, at: REVEAL[r - 1] }; });
  const L = [];
  for (const pl of SLOTS) {
    L.push(place(solidColor(new THREE.BoxGeometry(3, pl.h, 2.6), mixHex(pl.col, '#fff', 0.12)), pl.x, pl.h / 2, 0));
    L.push(place(solidColor(new THREE.BoxGeometry(3.12, 0.16, 2.72), pl.edge), pl.x, pl.h - 0.02, 0));
    L.push(place(solidColor(new THREE.BoxGeometry(3.12, 0.12, 2.72), pl.edge), pl.x, 0.06, 0));
  }
  const podium = new THREE.Mesh(merge(L), new THREE.MeshLambertMaterial({ vertexColors: true }));
  podium.castShadow = podium.receiveShadow = true;
  podG.add(podium);
  const ledMats = [], numTex = [];
  SLOTS.forEach((pl, i) => {
    const tx = numberTex(pl.r, pl.edge);
    numTex.push(tx);
    const n = new THREE.Mesh(new THREE.PlaneGeometry(1.2, 1.2), new THREE.MeshBasicMaterial({ map: tx }));
    n.position.set(pl.x, Math.max(0.55, pl.h * 0.5), 1.31);
    podG.add(n);
    const lm = new THREE.MeshBasicMaterial({ color: new THREE.Color(pl.led).multiplyScalar(0.35), toneMapped: false });
    ledMats.push(lm);
    const strip = new THREE.Mesh(new THREE.BoxGeometry(3.16, 0.12, 0.08), lm);
    strip.position.set(pl.x, pl.h - 0.2, 1.38);
    podG.add(strip);
  });

  const has = (i) => !!top[i];
  // Plätze 1–3: Figur, Schild, Lichtkegel von oben, Punktlicht
  const slots = SLOTS.map((pl, i) => {
    const p = top[i] || null;
    const s = { pl, p, hero: null, label: null, beam: null, light: null, shown: false, t0: 0 };
    s.beam = new THREE.Mesh(beamGeo(tH - 1.2, 1.9), beamMaterial(pl.light));
    s.beam.position.set(pl.x, tH - 0.4, tZ + 0.4);
    pointDown(s.beam, pl.x, STAGE_Y, 0.3);
    g.add(s.beam);
    s.light = new THREE.PointLight(pl.light, 0, 10, 1.6);
    s.light.position.set(pl.x, STAGE_Y + pl.h + 3, 1.8);
    g.add(s.light);
    if (p) {
      const a = p.avatar || { c: i, t: i };
      s.hero = buildHero(a.c, a.t);
      s.hero.root.scale.setScalar(1.35);
      s.hero.root.position.set(pl.x, -3, 0);
      s.hero.root.visible = false;
      podG.add(s.hero.root);
      s.label = new THREE.Sprite(new THREE.SpriteMaterial({ map: labelTex(pl.medal, p.name, p.score), transparent: true, depthTest: false, fog: false }));
      s.label.renderOrder = 25;
      s.label.position.set(pl.x, pl.h + 4.4, 0);
      s.label.scale.set(0.01, 0.01, 1);
      podG.add(s.label);
    }
    return s;
  });

  // Publikum: Plätze 4–10 links und rechts vom Teppich, zur Bühne gedreht
  const crowd = top.slice(3, 10).map((p, j) => {
    const side = j % 2 ? 1 : -1;
    const row = Math.floor(j / 2);
    const x = side * (4.3 + row * 1.75);
    const z = 4.7 + row * 0.85 + (row % 2) * 0.5;
    const a = p.avatar || { c: j, t: j };
    const hero = buildHero(a.c, a.t);
    hero.root.position.set(x, 0, z);
    hero.root.rotation.y = Math.PI + Math.atan2(x, z - 0.5); // zur Bühnenmitte
    g.add(hero.root);
    const label = new THREE.Sprite(new THREE.SpriteMaterial({ map: smallLabelTex(rk[j + 3] || j + 4, p.name, p.score), transparent: true, fog: false }));
    label.renderOrder = 24;
    label.scale.set(1.9, 0.55, 1);
    label.position.set(x, hero.height + 0.55, z);
    g.add(label);
    return { hero, label, seed: Math.random() * 10 };
  });

  // Funkenfontänen vorne an der Bühnenkante, Konfetti über allem
  const FX = [-10.5, -6.4, 6.4, 10.5];
  const fountains = FX.map((x) => {
    const f = fountain(glow);
    f.position.set(x, STAGE_Y + 0.2, 2.5);
    g.add(f);
    return f;
  });
  g.add(new THREE.Mesh(merge(FX.map((x) => place(solidColor(new THREE.BoxGeometry(0.5, 0.2, 0.5), '#1a1622'), x, STAGE_Y + 0.1, 2.5))), new THREE.MeshLambertMaterial({ vertexColors: true })));
  let fOn = 0;
  const conf = confetti();
  g.add(conf.mesh);

  let drum = false;
  const start = performance.now() / 1000;
  const since = () => performance.now() / 1000 - start;
  // Kamerafahrt (geglättet): Totale → Platz 3 → Platz 2 → zurück (Trommelwirbel) → Sieger nah → langsamer Schwenk
  const cam = { p: new THREE.Vector3(0, 13, 34), l: new THREE.Vector3(0, 5, -4), last: performance.now() };
  const tp = new THREE.Vector3(), tl = new THREE.Vector3();
  const at = (r) => slots.filter((s) => s.p && s.pl.r === r); // wer zum Zeitpunkt von Platz r enthüllt wird
  function shot(e, aspect) {
    const y0 = STAGE_Y;
    const two = at(2);
    if (e < REVEAL[2] - 0.2) { tp.set(0, 9.5, 19); tl.set(0, 4.4, -3); }
    else if (e < REVEAL[1] - 0.2 && at(3).length) { tp.set(6.8, 4.4 + y0, 11.5); tl.set(3.3, 2.8 + y0, 0); }
    else if (e < DRUM - 0.1 && two.length > 1) { tp.set(0, 6.4 + y0, 15); tl.set(0, 3 + y0, 0); } // zwei Zweite: beide im Bild
    else if (e < DRUM - 0.1 && two.length) { tp.set(-6.8, 4.8 + y0, 11.5); tl.set(-3.3, 3.2 + y0, 0); }
    else if (e < REVEAL[0]) { tp.set(0, 7, 17.5); tl.set(0, 4, -1); }
    else if (e < REVEAL[0] + 4.5) { tp.set(0, 5.6 + y0, 12.2); tl.set(0, 4.3 + y0, 0); }
    else {
      const a = Math.sin((e - REVEAL[0] - 4.5) * 0.12) * 0.42;
      tp.set(Math.sin(a) * 17, 7.2, Math.cos(a) * 17 + 1); tl.set(0, 4.2, -1.5);
    }
    // schmaler Bildschirm (Hochformat): weiter weg, damit das ganze Podest ins Bild passt
    const far = Math.max(1, 1.55 / Math.max(0.5, aspect || 1.6));
    if (far > 1) tp.sub(tl).multiplyScalar(far).add(tl);
    if (tp.z > 19.5) { tp.y += (tp.z - 19.5) * 0.7; tp.z = 19.5; } // nicht durch die Südwand
  }

  return {
    group: g,
    /** Kamera der Siegerehrung (Beamer) */
    camera(out, look, aspect) {
      const now = performance.now();
      const dt = Math.min(0.1, (now - cam.last) / 1000); cam.last = now;
      shot(since(), aspect);
      const k = 1 - Math.exp(-dt * 1.8);
      cam.p.lerp(tp, k); cam.l.lerp(tl, k);
      out.copy(cam.p); look.copy(cam.l);
    },
    update(dt, t) {
      const e = since();
      wall.mat.uniforms.uT.value = t;
      stripMat.uniforms.uT.value = t;
      if (!drum && e >= DRUM && has(0)) { drum = true; if (onSound) onSound('fanfare'); }
      const won = e >= REVEAL[0] && has(0);
      // LED-Wand: beim Sieger kurz hell, dann golden
      wall.mat.uniforms.uBoost.value = won ? Math.max(0, 1 - (e - REVEAL[0]) / 1.2) : 0;
      wall.mat.uniforms.uGold.value += ((won ? 0.6 : 0) - wall.mat.uniforms.uGold.value) * Math.min(1, dt * 1.5);
      stripMat.uniforms.uP.value = wall.mat.uniforms.uGold.value;
      for (const [i, s] of slots.entries()) {
        if (!s.p) continue;
        const win = s.pl.r === 1;
        if (!s.shown && e >= s.pl.at) {
          s.shown = true; s.t0 = e; s.hero.root.visible = true;
          if (onSound && !win && !slots.some((o, k) => k < i && o.p && o.pl.at === s.pl.at)) onSound('pop'); // gemeinsam enthüllt: ein Ton
        }
        if (!s.shown) continue;
        const f = Math.min(1, (e - s.t0) / 0.7);
        const ease = 1 - Math.pow(1 - f, 3);
        s.hero.root.position.y = -2.5 + (s.pl.h + 2.5) * ease + Math.sin(f * Math.PI) * 0.6;
        s.hero.root.rotation.y = (1 - ease) * Math.PI * 2; // dreht sich beim Auftauchen einmal
        // erst jubeln, Platz 1 tanzt danach, die anderen winken/jubeln im Wechsel
        const mode = win ? (e - s.t0 < 2.2 ? 5 : 3) : (Math.floor((e - s.t0) / 3) % 2 ? 2 : 5);
        s.hero.update(dt, 0, mode);
        const lf = Math.min(1, Math.max(0, (e - s.t0 - 0.3) / 0.5));
        const pop = lf < 1 ? Math.sin(lf * Math.PI * 0.5) * (1 + Math.sin(lf * Math.PI) * 0.25) : 1;
        const sc = win ? 4.6 : 3.8;
        s.label.scale.set(sc * pop, sc * 0.43 * pop, 1);
        s.label.position.y = s.pl.h + (win ? 4.9 : 4.3) + Math.sin(t * 1.6 + i) * 0.08;
        const on = Math.min(1, (e - s.t0) / 0.4);
        s.beam.material.uniforms.uA.value = on * (0.13 + 0.02 * Math.sin(t * 3 + i));
        s.light.intensity = on * (win ? 22 : 13);
        ledMats[i].color.set(s.pl.led).multiplyScalar(0.35 + on * (1.2 + 0.25 * Math.sin(t * 4 + i)));
      }
      // Moving-Heads zittern beim Trommelwirbel, sonst langsames Nicken
      for (const h of heads) h.lamp.rotation.x = Math.sin(t * (e > DRUM && !won ? 9 : 1.2) + h.i) * 0.35;
      // Publikum: schaut gespannt, jubelt bei jedem Platz kurz, nach dem Sieger durchgehend
      let last = -1;
      for (const s of slots) if (s.p && e >= s.pl.at) last = Math.max(last, s.pl.at);
      for (const c of crowd) {
        const mode = won ? [5, 4, 2, 3][Math.floor(c.seed + (e - REVEAL[0]) / 2.4) % 4] : last >= 0 && e - last < 1.6 ? 5 : 0;
        c.hero.update(dt, 0, mode);
        c.label.position.y = c.hero.height + 0.55 + Math.sin(t * 1.3 + c.seed) * 0.04;
      }
      // Konfetti nach Platz 1; Funkenfontänen kurz bei jedem Platz, lange beim Sieger, danach alle 10 s
      conf.mat.uniforms.uT.value = won ? e - REVEAL[0] : -1;
      let fire = false;
      for (const s of slots) if (s.p && s.pl.r > 1 && e >= s.pl.at && e < s.pl.at + 1.1) fire = true;
      if (won) { const w = e - REVEAL[0]; if (w < 5 || (w > 10 && w % 10 < 2.5)) fire = true; }
      fOn += ((fire ? 1 : 0) - fOn) * Math.min(1, dt * (fire ? 8 : 3));
      for (const f of fountains) { f.material.uniforms.uT.value = e; f.material.uniforms.uOn.value = fOn < 0.01 ? 0 : fOn; }
    },
    dispose() {
      if (g.parent) g.parent.remove(g); // vor dem Raum abhängen: Raum-Aufräumen darf die geteilten Figuren nicht freigeben
      // Figuren-Bauplan ist geteilt – Figuren abhängen, bevor der Rest freigegeben wird
      for (const s of slots) if (s.hero) { podG.remove(s.hero.root); s.hero.dispose(); }
      for (const c of crowd) { g.remove(c.hero.root); c.hero.dispose(); }
      g.traverse((o) => {
        if (o.geometry && !o.isSprite) o.geometry.dispose(); // Sprite-Geometrie teilt three.js mit allen Schildern
        if (o.material) { if (o.isSprite && o.material.map) o.material.map.dispose(); o.material.dispose(); }
      });
      for (const tx of numTex) tx.dispose();
      wall.tex.dispose(); glow.dispose(); conf.base.dispose();
    },
  };
}
