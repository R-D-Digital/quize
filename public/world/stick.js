/* QuizE – Joystick auf dem Bildschirm (3D-Abenteuer, Steuerung „Joystick“).
 * Er wartet unten links. Wer woanders in der linken unteren Ecke aufsetzt, bekommt ihn dort unter den Daumen; zieht man
 * weit darüber hinaus, wandert er mit, damit Umkehren sofort geht. Der rechte Daumen dreht gleichzeitig die Kamera.
 * Kurzes Antippen ohne Ziehen geht an die Welt (z. B. Frage-Tafel vergrößern). */
import { stickCurve } from './motion.js';

const R = 54; // px: Weg bis zum vollen Ausschlag

export function createStick(parent, onTap) {
  const zone = document.createElement('div');
  zone.className = 'w3d-stick';
  zone.hidden = true;
  zone.setAttribute('aria-hidden', 'true'); // Tastatur: W A S D bzw. Pfeiltasten
  const base = document.createElement('div'), knob = document.createElement('i');
  base.className = 'w3d-stick-base';
  base.append(knob);
  zone.append(base);
  parent.append(zone);

  let id = null, cx = 0, cy = 0, x0 = 0, y0 = 0, t0 = 0, moved = false, value = null;
  const place = (x, y) => { const b = zone.getBoundingClientRect(); base.style.left = x - b.left + 'px'; base.style.top = y - b.top + 'px'; };
  function release() {
    if (id != null) { try { zone.releasePointerCapture(id); } catch { /* schon frei */ } }
    id = null; value = null; moved = false;
    base.classList.remove('on');
    base.style.left = base.style.top = '';
    knob.style.transform = '';
  }
  function update(x, y) {
    let dx = x - cx, dy = y - cy;
    const d = Math.hypot(dx, dy);
    if (d > R * 1.35) { // Joystick wandert mit
      const k = (d - R * 1.35) / d;
      cx += dx * k; cy += dy * k; dx = x - cx; dy = y - cy;
      place(cx, cy);
    }
    const l = Math.hypot(dx, dy), f = l > R ? R / l : 1;
    knob.style.transform = `translate(${(dx * f).toFixed(1)}px, ${(dy * f).toFixed(1)}px)`;
    value = stickCurve((dx * f) / R, -(dy * f) / R);
  }
  zone.addEventListener('pointerdown', (e) => {
    if (id != null || (e.pointerType === 'mouse' && e.button !== 0)) return;
    e.preventDefault();
    id = e.pointerId;
    try { zone.setPointerCapture(id); } catch { /* Zeiger schon weg */ }
    t0 = performance.now(); x0 = e.clientX; y0 = e.clientY; moved = false;
    const b = base.getBoundingClientRect(), bx = b.left + b.width / 2, by = b.top + b.height / 2;
    if (Math.hypot(x0 - bx, y0 - by) < R * 1.15) { cx = bx; cy = by; } else { cx = x0; cy = y0; }
    place(cx, cy);
    base.classList.add('on');
    if (cx !== x0 || cy !== y0) update(x0, y0);
  });
  zone.addEventListener('pointermove', (e) => {
    if (e.pointerId !== id) return;
    if (Math.hypot(e.clientX - x0, e.clientY - y0) > 8) moved = true;
    update(e.clientX, e.clientY);
  });
  const end = (e) => {
    if (e.pointerId !== id) return;
    const tap = e.type === 'pointerup' && !moved && performance.now() - t0 < 250;
    release();
    if (tap) onTap(e.clientX, e.clientY);
  };
  for (const n of ['pointerup', 'pointercancel', 'lostpointercapture']) zone.addEventListener(n, end);
  zone.addEventListener('contextmenu', (e) => e.preventDefault());

  return {
    zone,
    get value() { return value; },
    show(on) { if (zone.hidden === !on) return; zone.hidden = !on; if (!on) release(); },
    release,
  };
}
