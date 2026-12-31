/* Gerätespeicher für Präsentationen, die ohne Anmeldung gebaut wurden (IndexedDB „quize-local“).
 *
 * Gemeinsam genutzt von bauen.html (local.js: Editor und Abgeben), der Übersicht nach dem Anmelden (local-import.js)
 * und der Startoberfläche der QuizE-App (app/launcher). Braucht shared.js. */
'use strict';
const LocalStore = (() => {
  const database = new Promise((resolve, reject) => {
    const open = indexedDB.open('quize-local', 2);
    open.onupgradeneeded = () => {
      for (const name of ['decks', 'images', 'dirs']) if (!open.result.objectStoreNames.contains(name)) open.result.createObjectStore(name);
    };
    open.onsuccess = () => resolve(open.result);
    open.onerror = () => reject(new Error('Der Gerätespeicher ist nicht verfügbar (z. B. im privaten Fenster).'));
  });
  database.catch(() => {});
  async function db(name, fn, mode = 'readonly') {
    const base = await database;
    return new Promise((resolve, reject) => {
      const tx = base.transaction(name, mode);
      const r = fn(tx.objectStore(name));
      tx.oncomplete = () => resolve(r && r.result);
      tx.onabort = () => reject(new Error(tx.error && tx.error.name === 'QuotaExceededError' ? 'Der Speicher des Geräts ist voll.' : 'Speichern auf dem Gerät hat nicht geklappt.'));
    });
  }
  const allDecks = async () => (await db('decks', (s) => s.getAll())).sort((a, b) => b.updatedAt - a.updatedAt);
  const getDeck = (id) => db('decks', (s) => s.get(id));
  const putDeck = (d) => db('decks', (s) => s.put(d, d.id), 'readwrite');
  const newId = (p) => p + [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, '0')).join('');

  const imageNames = (deck) => new Set((deck.questions || []).flatMap((q) => [q.image, q.image2, q.bg, ...(q.optionImages || [])]).filter((x) => /^photo_[a-f0-9]{32}$/.test(x || '')));
  /** Präsentation mit eingebetteten Bildern; load(name) → Blob */
  async function pack(deck, load, files = false) {
    const data = async (name) => {
      if (!name) return '';
      const blob = await load(name);
      if (!blob) throw new Error('Ein Bild fehlt. Übertragung abgebrochen.');
      return blobToDataUrl(blob);
    };
    const questions = [];
    for (const { id, image, image2, bg, optionImages, ...q } of deck.questions) {
      const extra = { imageData: await data(image), image2Data: await data(image2), bgData: await data(bg) };
      for (const k of Object.keys(extra)) if (extra[k]) q[k] = extra[k];
      if (Array.isArray(optionImages)) q.optionImages = await Promise.all(optionImages.map(data));
      questions.push(q);
    }
    return { format: 'quize', version: 2, title: deck.title, theme: deck.theme, ...(deck.design ? { design: deck.design } : {}), ...(deck.pinDefault ? { pinDefault: deck.pinDefault } : {}), ...(deck.bgDefault ? { bgDefault: deck.bgDefault } : {}), ...(deck.blurDefault ? { blurDefault: deck.blurDefault } : {}), qa: !!deck.qa, ...(deck.levels ? { levels: true } : {}),
      ...((deck.outline || []).length ? { outline: deck.outline } : {}), ...((deck.sources || []).length ? { sources: deck.sources } : {}), ...((deck.misconceptions || []).length ? { misconceptions: deck.misconceptions } : {}), ...(deck.curriculum ? { curriculum: deck.curriculum } : {}), materials: (deck.materials || []).filter((x) => x.kind === 'link' || files && x.kind === 'file'), questions };
  }
  const localBlob = async (name) => (await db('images', (s) => s.get(name)))?.blob;
  const isId = (x) => /^local_[a-f0-9]{32}$/.test(x || '');

  // ---------------------------------------------------------------- Ins Konto übernehmen (Server: /api/device in collect.js)
  /** Noch nicht bearbeitet: die leere Titelfolie einer neuen Präsentation */
  const untouched = (d) => !d.materials?.length && !d.outline?.length && !d.sources?.length && d.questions.length === 1 && d.questions[0].type === 'content' && !['title', 'text', 'image', 'bg'].some((k) => d.questions[0][k]) && d.title === 'Neue Präsentation';
  /** Was liegt hier und ist (so) noch in keinem Konto? d.synced = { sid, ver, at, owner } nach dem Hochladen.
   *  d.copyOf = { server, at }: bewusst angelegte Gerätekopie, zählt erst nach einer Änderung als eigene Präsentation */
  const syncFor = (d, server) => d.targets?.[server] || (d.synced?.server === server ? d.synced : null);
  const open = async (server = QZ.origin) => (await allDecks()).filter(d => !untouched(d) && !(d.copyOf?.server === server && d.updatedAt <= d.copyOf.at) && !(syncFor(d, server)?.at >= d.updatedAt));
  const ownerAt = (d, server) => (d.mirror?.server === server ? d.mirror.owner : syncFor(d, server)?.owner);
  const markCopy = (d, server) => putDeck({ ...d, copyOf: { server, at: d.updatedAt } });
  /** Auf dem Server gelöscht (sids): unveränderte Kopien dieses Kontos hier entfernen. Hier Geändertes bleibt und wird neu hochgeladen. → Anzahl */
  async function prune(server, owner, sids) {
    const gone = new Set(sids), base = await database;
    return new Promise((resolve, reject) => {
      const tx = base.transaction(['decks', 'images'], 'readwrite'), decks = tx.objectStore('decks');
      let n = 0;
      tx.oncomplete = () => resolve(n);
      tx.onabort = () => reject(new Error('Lokale Daten konnten nicht gelöscht werden.'));
      const read = decks.getAll();
      read.onsuccess = () => {
        for (const d of read.result) {
          const at = syncFor(d, server);
          if (!at || !gone.has(at.sid) || !owner || ownerAt(d, server) !== owner || d.updatedAt > at.at) continue;
          if (Object.keys(d.targets || {}).some((x) => x !== server)) continue; // liegt auch in einem Konto auf einem anderen Server
          decks.delete(d.id);
          for (const name of imageNames(d)) tx.objectStore('images').delete(name);
          n++;
        }
      };
    });
  }
  /** Zeile für die Übersicht im Konto. slim: ohne Bilder und knapp, die Startseite der App gibt sie in der Adresse mit */
  function row(d, server = QZ.origin, slim = false) {
    const q = d.questions, seen = syncFor(d, server), from = d.mirror || d.synced;
    let first = q[0] || null, design = d.design;
    if (slim && first) {
      first = { ...first };
      for (const k of ['image', 'image2', 'bg', 'optionImages', 'notes', 'aim', 'insights', 'misconceptions', 'sign', 'goal']) delete first[k];
      if (JSON.stringify(first).length > 900) first = { type: 'content', layout: 'title', title: String(first.title || '').slice(0, 200) };
      if (design && JSON.stringify(design).length > 600) design = undefined;
    }
    return { id: d.id, title: String(d.title || '').slice(0, slim ? 80 : 120), theme: d.theme, design, first, count: q.length, slides: q.filter((x) => ['content', 'video'].includes(x.type)).length,
      types: [...new Set(q.map((x) => x.type))], quiz: q.some((x) => x.type === 'quiz'), createdAt: d.createdAt, updatedAt: d.updatedAt,
      files: !!d.materials?.some((m) => m.kind === 'file'), known: !!seen, // known: eine frühere Fassung ist schon auf diesem Server
      owner: ownerAt(d, server), elsewhere: !seen && !!from && from.server !== server }; // elsewhere: liegt in einem Konto auf einem anderen Server
  }
  /** Mit dem Einmal-Schlüssel eines angemeldeten Kontos hochladen. Das Original bleibt auf dem Gerät. → { ok, failed } */
  async function upload({ server = '', token, ids, step, clockOffset = 0, owner }) {
    const ok = [], failed = [], sids = {};
    const post = async (body) => {
      const r = await fetch(QZ.url(`${server}/api/device/${token}`), { method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'omit', body: JSON.stringify(body) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw Object.assign(new Error(d.error || 'Fehler ' + r.status), { status: r.status });
      return d;
    };
    for (const id of ids) {
      try {
        const deck = await getDeck(id);
        if (!deck) throw Object.assign(new Error('Eine Präsentation ist nicht mehr auf dem Gerät.'), { status: 1 });
        const target = server || QZ.origin;
        const prior = syncFor(deck, target);
        const survey = await pack(deck, localBlob, true);
        if (survey.materials.some(m => m.kind === 'file')) {
          const info = await fetch(QZ.url(server + '/api/info')).then(r => r.json());
          if (!info.app?.features?.includes('deviceFiles')) throw Object.assign(new Error('Der Server unterstützt noch keine Geräteübertragung mit Anhängen.'), { status: 1 });
          survey.rights = true;
        }
        const body = { key: id, title: deck.title, editedAt: (deck.editedAt || deck.updatedAt) + clockOffset, sid: prior?.sid, ver: prior?.ver, survey };
        let d;
        try { d = await post(body); } catch (e) { if (e.status) throw e; d = await post(body); } // Verbindung kurz weg: einmal wiederholen
        const now = await getDeck(id);
        const synced = { server: target, sid: d.sid, ver: d.ver, at: deck.updatedAt, ...(owner ? { owner } : {}) };
        if (now) await putDeck({ ...now, synced, targets: { ...now.targets, [target]: synced } });
        ok.push(id);
        sids[id] = d.sid;
      } catch (e) {
        const text = e.status ? e.message : 'Keine Verbindung. Auf dem Gerät ist alles noch da.';
        failed.push(text);
        post({ key: id, failed: text }).catch(() => {}); // die Schulansicht der App wartet auf eine Antwort
      }
      step?.(ok.length + failed.length);
    }
    return { ok, failed, sids };
  }
  // Ein einziges Importformat für Dateien und die Übergabe aus der Schulansicht.
  async function receive(d, dir = null, mirror = null, prior = null) {
    if (d && Array.isArray(d.surveys)) throw new Error('Das ist eine Sicherung mit mehreren Präsentationen. Die lässt sich nur mit einem Konto einlesen.');
    if (!d || !Array.isArray(d.questions) || (!mirror && !d.questions.length) || !d.questions.every((q) => q && typeof q === 'object' && typeof q.type === 'string')) throw new Error('In dieser Datei ist keine QuizE-Präsentation.');
    if (d.questions.length > 320) throw new Error('Mehr als 320 Folien. Die Kopie wurde nicht angelegt.');
    const images = new Map();
    function put(x) {
      if (!x) return '';
      const match = /^data:(image\/(?:png|jpeg|webp|gif|svg\+xml));base64,/i.exec(x);
      if (!match) throw new Error('Ungültiges Bild in der Präsentation.');
      const name = newId('photo_');
      const blob = new Blob([Uint8Array.from(atob(x.slice(match[0].length)), c => c.charCodeAt(0))], { type: match[1] });
      images.set(name, { blob, at: Date.now() });
      return name;
    }
    const questions = [];
    for (const { imageData, image2Data, bgData, image, image2, bg, ...q } of d.questions) {
      const extra = { image: await put(imageData), image2: await put(image2Data), bg: await put(bgData) };
      for (const k of Object.keys(extra)) if (extra[k]) q[k] = extra[k];
      if (Array.isArray(q.optionImages)) q.optionImages = await Promise.all(q.optionImages.map(put));
      q.id = newId('').slice(0, 10);
      questions.push(q);
    }
    const deck = { id: newId('local_'), createdAt: Date.now(), updatedAt: Date.now(), title: String(d.title || 'Ohne Titel').slice(0, 120), dir, qa: !!d.qa, ...(d.theme ? { theme: d.theme } : {}), ...(d.design ? { design: d.design } : {}), ...(d.pinDefault ? { pinDefault: d.pinDefault } : {}), ...(d.bgDefault ? { bgDefault: d.bgDefault } : {}), ...(d.blurDefault ? { blurDefault: d.blurDefault } : {}), ...(d.levels ? { levels: true } : {}),
      ...(Array.isArray(d.outline) ? { outline: d.outline } : {}), ...(Array.isArray(d.sources) ? { sources: d.sources } : {}), ...(Array.isArray(d.misconceptions) ? { misconceptions: d.misconceptions } : {}), ...(Curriculum.clean(d.curriculum) ? { curriculum: Curriculum.clean(d.curriculum) } : {}), materials: (Array.isArray(d.materials) ? d.materials : []).filter(x => {
        if (x?.kind === 'link') return typeof x.url === 'string' && /^https?:\/\//i.test(x.url);
        if (x?.kind !== 'file' || typeof x.ext !== 'string' || typeof x.name !== 'string' || !/^data:[^;,]*;base64,[A-Za-z0-9+/=]+$/.test(x.data)) throw new Error('Unvollständiger Anhang.');
        return true;
      }), questions };
    const base = await database;
    return new Promise((resolve, reject) => {
      const tx = base.transaction(['images', 'decks', 'dirs'], 'readwrite');
      const decks = tx.objectStore('decks'), dirs = tx.objectStore('dirs');
      // Die Herkunft setzt ausschließlich die App. Keine vom Server gelieferte Geräte-ID verwenden.
      if (mirror) {
        const { server, owner, source, sid, ver, revision, path, pending, editedAt } = mirror;
        const read = decks.get(prior || deck.id);
        read.onsuccess = () => {
          const candidate = read.result;
          const linked = candidate?.mirror?.server === server && candidate.mirror.owner === owner && candidate.mirror.source === source;
          const old = linked || candidate?.targets?.[server]?.sid === sid ? candidate : null;
          if (old?.mirror?.revision === revision && old.mirror.server === server) return;
          if (old?.mirror && old.mirror.server !== server && old.editedAt >= editedAt) return;
          // Eine unabhängige lokale Bearbeitung niemals durch einen Hintergrundabgleich ersetzen.
          if (old && old.updatedAt > (old.synced?.at || 0)) {
            if ((old.editedAt || old.updatedAt) > editedAt) return;
            // Die ältere Gerätefassung bleibt eine eigenständige Kopie.
            const targets = { ...old.targets };
            delete targets[server];
            decks.put({ ...old, title: old.title + ' (ältere Fassung)', mirror: null, synced: null, targets }, old.id);
          } else if (old) {
            deck.id = old.id;
            deck.createdAt = old.createdAt;
            deck.targets = old.targets;
            deck.updatedAt = Math.max(deck.updatedAt, old.updatedAt + 1);
            for (const name of imageNames(old)) tx.objectStore('images').delete(name);
          }
          deck.editedAt = editedAt;
          deck.mirror = { server, owner, source, revision, pending };
          deck.synced = { server, sid, ver, at: deck.updatedAt, owner };
          deck.targets = { ...deck.targets, [server]: deck.synced };
          const folders = dirs.getAll();
          folders.onsuccess = () => {
            for (const item of path) {
              const known = folders.result.find(x => x.server === server && x.owner === owner && x.source === item.id);
              const folder = { server, owner, source: item.id, name: item.name, parent: deck.dir, id: known?.id || newId('dir_') };
              dirs.put(folder, folder.id);
              deck.dir = folder.id;
            }
            write();
          };
        };
      } else write();
      function write() {
        for (const [name, value] of images) tx.objectStore('images').put(value, name);
        decks.put(deck, deck.id);
      }
      tx.oncomplete = () => resolve(deck);
      tx.onabort = () => reject(new Error('Kopie nicht gespeichert. Bitte Gerätespeicher prüfen.'));
    });
  }
  async function organize(path, method, body) {
    const base = await database;
    return new Promise((resolve, reject) => {
      const tx = base.transaction(['dirs', 'decks'], 'readwrite');
      const dirs = tx.objectStore('dirs'), decks = tx.objectStore('decks');
      const id = path.split('/')[3];
      let result = {};
      tx.oncomplete = () => resolve(result);
      tx.onabort = () => reject(new Error('Ordner konnte nicht geändert werden.'));
      const read = dirs.getAll();
      read.onsuccess = () => {
        const list = read.result;
        if (method === 'GET') { result = list; return; }
        if (!id) {
          result = { id: newId('dir_'), name: body.name, parent: body.parent || null };
          dirs.put(result, result.id);
          return;
        }
        const item = list.find(x => x.id === id);
        if (id !== 'move' && !item) return tx.abort();
        if (method === 'PUT') {
          result = { ...item, name: body.name };
          dirs.put(result, id);
          return;
        }
        const del = method === 'DELETE', to = del ? item.parent : body.to;
        if (del) dirs.delete(id);
        for (const d of list) if (del ? d.parent === id : body.dirs.includes(d.id)) dirs.put({ ...d, parent: to }, d.id);
        const files = decks.getAll();
        files.onsuccess = () => {
          for (const d of files.result) if (del ? d.dir === id : body.surveys.includes(d.id)) decks.put({ ...d, dir: to }, d.id);
        };
      };
    });
  }
  async function clear(server, owner) {
    const base = await database;
    return new Promise((resolve, reject) => {
      const tx = base.transaction(['images', 'decks', 'dirs'], 'readwrite');
      tx.oncomplete = () => resolve();
      tx.onabort = () => reject(new Error('Lokale Daten konnten nicht gelöscht werden.'));
      if (!server) {
        for (const name of ['images', 'decks', 'dirs']) tx.objectStore(name).clear();
        return;
      }
      const decks = tx.objectStore('decks'), dirs = tx.objectStore('dirs');
      const matches = m => m?.server === server && m.owner === owner;
      const read = decks.getAll();
      read.onsuccess = () => {
        const keep = new Set();
        for (const d of read.result) {
          if (!matches(d.mirror)) { keep.add(d.dir); continue; }
          decks.delete(d.id);
          for (const name of imageNames(d)) tx.objectStore('images').delete(name);
        }
        const folders = dirs.getAll();
        folders.onsuccess = () => {
          for (const f of folders.result) if (!matches(f)) keep.add(f.parent);
          const parents = new Map(folders.result.map(f => [f.id, f.parent]));
          for (const id of keep) if (parents.get(id)) keep.add(parents.get(id));
          for (const f of folders.result) if (matches(f) && !keep.has(f.id)) dirs.delete(f.id);
        };
      };
    });
  }
  return { clear, receive, organize, db, allDecks, getDeck, putDeck, newId, imageNames, localBlob, pack, isId, open, row, prune, markCopy, upload };
})();
