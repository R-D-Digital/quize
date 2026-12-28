/* QuizE – Bewegung der Figuren übers Netz (reine Rechenfunktionen, ohne DOM und ohne three.js).
 *
 * Ein Joystick ändert die Richtung ständig. Statt zehnmal pro Sekunde die Position zu melden, meldet jedes Gerät nur
 * den „Kurs“: Ort, Geschwindigkeit und wie schnell sich die Richtung dreht. Alle anderen rechnen damit weiter
 * (advance). Das eigene Gerät rechnet dieselbe Vorhersage mit und meldet sich erst wieder, wenn sie um mehr als
 * MAX_ERR danebenliegt. Geradeaus und gleichmäßige Kurven kosten so rund eine Meldung pro Sekunde. */

export const MAX_ERR = 0.22;     // m: so weit darf die Vorhersage der anderen danebenliegen (Figur ist ~0,8 m breit)
export const HEARTBEAT = 0.9;    // s: unterwegs spätestens nach dieser Zeit neu melden
export const MAX_AHEAD = 1500;   // ms: so lange wird ohne neue Meldung weitergerechnet (dann ist die Verbindung weg)
const MIN_GAP = 0.09, IDLE_BEAT = 5;

const TAU = Math.PI * 2;
export const wrapAngle = (a) => { a = (a + Math.PI) % TAU; return (a < 0 ? a + TAU : a) - Math.PI; };

/** Ort nach ms Millisekunden auf dem Kurs (vx, vz in m/s; w = Drehung der Laufrichtung in rad/s). Gleich in server.js (courseAt) */
export function advance(c, ms, out = {}) {
  const t = Math.max(0, Math.min(MAX_AHEAD, ms)) / 1000, w = c.w || 0, v = Math.hypot(c.vx, c.vz);
  const h = Math.atan2(c.vx, c.vz);
  if (Math.abs(w) < 0.05) { out.x = c.x + c.vx * t; out.z = c.z + c.vz * t; out.h = h; }
  else {
    out.x = c.x + (v / w) * (Math.cos(h) - Math.cos(h + w * t));
    out.z = c.z + (v / w) * (Math.sin(h + w * t) - Math.sin(h));
    out.h = h + w * t;
  }
  return out;
}

/** Entscheidet, wann die eigene Figur gemeldet wird. due(jetzt s, Stand) → Meldung (Kurs) oder null */
export function createReporter() {
  let last = null, lastT = -1e9;
  let vx = 0, vz = 0, w = 0, head = null, prevT = null;
  const tmp = {};
  return {
    /** dichter Takt für Server, die Kurse noch nicht kennen */
    dense: false,
    reset() { last = null; lastT = -1e9; },
    due(now, s) {
      // Drehung der Laufrichtung, leicht geglättet
      const dt = prevT == null ? 0 : now - prevT;
      prevT = now;
      const v = Math.hypot(s.vx, s.vz), moving = v > 0.15;
      vx = moving ? s.vx : 0; vz = moving ? s.vz : 0;
      if (!moving || v < 1) { head = null; w = 0; }
      else {
        const h = Math.atan2(vx, vz);
        if (head != null && dt > 0) {
          const raw = wrapAngle(h - head) / dt;
          w += (Math.max(-4, Math.min(4, raw)) - w) * Math.min(1, dt / 0.09);
        }
        head = h;
      }
      const gap = now - lastT;
      let send = !last || s.room !== last.room || s.m !== last.m || s.es !== last.es || s.tg !== last.tg;
      if (!send && gap >= MIN_GAP) {
        const was = last.vx || last.vz;
        if (this.dense && (moving || was)) send = true;
        else if (!!was !== moving) send = true;                        // losgelaufen, stehen geblieben
        else if (moving) {
          const p = advance(last, gap * 1000, tmp);
          send = gap >= HEARTBEAT || Math.hypot(p.x - s.x, p.z - s.z) > MAX_ERR
            || Math.abs(wrapAngle(p.h - Math.atan2(vx, vz))) > 0.6;      // Ecke: gleich melden, damit sie eckig bleibt
        } else send = gap >= IDLE_BEAT || Math.hypot(last.x - s.x, last.z - s.z) > 0.03
          || (gap >= 0.25 && Math.abs(wrapAngle(last.r - s.r)) > 0.35);
      }
      if (!send) return null;
      const r2 = (n) => Math.round(n * 100) / 100;
      last = { room: s.room, m: s.m, es: s.es, tg: s.tg, x: r2(s.x), z: r2(s.z), r: r2(((s.r % TAU) + TAU) % TAU),
        vx: r2(vx), vz: r2(vz), w: Math.abs(w) < 0.12 ? 0 : r2(w) };
      lastT = now;
      return last;
    },
  };
}

const smooth = (u) => u * u * (3 - 2 * u);
/**
 * Abspielen einer anderen Figur. Stützpunkte { t, x, z, r, vx, vz, w } in Server-Zeit; vx = null: altes Gerät ohne Kurs.
 * at(rt) liefert Ort und Blickrichtung zum Zeitpunkt rt.
 */
