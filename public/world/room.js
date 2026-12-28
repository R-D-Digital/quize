import { addLandmarks } from './landmarks.js';
import { surf, surfaceUV, surfaceMaterial, grounded, groundMaterial, soil, SUNNY, ROCK, PLASTER, WOOD, STONE, BRICK, LEAF, PLAIN } from './surfaces.js';
import { foliageDetail, leafCards, boughs, frond, leafMaterial, grassTuft, grassMaterial, flower } from './foliage.js';
import { finishHall } from './finish.js';
import { createReaction } from './reaction.js';
import { addLife } from './life.js';
import { addVillage } from './village.js';
import { addCanyon, canyonWidth } from './canyon.js';
import { addTemple } from './temple.js';
import { market as addMarket } from './market.js';
import { courtyardPlan, castleWalls, galleryHeight, BOARD_LIFT as UP } from './castle.js';
import { pedestal, votingBases } from './pedestal.js';
import { buildCarry } from './carry.js';
import { blueprint, paintDeck, votingDeck, carrySpan, AVENUE_HALF, AVENUE_Z } from './blueprints.js';
/* QuizE 3D – Arena oder Abenteuer: Boden, Felswände, Tore, Säule mit Frage, Bildtafel,
   Pflanzen, Partikel, Himmel und Fernsicht. Alles prozedural und deterministisch (Seed = Raum-ID). */
import {
  THREE, rng, hashStr, fbm2, noise2, col, mixHex, jitterHex, canvas, dab, paintTile, texFrom, stoneTexture, gateTexture, woodTexture,
  scrollTexture, roundRect, paintCrest, parchment, goldFrame, roofTexture, fitText, answerSignTexture, answerSignRich, scaleSignTexture, scrollRich, needsRich, U, windify, skyMaterial, liquidMaterial, runeMaterial, portalMaterial,
  flameMaterial, FLAME_W, FLAME_H, particles, paintGeo, solidColor, jitter, puffNormals, merge, place, disposeDeep,
} from './gfx.js';
import { haloTex } from './hero.js';

export const A = 21;                         // Abstand Mitte → Wand (Platz für die Schild-Nischen neben den Toren)
export const R8 = A / Math.cos(Math.PI / 8); // Abstand Mitte → Ecke
export const GW = 4.2, GH = 5.6;             // Toröffnung
export const NICHE_X0 = 3.35, NICHE_W = 5.1;  // Schild-Nische rechts neben dem Tor (lokal, ab Tormitte)
const SIGN_W = 4.2, NICHE_H = 5.6;
const SPRING = GH - GW / 2;                   // Beginn des Bogens
export const PILLAR_R = 2.55;
export const RUNE_D = A - 3.7, RUNE_R = 2.35; // Runenkreis vor dem Tor – groß, damit man ihn am Handy leicht trifft
export const IMAGE_SIDE = 7;
export const QUESTION_SIDE = 1; // Standardposition gegenüber dem Bild
export const BASE_GATES = [0, 2, 4, 6];
/** Eingangstor im Süden: hier kommen die Figuren bei jeder Aufgabe herein – es trägt nie eine Antwort */
export const ENTRY_SIDE = 4;
/**
 * Seiten der Antworttore, im Uhrzeigersinn ab Westen (A links, …): West, Nord, Ost, dann die schrägen Wände
 * Südost, Südwest und (ohne Bild) Nordwest. Seite 4 bleibt der Eingang.
 */
export function optionSides(n, image = false) {
  if (n < 2 || n > maxGates(image)) return null;
  const order = { 2: [6, 2], 3: [6, 0, 2] }[n] || [6, 0, 2, 3, 5, 7].slice(0, n);
  return order.sort((a, b) => ((a + 2) % 8) - ((b + 2) % 8)); // im Uhrzeigersinn ab Westen: 6, 7, 0, 2, 3, 5
}
/** maximale Anzahl Antworttore (Eingang, Fragetafel und ggf. Bild brauchen je eine Wand) – wie worldRoom() in server.js */
export const maxGates = (image) => (image ? 5 : 6);
export const sideDir = (k) => { const a = (k * Math.PI) / 4; return new THREE.Vector3(Math.sin(a), 0, -Math.cos(a)); };
export const sideTan = (k) => { const a = (k * Math.PI) / 4; return new THREE.Vector3(Math.cos(a), 0, Math.sin(a)); };

// ---------------------------------------------------------------- Pflanzen & Felsen (Geometrien mit Vertex-Farben)
function rockGeo(r, pal, sx, sy, sz, seed) {
  let g = new THREE.IcosahedronGeometry(1, 1);
  jitter(g, 0.45, seed);
  place(g, 0, 0, 0, 0, r() * 6, 0, sx, sy, sz);
  g.computeVertexNormals();
  return paintGeo(g, pal.dark, pal.base, r, { perFace: 0.07 });
}
/** Fels mit Moos-/Schneekappe: oberes Drittel in Kappenfarbe */
function cappedRock(r, pal, x, y, z, sx, sy, sz, seed) {
  const g = rockGeo(r, pal, sx, sy, sz, seed);
  const pos = g.attributes.position, c = g.attributes.color, nor = g.attributes.normal;
  const top = col(pal.top);
  for (let i = 0; i < pos.count; i++) {
    const ny = nor.getY(i);
    if (ny > 0.55 && pos.getY(i) > sy * 0.1) {
      const k = Math.min(1, (ny - 0.55) * 3);
      c.setXYZ(i, c.getX(i) + (top.r - c.getX(i)) * k, c.getY(i) + (top.g - c.getY(i)) * k, c.getZ(i) + (top.b - c.getZ(i)) * k);
    }
  }
  return place(g, x, y, z);
}
function canopyBlob(r, rad, x, y, z, dark, light) {
  const g = new THREE.IcosahedronGeometry(rad, 1);
  jitter(g, rad * 0.35, r() * 100);
  place(g, x, y, z, 0, r() * 6, 0, 1, 0.85, 1);
  puffNormals(g, new THREE.Vector3(x, y - rad * 0.3, z));
  return surf(paintGeo(g, mixHex(dark, light, 0.08), mixHex(dark, light, 0.72), r, { perFace: 0.03, pow: 0.8 }), LEAF, true);
}
/** Krone: runder Kern, darauf Blattbüschel */
function crown(L, r, rad, x, y, z, dark, light, n) { L.push(canopyBlob(r, rad * 0.86, x, y, z, dark, light), leafCards(r, rad, x, y, z, dark, light, n)); }
function trunkGeo(r, h, rb, color) {
  const g = new THREE.CylinderGeometry(rb * 0.55, rb, h, 7, 3);
  jitter(g, rb * 0.25, r() * 50);
  place(g, 0, h / 2, 0);
  g.computeVertexNormals();
  return surf(paintGeo(g, mixHex(color, '#000', 0.35), color, r, { perFace: 0.05 }), WOOD, true);
}
const TREES = {
  broad(r, b, o = {}) {
    const h = r.range(3.2, 4.4);
    const L = [trunkGeo(r, h + 0.6, 0.42, b.trunk)];
    for (let i = 0; i < 3; i++) L.push(place(trunkGeo(r, 1.4, 0.16, b.trunk), 0, h * 0.7, 0, r.range(-0.9, 0.9), r() * 6, r.range(0.6, 1)));
    const n = r.int(5, 7);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2, d = i === 0 ? 0 : r.range(1.1, 1.8);
      crown(L, r, i === 0 ? 2.3 : r.range(1.4, 1.9), Math.cos(a) * d, h + 1.2 + r.range(-0.4, 0.9) + (i === 0 ? 0.9 : 0), Math.sin(a) * d, b.leaf[0], b.leaf[1], i === 0 ? 16 : 12);
    }
    // Obstbäume im Dorf
    if (o.fruit) for (let i = 0; i < 16; i++) { const a = r() * 6.28, d = r.range(1.9, 3); L.push(surf(solidColor(place(new THREE.IcosahedronGeometry(0.17, 1), Math.cos(a) * d, h + r.range(0.2, 2), Math.sin(a) * d), i % 3 ? '#e2453a' : '#ffb52e'), WOOD, true)); }
    return merge(L);
  },
  birch(r, b) {
    const h = r.range(4.5, 6);
    const t = trunkGeo(r, h + 0.5, 0.25, '#e8e2d6');
    const L = [t];
    for (let i = 0; i < 4; i++) L.push(place(surf(solidColor(new THREE.BoxGeometry(0.44, 0.07, 0.44), '#4a4240'), WOOD), 0, 0.8 + i * 1.1 + r() * 0.4, 0, 0, r() * 3, 0, 1, 1, 0.9));
    for (let i = 0; i < 5; i++) crown(L, r, r.range(1.0, 1.5), r.range(-0.9, 0.9), h + r.range(-0.6, 1.4), r.range(-0.9, 0.9), b.leaf[0], b.leaf[1], 11);
    return merge(L);
  },
  pine(r, b, o = {}) {
    const h = r.range(6, 8.5);
    const L = [trunkGeo(r, h * 0.5, 0.35, b.trunk)];
    const tiers = 4;
    for (let i = 0; i < tiers; i++) {
      const rad = 2.4 * (1 - i / (tiers + 0.6)), y = 1.6 + i * (h - 2) / tiers;
      let g = new THREE.ConeGeometry(rad * 0.8, 2.6, 9, 1);
      jitter(g, 0.25, r() * 40);
      place(g, 0, y + 1.3, 0, 0, r() * 6, 0);
      g.computeVertexNormals();
      g = paintGeo(g, b.leaf[0], b.leaf[1], r, { perFace: 0.05 });
      if (o.snow) { // Schnee auf den Ästen
        const pos = g.attributes.position, c = g.attributes.color, nor = g.attributes.normal;
        for (let k = 0; k < pos.count; k++) if (nor.getY(k) > 0.35 && r() < 0.85) c.setXYZ(k, 0.93, 0.96, 1);
      }
      L.push(surf(g, LEAF, true));
      L.push(boughs(r, rad * 0.12, rad * 1.12, y + 1.7, y - 0.05, 9 - i, b.leaf[0], b.leaf[1], o.snow ? 0.8 : 0), boughs(r, 0.05, rad * 0.8, y + 2.35, y + 0.95, 6, b.leaf[0], b.leaf[1], o.snow ? 0.9 : 0));
    }
    return merge(L);
  },
  palm(r, b) {
    const L = [];
    const h = r.range(4.5, 6.5), lean = r.range(0.15, 0.35);
    let x = 0, y = 0;
    for (let i = 0; i < 7; i++) {
      const seg = trunkGeo(r, h / 7 + 0.1, 0.3 - i * 0.02, b.trunk);
      place(seg, x, y, 0, 0, 0, -lean * (i / 7));
      L.push(seg);
      x += Math.sin(lean * (i / 7)) * (h / 7); y += Math.cos(lean * (i / 7)) * (h / 7);
    }
    for (let i = 0; i < 15; i++) { // zwei Kränze: außen lang und hängend, innen kurz und aufrecht
      const top = i > 8, a = i * 2.4 + r() * 0.3;
      L.push(frond(x, y + (top ? 0.25 : 0.1), 0, a, top ? r.range(1.9, 2.5) : r.range(3, 3.8), top ? 1.9 : 1.1, top ? 1.5 : r.range(2.3, 3.1), b.leaf[0], b.leaf[1]));
    }
    for (let i = 0; i < 3; i++) L.push(place(surf(solidColor(new THREE.SphereGeometry(0.22, 8, 6), '#7a4c2a'), WOOD, true), x + r.range(-0.25, 0.25), y - 0.2, r.range(-0.25, 0.25)));
    return merge(L);
  },
  cactus(r) {
    const c1 = '#4f8a3a', c2 = '#8fc25a';
    const h = r.range(2.2, 3.6);
    const L = [paintGeo(place(new THREE.CapsuleGeometry(0.42, h, 4, 9), 0, h / 2 + 0.2, 0), c1, c2, r)];
    for (const s of [-1, 1]) {
      if (r() < 0.25) continue;
      const y = r.range(1, h * 0.7), hh = r.range(0.8, 1.4);
      L.push(paintGeo(place(new THREE.CapsuleGeometry(0.26, 0.6, 4, 8), s * 0.65, y, 0, 0, 0, Math.PI / 2), c1, c2, r));
      L.push(paintGeo(place(new THREE.CapsuleGeometry(0.26, hh, 4, 8), s * 0.95, y + hh / 2, 0), c1, c2, r));
    }
    if (r() < 0.6) L.push(place(solidColor(new THREE.SphereGeometry(0.2, 8, 6), '#ff6a9a'), 0, h + 0.65, 0));
    return merge(L.map((g) => surf(g, PLAIN, true)));
  },
  dead(r, b) {
    const L = [trunkGeo(r, r.range(3, 5), 0.38, '#2a221e')];
    for (let i = 0; i < 5; i++) L.push(place(trunkGeo(r, r.range(1.2, 2.2), 0.14, '#2a221e'), 0, r.range(1.5, 3.6), 0, r.range(-1.1, 1.1), r() * 6, r.range(0.5, 1.2)));
    return merge(L);
  },
  spire(r, b) {
    const L = [];
    const n = r.int(2, 4);
    for (let i = 0; i < n; i++) {
      const h = r.range(3, 7);
      const g = new THREE.ConeGeometry(r.range(0.7, 1.3), h, 6, 3);
      jitter(g, 0.3, r() * 20);
      place(g, r.range(-1, 1), h / 2, r.range(-1, 1), r.range(-0.15, 0.15), r() * 6, r.range(-0.15, 0.15));
      g.computeVertexNormals();
      L.push(paintGeo(g, b.rock.dark, b.rock.top, r, { perFace: 0.08 }));
    }
    return merge(L);
  },
  bush(r, b) {
    const L = [];
    for (let i = 0; i < 4; i++) crown(L, r, r.range(0.6, 0.95), r.range(-0.7, 0.7), r.range(0.4, 0.8), r.range(-0.7, 0.7), b.leaf[0], b.leaf[1], 9);
    if (b.flowers) for (let i = 0; i < 6; i++) L.push(place(surf(solidColor(new THREE.IcosahedronGeometry(0.1, 1), r.pick(b.flowers)), WOOD, true), r.range(-0.9, 0.9), r.range(0.6, 1.3), r.range(-0.9, 0.9)));
    return merge(L);
  },
};
/** leuchtende Dinge (eigenes Material mit Eigenleuchten) */
const GLOWERS = {
  mushroom(r, b) {
    const L = [];
    const n = r.int(1, 3);
    for (let i = 0; i < n; i++) {
      const h = r.range(1.5, 4.2), rad = h * r.range(0.45, 0.6);
      const x = i ? r.range(-1.6, 1.6) : 0, z = i ? r.range(-1.6, 1.6) : 0;
      L.push(paintGeo(place(new THREE.CylinderGeometry(rad * 0.18, rad * 0.26, h, 8), x, h / 2, z, r.range(-0.1, 0.1), 0, r.range(-0.1, 0.1)), '#b9b49a', '#efe8d0', r));
      const capG = new THREE.SphereGeometry(rad, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2);
      place(capG, x, h - 0.1, z, 0, 0, 0, 1, 0.55, 1);
      const c = r() < 0.5 ? ['#3a2a8a', '#9a6aff'] : ['#1a6a6a', '#5affd8'];
      L.push(paintGeo(capG, c[0], c[1], r, { perFace: 0.03 }));
      for (let k = 0; k < 6; k++) {
        const a = r() * 6.28, d = r.range(0.2, 0.8) * rad;
        L.push(place(solidColor(new THREE.SphereGeometry(rad * 0.09, 6, 4), '#f4ffe8'), x + Math.cos(a) * d, h - 0.1 + Math.sqrt(Math.max(0, 1 - (d / rad) ** 2)) * rad * 0.55, z + Math.sin(a) * d, 0, 0, 0, 1, 0.5, 1));
      }
    }
    return merge(L);
  },
  crystal(r, b) {
    const L = [];
    const n = r.int(3, 6);
    const hue = r() < 0.5 ? ['#3a7aff', '#9af0ff'] : ['#a03aff', '#ffaaf0'];
    for (let i = 0; i < n; i++) {
      const h = r.range(1.2, i === 0 ? 5 : 3.2), w = h * 0.2;
      const g = new THREE.CylinderGeometry(0, w, h * 0.25, 6);
      place(g, 0, h * 0.875, 0);
      const s = new THREE.CylinderGeometry(w, w * 0.9, h * 0.75, 6);
      place(s, 0, h * 0.375, 0);
      const m = merge([g, s]);
      place(m, r.range(-1, 1), -0.2, r.range(-1, 1), r.range(-0.5, 0.5), r() * 6, r.range(-0.5, 0.5));
      m.computeVertexNormals();
      L.push(paintGeo(m, hue[0], hue[1], r, { perFace: 0.12 }));
    }
    return merge(L);
  },
  icecrystal(r) {
    return GLOWERS.crystal(r, null);
  },
};

// ---------------------------------------------------------------- Boden malen
function paintFloor(b, S, r, quality, gateSides, optBySide, plan, kinds) {
  const c = canvas(S);
  const ctx = c.getContext('2d');
  const px = (x) => (x / R8 * 0.5 + 0.5) * S;
  const sc = S / (2 * R8); // Pixel pro Welteinheit
  ctx.fillStyle = b.ground.base;
  ctx.fillRect(0, 0, S, S);
  const nd = quality === 'high' ? 1 : 0.6;
  // Maske: rot = Weg oder Pflaster (eigene Struktur), schwarz = Wiese
  const M = 512, mask = canvas(M), mx = mask.getContext('2d'), mk = M / S;
  mx.fillStyle = '#000'; mx.fillRect(0, 0, M, M);
  const road = (x, y, rx, ry, a, color, alpha) => { dab(ctx, x, y, rx, ry, a, color, alpha); dab(mx, x * mk, y * mk, rx * mk, ry * mk, a, '#f00', 0.55); };
  const plain = (draw) => { mx.save(); mx.translate(M / 2, M / 2); mx.scale(sc * mk, sc * mk); mx.fillStyle = '#00f'; mx.beginPath(); draw(mx); mx.closePath(); mx.fill(); mx.restore(); }; // blau = glatt, ohne Struktur (Wappen, Steg)
  for (let i = 0; i < 2600 * nd; i++) dab(ctx, r() * S, r() * S, (0.4 + r() * 1.6) * sc, (0.2 + r() * 0.6) * sc, r() * 3.14, r.pick(b.ground.dabs), 0.18 + r() * 0.22);
  // Pflaster in Markt, Burg und Tempel: zusammenhängende Flächen, dazwischen schaut die Wiese hervor
  if (kinds.paved) for (let i = 0; i < 5200 * nd; i++) {
    const x = r() * S, y = r() * S, wx = (x / S - 0.5) * 2 * R8, wz = (y / S - 0.5) * 2 * R8;
    if (fbm2(wx * 0.17 + 9, wz * 0.17 + 4) > 0.24 + kinds.paved * 0.42) continue;
    road(x, y, (0.5 + r() * 0.9) * sc, (0.4 + r() * 0.6) * sc, r() * 3, r.pick([b.stone.stone, mixHex(b.stone.stone, b.stone.light, 0.35), mixHex(b.stone.stone, b.path.base, 0.45), mixHex(b.stone.stone, b.stone.dark, 0.25)]), 0.42);
  }
  // Wege nur zu tatsächlichen Zielen. Die übrigen Tore der Arena bleiben Kulisse.
  const routes = plan.deck || plan.track ? [ENTRY_SIDE] : gateSides;
  // Wege von der Mitte zu den Toren
  for (const k of routes) {
    if (plan.court) continue;
    const d = sideDir(k);
    for (let s = 4; s < A + 1; s += 0.22) {
      const wob = Math.sin(s * 0.7 + k) * 0.5;
      const t = sideTan(k);
      const x = d.x * s + t.x * wob, z = d.z * s + t.z * wob;
      const w = 1.9 + Math.sin(s * 1.3 + k * 2) * 0.3;
      for (let j = 0; j < 4; j++) road(px(x + (r() - 0.5) * w * 1.6), px(z + (r() - 0.5) * w * 1.6), (0.5 + r() * 0.8) * sc, (0.3 + r() * 0.4) * sc, r() * 3, r.pick([b.path.base, ...b.path.dabs]), 0.5 + r() * 0.3);
    }
  }
  // Ausgetretene, weich auslaufende Wege um die Leuchte. Die beiden
  // Seitenarme schließen ohne Querfugen am Eingang und an der Skala an.
  const wear = rng(plan.seed ^ 6839);
  for (const [x,z,width] of plan.paths) {
    for (let j=0;j<5;j++) {
      road(px(x+wear.range(-width,width)),px(z+wear.range(-width,width)),
        wear.range(.48,1.08)*sc,wear.range(.27,.58)*sc,wear()*Math.PI,
        wear.pick(b.path.dabs),wear.range(.25,.55));
    }
  }
  const shade = ctx.createRadialGradient(S/2,S/2,2*sc,S/2,S/2,3.55*sc);
  shade.addColorStop(0,'rgba(39,20,16,.47)'); shade.addColorStop(1,'rgba(39,20,16,0)');
  ctx.fillStyle=shade; ctx.fillRect(0,0,S,S);
  if (plan.court && plan.sides.length && !plan.multi) {
    plain((c) => c.arc(0, 0, 2.5, 0, 7));
    ctx.save();
    ctx.translate(S/2,S/2);
    ctx.scale(sc,sc);
    for (const [radius,color] of [[2.55,b.stone.dark],[2.43,b.stone.light],[2.29,b.stone.stone],[1.84,b.stone.dark],[1.76,'#e2af55'],[1.66,b.stone.dark]]) {
      ctx.beginPath();
      for (let j=0;j<8;j++) {
        const a=(j+.5)*Math.PI/4;
        ctx.lineTo(Math.cos(a)*radius,Math.sin(a)*radius);
      }
      ctx.fillStyle=color; ctx.fill();
    }
    for(let i=0;i<12;i++){
      ctx.rotate(Math.PI/6);
      ctx.beginPath(); ctx.moveTo(-.18,.63); ctx.lineTo(0,1.51); ctx.lineTo(.18,.63);
      ctx.fillStyle='#edbf66'; ctx.fill();
    }
    ctx.beginPath(); ctx.arc(0,0,.54,0,Math.PI*2); ctx.fillStyle=b.accent; ctx.fill();
    ctx.restore();
  }
  // Schatten an den Wänden (Umgebungsverdeckung, gemalt)
  const g = ctx.createRadialGradient(S / 2, S / 2, A * 0.62 * sc, S / 2, S / 2, R8 * sc);
  g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,.42)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, S, S);
  // Lava-Risse
  let emissive = null;
  if (b.ground.cracks) {
    const e = canvas(S / 2);
    const ex = e.getContext('2d');
    ex.fillStyle = '#000'; ex.fillRect(0, 0, S / 2, S / 2);
    const cracks = canvas(S), ink = cracks.getContext("2d");
    for (const C2 of [ink, ex]) {
      const f = C2 === ink ? 1 : 0.5;
      const rr = rng(77);
      for (let i = 0; i < 18; i++) {
        let x = rr() * S, y = rr() * S, a = rr() * 6.28;
        C2.strokeStyle = C2 === ink ? '#ff7a2a' : '#ffb040';
        C2.lineWidth = (2 + rr() * 5) * f * S / 1024;
        C2.lineCap = 'round';
        C2.beginPath(); C2.moveTo(x * f, y * f);
        for (let k = 0; k < 9; k++) { a += (rr() - 0.5) * 1.2; x += Math.cos(a) * 40 * S / 1024; y += Math.sin(a) * 40 * S / 1024; C2.lineTo(x * f, y * f); }
        C2.stroke();
      }
      // Farbe und Leuchtkarte entlang derselben Konturen aussparen.
      C2.save(); C2.translate(S*f/2,S*f/2); C2.scale(sc*f,sc*f);
      if (C2 === ink) C2.globalCompositeOperation = 'destination-out';
      C2.strokeStyle = C2.fillStyle = '#000';
      C2.beginPath(); C2.arc(0,0,3.8,0,Math.PI*2); C2.fill();
      for (const k of optBySide.keys()) {
        const point = plan.court?.gates[k];
        C2.save(); C2.rotate(point ? Math.atan2(point.tx,-point.tz) : k*Math.PI/4);
        C2.lineWidth = 2.8;
        C2.beginPath(); C2.moveTo(0,-3); C2.lineTo(0,-RUNE_D); C2.stroke();
        C2.beginPath(); C2.arc(0,-RUNE_D,RUNE_R+.55,0,Math.PI*2); C2.fill();
        C2.restore();
      }
      if (plan.track) {
        C2.lineWidth = TRACK_W+1;
        C2.beginPath(); C2.arc(0,0,TRACK_R,Math.PI,2*Math.PI); C2.stroke();
      }
      if (plan.deck) {
        C2.beginPath();
        for (const sign of [-1,1]) for (let i=0;i<=96;i++)
          C2.lineTo(...plan.deck.point(sign*plan.deck.half*(2*i/96-1),sign*2.7));
        C2.closePath(); C2.fill();
      }
      C2.restore();
    }
    ctx.drawImage(cracks,0,0);
    emissive = texFrom(e, 1);
    emissive.wrapS = emissive.wrapT = THREE.ClampToEdgeWrapping;
  }
  if (plan.deck) {
    plain((c) => { for (const sign of [-1, 1]) for (let i = 0; i <= 96; i++) c.lineTo(...plan.deck.point(sign * plan.deck.half * (2 * i / 96 - 1), sign * 2.5)); });
    ctx.save(); ctx.translate(S/2,S/2); ctx.scale(sc,sc);
    paintDeck(ctx,plan.deck,rng(plan.seed ^ 498),b.id);
    ctx.restore();
  }
  const t = texFrom(c, 1);
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  t.anisotropy = 8;
  const m = texFrom(mask, 1, false);
  m.wrapS = m.wrapT = THREE.ClampToEdgeWrapping;
  return { map: t, emissive, mask: m };
}

