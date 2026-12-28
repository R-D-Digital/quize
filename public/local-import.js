/* Lokale Präsentationen im Konto (Server: /api/device und /api/deleted in collect.js).
 *
 * - Abgleich ohne Rückfrage, sobald die Übersicht offen ist: Lokales wird hochgeladen, im Konto Gelöschtes verschwindet auch hier.
 *   Ausschalten: Konto-Menü → „Automatisch synchronisieren“ (je Konto und Gerät).
 * - Was (noch) nicht hochgeladen ist, steht trotzdem in der Übersicht, als „Lokal“ markiert (items). Starten und Bearbeiten
 *   brauchen es im Konto, davor fragt ein Fenster (need).
 * - Nie von selbst: Präsentationen aus einem Konto auf einem anderen Server. Die einer anderen Person am selben Gerät erscheinen gar nicht.
 * - Browser: bauen.html und die Übersicht teilen sich den Gerätespeicher (local-store.js), die Seite lädt selbst hoch.
 * - QuizE-App: Der Gerätespeicher gehört zur Startoberfläche, diese Ansicht kommt nicht heran. Die Startseite gibt beim Öffnen
 *   eine kurze Zeile je Präsentation hinter # mit (steht in keinem Server-Protokoll). Sie bekommt einen Einmal-Schlüssel und
 *   lädt hoch; hier wird nur der Stand abgefragt. */
