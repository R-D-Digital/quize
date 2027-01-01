/* Passkeys: anmelden, einrichten, verwalten – im Browser und in der QuizE-App (Server: passkeys.js).
 *
 * In der App gibt es drei Fälle, erkennbar an „QuizEPasskey/<n>“ in der Browser-Kennung:
 *   fehlt  ältere App: Passkeys werden nicht angeboten
 *   1      App öffnet für den Passkey den Browser des Geräts (#/app-passkey/…) und bekommt das Ergebnis zurück
 *   2      Android: zusätzlich direkt in der App, wenn der Server die App kennt (appDirect). Klappt das nicht, gilt 1. */
'use strict';
const Passkey = (() => {
  const enc = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const dec = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
  const shell = IN_APP ? Number((navigator.userAgent.match(/\bQuizEPasskey\/(\d)/) || [])[1] || 0) : 0;
  const inPage = () => window.isSecureContext && typeof window.PublicKeyCredential === 'function' && !!navigator.credentials;
  const NO_DIRECT = 'ms:passkey-browser'; // direkter Weg in der App ging nicht → künftig gleich über den Browser
  let site = null; // Antwort von /api/info: { origin, appDirect }

  let asking = null; // gleichzeitige Fragen teilen sich eine Anfrage
  const load = () => (site ? Promise.resolve(site) : asking ||= api('/api/info').then((i) => (site = i.passkeys || { origin: null })).finally(() => { asking = null; }));
  const here = () => !!site && site.origin === QZ.origin;
  const direct = () => !IN_APP || (shell >= 2 && site.appDirect && inPage() && !store.get(NO_DIRECT, false));
  /** Gehen Passkeys hier? → '' oder der Grund */
  function why() {
    if (!site || !site.origin) return tx('Passkeys brauchen eine eigene Domain mit https. Frag die Admin ‹deiner Schule›.');
    if (!here()) return `Passkeys gehen nur unter ${site.origin}.`;
    if (IN_APP && !shell) return 'Diese Version der QuizE-App kann noch keine Passkeys. Bitte aktualisiere die App.';
    if (!IN_APP && !inPage()) return 'Dieser Browser kann keine Passkeys.';
    return '';
  }
  /** Fehler des Browsers verständlich machen */
  function explain(e, making) {
    if (e.status) return e; // Antwort des Servers
    const text = e.name === 'InvalidStateError' ? 'Auf diesem Gerät gibt es schon einen Passkey für dein Konto.'
      : e.name === 'NotAllowedError' ? (making ? 'Abgebrochen oder Zeit abgelaufen. Es wurde kein Passkey erstellt.' : 'Abgebrochen, oder auf diesem Gerät gibt es keinen Passkey für QuizE.')
        : e.name === 'NotSupportedError' || e.name === 'ConstraintError' ? 'Dieses Gerät kann keinen passenden Passkey erstellen. Richte zuerst eine Bildschirmsperre ein.'
          : e.name === 'SecurityError' ? 'Passkeys gehen unter dieser Adresse nicht.' : 'Das hat nicht geklappt: ' + e.message;
    return Object.assign(new Error(text), { name: e.name });
  }

  async function get(o) {
    let c;
    try { c = await navigator.credentials.get({ publicKey: { ...o, challenge: dec(o.challenge) } }); } catch (e) { throw explain(e, false); }
    const r = c.response;
    return { type: c.type, id: c.id, response: { clientDataJSON: enc(r.clientDataJSON), authenticatorData: enc(r.authenticatorData), signature: enc(r.signature), userHandle: r.userHandle && r.userHandle.byteLength ? enc(r.userHandle) : null } };
  }
  async function create(o) {
    const ids = (o.excludeCredentials || []).map((x) => ({ ...x, id: dec(x.id) }));
    let c;
    try { c = await navigator.credentials.create({ publicKey: { ...o, challenge: dec(o.challenge), user: { ...o.user, id: dec(o.user.id) }, excludeCredentials: ids } }); } catch (e) { throw explain(e, true); }
    const r = c.response;
    return { type: c.type, id: c.id, response: { clientDataJSON: enc(r.clientDataJSON), attestationObject: enc(r.attestationObject), transports: r.getTransports ? r.getTransports() : [] } };
  }
  /** Passkey abfragen und an den Server schicken; app = Hash des Geheimnisses der App */
  async function login(extra) {
    const o = await api('/api/login/passkey/options', { body: {} });
    const credential = await get(o);
    try { return await api('/api/login/passkey', { body: { credential, ...extra } }); }
    catch (e) {
      // Server kennt den Passkey nicht mehr: dem Passwort-Manager sagen, damit er ihn nicht weiter anbietet
      if (e.data && e.data.unknown && PublicKeyCredential.signalUnknownCredential) PublicKeyCredential.signalUnknownCredential({ rpId: o.rpId, credentialId: credential.id }).catch(() => {});
      throw e;
    }
  }

  // ---------------------------------------------------------------- QuizE-App: Weg über den Browser des Geräts
  let waiting = null; // was nach der Rückkehr passiert – nur der letzte Versuch zählt
  if (IN_APP) addEventListener('quize-app', (e) => {
    const d = e.detail || {};
    if (d.type !== 'passkey' || !waiting) return;
    const w = waiting; waiting = null;
    w(d);
  });
  function viaBrowser(mode, token, done) {
    waiting = done;
    if (!appNotify('passkey', { mode, token })) { waiting = null; throw new Error('Der Browser ließ sich nicht öffnen.'); }
  }
  const random = () => enc(crypto.getRandomValues(new Uint8Array(32)));
  /** In der App direkt versuchen; geht das nicht, beim nächsten Tippen den Browser nehmen */
  async function tryDirect(fn) {
    try { return await fn(); } catch (e) {
      if (!IN_APP || e.status) throw e;
      store.set(NO_DIRECT, true);
      throw new Error('Das hat in der App nicht geklappt. Tippe noch einmal – dann öffnet sich dein Browser.');
    }
  }

  /** Anmeldeseite: Knopf „Mit Passkey anmelden“ (erscheint nur, wenn es hier geht) */
  function loginButton({ remember, onError, onDone }) {
    const box = h('div.pk-login', { hidden: true });
    const btn = h('button.btn.big.block', { type: 'button' }, icon('fingerprint'), ' Mit Passkey anmelden');
    const hint = h('p.pk-wait', { role: 'status' });
    const finish = async (fn) => {
      btn.disabled = true; onError('');
      try { await onDone(await fn()); } catch (e) { onError(e.message); }
      btn.disabled = false;
    };
    btn.onclick = () => {
      if (direct()) return finish(() => tryDirect(() => login({ remember: remember() })));
      return (async () => {
        onError('');
        const verifier = random();
        viaBrowser('in', enc(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))), (d) => {
          hint.textContent = '';
          if (d.code) finish(() => api('/api/login/passkey/app', { body: { code: d.code, verifier, remember: remember() } }));
        });
        hint.textContent = 'Weiter geht es im Browser. Danach kommst du von selbst hierher zurück.';
      })().catch((e) => onError(e.message));
    };
    box.append(h('div.pk-or', 'oder'), btn, hint);
    load().then(() => { box.hidden = !!why(); }).catch(() => {});
    return box;
  }

  // ---------------------------------------------------------------- Mein Konto
  /** Bereich „Passkeys“ in „Mein Profil“ */
  function pane() {
    const box = h('div.pk-box', h('div.spinner'));
    function draw(r) {
      const reason = why(), full = r.passkeys.length >= r.max;
      box.replaceChildren(...[
        h('p.muted.dev-hint', 'Mit einem Passkey meldest du dich per Fingerabdruck, Gesicht oder PIN deines Geräts an – ohne Passwort und ohne Anmeldecode. Er lässt sich nicht abfangen oder erraten. Dein Passwort gilt weiter.'),
        r.passkeys.length ? h('ul.dev-items', ...r.passkeys.map((p) => h('li.dev-item',
          h('span.dev-ic', icon('fingerprint')),
          h('div.dev-txt', h('b', p.name, p.otherHost ? h('span.dev-badge.off', { title: `Gilt nur unter ${p.otherHost}` }, 'andere Adresse') : null),
            h('small', `erstellt ${dayDE(p.createdAt)} · ${p.lastUsedAt ? 'zuletzt ' + relTime(p.lastUsedAt) : 'noch nicht benutzt'}`)),
          h('button.btn.icon', { type: 'button', title: 'Umbenennen', 'aria-label': `${p.name} umbenennen`, onclick: () => dialog({ rename: p, onDone: draw }) }, icon('edit')),
          h('button.btn.icon', { type: 'button', title: 'Entfernen', 'aria-label': `${p.name} entfernen`, onclick: () => remove(p) }, icon('trash')))))
          : h('p.muted', 'Noch kein Passkey eingerichtet.'),
        reason ? h('p.pk-reason', icon('info'), ' ', reason) : null,
        h('div.adm-acts', h('button.btn.primary', { type: 'button', disabled: !!reason || full, onclick: () => dialog({ onDone: draw }) }, icon('plus'), ' Passkey hinzufügen')),
        full ? h('p.muted.dev-hint', `Mehr als ${r.max} Passkeys gehen nicht.`) : null,
      ].filter(Boolean));
    }
    async function remove(p) {
      if (!(await confirmBox(`Passkey „${p.name}“ entfernen? Damit kannst du dich dann nicht mehr anmelden. Lösche ihn danach auch auf dem Gerät oder im Passwort-Manager.`, 'Entfernen'))) return;
      try { draw(await api('/api/me/passkeys/' + p.id, { method: 'DELETE' })); toast('Passkey entfernt.', 'ok'); } catch (e) { toast(e.message, 'error'); }
    }
    Promise.all([api('/api/me/passkeys'), load()]).then(([r]) => draw(r), (e) => box.replaceChildren(h('p.error-msg', e.message)));
    return box;
  }
  const OFFER = 'ms:pk-offer';
  /** Nach dem Anmelden mit Passwort: Passkey anbieten – nur wenn es hier geht, noch keiner da ist und höchstens alle 30 Tage */
  async function offer() {
    if (Date.now() - (store.get(OFFER, 0) || 0) < 30 * 864e5) return;
    try {
      await load();
      if (why() || (await api('/api/me/passkeys')).passkeys.length) return;
    } catch { return; }
    if (!user || $('.modal-bg')) return; // inzwischen etwas anderes offen: beim nächsten Anmelden
    store.set(OFFER, Date.now());
    modal((close) => [
      h('h2', icon('fingerprint'), ' Nächstes Mal schneller anmelden'),
      h('p', { style: { margin: '0 0 10px' } }, 'Melde dich künftig mit Fingerabdruck, Gesicht oder der PIN dieses Geräts an – ohne Passwort und ohne Code. Das ist auch sicherer: Einen Passkey kann dir niemand über eine gefälschte Seite abluchsen.'),
      h('p.muted', { style: { margin: '0 0 18px' } }, 'Nimm dafür nur eigene Geräte. Dein Passwort gilt weiter.'),
      h('div.row-between', { style: { justifyContent: 'flex-end', gap: '8px', flexWrap: 'wrap' } },
        h('button.btn', { type: 'button', onclick: close }, 'Später'),
        h('button.btn.primary', { type: 'button', onclick: () => { close(); dialog({ fresh: true, onDone: () => {} }); } }, icon('fingerprint'), ' Passkey einrichten')),
    ]);
  }
  /** Passkey einrichten (Name und Passwort) oder umbenennen; fresh = gerade mit Passwort angemeldet: keine zweite Eingabe */
  function dialog({ rename = null, onDone, fresh = false } = {}) {
    modal((close) => {
      const err = h('div.error-msg', { role: 'alert' });
      const wait = h('p.pk-wait', { role: 'status' });
      const form = h('form', { novalidate: true },
        h('label.field', { 'data-tour': 'pk.name' }, h('span', 'Name des Passkeys'), h('input', { name: 'name', value: rename ? rename.name : '', placeholder: 'z. B. Diensthandy', maxlength: 60, autocomplete: 'off' })),
        rename ? null : h('label.field', { 'data-tour': 'pk.pass', hidden: fresh }, h('span', 'Dein Passwort (zur Sicherheit)'), h('input', { name: 'current', type: 'password', autocomplete: 'current-password', required: true })),
        err, wait,
        h('div.row-between', { style: { justifyContent: 'flex-end', gap: '8px', flexWrap: 'wrap' } },
          h('button.btn', { type: 'button', onclick: close }, 'Abbrechen'),
          h('button.btn.primary', { type: 'submit', 'data-tour': 'pk.ok' }, rename ? 'Speichern' : 'Passkey erstellen')));
      const done = (r, text) => { close(); toast(text, 'ok'); onDone(r); };
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        err.textContent = wait.textContent = '';
        const name = form.elements.name.value.trim(), btn = form.querySelector('[type=submit]');
        if (rename && !name) { err.textContent = 'Bitte einen Namen angeben.'; return; }
        const pass = form.querySelector('[data-tour="pk.pass"]'), ask = pass && !pass.hidden;
        if (ask && !form.current.value) { err.textContent = 'Bitte dein Passwort eingeben.'; return; }
        btn.disabled = true;
        try {
          if (rename) return done(await api('/api/me/passkeys/' + rename.id, { method: 'PUT', body: { name } }), 'Passkey umbenannt.');
          const current = ask ? form.current.value : undefined;
          if (direct()) {
            const o = await api('/api/me/passkeys/options', { body: { current } });
            const r = await tryDirect(async () => api('/api/me/passkeys', { body: { credential: await create(o), name } }));
            return done(r, 'Passkey eingerichtet.');
          }
          const { ticket } = await api('/api/me/passkeys/options', { body: { current, name, app: true } });
          viaBrowser('add', ticket, async (d) => {
            wait.textContent = '';
            try { if (d.done) done(await api('/api/me/passkeys'), 'Passkey eingerichtet.'); } catch (er) { err.textContent = er.message; }
          });
          wait.textContent = 'Weiter geht es im Browser. Danach kommst du von selbst hierher zurück.';
        } catch (er) {
          err.textContent = er.message;
          if (er.data && er.data.password && pass) { pass.hidden = false; form.current.focus(); } // die 10 Minuten nach dem Anmelden sind vorbei
        }
        btn.disabled = false;
      });
      return [h('h2', icon('fingerprint'), rename ? ' Passkey umbenennen' : ' Passkey hinzufügen'),
        rename ? null : h('p.muted', { style: { margin: '0 0 14px' } }, 'Gleich fragt dein Gerät, wo es den Passkey speichern soll, und prüft dich mit Fingerabdruck, Gesicht oder PIN. Nimm dafür nur eigene Geräte.'),
        form];
    }, { tour: rename ? undefined : 'passkey' });
  }

  // ---------------------------------------------------------------- Seite im Browser, geöffnet von der QuizE-App
  /** #/app-passkey/in/<Hash> (anmelden) oder #/app-passkey/add/<Ticket> (einrichten) */
  function appPage(mode, token) {
    const adding = mode === 'add';
    const err = h('div.error-msg', { role: 'alert' });
    const sub = h('p.auth-sub', adding ? 'Die QuizE-App möchte einen Passkey für dein Konto einrichten.' : 'Die QuizE-App möchte dich anmelden. Mach nur weiter, wenn du gerade in der App auf „Mit Passkey anmelden“ getippt hast.');
    const btn = h('button.btn.primary.big.block', { type: 'button' }, icon('fingerprint'), adding ? ' Passkey erstellen' : ' Mit Passkey anmelden');
    /** Zurück in die App. Android: nur an unsere App adressiert, damit keine andere den Code bekommt. */
    const backUrl = (query, pkg) => (/Android/.test(navigator.userAgent) && pkg ? `intent://passkey?${query}#Intent;scheme=quize;package=${pkg};end` : `quize://passkey?${query}`);
    function finished(query, pkg) {
      const href = backUrl(query, pkg);
      sub.textContent = adding ? 'Der Passkey ist eingerichtet.' : 'Geschafft.';
      btn.replaceWith(h('a.btn.primary.big.block', { href }, 'Zurück zur App')); // falls der Browser nicht von selbst wechselt
      location.href = href;
    }
    let ticket = null; // Optionen gibt es je Ticket nur einmal
    btn.onclick = async () => {
      err.textContent = ''; btn.disabled = true;
      try {
        if (!adding) { const r = await login({ app: token }); return finished('code=' + r.code, r.package); }
        ticket = ticket || await api('/api/passkey-ticket/options', { body: { ticket: token } });
        const credential = await create(ticket.options);
        await api('/api/passkey-ticket', { body: { credential, name: ticket.name } });
        return finished('done=1', ticket.package);
      } catch (e) { err.textContent = e.message; btn.disabled = false; }
    };
    view(themeButton('button.btn.ghost.theme-corner'), h('div.auth-wrap', h('div.card.auth-card.screen-in',
      logo(), h('h1', adding ? 'Passkey einrichten' : 'In der App anmelden'), sub, err, btn)));
    load().then(() => { const r = why(); if (r) { err.textContent = r; btn.disabled = true; } }, (e) => { err.textContent = e.message; });
  }
  return { offer, loginButton, /** Steht fest, ob der Knopf erscheint (wartet höchstens 2,5 Sekunden) */ ready: () => Promise.race([load().catch(() => {}), new Promise((r) => setTimeout(r, 2500))]), pane, dialog, appPage };
})();
