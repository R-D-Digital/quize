/* QuizE – Tabellen-Spiel auf dem Handy: Stufe wählen, Quiz wählen, Ergebnis, eigene Tabelle (Teil der Teilnehmer-App) */
'use strict';

const LG_COLORS = ['#3b82f6', '#22c55e', '#eab308', '#ef4444']; // wie LEVEL_COLORS in teacher.js
const lgCol = (lv) => (lv >= 0 ? LG_COLORS[lv] : 'var(--brand)');
/** --lc wie in der Übersicht, --lf = kräftige Fläche, --lt = lesbare Schrift darauf (wie LG_FILL in league-host.js) */
const lgVars = (lv) => (lv >= 0 ? { '--lc': LG_COLORS[lv], '--lf': ['#2f6fe4', '#17934a', '#f7c81e', '#dc3030'][lv], '--lt': lv === 2 ? '#2a1e00' : '#fff' } : { '--lc': 'var(--brand)' });
let lgLv = null; // offene Stufe (Liste der Quizze); null = Übersicht der Stufen
let lgShownLast = 0; // Ergebnis, das schon gefeiert wurde (Konfetti nur einmal)

const lgSig = (lv) => h('span.lv-sig', { style: { '--lc': lgCol(lv) }, 'aria-hidden': 'true' }, [0, 1, 2, 3].map((k) => h('i' + (k <= lv ? '.on' : ''))));
const lgTier = (lv) => state.lg.tiers.find((t) => t.lv === lv) || { lv, name: '' };
/** noch verbleibende Zeit in Worten */
function lgLeftText(ms) {
  if (ms <= 0) return 'Zeit ist um';
  const m = Math.ceil(ms / 60e3);
  if (m < 60) return `noch ${m} Min.`;
  const hh = Math.floor(m / 60);
  if (hh < 24) return `noch ${hh} Std.${m % 60 ? ` ${m % 60} Min.` : ''}`;
  const d = Math.floor(hh / 24);
  return `noch ${d} ${d === 1 ? 'Tag' : 'Tage'}${hh % 24 ? ` ${hh % 24} Std.` : ''}`;
}
setInterval(() => { for (const el of document.querySelectorAll('.lg-left')) el.textContent = '⏳ ' + lgLeftText(Number(el.dataset.end) - serverTime()); }, 10e3);
const lgLeftEl = () => h('span.lg-left', { 'data-end': String(state.lg.endsAt) }, '⏳ ' + lgLeftText(state.lg.endsAt - serverTime()));

/** einfache Rückfrage als Blatt von unten */
function lgSheet(title, text, ok, onOk, okCls = '.primary') {
  const bg = h('div.sheet-bg');
  const close = () => bg.remove();
  bg.addEventListener('mousedown', (e) => { if (e.target === bg) close(); });
  bg.append(h('div.sheet.lg-sheet', h('b', title), text ? h('p', text) : null,
    h('div.lg-sheet-btns', h('button.btn', { type: 'button', onclick: close }, 'Abbrechen'), h('button.btn' + okCls, { type: 'button', onclick: () => { close(); onOk(); } }, ok))));
  document.body.append(bg);
}

