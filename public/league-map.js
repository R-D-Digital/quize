/* QuizE – Landkarte im Tabellen-Spiel (alle Designs): Quizze als Hotspots auf einem Weg, je Stufe eine Landschaft.
 * Ersetzt auf den Geräten der Mitspielenden die Übersicht und die Quizliste (league.js → lgRender). Auf schmalen Bildschirmen
 * stehen dieselben Schilder als Liste. Dazu: Punkte je Stufe und gesamt, Startfenster, Animation nach einer Verbesserung. */
'use strict';

const LgMap = (() => {
  const { ROUTES, LANDS: LAND, MAX, NEAR, boxes, hits } = MapRoutes; // Wege und Plätze: map-routes.js
  const style = () => designKey(state.design || '');
  const land = (l) => LAND[Math.max(0, l)];
  /** Medaillen: Klasse, ab wie viel Prozent, Name */
  const GOALS = [['bronze', 50, 'Bronze'], ['silber', 75, 'Silber'], ['gold', 90, 'Gold']];
  const kind = (p) => (p == null ? 'neu' : GOALS.reduce((k, g) => (p >= g[1] ? g[0] : k), 'teil'));
  const pct = (pts, max) => Math.round(100 * lgPct(pts, max));
  const vars = (l) => (l >= 0 ? lgVars(l) : { '--lc': LG_COLORS[0], '--lf': '#2f6fe4', '--lt': '#fff' });
  const calm = () => prefersReducedMotion();

  let root = null, bg, head, map, hero, note, dlg, tot; // Aufbau
  let lv = -1, page = 0, sig = '', list = false, R = ROUTES.legende.weit.dorf, G = {}, pos = 0; // Ansicht; pos = Strecke der Figur auf dem Weg
  let raf = 0, late = 0, run = 0, busy = false, hide = 0; // run: jede neue Ansicht beendet laufende Animationen
  let stand = {}, standCode = ''; // je Stufe und Karte der Hotspot, an dem die Figur steht
  let back = null; // Ergebnis, das nach der Rückkehr noch zu zeigen ist

  // ---------------------------------------------------------------- Punkte (wie worth und standing in league.js auf dem Server)
  const worth = (p, l, tier) => (l > tier ? 0 : Math.round(p * 0.5 ** (tier - l)));
  /** best(survey, Stufe) = Punkte; Ergebnis: Summe je Stufe, Anteil je Stufe in der Tabelle tier, zusammen */
  function points(best = (s, l) => s.lv[l]?.best?.pts || 0, tier = state.lg.tier) {
    const per = {}, part = {};
    for (const t of state.lg.tiers) {
      per[t.lv] = part[t.lv] = 0;
      for (const s of state.lg.surveys) { const p = best(s, t.lv); per[t.lv] += p; if (tier != null) part[t.lv] += worth(p, t.lv, tier); }
    }
    return { per, part, tier, sum: Object.values(part).reduce((a, b) => a + b, 0) };
  }
  /** Stand vor dem Ergebnis x (state.lg.last) */
  const pointsBefore = (x) => points((s, l) => (s.sid === x.sid && l === x.lv ? x.prev || 0 : s.lv[l]?.best?.pts || 0), x.from === 'new' ? null : typeof x.from === 'number' ? x.from : state.lg.tier);

  // ---------------------------------------------------------------- Karte
  /** Quizze auf Karten zu höchstens 12 verteilen, möglichst gleich viele je Karte */
  const small = () => innerWidth < 900 || innerHeight < 560 || innerWidth < innerHeight * 1.2; // zu klein für die Karte (Handy, Tablet hochkant)
  /** Quizze auf Karten verteilen; die Liste am Handy zeigt alle untereinander */
  const split = (n) => { if (small()) return [n]; const k = Math.max(1, Math.ceil(n / MAX)); return Array.from({ length: k }, (_, i) => Math.floor(n / k) + (i < n % k ? 1 : 0)); };
  const quizzes = () => state.lg.surveys.filter((s) => s.lv[lv]);
  /** Maßstab des Bildes und Größen der Hotspots; bis 3 Hotspots ein Fünftel größer */
  function measure(count) {
    const W = innerWidth, H = innerHeight, u = Math.min(W, H * 16 / 9), k = count <= 3 ? 1.2 : 1;
    const [m, b, f, a] = ['m', 'b', 'f', 'a'].map((n) => Math.max(R.size[n][1], u * R.size[n][0]) * k);
    return { W, H, s: Math.max(W / 1920, H / 1080), m, b, f, a, r: MapRoutes.wide(style()) };
  }
  /** m Hotspots auf den Weg setzen; neben jedem ist Platz für die Figur */
  function setRoute(m) {
    m = Math.min(m, MAX); // nur die Liste hat mehr, dort läuft keine Figur
    R = MapRoutes.route(style(), land(lv), m);
    const M = measure(m);
    MapRoutes.place(R, m, M, (i) => beside(i, M).free);
  }
  /** Punkt nach der Strecke d */
  function along(d) {
    let i = R.dist.findIndex((x) => x >= d); if (i < 0) i = R.dist.length - 1; if (!i) return R.path[0];
    const t = (d - R.dist[i - 1]) / (R.dist[i] - R.dist[i - 1]); return [0, 1].map((j) => R.path[i - 1][j] + (R.path[i][j] - R.path[i - 1][j]) * t);
  }
  /** Kopfzeile und Fenster wachsen auf großen Bildschirmen mit (Tafel, Beamer) */
  const zoom = () => Math.max(1, Math.min(2.6, innerWidth / 1420, innerHeight / 800));
  const put = (e, [x, y]) => { e.style.setProperty('--x', G.ox + x * G.s + 'px'); e.style.setProperty('--y', G.oy + y * G.s + 'px'); };
  /** Bild füllt den Schirm; senkrecht so verschoben, dass alle Reihen zwischen Kopfzeile und unterem Rand liegen */
  function layout() {
    const spots = [...map.children];
    setRoute(spots.length);
    const { W, H, s, m, b, f, a } = measure(spots.length), up = m * 0.2, ys = R.spots.map((p) => p[1]);
    const top = Math.min(...ys) * s - m / 2 - up, bottom = Math.max(...ys) * s + m / 2 - up + f * 2.36 + 12;
    const oy = Math.max(H - 1080 * s, Math.min(0, H - 10 - bottom, Math.max(64 * zoom() + 10 - top, (H - 1080 * s) / 2)));
    G = { s, ox: (W - 1920 * s) / 2, oy, m, a };
    list = small();
    root.classList.toggle('list', list);
    root.style.setProperty('--zoom', zoom());
    Object.entries({ m, b, f, a, up }).forEach(([k, v]) => root.style.setProperty('--' + k, v + 'px'));
    bg.className = `gm-bg ${land(lv)}-${list ? 'klein' : R.far ? 'weit' : 'nah'}`;
    Object.assign(bg.style, list ? { width: '', height: '', transform: '' } : { width: 1920 * s + 'px', height: 1080 * s + 'px', transform: `translate(${G.ox}px,${G.oy}px)` });
    if (!list) spots.forEach((e) => put(e, R.spots[e.dataset.i]));
    setHero(rest(at()));
  }
  /** Platz der Figur an Hotspot i: auf dem Weg dicht am Kreis, ohne ein Schild oder einen anderen Hotspot zu verdecken. Bevorzugt rechts davon, am Ziel und in der rechten Hälfte der Weitansicht links */
  function beside(i, M) {
    const [x, y] = R.spots[i], dir = !R.far ? (i === R.spots.length - 1 ? -1 : 1) : x < 760 ? 1 : -1, r = M.m * M.r / M.s, a = M.a / 2 / M.s, need = r + a + 8 / M.s, all = R.spots.map((p) => boxes(p, M)), half = M.W / M.s / 2 - a - 6 / M.s;
    let best = null;
    for (const step of [1, -1]) for (let k = R.at[i]; R.path[k] && Math.abs(R.dist[k] - R.dist[R.at[i]]) < need * 2.2; k += step) {
      const [u, v] = R.path[k], c = y - M.m * 0.2 / M.s; if (Math.abs(u - x) < need && Math.abs(v - c) < need) continue;
      const me = [[u - a, v - a, u + a, v + a]], free = Math.abs(u - 960) <= half && !all.some((o) => hits(me, o)), cost = (free ? 0 : 1e4) + ((u - x) * dir > need * 0.6 ? 0 : 1e3) + Math.abs(R.dist[k] - R.dist[R.at[i]]);
      if (!best || cost < best.cost) best = { cost, free, k };
    }
    return best || { free: false, k: R.at[i] };
  }
  const rest = (i) => R.dist[beside(Math.min(i, R.spots.length - 1), measure(R.spots.length)).k];
  const standKey = () => lv + ':' + page, at = () => stand[standKey()] ?? 0;
  /** PixelArt: die Figur rückt in ganzen Bildpunkten (4 px im Bild) weiter */
  function setHero(d) { pos = d; const p = along(d); put(hero, style() === 'pixel' ? p.map((v) => Math.round(v / 4) * 4) : p); }
  const stop = () => { cancelAnimationFrame(raf); clearTimeout(late); hero.style.setProperty('--bob', '0px'); hero.style.setProperty('--tilt', '0deg'); };
  const here = (i) => { stand[standKey()] = i; for (const e of map.children) e.classList.toggle('here', +e.dataset.i === i); };
  /** Figur läuft den Weg entlang zu Hotspot i, danach done() */
  function walk(i, done) {
    stop(); here(i);
    const from = pos, to = rest(i), len = Math.abs(to - from), me = run;
    const end = () => { stop(); if (me === run) { setHero(to); done(); } };
    if (len < 2 || list || calm()) return end();
    const ms = Math.min(2600, 450 + len * 0.9), t0 = performance.now();
    const step = (now) => {
      const t = Math.min(1, Math.max(0, now - t0) / ms), e = t < 0.5 ? 2 * t * t : 1 - (2 - 2 * t) ** 2 / 2, w = e * len / 38;
      if (t >= 1) return end();
      setHero(from + (to - from) * e); hero.style.setProperty('--bob', -Math.abs(Math.sin(w)) * G.a * 0.14 + 'px'); hero.style.setProperty('--tilt', Math.sin(w) * 6 + 'deg');
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step); late = setTimeout(end, ms + 500); // Fenster verdeckt: Browser hält Bilder an, die Figur kommt trotzdem an
  }

  // ---------------------------------------------------------------- Kopfzeile
  const tabs = () => [...head.querySelectorAll('.gm-lvs button')];
  const tabOf = (l) => tabs().find((b) => +b.dataset.lv === l);
  function showLevel(l, pts) {
    const b = tabOf(l); if (!b) return;
    b.querySelector('b').textContent = lgN(Math.round(pts)); b.style.setProperty('--v', lgPct(pts, lgTier(l).max));
  }
  function showTotal(pts, tier) {
    const tb = state.lg.table;
    tot.classList.toggle('none', tier == null);
    tot.lastChild.replaceChildren(h('span', h('strong', lgN(Math.round(pts))), h('small', ' Punkte')),
      h('small', tier == null ? 'Noch kein Ergebnis' : [state.lg.levels ? [h('i.gm-dot', { style: { '--c': vars(tier)['--lf'] } }), h('span.gm-tn', lgTier(tier).name)] : null, tb && tb.lv === tier ? [state.lg.levels ? h('span.gm-tn', ' · ') : '', `Platz ${tb.rank}`] : null]));
  }
  const total = () => showTotal(state.lg.table?.score || 0, state.lg.tier);
  let nav = null, pick = null;
  function unfold(on) { if (!nav) return; nav.classList.toggle('open', on); pick.setAttribute('aria-expanded', String(on)); }
  document.addEventListener('pointerdown', (e) => { if (nav?.classList.contains('open') && !nav.contains(e.target) && !pick.contains(e.target)) unfold(false); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && nav?.classList.contains('open')) { unfold(false); pick.focus(); } });
  function drawHead(parts) {
    const lg = state.lg, P = points();
    // Zu klein für die Karte: Die Kopfzeile bleibt einzeilig, Stufen und Karten klappen aus einem Knopf auf
    const own = lg.tiers.find((t) => t.lv === lv), many = parts.length > 1;
    nav = lg.levels || many ? h('div.gm-nav', { id: 'gmNav' }) : null;
    pick = nav && h('button.gm-lvb', { type: 'button', 'aria-expanded': 'false', 'aria-controls': 'gmNav', 'aria-label': lg.levels ? `Stufe wählen, jetzt: ${own.name}` : 'Karte wählen', onclick: () => unfold(!nav.classList.contains('open')) },
      lg.levels ? h('i.gm-dot', { style: { '--c': vars(lv)['--lf'] } }) : null, h('span', lg.levels ? own.name : /*@map*/`Karte ${page + 1}`), many && lg.levels ? h('b.gm-pg', `${page + 1}/${parts.length}`) : null, icon('down'));
    const who = h('button.who-btn', { type: 'button', title: 'Optionen', 'aria-label': `${me.name}: Optionen`, 'aria-haspopup': 'dialog', 'aria-expanded': 'false', onclick: (e) => toggleOptions(e.currentTarget) }, avatar(me.name, state.avatar), h('span', me.name), icon('down'));
    tot = h('button.gm-tot', { type: 'button', onclick: breakdown }, h('span.gm-cup', { 'aria-hidden': 'true' }, '🏆'), h('span'));
    nav?.append(...[
      lg.levels ? h('div.gm-lvs', lg.tiers.map((t) => h('button', { type: 'button', 'data-lv': String(t.lv), 'aria-pressed': String(t.lv === lv), style: { '--c': vars(t.lv)['--lf'], '--t': vars(t.lv)['--lt'] }, onclick: () => { lgLv = t.lv; page = 0; vibrate(8); sync(); } }, h('span', t.name), h('b'), h('i', { 'aria-hidden': 'true' })))) : null,
      parts.length > 1 ? h('div.gm-pages', parts.map((_, i) => h('button', { type: 'button', 'aria-label': /*@map*/`Karte ${i + 1}`, 'aria-pressed': String(i === page), onclick: () => { page = i; vibrate(8); sync(); } }, String(i + 1)))) : null].filter(Boolean));
    head.replaceChildren(...[who, tot, pick, lgLeftEl(), nav].filter(Boolean));
    lg.tiers.forEach((t) => showLevel(t.lv, P.per[t.lv]));
    total();
  }

  // ---------------------------------------------------------------- Aufbau und Abgleich mit dem Spielstand
  const medal = (p, cls = '') => h('span.gm-medal.' + kind(p) + cls, { style: { '--p': p || 0 }, 'aria-hidden': 'true' }, h('b', p == null ? null : p + '%'));
  function draw() {
    stop(); run++; busy = false;
    const all = quizzes(), parts = split(all.length); page = Math.min(page, parts.length - 1);
    const from = parts.slice(0, page).reduce((a, b) => a + b, 0), m = parts[page];
    root.querySelectorAll('.gm-plus, .gm-star').forEach((e) => e.remove());
    setRoute(m);
    Object.entries(vars(lv)).forEach(([k, v]) => root.style.setProperty(k, v));
    drawHead(parts);
    map.replaceChildren(...all.slice(from, from + m).map((s, spot) => {
      const x = s.lv[lv], p = x.best ? pct(x.best.pts, x.max) : null, name = plain(s.title);
      return h('button.gm-spot', { type: 'button', 'data-i': String(spot), 'data-sid': s.sid, 'aria-label': name + ': ' + (p == null ? 'noch nicht trainiert' : p + ' %') + (x.open ? ', ' + (x.open === 1 ? '1 Frage offen' : `${x.open} Fragen offen`) : ''), onclick: (e) => { const b = e.currentTarget; walk(spot, () => open(s.sid, b)); } },
        medal(p), x.open ? h('span.gm-open', { 'aria-hidden': 'true' }, h('b', String(x.open)), h('i', `${x.open} offen`)) : null, h('span.gm-name', h('span', name)));
    }));
    if (!m) map.append(h('p.gm-none', 'In dieser Stufe gibt es kein Quiz.'));
    hero.replaceChildren(avatar(me.name, state.avatar));
    if (at() >= m) stand[standKey()] = Math.max(0, m - 1);
    if (m) { here(at()); layout(); }
  }
  /** Neuer Stand vom Server: nur neu zeichnen, wenn sich an den Quizzen etwas geändert hat, sonst bleiben Fenster und Animation stehen */
  function sync() {
    const lg = state.lg, want = lg.tiers.some((t) => t.lv === lgLv) ? lgLv : lg.tier ?? lg.tiers[0].lv;
    if (standCode !== me.code) { stand = {}; standCode = me.code; back = null; }
    if (want !== lv) { lv = want; page = 0; }
    if (back) { const i = quizzes().findIndex((s) => s.sid === back.sid), parts = split(quizzes().length); let k = 0, n = parts[0]; while (i >= n && k < parts.length - 1) n += parts[++k]; page = k; }
    const next = JSON.stringify([style(), lv, page, small(), lg.surveys, lg.tiers, state.avatar, me.name]);
    if (next !== sig) { sig = next; draw(); } else if (!busy) total();
    const left = head.querySelector('.lg-left'); if (left && left.dataset.end !== String(lg.endsAt)) left.replaceWith(lgLeftEl());
    if (back) { const x = back; back = null; improve(x); }
  }
  function render() {
    if (root?.isConnected && standCode === me.code) screenKey = 'lg:map'; // derselbe Stand kommt live und als Antwort: Karte und Animation stehen lassen
    setScreen('lg:map', () => {
      sig = '';
      root = h('main.gm', bg = h('div.gm-bg', { 'aria-hidden': 'true' }), head = h('header.gm-top'), map = h('div.gm-map'), hero = h('div.gm-hero', { 'aria-hidden': 'true' }), dlg = h('dialog', { 'aria-labelledby': 'gmTitle' }), note = h('div.gm-note.off', { role: 'status' }));
      dlg.addEventListener('click', (e) => { if (e.target === dlg) close(); }); // neben das Fenster getippt
      return root;
    });
    sync();
  }
  addEventListener('resize', () => { if (root?.isConnected && map.querySelector('.gm-spot')) { stop(); if (small() !== list) sync(); else layout(); } }); // Drehen wechselt zwischen Liste und Karten

  // ---------------------------------------------------------------- Fenster
  /** Läuft ms lang und ruft fn(0…1); kommt auch in verdeckten Fenstern an */
  const tween = (ms, fn) => new Promise((done) => {
    let ended = false; const t0 = performance.now(), end = () => { if (!ended) { ended = true; fn(1); done(); } };
    if (calm()) { end(); return; }
    const step = (now) => { if (ended) return; const t = Math.max(0, now - t0) / ms; if (t >= 1) { end(); return; } fn(1 - (1 - t) ** 3); requestAnimationFrame(step); };
    requestAnimationFrame(step); setTimeout(end, ms + 300);
  });
  const wait = (ms) => new Promise((r) => setTimeout(r, calm() ? 0 : ms));
  const mid = (e) => { const b = e.getBoundingClientRect(); return [b.left + b.width / 2, b.top + b.height / 2]; };
  async function close() { const d = dlg; if (!d.open || d.classList.contains('out')) return; d.classList.add('out'); await wait(190); d.close(); d.classList.remove('out'); }
  /** Fenster zeigen: wächst aus dem Element from heraus, der große Kreis sitzt auf der Oberkante */
  function popup(from, l, circle, parts) {
    const [x, y] = mid(from), box = h('div.gm-in', parts);
    [...box.children].forEach((e, i) => e.style.setProperty('--i', i));
    Object.entries({ ...vars(l), '--fx': (x - innerWidth / 2) / zoom() + 'px', '--fy': (y - innerHeight / 2) / zoom() - 36 + 'px' }).forEach(([k, v]) => dlg.style.setProperty(k, v));
    dlg.replaceChildren(h('div.gm-rays', { 'aria-hidden': 'true' }), circle, box);
    dlg.showModal();
    box.querySelector('.gm-go').focus({ focusVisible: false, preventScroll: true });
  }
  /** kurzer Hüpfer, dazu fliegen beim Erreichen einer Medaille kleine Sterne aus dem Kreis */
  function cheer(e, burst) {
    if (calm() || !e.isConnected) return;
    e.animate([{ scale: 1 }, { scale: 1.2 }, { scale: 0.95 }, { scale: 1 }], { duration: 480, easing: 'ease-out' });
    if (burst) for (let i = 0; i < 12; i++) {
      const w = i * 0.5236 + Math.random() * 0.3, r = e.offsetWidth * (0.85 + Math.random() * 0.35), b = h('i.gm-bit', { 'aria-hidden': 'true', style: { left: e.offsetLeft + 'px', top: e.offsetTop + e.offsetHeight / 2 + 'px' } }, '★'); e.before(b);
      b.animate([{ transform: 'translate(-50%, -50%) scale(.2)', opacity: 1 }, { transform: `translate(-50%, -50%) translate(${Math.cos(w) * r}px, ${Math.sin(w) * r}px) scale(1) rotate(${i % 2 ? 140 : -140}deg)`, opacity: 1, offset: 0.6 }, { transform: `translate(-50%, -50%) translate(${Math.cos(w) * r * 1.15}px, ${Math.sin(w) * r * 1.15 + 14}px) scale(.3) rotate(${i % 2 ? 200 : -200}deg)`, opacity: 0 }], { duration: 850, easing: 'cubic-bezier(.15, .8, .4, 1)', fill: 'both' }).onfinish = () => b.remove();
    }
  }
  /** Quiz starten: Bestwert, Weg zur nächsten Medaille, wie viel es zählt */
  function open(sid, spot) {
    const lg = state.lg, s = lg.surveys.find((v) => v.sid === sid), x = s?.lv[lv];
    if (!x || dlg.open || !spot.isConnected) return;
    const b = x.best, p = b ? pct(b.pts, x.max) : null, name = lgTier(lv).name, from = (g) => Math.ceil(x.max * g[1] / 100), next = GOALS.find((g) => (p || 0) < g[1]);
    const md = medal(p), num = h('b', '0'), track = h('div.gm-track', { style: { '--p': 0 }, 'aria-hidden': 'true' }, h('i'), GOALS.map((g) => h('span.' + g[0], { style: { '--z': g[1] } }, h('small', lgN(from(g))))));
    if (b) { md.className = 'gm-medal ' + kind(0); md.style.setProperty('--p', 0); md.firstChild.textContent = '0%'; }
    const goal = !b ? 'Noch nicht trainiert. Hol dir deine erste Medaille!' : next ? `Noch ${lgN(from(next) - b.pts)} Punkte bis ${next[2]}` : b.pts < x.max ? `Gold geschafft! Noch ${lgN(x.max - b.pts)} bis zur vollen Punktzahl.` : 'Volle Punktzahl, besser geht es nicht!';
    const share = lg.tier != null && lv <= lg.tier ? lgShare(0.5 ** (lg.tier - lv)) : '';
    const [mark, text] = lg.tier == null ? ['★', lg.levels ? `Sobald du startest, stehst du in der Tabelle „${name}“.` : 'Sobald du startest, stehst du in der Tabelle.']
      : !lg.levels ? ['★', 'Es zählt immer dein bestes Ergebnis.']
      : lv > lg.tier ? ['▲', `Mit dem Start steigst du sofort in die Tabelle „${name}“ auf, zurück geht es nicht. Leichtere Stufen zählen dort nur noch zum Teil.`]
      : [share + '%', lv < lg.tier ? `Punkte von hier zählen in deiner Tabelle „${lgTier(lg.tier).name}“ zu ${share} %.` : `Das ist deine Tabelle „${name}“. Hier zählen alle Punkte voll.`];
    popup(spot.querySelector('.gm-medal'), lv, md, [
      lg.levels ? h('span.gm-chip', name) : null, h('h2#gmTitle', h('span', plain(s.title))),
      h('p.gm-sub', `${x.q} ${x.q === 1 ? 'Frage' : 'Fragen'} · bis ${lgN(x.max)} Punkte`),
      h('div.gm-score', b ? h('div.gm-num', num, h('span', `von ${lgN(x.max)} Punkten`)) : null, track, h('div.gm-goal', h('span', goal), b ? h('span', `${b.tries}× trainiert`) : null)),
      errRow(x.open ? { open: x.open } : null, { sid, lv }),
      h('div.gm-tip', h('b' + (mark.length === 1 ? '.sign' : ''), { 'aria-hidden': 'true' }, mark), h('span', text)),
      h('div.gm-btns', h('button', { type: 'button', onclick: close }, 'Zurück'), h('button.gm-go', { type: 'button', onclick: async (e) => { e.currentTarget.disabled = true; const l = lv; await close(); lgPlay(sid, l, true); } }, b ? 'Nochmal trainieren' : 'Trainieren'))]);
    if (b) wait(320).then(() => tween(1100, (e) => { // Medaille, Zahl und Balken wachsen zusammen, jede Stufe der Medaille mit Hüpfer
      const v = p * e, k = kind(v); md.style.setProperty('--p', v); md.firstChild.textContent = Math.round(v) + '%'; num.textContent = lgN(Math.round(b.pts * e)); track.style.setProperty('--p', v); track.querySelectorAll('span').forEach((g, n) => g.classList.toggle('got', v >= GOALS[n][1]));
      if (!md.classList.contains(k)) { md.className = 'gm-medal ' + k; cheer(md); }
    })).then(() => { if (p >= GOALS[0][1]) cheer(md, true); });
  }
  /** Knopf zum Fehlerheft; das Blatt liegt unter dem Fenster, deshalb schließt es zuerst */
  const errRow = (e, only) => lgErrBtn(e, '.gm-err', async () => { await close(); lgErrSheet(only); });
  /** Woraus sich die Gesamtpunkte zusammensetzen, dazu die eigene Tabelle */
  function breakdown() {
    if (dlg.open) return;
    const lg = state.lg, P = points(), T = lg.tier, tb = lg.table, full = tb ? 100 * lgPct(tb.score, tb.max) : 0, cup = h('span.gm-medal.gold', { style: { '--p': 0 }, 'aria-hidden': 'true' }, h('b', '🏆'));
    const ups = [], up = (n) => { const e = h('span.gm-up', { style: { minWidth: lgN(n).length + 'ch' } }, '0'); ups.push([e, n]); return e; }; // zählt nach dem Öffnen hoch, die Spalte behält ihre Breite
    const row = (t) => { const on = T != null && t.lv <= T; return h('tr' + (on ? '' : '.none'), h('td', h('i.gm-dot', { style: { '--c': vars(t.lv)['--lf'] } }), t.name), h('td', on ? lgN(P.per[t.lv]) : '–'), h('td', on ? `× ${lgShare(0.5 ** (T - t.lv))} %` : ''), h('td', on ? up(P.part[t.lv]) : '–')); };
    popup(tot, T ?? lg.tiers[0].lv, cup, [
      h('h2#gmTitle', h('span', 'Deine Gesamtpunkte')),
      h('p.gm-sub', T == null ? (lg.levels ? 'Wähle eine Stufe und ein Quiz. Sobald du startest, stehst du in der Tabelle dieser Stufe – jedes Quiz geht beliebig oft, es zählt dein bestes Ergebnis.' : 'Wähle ein Quiz. Sobald du startest, stehst du in der Tabelle – jedes Quiz geht beliebig oft, es zählt dein bestes Ergebnis.')
        : lg.levels ? `Du stehst in der Tabelle „${lgTier(T).name}“. Diese Stufe zählt voll, leichtere je Stufe Abstand halb so viel.` : 'Es zählt immer dein bestes Ergebnis.'),
      T != null && lg.levels ? h('table.gm-sum', h('tbody', lg.tiers.map(row), h('tr', h('td', 'Gesamt'), h('td', { colSpan: 3 }, up(tb?.score || 0), ' Punkte')))) : null,
      errRow(lg.errs), lgTableCard(),
      h('div.gm-btns', h('button.gm-go', { type: 'button', onclick: close }, 'Alles klar'))]);
    wait(320).then(async () => { // erst jede Stufe, dann die Summe; der Ring läuft über die ganze Zeit mit
      tween(1150, (e) => cup.style.setProperty('--p', full * e));
      for (const [e, n] of ups) if (n) await tween(e === ups.at(-1)[0] ? 420 : 210, (k) => { e.textContent = lgN(Math.round(n * k)); });
      if (tb?.score) { const sum = ups.at(-1)?.[0].closest('tr'); if (sum) hit(sum); cheer(cup, true); }
    });
  }

  // ---------------------------------------------------------------- Rückkehr aus einem Quiz
  /** Ergebnis merken (state.lg.last), bis die Karte wieder zu sehen ist; mehrere Durchläufe hintereinander werden eine Verbesserung */
  function remember(x) {
    if (!x || back?.id === x.id) return;
    back = back && back.sid === x.sid && back.lv === x.lv ? { ...x, prev: back.prev, from: back.from ?? x.from, best: back.best || x.best } : { ...x };
  }
  function say(text) { note.textContent = tx(text); note.classList.remove('off'); clearTimeout(hide); hide = setTimeout(() => note.classList.add('off'), 4200); }
  const hit = (e) => { e.classList.remove('hit'); void e.offsetWidth; e.classList.add('hit'); };
  /** Sterne von a nach b */
  function stars(a, b, count = 9) {
    const [x0, y0] = mid(a), [x1, y1] = mid(b);
    for (let i = 0; i < count; i++) {
      const s = h('span.gm-star', { 'aria-hidden': 'true' }, '★'), w = Math.random() * 6.28, r = 40 + Math.random() * 50, go = (x, y, k) => `translate(${x - 11}px,${y - 11}px) scale(${k})`; root.append(s);
      s.animate([{ transform: go(x0, y0, 0.3), opacity: 0 }, { transform: go(x0 + Math.cos(w) * r, y0 + Math.sin(w) * r, 1.25), opacity: 1, offset: 0.35, easing: 'ease-in' }, { transform: go(x1, y1, 0.6), opacity: 1 }], { duration: 750, delay: i * 35, fill: 'both', easing: 'ease-out' });
      setTimeout(() => s.remove(), 800 + i * 35);
    }
  }
  /** Verbesserung zeigen: erst der alte Stand, dann zählen nacheinander Kreis, Stufe und Gesamtzahl hoch */
  async function improve(x) {
    const best = state.lg.surveys.find((s) => s.sid === x.sid)?.lv[x.lv]?.best, spot = map.querySelector(`[data-sid="${CSS.escape(x.sid)}"]`);
    if (!best || !spot || lv !== x.lv) return;
    here(+spot.dataset.i); setHero(rest(+spot.dataset.i));
    if (!x.best) { say(`Diesmal ${lgN(x.pts)} Punkte. Dein Bestwert bleibt bei ${lgN(best.pts)}.`); return; }
    const old = pointsBefore(x), now = points(), up = old.tier !== now.tier, name = lgTier(lv).name;
    say(up && old.tier != null ? `⬆ Aufgestiegen in die Tabelle „${name}“! Leichtere Stufen zählen jetzt nur noch zum Teil.` : up && state.lg.levels ? `Du stehst jetzt in der Tabelle „${name}“.` : x.prev != null ? `Neuer Bestwert: ${lgN(best.pts)} Punkte!` : `Geschafft: ${lgN(best.pts)} Punkte!`);
    if (calm()) return;
    const mine = run, live = () => mine === run && root.isConnected, md = spot.querySelector('.gm-medal'), tab = list ? pick : tabOf(lv), p0 = pct(x.prev || 0, x.max), p1 = pct(best.pts, x.max);
    const ring = (p) => { md.style.setProperty('--p', p); md.firstChild.textContent = Math.round(p) + '%'; const k = kind(p); if (!md.classList.contains(k)) md.className = 'gm-medal ' + k + (p > p0 ? ' hop' : ''); };
    busy = true;
    ring(p0); showLevel(lv, old.per[lv]); showTotal(old.sum, old.tier);
    if (list) spot.scrollIntoView({ block: 'center' });
    spot.classList.add('win'); await wait(350); if (!live()) return;
    const [px, py] = mid(md), plus = h('span.gm-plus', { 'aria-hidden': 'true', style: { left: px + 'px', top: py - md.offsetHeight * 0.42 + 'px', fontSize: Math.max(30, md.offsetWidth * 0.28) + 'px' } }, '+' + lgN(best.pts - (x.prev || 0)));
    root.append(plus);
    plus.animate([{ opacity: 0, transform: 'scale(.4)' }, { opacity: 1, transform: 'translateY(-40px) scale(1.2)', offset: 0.25 }, { opacity: 1, transform: 'translateY(-70px)', offset: 0.75 }, { opacity: 0, transform: 'translateY(-100px)' }], { duration: 1700, fill: 'both' }); setTimeout(() => plus.remove(), 1750);
    await tween(1100, (e) => { if (live()) ring(p0 + (p1 - p0) * e); }); if (!live()) return;
    if (tab) {
      stars(md, tab); await wait(700); if (!live()) return; hit(tab);
      await tween(700, (e) => { if (live()) showLevel(lv, old.per[lv] + (now.per[lv] - old.per[lv]) * e); }); if (!live()) return;
    }
    if (now.sum !== old.sum || up) { stars(tab || md, tot, 7); await wait(700); if (!live()) return; hit(tot); await tween(800, (e) => { if (live()) showTotal(old.sum + (now.sum - old.sum) * e, now.tier); }); }
    if (live()) { busy = false; total(); spot.classList.remove('win'); }
  }

  return { on: () => !!state.lg?.maps && style() in ROUTES, render, remember, points, way: () => R.at.map((i) => R.dist[i]) }; // way: Strecke bis zu jedem Hotspot (Test)
})();
