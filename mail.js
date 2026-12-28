'use strict';
/*
 * E-Mail-Versand über SMTP – ohne Abhängigkeiten (net/tls von Node).
 *
 * Die Admin-Person trägt in QuizE unter „Verwaltung → E-Mail-Versand“ den SMTP-Server der Schule ein
 * (z. B. vom Schulträger, Webhoster oder Microsoft 365/Google Workspace). Gespeichert wird in data/mail.json,
 * das SMTP-Passwort verschlüsselt mit dem Geheimnis aus config.json.
 *
 *   security: 'ssl'      → TLS ab Verbindungsbeginn (meist Port 465)
 *             'starttls' → unverschlüsselt verbinden, dann STARTTLS (meist Port 587) – ohne STARTTLS kein Versand
 *             'none'     → ohne Verschlüsselung (nur im eigenen Netz, z. B. Port 25)
 */
const fs = require('fs');
const store = require('./store');
const net = require('net');
const tls = require('tls');
const os = require('os');
const crypto = require('crypto');

const SECURITY = ['ssl', 'starttls', 'none'];
const EMAIL_RE = /^[^\s@<>()",;:\\[\]]+@[^\s@<>()",;:\\[\]]+\.[^\s@<>()",;:\\[\]]+$/;
const validEmail = (e) => EMAIL_RE.test(String(e || '')) && String(e).length <= 120;

// Beide MIME-Teile entstehen aus denselben Inhalten. Nur explizite Aktionen
// werden verlinkt, Namen und sonstige Freitexte bleiben immer Text.
function renderMail({ title, text, code, credentials, action, note, footer }, school) {
  const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const font = 'Arial,Helvetica,sans-serif';
  const plain = [text];
  const paragraph = (s) => `<p style="margin:0 0 16px;font:16px/24px ${font};color:#252939">${esc(s).replace(/\r?\n/g, '<br>')}</p>`;
  let content = text.split(/\r?\n\r?\n/).map(paragraph).join('');
  const panel = (body) => `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="table-layout:fixed;margin-bottom:16px"><tr>
    <td bgcolor="#fcf1f3" style="padding:16px;border-radius:8px;color:#752034;font:16px/24px ${font};word-break:break-all">${body}</td>
    </tr></table>`;
  if (code) {
    plain.push(code);
    content += panel(`<div style="text-align:center;font:bold 30px/38px 'Courier New',monospace;letter-spacing:4px">${esc(code)}</div>`);
  }
  if (credentials) {
    const { email, password } = credentials;
    plain.push(`E-Mail: ${email}\nPasswort: ${password}`);
    content += panel(`E-Mail<br><strong>${esc(email)}</strong><br>Passwort<br><strong style="font-family:'Courier New',monospace">${esc(password)}</strong>`);
  }
  if (action) {
    const { label, url } = action;
    if (!/^https?:\/\//i.test(url)) throw new Error('Ungültiger Link in der E-Mail.');
    plain.push(`${label}: ${url}`);
    content += `<table role="presentation" cellpadding="0" cellspacing="0"><tr><td bgcolor="#9f253c" style="border-radius:8px;mso-padding-alt:12px 20px">
      <a href="${esc(url)}" style="display:inline-block;padding:12px 20px;font:bold 16px/22px ${font};color:#ffffff;text-decoration:none">${esc(label)}</a>
      </td></tr></table>
      <p style="margin:12px 0 20px;font:14px/21px ${font};color:#555969">Link zum Kopieren<br>
      <a href="${esc(url)}" style="color:#872036;word-break:break-all;overflow-wrap:anywhere">${esc(url)}</a></p>`;
  }
  if (note) { plain.push(note); content += paragraph(note); }
  if (footer) plain.push(footer);
  // Feste Breite für klassische Outlook-Versionen, sonst flexibel bis 560 px.
  const html = `<!doctype html>
<html lang="de"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${esc(title)}</title></head>
<body style="margin:0;padding:0;background:#f4f4f7">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" bgcolor="#f4f4f7"><tr><td align="center" style="padding:24px 12px">
<!--[if mso]><table role="presentation" width="560" cellpadding="0" cellspacing="0"><tr><td><![endif]-->
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" bgcolor="#ffffff" style="max-width:560px;table-layout:fixed;border-radius:12px;text-align:left;overflow-wrap:break-word">
<tr><td style="padding:20px 24px;border-top:5px solid #9f253c;border-bottom:1px solid #e7e7ec;font:bold 28px/34px ${font};color:#252939">Quiz<span style="color:#9f253c">E</span>
${school ? `<div style="font:14px/21px ${font};color:#555969">${esc(school)}</div>` : ''}</td></tr>
<tr><td style="padding:24px 24px 8px"><h1 style="margin:0 0 18px;font:bold 23px/30px ${font};color:#252939">${esc(title)}</h1>${content}</td></tr>
${footer ? `<tr><td style="border-top:1px solid #e7e7ec;padding:18px 24px;font:15px/23px ${font};color:#494e60">${esc(footer)}</td></tr>` : ''}
</table>
<!--[if mso]></td></tr></table><![endif]-->
</td></tr></table></body></html>`;
  return { plain: plain.join('\n\n'), html };
}

module.exports = function mailer({ file, secret, hostname, schoolName }) {
  const key = crypto.createHash('sha256').update('quize-mail.' + secret).digest();
  const enc = (s) => {
    const iv = crypto.randomBytes(12);
    const c = crypto.createCipheriv('aes-256-gcm', key, iv);
    const out = Buffer.concat([c.update(String(s), 'utf8'), c.final()]);
    return [iv, c.getAuthTag(), out].map((b) => b.toString('base64')).join('.');
  };
  const dec = (s) => {
    try {
      const [iv, tag, data] = String(s || '').split('.').map((x) => Buffer.from(x, 'base64'));
      const d = crypto.createDecipheriv('aes-256-gcm', key, iv);
      d.setAuthTag(tag);
      return Buffer.concat([d.update(data), d.final()]).toString('utf8');
    } catch { return ''; }
  };

  // Nicht lesbar ist ein Fehler, nicht „kein Versand“: Sonst fiele der Anmeldecode per E-Mail weg (Notfall: node admin.js mail-off)
  const load = () => store.readJson(file, null);
  function save(cfg) {
    store.writeJson(file, cfg);
  }
  /** Einstellungen ohne Passwort (für die Oberfläche) */
  function publicSettings() {
    const c = load();
    if (!c) return { configured: false };
    return { configured: true, host: c.host, port: c.port, security: c.security, user: c.user || '', from: c.from, fromName: c.fromName || '', hasPassword: !!c.pass, works: !!c.ok };
  }
  const configured = () => !!load();
  /** eingerichtet UND schon einmal erfolgreich versendet → erst dann verlangt die Anmeldung einen E-Mail-Code */
  const works = () => { const c = load(); return !!(c && c.ok); };

  /** Prüfen und speichern; leeres Passwort = bisheriges behalten */
  function update(input) {
    const old = load() || {};
    const host = String(input.host || '').trim().toLowerCase();
    if (!/^[a-z0-9.-]{1,253}$/.test(host) || !host.includes('.') && host !== 'localhost') throw Object.assign(new Error('Bitte den SMTP-Server angeben (z. B. smtp.beispiel.de).'), { status: 400 });
    const security = SECURITY.includes(input.security) ? input.security : 'starttls';
    const port = Number.parseInt(input.port, 10) || (security === 'ssl' ? 465 : security === 'starttls' ? 587 : 25);
    if (port < 1 || port > 65535) throw Object.assign(new Error('Ungültiger Port.'), { status: 400 });
    const from = String(input.from || '').trim();
    if (!validEmail(from)) throw Object.assign(new Error('Bitte eine gültige Absender-Adresse angeben.'), { status: 400 });
    const user = String(input.user || '').replace(/[\r\n]/g, '').trim().slice(0, 200);
    const fromName = String(input.fromName || '').replace(/[\r\n]/g, ' ').trim().slice(0, 80);
    let pass = old.pass || '';
    if (typeof input.password === 'string' && input.password !== '') pass = enc(input.password.slice(0, 300));
    if (!user) pass = '';
    const cfg = { host, port, security, user, pass, from, fromName };
    // gleiche Verbindung → bleibt „funktioniert“; sonst erst wieder nach einem erfolgreichen Versand
    if (old.ok && ['host', 'port', 'security', 'user', 'pass', 'from'].every((k) => old[k] === cfg[k])) cfg.ok = old.ok;
    save(cfg);
    return publicSettings();
  }
  function remove() { try { fs.unlinkSync(file); } catch { /* schon weg */ } }

  // ---------------------------------------------------------------- SMTP
  const b64 = (s) => Buffer.from(String(s), 'utf8').toString('base64');
  /** Kopfzeile mit Umlauten als RFC-2047-Wort, sonst unverändert */
  const word = (s) => (/^[\x20-\x7e]*$/.test(s) ? s : `=?UTF-8?B?${b64(s)}?=`);
  const addr = (name, email) => (name ? `${/^[\w .-]*$/.test(name) ? `"${name}"` : word(name)} <${email}>` : `<${email}>`);

  function smtpSession(cfg) {
    return new Promise((resolve, reject) => {
      let sock;
      let buf = '';
      let waiting = null; // { resolve, reject, lines }
      const fail = (e) => { if (waiting) { const w = waiting; waiting = null; w.reject(e); } else reject(e); };
      const onData = (d) => {
        buf += d.toString('utf8');
        let i;
        while (waiting && (i = buf.indexOf('\n')) >= 0) {
          const line = buf.slice(0, i).replace(/\r$/, '');
          buf = buf.slice(i + 1);
          waiting.lines.push(line);
          if (/^\d{3} /.test(line) || /^\d{3}$/.test(line)) {
            const w = waiting; waiting = null;
            w.resolve({ code: Number(line.slice(0, 3)), lines: w.lines });
          }
        }
      };
      const read = () => new Promise((res, rej) => { waiting = { resolve: res, reject: rej, lines: [] }; onData(Buffer.alloc(0)); });
      const attach = (s) => {
        s.setTimeout(20000, () => { fail(new Error('Zeitüberschreitung beim Mailserver.')); s.destroy(); });
        s.on('data', onData);
        s.on('error', (e) => fail(e));
        s.on('close', () => fail(new Error('Der Mailserver hat die Verbindung beendet.')));
      };
      const send = async (line, expect) => {
        sock.write(line + '\r\n');
        const r = await read();
        if (expect && !expect.includes(r.code)) {
          const shown = /^AUTH/.test(line) ? 'AUTH' : line.split(':')[0];
          throw Object.assign(new Error(`Mailserver lehnt ${shown} ab: ${r.lines.join(' ').slice(0, 200)}`), { smtpCode: r.code });
        }
        return r;
      };
      const tlsOpts = { host: cfg.host, port: cfg.port, servername: net.isIP(cfg.host) ? undefined : cfg.host, minVersion: 'TLSv1.2' };
      const api = {
        read, send,
        async upgrade() {
          sock.removeAllListeners('data'); sock.removeAllListeners('error'); sock.removeAllListeners('close'); sock.setTimeout(0);
          buf = ''; // unverschlüsselt nachgeschobene Antworten verwerfen (STARTTLS-Injection)
          await new Promise((res, rej) => {
            const t = tls.connect({ ...tlsOpts, socket: sock }, () => res());
            t.once('error', rej);
            sock = t;
          });
          attach(sock);
        },
        close() { try { sock.end(); } catch { /* egal */ } },
      };
      if (cfg.security === 'ssl') sock = tls.connect(tlsOpts, () => resolve(api));
      else sock = net.connect({ host: cfg.host, port: cfg.port }, () => resolve(api));
      attach(sock);
    });
  }

  async function send({ to, subject, ...message }) {
    const c = load();
    if (!c) throw Object.assign(new Error('Der E-Mail-Versand ist noch nicht eingerichtet (Verwaltung → E-Mail-Versand).'), { status: 400 });
    if (!validEmail(to)) throw Object.assign(new Error('Ungültige Empfänger-Adresse.'), { status: 400 });
    const helo = String(hostname || os.hostname() || 'quize').replace(/[^a-z0-9.-]/gi, '') || 'quize';
    const { plain, html } = renderMail({ title: subject, ...message }, schoolName?.());
    const boundary = 'quize_' + crypto.randomBytes(16).toString('hex');
    const part = (type, value) => [
      '--' + boundary,
      'Content-Type: text/' + type + '; charset=utf-8',
      'Content-Transfer-Encoding: base64',
      '',
      b64(value.replace(/\r?\n/g, '\r\n')).match(/.{1,76}/g).join('\r\n'),
    ].join('\r\n');
    let s, stage = 'connect';
    try {
      s = await smtpSession(c);
      stage = 'greet';
      const greet = await s.read();
      stage = 'smtp';
      if (greet.code !== 220) throw new Error('Mailserver meldet: ' + greet.lines.join(' ').slice(0, 200));
      let ehlo = await s.send('EHLO ' + helo, [250]);
      if (c.security === 'starttls') {
        if (!ehlo.lines.some((l) => /STARTTLS/i.test(l))) throw new Error('Der Mailserver bietet kein STARTTLS an. Verschlüsselung „SSL/TLS“ oder einen anderen Port wählen.');
        await s.send('STARTTLS', [220]);
        await s.upgrade();
        ehlo = await s.send('EHLO ' + helo, [250]);
      }
      if (c.user) {
        const pass = dec(c.pass);
        const auth = ehlo.lines.filter((l) => /AUTH/i.test(l)).join(' ').toUpperCase();
        try {
          if (/PLAIN/.test(auth) || !/LOGIN/.test(auth)) await s.send('AUTH PLAIN ' + b64(`\0${c.user}\0${pass}`), [235]);
          else { await s.send('AUTH LOGIN', [334]); await s.send(b64(c.user), [334]); await s.send(b64(pass), [235]); }
        } catch (e) { throw new Error('Anmeldung am Mailserver fehlgeschlagen – Benutzername und Passwort prüfen.' + (e.smtpCode ? ` (${e.smtpCode})` : '')); }
      }
      await s.send(`MAIL FROM:<${c.from}>`, [250]);
      await s.send(`RCPT TO:<${to}>`, [250, 251]);
      await s.send('DATA', [354]);
      const domain = c.from.split('@')[1];
      const msg = [
        `From: ${addr(c.fromName, c.from)}`,
        `To: <${to}>`,
        `Subject: ${word(String(subject).replace(/[\r\n]+/g, ' '))}`,
        `Date: ${new Date().toUTCString().replace('GMT', '+0000')}`,
        `Message-ID: <${crypto.randomBytes(12).toString('hex')}@${domain}>`,
        'MIME-Version: 1.0',
        `Content-Type: multipart/alternative; boundary="${boundary}"`,
        'Auto-Submitted: auto-generated',
        '',
        part('plain', plain),
        part('html', html),
        '--' + boundary + '--',
      ].join('\r\n');
      await s.send(msg + '\r\n.', [250]);
      await s.send('QUIT').catch(() => {});
      if (!c.ok) { const cur = load(); if (cur && cur.host === c.host && cur.port === c.port && cur.user === c.user && cur.pass === c.pass) save({ ...cur, ok: Date.now() }); }
    } catch (e) {
      const m = stage === 'greet' && /Zeitüberschreitung/.test(e.message) ? `Der Mailserver ${c.host}:${c.port} antwortet nicht. Passt die Verschlüsselung zum Port (465 = SSL/TLS, 587 = STARTTLS)?`
        : e.code === 'ENOTFOUND' ? `SMTP-Server „${c.host}“ nicht gefunden.`
        : e.code === 'ECONNREFUSED' ? `SMTP-Server ${c.host}:${c.port} nimmt keine Verbindung an (Port prüfen).`
          : e.code === 'ETIMEDOUT' ? `SMTP-Server ${c.host}:${c.port} antwortet nicht (Port oder Firewall prüfen).`
            : /certificate|self[- ]signed|CERT_/i.test(e.message || e.code || '') ? 'Das TLS-Zertifikat des Mailservers ist ungültig.'
              : /wrong version number|EPROTO/i.test(e.message || e.code || '') ? 'Verschlüsselung passt nicht zum Port (465 = SSL/TLS, 587 = STARTTLS).'
                : e.message;
      throw Object.assign(new Error(m), { status: 502 });
    } finally { if (s) s.close(); }
  }

  return { configured, works, publicSettings, update, remove, send, validEmail };
};
module.exports.validEmail = validEmail;