export function createTrack() {
  const buf = [];
  const p = {};
  return {
    buf,
    get last() { return buf[buf.length - 1]; },
    clear() { buf.length = 0; },
    add(s) { buf.push(s); if (buf.length > 40) buf.splice(0, buf.length - 40); },
    at(rt, out = {}) {
      while (buf.length > 2 && buf[1].t <= rt) buf.shift();
      if (buf.length > 1 && buf[1].t <= rt && buf[1].vx != null) buf.shift();
      const a = buf[0], c = buf[1];
      if (!a) return null;
      if (a.vx == null) return legacyAt(a, c, rt, out);
      advance(a, rt - a.t, p);
      out.x = p.x; out.z = p.z; out.r = a.vx || a.vz ? p.h : a.r;
      if (c && rt > a.t) {
        // Der nächste Stützpunkt ist schon da: die (kleine) Abweichung auf dem letzten Stück ausgleichen
        const span = c.t - a.t, win = Math.min(span, 250), u = (rt - (c.t - win)) / win;
        if (u > 0) {
          advance(a, span, p);
          const k = smooth(Math.min(1, u));
          out.x += (c.x - p.x) * k; out.z += (c.z - p.z) * k;
        }
      }
      return out;
    },
  };
}
/** Geräte ohne Kurs: gleichmäßig zwischen zwei Punkten, danach kurz weiter Richtung Laufziel (höchstens 0,3 s) */
function legacyAt(a, c, rt, out) {
  out.x = a.x; out.z = a.z; out.r = a.r;
  if (!c || rt <= a.t) return out;
  if (rt >= c.t) {
    out.x = c.x; out.z = c.z; out.r = c.r;
    const gap = c.t - a.t;
    if (c.gx != null && gap > 0 && gap < 400) {
      const dx = c.gx - c.x, dz = c.gz - c.z, l = Math.hypot(dx, dz);
      const go = Math.min((Math.hypot(c.x - a.x, c.z - a.z) / gap) * Math.min(rt - c.t, 300), l);
      if (go > 0.01 && l > 0) { out.x += (dx / l) * go; out.z += (dz / l) * go; }
    }
    return out;
  }
  const u = (rt - a.t) / (c.t - a.t);
  out.x += (c.x - a.x) * u; out.z += (c.z - a.z) * u; out.r += wrapAngle(c.r - a.r) * u;
  return out;
}

// ---------------------------------------------------------------- Ruhige Bilder
/**
 * Bilddauer aus den Zeitstempeln des Bildschirms (requestAnimationFrame). Der Aufruf selbst kommt mal früher, mal später,
 * gezeigt wird aber im festen Takt – darum zählt der Zeitstempel, nicht die Uhr beim Aufruf.
 */
export function createPacer() {
  let last = null;
  const pacer = {
    period: 1 / 60, // ungefähre Dauer eines Bildschirmtakts (60, 90, 120 Hz …), nur zur Beurteilung des Tempos
    step(ts) {
      const raw = last == null ? 0 : Math.max(0, (ts - last) / 1000);
      last = ts;
      if (raw > 0 && raw < 0.12) pacer.period += (raw - pacer.period) * (raw < pacer.period * 1.4 ? 0.08 : 0.002);
      return raw;
    },
  };
  return pacer;
}
/**
 * Weich nachziehen: x folgt einem Ziel, das sich im letzten Bild von t0 nach t1 bewegt hat (rate = 1/s).
 * Genaue Lösung statt „x += (Ziel − x) · dt · rate“: Der Abstand zum Ziel hängt so nicht davon ab, wie lange das
 * einzelne Bild gedauert hat. Sonst zuckt die Kamera beim Drehen, sobald ein Bild ausfällt.
 */
export function follow(x, t0, t1, rate, dt) {
  if (!(dt > 0)) return x;
  const lag = (t1 - t0) / dt / rate;
  return t1 - lag + (x - t0 + lag) * Math.exp(-rate * dt);
}

// ---------------------------------------------------------------- Joystick
/** Auslenkung (−1…1, y nach oben) → { x, y, mag }: kleine Totzone, langsam gehen bei wenig, volles Tempo ab ~85 % */
export function stickCurve(x, y) {
  const d = Math.hypot(x, y);
  if (d < 0.14) return null;
  const k = Math.min(1, (d - 0.14) / 0.71);
  return { x: x / d, y: y / d, mag: 0.18 + 0.82 * Math.pow(k, 1.25) };
}
/** Auslenkung → Laufrichtung in der Welt, bezogen auf den Blick der Kamera (yaw) */
export function stickHeading(s, yaw) {
  const sn = Math.sin(yaw), cs = Math.cos(yaw);
  return { x: -sn * s.y + cs * s.x, z: -cs * s.y - sn * s.x, mag: s.mag };
}
/**
 * Wie schnell die Kamera mitdreht (rad/s). Geradeaus und zurück gar nicht, seitlich sanft: So läuft man mit einem Daumen
 * ruhige Bögen, und die Richtung kippt nie um. Kleines Zittern des Daumens um „geradeaus“ dreht nichts.
 */
export const TURN = 1.45;
export function followTurn(s) {
  const a = Math.abs(s.x);
  if (a < 0.2) return 0;
  return -Math.sign(s.x) * TURN * s.mag * ((a - 0.2) / 0.8);
}
