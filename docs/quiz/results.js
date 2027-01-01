/* QuizE Demo, 2027-01-01 · AGPL-3.0-only · lokale Pfade, Self-Pace ohne Netzwerk, 3D und Ton */
const scaleSide = (q, i) => h('div.sr-side' + (i ? '.r' : ''), h('b', String(i ? q.max : q.min)), q.labels[i] ? rich('span', q.labels[i]) : null);
const lessMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const REVEAL_HOLD = 850;
const holdsReveal = (q) => ['quiz', 'estimate'].includes(q.type) && !lessMotion();
const imgRatio = new Map(); // Bild-URL → Seitenverhältnis (bekannt nach dem ersten Laden)
function cloudViz(ctx, ctl) {
  const el = h('div.cloud');
  const words = new Map(); // key → Textelement
  const canvas = document.createElement('canvas').getContext('2d');
  let list = [], pending = null, signature = '', next = 0, timer = 0, raf = 0;
  function layout() {
    raf = 0;
    const W = el.clientWidth, H = el.clientHeight;
    if (!W || !H) return;
    const changed = pending && performance.now() >= next;
    if (changed) {
      list = pending;
      pending = null;
    } else if (pending) {
      clearTimeout(timer);
      timer = setTimeout(schedule, Math.ceil(next - performance.now()));
    }
    if (!list.length) return;
    const font = getComputedStyle(el).fontFamily;
    const placed = cloudLayout(list, W, H, (t, size, weight) => { canvas.font = `${weight} ${size}px ${font}`; return canvas.measureText(t).width; }, 2.2, true);
    const shown = new Set(placed.map((p) => cloudKey(p.w.w)));
    for (const [k, e] of words) if (!shown.has(k)) { e.remove(); words.delete(k); }
    for (const p of placed) {
      const k = cloudKey(p.w.w);
      let e = words.get(k);
      if (!e) {
        e = h('span.w', { title: ctx.live ? 'Klicken: ausblenden' : null, style: { '--c': cloudColor(k) },
          onclick: () => ctx.live && ctl('hideEntry', { word: e.textContent }) }, h('span', p.w.w));
        words.set(k, e);
        el.append(e);
      } else if (e.textContent !== p.w.w) e.firstChild.textContent = p.w.w;
      e.style.fontSize = p.size.toFixed(1) + 'px';
      e.style.fontWeight = p.weight;
      e.style.transform = `translate(-50%, -50%) translate(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px)`;
    }
    if (changed && ctx.live) next = performance.now() + CLOUD_INTERVAL;
  }
  const schedule = () => { if (!raf) raf = requestAnimationFrame(layout); };
  new ResizeObserver(schedule).observe(el);
  return {
    el,
    update(res, st) {
      el.style.visibility = st.showResults ? '' : 'hidden';
      const incoming = st.showResults ? res.words || [] : [];
      const key = JSON.stringify(incoming);
      if (key === signature) return;
      signature = key;
      clearTimeout(timer);
      const empty = el.querySelector('.p-empty');
      if (!incoming.length) {
        words.clear();
        el.replaceChildren(waitHint('Noch keine Wörter …'));
        list = []; pending = null; next = 0;
        return;
      }
      if (empty) empty.remove();
      pending = incoming;
      // Moderierte Wörter sofort entfernen, die Lücke erst beim nächsten Wechsel schließen.
      const seen = new Set(incoming.map(w => cloudKey(w.w)));
      list = list.filter(w => seen.has(cloudKey(w.w)));
      for (const [k, e] of words) if (!seen.has(k)) { e.remove(); words.delete(k); }
      const delay = next - performance.now();
      if (delay > 0) { timer = setTimeout(schedule, Math.ceil(delay)); return; }
      if (st.preview && el.isConnected) { cancelAnimationFrame(raf); layout(); } else schedule();
    },
  };
}
function makeViz(q, ctx = {}) {
  const ctl = ctx.ctl || (() => {});
  if (q.mini) return miniViz(q);
  if (q.type === 'scale') return q.statements ? scaleRowsViz(q, ctx) : scaleSingleViz(q, ctx);
  if (q.type === 'choice' || q.type === 'quiz') return barsViz(q, q.type, ctx);
  if (q.type === 'estimate') return estimateViz(q, ctx);
  if (q.type === 'gap') return gapViz(q, ctx);
  if (q.type === 'match' || q.type === 'group') return sortViz(q);
  if (q.type === 'wordcloud') return cloudViz(ctx, ctl);
  if (q.type === 'open') {
    const el = h('div.walls');
    const notes = new Map();
    return {
      el,
      update(res, st) {
        el.style.visibility = st.showResults ? '' : 'hidden';
        const entries = res.entries || [];
        const seen = new Set(entries.map((e) => e.k));
        for (const [k, n] of notes) if (!seen.has(k)) { n.remove(); notes.delete(k); }
        [...entries].reverse().forEach((e) => {
          if (notes.has(e.k)) return;
          const n = h('div.note' + (e.t.length > 140 ? '.long' : ''), { 'data-n': String(notes.size % 6) }, ...inlineNodes(e.t),
            ctx.live ? h('button', { title: 'Ausblenden', 'aria-label': 'Ausblenden', onclick: () => ctl('hideEntry', { k: e.k }) }, icon('close')) : null);
          notes.set(e.k, n);
          el.prepend(n);
        });
        const empty = el.querySelector('.p-empty');
        if (!entries.length && !empty) el.append(waitHint('Noch keine Antworten …'));
        else if (entries.length && empty) empty.remove();
      },
    };
  }
  if (q.type === 'ranking') {
    const el = h('div.rank-viz');
    const rows = q.options.map((o, i) => {
      const pos = h('span.ltr', '–'), pct = h('span.rank-pct');
      const fill = h('div.fill');
      const img = q.optionImages && q.optionImages[i];
      const r = h('div.rank-row', { style: { '--c': OPTION_COLORS[i] } }, h('span.pos', pos), h('div.track', fill, img ? h('img.rimg', { src: mediaUrl(img), alt: '' }) : null, rich('div.txt', o || (img ? '' : '—')), isScored(q) ? pct : null));
      el.append(r);
      return { r, pos, fill, pct };
    });
    let redo = () => {};
    // mit Punkten: erst beim Auflösen, dann in der richtigen Reihenfolge mit dem Anteil, der den Platz getroffen hat
    if (isScored(q)) return {
      el,
      update(res, st) {
        const reveal = st.phase === 'closed', n = res.answered || 0;
        redo = () => this.update(res, st);
        fitRank(el, () => redo());
        el.classList.toggle('solved', reveal);
        rankRight(q).forEach((opt, place) => {
          const x = rows[opt], f = n && res.hits ? (res.hits[opt] || 0) / n : 0;
          x.pos.textContent = reveal ? String(place + 1) : '•';
          x.fill.style.width = reveal ? `${f * 100}%` : '0';
          x.pct.textContent = reveal && n ? `${Math.round(f * 100)} %` : '';
          x.pct.title = n && res.hits ? `${res.hits[opt] || 0} von ${n} richtig` : '';
        });
        placeRank(el, rows, reveal ? rankRight(q) : rows.map((_, i) => i));
      },
    };
    return {
      el,
      update(res, st) {
        const pts = res.points || q.options.map(() => 0);
        const order = q.options.map((_, i) => i).sort((a, b) => pts[b] - pts[a]);
        const max = Math.max(1, ...pts);
        const hidden = !st.showResults || !res.answered;
        redo = () => this.update(res, st);
        fitRank(el, () => redo());
        order.forEach((opt, place) => {
          const x = rows[opt];
          x.pos.textContent = hidden ? '•' : String(place + 1);
          x.fill.style.width = hidden ? '0' : `${(pts[opt] / max) * 100}%`;
        });
        placeRank(el, rows, hidden ? rows.map((_, i) => i) : order);
      },
    };
  }
  return { el: h('div'), update() {} };
}
function scaleDot(dot, avg, hidden, preview) {
  dot.classList.toggle('off', avg == null || hidden);
  if (avg == null || hidden) { dot.textContent = hidden ? '?' : '–'; dot.dataset.v = '0'; return; }
  if (preview) dot.textContent = avg.toFixed(1).replace('.', DEC).replace(DEC + '0', '');
  else countUp(dot, avg, { dec: 1 });
}
function scaleSingleViz(q, ctx) {
  const span = q.max - q.min || 1;
  const vals = Array.from({ length: q.max - q.min + 1 }, (_, i) => q.min + i);
  const fill = h('div.sr-fill');
  const dot = h('div.sr-dot', '–');
  const nEl = h('b', '0');
  const cols = vals.map((v) => {
    const cnt = h('span.ss-cnt');
    const bar = h('div.sr-column', h('div.ss-badge', cnt));
    return { bar, cnt, label: h('span.ss-val', String(v)) };
  });
  const row = h('div.sr-row.ss-row',
    h('div.ss-meta', h('span.ss-k', 'Ø Durchschnitt'), h('span.ss-n', nEl, ' Antworten')),
    h('div.sr-columns', cols.map((c) => c.bar)),
    h('div.sr-bar', fill, dot),
    h('div.ss-values', cols.map((c) => c.label)));
  const el = h('div.sr.ss', { style: { '--n': vals.length, '--c': OPTION_COLORS[0], '--fs': 'min(4.5cqw, 6cqh)' } },
    scaleSide(q, 0), h('div.sr-rows.ss-rows', row), scaleSide(q, 1));
  return {
    el,
    waitEl: null,
    update(res, st) {
      const hidden = !st.showResults;
      const counts = res.counts || vals.map(() => 0);
      const total = counts.reduce((a, b) => a + b, 0);
      const max = Math.max(1, ...counts);
      const has = !hidden && res.avg != null;
      el.classList.toggle('hidden-results', hidden);
      const pos = has ? ((res.avg - q.min) / span) * 100 : 0;
      fill.style.width = `${pos}%`;
      dot.style.left = `${pos}%`;
      scaleDot(dot, has ? res.avg : null, hidden, st.preview);
      dot.title = has ? `Ø ${res.avg.toFixed(2).replace('.', DEC)} · ${res.answered || total} Antworten` : '';
      nEl.textContent = String(res.answered || total || 0);
      cols.forEach((c, i) => {
        const v = counts[i] || 0;
        c.bar.style.height = hidden ? '0' : `${(v / max) * 100}%`;
        const top = !hidden && v > 0 && v === max;
        c.bar.classList.toggle('top', top);
        c.label.classList.toggle('top', top);
        c.bar.classList.toggle('zero', !hidden && !v);
        c.bar.classList.toggle('near-average', has && Math.abs(vals[i] - res.avg) <= .75);
        if (hidden) { c.cnt.textContent = ''; c.cnt.dataset.v = ''; }
        else if (c.cnt.dataset.v !== String(v)) { if (st.preview) { c.cnt.textContent = v; c.cnt.dataset.v = v; } else countUp(c.cnt, v); }
        c.bar.title = !hidden && total ? `${vals[i]}: ${v} (${Math.round((v / total) * 100)} %)` : '';
      });
    },
  };
}
function stageContent(q, ctx = {}) {
  if (q.type === 'content' && q.mini) return { nodes:[h('div.mg-break',h('h1.p-title.q-box',q.title),miniIntro(q.mini,false))], viz:null };
  if (q.type === 'content') return { nodes: [q.bg ? slideBg(q) : null, slideView(q, { ...ctx, animate: ctx.animate ?? ctx.live })].filter(Boolean), viz: null };
  if (q.type === 'video') return { nodes: [videoPlaceholder(q, ctx)], viz: null };
  const viz = makeViz(q, { ...ctx, narrow: !!q.image });
  const credit = q.credit || q.creditTitle ? h('small.p-credit', creditLine(q.creditTitle, q.credit)) : null;
  if (q.creditTitle && isScored(q)) {
    // Der Titel kann die Lösung verraten: beim Quiz erst mit der Auflösung zeigen
    const names = credit.querySelectorAll('.credit-name'), update = viz.update;
    const show = (on) => { names.forEach((x) => { x.hidden = !on; }); credit.hidden = !on && !q.credit; };
    show(false);
    viz.update = (res, st) => { show(st.phase === 'closed'); return update.call(viz, res, st); };
  }
  const title = rich('h1.p-title.q-box' + cls(lenClass(q.title, 70, 150)), q.title || defaultTitle(q) || (ctx.placeholder ? 'Deine Frage …' : ' '));
  const vizBox = h('div.p-viz', { 'data-spot': figureSpot(q) }, viz.el);
  if (q.image) {
    const body = h('div.p-body.with-img');
    // Seitenverhältnis merken → das Bild füllt den verfügbaren Platz exakt (auch kleine Bilder werden größer)
    const src = mediaUrl(q.image);
    const img = h('img', { src, alt: '', onload: () => { if (img.naturalWidth && img.naturalHeight) { const ar = (img.naturalWidth / img.naturalHeight).toFixed(4); imgRatio.set(src, ar); img.style.setProperty('--ar', ar); } } });
    if (imgRatio.has(src)) img.style.setProperty('--ar', imgRatio.get(src));
    framedImg(img, src);
    const imgBox = h('div.p-img', { title: ctx.live ? 'Klicken: Bild groß/klein (I)' : null }, img, credit);
    if (ctx.live) imgBox.addEventListener('click', () => body.classList.toggle('only-img'));
    // Höhe des Bildes messen → die Fläche daneben (Diagramm, Wortwolke …) wird gleich hoch (CSS: --img-h)
    observeStageImage(imgBox, () => body.style.setProperty('--img-h', img.offsetHeight + 'px'));
    body.append(imgBox, vizBox);
    return { nodes: [title, body], viz };
  }
  // Bildnachweis ohne Fragebild (z. B. Fotos in den Antwortoptionen): klein unten rechts
  if (credit) credit.classList.add('solo');
  return { nodes: [title, h('div.p-body', vizBox), credit].filter(Boolean), viz };
}
function barsViz(q, kind, ctx) {
  const labels = q.options;
  // Lange Antworten, lange Wörter oder viele Optionen → waagerechte Balken (Text hat die volle Breite).
  // Neben einem Fragebild ist die Spalte schmal: dort schon ab kurzen Texten waagerecht, Text über dem Balken.
  const texts = labels.map((l) => plain(l || ''));
  const maxLen = Math.max(0, ...texts.map((t) => t.length));
  const longWord = Math.max(0, ...texts.flatMap((t) => t.split(/\s+/).map((w) => w.length)));
  const narrow = !!ctx.narrow;
  // Im Editor fest wählbar (q.chart: 'col' = Säulen, 'bar' = Balken); sonst automatisch
  const horiz = q.chart === 'bar' || (q.chart !== 'col' && (labels.length > 5 || maxLen > (narrow ? 6 : 20) || longWord > (narrow ? 6 : 13)));
  const imgs = q.optionImages || [];
  const pic = (i) => (imgs[i] ? h('span.bimg', h('img', { src: mediaUrl(imgs[i]), alt: '' })) : null);
  // Kennzeichen vor der Antwort: kein A/B/C (die Farbe ordnet schon zu, so bleibt Platz für den Text) –
  // nur ✓/✗ bei Wahr/Falsch; beim Auflösen eines Quiz entfallen die Kästchen – richtige Säule + Name werden hervorgehoben
  const mark = (i) => (q.tf ? h('i', optMark(q, i)) : h('i.reveal-only', { 'aria-hidden': 'true' }));
  // .short: viele, aber kurze Antworten (z. B. 7 Farben) – schmale Textspalte, lange Balken, größere Schrift
  // Säulen mit langen Texten: Schrift kleiner, mehr Zeilen – die Säulen werden dafür kürzer (statt Text abzuschneiden).
  // Grenzen je nach Säulenbreite (viele Säulen oder neben einem Bild = schmaler)
  const cap = narrow ? 0.6 : labels.length <= 4 ? 1 : labels.length <= 6 ? 0.8 : 0.65;
  const lblSize = horiz ? '' : maxLen > 60 * cap || longWord > 16 * cap ? '.lbl-xl' : maxLen > 28 * cap || longWord > 12 * cap ? '.lbl-l' : '';
  const el = h('div.bars' + (q.tf ? '.tf' : '') + lblSize + (horiz ? '.h' : '') + (horiz && narrow ? '.narrow' : '') + (horiz && maxLen > 70 ? '.long' : '') + (horiz && !narrow && maxLen <= 24 && longWord <= 13 ? '.short' : '') + (imgs.some(Boolean) ? '.with-img' : ''));
  el.style.setProperty('--n', labels.length); // Säulen: gleich breite Spalten im Raster
  const waitNum = h('div.qw-num', '0');
  const waitEl = h('div.quiz-wait', { hidden: true }, waitNum, h('div.qw-lab', 'Antworten'));
  const parts = labels.map((l, i) => {
    const c = optColor(q, i);
    if (horiz) {
      const fill = h('div.hfill');
      const val = h('div.hv', '0');
      // wie das Ranking: Kästchen in der Antwortfarbe (Buchstabe wie auf den Handys), Text im Balken, Zahl rechts
      const row = h('div.hbar', { style: { '--c': c } }, h('span.pos', h('span.ltr', optMark(q, i))), h('div.track', fill, pic(i), l || !imgs[i] ? h('div.lt', rich('span', l || '—')) : null), val);
      el.append(row);
      return { b: row, val, fill };
    }
    const val = h('div.val', '0');
    const col = h('div.col');
    const b = h('div.bar', { style: { '--c': c } }, h('div.colwrap', val, col), pic(i), h('div.lbl', mark(i), l || !imgs[i] ? rich('span', l || '—') : null));
    el.append(b);
    return { b, val, col };
  });
  let last = null;
  const hold = revealHold(q, ctx, () => out.update(...last));
  const out = {
    el,
    waitEl: kind === 'quiz' && ctx.live ? waitEl : null,
    update(res, st) {
      last = [res, st];
      const counts = res.counts || labels.map(() => 0);
      const max = Math.max(1, ...counts);
      const total = counts.reduce((a, b) => a + b, 0);
      const wait = hold(st), closed = q.type === 'quiz' && st.phase === 'closed', reveal = closed && !wait;
      const hidden = !st.showResults && !closed;
      el.classList.toggle('hidden-results', hidden);
      el.classList.toggle('reveal-mode', reveal);
      parts.forEach((x, i) => {
        if (horiz) x.fill.style.width = hidden ? '0' : `${(counts[i] / max) * 100}%`;
        else {
          x.col.style.height = hidden ? '' : `calc((100% - 3.4em) * ${counts[i] / max})`;
          x.col.classList.toggle('low', counts[i] / max < (imgs.some(Boolean) ? 0.45 : 0.25)); // zu niedrig für das ✓ (mit Antwortbildern sind alle Säulen kürzer)
        }
        if (x.val.dataset.v !== String(counts[i])) { if (st.preview) { x.val.textContent = counts[i]; x.val.dataset.v = counts[i]; } else countUp(x.val, counts[i]); }
        x.val.title = total ? Math.round((counts[i] / total) * 100) + ' %' : '';
        x.b.classList.toggle('correct', !!(q.correct && q.correct.includes(i)));
      });
      // Beschriftungen an die Säulenbreite bzw. die Balken an die Folienhöhe anpassen (gleich und nach dem Größenwechsel der Schrift)
      requestAnimationFrame(() => fitBarLabels(el));
      clearTimeout(el._fitT); el._fitT = setTimeout(() => fitBarLabels(el), 450);
      if (kind === 'quiz' && ctx.live) {
        waitEl.hidden = !hidden;
        if (hidden && waitNum.dataset.v !== String(res.answered)) {
          countUp(waitNum, res.answered || 0, { ms: 400 });
          waitNum.animate([{ transform: 'scale(1.18)' }, { transform: 'scale(1)' }], { duration: 300, easing: 'ease-out' });
        }
      }
    },
  };
  return out;
}
function fitBarLabels(el) {
  if (!el.isConnected) return;
  // Bei Größenwechsel (Drehen, Vollbild) neu anpassen. Beobachtet wird die Umgebung: feste Spaltenbreiten
  // (richtige Säule breiter) halten .bars selbst sonst gleich groß.
  if (!el._fitRO && window.ResizeObserver && el.parentElement) {
    let last = '';
    el._fitRO = new ResizeObserver(([e]) => {
      const key = Math.round(e.contentRect.width / 8) + ':' + Math.round(e.contentRect.height / 8);
      if (last && key !== last) { clearTimeout(el._fitR); el._fitR = setTimeout(() => fitBarLabels(el), 30); } // die erste Meldung ist nur die Ausgangsgröße
      last = key;
    });
    el._fitRO.observe(el.parentElement);
  }
  if (!fitBarLabels.onResize) { // zusätzlich beim Drehen/Fenstergröße (falls der Beobachter verzögert meldet)
    let t;
    fitBarLabels.onResize = () => { clearTimeout(t); t = setTimeout(() => document.querySelectorAll('.bars').forEach(fitBarLabels), 150); };
    window.addEventListener('resize', fitBarLabels.onResize);
  }
  if (el.classList.contains('h')) return fitHBars(el);
  el.classList.add('fitting'); // ohne Übergänge messen (sonst Zwischengrößen der Schrift)
  el.style.removeProperty('--lf');
  el.style.removeProperty('--lfc');
  el.style.removeProperty('grid-template-columns');
  let k = 1, kc = 1;
  const reveal = el.classList.contains('reveal-mode');
  const gap = parseFloat(getComputedStyle(el).columnGap) || 0;
  const edge = (sp) => { const cs = getComputedStyle(sp); return parseFloat(cs.paddingLeft) + parseFloat(cs.paddingRight) + parseFloat(cs.borderLeftWidth) + parseFloat(cs.borderRightWidth); };
  const bars = [...el.children].filter((b) => b.classList.contains('bar')), labels = bars.map((b) => b.querySelector('.lbl > span'));
  /** Breite des längsten Worts je Säule. Erst alle Messfelder einsetzen, dann alle ablesen: Der Browser rechnet nur einmal statt je Wort. */
  const longest = () => {
    const probes = labels.map((sp) => (sp ? sp.textContent.split(/[\s\-–/]+/).filter(Boolean) : []).map((word) => {
      const x = h('span', { style: { position: 'absolute', visibility: 'hidden', whiteSpace: 'nowrap', padding: '0', border: '0' } });
      x.textContent = word;
      return x;
    }));
    probes.forEach((list, i) => { if (list.length) labels[i].append(...list); });
    const widths = probes.map((list) => Math.max(0, ...list.map((x) => x.offsetWidth)));
    probes.flat().forEach((x) => x.remove());
    return widths;
  };
  let words = longest();
  const isCor = (b) => reveal && b.classList.contains('correct');
  // 1) Richtige Säule verbreitern, wenn ihr längstes Wort sonst nicht hineinpasst
  const cors = bars.filter(isCor);
  if (cors.length && cors.length < bars.length) {
    const n = bars.length, m = cors.length, bw = cors[0].clientWidth;
    let need = bw;
    bars.forEach((b, i) => { if (isCor(b) && labels[i]) need = Math.max(need, words[i] + edge(labels[i]) + 2 - gap); });
    if (need > bw + 1) {
      const free = Math.max(0, el.clientWidth - n * bw - (n - 1) * gap); // Platz neben den Säulen
      let cw = Math.min(need, bw * 1.8);
      let ow = bw - Math.max(0, m * (cw - bw) - free) / (n - m);
      if (ow < bw * 0.6) { ow = bw * 0.6; cw = Math.min(cw, bw + (free + (n - m) * (bw - ow)) / m); }
      // in Prozent: bleibt beim Drehen/Vergrößern stimmig, auch bevor neu angepasst wird
      const W = el.clientWidth || 1;
      el.style.gridTemplateColumns = bars.map((b) => (((isCor(b) ? cw : ow) / W) * 100).toFixed(2) + '%').join(' ');
      words = longest();
    }
  }
  // 2) Schriftfaktoren: übrige Beschriftungen gemeinsam (--lf), richtige Antwort eigener Maßstab (--lfc)
  bars.forEach((bar, i) => {
    const sp = labels[i];
    if (!sp) return;
    const cor = isCor(bar); // reicht bis in die Säulenabstände
    const avail = bar.clientWidth + (cor ? gap : 0) - edge(sp) - 2; // 2 px Reserve für Rundungen (Rahmen, Subpixel)
    if (avail <= 0 || words[i] <= avail) return;
    if (cor) kc = Math.min(kc, avail / words[i]); else k = Math.min(k, avail / words[i]);
  });
  if (k < 1) el.style.setProperty('--lf', Math.max(0.55, k * 0.96).toFixed(3));
  if (kc < 1) el.style.setProperty('--lfc', Math.max(0.7, kc * 0.96).toFixed(3));
  void el.offsetWidth;
  el.classList.remove('fitting');
}
function fitHBars(el) {
  el.style.removeProperty('--hs');
  const rows = [...el.children].filter((c) => c.classList.contains('hbar'));
  if (!rows.length) return;
  const cs = getComputedStyle(el);
  const inner = (x, s) => x.clientHeight - parseFloat(s.paddingTop) - parseFloat(s.paddingBottom);
  // Neben einem Bild wächst .bars mit den Zeilen, begrenzt ist nur die Fläche darum – deshalb zählt das kleinere Maß (je Durchgang neu)
  const box = el.parentElement, bs = box && getComputedStyle(box);
  const room = () => { const own = inner(el, cs), out = box ? inner(box, bs) : 0; return out > 0 ? Math.min(own, out) : own; };
  for (let i = 0; i < 4; i++) { // Zeilenumbrüche ändern sich mit der Schrift → wenige Durchgänge
    const last = rows[rows.length - 1];
    const avail = room();
    if (avail <= 0) return;
    const used = last.offsetTop + last.offsetHeight - rows[0].offsetTop; // Layout-Maße (unabhängig von Skalierung)
    if (used <= avail + 1) break;
    const cur = parseFloat(el.style.getPropertyValue('--hs')) || 1;
    if (cur <= 0.55) break;
    el.style.setProperty('--hs', Math.max(0.55, cur * (avail / used) * 0.97).toFixed(3));
  }
}
function revealHold(q, ctx, again) {
  let seen = false, done = false, timer = 0;
  return (st) => {
    if (st.phase !== 'closed') { clearTimeout(timer); timer = 0; seen = !st.preview; done = false; return false; }
    if (done || !seen || st.preview || !ctx.live || !holdsReveal(q)) return false;
    if (!timer) timer = setTimeout(() => { timer = 0; done = true; again(); }, REVEAL_HOLD);
    return true;
  };
}
function estTicks(min, max, dec = 0) {
  const span = max - min;
  if (!(span > 0)) return [min];
  const mag = 10 ** Math.floor(Math.log10(span / 4));
  const cands = [mag / 10, mag / 5, mag / 4, mag / 2, mag, 2 * mag, 2.5 * mag, 5 * mag, 10 * mag].filter((x) => x >= 10 ** -dec - 1e-12);
  const near = (a, b) => Math.abs(a - b) < 1e-9 * Math.max(1, Math.abs(b));
  const fits = (x) => near(Math.round(min / x) * x, min) && near(Math.round(max / x) * x, max);
  // am liebsten ein Schritt, der genau auf Anfang und Ende passt (2–7 Abschnitte, möglichst 4)
  const exact = cands.filter((x) => fits(x) && span / x >= 2 && span / x <= 7).sort((a, b) => Math.abs(span / a - 4) - Math.abs(span / b - 4))[0];
  const st = exact || cands.find((x) => span / x <= 5) || 10 * mag;
  const out = [min];
  for (let v = Math.ceil(min / st - 1e-9) * st; v < max - 1e-9; v += st) {
    const r = +v.toFixed(Math.max(dec, 6));
    if (r - min > st * (exact ? 0.01 : 0.55) && max - r > st * (exact ? 0.01 : 0.55)) out.push(r);
  }
  out.push(max);
  return out;
}
function estimateViz(q, ctx) {
  const dec = q.decimals || 0;
  const u = q.unit ? ' ' + q.unit : '';
  const span = q.max - q.min || 1;
  const pos = (v) => `${((v - q.min) / span) * 100}%`;
  const cols = Array.from({ length: 20 }, () => h('div.est-col', h('i')));
  const avgM = h('div.est-mark.avg', h('span'));
  const medM = h('div.est-mark.med', h('span'));
  const corM = h('div.est-mark.cor', h('span'));
  const plot = h('div.est-plot', h('div.est-cols', cols), avgM, medM, corM);
  // Skala mit runden Zwischenwerten, Enden bündig; zu eng → jede zweite Zahl weglassen. Große Zahlen gekürzt:
  // ab fünf Stellen in Tausend (0 · 5 · 10 · 15, darunter „in Tausend m²“), ab einer Million in Millionen, ab einer Milliarde in Milliarden
  const big = Math.max(Math.abs(q.min), Math.abs(q.max));
  const [div, word, short] = big >= 1e9 ? [1e9, 'Milliarden', 'Mrd.'] : big >= 1e6 ? [1e6, 'Millionen', 'Mio.'] : big >= 1e4 ? [1e3, 'Tausend', ''] : [1, '', ''];
  const tickFmt = (v) => (div > 1 ? Number(v).toLocaleString('de-DE', { maximumFractionDigits: 2 }) : fmtNum(v, dec));
  // Ø, Median und Lösung: bei Millionen/Milliarden ebenfalls kurz („1,5 Mrd. m²“), Tausender bleiben ausgeschrieben
  const valFmt = (v) => (short ? Number(v / div).toLocaleString('de-DE', { maximumFractionDigits: 2 }) + ' ' + short : fmtNum(v, dec));
  const tickEls = estTicks(q.min / div, q.max / div, div > 1 ? 2 : dec).map((v, i, a) => h('span' + (i === 0 ? '.first' : i === a.length - 1 ? '.last' : ''), { style: { left: pos(v * div) } }, tickFmt(v)));
  const ticks = h('div.est-ticks', tickEls);
  const thin = () => {
    tickEls.forEach((t) => { t.hidden = false; });
    for (let k = 1; k < 4; k++) {
      const vis = tickEls.filter((t) => !t.hidden);
      let clash = false;
      for (let i = 1; i < vis.length; i++) if (vis[i].getBoundingClientRect().left < vis[i - 1].getBoundingClientRect().right + 8) { clash = true; break; }
      if (!clash || vis.length <= 2) break;
      // innere Zahlen ausdünnen (jede zweite), Anfang und Ende bleiben
      vis.slice(1, -1).forEach((t, i) => { if (i % 2 === 0) t.hidden = true; });
    }
  };
  /** Lösung nahe am Rand der Skala: Das Schild rückt nach innen, die Linie bleibt genau auf der Zahl */
  const inside = () => {
    if (corM.hidden || !plot.offsetWidth) return;
    const lab = corM.firstChild, half = lab.offsetWidth / 2, x = plot.offsetWidth * parseFloat(corM.style.left) / 100;
    lab.style.setProperty('--dx', `${Math.round(Math.max(0, half - x) - Math.max(0, x + half - plot.offsetWidth))}px`);
  };
  if (window.ResizeObserver) new ResizeObserver(() => { thin(); inside(); }).observe(ticks);
  const unitLab = [word && 'in ' + word, q.unit].filter(Boolean).join(' ');
  const unitEl = unitLab ? h('div.est-unit-lab', unitLab) : null;
  const statAvg = h('b', '–'), statMed = h('b', '–');
  // Anzahl der Schätzungen steht schon unten rechts auf der Bühne – hier nur Durchschnitt und Median
  const stats = h('div.est-stats', h('div', h('small', 'Durchschnitt'), statAvg), h('div', h('small', 'Median'), statMed));
  const el = h('div.est-viz', stats, plot, ticks, unitEl);
  let last = null;
  const hold = revealHold(q, ctx, () => out.update(...last));
  const out = {
    el,
    waitEl: null,
    update(res, st) {
      last = [res, st];
      const bins = res.bins || [];
      const max = Math.max(1, ...bins);
      const wait = hold(st), closed = st.phase === 'closed', reveal = closed && !wait;
      const hidden = !st.showResults && !closed;
      el.classList.toggle('hidden-results', hidden);
      el.classList.toggle('reveal-mode', reveal);
      cols.forEach((c, i) => { c.firstChild.style.height = hidden ? '0' : `${((bins[i] || 0) / max) * 100}%`; });
      const show = (m, v, label) => { m.hidden = v == null || hidden; if (v != null) { m.style.left = pos(Math.max(q.min, Math.min(q.max, v))); m.firstChild.textContent = label + valFmt(v) + u; } };
      show(avgM, res.avg, 'Ø '); show(medM, res.median, 'Median ');
      corM.hidden = !reveal || q.correct == null;
      if (!corM.hidden) { corM.style.left = pos(q.correct); corM.firstChild.replaceChildren(icon('target'), ' ' + valFmt(q.correct) + u); }
      statAvg.textContent = res.avg == null || hidden ? '–' : valFmt(res.avg) + u;
      statMed.textContent = res.median == null || hidden ? '–' : valFmt(res.median) + u;
      if (el.isConnected) { thin(); inside(); } // Zahlen der Skala und Schild prüfen (auch wo kein ResizeObserver feuert)
    },
  };
  return out;
}
function fitRank(el, again) {
  const box = el.parentElement, rows = [...el.children];
  if (!box || !el.isConnected || !rows.length) return;
  if (!el._fitRO && window.ResizeObserver) {
    let last = '';
    el._fitRO = new ResizeObserver(([e]) => {
      const key = Math.round(e.contentRect.width / 8) + ':' + Math.round(e.contentRect.height / 8);
      if (last && key !== last) { clearTimeout(el._fitR); el._fitR = setTimeout(again, 30); }
      last = key;
    });
    el._fitRO.observe(box);
  }
  for (const r of rows) r.style.fontSize = '';
  el.style.rowGap = '';
  const cs = getComputedStyle(box), avail = box.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom);
  const gap = parseFloat(getComputedStyle(el).rowGap) || 0, size = parseFloat(getComputedStyle(rows[0]).fontSize);
  if (avail <= 0) return;
  // kleiner, bis alle Zeilen in die Fläche passen und kein Wort breiter als seine Zeile ist
  const texts = [...el.querySelectorAll('.txt')];
  const fits = (k) => rows.reduce((s, r) => s + r.offsetHeight, 0) + gap * k * (rows.length - 1) <= avail + 1 && !texts.some((t) => t.scrollWidth > t.clientWidth);
  el.classList.add('fitting');
  for (let k = 1; !fits(k) && k > 0.5;) {
    k = Math.round((k - 0.04) * 100) / 100;
    for (const r of rows) r.style.fontSize = (size * k).toFixed(2) + 'px';
    el.style.rowGap = (gap * k).toFixed(2) + 'px';
  }
  el.classList.remove('fitting');
}
function placeRank(el, rows, order) {
  const gap = parseFloat(getComputedStyle(el).rowGap) || 0;
  const tops = rows.map((x) => x.r.offsetTop), heights = rows.map((x) => x.r.offsetHeight);
  let y = Math.min(...tops);
  for (const opt of order) {
    rows[opt].r.style.transform = Math.abs(y - tops[opt]) < 1 ? '' : `translateY(${y - tops[opt]}px)`;
    y += heights[opt] + gap;
  }
}
function gapViz(q, ctx) {
  const { segs, words } = gapParse(q.text);
  const bankWords = gapBank(q);
  const len = plain(String(q.text || '').replace(/[[\]]/g, '')).length;
  const text = h('div.gapv-text' + (len > 220 ? '.xlong' : len > 130 ? '.long' : len > 70 ? '.mid' : ''));
  const seg =(t) => String(t || '').split('\n').flatMap((line, i) => [i ? h('br') : null, ...inlineNodes(line)]).filter(Boolean);
  const slots = [], pcts = [];
  segs.forEach((s, g) => {
    text.append(...seg(s));
    if (g >= words.length) return;
    const pct = h('span.gapv-pct');
    const sl = h('span.gapv-slot', { style: { '--i': g } }, h('span.gapv-num', String(g + 1)), pct);
    slots.push(sl); pcts.push(pct); text.append(sl);
  });
  const cells = bankWords.map(() => h('span.gapv-cell'));
  const chips = bankWords.map((w, i) => { const c = h('span.gapv-word', { style: { '--i': i } }, w); cells[i].append(c); return c; });
  const bank = h('div.gapv-bank', cells);
  const empty = !words.length ? h('div.p-empty', h('div', 'Setze Lücken mit [eckigen Klammern] im Text.')) : null;
  const el = h('div.gapv', empty || text, empty ? null : bank); // Antwortzahl steht schon unten rechts
  // Lücken so breit wie das längste Wort (beim Einfliegen springt der Text nicht). Passt alles nicht in die Fläche
  // (neben einem Bild, Hochformat, langer Text), wird die Schrift schrittweise kleiner (--fit, bis 55 %).
  let fitRaf = 0, fitW = 0, fitH = 0;
  const fit = () => {
    fitRaf = 0;
    if (!el.isConnected || !el.clientHeight) return;
    if (el.clientWidth === fitW && el.clientHeight === fitH) return;
    fitW = el.clientWidth; fitH = el.clientHeight;
    const measure = () => { const w = Math.max(0, ...chips.map((c) => c.offsetWidth)); if (w) text.style.setProperty('--gap-w', w + 'px'); };
    let k = 1;
    el.style.setProperty('--fit', k); measure();
    while (k > 0.55 && (el.scrollHeight > el.clientHeight + 2 || text.scrollWidth > text.clientWidth + 2)) {
      k = Math.round((k - 0.06) * 100) / 100;
      el.style.setProperty('--fit', k); measure();
    }
  };
  const refit = () => { if (!fitRaf) fitRaf = requestAnimationFrame(fit); };
  if (typeof ResizeObserver === 'function') new ResizeObserver(refit).observe(el);
  requestAnimationFrame(fit);
  let shown = false, timers = [];
  const flip = (c, parent, delay) => {
    const r0 = c.getBoundingClientRect();
    parent.append(c);
    const r1 = c.getBoundingClientRect();
    const dx = r0.left + r0.width / 2 - (r1.left + r1.width / 2), dy = r0.top + r0.height / 2 - (r1.top + r1.height / 2);
    if (!r1.width || (Math.abs(dx) < 1 && Math.abs(dy) < 1)) return;
    c.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: `translate(${dx * 0.1}px, ${dy * 0.1 - 18}px) scale(1.12)`, offset: 0.7 }, { transform: 'none' }],
      { duration: 700, delay, easing: 'cubic-bezier(.22,1,.36,1)', fill: 'backwards' });
  };
  return {
    el,
    update(res, st) {
      const reveal = st.phase === 'closed';
      const n = res.answered || 0;
      pcts.forEach((p, g) => {
        const k = res.gaps ? res.gaps[g] || 0 : 0;
        const f = n ? k / n : 0;
        p.textContent = n ? `${Math.round(f * 100)} %` : '–';
        p.dataset.tone = !n ? '' : f >= 0.7 ? 'good' : f >= 0.4 ? 'mid' : 'low';
        p.title = n ? `${k} von ${n} richtig` : '';
      });
      if (reveal === shown) return;
      shown = reveal;
      timers.forEach(clearTimeout); timers = [];
      el.classList.toggle('revealed', reveal);
      const fast = st.preview;
      bankWords.forEach((w, i) => {
        const g = words.indexOf(w);
        const target = reveal && g >= 0 ? slots[g] : cells[i];
        if (fast) { target.append(chips[i]); return; }
        flip(chips[i], target, reveal ? 250 + g * 420 : 0);
      });
      slots.forEach((sl, g) => {
        sl.classList.remove('done');
        if (!reveal) return;
        if (fast) sl.classList.add('done');
        else timers.push(setTimeout(() => sl.classList.add('done'), 250 + g * 420 + 650));
      });
    },
  };
}
function seg(options, value, onChange) {
  const el = h('div.seg', { role: 'tablist' });
  const draw = (v) => el.replaceChildren(...options.map(([k, label]) => h('button' + (k === v ? '.on' : ''), { type: 'button', role: 'tab', 'aria-selected': k === v ? 'true' : 'false', onclick: () => { draw(k); onChange(k); } }, label)));
  draw(value);
  return el;
}