/** gemalte Bergketten am Horizont (kachelbar rundherum) */
function mountainTexture(b, r) {
  const W = 2048, H = 512;
  const c = canvas(W, H);
  const ctx = c.getContext('2d');
  const layers = b.mountains;
  layers.forEach((mc, li) => {
    const base = H * (0.42 + li * 0.17), amp = H * (0.3 - li * 0.06);
    const f1 = 2 + li * 2, f2 = 5 + li * 3, ph = r() * 10;
    const hAt = (x) => {
      const u = (x / W) * Math.PI * 2;
      return base - amp * (0.55 * Math.abs(Math.sin(u * f1 / 2 + ph)) + 0.3 * Math.sin(u * f2 + ph * 2) * 0.5 + 0.25 * Math.abs(Math.sin(u * (f2 + 3) + ph)));
    };
    const fill = mixHex(mc, b.fog[0], 0.35 - li * 0.12);
    ctx.fillStyle = fill;
    ctx.beginPath(); ctx.moveTo(0, H);
    for (let x = 0; x <= W; x += 8) ctx.lineTo(x, hAt(x));
    ctx.lineTo(W, H); ctx.closePath(); ctx.fill();
    // Licht-/Schattenpinsel
    for (let i = 0; i < 260; i++) {
      const x = r() * W, y = hAt(x) + r() * (H - hAt(x));
      dab(ctx, x, y, 10 + r() * 30, 4 + r() * 10, -0.6 + r() * 0.3, r() < 0.5 ? mixHex(fill, '#ffffff', 0.18) : mixHex(fill, '#000000', 0.18), 0.25);
    }
    if (b.snowcaps && li < 2) {
      for (let x = 0; x < W; x += 6) { const y = hAt(x); if (y < base - amp * 0.45) { ctx.fillStyle = 'rgba(245,250,255,.85)'; ctx.fillRect(x, y, 7, (base - amp * 0.45 - y) * 0.6 + 4); } }
    }
  });
  // Dunst unten
  const g = ctx.createLinearGradient(0, H * 0.55, 0, H);
  g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, b.fog[0]);
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  const t = texFrom(c, 1);
  t.wrapT = THREE.ClampToEdgeWrapping;
  t.repeat.set(2, 1);
  return t;
}

/** Tuchbanner in der Antwortfarbe: Goldborte, Wappen, eingeschnittenes Ende */
function bannerTexture(color, letter) {
  const c = canvas(192, 512);
  const ctx = c.getContext('2d');
  const cloth = () => { ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(192, 0); ctx.lineTo(192, 440); ctx.lineTo(96, 510); ctx.lineTo(0, 440); ctx.closePath(); };
  cloth(); ctx.save(); ctx.clip();
  const g = ctx.createLinearGradient(0, 0, 0, 512);
  g.addColorStop(0, mixHex(color, '#120618', 0.35)); g.addColorStop(0.25, color); g.addColorStop(1, mixHex(color, '#120618', 0.45));
  ctx.fillStyle = g; ctx.fillRect(0, 0, 192, 512);
  // gemalte Falten
  for (const [x, w, a] of [[24, 26, 0.2], [82, 20, 0.14], [140, 30, 0.18]]) { ctx.fillStyle = `rgba(255,240,215,${a})`; ctx.fillRect(x, 0, w, 512); ctx.fillStyle = `rgba(20,6,30,${a})`; ctx.fillRect(x + w, 0, w * 0.7, 512); }
  for (const [lw, k] of [[34, '#3a1a0c'], [26, '#e9ab3a'], [8, '#ffe9a0']]) { cloth(); ctx.lineWidth = lw; ctx.strokeStyle = k; ctx.stroke(); }
  ctx.fillStyle = '#3a1a0c'; ctx.fillRect(0, 0, 192, 34); ctx.fillStyle = '#e9ab3a'; ctx.fillRect(0, 4, 192, 22); ctx.fillStyle = '#ffe9a0'; ctx.fillRect(0, 6, 192, 6);
  ctx.restore();
  if (letter) {
    ctx.font = '900 128px "Trebuchet MS", system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
    ctx.lineWidth = 20; ctx.strokeStyle = '#3a1a0c'; ctx.strokeText(letter, 96, 226); ctx.fillStyle = '#ffe39a'; ctx.fillText(letter, 96, 226);
  }
  const t = texFrom(c, 1);
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  return t;
}
/** Flügel eines Schmetterlings (rechte Seite, vorn oben): heller Grund, dunkler Rand, Punkte – die Farbe kommt vom Material */
let WING = null;
function wingTexture() {
  if (WING) return WING;
  const c = canvas(96, 128), x = c.getContext('2d');
  const shape = (k) => { x.beginPath(); x.moveTo(0, 62); x.bezierCurveTo(10, 14 + k, 62, -6 + k, 92 - k, 14 + k); x.bezierCurveTo(96 - k, 44, 60, 66, 40 - k * 0.3, 70); x.bezierCurveTo(78 - k, 76, 80 - k, 118 - k, 44, 124 - k); x.bezierCurveTo(18, 122 - k, 4, 92, 0, 70); x.closePath(); };
  shape(0); x.fillStyle = '#3a2c3c'; x.fill();
  shape(11); const g = x.createRadialGradient(4, 64, 6, 4, 64, 92); g.addColorStop(0, '#8c8088'); g.addColorStop(0.35, '#ffffff'); g.addColorStop(1, '#d8d0d4'); x.fillStyle = g; x.fill();
  x.strokeStyle = 'rgba(58,44,60,.5)'; x.lineWidth = 2; for (const [px, py] of [[74, 24], [56, 44], [66, 92], [40, 112]]) { x.beginPath(); x.moveTo(2, 66); x.lineTo(px, py); x.stroke(); }
  x.fillStyle = '#ffffff'; for (const [px, py] of [[84, 20], [78, 34], [66, 48], [68, 84], [68, 100], [54, 114]]) { x.beginPath(); x.arc(px, py, 3.4, 0, 7); x.fill(); }
  WING = texFrom(c, 1); WING.userData.shared = true;
  return WING;
}
/** Wappen über dem Torbogen als Textur */
function crestTexture(color, letter) {
  const c = canvas(256, 288);
  paintCrest(c.getContext('2d'), 128, 144, 138, color, letter);
  const t = texFrom(c, 1);
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  return t;
}

// ---------------------------------------------------------------- Tor
/** Ergebniswand hinter einem Antworttor: wächst bei der Auflösung aus dem Boden, grün (✓ Richtig) oder rot (✗ Falsch) */
const VERDICT_Z = -2.55; // lokal hinter dem Tor: knapp hinter den geöffneten Flügeln
const verdictTex = new Map();
const VERDICT_W = GW + 2.4, VERDICT_H = 8.4; // deckt den ganzen Gang ab (auch über den Torbogen hinweg)
function verdictTexture(ok) {
  if (verdictTex.has(ok)) return verdictTex.get(ok);
  const c = document.createElement('canvas');
  c.width = 512; c.height = Math.round(512 * VERDICT_H / VERDICT_W);
  const x = c.getContext('2d');
  const px = c.height / VERDICT_H; // Pixel je Meter
  const yAt = (m) => c.height - m * px; // Höhe über dem Boden → Canvas-y
  // Magische Schranke: leuchtet im Torbogen kräftig und läuft darüber in Lichtstrahlen aus
  const pal = ok ? ['#0b5a2c', '#1fa850', '#9dffb0'] : ['#6d0f14', '#d3302a', '#ffb39a'];
  const cx = c.width / 2, r0 = rng(ok ? 21 : 22), gate = yAt(GH + 0.5);
  const gr = x.createRadialGradient(cx, yAt(3), 10, cx, yAt(3), c.height * 0.62);
  gr.addColorStop(0, pal[1]); gr.addColorStop(0.55, mixHex(pal[0], pal[1], 0.45)); gr.addColorStop(1, pal[0]);
  x.fillStyle = gr; x.fillRect(0, 0, c.width, c.height);
  // gemalte Wirbel um die Mitte
  x.lineCap = 'round';
  for (let i = 0; i < 90; i++) {
    const rad = 60 + r0() * c.height * 0.55, a = r0() * 6.28, len = 0.25 + r0() * 0.7;
    x.beginPath(); x.ellipse(cx, yAt(3), rad * 0.72, rad, 0, a, a + len);
    x.lineWidth = 3 + r0() * 15; x.globalAlpha = 0.1 + r0() * 0.2; x.strokeStyle = r0() < 0.6 ? pal[2] : pal[0]; x.stroke();
  }
  x.globalAlpha = 1;
  x.globalCompositeOperation = 'destination-out';
  for (let k = 0; k < c.width; k += 16) { const g2 = x.createLinearGradient(0, gate * (0.15 + r0() * 0.6), 0, gate); g2.addColorStop(0, 'rgba(0,0,0,1)'); g2.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = g2; x.fillRect(k, 0, 16, gate); }
  x.globalCompositeOperation = 'source-over';
  // Goldenes Medaillon mit ✓/✗ und das Wort im sichtbaren Teil (Toröffnung bis ~5,6 m)
  const sy = yAt(3.75), R = 1.32 * px, r = 0.7 * px;
  for (const [k, f] of [[1.08, '#25110a'], [1, '#f0b33e'], [0.9, '#8a4a14'], [0.85, pal[0]], [0.8, pal[1]]]) { x.beginPath(); x.arc(cx, sy, R * k, 0, 7); x.fillStyle = f; x.fill(); }
  x.beginPath(); x.arc(cx, sy, R * 0.955, 2.5, 5.2); x.lineWidth = 6; x.strokeStyle = '#fff3bd'; x.stroke();
  x.lineCap = x.lineJoin = 'round';
  for (const [lw, k] of [[0.46, '#25110a'], [0.3, '#fffaf0']]) {
    x.lineWidth = lw * px; x.strokeStyle = k; x.beginPath();
    if (ok) { x.moveTo(cx - r * 0.85, sy + r * 0.05); x.lineTo(cx - r * 0.2, sy + r * 0.7); x.lineTo(cx + r * 0.9, sy - r * 0.65); }
    else { x.moveTo(cx - r * 0.7, sy - r * 0.7); x.lineTo(cx + r * 0.7, sy + r * 0.7); x.moveTo(cx + r * 0.7, sy - r * 0.7); x.lineTo(cx - r * 0.7, sy + r * 0.7); }
    x.stroke();
  }
  x.textAlign = 'center'; x.textBaseline = 'middle';
  x.font = `900 ${Math.round(0.74 * px)}px "Palatino Linotype", Palatino, Georgia, serif`;
  const word = ok ? 'RICHTIG' : 'FALSCH';
  x.lineWidth = 0.2 * px; x.strokeStyle = '#25110a'; x.strokeText(word, cx, yAt(1.6), GW * px * 0.9);
  x.fillStyle = '#ffe9a8'; x.fillText(word, cx, yAt(1.6), GW * px * 0.9);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  verdictTex.set(ok, t);
  return t;
}
/** Abzeichen ✓/✗ im farbigen Kreis (Beamer: von oben gut zu sehen) */
const verdictBadge = new Map();
function verdictBadgeTexture(ok) {
  if (verdictBadge.has(ok)) return verdictBadge.get(ok);
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const x = c.getContext('2d');
  x.beginPath(); x.arc(128, 128, 118, 0, Math.PI * 2);
  x.fillStyle = ok ? '#1fae5e' : '#d8362c'; x.fill();
  x.lineWidth = 20; x.strokeStyle = '#25110a'; x.stroke(); x.lineWidth = 12; x.strokeStyle = '#f0b33e'; x.stroke();
  x.strokeStyle = '#ffffff'; x.lineWidth = 30; x.lineCap = 'round'; x.lineJoin = 'round';
  x.beginPath();
  if (ok) { x.moveTo(70, 132); x.lineTo(112, 174); x.lineTo(188, 88); } else { x.moveTo(84, 84); x.lineTo(172, 172); x.moveTo(172, 84); x.lineTo(84, 172); }
  x.stroke();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  verdictBadge.set(ok, t);
  return t;
}
function buildVerdictWall(host = false) {
  const group = new THREE.Group();
  group.visible = false;
  const geo = new THREE.PlaneGeometry(VERDICT_W, VERDICT_H);
  geo.translate(0, VERDICT_H / 2, 0); // wächst vom Boden nach oben
  const mat = new THREE.MeshBasicMaterial({ map: verdictTexture(true), fog: false, transparent: true });
  mat.toneMapped = false;
  const wall = new THREE.Mesh(geo, mat);
  wall.position.set(0, 0, VERDICT_Z);
  group.add(wall);
  // leuchtender Boden zwischen Tor und Wand (der Beamer schaut von oben)
  const fl = new THREE.Mesh(new THREE.PlaneGeometry(GW, -VERDICT_Z - 0.6), new THREE.MeshBasicMaterial({ color: '#2fd27a', transparent: true, opacity: 0.7, depthWrite: false, fog: false }));
  fl.material.toneMapped = false;
  fl.rotation.x = -Math.PI / 2;
  fl.position.set(0, 0.08, (VERDICT_Z - 0.6) / 2);
  group.add(fl);
  // Beamer (schaut steil von oben): Gang hinter der Wand leuchtet mit, darüber ein großes ✓/✗
  let hall = null, badge = null;
  if (host) {
    hall = new THREE.Mesh(new THREE.PlaneGeometry(GW + 0.4, CL - 1.5), new THREE.MeshBasicMaterial({ color: '#2fd27a', transparent: true, opacity: 0.6, depthWrite: false, fog: false }));
    hall.material.toneMapped = false;
    hall.rotation.x = -Math.PI / 2;
    hall.position.set(0, 0.1, VERDICT_Z - (CL - 1.5) / 2 - 0.2);
    group.add(hall);
    badge = new THREE.Sprite(new THREE.SpriteMaterial({ map: verdictBadgeTexture(true), transparent: true, depthTest: false, fog: false }));
    badge.material.toneMapped = false;
    badge.renderOrder = 8;
    badge.position.set(0, 1, VERDICT_Z - 3.6); // knapp hinter der Wand, flach – rückt so von oben näher an den Raum
    group.add(badge);
  }
  let want = null, u = 0, fin = false, fu = 0;
  return {
    group, badge,
    /** Abschlussfahrt: das große ✓/✗ der Draufsicht ausblenden */
    setFinale(v) { fin = !!v; },
    set(v) {
      want = v == null ? null : !!v;
      if (want == null) return;
      mat.map = verdictTexture(want); mat.needsUpdate = true;
      fl.material.color.set(want ? '#2fd27a' : '#ff4a3a');
      if (hall) hall.material.color.set(want ? '#2fd27a' : '#ff4a3a');
      if (badge) { badge.material.map = verdictBadgeTexture(want); badge.material.needsUpdate = true; }
    },
    update(dt, t) {
      u += ((want == null ? 0 : 1) - u) * Math.min(1, dt * 7);
      if (want == null && u < 0.01) u = 0;
      group.visible = u > 0.01;
      if (!group.visible) return;
      wall.scale.y = Math.max(0.01, u);
      fl.material.opacity = 0.55 * u + Math.sin(t * 4) * 0.12 * u;
      if (hall) hall.material.opacity = 0.5 * u + Math.sin(t * 4) * 0.1 * u;
      if (badge) {
        fu += ((fin ? 1 : 0) - fu) * Math.min(1, dt * 4);
        // Abschlussfahrt: ausblenden – die Wand im offenen Tor zeigt selbst „✓ Richtig“ (genau ein Haken im Bild)
        const sc = 6.5 * u * (1 - fu) * (1 + Math.sin(t * 3) * 0.04);
        badge.scale.set(Math.max(0.001, sc), Math.max(0.001, sc), 1);
        badge.visible = sc > 0.05;
      }
    },
  };
}

// Eine vollständige Steinfläche je Quader, mit Rand gegen Überblenden im Atlas.
function ashlar(geo, variant, tint = '#ffffff') {
  const uv = geo.attributes.uv;
  for (let i = 0; i < uv.count; i++) {
    uv.setXY(i, (variant & 1) * 0.5 + 0.006 + uv.getX(i) * 0.488,
      (variant & 2) * 0.25 + 0.006 + uv.getY(i) * 0.488);
  }
  return solidColor(geo, tint);
}

function masonry(list, w, h, depth, x, y, z, nx, ny, tint) {
  const dx = w / nx, dy = h / ny;
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const block = new THREE.BoxGeometry(dx, dy, depth);
    block.translate(x - w / 2 + dx * (i + 0.5), y - h / 2 + dy * (j + 0.5), z);
    list.push(ashlar(block, list.length, tint));
  }
}

/**
 * Tor oder Bogen vor der Kamera durchscheinend machen – als eine Fläche: Erst wird nur die Tiefe gezeichnet, dann die Farbe.
 * Sonst scheinen Rückseiten, Türen und Mauern übereinander durch. Ganz zum Schluss gezeichnet (nach Runen und Schildern).
 */
let ghostDepth = null;
function createGhost(group) {
  let on = false, shells = [];
  return {
    get on() { return on; },
    set(v, solid, soft = []) {
      if (v === on) return;
      on = v;
      for (const m of [...solid, ...soft]) {
        m.userData.own ??= { transparent: m.transparent, depthWrite: m.depthWrite };
        const tr = v || m.userData.own.transparent;
        if (m.transparent !== tr) { m.transparent = tr; m.needsUpdate = true; }
        m.depthWrite = !v && m.userData.own.depthWrite;
      }
      for (const s of shells) s.removeFromParent();
      shells = [];
      if (v && (!ghostDepth || ghostDepth.userData.gone)) {
        ghostDepth = new THREE.MeshBasicMaterial({ colorWrite: false, transparent: true, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 2 });
        const m = ghostDepth;
        m.addEventListener('dispose', () => { m.userData.gone = true; });
      }
      const list = [];
      group.traverse((o) => { if (o.isMesh && (solid.includes(o.material) || soft.includes(o.material))) list.push(o); });
      for (const o of list) {
        o.userData.order ??= o.renderOrder;
        o.renderOrder = v ? 31 : o.userData.order;
        if (!v || !solid.includes(o.material)) continue;
        const s = new THREE.Mesh(o.geometry, ghostDepth);
        s.renderOrder = 30;
        o.add(s); shells.push(s);
      }
    },
  };
}

