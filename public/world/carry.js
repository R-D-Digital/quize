/* QuizE 3D-Abenteuer – Trage-Raum für Zuordnen, Gruppieren und Lückentext: Karten stehen auf Ständern im inneren
   Halbkreis, die Felder (Begriffe, Gruppen, Lücken) liegen außen auf dem Steg. Wer an einem Ständer stehen bleibt, nimmt
   die Karte auf; sie schwebt über dem Kopf, bis man sie an einem Feld ablegt. Die Regeln dazu stehen in world.js. */
import { THREE, answerSignTexture, answerSignRich, runeMaterial, merge, solidColor, place, disposeDeep } from './gfx.js';

const STAND_R = 6.8, CARD_W = 2.35, TILT = -0.62, STEP = 0.365, TURN = 0.7; // TURN: Karten halb zur Mitte, halb zum Eingang gedreht
/**
 * carry = { fields, cards, many }; arc = Felder (buildRankArc); board(tex) → { group } (Brett mit Rahmen, Breite signW)
 * → stands [{ x, z, r, setProgress, setHot, setActive }], show(place, held), follow(x, y, z, yaw), mark(list), update
 */
export function buildCarry(carry, arc, { b, stoneMat, board, signW, life, host }) {
  const g = new THREE.Group();
  const { cards, many } = carry, m = cards.length, fields = arc.targets;
  const w = CARD_W;
  const posts = [], stands = [], plates = [];
  for (let i = 0; i < m; i++) {
    const f = m > 1 ? i / (m - 1) : 0.5, span = (m - 1) * STEP;
    const th = Math.PI / 2 + span / 2 - f * span;
    const x = Math.cos(th) * STAND_R, z = -Math.sin(th) * STAND_R, ry = Math.atan2(-x, -z) * TURN;
    posts.push(solidColor(place(new THREE.CylinderGeometry(0.62, 0.78, 0.22, 8), x, 0.11, z, 0, ry), '#d9d2dc'));
    posts.push(solidColor(place(new THREE.CylinderGeometry(0.2, 0.3, 0.62, 8), x, 0.5, z, 0, ry), '#ffffff'));
    posts.push(solidColor(place(new THREE.CylinderGeometry(0.42, 0.24, 0.14, 8), x, 0.84, z, 0, ry), '#d9d2dc'));
    const r = Math.min(1.35, w * 0.55), rune = new THREE.Mesh(new THREE.PlaneGeometry(r * 2.3, r * 2.3), runeMaterial('#ffd76a'));
    rune.rotation.x = -Math.PI / 2;
    rune.position.set(x, 0.05, z);
    rune.renderOrder = 3;
    g.add(rune);
    let hot = 0;
    stands.push({ i, x, z, r, ry,
      setProgress(p) { rune.material.uniforms.prog.value = p; },
      setHot(h) { hot = h; },
      setActive(a) { rune.material.uniforms.act.value = a; },
      update(dt) { const u = rune.material.uniforms.hot; u.value += (hot - u.value) * Math.min(1, dt * 8); },
    });
    // Karte: kleines Schild ohne Wappen; Formeln und Bilder werden nachgeladen
    const plate = { grp: new THREE.Group(), goal: new THREE.Vector3(), ry, rx: TILT, s: 1, key: '', fly: 1, from: new THREE.Vector3(), tint: null };
    let inner = null;
    const mount = (tx) => {
      if (inner) { plate.grp.remove(inner.group); disposeDeep(inner.group); }
      inner = board(tx, i);
      inner.group.scale.setScalar(w / signW);
      plate.grp.add(inner.group);
      plate.face = inner.mats[0];
      if (plate.tint) plate.face.color.set(plate.tint);
    };
    mount(answerSignTexture(cards[i], b.sign, true));
    answerSignRich(cards[i], b.sign, true).then((tx) => { if (!tx) return; if (!life.alive) { tx.dispose(); return; } mount(tx); }).catch((e) => console.warn(e));
    g.add(plate.grp);
    plates.push(plate);
  }
  const postMesh = new THREE.Mesh(merge(posts), stoneMat);
  postMesh.castShadow = postMesh.receiveShadow = true;
  g.add(postMesh);

  const head = { x: 0, y: 3, z: 0, yaw: 0 };
  let held = -1;
  /** Platz einer Karte: Ständer, Feld (Gruppen: bis zu zwei Spalten, Reihen wie Treppenstufen) */
  function goalOf(i, place) {
    const p = plates[i], f = place[i];
    if (f < 0 || !fields[f]) { const s = stands[i]; return p.goal.set(s.x, 1.34, s.z), p.ry = s.ry, p.rx = TILT, p.s = 1; }
    const t = fields[f], len = Math.hypot(t.x, t.z) || 1, ox = t.x / len, oz = t.z / len; // nach außen
    p.ry = Math.atan2(-ox, -oz) * TURN;
    if (!many) { p.s = Math.min(1.15, (t.r * 1.9) / w); p.rx = TILT; return p.goal.set(t.x + ox * 1.25, 1.0, t.z + oz * 1.25); }
    const mine = place.map((x, k) => (x === f ? k : -1)).filter((k) => k >= 0), k = mine.indexOf(i), n = mine.length;
    const cols = n > 3 ? 2 : 1, row = Math.floor(k / cols), rows = Math.ceil(n / cols), s = Math.min(cols === 2 ? 0.82 : 1.05, 3 / rows);
    const alone = cols === 2 && k === n - 1 && n % 2 === 1;
    const side = cols === 2 && !alone ? (k % 2 ? 1 : -1) * (w * s * 0.53) : 0, out = 1.55 - row * 1.18 * s;
    p.s = s; p.rx = -0.86;
    return p.goal.set(t.x + ox * out - oz * side, 0.72 + (rows - 1 - row) * 0.24, t.z + oz * out + ox * side);
  }
  return {
    group: g, stands,
    /** Karten an ihre Plätze schicken; held = Karte über dem Kopf (−1 = keine) */
    show(place, h = -1) {
      held = h;
      plates.forEach((p, i) => {
        const key = i === h ? 'held' : place.join() + '/' + i;
        if (i !== h) goalOf(i, place);
        const where = i === h ? 'held' : p.goal.toArray().map((v) => v.toFixed(2)).join();
        if (where !== p.where) { p.where = where; p.from.copy(p.grp.position); p.fly = p.key ? 0 : 1; }
        p.key = key;
      });
    },
    /** Auflösung: list[i] = true/false/null (richtig/falsch/ohne Farbe) */
    mark(list) { plates.forEach((p, i) => { const v = list ? list[i] : null; p.tint = v == null ? null : v ? '#b9ffc9' : '#ffb3a6'; p.face?.color.set(p.tint || '#ffffff'); }); },
    follow(x, y, z, yaw) { head.x = x; head.y = y; head.z = z; head.yaw = yaw; },
    /** Mitte der Karte i (Tests) */
    at: (i) => plates[i].grp.position.toArray(),
    update(dt, t) {
      for (const s of stands) s.update(dt);
      plates.forEach((p, i) => {
        const o = p.grp;
        const mine = i === held;
        if (mine) p.goal.set(head.x, head.y + Math.sin(t * 2.6) * 0.07, head.z);
        p.fly = Math.min(1, p.fly + dt / 0.5);
        const e = 1 - (1 - p.fly) ** 3;
        o.position.lerpVectors(p.from, p.goal, e);
        if (p.fly < 1) o.position.y += Math.sin(Math.PI * e) * 1.3;
        const ry = mine ? head.yaw : p.ry, rx = mine ? -0.12 : p.rx, sc = mine ? 1 : p.s;
        const k = p.fly >= 1 && !mine ? 1 : Math.min(1, dt * 12);
        o.rotation.order = 'YXZ';
        o.rotation.y += Math.atan2(Math.sin(ry - o.rotation.y), Math.cos(ry - o.rotation.y)) * k;
        // Beamer schaut steil von oben: Karten weiter zurücklehnen
        o.rotation.x += ((host ? -1.05 : rx) - o.rotation.x) * k;
        o.scale.setScalar(o.scale.x + ((host ? 1.12 : 1) * sc - o.scale.x) * k);
      });
    },
  };
}