async function lgCall(path, body = {}) {
  try {
    const r = await api(`/api/s/${me.code}/${path}`, { body: { pid: me.pid, token: me.token, ...body } });
    vibrate(10);
    editing = null; viewSlide = null; navDir = 0;
    if (r.state && (!state || !(state.seq > r.state.seq))) state = r.state;
    screenKey = '';
    render();
  } catch (e) {
    toast(e.message, 'error');
    if (e.status === 403) connStatus('offline');
  }
}
/** told: der Hinweis zum Aufstieg stand schon im Startfenster der Landkarte */
function lgPlay(sid, lv, told = false) {
  const lg = state.lg;
  const go = () => { lgLv = lv; lgCall('lg-play', { sid, lv }); };
  if (!told && lg.levels && lg.tier != null && lv > lg.tier) {
    return lgSheet(`⬆ In „${lgTier(lv).name}“ trainieren?`, `Gibst du hier ein Ergebnis ab, steigst du in die Tabelle „${lgTier(lv).name}“ auf. Deine Punkte nimmst du mit, dort zählen sie aber nur noch zum Teil: je Stufe Abstand halb so viel.`, 'Los geht’s', go);
  }
  go();
}
/** Quiz abbrechen (Leiste über dem Quiz) */
function lgQuit() {
  lgSheet('Quiz abbrechen?', 'Dieser Durchlauf zählt dann nicht. Dein bisheriger Bestwert bleibt.', 'Abbrechen', () => lgCall('lg-quit'), '.danger');
}
/** Quellen am Ende eines Quiz: Ergebnis werten und gleich zurück zu den Quizzen */
const lgBackBtn = (cls = '') => h('button.btn' + cls, { type: 'button', onclick: async () => { if (state.lg.attempt) await selfNav(1); lgBack(); } }, icon('prev'), ' Zurück zur Auswahl');
function lgBack() {
  const L = state?.lg;
  if (!L || L.attempt || !L.last) return; // nicht gewertet (z. B. offline): im Quiz bleiben, sonst ginge der Durchlauf verloren
  lgLv = L.levels ? L.last.lv : null;
  return lgCall('lg-quit', { seen: true });
}
/** Leiste im Quiz: welches Quiz, welche Stufe, abbrechen */
function lgAttemptBar() {
  const a = state.lg.attempt;
  return h('div.lg-att', { style: { ...lgVars(a.lv) } },
    state.lg.levels ? lgSig(a.lv) : h('span', '🏆'),
    h('span.lg-att-t', h('b', a.title), state.lg.levels ? h('small', a.name) : null),
    h('button.lg-att-x', { type: 'button', onclick: lgQuit, 'aria-label': 'Quiz abbrechen' }, icon('close')));
}

// ------------------------------------------------------------ Bildschirme
function lgRender() {
  const lg = state.lg;
  if (state.phase === 'ended' || lg.ended) return lgEnded();
  if (LgMap.on()) LgMap.remember(lg.last); // Verbesserung nach der Rückkehr zur Karte zeigen
  if (lg.last) return lgResult();
  if (LgMap.on()) return LgMap.render(); // alle Designs: Landkarte statt Listen (league-map.js)
  if (!lg.levels) return lgHome();
  if (lgLv != null && lg.tiers.some((t) => t.lv === lgLv)) return lgList(lgLv);
  lgLv = null;
  return lgHome();
}

const lgN = (n) => Number(n || 0).toLocaleString('de-DE'); // Punkte mit Tausenderpunkt
const lgPct = (a, b) => (b ? Math.max(0, Math.min(1, a / b)) : 0);
/** Rang als runde Plakette (Gold/Silber/Bronze für die ersten drei mit Punkten) */
const lgRank = (rank, score) => h('b.lg-rk' + (rank <= 3 && score > 0 ? '.m' + rank : ''), String(rank));
/** Anteil, mit dem eine leichtere Stufe in der eigenen Tabelle zählt, als Zahl für „… %“ */
const lgShare = (w) => (w * 100).toLocaleString('de-DE');
/** Fortschrittsring (Anteil p), innen ein Text */
const lgRing = (p, inner, cls = '') => h('span.lg-ring' + cls, { style: { '--p': p.toFixed(3) } }, h('span', inner));

/** eigene Tabelle (Ausschnitt: Spitze und die Plätze um einen herum) */
function lgTableCard(final = false) {
  const tb = state.lg.table;
  if (!tb) return null;
  const t = lgTier(tb.lv);
  const rows = [];
  tb.rows.forEach((r, i) => {
    if (i && r.pos - tb.rows[i - 1].pos > 1) rows.push(h('div.lg-tr-sep', { 'aria-hidden': 'true' }, h('i'), h('i'), h('i'))); // Lücke im Ausschnitt
    rows.push(h('div.lg-tr' + (r.rank <= 3 && r.score > 0 ? '.r' + r.rank : '') + (r.id === me.pid ? '.me' : ''), { style: { '--i': i } }, lgRank(r.rank, r.score), avatar(r.name, r.avatar), h('span.lg-tr-n', r.name), h('strong', lgN(r.score)), h('i.lg-bar', { style: { '--pct': lgPct(r.score, tb.max).toFixed(3) }, 'aria-hidden': 'true' })));
  });
  return h('section.lg-board', { style: { ...lgVars(tb.lv) } },
    h('div.lg-board-h', state.lg.levels ? lgSig(tb.lv) : h('span', '🏆'), h('b', state.lg.levels ? `Tabelle ${t.name}` : 'Tabelle'), h('small', `${final ? 'Endstand · ' : ''}${tb.n} ${tb.n === 1 ? 'Person' : 'Personen'}`)),
    h('div.lg-board-rows', rows));
}