function buildGate(k, b, opt, stoneMat0, woodMat0, quality, r, host = false, life = { alive: true }, mountPoint = null) {
  const g = new THREE.Group();
  const stoneMat = grounded(stoneMat0.clone()), woodMat = woodMat0.clone(); // je Tor eigenes Material (zum Ausblenden vor der Kamera)
  const fadeMats = [];
  const side = mountPoint?.side ?? k;
  const d = sideDir(side);
  if (mountPoint) g.position.set(mountPoint.x,0,mountPoint.z);
  else g.position.copy(d).multiplyScalar(A);
  g.rotation.y = Math.atan2(-d.x, -d.z); // lokale +z zeigt zur Raummitte
  const ri = GW / 2, ro = ri + 1.15, depth = 1.5;
  // Steine: Pfeiler, Bogen, Sockel, Gesims
  const L = [];
  for (const s of [-1, 1]) {
    const x = s * (ri + ro) / 2;
    masonry(L, ro - ri, SPRING - 0.9, depth, x, SPRING / 2 + 0.15, 0, 1, 3);
    masonry(L, ro - ri + 0.4, 0.6, depth + 0.4, x, 0.3, 0, 1, 1, '#c6bfd1');
    masonry(L, ro - ri + 0.3, 0.35, depth + 0.3, x, SPRING - 0.125, 0, 1, 1);
  }
  const n = 9;
  for (let i = 0; i < n; i++) {
    const a = Math.PI - ((i + 0.5) / n) * Math.PI;
    const key = i === (n - 1) / 2;
    // Radiale Fugen. Die geraden Innenkanten liegen tangential an der Öffnung.
    const big = !key && i % 2 === 1; // jeder zweite Bogenstein steht vor
    const geo = new THREE.BoxGeometry(1, 1, depth + (key ? 0.42 : big ? 0.26 : 0));
    const p = geo.attributes.position;
    for (let j = 0; j < p.count; j++) {
      const radius = p.getY(j) > 0 ? ro + (key ? 0.36 : big ? 0.16 : 0) : ri - (key ? 0.13 : 0);
      p.setXY(j, Math.sign(p.getX(j)) * radius * Math.tan(Math.PI / (2 * n)), radius);
    }
    geo.computeVertexNormals();
    geo.rotateZ(a - Math.PI / 2).translate(0, SPRING, 0);
    L.push(ashlar(geo, i + k, key ? '#ffebc1' : i % 2 ? '#ddd9ed' : '#ffffff'));
  }
  // Ausladender Fuß, Türmchen auf Kragsteinen (die Dächer folgen in der Antwortfarbe)
  const TX = ro - 0.12, TZ = 0.32, TOP = SPRING + 2.75;
  for (const s of [-1, 1]) {
    const foot = new THREE.BoxGeometry(ro - ri + 0.3, 1.25, depth + 0.35), fp = foot.attributes.position;
    for (let j = 0; j < fp.count; j++) if (fp.getY(j) < 0) fp.setXYZ(j, fp.getX(j) * 1.14, fp.getY(j), fp.getZ(j) * 1.24);
    foot.computeVertexNormals();
    L.push(ashlar(foot.translate(s * (ri + ro) / 2, 0.62, 0), s + 2, '#e6dfe9'));
    const oct = (top, base, h, y, v, tint) => L.push(ashlar(new THREE.CylinderGeometry(top, base, h, 8).rotateY(Math.PI / 8).translate(s * TX, y, TZ), v, tint));
    oct(0.62, 0.2, 0.85, SPRING + 0.72, 1);
    oct(0.56, 0.56, 1.3, SPRING + 1.78, 2, '#efe8ee');
    oct(0.74, 0.6, 0.3, TOP - 0.17, 3, '#fff0d2');
  }
  const yCrest = SPRING + ro + 0.12, yGem = yCrest + 1.62;
  const stone = new THREE.Mesh(merge(L), stoneMat);
  stone.castShadow = stone.receiveShadow = true;
  g.add(stone);
  // Goldkanten am Bogen und an den Türmchen, Dächer in der Antwortfarbe
  const roofCol = opt ? opt.color : mixHex(b.stone.dark, '#3d5f9a', 0.5);
  const gold = [], roofs = [];
  const brass = (geo) => gold.push(paintGeo(geo, '#a8641c', '#ffd873', r, { perFace: 0.04 }));
  for (const [rad, z, tube] of [[ri + 0.09, depth / 2 + 0.03, 0.085], [ro + 0.06, depth / 2 + 0.02, 0.07]]) brass(place(new THREE.TorusGeometry(rad, tube, 5, quality === 'high' ? 26 : 18, Math.PI), 0, SPRING, z));
  for (const s of [-1, 1]) {
    brass(place(new THREE.BoxGeometry(ro - ri + 0.42, 0.13, depth + 0.42), s * (ri + ro) / 2, SPRING + 0.1, 0));
    brass(place(new THREE.CylinderGeometry(0.78, 0.78, 0.1, 8), s * TX, TOP + 0.02, TZ, 0, Math.PI / 8));
    // geschweiftes Spitzdach: unten weit, oben schlank
    for (const [t0, b0, h, y] of [[0.52, 0.98, 0.55, TOP + 0.33], [0.05, 0.52, 1.5, TOP + 1.35]]) {
      const cone = new THREE.CylinderGeometry(t0, b0, h, 8, 1).rotateY(Math.PI / 8), uv = cone.attributes.uv;
      for (let j = 0; j < uv.count; j++) uv.setXY(j, uv.getX(j) * 3, uv.getY(j) * h * 0.8);
      roofs.push(paintGeo(place(cone, s * TX, y, TZ), mixHex(roofCol, '#1a0a26', 0.3), mixHex(roofCol, '#ffffff', 0.12), r, { perFace: 0.03 }));
    }
    brass(place(new THREE.SphereGeometry(0.15, 8, 6), s * TX, TOP + 2.16, TZ));
    brass(place(new THREE.ConeGeometry(0.07, 0.5, 6), s * TX, TOP + 2.5, TZ));
  }
  // Goldfassung des Wappens
  for (const s of [-1, 1]) brass(place(new THREE.ConeGeometry(0.2, 1.15, 5), s * 0.98, yCrest + 0.42, depth / 2 + 0.24, 0, 0, -s * 0.95, 1, 1, 0.5));
  const goldMat = new THREE.MeshLambertMaterial({ vertexColors: true, emissive: '#7a4310', emissiveIntensity: 0.35 });
  const roofMat = new THREE.MeshLambertMaterial({ vertexColors: true, map: roofTexture(), emissive: opt ? opt.color : '#000000', emissiveIntensity: 0.16 });
  const crestMat = new THREE.MeshBasicMaterial({ map: crestTexture(roofCol, opt ? opt.letter : ''), transparent: true, alphaTest: 0.3, side: THREE.DoubleSide });
  const trim = new THREE.Mesh(merge(gold), goldMat), caps = new THREE.Mesh(merge(roofs), roofMat);
  caps.castShadow = true;
  const crest = new THREE.Mesh(new THREE.PlaneGeometry(1.95, 2.2), crestMat);
  crest.position.set(0, yCrest, depth / 2 + 0.42);
  crest.rotation.x = -0.22; // leicht nach oben geneigt: Die Kamera schaut von schräg oben
  g.add(trim, caps, crest);
  // Torflügel (öffnen nach außen)
  const leaves = [];
  for (const s of [-1, 1]) {
    const pivot = new THREE.Group();
    pivot.position.set(s * ri, 0, -0.35);
    const LL = [];
    const door = new THREE.BoxGeometry(ri - 0.018, GH + 0.09, 0.22);
    const uv = door.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setX(i, 0.026 + uv.getX(i) * 0.97);
    LL.push(solidColor(door.translate(-s * ri / 2, GH / 2 + 0.045, 0), '#ffffff'));
    function metal(geo, color) {
      const uv = geo.attributes.uv;
      for (let i = 0; i < uv.count; i++) uv.setXY(i, 0.012, 0.988);
      LL.push(solidColor(geo, color));
    }
    for (const y of [0.9, GH * 0.5, GH - 1.1]) {
      metal(new THREE.BoxGeometry(ri * 0.98, 0.23, 0.3).translate(-s * ri / 2, y, 0), '#384054');
      metal(new THREE.BoxGeometry(ri * 0.98, 0.036, 0.32).translate(-s * ri / 2, y + 0.096, 0), '#ad9062');
      for (const xx of [0.29, ri - 0.29]) metal(new THREE.IcosahedronGeometry(0.092).translate(-s * xx, y, 0.16), '#efbd6c');
    }
    const hx = -s * (ri - 0.45);
    metal(new THREE.OctahedronGeometry(0.194).scale(1, 1.3, 0.46).translate(hx, GH * 0.45, 0.15), '#ac6931');
    metal(new THREE.TorusGeometry(0.222, 0.056, 5, 12).translate(hx, GH * 0.41, 0.23), '#ffbf52');
    const m = new THREE.Mesh(merge(LL), woodMat);
    m.castShadow = true;
    pivot.add(m);
    g.add(pivot);
    leaves.push({ pivot, s });
  }
  // Auflösung: direkt hinter den Flügeln (dort, wo sie geöffnet anliegen) wächst eine Wand – grün = richtig,
  // rot = falsch. Vorher ist sie nicht da (auch nicht von oben zu sehen); erst dann öffnen sich die Flügel.
  const verdict = opt ? buildVerdictWall(host) : null;
  if (verdict) g.add(verdict.group);
  // Schwebender Edelstein über dem Wappen
  const gemMat = new THREE.MeshBasicMaterial({ color: opt ? opt.color : '#3a3a44' });
  const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.42, 0), gemMat);
  gem.position.set(0, yGem, depth / 2 + 0.2);
  gem.scale.set(0.8, 1.15, 0.8);
  gem.visible = !!opt;
  g.add(gem);
  let gemHalo = null;
  if (opt) {
    gemHalo = new THREE.Sprite(new THREE.SpriteMaterial({ map: haloTex(), color: opt.color, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
    gemHalo.scale.set(2.4, 2.4, 1);
    gem.add(gemHalo);
  }
  // Banner an den Pfeilern
  const bannerMat = windify(new THREE.MeshLambertMaterial({ map: bannerTexture(opt ? opt.color : roofCol, opt ? opt.letter : null), side: THREE.DoubleSide, transparent: true, alphaTest: 0.5 }), 0.18, -0.6);
  fadeMats.push(stoneMat, woodMat, goldMat, roofMat, bannerMat, crestMat);
  for (const s of [-1, 1]) {
    const bg = new THREE.PlaneGeometry(1.02, 2.72, 1, 6);
    place(bg, 0, -1.36, 0); // oben aufgehängt
    const bm = new THREE.Mesh(bg, bannerMat);
    bm.position.set(s * (ri + (ro - ri) / 2), SPRING - 0.02, depth / 2 + 0.24);
    g.add(bm);
  }
  // Feuerschalen
  const flames = [];
  const bowlMat = stoneMat;
  for (const s of [-1, 1]) {
    const x = s * (ri + 0.55), z = depth / 2 + 1.0;
    const bowl = new THREE.Mesh(merge([
      ashlar(place(new THREE.CylinderGeometry(0.28, 0.4, 1.3, 8), x, 0.65, z), 0),
      ashlar(place(new THREE.CylinderGeometry(0.62, 0.3, 0.45, 10), x, 1.5, z), 3, '#b39b86'),
    ]), bowlMat);
    bowl.castShadow = true;
    g.add(bowl);
    const fm = flameMaterial(b.torch[0], b.torch[1]);
    const f1 = new THREE.Mesh(new THREE.PlaneGeometry(FLAME_W, FLAME_H), fm);
    f1.position.set(x, 2.45, z);
    f1.frustumCulled = false; // dreht sich erst auf der Grafikkarte zur Kamera
    g.add(f1);
    flames.push(f1);
  }
  let light = null;
  if (quality === 'high' && opt) {
    light = new THREE.PointLight(b.torch[1], 6, 11, 1.6);
    light.position.set(0, 2.6, depth / 2 + 1.4);
    g.add(light);
  }
  // Runenkreis + Schild
  let rune = null, plaque = null;
  const signMats = [], ghost = createGhost(g);
  if (opt) {
    rune = new THREE.Mesh(new THREE.PlaneGeometry(RUNE_R * 2.2, RUNE_R * 2.2), runeMaterial(opt.color));
    rune.rotation.x = -Math.PI / 2;
    rune.position.set(0, 0.05, A - RUNE_D);
    rune.renderOrder = 3;
    g.add(rune);
    if (host) {
      const pt = answerSignTexture(opt, b.sign, true);
      plaque = new THREE.Sprite(new THREE.SpriteMaterial({ map: pt, transparent: true, depthWrite: false, depthTest: false, fog: false }));
      plaque.material.toneMapped = false;
      const fitSprite = (tx) => { const h = 5.8; plaque.scale.set(h * tx.userData.aspect, h, 1); plaque.userData.base = plaque.scale.clone(); }; // Beamer schaut von weit oben
      fitSprite(pt);
      plaque.position.set(0, 3.6, 1.4);
      plaque.renderOrder = 6;
      g.add(plaque);
      answerSignRich(opt, b.sign, true).then((tx) => {
        if (!tx) return;
        if (!life.alive) { tx.dispose(); return; }
        plaque.material.map.dispose(); plaque.material.map = tx; plaque.material.needsUpdate = true; fitSprite(tx);
      }).catch((e) => console.warn(e));
    }
  }
  // Schild-Nische rechts neben dem Tor – flach in der Wand, im Stil der Landschaft
  {
    const niche = buildNiche(b, stoneMat, r, quality);
    if (mountPoint?.left) niche.group.position.x *= -1;
    g.add(niche.group);
    for (const m of niche.mats) signMats.push(m);
    if (opt) {
      let board = null;
      const mount = (tx) => {
        if (board) { niche.holder.remove(board.group); disposeDeep(board.group); for (const m of board.mats) signMats.splice(signMats.indexOf(m), 1); }
        board = buildSignBoard(tx, b, r);
        niche.holder.add(board.group);
        signMats.push(...board.mats);
        if (ghost.on) api.setGhost(false);
      };
      mount(answerSignTexture(opt, b.sign));
      answerSignRich(opt, b.sign).then((tx) => {
        if (!tx) return;
        if (!life.alive) { tx.dispose(); return; }
        mount(tx);
      }).catch((e) => console.warn(e));
    } else {
      // versiegeltes Tor: leere Nische mit Wappen in der Gegendfarbe
      const crest = new THREE.Mesh(new THREE.CircleGeometry(0.9, 8), new THREE.MeshLambertMaterial({ color: mixHex(b.stone.stone, '#000', 0.35) }));
      niche.holder.add(crest);
    }
  }
  // Zustand & Animation
  let openT = 0, opening = false, passage = false, flash = 0, hot = 0, burst = 0, fadeV = 1, bubble = null, charge = 0, chargeV = 0, verdictOn = false, finaleOn = false, finU = 0;
  const gemBase = gemMat.color.clone(), gemGold = new THREE.Color('#ffd84a');
  const plaqueY = host ? 3.6 : SPRING + ro + 1.9; // Beamer: Schild im Torbogen (sonst verdeckt die Frage oben das Nordtor)
  const dirV = d, tanV = sideTan(side), _cp = new THREE.Vector3();
  const api = {
    k, side, group: g, opt, rune, plaque,
    /** durchscheinend, solange die Kamera davor steht */
    setGhost(v) { ghost.set(v, [stoneMat, woodMat, goldMat, roofMat, ...signMats.filter((m) => !(m.userData.own || m).transparent)], [bannerMat, crestMat, ...signMats.filter((m) => (m.userData.own || m).transparent)]); },
    get isOpen() { return opening; },
    /** Auflösung: Flügel öffnen (die Wand dahinter steht dann schon) */
    open() { if (opening) return; opening = true; burst = 1; },
    shut() { opening = false; },
    /** Wand hinter dem Tor: true = grün (richtig), false = rot (falsch), null = keine */
    setVerdict(v) { if (verdict) verdict.set(v); verdictOn = v != null; if (v === false) flash = 1; },
    /** Abschlussfahrt der Kamera (Beamer): Schild kleiner über den Torbogen, großes ✓/✗ der Draufsicht aus – das offene Tor
        mit der Wand dahinter bleibt frei sichtbar */
    setFinale(v) { finaleOn = !!v; if (verdict) verdict.setFinale(finaleOn); },
    /** Flügel öffnen, damit jemand aus dem Gang hereinkommt; instant = sofort offen (Start im Gang) */
    setPassage(v, instant = false) { passage = !!v; if (instant && passage) openT = 1; },
    /** Start-Countdown im Warteraum (0–1): Feuer wachsen, der Edelstein glüht golden auf */
    setCharge(p) { charge = Math.max(0, Math.min(1, p || 0)); },
    setProgress(p) { if (rune) rune.material.uniforms.prog.value = p; },
    setHot(h) { hot = h; },
    setActive(a) { if (rune) rune.material.uniforms.act.value = a; },
    /** Anzahl der Antworten über dem Schild (Beamer) */
    setCount(n) {
      if (n == null) { if (bubble) bubble.visible = false; return; }
      if (!bubble) {
        bubble = new THREE.Sprite(new THREE.SpriteMaterial({ transparent: true, depthWrite: false, depthTest: !host, fog: false }));
        bubble.material.toneMapped = false;
        bubble.renderOrder = 7;
        g.add(bubble);
      }
      if (bubble.userData.n !== n) {
        if (bubble.material.map) bubble.material.map.dispose();
        bubble.material.map = countTexture(n, opt ? opt.color : '#888');
        bubble.material.needsUpdate = true;
        bubble.userData.n = n;
        bubble.userData.pop = 1;
      }
      bubble.visible = true;
    },
    update(dt, t, cam) {
      if (cam) {
        // Kamera hinter/über dem Tor → Tor durchsichtig, Schild aus (sonst verdeckt es alles)
        const dx = cam.position.x-g.position.x, dz = cam.position.z-g.position.z;
        const along = dirV.x * dx + dirV.z * dz;
        const across = Math.abs(tanV.x * dx + tanV.z * dz);
        const want = along > -2.5 && across < 10 ? 0.22 : 1;
        fadeV += (want - fadeV) * Math.min(1, dt * 6);
        const tr = fadeV < 0.98;
        api.setGhost(tr);
        for (const m of signMats) m.opacity = fadeV;
        for (const m of fadeMats) m.opacity = fadeV;
        bannerMat.alphaTest = crestMat.alphaTest = 0.4 * fadeV; // Ränder bleiben beim Ausblenden sauber
        if (plaque) {
          plaque.getWorldPosition(_cp);
          const dc = _cp.distanceTo(cam.position);
          plaque.material.opacity = THREE.MathUtils.smoothstep(dc, 7, 11) * (fadeV > 0.6 || host ? 1 : 0);
          plaque.visible = plaque.material.opacity > 0.02;
        }
      }
      const want2 = opening || passage ? 1 : 0;
      openT += (want2 - openT) * Math.min(1, dt * (want2 ? 1.6 : 2.5));
      const e = 1 - Math.pow(1 - openT, 3);
      for (const L2 of leaves) L2.pivot.rotation.y = -L2.s * 1.75 * e;
      if (verdict) verdict.update(dt, t);
      if (rune) {
        flash = Math.max(0, flash - dt * 0.8);
        rune.material.uniforms.bad.value = flash;
        rune.material.uniforms.hot.value += (hot - rune.material.uniforms.hot.value) * Math.min(1, dt * 8);
      }
      gem.rotation.y += dt * (0.8 + chargeV * 5);
      chargeV += (charge - chargeV) * Math.min(1, dt * 4);
      if (chargeV > 0.002 || charge) {
        const beat = chargeV > 0 ? 0.5 + 0.5 * Math.sin(t * (6 + chargeV * 10)) : 0;
        for (const f of flames) { f.scale.set(1 + chargeV * 0.6, 1 + chargeV * 1.1 + beat * 0.15 * chargeV, 1); f.position.y = 2.45 + chargeV * 0.75; }
        gemMat.color.copy(gemBase).lerp(gemGold, Math.min(1, chargeV * 1.4) * (0.75 + 0.25 * beat));
        const gs = 1 + chargeV * 0.9 + beat * 0.2 * chargeV;
        gem.scale.set(0.8 * gs, 1.15 * gs, 0.8 * gs);
      }
      if (gemHalo) { const s = 2.2 + Math.sin(t * 3) * 0.25 + burst * 4; gemHalo.scale.set(s, s, 1); }
      burst = Math.max(0, burst - dt * 0.7);
      if (light) light.intensity = 5 + Math.sin(t * 13) * 0.6 + Math.sin(t * 7.3) * 0.5 + openT * 8 + burst * 20;
      if (host) finU += ((finaleOn ? 1 : 0) - finU) * Math.min(1, dt * 4);
      if (plaque && host) {
        plaque.position.y = plaqueY + Math.sin(t * 1.5 + k) * 0.08;
        // Abschlussfahrt: großes Schild der Draufsicht ausblenden (die Antwort steht rechts in der Nische)
        plaque.material.opacity = 1 - finU;
        plaque.visible = finU < 0.98;
      }
      if (opt) gem.visible = true;
      if (bubble && bubble.visible) {
        bubble.userData.pop = Math.max(0, (bubble.userData.pop || 0) - dt * 2.5);
        const sc = (host ? 3.2 : 2.0) * (1 + bubble.userData.pop * 0.35);
        bubble.scale.set(sc, sc, 1);
        // Beamer (von oben): deutlich über dem Schild; Handy: direkt über dem Torbogen, damit sie im Bild bleibt
        bubble.position.set(0, host ? plaqueY + 1.2 : yGem + 0.5, host ? 1.4 : 0.6);
        gem.visible = false;
        // Beamer: in Bildrichtung nach oben (Norden) neben das Schild, damit die Antwort lesbar bleibt
        if (host) { bubble.position.x -= 4.6 * tanV.z; bubble.position.z += 4.6 * dirV.z; }
        // Beamer, Auflösung: bei Toren im Norden liegt das ✓/✗ von oben gesehen genau über der Zahl → Zahl seitlich daneben
        if (host && finU > 0.01) {
          // Abschlussfahrt: nur das ✓/✗ – Zahl ausblenden
          bubble.scale.multiplyScalar(Math.max(0.001, 1 - finU));
        } else if (host && verdictOn && dirV.z < -0.3) {
          const sx = (dirV.x < -0.1 ? -1 : 1) * (GW / 2 + 2.4); // Verschiebung in Welt-x (am Beamer: nach rechts bzw. links)
          bubble.position.x += sx * tanV.x;
          bubble.position.z -= sx * dirV.x;
          bubble.position.y += 0.4;
        }
      }
    },
  };
  return api;
}

/** Schild (Brett bzw. Steintafel) – Mitte im Ursprung, steht flach in der Nische */
function buildSignBoard(tex, b, r) {
  const st = b.sign || { edge: '#5a3218' };
  const aspect = tex.userData.aspect || 2.67;
  let W = SIGN_W, H = W / aspect;
  if (H > NICHE_H - 1.3) { H = NICHE_H - 1.3; W = H * aspect; } // sehr lange Texte: Schild passt trotzdem in die Nische
  const group = new THREE.Group();
  const backCol = mixHex(st.edge || '#5a3218', '#25110a', 0.4);
  const backMat = new THREE.MeshLambertMaterial({ vertexColors: true });
  const back = new THREE.Mesh(merge([solidColor(place(new THREE.BoxGeometry(W + 0.16, H + 0.16, 0.18), 0, 0, -0.1), backCol)]), backMat);
  const frontMat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, toneMapped: false });
  const front = new THREE.Mesh(new THREE.PlaneGeometry(W, H), frontMat);
  front.position.z = 0.005;
  group.add(back, front);
  return { group, mats: [frontMat, backMat] };
}
/** Nische rechts neben dem Tor: Rückwand, Pfeiler, Sturz, Sockel (wie das Tor) + Bewuchs je Landschaft */
function buildNiche(b, stoneMat, r, quality) {
  const st = b.sign || {};
  const group = new THREE.Group();
  const cx = NICHE_X0 + NICHE_W / 2;
  group.position.set(cx, 0, 0);
  const L = [];
  masonry(L, NICHE_W, NICHE_H + 0.4, 1.4, 0, (NICHE_H + 0.4) / 2, -0.35, 3, 4, '#aa9fa7');
  for (const s of [-1, 1]) masonry(L, 0.54, NICHE_H - 0.6, 1.1, s * (NICHE_W / 2 - 0.25), (NICHE_H + 0.6) / 2, 0.45, 1, 5);
  masonry(L, NICHE_W + 0.4, 0.55, 1.4, 0, NICHE_H + 0.27, 0.35, 4, 1);
  masonry(L, NICHE_W + 0.2, 0.6, 1.3, 0, 0.3, 0.45, 4, 1, '#c6bfd1');
  masonry(L, 1, 0.35, 0.45, 0, NICHE_H + 0.7, 0.55, 1, 1);
  const stone = new THREE.Mesh(merge(L), stoneMat);
  stone.castShadow = stone.receiveShadow = quality === 'high';
  group.add(stone);
  // Halter für das Schild (vor der Rückwand, mittig in der Öffnung)
  const holder = new THREE.Group();
  holder.position.set(0, 0.6 + (NICHE_H - 0.6) / 2, 0.56);
  group.add(holder);
  // Bewuchs bzw. Schnee/Glut/Kristalle/Muscheln auf dem Sturz
  const mats = [];
  const W = NICHE_W + 0.3, top = NICHE_H + 0.6, z = 0.4;
  const cap = [], gl = [];
  if (st.cap === 'moss' || st.cap === 'leaves') {
    for (let i = 0; i < 14; i++) cap.push(solidColor(place(new THREE.IcosahedronGeometry(r.range(0.18, 0.34), 0), -W / 2 + (i + r()) * (W / 14), top + r.range(-0.05, 0.05), z + r.range(-0.3, 0.3), r() * 3, r() * 3, 0, 1, 0.55, 1), jitterHex(st.capColor, r, 0.18)));
    if (st.cap === 'moss') for (const sx of [-1, 1]) for (let k = 0; k < 5; k++) cap.push(solidColor(place(new THREE.IcosahedronGeometry(0.13, 0), sx * (NICHE_W / 2 - 0.05), top - 0.5 - k * 0.38, 1.02, 0, 0, 0, 0.8, 1.5, 0.8), jitterHex(st.capColor, r, 0.2)));
  } else if (st.cap === 'snow') {
    cap.push(solidColor(place(new THREE.CapsuleGeometry(0.2, W - 0.2, 3, 8), 0, top - 0.02, z, 0, 0, Math.PI / 2, 1, 1, 3.2), st.capColor));
    for (let i = 0; i < 7; i++) cap.push(solidColor(place(new THREE.IcosahedronGeometry(r.range(0.14, 0.24), 1), r.range(-W / 2, W / 2), top + 0.12, z + r.range(-0.3, 0.3), 0, 0, 0, 1, 0.6, 1), '#ffffff'));
    for (let i = 0; i < 6; i++) cap.push(solidColor(place(new THREE.ConeGeometry(0.07, r.range(0.3, 0.7), 5), r.range(-W / 2 + 0.3, W / 2 - 0.3), NICHE_H - 0.1, 1.05, Math.PI, 0, 0), '#dff4ff'));
  } else if (st.cap === 'shells') {
    for (const sx of [-1, 0.4, 1]) cap.push(solidColor(place(new THREE.SphereGeometry(0.24, 8, 4, 0, Math.PI * 2, 0, Math.PI / 2), sx * (W / 2 - 0.4), top - 0.05, z + 0.4, -0.4, 0, sx * 0.3, 1, 0.5, 1), st.capColor));
    cap.push(solidColor(place(new THREE.TorusGeometry(0.7, 0.06, 4, 12, Math.PI), -0.8, top - 0.05, z + 0.5, 0, 0, 0), '#6a8a4a'));
  } else if (st.cap === 'crystals') {
    for (const sx of [-1, 1]) for (let k = 0; k < 4; k++) gl.push(place(new THREE.OctahedronGeometry(0.2, 0), sx * (W / 2 - 0.2 - k * 0.22), top + 0.2 + (k === 1 ? 0.25 : 0), z, 0, 0, sx * (0.3 - k * 0.18), 0.8, 2.4 - k * 0.4, 0.8));
  } else if (st.cap === 'embers') {
    for (let i = 0; i < 9; i++) gl.push(place(new THREE.IcosahedronGeometry(r.range(0.06, 0.12), 0), r.range(-W / 2, W / 2), top + r.range(-0.04, 0.06), z + r.range(-0.3, 0.4)));
    for (let i = 0; i < 4; i++) gl.push(place(new THREE.ConeGeometry(0.07, r.range(0.3, 0.6), 5), r.range(-W / 2 + 0.4, W / 2 - 0.4), NICHE_H - 0.15, 1.05, Math.PI, 0, 0));
  }
  if (cap.length) { const m = new THREE.Mesh(merge(cap), new THREE.MeshLambertMaterial({ vertexColors: true })); group.add(m); mats.push(m.material); }
  if (gl.length) { const gm = new THREE.MeshBasicMaterial({ color: st.capColor, transparent: true, opacity: 0.95 }); group.add(new THREE.Mesh(merge(gl.map((x) => solidColor(x, '#ffffff'))), gm)); mats.push(gm); }
  // kleine Laterne über dem Schild (beleuchtet es auch in dunklen Gegenden)
  if (quality === 'high') {
    const lamp = new THREE.PointLight(b.torch ? b.torch[1] : '#ffe08a', 3.5, 6, 1.6);
    lamp.position.set(0, NICHE_H - 0.3, 1.6);
    group.add(lamp);
  }
  return { group, holder, mats };
}
function countTexture(n, color) {
  const c = canvas(256);
  const ctx = c.getContext('2d');
  ctx.fillStyle = 'rgba(0,0,0,.3)';
  ctx.beginPath(); ctx.arc(128, 136, 110, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = color;
  ctx.beginPath(); ctx.arc(128, 128, 110, 0, Math.PI * 2); ctx.fill();
  ctx.lineWidth = 24; ctx.strokeStyle = '#25110a'; ctx.stroke(); ctx.lineWidth = 16; ctx.strokeStyle = '#f0b33e'; ctx.stroke(); ctx.lineWidth = 4; ctx.strokeStyle = '#fff3bd'; ctx.stroke();
  ctx.fillStyle = '#fff';
  ctx.font = '900 130px "Trebuchet MS", system-ui, sans-serif';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(String(n), 128, 136, 190);
  const t = texFrom(c, 1);
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  return t;
}
const SCALE_COLORS = ['#e0533d', '#f2c14e', '#3fb56a'];
function scaleColor(f) {
  return f < 0.5 ? mixHex(SCALE_COLORS[0], SCALE_COLORS[1], f * 2) : mixHex(SCALE_COLORS[1], SCALE_COLORS[2], (f - 0.5) * 2);
}
export const SCALE_R = 12;
/** Skala als Trittsteine im Halbkreis vor der Säule (links = min, rechts = max) */
function buildScaleArc(sc, stoneMat, host, b, straight, baseMaterial) {
  const g = new THREE.Group();
  const n = sc.max - sc.min + 1;
  const targets = [];
  const hitR = n > 1 ? Math.min(2.1, ((straight ? 2*AVENUE_HALF : Math.PI * SCALE_R) / (n - 1)) * 0.43) : 2.1; // Kreis so groß wie der Abstand erlaubt
  for (let i = 0; i < n; i++) {
    const f = n > 1 ? i / (n - 1) : 0.5;
    const th = Math.PI - f * Math.PI;
    const x = straight ? (2*f-1)*AVENUE_HALF : Math.cos(th)*SCALE_R, z = straight ? AVENUE_Z : -Math.sin(th)*SCALE_R;
    const color = scaleColor(f);
    const tx = votingNumber(String(sc.min+i),color);
    const diameter = Math.min(1.5,hitR*1.22);
    const top = new THREE.Mesh(new THREE.PlaneGeometry(diameter, diameter), new THREE.MeshBasicMaterial({ map: tx, transparent: true, toneMapped: false }));
    top.rotation.x = -Math.PI / 2;
    top.position.set(x, 0.32, z);
    top.renderOrder = 3;
    g.add(top);
    const rune = new THREE.Mesh(new THREE.PlaneGeometry(hitR * 2.2, hitR * 2.2), runeMaterial(color));
    rune.rotation.x = -Math.PI / 2;
    rune.position.set(x, 0.05, z);
    rune.renderOrder = 3;
    g.add(rune);
    // Lichtsäule für die Ergebnisse (Beamer)
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.9, 1, 12, 1, true), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.45, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
    beam.position.set(x, 0, z);
    beam.visible = false;
    g.add(beam);
    let hot = 0, bubble = null, beamH = 0, beamT = 0;
    const t = {
      i, x, z, r: hitR, color,
      setProgress(p) { rune.material.uniforms.prog.value = p; },
      setHot(h) { hot = h; },
      setActive(a) { rune.material.uniforms.act.value = a; },
      setVerdict() {}, open() {}, shut() {},
      setCount(cnt, maxCnt) {
        if (cnt == null) { beam.visible = false; if (bubble) bubble.visible = false; beamT = 0; beamH = 0; return; }
        beamT = 0.4 + (maxCnt ? cnt / maxCnt : 0) * (host ? 7 : 5);
        beam.visible = true;
        if (!bubble) { bubble = new THREE.Sprite(new THREE.SpriteMaterial({ transparent: true, depthWrite: false, fog: false })); bubble.material.toneMapped = false; bubble.renderOrder = 7; g.add(bubble); }
        if (bubble.userData.n !== cnt) { if (bubble.material.map) bubble.material.map.dispose(); bubble.material.map = countTexture(cnt, color); bubble.material.needsUpdate = true; bubble.userData.n = cnt; }
        bubble.visible = true;
      },
      update(dt, tt) {
        rune.material.uniforms.hot.value += (hot - rune.material.uniforms.hot.value) * Math.min(1, dt * 8);
        if (beam.visible) {
          beamH += (beamT - beamH) * Math.min(1, dt * 3);
          beam.scale.y = Math.max(0.01, beamH);
          beam.position.y = beamH / 2;
          beam.material.opacity = 0.35 + Math.sin(tt * 3 + i) * 0.08;
          if (bubble) { const s = host ? 2.6 : 1.8; bubble.scale.set(s, s, 1); bubble.position.set(x, beamH + s * 0.6, z); }
        }
      },
    };
    targets.push(t);
  }
  g.add(votingBases(targets,baseMaterial,.30));
  // Schilder an den Enden
  const ends = [[0, sc.labels && sc.labels[0], String(sc.min)], [n - 1, sc.labels && sc.labels[1], String(sc.max)]];
  for (const [i, label, num] of ends) {
    const tg = targets[i];
    const out = i === 0 ? -1 : 1;
    const sx = tg.x + out * 2.3, sz = tg.z + 1.2;
    let sp;
    if (host) {
      const tx = scaleSignTexture(label || '', num, b.sign);
      sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tx, transparent: true, depthWrite: false, fog: false }));
      sp.material.toneMapped = false;
      sp.scale.set(6.3, 6.3 / tx.userData.aspect, 1);
      sp.position.set(sx, 4.4, sz);
      sp.renderOrder = 6;
    } else {
      const tx = scaleSignTexture(label || '', num, b.sign);
      sp = new THREE.Mesh(new THREE.PlaneGeometry(4.2, 4.2 / tx.userData.aspect), new THREE.MeshBasicMaterial({ map: tx, transparent: true, toneMapped: false, side: THREE.DoubleSide }));
      sp.position.set(sx, 3.3, sz);
      sp.rotation.y = Math.atan2(-sx, -sz); // zur Raummitte
    }
    g.add(sp);
    const post = new THREE.Mesh(solidColor(place(new THREE.CylinderGeometry(0.12, 0.15, 2.5, 6), tg.x + out * 2.3, 1.25, tg.z + 1.2), '#ffffff'), stoneMat);
    post.castShadow = true;
    g.add(post);
  }
  return { group: g, targets, update(dt, t) { for (const x of targets) x.update(dt, t); } };
}

