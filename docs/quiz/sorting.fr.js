'use strict';
/*
 * Zuordnen und Gruppieren: Karten zu ihrem Gegenstück bzw. in ihre Gruppe bringen.
 * sortBoard = Aufgabe auf den Geräten, sortStatic = Gesendet/Auflösung, sortViz = Beamer.
 * Beide Typen nutzen dasselbe Brett: „Felder“ (links ein Begriff bzw. eine Gruppe) nehmen „Karten“ auf –
 * beim Zuordnen je Feld eine, beim Gruppieren beliebig viele.
 */
const sortImg = (id) => (id ? h('span.so-img', h('img', { src: mediaUrl(id), alt: '', decoding: 'async', draggable: false })) : null);
const sortLabel = (text, img) => [sortImg(img), text || !img ? rich('span.so-txt', text || '—') : null];
/** Beim Ziehen mit dem Finger gehört die Berührung zuerst dem Text oder Bild in der Karte. Übernimmt die Karte sie, meldet das
 *  Kind „lostpointercapture“, und das steigt bis zur Karte auf – das Ziehen ist damit nicht zu Ende. */
const strayCapture = (e, el) => e?.type === 'lostpointercapture' && e.target !== el;
/** Element an einen neuen Platz hängen und von seiner bisherigen Stelle dorthin gleiten lassen */
function sortFly(el, parent, { from = null, delay = 0, ms = 320, lift = 0 } = {}) {
  const a = from || el.getBoundingClientRect();
  el.style.transform = '';
  if (!from) parent.append(el); // mit from hängt das Element schon am Ziel
  const b = el.getBoundingClientRect();
  const dx = a.left + a.width / 2 - (b.left + b.width / 2), dy = a.top + a.height / 2 - (b.top + b.height / 2);
  if (!b.width || !a.width || (Math.abs(dx) < 1 && Math.abs(dy) < 1)) return;
  el.animate([{ transform: `translate(${dx}px, ${dy}px)` }, ...(lift ? [{ transform: `translate(${dx * 0.12}px, ${dy * 0.12 - lift}px) scale(1.06)`, offset: 0.7 }] : []), { transform: 'none' }],
    { duration: ms, delay, easing: 'cubic-bezier(.22,1,.36,1)', fill: 'backwards' });
}

/**
 * Aufgabe auf dem Gerät. Ziehen: Karte aufs Feld, daneben = zurück. Antippen: erst die Karte, dann das Feld (oder
 * umgekehrt); eine abgelegte Karte antippen nimmt sie wieder auf. Beim Zuordnen tauscht eine belegte Stelle.
 */