/** Quizze einer Stufe als Karten: Fortschrittsring (Bestwert), Titel, Spielen/Nochmal */
function lgSurveyRows(lv) {
  return state.lg.surveys.filter((s) => s.lv[lv]).map((s, i) => {
    const x = s.lv[lv];
    const b = x.best;
    const p = b ? lgPct(b.pts, x.max) : 0;
    const go = () => lgPlay(s.sid, lv);
    return h('div.lg-q' + (b ? '.done' : ''), { style: { '--i': i, ...lgVars(lv) } },
      lgRing(p, b ? Math.round(p * 100) + '%' : '–'),
      h('div.lg-q-t', rich('b', s.title),
        h('small', `${x.q} ${x.q === 1 ? 'Frage' : 'Fragen'} · bis ${lgN(x.max)} Punkte`),
        b ? h('small.lg-q-best', '⭐ ', h('b', lgN(b.pts)), ` Bestwert${b.tries > 1 ? ` · ${b.tries}× trainiert` : ''}`) : h('small.lg-q-best.none', 'noch nicht trainiert')),
      h('button.lg-q-go' + (b ? '.again' : ''), { type: 'button', onclick: go, 'aria-label': (b ? 'Nochmal trainieren: ' : 'Trainieren: ') + plain(s.title) }, b ? icon('reset') : icon('play')));
  });
}

/** Kopf mit Titel, Restzeit und (falls schon in einer Tabelle) Platz und Punkten */
function lgHero() {
  const lg = state.lg;
  const tb = lg.table;
  return h('section.lg-hero',
    h('div.lg-hero-top', h('span.lg-hero-ic', '🏆'), h('div.lg-hero-t', h('small', 'Tabellen-Spiel'), rich('h1', lg.title), lgLeftEl())),
    tb ? h('div.lg-hero-stat',
      h('div.lg-hero-rank', h('strong', tb.rank + '.'), h('small', `von ${tb.n}`)),
      h('div.lg-hero-pts', h('div', h('strong', lgN(tb.score)), h('small', ` / ${lgN(tb.max)} Punkte`)),
        h('i.lg-prog', h('i', { style: { width: lgPct(tb.score, tb.max) * 100 + '%' } })),
        h('small', lg.levels ? ['Tabelle ', h('b', lgTier(tb.lv).name)] : 'Deine Punkte')))
      : h('p.lg-hero-intro', lg.levels ? 'Wähle eine Stufe und ein Quiz. Mit deinem ersten Ergebnis kommst du in die Tabelle dieser Stufe – jedes Quiz geht beliebig oft, es zählt dein bestes Ergebnis.' : 'Wähle ein Quiz. Mit deinem ersten Ergebnis kommst du in die Tabelle – jedes Quiz geht beliebig oft, es zählt dein bestes Ergebnis.'));
}

