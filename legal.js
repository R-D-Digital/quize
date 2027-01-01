'use strict';
/*
 * Impressum, Datenschutzhinweise und Nutzungsbedingungen – von der Admin-Person in QuizE gepflegt (Verwaltung → Rechtliches).
 *
 * Gespeichert in data/legal.json. Die Datenschutzseite (public/datenschutz.html) ist eine Vorlage mit
 * Platzhaltern {{schoolName}}, {{schoolAddress}} …; fehlt eine Angabe, steht dort ein gelb markierter Hinweis.
 * Die Seite richtet sich nach der Art der Organisationen (‹…›, public/words.js). Rechtsgrundlage und Aufsichtsbehörde:
 * Schulen bekommen ohne eigene Angabe den Text für staatliche Schulen in Hamburg, alle anderen müssen sie selbst eintragen.
 * Die Nutzungsbedingungen (public/nutzungsbedingungen.html) sind eine Vorlage derselben Art. Wer sich registriert, stimmt ihnen zu;
 * am Konto steht terms: { v, at, extra? } (Fassung, Zeitpunkt, Prüfsumme der eigenen Ergänzungen). Neuer Wortlaut: TERMS erhöhen.
 * Die Meldeadresse für Verstöße (reportEmail) ist Pflicht: Fehlt sie, fragt QuizE jede Admin danach.
 * Das Impressum ist entweder ein Link auf das Impressum der Schul-Webseite oder ein eigener Text (/impressum).
 */
const store = require('./store');
const path = require('path');
const crypto = require('crypto');
const Words = require('./public/words');
const { validEmail } = require('./mail');

const TERMS = { v: 1, date: '21.12.2026' }; // Fassung der Nutzungsbedingungen

