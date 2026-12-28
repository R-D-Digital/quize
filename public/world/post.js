/* QuizE 3D – Bildnachbearbeitung (ohne Zusatzbibliothek): Szene in einen Puffer (mit Kantenglättung),
   helle Stellen leuchten weich nach (Bloom, auf Viertelauflösung), dazu Farbstimmung je Landschaft, Vignette,
   feines Korn und „Stimmung“ fürs Quiz (Lesezeit: Ränder dunkler, leichtes Pulsieren; Auflösung: goldener bzw.
   roter Blitz). Tone-Mapping und sRGB passieren erst hier, ganz am Ende. */
import { THREE, U } from './gfx.js';

const VERT = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }';

/** Farbstimmung je Landschaft: Tönung (multipliziert), Sättigung, Kontrast, Bloom-Stärke, Vignette */
export const GRADES = {
  // tint = Farbstich (multipliziert), sat ≥ 1 (nie entsättigen = kein Graustich), exp = Belichtung (dunkle Landschaften heller,
  // ohne Schwarz anzuheben), vig = Vignette nur in den Ecken
  wald: { tint: [1.03, 1.02, 0.96], sat: 1.1, con: 1.05, bloom: 0.55, vig: 0.22 },
  herbst: { tint: [1.06, 1.0, 0.9], sat: 1.12, con: 1.04, bloom: 0.6, vig: 0.2, exp: 1.14 },
  frost: { tint: [0.97, 1.0, 1.05], sat: 1.05, con: 1.06, bloom: 0.55, vig: 0.18, exp: 1.06 },
  glut: { tint: [1.06, 0.98, 0.94], sat: 1.06, con: 1.02, bloom: 0.8, vig: 0.2, exp: 1.15 },
  wueste: { tint: [1.05, 1.01, 0.93], sat: 1.08, con: 1.06, bloom: 0.5, vig: 0.22 },
  moor: { tint: [0.96, 1.02, 1.04], sat: 1.08, con: 1.04, bloom: 0.9, vig: 0.22, exp: 1.4 },
  kristall: { tint: [0.99, 0.96, 1.06], sat: 1.1, con: 1.04, bloom: 1.0, vig: 0.22, exp: 1.25 },
  kueste: { tint: [0.99, 1.02, 1.03], sat: 1.12, con: 1.06, bloom: 0.5, vig: 0.18 },
  lager: { tint: [1.06, 0.99, 0.95], sat: 1.1, con: 1.05, bloom: 0.8, vig: 0.24, exp: 1.08 },
  ziel: { tint: [1.06, 1.03, 0.93], sat: 1.12, con: 1.05, bloom: 0.8, vig: 0.22 },
  picker: { tint: [1, 1, 1.02], sat: 1.04, con: 1.02, bloom: 0.45, vig: 0.18 }, // Figurenwahl: neutral, Farben unverfälscht
  buehne: { tint: [1.0, 0.99, 1.03], sat: 1.12, con: 1.06, bloom: 0.85, vig: 0.24 }, // Siegerehrung: Show-Bühne am Abend
};
const DEFAULT = GRADES.wald;
/** Stimmung im Quiz: zusätzliche Vignette, Sättigung, Herzschlag-Puls */
const MOODS = {
  calm: { vig: 0, sat: 0, pulse: 0 },
  open: { vig: 0.06, sat: 0, pulse: 0 },
  reading: { vig: 0.25, sat: -0.05, pulse: 1 },
};