/** Übersicht: Zeit, eigene Tabelle, Stufen (bzw. ohne Stufen direkt die Quizze) */
function lgHome() {
  const lg = state.lg;
  const key = 'lg:home:' + JSON.stringify([lg.tier, lg.table, lg.surveys, lg.endsAt, lg.title]);
  setScreen(key, () => {
    const sumAt = (lv) => lg.surveys.reduce((s, v) => s + (v.lv[lv] && v.lv[lv].best ? v.lv[lv].best.pts : 0), 0);
    const tiles = lg.levels ? lg.tiers.map((t, i) => {
      const low = lg.tier != null && t.lv < lg.tier;
      const mine = lg.tier === t.lv;
      const up = lg.tier != null && t.lv > lg.tier;
      const n = lg.surveys.filter((s) => s.lv[t.lv]).length;
      const sum = sumAt(t.lv);
      return h('button.lg-lv' + (mine ? '.mine' : '') + (up ? '.up' : ''), { type: 'button', style: { ...lgVars(t.lv), '--i': i }, onclick: () => { lgLv = t.lv; screenKey = ''; render(); vibrate(8); } },
        h('span.lg-lv-ic', lgSig(t.lv)),
        h('span.lg-lv-t',
          h('span.lg-lv-row', h('b.lg-lv-name', t.name), mine ? h('span.lg-tag', 'Deine Tabelle') : up ? h('span.lg-tag.up', icon('arrow-up'), ' Aufstieg') : low ? h('span.lg-tag.up', `zählt ${lgShare(t.w)} %`) : null),
          h('small', `${n} ${n === 1 ? 'Quiz' : 'Quizze'} · ${lgN(sum)} / ${lgN(t.max)} Punkte`),
          h('i.lg-prog', h('i', { style: { width: lgPct(sum, t.max) * 100 + '%' } }))),
        h('span.lg-lv-go', { 'aria-hidden': 'true' }, '›'));
    }) : null;
    return shell(h('div.lg-home.screen-in',
      lgHero(),
      lgTableCard(),
      h('h2.lg-h', lg.levels ? 'Stufen' : 'Quizze'),
      lg.levels ? h('div.lg-lvs', tiles) : h('div.lg-qs', lgSurveyRows(lg.tiers[0].lv)),
      lg.levels ? h('p.lg-note', '⬆ Ein Ergebnis in einer höheren Stufe bringt dich in deren Tabelle. Leichtere Stufen zählen dort weiter mit, je Stufe Abstand halb so viel: 50 %, 25 %, 12,5 %.') : null));
  });
}

/** Quizze einer Stufe mit deinen Bestwerten */
function lgList(lv) {
  const lg = state.lg;
  const t = lgTier(lv);
  const key = 'lg:list:' + lv + ':' + JSON.stringify([lg.tier, lg.surveys, lg.table && lg.table.rank]);
  setScreen(key, () => {
    const sum = lg.surveys.reduce((s, v) => s + (v.lv[lv] && v.lv[lv].best ? v.lv[lv].best.pts : 0), 0);
    const n = lg.surveys.filter((s) => s.lv[lv]).length;
    const up = lg.tier != null && lv > lg.tier;
    return shell(h('div.lg-home.screen-in', { style: { ...lgVars(lv) } },
      h('section.lg-lhead',
        h('button.lg-back', { type: 'button', onclick: () => { lgLv = null; screenKey = ''; render(); } }, icon('prev'), ' Stufen'),
        h('div.lg-lhead-main',
          h('div', h('span.lg-lhead-sig', lgSig(lv)), h('b.lg-lh-name', t.name), h('small', `${n} ${n === 1 ? 'Quiz' : 'Quizze'} · ${lgN(sum)} / ${lgN(t.max)} Punkte`)),
          lgRing(lgPct(sum, t.max), Math.round(lgPct(sum, t.max) * 100) + '%', '.big'))),
      up ? h('p.lg-up', `⬆ Mit einem Ergebnis hier steigst du in die Tabelle „${t.name}“ auf.`) : lg.tier == null ? h('p.lg-up.first', `Mit deinem ersten Ergebnis kommst du in die Tabelle „${t.name}“.`) : lv < lg.tier ? h('p.lg-up.first', `Punkte von hier zählen in deiner Tabelle „${lgTier(lg.tier).name}“ zu ${lgShare(t.w)} %.`) : null,
      h('div.lg-qs', lgSurveyRows(lv))));
  });
}

