/* Serverwahl für lokale Präsentationen. Die Netzwerksuche liefert Adressen, keine Zugriffsrechte. */
'use strict';
const SessionServers = (() => {
  const request = api;
  let connected = null;
  const access = url => connected?.url === url ? connected.token : '';
  const disconnect = () => { connected = null; };
  const savedKey = 'quize:session-servers';
  const app = !!window.QZ_APP;
  const normalize = value => QuizeQR.normalizeServer(value, { dev: !!window.QZ_APP?.dev });
  const saved = () => {
    const list = store.get(savedKey, []);
    return Array.isArray(list) ? list.filter(x => typeof x === 'string' && normalize(x) === x).slice(0, 20) : [];
  };
  function remember(url) {
    store.set(savedKey, [url, ...saved().filter(x => x !== url)].slice(0, 20));
  }
  // Nur auf Wunsch bleibt die Startberechtigung auf diesem Gerät.
  const deviceKey = 'quize:session-devices';
  function devices() {
    const d = store.get(deviceKey, {});
    if (!d || typeof d !== 'object' || Array.isArray(d)) return {};
    for (const [url, token] of Object.entries(d)) {
      const issued = parseInt(String(token).split('.')[2], 36);
      if (!Number.isFinite(issued) || issued + 365 * 86400000 <= Date.now()) delete d[url];
    }
    return d;
  }
  if (store.get(deviceKey)) store.set(deviceKey, devices());
  const device = url => { const d = devices(), t = Object.hasOwn(d, url) ? d[url] : ''; return typeof t === 'string' && /^qzg1\.[\w.-]{20,200}$/.test(t) ? t : ''; };
  function setDevice(url, token) {
    const d = devices();
    if (!token && access(url)) disconnect();
    if (token) d[url] = token; else delete d[url];
    store.set(deviceKey, d);
  }
  function error(e) {
    if (e.code === 'LAN_DENIED') return 'Lokales Netzwerk ist gesperrt. Bitte in den App-Einstellungen erlauben oder eine Adresse eingeben.';
    if (e.name === 'TimeoutError' || e.name === 'AbortError') return 'Der Server antwortet nicht. Bitte WLAN und Adresse prüfen.';
    if (e.status === 413) return 'Die Präsentation ist für diesen Server zu groß. Bitte Bilder verkleinern.';
    if (e.status === 429 && e.data?.code === 'KEY_LOCKED' && e.message) return e.message; // zu viele falsche Schlüssel: Wartezeit vom Server
    if (e.data?.code === 'GUEST_LIMIT' && e.message) return e.message; // Grenze der Organisation erreicht
    if (e.status === 429) return 'Der Server ist ausgelastet. Bitte später erneut versuchen.';
    if (e instanceof TypeError || e.status >= 500) return 'Keine Verbindung zum Server. Bitte WLAN, Adresse und HTTPS-Zertifikat prüfen.';
    return e.message || 'Die Verbindung ist fehlgeschlagen. Bitte erneut versuchen.';
  }
  // API 1 vor Einführung der Spielauskunft unterstützt den bisherigen Sitzungsstart.
  const protocol = 1;
  async function check(url) {
    const res = await fetch(QZ.url(url + '/api/guest/info'), {
      cache: 'no-store', credentials: 'omit', redirect: 'error', signal: AbortSignal.timeout(5000)
    });
    const info = await res.json().catch(() => null);
    if (res.status === 403) throw new Error('Dieses Netzwerk ist nicht freigegeben. Bitte mit dem freigegebenen Netz verbinden oder die Administration fragen.');
    if (res.ok && info?.api > 1) throw new Error('Dieser Server benötigt eine neuere QuizE-App. Bitte die App aktualisieren.');
    if (!res.ok || info?.api !== 1) throw new Error('Kein kompatibler QuizE-Server. Bitte Adresse oder Serverversion prüfen.');
    if (!info.sessionOnly && !info.guestSessions) throw new Error('Dieser Server erlaubt gerade keine Gast-Sitzungen. Bitte anmelden oder einen anderen Server wählen.');
    const live = info.live;
    if (live != null && (live.protocol !== protocol || !Array.isArray(live.games))) {
      throw new Error(live.protocol > protocol ? 'Das Sitzungsprotokoll ist neuer. Bitte die QuizE-App aktualisieren.'
        : 'Das Sitzungsprotokoll passt nicht. Bitte den Server aktualisieren oder einen anderen wählen.');
    }
    return { url, live, guest: !info.sessionOnly, locked: !info.sessionOnly && !!info.guestKey, canConnect: !!info.canConnect };
  }
  /** Zugang prüfen und dieses Gerät verbinden. key = Schlüssel, Geräte-Token oder Zugang aus dem QR-Code; live() = Fenster noch offen → verbunden? */
  async function grant(url, key, keep, live) {
    const result = await request(url + '/api/guest/sessions/connect', {
      body: {}, anonymous: true, headers: { 'X-Quize-Host': key }, signal: AbortSignal.timeout(8000)
    });
    if (!live()) return false;
    if (typeof result.device !== 'string' || !/^qzg1\.[\w.-]{20,200}$/.test(result.device)) throw new Error('Ungültige Serverantwort.');
    remember(url);
    setDevice(url, keep ? result.device : null);
    connected = { url, token: result.device };
    return true;
  }
  /** QR-Code einer Organisation gescannt: Adresse zeigen, dann ohne Eingabe des Schlüssels verbinden → { url, guest, locked } oder null */
  function connectQr(url, token) {
    return new Promise(resolve => {
      let closed = false, selected = null;
      modal(close => {
        const persist = h('input', { type: 'checkbox', name: 'rememberHost', checked: !!device(url) });
        const note = h('div.error-msg', { role: 'alert' });
        const submit = h('button.btn.primary', { type: 'button', autofocus: true, onclick: async () => {
          submit.disabled = persist.disabled = true;
          submit.textContent = 'Verbinde …';
          note.textContent = '';
          try {
            const target = await check(url);
            if (closed || !await grant(url, token, persist.checked, () => !closed)) return;
            selected = target;
            close();
          } catch (e) {
            if (closed) return;
            note.textContent = error(e);
            submit.disabled = persist.disabled = false;
            submit.textContent = 'Verbinden';
          }
        } }, 'Verbinden');
        return [h('h2', 'Mit dem Session-Server verbinden?'),
          h('div.session-part',
            h('b', 'Gast-Sitzung · ' + new URL(url).host),
            h('p.muted', 'Verbinde nur, wenn du diese Adresse kennst. Danach startest du Sitzungen von diesem Gerät ohne Konto und ohne Schlüssel.'),
            h('label.remember', persist, h('span', h('b', 'Startberechtigung merken'), h('small', '365 Tage ab der letzten Nutzung. Nur auf privaten Geräten.'))),
            note),
          h('div.row-between.session-foot', h('button.btn', { type: 'button', onclick: close }, 'Abbrechen'), submit)];
      }, { onClose: () => { closed = true; resolve(selected); } });
    });
  }
  async function checkStart(url, guest, body) {
    const target = await check(url);
    if (target.guest !== guest) throw new Error('Der Servermodus hat sich geändert. Bitte den Session-Server erneut verbinden.');
    const games = [body.game?.kind, ...(body.survey?.questions || []).map(q => q.mini === 'vote' ? 'random' : q.mini)].filter(Boolean); // eingesetzte Abstimmungen gibt es seit „random“
    if (target.live) {
      if (games.some(game => !target.live.games.includes(game)))
        throw new Error('Dieser Server unterstützt ein benötigtes Minispiel noch nicht. Bitte den Server aktualisieren oder einen anderen wählen.');
      body.liveProtocol = protocol;
    } else if (games.length || ['random', 'host', 'vote'].includes(body.miniMode)) {
      if (!await confirmBox('Dieser ältere Server meldet keine Spielliste. Einzelne Minispiele könnten fehlen. Trotzdem starten?', 'Trotzdem starten', { safe: true }))
        throw new Error('Start abgebrochen.');
    }
  }
  async function discover() {
    if (!app || !window.Capacitor?.isNativePlatform?.()) return [];
    const plugin = Capacitor.Plugins?.QuizeView || Capacitor.registerPlugin('QuizeView');
    const result = await plugin.discover();
    return (result.urls || []).slice(0, 12).filter(x => typeof x === 'string' && normalize(x) === x);
  }
  /** Mit dem Schulkonto arbeiten: in der App die Schulauswahl der Startseite, im Browser die Anmeldung dieses Servers */
  const platform = () => location.assign(app ? 'index.html#server' : '/teacher#/login');
  /** Womit verbinden? Sucht sofort im lokalen Netz und prüft dabei alle bekannten Adressen (Punkt grün = verfügbar, rot = nicht).
   *  manage: Zugang vorab prüfen, ohne zu starten. → { url, guest, locked } oder null */
  function choose(current, manage = false) {
    return new Promise(resolve => {
      let closed = false, busy = false, found = [], selected = null, scan = 0;
      const local = !app ? QZLocalOrigin : null;
      const states = new Map(); // Adresse → { is: 'wait' | 'on' | 'off', text }
      modal(close => {
        const status = h('p.muted.session-status', { role: 'status' });
        const msg = h('div.error-msg', { role: 'alert' });
        const list = h('div.session-choices');
        const again = h('button.btn.small', { type: 'button', autofocus: true, onclick: search }, icon('refresh-cw'), h('span', ' Suchen'));
        const address = h('input.input', { placeholder: 'quiz.beispiel.de', inputmode: 'url', autocapitalize: 'off', autocomplete: 'off', spellcheck: 'false', 'aria-label': 'Serveradresse' });
        const addresses = () => [...new Set([current, local, ...saved(), ...found].filter(Boolean))];
        /** Erreichbar und für Sitzungen ohne Konto offen? */
        async function probe(url, token) {
          states.set(url, { is: 'wait', text: 'Wird geprüft …' });
          let state;
          try {
            const target = await check(url);
            state = { is: 'on', text: 'Verfügbar', known: !!device(url), live: target.live };
          }
          catch (e) { state = { is: 'off', text: 'Nicht verfügbar', why: error(e) }; }
          if (closed || token !== scan) return;
          states.set(url, state);
          draw();
        }
        function authorize(target) {
          const { url, guest } = target;
          const password = h('input.input', { type: 'password', required: true, maxlength: 256, autocomplete: 'off', id: 'server-password' });
          const persist = h('input', { type: 'checkbox', name: 'rememberHost', checked: !!device(url) });
          const note = h('div.error-msg', { role: 'alert' });
          const submit = h('button.btn.primary', { type: 'submit' }, 'Verbinden');
          const back = h('button.btn', { type: 'button', onclick: () => {
            form.replaceWith(panel);
            footer.hidden = false;
            status.textContent = 'Wähle einen Server aus.';
            again.focus();
          } }, 'Zurück');
          const form = h('form.session-part', { onsubmit: e => {
            e.preventDefault();
            const value = password.value.trim();
            if (value) verify(guest ? encodeURIComponent(value.normalize('NFC')) : value);
          } },
            h('b', (guest ? 'Gast-Sitzung · ' : 'Session-Server · ') + new URL(url).host),
            h('label', { for: password.id }, guest ? 'Schlüssel deiner Organisation' : 'Startschlüssel'), password,
            h('label.remember', persist, h('span', h('b', 'Startberechtigung merken'), h('small', '365 Tage ab der letzten Nutzung. Nur auf privaten Geräten.'))),
            note, h('div.row-between', back, submit));
          panel.replaceWith(form);
          footer.hidden = true;
          async function verify(key) {
            if (submit.disabled || closed) return;
            submit.disabled = back.disabled = password.disabled = persist.disabled = true;
            submit.textContent = 'Verbinde …';
            note.textContent = '';
            try {
              if (!await grant(url, key, persist.checked, () => !closed)) return;
              selected = target;
              close();
            } catch (e) {
              if (closed) return;
              if (e.data?.code === 'HOST_KEY') {
                if (device(url)) persist.checked = false;
                setDevice(url, null);
                password.value = '';
              }
              note.textContent = error(e);
              submit.disabled = back.disabled = password.disabled = persist.disabled = false;
              submit.textContent = 'Verbinden';
              password.focus();
            }
          }
          const token = access(url) || device(url);
          if (token) verify(token);
          else password.focus();
        }
        async function use(url, addOnly = false) {
          if (busy || closed) return;
          if (!url) { msg.textContent = 'Bitte eine gültige HTTPS-Adresse eingeben.'; return; }
          busy = true;
          msg.textContent = '';
          status.textContent = 'Verbinde mit ' + new URL(url).host + ' …';
          try {
            const target = await check(url);
            if (closed) return;
            states.set(url, { is: 'on', text: 'Verfügbar', known: !!device(url), live: target.live });
            if (manage && !addOnly) {
              if (target.canConnect) authorize(target);
              else status.textContent = 'Dieser Server prüft den Schlüssel erst beim Sitzungsstart. Bitte „Starten“ bei einer Präsentation wählen.';
            } else if (manage) {
              remember(url);
              address.value = '';
              status.textContent = 'Server gespeichert.';
              draw();
            } else {
              selected = target;
              close();
            }
          } catch (e) {
            if (closed) return;
            states.set(url, { is: 'off', text: 'Nicht verfügbar', why: error(e) });
            status.textContent = '';
            msg.textContent = error(e);
            draw();
          } finally { busy = false; }
        }
        function draw() {
          const known = saved(), focus = list.contains(document.activeElement) ? document.activeElement.dataset.key : null;
          list.replaceChildren(...addresses().map(url => {
            const state = states.get(url) || { is: 'wait', text: 'Wird geprüft …' }, host = new URL(url).host;
            const tags = [state.text, state.known && 'Gerät freigegeben', url === current && state.is === 'on' && (access(url) ? 'Verbunden' : 'Ausgewählt'), url === local && 'Diese Plattform', found.includes(url) && 'Im LAN', known.includes(url) && 'Gespeichert',
              (app || url !== local) && state.is === 'on' && (state.live ? 'Server ' + state.live.version : 'Älterer Server · Schlüssel beim Start')].filter(Boolean);
            return h('div.session-choice',
              h('button.btn', { type: 'button', 'data-key': 'use ' + url, 'data-state': state.is, title: state.why || null, onclick: () => use(url) },
                h('i.session-dot', { 'aria-hidden': 'true' }), h('span', h('b', host), h('small', tags.join(' · '))), icon('arrowRight')),
              known.includes(url) ? h('button.btn.icon.ghost', { type: 'button', 'data-key': 'del ' + url, title: 'Aus Liste entfernen', 'aria-label': 'Entfernen ' + host, onclick: () => {
                if (busy) return;
                store.set(savedKey, saved().filter(x => x !== url));
                setDevice(url, null);
                states.set(url, { ...state, known: false });
                status.textContent = 'Aus der Liste entfernt. Im LAN erreichbare Server können weiterhin gefunden werden.';
                draw();
              } }, icon('trash')) : null);
          }));
          if (focus) [...list.querySelectorAll('button')].find(b => b.dataset.key === focus)?.focus();
        }
        async function search() {
          const token = ++scan;
          msg.textContent = '';
          status.textContent = app ? 'Suche im lokalen Netzwerk …' : 'Server werden geprüft …';
          again.disabled = true;
          const checks = addresses().map(url => probe(url, token)); // bekannte Server nicht auf die Suche warten lassen
          draw();
          let problem = '';
          try {
            const urls = await discover();
            if (closed || token !== scan) return;
            const before = addresses();
            found = urls;
            checks.push(...addresses().filter(url => !before.includes(url)).map(url => probe(url, token)));
            draw();
          } catch (e) { problem = error(e); }
          await Promise.all(checks);
          if (closed || token !== scan) return;
          again.disabled = false;
          if (busy) return;
          const ready = addresses().filter(url => states.get(url)?.is === 'on').length;
          status.textContent = ready ? (ready === 1 ? 'Ein Server ist verfügbar.' : ready + ' Server sind verfügbar.')
            : app ? 'Kein Session-Server verfügbar. Bist du im selben WLAN? Du kannst auch eine Adresse eingeben.' : 'Kein Session-Server verfügbar. Du kannst eine HTTPS-Adresse eingeben.';
          if (problem) msg.textContent = problem;
        }
        /** QR-Code der Organisation: enthält Adresse und Zugang */
        const scanQr = () => qrScanDialog(async found => {
          const target = await connectQr(found.server, found.token);
          if (!target || closed) return;
          selected = target;
          close();
        }, raw => {
          const found = QuizeQR.parseScan(raw, { dev: !app || !!window.QZ_APP.dev });
          return found.kind === 'guest' ? { value: found } : { error: 'Das ist kein QR-Code für Gast-Sitzungen. Du bekommst ihn von der Leitung deiner Organisation.' };
        });
        const panel = h('section.session-part', { 'data-tour': 'srv.list' },
            h('div.session-head', icon('server'), h('b', 'Session-Server'), again),
            h('p.muted', 'Ohne Konto. Der Server erhält nur für die Dauer der Sitzung eine Kopie.'),
            status, list, msg,
            h('form.session-address', { 'data-tour': 'srv.address', onsubmit: e => { e.preventDefault(); use(normalize(address.value), true); } },
              address, h('button.btn', { type: 'submit' }, manage ? 'Hinzufügen' : 'Verbinden')),
            h('button.btn', { type: 'button', onclick: scanQr }, icon('qr'), 'QR-Code scannen'));
        const footer = h('div.row-between.session-foot', h('span'), h('button.btn', { type: 'button', onclick: close }, manage ? 'Fertig' : 'Abbrechen'));
        search();
        return [h('div.sd-head.server-header',
          h('div.sd-title', h('h2', manage ? 'Session-Server verwalten' : 'Womit starten?')),
          tourBtn(manage ? 'servers' : 'starton'),
          h('button.btn.icon.ghost.sd-x', { type: 'button', title: 'Schließen', 'aria-label': 'Schließen', onclick: close }, icon('close'))),
          panel,
          manage ? null : h('button.session-platform', { type: 'button', 'data-tour': 'srv.platform', onclick: platform },
            icon('school'), h('span', h('b', 'Bei einer Plattform anmelden'), h('small', 'Mit deinem Konto. Präsentationen und Ergebnisse bleiben dort gespeichert.')), icon('arrowRight')),
          footer];
      }, { tour: manage ? 'servers' : 'starton', onClose: () => { closed = true; resolve(selected); } });
    });
  }
  const QZLocalOrigin = QZ.origin;
  return { choose, connectQr, checkStart, access, disconnect, platform, remember, device, setDevice, error };
})();
