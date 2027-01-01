/* QuizE-App: QR-Codes und Eingaben erkennen – ohne Abhängigkeiten, im Browser (window.QuizeQR) und in Node (require).
 * Gemeinsamer Parser für die App-Startseite und den Beitritt in der Plattform:
 *   https://<server>/<6 Ziffern>?k=<Schlüssel>   Beitreten (Beamer, Warteraum, Tabellen-Spiel), auch ohne Schlüssel
 *   https://<server>/?c=<6 Ziffern>         Beitreten (Adresse nach dem Beitritt)
 *   https://<server>/teacher#/f/<16 hex>    Gruppenordner (Schülerpräsentationen)
 *   https://<server>/bauen.html#/gast/<Zugang>   Gast-Sitzungen einer Organisation (Gerät verbinden)
 *   https://<server>/teacher#/student/… oder #/course/…   Lernkonto oder Kursanfrage
 *   https://<server>/teacher#/remote/…, /i/…, #/register/…   Lehrkraft-Bereich (kommt in einem späteren Update)
 * Alles andere lehnt die App ab – sie öffnet keine fremden Adressen.
 * Test: node test/qr-parse.js */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.QuizeQR = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const LOCAL = /^(localhost|127\.0\.0\.1|\[::1\])$/;

  /** Herkunft eines Schulservers aus einer Adresse; nur HTTPS (mit dev auch http://localhost) – sonst null */
  function serverOf(u, dev) {
    if (u.username || u.password) return null;
    if (u.protocol === 'https:') return u.origin;
    if (u.protocol === 'http:' && dev && LOCAL.test(u.hostname)) return u.origin;
    return null;
  }

  /** 6-stelliger Code aus einer Eingabe („851 763“, „851-763“) – sonst null */
  function parseCode(text) {
    const d = String(text == null ? '' : text).replace(/[\s\-.]/g, '');
    return /^\d{6}$/.test(d) ? d : null;
  }

  /** Eingetippte Schuladresse („quize.meine-schule.de“, mit oder ohne https://) → Herkunft oder null */
  function normalizeServer(text, { dev = false } = {}) {
    let t = String(text == null ? '' : text).trim();
    if (!t || /\s/.test(t) || t.length > 200) return null;
    if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(t)) t = 'https://' + t;
    let u;
    try { u = new URL(t); } catch { return null; }
    if (!u.hostname.includes('.') && !(dev && LOCAL.test(u.hostname))) return null;
    return serverOf(u, dev);
  }

  /**
   * Gescannten Text deuten.
   * → { kind: 'join', server, code } | { kind: 'folder', server, url } | { kind: 'teacher', server, url }
   *   | { kind: 'guest', server, token } | { kind: 'code', code } (nur Ziffern) | { kind: 'invalid', reason }
   */
  function parseScan(text, { dev = false } = {}) {
    const raw = String(text == null ? '' : text).trim();
    if (!raw) return { kind: 'invalid', reason: 'empty' };
    const code = parseCode(raw);
    if (code) return { kind: 'code', code };
    // Eigenes Schema (Link „In der App öffnen“): quize://join?u=<Adresse>
    if (/^quize:/i.test(raw)) {
      let inner = null;
      try { inner = new URL(raw).searchParams.get('u'); } catch { /* ungültig */ }
      return inner && !/^quize:/i.test(inner) ? parseScan(inner, { dev }) : { kind: 'invalid', reason: 'scheme' };
    }
    let u;
    try { u = new URL(raw); } catch { return { kind: 'invalid', reason: 'text' }; }
    const server = serverOf(u, dev);
    if (!server) return { kind: 'invalid', reason: u.protocol === 'http:' ? 'insecure' : 'scheme' };
    const p = u.pathname, hash = u.hash;
    let m;
    // Schlüssel des Hosts im QR-Code (?k=…, joinguard.js); ältere Codes haben keinen
    const k = /^[\w-]{8}$/.test(u.searchParams.get('k') || '') ? { key: u.searchParams.get('k') } : {};
    if ((m = p.match(/^\/(\d{6})\/?$/))) return { kind: 'join', server, code: m[1], ...k };
    if (p === '/' && (m = (u.searchParams.get('c') || '').match(/^\d{6}$/))) return { kind: 'join', server, code: m[0] };
    if (p === '/teacher' && /^#\/course\/[a-f0-9]{10}$/.test(hash)) return { kind: 'student', server, url: server + p + hash };
    if (p === '/teacher' && /^#\/student\/[a-f0-9]{24}$/.test(hash)) return { kind: 'student', server, url: server + p + hash };
    if (/^\/teacher\/?$/.test(p) && /^#\/f\/[a-f0-9]{16}$/.test(hash)) return { kind: 'folder', server, url: server + '/teacher' + hash };
    if (/^\/teacher\/?$/.test(p) && /^#\/(remote|register)\//.test(hash)) return { kind: 'teacher', server, url: server + '/teacher' + hash };
    if (p === '/bauen.html' && (m = hash.match(/^#\/gast\/(qzq1\.\w{1,40}\.[\w-]{43})$/))) return { kind: 'guest', server, token: m[1] };
    if (/^\/i\/[A-Za-z0-9]{8}$/.test(p)) return { kind: 'teacher', server, url: server + p };
    return { kind: 'invalid', reason: 'unknown' };
  }

  /** Prüfen, ob eine Antwort von /api/info von QuizE stammt (ältere Server kennen das Feld app noch nicht) */
  function isQuizeInfo(info) {
    return !!info && typeof info === 'object' && typeof info.schoolName === 'string' && 'mail' in info;
  }

  /** Code schön schreiben: 851763 → „851 763“ */
  const formatCode = (c) => String(c).replace(/^(\d{3})(\d{3})$/, '$1 $2');

  return { parseScan, parseCode, normalizeServer, isQuizeInfo, formatCode };
});