/** Ergebnis eines Durchlaufs: Punkte, Bestwert, ggf. Aufstieg, Platz */
function lgResult() {
  const L = state.lg.last;
  const tier = lgTier(L.tier);
  const up = typeof L.from === 'number';
  const first = L.from === 'new';
  if (!setScreen('lg:res:' + L.id, () => {
    const num = h('strong.lg-res-num', '0');
    const ring = h('div.lg-res-ring', { style: { '--p': lgPct(L.pts, L.max).toFixed(3), ...lgVars(L.lv) } }, h('div', num, h('small', `von ${lgN(L.max)}`)));
    requestAnimationFrame(() => countUp(num, L.pts, { ms: 900, group: true }));
    return shell(h('div.s-center.screen-in.lg-res' + (up ? '.up' : ''), { style: { ...lgVars(L.tier) } },
      h('p.lg-res-k', rich('span', L.title), state.lg.levels ? ` · ${lgTier(L.lv).name}` : ''),
      ring,
      h('h2', L.best ? (L.prev == null ? 'Geschafft!' : 'Neuer Bestwert! 🎉') : 'Nicht ganz …'),
      h('p', L.best ? (L.prev == null ? `${lgN(L.pts)} von ${lgN(L.max)} Punkten.` : `Vorher ${lgN(L.prev)} – jetzt ${lgN(L.pts)} von ${lgN(L.max)} Punkten.`) : `Dein Bestwert bleibt ${lgN(L.prev)} von ${lgN(L.max)}. Es zählt immer das beste Ergebnis.`),
      up ? h('div.lg-res-up', '⬆ Aufgestiegen: ', h('b', lgTier(L.from).name), ' → ', h('b', tier.name), '!') : first && state.lg.levels ? h('div.lg-res-up', 'Du stehst jetzt in der Tabelle ', h('b', tier.name), '.') : L.w < 1 ? h('div.lg-res-up', L.gain > 0 ? `+${lgN(L.gain)} Punkte in „${tier.name}“ (zählt ${lgShare(L.w)} %)` : `Zählt in „${tier.name}“ zu ${lgShare(L.w)} %.`) : null,
      L.rank ? h('div.score-pill', `🏆 Platz ${L.rank} von ${L.n}${state.lg.levels ? ' in ' + tier.name : ''}`) : null,
      h('div.lg-res-btns',
        lgBackBtn('.primary.big'),
        h('button.btn', { type: 'button', onclick: () => lgPlay(L.sid, L.lv) }, icon('reset'), ' Nochmal'))));
  })) return;
  if (lgShownLast !== L.id) {
    lgShownLast = L.id;
    if (up || (L.best && L.prev != null)) { confetti({ count: up ? 220 : 120 }); vibrate([30, 50, 30, 50, 60]); } else vibrate(L.best ? [30, 50, 30] : 60);
  }
}

/** Ende: Endstand der eigenen Tabelle und alle Bestwerte */
function lgEnded() {
  const lg = state.lg;
  const tb = lg.table;
  const medal = tb && tb.rank <= 3 && tb.score > 0;
  if (setScreen('lg:end:' + JSON.stringify([tb, lg.surveys]), () => shell(h('div.lg-home.screen-in.lg-end' + (medal ? '.winner' : ''),
    h('div.s-center', h('div.big-emoji' + (medal ? '.medal' : ''), medal ? ['🥇', '🥈', '🥉'][tb.rank - 1] : '🏁'), h('h2', medal ? (tb.rank === 1 ? 'Platz 1 – gewonnen!' : `Platz ${tb.rank}!`) : 'Das Tabellen-Spiel ist vorbei'),
      tb ? null : h('p', 'Du hast kein Ergebnis abgegeben.')),
    lgTableCard(true),
    h('h2.lg-h', 'Deine Bestwerte'),
    h('div.lg-qs', lg.surveys.flatMap((s) => lg.tiers.filter((t) => s.lv[t.lv] && s.lv[t.lv].best).map((t) => {
      const x = s.lv[t.lv], p = lgPct(x.best.pts, x.max);
      return h('div.lg-q.done', { style: { ...lgVars(t.lv) } }, lgRing(p, Math.round(p * 100) + '%'),
        h('div.lg-q-t', rich('b', s.title), lg.levels ? h('small', t.name + (t.w < 1 ? ` · zählt ${lgShare(t.w)} %` : '')) : null,
          h('small.lg-q-best', '⭐ ', h('b', lgN(x.best.pts)), ` / ${lgN(x.max)} Punkte`)));
    }))),
    h('div.s-center', h('button.btn.primary', { onclick: () => leave('') }, 'Neuer Code')))))) {
    if (medal) { confetti({ count: tb.rank === 1 ? 220 : 140 }); vibrate([40, 60, 40, 60, 80]); }
    store.del(SKEY);
    if (wakeLock) wakeLock.release().catch(() => {});
  }
}