// ---------------------------------------------------------------- Gang hinter einem Tor (jede Aufgabe beginnt im Gang an der Südseite)
export const CL = 15;            // Länge des Gangs (ab der Außenseite der Wand)
export const CORR_END = A + CL;  // Abstand Mitte → Fallgitter am Ende
export function inCorridorZone(x, z, pad = 0, sides = BASE_GATES) {
  for (const k of sides) {
    const d = sideDir(k), t = sideTan(k);
    const al = d.x * x + d.z * z, ac = Math.abs(t.x * x + t.z * z);
    if (al > A - 1 && al < A + CL + 2 + pad && ac < GW / 2 + 1.2 + pad) return true;
  }
  return false;
}
// An den langen Gangwänden sollen die Fugen genauso groß erscheinen wie an
// den kurzen Stirnseiten. Je Fläche nach ihren tatsächlichen Maßen kacheln.
function corridorBlock(w, h, depth) {
  const g = new THREE.BoxGeometry(w, h, depth);
  const { normal, uv } = g.attributes;
  for (let i = 0; i < uv.count; i++) {
    const width = normal.getX(i) ? depth : w;
    const height = normal.getY(i) ? depth : h;
    uv.setXY(i, uv.getX(i) * width / 2.2, uv.getY(i) * height / 1.6);
  }
  return g;
}

function buildCorridor(k, b, stoneMat, quality) {
  const g = new THREE.Group();
  const d = sideDir(k);
  g.position.copy(d).multiplyScalar(A);
  g.rotation.y = Math.atan2(-d.x, -d.z); // lokale +z zeigt zur Raummitte, der Gang läuft nach -z
  const r = rng(hashStr(b.id + ':gang:' + k));
  const W2 = GW / 2;
  // Boden
  const pt = paintTile(256, b.path.base, [{ colors: b.path.dabs, n: 500, r: [10, 30], a: [0.35, 0.6] }, { colors: [b.stone.stone, b.stone.dark], n: 60, r: [8, 18], a: [0.4, 0.7] }], r, { repeat: 1 });
  pt.repeat.set(1, CL / 4);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(GW + 0.8, CL + 1.2), new THREE.MeshLambertMaterial({ map: pt }));
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(0, 0.04, -(CL + 1.2) / 2 + 0.6);
  floor.receiveShadow = quality === 'high';
  g.add(floor);
  // Mauern, Zinnen, Fackelhalter, Bogen am Ende
  const L = [];
  for (const s of [-1, 1]) {
    L.push(place(corridorBlock(1.2, 4.6, CL), s * (W2 + 0.6), 2.3, -CL / 2 - 0.6));
    L.push(place(corridorBlock(1.5, 0.35, CL), s * (W2 + 0.6), 4.75, -CL / 2 - 0.6));
    for (let z = -2.5; z > -CL; z -= 3) L.push(place(new THREE.BoxGeometry(1.4, 0.7, 1.0), s * (W2 + 0.6), 5.25, z));
  }
  const walls = new THREE.Mesh(merge(L.map((x) => paintGeo(x, '#b8b2a8', '#ffffff', r, { perFace: 0.08 }))), stoneMat);
  walls.castShadow = walls.receiveShadow = quality === 'high';
  g.add(walls);
  // Bogen am Ende: eigenes Material, damit er vor der Kamera durchsichtig werden kann
  const archMat = stoneMat.clone();
  const arch = new THREE.Mesh(merge([
    place(corridorBlock(1.6, 7.0, 1.8), -(W2 + 0.8), 3.5, -CL - 0.6),
    place(corridorBlock(1.6, 7.0, 1.8), W2 + 0.8, 3.5, -CL - 0.6),
    place(corridorBlock(GW + 3.2, 1.2, 2.0), 0, 7.4, -CL - 0.6),
  ].map((x) => paintGeo(x, '#b8b2a8', '#ffffff', r, { perFace: 0.08 }))), archMat);
  arch.castShadow = quality === 'high';
  g.add(arch);
  // Fackeln an den Wänden
  const fm = flameMaterial(b.torch[0], b.torch[1]);
  const sconce = [];
  for (const s of [-1, 1]) for (let z = -4; z > -CL + 1; z -= 6) {
    sconce.push(solidColor(place(new THREE.CylinderGeometry(0.18, 0.1, 0.5, 6), s * (W2 - 0.05), 3.0, z), '#3a3430'));
    const f = new THREE.Mesh(new THREE.PlaneGeometry(FLAME_W, FLAME_H), fm);
    f.position.set(s * (W2 - 0.05), 3.68, z);
    f.scale.setScalar(0.6);
    f.frustumCulled = false;
    g.add(f);
  }
  g.add(new THREE.Mesh(merge(sconce), new THREE.MeshLambertMaterial({ vertexColors: true })));
  // Fallgitter + magische Schranke am Ende (bleibt zu – man startet hier, aber zurück geht es nicht)
  const gate = new THREE.Group();
  gate.position.set(0, 0, -CL - 0.6);
  const bars = [];
  for (let i = -3; i <= 3; i++) bars.push(solidColor(place(new THREE.BoxGeometry(0.16, 6.2, 0.16), i * (GW / 7), 3.1, 0.25), '#2e2b2a'));
  for (const y of [1.2, 3.0, 4.8]) bars.push(solidColor(place(new THREE.BoxGeometry(GW, 0.16, 0.14), 0, y, 0.25), '#3a3634'));
  const portcullis = new THREE.Mesh(merge(bars), new THREE.MeshLambertMaterial({ vertexColors: true }));
  portcullis.castShadow = true;
  gate.add(portcullis);
  const bar = new THREE.Mesh(new THREE.PlaneGeometry(GW + 0.2, 6.6), portalMaterial('#3a1d5a', '#8a2a5a'));
  bar.material.uniforms.aspect.value = (GW + 0.2) / 6.6;
  bar.material.uniforms.open.value = 0.6;
  bar.position.set(0, 3.3, -0.2);
  gate.add(bar);
  g.add(gate);
  let fadeV = 1;
  const barsMat = portcullis.material, ghost = createGhost(g);
  return {
    k, group: g,
    update(dt, t, cam) {
      if (cam) {
        // Kamera am/hinter dem Gangende (z. B. beim Hereinkommen) → Bogen und Gitter durchsichtig
        const al = d.x * cam.position.x + d.z * cam.position.z;
        const tv = sideTan(k), ac = Math.abs(tv.x * cam.position.x + tv.z * cam.position.z);
        const want = al > CORR_END - 4 && ac < 9 ? 0.2 : 1;
        fadeV += (want - fadeV) * Math.min(1, dt * 6);
        const tr = fadeV < 0.98;
        ghost.set(tr, [archMat, barsMat]);
        archMat.opacity = barsMat.opacity = fadeV;
      }
      bar.material.uniforms.open.value = 0.55 + Math.sin(t * 2) * 0.05;
    },
  };
}

// ---------------------------------------------------------------- Altar (Mehrfachauswahl: abgeben, Ranking: neu ordnen)
export const ALTAR_Z = 5.0, ALTAR_R = 1.7;
function labelSprite(text, color = '#ffe7a8') {
  const c = canvas(512, 128);
  const ctx = c.getContext('2d');
  ctx.font = '900 64px "Trebuchet MS", system-ui, sans-serif';
  const w = Math.min(500, ctx.measureText(text).width + 70);
  ctx.fillStyle = 'rgba(24,18,40,.85)'; roundRect(ctx, 256 - w / 2, 14, w, 100, 50); ctx.fill();
  ctx.lineWidth = 6; ctx.strokeStyle = 'rgba(232,181,74,.9)'; roundRect(ctx, 256 - w / 2, 14, w, 100, 50); ctx.stroke();
  ctx.fillStyle = color; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(text, 256, 66, 460);
  const t = texFrom(c, 1);
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, transparent: true, depthWrite: false, fog: false }));
  sp.material.toneMapped = false;
  sp.scale.set(3.2, 0.8, 1);
  sp.renderOrder = 6;
  return sp;
}
function buildAltar(b, stoneMat, text) {
  const g = new THREE.Group();
  g.position.set(0, 0, ALTAR_Z);
  const base = new THREE.Mesh(merge([
    solidColor(place(new THREE.CylinderGeometry(1.35, 1.5, 0.3, 10), 0, 0.15, 0), '#ffffff'),
    solidColor(place(new THREE.CylinderGeometry(0.35, 0.45, 1.0, 8), 0, 0.8, 0), '#ffffff'),
    solidColor(place(new THREE.CylinderGeometry(0.6, 0.4, 0.2, 8), 0, 1.35, 0), '#ffffff'),
  ]), stoneMat);
  base.castShadow = true;
  g.add(base);
  const rune = new THREE.Mesh(new THREE.PlaneGeometry(ALTAR_R * 2.4, ALTAR_R * 2.4), runeMaterial(b.accent));
  rune.rotation.x = -Math.PI / 2;
  rune.position.y = 0.32;
  rune.renderOrder = 3;
  g.add(rune);
  const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.28, 0), new THREE.MeshBasicMaterial({ color: b.accent }));
  gem.position.y = 1.85;
  g.add(gem);
  let label = labelSprite(text);
  label.position.y = 2.9;
  g.add(label);
  let hot = 0, lit = 1;
  return {
    group: g, x: 0, z: ALTAR_Z, r: ALTAR_R,
    setProgress(p) { rune.material.uniforms.prog.value = p; },
    setHot(h) { hot = h; },
    setActive(a) { lit = a; rune.material.uniforms.act.value = a; },
    setLabel(t) { g.remove(label); label.material.map.dispose(); label.material.dispose(); label = labelSprite(t); label.position.y = 2.9; g.add(label); },
    update(dt, t) {
      rune.material.uniforms.hot.value += (hot - rune.material.uniforms.hot.value) * Math.min(1, dt * 8);
      gem.rotation.y += dt * 1.5;
      gem.position.y = 1.85 + Math.sin(t * 2) * 0.08;
      gem.scale.setScalar(0.6 + lit * 0.4);
      label.visible = lit > 0.3;
    },
  };
}