function sortBoard(q, send) {
  const match = q.type === 'match';
  const items = match ? q.cards || [] : q.options;
  const names = match ? q.options : q.groups;
  const imgs = q.optionImages || [];
  const place = items.map(() => -1); // Karte → Feld
  let held = -1, aim = -1; // angetippte Karte bzw. angetipptes leeres Feld
  const drop = [];
  const fields = names.map((t, i) => {
    const inner = h('div.so-drop');
    drop.push(inner);
    const el = h(match ? 'div.so-row' : 'div.so-basket', { role: 'button', tabindex: 0, style: { '--c': SORT_COLORS[i], '--i': i }, 'aria-label': plain(t || '') || String(i + 1) },
      h('div.so-name', match ? sortLabel(t, imgs[i]) : rich('b', t || '—')), inner);
    el.addEventListener('click', (e) => { if (!e.target.closest('.so-card')) tapField(i); });
    el.addEventListener('keydown', (e) => { if (e.target === el && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); tapField(i); } });
    return el;
  });
  const cards = items.map((t, i) => {
    const el = h('button.so-card', { type: 'button', 'aria-pressed': 'false', style: { '--i': i } }, match ? sortLabel(t) : sortLabel(t, imgs[i]));
    enable(el, i);
    return el;
  });
  const bank = h('div.so-bank', { role: 'group', 'aria-label': 'Cartes' }, cards);
  const submit = h('button.btn.primary.big.block', { disabled: true, onclick: () => send(match ? names.map((_, f) => place.indexOf(f)) : [...place], submit) }, 'Envoyer');
  // Anleitung nur für Vorleseprogramme: Der Platz gehört Aufgabe und Antworten
  const wrap = h('div.so-q' + (match ? '.match' : '.group'), { role: 'group', 'aria-label': match ? 'Glissez chaque carte vers sa partenaire – ou touchez d’abord la carte, puis le champ.' : 'Glissez chaque carte dans son groupe – ou touchez d’abord la carte, puis le groupe.' }, h('div.so-fields', { style: { '--n': names.length } }, fields));
  const bar = h('div.submit-bar.so-bar', bank, submit);

  function sync() {
    const full = place.every((f) => f >= 0);
    cards.forEach((c, i) => { c.classList.toggle('held', i === held); c.setAttribute('aria-pressed', String(i === held)); });
    fields.forEach((el, f) => { el.classList.toggle('aim', f === aim); el.classList.toggle('filled', place.includes(f)); });
    wrap.classList.toggle('holding', held >= 0);
    bank.classList.toggle('empty', full);
    submit.disabled = !full;
  }
  /** Karte i auf Feld f legen (f = -1: zurück zu den übrigen) */
  function put(i, f) {
    const from = place[i];
    const other = match && f >= 0 ? place.findIndex((x, k) => x === f && k !== i) : -1;
    place[i] = f;
    held = aim = -1;
    sortFly(cards[i], f < 0 ? bank : drop[f]);
    if (other >= 0) { place[other] = from; sortFly(cards[other], from < 0 ? bank : drop[from]); }
    if (f >= 0 && f !== from) {
      fields[f].animate([{ boxShadow: '0 0 0 0 color-mix(in srgb, var(--brand) 45%, transparent)' }, { boxShadow: '0 0 0 12px transparent' }], { duration: 450, easing: 'ease-out' });
      vibrate(12);
    } else vibrate(6);
    sync();
  }
  function tapField(f) {
    if (held >= 0) return put(held, f);
    aim = match && aim !== f ? f : -1;
    vibrate(6);
    sync();
  }
  function tapCard(i) {
    if (held >= 0 && held !== i && place[i] >= 0) return put(held, place[i]); // auf eine abgelegte Karte getippt = ihr Feld
    if (aim >= 0) return put(i, aim);
    held = held === i ? -1 : i;
    vibrate(8);
    sync();
  }
  function enable(card, i) {
    card.addEventListener('click', () => { if (card.dataset.dragged) delete card.dataset.dragged; else tapCard(i); });
    card.addEventListener('pointerdown', (e) => {
      if (e.button > 0) return;
      const sx = e.clientX, sy = e.clientY, sy0 = window.scrollY, by0 = bar.getBoundingClientRect().top;
      const pinned = place[i] < 0; // Karten in der angehefteten Leiste scrollen nur am Seitenende mit: ihre Bewegung ausgleichen
      let dragging = false, over = -1, lx = sx, ly = sy, raf = 0, ended = false, edgeAt = 0, free = !pinned;
      const hit = () => {
        let best = -1, bd = Infinity;
        if (ly > bar.getBoundingClientRect().top + 6) return -1;
        fields.forEach((el, f) => {
          const r = el.getBoundingClientRect();
          const d = Math.hypot(Math.max(r.left - lx, 0, lx - r.right), Math.max(r.top - ly, 0, ly - r.bottom));
          if (d < bd) { bd = d; best = f; }
        });
        return bd <= 24 ? best : -1;
      };
      const follow = () => {
        card.style.transform = `translate(${lx - sx}px, ${ly - sy + (pinned ? by0 - bar.getBoundingClientRect().top : window.scrollY - sy0)}px) scale(1.05) rotate(${Math.max(-4, Math.min(4, (lx - sx) / 40))}deg)`;
        const f = hit();
        if (f === over) return;
        fields[over]?.classList.remove('over');
        fields[f]?.classList.add('over');
        over = f;
        if (f >= 0) vibrate(4);
      };
      // am oberen Rand bzw. über der Leiste automatisch scrollen (viele Felder, Bild darüber)
      const scroll = () => {
        const top = 70, edge = bar.getBoundingClientRect().top, v = ly < top ? -Math.ceil((top - ly) / 5) : ly > edge - 50 && ly < edge + 6 ? 6 : 0;
        if (ly < edge - 60) free = true; // hat die Leiste verlassen
        if (!v) edgeAt = 0; else edgeAt ||= performance.now();
        // erst nach kurzem Verweilen: Auf dem Weg aus der Leiste nach oben soll nichts wegrutschen
        if (v && performance.now() - edgeAt > (free ? 220 : 600)) { const y = window.scrollY; window.scrollBy(0, v); if (window.scrollY !== y) follow(); }
        raf = requestAnimationFrame(scroll);
      };
      const move = (ev) => {
        lx = ev.clientX; ly = ev.clientY;
        if (!dragging) {
          if (Math.hypot(lx - sx, ly - sy) < 6) return; // Antippen ist kein Ziehen
          dragging = true;
          held = aim = -1; sync();
          card.classList.add('dragging');
          bar.classList.add('lift');
          wrap.classList.toggle('lift', !pinned);
          try { card.setPointerCapture(e.pointerId); } catch { /* egal */ }
          vibrate(8);
          raf = requestAnimationFrame(scroll);
        }
        ev.preventDefault();
        follow();
      };
      const up = (ev) => {
        if (ended || strayCapture(ev, card)) return;
        ended = true;
        window.removeEventListener('pointermove', move);
        window.removeEventListener('pointerup', up);
        window.removeEventListener('pointercancel', up);
        card.removeEventListener('lostpointercapture', up);
        cancelAnimationFrame(raf);
        if (!dragging) return;
        card.dataset.dragged = '1'; // der folgende click gehört zum Ziehen
        setTimeout(() => { delete card.dataset.dragged; }, 0);
        fields[over]?.classList.remove('over');
        put(i, over);
        card.classList.remove('dragging');
        bar.classList.remove('lift'); wrap.classList.remove('lift');
      };
      window.addEventListener('pointermove', move, { passive: false });
      window.addEventListener('pointerup', up);
      window.addEventListener('pointercancel', up);
      card.addEventListener('lostpointercapture', up);
    });
  }
  sync();
  return [wrap, bar];
}

