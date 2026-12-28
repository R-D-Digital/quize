'use strict';
/**
 * Schätzfragen mit automatischem Bereich (rangeAuto): Bei jedem Durchlauf liegt die richtige Zahl an einer anderen Stelle
 * der Skala, die Mitte ist also keine sichere Wahl. Die Breite hängt nur von der Aufgabe ab, denn die Punkte richten sich
 * nach dem Abstand gemessen am Bereich: So zählt dieselbe Abweichung in jedem Durchlauf gleich viel.
 * Läuft auf dem Server (Speichern, Start) und im Browser (Editor, Testmodus).
 */
const EstRange = (() => {
  const LIMIT = 1e9, EDGE = 0.1; // so weit bleibt die Lösung vom Rand weg (Anteil des Bereichs), wenn die Grenzen es zulassen
  const NICE = [1, 1.2, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10];
  const YEAR = /^(jahr|year|an|année|año)$/i, ASKS_YEAR = /\b(wann|jahr|when|year|quand|année)\b|cuándo|año/i;

  /** Breite, Raster und Grenzen: Mengen beginnen nie unter 0, Prozente bleiben in 0–100, Jahre enden bald nach heute */
  function plan(q) {
    const c = q.correct, one = 10 ** -(q.decimals || 0), unit = String(q.unit || '').trim();
    let lo = c > 0 ? 0 : -LIMIT, hi = LIMIT, span;
    if (/^(%|prozent|percent)$/i.test(unit) && c >= 0 && c <= 100) { lo = 0; hi = 100; span = 60; }
    else if (Number.isInteger(c) && c >= 1000 && c <= 2100 && (YEAR.test(unit) || (!unit && ASKS_YEAR.test(q.title || '')))) {
      const now = new Date().getFullYear();
      span = 100;
      if (c <= now) hi = Math.ceil((now + 5) / 10) * 10;
    } else {
      const want = Math.max(Math.abs(c) * 1.2, 10 * one), ten = 10 ** Math.floor(Math.log10(want) + 1e-9);
      span = NICE.find((n) => n * ten >= want * (1 - 1e-9)) * ten;
    }
    const ten = 10 ** Math.floor(Math.log10(span) + 1e-9);
    return { lo, hi, span, step: Math.max(one, (ten / 10) * (span / ten >= 5 ? 5 : 1)) };
  }
  /** neuer Bereich { min, max } um q.correct */
  function roll(q, random = Math.random) {
    const { lo, hi, span, step } = plan(q), f = 10 ** (q.decimals || 0), c = q.correct, e = 1e-6;
    const rnd = (n) => Math.round(n * f) / f || 0;
    const from = Math.max(Math.ceil((c - (1 - EDGE) * span) / step - e), Math.ceil(lo / step - e));
    const to = Math.min(Math.floor((c - EDGE * span) / step + e), Math.floor((hi - span) / step + e));
    const min = from <= to ? (from + Math.floor(random() * (to - from + 1))) * step : Math.max(lo, Math.min(hi - span, Math.floor((c - span / 2) / step) * step));
    return { min: rnd(min), max: rnd(min + span) };
  }
  /** passt der gespeicherte Bereich noch zur Lösung? */
  function fits(q) {
    const { lo, hi, span } = plan(q);
    return Math.abs(q.max - q.min - span) < span * 1e-6 && q.min >= lo && q.max <= hi && q.correct >= q.min && q.correct <= q.max;
  }
  /** Start eines Durchlaufs: alle automatischen Bereiche neu setzen; ab dann steht der Bereich für diesen Durchlauf fest */
  function renew(questions) {
    for (const q of questions) if (q.type === 'estimate' && q.rangeAuto && Number.isFinite(q.correct)) { Object.assign(q, roll(q)); delete q.rangeAuto; }
  }
  return { roll, fits, renew, MAX: 8e8 };
})();
if (typeof module !== 'undefined') module.exports = EstRange;
