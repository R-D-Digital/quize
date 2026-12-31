'use strict';
/*
 * Ergebnisse exportieren – PDF und Excel, ohne Bibliotheken.
 *
 * PDF:   Jede Ergebnisfolie wird genau so aufgebaut wie auf dem Beamer (gleiches HTML/CSS), als Bild
 *        gerendert (SVG foreignObject → Canvas → JPEG) und Seite für Seite in eine PDF-Datei geschrieben.
 * Excel: echte .xlsx-Datei (Office Open XML, ZIP ohne Kompression) mit Zahlen als Zahlen.
 *
 * Braucht aus teacher.js/shared.js: h, plain, staticStage, slideLayout, applyAccent, TYPE_INFO, isScored, downloadFile, safeFileName.
 */

// ===================================================== Gemeinsames
const EXP_TYPES = new Set(['choice', 'quiz', 'scale', 'estimate', 'ranking', 'gap', 'match', 'group', 'wordcloud', 'open']);
const expQuestions = (r) => r.questions.map((q, i) => ({ q, nr: i + 1 })).filter(({ q }) => EXP_TYPES.has(q.type));
const expDate = (t) => (t ? new Date(t).toLocaleString('de-DE', { dateStyle: 'medium', timeStyle: 'short' }) : '');
const expStart = (r) => r.createdAt || (r.date ? Date.parse(r.date) : Date.now());
const expName = (r, ext) => `${safeFileName(plain(r.title))}_${new Date(expStart(r)).toISOString().slice(0, 10)}_ergebnisse.${ext}`;
const typeLabel = (q) => qInfo(q).label || q.type;
const numDE = (v, d = 2) => (v == null || !Number.isFinite(v) ? '' : (Math.round(v * 10 ** d) / 10 ** d).toLocaleString('de-DE'));

// ===================================================== Excel (.xlsx)
const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; }
  return t;
})();
function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
/** ZIP ohne Kompression (reicht für Excel, Dateien sind klein) */
function zipStore(files) {
  const enc = new TextEncoder();
  const parts = [], central = [];
  let off = 0;
  const d = new Date();
  const dosTime = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1);
  const dosDate = ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
  for (const f of files) {
    const name = enc.encode(f.name);
    const data = typeof f.data === 'string' ? enc.encode(f.data) : f.data;
    const crc = crc32(data);
    const lh = new DataView(new ArrayBuffer(30));
    lh.setUint32(0, 0x04034b50, true); lh.setUint16(4, 20, true); lh.setUint16(6, 0x0800, true); lh.setUint16(8, 0, true);
    lh.setUint16(10, dosTime, true); lh.setUint16(12, dosDate, true); lh.setUint32(14, crc, true);
    lh.setUint32(18, data.length, true); lh.setUint32(22, data.length, true); lh.setUint16(26, name.length, true); lh.setUint16(28, 0, true);
    parts.push(new Uint8Array(lh.buffer), name, data);
    const ch = new DataView(new ArrayBuffer(46));
    ch.setUint32(0, 0x02014b50, true); ch.setUint16(4, 20, true); ch.setUint16(6, 20, true); ch.setUint16(8, 0x0800, true); ch.setUint16(10, 0, true);
    ch.setUint16(12, dosTime, true); ch.setUint16(14, dosDate, true); ch.setUint32(16, crc, true);
    ch.setUint32(20, data.length, true); ch.setUint32(24, data.length, true); ch.setUint16(28, name.length, true);
    ch.setUint32(42, off, true);
    central.push(new Uint8Array(ch.buffer), name);
    off += 30 + name.length + data.length;
  }
  const cdSize = central.reduce((a, b) => a + b.length, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true); end.setUint16(8, files.length, true); end.setUint16(10, files.length, true);
  end.setUint32(12, cdSize, true); end.setUint32(16, off, true);
  return new Blob([...parts, ...central, new Uint8Array(end.buffer)], { type: 'application/zip' });
}