const FIELDS = {
  schoolAddress: { max: 300, label: 'Anschrift der ‹Schule›' },
  privacyContact: { max: 300, label: 'Kontakt der/des Datenschutzbeauftragten' },
  hosting: { max: 500, label: 'Betrieb des Servers (wer, wo, AV-Vertrag)' },
  logRetention: { max: 40, label: 'Aufbewahrung der Webserver-Protokolle, z. B. „7 Tagen“' },
  legalBasis: { max: 2000, label: 'Rechtsgrundlage' },
  authority: { max: 500, label: 'Zuständige Aufsichtsbehörde' },
  imprintUrl: { max: 300, label: 'Link zum Impressum' },
  imprintText: { max: 4000, label: 'Impressum' },
  privacyExtra: { max: 8000, label: 'Ergänzungen der ‹Schule›' },
  reportEmail: { max: 120, label: 'Meldeadresse für Verstöße' },
  termsExtra: { max: 8000, label: 'Zusätzliche Bedingungen der ‹Schule›' },
};
const SCHOOL_DEFAULT = {
  legalBasis: 'Die Verarbeitung erfolgt zur Erfüllung des Bildungs- und Erziehungsauftrags der Schule (Art. 6 Abs. 1 lit. e, Abs. 3 DSGVO i. V. m. §§ 98 ff. Hamburgisches Schulgesetz und dem Hamburgischen Datenschutzgesetz). Die Daten der Lehrkräfte werden für die dienstliche Nutzung verarbeitet.',
  authority: 'Der Hamburgische Beauftragte für Datenschutz und Informationsfreiheit, Ludwig-Erhard-Straße 22, 20459 Hamburg, mailbox@datenschutz.hamburg.de',
};
/** gültiger http(s)-Link in ASCII-Schreibweise (Umlaute kodiert – sonst scheitert die Weiterleitung), sonst '' */
function httpUrl(v) {
  if (!/^https?:\/\/[^\s"<>]+$/.test(v || '')) return '';
  try { return new URL(v).href; } catch { return ''; }
}

const esc = (v) => String(v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
/** Freitext → HTML: Leerzeile = neuer Absatz, Zeilenumbruch bleibt, Links und E-Mail-Adressen werden klickbar */
function textToHtml(t) {
  const link = (s) => s.replace(/(https?:\/\/[^\s<]+[^\s<.,;:!?)])|([\w.+-]+@[\w-]+(?:\.[\w-]+)+)/g,
    (m, url, mail) => (url ? `<a href="${url}" rel="noopener noreferrer">${url}</a>` : `<a href="mailto:${mail}">${mail}</a>`));
  return String(t).trim().split(/\n\s*\n/).filter(Boolean)
    .map((p) => `<p>${link(esc(p.trim())).replace(/\n/g, '<br>')}</p>`).join('\n');
}

module.exports = function legal({ DATA, PUB, config, route, auth, send, words }) {
  const FILE = path.join(DATA, 'legal.json');
  let data = store.readJson(FILE, {}, { backup: true });
  let rev = data.updatedAt || 0;

  const school = () => (config.schoolName && config.schoolName !== 'Meine Schule' ? config.schoolName : '');
  const missing = (label, where = 'unter Verwaltung → Rechtliches') => `<mark>[${esc(Words.text(label, words()))} ${where} eintragen]</mark>`;
  const imprintMode = () => (data.imprintMode === 'text' && data.imprintText ? 'text' : data.imprintMode === 'url' && httpUrl(data.imprintUrl) ? 'url' : '');

  const source = require('node:fs').readFileSync(path.join(PUB, 'datenschutz.html'), 'utf8');
  const template = crypto.createHash('sha256').update(source).digest('hex');
  const effectiveFields = (v = {}) => Object.fromEntries(['schoolAddress', 'privacyContact', 'authority', 'legalBasis', 'hosting', 'logRetention', 'privacyExtra'].map(k =>
    [k, k === 'privacyExtra' ? [data[k], v[k]].filter(Boolean).join('\n\n') : v[k] || data[k] || '']));
  let onPrivacy = () => {};
  function organizationPage(v, card) {
    const duration = v.keep ? (v.keep === 1 ? 'höchstens 1 Tag' : 'höchstens ' + v.keep + ' Tage') : 'keine Speicherung';
    const html = source.replace('<!--org-policy-->', card)
      .replace(/<!--org:errorDays-->[\s\S]*?<!--end-days-->/g, v.keep ? 'spätestens nach ' + v.keep + (v.keep === 1 ? ' Tag' : ' Tagen') : 'sofort beim Ende')
      .replace(/<!--org:(\w+)-->([\s\S]*?)<!--end-org-->/g, (_, key, original) => {
        if (key === 'errors') return v.errors ? original : '';
        if (key === 'local') return v.local ? original : '';
        if (key === 'noKeep') return v.keep ? '' : original;
        if (key === 'keep') return v.keep ? original : '';
        if (key === 'results') return '<li>Für Ergebnisse ohne Namen gilt nach dem Ende der Sitzung: <strong>' + duration + '</strong>.</li>';
        if (key === 'league') return v.keep ? original.replace(/in der Regel 2 Tage nach dem Ende<\/strong>[^.]+\./, duration + ' nach dem Ende</strong>.') :
          '<li>Beim Tabellen-Spiel werden mit dem Ende auch Spielstand, Spitzname und Punkte gelöscht.</li>';
        if (key === 'teacherResults') return duration + ' nach Ende der Sitzung';
        return original;
      });
    return fillPrivacy(html, v);
  }

  /** Für die Admin-Oberfläche */
  const publicData = () => ({
    ...Object.fromEntries(Object.keys(FIELDS).map((k) => [k, data[k] || ''])),
    imprintMode: data.imprintMode === 'text' ? 'text' : 'url',
    schoolName: config.schoolName, updatedAt: data.updatedAt || 0, words: words(), // Art, nach der sich die Datenschutzseite richtet
  });

  /** Vorlagen für Datenschutz und Nutzungsbedingungen füllen */
  function fillPrivacy(html, organization) {
    const kind = organization?.kind || words();
    const values = organization ? effectiveFields(organization) : data;
    return Words.text(html, kind).replace(/\{\{(\w+)\}\}/g, (m, k) => {
      if (k === 'schoolName' && organization) return esc(organization.name);
      if (k === 'schoolName') return school() ? esc(school()) : missing('Name der ‹Schule›', 'unter Verwaltung → Plattform');
      if (k === 'privacyExtra' || k === 'termsExtra') return values[k] ? `<div class="card"><h2>${Words.text(FIELDS[k].label, kind)}</h2>${textToHtml(values[k])}</div>` : '';
      if (k === 'termsVersion') return `Fassung ${TERMS.v} vom ${TERMS.date}`;
      if (!FIELDS[k]) return m;
      const v = values[k] || (!organization && kind === 'school' && SCHOOL_DEFAULT[k]) || '';
      if (!v) return missing(FIELDS[k].label);
      return ['privacyContact', 'hosting', 'legalBasis', 'authority', 'reportEmail'].includes(k) ? textToHtml(v).replace(/^<p>|<\/p>$/g, '') : esc(v).replace(/\n/g, '<br>');
    });
  }

  /** GET /impressum: Weiterleitung, eigener Text oder Minimalangaben mit Hinweis */
  function serveImprint(req, res) {
    const mode = imprintMode();
    if (mode === 'url') { res.writeHead(302, { Location: httpUrl(data.imprintUrl), 'Cache-Control': 'no-cache' }); return res.end(); }
    const body = mode === 'text' ? textToHtml(data.imprintText)
      : `<p><strong>${school() ? esc(school()) : missing('Name der ‹Schule›', 'unter Verwaltung → Plattform')}</strong><br>${data.schoolAddress ? esc(data.schoolAddress).replace(/\n/g, '<br>') : missing(FIELDS.schoolAddress.label)}</p>
<p>${missing('Impressum (Link oder eigener Text)')}</p>`;
    const html = `<!doctype html>
<html lang="de"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>Impressum – QuizE</title><link rel="icon" href="/icon.svg" type="image/svg+xml"><link rel="stylesheet" href="/style.css?v=${rev.toString(36)}">
<style>.doc{max-width:760px;margin:0 auto;padding:32px 16px 60px}.doc h1{font-size:1.9rem;margin:20px 0 6px}.doc p{color:var(--text);line-height:1.6}
.doc .card>p:first-child{margin-top:0}.doc mark{background:rgba(255,197,49,.35);color:inherit;border-radius:4px;padding:0 4px;font-weight:600}.doc .foot{margin-top:24px;display:flex;gap:10px;flex-wrap:wrap}</style></head>
<body><main class="doc"><a class="logo" href="/"><span class="logo-mark"></span><span>Quiz<span class="logo-e">E</span></span></a><h1>Impressum</h1>
<div class="card">${body}</div>
<div class="card" style="margin-top:18px"><p><strong>Verstöße melden:</strong> ${data.reportEmail ? textToHtml(data.reportEmail).replace(/^<p>|<\/p>$/g, '') : missing(FIELDS.reportEmail.label)}<br><a href="/nutzungsbedingungen#melden">Was in die Meldung gehört</a></p></div>
<p class="foot"><a class="btn" href="/">← Zurück</a><a class="btn ghost" href="/datenschutz">Datenschutz</a><a class="btn ghost" href="/nutzungsbedingungen">Nutzungsbedingungen</a></p></main></body></html>`;
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache' });
    res.end(req.method === 'HEAD' ? undefined : html);
  }

  const adminOnly = (handler) => auth((req, res, ctx) => (ctx.teacher.admin ? handler(req, res, ctx) : send(res, 403, { error: 'Nur für Admins.' })));
  route('GET', '/api/admin/legal', adminOnly((req, res) => send(res, 200, publicData())));
  route('PUT', '/api/admin/legal', adminOnly((req, res, { body }) => {
    const next = { ...data };
    for (const [k, f] of Object.entries(FIELDS)) {
      if (body[k] == null) continue;
      // mehrzeilig erlaubt, sonst keine Steuerzeichen
      const v = String(body[k]).replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, '').trim();
      if (v.length > f.max) return send(res, 400, { error: `${f.label}: höchstens ${f.max} Zeichen.` });
      next[k] = v;
    }
    // Pflicht: Eine Meldeadresse lässt sich ändern, aber nicht mehr leeren
    if (body.reportEmail != null && !validEmail(next.reportEmail)) return send(res, 400, { error: next.reportEmail ? 'Bitte eine gültige E-Mail-Adresse angeben.' : 'Bitte eine Meldeadresse für Verstöße angeben.' });
    if (body.imprintMode != null) next.imprintMode = body.imprintMode === 'text' ? 'text' : 'url';
    if (next.imprintMode !== 'text' && next.imprintUrl && !httpUrl(next.imprintUrl)) return send(res, 400, { error: 'Der Link zum Impressum muss mit https:// beginnen.' });
    next.updatedAt = rev = Date.now();
    store.writeJson(FILE, next, { backup: true, pretty: true });
    data = next;
    onPrivacy();
    send(res, 200, publicData());
  }), { limit: 64 * 1024 });

  return {
    fillPrivacy, serveImprint, organizationPage, privacySource: v => [template, effectiveFields(v)], onPrivacy: fn => { onPrivacy = fn; },
    isPrivacyFile: (file) => file === path.join(PUB, 'datenschutz.html') || file === path.join(PUB, 'nutzungsbedingungen.html'),
    reportMissing: () => !data.reportEmail,
    /** Fassung, der das Konto noch zustimmen muss (ältere Konten oder neuer Wortlaut), sonst 0 */
    termsMissing: (t) => (t.terms && t.terms.v >= TERMS.v ? 0 : TERMS.v),
    /** Vermerk am Konto beim Zustimmen */
    acceptTerms: () => ({ v: TERMS.v, at: Date.now(), ...(data.termsExtra ? { extra: crypto.createHash('sha256').update(data.termsExtra).digest('hex').slice(0, 16) } : {}) }),
    /** Version für ETag/Cache beider Seiten – ändert sich bei jedem Speichern und mit dem Schulnamen */
    version: () => rev.toString(36) + '-' + crypto.createHash('sha1').update(String(config.schoolName)).digest('hex').slice(0, 8),
  };
};
