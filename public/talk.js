'use strict';
/*
 * Chat und Kommentare im Editor (Server: talk.js, Live-Kanal: collab.js)
 *
 * editorTalk(ed) liefert Knopf für den Kopf, die Kommentare unter der Folie und das Chatfenster im Design der Präsentation.
 * Chat: streng nach Zeit. Jeder Kommentar und jede Antwort steht dort als eigene Nachricht mit Nummer der Folie.
 * Folie: Hier liest, beantwortet und erledigt man ihre Kommentare; die Folienliste zeigt die Zahl der offenen.
 * Das Fenster ist beim Öffnen einer Präsentation immer zu.
 * Alles liegt getrennt von der Präsentation, Namen erscheinen nur als Kürzel.
 *
 * ed: { sid(), pupil, folder, team(), style() → [Farbe, Design], cur() → Folien-ID, find(id) → { no, level } | null, go(id),
 *       ini(), items() → [[Element, Folien-ID]], levels() → [[Reiter, [Folien-ID]]], host() → .ed2 }
 */
const TALK_EMOJI = ['👍', '❤️', '👏', '😄', '💡', '🤔'];

function editorTalk(ed) {
  const raw = (t) => document.createTextNode(t); // fremde Texte unverändert zeigen
  const memKey = () => 'ms:talk:' + ed.sid();
  const hueOf = (a) => { let x = 7; for (const c of a) x = (x * 31 + c.charCodeAt(0)) % 360; return x; };
  const small = () => matchMedia('(max-width: 760px)').matches;
  /** Zufälliger Schlüssel des Geräts: Daran erkennt der Server eigene Beiträge ohne Konto */
  const deviceKey = () => {
    let k = store.get('ms:talkKey');
    if (!/^[\w-]{16,40}$/.test(k || '')) { k = [...crypto.getRandomValues(new Uint8Array(12))].map((b) => b.toString(16).padStart(2, '0')).join(''); store.set('ms:talkKey', k); }
    return k;
  };

  let items = new Map(), me = '', seen = 0, loading = 0, waiting = [];
  let open = false, reply = null, dead = false;
  const read = new Set(), drafts = new Map();
  const writing = new Map(); // Folie → 'new' oder Kommentar, auf den dort gerade geantwortet wird
  const showDone = new Set(); // Folien, deren erledigte Kommentare aufgeklappt sind
  let unfolded = store.get('ms:talkFold') !== 'zu'; // Kommentare unter der Folie: ausgeklappt?
  let fresh = new Set(); // beim Öffnen ungelesen: bleibt markiert, bis das Fenster zugeht
  let initialsNow = '';
  { const m = store.get(memKey()) || {}; seen = Number(m.seen) || 0; me = m.me || ''; initialsNow = m.ini || ''; for (const id of m.read || []) read.add(id); }
  const remember = () => store.set(memKey(), { seen, me, ...(initialsNow ? { ini: initialsNow } : {}), read: [...read].slice(-200) });

  // ---- Daten
  const roots = () => [...items.values()].filter((x) => !x.re);
  const answers = (id) => [...items.values()].filter((x) => x.re === id).sort((a, b) => a.n - b.n);
  const commentsOn = (q) => roots().filter((x) => x.q === q).sort((a, b) => a.n - b.n);
  const slideOf = (x) => x.q || (x.re && items.get(x.re)?.q);
  const openAll = () => roots().filter((x) => x.q && !x.done);
  const unread = () => [...items.values()].filter((x) => x.n > seen && x.a !== me && !read.has(x.id));
  const active = () => !ed.sid().startsWith('local_') && (ed.pupil || ed.folder || ed.team() || items.size > 0);
  const label = (q) => {
    const f = ed.find(q);
    return !f ? 'Gelöschte Folie' : `Folie ${f.no}` + (f.level ? ` · ${f.level}` : '');
  };
  const put = (x) => { const old = items.get(x.id); if (!old || (x.v || 0) >= (old.v || 0)) items.set(x.id, x); };
  const drop = (id) => { items.delete(id); for (const r of answers(id)) items.delete(r.id); if (reply === id) reply = null; for (const [q, w] of writing) if (w === id) writing.delete(q); };

  async function load() {
    if (ed.sid().startsWith('local_')) return;
    loading++;
    try {
      const r = await api(`/api/surveys/${ed.sid()}/talk`);
      items = new Map(r.items.map((x) => [x.id, x]));
      if (r.me) me = r.me;
      if (seen > r.n) seen = 0; // neu begonnen (alles war gelöscht)
    } catch { /* beim nächsten Verbinden */ }
    loading--;
    if (!loading) { const list = waiting; waiting = []; list.forEach(apply); }
    if (!dead) draw();
  }
  function apply(m) { if (m.item) put(m.item); if (m.gone) drop(m.gone); }
  /** Nachricht vom Live-Kanal */
  function on(m) {
    if (loading) return waiting.push(m);
    const isNew = m.item && !items.has(m.item.id) && m.item.a !== me;
    apply(m);
    if (isNew) {
      const x = m.item, q = slideOf(x);
      say.textContent = `${x.ini}: ${x.text}`;
      if (!open && q && (q !== ed.cur() || !unfolded)) toast(x.re ? `Neue Antwort zu ${label(q)}` : `Neuer Kommentar zu ${label(q)}`);
    }
    draw();
  }
  async function send(path, opts) {
    try {
      const { me: who, ...r } = await api(`/api/surveys/${ed.sid()}/talk${path}`, { ...opts, body: { ...opts.body, ...(ed.pupil ? { key: deviceKey(), ini: initialsNow } : {}) } });
      if (who && who !== me) { me = who; remember(); }
      return r;
    } catch (e) { toast(e.message, 'error'); return null; }
  }
  const change = async (x, body) => { const r = await send('/' + x.id, { body }); if (r) { put(r); draw(); } };
  const react = (x, emoji) => change(x, { react: emoji, on: !(x.react?.[emoji] || []).includes(me) });
  async function remove(x) {
    const n = answers(x.id).length;
    if (!(await confirmBox(x.q ? (n ? 'Kommentar mit allen Antworten löschen?' : 'Kommentar löschen?') : 'Nachricht löschen?'))) return;
    if (await send('/' + x.id, { method: 'DELETE' })) { drop(x.id); draw(); }
  }

  // ---- Bausteine
  // Das Kürzel steht nur im runden Bild, nicht noch einmal daneben
  const face = (x) => h('span.who-dot.talk-face', { style: { '--h': hueOf(x.a) }, role: 'img', 'aria-label': x.ini }, h('span', raw(x.ini)));
  // Eigene Nachrichten stehen rechts; vorgelesen wird trotzdem, von wem sie sind
  const who = (x) => (x.a === me ? h('span.sr-only', 'Du') : x.host ? h('b.talk-tag', '‹Lehrkraft›') : null);
  const dayOf = (t) => new Date(t).toDateString();
  const time = (t, date = true) => {
    const d = new Date(t);
    return h('time.talk-time', { datetime: d.toISOString() }, d.toLocaleString('de-DE', { ...(!date || dayOf(t) === dayOf(Date.now()) ? {} : { day: 'numeric', month: 'numeric' }), hour: '2-digit', minute: '2-digit' }));
  };
  /** Trenner zwischen den Tagen im Chat */
  const dayPill = (t) => h('p.talk-pill', dayOf(t) === dayOf(Date.now()) ? 'Heute' : dayOf(t) === dayOf(Date.now() - 864e5) ? 'Gestern' : new Date(t).toLocaleDateString('de-DE', { weekday: 'long', day: 'numeric', month: 'long' }));
  const act = (key, ic, text, fn, cls = '') => h('button.talk-act' + cls, { type: 'button', 'data-k': key, title: text, 'aria-label': text, onclick: fn }, icon(ic));
  /** Gesetzte Reaktionen mit Zahl, am unteren Rand der Blase */
  const marksOf = (x) => TALK_EMOJI.filter((e) => x.react?.[e]?.length).map((e) => {
    const n = x.react[e].length, mine = x.react[e].includes(me);
    return h('button.talk-re' + (mine ? '.on' : ''), { type: 'button', 'data-k': `${x.id}:${e}`, 'aria-pressed': String(mine), 'aria-label': `${e} (${n})`, onclick: () => react(x, e) }, h('span', e), h('b', String(n)));
  });
  const canDelete = (x) => x.a === me || ed.mine;
  /** Menü einer Nachricht: Reaktionen und, wer darf, Löschen */
  function pick(btn, x) {
    const old = $('.menu-pop');
    if (old) { const same = old._anchor === btn; old._close(); if (same) return; }
    const m = h('div.menu-pop.talk-pick', { role: 'menu', 'aria-label': 'Reagieren' }, TALK_EMOJI.map((e) => h('button', { type: 'button', role: 'menuitem', 'aria-label': e, onclick: () => { m._close(); react(x, e); } }, e)),
      canDelete(x) ? h('button.menu-item.talk-del', { type: 'button', role: 'menuitem', 'data-k': x.id + ':del', onclick: () => { m._close(); remove(x); } }, icon('trash'), h('span', 'Löschen')) : null);
    popAt(btn, m);
  }
  const slideChip = (x, q) => h('button.talk-slide', { type: 'button', 'data-k': `${x.id}:go`, disabled: !ed.find(q), title: 'Folie öffnen', onclick: () => {
    if ((items.get(x.re) || x).done) showDone.add(q);
    ed.go(q);
    if (small()) toggle(false);
    fold(true);
    note.scrollIntoView({ block: 'nearest' });
  } }, icon('message'), h('span', label(q)));

  /**
   * Sprechblase, im Chat und an der Folie gleich: eigene rechts, andere links mit rundem Bild, Uhrzeit unten in der Blase,
   * Reaktionen am Rand, Knöpfe daneben. o: { top: Kopf, reply: Antworten-Knopf, date: Uhrzeit mit Tag, joined: gehört zur Nachricht davor }
   */
  function speech(x, o = {}) {
    const mine = x.a === me, set = marksOf(x), name = mine || !o.joined ? who(x) : null;
    const more = act(`${x.id}:more`, 'smile', canDelete(x) ? 'Reagieren oder löschen' : 'Reagieren', (e) => pick(e.currentTarget, x));
    return [mine ? null : face(x),
      h('div.talk-col',
        h('div.talk-msg', { oncontextmenu: (e) => { if (getSelection().isCollapsed) { e.preventDefault(); pick(more, x); } } },
          name || o.chip ? h('div.talk-head', name, o.chip) : null, o.quote,
          h('p.talk-text', raw(x.text)),
          h('span.talk-meta', x.done && o.chip ? h('span.talk-ok', icon('check'), h('span', `Erledigt · ${x.done.ini}`)) : null, time(x.at, o.date))),
        set.length ? h('div.talk-marks', set) : null),
      h('div.talk-acts', more, o.reply)];
  }
  const joins = (x, y) => y && x.a === y.a && dayOf(x.at) === dayOf(y.at);
  /** Nachricht im Chat: geschrieben, Kommentar oder Antwort auf einen Kommentar */
  function bubble(x, prev) {
    const q = slideOf(x), root = x.re ? items.get(x.re) : null, joined = joins(x, prev);
    return h('div.talk-row' + (x.a === me ? '.me' : '') + (joined ? '.joined' : '') + (fresh.has(x.id) ? '.new' : ''), speech(x, {
      joined, date: false, chip: q ? slideChip(x, q) : null,
      quote: root ? h('p.talk-quote', h('span', raw(root.text))) : null,
      reply: q ? act(x.id + ':re', 'reply', /*@reply*/'Antworten', () => { reply = root ? root.id : x.id; draw(); chat.box.focus(); }) : null }));
  }
  const message = (x, prev) => h('div.talk-row.talk-m' + (x.a === me ? '.me' : '') + (x.re ? '.talk-reply' : '') + (joins(x, prev) ? '.joined' : ''), { 'data-m': x.id }, speech(x, { joined: joins(x, prev) }));
  /** Kommentar an der Folie: Nachrichten untereinander, Antworten eingerückt; darunter Antwortzeile und „Erledigt“ für den ganzen Kommentar */
  function card(x) {
    const list = answers(x.id), here = writing.get(ed.cur()) === x.id;
    return h('article.talk-note' + (x.done ? '.done' : ''), { 'aria-label': 'Kommentar' },
      x.done ? h('p.talk-pill.ok', icon('check'), h('span', `Erledigt · ${x.done.ini}`)) : null,
      h('div.talk-thread', message(x), list.length ? h('div.talk-replies', list.map((y, i) => message(y, list[i - 1]))) : null),
      h('div.talk-answer', here ? noteBox.el : h('button.talk-ask', { type: 'button', 'data-k': x.id + ':re', onclick: () => write(x.id) }, icon('reply'), h('span', 'Antwort schreiben …')),
        h('button.talk-btn' + (x.done ? '' : '.ok'), { type: 'button', 'data-k': x.id + ':done', onclick: () => change(x, { done: !x.done }) }, icon(x.done ? 'undo-2' : 'check'), h('span', x.done ? 'Wieder öffnen' : 'Erledigt'))));
  }

  // ---- Eingabe: eine im Chat, eine an der Folie
  /** place() → Ziel ('chat', 'q:Folie', 're:Kommentar'); jedes Ziel behält seinen angefangenen Text */
  function composer(place, sent, cancel) {
    const target = h('div.talk-target');
    const iniIn = h('input.talk-ini', { maxlength: 3, placeholder: 'AB', 'aria-label': 'Dein Kürzel', title: 'Dein Kürzel', autocomplete: 'off', autocapitalize: 'characters', spellcheck: false, oninput: () => { initialsNow = iniIn.value; } });
    const box = h('textarea.talk-input', { rows: 1, maxlength: 1000 });
    const sendBtn = h('button.talk-send', { type: 'button', title: 'Senden', 'aria-label': 'Senden', onclick: () => post() }, icon('send'));
    let boxFor = '', sending = false;
    const grow = () => { box.style.height = 'auto'; box.style.height = Math.max(44, Math.min(140, box.scrollHeight + 2)) + 'px'; sendBtn.disabled = sending || !box.value.trim(); };
    box.addEventListener('input', () => { drafts.set(boxFor, box.value); grow(); });
    box.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); post(); } });
    function sync() {
      const to = place(), x = to.startsWith('re:') && items.get(to.slice(3));
      if (to !== boxFor) { boxFor = to; box.value = drafts.get(to) || ''; }
      if (document.activeElement !== iniIn) iniIn.value = initialsNow || ed.ini() || '';
      if (!initialsNow) initialsNow = iniIn.value;
      box.placeholder = tx(x ? 'Antwort schreiben …' : to === 'chat' ? 'Nachricht an alle …' : 'Kommentar schreiben …');
      box.setAttribute('aria-label', box.placeholder);
      target.hidden = to === 'chat';
      target.replaceChildren(...(to === 'chat' ? [] : [icon(x ? 'reply' : 'message'), h('span', x ? raw(x.text) : `Kommentar zu ${label(to.slice(2))}`),
        act('cancel', 'close', x ? 'Antwort abbrechen' : 'Abbrechen', () => { drafts.delete(to); boxFor = ''; cancel(); })]));
      grow();
    }
    async function post() {
      const text = box.value.trim(), to = place();
      if (!text || sending) return;
      if (ed.pupil && !/[\p{L}\p{N}]/u.test(iniIn.value)) { toast('Bitte dein Kürzel eingeben.'); iniIn.focus(); return; }
      sending = true; grow();
      const r = await send('', { body: { text, ...(to === 'chat' ? {} : to.startsWith('q:') ? { q: to.slice(2) } : { re: to.slice(3) }) } });
      sending = false;
      if (r) {
        shownNew = to === 'chat' ? '' : r.id;
        put(r); drafts.delete(to);
        if (boxFor === to) boxFor = '';
        remember(); stick = true; sent(to);
      }
      draw();
    }
    return { el: h('div.talk-compose', target, h('div.talk-write', ed.pupil ? iniIn : null, box, sendBtn)), box, sync };
  }

  // ---- Chatfenster
  const say = h('div.sr-only', { 'aria-live': 'polite' });
  const list = h('div.talk-list', { tabIndex: 0, role: 'region', 'aria-label': 'Nachrichten' });
  const chat = composer(() => (reply && items.has(reply) ? 're:' + reply : 'chat'), () => { reply = null; chat.box.focus(); }, () => { reply = null; draw(); chat.box.focus(); });
  const skin = h('div.talk-in.talk-skin.lg-skin',
    h('header.talk-top', h('div.talk-title', icon('message'), h('h2', 'Chat')), h('button.btn.icon.talk-x', { type: 'button', title: 'Chat einklappen', 'aria-label': 'Chat einklappen', onclick: () => { toggle(false); btn.focus(); } }, icon('chevrons-down'))),
    list,
    h('footer.talk-bottom', chat.el));
  const panel = h('aside.talk', { 'aria-label': 'Chat' }, skin, say);
  const btn = h('button.btn.icon.ghost.talk-btn-top', { type: 'button', 'data-tour': 'ed.talk', title: 'Chat', 'aria-label': 'Chat', 'aria-expanded': 'false', hidden: true, onclick: () => toggle() }, icon('message'));
  const note = h('div.talk-here');

  // Die Tasten des Editors (Entf löscht die Folie, Pfeile blättern) gelten im Chat nicht
  panel.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') return;
    e.stopPropagation();
    if (e.key === 'Escape' && !$('.menu-pop')) { if (reply) { reply = null; draw(); chat.box.focus(); } else { toggle(false); btn.focus(); } }
  });
  const notes = h('div.talk-notes');
  const stop = () => { writing.delete(ed.cur()); draw(); };
  const noteBox = composer(() => { const w = writing.get(ed.cur()); return w && w !== 'new' && items.has(w) ? 're:' + w : 'q:' + ed.cur(); }, () => { writing.delete(ed.cur()); }, stop);
  // Kopf und Verlauf bilden eine Tafel in 2,5D; der Kopf klappt sie ein und aus
  const foldBtn = h('button.talk-fold', { type: 'button', 'aria-expanded': 'true', onclick: () => fold(!unfolded) });
  const inner = h('div.talk-inner.talk-skin.lg-skin', notes, noteBox.el);
  note.append(foldBtn, h('div.talk-foldbox', inner));
  function fold(on) {
    unfolded = on;
    store.set('ms:talkFold', on ? 'auf' : 'zu');
    draw();
  }
  note.addEventListener('keydown', (e) => {
    const inBox = noteBox.el.contains(e.target);
    if (inBox && !((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's')) e.stopPropagation();
    else if (['Delete', 'Backspace', 'Enter', ' '].includes(e.key)) e.stopPropagation();
    if (inBox && e.key === 'Escape') stop();
  });
  /** An der Folie schreiben: neuer Kommentar oder Antwort auf einen Kommentar */
  function write(to) {
    writing.set(ed.cur(), to);
    if (small()) toggle(false);
    fold(true);
    noteBox.el.scrollIntoView({ block: 'nearest' });
    noteBox.box.focus();
  }
  /** Fenster aus- oder einklappen */
  function toggle(on = !open) {
    if (dead || on === open) return;
    const host = ed.host();
    if (on) {
      if (!host) return;
      fresh = new Set(unread().map((x) => x.id));
      host.append(panel);
      stick = true;
    } else { reply = null; fresh = new Set(); panel.remove(); }
    open = on;
    host?.classList.toggle('talking', open);
    btn.classList.toggle('on', open);
    btn.setAttribute('aria-expanded', String(open));
    draw();
    if (open && matchMedia('(pointer: fine)').matches) chat.box.focus();
  }
  /** Gelesen ist, was im offenen Chat oder an der gewählten Folie steht */
  function markSeen() {
    if (document.hidden || !active()) return;
    if (open) { const max = Math.max(0, ...[...items.values()].map((x) => x.n)); if (max > seen) { seen = max; read.clear(); remember(); } return; }
    if (!unfolded) return;
    let more = false;
    for (const x of unread()) if (slideOf(x) === ed.cur() && ed.cur() && !(items.get(x.re) || x).done) { read.add(x.id); more = true; }
    if (more) remember();
  }

  let stick = true; // unten bleiben, solange niemand hochscrollt
  list.addEventListener('scroll', () => { stick = list.scrollHeight - list.scrollTop - list.clientHeight < 60; }, { passive: true });
  function drawPanel() {
    const focus = panel.contains(document.activeElement) && document.activeElement.dataset.k, top = list.scrollTop;
    const all = [...items.values()].sort((a, b) => a.n - b.n);
    list.replaceChildren(
      h('p.talk-info', icon('lock'), h('span', ed.pupil ? 'Alle, die mitarbeiten, und deine ‹Lehrkraft› lesen mit. Du erscheinst nur mit deinem Kürzel. Chat und erledigte Kommentare werden nach 30 Tagen gelöscht.'
        : 'Alle, die mitarbeiten, lesen mit. Du erscheinst nur mit deinem Kürzel. Chat und erledigte Kommentare werden nach 30 Tagen gelöscht und stehen nie in der Präsentation.')),
      ...(all.length ? all.flatMap((x, i) => [i && dayOf(x.at) === dayOf(all[i - 1].at) ? null : dayPill(x.at), bubble(x, all[i - 1])]).filter(Boolean) : [h('div.talk-none', icon('message'), h('b', 'Noch keine Nachrichten'), h('span', 'Schreibt euch hier, wer was übernimmt. Kommentare zu Folien erscheinen auch hier.'))]));
    chat.sync();
    list.scrollTop = stick ? list.scrollHeight : top;
    if (focus) panel.querySelector(`[data-k="${CSS.escape(focus)}"]`)?.focus({ preventScroll: true });
  }
  /** Kommentare der gewählten Folie direkt darunter: offene immer, erledigte auf Wunsch */
  let noteKey = '', shownNew = '';
  function drawNote() {
    const q = ed.cur(), all = active() && q ? commentsOn(q) : [], openOnes = all.filter((x) => !x.done), done = all.filter((x) => x.done), w = active() && writing.get(q);
    noteBox.el.hidden = !w;
    note.hidden = !all.length && !w;
    note.classList.toggle('shut', !unfolded);
    inner.inert = !unfolded;
    foldBtn.setAttribute('aria-expanded', String(unfolded));
    foldBtn.title = tx(unfolded ? 'Kommentare einklappen' : 'Kommentare ausklappen');
    foldBtn.replaceChildren(icon('message'), h('b', 'Kommentare'), openOnes.length ? h('span.talk-dot', { title: openOnes.length === 1 ? '1 offener Kommentar' : `${openOnes.length} offene Kommentare` }, String(openOnes.length)) : '', h('span.talk-gap'), icon('chevrons-down'));
    const key = JSON.stringify([q, me, w, showDone.has(q), all.map((x) => [x.id, x.v, answers(x.id).map((r) => [r.id, r.v])])]);
    if (key === noteKey) { if (w) noteBox.sync(); return; }
    noteKey = key;
    const field = noteBox.el.contains(document.activeElement) && document.activeElement;
    const focus = notes.contains(document.activeElement) && document.activeElement.dataset.k;
    notes.replaceChildren(...openOnes.map(card),
      ...(done.length ? [h('button.talk-older', { type: 'button', 'data-k': 'done', 'aria-expanded': String(showDone.has(q)), onclick: () => { if (!showDone.delete(q)) showDone.add(q); draw(); } }, icon('check'), h('span', done.length === 1 ? '1 erledigter Kommentar' : `${done.length} erledigte Kommentare`))] : []),
      ...(showDone.has(q) ? done.map(card) : []));
    if (!w || !notes.contains(noteBox.el)) inner.append(noteBox.el); // Antworten schreibt man im Verlauf, neue Kommentare darunter
    if (w) noteBox.sync();
    if (shownNew) { notes.querySelector(`[data-m="${CSS.escape(shownNew)}"]`)?.scrollIntoView({ block: 'nearest' }); shownNew = ''; } // eben Geschriebenes zeigen
    if (field && w) field.focus({ preventScroll: true });
    if (focus) notes.querySelector(`[data-k="${CSS.escape(focus)}"]`)?.focus({ preventScroll: true });
  }
  /** Zahl der offenen Kommentare an den Folien der Liste und an den Stufen */
  function marks() {
    const dot = (n) => { const t = n === 1 ? '1 offener Kommentar' : `${n} offene Kommentare`; return [t, h('span.talk-dot', { title: t, 'aria-hidden': 'true' }, String(n))]; };
    const count = new Map();
    if (active()) for (const x of openAll()) count.set(x.q, (count.get(x.q) || 0) + 1);
    for (const [el, q] of ed.items()) {
      el.querySelector('.talk-dot')?.remove();
      el._name ??= el.getAttribute('aria-label') || '';
      const n = count.get(q);
      if (n) { const [t, d] = dot(n); el.querySelector('.ed-thumbwrap')?.append(d); el.setAttribute('aria-label', `${el._name}, ${tx(t)}`); } else el.setAttribute('aria-label', el._name);
    }
    for (const [el, qs] of ed.levels()) {
      el.querySelector('.talk-dot')?.remove();
      const n = qs.reduce((a, q) => a + (count.get(q) || 0), 0);
      if (n) el.append(dot(n)[1]);
    }
  }
  function draw() {
    if (dead) return;
    markSeen();
    const n = unread().length;
    btn.hidden = !active();
    slideBtn.hidden = !active();
    btn.replaceChildren(icon('message'), ...(n ? [h('span.talk-dot', n > 99 ? '99+' : String(n))] : []));
    btn.setAttribute('aria-label', tx(n ? `Chat (${n} neu)` : 'Chat'));
    marks();
    drawNote();
    if (open) drawPanel();
  }
  let skinFor = '';
  /** Farbe und Design der Präsentation auf Chat und Kommentare übertragen */
  function style() {
    const [theme, design] = ed.style(), key = theme + '|' + (design || '');
    if (key === skinFor) return;
    skinFor = key;
    applyAccent(skin, theme, design || null);
    applyAccent(inner, theme, design || null);
  }
  style();
  // Knopf über der Vorschau: Kommentar zur gewählten Folie
  const slideBtn = h('button.btn.ghost.talk-add', { type: 'button', 'data-tour': 'ed.comment', hidden: true, title: 'Kommentieren', 'aria-label': 'Kommentieren', onclick: () => write('new') }, icon('message'), h('span', 'Kommentieren'));
  const wake = () => { if (!document.hidden && open) draw(); };
  document.addEventListener('visibilitychange', wake);
  return { btn, note, slideBtn, load, on, draw, marks, style, slide: draw,
    destroy() { dead = true; panel.remove(); document.removeEventListener('visibilitychange', wake); } };
}
