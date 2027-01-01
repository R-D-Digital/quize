'use strict';
const OrgPrivacy = (() => {
  function settings(o, changed) {
    const p = o.privacy;
    const days = (name, label) => h('label.field', h('span', label),
      h('input', { name, type: 'number', min: 0, max: 3650, step: 1, required: true, value: String(p[name]) }));
    const text = (name, label, maxlength) => h('label.field', h('span', label),
      h('textarea', { name, maxlength, rows: maxlength > 500 ? 4 : 2, value: p[name] || '' }));
    const error = h('div.error-msg', { role: 'alert' });
    const save = h('button.btn.primary', { type: 'submit' }, 'Datenschutz speichern');
    const form = h('form.org-policy', { onsubmit: async e => {
      e.preventDefault();
      const body = Object.fromEntries(new FormData(form));
      body.version = p.version;
      let shorter = false;
      for (const k of ['accountDays', 'courseDays', 'requestDays']) {
        body[k] = Number(body[k]);
        if (body[k] && (!p[k] || body[k] < p[k])) shorter = true;
      }
      if (shorter && !await confirmBox('Die neuen Fristen gelten auch für vorhandene Daten. Abgelaufene Konten, Kurse oder Anfragen werden sofort endgültig gelöscht.', 'Fristen übernehmen')) return;
      save.disabled = true;
      error.textContent = '';
      try {
        o.privacy = await api('/api/orgs/' + o.id + '/privacy', { method: 'PUT', body });
        changed();
        toast('Gespeichert.', 'ok');
      } catch (x) { error.textContent = x.message; save.disabled = false; }
    } },
    h('div.row-between', { 'data-tour': 'org.privacy' }, h('h3', 'Löschfristen und Datenschutzhinweise'),
      h('a.btn', { href: QZ.url(p.url), target: '_blank', rel: 'noopener' }, 'Datenschutzerklärung öffnen ', icon('arrow-up-right'))),
    h('p.muted', 'Alle Fristen in Tagen. 0 bedeutet hier keine automatische Löschung. Die Fristen laufen auch bei deaktiviertem Zugang weiter.'),
    h('div.policy-days', days('accountDays', 'Lernkonten seit letzter Anmeldung'), days('courseDays', 'Kurse seit letzter Bearbeitung'), days('requestDays', 'Offene Anfragen seit Eingang')),
    h('details', h('summary', 'Angaben der Organisation'),
      h('p.muted', 'Leere Felder übernehmen die Angaben der Plattform. Eigene Ergänzungen erscheinen zusätzlich.'),
      text('schoolAddress', 'Anschrift der Organisation', 300), text('privacyContact', 'Datenschutzkontakt', 300),
      text('legalBasis', 'Rechtsgrundlage', 2000), text('authority', 'Zuständige Aufsichtsbehörde', 500),
      text('privacyExtra', 'Eigene Ergänzungen', 8000)),
    h('p.muted', 'Nach Änderungen der Datenschutzhinweise müssen alle betroffenen Personen die neue Fassung bei der nächsten Anmeldung bestätigen.'),
    error, save);
    return form;
  }

  function review(p, accept, logout) {
    const text = h('article.policy-text', { tabindex: 0, 'aria-label': 'Datenschutzhinweise' }, h('div.spinner'));
    const error = h('div.error-msg', { role: 'alert' });
    const ok = h('button.btn.primary', { type: 'button', disabled: true, onclick: async () => {
      ok.disabled = true;
      try { await accept({ id: p.id, version: p.version }); }
      catch (e) { error.textContent = e.message; ok.disabled = false; }
    } }, 'Gelesen und verstanden');
    const card = h('section.card.policy-review', logo(), h('h1', 'Datenschutzhinweise'), h('h2', p.name),
      h('p.muted', 'Bitte lies die aktuelle Fassung und bestätige, dass du sie zur Kenntnis genommen hast.'),
      text, h('a', { href: QZ.url(p.url), target: '_blank', rel: 'noopener' }, 'Datenschutzerklärung öffnen ', icon('arrow-up-right')),
      error, h('div.row-between', h('button.btn.ghost', { type: 'button', onclick: logout }, 'Abmelden'), ok));
    (async () => {
      try {
        const response = await fetch(QZ.url(p.url), { cache: 'no-store', redirect: 'error' });
        if (!response.ok || response.headers.get('X-Privacy-Version') !== p.version) throw new Error('Der Text hat sich geändert. Bitte die Seite neu laden.');
        const doc = new DOMParser().parseFromString(await response.text(), 'text/html');
        const parts = doc.querySelectorAll('main.doc > .card');
        if (!parts.length) throw new Error('Bitte die Seite neu laden.');
        for (const a of doc.links) { a.target = '_blank'; a.rel = 'noopener noreferrer'; }
        text.replaceChildren(...parts);
        ok.disabled = false;
      } catch (e) { text.replaceChildren(); error.textContent = e.message; }
    })();
    return card;
  }
  function teacherView(p) {
    view(h('div.auth-wrap', review(p, async body => {
      await api('/api/me/privacy', { body });
      user = await api('/api/me');
      route();
    }, () => signOut())));
    Splash.arrive();
  }
  return { settings, teacherView, review };
})();
