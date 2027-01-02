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

  function courseButton(ic, label, onclick, style = '') {
    return h('button.btn.icon' + style, { type: 'button', title: label, 'aria-label': label, onclick }, icon(ic));
  }
  function courseForm(ic, label, submit, ...nodes) {
    const el = form(label, submit, ...nodes);
    const btn = el.querySelector('button[type=submit]');
    btn.className = 'btn icon ' + (ic === 'trash' || ic === 'close' ? 'danger' : 'primary');
    btn.title = label;
    btn.setAttribute('aria-label', label);
    btn.replaceChildren(icon(ic));
    el.append(h('div.course-actions', btn));
    return el;
  }
  function courseDialog(title, ic, label, submit, ...nodes) {
    modal(close => [h('h2', title), courseForm(ic, label, async data => {
      await submit(data);
      close();
    }, ...nodes)], { x: true, small: true });
  }
  function courseCopy(value, label) {
    return courseButton('copy', label, async () => {
      try { await navigator.clipboard.writeText(value); toast('Kopiert', 'ok'); }
      catch { toast('Kopieren nicht möglich – bitte markieren und kopieren.', 'error'); }
    });
  }

  async function courses(preferred, selected, manage = false) {
    const list = h('div', h('div.spinner')), content = h('main.t-wrap.admin.plastic.learn-main', list);
    view(topbar(h('div.top-tabs', h('h1.on', h('span.tab-ic', { 'aria-hidden': 'true' }, icon('groups')), h('span', 'Meine Kurse')))), content);
    try {
      const me = await api('/api/me');
      if (!content.isConnected) return;
      user.orgs = me.orgs;
      const orgs = me.orgs.filter(o => o.courses);
      if (!orgs.length) return list.replaceChildren(h('p.muted', 'Für deine Organisation sind keine Lernkonten aktiviert.'));
      let oid = orgs.find(o => o.id === (preferred || me.workOrgId))?.id || orgs[0].id;
      if (orgs.length > 1) content.insertBefore(h('label.field', h('span', 'Organisation'), h('select', {
        onchange: e => { oid = e.target.value; selected = undefined; manage = false; load(); }
      }, orgs.map(o => h('option', { value: o.id, selected: o.id === oid }, o.name)))), list);
      let seq = 0, expiryTimer;
      window.addEventListener('hashchange', () => clearTimeout(expiryTimer), { once: true });
      async function load(afterCreate = false) {
        clearTimeout(expiryTimer);
        const n = ++seq, path = '/api/orgs/' + oid + '/courses';
        list.replaceChildren(h('div.spinner'));
        let result;
        try { result = await api(path); } catch (e) {
          if (n === seq) list.replaceChildren(h('p.error-msg', e.message), courseButton('reset', 'Erneut versuchen', () => load()));
          return;
        }
        if (n !== seq || !list.isConnected) return;
        const items = result.courses;
        const received = Date.now();
        const serverNow = () => result.now + Date.now() - received;
        function expireAt(until, redraw) {
          clearTimeout(expiryTimer);
          expiryTimer = setTimeout(() => {
            if (content.isConnected && n === seq) redraw();
          }, Math.max(0, until - serverNow()) + 50);
        }
        const change = async body => {
          await api(path, { body });
          if (n !== seq || !list.isConnected) return;
          await load(body.action === 'create');
        };
        const nav = h('nav.adm-nav', { 'aria-label': 'Kursauswahl' });
        const picker = h('button.adm-pick', { type: 'button', 'aria-haspopup': 'true', onclick: openPicker });
        const pane = h('div.adm-grid');
        const layout = h('div.adm-layout', nav, picker, pane);
        const create = { id: null, name: 'Neuer Kurs' };
        const label = c => [h('span.adm-ic', { 'aria-hidden': 'true' }, icon(c === create ? 'plus' : 'groups')),
          h('span.adm-nav-t', c.name)];
        function navigation(pick) {
          const entry = c => h('button' + (selected === c.id ? '.on' : ''), {
            type: 'button', 'aria-current': selected === c.id ? 'page' : null, onclick: () => pick(c)
          }, label(c), c.pending?.length ? h('span.adm-dot.half', { role: 'img', title: 'Offene Anfragen', 'aria-label': 'Offene Anfragen' }) : null,
          c.members && h('span.adm-count', { 'aria-label': c.members.length + ' Mitglieder' }, String(c.members.length)));
          return [h('div.adm-nav-g', h('small.adm-nav-h', orgs.length === 1 ? orgs[0].name : 'Meine Kurse'), items.map(entry)),
            h('div.adm-nav-g', courseButton('plus', 'Neuer Kurs', () => pick(create), '.course-add' + (selected === null ? '.on' : '')))];
        }
        function openPicker() {
          const old = $('.menu-pop');
          if (old) { const same = old._anchor === picker; old._close(); if (same) return; }
          const menu = h('div.menu-pop.adm-nav.adm-nav-pop.course-menu', { role: 'group', 'aria-label': 'Kursauswahl' },
            navigation(c => { menu._close(); show(c); picker.focus(); }));
          menu.style.width = picker.offsetWidth + 'px';
          popAt(picker, menu);
          menu.querySelector('.on').focus();
        }
        function show(c) {
          const focused = nav.contains(document.activeElement);
          clearTimeout(expiryTimer);
          if (selected !== c.id) manage = false;
          selected = c.id;
          nav.replaceChildren(...navigation(show));
          picker.replaceChildren(...label(c), h('span.adm-pick-more', 'Kurs wählen', icon('down')));
          pane.replaceChildren(c === create ? h('section.card.adm-sec.learn-panel',
            h('h2', icon('plus'), ' Neuer Kurs'),
            h('p.muted', 'Der Beitritt ist zunächst geschlossen. Unter „Kurs verwalten“ kannst du ihn zeitlich begrenzt öffnen.'),
            courseForm('plus', 'Kurs erstellen', b => change({ action: 'create', ...b }), field('Kursname', 'name', { maxlength: 80 }))) : panel(c));
          if (focused) nav.querySelector('.on').focus({ preventScroll: true });
          if (layout.isConnected && layout.getBoundingClientRect().top < 70) layout.scrollIntoView({ block: 'start' });
        }
        function panel(c) {
          const act = (action, extra = {}) => change({ action, course: c.id, ...extra });
          const row = (a, pending) => {
            const ref = { student: a.id }, name = a.firstName + ' ' + a.lastName;
            const edit = () => courseDialog('Name korrigieren', 'save', 'Namen speichern und sperren',
              b => act('correct', { ...b, ...ref }), names({ ...a, locked: false }),
              h('p.muted', 'Der Name gilt für alle Kurse. Nach dem Speichern kann ihn nur noch die Kursleitung ändern.'));
            const recover = () => courseDialog('Passwortänderung freigeben', 'check', 'Passwortänderung freigeben', async b => {
              await act('recovery', { ...ref, code: b.code });
              toast('Freigegeben. Das neue Passwort wird auf dem eigenen Gerät gesetzt.', 'ok');
            }, h('p', h('b', name), ' · ', a.nickname),
            h('p.muted', 'Prüfe persönlich, wer vor dir steht. Die Person öffnet bei der Anmeldung die Passworthilfe und zeigt dir den Prüfcode.'),
            field('Prüfcode', 'code', { maxlength: 10, autocapitalize: 'none' }));
            const remove = pending ? 'Anfrage ablehnen' : 'Aus dem Kurs entfernen';
            return h('div.learn-row', h('div.row-between',
              h('div', h('b', name), a.locked && !pending && h('span', { title: 'Name gesperrt' }, ' ', icon('lock')), h('small', a.nickname)),
              h('div.course-actions', pending
                ? courseButton('check', 'Aufnehmen', () => act('approve', ref).catch(e => toast(e.message, 'error')), '.primary')
                : [courseButton('edit', 'Name korrigieren', edit), courseButton('key-round', 'Passwortänderung freigeben', recover)],
              courseButton(pending ? 'close' : 'trash', remove, () => courseDialog(remove + '?', pending ? 'close' : 'trash', remove,
                () => act('remove', ref), h('p', name, ' · ', c.name)), '.danger'))));
          };
          const valid = () => c.joinUntil > serverNow();
          const until = () => 'Offen bis ' + new Date(c.joinUntil).toLocaleString('de-DE', { dateStyle: 'medium', timeStyle: 'medium' }) + ' Uhr';
          function showQr() {
            if (!valid()) return draw();
            const back = courseButton('arrowLeft', 'Zurück', () => courses(oid, c.id, true));
            const sheet = h('section.card.learn-panel.learn-sheet', h('h1', c.name),
              h('p.muted', 'Mit bestehendem Konto scannen und Aufnahme beantragen.'),
              h('div.guest-qr', qrSvg(c.url, { ecc: 'M', margin: 4 })), h('h2', c.code), h('p', until()),
              h('div.adm-acts', back, courseCopy(c.url, 'Link kopieren'),
                courseButton('printer', 'Drucken', () => printInviteSheet(c.name + ' · ' + until(), c.url, c.code, 'Kurscode'))));
            // Auf dem Beamer dürfen weder Namen noch Anfragen neben dem QR-Code stehen.
            content.replaceChildren(sheet);
            expireAt(c.joinUntil, () => sheet.replaceChildren(h('h1', c.name), h('p', 'Beitritt geschlossen'), back));
            window.scrollTo(0, 0);
          }
          const tools = h('div.course-tools');
          function settings() {
            const duration = h('select', [[1, '1 Stunde'], [12, '12 Stunden'], [24, '1 Tag'], [168, '1 Woche']]
              .map(([hours, text]) => h('option', { value: hours }, text)));
            const open = valid();
            if (open) {
              expireAt(c.joinUntil, draw);
              tools.append(courseCopy(c.code, 'Kurscode kopieren'),
                courseButton('qr', 'QR-Code anzeigen', showQr, '.primary'),
                courseButton('lock', 'Beitritt schließen', () => act('close').catch(e => toast(e.message, 'error'))));
            } else {
              tools.append(courseButton('unlock', 'Beitritt öffnen', () => act('rotate', { hours: Number(duration.value) }).catch(e => toast(e.message, 'error')), '.primary'));
            }
            tools.append(
              courseButton('edit', 'Kurs umbenennen', () => courseDialog('Kurs umbenennen', 'save', 'Umbenennen',
                b => act('rename', b), field('Kursname', 'name', { value: c.name, maxlength: 80 }))),
              courseButton('trash', 'Kurs löschen', () => courseDialog('Kurs löschen?', 'trash', 'Kurs löschen',
                () => act('delete'), h('p', '„', c.name, '“ mit allen Mitgliedschaften löschen? Die Lernkonten bleiben erhalten.')), '.danger'));
            if (open) return [h('div.learn-code',
              h('button.adm-qr', { type: 'button', title: 'QR-Code vergrößern', 'aria-label': 'QR-Code vergrößern', onclick: showQr },
                qrSvg(c.url, { ecc: 'M', margin: 4 })),
              h('div', h('span.muted', 'Kurscode'), h('b', c.code), h('span.muted', until())))];
            return [h('h3', 'Kursbeitritt geschlossen'),
              h('p.muted', 'Wähle die Dauer und öffne den Beitritt über das Schloss oben.'),
              h('label.field.course-duration', h('span', 'Dauer'), duration)];
          }
          const body = h('div', { role: 'tabpanel' });
          function draw() {
            clearTimeout(expiryTimer);
            tabs.dataset.on = manage ? 'settings' : 'members';
            tools.replaceChildren(courseButton('reset', 'Aktualisieren', () => load()));
            body.setAttribute('aria-label', manage ? 'Kurs verwalten' : 'Mitglieder');
            if (manage) return body.replaceChildren(...settings());
            body.replaceChildren();
            if (c.pending.length) body.append(h('h3', 'Anfragen · ', c.pending.length), ...c.pending.map(a => row(a, true)));
            body.append(h('h3', 'Mitglieder · ', c.members.length), ...c.members.map(a => row(a, false)));
            if (!c.members.length && !c.pending.length) body.append(h('p.muted', 'Noch keine Mitglieder. Öffne „Kurs verwalten“ über das Zahnrad, um einzuladen.'));
          }
          const tabs = tabStrip('', 'Kursbereiche', [['members', 'Mitglieder'], ['settings', 'Kurs verwalten']],
            manage ? 'settings' : 'members', key => { manage = key === 'settings'; draw(); });
          tabs.className = 'seg view-switch course-switch';
          tabs.prepend(h('i.vs-pill', { 'aria-hidden': 'true' }));
          for (const tab of tabs.querySelectorAll('button')) {
            tab.title = tab.textContent;
            tab.setAttribute('aria-label', tab.title);
            tab.replaceChildren(icon(tab.dataset.key === 'members' ? 'groups' : 'settings'));
          }
          draw();
          return h('section.card.adm-sec.learn-panel',
            h('div.course-head', h('h2', icon('groups'), ' ', c.name),
              h('div.course-bar', tabs, tools)), body);
        }
        show((afterCreate ? items.at(-1) : items.find(c => c.id === selected)) || items[0] || create);
        list.replaceChildren(layout);
      }
      await load();
    } catch (e) { list.replaceChildren(h('p.error-msg', e.message)); }
  }
  return { admin, portal, courses };
})();