'use strict';
const LocalImport = (() => {
  const OFFER = 'quize:device', off = (user) => 'quize:sync-off:' + user.id;
  const tab = {
    get: (k) => { try { return sessionStorage.getItem(k); } catch { return null; } },
    set: (k, v) => { try { if (v == null) sessionStorage.removeItem(k); else sessionStorage.setItem(k, v); } catch { /* privat */ } },
  };
  const handed = IN_APP && location.hash.match(/^(#\/\w*)\?geraet=(.+)$/);
  if (handed) {
    try { tab.set(OFFER, decodeURIComponent(handed[2])); } catch { /* unvollständig */ }
    history.replaceState(null, '', location.pathname + handed[1]);
  }
  const text = (x, n) => String(x || '').slice(0, n), num = (x) => (Number.isFinite(x) ? x : 0);
  // Browser: Bilder der Vorschaubilder liegen als Blob im Gerätespeicher
  const pictures = new Map(), other = globalThis.quizeImage;
  if (!IN_APP && !window.LocalWork) globalThis.quizeImage = (name) => pictures.get(name) || other?.(name);
  /** Was liegt auf dem Gerät und ist (so) noch nicht im Konto? → Zeilen wie aus /api/surveys, mit local: true */
  async function found() {
    let list;
    if (IN_APP) { try { list = JSON.parse(tab.get(OFFER) || '[]').filter((x) => x && LocalStore.isId(x.id)); } catch { list = []; } }
    else {
      const decks = await LocalStore.open();
      list = decks.map((d) => LocalStore.row(d));
      for (const { first } of list) for (const name of first ? LocalStore.imageNames({ questions: [first] }) : []) {
        const blob = pictures.has(name) ? null : await LocalStore.localBlob(name);
        if (blob) pictures.set(name, URL.createObjectURL(blob));
      }
    }
    return list.map((x) => ({ ...x, local: true, title: text(x.title, 120), count: num(x.count), slides: num(x.slides), createdAt: num(x.createdAt), updatedAt: num(x.updatedAt),
      types: Array.isArray(x.types) ? x.types.filter((t) => TYPE_INFO[t]) : [], first: x.first && TYPE_INFO[x.first.type] ? x.first : null, files: !!x.files }));
  }
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  /** Hochladen; step(n) meldet den Fortschritt. → { ok: [Kennung], failed: [Meldung], sids: { Kennung: Präsentation im Konto } } */
  let busy = Promise.resolve();
  const uploaded = new Map(); // in dieser Ansicht schon hochgeladen
  function run(ids, step = () => {}) {
    const task = busy.then(async () => {
      const r = { ok: [], failed: [], sids: {}, ...await send(ids, step) };
      for (const id of r.ok) uploaded.set(id, r.sids[id] || '');
      if (IN_APP) { try { tab.set(OFFER, JSON.stringify(JSON.parse(tab.get(OFFER) || '[]').filter((x) => !r.ok.includes(x.id)))); } catch { /* nichts gemerkt */ } }
      rows = rows.filter((x) => !r.ok.includes(x.id));
      if (IN_APP) await sleep(400); // die Startseite schließt den Auftrag ab, bevor der nächste kommt
      return r;
    });
    busy = task.catch(() => {});
    return task;
  }
  async function send(ids, step) {
    const start = Date.now();
    const { token, serverNow } = await api('/api/device', { body: { total: ids.length } });
    const clockOffset = Number.isSafeInteger(serverNow) ? serverNow - Math.round((start + Date.now()) / 2) : 0;
    if (!IN_APP) return LocalStore.upload({ token, ids, step, clockOffset, owner: user?.id });
    if (!appNotify('device-import', { token, ids, clockOffset, owner: user?.id })) throw new Error('Die App antwortet nicht. Bitte öffne sie neu.');
    let seen = 0, since = Date.now();
    for (;;) {
      await sleep(700);
      const s = await api('/api/device/' + token);
      const n = s.ok.length + s.failed.length;
      if (n > seen) { seen = n; since = Date.now(); step(n); }
      if (n >= ids.length) return s;
      if (Date.now() - since > 90e3) throw new Error(`${seen} von ${ids.length} sind angekommen, dann kam nichts mehr. Bitte öffne die App neu und versuche es noch einmal.`);
    }
  }

  async function portable(file) {
    const attachments = (file.materials || []).filter(m => m.kind === 'file');
    const packed = await LocalStore.pack(file, async name => {
      const response = await fetch(mediaUrl(name));
      if (!response.ok || !response.headers.get('content-type')?.startsWith('image/')) throw new Error('Bild fehlt. Kopieren abgebrochen.');
      return response.blob();
    });
    for (const m of attachments) {
      const blob = window.lessonStore ? await lessonStore.material(m.file) : await fetch(matUrl(m)).then(r => r.ok ? r.blob() : null);
      if (!blob || blob.size !== m.size) throw new Error('Anhang fehlt. Bitte zuerst mit dem Server verbinden.');
      packed.materials.push({ ...m, data: await blobToDataUrl(blob) });
    }
    return packed;
  }

  async function copyToDevice(id) {
    try {
      const file = await api('/api/surveys/' + id);
      if (file.folder || file.access?.shared) throw new Error('Nur eigene Präsentationen lassen sich übertragen.');
      if (!await confirmBox('Eine unabhängige Kopie auf dem Gerät speichern? Sie bleibt nach dem Abmelden für alle sichtbar, die dieses Gerät nutzen.', 'Kopie speichern', { safe: true })) return;
      const packed = await portable(file);
      if (!window.lessonStore) {
        await LocalStore.markCopy(await LocalStore.receive(packed), QZ.origin);
        toast('Kopie auf dem Gerät gespeichert.', 'ok');
        return;
      }
      const payload = JSON.stringify(packed);
      if (new Blob([payload]).size > 25 * 1024 * 1024) throw new Error('Die Kopie ist größer als 25 MB.');
      const token = LocalStore.newId('');
      for (let offset = 0; offset < payload.length; offset += 24000) {
        const part = payload.slice(offset, offset + 24000);
        if (!appNotify('device-copy', { token, offset, part, last: offset + part.length === payload.length })) throw new Error('App nicht erreichbar.');
        if (offset % 240000 === 0) await sleep(10);
      }
      toast('Kopie an die App übergeben. Speicherstatus auf der Startseite prüfen.');
    } catch (e) { toast(e.message, 'error'); }
  }

  let last = null, open = false, rows = [], old = false;
  /** Vor dem Zeichnen der Übersicht: Gerätespeicher lesen */
  async function load(user) {
    rows = old || !user || user.pupil || window.LocalWork ? [] : (await found().catch(() => [])).filter((x) => !uploaded.has(x.id) || !IN_APP);
  }
  const items = (user) => rows.filter((x) => !x.owner || x.owner === user.id);
  const auto = (user) => !store.get(off(user), false);
  const tried = new Set(); // je Fassung nur einmal versuchen, bis die Verbindung wiederkommt
  const rights = (list) => (list.some((x) => x.files) ? confirmBox('Ich darf die enthaltenen Dateianhänge auf diesen Server übertragen.', 'Rechte bestätigen', { safe: true }) : true);
  /** Von der Übersicht nach dem Laden gerufen; alive(): noch dort? reload(): Liste neu laden */
  async function sync(user, alive, reload) {
    last = { user, alive, reload };
    if (busySync || !user || user.pupil || !auto(user) || window.lessonStore?.offline()) return;
    busySync = true;
    try {
      const { ids } = await api('/api/deleted').catch(() => ({ ids: [] })); // Schule mit älterem Stand: nichts bekannt
      if (ids.length) {
        if (IN_APP) appNotify('device-prune', { owner: user.id, sids: ids }); else await LocalStore.prune(QZ.origin, user.id, ids).catch(() => {});
      }
      if (!rows.length) return;
      const info = await api('/api/info').catch(() => null);
      if (!info) return;
      if (!(info.app?.features || []).includes('device')) { old = true; rows = []; return reload(); } // Schule mit älterem Stand
      const list = items(user).filter((x) => !x.elsewhere && !tried.has(x.id + x.updatedAt));
      if (!list.length) return;
      for (const x of list) tried.add(x.id + x.updatedAt);
      const r = await run(list.map((x) => x.id));
      if (r.ok.length && alive()) reload();
      if (r.failed.length) toast([...new Set(r.failed)].join(' '), 'error');
      else toast(done(r.ok.length), 'ok');
    } catch { /* bleibt als „Lokal“ stehen, der nächste Versuch folgt */ } finally { busySync = false; }
  }
  let busySync = false;
  /** Schalter im Konto-Menü */
  const setAuto = (user, on) => { if (on) store.del(off(user)); else store.set(off(user), true); if (on) retry(); };
  const done = (n) => (n === 1 ? 'Die Präsentation ist jetzt in deinem Konto.' : `${n} Präsentationen sind jetzt in deinem Konto.`);
  /** Mehrere Präsentationen aus einem Konto auf einem anderen Server: auswählen, was hochgeladen wird */
  function askDialog(list, first, reload, user) {
    if (open) return;
    open = true;
    modal((close) => {
      const picked = new Set([first.id]);
      const err = h('div.error-msg', { role: 'alert' });
      const ok = h('button.btn.primary', { type: 'button', onclick: go }, 'Hochladen');
      const cancel = h('button.btn', { type: 'button', onclick: () => close() }, 'Abbrechen');
      const boxes = list.map((x) => {
        const box = h('input', { type: 'checkbox', checked: picked.has(x.id), onchange: () => { if (box.checked) picked.add(x.id); else picked.delete(x.id); count(); } });
        return h('label.dev-row', box, h('span', plain(x.title) || 'Ohne Titel'));
      });
      const inputs = boxes.map((x) => x.querySelector('input'));
      const all = h('button.btn.ghost.small', { type: 'button', onclick: () => { const on = picked.size < list.length; for (const [i, b] of inputs.entries()) { b.checked = on; if (on) picked.add(list[i].id); else picked.delete(list[i].id); } count(); } }, 'Alle auswählen');
      const count = () => { ok.disabled = !picked.size; };
      async function go() {
        const chosen = list.filter((x) => picked.has(x.id)), ids = chosen.map((x) => x.id);
        if (!await rights(chosen)) return;
        const lock = (on) => { for (const b of [ok, cancel, all, ...inputs]) b.disabled = on; };
        const step = (n) => { ok.textContent = `Lädt hoch … ${Math.min(n + 1, ids.length)} von ${ids.length}`; };
        err.textContent = '';
        lock(true);
        step(0);
        try {
          const r = await run(ids, step);
          if (r.ok.length) reload();
          if (r.failed.length) throw new Error(`${r.ok.length ? nOf(r.ok.length, 'Präsentation ist', 'Präsentationen sind') + ' im Konto, aber: ' : ''}${[...new Set(r.failed)].join(' ')}`);
          close();
          toast(done(ids.length), 'ok');
        } catch (e) {
          lock(false);
          ok.textContent = 'Noch einmal';
          err.textContent = e.message;
          if (!err.isConnected) toast(e.message, 'error'); // Fenster inzwischen geschlossen, das Hochladen lief weiter
        }
      }
      return [h('h2', icon('tablet'), ' Präsentationen hochladen?'),
        h('p', h('b', user.name), ' · ', QZ.host),
        h('p', `Diese ${list.length} Präsentationen stammen aus einem Konto auf einem anderen Server. Welche möchtest du in dieses Konto hochladen?`),
        all, h('div.dev-list', boxes), err,
        h('div.row-between.dev-acts', h('div.loc-acts', cancel, ok))];
    }, { onClose: () => { open = false; } });
  }
  /** „Hochladen“ an einer lokalen Präsentation: bei mehreren von einem anderen Server gleich alle zur Auswahl */
  function many(x) {
    const list = last ? items(last.user).filter((y) => y.elsewhere) : [];
    if (!x.elsewhere || list.length < 2) return false;
    askDialog(list, x, last.reload, last.user);
    return true;
  }
  /** Lokale Präsentation starten ('start'), bearbeiten ('edit') oder nur hochladen ('up'): erst fragen. → Kennung im Konto, '' (unbekannt) oder null (abgebrochen) */
  function need(x, why) {
    return new Promise((resolve) => {
      let sid = null;
      modal((close) => {
        const err = h('div.error-msg', { role: 'alert' });
        const label = why === 'start' ? 'Hochladen und starten' : why === 'edit' ? 'Hochladen und bearbeiten' : 'Hochladen';
        const cancel = h('button.btn', { type: 'button', onclick: () => close() }, 'Abbrechen');
        const ok = h('button.btn.primary', { type: 'button', onclick: async () => {
          if (!await rights([x])) return;
          err.textContent = '';
          ok.disabled = true;
          ok.textContent = 'Lädt hoch …';
          try {
            if (!uploaded.has(x.id) || !IN_APP) {
              const r = await run([x.id]);
              if (r.failed.length) throw new Error(r.failed[0]);
            }
            if (!ok.isConnected) return last?.alive() && last.reload(); // inzwischen geschlossen: nur die Liste erneuern
            sid = uploaded.get(x.id) || '';
            close();
          } catch (e) {
            ok.disabled = false;
            ok.textContent = 'Noch einmal';
            err.textContent = e.message;
            if (!err.isConnected) toast(e.message, 'error');
          }
        } }, label);
        return [h('h2', icon('tablet'), ' In dein Konto hochladen?'),
          h('div.dev-list', h('div.dev-row', h('span', plain(x.title) || 'Ohne Titel'))),
          h('p', why === 'start' ? 'Diese Präsentation liegt nur auf dem Gerät. Zum Starten muss sie auf dem Server liegen.' : why === 'edit' ? 'Diese Präsentation liegt nur auf dem Gerät. Zum Bearbeiten im Konto muss sie auf dem Server liegen.'
            : 'Diese Präsentation liegt nur auf dem Gerät. Hochgeladen findest du sie auf allen Geräten in deinem Konto.'),
          err, h('div.row-between.dev-acts', h('div.loc-acts', cancel, ok))];
      }, { small: true, onClose: () => resolve(sid) });
    });
  }
  // App: offline gestartet und jetzt wieder verbunden
  const retry = () => { tried.clear(); if (last && last.alive()) sync(last.user, last.alive, last.reload); };
  addEventListener('lesson-connected', retry);
  if (!window.lessonStore) addEventListener('online', retry);
  return { portable, copyToDevice, load, items, sync, many, need, auto, setAuto };
})();
