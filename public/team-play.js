'use strict';
/** Anzeige der Teamspiele: pad() = Handy, host() = Beamer. Regeln und Fristen stehen in team-rules.js */
const TeamPlay = (() => {
  const { T, beats, beatAt, judge, edge, boost, GOAL } = TeamRules;
  const FONT = '800 {}px system-ui, sans-serif', GOLD = '#ffe56b', INK = '#111831';
  const teamName = (i) => TEAMS[i].icon + ' Team ' + TEAMS[i].name;
  const nameOf = (t) => (t.bot ? '🤖 Automatik' : teamName(t.team));
  const points = (n) => n + (n === 1 ? ' Punkt' : ' Punkte');
  const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
  const say = (el, text) => { if (el.textContent !== text) el.textContent = text; };
  /** Was ein Team in der Runde geschafft hat */
  function record(L, t) {
    if (L.kind === 'tug') return Math.round(t.sum) + ' Züge pro Person';
    if (L.kind === 'boat') return t.fin ? 'Im Ziel' : Math.round((100 * t.sum) / GOAL) + ' % der Strecke';
    return Math.round(t.sum) + (Math.round(t.sum) === 1 ? ' Stern' : ' Sterne');
  }

  // ================================================================ Handy
  /** send(body) schickt eine Eingabe und liefert den neuen Stand. Gibt { sync } zurück */
  function pad(root, g, me, send) {
    let L = g.live, key = '', tick = null;
    const box = h('div.ld.tm');
    root.classList.add('ld-pad', 'tm-pad');
    if (g.team != null) root.style.setProperty('--team', TEAMS[g.team].hex);
    root.append(box);
    const own = () => L.teams.find((t) => t.team === g.team);
    function sync(next) { if (next && next.v >= L.v) L = next; } // sonst überholte Antwort
    async function act(name, extra = {}) {
      try { sync((await send({ act: name, round: L.round, ...extra })).live); return true; }
      catch { if (root.isConnected && L.phase === 'play') toast('Eingabe nicht angekommen.', 'error'); return false; }
    }
    const note = (big, small, emoji) => h('div.ld-note', emoji ? h('span.ld-emoji', emoji) : null, h('strong', big), small ? h('p', small) : null);
    const button = (cls, kids, on) => h('button.ld-hold' + cls, { type: 'button', oncontextmenu: (e) => e.preventDefault(), ...on }, kids);
    const keyed = (down, up) => ({
      onkeydown: (e) => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); if (!e.repeat) down(e); } },
      ...(up ? { onkeyup: (e) => { if (e.key === ' ' || e.key === 'Enter') up(e); } } : {}),
    });

    function tug() {
      let n = 0, sent = 0, last = 0, busy = false;
      const round = L.round, count = h('b', '0'), bar = h('i'), text = h('strong', 'Zieht!');
      const pull = () => { if (serverTime() >= L.until) return; n++; say(count, String(n)); vibrate(8); btn.classList.toggle('odd'); };
      const btn = button('.tm-pull', [h('span', 'ZIEHEN!'), count], { onpointerdown: (e) => { if (e.button === 0) { e.preventDefault(); pull(); } }, ...keyed(pull) });
      box.replaceChildren(h('div.ld-top', text), h('div.tm-rope', bar), btn);
      return (t) => {
        if (n > sent && !busy && t - last >= 250) {
          const now = n;
          busy = true; last = t;
          act('pull', { n: now, round }).then((ok) => { if (ok) sent = now; }).finally(() => { busy = false; });
        }
        const at = L.ring ? edge(L, own()) : 0;
        bar.style.left = 50 + 50 * clamp(at, -1, 1) + '%';
        say(text, L.phase !== 'play' ? 'Geschafft!' : at > 0.12 ? 'Ihr liegt vorn!' : at < -0.12 ? 'Schneller! Ihr rutscht!' : 'Zieht, so schnell ihr könnt!');
      };
    }
    function boat() {
      const ring = h('i'), word = h('span', 'Schlag!'), text = h('strong', 'Tippt im Takt');
      let done = -1, good = 0;
      function stroke() {
        const t = serverTime() - L.from, i = beatAt(t), off = t - beats[i];
        if (i <= done || Math.abs(off) > 450) return;
        done = i;
        const q = judge(off);
        act('stroke', { at: Math.round(serverTime()) });
        if (q >= 0.7) good++;
        vibrate(q >= 0.7 ? 18 : [12, 40, 12]);
        btn.dataset.q = q === 1 ? 'top' : q >= 0.7 ? 'good' : 'bad';
        say(word, q === 1 ? 'Perfekt!' : q >= 0.7 ? 'Gut!' : off < 0 ? 'Zu früh!' : 'Zu spät!');
        say(text, good + (good === 1 ? ' guter Schlag' : ' gute Schläge'));
      }
      const btn = button('.tm-drum', [ring, word], { onpointerdown: (e) => { if (e.button === 0) { e.preventDefault(); stroke(); } }, ...keyed(stroke) });
      box.replaceChildren(h('div.ld-top', text), h('div.tm-beat', btn));
      return (now) => {
        const t = now - L.from, i = beats.findIndex((b) => b > t - 120);
        if (i < 0) { ring.style.opacity = 0; return; }
        const left = beats[i] - t;
        ring.style.opacity = left > 900 ? 0 : 1;
        ring.style.transform = 'scale(' + (1 + 0.85 * clamp(left / 900)).toFixed(3) + ')';
        btn.classList.toggle('hit', Math.abs(left) < 110);
        if (i > done && btn.dataset.q && left < 320) { delete btn.dataset.q; say(word, 'Schlag!'); }
      };
    }
    function balloon() {
      let held = false;
      const text = h('strong'), word = h('span', 'Halten = steigen');
      const down = () => { if (held || L.phase !== 'play') return; held = true; btn.classList.add('held'); vibrate(12); act('down'); };
      const up = () => { if (!held) return; held = false; btn.classList.remove('held'); act('up'); };
      const release = (e) => { if (e.isPrimary) up(); };
      const btn = button('.tm-fire', [h('b', '🔥'), word], { onpointerup: release, onpointercancel: release, onlostpointercapture: release, onblur: up,
        onpointerdown: (e) => { if (e.button !== 0 || !e.isPrimary) return; try { btn.setPointerCapture(e.pointerId); } catch { /* Zeiger schon weg */ } down(); }, ...keyed(down, up) });
      box.replaceChildren(h('div.ld-top', text), btn);
      return () => {
        say(word, held ? 'Ihr heizt …' : 'Halten = steigen');
        const t = own();
        say(text, t ? '★ ' + Math.round(t.sum) + ' · Sprecht euch ab!' : 'Sprecht euch ab!');
      };
    }
    const screens = {
      start() {
        // wie im Warteraum eines Team-Quiz: ganzes Display in der Teamfarbe, damit sich die Teams finden
        const el = h('div.ld-note.tm-find', h('span.ld-emoji', TEAMS[g.team].icon), h('b', 'Team ' + TEAMS[g.team].name),
          g.practice ? null : h('p', 'Halte dein Gerät hoch und such die anderen mit derselben Farbe.'), h('strong', ' ')), big = el.querySelector('strong');
        box.replaceChildren(el);
        return (t) => say(big, t < g.start - ArcadeRules.countdown ? 'Schau zur Anleitung auf dem Beamer' : 'Start in ' + Math.max(1, Math.ceil((g.start - t) / 1000)));
      },
      ready() {
        const how = { tug: ['Tippt so schnell ihr könnt!', '💪'], boat: ['Tippt genau im Takt!', '🥁'], balloon: ['Halten heizt, Loslassen lässt sinken.', '🎈'] }[L.kind];
        if (L.round === 1) vibrate([40, 40, 80]);
        box.replaceChildren(note(teamName(g.team), 'Runde ' + L.round + ' von ' + L.rounds + ' · ' + how[0], how[1]));
        if (L.kind === 'tug' && boost(L, own()) >= 1.05) box.firstChild.append(h('p', 'Ausgleich: Jeder deiner Züge zählt ' + times(L, own()) + '.'));
        return null;
      },
      play: () => ({ tug, boat, balloon })[L.kind](),
      result() {
        const t = own();
        if (t.got) vibrate(t.place === 1 ? [30, 40, 60] : 25);
        box.replaceChildren(h('div.ld-note' + (t.got ? '.good' : ''), h('span.ld-plus', '+' + t.got),
          h('strong', t.place === 1 && t.got ? 'Euer Team gewinnt die Runde!' : t.place + '. Platz von ' + L.teams.length), h('p', record(L, t)),
          h('p', 'Runde ' + L.round + ' von ' + L.rounds + ' · insgesamt ' + points(t.pts))));
        if (t.got) ArcadeFx.burst(box.querySelector('.ld-plus'), { count: t.place === 1 ? 22 : 10, reach: 120 });
        return null;
      },
      end() { box.replaceChildren(note('Geschafft!', '', '🏁')); return null; },
    };
    function frame() {
      if (!root.isConnected) return;
      const k = L.round + L.phase;
      if (k !== key) {
        key = k;
        box.className = 'ld tm ld-' + L.kind + ' is-' + L.phase;
        tick = screens[L.phase]();
      }
      tick?.(serverTime());
      requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
    return { sync };
  }

  // ================================================================ Beamer
  const times = (L, team) => '×' + boost(L, team).toLocaleString('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const uneven = (L) => L.teams.some((t) => boost(L, t) >= 1.05);
  const rgba = (hex, a) => hex + Math.round(a * 255).toString(16).padStart(2, '0');
  /** Namen je Team für die Erklärung vor dem Start */
  function roster(rows) {
    const ids = [...new Set(rows.map((r) => r.team))].sort((a, b) => a - b);
    return h('div.tm-roster', ids.map((i) => {
      const list = rows.filter((r) => r.team === i), bot = list.every((r) => r.bot);
      return h('div', { style: { '--team': TEAMS[i].hex } }, h('b', bot ? '🤖 Automatik' : teamName(i)), bot ? null : h('span', list.map((r) => r.name).join(', ')));
    }));
  }
  /** Gibt { update(live) } zurück. g.rows steht in derselben Reihenfolge wie live.acts */
  function host(box, g, audio, clock) {
    let L = g.live, key = '', last = performance.now(), lastSound = 0;
    const canvas = h('canvas'), over = h('div.tm-over'), stage = h('div.tm-stage', canvas, over);
    box.append(stage);
    const c = canvas.getContext('2d'), calm = prefersReducedMotion();
    const crew = (team) => g.rows.map((r, i) => ({ ...r, i })).filter((r) => r.team === team);
    const crews = new Map([...new Set(g.rows.map((r) => r.team))].map((team) => [team, crew(team)]));
    let S = {}, bits = [], pops = [];
    let w = 0, H = 0;

    // ---- Zeichenhilfen
    const rect = (x, y, a, b, r, fill) => { c.beginPath(); c.roundRect(x, y, a, b, r); c.fillStyle = fill; c.fill(); };
    const oval = (x, y, a, b, fill) => { c.beginPath(); c.ellipse(x, y, Math.max(0, a), Math.max(0, b), 0, 0, 2 * Math.PI); c.fillStyle = fill; c.fill(); };
    const line = (x1, y1, x2, y2, width, color) => { c.beginPath(); c.moveTo(x1, y1); c.lineTo(x2, y2); c.lineWidth = width; c.strokeStyle = color; c.lineCap = 'round'; c.stroke(); };
    function label(text, x, y, size, { fill = '#fff', align = 'center', max, edge: rim } = {}) {
      c.font = FONT.replace('{}', size); c.textAlign = align; c.textBaseline = 'middle';
      if (rim) { c.lineJoin = 'round'; c.lineWidth = size * 0.22; c.strokeStyle = rim; c.strokeText(text, x, y, max); }
      c.fillStyle = fill; c.fillText(text, x, y, max);
    }
    function emoji(ch, x, y, size) { c.font = size + 'px ' + EMOJI_FONT; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillStyle = '#fff'; c.fillText(ch, x, y); }
    function star(x, y, r, fill, turn = 0) {
      c.beginPath();
      for (let i = 0; i < 10; i++) { const a = turn + (i * Math.PI) / 5, d = i % 2 ? r * 0.5 : r; c.lineTo(x + Math.sin(a) * d, y - Math.cos(a) * d); }
      c.closePath(); c.fillStyle = fill; c.fill();
    }
    /** Kopf einer Person: ihre Emoji-Figur, sonst ein Gesicht in Teamfarbe */
    function head(p, x, y, s) {
      if (p.bot) return emoji('🤖', x, y, s * 0.9);
      const pic = emojiFigure(p.avatar, p.name);
      if (pic) return void c.drawImage(arcadeAvatar(pic.e), x - s / 2, y - s / 2, s, s);
      oval(x, y, s * 0.42, s * 0.42, '#fff'); oval(x, y, s * 0.37, s * 0.37, TEAMS[p.team].hex);
      for (const d of [-1, 1]) oval(x + d * s * 0.13, y - s * 0.03, s * 0.05, s * 0.08, '#fff');
    }
    const pill = (text, x, y, size, hex, max) => {
      c.font = FONT.replace('{}', size);
      const a = Math.min(max || 1e9, c.measureText(text).width) + size * 1.1;
      rect(x - a / 2, y - size * 0.8, a, size * 1.6, size * 0.8, hex);
      c.lineWidth = Math.max(1.5, size * 0.08); c.strokeStyle = '#ffffffcc'; c.stroke();
      label(text, x, y + size * 0.04, size, { max });
      return a;
    };
    function sound(name, arg, gap = 120) { const now = performance.now(); if (now - lastSound < gap) return; lastSound = now; audio?.sfx(name, arg); }
    const spark = (x, y, color, n, speed) => { if (!calm) for (let i = 0; i < n; i++) { const a = Math.random() * 7, v = speed * (0.4 + Math.random()); bits.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - speed * 0.5, life: 1, color, r: H * 0.006 * (0.6 + Math.random()) }); } };
    const pop = (text, x, y, fill = GOLD, size = H * 0.04) => pops.push({ text, x, y, life: 1, fill, size });
    function effects(dt) {
      for (const b of bits) { b.x += b.vx * dt; b.y += b.vy * dt; b.vy += H * 0.6 * dt; b.life -= dt * 1.5; if (b.life > 0) { c.globalAlpha = b.life; oval(b.x, b.y, b.r, b.r, b.color); } }
      for (const p of pops) { p.life -= dt * 0.9; if (p.life > 0) { c.globalAlpha = Math.min(1, p.life * 2); label(p.text, p.x, p.y - (1 - p.life) * p.size * 1.7, p.size, { fill: p.fill, edge: '#111831cc' }); } }
      c.globalAlpha = 1;
      bits = bits.filter((b) => b.life > 0); pops = pops.filter((p) => p.life > 0);
    }

    // ---- Tauziehen
    /** Eine Person am Tau: Füße bei (x, y), lehnt sich mit Kraft in Zugrichtung way (−1 links, 1 rechts) */
    function puller(p, x, y, s, way, force, t) {
      const step = calm ? 0 : Math.sin(t / 95 + p.i * 1.7) * 0.1 * force;
      c.save();
      c.translate(x, y);
      oval(0, 0, s * 0.34, s * 0.08, '#0003');
      c.rotate(way * (0.12 + 0.34 * force + step * 0.5));
      for (const d of [-1, 1]) line(0, -s * 0.36, d * s * 0.13 - way * s * (0.1 + step * d), 0, s * 0.11, INK);
      rect(-s * 0.19, -s * 0.8, s * 0.38, s * 0.5, s * 0.14, TEAMS[p.team].hex);
      c.lineWidth = s * 0.035; c.strokeStyle = '#ffffffb0'; c.stroke();
      for (const d of [0, 0.1]) line(-way * s * 0.02, -s * 0.66, -way * s * 0.36, -s * (0.52 + d), s * 0.09, TEAMS[p.team].hex);
      head(p, -way * s * 0.03, -s * 1.12, s * 0.86);
      if (force > 0.75 && !calm) for (let i = 0; i < 2; i++) oval(way * s * (0.42 + 0.1 * i), -s * (1.25 - 0.2 * i) + Math.sin(t / 70 + i) * s * 0.06, s * 0.045, s * 0.065, '#9fe4ff');
      c.restore();
    }
    function tugField(t, dt) {
      const n = L.teams.length, cx = w / 2, cy = H * (n === 3 ? 0.4 : n === 4 ? 0.52 : 0.55);
      // X, Y: Weg des Rings bis zur Linie. Die Taue laufen flacher in die Ecken, damit sich die Teams nicht verdecken
      const X = w * (n === 2 ? 0.14 : 0.1), Y = H * (n === 2 ? 0 : 0.1), spread = H * (n === 2 ? 0 : 0.3);
      const bg = c.createLinearGradient(0, 0, 0, H);
      bg.addColorStop(0, '#79c767'); bg.addColorStop(1, '#3f8f45');
      c.fillStyle = bg; c.fillRect(0, 0, w, H);
      for (let i = 0; i < 12; i += 2) { c.fillStyle = '#ffffff12'; c.fillRect((i * w) / 12, 0, w / 12, H); }
      oval(cx, cy + H * 0.02, w * 0.14, H * (n === 2 ? 0.13 : 0.15), '#8a5a33'); oval(cx, cy + H * 0.015, w * 0.125, H * (n === 2 ? 0.105 : 0.125), '#a06c3f');
      const goal = L.ring || [0, 0];
      S.ring ||= [0, 0];
      for (const i of [0, 1]) S.ring[i] += (goal[i] - S.ring[i]) * (1 - Math.exp(-dt * 9));
      const shake = calm || L.phase !== 'play' ? 0 : Math.sin(t / 37) * H * 0.0025;
      const rx = cx + S.ring[0] * X + shake, ry = cy + S.ring[1] * Y;
      const arms = L.teams.map((team) => {
        const cos = Math.abs(Math.cos(team.dir)) < 1e-9 ? 0 : Math.cos(team.dir), sin = Math.sin(team.dir), x = cos * w * 0.36, y = sin * spread, len = Math.hypot(x, y) || 1;
        return { team, cos, sin, ux: cos * X, uy: sin * Y, dx: x / len, dy: y / len };
      });
      // Ziellinien: genau dort, wo der Ring die Runde entscheidet
      for (const { team, cos, sin, ux, uy } of arms) {
        const x = cx + ux, y = cy + uy, tx = -sin * X, ty = cos * (Y || 1), l = H * (n === 2 ? 0.21 : 0.085) / Math.hypot(tx, ty);
        const a = n === 2 ? [x, y - H * 0.21, x, y + H * 0.21] : [x - tx * l, y - ty * l, x + tx * l, y + ty * l];
        line(...a, H * 0.02, '#fff'); line(...a, H * 0.012, TEAMS[team.team].hex);
      }
      const people = [], ropes = [];
      for (const { team, dx, dy, ux, uy } of arms) {
        const list = crews.get(team.team), steep = Math.abs(dy) > 0.9, gap = H * (n === 2 ? 0.14 : steep ? 0.2 : Math.min(0.3, (w / H) * 0.17)), most = steep ? 4 : 3;
        // Platz bis zum Bildrand, wenn der Ring auf der eigenen Linie liegt
        const side = dx ? (cx - Math.abs(ux) - w * 0.02) / Math.abs(dx) : 1e9, down = dy ? ((dy < 0 ? cy - H * 0.2 : H * 0.87 - cy) - Math.abs(uy)) / Math.abs(dy) : 1e9;
        const room = Math.min(side, down) - gap;
        // Senkrechtes Tau: links und rechts davon stehen, sonst verdecken sich alle
        let s = H * (n === 2 ? 0.25 : 0.18), cols = 1, rows = list.length;
        for (;;) {
          for (cols = steep ? Math.min(3, list.length) : 1; cols <= most; cols++) { rows = Math.ceil(list.length / cols); if ((rows - 1) * s * (steep ? 0.8 : 0.66) <= room && (n < 4 || s * (1.1 + cols * 0.4) <= 2 * gap * Math.abs(dy))) break; }
          if (cols <= most || s < H * 0.05) break;
          cols = most;
          s *= 0.92;
        }
        // Viel Platz und wenige Leute: lockerer stehen, dann passen auch die Namen darunter
        const pitch = Math.min(s * (steep ? 0.8 : 1.05), Math.max(s * (steep ? 0.8 : 0.66), room / Math.max(1, rows - 1))), force = clamp((team.f || 0) / 7);
        list.forEach((p, j) => {
          const k = Math.floor(j / cols), m = j % cols, inRow = Math.min(cols, list.length - k * cols), off = (m - (inRow - 1) / 2);
          const x = rx + dx * (gap + k * pitch) + (steep ? off * s * 0.75 : off * s * 0.2), y = ry + dy * (gap + k * pitch) + (steep ? 0 : off * s * 0.5);
          const pulls = L.phase === 'play' ? Math.max(p.bot ? force : 0, L.acts[p.i] ? 0.45 + 0.55 * force : 0.05) : 0.1;
          S.lean ||= [];
          S.lean[p.i] = (S.lean[p.i] || 0) + (pulls - (S.lean[p.i] || 0)) * (1 - Math.exp(-dt * 8));
          people.push({ p, named: cols === 1 && !steep && pitch > s * 0.8, x, y: y + s * 0.56, s, way: steep ? (off < 0 ? -0.4 : 0.4) : Math.sign(dx), force: S.lean[p.i] });
          if (!calm && S.lean[p.i] > 0.6 && Math.random() < dt * 1.6) bits.push({ x, y: y + s * 0.56, vx: dx * H * 0.05, vy: -H * 0.09, life: 0.6, color: '#c79a66', r: s * 0.05 });
        });
        const tail = gap + (rows - 1) * pitch + s * 0.7;
        ropes.push([rx, ry, rx + dx * tail, ry + dy * tail]);
        // Schild mit Kraftanzeige
        const size = H * 0.034, lx = n === 2 ? cx + Math.sign(dx) * w * 0.27 : steep ? cx + w * (dy < 0 ? 0.32 : 0.24) : cx + Math.sign(dx) * Math.max(w * 0.1, H * 0.15);
        const ly = n === 2 ? H * 0.13 : steep && dy > 0 ? H * 0.88 : dy < 0 ? H * 0.06 : H * 0.9;
        people.push({ draw() {
          const a = pill(nameOf(team), lx, ly, size, TEAMS[team.team].hex), b = Math.max(a, w * 0.13);
          rect(lx - b / 2, ly + size, b, size * 0.5, size * 0.25, '#0c122688');
          rect(lx - b / 2, ly + size, b * clamp((team.f || 0) / 10), size * 0.5, size * 0.25, GOLD);
          if (uneven(L)) label(team.n + ' Pers. · Zug ' + times(L, team), lx, ly + size * 2.2, size * 0.78, { edge: '#1c4a22' });
        }, y: 1e6 });
      }
      const wide = H * 0.016;
      for (const r of ropes) { line(...r, wide * 1.5, '#5b3a1c'); line(...r, wide, '#e0b878'); c.setLineDash([wide * 0.5, wide * 1.1]); line(...r, wide * 0.5, '#a97838'); c.setLineDash([]); }
      for (const p of people.sort((a, b) => a.y - b.y)) p.draw ? p.draw() : puller(p.p, p.x, p.y, p.s, p.way, p.force, t);
      for (const p of people) if (p.named) label(p.p.name, p.x, p.y + p.s * 0.2, Math.min(H * 0.03, p.s * 0.2), { max: p.s, edge: '#1c4a22' });
      c.lineWidth = H * 0.016; c.strokeStyle = '#7a4a00'; c.beginPath(); c.arc(rx, ry, H * 0.03, 0, 7); c.stroke();
      c.lineWidth = H * 0.01; c.strokeStyle = GOLD; c.stroke();
    }

    // ---- Bahnen für Boot und Ballon
    const lanes = (height) => L.teams.map((team, i) => ({ team, y: (i * height) / L.teams.length, h: height / L.teams.length }));
    function laneLabel(team, y, lh, extra) {
      const size = Math.min(H * 0.034, lh * 0.15);
      c.font = FONT.replace('{}', size);
      const a = c.measureText(nameOf(team)).width + size * 1.1;
      pill(nameOf(team), w * 0.012 + a / 2, y + size * 1.25, size, TEAMS[team.team].hex);
      if (extra) label(extra, w * 0.024 + a, y + size * 1.3, size, { align: 'left', edge: '#111831aa' });
    }

    // ---- Drachenboot
    function race(t, dt) {
      const at = L.phase === 'play' ? t - L.from : -1e4, foot = H * 0.1;
      const beat = beats.reduce((k, b, i) => (b <= at ? i : k), -1), since = beat < 0 ? 1e4 : at - beats[beat];
      if (L.phase === 'play' && S.beat !== beat && beat >= 0) { S.beat = beat; if (since < 200) audio?.sfx('arcadeDrum', beat % 4 === 0); }
      S.x ||= {}; S.pop ||= {};
      for (const { team, y, h: lh } of lanes(H - foot)) {
        const water = c.createLinearGradient(0, y, 0, y + lh);
        water.addColorStop(0, '#2aa5c9'); water.addColorStop(1, '#0e5f98');
        c.fillStyle = water; c.fillRect(0, y, w, lh + 1);
        for (let i = 0; i < 26; i++) { // Wellen
          const x = (((i * 137.5 * w) / 1000 - (calm ? 0 : t * 0.02 * (1 + (i % 3)))) % (w * 1.1) + w * 1.1) % (w * 1.1) - w * 0.05, yy = y + lh * (0.22 + 0.74 * ((i * 0.618) % 1));
          line(x, yy, x + w * 0.025, yy, Math.max(1, lh * 0.012), '#ffffff3c');
        }
        for (let x = 0; x < w; x += w / 22) oval(x, y + 1, lh * 0.028, lh * 0.028, (Math.round((x * 22) / w) % 2 ? '#fff' : '#ff5a5a'));
        const list = crews.get(team.team), seats = Math.min(list.length, 8), len = Math.min(w * 0.36, Math.max(lh * 0.95, seats * lh * 0.28 + lh * 0.4)), start = w * 0.02, track = w * 0.965 - len - start;
        // Ziel
        const size = lh * 0.09, fx = start + len + track;
        for (let a = 0; a < 2; a++) for (let b = 0; b * size < lh; b++) { c.fillStyle = (a + b) % 2 ? '#fff' : INK; c.fillRect(fx + a * size, y + b * size, size, Math.min(size, lh - b * size)); }
        const goal = clamp(team.sum / GOAL);
        S.x[team.team] = (S.x[team.team] || 0) + (goal - (S.x[team.team] || 0)) * (1 - Math.exp(-dt * 5));
        const x = start + track * S.x[team.team], bob = calm ? 0 : Math.sin(t / 420 + team.team * 2) * lh * 0.015, yy = y + lh * 0.72 + bob;
        laneLabel(team, y, lh, team.fin ? '🏁 Im Ziel!' : '');
        for (let i = 0; i < 3 && S.x[team.team] > 0.005; i++) line(x - len * 0.03 * i, yy + lh * 0.07 * i, x - len * (0.12 + 0.05 * i), yy + lh * (0.07 * i + 0.05), lh * 0.02, '#ffffff66');
        // Paddel: alle schlagen mit der Trommel, hängen aber nach, wenn jemand den Takt verpasst
        const swing = at < 0 ? 0.5 : Math.exp(-since / 190);
        const room = len * 0.72, pitch = room / Math.max(1, seats), hs = Math.min(pitch * 1.05, lh * 0.36);
        const px = (i) => x + len * 0.06 + pitch * (i + 0.5);
        for (let i = 0; i < seats; i++) {
          const q = p(list[i]);
          rect(px(i) - hs * 0.26, yy - hs * 0.5, hs * 0.52, hs * 0.6, hs * 0.15, TEAMS[team.team].hex);
          head(list[i], px(i), yy - hs * 0.78 - (q ? swing * hs * 0.08 : 0), hs);
        }
        // Rumpf mit Drachenkopf
        c.beginPath(); c.moveTo(x, yy - lh * 0.07); c.quadraticCurveTo(x + len * 0.02, yy + lh * 0.14, x + len * 0.16, yy + lh * 0.14);
        c.lineTo(x + len * 0.78, yy + lh * 0.14); c.quadraticCurveTo(x + len * 0.92, yy + lh * 0.13, x + len * 0.95, yy - lh * 0.1);
        c.lineTo(x + len * 0.82, yy); c.lineTo(x + len * 0.06, yy); c.closePath();
        c.fillStyle = TEAMS[team.team].hex; c.fill(); c.lineWidth = lh * 0.02; c.strokeStyle = GOLD; c.stroke();
        for (let i = 0; i < 9; i++) oval(x + len * (0.14 + 0.075 * i), yy + lh * 0.07, lh * 0.022, lh * 0.022, '#ffffff55');
        c.save(); c.translate(x + len * 0.95, yy - lh * 0.2); c.scale(-1, 1); emoji('🐲', 0, 0, lh * 0.32); c.restore();
        for (let i = 0; i < seats; i++) {
          const q = p(list[i]), a = -0.75 + 1.35 * (q ? swing : 0.25 * swing), bx = px(i) + hs * 0.12, by = yy - hs * 0.2;
          const ex = bx - Math.sin(a) * lh * 0.4, ey = by + Math.cos(a) * lh * 0.4;
          line(bx, by, ex, ey, lh * 0.022, '#ffd9a0'); oval(ex, ey, lh * 0.035, lh * 0.05, q ? '#ffd9a0' : '#c8a06c');
          if (q && since < 60 && !S['s' + i + team.team + beat]) { S['s' + i + team.team + beat] = 1; spark(ex, ey, '#d8f6ff', 2, H * 0.1); }
        }
        if (list.length > seats) label('+' + (list.length - seats), x + len * 0.03, yy - lh * 0.16, lh * 0.1, { edge: INK });
        if (team.syncAt && S.pop[team.team] !== team.syncAt) { S.pop[team.team] = team.syncAt; pop('Im Takt!', Math.min(x + len + w * 0.09, w * 0.9), yy, GOLD, Math.min(H * 0.04, lh * 0.22)); spark(x, yy, '#fff', 6, H * 0.14); }
      }
      function p(r) { const a = L.acts[r.i] || [-1, 0]; return r.bot ? 1 : a[0] >= beat - (since < 260 ? 1 : 0) && beat >= 0 && a[1] > 0; }
      // Trommelband: Die Schläge laufen auf den Ring zu
      const y = H - foot / 2, cx = w / 2, reach = w * 0.42;
      c.fillStyle = '#101532'; c.fillRect(0, H - foot, w, foot);
      rect(cx - reach, y - foot * 0.04, 2 * reach, foot * 0.08, foot * 0.04, '#ffffff22');
      for (const b of beats) { const d = (b - at) / 2600; if (at > -5000 && d > -0.02 && d < 1) for (const s of [-1, 1]) oval(cx + s * d * reach, y, foot * 0.14, foot * 0.14, rgba('#ffe56b', 1 - d * 0.7)); }
      const hit = Math.exp(-since / 130);
      oval(cx, y, foot * (0.4 + 0.07 * hit), foot * (0.4 + 0.07 * hit), hit > 0.15 ? GOLD : '#3a4270');
      emoji('🥁', cx, y, foot * 0.46);
    }

    // ---- Ballonfahrt
    function flight(t, dt) {
      const playing = L.phase === 'play', at = playing ? Math.min(t, L.until) - L.from : L.phase === 'ready' ? Math.min(0, t - L.until) : T.play.balloon;
      const speed = w * 0.15;
      S.y ||= {}; S.seen ||= {};
      for (const { team, y, h: lh } of lanes(H)) {
        const sky = c.createLinearGradient(0, y, 0, y + lh);
        sky.addColorStop(0, '#3f8fe0'); sky.addColorStop(1, '#bfe6ff');
        c.save(); c.beginPath(); c.rect(0, y, w, lh); c.clip();
        c.fillStyle = sky; c.fillRect(0, y, w, lh);
        const run = (at / 1000) * speed;
        for (let i = 0; i < 7; i++) { const x = ((((i * 0.31 * w - run * 0.25) % (w * 1.2)) + w * 1.2) % (w * 1.2)) - w * 0.1, yy = y + lh * (0.16 + 0.5 * ((i * 0.618) % 1)); for (const [dx, r] of [[-1, 0.7], [0, 1], [1, 0.75]]) oval(x + dx * lh * 0.09, yy, lh * 0.09 * r, lh * 0.06 * r, '#ffffff70'); }
        for (let i = 0; i < 9; i++) { const x = ((((i * 0.17 * w - run * 0.6) % (w * 1.4)) + w * 1.4) % (w * 1.4)) - w * 0.15; oval(x, y + lh * 1.04, w * 0.11, lh * (0.14 + 0.05 * (i % 3)), i % 2 ? '#4f9d54' : '#62b163'); }
        const size = Math.min(lh * 0.52, w * 0.12), bx = w * 0.32, top = y + size * 0.62, bottom = y + lh - size * 0.5, Y = (v) => bottom + (top - bottom) * v;
        // zwischen zwei Ständen mit der letzten Geschwindigkeit weiterfliegen
        const want = clamp(team.y + (playing ? team.vy * clamp((t - (L.sim || t)) / 1000, 0, 0.25) : 0), 0, 1);
        S.y[team.team] = (S.y[team.team] ?? want) + (want - (S.y[team.team] ?? want)) * (1 - Math.exp(-dt * 12));
        const by = Y(S.y[team.team]);
        const seen = S.seen[team.team] ||= {};
        (L.course || []).forEach((item, i) => {
          const x = bx + ((item.t - at) / 1000) * speed, yy = Y(item.h), res = team.res?.[i];
          if (x < -size || x > w + size) return;
          if (res && !seen[i]) { seen[i] = 1; pop(res > 0 ? '+1' : '−1', bx + size * 0.5, by - size * 0.4, res > 0 ? GOLD : '#ff9aa6'); spark(bx, yy, res > 0 ? GOLD : '#5b6a8f', 7, H * 0.2); sound(res > 0 ? 'arcadeStar' : 'arcadeMiss', i); }
          if (res === 1) return;
          if (item.bad) { c.globalAlpha = res === -1 ? 0.4 : 1; for (const [dx, r] of [[-1, 0.8], [1, 0.85], [0, 1.1]]) oval(x + dx * size * 0.16, yy, size * 0.2 * r, size * 0.15 * r, '#46506e'); emoji('⚡', x, yy + size * 0.2, size * 0.3); c.globalAlpha = 1; }
          else { c.globalAlpha = res === 0 ? 0.35 : 1; star(x, yy, size * 0.2, '#b86e00', calm ? 0 : Math.sin(t / 300 + i) * 0.25); star(x, yy - size * 0.015, size * 0.17, GOLD, calm ? 0 : Math.sin(t / 300 + i) * 0.25); c.globalAlpha = 1; }
        });
        // Ballon
        const list = crews.get(team.team), hex = TEAMS[team.team].hex, heat = clamp(team.hold / Math.max(1, team.n)), sway = calm ? 0 : Math.sin(t / 600 + team.team) * 0.05;
        c.save(); c.translate(bx, by); c.rotate(sway);
        for (const d of [-1, 1]) line(d * size * 0.2, size * 0.05, d * size * 0.15, size * 0.3, size * 0.015, '#5b3a1c');
        if (heat > 0) { const f = size * (0.1 + 0.16 * heat) * (calm ? 1 : 0.85 + 0.15 * Math.sin(t / 35)); oval(0, size * 0.16, f * 0.42, f, '#ff8a2b'); oval(0, size * 0.19, f * 0.22, f * 0.6, GOLD); }
        c.beginPath(); c.arc(0, -size * 0.28, size * 0.38, Math.PI * 0.86, Math.PI * 2.14); c.quadraticCurveTo(size * 0.22, -size * 0.02, size * 0.13, size * 0.1); c.lineTo(-size * 0.13, size * 0.1); c.quadraticCurveTo(-size * 0.22, -size * 0.02, -size * 0.352, -size * 0.12); c.closePath();
        c.fillStyle = hex; c.fill(); c.save(); c.clip();
        for (const d of [-0.22, 0.22]) oval(d * size, -size * 0.28, size * 0.07, size * 0.5, '#ffffff66');
        oval(0, -size * 0.28, size * 0.08, size * 0.5, '#ffffff66');
        c.restore(); c.lineWidth = size * 0.025; c.strokeStyle = '#ffffffcc'; c.stroke();
        const seats = Math.min(3, list.length), hs = size * (seats === 1 ? 0.34 : 0.28);
        for (let i = 0; i < seats; i++) head(list[i], (i - (seats - 1) / 2) * size * 0.19, size * 0.24, hs);
        rect(-size * 0.24, size * 0.34, size * 0.48, size * 0.18, size * 0.05, '#9a6430'); rect(-size * 0.26, size * 0.33, size * 0.52, size * 0.06, size * 0.03, '#c58a4b');
        c.restore();
        laneLabel(team, y, lh, '★ ' + Math.round(team.sum) + (playing && !team.bot ? '   🔥 ' + team.hold + '/' + team.n : ''));
        c.restore();
        if (y) { c.fillStyle = '#101532'; c.fillRect(0, y - 2, w, 4); }
      }
    }
    const scenes = { tug: tugField, boat: race, balloon: flight };

    // ---- Einblendungen zwischen den Runden
    function overlay() {
      over.className = 'tm-over is-' + L.phase;
      if (L.phase === 'ready') {
        over.replaceChildren(h('div.tm-ready', h('small', 'Runde ' + L.round + ' von ' + L.rounds), h('strong', { tug: 'Nehmt das Tau!', boat: 'An die Paddel!', balloon: 'Ab in den Korb!' }[L.kind]),
          uneven(L) ? h('p', L.kind === 'tug' ? 'Ausgleich: Im kleineren Team zieht jede Person stärker.' : 'Ausgleich: Es zählt der Durchschnitt pro Person.') : null));
        S = {}; bits = []; pops = [];
        audio?.sfx('arcadeReady', 2);
      } else if (L.phase === 'play') {
        const go = h('div.tm-ready.go', h('strong', { tug: 'Zieht!', boat: 'Hört auf die Trommel!', balloon: 'Los!' }[L.kind]));
        over.replaceChildren(go);
        setTimeout(() => go.remove(), 1100);
        audio?.sfx('arcadeStart', L.kind);
      } else if (L.phase === 'result') {
        const best = L.teams.filter((x) => x.place === 1 && x.got);
        const title = !best.length ? 'Niemand hat sich bewegt' : best.length > 1 ? 'Gleichstand!' : best[0].bot ? 'Die Automatik gewinnt' : teamName(best[0].team) + ' gewinnt!';
        const rows = L.teams.slice().sort((a, b) => a.place - b.place);
        over.replaceChildren(h('div.tm-board', h('strong', title), h('small', 'Stand nach Runde ' + L.round + ' von ' + L.rounds),
          rows.map((x) => h('div' + (x.place === 1 && x.got ? '.first' : ''), { style: { '--team': TEAMS[x.team].hex } }, h('b', nameOf(x)), h('span', record(L, x)), h('em', '+' + x.got), h('strong', String(x.pts))))));
        audio?.sfx('arcadeHit', L.kind);
        if (best.length && !calm) for (let i = 0; i < 60; i++) bits.push({ x: Math.random() * w, y: -Math.random() * H * 0.3, vx: 0, vy: H * 0.2, life: 1.6 + Math.random(), r: H * 0.008, color: i % 3 ? TEAMS[best[0].team].hex : GOLD });
      } else over.replaceChildren();
    }
    function frame(now) {
      if (!box.isConnected) return;
      const dt = Math.min(0.1, Math.max(0, (now - last) / 1000)), t = serverTime(), scale = Math.min(2, devicePixelRatio);
      last = now;
      const a = Math.round(canvas.clientWidth * scale), b = Math.round(canvas.clientHeight * scale);
      if (canvas.width !== a || canvas.height !== b) { canvas.width = a; canvas.height = b; }
      w = canvas.width; H = canvas.height;
      const k = L.round + L.phase;
      if (k !== key) { key = k; overlay(); }
      if (w && H) {
        if (!['start', 'end'].includes(L.phase)) { scenes[L.kind](t, dt); effects(dt); } else c.clearRect(0, 0, w, H);
      }
      if (clock && L.round) say(clock, (L.phase === 'play' ? Math.max(0, Math.ceil((L.until - t) / 1000)) + ' s · ' : '') + 'Runde ' + L.round + ' von ' + L.rounds);
      requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
    return { update(next) { if (next.v >= L.v) L = next; } };
  }
  return { pad, host, roster, nameOf, record };
})();