/** Antwort zum Ansehen; mit Lösung (sol) je Karte richtig/falsch und bei Fehlern die richtige Zuordnung */
function sortStatic(q, my, sol = null) {
  const imgs = q.optionImages || [];
  const state = (ok) => (sol && my ? (ok ? '.ok' : '.bad') : '');
  const mark = (ok) => (sol && my ? h('span.so-mark', icon(ok ? 'check' : 'close')) : null); // Zeichen, damit Richtig und Falsch nicht nur an der Farbe hängen
  if (q.type === 'match') {
    const same = (a, b) => String(q.cards[a] ?? '').trim().toLowerCase() === String(q.cards[b] ?? '').trim().toLowerCase();
    return h('div.so-static.match', q.options.map((t, i) => {
      const mine = my ? my[i] : null, ok = sol && mine != null && same(mine, sol[i]);
      return h('div.so-row' + state(ok), { style: { '--c': SORT_COLORS[i], '--i': i } }, h('div.so-name', sortLabel(t, imgs[i])),
        h('div.so-drop', mine != null ? h('span.so-card', mark(ok), rich('span.so-txt', q.cards[mine] || '—')) : null, sol && !ok ? h('span.so-fix', h('span.so-mark', icon('check')), h('span.so-txt', inlineNodes(q.cards[sol[i]] || '—'))) : null));
    }));
  }
  // aufgelöst stehen die Karten in ihrer richtigen Gruppe; falsch einsortierte sind rot und nennen die eigene Wahl
  const at = sol || my || [];
  return h('div.so-static.group', { style: { '--n': q.groups.length } }, q.groups.map((g, f) => h('div.so-basket', { style: { '--c': SORT_COLORS[f] } }, h('div.so-name', rich('b', g || '—')),
    h('div.so-drop', q.options.map((t, i) => (at[i] !== f ? null : h('span.so-card' + state(my && my[i] === f), { style: { '--i': i } }, mark(my && my[i] === f), sortLabel(t, imgs[i]),
      sol && my && my[i] !== f ? h('small.so-was', `Chez vous : ${plain(q.groups[my[i]] || '–')}`) : null)))))));
}