// ---------------------------------------------------------------- Ranking: nummerierte Platten im Halbkreis, Schilder dahinter
function votingNumber(label, color) {
  const c = canvas(256), ctx = c.getContext('2d');
  ctx.beginPath(); ctx.arc(128,128,119,0,Math.PI*2);
  const fill = ctx.createLinearGradient(0,12,0,245);
  fill.addColorStop(0,mixHex(color,'#ffffff',.12));
  fill.addColorStop(.38,color);
  fill.addColorStop(1,mixHex(color,'#171125',.52));
  ctx.fillStyle = fill; ctx.fill();
  ctx.strokeStyle = '#2c2230'; ctx.lineWidth = 15; ctx.stroke();
  ctx.strokeStyle = '#fff3d4'; ctx.lineWidth = 7; ctx.stroke();
  ctx.font = '900 150px "Trebuchet MS", system-ui, sans-serif';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round'; ctx.lineWidth = 10; ctx.strokeStyle = 'rgba(32,21,34,.68)';
  ctx.strokeText(label,128,134,182);
  ctx.fillStyle = '#fff'; ctx.fillText(label,128,134,182);
  const t = texFrom(c,1);
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  return t;
}
export const RANK_R = 11, RANK_SIGN_R = 14.2;
/** carry = Felder im Trage-Raum (carry.js): Wappen statt Platznummer, breite Schilder, darunter Platz für Karten */
function buildRankArc(items, b, stoneMat, host, life, baseMaterial, low = false, carry = null) {
  const g = new THREE.Group();
  const n = items.length;
  const signY = carry ? (low ? 1.7 : 2.4) : low ? 0.75 : 2.2; // im Abenteuer hängt die Frage hinter dem mittleren Schild an der Wand: Schilder tiefer
  const targets = [];
  const hitR = n > 1 ? Math.min(2.1, ((Math.PI * RANK_R) / (n - 1)) * 0.43) : 2.1;
  const signW = Math.min(4.0, (Math.PI * RANK_SIGN_R) / n - 0.5);
  for (let i = 0; i < n; i++) {
    const f = n > 1 ? i / (n - 1) : 0.5, span = carry ? carrySpan(n) : Math.PI;
    const th = (Math.PI + span) / 2 - f * span;
    const x = Math.cos(th) * RANK_R, z = -Math.sin(th) * RANK_R;
    const it = items[i];
    const texs = new Map();
    const tex = (k) => { if (!texs.has(k)) texs.set(k, carry ? votingNumber(it.letter, it.color) : votingNumber(k ? String(k) : '?', k ? it.color : b.stone.dark)); return texs.get(k); };
    const top = new THREE.Mesh(new THREE.PlaneGeometry(1.55, 1.55), new THREE.MeshBasicMaterial({ map: tex(0), transparent: true, toneMapped: false }));
    top.rotation.x = -Math.PI / 2;
    top.position.set(x, carry?.many ? 0.06 : 0.34, z); // Gruppen: Karten liegen auf dem Feld, kein Sockel
    top.renderOrder = 3;
    g.add(top);
    const rune = new THREE.Mesh(new THREE.PlaneGeometry(hitR * 2.2, hitR * 2.2), runeMaterial(it.color));
    rune.rotation.x = -Math.PI / 2;
    rune.position.set(x, 0.05, z);
    rune.renderOrder = 3;
    g.add(rune);
    // Antwortschild dahinter (auf zwei Pfosten, zur Mitte gedreht)
    const sx = Math.cos(th) * RANK_SIGN_R, sz = -Math.sin(th) * RANK_SIGN_R;
    const holder = new THREE.Group();
    holder.position.set(sx, 0, sz);
    holder.rotation.y = Math.atan2(-sx, -sz) * (carry ? 0.62 : 1); // Trage-Raum: mehr zum Eingang gedreht
    g.add(holder);
    const postMat = stoneMat;
    const posts = new THREE.Mesh(merge([
      solidColor(place(new THREE.BoxGeometry(0.28, 2.4, 0.28), -signW * 0.32, 1.2, -0.15), '#ffffff'),
      solidColor(place(new THREE.BoxGeometry(0.28, 2.4, 0.28), signW * 0.32, 1.2, -0.15), '#ffffff'),
    ]), postMat);
    holder.add(posts);
    let board = null;
    const mount = (tx) => {
      if (board) { holder.remove(board.group); disposeDeep(board.group); }
      const bb = buildSignBoard(tx, b, rng(i + 7));
      const sc = signW / SIGN_W;
      bb.group.scale.setScalar(sc);
      bb.group.position.set(0, signY + (SIGN_W / tx.userData.aspect) * sc / 2, 0);
      bb.group.userData.aspect = tx.userData.aspect;
      holder.add(bb.group);
      board = bb;
    };
    mount(answerSignTexture(it, b.sign, !!carry));
    answerSignRich(it, b.sign, !!carry).then((tx) => { if (!tx) return; if (!life.alive) { tx.dispose(); return; } mount(tx); }).catch((e) => console.warn(e));
    // Ergebnis (Beamer): Lichtsäule nach Rangpunkten
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.9, 1, 12, 1, true), new THREE.MeshBasicMaterial({ color: it.color, transparent: true, opacity: 0.45, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
    beam.position.set(x, 0, z);
    beam.visible = false;
    g.add(beam);
    let hot = 0, bubble = null, beamH = 0, beamT = 0, mark = null;
    const own = rune.material.uniforms.c.value.clone();
    targets.push({
      i, x, z, r: hitR, color: it.color,
      setProgress(p) { rune.material.uniforms.prog.value = p; },
      setHot(h) { hot = h; },
      setActive(a) { rune.material.uniforms.act.value = a; },
      /** Platznummer auf der Platte (0 = noch frei) */
      setRank(k) { top.material.map = tex(k || 0); top.material.needsUpdate = true; },
      /** Auflösung: Kreis grün bzw. rot, dazu ✓, ✗ oder der Anteil richtiger Antworten (null = aus) */
      setVerdict(v, label) {
        const u = rune.material.uniforms.c.value;
        if (v == null) u.copy(own); else u.set(v ? '#2fe06a' : '#ff4a3a');
        const text = v == null ? '' : label || (v ? '✓' : '✗');
        if (mark && mark.userData.text !== text) { g.remove(mark); mark.material.map.dispose(); mark.material.dispose(); mark = null; }
        if (text && !mark) {
          mark = new THREE.Sprite(new THREE.SpriteMaterial({ map: countTexture(text, v ? '#1f9d4d' : '#d32f3a'), transparent: true, depthWrite: false, fog: false }));
          mark.material.toneMapped = false; mark.renderOrder = 7; mark.userData.text = text;
          const s2 = host ? 2.3 : 1.25;
          mark.scale.set(s2, s2, 1);
          mark.position.set(sx, signY + signW / board.group.userData.aspect + s2 * 0.42, sz);
          g.add(mark);
        }
      },
      open() {}, shut() {},
      setCount(cnt, maxCnt) {
        if (cnt == null) { beam.visible = false; if (bubble) bubble.visible = false; beamT = 0; beamH = 0; return; }
        beamT = 0.4 + (maxCnt ? cnt / maxCnt : 0) * (host ? 7 : 5);
        beam.visible = true;
        if (!bubble) { bubble = new THREE.Sprite(new THREE.SpriteMaterial({ transparent: true, depthWrite: false, fog: false })); bubble.material.toneMapped = false; bubble.renderOrder = 7; g.add(bubble); }
        if (bubble.userData.n !== cnt) { if (bubble.material.map) bubble.material.map.dispose(); bubble.material.map = countTexture(cnt, it.color); bubble.material.needsUpdate = true; bubble.userData.n = cnt; }
        bubble.visible = true;
      },
      update(dt, tt) {
        rune.material.uniforms.hot.value += (hot - rune.material.uniforms.hot.value) * Math.min(1, dt * 8);
        if (beam.visible) {
          beamH += (beamT - beamH) * Math.min(1, dt * 3);
          beam.scale.y = Math.max(0.01, beamH);
          beam.position.y = beamH / 2;
          if (bubble) { const s2 = host ? 2.6 : 1.8; bubble.scale.set(s2, s2, 1); bubble.position.set(x, beamH + s2 * 0.6, z); }
        }
      },
    });
  }
  if (!carry?.many) g.add(votingBases(targets,baseMaterial,.32));
  return { group: g, targets, update(dt, t) { for (const x of targets) x.update(dt, t); } };
}

// ---------------------------------------------------------------- Schätzfrage: Zahlenpfad im Halbkreis (links min, rechts max)
export const TRACK_R = 12, TRACK_W = 2.6;
const fmtN = (n, dec) => (typeof fmtNum === 'function' ? fmtNum(n, dec) : String(Math.round(n * 10 ** dec) / 10 ** dec));
/** Wert ↔ Position auf dem Pfad */
export function trackValueAt(est, x, z) {
  const d = Math.hypot(x, z);
  if (Math.abs(d - TRACK_R) > TRACK_W / 2 + 0.2 || z > 0.6) return null;
  // Den Toleranzbereich hinter den Enden auf die Achse projizieren.
  // Auch -0 muss +0 werden, sonst springt atan2 links von π auf -π.
  const th = Math.atan2(Math.max(0,-z), x);
  const f = Math.max(0, Math.min(1, 1 - th / Math.PI));
  const v = est.min + f * (est.max - est.min);
  const k = 10 ** (est.decimals || 0);
  return Math.round(v * k) / k;
}
/**
 * Runde Schilder-Werte für den Zahlenpfad: bevorzugt Zehnerpotenzen (1, 10, 100, 1000 …)
 * mit 4–11 Schildern, sonst 2er/5er-Schritte. 0–10000 → Tausender, 0–10 → Einer, 25–60 → Zehner.
 * → { step, minor, ticks: [Werte], dec: Nachkommastellen der Schilder }
 */
export function trackTicks(est) {
  const lo = Math.min(est.min, est.max), hi = Math.max(est.min, est.max), span = hi - lo;
  const minStep = 10 ** -(est.decimals || 0);
  const eps = span * 1e-9;
  const count = (s) => Math.floor((hi + eps) / s) - Math.ceil((lo - eps) / s) + 1;
  const cands = [];
  if (span > 0) {
    const top = Math.floor(Math.log10(span));
    for (let k = top + 1; k >= top - 3; k--) {
      for (const m of [5, 2, 1]) {
        const s = m * 10 ** k;
        if (s < minStep - 1e-12) continue;
        cands.push({ s, m, n: count(s) });
      }
    }
  }
  let pick = cands.find((c) => c.m === 1 && c.n >= 4 && c.n <= 11);
  if (!pick) {
    const ok = cands.filter((c) => c.n >= 4 && c.n <= 11);
    if (ok.length) pick = ok.reduce((a, c) => (Math.abs(c.n - 7) < Math.abs(a.n - 7) ? c : a));
  }
  if (!pick) pick = cands.filter((c) => c.n >= 2 && c.n <= 11).pop() || null;
  if (!pick) return { step: span || 1, minor: 0, ticks: [lo, hi], dec: est.decimals || 0 };
  const step = pick.s;
  const dec = Math.max(0, Math.min(6, -Math.floor(Math.log10(step) + 1e-9)));
  const first = Math.ceil((lo - eps) / step);
  const ticks = [];
  for (let i = 0; i < pick.n; i++) ticks.push(Number(((first + i) * step).toFixed(dec)));
  const minorStep = step / (pick.m === 5 ? 5 : 2);
  const minor = minorStep >= minStep - 1e-12 && span / minorStep <= 48 ? minorStep : 0;
  return { step, minor, ticks, dec };
}
export function trackPos(est, v) {
  const f = Math.max(0, Math.min(1, (v - est.min) / (est.max - est.min || 1)));
  const th = Math.PI - f * Math.PI;
  return { x: Math.cos(th) * TRACK_R, z: -Math.sin(th) * TRACK_R, th };
}
function buildEstimateTrack(est, b, stoneMat, host, r) {
  const g = new THREE.Group();
  const st = b.sign || { style: 'stone' };
  const wood = st.style === 'wood';
  const dec = est.decimals || 0;
  const unit = est.unit ? ' ' + est.unit : '';
  // Bohlenweg bzw. Steinplatten: jedes Brett liegt quer zum Weg (radial), dicht an dicht im Bogen um die Mitte
  const N = wood ? 58 : 36, L = [];
  const H0 = wood ? 0.3 : 0.24; // Oberkante des Wegs
  for (let i = 0; i < N; i++) {
    const th = Math.PI - ((i + 0.5) / N) * Math.PI;
    const len = ((Math.PI * TRACK_R) / N) * (wood ? 0.84 : 0.93);
    const geo = new THREE.BoxGeometry(TRACK_W + (wood ? r.range(-0.12, 0.12) : 0), wood ? 0.14 : 0.22, len);
    place(geo, 0, 0, 0, r.range(-0.015, 0.015), r.range(-0.03, 0.03), 0);
    // Drehung um +th: lokale x-Achse (Brettlänge) zeigt nach außen, also quer zum Weg
    place(geo, Math.cos(th) * TRACK_R, H0 - (wood ? 0.07 : 0.11), -Math.sin(th) * TRACK_R, 0, th, 0);
    const base = wood ? jitterHex(st.bg || '#7a5230', r, 0.14) : jitterHex(b.stone.stone, r, 0.1);
    L.push(paintGeo(geo, mixHex(base, '#000', 0.3), mixHex(base, '#fff', 0.08), r, { perFace: 0.05 }));
  }
  // Holzweg: zwei Längsbalken unter den Brettern (Bogen aus kurzen Stücken), damit er als Steg lesbar ist
  if (wood) {
    const M = 48;
    for (const rr of [TRACK_R - TRACK_W / 2 + 0.25, TRACK_R + TRACK_W / 2 - 0.25]) {
      for (let i = 0; i < M; i++) {
        const th = Math.PI - ((i + 0.5) / M) * Math.PI;
        const geo = new THREE.BoxGeometry(0.26, 0.18, ((Math.PI * rr) / M) * 1.02);
        place(geo, Math.cos(th) * rr, 0.1, -Math.sin(th) * rr, 0, th, 0);
        L.push(paintGeo(geo, mixHex(st.edge || '#3e2814', '#000', 0.2), st.edge || '#3e2814', r));
      }
    }
  }
  // Randsteine / Geländer-Pfosten: hoch an jedem Schild-Wert, niedrig an den Zwischenwerten und Enden
  const tk = trackTicks(est);
  const posts = new Map();
  const fOf = (v) => Math.max(0, Math.min(1, (v - est.min) / (est.max - est.min || 1)));
  const addPost = (v, tall) => { const key = Math.round(fOf(v) * 1e4); if (!posts.has(key) || tall) posts.set(key, tall); };
  addPost(est.min, false); addPost(est.max, false);
  if (tk.minor) for (let v = Math.ceil(est.min / tk.minor) * tk.minor; v <= est.max + tk.minor * 1e-6; v += tk.minor) addPost(v, false);
  for (const v of tk.ticks) addPost(v, true);
  for (const [key, tall] of posts) {
    const th = Math.PI - (key / 1e4) * Math.PI;
    for (const rr of [TRACK_R - TRACK_W / 2 - 0.15, TRACK_R + TRACK_W / 2 + 0.15]) {
      const h = tall ? 1.0 : 0.45;
      L.push(paintGeo(place(new THREE.BoxGeometry(0.22, h, 0.22), Math.cos(th) * rr, h / 2, -Math.sin(th) * rr), mixHex(wood ? st.edge || '#3e2814' : b.stone.dark, '#000', 0.1), wood ? st.bg || '#6b4a2c' : b.stone.stone, r));
    }
  }
  const path = new THREE.Mesh(merge(L), new THREE.MeshLambertMaterial({ vertexColors: true }));
  path.receiveShadow = path.castShadow = true;
  g.add(path);
  // leuchtende Markierung in der Mitte des Pfads (Richtung: links klein, rechts groß)
  const glowPts = [];
  for (let i = 0; i <= 60; i++) { const th = Math.PI - (i / 60) * Math.PI; glowPts.push(new THREE.Vector3(Math.cos(th) * TRACK_R, H0 + 0.03, -Math.sin(th) * TRACK_R)); }
  const line = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(glowPts), 80, 0.05, 4, false), new THREE.MeshBasicMaterial({ color: b.accent, transparent: true, opacity: 0.8 }));
  g.add(line);
  // Zahlenschilder an runden Werten (Einer, Zehner, Tausender …); Einheit am mittleren Schild
  const R2 = TRACK_R + TRACK_W / 2 + 1.6;
  const gap = (tk.ticks.length > 1 ? fOf(tk.ticks[1]) - fOf(tk.ticks[0]) : 1) * Math.PI * R2;
  const mid = Math.floor((tk.ticks.length - 1) / 2);
  tk.ticks.forEach((v, i) => {
    const th = Math.PI - fOf(v) * Math.PI;
    const sx = Math.cos(th) * R2, sz = -Math.sin(th) * R2;
    // kurze Einheit (°C, m, kg, %) direkt an jede Zahl, lange Einheit als Zeile am mittleren Schild
    const u = (est.unit || '').trim(), short = u.length <= 4;
    const tex = scaleSignTexture(!short && i === mid ? u : '', fmtN(v, tk.dec) + (short && u ? (u === '%' ? ' %' : ' ' + u) : ''), b.sign);
    let sp;
    if (host) {
      const w = Math.min(5, gap * 0.9);
      sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, fog: false }));
      sp.material.toneMapped = false;
      sp.scale.set(w, w / tex.userData.aspect, 1);
      sp.position.set(sx, 3.6, sz);
      sp.renderOrder = 6;
    } else {
      const w = Math.min(2.6, gap * 0.85);
      sp = new THREE.Mesh(new THREE.PlaneGeometry(w, w / tex.userData.aspect), new THREE.MeshBasicMaterial({ map: tex, transparent: true, toneMapped: false, side: THREE.DoubleSide }));
      sp.position.set(sx, 2.3, sz);
      sp.rotation.y = Math.atan2(-sx, -sz);
      const post = new THREE.Mesh(solidColor(place(new THREE.CylinderGeometry(0.1, 0.13, 1.8, 6), sx, 0.9, sz), '#ffffff'), stoneMat);
      g.add(post);
    }
    g.add(sp);
  });
  // eigene Schätzung (Ring + Fähnchen) und richtige Zahl (grüne Lichtsäule + Schild)
  const ringMat = new THREE.MeshBasicMaterial({ color: '#ffd84a', transparent: true, opacity: 0.95, side: THREE.DoubleSide });
  const mine = new THREE.Mesh(new THREE.RingGeometry(0.55, 0.85, 28), ringMat);
  mine.rotation.x = -Math.PI / 2;
  mine.visible = false;
  g.add(mine);
  const beamMat = new THREE.MeshBasicMaterial({ color: '#2fcf7f', transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
  const corBeam = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.8, 9, 14, 1, true), beamMat);
  corBeam.visible = false;
  g.add(corBeam);
  let corSign = null;
  // Teamspiel: Team-Schätzung (Median aller) als blauer Ring mit Schild
  const teamMat = new THREE.MeshBasicMaterial({ color: '#7fd8ff', transparent: true, opacity: 0.9, side: THREE.DoubleSide, depthWrite: false });
  const team = new THREE.Mesh(new THREE.RingGeometry(0.95, 1.2, 32), teamMat);
  team.rotation.x = -Math.PI / 2;
  team.visible = false;
  g.add(team);
  let teamSign = null, teamV = null;
  // Verteilung (Beamer): 20 Lichtsäulen entlang des Pfads
  const bins = [];
  for (let i = 0; i < 20; i++) {
    const f = (i + 0.5) / 20, th = Math.PI - f * Math.PI;
    const m = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.5, 1, 8, 1, true), new THREE.MeshBasicMaterial({ color: b.accent, transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
    m.position.set(Math.cos(th) * TRACK_R, 0, -Math.sin(th) * TRACK_R);
    m.visible = false;
    m.userData = { h: 0, t: 0 };
    g.add(m);
    bins.push(m);
  }
  let pulse = 0;
  return {
    group: g, est,
    valueAt: (x, z) => trackValueAt(est, x, z),
    /** Höhe des Stegs (Figuren stehen auf den Brettern statt darin) */
    floorAt: (x, z) => (z < 0.3 && Math.abs(Math.hypot(x, z) - TRACK_R) < TRACK_W / 2 ? H0 : 0),
    /** eigene Schätzung markieren (null = keine) */
    setMine(v) {
      mine.visible = v != null;
      if (v != null) { const p = trackPos(est, v); mine.position.set(p.x, 0.4, p.z); }
    },
    /** Einloggen-Fortschritt am Ring (0..1), Position = aktueller Wert */
    preview(v, prog) {
      if (v == null) { if (!mine.userData.locked) mine.visible = false; return; }
      const p = trackPos(est, v);
      mine.visible = true;
      mine.position.set(p.x, 0.4, p.z);
      mine.scale.setScalar(1 + prog * 0.6);
      ringMat.color.set(prog > 0 ? '#ffffff' : '#ffd84a');
    },
    lock(v) { mine.userData.locked = v != null; mine.scale.setScalar(1); ringMat.color.set('#ffd84a'); this.setMine(v); },
    setCorrect(v) {
      corBeam.visible = v != null;
      if (v == null) { if (corSign) { g.remove(corSign); corSign.material.map.dispose(); corSign.material.dispose(); corSign = null; } return; }
      const p = trackPos(est, v);
      corBeam.position.set(p.x, 4.5, p.z);
      if (!corSign) {
        const tex = scaleSignTexture('Richtig', fmtN(v, dec) + unit, { ...(b.sign || {}), paper: '#1f8a52' });
        corSign = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, depthTest: false, fog: false }));
        corSign.material.toneMapped = false;
        const w = host ? 6 : 3.6;
        corSign.scale.set(w, w / tex.userData.aspect, 1);
        corSign.renderOrder = 8;
        g.add(corSign);
      }
      corSign.position.set(p.x, host ? 10.5 : 7.4, p.z);
      pulse = 1;
    },
    /** Teamspiel: aktuelle Team-Schätzung (Median) zeigen; null = aus */
    setTeam(v) {
      if (v === teamV) return;
      teamV = v;
      team.visible = v != null;
      if (teamSign) { g.remove(teamSign); teamSign.material.map.dispose(); teamSign.material.dispose(); teamSign = null; }
      if (v == null) return;
      const p = trackPos(est, v);
      team.position.set(p.x, 0.42, p.z);
      const tex = scaleSignTexture('🤝 Team', fmtN(v, dec) + unit, { ...(b.sign || {}), paper: '#1d5f8f' });
      teamSign = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, depthTest: false, fog: false }));
      teamSign.material.toneMapped = false;
      const w = host ? 5 : 3;
      teamSign.scale.set(w, w / tex.userData.aspect, 1);
      teamSign.renderOrder = 8;
      teamSign.position.set(p.x, host ? 7 : 4.6, p.z);
      g.add(teamSign);
    },
    setBins(arr) {
      const max = arr ? Math.max(1, ...arr) : 1;
      bins.forEach((m, i) => {
        const c = arr ? arr[i] || 0 : 0;
        m.visible = !!arr && c > 0;
        m.userData.t = c ? 0.6 + (c / max) * (host ? 7 : 5) : 0;
      });
    },
    update(dt, t) {
      for (const m of bins) {
        if (!m.visible) continue;
        m.userData.h += (m.userData.t - m.userData.h) * Math.min(1, dt * 3);
        m.scale.y = Math.max(0.01, m.userData.h);
        m.position.y = m.userData.h / 2;
      }
      if (corBeam.visible) {
        pulse = Math.max(0, pulse - dt * 0.8);
        beamMat.opacity = 0.45 + Math.sin(t * 4) * 0.1 + pulse * 0.4;
        corBeam.scale.set(1 + pulse, 1, 1 + pulse);
      }
      if (mine.visible) mine.rotation.z += dt * 1.5;
      if (team.visible) { team.rotation.z -= dt * 0.8; teamMat.opacity = 0.75 + Math.sin(t * 3) * 0.15; }
    },
  };
}