export function createPost(renderer, { hi = false } = {}) {
  const isGL2 = renderer.capabilities.isWebGL2;
  const type = renderer.extensions.has('EXT_color_buffer_half_float') || isGL2 ? THREE.HalfFloatType : THREE.UnsignedByteType;
  const opts = { type, depthBuffer: true, samples: isGL2 ? (hi ? 4 : 2) : 0 };
  const sceneRT = new THREE.WebGLRenderTarget(1, 1, opts);
  const small = () => new THREE.WebGLRenderTarget(1, 1, { type, depthBuffer: false });
  const bA = small(), bB = small();
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
  quad.frustumCulled = false;
  const qScene = new THREE.Scene();
  qScene.add(quad);

  // helle Stellen herausfiltern (weiche Schwelle) und gleich verkleinern
  const brightMat = new THREE.ShaderMaterial({
    uniforms: { tSrc: { value: null }, uTh: { value: 1.35 }, uTexel: { value: new THREE.Vector2() } },
    vertexShader: VERT, depthTest: false, depthWrite: false,
    fragmentShader: `uniform sampler2D tSrc; uniform float uTh; uniform vec2 uTexel; varying vec2 vUv;
      void main(){
        vec3 c = vec3(0.);
        for (int i = 0; i < 4; i++) { vec2 o = vec2(i == 1 || i == 3 ? 1. : -1., i >= 2 ? 1. : -1.) * uTexel; c += texture2D(tSrc, vUv + o).rgb; }
        c *= .25;
        float l = max(c.r, max(c.g, c.b));
        // nur wirklich Helles (Flammen, Runen, Lava, Portale, Sonne) – beleuchtete Flächen bleiben klar
        float k = smoothstep(uTh, uTh + 1.4, l);
        gl_FragColor = vec4(min(c * k, vec3(6.)), 1.);
      }`,
  });
  const blurMat = new THREE.ShaderMaterial({
    uniforms: { tSrc: { value: null }, uDir: { value: new THREE.Vector2() } },
    vertexShader: VERT, depthTest: false, depthWrite: false,
    fragmentShader: `uniform sampler2D tSrc; uniform vec2 uDir; varying vec2 vUv;
      void main(){
        vec3 c = texture2D(tSrc, vUv).rgb * .227;
        c += (texture2D(tSrc, vUv + uDir * 1.385).rgb + texture2D(tSrc, vUv - uDir * 1.385).rgb) * .316;
        c += (texture2D(tSrc, vUv + uDir * 3.231).rgb + texture2D(tSrc, vUv - uDir * 3.231).rgb) * .07;
        gl_FragColor = vec4(c, 1.);
      }`,
  });
  const compMat = new THREE.ShaderMaterial({
    uniforms: {
      tScene: { value: null }, tBloom: { value: null }, uTime: U.uTime,
      uBloom: { value: 0.6 }, uTint: { value: new THREE.Vector3(1, 1, 1) }, uSat: { value: 1 }, uCon: { value: 1 },
      uVig: { value: 0.3 }, uExp: { value: 1 }, uPulse: { value: 0 }, uFlash: { value: new THREE.Vector4(0, 0, 0, 0) }, uGrain: { value: hi ? 0.012 : 0.008 },
    },
    vertexShader: VERT, depthTest: false, depthWrite: false, toneMapped: true,
    fragmentShader: `uniform sampler2D tScene, tBloom; uniform float uTime, uBloom, uSat, uCon, uVig, uExp, uPulse, uGrain; uniform vec3 uTint; uniform vec4 uFlash; varying vec2 vUv;
      float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
      void main(){
        vec3 c = texture2D(tScene, vUv).rgb;
        c += texture2D(tBloom, vUv).rgb * uBloom;
        c *= uTint * uExp;
        float l = dot(c, vec3(.2126, .7152, .0722));
        c = mix(vec3(l), c, uSat);
        // Blitz bei der Auflösung: Farbe von den Rändern her, Mitte heller
        vec2 q = vUv - .5;
        float d = length(q * vec2(1.15, 1.));
        c += uFlash.rgb * uFlash.a * (.35 + d * 1.2);
        gl_FragColor = vec4(c, 1.);
        #include <tonemapping_fragment>
        vec3 o = gl_FragColor.rgb;
        o = clamp((o - .5) * uCon + .5, 0., 1.);
        // Vignette (in der Lesezeit stärker, langsamer Herzschlag)
        // nur die äußeren Ecken (Mitte und Ränder bleiben unberührt – kein grauer Schleier)
        float beat = uPulse * (.5 + .5 * sin(uTime * 4.2)) * pow(max(0., sin(uTime * 2.1)), 6.);
        float v = smoothstep(.5 - beat * .06, .82, d);
        o *= 1. - uVig * v;
        o += (h(vUv * 917. + fract(uTime * 7.3)) - .5) * uGrain * (.4 + .6 * dot(o, vec3(.33))); // Korn vor allem in hellen Flächen
        gl_FragColor = vec4(o, 1.);
        #include <colorspace_fragment>
      }`,
  });

  let w = 1, h = 1;
  const cur = { tint: new THREE.Vector3(...DEFAULT.tint), sat: DEFAULT.sat, con: DEFAULT.con, bloom: DEFAULT.bloom, vig: DEFAULT.vig, exp: 1, pulse: 0 };
  const want = { ...cur, tint: cur.tint.clone() };
  let grade = DEFAULT, mood = MOODS.calm;
  const flash = new THREE.Vector4(0, 0, 0, 0);
  let flashT = -1e9;
  function aim() {
    want.tint.set(...grade.tint);
    want.sat = grade.sat + mood.sat; want.con = grade.con; want.bloom = grade.bloom; want.vig = grade.vig + mood.vig; want.exp = grade.exp || 1; want.pulse = mood.pulse;
  }
  function pass(mat, target) { quad.material = mat; renderer.setRenderTarget(target); renderer.render(qScene, cam); }

  return {
    enabled: true,
    setSize(cw, ch) {
      w = Math.max(1, cw); h = Math.max(1, ch);
      sceneRT.setSize(w, h);
      const sw = Math.max(1, Math.round(w / 4)), sh = Math.max(1, Math.round(h / 4));
      bA.setSize(sw, sh); bB.setSize(sw, sh);
      brightMat.uniforms.uTexel.value.set(1 / w, 1 / h);
    },
    /** Landschaft (Farbstimmung) */
    setGrade(id) { grade = GRADES[id] || DEFAULT; aim(); },
    /** Stimmung im Quiz: 'calm' | 'open' | 'reading' */
    setMood(m) { mood = MOODS[m] || MOODS.calm; aim(); },
    /** kurzer Farbblitz (Auflösung): 'gold' | 'red' | 'white' */
    flash(kind = 'gold') {
      const c = kind === 'red' ? [1, 0.18, 0.12] : kind === 'white' ? [1, 1, 1] : [1, 0.78, 0.32];
      flash.set(c[0], c[1], c[2], kind === 'red' ? 0.5 : 0.75); flashT = performance.now();
    },
    /** zusätzliche Stimmung durch Ereignisse (z. B. Nacht: weniger Sättigung) */
    render(scene, camera, dt = 1 / 60) {
      const f = Math.min(1, dt * 2.5);
      cur.tint.lerp(want.tint, f);
      for (const k of ['sat', 'con', 'bloom', 'vig', 'exp', 'pulse']) cur[k] += (want[k] - cur[k]) * f;
      const fa = flash.w * Math.max(0, 1 - (performance.now() - flashT) / 1100); // Echtzeit: auch bei wenigen Bildern nach ~1 s vorbei
      const u = compMat.uniforms;
      u.uTint.value.copy(cur.tint); u.uSat.value = cur.sat; u.uCon.value = cur.con; u.uBloom.value = cur.bloom; u.uVig.value = cur.vig; u.uExp.value = cur.exp; u.uPulse.value = cur.pulse;
      u.uFlash.value.set(flash.x, flash.y, flash.z, fa);
      const prev = renderer.getRenderTarget();
      renderer.setRenderTarget(sceneRT);
      renderer.render(scene, camera);
      brightMat.uniforms.tSrc.value = sceneRT.texture; pass(brightMat, bA);
      blurMat.uniforms.tSrc.value = bA.texture; blurMat.uniforms.uDir.value.set(1 / bA.width, 0); pass(blurMat, bB);
      blurMat.uniforms.tSrc.value = bB.texture; blurMat.uniforms.uDir.value.set(0, 1 / bA.height); pass(blurMat, bA);
      blurMat.uniforms.tSrc.value = bA.texture; blurMat.uniforms.uDir.value.set(2 / bA.width, 0); pass(blurMat, bB);
      blurMat.uniforms.tSrc.value = bB.texture; blurMat.uniforms.uDir.value.set(0, 2 / bA.height); pass(blurMat, bA);
      compMat.uniforms.tScene.value = sceneRT.texture; compMat.uniforms.tBloom.value = bA.texture;
      pass(compMat, prev);
    },
    /** Szene einmal in einen einzigen Bildpunkt zeichnen: lädt Texturen und Shader, kostet kaum Füllzeit */
    warm(scene, camera) {
      const prev = renderer.getRenderTarget();
      sceneRT.scissor.set(0, 0, 1, 1); sceneRT.scissorTest = true;
      try { renderer.setRenderTarget(sceneRT); renderer.render(scene, camera); }
      finally { sceneRT.scissorTest = false; sceneRT.scissor.set(0, 0, w, h); renderer.setRenderTarget(prev); }
    },
    /** nur zum Testen: Shader-Parameter ansehen/ändern */
    get debug() { return { comp: compMat.uniforms, bright: brightMat.uniforms, cur, want }; },
    dispose() { for (const t of [sceneRT, bA, bB]) t.dispose(); for (const m of [brightMat, blurMat, compMat]) m.dispose(); quad.geometry.dispose(); },
  };
}