/**
 * Beamer: Felder und gemischte Karten. Beim Auflösen fliegen die Karten nacheinander an ihren Platz und zeigen,
 * wie viele sie richtig zugeordnet haben.
 */
function sortViz(q) {
  const match = q.type === 'match', imgs = q.optionImages || [];
  const order = match ? matchOrder(q) : q.options.map((_, i) => i);
  const right = match ? q.options.map((_, i) => i) : q.correct || [];
  const names = match ? q.options : q.groups;
  const drop = [];
  const fields = names.map((t, i) => { const d = h('div.so-drop'); drop.push(d); return h(match ? 'div.so-row' : 'div.so-basket', { style: { '--c': SORT_COLORS[i] } }, h('div.so-name', match ? sortLabel(t, imgs[i]) : rich('b', t || '—')), d); });
  const pcts = [], cells = [];
  const cards = order.map((k, pos) => {
    const pct = h('span.so-pct');
    pcts[k] = pct;
    const c = h('div.so-card', match ? sortLabel(q.pairs[k]) : sortLabel(q.options[k], imgs[k]), pct);
    const cell = h('div.so-cell', { style: { '--i': pos } }, c);
    cells.push(cell);
    return c;
  });
  const n = names.length, m = cards.length;
  const el = h('div.sov' + (match ? '.match' : '.group'), { style: { '--n': n, '--m': m } }, h('div.so-fields', fields), h('div.so-bank', cells));
  /* Einpassen: Wörter bleiben ganz. Probiert werden Spaltenzahl und Breite von Begriff zu Karte; es gewinnt die
     Aufteilung mit der größten Schrift, die gewohnte bekommt dabei Vorrang. Erst wenn die Schrift sonst zu klein
     würde, wird nach Silben getrennt, und nur als letzter Ausweg mitten im Wort umbrochen. */
  let raf = 0, size = '';
  const [fieldsEl, bankEl] = el.children;
  const longest = (list, of, img) => Math.max(1, ...list.map((t, i) => of(plain(t || '')) + (img && imgs[i] ? 4 : 0)));
  const whole = (t) => t.length, word = (t) => Math.max(0, ...t.split(/[\s-]+/).map(whole));
  const shares = match ? [...new Set([1, ...[word, whole].map((of) => {
    const r = longest(q.options, of, true) / longest(q.pairs, of);
    return Math.round(Math.min(2.4, Math.max(0.42, of === whole ? Math.sqrt(r) : r)) * 100) / 100;
  })])] : [1];
  const layouts = (match ? [2, 1] : [...new Set([n, Math.ceil(n / 2), 1])]).flatMap((cols) => shares.map((share) => ({ cols, share })));
  const setLayout = ({ cols, share }) => {
    el.style.setProperty('--cols', cols); el.style.setProperty('--share', share + 'fr');
    el.classList.toggle('stacked', !match && cols < n);
  };
  const setFit = (k) => el.style.setProperty('--fit', k);
  const fits = (k) => {
    setFit(k);
    // Höhen ohne Verschiebung messen: Beim Einblenden sind die Felder noch unterwegs
    const gap = bankEl.offsetHeight ? parseFloat(getComputedStyle(el).rowGap) || 0 : 0;
    return fieldsEl.offsetHeight + gap + bankEl.offsetHeight <= el.clientHeight + 2
      && ![...el.querySelectorAll('.so-txt, .so-basket .so-name')].some((x) => x.scrollWidth > x.clientWidth + 1);
  };
  /** Größte Schrift, die mit einer der Aufteilungen passt */
  const search = (min) => {
    let best = null;
    for (const l of layouts) {
      setLayout(l);
      const need = best ? best.k * 1.08 : min;
      if (need > 1 || !fits(need)) continue;
      let lo = need, hi = 1;
      if (fits(1)) lo = 1;
      else while (hi - lo > 0.02) { const k = (lo + hi) / 2; if (fits(k)) lo = k; else hi = k; }
      best = { ...l, k: lo };
    }
    return best;
  };
  const fit = () => {
    raf = 0;
    if (!el.isConnected || !el.clientHeight || size === el.clientWidth + 'x' + el.clientHeight) return;
    size = el.clientWidth + 'x' + el.clientHeight;
    el.classList.add('fitting');
    el.classList.remove('hyphen');
    const tight = (on) => { el.closest('.st-inner')?.classList.toggle('so-tight', on); el.classList.toggle('bank2', on); };
    tight(false);
    let best = search(0.45);
    if (!best || best.k < 0.7) {
      el.classList.add('hyphen');
      const h2 = search(0.4);
      if (h2 && (!best || h2.k > best.k * 1.25)) best = h2; else el.classList.toggle('hyphen', !best);
    }
    // sehr lange Karten: Frage kleiner, Karten zweispaltig – nichts darf unten aus der Folie ragen
    if (!best || best.k < 0.55) {
      const plainWay = best, hyphen = el.classList.contains('hyphen');
      tight(true); el.classList.add('hyphen');
      const t = search(0.25);
      if (t && (!plainWay || t.k > plainWay.k * 1.1)) best = t; else { tight(false); el.classList.toggle('hyphen', hyphen); }
    }
    size = el.clientWidth + 'x' + el.clientHeight; // die Höhe hängt an der Größe der Frage
    setLayout(best || layouts.at(-1)); setFit(best ? best.k * 0.985 : 0.25); // etwas Luft: sonst bricht ein Wort wegen eines halben Pixels
    el.classList.remove('fitting');
  };
  const refit = () => { size = ''; if (!raf) raf = requestAnimationFrame(fit); };
  if (typeof ResizeObserver === 'function') new ResizeObserver(() => { if (!raf) raf = requestAnimationFrame(fit); }).observe(el);
  refit();
  let shown = false, timers = [];
  return {
    el,
    update(res, st) {
      const reveal = st.phase === 'closed', total = res.answered || 0;
      order.forEach((k) => {
        const hits = res.hits ? res.hits[k] || 0 : 0, f = total ? hits / total : 0;
        pcts[k].textContent = total ? `${Math.round(f * 100)} %` : '–';
        pcts[k].dataset.tone = !total ? '' : f >= 0.7 ? 'good' : f >= 0.4 ? 'mid' : 'low';
        pcts[k].title = total ? `${hits} justes sur ${total}` : '';
      });
      if (reveal === shown) return;
      shown = reveal;
      timers.forEach(clearTimeout); timers = [];
      // Zuordnen: in der Reihenfolge der Zeilen, sonst Karte für Karte
      const turn = order.map((k, i) => ({ k, i })).sort((a, b) => (match ? a.k - b.k : a.i - b.i));
      // erst alle umhängen und die Schriftgröße einpassen, dann fliegen lassen (sonst misst fit die fliegenden Karten mit)
      const was = cards.map((c) => c.getBoundingClientRect());
      turn.forEach(({ k, i }) => { (reveal ? drop[right[k]] || cells[i] : cells[i]).append(cards[i]); cards[i].classList.toggle('done', reveal && !!st.preview); });
      el.classList.toggle('revealed', reveal);
      size = ''; fit();
      if (st.preview) return refit();
      turn.forEach(({ k, i }, step) => {
        const c = cards[i];
        sortFly(c, null, { from: was[i], delay: reveal ? 250 + step * 260 : 0, ms: 650, lift: reveal ? 14 : 0 });
        if (reveal) timers.push(setTimeout(() => c.classList.add('done'), 250 + step * 260 + 600));
      });
    },
  };
}