// ---------------------------------------------------------------- Säule mit Fragetafel
function buildPillar(b, quality, compact) {
  const g = new THREE.Group();
  const m = pedestal(b);
  m.castShadow = m.receiveShadow = true;
  g.add(m);
  // Runenband
  const runeBand = new THREE.Mesh(merge([
    place(new THREE.CylinderGeometry(.895,.91,.12,8,1,true),0,1.57,0,0,Math.PI/8),
    place(new THREE.RingGeometry(.34,.405,8,1,Math.PI/8),0,3.225,0,-Math.PI/2),
    place(new THREE.CircleGeometry(.21,8,Math.PI/8),0,3.23,0,-Math.PI/2)
  ]), new THREE.MeshBasicMaterial({ color: b.accent, toneMapped:false }));
  g.add(runeBand);
  // schwebender Kristall
  // Zwei gegeneinander versetzte Sechsecke erzeugen die Facetten
  // des Kristalls. Die Lichtkanten sind direkt in den Eckfarben enthalten.
  const positions=[], colors=[];
  const point = (k,upper) => {
    const a = (k+(upper ? .5:0))*Math.PI/3, radius=upper ? .39:.47;
    return [Math.sin(a)*radius,upper ? .26:-.12,Math.cos(a)*radius];
  };
  const bright=mixHex(b.accent,'#ffffff',.72), dark=mixHex('#381835',b.accent,.15);
  function face(p1,p2,p3,c1,c2,c3) {
    positions.push(...p1,...p2,...p3);
    for(const c of [c1,c2,c3]) colors.push(...col(c).toArray());
  }
  for (let k=0;k<6;k++) {
    const a=point(k,false), b0=point(k+1,false), c=point(k,true), d=point(k+1,true);
    const tint=k%2 ? bright : b.accent;
    face([0,-.8,0],b0,a,dark,tint,dark);
    face(a,b0,c,dark,b.accent,tint);
    face(c,b0,d,bright,dark,b.accent);
    face(c,d,[0,.86,0],k%2 ? b.accent : dark,tint,'#ffffff');
  }
  const jewel = new THREE.BufferGeometry();
  jewel.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  jewel.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
  const crystal = new THREE.Mesh(jewel,new THREE.MeshBasicMaterial({ vertexColors:true, toneMapped:false }));
  crystal.position.y = 4.25;
  g.add(crystal);
  const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: haloTex(), color: b.accent, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
  halo.scale.set(3.2,compact ? 5.2 : 3.2,1);
  crystal.add(halo);
  // Bei halber Sockelhöhe sinkt der Lichtabstand entsprechend.
  const power = (quality === 'high' ? 8 : 6) * (compact ? .32 : 1);
  const light = new THREE.PointLight(b.accent,power,14,1.5);
  light.position.y = 4.45;
  g.add(light);
  // Tafel (immer zur Kamera gedreht)
  const tablet = new THREE.Group();
  tablet.rotation.order = 'YXZ';
  let baseY = 6.6;
  tablet.position.y = baseY;
  const plane = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ transparent: true, fog: false, toneMapped: false }));
  plane.scale.set(8.4, 4.725, 1);
  plane.renderOrder = 4;
  tablet.add(plane);
  const ray = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.6, 2.2, 8, 1, true), new THREE.MeshBasicMaterial({ color: b.accent, transparent: true, opacity: 0.25, blending: THREE.AdditiveBlending, depthWrite: false }));
  ray.position.y = 5.1;
  g.add(ray);
  g.add(tablet);
  return {
    group: g, tablet, plane, baseMaterial: m.material,
    charge(f) {
      halo.scale.set(3.2+f*1.6,(compact?5.2:3.2)+f*1.6,1);
      crystal.scale.setScalar(1+f*.23);
      runeBand.material.color.set(b.accent).lerp(new THREE.Color('#ffe679'),f);
    },
    setTexture(tex) {
      if (plane.material.map) plane.material.map.dispose();
      plane.material.map = tex;
      plane.material.needsUpdate = true;
      const W = 8.4, H = W / (tex.userData && tex.userData.aspect ? tex.userData.aspect : 1.78);
      plane.scale.set(W, H, 1);
      baseY = 4.9 + H / 2;
    },
    setText(title, sub, legend) {
      if (plane.material.map) plane.material.map.dispose();
      const tex = scrollTexture(title, sub, undefined, legend);
      plane.material.map = tex;
      plane.material.needsUpdate = true;
      const W = legend ? 9.4 : 8.4, H = W / tex.userData.aspect;
      plane.scale.set(W, H, 1);
      baseY = 4.9 + H / 2; // Unterkante über dem Kristall
    },
    update(dt, t, cam) {
      crystal.rotation.y += dt * 0.9;
      crystal.position.y = 4.22 + Math.sin(t * 1.6) * 0.12;
      halo.material.opacity = .55 + Math.sin(t * 2.3) * .09;
      light.intensity = power * (1 + Math.sin(t * 2.3) * .12);
      ray.visible = tablet.visible;
      tablet.position.y = baseY + Math.sin(t * 1.1) * 0.08;
      if (cam) {
        const a = Math.atan2(cam.position.x, cam.position.z);
        tablet.rotation.y = a;
        // zur Kamera neigen (von oben besser lesbar)
        const dh = Math.hypot(cam.position.x, cam.position.z);
        tablet.rotation.x = -Math.atan2(cam.position.y - baseY, dh) * 0.75;
        // Kamera dicht an der Tafel (Figur läuft an der Säule vorbei) → ausblenden statt durchfliegen
        const dc = Math.hypot(cam.position.x, cam.position.y - baseY, cam.position.z);
        plane.material.opacity = THREE.MathUtils.smoothstep(dc, 5, 9);
        plane.visible = plane.material.opacity > 0.02;
      }
    },
  };
}

// ---------------------------------------------------------------- Bildtafel an der Wand
/** Frage auf Pergament im Goldrahmen: Tafel mit Schindeldach, Laternen und Steinfüßen */
/**
 * Wand unter der Fragetafel, im Stil des Orts: gemauert mit Sockel, Gesims und Wappenfeld, im Dorf als Fachwerk,
 * in der Schlucht mit Balken. stand: zwischen den Pfosten der frei stehenden Tafel, sonst in der Nische der Rückwand.
 */
function boardWall(b, r, stand, style) {
  const L = [], w = stand ? 8.3 : 8.95, z = stand ? -0.25 : -1.15, t = stand ? 0.8 : 1.2, top = 4.4, f = z + t / 2;
  const { dark, stone, light } = b.stone, gold = '#efbd63', oak = style === 'canyon' ? '#94602f' : '#8d5f3a';
  const box = (x, y, d, bw, bh, bd, c, kind, tilt = 0) => L.push(surf(paintGeo(place(new THREE.BoxGeometry(bw, bh, bd), x, y, d, 0, 0, tilt), mixHex(c, dark, 0.25), c, r, { perFace: 0.03 }), kind));
  const crest = (x, y, s) => { box(x, y, f + 0.1, s, s, 0.22, gold, PLAIN, Math.PI / 4); box(x, y, f + 0.17, s * 0.74, s * 0.74, 0.22, b.accent, PLAIN, Math.PI / 4); };
  if (style === 'village') {
    box(0, 0.7, z, w, 1.4, t + 0.24, light, BRICK);
    box(0, (top + 1.4) / 2, z, w, top - 1.4, t, '#f0dcae', PLASTER);
    for (const x of [-w / 2 + 0.2, -1.5, 1.5, w / 2 - 0.2]) box(x, (top + 1.4) / 2, f, 0.4, top - 1.4, 0.3, oak, WOOD);
    for (const y of [1.55, top - 0.18]) box(0, y, f + 0.03, w, 0.36, 0.34, oak, WOOD);
    for (const s of [-1, 1]) box(s * (w / 4 + 0.65), (top + 1.4) / 2, f - 0.03, 0.3, 3.2, 0.26, oak, WOOD, s * 0.72);
    crest(0, (top + 1.4) / 2 + 0.05, 1.05);
    box(0, top + 0.12, z + 0.1, w, 0.26, t + 0.5, oak, WOOD);
    return L;
  }
  box(0, top / 2, z, w, top, t, stone, BRICK);
  box(0, 0.36, z, w, 0.72, t + 0.4, light, STONE);
  box(0, 0.8, z, w, 0.16, t + 0.52, stone, STONE);
  if (style === 'canyon') {
    for (const x of [-2.9, 0, 2.9]) box(x, (top + 0.88) / 2, f, 0.42, top - 0.88, 0.3, oak, WOOD);
    for (const s of [-1, 1]) box(s * 1.45, (top + 0.88) / 2, f - 0.03, 0.3, 3.7, 0.22, oak, WOOD, s * 0.72);
    crest(0, 2.7, 1.05);
    box(0, top + 0.12, z + 0.1, w, 0.34, t + 0.5, oak, WOOD);
    return L;
  }
  for (const [x, bw] of [[0, 2.9], [-3, 1.9], [3, 1.9]]) { // Felder mit erhabenem Rahmen
    box(x, 2.55, f - 0.02, bw, 2.5, 0.2, light, STONE);
    box(x, 2.55, f + 0.04, bw - 0.4, 2.1, 0.16, mixHex(stone, dark, 0.3), STONE);
    crest(x, 2.55, x ? 0.62 : 1.15);
  }
  for (const x of [-3, -1, 1, 3]) box(x, top - 0.24, f + 0.14, 0.42, 0.5, 0.4, light, STONE); // Konsolen unter dem Gesims
  box(0, top + 0.16, z + 0.12, w, 0.34, t + 0.66, light, STONE);
  box(0, top + 0.38, z + 0.12, w, 0.1, t + 0.74, gold, PLAIN);
  return L;
}
function buildQuestionBoard(desc, b, r, life, side = QUESTION_SIDE, stand = true, wallMat = null, style = '') {
  const g = new THREE.Group();
  const d = sideDir(side);
  g.position.copy(d).multiplyScalar(A - 1.6);
  g.rotation.y = Math.atan2(-d.x, -d.z);
  const woodC = mixHex(b.sign?.edge || '#5a3218', '#8a5a2c', 0.35), W = 8.2, PX = W / 2 + 0.42, PH = 7.9 + UP;
  // Wuchtiges Gestell: Steinfüße, geschnitzte Pfosten mit Goldbändern, Balken mit Dach und Laternen
  const L = [], gold = [], lamps = [], roof = [];
  const wd = (geo) => L.push(paintGeo(geo, mixHex(woodC, '#ffcf8a', 0.06), mixHex(woodC, '#ffcf8a', 0.4), r, { perFace: 0.05 }));
  const st = (geo) => L.push(paintGeo(geo, b.stone.dark, b.stone.light, r, { perFace: 0.06 }));
  const brass = (geo) => gold.push(paintGeo(geo, '#a8641c', '#ffd873', r, { perFace: 0.04 }));
  const roofCol = mixHex('#2459b0', b.accent, 0.18);
  for (const s of [-1, 1]) {
    const x = s * PX;
    st(place(new THREE.CylinderGeometry(0.62, 0.92, 0.8, 8), x, 0.4, -0.25, 0, Math.PI / 8));
    st(place(new THREE.CylinderGeometry(0.72, 0.68, 0.24, 8), x, 0.9, -0.25, 0, Math.PI / 8));
    wd(place(new THREE.BoxGeometry(0.62, PH - 0.9, 0.62), x, (PH + 0.9) / 2, -0.25));
    for (const y of [1.2, 3.9, PH - 0.45]) brass(place(new THREE.BoxGeometry(0.76, 0.22, 0.76), x, y, -0.25));
    // geschwungene Hörner am Balkenende
    wd(place(new THREE.ConeGeometry(0.3, 1.5, 6), x + s * 1.0, PH + 0.42, -0.25, 0, 0, -s * 1.05));
    brass(place(new THREE.ConeGeometry(0.16, 0.55, 6), x + s * 1.72, PH + 0.84, -0.25, 0, 0, -s * 1.05));
    // Laterne
    brass(place(new THREE.BoxGeometry(0.62, 0.09, 0.09), x + s * 0.55, 5.6 + UP, 0.1));
    brass(place(new THREE.ConeGeometry(0.3, 0.32, 6), x + s * 0.74, 5.35 + UP, 0.1));
    brass(place(new THREE.CylinderGeometry(0.2, 0.13, 0.12, 6), x + s * 0.74, 4.58 + UP, 0.1));
    lamps.push(place(new THREE.CylinderGeometry(0.2, 0.17, 0.58, 6), x + s * 0.74, 4.92 + UP, 0.1));
  }
  wd(place(new THREE.BoxGeometry(W + 2.3, 0.62, 0.72), 0, PH + 0.1, -0.25));
  brass(place(new THREE.BoxGeometry(W + 1.6, 0.1, 0.8), 0, PH + 0.42, -0.25));
  for (const s of [-1, 1]) {
    const slope = new THREE.BoxGeometry(W + 1.9, 0.18, 1.25), uv = slope.attributes.uv;
    for (let j = 0; j < uv.count; j++) uv.setXY(j, uv.getX(j) * 6, uv.getY(j) * 1.2);
    roof.push(paintGeo(place(slope, 0, PH + 0.86, -0.25 + s * 0.5, s * 0.72), mixHex(roofCol, '#1a0a26', 0.3), roofCol, r, { perFace: 0.04 }));
  }
  brass(place(new THREE.CylinderGeometry(0.12, 0.12, W + 2.1, 6), 0, PH + 1.28, -0.25, 0, 0, Math.PI / 2));
  const post = new THREE.Group(); // in Höfen und Hallen hängt die Tafel an der vorhandenen Architektur
  post.visible = stand;
  g.add(post);
  const frame = new THREE.Mesh(merge(L), new THREE.MeshLambertMaterial({ vertexColors: true }));
  const trim = new THREE.Mesh(merge(gold), new THREE.MeshLambertMaterial({ vertexColors: true, emissive: '#7a4310', emissiveIntensity: 0.35 }));
  const tiles = new THREE.Mesh(merge(roof), new THREE.MeshLambertMaterial({ vertexColors: true, map: roofTexture() }));
  const glass = new THREE.Mesh(merge(lamps.map((x) => solidColor(x, '#ffffff'))), new THREE.MeshBasicMaterial({ color: b.torch ? mixHex(b.torch[1], b.torch[0], 0.25) : '#ffd070' }));
  frame.castShadow = tiles.castShadow = true;
  post.add(frame, trim, tiles, glass);
  if (wallMat) {
    const wall = new THREE.Mesh(surfaceUV(merge(boardWall(b, r, stand, style))), wallMat);
    wall.castShadow = wall.receiveShadow = true;
    g.add(wall);
  }
  const scroll = new THREE.Group();
  g.add(scroll);
  const mats = [frame.material];
  let qplane = null;
  const mount = (tex) => {
    for (const c of [...scroll.children]) { scroll.remove(c); disposeDeep(c); }
    const H = W / (tex.userData && tex.userData.aspect ? tex.userData.aspect : 1.78);
    const cy = PH - 0.35 - H / 2;
    const plane = new THREE.Mesh(new THREE.PlaneGeometry(W, H), new THREE.MeshBasicMaterial({ map: tex, transparent: true, toneMapped: false }));
    plane.position.set(0, cy, 0.2);
    plane.userData.question = true;
    qplane = plane;
    const back = new THREE.Mesh(new THREE.BoxGeometry(W - 0.2, H - 0.2, 0.26), new THREE.MeshLambertMaterial({ color: '#3a1d10' }));
    back.position.set(0, cy, 0.05);
    back.castShadow = true;
    scroll.add(plane, back);
  };
  mount(scrollTexture(desc.title || '', '', undefined, null));
  if (desc.rawTitle && needsRich(desc.rawTitle)) {
    scrollRich(desc.rawTitle, '').then((tx) => { if (!tx) return; if (!life.alive) { tx.dispose(); return; } mount(tx); }).catch((e) => console.warn(e));
  }
  const light = new THREE.PointLight('#fff2d8', 4, 10, 1.5);
  light.position.set(0, 6 + UP, 3);
  g.add(light);
  return {
    group: g, get plane() { return qplane; }, mats,
    /** neuer Text auf der Rolle (Skala mit mehreren Aussagen: nächste Aussage) */
    setText(title, sub, raw) {
      mount(scrollTexture(title || '', sub || '', undefined, null));
      if (raw && needsRich(raw)) scrollRich(raw, sub || '').then((tx) => { if (!tx) return; if (!life.alive) { tx.dispose(); return; } mount(tx); }).catch((e) => console.warn(e));
    },
  };
}

/** Kamera der Schüler: mittig hinter der Figur, so hoch, dass andere Figuren nie die Sicht verdecken; Hochformat höher und weiter weg */
export function studentCamRig(aspect) {
  const a = Number.isFinite(aspect) && aspect > 0 ? aspect : 1;
  const t = Math.min(1, Math.max(0, (a - 0.55) / 0.75)); // 0 = schmal, 1 = breit
  return { dist: 16 - t * 5, h0: 14 - t * 6.2, fov: a < 0.6 ? 76 : a < 0.8 ? 68 : a < 1.2 ? 60 : 52 };
}
/** Bildtafel: großer Goldrahmen auf Steinsockel an der Schrägwand zwischen zwei Toren (links vorn) */
function buildImageBoard(url, stoneMat, onLoad) {
  const g = new THREE.Group();
  const d = sideDir(IMAGE_SIDE);
  g.position.copy(d).multiplyScalar(A - 1.7);
  g.rotation.y = Math.atan2(-d.x, -d.z);
  const frameMat = new THREE.MeshLambertMaterial({ color: '#6b4520' });
  const goldMat = new THREE.MeshLambertMaterial({ color: '#d9a640', emissive: '#3a2a08' });
  const img = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ color: '#2a2320', toneMapped: false, fog: false }));
  img.position.set(0, 3.6, 0.2);
  img.userData.zoom = url;
  const frame = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 0.3), frameMat);
  frame.position.set(0, 3.6, 0.02);
  const trim = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 0.1), goldMat);
  trim.position.set(0, 3.6, 0.1);
  // Sockel: zwei Steinpfeiler + Platte, wachsen mit der Bildbreite mit
  const postGeo = solidColor(new THREE.BoxGeometry(0.7, 1, 0.7), '#ffffff');
  const postL = new THREE.Mesh(postGeo, stoneMat), postR = new THREE.Mesh(postGeo, stoneMat);
  const slab = new THREE.Mesh(solidColor(new THREE.BoxGeometry(1, 0.45, 0.9), '#ffffff'), stoneMat);
  for (const m of [postL, postR, slab]) m.castShadow = true;
  g.add(postL, postR, slab, frame, trim, img);
  const light = new THREE.PointLight('#fff2d8', 7, 16, 1.4);
  g.add(light);
  const fit = (w, h) => {
    // groß genug, dass man Details erkennt (die Wand ist ~17 breit); Antippen zeigt es zusätzlich bildschirmfüllend
    const maxW = 13, maxH = 8.5;
    const s = Math.min(maxW / w, maxH / h);
    const W = w * s, H = h * s;
    const bottom = 1.3;
    img.scale.set(W, H, 1);
    frame.scale.set(W + 0.7, H + 0.7, 1);
    trim.scale.set(W + 0.28, H + 0.28, 1);
    const cy = bottom + H / 2;
    img.position.y = frame.position.y = trim.position.y = cy;
    const px = Math.max(1.2, W / 2 - 1.2);
    postL.scale.y = postR.scale.y = bottom - 0.25; postL.position.set(-px, (bottom - 0.25) / 2 + 0.4, -0.05); postR.position.set(px, (bottom - 0.25) / 2 + 0.4, -0.05);
    slab.scale.x = W * 0.75; slab.position.set(0, 0.22, -0.05);
    light.position.set(0, cy + H / 2 + 1.2, 4.5);
  };
  fit(4, 3);
  new THREE.TextureLoader().load(url, (tex) => {
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 16; // wird auf das Maximum der Grafikkarte begrenzt – schräg betrachtet bleibt es scharf
    img.material.map = tex;
    img.material.color.set('#ffffff');
    img.material.needsUpdate = true;
    fit(tex.image.width || 4, tex.image.height || 3);
    if (onLoad) onLoad();
  });
  return { group: g, img };
}

// ---------------------------------------------------------------- Raum zusammensetzen
// ---------------------------------------------------------------- Runen-Brunnen (Wortwolke)
const WELL_R = 2.25; // Innenradius des Beckens
const CLOUD_W = 2048, CLOUD_H = 1152;
/**
 * Wortwolke als Tafel (gleiches Layout und gleiche Farben wie die Wortwolke auf dem Beamer).
 * draw(list) zeichnet neu und liefert die Wort-Kästen (Canvas-Pixel) zum Anklicken.
 */
function cloudBoard(host) {
  const c = canvas(CLOUD_W, CLOUD_H);
  const ctx = c.getContext('2d');
  const tex = texFrom(c, 1, true);
  tex.anisotropy = 4;
  let boxes = [];
  const R = 70, M = 24;
  let placed = [], previous = null, start = 0, lastFrame = 0;
  function draw(list) {
    const W = CLOUD_W - 2 * M - 90, H = CLOUD_H - 2 * M - 90;
    previous = host && placed.length && list.length && !matchMedia('(prefers-reduced-motion: reduce)').matches
      ? new Map(placed.map(p => [cloudKey(p.w.w), p])) : null;
    placed = cloudLayout(list, W, H, (t, size, weight) => { ctx.font = `${weight} ${size}px ${CLOUD_FONT}`; return ctx.measureText(t).width; }, 2.6, host);
    start = performance.now();
    if (placed.length) paint(start);
    return placed.length;
  }
  function paint(now) {
    lastFrame = now;
    const t = Math.min(1, (now - start) / 850);
    if (t >= 1) previous = null;
    const progress = previous ? t * t * (3 - 2 * t) : 1;
    ctx.clearRect(0, 0, CLOUD_W, CLOUD_H);
    // helle Tafel mit Leuchtrand (deckend, damit nichts durch die Wörter schimmert)
    ctx.save();
    ctx.shadowColor = 'rgba(160,220,255,.9)'; ctx.shadowBlur = 40;
    ctx.fillStyle = '#ffffff';
    ctx.beginPath(); ctx.roundRect(M, M, CLOUD_W - 2 * M, CLOUD_H - 2 * M, R); ctx.fill();
    ctx.restore();
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    boxes = [];
    for (const p of placed) {
      ctx.save();
      const old = previous?.get(cloudKey(p.w.w));
      const mix = (a, b) => a + (b - a) * progress;
      const x = CLOUD_W / 2 + (old ? mix(old.x, p.x) : p.x);
      const y = CLOUD_H / 2 + (old ? mix(old.y, p.y) : p.y);
      const size = old ? mix(old.size, p.size) : p.size;
      if (!old) ctx.globalAlpha = progress;
      ctx.translate(x, y);
      if (p.vert) ctx.rotate(-Math.PI / 2);
      ctx.font = `${p.weight} ${size}px ${CLOUD_FONT}`;
      ctx.fillStyle = cloudColor(p.w.w);
      ctx.fillText(p.w.w, 0, size * 0.04);
      ctx.restore();
      const dx = (p.box.x1 - p.box.x0) * size / (2 * p.size), dy = (p.box.y1 - p.box.y0) * size / (2 * p.size);
      boxes.push({ w: p.w.w, x0: x - dx, x1: x + dx, y0: y - dy, y1: y + dy });
    }
    tex.needsUpdate = true;
  }
  function animate(now) {
    if (previous && now - lastFrame >= 1000 / 30) paint(now);
  }
  /** Wort an einer Stelle der Tafel (uv wie beim Raycast, 0..1, v nach oben) */
  function wordAt(uv) {
    const x = uv.x * CLOUD_W, y = (1 - uv.y) * CLOUD_H;
    const b = boxes.find((o) => x >= o.x0 && x <= o.x1 && y >= o.y0 && y <= o.y1);
    return b ? b.w : null;
  }
  return { tex, draw, animate, wordAt };
}
/**
 * Brunnen statt Säule: Steinbecken mit magischem Wasser (Runenkreis dreht sich), Lichtsäule,
 * darüber schwebt die Wortwolke der Klasse (wie auf dem Beamer). setWords(list) aktualisiert,
 * splash(fromX, fromZ, text) lässt ein eingeworfenes Wort als Rune hineinfliegen.
 */
