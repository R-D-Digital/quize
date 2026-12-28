/* Angaben zu Bildern aus Wikimedia Commons: Titel, Urheber, Lizenz und Links für Bildnachweis und Quellenfolie.
 * Am Bild steht der Titel mit Link zur Dateiseite (creditTitle) fett neben dem kurzen Nachweis (credit). Beim Quiz
 * erscheint er erst mit der Auflösung, denn er könnte die Lösung verraten. */
'use strict';
const API = process.env.QUIZE_COMMONS_API || 'https://commons.wikimedia.org/w/api.php';
const UA = { 'User-Agent': 'QuizE/1.0 (Schul-Umfragetool, Bildsuche)' };
const FIELDS = 'LicenseShortName|LicenseUrl|Artist|ImageDescription|ObjectName|AttributionRequired';
const stripHtml = (t) => String(t || '').replace(/<[^>]*>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
/** Teil eines Nachweises: „ / “ trennt mehrere Bilder, eckige Klammern gehören zu Links */
const part = (t, max) => stripHtml(t).replace(/ \/ /g, '/').replace(/\[/g, '(').replace(/\]/g, ')').slice(0, max).trim();
const pageUrl = (file) => 'https://commons.wikimedia.org/wiki/File:' + encodeURIComponent(file.replace(/ /g, '_')).replace(/%2C/g, ',');
/** Klammern in Adressen würden [Text](Adresse) vorzeitig beenden */
const link = (text, url) => `[${text}](${url.replace(/\(/g, '%28').replace(/\)/g, '%29')})`;

/** Bildnachweis und Titel aus den Metadaten einer Datei */
function credits(file, md = {}) {
  const val = (k) => (md[k] && md[k].value) || '';
  const license = part(val('LicenseShortName'), 60);
  const url = String(val('LicenseUrl')).trim().replace(/^\/\//, 'https://');
  const lic = /^https?:\/\/[^\s<>"]{1,200}$/.test(url) && license ? link(license, url) : license;
  return {
    credit: [part(val('Artist'), 300) || 'unbekannt', lic, 'Wikimedia Commons'].filter(Boolean).join(' · '),
    creditTitle: link(part(val('ObjectName'), 200) || part(file.replace(/\.\w+$/, '').replace(/_/g, ' '), 200), pageUrl(file)),
  };
}
/** Dateiname aus einem Link zu einer Dateiseite oder Bilddatei, sonst '' */
function fileOf(u) {
  const m = /^https?:\/\/(?:commons\.(?:m\.)?wikimedia|[a-z-]{2,12}\.(?:m\.)?wikipedia)\.org\/wiki\/(?:File|Datei|Image|Bild|Special:FilePath\/|Spezial:Dateipfad\/):?([^?#]+)/i.exec(u)
    || /^https?:\/\/upload\.wikimedia\.org\/wikipedia\/commons\/(?:thumb\/)?[0-9a-f]\/[0-9a-f]{2}\/([^/?#]+)/i.exec(u);
  if (!m) return '';
  try { return decodeURIComponent(m[1]).replace(/_/g, ' '); } catch { return m[1].replace(/_/g, ' '); }
}
/** Angaben zu einem Commons-Link nachschlagen → { credit, creditTitle } oder null (kein Commons-Bild, nicht erreichbar) */
async function lookup(url) {
  const file = fileOf(String(url || '').trim());
  if (!file) return null;
  const qs = new URLSearchParams({ action: 'query', format: 'json', formatversion: '2', uselang: 'de', redirects: '1', titles: 'File:' + file,
    prop: 'imageinfo', iiprop: 'extmetadata', iiextmetadatalanguage: 'de', iiextmetadatafilter: FIELDS });
  try {
    const r = await fetch(API + '?' + qs, { headers: UA, signal: AbortSignal.timeout(5000) });
    const pages = (((await r.json()) || {}).query || {}).pages || [];
    const p = pages.length === 1 ? pages[0] : pages.find((x) => x.title === 'File:' + file);
    const ii = p && (p.imageinfo || [])[0];
    return ii && ii.extmetadata ? credits(String(p.title).replace(/^File:/, ''), ii.extmetadata) : null;
  } catch { return null; }
}
module.exports = { API, UA, FIELDS, stripHtml, credits, lookup, fileOf };
