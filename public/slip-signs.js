'use strict';
/**
 * Woran eine Fehlvorstellung zu erkennen ist, wenn es keine Antwortmöglichkeiten gibt (Fehlerheft). Die Frage trägt dafür
 * höchstens eine Fehlvorstellung (misconceptions[0]) und ein Zeichen (sign), einen kurzen Text. Alle anderen Fehler bleiben ohne Vermutung:
 *   gap       1 → Wort          in Lücke 1 steht dieses (falsche) Wort
 *   match     Karte → Partner   falsch verbundenes Paar
 *   group     Karte → Gruppe    Karte in der falschen Gruppe
 *   ranking   zuerst → danach   zwei Einträge verdreht: der erste steht vor dem zweiten, richtig ist es umgekehrt
 *   estimate  12 oder 10–20     falscher Wert oder Bereich, in dem er liegt
 * Texte statt Nummern: Umsortieren und Mischen ändern nichts daran. Läuft auf dem Server und im Editor.
 */
const SlipSigns = (() => {
  const TYPES = ['gap', 'match', 'group', 'ranking', 'estimate'];
  const key = (t) => String(t == null ? '' : t).toLowerCase().replace(/[$*_]/g, '').replace(/\s+/g, ' ').trim();
  const num = (t) => { const x = String(t).trim().replace(/[\s'’]/g, ''); return /^[-−]?\d+([.,]\d+)?$/.test(x) ? Number(x.replace('−', '-').replace(',', '.')) : NaN; };
  const words = (q) => [...String(q.text || '').matchAll(/\[([^\[\]]+)\]/g)].map((m) => m[1].trim());
  const at = (list, t) => (list || []).findIndex((x) => key(x) && key(x) === key(t));
  /** Zeichen lesen: { a, b } mit Stellen bzw. Zahlen, null = passt nicht zur Aufgabe oder beschreibt die richtige Lösung */
  function read(q, sign) {
    const s = String(sign == null ? '' : sign).trim();
    if (!s || !TYPES.includes(q.type)) return null;
    if (q.type === 'estimate') {
      const one = num(s), m = s.match(/^(.+?)\s*(?:–|—|\.\.\.?|…|\bbis\b|(?<=\d)\s*-)\s*(.+)$/);
      const a = Number.isNaN(one) ? (m ? num(m[1]) : NaN) : one, b = Number.isNaN(one) ? (m ? num(m[2]) : NaN) : one;
      if (Number.isNaN(a) || Number.isNaN(b) || a > b || (q.correct >= a && q.correct <= b)) return null;
      return !q.rangeAuto && Number.isFinite(q.min) && Number.isFinite(q.max) && (b < q.min || a > q.max) ? null : { a, b };
    }
    const cut = s.split(/\s*(?:→|->|=>)\s*/);
    if (cut.length !== 2) return null;
    const [x, y] = cut;
    if (q.type === 'gap') { const w = words(q), a = Number(x.replace(/^\D+/, '')) - 1, b = at(w, y); return w[a] && b >= 0 && key(w[a]) !== key(w[b]) ? { a, b: w[b] } : null; }
    const a = at(q.options, x);
    if (a < 0) return null;
    if (q.type === 'match') { const b = at(q.pairs, y); return b >= 0 && key(q.pairs[a]) !== key(q.pairs[b]) ? { a, b } : null; }
    if (q.type === 'group') { const b = at(q.groups, y); return b >= 0 && q.correct?.[a] !== b ? { a, b } : null; }
    const b = at(q.options, y), right = Array.isArray(q.correct) && q.correct.length === q.options.length ? q.correct : q.options.map((_, i) => i);
    return b >= 0 && a !== b && right.indexOf(a) > right.indexOf(b) ? { a, b } : null;
  }
  /** Zeigt die Antwort das Zeichen? value wie in den Antworten gespeichert; card(c): Partner einer Karte beim Zuordnen (Reihenfolge auf den Geräten) */
  function shows(q, value, sign, card = (c) => c) {
    const r = read(q, sign);
    if (!r) return false;
    if (q.type === 'estimate') return typeof value === 'number' && value >= r.a && value <= r.b;
    if (!Array.isArray(value)) return false;
    if (q.type === 'gap') return key(value[r.a]) === key(r.b);
    if (q.type === 'match') return key(q.pairs[card(value[r.a])]) === key(q.pairs[r.b]);
    if (q.type === 'group') return value[r.a] === r.b;
    return value.includes(r.a) && value.indexOf(r.a) < value.indexOf(r.b);
  }
  return { TYPES, read, shows };
})();
if (typeof module !== 'undefined') module.exports = SlipSigns;
