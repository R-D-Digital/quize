/* QuizE – Lehrer-App: Anmeldung, Übersicht, Editor, Präsentation, Referentenansicht */
'use strict';

const app = $('#app');
let user = null;
Splash.logos = () => ((user && user.orgs) || []).filter((o) => o.logo).map((o) => ({ name: o.name, src: mediaUrl(o.logo) }));
let cleanup = []; // Aufräumfunktionen der aktuellen Ansicht

// Logo im Browser: golden, solange die Plattform die Anmeldung bestätigt, sonst weiß. In der App übernimmt das app/offline.js,
// ohne Konto (bauen.html) bleibt es weiß.
if (!window.lessonStore && !window.LocalWork) {
  const request = api;
  let checking = false;
  const check = async () => {
    if (!user?.id || checking) return;
    checking = true;
    const stop = new AbortController(), timer = setTimeout(() => stop.abort(), 5500);
    try { const me = await request('/api/me', { signal: stop.signal }); platformLogo(!!me.id && me.id === user?.id); }
    catch { platformLogo(false); }
    finally { clearTimeout(timer); checking = false; }
  };
  api = async (path, opts) => {
    try {
      const data = await request(path, opts);
      if (path === '/api/me' && !opts) platformLogo(!!data.id);
      return data;
    } catch (e) {
      if (e.name !== 'AbortError' && (!e.status || e.status === 401 || e.status >= 500)) check(); // Ausfall oder nur diese Anfrage?
      throw e;
    }
  };
  window.addEventListener('offline', check);
  window.addEventListener('online', check);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) check(); });
  setInterval(() => { if (!document.hidden) check(); }, 15000);
}

// ===================================================== Grundbausteine
function view(...nodes) {
  cleanup.forEach((f) => { try { f(); } catch { /* egal */ } });
  cleanup = [];
  applyTheme(); // Präsentationsmodus hat eigenes Hell/Dunkel – danach wieder die eigene Wahl
  document.body.style.overflow = '';
  app.replaceChildren(...nodes.flat());
  const header = app.querySelector('header.t-top');
  if (header && (window.LocalWork || window.lessonStore?.enabled())) {
    const local = !!window.LocalWork; // „Lokal“ steht schon auf dem Knopf oben rechts, der Hinweis erscheint nur offline
    const note = local ? null : h('div.connection-note', { role: 'status', 'aria-atomic': 'true' },
      icon('cloud-off'), h('b', 'Offline'), h('span', 'Abgleich bei Verbindung'));
    if (note) header.append(note);
    const sync = () => {
      const active = local || lessonStore.offline();
      header.classList.toggle('local-header', active);
      if (note) note.hidden = !active;
    };
    sync();
    if (!local) {
      window.addEventListener('lesson-status', sync);
      cleanup.push(() => window.removeEventListener('lesson-status', sync));
    }
  }
  window.scrollTo(0, 0);
  Splash.arrive(); // Ladebild weg, sobald die Ansicht steht (die Übersicht meldet sich selbst)
}
/**
 * Scrollleiste der Seite: beginnt unter der Kopfzeile und liegt über dem Rand, nimmt also nie Breite weg.
 * Gescrollt wird weiter ganz normal die Seite (Rad, Tasten, Touchpad); hier wird nur angezeigt und gezogen.
 * Auf Touch-Geräten bleibt die Leiste des Browsers, sie liegt dort ohnehin über dem Inhalt.
 */
(() => {
  if (!matchMedia('(hover: hover) and (pointer: fine)').matches) return;
  const root = document.documentElement;
  const thumb = h('i'), bar = h('div.page-sb', { 'aria-hidden': 'true', hidden: true }, thumb);
  document.body.append(bar);
  root.classList.add('own-sb');
  let track = 0, size = 0, room = 0, queued = false, grab = null;
  function place() {
    queued = false;
    const head = app.querySelector('header.t-top');
    room = root.scrollHeight - innerHeight;
    bar.hidden = !head || room < 1;
    if (bar.hidden) return;
    const top = Math.max(0, Math.round(head.getBoundingClientRect().bottom));
    track = innerHeight - top;
    size = Math.max(36, track * innerHeight / root.scrollHeight);
    bar.style.top = top + 'px';
    thumb.style.height = size + 'px';
    thumb.style.transform = `translateY(${Math.max(0, Math.min(1, scrollY / room)) * (track - size)}px)`;
  }
  const update = () => { if (!queued) { queued = true; requestAnimationFrame(place); } };
  const jump = (top) => window.scrollTo({ top, behavior: 'instant' });
  bar.addEventListener('pointerdown', (e) => {
    if (e.button) return;
    e.preventDefault(); // Fokus bleibt, wo er ist
    if (e.target !== thumb) return jump(scrollY + (e.clientY < thumb.getBoundingClientRect().top ? -1 : 1) * track * .9);
    grab = { y: e.clientY, from: scrollY };
    bar.setPointerCapture(e.pointerId);
    bar.classList.add('drag');
  });
  bar.addEventListener('pointermove', (e) => { if (grab) jump(grab.from + (e.clientY - grab.y) * room / Math.max(1, track - size)); });
  for (const end of ['pointerup', 'pointercancel', 'lostpointercapture']) bar.addEventListener(end, () => { grab = null; bar.classList.remove('drag'); });
  addEventListener('scroll', update, { passive: true });
  addEventListener('resize', update);
  const sizes = new ResizeObserver(update);
  sizes.observe(document.body); sizes.observe(app);
  new MutationObserver(update).observe(app, { childList: true });
  update();
})();
function onKey(fn) { document.addEventListener('keydown', fn); cleanup.push(() => document.removeEventListener('keydown', fn)); }
const go = (hash) => { if (location.hash === hash) route(); else location.hash = hash; };
const isTyping = (e) => { const t = e.target; return !!(t && t.matches && t.matches('input, textarea, select, [contenteditable]')); };
const uid = () => Math.random().toString(36).slice(2, 10);

function relTime(t) {
  const s = (Date.now() - t) / 1000;
  if (s < 60) return 'gerade eben';
  if (s < 3600) return `vor ${Math.round(s / 60)} Min.`;
  if (s < 86400) return `vor ${Math.round(s / 3600)} Std.`;
  if (s < 7 * 86400) return `vor ${Math.round(s / 86400)} Tag${Math.round(s / 86400) > 1 ? 'en' : ''}`;
  return new Date(t).toLocaleDateString('de-DE');
}
function avatar(name, a) {
  return avatarPic(isAvatar(a) ? a : nameAvatar(name), '.avatar'); // gewählte Figur, sonst feste Figur aus dem Namen
}
function logo() { return h('a.logo', { href: window.LocalWork ? '#/' : '/teacher#/' }, logoMark(), logoName()); }

/** Wohin Dialoge und Menüs kommen: während einer Präsentation in die Präsentation (fest über den ganzen Bildschirm),
 *  damit sie Farben, Schrift und Stil des gewählten Designs übernehmen – sonst wie immer in den body */
const popHost = () => document.querySelector('.present') || document.body;
/** tour = Name des Tutorials (tutorials.js): Der Dialog bekommt oben rechts ein „?“ (Dialoge mit eigenem Kopf setzen tourBtn selbst)
 *  x = Kopfzeile mit „X“ aus der Überschrift: nur für Dialoge, die sonst keinen Knopf zum Schließen haben */
/** firm: ein Klick neben den Dialog schließt ihn nicht
 *  small: bleibt auch im Editor schmal (Rückfragen, Dialoge mit nur einem Feld); sonst sind Dialoge dort breiter (.ed) */
function modal(build, { onClose, wide, tour, x, firm, small } = {}) {
  const bg = h('div.modal-bg');
  const box = h('div.modal' + (wide ? '.wide' : '') + (!small && location.hash.startsWith('#/edit/') ? '.ed' : ''), { role: 'dialog', 'aria-modal': 'true' });
  let closed = false;
  const close = () => { if (closed) return; closed = true; bg.remove(); document.removeEventListener('keydown', esc, true); removeEventListener('hashchange', away); onClose && onClose(); };
  const esc = (e) => { if (e.key === 'Escape' && !$('.modal-bg ~ .menu-pop')) { e.stopPropagation(); close(); } };
  // Seite gewechselt (z. B. Zurück-Taste): Dialog gehört zur alten Seite
  const at = location.hash;
  const away = () => { if (location.hash !== at) close(); };
  if (!firm) bg.addEventListener('mousedown', (e) => { if (e.target === bg) close(); });
  document.addEventListener('keydown', esc, true);
  addEventListener('hashchange', away);
  box.append(...[].concat(build(close)).filter(Boolean));
  if (x) box.prepend(h('div.modal-head', box.querySelector(':scope > h2, :scope > form > h2') || h('span'), tour ? tourBtn(tour) : null, closeBtn(close, '.sd-x')));
  else if (tour && !box.querySelector('.tour-help')) box.prepend(tourBtn(tour));
  bg.append(box);
  popHost().append(bg);
  const f = box.querySelector('[autofocus], input:not([type=hidden]):not([readonly]):not([type=file]), textarea:not([readonly]), button.primary');
  f && setTimeout(() => f.focus(), 30);
  return close;
}
/** QR-Code groß im Design der Präsentation oder des Tabellen-Spiels (root = .present oder .lg-host, von dort kommen Design und Farben) */
function qrDialog(root, link, host, code) {
  let shut;
  modal((close) => { shut = h('button.btn.primary.qr-close', { type: 'button', onclick: close }, 'Schließen'); return [qrSvg(link, { ecc: 'M', margin: 2 }), h('div.qr-plate', host ? h('small', host) : null, h('b', formatCode(code))), shut]; });
  const box = shut.closest('.modal'), bg = box.parentNode;
  box.classList.add('qr-win'); box.setAttribute('aria-label', 'QR-Code groß'); bg.classList.add('qr-bg');
  for (const k of ['design', 'ground', 'frame']) if (root.dataset[k]) bg.dataset[k] = root.dataset[k];
  root.append(bg);
}
/** check = Text eines Kästchens: Dann ist die Antwort false oder { checked } */
function confirmBox(text, okLabel = 'Löschen', { safe = false, check = '' } = {}) {
  return new Promise((resolve) => {
    let done = false;
    const box = check ? h('input', { type: 'checkbox' }) : null;
    modal((close) => [
      h('h2', text),
      box ? h('label.org-rights.confirm-check', box, h('span', check)) : null,
      h('div.row-between', { style: { justifyContent: 'flex-end' } },
        h('button.btn', { onclick: close }, 'Abbrechen'),
        h(safe ? 'button.btn.primary' : 'button.btn.danger', { onclick: () => { done = true; close(); resolve(box ? { checked: box.checked } : true); } }, okLabel)),
    ], { small: true, onClose: () => { if (!done) resolve(false); } });
  });
}
/** Schreibende Anfrage mit Fortschritt beim Senden (fetch meldet keinen); Antwort und Fehler wie api() */
const apiUpload = (path, body, onSent) => new Promise((resolve, reject) => {
  const x = new XMLHttpRequest();
  x.open('POST', QZ.url(path));
  x.setRequestHeader('Content-Type', 'application/json');
  x.upload.onprogress = (e) => { if (e.lengthComputable) onSent(e.loaded / e.total); };
  x.upload.onload = () => onSent(1);
  x.onload = () => {
    let data = {};
    try { data = JSON.parse(x.responseText); } catch { /* leer */ }
    if (x.status >= 200 && x.status < 300) resolve(data); else reject(Object.assign(new Error(data.error || 'Fehler ' + x.status), { status: x.status, data }));
  };
  x.onerror = () => reject(new Error('Verbindung zum Server unterbrochen.'));
  x.send(JSON.stringify(body));
});
/**
 * Dialog mit Fortschritt für QuizE-Updates und Feature-Pakete. Er zeigt nur an: Ausgeblendet läuft alles weiter.
 * mode: 'load' (der Server lädt) oder 'send' (dieser Browser lädt hoch); restart: mit Schritt „Neustart“
 * plan: eigene Schritte [[Kennung, Text, Ende am Balken in %, lädt], …] statt der üblichen
 */
function progressDialog(title, { mode, restart = false, plan }) {
  const steps = plan || [['load', mode === 'send' ? 'Zum Server hochladen' : 'Server lädt das Paket'], ['install', 'Prüfen und installieren'], ...(restart ? [['restart', 'QuizE startet neu']] : [])];
  const ends = plan ? Object.fromEntries(plan.map(([k, , end]) => [k, end])) : restart ? { load: 70, install: 85, restart: 100 } : { load: 80, install: 100 }; // Anteil am Balken
  const loads = plan ? plan.filter((x) => x[3]).map(([k]) => k) : ['load'];
  let at = steps[0][0], timer = 0, over = false, gone = false;
  const fill = h('i'), pct = h('b.prog-pct', '0 %'), detail = h('small.muted');
  const bar = h('div.prog-bar', { role: 'progressbar', 'aria-label': title, 'aria-valuemin': '0', 'aria-valuemax': '100' }, fill,
    h('span.prog-box', { 'aria-hidden': 'true' }, h('i'), h('i'), h('i')));
  const list = h('ol.prog-steps'), msg = h('div.prog-msg', { 'aria-live': 'polite' });
  const btn = h('button.btn', { type: 'button', onclick: () => close() }, 'Ausblenden');
  const setBar = (v) => { bar.style.setProperty('--p', v + '%'); bar.setAttribute('aria-valuenow', Math.round(v)); pct.textContent = Math.round(v) + ' %'; };
  const draw = (state) => {
    const i = steps.findIndex(([k]) => k === at);
    list.replaceChildren(...steps.map(([, label], n) => {
      const s = n < i || state === 'done' ? 'done' : n > i ? 'open' : state === 'error' ? 'bad' : 'now';
      return h('li.' + s, { 'aria-current': s === 'now' ? 'step' : null }, h('span.prog-ic', { 'aria-hidden': 'true' }, s === 'done' ? icon('check') : s === 'bad' ? icon('warning') : s === 'now' ? h('span.spinner.sm') : String(n + 1)), h('span', label, n === i && loads.includes(at) && !state ? [' ', detail] : null));
    }));
    bar.className = 'prog-bar' + (state ? '.' + state : loads.includes(at) ? '' : '.wait').replace('.', ' ');
  };
  const close = modal(() => [h('h2', icon('package'), ' ', title), h('div.prog-head', bar, pct), list, msg, h('div.row-between', { style: { justifyContent: 'flex-end' } }, btn)], { firm: true, onClose: () => { gone = true; clearInterval(timer); } });
  const stop = () => { over = true; clearInterval(timer); };
  setBar(0); draw();
  const self = {
    /** Paket: Anteil 0…1 und Größe in Bytes */
    load(part, total) {
      if (over || !loads.includes(at)) return;
      const i = steps.findIndex(([k]) => k === at), from = i ? ends[steps[i - 1][0]] : 0;
      setBar(from + part * (ends[at] - from));
      const mb = (n) => (n / 1048576).toLocaleString('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
      detail.textContent = `${mb(part * total)} von ${mb(total)} MB`;
      if (part >= 1 && at === 'load') self.step('install');
    },
    /** nur vorwärts: Eine verspätete Antwort des Servers setzt die Anzeige nicht zurück */
    step(k) {
      const pos = (y) => steps.findIndex(([x]) => x === y);
      if (over || pos(k) <= pos(at)) return;
      setBar(ends[steps[pos(k) - 1][0]]); at = k; detail.textContent = ''; draw();
    },
    /** den Server fragen, wie weit er mit dem Laden im jetzigen Schritt ist */
    watch(path) {
      clearInterval(timer);
      if (gone || over) return;
      const step = at;
      let asking = false, loading = false;
      timer = setInterval(async () => {
        if (asking || over || at !== step) return;
        asking = true;
        try { const p = await api(path); if (at !== step) { /* überholt */ } else if (p.load) { loading = true; self.load(p.load.done / p.load.total, p.load.total); } else if (loading && at === 'load') self.step('install'); } catch { /* nächster Versuch */ }
        asking = false;
      }, 300);
    },
    done(text) { stop(); setBar(100); draw('done'); msg.replaceChildren(h('p.adm-ok', icon('check'), ' ', text)); btn.textContent = 'Fertig'; btn.classList.add('primary'); btn.focus(); },
    /** then: nach dem Schließen, bei ausgeblendetem Dialog sofort */
    fail(text, then) { stop(); draw('error'); msg.replaceChildren(h('p.error-msg', icon('warning'), text)); btn.textContent = 'Schließen'; btn.focus(); if (then) { if (gone) then(); else btn.addEventListener('click', then); } },
    close: () => { stop(); close(); },
  };
  return self;
}
/** Hinweis mit "Rückgängig"-Knopf statt Rückfrage */
function undoToast(msg, onUndo) {
  let wrap = $('#toasts');
  if (!wrap) { wrap = h('div#toasts', { 'aria-live': 'polite' }); document.body.append(wrap); }
  const t = h('div.toast.has-act', h('span', msg));
  const remove = () => { t.classList.add('out'); setTimeout(() => t.remove(), 400); };
  t.append(h('button.toast-act', { onclick: () => { onUndo(); t.remove(); } }, 'Rückgängig'));
  wrap.append(t);
  setTimeout(remove, 6000);
}
function seg(options, value, onChange) {
  const el = h('div.seg', { role: 'tablist' });
  const draw = (v) => el.replaceChildren(...options.map(([k, label]) => h('button' + (k === v ? '.on' : ''), { type: 'button', role: 'tab', 'aria-selected': k === v ? 'true' : 'false', onclick: () => { draw(k); onChange(k); } }, label)));
  draw(value);
  return el;
}
/** Markierung eines Umschalters gleitet vom alten Platz (Maße im Fenster) zur gewählten Taste. false = nichts zu bewegen */
function glidePill(bar, from) {
  const on = bar.querySelector('.on');
  if (!from || !on || prefersReducedMotion()) return false;
  const box = bar.getBoundingClientRect(), to = on.getBoundingClientRect(), cs = getComputedStyle(on);
  const x0 = box.left + bar.clientLeft, y0 = box.top + bar.clientTop; // left/top zählen ab der Innenkante des Rahmens
  const at = (r) => ({ left: r.left - x0 + 'px', top: r.top - y0 + 'px', width: r.width + 'px', height: r.height + 'px' });
  const pill = h('i.tab-glide', { 'aria-hidden': 'true', style: { ...at(to), background: cs.background, boxShadow: cs.boxShadow, borderRadius: cs.borderRadius } });
  bar.prepend(pill);
  bar.classList.add('gliding');
  const end = () => {
    if (!pill.isConnected) return;
    // Die Taste übernimmt genau die Kante der Markierung; sonst wächst sie per transition aus dem Nichts (Flackern)
    Object.assign(on.style, { transition: 'none', boxShadow: pill.style.boxShadow });
    pill.remove();
    bar.classList.remove('gliding');
    void getComputedStyle(on).boxShadow; // Zwischenstand festhalten, erst danach darf z. B. Überfahren wieder überblenden
    on.style.transition = on.style.boxShadow = '';
  };
  pill.animate([at(from), at(to)], { duration: 260, easing: 'cubic-bezier(.3,.7,.2,1)' }).finished.then(end, end);
  return true;
}
/** Alle Umschalter in root gleiten beim Klick. Viele werden danach neu gezeichnet: Der neue wird an seinen Beschriftungen erkannt */
function glideSegs(root) {
  const same = (key) => [...root.querySelectorAll('.seg')].filter((x) => x.textContent === key);
  let was = null;
  root.addEventListener('click', (e) => {
    const b = e.target.closest('.seg button'), bar = b?.parentNode, on = bar?.querySelector('.on');
    const key = bar?.textContent;
    was = on && on !== b ? { key, nth: same(key).indexOf(bar), box: bar.getBoundingClientRect(), from: on.getBoundingClientRect() } : null;
  }, true);
  root.addEventListener('click', () => {
    const w = was; was = null;
    const bar = w && same(w.key)[w.nth];
    if (!bar) return;
    const box = bar.getBoundingClientRect(); // darüber kann sich etwas verschoben haben
    glidePill(bar, new DOMRect(w.from.left + box.left - w.box.left, w.from.top + box.top - w.box.top, w.from.width, w.from.height));
  });
  return root;
}
/** Zu welcher Folie die Frage kam: Nummer und Titel. Ältere Sitzungen kennen sie nicht immer */
function qaSlide(x, st) {
  if (x.qid === 'lobby') return h('span.qa-slide', icon('people'), h('b', 'Warteraum'));
  const qs = st.questions || [], i = qs.findIndex((q) => q.id === x.qid);
  if (i < 0) return h('span.qa-slide.none');
  const no = slideNo(qs, i), title = plain(qs[i].title).trim();
  return h('span.qa-slide', { title: title ? `Folie ${no}: ${title}` : `Folie ${no}` }, kindIcon(qs[i]), h('b', `Folie ${no}`), title ? h('span', title) : null);
}
/** Frage aus der Klasse als kompakte Zeile mit Folie und Namen (außer beim Start ausgeschaltet); Zeigen, Erledigt, Entfernen, Fragen verbieten und Sperren über „⋯“ */
function qaRow(x, st, ctl, onShow) {
  const shown = !!(st.qaShown && st.qaShown.id === x.id);
  const more = h('button.btn.icon.ghost.qa-more', { type: 'button', title: 'Optionen', 'aria-label': 'Optionen zur Frage', 'aria-haspopup': 'menu' }, icon('ellipsis'));
  more.onclick = () => menuAt(more, [
    [icon('monitor'), shown ? 'Am Beamer ausblenden' : 'Am Beamer zeigen', () => { ctl('qaShow', { id: x.id }); if (!shown) onShow?.(); }],
    [icon('check'), 'Erledigt', () => ctl('qaDone', { id: x.id })],
    null,
    [icon('trash'), 'Entfernen (kommt nicht ins Ergebnis)', () => ctl('qaDelete', { id: x.id })],
    [icon('mute'), 'Fragen verbieten (bleibt in der Sitzung)', async () => { await ctl('qaMute', { id: x.id }); if (!st.qaAnon) toast('Fragen verboten. In der Liste der Teilnehmenden kannst du sie wieder erlauben.', 'ok'); }],
    [icon('ban'), 'Absender/in sperren', async () => { if (await confirmBox('Absender/in sperren? Die Person fliegt aus der Sitzung und kann nicht wieder beitreten.', [icon('ban'), ' Sperren'])) ctl('qaBan', { id: x.id }); }, true],
  ]);
  return h('div.qa-row' + (shown ? '.shown' : ''), { 'data-id': x.id, title: shown ? 'Wird gerade am Beamer gezeigt' : '', 'data-n': String(Math.max(0, (st.questions || []).findIndex((q) => q.id === x.qid) + 1) % 6) }, // eine Farbe je Folie
    h('div.qa-head', qaSlide(x, st), h('time', shown ? icon('monitor') : new Date(x.at).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' })), more),
    h('div.qa-body', x.name ? h('div.qa-name', x.name) : null, rich('div.qa-text', x.text)));
}
/** Fragen, die nicht mehr in der Liste stehen (verboten, erledigt, entfernt), gleiten hinaus, die übrigen rücken nach. Danach zeichnet redraw neu; true = läuft gerade */
function qaLeave(box, st, redraw) {
  if (box._leaving) return true;
  const gone = [...box.querySelectorAll('.qa-row')].filter((r) => !st.qa.some((x) => x.id === r.dataset.id));
  if (!gone.length || lessMotion() || document.hidden || !box.animate) return false;
  box._leaving = true;
  const gap = parseFloat(getComputedStyle(gone[0].parentElement).rowGap) || 0;
  Promise.allSettled(gone.map((r, i) => {
    r.style.pointerEvents = 'none'; r.style.overflow = 'hidden'; r.style.minHeight = '0';
    const c = getComputedStyle(r), o = { duration: 460, delay: Math.min(i, 5) * 60, fill: 'both', easing: 'cubic-bezier(.4,0,.2,1)' };
    const full = { height: r.offsetHeight + 'px', marginBottom: '0px', paddingTop: c.paddingTop, paddingBottom: c.paddingBottom };
    return r.animate([{ ...full, opacity: 1, transform: 'none' }, { ...full, opacity: 0, transform: 'translateX(46px) scale(.96)', offset: .5 },
      { height: '0px', marginBottom: -gap + 'px', paddingTop: '0px', paddingBottom: '0px', opacity: 0, transform: 'translateX(46px) scale(.96)' }], o).finished;
  })).then(() => { box._leaving = false; gone.forEach((r) => r.remove()); redraw(); });
  return true;
}
/** Teilnehmerliste: Sprechblase, durchgestrichen = darf keine Fragen stellen. Ein Klick verbietet oder erlaubt es */
const qaToggle = (p, ctl) => h('button.btn.icon.qa-toggle' + (p.qaOff ? '.off' : ''), { type: 'button', title: p.qaOff ? 'Fragen wieder erlauben' : 'Fragen verbieten', 'aria-label': p.qaOff ? `${p.name}: Fragen wieder erlauben` : `${p.name}: Fragen verbieten`,
  onclick: () => ctl(p.qaOff ? 'qaAllow' : 'qaMute', { pid: p.id }) }, qaIcon());
/** Gesperrte unter der Fragenliste: ohne Namen (die Teilnehmerliste würde verraten, wer gefragt hat) und auf der Fernbedienung (hat keine Teilnehmerliste) */
function qaMutedBox(st, ctl) {
  return !st.qaMuted?.length ? null : h('div.qa-muted-box', h('small', icon('mute'), ' Fragen verboten'),
    st.qaMuted.map((m) => h('div.qa-muted-row', h('span', m.name || 'Ohne Namen'), h('button.btn.small', { type: 'button', title: 'Fragen wieder erlauben', onclick: () => ctl('qaAllow', { id: m.id }) }, icon('unlock'), ' Erlauben'))));
}
function switchEl(checked, onChange) {
  const input = h('input', { type: 'checkbox', checked });
  input.addEventListener('change', () => onChange(input.checked));
  return h('span.switch', input, h('i'));
}

/** Lernlandkarten ohne Feature-Paket: nicht wählbar, dieser Hinweis steht daneben */
const MAPS_MISSING = 'Nur mit dem Feature-Paket „Lernlandkarten“. Admins installieren es unter Verwaltung → Update.';
const MAP_NAMES = [['schlicht', 'Schlicht'], ['dorf', 'Dorf'], ['wald', 'Wald'], ['wueste', 'Wüste'], ['dschungel', 'Dschungel']];
/** Darstellung der Gliederungsfolie: Liste oder Lernlandkarte, dazu die Landschaft im Design der Präsentation. set(Landschaft oder '') */
function agendaLook(cur, { theme, design }, set) {
  const box = h('div.field.ag-look', { 'data-tour': 'outline.look' });
  const draw = () => {
    const pick = (v) => { cur = v; set(v); draw(); }, on = LearnMaps.on && !!cur;
    const bar = seg([['list', [icon('list'), ' Liste']], ['map', [icon('map'), ' Lernlandkarte']]], on ? 'map' : 'list', (k) => pick(k === 'map' ? cur || 'schlicht' : ''));
    if (!LearnMaps.on) bar.querySelectorAll('button')[1].disabled = true;
    box.replaceChildren(h('span', 'Darstellung'), bar, ...(on ? [h('div.map-pick', { role: 'group', 'aria-label': 'Landschaft' }, MAP_NAMES.map(([k, name]) => {
      const pic = h('div.stage', h(`div.gm-bg.${k}-nah`));
      applyAccent(pic, theme, design || null);
      if (k === 'schlicht') { const style = pic.dataset.design || ''; PlainMaps.paint(pic.firstChild, style, MapRoutes.route(style, k, 5)); }
      return h('button' + (cur === k ? '.on' : ''), { type: 'button', 'aria-pressed': String(cur === k), onclick: () => pick(k) }, h('span', pic), h('b', name));
    }))] : LearnMaps.on ? [] : [h('small.muted', MAPS_MISSING)]));
  };
  draw();
  return box;
}

/** Einstellungen für eine Inhaltsfolie mit Hintergrundbild. */
function backgroundControls(q, onChange) {
  const overlay = { enabled: false, color: 'black', opacity: 35, blur: 6, ...q.bgOverlay };
  const save = (typing = false) => { q.bgOverlay = { ...overlay }; onChange(typing); };
  function slider(label, key, max, unit) {
    const value = h('output', overlay[key] + unit);
    const input = h('input', { type: 'range', min: 0, max, value: overlay[key], 'aria-label': label });
    input.oninput = () => {
      overlay[key] = input.valueAsNumber;
      value.textContent = overlay[key] + unit;
      save(true);
    };
    return h('label.bg-slider', h('span', label), value, input);
  }
  const settings = h('div.bg-overlay-controls', { hidden: !overlay.enabled },
    h('div.bg-look', h('span', 'Farbe'), seg([['white', 'Weiß'], ['black', 'Schwarz']], overlay.color,
      (color) => { overlay.color = color; save(); })),
    slider('Deckkraft', 'opacity', 100, ' %'), slider('Unschärfe', 'blur', 24, ''));
  return h('div.bg-options',
    h('div.bg-look', h('span', 'Textkästen'),
      seg([['light', [icon('sun'), ' Hell']], ['dark', [icon('moon'), ' Dunkel']]], q.bgStyle === 'dark' ? 'dark' : 'light',
        (k) => { if (k === 'dark') q.bgStyle = 'dark'; else delete q.bgStyle; onChange(false); })),
    h('label.toggle-row', h('span', h('b', 'Overlay'), h('small', 'Hintergrund tönen und weichzeichnen')),
      switchEl(overlay.enabled, (enabled) => { overlay.enabled = enabled; settings.hidden = !enabled; save(); })),
    settings);
}

// ===================================================== Anmeldung
function authView(mode = 'login', note = '', invite = '', resetToken = '') {
  platformLogo(false);
  let m = invite ? 'register' : resetToken ? 'reset' : mode;
  let mailOn = false; // E-Mail-Versand eingerichtet → Einladung ohne Passwort, „Passwort vergessen“ per Link
  let prefillEmail = '';
  let ticket = null, codeTo = '', codeApp = false; // zweiter Schritt: Code per E-Mail oder aus der Authenticator-App
  let invInfo = null; // wohin führt die Einladung? { kind: 'org' | 'general', name }
  if (invite) api('/api/invite-info', { body: { code: invite } }).then((r) => { if (Lang.follow(r.lang)) return; invInfo = r; if (m === 'register' || m === 'login') draw(); }).catch(() => {});
  const invText = () => (invInfo && invInfo.kind === 'org' ? `✓ Einladung in „${invInfo.name}“ – der Registrierungscode ist schon eingetragen.`
    : '✓ Einladung ‹deiner Schule› – der Registrierungscode ist schon eingetragen.');
  const noteEl = h('p.auth-note', note || '');
  if (!note) noteEl.hidden = true;
  const say = (t) => { noteEl.textContent = t; noteEl.hidden = !t; };
  const err = h('div.error-msg', { role: 'alert' });
  const form = h('form', { novalidate: true });
  const heading = h('h1', '');
  const sub = h('p.auth-sub');
  const tabs = h('div.tabs', { role: 'tablist' },
    h('button', { type: 'button', role: 'tab', onclick: () => { m = 'login'; say(''); draw(); } }, 'Anmelden'),
    h('button', { type: 'button', role: 'tab', onclick: () => { m = 'register'; say(''); draw(); } }, 'Registrieren'));
  const field = (label, attrs) => h('label.field', h('span', label), h('input', attrs));
  const rememberBox = () => h('label.remember',
    h('input', { type: 'checkbox', name: 'remember', checked: false }),
    h('span', h('b', 'Dieses Gerät merken'), h('small', '365 Tage angemeldet bleiben, ohne Anmeldecode. Nicht auf gemeinsam genutzten Geräten.',
      window.lessonStore ? ' Präsentationen werden auch ohne Häkchen lokal gespeichert. Beim Abmelden kannst du sie behalten oder löschen.' : '')));
  const link = (label, fn) => h('button.linkish', { type: 'button', onclick: fn }, label);
  const TITLES = { login: 'Willkommen zurück', register: 'Konto erstellen', code: 'Code aus der E-Mail', forgot: 'Passwort vergessen?', reset: 'Neues Passwort' };
  function draw() {
    heading.textContent = m === 'code' && codeApp ? 'Code aus der App' : TITLES[m];
    tabs.hidden = !(m === 'login' || m === 'register');
    tabs.children[0].classList.toggle('on', m === 'login');
    tabs.children[1].classList.toggle('on', m === 'register');
    err.textContent = '';
    sub.hidden = true;
    const submit = (label) => h('button.btn.primary.big.block', { type: 'submit' }, label);
    if (m === 'code' && codeApp) {
      sub.hidden = false;
      sub.textContent = 'Öffne deine Authenticator-App und gib den 6-stelligen Code für QuizE ein. Handy nicht dabei? Dann nimm einen deiner Notfall-Codes.';
      form.replaceChildren(
        field('Code aus der App oder Notfall-Code', { name: 'code', autocomplete: 'one-time-code', maxlength: 12, required: true, class: 'code-input wide', placeholder: '123456', spellcheck: false, autocapitalize: 'off' }),
        err, submit('Bestätigen'),
        h('div.auth-links', link([icon('arrowLeft'), ' Zurück'], () => { ticket = null; m = 'login'; say(''); draw(); })));
    } else if (m === 'code') {
      sub.hidden = false;
      sub.textContent = `Wir haben dir einen 6-stelligen Code an ${codeTo} geschickt. Er gilt 10 Minuten.`;
      form.replaceChildren(
        field('Code', { name: 'code', inputmode: 'numeric', autocomplete: 'one-time-code', maxlength: 7, required: true, class: 'code-input', placeholder: '123456' }),
        err, submit('Bestätigen'),
        h('div.auth-links', link('Neuen Code senden', resend), link([icon('arrowLeft'), ' Zurück'], () => { ticket = null; m = 'login'; say(''); draw(); })));
    } else if (m === 'forgot') {
      sub.hidden = false;
      sub.textContent = mailOn ? 'Gib deine E-Mail-Adresse ein – oder deine zweite E-Mail-Adresse, falls du an die erste nicht mehr herankommst. Du bekommst einen Link, mit dem du ein neues Passwort festlegst.'
        : '‹An deiner Schule› ist der E-Mail-Versand nicht eingerichtet. Bitte wende dich an die Admin von QuizE – sie kann dir ein neues Passwort geben.';
      form.replaceChildren(
        mailOn ? field('E-Mail', { name: 'email', type: 'email', autocomplete: 'email', required: true, value: prefillEmail }) : null,
        err, mailOn ? submit('Link senden') : null,
        h('div.auth-links', link([icon('arrowLeft'), ' Zur Anmeldung'], () => { m = 'login'; say(''); draw(); })));
    } else if (m === 'reset') {
      form.replaceChildren(
        field('Neues Passwort', { name: 'password', type: 'password', autocomplete: 'new-password', required: true, minlength: 8, placeholder: 'mind. 8 Zeichen' }),
        field('Neues Passwort wiederholen', { name: 'repeat', type: 'password', autocomplete: 'new-password', required: true }),
        rememberBox(), err, submit('Passwort speichern & anmelden'));
    } else {
      const inv = m === 'register' && invite;
      const noPw = inv && mailOn;
      form.replaceChildren(
        inv ? h('p.invite-ok', invText()) : null,
        m === 'login' && invite && invInfo && invInfo.kind === 'org' ? h('p.invite-ok', `Schon ein Konto? Nach dem Anmelden kannst du „${invInfo.name}“ beitreten.`) : null,
        m === 'register' ? h('div.name-row',
          field('Vorname', { name: 'firstName', autocomplete: 'given-name', required: true, maxlength: 40 }),
          field('Nachname', { name: 'lastName', autocomplete: 'family-name', required: true, maxlength: 40 })) : null,
        field('E-Mail', { name: 'email', type: 'email', autocomplete: 'email', required: true, value: prefillEmail }),
        noPw ? null : field('Passwort', { name: 'password', type: 'password', autocomplete: m === 'login' ? 'current-password' : 'new-password', required: true, minlength: 8, placeholder: m === 'register' ? 'mind. 8 Zeichen' : '' }),
        m !== 'register' ? null : inv ? h('input', { type: 'hidden', name: 'code', value: invite })
          : field('Registrierungscode der ‹Schule›', { name: 'code', autocomplete: 'off', required: true, style: { textTransform: 'uppercase' } }),
        noPw ? h('p.muted', { style: { margin: '0 0 14px', fontSize: '.9rem' } }, 'Dein Passwort bekommst du per E-Mail. Ändern kannst du es später unter „Mein Konto“.') : rememberBox(),
        m === 'register' ? h('label.remember.terms', h('input', { type: 'checkbox', name: 'terms', required: true }),
          h('span', h('span.terms-line', 'Ich akzeptiere die ', h('a', { href: QZ.url('/nutzungsbedingungen'), target: '_blank', rel: 'noopener' }, 'Nutzungsbedingungen'), '.'))) : null,
        err,
        submit(m === 'login' ? 'Anmelden' : noPw ? 'Konto anlegen' : 'Konto erstellen'),
        m === 'login' ? Passkey.loginButton({ remember: () => !!form.querySelector('input[name=remember]:checked'), onError: (t) => { err.textContent = t; }, onDone: () => loggedIn(true) }) : null,
        m === 'login' ? h('div.auth-links', link('Passwort vergessen?', () => { prefillEmail = form.email ? form.email.value.trim() : ''; m = 'forgot'; say(''); draw(); })) : null,
      );
    }
    const first = [...form.querySelectorAll('input:not([type=hidden]):not([type=checkbox])')].find((x) => !x.value);
    first && first.focus();
  }
  async function resend() {
    err.textContent = '';
    try { await api('/api/login/resend', { body: { ticket } }); say('✓ Neuer Code ist unterwegs.'); }
    catch (er) {
      if (er.status === 410) { ticket = null; m = 'login'; draw(); }
      err.textContent = er.message;
    }
  }
  const loggedIn = async (viaPasskey = false) => {
    user = await api('/api/me');
    await Splash.cover(); // Logo, bis die nächste Ansicht vollständig ist
    route();
    if (!viaPasskey) Splash.then(() => setTimeout(() => { if (user && !$('.modal-bg')) Passkey.offer(); }, 600));
  };
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = form.querySelector('button[type=submit]');
    const d = Object.fromEntries(new FormData(form));
    d.remember = !!form.querySelector('input[name=remember]:checked');
    if (m === 'register') {
      d.terms = form.terms.checked;
      if (!d.terms) { err.textContent = 'Bitte akzeptiere die Nutzungsbedingungen.'; form.terms.focus(); return; }
    }
    if (m === 'reset') {
      if ((d.password || '').length < 8) { err.textContent = 'Das neue Passwort muss mindestens 8 Zeichen haben.'; return; }
      if (d.password !== d.repeat) { err.textContent = 'Die beiden Passwörter sind verschieden.'; return; }
    }
    btn.disabled = true;
    try {
      if (m === 'code') {
        const r = await api('/api/login/code', { body: { ticket, code: d.code } });
        if (r.backupLeft != null) toast(r.backupLeft ? `Notfall-Code verbraucht – noch ${r.backupLeft} übrig.` : 'Das war dein letzter Notfall-Code. Erzeuge unter „Mein Konto“ neue.', r.backupLeft > 2 ? 'ok' : 'error');
        return await loggedIn();
      }
      if (m === 'forgot') {
        await api('/api/password/forgot', { body: { email: d.email } });
        prefillEmail = d.email; m = 'login';
        say(`✓ Falls es ein Konto mit ${d.email} gibt, ist ein Link unterwegs (30 Minuten gültig, auch im Spam-Ordner nachsehen).`);
        draw();
        return;
      }
      if (m === 'reset') {
        const r = await api('/api/password/reset', { body: { token: resetToken, password: d.password, remember: d.remember } });
        toast('Neues Passwort gespeichert. Alle anderen Geräte sind abgemeldet.', 'ok');
        if (r.passkeys) toast(`Dein Konto hat ${r.passkeys === 1 ? 'noch einen Passkey' : `noch ${r.passkeys} Passkeys`}. Kennst du einen davon nicht, entferne ihn unter „Mein Konto“.`);
        resetToken = '';
        if (r.code) { ticket = r.ticket; codeApp = true; m = 'code'; say(''); draw(); return; } // Authenticator-App: noch der Code
        return await loggedIn();
      }
      const r = await api(m === 'login' ? '/api/login' : '/api/register', { body: d });
      if (r.mailed) {
        // Konto angelegt, Passwort ist per E-Mail unterwegs → weiter mit der Anmeldung
        m = 'login'; prefillEmail = r.email; invite = '';
        say(`✓ Konto angelegt. Dein Passwort ist per E-Mail an ${r.email} unterwegs (auch im Spam-Ordner nachsehen).`);
        history.replaceState(null, '', '/teacher');
        draw();
        return;
      }
      if (r.code) { ticket = r.ticket; codeTo = r.to || ''; codeApp = !!r.app; m = 'code'; say(''); draw(); return; }
      return await loggedIn();
    } catch (er) {
      if (m === 'code' && er.status === 410) { ticket = null; m = 'login'; draw(); }
      else if (m === 'reset' && er.status === 410) { resetToken = ''; m = 'forgot'; draw(); }
      err.textContent = er.message;
      form.classList.remove('shake'); void form.offsetWidth; form.classList.add('shake');
      btn.disabled = false;
    }
  });
  view(themeButton('button.btn.ghost.theme-corner'), h('div.auth-wrap', h('div.card.auth-card.screen-in',
    logo(), window.lessonStore ? h('p.muted', QZ.host) : null, entrySwitch('login'), heading, sub, noteEl, tabs, form,
    window.lessonStore ? h('button.btn.ghost.block', { type: 'button', onclick: () => appNotify('close') }, icon('home'), ' Zur App-Startseite') : null,
    h('p', { style: { margin: '18px 0 0', fontSize: '.9rem', textAlign: 'center' } }, h('a', { href: QZ.url('/datenschutz') }, 'Datenschutz'), ' · ', h('a', { href: QZ.url('/impressum') }, 'Impressum'), ' · ', h('a', { href: QZ.url('/nutzungsbedingungen') }, 'Nutzungsbedingungen'), ' · ', h('a', { href: QZ.url('/licenses/index.html') }, 'Lizenz und Quellcode')),
  )), langPick());
  draw();
  Splash.arrive(Passkey.ready()); // der Passkey-Knopf kommt sonst nach und verschiebt die Karte
  api('/api/info').then((i) => { mailOn = !!i.mail; if ((m === 'register' && invite) || m === 'forgot') draw(); }).catch(() => {});
}


function sampleResults(q) {
  const seqN = [12, 19, 7, 4, 9, 6, 3, 5];
  if (q.type === 'choice' || q.type === 'quiz') return { answered: 25, counts: q.options.map((_, i) => seqN[i % seqN.length]) };
  if (q.type === 'scale' && q.statements) {
    // Beispiel je Aussage: Gipfel an verschiedenen Stellen
    const n = q.max - q.min + 1, peaks = [0.72, 0.5, 0.25, 0.5, 0.85, 0.4, 0.6, 0.3];
    const rows = q.statements.map((_, k) => {
      const counts = Array.from({ length: n }, (_, i) => Math.round(9 * Math.exp(-((i - (n - 1) * peaks[k % peaks.length]) ** 2) / Math.max(1, n / 2.2))) + 1);
      const tot = counts.reduce((a, b) => a + b, 0);
      return { counts, n: tot, avg: counts.reduce((a, c, i) => a + c * (q.min + i), 0) / tot };
    });
    return { answered: Math.max(...rows.map((r) => r.n)), rows };
  }
  if (q.type === 'scale') {
    const n = q.max - q.min + 1;
    const counts = Array.from({ length: n }, (_, i) => Math.round(9 * Math.exp(-((i - (n - 1) * 0.62) ** 2) / Math.max(1, n / 2.2))) + 1);
    const tot = counts.reduce((a, b) => a + b, 0);
    return { answered: tot, counts, avg: counts.reduce((a, c, i) => a + c * (q.min + i), 0) / tot };
  }
  if (q.type === 'wordcloud') return { answered: 20, words: ['Beispiel', 'Ideen', 'Antworten', 'Wortwolke', 'Begriffe', 'Gruppe', 'Meinung', 'Thema'].map((w, i) => ({ w, n: 8 - i })) };
  if (q.type === 'open') return { answered: 3, entries: [{ t: 'Eine Beispielantwort', k: 'a' }, { t: 'Kurze Antwort', k: 'b' }, { t: 'Noch eine etwas längere Antwort, damit man sieht, wie es aussieht', k: 'c' }] };
  if (q.type === 'match' || q.type === 'group') return { answered: 24, right: 11, hits: q.options.map((_, i) => [21, 15, 18, 12][i % 4]) };
  if (q.type === 'ranking') return { answered: 10, points: q.options.map((_, i) => (q.options.length - i) * 7), ...(isScored(q) ? { right: 4, hits: q.options.map((_, i) => [9, 6, 7, 4][i % 4]) } : {}) };
  if (q.type === 'gap') { const n = gapParse(q.text).words.length; return { answered: 24, right: 11, gaps: Array.from({ length: n }, (_, g) => [21, 15, 18, 12][g % 4]) }; }
  if (q.type === 'estimate') {
    const bins = Array.from({ length: 20 }, (_, i) => Math.max(0, Math.round(7 * Math.exp(-((i - 11) ** 2) / 10)) + (i % 5 === 0 ? 1 : 0)));
    const span = q.max - q.min;
    return { answered: bins.reduce((a, b) => a + b, 0), bins, avg: q.min + span * 0.56, median: q.min + span * 0.55 };
  }
  return { answered: 0 };
}
function emptyResults(q) {
  if (q.type === 'match' || q.type === 'group') return { answered: 0, right: 0, hits: q.options.map(() => 0) };
  if (q.options && q.type !== 'ranking') return { answered: 0, counts: q.options.map(() => 0) };
  if (q.type === 'scale' && q.statements) return { answered: 0, rows: q.statements.map(() => ({ counts: Array.from({ length: q.max - q.min + 1 }, () => 0), avg: null, n: 0 })) };
  if (q.type === 'scale') return { answered: 0, counts: Array.from({ length: q.max - q.min + 1 }, () => 0), avg: null };
  if (q.type === 'ranking') return { answered: 0, points: q.options.map(() => 0) };
  if (q.type === 'estimate') return { answered: 0, bins: Array.from({ length: 20 }, () => 0), avg: null, median: null };
  if (q.type === 'gap') return { answered: 0, right: 0, gaps: gapParse(q.text).words.map(() => 0) };
  if (q.type === 'wordcloud') return { answered: 0, words: [] };
  if (q.type === 'open') return { answered: 0, entries: [] };
  return { answered: 0 };
}
/**
 * Nur den neuesten Stand übernehmen. Größenänderungen verwenden bis dahin
 * die sichtbare Liste, damit sie keinen vorzeitigen Wechsel auslösen.
 */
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
function waitHint(t) { return h('div.p-empty', h('div', t, h('div.pulse-dots', h('i'), h('i'), h('i')))); }

function miniIntro(key, teams, actions) {
  const game = MiniDemo.info(key);
  return h('div.mg-intro', MiniDemo.movie(key), h('div.mg-copy',
    h('b', game.rule), teams ? h('small', game.team) : null, actions));
}
async function startMini(ctl, q, teams) {
  const r = await ctl('miniStart', { qid: q.id, game: q.mini, ...(teams ? { teams } : {}) });
  if (r?.skipped) toast('Noch niemand verbunden. Das Spiel wurde übersprungen.');
}
function miniBreakView(q, st, ctl) {
  const pick = st.miniBreak === 'pick';
  const choose = game => ctl('miniPick', { qid: q.id, game });
  // Team gegen Team ohne Quizteams: Zahl der Teams hier wählen
  const crews = !pick && ArcadeRules.isTeam(q.mini) && !st.teams ? h('select', { 'aria-label': 'Anzahl der Teams' },
    h('option', { value: '0' }, 'Teams nach Gruppengröße'), [2, 3, 4].map(n => h('option', { value: String(n) }, n + ' Teams auslosen'))) : null;
  const actions = h('div.mg-actions', crews,
    st.miniBreak === 'chosen' ? h('button.btn', { onclick: () => ctl('miniBack', { qid: q.id }) }, 'Andere Wahl') : null,
    h('button.btn.primary', { onclick: () => startMini(ctl, q, Number(crews?.value)) }, 'Spiel starten · ' + (q.time ? q.time + ' s' : MiniDemo.length(q.mini))));
  return h('div.mg-break', h('h1.p-title.q-box', pick ? 'Welches Spiel kommt jetzt?' : q.title),
    pick ? MiniDemo.buttons(choose, true, miniOptions(st)) : miniIntro(q.mini, st.teams, actions));
}

/** Spiele, aus denen der Host wählt: vier ausgeloste, bei älteren Session-Servern alle */
const miniOptions = (st) => st.miniOptions || MiniDemo.keys(!!st.coop);
/** Ziffer 1–9, 0 → eines der ersten zehn Spiele, wenn der Host ein Minispiel auswählt */
const miniKey = (st, k) => (st.miniBreak === 'pick' && !st.leaderboard && /^[0-9]$/.test(k) ? miniOptions(st)[(Number(k) + 9) % 10] : null);
function miniViz(q) {
  const el = h('div.mg-stage');
  if (q.miniPending) {
    el.append(h('b', icon('dices'), q.miniPending === 'vote' ? ' Spielwahl durch die Gruppe' : ' Spielauswahl durch den Host'));
    return { el, update() {} };
  }
  const progress = h('small');
  let intro;
  const panel = (title, rows) => h('div.mg-ranking', h('b', title),
    rows.slice(0, 6).map(r => h('div', h('b', String(r.rank) + '.'), h('span', r.team == null ? r.name : 'Team ' + TEAMS[r.team].name),
      h('strong', r.ms.toLocaleString('de-DE', { maximumFractionDigits: 2 }) + ' ms'))));
  return { el, update(res, st) {
    const closed = !st.preview && (st.mode === 'self' ? st.showResults : st.phase === 'closed');
    if (closed && res.race?.players.length) {
      el.replaceChildren(h('div.mg-boards', panel('Gesamtzeit · 3 Runden', res.race.players),
        res.race.teams.length ? panel('Teamdurchschnitt', res.race.teams) : null));
    } else if (closed) {
      el.replaceChildren(h('b', q.mini === 'sprint' ? 'Keine gültige Zeit' : (res.right || 0) + ' von ' + res.answered + ' haben das Rätsel gelöst.'));
    } else {
      if (!intro) intro = miniIntro(q.mini, st.teams, progress);
      if (el.firstChild !== intro) el.replaceChildren(intro);
      progress.textContent = st.preview ? 'In der Handyvorschau ausprobieren' : (res.answered || 0) + ' abgegeben';
    }
  }};
}

/** Ergebnis-Darstellung für eine Frage. ctx.ctl = Steuerung (Moderation), ctx.live = echte Sitzung */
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

/**
 * Lückentext am Beamer: der Satz mit nummerierten Lücken, darunter die Wortleiste (gleiche Reihenfolge wie auf den
 * Handys). Beim Auflösen fliegen die Wörter nacheinander in ihre Lücken; je Lücke steht dann, wie viele richtig lagen.
 */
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

/** Werte für die Skala der Schätzfrage: Anfang, Ende und runde Schritte dazwischen (1, 2, 2,5, 5 × 10ⁿ; 2–5 Abschnitte) */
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
/** Schätzfrage: Verteilung auf dem Zahlenstrahl, Ø und Median; nach der Auflösung die richtige Zahl */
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

/** Enden einer Skala (Zahl + Beschriftung) links bzw. rechts */
const scaleSide = (q, i) => h('div.sr-side' + (i ? '.r' : ''), h('b', String(i ? q.max : q.min)), q.labels[i] ? rich('span', q.labels[i]) : null);
/** Durchschnitt im Kreis setzen (mit Hochzählen, in der Vorschau sofort) */
function scaleDot(dot, avg, hidden, preview) {
  dot.classList.toggle('off', avg == null || hidden);
  if (avg == null || hidden) { dot.textContent = hidden ? '?' : '–'; dot.dataset.v = '0'; return; }
  if (preview) dot.textContent = avg.toFixed(1).replace('.', DEC).replace(DEC + '0', '');
  else countUp(dot, avg, { dec: 1 });
}

function scaleRowsViz(q, ctx) {
  const span = q.max - q.min || 1, n = q.statements.length;
  // Schrift je nach Zahl der Aussagen: wenige groß, viele kleiner (alles bleibt auf einer Folie)
  const fs = [6, 5.6, 4.6, 3.6, 3, 2.6][Math.min(5, n - 1)];
  const rows = q.statements.map((s, k) => {
    const columns = Array.from({ length: span + 1 }, () => h('div.sr-column'));
    const fill = h('div.sr-fill');
    const dot = h('div.sr-dot', '–');
    const row = h('div.sr-row', { style: { '--c': OPTION_COLORS[k % OPTION_COLORS.length] } },
      rich('div.sr-text', s || `Aussage ${k + 1}`),
      h('div.sr-columns', columns), h('div.sr-bar', fill, dot));
    return { row, columns, fill, dot };
  });
  const el = h('div.sr', { style: { '--n': span + 1, '--fs': `min(${(fs * 0.75).toFixed(2)}cqw, ${fs}cqh)` } },
    scaleSide(q, 0), h('div.sr-rows', rows.map((r) => r.row)), scaleSide(q, 1));
  return {
    el,
    waitEl: null,
    update(res, st) {
      const hidden = !st.showResults;
      el.classList.toggle('hidden-results', hidden);
      rows.forEach((r, k) => {
        const row = (res.rows || [])[k] || { counts: [], avg: null };
        const has = !hidden && row.avg != null;
        const counts = has ? row.counts : [];
        const peak = Math.max(1, ...counts);
        r.columns.forEach((column, i) => {
          const count = counts[i] || 0;
          column.style.height = (100 * count / peak) + '%';
          column.classList.toggle('top', count === peak);
        });
        const pos = has ? ((row.avg - q.min) / span) * 100 : 0;
        r.fill.style.width = `${pos}%`;
        r.dot.style.left = `${pos}%`;
        scaleDot(r.dot, has ? row.avg : null, hidden, st.preview);
        r.dot.title = has ? `Ø ${row.avg.toFixed(2).replace('.', DEC)}` : '';
      });
    },
  };
}

/** Einzelne Skala mit Durchschnittslinie und Säulen je Wert. */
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

/**
 * Säulen: passt das längste Wort einer Beschriftung nicht in die Säulenbreite, wird die Schrift aller
 * Beschriftungen so weit verkleinert (--lf, über zoom), dass kein Wort mitten durchbricht (min. 55 %).
 * Die richtige Antwort beim Auflösen eines Quiz ist größer: passt ihr längstes Wort nicht, wird zuerst ihre Säule
 * breiter (die übrigen schmaler, höchstens 1,8 : 0,6), erst danach ihre Schrift kleiner (--lfc, min. 70 %).
 */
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

/** Waagerechte Balken: passen alle Zeilen nicht in die Höhe, wird die Schrift (und damit die Balken) verkleinert (--hs, min. 55 %). */
/** Ranking: Zeilen verkleinern, bis alle in die Fläche passen (zweizeiliger Titel, Rahmen des Designs) */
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
/** Zeilen an ihren Platz schieben (order = Optionen von oben nach unten); mehrzeilige sind höher als andere */
function placeRank(el, rows, order) {
  const gap = parseFloat(getComputedStyle(el).rowGap) || 0;
  const tops = rows.map((x) => x.r.offsetTop), heights = rows.map((x) => x.r.offsetHeight);
  let y = Math.min(...tops);
  for (const opt of order) {
    rows[opt].r.style.transform = Math.abs(y - tops[opt]) < 1 ? '' : `translateY(${y - tops[opt]}px)`;
    y += heights[opt] + gap;
  }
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

/** Auflösen am Beamer: erst wachsen die Balken, nach REVEAL_HOLD Millisekunden leuchtet die Lösung auf.
 *  Liefert je Stand, ob noch gewartet wird; again() zeichnet danach neu. Neu geladene und Vorschau-Ansichten zeigen sofort alles. */
const REVEAL_HOLD = 850;
const holdsReveal = (q) => ['quiz', 'estimate'].includes(q.type) && !lessMotion();
function revealHold(q, ctx, again) {
  let seen = false, done = false, timer = 0;
  return (st) => {
    if (st.phase !== 'closed') { clearTimeout(timer); timer = 0; seen = !st.preview; done = false; return false; }
    if (done || !seen || st.preview || !ctx.live || !holdsReveal(q)) return false;
    if (!timer) timer = setTimeout(() => { timer = 0; done = true; again(); }, REVEAL_HOLD);
    return true;
  };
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

/** Platzhalter für Videos (Vorschaubilder, Referentenansicht – lädt das Video nicht) */
function videoPlaceholder(q, { placeholder } = {}) {
  const range = `${fmtTime(q.start || 0)}${q.end ? ' – ' + fmtTime(q.end) : ''}`;
  return h('div.video-ph',
    h('div.vp-icon', icon('play')),
    plain(q.title).trim() ? rich('div.vp-title', q.title) : (placeholder ? h('div.vp-title', 'Video-Quiz') : null),
    h('div.vp-sub', q.video ? `${videoName(q.video)} · ${range}` : (placeholder ? 'Video-Link einfügen' : 'Video')));
}

const imgRatio = new Map(); // Bild-URL → Seitenverhältnis (bekannt nach dem ersten Laden)
/** Gemeinsamer Nachweis von Fragebild und Antwortbildern („ / “ getrennt), aufgeteilt: { image, options } – oder null */
function splitCredit(q) {
  const imgs = q.optionImages || [], n = imgs.filter(Boolean).length + (q.image ? 1 : 0);
  if (!n || !(q.credit || q.creditTitle)) return null;
  const cut = (v) => { const p = String(v || '').split(' / ').map((x) => x.trim()); return !v ? Array(n).fill('') : p.length === n ? p : null; };
  const c = cut(q.credit), t = cut(q.creditTitle);
  if (!c || !t) return null;
  const list = c.map((credit, i) => ({ title: t[i], credit })), image = q.image ? list.shift() : null;
  return { image, options: imgs.map((x) => (x ? list.shift() : null)) };
}
/** Quellen beim Präsentieren: Bilder und eigene Einträge. Der Titel eines Bilds kann die Lösung verraten, bei Quizfragen kommt er erst nach der Auflösung dazu */
function liveSources(st) {
  const done = (i) => st.phase === 'ended' || i < st.index || (i === st.index && st.phase === 'closed');
  const qs = (st.questions || []).map((q, i) => (!isScored(q) || done(i) ? q : { ...q, creditTitle: '', ...(q.optionCredits ? { optionCredits: q.optionCredits.map((x) => (x ? { credit: x.credit } : null)) } : {}) }));
  return (st.sourceList || [...imageSources(qs), ...(st.sources || [])]).map((x, i) => ({ n: i + 1, ...x }));
}
/** Inhalt der Bühne für eine Folie/Frage */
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
/** Statische Bühne (Vorschau, Miniatur) */
const mmssOf = (sec) => `${String(Math.floor(sec / 60)).padStart(2, '0')}:${String(sec % 60).padStart(2, '0')}`;
/** vorbereiteter Timer einer Folie, wie er beim Präsentieren oben rechts bereitsteht (Vorschau im Editor) */
const presetTimerBadge = (sec) => h('div.tool-timer.idle.static', { title: `Timer ${mmssOf(sec)} – startet beim Präsentieren per Klick` },
  h('span.tt-face', h('i.tt-ring', { style: { '--p': '1' } }), h('span.tt-num', mmssOf(sec)), h('span.tt-play', icon('play'))));
/** Speichergröße lesbar: 340 KB, 12 MB, 1,5 GB */
const fmtBytes = (b) => (b >= 1073741824 ? `${String(+(b / 1073741824).toFixed(1)).replace('.', DEC)} GB` : b >= 1048576 ? `${Math.round(b / 1048576)} MB` : `${Math.max(b ? 1 : 0, Math.round(b / 1024))} KB`);
/** Hinweis beim Teilen: Geteiltes verschwindet mit dem Ende der Sitzung */
const hoEndNote = (mat = false) => h('p.ho-end', icon('timer'), h('span', mat
  ? 'Beim Beenden der Sitzung verschwindet das Geteilte von den Handys. Dein Material bleibt in der Präsentation.'
  : 'Dateien werden nur durchgereicht: Sie liegen nicht auf der Festplatte des Servers, sondern nur im Arbeitsspeicher dieser Sitzung – beim Beenden sind sie weg.'));
/** Darf dieses Konto Dateien hochladen (Material, Teilen)? Admin kann es sperren – dann gehen nur Links */
const filesOn = (st) => (st && st.files != null ? st.files : !(user && user.files === false));
const filesOffNote = () => (window.LocalWork ? h('p.muted', 'Dateien gehen nur mit einem Konto, Links kannst du immer hinzufügen.') : h('p.ho-end.files-off', icon('lock'), h('span', 'Das Hochladen von Dateien ist ausgeschaltet (Einstellung der Admin) – du kannst Links teilen.')));
/** Dateitypen zum Teilen und als Material */
const HO_ACCEPT = '.pdf,.png,.jpg,.jpeg,.gif,.webp,.txt,.csv,.rtf,.zip,.ggb,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.odt,.ods,.odp,.mp3,.m4a,.mp4';
/** Material einer Präsentation (PDFs, Links, Dokumente): Farbe und Art je Dateityp */
const MAT_KINDS = [
  [['pdf'], 'PDF-Dokument', '#d93a3f'], [['doc', 'docx', 'odt', 'rtf'], 'Textdokument', '#2f6fde'], [['txt'], 'Text', '#5b6b82'],
  [['xls', 'xlsx', 'ods', 'csv'], 'Tabelle', '#1f9d55'], [['ppt', 'pptx', 'odp'], 'Präsentation', '#e0702a'],
  [['png', 'jpg', 'jpeg', 'gif', 'webp'], 'Bild', '#8b5cf6'], [['mp3', 'm4a'], 'Audio', '#db2777'], [['mp4'], 'Video', '#db2777'],
  [['zip'], 'ZIP-Archiv', '#64748b'], [['ggb'], 'GeoGebra', '#64748b']];
const matKind = (x) => (x.kind === 'link' ? ['Link', '#0e9488'] : (([, n, c]) => [n, c])(MAT_KINDS.find(([e]) => e.includes(x.ext)) || [0, 'Datei', '#64748b']));
const matUrl = (x) => (x.kind === 'link' ? x.url : QZ.url(`/api/material/${x.file}?name=${encodeURIComponent(x.name || '')}`));
const matMeta = (x) => (x.kind === 'link' ? x.url.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '').slice(0, 60) : `${matKind(x)[0]} · ${x.ext.toUpperCase()} · ${fmtSize(x.size || 0)}`);
/** farbige Kachel mit Kürzel (PDF, DOCX …) bzw. Link-Symbol */
const matTile = (x, cls = '') => h('span.mat-tile' + cls, { style: { '--mc': matKind(x)[1] }, 'aria-hidden': 'true' },
  x.kind === 'link' ? icon('link') : h('b', x.ext.toUpperCase().slice(0, 4)));
/** eine Zeile der Material-Liste: Kachel, Titel + Art/Größe (öffnet), Knöpfe rechts */
const matRow = (x, { sub, actions = [], note, locked = false } = {}) => h('div.mat-row' + (locked ? '.locked' : ''),
  matTile(x),
  locked ? h('div.mat-main', { title: 'Gesperrt – das Hochladen und Teilen von Dateien ist ausgeschaltet (Einstellung der Admin)' },
    h('b', x.title), h('small', h('span.mat-lock', icon('lock'), ' Gesperrt'), ' · ', sub || matMeta(x)))
    : h('a.mat-main', { href: matUrl(x), target: '_blank', rel: 'noopener', title: 'Öffnen' }, h('b', x.title), h('small', sub || matMeta(x), note ? h('span.mat-note', note) : null)),
  h('div.mat-acts', actions));
/** Symbolknöpfe einer Folie zum direkten Teilen (vorne, nur für die Präsentierende) */
const matDock = (items, { shared = () => false, onShare, locked = () => false } = {}) => (items.length ? h('div.mat-dock', items.map((x) => {
  const done = shared(x);
  const lock = !done && locked(x);
  return h('button.mat-fab' + (done ? '.done' : '') + (lock ? '.locked' : ''), {
    type: 'button', style: { '--mc': matKind(x)[1] }, disabled: !onShare || lock,
    title: lock ? `„${x.title}“: Das Teilen von Dateien ist ausgeschaltet (Einstellung der Admin)`
      : (done ? `„${x.title}“ ist schon an alle geteilt` : `„${x.title}“ an alle teilen`) + ` (${matKind(x)[0]})`,
    'aria-label': `${x.title} an alle teilen`, onclick: onShare ? () => onShare(x) : null,
  }, x.kind === 'link' ? icon('link') : h('b', x.ext.toUpperCase().slice(0, 4)), h('i.mat-fab-st', icon(done ? 'check' : lock ? 'lock' : 'send')));
})) : null);
function staticStage(q, { theme, design, placeholder, results, animate, sections, thumbs } = {}) {
  const stage = h('div.stage');
  applyAccent(stage, theme, design || null, q.pinLight, q.bgLight, q.bgBlur); // immer: Folien erben nie die Plattformfarbe
  const inner = h('div.st-inner');
  const draw = (fn) => (thumbs ? Thumbs.use(stage, fn) : fn());
  const c = draw(() => {
    const x = stageContent(q, { placeholder, animate });
    inner.append(...x.nodes);
    stage.append(inner);
    return x;
  });
  if (sections) syncSecBadge(stage, inner, q, sections);
  if (c.viz) requestAnimationFrame(() => draw(() => c.viz.update(results || sampleResults(q), { phase: isScored(q) ? 'closed' : 'open', showResults: true, preview: true })));
  return stage;
}
/** Kleine Vorschaubilder für Übersicht und Folienliste: Große Fotos in vielen Miniaturen lassen das Scrollen ruckeln.
 *  Beim ersten Anzeigen rechnet der Browser jedes Bild einmal klein und legt es im Konto ab (/api/media-thumb), danach lädt
 *  er nur noch das kleine. Ohne Konto (Gruppen, „Auf dem Gerät“) gilt es bis zum Neuladen. Klappt etwas nicht: das Original. */
const Thumbs = (() => {
  const MAX = 640, KEEP = 60 * 1024, FRESH = 60e3;
  const ready = new Map(), loading = new Map(), bySrc = new Map(), queue = [];
  let busy = 0;
  const names = (q) => [...new Set([q.image, q.image2, q.bg, ...(q.optionImages || [])])].filter((x) => x && !String(x).startsWith('data:'));
  const load = (src, opts) => fetch(src, { signal: AbortSignal.timeout(20000), ...opts });
  function put(name, blob, w, h) {
    const src = URL.createObjectURL(blob), x = { src, w, h, tw: Math.max(1, Math.round(w * Math.min(1, MAX / Math.max(w, h)))), at: Date.now() };
    ready.set(name, x); bySrc.set(src, x);
    IMG_ASPECT.set(src, w / h); // Bildformat steht damit schon beim Zeichnen fest
  }
  const toBlob = (cv, type) => new Promise((r) => cv.toBlob(r, type, 0.8));
  /** blob = geladenes Bild; ohne: lokales Bild unter seiner blob:-Adresse (fetch darauf verbietet die Content-Security-Policy) */
  async function shrink(blob, local) {
    let img, url;
    try {
      if (!blob || blob.type === 'image/svg+xml') { // zugeschnittene Fotos stecken in einem SVG
        img = new Image(); img.src = local || (url = URL.createObjectURL(blob)); await img.decode();
      } else img = await createImageBitmap(blob); // entpackt neben der Oberfläche her
      const w = img.naturalWidth || img.width, h = img.naturalHeight || img.height, k = Math.min(1, MAX / Math.max(w, h));
      if (!w || !h) return null;
      if (k === 1 && !blob) return null;
      if (k === 1 && blob.size <= KEEP && blob.type !== 'image/svg+xml') return { blob, w, h };
      const cv = document.createElement('canvas');
      cv.width = Math.max(1, Math.round(w * k)); cv.height = Math.max(1, Math.round(h * k));
      const ctx = cv.getContext('2d');
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(img, 0, 0, cv.width, cv.height);
      let out = await toBlob(cv, 'image/webp');
      if (out?.type !== 'image/webp') out = await toBlob(cv, blob?.type === 'image/jpeg' ? 'image/jpeg' : 'image/png'); // Safari
      return out && { blob: out, w, h };
    } finally { img?.close?.(); if (url) URL.revokeObjectURL(url); }
  }
  async function fetchOne(name) {
    const local = globalThis.quizeImage?.(name), path = '/api/media-thumb/' + encodeURIComponent(name);
    const account = !local && !!user && !user.pupil && !window.LocalWork;
    if (account) {
      const r = await load(QZ.url(path), { credentials: 'same-origin' });
      const size = /^(\d+)x(\d+)$/.exec(r.headers.get('X-Image-Size') || '');
      if (r.status === 200 && size) return put(name, await r.blob(), +size[1], +size[2]);
      if (r.status === 410) return; // gesperrt: Platzhalter vom Server
    }
    if (local) { const t = await shrink(null, local); if (t) put(name, t.blob, t.w, t.h); return; }
    const r = await load(originalUrl(name));
    if (!r.ok) return;
    const blob = await r.blob();
    if (blob.type === 'image/svg+xml' && blob.size <= KEEP) return; // kleine Grafik: bleibt scharf und ist schnell gezeichnet
    const t = await shrink(blob);
    if (!t) return;
    put(name, t.blob, t.w, t.h);
    if (account) blobToDataUrl(t.blob).then((data) => api(path, { body: { data, w: t.w, h: t.h } })).catch(() => {}); // nächstes Mal wieder
  }
  function next() {
    while (busy < 3 && queue.length) { // wenige zugleich: Speichern und Bedienung gehen vor
      const { name, done } = queue.shift();
      busy++;
      fetchOne(name).catch(() => {}).then(() => { busy--; loading.delete(name); done(); next(); });
    }
  }
  const tried = new Set(); // ohne Vorschaubild (klein, gesperrt, Fehler): gleich das Original
  function get(name) {
    if (!loading.has(name)) loading.set(name, new Promise((done) => { queue.push({ name, done: () => { tried.add(name); done(); } }); next(); }));
    return loading.get(name);
  }
  /** inzwischen gesperrt? Dann ab dem nächsten Zeichnen der Platzhalter */
  function recheck(name, x) {
    if (Date.now() - x.at < FRESH || globalThis.quizeImage?.(name)) return;
    x.at = Date.now();
    load(originalUrl(name), { method: 'HEAD', cache: 'no-cache' }).then((r) => { if (r.status === 410) ready.delete(name); }, () => {});
  }
  return {
    /** null = alles da; sonst Promise, bis die Bilder der Folie bereit sind */
    wait(q) {
      const open = names(q).filter((n) => { const x = ready.get(n); if (x) recheck(n, x); return !x && !tried.has(n); });
      return open.length ? Promise.all(open.map(get)) : null;
    },
    /** fn zeichnet mit den kleinen Bildern. srcset meldet die Maße des Originals, sonst stünden Fotos kleiner auf der Folie. */
    use(stage, fn) {
      const before = mediaAs;
      mediaAs = (name) => ready.get(name)?.src;
      try { return fn(); } finally {
        mediaAs = before;
        for (const img of stage.querySelectorAll('img:not([srcset])')) {
          const x = bySrc.get(img.getAttribute('src'));
          if (x && x.tw < x.w) { img.sizes = x.w + 'px'; img.srcset = `${x.src} ${x.tw}w`; }
        }
      }
    },
    /** alle angeforderten Bilder fertig (Startanimation) */
    settled: () => Promise.all(loading.values()),
  };
})();
/** Miniatur einer Folie in Listen: wie miniStage, aber mit kleinen Vorschaubildern. Bis sie da sind, steht die leere Folie in ihren Farben. */
function thumbStage(q, options) {
  const opts = { ...options, thumbs: true }, wait = Thumbs.wait(q);
  if (!wait) return miniStage(q, opts);
  const frame = miniStage(null, opts);
  wait.then(() => frame.replaceWith(miniStage(q, opts)));
  return frame;
}
/** Fertige Miniaturen der Übersicht: Suche, Sortieren, Ordner- und Reiterwechsel oder der Weg zurück aus dem Editor setzen
 *  sie wieder ein, statt Folie und Bilder neu aufzubauen. Neu gezeichnet wird nur, was sich geändert hat. */
const coverKept = new Map(); // Präsentation → { sig, el }, zuletzt benutzte am Ende
function coverThumb(s) {
  const options = { theme: s.theme, design: s.design }, sig = JSON.stringify([user?.id, s.first, options]);
  const old = coverKept.get(s.id), waiting = Thumbs.wait(s.first); // prüft nebenbei, ob ein Bild gesperrt wurde
  coverKept.delete(s.id);
  const el = old && old.sig === sig && !waiting ? old.el : h('div.thumb', thumbStage(s.first, options));
  coverKept.set(s.id, { sig, el });
  if (coverKept.size > 120) coverKept.delete(coverKept.keys().next().value);
  return el;
}
/** WebViews erzwingen teils eine Mindestschriftgröße. Erst wie beim Präsentieren
 * umbrechen und Diagramme berechnen, dann die fertige Bühne verkleinern. */
function miniStage(q, options) {
  const stage = q ? staticStage(q, options) : h('div.stage');
  if (!q) applyAccent(stage, options.theme, options.design || null); // Bilder fehlen noch (thumbStage)
  if (!window.ResizeObserver) return stage;
  const frame = h('div.mini-viewport', { 'aria-hidden': 'true' }, stage);
  stage.style.width = '1280px';
  stage.style.height = '720px';
  new ResizeObserver(([entry]) => {
    const { width, height } = entry.contentRect;
    if (width && height) stage.style.transform = 'scale(' + width / 1280 + ',' + height / 720 + ')';
  }).observe(frame);
  return frame;
}
function itemCap(q) {
  const t = plain(q.title).trim();
  if (q.type === 'content') return t || (q.image ? 'Bild' : 'Folie');
  return t || qInfo(q).label;
}
/** Karte für eine Folie/Frage in der Folienliste (Editor und Präsentations-Menü) */
function slideCard(q, i, { no = String(i + 1), theme, design, on = false, disabled = false, title, onClick } = {}) {
  const th = h('div.thumb');
  const game = q.miniPending ? 'vote' : q.mini;
  const name = q.miniPending ? (q.miniPending==='vote' ? 'Spielabstimmung' : 'Spielauswahl') : game ? MiniDemo.info(game).name : '';
  const withLeader = game && ArcadeRules.isLeader(game);
  if (!game) th.append(thumbStage(q, { theme, design, placeholder: true }));
  if (q.notes) th.append(h('span.thumb-badge', { title: 'Mit Notizen' }, icon('notes')));
  if (q.at != null) th.append(h('span.thumb-badge.stop-badge', { title: 'Haltepunkt im Video' }, icon('timer'), ' ', fmtTime(q.at)));
  // Karte je Folie: Farbe nach Fragetyp (Streifen links, Nummer, Typ-Zeile), aktive Folie deutlich hervorgehoben
  const info = qInfo(q), titled = !!plain(q.title).trim();
  const el = h('div.ed-item' + (on ? '.on' : '') + (isChild(q) ? '.during' : '') + (disabled ? '.disabled' : ''), {
    'data-i': i, 'data-k': game ? 'mini' : info.kind, role: 'button', tabIndex: disabled ? -1 : 0,
    title: title || (game ? name + (withLeader ? ' · Mit Spielleitung' : '') : null),
    'aria-label': game ? `${no}: Minispiel ${name}${withLeader ? ' mit Spielleitung' : ''}` : `${no}: ${itemCap(q)}`,
    'aria-current': on ? 'true' : null, 'aria-disabled': disabled ? 'true' : null,
  },
    h('div.ed-thumbwrap', th, h('span.n', no)),
    game ? h('div.cap',q.miniPending || !titled ? name : inlineNodes(q.title)) :
      h('div.cap' + (titled ? '' : '.untitled'), ...(titled ? inlineNodes(q.title) : [q.type === 'content' ? (q.image ? [icon('image'), ' Bild'] : [icon('image'), ' Folie']) : [kindIcon(q), ' ', info.label]])),
    game ? h('div.kind',icon('gamepad'),' Minispiel',withLeader ? h('span',{title:'Mit Spielleitung'},' 👑') : null) :
      titled ? h('div.kind', kindIcon(q), ' ', (q.type === 'content' ? 'Folie' : info.label)) : null);
  if (game) {
    th.prepend(h('div.ed-console',{'aria-hidden':'true'},
      h('span.ed-cross'),h('span.ed-screen',MiniDemo.movie(game,el)),h('span.ed-keys')),
      h('span.ed-game-name',{'aria-hidden':'true'},name));
  }
  if (onClick && !disabled) {
    el.addEventListener('click', (e) => onClick(e, el));
    el.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); onClick(e, el); }
    });
  }
  return el;
}

/** Karte einem Abschnitt der Gliederung zuordnen: Farbrand links */
function secMark(el, s) {
  if (s) { el.classList.add('in-sec'); for (const [k, v] of Object.entries(secColor(s))) el.style.setProperty(k, v); }
  return el;
}
/** Folienkarten mit Abschnittstiteln dazwischen; Klick auf einen Titel: onHead (Editor) oder nur Überschrift */
function withSecHeads(qs, sections, card, onHead) {
  let last;
  return qs.flatMap((q, i) => {
    const s = q.sec && sections.find((x) => x.id === q.sec), was = last;
    last = s ? s.id : undefined;
    if (!s || s.id === was) return [card(q, i)];
    return [h((onHead ? 'button' : 'div') + '.sec-chip.ed-sec', { ...(onHead ? { type: 'button', onclick: onHead } : {}), title: plain(s.title) + (onHead ? ' – Gliederung bearbeiten' : ''), style: secColor(s) },
      h('span.sb-n', String(sections.indexOf(s) + 1)), h('span.sb-t', ...inlineNodes(s.title)), s.tag ? h('span.sb-tag', s.tag) : null), card(q, i)];
  });
}
/** Emoji-Reaktionen aus dem Warteraum fliegen auf dem Beamer quer durchs Bild (gedeckelt, damit 30 Klassen-Klicks nicht ruckeln) */
function floatReactions(stageEl, counts, audio, origin) {
  const live = stageEl.querySelectorAll('.react-float').length;
  let budget = Math.max(0, 48 - live);
  const total = counts.reduce((a, b) => a + b, 0);
  if (!total || !budget) return;
  // Start irgendwo am unteren Rand, dann in Schlangenlinien bis über den oberen Rand
  const sr = stageEl.getBoundingClientRect();
  counts.forEach((n, i) => {
    const k = Math.min(n, Math.ceil((n / total) * Math.min(budget, 16)));
    for (let j = 0; j < k && budget > 0; j++, budget--) {
      const el = h('span.react-float', {
        style: {
          left: (sr.width * (0.04 + Math.random() * 0.92)).toFixed(0) + 'px',
          top: (sr.height + 20).toFixed(0) + 'px',
          '--dx': (Math.random() * 24 - 12).toFixed(1) + 'cqw',
          '--rot': (Math.random() * 40 - 20).toFixed(0) + 'deg',
          '--s': (0.8 + Math.random() * 0.6).toFixed(2),
          animationDelay: (j * 110 + Math.random() * 150).toFixed(0) + 'ms',
          animationDuration: (2400 + Math.random() * 1100).toFixed(0) + 'ms',
        },
      }, REACTIONS[i]);
      el.addEventListener('animationend', () => el.remove());
      stageEl.append(el);
    }
  });
  if (origin) origin.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.15)' }, { transform: 'scale(1)' }], { duration: 320, easing: 'ease-out' });
  if (audio) audio.sfx('pop');
}
function lobbyView(st, joinUrl, host, code, ctl) {
  const people = h('div.lobby-people');
  // Schnellschalter für den Host: Emojis der Handys an/aus (nur hier auf der Join-Anzeige, gegen Emoji-Spam)
  let reactOff = !!st.reactOff;
  const reactBtn = ctl ? h('button.react-toggle', { type: 'button', hidden: true, onclick: () => { reactOff = !reactOff; paintReact(); ctl('reactions', { on: !reactOff }); } }) : null;
  const paintReact = () => {
    if (!reactBtn) return;
    reactBtn.classList.toggle('off', reactOff);
    reactBtn.setAttribute('aria-pressed', String(!reactOff));
    reactBtn.title = reactOff ? 'Emojis sind aus – antippen zum Erlauben' : 'Emojis sind an – antippen zum Ausschalten';
    reactBtn.setAttribute('aria-label', reactBtn.title);
    reactBtn.replaceChildren(icon('smile', 'rt-ico')); // Symbol only; aus = durchgestrichen (CSS)
  };
  const selfInfo = h('div.self-info', { hidden: true });
  const teamsInfo = h('div.lobby-teams', { hidden: true });
  let titleEl = rich('h2', st.title);
  // Oben Logo und Titel als Schilder, links die Beitrittstafel (QR-Code, darunter Adresse und Code), rechts das große Feld für alle, die beitreten
  const empty = h('div.lobby-empty', h('span.le-ic', icon('people')), h('span', 'Warte auf Teilnehmende …'));
  const el = h('div.lobby', h('div.lobby-brand', logoThemed('.lobby-logo')), h('div.lobby-head', { style: { '--tl': titleEl.textContent.length } }, titleEl),
    h('div.lobby-join', h('div.lobby-qr', qrSvg(joinUrl, { ecc: 'M', margin: 1 })),
      h('div.lobby-addr', { style: { '--len': Math.max(12, String(host).length) } }, h('div.url', host), h('div.lobby-code', formatCode(code)))),
    h('div.lobby-info',
      h('div.lobby-board', selfInfo, teamsInfo, empty, people)), reactBtn); // Emoji-Knopf: unten rechts über der Zahl der Teilnehmenden
  const known = new Map();
  const cols = new Map(); // Team → Spalte
  const colFor = (i) => {
    let c = cols.get(i);
    if (!c) {
      const tm = TEAMS[i] || TEAMS[0];
      c = { n: h('b'), list: h('div.lt-list') };
      c.el = h('div.lt-col', { style: { '--c': tm.color } }, h('div.lt-head', h('span.lt-nm', tm.name), c.n), c.list);
      cols.set(i, c);
      const after = [...cols.keys()].sort((a, b) => a - b).find((k) => k > i && cols.get(k).el.isConnected);
      people.insertBefore(c.el, after != null ? cols.get(after).el : people.querySelector(':scope > .person'));
    }
    return c;
  };
  // Host: Namen mit Maus, Stift oder Finger in eine andere Team-Spalte ziehen (Alternative: Menü am Namen)
  let last = st;
  function dragTeam(n) {
    let wasDrag = false;
    n.addEventListener('pointerdown', (e) => {
      wasDrag = false;
      if (e.button || !e.isPrimary || !people.classList.contains('by-team') || !canMoveTeam(last)) return;
      const x0 = e.clientX, y0 = e.clientY;
      let ghost = null, base, scale, target = null;
      const move = (ev) => {
        if (ev.pointerId !== e.pointerId) return;
        const dx = ev.clientX - x0, dy = ev.clientY - y0;
        if (!ghost) {
          if (Math.hypot(dx, dy) < 6) return;
          wasDrag = true;
          const r = n.getBoundingClientRect(), cs = getComputedStyle(n);
          ghost = n.cloneNode(true);
          ghost.classList.add('drag-ghost');
          ghost.removeAttribute('tabindex'); ghost.setAttribute('aria-hidden', 'true');
          Object.assign(ghost.style, { width: n.offsetWidth + 'px', fontSize: cs.fontSize, padding: cs.padding, gap: cs.gap, borderRadius: cs.borderRadius });
          el.append(ghost);
          // Bezugspunkt messen: die Bühne kann verkleinert sein (Fernbedienung)
          const g = ghost.getBoundingClientRect();
          scale = g.width / ghost.offsetWidth || 1;
          base = { x: r.left - g.left, y: r.top - g.top };
          n.classList.add('dragging'); people.classList.add('team-drag');
          n.setPointerCapture(e.pointerId);
        }
        ghost.style.transform = `translate(${(base.x + dx) / scale}px, ${(base.y + dy) / scale}px) rotate(-2deg)`;
        target = null;
        cols.forEach((c, i) => {
          const r = c.el.getBoundingClientRect();
          const over = ev.clientX >= r.left && ev.clientX <= r.right && ev.clientY >= r.top && ev.clientY <= r.bottom;
          if (over) target = i;
          c.el.classList.toggle('drop', over && i !== n._p.team);
        });
      };
      const end = (ev) => {
        if (ev.pointerId !== e.pointerId) return;
        removeEventListener('pointermove', move); removeEventListener('pointerup', end); removeEventListener('pointercancel', end);
        if (!ghost) return;
        ghost.remove(); n.classList.remove('dragging'); people.classList.remove('team-drag');
        cols.forEach((c) => c.el.classList.remove('drop'));
        setTimeout(() => { wasDrag = false; }); // der Klick nach dem Loslassen öffnet kein Menü
        if (ev.type === 'pointerup' && target != null && target !== n._p.team && n.isConnected) ctl('team', { pid: n._p.id, team: target });
      };
      addEventListener('pointermove', move); addEventListener('pointerup', end); addEventListener('pointercancel', end);
    });
    return () => wasDrag;
  }
  let fitRaf = 0;
  const fitLater =() => { cancelAnimationFrame(fitRaf); fitRaf = requestAnimationFrame(fitNames); };
  /** Namen so groß wie möglich, für alle gleich: erst kleiner, dann ohne Figur, dann enger gesetzt, erst zuletzt „+N weitere“ */
  function fitNames() {
    const lists = people.classList.contains('by-team') ? [...cols.values()].map((c) => c.list) : [people];
    if (!people.clientHeight) return;
    for (const l of lists) for (const c of l.children) if (c.classList.contains('person')) c.hidden = c.classList.contains('more');
    // solange gesucht wird, brechen Namen nicht mitten im Wort um – ein zu langes Wort ragt dann hinaus
    const whole = () => ![...people.querySelectorAll('.person .nm')].some((n) => n.scrollWidth > n.clientWidth + 1);
    people.classList.add('sizing');
    for (const [f, dense, tight] of [[1.25], [1.1], [1], [0.9], [0.8], [0.72], [0.8, 1], [0.72, 1], [0.64, 1], [0.64, 1, 1], [0.6, 1, 1], [0.56, 1, 1]]) {
      people.style.setProperty('--pf', f); people.classList.toggle('dense', !!dense); people.classList.toggle('tight', !!tight);
      if (lists.every((l) => l.scrollHeight <= l.clientHeight + 1) && whole()) { people.classList.remove('sizing'); return; }
    }
    people.classList.remove('sizing');
    lists.forEach(fitPeople);
  }
  if (window.ResizeObserver) new ResizeObserver(fitLater).observe(people);
  return {
    el,
    update(s) {
      if (s.title !== last.title) { const t = rich('h2', s.title); titleEl.replaceWith(t); titleEl = t; t.parentElement.style.setProperty('--tl', t.textContent.length); } // anderes Minispiel gewählt
      last = s;
      empty.hidden = !!s.participants.length || !!(s.teams && s.teams.length);
      people.classList.toggle('can-move', !!ctl && canMoveTeam(s));
      // Eigenes Tempo: Übersicht – wer ist wo, wer ist fertig (die Lobby bleibt offen für Nachzügler)
      const self = s.mode === 'self' && s.progress;
      el.classList.toggle('self', !!self);
      selfInfo.hidden = !self;
      if (reactBtn) { reactBtn.hidden = (s.mode === 'self' && !s.teamPace) || !!s.world; reactOff = !!s.reactOff; paintReact(); }
      if (self) {
        const n = s.participants.length, pr = s.progress;
        const sum = s.participants.reduce((a, p) => a + (p.done ? pr.steps : Math.max(0, p.step - 1)), 0);
        const pct = n ? Math.round((sum / (n * Math.max(1, pr.steps))) * 100) : 0;
        selfInfo.replaceChildren(
          h('div.si-head', h('span.si-badge', icon('pace'), ' Eigenes Tempo'), h('b', n ? `${pr.done} von ${n} fertig` : 'Warte auf Teilnehmende …')),
          h('div.si-bar', h('i', { style: { width: pct + '%' } })));
      }
      // Teams: Namen in einer Spalte je Team (Kopf mit Farbe und Anzahl) statt einer langen gemischten Liste
      const byTeam = !!(s.teams && s.teams.length);
      people.classList.toggle('by-team', byTeam);
      if (!byTeam) people.classList.remove('rows2');
      if (byTeam) {
        teamsInfo.hidden = true;
        const rows2 = s.teams.length > 4; // ab 5 Teams zwei Reihen (3 × 2), Namen kompakter
        people.classList.toggle('rows2', rows2);
        people.style.setProperty('--cols', rows2 ? Math.ceil(s.teams.length / 2) : s.teams.length);
        [...s.teams].sort((a, b) => a.i - b.i).forEach((t) => { const c = colFor(t.i); c.n.textContent = String(t.n); });
      } else if (s.teams) {
        teamsInfo.hidden = false;
        teamsInfo.replaceChildren(...[...s.teams].sort((a, b) => a.i - b.i).map((t) => h('span.lt-chip', { style: { '--c': TEAMS[t.i].color } }, `${TEAMS[t.i].icon} ${TEAMS[t.i].name} `, h('b', String(t.n)))));
      }
      const ids = new Set(s.participants.map((p) => p.id));
      for (const [pid, n] of known) if (!ids.has(pid)) { n.remove(); known.delete(pid); }
      s.participants.forEach((p) => {
        let n = known.get(p.id);
        if (!n) {
          n = h('span.person', avatar(p.name, p.avatar), h('span.nm', p.name), h('span.pstep'));
          if (ctl) { // Host: Name antippen → Menü (neutraler Name, entfernen, sperren)
            n.classList.add('act');
            const dragged = dragTeam(n);
            Object.assign(n, { tabIndex: 0, onclick: () => { if (!dragged()) personMenu(n, n._p, ctl, last); }, onkeydown: (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); n.click(); } } });
            n.setAttribute('role', 'button'); n.setAttribute('aria-haspopup', 'menu');
          }
          known.set(p.id, n);
        }
        if (n._p && (n._p.name !== p.name || n._p.team !== p.team)) { /* Teamwechsel färbt auch die Figur um */ n.querySelector('.nm').textContent = p.name; n.querySelector('.nm').previousSibling.replaceWith(avatar(p.name, p.avatar)); }
        n._p = p;
        if (ctl) n.setAttribute('aria-label', `${p.name}: Optionen`);
        const tm = p.team != null ? TEAMS[p.team] : null;
        const home = byTeam && tm ? colFor(p.team).list : people;
        if (n.parentNode !== home) home.insertBefore(n, home.querySelector(':scope > .more')); // „+N weitere“ bleibt am Ende
        if (tm && n.dataset.team !== String(p.team)) {
          n.dataset.team = p.team; n.style.setProperty('--tc', tm.color); n.classList.add('in-team');
          n.querySelector('.pteam')?.remove(); n.prepend(h('span.pteam', tm.icon));
        }
        n.classList.toggle('off', !p.online);
        n.classList.toggle('done', !!(self && p.done));
        n.lastChild.textContent = self ? (p.done ? '✓' : `${p.step}/${s.progress.steps}`) : '';
      });
      fitLater();
    },
  };
}
/** Teams ändern: im Warteraum; im eigenen Tempo auch nach dem Start, bei Team-Pace nur davor (wie 'team' in server.js) */
const canMoveTeam = (st) => !!(st.teams && st.teams.length) && (st.phase === 'lobby' || (st.mode === 'self' && !st.teamPace && st.phase !== 'ended'));
/** Teamauswahl für eine Person (Alternative zum Ziehen) */
function teamDialog(p, st, ctl) {
  modal((close) => [
    h('h2', `Team für ${p.name}`),
    h('div.team-pick', [...st.teams].sort((a, b) => a.i - b.i).map((t) => {
      const tm = TEAMS[t.i], cur = t.i === p.team;
      return h('button' + (cur ? '.on' : ''), { type: 'button', style: { '--c': tm.color }, disabled: cur, onclick: () => { close(); ctl('team', { pid: p.id, team: t.i }); } },
        h('span', { 'aria-hidden': 'true' }, tm.icon), h('b', 'Team ' + tm.name), h('small', cur ? 'aktuelles Team' : t.n === 1 ? '1 Person' : t.n + ' Personen'));
    })),
    h('div.row-between', { style: { justifyContent: 'flex-end' } }, h('button.btn', { type: 'button', onclick: close }, 'Abbrechen')),
  ]);
  $('.team-pick button:not(:disabled)')?.focus();
}
/** Warteraum: Menü an einem Namen – Team wechseln, neutraler Name (bleibt auch beim erneuten Beitreten), entfernen, sperren */
function personMenu(anchor, p, ctl, st) {
  menuAt(anchor, [
    h('div.menu-head', h('b', p.name), h('small', 'Teilnehmer:in')),
    ...(canMoveTeam(st) ? [[icon('flag'), 'Team wechseln …', () => teamDialog(p, st, ctl)]] : []),
    [icon('shuffle'), 'Neutralen Namen geben', () => ctl('neutralName', { pid: p.id })],
    ...(st.qaEnabled ? [p.qaOff ? [icon('unlock'), 'Fragen wieder erlauben', () => ctl('qaAllow', { pid: p.id })] : [icon('mute'), 'Fragen verbieten (bleibt in der Sitzung)', () => ctl('qaMute', { pid: p.id })]] : []),
    null,
    [icon('log-out'), 'Entfernen (darf wieder beitreten)', () => ctl('kick', { pid: p.id })],
    [icon('ban'), 'Sperren', async () => { if (await confirmBox(`${p.name} sperren? Die Person fliegt aus der Sitzung und kann nicht wieder beitreten.`, [icon('ban'), ' Sperren'])) ctl('ban', { pid: p.id }); }, true],
  ]);
}
/** Namen, die nicht mehr in die Liste passen, verschwinden hinter „+N weitere“ – nie still abgeschnitten */
function fitPeople(list) {
  if (!list.isConnected || !list.clientHeight) return;
  let more = list.querySelector(':scope > .more');
  const items = [...list.children].filter((c) => c.classList.contains('person') && c !== more);
  items.forEach((c) => { c.hidden = false; });
  if (more) more.hidden = true;
  if (list.scrollHeight <= list.clientHeight + 1) return;
  if (!more) { more = h('span.person.more'); list.append(more); }
  more.hidden = false;
  let hidden = 0;
  for (let i = items.length - 1; i >= 0; i--) {
    items[i].hidden = true; hidden++;
    more.textContent = `+${hidden} weitere`;
    if (list.scrollHeight <= list.clientHeight + 1) break;
  }
}
/** Team-Pace: ein Feld je Aufgabe – erledigt, aktuell (pulsiert), offen; sehr lange Präsentationen: durchgehender Balken */
function paceSteps(t) {
  if (t.steps > 40) return h('span.tb-bar', h('i', { style: { width: `${Math.round((100 * t.completed) / Math.max(1, t.steps))}%` } }));
  return h('span.tp-steps', { title: `${t.completed} von ${t.steps} Aufgaben gelöst` },
    Array.from({ length: t.steps }, (_, k) => h('i' + (k < t.completed ? '.ok' : !t.done && t.step && k === t.step - 1 ? '.now' : ''))));
}
/** Team-Pace: wo steht das Team gerade? „Aufgabe 3/8“ – bewusst ohne Fragentitel (sonst sehen andere Teams die Frage vorab) */
function paceWhere(t) {
  if (t.done) return '🏁 Im Ziel';
  if (!t.step) return 'Bereit';
  return `Aufgabe ${t.step}/${t.steps}`;
}
/** 2D-Team-Pace am Beamer: Stand (Aufgabe x/y, Fortschritt) und Punkte jedes Teams – im Design der Präsentation */
function paceStageView() {
  const list = h('div.tb.big.tp-list');
  const sub = h('p.tp-sub');
  const el = h('div.board.teams-board.tp-board', h('h2.p-title', { style: { margin: 0 } }, icon('compass'), ' Team-Pace'), sub, list);
  let snap = '';
  return {
    el,
    update(st) {
      const teams = st.teams || [];
      const s = JSON.stringify(teams.map((t) => [t.i, t.avg, t.completed, t.step, t.done, t.online, t.n, t.pos]));
      if (s === snap) return;
      if (snap) el.classList.add('settled'); // nur beim ersten Aufbau einblenden, danach ruhig aktualisieren
      snap = s;
      const done = teams.filter((t) => t.done).length;
      sub.textContent = done === teams.length && teams.length ? 'Alle Teams sind im Ziel!' : `${done} von ${teams.length} Teams im Ziel · jedes Team in seinem Tempo` + (st.paceAvg ? ' · es zählt der Durchschnitt' : '');
      list.replaceChildren(...teams.map((t, k) => {
        const d = TEAMS[t.i] || TEAMS[0];
        const place = teams.findIndex((x) => x.avg === t.avg && x.completed === t.completed) + 1;
        const status = paceWhere(t);
        return h('div.tb-row' + (k === 0 && t.avg > 0 ? '.lead' : '') + (t.done ? '.tp-done' : ''), { style: { '--c': d.color, '--i': k } },
          h('b.tb-rk', place + '.'), h('span.tb-ic', d.icon),
          h('span.tb-nm', d.name, h('small', `${status} · ${t.online} von ${t.n} online`)),
          paceSteps(t),
          h('strong.tb-sc', fmtNum(t.avg), h('small', 'Punkte')));
      }));
    },
  };
}
function boardView(st, final) {
  if (st.sprintFinal) {
    const viz = miniViz({ mini: 'sprint' });
    viz.update({ race: st.sprintFinal }, { phase: 'closed' });
    return viz.el;
  }
  if (st.coop && st.team) return teamBoardView(st.team, final);
  if (st.teams) return teamsBoardView(st, final);
  if (!final) return rankBoardView(st); // Zwischenstand: Rangliste; das Podest gibt es erst zum Endstand
  const top = withRanks(st.top);
  // Jede Figur steht auf ihrer Stufe (Gold am höchsten, Silber/Bronze tiefer) – die Stufenhöhen sind fest,
  // so bleibt Gold auch dann oben, wenn Platz 2/3 leer ist. Ablauf als Siegerehrung: Bronze → Silber → Gold.
  // Gleichstand: Stufe, Medaille und Enthüllung richten sich nach dem Platz (zwei Erste = zwei Goldstufen, gemeinsam enthüllt),
  // die Stelle auf dem Treppchen (Mitte, links, rechts) bleibt die der Reihenfolge.
  const pod = (i) => {
    const p = top[i], r = p ? Math.min(3, p.rank) : i + 1;
    return h('div.pod.p' + r + (p ? '' : '.free'),
      h('div.pod-head', p ? [avatar(p.name, p.avatar), h('div.pod-tag', h('div.nm', { style: { '--l': p.name.length } }, p.name), h('div.sc', `${p.score} Punkte`))] : null),
      h('div.pod-stand', h('div.blk', ['🥇', '🥈', '🥉'][r - 1])));
  };
  return h('div.board.pod-board',
    h('div.lb-head', h('h2.p-title', final ? '🏆 Endstand' : 'Bestenliste')),
    h('div', { style: { display: 'grid', gap: '3cqh', alignContent: 'center' } }, // mittig: nutzt die ganze Bühne
      h('div.podium', h('div.pod-call'), pod(1), pod(0), pod(2)),
      h('div.board-list', top.slice(3).map((p, i) => h('div.row', { style: { '--i': i } }, h('b', `${p.rank}.`), avatar(p.name, p.avatar), h('span', p.name), h('strong', String(p.score)))))));
}

/** Siegerehrung am Beamer: Platz 3 und 2 werden nacheinander enthüllt, dann Trommelwirbel – Gold wächst langsam,
 *  der Sieger landet, Konfetti und Fanfare. Danach bleibt alles in Bewegung (Jubel, Strahlen, Funkeln). */
function podiumShow(board, { sfx } = {}) {
  const play = (n) => { if (sfx) sfx(n); };
  const fx = (sel, count, y = 0) => { for (const el of board.querySelectorAll(sel)) { if (!el.isConnected) continue; const r = el.getBoundingClientRect(); confetti({ count, x: (r.left + r.width / 2) / innerWidth, y: Math.max(0.05, (r.top / innerHeight) + y) }); } };
  if (prefersReducedMotion()) { play('fanfare'); return; }
  const call = board.querySelector('.pod-call');
  const has = (c) => !!board.querySelector(`.${c} .avatar`);
  const winners = board.querySelectorAll('.p1 .avatar').length; // Gleichstand an der Spitze: mehrere Sieger
  const say = (txt, cls = '') => { call.className = 'pod-call' + (cls ? ' ' + cls : ''); call.textContent = txt; call.getAnimations().forEach((a) => a.cancel()); call.classList.add('on'); };
  board.classList.add('cer');
  // Strahlen + Sterne: eigene Ebene, fest um die Mitte der Sieger-Figur – sie hüpft, der Glanz bleibt ruhig stehen
  for (const head of board.querySelectorAll('.p1 .pod-head')) {
    const ava = head.querySelector('.avatar');
    if (!ava) continue;
    const glow = h('div.pod-glow', [[-1, -.55, 0], [.95, -.35, .5], [-1.05, .45, 1], [1, .6, .25], [.1, -1.05, .8], [-.45, 1.05, 1.2]]
      .map(([x, y, d]) => h('i.pod-spark', { style: { '--x': x, '--y': y, animationDelay: d + 's' } })));
    head.prepend(glow);
    // Mitte aus dem Layout (ohne Transform): Figur ist 1.2-fach von unten skaliert → Mitte bei 40 % ihrer Höhe
    const place = () => { if (!glow.isConnected) return removeEventListener('resize', place); glow.style.left = ava.offsetLeft + ava.offsetWidth / 2 + 'px'; glow.style.top = ava.offsetTop + ava.offsetHeight * 0.4 + 'px'; glow.style.setProperty('--r', ava.offsetWidth * 0.95 + 'px'); };
    place(); addEventListener('resize', place);
    setTimeout(place, 7000);
  }
  const T0 = 750; // nach dem Überblenden
  const steps = [
    [0, () => { if (has('p3')) { say('3. Platz'); play('tick'); } }],
    [350, () => { board.classList.add('s3'); }],
    [700, () => { if (has('p3')) { play('reveal'); fx('.p3 .avatar', 60); } }],
    [1900, () => { if (has('p2')) { say('2. Platz'); play('tick'); } }],
    [2250, () => { board.classList.add('s2'); }],
    [2600, () => { if (has('p2')) { play('reveal'); fx('.p2 .avatar', 80); } }],
    [3800, () => { say(winners > 1 ? 'Und gewonnen haben …' : 'Und gewonnen hat …', 'big'); board.classList.add('tense'); play('drumroll'); }],
    [5900, () => { call.classList.remove('on'); call.classList.add('off'); board.classList.add('s1'); }],
    [6150, () => { play('win'); fx('.p1 .avatar', 200); }],
    [6500, () => { confetti({ count: 120, x: 0.15, y: 0.5 }); confetti({ count: 120, x: 0.85, y: 0.5 }); }],
    [7000, () => board.classList.add('done')],
    [10500, () => fx('.p1 .avatar', 90, -0.1)],
  ];
  for (const [t, f] of steps) setTimeout(() => { if (board.isConnected) f(); }, T0 + t);
}

/** Zwischenstand während des Spiels: Rangliste (Platz, Figur, Name, Punkte), die ersten drei mit Medaille – im Stil des Designs */
function rankBoardView(st) {
  const top = st.top || [], n = st.participants.length;
  const rows = withRanks(top); // gleiche Punkte = gleicher Platz
  // Neue Punkte: erst die alte Tabelle, dann zählt der Zugewinn dazu, dann gleiten die Zeilen auf ihre neuen Plätze
  const moves = rows.some((p) => p.prev != null && p.prev !== p.score), time = st.boardGame ? TALLY_GAME : TALLY;
  const place = (el, rank, score) => {
    const medal = rank <= 3 && score > 0;
    for (const n of [1, 2, 3]) el.classList.toggle('r' + n, medal && rank === n);
    el.classList.toggle('top', medal);
    el.querySelector('.rk').replaceChildren(medal ? medalIcon(rank) : `${rank}.`);
  };
  const els = rows.map((p, i) => {
    const sc = h('strong.sc', fmtNum(p.score));
    const el = h('div.lb-row', { style: { '--i': i } }, h('b.rk'), avatar(p.name, p.avatar), h('span.nm', p.name), sc);
    place(el, moves ? p.prevRank : p.rank, moves ? p.prev : p.score);
    if (moves) tallyScore(sc, p.prev, p.score, { time });
    return el;
  });
  const settle = () => rows.forEach((p, i) => {
    place(els[i], p.rank, p.score);
    if (p.rank !== p.prevRank) els[i].classList.add(p.rank < p.prevRank ? 'up' : 'down');
  });
  const list = rows.length ? h('div.lb-list' + (moves ? '.moves' : '') + (rows.length > 5 ? '.two' : ''), { style: { '--n': Math.max(Math.ceil(rows.length / (rows.length > 5 ? 2 : 1)), 4), '--rows': Math.ceil(rows.length / 2) } }, els) : null;
  if (moves) queueMicrotask(() => tallySlide(rows, els, settle, time)); // sobald die Liste auf der Bühne steht, noch vor dem ersten Bild
  return h('div.board.live-board.rank-board',
    h('div.lb-head', h('h2.p-title', 'Bestenliste')),
    list || h('p.lb-empty', 'Noch keine Punkte – nach der ersten Quizfrage steht hier die Rangliste.'),
    n > rows.length && rows.length ? h('div.lb-more', `+ ${n - rows.length} weitere`) : null);
}

/** Ende eines Minispiels: Tabelle im Stil der Bestenliste. Die Punkte zählen hoch, dann gleiten alle auf ihren Platz, zuletzt der Glückwunsch */
function miniBoardView(g, sfx) {
  const res = arcadeResult(g), MAX = 30, rows = res.rows.slice(0, MAX);
  rows.map((r) => r.from).sort((a, b) => a - b).forEach((from, i) => { rows.find((r) => r.from === from).prevPos = i; });
  const cols = rows.length > 20 ? 3 : rows.length > 5 ? 2 : 1, lines = Math.ceil(rows.length / cols);
  const sub = h('div.lb-sub', res.info);
  const els = rows.map((r, i) => {
    const sc = h('strong.sc');
    rollNumber(sc, 0, r.value, { delay: TALLY.chip, ms: TALLY.slide - TALLY.chip - 250, fmt: r.fmt, round: res.round });
    return h('div.lb-row', { style: { '--i': r.prevPos } }, h('b.rk', '–'),
      r.row.name == null ? h('span.lb-team', TEAMS[r.row.team].icon) : avatar(r.row.name, r.row.avatar),
      h('span.nm', r.row.name == null ? 'Team ' + TEAMS[r.row.team].name : r.name), r.note ? h('span.st', r.note) : null, sc);
  });
  const settle = () => rows.forEach((r, i) => {
    const medal = r.won && r.place <= 3;
    if (medal) els[i].classList.add('r' + r.place, 'top');
    els[i].querySelector('.rk').replaceChildren(medal ? medalIcon(r.place) : r.place + '.');
  });
  const list = h('div.lb-list' + (cols > 1 ? '.two' : ''), { style: { '--rows': lines, '--cols': cols } }, els);
  const el = h('div.board.live-board.rank-board.arcade-board',
    h('div.lb-head', h('h2.p-title', ArcadeRules.games[g.kind].title), sub),
    list,
    res.rule || res.rows.length > MAX ? h('div.lb-more', [res.rule, res.rows.length > MAX ? `+ ${res.rows.length - MAX} weitere` : ''].filter(Boolean).join(' · ')) : null);
  const cheer = () => {
    if (!el.isConnected) return;
    sub.textContent = (res.winners ? '🏆 ' : '👏 ') + res.title;
    sub.classList.add('win');
    if (sfx) sfx(res.winners ? 'arcadeVictory' : 'outro', g.kind);
    if (sfx && res.winners) confetti({ count: 160, y: 0.35 });
  };
  queueMicrotask(() => {
    tallySlide(rows, els, settle);
    setTimeout(cheer, lessMotion() ? 0 : TALLY.slide + TALLY.move);
  });
  return el;
}

/** Teams gegeneinander: Teamwertung groß, darunter die besten drei Einzelnen */
function teamsBoardView(st, final) {
  const lead = st.teams[0];
  const win = TEAMS[lead.i];
  return h('div.board.teams-board',
    h('div.lb-head', h('h2.p-title', final && lead.avg > 0 ? `🏆 Team ${win.name} gewinnt!` : final ? '🏆 Endstand' : '🏁 Teamwertung')),
    teamBoardEl(st.teams, { big: true, time: st.boardGame ? TALLY_GAME : TALLY }),
    st.top.length ? h('p.tb-best', 'Beste Einzelne: ', withRanks(st.top).slice(0, 3).map((p) => h('span', `${['🥇', '🥈', '🥉'][Math.min(3, p.rank) - 1]} ${p.name} (${p.score})`))) : null);
}
/** gemeinsam als Klasse: gemeinsamer Punktestand statt Einzel-Bestenliste */
function teamBoardView(t, final, progress) {
  // Punkte seit dem letzten Klassenstand dazuzählen
  const num = (fmt, round) => {
    const el = h('span', fmt(t.score));
    const box = h('div.team-num', el);
    if (!progress && t.prev != null) tallyScore(el, t.prev, t.score, { fmt, round });
    return box;
  };
  if (t.average) {
    const pct = t.max ? Math.round(t.score * 100 / t.max) : 0;
    return h('div.board.team-board',
      h('h2.p-title', { style: { margin: 0 } }, icon('class'), final ? ' Gemeinsam im Ziel!' : progress ? ' ‹Vorläufiger Kursstand›' : ' ‹Kursstand›'),
      h('div.team-score', num(classPoints, (v) => v), h('div.team-lbl', 'von ' + classPoints(t.max) + ' ‹Kurspunkten›')),
      h('progress.class-progress', { max: t.max || 1, value: t.score, 'aria-label': '‹Kurspunkte›' }),
      h('p.team-sub', pct + ' % · ' + (progress || (t.played + ' von ' + t.total + ' Aufgaben gewertet'))));
  }
  const stars = t.played ? Math.round((t.solved / t.played) * 5) : 0;
  return h('div.board.team-board',
    h('h2.p-title', { style: { margin: 0 } }, final ? '🤝 ‹Geschafft – als Kurs!›' : '🤝 ‹Kursstand›'),
    h('div.team-score', num(fmtNum), h('div.team-lbl', '‹Kurspunkte›')),
    h('div.team-stars', { 'aria-label': `${stars} von 5 Sternen` }, '★★★★★'.slice(0, stars), h('span', '★★★★★'.slice(stars))),
    h('p.team-sub', `${t.solved} von ${t.played} ${t.played === 1 ? 'Frage' : 'Fragen'} gemeinsam gelöst`));
}

/** Eigenes Tempo: Wertung, die sich live ändert, während nach und nach alle fertig werden */
function liveBoardView() {
  const list = h('div.lb-list');
  const sub = h('div.lb-sub');
  const more = h('div.lb-more');
  const MAX = 10;
  const update = rankList(list,
    (x) => h('div.lb-row', h('b.rk'), avatar(x.name, x.avatar), h('span.nm', x.name), h('span.st'), h('strong.sc', '0')),
    (r, x, i, isNew) => {
      const rank = x.rank || i + 1;
      r.querySelector('.rk').textContent = `${rank}.`;
      r.classList.toggle('top', rank <= 3);
      for (const n of [1, 2, 3]) r.classList.toggle('r' + n, rank === n && x.score > 0);
      const st = r.querySelector('.st');
      const wasDone = r.classList.contains('done');
      r.classList.toggle('done', x.done);
      st.textContent = x.done ? '✓ fertig' : `✎ ${x.step}/${x.steps}`;
      if (x.done && !wasDone && !isNew) st.animate([{ transform: 'scale(1.5)' }, { transform: 'scale(1)' }], { duration: 450, easing: 'cubic-bezier(.34,1.56,.64,1)' });
      const sc = r.querySelector('.sc');
      if (sc.dataset.v !== String(x.score)) countUp(sc, x.score, { ms: 900 });
      if (isNew) r.style.setProperty('--i', i);
    });
  const el = h('div.board.live-board', h('div.lb-head', h('h2.p-title', '🏆 Wertung'), sub), list, more);
  return {
    el,
    update(st) {
      const steps = (st.progress && st.progress.steps) || 0;
      const all = (st.ranking || []).map((x) => ({ ...x, steps }));
      const n = st.participants.length, done = st.progress ? st.progress.done : 0;
      sub.textContent = done >= n && n ? `Alle ${n} fertig 🎉` : `${done} von ${n} fertig · ändert sich live`;
      list.style.setProperty('--n', Math.min(MAX, all.length)); // Schrift passt sich der Anzahl an
      update(all.slice(0, MAX));
      more.textContent = all.length > MAX ? `+ ${all.length - MAX} weitere` : '';
    },
  };
}

/**
 * Folienwechsel (2D-Beamer): erst blendet die alte Folie/Frage ganz aus, danach blendet die neue ein (nacheinander,
 * nicht überlappend – ruhiger). Leichte Bewegung in Blätterrichtung: vorwärts nach links, zurück nach rechts.
 * prev = Fläche der alten Folie, inner = Fläche der neuen. Die alte bleibt unverändert an ihrem Platz im Dokument, bis sie
 * ausgeblendet ist: Umhängen würde ihre Animationen abbrechen bzw. neu starten (Balken springen, Häkchen hüpft noch einmal).
 * Während die alte Folie ausblendet, stehen die eigenen Animationen der neuen (Listen, Antworten …) still
 * (.swap-hold) – sie laufen erst los, wenn die neue Folie sichtbar wird.
 * swap = Merker der Bühne über die Wechsel hinweg (Zeitgeber, laufende Einblendung, Sperre).
 * gone = was nach dem Ausblenden mit der alten Fläche geschieht (Standard: entfernen; ein Video bleibt geladen)
 */
const SWAP_OUT = 380, SWAP_GAP = 70, SWAP_IN = 560;
const lessMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
function stageSwapReset(stage, swap) {
  clearTimeout(swap.holdT); clearTimeout(swap.delayT); clearTimeout(swap.endT);
  if (swap.inA) { const a = swap.inA; swap.inA = null; a.cancel(); }
  stage.style.removeProperty('--swap-delay');
  swap.busyUntil = 0;
}
function stageSwap(prev, inner, dir, swap, gone = () => prev.remove(), video = false) {
  const stage = inner.parentNode;
  // ohne Richtung (Countdown → Frage, Frage ↔ Wertung, Ende): nur kurz überblenden
  // Video ↔ Stopp: Das Bild tritt zurück, das Neue kommt aus der Tiefe nach vorn (und umgekehrt)
  const OUT = video ? 360 : dir ? SWAP_OUT : 240, GAP = dir ? SWAP_GAP : 40, IN = video ? 620 : dir ? SWAP_IN : 420;
  if (video) dir = 0;
  // Aussehen einfrieren: Was sich beim Wechsel am Beamer ändert (kleiner QR-Code, Leiste), darf die alte Folie nicht mehr
  // verschieben. Blendet sie selbst gerade noch ein (schnelles Weiterschalten), geht es vom sichtbaren Zustand aus weiter.
  const cs = getComputedStyle(prev), from = { transform: cs.transform, opacity: cs.opacity };
  prev.style.padding = cs.padding;
  const rt = prev.querySelector('.react-toggle');
  if (rt) { const t = getComputedStyle(rt).transform; rt.style.transition = 'none'; rt.style.transform = t; }
  prev.classList.add('st-ghost');
  prev.setAttribute('aria-hidden', 'true');
  prev.inert = true;
  const out = prev.animate([from, dir ? { transform: `translateX(${-dir * 4}%) scale(.97)`, opacity: 0 } : { transform: video ? 'scale(.94)' : from.transform, opacity: 0 }],
    { duration: OUT, easing: 'cubic-bezier(.4, 0, 1, 1)', fill: 'forwards' });
  stageSwapReset(stage, swap);
  let left = false;
  const leave = () => { if (left) return; left = true; gone(out); };
  if (+from.opacity < 0.01) leave(); // war noch gar nicht zu sehen
  else { out.finished.then(leave, leave); setTimeout(leave, OUT + GAP); }
  // währenddessen: Eingaben am Host sperren (bis die neue Folie fast steht) und Randanzeigen (Timer …) erst danach einblenden
  swap.busyUntil = performance.now() + OUT + GAP + IN * 0.75;
  stage.style.setProperty('--swap-delay', (OUT + GAP + 120) + 'ms');
  swap.delayT = setTimeout(() => stage.style.removeProperty('--swap-delay'), OUT + GAP + IN);
  inner.classList.add('swapping', 'swap-hold'); // eigene Einblende-Animation der Folie hier aus – der Übergang übernimmt
  // … und zwar dauerhaft: sonst startet sie nach dem Übergang noch einmal (Folie blitzt kurz leer auf)
  for (const c of inner.children) if (c.classList.contains('slide')) c.style.animation = 'none';
  // die neue Folie wartet unsichtbar, bis die alte ganz weg ist
  const inA = inner.animate(dir ? [{ transform: `translateX(${dir * 5}%) scale(.985)`, opacity: 0 }, { transform: 'none', opacity: 1 }]
    : [{ transform: video ? 'scale(.93)' : 'scale(.99)', opacity: 0 }, { transform: 'none', opacity: 1 }],
  { duration: IN, delay: OUT + GAP, easing: 'cubic-bezier(.16, 1, .3, 1)', fill: 'backwards' });
  swap.inA = inA;
  swap.holdT = setTimeout(() => inner.classList.remove('swap-hold'), OUT + GAP);
  // aufräumen, sobald fertig – zur Sicherheit auch per Zeitgeber (verdeckte Tabs melden das Ende nicht immer)
  const clear = () => { if (swap.inA === inA) { swap.inA = null; inner.classList.remove('swapping', 'swap-hold'); } };
  inA.finished.then(clear, clear);
  // steht die Animation still (Fenster im Hintergrund, schwache Grafik), die neue Folie trotzdem sicher zeigen
  swap.endT = setTimeout(() => { if (swap.inA === inA && inA.playState !== 'finished') inA.finish(); clear(); }, OUT + GAP + IN + 300);
}
/** Randanzeige der alten Folie (Timer, Abschnitt, Material …) weich ausblenden: eine Kopie bleibt kurz stehen, während das
 *  Original sofort weg ist oder schon den neuen Stand trägt. Vor dem Ändern aufrufen. */
function fadeOff(el, host = el && el.parentNode) {
  if (!el || !el.isConnected || lessMotion()) return;
  const cs = getComputedStyle(el);
  if (cs.display === 'none' || +cs.opacity < 0.01) return;
  const c = el.cloneNode(true);
  c.classList.add('fade-off');
  for (const a of ['role', 'aria-live', 'id']) c.removeAttribute(a);
  c.setAttribute('aria-hidden', 'true');
  c.inert = true;
  c.style.animation = 'none';
  host.append(c);
  const gone = () => c.remove();
  c.animate([{ opacity: cs.opacity }, { opacity: 0 }], { duration: 260, easing: 'ease-in', fill: 'forwards' }).finished.then(gone, gone);
  setTimeout(gone, 400);
}
/** Randanzeige zeigen/verstecken – beim Verstecken weich */
const hideSoft = (el, hidden) => { if (hidden && !el.hidden) fadeOff(el); el.hidden = hidden; };
/** Steuert eine Bühne anhand des Live-Zustands (Beamer und Referentenansicht) */
function createStageController(stageEl, { ctl, live, joinUrl, host, code, onVideoStop, onVideoChange, onCountdown, onTimerTick, onSfx, secHidden = () => false }) {
  let key = '', viz = null, overlay = null, vid = null, vidRaf = 0, cdTimer = 0, lastSt = null, lastIdx = null;
  let inner = h('div.st-inner'); // Fläche der aktuellen Folie – jede Folie/Frage bekommt eine eigene
  const swap = {};
  stageEl.append(inner);
  // Während der Fragen zu einem Video bleibt sein Player geladen, nur unsichtbar (parked): Neu laden hieße neue Werbung und neues Puffern.
  let parked = null, vidOff = null;
  function stopVideo() {
    cancelAnimationFrame(vidRaf);
    if (vidOff) { vidOff(); vidOff = null; }
    if (vid) { vid.destroy(); vid = null; }
    if (parked) { parked.el.remove(); parked = null; }
    if (onVideoChange) onVideoChange(null);
  }
  /** Laufendes Video beiseitelegen (el = seine Fläche) */
  function parkVideo(el, id) {
    cancelAnimationFrame(vidRaf);
    if (vidOff) { vidOff(); vidOff = null; }
    vid.pause();
    el.inert = true;
    parked = { el, id };
    if (onVideoChange) onVideoChange(null);
  }
  /** beiseitegelegtes Video verstecken, sobald es ausgeblendet ist (out = Ausblenden; danach sonst dauerhaft durchsichtig) */
  function hideParked(el, out) {
    if (out) out.cancel();
    if (parked?.el !== el) return; // läuft schon wieder
    el.classList.remove('st-ghost'); el.style.padding = '';
    el.classList.add('vid-parked');
  }
  /** Video ist vorbei und blendet mit seiner Folie aus: erst danach entladen */
  function releaseVideo() {
    const old = vid; vid = null;
    old.pause(); old.fade(0, 0);
    setTimeout(() => old.destroy(), 700);
    stopVideo();
  }
  /** Video abspielen und an den Haltepunkten sanft anhalten (Ton blendet aus, Bild tritt zurück) */
  const allowedVideos = new Set();
  function startVideo(st, q) {
    const stops = videoStops(st.questions, st.index);
    const from = st.videoPos || q.start || 0;
    // Wiedereinstieg: das Video startet etwas vor dem letzten Haltepunkt – der zählt dann nicht noch einmal
    const after = Math.max(from, st.videoAfter || 0);
    const resumed = after > from + 0.3;
    let player = vid, box;
    if (parked) {
      inner.remove(); inner = parked.el; parked = null;
      for (const a of inner.getAnimations()) a.cancel();
      inner.classList.remove('vid-parked', 'st-ghost'); inner.style.padding = ''; inner.removeAttribute('aria-hidden'); inner.inert = false;
      box = inner.querySelector('.vid-box');
      box.classList.remove('stopping');
      player.fade(0, 0); player.seek(from); player.play(); player.fade(100, 900); // Ton kommt mit dem Bild zurück
    } else {
      player = vid = videoPlayer(q.video, { start: from, autoplay: true, fadeIn: resumed ? 900 : 0,
        allowed: allowedVideos, skip: () => {
          const now = lastSt, index = afterVideoBlock(now.questions, now.index);
          if (index < now.questions.length) ctl('goto', { index });
          else if (now.local) ctl('end');
          else confirmBox('Sitzung für alle beenden?', 'Beenden').then(ok => { if (ok) ctl('end'); });
        } });
      box = h('div.vid-box' + (resumed ? '.resume' : ''), player.el);
      inner.replaceChildren(...[plain(q.title).trim() ? rich('h1.p-title.vid-title', q.title) : null, box].filter(Boolean));
    }
    let last = from, done = false, fading = null;
    const FADE = 0.7; // Sekunden vor dem Haltepunkt: Ton und Bild ausblenden
    const info = () => {
      const t = player.now();
      const nextStop = stops.find((s) => s.at > after + 0.3 && s.at > t - 0.05);
      return { player, t, nextStop, ended: done || player.ended || (!!q.end && t >= q.end) };
    };
    if (onVideoChange) onVideoChange(info);
    // läuft mit jedem Bild und mit jeder Meldung des Players (im verdeckten Fenster gibt es keine Bilder)
    const check = () => {
      if (done || vid !== player || parked) return;
      const t = player.now();
      if (player.state === 1) {
        const upcoming = stops.find((s) => s.at > after + 0.3 && last < s.at + 0.05 && s.at - t < FADE + 0.05 && t - s.at < 3);
        if (upcoming && !fading) {
          fading = upcoming;
          player.fade(0, Math.max(150, (upcoming.at - t) * 1000));
          box.classList.add('stopping');
        } else if (fading && Math.abs(t - fading.at) > 3) { fading = null; player.fade(100, 200); box.classList.remove('stopping'); } // weggespult
        // Haltepunkt erreicht (aber nicht weit darüber hinweggespult) → anhalten und Frage öffnen
        const hit = stops.find((s) => s.at > after + 0.3 && last < s.at && t >= s.at && t - s.at < 3);
        if (hit) {
          player.pause(); done = true;
          setTimeout(() => { if (done && vid === player) player.fade(100, 0); }, 250); // Lautstärke für das nächste Mal zurücksetzen
          if (onVideoStop) onVideoStop(hit);
          return;
        }
        if (q.end && t >= q.end) { player.pause(); done = true; return; }
      }
      last = t;
    };
    vidOff = player.on(check);
    const loop = () => { check(); if (!done) vidRaf = requestAnimationFrame(loop); };
    vidRaf = requestAnimationFrame(loop);
  }
  /** Lesezeit: Die Frage steht schon an ihrem Platz, die Antworten sind verdeckt, dort zählt der Timer herunter.
   *  Danach erscheinen die Antworten überall gleichzeitig – nichts verschiebt sich. */
  let reading = null;
  function syncReading(on, st, q) {
    if (reading && (!on || reading.inner !== inner)) {
      const { inner: was, timer, box } = reading;
      reading = null;
      timer.stop();
      was.classList.remove('rd-on');
      timer.el.remove();
      if (was === inner && box.isConnected) answersIn([box.matches('.gapv-bank') ? box : box.firstElementChild].filter(Boolean));
    }
    if (!on || reading) return;
    const box = inner.querySelector('.gapv-bank') || inner.querySelector('.p-viz'); // Lückentext gehört zur Frage und bleibt zu lesen
    if (!box) return;
    if (st.deadline) inner.classList.add('room-timer'); // gleich kommt oben rechts die Antwortzeit: Der Titel steht schon richtig
    const timer = readTimer(q, () => lastSt.startsAt || 0, { each: onCountdown, done: () => { if (lastSt) render(lastSt); } });
    reading = { inner, timer, box };
    inner.classList.add('rd-on');
    box.append(timer.el);
    timer.start();
  }
  /** Ansage am Video-Stopp „Gleich kommt eine Frage“; über der 3D-Welt danach auch die Lesezeit (dort gibt es keine Bühne mit der Frage) */
  function countdownView(st, q) {
    const num = h('div.cd-num');
    const el = h('div.cd-screen');
    let shown = 0, announcing = null;
    const read = () => {
      el.classList.add('reading'); el.classList.toggle('with-img', !!q.image);
      el.replaceChildren(
        rich('h1.p-title.q-box.cd-title' + cls(lenClass(q.title, 70, 150)), q.title || ' '),
        ...(q.image ? [h('div.cd-img', h('img', { src: mediaUrl(q.image), alt: '' }))] : []),
        h('div.cd-ring', num));
    };
    const tick = () => {
      const left = st.startsAt - serverTime();
      const ask = left > stopReadMs(q) + 60;
      if (ask !== announcing) {
        const first = announcing == null;
        announcing = ask;
        if (ask) { el.replaceChildren(stopAnnounce(q)); if (live && onSfx) onSfx('pop'); }
        else if (first || lessMotion()) read();
        else { // Ansage tritt zurück, die Frage rückt nach
          el.firstChild.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateY(-6%) scale(.96)' }], { duration: 220, easing: 'ease-in', fill: 'forwards' });
          setTimeout(() => { read(); for (const [i, x] of [...el.children].entries()) x.animate([{ opacity: 0, transform: 'translateY(1.2em)' }, { opacity: 1, transform: 'none' }], { duration: 420, delay: i * 70, easing: 'cubic-bezier(.16, 1, .3, 1)', fill: 'backwards' }); }, 220);
        }
      }
      const n = Math.ceil(left / 1000);
      if (!ask && n > 0 && n !== shown) {
        shown = n;
        const d = h('span', String(n));
        num.replaceChildren(d);
        if (onCountdown) onCountdown(n);
      }
      if (left > 0) cdTimer = setTimeout(tick, Math.min(ask ? Math.min(250, left - stopReadMs(q)) : 250, left));
    };
    tick();
    return el;
  }
  function render(st) {
    lastSt = st;
    const q = st.questions[st.index];
    applyAccent(stageEl, st.theme, st.design || null, q?.pinLight, q?.bgLight, q?.bgBlur);
    let k = st.phase === 'ended' ? 'ended' : st.teamPace && st.phase === 'open' ? 'pace' : st.leaderboard ? (st.mode === 'self' ? 'liveboard' : `board:${st.index}:${st.boardNo || 0}`) : st.index < 0 ? 'lobby' : `q:${st.index}:${q.id}`;
    if (st.arcade?.done) k = 'arcade:' + st.arcade.id;
    else if (st.miniBreak && !st.leaderboard) k = 'mini:' + q.id + ':' + st.miniBreak + ':' + q.mini + ':' + (st.miniPoll?.id || '');
    const cdLeft = k.startsWith('q:') && st.startsAt ? st.startsAt - serverTime() : 0;
    // 3D live: kein Lese-Countdown am Beamer (die Lesezeit steckt in der Antwortzeit) – nur der Video-Stopp zählt herunter
    // 2D: nur die Ansage am Video-Stopp ist eine eigene Ansicht, die Lesezeit läuft schon in der Ansicht der Frage
    const cdFor = !q || cdLeft <= 50 ? 0 : st.world ? (q.at == null ? 0 : cdLeft) : cdLeft > stopReadMs(q) + 60 ? cdLeft - stopReadMs(q) : 0;
    if (cdFor) k += ':cd';
    const reads = cdLeft > 50 && !cdFor && !st.world && k.startsWith('q:') && q.type !== 'content' && q.type !== 'video';
    if (k !== key) {
      // Übergang nur am 2D-Beamer, zwischen Folien/Fragen (nicht in der Referentenansicht, nicht bei Videos)
      const was = key;
      const isVid = q && q.type === 'video' && q.video && k.startsWith('q:');
      const wasVid = !!vid && !parked;
      const swapping = live && was && !k.startsWith('arcade:') && !lessMotion() && (isVid || wasVid || !st.world);
      // Richtung nur zwischen zwei Folien/Fragen; sonst (Countdown, Wertung, Lobby, Ende) wird übergeblendet
      const dir = lastIdx == null || !was.startsWith('q:') || !k.startsWith('q:') ? 0 : Math.sign(st.index - lastIdx);
      lastIdx = st.index;
      key = k; viz = null;
      clearTimeout(cdTimer);
      const prev = inner;
      // Gehört die nächste Ansicht noch zum laufenden Video (Haltepunkt, Rangliste dazwischen)? Dann bleibt der Player geladen.
      const vq = live && q && k !== 'ended' ? st.questions[isVid ? st.index : videoOf(st.questions, st.index)] : null;
      const keep = !!vid && !!vq && vq.video === vid.source && vq.id === (parked ? parked.id : was.split(':')[2]);
      if (!keep) { if (swapping && wasVid) releaseVideo(); else stopVideo(); } else if (!isVid && !parked) parkVideo(prev, vq.id);
      inner = h('div.st-inner');
      prev.after(inner);
      if (!swapping) {
        stageEl.querySelectorAll(':scope > .st-ghost').forEach((g) => { if (parked?.el === g) hideParked(g); else g.remove(); });
        if (parked?.el === prev) hideParked(prev); else prev.remove();
        stageSwapReset(stageEl, swap);
      }
      if (k.startsWith('arcade:')) {
        inner.replaceChildren(miniBoardView(st.arcade, live ? onSfx : null));
      } else if (k.startsWith('mini:')) {
        if (st.miniPoll) {
          const poll = MiniDemo.ballot(st.miniPoll);
          inner.replaceChildren(poll.el);
          viz = { update: (_, state) => poll.update(state.miniPoll) };
        } else inner.replaceChildren(miniBreakView(q, st, ctl));
      } else if (k.endsWith(':cd')) {
        inner.replaceChildren(countdownView(st, q));
        setTimeout(() => { if (lastSt && key === k) render(lastSt); }, cdFor + 30);
      } else if (live && q && q.type === 'video' && q.video && k.startsWith('q:')) {
        startVideo(st, q);
      } else if (k === 'ended') {
        inner.replaceChildren(st.sprintFinal || st.hasQuiz && (st.classScoring || st.top.length) ? boardView(st, true) : h('div.ended-screen', h('div', h('div.big-emoji', icon('sparkle')), h('h2', 'Danke fürs Mitmachen!'))));
        // Gefeiert wird nur am Ende – für die Sieger auf dem Podium: am Beamer als Siegerehrung (3 → 2 → 1)
        const pb = inner.querySelector('.pod-board');
        if (pb && live && !isCeremony(st)) podiumShow(pb, { sfx: onSfx });
        else if (live && st.hasQuiz && (st.classScoring || st.top.length) && !isCeremony(st)) setTimeout(() => confetti({ count: 220, y: 0.35 }), 900);
      } else if (k === 'liveboard') {
        if (st.sprintFinal) {
          const el = h('div.mg-stage');
          viz = { el, update: x => el.replaceChildren(boardView(x, false)) };
        } else if (st.classScoring) {
          const el = h('div.class-live');
          viz = { el, update: x => el.replaceChildren(teamBoardView(x.team, false, x.progress.done + ' von ' + x.participants.length + ' fertig')) };
        } else viz = liveBoardView();
        inner.replaceChildren(viz.el);
      } else if (k.startsWith('board')) {
        inner.replaceChildren(boardView(st, false));
      } else if (k === 'pace') {
        viz = paceStageView();
        inner.replaceChildren(viz.el);
      } else if (k === 'lobby') {
        viz = lobbyView(st, joinUrl, host, code, ctl);
        inner.replaceChildren(viz.el);
      } else {
        const c = stageContent(q, { ctl, live, stepped: true });
        viz = c.viz;
        inner.replaceChildren(...c.nodes);
      }
      if (swapping && prev !== inner) stageSwap(prev, inner, dir, swap, parked?.el === prev ? (out) => hideParked(prev, out) : undefined, isVid || wasVid);
    }
    // Gliederung: Abschnitt unten links
    syncSecBadge(stageEl, inner, k.startsWith('q:') && !secHidden() ? q : null, sectionList(st.outline, st.questions), live ? fadeOff : null);
    if (viz) viz.update(k === 'lobby' || k === 'liveboard' || k === 'pace' ? st : st.results || {}, st);

    showReveals(inner, st.step || 0);
    syncReading(reads, st, q);
    updateHud(st, reads ? k + ':cd' : k, q); // Randanzeigen erst mit den Antworten
    if (st.qaShown) {
      if (!overlay || overlay.dataset.id !== st.qaShown.id) {
        if (overlay) overlay.remove();
        overlay = h('div.qa-overlay', { 'data-id': st.qaShown.id }, h('small', qaIcon(), ' Frage ‹aus dem Kurs›'), ...inlineNodes(st.qaShown.text));
        stageEl.append(overlay);
      }
    } else if (overlay) { overlay.remove(); overlay = null; }
  }
  // ---- Anzeigen am Bühnenrand: Countdown oben rechts, Antworten / Teilnehmende unten rechts
  const hudTimer = h('div.hud-timer', { hidden: true });
  const hudCount = h('div.hud-count', { hidden: true });
  stageEl.append(hudTimer, hudCount);
  let timerKey = '', timerRaf = 0, countKey = '';
  function updateHud(st, k, q) {
    // Zähler
    let txt = null, kind = '';
    if (k === 'lobby') { txt = [h('span.ic', icon('people')), h('b', String(st.participants.length))]; kind = 'people'; }
    else if (k.startsWith('q:') && !k.endsWith(':cd') && q) {
      const asked = q.type === 'content' ? st.tasks.filter((t) => t.open) : [];
      if (asked.length) {
        const done = Math.min(...asked.map((t) => t.answered));
        txt = [st.phase === 'open' ? h('span.dot-live') : h('span.ic', icon('lock')), h('span.ic', icon('notes')), h('b', String(done)), h('span.of', '/ ' + st.participants.length)];
      } else if (q.type !== 'content' && q.type !== 'video') {
        txt = [h('span.ic', icon('ballot')), h('b', String(st.results ? st.results.answered : 0)), h('span.of', '/ ' + st.participants.length)];
      }
    }
    hudCount.hidden = !txt;
    hudCount.className = 'hud-count' + (kind ? ' ' + kind : '');
    if (txt) {
      const before = hudCount.textContent;
      hudCount.replaceChildren(...txt);
      if (countKey === k && before !== hudCount.textContent) hudCount.animate([{ transform: 'scale(1.18)' }, { transform: 'scale(1)' }], { duration: 300, easing: 'ease-out' });
      countKey = k;
    }
    // Countdown
    const running = st.deadline && st.phase === 'open' && !st.leaderboard && k.startsWith('q:') && !k.endsWith(':cd');
    const tk = running ? st.deadline + ':' + st.index : '';
    if (tk === timerKey) return;
    timerKey = tk;
    cancelAnimationFrame(timerRaf);
    if (!running || busy()) { if (live) fadeOff(hudTimer); hudTimer.hidden = true; } // nur verlängert: bleibt einfach stehen
    if (!running) return;
    // Platz neben dem Titel: gehört zu dieser Frage und bleibt, bis sie geht – auch wenn der Timer vorher abläuft
    inner.classList.add('room-timer');
    if (busy()) void hudTimer.offsetWidth; // Timer → Timer: der neue erscheint wie alle Randanzeigen erst mit seiner Frage
    const total = st.deadlineTotal || (q && q.time ? q.time * 1000 : 30000);
    const C = 2 * Math.PI * 42, ns = 'http://www.w3.org/2000/svg';
    const fg = document.createElementNS(ns, 'circle'), bgc = document.createElementNS(ns, 'circle');
    [fg, bgc].forEach((c) => { c.setAttribute('cx', 50); c.setAttribute('cy', 50); c.setAttribute('r', 42); });
    bgc.classList.add('bg'); fg.classList.add('fg');
    fg.setAttribute('stroke-dasharray', C);
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('viewBox', '0 0 100 100'); svg.append(bgc, fg);
    const num = h('span');
    hudTimer.replaceChildren(svg, num);
    hudTimer.hidden = false;
    let lastSec = -1;
    (function tick() {
      const l = Math.min(total, Math.max(0, st.deadline - serverTime()));
      fg.setAttribute('stroke-dashoffset', C * (1 - l / total));
      hudTimer.style.setProperty('--f', (l / total).toFixed(4));
      const sec = Math.ceil(l / 1000);
      if (sec !== lastSec) { lastSec = sec; num.textContent = sec; if (onTimerTick) onTimerTick(sec, st.deadline); }
      hudTimer.classList.toggle('low', l < 5000);
      if (l > 0) timerRaf = requestAnimationFrame(tick);
    })();
  }
  const busy = () => (swap.busyUntil || 0) > performance.now();
  return { render, destroy: () => { stopVideo(); if (reading) reading.timer.stop(); cancelAnimationFrame(timerRaf); clearTimeout(cdTimer); }, countEl: hudCount, busy };
}

function makeCtl(code, key) {
  let chain = Promise.resolve();
  const headers = key ? { 'X-Remote-Key': key } : {};
  return (action, extra = {}) => (chain = chain.then(() => api(`/api/sessions/${code}/control`, { body: { action, ...extra }, headers })).catch((e) => toast(e.message, 'error')));
}
/** Vor/Zurück mit Merken des Ziels (schnelles Klicken mit Presenter) */
/** Vorlauf an einem Video-Stopp: 2,6 s Ansage (samt Überblendung) und mindestens 5 s zum Lesen der Frage */
const STOP_LEAD = 7.6;
const stopReadMs = (q) => (q.at == null ? Infinity : readMsOf(q));
/** Ansage im Stil der Präsentation: Nach dem Video folgt eine Frage */
const stopAnnounce = (q) => h('div.stop-say', h('div.stop-badge-big', h('i'), h('i'), h('span', kindIcon(q))),
  h('h1.p-title.q-box', 'Gleich kommt eine Frage'), h('div.cd-kicker', qInfo(q).label));
/** Index des Videos, zu dem ein Stopp (Frage oder Folie) gehört (oder -1) */
function videoOf(questions, i) {
  if (!questions[i] || questions[i].at == null) return -1;
  for (let j = i - 1; j >= 0; j--) { if (questions[j].type === 'video') return j; if (questions[j].at == null) return -1; }
  return -1;
}
/** Index nach dem Video samt seinen Stopps */
function afterVideoBlock(questions, v) { let j = v + 1; while (questions[j] && questions[j].at != null && questions[j].type !== 'video') j++; return j; }

/** Vor/Zurück mit Merken des Ziels (schnelles Klicken mit Presenter); kennt Video-Quiz-Blöcke */
/** Hat sich der Ablauf bewegt (andere Folie, Wertung, Phase, Countdown)? – dann ist die Antwort auf Vor/Zurück da */
const taskSig = (st) => (st.tasks || []).map((t) => `${t.id}:${t.open ? 1 : 0}${t.asked ? 1 : 0}${t.seen ? 1 : 0}`).join(',') + '|' + (st.taskBig || '');
const navMoved = (a, b) => !a || !b || a.index !== b.index || a.leaderboard !== b.leaderboard || a.phase !== b.phase || a.startsAt !== b.startsAt || a.launchAt !== b.launchAt || a.step !== b.step || taskSig(a) !== taskSig(b);
/** Index nach Folie i samt ihrer Fragen zur Folie (die werden per „Frage stellen“ gestellt, nicht angeblättert) */
const afterTasks = (qs, i) => { let j = i + 1; if (qs[i] && qs[i].type === 'content') while (qs[j] && qs[j].during) j++; return j; };
/**
 * Weiter auf einer Folie mit gestellten Fragen: groß gezeigte offene Frage beenden (Ergebnis erscheint groß) bzw. zurück
 * zur Folie; offene Fragen beenden und die erste groß zeigen; noch nicht groß gezeigte Ergebnisse erst zeigen. null = weiterblättern.
 */
function taskStep(st, ctl) {
  const ts = st.tasks || [];
  const big = st.taskBig && ts.find((t) => t.id === st.taskBig);
  if (big) return big.open ? ctl('closeTask', { id: big.id, big: big.id }) : ctl('taskBig', { id: null });
  const open = ts.filter((t) => t.open);
  if (open.length) return ctl('closeTask', { all: true, big: open[0].id });
  const unseen = ts.find((t) => t.asked && !t.seen);
  if (unseen) return ctl('taskBig', { id: unseen.id });
  return null;
}
function taskLabel(st) {
  const ts = st.tasks || [];
  const big = st.taskBig && ts.find((t) => t.id === st.taskBig);
  if (big) return big.open ? ['Aufgabe beenden ', icon('stop')] : ['Zur Folie ', icon('play')];
  if (ts.some((t) => t.open)) return [ts.filter((t) => t.open).length > 1 ? 'Aufgaben beenden ' : 'Aufgabe beenden ', icon('stop')];
  if (ts.some((t) => t.asked && !t.seen)) return ['Ergebnis ', icon('eye')];
  return null;
}
function makeNav(P, ctl) {
  // Während ein Übergang läuft (oder die Antwort des Servers auf den letzten Schritt noch aussteht), nimmt der Host keine
  // weiteren Vor/Zurück an – sonst überlagern sich Animationen (schnelles Vor und Zurück)
  const locked = () => (P.busy && P.busy()) || (P.pend && Date.now() - P.pend < 1500);
  const sent = () => { P.pend = Date.now(); };
  const goTo = (i, pos, extra = {}) => { sent(); P.nav = i; P.navAt = Date.now(); P.stepOf = i; P.stepVal = extra.step || 0; ctl('goto', { index: i, ...(pos != null ? { pos } : {}), ...extra }); };
  const cur = () => (P.nav != null && Date.now() - P.navAt < 3000 ? P.nav : P.st.index);
  // Animationsschritt der Folie idx (schnelles Drücken: eigener Stand, bis der Server nachzieht)
  const curStep = (idx) => (P.stepOf === idx && Date.now() - P.navAt < 3000 ? P.stepVal : idx === P.st.index ? P.st.step || 0 : 0);
  const setStep = (idx, v) => { P.stepOf = idx; P.stepVal = v; P.navAt = Date.now(); P.nav = idx; ctl('step', { step: v }); }; // Punkte: kein Übergang, nicht sperren
  /** zur vorigen Folie: dort sind alle Punkte schon da (wie in PowerPoint) */
  const backTo = (i) => goTo(i, null, { step: revealSteps(P.st.questions[i]) });
  // nach der letzten Folie/Frage: Ende – mit Quiz direkt die Siegerehrung (Gold, Silber, Bronze), keine Rangliste davor
  function finish(st, idx) { if (idx === st.index) return ctl('end',{advance:true}); return undefined; }
  /** Nach einem Stopp weiter im Video v: etwas früher (Einstellung am Video), ohne dort erneut zu stoppen.
   *  Liegt der nächste Stopp an derselben Stelle (Folie, dann Frage), folgt er direkt; endet das Video dort, geht es danach weiter. */
  function resumeVideo(st, idx, v) {
    const qs = st.questions, q = qs[idx], n = qs[idx + 1], end = qs[v].end;
    if (n && n.at != null && n.type !== 'video' && n.at - q.at < 0.5) return goTo(idx + 1, null, { countdown: STOP_LEAD });
    if (end && end - q.at < 0.5) { const j = afterVideoBlock(qs, v); return j < qs.length ? goTo(j) : finish(st, idx); }
    return goTo(v, Math.max(qs[v].start || 0, q.at - rewindOf(qs[v])), { after: q.at });
  }
  /** nächste/vorige Folie ohne Videos (im eigenen Tempo laufen Videos nur auf den Geräten) */
  const stepFrom = (qs, i, dir) => { let j = i + dir; while (qs[j] && qs[j].type === 'video') j += dir; return j; };
  function next() {
    const st = P.st;
    if (!st || st.phase === 'ended' || locked()) return;
    if(st.arcade) {
      if(st.arcade.done) return ctl('arcadeClose',{id:st.arcade.id});
      // Erklärung steht: Countdown starten. Kurz nach der Ansage noch nicht, sonst überspringt ein doppelter Druck die Erklärung
      if(st.arcade.wait && serverTime()>st.arcade.from+700) return ctl('arcadeGo',{id:st.arcade.id});
      return;
    }
    const r = next2(st);
    if (r && typeof r.then === 'function' && P.st === st) sent(); // Wertung, Auflösen, Start … warten ebenfalls auf den Server
    return r;
  }
  function next2(st) {
    if (st.miniBreak && !st.leaderboard) {
      if (st.miniPoll) return toast('Die Spielwahl läuft noch.');
      if (st.miniBreak === 'pick') return toast('Wähle ein Spiel per Klick oder mit der Ziffer auf der Vorschau.');
      const q = st.questions[st.index];
      return startMini(ctl, q);
    }
    if(st.mode!=='self' && st.chancePending && st.phase==='closed') return ctl('chanceNow');
    const idx = cur();
    if (!st.leaderboard && idx >= 0 && !(st.startsAt && st.startsAt > serverTime() + 300)) {
      const n = revealSteps(st.questions[idx]), at = curStep(idx);
      if (at < n) return setStep(idx, at + 1); // nächster Punkt der Aufzählung
    }
    if (st.mode === 'self') {
      // Eigenes Tempo: frei blättern; Quiz erst auflösen; nach der letzten Folie zur Übersicht
      if (st.leaderboard) {
        if (idx < 0) return goTo(stepFrom(st.questions, -1, 1)); // Tabelle direkt nach dem Warteraum → erste Folie
        // Wertung → Beenden (Endstand). Sind noch nicht alle fertig, lieber nachfragen.
        const n = st.participants.length, d = st.progress ? st.progress.done : n;
        if (d < n) return confirmBox(`Erst ${d} von ${n} fertig. Trotzdem für alle beenden?`, 'Beenden').then((y) => y && ctl('end'));
        return ctl('end');
      }
      if (idx < 0 && st.hasQuiz) return ctl('leaderboard'); // aus dem Warteraum zuerst die Tabelle, danach die erste Folie
      const q = st.questions[idx];
      if (idx === st.index && isScored(q) && st.phase === 'open') return ctl('reveal');
      const j = stepFrom(st.questions, idx, 1);
      if (j >= st.questions.length) return st.hasQuiz ? ctl('leaderboard') : st.test ? undefined : goTo(-1); // nach der letzten Folie: Live-Wertung
      return goTo(j);
    }
    const qs = st.questions;
    const q = qs[idx];
    // Rangliste nach einem Minispiel: weiter zur gemerkten Stelle bzw. zurück zur Folie
    if (st.boardGo && idx === st.index) { const { index, pos, ...extra } = st.boardGo; return index == null ? ctl('leaderboard') : goTo(index, pos, extra); }
    // Minispiel ohne Präsentation: starten (eigener Countdown) bzw. Aufgabe auflösen → Rangliste → Warteraum
    if (st.game) {
      if (st.phase === 'lobby') return ctl('arcade');
      if (st.phase === 'open') return ctl('close');
      return padBoardNext(st) ? ctl('leaderboard') : goTo(-1);
    }
    // Start = 10-s-Countdown (3D: danach öffnet sich das Tor zur ersten Frage); während er läuft: sofort los
    if (st.index < 0 && idx < 0 && st.phase === 'lobby' && qs.length) return ctl('launch', st.launchAt ? { now: true } : {});
    if (idx === st.index && st.startsAt && st.startsAt > serverTime() + 300 && st.phase === 'open') return ctl('startNow');
    if (idx === st.index && q && q.type === 'content' && !st.leaderboard) { const r = taskStep(st, ctl); if (r) return r; } // Fragen zur Folie: erst Ergebnis zeigen
    if (idx === st.index && st.phase === 'held' && !st.leaderboard) return ctl('reveal'); // Ergebnisfolie einer Frage zur Folie: erst auflösen
    if (idx === st.index && isScored(q) && !q.during && st.phase === 'open') {
      // erst auflösen – ein zweiter schneller Druck (Antwort des Servers steht noch aus) geht dann weiter
      if (!(P.closing === idx && Date.now() - P.closingAt < 3000)) { P.closing = idx; P.closingAt = Date.now(); return ctl('close'); }
    }
    const v = videoOf(qs, idx);
    if (st.leaderboard && idx === st.index) { if (v >= 0) return resumeVideo(st, idx, v); if (idx >= qs.length - 1) return finish(st,idx); return goTo(idx + 1); }
    // Rangliste nach jeder Frage (Startoption): aufgelöste Quizfrage → Rangliste (nicht nach der letzten – dann Siegerehrung)
    if (boardNext(st, idx)) return ctl('leaderboard');
    if (q && q.type === 'video' && idx === st.index) {
      // Weiter im Video = zum nächsten Haltepunkt springen bzw. nach dem Video weitermachen
      const now = P.video ? P.video() : null;
      const t = Math.max(now ? now.t : st.videoPos, st.videoAfter || 0);
      const stop = videoStops(qs, idx).find((s) => s.at > t + 0.3);
      if (stop) return goTo(stop.index, null, { countdown: STOP_LEAD });
      const after = afterVideoBlock(qs, idx);
      return after < qs.length ? goTo(after) : finish(st, idx);
    }
    if (v >= 0 && idx === st.index) return resumeVideo(st, idx, v);
    const j = afterTasks(qs, idx); // Fragen zur Folie überspringen
    if (j >= qs.length) return finish(st, idx);
    goTo(j);
  }
  function prev() {
    const st = P.st;
    if (!st || st.arcade || st.phase === 'ended' || locked()) return;
    if (st.leaderboard) { sent(); return ctl('leaderboard'); }
    if (st.launchAt && st.index < 0) return ctl('launch', { cancel: true }); // Start-Countdown abbrechen
    const idx = cur();
    if (st.mode !== 'self' && idx === st.index && st.taskBig) { sent(); return ctl('taskBig', { id: null }); } // groß gezeigte Frage: zurück zur Folie
    if (idx >= 0 && curStep(idx) > 0 && revealSteps(st.questions[idx])) return setStep(idx, curStep(idx) - 1); // Punkt zurücknehmen
    if (st.test && stepFrom(st.questions, idx, -1) < 0) return; // Test: vor der ersten Folie kommt kein Warteraum
    if (st.mode === 'self') { if (idx >= 0) backTo(Math.max(-1, stepFrom(st.questions, idx, -1))); return; }
    const qs = st.questions;
    const v = videoOf(qs, idx);
    if (v >= 0) {
      // zurück ins Video: ab dem vorherigen Haltepunkt (bzw. Videostart) bis zu dieser Frage noch einmal
      const before = videoStops(qs, v).filter((s) => s.at < qs[idx].at).pop();
      return goTo(v, before ? before.at : qs[v].start || 0);
    }
    if (st.local && idx === 0) return;
    if (idx > -1) { let j = idx - 1; while (j > 0 && qs[j] && qs[j].during) j--; backTo(j); } // Fragen zur Folie überspringen → zur Folie
  }
  return { next, prev, goTo };
}
/** Fortschritt der Klasse im eigenen Tempo (0–1) */
function classProgress(st) {
  const n = st.participants.length, steps = Math.max(1, (st.progress && st.progress.steps) || 1);
  if (!n) return 0;
  return st.participants.reduce((a, p) => a + (p.done ? steps : Math.max(0, (p.step || 1) - 1)), 0) / (n * steps);
}
/** 30-s-Countdown von Hand: für offene Fragen/Folien mit Fragen, die keinen eigenen Timer haben */
function canTimer(st, q) {
  if (st.mode === 'self') return false;
  if (!q || st.index < 0 || st.leaderboard || st.phase !== 'open' || q.type === 'video') return false;
  if (st.startsAt && st.startsAt > serverTime()) return false;
  if (isScored(q) && q.time && !q.during) return false;
  if (q.type === 'content' && !st.tasks.length) return false;
  return true;
}
/** Siegerehrung in 3D: Quiz mit Punkten, einzeln gewertet (nicht Teams/Klasse), am Ende */
function isCeremony(st) {
  return !!(st && st.world && st.phase === 'ended' && st.hasQuiz && st.top && st.top.length && !st.teams && !st.coop);
}
/** Live mit „Rangliste nach jeder Frage“: kommt nach dieser (aufgelösten) Quizfrage jetzt die Rangliste? */
function boardNext(st, idx = st.index) {
  const q = st.questions[idx];
  return !!(st.boardEach && st.mode !== 'self' && !st.leaderboard && !st.boardDone && idx === st.index && q && isScored(q) && !q.during
    && st.phase !== 'open' && (idx < st.questions.length - 1 || videoOf(st.questions, idx) >= 0));
}
/** Minispiel ohne Präsentation: Nach einem Rätsel kommt die Rangliste (der Ampelstart zeigt seine Zeiten schon selbst) */
const padBoardNext = (st) => !st.leaderboard && !!st.questions[st.index] && st.questions[st.index].mini !== 'sprint';
function nextLabel(st, videoInfo) {
  if (st.miniPoll) return ['Spielwahl läuft ', icon('timer')];
  if (st.miniBreak && !st.leaderboard) return st.miniBreak === 'pick' ? ['Spiel wählen ', icon('dices')] : ['Spiel starten ', icon('play')];
  if(st.mode!=='self' && st.chancePending && st.phase==='closed') return ['Zweite Chance ', icon('play')];
  if (st.boardGo) return [st.boardGo.index == null ? 'Zurück zum Quiz ' : 'Weiter ', icon('play')];
  const q = st.questions[st.index];
  const steps = revealSteps(q);
  if (!st.leaderboard && st.phase !== 'ended' && (st.step || 0) < steps) return ['Weiter ' + ((st.step || 0) + 1) + '/' + steps + ' ', icon('play')];
  if (st.mode === 'self' && st.phase !== 'ended') {
    if (st.leaderboard) return st.index < 0 ? ['Folien ', icon('play')] : ['Beenden ', icon('flag')];
    if (st.index < 0) return st.hasQuiz ? ['Wertung ', icon('trophy')] : ['Folien ', icon('play')];
    if (isScored(q) && st.phase === 'open') return ['Auflösen ', icon('check')];
    let j = st.index + 1;
    while (st.questions[j] && st.questions[j].type === 'video') j++;
    return j >= st.questions.length ? (st.hasQuiz ? ['Wertung ', icon('trophy')] : ['Übersicht ', icon('layout-grid')]) : ['Weiter ', icon('play')];
  }
  if (st.game) return st.phase === 'lobby' ? ['Minispiel starten ', icon('play')] : st.phase === 'open' ? ['Auflösen ', icon('check')] : padBoardNext(st) ? ['Rangliste ', icon('trophy')] : ['Zum Warteraum ', icon('groups')];
  if (st.index < 0) return st.launchAt ? ['Sofort los ', icon('fast-forward')] : ['Start (10 s) ', icon('play')];
  if (st.startsAt && st.startsAt > serverTime() + 300 && st.phase === 'open' && !st.leaderboard) return ['Los ', icon('play')];
  if (isScored(q) && !q.during && st.phase === 'open' && !st.leaderboard) return ['Auflösen ', icon('check')];
  if (st.phase === 'held' && !st.leaderboard) return isScored(q) ? ['Auflösen ', icon('check')] : ['Ergebnis ', icon('eye')];
  if (q && q.type === 'content' && !st.leaderboard) { const l = taskLabel(st); if (l) return l; }
  if (q && q.type === 'video' && !st.leaderboard) {
    const t = Math.max(videoInfo ? videoInfo.t : st.videoPos, st.videoAfter || 0);
    if (videoStops(st.questions, st.index).some((s) => s.at > t + 0.3)) return ['Zum Stopp ', icon('skip-forward')];
  }
  if (boardNext(st)) return st.coop ? ['‹Kursstand› ', icon('handshake')] : st.teams ? ['Teamwertung ', icon('flag')] : ['Rangliste ', icon('trophy')];
  if (q && videoOf(st.questions, st.index) >= 0) {
    const n = st.questions[st.index + 1];
    return n && n.at != null && n.type !== 'video' && n.at - q.at < 0.5 ? ['Weiter ', icon('play')] : [icon('play'), ' Video weiter'];
  }
  if (afterTasks(st.questions, st.index) >= st.questions.length) return st.hasQuiz ? ['Siegerehrung ', icon('trophy')] : 'Beenden';
  return ['Weiter ', icon('play')];
}
const usesMath = (qs) => qs.some((q) => hasMath(q.title) || hasMath(q.text) || (q.options || []).some(hasMath));

// ===================================================== Übersicht
/** Kopfzeile: Logo, optional etwas in der Mitte (z. B. die Tabs der Übersicht), rechts „?“ (tour = Tutorial der Ansicht) und das Konto-Menü */
function topbar(center = null, tour = null, notes = null) {
  if (window.LocalWork) return h('header.t-top', logo(), center, LocalWork.controls(tour));
  return h('header.t-top', logo(), center, h('div.right', tour ? tourBtn(tour) : null, notes,
    h('button.btn.icon.ghost.join-btn', { type: 'button', 'data-tour': 'top.join', title: 'Sitzung beitreten', 'aria-label': 'Sitzung beitreten', onclick: (e) => joinSession(e.currentTarget) }, icon('qr')),
    h('button.btn.primary.acct-btn', { 'data-tour': 'top.account', onclick: (e) => accountMenu(e.currentTarget), title: canConnectAI() ? 'Konto, KI verbinden, Darstellung, Abmelden' : 'Konto, Darstellung, Abmelden', 'aria-haspopup': 'menu' }, avatar(user.name, user.play?.avatar), h('span.hide-sm', firstName(user) || 'Konto'), h('span.acct-caret', { 'aria-hidden': 'true' }, icon('down')))));
}
/** Kleines Aufklappmenü an einem Button: items = [[icon, label, fn, danger?]], null = Trennlinie, Element = eigener Inhalt */
function menuAt(anchor, items, host) {
  const old = $('.menu-pop');
  if (old) { const same = old._anchor === anchor; old._close(); if (same) return; }
  const m = h('div.menu-pop', { role: 'menu' }, items.map((it) => {
    if (!it) return h('div.menu-sep', { role: 'separator' });
    if (it instanceof Node) return it;
    // reicher Eintrag: { ic, label, hint, tone, fn, dim, warn } → farbige Symbolkachel, Titel und Kurzbeschreibung
    if (!Array.isArray(it)) return h('button.menu-rich' + (it.dim ? '.dim' : '') + (it.warn ? '.warn' : ''), { type: 'button', role: 'menuitem', 'data-tone': it.tone || null, 'data-tour': it.tour || null, onclick: () => { m._close(); it.fn(); } },
      h('span.mr-ic', { 'aria-hidden': 'true' }, it.ic), h('span.mr-tx', h('b', it.label), it.hint ? h('small', it.hint) : null));
    const [ic, label, fn, danger] = it;
    return h('button.menu-item' + (danger ? '.danger' : ''), { type: 'button', role: 'menuitem', onclick: () => { m._close(); fn(); } }, h('span', ic), label);
  }));
  popAt(anchor, m, host);
}
/** Aufklappmenü m am Knopf anchor zeigen (unter oder über dem Knopf), schließt bei Klick daneben und Esc */
function popAt(anchor, m, host = popHost()) {
  m._anchor = anchor;
  host.append(m);
  const r = anchor.getBoundingClientRect();
  const mw = m.offsetWidth;
  // unter dem Knopf, wenn es passt – sonst auf der Seite mit mehr Platz (lange Menüs scrollen statt abgeschnitten zu werden)
  const spaceBelow = innerHeight - r.bottom - 14, spaceAbove = r.top - 14;
  const below = m.offsetHeight <= spaceBelow || spaceBelow >= spaceAbove;
  m.style.maxHeight = Math.max(120, below ? spaceBelow : spaceAbove) + 'px';
  const mh = m.offsetHeight;
  m.style.left = Math.max(8, Math.min(innerWidth - mw - 8, r.right - mw)) + scrollX + 'px';
  m.style.top = (below ? r.bottom + 6 : r.top - mh - 6) + scrollY + 'px';
  const onDoc = (e) => { if (!m.contains(e.target) && !anchor.contains(e.target)) close(); };
  const onKey = (e) => { if (e.key === 'Escape') { close(); anchor.focus(); } };
  function close() { m.remove(); document.removeEventListener('pointerdown', onDoc, true); document.removeEventListener('keydown', onKey, true); removeEventListener('hashchange', close); }
  m._close = close;
  setTimeout(() => { document.addEventListener('pointerdown', onDoc, true); document.addEventListener('keydown', onKey, true); addEventListener('hashchange', close); });
  m.querySelector('button')?.focus();
}
/** Farbfelder der Gliederung zur Auswahl */
const colorDots = (cur, onPick) => SEC_COLOR_GROUPS.flatMap(([group, keys]) => [h('small.ol-group', group),
  ...keys.map((k) => [k, (SEC_COLORS.find(([c]) => c === k) || [k, k])[1]]).map(([k, label]) => h('button.ol-color' + (cur === k ? '.on' : ''), {
    type: 'button', role: 'radio', 'aria-checked': String(cur === k), title: label, 'aria-label': label, style: secColor({ color: k }), onclick: () => onPick(k),
  }, icon('check')))]);
/** Runder Farbknopf eines Abschnitts s: öffnet die Farbauswahl als kleine Sprechblase */
function colorBtn(s, name, onChange) {
  const b = h('button.ol-dot', { type: 'button', title: 'Farbe wählen', 'aria-label': `Farbe von ${name} wählen`, 'aria-haspopup': 'true', style: secColor(s) }, icon('palette'));
  b.onclick = () => {
    const old = $('.menu-pop');
    if (old) { const same = old._anchor === b; old._close(); if (same) return; }
    const m = h('div.menu-pop.color-pop', { role: 'radiogroup', 'aria-label': 'Farbe' }, colorDots(s.color, (k) => { s.color = k; for (const [p, v] of Object.entries(secColor({ color: k }))) b.style.setProperty(p, v); m._close(); b.focus(); if (onChange) onChange(); }));
    popLeft(b, m);
    m.querySelector('.on').focus();
  };
  return b;
}
/** wie popAt, aber linksbündig am Knopf */
function popLeft(anchor, m) {
  popAt(anchor, m);
  m.style.left = Math.max(8, Math.min(innerWidth - m.offsetWidth - 8, anchor.getBoundingClientRect().left - 6)) + scrollX + 'px';
}
/** Nächste noch nicht benutzte Abschnittsfarbe */
const freeColor = (secs) => SEC_SUGGEST.find((k) => !secs.some((s) => s.color === k)) || SEC_SUGGEST[secs.length % SEC_SUGGEST.length];
// 3D-Ereignisse (Erdbeben, Eis, …): Liste ohne three.js nachladen, Knopf für Leiste und Fernbedienung
let EVL = null, evlLoading = null;
function loadEventList(then) {
  if (EVL) return EVL;
  if (!evlLoading) evlLoading = import(platformAsset('/world/event-list.js')).then((m) => { EVL = m; if (then) then(); }).catch((e) => console.error(e));
  return null;
}
/** Ereignisse, die gerade passen: live die der aktuellen Landschaft, im eigenen Tempo alle (mit Landschaft) */
function eventItems(st, ctl) {
  if (!EVL) return [];
  const self = st.mode === 'self';
  const list = self ? EVL.EVENTS : EVL.eventsFor(st.stop?.biome || EVL.biomeIdAt(st.index));
  const chance=st.chancePending?'Zweite Chance zurücknehmen':'Zweite Chance nach dieser Aufgabe';
  return [...(st.phase==='lobby'||st.leaderboard||st.secondChance?[]:[[icon('reset'),chance,()=>ctl('event',{kind:'secondChance',cancel:!!st.chancePending})]]),
    ...list.map((e) => [icon(e.controlIcon || 'zap'), e.name + (self && e.biome ? ` (nur ${EVL.BIOME_NAMES[e.biome]})` : '') + ' – 20 s', () => ctl('event', { kind: e.id })])];
}
/** Knopf: läuft ein Ereignis → beenden, sonst Auswahl öffnen */
function eventButton(st, ctl, rerender) {
  if (!st.world || st.phase === 'ended') return null;
  if(st.secondChance) return h('span.self-chip',icon('reset'), ' Zweite Chance');
  if(st.chancePending) return h('button.btn.on',{onclick:()=>ctl('event',{kind:'secondChance',cancel:true}),title:'Vormerkung zurücknehmen'},icon('reset'), ' Zweite Chance vorgemerkt', icon('close'));
  const ev = st.wEvent;
  if (!loadEventList(rerender)) return null;
  if (ev && EVL.EVENT_BY_ID[ev.kind]) {
    const d = EVL.EVENT_BY_ID[ev.kind];
    return h('button.btn.on', { onclick: () => ctl('event', { kind: '' }), title: `${d.name} beenden` }, icon(d.controlIcon || 'zap'), h('span.lbl-wide', ' ' + d.name), icon('stop'));
  }
  const b = h('button.btn', { title: 'Ereignis auslösen: Erdbeben, Sturm, Nebel … (20 Sekunden)', 'aria-haspopup': 'menu' }, icon('zap'), h('span.lbl-wide', ' Ereignis'));
  b.onclick = () => menuAt(b, eventItems(st, ctl));
  return b;
}
const COVERS = [['var(--brand)', 'var(--pink)'], ['#14b8a6', '#2f80ff'], ['#ff9f1c', '#ff4f8b'], ['#2f80ff', '#9b51e0'], ['#16c172', '#14b8a6'], ['#e0457b', '#ff9f1c']];

/** Play-Dreieck, optisch mittig (ein Schrift-▶ wirkt in runden Knöpfen nach links versetzt) */
const playIcon = () => h('span.play-ic', { 'aria-hidden': 'true' });
/** Kennzeichnung gemeinsamer Präsentationen: fremde Sammlung („von …“) bzw. eigene mit Mitarbeitenden */
function teamBadge(s) {
  if (s.blocked) return h('span.team-badge.blocked', { title: `Von der Administration gesperrt. Grund: ${s.blocked}` }, icon('ban'), ' Gesperrt');
  if (s.sharedBy) return h('span.team-badge.from', { title: `Gemeinsame Präsentation – gehört ${s.sharedBy}, nicht deiner Sammlung` }, icon('people'), ' von', s.sharedBy);
  if (s.members) return h('span.team-badge', { title: `Gemeinsam mit ${s.members} ${s.members === 1 ? '‹Lehrkraft:Konto›' : '‹Lehrkräften›'}` }, icon('people'), ' +', String(s.members));
  return null;
}
/** Runder Kreis mit Initialen, Farbe aus der ID (Lehrkräfte) */
function personAva(key, name) {
  const ini = String(name || '?').split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join('');
  return h('span.pick-ava', { 'aria-hidden': 'true', style: { '--h': [...String(key)].reduce((x, ch) => (x * 31 + ch.charCodeAt(0)) % 360, 7) } }, ini);
}
/** Präsentation (auch eine gemeinsame) als eigene Kopie in die eigene Sammlung */
async function copyToMine(sid, msg = 'Kopie in deinen Präsentationen') {
  try {
    const full = await api('/api/surveys/' + sid);
    const c = await api('/api/surveys', { body: { ...full, title: full.title + ' (Kopie)', dir: lastDir } });
    toast(msg, 'ok');
    return c;
  } catch (e) { toast(e.message, 'error'); return null; }
}
/** Gemeinsame Präsentation verlassen (verschwindet aus der eigenen Übersicht) */
async function leaveShared(sid, title) {
  if (!(await confirmBox(`Zusammenarbeit an „${plain(title)}“ verlassen? Die Präsentation verschwindet aus deiner Übersicht – für eine eigene Fassung vorher eine Kopie machen.`, 'Verlassen'))) return false;
  try { await api(`/api/surveys/${sid}/leave`, { body: {} }); toast('Zusammenarbeit verlassen'); return true; } catch (e) { toast(e.message, 'error'); return false; }
}

/** Umschalter Kacheln ↔ Liste (pro Bereich auf dem Gerät gemerkt): Die Markierung gleitet hinüber */
let viewMoved = null; // gerade umgeschaltet: { key, at }
function viewSwitch(key, onChange) {
  const box = h('div.seg.view-switch', { 'data-tour': 'view.switch', role: 'group', 'aria-label': 'Ansicht' }, h('i.vs-pill', { 'aria-hidden': 'true' }));
  const mark = (cur) => {
    box.dataset.on = cur;
    for (const b of box.querySelectorAll('button')) { b.classList.toggle('on', b.dataset.view === cur); b.setAttribute('aria-pressed', String(b.dataset.view === cur)); }
  };
  box.append(...[['cards', icon('layout-grid'), 'Kacheln', 'Kachelansicht'], ['list', icon('list'), 'Liste', 'Listenansicht']].map(([k, ic, label, title]) =>
    h('button', { type: 'button', title, 'data-view': k, onclick: () => { if (store.get(key, 'cards') === k) return; store.set(key, k); viewMoved = { key, at: performance.now() }; mark(k); onChange(); } }, ic, h('span.hide-sm', label))));
  const cur = store.get(key, 'cards');
  mark(cur);
  // Gruppenordner zeichnen beim Umschalten die ganze Seite neu: Der neue Umschalter beginnt auf der alten Seite und gleitet von dort
  if (viewMoved?.key === key && performance.now() - viewMoved.at < 300) {
    mark(cur === 'list' ? 'cards' : 'list');
    requestAnimationFrame(() => requestAnimationFrame(() => mark(store.get(key, 'cards'))));
  }
  return box;
}
const SURVEY_SORTS = {
  title: (a, b) => plain(a.title).localeCompare(plain(b.title), 'de', { sensitivity: 'base' }),
  group: (a, b) => String(a.group || '').localeCompare(String(b.group || ''), 'de', { sensitivity: 'base' }),
  count: (a, b) => a.count - b.count,
  createdAt: (a, b) => (a.createdAt || 0) - (b.createdAt || 0),
  updatedAt: (a, b) => (a.updatedAt || 0) - (b.updatedAt || 0),
};
function typeIcons(s) { return s.types.map((t) => icon(TYPE_INFO[t]?.icon || 'qa')); }
/** Listenansicht mit Details – Spaltenköpfe sortieren (auf- und absteigend, gemerkt) */
// ---- KI-Freigabe: Die verbundene KI sieht und ändert nur Präsentationen, die hier für 2 Stunden freigegeben sind (Server: mcp.js)
let kiLinked = false; // ist eine KI verbunden? Nur dann bieten die Menüs die Freigabe an
const canConnectAI = () => !!user && !user.pupil && !window.LocalWork && navigator.onLine && !window.lessonStore?.offline();
async function loadKiLinked() {
  if (!canConnectAI()) { kiLinked = false; return; }
  try { kiLinked = (await api('/api/connector')).connections.length > 0; }
  catch { kiLinked = false; }
}
// in einem anderen Tab verbunden → beim Zurückkehren anbieten
window.addEventListener('focus', () => { if (user && !user.pupil && !kiLinked) loadKiLinked(); });
const kiOpen = (s) => (s.aiUntil || 0) > Date.now();
function kiLeft(until) {
  const min = Math.ceil((until - Date.now()) / 60e3), std = Math.floor(min / 60);
  return [std ? std + ' Std.' : '', min % 60 ? (min % 60) + ' Min.' : ''].filter(Boolean).join(' ');
}
/** Freigeben oder beenden; s.aiUntil ist danach aktuell */
async function setKi(s, on) {
  if (!canConnectAI()) return toast('Dafür brauchst du eine Verbindung zur Plattform.', 'error');
  try {
    s.aiUntil = (await api(`/api/surveys/${s.id}/ki`, { method: on ? 'POST' : 'DELETE' })).aiUntil;
    toast(on ? 'Für 2 Stunden für die KI freigegeben' : 'KI-Freigabe beendet', 'ok');
  } catch (e) { toast(e.message, 'error'); }
}
/** Menüeintrag zum Umschalten (null, wenn es nichts anzubieten gibt) */
function kiItem(s, done) {
  if (!canConnectAI()) return null;
  if (kiOpen(s)) return [icon('sparkle'), 'KI-Freigabe beenden', async () => { await setKi(s, false); done(); }];
  return kiLinked ? [icon('sparkle'), 'Für KI freigeben (2 Std.)', async () => { await setKi(s, true); done(); }] : null;
}
/** Kennzeichen mit Restzeit; Antippen öffnet „beenden“ und „verlängern“ */
function kiBadge(s, done) {
  if (!canConnectAI() || !kiOpen(s)) return null;
  const left = h('span.ki-left', kiLeft(s.aiUntil));
  return h('button.ki-badge', { type: 'button', 'data-until': s.aiUntil, 'aria-haspopup': 'menu', title: 'Deine KI darf diese Präsentation ansehen und ändern', 'aria-label': 'Für KI freigegeben – Freigabe ändern',
    onclick: (e) => { e.stopPropagation(); menuAt(e.currentTarget, [
      [icon('close'), 'KI-Freigabe beenden', async () => { await setKi(s, false); done(); }],
      [icon('clock'), 'Wieder auf 2 Std. verlängern', async () => { await setKi(s, true); done(); }],
    ]); } }, icon('sparkle'), h('span', 'KI'), left);
}
// Restzeit weiterzählen, abgelaufene Kennzeichen entfernen
setInterval(() => document.querySelectorAll('.ki-badge').forEach((b) => {
  const until = Number(b.dataset.until);
  if (until <= Date.now()) b.remove(); else b.querySelector('.ki-left').textContent = kiLeft(until);
}), 15e3);

function surveyTable(items, { key, folder = false, start, more, onSort, decorate }) {
  const sort = store.get(key + ':sort', { by: 'updatedAt', dir: -1 });
  const by = SURVEY_SORTS[sort.by] ? sort.by : 'updatedAt';
  const rows = [...items].sort((a, b) => SURVEY_SORTS[by](a, b) * (sort.dir > 0 ? 1 : -1) || (b.updatedAt || 0) - (a.updatedAt || 0));
  const head = (k, label, cls) => h('div.st-c' + cls, { role: 'columnheader', 'aria-sort': by === k ? (sort.dir > 0 ? 'ascending' : 'descending') : 'none' },
    h('button.st-sort' + (by === k ? '.on' : ''), { type: 'button', title: 'Sortieren nach ' + label, onclick: () => {
      store.set(key + ':sort', { by: k, dir: by === k ? -sort.dir : (k === 'title' || k === 'group' ? 1 : -1) });
      onSort();
    } }, label, h('span.st-arrow', by === k ? (sort.dir > 0 ? '▲' : '▼') : '')));
  const open = (s) => (s.local ? s.use('edit') : go('#/edit/' + s.id));
  const row = (s, i) => {
    const th = h('div.st-thumb', { onclick: () => open(s), title: window.lessonStore?.readOnly(s) ? 'Ansehen' : 'Bearbeiten', style: { '--a': COVERS[i % COVERS.length][0], '--b': COVERS[i % COVERS.length][1] } });
    if (s.first) th.append(coverThumb(s));
    if (s.levels) th.append(lvDots(s.levels)); // Handy: Stufen als Etikett auf dem Vorschaubild statt in der Textzeile
    const el = h('div.st-row' + (s.sharedBy ? '.shared' : ''), { 'data-tour': 'card.item', role: 'row', style: { '--i': Math.min(i, 12) } },
      h('div.st-c.st-pic', { role: 'cell' }, th),
      h('div.st-c.st-title', { role: 'cell' },
        h('a', { href: s.local ? '#/' : '#/edit/' + s.id, onclick: s.local ? (e) => { e.preventDefault(); open(s); } : null }, plain(s.title) || 'Ohne Titel'),
        teamBadge(s), storageLabel(s),
        window.lessonStore?.readOnly(s) ? h('small', 'Nur ansehen') : null,
        h('small.st-sub', lvDots(s.levels), folder ? [icon('people'), ' ', s.group, ' · '] : null, contentLabel(s), ' · ', relTime(s.updatedAt))),
      folder ? h('div.st-c.st-group', { role: 'cell' }, s.group) : null,
      folder ? h('div.st-c.st-code', { role: 'cell' }, h('span.fold-code', s.code)) : null,
      h('div.st-c.st-count', { role: 'cell' }, h('span', lvDots(s.levels), contentLabel(s)), h('small.st-types', { title: 'Enthaltene Typen' }, typeIcons(s))),
      h('div.st-c.st-date.st-created', { role: 'cell', title: s.createdAt ? new Date(s.createdAt).toLocaleString('de-DE') : '' }, dayDE(s.createdAt)),
      h('div.st-c.st-date', { role: 'cell', title: new Date(s.updatedAt).toLocaleString('de-DE') }, relTime(s.updatedAt)),
      h('div.st-c.st-acts', { role: 'cell' },
        h('button.btn.primary.icon', { 'data-tour': 'card.start', onclick: () => start(s), disabled: !s.count, title: 'Starten', 'aria-label': 'Starten' }, playIcon()),
        h('button.btn.icon.more', { 'data-tour': 'card.more', title: 'Mehr', 'aria-label': 'Weitere Aktionen', 'aria-haspopup': 'menu', onclick: (e) => menuAt(e.currentTarget, more(s)) }, icon('ellipsis'))));
    if (decorate) decorate(el, s);
    return el;
  };
  return h('div.s-table' + (folder ? '.st-fold' : ''), { role: 'table', 'aria-label': folder ? 'Präsentationen der Gruppen' : 'Meine Präsentationen' },
    h('div.st-row.st-head', { role: 'row' },
      h('div.st-c.st-pic', { role: 'columnheader', 'aria-label': 'Vorschau' }),
      head('title', 'Titel', '.st-title'),
      folder ? head('group', 'Gruppe', '.st-group') : null,
      folder ? h('div.st-c.st-code', { role: 'columnheader' }, 'Code') : null,
      head('count', 'Inhalt', '.st-count'),
      head('createdAt', 'Erstellt', '.st-date.st-created'),
      head('updatedAt', 'Geändert', '.st-date'),
      h('div.st-c.st-acts', { role: 'columnheader', 'aria-label': 'Aktionen' })),
    rows.map(row));
}

// ----------------------------------------------------- Ordner (wie Nextcloud): Pfad im Hash #/d/<id>, oberste Ebene #/
let lastDir = null; // zuletzt offener Ordner der Übersicht – dorthin führen „Zurück“ und neue Präsentationen
/** Was die Übersicht neben den Präsentationen zeigt: beim Zurückkommen sofort da, sonst rutscht der Inhalt nach */
let dashExtra = { uid: null };
let dashRun = 0;
let dashCache = null; // { surveys, folders, dirs } – die Übersicht erscheint beim Zurückkehren sofort
// Wechsel Übersicht ↔ Editor: Der Inhalt kommt als Ganzes kurz herein, der Editor von rechts, die Übersicht von links (wie bei den Reitern)
let place = '', cameFrom = '';
function trackPlace() {
  const now = /^#\/edit\//.test(location.hash) ? 'edit' : isDashHash(location.hash) || /^#\/folder\//.test(location.hash) ? 'list' : '';
  cameFrom = place; place = now;
}
/** Kommt diese Ansicht direkt aus der anderen? (nur einmal ja: Neuzeichnen bewegt nichts) */
function arrivesFrom(other) {
  const yes = cameFrom === other && !Splash.on() && !prefersReducedMotion();
  cameFrom = '';
  return yes;
}
function slideIn(el, dx) {
  if (!el) return;
  app.style.overflowX = 'clip'; // sonst ragt der Inhalt anfangs rechts heraus und die Seite ließe sich kurz seitlich schieben
  const end = () => { app.style.overflowX = ''; };
  el.animate([{ opacity: 0, translate: dx + 'px 0' }, { opacity: 1, translate: '0 0' }], { duration: 260, easing: 'cubic-bezier(.2,.7,.2,1)' }).finished.then(end, end);
}
let dashNav = null; // laufende Übersicht: Ordner und Tab wechseln ohne Neuaufbau
const dirHash = (d) => (d ? '#/d/' + d : '#/');
/** Zuletzt offener Ordner oder Gruppenordner als Adresse – dorthin geht es nach einer Sitzung zurück (je Browser-Tab und Konto gemerkt, übersteht Neuladen) */
const homeKey = () => 'ms:home:' + user.id;
function setHome(hash) { try { sessionStorage.setItem(homeKey(), hash); } catch { /* dann über lastDir */ } }
function homeHash() {
  if (!user || user.pupil) return '#/';
  try { return sessionStorage.getItem(homeKey()) || dirHash(lastDir); } catch { return dirHash(lastDir); }
}
const isDashHash = (hsh) => !hsh || hsh === '#' || hsh === '#/' || hsh === '#/sessions' || /^#\/d\/\w+$/.test(hsh);
const ROOT_NAME = 'Meine Präsentationen';
// Ordner-Symbole: normal blau, Gruppenordner grün mit zwei Personen (Schülergruppen erstellen dort eigene Präsentationen)
const FOLDER_PATH = '<path class="f-back" d="M3 8a4 4 0 0 1 4-4h11.5l4.5 4.5h18a4 4 0 0 1 4 4V34a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4z"/><path class="f-front" d="M3 15a4 4 0 0 1 4-4h34a4 4 0 0 1 4 4v19a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4z"/>';
const PEOPLE_PATH = '<g class="f-ppl"><circle cx="29.5" cy="21" r="3.6"/><path d="M22.6 33.5c0-4.3 3-7 6.9-7s6.9 2.7 6.9 7z"/><circle cx="19" cy="21.6" r="4.1"/><path d="M11 34c0-4.8 3.4-7.8 8-7.8s8 3 8 7.8z"/></g>';
const folderIcon = (group) => h('span.dir-ic' + (group ? '.group' : ''), { 'aria-hidden': 'true', html: `<svg viewBox="0 0 48 42">${FOLDER_PATH}${group ? PEOPLE_PATH : ''}</svg>` });
const nOf = (n, one, many) => `${n} ${n === 1 ? one : many}`;
// Ziehen & Ablegen (Maus): Präsentationen und Ordner auf Ordner-Kacheln oder in den Pfad ziehen
const DND = 'application/x-quize-items';
function dragSrc(el, sel) {
  el.draggable = true;
  el.addEventListener('dragstart', (e) => {
    if (e.target.closest && e.target !== el && e.target.closest('input, textarea, [contenteditable]')) return;
    e.dataTransfer.setData(DND, JSON.stringify(sel));
    e.dataTransfer.effectAllowed = 'move';
    el.classList.add('dragging');
    document.body.classList.add('dnd-on');
  });
  el.addEventListener('dragend', () => { el.classList.remove('dragging'); document.body.classList.remove('dnd-on'); });
}
function dropTarget(el, to, onDrop) {
  el.addEventListener('dragover', (e) => {
    if (!e.dataTransfer.types.includes(DND)) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    el.classList.add('drop-on');
  });
  el.addEventListener('dragleave', (e) => { if (!el.contains(e.relatedTarget)) el.classList.remove('drop-on'); });
  el.addEventListener('drop', (e) => {
    el.classList.remove('drop-on');
    const raw = e.dataTransfer.getData(DND);
    if (!raw) return;
    e.preventDefault();
    try { onDrop(JSON.parse(raw), to); } catch { /* fremde Daten */ }
  });
}
/** Ein Feld für einen Namen (Ordner anlegen, umbenennen) → Name oder null */
function nameDialog(title, { value = '', label = 'Name des Ordners', placeholder = '', ok = 'Speichern', hint = null, type = 'text', maxlength = 60, check = null, tour = null, extra = null } = {}) {
  return new Promise((resolve) => {
    let done = false;
    modal((close) => {
      const input = h('input', { name: 'name', type, value, maxlength, required: true, placeholder, autocomplete: 'off', spellcheck: type === 'email' ? false : null });
      const err = h('div.error-msg', { role: 'alert' });
      const form = h('form', { novalidate: true }, hint, h('label.field', { 'data-tour': 'name.field' }, h('span', label), input), extra, err,
        h('div.row-between', { style: { justifyContent: 'flex-end' } }, h('button.btn', { type: 'button', onclick: close }, 'Abbrechen'), h('button.btn.primary', { 'data-tour': 'name.ok', type: 'submit' }, ok)));
      form.addEventListener('submit', (e) => {
        e.preventDefault();
        const v = input.value.trim();
        if (!v) { err.textContent = type === 'password' ? `Bitte ${label} eingeben.` : 'Bitte einen Namen angeben.'; return; }
        const bad = check && check(v);
        if (bad) { err.textContent = bad; return; }
        done = true; close(); resolve(v);
      });
      setTimeout(() => input.select(), 40);
      return [h('h2', title), form];
    }, { tour, small: true, onClose: () => { if (!done) resolve(null); } });
  });
}
/** Ordnerbaum als flache Liste (Tiefe zuerst, nach Namen): [{ id, name, depth }] */
function dirFlat(dirs, skip = new Set()) {
  const kids = new Map();
  for (const d of dirs) { const p = d.parent || null; if (!kids.has(p)) kids.set(p, []); kids.get(p).push(d); }
  const out = [];
  const walk = (p, depth) => {
    for (const d of (kids.get(p) || []).sort((a, b) => a.name.localeCompare(b.name, 'de', { sensitivity: 'base' }))) {
      if (skip.has(d.id) || depth > 20) continue;
      out.push({ id: d.id, name: d.name, depth });
      walk(d.id, depth + 1);
    }
  };
  walk(null, 1);
  return out;
}
/** Ordner d und alle Unterordner */
function dirSubtree(dirs, d) {
  const set = new Set([d]);
  for (let grew = true; grew;) { grew = false; for (const x of dirs) if (x.parent && set.has(x.parent) && !set.has(x.id)) { set.add(x.id); grew = true; } }
  return set;
}
/** Pfad zum Ordner d: [{ id, name }] von oben nach unten (ohne „Meine Präsentationen“) */
function dirPath(dirs, d) {
  const m = new Map(dirs.map((x) => [x.id, x]));
  const out = [];
  for (let x = d, n = 0; x && m.has(x) && n < 50; x = m.get(x).parent, n++) out.unshift(m.get(x));
  return out;
}
/** Zielordner wählen und verschieben: sel = { surveys, dirs, folders } */
function moveDialog(dirs, sel, from, onMove) {
  const blocked = new Set();
  for (const d of sel.dirs || []) for (const x of dirSubtree(dirs, d)) blocked.add(x);
  const rows = [{ id: null, name: ROOT_NAME, depth: 0 }, ...dirFlat(dirs, blocked)];
  const n = (sel.surveys || []).length + (sel.dirs || []).length + (sel.folders || []).length;
  modal((close) => {
    let pick = from === undefined ? null : from;
    const list = h('div.move-tree', { 'data-tour': 'move.list', role: 'listbox', 'aria-label': 'Zielordner' });
    const okBtn = h('button.btn.primary', { 'data-tour': 'move.ok', type: 'button', onclick: () => { close(); onMove(sel, pick); } }, 'Hierher verschieben');
    const draw = () => {
      list.replaceChildren(...rows.map((r) => h('button.move-row' + (r.id === pick ? '.on' : ''), {
        type: 'button', role: 'option', 'aria-selected': String(r.id === pick), style: { '--d': r.depth },
        onclick: () => { pick = r.id; draw(); }, ondblclick: () => { pick = r.id; okBtn.click(); },
      }, r.id ? folderIcon(false) : h('span.dir-ic.home', { 'aria-hidden': 'true' }, icon('home')), h('span', r.name), r.id === from ? h('small.muted', ' (hier)') : null)));
      okBtn.disabled = pick === from;
      const on = list.querySelector('.on');
      if (on) on.scrollIntoView({ block: 'nearest' });
    };
    draw();
    return [h('h2', icon('folder'), n === 1 ? 'Verschieben nach …' : `${n} Einträge verschieben nach …`), list,
      h('div.row-between', { style: { justifyContent: 'flex-end', marginTop: '14px' } }, h('button.btn', { type: 'button', onclick: close }, 'Abbrechen'), okBtn)];
  }, { tour: 'move' });
}

/**
 * Ordnerstruktur links (Explorer-Baum) für Übersicht und Gruppenordner: schmal, gleitet auf, Unterordner klappen weich auf.
 * data() → { dirs, folders, surveys }, cur() → { dir } oder { folder }; onMove(sel, to) für Ziehen & Ablegen (optional).
 * Offen/zu und aufgeklappte Ordner merkt sich das Gerät (ms:tree) – gilt für alle Ansichten.
 */
function dirTree({ main, data, cur, onMove }) {
  const TREE_KEY = 'ms:tree';
  const st = Object.assign({ open: false, exp: [] }, store.get(TREE_KEY, {}));
  const mobile = () => matchMedia('(max-width: 760px)').matches;
  const treeEl = h('aside.dir-tree', { 'aria-label': 'Ordnerstruktur' });
  const bg = h('div.dt-bg', { onclick: () => set(false) }); // Handy: Schleier hinter der Leiste
  const btn = h('button.btn.icon.ghost.tree-btn', { type: 'button', title: 'Ordnerstruktur ein-/ausblenden', 'aria-label': 'Ordnerstruktur', onclick: () => set(!st.open),
    html: '<svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="16" rx="3"/><path d="M9 4v16"/><path d="M5.5 8.5h1M5.5 11.5h1M5.5 14.5h1"/></svg>' });
  const layout = h('div.files-layout', treeEl, bg, main);
  const save = () => store.set(TREE_KEY, { open: st.open, exp: st.exp.slice(-200) });
  function set(open, quiet) {
    st.open = open; if (!quiet) save();
    layout.classList.toggle('tree-open', open);
    btn.setAttribute('aria-expanded', String(open));
    btn.classList.toggle('on', open);
    treeEl.inert = !open;
    if (open) draw();
  }
  function draw() {
    const d = data();
    if (!st.open || !d) return;
    const { dir = null, folder = null } = cur();
    const dl = d.dirs || [], fl = d.folders || [], sl = d.surveys || [];
    const byName = (a, b) => a[0].name.localeCompare(b[0].name, 'de', { sensitivity: 'base', numeric: true });
    const exp = new Set(st.exp);
    const openTo = folder ? ((fl.find((f) => f.id === folder) || {}).parent || null) : dir;
    dirPath(dl, openTo).forEach((x) => exp.add(x.id)); // Weg zum offenen Ordner ist aufgeklappt
    const kids = (p) => [...dl.filter((x) => (x.parent || null) === p).map((x) => [x, false]), ...fl.filter((f) => (f.parent || null) === p).map((f) => [f, true])].sort(byName);
    const close = () => { if (mobile()) set(false); };
    const node = (x, group, depth) => {
      const id = x.id;
      const ch = group ? [] : kids(id);
      const isOpen = exp.has(id);
      const isCur = group ? id === folder : id === dir && !folder;
      const n = group ? x.count : sl.filter((s2) => !s2.folder && (s2.dir || null) === id).length;
      const sub = ch.length ? h('div.dt-kids' + (isOpen ? '.open' : ''), h('div.dt-inner', ch.map(([y, g]) => node(y, g, depth + 1)))) : null;
      const tog = ch.length ? h('button.dt-tog', { type: 'button', 'aria-label': `„${x.name}“ auf-/zuklappen`, 'aria-expanded': String(isOpen), onclick: () => {
        const o = !sub.classList.contains('open');
        sub.classList.toggle('open', o); tog.setAttribute('aria-expanded', String(o));
        st.exp = st.exp.filter((e) => e !== id); if (o) st.exp.push(id);
        save();
      } }, icon('next')) : h('span.dt-tog.none');
      const row = h('div.dt-row' + (isCur ? '.cur' : '') + (group ? '.group' : ''), { style: { '--d': depth } }, tog,
        h('a.dt-link', { href: group ? '#/folder/' + id : dirHash(id), 'aria-current': isCur ? 'page' : null, title: x.name, onclick: close },
          folderIcon(group), h('span.dt-nm', x.name), n ? h('small.dt-n', String(n)) : null));
      if (!group && onMove) dropTarget(row, id, onMove);
      return h('div.dt-node', row, sub);
    };
    // Kopf = Wurzel „Meine Präsentationen“ (anklickbar, Ziel zum Hineinziehen); darunter die Ordner ab Ebene 0
    const rootCur = dir === null && !folder;
    const rootLink = h('a.dt-root' + (rootCur ? '.cur' : ''), { href: dirHash(null), 'aria-current': rootCur ? 'page' : null, title: ROOT_NAME, onclick: close },
      h('span.dt-home', { 'aria-hidden': 'true' }, icon('home')), h('span.dt-nm', ROOT_NAME));
    if (onMove) dropTarget(rootLink, null, onMove);
    const top = kids(null);
    treeEl.replaceChildren(
      h('div.dt-head', rootLink, h('button.btn.icon.ghost.small', { type: 'button', title: 'Ordnerstruktur schließen', 'aria-label': 'Ordnerstruktur schließen', onclick: () => set(false) }, icon('close'))),
      h('nav.dt-scroll', top.length ? top.map(([y, g]) => node(y, g, 0)) : h('p.dt-empty', 'Noch keine Ordner')));
    const curEl = treeEl.querySelector('.dt-row.cur');
    if (curEl) requestAnimationFrame(() => curEl.scrollIntoView({ block: 'nearest' }));
  }
  // Handy startet zugeklappt; ohne Animation, wenn die Leiste schon offen war (Seitenwechsel)
  const startOpen = st.open && !mobile();
  if (startOpen) { layout.classList.add('dt-instant'); requestAnimationFrame(() => requestAnimationFrame(() => layout.classList.remove('dt-instant'))); }
  set(startOpen, true);
  return { btn, layout, draw, set, st };
}

function storageLabel(s) {
  if (s.folder) return null;
  if (s.local) return h('small.storage-label.is-local', { 'data-tour': 'card.local', title: 'Liegt nur auf diesem Gerät, nicht in deinem Konto' }, icon('tablet'), s.known ? 'Lokal geändert' : 'Lokal');
  if (window.LocalWork) return s.deviceStatus ? h('small.storage-label', s.deviceStatus) : null;
  if (!window.lessonStore?.enabled()) return null;
  return h('small.storage-label', { 'data-lesson-id': s.id, 'data-sync': 'pending', hidden: true });
}

async function dashboard() {
  const mine = ++dashRun;
  if (!dashCache && !Splash.on()) { // noch nichts geladen: Logo statt einer leeren Übersicht
    const at = location.hash, who = user;
    await Splash.cover();
    if (mine !== dashRun || location.hash !== at || user !== who) return;
  }
  const uid = user && user.id ? user.id : 'lokal';
  if (dashExtra.uid !== uid) dashExtra = { uid };
  const extra = dashExtra;
  const state = () => {
    const m = location.hash.match(/^#\/d\/(\w+)$/);
    return { tab: location.hash === '#/sessions' ? 'sessions' : 'files', dir: m ? m[1] : null };
  };
  let { tab, dir } = state();
  if (tab === 'files') { lastDir = dir; setHome(dirHash(dir)); }
  let query = '';
  let data = dashCache, drawStorage;
  let results = extra.results || null; // vergangene Sitzungen (null = noch nicht geladen)
  const grid = h('div.grid-cards');
  const live = h('section.live-strip', { 'data-tour': 'sess.live', 'aria-label': 'Laufende Sitzungen' }); // ausführlich im Tab „Sitzungen“
  const snack = h('div.live-snack', { 'data-tour': 'dash.snack', role: 'status', hidden: true }); // kurz oben in der Mitte (im Tab „Präsentationen“)
  let liveItems = [];
  const crumbBox = h('div.crumb-row', { 'data-tour': 'dash.path' });
  const dirBox = h('div.dir-grid');
  const status = h('div.dir-status', { 'aria-live': 'polite' });
  const search = h('input.input', { 'data-tour': 'dash.search', type: 'search', placeholder: 'Suchen …', 'aria-label': 'Suchen (auch in Unterordnern)' });
  search.addEventListener('input', () => { query = search.value.trim().toLowerCase(); drawFiles(); });
  // „＋ Neu“ direkt am Ordnerpfad: alles, was im offenen Ordner entsteht
  const addBtn = h('button.btn.primary.add-btn', { 'data-tour': 'dash.new', type: 'button', title: 'Neu, importieren oder sichern', 'aria-label': 'Neu, importieren oder sichern', 'aria-haspopup': 'menu' }, h('span.add-plus', { 'aria-hidden': 'true' }, icon('plus')));
  // gegliedert: Erstellen → Sofort spielen → Ordner → dieser Ordner → Sicherung (leise unten)
  addBtn.onclick = () => {
    const quizzes = data ? data.surveys.filter((s) => !s.folder && (s.dir || null) === dir && s.quiz && s.count) : [];
    const choices = [
      h('div.menu-label', 'Erstellen'),
      { ic: icon('file-pen-line'), label: 'Neue Präsentation', tour: 'new.empty', hint: 'Leer starten im Editor', tone: 'brand', fn: createSurvey },
      { ic: icon('sparkle'), label: 'Mit KI erstellen', tour: 'new.ai', hint: 'Thema nennen, Entwurf erhalten', tone: 'ai', fn: () => aiDialog({ mode: 'new' }) },
      { ic: icon('download'), label: 'Importieren', tour: 'new.import', hint: '.quize-Datei oder Sicherung', tone: 'gray', fn: importDialog },
      h('div.menu-label', 'Sofort spielen'),
      { ic: icon('gamepad'), label: 'Minispiel starten', tour: 'new.game', hint: 'Auswählen und ab in den Warteraum', tone: 'pink', fn: () => arcadeStartDialog(startMinigame) },
      h('div.menu-label', 'Ordner'),
      { ic: icon('folder'), label: 'Neuer Ordner', tour: 'new.dir', hint: 'Präsentationen sortieren', tone: 'blue', fn: newDir },
      { ic: icon('people'), label: 'Neuer Gruppenordner', tour: 'new.group', hint: 'Für ‹Schülergruppen› mit eigenem Zugang', tone: 'teal', fn: () => newFolderDialog(dir) },
      h('div.menu-label', `In „${dirName(dir)}“`),
      // Einsammeln: QR-Code zeigen, Kopien kommen in einen Ordner (collect-host.js)
      { ic: icon('mailbox'), label: 'Präsentationen einsammeln', tour: 'new.collect', hint: 'Per QR-Code, Kopien landen im Ordner', tone: 'teal', fn: () => collectDialog({ dirs: dirs(), dir }) },
      // Tabellen-Spiel: alle Quizze dieses Ordners, je Stufe eine Tabelle (league-host.js)
      { ic: icon('trophy'), label: 'Tabellen-Spiel', tour: 'new.league', dim: !quizzes.length, tone: 'gold',
        hint: quizzes.length ? `Mit ${nOf(quizzes.length, 'Quiz', 'Quizzen')} dieses Ordners` : 'Noch kein Quiz in diesem Ordner',
        fn: () => quizzes.length ? leagueDialog({ dir, dirTitle: dirName(dir), surveys: quizzes })
          : toast('In diesem Ordner gibt es noch kein Quiz – lege zuerst eines an (Multiple Choice · Quiz oder Schätzfrage).', 'error') },
      h('div.menu-foot', { 'data-tour': 'new.backup' }, h('button', { type: 'button', role: 'menuitem', onclick: () => { $('.menu-pop')._close(); backupAll(addBtn); } },
        icon('save'), 'Alle Präsentationen sichern', h('small', 'ohne Ergebnisse'))),
    ];
    const offline = window.lessonStore?.offline();
    if (!window.LocalWork && !offline) return menuAt(addBtn, choices);
    const available = offline ? ['new.empty', 'new.import'] : ['new.empty', 'new.import', 'new.dir', 'new.game'];
    menuAt(addBtn, choices.filter(x => available.includes(x.tour) || x.dataset?.tour === 'new.backup'));
  };
  const findBox = h('div.dash-find', search, viewSwitch('ms:view:own', () => drawFiles()));
  const bar = h('div.dash-bar', crumbBox, findBox);
  // Ordnerstruktur links (wie ein Explorer-Baum): auf Wunsch ein-/ausklappbar, Zustand je Gerät gemerkt (auch in Gruppenordnern)
  const filesMain = h('div.files-main', bar, status, dirBox, grid);
  const tree = dirTree({ main: filesMain, data: () => data, cur: () => ({ dir }), onMove: (sel, to) => doMove(sel, to) });
  const treeBtn = tree.btn, drawTree = tree.draw;
  const filesPane = h('section.dash-pane', { role: 'tabpanel', id: 'pane-files', 'aria-labelledby': 'tab-files' }, tree.layout);
  const histBody = h('div.hist-body', { 'data-tour': 'sess.done' });
  const histPane = h('section.dash-pane.history', { role: 'tabpanel', id: 'pane-sessions', 'aria-labelledby': 'tab-sessions' }, live, histBody);
  const tabBar = h('div.top-tabs', { 'data-tour': 'dash.tabs', role: 'tablist', 'aria-label': 'Bereiche der Übersicht' });
  const adminWarn = user.admin && user.admins < (user.minAdmins || MIN_ADMINS)
    ? h('p.adm-warn.dash-warn', icon('warning'), ` Es braucht mindestens ${user.minAdmins || MIN_ADMINS} Admins (jetzt ${user.admins}).`, h('a', { href: '#/admin/konten' }, 'Zur Verwaltung ', icon('arrowRight'))) : null;
  const wrap = h('main.t-wrap.dash-wrap.plastic', snack, adminWarn, filesPane, histPane);
  const noteBtn = h('button.btn.icon.ghost.note-btn', { type: 'button', 'data-tour': 'dash.notes', 'aria-haspopup': 'menu', onclick: () => notesMenu(noteBtn, extra.invites || []) });
  const drawNotes = (n) => {
    const label = n ? `Benachrichtigungen (${n})` : 'Benachrichtigungen';
    noteBtn.classList.toggle('on', n > 0);
    noteBtn.title = label;
    noteBtn.setAttribute('aria-label', label);
    noteBtn.replaceChildren(icon('bell'), ...(n ? [h('span.note-count', { 'aria-hidden': 'true' }, n > 9 ? '9+' : String(n))] : []));
  };
  drawNotes((extra.invites || []).length);
  view(topbar(tabBar, () => (tab === 'sessions' ? 'sessions' : 'dash'), noteBtn), wrap);
  let complete; // alles da → Ladebild geht über in die Übersicht
  Splash.arrive(new Promise((r) => { complete = r; }));
  /** Neu zeichnen, weil sich Daten im Hintergrund geändert haben: ohne Einblenden */
  const refreshFiles = () => { wrap.classList.add('calm'); drawFiles(); };
  if (window.LocalWork) filesPane.before(...LocalWork.collecting());
  if (window.lessonStore?.enabled()) {
    const panel = h('section.card', { 'aria-label': 'Konflikte beim Abgleich', hidden: true, style: { display: 'flex', flexWrap: 'wrap', gap: '10px', justifyContent: 'space-between', alignItems: 'center', padding: '12px 16px', marginBottom: '12px' } });
    filesPane.before(panel);
    drawStorage = window.lessonStore.mount(panel, reload, surveys => {
      if (!alive() || !data || JSON.stringify(data.surveys) === JSON.stringify(surveys)) return;
      data = dashCache = { ...data, surveys };
      refreshFiles();
    });
  }
  onKey((e) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f' && tab === 'files') { e.preventDefault(); search.focus(); } });

  // ---- Tabs: Präsentationen | Sitzungen (laufende und beendete)
  /** Reiterwechsel, bewusst dezent: Die Markierung gleitet hinüber, der Inhalt kommt als Ganzes kurz aus derselben Richtung */
  function glideTabs(from) {
    if (!glidePill(tabBar, from)) return;
    slideIn(tab === 'files' ? filesPane : histPane, tab === 'files' ? -18 : 18);
  }
  function drawTabs() {
    const n = results ? results.length : 0;
    tabBar.classList.remove('gliding'); // neu gezeichnet: eine laufende Markierung ist damit am Ziel
    tabBar.dataset.tour = window.LocalWork && !LocalWork.live() ? '' : 'dash.tabs'; // ein einzelner Reiter braucht keine Erklärung
    tabBar.replaceChildren(...[['files', icon('folder-open'), h('span', 'Präsentationen')], ['sessions', icon('chart-no-axes-combined'), h('span', 'Sitzungen')]].filter(([k]) => k === 'files' || !window.LocalWork || LocalWork.live()).map(([k, ic, label]) => h('button' + (k === tab ? '.on' : ''), {
      type: 'button', role: 'tab', id: 'tab-' + k, 'aria-selected': String(k === tab), 'aria-controls': 'pane-' + k, tabindex: k === tab ? '0' : '-1',
      onclick: () => go(k === 'sessions' ? '#/sessions' : dirHash(lastDir)),
    }, h('span.tab-ic', { 'aria-hidden': 'true' }, ic), label,
      k === 'sessions' && liveItems.length ? h('span.dot-live', { title: nOf(liveItems.length, 'Sitzung läuft', 'Sitzungen laufen') }) : null,
      k === 'sessions' && n ? h('span.tab-count', { title: nOf(n, 'Ergebnis', 'Ergebnisse') }, String(n)) : null)));
    filesPane.hidden = tab !== 'files';
    histPane.hidden = tab !== 'sessions';
    drawSnack();
  }
  /**
   * Laufende Sitzungen als schmale Leiste oben in der Mitte (nur im Tab „Präsentationen“): eine → Name, Teilnehmende,
   * „Fortsetzen“; mehrere → Anzahl und „Anzeigen“. ✕ blendet sie aus, bis eine weitere Sitzung startet.
   */
  const SNACK_OFF = 'ms:liveSnackOff';
  function drawSnack() {
    const key = liveItems.map((x) => x.id).sort().join(',');
    const off = (() => { try { return sessionStorage.getItem(SNACK_OFF); } catch { return null; } })();
    snack.hidden = tab !== 'files' || !liveItems.length || off === key;
    if (snack.hidden) return;
    const top = document.querySelector('.t-top');
    if (top) snack.style.setProperty('--top-h', top.offsetHeight + 'px');
    const one = liveItems.length === 1 ? liveItems[0] : null;
    const toSessions = () => go('#/sessions');
    snack.replaceChildren(
      h('span.dot-live', { 'aria-hidden': 'true' }),
      h('button.ls-text', { type: 'button', onclick: toSessions, title: 'Unter „Sitzungen“ ansehen' },
        one ? [h('small', one.kind), h('b', one.name), h('small', one.sub)] : [h('b', `${liveItems.length} Sitzungen laufen`), h('small', liveItems.map((x) => x.name).join(' · '))]),
      one ? h('button.btn.primary.small', { type: 'button', onclick: one.open }, one.openLabel) : h('button.btn.primary.small', { type: 'button', onclick: toSessions }, 'Anzeigen'),
      h('button.btn.icon.ghost.small.ls-x', { type: 'button', title: 'Ausblenden', 'aria-label': 'Hinweis ausblenden', onclick: () => {
        try { sessionStorage.setItem(SNACK_OFF, key); } catch { /* egal */ }
        snack.hidden = true;
      } }, icon('close')));
  }
  tabBar.addEventListener('keydown', (e) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault();
    go(tab === 'files' ? '#/sessions' : dirHash(lastDir));
    setTimeout(() => { const on = tabBar.querySelector('.on'); if (on) on.focus(); });
  });

  // ---- Daten
  const dirs = () => (data ? data.dirs : []);
  const dirName = (d) => { const x = d && dirs().find((y) => y.id === d); return x ? x.name : ROOT_NAME; };
  const folderById = (fid) => data.folders.find((f) => f.id === fid);
  function relPath(p) { // Pfad unterhalb des offenen Ordners
    const full = dirPath(dirs(), p);
    const i = dir ? full.findIndex((x) => x.id === dir) : -1;
    return full.slice(i + 1);
  }
  /** Ort eines Suchtreffers als Link: 📁 Mathe › 7b (unterhalb des offenen Ordners) */
  function placeLink(parent, group) {
    const segs = relPath(parent).map((x) => x.name);
    if (group) segs.push(group.name);
    if (!segs.length) return null;
    const target = group ? '#/folder/' + group.id : dirHash(parent);
    return h('a.s-path', { href: target, title: 'Ordner öffnen', onclick: (e) => e.stopPropagation() }, group ? folderIcon(true) : folderIcon(false), segs.join(' › '));
  }

  // ---- Aktionen
  async function reload() {
    try {
      const [surveys, folders, dl] = await Promise.all([api('/api/surveys'), api('/api/folders').catch(() => []), api('/api/dirs').catch(() => [])]);
      data = dashCache = { surveys, folders, dirs: dl };
    } catch (e) { toast(e.message, 'error'); }
    if (alive()) refreshFiles();
  }
  async function newDir() {
    const name = await nameDialog([icon('folder'), ' Neuer Ordner'], { tour: 'newdir', placeholder: 'z. B. Mathe 7b', ok: 'Anlegen', hint: dir ? h('p.muted', { style: { margin: '0 0 12px' } }, `in „${dirName(dir)}“`) : null });
    if (!name) return;
    try { const d = await api('/api/dirs', { body: { name, parent: dir } }); data.dirs.push(d); drawFiles(); toast(`Ordner „${d.name}“ angelegt`, 'ok'); }
    catch (e) { toast(e.message, 'error'); }
  }
  async function renameDir(x) {
    const name = await nameDialog([icon('edit'), ' Ordner umbenennen'], { tour: 'rename', value: x.name });
    if (!name || name === x.name) return;
    try { Object.assign(x, await api('/api/dirs/' + x.id, { method: 'PUT', body: { name } })); drawFiles(); } catch (e) { toast(e.message, 'error'); }
  }
  async function delDir(x) {
    const inner = dirSubtree(dirs(), x.id);
    const ns = data.surveys.filter((s) => !s.folder && s.dir === x.id).length;
    const nd = dirs().filter((y) => y.parent === x.id).length + data.folders.filter((f) => f.parent === x.id).length;
    const up = dirName(x.parent);
    const what = [ns ? nOf(ns, 'Präsentation', 'Präsentationen') : '', nd ? nOf(nd, 'Ordner', 'Ordner') : ''].filter(Boolean).join(' und ');
    if (!(await confirmBox(what ? `Ordner „${x.name}“ löschen? Der Inhalt (${what}) kommt nach „${up}“ – es geht nichts verloren.` : `Leeren Ordner „${x.name}“ löschen?`, 'Ordner löschen'))) return;
    try {
      await api('/api/dirs/' + x.id, { method: 'DELETE' });
      const p = x.parent || null;
      for (const y of data.dirs) if (y.parent === x.id) y.parent = p;
      for (const f of data.folders) if (f.parent === x.id) f.parent = p;
      for (const s of data.surveys) if (s.dir === x.id) { if (p) s.dir = p; else delete s.dir; }
      data.dirs = data.dirs.filter((y) => y.id !== x.id);
      toast('Ordner gelöscht', 'ok');
      if (inner.has(dir)) go(dirHash(p)); else drawFiles();
    } catch (e) { toast(e.message, 'error'); }
  }
  async function delGroup(f) {
    if (!(await confirmBox(`Gruppenordner „${f.name}“ mit ${nOf(f.count, 'Präsentation', 'Präsentationen')} der Gruppen endgültig löschen?`, 'Endgültig löschen'))) return;
    try { await api('/api/folders/' + f.id, { method: 'DELETE' }); toast('Gruppenordner gelöscht'); reload(); } catch (e) { toast(e.message, 'error'); }
  }
  async function renameGroup(f) {
    const name = await nameDialog([icon('edit'), ' Gruppenordner umbenennen'], { tour: 'rename', value: f.name });
    if (!name || name === f.name) return;
    try { Object.assign(f, await api('/api/folders/' + f.id, { method: 'PUT', body: { name } })); drawFiles(); } catch (e) { toast(e.message, 'error'); }
  }
  /** sel = { surveys, dirs, folders } nach to (Ordner-ID oder null) */
  async function doMove(sel, to) {
    sel = { surveys: sel.surveys || [], dirs: (sel.dirs || []).filter((d) => d !== to), folders: sel.folders || [] };
    if (!sel.surveys.length && !sel.dirs.length && !sel.folders.length) return;
    // schon dort? (z. B. auf den eigenen Ordner im Pfad gezogen)
    const here = (p) => (p || null) === (to || null);
    if (sel.surveys.every((id) => here((data.surveys.find((s) => s.id === id) || {}).dir)) && sel.dirs.every((id) => here((dirs().find((d) => d.id === id) || {}).parent))
      && sel.folders.every((id) => here((folderById(id) || {}).parent))) return;
    if (to && sel.dirs.some((d) => dirSubtree(dirs(), d).has(to))) { toast('Ein Ordner kann nicht in sich selbst verschoben werden.', 'error'); return; }
    try {
      await api('/api/dirs/move', { body: { to, ...sel } });
      for (const s of data.surveys) if (sel.surveys.includes(s.id)) { if (to) s.dir = to; else delete s.dir; }
      for (const d of data.dirs) if (sel.dirs.includes(d.id)) d.parent = to;
      for (const f of data.folders) if (sel.folders.includes(f.id)) f.parent = to;
      toast(`Verschoben nach „${dirName(to)}“`, 'ok');
      drawFiles();
    } catch (e) { toast(e.message, 'error'); reload(); }
  }
  const moveTo = (sel, from) => moveDialog(dirs(), sel, from, doMove);
  const dirMenu = (x) => [
    [icon('folder-open'), 'Öffnen', () => go(dirHash(x.id))],
    [icon('edit'), 'Umbenennen', () => renameDir(x)],
    [icon('folder'), 'Verschieben …', () => moveTo({ dirs: [x.id] }, x.parent || null)],
    [icon('trash'), 'Ordner löschen', () => delDir(x), true],
  ];
  const groupMenu = (f) => [
    [icon('people'), 'Öffnen', () => go('#/folder/' + f.id)],
    [icon('qr'), 'QR-Code für ‹Schüler›', () => folderQrDialog(f)],
    [icon('edit'), 'Umbenennen', () => renameGroup(f)],
    [icon('folder'), 'Verschieben …', () => moveTo({ folders: [f.id] }, f.parent || null)],
    [icon('trash'), 'Gruppenordner löschen', () => delGroup(f), true],
  ];
  const exportItem = (s) => [icon('download'), 'Als Datei sichern', async () => {
    try { await saveSurveyFile(await api('/api/surveys/' + s.id)); } catch (e) { toast(e.message, 'error'); }
  }];
  /** Nur auf dem Gerät: vor dem Starten oder Bearbeiten ins Konto hochladen (local-import.js) */
  async function useLocal(x, why) {
    if (why === 'up' && LocalImport.many(x)) return;
    const sid = await LocalImport.need(x, why);
    if (sid == null) return;
    if (why === 'edit' && sid) return go('#/edit/' + sid);
    try { data = dashCache = { ...data, surveys: await api('/api/surveys') }; } catch (e) { toast(e.message, 'error'); }
    if (!alive()) return;
    refreshFiles();
    const s = data.surveys.find((y) => y.id === sid);
    if (why === 'start' && s) startDialog(s); else toast('Die Präsentation ist jetzt in deinem Konto.', 'ok');
  }
  /** Nach dem Abgleich: nur die Liste erneuern, ohne die Übersicht neu aufzubauen */
  async function reloadFiles() {
    const surveys = await api('/api/surveys').catch(() => null);
    await LocalImport.load(user);
    if (!alive() || !data) return;
    if (surveys) data = dashCache = { ...data, surveys };
    refreshFiles();
  }
  const locals = () => (window.LocalWork ? [] : LocalImport.items(user).map((x) => ({ ...x, use: (why) => useLocal(x, why) })));
  const start = (s) => (s.local ? s.use('start') : startDialog(s));
  const more = (s) => s.local ? [
    [icon('arrow-up'), 'Hochladen', () => s.use('up')],
    [icon('edit'), 'Bearbeiten', () => s.use('edit')],
  ] : window.lessonStore?.offline() ? [
    [icon('edit'), lessonStore.readOnly(s) ? 'Ansehen' : 'Bearbeiten', () => go('#/edit/' + s.id)],
    ...(!lessonStore.collaborative(s) ? [exportItem(s), [icon('tablet'), 'Separate Gerätekopie erstellen', () => LocalImport.copyToDevice(s.id)]] : []),
  ] : window.LocalWork ? [
    [icon('edit'), 'Bearbeiten', () => go('#/edit/' + s.id)],
    [icon('send'), 'Abgeben', () => LocalWork.hand(s.id)],
    [icon('download'), 'Als Datei sichern', () => LocalWork.save(s.id)],
    [icon('folder'), 'Verschieben …', () => moveTo({ surveys: [s.id] }, s.dir || null)],
    ['⧉', 'Duplizieren', async () => { const full = await api('/api/surveys/' + s.id); await api('/api/surveys', { body: { ...full, title: full.title + ' (Kopie)' } }); reload(); }],
    [icon('trash'), 'Löschen', async () => { if (await confirmBox('„' + plain(s.title) + '“ vom Gerät löschen?')) { await api('/api/surveys/' + s.id, { method: 'DELETE' }); reload(); } }, true],
  ] : (s.folder ? [
    [icon('edit'), 'Ansehen und bearbeiten', () => go('#/edit/' + s.id)],
    [icon('people'), 'Zum Gruppenordner', () => go('#/folder/' + s.folder)],
    [icon('trash'), 'Löschen', async () => { if (await confirmBox(`Präsentation von „${s.group}“ löschen?`)) { await api('/api/surveys/' + s.id, { method: 'DELETE' }); toast('Gelöscht'); reload(); } }, true],
  ] : s.sharedBy ? [
    [icon('edit'), 'Bearbeiten', () => go('#/edit/' + s.id)],
    [icon('folder'), 'Verschieben …', () => moveTo({ surveys: [s.id] }, s.dir || null)],
    ['⧉', 'Kopie in meine Präsentationen', async () => { if (await copyToMine(s.id)) reload(); }],
    [icon('log-out'), 'Zusammenarbeit verlassen', async () => { if (await leaveShared(s.id, s.title)) reload(); }, true],
  ] : [
    [icon('edit'), 'Bearbeiten', () => go('#/edit/' + s.id)],
    exportItem(s),
    [icon('tablet'), window.lessonStore ? 'Separate Gerätekopie erstellen' : 'Auf dem Gerät kopieren', () => LocalImport.copyToDevice(s.id)],
    [icon('share-2'), 'Teilen', async () => shareDialog(await api('/api/surveys/' + s.id))],
    kiItem(s, drawFiles),
    [icon('folder'), 'Verschieben …', () => moveTo({ surveys: [s.id] }, s.dir || null)],
    ['⧉', 'Duplizieren', async () => { const full = await api('/api/surveys/' + s.id); await api('/api/surveys', { body: { ...full, title: full.title + ' (Kopie)', dir: s.dir } }); toast('Kopie erstellt', 'ok'); reload(); }],
    [icon('trash'), 'Löschen', async () => { if (await confirmBox(s.members ? `„${plain(s.title)}“ löschen? Auch für die ${s.members} ${s.members === 1 ? '‹Lehrkraft:Konto›' : '‹Lehrkräfte›'}, die mitarbeiten, ist sie dann weg.` : `„${plain(s.title)}“ löschen?`)) { await api('/api/surveys/' + s.id, { method: 'DELETE' }); toast('Gelöscht'); reload(); } }, true],
  ]);

  // ---- Darstellung
  function crumbs() {
    const segs = [{ id: null, name: ROOT_NAME }, ...dirPath(dirs(), dir)];
    const nav = h('nav.crumbs', { 'aria-label': 'Ordnerpfad' }, segs.map((x, i) => {
      const last = i === segs.length - 1;
      const label = [i ? null : h('span.crumb-home', { 'aria-hidden': 'true' }, icon('home')), h('span', x.name)];
      const el = last ? h('span.crumb.cur', { 'aria-current': 'page' }, label) : h('a.crumb', { href: dirHash(x.id) }, label);
      dropTarget(el, x.id, doMove);
      return el;
    }));
    const cur = dir && dirs().find((x) => x.id === dir);
    crumbBox.replaceChildren(treeBtn, nav, cur ? h('button.btn.icon.ghost.more', { title: 'Ordner bearbeiten', 'aria-label': `Ordner „${cur.name}“: weitere Aktionen`, 'aria-haspopup': 'menu', onclick: (e) => menuAt(e.currentTarget, dirMenu(cur).slice(1)) }, icon('ellipsis')) : null,
      addBtn);
    requestAnimationFrame(() => { nav.scrollLeft = nav.scrollWidth; }); // langer Pfad: das Ende zeigen
  }
  function dirLabel(x) {
    const ns = data.surveys.filter((s) => !s.folder && s.dir === x.id).length;
    const nd = dirs().filter((y) => y.parent === x.id).length + data.folders.filter((f) => f.parent === x.id).length;
    return [nd ? nOf(nd, 'Ordner', 'Ordner') : '', ns ? nOf(ns, 'Präsentation', 'Präsentationen') : ''].filter(Boolean).join(' · ') || 'leer';
  }
  function tile(x, group, i, path) {
    const open = () => go(group ? '#/folder/' + x.id : dirHash(x.id));
    const meta = group ? `${nOf(x.count, 'Präsentation', 'Präsentationen')}${x.open ? '' : ' · geschlossen'}` : dirLabel(x);
    const el = h('div.dir-tile' + (group ? '.group' : '') + (group && !x.open ? '.closed' : ''), { 'data-tour': group ? 'dash.group' : 'dash.dir', style: { '--i': Math.min(i, 12) } },
      h('button.dir-open', { type: 'button', onclick: open, title: group ? 'Gruppenordner öffnen – ‹Schülergruppen› erstellen hier eigene Präsentationen' : 'Ordner öffnen' },
        folderIcon(group),
        h('span.dir-txt', h('b', x.name), h('small', group ? h('span.dir-kind', 'Gruppenordner · ') : null, meta))),
      path,
      h('button.btn.icon.ghost.more', { type: 'button', title: 'Mehr', 'aria-label': `„${x.name}“: weitere Aktionen`, 'aria-haspopup': 'menu', onclick: (e) => menuAt(e.currentTarget, group ? groupMenu(x) : dirMenu(x)) }, icon('ellipsis')));
    dragSrc(el, group ? { folders: [x.id] } : { dirs: [x.id] });
    if (!group) dropTarget(el, x.id, doMove);
    return el;
  }
  function card(s, i, path) {
    const [a, b] = COVERS[i % COVERS.length];
    const locked = window.lessonStore?.readOnly(s);
    const open = () => (s.local ? s.use('edit') : go('#/edit/' + s.id));
    const cover = h('div.cover', { style: { '--a': a, '--b': b }, onclick: open, title: locked ? 'Ansehen' : 'Bearbeiten' });
    if (s.first) cover.append(coverThumb(s));
    else cover.append(h('span.types', typeIcons(s)));
    const badge = teamBadge(s);
    if (badge) cover.append(badge);
    const ki = window.LocalWork || s.local ? null : kiBadge(s, drawFiles);
    if (ki) cover.append(ki);
    const el = h('article.s-card' + (s.sharedBy ? '.shared' : ''), { 'data-tour': 'card.item', style: { '--i': Math.min(i, 12) } },
      cover,
      h('h3', { onclick: open }, plain(s.title) || (s.local ? 'Ohne Titel' : '')),
      path,
      storageLabel(s),
      h('div.meta', s.folder ? [icon('people'), ` ${s.group} ·`] : '', lvDots(s.levels), `${contentLabel(s)} · ${relTime(s.updatedAt)}`),
      h('div.actions',
        h('button.btn.primary', { 'data-tour': 'card.start', onclick: () => start(s), disabled: !s.count }, playIcon(), ' Starten'),
        s.local ? h('button.btn', { onclick: () => s.use('up') }, 'Hochladen') : window.LocalWork && !LocalWork.live() ? h('button.btn', { onclick: () => LocalWork.hand(s.id) }, icon('send'), ' Abgeben') : h('button.btn', { onclick: () => go('#/edit/' + s.id) }, locked ? 'Nur ansehen' : s.folder ? 'Ansehen' : 'Bearbeiten'),
        h('button.btn.icon.more', { 'data-tour': 'card.more', title: 'Mehr', 'aria-label': 'Weitere Aktionen', 'aria-haspopup': 'menu', onclick: (e) => menuAt(e.currentTarget, more(s)) }, icon('ellipsis'))));
    if (!s.folder && !s.local) dragSrc(el, { surveys: [s.id] });
    return el;
  }
  function emptyRoot() {
    return h('div.card.empty', { 'data-tour': 'dash.first', style: { gridColumn: '1/-1' } },
      h('div.big-emoji', icon('sparkle')), h('h3', 'Los geht’s'),
      h('div', { style: { display: 'flex', gap: '8px', justifyContent: 'center', flexWrap: 'wrap' } },
        h('button.btn.primary', { onclick: async () => { const s = await api('/api/surveys', { body: { ...demoPresentation(), dir: lastDir } }); go('#/edit/' + s.id); } }, icon('gift'), ' Beispiel: ‹Unterrichtsstunde›'),
        h('button.btn', { onclick: async () => { const s = await api('/api/surveys', { body: { ...demoSurvey(), dir: lastDir } }); go('#/edit/' + s.id); } }, icon('gift'), ' Beispiel: Alle Fragetypen')));
  }
  /** Woran man sieht, ob die Übersicht noch stimmt (die Minute wegen „vor 5 Min.“) */
  const filesSig = () => JSON.stringify([data, window.LocalWork ? 0 : LocalImport.items(user), dir, query, store.get('ms:view:own', 'cards'), navigator.onLine, !!window.lessonStore?.offline(), Math.floor(Date.now() / 60e3)]);
  let drawnSig = null;
  function drawFiles() {
    if (drawStorage) queueMicrotask(drawStorage);
    if (!data) return;
    drawnSig = null;
    if (dir && !dirs().some((x) => x.id === dir)) { // Ordner gelöscht (z. B. auf einem anderen Gerät) oder alter Link
      dir = lastDir = null;
      setHome('#/');
      history.replaceState(null, '', '#/');
    }
    crumbs();
    drawTree();
    search.placeholder = dir ? `In „${dirName(dir)}“ suchen …` : 'Alle Präsentationen durchsuchen …';
    const byName = (a, b) => a.name.localeCompare(b.name, 'de', { sensitivity: 'base', numeric: true });
    const asList = store.get('ms:view:own', 'cards') === 'list';
    dirBox.className = 'dir-grid' + (asList ? ' as-list' : '');
    let ds, fs, ss;
    if (query) {
      // Suche: offener Ordner mit allen Unterordnern (auch in Gruppenordnern)
      const inside = dir ? dirSubtree(dirs(), dir) : null;
      const inS = (p) => !inside || inside.has(p || null);
      const words = query.split(/\s+/).filter(Boolean);
      const hit = (...t) => { const s = t.map((x) => plain(x || '')).join(' ').toLowerCase(); return words.every((w) => s.includes(w)); };
      ds = dirs().filter((x) => x.id !== dir && inS(x.parent) && hit(x.name));
      fs = data.folders.filter((f) => inS(f.parent) && hit(f.name));
      ss = data.surveys.filter((s) => {
        if (!s.folder) return inS(s.dir) && hit(s.title);
        const f = folderById(s.folder);
        return f && inS(f.parent) && hit(s.title, s.group, f.name);
      });
      if (!dir) ss = [...locals().filter((s) => hit(s.title)), ...ss];
      const n = ds.length + fs.length + ss.length;
      status.replaceChildren(h('span', n ? `${nOf(n, 'Treffer', 'Treffer')} ` : 'Nichts gefunden ', dir ? `in „${dirName(dir)}“ und Unterordnern` : 'in allen Ordnern'),
        h('button.btn.ghost.small', { type: 'button', onclick: () => { search.value = ''; query = ''; drawFiles(); search.focus(); } }, icon('close'), ' Suche beenden'));
    } else {
      status.replaceChildren();
      ds = dirs().filter((x) => (x.parent || null) === dir);
      fs = data.folders.filter((f) => (f.parent || null) === dir);
      ss = data.surveys.filter((s) => !s.folder && (s.dir || null) === dir);
      if (!dir) ss = [...locals(), ...ss]; // nur auf dem Gerät: ohne Ordner, ganz oben
    }
    const folders = [...ds.map((x) => [x, false]), ...fs.map((f) => [f, true])].sort((a, b) => byName(a[0], b[0]));
    dirBox.replaceChildren(...folders.map(([x, g], i) => tile(x, g, i, query ? placeLink(x.parent) : null)));
    dirBox.hidden = !folders.length;
    const pathOfSurvey = (s) => (!query ? null : s.folder ? placeLink((folderById(s.folder) || {}).parent, folderById(s.folder)) : placeLink(s.dir));
    if (ss.length && asList) {
      grid.className = 'list-wrap';
      grid.replaceChildren(surveyTable(ss, { key: 'ms:view:own', start, more, onSort: drawFiles, decorate: (row, s) => {
        if (s.local) return;
        const p = pathOfSurvey(s);
        if (p) row.querySelector('.st-title').append(p);
        const ki = kiBadge(s, drawFiles);
        if (ki) row.querySelector('.st-sub').before(ki);
        if (s.folder) row.querySelector('.st-sub').prepend(icon('people'), ' ' + s.group + ' · ');
        else dragSrc(row, { surveys: [s.id] });
      } }));
    } else {
      grid.className = 'grid-cards';
      grid.replaceChildren(...ss.map((s, i) => card(s, i, pathOfSurvey(s))));
    }
    if (query) {
      if (!ss.length && !folders.length) grid.append(h('div.empty', { style: { gridColumn: '1/-1' } }, 'Nichts gefunden.'));
    } else if (!ss.length && !folders.length) {
      if (!dir && !data.surveys.length) grid.append(emptyRoot());
      else {
        const box = h('div.card.empty.dir-empty', { 'data-tour': 'dash.emptydir', style: { gridColumn: '1/-1' } },
          h('div.big-emoji', icon('folder-open')), h('h3', dir ? 'Dieser Ordner ist leer' : 'Hier liegt nichts'),
          h('p.muted', 'Neue Präsentationen landen im offenen Ordner. Vorhandene über ⋯ → „Verschieben …“ hierher holen – oder mit der Maus hineinziehen.'),
          h('div', { style: { display: 'flex', gap: '8px', justifyContent: 'center', flexWrap: 'wrap' } },
            h('button.btn.primary', { onclick: createSurvey }, [icon('plus'), ' Neue Präsentation']),
            h('button.btn', { onclick: newDir }, icon('folder'), ' Neuer Ordner')));
        dropTarget(box, dir, doMove);
        grid.append(box);
      }
    }
    if (usesMath(ss.map((s) => s.first).filter(Boolean))) loadKatex();
    drawnSig = filesSig();
  }
  // ---- Sitzungen: Laufendes und Beendetes als Zeilen im gleichen Raster – Zeichen, Name, Kennzahlen, Balken, Knöpfe
  const when = (t, o) => new Date(t).toLocaleString('de-DE', o);
  const hm = (t) => when(t, { hour: '2-digit', minute: '2-digit' });
  const daysAgo = (t) => { const day = (x) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime(); return Math.round((day(new Date()) - day(new Date(t))) / 864e5); };
  const nDays = (n) => (n === 1 ? '1 Tag' : n + ' Tage');
  /** Dauer: „42 Min.“, „1:25 Std.“, „3 Tage“ */
  const lasted = (ms) => {
    const min = Math.max(1, Math.round(ms / 6e4));
    return min < 60 ? `${min} Min.` : min < 1440 ? `${Math.floor(min / 60)}:${String(min % 60).padStart(2, '0')}` + ' Std.' : nDays(Math.floor(min / 1440));
  };
  const left = (t) => {
    const hrs = Math.max(0, (t - Date.now()) / 3600e3);
    return hrs >= 48 ? `noch ${Math.floor(hrs / 24)} Tage` : hrs >= 1 ? `noch ${Math.floor(hrs)} Std.` : `noch ${Math.max(1, Math.round(hrs * 60))} Min.`;
  };
  const share = (v, max) => (max > 0 ? Math.min(1, Math.max(0, v / max)) : 0);
  /** Kennzahl: Zeichen, Wert, darunter leise die Bedeutung */
  const stat = (cls, ic, value, label, title = '') => h('span.se-stat.' + cls, { title }, icon(ic), h('span', h('b', String(value)), h('small', label)));
  const meter = (ic, text, right, frac, title = '', cls = '') => h('span.se-meter' + cls, { title },
    h('span.se-mt', h('span', icon(ic), text), right ? h('small', right) : null),
    h('span.se-bar', { 'aria-hidden': 'true' }, h('i', { style: { width: Math.round(frac * 100) + '%' } })));
  /** Restzeit bis zum Löschen als Ring um das Zeichen; in den letzten Stunden erst gelb, dann rot */
  function ringTile(ic, until, total) {
    const el = (tag, at) => { const n = document.createElementNS('http://www.w3.org/2000/svg', tag); for (const k in at) n.setAttribute(k, at[k]); return n; };
    const svg = el('svg', { viewBox: '0 0 44 44', class: 'se-ring', 'aria-hidden': 'true' }), at = { cx: 22, cy: 22, r: 20, pathLength: 100 };
    svg.append(el('circle', at), el('circle', { ...at, class: 'v', 'stroke-dasharray': Math.max(3, Math.round(share(until - Date.now(), total) * 100)) + ' 100' }));
    return h('span.se-tile.ring', { 'aria-hidden': 'true' }, svg, icon(ic));
  }
  const urgency = (until) => { const hrs = (until - Date.now()) / 3600e3; return hrs < 2 ? '.hot' : hrs < 6 ? '.warm' : ''; };
  // Jede Zeile kommt nur einmal herein: Neue Daten im Hintergrund tauschen sie ohne Bewegung aus
  const seenRows = new Set();
  const enter = (el, key) => {
    if (!seenRows.has(key)) el.classList.add('se-in');
    if (tab === 'sessions') seenRows.add(key);
    return el;
  };
  const stagger = (rows) => { rows.forEach((el, i) => el.style.setProperty('--i', Math.min(i, 8))); return rows; };
  /** Überschrift mit Anzahl, Summe der Teilnehmenden und Erklärung zum Aufklappen */
  const openNotes = new Set();
  function sessHead(key, title, n, people, note, noteLabel) {
    const id = 'note-' + key, p = note ? h('p.muted.live-note', { id, hidden: !openNotes.has(key) }, note) : null;
    const btn = p ? h('button.se-info', { type: 'button', 'aria-expanded': String(!p.hidden), 'aria-controls': id, onclick: () => {
      p.hidden = !p.hidden;
      openNotes[p.hidden ? 'delete' : 'add'](key);
      btn.setAttribute('aria-expanded', String(!p.hidden));
    } }, icon('hourglass'), h('span', noteLabel), icon('info')) : null;
    return [h('div.live-head', h('h2', key === 'live' ? h('span.dot-live') : null, title), n ? h('span.lc-count', String(n)) : null,
      people ? h('span.se-sum', { title: 'Teilnehmende insgesamt' }, icon('people'), String(people)) : null, btn), p];
  }
  const sum = (list, k) => list.reduce((a, x) => a + (x[k] || 0), 0);
  /** Zeile: art = live | self | lg | col | done */
  function sessRow({ key, art, cls = '', tile, name, sub, open, openLabel, stats, acts, tour }) {
    const label = [h('b', name), h('small', sub)];
    return enter(h((art === 'done' ? 'article.hist-row' : 'article.live-card') + '.se-row.lc-' + art + cls,
      tile,
      open ? h('button.lc-name', { type: 'button', onclick: open, title: openLabel }, label) : h('div.lc-name', label),
      h('div.se-stats', stats),
      h('div.lc-acts', tour ? { 'data-tour': tour } : {}, acts)), key);
  }
  const loadResults = () => api('/api/results').then((rs) => { results = rs; if (alive()) { drawTabs(); drawHistory(); } });
  function loadLive() {
    return Promise.all([api('/api/sessions'), api('/api/leagues').catch(() => []), api('/api/collects').catch(() => [])]).then(async ([sess, lgs, cols]) => {
      // Ordnernamen selbst holen: Die Übersicht ist hier vielleicht noch nicht geladen
      const ds = cols.length ? await api('/api/dirs').catch(() => []) : [];
      for (const c of cols) c.dirName = (ds.find((d) => d.id === c.dir) || { name: ROOT_NAME }).name;
      extra.live = [sess, lgs, cols];
      if (alive()) drawLive(sess, lgs, cols);
    }).catch(() => {});
  }
  function drawLive(sess, lgs, cols) {
    // Eigenes Tempo und Tabellen-Spiele laufen oft über mehrere Tage → Start mit Tag
    const since = (t) => {
      const back = daysAgo(t);
      return stat('time', 'clock', lasted(Date.now() - t), 'seit ' + (back === 0 ? hm(t) : back === 1 ? 'gestern ' + hm(t) : when(t, { weekday: 'short', day: 'numeric', month: 'numeric' })),
        'Gestartet am ' + when(t, { dateStyle: 'full', timeStyle: 'short' }));
    };
    const until = (from, to, title = '') => meter('hourglass', left(to), 'bis ' + (daysAgo(to) === 0 ? hm(to) : when(to, to - Date.now() < 6 * 864e5 ? { weekday: 'short', hour: '2-digit', minute: '2-digit' } : { weekday: 'short', day: 'numeric', month: 'numeric' })), share(Date.now() - from, to - from),
      ['Endet am ' + when(to, { dateStyle: 'full', timeStyle: 'short' }), title].filter(Boolean).join('. '));
    const code = (c, title = 'Beitritts-Code') => stat('code', 'key-round', formatCode(c), 'Code', title);
    const tag = (ic, text, title = '') => h('span.se-tag', { title }, ic ? icon(ic) : null, text);
    const kind = (text, on = true) => h('span.se-kind', on ? h('i', { 'aria-hidden': 'true' }) : null, text);
    const act = async (el, fn) => { el.classList.add('busy'); try { await fn(); } catch (e) { toast(e.message, 'error'); } finally { loadLive(); loadResults().catch(() => {}); } };
    const go1 = (ic, label, open) => h('button.btn.primary.small', { type: 'button', onclick: open }, icon(ic), h('span', label));
    const end = (title, ask, run, { ic = 'stop', label = 'Beenden', opts } = {}) => h('button.btn.ghost.small.lc-end', { type: 'button', title, onclick: async (e) => {
      const el = e.currentTarget.closest('.se-row');
      if (await confirmBox(ask, label, opts)) act(el, run);
    } }, icon(ic), h('span', label));

    const sessRowOf = (s) => {
      const self = s.mode === 'self', lobby = s.phase === 'lobby', open = () => go('#/present/' + s.code), limit = s.createdAt + 48 * 3600e3;
      const tags = [s.level ? tag('', s.level) : null, s.group ? tag('groups', s.group) : null, s.test ? tag('eye', 'Test', 'Testsitzung ohne gespeicherte Ergebnisse') : null, s.world ? tag('castle', '3D') : null, s.teams ? tag('flag', `${s.teams} Teams`) : null,
        s.coop ? tag('handshake', '‹Kurs›') : null, s.secret ? tag('venetian-mask', 'geheim') : null];
      return sessRow({
        key: 's:' + s.code, art: self ? 'self' : 'live', tile: h('span.se-tile', { 'aria-hidden': 'true' }, icon(self ? 'pace' : 'zap')),
        name: plain(s.name || s.survey || s.title), sub: [kind(self ? 'Eigenes Tempo' : 'Live'), s.name ? h('span', plain(s.survey)) : null, tags],
        open, openLabel: 'Fortsetzen',
        stats: [code(s.code),
          self ? stat('people', 'people', s.participants, `${s.online || 0} aktiv`, 'Alle, die bisher mitgemacht haben – im eigenen Tempo zu unterschiedlichen Zeiten. Aktiv: jetzt mit der Sitzung verbunden')
            : stat('people', 'people', s.participants, 'dabei'),
          since(s.createdAt),
          self ? meter('circle-check', `${s.done || 0} von ${s.participants} fertig`, window.LocalWork ? '' : left(limit), share(s.done || 0, s.participants),
            window.LocalWork ? '' : 'Im eigenen Tempo läuft die Sitzung ohne dich weiter – höchstens 2 Tage (ohne Aktivität und ohne Verbindung endet sie nach 6 Stunden). Die Ergebnisse bleiben danach 24 Stunden.')
            : lobby || !s.of ? meter(lobby ? 'hourglass' : 'radio', lobby ? 'Warteraum' : 'läuft', '', 0, '', '.wait')
              : meter('slides', `Folie ${s.at} von ${s.of}`, '', share(s.at, s.of))],
        acts: [go1('play', 'Fortsetzen', open), end(window.LocalWork ? 'Sitzung beenden und Serverdaten verwerfen' : 'Sitzung beenden – die Ergebnisse landen unter „Sitzungen“',
          window.LocalWork ? `„${plain(s.name || s.title)}“ beenden? Der Server verwirft alle Sitzungsdaten.` : `„${plain(s.name || s.title)}“ beenden? Alle sehen den Endstand, die Ergebnisse findest du unter „Sitzungen“.`,
          () => api(`/api/sessions/${s.code}/control`, { body: { action: 'end' } }).then(() => toast('Sitzung beendet', 'ok')))],
      });
    };
    const tierTags = (l) => (l.levels === false ? [] : l.tiers || []).map((x) => tag('', x));
    const lgRow = (l) => {
      const open = () => go('#/league/' + l.code), tiers = tierTags(l);
      return sessRow({
        key: 'l:' + l.code, art: 'lg', tile: h('span.se-tile', { 'aria-hidden': 'true' }, icon('trophy')), name: plain(l.title), sub: [kind('Tabellen-Spiel'), tiers], open, openLabel: 'Öffnen',
        stats: [code(l.code), stat('people', 'people', l.players, 'dabei'), since(l.createdAt), until(l.createdAt, l.endsAt)],
        acts: [go1('arrowRight', 'Öffnen', open), end('Tabellen-Spiel beenden – die Auswertung bleibt nur 2 Tage', `Tabellen-Spiel „${plain(l.title)}“ jetzt beenden? Fertige Durchläufe zählen noch, die Auswertung bleibt nur 2 Tage.`,
          () => api(`/api/leagues/${l.code}/control`, { body: { action: 'end' } }).then(() => toast('Tabellen-Spiel beendet', 'ok')))],
      });
    };
    const lgDoneRow = (l) => {
      const open = () => go('#/league/' + l.code), keep = l.keepUntil || l.endedAt + 24 * 3600e3;
      return sessRow({
        key: 'l:' + l.code + ':done', art: 'lg', cls: '.over' + urgency(keep), tile: ringTile('flag', keep, keep - l.endedAt), name: plain(l.title),
        sub: [h('span.se-left', { title: 'Auswertung bis ' + when(keep, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) + ' · ' + 'Danach wird sie automatisch gelöscht' }, icon('hourglass'), left(keep)), tierTags(l)],
        open, openLabel: 'Auswertung', stats: [span(l.createdAt, l.endedAt), stat('people', 'people', l.players, 'dabei')],
        acts: [go1('chart-column', 'Auswertung', open), end('Auswertung jetzt löschen', `Auswertung von „${plain(l.title)}“ jetzt löschen? Auch die Mitspielenden sehen ihr Ergebnis dann nicht mehr.`,
          () => api(`/api/leagues/${l.code}/control`, { body: { action: 'delete' } }), { ic: 'trash', label: 'Löschen' })],
      });
    };
    const colRow = (c) => {
      const open = () => go('#/collect/' + c.code);
      return sessRow({
        key: 'c:' + c.code, art: 'col', tile: h('span.se-tile', { 'aria-hidden': 'true' }, icon('mailbox')), name: 'Präsentationen einsammeln', sub: [kind('Einsammeln'), h('span', `in „${c.dirName}“`)], open, openLabel: 'Öffnen',
        stats: [code(c.code, 'Code zum Abgeben'), stat('people', 'mail', c.count, 'angekommen'), since(c.createdAt), until(c.createdAt, c.endsAt, 'Dann endet das Einsammeln von selbst, die Kopien bleiben')],
        acts: [go1('arrowRight', 'Öffnen', open), end('Einsammeln beenden – die Kopien bleiben', 'Einsammeln beenden? Danach kann niemand mehr etwas abgeben. Die Kopien bleiben in deinem Ordner.',
          () => api(`/api/collects/${c.code}/end`, { method: 'POST' }).then(() => toast('Einsammeln beendet', 'ok')), { opts: { safe: true } })],
      });
    };
    const lgOn = lgs.filter((l) => l.phase !== 'ended'), lgOver = lgs.filter((l) => l.phase === 'ended'); // beendete Tabellen-Spiele bleiben 2 Tage und stehen für sich
    const rows = [...sess.map(sessRowOf), ...lgOn.map(lgRow), ...cols.map(colRow)], over = lgOver.map(lgDoneRow);
    const long = !window.LocalWork && (sess.some((s) => s.mode === 'self') || lgOn.length);
    live.replaceChildren(...[
      ...(rows.length ? [...sessHead('live', 'Läuft gerade', rows.length, sum(sess, 'participants') + sum(lgOn, 'players'),
        long ? 'Sitzungen im eigenen Tempo laufen ohne dich weiter (bis zu 2 Tage), Tabellen-Spiele bis zur eingestellten Endzeit – auch über mehrere Tage. Nach dem Ende bleiben Ergebnisse 24 Stunden, bei Tabellen-Spielen 2 Tage.' : '', 'Laufzeit'), h('div.live-grid', stagger(rows))] : []),
      ...(over.length ? [...sessHead('over', 'Beendete Tabellen-Spiele', over.length, sum(lgOver, 'players')),
        h('p.keep-warn', icon('warning'), h('span', 'Ergebnisse von Tabellen-Spielen werden 2 Tage nach dem Ende endgültig gelöscht. Sichere sie vorher in der Auswertung als Excel-Tabelle.')), h('div.live-grid', stagger(over))] : []),
    ].filter(Boolean));
    liveItems = [
      ...sess.map((s) => ({ id: 's:' + s.code, kind: s.mode === 'self' ? 'Eigenes Tempo' : 'Live', name: plain(s.name || s.survey || s.title),
        sub: s.mode === 'self' ? `${s.participants} teilgenommen · ${s.online || 0} aktiv` : s.phase === 'lobby' ? `Warteraum · ${s.participants} dabei` : `${s.participants} dabei`, open: () => go('#/present/' + s.code), openLabel: 'Fortsetzen' })),
      ...lgs.filter((l) => l.phase !== 'ended').map((l) => ({ id: 'l:' + l.code, kind: 'Tabellen-Spiel', name: plain(l.title), sub: `${l.players} dabei`,
        open: () => go('#/league/' + l.code), openLabel: 'Öffnen' })),
      ...cols.map((c) => ({ id: 'c:' + c.code, kind: 'Einsammeln', name: c.dirName, sub: `${c.count} angekommen`, open: () => go('#/collect/' + c.code), openLabel: 'Öffnen' })),
    ];
    drawTabs();
  }
  /** Zeitraum als Kennzahl: am selben Tag die Uhrzeiten, sonst Start- und Endtag; genau im Hinweis */
  function span(a, b) {
    const full = (t) => when(t, { dateStyle: 'medium', timeStyle: 'short' }), short = (t) => when(t, { day: 'numeric', month: 'numeric' }), back = daysAgo(a);
    if (!b) return stat('time', 'clock', hm(a), short(a), full(a));
    const same = new Date(a).toDateString() === new Date(b).toDateString();
    return stat('time', 'clock', same ? `${hm(a)}–${hm(b)}` : `${short(a)}–${short(b)}`,
      (same ? (back === 0 ? 'Heute' : back === 1 ? 'Gestern' : short(a)) + ' · ' : '') + lasted(b - a), `${full(a)} – ${full(b)}`);
  }
  function drawHistory() {
    if (window.LocalWork) {
      histBody.replaceChildren(h('p.muted', 'Der Session-Server verwirft alle Ergebnisse beim Beenden. Ohne verbundene Spielleitung endet die Sitzung nach rund zehn Minuten, spätestens nach sechs Stunden.'));
      return;
    }
    if (!results) { histBody.replaceChildren(); return; }
    extra.results = results;
    const shown = results.slice(0, 30), scored = shown.some((r) => r.classScore);
    const row = (r) => {
      const keep = r.expiresAt || (r.endedAt || r.createdAt) + 24 * 3600e3, cs = r.classScore;
      return sessRow({
        key: 'r:' + r.id, art: 'done', cls: urgency(keep), tile: ringTile('chart-column', keep, 24 * 3600e3), name: plain(r.name || r.title), tour: 'sess.export',
        sub: [h('span.se-left', { title: 'Wird dann automatisch gelöscht' }, icon('hourglass'), left(keep)), r.name ? h('span', plain(r.title.slice(r.name.length + 3))) : null],
        stats: [span(r.createdAt, r.endedAt), stat('people', 'people', r.participants, 'Teilnehmende'), stat('num', 'slides', r.count, r.count === 1 ? 'Folie' : 'Folien'),
          !scored ? null : cs ? meter('trophy', '‹Kurs›', `${classPoints(cs.score)} / ${classPoints(cs.max)}`, share(cs.score, cs.max)) : h('span.se-meter.none')],
        acts: [r.errors ? h('button.btn.icon', { type: 'button', title: 'Fehlerheft', 'aria-label': 'Fehlerheft', onclick: () => errResults(r.id) }, icon('clipboard-list')) : null, ...exportButtons(() => api('/api/results/' + r.id)),
          h('button.btn.icon.danger', { type: 'button', title: 'Löschen', 'aria-label': 'Ergebnis löschen', onclick: async (e) => {
            const el = e.currentTarget.closest('.se-row');
            if (!(await confirmBox('Ergebnisse jetzt löschen?'))) return;
            try {
              await api('/api/results/' + r.id, { method: 'DELETE' });
              el.classList.add('se-out');
              await new Promise((ok) => setTimeout(ok, 220));
              results = results.filter((x) => x.id !== r.id);
              if (alive()) { drawTabs(); drawHistory(); }
            } catch (err) { toast(err.message, 'error'); }
          } }, icon('trash'))],
      });
    };
    histBody.replaceChildren(...[
      ...sessHead('done', 'Beendet', results.length, sum(results, 'participants'), 'Ergebnisse bleiben 24 Stunden nach dem Ende gespeichert – auch wenn die Sitzung vorher mehrere Tage lief. Bis dahin als PDF oder Excel herunterladen, danach werden sie automatisch gelöscht.', '24 Std. gespeichert'),
      results.length
        ? h('div.hist-list', stagger(shown.map(row)))
        : h('div.card.empty', h('div.big-emoji', icon('chart-no-axes-combined')), h('h3', 'Noch keine beendeten Sitzungen'), h('p.muted', 'Nach dem Beenden einer Sitzung stehen die Ergebnisse hier.')),
    ].filter(Boolean));
  }
  const alive = () => filesPane.isConnected;
  function show() {
    const s = state();
    const swap = s.tab !== tab, from = swap ? tabBar.querySelector('.on')?.getBoundingClientRect() : null;
    if (s.dir !== dir || swap) { search.value = ''; query = ''; wrap.classList.toggle('calm', swap); } // Reiterwechsel: Kacheln fliegen nicht einzeln ein
    ({ tab, dir } = s);
    if (tab === 'files') { lastDir = dir; setHome(dirHash(dir)); }
    drawTabs();
    if (swap) seenRows.clear(); // beim Öffnen des Reiters kommen die Zeilen wieder herein
    if (tab !== 'files') { if (swap && extra.live) drawLive(...extra.live); drawHistory(); } else if (!data || filesSig() !== drawnSig) drawFiles(); else if (drawStorage) drawStorage(); // unverändert: steht noch da
    if (swap) glideTabs(from);
  }
  const loadInvites = () => api('/api/invites').then((items) => { extra.invites = items; if (alive()) drawNotes(items.length); });
  dashNav = { alive, show, invites: loadInvites };
  if (!window.LocalWork) { // Geteiltes erscheint auch, während die Übersicht offen ist
    const look = () => { if (!document.hidden && !document.querySelector('.modal-bg, .menu-pop, .tour')) loadInvites().catch(() => {}); };
    const t = setInterval(look, 60000);
    document.addEventListener('visibilitychange', look);
    cleanup.push(() => { clearInterval(t); document.removeEventListener('visibilitychange', look); });
  }
  const back = arrivesFrom('edit');
  if (back) wrap.classList.add('calm'); // zurück aus dem Editor: Kacheln fliegen nicht einzeln ein
  drawTabs();
  drawHistory();
  if (extra.live) drawLive(...extra.live);
  if (data) drawFiles();
  if (back) slideIn(tab === 'files' ? filesPane : histPane, -18);

  const extras = [loadInvites().catch(() => {}), loadKiLinked(), loadLive(),
    loadResults().catch(() => { results = results || []; if (alive()) drawHistory(); })];
  try {
    const before = data && JSON.stringify(data);
    const [surveys, folders, dl] = await Promise.all([api('/api/surveys'), api('/api/folders').catch(() => []), api('/api/dirs').catch(() => []), window.LocalWork ? null : LocalImport.load(user)]);
    const fresh = { surveys, folders, dirs: dl };
    if (JSON.stringify(fresh) !== before) data = dashCache = fresh; // sonst bleiben die Objekte, mit denen die Kacheln arbeiten
    if (alive() && (data === fresh || filesSig() !== drawnSig)) { if (before) refreshFiles(); else drawFiles(); }
    // Mit dem Gerätespeicher abgleichen, ohne zu fragen (local-import.js)
    if (!window.LocalWork) Splash.then(() => LocalImport.sync(user, alive, reloadFiles));
    else if (!surveys.length) Splash.then(() => { if (alive()) LocalWork.welcome(); }); // local.js
  } catch (e) {
    if (!data) grid.replaceChildren(h('div.card.empty', { style: { gridColumn: '1/-1' } }, 'Fehler beim Laden: ' + e.message));
  }
  // Einladungen, laufende Sitzungen und Ergebnisse gehören mit ins erste Bild, halten es aber nicht lange auf
  await Promise.race([Promise.allSettled([...extras, drawStorage && drawStorage(), mathReady()]), new Promise((r) => setTimeout(r, 2500))]);
  complete();
}

/** Glocke in der Übersicht: Liste der Benachrichtigungen, ein Klick zeigt die geteilte Präsentation */
function notesMenu(btn, items) {
  menuAt(btn, [
    h('div.menu-label.note-label', 'Benachrichtigungen'),
    ...(items.length ? items.map((it) => ({ ic: icon(it.kind === 'collab' ? 'handshake' : 'mail-open'), label: plain(it.title) || 'Ohne Titel', tone: it.kind === 'collab' ? 'teal' : 'brand',
      hint: `${it.kind === 'collab' ? 'Gemeinsam bearbeiten' : 'Kopie'} · von ${it.from} · ${relTime(it.at)}`, fn: () => inviteDialog(it.id) }))
      : [h('p.note-none', 'Nichts Neues. Teilt jemand eine Präsentation mit dir, steht sie hier.')]),
  ]);
}
/** Geteilte Präsentation ansehen und entscheiden. Danach ist die Benachrichtigung weg; „Später“ lässt sie stehen. */
async function inviteDialog(id) {
  const refresh = () => { if (dashNav && dashNav.alive()) dashNav.invites().catch(() => {}); };
  let s;
  try { s = await api('/api/invites/' + id); } catch (e) { toast(e.message, 'error'); return refresh(); }
  if (usesMath(s.questions)) await loadKatex();
  const collab = s.kind === 'collab', title = plain(s.title) || 'Ohne Titel', qs = s.questions;
  let at = 0;
  modal((close) => {
    const frame = h('div.pv-frame'), pos = h('span', { 'aria-live': 'polite' });
    const prev = h('button.btn.icon', { type: 'button', title: 'Vorherige Folie', 'aria-label': 'Vorherige Folie', onclick: () => turn(-1) }, icon('prev'));
    const next = h('button.btn.icon', { type: 'button', title: 'Nächste Folie', 'aria-label': 'Nächste Folie', onclick: () => turn(1) }, icon('next'));
    const turn = (d) => {
      at = Math.max(0, Math.min(qs.length - 1, at + d));
      frame.replaceChildren(miniStage(qs[at], { theme: s.theme, design: s.design }));
      pos.textContent = `${at + 1} von ${qs.length}`;
      prev.disabled = at === 0; next.disabled = at === qs.length - 1;
    };
    if (qs.length) turn(0);
    const error = h('div.error-msg', { role: 'alert' });
    const act = async (fn) => {
      acts.querySelectorAll('button').forEach((b) => { b.disabled = true; });
      error.textContent = '';
      try { await fn(); close(); } catch (e) {
        if (e.status === 404) { close(); toast(e.message, 'error'); return refresh(); }
        error.textContent = e.message;
        acts.querySelectorAll('button').forEach((b) => { b.disabled = false; });
      }
    };
    const acts = h('div.inv-acts', { 'data-tour': 'inv.acts' },
      h('button.btn.ghost', { type: 'button', onclick: close }, 'Später'),
      h('button.btn', { type: 'button', onclick: () => act(async () => { await api('/api/invites/' + id, { method: 'DELETE' }); refresh(); }) }, 'Verwerfen'),
      h('button.btn.primary', { type: 'button', onclick: () => act(async () => {
        await api(`/api/invites/${id}/accept`, { body: {} });
        toast(collab ? `„${title}“ ist jetzt in deiner Übersicht – ihr arbeitet gemeinsam daran.` : `„${title}“ in deine Präsentationen übernommen.`, 'ok');
        if (dashNav && dashNav.alive()) dashboard();
      }) }, 'Übernehmen'));
    return [
      h('div.sd-head',
        h('div.sd-title', rich('h2', s.title || 'Ohne Titel'), h('p.sd-sub', lvDots(s.levels ? [0, 1, 2, 3].map((l) => qs.filter((q) => q.lvl === l).length) : null), `Geteilt von ${s.from}`, ' · ', countLabel(qs.length, qs.filter(isSlide).length), ' · ', relTime(s.at))),
        tourBtn('invite'),
        h('button.btn.icon.ghost.sd-x', { type: 'button', title: 'Schließen', 'aria-label': 'Schließen', onclick: close }, icon('close'))),
      qs.length ? h('div.inv-view', { 'data-tour': 'inv.view' }, frame, qs.length > 1 ? h('div.inv-nav', prev, pos, next) : null) : null,
      h('div.imp-kind' + (collab ? '.collab' : ''), h('span.imp-kind-ic', icon(collab ? 'handshake' : 'mail-open')),
        h('div', h('b', collab ? 'Gemeinsam bearbeiten' : 'Kopie für deine Sammlung'),
          h('small', collab ? `Es bleibt eine Präsentation – sie liegt bei ${s.from}. Löscht sie die Erstellerin, ist sie für alle weg.` : 'Du bekommst eine eigene Kopie. Änderungen daran sieht niemand sonst.'))),
      error, acts,
    ];
  }, { tour: 'invite' });
}

function demoSurvey() {
  return {
    title: 'Beispiel: Alle Fragetypen',
    questions: [
      { type: 'content', layout: 'title', title: 'Willkommen! 👋', text: 'Gleich geht’s los.' },
      { type: 'choice', title: 'Wie geht es dir heute?', options: ['Super 😄', 'Ganz gut 🙂', 'Geht so 😐', 'Müde 😴'] },
      { type: 'wordcloud', title: 'Was fällt dir zum Thema „Klima“ ein?', maxEntries: 3 },
      { type: 'scale', title: 'Wie gut hast du das Thema verstanden?', min: 1, max: 5, labels: ['gar nicht', 'sehr gut'] },
      { type: 'quiz', title: 'Was ist die Hauptstadt von Australien?', options: ['Sydney', 'Canberra', 'Melbourne', 'Perth'], correct: [1], time: 20 },
      { type: 'quiz', title: 'Welcher Bruch ist am größten?', options: ['$\\frac{2}{3}$', '$\\frac{3}{5}$', '$\\frac{5}{8}$', '$\\frac{7}{12}$'], correct: [0], time: 30 },
      { type: 'ranking', title: 'Was ist dir beim Lernen am wichtigsten?', options: ['Austausch', 'Gute Beispiele', 'Eigenes Tempo', 'Pausen'] },
      { type: 'open', title: 'Welche Frage hast du noch?', maxEntries: 2 },
    ],
  };
}
function demoPresentation() {
  return {
    title: 'Beispiel: Satz des Pythagoras', theme: 'ozean', qa: true,
    questions: [
      { type: 'content', layout: 'title', title: 'Der Satz des Pythagoras', text: Words.kind === 'school' ? 'Mathematik · Jahrgang 8' : 'Mathematik' },
      { type: 'content', layout: 'text', title: 'Worum geht es?', text: '- Gilt in **rechtwinkligen** Dreiecken\n- $a$ und $b$ sind die Katheten, $c$ ist die Hypotenuse\n- Es gilt:\n\n$$a^2 + b^2 = c^2$$', notes: 'Rechtwinkliges Dreieck an die Tafel skizzieren, Seiten beschriften.' },
      { type: 'quiz', during: true, title: 'Welche Seite ist die Hypotenuse?', options: ['Die längste Seite', 'Die kürzeste Seite', 'Eine der Katheten'], correct: [0] },
      { type: 'content', layout: 'text', title: 'Beispiel', text: 'Gegeben: $a = 3\\,\\text{cm}$, $b = 4\\,\\text{cm}$\n\n$$c = \\sqrt{3^2 + 4^2} = \\sqrt{25} = 5\\,\\text{cm}$$' },
      { type: 'quiz', during: true, title: 'Wie lang ist $c$ bei $a = 6$ und $b = 8$?', options: ['$10$', '$12$', '$14$', '$\\sqrt{14}$'], correct: [0] },
      { type: 'scale', during: true, title: 'Wie sicher fühlst du dich jetzt?', min: 1, max: 5, labels: ['unsicher', 'sehr sicher'] },
      { type: 'content', layout: 'quote', title: 'Pythagoras von Samos', text: 'Die Zahl ist das Wesen aller Dinge.' },
      { type: 'wordcloud', title: 'Wo begegnet dir der Satz im Alltag?', maxEntries: 2 },
    ],
  };
}
/** „3 Folien · 5 Fragen“ – Folien und Fragen stecken gemeinsam in einer Präsentation */
/** Schwierigkeitsstufen eines Quiz (Index = lvl der Frage) */
const LEVEL_LABELS = ['Grundlegend', 'Leicht', 'Mittel', 'Schwer'];
const LEVEL_COLORS = ['#3b82f6', '#22c55e', '#eab308', '#ef4444']; // blau, grün, gelb, rot
/** Stufe einer Frage (auch aus KI-Ausgaben: "level": "mittel", "stufe", "niveau", 0–3) – sonst null */
function levelIdx(x) {
  if (!x || typeof x !== 'object') return null;
  const v = [x.lvl, x.level, x.stufe, x.niveau].find((a) => a != null);
  if (typeof v === 'number') return Number.isInteger(v) && v >= 0 && v <= 3 ? v : null;
  const t = typeof v === 'string' ? v.trim().toLowerCase() : '';
  if (/^[0-3]$/.test(t)) return Number(t);
  if (/^(grund|basis)/.test(t)) return 0;
  if (/^(leicht|einfach)/.test(t)) return 1;
  if (/^mittel/.test(t)) return 2;
  if (/^(schwer|anspruchsvoll)/.test(t)) return 3;
  return null;
}
/** kleines Balken-Symbol für Stufe l (1–4 Balken gefüllt) */
const lvSig = (l) => h('span.lv-sig', { style: { '--lc': LEVEL_COLORS[l] }, 'aria-hidden': 'true' }, [0, 1, 2, 3].map((k) => h('i' + (k <= l ? '.on' : ''))));
/**
 * Welche Stufen ein Quiz hat: vier kleine Farbfelder in Schrifthöhe (vorhanden = gefüllt, fehlend = blass umrandet).
 * levels = Anzahl je Stufe; ohne Stufen null.
 */
function lvDots(levels) {
  if (!Array.isArray(levels)) return null;
  const tip = LEVEL_LABELS.map((n, l) => `${n}: ${levels[l] ? levels[l] + (levels[l] === 1 ? ' Element' : ' Elemente') : '–'}`).join('\n');
  return h('span.lv-dots', { title: 'Schwierigkeitsstufen\n' + tip, role: 'img', 'aria-label': 'Stufen: ' + LEVEL_LABELS.filter((_, l) => levels[l]).join(', ') },
    LEVEL_LABELS.map((_, l) => h('i' + (levels[l] ? '.on' : ''), { style: { '--lc': LEVEL_COLORS[l] } })));
}
/** Inhalt einer Präsentation für die Übersicht: bei Quizzen mit Niveaus „4 Niveaus · je 15 Fragen“ (jedes Niveau ist eine
 *  eigene Fassung mit eigener Titelfolie – deren Folien zusammenzuzählen wäre irreführend), sonst „3 Folien · 5 Fragen“ */
function contentLabel(s) {
  if (Array.isArray(s.levels) && Array.isArray(s.levelQs)) {
    const used = [0, 1, 2, 3].filter((l) => s.levels[l]);
    const qs = used.map((l) => s.levelQs[l]);
    const lo = Math.min(...qs), hi = Math.max(...qs);
    const per = lo === hi ? `je ${lo} ${lo === 1 ? 'Frage' : 'Fragen'}` : `${lo}–${hi} Fragen`;
    return `${used.length} ${used.length === 1 ? 'Niveau' : 'Niveaus'} · ${per}`;
  }
  return countLabel(s.count, s.slides || 0);
}
function countLabel(count, slides) {
  const qs = count - slides, parts = [];
  if (slides) parts.push(`${slides} ${slides === 1 ? 'Folie' : 'Folien'}`);
  if (qs || !slides) parts.push(`${qs} ${qs === 1 ? 'Frage' : 'Fragen'}`);
  return parts.join(' · ');
}
async function createSurvey() {
  const s = await api('/api/surveys', { body: { title: 'Neue Präsentation', questions: [{ type: 'content', layout: 'title', title: '' }], dir: lastDir } });
  go('#/edit/' + s.id);
}
/** Minispiel ohne Präsentation: Sitzung anlegen und den Warteraum öffnen */
async function startMinigame(game) {
  try { go('#/present/' + (await api('/api/sessions', { body: { game, arcadeWait: true } })).code); } catch (e) { toast(e.message, 'error'); }
}
/** Merker für den kleinen QR-Code einer Sitzung: true = eingeblendet, false = geschlossen, leer = noch nicht gewählt.
 *  Startdialog und Code-Knopf am Beamer setzen denselben Merker, angezeigt wird immer derselbe QR-Code (qrFloat). */
const smallQrKey = (code) => 'ms:qrsmall:' + code;
/** Startdialoge: Sprache der Präsentation als Symbol mit Aufklappmenü. Weltkugel = automatisch (jedes Gerät wie sonst), Flagge = fest für Host und Teilnehmende */
function langChoice(value, onPick, tour) {
  if (Lang.list.length < 2) return null;
  const list = ['', ...Lang.list], name = (l) => (l ? Lang.name(l, Lang.now) : 'Automatisch');
  let cur = list.includes(value) ? value : '';
  const btn = h('button.btn.icon.ghost.sd-lang', { type: 'button', 'data-tour': tour, 'aria-haspopup': 'menu', onclick: () => {
    menuAt(btn, list.map((l) => h('button.menu-item.lang-item' + (l === cur ? '.on' : ''), { type: 'button', role: 'menuitemradio', 'aria-checked': String(l === cur), 'data-lang': l || 'auto',
      onclick: (e) => { e.currentTarget.closest('.menu-pop')._close(); cur = l; draw(); onPick(l); btn.focus(); } }, h('span', langFlag(l)), name(l), l === cur ? icon('check') : null)));
  } });
  function draw() {
    btn.title = `Sprache der Präsentation: ${name(cur)}`;
    btn.setAttribute('aria-label', btn.title);
    btn.replaceChildren(langFlag(cur), icon('down'));
  }
  draw();
  return btn;
}
async function startSession(surveyId, { title, mode, world, layout, control, teamPace, paceScore, coop, teams, events, secret, lockAnswers, level, shuffle, name, qa, qaAnon, hostImages, fullSlides, noSlides, answersOnly, boardEach, qrSmall, miniMode, lang, errors } = {}) {
  try {
    const r = await api('/api/sessions', { body: { surveyId, words: Words.kind, ...(errors ? { errors: true } : {}), ...(mode === 'live' ? { arcadeWait: true } : {}), ...(lang ? { lang } : {}), ...(mode === 'live' && miniMode && miniMode !== 'off' ? { miniMode } : {}), ...(level != null ? { level } : {}), ...(mode === 'self' ? { mode } : {}), ...(teamPace ? { teamPace: true, ...(paceScore === 'avg' ? { paceScore: 'avg' } : {}) } : {}), ...(world ? { world: true, layout, ...(control === 'stick' ? { control } : {}), ...(events === false ? { events: false } : {}), ...(secret ? { secret: true } : {}) } : {}), ...(coop ? { classScoring: 'average' } : {}), ...(teams >= 2 ? { teams } : {}), ...(lockAnswers ? { lockAnswers: true } : {}), ...(qa === false ? { qa: false } : qaAnon ? { qaAnon: true } : {}), ...(hostImages && !world ? { hostImages: true } : {}), ...(fullSlides ? { fullSlides: true } : noSlides ? { noSlides: true } : {}), ...(answersOnly ? { answersOnly: true } : {}), ...(boardEach && !world && mode !== 'self' ? { boardEach: true } : {}), ...(shuffle === false ? { shuffle: false } : {}), ...(name ? { name } : {}) } });
    if (qrSmall) store.set(smallQrKey(r.code), true); // kleiner QR-Code oben links gleich ab der ersten Folie
    if (r.errorsOff) toast('Das Fehlerheft ist in deiner Organisation abgeschaltet. Die Sitzung läuft ohne.');
    go('#/present/' + r.code);
  } catch (e) { toast(e.message, 'error'); }
}
/**
 * Sitzung starten in zwei Schritten: 1. Ablauf und Darstellung, 2. Spielweise und Optionen.
 * Die letzte Wahl wird gemerkt – „Sofort starten“ übernimmt sie direkt nach Schritt 1.
 * sv = { id, title, types: [...], quiz, levels?: [Anzahl je Stufe], level?: vorgewählte Stufe }
 * Quiz mit Schwierigkeitsstufen: zuerst die Stufe wählen (Pflicht, wird je Präsentation gemerkt).
 */
function startDialog(sv) {
  const offline = window.lessonStore?.offline() || (window.LocalWork && (window.QZ_APP || !LocalWork.live()) && !sv.connected);
  const prefs = Object.assign({ mode: 'live', world: false, layout: 'round', control: 'tap', play: 'solo', teams: 2, paceScore: 'vote', events: true, secret: false, change: true, mix: true, qa: true, hostImages: false, fullSlides: false, noSlides: false, answersOnly: false, boardEach: false, miniMode: 'off', qrSmall: false, errors: false }, store.get('ms:startPrefs', {}), (user && user.startPrefs) || {}); // gilt auf allen Geräten der Lehrkraft
  if (prefs.miniMode === 'off' && prefs.randomArcade) prefs.miniMode = 'random'; // früher eine eigene Einstellung
  const types = new Set(sv.types || []);
  const hasScoring = sv.quiz != null ? !!sv.quiz : types.has('quiz') || ['estimate', 'gap', 'match', 'group'].some((t) => types.has(t));
  // Antworten ändern: nur sinnvoll, wenn es Abstimmungen gibt (Quizfragen sind ohnehin endgültig)
  const changeable = !types.size || ['choice', 'scale', 'ranking', 'estimate'].some((t) => types.has(t));
  // Antworten mischen: nur bei Quizfragen mit Antwortknöpfen
  const mixable = !types.size || types.has('quiz');
  const s = { ...prefs };
  s.lang = Lang.list.includes(prefs.lang) ? prefs.lang : '';
  const langBtn = offline ? null : langChoice(s.lang, (l) => { s.lang = l; }, 'start.lang');
  s.qa = prefs.qa !== false; // Fragen aus der Klasse zulassen (Standard an, wie bisher)
  s.qaNames = prefs.qaNames === true; // Namen nur nach ausdrücklicher Auswahl
  const lvCounts = Array.isArray(sv.levels) ? sv.levels : null;
  if (lvCounts) {
    const want = sv.level != null ? sv.level : store.get('ms:lvl:' + sv.id, null);
    s.level = want != null && lvCounts[want] ? want : lvCounts.filter(Boolean).length === 1 ? lvCounts.findIndex(Boolean) : null;
  }
  const needLevel = () => lvCounts && s.level == null;
  let lastMini = s.miniMode !== 'off' ? s.miniMode : 'random'; // Auswahlart beim Wiedereinschalten
  let step = 1;
  /** Schritte des Dialogs. „Spielweise“ entfällt, wenn es dort nichts zu wählen gibt (Umfrage im eigenen Tempo, klassisch) */
  const steps = () => [[1, 'Ablauf', 'start.s1'], hasScoring || s.mode !== 'self' || s.world ? [2, 'Spielweise', 'start.s2'] : null, [3, 'Optionen', 'start.s3']].filter(Boolean);
  /** Nachbar des aktuellen Schritts: d = 1 weiter, -1 zurück */
  const near = (d) => { const l = steps(); return l[l.findIndex(([n]) => n === step) + d][0]; };
  // „Testen“: eigene Ansicht statt der Schritte, läuft immer nur auf diesem Gerät; ohne Verbindung gibt es nur sie
  let testing = !!offline;
  s.testView = 'host';
  // optionaler Name (z. B. „Klasse 5e“) – hilft später beim Einordnen der Ergebnisse; leer = Titel der Präsentation
  const nameIn = h('input.input.sd-name-in', { maxlength: 60, placeholder: plain(sv.title || '') || 'z. B. ‹Kurs A›', 'aria-label': 'Name der Sitzung (optional)', autocomplete: 'off',
    onkeydown: (e) => { if (e.key === 'Enter') { e.preventDefault(); const p = foot.querySelector('.btn.primary'); if (p && !p.disabled) p.click(); } } });
  const nameBox = h('label.sd-name', { 'data-tour': 'start.name' }, h('span.sd-name-l', 'Sitzungsname', h('small', 'Optional')), nameIn);
  const coopOk = () => hasScoring && s.mode !== 'pace';
  const head = h('div.sd-head');
  const body = h('div.sd-body');
  const foot = h('div.sd-foot');

  /** große Auswahl-Kachel */
  const tile = (key, val, icon, title, sub, { off = false, tip = '', beta = false } = {}) => {
    const on = s[key] === val;
    return h('button.sd-tile' + (on ? '.on' : '') + (off ? '.off' : ''), {
      type: 'button', 'aria-pressed': String(on), disabled: off, title: tip,
      'data-choice': key, onclick: () => { s[key] = val; draw(key); },
    }, h('span.sd-ic', icon), h('b', title, beta ? [' ', h('span.sd-beta', 'Beta')] : null), sub ? h('small', sub) : null);
  };
  /** Schalter-Zeile: nur Titel, Erklärung höchstens kurz */
  const opt = (key, icon, title, sub, { off = false, tip = '', set = null, tour = null } = {}) => h('label.toggle-row.sd-opt' + (off ? '.off' : ''), { title: tip, ...(tour ? { 'data-tour': tour } : {}) },
    h('span.sd-opt-t', h('span.sd-opt-ic', icon), h('span', title, sub ? h('small', sub) : null)),
    off ? h('span.sd-opt-na', 'aus') : switchEl(!!s[key], (v) => { s[key] = v; if (set) set(v); }));

  async function localStart(e) {
    const button = e.currentTarget;
    button.disabled = true;
    try {
      const deck = sv.deck || await api('/api/surveys/' + sv.id);
      if (!button.isConnected) return;
      const questions = deck.questions.filter(q => !lvCounts || (q.lvl ?? 2) === s.level);
      if (!questions.length) throw new Error('Keine Folien zum Testen vorhanden.');
      closeDlg();
      if (s.testView === 'player') PlayerTest.show({ deck: { ...deck, questions }, title: deck.title, lang: s.lang, mix: s.mix !== false, change: s.change !== false });
      else await present('local', { ...deck, questions: PlayerTest.prepare(questions, s.mix !== false) }); // gemischt wie in einer echten Sitzung, sonst steht beim Ordnen schon die Lösung da
    } catch (err) {
      toast(err.message, 'error');
      if (!button.isConnected && app.querySelector('.present')) route();
    } finally { button.disabled = false; }
  }

  function start(useSaved = false) {
    const o = useSaved ? { ...prefs, qaNames: s.qaNames, mode: s.mode, world: s.world, layout: s.layout, control: s.control } : s;
    const quiz = hasScoring;
    const teamPace = o.mode === 'pace'; // 2D und 3D
    const coop = quiz && o.play === 'class' && !teamPace;
    const teams = teamPace || (quiz && o.play === 'teams') ? o.teams : 0;
    const secret = !!o.secret && o.world && !coop && !teamPace;
    if (needLevel()) { go2(1); toast('Bitte zuerst eine Stufe wählen', 'error'); return; }
    const keep = { lang: s.lang, mode: o.mode, world: !!o.world, layout: o.layout, control: o.control === 'stick' ? 'stick' : 'tap', play: o.play, teams: o.teams, paceScore: o.paceScore === 'avg' ? 'avg' : 'vote', events: o.events !== false, secret: !!o.secret, change: o.change !== false, mix: o.mix !== false, qa: o.qa !== false, qaNames: o.qaNames !== false, hostImages: !!o.hostImages, fullSlides: !!o.fullSlides, noSlides: !!o.noSlides, answersOnly: !!o.answersOnly, boardEach: !!o.boardEach, miniMode: o.miniMode, qrSmall: !!o.qrSmall, errors: !!o.errors };
    store.set('ms:startPrefs', keep);
    if (user && !user.pupil) { user.startPrefs = keep; api('/api/me/start-prefs', { method: 'PUT', body: keep }).catch(() => {}); } // nächste Sitzung – auch auf anderen Geräten – startet mit denselben Werten
    if (lvCounts) store.set('ms:lvl:' + sv.id, s.level);
    closeDlg();
    startSession(sv.id, { lang: s.lang, miniMode: o.mode === 'live' ? o.miniMode : 'off', mode: o.mode, world: o.world, layout: o.layout, control: o.control, teamPace, paceScore: teamPace && o.paceScore === 'avg' ? 'avg' : null, coop, teams, events: o.events !== false, secret, lockAnswers: changeable && o.change === false, level: lvCounts ? s.level : null, shuffle: !(mixable && o.mix === false), name: nameIn.value.trim(), qa: o.qa !== false, qaAnon: o.qaNames === false, hostImages: !o.world && !teamPace && !!o.hostImages, fullSlides: o.mode === 'live' && !!o.fullSlides, noSlides: o.mode === 'live' && !!o.noSlides, answersOnly: o.mode === 'live' && !o.world && !!o.answersOnly, boardEach: !!quiz && !o.world && o.mode !== 'self' && !!o.boardEach, qrSmall: !teamPace && !!o.qrSmall, errors: quiz && !!o.errors && !user?.errorsOff });
  }
  function go2(n) {
    if (step === n) return;
    step = n;
    draw();
    body.scrollTop = 0;
    head.querySelector('.sd-step.on').focus({ preventScroll: true });
    body.classList.remove('sd-in'); void body.offsetWidth; body.classList.add('sd-in');
  }

  function draw(choice) {
    const quiz = hasScoring;
    const count = sv.quizCounts?.[s.level ?? 0]; // Quizfragen der gewählten Stufe
    const short = count != null && count < 5; // zufällige Minispiele: höchstens eines je fünf Quizfragen
    if (s.play === 'class' && !quiz) s.play = 'solo';
    head.replaceChildren(
      h('div.sd-title', h('h2', 'Sitzung starten'), h('p.sd-sub', plain(sv.title || ''))),
      h('div.sd-steps', { role: 'group', 'aria-label': 'Schritte' }, steps().map(([n, label, tour], i) =>
        h('button.sd-step' + (step === n ? '.on' : '') + (step > n ? '.done' : ''), { type: 'button', 'data-tour': tour, 'aria-current': step === n ? 'step' : null, autofocus: step === n, disabled: n > 1 && needLevel(), onclick: () => go2(n) },
          h('span.sd-num', step > n ? icon('check') : String(i + 1)), h('span', label)))),
      ...(langBtn ? [langBtn] : []),
      tourBtn('start'),
      h('button.btn.icon.ghost.sd-x', { type: 'button', title: 'Schließen', 'aria-label': 'Schließen', onclick: () => closeDlg() }, icon('close')));

    const levels = lvCounts ? [
        h('h3', 'Schwierigkeitsstufe', needLevel() ? h('span.sd-required', 'Bitte auswählen') : null),
        h('div.sd-tiles.four.sd-lv', { 'data-tour': 'start.level' }, LEVEL_LABELS.map((name, l) => {
          const n = lvCounts[l] || 0;
          return tile('level', l, lvSig(l), name, n ? `${n} ${n === 1 ? 'Element' : 'Elemente'}` : 'noch leer',
            { off: !n, tip: n ? `‹Der Kurs› spielt die Stufe „${name}“` : 'Diese Stufe hat noch keine Fragen' });
        }))
    ] : [];
    const test = h('button.btn.sd-test', {
      type: 'button', 'data-tour': 'start.test', disabled: needLevel(), onclick: () => { testing = true; draw(); body.scrollTop = 0; body.querySelector('.sd-tile.on')?.focus({ preventScroll: true }); }, title: 'Präsentation als Host oder Spieler ausprobieren'
    }, icon('eye'), ' Testen');
    if (testing) {
      head.querySelector('.sd-steps').remove();
      head.querySelector('h2').textContent = 'Präsentation testen';
      if (s.testView === 'host') langBtn?.remove(); // die Sprache gilt nur für die Teilnehmer-Seite, dieses Fenster bleibt, wie es ist
      body.replaceChildren(...(offline ? levels : []),
        h('h3', 'Ansicht'),
        h('div.sd-tiles', { 'data-tour': 'start.testview' },
          tile('testView', 'host', icon('monitor'), 'Host', 'So führst du durch die Präsentation'),
          tile('testView', 'player', icon('phone'), 'Spieler', 'Alleine im eigenen Tempo mitspielen')),
        h('p.sd-hint', icon('info'), ' ', 'Der Test läuft nur auf diesem Gerät, immer klassisch ohne 3D.'),
        h('p.muted', 'Beim Testen werden keine Ergebnisse gespeichert.'));
      foot.replaceChildren(
        offline ? '' : h('button.btn', { type: 'button', onclick: () => { testing = false; draw(); body.scrollTop = 0; } }, icon('arrowLeft'), ' Zurück'),
        h('button.btn.primary.sd-local', { type: 'button', disabled: needLevel(), onclick: localStart }, playIcon(), ' Test starten'));
      if (window.LocalWork && offline) foot.append(h('button.btn', { onclick: async () => {
        closeDlg();
        if (await LocalWork.connect()) startDialog({ ...sv, connected: true });
      } }, 'Mit Server starten'));
    } else if (step === 1) {
      body.replaceChildren(...levels,
        h('h3', 'Ablauf'),
        h('div.sd-tiles.three', { 'data-tour': 'start.mode' },
          tile('mode', 'live', icon('zap'), 'Live', 'Du gibst das Tempo vor'),
          tile('mode', 'self', icon('pace'), 'Eigenes Tempo', 'Alle arbeiten unabhängig'),
          tile('mode', 'pace', icon('compass'), 'Team-Pace', 'Jedes Team bestimmt sein Tempo')),
        s.mode !== 'live' && types.has('video') ? h('p.sd-hint', icon('film'), ' Videos laufen auf den Geräten und halten an ihren Stopps an. Am besten mit Kopfhörern.') : null,
        h('h3', 'Darstellung'),
        h('div.sd-tiles', { 'data-tour': 'start.world' },
          tile('world', false, icon('phone'), 'Klassisch', 'Folien mit Antwortfeldern'),
          tile('world', true, icon('castle'), '3D-Abenteuer', 'Mit Figuren durch die Spielwelt', { beta: true })),
        s.world && quiz ? h('p.sd-hint', icon('info'), ' ', 'Quizfragen in der Spielwelt haben mindestens 45 Sekunden Zeit, Aufgaben mit vielen Karten bis zu 110.') : null,
        s.world && sv.w3big ? h('p.sd-hint', icon('info'), ' ', sv.w3big === 1 ? 'Eine Frage erscheint wegen der vielen Antworten als Karte über der Landschaft.' : `${sv.w3big} Fragen erscheinen wegen der vielen Antworten als Karten über der Landschaft.`) : null,
        nameBox);
      const quickPlay = s.mode === 'pace' ? prefs.teams + ' Teams · ' + (prefs.paceScore === 'avg' ? 'Durchschnitt' : 'Votum')
        : quiz && prefs.play === 'teams' ? prefs.teams + ' Teams'
        : quiz ? (prefs.play === 'class' && coopOk() ? '‹Als Kurs›' : 'Einzeln') : '';
      foot.replaceChildren(
        h('div.sd-quick', { 'data-tour': 'start.quick' }, h('button.btn', { onclick: () => start(true), disabled: needLevel() }, playIcon(), ' Sofort starten'),
          h('small', [quickPlay, s.mode === 'live' && !short && prefs.miniMode !== 'off' ? (prefs.miniMode === 'vote' ? 'Minispiele per Abstimmung' : prefs.miniMode === 'host' ? 'Minispiele nach Wahl' : 'Minispiele per Zufall') : 'Mit gespeicherten Optionen'].filter(Boolean).join(' · '))),
        h('button.btn.primary', { onclick: () => go2(near(1)), disabled: needLevel() }, 'Weiter ', icon('arrowRight')));
    } else if (step === 2) {
      // Minispiele kommen immer zufällig (server.js planArcade). Hier wird nur eingestellt, wer das Spiel dann auswählt
      const limit = count == null ? null : Math.floor(count / 5);
      const mini = s.miniMode;
      const setMini = (v, focus) => {
        s.miniMode = v;
        if (v !== 'off') lastMini = v;
        draw();
        body.querySelector('.sd-mini ' + focus)?.focus({ preventScroll: true });
      };
      const how = { random: 'QuizE lost das Spiel aus.', host: 'Es stehen vier zufällige Spiele zur Auswahl und du entscheidest.', vote: 'Es stehen vier zufällige Spiele zur Auswahl und alle stimmen 10 Sekunden lang ab.' };
      const miniSetup = s.mode === 'live' ? h('section.sd-mini', { 'data-tour': 'start.mini' },
        h('label.sd-mini-head', h('span', h('b', icon('gamepad'), ' Minispiele'), h('small',
          mini === 'off' ? 'Aus: Es kommt kein Spiel von selbst. Selbst starten kannst du jederzeit eins.'
            : short ? 'Kommen zufällig, aber erst ab 5 Quizfragen. In dieser Präsentation kommt deshalb keins von selbst.'
            : ['Kommen zufällig, gegen Ende immer wahrscheinlicher. ', limit ? 'Höchstens ' + limit + (limit === 1 ? ' Spiel' : ' Spiele') + ' bei ' + count + ' Quizfragen.' : 'Höchstens eins je 5 Quizfragen.'])),
          switchEl(mini !== 'off', (on) => setMini(on ? lastMini : 'off', 'input'))),
        mini === 'off' ? null : [h('b.sd-mini-how', 'Wer wählt das Spiel aus?'),
          seg([['random', 'Zufall'], ['host', 'Host wählt'], ['vote', 'Abstimmung']], mini, (v) => setMini(v, '.seg .on')),
          h('small', how[mini])]) : null;
      body.replaceChildren(...[
        s.mode === 'pace' ? h('h3', 'Teamwertung') : quiz ? h('h3', 'Spielweise') : null,
        s.mode === 'pace' ? h('div.sd-tiles', { 'data-tour': 'start.score' },
          tile('paceScore', 'vote', icon('hand'), /*@title*/'Votum', 'Die meisten Stimmen zählen', { tip: 'Das Team stimmt gemeinsam ab: beim Quiz zählt die Mehrheit, bei Schätzfragen der Median. Antworten lassen sich zum Absprechen ändern.' }),
          tile('paceScore', 'avg', icon('timer'), 'Durchschnitt', 'Jede:r punktet, Ø zählt', { tip: 'Alle antworten wie allein – wer schneller richtig liegt, bekommt mehr Punkte. Fürs Team zählt der Durchschnitt; weiter geht es, wenn alle geantwortet haben.' })) : null,
        s.mode === 'pace' ? h('p.sd-hint', s.paceScore === 'avg' ? 'Jede:r antwortet selbst, schnelle richtige Antworten bringen mehr Punkte. Das Team geht gemeinsam weiter, sobald alle geantwortet haben.'
          : 'Jedes Team stimmt gemeinsam ab und wechselt selbst zur nächsten Aufgabe. Beim Quiz zählt die Mehrheit, bei Schätzfragen der Median.') : null,
        quiz && s.mode !== 'pace' ? h('div.sd-tiles.three', { 'data-tour': 'start.play' },
          tile('play', 'solo', icon('trophy'), 'Einzeln', 'Jeder gegen jeden', { tip: 'Eigene Punkte, Bestenliste mit Podium' }),
          tile('play', 'teams', icon('flag'), 'Teams', 'Der Teamdurchschnitt zählt', { tip: 'Zufällige, gleich große Teams – es zählt der Durchschnitt' }),
          tile('play', 'class', icon('handshake'), '‹Kurs›', 'Gemeinsam Punkte sammeln', { tip: 'Für jede Aufgabe zählt der Durchschnitt der Einzelpunkte.' })) : null,
        s.mode === 'pace' || (quiz && s.play === 'teams') ? h('div.sd-teams', { 'data-tour': 'start.teams' },
          h('span.sd-teams-lbl', 'Teams'), // Anzahl 2–6 als Zahlen-Segment: passt auch auf schmale Handys in eine Zeile
          h('div.seg.sd-teams-n', { role: 'group', 'aria-label': 'Anzahl Teams' }, TEAMS.slice(1).map((_, k) => k + 2).map((n) => h('button' + (s.teams === n ? '.on' : ''), { type: 'button', 'data-choice': 'teams', 'aria-pressed': String(s.teams === n), 'aria-label': `${n} Teams`, onclick: () => { s.teams = n; draw('teams'); } }, String(n)))),
          h('div.sd-team-chips', TEAMS.slice(0, s.teams).map((t) => h('span.lt-chip', { style: { '--c': t.color } }, `${t.icon} ${t.name}`)))) : null,
        s.world ? h('h3', 'Levelaufbau') : null,
        s.world ? h('div.sd-tiles', { 'data-tour': 'start.layout' },
          tile('layout', 'round', icon('circle'), 'Runde Level', 'Bekannte Arena mit kurzen Wegen'),
          tile('layout', 'adventure', icon('map'), 'Abenteuerlevel', 'Wechselnde Wege, Plätze und Ruinen')) : null,
        s.world ? h('h3', 'Steuerung') : null,
        s.world ? h('div.sd-tiles', { 'data-tour': 'start.control' },
          tile('control', 'tap', icon('hand'), 'Antippen', 'Ziel antippen, die Figur läuft hin'),
          tile('control', 'stick', icon('gamepad'), 'Joystick', 'Figur frei mit dem Daumen lenken')) : null,
        miniSetup].flat().filter(Boolean));
      foot.replaceChildren(
        h('button.btn', { type: 'button', onclick: () => go2(near(-1)) }, icon('arrowLeft'), ' Zurück'),
        h('button.btn.primary', { type: 'button', onclick: () => go2(near(1)) }, 'Weiter ', icon('arrowRight')));
    } else {
      const sum = h('button.sd-sum', { type: 'button', onclick: () => go2(1), title: 'Ablauf ändern' },
        lvCounts && s.level != null ? [lvSig(s.level), ' ', LEVEL_LABELS[s.level], h('span.sd-dot', '·')] : null,
        nameIn.value.trim() ? [icon('tag'), h('span.sd-session', nameIn.value.trim()), h('span.sd-dot', '·')] : null,
        s.mode === 'pace' ? [icon('compass'), ' Team-Pace'] : s.mode === 'self' ? [icon('pace'), ' Eigenes Tempo'] : [icon('zap'), ' Live'], h('span.sd-dot', '·'), s.world ? (s.layout === 'adventure' ? [icon('map'), ' Abenteuerlevel'] : [icon('circle'), ' Runde Level']) : [icon('phone'), ' Klassisch'],
        s.mode === 'pace' || (quiz && s.play === 'teams') ? [h('span.sd-dot', '·'), icon('flag'), ' ', s.teams + ' Teams'] : quiz ? [h('span.sd-dot', '·'), s.play === 'class' ? [icon('handshake'), ' ', '‹Als Kurs›'] : [icon('trophy'), ' ', 'Einzeln']] : null,
        h('span.sd-edit', 'ändern'));
      // „Namen bei Fragen anzeigen“ hängt an „Fragen zulassen“ (ohne Fragen gibt es nichts anzuzeigen)
      const qaNamesRow = s.mode !== 'pace' ? opt('qaNames', icon('person'), 'Namen bei Fragen anzeigen', 'Ohne Namen bleiben Fragen anonym', { tip: 'Fragen, die die Teilnehmenden während der Sitzung an dich schicken, erscheinen in deiner Liste mit Namen. Ausgeschaltet bleiben sie anonym.' }) : null;
      if (qaNamesRow) { qaNamesRow.hidden = !s.qa; qaNamesRow.classList.add('sd-sub-opt'); }
      const group = (tour, title, ...items) => items.some(Boolean)
        ? h('section.sd-group', { 'data-tour': tour }, h('h3', title), h('div.sd-opts', items)) : null;
      const answers = group('start.answers', 'Antworten und Punkte',
        mixable ? opt('mix', icon('shuffle'), 'Antworten mischen', s.mode === 'self' ? 'für jede:n anders' : 'zufällige Reihenfolge', { tip: 'Die Antworten von Quizfragen stehen nicht immer an derselben Stelle – so merkt man sich beim Wiederholen keine Farben-Reihenfolge.' }) : null,
        changeable && s.mode !== 'pace' ? opt('change', icon('edit'), 'Antworten ändern erlauben', s.mode === 'self' ? 'Dafür geht es auch zurück' : 'Bis zum Ende der Abstimmung', { tip: 'Bis die Frage geschlossen wird, können alle ihre Antwort bei Abstimmungen, Skalen und Rankings anpassen. Im eigenen Tempo können sie dafür zurückgehen, sonst geht es nur vorwärts. Quizfragen sind immer endgültig.' }) : null,
        quiz && !user?.errorsOff ? opt('errors', icon('clipboard-list'), 'Fehlerheft', 'Am Ende sehen alle ihre eigenen Fehler', { tip: 'Du siehst eine Rangliste der häufigsten Fehler und die Fehler jeder Person. Ist der Schalter aus, wird dazu nichts ausgewertet.', tour: 'start.errors' }) : null,
        quiz && !s.world && s.mode !== 'self' ? opt('boardEach', icon('trophy'), s.play === 'class' && coopOk() ? '‹Kursstand› nach jeder Frage' : 'Rangliste nach jeder Frage', 'Zwischenstand im Quiz zeigen', { tip: s.play === 'class' && coopOk() ? 'Nach der Auflösung erscheint vorne der gemeinsame Punktestand. Auf den Geräten bleibt die Auflösung stehen.' : 'Nach jeder aufgelösten Quizfrage kommt vorne die Rangliste, auf den Geräten bleibt „Richtig“ oder „Falsch“ stehen. Sie startet mit dem Stand von vorher, dann rücken alle animiert auf ihre neuen Plätze. Danach geht es mit „Weiter“ zur nächsten Frage. Auch nach einem Minispiel erscheint die Rangliste. Nach der letzten Frage kommt direkt die Siegerehrung.' }) : null,
      );
      // Folien live auf den Geräten: gar nicht, nur der Titel (Standard) oder ganz
      const slideSub = { none: 'Folien laufen nur vorne, auf den Geräten erscheinen nur Fragen', title: 'Auf den Geräten steht nur der Titel', full: 'Mit Text und Bild, im selben Takt wie vorne' };
      const slideNow = s.fullSlides ? 'full' : s.noSlides ? 'none' : 'title';
      const slideHint = h('small', { 'aria-live': 'polite' }, slideSub[slideNow]);
      const slidesRow = s.mode === 'live' && (!types.size || types.has('content') || types.has('video')) ? h('div.toggle-row.sd-opt.sd-slides', { title: 'Tablets zeigen Folien immer so aufgebaut wie vorne. Im eigenen Tempo sehen alle die ganze Folie.' },
        h('span.sd-opt-t', h('span.sd-opt-ic', icon('file')), h('span', 'Folien auf den Geräten', slideHint)),
        seg([['none', 'Keine'], ['title', 'Nur Titel'], ['full', 'Ganze Folie']], slideNow, (v) => { s.noSlides = v === 'none'; s.fullSlides = v === 'full'; slideHint.textContent = tx(slideSub[v]); })) : null;
      const display = group('start.display', 'Anzeige',
        slidesRow,
        s.mode === 'live' && !s.world && (!types.size || [...types].some((t) => t !== 'content' && t !== 'video')) ? opt('answersOnly', icon('hand'), 'Nur Antworten auf den Geräten', 'Frage und Bild stehen nur vorne', { tip: 'Auf den Geräten erscheinen nur die Antwortmöglichkeiten oder das Eingabefeld. Fragetext und Bild lesen alle vorne am Beamer. Aussagen, Lückentexte und Bilder in Antworten bleiben sichtbar, weil man sie zum Antworten braucht.' }) : null,
        !s.world && s.mode !== 'pace' ? opt('hostImages', icon('image'), 'Bilder nur beim Host zeigen', 'Handys zeigen keine Bilder', { tip: 'Bilder, Folien-Hintergründe und Antwortbilder erscheinen nur auf dem Beamer. Die Teilnehmenden sehen Text und Antwortknöpfe – so schauen alle nach vorne.' }) : null,
        s.mode !== 'pace' && opt('qrSmall', icon('qr'), 'QR-Code klein oben links', 'Nachzügler können jederzeit beitreten', { tip: 'Der QR-Code zum Beitreten bleibt ab der ersten Folie klein in der Ecke oben links stehen. Ausblenden geht jederzeit mit dem ✕, wieder einblenden über den Code-Knopf.' }),
      );
      const questions = group('start.qa', 'Fragen ‹aus dem Kurs›',
        opt('qa', icon('hand'), 'Fragen zulassen', 'Teilnehmende können dir Fragen schicken', { tip: 'An: Auf den Handys gibt es einen Knopf „Frage“, die Fragen erscheinen bei dir in einer Liste. Aus: Es können keine Fragen gestellt werden.', set: (v) => { if (qaNamesRow) qaNamesRow.hidden = !v; } }),
        qaNamesRow);
      const world = group('start.w3', '3D-Spielwelt',
        s.world && !(s.mode === 'pace' && s.paceScore === 'avg') ? opt('events', icon('dices'), 'Zufalls-Ereignisse', s.mode==='pace'?'Zweite Chance':'Zweite Chance, Erdbeben, Nebel …', { tip: 'Ab und zu passiert etwas in der Landschaft – Schilde schützen. Von Hand auslösen geht immer.' }) : null,
        s.world && s.mode !== 'pace' ? opt('secret', icon('venetian-mask'), 'Geheimer Modus', 'Andere Figuren unsichtbar', s.play === 'class' && quiz && coopOk() ? { off: true, tip: 'Beim gemeinsamen Spiel ‹als Kurs› sieht man sich gegenseitig.' } : { tip: 'Auf den Handys sieht man die anderen Figuren nicht – nur du siehst vorne, wo alle sind.' }) : null,
      );
      body.replaceChildren(
        sum,
        h('div.sd-groups', answers, display, questions, world));
      foot.replaceChildren(
        h('button.btn', { onclick: () => go2(near(-1)) }, icon('arrowLeft'), ' Zurück'),
        h('button.btn.primary', { 'data-tour': 'start.go', onclick: () => start() }, playIcon(), ' Sitzung starten'));
    }
    if (!testing) foot.insertBefore(test, foot.lastChild);
    if (choice) body.querySelector('[data-choice="' + choice + '"].on')?.focus({ preventScroll: true });
  }
  const box = h('div.sd.session-setup', head, body, foot);
  draw();
  const closeDlg = modal(() => [box], { wide: true });
  box.parentElement.setAttribute('aria-label', 'Sitzung starten');
}

// ===================================================== Editor
function blankQuestion(type, extra = {}) {
  const base = { id: uid(), type, title: '' };
  if (Object.hasOwn(ArcadeRules.games,type) || type === 'random' || type === 'vote')
    return { ...base, type:'content', mini:type, title:MiniDemo.info(type).name, ...extra };
  if (Object.hasOwn(MiniGames.games, type)) {
    const game = MiniGames.games[type];
    return { ...base, type: 'quiz', mini: type, difficulty: 1, title: game.name, time: game.time,
      options: type === 'sprint' ? ['Im Ziel', 'Ohne Treffer'] : MiniGames.options.slice(), correct: [0], ...extra };
  }
  const rt = { readTime: 5 }; // neue Fragen: 5 s Lesezeit
  if (type === 'truefalse') return { ...base, ...rt, type: 'quiz', tf: true, options: [...TF_WORDS], correct: [0], time: 20, ...extra };
  if (type === 'choice') return { ...base, ...rt, options: ['', ''], multi: false, ...extra };
  if (type === 'quiz') return { ...base, ...rt, options: ['', '', '', ''], correct: [0], time: 20, ...extra };
  if (type === 'ranking') return { ...base, ...rt, options: ['', '', ''], ...extra };
  if (type === 'scale') return { ...base, ...rt, min: 1, max: 5, labels: ['', ''], ...extra };
  if (type === 'estimate') return { ...base, ...rt, rangeAuto: true, ...EstRange.roll({ correct: 50 }), correct: 50, unit: '', decimals: 0, time: 30, ...extra };
  if (type === 'gap') return { ...base, ...rt, text: '', time: 30, ...extra };
  if (type === 'match') return { ...base, ...rt, options: ['', '', '', ''], pairs: ['', '', '', ''], time: 60, ...extra };
  if (type === 'group') return { ...base, ...rt, groups: ['', ''], options: ['', '', '', ''], correct: [0, 0, 1, 1], time: 45, ...extra };
  if (type === 'wordcloud') return { ...base, ...rt, maxEntries: 3, ...extra };
  if (type === 'open') return { ...base, ...rt, maxEntries: 1, ...extra };
  if (type === 'content') return { ...base, layout: 'auto', text: '', ...extra };
  if (type === 'video') return { ...base, video: '', start: 0, end: 0, ...extra };
  return { ...base, ...extra };
}
/** Quiz-Schalter umlegen (Multiple Choice / Wahr-Falsch: type choice <-> quiz; Schätzfrage: quiz: false) */
/** Höchstpunktzahl einer Quizfrage (wie DEF_POINTS/MAX_POINTS in server.js) */
const PTS_DEFAULT = 10, PTS_MAX = 10000;
function setQuizMode(q, on) {
  if (q.type === 'estimate') {
    if (on) {
      delete q.quiz;
      if (q.correct == null) q.correct = q.keptCorrect != null ? Math.max(q.min, Math.min(q.max, q.keptCorrect)) : Math.round((q.min + q.max) / 2);
      delete q.keptCorrect;
      if (q.time == null) q.time = 30;
    } else {
      q.quiz = false;
      delete q.rangeAuto; // ohne Lösung bleibt der Bereich, wie er ist
      if (q.correct != null) q.keptCorrect = q.correct;
      delete q.correct;
    }
    return q;
  }
  if (q.type === 'ranking') {
    if (on) { q.quiz = true; if (q.time == null) q.time = fairSec(q); } else { delete q.quiz; delete q.correct; delete q.time; }
    return q;
  }
  if (q.type !== 'choice' && q.type !== 'quiz') return q;
  if (on) {
    q.type = 'quiz';
    q.correct = (q.correct || q.keptCorrect || []).filter((i) => i < q.options.length);
    delete q.keptCorrect;
    if (!q.correct.length) q.correct = [0];
    if (q.tf) q.correct = [q.correct[0]];
    if (q.time == null) q.time = 20;
    if (!q.multi || q.tf) delete q.multi;
  } else {
    q.type = 'choice';
    if (q.correct) q.keptCorrect = q.correct; // beim Wiedereinschalten gilt wieder dieselbe Antwort
    delete q.correct; delete q.time;
    q.multi = !!q.multi;
  }
  return q;
}
/** Typ wechseln (kind wie in KINDS); der Quiz-Modus bleibt, wenn der neue Typ ihn kennt */
function convertQuestion(q, kind) {
  const wasQuiz = QUIZ_KINDS.has(qKind(q)) ? isScored(q) : null;
  const n = blankQuestion(kind);
  if (QUIZ_KINDS.has(kind) && wasQuiz != null) setQuizMode(n, wasQuiz);
  return fillConverted(n, q, n.type);
}
function fillConverted(n, q, type) {
  n.id = q.id; n.title = q.title;
  if (q.sec) n.sec = q.sec;
  if (q.image) n.image = q.image;
  if (q.image || q.optionImages) for (const k of ['credit', 'creditTitle']) if (q[k]) n[k] = q[k];
  if (q.notes) n.notes = q.notes;
  if (type !== 'content' && type !== 'video') {
    for (const k of ['aim', 'insights']) if (q[k]) n[k] = q[k];
    const by = (t) => t === 'quiz' || t === 'choice'; // je Antwort eine; bei den übrigen Aufgaben eine freie Liste
    if (q.misconceptions && by(q.type) === by(type) && !n.tf === !q.tf) n.misconceptions = [...q.misconceptions];
    else if (q.misconceptions && !by(type)) n.misconceptions = q.misconceptions.filter(Boolean).slice(0, 1);
    if (q.sign && n.misconceptions && n.type === q.type) n.sign = q.sign;
  }
  if (type === 'content' || type === 'video') delete n.readTime; else if (q.readTime != null) { if (q.readTime) n.readTime = q.readTime; else delete n.readTime; }
  if (q.during && type !== 'content' && type !== 'video') { n.during = true; if (q.taskTime) n.taskTime = q.taskTime; }
  if (q.chart && (type === 'choice' || type === 'quiz')) n.chart = q.chart;
  if (q.at != null && type !== 'video') n.at = q.at;
  if (n.options && !q.mini && !n.tf && !q.tf && q.options && q.options.length >= 2) {
    const max = type === 'match' ? PAIR_MAX : 8;
    n.options = q.options.slice(0, max); for (const k of ['optionImages', 'optionCredits']) if (q[k]) n[k] = q[k].slice(0, max);
    if (type === 'match') n.pairs = n.options.map(() => '');
    if (type === 'group') n.correct = n.options.map(() => 0);
  }
  if (type === 'content' && q.type === 'group') n.text = q.groups.map((g, k) => `- **${g}**\n` + q.options.filter((o, i) => o && q.correct[i] === k).map((o) => '  - ' + o).join('\n')).join('\n');
  else if (type === 'content' && q.options) n.text = q.options.map((o, i) => (q.pairs?.[i] ? `${o} – ${q.pairs[i]}` : o)).filter(Boolean).map((o) => '- ' + o).join('\n');
  if (type === 'content' && q.type === 'gap') n.text = String(q.text || '').replace(/\[([^[\]\n]*)\]/g, '$1');
  if (type === 'gap' && q.type === 'content' && q.text) n.text = q.text;
  return n;
}
/** Vorlagen für häufige Standardfolien (im Hinzufügen-Dialog unter „⭐ Favoriten“); nach dem Einfügen frei änderbar
    und mit „⭐ Favorit“ als eigene Version speicherbar */
const FAV_TEMPLATES = [
  ['Ablauf', { type: 'content', layout: 'text', title: 'Ablauf der Stunde', text: '1. Einstieg\n2. Erarbeitung\n3. Übung\n4. Sicherung' }],
  ['Lernziele', { type: 'content', layout: 'text', title: 'Heute lernst du …', text: '✓ Ziel 1\n✓ Ziel 2\n✓ Ziel 3' }],
  ['Hausaufgabe', { type: 'content', layout: 'text', title: 'Hausaufgabe', text: '- Buch S. …, Nr. …\n- Abgabe bis …' }],
  ['Pause', { type: 'content', layout: 'title', title: 'Pause', text: 'Gleich geht es weiter' }],
  ['Noch Fragen?', { type: 'content', layout: 'title', title: 'Noch Fragen?', text: 'Frag jetzt – über den Knopf auf deinem Gerät' }],
].map(([name, q]) => [name, { id: 'tpl', ...q }]);
const LAYOUTS = [
  ['auto', 'Auto', '<rect x="8" y="8" width="44" height="6" rx="2"/><rect x="8" y="18" width="30" height="3" rx="1.5"/><rect x="8" y="24" width="34" height="3" rx="1.5"/><rect x="42" y="18" width="10" height="10" rx="2" opacity=".5"/>'],
  ['title', 'Titel', '<rect x="12" y="13" width="36" height="7" rx="2"/><rect x="20" y="24" width="20" height="3" rx="1.5" opacity=".5"/>'],
  ['titelbild', 'Titel + Bild', '<rect x="8" y="4" width="44" height="7" rx="2"/><rect x="8" y="14" width="44" height="18" rx="3" opacity=".5"/>'],
  ['text', 'Text', '<rect x="8" y="7" width="30" height="6" rx="2"/><rect x="8" y="17" width="44" height="3" rx="1.5"/><rect x="8" y="23" width="40" height="3" rx="1.5"/><rect x="8" y="29" width="36" height="3" rx="1.5"/>'],
  ['split', 'Text + Bild', '<rect x="6" y="7" width="22" height="5" rx="2"/><rect x="6" y="16" width="22" height="3" rx="1.5"/><rect x="6" y="22" width="18" height="3" rx="1.5"/><rect x="33" y="7" width="21" height="24" rx="3" opacity=".5"/>'],
  ['image', 'Bild', '<rect x="8" y="5" width="44" height="26" rx="3" opacity=".5"/>'],
  ['duo', 'Bild + Bild', '<rect x="6" y="7" width="23" height="22" rx="3" opacity=".5"/><rect x="31" y="7" width="23" height="22" rx="3" opacity=".5"/>'],
  ['quote', 'Zitat', '<text x="7" y="20" font-size="16" font-weight="900">„</text><rect x="16" y="12" width="36" height="4" rx="2"/><rect x="16" y="19" width="30" height="4" rx="2"/><rect x="30" y="27" width="16" height="3" rx="1.5" opacity=".5"/>'],
  ['section', 'Kapitel', '<rect x="6" y="6" width="3" height="24" rx="1.5"/><rect x="13" y="12" width="32" height="7" rx="2"/><rect x="13" y="23" width="20" height="3" rx="1.5" opacity=".5"/>'],
  ['agenda', 'Gliederung', '<circle cx="11" cy="9" r="3.5"/><rect x="19" y="7" width="32" height="4" rx="2"/><circle cx="11" cy="18" r="3.5" opacity=".7"/><rect x="19" y="16" width="26" height="4" rx="2" opacity=".7"/><circle cx="11" cy="27" r="3.5" opacity=".45"/><rect x="19" y="25" width="30" height="4" rx="2" opacity=".45"/>'],
  ['sources', 'Quellen', '<rect x="8" y="5" width="24" height="5" rx="2"/><rect x="8" y="15" width="4" height="3" rx="1.5"/><rect x="15" y="15" width="37" height="3" rx="1.5" opacity=".6"/><rect x="8" y="21" width="4" height="3" rx="1.5"/><rect x="15" y="21" width="31" height="3" rx="1.5" opacity=".6"/><rect x="8" y="27" width="4" height="3" rx="1.5"/><rect x="15" y="27" width="35" height="3" rx="1.5" opacity=".6"/>'],
];
/** Überschrift von Folien, die sich selbst füllen */
const AUTO_TITLES = { agenda: 'Gliederung', sources: 'Quellen' };
const layoutSvg = (inner) => { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); s.setAttribute('viewBox', '0 0 60 36'); s.setAttribute('fill', 'currentColor'); s.innerHTML = inner; return s; };

const MATH_SNIPPETS = [
  ['Bruch', '\\frac{a}{b}'], ['Wurzel', '\\sqrt{x}'], ['n-te Wurzel', '\\sqrt[n]{x}'], ['Potenz', 'x^{2}'], ['Index', 'x_{1}'],
  ['Summe', '\\sum_{i=1}^{n} i'], ['Integral', '\\int_{a}^{b} f(x)\\,dx'], ['Grenzwert', '\\lim_{x \\to \\infty}'], ['Vektor', '\\vec{v}'],
  ['Mal', 'a \\cdot b'], ['Kreuz', 'a \\times b'], ['Plusminus', '\\pm'], ['ungleich', '\\neq'], ['ungefähr', '\\approx'],
  ['kleiner gleich', '\\leq'], ['größer gleich', '\\geq'], ['Folgerung', '\\Rightarrow'], ['Äquivalenz', '\\Leftrightarrow'],
  ['Pi', '\\pi'], ['Alpha', '\\alpha'], ['Beta', '\\beta'], ['Delta', '\\Delta'], ['Unendlich', '\\infty'], ['Grad', '90^{\\circ}'],
  ['Prozent', '25\\,\\%'], ['Einheit', '5\\,\\text{cm}^2'], ['Klammer', '\\left( \\frac{a}{b} \\right)'], ['Matrix', '\\begin{pmatrix} a & b \\\\ c & d \\end{pmatrix}'],
  ['Funktion', 'f(x) = mx + b'], ['Chemie', 'H_{2}O'], ['Reaktion', '2H_2 + O_2 \\rightarrow 2H_2O'], ['Menge', '\\mathbb{R}'],
];
/** Text um die Auswahl im Eingabefeld legen und Änderung melden */
function wrapSel(el, before, after = '', ph = '') {
  const s = el.selectionStart == null ? el.value.length : el.selectionStart;
  const e = el.selectionEnd == null ? s : el.selectionEnd;
  const selText = el.value.slice(s, e);
  el.focus();
  // schon so formatiert (z. B. fett markiert und noch einmal B): Formatierung wieder entfernen
  const v = el.value, run = (i, dir) => { let n = 0; while (v[i + n * dir] === '*') n++; return n; };
  const has = before === '*' || before === '**'
    ? [run(s - 1, -1), run(e, 1)].every((n) => (before === '*' ? n === 1 || n === 3 : n === 2 || n === 3))
    : v.slice(s - before.length, s) === before && v.slice(e, e + after.length) === after;
  if (selText && before && has) {
    el.setRangeText(selText, s - before.length, e + after.length, 'select');
    el.dispatchEvent(new Event('input', { bubbles: true }));
    return;
  }
  el.setRangeText(before + (selText || ph) + after, s, e, 'end');
  if (!selText && ph) el.setSelectionRange(s + before.length, s + before.length + ph.length);
  el.dispatchEvent(new Event('input', { bubbles: true }));
}
const insideMath = (el) => ((el.value.slice(0, el.selectionStart || 0).match(/\$/g) || []).length % 2 === 1);
/** Formel einfügen: innerhalb von $…$ direkt, sonst mit $…$ – nie direkt an ein anderes $ (sonst entstünde $$) */
function insertMath(el, before, after = '', ph = '') {
  // Formel-Editor: Baustein mit Platzhaltern (#0 = Markierung, #? = leeres Kästchen)
  if (el._mlInsert && el._mlInsert((before + (ph ? '#0' : '') + after).replace(/\{[a-z]\}/g, '{#?}').replace(/\[[a-z]\]/g, '[#?]'))) return;
  if (insideMath(el)) return wrapSel(el, before, after, ph);
  const s = el.selectionStart || 0, e = el.selectionEnd || s;
  const pre = el.value[s - 1] === '$' ? ' $' : '$';
  const post = el.value[e] === '$' ? '$ ' : '$';
  wrapSel(el, pre + before, after + post, ph);
}
function mathDialog(el) {
  modal((close) => [
    h('h2', '∑ Formel'),
    h('div.math-pal', MATH_SNIPPETS.map(([label, tex]) => h('button', { type: 'button', title: tex, onclick: () => { close(); insertMath(el, tex); } }, mathNode(tex, false), h('small', label)))),
    h('p.muted', { style: { margin: '14px 0 0', fontSize: '.85rem' } }, 'Eigene Formeln: LaTeX zwischen $ … $, z. B. $x^2 + 1$'),
  ], { wide: true, x: true });
}
/** Formel-Bausteine im Menü ∑: [Anzeige, Name, Einfügen] – Potenz/Index setzen innerhalb von $…$ nur ^{}/_{} */
const MATH_PARTS = [
  ['x²', 'Potenz', (el) => (el._mlInsert && el._mlInsert('#@^{#?}')) || (insideMath(el) ? wrapSel(el, '^{', '}', '2') : insertMath(el, 'x^{', '}', '2'))],
  ['x₂', 'Index', (el) => (el._mlInsert && el._mlInsert('#@_{#?}')) || (insideMath(el) ? wrapSel(el, '_{', '}', '1') : insertMath(el, 'x_{', '}', '1'))],
  ['½', 'Bruch', (el) => insertMath(el, '\\frac{', '}{b}', 'a')],
  ['√', 'Wurzel', (el) => insertMath(el, '\\sqrt{', '}', 'x')],
  ['ⁿ√', 'n-te Wurzel', (el) => insertMath(el, '\\sqrt[n]{', '}', 'x')],
];
/** Häufige Zeichen: [Anzeige, Name, LaTeX] */
const MATH_SYMS = [['·', 'mal', '\\cdot'], ['×', 'Kreuz', '\\times'], ['÷', 'geteilt', '\\div'], ['±', 'plus/minus', '\\pm'],
  ['≠', 'ungleich', '\\neq'], ['≈', 'ungefähr', '\\approx'], ['≤', 'kleiner gleich', '\\leq'], ['≥', 'größer gleich', '\\geq'],
  ['⇒', 'Folgerung', '\\Rightarrow'], ['⇔', 'Äquivalenz', '\\Leftrightarrow'], ['→', 'Pfeil', '\\rightarrow'], ['∞', 'unendlich', '\\infty'],
  ['π', 'Pi', '\\pi'], ['α', 'Alpha', '\\alpha'], ['β', 'Beta', '\\beta'], ['Δ', 'Delta', '\\Delta'],
  ['°', 'Grad', '^{\\circ}'], ['∑', 'Summe', '\\sum'], ['∫', 'Integral', '\\int'], ['ℝ', 'reelle Zahlen', '\\mathbb{R}']];
/** Zeichen einfügen: in $…$ ersetzt es die Auswahl (z. B. den Platzhalter x), sonst als eigene Formel */
function insertSym(el, tex) {
  if (el._mlInsert && el._mlInsert(tex)) return;
  if (!insideMath(el)) return insertMath(el, tex);
  el.focus();
  el.setRangeText(tex + ' ', el.selectionStart, el.selectionEnd, 'end');
  el.dispatchEvent(new Event('input', { bubbles: true }));
}
/** Ein Menü ∑ für alles Mathematische: Bausteine, häufige Zeichen und die ganze Formel-Palette */
function mathMenu(btn, el) {
  const old = $('.menu-pop');
  if (old) { const same = old._anchor === btn; old._close(); if (same) return; }
  const act = (fn) => () => { m._close(); fn(); };
  const m = h('div.menu-pop.math-menu', { role: 'menu', onmousedown: (e) => e.preventDefault() }, // Fokus bleibt in Feld/Formel
    ...MATH_PARTS.map(([ic, label, fn]) => h('button', { type: 'button', role: 'menuitem', onclick: act(() => fn(el)) }, h('span', ic), label)),
    h('div.mm-syms', MATH_SYMS.map(([ic, label, tex]) => h('button', { type: 'button', role: 'menuitem', title: label, 'aria-label': label, onclick: act(() => insertSym(el, tex)) }, ic))),
    h('button', { type: 'button', role: 'menuitem', onclick: act(() => mathDialog(el)) }, h('span', '∑'), 'Alle Formeln …'));
  popAt(btn, m);
}
// ---- Aufzählungen im Textfeld: Art wählen, mit Enter weiterführen, mit Tab einrücken
const LIST_KINDS = [['•', /*@list*/'Punkte', '-'], ['1.', 'Zahlen', '1'], ['a)', 'Buchstaben a, b, c', 'a'], ['A)', 'Buchstaben A, B, C', 'A'],
  ['i)', 'Römisch i, ii, iii', 'i'], ['I)', 'Römisch I, II, III', 'I'], ['✓', 'Häkchen', '✓'], ['→', 'Pfeile', '→'], ['–', 'Striche', '–']];
/** die von der Auswahl berührten Zeilen ersetzen: fn(lines, textDavor) → neue Zeilen */
function editLines(el, fn) {
  const v = el.value, s = el.selectionStart || 0, e = el.selectionEnd == null ? s : el.selectionEnd;
  const a = v.lastIndexOf('\n', s - 1) + 1;
  let b = v.indexOf('\n', e > s && v[e - 1] === '\n' ? e - 1 : e);
  if (b < 0) b = v.length;
  const out = fn(v.slice(a, b).split('\n'), v.slice(0, a)).join('\n');
  el.focus();
  el.setRangeText(out, a, b, 'end');
  if (s !== e) el.setSelectionRange(a, a + out.length);
  el.dispatchEvent(new Event('input', { bubbles: true }));
}
const lineDepth = (ln) => Math.min(2, Math.floor(ln.match(/^[ \t]*/)[0].replace(/\t/g, '  ').length / 2));
/** Wert des vorigen Punkts derselben Ebene und Art (für fortlaufende Nummern), sonst 0 */
function prevNumber(lines, depth, kind) {
  for (let k = lines.length - 1; k >= 0; k--) {
    const p = parseListLine(lines[k]);
    if (!p) { if (lines[k].trim() && lineDepth(lines[k]) > depth) continue; return 0; }
    if (p.depth < depth) return 0;
    if (p.depth === depth) return p.kind === kind ? p.n : 0;
  }
  return 0;
}
/** markierte Zeilen zu einer Aufzählung der Art kind machen (null = Aufzählung entfernen) */
function applyList(el, kind) {
  editLines(el, (lines, before) => {
    const ctx = before ? before.replace(/\n$/, '').split('\n') : [];
    const out = [];
    for (const ln of lines) {
      if (!ln.trim() && lines.length > 1) { out.push(ln); continue; }
      const it = parseListLine(ln);
      const ind = it ? it.ind : ln.match(/^[ \t]*/)[0];
      const body = it ? it.text : ln.trim();
      if (kind == null) { out.push(ind + body); continue; }
      const d = lineDepth(ind);
      const mark = ORDERED_KINDS.test(kind) ? listMarker(kind, prevNumber(ctx.concat(out), d, kind) + 1, false) : kind;
      out.push(ind + mark + ' ' + body);
    }
    return out;
  });
}
/** Punkte ein- (dir 1) oder ausrücken (dir -1); Nummern passen sich der neuen Ebene an */
function shiftList(el, dir) {
  editLines(el, (lines, before) => {
    const ctx = before ? before.replace(/\n$/, '').split('\n') : [];
    const out = [];
    for (const ln of lines) {
      const it = parseListLine(ln);
      if (!it) { out.push(ln); continue; }
      const nd = Math.max(0, Math.min(2, it.depth + dir));
      const mark = ORDERED_KINDS.test(it.kind) ? listMarker(it.kind, prevNumber(ctx.concat(out), nd, it.kind) + 1, it.paren) : it.mark;
      out.push('  '.repeat(nd) + mark + ' ' + it.text);
    }
    return out;
  });
}
/** Tastatur in Textfeldern mit Absätzen: Enter führt die Aufzählung fort (leerer Punkt beendet sie), Tab rückt ein */
function listKeys(el) {
  el.addEventListener('keydown', (e) => {
    if (e.isComposing || e.ctrlKey || e.metaKey || e.altKey) return;
    const v = el.value, s = el.selectionStart, end = el.selectionEnd;
    const a = v.lastIndexOf('\n', s - 1) + 1;
    let b = v.indexOf('\n', s); if (b < 0) b = v.length;
    const it = parseListLine(v.slice(a, b));
    if (e.key === 'Tab') {
      const sel = v.slice(a, Math.max(b, end)).split('\n');
      if (!sel.some((ln) => parseListLine(ln))) return; // sonst normaler Fokuswechsel
      e.preventDefault();
      shiftList(el, e.shiftKey ? -1 : 1);
      return;
    }
    if (e.key !== 'Enter' || e.shiftKey || !it || s !== end) return;
    e.preventDefault();
    if (!it.text.trim() && s === b) { // leerer Punkt: eine Ebene zurück bzw. Aufzählung beenden
      if (it.depth > 0) shiftList(el, -1);
      else { el.setRangeText('', a, b, 'end'); el.dispatchEvent(new Event('input', { bubbles: true })); }
      return;
    }
    const next = it.ind + (ORDERED_KINDS.test(it.kind) ? listMarker(it.kind, it.n + 1, it.paren) : it.mark) + ' ';
    el.setRangeText('\n' + next, s, s, 'end');
    el.dispatchEvent(new Event('input', { bubbles: true }));
  });
}
// ---- Listen-Eingabe: jeder Punkt ein eigenes Feld, Zählweise je Ebene, Unterpunkte eine Stufe tief.
// Gespeichert wird wie bisher als Text (- Punkt / 1. Punkt / a) Punkt, Unterpunkte mit zwei Leerzeichen).
/** Text, der nur aus einer Liste (höchstens zwei Ebenen, je Ebene eine Zählweise) besteht → { items: [{ t, d }], kinds, parens }; sonst null */
function listItemsOf(text) {
  const items = [], kinds = [null, null], parens = [false, false];
  for (const ln of String(text || '').split(/\r?\n/)) {
    if (!ln.trim()) continue;
    const it = parseListLine(ln, (d) => kinds[d]);
    if (!it || it.depth > 1 || (it.depth && !items.length)) return null;
    if (kinds[it.depth] && (kinds[it.depth] !== it.kind || parens[it.depth] !== (it.kind === '1' && it.paren))) return null;
    kinds[it.depth] = it.kind; parens[it.depth] = it.kind === '1' && it.paren;
    items.push({ t: it.text, d: it.depth });
  }
  return items.length ? { items, kinds, parens } : null;
}
/** beliebigen Text in Punkte umwandeln (jede nicht leere Zeile ein Punkt, vorhandene Aufzählungszeichen fallen weg) */
function textToItems(text) {
  const out = [];
  for (const ln of String(text || '').split(/\r?\n/)) {
    if (!ln.trim()) continue;
    const it = parseListLine(ln);
    out.push({ t: it ? it.text : ln.trim().replace(/^#{1,3}\s+|^>\s?/, ''), d: it && out.length ? Math.min(1, it.depth) : 0 });
  }
  return out;
}
/** Punkte → Text (leere Punkte fallen weg, Nummern laufen je Ebene fort, Unterpunkte beginnen unter jedem Punkt neu) */
function listText(items, kinds, parens) {
  const n = [0, 0], out = [];
  for (const it of items) {
    const t = it.t.trim();
    if (!t) continue;
    if (!it.d) n[1] = 0;
    n[it.d]++;
    const k = kinds[it.d] || '-';
    out.push('  '.repeat(it.d) + (ORDERED_KINDS.test(k) ? listMarker(k, n[it.d], parens[it.d]) : k) + ' ' + t);
  }
  return out.join('\n');
}
const SUB_KIND = { '-': '-', 1: 'a', a: '-', A: '1', i: 'a', I: 'A', '✓': '-', '→': '-', '–': '-' };
/** Eingabe für eine Aufzählung; onText(text) bei jeder Änderung */
function listEditor(text, onText) {
  const parsed = listItemsOf(text);
  const items = parsed ? parsed.items : textToItems(text);
  if (!items.length) items.push({ t: '', d: 0 });
  const kinds = parsed ? [parsed.kinds[0] || '-', parsed.kinds[1]] : ['-', null];
  const parens = parsed ? parsed.parens.slice() : [false, false];
  if (!kinds[1]) kinds[1] = SUB_KIND[kinds[0]] || '-';
  let last = null; // zuletzt fokussiertes Feld (Formatierungsleiste)
  const emit = () => onText(listText(items, kinds, parens));
  const rows = h('div.le-rows');
  const kindSel = (d) => {
    const sel = h('select.input', { 'aria-label': d ? 'Zählweise der Unterpunkte' : 'Zählweise' },
      LIST_KINDS.map(([ic, label, k]) => h('option', { value: k, selected: k === kinds[d] }, `${ic}\u2002${label}`)));
    sel.addEventListener('change', () => { kinds[d] = sel.value; parens[d] = false; emit(); draw(); });
    return sel;
  };
  const sub = h('label.field', h('span', 'Zählweise der Unterpunkte'), kindSel(1));
  const markOf = (i) => {
    const n = [0, 0];
    for (let j = 0; j <= i; j++) { if (!items[j].d) n[1] = 0; n[items[j].d]++; }
    const d = items[i].d, k = kinds[d];
    return ORDERED_KINDS.test(k) ? listMarker(k, n[d], parens[d]) : k === '-' ? (d ? '◦' : '•') : k;
  };
  const focusRow = (i, at = 'end') => {
    const inp = rows.children[i] && rows.children[i].querySelector('.rt');
    if (!inp) return;
    inp.focus();
    const p = typeof at === 'number' ? at : at === 'start' ? 0 : inp.value.length;
    inp.setSelectionRange(p, p);
  };
  const shift = (i, dir) => {
    const d = Math.max(0, Math.min(1, items[i].d + dir));
    if (d === items[i].d || (d && !i)) return false;
    items[i].d = d;
    emit(); draw(); focusRow(i, rows.children[i] ? undefined : 'end');
    return true;
  };
  const remove = (i) => {
    items.splice(i, 1);
    if (!items.length) items.push({ t: '', d: 0 });
    items[0].d = 0;
    emit(); draw(); focusRow(Math.max(0, i - 1));
  };
  function row(it, i) {
    const inp = rtInput({ value: it.t, max: 300, placeholder: i ? (it.d ? 'Unterpunkt' : 'Weiterer Punkt') : 'Erster Punkt', label: `Punkt ${i + 1}` });
    fmtKeys(inp);
    inp.addEventListener('focus', () => { last = inp; });
    inp.addEventListener('input', () => { it.t = inp.value; emit(); });
    // mehrere Zeilen einfügen → mehrere Punkte
    inp.addEventListener('paste', (e) => {
      const txt = (e.clipboardData && e.clipboardData.getData('text')) || '';
      if (!/\n/.test(txt.trim())) return;
      e.preventDefault();
      const add = textToItems(txt).map((x) => ({ t: x.t, d: it.d || x.d }));
      if (!add.length) return;
      const a = inp.selectionStart, b = inp.selectionEnd, rest = it.t.slice(b);
      it.t = it.t.slice(0, a) + add[0].t;
      const more = add.slice(1);
      if (rest) { if (more.length) more[more.length - 1].t += rest; else it.t += rest; }
      items.splice(i + 1, 0, ...more);
      emit(); draw(); focusRow(i + more.length);
    });
    inp.addEventListener('keydown', (e) => {
      if (e.isComposing || e.ctrlKey || e.metaKey || e.altKey) return;
      const a = inp.selectionStart, b = inp.selectionEnd;
      if (e.key === 'Enter') {
        e.preventDefault();
        if (!it.t.trim() && it.d) { shift(i, -1); return; } // leerer Unterpunkt: zurück auf die erste Ebene
        if (!it.t.trim() && i === items.length - 1 && i > 0) return; // leerer letzter Punkt: nichts anhängen
        items.splice(i + 1, 0, { t: it.t.slice(b), d: it.d });
        it.t = it.t.slice(0, a);
        emit(); draw(); focusRow(i + 1, 'start');
      } else if (e.key === 'Tab') {
        if (shift(i, e.shiftKey ? -1 : 1)) e.preventDefault(); // sonst normaler Fokuswechsel
      } else if (e.key === 'Backspace' && a === 0 && b === 0) {
        if (it.d) { e.preventDefault(); shift(i, -1); focusRow(i, 'start'); return; }
        if (!i) return;
        e.preventDefault();
        const at = items[i - 1].t.length;
        items[i - 1].t += it.t;
        items.splice(i, 1);
        emit(); draw(); focusRow(i - 1, at);
      } else if (e.key === 'ArrowUp' && i > 0) { e.preventDefault(); focusRow(i - 1); }
      else if (e.key === 'ArrowDown' && i < items.length - 1) { e.preventDefault(); focusRow(i + 1); }
    });
    const ind = h('button.le-btn', { type: 'button', disabled: !i && !it.d, title: it.d ? 'Ausrücken (Umschalt+Tab)' : 'Einrücken (Tab)', 'aria-label': it.d ? 'Ausrücken' : 'Einrücken', onclick: () => shift(i, it.d ? -1 : 1) }, it.d ? icon('indent-decrease') : icon('indent-increase'));
    const del = h('button.le-btn.le-del', { type: 'button', title: 'Punkt löschen', 'aria-label': 'Punkt löschen', disabled: items.length === 1 && !it.t, onclick: () => remove(i) }, icon('close'));
    return h('div.le-row' + (it.d ? '.sub' : ''), h('span.le-mark', { 'aria-hidden': 'true' }, markOf(i)), inp, ind, del);
  }
  function draw() {
    rows.replaceChildren(...items.map(row));
    sub.hidden = !items.some((x) => x.d);
  }
  draw();
  if (!parsed && String(text || '').trim()) emit(); // umgewandelter Text: gleich so speichern, wie er jetzt aussieht
  return h('div.le',
    h('div.le-kinds', h('label.field', h('span', 'Zählweise'), kindSel(0)), sub),
    fmtBar(() => last || rows.querySelector('.rt')),
    rows,
    h('button.btn.le-add', { type: 'button', onclick: () => { const d = items[items.length - 1].d; items.push({ t: '', d }); draw(); focusRow(items.length - 1); } }, icon('plus'), /*@list*/' Punkt'));
}
function listMenu(btn, el) {
  menuAt(btn, [
    ...LIST_KINDS.map(([ic, label, kind]) => [ic, label, () => applyList(el, kind)]),
    [icon('indent-increase'), 'Unterpunkt (Tab)', () => shiftList(el, 1)],
    [icon('indent-decrease'), 'Ebene zurück (Umschalt+Tab)', () => shiftList(el, -1)],
    [icon('close'), 'Aufzählung entfernen', () => applyList(el, null)],
  ]);
}
// ---- WYSIWYG-Textfeld: zeigt **fett**, *kursiv*, __unterstrichen__, $Formeln$ und Aufzählungen gleich so an wie auf der Folie.
// Gespeichert wird weiter der Text mit Formatzeichen. Das Feld hat dieselbe Schnittstelle wie <input>/<textarea> (value,
// selectionStart/End, setSelectionRange, setRangeText, input-Ereignis) – Leiste, Formel-Menü und Aufzählungs-Tasten arbeiten
// damit unverändert. Formatzeichen sind unsichtbar; Klick auf eine Formel (oder ←/→ an ihren Rand) öffnet den Formel-Editor
// (MathLive, siehe loadMathLive) – ohne ihn zeigt sie ihren LaTeX-Text, solange der Cursor in ihr steht. Ohne Bibliothek: jede Änderung zeichnet das (kurze) Feld neu und setzt den Cursor wieder.
const ZWSP = '​';
const CE_PLAIN = (() => { const d = document.createElement('div'); d.contentEditable = 'plaintext-only'; return d.contentEditable === 'plaintext-only'; })();
/** Feldinhalt → Text mit Formatzeichen (Formeln aus data-src, Zeilen mit \n, unsichtbare Hilfszeichen fallen weg) */
function rtSerialize(root) {
  let out = '', first = true;
  const walk = (n) => {
    for (const c of n.childNodes) {
      if (c.nodeType === 3) out += c.data.replace(/​/g, '');
      else if (c.nodeType !== 1 || c.tagName === 'BR') continue;
      else if (c.dataset.src != null) out += c.dataset.src;
      else if (c.tagName === 'DIV') { if (!first) out += '\n'; first = false; walk(c); }
      else walk(c);
    }
  };
  walk(root);
  return out;
}
let rtSelHooked = false;
// Formel-Editor (MathLive): Formeln werden als Formel bearbeitet (a/b → Bruch, ^ → Hochzahl …), kein LaTeX sichtbar.
// Wird erst beim ersten Fokus in einem Textfeld geladen; schlägt das fehl, bleibt das Bearbeiten als LaTeX-Text.
let mlState = 0; // 0 = nicht geladen, 1 = lädt, 2 = bereit
const mlWait = [];
function loadMathLive(cb) {
  if (mlState === 2) return cb && cb();
  if (cb) mlWait.push(cb);
  if (mlState) return;
  mlState = 1;
  const sc = h('script', { src: platformAsset('/vendor/mathlive/mathlive.min.js') });
  sc.onload = () => {
    const M = window.MathfieldElement;
    if (!M) { mlState = 0; mlWait.length = 0; return; }
    M.fontsDirectory = platformAsset('/vendor/katex/fonts/'); // dieselben Schriften wie KaTeX
    M.soundsDirectory = null;
    try { M.locale = Lang.now; } catch { /* ältere Fassung */ }
    mlState = 2;
    mlWait.splice(0).forEach((f) => f());
  };
  sc.onerror = () => { mlState = 0; mlWait.length = 0; };
  document.head.append(sc);
}
/** LaTeX aus dem Formel-Editor: ohne leere Platzhalter, ohne Rand-Leerzeichen (sonst gälte $ x$ nicht als Formel) */
function mlLatex(mf) {
  let t;
  try { t = mf.getValue('latex-without-placeholders'); } catch { t = mf.value; }
  return String(t || '').replace(/\\placeholder(\[[^\]]*\])?\{[^}]*\}/g, '').trim();
}
function rtInput({ value = '', multiline = false, block = false, max = 400, placeholder = '', label = '', cls = '' } = {}) {
  const el = h('div.input.rt' + cls, { role: 'textbox', 'aria-multiline': String(multiline), 'aria-label': label || null, spellcheck: 'true' });
  el.contentEditable = CE_PLAIN ? 'plaintext-only' : 'true';
  let src = String(value || ''), sel = [src.length, src.length], open = null, composing = false;
  let ml = null; // offener Formel-Editor: { a, b, d (Begrenzer $ bzw. $$), wrap, mf, v0 }
  let marks = [], fmts = [], atoms = [], spots = []; // unsichtbare Zeichen, Formatierungen, Formeln, sichtbare Cursorstellen
  const hist = [], fut = [];
  let lastPush = 0, lastKind = '';
  const mathCache = new Map();

  // ---------- Text → Anzeige
  const txt = (s, a, wrap) => { const n = document.createTextNode(s); spots.push({ a, b: a + s.length, node: n }); return wrap ? h(wrap, n) : n; };
  const hide = (s, a, kind) => { marks.push([a, a + s.length, kind]); return h('span.rt-mk', s); };
  const zw = (a) => { const n = document.createTextNode(ZWSP); spots.push({ a, b: a, node: n, off: 1 }); return n; };
  /** Zeile (ab Stelle base) mit dem gemeinsamen Zerleger (inlineParse) aufbauen – wie auf der Folie, Formatzeichen unsichtbar */
  function inline(parent, s, base) {
    const build = (into, items, bold) => {
      for (const x of items) {
        const a = base + x.a, b = base + x.b;
        if (x.t === 'text') into.append(txt(s.slice(x.a, x.b), a));
        else if (x.t === 'math') {
          const raw = s.slice(x.a, x.b);
          if (ml && ml.a === a && ml.b === b) { atoms.push([a, b, ml.wrap]); into.append(ml.wrap); continue; }
          if (open && open[0] === a && open[1] === b) { into.append(txt(raw, a, 'span.rt-tex')); continue; }
          const key = (bold ? 'b' : '') + raw;
          let node = mathCache.get(key);
          if (!node) {
            node = h('span.rt-math', { contenteditable: 'false', title: 'Klicken: Formel bearbeiten' }, mathNode(bold ? boldTex(x.tex) : x.tex, false));
            node.dataset.src = raw;
            mathCache.set(key, node);
          } else node = node.cloneNode(true);
          atoms.push([a, b, node]);
          into.append(node);
        } else {
          fmts.push([a, b, x.k, x.t]);
          const w = h(FMT_TAG[x.t], hide(s.slice(x.a, x.a + x.k), a, 'mk'));
          build(w, x.kids, bold || x.t === 'b');
          w.append(hide(s.slice(x.b - x.k, x.b), b - x.k, 'mk'));
          into.append(w);
        }
      }
    };
    build(parent, inlineParse(s), false);
  }
  function render() {
    marks = []; fmts = []; atoms = []; spots = [];
    let pos = 0;
    const lines = (multiline ? src.split('\n') : [src]).map((line) => {
      const ln = h('div.rt-ln');
      let off = 0;
      const it = block ? parseListLine(line) : null;
      if (it) {
        off = line.length - it.text.length;
        ln.classList.add('rt-li');
        ln.style.setProperty('--d', it.depth);
        ln.dataset.m = it.kind === '-' ? (it.depth ? '◦' : '•') : it.mark;
        ln.append(hide(line.slice(0, off), pos, 'lm'));
      } else if (block && /^#{1,3}\s/.test(line)) ln.classList.add('rt-h');
      else if (block && /^>/.test(line)) ln.classList.add('rt-q');
      const n0 = ln.childNodes.length;
      inline(ln, line.slice(off), pos + off);
      // vor/hinter Formatiertem am Zeilenrand eine unsichtbare Stelle, damit der Cursor auch außerhalb stehen kann
      if (ln.childNodes.length === n0) ln.append(zw(pos + line.length));
      else {
        if (ln.childNodes[n0].nodeType !== 3) ln.insertBefore(zw(pos + off), ln.childNodes[n0]);
        if (ln.lastChild.nodeType !== 3) ln.append(zw(pos + line.length));
      }
      pos += line.length + 1;
      return ln;
    });
    if (!src && placeholder) lines[0].dataset.ph = placeholder;
    el.replaceChildren(...lines);
  }

  // ---------- Cursor: Textstelle ↔ DOM
  function toDom(p) {
    for (const [a, b, k] of marks) if (p < b && (p > a || (k === 'lm' && p === a))) p = b; // nie in unsichtbare Zeichen
    let sp = spots.find((x) => p >= x.a && p <= x.b && !x.off) || spots.find((x) => p === x.a);
    if (sp) return [sp.node, sp.off || p - sp.a];
    const at = atoms.find(([a, b]) => p === a || p === b);
    if (at) { const i = [...at[2].parentNode.childNodes].indexOf(at[2]); return [at[2].parentNode, p === at[0] ? i : i + 1]; }
    sp = spots.find((x) => x.a >= p) || spots[spots.length - 1];
    return sp ? [sp.node, sp.off || 0] : [el, 0];
  }
  /** Auswahl als Textstellen; dir=true → [Anker, Fokus] statt [Anfang, Ende] */
  function readSel(dir) {
    const s = getSelection();
    if (!s.rangeCount || !el.contains(s.anchorNode) || !el.contains(s.focusNode)) return null;
    const pos = (node, off) => { const r = document.createRange(); r.setStart(el, 0); r.setEnd(node, off); return rtSerialize(r.cloneContents()).length; };
    const a = pos(s.anchorNode, s.anchorOffset), f = pos(s.focusNode, s.focusOffset);
    return dir ? [a, f] : [Math.min(a, f), Math.max(a, f)];
  }
  /** Auswahl setzen; s > e = rückwärts markiert (Anker hinten) */
  function writeSel(s, e = s) {
    sel = [Math.min(s, e), Math.max(s, e)];
    if (document.activeElement !== el) return;
    const [n1, o1] = toDom(s), [n2, o2] = toDom(e);
    getSelection().setBaseAndExtent(n1, o1, n2, o2);
  }
  /** Eine sichtbare Stelle weiter: unsichtbare Zeichen überspringen, Formel = ein Zeichen */
  function step(p, d) {
    if (d > 0) {
      for (let m; (m = marks.find(([a, b]) => a === p && b > a));) p = m[1];
      const at = atoms.find(([a]) => a === p);
      return at ? at[1] : Math.min(src.length, p + 1);
    }
    for (let m; (m = marks.find(([a, b]) => b === p && b > a));) p = m[0];
    const at = atoms.find(([, b]) => b === p);
    return at ? at[0] : Math.max(0, p - 1);
  }
  const cur = () => (document.activeElement === el && readSel()) || sel;
  /** Formel, in der der Cursor steht → [a, b] (wird als LaTeX-Text gezeigt) */
  function mathAround(s, e) {
    if (document.activeElement !== el) return null;
    const re = new RegExp(MATH_RE.source, 'g');
    let m;
    while ((m = re.exec(src))) { const a = m.index, b = a + m[0].length; if ((s > a && s < b) || (e > a && e < b)) return [a, b]; }
    return null;
  }
  function show(s, e = s) {
    open = mathAround(s, e);
    render(); writeSel(s, e);
  }

  // ---------- Formel-Editor (MathLive) an Stelle der Formel [a, b] (mit Begrenzern)
  /** at: 'start' | 'end' (Cursor im Editor), ins: Baustein mit Platzhaltern (#? #@ #0), der eingefügt wird */
  function openMl(a, b, { at = 'end', ins = null, v0 = null } = {}) {
    if (mlState !== 2) return false;
    if (ml) { const o = ml.a, n0 = src.length; closeMl(); if (o < a) { a += src.length - n0; b += src.length - n0; } }
    const raw = src.slice(a, b), d = raw.startsWith('$$') ? '$$' : '$';
    const mf = new window.MathfieldElement();
    mf.className = 'rt-mf';
    mf.setAttribute('aria-label', 'Formel');
    mf.value = raw.slice(d.length, raw.length - d.length);
    const wrap = h('span.rt-mlw', { contenteditable: 'false' }, mf);
    wrap.dataset.src = raw;
    if (v0 == null) remember('other');
    ml = { a, b, d, wrap, mf, v0: v0 == null ? src : v0 };
    open = null;
    render();
    // Ereignisse des Formel-Editors gehören nicht dem Textfeld
    for (const t of ['beforeinput', 'input', 'compositionstart', 'compositionend', 'copy', 'cut', 'paste', 'mousedown', 'keypress', 'keyup']) wrap.addEventListener(t, (e) => e.stopPropagation());
    wrap.addEventListener('keydown', (e) => e.stopPropagation());
    wrap.addEventListener('keydown', (e) => { // vor MathLive (Erfassungsphase): Esc/Enter verlassen die Formel, Strg+B/I/U wie im Text
      const k = e.key.toLowerCase();
      if (e.key === 'Escape' || (e.key === 'Enter' && !e.shiftKey)) { e.preventDefault(); e.stopPropagation(); closeMl('after'); }
      else if ((e.ctrlKey || e.metaKey) && !e.altKey && (k === 'b' || k === 'i' || k === 'u')) { e.preventDefault(); e.stopPropagation(); toggleFmt(el, k); }
    }, true);
    mf.addEventListener('input', () => syncMl(mf));
    mf.addEventListener('move-out', (e) => { e.preventDefault(); closeMl(e.detail && e.detail.direction === 'backward' ? 'before' : 'after'); });
    mf.addEventListener('focusout', () => setTimeout(() => {
      if (!ml || ml.mf !== mf || mf.contains(document.activeElement) || document.activeElement === mf) return;
      const r = document.activeElement === el ? readSel() : null; // Klick ins Feld: Cursor dort lassen
      closeMl();
      if (r) writeSel(...r);
    }));
    mf.focus();
    // MathLive übernimmt den Fokus u. U. erst nach dem Einhängen – nachfassen, solange der Editor noch offen ist
    const refocus = () => { if (ml && ml.mf === mf && document.activeElement !== mf) mf.focus(); };
    requestAnimationFrame(refocus); setTimeout(refocus, 30); setTimeout(refocus, 120);
    if (ins) {
      if (mf.value) mf.executeCommand('selectAll');
      mf.executeCommand(['insert', ins, { selectionMode: 'placeholder', format: 'latex' }]);
      syncMl(mf);
    } else mf.executeCommand(at === 'start' ? 'moveToMathfieldStart' : 'moveToMathfieldEnd');
    return true;
  }
  /** Stand des Formel-Editors in den Text übernehmen (leere Formel = vorerst kein Text) */
  function syncMl(mf) {
    if (!ml || ml.mf !== mf) return;
    const t = mlLatex(mf), ins = t ? ml.d + t + ml.d : '';
    if (src.slice(ml.a, ml.b) === ins) return;
    src = src.slice(0, ml.a) + ins + src.slice(ml.b);
    ml.b = ml.a + ins.length;
    ml.wrap.dataset.src = ins;
    sel = [ml.b, ml.b];
    emit();
  }
  /** Formel-Editor schließen → wieder gesetzte Formel; where: Cursor davor/dahinter ins Textfeld */
  function closeMl(where) {
    if (!ml) return null;
    const { a, v0, mf } = ml;
    syncMl(mf);
    const end = ml.b;
    ml = null;
    if (src === v0 && hist.length && hist[hist.length - 1].v === src) hist.pop(); // nichts geändert: kein Rückgängig-Schritt
    sel = [end, end];
    if (where) { HTMLElement.prototype.focus.call(el); show(where === 'before' ? a : end); } else render();
    return [a, end];
  }
  const refocusMl = () => { if (ml) ml.mf.focus(); };
  el._mlOpen = () => !!ml;
  el._mlHasSel = () => !!ml && ml.mf.selectionIsCollapsed === false;
  el._mlClose = (where) => closeMl(where);
  /** Baustein/Zeichen in die offene Formel – sonst neue Formel am Cursor öffnen. false = kein Formel-Editor (LaTeX-Weg) */
  el._mlInsert = (ins) => {
    if (ml) { ml.mf.focus(); ml.mf.executeCommand(['insert', ins, { selectionMode: 'placeholder', format: 'latex' }]); syncMl(ml.mf); return true; }
    if (mlState !== 2) return false;
    const [s, e] = cur();
    if (mathAround(s, e)) return false; // Cursor im LaTeX-Text einer Formel: dort einfügen
    const selText = src.slice(s, e).replace(/[$\n]/g, '').trim();
    const glue = (c) => c != null && /[$\p{L}\p{N}]/u.test(c); // nie direkt an Wort oder andere Formel
    const pre = glue(src[s - 1]) ? ' ' : '', post = glue(src[e]) ? ' ' : '';
    const body = selText || 'x', v0 = src;
    remember('other');
    src = src.slice(0, s) + pre + '$' + body + '$' + post + src.slice(e);
    const a = s + pre.length;
    // ohne Markierung: Platzhalter statt „x“ (#0/#@ = Markierung bzw. Zeichen davor)
    openMl(a, a + body.length + 2, { ins: selText ? ins : ins.replace(/#0|#@/g, '#?'), v0 });
    return true;
  };

  // ---------- Ändern
  /** Rückgängig-Schritt merken: Tippen bzw. Löschen am Stück ist ein Schritt, alles andere (Formatieren, Einfügen …) je einer */
  function remember(kind = 'other') {
    const now = Date.now();
    if (kind === 'other' || kind !== lastKind || now - lastPush > 1500 || !hist.length) hist.push({ v: src, s: sel.slice() });
    if (hist.length > 200) hist.shift();
    lastPush = now; lastKind = kind; fut.length = 0;
  }
  const emit = () => el.dispatchEvent(new Event('input', { bubbles: true }));
  function setSrc(v, s, e = s, kind = 'other') {
    v = String(v);
    ml = null; // Änderung von außen: Formel-Editor schließen (Stand steckt schon im Text)
    if (max && v.length > max) { v = v.slice(0, max); s = Math.min(s, max); e = Math.min(e, max); }
    if (kind && v !== src) remember(kind);
    src = v;
    show(s, e);
  }
  /** Bereich löschen: Formatzeichen, deren Gegenstück stehen bleibt, bleiben erhalten; ganz geleerte Formatierungen
   *  und angeschnittene Formeln verschwinden ganz → nie halbe „**“ oder „$“ */
  function cut(a, b) {
    for (const [x, y] of atoms) if (x < b && y > a) { a = Math.min(a, x); b = Math.max(b, y); }
    for (const [x, y, k] of fmts) if (x + k >= a && y - k <= b && x < b && y > a) { a = Math.min(a, x); b = Math.max(b, y); }
    let out = '', closing = 0; // Cursor danach: hinter schließenden, vor öffnenden Formatzeichen
    for (let i = a; i < b; i++) {
      const f = fmts.find(([x, y, k]) => !(x >= a && y <= b) && ((i >= x && i < x + k) || (i >= y - k && i < y)));
      if (f) { out += src[i]; if (f[0] < a) closing++; }
    }
    return { v: src.slice(0, a) + out + src.slice(b), at: a + closing };
  }
  function edit(a, b, ins = '', kind = 'other') {
    const r = a === b ? { v: src, at: a } : cut(a, b);
    if (!multiline) ins = ins.replace(/\s*\r?\n\s*/g, ' ');
    setSrc(r.v.slice(0, r.at) + ins + r.v.slice(r.at), r.at + ins.length, r.at + ins.length, kind);
    emit();
  }
  function delBack(p) {
    const lm = marks.find(([, b, k]) => k === 'lm' && b === p);
    if (lm && /^[ \t]/.test(src.slice(lm[0], lm[1]))) return shiftList(el, -1); // am Anfang eines Unterpunkts: ausrücken
    if (lm) return edit(lm[0], lm[1]); // am Anfang eines Punkts: Aufzählungszeichen der Zeile entfernen
    let q = p, mk;
    while ((mk = marks.find(([a, b, k]) => k === 'mk' && b === q && a < q))) q = mk[0];
    const at = atoms.find(([, b]) => b === q);
    if (at) return edit(at[0], at[1]);
    if (q <= 0) return;
    edit(q - (q > 1 && /[\uDC00-\uDFFF]/.test(src[q - 1]) ? 2 : 1), q, '', 'del');
  }
  function delFwd(p) {
    let q = p, mk;
    while ((mk = marks.find(([a, b, k]) => k === 'mk' && a === q && b > q))) q = mk[1];
    const at = atoms.find(([a]) => a === q);
    if (at) return edit(at[0], at[1]);
    if (q >= src.length) return;
    edit(q, q + (/[\uD800-\uDBFF]/.test(src[q]) ? 2 : 1), '', 'del');
  }
  function undoRedo(from, to) {
    if (!from.length) return;
    to.push({ v: src, s: sel.slice() });
    const st = from.pop();
    src = st.v; lastKind = ''; ml = null;
    show(...st.s);
    emit();
  }
  function syncFromDom() { // nach Eingaben, die der Browser selbst ausführt (Tippen, Akzente/IME)
    const r = readSel(), v = rtSerialize(el);
    if (v === src) { if (r) show(...r); return; }
    const len = v.length;
    setSrc(v, r ? r[0] : len, r ? r[1] : len, 'type');
  }

  // ---------- Fett/kursiv/unterstrichen umschalten (wie im Textprogramm): auf den markierten Zeichen und Formeln selbst,
  // nicht durch weitere ** drumherum – Formatzeichen werden danach sauber neu gesetzt
  /** Text in Einheiten: je Zeichen bzw. ganze Formel mit Stil { b, i, u }; Zeilenumbrüche und Aufzählungszeichen fest */
  function units(text = src) {
    const out = [];
    let pos = 0;
    for (const line of (multiline ? text.split('\n') : [text])) {
      if (pos) out.push({ s: '\n', a: pos - 1, fixed: true });
      let off = 0;
      const it = block ? parseListLine(line) : null;
      if (it) { off = line.length - it.text.length; out.push({ s: line.slice(0, off), a: pos, fixed: true }); }
      const body = line.slice(off), base = pos + off;
      const walk = (items, st) => {
        for (const x of items) {
          if (x.t === 'text') for (let i = x.a; i < x.b; i++) out.push({ s: body[i], a: base + i, ...st });
          else if (x.t === 'math') out.push({ s: body.slice(x.a, x.b), a: base + x.a, math: true, ...st });
          else walk(x.kids, { ...st, [x.t]: true });
        }
      };
      walk(inlineParse(body), { b: false, i: false, u: false });
      pos += line.length + 1;
    }
    return out;
  }
  /** Einheiten → Text mit Formatzeichen; Leerzeichen am Rand einer Formatierung bleiben außerhalb. at(u, stelle) merkt Positionen */
  const MK = { u: '__', b: '**', i: '*' };
  const isSp = (u) => !u.math && /^\s$/.test(u.s);
  /** verschachtelt: die am längsten durchgehende Formatierung außen (u__nd **$x$**__ statt u__nd__ __**$x$**__);
   *  liest der Zerleger das Ergebnis anders, die flache Fassung */
  function joinUnits(us, at) {
    let out = '';
    const put = (u) => { at(u, out.length); out += u.s; };
    const ser = (i, j, open) => {
      for (let x = i; x < j;) {
        const u = us[x];
        const ks = u.fixed || isSp(u) ? [] : ['u', 'b', 'i'].filter((k) => u[k] && !open[k]);
        if (!ks.length) { put(u); x++; continue; }
        const runEnd = (k) => { let y = x; while (y < j && !us[y].fixed && (us[y][k] || (isSp(us[y]) && y + 1 < j && us[y + 1][k]))) y++; return y; };
        let k = ks[0], y = runEnd(k);
        for (const k2 of ks.slice(1)) { const y2 = runEnd(k2); if (y2 > y) { k = k2; y = y2; } }
        while (y > x && isSp(us[y - 1])) y--;
        out += MK[k]; ser(x, y, { ...open, [k]: true }); out += MK[k];
        x = y;
      }
    };
    ser(0, us.length, {});
    const want = us.filter((u) => !u.fixed && !isSp(u)).map((u) => u.s + (u.b ? 'b' : '') + (u.i ? 'i' : '') + (u.u ? 'u' : '')).join('|');
    const got = units(out).filter((u) => !u.fixed && !isSp(u)).map((u) => u.s + (u.b ? 'b' : '') + (u.i ? 'i' : '') + (u.u ? 'u' : '')).join('|');
    return want === got ? out : joinFlat(us, at);
  }
  function joinFlat(us, at) {
    let out = '';
    const put = (u) => { at(u, out.length); out += u.s; };
    for (let i = 0; i < us.length;) {
      const u = us[i];
      if (u.fixed || !(u.b || u.i || u.u)) { put(u); i++; continue; }
      let j = i;
      while (j < us.length && !us[j].fixed && us[j].b === u.b && us[j].i === u.i && us[j].u === u.u) j++;
      let a = i, z = j;
      while (a < z && !us[a].math && /\s/.test(us[a].s)) a++;
      while (z > a && !us[z - 1].math && /\s/.test(us[z - 1].s)) z--;
      for (let x = i; x < a; x++) put(us[x]);
      if (a < z) {
        const o = (u.u ? '__' : '') + (u.b ? '**' : '') + (u.i ? '*' : '');
        out += o;
        for (let x = a; x < z; x++) put(us[x]);
        out += [...o].reverse().join('');
      }
      for (let x = z; x < j; x++) put(us[x]);
      i = j;
    }
    return out;
  }
  const isWordUnit = (u) => u && !u.fixed && (u.math || /[\p{L}\p{N}]/u.test(u.s));
  function toggleStyle(kind) {
    const [s, e] = cur();
    let us = units(), chosen, placeholder = false;
    if (s === e) { // ohne Markierung: das Wort am Cursor – oder ein markierter Platzhalter zum Überschreiben
      let k = us.findIndex((u) => u.a >= s);
      if (k < 0) k = us.length;
      let a = k, z = k;
      while (a > 0 && isWordUnit(us[a - 1])) a--;
      while (z < us.length && isWordUnit(us[z])) z++;
      if (a < z) chosen = us.slice(a, z);
      else {
        const prev = us[k - 1] && !us[k - 1].fixed ? us[k - 1] : { b: false, i: false, u: false };
        const ph = [...{ b: 'fett', i: 'kursiv', u: 'unterstrichen' }[kind]].map((c) => ({ s: c, b: prev.b, i: prev.i, u: prev.u, [kind]: !prev[kind] }));
        us = [...us.slice(0, k), ...ph, ...us.slice(k)];
        chosen = ph; placeholder = true;
      }
    } else chosen = us.filter((u) => !u.fixed && u.a < e && u.a + u.s.length > s && (u.math || (u.a >= s && u.a < e)));
    if (!chosen.length) return;
    if (!placeholder) { // alle schon so formatiert → entfernen, sonst überall setzen
      const on = !chosen.filter((u) => !/^\s$/.test(u.s)).every((u) => u[kind]);
      chosen.forEach((u) => { u[kind] = on; });
    }
    const pos = new Map();
    const v = joinUnits(us, (u, p) => pos.set(u, p));
    const first = chosen[0], last = chosen[chosen.length - 1];
    setSrc(v, pos.get(first), pos.get(last) + last.s.length);
    emit();
  }
  /** Stil an der Markierung bzw. vor dem Cursor (für die Knöpfe B / I / U) */
  function styleAt() {
    const [s, e] = cur(), us = units().filter((u) => !u.fixed);
    const sel = s === e ? us.filter((u) => u.a + u.s.length === s).slice(-1) : us.filter((u) => u.a < e && u.a + u.s.length > s && !/^\s$/.test(u.s));
    return { b: sel.length > 0 && sel.every((u) => u.b), i: sel.length > 0 && sel.every((u) => u.i), u: sel.length > 0 && sel.every((u) => u.u) };
  }
  el._toggleStyle = toggleStyle;
  el._styleAt = styleAt;

  // ---------- Ereignisse
  el.addEventListener('beforeinput', (e) => {
    const t = e.inputType;
    if (ml) { // Formel-Editor offen, aber noch ohne Fokus: Getipptes gehört in die Formel, nicht in den Text
      e.preventDefault();
      refocusMl();
      if (t === 'insertText' && e.data) { try { ml.mf.executeCommand(['typedText', e.data]); } catch { /* ältere Fassung */ } syncMl(ml.mf); }
      return;
    }
    if (t === 'insertCompositionText' || (t === 'insertText' && composing)) return;
    const tr = e.getTargetRanges ? e.getTargetRanges()[0] : null;
    let [s, en] = cur();
    if (tr && !t.startsWith('delete')) { const r = document.createRange(); r.setStart(tr.startContainer, tr.startOffset); r.setEnd(tr.endContainer, tr.endOffset); if (el.contains(r.startContainer)) { const p = (n, o) => { const x = document.createRange(); x.setStart(el, 0); x.setEnd(n, o); return rtSerialize(x.cloneContents()).length; }; s = p(r.startContainer, r.startOffset); en = p(r.endContainer, r.endOffset); } }
    if (t === 'historyUndo' || t === 'historyRedo') { e.preventDefault(); return t === 'historyUndo' ? undoRedo(hist, fut) : undoRedo(fut, hist); }
    if (t.startsWith('format')) return e.preventDefault();
    if (t === 'insertParagraph' || t === 'insertLineBreak') { e.preventDefault(); if (multiline) { edit(s, en, '\n'); } return; }
    if (t === 'insertText' && s === en) { // einfaches Tippen erledigt der Browser (schnell, Rechtschreibprüfung); Länge begrenzen
      if (max && src.length >= max) e.preventDefault();
      return;
    }
    if (t.startsWith('insert')) {
      e.preventDefault();
      const ins = (e.data ?? (e.dataTransfer && e.dataTransfer.getData('text/plain')) ?? '').replace(/\r\n?/g, '\n');
      return edit(s, en, ins);
    }
    if (t.startsWith('delete')) {
      e.preventDefault();
      if (s !== en) { return edit(s, en); }
      if (t === 'deleteContentBackward') return delBack(s);
      if (t === 'deleteContentForward') return delFwd(s);
      if (tr) { // Wort/Zeile löschen: Bereich des Browsers übernehmen
        const p = (n, o) => { const x = document.createRange(); x.setStart(el, 0); x.setEnd(n, o); return rtSerialize(x.cloneContents()).length; };
        const a = p(tr.startContainer, tr.startOffset), b = p(tr.endContainer, tr.endOffset);
        if (a !== b) { return edit(Math.min(a, b), Math.max(a, b)); }
      }
      return t.endsWith('Backward') ? delBack(s) : delFwd(s);
    }
  });
  el.addEventListener('input', (e) => { if (e.isTrusted && !composing) syncFromDom(); });
  el.addEventListener('compositionstart', () => { composing = true; });
  el.addEventListener('compositionend', () => { composing = false; syncFromDom(); emit(); });
  el.addEventListener('keydown', (e) => {
    if ((e.key === 'ArrowLeft' || e.key === 'ArrowRight') && !e.ctrlKey && !e.metaKey && !e.altKey && !composing) {
      const d = e.key === 'ArrowRight' ? 1 : -1;
      const [a, f] = readSel(true) || sel;
      e.preventDefault();
      if (e.shiftKey) { // nur unsichtbare Zeichen markiert → wie keine Markierung
        const n = step(f, d), lo = Math.min(a, n), hi = Math.max(a, n);
        let p = lo;
        for (let m; p < hi && (m = marks.find(([x, y]) => x <= p && p < y));) p = m[1];
        return writeSel(a, p >= hi ? a : n);
      }
      if (a !== f) return writeSel(d > 0 ? Math.max(a, f) : Math.min(a, f));
      // an eine Formel heran: hinein in den Formel-Editor (wie in Word), hinaus geht es am anderen Ende
      let q = f, mk;
      while ((mk = marks.find(([x, y, kk]) => kk === 'mk' && (d > 0 ? x === q && y > q : y === q && x < q)))) q = d > 0 ? mk[1] : mk[0];
      const at = mlState === 2 && atoms.find(([x, y]) => (d > 0 ? x === q : y === q));
      if (at && openMl(at[0], at[1], { at: d > 0 ? 'start' : 'end' })) return;
      return writeSel(step(f, d));
    }
    if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
    const k = e.key.toLowerCase();
    if (k === 'z' && !e.shiftKey) { e.preventDefault(); undoRedo(hist, fut); }
    else if (k === 'y' || (k === 'z' && e.shiftKey)) { e.preventDefault(); undoRedo(fut, hist); }
    else if (k === 'b' || k === 'i' || k === 'u') { e.preventDefault(); toggleFmt(el, k); }
  });
  const clip = (e, del) => {
    const [s, en] = cur();
    if (s === en) return;
    e.preventDefault();
    e.clipboardData.setData('text/plain', src.slice(s, en));
    if (del) { edit(s, en); }
  };
  el.addEventListener('copy', (e) => clip(e, false));
  el.addEventListener('cut', (e) => clip(e, true));
  // Klick auf eine Formel: LaTeX-Text zum Bearbeiten zeigen
  el.addEventListener('mousedown', (e) => {
    const m = e.target.closest && e.target.closest('.rt-math');
    const at = m && atoms.find((x) => x[2] === m);
    if (!at) return;
    e.preventDefault();
    if (openMl(at[0], at[1])) return;
    // Formel-Editor noch nicht geladen: so lange als LaTeX-Text, dann umschalten
    if (document.activeElement !== el) HTMLElement.prototype.focus.call(el);
    show(at[1] - 1);
    loadMathLive(() => { if (open && document.activeElement === el) openMl(open[0], open[1]); });
  });
  el.addEventListener('focus', () => loadMathLive());
  el.addEventListener('pointerdown', () => loadMathLive(), { passive: true });
  el.addEventListener('blur', () => { if (open) { open = null; render(); } });
  el._rtSel = () => { if (composing || ml) return; const r = readSel(); if (!r) return; sel = r; if (String(mathAround(...r)) !== String(open)) show(...r); };
  if (!rtSelHooked) { rtSelHooked = true; document.addEventListener('selectionchange', () => { const a = document.activeElement; if (a && a._rtSel) a._rtSel(); }); }

  // ---------- Schnittstelle wie <input>/<textarea>
  Object.defineProperties(el, {
    value: { get: () => src, set: (v) => { src = String(v ?? ''); ml = null; hist.length = fut.length = 0; show(src.length); } },
    selectionStart: { get: () => cur()[0] },
    selectionEnd: { get: () => cur()[1] },
  });
  el.setSelectionRange = (s, e = s) => show(Math.max(0, Math.min(s, src.length)), Math.max(0, Math.min(e, src.length)));
  el.setRangeText = (ins, s, e, mode = 'preserve') => {
    if (s == null) [s, e] = cur();
    ins = multiline ? String(ins) : String(ins).replace(/\n/g, ' ');
    const end = s + ins.length;
    setSrc(src.slice(0, s) + ins + src.slice(e), mode === 'start' ? s : mode === 'select' ? s : end, mode === 'select' ? end : mode === 'start' ? s : end);
  };
  el.focus = (opts) => { if (document.activeElement === el) return; const [s, e] = sel; HTMLElement.prototype.focus.call(el, opts); show(s, e); };
  render();
  return el;
}

/** Formatierungsleiste für ein Textfeld (bzw. das zuletzt fokussierte einer Gruppe) */
const titleBreaks = (v) => (String(v).match(/\n/g) || []).length;
function fmtBar(getEl, { block = false, title = false } = {}) {
  const b = (label, title, fn, k) => h('button', { type: 'button', title, 'aria-label': title, 'data-k': k || null, onmousedown: (e) => e.preventDefault(), onclick: (ev) => { const el = getEl(); if (el) fn(el, ev.currentTarget); } }, label);
  hookFmtState();
  // Titel sind immer fett – dort gibt es keinen Fett-Knopf (Strg+B wirkt im Titel nur in Formeln)
  const bar = h('div.fmt-bar',
    title ? null : b('B', 'Fett (Strg+B)', (el) => toggleFmt(el, 'b'), 'b'),
    b(h('i', 'I'), 'Kursiv (Strg+I)', (el) => toggleFmt(el, 'i'), 'i'),
    b(h('u', 'U'), 'Unterstrichen (Strg+U)', (el) => toggleFmt(el, 'u'), 'u'),
    block ? b(h('span.fmt-list', icon('list'), h('small', icon('down'))), 'Aufzählung: Punkte, Zahlen, Buchstaben …', (el, btn) => listMenu(btn, el)) : null,
    b(h('span.fmt-list', '∑', h('small', icon('down'))), 'Formeln und Symbole: Potenz, Index, Bruch, Wurzel …', (el, btn) => mathMenu(btn, el)),
    // Titel: Zeilenumbruch an der Cursorstelle (wie Enter) – lange Titel gezielt umbrechen
    title ? b(icon('corner-down-left'), 'Zeilenumbruch hier (Enter) – lange Titel gezielt umbrechen', (el) => {
      if (titleBreaks(el.value) >= 3) return toast('Höchstens 3 Umbrüche im Titel');
      el.focus();
      el.setRangeText('\n', el.selectionStart, el.selectionEnd, 'end');
      el.dispatchEvent(new Event('input', { bubbles: true }));
    }) : null,
  );
  bar._getEl = getEl;
  return bar;
}
/** Fett/kursiv/unterstrichen umschalten: in einer Formel (LaTeX-Text sichtbar) als LaTeX-Befehl, im WYSIWYG-Feld auf der
 *  Markierung selbst (auch um Formeln herum), sonst wie früher mit Formatzeichen */
function toggleFmt(el, kind) {
  // im Formel-Editor: markierter Teil per LaTeX, sonst die ganze Formel
  if (el._mlOpen && el._mlOpen()) {
    const tpl = { b: '\\boldsymbol{#0}', i: '\\mathit{#0}', u: '\\underline{#0}' }[kind];
    if (el._mlHasSel() && el._mlInsert(tpl)) return;
    const [a, b] = el._mlClose('after');
    if (b > a) { el.setSelectionRange(a, b); el._toggleStyle(kind); }
    return;
  }
  // Teil einer Formel markiert: nur diesen Teil per LaTeX; Cursor in der Formel ohne Markierung: die ganze Formel
  if (insideMath(el) && (el.selectionStart !== el.selectionEnd || !el._toggleStyle)) return wrapSel(el, { b: '\\boldsymbol{', i: '\\mathit{', u: '\\underline{' }[kind], '}', 'x');
  if (kind === 'b' && el.classList.contains('title-input')) return toast('Titel sind immer fett');
  if (el._toggleStyle) { el.focus(); return el._toggleStyle(kind); }
  const m = { b: '**', i: '*', u: '__' }[kind];
  wrapSel(el, m, m, { b: 'fett', i: 'kursiv', u: 'unterstrichen' }[kind]);
}
/** Knöpfe B / I / U zeigen, ob die Markierung bzw. die Stelle vor dem Cursor schon so formatiert ist */
let fmtStateHooked = false;
function hookFmtState() {
  if (fmtStateHooked) return;
  fmtStateHooked = true;
  document.addEventListener('selectionchange', () => {
    const a = document.activeElement;
    if (!a || !a._styleAt) return;
    let st = null;
    for (const bar of document.querySelectorAll('.fmt-bar')) {
      if (!bar._getEl || bar._getEl() !== a) continue;
      st = st || a._styleAt();
      bar.querySelectorAll('[data-k]').forEach((btn) => { btn.classList.toggle('on', !!st[btn.dataset.k]); btn.setAttribute('aria-pressed', String(!!st[btn.dataset.k])); });
    }
  });
}
function fmtKeys(el) {
  if (el._toggleStyle) return; // WYSIWYG-Feld hat die Tasten schon
  el.addEventListener('keydown', (e) => {
    if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
    const k = e.key.toLowerCase();
    if (k === 'b') { e.preventDefault(); toggleFmt(el, 'b'); }
    if (k === 'i') { e.preventDefault(); toggleFmt(el, 'i'); }
    if (k === 'u') { e.preventDefault(); toggleFmt(el, 'u'); }
  });
}

/**
 * Gleichzeitig bearbeiten: eigenen Stand (local) mit dem eines anderen Geräts (server) zusammenführen.
 * base = Stand, auf dem die eigenen Änderungen beruhen. Folie für Folie (nach id):
 * selbst geändert → eigene Fassung, sonst die des Servers; selbst gelöscht → bleibt weg;
 * dort gelöscht → weg, außer man hat sie selbst geändert. Reihenfolge: eigene, wenn man selbst
 * umsortiert hat, sonst die des Servers – neue Folien der anderen Seite hinter ihrem Vorgänger.
 */
function mergeSurvey(base, local, server) {
  const J = JSON.stringify;
  const byId = (arr) => new Map((arr || []).filter((q) => q && q.id).map((q) => [q.id, q]));
  const B = byId(base.questions), L = byId(local.questions), S = byId(server.questions);
  const out = {};
  for (const k of ['title', 'theme', 'design', 'pinDefault', 'bgDefault', 'blurDefault', 'qa', 'levels', 'materials', 'outline', 'sources', 'misconceptions']) out[k] = J(local[k]) !== J(base[k]) ? local[k] : server[k];
  const pick = (id) => {
    const b = B.get(id), l = L.get(id), s = S.get(id);
    if (!l) return b ? null : s; // selbst gelöscht → weg; nur dort neu → übernehmen
    const mine = !b || J(l) !== J(b);
    if (!s) return mine ? l : null; // dort gelöscht → weg, außer selbst geändert/neu
    return mine ? l : s;
  };
  const lIds = (local.questions || []).map((q) => q.id), sIds = (server.questions || []).map((q) => q.id);
  const moved = J(lIds.filter((x) => B.has(x))) !== J((base.questions || []).map((q) => q.id).filter((x) => L.has(x)));
  const [first, second] = moved ? [lIds, sIds] : [sIds, lIds];
  const ids = [...new Set(first)];
  second.forEach((x, i) => { if (!ids.includes(x)) ids.splice(i ? ids.indexOf(second[i - 1]) + 1 : 0, 0, x); });
  out.questions = ids.map(pick).filter(Boolean);
  return out;
}

// Eine eigene Ansicht ohne Eingabefelder, Änderungs-Handler oder Autosave.
function sharedPreview(survey, index = 0) {
  const slides = survey.questions;
  const frame = h('div.pv-frame');
  const count = h('b', { 'aria-live': 'polite' });
  const notes = h('p.pv-notes');
  const prev = h('button.btn', { onclick: () => show(index - 1) }, icon('prev'), 'Zurück');
  const next = h('button.btn', { onclick: () => show(index + 1) }, 'Weiter', icon('next'));
  const edit = h('button.btn.primary', { onclick: () => editor(survey.id) }, 'Aktuellen Stand bearbeiten');
  const info = h('p.muted', { role: 'status' });
  function connection() {
    edit.hidden = window.lessonStore.offline();
    info.textContent = edit.hidden ? 'Offline · Gemeinsame Präsentation · Nur ansehen' : 'Wieder online · Zum Bearbeiten den aktuellen Stand laden';
  }
  function show(i) {
    index = Math.max(0, Math.min(i, slides.length - 1));
    const q = slides[index];
    prev.disabled = !index;
    next.disabled = index >= slides.length - 1;
    count.textContent = slides.length ? (index + 1) + ' / ' + slides.length : 'Keine Folien';
    frame.replaceChildren(...(q ? [staticStage(q, { theme: survey.theme, design: survey.design, placeholder: true, animate: true })] : []));
    notes.textContent = q?.notes || '';
  }
  view(h('main.t-wrap.screen-in', { 'data-view': 'shared-preview', style: { maxWidth: '1100px' } },
    h('button.btn.ghost', { onclick: () => go(dirHash(lastDir)) }, icon('arrowLeft'), 'Übersicht'),
    h('h2', plain(survey.title)), info, frame, h('div.row-between', prev, count, next), notes, edit));
  show(index); connection();
  onKey(e => {
    if (e.key === 'ArrowLeft') show(index - 1);
    if (e.key === 'ArrowRight') show(index + 1);
  });
  window.addEventListener('lesson-status', connection);
  cleanup.push(() => window.removeEventListener('lesson-status', connection));
}
async function editor(id) {
  let survey;
  try { survey = await api('/api/surveys/' + id); } catch {
    toast('Nicht gefunden', 'error');
    if (user && user.pupil) { // Ordner geschlossen, Zugang abgelaufen o. Ä.
      const it = pupilItem(id);
      user = await api('/api/me').catch(() => null);
      return go(user ? '#/' : it ? '#/f/' + it.token : '#/');
    }
    return go('#/');
  }
  const pupil = !!(user && user.pupil);
  let talk = null; // Chat und Kommentare (talk.js), nicht im lokalen Modus
  const noTour = pupil && !window.LocalWork; // die Tutorials erklären den Editor für ‹Lehrkräfte› und den lokalen Modus, nicht den der Gruppen
  if (window.lessonStore?.readOnly(survey)) return sharedPreview(survey);
  const pi = pupil ? pupilItem(survey.id) : null; // Code und Gruppe dieser Präsentation (Schülergerät)
  view(); // alte Ansicht aufräumen, bevor unten Tasten- und Einfüge-Handler registriert werden
  survey.theme = survey.theme || 'violett';
  for (const q of survey.questions || []) if (q.readTime && q.readTime < 5) q.readTime = 5; // früher gab es 3 s
  // Bedienelemente des Editors (Knöpfe, Fokus, Markierungen) in der Farbe der Präsentation statt der Plattformfarbe
  const edAccent = () => { const t = themeOf(survey.theme); document.body.classList.add('ed-accent'); document.body.style.setProperty('--brand', t[2]); brandInk(document.body, t[2]); document.body.dataset.edTheme = t[0];
    // Gliederung: Farben „passend zum Farbthema“ zeigen im Editor das Thema der Präsentation (Haupt- und Zweitfarbe)
    document.body.style.setProperty('--sbr', t[2]); document.body.style.setProperty('--spk', t[3]);
    // … und „passend zum Design“ die fünf Farben des Folien-Designs (CSS: body[data-sec-design])
    if (survey.design) document.body.dataset.secDesign = designKey(survey.design); else delete document.body.dataset.secDesign;
    talk?.style(); };
  edAccent();
  cleanup.push(() => { document.body.classList.remove('ed-accent'); for (const p of [...BRAND_PROPS, '--sbr', '--spk']) document.body.style.removeProperty(p); delete document.body.dataset.secDesign; delete document.body.dataset.edTheme; });
  if (usesMath(survey.questions)) loadKatex();
  delete survey.kind; // früher: Umfrage oder Präsentation – heute ein Typ mit Folien und Fragen
  const hasSlides = () => survey.questions.some((q) => q.type === 'content');
  const access = survey.access || {}; // gemeinsame Präsentation einer Kollegin / eigene mit Mitarbeitenden
  delete survey.access;
  // KI-Freigabe (nur eigene Präsentationen, nicht die von Schülergruppen): Kennzeichen oben, Umschalten im Menü
  const ki = { id: survey.id, aiUntil: survey.aiUntil || 0 };
  delete survey.aiUntil;
  const canKi = !pupil && !access.shared && !survey.folder;
  const kiSlot = h('span.ki-slot');
  const drawKi = () => kiSlot.replaceChildren(...[canKi ? kiBadge(ki, drawKi) : null].filter(Boolean));
  drawKi();
  if (canKi) loadKiLinked();
  // Schwierigkeitsstufen: je Stufe eine eigene Liste (pools); survey.questions ist immer die Liste der offenen Stufe lv
  let pools = null, lv = 0;
  const selOf = [0, 0, 0, 0];
  function split(all) {
    if (!survey.levels) { pools = null; survey.questions = all; for (const q of all) delete q.lvl; return; }
    pools = [[], [], [], []];
    for (const q of all) pools[q.lvl >= 0 && q.lvl <= 3 ? q.lvl : 2].push(q);
    if (!pools[lv].length) { const f = pools.findIndex((p) => p.length); lv = f >= 0 ? f : 2; }
    if (!pools[lv].length) pools[lv].push(blankQuestion('choice'));
    survey.questions = pools[lv];
  }
  const isSources = isSourcesSlide;
  let pagesMoved = false; // Folgefolien der Quellen kamen dazu oder fielen weg → Liste neu zeichnen
  /** alle Fragen (bei Stufen: alle Stufen nacheinander, jede Frage mit lvl) */
  const fullQ = () => {
    for (const p of pools || [survey.questions]) for (const q of p) { // Gliederungsfolien zeigen immer die aktuellen Abschnitte
      if (survey.pinDefault && q.pinLight == null) q.pinLight = survey.pinDefault;
      if (survey.bgDefault && q.bgLight == null) q.bgLight = survey.bgDefault;
      if (survey.blurDefault && q.bgBlur == null) q.bgBlur = survey.blurDefault;
      if (q.type === 'content' && q.layout === 'agenda') q.agenda = agendaItems(survey.outline, p, !!pools); else if (q.agenda) delete q.agenda;
      if (q.sources && !isSources(q)) delete q.sources;
    }
    const L = survey.questions, cur = L[sel], ids = L.map((q) => q.id).join();
    for (const p of pools || [L]) pageSources(p, survey.sources);
    if (ids !== L.map((q) => q.id).join()) {
      sel = L.includes(cur) ? L.indexOf(cur) : Math.max(0, Math.min(sel, L.length - 1));
      pagesMoved = true;
    }
    return pools ? pools.flatMap((p, l) => p.map((q) => { q.lvl = l; return q; })) : survey.questions;
  };
  split(survey.questions);
  if (pupil && IN_APP && pi?.until) cleanup.push(appCardSync(survey.id, () => ({ title: survey.title, first: (pools ? pools.find((p) => p.length) || [] : survey.questions)[0] || null, theme: survey.theme, design: survey.design || null })));
  let sel = 0;
  // Datei-Upload kann die Admin inzwischen gesperrt haben → Datei-Material gleich als gesperrt zeigen
  if (user && !pupil) api('/api/me').then((me) => { if (me.files != null && me.files !== user.files) { user.files = me.files; drawInspector(); drawPreview(); } }).catch(() => {});
  let pvMode = store.get('ms:pvMode', 'beamer');
  let saveTimer = null, saving = false, dirty = false;
  const undo = [], redo = [];
  const snap = () => JSON.stringify({ title: survey.title, theme: survey.theme, design: survey.design || null, pinDefault: survey.pinDefault || 0, bgDefault: survey.bgDefault || 0, blurDefault: survey.blurDefault || 0, qa: survey.qa, levels: !!survey.levels, materials: survey.materials || [], outline: survey.outline || [], sources: survey.sources || [], misconceptions: survey.misconceptions || [], questions: fullQ() });
  let lastSnap = snap(), commitTimer = null;

  const saveState = h('span.save-state', survey.conflict ? 'Konflikt · auf Gerät' : survey.localOnly ? 'Auf Gerät ✓' : window.lessonStore?.offline() ? 'Offline' : 'Gespeichert ✓');
  const titleInput = h('input.input.title-in', { value: survey.title, maxlength: 120, 'aria-label': 'Titel' });
  titleInput.addEventListener('input', () => { survey.title = titleInput.value; changed({ typing: true, list: false }); });
  const undoBtn = h('button.btn.icon.ghost', { 'data-tour': 'ed.undo', title: 'Rückgängig (Strg+Z)', 'aria-label': 'Rückgängig', onclick: () => undoAct() }, icon('undo-2'));
  const redoBtn = h('button.btn.icon.ghost.ed-wide', { 'data-tour': 'ed.redo', title: 'Wiederholen (Strg+Y)', 'aria-label': 'Wiederholen', onclick: () => redoAct() }, icon('redo-2'));
  const list = h('nav.ed-list', { 'data-tour': 'ed.list', 'aria-label': 'Folien und Fragen' });
  const listHead = h('div.ed-list-head', { role: 'toolbar', 'aria-label': 'Optionen der Präsentation' });
  // Vorschau im Editor bleibt ruhig: wird bei jeder Änderung neu gebaut, soll aber nicht jedes Mal neu animieren
  const pvBox = h('div.pv-still', { 'data-tour': 'ed.preview', style: { display: 'grid', gap: '10px' } });
  const pvDeck = previewDeck(); // Presenter, Tablet und Smartphone liegen übereinander; die Geräte bleiben geladen
  cleanup.push(() => pvDeck.destroy());
  // Maus auf der Leiste: Geräte schon laden, dann steht ihr Inhalt beim Umschalten bereit
  pvBox.addEventListener('pointerover', (e) => { const q = Q()[sel]; if (q && e.target.closest('.pv-bar')) for (const m of ['tablet', 'phone']) pvDeck.preload(m, () => studentPreviewState(Q(), sel, survey, m === 'tablet')); });
  /** Vorschau neu zusammensetzen; „keep“ und die Ansichten bleiben dabei im Dokument (ein Rahmen, der es verlässt, lädt neu) */
  let pvBar = null, pvBarKey = ''; // Leiste über der Vorschau: neu nur, wenn sich an ihr etwas ändert
  const pvLayout = (keep, before, after = []) => {
    before = before.filter(Boolean);
    [...pvBox.children].forEach((c) => { if (c !== pvDeck.el && c !== keep && !before.includes(c)) c.remove(); });
    if (pvDeck.el.parentNode !== pvBox) pvBox.append(pvDeck.el);
    if (before.some((c, i) => pvBox.children[i] !== c)) pvBox.prepend(...before); // steht schon da: nicht anfassen, sonst geht ein Klick darauf verloren
    pvBox.append(...after.filter(Boolean));
  };
  const notesBox = h('div');
  const insp = h('section.ed-insp');
  // Symbol-Leiste des gewählten Elements über dem Inspektor (außerhalb der Scroll-Fläche, die Bildlaufleiste beginnt darunter)
  const inspHead = h('div.ed-insp-head', { 'data-tour': 'ed.tools' });

  // ---- Speichern & Verlauf
  function commit() {
    clearTimeout(commitTimer);
    const now = snap();
    if (now !== lastSnap) { undo.push(lastSnap); if (undo.length > 150) undo.shift(); redo.length = 0; lastSnap = now; }
    undoBtn.disabled = !undo.length; redoBtn.disabled = !redo.length;
    if (pagesMoved) { pagesMoved = false; drawList(); }
  }
  // Zeitlimit wächst mit der Aufgabe mit (mehr Karten, Lücken …), solange es niemand selbst eingestellt hat
  const fairWas = new WeakMap();
  let drawTime = null;
  const followTime = () => {
    const q = Q()[sel];
    if (!q || !isScored(q) || q.mini) return;
    const was = fairWas.get(q), now = fairSec(q);
    if (was === now) return;
    fairWas.set(q, now);
    if (was && q.time === was) { q.time = now; if (drawTime) drawTime(); }
  };
  function changed({ typing = false, list: redrawList = true } = {}) {
    followTime();
    dirty = true;
    edAccent();
    saveState.textContent = 'Speichert …';
    clearTimeout(saveTimer);
    saveTimer = setTimeout(save, 700);
    if (typing) { clearTimeout(commitTimer); commitTimer = setTimeout(commit, 700); } else commit();
    schedulePreview();
    if (redrawList) drawList(); else scheduleThumb();
  }
  async function save() {
    if (saving) { saveTimer = setTimeout(save, 300); return null; }
    saving = true;
    const sent = snap();
    let out = null, again = false;
    try {
      const r = await api('/api/surveys/' + survey.id, { method: 'PUT', onlineOnly: pupil || access.shared || access.members, body: { ...survey, levels: !!survey.levels, questions: fullQ(), baseVersion: version, cid } });
      survey.updatedAt = r.updatedAt;
      if (r.version != null) survey.version = version = r.version;
      dirty = snap() !== sent; // zwischenzeitliche Eingaben erhalten
      if (r.serverWon && !dirty) acceptServer(r);
      base = r.serverWon ? JSON.parse(JSON.stringify(pick(r))) : JSON.parse(sent);
      conflicts = 0;
      saveState.textContent = dirty ? 'Speichert …' : r.conflict ? 'Konflikt · auf Gerät' : r.localOnly ? 'Auf Gerät ✓' : 'Gespeichert ✓';
      if (r.localOnly && !r.conflict && !window.lessonStore?.offline() && !dirty) window.lessonStore?.sync();
      out = r;
    } catch (e) {
      if (e.status === 409 && e.data && e.data.survey && conflicts++ < 5) { mergeIn(e.data.survey); again = true; } // anderes Gerät war schneller
      else if (e.status === 404 && access.shared) { // Erstellerin hat gelöscht oder den Zugriff entzogen
        dirty = false;
        toast('Diese gemeinsame Präsentation gibt es nicht mehr – gelöscht oder nicht mehr mit dir geteilt.', 'error');
        setTimeout(() => go('#/'), 50);
      } else {
        saveState.textContent = '⚠ Nicht gespeichert';
        toast('Speichern fehlgeschlagen: ' + e.message, 'error');
      }
    } finally { saving = false; }
    if (again) { clearTimeout(saveTimer); return save(); }
    if (pullAgain) { pullAgain = false; pullRemote(); }
    return out;
  }
  async function flush() { clearTimeout(saveTimer); commit(); if (dirty) await save(); }
  if (window.lessonStore || window.LocalWork) {
    const background = () => { if (document.hidden && dirty) flush(); };
    document.addEventListener('visibilitychange', background);
    cleanup.push(() => document.removeEventListener('visibilitychange', background));
  }
  function restore(json) {
    Object.assign(survey, JSON.parse(json));
    split(survey.questions);
    lastSnap = json;
    titleInput.value = survey.title;
    sel = Math.max(0, Math.min(sel, survey.questions.length - 1));
    dirty = true; clearTimeout(saveTimer); saveTimer = setTimeout(save, 300); saveState.textContent = 'Speichert …';
    undoBtn.disabled = !undo.length; redoBtn.disabled = !redo.length;
    drawAll();
  }
  function undoAct() { commit(); if (!undo.length) return; redo.push(snap()); restore(undo.pop()); }
  function redoAct() { if (!redo.length) return; undo.push(snap()); restore(redo.pop()); }
  const beforeUnload = (e) => { if (dirty) { e.preventDefault(); e.returnValue = ''; } };
  window.addEventListener('beforeunload', beforeUnload);
  cleanup.push(() => { window.removeEventListener('beforeunload', beforeUnload); clearTimeout(saveTimer); if (dirty) save(); });

  // ---- Gemeinsam bearbeiten (mehrere Geräte gleichzeitig)
  const cid = 'e' + uid() + uid(); // dieses Editor-Fenster
  const pick = (s) => ({ title: s.title, theme: s.theme || 'violett', design: s.design || null, pinDefault: s.pinDefault || 0, bgDefault: s.bgDefault || 0, blurDefault: s.blurDefault || 0, qa: s.qa, levels: !!s.levels, materials: s.materials || [], outline: s.outline || [], sources: s.sources || [], misconceptions: s.misconceptions || [], questions: s.questions || [] });
  let version = survey.version || 0;
  let base = JSON.parse(JSON.stringify(pick(survey))); // Server-Stand, auf dem die eigenen Änderungen beruhen
  let conflicts = 0, pulling = false, pullAgain = false;
  let others = []; // andere Geräte: { cid, name, q }
  const curId = () => (Q()[sel] && Q()[sel].id) || '';
  function acceptServer(result) {
    Object.assign(survey, pick(result));
    titleInput.value = result.title;
    undo.length = redo.length = 0;
    undoBtn.disabled = redoBtn.disabled = true;
    split(result.questions);
    sel = Math.max(0, Math.min(sel, Q().length - 1));
    lastSnap = snap();
    drawAll();
  }
  /** Stand eines anderen Geräts übernehmen, eigene (noch nicht gespeicherte) Änderungen bleiben erhalten */
  function mergeIn(srv) {
    const local = JSON.parse(snap());
    const m = mergeSurvey(base, local, pick(srv));
    const remote = JSON.stringify(m) !== JSON.stringify(local);
    base = JSON.parse(JSON.stringify(pick(srv)));
    survey.version = version = srv.version || 0;
    if (!remote) return;
    const cur = Q()[sel];
    const live = new Map(fullQ().map((q) => [q.id, q]));
    // unveränderte Folien behalten ihr Objekt → offene Eingabefelder bleiben gültig
    survey.levels = !!m.levels;
    split(m.questions.map((q) => { const o = live.get(q.id); return o && JSON.stringify(o) === JSON.stringify(q) ? o : q; }));
    if (!Q().length) Q().push(blankQuestion('choice'));
    survey.title = m.title; survey.theme = m.theme || 'violett'; survey.qa = m.qa; survey.materials = m.materials || []; survey.outline = m.outline || []; survey.sources = m.sources || []; survey.misconceptions = m.misconceptions || [];
    if (m.design) survey.design = m.design; else delete survey.design;
    survey.pinDefault = m.pinDefault;
    survey.bgDefault = m.bgDefault;
    survey.blurDefault = m.blurDefault;
    fixDuring();
    if (titleInput.value !== survey.title) titleInput.value = survey.title;
    const ni = cur ? Q().indexOf(cur) : -1;
    sel = ni >= 0 ? ni : Math.max(0, Math.min(sel, Q().length - 1));
    lastSnap = snap(); undo.length = 0; redo.length = 0; undoBtn.disabled = true; redoBtn.disabled = true;
    dirty = lastSnap !== JSON.stringify(base);
    if (dirty) { clearTimeout(saveTimer); saveTimer = setTimeout(save, 400); saveState.textContent = 'Speichert …'; }
    if (ni >= 0) { drawList(); drawPreview(); } else drawAll(); // eigene Folie unverändert → Eingabe nicht stören
    if (ni < 0) announce();
  }
  /** Ein anderes Gerät hat gespeichert → neuen Stand holen und zusammenführen */
  async function pullRemote() {
    if (saving || pulling) { pullAgain = true; return; }
    pulling = true;
    try {
      const srv = await api('/api/surveys/' + survey.id);
      if (saving) pullAgain = true;
      else if ((srv.version || 0) > version) mergeIn(srv);
    } catch { /* beim nächsten Mal */ } finally { pulling = false; }
    if (pullAgain && !saving) { pullAgain = false; pullRemote(); }
  }
  let editorName = '';
  if (pupil) store.del('ms:editorName');
  const myName = () => (pupil ? editorName || (pi && pi.group) || 'Gast' : firstName(user) || 'Ohne Namen');
  /** Zwei Buchstaben für den Kreis: Vor- und Nachname, bei Gruppen die ersten beiden Namen, sonst der Anfang des Namens */
  const initials = (name) => {
    const w = String(name || '').split(/[\s,&+/-]+/).map((x) => x.replace(/[^\p{L}\p{N}]/gu, '')).filter((x) => x && !/^(und|and|et|y)$/.test(x));
    return ((w.length > 1 ? [...w[0]][0] + [...w[1]][0] : [...(w[0] || '?')].slice(0, 2).join(''))).toUpperCase();
  };
  // Andere bekommen von Lehrkräften nur Vorname und Anfangsbuchstaben, nicht den Nachnamen
  const myIni = () => (pupil || !user ? '' : initials([user.firstName, user.lastName].filter(Boolean).join(' ') || user.name));
  let lastSent = null, annTimer = null;
  /** Den anderen zeigen, welche Folie ich gerade bearbeite */
  function announce(withName = false) {
    clearTimeout(annTimer);
    annTimer = setTimeout(() => {
      const q = curId();
      if (q === lastSent && !withName) return;
      lastSent = q;
      api(`/api/surveys/${survey.id}/presence`, { body: { cid, q, ...(withName ? { name: myName(), ini: myIni() } : {}) } }).catch(() => {});
    }, 250);
  }
  const whoBar = h('button.ed-who.ed-wide', { type: 'button', onclick: () => whoDialog() });
  const whoHere = h('div.who-here', { role: 'status' });
  whoBar.hidden = true;
  let hereKey = '', hereTimer = null;
  const hue = (s) => { let x = 7; for (const c of s) x = (x * 31 + c.charCodeAt(0)) % 360; return x; };
  const dot = (e) => h('span.who-dot', { style: { '--h': hue(e.cid) }, title: e.name }, h('span', e.ini || initials(e.name)));
  const where = (e) => { const i = Q().findIndex((q) => q.id === e.q); return i >= 0 ? 'Nr. ' + slideNo(Q(), i) : ''; };
  const joinNames = (l) => (l.length === 1 ? l[0] : l.slice(0, -1).join(', ') + ' und ' + l[l.length - 1]);
  let whoList = null; // Liste im offenen Popup: bleibt aktuell, während andere kommen, gehen und blättern
  function drawWho() {
    talk?.slide();
    if (whoList) whoList();
    list.querySelectorAll('.who-dots').forEach((x) => x.remove());
    const items = list.querySelectorAll('.ed-item');
    const at = new Map();
    for (const e of others) { const i = Q().findIndex((q) => q.id === e.q); if (i >= 0) at.set(i, [...(at.get(i) || []), e]); }
    for (const [i, es] of at) {
      const w = items[i] && items[i].querySelector('.ed-thumbwrap');
      if (w) w.append(h('span.who-dots', { title: es.map((e) => e.name).join(', ') + ' – gerade hier' }, es.slice(0, 3).map(dot)));
    }
    whoBar.hidden = !others.length;
    whoBar.replaceChildren(...others.slice(0, 4).map(dot), others.length > 4 ? h('span.who-more', '+' + (others.length - 4)) : null,
      pupil && !editorName ? h('span.who-name', icon('edit'), ' Name?') : null);
    whoBar.title = 'Gerade dabei:\n' + others.map((e) => e.name + (where(e) ? ' – ' + where(e) : '')).join('\n');
    whoBar.setAttribute('aria-label', `${others.length} ${others.length === 1 ? 'weiteres Gerät' : 'weitere Geräte'} bearbeiten mit`);
    const near = others.filter((e) => e.q && e.q === curId()), here = [...new Set(near.map((e) => e.name))];
    // Klappt auf und zu, neu gezeichnet wird nur bei einer Änderung (sonst liefe die Animation bei jeder Meldung neu)
    const key = near.map((e) => e.cid + e.name + e.ini).join('|');
    if (key === hereKey) return;
    hereKey = key;
    clearTimeout(hereTimer);
    whoHere.classList.toggle('on', !!here.length);
    if (here.length) {
      whoHere.replaceChildren(h('div.who-fold', h('div.who-note', h('span.who-faces', near.slice(0, 3).map(dot)),
        h('span', `${joinNames(here)} ${here.length > 1 ? 'bearbeiten' : 'bearbeitet'} gerade auch diese Folie – Änderungen werden zusammengeführt.`), h('span.who-pen', icon('edit')))));
    } else hereTimer = setTimeout(() => whoHere.replaceChildren(), 450);
  }
  function whoDialog() {
    modal((close) => {
      const inp = h('input.input', { value: editorName || '', maxlength: 24, placeholder: (pi && pi.group) || 'Dein Name' });
      const done = () => { if (pupil) { editorName = inp.value.replace(/\s+/g, ' ').trim().slice(0, 24); announce(true); drawWho(); } close(); };
      inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); done(); } });
      const row = (e, me) => {
        const i = Q().findIndex((q) => q.id === e.q), q = Q()[i], same = !me && q && e.q === curId();
        const el = h('button.who-row' + (me ? '.me' : ''), { type: 'button', disabled: !q || me || same, onclick: () => { close(); select(i); } },
          dot(e),
          h('span.who-txt', h('span.who-nm', h('b', e.name), me ? h('span.who-tag', 'Du') : same ? h('span.who-tag.same', 'Auf deiner Folie') : null),
            h('small', q ? `Folie ${slideNo(Q(), i)}` + ' · ' + itemCap(q) : 'Noch auf keiner Folie')),
          q ? h('span.who-pic', q.mini ? icon('gamepad') : thumbStage(q, { theme: survey.theme, design: survey.design || null, placeholder: true })) : null);
        return el;
      };
      const people = h('div.who-list'), count = h('span.who-count');
      whoList = () => {
        const focus = [...people.children].indexOf(document.activeElement);
        count.textContent = others.length + 1;
        people.replaceChildren(row({ cid, name: myName(), ini: myIni(), q: curId() }, true), ...others.map((e) => row(e)),
          ...(others.length ? [] : [h('p.who-none', 'Gerade ist sonst niemand dabei.')]));
        if (focus >= 0) people.children[focus]?.focus();
      };
      whoList();
      return [
        h('h2', icon('people'), ' Gerade dabei ', count),
        h('p.muted', 'Ihr bearbeitet diese Präsentation gleichzeitig. Tippe auf eine Zeile, um zu dieser Folie zu springen.'),
        people,
        pupil ? h('label.field', h('span', 'Dein Name (sehen die anderen)'), inp) : null,
        pupil ? h('div.row-between', { style: { justifyContent: 'flex-end' } }, h('button.btn.primary', { onclick: done }, 'Fertig')) : null,
      ];
    }, { x: true, small: true, onClose: () => { whoList = null; } });
  }

  // ---- Struktur-Helfer
  const Q = () => survey.questions;
  /** "during" nur direkt nach Folien, "at" (Haltepunkt) nur direkt nach Videos – wie auf dem Server */
  function fixDuring() {
    let after = false, inVideo = false;
    for (const q of Q()) {
      if (q.type === 'content' && q.at != null && inVideo && !q.mini && q.layout !== 'sources') after = false; // Folie an einer Videostelle
      else if (q.type === 'content') { after = !q.mini; inVideo = false; delete q.at; }
      else if (q.type === 'video') { inVideo = true; after = false; }
      else if (q.at != null && inVideo) delete q.during;
      else { delete q.at; inVideo = false; if (!(q.during && after)) { delete q.during; after = false; } }
    }
    // Fragen zu einer Folie (bzw. im Video) gehören immer zum Abschnitt der Folie
    let head = null;
    for (const q of Q()) { if (!isChild(q)) head = q; else if (head && head.sec) q.sec = head.sec; else delete q.sec; }
  }
  const isHead = (q) => q && isSlide(q) && !isChild(q);
  /** Folie/Video samt zugehöriger Fragen als Bereich [start, end) */
  function blockRange(i) {
    let start = i;
    while (start > 0 && isChild(Q()[start])) start--;
    if (!isHead(Q()[start])) return [i, i + 1];
    let end = start + 1;
    while (isChild(Q()[end])) end++;
    return [start, end];
  }
  /** Stopp (Frage oder Folie) in das Video an Index v einfügen (zeitlich einsortiert) */
  function addStop(v, time, type = 'quiz') {
    const [, end] = blockRange(v);
    let at = v + 1;
    while (at < end && Q()[at].at <= time) at++;
    const item = blankQuestion(type, { at: Math.round(time * 10) / 10 });
    insertAt(at, [item]);
    sel = Q().indexOf(item);
    changed(); select(sel);
    setTimeout(() => { const t = insp.querySelector('.title-input'); if (t) t.focus(); }, 60);
  }
  /** Haltepunkte nach Zeit sortieren (z. B. nachdem eine Zeit geändert wurde) */
  function sortStops(v) {
    const [s, e] = blockRange(v);
    const cur = Q()[sel];
    const kids = Q().slice(s + 1, e).sort((a, b) => a.at - b.at);
    Q().splice(s + 1, kids.length, ...kids);
    sel = Q().indexOf(cur);
  }
  const canDuring = (i) => i > 0 && ((Q()[i - 1].type === 'content' && Q()[i - 1].at == null) || !!Q()[i - 1].during);
  /** Stopp an der Stelle, an der das Video im Editor gerade steht */
  function addStopHere(v, type) {
    if (edVid) edVid.pause();
    const stops = videoStops(Q(), v);
    addStop(v, edVid ? edVid.now() : stops.length ? stops[stops.length - 1].at + 30 : Q()[v].start || 0, type);
  }
  const stopLayouts = (q) => LAYOUTS.filter(([k]) => q.at == null || k !== 'sources'); // Quellen stehen nie in einem Video
  /** Zeitpunkt eines Stopps (Frage oder Folie im Video) */
  function stopField(q) {
    const v = videoOf(Q(), sel);
    const set = (t) => { q.at = t; sortStops(v); changed(); select(sel); };
    return h('div.field', h('span', icon('timer'), ' Video stoppt bei'), h('div.stop-row', h('input.input.time-in', { value: q.at ? fmtTime(q.at) : '', placeholder: '0:00', inputmode: 'numeric', 'aria-label': 'Video stoppt bei',
      onchange: (e) => { const t = parseTimeStr(e.target.value); if (e.target.value.trim() && t == null) { e.target.classList.add('shake'); toast('Zeit bitte als 1:23 eingeben', 'error'); } else set(t || 0); } }),
    edVid ? h('button.btn', { type: 'button', onclick: () => set(Math.round(edVid.now() * 10) / 10) }, icon('timer'), ' Aktuelle Videostelle') : null));
  }
  const secById = (sid) => (survey.outline || []).find((s) => s.id === sid);
  /** Neues kommt in den Abschnitt davor (Gliederungsfolie und Kopien behalten ihren eigenen) */
  function insertAt(i, items) {
    if (survey.pinDefault) for (const item of items) item.pinLight ??= survey.pinDefault;
    if (survey.bgDefault) for (const item of items) item.bgLight ??= survey.bgDefault;
    if (survey.blurDefault) for (const item of items) item.bgBlur ??= survey.blurDefault;
    const prev = Q()[i - 1];
    for (const q of items) if (!secById(q.sec)) { if (prev && secById(prev.sec) && !AUTO_TITLES[q.layout]) q.sec = prev.sec; else delete q.sec; }
    Q().splice(i, 0, ...items); fixDuring();
  }
  /** Verschobener Block: mitten in einem Abschnitt gehört er dazu; am Rand behält er seinen, wenn der angrenzt (oder sonst leer wäre) */
  function adoptSec(at, n) {
    const L = Q(), own = L[at].sec, p = (L[at - 1] || {}).sec, nx = (L[at + n] || {}).sec;
    const keep = own && (own === p || own === nx || !L.some((q, j) => q.sec === own && (j < at || j >= at + n)));
    const to = p && p === nx ? p : keep ? own : p;
    for (let j = at; j < at + n; j++) if (to) L[j].sec = to; else delete L[j].sec;
  }
  function select(i, { scroll = true } = {}) {
    if (!Q().length) return;
    sel = Math.max(0, Math.min(Q().length - 1, i));
    [...list.querySelectorAll('.ed-item')].forEach((el, j) => { el.classList.toggle('on', j === sel); if (j === sel) el.setAttribute('aria-current', 'true'); else el.removeAttribute('aria-current'); });
    if (scroll) { const el = list.querySelectorAll('.ed-item')[sel]; el && el.scrollIntoView({ block: 'nearest', inline: 'nearest' }); }
    drawInspector();
    drawPreview();
    drawWho(); announce();
  }
  function duplicate() {
    const q = Q()[sel]; if (!q) return;
    const c = JSON.parse(JSON.stringify(q)); c.id = uid(); delete c.srcPart;
    insertAt(sel + 1, [c]); sel++; changed(); select(sel);
  }
  function removeSel() {
    const q = Q()[sel]; if (!q) return;
    const before = snap();
    Q().splice(sel, 1); fixDuring();
    if (!Q().length) Q().push(blankQuestion('choice'));
    sel = Math.min(sel, Q().length - 1);
    changed(); drawAll();
    undoToast(q.type === 'content' ? 'Folie gelöscht' : q.type === 'video' ? 'Video gelöscht' : 'Frage gelöscht', () => { undo.push(snap()); restore(before); });
  }
  /** Folie (mit ihren Fragen) bzw. einzelne Frage vor Position `to` verschieben */
  function moveBlock(from, to) {
    const [s, e] = isHead(Q()[from]) ? blockRange(from) : [from, from + 1];
    if (to >= s && to <= e) return;
    const block = Q().splice(s, e - s);
    const at = to > s ? to - block.length : to;
    Q().splice(at, 0, ...block);
    adoptSec(at, block.length);
    fixDuring();
    sel = at;
    changed(); select(sel);
  }
  function moveSel(dir) {
    if (!Q()[sel]) return;
    const [s, e] = isHead(Q()[sel]) ? blockRange(sel) : [sel, sel + 1];
    if (dir < 0 && s > 0) moveBlock(sel, isChild(Q()[s - 1]) ? blockRange(s - 1)[0] : s - 1);
    if (dir > 0 && e < Q().length) moveBlock(sel, isHead(Q()[e]) ? blockRange(e)[1] : e + 1);
  }

  // ---- Hinzufügen
  function addDialog({ during = false, questionsOnly = false, change = false } = {}) {
    const curQ = change ? Q()[sel] : null;
    const curKey = !curQ ? null : curQ.type === 'content' ? 'slide:' + (curQ.layout || 'auto') : qKind(curQ);
    const slideTypes = [...(curQ ? stopLayouts(curQ) : LAYOUTS).filter(([k]) => k !== 'auto' || (curQ && curQ.type === 'content' && (curQ.layout || 'auto') === 'auto')).map(([k, label, svg]) => ({ key: 'slide:' + k, svg, label })),
      { key: 'video', ic: icon(TYPE_INFO.video.icon), label: TYPE_INFO.video.label, desc: TYPE_INFO.video.desc }];
    const qTypes = ['choice', 'truefalse', 'wordcloud', 'open', 'scale', 'ranking', 'estimate', 'gap', 'match', 'group'].map((t) => ({ key: t, ic: icon(KINDS[t].icon), label: KINDS[t].label, desc: KINDS[t].desc }));
    const slideFirst = change ? curQ.type === 'content' || curQ.type === 'video' : hasSlides();
    const sections = questionsOnly ? [['', qTypes]] : slideFirst ? [['Folien', slideTypes], ['Fragen', qTypes]] : [['Fragen', qTypes], ['Folien', slideTypes]];

    const keyMap = {};
    let n = 0;
    let keyH = null;
    modal((close) => {
      const pick = (key) => { close(); if (change) changeKind(key); else add(key, { during }); };
      const withMinis = !questionsOnly && !change, out = [], pane = h('div.add-pane', { role: withMinis ? 'tabpanel' : null });
      let tab = 'slides';
      // Minispiele erst beim Öffnen des Reiters bauen und danach wieder entfernen: Ihre bewegten Bilder kosten viel Leistung
      const minis = () => h('div', { 'data-tour': 'add.mini' },
        h('div', { 'data-tour': 'add.mini-open' }, h('div.type-sec', 'Spiel noch offen'), MiniDemo.buttons(pick, false, ['random', 'vote'])),
        h('div.type-sec', 'Einzeln oder im Team'), MiniDemo.buttons(pick, false, MiniDemo.keys(true)),
        h('div.type-sec', 'Team gegen Team'), MiniDemo.buttons(pick, false, MiniDemo.keys().filter(ArcadeRules.isTeam)),
        h('div.type-sec', '👑 Mit Spielleitung'), MiniDemo.buttons(pick, false, MiniDemo.keys().filter(ArcadeRules.isLeader)),
        h('div.type-sec', 'Weitere Live-Minispiele'), MiniDemo.buttons(pick, false, MiniDemo.keys().filter((k) => Object.hasOwn(ArcadeRules.games, k) && !ArcadeRules.isLive(k))));
      const tabBtns = withMinis ? [['slides', 'Folien/Abfragen', 'add.tab-slides'], ['minis', 'Minispiele', 'add.tab-minis']].map(([k, label, mark]) => h('button', { type: 'button', role: 'tab', 'data-tour': mark, onclick: () => show(k) }, label)) : [];
      const show = (k) => {
        tab = k;
        tabBtns.forEach((b) => { const on = b.dataset.tour === 'add.tab-' + k; b.classList.toggle('on', on); b.setAttribute('aria-selected', String(on)); });
        pane.replaceChildren(...(k === 'minis' ? [minis()] : out));
        const box = pane.closest('.modal'); if (box) box.scrollTop = 0;
      };
      const head = h('div.sd-head',
        h('div.sd-title', h('h2', change ? 'Art ändern' : questionsOnly ? [icon('file-pen-line'), ' Frage zur Folie'] : 'Hinzufügen')),
        withMinis ? h('div.seg.share-tabs', { role: 'tablist', 'data-tour': 'add.tabs' }, tabBtns) : null,
        change || noTour ? null : tourBtn('add'),
        h('button.btn.icon.ghost.sd-x', { type: 'button', title: 'Schließen', 'aria-label': 'Schließen', onclick: close }, icon('close')));
      if (change) out.push(h('p.muted', { style: { margin: '-4px 0 6px' } }, 'Titel, Bild, Notizen und – wo es passt – Antworten werden übernommen. Rückgängig mit Strg+Z.'));
      if (!questionsOnly && !change && !pupil) out.push(favSection(close));
      for (const [title, items] of sections) {
        if (title) out.push(h('div.type-sec', title));
        out.push(h('div.type-grid', { 'data-tour': items === slideTypes ? 'add.slides' : 'add.questions' }, items.map((it) => {
          const k = n < 9 ? String(++n) : null;
          if (k) keyMap[k] = it.key;
          const on = it.key === curKey;
          return h('button.type-btn' + (on ? '.on' : ''), { onclick: () => pick(it.key), 'aria-current': on ? 'true' : null }, k ? h('kbd', k) : null,
            it.svg ? h('span', { style: { width: '64px', color: 'var(--brand)' } }, layoutSvg(it.svg)) : h('span.ic', it.ic),
            h('b', it.label), it.desc ? h('small', it.desc) : null);
        })));
      }
      if (!questionsOnly && !change) {
        out.push(h('div.type-sec', 'Import'));
        out.push(h('div', { 'data-tour': 'add.import', style: { display: 'flex', gap: '8px', flexWrap: 'wrap' } },
          h('button.btn', { onclick: () => { close(); importSlidesDialog(); } }, icon('file'), ' PDF / Bilder als Folien'),
          pupil ? null : h('button.btn', { onclick: () => { close(); aiDialog({ mode: 'append', slides: hasSlides(), onItems: appendItems }); } }, icon('sparkle'), ' Mit KI')));
      }
      keyH = (e) => { if (e.target.closest && e.target.closest('input, textarea, [contenteditable="true"]')) return; if (tab === 'slides' && keyMap[e.key]) { e.preventDefault(); pick(keyMap[e.key]); } };
      document.addEventListener('keydown', keyH);
      show('slides');
      return [head, pane];
    }, { wide: true, onClose: () => document.removeEventListener('keydown', keyH) });
  }
  /** Art des gewählten Elements ändern (aus dem Auswahl-Dialog) */
  function changeKind(key) {
    const q = Q()[sel]; if (!q) return;
    if (key.startsWith('slide:')) {
      const layout = key.slice(6);
      if (q.type === 'content') { if (!q.mini && (q.layout || 'auto') === layout) return; delete q.mini; q.layout = layout; }
      else { const n = convertQuestion(q, 'content'); n.layout = layout; Q()[sel] = n; }
      if (AUTO_TITLES[layout] && !plain(Q()[sel].title).trim()) Q()[sel].title = AUTO_TITLES[layout];
    } else {
      if (key === qKind(q)) return;
      Q()[sel] = convertQuestion(q, key);
    }
    fixDuring(); changed(); drawInspector();
  }
  function add(key, { during = false } = {}) {
    const item = key.startsWith('slide:') ? blankQuestion('content', { layout: key.slice(6), ...(AUTO_TITLES[key.slice(6)] ? { title: AUTO_TITLES[key.slice(6)] } : {}) }) : blankQuestion(key);
    placeItem(item, { during, quizLike: true });
    if (key === 'slide:agenda' && !(survey.outline || []).length) { outlineDialog(); return; } // noch keine Abschnitte: gleich anlegen
    if (key === 'slide:sources' && !(item.sources || []).length) { sourcesDialog(); return; } // noch keine Quellen: gleich eintragen
    setTimeout(() => { const t = insp.querySelector('.title-input'); t && t.focus(); }, 60);
  }
  /** neues Element hinter der aktuellen Auswahl einfügen (Folien hinter den Block der aktuellen Folie) */
  function placeItem(item, { during = false, quizLike = false } = {}) {
    const cur = Q()[sel];
    // Quiz-Modus wie bei der letzten Frage, die ihn kennt (wer ein Quiz baut, muss nicht jedes Mal umschalten)
    if (quizLike && !item.mini && QUIZ_KINDS.has(qKind(item))) {
      const prev = Q().slice(0, sel + 1).reverse().find((x) => QUIZ_KINDS.has(qKind(x)));
      setQuizMode(item, prev ? isScored(prev) : qKind(item) !== 'choice');
    }
    let at;
    if (isHead(item)) at = blockRange(sel)[1];
    else if (during) { at = blockRange(sel)[1]; item.during = true; }
    else if (cur && cur.during) { at = sel + 1; item.during = true; }
    else if (isHead(cur) || (cur && cur.at != null)) at = blockRange(sel)[1];
    else at = sel + 1;
    insertAt(Math.min(at, Q().length), [item]);
    sel = Q().indexOf(item);
    changed(); select(sel);
  }

  // ---- Favoriten: eigene Standardfolien (z. B. „Ablauf“) mit Namen merken und schnell einfügen. Gespeichert wird nur
  // der Inhalt; beim Einfügen gelten Farbe und Design dieser Präsentation. Speichern: „⭐ Favorit“ unten im Bearbeiten-
  // Bereich; Einfügen, Umbenennen, Löschen: „+ Hinzufügen“ → Abschnitt „⭐ Favoriten“.
  let favs = null;
  const loadFavs = async (fresh = false) => {
    if (pupil) return [];
    if (!favs || fresh) { try { favs = await api('/api/favorites'); } catch { favs = favs || []; } }
    return favs;
  };
  const favCopy = (q) => { const c = JSON.parse(JSON.stringify(q)); c.id = uid(); delete c.at; delete c.during; delete c.lvl; delete c.sec; delete c.srcPart; return c; };
  function insertFav(q) {
    const item = favCopy(q);
    placeItem(item, { during: false });
    if (usesMath([item])) loadKatex();
    toast('Eingefügt – im Design dieser Präsentation', 'ok');
  }
  /** Vorschau einer Folie im Design dieser Präsentation */
  const favThumb = (q) => h('div.thumb.fav-thumb', thumbStage(q, { theme: survey.theme, design: survey.design, placeholder: true }));
  async function saveFavDialog() {
    const q = Q()[sel]; if (!q) return;
    const list = await loadFavs();
    const suggest = plain(q.title).trim().slice(0, 60) || (q.type === 'content' ? 'Folie' : qInfo(q).label);
    modal((close) => {
      const nameIn = h('input.input', { maxlength: 60, value: suggest, 'aria-label': 'Name des Favoriten', placeholder: 'z. B. Ablauf der Stunde' });
      const same = () => list.find((f) => f.name.toLowerCase() === nameIn.value.trim().toLowerCase());
      const btn = h('button.btn.primary', { type: 'submit' });
      const hint = h('small.muted');
      const sync = () => { const f = same(); btn.replaceChildren(icon('star'), f ? ' Ersetzen' : ' Speichern'); hint.textContent = f ? `„${f.name}“ gibt es schon – Speichern ersetzt ihn.` : 'Einfügen später über „+ Hinzufügen“ → Favoriten – in jeder Präsentation, im jeweiligen Design.'; btn.disabled = !nameIn.value.trim(); };
      nameIn.addEventListener('input', sync); sync();
      setTimeout(() => { nameIn.focus(); nameIn.select(); }, 50);
      const form = h('form.fav-save', { onsubmit: async (e) => {
        e.preventDefault();
        const name = nameIn.value.trim(); if (!name) return;
        btn.disabled = true;
        try {
          const f = same();
          const r = f ? await api('/api/favorites/' + f.id, { method: 'PUT', body: { name, question: q } }) : await api('/api/favorites', { body: { name, question: q } });
          favs = f ? list.map((x) => (x.id === r.id ? r : x)) : [r, ...list];
          close(); toast([icon('star'), ` „${name}“ in den Favoriten`], 'ok');
        } catch (err) { btn.disabled = false; toast(err.message || 'Speichern fehlgeschlagen', 'error'); }
      } },
      h('h2', icon('star'), ' Als Favorit speichern'),
      h('div.fav-save-row', favThumb(q), h('label.field', h('span', 'Name'), nameIn, hint)),
      h('div.row-between', { style: { justifyContent: 'flex-end', gap: '8px' } }, h('button.btn', { type: 'button', onclick: () => close() }, 'Abbrechen'), btn));
      return [form];
    }, { small: true });
  }
  /** Abschnitt „⭐ Favoriten“ im Hinzufügen-Dialog: eigene Favoriten, darunter Vorlagen */
  function favSection(close) {
    const box = h('div.fav-sec', { 'data-tour': 'add.favs' });
    const tile = (q, name, more) => h('div.fav-tile',
      h('button.fav-pick', { type: 'button', title: `„${name}“ einfügen`, onclick: () => { close(); insertFav(q); } }, favThumb(q), h('b', name)),
      more || null);
    const draw = () => {
      const own = favs || [];
      box.replaceChildren(
        h('div.type-sec', icon('star'), ' Favoriten'),
        own.length ? h('div.fav-grid', own.map((f) => {
          const more = h('button.btn.icon.ghost.fav-more', { type: 'button', title: 'Umbenennen oder löschen', 'aria-label': `„${f.name}“: weitere Aktionen`, 'aria-haspopup': 'menu' }, icon('ellipsis'));
          more.onclick = () => menuAt(more, [
            [icon('edit'), 'Umbenennen', async () => {
              close(); // eigener Dialog statt verschachtelt (Esc/Zifferntasten gehören sonst beiden)
              const name = await nameDialog([icon('edit'), ' Favorit umbenennen'], { value: f.name, label: 'Name des Favoriten' });
              if (name && name !== f.name) {
                try { const r = await api('/api/favorites/' + f.id, { method: 'PUT', body: { name } }); favs = favs.map((x) => (x.id === r.id ? r : x)); } catch (err) { toast(err.message, 'error'); }
              }
              addDialog();
            }],
            [icon('trash'), 'Löschen', async () => {
              try { await api('/api/favorites/' + f.id, { method: 'DELETE' }); favs = favs.filter((x) => x.id !== f.id); draw(); toast(`„${f.name}“ gelöscht`, 'ok'); } catch (err) { toast(err.message, 'error'); }
            }, true],
          ]);
          return tile(f.q, f.name, more);
        })) : h('p.muted.fav-empty', 'Noch keine eigenen Favoriten. Folie auswählen und unten im Bearbeiten-Bereich „⭐ Favorit“ drücken.'),
        h('div.fav-sub', 'Vorlagen'),
        h('div.fav-grid', FAV_TEMPLATES.map(([name, q]) => tile(q, name))));
    };
    draw();
    if (!favs) loadFavs().then(draw);
    return box;
  }
  /** unveränderte leere Startfrage (wird ersetzt, wenn die KI Fragen liefert) */
  const blankish = (q) => { const b = blankQuestion(q.type); return JSON.stringify({ ...b, id: 0, lvl: 0 }) === JSON.stringify({ ...q, id: 0, lvl: 0 }); };
  async function appendItems(items, slips = []) {
    const known = survey.misconceptions || (survey.misconceptions = []);
    for (const x of slips || []) if (!known.some((y) => y.text === x.text)) known.push(x);
    items = items.filter((x) => x && typeof x === 'object').map((x) => ({ ...x, id: uid() }));
    // gestuft geliefert (KI mit „4 Stufen“): jede Frage in ihre Stufe, ohne Angabe in die offene
    const staged = items.some((x) => levelIdx(x) != null);
    let at = 0;
    if (staged) {
      if (!survey.levels) { survey.levels = true; split(survey.questions); }
      pools.forEach((p) => { if (p.length === 1 && blankish(p[0])) p.length = 0; });
      for (const x of items) { const l = levelIdx(x); delete x.level; delete x.stufe; delete x.niveau; delete x.lvl; pools[l != null ? l : lv].push(x); }
      if (!pools[lv].length) lv = pools.findIndex((p) => p.length);
      survey.questions = pools[lv];
    } else {
      if (Q().length === 1 && blankish(Q()[0])) Q().length = 0;
      at = Q().length ? blockRange(sel)[1] : 0;
      insertAt(at, items);
    }
    clearTimeout(saveTimer);
    dirty = true;
    while (saving) await new Promise((ok) => setTimeout(ok, 100)); // KI-Bilder (SVG, Weblinks) lädt erst der Server
    const r = await save();
    if (r) { split(r.questions); if (r.misconceptions) survey.misconceptions = r.misconceptions; }
    if (r && r.warnings && r.warnings.length) imageWarnings(r.warnings);
    if (usesMath(fullQ())) loadKatex();
    sel = Math.min(at, Q().length - 1);
    commit(); drawAll();
    toast(staged ? `${items.length} Elemente auf die Stufen verteilt` : `${items.length} Elemente hinzugefügt`, 'ok');
  }

  // ---- Folien aus PDF/Bildern (z. B. PowerPoint → "Als PDF speichern")
  function importSlidesDialog() {
    modal((close) => {
      const file = h('input', { type: 'file', accept: 'application/pdf,image/png,image/jpeg,image/webp,image/gif', multiple: true, hidden: true });
      const zone = h('div.drop-zone', { 'data-tour': 'slides.drop', tabindex: 0, role: 'button' }, icon('file'), ' PDF oder Bilder ablegen oder wählen');
      const rightsNote = tourMark('slides.rights', imgRightsNote());
      const bar = h('div.progress', { hidden: true }, h('i'));
      const status = h('div.muted', { style: { minHeight: '1.4em', margin: '10px 0 0' } });
      async function run(files) {
        try { await ensureImageRights(); } catch (e) { status.textContent = e.message; return; }
        zone.hidden = true; bar.hidden = false;
        const slides = [];
        const setP = (k, t) => { bar.firstChild.style.width = Math.round(k * 100) + '%'; status.textContent = t; };
        try {
          for (const f of files) {
            if (f.type === 'application/pdf' || /\.pdf$/i.test(f.name)) {
              const pdfjs = await import(platformAsset('/vendor/pdfjs/pdf.min.mjs'));
              pdfjs.GlobalWorkerOptions.workerSrc = platformAsset('/vendor/pdfjs/pdf.worker.min.mjs');
              const doc = await pdfjs.getDocument({ data: new Uint8Array(await f.arrayBuffer()), useWasm: false, wasmUrl: platformAsset('/vendor/pdfjs/wasm/'), standardFontDataUrl: platformAsset('/vendor/pdfjs/standard_fonts/') }).promise;
              const n = Math.min(doc.numPages, 100);
              for (let p = 1; p <= n; p++) {
                setP((p - 1) / n, `Seite ${p} von ${n}`);
                const page = await doc.getPage(p);
                const vp1 = page.getViewport({ scale: 1 });
                const vp = page.getViewport({ scale: Math.min(3, 1600 / vp1.width) });
                const cv = document.createElement('canvas');
                cv.width = Math.round(vp.width); cv.height = Math.round(vp.height);
                const ctx = cv.getContext('2d');
                ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, cv.width, cv.height);
                await page.render({ canvasContext: ctx, viewport: vp }).promise;
                let blob = await new Promise((r) => cv.toBlob(r, 'image/webp', 0.85));
                if (!blob || blob.type !== 'image/webp') blob = await new Promise((r) => cv.toBlob(r, 'image/jpeg', 0.85));
                const r = await uploadImage({ data: await blobToDataUrl(blob) });
                let text = '';
                try { text = (await page.getTextContent()).items.map((x) => x.str).join(' ').replace(/\s+/g, ' ').trim(); } catch { /* egal */ }
                slides.push(blankQuestion('content', { layout: 'image', image: r.id, notes: text.slice(0, 3000) || undefined }));
              }
            } else {
              setP(slides.length / files.length, f.name);
              const r = await uploadImage({ data: await prepareImage(f) });
              slides.push(blankQuestion('content', { layout: 'image', image: r.id }));
            }
          }
          setP(1, '');
          const at = blockRange(sel)[1];
          insertAt(at, slides);
          sel = at;
          close();
          changed(); select(sel);
          toast(`${slides.length} Folien importiert`, 'ok');
        } catch (e) {
          status.textContent = '⚠ ' + (e.message || 'Import fehlgeschlagen');
          zone.hidden = false; bar.hidden = true;
          if (slides.length) { insertAt(blockRange(sel)[1], slides); changed(); }
        }
      }
      file.addEventListener('change', () => file.files.length && run([...file.files]));
      zone.addEventListener('click', () => file.click());
      zone.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') file.click(); });
      zone.addEventListener('dragover', (e) => { e.preventDefault(); zone.classList.add('over'); });
      zone.addEventListener('dragleave', () => zone.classList.remove('over'));
      zone.addEventListener('drop', (e) => { e.preventDefault(); zone.classList.remove('over'); if (e.dataTransfer.files.length) run([...e.dataTransfer.files]); });
      return [h('h2', icon('file'), ' Folien importieren'), h('p.muted', 'PowerPoint, Keynote oder Google Slides als PDF speichern – jede Seite wird eine Folie.'), zone, file, bar, status, rightsNote];
    }, { tour: noTour ? null : 'slides', x: true });
  }

  // ---- Folienliste
  let thumbTimer = null;
  function listItem(q, i) {
    return secMark(slideCard(q, i, {
      no: slideNo(Q(), i), theme: survey.theme, design: survey.design, on: i === sel,
      onClick: (_e, el) => { if (!el._dragged) select(i, { scroll: false }); },
    }), secById(q.sec));
  }
  // ---- Gliederung: Abschnitte mit Titel, Farbe, Kurztext und Folienbereich (gespeichert als `sec` an jeder Folie)
  function outlineDialog() {
    const L = Q(), had = (survey.outline || []).length;
    // auswählbar sind Folien bzw. einzelne Fragen; Fragen zu einer Folie zählen mit zu ihr
    const heads = L.map((q, i) => i).filter((i) => !isChild(L[i]));
    const endOf = (i) => { let e = i + 1; while (isChild(L[e])) e++; return e - 1; };
    const before = (i) => heads[heads.indexOf(i) - 1];
    const rows = sectionList(survey.outline, L).map((s) => {
      const mine = heads.filter((i) => L[i].sec === s.id);
      return { ...s, from: mine.length ? mine[0] : -1, to: mine.length ? mine[mine.length - 1] : -1 };
    });
    const addRow = () => {
      const last = Math.max(-1, ...rows.map((r) => r.to));
      const free = heads.filter((i) => i > last && !(last < 0 && i < heads[heads.length - 1] && L[i].type === 'content' && (L[i].layout === 'agenda' || (i === 0 && slideLayout(L[i]) === 'title'))));
      rows.push({ id: uid() + uid(), title: '', color: freeColor(rows),
        from: free.length ? free[0] : -1, to: free.length ? free[free.length - 1] : -1 });
    };
    if (!rows.length) addRow();
    const box = h('div.ol-rows', { 'data-tour': 'outline.rows' });
    const agendas = L.filter((q) => q.layout === 'agenda');
    let addSlide = !had && !agendas.length;
    // Überschrift der Gliederungsfolie: Standard „Gliederung“, frei änderbar
    const headIn = h('input.input', { value: agendas.length ? plain(agendas[0].title) : 'Gliederung', maxlength: 100, placeholder: 'Gliederung', 'aria-label': 'Überschrift der Gliederungsfolie' });
    const headRow = h('label.field.ol-slide-head', { hidden: !agendas.length && !addSlide }, h('span', 'Überschrift der Gliederungsfolie'), headIn);
    const headText = () => headIn.value.trim() || 'Gliederung';
    let map = agendas.length ? agendas[0].map || '' : '', mapSet = false; // Darstellung der Gliederungsfolie: '' = Liste, sonst Landschaft
    const lookRow = h('div', { hidden: headRow.hidden }, window.LocalWork ? null : agendaLook(map, survey, (v) => { map = v; mapSet = true; }));
    const problem = (r) => {
      if (!r.title.trim()) return 'Bitte einen Titel eingeben.';
      if (r.from < 0) return '';
      if (r.to < r.from) return 'Die letzte Folie liegt vor der ersten.';
      const x = rows.find((y) => y !== r && y.from >= 0 && y.from <= r.to && r.from <= y.to);
      return x ? `Überschneidet sich mit „${x.title.trim() || 'Ohne Titel'}“.` : '';
    };
    const check = (strict) => rows.forEach((r) => { const p = problem(r); r.err.textContent = strict || r.title.trim() ? p : ''; });
    const opt = (i, cur) => h('option', { value: String(i), selected: i === cur }, `${slideNo(L, i)} · ${plain(itemCap(L[i])).slice(0, 40)}`);
    const draw = (focus) => {
      box.replaceChildren(rows.length ? h('div.ol-head', { 'aria-hidden': 'true' }, h('i'), h('span', 'Titel'), h('span', 'Von Folie'), h('span', 'Bis Folie'), h('i')) : '', ...rows.map((r, n) => {
        r.err = h('small.ol-err', { role: 'alert' });
        const title = h('input.input', { value: r.title, maxlength: 60, placeholder: `Abschnitt ${n + 1}, z. B. Grundrechenarten`, 'aria-label': `Titel von Abschnitt ${n + 1}` });
        title.addEventListener('input', () => { r.title = title.value; check(); });
        // Kurztext nur zeigen, wenn es einen gibt (hinzufügen über ⋯)
        const tag = r.tag == null ? null : h('input.input.ol-tag', { value: r.tag, maxlength: 20, placeholder: 'Kurztext', title: 'Kurztext: steht klein neben dem Titel, z. B. „Übung“', 'aria-label': `Kurztext von Abschnitt ${n + 1}` });
        if (tag) tag.addEventListener('input', () => { r.tag = tag.value; });
        const from = h('select.input.ol-from', { title: 'Erste Folie', 'aria-label': `Erste Folie von Abschnitt ${n + 1}` }, h('option', { value: '-1', selected: r.from < 0 }, '– keine –'), heads.map((i) => opt(i, r.from)));
        from.addEventListener('change', () => {
          r.from = Number(from.value);
          if (r.from < 0) r.to = -1;
          else {
            // beginnt der Abschnitt mitten in einem anderen, endet der andere davor (und seine restlichen Folien kommen mit)
            const o = rows.find((y) => y !== r && y.from >= 0 && y.from < r.from && y.to >= r.from);
            if (o) { if (r.to < r.from) r.to = o.to; o.to = before(r.from); }
            if (r.to < r.from) r.to = r.from;
          }
          draw();
        });
        const to = h('select.input.ol-to', { disabled: r.from < 0, title: 'Letzte Folie', 'aria-label': `Letzte Folie von Abschnitt ${n + 1}` }, r.from < 0 ? h('option', '–') : heads.filter((i) => i >= r.from).map((i) => opt(i, r.to)));
        to.addEventListener('change', () => { r.to = Number(to.value); check(); });
        const more = h('button.btn.icon.ghost.ol-more', { type: 'button', title: 'Mehr', 'aria-label': `Mehr zu Abschnitt ${n + 1}`, 'aria-haspopup': 'menu' }, icon('ellipsis'));
        more.onclick = () => menuAt(more, [
          r.tag == null ? [icon('plus'), 'Kurztext (z. B. „Übung“)', () => { r.tag = ''; draw(); box.querySelectorAll('.ol-row')[n].querySelector('.ol-tag').focus(); }]
            : [icon('close'), 'Kurztext entfernen', () => { delete r.tag; draw(); }],
          [icon('trash'), 'Abschnitt löschen (Folien bleiben)', () => { rows.splice(n, 1); draw(); }, true],
        ]);
        return h('div.ol-row', colorBtn(r, `Abschnitt ${n + 1}`), h('div.ol-name', title, tag), from, to, more, r.err);
      }),
      h('button.btn.ol-add', { type: 'button', disabled: rows.length >= 12, onclick: () => { addRow(); draw(true); } }, icon('plus'), ' Abschnitt'));
      check();
      if (focus) { const t = box.querySelectorAll('.ol-row'); const el = t[t.length - 1]; if (el) { el.scrollIntoView({ block: 'nearest' }); el.querySelector('input').focus(); } }
    };
    draw();
    const apply = (close) => {
      if (rows.some(problem)) { check(true); const bad = rows.find(problem); bad.err.scrollIntoView({ block: 'nearest' }); toast(problem(bad), 'error'); return; }
      const keep = new Set(rows.map((r) => r.id));
      survey.outline = rows.map((r) => ({ id: r.id, title: r.title.trim(), color: r.color, ...(r.tag && r.tag.trim() ? { tag: r.tag.trim() } : {}) }));
      for (const p of pools || [L]) for (const q of p) if (p === L || !keep.has(q.sec)) delete q.sec;
      for (const r of rows) if (r.from >= 0) for (let i = r.from; i <= endOf(r.to); i++) L[i].sec = r.id;
      if (addSlide && rows.length) {
        const starts = rows.filter((r) => r.from >= 0).map((r) => r.from);
        const cur = L[sel], at = starts.length ? Math.min(...starts) : L.length;
        insertAt(at, [blankQuestion('content', { layout: 'agenda', title: headText(), ...(map ? { map } : {}) })]);
        sel = Math.max(0, L.indexOf(cur));
      }
      if (mapSet) for (const q of agendas) { if (map) q.map = map; else delete q.map; }
      if (agendas.length && headText() !== plain(agendas[0].title)) for (const q of agendas) q.title = headText();
      close(); changed(); drawAll();
    };
    modal((close) => [
      h('h2', icon('outline'), ' Gliederung'),
      h('p.muted', { style: { margin: '-4px 0 14px' } }, 'Steht beim Präsentieren unten links.' + (pools ? ` Die Folien beziehen sich auf die Stufe ${lvName(lv)}.` : '')),
      box,
      agendas.length ? null : h('label.toggle-row', { 'data-tour': 'outline.slide' }, h('span', 'Gliederungsfolie einfügen'), switchEl(addSlide, (v) => { addSlide = v; headRow.hidden = lookRow.hidden = !v; })),
      headRow, lookRow,
      h('div.insp-actions', h('button.btn', { type: 'button', onclick: close }, 'Abbrechen'), h('button.btn.primary', { 'data-tour': 'outline.apply', type: 'button', onclick: () => apply(close) }, 'Übernehmen')),
    ], { wide: true, tour: noTour ? null : 'outline' });
  }
  // ---- Quellen: Bildnachweise der Folien (automatisch) und eigene Einträge; gezeigt nur auf der Quellenfolie
  const MAX_SOURCES = 60;
  function sourcesDialog() {
    const L = Q(), images = imageSources(L).map((x, i) => ({ n: i + 1, ...x }));
    const rows = (survey.sources || []).map((s) => ({ ...s }));
    const slides = L.filter((q) => isSources(q) && !q.srcPart); // Folgefolien verwaltet pageSources
    let on = !!slides.length;
    // Fotos ohne Nachweis nennen (gezeichnete Grafiken und eigene Bilder brauchen keinen)
    const photo = (x) => x && !/\.svg$/.test(x);
    const bare = [...new Set(L.map((q, i) => ((photo(q.image) && !q.credit) || (q.optionImages || []).some((x, k) => photo(x) && !(q.optionCredits ? q.optionCredits[k]?.credit || (!q.image && q.credit) : q.credit)) || (photo(q.image2) && !q.credit2) || (photo(q.bg) && !q.bgCredit) ? slideNo(L, i) : '')).filter(Boolean))];
    const box = h('div.src-rows', { 'data-tour': 'sources.own' });
    const headIn = h('input.input', { value: slides.length ? plain(slides[0].title) : 'Quellen', maxlength: 100, placeholder: 'Quellen', 'aria-label': 'Überschrift der Quellenfolie' });
    const headRow = h('label.field.ol-slide-head', { hidden: !on }, h('span', 'Überschrift der Quellenfolie'), headIn);
    const link = (r) => { const u = (r.url || '').trim(); return u && !/^[a-z]+:/i.test(u) && /^[^\s/]+\.[a-z]{2,}/i.test(u) ? 'https://' + u : u; };
    const problem = (r) => (link(r) && !/^https?:\/\/[^\s<>"]+$/i.test(link(r)) ? 'Bitte eine Adresse mit https:// eingeben.' : '');
    const draw = (focus) => {
      box.replaceChildren(...rows.map((r, i) => {
        r.err = h('small.ol-err', { role: 'alert' });
        const text = h('input.input', { value: r.text || '', maxlength: 400, placeholder: 'z. B. Autor: Titel, Verlag, Jahr', 'aria-label': `Text von Quelle ${i + 1}` });
        const url = h('input.input', { value: r.url || '', type: 'url', maxlength: 1000, placeholder: 'Link (optional)', 'aria-label': `Link von Quelle ${i + 1}` });
        text.addEventListener('input', () => { r.text = text.value; });
        url.addEventListener('input', () => { r.url = url.value; r.err.textContent = ''; });
        url.addEventListener('change', () => { r.err.textContent = problem(r); });
        return h('div.src-row', h('span.sr-n', String(images.length + i + 1)), text, url,
          h('button.btn.icon.ghost', { type: 'button', title: 'Quelle entfernen', 'aria-label': `Quelle ${i + 1} entfernen`, onclick: () => { rows.splice(i, 1); draw(); } }, icon('trash')), r.err);
      }), h('button.btn', { type: 'button', disabled: rows.length >= MAX_SOURCES, onclick: () => { rows.push({ text: '', url: '' }); draw(true); } }, icon('plus'), ' Quelle'));
      if (focus) { const t = box.querySelectorAll('.src-row'); t[t.length - 1].querySelector('input').focus(); }
    };
    draw();
    const apply = (close) => {
      const bad = rows.find(problem);
      if (bad) { bad.err.textContent = problem(bad); bad.err.scrollIntoView({ block: 'nearest' }); return; }
      survey.sources = rows.map((r) => ({ text: (r.text || '').trim(), url: link(r) })).filter((r) => r.text || r.url)
        .map((r) => ({ ...(r.text ? { text: r.text } : {}), ...(r.url ? { url: r.url } : {}) }));
      const cur = L[sel], title = headIn.value.trim() || 'Quellen';
      if (on) {
        for (const q of slides) if (plain(q.title) !== title) q.title = title;
        if (!slides.length) insertAt(L.length, [blankQuestion('content', { layout: 'sources', title })]);
      } else for (const q of slides) L.splice(L.indexOf(q), 1);
      if (!L.length) L.push(blankQuestion('content', { layout: 'title' }));
      fixDuring();
      sel = L.includes(cur) ? L.indexOf(cur) : Math.min(sel, L.length - 1);
      close(); changed(); drawAll();
    };
    modal((close) => [
      h('h2', icon('book'), ' Quellen'),
      h('p.muted', { style: { margin: '-4px 0 14px' } }, 'Bilder mit Bildnachweis stehen automatisch in der Liste. Ergänze Bücher, Artikel oder Webseiten.' + (pools ? ` Die Folien beziehen sich auf die Stufe ${lvName(lv)}.` : '')),
      h('div.src-imgs', { 'data-tour': 'sources.images' }, h('b', 'Bilder'),
        images.length ? sourcesList(images) : h('p.muted', 'Noch keine Bilder mit Bildnachweis. Den Nachweis trägst du direkt beim Bild ein.'),
        bare.length ? h('p.muted', `Ohne Bildnachweis: Folie ${bare.join(', ')}. Bei eigenen Bildern ist das in Ordnung.`) : null),
      h('b', 'Weitere Quellen'), box,
      h('label.toggle-row', { 'data-tour': 'sources.slide' }, h('span', 'Quellenfolie einblenden'), switchEl(on, (v) => { on = v; headRow.hidden = !v; })),
      headRow,
      h('div.insp-actions', h('button.btn', { type: 'button', onclick: close }, 'Abbrechen'), h('button.btn.primary', { 'data-tour': 'sources.apply', type: 'button', onclick: () => apply(close) }, 'Übernehmen')),
    ], { wide: true, tour: noTour ? null : 'sources' });
  }
  const MAX_SEC = 12;
  /** Neuer Abschnitt ab der gewählten Folie: reicht bis zum Ende des bisherigen Abschnitts (bzw. bis zum nächsten).
   *  Ist sie dort schon die erste, bekommt er nur diese Folie – der bisherige beginnt dann danach. */
  function addSecHere(title, color) {
    const L = Q(), [s, e] = blockRange(sel), own = secById(L[s].sec);
    const of = (i) => (secById((L[i] || {}).sec) || {}).id;
    const id0 = own && own.id;
    let end = e;
    if (!own || (s > 0 && of(s - 1) === id0)) while (end < L.length && of(end) === id0) end++;
    const n = { id: uid() + uid(), title, color };
    survey.outline = [...(survey.outline || []), n];
    for (let i = s; i < end; i++) L[i].sec = n.id;
    changed(); drawInspector();
  }
  function newSecPop(anchor) {
    if ((survey.outline || []).length >= MAX_SEC) { toast(`Höchstens ${MAX_SEC} Abschnitte.`, 'error'); return; }
    const s = { color: freeColor(survey.outline || []) };
    const inp = h('input.input', { maxlength: 60, placeholder: 'Titel, z. B. Grundrechenarten', 'aria-label': 'Titel des neuen Abschnitts' });
    const form = h('form.menu-pop.sec-pop', { onsubmit: (e) => { e.preventDefault(); const t = inp.value.trim(); if (!t) { inp.focus(); return; } form._close(); addSecHere(t, s.color); } },
      h('b', `Neuer Abschnitt ab Folie ${slideNo(Q(), blockRange(sel)[0])}`), inp);
    const dots = h('div.sec-dots', { role: 'radiogroup', 'aria-label': 'Farbe' });
    const drawDots = () => dots.replaceChildren(...colorDots(s.color, (k) => { s.color = k; drawDots(); dots.querySelector('.on').focus(); }));
    drawDots();
    form.append(dots, h('button.btn.primary', { type: 'submit' }, 'Anlegen'));
    popLeft(anchor, form); inp.focus();
  }
  /** Zeile im Inspektor: zu welchem Abschnitt gehört die Folie – wechseln, neu anlegen, Gliederung öffnen */
  function secLine() {
    const L = Q(), [s, e] = blockRange(sel), own = secById(L[s].sec);
    const b = h('button.btn.sec-pick', { type: 'button', 'aria-haspopup': 'menu', title: own ? 'Abschnitt ändern oder neuen beginnen' : 'Hier einen Abschnitt der Gliederung beginnen' },
      own ? [h('i.sec-dot', { style: secColor(own) }), h('span', ...inlineNodes(own.title)), h('span.type-pick-caret', { 'aria-hidden': 'true' }, icon('down'))] : [icon('outline'), h('span', (survey.outline || []).length ? 'Kein Abschnitt' : [icon('plus'), ' Abschnitt']), ...((survey.outline || []).length ? [h('span.type-pick-caret', { 'aria-hidden': 'true' }, icon('down'))] : [])]);
    b.onclick = () => {
      if (!(survey.outline || []).length) { newSecPop(b); return; }
      // wechseln nur in angrenzende (oder noch leere) Abschnitte, damit jeder Abschnitt am Stück bleibt
      const prev = s > 0 ? secById(L[s - 1].sec) : null, next = secById((L[e] || {}).sec);
      const inside = own && prev === own && next === own;
      const opts = inside ? [] : sectionList(survey.outline, L).filter((x) => x !== own && (x === prev || x === next || !L.some((q) => q.sec === x.id)));
      const put = (x) => { for (let i = s; i < e; i++) if (x) L[i].sec = x.id; else delete L[i].sec; changed(); drawInspector(); };
      menuAt(b, [
        ...opts.map((x) => [h('i.sec-dot', { style: secColor(x) }), plain(x.title), () => put(x)]),
        own && !inside ? [icon('close'), 'Kein Abschnitt', () => put(null)] : undefined,
        opts.length || (own && !inside) ? null : undefined,
        [icon('plus'), 'Neuer Abschnitt ab hier', () => newSecPop(b)],
        [icon('outline'), 'Ganze Gliederung …', outlineDialog],
      ].filter((x) => x !== undefined));
    };
    return h('div.sec-line', { 'data-tour': 'ed.section' }, h('span', 'Abschnitt'), b);
  }
  /** Themen direkt an der Gliederungsfolie bearbeiten */
  function agendaEdit() {
    const secs = sectionList(survey.outline, Q());
    const box = h('div.ag-edit', secs.map((s, i) => {
      const inp = h('input.input', { value: s.title, maxlength: 60, 'aria-label': `Thema ${i + 1}` });
      inp.addEventListener('input', () => { if (inp.value.trim()) { s.title = inp.value.trim(); changed({ typing: true, list: false }); } });
      inp.addEventListener('change', () => { inp.value = s.title; drawList(); });
      return h('div.ag-row', colorBtn(s, `Thema ${i + 1}`, () => changed()), inp,
        Q().some((q) => q.sec === s.id) ? null : h('small.muted', 'noch ohne Folien'));
    }));
    const add = h('button.btn', { type: 'button', disabled: secs.length >= MAX_SEC, onclick: () => {
      survey.outline = [...(survey.outline || []), { id: uid() + uid(), title: 'Neuer Abschnitt', color: freeColor(survey.outline || []) }];
      changed(); drawInspector();
      const last = [...insp.querySelectorAll('.ag-row .input')].pop(); if (last) { last.focus(); last.select(); }
    } }, icon('plus'), ' Abschnitt');
    return h('div.field', h('span', 'Themen'), box, h('div.ag-btns', add, secs.length ? h('button.btn.ghost', { type: 'button', onclick: outlineDialog }, icon('outline'), ' Folien zuordnen') : null));
  }
  /** Material der Präsentation (für diese Folie gewählt) */
  const matsOf = (q) => (q.material || []).map((mid) => (survey.materials || []).find((x) => x.id === mid)).filter(Boolean);
  /**
   * Material zur Präsentation: Sammlung von PDFs, Dokumenten und Links.
   * Beim Präsentieren mit einem Klick an alle teilbar (Werkzeuge ▸ Material oder Symbol auf der Folie).
   */
  function materialDialog() {
    if (!survey.materials) survey.materials = [];
    let canFile = filesOn();
    let kind = canFile ? store.get('ms:matKind', 'file') : 'link', file = null, busy = false, editing = null;
    const urlIn = h('input.input', { type: 'url', placeholder: 'https://…', 'aria-label': 'Link', autocomplete: 'off' });
    const titleIn = h('input.input', { maxlength: 100, placeholder: 'optional – sonst Seite bzw. Dateiname', 'aria-label': 'Titel' });
    const fileIn = h('input', { type: 'file', accept: HO_ACCEPT, hidden: true });
    const rightsIn = h('input', { type: 'checkbox' });
    const rights = h('label.ho-rights', rightsIn, h('span', 'Ich besitze die Rechte an dieser Datei und darf sie mit den Teilnehmenden teilen (z. B. selbst erstellt, freie Lizenz oder Nutzung ‹im Unterricht› erlaubt).'));
    const drop = h('button.ho-drop', { type: 'button', onclick: () => fileIn.click() });
    const addBtn = h('button.btn.primary', { type: 'button' }, icon('plus'), ' Zur Liste');
    const listBox = h('div.mat-box', { 'data-tour': 'mat.list' });
    const form = h('div.mat-form', { 'data-tour': 'mat.form' });
    const setFile = (f) => {
      if (f && f.size > 15 * 1024 * 1024) { toast('Die Datei ist zu groß (höchstens 15 MB).', 'error'); f = null; }
      file = f || null;
      drop.classList.toggle('has', !!file);
      drop.replaceChildren(icon('file'), file ? h('span', h('b', file.name), h('small', fmtSize(file.size) + ' · ändern'))
        : h('span', h('b', 'Datei wählen oder hierher ziehen'), h('small', 'PDF, Word, Excel, PowerPoint, Bilder … bis 15 MB')));
    };
    fileIn.addEventListener('change', () => setFile(fileIn.files[0]));
    rightsIn.addEventListener('change', () => rights.classList.remove('need'));
    drop.addEventListener('dragover', (e) => { e.preventDefault(); drop.classList.add('over'); });
    drop.addEventListener('dragleave', () => drop.classList.remove('over'));
    drop.addEventListener('drop', (e) => { e.preventDefault(); drop.classList.remove('over'); setFile(e.dataTransfer.files[0]); });
    setFile(null);
    const usedOn = (x) => fullQ().filter((q) => (q.material || []).includes(x.id)).length;
    const touch = () => { changed(); drawInspector(); drawPreview(); renderList(); };
    function renderList() {
      const ms = survey.materials;
      let focusIn = null;
      const rows = ms.map((x, i) => {
        if (editing === x.id) {
          const inp = h('input.input', { value: x.title, maxlength: 100, 'aria-label': 'Titel' });
          const ok = () => { const t = inp.value.trim(); if (t) x.title = t; editing = null; touch(); };
          inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); ok(); } if (e.key === 'Escape') { e.stopPropagation(); editing = null; renderList(); } });
          focusIn = inp;
          return h('div.mat-row.editing', matTile(x), h('div.mat-main', inp), h('div.mat-acts',
            h('button.btn.icon.ghost', { type: 'button', title: 'Übernehmen', 'aria-label': 'Übernehmen', onclick: ok }, icon('check'))));
        }
        const n = usedOn(x);
        return matRow(x, {
          note: n ? `auf ${n} Folie${n > 1 ? 'n' : ''}` : null, locked: x.kind === 'file' && !canFile,
          actions: [
            h('button.btn.icon.ghost', { type: 'button', title: 'Nach oben', 'aria-label': 'Nach oben', disabled: !i, onclick: () => { ms.splice(i - 1, 0, ms.splice(i, 1)[0]); touch(); } }, icon('up')),
            h('button.btn.icon.ghost', { type: 'button', title: 'Umbenennen', 'aria-label': `${x.title} umbenennen`, onclick: () => { editing = x.id; renderList(); } }, icon('edit')),
            h('button.btn.icon.ghost.mat-del', { type: 'button', title: n ? `Entfernen – auch von ${n} Folie${n > 1 ? 'n' : ''}` : 'Entfernen', 'aria-label': `${x.title} entfernen`, onclick: () => {
              ms.splice(i, 1);
              for (const q of fullQ()) if (q.material) { q.material = q.material.filter((y) => y !== x.id); if (!q.material.length) delete q.material; }
              touch();
            } }, icon('close')),
          ],
        });
      });
      listBox.replaceChildren(
        h('div.mat-head', h('b', 'Material zur Präsentation'), h('span.mat-count', String(ms.length))),
        ms.length ? h('div.mat-list', rows) : h('div.mat-empty', h('span.mat-empty-ic', icon('file')), h('b', 'Noch kein Material'),
          h('small', 'Arbeitsblätter, PDFs, Präsentationen oder Links – beim Präsentieren teilst du sie mit einem Klick.')));
      if (focusIn) { focusIn.focus(); focusIn.select(); }
    }
    function drawForm() {
      if (canFile) store.set('ms:matKind', kind);
      form.replaceChildren(
        h('div.mat-form-h', h('b', canFile ? 'Hinzufügen' : 'Link hinzufügen'),
          canFile ? h('div.seg.ho-seg', { role: 'group' }, [['file', icon('file'), ' Datei'], ['link', icon('link'), ' Link']].map(([k, ic, l]) => h('button' + (kind === k ? '.on' : ''), { type: 'button', onclick: () => { kind = k; drawForm(); } }, ic, l))) : null),
        canFile ? null : filesOffNote(),
        kind === 'link' ? h('label.field', h('span', 'Link'), urlIn) : h('div.field', drop, fileIn),
        kind === 'file' ? rights : null,
        h('div.mat-form-row', h('label.field', h('span', 'Titel'), titleIn), addBtn));
    }
    const readData = (f) => new Promise((ok, bad) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = () => bad(new Error('Datei konnte nicht gelesen werden.')); r.readAsDataURL(f); });
    const add = async () => {
      if (busy) return;
      if (survey.materials.length >= 30) { toast('Höchstens 30 Materialien je Präsentation.', 'error'); return; }
      const title = titleIn.value.trim();
      if (kind === 'link') {
        let u = urlIn.value.trim();
        if (!u) { toast('Bitte einen Link eingeben', 'error'); urlIn.focus(); return; }
        if (!/^[a-z]+:/i.test(u)) u = 'https://' + u;
        let url; try { url = new URL(u); } catch { url = null; }
        if (!url || !/^https?:$/.test(url.protocol)) { toast('Das ist kein gültiger Link.', 'error'); urlIn.focus(); return; }
        survey.materials.push({ id: (uid() + uid()).slice(0, 12), kind: 'link', title: title || url.hostname.replace(/^www\./, ''), url: url.href });
        urlIn.value = ''; titleIn.value = '';
        touch(); urlIn.focus();
        return;
      }
      if (!file) { toast('Bitte eine Datei wählen', 'error'); return; }
      if (!rightsIn.checked) { toast('Bitte bestätigen, dass du die Rechte an der Datei besitzt.', 'error'); rights.classList.add('need'); rightsIn.focus(); return; }
      busy = true; addBtn.disabled = true; addBtn.replaceChildren(icon('hourglass'), ' Lädt hoch …');
      try {
        const r = await api('/api/material', { body: { name: file.name, data: await readData(file), rights: true } });
        survey.materials.push({ id: (uid() + uid()).slice(0, 12), kind: 'file', title: title || r.title, file: r.file, name: r.name, ext: r.ext, size: r.size });
        titleIn.value = ''; setFile(null); fileIn.value = ''; rightsIn.checked = false;
        touch();
        if (!pupil) setTimeout(drawStore, 1200); // nach dem Speichern zählt die Datei
      } catch (e) { toast(e.message, 'error'); }
      busy = false; addBtn.disabled = false; addBtn.replaceChildren(icon('plus'), ' Zur Liste');
    };
    addBtn.onclick = add;
    [urlIn, titleIn].forEach((el) => el.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); add(); } }));
    // eigener Speicher (Kontingent der Schule): nach jedem Hochladen neu
    const storeLine = h('small.mat-store', { 'data-tour': 'mat.store' });
    const drawStore = () => api('/api/me').then((me) => {
      if (user && me.files != null) user.files = me.files;
      if (me.files != null && me.files !== canFile) { canFile = me.files; if (!canFile) kind = 'link'; drawForm(); renderList(); } // Admin hat es inzwischen geändert
      const sg = me.storage; if (!sg) return;
      const p = sg.quota ? Math.min(1, sg.used / sg.quota) : 0;
      storeLine.className = 'mat-store' + (p >= 1 ? ' full' : p >= 0.9 ? ' high' : '');
      storeLine.replaceChildren(h('span.mat-store-bar', h('i', { style: { width: (sg.quota ? Math.max(sg.used ? 2 : 0, p * 100) : 0) + '%' } })),
        `Dein Speicher: ${fmtBytes(sg.used)}${sg.quota ? ` von ${fmtBytes(sg.quota)}` : ''}`);
    }).catch(() => {});
    if (!pupil) drawStore();
    renderList(); drawForm();
    modal((close) => [
      h('h2', icon('file'), ' Material'),
      h('p.muted', { style: { margin: '-4px 0 14px' } }, 'Sammlung zu dieser Präsentation. Beim Präsentieren teilst du jedes Material mit einem Klick (Werkzeuge ▸ Material) – oder du legst es auf eine Folie, dann steht dort ein Teilen-Symbol bereit.'),
      listBox,
      form,
      h('div.insp-actions', storeLine, h('button.btn', { onclick: close }, 'Fertig')),
    ], { wide: true, tour: noTour ? null : 'material' });
  }
  function drawList() {
    const secs = sectionList(survey.outline, Q());
    // Kopfleiste über der Liste (außerhalb der Scroll-Fläche): Optionen der Präsentation als Symbol-Knöpfe
    // (am Handy liegt die Liste quer – dort bleiben die Knöpfe unten in der Liste)
    const tool = (tour, ic, label, fn, n) => h('button.btn.icon.ghost', { 'data-tour': tour, type: 'button', title: label, 'aria-label': n ? `${label} (${n})` : label, onclick: fn },
      icon(ic), n ? h('span.mat-count', String(n)) : null);
    const tools = () => [
      tool('ed.pdf', 'file', 'Folien aus PDF oder Bildern übernehmen', importSlidesDialog),
      tool('ed.outline', 'outline', 'Gliederung bearbeiten', outlineDialog, secs.length),
      tool('ed.sources', 'book', 'Quellen verwalten', sourcesDialog, imageSources(Q()).length + (survey.sources || []).length),
      tool('ed.material', 'paperclip', 'Material zur Präsentation verwalten', materialDialog, (survey.materials || []).length)
    ];
    // „+“ steht auch oben: In langen Listen muss niemand bis zum Ende scrollen
    listHead.replaceChildren(h('button.btn.icon.primary.ed-plus', { type: 'button', 'data-tour': 'ed.add', onclick: () => addDialog(), title: 'Folie hinzufügen (Strg+M)', 'aria-label': 'Folie hinzufügen' }, icon('plus')), ...tools());
    list.replaceChildren(...withSecHeads(Q(), secs, listItem, outlineDialog),
      h('div.ed-add',
        h('button.btn.primary', { type: 'button', 'data-tour': 'ed.add', onclick: () => addDialog(), title: 'Folie hinzufügen (Strg+M)', 'aria-label': 'Folie hinzufügen' }, icon('plus'), h('span', 'Hinzufügen')),
        ...tools()));
    drawWho();
    drawLevels();
  }
  function scheduleThumb() {
    clearTimeout(thumbTimer);
    thumbTimer = setTimeout(() => {
      const el = list.querySelectorAll('.ed-item')[sel];
      const q = Q()[sel];
      if (el && q) { el.replaceWith(listItem(q, sel)); drawWho(); }
    }, 350);
  }
  // Ziehen zum Umsortieren (Maus und Finger)
  list.addEventListener('pointerdown', (e) => {
    const item = e.target.closest('.ed-item');
    if (!item || e.button > 0) return;
    const from = Number(item.dataset.i);
    const horiz = getComputedStyle(list).gridAutoFlow.includes('column');
    if (horiz && e.pointerType === 'touch') return; // auf dem Handy wischt man die Leiste – Sortieren dort per ↑↓
    const start = horiz ? e.clientX : e.clientY;
    let dragging = false, target = null;
    const items = () => [...list.querySelectorAll('.ed-item')];
    const onMove = (ev) => {
      const pos = horiz ? ev.clientX : ev.clientY;
      if (!dragging) { if (Math.abs(pos - start) < 8) return; dragging = true; item.classList.add('dragging'); }
      ev.preventDefault();
      items().forEach((x) => x.classList.remove('drop-before', 'drop-after'));
      target = null;
      for (const x of items()) {
        const r = x.getBoundingClientRect();
        if (pos < (horiz ? r.left + r.width / 2 : r.top + r.height / 2)) { target = Number(x.dataset.i); x.classList.add('drop-before'); break; }
      }
      if (target == null) { target = Q().length; const last = items().pop(); if (last) last.classList.add('drop-after'); }
      const lr = list.getBoundingClientRect();
      if (!horiz) { if (ev.clientY < lr.top + 40) list.scrollTop -= 12; if (ev.clientY > lr.bottom - 40) list.scrollTop += 12; }
    };
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      if (!dragging) return;
      item._dragged = true;
      setTimeout(() => { item._dragged = false; }, 0);
      item.classList.remove('dragging');
      items().forEach((x) => x.classList.remove('drop-before', 'drop-after'));
      if (target != null) { sel = from; moveBlock(from, target); }
    };
    window.addEventListener('pointermove', onMove, { passive: false });
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  });

  // ---- Vorschau
  let pvTimer = null;
  let refreshAnimations = null;
  const textModes = new Map(); // Folie → 'text' | 'list' (gewählte Eingabe, solange der Editor offen ist)
  const subOff = new Map(); // Titelfolie → ausgeblendeter Text ('' = noch keiner), solange der Editor offen ist
  function schedulePreview() { clearTimeout(pvTimer); pvTimer = setTimeout(drawPreview, 150); }
  // ---- Video im Editor: Player bleibt beim Tippen bestehen (iframes laden beim Umhängen neu)
  let edVid = null, edVidKey = '', edVidFrame = null, edVidTools = null;
  const edVidTick = setInterval(() => {
    if (!edVid || !edVidTools || !edVidTools.isConnected) return;
    const t = edVid.now();
    const lbl = edVidTools.querySelector('.vt-now'); if (lbl) lbl.textContent = fmtTime(t);
    const btn = edVidTools.querySelector('.vt-add'); if (btn) btn.replaceChildren(icon('plus'), ` Frage bei ${fmtTime(t)}`);
    const btn2 = edVidTools.querySelector('.vt-add2'); if (btn2) btn2.replaceChildren(icon('slide'), ` Folie bei ${fmtTime(t)}`);
    const head = edVidTools.querySelector('.vt-head'); const dur = edVid.duration;
    if (head && dur) head.style.left = `${Math.min(100, (t / dur) * 100)}%`;
  }, 250);
  function destroyEdVid() { if (edVid) edVid.destroy(); edVid = null; edVidKey = ''; edVidFrame = null; }
  cleanup.push(() => { clearInterval(edVidTick); destroyEdVid(); });
  function videoTools(v) {
    const q = Q()[v];
    const stops = videoStops(Q(), v);
    const dur = edVid ? edVid.duration : 0;
    const track = h('div.vt-track', h('i.vt-head'), ...stops.map((s) => h('button.vt-mark' + (s.index === sel ? '.on' : ''), {
      type: 'button', title: `${fmtTime(s.at)} · ${plain(s.q.title) || qInfo(s.q).label}`,
      style: { left: dur ? `${Math.min(100, (s.at / dur) * 100)}%` : '0%' }, onclick: () => select(s.index),
    })));
    track.addEventListener('click', (e) => {
      if (e.target !== track || !edVid || !edVid.duration) return;
      const r = track.getBoundingClientRect();
      edVid.seek(((e.clientX - r.left) / r.width) * edVid.duration);
    });
    return h('div.vid-tools', { 'data-tour': 'vid.tools' },
      h('div.vt-row',
        h('span.vt-now', fmtTime(edVid ? edVid.now() : q.start || 0)),
        h('button.btn.vt-pp', { type: 'button', onclick: () => edVid && edVid.toggle(), title: 'Abspielen/Pause', 'aria-label': 'Abspielen/Pause' }, icon('play')),
        h('button.btn.primary.vt-add', { type: 'button', onclick: () => addStopHere(v, 'quiz') }, icon('plus'), ' Frage hier'),
        h('button.btn.vt-add2', { type: 'button', onclick: () => addStopHere(v, 'content') }, icon('slide'), ' Folie hier')),
      dur ? track : null,
      stops.length ? h('div.vt-stops', stops.map((s) => h('button.vt-stop' + (s.index === sel ? '.on' : ''), { type: 'button', onclick: () => select(s.index) },
        h('b', fmtTime(s.at)), ...(plain(s.q.title).trim() ? inlineNodes(s.q.title) : [kindIcon(s.q), ' ', qInfo(s.q).label])))) : null);
  }
  function drawPreview() {
    const q = Q()[sel];
    if (!q) { pvDeck.hide(); pvLayout(null, []); return; }
    // Presenter = Beamer/Bühne, Tablet = Ansicht der Teilnehmenden auf einem Tablet quer, Smartphone = auf dem Handy
    const barKey = [pvMode, slideNo(Q(), sel), slideCount(Q())].join();
    if (barKey !== pvBarKey) { pvBarKey = barKey; pvBar = h('div.pv-bar', { 'data-tour': 'ed.device' }, seg([['beamer', [icon('monitor'), ' Presenter']], ['tablet', [icon('tablet'), ' Tablet']], ['phone', [icon('phone'), ' Smartphone']]], pvMode, (m) => { pvMode = m; store.set('ms:pvMode', m); drawPreview(); }), h('span.pv-side', talk?.slideBtn, h('span.kbd-hint', `${slideNo(Q(), sel)} / ${slideCount(Q())}`))); }
    const bar = pvBar;
    notesBox.replaceChildren(q.notes ? h('div.pv-notes', h('b', icon('notes'), ' Notizen'), q.notes) : '');
    // Video oder Haltepunkt-Frage: Video bleibt sichtbar (bei einer Frage an der Stelle ihres Stopps)
    const vIdx = q.type === 'video' ? sel : videoOf(Q(), sel);
    const vq = vIdx >= 0 ? Q()[vIdx] : null;
    if (vq && vq.video && pvMode === 'beamer') {
      const key = `${vq.id}:${vq.video}:${vq.start}`;
      const questionFrame = q.type !== 'video' ? h('div.pv-frame.pv-small', miniStage(q, { theme: survey.theme, design: survey.design, placeholder: true })) : null;
      if (key !== edVidKey || !edVidFrame || !edVidFrame.isConnected) {
        destroyEdVid();
        edVid = videoPlayer(vq.video, { start: q.at != null ? q.at : vq.start || 0 });
        edVidKey = key;
        edVidSeekFor = q.id;
        edVidFrame = h('div.pv-frame.pv-video', edVid.el);
        edVid.on(() => { if (edVidTools && edVidTools.isConnected && edVid.duration && !edVidTools.querySelector('.vt-track')) { const f = videoTools(vIdx); edVidTools.replaceWith(f); edVidTools = f; } });
        edVidTools = videoTools(vIdx);
        pvDeck.hide();
        pvLayout(null, [bar], [edVidFrame, edVidTools, questionFrame]);
      } else {
        // gleiches Video: Player nicht anfassen (würde neu laden), nur Leiste, Werkzeuge und Frage erneuern
        if (edVidSeekFor !== q.id) { edVidSeekFor = q.id; if (q.at != null) { edVid.seek(q.at); edVid.pause(); } }
        const fresh = videoTools(vIdx);
        pvLayout(edVidFrame, [bar], [fresh, questionFrame]);
        edVidTools = fresh;
      }
      return;
    }
    destroyEdVid();
    edVidTools = null;
    const stopNote = q.at != null && vIdx >= 0 ? h('div.pv-notes', icon('timer'), q.type === 'content' ? ` Das Video stoppt bei ${fmtTime(q.at)} und zeigt diese Folie.` : ` Das Video stoppt bei ${fmtTime(q.at)} und zeigt diese Frage.`) : null;
    refreshAnimations?.();
    if (pvMode !== 'beamer') {
      // Tablet/Smartphone: die echte Teilnehmer-Seite im Design der Präsentation – Rahmen bleibt stehen, nur der Stand wechselt
      pvLayout(null, [bar], [stopNote]);
      pvDeck.device(pvMode, studentPreviewState(Q(), sel, survey, pvMode === 'tablet'));
      return;
    }
    const pvStage = staticStage(q, { theme: survey.theme, design: survey.design, placeholder: true });
    if (q.hostTimer) pvStage.append(presetTimerBadge(q.hostTimer)); // Timer oben rechts, wie beim Präsentieren
    { const md = matDock(matsOf(q), { locked: (x) => x.kind === 'file' && !filesOn() }); if (md) pvStage.append(md); } // Teilen-Symbole, wie beim Präsentieren
    syncSecBadge(pvStage, pvStage.querySelector('.st-inner'), q, sectionList(survey.outline, Q())); // Abschnitt unten links
    const frame = h('div.pv-frame', pvStage);
    pvLayout(null, [bar], [stopNote]);
    pvDeck.stage(frame);
  }
  let edVidSeekFor = null;

  // ---- Inspektor
  let pasteTarget = null;
  const onPaste = (e) => {
    if (!pasteTarget || $('.modal-bg')) return;
    const f = [...(e.clipboardData ? e.clipboardData.files : [])].find((x) => x.type.startsWith('image/'));
    if (f) { e.preventDefault(); pasteTarget(f); }
  };
  document.addEventListener('paste', onPaste);
  cleanup.push(() => document.removeEventListener('paste', onPaste));

  /** Bildnachweis mit Links: 🔗 fügt [Linktext](Adresse) ein – angezeigt wird nur der Linktext.
   *  Markierten Text überschreiben mit einer eingefügten Adresse macht ihn ebenfalls zum Link. */
  function creditField(q, creditKey, placeholder, label = 'Bildnachweis', max = 3000, onSave = null) {
    const isUrl = (v) => /^https?:\/\/\S+$/.test(v);
    const input = h('input.input.img-credit', { value: q[creditKey] || '', maxlength: max, placeholder, 'aria-label': label });
    const save = () => { const v = input.value.trim(); if (v) q[creditKey] = v; else delete q[creditKey]; onSave?.(); changed({ typing: true, list: false }); };
    const insert = (label, url) => {
      const a = input.selectionStart ?? input.value.length, b = input.selectionEnd ?? a;
      const md = `[${label.replace(/[[\]]/g, '')}](${url})`;
      input.setRangeText(md, a, b, 'end');
      save();
      input.focus();
    };
    input.addEventListener('input', save);
    input.addEventListener('paste', (e) => {
      const url = (e.clipboardData.getData('text') || '').trim();
      const a = input.selectionStart, b = input.selectionEnd;
      if (!isUrl(url) || a == null || a === b) return;
      e.preventDefault();
      insert(input.value.slice(a, b), url);
    });
    const text = h('input.input', { placeholder: 'Linktext, z. B. Wikimedia Commons', 'aria-label': 'Linktext' });
    const url = h('input.input', { type: 'url', placeholder: 'Adresse: https://…', 'aria-label': 'Adresse des Links' });
    const add = () => {
      const u = url.value.trim();
      if (!isUrl(u)) { toast('Bitte eine Adresse mit https:// eingeben.', 'error'); url.focus(); return; }
      let t = text.value.trim();
      if (!t) { try { t = new URL(u).hostname.replace(/^www\./, ''); } catch { t = u; } }
      row.hidden = true;
      insert(t, u);
    };
    const enter = (e) => { if (e.key === 'Enter') { e.preventDefault(); add(); } else if (e.key === 'Escape') { row.hidden = true; input.focus(); } };
    text.addEventListener('keydown', enter);
    url.addEventListener('keydown', enter);
    const row = h('div.credit-link-row', { hidden: true }, text, url, h('button.btn.primary', { type: 'button', onclick: add }, 'Einfügen'));
    const btn = h('button.btn.icon.credit-link-btn', { type: 'button', title: 'Link einfügen – angezeigt wird nur der Linktext', 'aria-label': 'Link einfügen',
      onmousedown: (e) => e.preventDefault(), // Markierung im Feld bleibt erhalten
      onclick: () => {
        if (!row.hidden) { row.hidden = true; return; }
        const a = input.selectionStart, b = input.selectionEnd;
        text.value = a != null && b > a ? input.value.slice(a, b) : '';
        url.value = '';
        row.hidden = false;
        (text.value ? url : text).focus();
        // Markierung merken: beim Einfügen wird sie ersetzt
        input.setSelectionRange(a ?? input.value.length, b ?? input.value.length);
      } }, icon('link'));
    return h('div.credit-field', h('div.credit-line', input, btn), row);
  }

  /** Titel (mit Link zur Fundstelle) eines Bilds: fett neben dem Nachweis (beim Quiz erst mit der Auflösung) und auf der Quellenfolie */
  const creditTitleField = (q, creditKey, placeholder = isScored(q) ? 'Titel des Bilds (erst mit der Lösung sichtbar)' : 'Titel des Bilds (optional)') => creditField(q, creditKey + 'Title', placeholder, 'Titel des Bilds', creditKey === 'credit' ? 6000 : 1200);

  /** Bildfeld: key = 'image' (Bild der Folie/Frage) oder 'bg' (Hintergrundbild); onSet nach dem Setzen/Entfernen */
  function imageEditor(q, { key = 'image', creditKey = 'credit', paste = true, drop = [icon('image'), ' Bild ablegen, wählen oder Strg+V'], onSet } = {}) {
    const box = h('div.img-edit');
    const set = () => {
      // Bild und Darstellung gemeinsam in den Rückgängig-Verlauf übernehmen.
      if (key === 'bg' && !q.bg) { delete q.bgStyle; delete q.bgOverlay; }
      changed({ list: false });
      draw();
      if (onSet) onSet();
    };
    function draw(err = '') {
      if (paste) pasteTarget = null;
      const duty = () => h('p.muted.img-duty', icon('balance'), ' Du bist für die Rechte an diesem Bild verantwortlich.');
      if (q[key]) {
        const why = (survey.blockedImages || {})[q[key]];
        box.replaceChildren(why ? h('p.adm-warn', icon('ban'), ` Dieses Bild wurde von der Administration gesperrt. Grund: ${why}`) : '', h('div.img-prev-wrap', h('img.img-prev', { src: mediaUrl(q[key]), alt: '' }),
          h('button.btn.icon.img-x', { type: 'button', title: 'Bild entfernen', 'aria-label': 'Bild entfernen', onclick: () => { delete q[key]; delete q[creditKey]; delete q[creditKey + 'Title']; set(); } }, icon('close'))),
          creditField(q, creditKey, 'Bildnachweis (optional), z. B. Urheber · Lizenz', undefined, creditKey === 'credit' ? 3000 : 800), creditTitleField(q, creditKey), duty());
        return;
      }
      const file = h('input', { type: 'file', accept: 'image/png,image/jpeg,image/webp,image/gif', hidden: true });
      const zone = h('div.drop-zone.img-drop', { tabindex: 0, role: 'button', 'aria-label': 'Bild hinzufügen' }, drop);
      const camera = h('input', { type: 'file', accept: 'image/*', capture: 'environment', hidden: true });
      const url = h('input.input', { type: 'url', placeholder: 'oder Bild-Link https://…', 'aria-label': 'Link zu einem Bild', inputmode: 'url', hidden: !!window.LocalWork });
      async function upload(payload) {
        zone.classList.add('busy'); zone.replaceChildren(icon('hourglass'), ' …');
        try {
          let r = await uploadImage(payload);
          const { credit: by, creditTitle: name } = r; // Bild aus Wikimedia Commons: Nachweis gleich mit eintragen
          if (payload.url && r.size > 1.5 * 1024 * 1024 && !/\.gif$/.test(r.id)) {
            try { const blob = await (await fetch(mediaUrl(r.id))).blob(); r = await api('/api/media', { body: { data: await prepareImage(new File([blob], r.id, { type: blob.type })) } }); } catch { /* Original behalten */ }
          }
          q[key] = r.id;
          if (by && !q[creditKey]) { q[creditKey] = by; q[creditKey + 'Title'] = name; }
          set();
        } catch (e) { draw(e.message); }
      }
      const fromFile = async (f) => { try { await upload({ data: await prepareImage(f) }); } catch (e) { draw(e.message); } };
      if (paste) pasteTarget = fromFile;
      file.addEventListener('change', () => file.files[0] && fromFile(file.files[0]));
      camera.addEventListener('change', () => camera.files[0] && fromFile(camera.files[0]));
      zone.addEventListener('click', () => file.click());
      zone.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); file.click(); } });
      zone.addEventListener('dragover', (e) => { e.preventDefault(); zone.classList.add('over'); });
      zone.addEventListener('dragleave', () => zone.classList.remove('over'));
      zone.addEventListener('drop', (e) => {
        e.preventDefault(); zone.classList.remove('over');
        const f = e.dataTransfer.files[0];
        if (f) return fromFile(f);
        const link = e.dataTransfer.getData('text/uri-list') || e.dataTransfer.getData('text/plain');
        if (link && /^https?:\/\//.test(link.trim())) upload({ url: link.trim() });
      });
      url.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); if (url.value.trim()) upload({ url: url.value.trim() }); } });
      url.addEventListener('change', () => { if (url.value.trim()) upload({ url: url.value.trim() }); });
      box.replaceChildren(zone, file, url, err ? h('div.error-msg', err) : '', duty(), imgRightsNote());
      if (IN_APP || 'capture' in camera) zone.after(camera,
        h('button.btn.block', { type: 'button', onclick: () => camera.click() }, icon('camera'), 'Foto aufnehmen'));
    }
    draw();
    return box;
  }

  /** Fehlvorstellungen der Präsentation: Sammlung und alle aus den Fragen, je mit der Zahl der Fragen dazu */
  const SLIP_MAX = 160;
  const slipQs = () => fullQ().filter((x) => x.misconceptions);
  const slipList = () => [...new Set([...(survey.misconceptions || []).map((x) => x.text), ...slipQs().flatMap((x) => x.misconceptions)])].filter(Boolean)
    .map((text) => ({ text, source: (survey.misconceptions || []).find((x) => x.text === text)?.source || '', n: slipQs().filter((x) => isScored(x) && x.misconceptions.includes(text)).length }));
  /** Eingabe in einer Frage abgeschlossen: Ein geänderter Text ersetzt den alten in der Sammlung, wenn ihn keine andere Frage nutzt */
  function keepSlip(was, now) {
    const all = survey.misconceptions || (survey.misconceptions = []), at = all.findIndex((x) => x.text === was);
    if (now === was || !now || all.some((x) => x.text === now)) return;
    if (at >= 0 && !slipQs().some((x) => x.misconceptions.includes(was))) all[at] = { ...all[at], text: now }; else all.push({ text: now });
  }
  /** Sammlung bearbeiten: Umbenennen und Löschen gilt für alle Fragen */
  function slipsDialog() {
    const rows = slipList().map((m) => ({ ...m, was: m.text })), box = h('div.did-list', { 'data-tour': 'slips.list' });
    const draw = (focus) => {
      box.replaceChildren(...rows.map((r, i) => {
        const el = h('input.input', { value: r.text, maxlength: SLIP_MAX, placeholder: 'z. B. Der größere Nenner ist der größere Bruch', 'aria-label': `Fehlvorstellung ${i + 1}` });
        el.addEventListener('input', () => { r.text = el.value; });
        const src = h('input.input', { value: r.source, maxlength: 400, placeholder: 'Fachdidaktische Quelle, am besten mit Link', 'aria-label': `Quelle zu Fehlvorstellung ${i + 1}` }), url = (r.source.match(/https?:\/\/[^\s<>"]+/) || [])[0];
        src.addEventListener('input', () => { r.source = src.value; });
        return h('div.did-row', el, h('div.did-src', src, url ? h('a.btn.icon.ghost', { href: url, target: '_blank', rel: 'noopener noreferrer', title: 'Quelle öffnen', 'aria-label': `Quelle ${i + 1} öffnen` }, icon('arrow-up-right')) : null), h('small.muted', !r.n ? 'noch keine Frage' : r.n === 1 ? 'in 1 Frage' : `in ${r.n} Fragen`),
          h('button.btn.icon.ghost', { type: 'button', title: 'Fehlvorstellung löschen', 'aria-label': `Fehlvorstellung ${i + 1} löschen`, onclick: () => { rows.splice(i, 1); draw(); } }, icon('trash')));
      }), h('button.btn', { type: 'button', disabled: rows.length >= 40, onclick: () => { rows.push({ text: '', source: '', n: 0 }); draw(true); } }, icon('plus'), ' Fehlvorstellung'));
      if (focus) [...box.querySelectorAll('.input')].pop().focus();
    };
    draw();
    const apply = (close) => {
      const now = new Map(rows.filter((r) => r.was).map((r) => [r.was, r.text.trim()]));
      for (const x of slipQs()) { const m = x.misconceptions.map((t) => now.get(t) || ''); if (!m.some(Boolean)) { delete x.misconceptions; delete x.sign; } else x.misconceptions = x.type === 'quiz' || x.type === 'choice' ? m : m.filter(Boolean); }
      const seen = new Map();
      for (const r of rows) { const text = r.text.trim(), source = r.source.trim(); if (text && !seen.has(text)) seen.set(text, { text, ...(source ? { source } : {}) }); }
      survey.misconceptions = [...seen.values()];
      close(); changed({ list: false }); drawInspector();
    };
    modal((close) => [h('h2', 'Fehlvorstellungen'), h('p.muted', 'Je ein kompakter Satz. Trage sie in den Fragen bei den passenden falschen Antworten ein, wichtige am besten in 2 bis 3 Fragen. Quellen der KI bitte prüfen.'), box,
      h('div.insp-actions', h('button.btn', { type: 'button', onclick: close }, 'Abbrechen'), h('button.btn.primary', { type: 'button', 'data-tour': 'slips.apply', onclick: () => apply(close) }, 'Übernehmen'))], { wide: true, tour: 'slips' });
  }
  /** Beispiele für das Zeichen und alle falschen Teilantworten zum Auswählen */
  const SIGN_HINT = { gap: '1 → falsches Wort', match: 'Eintrag → falscher Partner', group: 'Karte → falsche Gruppe', ranking: 'zuerst → danach (verdreht)', estimate: 'z. B. 10–20' };
  const signChoices = (q) => {
    const words = q.type === 'gap' ? [...String(q.text || '').matchAll(/\[([^\[\]]+)\]/g)].map((x) => x[1].trim()) : [];
    const left = q.type === 'gap' ? words.map((_, i) => String(i + 1)) : q.options || [], right = { gap: words, match: q.pairs, group: q.groups, ranking: q.options }[q.type] || [];
    return left.flatMap((x) => right.map((y) => `${x} → ${y}`)).filter((x) => SlipSigns.read(q, x)).slice(0, 40);
  };
  /** Abschnitt „Didaktik“: Zweck, Erkenntnisse und je falscher Antwort die mögliche Fehlvorstellung (nur für die Lehrkraft, fürs Fehlerheft) */
  function didacticSec(q, sec) {
    const save = () => changed({ typing: true, list: false });
    const lines = (t, n) => t.split('\n').map((x) => x.trim()).filter(Boolean).slice(0, n);
    const area = (label, value, attrs, set) => { const el = h('textarea.input', { 'aria-label': label, ...attrs }); el.value = value; el.addEventListener('input', () => { set(el.value); save(); }); return h('label.field', h('span', label), el); };
    const put = (key, v) => { if (v && v.length) q[key] = v; else delete q[key]; };
    const kids = [
      area('Zweck der Frage', q.aim || '', { rows: 2, maxlength: 300, placeholder: 'z. B. Prüft, ob der Unterschied verstanden ist' }, (v) => put('aim', v.trim())),
      area('Was die Antworten zeigen', (q.insights || []).join('\n'), { rows: 2, maxlength: 660, placeholder: 'Ein Aspekt je Zeile, höchstens 4' }, (v) => put('insights', lines(v, 4)))];
    const known = h('datalist', { id: 'did-known' }, slipList().map((m) => h('option', { value: m.text })));
    if (q.type === 'quiz') {
      const box = h('div.did-wrong');
      const rows = () => { // die Antworten können sich inzwischen geändert haben
        const wrong = q.options.map((o, i) => i).filter((i) => !(q.correct || []).includes(i));
        const sig = JSON.stringify([q.options, q.correct]);
        if (box.dataset.sig === sig) return;
        box.dataset.sig = sig;
        box.replaceChildren(h('b', 'Mögliche Fehlvorstellungen'), ...wrong.map((i) => {
          const el = h('input.input', { list: 'did-known', maxlength: SLIP_MAX, autocomplete: 'off', placeholder: 'Leer lassen, wenn keine dahintersteckt', 'aria-label': `Fehlvorstellung zu Antwort ${LETTERS[i]}` });
          el.value = q.misconceptions?.[i] || '';
          el.addEventListener('input', () => { const m = q.options.map((_, j) => q.misconceptions?.[j] || ''); m[i] = el.value.trim(); put('misconceptions', m.some(Boolean) ? m : null); save(); });
          let was = el.value;
          el.addEventListener('change', () => { keepSlip(was, el.value.trim()); was = el.value.trim(); known.replaceChildren(...slipList().map((m) => h('option', { value: m.text }))); save(); });
          return h('label.field', h('span', `${LETTERS[i]}: `, plain(q.options[i]) ? rich('span', q.options[i]) : q.optionImages?.[i] ? 'Bild' : '(noch leer)'), el);
        }));
      };
      rows();
      box.addEventListener('pointerenter', rows);
      kids.push(box);
    } else {
      // höchstens eine Fehlvorstellung mit einem Zeichen; alle anderen Fehler bleiben ohne Vermutung (slip-signs.js)
      const note = h('small.did-sign-no', { role: 'status' }), signs = h('datalist', { id: 'did-signs' });
      const m = h('input.input', { list: 'did-known', maxlength: SLIP_MAX, autocomplete: 'off', placeholder: 'Leer lassen, wenn keine dahintersteckt' }), sg = h('input.input', { list: 'did-signs', maxlength: 160, autocomplete: 'off', placeholder: SIGN_HINT[q.type] });
      m.value = q.misconceptions?.[0] || ''; sg.value = q.sign || '';
      const check = () => { const bad = !!q.misconceptions && !SlipSigns.read(q, q.sign); sg.toggleAttribute('aria-invalid', bad && !!q.sign); note.textContent = !bad ? '' : q.sign ? 'Passt nicht zur Aufgabe oder ist die richtige Lösung.' : 'Ohne Zeichen erkennt das Fehlerheft sie nicht.'; };
      let was = m.value;
      m.addEventListener('input', () => { put('misconceptions', m.value.trim() ? [m.value.trim()] : null); check(); save(); });
      m.addEventListener('change', () => { keepSlip(was, m.value.trim()); was = m.value.trim(); known.replaceChildren(...slipList().map((x) => h('option', { value: x.text }))); save(); });
      sg.addEventListener('focus', () => signs.replaceChildren(...signChoices(q).map((value) => h('option', { value }))));
      sg.addEventListener('input', () => { put('sign', sg.value.trim()); check(); save(); });
      check();
      kids.push(h('div.did-wrong', h('label.field', h('span', 'Mögliche Fehlvorstellung'), m), h('label.field', h('span', 'Daran erkennt man sie'), sg, note), signs));
    }
    kids.push(known, h('button.btn.did-all', { type: 'button', onclick: slipsDialog }, icon('list'), ' Sammlung der Fehlvorstellungen'),
      h('p.muted.ed-note', 'Steht dieselbe Fehlvorstellung in 2 bis 3 Fragen, erkennt das Fehlerheft sie zuverlässiger. Ist es eingeschaltet, sehen die Teilnehmenden am Ende ihre eigenen, sonst siehst nur du sie.'));
    const n = (q.misconceptions || []).filter(Boolean).length, el = sec('didactic', [icon('target'), ' Didaktik'], q.aim ? plain(q.aim).slice(0, 40) + (q.aim.length > 40 ? ' …' : '') : n ? (n === 1 ? '1 Fehlvorstellung' : `${n} Fehlvorstellungen`) : 'Zweck und Fehlvorstellungen', kids);
    return el;
  }
  /** Reihenfolge der Optionen ändern (samt Bildern) */
  function moveOption(q, i, to) {
    const own = q.type === 'quiz' || q.type === 'choice' ? ['misconceptions'] : [];
    for (const k of ['optionImages', 'optionCredits', ...own]) if (q[k]) q[k] = q.options.map((_, j) => q[k][j] || (k === 'optionCredits' ? null : ''));
    for (const k of ['options', 'optionImages', 'optionCredits', ...own]) if (q[k]) q[k].splice(to, 0, ...q[k].splice(i, 1));
  }
  /** Eingabezeile für Karten und Paare: Enter springt weiter, mehrere Zeilen einfügen füllt mehrere Felder */
  function cardInput(box, bar, { value, label, placeholder, max = 120, onInput, onEnter, onLines }) {
    const inp = rtInput({ value, max, placeholder, label });
    fmtKeys(inp);
    inp.addEventListener('focus', () => { bar.last = inp; });
    inp.addEventListener('input', () => { onInput(inp.value); changed({ typing: true, list: false }); });
    inp.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter') return;
      e.preventDefault();
      const all = [...box.querySelectorAll('.rt')], next = all[all.indexOf(inp) + 1];
      if (!onEnter?.() && next) next.focus();
    });
    inp.addEventListener('paste', (e) => {
      const lines = (e.clipboardData || window.clipboardData).getData('text').split(/\r?\n/).map((l) => l.replace(/^\s*(?:[-*•]|\d+[.)])\s*/, '').trimEnd()).filter((l) => l.trim());
      if (onLines(lines)) e.preventDefault();
    });
    return inp;
  }
  /** Zuordnen: je Zeile links Text und/oder Bild, rechts der passende Text */
  function pairEditor(q) {
    const box = h('div.pair-ed'), bar = {};
    bar.el = fmtBar(() => bar.last || box.querySelector('.rt'));
    const add = () => { q.options.push(''); q.pairs.push(''); changed({ list: false }); draw((q.options.length - 1) * 2); };
    function draw(focus) {
      box.replaceChildren(bar.el, ...q.options.map((o, i) => {
        // „Frankreich;Paris“, Tabulator (aus Tabellen) oder „ = “ trennt beim Einfügen links und rechts
        const onLines = (lines) => {
          const rows = lines.map((l) => l.split(/\t|\s*;\s*|\s+[=–→]\s+/).map((x) => x.trim()));
          if (rows.length < 2 && rows[0]?.length !== 2) return false;
          const keep = PAIR_MAX - i;
          rows.slice(0, keep).forEach((r, k) => { q.options[i + k] = r[0] || ''; q.pairs[i + k] = r[1] || q.pairs[i + k] || ''; });
          if (rows.length > keep) toast(`Höchstens ${PAIR_MAX} Paare.`);
          changed({ list: false }); draw();
          return true;
        };
        const left = cardInput(box, bar, { value: o, label: `Paar ${i + 1} links`, placeholder: ['z. B. Frankreich', 'z. B. Italien'][i] || 'Links', onInput: (v) => { q.options[i] = v; }, onLines });
        const right = cardInput(box, bar, { value: q.pairs[i], label: `Paar ${i + 1} rechts`, placeholder: ['Paris', 'Rom'][i] || 'Rechts', onInput: (v) => { q.pairs[i] = v; }, onLines,
          onEnter: () => (i === q.options.length - 1 && q.options.length < PAIR_MAX ? (add(), true) : false) });
        return h('div.opt-edit', { style: { '--c': OPTION_COLORS[i] }, ondragover: (e) => e.preventDefault(), ondrop: (e) => optImgDrop(e, q, i, draw) }, h('span.sw'),
          h('div.pair-in', h('div.pair-l', left, optImgButton(q, i, draw)), right),
          h('button.btn.icon.ghost', { type: 'button', title: 'Entfernen', 'aria-label': `Paar ${i + 1} entfernen`, disabled: q.options.length <= 2, onclick: () => { for (const k of ['options', 'pairs', 'optionImages', 'optionCredits']) if (q[k]) q[k].splice(i, 1); tidyOptImgs(q); changed({ list: false }); draw(); } }, icon('close')));
      }),
      q.options.length < PAIR_MAX ? h('button.btn', { type: 'button', onclick: add }, icon('plus'), ' Paar') : null,
      h('p.muted.ed-note', `${q.options.length} von ${PAIR_MAX} Paaren. Auf den Geräten ist die rechte Seite gemischt.`));
      if (focus != null) box.querySelectorAll('.rt')[focus]?.focus();
    }
    draw();
    return box;
  }
  /** Gruppieren: je Gruppe ein Kasten mit Name und Karten */
  function groupEditor(q) {
    const box = h('div.group-ed'), bar = {};
    bar.el = fmtBar(() => bar.last || box.querySelector('.rt'));
    const drop = (i) => { for (const k of ['options', 'correct', 'optionImages', 'optionCredits']) if (q[k]) q[k].splice(i, 1); tidyOptImgs(q); };
    const add = (g) => { q.options.push(''); q.correct.push(g); changed({ list: false }); draw(q.options.length - 1); };
    function draw(focus) {
      box.replaceChildren(bar.el, ...q.groups.map((name, g) => {
        const nameIn = h('input.input', { value: name, maxlength: 60, placeholder: ['z. B. Nomen', 'z. B. Verben', 'z. B. Adjektive'][g] || `Gruppe ${g + 1}`, 'aria-label': `Name von Gruppe ${g + 1}` });
        nameIn.addEventListener('input', () => { q.groups[g] = nameIn.value; changed({ typing: true, list: false }); });
        const mine = q.options.map((_, i) => i).filter((i) => q.correct[i] === g);
        return h('div.group-box', { style: { '--c': SORT_COLORS[g] } },
          h('div.group-head', nameIn, h('button.btn.icon.ghost', { type: 'button', title: 'Gruppe entfernen', 'aria-label': `Gruppe ${g + 1} entfernen`, disabled: q.groups.length <= 2 || q.options.length - mine.length < 2, onclick: () => {
            for (const i of mine.reverse()) drop(i);
            q.groups.splice(g, 1); q.correct = q.correct.map((c) => (c > g ? c - 1 : c));
            changed({ list: false }); draw();
          } }, icon('close'))),
          mine.map((i, n) => h('div.opt-edit', { 'data-card': i, ondragover: (e) => e.preventDefault(), ondrop: (e) => optImgDrop(e, q, i, draw) }, h('span.sw'),
            cardInput(box, bar, { value: q.options[i], label: `Karte ${n + 1} in Gruppe ${g + 1}`, placeholder: `Karte ${n + 1}`, onInput: (v) => { q.options[i] = v; },
              onEnter: () => (n === mine.length - 1 && q.options.length < 8 ? (add(g), true) : false),
              onLines: (lines) => {
                if (lines.length < 2) return false;
                q.options[i] = lines[0].trim().slice(0, 120);
                // noch leere Karten machen den eingefügten Platz
                for (let k = q.options.length - 1; k >= 0; k--) if (k !== i && !q.options[k].trim() && !q.optionImages?.[k]) drop(k);
                const free = 8 - q.options.length;
                for (const l of lines.slice(1, 1 + free)) { q.options.push(l.trim().slice(0, 120)); q.correct.push(g); }
                if (lines.length - 1 > free) toast('Höchstens 8 Karten.');
                changed({ list: false }); draw();
                return true;
              } }),
            optImgButton(q, i, draw),
            h('button.btn.icon.ghost', { type: 'button', title: 'Entfernen', 'aria-label': 'Karte entfernen', disabled: q.options.length <= 2, onclick: () => { drop(i); changed({ list: false }); draw(); } }, icon('close')))),
          q.options.length < 8 ? h('button.btn.group-add', { type: 'button', onclick: () => add(g) }, icon('plus'), ' Karte') : null);
      }),
      q.groups.length < BASKET_MAX ? h('button.btn', { type: 'button', onclick: () => { q.groups.push(''); changed({ list: false }); draw(); box.querySelectorAll('.group-head .input')[q.groups.length - 1]?.focus(); } }, icon('plus'), ' Gruppe') : null,
      h('p.muted.ed-note', `${q.options.length} von 8 Karten, ${q.groups.length} von ${BASKET_MAX} Gruppen. Auf den Geräten sind die Karten gemischt.`));
      if (focus != null) box.querySelector(`[data-card="${focus}"] .rt`)?.focus();
    }
    draw();
    return box;
  }

  function optionEditor(q) {
    if (q.tf) return tfEditor(q);
    if (q.type === 'match') return pairEditor(q);
    if (q.type === 'group') return groupEditor(q);
    const ranked = q.type === 'ranking' && isScored(q);
    if (ranked && q.correct) {
      // im Editor steht die Liste immer in der richtigen Reihenfolge
      const right = rankRight(q);
      q.options = right.map((i) => q.options[i]);
      if (q.optionImages) q.optionImages = right.map((i) => q.optionImages[i] || '');
      if (q.optionCredits) q.optionCredits = right.map((i) => q.optionCredits[i] || null);
      delete q.correct;
    }
    const box = h('div');
    let lastFocus = null;
    const bar = fmtBar(() => lastFocus || box.querySelector('.rt'));
    function draw(focusIdx) {
      box.replaceChildren(bar, ...q.options.map((o, i) => {
        const inp = rtInput({ value: o, max: 200, placeholder: `Antwort ${LETTERS[i]}`, label: `Antwort ${LETTERS[i]}` });
        fmtKeys(inp);
        inp.addEventListener('focus', () => { lastFocus = inp; });
        inp.addEventListener('input', () => { q.options[i] = inp.value; changed({ typing: true, list: false }); });
        inp.addEventListener('paste', (e) => {
          // Mehrzeilige Liste einfügen → mehrere Antworten
          const t = (e.clipboardData || window.clipboardData).getData('text');
          const lines = t.split(/\r?\n/).map((l) => l.replace(/^\s*(?:[-*•]|\d+[.)]|[A-Ha-h][.)])\s*/, '').trim()).filter(Boolean);
          if (lines.length < 2) return;
          e.preventDefault();
          q.options.splice(i, 1, ...lines);
          q.options = q.options.slice(0, 8);
          if (q.optionImages) { q.optionImages.splice(i + 1, 0, ...lines.slice(1).map(() => '')); q.optionImages = q.optionImages.slice(0, 8); }
          if (q.optionCredits) { q.optionCredits.splice(i + 1, 0, ...lines.slice(1).map(() => null)); q.optionCredits = q.optionCredits.slice(0, 8); }
          if (q.misconceptions && !ranked) { q.misconceptions.splice(i + 1, 0, ...lines.slice(1).map(() => '')); q.misconceptions = q.misconceptions.slice(0, 8); }
          changed({ list: false }); draw(Math.min(i + lines.length - 1, q.options.length - 1));
        });
        inp.addEventListener('keydown', (e) => {
          if (e.key === 'Enter') { e.preventDefault(); if (i === q.options.length - 1 && q.options.length < 8) { q.options.push(''); changed({ list: false }); draw(i + 1); } else { const nx = box.querySelectorAll('.rt')[i + 1]; if (nx) nx.focus(); } }
          if (e.key === 'Backspace' && !inp.value && q.options.length > 2) { e.preventDefault(); removeOpt(i); draw(Math.max(0, i - 1)); }
          if (e.key === 'ArrowDown') { const nx = box.querySelectorAll('.rt')[i + 1]; if (nx) { e.preventDefault(); nx.focus(); } }
          if (e.key === 'ArrowUp') { const pv = box.querySelectorAll('.rt')[i - 1]; if (pv) { e.preventDefault(); pv.focus(); } }
        });
        return h('div.opt-edit', { style: { '--c': OPTION_COLORS[i] }, ondragover: (e) => e.preventDefault(), ondrop: (e) => optImgDrop(e, q, i, draw) }, ranked ? h('b.rank-no', String(i + 1)) : h('span.sw'), inp, optImgButton(q, i, draw),
          ranked ? h('span.rank-move', [[-1, 'up', 'Nach oben'], [1, 'down', 'Nach unten']].map(([d, ic, label]) => h('button.btn.icon.ghost', { type: 'button', title: label, 'aria-label': label, disabled: !q.options[i + d] && q.options[i + d] !== '',
            onclick: () => { moveOption(q, i, i + d); changed({ list: false }); draw(i + d); } }, icon(ic)))) : null,
          q.type === 'quiz' ? h('button.correct-toggle' + (q.correct.includes(i) ? '.on' : ''), {
            type: 'button', title: 'Richtige Antwort', 'aria-label': 'Als richtig markieren', 'aria-pressed': q.correct.includes(i) ? 'true' : 'false',
            onclick: () => { q.correct = q.correct.includes(i) ? q.correct.filter((x) => x !== i) : [...q.correct, i]; if (!q.correct.length) q.correct = [i]; changed({ list: false }); if (q.multi) draw(); else drawInspector(); },
          }, icon('check')) : null,
          h('button.btn.icon.ghost', { type: 'button', title: 'Entfernen', 'aria-label': 'Antwort entfernen', disabled: q.options.length <= 2, onclick: () => { removeOpt(i); draw(); } }, icon('close')));
      }),
      q.options.length < 8 ? h('button.btn', { type: 'button', onclick: () => { q.options.push(''); changed({ list: false }); draw(q.options.length - 1); } }, [icon('plus'), ' Antwort']) : null,
      w3TooMany(q) ? h('p.muted', { style: { margin: '10px 0 0', fontSize: '.85rem' } }, `🏰 Im 3D-Abenteuer passen höchstens ${w3MaxGates(q)} Antworten als Tore${q.image ? ' (mit Bild)' : ''} – ein Tor bleibt der Eingang. Mit mehr Antworten erscheint die Frage dort als Karte statt als Raum.`) : null);
      if (focusIdx != null) { const el = box.querySelectorAll('.rt')[focusIdx]; if (el) { el.focus(); lastFocus = el; } }
    }
    function removeOpt(i) {
      q.options.splice(i, 1);
      for (const k of ['optionImages', 'optionCredits', ...(ranked ? [] : ['misconceptions'])]) if (q[k]) q[k].splice(i, 1);
      tidyOptImgs(q);
      const shift = (list) => list.filter((x) => x !== i).map((x) => (x > i ? x - 1 : x));
      if (q.correct) { q.correct = shift(q.correct); if (!q.correct.length) q.correct = [0]; }
      if (Array.isArray(q.keptCorrect)) q.keptCorrect = shift(q.keptCorrect);
      changed({ list: false });
    }
    draw();
    return box;
  }

  /** Skala mit mehreren Aussagen: Liste der Aussagen (je eine Zeile = ein Schieberegler bei den Teilnehmenden) */
  function statementEditor(q) {
    const box = h('div');
    function draw(focusIdx) {
      box.replaceChildren(...q.statements.map((st, i) => {
        const inp = h('input.input', { value: st, maxlength: 200, placeholder: ['z. B. Ich fühle mich gut vorbereitet.', 'z. B. Das Tempo war angemessen.', 'z. B. Ich habe viel gelernt.'][i] || `Aussage ${i + 1}`, 'aria-label': `Aussage ${i + 1}` });
        inp.addEventListener('input', () => { q.statements[i] = inp.value; changed({ typing: true, list: false }); });
        inp.addEventListener('paste', (e) => {
          // Mehrzeilige Liste einfügen → mehrere Aussagen
          const lines = (e.clipboardData || window.clipboardData).getData('text').split(/\r?\n/).map((l) => l.replace(/^\s*(?:[-*•]|\d+[.)])\s*/, '').trim()).filter(Boolean);
          if (lines.length < 2) return;
          e.preventDefault();
          const next = [...q.statements];
          next.splice(i, 1, ...lines.slice(0, MAX_STATEMENTS + 1));
          while (next.length > MAX_STATEMENTS && !next.at(-1)) next.pop();
          if (lines.length > MAX_STATEMENTS || next.length > MAX_STATEMENTS) return toast('Pro Folie sind höchstens sechs Aussagen möglich. Bitte teile die Liste auf.', 'error');
          q.statements = next;
          changed({ list: false }); drawInspector();
        });
        inp.addEventListener('keydown', (e) => {
          if (e.key === 'Enter') { e.preventDefault(); if (i === q.statements.length - 1 && q.statements.length < MAX_STATEMENTS) { q.statements.push(''); changed({ list: false }); drawInspector(); focusStatement(i + 1); } else { const nx = box.querySelectorAll('input')[i + 1]; if (nx) nx.focus(); } }
          if (e.key === 'Backspace' && !inp.value && q.statements.length > 1) { e.preventDefault(); q.statements.splice(i, 1); changed({ list: false }); drawInspector(); focusStatement(Math.max(0, i - 1)); }
        });
        return h('div.opt-edit', { style: { '--c': OPTION_COLORS[i % OPTION_COLORS.length] } }, h('span.sw'), inp,
          h('button.btn.icon.ghost', { type: 'button', title: 'Entfernen', 'aria-label': `Aussage ${i + 1} entfernen`, disabled: q.statements.length <= 1, onclick: () => { q.statements.splice(i, 1); changed({ list: false }); drawInspector(); } }, icon('close')));
      }),
      q.statements.length < MAX_STATEMENTS ? h('button.btn', { type: 'button', onclick: () => { q.statements.push(''); changed({ list: false }); drawInspector(); focusStatement(q.statements.length - 1); } }, [icon('plus'), ' Aussage']) : null);
      if (focusIdx != null) { const el = box.querySelectorAll('input')[focusIdx]; if (el) el.focus(); }
    }
    draw();
    return box;
  }
  /** nach dem Neuzeichnen des Inspektors eine Aussage fokussieren */
  function focusStatement(i) {
    requestAnimationFrame(() => { const el = document.querySelector(`input[aria-label="Aussage ${i + 1}"]`); if (el) el.focus(); });
  }

  /** Wahr/Falsch: feste Antworten – im Quiz wird nur gewählt, was richtig ist */
  function tfEditor(q) {
    const quiz = q.type === 'quiz';
    const box = h('div.tf-edit' + (quiz ? '.quiz' : ''));
    const draw = () => box.replaceChildren(...TF_WORDS.map((label, i) => {
      const on = quiz && (q.correct || [])[0] === i;
      return h('button.tf-opt' + (on ? '.on' : ''), {
        type: 'button', style: { '--c': optColor(q, i) }, disabled: !quiz, 'aria-pressed': quiz ? String(on) : null,
        title: quiz ? `„${label}“ ist richtig` : null,
        onclick: () => { if (!quiz) return; q.correct = [i]; changed({ list: false }); draw(); },
      }, h('span.tf-ic', i ? icon('close') : icon('check')), h('b', label), on ? h('small', 'richtig') : null);
    }));
    draw();
    return box;
  }

  /** Bild-Knopf in einer Antwortzeile: wählen / ablegen; Bild wird klein gerechnet (max. 640 px) */
  function optImgButton(q, i, redraw) {
    const id = q.optionImages && q.optionImages[i];
    if (id) {
      return h('button.opt-img-btn.has', { type: 'button', title: 'Bild entfernen', 'aria-label': `Bild von Antwort ${LETTERS[i]} entfernen`, onclick: () => { ownCredits(q); q.optionImages[i] = ''; if (q.optionCredits) q.optionCredits[i] = null; tidyOptImgs(q); changed({ list: false }); redraw(); } },
        h('img', { src: mediaUrl(id), alt: '' }), h('span', icon('close')));
    }
    const file = h('input', { type: 'file', accept: 'image/png,image/jpeg,image/webp,image/gif', hidden: true });
    file.addEventListener('change', () => file.files[0] && setOptImg(q, i, { file: file.files[0] }, redraw));
    return h('span.opt-img-wrap', h('button.opt-img-btn', { type: 'button', title: 'Bild zur Antwort (oder hierher ziehen) – nur Bilder, an denen du die Rechte hast', 'aria-label': `Bild zu Antwort ${LETTERS[i]}`, onclick: () => file.click() }, icon('image')), file);
  }
  /** Leere Listen zu Antwortbildern entfernen */
  function tidyOptImgs(q) {
    if (q.optionImages && !q.optionImages.some(Boolean)) delete q.optionImages;
    if (q.optionCredits && (!q.optionImages || !q.optionCredits.some(Boolean))) delete q.optionCredits;
    optSourcesDraw?.(q);
  }
  /** Gemeinsamen Nachweis (ältere Präsentationen, KI) auf die einzelnen Antwortbilder verteilen, wenn die Anzahl passt */
  function ownCredits(q) {
    const parts = !q.optionCredits && q.optionImages && splitCredit(q);
    if (!parts) return false;
    q.optionCredits = parts.options.map((x) => (x && (x.title || x.credit) ? { ...(x.title ? { title: x.title } : {}), ...(x.credit ? { credit: x.credit } : {}) } : null));
    for (const [k, v] of [['credit', parts.image?.credit], ['creditTitle', parts.image?.title]]) if (v) q[k] = v; else delete q[k];
    return true;
  }
  /** Quelle und Lizenz je Antwortbild, aufklappbar unter den Antworten */
  let optSourcesDraw = null, optSourcesOpen = false;
  function optionSources(q) {
    const box = h('details.opt-src', { open: optSourcesOpen, ontoggle: () => { optSourcesOpen = box.open; } });
    function draw() {
      const imgs = q.optionImages || [], shown = imgs.map((x, i) => (x ? i : -1)).filter((i) => i >= 0);
      box.hidden = !shown.length;
      if (!shown.length) return box.replaceChildren();
      const parts = !q.optionCredits && splitCredit(q), list = imgs.map((_, i) => ({ ...(q.optionCredits?.[i] || (parts && parts.options[i]) || {}) }));
      const count = h('small.muted'), tell = () => { count.textContent = `${shown.filter((i) => list[i].credit || list[i].title).length} von ${shown.length}`; };
      const store = () => {
        const both = ownCredits(q) && q.image;
        q.optionCredits = q.options.map((_, i) => { const { title, credit } = list[i] || {}; return title || credit ? { ...(title ? { title } : {}), ...(credit ? { credit } : {}) } : null; });
        if (!q.optionCredits.some(Boolean)) delete q.optionCredits;
        tell();
        if (both) setTimeout(drawInspector); // Nachweis des Fragebilds steht jetzt für sich
      };
      tell();
      box.replaceChildren(h('summary', icon('book'), h('span', 'Quelle und Lizenz der Bilder'), count),
        h('p.muted.ed-note', 'Erscheint nicht auf der Folie, sondern beim Präsentieren unter „Quellen“.'),
        ...(!q.image && !parts && (q.credit || q.creditTitle) ? [creditField(q, 'credit', 'Gemeinsamer Nachweis aller Bilder', 'Gemeinsamer Nachweis aller Bilder')] : []),
        ...shown.map((i) => h('div.opt-src-row', h('img', { src: mediaUrl(imgs[i]), alt: `Bild von Antwort ${LETTERS[i]}` }),
          h('div', creditField(list[i], 'title', 'Titel (optional)', `Titel von Bild ${LETTERS[i]}`, 1200, store), creditField(list[i], 'credit', 'Urheber · Lizenz', `Urheber und Lizenz von Bild ${LETTERS[i]}`, 800, store)))));
    }
    optSourcesDraw = (x) => { if (x === q && box.isConnected) draw(); };
    draw();
    return box;
  }
  function optImgDrop(e, q, i, redraw) {
    e.preventDefault();
    const f = e.dataTransfer.files[0];
    const link = e.dataTransfer.getData('text/uri-list') || e.dataTransfer.getData('text/plain');
    if (f) setOptImg(q, i, { file: f }, redraw);
    else if (link && /^https?:\/\//.test(link.trim())) setOptImg(q, i, { url: link.trim() }, redraw);
  }
  async function setOptImg(q, i, { file, url }, redraw) {
    try {
      let r = await uploadImage(file ? { data: await prepareImage(file, 640, 250 * 1024) } : { url });
      const { credit, creditTitle: title } = r; // Bild aus Wikimedia Commons: Quelle gleich mit eintragen
      if (url && r.size > 300 * 1024 && !/\.gif$/.test(r.id)) {
        try { const blob = await (await fetch(mediaUrl(r.id))).blob(); r = await api('/api/media', { body: { data: await prepareImage(new File([blob], r.id, { type: blob.type }), 640, 250 * 1024) } }); } catch { /* Original behalten */ }
      }
      ownCredits(q);
      q.optionImages = q.options.map((_, j) => (j === i ? r.id : (q.optionImages && q.optionImages[j]) || ''));
      if (credit || title || q.optionCredits) q.optionCredits = q.options.map((_, j) => (j === i ? (credit || title ? { ...(title ? { title } : {}), ...(credit ? { credit } : {}) } : null) : q.optionCredits?.[j] || null));
      tidyOptImgs(q);
      changed({ list: false }); redraw();
    } catch (e) { toast(e.message, 'error'); }
  }

  function richField(label, value, { block = false, rows = 2, placeholder = '', onInput, max = 400 }) {
    const ta = rtInput({ value, multiline: true, block, max, placeholder, label, cls: block ? '.rt-block' : '.title-input' });
    if (block) ta.style.minHeight = `calc(${rows} * 1.45em + 28px)`;
    fmtKeys(ta);
    if (block) listKeys(ta);
    // Titel: Enter setzt einen Zeilenumbruch (höchstens 3) – so lassen sich lange Titel am Beamer gezielt umbrechen
    ta.addEventListener('input', () => onInput(block ? ta.value : ta.value.replace(/\n\s*\n+/g, '\n')));
    if (!block) ta.addEventListener('keydown', (e) => { if (e.key === 'Enter' && titleBreaks(ta.value) >= 3) { e.preventDefault(); toast('Höchstens 3 Umbrüche im Titel'); } });
    return h('div.field', { 'data-tour': 'ed.text' }, h('span', label), fmtBar(() => ta, { block, title: !block }), ta);
  }

  /** Helligkeit von Akzent und Hintergrund sowie Unschärfe des Hintergrunds der Folie, in jedem Design (pinLight, bgLight, bgBlur) */
  function lightControls(q) {
    if (q.mini) return [];
    return [lightControl(q, 'pinLight', 'pinDefault', 'Akzenthelligkeit', 'Helligkeit der Akzentfarbe'),
      lightControl(q, 'bgLight', 'bgDefault', 'Hintergrundhelligkeit', 'Helligkeit des Hintergrunds'), // beides gilt auch für ein eigenes Hintergrundbild
      lightControl(q, 'bgBlur', 'blurDefault', 'Hintergrundunschärfe', 'Unschärfe des Hintergrunds', true)];
  }
  function lightControl(q, key, all, name, aria, steps = false) { // steps: Aus und vier feste Stufen
    const format = n => (steps ? (n ? `Stufe ${n}` : 'Aus') : n ? (n > 0 ? '+' : '') + n : 'Original');
    const value = h('output');
    const slider = h('input', { type: 'range', ...(steps ? { min: 0, max: 4, step: 1 } : { min: -100, max: 100, step: 5 }), value: q[key] ?? survey[all] ?? 0, 'aria-label': aria });
    const reset = h('button.btn.sm', { type: 'button', onclick: () => { slider.value = 0; update(); commit(); } }, 'Zurücksetzen');
    const status = h('small.muted', { role: 'status' });
    const apply = h('button.btn.sm.pin-all', { type: 'button', onclick: () => {
      commit();
      survey[all] = slider.valueAsNumber;
      for (const item of fullQ()) item[key] = survey[all];
      changed();
      status.textContent = 'Für alle Folien übernommen. Neue Folien verwenden diesen Wert.';
    } }, 'Für alle übernehmen');
    function show() {
      const n = slider.valueAsNumber;
      value.textContent = format(n);
      reset.disabled = !n;
      status.textContent = 'Standard für neue Folien: ' + format(survey[all] || 0);
    }
    function update() {
      q[key] = slider.valueAsNumber;
      show();
      const current = pvBox.querySelector('.stage');
      if (current) applyAccent(current, survey.theme, survey.design || null, q.pinLight, q.bgLight, q.bgBlur);
      changed({ typing: true, list: false });
    }
    slider.oninput = update;
    slider.onchange = commit;
    show();
    return h('div.pin-light', { 'data-light': key }, h('label.bg-slider', h('span', name), value, slider),
      h('div.row-between', steps ? ['Aus', '1', '2', '3', '4'].map((x) => h('small.muted', x)) : [h('small.muted', 'Dunkler'), h('small.muted', 'Heller')]),
      h('div.pin-actions', reset, apply), status);
  }

  /** Größe einer Schrift in Prozent: 100 = automatisch; frühere Stufen (s, m, l, xl) als ihr Prozentwert */
  const sizePct = (v) => (Number.isFinite(v) ? v : Math.round((TEXT_SIZES.find(([k]) => k === v)?.[2] || 1) * 100));
  /** Kurzfassung für den zugeklappten Abschnitt */
  const sizeNames = (q) => (slideLayout(q) === 'quote' ? ['Quelle', 'Zitat'] : ['Titel', 'Text']);
  const sizeSum = (q) => sizeNames(q).map((name, i) => [name, q[i ? 'textSize' : 'titleSize']]).filter((x) => x[1]).map(([name, v]) => name + ' ' + sizePct(v) + ' %').join(' · ') || 'Schrift automatisch';
  /** Größe von Titel und Text (Standard „Automatisch“, Prozent erst nach − oder +) und senkrechte Ausrichtung des Folientexts */
  function textFormat(q, onSize) {
    const L = slideLayout(q);
    const stepper = (key, label) => {
      const out = h('output.sz-val', { 'aria-live': 'polite' });
      const set = (v) => { if (v === 100) delete q[key]; else q[key] = v; draw(); onSize(); changed({ list: false }); };
      const step = (d) => () => set(Math.min(SIZE_MAX, Math.max(SIZE_MIN, (d < 0 ? Math.ceil(sizePct(q[key]) / 10) : Math.floor(sizePct(q[key]) / 10)) * 10 + d)));
      const btn = (ic, text, fn) => h('button.btn.icon', { type: 'button', title: text, 'aria-label': text, onclick: fn }, ic);
      const minus = btn('−', `${label}: kleiner`, step(-10)), plus = btn('+', `${label}: größer`, step(10));
      const auto = h('button.btn.small.ghost', { type: 'button', title: `${label}: automatische Größe`, onclick: () => { set(100); minus.focus(); } }, 'Zurücksetzen');
      const draw = () => {
        const v = sizePct(q[key]);
        out.textContent = q[key] ? `${v} %` : 'Automatisch'; minus.disabled = v <= SIZE_MIN; plus.disabled = v >= SIZE_MAX; auto.style.visibility = q[key] ? '' : 'hidden';
      };
      draw();
      return h('div.sz-row', { role: 'group', 'aria-label': label }, h('span.sz-name', label), minus, out, plus, auto);
    };
    const va = L === 'image' ? null : h('div.va-seg', { title: 'Senkrechte Ausrichtung des Texts' },
      seg([['top', '⤒ Oben'], ['middle', '⬍ Mitte'], ['bottom', '⤓ Unten']], q.valign || defaultVAlign(L), (k) => { q.valign = k; changed({ list: false }); }));
    return h('div.field', h('span', 'Größe & Ausrichtung'),
      stepper('titleSize', sizeNames(q)[0]), stepper('textSize', sizeNames(q)[1]), h('div.txt-fmt', va));
  }

  /** Abschnitt im Inspektor weich auf-/zuklappen (Höhe + Einblenden); bei „weniger Bewegung“ sofort */
  function animateSec(d) {
    const body = d.querySelector('.insp-sec-body');
    if (d._anim) { d._anim.cancel(); d._anim = null; }
    if (matchMedia('(prefers-reduced-motion: reduce)').matches || !body.animate) { d.open = !d.open; return; }
    const opening = !d.open;
    if (opening) d.open = true;
    d.classList.toggle('closing', !opening);
    const full = body.scrollHeight;
    const frames = [{ height: '0px', opacity: 0, paddingTop: '0px', paddingBottom: '0px' }, { height: full + 'px', opacity: 1 }];
    const a = body.animate(opening ? frames : frames.reverse(), { duration: Math.min(320, 160 + full / 6), easing: 'cubic-bezier(.2,.8,.2,1)' });
    body.style.overflow = 'hidden';
    d._anim = a;
    a.onfinish = () => { d._anim = null; body.style.overflow = ''; d.classList.remove('closing'); if (!opening) d.open = false; };
    a.oncancel = () => { body.style.overflow = ''; d.classList.remove('closing'); };
  }
  function previewAnimations(q, steps) {
    const stage = staticStage(q, { theme: survey.theme, design: survey.design, sections: sectionList(survey.outline, Q()) });
    prepareReveals(stage.querySelector('.slide'), q);
    const origin = document.activeElement;
    modal(close => {
      let at = 0;
      const status = h('b', { role: 'status' });
      const back = h('button.btn', { type: 'button', onclick: () => move(-1) }, 'Zurück');
      const next = h('button.btn.primary', { type: 'button', onclick: () => move(at === steps ? -steps : 1) });
      function move(delta) {
        at = Math.max(0, Math.min(steps, at + delta));
        showReveals(stage, at);
        status.textContent = (at ? 'Schritt ' + at : 'Start') + ' / ' + steps;
        back.disabled = !at;
        next.textContent = at === steps ? 'Von vorn' : 'Weiter';
      }
      move(0);
      return [h('h2', 'Animationen'), h('div.reveal-demo', { onkeydown: e => {
        if (!['ArrowLeft', 'ArrowRight'].includes(e.key)) return;
        e.preventDefault(); e.stopPropagation(); move(e.key === 'ArrowLeft' ? -1 : 1);
      } }, h('div.pv-frame', stage), h('div.row-between', back, status, next))];
    }, { wide: true, x: true, onClose: () => origin?.focus() });
  }

  /** Kurzer Inhalt eines Folienelements zum Wiedererkennen in der Animationsliste */
  function animationSnippet(q, key) {
    if (key === 'title') return plain(q.title).trim() || AUTO_TITLES[q.layout] || '';
    if (isSources(q)) return (q.sources || []).map((x) => sourceNodes(x).map((n) => n.textContent ?? n).join('')).join(' · ').slice(0, 120);
    if (q.layout === 'agenda') return (q.agenda || []).map(a => plain(a.title)).filter(Boolean).join(' · ');
    return String(q.text || '').split('\n').map(line => plain(parseListLine(line)?.text ?? line.replace(/^\s*(#{1,3}|>)\s+/, '')).trim()).filter(Boolean).join(' · ').slice(0, 120);
  }
  function animationControls(q, summary, controls) {
    const NATURAL = ['title', 'text', 'image', 'image2'];
    let last = '';
    return function refresh(focus) {
      const { parts, steps } = revealPlan(q);
      const isImage = p => p.key.startsWith('image');
      const signature = JSON.stringify([parts, parts.map(p => (isImage(p) ? q[p.key] : animationSnippet(q, p.key)))]);
      if (signature === last) return;
      last = signature;
      summary.textContent = steps ? steps + (steps === 1 ? ' Schritt' : ' Schritte') : 'Alles sofort';
      const order = parts.filter(p => p.count).map(p => p.key);
      function saveOrder(keys, focusOn) {
        if (keys.length) q.reveal = keys; else delete q.reveal;
        changed({ list: false });
        refresh(focusOn);
      }
      function setMode(p, mode) {
        if (p.items) {
          if (mode === 'each') delete q.listAnim; else q.listAnim = false;
        } else if (p.key === 'text') {
          if (mode === 'each') q.paraAnim = true; else delete q.paraAnim;
        }
        const keys = order.filter(k => k !== p.key || mode !== 'now');
        if (mode !== 'now' && !keys.includes(p.key)) {
          // Neu dazu: an der Stelle der Lesereihenfolge einsortieren (Überschrift vor Text vor Bild)
          const at = keys.findIndex(k => NATURAL.indexOf(k) > NATURAL.indexOf(p.key));
          keys.splice(at < 0 ? keys.length : at, 0, p.key);
        }
        saveOrder(keys, [`[data-part="${p.key}"][data-mode="${mode}"]`]);
      }
      /** Am Griff ziehen: Die Karten ordnen sich sofort um, gespeichert wird beim Loslassen (Esc bricht ab) */
      function startDrag(e, row) {
        if (e.button > 0) return;
        e.preventDefault();
        const list = row.parentElement, before = [...list.children], grip = e.currentTarget;
        const offset = e.clientY - row.getBoundingClientRect().top;
        grip.setPointerCapture(e.pointerId);
        row.classList.add('moving');
        const onMove = ev => {
          const others = [...list.children].filter(x => x !== row);
          // Position ohne die eigene Verschiebung bestimmen, damit die Karte beim Umordnen nicht springt
          const top = ev.clientY - offset, middle = top + row.offsetHeight / 2;
          let y = list.getBoundingClientRect().top, next = null;
          for (const x of others) {
            if (middle < y + x.offsetHeight / 2 + row.offsetHeight / 2) { next = x; break; }
            y += x.offsetHeight + 8;
          }
          // Nachbarn um die Karte herum versetzen: Die gezogene Karte bleibt im DOM stehen und behält den Zeiger
          const at = next ? others.indexOf(next) : others.length;
          others.forEach((x, n) => {
            const after = !!(row.compareDocumentPosition(x) & Node.DOCUMENT_POSITION_FOLLOWING);
            if (n < at && after) row.before(x);
          });
          others.slice(at).reverse().forEach(x => {
            if (row.compareDocumentPosition(x) & Node.DOCUMENT_POSITION_PRECEDING) row.after(x);
          });
          row.style.translate = '0';
          row.style.translate = '0 ' + (top - row.getBoundingClientRect().top) + 'px';
        };
        const stop = save => {
          removeEventListener('pointermove', onMove);
          removeEventListener('pointerup', onUp);
          removeEventListener('pointercancel', onCancel);
          removeEventListener('keydown', onKey, true);
          row.classList.remove('moving');
          row.style.translate = '';
          const keys = [...list.children].map(x => x.dataset.key);
          if (save && list.isConnected && keys.join() !== order.join()) saveOrder(keys);
          else if (!save) list.replaceChildren(...before);
        };
        const onUp = () => stop(true), onCancel = () => stop(false);
        const onKey = ev => { if (ev.key === 'Escape') { ev.preventDefault(); ev.stopPropagation(); stop(false); } };
        addEventListener('pointermove', onMove);
        addEventListener('pointerup', onUp);
        addEventListener('pointercancel', onCancel);
        addEventListener('keydown', onKey, true);
      }
      const card = p => {
        const i = order.indexOf(p.key), sortable = i >= 0 && order.length > 1;
        const split = p.items || p.paras > 1; // lässt sich in mehrere Schritte teilen
        const mode = p.each ? 'each' : p.count ? 'click' : 'now';
        const modes = [['now', 'Sofort'], ['click', split ? 'Auf einmal' : 'Per Klick']];
        if (split) modes.push(['each', q.layout === 'agenda' ? 'Thema für Thema' : p.items ? 'Punkt für Punkt' : 'Absatz für Absatz']);
        const arrow = delta => {
          const label = p.label + (delta < 0 ? ' früher zeigen' : ' später zeigen');
          const name = k => `[data-move="${p.key}${k}"]`;
          return h('button.reveal-move', { type: 'button', title: label, 'aria-label': label, 'data-move': p.key + delta,
            disabled: i + delta < 0 || i + delta >= order.length, onclick: () => {
              const keys = order.filter(k => k !== p.key);
              keys.splice(i + delta, 0, p.key);
              saveOrder(keys, [name(delta), name(-delta)]); // am Ende angekommen: Gegenpfeil
            } }, icon(delta < 0 ? 'up' : 'down'));
        };
        const number = p.count > 1 ? p.start + '–' + (p.start + p.count - 1) : String(p.start);
        const row = h('li.reveal-row', { 'data-key': p.key },
          h('div.reveal-head',
            sortable ? h('span.reveal-grip', { title: 'Ziehen zum Umsortieren', 'aria-hidden': 'true', onpointerdown: e => startDrag(e, row) }) : null,
            p.count ? h('b.reveal-no', { 'aria-label': (p.count > 1 ? 'Schritte ' : 'Schritt ') + number }, number) : null,
            h('div.reveal-name', h('span', p.label), isImage(p) ? null : h('small', animationSnippet(q, p.key))),
            isImage(p) && q[p.key] ? h('img.reveal-thumb', { src: mediaUrl(q[p.key]), alt: '', draggable: 'false' }) : null,
            sortable ? h('div.reveal-sort', arrow(-1), arrow(1)) : null),
          h('div.seg.reveal-modes', { role: 'group', 'aria-label': p.label + ' einblenden' }, modes.map(([k, label]) =>
            h('button' + (k === mode ? '.on' : ''), { type: 'button', 'data-part': p.key, 'data-mode': k, 'aria-pressed': String(k === mode),
              onclick: () => { if (k !== mode) setMode(p, k); } }, label))));
        return row;
      };
      const now = parts.filter(p => !p.count), clicked = parts.filter(p => p.count);
      const group = (title, list, empty) => h('section.reveal-group', h('h4', title), list.length ? h('ol', list.map(card)) : h('p.reveal-empty', empty));
      controls.replaceChildren(...(!parts.length ? [h('small.muted', 'Füge zuerst Text oder ein Bild ein.')] : [
        group('Sofort sichtbar', now, 'Nichts – die Folie startet leer.'),
        group('Nacheinander mit „Weiter“', clicked, 'Noch nichts. Wähle oben, was erst per Klick erscheinen soll.'),
        steps ? h('button.btn.reveal-test', { type: 'button', onclick: () => previewAnimations(q, steps) }, icon('play'), ' Ablauf testen') : null
      ]).filter(Boolean));
      for (const selector of focus || []) {
        const el = controls.querySelector(selector);
        if (el && !el.disabled) { el.focus(); break; }
      }
    };
  }

  function drawInspector() {
    refreshAnimations = null;
    const q = Q()[sel];
    if (!q) { insp.replaceChildren(); inspHead.replaceChildren(); return; }
    drawTime = null;
    if (isScored(q)) fairWas.set(q, fairSec(q)); else fairWas.delete(q);
    // Art wechseln über denselben Auswahl-Dialog wie beim Hinzufügen (auch Frage ↔ Folie ↔ Video, Folien-Layout)
    const cur = q.mini ? qInfo(q) : KINDS[qKind(q)] || { icon: '', label: '' };
    const curLayout = q.type === 'content' ? LAYOUTS.find(([k]) => k === (q.layout || 'auto')) : null;
    const typeSel = h('button.btn.type-pick', { 'data-tour': 'ed.type', type: 'button', title: 'Art ändern', 'aria-label': `Art: ${cur.label} – ändern`, 'aria-haspopup': 'dialog', onclick: () => addDialog({ change: true }) },
      h('span', icon(cur.icon || 'slide'), ` ${cur.label}${curLayout && curLayout[0] !== 'auto' ? ' · ' + curLayout[1] : ''}`), h('span.type-pick-caret', { 'aria-hidden': 'true' }, icon('down')));
    // Aktionen für dieses Element ganz oben als Symbol-Knöpfe (Bedeutung im Tooltip und für Screenreader)
    const tool = (ic, label, key, fn, cls = '', disabled = false) => h('button.btn.icon.ghost' + cls, { type: 'button', title: key ? `${label} (${key})` : label, 'aria-label': label, disabled, onclick: fn }, icon(ic));
    const tools = h('div.insp-tools', { role: 'toolbar', 'aria-label': 'Aktionen für dieses Element' },
      tool('up', 'Nach oben', 'Alt+↑', () => moveSel(-1), '', sel === 0),
      tool('down', 'Nach unten', 'Alt+↓', () => moveSel(1), '', sel === Q().length - 1),
      h('i.insp-tools-sep', { 'aria-hidden': 'true' }),
      tool('copy', 'Duplizieren', 'Strg+D', duplicate),
      pupil ? null : tool('star', 'Als Favorit speichern – später über „+ Hinzufügen“ in jede Präsentation einfügen', '', saveFavDialog),
      h('i.insp-tools-sep', { 'aria-hidden': 'true' }),
      tool('trash', 'Löschen', 'Entf', removeSel, '.danger'));
    const parts = [tools, h('div.insp-head', h('b', q.type === 'content' ? `Folie ${slideNo(Q(), sel)}` : q.type === 'video' ? `Video ${slideNo(Q(), sel)}` : `Frage ${slideNo(Q(), sel)}`), typeSel)];
    if (!isChild(q) && !AUTO_TITLES[q.layout]) parts.push(secLine());
    // Aufklappbare Abschnitte: Zusammenfassung zeigt die aktuellen Werte; offen/zu merkt sich der Browser je Abschnitt.
    // force = Inhalt vorhanden (z. B. ein Bild) → immer offen
    const secState = store.get('ms:insp-sec', {});
    const sec = (key, title, sum, kids, force = false) => {
      const d = h('details.insp-sec', { 'data-sec': key, 'data-tour': 'ed.sec.' + key, open: force || secState[key] === true },
        h('summary', h('b', title), sum ? h('small.insp-sum', sum) : null), h('div.insp-sec-body', ...kids.filter(Boolean)));
      d.addEventListener('toggle', () => { if (force) return; const st = store.get('ms:insp-sec', {}); st[key] = d.open; store.set('ms:insp-sec', st); });
      d.firstChild.addEventListener('click', (e) => { e.preventDefault(); animateSec(d); });
      d.addEventListener('dragenter', () => { d.open = true; }); // Bild auf den geschlossenen Abschnitt ziehen → öffnet sich
      return d;
    };
    const flow = []; // Abschnitt „Ablauf & Anzeige“
    const flowSum = [];
    const timeInput = (value, onSet, ph) => {
      const inp = h('input.input.time-in', { value: value ? fmtTime(value) : '', placeholder: ph, inputmode: 'numeric', 'aria-label': ph });
      inp.addEventListener('change', () => { const t = parseTimeStr(inp.value); if (inp.value.trim() && t == null) { inp.classList.add('shake'); toast('Zeit bitte als 1:23 eingeben', 'error'); return; } onSet(t || 0); });
      return inp;
    };

    if (q.type === 'video') {
      const link = h('input.input', { type: 'url', value: videoLink(q.video), placeholder: 'Video-Link einfügen', 'aria-label': 'Video-Link', inputmode: 'url' });
      const status = h('div.vid-status');
      const showStatus = () => {
        const bad = !q.video && link.value.trim();
        status.textContent = q.video ? (videoKind(q.video) === 'file' ? '✓ Wird als Videodatei abgespielt' : '✓ Video erkannt')
          : bad ? (/pluginfile\.php/.test(link.value) ? '⚠ Dieser Moodle-Link enthält deinen persönlichen Schlüssel' : '⚠ Kein gültiger Video-Link') : '';
        status.className = 'vid-status' + (q.video ? ' ok' : bad ? ' bad' : '');
      };
      const take = () => { const vid = videoSource(link.value); if (vid !== q.video) { q.video = vid; changed({ list: false }); for (const b of addHere) b.disabled = !vid; } showStatus(); };
      let typing = 0; // Adressen von Dateien sind schon halb getippt gültig: erst nach einer Pause laden
      link.addEventListener('input', () => { clearTimeout(typing); if (videoKind(videoSource(link.value)) === 'file') typing = setTimeout(take, 700); else take(); });
      link.addEventListener('change', () => { clearTimeout(typing); take(); });
      showStatus();
      parts[parts.findIndex((x) => x.classList?.contains('insp-head'))].firstChild.append(tourBtn('video'));
      parts.push(h('div.field', { 'data-tour': 'vid.link' }, h('span', icon('film'), ' Video-Link'), link, status,
        h('small.muted', 'YouTube, Vimeo oder ein direkter Link zu einer Videodatei, z. B. eine Freigabe aus Nextcloud. Der Link muss ohne Anmeldung funktionieren.')));
      parts.push(richField('Titel (optional)', q.title, { placeholder: 'z. B. Wie funktioniert die Photosynthese?', onInput: (v) => { q.title = v; changed({ typing: true, list: false }); } }));
      parts.push(h('div.settings-row', { 'data-tour': 'vid.trim' },
        h('label.field', h('span', 'Start'), timeInput(q.start, (t) => { q.start = t; changed({ list: false }); }, '0:00')),
        h('label.field', h('span', 'Ende'), timeInput(q.end, (t) => { q.end = t; changed({ list: false }); }, 'bis Schluss'))));
      const rw = rewindOf(q);
      parts.push(h('div.field', { 'data-tour': 'vid.rewind' }, h('span', icon('reset'), ' Nach jedem Stopp wiederholen'),
        seg([[0, 'Aus'], [2, '2 s'], [5, '5 s'], [10, '10 s'], [15, '15 s']].concat([0, 2, 5, 10, 15].includes(rw) ? [] : [[rw, `${rw} s`]]), rw,
          (v) => { if (v === 2) delete q.rewind; else q.rewind = v; changed({ list: false }); }),
        h('small.muted', 'So weit springt das Video danach zurück, damit alle wieder hineinfinden. Der Stopp kommt dabei nicht noch einmal.')));
      const stops = videoStops(Q(), sel);
      const addHere = [h('button.btn' + (stops.length ? '' : '.primary'), { type: 'button', disabled: !q.video, onclick: () => addStopHere(sel, 'quiz') }, icon('plus'), ' Frage an dieser Stelle'),
        h('button.btn', { type: 'button', disabled: !q.video, onclick: () => addStopHere(sel, 'content') }, icon('slide'), ' Folie an dieser Stelle')];
      parts.push(h('div.field', { 'data-tour': 'vid.stops' }, h('span', icon('timer'), ` Stopps im Video (${stops.length})`),
        ...stops.map((s) => h('div.stop-row',
          timeInput(s.at, (t) => { s.q.at = t; sortStops(sel); changed(); drawInspector(); }, '0:00'),
          h('button.btn', { type: 'button', style: { flex: '1', justifyContent: 'flex-start', whiteSpace: 'normal', textAlign: 'left' }, onclick: () => select(s.index) }, kindIcon(s.q), ' ', ...(plain(s.q.title).trim() ? inlineNodes(s.q.title) : [qInfo(s.q).label])))),
        h('div.stop-add', addHere)));
    } else if (q.mini === 'random' || q.mini === 'vote') {
      const game = MiniDemo.info(q.mini);
      parts.push(h('div.field', h('b', game.name), h('p', game.rule),
        h('small.muted', q.mini === 'random' ? 'Im eigenen Tempo und im ‹Kursmodus› lost QuizE nur unter Ampelstart, Klangfolge, Licht aus und Sternpfad.'
          : 'Das Spiel mit den meisten Stimmen gewinnt, bei Gleichstand entscheidet das Los. Im eigenen Tempo wird die Abstimmung übersprungen.')));
    } else if (q.type === 'content' && q.mini) {
      const game = ArcadeRules.games[q.mini];
      parts.push(h('div.field',h('b',game.title),h('p',game.hint),
        game.leader ? h('p','👑 ',game.lead) : null,
        h('small.muted',(game.team ? 'Zwei, drei oder vier Teams treten live gegeneinander an. Die Zahl wählst du vor dem Start, Quizteams bleiben zusammen.' : 'Live einzeln oder in Teams spielbar.')+' Im eigenen Tempo wird das Spiel übersprungen. Im ‹Kursmodus› wählst du ein gemeinsames Spiel.')));
    } else if (q.type === 'content') {
      if (q.at != null) parts.push(stopField(q));
      // Folien: Überschrift und Text immer sichtbar, alles andere in aufklappbaren Abschnitten (wie bei Fragen)
      const layoutKids = [h('div.layout-pick', stopLayouts(q).map(([k, label, svg]) =>
        h('button' + ((q.layout || 'auto') === k ? '.on' : ''), { type: 'button', title: label, onclick: () => { q.layout = k; if (AUTO_TITLES[k] && !plain(q.title).trim()) q.title = AUTO_TITLES[k]; changed({ list: false }); drawInspector(); } }, layoutSvg(svg), label)))];
      const layoutSum = [(LAYOUTS.find(([k]) => k === (q.layout || 'auto')) || LAYOUTS[0])[1]];
      // Anordnung Text/Bild – nur bei „Text + Bild“ (oder Auto mit Bild); gilt am Beamer (links/rechts) und auf den Handys (oben/unten)
      const isAgenda = q.layout === 'agenda', auto = AUTO_TITLES[q.layout];
      if (q.layout === 'split' || (isAgenda && q.image && !agendaMap(q)) || ((q.layout || 'auto') === 'auto' && q.image)) {
        const arrSum = h('span', q.imageFirst ? 'Bild zuerst' : 'Text zuerst');
        layoutKids.push(h('div.field', h('span', 'Anordnung'), seg([['text', [icon('file-pen-line'), ' Text, dann Bild']], ['image', [icon('image'), ' Bild, dann Text']]], q.imageFirst ? 'image' : 'text', (k) => { q.imageFirst = k === 'image'; arrSum.textContent = q.imageFirst ? 'Bild zuerst' : 'Text zuerst'; changed({ list: false }); })));
        layoutSum.push(' · ', arrSum);
      }
      // Titel + Bild: Lage des Titels – Querformat oben/unten (valign), Hochformat links/rechts (imageFirst)
      if (q.layout === 'titelbild' && !q.image2) {
        const r = q.image && IMG_ASPECT.get(mediaUrl(q.image)), tall = !!r && r < TP_SPLIT;
        const opts = tall ? [['l', 'Links'], ['r', 'Rechts']] : [['top', 'Oben'], ['bottom', 'Unten']];
        const cur = tall ? (q.imageFirst ? 'r' : 'l') : (q.valign === 'bottom' ? 'bottom' : 'top');
        const tSum = h('span', 'Titel ' + opts.find(([k]) => k === cur)[1].toLowerCase());
        layoutKids.push(h('div.field', h('span', 'Titel'), seg(opts.map(([k, l]) => [k, l]), cur, (k) => {
          if (tall) q.imageFirst = k === 'r'; else if (k === 'bottom') q.valign = 'bottom'; else delete q.valign;
          tSum.textContent = 'Titel ' + opts.find(([x]) => x === k)[1].toLowerCase(); changed({ list: false });
        })));
        layoutSum.push(' · ', tSum);
      }
      parts.push(sec('layout', [icon('puzzle'), ' Layout'], h('span', ...layoutSum), layoutKids));
      if (!auto) parts.push(richField(q.layout === 'quote' ? 'Quelle' : 'Überschrift', q.title, { placeholder: q.layout === 'quote' ? 'z. B. Goethe' : 'Überschrift', onInput: (v) => { q.title = v; changed({ typing: true, list: false }); } }));
      const onText = (v) => { q.text = v; changed({ typing: true, list: false }); };
      const textArea = () => richField(q.layout === 'quote' ? 'Zitat' : 'Text', q.text, { block: true, rows: 6, max: 4000, placeholder: '- Stichpunkt\n  - Unterpunkt (Tab)\n1. Nummeriert · a) Buchstaben\nFormel: $a^2 + b^2 = c^2$', onInput: onText });
      if (isAgenda) {
        // Überschrift der Gliederungsfolie: Standard „Gliederung“, frei änderbar (leer → „Gliederung“)
        const headIn = h('input.input', { value: plain(q.title), maxlength: 100, placeholder: 'Gliederung', 'aria-label': 'Überschrift der Gliederungsfolie' });
        headIn.addEventListener('input', () => { q.title = headIn.value.trim(); changed({ typing: true, list: false }); });
        headIn.addEventListener('change', () => { if (!q.title) { q.title = headIn.value = 'Gliederung'; changed({ list: false }); } });
        parts.push(...[h('label.field', h('span', 'Überschrift der Gliederung'), headIn),
          window.LocalWork ? null : agendaLook(q.map || '', survey, (v) => { if (v) q.map = v; else delete q.map; changed(); drawInspector(); }),
          agendaMap(q) ? h('div.field.map-head', h('label.lbl-row.sub-switch', h('span', 'Titel in der Farbe der Präsentation'), switchEl(q.mapHead !== 'neutral', (on) => { if (on) delete q.mapHead; else q.mapHead = 'neutral'; changed({ list: false }); }))) : null,
          agendaMap(q) && (q.image || q.image2 || q.bg) ? h('p.muted', { style: { margin: 0 } }, 'Bilder und Hintergrundbild dieser Folie sind auf der Lernlandkarte ausgeblendet.') : null, agendaEdit()].filter(Boolean));
      } else if (isSources(q)) {
        const headIn = h('input.input', { value: plain(q.title), maxlength: 100, placeholder: 'Quellen', 'aria-label': 'Überschrift der Quellenfolie' });
        headIn.addEventListener('input', () => { q.title = headIn.value.trim(); changed({ typing: true, list: false }); });
        headIn.addEventListener('change', () => { if (!q.title) { q.title = headIn.value = 'Quellen'; changed({ list: false }); } });
        parts.push(q.srcPart ? null : h('label.field', h('span', 'Überschrift der Quellenfolie'), headIn),
          h('div.field', h('p.muted', { style: { margin: 0 } }, q.srcPart ? 'Diese Folie entsteht von selbst, weil die Quellenliste lang ist. Überschrift und Aussehen folgen der ersten Quellenfolie.' : 'Zeigt alle Bilder mit Bildnachweis und deine weiteren Quellen.'),
            h('button.btn', { type: 'button', onclick: sourcesDialog }, icon('book'), ' Quellen bearbeiten')));
      } else if (q.layout === 'quote') parts.push(textArea());
      else {
        // Text als Fließtext (ein Feld) oder als Liste (ein Feld je Punkt); Liste ist vorgewählt, wenn der Text nur aus einer Liste besteht
        const mode = textModes.get(q.id) || (listItemsOf(q.text) ? 'list' : 'text');
        const body = h('div.text-body');
        const show = (m) => {
          textModes.set(q.id, m);
          if (m === 'list') body.replaceChildren(listEditor(q.text, onText));
          else { const f = textArea(); f.firstChild.remove(); body.replaceChildren(...f.childNodes); }
        };
        show(mode);
        const modeSeg = seg([['text', [icon('file-pen-line'), ' Text']], ['list', [icon('list'), ' Liste']]], mode, show);
        if (q.layout === 'title' || q.layout === 'titelbild') {
          // Titelfolie: Der Text ist abschaltbar. Aus = kein Text gespeichert; der alte kommt beim Einschalten zurück.
          // Neue Folien (noch ohne Titel) zeigen das Feld, fertige mit Titel, aber ohne Text nicht.
          const on = !!plain(q.text).trim() || (!subOff.has(q.id) && !plain(q.title).trim()) || subOff.get(q.id) === null;
          const rest = [modeSeg, body];
          const input = h('input', { type: 'checkbox', role: 'switch', checked: on, 'aria-label': 'Text unter dem Titel' });
          const showSub = (v) => { for (const el of rest) el.hidden = !v; };
          input.addEventListener('change', () => {
            if (input.checked) { q.text = subOff.get(q.id) || q.text || ''; subOff.set(q.id, null); } // null = an, auch ohne Text
            else { subOff.set(q.id, q.text || ''); q.text = ''; }
            show(textModes.get(q.id) || mode); showSub(input.checked); changed({ list: false });
          });
          showSub(on);
          parts.push(h('div.field.text-field', h('label.lbl-row.sub-switch', { 'data-tour': 'ed.subtitle' }, h('span', 'Text unter dem Titel'), h('span.switch', input, h('i'))), modeSeg, body));
        } else parts.push(h('div.field.text-field', h('div.lbl-row', h('span', 'Text'), modeSeg), body));
      }
      const sizeText = h('span', sizeSum(q)), fmtSum = [];
      const L = slideLayout(q);
      if (L !== 'image' && q.valign && q.valign !== defaultVAlign(L)) fmtSum.push({ top: 'oben', middle: 'Mitte', bottom: 'unten' }[q.valign]);
      parts.push(sec('fmt', [icon('type'), ' Schrift & Darstellung'], h('span', sizeText, fmtSum.map((x) => [' · ', x])), [textFormat(q, () => { sizeText.textContent = sizeSum(q); }), ...lightControls(q)]));
      const summary = h('span'), controls = h('div.reveal-controls');
      refreshAnimations = animationControls(q, summary, controls);
      refreshAnimations();
      parts.push(sec('animations', [icon('sparkle'), ' Animationen'], summary, [controls]));
      // Zweites Bild: teilt sich die Bildfläche mit dem ersten (Bildspalte, „Bild“, Titelfolie); „Bild + Bild“ = nebeneinander
      const img2Box = h('div.field.img2-field', h('span', 'Zweites Bild'), imageEditor(q, { key: 'image2', creditKey: 'credit2', paste: false, drop: [icon('image'), ' Zweites Bild ablegen oder wählen'], onSet: () => { if (q.image2 && !['split', 'image', 'title', 'agenda', 'duo', 'titelbild'].includes(slideLayout(q))) { q.layout = plain(q.text).trim() ? 'split' : 'duo'; changed({ list: false }); drawInspector(); } } }));
      const show2 = !!q.image2 || q.layout === 'duo';
      const add2 = show2 ? null : h('button.btn.ghost', { type: 'button', onclick: () => { add2.remove(); img2Box.hidden = false; } }, icon('plus'), ' Zweites Bild');
      img2Box.hidden = !show2;
      const imgSum = q.image && q.image2 ? '2 Bilder' : q.image || q.image2 ? 'gesetzt' : 'ablegen, wählen oder Strg+V';
      if (!isSources(q)) parts.push(sec('img', [icon('image'), q.layout === 'duo' ? ' Bilder' : ' Bild'], imgSum, [imageEditor(q), add2, img2Box], !!q.image || !!q.image2 || ['split', 'image', 'duo', 'titelbild'].includes(q.layout)));
      const bgLook = h('div.bg-settings', { hidden: !q.bg });
      const bgSum = h('span');
      const updateBgSum = () => {
        bgSum.textContent = q.bg ? 'Kästen ' + (q.bgStyle === 'dark' ? 'dunkel' : 'hell') +
          (q.bgOverlay?.enabled ? ' · Overlay ' + (q.bgOverlay.color === 'white' ? 'weiß' : 'schwarz') : '') : 'füllt die ganze Folie';
      };
      const refreshBg = () => {
        bgLook.hidden = !q.bg;
        bgLook.replaceChildren();
        if (q.bg) bgLook.append(backgroundControls(q, (typing) => {
          updateBgSum();
          const bg = pvBox.querySelector('.s-bg');
          if (bg) applyBgOverlay(bg, q.bgOverlay);
          changed({ list: false, typing });
        }));
        updateBgSum();
      };
      refreshBg();
      parts.push(sec('bg', [icon('image'), ' Hintergrundbild'], bgSum,
        [imageEditor(q, { key: 'bg', creditKey: 'bgCredit', paste: false, drop: [icon('image'), ' Hintergrund ablegen oder wählen'], onSet: refreshBg }), bgLook], !!q.bg));
      if (q.at == null) {
      const [, end] = blockRange(sel);
      const attached = [];
      for (let j = sel + 1; j < end; j++) attached.push(j);
      parts.push(sec('qs', [icon('file-pen-line'), ' Fragen zur Folie'], attached.length ? `${attached.length} ${attached.length === 1 ? 'Frage' : 'Fragen'} · per „Aufgabe stellen“` : 'keine', [
        attached.length ? h('div', { style: { display: 'grid', gap: '6px' } }, attached.map((j) => h('button.btn', { type: 'button', style: { justifyContent: 'flex-start', whiteSpace: 'normal', textAlign: 'left' }, onclick: () => select(j) }, h('b', slideNo(Q(), j)), kindIcon(Q()[j]), ' ', itemCap(Q()[j])))) : null,
        // Beim Präsentieren startet jede Frage erst mit „Aufgabe stellen“ (Knopf unten rechts; bei mehreren mit Liste 1., 2., …)
        attached.length ? h('p.muted', { style: { margin: 0, fontSize: '.9em' } }, icon('play'), ' Beim Präsentieren startest du jede Frage mit „Aufgabe stellen“. Im eigenen Tempo kommen sie nach der Folie.') : null,
        h('button.btn' + (attached.length ? '' : '.primary'), { type: 'button', onclick: () => addDialog({ during: true, questionsOnly: true }) }, [icon('plus'), ' Frage zur Folie'])]));
      }
    } else {
      if (q.mini) {
        const game = MiniGames.games[q.mini];
        parts.push(h('div.field', h('b', game.name), h('p', game.rule), h('small.muted', game.team)));
        if (q.mini !== 'sprint') parts.push(h('div.field', h('span', 'Schwierigkeit'),
          seg([[0, 'Leicht'], [1, 'Mittel'], [2, 'Knifflig']], q.difficulty ?? 1, v => { q.difficulty = v; changed(); drawInspector(); })));
      } else if (QUIZ_KINDS.has(qKind(q))) {
        parts.push(h('label.toggle-row.quiz-row' + (isScored(q) ? '.on' : ''), { 'data-tour': 'ed.quiz' }, h('span', h('b', icon('trophy'), ' Als Quiz'), h('small', isScored(q) ? (q.type === 'estimate' ? 'Richtige Zahl, Punkte nach Nähe, Bestenliste' : q.type === 'ranking' ? 'Richtige Reihenfolge, Punkte und Bestenliste' : 'Richtige Antwort, Punkte und Bestenliste') : (q.type === 'ranking' ? 'Aus: Meinungsbild ohne richtige Reihenfolge' : q.type === 'estimate' ? 'Aus: nur die Verteilung der Schätzungen, ohne Punkte' : 'Aus: Abstimmung ohne richtig/falsch'))),
          switchEl(isScored(q), (v) => { setQuizMode(q, v); changed(); drawInspector(); })));
      }
      parts.push(richField(q.tf ? 'Aussage' : defaultTitle(q) ? 'Anweisung (optional)' : 'Frage', q.title, { placeholder: q.tf ? 'z. B. Wale sind Säugetiere.' : defaultTitle(q) || 'Deine Frage …', onInput: (v) => { q.title = v; changed({ typing: true, list: false }); } }));
      const light = lightControls(q);
      if (light.length) parts.push(sec('fmt', [icon('type'), ' Darstellung'], 'Akzent und Hintergrund', light));
      if (q.type === 'gap') parts.push(gapEditor(q, () => changed({ typing: true, list: false })));
      if (q.at != null) parts.push(stopField(q));
      else if (canDuring(sel)) {
        flow.push(h('label.toggle-row', h('span', icon('file-pen-line'), ' Schon während der Folie fragen'), switchEl(!!q.during, (v) => { if (v) q.during = true; else delete q.during; fixDuring(); changed(); drawInspector(); })));
        if (q.during) flowSum.push('während der Folie');
        if (q.during) {
          // Zeit für die Aufgabe: läuft ab „Aufgabe stellen“, danach endet sie von selbst (am Beamer im kleinen Fenster und groß)
          flow.push(h('div.field', h('span', icon('timer'), ' Zeit für die Aufgabe', h('small.muted', ' · läuft ab „Aufgabe stellen“')),
            seg([[0, 'Ohne'], [15, '15 s'], [30, '30 s'], [60, '1 min'], [120, '2 min']].concat(q.taskTime && ![15, 30, 60, 120].includes(q.taskTime) ? [[q.taskTime, `${q.taskTime} s`]] : []), q.taskTime || 0,
              (v) => { if (v) q.taskTime = v; else delete q.taskTime; changed({ list: false }); drawInspector(); })));
          if (q.taskTime) flowSum.push(q.taskTime >= 60 && q.taskTime % 60 === 0 ? `${q.taskTime / 60} min` : `${q.taskTime} s`);
        } else delete q.taskTime;
      }
      // Lesezeit: erst die Frage lesen, dann erscheinen die Antworten (nicht bei Fragen während einer Folie)
      if (!q.during) {
        flow.push(h('div.field', h('span', icon('book'), ' Lesezeit vor dem Antworten', h('small.muted', ' · im 3D-Modus zur Antwortzeit addiert')),
          seg([[0, 'Aus'], [5, '5 s'], [7, '7 s'], [10, '10 s']], q.readTime || 0, (v) => { if (v) q.readTime = v; else delete q.readTime; changed({ list: false }); drawInspector(); })));
        if (q.readTime) flowSum.push(`Lesezeit ${q.readTime} s`);
      }
      parts.push(sec('img', [icon('image'), ' Bild'], q.image ? 'gesetzt' : 'ablegen, wählen oder Strg+V', [imageEditor(q)], !!q.image));
      if (q.options && !q.mini) parts.push(h('div.field', { 'data-tour': 'ed.options' }, h('span', q.tf ? (q.type === 'quiz' ? 'Richtig ist …' : 'Antworten') : q.type === 'quiz' ? 'Antworten · ✓ = richtig' : q.type === 'ranking' ? (isScored(q) ? 'Richtige Reihenfolge · oben = Platz 1' : 'Zu sortieren') : q.type === 'match' ? 'Paare' : q.type === 'group' ? 'Gruppen und Karten' : 'Antworten'), optionEditor(q), q.tf ? null : optionSources(q)));
      if ((q.type === 'choice' || q.type === 'quiz') && !q.tf && !q.mini) parts.push(h('label.toggle-row', { 'data-tour': 'ed.multi' }, h('span', h('b', 'Mehrfachauswahl'), h('small', q.multi ? (isScored(q) ? 'Alle richtigen ankreuzen, Punkte anteilig. Ein falsches Kreuz hebt ein richtiges auf.' : 'Mehrere Antworten pro Person') : isScored(q) && q.correct.length > 1 ? 'Aus: eine der richtigen Antworten genügt' : 'Aus: eine Antwort pro Person')),
        switchEl(!!q.multi, (v) => { if (v || q.type === 'choice') q.multi = v; else delete q.multi; changed({ list: false }); drawInspector(); })));
      if (!q.mini && (q.type === 'choice' || q.type === 'quiz')) {
        flow.push(h('div.field', h('span', icon('choice'), ' Ergebnis am Beamer als'),
          seg([['auto', 'Automatisch'], ['col', [icon('chart-column'), ' Säulen']], ['bar', [icon('chart-bar'), ' Balken']]], q.chart || 'auto', (k) => { if (k === 'auto') delete q.chart; else q.chart = k; changed({ list: false }); drawInspector(); })));
        if (q.chart) flowSum.push(q.chart === 'col' ? 'Säulen' : 'Balken');
      }
      if (isScored(q)) {
        // Zeit und Höchstpunktzahl: richtig in der ersten Phase (graceMs) = volle Punkte, bis zum Ablauf der Zeit sinkt es auf die Hälfte
        const hint = h('p.muted.pts-hint');
        const scoreSum = h('span');
        const drawHint = () => {
          const p = q.points || PTS_DEFAULT, half = Math.round(p / 2), f = (n) => n.toLocaleString('de-DE');
          const tm = q.during ? q.taskTime : q.time;
          scoreSum.textContent = `${q.during ? '' : q.time ? `${q.time} s · ` : 'ohne Zeit · '}${f(p)} Punkte`;
          hint.textContent = tm ? `Richtig in den ersten ${Math.max(1, Math.floor(PlayerTest.graceMs(q, tm * 1000) / 1000))} s: ${f(p)} Punkte. Danach sinkt es bis zum Ablauf der Zeit auf ${f(half)}.`
            : `Ohne Zeit: jede richtige Antwort gibt die vollen ${f(p)} Punkte.`;
          if (q.type === 'estimate') hint.textContent += ' Bei Schätzfragen zusätzlich nach Nähe.';
          if (isPartial(q)) hint.textContent += { gap: ' Beim Lückentext anteilig je richtiger Lücke.', match: ' Anteilig je richtigem Paar.', group: ' Anteilig je richtig einsortierter Karte.', ranking: ' Anteilig je Eintrag auf dem richtigen Platz.', quiz: ' Bei Mehrfachauswahl anteilig je richtigem Kreuz.' }[q.type];
          if (isPartial(q) && q.time && !q.during && q.time < worldMinSec(q)) hint.textContent += ` Im 3D-Abenteuer gelten mindestens ${worldMinSec(q)} s, damit Zeit zum Laufen bleibt.`;
          if (q.mini === 'sprint') hint.textContent = 'Die drei Reaktionszeiten entscheiden den Platz. Für die Quizwertung sinken die Punkte mit der Gesamtzeit bis auf null bei 9.000 ms.';
        };
        const durations = q.mini === 'sprint' ? [0, 30, 45, 60, 90, 120] : [0, 5, 10, 15, 20, 30, 45, 60, 90, 120, 180];
        const t = q.during ? null : h('select.input', {});
        const drawOpts = () => { // auch Zeiten aus Importen und von der KI anzeigen
          const list = durations.includes(q.time || 0) ? durations : [...durations, q.time].sort((a, b) => a - b);
          t.replaceChildren(...list.map((s) => h('option', { value: s, selected: s === (q.time || 0) }, s ? `${s} s` : 'ohne Zeit')));
        };
        if (t) { drawOpts(); drawTime = () => { drawOpts(); drawHint(); }; }
        if (t) t.addEventListener('change', () => { q.time = Number(t.value); changed({ list: false }); drawHint(); });
        const pIn = h('input.input.pts-in', { type: 'number', min: 1, max: PTS_MAX, step: 1, inputmode: 'numeric', value: q.points || PTS_DEFAULT, list: 'pts-presets', 'aria-label': 'Höchstpunktzahl' });
        pIn.addEventListener('change', () => {
          const n = Math.round(Number(pIn.value));
          if (!Number.isFinite(n) || n < 1) { pIn.value = q.points || PTS_DEFAULT; return; }
          const v = Math.min(PTS_MAX, n);
          pIn.value = v;
          if (v === PTS_DEFAULT) delete q.points; else q.points = v;
          changed({ list: false }); drawHint();
        });
        drawHint();
        parts.push(sec('score', q.during ? [icon('trophy'), /*@title*/' Punkte'] : [icon('timer'), ' Zeit & Punkte'], scoreSum, [h('div.settings-row', t ? h('label.field', h('span', 'Zeit'), t) : null, h('label.field', h('span', icon('trophy'), ' Punkte (max.)'), pIn,
          h('datalist#pts-presets', [1, 2, 3, 5, 10, 15, 20, 30, 50, 100].map((n) => h('option', { value: n }))))), hint]));
      }
      if (q.type === 'scale') {
        const mk = (label, key, min, max) => {
          const s = h('select.input', {}, Array.from({ length: max - min + 1 }, (_, i) => h('option', { value: min + i, selected: min + i === q[key] }, String(min + i))));
          s.addEventListener('change', () => { q[key] = Number(s.value); if (q.max <= q.min) q.max = Math.min(10, q.min + 1); changed({ list: false }); drawInspector(); });
          return h('label.field', h('span', label), s);
        };
        const lab = (i, ph) => {
          const inp = h('input.input', { value: q.labels[i], maxlength: 60, placeholder: ph, 'data-endlabel': i });
          inp.addEventListener('input', () => { q.labels[i] = inp.value; markPreset(); changed({ typing: true, list: false }); });
          return h('label.field', h('span', i ? `Text rechts · bei ${q.max}` : `Text links · bei ${q.min}`), inp);
        };
        // Vorlagen für die Endtexte: antippen setzt beide Felder (danach frei änderbar)
        const presetBox = h('div.preset-chips', { role: 'group', 'aria-label': 'Vorlagen für die Endtexte' }, SCALE_PRESETS.map(([a, b]) => h('button.preset-chip', {
          type: 'button', 'data-a': a, 'data-b': b,
          onclick: () => { q.labels = [a, b]; changed({ list: false }); insp.querySelectorAll('input[data-endlabel]').forEach((el) => { el.value = q.labels[Number(el.dataset.endlabel)]; }); markPreset(); },
        }, `${a} – ${b}`)));
        function markPreset() { presetBox.querySelectorAll('.preset-chip').forEach((c) => c.classList.toggle('on', c.dataset.a === q.labels[0] && c.dataset.b === q.labels[1])); }
        markPreset();
        parts.push(h('label.toggle-row', h('span', h('b', icon('list'), ' Mehrere Aussagen'), h('small', q.statements ? 'Jede Aussage bekommt einen eigenen Schieberegler' : 'Aus: eine einzelne Skala')),
          switchEl(!!q.statements, (v) => {
            if (v) { q.statements = ['', '', '']; if (!q.labels[0] && !q.labels[1]) q.labels = ['Ablehnung', 'Zustimmung']; } else delete q.statements;
            changed(); drawInspector();
          })));
        parts.push(h('div.settings-row', mk('Von', 'min', 0, 9), mk('Bis', 'max', q.min + 1, 10)));
        parts.push(h('div.field.end-labels', h('span', 'Texte an den Enden der Skala'),
          h('div.settings-row', lab(0, q.statements ? 'Ablehnung' : 'gar nicht'), lab(1, q.statements ? 'Zustimmung' : 'sehr')),
          presetDetails(presetBox)));
        if (q.statements) parts.push(h('div.field', h('span', `Aussagen · ${q.statements.length} von ${MAX_STATEMENTS}`), statementEditor(q)));
      }
      if (q.type === 'estimate') {
        // Schätzfrage: Bereich, richtige Zahl, Einheit, Nachkommastellen
        const refit = () => { if (q.rangeAuto && !EstRange.fits(q)) Object.assign(q, EstRange.roll(q)); };
        const num = (label, key, ph) => {
          const inp = h('input.input', { value: q[key] == null ? '' : String(q[key]).replace('.', DEC), inputmode: 'decimal', placeholder: ph, 'aria-label': label });
          inp.addEventListener('change', () => {
            const n = parseNum(inp.value, 9) ?? NaN;
            if (!inp.value.trim() || !Number.isFinite(n)) { inp.classList.remove('shake'); void inp.offsetWidth; inp.classList.add('shake'); inp.value = q[key] == null ? '' : String(q[key]).replace('.', DEC); return; }
            q[key] = n;
            if (q.rangeAuto) q.correct = Math.max(-EstRange.MAX, Math.min(EstRange.MAX, n));
            else {
              if (q.max <= q.min) q.max = q.min + 1;
              if (q.correct < q.min) q.correct = q.min;
              if (q.correct > q.max) q.correct = q.max;
            }
            refit();
            changed({ list: false }); drawInspector();
          });
          return h('label.field', h('span', label), inp);
        };
        const unit = h('input.input', { value: q.unit || '', maxlength: 20, placeholder: 'z. B. m, km, €, Jahr' });
        unit.addEventListener('input', () => { q.unit = unit.value; changed({ typing: true, list: false }); });
        unit.addEventListener('change', () => { if (q.rangeAuto) { refit(); changed({ list: false }); drawInspector(); } });
        const decSel = h('select.input', {}, [0, 1, 2, 3].map((n) => h('option', { value: n, selected: n === (q.decimals || 0) }, n ? `${n} Nachkommastelle${n > 1 ? 'n' : ''}` : 'Ganze Zahlen')));
        decSel.addEventListener('change', () => { q.decimals = Number(decSel.value); if (q.rangeAuto) { const f = 10 ** q.decimals; q.correct = Math.round(q.correct * f) / f; refit(); } changed({ list: false }); if (q.rangeAuto) drawInspector(); });
        const sc = isScored(q);
        parts.push(h('div.settings-row', sc ? num('Richtige Zahl', 'correct', '8848') : null, h('label.field', h('span', 'Einheit'), unit)));
        parts.push(h('div.settings-row', h('label.field', h('span', 'Genauigkeit'), decSel)));
        if (sc) {
          const say = (n) => fmtNum(n, q.decimals || 0) + (q.unit ? ' ' + q.unit : '');
          parts.push(h('div.field', { 'data-tour': 'ed.range' }, h('span', 'Bereich der Skala'),
            seg([[1, 'Automatisch'], [0, 'Selbst festlegen']], q.rangeAuto ? 1 : 0, (v) => { if (v) { q.rangeAuto = true; refit(); } else delete q.rangeAuto; changed({ list: false }); drawInspector(); }),
            q.rangeAuto ? h('small.muted', `Bei jedem Start neu, zum Beispiel ${fmtNum(q.min, q.decimals || 0)} bis ${say(q.max)}. So liegt die Lösung mal weiter links, mal weiter rechts.`) : null));
        }
        if (!q.rangeAuto) parts.push(h('div.settings-row', num('Von', 'min', '0'), num('Bis', 'max', '10000')));
        if (sc) parts.push(h('p.muted', { style: { margin: '0', fontSize: '.85rem' } }, 'Punkte nach Nähe (Glockenkurve): genau = volle Punkte, 5 % des Bereichs daneben ≈ 70 %, 10 % ≈ 25 %, ab 15 % = 0. Bis 3 % Abweichung gilt als „Volltreffer“.'));
      }
      if (q.type === 'wordcloud' || q.type === 'open') {
        const s = h('select.input', {}, [1, 2, 3, 4, 5].map((n) => h('option', { value: n, selected: n === q.maxEntries }, `${n} pro Person`)));
        s.addEventListener('change', () => { q.maxEntries = Number(s.value); changed({ list: false }); });
        parts.push(h('div.settings-row', h('label.field', h('span', q.type === 'wordcloud' ? (q.repeat ? 'Begriffe je Absenden' : 'Begriffe') : 'Antworten'), s)));
        if (q.type === 'wordcloud') {
          parts.push(h('label.toggle-row', h('span', h('b', icon('repeat'), ' Immer wieder senden'), h('small', ' – nach dem Absenden gleich weitere Begriffe')),
            switchEl(!!q.repeat, (v) => { if (v) q.repeat = true; else delete q.repeat; changed({ list: false }); drawInspector(); })));
        }
      }
    }
    // Timer für diese Folie: steht beim Präsentieren oben rechts bereit (nur vorne), startet per Klick
    {
      const on = !!q.hostTimer;
      const row = h('label.toggle-row', { title: 'Beim Präsentieren steht oben rechts ein Timer bereit – nur vorne sichtbar, du startest ihn per Klick (und kannst die Zeit vorher noch ändern).' },
        h('span', h('b', icon('timer'), ' Timer auf dieser Folie'), h('small', ' – oben rechts, startet per Klick')),
        switchEl(on, (v) => { if (v) q.hostTimer = store.get('ms:toolTimer', 300); else delete q.hostTimer; changed({ list: false }); drawInspector(); drawPreview(); }));
      flow.push(row);
      if (on) flowSum.push(`Timer ${Math.floor(q.hostTimer / 60)}:${String(q.hostTimer % 60).padStart(2, '0')}`);
      if (on) {
        const mIn = h('input.input.ht-in', { type: 'number', min: 0, max: 99, inputmode: 'numeric', 'aria-label': 'Minuten', value: Math.floor(q.hostTimer / 60) });
        const sIn = h('input.input.ht-in', { type: 'number', min: 0, max: 59, step: 5, inputmode: 'numeric', 'aria-label': 'Sekunden', value: String(q.hostTimer % 60).padStart(2, '0') });
        const apply = () => { const s = Math.max(5, Math.min(5999, (parseInt(mIn.value, 10) || 0) * 60 + Math.min(59, parseInt(sIn.value, 10) || 0))); q.hostTimer = s; store.set('ms:toolTimer', s); changed({ list: false }); drawPreview(); };
        [mIn, sIn].forEach((el) => el.addEventListener('change', () => { apply(); drawInspector(); }));
        const chips = [[30, '30 s'], [60, '1 min'], [120, '2 min'], [300, '5 min'], [600, '10 min'], [900, '15 min']]
          .map(([s, l]) => h('button.tt-chip' + (q.hostTimer === s ? '.on' : ''), { type: 'button', onclick: () => { q.hostTimer = s; store.set('ms:toolTimer', s); changed({ list: false }); drawInspector(); drawPreview(); } }, l));
        flow.push(h('div.ht-set', h('div.ht-time', mIn, h('span', ':'), sIn, h('small', 'Min : Sek')), h('div.tt-chips.ht-chips', chips)));
      }
    }
    // Material auf dieser Folie: beim Präsentieren steht je Material ein Teilen-Symbol auf der Folie (nur vorne)
    {
      const ms = survey.materials || [];
      const on = new Set(q.material || []);
      if (on.size) flowSum.push(on.size === 1 ? '1 Material' : `${on.size} Materialien`);
      flow.push(h('div.mat-insp',
        h('div.mat-insp-h', h('span', h('b', icon('paperclip'), ' Material auf der Folie'), h('small', 'Symbol zum direkten Teilen')),
          h('button.btn.small.ghost', { type: 'button', onclick: materialDialog }, ms.length ? 'Verwalten' : [icon('plus'), ' Material'])),
        ms.length ? h('div.mat-chips', ms.map((x) => (x.kind === 'file' && !filesOn() ? h('button.mat-chip.locked' + (on.has(x.id) ? '.on' : ''), {
          type: 'button', disabled: !on.has(x.id), 'aria-pressed': String(on.has(x.id)),
          title: 'Gesperrt – Dateien lassen sich nicht teilen (Einstellung der Admin)' + (on.has(x.id) ? '. Klick nimmt es von der Folie.' : ''),
          onclick: () => { const cur = (q.material || []).filter((y) => y !== x.id); if (cur.length) q.material = cur; else delete q.material; changed({ list: false }); drawInspector(); drawPreview(); },
        }, matTile(x, '.sm'), h('span', x.title), h('i.mat-chip-ck', icon('lock'))) : h('button.mat-chip' + (on.has(x.id) ? '.on' : ''), {
          type: 'button', 'aria-pressed': String(on.has(x.id)), title: on.has(x.id) ? 'Von dieser Folie nehmen' : 'Auf diese Folie legen',
          onclick: () => {
            const cur = (q.material || []).filter((y) => y !== x.id);
            if (!on.has(x.id)) cur.push(x.id);
            if (cur.length) q.material = cur.slice(0, 10); else delete q.material;
            changed({ list: false }); drawInspector(); drawPreview();
          } }, matTile(x, '.sm'), h('span', x.title), h('i.mat-chip-ck', icon(on.has(x.id) ? 'check' : 'plus'))))))
          : h('small.muted.mat-hint', 'Hänge PDFs, Dokumente oder Links an die Präsentation – dann legst du sie hier auf die Folie und teilst sie beim Präsentieren per Klick.')));
    }
    parts.push(sec('flow', q.type === 'content' || q.type === 'video' ? [icon('settings'), ' Timer & Material'] : [icon('settings'), ' Ablauf & Anzeige'], flowSum.length ? flowSum.join(' · ') : 'Standard', flow));
    const notes = h('textarea.input', { rows: 4, maxlength: 3000, placeholder: 'Nur für dich (Referentenansicht)', 'aria-label': 'Notizen' });
    notes.value = q.notes || '';
    notes.addEventListener('input', () => { if (notes.value) q.notes = notes.value; else delete q.notes; changed({ typing: true, list: false }); });
    if (isScored(q) && !q.mini) parts.push(didacticSec(q, sec));
    parts.push(sec('notes', [icon('notes'), ' Notizen'], q.notes ? plain(q.notes).slice(0, 40) + (q.notes.length > 40 ? ' …' : '') : 'nur für dich', [notes], !!q.notes));
    inspHead.replaceChildren(parts[0]);
    insp.replaceChildren(...parts.slice(1));
  }

  function settingsDialog() {
    // Design-Kacheln: Vorschau mit der ersten Folie (oder einer Beispiel-Titelfolie) in jedem Design
    const designBox = h('div.design-pick', { 'data-tour': 'set.design' });
    const sample = () => {
      const f = Q().find((q) => q.type === 'content' && !q.bg);
      return f || { type: 'content', layout: 'title', title: survey.title || 'Titel der Präsentation', text: 'Untertitel' };
    };
    const groundBox = h('div');
    const pick = (k, redraw = true) => { if (k) survey.design = k; else delete survey.design; changed(); if (redraw) drawDesigns(); drawInspector(); };
    function drawDesigns() {
      const q = sample();
      const cur = () => designKey(survey.design) || '';
      const prev = (k) => miniStage(q, { theme: survey.theme, design: (cur() === k ? survey.design : freshDesign(k)) || null });
      const tiles = [['', 'Ohne Design', 'Rahmen in deiner Farbe']].concat(DESIGN_LIST).map(([k, label, sub]) => h('button.design-tile' + (cur() === k ? '.on' : ''), {
        type: 'button', 'aria-pressed': String(cur() === k), title: sub, 'data-k': k,
        onclick: () => {
          if (cur() === k) return;
          pick(freshDesign(k), false);
          for (const t of tiles) { const on = t.dataset.k === k; if (on || t.matches('.on')) t.firstElementChild.replaceChildren(prev(t.dataset.k)); t.classList.toggle('on', on); t.setAttribute('aria-pressed', String(on)); } // Kacheln bleiben stehen, die Taste gleitet
          drawGround();
        },
      }, h('div.design-prev', prev(k)), h('b', label), h('small', sub)));
      designBox.replaceChildren(...tiles);
      drawGround();
    }
    function drawGround() {
      groundBox.replaceChildren(...[groundPick(survey.design, pick)].filter(Boolean));
    }
    drawDesigns();
    modal((close) => [
      h('h2', icon('settings'), ' Einstellungen'),
      h('div.field', h('span', 'Farbe'), h('div.theme-dots', { 'data-tour': 'set.color' }, THEME_LIST.map(([k, label, a, b]) => h('button.theme-dot' + (survey.theme === k ? '.on' : ''), {
        type: 'button', title: label, 'aria-label': label, autofocus: survey.theme === k, /* oben beginnen, sonst scrollt der Fokus zum Schalter unten */ style: { '--a': a, '--b': b },
        onclick: (e) => { survey.theme = k; [...e.currentTarget.parentNode.children].forEach((x) => x.classList.toggle('on', x === e.currentTarget)); changed(); drawDesigns(); },
      })))),
      h('div.field', h('span', 'Design der Folien'), designBox, groundBox),
      h('label.toggle-row', { 'data-tour': 'set.levels' }, h('span', icon('sliders-horizontal'), ' Schwierigkeitsstufen', h('small.muted.set-sub', 'Grundlegend · Leicht · Mittel · Schwer – je Stufe eigene Fragen')),
        switchEl(!!survey.levels, (v) => { close(); if (v) levelsOnDialog(); else levelsOffDialog(); })),
      h('div.row-between', { style: { justifyContent: 'flex-end' } }, h('button.btn.primary', { onclick: close }, 'Fertig')),
    ], { tour: noTour ? null : 'settings', x: true });
  }

  // ---- Schwierigkeitsstufen
  const lvBar = h('div.ed-levels', { 'data-tour': 'ed.levels', role: 'tablist', 'aria-label': 'Schwierigkeitsstufen' });
  const lvName = (l) => `„${LEVEL_LABELS[l]}“`;
  function drawLevels() {
    lvBar.hidden = !pools;
    if (!pools) return;
    lvBar.replaceChildren(
      h('span.ed-lv-k', 'Stufe'),
      h('div.ed-lv-tabs', LEVEL_LABELS.map((name, l) => {
        const n = pools[l].length;
        return h('button.ed-lv' + (l === lv ? '.on' : '') + (n ? '' : '.empty'), {
          type: 'button', role: 'tab', 'aria-selected': String(l === lv), style: { '--lc': LEVEL_COLORS[l] },
          title: n ? `Stufe ${name}: ${n} ${n === 1 ? 'Element' : 'Elemente'}` : `Stufe ${name} anlegen`,
          onclick: () => switchLevel(l),
          onkeydown: (e) => { if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { e.preventDefault(); e.stopPropagation(); const t = lvBar.querySelectorAll('.ed-lv')[(l + (e.key === 'ArrowRight' ? 1 : 3)) % 4]; t && t.focus(); } },
        }, lvSig(l), h('span.ed-lv-n', name), h('b.ed-lv-c', n ? String(n) : '+'));
      })),
      h('button.btn.icon.ghost.ed-lv-more', { type: 'button', title: 'Stufen verwalten', 'aria-label': 'Stufen verwalten', 'aria-haspopup': 'menu', onclick: (e) => menuAt(e.currentTarget, [
        pools.some((p, l) => l !== lv && p.length) ? ['⧉', `Stufe ${lvName(lv)} aus anderer Stufe neu füllen …`, () => fillLevelDialog(lv, true)] : null,
        pools.some((p, l) => l !== lv && p.length) ? [icon('brush'), `Stufe ${lvName(lv)} leeren`, () => clearLevel(lv), true] : null,
        [icon('sliders-horizontal'), 'Stufen ausschalten …', () => levelsOffDialog()],
      ].filter(Boolean)) }, icon('ellipsis')));
    talk?.marks();
  }
  function switchLevel(l, { fresh = false } = {}) {
    if (!pools) return;
    if (!pools[l].length && !fresh) { fillLevelDialog(l); return; }
    const focused = lvBar.contains(document.activeElement);
    selOf[lv] = sel;
    lv = l;
    survey.questions = pools[lv];
    sel = fresh ? 0 : Math.min(selOf[lv], Q().length - 1);
    drawAll();
    const t = lvBar.querySelector('.ed-lv.on');
    if (t) { t.scrollIntoView({ block: 'nearest', inline: 'nearest' }); if (focused) t.focus({ preventScroll: true }); }
  }
  /** leere Stufe anlegen (oder die offene neu füllen): Fragen einer anderen Stufe kopieren oder leer beginnen */
  function fillLevelDialog(l, replace = false) {
    const from = pools.map((p, k) => [k, p.length]).filter(([k, n]) => k !== l && n);
    const fill = (k) => {
      const copy = k == null ? [blankQuestion('choice')] : JSON.parse(JSON.stringify(pools[k])).map((q) => ({ ...q, id: uid() }));
      pools[l].splice(0, pools[l].length, ...copy);
      if (l === lv) { sel = 0; changed(); drawAll(); } else { changed({ list: false }); switchLevel(l, { fresh: true }); }
      if (k != null) toast(`${copy.length} Elemente aus ${lvName(k)} kopiert – jetzt für ${lvName(l)} anpassen`, 'ok');
    };
    modal((close) => [
      h('h2', replace ? `Stufe ${lvName(l)} neu füllen` : h('span.lv-h', lvSig(l), ` Stufe ${lvName(l)} anlegen`)),
      h('p.muted', replace
        ? `Die ${pools[l].length} Elemente dieser Stufe werden durch eine Kopie ersetzt (rückgängig mit Strg+Z).`
        : 'Diese Stufe hat noch keine Fragen. Kopiere die Fragen einer anderen Stufe als Ausgangspunkt und passe sie an – oder beginne leer.'),
      h('div.lv-from', from.map(([k, n]) => h('button.lv-from-btn', { type: 'button', style: { '--lc': LEVEL_COLORS[k] }, onclick: () => { close(); fill(k); } },
        lvSig(k), h('span', h('b', `Von ${lvName(k)} kopieren`), h('small', `${n} ${n === 1 ? 'Element' : 'Elemente'}`))))),
      h('div.row-between', { style: { justifyContent: 'flex-end', gap: '8px', flexWrap: 'wrap' } },
        h('button.btn', { onclick: close }, 'Abbrechen'),
        replace ? null : h('button.btn.primary', { onclick: () => { close(); fill(null); } }, [icon('plus'), ' Leer beginnen'])),
    ]);
  }
  function clearLevel(l) {
    const before = snap();
    pools[l].length = 0;
    lv = pools.findIndex((p) => p.length);
    survey.questions = pools[lv];
    sel = Math.min(selOf[lv], Q().length - 1);
    changed(); drawAll();
    undoToast(`Stufe ${lvName(l)} geleert`, () => { undo.push(snap()); restore(before); });
  }
  function levelsOnDialog() {
    const n = Q().length;
    const turnOn = (l) => {
      survey.levels = true;
      for (const q of Q()) q.lvl = l;
      lv = l;
      split(survey.questions);
      changed(); drawAll();
      toast(`Stufen an – deine Fragen liegen in ${lvName(l)}. Weitere Stufen oben anlegen.`, 'ok');
    };
    modal((close) => [
      h('h2', icon('sliders-horizontal'), ' Schwierigkeitsstufen'),
      h('p', 'Du erstellst für dieses Quiz bis zu vier Fassungen – ', h('b', 'Grundlegend, Leicht, Mittel, Schwer'), ' – jede mit eigenen Fragen. Beim Starten wählst du, welche Stufe ‹der Kurs› spielt.'),
      h('p.muted', `Zu welcher Stufe gehören die vorhandenen ${n} ${n === 1 ? 'Element' : 'Elemente'}?`),
      h('div.lv-from', LEVEL_LABELS.map((name, l) => h('button.lv-from-btn' + (l === 2 ? '.on' : ''), { type: 'button', style: { '--lc': LEVEL_COLORS[l] }, onclick: () => { close(); turnOn(l); } },
        lvSig(l), h('span', h('b', name), l === 2 ? h('small', 'üblich für ein bestehendes Quiz') : null)))),
      h('div.row-between', { style: { justifyContent: 'flex-end' } }, h('button.btn', { onclick: close }, 'Abbrechen')),
    ]);
  }
  function levelsOffDialog() {
    if (!pools) return;
    const used = pools.map((p, l) => [l, p.length]).filter(([, n]) => n);
    const turnOff = (keep) => {
      const before = snap();
      const list = keep == null ? fullQ() : pools[keep];
      for (const q of list) delete q.lvl;
      survey.levels = false;
      split(list.length ? list : [blankQuestion('choice')]);
      sel = 0;
      changed(); drawAll();
      undoToast('Stufen ausgeschaltet', () => { undo.push(snap()); restore(before); });
    };
    modal((close) => [
      h('h2', icon('sliders-horizontal'), ' Stufen ausschalten'),
      h('p.muted', 'Danach ist es wieder ein Quiz ohne Stufen. Welche Fragen sollen bleiben?'),
      h('div.lv-from',
        used.map(([l, n]) => h('button.lv-from-btn', { type: 'button', style: { '--lc': LEVEL_COLORS[l] }, onclick: () => { close(); turnOff(l); } },
          lvSig(l), h('span', h('b', `Nur ${lvName(l)} behalten`), h('small', `${n} ${n === 1 ? 'Element' : 'Elemente'} – die anderen Stufen werden entfernt`)))),
        used.length > 1 ? h('button.lv-from-btn', { type: 'button', onclick: () => { close(); turnOff(null); } },
          h('span.lv-all', '∑'), h('span', h('b', 'Alle zusammenführen'), h('small', `${used.reduce((a, [, n]) => a + n, 0)} Elemente nacheinander`))) : null),
      h('div.row-between', { style: { justifyContent: 'flex-end' } }, h('button.btn', { onclick: close }, 'Abbrechen')),
    ]);
  }

  /** Menü „⋯“ im Kopf, aufgebaut wie das Konto-Menü: Kopf mit Titel, dann Einträge mit Symbolkachel */
  /** Schmaler Kopf (Smartphone): Was dort keinen Platz hat (.ed-wide), steht im Menü */
  function narrowItems() {
    const top = $('.ed-top'), set = top?.querySelector('.ed-set'), help = top?.querySelector('.right > .tour-help');
    if (!set || set.offsetWidth) return [];
    return [
      { ic: icon('settings'), label: 'Einstellungen', hint: 'Farbe, Design und Stufen', tone: 'blue', tour: 'ed.set.menu', fn: settingsDialog },
      others.length ? { ic: icon('people'), label: 'Gerade dabei', hint: others.map((e) => e.ini || initials(e.name)).join(', '), tone: 'teal', fn: () => whoDialog() } : null,
      redo.length ? { ic: icon('redo-2'), label: /*@redo*/'Wiederholen', hint: 'Zurückgenommenes wiederherstellen', tone: 'gold', fn: () => redoAct() } : null,
      help ? { ic: h('span.mr-q', '?'), label: 'Tutorial starten', hint: 'Diese Ansicht erklären', tone: 'gold', fn: () => { top.querySelector('.ed-more').focus(); help.click(); } } : null,
    ];
  }
  function moreItems(btn) {
    const own = !pupil && !access.shared;
    const join = pupil ? null : sessionJoinItem(btn, flush), free = canKi ? kiItem(ki, drawKi) : null;
    return [
      pupil ? null : { ic: icon('sparkle'), label: 'Mit KI ergänzen', hint: 'Folien oder Fragen entwerfen', tone: 'ai', tour: 'ed.ai', fn: () => aiDialog({ mode: 'append', slides: hasSlides(), onItems: appendItems }) },
      own ? { ic: icon('share-2'), label: 'Teilen', hint: 'Gemeinsam bearbeiten oder Kopie', tone: 'blue', tour: 'ed.share', fn: async () => { await flush(); shareDialog({ ...survey, questions: fullQ() }); } } : null,
      (pupil && !user.local) || access.shared || survey.folder ? null : { ic: icon('download'), label: 'Als Datei sichern', hint: 'Präsentation herunterladen', tone: 'teal', tour: 'ed.export', fn: async () => {
        await flush();
        await saveSurveyFile({ ...survey, questions: fullQ() }, btn);
      } },
      pupil ? null : { ic: icon('copy'), label: 'Kopie in meine Präsentationen', hint: 'Eigene Fassung öffnen', tone: 'gold', fn: async () => { await flush(); const c = await copyToMine(survey.id, 'Deine Kopie ist geöffnet – sie liegt in deinen Präsentationen'); if (c) go('#/edit/' + c.id); } },
      free ? { ic: icon('plug'), label: free[1], hint: kiOpen(ki) ? 'Zugriff sofort beenden' : 'Ansehen und ändern erlauben', tone: 'pink', fn: free[2] } : null,
      join ? { ic: join[0], label: join[1], hint: 'Mit Code oder QR-Code', tone: 'brand', fn: join[2] } : null,
      ...narrowItems(),
      ...(!pupil && access.shared ? [null, { ic: icon('log-out'), label: 'Zusammenarbeit verlassen', tone: 'red', fn: async () => { await flush(); if (await leaveShared(survey.id, survey.title)) go('#/'); } }] : []),
    ];
  }
  function moreMenu(btn) {
    const n = fullQ().length, items = moreItems(btn), end = access.shared && !pupil ? items.splice(-2) : [];
    menuAt(btn, [h('div.menu-head', h('b', plain(survey.title) || 'Ohne Titel'), h('small', `${n} ${n === 1 ? 'Element' : 'Elemente'}`), survey.folder ? h('small.ed-code', pi ? 'Euer Code: ' : 'Gruppencode: ', h('b', pi ? pi.code : survey.pupilCode)) : null, access.shared ? h('small.ed-code', /*@owner*/'von ' + access.ownerName) : null), ...items.filter(Boolean), ...end]);
  }

  function drawAll() { edAccent(); drawList(); drawInspector(); drawPreview(); drawWho(); announce(); }

  onKey((e) => {
    if ($('.modal-bg')) return;
    const mod = e.ctrlKey || e.metaKey;
    const k = e.key.toLowerCase();
    if (mod && k === 's') { e.preventDefault(); flush().then(() => toast('Gespeichert', 'ok')); return; }
    if (mod && k === 'z' && !isTyping(e)) { e.preventDefault(); if (e.shiftKey) redoAct(); else undoAct(); return; }
    if (mod && k === 'y' && !isTyping(e)) { e.preventDefault(); redoAct(); return; }
    if (mod && k === 'd') { e.preventDefault(); duplicate(); return; }
    if (mod && (k === 'm' || e.key === 'Enter')) { e.preventDefault(); addDialog(); return; }
    if (e.altKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) { e.preventDefault(); moveSel(e.key === 'ArrowUp' ? -1 : 1); return; }
    if (isTyping(e)) return;
    if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') { e.preventDefault(); select(sel - 1); }
    else if (e.key === 'ArrowDown' || e.key === 'ArrowRight') { e.preventDefault(); select(sel + 1); }
    else if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); removeSel(); }
  });

  if (typeof editorTalk === 'function' && !window.LocalWork) {
    talk = editorTalk({
      sid: () => survey.id, pupil, folder: !!survey.folder, mine: !pupil && !access.shared, team: () => !!(access.shared || access.members || others.length),
      style: () => [survey.theme, survey.design], cur: curId, ini: () => (editorName ? initials(editorName) : ''), host: () => app.querySelector('.ed2'),
      find: (id) => {
        for (const [l, p] of (pools || [Q()]).entries()) { const i = p.findIndex((q) => q.id === id); if (i >= 0) return { no: slideNo(p, i), level: pools && l !== lv ? LEVEL_LABELS[l] : '' }; }
        return null;
      },
      go: (id) => {
        const l = pools ? pools.findIndex((p) => p.some((q) => q.id === id)) : -1;
        if (l >= 0 && l !== lv) { selOf[l] = pools[l].findIndex((q) => q.id === id); switchLevel(l); }
        const i = Q().findIndex((q) => q.id === id);
        if (i >= 0) select(i);
      },
      items: () => [...list.querySelectorAll('.ed-item')].map((el, i) => [el, Q()[i]?.id]),
      levels: () => (pools ? [...lvBar.querySelectorAll('.ed-lv')].map((el, l) => [el, pools[l].map((q) => q.id)]) : []),
    });
    cleanup.push(() => talk.destroy());
  }
  undoBtn.disabled = true; redoBtn.disabled = true;
  Splash.arrive(); // ohne view() gezeichnet
  app.replaceChildren(
    h('header.t-top.ed-top' + (window.LocalWork ? '.local-header' : ''),
      h('div.ed-left', { 'data-tour': 'ed.title' },
        h('button.btn.icon.ghost', { title: window.LocalWork ? 'Zu deinen Präsentationen' : pupil ? 'Zu euren Präsentationen' : 'Zurück', 'aria-label': 'Zurück', onclick: async () => { await flush(); go(survey.folder && !pupil ? '#/folder/' + survey.folder : pupil ? '#/' : dirHash(lastDir)); } }, icon('arrowLeft')),
        titleInput, saveState, kiSlot),
      h('div.right',
        survey.folder ? h('span.pupil-chip.ed-wide', { title: pi ? `Euer Code – damit kommt ihr wieder an diese Präsentation (${pi.group})` : `Gruppe: ${survey.group}` }, h('span.hide-sm', pi ? icon('key-round') : icon('people')), pi ? pi.code : survey.pupilCode) : null,
        access.shared ? h('span.team-badge.from.ed-team.ed-wide', { title: `Gemeinsame Präsentation – gehört ${access.ownerName}, nicht deiner Sammlung` }, icon('people'), h('span.hide-sm', ' von ' + access.ownerName)) : null,
        whoBar, talk?.btn, undoBtn, redoBtn,
        noTour ? null : tourBtn('editor'),
        h('button.btn.icon.ghost.ed-wide.ed-set', { 'data-tour': 'ed.settings', title: 'Einstellungen', 'aria-label': 'Einstellungen', onclick: settingsDialog }, icon('settings')),
        h('button.btn.icon.ghost.ed-more' + (moreItems().some(Boolean) ? '' : '.ed-slim'), { 'data-tour': 'ed.more', title: 'Mehr', 'aria-label': 'Weitere Aktionen', 'aria-haspopup': 'menu', onclick: (e) => moreMenu(e.currentTarget) }, icon('ellipsis')),
        window.LocalWork && !LocalWork.live() ? h('button.btn.hide-sm', { 'data-tour': 'ed.hand', title: 'Abgeben', 'aria-label': 'Abgeben', onclick: async () => { await flush(); if (!dirty) window.LocalWork.hand(survey.id); } }, icon('send'), h('span.hide-sm', ' Abgeben'))
        : null,
        h('button.btn.primary', { 'data-tour': 'ed.present', onclick: async () => {
          await flush();
          const all = fullQ();
          startDialog({ deck: { ...survey, questions: all }, id: survey.id, title: survey.title, types: [...new Set(all.map((q) => q.type))], quiz: all.some(isScored), quizCounts:(pools || [all]).map(p=>p.filter(isScored).length), w3big: all.filter(w3TooMany).length, ...(pools ? { levels: pools.map((p) => p.length), level: lv } : {}) });
        } }, playIcon(), h('span.hide-sm', ' Präsentieren')))),
    survey.blocked ? h('p.adm-warn.ed-blocked', { role: 'status' }, icon('ban'), ` Diese Präsentation wurde von der Administration gesperrt und lässt sich nicht starten oder teilen. Grund: ${survey.blocked}`) : '',
    lvBar,
    glideSegs(h('main.ed2', h('div.ed-side', listHead, list), h('div.ed-main', h('div.ed-center', whoHere, pvBox, talk?.note, notesBox), h('div.ed-insp-col', inspHead, insp)))),
  );
  drawAll();
  if (arrivesFrom('list')) slideIn(app.querySelector('.ed2'), 18);
  // Live-Kanal: neue Versionen der anderen Geräte und wer gerade wo ist
  let reconnect = false;
  const connectEditor = () => liveStream(`/api/surveys/${survey.id}/live?cid=${cid}&name=${encodeURIComponent(myName())}&ini=${encodeURIComponent(myIni())}&q=${encodeURIComponent(curId())}`, (m) => {
    if (m.type === 'presence') { others = (m.editors || []).filter((e) => e.cid !== cid); drawWho(); }
    else if (m.type === 'version' && m.by !== cid && m.version > version) pullRemote();
    else if (m.type === 'talk') talk?.on(m);
    else if (m.type === 'ki') { ki.aiUntil = m.aiUntil; drawKi(); } // in der Übersicht oder auf einem anderen Gerät geändert
  }, (st) => {
    if (st !== 'online') return;
    talk?.load();
    if (reconnect) { lastSent = null; announce(true); pullRemote(); } // nach Funkloch: Stand und Folie abgleichen
    reconnect = true;
  });
  let live = survey.id.startsWith('local_') ? null : connectEditor();
  cleanup.push(() => { live?.close(); clearTimeout(annTimer); });
  if (window.lessonStore?.enabled() && !pupil) {
    function lockOffline() {
      titleInput.closest('.ed-top')?.classList.toggle('local-header', lessonStore.offline());
      if (!window.lessonStore.offline() || !(access.shared || access.members) || !titleInput.isConnected) return;
      const unsaved = dirty;
      dirty = false;
      document.querySelectorAll('.modal-bg,.menu-pop').forEach(el => el.remove());
      sharedPreview({ ...survey, questions: fullQ() }, sel);
      if (unsaved) toast('Verbindung getrennt. Letzte Änderungen sind nicht auf dem Server gespeichert.', 'error');
    }
    function synced({ detail: { oldId, result, serverWon } }) {
      if (survey.id !== oldId || !titleInput.isConnected) return;
      survey.version = version = result.version || 0;
      survey.updatedAt = result.updatedAt;
      delete survey.localOnly;
      if (oldId !== result.id) {
        survey.id = ki.id = result.id;
        history.replaceState(null, '', '#/edit/' + result.id);
        live?.close(); live = connectEditor();
      }
      if (!dirty && !saving) {
        base = JSON.parse(JSON.stringify(pick(result)));
        if (serverWon) acceptServer(result);
        else {
          split(result.questions);
          lastSnap = snap();
          drawAll();
        }
        saveState.textContent = 'Gespeichert ✓';
      }
    }
    window.addEventListener('lesson-status', lockOffline);
    window.addEventListener('lesson-synced', synced);
    cleanup.push(() => {
      window.removeEventListener('lesson-status', lockOffline);
      window.removeEventListener('lesson-synced', synced);
    });
    lockOffline();
    if (survey.localOnly && !window.lessonStore.offline()) window.lessonStore.sync();
  }
}

/**
 * Editor für den Lückentext: Text mit [Lücken] in eckigen Klammern. „Markiertes → Lücke“ setzt die Klammern um die
 * Auswahl (oder das Wort am Cursor) bzw. nimmt sie wieder weg. Darunter die erkannten Lücken und Hinweise
 * (höchstens 4, jedes Wort nur einmal).
 */
function gapEditor(q, onChange) {
  const ta = h('textarea.input.gap-ed-text', { rows: 4, maxlength: 1500, placeholder: 'z. B. Die [Photosynthese] findet in den [Chloroplasten] statt.', 'aria-label': 'Lückentext', spellcheck: true });
  ta.value = q.text || '';
  const info = h('div.gap-ed-info');
  const draw = () => {
    const { words, extra } = gapParse(ta.value);
    const left = GAP_MAX - words.length;
    info.replaceChildren(
      h('div.gap-ed-chips', words.length ? words.map((w, i) => h('span.gap-ed-chip', h('b', String(i + 1)), w)) : h('span.muted', 'Noch keine Lücke – setze ein Wort in [eckige Klammern].')),
      extra.length ? h('p.gap-ed-warn', icon('warning'), extra.map((w) => `„${w}“`).join(', '), extra.length === 1 ? ' wird keine Lücke' : ' werden keine Lücken',
        words.length >= GAP_MAX ? ` – höchstens ${GAP_MAX} Lücken.` : ' – jedes Wort darf nur einmal vorkommen.') : null,
      h('small.muted', words.length ? `${words.length} von ${GAP_MAX} Lücken${left > 0 ? '' : ' – voll'}. Auf den Geräten werden die Wörter gemischt und in die Lücken gezogen.` : `Bis zu ${GAP_MAX} Lücken, jedes Wort nur einmal.`));
  };
  ta.addEventListener('input', () => { q.text = ta.value; draw(); onChange(); });
  const toggle = () => {
    let a = ta.selectionStart, b = ta.selectionEnd, v = ta.value;
    // Cursor in einer Lücke → Klammern entfernen
    const inside = /\[[^[\]\n]*\]/g;
    let m;
    while ((m = inside.exec(v))) {
      if (a >= m.index && b <= m.index + m[0].length && (a > m.index || b < m.index + m[0].length || a === b)) {
        ta.value = v.slice(0, m.index) + m[0].slice(1, -1) + v.slice(m.index + m[0].length);
        ta.setSelectionRange(m.index, m.index + m[0].length - 2);
        ta.dispatchEvent(new Event('input'));
        ta.focus();
        return;
      }
    }
    // keine Auswahl → ganzes Wort am Cursor
    if (a === b) {
      while (a > 0 && /[\p{L}\p{N}-]/u.test(v[a - 1])) a--;
      while (b < v.length && /[\p{L}\p{N}-]/u.test(v[b])) b++;
    }
    while (a < b && /\s/.test(v[a])) a++;
    while (b > a && /\s/.test(v[b - 1])) b--;
    if (a === b) { toast('Markiere zuerst ein Wort im Text.'); ta.focus(); return; }
    const sel = v.slice(a, b);
    if (/[[\]\n]/.test(sel)) { toast('Eine Lücke darf keine Zeilenumbrüche oder Klammern enthalten.'); return; }
    const { words } = gapParse(v);
    if (words.some((w) => w.toLowerCase() === sel.trim().toLowerCase())) { toast(`„${sel}“ ist schon eine Lücke – jedes Wort nur einmal.`); return; }
    if (words.length >= GAP_MAX) { toast(`Höchstens ${GAP_MAX} Lücken.`); return; }
    ta.value = v.slice(0, a) + '[' + sel + ']' + v.slice(b);
    ta.setSelectionRange(a, b + 2);
    ta.dispatchEvent(new Event('input'));
    ta.focus();
  };
  // mousedown statt click: die Markierung im Textfeld bleibt erhalten
  const btn = h('button.btn.gap-ed-btn', { type: 'button', title: 'Markiertes Wort zur Lücke machen (oder Lücke aufheben) · Strg+L', onmousedown: (e) => { e.preventDefault(); toggle(); }, onclick: (e) => { if (e.detail === 0) toggle(); } }, icon('gap'), ' Markiertes als Lücke');
  ta.addEventListener('keydown', (e) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'l') { e.preventDefault(); toggle(); } });
  draw();
  return h('div.field.gap-ed', h('span', icon('puzzle'), ' Lückentext', h('small.muted', ' · Lücken in [eckigen Klammern]')), ta, h('div.gap-ed-bar', btn), info);
}

/** Vorlagen der Skala-Endtexte: eingeklappt, auf Klick auf- und wieder zuklappbar (bleibt beim Bearbeiten so, wie zuletzt gewählt) */
let presetsOpen = false;
function presetDetails(box) {
  const det = h('details.preset-details', h('summary', icon('clipboard-list'), ' Vorlagen für die Texte'), h('small.muted', 'Antippen setzt beide Texte – danach frei änderbar.'), box);
  det.open = presetsOpen;
  det.addEventListener('toggle', () => { presetsOpen = det.open; });
  return det;
}
/** Vorlagen für die Endtexte einer Skala (links, rechts) */
const SCALE_PRESETS = [
  ['Ablehnung', 'Zustimmung'], ['stimme gar nicht zu', 'stimme voll zu'], ['trifft nicht zu', 'trifft voll zu'],
  ['gar nicht', 'sehr'], ['schlecht', 'sehr gut'], ['nie', 'immer'], ['unwichtig', 'sehr wichtig'], ['unsicher', 'sehr sicher'],
  ['zu leicht', 'zu schwer'], ['zu langsam', 'zu schnell'],
];
/**
 * Vorschau Tablet/Smartphone im Editor: die echte Teilnehmer-Seite (/?preview) im Gerätrahmen – gleiche Darstellung,
 * gleiches Design, gleiche Logik wie auf den Geräten der Klasse. Antworten lassen sich ausprobieren (nur im Rahmen,
 * nichts wird gesendet). Echtes Bildschirmmaß (Tablet quer 1024 × 768, Smartphone 390 × 844), per zoom eingepasst.
 */
const playerPage = (lang = Lang.now) => (window.QZ_APP ? `player${lang === 'de' ? '' : '-' + lang}.html?preview=1` : '/?preview=1'); // auch für den Spieler-Test (player-test.js)
function devicePreview(mode) {
  const tablet = mode === 'tablet';
  const W = tablet ? 1024 : 390, H = tablet ? 768 : 844, B = tablet ? 16 : 12;
  const frame = h('iframe.pv-dev-frame', { src: playerPage(), title: tablet ? 'Vorschau Tablet' : 'Vorschau Smartphone', style: { width: W + 'px', height: H + 'px' } });
  const dev = h('div.pv-dev.wait.' + (tablet ? 'tablet' : 'phone'), frame); // .wait: Bildschirm noch dunkel
  const wrap = h('div.pv-dev-wrap', dev);
  let ready = false, pending = null, sent = '', shown = null;
  const lit = () => { dev.classList.remove('wait'); shown?.(); shown = null; };
  const post = () => { if (ready && pending && frame.contentWindow) frame.contentWindow.postMessage({ type: 'quize-preview', state: pending }, location.origin); };
  // Seite im Rahmen meldet sich nach jedem (Neu-)Laden – dann den letzten Stand (erneut) schicken
  const onMsg = (e) => {
    if (e.source !== frame.contentWindow || e.origin !== location.origin || !e.data) return;
    if (e.data.type === 'quize-preview-ready') { ready = true; post(); } else if (e.data.type === 'quize-preview-shown') lit();
  };
  addEventListener('message', onMsg);
  const fit = () => { const w = wrap.clientWidth; if (w) dev.style.zoom = String(Math.min(1, w / (W + 2 * B), tablet ? 1 : 700 / (H + 2 * B))); };
  const ro = window.ResizeObserver ? new ResizeObserver(fit) : null;
  if (ro) ro.observe(wrap);
  /** Stand schicken; das Versprechen löst sich, sobald er im Rahmen steht. changed: nur, wenn er neu ist */
  const send = (st, changed = false) => {
    const key = JSON.stringify(st);
    if (changed && key === sent && !dev.matches('.wait')) return Promise.resolve();
    sent = key; pending = st;
    const p = new Promise((r) => { const was = shown; shown = () => { was?.(); r(); }; });
    post();
    return p;
  };
  return { mode, wrap, fit, send, destroy: () => { removeEventListener('message', onMsg); if (ro) ro.disconnect(); } };
}
/**
 * Fläche der Editor-Vorschau: Presenter, Tablet und Smartphone liegen übereinander und gehen beim Umschalten ineinander über
 * (Größe und Höhe gleiten, dazu eine Überblendung). Die Geräte bleiben im Dokument, solange der Editor offen ist: Ein
 * herausgenommener Rahmen müsste beim nächsten Mal neu laden und wäre so lange leer.
 */
function previewDeck() {
  const EASE = 'cubic-bezier(.3, .75, .25, 1)', MS = 380;
  const beamer = h('div.pv-view'), views = { beamer: { wrap: beamer } };
  const el = h('div.pv-deck.off', beamer);
  let cur = '', turn = 0, running = [];
  const face = (m) => views[m].wrap.firstElementChild; // was man sieht: Bühne oder Gerät
  const get = (m) => {
    if (!views[m]) { views[m] = devicePreview(m); views[m].wrap.classList.add('pv-view'); el.append(views[m].wrap); views[m].fit(); }
    return views[m];
  };
  const mark = () => { for (const m in views) { const on = m === cur; views[m].wrap.classList.toggle('on', on); views[m].wrap.inert = !on; } };
  const settle = () => {
    running.forEach((a) => a.cancel()); running = [];
    for (const m in views) views[m].wrap.classList.remove('leaving');
    if (cur !== 'beamer') beamer.replaceChildren();
  };
  function change(to) {
    const from = cur, moving = running.length > 0;
    if (from === to) return;
    const now = (m) => { const f = m && face(m); if (!f) return null; const s = getComputedStyle(f); return { box: [f.offsetWidth, f.offsetHeight].map((x) => x * (f.currentCSSZoom || 1)), opacity: s.opacity, transform: s.transform }; };
    const a = now(from), again = moving && views[to].wrap.matches('.leaving') ? now(to) : null, h0 = el.offsetHeight; // mitten im Wechsel: von dort weiter
    running.forEach((x) => x.cancel()); running = [];
    for (const m in views) views[m].wrap.classList.remove('leaving');
    cur = to; el.classList.remove('off'); mark();
    views[to].fit?.();
    if (prefersReducedMotion() || !el.isConnected || !face(to)?.animate) return settle();
    const b = now(to), opt = { duration: MS, easing: EASE };
    if (!a) { running = [face(to).animate([{ opacity: 0, transform: 'scale(.97)' }, { opacity: 1, transform: 'none' }], opt)]; } else {
      const k = Math.min(1.3, Math.max(.77, Math.sqrt((a.box[0] * a.box[1]) / (b.box[0] * b.box[1]) || 1))); // so viel größer oder kleiner war die Ansicht davor
      views[from].wrap.classList.add('leaving');
      running = [
        face(from).animate([{ opacity: a.opacity, transform: a.transform }, { opacity: 0, transform: `scale(${1 / k})` }], { ...opt, duration: MS * .8, fill: 'forwards' }),
        face(to).animate([again ? { opacity: again.opacity, transform: again.transform } : { opacity: 0, transform: `scale(${k})` }, { opacity: 1, transform: 'none' }], opt),
        el.animate([{ height: h0 + 'px' }, { height: el.offsetHeight + 'px' }], opt),
      ];
    }
    const mine = running;
    Promise.all(mine.map((x) => x.finished)).then(() => { if (running === mine) settle(); }, () => { /* unterbrochen */ });
  }
  return {
    el,
    stage(frame) { turn++; beamer.replaceChildren(frame); change('beamer'); },
    device(m, st) {
      const d = get(m), my = ++turn;
      if (cur === m) { d.fit(); d.send(st); return; }
      // kurz warten, bis der Stand im Rahmen steht; lädt er noch, gleitet das Gerät mit dunklem Bildschirm herein und geht dann an
      Promise.race([d.send(st, true), new Promise((r) => setTimeout(r, 140))]).then(() => { if (my === turn) change(m); });
    },
    preload(m, state) { if (!views[m]) get(m).send(state()); mark(); },
    hide() { turn++; cur = ''; settle(); mark(); el.classList.add('off'); },
    destroy() { settle(); for (const m in views) views[m].destroy?.(); },
  };
}
/** Stand für die Teilnehmer-Seite wie vom Server (studentState): Frage ohne Lösung/Notizen, bei Folien die Fragen dazu.
 *  full (Tablet): ganze Folie wie beim Host – sonst stünde dort wie live ohne „Ganze Folie“ nur der Titel */
function studentPreviewState(list, i, survey, full = false) {
  const pub = (x) => { const { correct, keptCorrect, notes, video, start, end, aim, insights, misconceptions, sign, ...rest } = publicTask(x); return rest; };
  const q = list[i];
  const st = { role: 'student', mapsOn: LearnMaps.on, world: false, title: survey.title, theme: survey.theme, design: survey.design || null, qa: false, name: 'Max', ...(user?.answersFree ? { answersFree: true } : {}),
    ...(full ? { fullSlides: true, outline: sectionList(survey.outline, list) } : {}),
    index: i, total: list.length, no: slideNo(list, i), count: slideCount(list), phase: 'open', question: pub(q), deadline: 0, startsAt: 0, score: 0, myAnswer: null };
  if (q.type === 'content' && q.mini) { st.phase='mini'; st.miniBreak='intro'; }
  else if (q.type === 'content') { st.tasks = []; for (let k = i + 1; k < list.length && list[k].during; k++) st.tasks.push({ ...pub(list[k]), myAnswer: null }); }
  return st;
}

// ===================================================== KI
/** JSON aus einer KI-Antwort lesen – tolerant gegenüber Code-Blöcken, Text drumherum und LaTeX-Backslashes */
function parseAiJson(text) {
  // LaTeX in $…$: einfache Backslashes verdoppeln (sonst wird z. B. \frac zu einem Steuerzeichen)
  const fixTex = (t) => t.replace(/\$[^$"]*\$/g, (m) => m.replace(/(^|[^\\])\\(?=[A-Za-z{}(),;:!|[\]^_ ])/g, '$1\\\\'));
  const tryParse = (x) => { try { return JSON.parse(x); } catch { try { return JSON.parse(fixTex(x)); } catch { return undefined; } } };
  const t = String(text || '').trim();
  let data;
  // 1. Code-Blöcke – der größte gültige gewinnt (davor steht oft eine Zusammenfassung mit Quellen in [eckigen Klammern])
  const blocks = [...t.matchAll(/```[a-z]*\s*([\s\S]*?)```/gi)].map((m) => m[1].trim()).sort((x, y) => y.length - x.length);
  for (const bl of blocks) { const d = tryParse(bl); if (d && typeof d === 'object') { data = d; break; } }
  // 2. ganzer Text, 3. vom ersten { bzw. [ bis zum letzten } bzw. ]
  if (data === undefined) data = tryParse(t);
  if (data === undefined) {
    const z = Math.max(t.lastIndexOf('}'), t.lastIndexOf(']'));
    for (const open of ['{', '[']) {
      const a = t.indexOf(open);
      if (a >= 0 && z > a) { data = tryParse(t.slice(a, z + 1)); if (data !== undefined) break; }
    }
  }
  if (data === undefined || data === null || typeof data !== 'object') throw new Error('Kein gültiges JSON gefunden. Bitte die vollständige Antwort einfügen.');
  let items = Array.isArray(data) ? data : data.questions || data.slides || data.items || data.folien || data.fragen;
  // vier Stufen auch gruppiert: { "levels": { "grundlegend": [...], "leicht": [...], ... } }
  if ((!Array.isArray(items) || !items.length) && !Array.isArray(data) && data.levels && typeof data.levels === 'object' && !Array.isArray(data.levels)) {
    items = Object.entries(data.levels).flatMap(([k, arr]) => (Array.isArray(arr) ? arr.filter((x) => x && typeof x === 'object').map((x) => ({ ...x, level: k })) : []));
    data = { ...data, levels: true, questions: items };
  }
  if (!Array.isArray(items) || !items.length) throw new Error('Keine Folien oder Fragen gefunden.');
  // Video-Quiz: Stopps hinter ihrem Video nach Zeit ordnen
  const secs = (q) => (typeof q.at === 'number' ? q.at : parseTimeStr(String(q.at)));
  for (let i = 0; i < items.length; i++) {
    if (items[i]?.type !== 'video') continue;
    let j = i + 1;
    while (j < items.length && items[j] && items[j].type !== 'video' && items[j].at != null) j++;
    items.splice(i + 1, j - i - 1, ...items.slice(i + 1, j).sort((a, b) => secs(a) - secs(b)));
  }
  return { data: Array.isArray(data) ? { questions: data } : data, items };
}
/** Antworten von KI-Quizfragen neu anordnen: KIs setzen die richtige Antwort auffällig oft an dieselbe Stelle.
 *  Zahlen aufsteigend (übliche Testpraxis), Wahr/Falsch und „alle/keine der …“ bleiben, sonst zufällig. */
function arrangeQuizOptions(items) {
  const keep = /^(wahr|falsch|richtig|ja|nein|true|false|yes|no|stimmt|stimmt nicht)\.?$/i;
  const ordered = /\b(alle|keine|beide)\b.*\b(genannt|oben|antwort)|all of the above|none of the above|both/i;
  const num = (o) => { const m = /^\s*(?:etwa|ca\.|≈|~)?\s*(-?\d+(?:[.,]\d+)?)(?:\s*\S{0,8})?\s*$/.exec(o); return m ? parseFloat(m[1].replace(',', '.')) : NaN; };
  for (const q of items) {
    if (!q || typeof q !== 'object' || /^(rank|order|reihen|sort|match|zuord|pa[ia]r|group|grupp|categ|kateg|verbind|einordn|bucket)/i.test(q.type || '') || q.pairs || q.groups || !Array.isArray(q.options) || q.options.length < 3 || !q.options.every((o) => typeof o === 'string')) continue;
    const c = Array.isArray(q.correct) ? q.correct : Number.isInteger(q.correct) ? [q.correct] : null;
    if (!c || !c.every((i) => Number.isInteger(i) && i >= 0 && i < q.options.length)) continue;
    if (q.options.some((o) => keep.test(o.trim()) || ordered.test(o))) continue;
    let order = q.options.map((_, i) => i);
    const nums = q.options.map(num);
    if (nums.every((n) => !Number.isNaN(n))) order.sort((a, b) => nums[a] - nums[b]);
    else for (let i = order.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; }
    const imgs = Array.isArray(q.optionImages) ? q.optionImages : null;
    q.options = order.map((i) => q.options[i]);
    if (imgs) q.optionImages = order.map((i) => imgs[i] || '');
    const w = q.misconceptions; // je Antwort eine; fehlt der leere Eintrag bei den richtigen, wird er ergänzt
    if (Array.isArray(w)) { let k = 0; const by = w.length === q.options.length - c.length ? q.options.map((_, i) => (c.includes(i) ? '' : w[k++])) : w; q.misconceptions = order.map((i) => by[i] || ''); }
    if (Array.isArray(q.optionCredits)) { const by = q.optionCredits; q.optionCredits = order.map((i) => by[i] || null); }
    q.correct = c.map((i) => order.indexOf(i)).sort((a, b) => a - b);
  }
  return items;
}
/** Fehlvorstellungen einer KI-Antwort nur mit Quelle übernehmen (wie ki.sourcedOnly), in den Fragen steht danach der Text. Gibt die Zahl der entfernten zurück */
function aiSourced({ data, items }) {
  const all = Array.isArray(data.misconceptions) ? data.misconceptions : [], by = new Map(), gone = new Set();
  const good = all.filter((x) => x && typeof x.text === 'string' && x.text.trim() && String(x.source || '').trim().length >= 12 && !/[<>]/.test(x.source));
  for (const x of good) { by.set(x.text.trim(), x.text.trim()); if (x.id != null) by.set(String(x.id).trim(), x.text.trim()); }
  for (const x of all) if (!good.includes(x)) gone.add(String(x?.id ?? x?.text ?? x));
  for (const q of items) if (q && q.misconceptions != null) q.misconceptions = [].concat(q.misconceptions).map((t) => { const k = String(t || '').trim(); if (k && !by.has(k)) gone.add(k); return by.get(k) || ''; });
  data.misconceptions = good.map(({ text, source }) => ({ text, source }));
  return gone.size;
}
/** Kurzer Qualitäts-Check einer KI-Antwort (Hinweise für die Lehrkraft, kein Fehler) */
function aiQualityHints(items) {
  const hints = [];
  const quiz = items.filter((q) => q && q.type === 'quiz' && Array.isArray(q.options) && q.options.length >= 2);
  const longest = quiz.filter((q) => {
    const c = (Array.isArray(q.correct) ? q.correct : [q.correct])[0];
    const len = q.options.map((o) => String(o).length);
    const others = len.filter((_, i) => i !== c);
    const mid = others.sort((a, b) => a - b)[Math.floor((others.length - 1) / 2)];
    return Number.isInteger(c) && others.length && len[c] > Math.max(...others) && len[c] > 1.3 * mid;
  }).length;
  if (quiz.length >= 3 && longest / quiz.length >= 0.5) hints.push(`Bei ${longest} von ${quiz.length} Quizfragen ist die richtige Antwort deutlich die längste – das lässt sich erraten.`);
  const bare = quiz.filter((q) => !q.aim).length;
  // Zuordnen und Gruppieren: der Server kürzt auf 6 Paare bzw. 4 Gruppen und 8 Karten
  const size = (x) => (x && typeof x === 'object' ? Object.keys(x).length : 0);
  const over = items.filter((q) => {
    if (!q || typeof q !== 'object') return false;
    if (q.groups) return size(q.groups) > 4 || Math.max(size(q.options), Object.values(q.groups).reduce((n, g) => n + size(g?.items || g?.cards || (Array.isArray(g) ? g : null)), 0)) > 8;
    return !!q.pairs && Math.max(size(q.pairs), size(q.options)) > 6;
  }).length;
  if (over) hints.push(`Zu viele Karten in ${over} Aufgaben: Zuordnen hat höchstens 6 Paare, Gruppieren 4 Gruppen und 8 Karten. Der Rest fällt weg.`);
  if (bare) hints.push(`Bei ${bare} von ${quiz.length} Quizfragen fehlt der didaktische Zweck.`);
  return hints;
}
/** KI-Connector (Claude, ChatGPT, Gemini, andere): Adresse zum Kopieren, Anleitung je KI und verbundene Apps */
const AIS = {
  claude: {
    name: 'Claude', open: 'https://claude.ai/', openLabel: 'Claude öffnen',
    title: 'In Claude als Connector hinzufügen',
    steps: ['In Claude (Web oder Desktop-App) links ', ['Anpassen (Customize) → Connectors → + → Benutzerdefinierten Connector hinzufügen'], '. Name „QuizE“, Adresse einfügen, hinzufügen und auf ', ['Verbinden'], ' klicken. Dann hier mit deinem QuizE-Konto zustimmen. Client-ID und Secret bleiben leer.'],
    note: 'Bei Claude Team/Enterprise fügt eine Owner-Person den Connector einmal für alle hinzu (Organisationseinstellungen → Connectors → Hinzufügen → Custom → Web); jede ‹Lehrkraft:Konto› klickt danach nur noch „Verbinden“. Mit dem kostenlosen Tarif ist ein eigener Connector möglich.',
    ask: '',
  },
  chatgpt: {
    name: 'ChatGPT', open: 'https://chatgpt.com/plugins', openLabel: 'ChatGPT-Plugins öffnen',
    title: 'In ChatGPT als MCP-Server hinzufügen',
    steps: ['In ChatGPT im Browser: ', ['Plugins → + → „Add custom MCP server“'], '. Name „QuizE“, Adresse bei ', ['Server URL'], ' einfügen, Authentifizierung ', ['OAuth'], ', Hinweis bestätigen und „Create as a plugin“. Dann hier mit deinem QuizE-Konto zustimmen.'],
    note: 'Anlegen und Ändern klappt mit ChatGPT Business, Enterprise und Edu – dort richtet eine Admin-Person QuizE einmal für die ‹Schule› ein. Mit ChatGPT Pro darf die KI nur lesen; dann besser „✨ Mit KI erstellen“ (Kopieren & Einfügen) nutzen. ChatGPT fragt vor jeder Änderung nach – einfach bestätigen. Einrichten geht nur im Browser.',
    ask: '@QuizE ',
  },
  gemini: {
    name: 'Gemini', open: 'https://gemini.google.com', openLabel: 'Gemini öffnen',
    title: 'In Gemini als eigene App hinzufügen',
    steps: ['In Gemini im Browser: ', ['Settings → Connected Apps → Custom apps → „Add a custom app“'], '. Adresse einfügen, ', ['Next'], ' und hier mit deinem QuizE-Konto zustimmen.'],
    note: 'Gemini fragt vor jeder Änderung nach – einfach bestätigen.',
    warn: [
      ['Nur private Google-Konten: ', 'Google bietet eigene Apps bisher nur für private Konten an (ab 18, in den USA, Sprache Englisch) – nicht für Konten von Schulen, Universitäten oder Google Workspace. Fehlt der Menüpunkt „Custom apps“, liegt es am Konto, nicht an QuizE.'],
      ['„Automatic registration with this server failed“: ', 'ein bekannter Fehler auf Seiten von Gemini. Später erneut versuchen – oder die Gemini CLI bzw. „✨ Mit KI erstellen“ nutzen.'],
      ['Gemini CLI: ', 'Für kostenlose und Google-One-Konten hat Google sie im Juni 2026 durch die Antigravity CLI ersetzt. Dort QuizE als MCP-Server mit derselben Adresse hinzufügen.'],
    ],
    ask: '@QuizE ',
    cli: true,
  },
  other: {
    name: 'Andere',
    title: 'In einer anderen KI-App als MCP-Server hinzufügen',
    steps: ['In deiner KI-App einen eigenen MCP-Server hinzufügen (oft „Connector“ genannt). Name „QuizE“, Adresse einfügen, als Anmeldung ', ['OAuth'], ' wählen und hier mit deinem QuizE-Konto zustimmen. Wo die Einstellung liegt, steht in der Hilfe deiner KI-App.'],
    note: 'Voraussetzung: Deine KI-App unterstützt MCP-Server über HTTPS mit Anmeldung per OAuth. Kann sie das nicht, nutze „✨ Mit KI erstellen“ (Kopieren & Einfügen).',
    ask: '',
  },
};
function copyButton(getText, label = 'Kopieren') {
  const b = h('button.btn', { type: 'button' }, label);
  b.addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(getText()); b.replaceChildren(icon('check'), ' Kopiert'); setTimeout(() => { b.textContent = label; }, 2000); }
    catch { toast('Kopieren nicht möglich – bitte markieren und kopieren.', 'error'); }
  });
  return b;
}
async function connectDialog() {
  const hint = 'Für „KI verbinden“ bitte an einer erreichbaren Plattform anmelden.';
  if (!canConnectAI()) return toast(hint, 'error');
  let initial;
  try {
    initial = await api('/api/connector', { signal: AbortSignal.timeout(6000) });
    if (!Array.isArray(initial.connections) || !canConnectAI()) throw new Error();
  } catch { return toast(hint, 'error'); }
  modal((close) => {
    let ai = store.get('ms:ai') in AIS ? store.get('ms:ai') : 'claude';
    const urlInput = h('input.input', { readonly: true, value: QZ.link('/mcp'), 'aria-label': 'Connector-Adresse' });
    const copy = copyButton(() => urlInput.value);
    copy.classList.add('primary');
    const howTo = h('div.ai-step', { 'data-tour': 'con.how' });
    const example = h('div.ai-step', { 'data-tour': 'con.example' });
    function draw() {
      const a = AIS[ai];
      const cmd = `gemini mcp add --transport http quize ${urlInput.value}`;
      howTo.replaceChildren(
        h('h3', h('i', '2'), a.title),
        h('p', ...a.steps.map((x) => (Array.isArray(x) ? h('b', x[0]) : x))),
        h('p.muted', a.note),
        a.cli ? h('p', 'Ohne privates Google-Konto geht es mit der ', h('b', 'Gemini CLI'), ': Befehl ausführen, dann in der CLI ', h('code', '/mcp auth quize'), ' eingeben und hier zustimmen.') : null,
        a.cli ? h('div.share-link', h('input.input', { readonly: true, value: cmd, 'aria-label': 'Befehl für die Gemini CLI' }), copyButton(() => cmd)) : null,
        a.warn ? h('div.adm-warn.ai-warn', { role: 'note' }, h('b', icon('warning'), ' Bitte beachten'), h('ul', ...a.warn.map(([t, x]) => h('li', h('b', t), x)))) : null,
        a.open ? h('a.btn', { href: a.open, target: '_blank', rel: 'noopener noreferrer' }, a.openLabel, icon('arrow-up-right')) : null);
      example.replaceChildren(
        h('h3', h('i', '3'), 'Im Chat loslegen'),
        h('p', `„${a.ask}Erstelle mit QuizE eine Präsentation ${{ school: 'zum Satz des Pythagoras – Gymnasium Bayern, Jahrgang 9, Niveau mittel', uni: 'zur linearen Regression – Statistik, Studienbeginn, Vorlesung, Niveau mittel' }[Words.kind] || 'zum Thema Erste Hilfe.'}.“`),
        h('p.muted', 'Sie erscheint danach in deiner Übersicht. Vor dem Einsatz bitte prüfen.'));
    }
    draw();
    const list = h('div.conn-list', { 'data-tour': 'con.list' }, h('div.spinner'));
    const day = (t) => new Date(t).toLocaleDateString('de-DE', { day: 'numeric', month: 'short', year: 'numeric' });
    async function load(data) {
      try {
        const r = data || await api('/api/connector');
        urlInput.value = r.url;
        kiLinked = r.connections.length > 0;
        draw();
        list.replaceChildren(...(r.connections.length ? r.connections.map((c) => h('div.conn',
          h('div', h('b', c.app), h('small.muted', `verbunden am ${day(c.createdAt)}` + (c.lastUsedAt ? ` · zuletzt genutzt ${day(c.lastUsedAt)}` : ''))),
          h('button.btn', { type: 'button', onclick: async () => {
            if (!(await confirmBox(`Verbindung zu „${c.app}“ trennen?`, 'Trennen'))) return;
            try { await api('/api/connector/' + c.id, { method: 'DELETE' }); toast('Verbindung getrennt', 'ok'); } catch (e) { toast(e.message, 'error'); }
            load();
          } }, 'Trennen'))) : [h('p.muted', 'Noch keine KI verbunden.')]));
      } catch (e) { list.replaceChildren(h('p.ai-err', e.message)); }
    }
    load(initial);
    return [
      h('h2', icon('plug'), ' QuizE mit deiner KI verbinden'),
      h('p.muted', `Danach erstellt die KI Präsentationen, Quizze und Abstimmungen direkt in deinem Konto – mit ${{ school: 'Lehrplan-Recherche', uni: 'Recherche in Fachquellen, passend zu Studienphase und Veranstaltung' }[Words.kind] || 'Recherche'}, Skizzen und Formeln. Kein Kopieren mehr.`),
      QZ.https ? null : h('p.ai-err', 'KI-Apps verbinden sich nur über HTTPS. Auf dem Server mit SSL-Zertifikat klappt es.'),
      h('div.ai-pick', { 'data-tour': 'con.pick' }, h('span.muted', 'Deine KI'), seg(Object.entries(AIS).map(([k, a]) => [k, a.name]), ai, (k) => { ai = k; store.set('ms:ai', k); draw(); })),
      h('div.ai-steps',
        h('div.ai-step', { 'data-tour': 'con.url' }, h('h3', h('i', '1'), 'Adresse kopieren'), h('div.share-link', urlInput, copy)),
        howTo, example),
      h('div.ai-step.kiimg-teaser', { 'data-tour': 'con.images' }, h('h3', icon('image'), ' Eigene Bilder verwenden'),
        h('p', 'Die KI kann deine Bilder einbauen und zuschneiden. In ChatGPT einfach in den Chat laden; für Claude, Gemini und andere hier in die Bilder-Ablage legen.'),
        h('button.btn', { type: 'button', onclick: () => { close(); kiImagesDialog(); } }, 'Bilder-Ablage öffnen')),
      h('h3', { style: { margin: '18px 0 8px' } }, 'Verbundene Apps'),
      list,
      h('p.muted', { 'data-tour': 'con.rules', style: { marginTop: '12px' } }, 'Neue Präsentationen legt die KI jederzeit an und kann sie 2 Stunden lang nachbessern. Vorhandene sieht und ändert sie nur, wenn du sie über ⋯ → „Für KI freigeben“ für 2 Stunden freigibst. Teilnehmende, Antworten und Ergebnisse aus Sitzungen kann sie nicht abrufen.'),
      h('p.adm-hint', '🔒 Datenschutz: An den KI-Anbieter (oft in den USA) gehen dein Chat in der KI-App, freigegebene Präsentationen (ohne Notizen) und die Bilder in der Bilder-Ablage. Dort dürfen keine Namen, Noten oder anderen persönlichen Daten von ‹Schülerinnen und Schülern› stehen. Nutze nur KI-Dienste, die die ‹Schule› zulässt. ', h('a', { href: '/datenschutz#ki', target: '_blank', rel: 'noopener' }, 'Was die KI sieht und darf')),
    ];
  }, { wide: true, tour: 'connect', x: true });
}

/**
 * Rechtlicher Hinweis bei jedem Bild-Upload (immer sichtbar, Einzelheiten zum Aufklappen).
 * ki = true: zusätzlich, dass die verbundene KI die Bilder an ihren Anbieter weitergibt.
 */
function imgRightsNote({ ki = false } = {}) {
  return h('details.img-rights', h('summary', icon('balance'), ' Nur Bilder hochladen, an denen du die Rechte hast'),
    h('ul',
      h('li', h('b', 'Urheberrecht: '), 'Erlaubt sind eigene Fotos und Grafiken, Bilder mit freier Lizenz (z. B. CC0, CC BY – dann den Bildnachweis eintragen) und Bilder, deren Nutzung dir die Rechteinhaber erlaubt haben. Bilder aus dem Internet sind nicht automatisch frei.'),
      Words.kind === 'other' ? h('li', h('b', 'Fremde Abbildungen: '), 'nur mit Erlaubnis oder freier Lizenz und mit Quellenangabe. Die Ausnahme für den Unterricht (§ 60a UrhG) gilt nur für Bildungseinrichtungen.') : h('li', h('b', 'Im Unterricht (§ 60a UrhG): '), 'Fremde Abbildungen darfst du für deine Lerngruppe nutzen – nur für die Teilnehmenden, mit Quellenangabe, nicht öffentlich und nicht zum Weitergeben an andere.'),
      Words.kind !== 'school' ? null : h('li', h('b', 'Schulbücher und Arbeitshefte: '), 'nur im Rahmen des Gesamtvertrags der Länder mit den Verlagen (u. a. höchstens 15 % eines Werks, für den eigenen Kurs).'),
      h('li', h('b', 'Personen: '), 'Erkennbare Personen nur mit ihrer Einwilligung (Recht am eigenen Bild, DSGVO) – bei Minderjährigen auch der Eltern. Keine Namen, Noten oder Handschriften von ‹Schülerinnen und Schülern›.'),
      ki ? h('li', h('b', 'KI-Anbieter: '), Words.kind === 'school' ? 'Bilder in dieser Ablage gibt deine verbundene KI an ihren Anbieter weiter (oft in den USA). Das geht über die Nutzung im Unterricht hinaus – Seiten aus Schulbüchern, Arbeitsheften und anderes fremdes Material deshalb nur, wenn die Lizenz das ausdrücklich erlaubt.' : 'Bilder in dieser Ablage gibt deine verbundene KI an ihren Anbieter weiter (oft in den USA). Das geht über die Nutzung ‹im Unterricht› hinaus – Seiten aus Büchern, Fachartikeln und anderes fremdes Material deshalb nur, wenn die Lizenz das ausdrücklich erlaubt.') : null,
      h('li', h('b', 'Verantwortung: '), 'Mit dem Hochladen bestätigst du, dass du das Bild so verwenden darfst. Rechteinhaber können die Entfernung verlangen – im Zweifel ein freies Bild suchen oder selbst zeichnen.')),
    h('p.muted', 'Allgemeine Hinweise, keine Rechtsberatung. Verbindlich sind die Regeln deines Landes und deiner ‹Schule›.'));
}

/** Erklärung vor dem ersten eigenen Bild. Neuer Wortlaut: hier und in moderation.js (RIGHTS) eine neue Fassung v anlegen, dann fragt QuizE erneut. */
const IMAGE_RIGHTS = { v: 1, text: 'Ich bin für die Bilder in meinen Präsentationen selbst verantwortlich. Ich verwende nur Bilder, die ich für den jeweiligen Zweck nutzen darf: eigene, frei lizenzierte, mit Erlaubnis oder im gesetzlich erlaubten Rahmen ‹des Unterrichts›. Nötige Quellen gebe ich an. Bilder mit erkennbaren Personen verwende ich nur, wenn ich das darf.' };
const RIGHTS_KEY = 'ms:img-rights'; // ohne Konto (Gruppen, eigenes Gerät): nur auf diesem Gerät gemerkt
let rightsAsk = null;
/** Einmalige Bestätigung einholen; lehnt ab, wenn sie ausbleibt. Bei Konten merkt sich der Server Zeitpunkt und Fassung. */
function ensureImageRights() {
  const account = !!(user && user.id && !user.pupil && !window.LocalWork);
  if (account ? user.imageRights !== false : store.get(RIGHTS_KEY, 0) === IMAGE_RIGHTS.v) return Promise.resolve(); // ältere Server kennen die Erklärung nicht
  rightsAsk ||= new Promise((resolve, reject) => {
    let done = false;
    modal((close) => {
      const err = h('div.error-msg', { role: 'alert' });
      const ok = h('button.btn.primary', { type: 'button', 'data-tour': 'imgr.ok', onclick: async () => {
        ok.disabled = true; err.textContent = '';
        try {
          if (account) { await api('/api/me/image-rights', { body: { v: IMAGE_RIGHTS.v } }); user.imageRights = true; } else store.set(RIGHTS_KEY, IMAGE_RIGHTS.v);
          done = true; close(); resolve();
        } catch (e) { err.textContent = e.message; ok.disabled = false; }
      } }, 'Bestätigen');
      return [h('h2', icon('balance'), ' Bevor du Bilder einfügst'),
        h('p.rights-text', { 'data-tour': 'imgr.text' }, IMAGE_RIGHTS.text),
        h('p.muted', account ? 'Du bestätigst das nur einmal. QuizE speichert dazu den Zeitpunkt und die Fassung des Textes in deinem Konto.' : 'Du bestätigst das auf diesem Gerät nur einmal.'),
        imgRightsNote(), err,
        h('div.row-between', { style: { justifyContent: 'flex-end', marginTop: '16px' } }, h('button.btn', { type: 'button', onclick: close }, 'Abbrechen'), ok)];
    }, { tour: 'imgrights', small: true, onClose: () => { if (!done) reject(new Error('Ohne Bestätigung wird kein Bild eingefügt.')); } });
  }).finally(() => { rightsAsk = null; });
  return rightsAsk;
}
/** Bringt eine Datei Bilder mit (eingebettet oder als Link)? */
const hasForeignImages = (data) => /"data:image\/|"(?:image|bild)\w*":"https?:/i.test(JSON.stringify(data));
/** Bild hochladen (Datei oder Link), vorher bei Bedarf die Erklärung bestätigen lassen */
async function uploadImage(body, path = '/api/media') {
  await ensureImageRights();
  try { return await api(path, { body }); } catch (e) {
    if (e.data?.code !== 'IMAGE_RIGHTS') throw e; // z. B. neue Fassung, seit die Seite offen ist
    user.imageRights = false;
    await ensureImageRights();
    return api(path, { body });
  }
}

/** Bilder-Ablage für die KI: eigene Bilder hochladen, die die KI (Connector) in Präsentationen einsetzt und zuschneidet */
function kiImagesDialog() {
  modal((close) => {
    const grid = h('div.kiimg-grid', { 'data-tour': 'kimg.grid' }, h('div.spinner'));
    const info = h('p.muted.kiimg-info');
    const file = h('input', { type: 'file', accept: 'image/png,image/jpeg,image/webp,image/gif', multiple: true, hidden: true });
    const zone = h('div.drop-zone.kiimg-drop', { 'data-tour': 'kimg.drop', tabindex: 0, role: 'button', 'aria-label': 'Bilder hinzufügen' }, icon('image'), ' Bilder hierher ziehen, einfügen (Strg+V) oder wählen');
    const okIn = h('input', { type: 'checkbox', checked: !!sessionStorage.getItem('ms:kiimg-ok') });
    const okLbl = h('label.ho-rights.kiimg-ok', { 'data-tour': 'kimg.ok' }, okIn, h('span', 'Ich habe die Rechte an den Bildern und darf sie in QuizE und mit meiner KI verwenden. Auf den Bildern sind ‹keine Schülerinnen und Schüler› zu erkennen.'));
    okIn.addEventListener('change', () => { if (okIn.checked) { sessionStorage.setItem('ms:kiimg-ok', '1'); okLbl.classList.remove('need'); } else sessionStorage.removeItem('ms:kiimg-ok'); });
    let days = 14;
    async function load() {
      try {
        const r = await api('/api/ki-images');
        days = r.days;
        info.textContent = `Die KI sieht hier nur diese Bilder – mit ihrem Kürzel. Sie bleiben ${days} Tage in der Ablage; Bilder, die schon in einer Präsentation stecken, bleiben dort erhalten. Höchstens ${r.max} Bilder.`;
        grid.replaceChildren(...(r.images.length ? r.images.slice().reverse().map((x) => h('figure.kiimg', h('img', { src: mediaUrl(x.media), alt: x.name, loading: 'lazy' }),
          h('figcaption', h('b', x.id), h('span', x.name)),
          h('button.btn.icon.kiimg-del', { type: 'button', title: 'Aus der Ablage entfernen', 'aria-label': `${x.name} entfernen`, onclick: async () => {
            try { await api('/api/ki-images/' + x.id, { method: 'DELETE' }); load(); } catch (e) { toast(e.message, 'error'); }
          } }, icon('trash')))) : [h('p.muted', 'Noch keine Bilder in der Ablage.')]));
      } catch (e) { grid.replaceChildren(h('p.ai-err', e.message)); }
    }
    async function add(files) {
      if (!okIn.checked) { toast('Bitte zuerst bestätigen, dass du die Rechte an den Bildern hast.', 'error'); okLbl.classList.add('need'); okIn.focus(); return; }
      const list = [...files].filter((f) => /^image\//.test(f.type));
      if (!list.length) return toast('Bitte Bilder (JPG, PNG, WebP oder GIF) wählen.', 'error');
      zone.classList.add('busy');
      let n = 0;
      for (const f of list) {
        zone.replaceChildren(icon('hourglass'), ` Bild ${++n} von ${list.length} …`);
        try { await uploadImage({ data: await prepareImage(f, 1600, 700 * 1024), name: f.name }, '/api/ki-images'); } catch (e) { toast(`${f.name}: ${e.message}`, 'error'); }
      }
      zone.classList.remove('busy'); zone.replaceChildren(icon('image'), ' Bilder hierher ziehen, einfügen (Strg+V) oder wählen');
      load();
    }
    file.addEventListener('change', () => { add(file.files); file.value = ''; });
    const pick = () => { if (!okIn.checked) return add([]); file.click(); };
    zone.addEventListener('click', pick);
    zone.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(); } });
    zone.addEventListener('dragover', (e) => { e.preventDefault(); zone.classList.add('over'); });
    zone.addEventListener('dragleave', () => zone.classList.remove('over'));
    zone.addEventListener('drop', (e) => { e.preventDefault(); zone.classList.remove('over'); add(e.dataTransfer.files); });
    const onPaste = (e) => { const fs = [...(e.clipboardData || {}).files || []]; if (fs.length) { e.preventDefault(); add(fs); } };
    document.addEventListener('paste', onPaste);
    const stop = new MutationObserver(() => { if (!zone.isConnected) { document.removeEventListener('paste', onPaste); stop.disconnect(); } });
    setTimeout(() => stop.observe(document.body, { childList: true, subtree: true }));
    load();
    return [
      h('h2', icon('image'), ' Bilder für die KI'),
      h('p', 'Lade hier eigene Bilder hoch – Fotos vom Tafelbild, Abbildungen aus dem Arbeitsblatt, eigene Fotos. Deine verbundene KI (Claude, ChatGPT, Gemini …) setzt sie an passender Stelle in die Präsentation und schneidet sie bei Bedarf zu.'),
      okLbl, zone, file, imgRightsNote({ ki: true }),
      h('p.muted', 'Fertig? Zurück im Chat einfach schreiben: „Die Bilder sind hochgeladen.“ In ChatGPT geht es meist auch direkt: Bilder in den Chat laden und um eine Präsentation bitten.'),
      grid, info,
      h('div.row', { style: { justifyContent: 'flex-end' } }, h('button.btn.primary', { type: 'button', onclick: close }, 'Fertig')),
    ];
  }, { wide: true, tour: 'kiimages' });
}

function imageWarnings(list) {
  toast(list.length === 1 ? '⚠ ' + list[0] : `⚠ ${list.length} Bilder konnten nicht übernommen werden – bitte im Editor prüfen.`, 'error');
  console.warn('Bilder:', list);
}
const FAECHER = ['Mathematik', 'Deutsch', 'Englisch', 'Französisch', 'Latein', 'Spanisch', 'Biologie', 'Chemie', 'Physik', 'Informatik',
  'Geschichte', 'Geographie', 'Politik / Sozialkunde', 'Wirtschaft', 'Religion', 'Ethik', 'Philosophie', 'Kunst', 'Musik', 'Sport',
  'Sachunterricht', 'Technik', 'Natur und Technik'];
const STUDIENFAECHER = ['Architektur', 'Betriebswirtschaftslehre', 'Biologie', 'Chemie', 'Elektrotechnik', 'Erziehungswissenschaft', 'Geographie', 'Germanistik', 'Geschichte', 'Informatik', 'Jura', 'Linguistik', 'Maschinenbau', 'Mathematik', 'Medizin', 'Philosophie', 'Physik', 'Politikwissenschaft', 'Psychologie', 'Soziale Arbeit', 'Soziologie', 'Statistik', 'Volkswirtschaftslehre'];
let aiMeta = null;
/** focus: { title, text } – Fehler und Fehlvorstellungen aus dem Fehlerheft, zu denen neue Aufgaben entstehen sollen */
function aiDialog({ mode = 'new', slides = true, onItems, focus = null } = {}) {
  const last = store.get('ai-form', {});
  const f = { art: mode === 'append' ? (slides ? 'presentation' : 'quiz') : focus ? 'quiz' : last.art || 'presentation', niveau: last.niveau || 'mittel' };
  if (Words.kind === 'other') f.niveau = last.niveau || 'auto'; else if (f.niveau === 'auto') f.niveau = 'mittel';
  modal((close) => {
    const sel = (label, opts, value) => h('select.input', { 'aria-label': label }, h('option', { value: '' }, label), opts.map(([v, t]) => h('option', { value: v, selected: String(v) === String(value) }, t)));
    const land = sel('Bundesland', [], last.land);
    const schulart = sel('Schulart (optional)', [], last.schulart);
    const klasse = sel('Jahrgangsstufe', Array.from({ length: 13 }, (_, i) => [i + 1, `Jahrgang ${i + 1}`]), last.klasse);
    // Universität: Studienphase, Veranstaltung und Studiengang statt Bundesland, Schulart und Jahrgang.
    // Sonstige: nur das Thema ist nötig, Niveau, Umfang und Aufbau wählt die KI, wenn nichts angegeben ist
    const kind = Words.kind, school = kind === 'school', uni = kind === 'uni';
    const phase = sel('Studienphase', [], last.phase);
    const group = h('input.input', { placeholder: uni ? 'Studiengang (optional)' : 'Für wen und wofür? (optional)', 'aria-label': uni ? 'Studiengang' : 'Zielgruppe', maxlength: 120, value: last.zielgruppe || '' });
    const fach = h('input.input', { placeholder: school ? 'Fach, z. B. Mathematik' : 'Fach, z. B. Statistik', 'aria-label': 'Fach', ...(school || uni ? { list: 'ai-faecher' } : {}), value: last.fach || '' });
    const event = sel('Veranstaltung (optional)', [], last.veranstaltung);
    // Sprache des Materials: anfangs die Sprache der Oberfläche
    const lang = h('select.input', { 'aria-label': 'Sprache des Materials' });
    const faecher = school || uni ? h('datalist#ai-faecher', (school ? FAECHER : STUDIENFAECHER).map((x) => h('option', { value: x }))) : null;
    const topic = h('input.input', { 'data-tour': 'ai.topic', placeholder: school ? 'Thema, z. B. Satz des Pythagoras' : uni ? 'Thema, z. B. Lineare Regression' : 'Thema, z. B. Erste Hilfe', 'aria-label': 'Thema', autofocus: true, value: focus ? focus.title : '' });
    const count = h('select.input', { 'aria-label': 'Anzahl' }, [...(school || uni ? [] : [0]), 6, 8, 10, 12, 15, 20].map((n) => h('option', { value: n, selected: n === (last.anzahl ?? (school || uni ? 12 : 0)) }, n ? `${n} Elemente` : 'Umfang: Automatisch')));
    // Video-Quiz: Link statt Anzahl (die Zahl der Stopps folgt aus dem Video), das Thema ist freiwillig
    const video = h('input.input', { type: 'url', placeholder: 'Link zum Video (YouTube, Vimeo oder Videodatei)', 'aria-label': 'Link zum Video', maxlength: 500 });
    const videoHint = h('p.muted.ai-lvl-hint', 'Die KI setzt Fragen und Folien an passende Stellen. Dafür muss sie den Inhalt kennen. Kann sie das Video nicht ansehen, füge im Chat das Transkript mit Zeitangaben ein (bei YouTube in der Beschreibung unter „Transkript anzeigen“).');
    const wishes = h('input.input', { placeholder: 'Besondere Wünsche (optional), z. B. „Alltagsbezug Fußball“', 'aria-label': 'Besondere Wünsche' });
    const fillMeta = (m) => {
      const fill = (el, list, old) => el.append(...list.map((x) => h('option', { value: x, selected: x === old }, (m.labels || {})[x] || x)));
      fill(land, m.laender, last.land); fill(schulart, m.schularten, last.schulart); fill(phase, m.phasen, last.phase); fill(event, m.veranstaltungen, last.veranstaltung);
      lang.append(...m.sprachen.map((c) => h('option', { value: c, selected: c === (last.sprache || Lang.now) }, `Material: ${Lang.name(c, Lang.now)}`)));
    };
    if (aiMeta && aiMeta.kind === kind) fillMeta(aiMeta); else api('/api/ai/meta').then((m) => { aiMeta = { ...m, kind }; fillMeta(m); }).catch(() => {});

    // Niveau: eine Stufe – oder „4 Stufen“ (Grundlegend bis Schwer in einem Quiz, Lehrkraft wählt beim Start); Präsentationen haben keine Schwierigkeit
    const lvlHint = h('p.muted.ai-lvl-hint', 'Die KI erstellt vier gut abgestufte Fassungen: Grundlegend · Leicht · Mittel · Schwer (Hilfen/Scaffolding erst ab Mittel). Inhalt und Umfang der Aufgaben wachsen mit der Stufe. Beim Starten wählst du, welche Stufe ‹der Kurs› spielt. Die Anzahl gilt je Stufe.');
    const lvlWrap = h('span');
    const drawLvl = () => {
      video.hidden = videoHint.hidden = f.art !== 'video'; count.hidden = f.art === 'video';
      if (['survey', 'slides', 'video'].includes(f.art) && f.niveau === 'gestuft') f.niveau = school || uni ? 'mittel' : 'auto';
      lvlWrap.replaceChildren(seg([...(school || uni ? [] : [['auto', 'Automatisch']]), ['leicht', 'Leicht'], ['mittel', 'Mittel'], ['schwer', 'Schwer'], ...(['survey', 'slides', 'video'].includes(f.art) ? [] : [['gestuft', '4 Stufen']])], f.niveau, (v) => { f.niveau = v; drawLvl(); later(); }));
      lvlHint.hidden = f.niveau !== 'gestuft';
    };
    const lvlSeg = lvlWrap;
    drawLvl();
    const params = () => ({ ...(focus ? { diagnose: focus.text } : {}), art: f.art, niveau: f.niveau, ...(school ? { land: land.value, schulart: schulart.value, klasse: klasse.value } : { ...(uni ? { phase: phase.value, veranstaltung: event.value } : {}), zielgruppe: group.value.trim() }), sprache: lang.value, fach: school || uni ? fach.value.trim() : '', thema: topic.value.trim(), ...(f.art === 'video' ? { video: video.value.trim() } : { anzahl: count.value }), hinweise: wishes.value.trim() });
    // Prompt schon beim Ausfüllen holen, damit "Kopieren" sofort klappt (Safari erlaubt das Kopieren nur direkt nach dem Klick)
    let promptText = '', version = 0, rt = null;
    const refresh = () => {
      const v = ++version;
      return api('/api/ai/prompt', { body: params() }).then((r) => { if (v === version) promptText = r.prompt; }).catch(() => {});
    };
    const later = () => { promptText = ''; clearTimeout(rt); rt = setTimeout(refresh, 250); };
    for (const el of [land, schulart, klasse, phase, event, group, lang, fach, topic, video, count, wishes]) { el.addEventListener('input', later); el.addEventListener('change', later); }
    refresh();

    const promptBox = h('textarea.input', { readonly: true, hidden: true, rows: 6, 'aria-label': 'Prompt' });
    const formErr = h('div.ai-err');
    const copyBtn = h('button.btn.primary', { 'data-tour': 'ai.copy', type: 'button' }, icon('clipboard-list'), ' Prompt kopieren');
    copyBtn.addEventListener('click', async () => {
      const p = params();
      const missing = [f.art === 'video' && !videoSource(p.video) && 'gültiger Video-Link', f.art !== 'video' && !p.thema && 'Thema', (school || uni) && !p.fach && 'Fach', school && !p.klasse && 'Jahrgangsstufe', school && !p.land && 'Bundesland', uni && !p.phase && 'Studienphase'].filter(Boolean);
      formErr.textContent = missing.length ? `Bitte noch angeben: ${missing.join(', ')}` : '';
      if (missing.length) return;
      store.set('ai-form', { ...last, art: f.art, niveau: f.niveau, ...(school ? { land: p.land, schulart: p.schulart, klasse: p.klasse } : { zielgruppe: p.zielgruppe, ...(uni ? { phase: p.phase, veranstaltung: p.veranstaltung } : {}) }), sprache: p.sprache, fach: p.fach, anzahl: Number(count.value) });
      if (!promptText) { clearTimeout(rt); await refresh(); }
      promptBox.value = promptText;
      try { await navigator.clipboard.writeText(promptText); copyBtn.replaceChildren(icon('check'), ' Kopiert'); setTimeout(() => { copyBtn.replaceChildren(icon('clipboard-list'), ' Prompt kopieren'); }, 2000); }
      catch { promptBox.hidden = false; promptBox.select(); }
    });
    const answer = h('textarea.input', { placeholder: 'Antwort der KI hier einfügen …', rows: 6, 'aria-label': 'Antwort der KI' });
    const info = h('div', { style: { minHeight: '1.3em', fontWeight: 700 } });
    const hintBox = h('ul.ai-hints');
    const applyBtn = h('button.btn.primary', { type: 'button', disabled: true }, 'Übernehmen');
    let parsed = null;
    const check = () => {
      parsed = null;
      hintBox.replaceChildren();
      if (!answer.value.trim()) { info.textContent = ''; applyBtn.disabled = true; return; }
      try {
        parsed = parseAiJson(answer.value);
        arrangeQuizOptions(parsed.items);
        const gone = aiSourced(parsed);
        hintBox.replaceChildren(...[...(gone ? [gone === 1 ? '1 Fehlvorstellung ohne Quelle wurde entfernt.' : `${gone} Fehlvorstellungen ohne Quelle wurden entfernt.`] : []), ...aiQualityHints(parsed.items)].map((t) => h('li', t)));
        const pics = parsed.items.filter((q) => q && (q.svg || q.imageUrl || q.image)).length;
        const lvls = new Set(parsed.items.map(levelIdx).filter((x) => x != null));
        info.textContent = `✓ ${parsed.items.length} Elemente erkannt` + (lvls.size ? ` in ${lvls.size} ${lvls.size === 1 ? 'Stufe' : 'Stufen'}` : '') + (pics ? `, ${pics} mit Bild` : '');
        info.style.color = 'var(--green)'; applyBtn.disabled = false;
      } catch (e) { info.textContent = e.message; info.style.color = 'var(--red)'; applyBtn.disabled = true; }
    };
    answer.addEventListener('input', check);
    applyBtn.addEventListener('click', async () => {
      if (!parsed) return;
      applyBtn.disabled = true;
      applyBtn.replaceChildren(icon('hourglass'), ' Wird übernommen …');
      try {
        if (mode === 'append') { await onItems(parsed.items, parsed.data.misconceptions); close(); return; }
        const body = { ...parsed.data };
        if (!body.title) body.title = topic.value.trim() || 'KI-Entwurf';
        const s = await api('/api/surveys', { body: { ...body, dir: lastDir } });
        close();
        if (s.warnings && s.warnings.length) imageWarnings(s.warnings);
        go('#/edit/' + s.id);
      } catch (e) { info.textContent = e.message; info.style.color = 'var(--red)'; applyBtn.disabled = false; applyBtn.textContent = 'Übernehmen'; }
    });
    return [
      h('h2', icon('sparkle'), ' Mit KI erstellen'),
      focus ? h('details.ai-focus', h('summary', 'Grundlage: Fehler und Fehlvorstellungen aus dem Fehlerheft, ohne Namen'), h('pre', focus.text)) : null,
      h('div.ai-steps',
        h('div.ai-step', h('h3', h('i', '1'), 'Was soll entstehen?'),
          mode === 'append' ? null : tourMark('ai.kind', seg([['presentation', 'Folien + Quiz'], ['slides', 'Nur Folien'], ['quiz', 'Nur Quiz'], ['survey', 'Nur Abstimmung'], ['video', 'Video-Quiz']], f.art, (v) => { f.art = v; drawLvl(); later(); })),
          h('div.ai-grid', { 'data-tour': 'ai.school' }, ...(school ? [land, schulart, klasse] : uni ? [phase, event, group] : [group]), school || uni ? fach : null, faecher),
          video, topic,
          h('div.ai-grid', { 'data-tour': 'ai.level' }, h('div.ai-lvl', h('span.muted', 'Niveau'), lvlSeg), count, lang),
          lvlHint, videoHint,
          wishes, formErr, copyBtn, promptBox),
        h('div.ai-step', { 'data-tour': 'ai.open' }, h('h3', h('i', '2'), 'In deine KI einfügen'),
          h('p.muted', `Die Websuche muss eingeschaltet sein: Die KI recherchiert zuerst ${school ? 'Lehrplan und typische Fehler' : uni ? 'Fachquellen und typische Fehler' : 'das Thema'} (dauert 1–3 Minuten).`),
          h('p.adm-hint', '🔒 Datenschutz: Keine Namen, Noten, Fotos oder andere persönlichen Daten von ‹Schülerinnen und Schülern› in den Auftrag oder die Wünsche schreiben – der KI-Anbieter (oft in den USA) bekommt alles, was du einfügst. Bitte nur KI-Dienste nutzen, die die ‹Schule› zulässt.'),
          h('div.ai-open',
            h('a.btn', { href: 'https://claude.ai/new', target: '_blank', rel: 'noopener noreferrer' }, 'Claude ', icon('arrow-up-right')),
            h('a.btn', { href: 'https://chatgpt.com/', target: '_blank', rel: 'noopener noreferrer' }, 'ChatGPT ', icon('arrow-up-right')),
            h('a.btn', { href: 'https://gemini.google.com/app', target: '_blank', rel: 'noopener noreferrer' }, 'Gemini ', icon('arrow-up-right'))),
          canConnectAI() && h('p.muted', 'Noch bequemer: ', h('button.linklike', { type: 'button', onclick: () => { close(); connectDialog(); } }, 'QuizE direkt mit deiner KI verbinden'), ' – dann entfällt das Kopieren.')),
        h('div.ai-step', { 'data-tour': 'ai.answer' }, h('h3', h('i', '3'), 'Antwort einfügen'), answer, info, hintBox, applyBtn,
          h('p.muted', 'Vor dem Einsatz bitte prüfen – auch eine KI macht Fehler.'))),
    ];
  }, { wide: true, tour: 'ai', x: true });
}

// ===================================================== Bilder vorbereiten
/** Bild im Browser verkleinern (max. 1600 px), damit Upload und Schülergeräte schnell bleiben */
async function prepareImage(file, MAX = 1600, maxBytes = 1.5 * 1024 * 1024) {
  if (!/^image\/(png|jpe?g|webp|gif)$/.test(file.type)) throw new Error('Bitte ein Bild (JPG, PNG, WebP oder GIF) wählen.');
  if (file.type === 'image/gif') {
    if (file.size > 8 * 1024 * 1024) throw new Error('Das GIF ist zu groß (max. 8 MB).');
    return blobToDataUrl(file);
  }
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((resolve, reject) => { const i = new Image(); i.onload = () => resolve(i); i.onerror = () => reject(new Error('Das Bild konnte nicht gelesen werden.')); i.src = url; });
    const k = Math.min(1, MAX / Math.max(img.naturalWidth, img.naturalHeight));
    if (k === 1 && file.size <= maxBytes) return blobToDataUrl(file);
    const cv = document.createElement('canvas');
    cv.width = Math.round(img.naturalWidth * k);
    cv.height = Math.round(img.naturalHeight * k);
    const ctx = cv.getContext('2d');
    let blob;
    if (file.type === 'image/png') {
      ctx.drawImage(img, 0, 0, cv.width, cv.height);
      blob = await new Promise((r) => cv.toBlob(r, 'image/webp', 0.88));
      if (!blob || blob.type !== 'image/webp') blob = await new Promise((r) => cv.toBlob(r, 'image/png'));
    } else {
      ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, cv.width, cv.height);
      ctx.drawImage(img, 0, 0, cv.width, cv.height);
      blob = await new Promise((r) => cv.toBlob(r, 'image/webp', 0.85));
      if (!blob || blob.type !== 'image/webp') blob = await new Promise((r) => cv.toBlob(r, 'image/jpeg', 0.85));
    }
    return blobToDataUrl(blob);
  } finally { URL.revokeObjectURL(url); }
}

// ===================================================== Teilen & Import
/** Datei-Export: Bilder als data-URL eingebettet, damit die Datei überall vollständig ist */
async function exportable(s) {
  const dataUrl = async (name) => { try { return await blobToDataUrl(await (await fetch(mediaUrl(name))).blob()); } catch { return ''; } };
  const questions = await Promise.all(s.questions.map(async ({ id, image, image2, bg, optionImages, ...q }) => {
    if (image) { const d = await dataUrl(image); if (d) q.imageData = d; }
    if (image2) { const d = await dataUrl(image2); if (d) q.image2Data = d; }
    // Hintergrundbild und Antwortbilder ebenfalls eingebettet (sonst fehlen sie auf einem anderen Server)
    if (bg) { const d = await dataUrl(bg); if (d) q.bgData = d; }
    if (Array.isArray(optionImages)) q.optionImages = await Promise.all(optionImages.map((x) => (x ? dataUrl(x) : '')));
    return q;
  }));
  return { format: 'quize', version: 2, title: s.title, theme: s.theme, ...(s.design ? { design: s.design } : {}), ...(s.pinDefault ? { pinDefault: s.pinDefault } : {}), ...(s.bgDefault ? { bgDefault: s.bgDefault } : {}), ...(s.blurDefault ? { blurDefault: s.blurDefault } : {}), qa: s.qa, ...(s.levels ? { levels: true } : {}), ...((s.outline || []).length ? { outline: s.outline } : {}), ...((s.sources || []).length ? { sources: s.sources } : {}), ...((s.misconceptions || []).length ? { misconceptions: s.misconceptions } : {}), questions };
}
/**
 * Sicherung: alle Präsentationen der Übersicht in einer Datei (Fragen, Folien, Einstellungen, Bilder eingebettet) –
 * ohne Ergebnisse und Teilnehmende. Immer mit der ganzen Ordnerstruktur (Version 2):
 *   dirs: [{ id, name, parent }], folders: [{ id, name, parent, open }] (Gruppenordner),
 *   je Präsentation dir (Ordner) bzw. folder + group + pupilCode (Präsentation einer Gruppe).
 * Wiederherstellen über „Import“ (legt jede Präsentation neu an und baut die Ordner wieder auf).
 */
async function backupAll(btn) {
  const label = [...btn.childNodes];
  btn.disabled = true;
  try {
    const offline = window.lessonStore?.offline();
    const [rows, dl, fl] = await Promise.all([api('/api/surveys'), api('/api/dirs'), offline ? [] : api('/api/folders')]);
    const list = offline ? rows.filter(row => !lessonStore.collaborative(row)) : rows;
    if (!list.length && !dl.length && !fl.length) return toast('Noch keine Präsentationen zum Sichern.');
    const surveys = [];
    for (const [i, row] of list.entries()) {
      btn.replaceChildren(icon('hourglass'), ` ${i + 1} / ${list.length}`);
      try {
        const full = await api('/api/surveys/' + row.id);
        const where = row.folder ? { folder: row.folder, group: full.group || row.group, pupilCode: full.pupilCode } : row.dir ? { dir: row.dir } : {};
        const packed = window.LocalWork ? await LocalStore.pack(full, LocalStore.localBlob, true)
          : offline ? await LocalImport.portable(full) : await exportable(full);
        surveys.push({ ...packed, ...where });
      } catch (e) { throw new Error('Sicherung abgebrochen bei „' + plain(row.title) + '“. ' + e.message); }
    }
    const dirs = dl.map((d) => ({ id: d.id, name: d.name, parent: d.parent || null }));
    const folders = fl.map((f) => ({ id: f.id, name: f.name, parent: f.parent || null, open: !!f.open }));
    const day = new Date().toISOString().slice(0, 10);
    await writeQuize(`QuizE-Sicherung-${day}.quize`, JSON.stringify({ format: 'quize-backup', version: 2, createdAt: new Date().toISOString(), count: surveys.length, dirs, folders, surveys }, null, 1));
    if (window.Capacitor?.Plugins?.QuizeView || (IN_APP && window.lessonStore)) return;
    const extra = [dirs.length ? nOf(dirs.length, 'Ordner', 'Ordner') : '', folders.length ? nOf(folders.length, 'Gruppenordner', 'Gruppenordner') : ''].filter(Boolean).join(', ');
    toast(`${nOf(surveys.length, 'Präsentation', 'Präsentationen')}${extra ? ' und ' + extra : ''} gesichert (ohne Ergebnisse)`, 'ok');
  } catch (e) { toast(e.message, 'error'); } finally { btn.disabled = false; btn.replaceChildren(...label); }
}
/** Sicherungsdatei (format quize-backup) erkennen – sonst null */
function backupOf(text) {
  try { const d = JSON.parse(text); return d && d.format === 'quize-backup' && Array.isArray(d.surveys) ? d : null; } catch { return null; }
}
async function sendExportToApp(name, content) {
  if (content.length > 25 * 1024 * 1024) throw new Error('Die Exportdatei ist zu groß für die App.');
  const token = LocalStore.newId('');
  for (let offset = 0; offset < content.length; offset += 12000) {
    const part = content.slice(offset, offset + 12000);
    if (!appNotify('deck-export', { name, token, offset, part, last:offset+part.length === content.length })) throw new Error('App nicht erreichbar.');
    if (offset % 240000 === 0) await sleep(10);
  }
}
async function writeQuize(name, content, target = null) {
  const native = window.Capacitor?.Plugins?.QuizeView;
  if (native?.saveDeck) await native.saveDeck({name, content});
  else if (IN_APP && window.lessonStore) {
    if (new Blob([content]).size > 25 * 1024 * 1024) throw new Error('Die Kopie ist größer als 25 MB.');
    await sendExportToApp(name, content);
  } else if (target) {
    const out = await target.createWritable();
    try { await out.write(content); await out.close(); }
    catch (e) { await out.abort().catch(() => {}); throw e; }
  } else downloadFile(name, content);
}
async function saveSurveyFile(survey, btn) {
  const label = btn && [...btn.childNodes];
  if (btn) { btn.disabled = true; btn.replaceChildren(icon('hourglass'), ' …'); }
  try {
    const name = safeFileName(plain(survey.title)) + '.quize';
    const native = window.Capacitor?.Plugins?.QuizeView;
    const target = !native && !IN_APP && window.showSaveFilePicker && navigator.userActivation?.isActive
      ? await window.showSaveFilePicker({ suggestedName:name, types:[{ description:'QuizE', accept:{'application/json':['.quize']} }] }) : null;
    const deck = window.LocalWork ? await LocalStore.pack(survey, LocalStore.localBlob, true) : await LocalImport.portable(survey);
    const content = JSON.stringify(deck);
    await writeQuize(name, content, target);
  } catch (e) { if (e.name !== 'AbortError') toast(e.message, 'error'); }
  finally { if (btn) { btn.disabled = false; btn.replaceChildren(...label); } }
}
/**
 * Teilen: „Lehrkräfte“ (gemeinsam bearbeiten oder Kopie schicken – nur die Erstellerin) oder „Link & QR“
 * (Stand jetzt, für alle, auch außerhalb der Plattform).
 */
async function shareDialog(survey, tab = 'team') {
  const iso = !!(user && user.isolated); // isoliertes Konto (Einstellung der Admin): nur als Datei teilen
  const canTeam = !iso && !!survey.id && !survey.folder && !(survey.access && survey.access.shared);
  if (!canTeam) tab = 'link';
  let closeDlg = () => {};
  const pane = h('div.share-pane');
  const tabs = canTeam ? h('div.seg.share-tabs', { 'data-tour': 'share.tabs', role: 'tablist' },
    h('button', { type: 'button', role: 'tab', onclick: () => show('team') }, icon('people'), ' ‹Lehrkräfte›'),
    h('button', { type: 'button', role: 'tab', onclick: () => show('link') }, icon('link'), ' Link & QR')) : null;
  function show(t) {
    tab = t;
    if (tabs) [...tabs.children].forEach((b, i) => { const on = (i === 0) === (t === 'team'); b.classList.toggle('on', on); b.setAttribute('aria-selected', String(on)); });
    pane.replaceChildren(h('div.share-wait', h('div.spinner')));
    (t === 'team' ? teamPane : linkPane)().catch((e) => pane.replaceChildren(h('p.ai-err', e.message)));
  }

  // ---- Link & QR: nur für Lehrkräfte mit Konto; Art (Kopie / gemeinsam) legt die Erstellerin hier fest
  let linkCache = null;
  const canCollabLink = !survey.folder;
  async function linkPane(kindWanted) {
    if (iso) {
      const fileBtn = h('button.btn', { onclick: () => saveSurveyFile(survey, fileBtn) }, '⤓ Datei (.quize)');
      pane.replaceChildren(
        h('p.share-note', { 'data-tour': 'share.iso' }, icon('lock'), ' Dein Konto ist in keiner Organisation (isoliert): Teilen mit anderen ‹Lehrkräften› auf QuizE ist nicht möglich. Als Datei kannst du die Präsentation weitergeben.'),
        h('div.insp-actions', { 'data-tour': 'share.linkacts' }, fileBtn, h('button.btn.primary', { onclick: () => closeDlg() }, 'Fertig')));
      return;
    }
    if (!linkCache || kindWanted) {
      const r = await api('/api/shares', { body: { surveyId: survey.id, ...(kindWanted ? { kind: kindWanted } : {}) } });
      linkCache = { link: QZ.link('/i/' + r.id), id: r.id, kind: r.kind };
    }
    if (tab !== 'link') return;
    const { link, kind: lk } = linkCache;
    const svg = qrSvg(link, { ecc: 'M', margin: 3 });
    const fileBtn = h('button.btn', { onclick: () => saveSurveyFile(survey, fileBtn) }, '⤓ Datei (.quize)');
    const tile = (k, icon, title, sub) => h('button.sd-tile' + (lk === k ? '.on' : ''), {
      type: 'button', 'aria-pressed': String(lk === k),
      onclick: async () => { if (lk === k) return; try { await linkPane(k); toast(k === 'collab' ? 'Wer den Link übernimmt, arbeitet jetzt mit.' : 'Wer den Link übernimmt, bekommt jetzt eine Kopie.', 'ok'); } catch (e) { toast(e.message, 'error'); } },
    }, h('span.sd-ic', icon), h('b', title), h('small', sub));
    async function stopLink() {
      if (!(await confirmBox('Link abschalten? Der Link und der QR-Code funktionieren dann nicht mehr. Wer schon mitarbeitet oder eine Kopie hat, behält sie. Beim nächsten Teilen entsteht ein neuer Link.', 'Abschalten'))) return;
      try { await api('/api/shares/' + linkCache.id, { method: 'DELETE' }); linkCache = null; toast('Link abgeschaltet.', 'ok'); closeDlg(); } catch (e) { toast(e.message, 'error'); }
    }
    pane.replaceChildren(
      canCollabLink ? h('h3', 'Was passiert beim Übernehmen?') : null,
      canCollabLink ? h('div.sd-tiles', { 'data-tour': 'share.linkkind' }, tile('copy', icon('mail-open'), 'Kopie', 'Jede:r bekommt eine eigene Kopie (Stand jetzt)'), tile('collab', icon('handshake'), 'Gemeinsam bearbeiten', 'Alle arbeiten in dieser Präsentation mit')) : null,
      h('div.share-qr', { 'data-tour': 'share.qr' }, svg,
        h('div.share-link', h('input.input', { value: link, readonly: true, onfocus: (e) => e.target.select(), 'aria-label': 'Link' }),
          h('button.btn', { onclick: async () => { try { await navigator.clipboard.writeText(link); toast('Link kopiert', 'ok'); } catch { toast('Kopieren nicht möglich', 'error'); } } }, 'Kopieren')),
        h('p.share-note', icon('lock'), ' Nur für ‹Lehrkräfte› mit QuizE-Konto', lk === 'collab' ? ' · Übernehmen = mitarbeiten' : ' · Übernehmen = eigene Kopie')),
      h('div.insp-actions', { 'data-tour': 'share.linkacts' }, h('div', { style: { display: 'flex', gap: '8px', flexWrap: 'wrap' } }, fileBtn,
        h('button.btn', { onclick: () => downloadFile(safeFileName(plain(survey.title)) + '-qr.svg', new XMLSerializer().serializeToString(svg), 'image/svg+xml') }, '⤓ QR-Bild'),
        h('button.btn.ghost.danger', { onclick: stopLink }, 'Link abschalten')),
        h('button.btn.primary', { onclick: () => closeDlg() }, 'Fertig')));
  }

  // ---- Lehrkräfte: gemeinsam bearbeiten oder Kopie schicken
  let colleagues = null;
  const picked = new Set();
  let kind = store.get('ms:shareKind', 'collab') === 'copy' ? 'copy' : 'collab';
  async function teamPane() {
    if (!colleagues) colleagues = await api('/api/colleagues');
    let acc = await api(`/api/surveys/${survey.id}/share`).catch(() => []);
    if (tab !== 'team') return;
    if (!colleagues.length) { pane.replaceChildren(h('div.card.empty.share-none', { 'data-tour': 'share.none' }, h('div.big-emoji', icon('people')), h('p', 'Noch keine weiteren ‹Lehrkräfte› auf der Plattform.'))); return; }
    const kindBox = h('div.sd-tiles', { 'data-tour': 'share.kind' });
    const search = h('input.input', { 'data-tour': 'share.search', type: 'search', placeholder: 'Name suchen …', 'aria-label': '‹Lehrkraft:Konto› suchen', autocomplete: 'off' });
    const listEl = h('div.pick-list', { 'data-tour': 'share.list', role: 'group', 'aria-label': '‹Lehrkräfte›' });
    const sendBtn = h('button.btn.primary', { 'data-tour': 'share.send', onclick: send });
    const accBox = h('div.share-access', { 'data-tour': 'share.access' });
    const tile = (k, icon, title, sub) => h('button.sd-tile' + (kind === k ? '.on' : ''), { type: 'button', 'aria-pressed': String(kind === k), onclick: () => { kind = k; store.set('ms:shareKind', k); drawKind(); drawList(); drawBtn(); } },
      h('span.sd-ic', icon), h('b', title), h('small', sub));
    const drawKind = () => kindBox.replaceChildren(
      tile('collab', icon('handshake'), 'Gemeinsam bearbeiten', 'Eine Präsentation – alle arbeiten darin'),
      tile('copy', icon('mail-open'), 'Kopie schicken', 'Jede:r bekommt eine eigene Kopie'));
    const statusOf = (cid) => {
      const e = acc.find((x) => x.to === cid && x.kind === 'collab');
      return e ? (e.accepted ? 'arbeitet mit' : 'eingeladen') : '';
    };
    function drawList() {
      const q = search.value.trim().toLowerCase();
      const shown = colleagues.filter((c) => !q || c.name.toLowerCase().includes(q));
      listEl.replaceChildren(...shown.map((c) => {
        const st = kind === 'collab' ? statusOf(c.id) : '';
        return h('label.pick-row' + (st ? '.off' : '') + (picked.has(c.id) ? '.on' : ''),
          h('input', { type: 'checkbox', checked: picked.has(c.id) && !st, disabled: !!st, onchange: (e) => { if (e.target.checked) picked.add(c.id); else picked.delete(c.id); e.target.closest('.pick-row').classList.toggle('on', e.target.checked); drawBtn(); } }),
          personAva(c.id, c.name),
          h('span.pick-name', c.name),
          st ? h('small.pick-st', st) : null);
      }), shown.length ? null : h('p.muted.pick-none', 'Niemand gefunden.'));
    }
    function drawBtn() {
      const n = [...picked].filter((x) => !(kind === 'collab' && statusOf(x))).length;
      sendBtn.disabled = !n;
      sendBtn.textContent = (kind === 'collab' ? 'Einladen' : 'Schicken') + (n ? ` (${n})` : '');
    }
    function drawAcc() {
      if (!acc.length) { accBox.replaceChildren(); return; }
      const label = (e) => (e.kind === 'collab' ? (e.accepted ? [icon('handshake'), ' arbeitet mit'] : [icon('hourglass'), ' eingeladen']) : [icon('mail-open'), ' Kopie geschickt']);
      accBox.replaceChildren(h('h3', 'Geteilt mit'), ...acc.map((e) => h('div.acc-row',
        personAva(e.to, e.name),
        h('span.acc-name', e.name), h('small.acc-st', label(e)),
        h('button.btn.icon.ghost.acc-x', {
          title: e.kind === 'collab' && e.accepted ? 'Zugriff entziehen' : 'Zurückziehen', 'aria-label': (e.kind === 'collab' && e.accepted ? 'Zugriff entziehen: ' : 'Zurückziehen: ') + e.name,
          onclick: async () => {
            if (e.kind === 'collab' && e.accepted && !(await confirmBox(`${e.name} den Zugriff entziehen? Die Präsentation verschwindet aus deren Übersicht.`, 'Entziehen'))) return;
            try { await api('/api/invites/' + e.id, { method: 'DELETE' }); } catch { /* schon weg */ }
            acc = acc.filter((x) => x !== e); drawAcc(); drawList(); drawBtn();
          },
        }, icon('close')))));
    }
    async function send() {
      const to = [...picked].filter((x) => !(kind === 'collab' && statusOf(x)));
      if (!to.length) return;
      sendBtn.disabled = true;
      try {
        const r = await api(`/api/surveys/${survey.id}/share`, { body: { to, kind } });
        toast(kind === 'collab' ? `${r.added === 1 ? 'Einladung' : r.added + ' Einladungen'} verschickt – erscheint bei den anderen unter der Glocke.` : `${r.added === 1 ? 'Kopie' : r.added + ' Kopien'} geschickt (Stand jetzt).`, 'ok');
        picked.clear();
        acc = await api(`/api/surveys/${survey.id}/share`).catch(() => acc);
        drawList(); drawAcc();
      } catch (e) { toast(e.message, 'error'); }
      drawBtn();
    }
    search.addEventListener('input', drawList);
    drawKind(); drawList(); drawBtn(); drawAcc();
    pane.replaceChildren(
      h('h3', 'Wie?'), kindBox,
      h('h3', 'Mit wem?'), search, listEl,
      h('div.share-send', sendBtn),
      accBox);
  }

  closeDlg = modal(() => [
    h('div.sd-head',
      h('div.sd-title', h('h2', 'Teilen'), h('p.sd-sub', plain(survey.title || ''))),
      tabs,
      tourBtn('share'),
      h('button.btn.icon.ghost.sd-x', { type: 'button', title: 'Schließen', 'aria-label': 'Schließen', onclick: () => closeDlg() }, icon('close'))),
    pane,
  ]);
  show(tab);
}
async function importSurvey(data) {
  if (hasForeignImages(data)) await ensureImageRights();
  const files = Array.isArray(data.materials) ? data.materials.filter(m => m?.kind === 'file' && m.data) : [];
  if (files.length) {
    if (window.lessonStore?.offline()) throw new Error('Dateien mit Anhängen bitte unter „Auf diesem Gerät“ öffnen oder die Plattform verbinden.');
    if (!await confirmBox('Ich darf die enthaltenen Dateianhänge auf diesen Server übertragen.', 'Rechte bestätigen', { safe:true })) throw new Error('Abgebrochen');
    for (const m of files) {
      const saved = await api('/api/material', { body:{name:m.name, data:m.data, rights:true} });
      m.file = saved.file;
      delete m.data;
    }
  }
  const s = await api('/api/surveys', { body: { ...data, dir: lastDir } });
  toast(`„${plain(s.title)}“ importiert`, 'ok');
  return s;
}
/** .quize-Dateien (auch ältere mit anderer Endung) und beliebiges (KI-)JSON */
function parseSurveyText(text) {
  try {
    const deck = JSON.parse(text);
    if (deck?.format === 'quize' && deck.questions?.length && Array.isArray(deck.questions)) return deck;
  } catch { /* JSON aus Freitext */ }
  return parseAiJson(text).data;
}
function importDialog(pick = false) {
  modal((close) => {
    const err = h('div.error-msg');
    const file = h('input', { type: 'file', accept: window.Capacitor || IN_APP || window.lessonStore ? '*/*' : '.quize,.mscore,.json,application/json,text/plain,application/octet-stream', hidden: true });
    const zone = h('div.drop-zone', { 'data-tour': 'import.drop', tabindex: 0, role: 'button', onclick: () => file.click(), onkeydown: (e) => { if (e.key === 'Enter' || e.key === ' ') file.click(); } }, icon('file'), ' .quize-Datei oder Sicherung ablegen oder wählen');
    async function handleText(t) {
      err.textContent = '';
      const backup = backupOf(t);
      if (backup) return restoreBackup(backup);
      try {
        const s = window.LocalWork ? await LocalStore.receive(parseSurveyText(t), lastDir) : await importSurvey(parseSurveyText(t));
        close();
        go('#/edit/' + s.id);
      } catch (e) { err.textContent = e.message; }
    }
    // Sicherung: Ordnerstruktur wieder aufbauen (gleichnamige Ordner an gleicher Stelle werden zusammengeführt),
    // jede Präsentation neu anlegen (vorhandene bleiben unverändert), danach zurück zur Übersicht
    async function restoreBackup(backup) {
      if (!window.LocalWork && hasForeignImages(backup.surveys)) await ensureImageRights();
      const n = backup.surveys.length;
      const bDirs = (Array.isArray(backup.dirs) ? backup.dirs : []).filter((d) => d && d.id && d.name);
      const bFolders = (!window.LocalWork && Array.isArray(backup.folders) ? backup.folders : []).filter((f) => f && f.id && f.name);
      // ältere Sicherungen ohne Ordner: wie bisher in den offenen Ordner
      const structured = !!(backup.version >= 2 || bDirs.length || bFolders.length);
      const what = [nOf(n, 'Präsentation', 'Präsentationen'), bDirs.length ? nOf(bDirs.length, 'Ordner', 'Ordnern') : '', bFolders.length ? nOf(bFolders.length, 'Gruppenordner', 'Gruppenordnern') : ''].filter(Boolean);
      const whatTxt = what.length > 1 ? what.slice(0, -1).join(', ') + ' und ' + what[what.length - 1] : what[0];
      if (!(await confirmBox(`Sicherung vom ${new Date(backup.createdAt).toLocaleDateString('de-DE')} mit ${whatTxt} wiederherstellen? ${structured ? 'Die Ordner entstehen wieder unter „Meine Präsentationen“ (gleichnamige werden zusammengeführt), die' : 'Die'} Präsentationen kommen zusätzlich zu deinen jetzigen hinzu.`, 'Wiederherstellen'))) return;
      let ok = 0;
      const failed = [];
      const dMap = new Map(); // alte Ordner-ID → neue
      const fMap = new Map(); // alter Gruppenordner → neuer
      if (structured) {
        zone.replaceChildren(icon('hourglass'), ' Ordner …');
        const [haveDirs, haveFolders] = await Promise.all([api('/api/dirs').catch(() => []), api('/api/folders').catch(() => [])]);
        const byId = new Map(bDirs.map((d) => [d.id, d]));
        const busy = new Set();
        const ensure = async (old) => { // Ordner (mit allen übergeordneten) anlegen oder vorhandenen nehmen
          if (dMap.has(old)) return dMap.get(old);
          if (!old || !byId.has(old) || busy.has(old)) return null; // unbekannt oder Schleife in der Datei
          busy.add(old);
          const d = byId.get(old);
          const parent = await ensure(d.parent);
          let x = haveDirs.find((y) => y.name === d.name && (y.parent || null) === parent);
          if (!x) {
            try { x = await api('/api/dirs', { body: { name: d.name, parent } }); haveDirs.push(x); } catch (e) { failed.push(`Ordner „${d.name}“: ${e.message}`); }
          }
          dMap.set(old, x ? x.id : parent);
          return dMap.get(old);
        };
        for (const d of bDirs) await ensure(d.id);
        for (const f of bFolders) {
          const parent = await ensure(f.parent);
          let x = haveFolders.find((y) => y.name === f.name && (y.parent || null) === parent);
          if (!x) {
            try {
              x = await api('/api/folders', { body: { name: f.name, parent } });
              if (f.open === false) await api('/api/folders/' + x.id, { method: 'PUT', body: { open: false } }); // war geschlossen → bleibt zu
              haveFolders.push(x);
            } catch (e) { failed.push(`Gruppenordner „${f.name}“: ${e.message}`); }
          }
          if (x) fMap.set(f.id, x.id);
        }
      }
      for (const [i, s] of backup.surveys.entries()) {
        zone.replaceChildren(icon('hourglass'), ` ${i + 1} / ${n} – ${plain(s.title || '')}`);
        const { dir, folder, group, pupilCode, ...rest } = s;
        try {
          if (window.LocalWork) await LocalStore.receive(rest, structured ? dMap.get(dir) || null : lastDir);
          else if (folder && fMap.has(folder)) await api(`/api/folders/${fMap.get(folder)}/restore`, { body: { survey: rest, group, code: pupilCode } });
          else await api('/api/surveys', { body: { ...rest, ...(folder && group ? { title: `${rest.title || 'Ohne Titel'} (${group})` } : {}), dir: structured ? (dir && dMap.get(dir)) || null : lastDir } });
          ok++;
        } catch (e) { failed.push(`${plain(s.title || 'Ohne Titel')}: ${e.message}`); }
      }
      dashCache = null;
      if (failed.length) { zone.textContent = `${ok} von ${n} wiederhergestellt`; err.textContent = 'Nicht übernommen: ' + failed.join(' · '); return; }
      close();
      toast(`${ok} ${ok === 1 ? 'Präsentation' : 'Präsentationen'} wiederhergestellt${dMap.size || fMap.size ? ', Ordner wieder aufgebaut' : ''}`, 'ok');
      if (isDashHash(location.hash)) dashboard(); else route(); // Übersicht neu laden (nicht nur neu zeichnen)
    }
    file.addEventListener('change', async () => {
      try { if (file.files[0]) await handleText(await file.files[0].text()); }
      catch (e) { err.textContent = e.message; }
    });
    if (pick === true) queueMicrotask(() => file.click());
    zone.addEventListener('dragover', (e) => { e.preventDefault(); zone.classList.add('over'); });
    zone.addEventListener('dragleave', () => zone.classList.remove('over'));
    zone.addEventListener('drop', async (e) => { e.preventDefault(); zone.classList.remove('over'); if (e.dataTransfer.files[0]) handleText(await e.dataTransfer.files[0].text()); });
    if (window.LocalWork) return [h('h2', 'Importieren'), zone, file, err];
    const linkIn = h('input.input', { placeholder: 'Teilen-Link oder JSON einfügen …', 'aria-label': 'Teilen-Link oder JSON' });
    return [
      h('h2', 'Importieren'),
      zone, file,
      h('div.share-link', { 'data-tour': 'import.link', style: { marginTop: '14px' } }, linkIn, h('button.btn.primary', {
        onclick: async () => {
          err.textContent = '';
          const v = linkIn.value.trim();
          if (/^[[{`]/.test(v)) return handleText(v);
          try { const s = await importSurvey(await loadSharedSurvey(v)); close(); go('#/edit/' + s.id); } catch (e) {
            err.textContent = e.status === 404 && v.includes('/i/') ? 'Dieser Kurzlink gehört zu einem anderen Server. Öffne ihn im Browser und wähle „Als Datei speichern“.' : 'Der Link ist ungültig oder unvollständig.';
          }
        },
      }, 'Importieren')),
      err,
    ];
  }, { tour: 'import', x: true });
}

const shareIdFromPath = () => { const m = location.pathname.match(/^\/i\/([A-Za-z0-9]{8})$/); return m && m[1]; };
async function loadSharedSurvey(text) {
  const m = String(text).match(/\/i\/([A-Za-z0-9]{8})\b/);
  if (m) return api('/api/shares/' + m[1]);
  const i = text.indexOf('#');
  return unpackSurvey(i >= 0 ? text.slice(i + 1) : text);
}
/** Geteilter Link (/i/<id>, ältere Links /import#…): nur für angemeldete Lehrkräfte */
async function importPage() {
  const sid = shareIdFromPath();
  const page = (...kids) => view(themeButton('button.btn.ghost.theme-corner'), h('div.auth-wrap', h('div.card.auth-card.screen-in.imp-card', logo(), ...kids)));
  const toStart = () => { history.replaceState(null, '', '/teacher#/'); route(); };
  // ohne Lehrer-Konto (auch als Schülergruppe angemeldet): erst anmelden, danach erscheint diese Seite wieder
  if (!user || user.pupil) {
    return page(
      h('div.imp-lock', icon('lock')),
      h('h1', 'Geteilte Präsentation'),
      h('p', 'Diese Präsentation wurde mit dir geteilt. Öffnen und übernehmen kannst du sie nur mit einem eigenen QuizE-Konto.'),
      h('div.imp-acts',
        h('button.btn.primary.big.block', { onclick: () => authView('login', 'Melde dich an, um die geteilte Präsentation zu öffnen.') }, '‹Als Lehrkraft anmelden›'),
        user && user.pupil ? h('p.muted.imp-small', 'Dieses Gerät ist gerade als ‹Schülergruppe› angemeldet – das reicht hier nicht.') : null));
  }
  let survey;
  try { survey = sid ? await api('/api/shares/' + sid) : await unpackSurvey(location.hash.slice(1)); } catch (e) {
    return page(h('h1', 'Ungültiger Link'), h('p', e.status === 404 ? e.message : 'Der QR-Code oder Link ist beschädigt.'), h('button.btn.primary', { onclick: toStart }, 'Zur Übersicht'));
  }
  if (usesMath(survey.questions)) loadKatex();
  const kind = survey.kind === 'collab' ? 'collab' : 'copy';
  const fileBtn = h('button.btn.block', { onclick: () => saveSurveyFile(survey, fileBtn) }, '⤓ Als Datei speichern');
  const first = survey.questions[0];
  const open = (surveyId, msg) => { if (msg) toast(msg, 'ok'); history.replaceState(null, '', '/teacher#/edit/' + surveyId); route(); };
  async function accept(btn) {
    btn.disabled = true;
    try {
      if (!sid) { const s = await importSurvey(survey); return open(s.id); } // älterer Link mit eingebetteter Präsentation
      const r = await api(`/api/shares/${sid}/accept`, { body: {} });
      open(r.surveyId, r.kind === 'collab' ? (survey.own ? '' : 'Du arbeitest jetzt mit – die Präsentation steht in deiner Übersicht.') : 'Kopie in deinen Präsentationen');
    } catch (e) { toast(e.message, 'error'); btn.disabled = false; }
  }
  const already = kind === 'collab' && survey.member;
  const label = survey.own ? (kind === 'collab' ? 'Präsentation öffnen' : 'Kopie in meine Präsentationen') : already ? 'Präsentation öffnen' : kind === 'collab' ? 'Mitarbeiten' : 'In meine Präsentationen übernehmen';
  const mainBtn = h('button.btn.primary.big.block', { onclick: (e) => accept(e.currentTarget) }, label);
  page(
    rich('h1', survey.title),
    h('p.imp-meta', lvDots(survey.levels ? [0, 1, 2, 3].map((l) => survey.questions.filter((q) => q.lvl === l).length) : null),
      [survey.from ? `Geteilt von ${survey.own ? 'dir' : survey.from}` : '', countLabel(survey.questions.length, survey.questions.filter(isSlide).length)].filter(Boolean).join(' · ')),
    sid ? h('div.imp-kind' + (kind === 'collab' ? '.collab' : ''),
      h('span.imp-kind-ic', kind === 'collab' ? icon('handshake') : icon('mail-open')),
      h('div', h('b', kind === 'collab' ? 'Gemeinsam bearbeiten' : 'Kopie für deine Sammlung'),
        h('small', kind === 'collab'
          ? (already ? 'Du arbeitest schon mit.' : `Es bleibt eine Präsentation – sie liegt bei ${survey.own ? 'dir' : survey.from}. Löscht sie die Erstellerin, ist sie für alle weg.`)
          : 'Du bekommst eine eigene Kopie. Änderungen daran sieht niemand sonst.'))) : null,
    first ? h('div.pv-frame', { style: { marginBottom: '16px' } }, miniStage(first, { theme: survey.theme, design: survey.design })) : null,
    h('div.imp-acts', mainBtn, fileBtn, h('button.btn.ghost.block', { onclick: toStart }, 'Abbrechen')));
}

/** Host-Test auf dem Server: Sitzung schließen und zurück zur Übersicht */
const testEnd = (st, ctl) => h('button.btn.exit-test', { title: 'Test beenden', onclick: async () => { if (st.phase !== 'ended') await ctl('end'); go('#/'); } }, icon('close'), h('span.lbl-wide', ' Test beenden'));
// ===================================================== Präsentation (Beamer)
function renderPace(st, root, ctl, code, bigQr, sourcesBtn) {
  const snapshot = JSON.stringify([st.phase,st.teams]);
  if (root.dataset.pace === snapshot) return;
  root.dataset.pace = snapshot;

  const lobby = st.phase === 'lobby', ended = st.phase === 'ended';
  const online = st.teams.reduce((n, t) => n + t.online, 0);
  const rows = st.teams.map((t, i) => {
    const tm = TEAMS[t.i];
    const status = t.secondChance ? '↻ Zweite Chance' : lobby ? 'Bereit' : t.done ? 'Im Ziel' : t.completed === t.step ? 'Abgeschlossen' : 'Aufgabe';
    const place = st.teams.findIndex(x => x.avg === t.avg && x.completed === t.completed) + 1;
    return h('div.pace-row', { style: { '--team': tm.color } },
      h('b.pace-pos', lobby ? tm.icon : place + '.'),
      h('div', h('strong', tm.name), h('small', t.online + ' von ' + t.n + ' online')),
      h('div', h('b', status + (lobby || t.done ? '' : ' ' + t.step + ' / ' + t.steps)),
        paceSteps(t)),
      h('strong.pace-points', fmtNum(t.avg), h('small', 'Punkte')));
  });
  const join = !ended && bigQr ? h('button.pace-join', {
    type: 'button', onclick: bigQr, 'aria-label': 'QR-Code zum Beitreten vergrößern', title: 'Zum Beitreten scannen'
  }, qrSvg(QZ.link('/' + code), { margin: 4 }), h('b', formatCode(code))) : null;
  const board = h('main.pace-screen', h('div.pace-panel',
    h('header', join, h('div', h('small', ended ? 'Endstand' : 'Team-Pace' + (st.paceAvg ? ' · Durchschnitt' : '') + ' · ' + online + ' online'),
      h('h1', plain(st.title)))),
    h('div.pace-table', { 'aria-live': 'polite' }, rows),
    h('footer', h('button.btn', { onclick: () => go('#/') }, 'Zur Übersicht'), sourcesBtn?.(st) || null,
      lobby ? h('button.btn.primary.big', { disabled: !online, onclick: () => ctl('teamStart') }, 'Teams starten') : null,
      !lobby && !ended && st.world && !st.paceAvg ? h('button.btn',{onclick:()=>ctl('event',{kind:'secondChance',cancel:!!st.chancePending})},st.chancePending?[icon('reset'), ' Vorgemerkt', icon('close')]:[icon('reset'), ' Zweite Chance']) : null,
      st.test ? testEnd(st, ctl) : ended ? null : h('button.btn', { onclick: async () => { if (await confirmBox('Sitzung für alle beenden?', 'Beenden')) ctl('end'); } }, 'Beenden'))));
  root.replaceChildren(board);
}

// Dieselbe Host-Ansicht und Navigation wie live. Nur der Sitzungszustand bleibt im Arbeitsspeicher.
function rehearsal({ title, theme, design, outline, sources, questions }, publish) {
  let state = {
    title, theme, design, outline: outline || [], sources: sources || [], questions, role: 'teacher', mode: 'live',
    participants: [], qa: [], top: [], results: { answered: 0 }, tasks: [], local: true
  };
  let timer, stopped = false;
  function control(action, data = {}) {
    if (stopped) return;
    if (action === 'end') return route();
    const st = { ...state };
    const now = serverTime();
    switch (action) {
      case 'goto': {
        const q = questions[data.index];
        if (!q) return;
        const lead = Math.max(q.readTime || 0, data.countdown || 0) * 1000;
        const total = isScored(q) && q.time ? q.time * 1000 : 0;
        Object.assign(st, {
          index: data.index, step: data.step || 0, phase: 'open', showResults: !isScored(q),
          startsAt: lead ? now + lead : 0, deadlineTotal: total, deadline: total ? now + lead + total : 0,
          videoPos: data.pos ?? q.start ?? 0, videoAfter: data.after || 0, taskBig: null,
          tasks: questions.slice(data.index + 1, afterTasks(questions, data.index))
            .map(t => ({ id: t.id, type: t.type, title: t.title, answered: 0, total: (t.taskTime || 0) * 1000 }))
        });
        break;
      }
      case 'step': st.step = data.step; break;
      case 'startNow':
        st.startsAt = 0;
        if (st.deadline && state.startsAt > now) st.deadline = now + st.deadlineTotal;
        break;
      case 'timer':
        st.deadlineTotal = data.sec * 1000;
        st.deadline = data.sec ? now + st.deadlineTotal : 0;
        break;
      case 'close':
        Object.assign(st, { phase: 'closed', showResults: true, deadline: 0, startsAt: 0 });
        st.tasks = st.tasks.map(t => ({ ...t, open: false }));
        break;
      case 'open': st.phase = 'open'; break;
      case 'results': st.showResults = !st.showResults; break;
      case 'ask':
        st.tasks = st.tasks.map(t => t.id !== data.id ? t : {
          ...t, asked: true, open: true, seen: false, deadline: t.total ? now + t.total : 0
        });
        break;
      case 'closeTask':
        st.tasks = st.tasks.map(t => data.all || t.id === data.id ? { ...t, open: false } : t);
        if (data.big) st.taskBig = data.big;
        break;
      case 'taskBig': st.taskBig = data.id; break;
      default: return;
    }
    if (st.taskBig) st.tasks = st.tasks.map(t => t.id === st.taskBig && !t.open ? { ...t, seen: true } : t);
    state = st;
    clearTimeout(timer);
    const next = [st.startsAt, st.deadline, ...st.tasks.filter(t => t.open).map(t => t.deadline)].filter(Boolean);
    if (next.length) timer = setTimeout(() => {
      const t = serverTime();
      if (st.deadline && st.deadline <= t) control('close');
      else if (st.startsAt && st.startsAt <= t) control('startNow');
      else control('closeTask', { id: st.tasks.find(x => x.open && x.deadline && x.deadline <= t)?.id });
    }, Math.max(0, Math.min(...next) - now) + 10);
    publish(st);
    return Promise.resolve();
  }
  control.destroy = () => { stopped = true; clearTimeout(timer); };
  return control;
}

async function present(code, deck = null) {
  const P = { st: null, nav: null, navAt: 0 };
  // Ein Knopf pro Sitzung behält seinen Fortschritt auch bei Live-Aktualisierungen.
  let finalPdf;
  const errButton = () => h('button.btn.err-open', { type: 'button', title: 'Häufigste Fehler und mögliche Fehlvorstellungen', onclick: () => errDialog(code, null, P.st?.title) }, icon('clipboard-list'), ' Fehlerheft');
  function showReport(st, actions) {
    if (!deck && st.errors && st.phase === 'ended' && !actions.querySelector('.err-open')) actions.append(errButton());
    if (deck || st.game || st.test || st.phase !== 'ended') return;
    const thanks = root.querySelector('.ended-screen > div');
    if (window.LocalWork && !st.finalResults) {
      if (thanks && !thanks.querySelector('.report-missing'))
        thanks.append(h('p.report-missing', 'Kein PDF verfügbar. Bitte den Session-Server aktualisieren.'));
      return;
    }
    const report = () => st.finalResults || api(`/api/sessions/${code}/export`);
    if (!finalPdf) {
      finalPdf = exportButtons(report)[0];
      finalPdf.textContent = 'Ergebnisse exportieren (PDF)';
      finalPdf.classList.add('primary', 'final-pdf');
    }
    if (thanks) {
      if (!thanks.contains(finalPdf)) {
        thanks.append(finalPdf);
        if (window.LocalWork) thanks.append(h('p.final-note', 'Nur bis zum Verlassen dieser Ansicht verfügbar.'));
      }
    } else actions.append(finalPdf);
    if (!window.LocalWork) actions.append(exportButtons(report)[1]);
  }
  const joinUrl = QZ.link(`/${code}`);
  const host = QZ.host;
  const setTheme = (t) => { document.documentElement.dataset.theme = t; store.set('ms:ptheme', t); };
  const ctl = deck ? rehearsal(deck, st => {
    P.prev = P.st;
    P.st = st;
    P.nav = null;
    P.pend = 0;
    render();
  }) : makeCtl(code);
  const nav = makeNav(P, ctl);

  const progress = h('div.p-progress', { style: { width: '0' } });
  const hintQr = qrSvg(joinUrl, { ecc: 'M', margin: 1 });
  hintQr.addEventListener('click', bigQr);
  const joinHint = h('div.join-hint', hintQr, h('div', h('div', host), h('div', 'Code ', h('b', formatCode(code)))));
  const countEl = h('span', '0');
  const qaPill = h('button.qa-pill', { type: 'button', hidden: true, title: 'Fragen ‹aus dem Kurs› anzeigen', onclick: () => drawer('qa') });
  const count = h('div.p-count', qaPill); // 3D: oben rechts; 2D: wandert unten links auf die Bühne
  // 2D: keine obere Leiste mehr – Code (QR auf Klick), Fragen und Teilnehmende dezent in der unteren Leiste
  // 2D: Teilnehmende dezent unten rechts, Fragen aus der Klasse unten links – auf der Bühne direkt über der Leiste;
  // der Code (QR-Code auf Klick) sitzt klein in der Leiste
  const peopleChip = h('button.p-float.people-float', { type: 'button', hidden: true, title: 'Teilnehmende (P)', onclick: () => drawer('people') }, icon('people'), countEl, h('span.pf-lbl'));
  const codeChip = h('button.p-chip.code-chip', { type: 'button', onclick: () => codeClick() }, icon('qr'), formatCode(code));
  // Kleiner QR-Code oben links auf der Bühne: bleibt über alle Folien stehen, bis er geschlossen wird.
  // Code-Knopf: 1. Druck zeigt ihn, jeder weitere Druck (oder Klick auf den kleinen Code) zeigt ihn groß.
  // Bei der Live-Wertung im eigenen Tempo steht er von selbst da (für Nachzügler), solange ihn niemand geschlossen hat.
  let smallQr = store.get(smallQrKey(code), null);
  const qrFloat = h('div.qr-float', { hidden: true },
    h('button.qf-close', { type: 'button', title: 'Kleinen QR-Code ausblenden', 'aria-label': 'Kleinen QR-Code ausblenden', onclick: () => setSmallQr(false) }, icon('close')),
    h('button.qf-code', { type: 'button', title: 'QR-Code groß zeigen (Q)', onclick: () => bigQr() }, qrSvg(joinUrl, { ecc: 'M', margin: 1 }), h('span.qf-host', host), h('b', formatCode(code))));
  function setSmallQr(on) {
    smallQr = on; store.set(smallQrKey(code), on);
    syncSmallQr(P.st);
  }
  function syncSmallQr(st) {
    const on = smallQr ?? !!(st && st.mode === 'self' && !st.teamPace && st.leaderboard && !st.sprintFinal && !st.classScoring);
    qrFloat.hidden = !on;
    codeChip.classList.toggle('on', on);
    codeChip.title = on ? 'QR-Code groß zeigen (Q)' : 'QR-Code klein oben links einblenden';
  }
  function codeClick() {
    const lobby = P.st && P.st.index < 0 && !P.st.leaderboard; // im Warteraum steht der QR-Code schon groß
    if (!qrFloat.hidden || lobby) bigQr(); else setSmallQr(true);
  }
  // Folie mit Aufgaben (Fragen zur Folie): Knopf „Aufgabe stellen“ unten rechts – bei mehreren erst die Liste 1., 2., …
  const startBtn = h('button.p-start', { type: 'button', hidden: true, title: 'Aufgabe zur Folie auf den Handys starten (A)', 'aria-haspopup': 'menu', onclick: () => askClick() });
  // gestellte Aufgaben: kleine Fenster rechts (sticky); Klick zeigt die Aufgabe groß über der Folie
  const taskDock = h('div.task-dock', { hidden: true, role: 'region', 'aria-label': 'Gestellte Aufgaben' });
  // kleine Fenster aus-/einblenden (gilt für diese Sitzung, auch nach dem Neuladen); eine neu gestellte Aufgabe blendet sie wieder ein
  const TK_KEY = 'ms:tkoff:' + code;
  const tkList = h('div.tk-list');
  const tkHide = h('button.tk-hide', { type: 'button', title: 'Aufgaben ausblenden', 'aria-label': 'Aufgaben ausblenden', onclick: () => setTasksOff(true) }, icon('eyeOff'), h('span', ' Ausblenden'));
  const tkShow = h('button.tk-show', { type: 'button', title: 'Aufgaben einblenden', onclick: () => setTasksOff(false) });
  taskDock.append(h('div.tk-dock-head', tkHide), tkList, tkShow);
  function setTasksOff(on) {
    store.set(TK_KEY, on);
    taskDock.classList.toggle('tk-off', on);
    if (P.st) syncTasks(P.st);
    (on ? tkShow : tkHide).focus();
  }
  taskDock.classList.toggle('tk-off', !!store.get(TK_KEY, false));
  const taskBigEl = h('div.task-big', { hidden: true, role: 'dialog', 'aria-label': 'Aufgabe groß' });
  const stage = h('div.stage', peopleChip, qrFloat, taskDock, taskBigEl, startBtn);
  if (!deck) syncSmallQr(null);
  const bottom = h('div.p-bottom');
  const qaSeen = new Set(); let qaReady = false;
  qaPill.addEventListener('animationend', () => qaPill.classList.remove('ping'));
  const root = h('div.present.qf-off', progress, h('div.p-top', joinHint, count), stage, bottom); // qf-off bis der erste Stand da ist (Warteraum: QR-Code groß)
  if (deck) {
    root.classList.add('local-test');
    joinHint.remove();
    qrFloat.remove();
    peopleChip.remove();
  }
  view(root);
  lockZoom(true); cleanup.push(() => lockZoom(false));
  document.documentElement.dataset.theme = store.get('ms:ptheme', 'light');
  document.body.style.overflow = 'hidden';
  // Gliederung unten links aus-/einblenden (Werkzeuge); gilt für diese Sitzung, auch nach dem Neuladen
  const SEC_KEY = 'ms:secoff:' + code;
  let secOff = !!store.get(SEC_KEY, false);
  const S = createStageController(stage, {
    ctl, live: true, joinUrl, host, code,
    onVideoStop: (stop) => nav.goTo(stop.index, null, { countdown: STOP_LEAD }), // Haltepunkt erreicht → Ansage und mindestens 5 s Lesezeit, dann die Frage; Folien erscheinen gleich
    onCountdown: (n) => audio.sfx(n > 1 ? 'tick' : 'tock'),
    // die letzten 5 Sekunden hörbar runterzählen
    onTimerTick: (sec) => { if (sec > 0 && sec <= 5) audio.sfx(sec <= 3 ? 'tock' : 'tick'); },
    secHidden: () => secOff,
    onSfx: (...a) => audio.sfx(...a), // Siegerehrung: Töne im Takt der Enthüllung
    onVideoChange: (info) => { P.video = info; if (P.st) renderControls(P.st); },
  });
  P.busy = S.busy; // Übergang läuft → Vor/Zurück sperren (makeNav)
  cleanup.push(() => S.destroy());
  // 3D-Abenteuer: der Beamer zeigt den Raum von oben mit allen Figuren
  const W3 = { el: h('div.w3-layer'), title: h('div.w3-title'), mod: null, world: null, loading: null, players: null, cdT: 0, imgKey: '' };
  W3.no = h('div.w3-badge.w3-no', { hidden: true }); // Fragenzahl unten links (klassisch steht sie in der Leiste)
  W3.kind = h('div.w3-badge.w3-kind', { hidden: true }); // Fragetyp unten mittig
  // Bild zur Frage groß über der Szene (Knopf 🖼 bzw. Taste I; Klick aufs Bild schließt)
  W3.imgBtn = h('button.w3-img-btn', { type: 'button', hidden: true, title: 'Bild groß zeigen (I)', 'aria-label': 'Bild groß zeigen', onclick: () => w3Image() }, icon('image'));
  W3.imgView = h('div.w3-img-view', { hidden: true, role: 'dialog', 'aria-label': 'Bild zur Frage', onclick: () => w3Image(false) });
  W3.teamsOv = h('div.w3-teams-ov', { hidden: true }); // Teams gegeneinander: Lobby-Übersicht oben rechts
  // 3D live: nach der Auflösung dezenter Countdown zur nächsten Aufgabe; ⏸ hält an (dann weiter per „Weiter“)
  W3.nextNum = h('b');
  W3.next = h('div.next-cd', { hidden: true, role: 'status' }, h('span', 'Nächste Aufgabe'), W3.nextNum,
    h('button', { type: 'button', title: 'Nicht automatisch weiter – du schaltest selbst weiter', 'aria-label': 'Automatisches Weiter anhalten', onclick: () => ctl('holdNext') }, icon('pause')));
  W3.el.append(W3.title, W3.teamsOv);
  stage.append(W3.imgBtn, W3.imgView, W3.next, W3.no, W3.kind);
  /** Bild ein-/ausblenden (show = true/false erzwingt) */
  function w3Image(show) {
    const open = show != null ? show : W3.imgView.hidden;
    if (open && !W3.imgSrc) return;
    if (open) {
      // auch kleine Bilder (z. B. SVG-Skizzen) auf die volle Fläche bringen – Seitenverhältnis bleibt
      const im = h('img', { src: W3.imgSrc, alt: 'Bild zur Frage', onload: () => { if (im.naturalWidth && im.naturalHeight) im.style.setProperty('--ar', im.naturalWidth / im.naturalHeight); } });
      W3.imgView.replaceChildren(im, h('span.w3-img-hint', 'Klicken zum Schließen'));
    }
    W3.imgView.hidden = !open;
    W3.imgBtn.classList.toggle('on', open);
  }
  stage.prepend(W3.el);
  cleanup.push(() => { clearTimeout(W3.cdT); clearTimeout(W3.nextT); if (W3.world) W3.world.destroy(); });
  /** Countdown bis zum automatischen Weiter (nextAt vom Server); die ersten 2,5 s nach der Auflösung wird gejubelt */
  function w3Next(st) {
    clearTimeout(W3.nextT);
    const end = st && st.phase !== 'ended' ? st.nextAt || 0 : 0;
    W3.next.hidden = !end;
    if (!end) { W3.next.classList.remove('on'); return; }
    (function tick() {
      const left = end - serverTime();
      W3.next.classList.toggle('on', left <= 5000);
      W3.nextNum.textContent = String(Math.max(1, Math.ceil(left / 1000)));
      W3.nextNum.style.setProperty('--p', Math.max(0, Math.min(1, left / 5000)).toFixed(3));
      if (left > 0) W3.nextT = setTimeout(tick, Math.min(200, left));
    })();
  }
  // Anzeige "nächster Stopp" bzw. Videozeit laufend aktualisieren
  const vidTick = setInterval(() => {
    const chip = bottom.querySelector('.vid-chip');
    if (!chip || !P.video) return;
    const v = P.video();
    if (!chip.querySelector('.ico')) chip.replaceChildren(icon('timer'), h('span'));
    chip.lastChild.textContent = ' ' + (v.player.ad ? 'Werbung läuft' : v.player.waiting ? 'Werbung oder Laden …' : v.nextStop ? `${fmtTime(v.t)} · Stopp bei ${fmtTime(v.nextStop.at)}` : `${fmtTime(v.t)}${v.ended ? ' · Ende' : ''}`);
    const pp = bottom.querySelector('.vid-pp'), want = v.player.state === 1 ? 'pause' : 'play';
    if (pp && !pp.querySelector('.ico-' + want)) pp.replaceChildren(icon(want));
  }, 400);
  cleanup.push(() => clearInterval(vidTick));

  // 2D: Die Folie nutzt die volle Höhe, die Steuerleiste liegt darüber und kommt nur auf Abruf:
  // Maus an den unteren Rand, Klick/Tippen dort oder auf den Griff, Tab-Taste (Fokus). Sie bleibt, solange man
  // darüber ist oder ein Menü offen hat, und verschwindet danach wieder.
  let barT, barShown = false, tabNav = false; // tabNav: zuletzt mit der Tab-Taste unterwegs (dann hält der Fokus die Leiste offen)
  const barBusy = () => bottom.matches(':hover') || (tabNav && bottom.contains(document.activeElement)) || !!root.querySelector(':scope > :is(.menu-pop, .audio-pop)');
  const showBar = () => { root.classList.add('bar-on'); clearTimeout(barT); };
  const hideBarSoon = (ms = 900) => { clearTimeout(barT); barT = setTimeout(() => (barBusy() ? hideBarSoon() : root.classList.remove('bar-on')), ms); };
  const nearBottom = (y) => y > root.getBoundingClientRect().bottom - Math.max(90, bottom.offsetHeight + 24);
  const barHint = h('button.bar-hint', { type: 'button', title: 'Steuerung einblenden (oder Maus an den unteren Rand)', 'aria-label': 'Steuerung einblenden', onclick: () => { showBar(); hideBarSoon(4000); } });
  root.append(barHint);
  root.addEventListener('pointermove', (e) => {
    if (e.pointerType === 'touch' || e.target.closest('.qa-pill, .people-float')) return;
    if (nearBottom(e.clientY)) showBar(); else if (root.classList.contains('bar-on')) hideBarSoon();
  });
  root.addEventListener('pointerdown', (e) => {
    if (drawerKind === 'slides' && !e.target.closest('.drawer, .p-bottom, .menu-pop, .audio-pop, .modal')) { closeDrawer(); return; }
    // Fragen-/Teilnehmenden-Knopf: nicht die Leiste ausfahren (der Knopf würde sonst unter dem Finger wegrutschen)
    if (bottom.contains(e.target) || e.target.closest('.menu-pop, .audio-pop, .drawer, .drawer-veil, .modal, .qa-pill, .people-float')) return;
    if (nearBottom(e.clientY)) { showBar(); if (e.pointerType === 'touch') hideBarSoon(4000); }
    else if (root.classList.contains('bar-on')) hideBarSoon(e.pointerType === 'touch' ? 0 : 900);
  });
  // Tabelle eines Minispiels oder Rangliste direkt danach: ein Klick auf die Bühne geht weiter wie die Pfeiltaste
  stage.addEventListener('click', (e) => {
    if (!(P.st?.arcade?.done || P.st?.boardGame) || nearBottom(e.clientY) || drawerKind || e.target.closest('button, a, input, .drawer, .tool-timer, .groups-view')) return;
    if (stage.contains(e.target)) nav.next();
  });
  onKey((e) => { if (e.key === 'Tab') tabNav = true; });
  root.addEventListener('pointerdown', () => { tabNav = false; }, true);
  bottom.addEventListener('focusin', () => { if (tabNav) showBar(); }); // nur per Tab-Taste, nicht nach Mausklick
  bottom.addEventListener('focusout', () => hideBarSoon());
  cleanup.push(() => clearTimeout(barT));

  let idleT;
  const wake = () => { root.classList.remove('idle'); clearTimeout(idleT); idleT = setTimeout(() => { root.classList.add('idle'); if (!barBusy()) root.classList.remove('bar-on'); }, 3500); };
  root.addEventListener('pointermove', wake);
  root.addEventListener('pointerdown', wake); // Smartboard/Touch: Tippen zeigt die Leiste
  wake();
  cleanup.push(() => clearTimeout(idleT));

  // ---------------------------------------------------------------- Aufgaben zur Folie
  const TB = { id: null, viz: null, open: null, bar: null, cards: new Map() };
  const askable = (st) => {
    const q = st && st.index >= 0 && !st.leaderboard && st.phase !== 'ended' && st.mode !== 'self' && !st.teamPace ? st.questions[st.index] : null;
    return q && q.type === 'content' && (st.tasks || []).length ? st.tasks : null;
  };
  const taskTitle = (t) => plain(t.title || '').trim() || (TYPE_INFO[t.type] || {}).label || 'Aufgabe';
  const askTask = (id) => { startBtn.disabled = true; ctl('ask', { id }); };
  /** „Aufgabe stellen“: eine Aufgabe → gleich starten; mehrere → nummerierte Liste */
  function askClick() {
    const ts = askable(P.st); if (!ts) return;
    // fährt die Steuerleiste gerade aus, rutscht der Knopf nach oben – die Liste erst danach an den Knopf setzen
    const moving = startBtn.getAnimations ? startBtn.getAnimations().filter((x) => x.playState === 'running') : [];
    if (moving.length) { Promise.all(moving.map((x) => x.finished.catch(() => {}))).then(() => { if (!$('.menu-pop')) askClick(); }); return; }
    menuAt(startBtn, [h('div.menu-head', h('b', ts.length === 1 ? 'Diese Aufgabe stellen?' : 'Welche Aufgabe stellen?')),
      ...ts.map((t, i) => [h('b.tk-num', `${i + 1}.`), h('span.tk-pick', taskTitle(t), t.open ? h('small', ' · läuft') : t.asked ? h('small', ' · schon gestellt') : null), () => askTask(t.id)])]);
  }
  /** kurzes Ergebnis fürs kleine Fenster */
  function taskSummary(q, r) {
    if (!r || !r.answered) return null;
    if ((q.type === 'quiz' || isPartial(q)) && r.right != null) return `${r.right} von ${r.answered} richtig`;
    if ((q.type === 'choice' || q.type === 'quiz') && r.counts) {
      const max = Math.max(...r.counts), i = r.counts.indexOf(max);
      return `${plain(q.options[i] || '')}: ${Math.round((max / Math.max(1, r.answered)) * 100)} %`;
    }
    if (q.type === 'wordcloud' && r.words) return r.words.slice(0, 3).map((w) => w.w).join(' · ');
    if (q.type === 'scale' && r.avg != null) return `Ø ${fmtNum(r.avg, 1)}`;
    return null;
  }
  /** runder Countdown (wie bei Fragen mit Zeit) – fürs kleine Fenster und die Groß-Ansicht */
  function ringEl(sel) {
    const ns = 'http://www.w3.org/2000/svg', C = 2 * Math.PI * 42;
    const svg = document.createElementNS(ns, 'svg'); svg.setAttribute('viewBox', '0 0 100 100');
    const [bgc, fg] = ['bg', 'fg'].map((k) => { const c = document.createElementNS(ns, 'circle'); c.setAttribute('cx', 50); c.setAttribute('cy', 50); c.setAttribute('r', 42); c.classList.add(k); return c; });
    fg.setAttribute('stroke-dasharray', C); svg.append(bgc, fg);
    const num = h('span'), el = h(sel, { hidden: true, role: 'timer' }, svg, num);
    return { el, dl: 0, total: 1, set(dl, total) { this.dl = dl || 0; this.total = total || 1; el.hidden = !this.dl; },
      draw(now) {
        const l = Math.min(this.total, Math.max(0, this.dl - now));
        fg.setAttribute('stroke-dashoffset', C * (1 - l / this.total));
        el.style.setProperty('--f', (l / this.total).toFixed(4));
        const sec = String(Math.ceil(l / 1000)); if (num.textContent !== sec) num.textContent = sec;
        el.classList.toggle('low', l < 5000);
        return l > 0;
      } };
  }
  function runRings() {
    cancelAnimationFrame(TB.raf);
    const rings = [...TB.cards.values()].map((c) => c.ring).concat(TB.ring ? [TB.ring] : []).filter((r) => r && r.dl);
    (function step() { const now = serverTime(); let any = false; for (const r of rings) if (r.draw(now)) any = true; if (any) TB.raf = requestAnimationFrame(step); })();
  }
  function syncTasks(st) {
    const ts = askable(st) || [];
    const online = st.participants.filter((p) => p.online).length;
    const bigT = st.taskBig ? ts.find((t) => t.id === st.taskBig) : null;
    const free = ts.filter((t) => !t.asked);
    // Knopf „Aufgabe stellen“: solange es noch nicht gestellte Aufgaben gibt (und keine groß zu sehen ist)
    hideSoft(startBtn, !free.length || !!bigT);
    startBtn.disabled = false;
    if (!startBtn.hidden) startBtn.replaceChildren(icon('play'), ' Aufgabe stellen', h('span.p-start-n', `${free.length}`));
    startBtn.title = 'Aufgabe auswählen und auf den Handys starten (A)';
    // kleine Fenster rechts
    const shown = ts.filter((t) => t.asked);
    hideSoft(taskDock, !shown.length || !!bigT);
    // neu gestellte Aufgabe: ausgeblendete Fenster wieder zeigen
    const askedNow = shown.map((t) => t.id).join(',');
    if (TB.askedKey != null && shown.some((t) => !TB.askedKey.split(',').includes(t.id)) && taskDock.classList.contains('tk-off')) { store.set(TK_KEY, false); taskDock.classList.remove('tk-off'); }
    TB.askedKey = askedNow;
    const running = shown.filter((t) => t.open).length;
    tkShow.replaceChildren(running ? h('span.dot-live') : icon('check'), ` ${shown.length} ${shown.length === 1 ? 'Aufgabe' : 'Aufgaben'}`, running ? h('small', ` · ${running} ${running === 1 ? 'läuft' : 'laufen'}`) : null, icon('eye'));
    const keep = new Set();
    shown.forEach((t) => {
      keep.add(t.id);
      const q = st.questions.find((x) => x.id === t.id); if (!q) return;
      const n = ts.indexOf(t) + 1, of = Math.max(online, t.answered);
      let c = TB.cards.get(t.id);
      if (!c) {
        c = { el: h('div.tk-mini'), ring: ringEl('span.tk-ring'), main: h('button.tk-main', { type: 'button', onclick: () => ctl('taskBig', { id: t.id }) }), stop: h('button.tk-stop', { type: 'button', title: 'Aufgabe beenden', 'aria-label': 'Aufgabe beenden', onclick: () => ctl('closeTask', { id: t.id }) }, icon('stop')), last: '' };
        c.el.append(c.main, c.stop);
        TB.cards.set(t.id, c);
      }
      const sum = t.open ? null : taskSummary(q, st.taskRes && st.taskRes[t.id]);
      const timed = !!(t.open && t.deadline);
      c.ring.set(timed ? t.deadline : 0, t.total);
      const key = [n, t.open, t.answered, of, sum, q.title, timed].join('|');
      if (key !== c.last) {
        const bump = c.last && c.last.split('|')[2] !== String(t.answered);
        c.last = key;
        c.el.classList.toggle('open', t.open);
        c.main.title = t.open ? 'Aufgabe groß zeigen' : 'Ergebnis groß zeigen';
        c.main.replaceChildren(
          h('span.tk-head', h('b.tk-num', `${n}.`), kindIcon(q), timed ? c.ring.el : h('span.tk-state', t.open ? [h('span.dot-live'), ' läuft'] : [icon('check'), ' beendet'])),
          h('span.tk-title', taskTitle(t)),
          h('span.tk-count', h('b', String(t.answered)), ` / ${of} `, t.answered === 1 ? 'Antwort' : 'Antworten'),
          h('span.tk-bar', h('i', { style: { width: `${of ? Math.min(100, (t.answered / of) * 100) : 0}%` } })),
          t.open ? null : h('span.tk-res', icon('eye'), ' ', sum || 'Ergebnis ansehen'));
        c.stop.hidden = !t.open;
        if (bump && !matchMedia('(prefers-reduced-motion: reduce)').matches) c.el.animate([{ transform: 'scale(1.05)' }, { transform: 'scale(1)' }], { duration: 300, easing: 'ease-out' });
      }
      if (c.el.parentNode !== tkList || tkList.children[shown.indexOf(t)] !== c.el) tkList.insertBefore(c.el, tkList.children[shown.indexOf(t)] || null);
    });
    for (const [k, c] of TB.cards) if (!keep.has(k)) { c.el.remove(); TB.cards.delete(k); }
    try { syncBig(st, ts, online, bigT); } finally { runRings(); }
  }
  function syncBig(st, ts, online, bigT) {
    // groß: die Aufgabe als Karte über der Folie (rund 80 %, die Folie schimmert durch); beendet = mit Ergebnis.
    // Unten rechts dieselbe Leiste wie bei Fragen: Antworten 3/10 und Knöpfe nur mit Symbol
    if (!bigT) { if (TB.id) { taskBigEl.hidden = true; taskBigEl.replaceChildren(); TB.id = null; TB.viz = null; TB.ring = null; } return; }
    const q = st.questions.find((x) => x.id === bigT.id);
    if (TB.id !== bigT.id) {
      TB.id = bigT.id; TB.open = null; TB.hideRes = false;
      const c = stageContent(q, { ctl: (a, x = {}) => ctl(a, { ...x, qid: q.id }), live: true });
      TB.viz = c.viz;
      TB.bar = h('div.tb-tools', { role: 'toolbar', 'aria-label': 'Aufgabe' });
      TB.ring = ringEl('div.hud-timer.tb-timer'); // Countdown oben rechts – wie bei Fragen mit Zeit, passend zur Karte
      const card = h('div.tb-card', TB.ring.el, h('div.st-inner.tb-inner', ...c.nodes), TB.bar);
      taskBigEl.replaceChildren(card);
      taskBigEl.onclick = (e) => { if (e.target === taskBigEl) ctl('taskBig', { id: null }); }; // Klick neben die Karte: zurück zur Folie
      taskBigEl.hidden = false;
      taskBigEl.classList.remove('tb-in'); void taskBigEl.offsetWidth; taskBigEl.classList.add('tb-in');
    }
    const n = ts.indexOf(bigT) + 1, of = Math.max(online, bigT.answered), quiz = isScored(q);
    TB.ring.set(bigT.open && bigT.deadline ? bigT.deadline : 0, bigT.total);
    const tbBtn = (ic, title, fn, on) => h('button.tb-ic' + (on ? '.on' : ''), { type: 'button', title, 'aria-label': title, onclick: fn }, icon(ic));
    TB.bar.replaceChildren(
      h('span.tb-count' + (bigT.open ? '.open' : ''), { title: `Aufgabe ${n}: ${bigT.answered} von ${of} haben geantwortet` },
        bigT.open ? h('span.dot-live') : icon('lock'), icon('ballot'), h('b', String(bigT.answered)), h('span.of', '/' + of)),
      bigT.open ? tbBtn('stop', 'Aufgabe beenden – Ergebnis zeigen (→)', () => ctl('closeTask', { id: bigT.id, big: bigT.id }))
        : tbBtn('unlock', 'Aufgabe für Nachzügler wieder öffnen', () => ctl('ask', { id: bigT.id })),
      quiz ? null : tbBtn(TB.hideRes ? 'eye' : 'eyeOff', TB.hideRes ? 'Ergebnisse zeigen' : 'Ergebnisse verbergen', () => { TB.hideRes = !TB.hideRes; syncTasks(P.st); }),
      tbBtn('close', 'Zurück zur Folie (Esc)', () => ctl('taskBig', { id: null })));
    if (TB.viz) TB.viz.update((st.taskRes && st.taskRes[bigT.id]) || { answered: bigT.answered }, { ...st, phase: bigT.open ? 'open' : 'closed', showResults: quiz ? !bigT.open : !TB.hideRes });
    if (TB.open === true && !bigT.open && quiz) setTimeout(() => audio.sfx('reveal'), holdsReveal(q) ? REVEAL_HOLD : 0); // Quiz groß aufgelöst
    TB.open = bigT.open;
  }

  /** Quellenverzeichnis über der Bühne: „Quellen“ in der Leiste oder Taste S */
  function showSources() {
    const open = $('.live-src');
    if (open) { open.closest('.modal').querySelector('.sd-x').click(); return; }
    const list = P.st ? liveSources(P.st) : [];
    if (list.length) modal(() => [h('h2', icon('book'), ' Quellen'), h('div.live-src', sourcesList(list))], { wide: true, x: true });
  }
  const sourcesBtn = (st) => (liveSources(st).length ? h('button.btn.src-btn', { type: 'button', title: 'Quellen zeigen (S)', 'aria-label': 'Quellen zeigen', onclick: showSources }, icon('book'), h('span.lbl-wide', ' Quellen')) : '');
  function bigQr() {
    qrDialog(root, joinUrl, P.st?.teamPace ? '' : host, code);
  }
  const openRemote = () => window.open(`/teacher#/remote/${code}`, 'ms-remote-' + code, 'width=1200,height=800');
  /** Fernbedienung: QR-Code mit geheimem Link fürs eigene Handy (ohne Anmeldung) oder neues Fenster */
  function remoteDialog() {
    if (!P.st || !P.st.remoteKey) return openRemote();
    const link = QZ.link(`/teacher#/remote/${code}/${P.st.remoteKey}`);
    modal((close) => [
      h('h2', icon('phone'), ' Fernbedienung'),
      h('div.share-qr', qrSvg(link, { ecc: 'M', margin: 2 }),
        h('p.muted', { style: { margin: 0, textAlign: 'center' } }, 'Mit dem eigenen Handy scannen – ohne Anmeldung. Nicht weitergeben: Wer den Code hat, kann die Sitzung steuern.')),
      h('div.insp-actions', h('div', { style: { display: 'flex', gap: '8px', flexWrap: 'wrap' } },
        h('button.btn', { onclick: async () => { try { await navigator.clipboard.writeText(link); toast('Link kopiert', 'ok'); } catch { toast('Kopieren nicht möglich', 'error'); } } }, 'Link kopieren'),
        h('button.btn', { onclick: () => { close(); openRemote(); } }, icon('monitor'), ' Neues Fenster')),
        h('button.btn.primary', { onclick: close }, 'Fertig')),
    ]);
  }
  const audio = createAudio();
  const arena = createArcadeHost(root, ctl, audio, { bar: true });
  cleanup.push(() => audio.destroy());
  // Start-Countdown groß über der Bühne (3D-Lager: danach öffnet sich das Tor)
  const launchCd = launchCountdown({ parent: stage, cls: '.beamer', label: () => (P.st && P.st.world ? 'Gleich öffnet sich das Tor!' : 'Gleich geht’s los!'), onTick: (n) => audio.sfx(n === 0 ? 'go' : n <= 3 ? 'tock' : 'tick') });
  cleanup.push(() => launchCd.destroy());
  const toggleSound = (st) => { audio.toggleMute(); $('.audio-pop')?.remove(); renderControls(st); toast(audio.muted ? [icon('mute'), ' Ton aus'] : [icon('volume'), ' Ton an']); };
  function audioPanel(anchor) {
    const old = $('.audio-pop');
    if (old) { old.remove(); return; }
    const vol = h('input', { type: 'range', min: 0, max: 100, value: Math.round(audio.settings.volume * 100), 'aria-label': 'Lautstärke' });
    vol.addEventListener('input', () => audio.set({ volume: vol.value / 100 }));
    const pop = h('div.audio-pop', { role: 'dialog', 'aria-label': 'Musik und Töne' },
      h('div.pop-head', h('b', 'Musik und Töne'), closeBtn(() => pop.remove())),
      h('button.btn', {type:'button', onclick:()=>{audio.toggleMute(); pop.remove(); audioPanel(anchor); renderControls(P.st);}}, icon(audio.muted?'mute':'volume'), audio.muted?' Ton einschalten':' Stummschalten'),
      h('label.vol-row', h('span', icon('volumeLow')), vol, h('span', icon('volume'))),
      P.st.world ? h('label.toggle-row', h('span','Umgebung',h('small','Geräusche des Bioms')), switchEl(audio.settings.ambience,v=>{audio.set({ambience:v,muted:false});renderControls(P.st);})) : null,
      h('label.toggle-row', h('span', 'Musik', h('small', 'Lobby & Quiz-Countdown')), switchEl(audio.settings.music, (v) => { audio.set({ music: v, muted:false }); renderControls(P.st); })),
      h('label.toggle-row', h('span', 'Minispiel-Musik'), switchEl(audio.settings.arcadeMusic, (v) => { audio.set({ arcadeMusic:v, muted:false }); renderControls(P.st); })),
      h('label.toggle-row', h('span', 'Effekte', h('small', 'Beitritt, Auflösung, Bestenliste')), switchEl(audio.settings.sfx, (v) => { audio.set({ sfx: v, muted:false }); renderControls(P.st); })),
      h('div.field', { style: { margin: 0 } }, h('span', 'Lobby-Musik'), seg(LOBBY_TRACKS.map(([k, label]) => [k, label]), audio.settings.lobby, (k) => audio.set({ lobby: k }))),
      h('div.pre-row', h('span', 'Probehören'),
        ...[...LOBBY_TRACKS.map(([k, label]) => [k, label]), ['quiz', 'Quiz']].map(([k, label]) => h('button.btn', { type: 'button', onclick: () => audio.preview(k), title: `${label}: 10 Sekunden anhören`, 'aria-label': `${label} 10 Sekunden anhören` }, icon('play'), ' ' + label))));
    const games=h('select.input',{'aria-label':'Minispiel zum Probehören',style:{flex:'1',minWidth:0}},
      Object.entries(ArcadeRules.games).map(([id,game])=>h('option',{value:id},game.title)));
    pop.append(h('div.pre-row',h('span','Minispiel-Musik probehören'),games,
      h('button.btn',{type:'button',onclick:()=>audio.preview('arcade-'+games.value),
        'aria-label':'Ausgewähltes Minispiel zehn Sekunden anhören'},icon('play'),' 10 s')));
    if (P.st.world) {
      const current=P.st.stop?.biome || Object.keys(BIOME_TRACKS)[Math.max(0,P.st.index || 0)%8];
      const themes=h('select.input',{'aria-label':'Biom zum Probehören',style:{flex:'1',minWidth:0}},
        Object.entries(BIOME_TRACKS).map(([id,label])=>h('option',{value:id,selected:id===current},label)));
      pop.append(h('div.pre-row',h('span','Biom-Musik probehören'),themes,
        h('button.btn',{type:'button',onclick:()=>audio.preview('quiz',themes.value),
          'aria-label':'Ausgewähltes Biom zehn Sekunden anhören'},icon('play'),' 10 s')));
    }
    root.append(pop); // im Design der Präsentation
    const r = anchor.getBoundingClientRect();
    pop.style.right = Math.max(12, innerWidth - r.right) + 'px';
    pop.style.bottom = Math.max(8,Math.min(innerHeight-pop.offsetHeight-8,innerHeight-r.top+10))+'px';
    const off = (e) => { if (!pop.contains(e.target) && e.target !== anchor) { pop.remove(); document.removeEventListener('pointerdown', off, true); } };
    setTimeout(() => document.addEventListener('pointerdown', off, true), 0);
    cleanup.push(() => { pop.remove(); document.removeEventListener('pointerdown', off, true); });
  }

  onKey((e) => {
    const srcKey = /^[sS]$/.test(e.key) && !e.ctrlKey && !e.metaKey && !e.repeat;
    if (srcKey && $('.live-src')) return showSources(); // S schließt die Quellen auch wieder
    if ($('.modal-bg') || isTyping(e)) return;
    const st = P.st; if (!st) return;
    if (st.arcade) {
      const button = ['Enter', ' '].includes(e.key) && e.target?.closest?.('button, a, .drawer, .p-bottom');
      if ((st.arcade.done || st.arcade.wait) && ['ArrowRight', 'PageDown', 'Enter', ' '].includes(e.key) && !button) { e.preventDefault(); if (!e.repeat) nav.next(); }
      else if (/^[fF]$/.test(e.key)) toggleFs();
      else if (/^[mM]$/.test(e.key)) toggleSound(st);
      return;
    }
    const k = e.key;
    if ((k === ' ' || k === 'Enter') && e.target && e.target.closest && e.target.closest('.drawer, .p-bottom, .mg-break, .yt-host')) return;
    if (deck && /^[lLqQpPrR]$/.test(k)) return;
    if (deck && k === 'Escape' && !st.taskBig && !drawerKind) return route();
    const mini = miniKey(st, k);
    if (mini) { e.preventDefault(); return ctl('miniPick', { qid: st.questions[st.index].id, game: mini }); }
    if (srcKey) return showSources();
    if (st.teamPace && st.world) { if (/^[fF]$/.test(k)) toggleFs(); return; }
    // 2D-Team-Pace: kein Blättern, keine Ergebnisse/Bestenliste/Folienliste – die Teams gehen selbst weiter
    if (st.teamPace && (['ArrowRight', 'PageDown', ' ', 'Enter', 'ArrowLeft', 'PageUp', 'Backspace'].includes(k) || /^[hHlLgGiI]$/.test(k))) return;
    const curQ = st.questions[st.index];
    if (curQ && curQ.type === 'video' && P.video && (k === ' ' || /^[kK]$/.test(k))) { e.preventDefault(); P.video().player.toggle(); }
    else if (['ArrowRight', 'PageDown', ' ', 'Enter'].includes(k)) { e.preventDefault(); nav.next(); }
    else if (['ArrowLeft', 'PageUp', 'Backspace'].includes(k)) { e.preventDefault(); nav.prev(); }
    else if (/^[fF]$/.test(k)) toggleFs();
    else if (/^[hH]$/.test(k)) ctl('results');
    else if (/^[lL]$/.test(k)) { if (st.hasQuiz) ctl('leaderboard'); }
    else if (/^[qQ]$/.test(k)) bigQr();
    else if (/^[tT]$/.test(k) && !(P.st && P.st.design)) setTheme(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark');
    else if (/^[pP]$/.test(k)) drawer('people');
    else if (/^[gG]$/.test(k)) { if (st.phase !== 'ended' && st.questions.length) drawer('slides'); }
    else if (/^[iI]$/.test(k)) {
      if (root.classList.contains('w3')) { if (!W3.imgBtn.hidden) w3Image(); }
      else { const b = stage.querySelector('.p-body.with-img'); if (b) b.classList.toggle('only-img'); }
    }
    else if (k === 'Escape' && st.taskBig) ctl('taskBig', { id: null });
    else if (/^[aA]$/.test(k)) { if (!startBtn.hidden) askClick(); }
    else if (k === 'Escape' && !W3.imgView.hidden) w3Image(false);
    else if (k === 'Escape' && drawerKind) closeDrawer();
    else if (/^[rR]$/.test(k)) remoteDialog();
    else if (/^[mM]$/.test(k)) toggleSound(st);
    else if (k === 'Escape' && st.qaShown) ctl('qaShow', { id: st.qaShown.id });
    wake();
  });
  function toggleFs() {
    if (!document.fullscreenElement) (document.documentElement.requestFullscreen || document.documentElement.webkitRequestFullscreen || (() => {})).call(document.documentElement);
    else (document.exitFullscreen || document.webkitExitFullscreen).call(document);
  }

  let drawerKind = null;
  const veil = h('div.drawer-veil', { onclick: () => closeDrawer() }); // dunkelt die Bühne hinter Fragen und Teilnehmenden ab
  function closeDrawer() {
    const old = $('.drawer');
    if (old) old.remove();
    veil.remove();
    if (!drawerKind) return;
    drawerKind = null;
    if (P.st) renderControls(P.st);
  }
  function drawer(kind) {
    const old = $('.drawer');
    if (old) { old.remove(); veil.remove(); if (drawerKind === kind) { drawerKind = null; if (P.st) renderControls(P.st); return; } }
    drawerKind = kind;
    const isSlides = kind === 'slides';
    const d = h('aside.drawer' + (isSlides ? '.drawer-left.drawer-slides' : kind === 'qa' ? '.drawer-qa' : ''), {
      role: 'dialog',
      'aria-label': kind === 'people' ? 'Teilnehmende' : isSlides ? 'Folien' : 'Fragen ‹aus dem Kurs›',
    });
    const head = (...t) => h('div.row-between', h('h2', ...t), h('button.btn.icon.ghost', { onclick: closeDrawer, 'aria-label': 'Schließen' }, icon('close')));
    let slideKey = '';
    // Fragen: hinter der Liste liegt der Folienhintergrund mit Design, Farbe und Helligkeit der Präsentation (gleiche Regeln wie die Bühne)
    const ground = kind === 'qa' ? h('div.stage.drawer-bg', { 'aria-hidden': 'true' }) : null;
    d._draw = () => {
      const st = P.st; if (!st) return;
      if (ground) for (const a of [...stage.attributes]) if (a.name === 'style' || a.name.startsWith('data-')) { if (ground.getAttribute(a.name) !== a.value) ground.setAttribute(a.name, a.value); }
      if (isSlides) {
        if (st.phase === 'ended') { closeDrawer(); return; }
        const active = st.index >= 0 && !st.leaderboard ? st.index : -1;
        const key = `${st.mode}:${st.theme}:${st.design || ''}:${st.questions.map((q) => q.id + (q.miniPending || q.mini || '')).join(',')}`;
        if (key !== slideKey) {
          slideKey = key;
          const list = h('div.p-slide-list', withSecHeads(st.questions, sectionList(st.outline, st.questions), (q, i) => {
            const skip = st.mode === 'self' && q.type === 'video';
            return secMark(slideCard(q, i, {
              theme: st.theme, design: st.design, on: i === active, disabled: skip,
              title: skip ? 'Das Video läuft auf den Geräten' : `${slideNo(st.questions, i)}: ${itemCap(q)}`,
              no: slideNo(st.questions, i),
              onClick: () => {
                const cur = P.st;
                closeDrawer();
                if (cur && (cur.index !== i || cur.leaderboard)) nav.goTo(i);
              },
            }), (st.outline || []).find((s) => s.id === q.sec));
          }));
          d.replaceChildren(head(icon('slides'), ` Folien (${slideCount(st.questions)})`), list);
          requestAnimationFrame(() => {
            const cur = list.querySelector('.ed-item.on');
            if (cur) cur.scrollIntoView({ block: 'nearest' });
          });
        } else {
          [...d.querySelectorAll('.p-slide-list .ed-item')].forEach((el, j) => {
            const on = j === active;
            el.classList.toggle('on', on);
            if (on) el.setAttribute('aria-current', 'true'); else el.removeAttribute('aria-current');
          });
        }
        return;
      }
      if (kind === 'people') {
        const ps = st.participants;
        const self = st.mode === 'self' && st.progress;
        d.replaceChildren(head(icon('people'), ` ${ps.length}`), ...ps.map((p) => h('div.p-row', avatar(p.name, p.avatar), h('span', p.team != null && TEAMS[p.team] ? TEAMS[p.team].icon + ' ' : '', p.name, p.online ? '' : ' (offline)'),
          self ? h('span.p-step' + (p.done ? '.done' : ''), p.done ? [icon('check'), ' fertig'] : `${p.step}/${st.progress.steps}`) : null,
          st.hasQuiz ? h('b', String(p.score)) : null,
          st.errors ? h('button.btn.icon', { type: 'button', title: 'Fehlerheft', 'aria-label': `${p.name}: Fehlerheft`, onclick: () => errDialog(code, p) }, icon('clipboard-list')) : null,
          canMoveTeam(st) ? h('button.btn.icon', { title: 'Team wechseln', 'aria-label': `${p.name}: Team wechseln`, onclick: () => teamDialog(p, st, ctl) }, icon('flag')) : null,
          st.qaEnabled ? qaToggle(p, ctl) : null,
          h('button.btn.icon.danger', { title: 'Entfernen', 'aria-label': `${p.name} entfernen`, onclick: () => ctl('kick', { pid: p.id }) }, icon('close')))));
      } else {
        const key = JSON.stringify([st.qa, st.qaMuted, st.qaShown?.id, st.qaHere, st.qaAnon, (st.questions || []).map((q) => [q.id, q.title])]);
        if (key === slideKey || qaLeave(d, st, () => { if (d.isConnected) d._draw(); })) return; // nichts Neues: Stelle in der Liste und offenes Menü bleiben
        slideKey = key;
        const at = d.querySelector('.qa-list')?.scrollTop || 0;
        const allDone = st.qa.length > 1 ? h('button.btn.small.qa-all', { type: 'button', title: 'Alle Fragen aus der Liste als erledigt markieren', onclick: async () => {
          if (await confirmBox(`Alle ${st.qa.length} Fragen als erledigt markieren?`, [icon('check'), ' Alle erledigt'])) ctl('qaDoneAll');
        } }, icon('check'), ' Alle erledigt') : null;
        d.replaceChildren(head(qaIcon(), ` Fragen (${st.qa.length})`), ...(st.qa.length ? [...(allDone ? [allDone] : []), h('div.qa-list', [...st.qa].reverse().map((x) => qaRow(x, st, ctl, closeDrawer)))]
          : [h('p.muted', st.qaHere ? (st.qaAnon ? 'Noch keine Fragen. Die Teilnehmenden können jetzt anonym Fragen schicken.' : 'Noch keine Fragen. Die Teilnehmenden können jetzt Fragen schicken – du siehst dabei ihren Namen.') : 'Noch keine Fragen.')]), ...(st.qaAnon ? [qaMutedBox(st, ctl)].filter(Boolean) : []), ground);
        if (at) d.querySelector('.qa-list')?.scrollTo(0, at);
      }
    };
    d._draw();
    if (!isSlides) root.append(veil);
    root.append(d); // in der Präsentation: übernimmt Farben, Schrift und Stil des gewählten Designs
    if (P.st) renderControls(P.st);
    cleanup.push(() => { d.remove(); veil.remove(); });
  }


  function timerButton(st) {
    const on = !!st.deadline;
    return h('button.btn' + (on ? '.on' : ''), { onclick: () => ctl('timer', { sec: on ? 0 : 30 }), title: on ? 'Countdown abbrechen' : '30 Sekunden Countdown – danach ist die Abstimmung zu' }, icon('timer'), h('span.lbl-wide', on ? ' Stopp' : ' 30 s'));
  }
  // ---------------------------------------------------------------- Werkzeuge (nur beim Host): Timer, Gruppen
  const toolsBtn = h('button.btn.icon.p-tools', { type: 'button', title: 'Werkzeuge: Minispiel, Abfrage, Timer, Gruppen bilden, Gliederung', 'aria-label': 'Werkzeuge', 'aria-haspopup': 'menu' }, icon('tools'));
  toolsBtn.onclick = () => {
    const st = P.st; if (!st) return;
    const g = st.groups;
    const teamsOn = !!(st.teams && st.teams.length) || !!st.coop;
    // spontane Abfrage zur aktuellen Folie: nur live und klassisch (3D-Räume und eigenes Tempo haben ihren festen Ablauf)
    const canAdd = !st.game && st.mode !== 'self' && !st.teamPace && !st.world && st.phase !== 'ended';
    menuAt(toolsBtn, [
      ...(st.arcadeCap!=null ? [['🎮',st.game?'Anderes Minispiel …':'Minispiel starten',()=>arena.choose(st)],null] : []),
      ...(canAdd ? [[icon('plus'), 'Abfrage hinzufügen …', () => addTaskDialog()], null] : []),
      [icon('timer'), TT.on ? 'Timer ändern …' : 'Timer …', () => timerDialog()],
      ...(TT.on ? [[icon('close'), 'Timer ausblenden', () => timerStop()]] : []),
      null,
      [methodIcon(st.method ? st.method.k : 'gruppe'), st.method ? `Arbeitsform: ${METHODS[st.method.k].name} …` : 'Arbeitsform …', () => methodDialog()],
      ...(st.method ? [[icon('close'), 'Arbeitsform ausblenden', () => ctl('method', { key: null })]] : []),
      null,
      ...((st.materials || []).length ? [[icon('file'), `Material … (${st.materials.length})`, () => materialShareDialog()]] : []),
      [icon('send'), (filesOn(st) ? 'Link oder Datei teilen …' : 'Link teilen …') + ((st.handouts || []).length ? ` (${st.handouts.length})` : ''), () => shareDialog()],
      null,
      ...((st.outline || []).length ? [[icon(secOff ? 'eye' : 'eyeOff'), secOff ? 'Gliederung einblenden' : 'Gliederung ausblenden', () => { secOff = !secOff; store.set(SEC_KEY, secOff); if (P.st) S.render(P.st); }], null] : []),
      ...(teamsOn ? [[icon('groups'), 'Gruppen: Sitzung spielt schon in Teams', () => toast('Diese Sitzung spielt schon in Teams – Gruppen sind dann nicht möglich.')]]
        : [[icon('groups'), g ? 'Gruppen neu bilden …' : 'Gruppen bilden …', () => groupsDialog()]]),
      ...(g ? [[icon(GV.on ? 'eyeOff' : 'eye'), GV.on ? 'Gruppen ausblenden' : 'Gruppen zeigen', () => groupsView(!GV.on)],
        [icon('ban'), 'Gruppen auflösen', async () => { if (await confirmBox('Gruppen auflösen? Die Gruppenpunkte verfallen, die eigenen Punkte bleiben.', 'Auflösen')) { groupsView(false); ctl('groups', { off: true }); } }, true]] : []),
    ]);
  };

  /** Werkzeuge ▸ Abfrage hinzufügen: hängt eine Abfrage an die aktuelle Folie und öffnet sie sofort (nur diese Sitzung) */
  function addTaskDialog() {
    const st = P.st;
    const q = st && st.index >= 0 && !st.leaderboard ? st.questions[st.index] : null;
    if (!q || q.type !== 'content') { toast('Wechsle zuerst auf eine Folie – die Abfrage hängt sich an die aktuelle Folie.'); return; }
    let type = store.get('ms:addTask', 'wordcloud'), busy = false, time = store.get('ms:addTaskTime', 0);
    if (![0, 15, 30, 60, 120].includes(time)) time = 0;
    if (!['wordcloud', 'choice', 'open', 'scale'].includes(type)) type = 'wordcloud';
    const titleIn = h('input.input', { maxlength: 400, placeholder: 'z. B. Was fällt dir zu diesem Thema ein?', 'aria-label': 'Frage', autocomplete: 'off',
      onkeydown: (e) => { if (e.key === 'Enter') { e.preventDefault(); startBtn.click(); } } });
    const optsIn = h('textarea.input', { rows: 4, placeholder: 'Eine Antwort pro Zeile', 'aria-label': 'Antworten' });
    const startBtn = h('button.btn.primary', {}, playIcon(), ' Starten');
    const body = h('div');
    const draw = () => {
      store.set('ms:addTask', type);
      body.replaceChildren(
        h('div.seg.at-seg', { role: 'group', 'aria-label': 'Art der Abfrage' }, ['wordcloud', 'choice', 'open', 'scale'].map((k) =>
          h('button' + (type === k ? '.on' : ''), { type: 'button', 'aria-pressed': String(type === k), onclick: () => { type = k; draw(); titleIn.focus(); } }, icon(TYPE_INFO[k].icon), ' ' + (k === 'choice' ? 'Umfrage' : TYPE_INFO[k].label)))),
        h('label.field', h('span', 'Frage'), titleIn),
        type === 'choice' ? h('label.field', h('span', 'Antworten'), optsIn) : null,
        h('div.field', h('span', icon('timer'), ' Zeit'), seg([[0, 'Ohne'], [15, '15 s'], [30, '30 s'], [60, '1 min'], [120, '2 min']], time, (v) => { time = v; store.set('ms:addTaskTime', v); draw(); })));
    };
    draw();
    modal((close) => {
      startBtn.onclick = async () => {
        if (busy) return;
        const title = titleIn.value.trim();
        if (!title) { toast('Bitte eine Frage eingeben', 'error'); titleIn.focus(); return; }
        const options = optsIn.value.split('\n').map((x) => x.trim()).filter(Boolean);
        if (type === 'choice' && options.length < 2) { toast('Bitte mindestens zwei Antworten angeben', 'error'); optsIn.focus(); return; }
        busy = true; startBtn.disabled = true;
        try {
          await api(`/api/sessions/${code}/control`, { body: { action: 'addTask', type, title, ...(type === 'choice' ? { options } : {}), ...(time ? { time } : {}) } });
          close(); toast('Abfrage läuft – die Teilnehmenden können jetzt antworten.', 'ok');
        } catch (e) { toast(e.message, 'error'); busy = false; startBtn.disabled = false; }
      };
      return [h('h2', icon('plus'), ' Abfrage hinzufügen'),
        h('p.muted', { style: { margin: '-4px 0 12px' } }, 'Hängt sich an die aktuelle Folie und startet sofort. Gilt nur für diese Sitzung.'),
        body,
        h('div.row-between', { style: { justifyContent: 'flex-end', gap: '8px' } }, h('button.btn', { onclick: close }, 'Abbrechen'), startBtn)];
    });
  }

  // Timer: zählt nur beim Host herunter (die Handys sehen ihn nicht), die letzten 5 s hervorgehoben, am Ende ein Gong
  const TT = { on: false, end: 0, left: 0, total: 0, paused: false, raf: 0, last: -1, big: false, idle: false, for: null, dismissed: null };
  const ttNum = h('span.tt-num'), ttRing = h('i.tt-ring');
  const ttPause = h('button.tt-b', { type: 'button', title: 'Anhalten', 'aria-label': 'Timer anhalten', onclick: (e) => { e.stopPropagation(); timerPause(); } }, icon('pause'));
  const ttEl = h('div.tool-timer', { hidden: true, role: 'timer', 'aria-live': 'off' },
    h('button.tt-face', { type: 'button', title: 'Groß/klein umschalten', onclick: () => { if (TT.idle) return timerStart(TT.total); TT.big = !TT.big; ttEl.classList.toggle('big', TT.big); } }, ttRing, ttNum),
    h('div.tt-ctl',
      ttPause,
      h('button.tt-b.tt-edit', { type: 'button', title: 'Zeit ändern', 'aria-label': 'Zeit ändern', onclick: (e) => { e.stopPropagation(); timerDialog(); } }, icon('edit')),
      h('button.tt-b', { type: 'button', title: '1 Minute mehr', 'aria-label': '1 Minute mehr', onclick: (e) => { e.stopPropagation(); timerAdd(60); } }, '+1'),
      h('button.tt-b', { type: 'button', title: 'Neu starten', 'aria-label': 'Timer neu starten', onclick: (e) => { e.stopPropagation(); timerStart(TT.total); } }, icon('reset')),
      h('button.tt-b', { type: 'button', title: 'Timer ausblenden', 'aria-label': 'Timer ausblenden', onclick: (e) => { e.stopPropagation(); timerStop(); } }, icon('close'))));
  stage.append(ttEl);
  const mmss = (sec) => `${String(Math.floor(sec / 60)).padStart(2, '0')}:${String(sec % 60).padStart(2, '0')}`;
  function timerStart(sec) {
    sec = Math.max(1, Math.min(5999, Math.round(sec)));
    Object.assign(TT, { on: true, total: sec, end: performance.now() + sec * 1000, left: sec * 1000, paused: false, last: -1, idle: false });
    if (!TT.for) store.set('ms:toolTimer', sec);
    ttEl.hidden = false;
    ttEl.classList.remove('done', 'final', 'paused', 'idle');
    ttPause.replaceChildren(icon('pause')); ttPause.title = 'Anhalten';
    clearTimeout(TT.raf); timerTick();
  }
  function timerTick() {
    const left = TT.paused ? TT.left : Math.max(0, TT.end - performance.now());
    const sec = Math.ceil(left / 1000);
    if (sec !== TT.last) {
      TT.last = sec;
      ttNum.textContent = mmss(sec);
      const fin = sec > 0 && sec <= 5;
      ttEl.classList.toggle('final', fin);
      if (fin && !TT.paused) { audio.sfx(sec <= 3 ? 'tock' : 'tick'); ttNum.animate([{ transform: 'scale(1.18)' }, { transform: 'scale(1)' }], { duration: 420, easing: 'cubic-bezier(.3,1.5,.5,1)' }); }
    }
    ttRing.style.setProperty('--p', (left / (TT.total * 1000)).toFixed(4));
    if (left <= 0 && !TT.paused) { timerDone(); return; }
    if (!TT.paused) TT.raf = setTimeout(timerTick, Math.min(100, left)); // setTimeout statt rAF: läuft auch, wenn das Fenster verdeckt ist
  }
  function timerDone() {
    ttEl.classList.remove('final'); ttEl.classList.add('done');
    ttNum.textContent = 'Zeit!';
    audio.sfx('gong');
  }
  /** vorbereiteter Timer einer Folie (im Editor eingestellt): steht oben rechts bereit, startet per Klick */
  function timerPreset(sec, qid) {
    clearTimeout(TT.raf);
    Object.assign(TT, { on: true, idle: true, total: sec, for: qid, paused: false, last: -1, left: sec * 1000 });
    ttEl.hidden = false;
    ttEl.classList.remove('done', 'final', 'paused');
    ttEl.classList.add('idle');
    ttNum.textContent = mmss(sec);
    ttRing.style.setProperty('--p', '1');
    ttPause.replaceChildren(icon('play')); ttPause.title = 'Timer starten';
  }
  /** beim Folienwechsel: Folie mit Timer → bereitstellen (ein laufender Timer läuft weiter), sonst einen unbenutzten wieder weg */
  function syncPresetTimer(st) {
    const q = st.index >= 0 && !st.leaderboard && st.phase !== 'ended' ? st.questions[st.index] : null;
    const want = q && q.hostTimer && TT.dismissed !== q.id ? q : null;
    const running = TT.on && !TT.idle && !ttEl.classList.contains('done');
    if (want) { if (!running && !(TT.idle && TT.for === want.id) && !(TT.for === want.id && ttEl.classList.contains('done'))) timerPreset(want.hostTimer, want.id); }
    else if (TT.idle) { fadeOff(ttEl); timerStop(true); }
    if (q && TT.dismissed && TT.dismissed !== q.id) TT.dismissed = null;
  }
  function timerPause() {
    if (TT.idle) return timerStart(TT.total);
    if (!TT.on || ttEl.classList.contains('done')) return;
    if (TT.paused) { TT.paused = false; TT.end = performance.now() + TT.left; ttPause.replaceChildren(icon('pause')); ttPause.title = 'Anhalten'; }
    else { TT.paused = true; TT.left = Math.max(0, TT.end - performance.now()); ttPause.replaceChildren(icon('play')); ttPause.title = 'Weiter'; }
    ttEl.classList.toggle('paused', TT.paused);
    clearTimeout(TT.raf); timerTick();
  }
  function timerAdd(sec) {
    if (!TT.on) return;
    if (TT.idle) return timerPreset(Math.min(5999, TT.total + sec), TT.for);
    if (ttEl.classList.contains('done')) return timerStart(sec);
    if (TT.paused) TT.left += sec * 1000; else TT.end += sec * 1000;
    TT.total = Math.max(TT.total, Math.ceil((TT.paused ? TT.left : TT.end - performance.now()) / 1000));
    TT.last = -1; clearTimeout(TT.raf); timerTick();
  }
  function timerStop(auto = false) { if (!auto && TT.for) TT.dismissed = TT.for; TT.on = false; TT.idle = false; TT.for = null; clearTimeout(TT.raf); ttEl.hidden = true; ttEl.classList.remove('idle'); }
  cleanup.push(() => clearTimeout(TT.raf));
  function timerDialog() {
    let sec = TT.on && !ttEl.classList.contains('done') ? TT.total : store.get('ms:toolTimer', 300);
    const forSlide = TT.idle ? TT.for : null; // vorbereiteter Timer der Folie: geänderte Zeit gilt nur jetzt (die Präsentation bleibt, wie sie ist)
    const mIn = h('input.tt-in', { type: 'number', min: 0, max: 99, inputmode: 'numeric', 'aria-label': 'Minuten' });
    const sIn = h('input.tt-in', { type: 'number', min: 0, max: 59, step: 5, inputmode: 'numeric', 'aria-label': 'Sekunden' });
    const sync = () => { mIn.value = String(Math.floor(sec / 60)).padStart(2, '0'); sIn.value = String(sec % 60).padStart(2, '0'); chips.forEach((c) => c.classList.toggle('on', +c.dataset.s === sec)); };
    const read = () => { sec = Math.min(5999, Math.max(0, (parseInt(mIn.value, 10) || 0) * 60 + Math.min(59, parseInt(sIn.value, 10) || 0))); sync(); };
    [mIn, sIn].forEach((el) => { el.addEventListener('change', read); el.addEventListener('focus', () => el.select()); });
    const step = (d) => h('button.tt-step', { type: 'button', 'aria-label': d > 0 ? 'mehr' : 'weniger' }, icon(d > 0 ? 'up' : 'down'));
    const field = (input, unit, d) => {
      const up = step(1), dn = step(-1);
      up.onclick = () => { read(); sec = Math.min(5999, sec + d); sync(); };
      dn.onclick = () => { read(); sec = Math.max(0, sec - d); sync(); };
      return h('div.tt-field', up, input, dn, h('small', unit));
    };
    const chips = [[30, '30 s'], [60, '1 min'], [120, '2 min'], [180, '3 min'], [300, '5 min'], [600, '10 min'], [900, '15 min']]
      .map(([s, l]) => h('button.tt-chip', { type: 'button', 'data-s': s, onclick: () => { sec = s; sync(); } }, l));
    modal((close) => {
      const go = () => { read(); if (!sec) { toast('Bitte eine Zeit einstellen', 'error'); return; } close(); if (!forSlide) TT.for = null; timerStart(sec); };
      [mIn, sIn].forEach((el) => el.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); go(); } }));
      return [
        h('h2', icon('timer'), ' Timer'),
        h('p.muted', { style: { margin: '-4px 0 14px' } }, 'Läuft nur hier vorne – die Handys sehen ihn nicht. Am Ende ertönt ein Gong.'),
        h('div.tt-set', field(mIn, 'Minuten', 60), h('span.tt-colon', ':'), field(sIn, 'Sekunden', 5)),
        h('div.tt-chips', chips),
        h('div.insp-actions', h('button.btn', { onclick: close }, 'Abbrechen'), h('div', { style: { display: 'flex', gap: '8px' } },
          forSlide ? h('button.btn', { onclick: () => { read(); if (!sec) return; close(); timerPreset(sec, forSlide); }, title: 'Zeit übernehmen, noch nicht starten' }, 'Übernehmen') : null,
          h('button.btn.primary', { onclick: go }, icon('play'), ' Starten'))),
      ];
    });
    sync();
    setTimeout(() => mIn.focus(), 50);
  }

  // Gruppen: zufällig aus allen Teilnehmenden, Punkte zählen ab der Bildung; Übersicht groß auf der Bühne
  // ---------------------------------------------------------------- Arbeitsform: Symbol unten links (und auf allen Handys)
  const methodEl = h('button.method-badge', { type: 'button', hidden: true, title: 'Arbeitsform ändern', onclick: () => methodDialog() });
  stage.append(methodEl);
  function syncMethod(st) {
    const k = st.method && st.phase !== 'ended' && METHODS[st.method.k] ? st.method.k : '';
    if (methodEl.dataset.k === k) return;
    methodEl.dataset.k = k;
    methodEl.hidden = !k;
    if (!k) return methodEl.replaceChildren();
    methodEl.replaceChildren(h('span.mb-ic', methodIcon(k)), h('span.mb-t', h('small', 'Arbeitsform'), h('b', METHODS[k].name)));
    methodEl.classList.remove('in'); void methodEl.offsetWidth; methodEl.classList.add('in');
  }
  function methodDialog() {
    const cur = P.st && P.st.method ? P.st.method.k : null;
    modal((close) => {
      const pick = (k) => { close(); ctl('method', { key: k }); };
      return [
        h('h2', methodIcon(cur || 'gruppe'), ' Arbeitsform'),
        h('p.muted', { style: { margin: '-4px 0 14px' } }, 'Erscheint unten links in der Präsentation und auf allen Handys – so ist klar, wie gearbeitet wird.'),
        h('div.method-grid', Object.entries(METHODS).map(([k, m]) => h('button.method-tile' + (k === cur ? '.on' : ''), { type: 'button', 'aria-pressed': String(k === cur), onclick: () => pick(k) },
          h('span.mt-ic', methodIcon(k)), h('b', m.name)))),
        h('div.insp-actions', cur ? h('button.btn', { onclick: () => pick(null) }, icon('close'), ' Ausblenden') : h('span'), h('button.btn', { onclick: close }, 'Schließen')),
      ];
    });
  }

  const GV = { on: false, el: h('div.groups-view', { hidden: true }) };
  stage.append(GV.el);
  function groupsView(on) { GV.on = on; GV.el.hidden = !on; if (on) drawGroups(); }
  function drawGroups() {
    const g = P.st && P.st.groups;
    if (!g) { groupsView(false); return; }
    const order = [...g.list].sort((a, b) => b.points - a.points || a.i - b.i);
    const top = order[0] ? order[0].points : 0;
    const scoring = !!P.st.hasQuiz;
    GV.el.classList.toggle('many', g.list.length > 8);
    GV.el.replaceChildren(
      h('div.gv-head', h('h2', icon('groups'), ` ${g.list.length} Gruppen`), h('span.gv-sub', g.by === 'count' ? `${g.n} Gruppen` : `${['', '', 'Zweier', 'Dreier', 'Vierer'][g.n]}-Gruppen`, scoring ? ' · Punkte ab der Einteilung' : ''),
        h('button.gv-x', { type: 'button', title: 'Ausblenden', 'aria-label': 'Gruppen ausblenden', onclick: () => groupsView(false) }, icon('close'))),
      h('div.gv-grid', (scoring ? order : g.list).map((x) => h('section.gv-card' + (scoring && top > 0 && x.points === top ? '.lead' : ''), { style: { '--c': groupColor(x.i) } },
        h('header', h('span.gv-no', String(x.i + 1)), h('b', 'Gruppe ' + (x.i + 1)), scoring ? h('span.gv-pts', fmtNum(x.points), h('small', ' P.')) : null),
        h('ul', x.members.map((m) => h('li', m.name)))))));
  }
  function groupsDialog() {
    const n = P.st ? P.st.participants.length : 0;
    let by = store.get('ms:grpBy', 'size'), k = store.get('ms:grpN', 2);
    const body = h('div');
    const plan = () => { const c = Math.max(1, Math.min(n, by === 'count' ? k : Math.floor(n / k) || 1)); const lo = Math.floor(n / c), hi = Math.ceil(n / c); return { c, txt: n < 2 ? 'Es braucht mindestens 2 Teilnehmende.' : `${n} Teilnehmende → ${c} ${c === 1 ? 'Gruppe' : 'Gruppen'} mit ${lo === hi ? lo : `${lo}–${hi}`} Personen` }; };
    const ppl = (k) => h('span.gd-ppl', Array.from({ length: k }, () => icon('person')));
    const tile = (b, v, big, sub) => h('button.sd-tile' + (by === b && k === v ? '.on' : ''), { type: 'button', onclick: () => { by = b; k = v; draw(); } }, h('span.sd-ic', big), h('b', sub));
    const draw = () => body.replaceChildren(
      h('h3', 'Gruppen mit je …'), h('div.sd-tiles.three', tile('size', 2, ppl(2), 'Zweier'), tile('size', 3, ppl(3), 'Dreier'), tile('size', 4, ppl(4), 'Vierer')),
      h('h3', 'oder genau …'), h('div.sd-tiles.three', tile('count', 2, '2', '2 Gruppen'), tile('count', 3, '3', '3 Gruppen'), tile('count', 4, '4', '4 Gruppen')),
      h('p.gd-plan', plan().txt));
    draw();
    modal((close) => [
      h('h2', icon('groups'), P.st && P.st.groups ? ' Gruppen neu bilden' : ' Gruppen bilden'),
      h('p.muted', { style: { margin: '-4px 0 6px' } }, 'Zufällig aus allen Teilnehmenden. Punkte zählen ab jetzt für die Gruppe zusammen; wer später kommt, landet in der kleinsten Gruppe.'),
      body,
      h('div.insp-actions', h('button.btn', { onclick: close }, 'Abbrechen'), h('button.btn.primary', { onclick: async () => {
        if (n < 2) return toast('Es braucht mindestens 2 Teilnehmende.', 'error');
        store.set('ms:grpBy', by); store.set('ms:grpN', k);
        close();
        GV.want = (P.st && P.st.groups ? P.st.groups.at : 0) || 1; // Übersicht öffnet, sobald die neuen Gruppen im Stand ankommen
        await ctl('groups', { by, n: k });
        setTimeout(() => { GV.want = 0; }, 4000); // Fehler (Meldung kommt von ctl): nicht später überraschend öffnen
      } }, icon('groups'), ' Bilden')),
    ]);
  }

  // Material der Präsentation: Teilen-Symbole auf der Folie (oben links, nur vorne) und Liste im Werkzeug-Menü
  const matHost = h('div.mat-host');
  stage.append(matHost);
  const matShared = (x) => ((P.st && P.st.handouts) || []).some((y) => y.mid === x.id);
  async function shareMaterial(x) {
    try {
      const r = await api(`/api/sessions/${code}/handouts`, { body: { material: x.id } });
      if (r.again) toast(`„${x.title}“ ist schon an alle geteilt`);
      else {
        if (P.st && !(P.st.handouts || []).some((y) => y.id === r.id)) P.st.handouts = [...(P.st.handouts || []), r];
        toast([icon('send'), ` „${r.title}“ an alle geteilt`], 'ok');
      }
      if (P.st) syncMatDock(P.st);
      const d = $('.mat-share'); if (d && d._draw) d._draw();
    } catch (e) { toast(e.message, 'error'); }
  }
  function syncMatDock(st) {
    const q = st.index >= 0 && !st.leaderboard && st.phase !== 'ended' ? st.questions[st.index] : null;
    const mq = q ? (st.materials || []).filter((x) => (st.questions[st.index].material || []).includes(x.id)) : [];
    const key = JSON.stringify([mq.map((x) => x.id), mq.map(matShared), filesOn(st)]);
    if (matHost._key === key) return;
    matHost._key = key;
    if (matHost._at !== st.index) fadeOff(matHost.firstChild, stage); // Material der alten Folie geht mit ihr
    matHost._at = st.index;
    matHost.replaceChildren(...[matDock(mq, { shared: matShared, onShare: shareMaterial, locked: (x) => x.kind === 'file' && !filesOn(st) })].filter(Boolean));
  }
  function materialShareDialog() {
    const box = h('div.mat-box.mat-share');
    const draw = () => {
      const ms = (P.st && P.st.materials) || [];
      const n = ms.filter(matShared).length;
      box.replaceChildren(
        h('div.mat-head', h('b', 'Material zur Präsentation'), h('span.mat-count', n ? `${n}/${ms.length} geteilt` : String(ms.length))),
        h('div.mat-list', ms.map((x) => {
          const done = matShared(x);
          if (!done && x.kind === 'file' && !filesOn(P.st)) return matRow(x, { actions: [h('span.mat-locked', { title: 'Das Teilen von Dateien ist ausgeschaltet (Einstellung der Admin)' }, icon('lock'), ' Gesperrt')] });
          return matRow(x, { actions: [done ? h('span.mat-done', icon('check'), ' Geteilt')
            : h('button.btn.small.primary', { type: 'button', onclick: (e) => { e.currentTarget.disabled = true; shareMaterial(x); } }, icon('send'), ' Teilen')] });
        })));
    };
    box._draw = draw;
    draw();
    modal((close) => [
      h('h2', icon('file'), ' Material teilen'),
      h('p.muted', { style: { margin: '-4px 0 14px' } }, 'Ein Klick auf „Teilen“ schickt das Material sofort an alle Handys. Entfernen kannst du Geteiltes unter „Link oder Datei teilen“.'),
      hoEndNote(true),
      filesOn(P.st) || !((P.st && P.st.materials) || []).some((x) => x.kind === 'file') ? null : filesOffNote(),
      box,
      h('div.insp-actions', h('span'), h('button.btn', { onclick: close }, 'Fertig')),
    ], { wide: true });
  }

  // Teilen: Link oder Datei (z. B. PDF) geht sofort an alle Geräte; Liste des schon Geteilten mit Entfernen
  function shareDialog() {
    const canFile = filesOn(P.st);
    let kind = canFile ? store.get('ms:hoKind', 'link') : 'link', file = null, busy = false;
    const urlIn = h('input.input', { type: 'url', placeholder: 'https://…', 'aria-label': 'Link', autocomplete: 'off' });
    const titleIn = h('input.input', { maxlength: 100, placeholder: 'optional – sonst Seite bzw. Dateiname', 'aria-label': 'Titel' });
    const fileIn = h('input', { type: 'file', accept: HO_ACCEPT, hidden: true });
    // Pflicht bei Dateien: Rechte bestätigen (bei jeder Datei neu)
    const rightsIn = h('input', { type: 'checkbox' });
    const rights = h('label.ho-rights', rightsIn, h('span', 'Ich besitze die Rechte an dieser Datei und darf sie mit den Teilnehmenden teilen (z. B. selbst erstellt, freie Lizenz oder Nutzung ‹im Unterricht› erlaubt).'));
    const drop = h('button.ho-drop', { type: 'button', onclick: () => fileIn.click() });
    const sendBtn = h('button.btn.primary', {}, icon('send'), ' An alle senden');
    const list = h('div.ho-list');
    const body = h('div');
    const setFile = (f) => {
      if (f && f.size > 15 * 1024 * 1024) { toast('Die Datei ist zu groß (höchstens 15 MB).', 'error'); f = null; }
      file = f || null;
      drop.classList.toggle('has', !!file);
      drop.replaceChildren(...(file ? [icon('file'), h('span', h('b', file.name), h('small', fmtSize(file.size) + ' · ändern'))] : [icon('file'), h('span', h('b', 'Datei wählen oder hierher ziehen'), h('small', 'PDF, Word, Excel, PowerPoint, Bilder … bis 15 MB'))]));
    };
    fileIn.addEventListener('change', () => setFile(fileIn.files[0]));
    rightsIn.addEventListener('change', () => rights.classList.remove('need'));
    drop.addEventListener('dragover', (e) => { e.preventDefault(); drop.classList.add('over'); });
    drop.addEventListener('dragleave', () => drop.classList.remove('over'));
    drop.addEventListener('drop', (e) => { e.preventDefault(); drop.classList.remove('over'); setFile(e.dataTransfer.files[0]); });
    setFile(null);
    const drawList = () => {
      const hs = (P.st && P.st.handouts) || [];
      list.replaceChildren(...(hs.length ? [h('h3', `Schon geteilt (${hs.length})`), ...[...hs].reverse().map((x) => h('div.ho-row',
        h('span.ho-ic', handoutIcon(x)), h('a', { href: x.url, target: '_blank', rel: 'noopener' }, h('b', x.title), h('small', handoutSub(x))),
        h('button.btn.icon.ghost', { type: 'button', title: 'Entfernen – verschwindet auch auf den Handys', 'aria-label': `${x.title} entfernen`, onclick: async () => {
          try { await api(`/api/sessions/${code}/handouts/${x.id}`, { method: 'DELETE' }); P.st.handouts = hs.filter((y) => y !== x); drawList(); } catch (e) { toast(e.message, 'error'); }
        } }, icon('close'))))] : []));
    };
    const draw = () => {
      if (canFile) store.set('ms:hoKind', kind);
      body.replaceChildren(
        canFile ? h('div.seg.ho-seg', { role: 'group' }, [['link', icon('link'), ' Link'], ['file', icon('file'), ' Datei']].map(([k, ic, l]) => h('button' + (kind === k ? '.on' : ''), { type: 'button', onclick: () => { kind = k; draw(); } }, ic, l))) : filesOffNote(),
        kind === 'link' ? h('label.field', h('span', 'Link'), urlIn) : h('div.field', drop, fileIn),
        kind === 'file' ? rights : null,
        h('label.field', h('span', 'Titel'), titleIn));
      setTimeout(() => (kind === 'link' ? urlIn : drop).focus(), 30);
    };
    draw(); drawList();
    const readData = (f) => new Promise((ok, bad) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = () => bad(new Error('Datei konnte nicht gelesen werden.')); r.readAsDataURL(f); });
    modal((close) => {
      const go = async () => {
        if (busy) return;
        const title = titleIn.value.trim();
        if (kind === 'link' && !urlIn.value.trim()) { toast('Bitte einen Link eingeben', 'error'); urlIn.focus(); return; }
        if (kind === 'file' && !file) { toast('Bitte eine Datei wählen', 'error'); return; }
        if (kind === 'file' && !rightsIn.checked) { toast('Bitte bestätigen, dass du die Rechte an der Datei besitzt.', 'error'); rights.classList.add('need'); rightsIn.focus(); return; }
        busy = true; sendBtn.disabled = true; sendBtn.replaceChildren(icon('hourglass'), kind === 'file' ? ' Wird hochgeladen …' : ' Wird gesendet …');
        try {
          let u = urlIn.value.trim();
          if (kind === 'link' && !/^[a-z]+:/i.test(u)) u = 'https://' + u; // „www.beispiel.de“ reicht
          const x = await api(`/api/sessions/${code}/handouts`, { body: kind === 'link' ? { kind, url: u, title } : { kind, name: file.name, data: await readData(file), title, rights: true } });
          P.st.handouts = [...(P.st.handouts || []), x];
          toast([icon('send'), ` „${x.title}“ an alle gesendet`], 'ok');
          urlIn.value = ''; titleIn.value = ''; setFile(null); fileIn.value = ''; rightsIn.checked = false; rights.classList.remove('need');
          drawList();
        } catch (e) { toast(e.message, 'error'); }
        busy = false; sendBtn.disabled = false; sendBtn.replaceChildren(icon('send'), ' An alle senden');
      };
      sendBtn.onclick = go;
      urlIn.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); go(); } });
      titleIn.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); go(); } });
      return [
        h('h2', icon('send'), canFile ? ' Link oder Datei teilen' : ' Link teilen'),
        h('p.muted', { style: { margin: '-4px 0 12px' } }, 'Geht sofort an alle Teilnehmenden – auf dem Handy erscheint es zum Öffnen.'),
        hoEndNote(),
        body,
        h('div.insp-actions', h('button.btn', { onclick: close }, 'Fertig'), sendBtn),
        list,
      ];
    });
  }

  function slidesButton(st) {
    if (st.phase === 'ended' || !st.questions.length) return null;
    const on = drawerKind === 'slides';
    return h('button.btn.icon.p-slides' + (on ? '.on' : ''), {
      type: 'button', title: 'Folienliste (G)', 'aria-label': 'Folienliste', 'aria-expanded': String(on),
      onclick: () => drawer('slides'),
    }, icon('slides'));
  }

  /** 3D-Beamer: nur das Nötigste in der Leiste, alles andere im ⋯-Menü */
  function renderControlsW3(st) {
    if (qaPill.parentNode !== count) count.prepend(qaPill); // 3D: Fragen-Knopf bleibt oben rechts
    const q = st.questions[st.index];
    const self = st.mode === 'self';
    const isQ = q && st.index >= 0 && !st.leaderboard;
    const left = h('div.grp',
      slidesButton(st),
      st.launchAt ? h('button.btn', { onclick: nav.prev, title: 'Countdown abbrechen (←)' }, icon('close'), h('span.lbl-wide', ' Abbrechen'))
        : h('button.btn', { onclick: nav.prev, disabled: st.index < 0 && !st.leaderboard, title: 'Zurück (←)', 'aria-label': 'Zurück' }, icon('prev')),
      h('button.btn.primary', { onclick: nav.next, title: 'Weiter (→)' }, nextLabel(st, null)));
    const mid = h('div.grp'), right = h('div.grp');
    if (self && st.progress) mid.append(h('span.self-chip', { title: 'Alle arbeiten im eigenen Tempo' }, icon('pace'), ' ', h('b', `${st.progress.done}/${st.participants.length}`), h('span.lbl-wide', ' fertig')));
    if (st.teams && st.index >= 0) mid.append(h('span.self-chip.team-chips', { title: 'Teamwertung (Ø Punkte)' }, st.teams.map((t) => h('span', { style: { color: TEAMS[t.i].color } }, `${TEAMS[t.i].icon} ${fmtNum(t.avg)}`))));
    if (st.team?.average) mid.append(h('span.self-chip', { title: 'Summe der Aufgabendurchschnitte' }, icon('class'), ' ', h('b', classPoints(st.team.score) + ' / ' + classPoints(st.team.max)), h('span.lbl-wide', self && st.phase !== 'ended' ? ' vorläufig' : ' ‹Kurspunkte›')));
    else if (st.coop && st.team) mid.append(h('span.self-chip', { title: `‹Gemeinsam als Kurs›: ${st.team.solved} von ${st.team.played} Fragen geschafft` }, icon('class'), ' ', h('b', fmtNum(st.team.score)), h('span.lbl-wide', ' Teampunkte')));
    if (canTimer(st, q)) mid.append(timerButton(st));
    const evb = eventButton(st, ctl, () => P.st && renderControls(P.st));
    if (evb) mid.append(evb);
    if (isQ && !isScored(q) && q.type !== 'content' && q.type !== 'video') {
      mid.append(h('button.btn', { onclick: () => ctl('results'), title: 'Ergebnisse ein-/ausblenden (H)' }, icon(st.showResults ? 'eyeOff' : 'eye'), h('span.lbl-wide', st.showResults ? ' Verbergen' : ' Ergebnisse')));
    }
    right.append(sourcesBtn(st), toolsBtn, moreButton(st, { lock: isQ && !isScored(q) && q.type !== 'content' && !self }));
    if (st.test) right.append(testEnd(st, ctl));
    bottom.replaceChildren(left, mid, right);
  }
  /**
   * ⋯-Knopf mit allem, was man beim Präsentieren selten braucht (2D und 3D gleich):
   * Übersicht, Bestenliste, Teilnehmende, Fragen, QR-Code, Fernbedienung, Musik, Vollbild, Zurücksetzen, Beenden.
   */
  function moreButton(st, { lock = false } = {}) {
    const q = st.questions[st.index];
    const isQ = q && st.index >= 0 && !st.leaderboard && !st.arcade && st.phase !== 'ended';
    const ended = st.phase === 'ended';
    const more = h('button.btn.icon.p-more', { type: 'button', title: 'Weitere Funktionen', 'aria-label': 'Weitere Funktionen', 'aria-haspopup': 'menu' }, icon('ellipsis'));
    more.onclick = () => menuAt(more, [
      [icon('home'), user?.pupil && !user.local ? 'Zu euren Präsentationen (Sitzung läuft weiter)' : 'Zur Übersicht (Sitzung läuft weiter)', () => go(homeHash())],
      ...(lock ? [[icon(st.phase === 'open' ? 'lock' : 'unlock'), st.phase === 'open' ? 'Abstimmung schließen' : 'Abstimmung öffnen', () => ctl(st.phase === 'open' ? 'close' : 'open')]] : []),
      ...(st.hasQuiz && !st.arcade && !st.teamPace && (st.index >= 0 || st.mode === 'self') && !ended ? [[icon(st.coop ? 'class' : st.teams ? 'flag' : 'trophy'), (st.leaderboard ? 'Zurück zur Folie – ' : '') + (st.coop ? '‹Kursstand› (L)' : st.teams ? 'Teamwertung (L)' : 'Bestenliste (L)'), () => ctl('leaderboard')]] : []),
      null,
      [icon('people'), `Teilnehmende (${st.participants.length}) (P)`, () => drawer('people')],
      ...(st.errors && !ended ? [[icon('clipboard-list'), 'Fehlerheft', () => errDialog(code, null, st.title)]] : []),
      ...(st.qaEnabled || st.qa.length ? [[qaIcon(), `Fragen ‹aus dem Kurs› (${st.qa.length})`, () => drawer('qa')]] : []),
      // QR-Code: 1. Mal klein oben links (bleibt über alle Folien), danach groß – im Warteraum und bei Team-Pace gleich groß
      ...(ended ? [] : !qrFloat.hidden || st.teamPace || (st.index < 0 && !st.leaderboard) ? [[icon('qr'), 'QR-Code groß (Q)', bigQr]] : [[icon('qr'), 'QR-Code klein oben links', () => setSmallQr(true)]]),
      [icon('phone'), 'Fernbedienung (R)', remoteDialog],
      [icon(audio.muted ? 'mute' : 'volume'), 'Musik & Töne (M = stumm)', () => audioPanel(more)],
      [icon('fullscreen'), 'Vollbild (F)', toggleFs],
      ...(isQ && q.type !== 'content' && q.type !== 'video' ? [null, [icon('reset'), 'Antworten zurücksetzen', async () => { if (await confirmBox('Antworten dieser Frage löschen?', 'Zurücksetzen')) ctl('reset'); }]] : []),
      ...(ended ? [] : [null, [icon('stop'), 'Sitzung beenden', async () => { if (await confirmBox('Sitzung für alle beenden?', 'Beenden')) ctl('end'); }, true]]),
    ]);
    return more;
  }
  /** 2D-Team-Pace: Teams starten, Teamstand, Werkzeuge, Code und ⋯-Menü – kein Blättern (die Teams gehen selbst weiter) */
  function renderControlsPace(st) {
    const lobby = st.phase === 'lobby', ended = st.phase === 'ended';
    const online = st.participants.filter((p) => p.online).length;
    const teams = st.teams || [];
    const left = h('div.grp',
      ended ? h('button.btn.primary', { onclick: () => go(homeHash()) }, user?.pupil && !user.local ? 'Zu euren Präsentationen' : 'Zur Übersicht')
        : lobby ? h('button.btn.primary', { disabled: !online, onclick: () => ctl('teamStart'), title: online ? 'Alle Teams starten – jedes Team arbeitet in seinem Tempo' : 'Warte auf Teilnehmende …' }, playIcon(), ' Teams starten')
          : h('span.self-chip', { title: 'Jedes Team arbeitet in seinem Tempo' }, icon('pace'), ' ', h('b', `${teams.filter((t) => t.done).length}/${teams.length}`), h('span.lbl-wide', ' Teams im Ziel')));
    const mid = h('div.grp'), right = h('div.grp');
    if (!lobby && teams.length) mid.append(h('span.self-chip.team-chips', { title: 'Teampunkte' }, teams.map((t) => h('span', { style: { color: TEAMS[t.i].color } }, `${TEAMS[t.i].icon} ${fmtNum(t.avg)}`))));
    if (ended) showReport(st, right);
    else if (st.phase !== 'ended') right.append(toolsBtn, codeChip);
    right.prepend(sourcesBtn(st));
    right.append(moreButton(st));
    if (st.test) right.append(testEnd(st, ctl));
    bottom.replaceChildren(left, mid, right);
    root.classList.toggle('bar-pin', lobby || ended || !!st.test);
    requestAnimationFrame(() => root.style.setProperty('--bar-h', bottom.offsetHeight + 'px'));
  }
  /** Minispiel: dieselbe Leiste wie sonst. Während des Spiels steht vorn „Abbrechen“, danach „Weiter“ zur Tabelle oder nächsten Aufgabe */
  function renderControlsArcade(st) {
    const g = st.arcade;
    const go = h('button.btn' + (g.wait ? '' : '.primary'), { onclick: g.done ? nav.next : () => ctl('arcadeClose', { id: g.id }), title: g.done ? 'Weiter (→)' : 'Minispiel abbrechen' },
      ...(g.done ? [arcadeNext(g) + ' ', icon('play')] : [icon('close'), ' Abbrechen']));
    const left = h('div.grp', g.done ? h('button.btn', { disabled: true, title: 'Zurück (←)' }, icon('prev')) : null,
      g.wait ? h('button.btn.primary', { onclick: nav.next, title: 'Countdown starten (→)' }, 'Spiel starten ', icon('play')) : null, go,
      st.index >= 0 ? h('span.slide-no', `${slideNo(st.questions, st.index)} / ${slideCount(st.questions)}`) : null);
    const right = h('div.grp', h('button.btn.icon', { title: 'Musik und Töne', 'aria-label': 'Musik und Töne', onclick: (e) => audioPanel(e.currentTarget) }, icon(audio.muted ? 'mute' : 'volume')));
    if (deck) right.append(h('button.btn.icon', { title: 'Vollbild (F)', onclick: toggleFs }, icon('fullscreen')),
      h('button.btn.exit-test', { title: 'Lokalen Test beenden (Esc)', onclick: () => route() }, icon('close'), h('span.lbl-wide', ' Test beenden')));
    else { right.append(codeChip); if (st.test) right.append(testEnd(st, ctl)); right.append(moreButton(st)); }
    bottom.replaceChildren(left, h('div.grp'), right);
    root.classList.remove('bar-pin');
    requestAnimationFrame(() => root.style.setProperty('--bar-h', bottom.offsetHeight + 'px'));
  }
  function renderControls(st) {
    if (st.arcade) return renderControlsArcade(st);
    if (st.teamPace && !st.world) return renderControlsPace(st);
    if (root.classList.contains('w3') && st.phase !== 'ended') return renderControlsW3(st);
    const q = st.questions[st.index];
    const isQ = q && st.index >= 0 && !st.leaderboard && st.phase !== 'ended';
    const left = h('div.grp',
      slidesButton(st),
      h('button.btn', { onclick: nav.prev, disabled: ((st.local || st.test) && !st.index && !st.step && !st.taskBig && !st.leaderboard) || (st.index < 0 && !st.leaderboard && !st.launchAt) || st.phase === 'ended', title: st.launchAt ? 'Countdown abbrechen (←)' : 'Zurück (←)' }, icon(st.launchAt ? 'close' : 'prev')),
      st.phase === 'ended' ? h('button.btn.primary', { onclick: () => go(homeHash()) }, user?.pupil && !user.local ? 'Zu euren Präsentationen' : 'Zur Übersicht') : h('button.btn.primary', { onclick: nav.next, disabled: !!st.miniPoll, title: 'Weiter (→)' }, nextLabel(st, P.video ? P.video() : null)),
      st.index >= 0 ? h('span.slide-no', `${slideNo(st.questions, st.index)} / ${slideCount(st.questions)}`) : null);
    const mid = h('div.grp'), right = h('div.grp');
    const self = st.mode === 'self' && st.phase !== 'ended';
    if (st.team?.average && st.phase !== 'ended' && !st.leaderboard) mid.append(h('button.btn', {
      title: '‹Kursstand› zeigen (L)', onclick: () => ctl('leaderboard')
    }, icon('class'), ' ', classPoints(st.team.score) + ' / ' + classPoints(st.team.max), self ? h('span.lbl-wide', ' vorläufig') : null));
    if (self) {
      mid.append(h('span.self-chip', { title: 'Alle arbeiten im eigenen Tempo' }, icon('pace'), ' ', h('b', `${st.progress.done}/${st.participants.length}`), h('span.lbl-wide', ' fertig')));
      // Auflösen übernimmt der Weiter-Knopf; danach lässt sich die Lösung hier wieder verbergen
      if (isQ && isScored(q) && st.phase === 'closed') mid.append(h('button.btn', { onclick: () => ctl('reveal'), title: 'Quiz-Lösung vorne wieder verbergen' }, icon('check'), h('span.lbl-wide', ' Lösung aus')));
    }
    if (canTimer(st, q)) mid.append(timerButton(st));
    if (isQ && q.type === 'content' && !self && st.tasks.some((t) => t.open)) {
      mid.append(h('button.btn', { onclick: () => ctl('closeTask', { all: true }), title: 'Alle laufenden Aufgaben beenden' }, icon('stop'), h('span.lbl-wide', ' Aufgaben beenden')));
    }
    if (isQ && q.type === 'video') {
      if (P.video) {
        mid.append(h('button.btn.vid-pp', { onclick: () => P.video && P.video().player.toggle(), title: 'Abspielen/Pause (Leertaste, K)' }, icon('pause')), h('span.vid-chip', icon('timer')));
      } else mid.append(h('span.vid-chip', ...(q.video ? [icon('hourglass'), ' Video lädt …'] : [icon('warning'), ' Kein Video-Link'])));
    }
    if (isQ && q.type !== 'content' && q.type !== 'video') {
      if ((!isScored(q) || q.during) && !self) {
        mid.append(h('button.btn', { onclick: () => ctl(st.phase === 'open' ? 'close' : 'open'), title: 'Abstimmung schließen/öffnen' }, icon(st.phase === 'open' ? 'lock' : 'unlock'), h('span.lbl-wide', st.phase === 'open' ? ' Schließen' : ' Öffnen')));
      }
      // im eigenen Tempo auch beim Quiz: die Verteilung ist dort live sichtbar
      if (!isScored(q) || self) mid.append(h('button.btn', { onclick: () => ctl('results'), title: 'Ergebnisse ein-/ausblenden (H)' }, icon(st.showResults ? 'eyeOff' : 'eye'), h('span.lbl-wide', st.showResults ? ' Verbergen' : ' Zeigen')));
    }
    // Bestenliste liegt im ⋯-Menü; solange sie vorne steht, führt ein Knopf direkt zurück
    if (st.leaderboard && st.phase !== 'ended') mid.append(h('button.btn', { onclick: () => ctl('leaderboard'), title: 'Bestenliste ausblenden (L)' }, icon(st.coop ? 'class' : st.teams ? 'flag' : 'trophy'), h('span.lbl-wide', st.index < 0 ? ' Zurück zum Warteraum' : ' Zurück zur Folie')));
    // rechts: Beitritts-Code (QR-Code auf Klick) bzw. nach dem Ende die Downloads – alles Weitere im ⋯-Menü
    if (deck) {
      right.append(
        h('button.btn.icon', { title: 'Musik und Töne', onclick: e => audioPanel(e.currentTarget) }, icon(audio.muted ? 'mute' : 'volume')),
        h('button.btn.icon', { title: 'Vollbild (F)', onclick: toggleFs }, icon('fullscreen')),
        h('button.btn.exit-test', { title: 'Lokalen Test beenden (Esc)', onclick: () => route() }, icon('close'), h('span.lbl-wide', ' Test beenden')));
    } else if (st.phase === 'ended') showReport(st, right);
    else if (st.phase !== 'ended') right.append(toolsBtn, codeChip);
    right.prepend(sourcesBtn(st));
    if (!deck && st.test) right.append(testEnd(st, ctl));
    if (!deck) right.append(moreButton(st));
    if (qaPill.parentNode !== stage) stage.append(qaPill); // 2D: Fragen-Knopf unten links auf der Bühne
    bottom.replaceChildren(left, mid, right);
    // Nach dem Ende bleibt die Leiste stehen, sonst erscheint sie nur unten auf Abruf – auch im Warteraum.
    // Beim Öffnen des Warteraums zeigt sie sich einmal kurz, damit man den Start-Knopf findet.
    root.classList.toggle('bar-pin', st.phase === 'ended');
    if (!barShown) { barShown = true; if (st.index < 0 && !st.leaderboard && st.phase !== 'ended') { showBar(); hideBarSoon(4000); } }
    requestAnimationFrame(() => root.style.setProperty('--bar-h', bottom.offsetHeight + 'px'));
  }

  function render() {
    // Minispiel: Das Spielfeld liegt über der Bühne. Danach zeigt die Bühne die Tabelle, der Rest verhält sich wie bei der Bestenliste
    const st = P.st.arcade ? { ...P.st, leaderboard: true } : P.st, playing = !!st.arcade && !st.arcade.done;
    { const q = st.questions?.[st.index]; applyAccent(root, st.theme, st.design || null, q?.pinLight, q?.bgLight, q?.bgBlur); }
    arena.show(playing ? st.arcade : null);
    root.classList.toggle('arcade-end', !!st.arcade?.done);
    if (playing) { renderWorld(st); return renderControls(st); }
    if (st.arcade) audio.scene(null, {}, st.arcade.id + '-pause');
    if (st.teamPace && st.world) {
      renderPace(st, root, ctl, code, bigQr, sourcesBtn);
      const footer = root.querySelector('.pace-panel footer');
      if (footer && !footer.querySelector('.final-pdf')) showReport(st, footer);
      return;
    }
    // Ein Zähler unten rechts: bei Fragen „Antworten / aktive Teilnehmende“ (z. B. 3/10), sonst die aktiven Teilnehmenden.
    // Aktiv = gerade verbunden; wer schon geantwortet hat und kurz offline ist, zählt weiter mit (nie 5/4)
    {
      const cq = st.index >= 0 && st.phase !== 'ended' && !st.leaderboard ? st.questions[st.index] : null;
      const tasks = cq && cq.type === 'content' ? (st.tasks || []).filter((t) => t.open) : [];
      const asking = st.mode !== 'self' && cq && (tasks.length || (cq.type !== 'content' && cq.type !== 'video'));
      const online = st.participants.filter((p) => p.online).length;
      const ans = !asking ? 0 : tasks.length ? Math.min(...tasks.map((t) => t.answered)) : st.results ? st.results.answered || 0 : 0;
      const of = Math.max(online, ans);
      const txt = asking ? `${ans}/${of}` : String(st.mode === 'self' ? st.participants.length : online);
      if (countEl.textContent !== txt) {
        const bump = asking && countEl.dataset.k === String(st.index) && countEl.textContent !== '';
        countEl.replaceChildren(...(asking ? [h('b', String(ans)), h('span.of', '/' + of)] : [txt]));
        countEl.dataset.k = String(st.index);
        if (bump) countEl.animate([{ transform: 'scale(1.25)' }, { transform: 'scale(1)' }], { duration: 300, easing: 'ease-out' });
      }
      peopleChip.title = asking ? `${ans} von ${of} aktiven Teilnehmenden haben geantwortet (P: Liste)` : 'Aktive Teilnehmende (P)';
      peopleChip.classList.toggle('asking', !!asking);
    }
    // 2D „Gemeinsam als Klasse“: Stand bzw. Ergebnis der Klasse unten mittig auf der Bühne (3D zeigt es unter dem Titel)
    {
      const cq2 = !st.world && !st.leaderboard && st.index >= 0 ? st.coopQ : null, q2 = cq2 ? st.questions[st.index] : null;
      let cb = stage.querySelector(':scope > .coop-banner:not(.fade-off)');
      const L = cq2 && cq2.live, R = cq2 && cq2.res;
      if (!q2 || (!L && !R)) { if (cb) { fadeOff(cb); cb.remove(); } }
      else {
        if (!cb) { cb = h('div.coop-banner', { role: 'status', 'aria-live': 'polite' }); stage.append(cb); }
        const u = q2.unit ? ' ' + q2.unit : '', dec = q2.decimals || 0;
        cb.className = 'coop-banner' + (R ? (R.ok ? ' ok' : ' bad') : '');
        cb.replaceChildren(icon('class'), ' ', R?.average ? classGain(R) : R ? (q2.type === 'estimate'
          ? `‹Kurs-Schätzung› ${R.median == null ? '–' : fmtNum(R.median, dec) + u} · ${R.points ? '+' + R.points + ' für alle' : 'keine Punkte'}`
          : R.ok ? `Geschafft! ${R.hit} von ${R.n} richtig · +${R.points} für alle` : `Nicht geschafft – ${R.hit} von ${R.n} richtig`)
          : `‹Gemeinsam als Kurs› · ${L.answered} von ${L.team} abgestimmt`);
      }
    }
    // Folie mit „Fragen erlauben“ (oder Fragen offen): Knopf mit Anzahl, öffnet die Liste
    qaPill.hidden = !st.qa.length; // erst sichtbar, wenn wirklich Fragen da sind
    qaPill.replaceChildren(qaIcon(), `${st.qa.length} ${st.qa.length === 1 ? 'Frage' : 'Fragen'}`);
    qaPill.classList.toggle('empty', !st.qa.length);
    // neue Frage aus der Klasse: Knopf hüpft kurz und sendet einen Ring aus (nicht beim ersten Laden)
    const fresh = st.qa.some((x) => !qaSeen.has(x.id));
    st.qa.forEach((x) => qaSeen.add(x.id));
    if (fresh && qaReady && !qaPill.hidden) {
      qaPill.classList.remove('ping'); void qaPill.offsetWidth; qaPill.classList.add('ping');
      if (!matchMedia('(prefers-reduced-motion: reduce)').matches) qaPill.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.28) rotate(-4deg)' }, { transform: 'scale(.94)' }, { transform: 'scale(1)' }], { duration: 650, easing: 'cubic-bezier(.3,1.6,.5,1)' });
    }
    qaReady = true;
    // im eigenen Tempo zeigt der Balken oben, wie weit die Klasse insgesamt ist
    progress.style.width = st.mode === 'self' && st.phase !== 'ended' ? `${classProgress(st) * 100}%` : st.index < 0 ? '0' : `${((st.index + 1) / st.questions.length) * 100}%`;
    joinHint.style.visibility = st.index < 0 || st.phase === 'ended' ? 'hidden' : '';
    count.style.visibility = st.index < 0 && qaPill.hidden ? 'hidden' : '';
    if (usesMath(st.questions)) loadKatex();
    S.render(st);
    // kleiner QR-Code: nicht im Warteraum (dort ist er groß) und nicht nach dem Ende
    // (erst nach S.render: die alte Folie hält dort ihren Einzug fest, bevor er sich ändert)
    root.classList.toggle('qf-off', (st.index < 0 && !st.leaderboard) || st.phase === 'ended');
    if (!deck) syncSmallQr(st);
    renderWorld(st);
    // Teilnehmende: immer dezent unten rechts – am Beamer der einzige Zähler (Antwortzähler wird per CSS ausgeblendet)
    peopleChip.hidden = false;
    syncTasks(st);
    peopleChip.lastChild.textContent = st.mode === 'self' ? 'teilgenommen' : ''; // eigenes Tempo: kommen zu verschiedenen Zeiten
    w3Next(st);
    launchCd.sync(st.phase === 'lobby' && st.mode !== 'self' ? st.launchAt || 0 : 0);
    const d = $('.drawer'); if (d && d._draw) d._draw();
    if (GV.want && st.groups && st.groups.at !== GV.want) { GV.want = 0; groupsView(true); audio.sfx('pop'); }
    else if (GV.on) drawGroups(); // Gruppen-Übersicht: Punkte und Nachzügler live
    syncPresetTimer(st);
    syncMatDock(st);
    syncMethod(st);
    renderControls(st);
    if (!st.arcade) sound(st, P.prev);
  }

  /** 3D-Überblick: Lobby und Fragen mit Spielart (Tore/Skala); sonst die normale Bühne */
  function renderWorld(st) {
    if (st.world && !W3.mod && !W3.loading) {
      W3.loading = import(platformAsset('/world/world.js')).then(async (m) => { if (W3.loader) { W3.loader.step('build'); await W3.loader.painted(); } W3.mod = m; if (P.st) render(); }).catch((e) => { console.error(e); W3.failed = true; W3.loader?.remove(); if (P.st) render(); toast('3D-Ansicht konnte nicht geladen werden.', 'error'); });
    }
    // Ladebild statt der 2D-Bühne, bis der erste Raum steht (auch im Warteraum); scheitert die Welt, erscheint die 2D-Ansicht
    if (!W3.ready && !W3.failed && !W3.loader && st.world && st.phase !== 'ended' && !st.leaderboard && (st.index < 0 || st.questions[st.index]?.type !== 'content')) {
      W3.loader = worldLoader(root);
      cleanup.push(() => W3.loader?.remove());
    }
    const q = st.questions[st.index];
    const M = W3.mod;
    // Siegerehrung in 3D: am Ende eines Quiz (einzeln gewertet) das Podest mit den drei Besten
    const ceremony = isCeremony(st) && !!M;
    const on = !W3.failed && (ceremony || !!(st.world && M && st.phase !== 'ended' && !st.leaderboard && (st.index < 0 || (q && M.gameOf(q) && !q.statements))));
    root.classList.toggle('w3', on);
    root.classList.toggle('w3-lobby', on && st.index < 0);
    // Bild-Knopf nur, wenn die aktuelle Frage ein Bild hat; bei neuer Frage wieder zu
    const ik = on && q && q.image ? q.id + ':' + q.image : '';
    if (ik !== W3.imgKey) { W3.imgKey = ik; W3.imgSrc = ik ? mediaUrl(q.image) : null; w3Image(false); }
    W3.imgBtn.hidden = !ik;
    if (!on && M) { W3.loader?.remove(); W3.loader = null; }
    if (!on) { if (W3.world) W3.world.hide(); root.classList.remove('w3cd'); return; }
    if (!W3.world) { W3.loader?.step('room'); setTimeout(() => W3.loader?.done(), 20000); /* Notausgang */ W3.world = M.createWorld({ host: true, mount: W3.el, onReady: () => { W3.ready = true; W3.loader?.done(); }, onSound: (n) => audio.sfx(n), onWordClick: (w) => ctl('hideEntry', { word: w }) }); if (W3.players) W3.world.setPlayers(W3.players); if (new URLSearchParams(location.search).has('w3debug')) window.__W3 = W3.world; /* nur zum Testen */ }
    W3.world.show();
    let d;
    if (ceremony) {
      // eigene 3D-Szene: Titel steht auf der LED-Wand, Plätze 4–10 stehen als Publikum vor der Bühne
      d = { key: 'ceremony', kind: 'final', finish:st.layout==='adventure'?'throne':null, podium: true, title: plain(st.title), sub: 'Siegerehrung', state: { podium: st.top.slice(0, 10) } };
      W3.title.replaceChildren();
    } else if (st.index < 0) {
      // Start-Countdown: das Nordtor lädt sich auf (Zeit in die lokale Uhr der Welt umgerechnet)
      d = { key: 'lobby', kind: 'lobby', title: plain(st.title), sub: 'Gleich geht’s los!', state: st.launchAt ? { launchEnd: performance.now() + (st.launchAt - serverTime()), launchTotal: LAUNCH_MS } : {} };
      // Teams gegeneinander: wer ist in welchem Team (Anzahl)
      W3.title.replaceChildren();
    } else {
      d = M.describe(q, { index: st.index, num: slideNo(st.questions, st.index), of: slideCount(st.questions) });
      const quiz = isScored(q);
      const shown = quiz ? st.phase === 'closed' : st.showResults;
      const cq = st.coopQ;
      const live = cq && cq.live && !(st.startsAt && st.startsAt > serverTime()) ? cq.live : null;
      const counts = live ? live.counts : shown && st.results ? st.results.counts || st.results.points || null : null;
      // Auflösung: alle Tore öffnen sich, dahinter grüne (richtig) bzw. rote (falsch) Wand
      d.state = { counts, locked: st.phase !== 'open', correct: q.type === 'quiz' && st.phase === 'closed' ? q.correct || [] : null };
      // Aufgaben mit mehreren Teilen: Lösung im Format der Geräte, dazu der Anteil richtiger Antworten je Teil
      if (isPartial(q) && st.phase === 'closed') {
        const n = st.results?.answered || 0, order = q.type === 'match' ? matchOrder(q) : null;
        d.state.correct = q.type === 'ranking' ? rankRight(q) : order ? q.options.map((_, f) => order.indexOf(f)) : q.type === 'gap' ? gapParse(q.text).words.map((w) => gapBank(q).indexOf(w)) : q.correct || [];
        const hits = q.type === 'ranking' && st.results?.hits ? rankRight(q).map((o) => st.results.hits[o]) : st.results?.hits || st.results?.gaps;
        d.state.share = n && hits && q.type !== 'quiz' ? hits.map((x) => x / n) : null;
      }
      if (isPartial(q) && q.type !== 'quiz') d.state.counts = null;
      if (q.type === 'wordcloud') d.state = { words: shown && st.results ? (st.results.words || []).slice(0, 40) : [], mine: [] }; // wie auf den Handys
      if (q.type === 'estimate') d.state = { correct: st.phase === 'closed' ? q.correct : null, bins: st.phase === 'closed' && st.results ? st.results.bins : null, locked: true,
        team: live ? live.median : cq && cq.res ? cq.res.median : null };
      d.state.ended = st.phase === 'closed'; // Ende des Raums: Kamerafahrt zum richtigen Tor bzw. über die ganze Skala
      W3.no.replaceChildren(h('b', String(slideNo(st.questions, st.index))), h('span.of', '/ ' + slideCount(st.questions)));
      W3.kind.replaceChildren(h('span', d.label));
      W3.title.replaceChildren(rich('div.w3-q' + cls(lenClass(d.carry ? d.rawTitle : q.title, 70, 140)), (d.carry ? d.rawTitle : q.title) || ' '));
      // Teamspiel: Stand bzw. Ergebnis unter dem Titel
      const cqr = st.coopQ;
      if (cqr && (cqr.live || cqr.res)) {
        const L = cqr.live, R = cqr.res;
        const u = q.unit ? ' ' + q.unit : '', dec = q.decimals || 0;
        W3.title.append(h('div.w3-team' + (R ? (R.ok ? '.ok' : '.bad') : ''), icon('class'), ' ',
          R?.average ? classGain(R) : R ? (q.type === 'estimate'
            ? `‹Kurs-Schätzung› ${R.median == null ? '–' : fmtNum(R.median, dec) + u} · ${R.points ? '+' + R.points + ' für alle' : 'keine Punkte'}`
            : R.ok ? `Geschafft! ${R.hit} von ${R.n} am richtigen Tor · +${R.points} für alle` : `Nicht geschafft – ${R.hit} von ${R.n} am richtigen Tor`)
            : st.classScoring ? `‹Gemeinsam als Kurs› · ${L.answered} von ${L.team} geantwortet` : q.type === 'estimate'
              ? `‹Kurs-Schätzung› (Median): ${L.median == null ? '–' : fmtNum(L.median, dec) + u} · ${L.answered}/${L.team}`
              : `Mehrheit nötig: ${Math.floor(L.team / 2) + 1} von ${L.team} · ${L.answered} gewählt`));
      }
    }
    W3.no.hidden = W3.kind.hidden = !W3.title.firstChild;
    W3.teamsOv.hidden = !(st.teams && st.index < 0);
    if (st.teams && st.index < 0) W3.teamsOv.replaceChildren(...[...st.teams].sort((a, b) => a.i - b.i).map((t) => h('span.lt-chip', { style: { '--c': TEAMS[t.i].color } }, `${TEAMS[t.i].icon} ${TEAMS[t.i].name} `, h('b', String(t.n)))));
    // Stimmung: offene Frage fokussiert. Keine Lesezeit-Einblendung – der Beamer zeigt einfach die Landschaft
    // (die Lesezeit ist zur Antwortzeit addiert, der Timer oben rechts zeigt die ganze Zeit)
    d.mood = st.index >= 0 && st.phase === 'open' ? 'open' : 'calm';
    d.layout = st.layout; d.stop = st.stop; d.cooperative = !!st.coop;
    if (!st.classScoring && st.coopQ?.res && d.state) d.state.teamOk = st.coopQ.res.ok;
    const votes = st.coopQ?.live;
    d.coopProgress = st.phase === 'closed' ? 1 : votes?.team ? votes.answered / votes.team : 0;
    W3.world.setScene(d);
    W3.world.setEvent(st.wEvent || null);
    if (st.shields) W3.world.setShields(st.shields.key, st.shields.list);
    // nur beim Video-Stopp („Gleich kommt eine Frage“) bleibt der Countdown über der Szene
    const cdLeft = q && q.at != null && st.phase === 'open' && st.startsAt ? st.startsAt - serverTime() : 0;
    root.classList.toggle('w3cd', cdLeft > 50);
    clearTimeout(W3.cdT);
    if (cdLeft > 50) W3.cdT = setTimeout(() => { if (P.st) renderWorld(P.st); }, cdLeft + 40);
  }

  /** Musik & Effekte passend zum Ablauf */
  function sound(st, prev) {
    const q = st.questions[st.index];
    let m = null;
    if (st.phase !== 'ended' && !st.leaderboard && st.mode !== 'self') { // eigenes Tempo: Stillarbeit, keine Musik
      if (st.index < 0) m = 'lobby';
      else if (isScored(q) && !q.during && st.phase === 'open') m = 'quiz';
    }
    audio.scene(m, st.mode==='self' ? {...st,world:false} : st, st.index+'/'+q?.id+'/'+!!st.secondChance);
    if (st.secondChance && !prev?.secondChance) audio.sfx('chance');
    if (!prev) return;
    const pq = prev.questions[prev.index];
    if (st.index < 0 && st.participants.length > prev.participants.length) audio.sfx('pop');
    const sameQ = q && pq && q.id === pq.id && st.index === prev.index;
    if (isScored(q) && st.phase === 'closed' && !st.leaderboard && sameQ && (prev.phase === 'open' || prev.phase === 'held')) setTimeout(() => audio.sfx('reveal'), holdsReveal(q) ? REVEAL_HOLD : 0); // Ton zur Lösung
    if (st.leaderboard && !prev.leaderboard) audio.sfx('fanfare');
    // Podest: die Siegerehrung spielt ihre Töne selbst (podiumShow)
    if (st.phase === 'ended' && prev.phase !== 'ended' && !isCeremony(st) && !stage.querySelector('.pod-board')) audio.sfx(st.hasQuiz ? 'fanfare' : 'outro'); // 3D: die Siegerehrung spielt ihre Fanfare selbst
  }

  let connT = 0, connBanner = null, connT401 = false;
  if (deck) {
    cleanup.push(() => {
      ctl.destroy();
      if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    });
    return ctl('goto', { index: 0 });
  }
  const stream = liveStream(`/api/sessions/${code}/stream`, (st) => {
    if (st.arcadeFrame) return arena.frame(st);
    if (st.w || st.w2) { W3.players = worldMerge(W3.players, st); if (W3.world) W3.world.setPlayers(W3.players); return; }
    if (st.react) { if (P.st && P.st.index < 0 && P.st.phase === 'lobby') floatReactions(stage, st.react, audio, S.countEl); return; }
    syncClock(st.now);
    P.prev = P.st;
    P.st = st;
    if (window.LocalWork && st.phase === 'ended') { LocalWork.ended(code); stream.close(); }
    if (navMoved(P.prev, st)) P.pend = 0; // Antwort des Servers auf Vor/Zurück ist da
    if (P.nav === st.index) P.nav = null;
    render();
  }, (s) => {
    // Verbindung weg: sichtbar machen (sonst stehen veraltete Ergebnisse da, als käme nichts mehr an)
    // (der Browser versucht es alle 2 s erneut – jeder Fehlversuch meldet wieder „offline“, der Timer läuft weiter)
    if (s === 'online') { clearTimeout(connT); connT = 0; if (connBanner) { connBanner.remove(); connBanner = null; } return; }
    if (!connT && !connBanner) connT = setTimeout(() => { connT = 0; if (!connBanner) { connBanner = h('div.conn-banner', h('span.spinner'), 'Verbindung unterbrochen – verbinde neu …'); document.body.append(connBanner); } }, 3000);
    api('/api/sessions').then((l) => { if (!l.some((x) => x.code === code) && (!P.st || P.st.phase !== 'ended')) { toast('Sitzung nicht mehr vorhanden', 'error'); stream.close(); go(homeHash()); } }).catch((e) => {
      if (e.status === 401 && !connT401) { connT401 = true; toast('Du bist abgemeldet – bitte neu anmelden, die Sitzung läuft weiter.', 'error'); }
    });
  }, 2);
  cleanup.push(() => { stream.close(); clearTimeout(connT); if (connBanner) connBanner.remove(); if (document.fullscreenElement) document.exitFullscreen().catch(() => {}); });
}

// ===================================================== Referentenansicht / Fernbedienung (auch fürs Handy)
async function remote(code, key) {
  const P = { st: null, nav: null, navAt: 0 };
  const ctl = makeCtl(code, key);
  const nav = makeNav(P, ctl);
  const clock = h('span.rm-clock', '0:00');
  const nowStage = h('div.stage');
  const S = createStageController(nowStage, { ctl, live: false, joinUrl: QZ.link(`/${code}`), host: QZ.host, code });
  const nextBox = h('div.rm-next');
  const notes = h('div.rm-notes');
  const stats = h('div.rm-stats');
  const qaBox = h('div');
  const titleEl = h('b', '');
  const nextBtn = h('button.btn.primary', { onclick: () => nav.next() }, 'Weiter ', icon('next'));
  const prevBtn = h('button.btn', { onclick: () => nav.prev() }, icon('prev'));
  const extra = h('div.rm-extra');
  view(h('div.remote',
    h('header.rm-top', h('div', titleEl, ' · ', formatCode(code)), clock, key ? null : h('a.btn', { href: '#/present/' + code, title: 'Beamer-Ansicht auf diesem Gerät' }, icon('monitor'))),
    h('div.rm-body',
      h('div.rm-now', h('div.rm-label', 'Jetzt'), h('div.pv-frame', nowStage), stats, h('div.rm-label', icon('notes'), ' Notizen'), notes),
      h('div', { style: { display: 'grid', gap: '14px', alignContent: 'start' } }, nextBox, qaBox)),
    h('div.rm-ctrl', prevBtn, nextBtn, extra)));
  lockZoom(true); cleanup.push(() => lockZoom(false));
  onKey((e) => {
    if (P.st?.teamPace || $('.modal-bg') || isTyping(e)) return;
    if (e.target.closest?.('.mg-break') && [' ', 'Enter'].includes(e.key)) return;
    const mini = P.st && miniKey(P.st, e.key);
    if (mini) { e.preventDefault(); return ctl('miniPick', { qid: P.st.questions[P.st.index].id, game: mini }); }
    if (['ArrowRight', 'PageDown', ' ', 'Enter'].includes(e.key)) { e.preventDefault(); nav.next(); }
    else if (['ArrowLeft', 'PageUp', 'Backspace'].includes(e.key)) { e.preventDefault(); nav.prev(); }
  });
  const tick = setInterval(() => {
    if (!P.st || !P.st.startedAt) return;
    const s = Math.max(0, Math.floor((serverTime() - P.st.startedAt) / 1000));
    clock.textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  }, 1000);
  cleanup.push(() => clearInterval(tick));
  let nextKey = '';
  function render(st) {
    titleEl.textContent = (st.name ? st.name + ' · ' : '') + plain(st.title); // Name der Sitzung (z. B. „Klasse 5e“) nur in der Host-Leiste
    S.render(st);
    const q = st.questions[st.index];
    notes.textContent = q && q.notes ? q.notes : 'Keine Notizen';
    notes.classList.toggle('empty', !(q && q.notes));
    const ni = st.mode === 'self' ? st.index + 1 : afterTasks(st.questions, st.index); // Fragen zur Folie kommen per „Aufgabe stellen“
    const nq = st.questions[ni];
    const nk = nq ? nq.id + ':' + ni : 'end';
    if (nk !== nextKey) {
      nextKey = nk;
      nextBox.replaceChildren(h('div.rm-label', 'Als Nächstes'), nq ? h('div.pv-frame', miniStage(nq, { theme: st.theme, design: st.design, results: emptyResults(nq), sections: sectionList(st.outline, st.questions) })) : h('div.pv-notes', 'Ende'));
    }
    const ans = st.results ? st.results.answered : 0;
    stats.replaceChildren(
      h('span.pill', icon('people'), ` ${st.participants.length}`),
      st.mode === 'self' && st.progress && st.phase !== 'ended' ? h('span.pill', icon('pace'), ` ${st.progress.done} fertig`) : null,
      q && q.type !== 'content' ? h('span.pill', icon('ballot'), ` ${ans}`) : null,
      ...st.tasks.filter((t) => t.asked).map((t) => h('span.pill' + (t.open ? '.on' : ''), h('b', `${st.tasks.indexOf(t) + 1}.`), ' ', t.open ? icon('ballot') : icon('check'), ` ${t.answered}/${st.participants.length}`)),
      h('span.pill', st.index >= 0 ? `${slideNo(st.questions, st.index)} / ${slideCount(st.questions)}` : 'Lobby'));
    const drawQa = (st) => qaLeave(qaBox, st, () => drawQa(qaBox._st)) || qaBox.replaceChildren(...(st.qaEnabled ? [h('div.rm-label', qaIcon(), ` Fragen ‹aus dem Kurs› (${st.qa.length})`), h('div.qa-list', [...st.qa].reverse().slice(0, 20).map((x) => qaRow(x, st, ctl))), ...[qaMutedBox(st, ctl)].filter(Boolean)] : []));
    qaBox._st = st; drawQa(st);
    const next = st.arcade ? st.arcade.done ? arcadeNext(st.arcade) : st.arcade.wait ? ['Spiel starten ', icon('play')] : 'Minispiel läuft' : st.phase === 'ended' ? 'Beendet' : nextLabel(st);
    nextBtn.replaceChildren(...(Array.isArray(next) ? next : [next]));
    nextBtn.disabled = st.phase === 'ended' || !!st.miniPoll || !!(st.arcade && !st.arcade.done && !st.arcade.wait);
    prevBtn.disabled = !!st.arcade || st.phase === 'ended' || (st.index < 0 && !st.leaderboard && !st.launchAt);
    prevBtn.replaceChildren(...(st.launchAt ? [icon('close'), ' Abbrechen'] : [icon('prev')]));
    const canToggle = q && st.phase !== 'ended' && !st.leaderboard && q.type !== 'content' && (!isScored(q) || q.during);
    const onSlide = q && q.type === 'content' && st.phase !== 'ended' && !st.leaderboard && st.mode !== 'self';
    // Aufgaben zur Folie: einzeln stellen (1., 2., …), groß zeigen bzw. beenden
    const taskBtns = !onSlide ? [] : st.tasks.map((t, i) => t.open
      ? h('button.btn.on', { title: `Aufgabe ${i + 1} beenden`, onclick: () => ctl('closeTask', { id: t.id }) }, icon('stop'), ` ${i + 1}. beenden`)
      : t.asked ? h('button.btn' + (st.taskBig === t.id ? '.primary' : ''), { title: st.taskBig === t.id ? 'Zurück zur Folie' : `Ergebnis ${i + 1} groß zeigen`, onclick: () => ctl('taskBig', { id: st.taskBig === t.id ? null : t.id }) }, icon(st.taskBig === t.id ? 'eyeOff' : 'eye'), ` ${i + 1}.`)
        : h('button.btn', { title: `Aufgabe stellen: ${plain(t.title || '')}`, onclick: () => ctl('ask', { id: t.id }) }, icon('play'), ` ${i + 1}. stellen`));
    extra.replaceChildren(
      ...taskBtns,
      canTimer(st, q) ? h('button.btn' + (st.deadline ? '.on' : ''), { onclick: () => ctl('timer', { sec: st.deadline ? 0 : 30 }) }, icon('timer'), st.deadline ? ' Stopp' : ' 30 s') : null,
      eventButton(st, ctl, () => P.st && render(P.st)),
      st.mode === 'self' && isScored(q) && st.phase !== 'ended' ? h('button.btn', { onclick: () => ctl('reveal') }, ...(st.phase === 'closed' ? [icon('eyeOff'), ' Lösung'] : [icon('check'), ' Auflösen'])) : null,
      canToggle && st.mode !== 'self' ? h('button.btn', { onclick: () => ctl(st.phase === 'open' ? 'close' : 'open') }, ...(st.phase === 'open' ? [icon('lock'), ' Schließen'] : [icon('unlock'), ' Öffnen'])) : null,
      q && q.type !== 'content' && st.phase !== 'ended' ? h('button.btn', { onclick: () => ctl('results') }, ...(st.showResults ? [icon('eyeOff'), ' Verbergen'] : [icon('eye'), ' Zeigen'])) : null,
      st.hasQuiz && st.phase !== 'ended' ? h('button.btn' + (st.leaderboard ? '.primary' : ''), { onclick: () => ctl('leaderboard') }, icon('trophy')) : null,
      st.phase !== 'ended' ? h('button.btn.danger', { onclick: async () => { if (await confirmBox('Sitzung für alle beenden?', 'Beenden')) ctl('end'); } }, 'Beenden') : key ? null : h('button.btn', { onclick: () => go(homeHash()) }, 'Zur Übersicht'));
  }
  const stream = liveStream(`/api/sessions/${code}/stream${key ? '?key=' + encodeURIComponent(key) : ''}`, (st) => {
    if (st.react || st.w || st.w2 || st.arcadeFrame) return;
    syncClock(st.now);
    P.prev = P.st;
    P.st = st;
    if (navMoved(P.prev, st)) P.pend = 0; // Antwort des Servers auf Vor/Zurück ist da
    if (P.nav === st.index) P.nav = null;
    if (st.teamPace) return renderPace(st, document.querySelector('.remote'), ctl, code);
    if (usesMath(st.questions)) loadKatex();
    render(st);
  }, null, 0);
  cleanup.push(() => stream.close());
}

// ===================================================== Router
// ===================================================== Konto & Verwaltung
/** Konto löschen (unter „Mein Konto“): Kann der Server E-Mails senden, gibt ein Code das Löschen frei, sonst reicht die Bestätigung */
function deleteOwnAccount(done) {
  modal(close => {
    const code = h('input.input', { inputmode: 'numeric', autocomplete: 'one-time-code', maxlength: 7, placeholder: '123 456' });
    const sentTo = h('p', { role: 'status' });
    const codeBox = h('div', { hidden: true }, sentTo, h('label.field', h('span', 'Code aus der E-Mail'), code),
      h('button.btn.small.ghost', { type: 'button', onclick: () => run(request) }, 'Neuen Code senden'));
    const error = h('p.error-msg', { role: 'alert' });
    const ok = h('button.btn.danger', { type: 'submit', disabled: true }, 'Weiter');
    let step = 'ask'; // ask = Code anfordern, confirm = ohne E-Mail bestätigen, code = Code eingeben
    function to(next) { step = next; codeBox.hidden = step !== 'code'; ok.textContent = step === 'ask' ? 'Code per E-Mail senden' : 'Endgültig löschen'; }
    async function request() {
      const r = await api('/api/me/delete-code', { body: {} });
      if (!r.code) return to('confirm');
      sentTo.replaceChildren('Wir haben einen Code an ', h('b', r.to), ' gesendet. Er gilt 15 Minuten.');
      code.value = '';
      to('code');
      code.focus();
    }
    async function remove() {
      const digits = code.value.replace(/\D/g, '');
      if (step === 'code' && digits.length !== 6) { error.textContent = 'Der Code hat 6 Ziffern.'; code.focus(); return; }
      await api('/api/me', { method: 'DELETE', body: { confirm: user.id, ...(step === 'code' ? { code: digits } : {}) } });
      close(); done?.();
      user = null; dashCache = null;
      authView('login', 'Dein Konto wurde gelöscht.');
    }
    async function run(fn) {
      if (ok.disabled) return;
      ok.disabled = true;
      error.textContent = '';
      try { await fn(); } catch (e) {
        error.textContent = e.status === 404 ? 'Der Server kennt diesen Weg noch nicht. Bitte wende dich an die Administration.' : e.message;
        if (e.status === 410) to('ask');
      }
      ok.disabled = false;
    }
    api('/api/me/2fa').then(r => to(r.mail ? 'ask' : 'confirm'), () => to('ask')).then(() => { ok.disabled = false; });
    return [h('h2', 'Mein Konto löschen?'),
      h('form', { novalidate: true, onsubmit: e => { e.preventDefault(); run(step === 'ask' ? request : remove); } },
        h('p', 'Dein Konto bei ', QZ.host, ', deine Präsentationen, Ergebnisse und lokalen Entwürfe werden unwiderruflich gelöscht.'),
        codeBox, error,
        h('div.row-between', h('button.btn', { type: 'button', onclick: close }, 'Abbrechen'), ok))];
  });
}
// Nur eine ausdrückliche Auswahl meldet ab. Escape, Zurück und ein Tipp neben
// den Dialog lassen sowohl die Anmeldung als auch den lokalen Bestand bestehen.
function logoutChoice(appAccount, pending) {
  return new Promise(resolve => {
    modal(close => {
      const choose = value => { resolve(value); close(); };
      return [
        h('h2', 'Abmelden'),
        h('p', h('b', user.name), ' · ', QZ.host),
        h('p', appAccount ? 'Was soll mit den lokalen Präsentationen dieses Kontos passieren?'
          : 'Was soll mit allen Präsentationen unter „Auf dem Gerät“ in diesem Browser passieren?'),
        h('p.muted', 'Wenn du sie behältst, können andere Personen auf diesem Gerät sie öffnen. Auf einem geteilten Gerät empfehlen wir, sie zu löschen.'),
        pending ? h('p', { role: 'alert', 'data-tour': 'out.pending' }, h('b', 'Nur lokal gespeichert: ' + pending + ' ' + (pending === 1 ? 'Fassung' : 'Fassungen') + '. '), 'Beim Löschen gehen diese Änderungen verloren.') : null,
        h('p.muted', 'Auf dem Server bleibt alles erhalten.' + (appAccount ? ' Unabhängige Gerätekopien bleiben sichtbar.' : ' Die Löschoption betrifft auch lokale Präsentationen anderer Personen in diesem Browser.')),
        h('div', { style: { display: 'grid', gap: '10px', marginTop: '18px' } },
          h('button.btn.primary.block', { type: 'button', 'data-tour': 'out.keep', onclick: () => choose('keep') }, icon('tablet'), 'Abmelden und behalten'),
          h('button.btn.danger.block', { type: 'button', 'data-tour': 'out.delete', onclick: () => choose('delete') }, icon('trash'), 'Abmelden und löschen'),
          h('button.btn.ghost.block', { type: 'button', onclick: close }, 'Abbrechen'))
      ];
    }, { tour: 'logout', small: true, onClose: () => resolve(null) });
  });
}
let signingOut = false;
async function signOut(closeParent, deleteOnly = false) {
  if (!user || signingOut) return;
  signingOut = true;
  const id = user.id;
  try {
    const appAccount = !!window.lessonStore?.enabled();
    const browserData = !window.lessonStore && await Promise.all(['decks', 'dirs', 'images']
      .map(name => LocalStore.db(name, s => s.count()))).then(counts => counts.some(Boolean), () => false);
    const pending = appAccount ? await lessonStore.pendingCount() : 0;
    let choice = deleteOnly ? 'delete' : 'keep';
    if (!deleteOnly && (appAccount || browserData)) choice = await logoutChoice(appAccount, pending);
    if (!choice || user?.id !== id) return;
    const erase = choice === 'delete';
    if (erase && (deleteOnly || pending || browserData)) {
      const question = appAccount
        ? 'Lokale Präsentationen dieses Kontos samt Bildern und Anhängen endgültig löschen? Nicht übertragene Änderungen gehen verloren. Auf dem Server bleibt alles erhalten.'
        : 'Alle Präsentationen, Ordner und Anhänge unter „Auf dem Gerät“ in diesem Browser endgültig löschen? Auch nicht übertragene Änderungen gehen verloren.';
      if (!await confirmBox(question, 'Abmelden und löschen') || user?.id !== id) return;
    }
    let note = '';
    if (erase && appAccount) {
      await lessonStore.clearLocal(id);
      note = 'Lokale Daten dieses Kontos gelöscht. Andere Gerätekopien findest du unter „Auf dem Gerät“.';
    } else {
      await api('/api/logout', { body: {} });
      if (erase && browserData) {
        try {
          await LocalStore.clear();
          store.del('quize:sent');
          note = 'Lokale Präsentationen aus diesem Browser gelöscht.';
        } catch { note = 'Abgemeldet. Lokale Daten konnten nicht gelöscht werden. Bitte unter „Auf dem Gerät“ erneut versuchen.'; }
      }
    }
    user = null;
    dashCache = null;
    closeParent?.();
    authView('login', note);
  } catch (e) { toast(e.message, 'error'); }
  finally { signingOut = false; }
}
/** Farbige Kopfzeile der Übersicht (online Gold, lokal Bordeaux mit Weiß) und des Editors (Farbe der Präsentation) oder grau – pro Gerät gespeichert */
function applyBar() { document.documentElement.dataset.bar = store.get('ms:bar') === 'gray' ? 'gray' : 'color'; }
applyBar();
/** Menüzeile mit Schalter dafür (Konto-Menü und Menü „Lokal“) */
const barSwitch = () => h('label.menu-switch', h('span.mr-ic', { 'aria-hidden': 'true' }, icon('palette')), h('b', 'Farbige Kopfzeile'),
  switchEl(store.get('ms:bar') !== 'gray', (on) => { store.set('ms:bar', on ? 'color' : 'gray'); applyBar(); }));
/** Menüzeile mit Schalter für Hell und Dunkel (Konto-Menü und Menü „Lokal“) */
const themeSwitch = () => h('label.menu-switch', h('span.mr-ic', { 'aria-hidden': 'true', 'data-tone': 'gold' }, icon('moon')), h('b', 'Dunkle Darstellung'),
  switchEl(isDark(), (on) => { store.set('ms:theme', on ? 'dark' : 'light'); applyTheme(); appNotify('look', { dark: on }); }));
/** Menüeintrag „Sprache“ (Konto-Menü und lokaler Modus): öffnet die Auswahl am selben Knopf */
const langItem = (btn) => (Lang.list.length > 1 ? [{ ic: icon('globe'), label: 'Sprache', hint: Lang.name(Lang.now), tone: 'teal', fn: () => menuAt(btn, Lang.list.map((l) => [icon(l === Lang.now ? 'check' : 'globe'), Lang.name(l), () => Lang.set(l)])) }] : []);
/** Schmale Kopfzeile: Das „?“ ist dort ausgeblendet (style.css) und steht als Eintrag im Menü ganz rechts (Konto oder „Lokal“) */
function helpItem(btn) {
  const help = $('.t-top .right > .tour-help');
  if (!help || help.hidden || help.checkVisibility()) return [];
  return [{ ic: h('span.mr-q', '?'), label: 'Tutorial starten', hint: 'Diese Ansicht erklären', tone: 'gold', fn: () => { btn.focus({ preventScroll: true }); help.click(); } }]; // Fokus: Dorthin kehrt die Tour am Ende zurück
}
function accountMenu(btn) {
  menuAt(btn, [
    h('div.menu-head', h('b', user.name), h('small', [user.email, user.admin && 'Admin'].filter(Boolean).join(' · ') || null),
      // Nur in der App: Im Browser steht der Server schon in der Adresszeile
      window.lessonStore ? lessonStore.info() : IN_APP ? h('small.menu-server', 'Server · ' + QZ.host) : null),
    { ic: icon('qr'), label: 'Sitzung beitreten', hint: 'Mit Code oder QR-Code', tone: 'brand', fn: () => joinSession(btn) },
    ...helpItem(btn),
    ...(window.lessonStore?.refresh() ? [{ ic: icon('refresh-cw'), label: 'Abgleichen', hint: 'Mit dem Server', tone: 'teal', fn: lessonStore.refresh() }] : []),
    { ic: icon('person'), label: 'Mein Konto', hint: 'Profil, Passwort und Geräte', tone: 'blue', fn: accountDialog },
    ...langItem(btn),
    ...(canConnectAI() ? [{ ic: icon('plug'), label: 'KI verbinden', hint: 'Claude, ChatGPT, Gemini oder andere', tone: 'ai', fn: connectDialog }] : []),
    themeSwitch(),
    barSwitch(),
    ...(user.admin ? [{ ic: icon('settings'), label: 'Verwaltung', hint: 'Konten, Server und Sicherheit', tone: 'pink', fn: () => go('#/admin') }] : []),
    ...(!user.admin && (user.orgs || []).some((o) => o.lead) ? [{ ic: icon('groups'), label: (user.orgs || []).filter((o) => o.lead).length > 1 ? 'Meine Organisationen' : 'Meine Organisation', hint: 'Mitglieder verwalten', tone: 'pink', fn: () => go('#/org') }] : []),
    null,
    ...(window.lessonStore ? [{ ic: icon('home'), label: 'Zur App-Startseite', tone: 'gray', fn: () => appNotify('close') }] : []),
    ...(window.lessonStore?.enabled() ? [{ ic: icon('trash'), label: 'Lokale Daten löschen', tone: 'red', fn: () => signOut(null, true) }] : []),
    { ic: icon('log-out'), label: 'Abmelden', tone: 'red', fn: () => signOut() },
  ]);
}
/** Vorname für die Begrüßung (ältere Konten: erstes Wort des Namens) */
const firstName = (u) => u.firstName || String(u.name || '').trim().split(/\s+/)[0] || '';
/**
 * Zweite E-Mail-Adresse eintragen oder ändern (für Admins Pflicht): mit Passwort; läuft der E-Mail-Versand,
 * kommt ein Code an die neue Adresse. Über sie geht „Passwort vergessen?“, falls die Anmelde-E-Mail nicht mehr erreichbar ist.
 */
let recoveryOpen = false;
function recoveryDialog({ required = false, onDone } = {}) {
  if (recoveryOpen) return;
  recoveryOpen = true;
  modal((close) => {
    const err = h('div.error-msg', { role: 'alert' });
    const body = h('div');
    const acts = (...btns) => h('div.row-between', { style: { justifyContent: 'flex-end', gap: '8px', flexWrap: 'wrap' } },
      required ? h('button.btn.ghost', { type: 'button', onclick: () => signOut(close) }, 'Abmelden')
        : h('button.btn', { type: 'button', onclick: close }, 'Abbrechen'), ...btns);
    const done = (r) => {
      Object.assign(user, r);
      close();
      toast(r.recoveryOk ? `Zweite E-Mail-Adresse bestätigt: ${r.recoveryEmail}` : `Zweite E-Mail-Adresse gespeichert: ${r.recoveryEmail} (bestätigen, sobald der E-Mail-Versand läuft)`, 'ok');
      if (onDone) onDone();
    };
    function step1() {
      err.textContent = '';
      const form = h('form', { novalidate: true },
        h('label.field', { 'data-tour': 'rec.mail' }, h('span', 'Zweite E-Mail-Adresse'), h('input', { name: 'email', type: 'email', value: user.recoveryEmail || '', placeholder: 'z. B. vorname@privat.de', autocomplete: 'email', maxlength: 120, spellcheck: false, required: true })),
        h('label.field', { 'data-tour': 'rec.pass' }, h('span', 'Dein Passwort (zur Sicherheit)'), h('input', { name: 'current', type: 'password', autocomplete: 'current-password', required: true })),
        err, acts(h('button.btn.primary', { type: 'submit' }, 'Weiter')));
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        err.textContent = '';
        const email = form.email.value.trim();
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { err.textContent = 'Bitte eine gültige E-Mail-Adresse angeben.'; return; }
        if (email.toLowerCase() === String(user.email).toLowerCase()) { err.textContent = 'Bitte eine andere Adresse als deine Anmelde-E-Mail angeben – sonst hilft sie im Notfall nicht.'; return; }
        if (!form.current.value) { err.textContent = 'Bitte dein Passwort eingeben.'; return; }
        const btn = form.querySelector('button[type=submit]');
        btn.disabled = true;
        try {
          const r = await api('/api/me/recovery', { body: { email, current: form.current.value } });
          if (r.code) step2(r.to); else done(r);
        } catch (er) { err.textContent = er.message; btn.disabled = false; }
      });
      body.replaceChildren(form);
      setTimeout(() => (form.email.value ? form.current : form.email).focus(), 40);
    }
    function step2(to) {
      err.textContent = '';
      const form = h('form', { novalidate: true },
        h('p', 'Wir haben einen 6-stelligen Code an ', h('b', to), ' geschickt (15 Minuten gültig, auch im Spam-Ordner nachsehen).'),
        h('label.field', { 'data-tour': 'rec.code' }, h('span', 'Code'), h('input', { name: 'code', inputmode: 'numeric', autocomplete: 'one-time-code', maxlength: 7, required: true, class: 'code-input', placeholder: '123456' })),
        err,
        h('div.auth-links', h('button.inline-link', { type: 'button', onclick: step1 }, icon('arrowLeft'), ' Andere Adresse oder Code neu senden')),
        acts(h('button.btn.primary', { type: 'submit' }, 'Bestätigen')));
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        try { done(await api('/api/me/recovery/confirm', { body: { code: form.code.value } })); }
        catch (er) { err.textContent = er.message; if (er.status === 410) setTimeout(step1, 1500); }
      });
      body.replaceChildren(form);
      setTimeout(() => form.code.focus(), 40);
    }
    step1();
    return [
      h('h2', icon('life-buoy'), ' Zweite E-Mail-Adresse'),
      h('p.muted', { style: { margin: '0 0 14px' } }, required
        ? 'Als Admin brauchst du eine zweite E-Mail-Adresse – am besten eine private, die nicht von der ‹Schule› verwaltet wird. Kommst du an deine Anmelde-E-Mail nicht mehr heran, setzt du darüber dein Passwort zurück („Passwort vergessen?“ auf der Anmeldeseite).'
        : 'Kommst du an deine Anmelde-E-Mail nicht mehr heran, setzt du über diese Adresse dein Passwort zurück („Passwort vergessen?“ auf der Anmeldeseite). Am besten eine private Adresse.'),
      body,
    ];
  }, { tour: 'recovery', small: true, x: true, onClose: () => { recoveryOpen = false; } });
}
/** Nutzungsbedingungen: Konten von früher (oder bei neuem Wortlaut) stimmen einmal zu, danach geht es mit onDone weiter. Ohne Netz erst beim nächsten Mal. */
let termsOpen = false;
function termsDialog(onDone) {
  if (termsOpen || !user || !user.termsMissing || window.lessonStore?.offline()) return;
  termsOpen = true;
  modal((close) => {
    const err = h('div.error-msg', { role: 'alert' });
    const ok = h('button.btn.primary', { type: 'button', 'data-tour': 'terms.ok', onclick: async () => {
      ok.disabled = true; err.textContent = '';
      try { await api('/api/me/terms', { body: { v: user.termsMissing } }); user.termsMissing = 0; close(); if (onDone) onDone(); }
      catch (e) { err.textContent = e.message; ok.disabled = false; }
    } }, 'Akzeptieren');
    return [h('h2', icon('balance'), ' Nutzungsbedingungen'),
      h('p', 'Für QuizE gelten jetzt Nutzungsbedingungen. Sie regeln zum Beispiel, wer für Bilder und andere Inhalte verantwortlich ist. Bitte lies sie und stimme einmal zu, dann geht es weiter.'),
      h('p', h('a.btn', { href: QZ.url('/nutzungsbedingungen'), target: '_blank', rel: 'noopener', 'data-tour': 'terms.read' }, 'Nutzungsbedingungen lesen ', icon('arrow-up-right'))),
      h('p.muted', 'Möchtest du nicht zustimmen, melde dich ab und wende dich an die Admins. Deine Präsentationen bleiben gespeichert.'),
      err, h('div.row-between', { style: { justifyContent: 'flex-end', gap: '8px', flexWrap: 'wrap' } },
        h('button.btn.ghost', { type: 'button', onclick: () => signOut(close) }, 'Abmelden'), ok)];
  }, { tour: 'terms', small: true, onClose: () => { termsOpen = false; setTimeout(() => Splash.then(() => termsDialog(onDone)), 300); } });
}
/** Was nach dem Öffnen Pflicht ist, nacheinander: Nutzungsbedingungen (nicht mitten in einer laufenden Sitzung), für Admins zweite E-Mail und Meldeadresse */
function duties(live) {
  if (!user) return;
  if (user.termsMissing && !live && !window.lessonStore?.offline()) return termsDialog(() => duties(live));
  if (user.admin && !user.recoveryEmail) return recoveryDialog({ required: true, onDone: reportDialog });
  reportDialog();
}
/** Meldeadresse für Verstöße: Pflicht für die Plattform. Solange sie fehlt, fragt QuizE jede Admin danach, Schließen hilft nicht. */
let reportOpen = false;
function reportDialog() {
  if (reportOpen || !user || !user.admin || !user.reportMissing) return;
  reportOpen = true;
  modal((close) => {
    const err = h('div.error-msg', { role: 'alert' });
    const btn = h('button.btn.primary', { type: 'submit', 'data-tour': 'rep.save' }, 'Speichern');
    const form = h('form', { novalidate: true },
      h('label.field', { 'data-tour': 'rep.mail' }, h('span', 'Meldeadresse für Verstöße'), h('input', { name: 'mail', type: 'email', placeholder: 'z. B. meldung@beispiel.de', autocomplete: 'off', maxlength: 120, spellcheck: false, required: true })),
      err, h('div.row-between', { style: { justifyContent: 'flex-end', gap: '8px', flexWrap: 'wrap' } },
        h('button.btn.ghost', { type: 'button', onclick: () => signOut(close) }, 'Abmelden'), btn));
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      btn.disabled = true; err.textContent = '';
      try {
        await api('/api/admin/legal', { method: 'PUT', body: { reportEmail: form.mail.value.trim() } });
        user.reportMissing = false; close(); toast('Meldeadresse gespeichert.', 'ok');
        if (/^#\/admin/.test(location.hash)) route(); // Formular unter „Rechtliches“ zeigt sie gleich
      } catch (er) { err.textContent = er.message; btn.disabled = false; }
    });
    return [h('h2', icon('flag'), ' Meldeadresse für Verstöße'),
      h('p.muted', { style: { margin: '0 0 14px' } }, 'Hierhin können sich alle wenden, deren Rechte ein Inhalt verletzt, zum Beispiel wegen eines Bildes. Die Adresse steht öffentlich in den Nutzungsbedingungen und im Impressum von QuizE. Nimm am besten ein Postfach, das mehrere Admins regelmäßig lesen. Ändern kannst du sie unter Verwaltung → Rechtliches.'), form];
  }, { tour: 'report', small: true, onClose: () => { reportOpen = false; setTimeout(() => Splash.then(reportDialog), 300); } });
}
/** Eigenes Profil (Vor-/Nachname, E-Mail), Passwort und gemerkte Geräte */
function accountDialog() {
  modal((close) => {
    // Profil: Namen jederzeit, E-Mail nur mit Passwort
    const perr = h('div.error-msg', { role: 'alert' });
    const pf = (label, name, attrs) => h('label.field', h('span', label), h('input', { name, ...attrs }));
    const pwBox = h('div', { hidden: true }, pf('Passwort (zum Ändern der E-Mail)', 'current', { type: 'password', autocomplete: 'current-password' }));
    // So erscheint man selbst in 2D-Sitzungen: kompakt in einer Zeile, Figur und Farbe klappen beim Klick auf das Bild auf
    const lookBtn = h('button.look-btn', { type: 'button', title: 'Avatar und Farbe wählen', 'aria-label': 'Avatar und Farbe wählen', 'aria-expanded': 'false', 'aria-controls': 'look-pick', onclick: () => {
      const open = look.el.hidden; look.el.hidden = !open; lookBtn.setAttribute('aria-expanded', String(open));
    } });
    const look = avatarChooser(isEmojiAva(user.play?.avatar) ? user.play.avatar : nameAvatar(user.name), null, true, (a) => lookBtn.replaceChildren(avatarPic(a, '.avatar'), h('i', { 'aria-hidden': 'true' }, icon('edit'))));
    Object.assign(look.el, { id: 'look-pick', hidden: true });
    const look0 = JSON.stringify(look.value);
    const profile = h('form.profile-form', { novalidate: true },
      h('div.look', { 'data-tour': 'acc.look' },
        h('div.look-row', lookBtn, pf('Spitzname (freiwillig)', 'nick', { value: user.play?.nick || '', autocomplete: 'off', maxlength: 20, placeholder: 'Für deine Teilnahme an 2D-Sitzungen' })),
        look.el),
      h('div.name-row',
        pf('Vorname', 'firstName', { value: firstName(user), autocomplete: 'given-name', required: true, maxlength: 40 }),
        pf('Nachname', 'lastName', { value: user.lastName != null ? user.lastName : String(user.name || '').trim().split(/\s+/).slice(1).join(' '), autocomplete: 'family-name', required: true, maxlength: 40 })),
      pf('E-Mail', 'email', { type: 'email', value: user.email, autocomplete: 'email', required: true, maxlength: 120 }),
      pwBox, perr,
      h('div.row-between', { style: { justifyContent: 'flex-end' } }, h('button.btn.primary', { type: 'submit' }, 'Profil speichern')));
    profile.email.addEventListener('input', () => { pwBox.hidden = profile.email.value.trim().toLowerCase() === user.email; });
    profile.addEventListener('submit', async (e) => {
      e.preventDefault();
      const d = Object.fromEntries(new FormData(profile));
      d.firstName = d.firstName.trim(); d.lastName = d.lastName.trim(); d.email = d.email.trim();
      if (JSON.stringify(look.value) !== look0) d.avatar = look.value; // unverändert: weiter die Figur aus dem Namen
      if (!d.firstName || !d.lastName) { perr.textContent = 'Bitte Vor- und Nachnamen angeben.'; return; }
      const btn = profile.querySelector('button[type=submit]');
      btn.disabled = true;
      try {
        const r = await api('/api/me', { method: 'PUT', body: d });
        Object.assign(user, r);
        perr.textContent = '';
        pwBox.hidden = true; profile.current.value = '';
        headName.textContent = `${user.name} · ${user.email}${user.admin ? ' · Admin' : ''}`;
        document.querySelector('.t-top .acct-btn .avatar')?.replaceWith(avatar(user.name, user.play?.avatar));
        toast('Profil gespeichert.', 'ok');
        if (!location.hash || location.hash === '#/') dashboard(); // Begrüßung und Kopfzeile aktualisieren
      } catch (er) { perr.textContent = er.message; }
      btn.disabled = false;
    });
    const headName = h('p.muted', `${user.name} · ${user.email}${user.admin ? ' · Admin' : ''}`);
    const err = h('div.error-msg', { role: 'alert' });
    const f = (label, name, ac) => h('label.field', h('span', label), h('input', { name, type: 'password', autocomplete: ac, required: true }));
    const form = h('form', { novalidate: true },
      f('Bisheriges Passwort', 'current', 'current-password'),
      f('Neues Passwort (mind. 8 Zeichen)', 'password', 'new-password'),
      f('Neues Passwort wiederholen', 'repeat', 'new-password'),
      err,
      h('div.row-between', { style: { justifyContent: 'flex-end' } },
        h('button.btn.primary', { type: 'submit' }, 'Passwort ändern')));
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const d = Object.fromEntries(new FormData(form));
      if (d.password.length < 8) { err.textContent = 'Das neue Passwort muss mindestens 8 Zeichen haben.'; return; }
      if (d.password !== d.repeat) { err.textContent = 'Die beiden neuen Passwörter sind verschieden.'; return; }
      try {
        await api('/api/password', { body: { current: d.current, password: d.password } });
        close();
        toast('Passwort geändert. Andere Geräte und KI-Verbindungen sind jetzt abgemeldet.', 'ok');
      } catch (er) { err.textContent = er.message; }
    });
    // gemerkte Geräte (365 Tage angemeldet, ohne E-Mail-Code)
    const devBox = h('div.dev-list', h('div.spinner'));
    const ago = (t) => (t ? relTime(t) : '–');
    async function loadDevices() {
      let r;
      try { r = await api('/api/devices'); } catch (er) { devBox.replaceChildren(h('p.error-msg', er.message)); return; }
      devBox.replaceChildren(
        h('p.muted.dev-hint', r.app ? 'Auf neuen Geräten fragt QuizE nach Passwort und einem Code aus deiner Authenticator-App. Gemerkte Geräte bleiben 365 Tage angemeldet.'
          : r.code ? 'Auf neuen Geräten fragt QuizE nach Passwort und einem Code per E-Mail. Gemerkte Geräte bleiben 365 Tage angemeldet.'
          : 'Gemerkte Geräte bleiben 365 Tage angemeldet. Ist der E-Mail-Versand eingerichtet, brauchen neue Geräte zusätzlich einen Code per E-Mail.'),
        r.devices.length ? h('ul.dev-items', ...r.devices.map((d) => h('li.dev-item' + (d.current ? '.cur' : ''),
          h('span.dev-ic', /iPhone|Handy/.test(d.label) ? icon('phone') : /iPad|Tablet/.test(d.label) ? icon('tablet') : icon('laptop')),
          h('div.dev-txt',
            h('b', d.label, d.current ? h('span.dev-badge', 'dieses Gerät') : null, d.out ? h('span.dev-badge.off', 'abgemeldet') : null),
            h('small', `gemerkt ${dayDE(d.createdAt)} · zuletzt ${ago(d.lastUsedAt)} · bis ${dayDE(d.expiresAt)}`)),
          h('button.btn.small', { type: 'button', title: d.current ? 'Dieses Gerät vergessen (du bleibst bis zum Schließen des Browsers angemeldet)' : 'Gerät abmelden und vergessen',
            onclick: async () => { try { await api('/api/devices/' + d.id, { method: 'DELETE' }); toast(d.current ? 'Dieses Gerät wird nicht mehr gemerkt.' : 'Gerät abgemeldet.', 'ok'); loadDevices(); } catch (er) { toast(er.message, 'error'); } } },
          d.current ? 'Vergessen' : 'Abmelden'))))
          : h('p.muted', 'Keine gemerkten Geräte.'),
        h('button.btn.block', { type: 'button', style: { marginTop: '10px' },
          onclick: async () => { try { await api('/api/devices/logout-others', { body: {} }); toast('Alle anderen Geräte sind abgemeldet.', 'ok'); loadDevices(); } catch (er) { toast(er.message, 'error'); } } },
        icon('log-out'), ' Überall sonst abmelden'),
      );
    }
    loadDevices();
    // zweite E-Mail-Adresse (Notfall, für Admins Pflicht)
    const recBox = h('div.rec-box');
    function drawRec() {
      recBox.replaceChildren(
        user.recoveryEmail
          ? h('p.rec-cur', h('b', user.recoveryEmail), h('span.dev-badge' + (user.recoveryOk ? '' : '.off'), user.recoveryOk ? 'bestätigt' : 'noch nicht bestätigt'))
          : h('p' + (user.admin ? '.error-msg' : '.muted'), user.admin ? [icon('warning'), ' Fehlt – für Admins Pflicht.'] : 'Noch keine eingetragen.'),
        h('p.muted.dev-hint', 'Über diese Adresse kannst du dein Passwort zurücksetzen, falls deine Anmelde-E-Mail nicht mehr erreichbar ist.'),
        h('div.adm-acts',
          h('button.btn', { type: 'button', onclick: () => recoveryDialog({ onDone: () => { drawRec(); show(cur); } }) }, user.recoveryEmail ? (user.recoveryOk ? 'Ändern' : 'Bestätigen oder ändern') : 'Eintragen'),
          !user.admin && user.recoveryEmail ? h('button.btn.ghost', { type: 'button', onclick: async () => {
            try { Object.assign(user, await api('/api/me/recovery', { method: 'DELETE' })); drawRec(); toast('Zweite E-Mail-Adresse entfernt.'); } catch (er) { toast(er.message, 'error'); }
          } }, 'Entfernen') : null));
    }
    drawRec();
    // Anmeldecode (zweiter Faktor): E-Mail-Code oder Authenticator-App
    const tfaBox = h('div.tfa-box', h('div.spinner'));
    async function loadTfa() {
      let r;
      try { r = await api('/api/me/2fa'); } catch (er) { tfaBox.replaceChildren(h('p.error-msg', er.message)); return; }
      drawTfa(r);
    }
    function drawTfa(r) {
      const opt = (on, ic, title, text) => h('div.tfa-opt' + (on ? '.on' : ''), h('span.tfa-ic', icon(ic)),
        h('div', h('b', title, on ? h('span.dev-badge', 'aktiv') : null), h('small', text)));
      tfaBox.replaceChildren(
        h('p.muted.dev-hint', 'Auf neuen Geräten fragt QuizE zusätzlich zum Passwort nach einem Code. Gemerkte Geräte brauchen keinen.'),
        opt(!r.app && r.mail, 'mail', 'Code per E-Mail', r.mail ? 'Bei jeder Anmeldung auf einem neuen Gerät kommt ein Code an deine Anmelde-E-Mail.'
          : '‹An deiner Schule› ist der E-Mail-Versand noch nicht eingerichtet – ohne Authenticator-App reicht im Moment das Passwort.'),
        opt(r.app, 'phone', 'Authenticator-App', r.app
          ? `Eingerichtet ${dayDE(r.since)} · noch ${r.backupLeft} von 8 Notfall-Codes übrig.`
          : 'Den Code zeigt eine App auf deinem Handy, z. B. Google Authenticator, Microsoft Authenticator oder 2FAS. Klappt auch ohne E-Mail.'),
        r.app && r.backupLeft <= 2 ? h('p.error-msg', icon('warning'), r.backupLeft ? ` Nur noch ${r.backupLeft} Notfall-Codes – erzeuge neue.` : ' Keine Notfall-Codes mehr – erzeuge neue.') : null,
        h('div.adm-acts',
          r.app ? [
            h('button.btn', { type: 'button', onclick: () => totpDialog({ mode: 'backup', onDone: drawTfa }) }, icon('key-round'), ' Neue Notfall-Codes'),
            h('button.btn.ghost', { type: 'button', onclick: () => totpDialog({ mode: 'off', mail: r.mail, onDone: drawTfa }) }, r.mail ? 'Zurück zum E-Mail-Code' : 'Authenticator-App abschalten'),
          ] : h('button.btn.primary', { type: 'button', onclick: () => totpDialog({ mode: 'setup', onDone: drawTfa }) }, icon('phone'), ' Authenticator-App einrichten')));
    }
    loadTfa();
    // Tabs (wie in der Verwaltung): Profil · Passwort · Anmeldecode · Passkeys · Zweite E-Mail · Geräte – der Dialog bleibt kurz
    const panes = {
      profil: h('div.acc-pane', h('div', { 'data-tour': 'acc.p1' }, profile),
        h('div.acc-delete', { 'data-tour': 'acc.del' }, h('small.muted', 'Entfernt dein Konto mit allen Präsentationen und Ergebnissen.'),
          h('button.btn.small.danger', { type: 'button', onclick: () => deleteOwnAccount(close) }, icon('trash'), ' Mein Konto löschen'))),
      passwort: h('div.acc-pane', { 'data-tour': 'acc.p2' }, form),
      code: h('div.acc-pane', { 'data-tour': 'acc.p5' }, tfaBox),
      passkeys: h('div.acc-pane', { 'data-tour': 'acc.p6' }, Passkey.pane()),
      notfall: h('div.acc-pane', { 'data-tour': 'acc.p3' }, recBox),
      geraete: h('div.acc-pane', { 'data-tour': 'acc.p4' }, devBox),
    };
    const tabs = [['profil', 'person', 'Profil', 'acc.t1'], ['passwort', 'key-round', 'Passwort', 'acc.t2'], ['code', 'lock-keyhole', 'Anmeldecode', 'acc.t5'], ['passkeys', 'fingerprint', 'Passkeys', 'acc.t6'], ['notfall', 'life-buoy', 'Zweite E-Mail', 'acc.t3'], ['geraete', 'laptop', 'Geräte', 'acc.t4']];
    const tabBar = h('div.adm-tabs.acc-tabs', { role: 'tablist', 'aria-label': 'Bereiche von Mein Konto' });
    let cur = 'profil';
    function show(k) {
      cur = k;
      for (const [key, el] of Object.entries(panes)) el.hidden = key !== k;
      tabBar.replaceChildren(...tabs.map(([key, ic, label, tour]) => h('button' + (key === k ? '.on' : ''), {
        type: 'button', role: 'tab', 'data-tour': tour, 'aria-selected': String(key === k), tabindex: key === k ? '0' : '-1', onclick: () => show(key),
      }, h('span.adm-ic', { 'aria-hidden': 'true' }, icon(ic)), h('span', label),
      // Admins ohne bestätigte zweite E-Mail: Hinweis am Tab
      key === 'notfall' && user.admin && !user.recoveryOk ? h('span.adm-dot.off', { title: 'Zweite E-Mail-Adresse fehlt oder ist nicht bestätigt' }) : null)));
    }
    tabBar.addEventListener('keydown', (e) => {
      const i = tabs.findIndex(([k]) => k === cur);
      const j = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: tabs.length - 1 }[e.key];
      if (j == null) return;
      e.preventDefault();
      show(tabs[(j + tabs.length) % tabs.length][0]);
      tabBar.querySelector('.on').focus();
    });
    show('profil');
    return [
      h('div.acc-head',
        h('div', h('h2', icon('person'), ' Mein Konto'), headName),
        tourBtn('account'),
        h('button.btn.icon.ghost.sd-x', { type: 'button', onclick: close, 'aria-label': 'Mein Konto schließen', title: 'Schließen (Esc)' }, icon('close'))),
      tabBar,
      ...Object.values(panes),
    ];
  });
}

/**
 * Authenticator-App: einrichten (Passwort → QR-Code und erster Code → Notfall-Codes),
 * neue Notfall-Codes (Passwort → Codes) oder abschalten (Passwort).
 */
function totpDialog({ mode = 'setup', mail = true, onDone } = {}) {
  modal((close) => {
    const err = h('div.error-msg', { role: 'alert' });
    const body = h('div');
    const acts = (...btns) => h('div.row-between', { style: { justifyContent: 'flex-end', gap: '8px', flexWrap: 'wrap' } },
      h('button.btn', { type: 'button', onclick: close }, 'Abbrechen'), ...btns);
    const LABEL = { setup: 'Weiter', backup: 'Neue Codes erzeugen', off: mail ? 'Zum E-Mail-Code wechseln' : 'Abschalten' };
    const API = { setup: '/api/me/2fa/app/setup', backup: '/api/me/2fa/backup', off: '/api/me/2fa/app/off' };
    function askPassword() {
      const form = h('form', { novalidate: true },
        mode === 'backup' ? h('p', 'Die bisherigen Notfall-Codes gelten danach nicht mehr.') : null,
        mode === 'off' ? h('p', mail ? 'Auf neuen Geräten kommt der Code dann wieder per E-Mail.' : 'Ohne eingerichteten E-Mail-Versand reicht dann auf neuen Geräten wieder das Passwort.') : null,
        h('label.field', { 'data-tour': 'totp.pass' }, h('span', 'Dein Passwort (zur Sicherheit)'), h('input', { name: 'current', type: 'password', autocomplete: 'current-password', required: true })),
        err, acts(h('button.btn.primary', { type: 'submit' }, LABEL[mode])));
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        err.textContent = '';
        if (!form.current.value) { err.textContent = 'Bitte dein Passwort eingeben.'; return; }
        const btn = form.querySelector('button[type=submit]');
        btn.disabled = true;
        try {
          const r = await api(API[mode], { body: { current: form.current.value } });
          if (mode === 'setup') return scan(r);
          if (mode === 'backup') { onDone && onDone(r); return showBackup(r.backup); }
          onDone && onDone(r); close();
          toast(mail ? 'Anmeldung wieder mit Code per E-Mail.' : 'Authenticator-App abgeschaltet.', 'ok');
        } catch (er) { err.textContent = er.message; btn.disabled = false; }
      });
      body.replaceChildren(form);
      setTimeout(() => form.current.focus(), 40);
    }
    function scan({ secret, uri }) {
      err.textContent = '';
      const form = h('form', { novalidate: true },
        h('div.tfa-scan', { 'data-tour': 'totp.qr' },
          h('div.tfa-qr', qrSvg(uri, { ecc: 'M', margin: 2 })),
          h('div',
            h('p', h('b', '1.'), ' Öffne deine Authenticator-App, tippe auf „+“ und scanne den QR-Code.'),
            h('p.muted', 'Kein Scannen möglich? Gib diesen Schlüssel von Hand ein:'),
            h('code.tfa-secret', secret.match(/.{1,4}/g).join(' ')))),
        h('p', h('b', '2.'), ' Gib den 6-stelligen Code ein, den die App jetzt für QuizE zeigt.'),
        h('label.field', { 'data-tour': 'totp.code' }, h('span', 'Code aus der App'), h('input', { name: 'code', inputmode: 'numeric', autocomplete: 'one-time-code', maxlength: 7, required: true, class: 'code-input', placeholder: '123456' })),
        err, acts(h('button.btn.primary', { type: 'submit' }, 'Einschalten')));
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        err.textContent = '';
        try {
          const r = await api('/api/me/2fa/app/confirm', { body: { code: form.code.value } });
          onDone && onDone(r);
          showBackup(r.backup, true);
        } catch (er) { err.textContent = er.message; if (er.status === 410) setTimeout(askPassword, 1500); }
      });
      body.replaceChildren(form);
      setTimeout(() => form.code.focus(), 40);
    }
    function showBackup(codes, fresh = false) {
      err.textContent = '';
      const text = codes.join('\n');
      body.replaceChildren(
        fresh ? h('p.adm-ok', icon('check'), ' Die Authenticator-App ist eingeschaltet.') : null,
        h('p', h('b', 'Notfall-Codes:'), ' Jeder gilt einmal – statt des App-Codes, falls du dein Handy nicht dabeihast oder es verlierst. Bewahre sie gut auf (ausdrucken oder im Passwort-Manager). Sie werden nur jetzt angezeigt.'),
        h('ul.tfa-codes', { 'data-tour': 'totp.backup' }, ...codes.map((c) => h('li', h('code', c)))),
        h('div.row-between', { style: { justifyContent: 'flex-end', gap: '8px', flexWrap: 'wrap' } },
          h('button.btn', { type: 'button', onclick: async () => {
            try { await navigator.clipboard.writeText(text); toast('Notfall-Codes kopiert.', 'ok'); } catch { toast('Kopieren ging nicht – bitte markieren und abschreiben.', 'error'); }
          } }, icon('copy'), ' Kopieren'),
          h('button.btn', { type: 'button', onclick: () => {
            const a = h('a', { href: URL.createObjectURL(new Blob([`QuizE – Notfall-Codes für ${user.email}\n\n${text}\n\nJeder Code gilt einmal.\n`], { type: 'text/plain' })), download: 'QuizE-Notfall-Codes.txt' });
            a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
          } }, icon('download'), ' Herunterladen'),
          h('button.btn.primary', { type: 'button', onclick: close }, 'Fertig')));
    }
    askPassword();
    const TITLE = { setup: 'Authenticator-App einrichten', backup: 'Neue Notfall-Codes', off: mail ? 'Zurück zum E-Mail-Code' : 'Authenticator-App abschalten' };
    return [
      h('h2', icon('lock-keyhole'), ' ', TITLE[mode]),
      mode === 'setup' ? h('p.muted', { style: { margin: '0 0 14px' } }, 'Danach fragt QuizE auf neuen Geräten nach einem Code aus der App statt nach einem Code per E-Mail.') : null,
      body,
    ];
  }, { tour: 'totp' });
}

const MIN_ADMINS = 2; // wie auf dem Server (accounts.js)
const dayDE = (t) => (t ? new Date(t).toLocaleDateString('de-DE', { day: 'numeric', month: 'short', year: 'numeric' }) : '–');
const PORTS = { ssl: 465, starttls: 587, none: 25 };

/** Verwaltung (nur Admin): Bereiche nach Themen gruppiert – Seitenleiste am Computer, Auswahlmenü auf schmalen Bildschirmen */
const ADMIN_GROUPS = [
  [/*@title*/'Personen', [['konten', 'people', 'Konten'], ['orgs', 'groups', 'Organisationen'], ['einladen', 'mail-open', 'Einladen']]],
  ['Plattform', [['schule', 'school', 'Plattform'], ['email', 'mail', 'E-Mail'], ['recht', 'balance', 'Rechtliches'], ['sperren', 'ban', 'Sperren']]],
  ['System', [['update', 'arrow-up', 'Update'], ['last', 'choice', 'Auslastung'], ['sicherheit', 'lock-keyhole', 'Sicherheit']]],
];
const ADMIN_TABS = ADMIN_GROUPS.flatMap(([, tabs]) => tabs);

/** Hinweis unten am Rand mit Knopf (bleibt stehen, bis man ihn schließt oder den Knopf drückt) */
function snackbar(msg, action) {
  const old = $('.snackbar'); if (old) old.remove();
  const close = () => { el.classList.add('out'); setTimeout(() => el.remove(), 300); };
  const el = h('div.snackbar', { role: 'status', 'aria-live': 'polite' }, h('span.sb-msg', msg),
    action ? h('button.btn.primary', { type: 'button', onclick: () => { close(); action.run(); } }, action.label) : null,
    h('button.btn.icon.ghost', { type: 'button', 'aria-label': 'Hinweis schließen', title: 'Schließen', onclick: () => { close(); if (action && action.dismiss) action.dismiss(); } }, icon('close')));
  document.body.append(el);
  return close;
}
/** Admins: beim Anmelden/Öffnen einmal je Browser-Sitzung und Version auf ein verfügbares Update hinweisen */
let updateHinted = false;
async function updateHint() {
  if (updateHinted || !user || !user.admin) return;
  updateHinted = true;
  let u;
  try { u = await api('/api/admin/update'); } catch { return; }
  if (/^#\/admin\/update/.test(location.hash)) return;
  if (!u.available || !u.latest) return featureHint();
  const key = 'ms:upd-hint:' + u.latest.version;
  try { if (sessionStorage.getItem(key)) return featureHint(); } catch { /* egal */ }
  snackbar(`⬆️ Update verfügbar: QuizE ${u.latest.version} (installiert: ${u.current})`, {
    label: 'Ansehen', run: () => go('#/admin/update'),
    dismiss: () => { try { sessionStorage.setItem(key, '1'); } catch { /* egal */ } setTimeout(featureHint, 400); },
  });
}
/** … sonst oder nach dem Schließen auf Feature-Pakete: neuere Aufnahmen oder noch gar keins installiert. Weggeklickt kommt derselbe Hinweis nicht wieder */
async function featureHint() {
  let f;
  try { f = await api('/api/admin/features'); } catch { return; }
  const fresh = f.packages.filter((p) => p.update), luma = f.packages.filter((p) => p.id !== 'karten'), none = luma.length && !luma.some((p) => p.installed);
  const maps = f.packages.some((p) => p.id === 'karten' && !p.installed);
  if (!fresh.length && !none && !maps) return;
  const seen = fresh.length ? fresh.map((p) => p.id + p.offer.version).join() : (none ? 'none' : '') + (maps ? 'karten' : '');
  if (store.get('quize:feat-hint') === seen || /^#\/admin\/update/.test(location.hash)) return;
  const done = () => store.set('quize:feat-hint', seen);
  snackbar(fresh.length ? (fresh.every((p) => p.id !== 'karten') ? 'Für Lumas Stimme gibt es neuere Aufnahmen.' : 'Für deine Feature-Pakete gibt es einen neueren Stand.')
    : maps ? 'Neu: Lernlandkarten für das Tabellen-Spiel und die Gliederung. Es gibt sie als Feature-Paket.' : 'Neu: Luma kann die Tutorials vorlesen. Die Stimme gibt es als Feature-Paket.', { label: 'Ansehen', run: () => { done(); go('#/admin/update'); }, dismiss: done });
}
// ---- Verwaltung → Auslastung: Traffic und Last je Sitzung (Messung in metrics.js)
const ldDec = (n, d) => Number(n).toLocaleString('de-DE', { maximumFractionDigits: d });
const ldBytes = (n) => (n >= 1073741824 ? ldDec(n / 1073741824, 2) + ' GB' : n >= 1048576 ? ldDec(n / 1048576, 1) + ' MB' : n >= 1024 ? Math.round(n / 1024) + ' KB' : Math.round(n || 0) + ' B');
const ldMs = (ms) => (ms >= 60e3 ? ldDec(ms / 60e3, 1) + ' min' : ms >= 1000 ? ldDec(ms / 1000, 1) + ' s' : ldDec(ms || 0, 1) + ' ms');
const ldDur = (ms) => { const m = Math.round(ms / 60e3); return m >= 2880 ? Math.floor(m / 1440) + ' Tage ' + Math.floor(m % 1440 / 60) + ' h' : m < 60 ? m + ' min' : Math.floor(m / 60) + ' h ' + (m % 60) + ' min'; };
const ldClock = (t) => new Date(t).toLocaleString('de-DE', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
const ldNum = (n) => Number(n || 0).toLocaleString('de-DE');
const ldTime = (t) => new Date(t).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });
const ldDay = (t) => new Date(t).toLocaleDateString('de-DE', { weekday: 'short', day: '2-digit', month: '2-digit' });
/**
 * Säulendiagramm über einen festen Zeitraum (eine Reihe, eine Achse); Lücken = Server aus oder nichts gemessen.
 * points: [[Zeit, Wert]] oder gestapelt [[Zeit, gesamt, davon Gast]], opt: { from, to, step, min, warn, label(t), note }.
 * Wert unter dem Zeiger steht oben rechts; warn zeichnet zusätzlich eine gestrichelte Grenzlinie.
 */
function ldChart(title, points, fmt, opt) {
  const NS = 'http://www.w3.org/2000/svg';
  const el = (n, at) => { const x = document.createElementNS(NS, n); for (const [k, v] of Object.entries(at)) x.setAttribute(k, v); return x; };
  const W = 600, H = 90;
  const { from, to, step } = opt;
  const peak = points.reduce((a, p) => Math.max(a, p[1]), 0);
  const max = Math.max(opt.min || 0, peak) || 1;
  const x = (t) => (t - from) / (to - from) * W, bw = step / (to - from) * W, gap = bw > 6 ? 2 : bw > 3 ? 1 : 0;
  const svg = el('svg', { viewBox: `0 0 ${W} ${H}`, preserveAspectRatio: 'none', class: 'ld-spark', role: 'img', 'aria-label': `${title}: höchstens ${fmt(peak)}` });
  const hOf = (v) => (v > 0 ? Math.max(2, v / max * (H - 4)) : 0);
  for (const [t, v, g] of points) {
    const hgt = hOf(v), gh = g > 0 ? Math.min(hgt, Math.max(2, g / max * (H - 4))) : 0;
    svg.append(el('rect', { x: x(t) + gap / 2, y: H - hgt, width: Math.max(bw - gap, 0.5), height: hgt - gh, class: 'ld-bar' + (opt.warn != null && v >= opt.warn ? ' warn' : '') }));
    if (gh) svg.append(el('rect', { x: x(t) + gap / 2, y: H - gh, width: Math.max(bw - gap, 0.5), height: gh, class: 'ld-bar g' }));
  }
  if (opt.warn != null && opt.warn < max) { const y = H - opt.warn / max * (H - 4); svg.append(el('line', { x1: 0, x2: W, y1: y, y2: y, class: 'ld-limit' })); }
  const cursor = el('rect', { x: 0, y: 0, width: bw, height: H, class: 'ld-cursor', visibility: 'hidden' });
  svg.append(cursor);
  const idle = `höchstens ${fmt(peak)}`;
  const read = h('span.muted', idle);
  svg.addEventListener('pointermove', (e) => {
    const b = svg.getBoundingClientRect();
    const t = from + (e.clientX - b.left) / b.width * (to - from) - step / 2;
    let hit = null;
    for (const p of points) if (!hit || Math.abs(p[0] - t) < Math.abs(hit[0] - t)) hit = p;
    if (!hit) return;
    cursor.setAttribute('x', x(hit[0])); cursor.setAttribute('visibility', 'visible');
    read.textContent = hit[2] != null ? `${opt.label(hit[0])}: ${fmt(hit[1])} (davon Gast ${fmt(hit[2])})` : `${opt.label(hit[0])}: ${fmt(hit[1])}`;
  });
  svg.addEventListener('pointerleave', () => { cursor.setAttribute('visibility', 'hidden'); read.textContent = idle; });
  return h('figure.ld-chart',
    h('figcaption', h('b', title), read),
    points.length ? svg : h('p.muted.ld-empty', 'Noch keine Messwerte.'),
    points.length ? h('div.ld-axis.muted', opt.ticks.map((t) => h('span', t))) : null,
    opt.note ? h('small.muted', opt.note) : null);
}
/** Minutenwerte zu größeren Schritten zusammenfassen: mode 'max' (Spitze) oder 'sum' */
function ldBin(points, step, mode) {
  const m = new Map();
  for (const [t, v] of points) { const k = Math.floor(t / step) * step; m.set(k, m.has(k) ? (mode === 'sum' ? m.get(k) + v : Math.max(m.get(k), v)) : v); }
  return [...m];
}
/** Kennzahl-Kachel */
const ldTile = (label, value, sub, warn) => h('div.ld-tile' + (warn ? '.warn' : ''), h('span.muted', label), h('b', value), sub ? h('small.muted', sub) : null);
const LD_KIND = { live: 'Live', self: 'Eigenes Tempo', league: 'Tabellen-Spiel' };
const LD_CPU = 70, LD_LAG = 100; // ab hier auffällig (% eines Kerns, ms)

/** Hinweise auf Engpässe aus den Messwerten einer Sitzung */
function loadHints(d) {
  const out = [];
  const per = d.peakP ? d.out / d.peakP : 0;
  if (d.max > 1000) out.push(`Mindestens eine Anfrage dauerte ${ldMs(d.max)} – Server war blockiert oder hat auf Dateien gewartet.`);
  if (d.pushMax > 50) out.push(`Ein Live-Update brauchte bis zu ${ldMs(d.pushMax)} Rechenzeit – bei vielen Teilnehmenden summiert sich das.`);
  if (per > 20 * 1048576) out.push(`Pro Teilnehmer/in ${ldBytes(per)} Traffic – viel für mobile Daten (Bilder/3D-Welt prüfen).`);
  if (d.lim) out.push(`${ldNum(d.lim)} Anfragen wurden gebremst (429 „zu viele Anfragen“).`);
  if (d.err) out.push(`${ldNum(d.err)} Serverfehler (5xx) – Server-Protokoll prüfen.`);
  if (d.routes && d.routes.length) {
    const tot = d.routes.reduce((a, r) => a + r.out, 0) || 1;
    // der Live-Kanal trägt normalerweise den Großteil – auffällig ist es, wenn eine andere Schnittstelle dominiert
    const top = [...d.routes].sort((a, b) => b.out - a.out)[0];
    if (!/stream$/.test(top.route) && top.out / tot > 0.5) out.push(`${Math.round(top.out / tot * 100)} % des Traffics über „${top.route}“.`);
    const slow = [...d.routes].sort((a, b) => b.ms - a.ms)[0];
    if (slow.ms > 2000) out.push(`Meiste Server-Zeit: „${slow.route}“ (${ldMs(slow.ms)} insgesamt bei ${ldNum(slow.n)} Anfragen).`);
  }
  return out;
}

let loadTimer = null;
const LD_MEM = 90, LD_DISK = 85; // ab hier auffällig (% belegt)
/** Stufe 0 = gut, 1 = auffällig, 2 = kritisch */
const ldLevel = (v, warn, bad) => (v == null ? 0 : v >= bad ? 2 : v >= warn ? 1 : 0);
const LD_TONE = ['ok', 'warn', 'bad'];
/** Runde Anzeige: Anteil 0–100, Wert in der Mitte, darunter Bezeichnung und Erklärung */
function ldGauge(label, pct, value, sub, level) {
  const NS = 'http://www.w3.org/2000/svg', R = 26, C = 2 * Math.PI * R;
  const el = (n, at) => { const x = document.createElementNS(NS, n); for (const [k, v] of Object.entries(at)) x.setAttribute(k, v); return x; };
  const svg = el('svg', { viewBox: '0 0 64 64', class: 'ld-dial', 'aria-hidden': 'true' });
  svg.append(el('circle', { cx: 32, cy: 32, r: R, class: 'ld-ring-bg' }),
    el('circle', { cx: 32, cy: 32, r: R, class: 'ld-ring-fg', 'stroke-dasharray': `${(Math.min(100, Math.max(0, pct || 0)) / 100 * C).toFixed(1)} ${C.toFixed(1)}`, transform: 'rotate(-90 32 32)' }));
  return h('div.ld-gauge.' + LD_TONE[level], { role: 'group', 'aria-label': `${label}: ${value}` },
    h('div.ld-ring-box', svg, h('b', value)), h('span', label), sub ? h('small.muted', sub) : null);
}
/** Kleiner Balken „x von y“ */
const ldMeter = (pct, tone) => h('span.ld-meter' + (tone ? '.' + tone : ''), h('i', { style: { width: Math.min(100, Math.max(0, pct)).toFixed(1) + '%' } }));
/** Kennzeichen einer Sitzung: mit Konto oder Gast, dazu die Organisation(en) */
const ldWho = (x) => [x.guest ? h('span.ld-badge.g', icon('key-round'), ' Gast') : h('span.ld-badge', icon('person'), ' Mit Konto'),
  x.orgs && x.orgs.length ? h('span.ld-org', { title: x.orgs.join(', ') }, icon('school'), ' ', x.orgs.join(', ')) : null];
const LD_NO_ORG = 'Ohne Organisation';

async function loadView(sec) {
  clearTimeout(loadTimer);
  if (!sec.childElementCount) sec.append(h('h2', icon('choice'), ' Auslastung'), h('div.spinner'));
  let d;
  try { d = await api('/api/admin/metrics'); }
  catch (e) { sec.replaceChildren(h('h2', icon('choice'), ' Auslastung'), h('p.ai-err', e.message)); return; }
  if (sec.hidden || !sec.isConnected) return;
  const HOUR = 3600e3;
  const S = d.server, Y = d.system || {}, G = { enabled: false, max: 0, now: 0, full: [], ...d.guests };
  const open = sec._open || (sec._open = {}); // aufgeklappte Bereiche bleiben beim Aktualisieren offen
  const keyOf = (x) => x.code + ':' + x.createdAt;
  const act = d.sessions.filter((x) => x.active);
  const actMs = act.reduce((a, x) => a + x.minMs, 0) || 1;
  const sum = (list, i) => list.reduce((a, e) => a + (e[i] || 0), 0);
  const top = (list, f) => list.reduce((a, e) => Math.max(a, f(e)), 0);
  const errs = sum(d.series, 10);

  // ---- Lage des Servers: Ampel und Anzeigen
  const memPct = Y.memTotal ? (1 - Y.memFree / Y.memTotal) * 100 : null;
  const diskPct = Y.disk && Y.disk.total ? (1 - Y.disk.free / Y.disk.total) * 100 : null;
  const recentErr = sum(d.series.filter((e) => e[0] > d.now - HOUR), 10);
  const checks = [
    [ldLevel(S.cpu, LD_CPU, 90), `CPU bei ${ldDec(S.cpu || 0, 0)} %`],
    [ldLevel(S.lag, LD_LAG, 250), `Server reagiert verzögert (${ldMs(S.lag)})`],
    [ldLevel(memPct, LD_MEM, 97), `Arbeitsspeicher zu ${ldDec(memPct || 0, 0)} % belegt`],
    [ldLevel(diskPct, LD_DISK, 95), `Speicherplatz zu ${ldDec(diskPct || 0, 0)} % belegt`],
    [recentErr ? 1 : 0, `${ldNum(recentErr)} Serverfehler in der letzten Stunde`],
    [G.enabled && G.full.length ? 1 : 0, `Grenze für Gast-Sitzungen erreicht: ${G.full.join(', ')}`],
  ];
  const level = Math.max(...checks.map(([l]) => l)), issues = checks.filter(([l]) => l).map(([, t]) => t);
  const hero = h('div.ld-hero.' + LD_TONE[level], { role: 'status' },
    h('div.ld-hero-txt',
      h('span.ld-hero-ic', icon(level ? 'warning' : 'check')),
      h('div', h('b', ['Alles in Ordnung', 'Auffällig', 'Kritisch'][level]),
        h('p', issues.length ? issues.join(' · ') : 'CPU, Reaktionszeit, Speicher und Fehler sind unauffällig.'))),
    h('div.ld-gauges',
      ldGauge('CPU', S.cpu, S.cpu == null ? '–' : ldDec(S.cpu, 0) + ' %', S.cpu == null ? 'nach der ersten Minute' : `eines Kerns · ${Y.cores || '?'} Kerne`, ldLevel(S.cpu, LD_CPU, 90)),
      ldGauge('Verzögerung', S.lag / 250 * 100, ldMs(S.lag), `auffällig ab ${LD_LAG} ms`, ldLevel(S.lag, LD_LAG, 250)),
      ldGauge('Arbeitsspeicher', memPct, memPct == null ? '–' : ldDec(memPct, 0) + ' %', `QuizE: ${ldNum(S.rss)} MB von ${ldBytes(Y.memTotal || 0)}`, ldLevel(memPct, LD_MEM, 97)),
      diskPct == null ? null : ldGauge('Speicherplatz', diskPct, ldDec(diskPct, 0) + ' %', `${ldBytes(Y.disk.free)} frei`, ldLevel(diskPct, LD_DISK, 95))));

  // ---- Jetzt: mit Konto und Gast getrennt
  const today = new Date(d.now); today.setHours(0, 0, 0, 0);
  const wToday = d.week.filter((w) => w.t >= today.getTime());
  const startedAll = wToday.reduce((a, w) => a + (w.started || 0), 0), startedG = wToday.reduce((a, w) => a + (w.gStarted || 0), 0);
  const actG = act.filter((x) => x.guest), actK = act.filter((x) => !x.guest);
  const partsOf = (l) => l.reduce((a, x) => a + x.nowP, 0);
  const peakG = top(d.series, (e) => e[12] || 0), peakK = top(d.series, (e) => (e[9] || 0) - (e[12] || 0));
  const orgsNow = [...new Set(actG.map((x) => x.org).filter(Boolean))];
  const stat = (label, value) => h('div.ld-stat', h('small.muted', label), h('b', value));
  const now = h('div.ld-now',
    h('section.ld-kind', { 'aria-label': 'Sitzungen mit Konto' },
      h('header', h('span.ld-kind-ic', icon('person')), h('h4', 'Sitzungen mit Konto')),
      h('div.ld-count-big', h('b', ldNum(actK.length)), h('span', actK.length === 1 ? 'läuft gerade' : 'laufen gerade')),
      h('div.ld-stats', stat('Teilnehmende jetzt', ldNum(partsOf(actK))), stat('Heute gestartet', ldNum(startedAll - startedG)), stat('Spitze (24 h)', `${ldNum(peakK)} Teiln.`))),
    h('section.ld-kind.g', { 'aria-label': 'Gast-Sitzungen' },
      h('header', h('span.ld-kind-ic', icon('key-round')), h('h4', 'Gast-Sitzungen'), h('span.ld-pill' + (G.enabled ? '.on' : ''), G.enabled ? 'An' : 'Aus')),
      h('div.ld-count-big', h('b', ldNum(actG.length)), h('span', `von ${G.max} möglich`)),
      ldMeter(G.max ? G.now / G.max * 100 : 0, G.full.length ? 'warn' : 'g'),
      h('div.ld-stats', stat('Teilnehmende jetzt', ldNum(partsOf(actG))), stat('Heute gestartet', ldNum(startedG)), stat('Spitze (24 h)', `${ldNum(peakG)} Teiln.`)),
      !d.sessions.some((x) => x.orgs && x.orgs.length) && orgsNow.length ? h('p.ld-orgs', h('small.muted', 'Gerade über den Schlüssel von: '), ...orgsNow.map((n) => h('span.ld-chip', n))) : null),
    h('section.ld-kind.t', { 'aria-label': 'Verkehr' },
      h('header', h('span.ld-kind-ic', icon('activity')), h('h4', 'Verkehr')),
      h('div.ld-count-big', h('b', ldNum(S.conns)), h('span', S.conns === 1 ? 'Live-Verbindung' : 'Live-Verbindungen')),
      h('div.ld-stats', stat('Datenvolumen (24 h)', ldBytes(sum(d.series, 3))), stat('Anfragen (24 h)', ldNum(sum(d.series, 4))),
        h('div.ld-stat' + (errs ? '.warn' : ''), h('small.muted', 'Serverfehler (24 h)'), h('b', ldNum(errs))))));

  // ---- Nach Organisation: laufende Sitzungen und Teilnehmende jetzt, Sitzungen der letzten 24 Stunden
  // Konten in mehreren Organisationen zählen bei jeder mit
  const orgKeys = (x) => (x.orgs && x.orgs.length ? x.orgs : [LD_NO_ORG]);
  const byOrg = new Map();
  for (const x of d.sessions) for (const k of orgKeys(x)) {
    const o = byOrg.get(k) || { name: k, runK: 0, runG: 0, partsK: 0, partsG: 0, total: 0 };
    o.total++;
    if (x.active) { if (x.guest) { o.runG++; o.partsG += x.nowP; } else { o.runK++; o.partsK += x.nowP; } }
    byOrg.set(k, o);
  }
  const multi = d.sessions.some((x) => x.orgs && x.orgs.length > 1);
  const orgRows = [...byOrg.values()].sort((a, b) => (b.partsK + b.partsG) - (a.partsK + a.partsG) || (b.runK + b.runG) - (a.runK + a.runG) || b.total - a.total || a.name.localeCompare(b.name));
  const maxParts = Math.max(1, ...orgRows.map((o) => o.partsK + o.partsG));
  const orgView = d.sessions.some((x) => x.orgs && x.orgs.length) ? h('div.ld-orglist',
    orgRows.map((o) => h('div.ld-orgrow' + (o.name === LD_NO_ORG ? '.none' : ''),
      h('div.ld-orgname', h('b', o.name), h('small.muted', [
        o.runK ? `${ldNum(o.runK)} mit Konto` : null, o.runG ? `${ldNum(o.runG)} Gast` : null,
        !o.runK && !o.runG ? 'gerade keine' : null, `${ldNum(o.total)} in 24 h`].filter(Boolean).join(' · '))),
      h('div.ld-orgbar', { role: 'img', 'aria-label': `${ldNum(o.partsK + o.partsG)} Teilnehmende jetzt (davon Gast ${ldNum(o.partsG)})` },
        h('i', { style: { width: (o.partsK / maxParts * 100).toFixed(1) + '%' } }), h('i.g', { style: { width: (o.partsG / maxParts * 100).toFixed(1) + '%' } })),
      h('b.ld-orgnum', ldNum(o.partsK + o.partsG), h('small.muted', ' Teiln.')))),
    multi ? h('small.muted.ld-orgnote', 'Konten in mehreren Organisationen zählen bei jeder mit.') : null) : null;

  // ---- Verlauf: 24 Stunden (10-Minuten-Schritte) oder 7 Tage (Stunden)
  const trend = h('div');
  const rangeBtns = [['day', '24 Stunden'], ['week', '7 Tage']].map(([k, label]) => h('button', { type: 'button', onclick: () => { sec._range = k; drawTrend(); } }, label));
  function drawTrend() {
    const isWeek = sec._range === 'week';
    rangeBtns.forEach((b, i) => { const on = isWeek === (i === 1); b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); });
    const step = isWeek ? HOUR : 10 * 60e3;
    const to = (Math.floor(d.now / step) + 1) * step, from = to - (isWeek ? 7 * 24 : 24) * HOUR - step;
    const ticks = isWeek ? [0, 2, 4, 6].map((i) => ldDay(from + (i + 0.01) * 24 * HOUR)).concat('jetzt') : [0, 6, 12, 18].map((i) => ldTime(from + i * HOUR)).concat('jetzt');
    const opt = { from, to, step, ticks, label: (t) => (isWeek ? `${ldDay(t)}, ${ldTime(t)}–${ldTime(t + step)}` : `${ldTime(t)}–${ldTime(t + step)}`) };
    // [Index in series (Minuten), Feld in week (Stunden), zusammenfassen]
    const pts = (i, f, mode) => (isWeek ? d.week.map((w) => [w.t, w[f] || 0]) : ldBin(d.series.map((e) => [e[0], e[i] || 0]), step, mode));
    /** gestapelt: gesamt und davon Gast, je Schritt die Spitze */
    const stack = (i, gi, f, gf) => {
      if (isWeek) return d.week.map((w) => [w.t, w[f] || 0, w[gf] || 0]);
      const m = new Map();
      for (const e of d.series) { const k = Math.floor(e[0] / step) * step, o = m.get(k) || [k, 0, 0]; o[1] = Math.max(o[1], e[i] || 0); o[2] = Math.max(o[2], e[gi] || 0); m.set(k, o); }
      return [...m.values()];
    };
    trend.replaceChildren(...[
      h('div.ld-legend', h('span', h('i.ld-sw'), 'Mit Konto'), h('span', h('i.ld-sw.g'), 'Gast'), h('span', h('i.ld-sw.warn'), 'Auffällig')),
      h('div.ld-charts',
        ldChart('Sitzungen gleichzeitig', stack(8, 11, 'sess', 'gSess'), ldNum, { ...opt, min: 3 }),
        ldChart('Teilnehmende gleichzeitig', stack(9, 12, 'parts', 'gParts'), ldNum, { ...opt, min: 10 }),
        ldChart('CPU (Spitze)', pts(1, 'cpuMax', 'max'), (v) => ldDec(v, 1) + ' %', { ...opt, min: 10, warn: LD_CPU, note: `Linie: ${LD_CPU} % eines Kerns` }),
        ldChart('Verzögerung (Spitze)', pts(2, 'lagMax', 'max'), ldMs, { ...opt, min: 20, warn: LD_LAG, note: `Linie: ${LD_LAG} ms, darüber ruckelt es auf allen Geräten` }),
        ldChart('Arbeitsspeicher von QuizE', pts(6, 'rss', 'max'), (v) => ldNum(v) + ' MB', { ...opt, min: 100 }),
        ldChart('Datenvolumen', pts(3, 'out', 'sum'), ldBytes, opt)),
      isWeek ? weekTable() : null].filter(Boolean));
  }
  function weekTable() {
    const days = new Map();
    for (const w of d.week) { const k = new Date(w.t).toDateString(); if (!days.has(k)) days.set(k, []); days.get(k).push(w); }
    const mx = (l, f) => Math.max(...l.map((w) => w[f] || 0)), add = (l, f) => l.reduce((a, w) => a + (w[f] || 0), 0);
    const todayS = new Date(d.now).toDateString();
    return h('div.ld-scroll', h('table.ld-table',
      h('thead', h('tr', h('th', /*@title*/'Tag'), h('th.num', 'Sitzungen gestartet'), h('th.num', 'davon Gast'), h('th.num', 'Teiln. gleichzeitig'), h('th.num', 'CPU Ø'), h('th.num', 'CPU max'), h('th.num', 'Verzögerung max'), h('th.num', 'Speicher max'), h('th.num', 'Anfragen'), h('th.num', 'Volumen'), h('th.num', 'Fehler'))),
      h('tbody', [...days].reverse().map(([k, l]) => h('tr',
        h('td', k === todayS ? 'Heute' : ldDay(l[0].t)),
        h('td.num', ldNum(add(l, 'started'))), h('td.num', ldNum(add(l, 'gStarted'))), h('td.num', ldNum(mx(l, 'parts'))),
        h('td.num', ldDec(l.reduce((a, w) => a + w.cpu * w.n, 0) / (add(l, 'n') || 1), 1) + ' %'),
        h('td.num' + (mx(l, 'cpuMax') >= LD_CPU ? '.warn' : ''), ldDec(mx(l, 'cpuMax'), 1) + ' %'),
        h('td.num' + (mx(l, 'lagMax') >= LD_LAG ? '.warn' : ''), ldMs(mx(l, 'lagMax'))),
        h('td.num', ldNum(mx(l, 'rss')) + ' MB'), h('td.num', ldNum(add(l, 'reqs'))), h('td.num', ldBytes(add(l, 'out'))),
        h('td.num' + (add(l, 'err') ? '.warn' : ''), ldNum(add(l, 'err'))))))));
  }
  drawTrend();

  // ---- Sitzungen: laufende als Kacheln, offene ohne Verbindung und beendete (bis 24 Stunden) als Zeilen
  const detail = h('div.ld-detail');
  const sorted = [...d.sessions].sort((a, b) => b.nowP - a.nowP || b.createdAt - a.createdAt);
  const list = h('div.ld-sess-list');
  const FILTERS = [['all', 'Alle'], ['konto', 'Mit Konto'], ['gast', 'Gast']];
  const inKind = (x, f) => f === 'all' || (f === 'gast') === !!x.guest;
  const filterBtns = FILTERS.map(([k, label]) => h('button', { type: 'button', onclick: () => { sec._filter = k; drawList(); } }, label, h('span.ld-count')));
  const orgTitle = (x) => (x.orgs && x.orgs.length ? x.orgs.join(', ') : LD_NO_ORG);
  const pickAttrs = (x) => ({ type: 'button', 'aria-expanded': String(sec._sel === keyOf(x)), onclick: () => pick(x) });
  const cls = (x) => (x.guest ? '.g' : '') + (sec._sel === keyOf(x) ? '.on' : '');
  /** Kachel einer laufenden Sitzung */
  function tile(x) {
    const share = x.minMs / actMs * 100, v = x.beat ? x.beat.v : [], peak = Math.max(1, ...v);
    return h('button.ld-tile-s' + cls(x), pickAttrs(x),
      h('div.ld-ts-top',
        h('span.ld-kind-ic', icon(x.guest ? 'key-round' : 'person')),
        h('div.ld-ts-name', h('b', { title: orgTitle(x) }, orgTitle(x)),
          h('div.ld-ts-sub', h('span.ld-state' + (x.phase === 'lobby' ? '.wait' : ''), h('i'), x.phase === 'lobby' ? 'Warteraum' : 'Läuft'), h('span', x.guest ? 'Gast' : 'Mit Konto', ' · ', LD_KIND[x.kind] || '')))),
      h('div.ld-ts-mid',
        h('div.ld-ts-num', h('b', ldNum(x.nowP)), h('span', x.nowP === 1 ? 'nimmt teil' : 'nehmen teil'), h('small', `höchstens ${ldNum(x.peakP)}`)),
        h('div.ld-beat-box', h('div.ld-beat', { 'aria-hidden': 'true' }, v.map((n) => h('i', { style: { height: (n ? Math.max(8, n / peak * 100) : 3).toFixed(0) + '%' } }))),
          h('small', v.length ? `Anfragen seit ${ldTime(x.beat.from)}` : 'Anfragen: Messung beginnt'))),
      h('div.ld-ts-stats',
        stat('Code', formatCode(x.code)),
        stat('Dauer', ldDur(d.now - x.createdAt)),
        stat('Volumen', ldBytes(x.out)),
        h('div.ld-stat' + (x.max > 1000 ? '.warn' : ''), h('small.muted', 'langsamste Anfrage'), h('b', ldMs(x.max)))),
      act.length > 1 ? h('div.ld-ts-load', h('span', 'Anteil an der Last'), ldMeter(share, x.guest ? 'g' : ''), h('b', `${Math.round(share)} %`)) : null,
      x.err ? h('div.ld-ts-err', icon('warning'), ` Serverfehler: ${ldNum(x.err)}`) : null);
  }
  /** Schlanke Zeile: beendet oder offen ohne verbundene Geräte */
  const row = (x) => h('button.ld-row' + cls(x), pickAttrs(x),
    h('span.ld-kind-ic', icon(x.guest ? 'key-round' : 'person')),
    h('div.ld-ts-name', h('b', { title: orgTitle(x) }, orgTitle(x)), h('span', x.guest ? 'Gast' : 'Mit Konto', ' · ', LD_KIND[x.kind] || '', ' · ', formatCode(x.code))),
    h('div.ld-row-when', h('b', ldClock(x.createdAt)), h('small', ldDur((x.running ? d.now : x.endedAt || x.lastAt) - x.createdAt))),
    h('div.ld-row-num', h('b', ldNum(x.peakP)), h('small', 'Teiln. max')),
    h('div.ld-row-num.vol', h('b', ldBytes(x.out)), h('small', 'Volumen')));
  const orgNames = orgRows.map((o) => o.name);
  if (sec._org && !orgNames.includes(sec._org)) sec._org = '';
  const orgPick = orgNames.length > 1 ? h('select.ld-orgpick', { 'aria-label': 'Nach Organisation filtern', onchange: (e) => { sec._org = e.target.value; drawList(); } },
    h('option', { value: '' }, 'Alle Organisationen'), orgNames.map((n) => h('option', { value: n, selected: sec._org === n }, n))) : null;
  const ROWS = 5; // beendete zuerst gekürzt zeigen
  function drawList() {
    const f = sec._filter || 'all';
    const inOrg = sorted.filter((x) => !sec._org || orgKeys(x).includes(sec._org));
    filterBtns.forEach((b, i) => {
      const k = FILTERS[i][0], on = k === f;
      b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on));
      b.lastChild.textContent = String(inOrg.filter((x) => inKind(x, k)).length);
    });
    const shown = inOrg.filter((x) => inKind(x, f));
    const live = shown.filter((x) => x.active), idle = shown.filter((x) => !x.active && x.running);
    const done = shown.filter((x) => !x.active && !x.running).sort((a, b) => (b.endedAt || b.lastAt) - (a.endedAt || a.lastAt));
    const cut = sec._allDone ? done : done.filter((x, i) => i < ROWS || keyOf(x) === sec._sel);
    /** Details stehen direkt unter der angetippten Sitzung */
    const place = (l, make) => l.flatMap((x) => (keyOf(x) === sec._sel ? [make(x), detail] : [make(x)]));
    const head = (title, n) => h('h4.ld-group', title, h('span.ld-count', ldNum(n)));
    list.replaceChildren(...[
      head('Läuft gerade', live.length),
      live.length ? h('div.ld-tiles-s', place(live, tile))
        : h('div.ld-quiet', icon('moon'), h('span', shown.length || f === 'all' ? 'Gerade läuft keine Sitzung.' : f === 'gast' ? 'Keine Gast-Sitzungen in den letzten 24 Stunden.' : 'Keine Sitzungen mit Konto in den letzten 24 Stunden.')),
      idle.length ? head('Offen, niemand verbunden', idle.length) : null,
      idle.length ? h('div.ld-rows', place(idle, row)) : null,
      done.length ? head('Beendet in den letzten 24 Stunden', done.length) : null,
      done.length ? h('div.ld-rows', place(cut, row),
        done.length > ROWS ? h('button.ld-more', { type: 'button', onclick: () => { sec._allDone = !sec._allDone; drawList(); } }, sec._allDone ? 'Weniger anzeigen' : `Alle ${ldNum(done.length)} anzeigen`) : null) : null,
    ].filter(Boolean));
  }
  async function pick(x) {
    const key = keyOf(x), same = sec._sel === key;
    sec._sel = same ? null : key;
    detail.replaceChildren();
    drawList();
    const at = same ? null : list.querySelector('[aria-expanded="true"]');
    if (same) return;
    if (at) at.focus({ preventScroll: true });
    await drawDetail(x);
    detail.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }
  async function drawDetail(x) {
    if (!detail.childElementCount) detail.replaceChildren(h('div.spinner'));
    let m;
    try { m = await api(`/api/admin/metrics/${x.code}/${x.createdAt}`); } catch (e) { detail.replaceChildren(h('p.ai-err', e.message)); return; }
    if (sec._sel !== keyOf(x)) return; // inzwischen andere Sitzung gewählt
    const hints = loadHints(m);
    const totOut = m.routes.reduce((a, r) => a + r.out, 0) || 1;
    const totMs = m.routes.reduce((a, r) => a + r.ms, 0) || 1;
    const from = m.series.length ? m.series[0][0] : 0, last = m.series.length ? m.series[m.series.length - 1][0] + (m.step || 30e3) : 1;
    // höchstens ~120 Säulen, Vielfaches der gemessenen Schrittweite (30 s, bei langen Sitzungen gröber)
    const base = m.step || 30e3;
    const step = Math.max(1, Math.ceil((last - from) / 120 / base)) * base;
    const at = last - from > 20 * HOUR ? ldClock : ldTime; // ab einem Tag mit Datum
    const f0 = Math.floor(from / step) * step, t0 = Math.max(f0 + 20 * step, Math.ceil(last / step) * step);
    const opt = { from: f0, to: t0, step, ticks: [f0, (f0 + t0) / 2, t0].map(at), label: at };
    const pts = (i, mode) => ldBin(m.series.map((b) => [b[0], typeof i === 'function' ? i(b) : b[i]]), step, mode);
    detail.replaceChildren(
      h('div.ld-detail-head', h('h3', `Sitzung ${m.code}`), ldWho(m), h('span.ld-kind-t', LD_KIND[m.kind] || '')),
      h('div.ld-tiles',
        ldTile('Datenvolumen', ldBytes(m.out), m.peakP ? `${ldBytes(m.out / m.peakP)} je Teilnehmer/in` : `rein ${ldBytes(m.in)}`),
        ldTile('Live-Nachrichten', ldNum(m.msgs), m.peakP ? `${ldNum(Math.round(m.msgs / m.peakP))} je Teilnehmer/in` : null),
        ldTile('Server-Zeit (Anfragen)', ldMs(m.ms), `Ø ${ldMs(m.reqs ? m.ms / m.reqs : 0)} · max ${ldMs(m.max)}`, m.max > 1000),
        ldTile('Rechenzeit Live-Updates', ldMs(m.pushMs), `${ldNum(m.pushN)}× · max ${ldMs(m.pushMax)}`, m.pushMax > 50),
        ldTile('Spitze', `${ldNum(m.peakP)} Teiln.`, `${ldNum(m.peakC)} Verbindungen`)),
      hints.length ? h('div.adm-hint.ld-hints', h('b', icon('search'), ' Auffällig'), h('ul', hints.map((t) => h('li', t)))) : h('p.muted', icon('check'), ' Nichts Auffälliges in dieser Sitzung.'),
      h('div.ld-charts',
        ldChart('Datenvolumen', pts(2, 'sum'), ldBytes, opt),
        ldChart('Anfragen', pts(1, 'sum'), ldNum, opt),
        ldChart('Server-Zeit', pts((b) => b[3] + b[4], 'sum'), ldMs, opt),
        ldChart('Verbundene Geräte', pts(6, 'max'), ldNum, opt)),
      h('h4', 'Nach Schnittstelle'),
      h('div.ld-scroll', h('table.ld-table',
        h('thead', h('tr', h('th', 'Schnittstelle'), h('th.num', 'Anfragen'), h('th.num', 'Live-Nachr.'), h('th.num', 'Volumen'), h('th', 'Anteil Volumen'), h('th.num', 'Server-Zeit'), h('th', 'Anteil Zeit'), h('th.num', 'Ø'), h('th.num', 'max'))),
        h('tbody', m.routes.map((r) => h('tr',
          h('td', h('code', r.route)),
          h('td.num', ldNum(r.n)), h('td.num', ldNum(r.msgs)), h('td.num', ldBytes(r.out)),
          h('td', h('span.ld-share', { style: { '--w': (r.out / totOut * 100).toFixed(1) + '%' } }), ' ', Math.round(r.out / totOut * 100) + ' %'),
          h('td.num', ldMs(r.ms)),
          h('td', h('span.ld-share', { style: { '--w': (r.ms / totMs * 100).toFixed(1) + '%' } }), ' ', Math.round(r.ms / totMs * 100) + ' %'),
          h('td.num', ldMs(r.n ? r.ms / r.n : 0)), h('td.num' + (r.max > 1000 ? '.warn' : ''), ldMs(r.max)))))))
    );
  }
  drawList();

  const resetBtn = h('button.btn', { type: 'button', onclick: async () => {
    if (!(await confirmBox('Alle Messwerte löschen (Verlauf, 7-Tage-Zusammenfassung und beendete Sitzungen)? Laufende Sitzungen werden weiter gemessen.', 'Löschen'))) return;
    try { await api('/api/admin/metrics', { method: 'DELETE' }); sec._sel = null; loadView(sec); toast('Messwerte gelöscht.', 'ok'); } catch (e) { toast(e.message, 'error'); }
  } }, icon('trash'), ' Messwerte löschen');
  const fold = (key, title, ...body) => h('details.ld-routes', { open: !!open[key], ontoggle: (e) => { open[key] = e.target.open; } }, h('summary', h('b', title)), ...body);
  const cur = sec._sel && d.sessions.find((x) => keyOf(x) === sec._sel);
  if (cur) await drawDetail(cur); else sec._sel = null; // erst füllen, dann austauschen: kein Flackern beim Aktualisieren
  if (sec.hidden || !sec.isConnected) return;
  sec.replaceChildren(
    h('div.adm-head', h('div', h('h2', icon('choice'), ' Auslastung'),
      h('p.muted.ld-sub', h('span.ld-pulse', { 'aria-hidden': 'true' }), `Live · aktualisiert sich alle 10 s · Server läuft seit ${ldDur(d.uptime * 1000)} · Node ${S.node}`)),
      h('div.adm-tools', h('button.btn', { type: 'button', onclick: () => loadView(sec) }, icon('reset'), ' Aktualisieren'), resetBtn)),
    hero,
    h('h3.ld-h', 'Jetzt'),
    now,
    h('div.ld-bar-head', h('div', h('h3', 'Sitzungen'), h('p.muted', 'Antippen für Verlauf und Aufschlüsselung.')),
      h('div.ld-filters', orgPick, h('div.ld-range', { role: 'group', 'aria-label': 'Sitzungen filtern' }, filterBtns))),
    list,
    orgView ? h('h3.ld-h', 'Nach Organisation') : null,
    orgView,
    h('div.ld-bar-head', h('h3', 'Verlauf'), h('div.ld-range', { role: 'group', 'aria-label': 'Zeitraum' }, rangeBtns)),
    trend,
    fold('routes', 'Schnittstellen des ganzen Servers (24 h, höchstens seit dem letzten Start)',
      h('div.ld-scroll', h('table.ld-table',
        h('thead', h('tr', h('th', 'Schnittstelle'), h('th.num', 'Anfragen'), h('th.num', 'Volumen'), h('th.num', 'Server-Zeit'), h('th.num', 'Ø'), h('th.num', 'max'), h('th.num', 'gebremst (429)'), h('th.num', 'Fehler (5xx)'))),
        h('tbody', d.routes.map((r) => h('tr', h('td', h('code', r.route)), h('td.num', ldNum(r.n)), h('td.num', ldBytes(r.out)), h('td.num', ldMs(r.ms)), h('td.num', ldMs(r.n ? r.ms / r.n : 0)), h('td.num' + (r.max > 1000 ? '.warn' : ''), ldMs(r.max)), h('td.num', ldNum(r.lim)), h('td.num', ldNum(r.err)))))))),
    fold('privacy', 'Was wird gespeichert, und wie lange?',
      h('ul.ld-privacy',
        h('li', h('b', 'Bis 24 Stunden nach dem Ende: '), 'Messwerte je Sitzung über ihre ganze Dauer (Code, Art, Beginn und Ende, Anzahl Teilnehmende, Datenvolumen, Rechenzeit) und die Organisation: bei Sitzungen mit Konto die der startenden Person, bei Gast-Sitzungen die, deren Schlüssel benutzt wurde.'),
        h('li', h('b', 'Höchstens 24 Stunden: '), 'Minutenwerte des ganzen Servers.'),
        h('li', h('b', 'Höchstens 7 Tage: '), 'Zusammenfassung des ganzen Servers je Stunde, ohne Angaben zu einzelnen Sitzungen.'),
        h('li', h('b', 'Nicht in den Messwerten: '), 'Namen, Konto-IDs, Titel, Antworten, IP-Adressen und Geräte.'),
        h('li', 'Die Werte dienen nur dem technischen Betrieb (z. B. bei Störungen nachfragen können), nicht der Leistungs- oder Verhaltenskontrolle.')))
  );
  // alle 10 s neu laden – nur solange der Tab sichtbar ist (beim Zurückwechseln lädt show() neu)
  clearTimeout(loadTimer);
  const tick = () => { if (sec.hidden || !sec.isConnected) return; if (document.hidden || sec.querySelector('.ld-spark:hover')) loadTimer = setTimeout(tick, 10e3); else loadView(sec); };
  loadTimer = setTimeout(tick, 10e3);
}
// ===================================================== Organisationen (Admins und Leitungen), siehe orgs.js
/** Angemeldet über den Einladungs-Link einer Organisation gekommen: nachfragen und beitreten */
async function joinByCode(code) {
  let o;
  try { o = await api('/api/orgs/join', { body: { code, dry: true } }); } catch { toast('Du bist schon angemeldet.'); return; }
  if (o.member) { toast(`Du bist schon in „${o.name}“.`); return; }
  if (!(await confirmBox(`„${o.name}“ beitreten? Mitglieder einer Organisation sehen sich gegenseitig und können Präsentationen teilen und gemeinsam bearbeiten.`, 'Beitreten', { safe: true }))) return;
  try {
    await api('/api/orgs/join', { body: { code } });
    user = await api('/api/me');
    toast(`Du bist jetzt in „${o.name}“.`, 'ok');
  } catch (e) { toast(e.message, 'error'); }
}
/** Einladung groß zeigen und drucken (QR-Code, Link, Code) */
function printInviteSheet(sub, url, code) {
  const svg = qrSvg(url, { ecc: 'M', margin: 2 }).outerHTML;
  const esc = (x) => String(x).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const w = window.open('', '_blank');
  if (!w) { toast('Bitte Pop-ups für diese Seite erlauben.', 'error'); return; }
  w.document.write(`<!doctype html><html lang="de"><head><meta charset="utf-8"><title>QuizE – Einladung</title>
<style>body{font-family:system-ui,sans-serif;text-align:center;padding:40px 20px;color:#16181d}svg{width:min(70vw,380px);height:auto}h1{margin:0 0 6px}p{margin:8px 0}.u{word-break:break-all;color:#555}.c{font-size:1.3rem;letter-spacing:.08em}</style></head>
<body><h1>QuizE · ${esc(user.schoolName || '')}</h1><p>${esc(tx(sub))}</p>${svg}<p class="u">${esc(url)}</p><p class="c">Registrierungscode: <b>${esc(code)}</b></p></body></html>`);
  w.document.close();
  w.focus();
  setTimeout(() => w.print(), 300);
}
/** Warnungen zum QR-Code für Gast-Sitzungen: im Fenster, auf dem Ausdruck und bei der Organisation */
const guestQrRules = () => [
  'Nicht ins Netz stellen: nicht auf Webseiten, in Chats oder sozialen Medien, auch nicht als Foto.',
  'Nur in einem abgeschlossenen Raum aufhängen, zu dem nur Berechtigte Zutritt haben. Nicht in Fluren oder anderen öffentlich zugänglichen Bereichen.',
  'Nicht an Unbefugte weitergeben und nicht am Beamer zeigen.',
  'In falsche Hände geraten? Sofort unter „Gast-Sitzungen“ den Schlüssel ändern und dabei die laufenden Sitzungen beenden. Der alte QR-Code gilt dann nicht mehr.',
];
const guestQrRisk = (o) => `Dieser QR-Code ist so geheim wie der Schlüssel. Wer ihn scannt, kann ohne Konto Sitzungen für „${o.name}“ starten und eigene Inhalte zeigen.`;
const guestQrWarn = (o) => h('div.adm-warn.guest-qr-warn', { role: 'note' }, h('p', icon('warning'), ' ', guestQrRisk(o)), h('ul', guestQrRules().map((x) => h('li', x))));
/** QR-Code, mit dem sich Geräte für Gast-Sitzungen einer Organisation verbinden. Erst auf Wunsch zu sehen, ohne Link zum Kopieren */
function guestQrDialog(o) {
  modal((close) => [
    h('h2', 'Mit dem Session-Server verbinden'),
    h('p.muted', o.name + ' · ' + new URL(o.guestUrl).host),
    guestQrWarn(o),
    h('div.guest-qr', qrSvg(o.guestUrl, { ecc: 'M', margin: 2 })),
    h('p', 'Mit der Kamera oder in der QuizE-App scannen und „Verbinden“ wählen. Der Schlüssel muss nicht eingegeben werden.'),
    h('div.row-between', h('button.btn', { type: 'button', onclick: () => printGuestQr(o) }, icon('printer'), ' Drucken'),
      h('button.btn.primary', { type: 'button', onclick: close }, 'Fertig')),
  ]);
}
function printGuestQr(o) {
  const svg = qrSvg(o.guestUrl, { ecc: 'M', margin: 2 }).outerHTML;
  const esc = (x) => String(x).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const w = window.open('', '_blank');
  if (!w) { toast('Bitte Pop-ups für diese Seite erlauben.', 'error'); return; }
  const t = { title: 'Mit dem Session-Server verbinden', secret: 'Vertraulich – nur für Berechtigte', how: 'Mit der Kamera oder in der QuizE-App scannen und „Verbinden“ wählen.' };
  w.document.write(`<!doctype html><html lang="${document.documentElement.lang}"><head><meta charset="utf-8"><title>QuizE</title>
<style>body{font-family:system-ui,sans-serif;text-align:center;padding:24px 20px;color:#16181d}svg{width:min(60vw,320px);height:auto}h1{margin:0 0 6px}p{margin:8px 0}.w{max-width:600px;margin:16px auto 0;padding:12px 18px;border:3px solid #b45309;border-radius:12px;text-align:left}.w ul{margin:8px 0 0;padding-left:20px}.w li{margin:4px 0}.w b{font-size:1.15rem}</style></head>
<body><h1>${esc(t.title)}</h1><p>${esc(o.name)} · ${esc(new URL(o.guestUrl).host)}</p>${svg}<p>${esc(t.how)}</p><div class="w"><b>⚠ ${esc(t.secret)}</b><p>${esc(guestQrRisk(o))}</p><ul>${guestQrRules().map((x) => `<li>${esc(x)}</li>`).join('')}</ul></div></body></html>`);
  w.document.close();
  w.focus();
  setTimeout(() => w.print(), 300);
}
/**
 * Reiterleiste: items = [[Schlüssel, Beschriftung, Anzahl?, data-tour?]], pick(Schlüssel) zeigt den Inhalt.
 * Pfeiltasten, Pos1 und Ende wechseln den Reiter. Rückgabe mit .set(Schlüssel), ohne pick aufzurufen.
 */
function tabStrip(cls, label, items, cur, pick) {
  const btns = items.map(([k, text, count, tour]) => h('button', { type: 'button', role: 'tab', 'data-key': k, 'data-tour': tour || null, onclick: () => { if (k !== cur) { bar.set(k); pick(k); } } },
    h('span', text), count == null ? null : h('span.adm-count', String(count))));
  const bar = h('div.adm-tabs' + cls, { role: 'tablist', 'aria-label': label }, ...btns);
  bar.set = (k) => {
    cur = k;
    for (const b of btns) {
      const on = b.dataset.key === k;
      b.classList.toggle('on', on);
      b.setAttribute('aria-selected', String(on));
      b.tabIndex = on ? 0 : -1;
    }
  };
  bar.addEventListener('keydown', (e) => {
    const i = items.findIndex(([k]) => k === cur);
    const j = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: items.length - 1 }[e.key];
    if (j == null) return;
    e.preventDefault();
    const b = btns[(j + items.length) % items.length];
    b.click();
    b.focus();
  });
  bar.set(cur);
  return bar;
}
/** IP-Adressen und Bereiche für Laien: prüfen, „von – bis“ in Netze umrechnen (CIDR), verständlich beschreiben */
const IP = (() => {
  const v4 = (s) => { const p = String(s).trim().split('.'); return p.length === 4 && p.every((x) => /^(0|[1-9]\d{0,2})$/.test(x) && +x < 256) ? p.reduce((n, x) => n * 256 + +x, 0) : null; };
  const v6 = (s) => { if (!String(s).includes(':')) return false; try { return !!new URL(`http://[${String(s).trim()}]/`); } catch { return false; } };
  const text = (n) => [n / 2 ** 24, n / 2 ** 16, n / 256, n].map((x) => Math.floor(x) % 256).join('.');
  /** Eintrag prüfen → normierter Eintrag oder null ('192.0.2.7/24' → '192.0.2.0/24') */
  function clean(s) {
    const [ip, bits, ...more] = String(s).trim().split('/');
    if (more.length || (bits !== undefined && !/^(0|[1-9]\d{0,2})$/.test(bits))) return null;
    const n = v4(ip);
    if (n != null) { if (bits === undefined) return text(n); if (+bits > 32) return null; const size = 2 ** (32 - bits); return `${text(Math.floor(n / size) * size)}/${bits}`; }
    return v6(ip) && !(+bits > 128) ? ip.toLowerCase() + (bits === undefined ? '' : '/' + bits) : null;
  }
  /** Von – Bis → möglichst wenige Netze; null = ungültig */
  function range(from, to) {
    let a = v4(from); const b = v4(to), out = [];
    if (a == null || b == null || a > b) return null;
    while (a <= b) {
      let bits = 32;
      while (bits > 0 && a % 2 ** (33 - bits) === 0 && a + 2 ** (33 - bits) - 1 <= b) bits--;
      out.push(bits === 32 ? text(a) : `${text(a)}/${bits}`);
      a += 2 ** (32 - bits);
    }
    return out;
  }
  /** Größe eines Eintrags: { from, to, count } (nur IPv4-Bereiche) */
  function span(e) {
    const [ip, bits] = e.split('/'), n = v4(ip);
    if (n == null || bits === undefined || +bits === 32) return null;
    const count = 2 ** (32 - bits);
    return { from: text(n), to: text(n + count - 1), count };
  }
  function describe(e) {
    const s = span(e);
    if (s) return `${s.from} bis ${s.to} · ${s.count.toLocaleString('de-DE')} Adressen`;
    if (!e.includes(':')) return 'einzelne Adresse';
    return !e.includes('/') ? 'einzelne Adresse (IPv6)' : e.endsWith('/64') ? 'ein Internetanschluss (IPv6)' : 'Bereich (IPv6)';
  }
  const wide = (e) => { const s = span(e); return s ? s.count > 65536 : /:.*\/([0-9]|[1-3]\d|4[0-7])$/.test(e); };
  return { v4, clean, range, describe, wide };
})();
/** Kurze Liste erlaubter Netze; empty = Text, wenn keine eingetragen sind */
const ipSummary = (list, empty) => (list.length
  ? h('ul.ip-chips', ...list.map((e) => h('li', h('code', e), h('small', IP.describe(e)))))
  : h('p.muted', empty));
/** Dialog „Netze“: Adressen und Bereiche einzeln hinzufügen, statt sie zu tippen wie im Handbuch */
function ipDialog({ title, ips, suggest, onSave }) {
  modal((close) => {
    let list = [...ips], kind = 'one';
    const err = h('div.error-msg', { role: 'alert' });
    const items = h('ul.ip-list', { 'data-tour': 'ips.list' });
    const note = h('p.ip-note', { role: 'status' });
    const fields = h('div.ip-fields');
    const field = (name, label, ph) => h('label.field', h('span', label), h('input.input', { name, placeholder: ph, autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false', inputmode: 'text', oninput: check, onkeydown: (e) => { if (e.key === 'Enter') { e.preventDefault(); add(); } } }));
    const val = (n) => (fields.querySelector(`[name=${n}]`)?.value || '').trim();
    /** Was wird hinzugefügt? → { add: [...], text } oder { error } */
    function parse() {
      if (kind === 'one') {
        const v = val('ip');
        if (!v) return {};
        const c = v.includes('/') ? null : IP.clean(v);
        return c ? { add: [c], text: `Das ist ${IP.describe(c)}.` } : { error: v.includes('/') ? 'Das ist ein Bereich. Wechsle oben zu „Bereich“.' : 'Das ist keine gültige Adresse. Sie sieht zum Beispiel so aus: 192.0.2.10' };
      }
      const from = val('from'), to = val('to');
      if (!from) return {};
      if (!to) { const c = from.includes('/') && IP.clean(from); return c ? { add: [c], text: `Umfasst ${IP.describe(c)}.` } : { error: 'Trage auch die letzte Adresse ein.' }; }
      const r = IP.range(from, to);
      if (!r) return { error: IP.v4(from) != null && IP.v4(to) != null ? 'Die erste Adresse muss kleiner sein als die letzte.' : 'Bereiche gehen von einer Adresse wie 192.0.2.1 bis zu einer wie 192.0.2.254.' };
      const count = IP.v4(to) - IP.v4(from) + 1;
      return { add: r, text: `Das sind ${count.toLocaleString('de-DE')} Adressen${r.length > 1 ? `, gespeichert als ${r.length} Netze` : ''}.` };
    }
    function check() {
      const p = parse();
      note.textContent = p.error || p.text || '';
      note.classList.toggle('bad', !!p.error);
    }
    function add() {
      const p = parse();
      if (p.error || !p.add) { note.textContent = p.error || 'Trage zuerst eine Adresse ein.'; note.classList.add('bad'); return; }
      const next = [...new Set([...list, ...p.add])];
      if (next.length > 50) { note.textContent = 'Mehr als 50 Einträge gehen nicht. Nimm größere Bereiche.'; note.classList.add('bad'); return; }
      list = next; drawFields(); drawList();
    }
    function drawFields() {
      fields.replaceChildren(...(kind === 'one' ? [field('ip', 'Adresse', 'z. B. 192.0.2.10')]
        : [field('from', 'Von', 'z. B. 192.0.2.1'), field('to', 'Bis', 'z. B. 192.0.2.254')]));
      note.textContent = kind === 'range' ? 'Du hast eine Kurzform wie 192.0.2.0/24? Trage sie bei „Von“ ein und lass „Bis“ leer.' : '';
      note.classList.remove('bad');
    }
    function drawList() {
      items.replaceChildren(...(list.length ? list.map((e) => h('li' + (IP.wide(e) ? '.wide' : ''),
        h('span.ip-ic', icon(e.includes('/') ? 'groups' : 'monitor')),
        h('span.ip-txt', h('b', e), h('small', IP.describe(e) + (IP.wide(e) ? ' – sehr groß, bitte prüfen' : ''))),
        h('button.btn.icon.ghost', { type: 'button', title: 'Entfernen', 'aria-label': `${e} entfernen`, onclick: () => { list = list.filter((x) => x !== e); drawList(); } }, icon('trash'))))
        : [h('li.empty', 'Noch nichts eingetragen – es gilt keine Grenze.')]));
      mine.hidden = list.includes(suggest);
    }
    const mine = h('div.ip-mine', { 'data-tour': 'ips.mine' },
      h('div', h('b', 'Dein Netz: '), h('code', suggest), h('small', 'Bist du gerade ‹im WLAN der Schule›, ist das die richtige Adresse. Zu Hause ist es deine eigene.')),
      h('button.btn', { type: 'button', onclick: () => { list = [...new Set([...list, suggest])]; drawList(); } }, icon('plus'), ' Mein Netz übernehmen'));
    const save = async (e) => {
      e.preventDefault(); err.textContent = '';
      const p = parse();
      if (p.add) { add(); } // noch getippt, aber nicht „Hinzufügen“ gedrückt
      try { await onSave(list); close(); } catch (x) { err.textContent = x.message; }
    };
    drawFields(); drawList();
    return [h('h2', icon('lock'), ' ' + title),
      h('form.ip-form', { novalidate: true, onsubmit: save },
        items, mine,
        h('div.ip-new', { 'data-tour': 'ips.new' },
          h('div', seg([['one', 'Einzelne Adresse'], ['range', 'Bereich']], kind, (k) => { kind = k; drawFields(); })),
          fields, note,
          h('button.btn', { type: 'button', onclick: add }, icon('plus'), ' Hinzufügen')),
        err,
        h('div.row-between', { style: { justifyContent: 'flex-end', gap: '8px' } },
          h('button.btn', { type: 'button', onclick: close }, 'Abbrechen'),
          h('button.btn.primary', { type: 'submit', 'data-tour': 'ips.save' }, 'Speichern')))];
  }, { tour: 'ips' });
}
/** Kachel einer Organisation: Logo oder Symbol; color gibt es nur für Admins */
const orgTile = (o) => h('span.org-card-ic' + (o.logo ? '.pic' : ''), { style: o.color ? (o.logo ? { borderColor: o.color } : { background: o.color, color: textOn(o.color) }) : null }, o.logo ? h('img', { src: mediaUrl(o.logo), alt: '' }) : icon('groups'));
/** Liste der Organisationen zum Öffnen (Verwaltung und Leitungen mit mehreren) */
const orgList = (list, open) => h('div.org-list', { 'data-tour': 'org.list' }, ...list.map((o) => h('button.org-card', { type: 'button', onclick: () => open(o.id) },
  orgTile(o),
  h('span.org-card-txt', h('b', o.name, o.isDefault ? h('span.adm-badge.soft', 'Standard') : null),
    h('small.muted', `${o.count} ${o.count === 1 ? 'Mitglied' : 'Mitglieder'} · ${o.leads.length ? 'Leitung: ' + o.leads.join(', ') : 'noch keine Leitung'}`)),
  icon('next'))));
/**
 * Eine Organisation verwalten, in Reitern: Mitglieder, Einladen (eigener Link/QR-Code), Gast-Sitzungen, Netz (IP-Grenzen), Datenschutz (Fehlerheft erlauben), Aussehen (Logo, für Admins auch die Farbe).
 * opts: { onBack (zur Liste), onChange(o), onRemoved, asLead: Admin sieht die Ansicht der Leitung, onAsLead }
 */
/** Auswahl „Art der Organisation“: bestimmt die Bezeichnungen für ihre Mitglieder (words.js) */
const orgTypeSelect = (value, attrs = {}) => h('select.input', { name: 'orgType', 'aria-label': 'Art der Organisation', ...attrs },
  ...Object.entries(Words.KINDS).map(([k, label]) => h('option', { value: k, selected: k === value }, label)));
/** Auswahl „Sprache“ einer Organisation: Standard für ihre Mitglieder und Sitzungen (lang.js) */
const orgLangSelect = (value, attrs = {}) => h('select.input', { name: 'orgLang', 'aria-label': 'Sprache', ...attrs },
  ...Lang.list.map((l) => h('option', { value: l, selected: l === value }, Lang.name(l))));
const ORG_LANG_HINT = 'Standard für Mitglieder und alle, die an ihren Sitzungen teilnehmen. Jede Person kann an ihrem Gerät eine andere Sprache wählen.';
const ORG_TYPE_HINT = 'Danach richten sich die Bezeichnungen für Mitglieder und Teilnehmende: Lehrkräfte und Schüler:innen, Lehrende und Studierende oder neutral.';
async function orgPanel(box, oid, opts = {}) {
  let o;
  try { o = await api('/api/orgs/' + oid); } catch (e) { box.replaceChildren(h('p.ai-err', e.message)); return; }
  const admin = !!o.admin && !opts.asLead;
  let sec = 'mitglieder';
  const changed = (next) => { if (next) o = next; draw(); if (opts.onChange) opts.onChange(o); };
  const act = async (fn, msg) => { try { const r = await fn(); changed(r && r.members ? r : null); if (msg) toast(msg, 'ok'); } catch (e) { toast(e.message, 'error'); } };
  const sub = `Code scannen und Konto in „${o.name}“ anlegen oder beitreten`;
  async function newCode() {
    if (!(await confirmBox(`Neuen Einladungs-Code für „${o.name}“ erzeugen? Der bisherige Link und QR-Code gelten dann nicht mehr. Wer schon dabei ist, bleibt.`, 'Neuen Code erzeugen'))) return;
    try { Object.assign(o, await api(`/api/orgs/${o.id}/code`, { body: {} })); changed(); toast('Neuer Code: ' + o.code, 'ok'); } catch (e) { toast(e.message, 'error'); }
  }
  async function rename() {
    const name = await nameDialog([icon('edit'), ' Organisation umbenennen'], { value: o.name, label: 'Name', maxlength: 80 });
    if (name && name !== o.name) act(() => api('/api/orgs/' + o.id, { method: 'PUT', body: { name } }), 'Umbenannt.');
  }
  async function remove() {
    if (!(await confirmBox(`„${o.name}“ löschen? Die Konten bleiben mit allen Präsentationen erhalten. Wer in keiner anderen Organisation ist, ist danach isoliert – Teilen und Zusammenarbeit mit den bisherigen Mitgliedern ruhen.`, 'Löschen'))) return;
    try { await api('/api/orgs/' + o.id, { method: 'DELETE' }); toast('Organisation gelöscht.', 'ok'); if (opts.onRemoved) opts.onRemoved(); } catch (e) { toast(e.message, 'error'); }
  }
  const setLead = (m, on) => act(() => api(`/api/orgs/${o.id}/members/${m.id}`, { method: 'PUT', body: { lead: on } }), on ? `${m.name} leitet jetzt „${o.name}“.` : `${m.name} ist keine Leitung mehr.`);
  async function removeMember(m) {
    if (!(await confirmBox(`${m.me ? 'Dich' : m.name} aus „${o.name}“ entfernen? Das Konto bleibt erhalten.${m.orgs <= 1 ? ' Es ist danach in keiner Organisation mehr (isoliert).' : ''}`, 'Entfernen'))) return;
    act(() => api(`/api/orgs/${o.id}/members/${m.id}`, { method: 'DELETE' }), `${m.name} entfernt.`);
  }
  async function resetPw(m) {
    if (!(await confirmBox(`${m.name} ein neues Passwort per E-Mail an ${m.email} schicken? Das bisherige Passwort gilt dann nicht mehr, alle Geräte werden abgemeldet.`, 'Neues Passwort senden'))) return;
    try { await api(`/api/orgs/${o.id}/members/${m.id}/reset`, { body: {} }); toast(`Neues Passwort an ${m.email} geschickt.`, 'ok'); } catch (e) { toast(e.message, 'error'); }
  }
  let query = '';
  /** Mitglieder mit Suche. Hinzufügen kann niemand: Wer dazugehört, tritt selbst über QR-Code oder Link bei – so bleiben Konten anderer unsichtbar. */
  function memberBox() {
    const list = h('div.adm-list', { 'data-tour': 'org.members', 'aria-live': 'polite' });
    const search = h('input.input.adm-search', { type: 'search', value: query, placeholder: 'Name oder E-Mail suchen …', 'aria-label': 'Mitglieder durchsuchen' });
    const fill = () => {
      const q = query.trim().toLowerCase(), hits = o.members.filter((m) => !q || `${m.name} ${m.email}`.toLowerCase().includes(q));
      list.replaceChildren(...(hits.length ? hits.map(memberRow) : [h('p.muted.adm-none', q ? 'Kein Mitglied gefunden.' : 'Noch niemand dabei.')]));
    };
    search.addEventListener('input', () => { query = search.value; fill(); });
    fill();
    return [h('div.org-find', { 'data-tour': 'org.find' }, search, h('p.muted', 'Neue Mitglieder treten selbst bei: über den QR-Code oder Link unter „Einladen“.')), list];
  }
  function memberRow(m) {
    const items = admin ? [
      m.lead ? [icon('chevrons-down'), 'Leitung entziehen', () => setLead(m, false)] : [icon('star'), 'Zur Leitung ernennen', () => setLead(m, true)],
      null,
      [icon('log-out'), 'Aus der Organisation entfernen', () => removeMember(m), true],
    ] : m.lead || m.admin ? null : [
      o.mail ? [icon('key-round'), 'Neues Passwort senden', () => resetPw(m)] : null,
      [icon('log-out'), 'Aus der Organisation entfernen', () => removeMember(m), true],
    ].filter(Boolean);
    return h('div.adm-row',
      personAva(m.id, m.name),
      h('div.adm-who',
        h('div.adm-name', h('b', m.name, m.me ? ' (du)' : ''), m.lead ? h('span.adm-badge', 'Leitung') : null, m.admin ? h('span.adm-badge.soft', 'Admin') : null),
        h('div.muted', m.email),
        h('small.muted', `zuletzt angemeldet ${dayDE(m.lastLoginAt)} · ${m.surveys} ${m.surveys === 1 ? 'Präsentation' : 'Präsentationen'}`)),
      items && items.length ? h('button.btn.icon', { type: 'button', title: 'Aktionen für ' + m.name, 'aria-label': 'Aktionen für ' + m.name, 'aria-haspopup': 'menu', onclick: (e) => menuAt(e.currentTarget, items) }, icon('ellipsis')) : null);
  }
  /** Gast-Sitzungen dieser Organisation: Schlüssel, Grenzen und erlaubte Adressen */
  function guestBox() {
    const g = o.guest;
    if (!g) return null;
    const err = h('div.error-msg', { role: 'alert' });
    const put = async (body, msg) => {
      err.textContent = '';
      try { const r = await api(`/api/orgs/${o.id}/guest`, { method: 'PUT', body }); changed(r); toast(msg + (r.mailed ? ' Die Leitung bekommt eine E-Mail.' : ''), 'ok'); return true; } catch (e) { err.textContent = e.message; return false; }
    };
    const key = h('input.input', { name: 'guestKey', maxlength: 64, autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false', placeholder: 'Mindestens 10 Zeichen', 'aria-label': g.key ? 'Neuer Schlüssel' : 'Schlüssel' });
    const random = () => {
      const abc = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789', out = [];
      while (out.length < 12) for (const b of crypto.getRandomValues(new Uint8Array(24))) if (b < 248 && out.length < 12) out.push(abc[b % 31]);
      key.value = out.join('').match(/.{4}/g).join('-');
      key.select();
    };
    const saveKey = async (e) => {
      e.preventDefault();
      const v = key.value.trim();
      if (v.length < 10) { err.textContent = 'Der Schlüssel braucht mindestens 10 Zeichen.'; key.focus(); return; }
      const sure = g.key ? await confirmBox('Schlüssel ändern? Alle Geräte müssen beim nächsten Start den neuen Schlüssel eingeben oder den neuen QR-Code scannen. Der bisherige QR-Code gilt dann nicht mehr.', 'Schlüssel ändern', { check: 'Alle laufenden Gast-Sitzungen sofort beenden und die Geräte abmelden' }) : {};
      if (!sure) return;
      // bleibt nach dem Speichern im Feld stehen, zum Weitergeben
      if (await put({ key: v, end: !!sure.checked }, 'Schlüssel gespeichert. Notiere ihn jetzt, später siehst du nur noch Anfang und Ende.')) { const f = box.querySelector('[name=guestKey]'); if (f) f.value = v; }
    };
    const removeKey = async () => {
      if (await confirmBox('Schlüssel entfernen? Dann kann niemand mehr Gast-Sitzungen dieser Organisation starten. Laufende Gast-Sitzungen enden sofort.', 'Schlüssel entfernen')) put({ key: '' }, 'Schlüssel entfernt.');
    };
    const editIps = () => ipDialog({ title: 'Netze für Gast-Sitzungen', ips: g.ips, suggest: g.suggest, onSave: async (ips) => { changed(await api(`/api/orgs/${o.id}/guest`, { method: 'PUT', body: { ips } })); toast('Erlaubte Netze gespeichert.', 'ok'); } });
    /** Grenze als Zahl speichern; 0 schaltet aus und beendet laufende Sitzungen, deshalb mit Rückfrage. k: 'cap' (nur Admins) oder 'max' */
    const saveLimit = async (k, v) => {
      if (v === 0 && !(await confirmBox(`Gast-Sitzungen für „${o.name}“ ausschalten? Laufende Gast-Sitzungen dieser Organisation enden sofort. Der Schlüssel bleibt gespeichert.`, 'Ausschalten'))) return;
      put({ [k]: v }, v === 0 ? 'Gast-Sitzungen für diese Organisation ausgeschaltet.' : 'Grenze gespeichert.');
    };
    const limitForm = (k, label, value, top, placeholder, ...more) => {
      const input = h('input.input', { type: 'number', name: 'guest-' + k, min: 0, max: top, step: 1, inputmode: 'numeric', value: value ?? '', placeholder });
      return h('form.org-limit', { novalidate: true, onsubmit: (e) => {
        e.preventDefault();
        const raw = input.value.trim(), n = Number(raw);
        if (input.validity.badInput || (raw === '' ? k === 'cap' : !Number.isInteger(n) || n < 0 || n > top)) { err.textContent = `Bitte eine ganze Zahl von 0 bis ${top} eingeben.`; input.focus(); return; }
        saveLimit(k, raw === '' ? null : n);
      } }, h('label.field', h('span', label), input), h('button.btn', { type: 'submit' }, 'Speichern'), ...more);
    };
    const limitBox = () => h('div.org-nets', { 'data-tour': 'org.limit' }, h('b', 'Gleichzeitige Gast-Sitzungen'),
      h('p', g.limit ? `Bis zu ${g.limit} gleichzeitig erlaubt.` : 'Ausgeschaltet: Niemand kann Gast-Sitzungen dieser Organisation starten.'),
      admin ? limitForm('cap', 'Obergrenze (nur Admins)', g.cap, g.top, '',
        g.cap ? h('button.btn', { type: 'button', onclick: () => saveLimit('cap', 0) }, 'Ganz ausschalten') : h('button.btn.primary', { type: 'button', onclick: () => saveLimit('cap', 5) }, 'Einschalten')) : null,
      g.cap ? limitForm('max', 'Eigene Grenze der Organisation', g.max === null ? null : Math.min(g.max, g.cap), g.cap, `wie Obergrenze (${g.cap})`) : null,
      h('p.muted', !g.cap ? (admin ? 'Solange die Obergrenze 0 ist, kann auch die Leitung nichts einschalten.' : 'Eine Admin hat Gast-Sitzungen für diese Organisation ausgeschaltet. Nur sie kann sie wieder einschalten.')
        : admin ? 'Die Leitung kann ihre eigene Grenze bis zur Obergrenze wählen. 0 schaltet Gast-Sitzungen aus.' : `Du kannst bis zu ${g.cap} einstellen, die Obergrenze legt eine Admin fest. 0 schaltet Gast-Sitzungen aus.`));
    // Gerade verbunden: alle 10 Sekunden neu, solange der Reiter zu sehen ist
    const now = h('p', { 'data-tour': 'org.now' });
    const drawNow = ({ sessions, devices, pupils }) => now.replaceChildren(h('b', 'Gerade verbunden: '), `${devices} ${devices === 1 ? 'Gerät nutzt' : 'Geräte nutzen'} den Gast-Zugang${devices ? ` · ${pupils} Teilnehmende · ${sessions} von ${g.limit} Sitzungen` : ''}`);
    drawNow(g.now);
    const timer = setInterval(async () => {
      if (!box.isConnected || !box.contains(now)) return clearInterval(timer);
      if (!now.checkVisibility() || document.hidden) return;
      try { drawNow(await api(`/api/orgs/${o.id}/guest-now`)); } catch { /* beim nächsten Mal */ }
    }, 10e3);
    return h('div.org-guest',
      g.on ? null : h('p.adm-warn', icon('warning'), admin ? ' Gast-Sitzungen sind für die ganze Plattform ausgeschaltet. Einschalten unter Verwaltung → Plattform.' : ' Gast-Sitzungen sind für die ganze Plattform ausgeschaltet. Einschalten kann sie nur eine Admin.'),
      h('p', h('b', 'Schlüssel: '), g.key ? [g.hint ? h('code.org-hint', { title: 'Die ersten und letzten zwei Zeichen' }, g.hint) : null, `${g.hint ? ' · ' : ''}festgelegt am ${dayDE(g.at)}`] : 'noch keiner'),
      g.weak ? h('p.adm-warn', icon('warning'), ' Dieser Schlüssel ist leicht zu erraten. Bitte lege einen neuen fest, zum Beispiel mit „Zufällig“.') : null,
      now,
      h('form.org-add', { 'data-tour': 'org.key', novalidate: true, onsubmit: saveKey }, key,
        h('button.btn', { type: 'button', onclick: random }, 'Zufällig'),
        h('button.btn.primary', { type: 'submit' }, g.key ? 'Schlüssel ändern' : 'Schlüssel festlegen'),
        g.key ? h('button.btn', { type: 'button', onclick: removeKey }, 'Schlüssel entfernen') : null),
      g.on && g.limit && o.guestUrl ? h('div.org-nets', h('b', 'QR-Code zum Verbinden'),
        h('p', 'Geräte verbinden sich damit, ohne dass jemand den Schlüssel eintippt.'), guestQrWarn(o),
        h('button.btn', { type: 'button', onclick: () => guestQrDialog(o) }, icon('qr'), ' QR-Code anzeigen')) : null,
      limitBox(),
      h('div.org-nets', { 'data-tour': 'org.ips' }, h('b', 'Gast-Sitzungen nur aus diesen Netzen'), ipSummary(g.ips, 'Keine Grenze: Gast-Sitzungen gehen von überall.'),
        h('button.btn', { type: 'button', onclick: editIps }, icon('edit'), g.ips.length ? ' Netze bearbeiten' : ' Netze eintragen')),
      err);
  }
  /** Netz der Organisation: Anmelden und Beitreten nur von dort (orgs.js) */
  function netBox() {
    const n = o.net;
    const err = h('div.error-msg', { role: 'alert' });
    const send = async (body) => changed(await api(`/api/orgs/${o.id}/net`, { method: 'PUT', body }));
    const edit = () => ipDialog({ title: 'Netze der Organisation', ips: n.ips, suggest: n.suggest, onSave: async (ips) => { await send({ ips }); toast(ips.length ? 'Netze gespeichert.' : 'Keine Netze mehr. Anmelden und Beitreten gehen wieder von überall.', 'ok'); } });
    const toggle = (key, label, sub, tour, on, off) => h('label.org-switch', { 'data-tour': tour },
      h('input', { type: 'checkbox', name: 'net-' + key, checked: n[key], disabled: !n.ips.length, onchange: async (e) => {
        err.textContent = '';
        try { await send({ [key]: e.target.checked }); toast(e.target.checked ? on : off, 'ok'); } catch (x) { e.target.checked = !e.target.checked; err.textContent = x.message; }
      } }),
      h('span', h('b', label), h('small', sub)));
    return h('div.org-net',
      h('div.org-nets', { 'data-tour': 'org.net' }, h('b', 'Netze der Organisation'), ipSummary(n.ips, 'Noch keine eingetragen. Trage zum Beispiel ‹das Netz der Schule› ein, dann kannst du unten festlegen, was nur von dort geht.'),
        h('button.btn', { type: 'button', onclick: edit }, icon('edit'), n.ips.length ? ' Netze bearbeiten' : ' Netze eintragen')),
      n.ips.length && !n.here ? h('p.adm-warn', icon('warning'), ' Dein Gerät ist gerade in keinem dieser Netze.') : null,
      toggle('login', 'Anmelden nur aus diesen Netzen', 'Mitglieder melden sich nur dort an, im Browser und in der App. Wer draußen ist, wird abgemeldet. Admins sind ausgenommen.', 'org.netlogin', 'Anmelden geht jetzt nur noch aus diesen Netzen.', 'Anmelden geht wieder von überall.'),
      toggle('join', 'Beitreten nur aus diesen Netzen', 'Strengste Stufe: ‹Schülerinnen und Schüler› treten Sitzungen dieser Organisation nur dort bei. Übungen im eigenen Tempo gehen dann zu Hause nicht.', 'org.netjoin', 'Beitreten geht jetzt nur noch aus diesen Netzen.', 'Beitreten geht wieder von überall.'),
      err);
  }
  /** Datenschutz: Fehlerheft erlauben (ändern nur Admins, die Leitung sieht den Stand) */
  function dataBox() {
    const err = h('div.error-msg', { role: 'alert' });
    const set = async (e) => {
      const el = e.target, on = el.checked;
      err.textContent = '';
      if (!on && !await confirmBox(`Fehlerheft für „${o.name}“ abschalten? In laufenden Sitzungen und Tabellen-Spielen der Mitglieder endet es sofort, gesammelte Fehler werden gelöscht. Übersichten ohne Namen in beendeten Sitzungen verschwinden spätestens nach 24 Stunden.`, 'Abschalten')) { el.checked = true; return; }
      try {
        changed(await api('/api/orgs/' + o.id, { method: 'PUT', body: { errors: on } }));
        toast(on ? 'Fehlerheft ist wieder erlaubt.' : 'Fehlerheft ist abgeschaltet.', 'ok');
        try { user = await api('/api/me'); } catch { /* beim nächsten Laden */ }
      } catch (x) { el.checked = !on; err.textContent = x.message; }
    };
    return h('div.org-net',
      h('label.org-switch', { 'data-tour': 'org.errors' },
        h('input', { type: 'checkbox', name: 'orgErrors', checked: o.errors, disabled: !admin, onchange: set }),
        h('span', h('b', 'Fehlerheft erlauben'), h('small', 'Mitglieder können es beim Start einer Sitzung oder eines Tabellen-Spiels einschalten. Abgeschaltet fehlt der Schalter, und niemand sammelt Fehler einzelner Personen. Das gilt auch für Gast-Sitzungen dieser Organisation. Fehlvorstellungen in Fragen lassen sich weiterhin anlegen, von Hand oder mit KI.'),
          admin ? null : h('small', 'Ändern können das nur Admins.'))),
      err);
  }
  /** Logo (Admins und Leitung) und Farbe (nur Admins) */
  function lookBox() {
    const err = h('div.error-msg', { role: 'alert' });
    const call = async (path, req, msg) => {
      err.textContent = '';
      try { changed(await api(`/api/orgs/${o.id}${path}`, req)); toast(msg, 'ok'); } catch (e) { err.textContent = e.message; }
      if (path === '/logo') { try { user.orgs = (await api('/api/me')).orgs; } catch { /* beim nächsten Laden */ } } // Ladebild zeigt gleich das neue
    };
    const rights = h('input', { type: 'checkbox', name: 'logoRights', onchange: () => { pick.disabled = !rights.checked; } });
    const file = h('input', { type: 'file', name: 'logoFile', hidden: true, accept: 'image/png,image/jpeg,image/webp,image/svg+xml', onchange: async () => {
      const f = file.files[0];
      file.value = '';
      if (!f) return;
      try {
        const svg = f.type === 'image/svg+xml';
        if (svg && f.size > 1024 * 1024) throw new Error('Das Logo ist zu groß (max. 1 MB).');
        if (!svg && !/^image\/(png|jpeg|webp)$/.test(f.type)) throw new Error('Bitte ein Bild im Format PNG, JPG, WebP oder SVG wählen.');
        await call('/logo', { body: { data: await (svg ? blobToDataUrl(f) : prepareImage(f, 800, 400 * 1024)), rights: rights.checked } }, 'Logo gespeichert.');
      } catch (e) { err.textContent = e.message; }
    } });
    const pick = h('button.btn.primary', { type: 'button', disabled: true, onclick: () => file.click() }, icon('image'), o.logo ? ' Anderes Logo hochladen' : ' Logo hochladen');
    const drop = async () => { if (await confirmBox(`Logo von „${o.name}“ entfernen?`, 'Entfernen')) call('/logo', { method: 'DELETE' }, 'Logo entfernt.'); };
    const color = admin ? h('input', { type: 'color', name: 'orgColor', value: o.color, 'aria-label': 'Farbe der Organisation',
      oninput: () => Object.assign(sample.style, { background: color.value, color: textOn(color.value) }),
      onchange: () => call('', { method: 'PUT', body: { color: color.value } }, 'Farbe gespeichert.') }) : null;
    const sample = admin ? h('span.org-chip', { style: { background: o.color, color: textOn(o.color) } }, o.name) : null;
    return h('div.org-look',
      h('div.org-logo-row', { 'data-tour': 'org.logo' },
        h('div.org-logo', o.logo ? h('img', { src: mediaUrl(o.logo), alt: `Logo von ${o.name}` }) : h('span.muted', 'Noch kein Logo')),
        h('div.org-logo-form',
          h('label.org-rights', rights, h('span', 'Ich habe die Rechte, dieses Logo hochzuladen und in QuizE zu zeigen.')),
          h('div.adm-acts', pick, o.logo ? h('button.btn', { type: 'button', onclick: drop }, icon('trash'), ' Logo entfernen') : null), file)),
      admin ? h('label.org-color', { 'data-tour': 'org.type' }, h('b', 'Art der Organisation'), orgTypeSelect(o.type, { style: { width: 'auto' },
        onchange: async (e) => {
          await call('', { method: 'PUT', body: { type: e.target.value } }, 'Gespeichert. Mitglieder sehen die neuen Bezeichnungen beim nächsten Laden.');
          try { user = await api('/api/me'); } catch { /* beim nächsten Laden */ }
        } }), h('small.muted', ORG_TYPE_HINT)) : null,
      admin && Lang.list.length > 1 ? h('label.org-color', { 'data-tour': 'org.lang' }, h('b', 'Sprache'), orgLangSelect(o.lang, { style: { width: 'auto' },
        onchange: async (e) => {
          await call('', { method: 'PUT', body: { lang: e.target.value } }, 'Gespeichert. Die Sprache gilt beim nächsten Laden.');
          try { user = await api('/api/me'); Lang.follow(user.lang); } catch { /* beim nächsten Laden */ }
        } }), h('small.muted', ORG_LANG_HINT)) : null,
      admin ? h('label.org-color', { 'data-tour': 'org.color' }, h('b', 'Farbe in der Verwaltung'), color, sample) : null,
      err);
  }
  function inviteBox() {
    const link = h('input.input', { readonly: true, value: o.inviteUrl, 'aria-label': 'Einladungs-Link der Organisation' });
    return h('div.adm-invite.org-invite', { 'data-tour': 'org.invite' },
      h('button.adm-qr', { type: 'button', title: 'Groß zeigen und drucken', onclick: () => printInviteSheet(sub, o.inviteUrl, o.code) }, qrSvg(o.inviteUrl, { ecc: 'M', margin: 2 })),
      h('div.adm-inv-txt',
        h('div.share-link', link, copyButton(() => o.inviteUrl)),
        h('p.adm-code', 'Registrierungscode: ', h('b', o.code)),
        h('div.adm-acts',
          h('button.btn', { type: 'button', onclick: () => printInviteSheet(sub, o.inviteUrl, o.code) }, icon('printer'), ' Groß zeigen / drucken'),
          h('button.btn', { type: 'button', 'data-tour': 'org.code', onclick: newCode }, icon('reset'), ' Neuen Code erzeugen'))));
  }
  function draw() {
    const leads = o.members.filter((m) => m.lead).map((m) => m.name);
    const pane = (...c) => h('div.org-pane', { role: 'tabpanel' }, ...c);
    const panes = {
      mitglieder: pane(...memberBox()),
      einladen: pane(inviteBox()),
      gast: pane(guestBox()),
      netz: pane(netBox()),
      daten: pane(dataBox()),
      aussehen: pane(lookBox()),
    };
    const show = (k) => { sec = k; for (const [key, el] of Object.entries(panes)) el.hidden = key !== k; };
    const tabs = [['mitglieder', /*@title*/'Mitglieder', o.members.length, 'org.s1'], ['einladen', 'Einladen', null, 'org.s2'], ['gast', 'Gast-Sitzungen', null, 'org.s3'], ['netz', 'Netz', null, 'org.s5'], ['daten', 'Datenschutz', null, 'org.s6'], ['aussehen', 'Aussehen', null, 'org.s4']];
    for (const [k, label] of tabs) panes[k].setAttribute('aria-label', label);
    show(sec);
    box.replaceChildren(
      opts.onBack ? h('button.inline-link.org-back', { type: 'button', 'data-tour': 'org.all', onclick: opts.onBack }, icon('arrowLeft'), ' Alle Organisationen') : '',
      h('div.adm-head',
        h('div.org-line',
          h('h2', o.logo ? h('img.org-h-logo', { src: mediaUrl(o.logo), alt: '' }) : icon('groups'), ' ', o.name, o.isDefault ? h('span.adm-badge.soft', { title: 'Ihre Sprache gilt vor dem Anmelden. Neue Organisationen übernehmen Art und Sprache.' }, 'Standard') : null),
          h('p.muted', `${Words.KINDS[o.type] && o.type !== 'other' ? Words.KINDS[o.type] + ' · ' : ''}${o.members.length} ${o.members.length === 1 ? 'Mitglied' : 'Mitglieder'} · ${leads.length ? 'Leitung: ' + leads.join(', ') : 'noch keine Leitung'}`)),
        admin ? h('div.org-head-acts', opts.onAsLead ? h('button.btn', { type: 'button', 'data-tour': 'org.aslead', title: 'So sieht die Leitung diese Organisation', onclick: opts.onAsLead }, icon('eye'), ' Als Leitung ansehen') : null,
        h('button.btn.icon', { type: 'button', 'data-tour': 'org.edit', title: 'Organisation bearbeiten', 'aria-label': 'Organisation bearbeiten', 'aria-haspopup': 'menu', onclick: (e) => menuAt(e.currentTarget, [
          [icon('edit'), 'Umbenennen', rename],
          ...(o.isDefault ? [] : [[icon('star'), 'Als Standard festlegen', () => act(() => api('/api/orgs/' + o.id, { method: 'PUT', body: { isDefault: true } }), `„${o.name}“ ist jetzt der Standard.`)]]),
          null,
          [icon('trash'), 'Organisation löschen', remove, true],
        ]) }, icon('ellipsis'))) : h('button.btn', { type: 'button', 'data-tour': 'org.rename', onclick: rename }, icon('edit'), ' Umbenennen')),
      tabStrip('.org-secs', 'Bereiche der Organisation', tabs, sec, show),
      ...Object.values(panes));
  }
  draw();
}
/**
 * Für Leitungen: eigene Organisationen verwalten – #/org/<id>.
 * Admins sehen hier dieselbe Ansicht zum Ausprobieren (nur die gewählte Organisation) und kommen über den Hinweis oben zurück.
 */
async function orgLeadView(oid) {
  const asLead = !!user.admin;
  if (asLead && !oid) return go('#/admin/orgs');
  const main = h('main.t-wrap.admin.plastic', h('div.spinner'));
  view(topbar(null, 'orgs'), main);
  let list;
  try { list = await api('/api/orgs'); } catch (e) { main.replaceChildren(h('p.ai-err', e.message)); return; }
  if (asLead) {
    list = list.filter((o) => o.id === oid);
    if (!list.length) { toast('Diese Organisation gibt es nicht (mehr).'); return go('#/admin/orgs'); }
  }
  if (!list.length) { toast('Du leitest keine Organisation.'); return go('#/'); }
  let cur = null;
  const sec = h('section.card.adm-sec');
  /** id = null: Liste (nur bei mehreren) */
  function open(id) {
    cur = id;
    history.replaceState(null, '', '#/org' + (id ? '/' + id : ''));
    if (!id) return sec.replaceChildren(orgList(list, open));
    const box = h('div', h('div.spinner'));
    sec.replaceChildren(box);
    orgPanel(box, id, { asLead, onBack: list.length > 1 ? () => open(null) : null,
      onChange: (o) => Object.assign(list.find((x) => x.id === o.id), { name: o.name, logo: o.logo, count: o.members.length, leads: o.members.filter((m) => m.lead).map((m) => m.name) }) });
  }
  main.replaceChildren(
    asLead ? h('div.org-aslead', { role: 'status' }, icon('eye'),
      h('span', h('b', 'Ansicht der Leitung. '), 'Änderungen werden wirklich gespeichert.'),
      h('button.btn.primary', { type: 'button', 'data-tour': 'org.back', onclick: () => go('#/admin/orgs/' + cur) }, icon('arrowLeft'), ' Zurück zur Admin-Ansicht')) : '',
    h('div.row-between', { style: { marginBottom: '14px' } }, h('h1', icon('groups'), list.length > 1 ? ' Meine Organisationen' : ' Meine Organisation'), h('a.btn', { href: '#/' }, icon('arrowLeft'), ' Zur Übersicht')),
    sec);
  open(list.some((o) => o.id === oid) ? oid : list.length > 1 ? null : list[0].id);
}
/** Verwaltung → Sperren: gemeldete Bilder und Präsentationen finden, prüfen, sperren und wieder freigeben */
// ---- Verwaltung → Sicherheit: falsche Schlüssel, Sperren und Angriffsmodus (keyguard.js auf dem Server)
const SEC_SCOPE = { guest: 'Gast-Schlüssel', host: 'Startschlüssel' };
/** Lage aus dem Bericht: Angriff läuft, Auffälligkeiten der letzten 7 Tage oder nichts */
function securityState(d) {
  if (!d) return null;
  if (d.attack) return ['off', 'Angriffsmodus aktiv'];
  if (d.orgs.some((o) => o.weak)) return ['half', 'Leicht zu erratender Gast-Schlüssel'];
  const week = Date.now() - 7 * 864e5;
  return d.events.some((e) => e.at > week) ? ['half', 'Auffälligkeiten in den letzten 7 Tagen'] : null;
}
/** sec = Bereich, d = Bericht (/api/admin/security), go(k) = anderen Bereich der Verwaltung öffnen, done(d) = neuer Bericht */
function securityView(sec, d, go, done) {
  const title = h('h2', icon('lock-keyhole'), ' Sicherheit');
  if (!d) { sec.replaceChildren(title, h('p.ai-err', 'Der Bericht ließ sich nicht laden.')); return; }
  const week = Date.now() - 7 * 864e5, recent = d.events.filter((e) => e.at > week);
  const locks = recent.filter((e) => e.kind === 'lock'), attacks = recent.filter((e) => e.kind === 'attack');
  const lastDays = d.days.slice(0, 7), sum = (k) => lastDays.reduce((a, x) => a + Object.values(x).reduce((b, c) => b + (typeof c === 'object' ? c[k] || 0 : 0), 0), 0);
  const outside = locks.filter((e) => !e.inside).length, inside = locks.length - outside;
  const open = d.orgs.filter((o) => !o.ips);

  const issues = [];
  if (d.attack) issues.push(`Angriffsmodus bis ${ldTime(d.attack.until)} Uhr (${SEC_SCOPE[d.attack.scope] || d.attack.scope})`);
  if (attacks.length && !d.attack) issues.push(`${ldNum(attacks.length)}× Angriffsmodus in den letzten 7 Tagen`);
  if (locks.length) issues.push(locks.length === 1 ? '1 Sperre in den letzten 7 Tagen' : `${ldNum(locks.length)} Sperren in den letzten 7 Tagen`);
  const status = h('div.ld-status' + (issues.length ? '.warn' : ''), { role: 'status' }, icon(issues.length ? 'warning' : 'check'),
    h('span', h('b', issues.length ? 'Auffällig: ' : 'Alles in Ordnung. '), issues.length ? issues.join(' · ') : 'In den letzten 7 Tagen wurde niemand wegen falscher Schlüssel gesperrt.'));
  const tiles = h('div.ld-tiles',
    ldTile('Falsche Schlüssel', ldNum(sum('fail')), 'letzte 7 Tage', sum('fail') > 50),
    ldTile('Richtige Schlüssel', ldNum(sum('ok')), 'letzte 7 Tage'),
    ldTile('Gerade gesperrt', d.locked === 1 ? '1 Netz' : `${ldNum(d.locked)} Netze`, 'Sperre endet von selbst', d.locked > 0),
    ldTile('Bekannte Netze', ldNum(d.known), 'mit richtigem Start in 30 Tagen'));

  // Was tun? Nur die Hinweise, die zur Lage passen
  const todo = [];
  const weak = d.orgs.filter((o) => o.weak);
  if (weak.length) todo.push(h('li', h('b', 'Leicht zu erratende Schlüssel ändern: '), `${weak.map((o) => o.name).join(', ')}. Diese Schlüssel stammen von vor der Prüfung und sind zu einfach. `,
    h('button.inline-link', { type: 'button', onclick: () => go('orgs') }, 'Zu den Organisationen')));
  if (d.guestSessions && open.length) todo.push(h('li', h('b', 'Auf die Netze der Organisationen begrenzen. '),
    `Ohne Begrenzung kann jeder im Internet Gast-Schlüssel ausprobieren: ${open.map((o) => o.name).join(', ')}. Mit erlaubten Adressen prüft QuizE Schlüssel von anderswo gar nicht erst. `,
    h('button.inline-link', { type: 'button', onclick: () => go('orgs') }, 'Zu den Organisationen')));
  if (d.guestSessions) todo.push(h('li', h('b', 'Gast-Sitzungen ausschalten, '), 'wenn sie gerade niemand braucht oder die Angriffe anhalten. Laufende Gast-Sitzungen enden dann sofort. ',
    h('button.inline-link', { type: 'button', onclick: () => go('schule') }, 'Zu Plattform → Gast-Sitzungen')));
  if (inside) todo.push(h('li', h('b', 'Sperren aus bekannten Netzen: '), 'Dort wurde schon richtig gestartet. Die Versuche kommen also vermutlich von innen, etwa von Geräten ‹im Netz der Schule›. Eine Begrenzung der Adressen hilft dann nicht. Ändere den Schlüssel der Organisation und sprich den Fall an.'));
  todo.push(h('li', h('b', 'Dauerhaft sperren: '), 'Die Netze der Sperren stehen auch im Serverprotokoll. Dein Betrieb kann sie in der Firewall sperren.'));

  const what = (e) => e.kind === 'lock' ? `Gesperrt für ${e.min} min (${e.level}. Sperre)`
    : e.kind === 'attack' ? `Angriffsmodus: ${ldNum(e.fails)} falsche Schlüssel in 10 Minuten von ${ldNum(e.nets)} Adressen`
    : 'Sehr viele Schlüssel auf einmal: Unbekannte Adressen mussten warten';
  const log = d.events.length ? h('div.ld-scroll', h('table.ld-table',
    h('thead', h('tr', h('th', 'Zeit'), h('th', 'Ereignis'), h('th', 'Bereich'), h('th', 'Netz'))),
    h('tbody', ...d.events.slice(0, 200).map((e) => h('tr',
      h('td', ldClock(e.at)), h('td' + (e.kind === 'attack' ? '.warn' : ''), what(e)), h('td', SEC_SCOPE[e.scope] || e.scope),
      h('td', e.net ? [h('code', e.net), e.inside ? h('small.muted', ' bekanntes Netz') : null] : '–'))))))
    : h('p.ld-empty.muted', 'Keine Einträge.');
  const days = d.days.length ? h('div.ld-scroll', h('table.ld-table',
    h('thead', h('tr', h('th', 'Tag'), h('th', 'Bereich'), h('th.num', 'Richtig'), h('th.num', 'Falsch'), h('th.num', 'Sperren'))),
    h('tbody', ...d.days.flatMap((x) => Object.entries(x).filter(([k]) => k !== 'day').map(([k, c]) => h('tr',
      h('td', ldDay(x.day + 'T12:00:00Z')), h('td', SEC_SCOPE[k] || k), h('td.num', ldNum(c.ok)), h('td.num' + (c.fail > 20 ? '.warn' : ''), ldNum(c.fail)), h('td.num', ldNum(c.lock))))))))
    : h('p.ld-empty.muted', 'Noch keine Schlüssel eingegeben.');
  const clear = h('button.btn', { type: 'button', onclick: async () => {
    if (!(await confirmBox('Protokoll und Tageszahlen leeren? Laufende Sperren und bekannte Netze bleiben.', 'Leeren'))) return;
    try { done(await api('/api/admin/security', { method: 'DELETE' })); toast('Protokoll geleert.', 'ok'); } catch (e) { toast(e.message, 'error'); }
  } }, icon('trash'), ' Protokoll leeren');
  const R = d.rules;
  sec.replaceChildren(title,
    h('p.muted', `Hier steht, wenn jemand Schlüssel für Gast-Sitzungen oder den Startschlüssel eines Session-Servers durchprobiert. Einträge verfallen nach ${R.keepDays} Tagen.`),
    status, tiles,
    h('h3', 'Was du tun kannst'), h('ul.ld-privacy', ...todo),
    h('h3', 'Protokoll'), log,
    h('h3', 'Schlüssel je Tag'), days,
    h('details.ld-routes', h('summary', 'So schützt QuizE die Schlüssel'),
      h('ul.ld-privacy',
        h('li', `Nach ${R.free} falschen Schlüsseln wird das Netz gesperrt: ${R.locks.join(', ')} Minuten, jedes Mal länger. Danach gibt es zwei neue Versuche. Richtige Schlüssel zählen nie.`),
        h('li', `Bekannte Netze (in den letzten 30 Tagen richtig gestartet, z. B. ‹das Netz der Schule›) haben ${R.freeKnown} Versuche.`),
        h('li', `Bei ${R.attack} falschen Schlüsseln in 10 Minuten von verschiedenen Adressen beginnt der Angriffsmodus: Unbekannte Netze haben 30 Minuten lang nur zwei Versuche. Alle Admins erhalten höchstens einmal am Tag eine E-Mail.`),
        h('li', 'Geräte, die schon gestartet haben, brauchen keinen Schlüssel und sind von Sperren nie betroffen.'))),
    h('div.adm-acts', clear));
}

async function blocksView(sec) {
  const found = h('div.blk-found', { 'aria-live': 'polite' }), list = h('div');
  const input = h('input', { name: 'q', maxlength: 500, placeholder: 'https://… oder 123456', autocomplete: 'off', spellcheck: false });
  const form = h('form.blk-find', { novalidate: true }, h('label.field', h('span', 'Gemeldeter Link oder Code'), input), h('button.btn.primary', { type: 'submit' }, icon('search'), ' Suchen'));
  const why = (b) => h('small.muted', `Gesperrt am ${new Date(b.at).toLocaleDateString('de-DE')} von ${b.by}. Grund: ${b.reason}`);
  /** Sperren (mit Grund) oder freigeben, danach alles neu zeichnen */
  async function set(kind, id, blocked, then) {
    let reason = '';
    if (blocked) {
      reason = await nameDialog(kind === 'deck' ? 'Präsentation sperren' : 'Bild sperren', { label: 'Grund (sieht auch die ‹Lehrkraft:Konto›)', placeholder: 'z. B. Rechteinhaber hat sich gemeldet', ok: 'Sperren', maxlength: 300, check: (v) => (v.length < 3 ? 'Bitte einen Grund angeben.' : ''),
        hint: h('p.muted', kind === 'deck' ? 'Laufende Sitzungen enden sofort. Starten und Teilen geht erst wieder, wenn du die Sperre aufhebst. Gelöscht wird nichts.' : 'Statt des Bildes erscheint überall ein Platzhalter. Auf Geräten, die es schon geladen haben, kann es noch etwa eine Minute oder bis zum Neuladen zu sehen sein.') });
      if (!reason) return;
    } else if (!(await confirmBox(kind === 'deck' ? 'Präsentation wieder freigeben?' : 'Bild wieder freigeben?', 'Freigeben', { safe: true }))) return;
    try { drawList(await api('/api/admin/blocks', { method: 'PUT', body: { kind, id, blocked, reason } })); toast(blocked ? 'Gesperrt.' : 'Freigegeben.', 'ok'); if (then) await then(); }
    catch (e) { toast(e.message, 'error'); }
  }
  const toggle = (kind, id, blocked, then) => h('button.btn.sm' + (blocked ? '' : '.danger'), { type: 'button', onclick: () => set(kind, id, !blocked, then) }, blocked ? 'Freigeben' : 'Sperren');
  const deckRow = (d, then) => h('div.adm-row', h('div.adm-who', h('b', plain(d.title) || 'Ohne Titel'), h('small.muted', [d.teacher, d.group, d.email].filter(Boolean).join(' · ')), d.blocked ? why(d.blocked) : null),
    h('button.btn.sm', { type: 'button', onclick: () => look(d.id, then) }, icon('eye'), ' Ansehen'), toggle('deck', d.id, d.blocked, then));
  const imageRow = (x, then) => h('div.adm-row', h('img.blk-img', { src: mediaUrl(x.id) + '&b=' + (x.blocked ? x.blocked.at : 0), alt: '' }),
    h('div.adm-who', h('b', 'Bild'), x.used ? h('small.muted', x.used.length ? 'In: ' + x.used.map((u) => `${plain(u.title)} (${u.teacher})`).join(', ') : 'In keiner Präsentation') : null, x.blocked ? why(x.blocked) : null), toggle('image', x.id, x.blocked, then));
  function drawList(r) {
    const rows = [...r.decks.map((d) => deckRow(d, search)), ...r.images.map((x) => imageRow(x, search))];
    list.replaceChildren(h('h3', 'Aktuelle Sperren'), rows.length ? h('div.adm-list', rows) : h('p.muted', 'Zurzeit ist nichts gesperrt.'));
  }
  async function search() {
    if (!input.value.trim()) return found.replaceChildren();
    try {
      const r = await api('/api/admin/blocks/find', { body: { q: input.value } });
      const rows = [r.image ? imageRow(r.image, search) : null, ...r.decks.map((d) => deckRow(d, search))].filter(Boolean);
      found.replaceChildren(rows.length ? h('div.adm-list', rows) : h('p.muted', 'Nichts gefunden. Bitte Link oder Code prüfen. Sitzungscodes gelten nur, solange die Sitzung besteht.'));
    } catch (e) { found.replaceChildren(h('p.ai-err', e.message)); }
  }
  /** Folien und Bilder der gemeldeten Präsentation zeigen, ohne private Notizen */
  async function look(id, then) {
    let s;
    try { s = await api('/api/admin/decks/' + id); } catch (e) { return toast(e.message, 'error'); }
    if (usesMath(s.questions)) await loadKatex();
    let at = 0;
    modal((close) => {
      const again = () => { close(); return Promise.all([look(id, then), then && then()]); };
      const frame = h('div.pv-frame'), pos = h('span', { 'aria-live': 'polite' });
      const step = (d, ic, label) => h('button.btn.icon', { type: 'button', title: label, 'aria-label': label, onclick: () => turn(d) }, icon(ic));
      const prev = step(-1, 'prev', 'Vorherige Folie'), next = step(1, 'next', 'Nächste Folie');
      function turn(d) {
        at = Math.max(0, Math.min(s.questions.length - 1, at + d));
        frame.replaceChildren(miniStage(s.questions[at], { theme: s.theme, design: s.design }));
        pos.textContent = `${at + 1} von ${s.questions.length}`;
        prev.disabled = at === 0; next.disabled = at === s.questions.length - 1;
      }
      if (s.questions.length) turn(0);
      return [h('h2', plain(s.title) || 'Ohne Titel'), h('p.muted', `Von ${s.teacher} · Das Ansehen steht im Protokoll.`),
        s.questions.length ? h('div.inv-view', frame, h('div.inv-nav', prev, pos, next)) : null,
        s.images.length ? [h('h3', 'Bilder'), h('div.adm-list', s.images.map((x) => imageRow(x, again)))] : null,
        h('div.row-between', { style: { marginTop: '16px' } }, h('button.btn', { type: 'button', onclick: close }, 'Schließen'),
          h('button.btn' + (s.blocked ? '' : '.danger'), { type: 'button', onclick: () => set('deck', id, !s.blocked, again) }, s.blocked ? 'Präsentation freigeben' : 'Präsentation sperren'))].flat().filter(Boolean);
    });
  }
  form.addEventListener('submit', (e) => { e.preventDefault(); search(); });
  sec.replaceChildren(h('h2', icon('ban'), ' Bilder und Präsentationen sperren'),
    h('p.muted', 'Für gemeldete Verstöße, zum Beispiel gegen das Urheberrecht. Suche nach der Bildadresse, dem Link zum Teilen, der Editor-Adresse oder dem Code einer laufenden Sitzung. Jede Prüfung und Sperre steht mit deinem Namen im Protokoll.'),
    form, found, list);
  try { drawList(await api('/api/admin/blocks')); } catch (e) { list.replaceChildren(h('p.ai-err', e.message)); }
}

async function adminView(tab, sub) {
  if (!user.admin) return go(tab === 'orgs' && (user.orgs || []).some((o) => o.lead) ? '#/org' + (sub ? '/' + sub : '') : '#/');
  if (!ADMIN_TABS.some(([k]) => k === tab)) tab = 'konten';
  const main = h('main.t-wrap.admin.adm-wide.plastic', h('div.spinner'));
  // Titel der Seite im Aussehen der Reiter der Übersicht, der Weg zurück ganz links wie im Editor
  const top = topbar(h('div.top-tabs', h('h1.on', h('span.tab-ic', { 'aria-hidden': 'true' }, icon('settings')), h('span', 'Verwaltung'))), 'orgs'), help = top.querySelector('.tour-help'); // „?“ nur bei Organisationen (show)
  const back = h('a.btn.icon.ghost', { href: '#/', title: 'Zur Übersicht', 'aria-label': 'Zur Übersicht' }, icon('arrowLeft')), mark = top.firstChild;
  top.prepend(h('div.top-left', back, mark));
  if (help) help.hidden = tab !== 'orgs';
  view(top, main);
  let st, tl, lg, ol, sc;
  try { [st, tl, lg, ol, sc] = await Promise.all([api('/api/admin/settings'), api('/api/admin/teachers'), api('/api/admin/legal'), api('/api/orgs'), api('/api/admin/security').catch(() => null)]); }
  catch (e) { main.replaceChildren(h('p.ai-err', e.message)); return; }

  const invite = h('section.card.adm-sec');
  const people = h('section.card.adm-sec');
  const orgSec = h('section.card.adm-sec');
  const mailSec = h('section.card.adm-sec');
  const school = h('section.card.adm-sec');
  const legalSec = h('section.card.adm-sec');
  const blockSec = h('section.card.adm-sec');
  const allSec = h('section.card.adm-sec');
  const updSec = h('section.card.adm-sec');
  const featSec = h('section.card.adm-sec');
  let upd = null; // Stand des Updates (lädt nach, damit die Verwaltung nicht auf die Update-Adresse wartet)

  let feats = null, featBusy = ''; // Feature-Pakete; featBusy: Kennung des Pakets, 'check' oder 'upload'
  const isKarten = (id) => id === 'karten';
  const featName = (id) => (isKarten(id) ? 'Lernlandkarten' : `Lumas Stimme: ${Lang.name(id.slice(-2), document.documentElement.lang)}`);

  // Alles aktualisieren: erst die installierten Feature-Pakete, zuletzt QuizE selbst, weil es danach neu startet
  let allBusy = false, allNote = null; // allNote: Ergebnis des letzten Laufs
  /** Was aussteht: installierte Pakete mit neuerem Stand, QuizE und ob ihm am Server etwas fehlt. Neue Pakete zählen nicht */
  function outdated() {
    const quize = !!(upd && upd.enabled && !upd.error && upd.available && upd.latest), blocked = quize && (upd.requirements || []).some((p) => !p.ok);
    return { packs: feats && feats.enabled && !feats.error ? feats.packages.filter((p) => p.update) : [], quize: quize && !blocked, blocked };
  }
  function drawAll() {
    allSec.hidden = !!(upd && !upd.enabled);
    const { packs, quize, blocked } = outdated(), names = [...(quize ? [`QuizE ${upd.latest.version}`] : []), ...packs.map((p) => featName(p.id))];
    const failed = (upd && upd.error) || (feats && feats.error);
    allSec.replaceChildren(h('h2', icon('reset'), ' Alles aktualisieren'),
      h('p.muted', 'Bringt QuizE und alle installierten Feature-Pakete in einem Schritt auf den neuesten Stand. Pakete, die nicht installiert sind, kommen nicht dazu.'),
      names.length ? h('p', h('b', 'Verfügbar: '), names.join(', '))
        : !upd || !feats || failed || blocked || !upd.latest ? null : h('p', h('b.adm-ok', icon('check'), ' Alles ist auf dem neuesten Stand.')),
      blocked ? h('p.adm-warn', icon('warning'), ' QuizE selbst kann noch nicht aktualisiert werden. Was dem Server fehlt, steht unten.') : null,
      failed && !allBusy ? h('p.error-msg', { role: 'alert' }, icon('warning'), 'Die Suche nach Updates hat nicht ganz geklappt. Einzelheiten stehen unten.') : null,
      allNote ? h('p.error-msg', { role: 'alert' }, icon('warning'), allNote) : null,
      h('div.adm-acts', h('button.btn.primary', { type: 'button', disabled: !upd || allBusy || !!featBusy || !!upd.busy, onclick: updateAll }, icon('download'), allBusy ? ' Bitte warten …' : ' Alles aktualisieren')));
  }
  async function updateAll() {
    if (allBusy || featBusy || upd.busy) return;
    allBusy = true; allNote = null; drawUpdate(); drawFeats();
    try {
      // frisch suchen, damit auch gerade erst veröffentlichte Versionen dabei sind
      const [u, f] = await Promise.allSettled([api('/api/admin/update/check', { body: {} }), api('/api/admin/features/check', { body: {} })]);
      if (u.status === 'fulfilled') upd = u.value;
      if (f.status === 'fulfilled') feats = f.value;
      const lost = [u, f].find((x) => x.status === 'rejected');
      if (lost) { allNote = lost.reason.message; return; }
      drawUpdate(); drawFeats(); drawTabs();
      const { packs, quize } = outdated();
      if (!packs.length && !quize) return;
      const names = [...(quize ? [`QuizE ${upd.latest.version}`] : []), ...packs.map((p) => featName(p.id))].join(', ');
      if (!(await confirmBox(quize ? `Jetzt aktualisieren: ${names}? QuizE startet dabei kurz neu (ca. 10 Sekunden); Sitzungen und Daten bleiben erhalten.` : `Jetzt aktualisieren: ${names}?`, 'Aktualisieren', { safe: true }))) return;
      const part = (quize ? 50 : 100) / (packs.length || 1), base = packs.length ? 50 : 0;
      const pd = progressDialog('Alles wird aktualisiert', { plan: [...packs.map((p, i) => [p.id, featName(p.id), part * (i + 1), true]),
        ...(quize ? [['load', `QuizE ${upd.latest.version} laden`, base + (100 - base) * .7, true], ['install', 'Prüfen und installieren', upd.canRestart ? base + (100 - base) * .85 : 100], ...(upd.canRestart ? [['restart', 'QuizE startet neu', 100]] : [])] : [])] });
      const bad = [];
      for (const p of packs) {
        pd.step(p.id); pd.watch('/api/admin/features/progress');
        featBusy = p.id; drawFeats();
        try { feats = await api('/api/admin/features/install', { body: { id: p.id } }); } catch (e) { bad.push(`${featName(p.id)} (${e.message})`); }
        featBusy = '';
      }
      if (packs.length > bad.length) Luma.reload().catch(() => {});
      const failed = bad.length ? `Nicht aktualisiert: ${bad.join(', ')}` : '';
      allNote = failed || null; drawFeats();
      if (quize) { allBusy = false; drawFeats(); pd.step('load'); await runUpdate(pd, failed); } // zeigt seinen Stand selbst und lädt am Ende die Seite neu
      else if (failed) pd.fail(failed);
      else pd.done('Alle Feature-Pakete sind aktuell.');
    } finally { if (allBusy) { allBusy = false; drawUpdate(); drawFeats(); drawTabs(); } }
  }

  // Update: neue Version von der Update-Adresse laden und installieren, danach startet QuizE neu
  const fmtWhen = (t) => (t ? new Date(t).toLocaleString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—');
  /** Eine Anforderung des Updates (updater.js, requirements): erfüllt oder mit dem Weg dorthin */
  function needRow(p) {
    const mb = (n) => Math.floor(n / 1048576).toLocaleString('de-DE') + ' MB';
    const cmd = () => h('code', 'sudo bash install.sh');
    const [name, state, fix] = p.id === 'node' ? ['Node.js', `installiert: ${p.have}, nötig: ${p.need} oder neuer`,
        ['Per SSH im QuizE-Ordner ausführen, das aktualisiert auch Node.js: ', cmd()]]
      : p.id === 'space' ? ['Speicherplatz', `frei: ${mb(p.have)}, nötig: ${mb(p.need)}`, 'Auf dem Server Platz schaffen, zum Beispiel alte Sicherungen löschen.']
      : p.ok ? ['Schreibrechte', 'vorhanden'] : ['Schreibrechte', 'QuizE darf hier nicht schreiben: ' + p.dirs.join(', '), 'Der Ordner muss dem Benutzer gehören, unter dem QuizE läuft.'];
    return h('li' + (p.ok ? '.ok' : ''), h('span.upd-ic', { role: 'img', 'aria-label': p.ok ? 'Erfüllt' : 'Nicht erfüllt' }, icon(p.ok ? 'check' : 'warning')), h('b', name), h('span', state), p.ok ? null : h('small', fix));
  }
  function drawUpdate(note, missing) {
    drawAll();
    if (!upd) { updSec.replaceChildren(h('h2', icon('arrow-up'), ' Update'), h('div.spinner')); return; }
    const u = upd, L = u.latest, reqs = missing || u.requirements || [], needs = reqs.filter((p) => !p.ok);
    const err = h('div.error-msg', { role: 'alert' }, note || '');
    const checkBtn = h('button.btn', { type: 'button', disabled: !!u.busy || allBusy, onclick: async () => {
      checkBtn.disabled = true; checkBtn.textContent = 'Suche …';
      featCall('check'); // Feature-Pakete liegen an derselben Adresse
      try { upd = await api('/api/admin/update/check', { body: {} }); drawUpdate(); drawTabs(); } catch (e) { drawUpdate(e.message); }
    } }, icon('reset'), ' Jetzt nach Updates suchen');
    const installBtn = u.available && L && !needs.length ? h('button.btn', { type: 'button', disabled: !!u.busy || allBusy, onclick: () => installUpdate(installBtn, err) }, icon('download'), ` Version ${L.version} laden und installieren`) : null;
    updSec.replaceChildren(
      h('h2', icon('arrow-up'), ' Update'),
      h('div.upd-grid',
        h('div', h('small.muted', 'Installiert'), h('b', u.current)),
        h('div', h('small.muted', 'Neueste Version'), h('b', L ? L.version : '—'), L && L.date ? h('small.muted', ' vom ' + fmtWhen(L.date)) : null),
        h('div', h('small.muted', 'Zuletzt gesucht'), h('span', fmtWhen(u.checkedAt)))),
      !u.enabled ? h('p.muted', 'Updates sind in config.json abgeschaltet („updates“: false).')
        : u.error ? h('p.error-msg', icon('warning'), u.error)
        : u.available ? h('p', h('b', 'Ein Update ist verfügbar.'), ' Beim Installieren startet QuizE kurz neu (ca. 10 Sekunden). Laufende Sitzungen, Präsentationen und Konten bleiben erhalten; Teilnehmende verbinden sich von selbst wieder.')
        : L ? h('p', h('b.adm-ok', icon('check'), ' QuizE ist auf dem neuesten Stand.')) : h('p.muted', 'Noch nicht gesucht.'),
      u.available && L && L.notes ? h('div.upd-notes', h('small.muted', 'Was ist neu?'), ...L.notes.split(/\n+/).filter(Boolean).map((t) => h('p', t))) : null,
      reqs.length ? h('div.upd-needs' + (needs.length ? '.adm-warn' : ''), { role: needs.length ? 'alert' : null },
        needs.length ? h('b', icon('warning'), ' Vor dem Update muss Folgendes aktualisiert werden:') : h('b', 'Systemanforderungen: Der Server erfüllt alles.'),
        h('ul', [...needs, ...reqs.filter((p) => p.ok)].map(needRow)),
        !needs.length ? null : h('p', 'Bis dahin bleibt die jetzige Version aktiv, es wurde nichts geändert. Danach hier noch einmal nach Updates suchen oder die Datei erneut hochladen.')) : null,
      u.available && !needs.length && !u.canRestart ? h('p.adm-warn', icon('warning'), ' QuizE läuft hier nicht als Systemdienst und kann sich nicht selbst neu starten. Nach dem Installieren bitte von Hand neu starten.') : null,
      u.busy ? h('p.upd-step', h('span.spinner.sm'), ' ', u.step || 'Läuft …') : null,
      err,
      h('div.adm-acts', installBtn, u.enabled ? checkBtn : null),
      h('div.upd-upload',
        h('h3', icon('package'), ' Update-Datei hochladen'),
        h('p.muted', 'Für Server ohne Internetzugang oder wenn die automatische Suche nicht klappt: die Datei ', h('code', 'quize-<version>.update'),
          ' von der QuizE-Website herunterladen und hier hochladen.',
          u.bundleUrl && u.available ? [' ', h('a', { href: u.bundleUrl, download: '' }, `Version ${L.version} herunterladen`)] : null),
        h('div.adm-acts', fileIn, h('button.btn', { type: 'button', disabled: !!u.busy || allBusy, onclick: () => fileIn.click() }, icon('folder-open'), ' Datei wählen und installieren …'))),
      h('p.muted.upd-src', u.enabled ? ['Updates kommen von ', h('code', u.url), '. '] : '', 'Installiert wird nur, was mit dem Schlüssel von QuizE signiert ist.',
        u.last ? ` Letztes Update: ${u.last.from} → ${u.last.to} am ${fmtWhen(u.last.at)}${u.last.by ? ' von ' + u.last.by : ''}.` : ''));
  }
  // Datei-Upload: Inhalt als base64 in JSON (wie alle schreibenden Anfragen); prüft und installiert der Server
  const fileIn = h('input', { type: 'file', accept: '.update,.gz', hidden: true, onchange: async () => {
    const file = fileIn.files[0]; fileIn.value = '';
    if (!file) return;
    if (!/\.(update|tar\.gz)$/i.test(file.name)) { drawUpdate('Bitte die Datei „quize-<version>.update“ wählen.'); return; }
    if (file.size > 70 * 1024 * 1024) { drawUpdate('Die Datei ist zu groß für ein QuizE-Update.'); return; }
    // Die Kopfzeile der Datei reicht für die Systemanforderungen: Passt der Server nicht, wird gar nicht erst hochgeladen
    try {
      const [magic, line] = (await file.slice(0, 64 * 1024).text()).split('\n', 2);
      if (magic === 'QUIZE-UPDATE 1') {
        const r = await api('/api/admin/update/ready', { body: { manifest: JSON.parse(line) } });
        if (r.requirements.some((p) => !p.ok)) { drawUpdate('', r.requirements); return; }
        drawUpdate(); // Meldung zu einer früheren Datei weg
      }
    } catch (e) { drawUpdate(e instanceof SyntaxError ? 'Update-Datei ist beschädigt.' : e.message); return; }
    if (!(await confirmBox(`„${file.name}“ prüfen und installieren? QuizE startet dabei kurz neu (ca. 10 Sekunden); Sitzungen und Daten bleiben erhalten.`, 'Installieren'))) return;
    upd = { ...upd, busy: 'install', step: `Lade „${file.name}“ hoch …` }; drawUpdate();
    const pd = progressDialog('QuizE wird aktualisiert', { mode: 'send', restart: upd.canRestart });
    let r;
    try {
      const data = await new Promise((res, rej) => { const fr = new FileReader(); fr.onload = () => res(String(fr.result).replace(/^[^,]*,/, '')); fr.onerror = () => rej(new Error('Datei konnte nicht gelesen werden.')); fr.readAsDataURL(file); });
      r = await apiUpload('/api/admin/update/upload', { name: file.name, data }, (p) => { pd.load(p, file.size); if (p === 1) { upd = { ...upd, step: 'Prüfe und installiere …' }; drawUpdate(); } });
    } catch (e) { if (e.data?.problems) pd.close(); else pd.fail(e.message); try { upd = await api('/api/admin/update'); } catch { /* egal */ } const list = e.data?.problems; drawUpdate(list ? '' : e.message, list); return; }
    await afterInstall(r, pd);
  } });
  async function installUpdate(btn, err) {
    const L = upd.latest;
    if (!(await confirmBox(`QuizE auf Version ${L.version} aktualisieren? QuizE startet dabei kurz neu (ca. 10 Sekunden); Sitzungen und Daten bleiben erhalten.`, 'Installieren'))) return;
    btn.disabled = true; err.textContent = '';
    await runUpdate(progressDialog('QuizE wird aktualisiert', { mode: 'load', restart: upd.canRestart }));
  }
  /** QuizE laden und installieren. failed: was vorher bei „Alles aktualisieren“ nicht geklappt hat */
  async function runUpdate(pd, failed = '') {
    upd = { ...upd, busy: 'install', step: `Lade und installiere Version ${upd.latest.version} …` }; drawUpdate();
    pd.watch('/api/admin/update/progress');
    let r;
    try { r = await api('/api/admin/update/install', { body: {} }); }
    catch (e) { if (e.data?.problems) pd.close(); else pd.fail(e.message); try { upd = await api('/api/admin/update'); } catch { /* egal */ } const list = e.data?.problems; drawUpdate(list ? '' : e.message, list); return; }
    await afterInstall(r, pd, failed);
  }
  async function afterInstall(r, pd, failed = '') {
    if (!r.restart) { const text = `Version ${r.version} installiert – bitte QuizE neu starten.`; if (failed) pd.fail(text + ' ' + failed); else pd.done(text); upd = { ...upd, busy: '', step: '' }; drawUpdate(); return; }
    // auf den Neustart warten: sobald /api/version die neue Version meldet, Seite neu laden (dann gelten neue Dateien)
    upd = { ...upd, busy: 'restart', step: 'Installiert – QuizE startet neu …' }; drawUpdate();
    pd.step('restart');
    const until = Date.now() + 120e3;
    while (Date.now() < until) {
      await new Promise((res) => setTimeout(res, 1500));
      try {
        const v = await fetch(QZ.url('/api/version'), { cache: 'no-store' }).then((x) => (x.ok ? x.json() : null));
        if (v && v.version === r.version && failed) { pd.fail(`QuizE ${r.version} läuft.` + ' ' + failed, () => location.reload()); return; }
        if (v && v.version === r.version) { pd.done(`QuizE ${r.version} läuft.`); setTimeout(() => location.reload(), 1200); return; }
      } catch { /* noch nicht wieder da */ }
    }
    upd = { ...upd, busy: '', step: '' };
    const late = 'QuizE meldet sich nach 2 Minuten noch nicht mit der neuen Version. Bitte Seite neu laden; hilft das nicht, auf dem Server das Protokoll ansehen (journalctl -u quize-…).';
    drawUpdate(late); pd.fail(late);
  }
  api('/api/admin/update').then((u) => { upd = u; drawUpdate(); drawTabs(); }).catch((e) => { upd = { current: '?', enabled: true, error: e.message }; drawUpdate(); });

  // Feature-Pakete: große Zusätze wie Lumas Stimme, einzeln installierbar (features.js)
  function drawFeats(note) {
    drawAll();
    const head = [h('h2', icon('package'), ' Feature-Pakete'), h('p.muted', 'Zusätze, die nicht im Update stecken, damit es klein bleibt. QuizE läuft auch ohne sie. Installieren und Entfernen geht ohne Neustart.')];
    if (!feats) { featSec.replaceChildren(...head, note ? h('p.error-msg', { role: 'alert' }, icon('warning'), note) : h('div.spinner')); return; }
    const off = !!featBusy || allBusy, err = note || (feats.enabled ? feats.error : '');
    const size = (p) => Math.max(1, Math.round((p.offer && (p.update || !p.installed) ? p.offer : p.installed).size / 1048576)).toLocaleString('de-DE') + ' MB';
    const row = (p) => h('div.adm-row.feat-row', { 'data-feat': p.id },
      h('div.adm-who', h('b', featName(p.id)), h('small.muted', isKarten(p.id) ? 'Karten in allen Designs, für das Tabellen-Spiel und die Gliederung.' : 'Luma liest die Tutorials in dieser Sprache vor.'),
        h('small' + (p.installed && !p.update ? '.adm-ok' : '.muted'), featBusy === p.id ? [h('span.spinner.sm'), ' Bitte warten …']
          : `${p.update ? (isKarten(p.id) ? 'Neuere Karten verfügbar' : 'Neuere Aufnahmen verfügbar') : p.installed ? 'Installiert' : 'Nicht installiert'} · ${size(p)}`)),
      h('div.adm-acts',
        feats.enabled && p.offer && (p.update || !p.installed) ? h('button.btn.sm.primary', { type: 'button', disabled: off, onclick: () => featCall('install', { id: p.id }, p.installed ? 'Feature-Paket aktualisiert.' : 'Feature-Paket installiert.') }, icon('download'), p.installed ? ' Aktualisieren' : ' Installieren') : null,
        p.installed ? h('button.btn.sm', { type: 'button', disabled: off, onclick: async () => {
          if (await confirmBox(isKarten(p.id) ? 'Dieses Feature-Paket entfernen? Tabellen-Spiele und Gliederungen erscheinen dann als Liste. Du kannst es jederzeit wieder installieren.' : 'Dieses Feature-Paket entfernen? Luma schreibt ihre Texte dann nur noch. Du kannst es jederzeit wieder installieren.', 'Entfernen')) featCall('remove', { id: p.id }, 'Feature-Paket entfernt.');
        } }, 'Entfernen') : null));
    featSec.replaceChildren(...head,
      err ? h('p.error-msg', { role: 'alert' }, icon('warning'), err) : null,
      feats.packages.length ? h('div.adm-list', feats.packages.map(row))
        : featBusy === 'check' ? h('div.spinner') : err ? null : h('p.muted', feats.enabled ? 'Zurzeit werden keine Feature-Pakete angeboten.' : 'Die Online-Suche ist abgeschaltet. Pakete lassen sich als Datei hochladen.'),
      h('div.upd-upload',
        h('h3', 'Paket als Datei hochladen'),
        h('p.muted', 'Für Server ohne Internetzugang: die Datei mit der Endung ', h('code', '.feature'), ' von der QuizE-Website herunterladen und hier hochladen.'),
        h('div.adm-acts', featIn, h('button.btn', { type: 'button', disabled: off, onclick: () => featIn.click() }, icon('folder-open'), ' Paket wählen …'), featBusy === 'upload' ? h('span.upd-step', h('span.spinner.sm'), ' Lade hoch …') : null)));
  }
  async function featCall(what, body = {}, done) {
    if (featBusy || allBusy) return;
    allNote = null;
    featBusy = body.id || what;
    drawFeats();
    let note = '';
    const pd = what === 'install' || what === 'upload' ? progressDialog(what === 'upload' ? 'Feature-Paket wird installiert' : featName(body.id), { mode: what === 'upload' ? 'send' : 'load' }) : null;
    if (what === 'install') pd.watch('/api/admin/features/progress');
    try { feats = what === 'upload' ? await apiUpload('/api/admin/features/upload', body, (p) => pd.load(p, body.data.length * 3 / 4)) : await api('/api/admin/features/' + what, { body }); LearnMaps.use(feats); if (done) { if (pd) pd.done(done); else toast(done, 'ok'); Luma.reload().catch(() => {}); } } catch (e) { note = e.message; if (pd) pd.fail(note); }
    featBusy = '';
    drawFeats(note);
    drawTabs();
  }
  const featIn = h('input', { type: 'file', accept: '.feature', hidden: true, onchange: async () => {
    const file = featIn.files[0]; featIn.value = '';
    if (!file) return;
    if (!/\.feature$/i.test(file.name)) { drawFeats('Bitte eine Datei mit der Endung .feature wählen.'); return; }
    if (file.size > 60 * 1024 * 1024) { drawFeats('Feature-Paket ist zu groß.'); return; }
    let data;
    try { data = await new Promise((res, rej) => { const fr = new FileReader(); fr.onload = () => res(String(fr.result).replace(/^[^,]*,/, '')); fr.onerror = () => rej(new Error('Datei konnte nicht gelesen werden.')); fr.readAsDataURL(file); }); }
    catch (e) { drawFeats(e.message); return; }
    await featCall('upload', { data }, 'Feature-Paket installiert.');
  } });
  drawFeats();
  api('/api/admin/features').then((f) => { feats = f; drawFeats(); drawTabs(); }).catch((e) => drawFeats(e.message));

  // Allgemeine Einladung: legt immer isolierte Konten an; in eine Organisation führt nur deren eigener Link
  function inviteCard() {
    const link = h('input.input', { readonly: true, value: st.inviteUrl, 'aria-label': 'Einladungs-Link' });
    return h('div.adm-invite',
      h('button.adm-qr', { type: 'button', title: 'Groß zeigen und drucken', onclick: printInvite }, qrSvg(st.inviteUrl, { ecc: 'M', margin: 2 })),
      h('div.adm-inv-txt',
        h('p', 'Wer den QR-Code scannt oder den Link öffnet, kommt direkt zur Registrierung – der Registrierungscode ist schon eingetragen. ',
          st.mail.configured ? h('b', 'Nur noch Name und E-Mail ergänzen; das Passwort kommt per E-Mail.') : 'Es fehlen nur noch Name, E-Mail und ein selbst gewähltes Passwort.'),
        h('p', 'Keine Organisation: Wer sich über diesen Link registriert, nutzt QuizE allein (isoliert), bis die Person selbst einer Organisation beitritt, über deren QR-Code oder Link.'),
        !st.mail.configured ? h('p.muted', 'Mit eingerichtetem ', h('button.inline-link', { type: 'button', onclick: () => show('email') }, 'E-Mail-Versand'), ' entfällt das Passwort im Formular – QuizE schickt es per E-Mail und prüft so auch die Adresse.') : null,
        h('div.share-link', link, copyButton(() => st.inviteUrl)),
        h('p.adm-code', 'Registrierungscode: ', h('b', st.registrationCode)),
        h('div.adm-acts',
          h('button.btn', { type: 'button', onclick: printInvite }, icon('printer'), ' Groß zeigen / drucken'),
          h('button.btn', { type: 'button', onclick: newCode }, icon('reset'), ' Neuen Code erzeugen'))));
  }
  function drawInvite() {
    invite.replaceChildren(
      h('h2', icon('mail-open'), ' ‹Lehrkräfte› einladen'),
      inviteCard(),
      h('h3.adm-inv-h', icon('groups'), ' Einladungen der Organisationen'),
      ol.length ? h('div.org-qrs', ...ol.map((o) => h('div.org-qr',
        h('button.adm-qr', { type: 'button', title: 'Groß zeigen und drucken', 'aria-label': `QR-Code von „${o.name}“ groß zeigen und drucken`, onclick: () => printInviteSheet(`Code scannen und Konto in „${o.name}“ anlegen oder beitreten`, o.inviteUrl, o.code) }, qrSvg(o.inviteUrl, { ecc: 'M', margin: 2 })),
        h('div.org-qr-txt', h('b', o.name, o.isDefault ? h('span.adm-badge.soft', 'Standard') : null),
          h('small.muted', `${o.count} ${o.count === 1 ? 'Mitglied' : 'Mitglieder'} · Code `, h('b', o.code)),
          h('div.adm-acts', copyButton(() => o.inviteUrl, 'Link kopieren'),
            h('button.btn', { type: 'button', onclick: () => { orgOpen = o.id; show('orgs'); } }, 'Verwalten')))))) : h('p.muted', 'Noch keine Organisation – unter „Organisationen“ anlegen.'),
      h('p.muted', 'Wer sich über den Link einer Organisation registriert, ist gleich Mitglied. Wer schon ein Konto hat, öffnet denselben Link und tritt nach dem Anmelden bei. Leitungen sehen den Link ihrer Organisation unter „Meine Organisation“.'),
    );
  }
  async function newCode() {
    if (!(await confirmBox('Neuen Registrierungscode erzeugen? Der bisherige Code, Link und QR-Code gelten dann nicht mehr. Bestehende Konten bleiben.', 'Neuen Code erzeugen'))) return;
    try {
      const r = await api('/api/admin/code', { body: {} });
      st = { ...st, ...r };
      drawInvite();
      toast('Neuer Code: ' + r.registrationCode, 'ok');
    } catch (e) { toast(e.message, 'error'); }
  }
  function printInvite() { printInviteSheet('‹Lehrkräfte›: Code scannen und Konto anlegen', st.inviteUrl, st.registrationCode); }

  // Konten: Suche und Sortierung (pro Gerät gemerkt)
  let query = '';
  const SORTS = [['name', 'Name'], ['login', 'Zuletzt angemeldet'], ['new', 'Neueste zuerst'], ['surveys', 'Meiste Präsentationen'], ['storage', 'Meister Speicher']];
  const PAGE = 100; // so viele Konten auf einmal (bei sehr vielen bleibt die Seite flüssig)
  let shown = PAGE;
  const listBox = h('div.adm-list', { 'aria-live': 'polite' });
  const search = h('input.input.adm-search', { type: 'search', placeholder: 'Name oder E-Mail suchen …', 'aria-label': 'Konten durchsuchen' });
  search.addEventListener('input', () => { query = search.value.trim().toLowerCase(); shown = PAGE; drawRows(); });
  const sortSel = h('select.input.adm-sort', { 'aria-label': 'Sortieren' }, ...SORTS.map(([v, l]) => h('option', { value: v }, l)));
  sortSel.value = store.get('ms:admSort', 'name');
  sortSel.addEventListener('change', () => { store.set('ms:admSort', sortSel.value); drawRows(); });
  /** Hinweis an einem Konto: auf schmalen Bildschirmen nur das Symbol */
  const flag = (cls, ic, label, title) => h('span.adm-badge.acct-flag.' + cls, { title: `${label}: ${title}` }, icon(ic), h('span', label));
  /** Rechts im Eintrag steht der Wert, nach dem sortiert ist; ein fast voller Speicher geht vor */
  function accFact(t) {
    const by = sortSel.value;
    if (by === 'storage' || (t.quota && t.used >= t.quota * 0.9)) return storeMeter(t);
    const [value, label] = by === 'surveys' ? [t.surveys, t.surveys === 1 ? 'Präsentation' : 'Präsentationen'] : by === 'new' ? [dayDE(t.createdAt), 'dabei seit'] : [t.lastLoginAt ? dayDE(t.lastLoginAt) : 'nie', 'angemeldet'];
    return h('div.acct-fact' + (by === 'name' ? '.extra' : ''), h('b', String(value)), h('small', label));
  }
  /** Alles zu einem Konto, was in der Liste keinen Platz hat */
  function accountDialog(t) {
    const row = (label, value) => h('div', h('dt', label), h('dd', value));
    modal((close) => [h('h2', t.name),
      h('dl.acct-facts',
        row('E-Mail', t.email),
        row('Organisationen', t.orgs.length ? t.orgs.map((o) => o.lead ? `${o.name} (Leitung)` : o.name).join(', ') : 'Keine, das Konto ist isoliert'),
        row('Dabei seit', dayDE(t.createdAt)),
        row('Zuletzt angemeldet', t.lastLoginAt ? dayDE(t.lastLoginAt) : 'nie'),
        row('Präsentationen', String(t.surveys)),
        row('Speicher', `${fmtBytes(t.used)} / ${t.quota ? fmtBytes(t.quota) : '∞'}`),
        row('Authenticator-App', t.app2fa ? 'Eingerichtet' : 'Nicht eingerichtet'),
        row('Passkeys', t.passkeys ? 'Eingerichtet' : 'Nicht eingerichtet')),
      h('div.row-between', { style: { justifyContent: 'flex-end' } }, h('button.btn', { type: 'button', onclick: close }, 'Schließen'))]);
  }
  function drawRows() {
    const by = {
      name: (a, b) => a.name.localeCompare(b.name, 'de'),
      login: (a, b) => (b.lastLoginAt || 0) - (a.lastLoginAt || 0),
      new: (a, b) => (b.createdAt || 0) - (a.createdAt || 0),
      surveys: (a, b) => b.surveys - a.surveys,
      storage: (a, b) => b.used - a.used,
    }[sortSel.value] || ((a, b) => a.name.localeCompare(b.name, 'de'));
    const all = tl.teachers.filter((t) => !query || `${t.name} ${t.email}`.toLowerCase().includes(query)).sort(by);
    const list = all.slice(0, shown);
    const more = all.length > list.length ? h('button.btn.adm-more', { type: 'button', onclick: () => { shown += PAGE; drawRows(); } },
      `Weitere ${Math.min(PAGE, all.length - list.length)} anzeigen (${all.length - list.length} übrig)`) : null;
    listBox.replaceChildren(...(list.length ? list.map((t) => h('div.adm-row.acct-row',
      personAva(t.id, t.name),
      h('div.adm-who',
        h('div.acct-line', h('b', { title: t.name }, t.name, t.me ? ' (du)' : ''), t.admin ? h('span.adm-badge', 'Admin') : null,
          t.admin && !t.recovery ? flag('warn', 'mail', '2. E-Mail fehlt', 'Wird beim nächsten Öffnen von QuizE danach gefragt') : null,
          t.filesOff ? flag('off', 'ban', 'Upload gesperrt', 'Kann keine Dateien hochladen – nur Links teilen') : null,
          t.orgs.length ? null : flag('iso', 'lock', 'Isoliert', 'In keiner Organisation: nutzt QuizE allein – findet niemanden und wird nicht gefunden')),
        h('div.acct-line.acct-sub', h('span.acct-mail', { title: t.email }, t.email),
          t.orgs.length ? h('span.acct-orgs', { title: t.orgs.map((o) => o.name).join(', ') }, t.orgs.map((o) => h('span', h('i', { 'aria-hidden': 'true', style: { background: o.color } }), o.name))) : null)),
      accFact(t),
      h('button.btn.icon', {
        type: 'button', title: 'Aktionen für ' + t.name, 'aria-label': 'Aktionen für ' + t.name, 'aria-haspopup': 'menu',
        onclick: (e) => menuAt(e.currentTarget, [[icon('info'), 'Details', () => accountDialog(t)], null, ...(t.me ? [
          admins() <= MIN_ADMINS ? [icon('chevrons-down'), `Admin-Rechte abgeben (erst ab ${MIN_ADMINS + 1} Admins)`, () => toast(`Es braucht mindestens ${MIN_ADMINS} Admins – ernenne zuerst eine weitere, dann kannst du deine Admin-Rechte abgeben.`)]
            : [icon('chevrons-down'), 'Meine Admin-Rechte abgeben', () => setAdmin(t, false)],
          [icon('save'), 'Speicher-Kontingent ändern …', () => quotaDialog(t)],
          [t.filesOff ? icon('paperclip') : icon('ban'), t.filesOff ? 'Datei-Upload wieder erlauben' : 'Datei-Upload sperren (nur Links)', () => setFiles(t, !!t.filesOff)],
        ] : [
          t.admin ? [icon('chevrons-down'), 'Admin-Rechte entziehen', () => setAdmin(t, false)] : [icon('star'), 'Zur Admin ernennen', () => setAdmin(t, true)],
          [icon('mail'), 'E-Mail-Adresse ändern', () => changeEmail(t)],
          [icon('key-round'), 'Neues Passwort senden', () => (tl.mail ? resetPw(t) : (toast('Zuerst den E-Mail-Versand einrichten.'), show('email')))],
          ...(t.app2fa ? [[icon('lock-keyhole'), 'Authenticator-App zurücksetzen', () => resetApp(t)]] : []),
          ...(t.passkeys ? [[icon('fingerprint'), 'Passkeys entfernen', () => resetPasskeys(t)]] : []),
          [icon('save'), 'Speicher-Kontingent ändern …', () => quotaDialog(t)],
          [t.filesOff ? icon('paperclip') : icon('ban'), t.filesOff ? 'Datei-Upload wieder erlauben' : 'Datei-Upload sperren (nur Links)', () => setFiles(t, !!t.filesOff)],
          null,
          [icon('trash'), 'Konto löschen', () => removeTeacher(t), true],
        ])]),
      }, icon('ellipsis')))).concat(more || []) : [h('p.muted.adm-none', 'Kein Konto gefunden.')]));
  }
  // Speicher: Balken je Konto, Vorgabe der Schule, eigenes Kontingent je Konto
  const QUOTAS = [[250, '250 MB'], [500, '500 MB'], [1024, '1 GB'], [2048, '2 GB'], [5120, '5 GB'], [10240, '10 GB'], [0, 'Unbegrenzt']];
  const quotaLabel = (mb) => (QUOTAS.find(([v]) => v === mb) || [0, mb >= 1024 ? `${String(+(mb / 1024).toFixed(1)).replace('.', DEC)} GB` : `${mb} MB`])[1];
  function storeMeter(t) {
    const p = t.quota ? Math.min(1, t.used / t.quota) : 0;
    const lvl = !t.quota ? '' : p >= 1 ? '.full' : p >= 0.9 ? '.high' : '';
    return h('div.adm-store' + lvl, { title: `${fmtBytes(t.used)} belegt${t.quota ? ` von ${fmtBytes(t.quota)} (${Math.round(p * 100)} %)` : ' – unbegrenzt'}${t.quotaMB != null ? ' · eigenes Kontingent' : ''}` },
      h('div.adm-store-txt', h('b', fmtBytes(t.used)), h('span', t.quota ? ` / ${fmtBytes(t.quota)}` : ' / ∞'), t.quotaMB != null ? h('i', { 'aria-label': 'eigenes Kontingent' }, '•') : null),
      h('div.adm-store-bar', h('i', { style: { width: (t.quota ? Math.max(t.used ? 2 : 0, p * 100) : 0) + '%' } })));
  }
  // ---- Organisationen: Liste, anlegen, eine verwalten (orgPanel)
  let orgOpen = sub || null; // geöffnete Organisation, null = Liste
  let orgShown = null; // schon geladene Organisation
  async function reloadOrgs() { try { ol = await api('/api/orgs'); } catch { /* bleibt */ } orgShown = null; drawOrgs(); drawTabs(); drawSchool(); }
  async function reloadTeachers() { try { tl = await api('/api/admin/teachers'); } catch { /* bleibt */ } drawPeople(); if (!orgOpen) drawOrgs(); }
  async function newOrg() {
    const base = ol.find((o) => o.isDefault) || ol[0] || { type: 'school', lang: Lang.now };
    const type = orgTypeSelect(base.type), lang = orgLangSelect(base.lang);
    const name = await nameDialog([icon('groups'), ' Neue Organisation'], { label: 'Name', extra: h('div', h('label.field', h('span', 'Art der Organisation'), type, h('small.muted', ORG_TYPE_HINT)),
      Lang.list.length > 1 ? h('label.field', h('span', 'Sprache'), lang, h('small.muted', ORG_LANG_HINT)) : null), placeholder: 'z. B. ‹Fachschaft Mathematik›', maxlength: 80, ok: 'Anlegen',
      hint: h('p.muted', { style: { margin: '0 0 12px' } }, 'Mitglieder einer Organisation sehen sich gegenseitig und können teilen und zusammenarbeiten. Ein Konto kann in mehreren sein.') });
    if (!name) return;
    try { const o = await api('/api/orgs', { body: { name, type: type.value, ...(lang.value ? { lang: lang.value } : {}) } }); await reloadOrgs(); openOrg(o.id); toast(`„${o.name}“ angelegt.`, 'ok'); } catch (e) { toast(e.message, 'error'); }
  }
  function openOrg(oid) { orgOpen = oid; drawOrgs(); }
  /** Bereich zeichnen; die geöffnete Organisation erst laden, wenn er zu sehen ist */
  function drawOrgs() {
    if (!ol.some((o) => o.id === orgOpen)) orgOpen = null;
    if (tab === 'orgs') history.replaceState(null, '', '#/admin/orgs' + (orgOpen ? '/' + orgOpen : ''));
    if (orgOpen) {
      if (tab !== 'orgs' || orgShown === orgOpen) return;
      orgShown = orgOpen;
      const box = h('div', h('div.spinner'));
      orgSec.replaceChildren(box);
      orgPanel(box, orgOpen, {
        onBack: () => openOrg(null),
        onAsLead: () => go('#/org/' + orgOpen),
        onRemoved: () => { orgOpen = null; reloadOrgs().then(drawInvite); reloadTeachers(); },
        onChange: () => { reloadTeachers(); api('/api/orgs').then((x) => { ol = x; drawTabs(); drawInvite(); drawSchool(); if (!orgOpen) drawOrgs(); }).catch(() => {}); },
      });
      return;
    }
    orgShown = null;
    const iso = tl.teachers.filter((t) => !t.orgs.length).length;
    orgSec.replaceChildren(
      h('div.adm-head',
        h('div.org-line', h('h2', 'Organisationen'), h('p.muted', `${ol.length} ${ol.length === 1 ? 'Organisation' : 'Organisationen'}${iso ? ` · ${iso} ${iso === 1 ? 'Konto' : 'Konten'} isoliert` : ''}`)),
        h('button.btn.primary', { type: 'button', 'data-tour': 'org.new', onclick: newOrg }, icon('plus'), ' Organisation anlegen')),
      ol.length ? orgList(ol, openOrg) : h('p.muted.adm-none', 'Noch keine Organisation.'));
  }
  async function resetApp(t) {
    if (!(await confirmBox(`Authenticator-App von ${t.name} zurücksetzen? Nur nötig, wenn Handy und Notfall-Codes verloren sind. Danach braucht die Anmeldung wieder einen Code per E-Mail${tl.mail ? '' : ' (ohne E-Mail-Versand nur das Passwort)'}; alle Geräte werden abgemeldet.`, 'Zurücksetzen'))) return;
    try { Object.assign(t, await api('/api/admin/teachers/' + t.id + '/2fa-off', { body: {} })); drawPeople(); toast(`Authenticator-App von ${t.name} zurückgesetzt.`, 'ok'); }
    catch (e) { toast(e.message, 'error'); }
  }
  async function resetPasskeys(t) {
    if (!(await confirmBox(`Alle Passkeys von ${t.name} entfernen? Nötig, wenn ein Gerät verloren ist oder ein fremder Passkey eingerichtet wurde. Danach geht die Anmeldung nur mit dem Passwort; alle Geräte werden abgemeldet.`, 'Entfernen'))) return;
    try { Object.assign(t, await api('/api/admin/teachers/' + t.id + '/passkeys-off', { body: {} })); drawPeople(); toast(`Passkeys von ${t.name} entfernt.`, 'ok'); }
    catch (e) { toast(e.message, 'error'); }
  }
  async function setFiles(t, on) {
    try {
      Object.assign(t, await api('/api/admin/teachers/' + t.id, { method: 'PUT', body: { filesOff: !on } }));
      drawPeople();
      toast(on ? `${t.name} kann wieder Dateien hochladen.` : `Datei-Upload für ${t.name} gesperrt – nur Links.`, 'ok');
    } catch (e) { toast(e.message, 'error'); }
  }
  async function quotaDialog(t) {
    const def = tl.storage ? tl.storage.defaultMB : 1024;
    let pick = t.quotaMB == null ? 'def' : String(t.quotaMB);
    const sel = h('select.input', { 'aria-label': 'Kontingent' },
      h('option', { value: 'def' }, `Wie die Plattform (${quotaLabel(def)})`),
      ...QUOTAS.map(([v, l]) => h('option', { value: String(v) }, l)),
      t.quotaMB != null && !QUOTAS.some(([v]) => v === t.quotaMB) ? h('option', { value: String(t.quotaMB) }, quotaLabel(t.quotaMB)) : null);
    sel.value = pick;
    const ok = await new Promise((done) => modal((close) => [
      h('h2', icon('save'), ' Speicher-Kontingent'),
      h('p.muted', { style: { margin: '-4px 0 14px' } }, `${t.name} belegt ${fmtBytes(t.used)} (Bilder und Material in Präsentationen und Favoriten). Ist das Kontingent voll, lassen sich keine neuen Dateien hochladen – Vorhandenes bleibt.`),
      h('label.field', h('span', 'Kontingent'), sel),
      h('div.insp-actions', h('button.btn', { onclick: () => { close(); done(false); } }, 'Abbrechen'),
        h('button.btn.primary', { onclick: () => { pick = sel.value; done(true); close(); } }, 'Speichern')),
    ], { onClose: () => done(false) }));
    if (!ok) return;
    try {
      Object.assign(t, await api('/api/admin/teachers/' + t.id, { method: 'PUT', body: { quotaMB: pick === 'def' ? null : Number(pick) } }));
      drawRows();
      toast(`Kontingent für ${t.name}: ${t.quota ? fmtBytes(t.quota) : 'unbegrenzt'}`, 'ok');
    } catch (e) { toast(e.message, 'error'); }
  }
  function quotaBar() {
    const def = tl.storage ? tl.storage.defaultMB : 1024;
    const sel = h('select.input.adm-quota-sel', { 'aria-label': 'Speicher je Konto' }, ...QUOTAS.map(([v, l]) => h('option', { value: String(v) }, l)),
      QUOTAS.some(([v]) => v === def) ? null : h('option', { value: String(def) }, quotaLabel(def)));
    sel.value = String(def);
    sel.addEventListener('change', async () => {
      const mb = Number(sel.value);
      try {
        await api('/api/admin/settings', { method: 'PUT', body: { storageQuotaMB: mb } });
        tl.storage.defaultMB = mb;
        for (const t of tl.teachers) if (t.quotaMB == null) t.quota = mb ? mb * 1048576 : 0;
        drawPeople();
        toast(`Speicher je Konto: ${quotaLabel(mb)}`, 'ok');
      } catch (e) { toast(e.message, 'error'); sel.value = String(def); }
    });
    const full = tl.teachers.filter((t) => t.quota && t.used >= t.quota * 0.9).length;
    const filesSw = switchEl(!tl.storage.filesOff, async (on) => {
      try {
        await api('/api/admin/settings', { method: 'PUT', body: { filesOff: !on } });
        tl.storage.filesOff = !on;
        drawPeople();
        toast(on ? 'Dateien hochladen ist wieder erlaubt.' : 'Dateien hochladen ist ausgeschaltet – es lassen sich nur noch Links teilen.', 'ok');
      } catch (e) { toast(e.message, 'error'); drawPeople(); }
    });
    const nOff = tl.teachers.filter((t) => t.filesOff).length;
    return h('div.adm-quota',
      h('label', h('span', icon('save'), ' Speicher je Konto'), sel),
      h('label.adm-files', { title: 'Material und Teilen in der Sitzung: PDFs, Office-Dateien, Bilder … Ausgeschaltet lassen sich nur Links teilen. Bilder auf Folien sind nicht betroffen.' },
        h('span', icon('paperclip'), ' Dateien hochladen', h('small.muted', tl.storage.filesOff ? ' – aus, nur Links' : nOff ? ` – für ${nOff} ${nOff === 1 ? 'Konto' : 'Konten'} gesperrt` : ' – Material & Teilen')), filesSw),
      h('small.muted', `zusammen ${fmtBytes(tl.storage ? tl.storage.used : 0)} belegt`, full ? h('b.adm-quota-warn', ` · ${full} fast oder ganz voll`) : null,
        ' · eigenes Kontingent je Konto über ', icon('ellipsis')));
  }
  const admins = () => tl.teachers.filter((t) => t.admin).length;
  function drawPeople() {
    const n = tl.teachers.length;
    const na = admins();
    people.replaceChildren(
      h('div.adm-head',
        h('div', h('h2', 'Konten'), h('p.muted', `${n} ${n === 1 ? '‹Lehrkraft:Konto›' : '‹Lehrkräfte›'}${na ? ` · ${na} ${na === 1 ? 'Admin' : 'Admins'}` : ''}${tl.teachers.some((t) => !t.orgs.length) ? ` · ${tl.teachers.filter((t) => !t.orgs.length).length} isoliert` : ''}`)),
        h('button.btn.primary', { type: 'button', onclick: () => show('einladen') }, [icon('plus'), ' ‹Lehrkraft:Konto› einladen'])),
      na < MIN_ADMINS ? h('p.adm-warn', icon('warning'), ` Es braucht mindestens ${MIN_ADMINS} Admins (jetzt ${na}). `, n > na
        ? 'Bitte ernenne eine weitere ‹Lehrkraft:Konto› zur Admin – Menü ⋯ an ihrem Konto. Kommt eine Admin nicht mehr in ihr Konto, kann die andere helfen.'
        : h('span', 'Lade zuerst eine weitere ‹Lehrkraft:Konto› ein ', h('button.inline-link', { type: 'button', onclick: () => show('einladen') }, '(Einladen)'), ' und ernenne sie danach zur Admin.')) : null,
      tl.teachers.some((t) => t.admin && !t.recovery) ? h('p.adm-hint', icon('life-buoy'), ' Admins brauchen eine zweite E-Mail-Adresse (für „Passwort vergessen“, falls die erste nicht mehr erreichbar ist). Noch ohne: ',
        h('b', tl.teachers.filter((t) => t.admin && !t.recovery).map((t) => t.name).join(', ')), ' – sie werden beim nächsten Öffnen von QuizE danach gefragt.') : null,
      tl.mail ? null : h('p.adm-hint', icon('key-round'), ' Neue Passwörter lassen sich verschicken, sobald der ', h('button.inline-link', { type: 'button', onclick: () => show('email') }, 'E-Mail-Versand'), ' eingerichtet ist.'),
      quotaBar(),
      n > 4 ? h('div.adm-tools', search, sortSel) : null,
      listBox);
    drawRows();
    drawTabs();
  }
  async function setAdmin(t, on) {
    if (!on && admins() - 1 < MIN_ADMINS) { toast(`Es müssen mindestens ${MIN_ADMINS} Admins bleiben. Bitte zuerst eine weitere ‹Lehrkraft:Konto› zur Admin ernennen.`, 'error'); return; }
    const q = on ? `${t.name} zur Admin ernennen? Admins verwalten alle Konten, Einladungen, den Namen der Plattform, Rechtstexte und den E-Mail-Versand.`
      : t.me ? 'Deine Admin-Rechte abgeben? Du behältst dein Konto mit allen Präsentationen, die Verwaltung siehst du dann nicht mehr.'
        : `${t.name} die Admin-Rechte entziehen? Das Konto bleibt mit allen Präsentationen erhalten.`;
    if (!(await confirmBox(q, on ? 'Zur Admin ernennen' : t.me ? 'Abgeben' : 'Rechte entziehen'))) return;
    try {
      Object.assign(t, await api('/api/admin/teachers/' + t.id, { method: 'PUT', body: { admin: on } }));
      toast(on ? `${t.name} ist jetzt Admin${t.recovery ? '' : ' – beim nächsten Öffnen von QuizE wird nach einer zweiten E-Mail-Adresse gefragt'}.` : t.me ? 'Du bist keine Admin mehr.' : `${t.name} ist keine Admin mehr.`, 'ok');
      user.admins = admins();
      if (t.me && !on) { user = await api('/api/me'); go('#/'); return; }
      drawPeople();
    } catch (e) { toast(e.message, 'error'); }
  }
  async function changeEmail(t) {
    const email = await nameDialog([icon('mail'), ' E-Mail-Adresse ändern'], {
      value: t.email, label: `Neue E-Mail-Adresse für ${t.name}`, type: 'email', maxlength: 120, ok: 'Ändern',
      check: (v) => (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v) ? null : 'Bitte eine gültige E-Mail-Adresse angeben.'),
      hint: h('p.muted', { style: { margin: '0 0 12px' } }, 'Zum Beispiel, wenn das bisherige Postfach nicht mehr erreichbar ist. Anmeldecode und neue Passwörter gehen danach an die neue Adresse; die alte bekommt einen Hinweis.'),
    });
    if (!email || email.toLowerCase() === t.email) return;
    try {
      Object.assign(t, await api('/api/admin/teachers/' + t.id, { method: 'PUT', body: { email } }));
      drawPeople();
      toast(`E-Mail geändert: ${t.email}`, 'ok');
      if (tl.mail && (await confirmBox(`Jetzt ein neues Passwort an ${t.email} senden?`, 'Senden'))) {
        try { await api(`/api/admin/teachers/${t.id}/reset`, { body: {} }); toast(`Neues Passwort an ${t.email} gesendet.`, 'ok'); } catch (e) { toast(e.message, 'error'); }
      }
    } catch (e) { toast(e.message, 'error'); }
  }
  async function resetPw(t) {
    if (!(await confirmBox(`Neues Passwort an ${t.email} senden? Das bisherige Passwort gilt dann nicht mehr.`, 'Senden'))) return;
    try { await api(`/api/admin/teachers/${t.id}/reset`, { body: {} }); toast(`Neues Passwort an ${t.email} gesendet.`, 'ok'); }
    catch (e) { toast(e.message, 'error'); }
  }
  async function removeTeacher(t) {
    if (t.admin && admins() - 1 < MIN_ADMINS) { toast(`${t.name} ist Admin – es müssen mindestens ${MIN_ADMINS} bleiben. Bitte zuerst eine weitere ‹Lehrkraft:Konto› zur Admin ernennen.`, 'error'); return; }
    if (!(await confirmBox(`${t.name} (${t.email}) löschen? Alle Präsentationen und Ergebnisse dieses Kontos werden endgültig gelöscht.`, 'Endgültig löschen'))) return;
    try { await api('/api/admin/teachers/' + t.id, { method: 'DELETE' }); tl.teachers = tl.teachers.filter((x) => x.id !== t.id); drawPeople(); search.value && search.focus(); toast('Konto gelöscht.', 'ok'); }
    catch (e) { toast(e.message, 'error'); }
  }

  function drawMail() {
    const m = st.mail.configured ? st.mail : { host: '', port: 587, security: 'starttls', user: '', from: '', fromName: st.schoolName, hasPassword: false };
    const err = h('div.error-msg', { role: 'alert' });
    const inp = (label, name, attrs = {}) => h('label.field', h('span', label), h('input', { name, value: m[name] == null ? '' : m[name], ...attrs }));
    const sec = h('select', { name: 'security' }, ...[['starttls', 'STARTTLS (meist Port 587)'], ['ssl', 'SSL/TLS (meist Port 465)'], ['none', 'Keine (nur im internen Netz)']]
      .map(([v, l]) => h('option', { value: v, selected: m.security === v }, l)));
    const port = h('input', { name: 'port', type: 'number', min: 1, max: 65535, value: m.port, inputmode: 'numeric' });
    sec.addEventListener('change', () => { if (Object.values(PORTS).includes(Number(port.value)) || !port.value) port.value = PORTS[sec.value]; });
    const form = h('form.adm-form', { novalidate: true },
      inp('SMTP-Server', 'host', { placeholder: 'z. B. smtp.beispiel.de', autocomplete: 'off', spellcheck: false }),
      h('div.adm-two', h('label.field', h('span', 'Port'), port), h('label.field', h('span', 'Verschlüsselung'), sec)),
      inp('Benutzername', 'user', { autocomplete: 'off', placeholder: 'meist die Absender-Adresse' }),
      h('label.field', h('span', 'Passwort'), h('input', { name: 'password', type: 'password', autocomplete: 'new-password', placeholder: m.hasPassword ? '•••••• gespeichert – leer lassen = unverändert' : '' })),
      inp('Absender-Adresse', 'from', { type: 'email', placeholder: 'quize@beispiel.de', autocomplete: 'off' }),
      inp('Absender-Name', 'fromName', { placeholder: 'z. B. QuizE ' + st.schoolName }),
      h('div.adm-full', err),
      h('div.adm-acts.adm-full',
        h('button.btn.primary', { type: 'submit' }, 'Speichern'),
        st.mail.configured ? h('button.btn', { type: 'button', onclick: testMail }, icon('mail'), ' Test-E-Mail an mich') : null,
        st.mail.configured ? h('button.btn.danger', { type: 'button', onclick: removeMail }, 'Entfernen') : null));
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const d = Object.fromEntries(new FormData(form));
      const btn = form.querySelector('button[type=submit]');
      btn.disabled = true; err.textContent = '';
      try {
        const r = await api('/api/admin/settings', { method: 'PUT', body: { mail: d } });
        st = { ...st, ...r }; tl.mail = r.mail.configured;
        drawMail(); drawInvite(); drawPeople(); drawTabs();
        toast('E-Mail-Versand gespeichert. Am besten gleich eine Test-E-Mail senden.', 'ok');
      } catch (er) { err.textContent = er.message; btn.disabled = false; }
    });
    async function testMail(e) {
      const b = e.currentTarget;
      b.disabled = true; b.replaceChildren(icon('hourglass'), ' Wird gesendet …'); err.textContent = '';
      try {
        const r = await api('/api/admin/mail-test', { body: {} });
        toast(`Test-E-Mail an ${r.to} gesendet.`, 'ok');
        if (!st.mail.works) { st.mail.works = true; drawMail(); drawTabs(); return; } // ab jetzt Anmeldung mit E-Mail-Code
      } catch (er) { err.textContent = er.message; }
      b.disabled = false; b.replaceChildren(icon('mail'), ' Test-E-Mail an mich');
    }
    async function removeMail() {
      if (!(await confirmBox('E-Mail-Versand entfernen? QuizE kann dann keine Passwörter mehr per E-Mail schicken.', 'Entfernen'))) return;
      try { const r = await api('/api/admin/settings', { method: 'PUT', body: { mail: null } }); st = { ...st, ...r }; tl.mail = false; drawMail(); drawInvite(); drawPeople(); drawTabs(); }
      catch (er) { toast(er.message, 'error'); }
    }
    mailSec.replaceChildren(
      h('h2', icon('mail'), ' E-Mail-Versand (SMTP)'),
      h('p', st.mail.configured ? h('b.adm-ok', icon('check'), ' Eingerichtet') : h('b', 'Noch nicht eingerichtet.'),
        ' Damit verschickt QuizE Passwörter für neue Konten (Einladung), „Neues Passwort senden“, Links für „Passwort vergessen?“, Anmeldecodes und Hinweise auf geteilte Präsentationen.'),
      st.mail.configured ? h('p.adm-2fa' + (st.mail.works ? '.on' : ''), st.mail.works
        ? '🔐 Anmeldung mit E-Mail-Code ist aktiv: Auf neuen Geräten braucht jede ‹Lehrkraft:Konto› zusätzlich zum Passwort einen Code per E-Mail. Gemerkte Geräte (365 Tage) brauchen keinen Code.'
        : [icon('lock-keyhole'), ' Sobald eine E-Mail erfolgreich verschickt wurde (z. B. die Test-E-Mail), verlangt die Anmeldung auf neuen Geräten zusätzlich einen Code per E-Mail.']) : null,
      h('p.muted', 'Die Zugangsdaten gibt es bei der zuständigen IT oder beim Webhoster. Beispiele: Microsoft 365 – smtp.office365.com, Port 587, STARTTLS; Google Workspace – smtp.gmail.com, Port 587, STARTTLS (mit App-Passwort). Das Passwort wird verschlüsselt auf dem Server gespeichert.'),
      form);
  }

  function drawSchool() {
    const input = h('input', { name: 'schoolName', value: st.schoolName, maxlength: 80, required: true });
    const form = h('form.adm-inline', { novalidate: true }, h('label.field', h('span', 'Name der ‹Schule› (erscheint in der App und in E-Mails)'), input), h('button.btn.primary', { type: 'submit' }, 'Speichern'));
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      try { const r = await api('/api/admin/settings', { method: 'PUT', body: { schoolName: input.value } }); st = { ...st, ...r }; user.schoolName = r.schoolName; drawInvite(); toast('Name gespeichert.', 'ok'); }
      catch (er) { toast(er.message, 'error'); }
    });
    const on = !!st.guestSessions, keyed = ol.filter((o) => o.guestKey), ready = keyed.filter((o) => o.guestLimit && o.guestUrl), keys = keyed.map((o) => (o.guestLimit ? `${o.name} (bis ${o.guestLimit})` : `${o.name} (ausgeschaltet)`));
    const toggle = h('button.btn' + (on ? '' : '.danger'), { type: 'button', onclick: async () => {
      const warning = on ? 'Gast-Sitzungen ausschalten? Alle laufenden Gast-Sitzungen enden sofort. Angemeldete ‹Lehrkräfte› arbeiten weiter. Die Schlüssel der Organisationen bleiben gespeichert.'
        : 'Gast-Sitzungen aktivieren? Wer den Schlüssel einer Organisation kennt oder ihren QR-Code hat und diesen Server erreicht, kann ohne Konto Sitzungen starten und eigene Inhalte zeigen. Alle Admins werden per E-Mail informiert.';
      if (!await confirmBox(warning, on ? 'Ausschalten' : 'Aktivieren')) return;
      toggle.disabled = true;
      try {
        const r = await api('/api/admin/guest-sessions', { method: 'PUT', body: { enabled: !on, confirmPublicAccess: !on } });
        st.guestSessions = r.guestSessions;
        drawSchool();
        toast(on ? 'Gast-Sitzungen ausgeschaltet.' : 'Gast-Sitzungen aktiviert. Alle Admins wurden benachrichtigt.', 'ok');
      } catch (e) { toggle.disabled = false; toast(e.message, 'error'); }
    } }, on ? 'Gast-Sitzungen ausschalten' : 'Gast-Sitzungen aktivieren');
    const dockSw = switchEl(!st.answersFree, async (on) => {
      try {
        const r = await api('/api/admin/settings', { method: 'PUT', body: { answersFree: !on } });
        st.answersFree = user.answersFree = r.answersFree;
        toast(on ? 'Antworten stehen jetzt immer unten.' : 'Frühere Anordnung der Antworten ist aktiv.', 'ok');
      } catch (e) { toast(e.message, 'error'); drawSchool(); }
    });
    school.replaceChildren(h('h2', icon('school'), ' Plattform'), form,
      h('h3', 'Antworten auf Handy und Tablet'),
      h('label.adm-files.adm-dock', h('span', 'Immer unten und gleich groß', h('small.muted', ' – aus: Größe und Position richten sich wie früher nach der Frage. Gilt sofort, auch in laufenden Sitzungen.')), dockSw),
      h('h3', 'Gast-Sitzungen · ' + (on ? 'An' : 'Aus')),
      h('p.muted', 'Ohne Anmeldung vom Gerät aus präsentieren. Der Server verwirft die Sitzungsinhalte beim Beenden.'),
      h('p' + (on && !keys.length ? '.adm-warn' : '.muted'), keys.length ? 'Mit Schlüssel: ' + keys.join(', ') + '. ' : 'Noch keine Organisation hat einen Schlüssel. Ohne Schlüssel kann niemand eine Gast-Sitzung starten. ',
        'Schlüssel, Grenzen und erlaubte IP-Adressen legst du oder die Leitung unter ', h('button.inline-link', { type: 'button', onclick: () => show('orgs') }, 'Organisationen'), ' fest.'),
      ...(on && ready.length ? [h('h4', 'QR-Codes zum Verbinden'),
        h('p.adm-warn', icon('warning'), ' Die QR-Codes sind so geheim wie die Schlüssel. Nicht ins Netz stellen, nur in abgeschlossenen Räumen aufhängen, zu denen nur Berechtigte Zutritt haben, und nicht an Unbefugte weitergeben.'),
        h('div.adm-acts.guest-qrs', ready.map((o) => h('button.btn', { type: 'button', 'aria-label': `QR-Code von „${o.name}“ anzeigen`, onclick: () => guestQrDialog(o) }, icon('qr'), ' ', o.name)))] : []),
      toggle);
  }

  // Rechtliches: Angaben der Schule für /datenschutz, /nutzungsbedingungen und /impressum
  const legalDone = () => !!(lg.reportEmail && lg.schoolAddress && lg.privacyContact && lg.hosting && lg.logRetention && (lg.words === 'school' || (lg.legalBasis && lg.authority)) && (lg.imprintMode === 'text' ? lg.imprintText : lg.imprintUrl));
  function drawLegal() {
    const err = h('div.error-msg', { role: 'alert' });
    const area = (label, name, rows, placeholder, hint) => h('label.field.adm-full', h('span', label),
      h('textarea', { name, rows, placeholder }, lg[name] || ''), hint ? h('small.muted', hint) : null);
    let mode = lg.imprintMode === 'text' ? 'text' : 'url';
    const urlField = h('label.field.adm-full', h('span', 'Link zum Impressum der ‹Schul-Webseite›'),
      h('input', { name: 'imprintUrl', type: 'url', value: lg.imprintUrl || '', placeholder: 'https://www.beispiel.de/impressum', autocomplete: 'off', spellcheck: false }));
    const textField = area('Impressum', 'imprintText', 8, 'Name und Anschrift der ‹Schule›\nVertreten durch die ‹Schulleitung›: …\nTelefon, E-Mail\nAufsichtsbehörde / ‹Schulträger›: …',
      'Leerzeile = neuer Absatz. Links und E-Mail-Adressen werden automatisch klickbar.');
    const drawMode = () => { urlField.hidden = mode !== 'url'; textField.hidden = mode !== 'text'; };
    const modeSeg = h('div.field.adm-full', h('span', 'Impressum'),
      seg([['url', [icon('link'), ' Link zur ‹Schul-Webseite›']], ['text', [icon('edit'), ' Eigener Text']]], mode, (v) => { mode = v; drawMode(); }));
    drawMode();
    const form = h('form.adm-form', { novalidate: true },
      h('h3.adm-full', 'Angaben für die Datenschutzhinweise'),
      area('Anschrift der ‹Schule›', 'schoolAddress', 2, 'Musterstraße 1, 20000 Hamburg'),
      area('Datenschutzbeauftragte/r', 'privacyContact', 2, 'Name, E-Mail-Adresse und/oder Telefon'),
      area('Betrieb des Servers', 'hosting', 3, 'z. B. Server der ‹Schule› in Hamburg, betreut von …; Vertrag zur Auftragsverarbeitung (Art. 28 DSGVO) liegt vor.',
        'Wer betreibt den Server, wo steht er, gibt es einen Vertrag zur Auftragsverarbeitung?'),
      h('label.field', h('span', 'Webserver-Protokolle werden gelöscht nach'), h('input', { name: 'logRetention', value: lg.logRetention || '', placeholder: '7 Tagen', maxlength: 40 })),
      area('Rechtsgrundlage', 'legalBasis', 4, lg.words === 'school' ? 'Leer: staatliche Schulen in Hamburg (§§ 98 ff. Hamburgisches Schulgesetz)' : 'z. B. Die Verarbeitung erfolgt auf Grundlage von Art. 6 Abs. 1 lit. … DSGVO in Verbindung mit …',
        lg.words === 'school' ? 'Außerhalb Hamburgs und an Privatschulen bitte die eigene Rechtsgrundlage eintragen.' : 'Bitte mit der/dem Datenschutzbeauftragten klären: Sie hängt von Träger und Land ab, QuizE gibt keine vor.'),
      area('Zuständige Aufsichtsbehörde', 'authority', 2, lg.words === 'school' ? 'Leer: Der Hamburgische Beauftragte für Datenschutz und Informationsfreiheit' : 'Name, Anschrift und E-Mail-Adresse der Datenschutz-Aufsicht',
        'Hier können sich Betroffene beschweren.'),
      h('h3.adm-full', 'Impressum'),
      modeSeg, urlField, textField,
      h('h3.adm-full', 'Nutzungsbedingungen'),
      h('label.field.adm-full', h('span', 'Meldeadresse für Verstöße (Pflicht)'), h('input', { name: 'reportEmail', type: 'email', value: lg.reportEmail || '', placeholder: 'z. B. meldung@beispiel.de', autocomplete: 'off', maxlength: 120, spellcheck: false }),
        h('small.muted', 'Steht öffentlich in den Nutzungsbedingungen und im Impressum von QuizE. Verlinkst du ein eigenes Impressum, trage sie dort zusätzlich ein.')),
      area('Zusätzliche Bedingungen (optional)', 'termsExtra', 4, 'z. B. Dienstvereinbarung, Regeln für die private Nutzung …',
        'Erscheint am Ende der Nutzungsbedingungen. Wer sich danach registriert, stimmt auch diesem Text zu.'),
      h('h3.adm-full', 'Ergänzungen'),
      area('Eigene Ergänzungen zu den Datenschutzhinweisen (optional)', 'privacyExtra', 5, 'z. B. Hinweise zur Nutzung in bestimmten Fächern, Kontakt der ‹Schulleitung› …',
        Words.text('Erscheint als eigener Abschnitt „Ergänzungen der ‹Schule›“ vor „Deine Rechte“.', lg.words)),
      h('div.adm-full', err),
      h('div.adm-acts.adm-full',
        h('button.btn.primary', { type: 'submit' }, 'Speichern'),
        h('a.btn', { href: QZ.url('/datenschutz'), target: '_blank', rel: 'noopener' }, 'Datenschutz ansehen ', icon('arrow-up-right')),
        h('a.btn', { href: QZ.url('/impressum'), target: '_blank', rel: 'noopener' }, 'Impressum ansehen ', icon('arrow-up-right')),
        h('a.btn', { href: QZ.url('/nutzungsbedingungen'), target: '_blank', rel: 'noopener' }, 'Nutzungsbedingungen ansehen ', icon('arrow-up-right'))));
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const d = { ...Object.fromEntries(new FormData(form)), imprintMode: mode };
      const btn = form.querySelector('button[type=submit]');
      btn.disabled = true; err.textContent = '';
      try { lg = await api('/api/admin/legal', { method: 'PUT', body: d }); user.reportMissing = false; drawLegal(); drawTabs(); toast('Rechtliche Angaben gespeichert.', 'ok'); }
      catch (er) { err.textContent = er.message; btn.disabled = false; }
    });
    legalSec.replaceChildren(
      h('h2', icon('balance'), ' Rechtliche Angaben'),
      h('p', legalDone() ? h('b.adm-ok', icon('check'), ' Alle Pflichtangaben eingetragen.') : h('b', 'Noch nicht vollständig.'),
        ' Die Datenschutzhinweise erklären ‹Schülerinnen, Schülern und Lehrkräften›, was QuizE speichert. Den festen Teil liefert QuizE; hier ergänzt die ‹Schule› ihre eigenen Angaben. Fehlende Angaben erscheinen auf den Seiten gelb markiert.'),
      h('p.muted', 'Verantwortlich ist die ‹Schule› (Name unter ', h('button.inline-link', { type: 'button', onclick: () => show('schule') }, 'Plattform'), '). Bitte den Text mit der/dem Datenschutzbeauftragten abstimmen.'),
      form);
  }

  // Bereiche: Zustand in der Adresse (#/admin/<tab>), ohne die Seite neu zu laden
  const loadSec = h('section.card.adm-sec');
  const secSec = h('section.card.adm-sec');
  const updPane = h('div.adm-stack', allSec, updSec, featSec);
  const panes = { konten: people, orgs: orgSec, einladen: invite, email: mailSec, schule: school, recht: legalSec, sperren: blockSec, update: updPane, last: loadSec, sicherheit: secSec };
  const nav = h('nav.adm-nav', { 'aria-label': 'Bereiche der Verwaltung' }); // breit: Seitenleiste
  const pickBtn = h('button.adm-pick', { type: 'button', 'aria-haspopup': 'true', onclick: openPick }); // schmal: aktueller Bereich, öffnet alle Bereiche
  /** Hinweis je Bereich: [Zustand, Text]; alles außer „ok“ braucht noch Aufmerksamkeit */
  const navState = () => ({
    email: st.mail.configured ? (st.mail.works ? ['ok', 'Eingerichtet'] : ['half', 'Eingerichtet, noch nicht getestet']) : ['off', 'Noch nicht eingerichtet'],
    recht: legalDone() ? ['ok', 'Alle Pflichtangaben eingetragen'] : ['off', 'Noch nicht vollständig'],
    update: upd && upd.available ? ['half', 'Update verfügbar'] : feats && feats.packages.some((p) => p.update) ? ['half', 'Neuere Aufnahmen verfügbar'] : null,
    sicherheit: securityState(sc),
  });
  const drawSecurity = () => securityView(secSec, sc, show, (d) => { sc = d; drawSecurity(); drawTabs(); });
  const navDot = (s) => (s ? h('span.adm-dot.' + s[0], { role: 'img', title: s[1], 'aria-label': s[1] }) : null);
  function navItems(pick) {
    const state = navState(), count = { konten: tl.teachers.length, orgs: ol.length };
    return ADMIN_GROUPS.map(([group, tabs]) => h('div.adm-nav-g', { role: 'group', 'aria-label': group },
      h('small.adm-nav-h', { 'aria-hidden': 'true' }, group),
      ...tabs.map(([k, ic, label]) => h('button' + (k === tab ? '.on' : ''), { type: 'button', 'data-tab': k, 'aria-current': k === tab ? 'page' : null, onclick: () => { if (k === 'orgs' && tab === 'orgs') orgOpen = null; pick(k); } },
        h('span.adm-ic', { 'aria-hidden': 'true' }, icon(ic)), h('span.adm-nav-t', label),
        k in count ? h('span.adm-count', String(count[k])) : navDot(state[k])))));
  }
  function drawTabs() {
    const had = nav.contains(document.activeElement) ? document.activeElement.dataset.tab : null;
    nav.replaceChildren(...navItems(show));
    if (had) nav.querySelector(`[data-tab="${had}"]`).focus(); // neu gezeichnet → Tastatur-Fokus behalten
    const [, ic, label] = ADMIN_TABS.find(([k]) => k === tab);
    const open = Object.entries(navState()).filter(([k, s]) => k !== tab && s && s[0] !== 'ok').map(([k, s]) => `${ADMIN_TABS.find(([x]) => x === k)[2]}: ${s[1]}`);
    pickBtn.replaceChildren(h('span.adm-ic', { 'aria-hidden': 'true' }, icon(ic)), h('span.adm-nav-t', h('span.sr-only', 'Bereich: '), label),
      open.length ? navDot(['half', open.join(' · ')]) : null, h('span.adm-pick-more', 'Alle Bereiche', icon('down')));
  }
  function openPick() {
    const old = $('.menu-pop');
    if (old) { const same = old._anchor === pickBtn; old._close(); if (same) return; }
    const m = h('div.menu-pop.adm-nav.adm-nav-pop', { role: 'group', 'aria-label': 'Bereiche der Verwaltung' }, navItems((k) => { m._close(); show(k); pickBtn.focus(); }));
    m.style.width = pickBtn.offsetWidth + 'px';
    popAt(pickBtn, m);
    m.querySelector('.on').focus();
  }
  function show(k) {
    tab = k;
    for (const [key, el] of Object.entries(panes)) el.hidden = key !== k;
    if (help) help.hidden = k !== 'orgs';
    if (k === 'last') loadView(loadSec);
    if (k === 'sperren') blocksView(blockSec);
    if (k === 'sicherheit') { drawSecurity(); api('/api/admin/security').then((d) => { sc = d; if (tab === 'sicherheit') drawSecurity(); drawTabs(); }).catch(() => {}); }
    if (k === 'orgs') drawOrgs(); // setzt die Adresse samt gewählter Organisation
    else history.replaceState(null, '', '#/admin/' + k);
    drawTabs();
    if (layout.isConnected && layout.getBoundingClientRect().top < 70) layout.scrollIntoView({ block: 'start' }); // weiter unten gewechselt → Anfang des Bereichs zeigen
  }
  const layout = h('div.adm-layout', nav, pickBtn, h('div.adm-grid', people, orgSec, invite, mailSec, school, legalSec, blockSec, updPane, loadSec, secSec));

  drawInvite(); drawPeople(); drawOrgs(); drawMail(); drawSchool(); drawLegal(); if (!upd) drawUpdate();
  main.replaceChildren(layout);
  show(tab);
}

// ===================================================== Gruppenordner (Schülergruppen erstellen eigene Präsentationen)
/** Name einer Schülergruppe: Buchstaben und Leerzeichen (auch - ' , & .), mindestens 2 Buchstaben (wie auf dem Server) */
const groupOk = (g) => /^[\p{L}\p{M} '’,&.-]+$/u.test(g) && (g.match(/\p{L}/gu) || []).length >= 2;
const folderLink = (f) => QZ.link(`/teacher#/f/${f.token}`);

/** Neuer Gruppenordner im Ordner parent (null = oberste Ebene) */
function newFolderDialog(parent = null) {
  modal((close) => {
    const err = h('div.error-msg', { role: 'alert' });
    const form = h('form', { novalidate: true },
      h('p.muted', { style: { margin: '0 0 14px' } }, '‹Schülergruppen› erstellen hier ohne Konto eigene Präsentationen. Jede Gruppe sieht nur ihre eigene – du siehst alle.'),
      h('label.field', { 'data-tour': 'grp.name' }, h('span', 'Name des Gruppenordners'), h('input', { name: 'name', required: true, maxlength: 60, placeholder: 'z. B. 7b Referate Klima', autocomplete: 'off' })),
      err,
      h('div.row-between', { style: { justifyContent: 'flex-end' } },
        h('button.btn', { type: 'button', onclick: close }, 'Abbrechen'),
        h('button.btn.primary', { 'data-tour': 'grp.ok', type: 'submit' }, 'Anlegen & QR-Code zeigen')));
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const name = form.name.value.trim();
      if (!name) { err.textContent = 'Bitte einen Namen angeben.'; return; }
      try {
        const f = await api('/api/folders', { body: { name, parent } });
        close();
        showQrFor = f.id;
        go('#/folder/' + f.id);
      } catch (er) { err.textContent = er.message; }
    });
    return [h('h2', folderIcon(true), ' Neuer Gruppenordner'), form];
  }, { tour: 'newgroup' });
}
let showQrFor = null;

function folderQrDialog(f) {
  const link = folderLink(f);
  modal((close) => [
    h('h2', folderIcon(true), ' ', f.name),
    h('p.muted', { style: { margin: '0 0 12px' } }, 'Die Gruppen scannen den Code, geben ihre Namen ein und erstellen eine Präsentation. Danach bekommen sie einen 4-stelligen Code: Mit QR-Code und Code kommen sie jederzeit wieder an ihre Präsentation.'),
    f.open ? null : h('p.error-msg', 'Der Gruppenordner ist gerade nicht freigegeben – niemand kommt hinein.'),
    h('div.fold-qr', { 'data-tour': 'gqr.code' }, qrSvg(link, { ecc: 'M', margin: 2 })),
    h('div.share-link', { 'data-tour': 'gqr.link' }, h('input.input', { readonly: true, value: link, 'aria-label': 'Link zum Ordner' }), copyButton(() => link)),
    h('div.row-between', { style: { justifyContent: 'flex-end', marginTop: '14px', gap: '8px', flexWrap: 'wrap' } },
      h('button.btn', { 'data-tour': 'gqr.print', onclick: () => printFolderQr(f) }, icon('printer'), ' Groß zeigen / drucken'),
      h('button.btn.primary', { onclick: close }, 'Fertig')),
  ], { tour: 'groupqr' });
}
function printFolderQr(f) {
  const link = folderLink(f);
  const svg = qrSvg(link, { ecc: 'M', margin: 2 }).outerHTML;
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const w = window.open('', '_blank');
  if (!w) { toast('Bitte Pop-ups für diese Seite erlauben.', 'error'); return; }
  w.document.write(`<!doctype html><html lang="de"><head><meta charset="utf-8"><title>QuizE – ${esc(f.name)}</title>
<style>body{font-family:system-ui,sans-serif;text-align:center;padding:32px 20px;color:#16181d}svg{width:min(80vw,70vh,520px);height:auto}h1{margin:0 0 6px}p{margin:8px 0;font-size:1.2rem}.u{word-break:break-all;color:#555;font-size:.95rem}button{font:inherit;padding:8px 18px;margin-top:12px}@media print{button{display:none}}</style></head>
<body><h1>📁 ${esc(f.name)}</h1><p>Scannen, Namen eingeben, eigene Präsentation erstellen.<br>Euren Code aufschreiben – damit kommt ihr wieder hinein.</p>${svg}<p class="u">${esc(link)}</p><button onclick="print()">Drucken</button></body></html>`);
  w.document.close();
  w.focus();
}

/** Lehrkraft: Gruppenordner mit allen Präsentationen der Gruppen */
async function folderView(fid) {
  const main = h('main.t-wrap.plastic', h('div.card', { style: { display: 'grid', placeItems: 'center', padding: '40px' } }, h('div.spinner')));
  view(topbar(null, 'folder'), main);
  let f;
  let dl = dashCache ? dashCache.dirs : [];
  const here = () => location.hash === '#/folder/' + fid;
  async function load(quiet) {
    try { [f, dl] = await Promise.all([api('/api/folders/' + fid), api('/api/dirs').catch(() => dl)]); }
    catch (e) { if (!quiet) main.replaceChildren(h('p.ai-err', e.message), h('button.btn', { onclick: () => go(dirHash(lastDir)) }, icon('arrowLeft'), ' Zur Übersicht')); return false; }
    lastDir = f.parent || null;
    if (here()) setHome('#/folder/' + fid);
    if (usesMath(f.surveys.map((s) => s.first).filter(Boolean))) loadKatex();
    draw();
    return true;
  }
  const put = async (body, msg) => {
    try { f = { ...f, ...(await api('/api/folders/' + fid, { method: 'PUT', body })) }; if (msg) toast(msg, 'ok'); draw(); }
    catch (e) { toast(e.message, 'error'); draw(); }
  };
  function rename() {
    modal((close) => {
      const input = h('input', { name: 'name', value: f.name, maxlength: 60, required: true });
      const form = h('form', { novalidate: true }, h('label.field', { 'data-tour': 'name.field' }, h('span', 'Name des Gruppenordners'), input),
        h('div.row-between', { style: { justifyContent: 'flex-end' } }, h('button.btn', { type: 'button', onclick: close }, 'Abbrechen'), h('button.btn.primary', { type: 'submit' }, 'Speichern')));
      form.addEventListener('submit', (e) => { e.preventDefault(); if (!input.value.trim()) return; close(); put({ name: input.value.trim() }); });
      return [h('h2', icon('edit'), ' Gruppenordner umbenennen'), form];
    }, { tour: 'rename' });
  }
  async function newLink() {
    if (!(await confirmBox('Neuen QR-Code erzeugen? Der bisherige QR-Code und Link funktionieren dann nicht mehr. Die Gruppen brauchen den neuen QR-Code (ihre Codes bleiben gleich).', 'Neuer QR-Code'))) return;
    await put({ newLink: true }, 'Neuer QR-Code erzeugt.');
    folderQrDialog(f);
  }
  async function del() {
    if (!(await confirmBox(`Gruppenordner „${f.name}“ mit ${f.surveys.length} ${f.surveys.length === 1 ? 'Präsentation' : 'Präsentationen'} der Gruppen endgültig löschen?`, 'Endgültig löschen'))) return;
    try { await api('/api/folders/' + fid, { method: 'DELETE' }); toast('Gruppenordner gelöscht.'); go(dirHash(f.parent)); } catch (e) { toast(e.message, 'error'); }
  }
  function card(s, i) {
    const [a, b] = COVERS[i % COVERS.length];
    const cover = h('div.cover', { style: { '--a': a, '--b': b }, onclick: () => go('#/edit/' + s.id), title: 'Ansehen und bearbeiten' });
    if (s.first) cover.append(coverThumb(s));
    else cover.append(h('span.types', typeIcons(s)));
    return h('article.s-card', { 'data-tour': 'card.item', style: { '--i': i } },
      cover,
      h('h3', { onclick: () => go('#/edit/' + s.id) }, plain(s.title)),
      h('div.meta.fold-group', icon('people'), s.group),
      h('div.meta', h('span.fold-code', { title: 'Code der Gruppe' }, icon('key-round'), s.code), ' · ', lvDots(s.levels), `${contentLabel(s)} · ${relTime(s.updatedAt)}`),
      h('div.actions',
        h('button.btn.primary', { 'data-tour': 'card.start', onclick: () => startDialog(s), disabled: !s.count }, playIcon(), ' Starten'),
        h('button.btn', { onclick: () => go('#/edit/' + s.id) }, 'Ansehen'),
        h('button.btn.icon.more', { 'data-tour': 'card.more', title: 'Mehr', 'aria-label': 'Weitere Aktionen', 'aria-haspopup': 'menu', onclick: (e) => menuAt(e.currentTarget, more(s)) }, icon('ellipsis'))));
  }
  const more = (s) => [
    [icon('eye'), 'Ansehen und bearbeiten', () => go('#/edit/' + s.id)],
    ['⧉', 'Kopie in meine Präsentationen', async () => { const full = await api('/api/surveys/' + s.id); await api('/api/surveys', { body: { ...full, title: `${full.title} (${s.group})`, dir: f.parent } }); toast(`Kopie in „${f.parent ? (dl.find((x) => x.id === f.parent) || {}).name || ROOT_NAME : ROOT_NAME}“ abgelegt.`, 'ok'); }],
    [icon('trash'), 'Löschen', async () => { if (await confirmBox(`Präsentation von „${s.group}“ löschen?`)) { await api('/api/surveys/' + s.id, { method: 'DELETE' }); toast('Gelöscht'); load(); } }, true],
  ];
  const share = (open) => put({ open }, open ? 'Gruppenordner ist wieder freigegeben – die Gruppen kommen mit QR-Code und Code hinein.' : 'Freigabe beendet – niemand kommt mehr hinein, die Präsentationen bleiben.');
  // Ordnerstruktur links bleibt auch im Gruppenordner erhalten
  const tree = dirTree({ main: h('div.files-main'), data: () => (dashCache ? { ...dashCache, dirs: dl } : { dirs: dl, folders: [], surveys: [] }), cur: () => ({ folder: fid }) });
  if (!dashCache) Promise.all([api('/api/surveys'), api('/api/folders').catch(() => []), api('/api/dirs').catch(() => [])])
    .then(([surveys, folders, dirs]) => { dashCache = { surveys, folders, dirs }; tree.draw(); }).catch(() => {});
  function draw() {
    if (tree.layout.parentNode !== main) main.replaceChildren(tree.layout);
    const body = tree.layout.lastChild;
    tree.draw();
    body.replaceChildren(
      h('div.crumb-row', tree.btn, h('nav.crumbs', { 'aria-label': 'Ordnerpfad' },
        [{ id: null, name: ROOT_NAME }, ...dirPath(dl, f.parent)].map((x, i) =>
          h('a.crumb', { href: dirHash(x.id) }, i ? null : h('span.crumb-home', { 'aria-hidden': 'true' }, icon('home')), h('span', x.name))),
        h('span.crumb.cur', { 'aria-current': 'page' }, h('span', f.name)))),
      h('div.row-between.fold-head',
        h('div.fold-title', h('button.btn.ghost', { onclick: () => go(dirHash(f.parent)) }, icon('arrowLeft'), ' Zurück'), h('h1', { 'data-tour': 'fold.title' }, folderIcon(true), ' ', f.name),
          h('span.fold-state' + (f.open ? '' : '.closed'), { 'data-tour': 'fold.state', title: f.open ? 'Gruppen kommen mit dem QR-Code hinein (Freigabe im Menü ⋯ beenden)' : 'Niemand kommt hinein – auch nicht mit Code (im Menü ⋯ wieder freigeben)' },
            f.open ? [icon('unlock'), ' Freigegeben'] : [icon('lock'), ' Freigabe beendet'])),
        h('div.fold-acts',
          h('button.btn.primary', { 'data-tour': 'fold.qr', onclick: () => folderQrDialog(f) }, icon('qr'), h('span.hide-sm', 'QR-Code für ‹Schüler›'), h('span.show-sm', 'QR-Code')),
          h('button.btn.icon.more', { 'data-tour': 'fold.more', title: 'Mehr', 'aria-label': 'Weitere Aktionen', 'aria-haspopup': 'menu', onclick: (e) => menuAt(e.currentTarget, [
            f.open ? [icon('lock'), 'Freigabe beenden', () => share(false)] : [icon('unlock'), 'Wieder freigeben', () => share(true)],
            [icon('edit'), 'Umbenennen', rename], [icon('reset'), 'Neuen QR-Code erzeugen', newLink], [icon('trash'), 'Gruppenordner löschen', del, true],
          ]) }, icon('ellipsis')))),
      f.surveys.length
        ? h('div.fold-bar', h('span.muted', `${f.surveys.length} ${f.surveys.length === 1 ? 'Präsentation' : 'Präsentationen'}`), viewSwitch('ms:view:folder', draw))
        : null,
      f.surveys.length
        ? (store.get('ms:view:folder', 'cards') === 'list'
          ? surveyTable(f.surveys, { key: 'ms:view:folder', folder: true, start: startDialog, more, onSort: draw })
          : h('div.grid-cards', f.surveys.map(card)))
        : h('div.card.empty', { 'data-tour': 'fold.empty' }, h('div.big-emoji', icon('mailbox')), h('h3', 'Noch keine Präsentationen'),
          h('p.muted', 'Zeig den QR-Code – die Präsentationen der Gruppen erscheinen hier, sobald sie angelegt sind.'),
          h('button.btn.primary', { onclick: () => folderQrDialog(f) }, icon('qr'), ' QR-Code zeigen')));
  }
  if (!(await load())) return;
  if (showQrFor === fid) { showQrFor = null; folderQrDialog(f); }
  // neue Präsentationen der Gruppen erscheinen von selbst
  const poll = setInterval(() => { if (!here() || !document.querySelector('.fold-head')) clearInterval(poll); else if (!document.querySelector('.modal-bg')) load(true); }, 20000);
}

/** Schülergruppe: Einstieg über den QR-Code – neue Präsentation anlegen oder mit Code weitermachen */
async function folderEntry(token) {
  const card = h('div.card.auth-card.screen-in.pupil-card', logo(), h('div.spinner'));
  view(themeButton('button.btn.ghost.theme-corner'), h('div.auth-wrap', card));
  let f;
  try { f = await api('/api/f/' + token); if (!user || user.pupil) Words.use(f.words || 'school'); }
  catch (e) { card.replaceChildren(logo(), h('h1', icon('folder'), ' Ordner'), h('p.ai-err', e.message)); return; }
  if (user && !user.pupil) {
    card.replaceChildren(logo(), h('h1', icon('folder'), f.name),
      h('p', 'Du bist ‹als Lehrkraft angemeldet›. Diesen Link öffnen die ‹Schülergruppen› auf ihren eigenen Geräten.'),
      h('p.muted', 'Zum Ausprobieren ein privates Browserfenster nutzen.'),
      h('button.btn.primary.big.block', { onclick: () => go('#/') }, 'Zur Übersicht'));
    return;
  }
  let tab = 'new';
  const tabs = h('div.tabs', { role: 'tablist' },
    h('button', { type: 'button', role: 'tab', onclick: () => { tab = 'new'; draw(); } }, 'Neue Präsentation'),
    h('button', { type: 'button', role: 'tab', onclick: () => { tab = 'code'; draw(); } }, 'Code eingeben'));
  const err = h('div.error-msg', { role: 'alert' });
  const formBox = h('div');
  const mine = user && user.pupil ? user.items.filter((x) => x.token === token) : [];
  function draw() {
    tabs.children[0].classList.toggle('on', tab === 'new');
    tabs.children[1].classList.toggle('on', tab === 'code');
    err.textContent = '';
    const form = tab === 'new'
      ? h('form', { novalidate: true },
        h('label.field', h('span', 'Eure Namen'), h('input', { name: 'group', required: true, maxlength: 80, autocomplete: 'off', placeholder: 'z. B. Lena und Tom' })),
        h('p.muted.pupil-hint', 'Mindestens 2 Buchstaben – ihr könnt auch allein arbeiten.'),
        err, h('button.btn.primary.big.block', { type: 'submit' }, 'Präsentation erstellen'))
      : h('form', { novalidate: true },
        h('label.field', h('span', 'Euer Code'), h('input.pupil-code-input', { name: 'code', required: true, maxlength: 4, autocomplete: 'off', autocapitalize: 'characters', autocorrect: 'off', spellcheck: false, placeholder: 'AB3K' })),
        err, h('button.btn.primary.big.block', { type: 'submit' }, 'Präsentation öffnen'));
    const remember = h('input', { type: 'checkbox', name: 'rememberGroup' });
    err.before(h('label.remember', remember, h('span', h('b', 'Gruppenzugang merken'),
      h('small', IN_APP ? 'Als Kachel in der App, bis ihr sie entfernt. Nur auf privaten Geräten.' : '30 Tage in diesem Browser. Nur auf privaten Geräten.'))));
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const btn = form.querySelector('button[type=submit]');
      err.textContent = '';
      try {
        if (tab === 'new') {
          const group = form.group.value.replace(/\s+/g, ' ').trim();
          if (!groupOk(group)) { err.textContent = 'Bitte eure Namen eingeben – mindestens 2 Buchstaben, nur Buchstaben und Leerzeichen.'; return; }
          btn.disabled = true;
          const r = await api(`/api/f/${token}/new`, { body: { group, remember: remember.checked } });
          user = await api('/api/me');
          if (remember.checked) appSavePupilKeys();
          card.replaceChildren(logo(),
            h('h1', '🎉 Eure Präsentation ist angelegt'),
            h('p', 'Euer Code:'),
            h('div.pupil-code-big', { 'aria-label': 'Code ' + r.code.split('').join(' ') }, r.code),
            h('p.muted', 'Schreibt ihn euch auf! Mit dem QR-Code und diesem Code kommt ihr jederzeit wieder an eure Präsentation.'),
            h('button.btn.primary.big.block', { onclick: () => go('#/edit/' + r.surveyId) }, 'Los geht’s ', icon('arrowRight')));
          return;
        }
        const code = form.code.value.replace(/[\s-]/g, '').toUpperCase();
        if (code.length !== 4) { err.textContent = 'Der Code hat 4 Zeichen.'; return; }
        btn.disabled = true;
        const r = await api(`/api/f/${token}/login`, { body: { code, remember: remember.checked } });
        user = await api('/api/me');
        if (remember.checked) appSavePupilKeys();
        go('#/edit/' + r.surveyId);
      } catch (er) {
        err.textContent = er.message;
        btn.disabled = false;
        form.classList.remove('shake'); void form.offsetWidth; form.classList.add('shake');
      }
    });
    formBox.replaceChildren(form);
    setTimeout(() => { const i = form.querySelector('input'); if (i && !mine.length) i.focus(); }, 30);
  }
  card.replaceChildren(logo(),
    h('h1', icon('folder'), f.name),
    h('p.auth-sub', 'Erstellt eure eigene Präsentation – nur ihr und eure ‹Lehrkraft› seht sie.'),
    mine.map((x) => h('button.btn.primary.big.block.pupil-cont', { onclick: () => go('#/edit/' + x.surveyId) }, `Weiter als „${x.group}“ · ${x.code}`)),
    tabs, formBox);
  draw();
}
/** QuizE-App: Vorschaubild der ersten Folie und Titel an die Karte auf der Startseite der App geben. Meldet sich beim Öffnen
 *  und sobald eine Änderung ein paar Sekunden steht (auch von anderen aus der Gruppe). read() → { title, first, theme, design } */
function appCardSync(surveyId, read) {
  const title = (s) => plain(s.title).trim();
  let last = '', sent = '', sentTitle = null, still = 0, busy = false, stopped = false;
  const tick = async () => {
    if (busy) return;
    const s = read(), now = JSON.stringify(s);
    if (now !== last) { last = now; still = 0; return; }
    if (now === sent || ++still < 2) return;
    busy = true; sent = now;
    const msg = { surveyId, title: title(s) };
    try {
      // JSON.parse: eigener Stand, während im Editor weitergearbeitet wird. Grenze: Der Nachrichtenkanal fasst 64 KB.
      const { first, theme, design } = JSON.parse(now);
      const stage = first && staticStage(first, { theme, design });
      // noch leere Folie: kein weißes Bild, die App zeigt dann eine farbige Fläche
      if (!stage || (!stage.textContent.trim() && !stage.querySelector('img, svg, canvas'))) msg.thumb = null;
      else msg.thumb = await toDataUrl(new Blob([(await snapshot(stage, { scale: 0.375, quality: 0.8, max: 40000 })).jpeg], { type: 'image/jpeg' }));
    } catch { /* ohne Bild: Die App behält das bisherige */ }
    busy = false;
    if (!stopped) { sentTitle = msg.title; appNotify('pupil-card', msg); }
  };
  // beim Verlassen: wenigstens der neue Titel
  const flush = () => { const t = title(read()); if (t !== sentTitle) { sentTitle = t; appNotify('pupil-card', { surveyId, title: t }); } };
  const timer = setInterval(tick, 1200);
  addEventListener('pagehide', flush);
  return () => { flush(); stopped = true; clearInterval(timer); removeEventListener('pagehide', flush); };
}
/** QuizE-App: dauerhaften Zugang einer Kachel einlösen und die Präsentation direkt öffnen */
async function appResume(key) {
  history.replaceState(null, '', '/teacher#/'); // Schlüssel nicht im Verlauf lassen
  const card = h('div.card.auth-card.screen-in.pupil-card', logo(), h('div.spinner'));
  view(h('div.auth-wrap', card));
  try {
    const r = await api('/api/pupil/resume', { body: { key } });
    user = await api('/api/me');
    appSavePupilKeys(); // Titel und Gruppe der Kachel auffrischen
    go('#/edit/' + r.surveyId);
  } catch (e) {
    if (e.data && e.data.gone) appNotify('pupil-gone', { key });
    card.replaceChildren(logo(), h('h1', icon('folder'), ' Präsentation'), h('p.ai-err', e.message),
      IN_APP ? h('button.btn.primary.big.block', { onclick: () => appNotify('close') }, 'Zurück zur App') : null);
  }
}
/** Schülergerät: gemerkte Präsentation (Code, Gruppe, Ordner …) */
const pupilItem = (sid) => (user && user.pupil && user.items.find((x) => x.surveyId === sid)) || null;
/** Schülergerät: nur die eigenen Präsentationen (Editor), ihre Sitzungen und die Liste */
function pupilRoute() {
  const hsh = location.hash;
  let m;
  if ((m = hsh.match(/^#\/present\/(\d{6})/))) return present(m[1]);
  if ((m = hsh.match(/^#\/remote\/(\d{6})/))) return remote(m[1]);
  if (hsh === '#/login') return authView();
  if ((m = hsh.match(/^#\/edit\/([\w-]+)$/)) && pupilItem(m[1])) return editor(m[1]);
  if (hsh !== '#/') history.replaceState(null, '', '/teacher#/');
  return pupilHome();
}
/** Schülergerät: alle gemerkten Präsentationen (z. B. bei verschiedenen Lehrkräften) samt laufender Sitzungen */
async function pupilHome() {
  const listBox = h('div.pupil-list', h('div.spinner'));
  const folders = [...new Map(user.items.map((x) => [x.token, x.folder])).entries()];
  view(themeButton('button.btn.ghost.theme-corner'), h('div.auth-wrap', h('div.card.auth-card.screen-in.pupil-card',
    logo(),
    h('h1', icon('folder'), ' Eure Präsentationen'),
    h('p.auth-sub', 'Ohne gespeicherten Zugang braucht ihr beim nächsten Mal wieder den QR-Code und euren Code.'),
    listBox,
    h('div.pupil-more', h('p.muted', 'Neue Präsentation oder einen anderen Code eingeben:'),
      folders.map(([t, name]) => h('button.btn.block', { onclick: () => go('#/f/' + t) }, icon('folder'), name)),
      h('p.muted', 'Für einen anderen Ordner einfach den QR-Code eurer ‹Lehrkraft› scannen.')),
    h('p.pupil-foot', h('a', { href: '/' }, 'Mitmachen'), ' · ', h('a', { href: '#/login' }, 'Anmelden')))));
  appSavePupilKeys(); // QuizE-App: auch früher (im Browser der App) geöffnete Präsentationen als Kachel merken
  let sess = [];
  try { sess = await api('/api/sessions'); } catch { /* egal */ }
  const until = (t) => new Date(t).toLocaleDateString('de-DE', { day: 'numeric', month: 'short' });
  listBox.replaceChildren(...user.items.map((x) => {
    const run = sess.filter((s) => s.surveyId === x.surveyId);
    return h('div.pupil-item',
      h('div.pupil-item-head',
        h('div.pupil-item-main', h('b', plain(x.title) || 'Ohne Titel'), h('small', icon('people'), ` ${x.group} · ${x.folder}${x.teacher ? ' · ' + x.teacher : ''}`)),
        h('span.pupil-chip', { title: 'Euer Code' }, icon('key-round'), x.code)),
      run.map((s) => h('div.live.pupil-live', h('span.dot-live'), h('span', `läuft · ${formatCode(s.code)} · ${s.participants} dabei`),
        h('button.btn', { onclick: () => go('#/present/' + s.code) }, 'Fortsetzen'))),
      h('div.pupil-item-acts',
        h('button.btn.primary', { onclick: () => go('#/edit/' + x.surveyId) }, icon('edit'), ' Bearbeiten'),
        h('button.btn.ghost', { title: x.until ? `Gemerkt bis ${until(x.until)}` : 'Zugang für diese Sitzung', onclick: async () => {
          if (!(await confirmBox(`„${plain(x.title) || 'Ohne Titel'}“ auf diesem Gerät vergessen? Mit dem QR-Code und eurem Code ${x.code} kommt ihr jederzeit wieder dran.`, 'Vergessen'))) return;
          await api('/api/pupil/logout', { body: { surveyId: x.surveyId } }).catch(() => {});
          store.del('ms:talk:' + x.surveyId);
          appNotify('pupil-forget', { surveyId: x.surveyId }); // auch die Kachel in der App entfernen
          user = await api('/api/me').catch(() => null);
          if (user) pupilHome(); else go('#/f/' + x.token);
        } }, 'Vergessen')),
      h('small.muted.pupil-until', `gemerkt bis ${until(x.until)}`));
  }));
}

async function route() {
  trackPlace();
  // Sitzung mit festgelegter Sprache: Host-Ansicht und Fernbedienung laden in ihr, danach gilt wieder die eigene
  const hash = location.hash, live = /^#\/(?:present|league|remote)\/(\d{6})/.exec(hash);
  if (!window.QZ_APP && (live || Lang.playing()) && navigator.onLine) {
    const info = live ? await fetch(QZ.url('/api/s/' + live[1])).then((r) => (r.ok ? r.json() : null)).catch(() => null) : null;
    if (location.hash !== hash) return; // inzwischen woanders
    if (live ? info && (info.langFixed || Lang.playing()) && Lang.session(info) : Lang.session(null)) return;
  }
  if (window.LocalWork) return window.LocalWork.route(); // bauen.html: ohne Anmeldung, siehe local.js
  if (location.pathname === '/import' || shareIdFromPath()) return importPage();
  let m;
  // Fernbedienung mit geheimem Schlüssel (eigenes Handy) – ohne Anmeldung
  if ((m = location.hash.match(/^#\/remote\/(\d{6})\/([a-f0-9]{24})$/))) return remote(m[1], m[2]);
  // Gruppenordner (QR-Code): ohne Konto eigene Präsentation anlegen oder mit Code öffnen
  if ((m = location.hash.match(/^#\/f\/([a-f0-9]{16})$/))) return folderEntry(m[1]);
  // QuizE-App: Kachel „Meine Gruppen-Präsentationen“ angetippt (Schlüssel hinter # → in keinem Server-Protokoll)
  // Nur in der App: Im Browser könnte ein untergeschobener Link sonst fremde Präsentationen anhängen (Login-CSRF).
  if ((m = location.hash.match(/^#\/app-resume\/([\w.-]{20,300})$/))) {
    if (IN_APP) return appResume(m[1]);
    history.replaceState(null, '', '/teacher#/');
  }
  // QuizE-App: Passkey im Browser des Geräts (Schlüssel hinter # → in keinem Server-Protokoll), siehe passkey.js
  if ((m = location.hash.match(/^#\/app-passkey\/(in|add)\/([A-Za-z0-9_-]{43})$/))) return Passkey.appPage(m[1], m[2]);
  if (user && user.pupil) return pupilRoute();
  // Passwort vergessen: Link aus der E-Mail (Token hinter # → landet in keinem Server-Protokoll)
  if ((m = location.hash.match(/^#\/reset\/([A-Za-z0-9_-]{20,100})$/))) {
    history.replaceState(null, '', '/teacher'); // Token nicht in Adresszeile und Verlauf stehen lassen
    if (user) { toast('Du bist schon angemeldet – ändere dein Passwort unter „Mein Konto“.'); return dashboard(); }
    return authView('reset', '', '', m[1]);
  }
  if (!user) {
    const inv = location.hash.match(/^#\/register\/([A-Za-z0-9]{1,40})$/);
    return inv ? authView('register', '', inv[1].toUpperCase()) : authView();
  }
  if (location.hash === '#/login') history.replaceState(null, '', '/teacher#/');
  const hsh = location.hash;
  if (user.termsMissing || (user.admin && (!user.recoveryEmail || user.reportMissing))) setTimeout(() => Splash.then(() => duties(/^#\/(present|remote|collect|league)\//.test(location.hash))), 250);
  if (user.admin) setTimeout(() => Splash.then(updateHint), 1200); // Update verfügbar? (einmal je Seitenaufruf, nach dem Anmelden)
  if ((m = hsh.match(/^#\/admin(?:\/(\w+)(?:\/(\w+))?)?$/))) return adminView(m[1], m[2]);
  if ((m = hsh.match(/^#\/org(?:\/(\w+))?$/))) return orgLeadView(m[1]);
  if ((m = hsh.match(/^#\/invite\/(\w+)$/))) { history.replaceState(null, '', '/teacher#/'); const id = m[1]; setTimeout(() => Splash.then(() => inviteDialog(id)), 50); return dashboard(); } // Link aus der E-Mail
  if (hsh === '#/ki-bilder') { history.replaceState(null, '', '/teacher#/'); setTimeout(() => Splash.then(kiImagesDialog), 50); return dashboard(); } // Link aus dem KI-Chat
  if ((m = hsh.match(/^#\/register\/([A-Za-z0-9]{1,40})$/))) { history.replaceState(null, '', '/teacher#/'); Splash.then(() => joinByCode(m[1])); }
  if ((m = hsh.match(/^#\/edit\/(\w+)/))) return editor(m[1]);
  if ((m = hsh.match(/^#\/folder\/(\w+)/))) return folderView(m[1]);
  if ((m = hsh.match(/^#\/present\/(\d{6})/))) return present(m[1]);
  if ((m = hsh.match(/^#\/remote\/(\d{6})/))) return remote(m[1]);
  if ((m = hsh.match(/^#\/collect\/(\d{6})$/))) return collectHost(m[1]); // Präsentationen einsammeln (collect-host.js)
  if ((m = hsh.match(/^#\/league\/(\d{6})/))) return leagueHost(m[1]); // Tabellen-Spiel (league-host.js)
  if (isDashHash(hsh) && dashNav && dashNav.alive()) return dashNav.show(); // anderer Ordner / Tab: ohne Neuaufbau
  return dashboard();
}
window.addEventListener('hashchange', () => { if (location.pathname !== '/import' && !shareIdFromPath()) route(); });

(async function start() {
  try { user = await api('/api/me'); } catch {
    user = null;
    if (window.lessonStore?.offline()) {
      const retry = h('button.btn.primary', { onclick: start }, 'Erneut versuchen');
      return view(h('div.auth-wrap', h('div.card.auth-card', logo(), h('h1', 'Keine Verbindung'),
        h('p', 'Melde dich für die erste Synchronisierung online an.'),
        retry, h('button.btn', { onclick: () => appNotify('close') }, 'Zur Startseite'))));
    }
  }
  route();
})();
