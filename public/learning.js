'use strict';
// Gemeinsame Bausteine für die beiden getrennten Kontobereiche.
const Learning = (() => {
  const button = (text, onclick, style = '') => h('button.btn' + style, { type: 'button', onclick }, text);
  const field = (label, name, attrs = {}) => h('label.field', h('span', label),
    h('input', { name, autocomplete: 'off', required: true, maxlength: 40, ...attrs }));
  const names = (a = {}) => [field('Vorname', 'firstName', { value: a.firstName || '', disabled: a.locked }),
    field('Nachname', 'lastName', { value: a.lastName || '', disabled: a.locked })];
  const nickname = a => [field('Nickname', 'nickname', { value: a?.nickname || '', minlength: 2, maxlength: 24 }),
    h('p.muted', 'Kein echter Name. 2 bis 24 Buchstaben, Zahlen, Bindestriche oder Unterstriche.')];
  const pw = (fresh = false) => field('Passwort', 'password', { type: 'password', minlength: 8, maxlength: 256, autocomplete: fresh ? 'new-password' : 'current-password' });
  function form(label, submit, ...nodes) {
    const err = h('div.error-msg', { role: 'alert' }), btn = h('button.btn.primary.block', { type: 'submit' }, label);
    const el = h('form', { onsubmit: async e => {
      e.preventDefault();
      if (btn.disabled) return;
      btn.disabled = true;
      err.textContent = '';
      try { await submit(Object.fromEntries(new FormData(el))); }
      catch (ex) { err.textContent = ex.message; }
      finally { btn.disabled = false; }
    } }, ...nodes, err, btn);
    return el;
  }

  function admin(o, update) {
    const d = o.students;
    const toggle = switchEl(d.enabled, async enabled => {
      toggle.querySelector('input').checked = d.enabled;
      if (!enabled && !await confirmBox('Alle Lernkonten dieser Organisation werden sofort abgemeldet. Profile und Kurse bleiben gespeichert.', 'Deaktivieren')) return;
      update({ enabled });
    });
    toggle.querySelector('input').setAttribute('role', 'switch');
    return h('section.learn-admin',
      h('label.org-switch', { 'data-tour': 'org.students' }, toggle, h('span', h('b', '‹Schülerkonten›'), h('small', 'Eigener Zugang für Lernende. Sichtbar sind nur Nicknames in gemeinsamen Kursen.'))),
      !d.enabled ? null : [
        h('label.field', h('span', 'Anmeldung für neue Konten'), h('select', { onchange: e => update({ mode: e.target.value }) },
          ...[['id', 'Kennung und Passwort'], ['email', 'E-Mail und Passwort'], ['both', 'Kennung oder E-Mail und Passwort']].map(([value, name]) => h('option', { value, selected: value === d.mode }, name)))),
        h('p.muted', 'Ein Wechsel ersetzt die Einladung. Bestehende Konten behalten ihre Anmeldeart.'),
        h('div.adm-invite.org-invite', h('button.adm-qr', { type: 'button', title: 'Groß zeigen und drucken', onclick: () => printInviteSheet('‹Schülerkonto› erstellen · ' + o.name, d.url, d.code) }, qrSvg(d.url, { ecc: 'M', margin: 2 })),
          h('div.adm-inv-txt', h('b', '‹Schülerkonto› erstellen'), h('div.share-link', h('input.input', { readonly: true, value: d.url, 'aria-label': 'Einladungs-Link' }), copyButton(() => d.url)),
            h('p.adm-code', 'Registrierungscode: ', h('b', d.code)),
            h('div.adm-acts', button('Groß zeigen / drucken', () => printInviteSheet('‹Schülerkonto› erstellen · ' + o.name, d.url, d.code)),
              button('Neuen Code erzeugen', async () => { if (await confirmBox('Bisherige Einladung ersetzen?', 'Neuen Code erzeugen')) update({ rotate: true }); }))))]);
  }

  async function portal(code, courseCode) {
    const card = h('div.card.auth-card.screen-in.learn-card', logo(), h('div.spinner'));
    view(themeButton('button.btn.ghost.theme-corner'), h('div.auth-wrap.learn-wrap', card), langPick());
    Splash.arrive();
    let stream, generation = 0, last = '', stopped = false;
    const apiFor = (path, body, method) => api('/api/student/' + path, { body, method });
    const close = () => { generation++; stream?.close(); stream = null; };
    const hide = () => { close(); card.replaceChildren(); };
    const resume = e => { if (e.persisted) route(); };
    window.addEventListener('pagehide', hide);
    window.addEventListener('pageshow', resume);
    cleanup.push(() => { stopped = true; close(); window.removeEventListener('pagehide', hide); window.removeEventListener('pageshow', resume); });
    const show = (...nodes) => { if (!stopped) card.replaceChildren(logo(), ...nodes.flat(Infinity).filter(x => x != null && x !== false)); };
    let privacyUrl = '/datenschutz';
    const privacy = () => h('div.auth-links', h('a', { href: QZ.url(privacyUrl), target: '_blank', rel: 'noopener' }, 'Datenschutz'));
    function login(note = '') {
      close();
      last = '';
      show(h('h1', '‹Schülerkonto›'), note && h('p.auth-sub', note),
        courseCode && h('p.muted', 'Melde dich mit deinem bestehenden Konto an, um dem Kurs beizutreten.'),
        form('Anmelden', async b => { await apiFor('login', b); await refresh(); },
          field('Kennung oder E-Mail', 'login', { maxlength: 120, autocomplete: 'username', autocapitalize: 'none' }), pw()),
        h('div.auth-links', button('Passwort vergessen?', forgot, '.ghost'), !courseCode && button('Registrieren', () => register(), '.ghost')),
        h('div.auth-links', h('a', { href: '#/login' }, '‹Als Lehrkraft anmelden›')), privacy());
    }
    function forgot() {
      show(h('h1', 'Passwort vergessen?'), h('p.muted', 'Du brauchst eine Kursleitung, die dich persönlich kennt.'),
        form('Prüfcode anfordern', async b => {
          const request = await apiFor('forgot', b);
          show(h('h1', 'Passwort vergessen?'),
            h('p', 'Zeige deiner Kursleitung diesen Prüfcode. Er gilt zehn Minuten. Lass diese Seite geöffnet.'),
            h('div.learn-id', h('b', request.code)),
            h('p.muted', 'Nach der Freigabe kannst du hier dein neues Passwort speichern.'),
            form('Passwort ändern', async values => {
              if (values.password !== values.repeat) throw new Error('Die beiden neuen Passwörter sind verschieden.');
              await apiFor('reset', { ...request, password: values.password });
              login('Neues Passwort gespeichert. Alle anderen Geräte sind abgemeldet.');
            }, field('Neues Passwort (mind. 8 Zeichen)', 'password', { type: 'password', autocomplete: 'new-password', maxlength: 256, minlength: 8 }),
            field('Neues Passwort wiederholen', 'repeat', { type: 'password', autocomplete: 'new-password', maxlength: 256 })),
            button('Zurück', () => login(), '.ghost'));
        }, field('Kennung oder E-Mail', 'login', { maxlength: 120, autocomplete: 'username', autocapitalize: 'none' })),
        button('Zurück', () => login(), '.ghost'));
    }
    async function register(token) {
      if (!token) return show(h('h1', '‹Schülerkonto› erstellen'), form('Weiter', b => register(b.code.trim()),
        field('Registrierungscode', 'code')), button('Zurück', () => login(), '.ghost'), privacy());
      const info = await apiFor('invite', { code: token });
      privacyUrl = info.privacyUrl;
      const email = field('E-Mail-Adresse', 'email', { type: 'email', maxlength: 120, autocomplete: 'username' });
      const choose = info.mode === 'both';
      const box = h('div', info.mode === 'email' ? email : h('p.muted', 'Du erhältst eine persönliche Kennung. Bewahre sie gut auf.'));
      const choice = choose ? h('label.field', h('span', 'Anmeldeart'), h('select', { onchange: e => box.replaceChildren(e.target.value === 'email' ? email : h('p.muted', 'Du erhältst eine persönliche Kennung. Bewahre sie gut auf.')) },
        h('option', { value: 'id' }, 'Kennung und Passwort'), h('option', { value: 'email' }, 'E-Mail und Passwort'))) : null;
      show(h('h1', '‹Schülerkonto› erstellen'), h('p.auth-sub', info.name),
        form('Konto erstellen', async b => {
          await apiFor('register', { ...b, terms: b.terms === 'on', code: token });
          history.replaceState(null, '', '#/student');
          await refresh();
        }, nickname(), names(), h('p.muted', 'Nur deine Kursleitung sieht deinen Namen und kann ihn berichtigen.'), choice, box,
        info.mode !== 'id' && h('p.muted', 'Deine E-Mail bleibt privat. Wir speichern nur einen Prüfwert.'), pw(true),
        h('label.remember.terms', h('input', { type: 'checkbox', name: 'terms', required: true }),
          h('span', h('span.terms-line', 'Ich akzeptiere die ', h('a', { href: QZ.url('/nutzungsbedingungen'), target: '_blank', rel: 'noopener' }, 'Nutzungsbedingungen'), '.'))), privacy()),
        button('Anmelden', () => { history.replaceState(null, '', '#/student'); login(); }, '.ghost'));
    }
    async function refresh() {
      const n = ++generation;
      let a;
      try { a = await apiFor('me'); }
      catch (e) { if (n === generation) login(e.status === 401 ? '' : e.message); return; }
      if (stopped || n !== generation) return;
      if (a.privacyPending?.length) {
        close();
        card.replaceChildren(OrgPrivacy.review(a.privacyPending[0], async body => {
          await apiFor('privacy', body);
          await refresh();
        }, async () => { await apiFor('logout', {}); login(); }));
        return;
      }
      privacyUrl = a.privacyUrl;
      let invitation;
      if (courseCode) {
        try { invitation = await apiFor('course', { code: courseCode }); }
        catch (e) { if (n === generation) toast(e.message, 'error'); }
        if (stopped || n !== generation) return;
        if (!invitation || invitation.joined) {
          courseCode = '';
          history.replaceState(null, '', '#/student');
        }
      }
      if (!stream) {
        stream = new EventSource(QZ.url('/api/student/events'));
        stream.onmessage = e => e.data === 'logout' ? login('Du wurdest abgemeldet.') : refresh();
        stream.onerror = () => {
          if (!stream) return;
          if (stream.readyState === EventSource.CLOSED) return login('Bitte erneut anmelden.');
          last = '';
          show(h('div.spinner'));
        };
      }
      const state = JSON.stringify([a, invitation]);
      if (last === state) return;
      last = state;
      const back = () => { last = ''; refresh(); };
      if (courseCode) {
        const finish = () => { courseCode = ''; history.replaceState(null, '', '#/student'); back(); };
        return show(h('h1', invitation.name), h('p.auth-sub', a.org + ' · ' + a.nickname),
          h('p', 'Die Kursleitung sieht deinen Namen und Nickname. Nach der Aufnahme sehen andere Mitglieder nur deinen Nickname.'),
          form('Aufnahme beantragen', async () => { await apiFor('join', { code: courseCode }); finish(); }),
          button('Abbrechen', finish, '.ghost'));
      }
      const logout = async () => {
        try { await apiFor('logout', {}); login(); } catch (e) { toast(e.message, 'error'); }
      };
      const edit = () => show(h('h1', 'Mein Profil'),
        form('Speichern', async b => { await apiFor('profile', b, 'PUT'); back(); }, nickname(a), names(a),
          a.locked && h('p.muted', 'Die Kursleitung hat deinen Namen bestätigt. Änderungen sind nur noch über sie möglich.')),
        button('Zurück', back, '.ghost'),
        h('details.learn-section', h('summary', 'Passwort ändern'),
          form('Passwort ändern', async b => {
            if (b.password !== b.repeat) throw new Error('Die beiden neuen Passwörter sind verschieden.');
            await apiFor('password', { current: b.current, password: b.password }, 'PUT');
            toast('Neues Passwort gespeichert. Alle anderen Geräte sind abgemeldet.', 'ok');
            back();
          }, field('Bisheriges Passwort', 'current', { type: 'password', autocomplete: 'current-password', maxlength: 256 }),
          field('Neues Passwort (mind. 8 Zeichen)', 'password', { type: 'password', autocomplete: 'new-password', maxlength: 256, minlength: 8 }),
          field('Neues Passwort wiederholen', 'repeat', { type: 'password', autocomplete: 'new-password', maxlength: 256 }))),
        h('details.learn-section', h('summary', 'Konto löschen'),
          form('Konto löschen', async b => { if (await confirmBox('Konto und alle Kursmitgliedschaften endgültig löschen?')) { await apiFor('me', b, 'DELETE'); login(); } }, pw())));
      show(h('h1', a.nickname), h('p.auth-sub', a.org),
        a.login && h('div.learn-id', h('small', 'Deine Kennung zum Anmelden'), h('div.row-between', h('b', a.login), copyButton(() => a.login))),
        h('div.row-between', button('Mein Profil', edit, '.ghost'), button('Abmelden', logout, '.ghost')),
        h('h2', 'Meine Kurse'), !a.courses.length && h('p.muted', 'Bitte deine Kursleitung um einen Kurscode.'),
        a.courses.map(c => h('section.learn-section', h('b', c.name), c.pending ? h('p.muted', 'Freigabe ausstehend') :
          h('div.learn-nicks', c.nicknames.map(x => h('span', x))))),
        form('Aufnahme beantragen', async b => { await apiFor('join', b); back(); }, field('Kurscode', 'code')),
        h('div.auth-links', h('a', { href: QZ.url('/') }, 'Sitzung beitreten')), privacy());
    }
    if (user && !user.pupil) return show(h('h1', '‹Schülerkonto›'), h('p', 'Bitte melde dich zuerst aus deinem anderen Konto ab.'),
      button('Abmelden', async () => { await signOut(); if (!user) route(); }, '.primary'), button('Zurück', () => go('#/'), '.ghost'));
    try { if (code) await register(code); else await refresh(); }
    catch (e) { login(e.message); }
  }

  async function courses(preferred) {
    const list = h('div.learn-list', h('div.spinner')), content = h('main.learn-main', h('div.row-between', h('h1', 'Meine Kurse'), button('Zurück', () => go('#/'))), list);
    view(topbar(), content);
    try {
      const me = await api('/api/me');
      if (!content.isConnected) return;
      user.orgs = me.orgs;
      const orgs = me.orgs.filter(o => o.courses);
      if (!orgs.length) return list.replaceChildren(h('p.muted', 'Für deine Organisation sind keine Lernkonten aktiviert.'));
      let oid = orgs.find(o => o.id === (preferred || me.workOrgId))?.id || orgs[0].id;
      content.insertBefore(h('label.field', h('span', 'Organisation'), h('select', { onchange: e => { oid = e.target.value; load(); } },
        orgs.map(o => h('option', { value: o.id, selected: o.id === oid }, o.name)))), list);
      let seq = 0;
      async function load() {
        const n = ++seq, path = '/api/orgs/' + oid + '/courses';
        list.replaceChildren(h('div.spinner'));
        let result;
        try { result = await api(path); } catch (e) { if (n === seq) list.replaceChildren(h('p.error-msg', e.message)); return; }
        if (n !== seq) return;
        const change = async body => { await api(path, { body }); if (n === seq) await load(); };
        function panel(c) {
          const act = (action, extra = {}) => change({ action, course: c.id, ...extra });
          const run = (action, extra, question) => async () => {
            if (question && !await confirmBox(question, 'Bestätigen')) return;
            try { await act(action, extra); } catch (e) { toast(e.message, 'error'); }
          };
          const row = (a, pending) => {
            const ref = { student: a.id };
            return h('div.learn-row', h('div.row-between', h('div', h('b', a.firstName + ' ' + a.lastName), h('small', a.nickname)),
              h('div.adm-acts', pending && button('Aufnehmen', run('approve', ref), '.primary'),
                button(pending ? 'Ablehnen' : 'Entfernen', run('remove', ref, 'Aus der Kursliste entfernen?'), '.ghost'))),
              !pending && h('details', h('summary', a.locked ? 'Name gesperrt · bearbeiten' : 'Name korrigieren'),
                form('Namen speichern und sperren', async b => {
                  if (await confirmBox('Der Name gilt für alle Kurse und kann danach nur von der Kursleitung geändert werden.', 'Bestätigen', { safe: true })) await act('correct', { ...b, ...ref });
                }, names({ ...a, locked: false }))),
              !pending && h('details.learn-recovery', h('summary', 'Passwort vergessen?'),
                h('p.muted', 'Prüfe persönlich, wer vor dir steht. Die Person öffnet bei der Anmeldung die Passworthilfe und zeigt dir den Prüfcode.'),
                form('Passwortänderung freigeben', async b => {
                  await act('recovery', { ...ref, code: b.code });
                  toast('Freigegeben. Das neue Passwort wird auf dem eigenen Gerät gesetzt.', 'ok');
                }, field('Prüfcode', 'code', { maxlength: 10, autocapitalize: 'none' }))));
          };
          function showQr() {
            // Auf dem Beamer dürfen weder Namen noch Anfragen neben dem QR-Code stehen.
            content.replaceChildren(h('section.card.learn-panel.learn-sheet',
              h('h1', c.name), h('p.muted', 'Mit bestehendem Konto scannen und Aufnahme beantragen.'),
              h('div.guest-qr', qrSvg(c.url, { ecc: 'M', margin: 4 })), h('h2', c.code),
              h('div.adm-acts', button('Zurück', () => courses(oid)), copyButton(() => c.url, 'Link kopieren'),
                button('Drucken', () => printInviteSheet(c.name, c.url, c.code, 'Kurscode')))));
            window.scrollTo(0, 0);
          }
          return h('section.card.learn-panel', h('div.row-between', h('h2', c.name), h('div.learn-code', h('b', c.code), copyButton(() => c.code, 'Kurscode kopieren'),
            button([icon('qr'), ' QR-Code'], showQr, '.primary'))),
            c.pending.length > 0 && [h('h3', 'Anfragen'), c.pending.map(a => row(a, true))],
            h('h3', 'Mitglieder', ' · ', c.members.length), c.members.map(a => row(a, false)),
            h('details.learn-section', h('summary', 'Kurs verwalten'),
              form('Umbenennen', b => act('rename', b), field('Kursname', 'name', { value: c.name, maxlength: 80 })),
              h('div.adm-acts', button('Neuer Kurscode', run('rotate', {}, 'Bisherigen Kurscode ersetzen?')), button('Kurs löschen', run('delete', {}, 'Kurs mit allen Mitgliedschaften löschen?'), '.danger'))));
        }
        list.replaceChildren(h('section.card.learn-panel', form('Kurs erstellen', b => change({ action: 'create', ...b }), field('Kursname', 'name', { maxlength: 80 }))),
          h('div.row-between', h('span.muted', 'Teile den Kurscode und prüfe die Anfragen vor der Aufnahme.'), button('Aktualisieren', load)), ...result.courses.map(panel));
      }
      await load();
    } catch (e) { list.replaceChildren(h('p.error-msg', e.message)); }
  }
  return { admin, portal, courses };
})();
