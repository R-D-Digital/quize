/* Präsentationen ohne Anmeldung bauen und per Code abgeben (Seite bauen.html).
 *
 * - Derselbe Editor wie für Lehrkräfte (teacher.js), aber ohne Server: Diese Datei ersetzt api() durch den Speicher auf
 *   dem Gerät (local-store.js). Ohne Konto, ohne Schule, ohne Internet.
 * - In der QuizE-App läuft die Seite neben der Startoberfläche (app/launcher), im Browser unter schule.de/bauen.html.
 * - Abgeben (Gegenstück: collect.js): Die Lehrkraft zeigt einen Code, die Seite schickt ihr eine Kopie samt Bildern.
 * Adressen: #/ Übersicht, #/edit/ID Editor, #/abgeben[/CODE[/SERVER]], #/gast/ZUGANG[/SERVER] QR-Code einer Organisation
 * (SERVER nur in der App, kommt von der Startseite) */
'use strict';
window.LocalWork = (() => {
  let live = false, authorized = false, target = null, guest = false, chosen = false;
  let locked = false; // Gast-Sitzungen dort nur mit Schlüssel (ältere Server: ohne)
  const keys = new Map();
  const keyName = () => 'qa:live:' + QZ.origin;
  const external = () => guest || QZ.remote;
  function select(url, open, needsPassword) {
    if (url !== target) {
      authorized = false;
      if (!SessionServers.access(url)) SessionServers.disconnect();
    }
    target = url;
    guest = open;
    locked = !!needsPassword;
    live = true;
    keys.clear();
    if (external()) try {
      for (const [code, key] of JSON.parse(sessionStorage.getItem(keyName()) || '[]')) {
        if (/^\d{6}$/.test(code) && /^[a-f0-9]{24}$/.test(key)) keys.set(code, key);
      }
    } catch { /* privates Fenster */ }
  }
  function rememberKeys() {
    if (external()) try { sessionStorage.setItem(keyName(), JSON.stringify([...keys])); } catch { /* privates Fenster */ }
  }
  function forget(code) { keys.delete(code); rememberKeys(); }
  const routePath = path => external() ? path.replace('/api/sessions', '/api/guest/sessions') : path;
  const sessionRequest = (path, opts = {}) => school(routePath(path), {
    ...opts, anonymous: external(), signal: AbortSignal.timeout(opts.body?.survey ? 45000 : 10000)
  });
  const school = api; // Abgeben, Servererkennung und flüchtige Live-Sitzungen
  const LAUNCHER = !!window.QZ_APP; // in der App neben der Startoberfläche
  const MAX_SEND = 25 * 1024 * 1024; // wie in collect.js

  const { db, allDecks, getDeck, putDeck, newId, imageNames, localBlob, pack } = LocalStore;

  // Bilder: Blob je Name, zum Anzeigen als blob:-Adresse (mediaUrl in shared.js fragt quizeImage)
  const pictures = new Map();
  globalThis.quizeImage = (name) => pictures.get(name);
  const toBlob = (dataUrl) => {
    const m = /^data:(image\/(?:png|jpeg|webp|gif|svg\+xml));base64,/i.exec(dataUrl || '');
    if (!m) throw new Error('Dieses Bildformat geht hier nicht. Bitte JPG, PNG, WebP oder GIF verwenden.');
    return new Blob([Uint8Array.from(atob(dataUrl.slice(m[0].length)), (c) => c.charCodeAt(0))], { type: m[1].toLowerCase() });
  };
  async function saveImage(dataUrl) {
    const blob = toBlob(dataUrl), id = newId('photo_');
    await db('images', (s) => s.put({ blob, at: Date.now() }, id), 'readwrite');
    pictures.set(id, URL.createObjectURL(blob));
    return { id, size: blob.size };
  }
  async function showImages(deck) {
    for (const name of imageNames(deck)) {
      if (pictures.has(name)) continue;
      const x = await db('images', (s) => s.get(name));
      if (x) pictures.set(name, URL.createObjectURL(x.blob));
    }
    return deck;
  }
  /** Bilder ohne Präsentation entfernen – erst nach einem Tag, solange könnte ein anderer Tab sie noch brauchen */
  async function tidy(decks) {
    const used = new Set(decks.flatMap((d) => [...imageNames(d)]));
    for (const name of await db('images', (s) => s.getAllKeys())) {
      if (used.has(name)) continue;
      const x = await db('images', (s) => s.get(name));
      if (x && Date.now() - x.at > 864e5) await db('images', (s) => s.delete(name), 'readwrite');
    }
  }

  // ---------------------------------------------------------------- Editor ohne Server: api() für diese Seite
  async function create(body) {
    const { localOnly, id, createdAt, updatedAt, synced, targets, mirror, editedAt, ...rest } = body;
    const deck = { theme: 'violett', qa: false, ...rest, id: newId('local_'), questions: body.questions.map((q) => ({ ...q, id: q.id || uid() })), createdAt: Date.now(), updatedAt: Date.now() };
    await putDeck(deck);
    if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
    return deck;
  }
  async function local(path, opts = {}) {
    const method = opts.method || (opts.body ? 'POST' : 'GET');
    if (window.QuizELocalGuide) {
      const guide = window.QuizELocalGuide;
      if (path === '/api/ai/meta') return { staaten:guide.STAATEN, regionen:guide.REGIONEN, schularten:guide.SCHULARTEN,
        phasen:guide.PHASEN[Words.kind], veranstaltungen:Object.keys(guide.VERANSTALTUNGEN), sprachen:Object.keys(guide.SPRACHEN), labels:{} };
      if (path === '/api/ai/prompt') return { prompt:guide.buildPrompt(opts.body, 'chat', Words.kind) };
    }
    // pupil: Der Editor blendet dann alles aus, was ein Konto braucht (KI, Teilen, Favoriten, Starten)
    if (path === '/api/me' && method === 'GET') {
      if (!LAUNCHER || QZ.remote) {
        try {
          const info = await school('/api/info', { signal: AbortSignal.timeout(3500) });
          if (info.sessionOnly || info.guestSessions) select(QZ.origin, !info.sessionOnly, info.guestKey);
          if (!info.sessionOnly && location.hash === '#einsteigen' && !LAUNCHER) {
            const me = await school('/api/me', { signal: AbortSignal.timeout(3500) });
            if (me?.id && !me.pupil) location.replace('/teacher#/');
          }
        } catch { /* Gerät bleibt verfügbar */ }
      }
      if (location.hash === '#einsteigen') history.replaceState(null, '', '#/');
      return { pupil: true, local: true, name: 'Auf dem Gerät', items: [], files: false };
    }
    if (path === '/api/surveys') {
      if (method === 'POST') return create(opts.body);
      const decks = await rows();
      tidy(decks).catch(() => {});
      const sent = sentLog();
      return decks.map(d => ({ ...row(d), deviceStatus: [d.mirror?.pending ? 'Abgleich ausstehend' : d.mirror && d.synced?.at >= d.updatedAt ? 'Offline verfügbar' : d.synced?.at >= d.updatedAt ? 'Kopie übertragen' : d.synced ? 'Lokal geändert' : '', sent.some(x => x.id === d.id && x.at >= d.updatedAt) && 'Abgegeben'].filter(Boolean).join(' · '), dir: d.dir, createdAt: d.createdAt, types: [...new Set(d.questions.map(q => q.type))],
        quiz: d.questions.some(isScored), levels: d.levels ? [0,1,2,3].map(l => d.questions.filter(q => q.lvl === l).length) : undefined }));
    }
    if (path.startsWith('/api/dirs')) return LocalStore.organize(path, method, opts.body);
    if (['/api/folders','/api/results','/api/invites'].includes(path)) return [];
    if (path.startsWith('/api/sessions')) {
      if (path === '/api/sessions' && method === 'POST') {
        if (!chosen && !await connect()) throw new Error('Start abgebrochen.');
        chosen = false; // gilt für einen Start
      }
      if (!live) { if (method === 'GET') return []; throw new Error('Bitte einen Session-Server verbinden.'); }
      if (method === 'GET' && path === '/api/sessions') {
        if (external()) {
          const sessions = await Promise.all([...keys].map(async ([code, key]) => {
            try { return await sessionRequest('/api/sessions/' + code + '/status', { headers: { 'X-Remote-Key': key } }); }
            catch (e) { if (![403,404].includes(e.status) || e.data?.code === 'NETWORK_DENIED') throw e; forget(code); return null; }
          }));
          return sessions.filter(Boolean);
        }
        try { const sessions = await school(path); authorized = true; return sessions; } catch (e) { if (e.status === 403) { authorized = false; return []; } throw e; }
      }
      if (path === '/api/sessions' && method === 'POST') {
        const body = opts.body;
        if (body.surveyId) {
          const deck = await getDeck(body.surveyId);
          if (deck.materials?.some(m => m.kind === 'file') && !await confirmBox('Dateianhänge bleiben auf dem Gerät. Sitzung ohne Anhänge starten?', 'Starten', { safe: true })) throw new Error('Start abgebrochen');
          body.survey = await pack(deck, localBlob);
        }
        if (LAUNCHER || QZ.remote) await SessionServers.checkStart(target, guest, body);
        const mb = guest ? 8 : 25;
        if (new Blob([JSON.stringify(body)]).size > mb * 1024 * 1024) throw new Error('Zu groß für diesen Server. Maximal ' + mb + ' MiB einschließlich Bildern.');
        const launch = key => sessionRequest(path, { body, headers: key ? { 'X-Quize-Host': key } : {} });
        // Schlüssel nur beim ersten Mal: Danach genügt das Token dieses Geräts. Stimmt etwas nicht, fragen, bis es passt oder jemand abbricht
        const url = target;
        let key = SessionServers.access(url) || SessionServers.device(url), open = guest ? !locked : authorized, wrong = '', result;
        const rememberHost = h('input', { type: 'checkbox', name: 'rememberHost', checked: !!SessionServers.device(url) });
        if (LAUNCHER && (key || open) && !await confirmBox('Sitzung auf ' + QZ.host + ' starten? Die Präsentation mit Bildern wird für die Sitzung übertragen.', 'Sitzung starten', { safe: true })) throw new Error('Start abgebrochen.');
        while (!result) {
          if (!key && !open) {
            key = await nameDialog((guest ? 'Gast-Sitzung · ' : 'Session-Server · ') + QZ.host, { label: guest ? 'Schlüssel' : 'Startschlüssel', type: 'password', maxlength: 256, ok: 'Sitzung starten',
              extra: h('label.remember', rememberHost, h('span', h('b', 'Server und Startberechtigung merken'),
                h('small', '365 Tage ab der letzten Nutzung. Nur auf privaten Geräten.'))),
              hint: [wrong ? h('p.error-msg', { role: 'alert' }, wrong) : null,
                h('p.muted', (guest ? 'Den Schlüssel bekommst du von der Leitung deiner Organisation. ' : '') + 'Die Präsentation wird für diese Sitzung übertragen. Der Server verwirft sie beim Beenden.')] });
            if (!key) throw new Error('Start abgebrochen');
            if (guest) key = encodeURIComponent(key.normalize('NFC'));
          }
          try { result = await launch(key); }
          catch (e) {
            const locked = e.status === 429 && e.data?.code === 'KEY_LOCKED'; // zu viele falsche Schlüssel: Wartezeit im Dialog zeigen
            if (!locked && (e.status !== 403 || (e.data?.code ? e.data.code !== 'HOST_KEY' : guest))) throw e;
            wrong = key || locked ? e.message : '';
            if (SessionServers.device(url)) rememberHost.checked = false;
            key = ''; open = authorized = false;
            SessionServers.setDevice(url, null);
          }
        }
        if (result.device && rememberHost.checked) SessionServers.setDevice(url, result.device);
        if (!/^\d{6}$/.test(result.code) || !/^[a-f0-9]{24}$/.test(result.key)) throw new Error('Der Server hat keine gültige Sitzung zurückgegeben.');
        authorized = !external();
        if (rememberHost.checked) SessionServers.remember(QZ.origin);
        if (LAUNCHER) try { sessionStorage.setItem('qa:session-server', QZ.origin); } catch { /* privates Fenster */ }
        keys.set(result.code, result.key);
        rememberKeys();
        return result;
      }
      const code = path.split('/')[3];
      const result = await sessionRequest(path, { ...opts, headers: { 'X-Remote-Key': keys.get(code) || '', ...opts.headers } });
      if (opts.body?.action === 'end' && !opts.body.advance) forget(code);
      return result;
    }
    if (path === '/api/media' && opts.body) {
      if (!opts.body.data) throw new Error('Bilder aus dem Netz gehen hier nicht. Bitte eine Bilddatei wählen.');
      return saveImage(opts.body.data);
    }
    const m = /^\/api\/surveys\/(local_[a-f0-9]{32})$/.exec(path);
    if (m && method === 'DELETE') return db('decks', s => s.delete(m[1]), 'readwrite');
    if (m && method === 'GET') {
      const deck = await getDeck(m[1]);
      if (!deck) throw Object.assign(new Error('Nicht gefunden'), { status: 404 });
      return showImages({ ...deck, localOnly: true });
    }
    if (m && method === 'PUT') {
      const { localOnly, baseVersion, cid, synced, targets, ...deck } = opts.body;
      const old = await getDeck(m[1]);
      if (!old) throw Object.assign(new Error('Diese Präsentation wurde gelöscht.'), { status: 404 });
      const now = { ...deck, dir: old.dir, targets: old.targets, id: old.id, createdAt: old.createdAt, updatedAt: Date.now(), editedAt: Date.now(), ...(old.synced ? { synced: old.synced } : {}) };
      await putDeck(now);
      return { ...now, localOnly: true };
    }
    throw new Error('Das geht nur mit einem Konto auf einer QuizE-Plattform.');
  }
  /** Vor dem Start: Server wählen. Im Browser steht er fest, sofern er Sitzungen ohne Konto erlaubt. → true = verbunden */
  async function connect() {
    if (!live || (LAUNCHER && !SessionServers.access(target))) {
      const picked = await SessionServers.choose(live ? QZ.origin : null);
      if (!picked) return false;
      select(picked.url, picked.guest, picked.locked);
    }
    return chosen = true;
  }
  let line = Promise.resolve();
  api = (path, opts = {}) => {
    const o = opts.body ? { ...opts, body: JSON.parse(JSON.stringify(opts.body)) } : opts; // Stand von jetzt, der Editor ändert weiter
    const r = line.then(() => local(path, o)).then(tfWords).catch(e => {
      if (path.startsWith('/api/sessions')) {
        const message = SessionServers.error(e);
        throw Object.assign(new Error(message), { status: e.status });
      }
      throw e;
    });
    line = r.catch(() => {});
    return r;
  };

  // ---------------------------------------------------------------- Dateien (.quize)
  async function importFile(file) {
    let d;
    try { d = JSON.parse(await file.text()); } catch { throw new Error('Das ist keine .quize-Datei.'); }
    return LocalStore.receive(d, lastDir);
  }
  const schoolBlob = async (name) => { const r = await fetch(QZ.url('/media/' + encodeURIComponent(name))); return r.ok ? r.blob() : null; };
  const pickFile = (done) => {
    const f = h('input', { type: 'file', accept: window.Capacitor || IN_APP ? '*/*' : '.quize,application/json,application/octet-stream', hidden: true });
    f.addEventListener('change', async () => { f.remove(); if (!f.files[0]) return; try { done(await importFile(f.files[0])); } catch (e) { toast(e.message, 'error'); } });
    document.body.append(f);
    f.click();
  };

  // ---------------------------------------------------------------- Laufendes Einsammeln (gemerkt, bis Tab oder App geschlossen wird)
  const ACTIVE = 'quize:collect';
  const session = {
    get: (k) => { try { return sessionStorage.getItem(k); } catch { return null; } },
    set: (k, v) => { try { if (v == null) sessionStorage.removeItem(k); else sessionStorage.setItem(k, v); } catch { /* privat */ } },
  };
  const active = () => { try { return JSON.parse(session.get(ACTIVE)); } catch { return null; } };
  const sendHash = (a) => `#/abgeben/${a.code}${a.server ? '/' + encodeURIComponent(a.server) : ''}`;
  /** „Abgeben“ bei einer Präsentation: zum laufenden Einsammeln oder erst zum Code */
  function hand(id) {
    session.set('quize:send', id);
    const a = active();
    if (a) return go(sendHash(a));
    if (LAUNCHER) { location.href = 'index.html#abgeben'; return; } // dort stehen Code-Feld, Scanner und Schulen
    go('#/abgeben');
  }
  store.del('quize:sender');
  function sentLog() {
    const saved = store.get('quize:sent', []);
    const recent = saved.filter(x => x.at > Date.now() - 86400000);
    if (recent.length !== saved.length) store.set('quize:sent', recent);
    return recent;
  }
  sentLog();
  /** Schlüssel je Präsentation und Sammlung: Wer noch einmal abgibt, ersetzt damit die eigene vorige Kopie */
  function sendKey(to, id) {
    const old = sentLog().find((x) => x.to === to && x.id === id);
    return old ? old.key : newId('');
  }
  const noteSent = (to, id, key) => store.set('quize:sent', [{ to, id, key, at: Date.now() }, ...sentLog().filter((x) => !(x.to === to && x.id === id))].slice(0, 60));

  // ---------------------------------------------------------------- Ansichten
  const row = (d) => ({ id: d.id, title: d.title, theme: d.theme, design: d.design, updatedAt: d.updatedAt, first: d.questions[0], count: d.questions.length,
    slides: d.questions.filter((x) => x.type === 'content' || x.type === 'video').length });
  const thumb = (s) => { const t = h('div.thumb'); t.append(thumbStage(s.first, { theme: s.theme, design: s.design })); return t; };
  const top = (help) => h('header.t-top', logo(), h('div.right', help, homeLink(), themeButton('button.btn.icon.ghost')));
  const homeUrl = () => LAUNCHER ? 'index.html' : IN_APP ? null : '/';
  const openHome = () => homeUrl() ? location.assign(homeUrl()) : appNotify('close');
  const homeLink = () => homeUrl() ? h('a.btn', { href: homeUrl() }, icon('home'), ' Startseite')
    : h('button.btn', { onclick: openHome }, icon('home'), ' Startseite');
  async function blank() {
    try { go('#/edit/' + (await create({ title: 'Neue Präsentation', questions: [{ type: 'content', layout: 'title', title: '' }] })).id); } catch (e) { toast(e.message, 'error'); }
  }
  /** Präsentationen mit dem Bild ihrer ersten Folie */
  async function rows() {
    const decks = await allDecks();
    for (const d of decks) await showImages({ questions: d.questions.slice(0, 1) });
    if (usesMath(decks.map((d) => d.questions[0]).filter(Boolean))) loadKatex();
    return decks;
  }

  function home() {
    if (isDashHash(location.hash) && dashNav?.alive()) return dashNav.show();
    return dashboard();
  }
  /** Rechts im Kopf: statt des Kontos ein Menü mit dem Speicherort und dem Weg zu einem Server */
  function controls(tour) {
    return h('div.right', tour ? tourBtn(tour) : null,
      h('button.btn.icon.ghost.join-btn', { type: 'button', 'data-tour': 'top.join', title: 'Sitzung beitreten', 'aria-label': 'Sitzung beitreten', onclick: (e) => join(e.currentTarget) }, icon('qr')),
      h('button.btn.primary.acct-btn.local-menu', { type: 'button', 'data-tour': 'top.local', title: 'Startseite, Speicherort, Server, Sprache und Darstellung', 'aria-label': 'Lokal', 'aria-haspopup': 'menu', onclick: (e) => menu(e.currentTarget) },
      icon('tablet'), h('span.local-label', 'Lokal'), h('span.acct-caret', { 'aria-hidden': 'true' }, icon('down'))));
  }
  /** Beitreten bei der Plattform dieser Seite, auch wenn ein anderer Session-Server gewählt ist. In der App übernimmt die Startseite (Code, Scanner, Plattformen) */
  function join(btn) {
    if (LAUNCHER) return openHome();
    joinSession(btn, null, { origin: location.origin, host: location.host, info: async (code) => {
      const r = await fetch('/api/s/' + code), d = await r.json().catch(() => ({}));
      if (!r.ok) throw Object.assign(new Error(d.error || 'Keine Verbindung zur Plattform.'), { status: r.status });
      return d;
    } });
  }
  function menu(btn) {
    menuAt(btn, [
      h('div.menu-head', h('b', 'Auf dem Gerät'),
        live ? h('small.menu-server', (SessionServers.access(target) ? 'Verbunden mit ' : 'Session-Server · ') + QZ.host) : null,
        h('small.menu-server', 'Nur hier gespeicherte Änderungen sind für alle auf diesem Gerät sichtbar. Zum Übertragen mit einem Server verbinden.')),
      { ic: icon('plug'), label: 'KI verbinden', tone: 'ai', fn: () => QuizAI.open() },
      { ic: icon('home'), label: 'Startseite', tone: 'brand', fn: openHome },
      { ic: icon('qr'), label: 'Sitzung beitreten', hint: 'Mit Code oder QR-Code', tone: 'brand', fn: () => join(btn) },
      { ic: icon('gamepad'), label: 'Minispiel starten', tone: 'pink', fn: () => arcadeStartDialog(startMinigame) },
      ...helpItem(btn),
      // Ein reiner Session-Server hat keine Konten
      ...(LAUNCHER || !live || guest ? [{ ic: icon(LAUNCHER ? 'plug' : 'person'), label: LAUNCHER ? 'Mit Server verbinden' : 'Anmelden', tone: 'blue', fn: SessionServers.platform }] : []),
      { ic: icon('server'), label: 'Session-Server', tone: 'teal', fn: async () => {
        const picked = await SessionServers.choose(live ? QZ.origin : null, true);
        if (!picked) return;
        select(picked.url, picked.guest, picked.locked);
        toast('Verbunden mit ' + QZ.host + '. Wähle eine Präsentation und tippe auf „Starten“.');
        if (location.hash === '#/' || !location.hash) dashboard();
      } },
      null,
      ...langItem(btn),
      themeSwitch(),
      barSwitch(),
      null,
      { ic: icon('trash'), label: 'Lokale Daten löschen', tone: 'red', warn: true, fn: async () => {
        if (!await confirmBox('Alle Präsentationen, Ordner, Bilder, Anhänge und gemerkte Startberechtigungen unter „Auf dem Gerät“ löschen? Nicht übertragene Änderungen gehen verloren. Serverdaten bleiben erhalten. Angemeldete Konten bitte auch im jeweiligen Kontomenü abmelden und lokal löschen.', 'Lokal löschen')) return;
        try {
          await LocalStore.clear();
          store.del('quize:sent');
          store.del('quize:session-devices');
          SessionServers.disconnect();
          location.replace(location.pathname + '#/');
          location.reload();
        } catch (e) { toast(e.message, 'error'); }
      } },
    ]);
  }
  /**
   * Willkommen im lokalen Modus: solange noch keine Präsentation auf dem Gerät liegt, einmal je Seitenaufruf (nach „Lokale Daten löschen“
   * lädt die Seite neu). Bleibt bis zur Bestätigung stehen, ein Klick daneben schließt es nicht.
   */
  let welcomed = false;
  function welcome() {
    if (welcomed || $('.modal-bg')) return;
    welcomed = true;
    const point = (ic, tone, title, text) => h('li', h('span.wl-ic', { 'data-tone': tone, 'aria-hidden': 'true' }, icon(ic)), h('div', h('b', title), h('p', text)));
    // Luma stellt sich und QuizE vor, wie in den Tutorials (luma.js)
    const calm = matchMedia('(prefers-reduced-motion: reduce)').matches, luma = Luma.box({ texts: [Luma.HELLO], calm });
    luma.set(Luma.HELLO); // gleich in voller Höhe
    const hello = setTimeout(() => luma.say(Luma.HELLO), calm ? 0 : 900); // erst steht das Fenster
    modal((close) => h('div.welcome',
      h('div.wl-hero', luma.sound,
        h('span.wl-dots', { 'aria-hidden': 'true' }, [0, 1, 2, 3, 4, 5].map(() => h('i'))),
        h('span.wl-logo', { 'aria-hidden': 'true' }, logoMark()),
        h('h2', 'Willkommen bei QuizE'),
        h('p', 'Du arbeitest im lokalen Modus: ohne Konto, direkt auf diesem Gerät.')),
      h('div.wl-body',
        h('div.tour-talk', luma.pic, h('div.tour-body', luma.full, luma.type)),
        h('ul.wl-list',
          point('tablet', 'brand', 'Alles bleibt auf diesem Gerät', 'Deine Präsentationen werden nur hier gespeichert. An einen Server gehen sie erst, wenn du eine Sitzung startest oder sie selbst überträgst.'),
          point('save', 'gold', 'Sichere deine Arbeit', LAUNCHER
            ? 'Tippe auf ＋ und dann auf „Alle Präsentationen sichern“. Ohne diese Datei ist alles weg, wenn die App gelöscht wird.'
            : 'Tippe auf ＋ und dann auf „Alle Präsentationen sichern“. Ohne diese Datei ist alles weg, wenn die Browserdaten gelöscht werden oder du ein privates Fenster schließt.'),
          point('people', 'teal', 'Du teilst dieses Gerät?', 'Wer es nach dir benutzt, kann deine Präsentationen sehen. Nimm deine Sicherung mit und tippe dann oben auf „Lokal“ und „Lokale Daten löschen“.'))),
      h('div.wl-foot', h('button.btn.primary.big.block', { type: 'button', onclick: close }, 'Los geht’s'))), { firm: true, onClose: () => { clearTimeout(hello); luma.stop(); } });
  }
  /** Läuft gerade ein Einsammeln, steht der Weg dorthin über der Übersicht */
  function collecting() {
    const a = active();
    return a ? [h('section.card.device-panel', h('div.loc-active', h('span', a.teacher + ' sammelt ein'), h('button.btn', { onclick: () => go(sendHash(a)) }, 'Abgeben')))] : [];
  }

  /** Code eintippen (nur im Browser, in der App übernimmt das die Startseite) */
  function codeView() {
    const input = h('input.code-input', { inputmode: 'numeric', autocomplete: 'off', maxlength: 7, placeholder: '123 456', 'aria-label': 'Code' });
    input.addEventListener('input', () => { const d = input.value.replace(/\D/g, '').slice(0, 6); input.value = d.length > 3 ? d.slice(0, 3) + ' ' + d.slice(3) : d; });
    const msg = h('div.error-msg', { role: 'alert' });
    view(h('div.auth-wrap', h('form.card.auth-card.screen-in', { novalidate: true, onsubmit: (e) => { e.preventDefault(); const c = QuizeQR.parseCode(input.value); if (c) go('#/abgeben/' + c); else msg.textContent = 'Der Code hat 6 Ziffern.'; } },
      logo(), h('h1', 'Präsentation abgeben'), h('p.auth-sub', 'Gib den Code ein, der vorne gezeigt wird.'), input, msg,
      h('button.btn.primary.big.block', { type: 'submit' }, 'Weiter'), h('button.btn.ghost.block', { type: 'button', onclick: () => go('#/') }, 'Zurück'))));
    input.focus();
  }

  async function sendView(code, server) {
    const base = server || ''; // '' = diese Schule (Browser)
    const card = h('div.card.loc-send.screen-in', h('div.spinner'));
    const back = () => h('button.btn.ghost', { onclick: () => go('#/') }, icon('arrowLeft'), ' Meine Präsentationen');
    const help = tourBtn('handin');
    help.hidden = true; // erst mit dem Formular gibt es etwas zu erklären
    view(top(help), h('main.t-wrap.loc-wrap', card));
    const fail = (text, again) => card.replaceChildren(h('h1', 'Präsentation abgeben'), h('p.ai-err', text),
      h('div.row-between', IN_APP ? homeLink() : back(), again ? h('button.btn.primary', { onclick: () => sendView(code, server) }, 'Noch einmal') : null));
    let info;
    try {
      const r = await fetch(QZ.url(base + '/api/s/' + code), { credentials: 'omit', cache: 'no-store' });
      info = r.ok ? await r.json() : null;
    } catch { return fail('Server nicht erreichbar. Deine Präsentation bleibt gespeichert.', true); }
    if (!info || !info.collect) { session.set(ACTIVE, null); return fail('Mit diesem Code wird gerade nichts eingesammelt. Frag nach dem aktuellen Code.'); }
    session.set(ACTIVE, JSON.stringify({ code, server, teacher: info.teacher }));

    // Auswahl: auf dem Gerät Gebautes, im Browser auch das eigene Konto bzw. die Gruppen-Präsentationen dieses Geräts
    const groups = [];
    if (!IN_APP) { // Schulansicht der App: Das Gebaute liegt nicht hier, sondern auf der App-Startseite
      try { groups.push(['Auf diesem Gerät', (await rows()).map((d) => ({ ...row(d), pack: async () => pack(await getDeck(d.id), localBlob) }))]); } catch { /* kein Gerätespeicher */ }
    }
    if (!LAUNCHER) {
      const remote = (s) => ({ ...s, pack: async () => pack(await school('/api/surveys/' + s.id), schoolBlob) });
      try { groups.push(['In deinem Konto', (await school('/api/surveys')).filter((s) => s.count).map(remote)]); }
      catch { try { groups.push(['Gruppen-Präsentationen', ((await school('/api/pupil/items')).items || []).map((x) => remote({ id: x.surveyId, title: x.title, sub: x.group }))]); } catch { /* nicht angemeldet */ } }
    }
    const shown = groups.filter((g) => g[1].length), items = shown.flatMap((g) => g[1]);
    if (!card.isConnected) return;
    const chosen = session.get('quize:send');
    session.set('quize:send', null);
    let pick = items.find((x) => x.id === chosen) || (items.length === 1 ? items[0] : null);
    let typed = false;
    const title = h('input.input', { maxlength: 120, autocomplete: 'off', placeholder: 'z. B. Vulkane' });
    title.addEventListener('input', () => { typed = true; });
    const name = h('input.input', { maxlength: 60, autocomplete: 'off', value: session.get('quize:sender') || '', placeholder: 'z. B. Lena und Tom, 7b' });
    const err = h('div.error-msg', { role: 'alert' });
    const ok = h('button.btn.primary.big.block', { type: 'submit', 'data-tour': 'hand.go' }, icon('send'), ' Abgeben');
    const list = h('div.loc-pick', { 'data-tour': 'hand.pick', role: 'radiogroup', 'aria-label': 'Präsentation auswählen' });
    const fill = () => { if (!typed && pick) title.value = plain(pick.title) === 'Neue Präsentation' ? '' : plain(pick.title); };
    const draw = () => list.replaceChildren(...shown.flatMap(([label, xs]) => [shown.length > 1 ? h('b.loc-label', label) : null,
      ...xs.map((s) => h('button.loc-row' + (s === pick ? '.on' : ''), { type: 'button', role: 'radio', 'aria-checked': String(s === pick), onclick: () => { pick = s; fill(); draw(); err.textContent = ''; } },
        h('span.loc-thumb', s.first ? thumb(s) : icon('edit')), h('span.loc-txt', h('b', plain(s.title) || 'Ohne Titel'), h('small', s.sub || `${contentLabel(s)} · ${relTime(s.updatedAt)}`)),
        h('span.loc-dot', s === pick ? icon('check') : null)))]).filter(Boolean));
    draw(); fill();
    async function submit(e) {
      e.preventDefault();
      err.textContent = '';
      if (ok.disabled) return;
      if (!pick) { err.textContent = 'Wähle zuerst eine Präsentation aus.'; return; }
      if (!title.value.trim()) { err.textContent = 'Gib der Präsentation einen Namen.'; title.focus(); return; }
      if (!name.value.trim()) { err.textContent = 'Gib deinen Namen ein, damit die Präsentation dir zugeordnet werden kann.'; name.focus(); return; }
      session.set('quize:sender', name.value.trim());
      const to = `${base || QZ.origin}/${code}`, key = sendKey(to, pick.id), label = [...ok.childNodes];
      ok.disabled = true;
      ok.replaceChildren(icon('hourglass'), ' Wird gesendet …');
      try {
        const body = JSON.stringify({ name: name.value.trim(), title: title.value.trim(), key, survey: await pick.pack() });
        if (new Blob([body]).size > MAX_SEND) throw new Error('Die Präsentation ist zu groß (höchstens 25 MB). Bitte weniger Bilder verwenden.');
        let r;
        try { r = await fetch(QZ.url(`${base}/api/c/${code}/submit`), { method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'omit', body }); } catch { throw new Error('Keine Verbindung. Versuch es gleich noch einmal, deine Präsentation bleibt gespeichert.'); }
        const d = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(d.error || 'Fehler ' + r.status);
        noteSent(to, pick.id, key);
        if (card.isConnected) done(title.value.trim(), d.replaced);
      } catch (er) { err.textContent = er.message; ok.disabled = false; ok.replaceChildren(...label); }
    }
    function done(t, replaced) {
      help.hidden = true;
      card.classList.add('sent');
      card.replaceChildren(h('div.big-emoji', icon('circle-check')), h('h1', 'Abgegeben!'),
        h('p', `${info.teacher} hat eine Kopie von „${t}“ bekommen.${replaced ? ' Sie ersetzt deine vorige Abgabe.' : ''}`),
        h('p.muted', 'Dein Original bleibt, wo es ist. Wenn du noch etwas änderst, gib es einfach noch einmal ab.'),
        h('div.row-between', h('button.btn', { onclick: () => sendView(code, server) }, 'Weitere abgeben'),
          h('button.btn.primary', { onclick: () => { if (!IN_APP || !appNotify('close')) go('#/'); } }, 'Fertig')));
      confetti({ count: 120 });
    }
    card.replaceChildren(h('h1', 'Präsentation abgeben'),
      h('p.auth-sub', 'an ', h('b', info.teacher), ' · ', (server ? new URL(server).host : QZ.host).replace(/:\d+$/, '')),
      h('form', { novalidate: true, onsubmit: submit, oninput: () => { err.textContent = ''; } },
        items.length ? list : h('p.muted', IN_APP ? 'Hier ist noch nichts gespeichert. Was du in der App gebaut hast, gibst du über ihre Startseite ab.' : 'Auf diesem Gerät ist noch keine Präsentation.'),
        IN_APP ? null : h('div.loc-acts', { 'data-tour': 'hand.add' }, h('button.btn', { type: 'button', onclick: blank }, icon('plus'), ' Neue bauen'),
          h('button.btn', { type: 'button', onclick: () => pickFile((d) => { session.set('quize:send', d.id); sendView(code, server); }) }, icon('file'), ' Datei wählen')),
        h('label.field', { 'data-tour': 'hand.title' }, h('span', 'Name der Präsentation'), title),
        h('label.field', { 'data-tour': 'hand.who' }, h('span', 'Dein Name oder eure Namen'), name),
        h('p.muted.loc-note', `${info.teacher} bekommt eine Kopie mit diesem Namen. Das Original bleibt bei dir.`),
        err, ok),
      ...(IN_APP ? [] : [back()]));
    help.hidden = false;
  }

  /** QR-Code für Gast-Sitzungen gescannt: Übersicht öffnen und nach Rückfrage mit dem Server verbinden */
  function guestEntry(token, server) {
    history.replaceState(null, '', location.pathname + location.search + '#/'); // Zugang nicht in Adresszeile und Verlauf stehen lassen
    let url = location.origin; // im Browser immer nur diese Plattform
    if (LAUNCHER) try { url = QuizeQR.normalizeServer(decodeURIComponent(server || ''), { dev: !!window.QZ_APP.dev }); } catch { url = null; }
    if (!url) return home();
    welcomed = true; // die Begrüßung kommt nach dem Verbinden
    Splash.then(async () => {
      const picked = await SessionServers.connectQr(url, token);
      welcomed = false;
      if (picked) {
        select(picked.url, picked.guest, picked.locked);
        toast('Verbunden mit ' + QZ.host + '. Wähle eine Präsentation und tippe auf „Starten“.');
      }
      if (location.hash === '#/') dashboard();
    });
    return home();
  }
  function route() {
    let m;
    const hash = location.hash;
    if (live && (m = hash.match(/^#\/remote\/(\d{6})\/([a-f0-9]{24})$/))) return remote(m[1], m[2]);
    if (live && (m = hash.match(/^#\/present\/(\d{6})$/))) return present(m[1]);
    if ((m = hash.match(/^#\/edit\/(local_[a-f0-9]{32})$/))) return editor(m[1]);
    if ((m = hash.match(/^#\/abgeben\/(\d{6})(?:\/([^/]+))?$/))) {
      if (!LAUNCHER) return sendView(m[1], ''); // im Browser immer nur diese Schule
      let server = null;
      try { server = QuizeQR.normalizeServer(decodeURIComponent(m[2] || ''), { dev: !!window.QZ_APP.dev }); } catch { /* ungültig */ }
      return server ? sendView(m[1], server) : home();
    }
    if ((m = hash.match(/^#\/gast\/(qzq1\.\w{1,40}\.[\w-]{43})(?:\/([^/]+))?$/))) return guestEntry(m[1], m[2]);
    if (hash === '#/abgeben' && !LAUNCHER) return codeView();
    return home();
  }
  function streamUrl(url) {
    const item = keys.get(url.split('/')[3]);
    const path = item && external() ? routePath(url) + '?key=' + encodeURIComponent(item) : url;
    return /^\/api\/sessions\/\d{6}\/stream$/.test(url) ? path + (path.includes('?') ? '&' : '?') + 'results=pdf' : path;
  }
  return { server: () => target, ended: forget, route, hand, connect, collecting, welcome, controls, streamUrl, live: () => live,
    save: async id => saveSurveyFile(await getDeck(id)) };
})();