function buildWell(b, stoneMat, host) {
  const g = new THREE.Group();
  // Becken: Profil drehen (innen hoch, über den Rand, außen runter)
  const prof = [[WELL_R, 0.3], [WELL_R, 0.95], [WELL_R + 0.18, 1.08], [WELL_R + 0.5, 1.08], [WELL_R + 0.62, 0.95], [WELL_R + 0.78, 0.0]].map(([x, y]) => new THREE.Vector2(x, y));
  const basinGeo = new THREE.LatheGeometry(prof, 16);
  const basinMat = stoneMat.clone(); basinMat.side = THREE.DoubleSide;
  const basin = new THREE.Mesh(solidColor(basinGeo, '#ffffff'), basinMat);
  basin.castShadow = basin.receiveShadow = true;
  // Sockelstufe + 8 Runensteine auf dem Rand
  const L = [place(new THREE.CylinderGeometry(WELL_R + 1.25, WELL_R + 1.4, 0.3, 16), 0, 0.15, 0)];
  for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2; L.push(place(new THREE.BoxGeometry(0.5, 0.55, 0.4), Math.cos(a) * (WELL_R + 0.34), 1.3, Math.sin(a) * (WELL_R + 0.34), 0, -a, 0)); }
  const deco = new THREE.Mesh(merge(L.map((x) => solidColor(x, '#ffffff'))), stoneMat);
  deco.castShadow = deco.receiveShadow = true;
  const glowStones = new THREE.Group();
  const runeMat = new THREE.MeshBasicMaterial({ color: b.accent || '#8ff0ff', transparent: true, opacity: 0.9 });
  for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2; const m = new THREE.Mesh(new THREE.PlaneGeometry(0.28, 0.32), runeMat); m.position.set(Math.cos(a) * (WELL_R + 0.1), 1.3, Math.sin(a) * (WELL_R + 0.1)); m.lookAt(0, 1.3, 0); glowStones.add(m); }
  // magisches Wasser: Strudel, drehender Runenkreis, Glühen zur Mitte
  const waterMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, toneMapped: false,
    uniforms: { uTime: U.uTime, cA: { value: col(mixHex(b.accent || '#7fd8ff', '#0a1840', 0.55)) }, cB: { value: col(b.accent || '#7fd8ff') }, uPulse: { value: 0 } },
    vertexShader: 'varying vec2 vU; void main(){ vU = uv * 2. - 1.; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: `uniform float uTime, uPulse; uniform vec3 cA, cB; varying vec2 vU;
      float h(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float n2(vec2 p){ vec2 i = floor(p), f = fract(p); vec2 u = f*f*(3.-2.*f); return mix(mix(h(i), h(i+vec2(1,0)), u.x), mix(h(i+vec2(0,1)), h(i+vec2(1,1)), u.x), u.y); }
      void main(){ float d = length(vU); float a = atan(vU.y, vU.x);
        float sw = n2(vec2(a * 2.5 + d * 6. - uTime * 1.4, d * 4.)) * .6 + n2(vU * 5. + uTime * .3) * .4;
        vec3 c = mix(cA, cB, sw * (1. - d * .6));
        float ringR = .72; float ring = smoothstep(.035, 0., abs(d - ringR)) + smoothstep(.025, 0., abs(d - .52)) * .6;
        float ra = a + uTime * .35; float glyph = step(.55, h(vec2(floor(ra * 12. / 6.2831), 3.))) * smoothstep(.06, .0, abs(d - .62)) * step(.3, fract(ra * 12. / 6.2831 * 1.) );
        c += cB * (ring + glyph) * (.7 + uPulse * 2.);
        c += vec3(1.) * pow(max(0., 1. - d * 2.2), 3.) * (.15 + uPulse * 1.5);
        gl_FragColor = vec4(c, .95);
        #include <colorspace_fragment>
      }`,
  });
  const water = new THREE.Mesh(new THREE.CircleGeometry(WELL_R, 40), waterMat);
  water.rotation.x = -Math.PI / 2; water.position.y = 0.72;
  // Lichtsäule (wird beim Einwerfen hell)
  const beamMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, toneMapped: false,
    uniforms: { uTime: U.uTime, c: { value: col(b.accent || '#8ff0ff') }, uI: { value: 0.35 } },
    vertexShader: 'varying vec2 vU; void main(){ vU = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: `uniform float uTime, uI; uniform vec3 c; varying vec2 vU;
      void main(){ float f = pow(max(0., 1. - vU.y), 1.6) * (.6 + .4 * sin(vU.x * 6.2831 * 3. + uTime * 2. - vU.y * 8.));
        gl_FragColor = vec4(c * f * uI, 1.);
        #include <colorspace_fragment>
      }`,
  });
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.6, 5, 24, 1, true), beamMat);
  beam.position.y = 0.72 + 2.5;
  const motes = particles('sparkle', 60, b.accent || '#ffffff', { r: 2.2, h: 8 });
  motes.position.y = 0.8;
  const light = new THREE.PointLight(b.accent || '#8ff0ff', 6, 12, 1.6);
  light.position.y = 2;
  g.add(basin, deco, glowStones, water, beam, motes, light);

  // schwebende Wortwolke: eine Tafel, die sich immer zur Kamera dreht – auf Handy und Beamer gleich
  const board = cloudBoard(host);
  const cloudMat = new THREE.SpriteMaterial({ map: board.tex, transparent: true, depthWrite: false, fog: false, toneMapped: false, opacity: 0 });
  const cloud = new THREE.Sprite(cloudMat);
  cloud.renderOrder = 12;
  // Beamer schaut von weit oben über den ganzen Raum: große Tafel; Handy: gut lesbar über dem Brunnen
  const CW = host ? 38 : 11, CY = host ? 12 : 6.9;
  cloud.position.set(0, CY, 0);
  cloud.scale.set(0.01, 0.01, 1);
  cloud.visible = false;
  g.add(cloud);
  let sig = '', shown = 0, pop = 0;
  let pending = null, next = 0;
  const norm = (w) => String(w || '').trim().toLowerCase();
  function setWords(list) {
    const l = (list || []).filter((e) => norm(e.w)).map((e) => ({ w: String(e.w).trim(), n: e.n || 1 }));
    const k = JSON.stringify(l);
    if (k === sig) return;
    sig = k;
    if (host && l.length && performance.now() < next) { pending = l; return; }
    applyWords(l);
  }
  function applyWords(list) {
    pending = null;
    const had = shown;
    shown = board.draw(list);
    if (host) next = shown ? performance.now() + CLOUD_INTERVAL : 0;
    else if (shown && had) pop = 0.35;
  }
  // eingeworfene Runen (fliegen von der Figur in den Brunnen)
  const flyMat = new THREE.SpriteMaterial({ map: haloTex(), color: b.accent || '#8ff0ff', transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
  const flying = [];
  let pulse = 0;
  function splash(fx, fz, fy = 2) {
    const s = new THREE.Sprite(flyMat); s.scale.setScalar(1.4);
    g.add(s);
    flying.push({ s, fx, fz, fy, t: 0 });
  }
  function update(dt, t) {
    if (host) {
      const now = performance.now();
      if (pending && now >= next) applyWords(pending);
      else board.animate(now);
    }
    const want = shown ? 1 : 0;
    cloudMat.opacity += (want - cloudMat.opacity) * Math.min(1, dt * 4);
    cloud.visible = cloudMat.opacity > 0.01;
    pop = Math.max(0, pop - dt);
    const sc = (0.85 + 0.15 * cloudMat.opacity) * (1 + Math.sin(Math.min(1, pop / 0.35) * Math.PI) * 0.025);
    cloud.scale.set(CW * sc, CW * (CLOUD_H / CLOUD_W) * sc, 1);
    cloud.position.y = CY + Math.sin(t * 0.8) * 0.12;
    for (let i = flying.length - 1; i >= 0; i--) {
      const f = flying[i]; f.t += dt / 0.8;
      if (f.t >= 1) { g.remove(f.s); flying.splice(i, 1); pulse = 1; continue; }
      const e = f.t;
      f.s.position.set(f.fx * (1 - e), f.fy + Math.sin(e * Math.PI) * 3 - e * (f.fy - 0.8), f.fz * (1 - e));
      f.s.scale.setScalar(1.4 * (1 - e * 0.5));
    }
    pulse = Math.max(0, pulse - dt * 1.2);
    waterMat.uniforms.uPulse.value = pulse;
    beamMat.uniforms.uI.value = 0.22 + pulse * 1.4;
    light.intensity = 6 + pulse * 18;
    glowStones.children.forEach((m, i) => { m.scale.setScalar(1 + 0.15 * Math.sin(t * 3 + i)); });
  }
  return { group: g, setWords, splash, update, sprites: () => (shown ? [cloud] : []), wordAt: board.wordAt, get count() { return shown; } };
}

/**
 * Rahmen der Lesestation. Hinter der begehbaren Fläche in die Felswand
 * eingelassen, gemeinsam mit den Felsen gezeichnet.
 */
function addReadingHall(list, b, plan) {
  const stone = b.stone, gold = '#e5b467', dark = '#453445';
  const r = rng(plan.seed ^ 917);
  const add = (g, x,y,z, base, top, tilt=0) => {
    place(g,x,y,z,0,0,tilt);
    g.rotateY(-plan.qSide*Math.PI/4);
    list.push(paintGeo(g,base,top,r,{perFace:.045}));
  };
  const box = (x,y,w,h,d,base,top,z=-20.8,tilt=0) =>
    add(new THREE.BoxGeometry(w,h,d), x,y,z, base,top,tilt);
  for (const sign of [-1,1]) {
    const x = sign*5.45;
    box(x,.65,2.1,1.3,1.85,stone.dark,stone.stone);
    for (let j=0; j<5; j++) {
      add(new THREE.CylinderGeometry(.85,.91,1.39+UP/5,8),x,2+UP/10+j*(1.41+UP/5),-20.8,stone.dark,stone.light);
    }
    for (const h of [1.35,7.9+UP,8.65+UP]) {
      box(x,h,1.98,.32,1.86,dark,stone.light);
      box(x,h+.16,2,.09,1.88,'#9b562e',gold);
    }
    box(x,5.75+UP,.85,3.8,.12,dark,b.accent,-19.88);
    box(x,5.9+UP,.56,.56,.14,gold,'#ffe9ae',-19.78,Math.PI/4);
    box(x,3.9+UP,.61,.61,.07,dark,b.accent,-19.88,Math.PI/4);
    add(new THREE.ConeGeometry(.91,1.75,4),x,9.6+UP,-20.8,stone.dark,stone.light);
    box(sign*2.7,9.69+UP,5.95,.58,1.65,stone.dark,stone.light,-20.8,-sign*.29);
    box(sign*2.7,9.51+UP,5.95,.11,1.73,'#895230',gold,-20.8,-sign*.29);
  }
  box(0,8.94+UP,11.3,.52,1.46,stone.dark,stone.stone);
  box(0,9.98+UP,1.68,1.68,1.84,dark,gold,-20.74,Math.PI/4);
  box(0,9.98+UP,1.24,1.24,1.88,stone.dark,dark,-20.74,Math.PI/4);
  add(new THREE.OctahedronGeometry(.69),0,9.98+UP,-19.76,b.accent,'#fff5b9');
}

export function buildRoom(desc) {
  const b = desc.biome;
  const quality = desc.quality || 'low';
  const hi = quality === 'high'; foliageDetail(hi);
  const r = rng(hashStr(desc.key || 'room'));
  const group = new THREE.Group();
  const updaters = [];
  const standard = desc.options ? optionSides(desc.options.length, !!desc.image) || [] : [];
  const plan = blueprint(desc, standard, A, hashStr(desc.key || 'room'));
  const market = plan.name==='market';
  const temple = plan.name==='temple';
  const canyon = plan.name==='canyon';
  const village = plan.name==='village';
  const court = market || temple || canyon || village || plan.name==='castle' ? courtyardPlan(plan.name,plan.sides,!!desc.image) : null;
  if (court) {
    plan.court = court;
    plan.limits = [A,Infinity,court.west,Infinity,court.back,Infinity,court.west,Infinity];
    for (const gate of Object.values(court.gates)) {
      const d = sideDir(gate.side);
      gate.tx = gate.x - d.x*(A-RUNE_D);
      gate.tz = gate.z - d.z*(A-RUNE_D);
    }
  }
  const { sides, limits, qSide, adventure } = plan;
  plan.seed = hashStr(desc.key || 'room');
  plan.deck = desc.scale ? votingDeck(SCALE_R,adventure) : desc.rank ? votingDeck(RANK_R,false) : desc.carry ? votingDeck(RANK_R,false,carrySpan(desc.carry.fields.length)) : null;
  plan.track = !!desc.est;
  plan.multi = !!desc.multi;
  plan.paths = [];
  if (adventure) {
    const width = plan.cooperative ? 1.36 : .94;
    for (const sign of [-1,1]) for (let i=0;i<=60;i++) {
      const a = i*Math.PI/60;
      if (desc.scale) plan.paths.push([sign*5.7*Math.sin(a*.66),1.2+6.6*Math.cos(a),width]);
      else if (plan.cooperative || !sides.length) plan.paths.push([sign*7*Math.sin(a),7*Math.cos(a),width]);
    }
    if (market) for (let i=0;i<80;i++) {
      const t=i/80;
      plan.paths.push([-.8+2*Math.sin(t*5)-6*t*t,16*t,width]);
      plan.paths.push([-18*t,-9*t+Math.sin(t*6),width]);
    }
    if ((temple || court?.taper) && !court.gates[3]) for (let i=0;i<80;i++) {
      const t=i/80;
      plan.paths.push([-1.5*t+1.6*Math.sin(5*t),t*18,width]);
    }
    if (court) for (const {tx,tz} of Object.values(court.gates)) {
      for (let j=9;j<=85;j++) plan.paths.push([tx*j/85,tz*j/85,1.3]);
    }
    if (sides.length) {
      const q = sideDir(qSide);
      for (let i=4; i<19; i+=.21) plan.paths.push([q.x*i,q.z*i,.75]);
    }
  }
  const GS = desc.finish ? [] : court ? sides : [...new Set([...(adventure ? [ENTRY_SIDE] : BASE_GATES), ...sides])].sort((a,b) => a-b);
  const life = { alive: true }; // nachgeladene Schilder (Formeln/Bilder) nur einbauen, solange der Raum lebt
  const optBySide = new Map(sides.map((k, i) => [k, desc.options[i]]));

  // Licht
  const hemi = new THREE.HemisphereLight(b.hemi[0], b.hemi[1], b.hemi[2]);
  const sun = new THREE.DirectionalLight(b.sun[0], b.sun[1]);
  sun.position.set(...b.sky.sunDir).normalize().multiplyScalar(40);
  if (sun.position.y < 12) sun.position.y = 12;
  if (hi) {
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    const sc = sun.shadow.camera;
    sc.left = sc.bottom = -22; sc.right = sc.top = 22; sc.near = 5; sc.far = 90;
    sun.shadow.bias = -0.0006;
    sun.shadow.normalBias = 0.04;
  }
  // Gegenlicht (Kontur): aus der Gegenrichtung der Sonne, in der Komplementärfarbe des Himmels – gibt Figuren,
  // Toren und Bäumen einen Lichtsaum und Tiefe; ohne Schatten (billig)
  const rim = new THREE.DirectionalLight(mixHex(b.sky.mid || '#a9d6f2', b.sky.top || '#3f86d8', 0.35), b.sun[1] * 0.45);
  rim.position.set(-sun.position.x, Math.max(10, sun.position.y * 0.6), -sun.position.z);
  group.add(hemi, sun, sun.target, rim);

  // Himmel + Fernsicht
  const sky = new THREE.Mesh(new THREE.SphereGeometry(300, 32, 16), skyMaterial(b.sky));
  sky.renderOrder = -10;
  sky.frustumCulled = false;
  group.add(sky);
  const mount = new THREE.Mesh(new THREE.CylinderGeometry(120, 120, 46, 48, 1, true), new THREE.MeshBasicMaterial({ map: mountainTexture(b, r), transparent: true, side: THREE.BackSide, fog: false, depthWrite: false }));
  mount.position.y = 14;
  mount.renderOrder = -9;
  group.add(mount);
  if (plan.adventure && desc.stop) addLandmarks(group,desc.stop,b.fog[0]);

  // Gelände außerhalb (Hügel), darunter evtl. Wasser/Lava
  // Unter der ausgesparten Ecke des L muss die Landschaft bis an die Stände reichen.
  const terr = new THREE.RingGeometry(market ? 4 : A - 1.5, 100, 72, 18);
  terr.rotateX(-Math.PI / 2);
  {
    const pos = terr.attributes.position, uv = terr.attributes.uv;
    const colors = new Float32Array(pos.count * 3);
    const low = col(b.ground.base), high = col(b.rock.base), dark = col(b.ground.dark), sand = col(b.terrain?.sea ? '#e6d39a' : b.ground.dark), tmp = new THREE.Color();
    const T = b.terrain || { hill: 3, far: 12 };
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), z = pos.getZ(i), d = Math.hypot(x, z);
      const n = fbm2(x * 0.05 + 3, z * 0.05 + 7);
      let y = (n * 2 - 0.55) * T.hill * THREE.MathUtils.smoothstep(d, A + 1, A + 12) + THREE.MathUtils.smoothstep(d, 40, 95) * T.far * (0.6 + n);
      if (T.sea) y = (n * 2 - 0.9) * T.hill * THREE.MathUtils.smoothstep(d, A + 1, A + 12) - THREE.MathUtils.smoothstep(d, 26, 44) * 3 + THREE.MathUtils.smoothstep(d, 70, 95) * 6 * n;
      if (b.liquid && !T.sea) y -= THREE.MathUtils.smoothstep(d, 30, 40) * (1 - THREE.MathUtils.smoothstep(d, 55, 70)) * 4 * (n + 0.2);
      if (d < A + 1 || (court && Math.abs(x)<27 && Math.abs(z)<27)) y = -0.05;
      for (const k of GS) { // unter den Gängen eben
        const dd = sideDir(k), tt = sideTan(k);
        const al = dd.x * x + dd.z * z, ac = Math.abs(tt.x * x + tt.z * z);
        if (al > A - 2 && al < A + CL + 6 && ac < GW / 2 + 6) {
          const f = THREE.MathUtils.smoothstep(ac, GW / 2 + 6, GW / 2 + 2.5) * THREE.MathUtils.smoothstep(al, A + CL + 6, A + CL + 2);
          y = y + (-0.05 - y) * f;
        }
      }
      pos.setY(i, y);
      uv.setXY(i, x / 7, z / 7);
      const hgt = THREE.MathUtils.clamp(y / (T.hill + 3), 0, 1);
      tmp.copy(dark).lerp(low, THREE.MathUtils.clamp(0.4 + n, 0, 1)).lerp(high, hgt * 0.7);
      if (b.liquid && y < (b.liquid.y || 0) + 0.6 && !b.liquid.lava && !b.liquid.ice) tmp.lerp(sand, 0.7);
      colors[i * 3] = tmp.r; colors[i * 3 + 1] = tmp.g; colors[i * 3 + 2] = tmp.b;
    }
    terr.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    terr.computeVertexNormals();
  }
  const terrMesh = new THREE.Mesh(terr, groundMaterial(new THREE.MeshLambertMaterial({ vertexColors: true }), b, soil(b, ''), null, hi));
  terrMesh.receiveShadow = hi;
  group.add(terrMesh);
  if (b.liquid) {
    const lq = new THREE.Mesh(new THREE.CircleGeometry(160, 48), liquidMaterial(b.liquid));
    lq.rotation.x = -Math.PI / 2;
    lq.position.y = b.liquid.y ?? -0.3;
    group.add(lq);
  }

  // Boden des Raums
  const earth = soil(b, court ? plan.name : '');
  const floorTex = paintFloor(b, hi ? 2048 : 1024, r, quality, GS, optBySide, plan, earth);
  let floorGeo;
  if (court?.taper) {
    const {west,taper:{start,half,end}}=court;
    const shape=new THREE.Shape();
    shape.moveTo(-west-1,A+1);
    shape.lineTo(west+1,A+1);
    shape.lineTo(west+1,-start);
    shape.lineTo(half+1,-end);
    shape.lineTo(half+1,-end-1);
    shape.lineTo(-half-1,-end-1);
    shape.lineTo(-half-1,-end);
    shape.lineTo(-west-1,-start);
    floorGeo=new THREE.ShapeGeometry(shape);
  } else if (market) {
    // Der Boden endet unter den Ständen an der Innenecke des L.
    const {west,back,corner} = court;
    const shape = new THREE.Shape();
    shape.moveTo(-west-1,A+1);
    shape.lineTo(west+1,A+1);
    shape.lineTo(west+1,-corner.z-2.5);
    shape.lineTo(corner.x+2.5,-corner.z-2.5);
    shape.lineTo(corner.x+2.5,-back-1);
    shape.lineTo(-west-1,-back-1);
    floorGeo = new THREE.ShapeGeometry(shape);
  } else floorGeo = court ? new THREE.PlaneGeometry(2*court.west+2,A+court.back+2) : new THREE.CircleGeometry(R8 + 0.6, 8, Math.PI / 8);
  floorGeo.rotateX(-Math.PI / 2);
  if (court && !market && !court.taper) floorGeo.translate(0,0,(court.back-A)/2);
  // Der Rand reicht 60 cm unter die Mauer. Die UVs müssen trotzdem
  // dieselben Weltkoordinaten verwenden wie Wege, Runen und Trittsteine.
  const { position: fp, uv: fuv } = floorGeo.attributes;
  for (let i=0; i<fp.count; i++) fuv.setXY(i,.5+fp.getX(i)/(2*R8),.5-fp.getZ(i)/(2*R8));
  const floorMat = groundMaterial(new THREE.MeshLambertMaterial({ map: floorTex.map }), b, earth, floorTex.mask, hi);
  if (floorTex.emissive) { floorMat.emissiveMap = floorTex.emissive; floorMat.emissive = col('#ff8a3a'); floorMat.emissiveIntensity = 0.95; }
  const floor = new THREE.Mesh(floorGeo, floorMat);
  floor.receiveShadow = hi;
  floor.position.y = 0.0;
  group.add(floor);

  // Materialien
  const stoneMat = grounded(new THREE.MeshLambertMaterial({ map: stoneTexture(r, b.stone), vertexColors: true }));
  stoneMat.map.repeat.set(0.5, 0.5);
  const woodMat = new THREE.MeshLambertMaterial({ map: woodTexture(r, b.id === 'glut' ? '#4a2a1a' : b.id === 'frost' ? '#7a5a3e' : '#7a4a26'), vertexColors: true });
  const frameMat = new THREE.MeshLambertMaterial({ map: gateTexture(b.stone, hashStr(b.id)), vertexColors: true });
  const rockMat = surfaceMaterial(hi);

  // Tore
  const gates = [];
  for (const k of GS) {
    const gate = buildGate(k, b, optBySide.get(k) || null, frameMat, woodMat, quality, r, !!desc.host, life, court?.gates[k]);
    group.add(gate.group);
    gates.push(gate);
    updaters.push(gate.update);
  }
  const corridors = [];
  for (const k of court ? [] : GS) {
    const c = buildCorridor(k, b, stoneMat, quality);
    group.add(c.group);
    corridors.push(c);
    updaters.push(c.update);
  }

  // Wände: Felsen (bzw. Ruinenmauern) entlang aller Seiten, an Toren nur neben der Öffnung
  const rockL = [];
  const gateHalf = GW / 2 + 1.15 + 0.3;
  const nicheU0 = NICHE_X0 - 0.3, nicheU1 = NICHE_X0 + NICHE_W + 0.35; // rechts neben dem Tor (u = +sideTan)

  const inNiche = (isGate, u) => isGate && u > nicheU0 && u < nicheU1;
  if (court) castleWalls(group,rockL,stoneMat,b,court,r);
  else for (let k = 0; k < 8; k++) {
    const d = sideDir(k), t = sideTan(k);
    const isGate = GS.includes(k);
    const wallD = limits[k];
    const lo = wallD - Math.SQRT2 * limits[(k+7)%8] - 1.5;
    const hi = Math.SQRT2 * limits[(k+1)%8] - wallD + 1.5;
    const segs = isGate ? [[lo, -gateHalf], [gateHalf, hi]] : [[lo, hi]];
    for (const [s0, s1] of segs) {
      if (b.wall === 'blocks') {
        const len = s1 - s0;
        const n = Math.max(1, Math.round(len / 1.6));
        for (let row = 0; row < 5; row++) {
          for (let i = 0; i < n; i++) {
            if (row > 2 && r() < 0.25 + row * 0.08) continue;
            const u = s0 + (i + 0.5 + (row % 2) * 0.3) * (len / n);
            if (u > s1 + 0.2) continue;
            if (inNiche(isGate, u)) continue;
            const bw = len / n * 0.96, bh = 1.0;
            const g = new THREE.BoxGeometry(bw, bh, 1.4);
            place(g, 0, 0, 0, r.range(-0.03, 0.03), r.range(-0.05, 0.05), r.range(-0.04, 0.04));
            const p = d.clone().multiplyScalar(wallD + 0.8 + r.range(-0.1, 0.1)).addScaledVector(t, u);
            place(g, p.x, 0.5 + row * 1.02, p.z, 0, Math.atan2(t.x, t.z) + Math.PI / 2, 0);
            rockL.push(paintGeo(g, b.stone.dark, jitterHex(b.stone.stone, r, 0.1), r, { perFace: 0.05 }));
          }
        }
        // Säulen in den Ecken
        const ec = d.clone().multiplyScalar(wallD + 0.8).addScaledVector(t, s1);
        if (!isGate || s1 > 0) rockL.push(paintGeo(place(new THREE.CylinderGeometry(0.75, 0.85, r.range(5, 7.5), 10), ec.x, 3, ec.z), b.stone.dark, b.stone.light, r));
        // Felsen dahinter
        for (let i = 0; i < 3; i++) {
          const p = d.clone().multiplyScalar(wallD + 3.5 + r() * 3).addScaledVector(t, r.range(s0, s1));
          rockL.push(cappedRock(r, b.rock, p.x, r.range(1, 2.5), p.z, r.range(2, 3.5), r.range(2.5, 5), r.range(2, 3.5), r() * 99));
        }
      } else {
        const len = s1 - s0;
        const n = Math.max(2, Math.round(len / 1.7));
        for (let i = 0; i < n; i++) {
          const u = s0 + (i + 0.5) * (len / n) + r.range(-0.4, 0.4);
          // an der Nische: Felsen weiter nach hinten (rahmen sie ein, statt sie zu verdecken)
          const p = d.clone().multiplyScalar(wallD + (inNiche(isGate, u) ? 2.6 : 1.0) + r.range(-0.2, 0.5)).addScaledVector(t, u);
          const h = isGate ? r.range(3, 5.5) : r.range(3.5, 6.5);
          rockL.push(cappedRock(r, b.rock, p.x, h * 0.35, p.z, r.range(1.3, 2.0), h * 0.6, r.range(1.3, 1.9), r() * 99));
        }
        for (let i = 0; i < Math.round(len / 2.6); i++) {
          const p = d.clone().multiplyScalar(wallD + 3.2 + r() * 2.5).addScaledVector(t, r.range(s0, s1));
          rockL.push(cappedRock(r, b.rock, p.x, r.range(1.5, 3), p.z, r.range(1.8, 3), r.range(3, 6.5), r.range(1.8, 3), r() * 99));
        }
        // kleine Steine am Fuß
        for (let i = 0; i < Math.round(len / 2); i++) {
          const uu = r.range(s0, s1);
          if (inNiche(isGate, uu)) continue;
          const p = d.clone().multiplyScalar(wallD - 0.2 + r.range(-0.3, 0.3)).addScaledVector(t, uu);
          rockL.push(cappedRock(r, b.rock, p.x, 0.15, p.z, r.range(0.35, 0.7), r.range(0.3, 0.55), r.range(0.35, 0.7), r() * 99));
        }
      }
    }
  }
  const orchard = [];
  const chimney = market ? addMarket(rockL,b,court,r) : null;
  if (adventure) updaters.push(addLife(group,plan,b,chimney,hi));
  if (village) updaters.push(addVillage(group,rockL,rockMat,b,court,r,(x,z,s) => orchard.push({ x, z, s: s * 1.05, ry: r() * 6.28 })));
  if (canyon) addCanyon(rockL,b,court,r,desc.qboard);
  if (temple) addTemple(rockL,b,court,r);
  if (adventure && desc.qboard && !canyon && !village) addReadingHall(rockL, b, plan);
  const rocks = new THREE.Mesh(surfaceUV(merge(rockL)), rockMat);
  rocks.castShadow = rocks.receiveShadow = hi;
  group.add(rocks);

  // Säule
  if (desc.finish) updaters.push(finishHall(group,desc.finish,desc.host,rockMat));
  const pillar = desc.finish || (court && sides.length && !desc.multi) || desc.well || desc.podium ? null : buildPillar(b, quality, adventure);
  if (adventure && pillar) pillar.group.scale.y = 0.48; // Blickachse vom Eingang zur Frage frei halten
  if (pillar) pillar.tablet.visible = false; // die Frage steht beim Host (im eigenen Tempo im HUD des Handys)

  // Ziele, auf die man sich stellt: Runenkreise vor den Toren bzw. Skalen-Steine
  let targets = [];
  let scaleArc = null, altar = null, carry = null;
  let track = null;
  if (desc.est) {
    track = buildEstimateTrack(desc.est, b, stoneMat, !!desc.host, r);
    group.add(track.group);
    updaters.push(track.update);
  } else if (desc.rank) {
    const ra = buildRankArc(desc.rank, b, stoneMat, !!desc.host, life, pillar.baseMaterial, adventure && !!desc.qboard);
    group.add(ra.group);
    updaters.push(ra.update);
    targets = ra.targets;
  } else if (desc.carry) {
    const ra = buildRankArc(desc.carry.fields, b, stoneMat, !!desc.host, life, pillar.baseMaterial, adventure && !!desc.qboard, desc.carry);
    carry = buildCarry(desc.carry, ra, { b, stoneMat, life, host: !!desc.host, signW: SIGN_W, board: (tx, i) => buildSignBoard(tx, b, rng(i + 31)) });
    group.add(ra.group, carry.group);
    updaters.push(ra.update, carry.update);
    targets = ra.targets;
  } else if (desc.scale) {
    scaleArc = buildScaleArc(desc.scale, stoneMat, !!desc.host, b, adventure, pillar.baseMaterial);
    group.add(scaleArc.group);
    updaters.push(scaleArc.update);
    targets = scaleArc.targets;
  } else if (sides.length) {
    targets = sides.map((k, i) => {
      const g = gates.find((x) => x.k === k);
      const d = sideDir(k);
      const point = court?.gates[k];
      return Object.assign(g, { i, x: point?.tx ?? d.x * RUNE_D, z: point?.tz ?? d.z * RUNE_D, r: RUNE_R });
    });
  }
  // Wortwolke: Runen-Brunnen statt Säule
  let well = null;
  if (desc.well) { well = buildWell(b, stoneMat, !!desc.host); group.add(well.group); updaters.push(well.update); }
  else if (pillar) { group.add(pillar.group); updaters.push(pillar.update); } // Siegerehrung: Bühne statt Säule
  let reaction;
  let progressRing;
  if (plan.cooperative) {
    const geo = new THREE.RingGeometry(2.64, 2.79, 96);
    progressRing = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: '#ffde78', toneMapped: false }));
    progressRing.rotation.x = -Math.PI/2;
    progressRing.position.y = .035;
    geo.setDrawRange(0,0);
    group.add(progressRing);
  }
  // Altar vor der Säule: Mehrfachauswahl abgeben bzw. Reihenfolge neu beginnen
  if ((desc.multi || desc.rank || desc.carry) && !desc.host) {
    altar = buildAltar(b, stoneMat, desc.multi || desc.carry ? '✓ Abgeben' : '↺ Neu ordnen');
    group.add(altar.group);
    updaters.push(altar.update);
  }

  // Bildtafel
  let image = null;
  if (desc.image) {
    image = buildImageBoard(desc.image, stoneMat);
    if (court) {
      image.group.position.set(-court.west+.92,0,-9);
      image.group.rotation.y = Math.PI/2;
      image.group.scale.setScalar(.78);
    }
    group.add(image.group);
  }
  // Fragetafel an der Wand (eigenes Tempo: alle Informationen sind im Raum)
  let qboard = null;
  if (desc.qboard && desc.title) { qboard = buildQuestionBoard(desc, b, r, life, qSide, !adventure, rockMat, plan.name); group.add(qboard.group); }

  // Bäume & Pflanzen außerhalb der Mauern (Instanzen)
  const treeMats = [];
  const addInstances = (geo, mat, spots) => {
    if ((mat === leafMat || mat === rockMat) && !geo.userData.boxed) { geo = surfaceUV(geo, mat === leafMat ? LEAF : ROCK); geo.userData.boxed = true; }
    const im = new THREE.InstancedMesh(geo, mat, spots.length);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3();
    spots.forEach((sp, i) => {
      q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), sp.ry);
      m.compose(p.set(sp.x, sp.y || 0, sp.z), q, s.setScalar(sp.s));
      im.setMatrixAt(i, m);
    });
    im.castShadow = hi;
    if (mat.userData.depth) im.customDepthMaterial = mat.userData.depth;
    im.receiveShadow = false;
    group.add(im);
    return im;
  };
  const leafMat = leafMaterial(hi);
  const glowMat = new THREE.MeshLambertMaterial({ vertexColors: true, emissive: col(b.id === 'moor' ? '#2a4a6a' : '#3a4aaa'), emissiveIntensity: b.id === 'frost' ? 0.25 : 0.55, flatShading: true });
  treeMats.push(leafMat, glowMat);
  const terrainY = (x, z) => {
    const d = Math.hypot(x, z), T = b.terrain || { hill: 3, far: 12 };
    const n = fbm2(x * 0.05 + 3, z * 0.05 + 7);
    if (T.sea) return (n * 2 - 0.9) * T.hill * THREE.MathUtils.smoothstep(d, A + 1, A + 12) - THREE.MathUtils.smoothstep(d, 26, 44) * 3;
    let y = (n * 2 - 0.55) * T.hill * THREE.MathUtils.smoothstep(d, A + 1, A + 12) + THREE.MathUtils.smoothstep(d, 40, 95) * T.far * (0.6 + n);
    if (b.liquid) y -= THREE.MathUtils.smoothstep(d, 30, 40) * (1 - THREE.MathUtils.smoothstep(d, 55, 70)) * 4 * (n + 0.2);
    return y;
  };
  for (const spec of desc.finish ? [] : b.trees) {
    const glow = !!GLOWERS[spec.type];
    const variants = [0, 1].map(() => (glow ? GLOWERS[spec.type](r, b) : TREES[spec.type](r, b, spec)));
    const n = Math.round(spec.n * (hi ? 1 : 0.65));
    const lists = [[], []];
    for (let i = 0; i < n; i++) {
      const a = r() * Math.PI * 2;
      const dist = A + (court ? 10 : 3.5) + Math.pow(r(), 0.7) * 20;
      const x = Math.sin(a) * dist, z = -Math.cos(a) * dist;
      const y = terrainY(x, z);
      if (b.liquid && !b.liquid.lava && y < (b.liquid.y || 0) - 0.2 && spec.type !== 'mushroom') continue;
      if (inCorridorZone(x, z, 4, GS)) continue; // Gänge freihalten
      lists[i % 2].push({ x, z, y: y - 0.2, ry: r() * 6.28, s: r.range(0.8, 1.35) * (spec.type === 'crystal' ? 1.4 : 1) });
    }
    lists.forEach((spots, vi) => { if (spots.length) addInstances(variants[vi], glow ? glowMat : spec.type === 'spire' || spec.type === 'dead' || spec.type === 'cactus' ? rockMat : leafMat, spots); });
  }
  for (const v of [0, 1]) { const spots = orchard.filter((_, i) => i % 2 === v); if (spots.length) addInstances(TREES.broad(r, { ...b, trunk: '#7a5236' }, { fruit: true }), leafMat, spots); }
  // ein paar Pflanzen im Raum (an den schrägen Wänden, nicht vor dem Bild)
  {
    const L = [], G = [];
    for (const k of [1, 3, 5, 7]) {
      if (court || (k === IMAGE_SIDE && desc.image)) continue;
      if (GS.includes(k)) continue; // Tor auf der schrägen Wand
      if (k === qSide && desc.qboard) continue;
      const d = sideDir(k), t = sideTan(k);
      const kinds = b.inner;
      for (let i = 0; i < 2; i++) {
        const type = kinds[i % kinds.length];
        const p = d.clone().multiplyScalar(limits[k] - (type === 'bush' ? 1.2 : 1.6)).addScaledVector(t, (i ? 1 : -1) * r.range(2.2, 3.6));
        const glow = !!GLOWERS[type];
        const geo = glow ? GLOWERS[type](r, b) : TREES[type](r, b, { snow: b.id === 'frost' });
        const s = type === 'bush' ? r.range(0.9, 1.2) : r.range(0.55, 0.75);
        place(geo, 0, 0, 0, 0, r() * 6, 0, s);
        place(geo, p.x, 0, p.z);
        (glow ? G : L).push(geo);
      }
    }
    if (L.length) { const m = new THREE.Mesh(surfaceUV(merge(L), LEAF), leafMat); m.castShadow = hi; if (leafMat.userData.depth) m.customDepthMaterial = leafMat.userData.depth; group.add(m); }
    if (G.length) { const m = new THREE.Mesh(merge(G), glowMat); m.castShadow = hi; group.add(m); }
  }
  // Lagerfeuer im Lager
  if (b.campfire) {
    const fp = new THREE.Vector3(0, 0, 0);
    const logs = [];
    for (let i = 0; i < 5; i++) logs.push(place(solidColor(new THREE.CylinderGeometry(0.16, 0.18, 1.6, 6), '#7a5030'), 0, 0.2, 0, Math.PI / 2, (i / 5) * Math.PI, 0.3));
    for (let i = 0; i < 9; i++) { const a = (i / 9) * Math.PI * 2; logs.push(place(solidColor(new THREE.IcosahedronGeometry(0.3, 0), '#77777f'), Math.cos(a) * 1.1, 0.12, Math.sin(a) * 1.1)); }
    const fire = new THREE.Group();
    fire.position.set(0, 0, 6.5);
    fire.add(new THREE.Mesh(surfaceUV(merge(logs)), rockMat));
    const fm = flameMaterial('#ff4a0a', '#ffe27a');
    { const f = new THREE.Mesh(new THREE.PlaneGeometry(FLAME_W, FLAME_H), fm); f.position.y = 1.35; f.scale.set(1.75, 1.45, 1); fire.add(f); }
    const fl = new THREE.PointLight('#ff9a4a', 12, 14, 1.5);
    fl.position.y = 1.5;
    fire.add(fl);
    updaters.push((dt, t) => { fl.intensity = 11 + Math.sin(t * 11) * 1.5 + Math.sin(t * 17) * 1; });
    group.add(fire);
    fire.userData.collide = 1.3;
    desc._fire = fp.set(0, 0, 6.5);
  }

  // Gras & Blumen im Raum (Instanzen mit Wind)
  if (b.grass && !desc.finish) {
    const tuft = grassTuft(r, b.grass.colors[0], b.grass.colors[1], hi ? 9 : 6);
    const gm = grassMaterial(SUNNY[b.id] || 0);
    treeMats.push(gm);
    const N = Math.round((hi ? 3000 : 1300) * b.grass.n * (1 - earth.paved * 0.8)); // größere Fläche
    const spots = [];
    const planes = limits.map((limit,k) => ({limit, d:sideDir(k), t:sideTan(k), route:GS.includes(k) && (!(plan.deck || plan.track) || k===ENTRY_SIDE)}));
    function planted(x,z) {
      const dd = Math.hypot(x,z);
      if (court?.taper && Math.abs(x)>canyonWidth(court,z)-1) return false;
      if (court && ((plan.name==='castle' ? galleryHeight(x,z) : court.corners.some(c=>(x-c.x)*c.sign>0 && z>c.z)) || z < -court.front+.8 || targets.some(t=>Math.hypot(x-t.x,z-t.z)<t.r+.48))) return false;
      if (dd < 3.65 || (plan.deck && plan.deck.contains(x,z,.62))) return false;
      if (desc.est && z < 1.7 && Math.abs(dd-TRACK_R)<TRACK_W/2+.75) return false;
      if ((desc.multi || desc.rank || desc.carry) && Math.hypot(x,z-ALTAR_Z)<2.2) return false;
      if (carry && carry.stands.some((s) => Math.hypot(x-s.x,z-s.z)<s.r+.3)) return false;
      if (desc.podium && Math.abs(x)<14.8 && z>-8.8 && z<4.8) return false;
      for (const {d,t,limit,route} of planes) {
        const along = d.x*x+d.z*z;
        if (along>limit-.7 || (!court && route && along>2 && Math.abs(t.x*x+t.z*z)<2.15)) return false;
      }
      if (!court) for (const k of sides) {
        const {d} = planes[k];
        if (Math.hypot(x-d.x*RUNE_D,z-d.z*RUNE_D)<RUNE_R+.48) return false;
      }
      for (const [px,pz,w] of plan.paths) if ((x-px)**2+(z-pz)**2 < (w+.44)**2) return false;
      return true;
    }
    for (let i = 0; i < N * 3 && spots.length < N; i++) {
      const x = r.range(-A, A), z = r.range(-A, A);
      if (noise2(x*.3,z*.3)<.32 || !planted(x,z)) continue;
      spots.push({ x, z, ry: r() * 6.28, s: r.range(0.8, 1.5) });
    }
    if (spots.length) { const im = addInstances(tuft, gm, spots); im.castShadow = false; im.receiveShadow = hi; }
    if (b.flowers) {
      const fl = [];
      for (const c of b.flowers) {
        const g = flower(r, c);
        fl.push(g);
      }
      const per = Math.round((hi ? 90 : 45) * (1 - earth.paved * 0.8));
      fl.forEach((g) => {
        const sp = [];
        for (let i = 0; i < per; i++) {
          const a = r() * 6.28, dd = r.range(5.5, A - 1.6);
          const x = Math.cos(a) * dd, z = Math.sin(a) * dd;
          if (!planted(x,z)) continue;
          sp.push({ x, z, ry: r() * 6, s: r.range(0.8, 1.4) });
        }
        if (sp.length) addInstances(g, gm, sp).castShadow = false;
      });
    }
  }

  // Partikel
  const P = b.particles;
  if (P) {
    const pts = particles(P[0], Math.round((hi ? 260 : 140) * (P[2] || 1)), P[1], { r: A + 4, h: P[0] === 'embers' ? 12 : 10 });
    group.add(pts);
  }
  // Schmetterlinge
  if (b.butterflies) {
    const bf = [];
    const wing = new THREE.PlaneGeometry(0.24, 0.32).rotateX(-Math.PI / 2).translate(0.12, 0, 0), wingTex = wingTexture();
    const trunk = new THREE.CapsuleGeometry(0.014, 0.16, 2, 5).rotateX(Math.PI / 2), trunkMat = new THREE.MeshBasicMaterial({ color: '#2c2030' });
    for (let i = 0; i < (hi ? 8 : 4); i++) {
      const c = r.pick(['#ffd84a', '#ff7aa8', '#7ab8ff', '#ffffff', '#ff9a3d']);
      const m = new THREE.MeshBasicMaterial({ color: c, map: wingTex, alphaTest: 0.4, side: THREE.DoubleSide });
      const g = new THREE.Group();
      const w1 = new THREE.Mesh(wing, m), w2 = new THREE.Mesh(wing, m);
      w2.scale.x = -1;
      g.add(w1, w2, new THREE.Mesh(trunk, trunkMat));
      g.userData = { w1, w2, a: r() * 6.28, rad: r.range(4, 11), sp: r.range(0.15, 0.35), h: r.range(0.8, 2.5), ph: r() * 10 };
      group.add(g);
      bf.push(g);
    }
    updaters.push((dt, t) => {
      for (const g of bf) {
        const u = g.userData;
        u.a += dt * u.sp;
        const x = Math.cos(u.a) * u.rad + Math.sin(t * 0.7 + u.ph) * 1.5, z = Math.sin(u.a) * u.rad;
        g.position.set(x, u.h + Math.sin(t * 2 + u.ph) * 0.4, z);
        g.rotation.y = -u.a + Math.PI + Math.sin(t * 0.7 + u.ph) * 0.4; // Kopf in Flugrichtung
        // ein paar Schläge, dann kurz gleiten
        const glide = THREE.MathUtils.smoothstep(Math.sin(t * 1.3 + u.ph * 3), 0.55, 0.8);
        const f = THREE.MathUtils.lerp(0.35 + Math.sin(t * 17 + u.ph) * 0.95, 0.3, glide);
        u.w1.rotation.z = f; u.w2.rotation.z = -f;
      }
    });
  }

  // Rückgabe
  const spawn = (seed) => {
    const rr = rng(hashStr(seed));
    if (court && !pillar && !well) {
      const angle = rr()*2*Math.PI, radius = 3.2*Math.sqrt(rr());
      return { x:Math.cos(angle)*radius,z:Math.sin(angle)*radius,r:Math.PI };
    }
    if (court) return { x:rr.range(-2.2,2.2),z:rr.range(7.5,9),r:Math.PI };
    const spread = adventure ? 0.16 : 0.9;
    const a = Math.PI / 2 + rr.range(-spread, spread); // südliche Hälfte, Blick nach Norden
    const d = rr.range(5, 8.5);
    return { x: Math.cos(a) * d, z: Math.sin(a) * d, r: Math.PI };
  };
  return {
    limits, plan, floorAt: plan.name==='castle' ? galleryHeight : null,
    react(index,good,shared) {
      const target = desc.est ? trackPos(desc.est,index) : targets[index];
      if (!target || !adventure) return;
      if (!reaction) {
        reaction=createReaction(group,b,hi);
        updaters.push(reaction.update);
      }
      reaction.play(target,good,shared,!!pillar);
    },
    clearReaction() { reaction?.clear(); },
    get reaction() { return reaction?.state || null; },
    setProgress(f) {
      if (progressRing && pillar) pillar.charge(Math.min(1,Math.max(0,f)));
      if (progressRing) progressRing.geometry.setDrawRange(0, 6*Math.round(96*Math.min(1, Math.max(0, f))));
    },
    group, gates, gateSides: GS, pillar, well, image, qboard, qSide, biome: b, sides, optBySide, fire: desc._fire || null, targets, isScale: !!desc.scale, isMulti: !!desc.multi, isRank: !!desc.rank, isCarry: !!desc.carry, carry, altar, track, corridors,
    corridorOf: (k) => corridors.find((c) => c.k === k),
    /** Ergebnisse anzeigen (Beamer): counts[i] je Antwort bzw. Skalenwert, null = ausblenden */
    setCounts(counts,majority) {
      const max = counts ? Math.max(1, ...counts) : 0;
      targets.forEach((t, i) => {
        const n=counts ? counts[i] || 0 : null;
        t.setCount(n!=null && majority && t.rune ? n+'/'+majority : n,max);
      });
    },
    spawn,
    env: { fog: b.fog, exposure: b.exposure || 1 },
    lights: { hemi, sun, rim }, // Ereignisse (Nacht, Gewitter) dimmen das Licht
    update(dt, t, cam) { for (const u of updaters) u(dt, t, cam); },
    dispose() { life.alive = false; disposeDeep(group); for (const m of treeMats) m.dispose(); },
  };
}