const XS = { header: 1, pct: 2, title: 3, bold: 4, wrap: 5, dec: 6 };
const xmlEsc = (s) => String(s).replace(/[\x00-\x08\x0b\x0c\x0e-\x1f￾￿]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const colName = (i) => { let s = ''; i++; while (i) { const m = (i - 1) % 26; s = String.fromCharCode(65 + m) + s; i = Math.floor((i - 1) / 26); } return s; };

/** sheets: [{ name, cols: [Breite…], rows: [[Zelle…]], freeze: Zeilen }] – Zelle: Text, Zahl oder { v, s } */
function xlsxBlob(sheets) {
  const sheetXml = (sh) => {
    const rows = sh.rows.map((row, ri) => {
      const cells = (row || []).map((c, ci) => {
        if (c == null || c === '') return '';
        const o = typeof c === 'object' ? c : { v: c };
        if (o.v == null || o.v === '') return o.s ? `<c r="${colName(ci)}${ri + 1}" s="${o.s}"/>` : '';
        const ref = `${colName(ci)}${ri + 1}`, st = o.s ? ` s="${o.s}"` : '';
        if (typeof o.v === 'number' && Number.isFinite(o.v)) return `<c r="${ref}"${st}><v>${o.v}</v></c>`;
        return `<c r="${ref}"${st} t="inlineStr"><is><t xml:space="preserve">${xmlEsc(o.v)}</t></is></c>`;
      }).join('');
      return `<row r="${ri + 1}">${cells}</row>`;
    }).join('');
    const freeze = sh.freeze ? `<sheetViews><sheetView workbookViewId="0"><pane ySplit="${sh.freeze}" topLeftCell="A${sh.freeze + 1}" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>` : '';
    const cols = sh.cols ? `<cols>${sh.cols.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('')}</cols>` : '';
    return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">${freeze}${cols}<sheetData>${rows}</sheetData></worksheet>`;
  };
  const used = new Set();
  const names = sheets.map((sh) => {
    let n = String(sh.name).replace(/[[\]:*?/\\]/g, ' ').slice(0, 31) || 'Blatt';
    while (used.has(n.toLowerCase())) n = n.slice(0, 28) + ' ' + (used.size + 1);
    used.add(n.toLowerCase());
    return n;
  });
  const files = [
    { name: '[Content_Types].xml', data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}</Types>` },
    { name: '_rels/.rels', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>' },
    { name: 'xl/workbook.xml', data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${names.map((n, i) => `<sheet name="${xmlEsc(n)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>` },
    { name: 'xl/_rels/workbook.xml.rels', data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rId${sheets.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>` },
    { name: 'xl/styles.xml', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'
      + '<numFmts count="1"><numFmt numFmtId="164" formatCode="0.0%"/></numFmts>'
      + '<fonts count="3"><font><sz val="11"/><name val="Calibri"/><family val="2"/></font><font><b/><sz val="11"/><name val="Calibri"/><family val="2"/></font><font><b/><sz val="15"/><name val="Calibri"/><family val="2"/></font></fonts>'
      + '<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFEFF0F3"/><bgColor indexed="64"/></patternFill></fill></fills>'
      + '<borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border><border><left/><right/><top/><bottom style="thin"><color rgb="FFC9CCD3"/></bottom><diagonal/></border></borders>'
      + '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>'
      + '<cellXfs count="7">'
      + '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>'
      + '<xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1"/>'
      + '<xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>'
      + '<xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1"/>'
      + '<xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/>'
      + '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment wrapText="1" vertical="top"/></xf>'
      + '<xf numFmtId="2" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>'
      + '</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>' },
    ...sheets.map((sh, i) => ({ name: `xl/worksheets/sheet${i + 1}.xml`, data: sheetXml(sh) })),
  ];
  return new Blob([zipStore(files)], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
}

/** Ergebnisse → Arbeitsmappe (Übersicht, Ergebnisse, Freitext, Fragen der Klasse, Bestenliste) */
function resultsWorkbook(r) {
  const H = (...xs) => xs.map((v) => ({ v, s: XS.header }));
  const pct = (n, d) => (d ? { v: n / d, s: XS.pct } : '');
  const dec = (v) => (v == null || !Number.isFinite(v) ? '' : { v: Math.round(v * 1000) / 1000, s: XS.dec });
  const qs = expQuestions(r);

  const over = [
    [{ v: plain(r.title) || 'Ergebnisse', s: XS.title }],
    [{ v: 'Begonnen', s: XS.bold }, expDate(expStart(r))],
    r.endedAt ? [{ v: 'Beendet', s: XS.bold }, expDate(r.endedAt)] : null,
    [{ v: 'Teilnehmende', s: XS.bold }, r.participants || 0],
    r.classScore ? [{ v: tx('‹Kurspunkte›'), s: XS.bold }, classPoints(r.classScore.score) + ' / ' + classPoints(r.classScore.max)] : null,
    r.expiresAt ? [{ v: r.onDevice ? 'Auf dem Gerät gelöscht ab' : 'Auf dem Server gelöscht ab', s: XS.bold }, expDate(r.expiresAt)] : null,
    [],
    H('Nr.', 'Frage', 'Typ', 'Antworten', 'Richtig beantwortet'),
  ].filter(Boolean);
  for (const { q, nr } of qs) {
    const res = q.results || {};
    let right = '';
    if (q.type === 'quiz' && Array.isArray(q.correct) && q.correct.length === 1 && res.counts) right = pct(res.counts[q.correct[0]] || 0, res.answered);
    else if (isPartial(q) && res.right != null) right = pct(res.right, res.answered);
    over.push([nr, { v: plain(q.title), s: XS.wrap }, typeLabel(q), res.answered || 0, right]);
  }

  const det = [H('Nr.', 'Frage', 'Typ', 'Antwort / Kennzahl', 'Anzahl / Wert', 'Anteil', 'Hinweis')];
  const free = [H('Nr.', 'Frage', 'Antwort', 'Uhrzeit')];
  for (const { q, nr } of qs) {
    const res = q.results || {}, t = plain(q.title), ty = typeLabel(q), n = res.answered || 0;
    const row = (a, v, share, note) => det.push([nr, t, ty, a, v, share || '', note || '']);
    const gain = r.classScore?.contributions?.[q.id];
    if (gain) row(tx('‹Kurspunkte›'), gain.points, '', 'von ' + gain.max);
    if ((q.type === 'choice' || q.type === 'quiz') && res.counts) {
      q.options.forEach((o, j) => row(plain(o), res.counts[j] || 0, pct(res.counts[j] || 0, n), q.type === 'quiz' && q.correct && q.correct.includes(j) ? 'richtig' : ''));
    } else if (q.type === 'scale' && q.statements && res.rows) {
      // mehrere Aussagen: je Aussage Durchschnitt, dann die Verteilung der Werte
      const lb = q.labels || [];
      q.statements.forEach((st, k) => {
        const rw = res.rows[k] || { counts: [], avg: null, n: 0 }, a = plain(st) || `Aussage ${k + 1}`;
        row(`${a} – Durchschnitt`, dec(rw.avg), '', `${rw.n || 0} Antworten`);
        (rw.counts || []).forEach((c, j) => row(`${a} – ${q.min + j}${j === 0 && lb[0] ? ` (${plain(lb[0])})` : j === rw.counts.length - 1 && lb[1] ? ` (${plain(lb[1])})` : ''}`, c, pct(c, rw.n)));
      });
    } else if (q.type === 'scale' && res.counts) {
      const lb = q.labels || [];
      res.counts.forEach((c, j) => row(String(q.min + j) + (j === 0 && lb[0] ? ` (${plain(lb[0])})` : j === res.counts.length - 1 && lb[1] ? ` (${plain(lb[1])})` : ''), c, pct(c, n)));
      row('Durchschnitt', dec(res.avg));
    } else if (q.type === 'estimate' && res.bins) {
      const u = q.unit ? ` (${q.unit})` : '';
      if (q.correct != null) row('Richtige Zahl' + u, dec(q.correct));
      row('Durchschnitt' + u, dec(res.avg)); row('Median' + u, dec(res.median));
      row('Kleinste Schätzung' + u, dec(res.min)); row('Größte Schätzung' + u, dec(res.max));
      const span = (q.max - q.min) / res.bins.length;
      res.bins.forEach((c, j) => { if (c) row(`Bereich ${numDE(q.min + j * span)} – ${numDE(q.min + (j + 1) * span)}`, c, pct(c, n)); });
    } else if (q.type === 'gap' && res.gaps) {
      // je Lücke: wie viele das richtige Wort eingesetzt haben, dazu alles richtig
      gapParse(q.text).words.forEach((w, g) => row(`Lücke ${g + 1}: ${w}`, res.gaps[g] || 0, pct(res.gaps[g] || 0, n), 'richtig eingesetzt'));
      row('Alle Lücken richtig', res.right || 0, pct(res.right || 0, n));
    } else if ((q.type === 'match' || q.type === 'group' || isScored(q)) && res.hits) {
      // je Paar, Karte bzw. Platz: wie viele richtig lagen, dazu alles richtig
      (q.type === 'ranking' ? rankRight(q) : q.options.map((_, j) => j)).forEach((j, k) => row(q.type === 'ranking' ? `${k + 1}. ${plain(q.options[j]) || `Bild ${j + 1}`}` : `${plain(q.options[j]) || `Bild ${j + 1}`} – ${plain(q.type === 'match' ? q.pairs[j] : q.groups[q.correct[j]])}`,
        res.hits[j] || 0, pct(res.hits[j] || 0, n), q.type === 'ranking' ? 'auf dem richtigen Platz' : 'richtig zugeordnet'));
      row('Alles richtig', res.right || 0, pct(res.right || 0, n));
    } else if (q.type === 'ranking' && res.points) {
      const order = q.options.map((o, j) => ({ o, p: res.points[j] || 0 })).sort((a, b) => b.p - a.p);
      order.forEach((x, k) => row(`${k + 1}. ${plain(x.o)}`, x.p, '', 'Punkte (Platz 1 = meiste)'));
    } else if (q.type === 'wordcloud' && res.words) {
      const tot = res.words.reduce((a, w) => a + w.n, 0);
      res.words.forEach((w) => row(w.w, w.n, pct(w.n, tot)));
    } else if (q.type === 'open' && res.entries) {
      row('Antworten', res.entries.length, '', 'Texte im Blatt „Freitext“');
      [...res.entries].sort((a, b) => (a.at || 0) - (b.at || 0)).forEach((e) => free.push([nr, t, { v: e.t, s: XS.wrap }, e.at ? new Date(e.at).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' }) : '']));
    }
    row('Geantwortet (Personen)', n);
  }

  const sheets = [
    { name: 'Übersicht', cols: [10, 60, 18, 12, 20], rows: over },
    { name: 'Ergebnisse', cols: [6, 46, 16, 44, 15, 10, 26], rows: det, freeze: 1 },
  ];
  if (free.length > 1) sheets.push({ name: 'Freitext', cols: [6, 40, 70, 10], rows: free, freeze: 1 });
  if (r.qa && r.qa.length) sheets.push({ name: tx('Fragen ‹des Kurses›'), cols: [6, 90], rows: [H('Nr.', 'Frage'), ...r.qa.map((x, i) => [i + 1, { v: x, s: XS.wrap }])], freeze: 1 });
  if (r.errors && r.errors.length) sheets.push({ name: 'Fehlerheft', cols: [6, 50, 10, 14, 36, 60, 50], rows: [H('Rang', 'Frage', 'Falsch', 'Ohne Antwort', 'Lösung', 'Mögliche Fehlvorstellungen', 'Zweck der Frage'),
    ...r.errors.map((x, i) => [i + 1, { v: plain(x.t || x.gap || `Frage ${x.no}`), s: XS.wrap }, x.open, x.none || 0, { v: (x.sol || []).map(plain).join('\n'), s: XS.wrap },
      { v: (x.slips || []).map((s) => (s.n ? s.n + '× ' : '') + (s.o ? `„${plain(s.o)}“ ` : '') + (s.m || '')).join('\n'), s: XS.wrap }, { v: x.aim || '', s: XS.wrap }])], freeze: 1 });
  if (r.errorSlips && r.errorSlips.length) sheets.push({ name: 'Fehlvorstellungen', cols: [80, 12, 26, 14], rows: [H('Mögliche Fehlvorstellung', 'Personen', 'Davon wahrscheinlich', 'Fragen dazu'), ...r.errorSlips.map((x) => [{ v: x.m, s: XS.wrap }, x.n, x.sure, x.of])], freeze: 1 });
  if (r.errorGoals && r.errorGoals.length) sheets.push({ name: 'Kompetenzen', cols: [80, 12, 12, 12, 12], rows: [H('Kompetenz', 'Richtig', 'Antworten', 'Personen', 'Unsicher'), ...r.errorGoals.map((x) => [{ v: x.t, s: XS.wrap }, x.ok, x.of, x.all, x.low])], freeze: 1 });
  if (r.leaderboard && r.leaderboard.length) {
    const teams = r.leaderboard.some((p) => p.team != null);
    sheets.push({ name: 'Bestenliste', cols: [8, 30, 12, 12], rows: [H('Platz', 'Name', /*@title*/'Punkte', ...(teams ? ['Team'] : [])), ...withRanks(r.leaderboard).map((p) => [p.rank, p.name, p.score, ...(teams ? [p.team != null ? `Team ${p.team + 1}` : ''] : [])])], freeze: 1 });
  }
  return xlsxBlob(sheets);
}
function downloadXlsx(r) { downloadFile(expName(r, 'xlsx'), resultsWorkbook(r), 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'); }

// ===================================================== PDF
const PDF_W = 1280, PDF_H = 720, PDF_SCALE = 1.5;
let cssCache = null, katexCache = null;
const toDataUrl = (blob) => new Promise((res, rej) => { const fr = new FileReader(); fr.onload = () => res(fr.result); fr.onerror = rej; fr.readAsDataURL(blob); });
async function pageCss() {
  if (!cssCache) {
    const link = document.querySelector('link[rel=stylesheet][href*="style.css"]');
    cssCache = (await fetch(link ? link.href : '/style.css').then((r) => r.text()))
      .replace(/\/\*[\s\S]*?\*\//g, '')
      // externe Bilder laden im Bild-Export nicht – weglassen statt Fehler
      .replace(/url\((?!["']?data:)[^)]*\)/g, 'none');
  }
  return cssCache;
}
/** KaTeX-CSS mit eingebetteten Schriften (nur wenn eine Seite Formeln enthält) */
async function katexCss() {
  if (katexCache) return katexCache;
  let css = await fetch('/vendor/katex/katex.min.css').then((r) => r.text());
  css = css.replace(/src:[^;}]*/g, (src) => { const m = src.match(/url\(([^)]+\.woff2)\)/); return m ? `src:url(${m[1]}) format("woff2")` : src; });
  const urls = [...new Set([...css.matchAll(/url\(([^)]+\.woff2)\)/g)].map((m) => m[1]))];
  const data = await Promise.all(urls.map((u) => fetch('/vendor/katex/' + u.replace(/^["']|["']$/g, '')).then((r) => r.blob()).then(toDataUrl).catch(() => '')));
  urls.forEach((u, i) => { css = css.split(`url(${u})`).join(data[i] ? `url(${data[i]})` : 'none'); });
  return (katexCache = css);
}
/** Pixelschrift eingebettet (Werte wie in style.css): Im Bild-Export laden keine Schriften nach */
let pixelCache = null;
const pixelFont = async () => (pixelCache ??= await fetch('/fonts/jersey-10-latin-400.woff2').then((r) => (r.ok ? r.blob() : Promise.reject())).then(toDataUrl).then((u) => `\n@font-face{font-family:"Jersey 10";font-weight:100 900;size-adjust:124%;src:url(${u}) format("woff2")}`).catch(() => ''));
const nextFrame = () => new Promise((res) => { let done = false; requestAnimationFrame(() => { done = true; res(); }); setTimeout(() => { if (!done) res(); }, 120); });

/** Eine Seite (DOM mit .stage) als JPEG rendern – genau mit dem CSS der App.
 *  scale: Größe (1 = 1280 × 720), quality: JPEG-Qualität, max: Höchstgröße in Byte (Qualität sinkt, bis es passt) */
async function snapshot(stage, { scale = PDF_SCALE, quality = 0.9, max = 0 } = {}) {
  const host = h('div', { 'aria-hidden': 'true', style: { position: 'fixed', left: '-30000px', top: '0', width: PDF_W + 'px', height: PDF_H + 'px', overflow: 'hidden', pointerEvents: 'none' } });
  host.dataset.theme = 'light';
  host.append(stage);
  document.body.append(host);
  try {
    await nextFrame(); await nextFrame();
    // Formeln: KaTeX lädt beim ersten Mal nach – warten, bis alle gesetzt sind (höchstens 8 s)
    for (let t = 0; t < 80 && host.querySelector('.math-pending'); t++) await new Promise((r) => setTimeout(r, 100));
    if (host.querySelector('.katex')) await nextFrame();
    const imgs = [...host.querySelectorAll('img')];
    await Promise.all(imgs.map((im) => (im.complete ? null : new Promise((r) => { im.onload = im.onerror = r; setTimeout(r, 4000); }))));
    await nextFrame();
    const srcs = await Promise.all(imgs.map((im) => (im.src && !im.src.startsWith('data:') ? fetch(im.src).then((r) => r.blob()).then(toDataUrl).catch(() => '') : im.src)));
    const clone = stage.cloneNode(true);
    [...clone.querySelectorAll('img')].forEach((im, i) => { if (srcs[i]) im.setAttribute('src', srcs[i]); else im.remove(); });
    // Hintergrundbild der Folie (.s-bg) steht im style-Attribut: ebenfalls einbetten
    await Promise.all([...clone.querySelectorAll('.s-bg')].map(async (el) => {
      const src = (el.style.backgroundImage.match(/^url\("(.+)"\)$/) || [])[1];
      if (!src || src.startsWith('data:')) return;
      const data = await fetch(src).then((r) => (r.ok ? r.blob() : Promise.reject())).then(toDataUrl).catch(() => '');
      el.style.backgroundImage = data ? `url("${data}")` : 'none';
    }));
    let css = await pageCss();
    if (clone.querySelector('.katex')) css += await katexCss();
    if (clone.dataset.design === 'pixel') css += '\n' + Pixel.css(clone) + await pixelFont(); // Landschaften und Schrift des Designs „PixelArt“
    css += '\n*,*::before,*::after{animation:none!important;transition:none!important;}\n.snap-root{width:' + PDF_W + 'px;height:' + PDF_H + 'px;overflow:hidden;font-family:var(--font);color:var(--text);background:#fff;}';
    const html = new XMLSerializer().serializeToString(clone);
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${PDF_W * scale}" height="${PDF_H * scale}" viewBox="0 0 ${PDF_W} ${PDF_H}"><foreignObject x="0" y="0" width="${PDF_W}" height="${PDF_H}"><div xmlns="http://www.w3.org/1999/xhtml" class="snap-root"><style><![CDATA[${css.replace(/]]>/g, '')}]]></style>${html}</div></foreignObject></svg>`;
    // data:-URL statt blob: – sonst gilt die Leinwand in Chrome/Safari als „unsicher“ und lässt sich nicht speichern
    const url = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
    {
      const img = new Image();
      img.decoding = 'sync';
      await new Promise((res, rej) => { img.onload = res; img.onerror = () => rej(new Error('Seite konnte nicht gerendert werden.')); img.src = url; });
      const cv = document.createElement('canvas');
      cv.width = Math.round(PDF_W * scale); cv.height = Math.round(PDF_H * scale);
      const ctx = cv.getContext('2d');
      // Safari zeichnet foreignObject-Bilder beim ersten Mal manchmal unvollständig → zweimal zeichnen
      for (let k = 0; k < 2; k++) {
        ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, cv.width, cv.height);
        ctx.drawImage(img, 0, 0, cv.width, cv.height);
        if (!k) await new Promise((r) => setTimeout(r, 60));
      }
      let blob;
      for (let q = quality; ; q -= 0.15) {
        blob = await new Promise((res, rej) => { try { cv.toBlob((b) => (b ? res(b) : rej(new Error('Bild leer'))), 'image/jpeg', q); } catch (e) { rej(e); } });
        if (!max || blob.size <= max) break;
        if (q <= 0.2) throw new Error('Bild zu groß');
      }
      return { jpeg: new Uint8Array(await blob.arrayBuffer()), w: cv.width, h: cv.height };
    }
  } finally { host.remove(); }
}

/** Minimal-PDF: jede Seite = ein JPEG, 16:9 im A4-Querformat-Breite */
function pdfBlob(pages, title) {
  const enc = new TextEncoder();
  const parts = [], offs = [];
  let len = 0;
  const push = (x) => { const b = typeof x === 'string' ? enc.encode(x) : x; parts.push(b); len += b.length; };
  const PW = 842, PH = +(842 * PDF_H / PDF_W).toFixed(2);
  const n = pages.length;
  const pageObj = (i) => 3 + i * 3;
  const infoObj = 3 + n * 3;
  push('%PDF-1.4\n'); push(new Uint8Array([0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a]));
  const obj = (num, body) => { offs[num] = len; push(`${num} 0 obj\n`); body(); push('\nendobj\n'); };
  obj(1, () => push('<< /Type /Catalog /Pages 2 0 R /PageMode /UseNone >>'));
  obj(2, () => push(`<< /Type /Pages /Kids [${pages.map((_, i) => `${pageObj(i)} 0 R`).join(' ')}] /Count ${n} >>`));
  pages.forEach((p, i) => {
    const po = pageObj(i);
    obj(po, () => push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PW} ${PH}] /Resources << /XObject << /Im0 ${po + 2} 0 R >> >> /Contents ${po + 1} 0 R >>`));
    const content = `q ${PW} 0 0 ${PH} 0 0 cm /Im0 Do Q`;
    obj(po + 1, () => push(`<< /Length ${content.length} >>\nstream\n${content}\nendstream`));
    obj(po + 2, () => { push(`<< /Type /XObject /Subtype /Image /Width ${p.w} /Height ${p.h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${p.jpeg.length} >>\nstream\n`); push(p.jpeg); push('\nendstream'); });
  });
  // Titel als UTF-16BE (Umlaute)
  const hex = (s) => 'FEFF' + [...String(s)].map((ch) => { const c = ch.codePointAt(0); if (c > 0xffff) { const v = c - 0x10000; return ((0xd800 + (v >> 10)).toString(16) + (0xdc00 + (v & 0x3ff)).toString(16)).toUpperCase(); } return c.toString(16).padStart(4, '0').toUpperCase(); }).join('');
  obj(infoObj, () => push(`<< /Title <${hex(title)}> /Producer <${hex('QuizE')}> /Creator <${hex('QuizE')}> >>`));
  const xref = len;
  push(`xref\n0 ${infoObj + 1}\n0000000000 65535 f \n`);
  for (let i = 1; i <= infoObj; i++) push(String(offs[i]).padStart(10, '0') + ' 00000 n \n');
  push(`trailer\n<< /Size ${infoObj + 1} /Root 1 0 R /Info ${infoObj} 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
  return new Blob(parts, { type: 'application/pdf' });
}

// ---- Seiten aufbauen
function pdfFoot(r, left, right) {
  return h('div', { style: { position: 'absolute', left: '4.5cqw', right: '4.5cqw', bottom: '1.1cqh', display: 'flex', justifyContent: 'space-between', gap: '2cqw', fontSize: '1.5cqh', fontWeight: 700, color: 'var(--muted)', zIndex: 5, whiteSpace: 'nowrap', overflow: 'hidden' } },
    h('span', { style: { overflow: 'hidden', textOverflow: 'ellipsis' } }, left), h('span', right));
}
function pdfSheet(r, head, body) {
  const stage = h('div.stage');
  applyAccent(stage, r.theme, r.design || null);
  stage.append(h('div.st-inner', { style: { gap: '2.2cqh' } }, ...head, body));
  return stage;
}
const pdfTable = (cols, rows) => h('table', { style: { width: '100%', borderCollapse: 'collapse', fontSize: '2.3cqh', lineHeight: 1.3 } },
  h('thead', h('tr', cols.map((c) => h('th', { style: { textAlign: c.right ? 'right' : 'left', padding: '.9cqh 1cqw', borderBottom: '2px solid var(--line)', color: 'var(--muted)', fontSize: '1.9cqh', width: c.w || 'auto' } }, c.t)))),
  h('tbody', rows.map((row) => h('tr', row.map((v, i) => h('td', { style: { textAlign: cols[i].right ? 'right' : 'left', padding: '.9cqh 1cqw', borderBottom: '1px solid var(--line)', verticalAlign: 'top', overflowWrap: 'anywhere' } }, v))))));
/**
 * Zeilen auf Seiten verteilen, ohne dass etwas abgeschnitten wird: die Seite wird unsichtbar in Originalgröße aufgebaut
 * und gemessen; passt die nächste Zeile nicht mehr vollständig über die Fußzeile, beginnt eine neue Seite.
 * build(part, k, from) liefert die Seite k mit den Zeilen part (from = Index der ersten Zeile). Ergebnis: [{ part, from }]
 */
async function fitPages(items, build) {
  const host = h('div', { 'aria-hidden': 'true', style: { position: 'fixed', left: '-30000px', top: '0', width: PDF_W + 'px', height: PDF_H + 'px', overflow: 'hidden', pointerEvents: 'none' } });
  host.dataset.theme = 'light';
  document.body.append(host);
  const fits = (st) => {
    host.replaceChildren(st);
    const inner = st.querySelector('.st-inner');
    const foot = [...st.children].find((x) => x !== inner);
    const limit = (foot ? foot.getBoundingClientRect().top : st.getBoundingClientRect().bottom) - 8; // etwas Luft (Formeln setzen sich evtl. später)
    const rows = inner.querySelectorAll('tbody > tr');
    const last = rows[rows.length - 1] || inner.lastElementChild;
    return last.getBoundingClientRect().bottom <= limit && inner.scrollHeight <= inner.clientHeight + 1;
  };
  try {
    if (document.fonts && document.fonts.ready) await document.fonts.ready;
    const out = [];
    let cur = [], from = 0;
    for (const it of items) {
      // eine Zeile steht immer auf einer Seite – auch wenn sie allein schon sehr hoch ist
      if (!cur.length || fits(build([...cur, it], out.length, from))) cur.push(it);
      else { out.push({ part: cur, from }); from += cur.length; cur = [it]; }
    }
    if (cur.length || !out.length) out.push({ part: cur, from });
    return out;
  } finally { host.remove(); }
}

/** Kurzergebnis je Frage für die Übersicht: Text + optional Anteil (0…1) für einen Balken */
function expSummary(q) {
  const res = q.results || {}, n = res.answered || 0;
  const pc = (x) => `${Math.round(x * 100)} %`;
  if (!n) return { text: 'Keine Antworten' , muted: true };
  if (q.type === 'quiz' && q.correct && q.correct.length) {
    const right = res.right != null ? res.right : q.correct.length === 1 && res.counts ? res.counts[q.correct[0]] || 0 : null;
    if (right != null) { const f = right / n; return { text: `${pc(f)} richtig`, sub: `${right} von ${n}`, frac: f, tone: f >= 0.7 ? 'good' : f >= 0.4 ? 'mid' : 'low' }; }
  }
  if (isPartial(q) && q.type !== 'quiz' && res.right != null) {
    const f = res.right / n;
    return { text: `${pc(f)} alles richtig`, sub: `${res.right} von ${n}`, frac: f, tone: f >= 0.7 ? 'good' : f >= 0.4 ? 'mid' : 'low' };
  }
  if ((q.type === 'choice' || q.type === 'quiz') && res.counts) {
    const j = res.counts.indexOf(Math.max(...res.counts)), f = (res.counts[j] || 0) / n;
    return { text: plain(q.options[j]) || `Antwort ${j + 1}`, sub: `meistgewählt · ${pc(f)}`, frac: f };
  }
  if (q.type === 'scale' && q.statements && res.rows) {
    const avgs = res.rows.map((x) => x.avg).filter((v) => v != null);
    const a = avgs.length ? avgs.reduce((x, y) => x + y, 0) / avgs.length : null;
    return a == null ? { text: '–' } : { text: `Ø ${numDE(a, 1)}`, sub: `${q.statements.length} Aussagen · Skala ${q.min}–${q.max}`, frac: (a - q.min) / ((q.max - q.min) || 1) };
  }
  if (q.type === 'scale') return res.avg == null ? { text: '–' } : { text: `Ø ${numDE(res.avg, 1)}`, sub: `Skala ${q.min}–${q.max}`, frac: (res.avg - q.min) / ((q.max - q.min) || 1) };
  if (q.type === 'estimate') {
    const u = q.unit ? ' ' + q.unit : '';
    return { text: `Ø ${numDE(res.avg, 1)}${u}`, sub: q.correct != null ? `richtig: ${numDE(q.correct)}${u} · Median ${numDE(res.median, 1)}` : `Median ${numDE(res.median, 1)}${u}` };
  }
  if (q.type === 'ranking' && res.points) {
    const j = res.points.indexOf(Math.max(...res.points));
    return { text: plain(q.options[j]) || '–', sub: 'auf Platz 1' };
  }
  if (q.type === 'wordcloud' && res.words) return { text: res.words.slice(0, 3).map((w) => w.w).join(' · ') || '–', sub: 'häufigste Begriffe' };
  if (q.type === 'open') return { text: `${(res.entries || []).length} Texte`, sub: 'auf der Ergebnisseite' };
  return { text: '–' };
}

/** Titelfolie der Präsentation: die erste Folie, wenn sie als Titel angelegt ist („Pause“ o. Ä. weiter hinten zählt nicht) */
function titleSlide(r) {
  const q = r.questions[0];
  return q && q.type === 'content' && !q.mini && ['title', 'titelbild'].includes(slideLayout(q)) ? q : null;
}
/** Beim Gast-Export ist die Sitzung samt /media bereits gelöscht: Bilder aus dem Bericht einsetzen */
function embedImages(r, stage) {
  const data = (src) => r.images?.[src.match(/\/media\/([a-f0-9]{24}\.\w+)/)?.[1]];
  for (const img of stage.querySelectorAll('img')) if (data(img.src)) img.src = data(img.src);
  for (const bg of stage.querySelectorAll('.s-bg')) if (data(bg.style.backgroundImage)) bg.style.backgroundImage = `url("${data(bg.style.backgroundImage)}")`;
  return stage;
}

async function pdfPages(r) {
  const qs = expQuestions(r);
  const title = plain(r.title) || 'Ergebnisse';
  const pages = [];
  // Titelfolie (falls vorhanden) samt Bild; andere reine Inhaltsfolien gehören nicht zu den Ergebnissen
  const first = titleSlide(r);
  if (first) pages.push(() => embedImages(r, staticStage(first, { theme: r.theme, design: r.design })));
  // Deckblatt + Übersicht: Titel im Kasten, Kennzahlen, darunter je Frage das Ergebnis – auf ruhiger, weißer Karte
  const TONE = { good: 'var(--green, #1a9b5b)', mid: '#e0a100', low: 'var(--red, #e5484d)' };
  const quizzes = qs.filter(({ q }) => (q.type === 'quiz' || isPartial(q)) && (q.results || {}).answered);
  const sumRight = quizzes.reduce((a, { q }) => { const s = expSummary(q); return s.frac != null && s.tone ? a + s.frac : a; }, 0);
  const nQuiz = quizzes.filter(({ q }) => expSummary(q).tone).length;
  const totalAns = qs.reduce((a, { q }) => a + ((q.results && q.results.answered) || 0), 0);
  const kpi = (v, l) => h('div', { style: { flex: 1, background: 'var(--surface, #fff)', borderRadius: '1.4cqh', padding: '1.6cqh 1.6cqw', boxShadow: '0 .3cqh 1.2cqh rgb(0 0 0 / .08)', border: '1px solid var(--line)' } },
    h('div', { style: { fontSize: '4.6cqh', fontWeight: 900, lineHeight: 1.05, color: 'var(--brand-ink, var(--brand))' } }, v),
    h('div', { style: { fontSize: '1.9cqh', fontWeight: 700, color: 'var(--muted)', marginTop: '.4cqh' } }, l));
  const kpis = h('div', { style: { display: 'flex', gap: '1.4cqw' } },
    kpi(String(r.participants || 0), 'Teilnehmende'), kpi(String(qs.length), qs.length === 1 ? 'Frage' : 'Fragen'), kpi(String(totalAns), /*@title*/'Antworten gesamt'),
    r.classScore ? kpi(classPoints(r.classScore.score) + ' / ' + classPoints(r.classScore.max), '‹Kurspunkte›') : nQuiz ? kpi(`${Math.round((sumRight / nQuiz) * 100)} %`, 'Ø richtig im Quiz') : null);
  const resCell = (s) => h('div', { style: { display: 'grid', gap: '.5cqh' } },
    h('div', { style: { display: 'flex', alignItems: 'baseline', gap: '.8cqw', minWidth: 0 } },
      h('b', { style: { fontSize: '2.5cqh', color: s.muted ? 'var(--muted)' : s.tone ? TONE[s.tone] : 'var(--text)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', maxWidth: '100%' } }, s.text),
      s.sub ? h('span', { style: { fontSize: '1.8cqh', color: 'var(--muted)', fontWeight: 700, whiteSpace: 'nowrap' } }, s.sub) : null),
    s.frac != null ? h('div', { style: { height: '.9cqh', borderRadius: '99px', background: 'color-mix(in srgb, var(--text) 9%, transparent)', overflow: 'hidden' } },
      h('div', { style: { height: '100%', width: `${Math.max(2, Math.min(100, s.frac * 100))}%`, borderRadius: '99px', background: s.tone ? TONE[s.tone] : 'var(--brand)' } })) : null);
  const qCell = (q) => h('div', { style: { display: 'grid', gap: '.3cqh' } },
    h('div', { style: { fontWeight: 800, fontSize: '2.5cqh', lineHeight: 1.25 } }, plain(q.title).trim() ? rich('span', q.title) : typeLabel(q)),
    h('div', { style: { fontSize: '1.75cqh', color: 'var(--muted)', fontWeight: 700 } }, typeLabel(q)));
  const card = (body) => h('div', { style: { background: 'var(--surface, #fff)', borderRadius: '1.6cqh', padding: '.6cqh 1.6cqw', boxShadow: '0 .4cqh 1.6cqh rgb(0 0 0 / .08)', border: '1px solid var(--line)' } }, body);
  const table = (part) => h('table', { style: { width: '100%', borderCollapse: 'collapse', tableLayout: 'fixed' } },
    h('thead', h('tr', [['Nr.', '6%'], ['Frage', '50%'], ['Ergebnis', '32%'], ['Antworten', '12%', true]].map(([t, w, right]) => h('th', { style: { width: w, textAlign: right ? 'right' : 'left', padding: '1.1cqh .8cqw .8cqh', fontSize: '1.8cqh', color: 'var(--muted)', fontWeight: 800, borderBottom: '2px solid var(--line)' } }, t)))),
    h('tbody', part.map(({ q, nr }, i) => h('tr', { style: { background: i % 2 ? 'color-mix(in srgb, var(--text) 3%, transparent)' : 'transparent' } },
      h('td', { style: { padding: '1cqh .8cqw', fontWeight: 900, fontSize: '2.5cqh', color: 'var(--brand-ink, var(--brand))', verticalAlign: 'middle' } }, String(nr)),
      h('td', { style: { padding: '1cqh .8cqw', verticalAlign: 'middle', overflowWrap: 'anywhere' } }, qCell(q)),
      h('td', { style: { padding: '1cqh .8cqw', verticalAlign: 'middle' } }, resCell(expSummary(q)), r.classScore?.contributions?.[q.id] ? h('small', classGain(r.classScore.contributions[q.id])) : null),
      h('td', { style: { padding: '1cqh .8cqw', textAlign: 'right', fontWeight: 900, fontSize: '2.5cqh', verticalAlign: 'middle' } }, String((q.results && q.results.answered) || 0))))));
  // Übersicht: so viele Fragen je Seite, wie vollständig hinpassen (erste Seite mit Kopf und Kennzahlen hat weniger Platz)
  const ovPage = (part, k, n) => {
    const st = pdfSheet(r, k === 0 ? [
      h('h1.p-title.q-box', { style: { margin: '0 auto' } }, title),
      h('div', { style: { fontSize: '2.2cqh', color: 'var(--muted)', fontWeight: 700, textAlign: 'center' } }, `Ergebnisse vom ${expDate(expStart(r))}`),
      k === 0 ? kpis.cloneNode(true) : null,
    ].filter(Boolean) : [h('h2.p-title.q-box', { style: { margin: '0 auto', fontSize: '3.6cqh' } }, `${title} – Übersicht (Fortsetzung)`)], part.length ? card(table(part)) : h('p', 'Keine Fragen mit Ergebnissen.'));
    st.append(pdfFoot(r, title, n > 1 ? `Übersicht ${k + 1}/${n}` : 'Übersicht'));
    return st;
  };
  const ov = await fitPages(qs, (part, k) => ovPage(part, k, 2));
  ov.forEach(({ part }, k) => pages.push(() => ovPage(part, k, ov.length)));
  // Ergebnisfolien – genau wie auf dem Beamer
  for (const { q, nr } of qs) {
    pages.push(() => {
      const st = staticStage(q, { theme: r.theme, design: r.design, results: q.results || undefined, sections: sectionList(r.outline, r.questions) });
      embedImages(r, st);
      const n = (q.results && q.results.answered) || 0;
      st.append(pdfFoot(r, `${nr}. ${typeLabel(q)} · ${title}`, `${n} ${n === 1 ? 'Antwort' : 'Antworten'}`));
      return st;
    });
  }
  // Fragen aus der Klasse (lange Fragen: so viele je Seite, wie ganz hinpassen)
  const qaPage = (part, k, from) => pdfSheet(r, [h('h2', { style: { margin: 0, fontSize: '3.6cqh' } }, qaIcon(), ' Fragen ‹aus dem Kurs›' + (k ? ' (Fortsetzung)' : ''))],
    pdfTable([{ t: 'Nr.', w: '7%' }, { t: 'Frage' }], part.map((x, i) => [String(from + i + 1), x])));
  if ((r.qa || []).length) (await fitPages(r.qa, qaPage)).forEach(({ part, from }, k) => pages.push(() => qaPage(part, k, from)));
  // Bestenliste
  const lbPage = (part, k, from) => pdfSheet(r, [h('h2', { style: { margin: 0, fontSize: '3.6cqh' } }, '🏆 Bestenliste' + (k ? ' (Fortsetzung)' : ''))],
    pdfTable([{ t: 'Platz', w: '10%' }, { t: 'Name' }, { t: /*@title*/'Punkte', w: '16%', right: true }], part.map((p, i) => [String(p.rank || from + i + 1) + '.', p.name, String(p.score)])));
  if ((r.leaderboard || []).length) (await fitPages(r.leaderboard, lbPage)).forEach(({ part, from }, k) => pages.push(() => lbPage(part, k, from)));
  return pages;
}

/** PDF erzeugen und herunterladen. onProgress(i, n) für die Anzeige. */
async function downloadPdf(r, onProgress) {
  const builders = await pdfPages(r);
  const out = [];
  for (let i = 0; i < builders.length; i++) {
    if (onProgress) onProgress(i + 1, builders.length);
    out.push(await snapshot(builders[i]()));
  }
  const name = expName(r, 'pdf'), pdf = pdfBlob(out, plain(r.title) || 'Ergebnisse');
  const native = window.Capacitor?.Plugins?.QuizeView;
  if (native?.saveDeck || (IN_APP && window.lessonStore)) {
    const content = (await toDataUrl(pdf)).split(',')[1];
    if (native?.saveDeck) await native.saveDeck({ name, content });
    else await sendExportToApp(name, content);
  } else downloadFile(name, pdf, 'application/pdf');
}

/** Export-Knöpfe (PDF + Excel) mit Fortschritt; getResults() liefert die Ergebnisse */
function exportButtons(getResults) {
  const pdfBtn = h('button.btn', { type: 'button', title: 'Ergebnisfolien als PDF (genau wie auf dem Beamer)' }, icon('download'), h('span', 'PDF'));
  const xlsBtn = h('button.btn', { type: 'button', title: 'Alle Zahlen als Excel-Tabelle (.xlsx)' }, icon('download'), h('span', 'Excel'));
  pdfBtn.onclick = async () => {
    const label = [...pdfBtn.childNodes];
    pdfBtn.disabled = true;
    try {
      const r = await getResults();
      await downloadPdf(r, (i, n) => { pdfBtn.textContent = `PDF ${i}/${n} …`; });
    } catch (e) {
      console.error(e);
      toast(e && /security|tainted|insecure/i.test(String(e.message || e.name)) ? 'Dieser Browser erlaubt den PDF-Export nicht – bitte Chrome, Edge oder Firefox nutzen.' : (e && e.message) || 'PDF konnte nicht erstellt werden.');
    } finally { pdfBtn.disabled = false; pdfBtn.replaceChildren(...label); }
  };
  xlsBtn.onclick = async () => {
    xlsBtn.disabled = true;
    try { downloadXlsx(await getResults()); } catch (e) { toast((e && e.message) || 'Excel-Datei konnte nicht erstellt werden.'); } finally { xlsBtn.disabled = false; }
  };
  return [pdfBtn, xlsBtn];
}
