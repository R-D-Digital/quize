/* QuizE Demo, 2026-12-31 · AGPL-3.0-only · lokale Pfade, Self-Pace ohne Netzwerk, 3D und Ton */
'use strict';
/*
 * Fehlerheft für den Host (Sitzungen und Tabellen-Spiel): Rangliste der häufigsten Fehler ohne Namen, mögliche Fehlvorstellungen dazu
 * und die Einzelansicht je Person. Lösungen und Hintergründe stehen zugeklappt, weil die Ansicht oft am Beamer steht.
 * Daten: error-book.js. Zeilen auf den Geräten der Teilnehmenden: errBook in shared.js.
 */
const errPeople = (n) => (n === 1 ? '1 personne' : `${n} personnes`);
/** Gruppen (je Quiz und Stufe) zu einer Liste, häufigste Fehler zuerst */
const errFlat = (list, levels) => list.flatMap((g) => g.items.map((x) => ({ ...x, from: plain(g.title) + (levels ? ` · ${g.name}` : ''), key: `${g.sid}:${g.lv}:${x.no}` })))
  .sort((a, b) => b.open - a.open || b.fixed - a.fixed);
/** gewählte falsche Antwort als Text oder kleines Bild */
const errPick = (x) => [x.o ? rich('q', x.o) : null, x.img ? h('img.eb-img', { src: mediaUrl(x.img), alt: '' }) : null];

/** Rangliste ohne Namen */
function errRanking(rows, seen = new Map()) {
  if (!rows.length) return h('p.muted', 'Pas encore d’erreurs.');
  const max = Math.max(1, ...rows.map((x) => x.open + x.fixed));
  return h('ol.er', { 'data-tour': 'err.list' }, rows.map((x, i) => {
    const sum = [x.of ? `${x.open} sur ${x.of} incorrectes` : x.open ? `à revoir chez ${x.open}` : '', x.fixed ? `corrigée chez ${x.fixed}` : '', x.none ? `${x.none} sans réponse` : ''].filter(Boolean).join(' · ');
    return h('li', { 'data-k': x.key || x.no }, h('b.er-no', String(i + 1)), h('div.eb-t', rich('b', x.t || `Question ${x.no}`), x.gap ? h('span.eb-gap', x.gap) : null,
      h('i.er-bar', { 'aria-hidden': 'true' }, errGrow(h('i'), `o${x.key || x.no}`, x.open / max, seen, i + 3), errGrow(h('i.ok'), `f${x.key || x.no}`, x.fixed / max, seen, i + 3)),
      h('small', x.from ? `${sum} · ${x.from}` : sum),
      h('details', h('summary', x.slips ? 'Solution et conceptions erronées' : 'Solution'),
        h('div.er-d',
          x.sol && x.sol.length ? [h('small', 'Solution'), h('ul.eb-sol', x.sol.map((s) => rich('li', s)))] : null,
          x.slips ? [h('small', 'Conceptions erronées possibles'), h('ul.er-slips', x.slips.map((s) => h('li', s.n ? h('b', `${s.n}× `) : null, s.o || s.img ? [errPick(s), s.m ? ' ' : null] : null, s.m ? h('span', s.m) : null)))] : null,
          x.aim ? [h('small', 'Objectif de la question'), h('p', x.aim)] : null,
          x.insights ? [h('small', 'Ce que montre la question'), h('ul.er-in', x.insights.map((s) => h('li', s)))] : null))));
  }));
}
const errOf = (n) => (n === 1 ? '1 seule question à ce sujet' : `${n} questions à ce sujet`);
/** Beleg zur Fehlvorstellung, ein Link führt zur Quelle */
const errSrc = (e) => { const u = e.src && (e.src.match(/https?:\/\/[^\s<>"]+/) || [])[0]; return e.src ? h('small.er-src', 'Source : ', u ? h('a', { href: u, target: '_blank', rel: 'noopener noreferrer' }, e.src.replace(u, '').replace(/[\s,;:–-]+$/, '') || u) : e.src) : null; };
// Bewegung: Balken wachsen nacheinander, Zahlen zählen hoch. seen merkt sich die gezeigten Werte, neue Antworten bewegen nur den Unterschied
const errGrow = (el, key, to, seen, i = 0) => {
  const from = seen.get(key) ?? 0; seen.set(key, to);
  el.style.width = to * 100 + '%';
  if (from !== to && !prefersReducedMotion()) el.animate([{ width: from * 100 + '%' }, { width: to * 100 + '%' }], { duration: 800, delay: seen.first ? 150 + i * 90 : 0, easing: 'cubic-bezier(.2, .8, .2, 1)', fill: 'backwards' });
  return el;
};
const errRoll = (el, key, to, seen, i = 0) => { const from = seen.get(key) ?? 0; seen.set(key, to); rollNumber(el, from, to, { delay: seen.first ? 150 + i * 90 : 0, ms: 800, fmt: (v) => `${v} %` }); };
const errRise = (el, seen, i) => { if (seen.first && !prefersReducedMotion()) el.animate([{ opacity: 0, translate: '0 14px' }, { opacity: 1, translate: '0 0' }], { duration: 420, delay: i * 70, easing: 'cubic-bezier(.2, .8, .2, 1)', fill: 'backwards' }); return el; };
/** „Noch behandeln“: das Wichtigste auf einen Blick – häufigste Fehlvorstellung (sonst häufigster Fehler), Anteil, für wen es sich lohnt und eine Frage zum Einstieg */
function errNext(rows, slips, all, title, seen, goals, cur) {
  const m = slips && slips[0], x = m ? rows.filter((q) => q.slips?.some((s) => s.m === m.m && s.n)).sort((a, b) => b.open - a.open)[0] : rows.find((q) => q.open);
  if (!m && !x) return null;
  const n = m ? m.n : x.open, of = Math.max(m ? m.all || 0 : x.of || all || 0, n), p = n / of, num = h('b'), ring = h('span.er-ring', { style: { '--ep': p } }, num);
  errRoll(num, 'next', Math.round(p * 100), seen);
  const from = seen.get('ring') ?? 0; seen.set('ring', p);
  if (from !== p && !prefersReducedMotion()) ring.animate([{ '--ep': from }, { '--ep': p }], { duration: 900, delay: seen.first ? 150 : 0, easing: 'cubic-bezier(.2, .8, .2, 1)', fill: 'backwards' });
  return errRise(h('section.lg-v.er-next', { 'data-tour': 'err.next' }, h('div.er-next-h', ring, h('div', h('b', icon('target'), ' À retravailler'), h('span.er-for', p >= .5 ? 'avec tout le monde' : p >= .2 ? 'en petit groupe' : 'individuellement'))),
    m ? h('p.er-next-t', m.m) : rich('p.er-next-t', x.t || `Question ${x.no}`),
    m && x ? h('p.er-next-q', h('small', 'Question pour commencer'), rich('span', x.t || `Question ${x.no}`)) : null, errAi(rows, slips, title, goals, cur)), seen, 0);
}
/** Diagnose für alle, ohne Namen: kurze Balkenliste, häufigste zuerst. Kräftig = in mehreren Fragen gewählt (wahrscheinlich), blass = einzelner Treffer.
 *  Formen und Füllungen je Design wie in der Auswertung (.lg-v, .lg-mb). Quellen stehen zugeklappt darunter */
function errSlips(list, seen = new Map()) {
  if (!list || !list.length) return null;
  const line = (e, i) => {
    const all = Math.max(e.all || 0, e.n), pct = h('strong');
    errRoll(pct, 'p' + e.m, Math.round(e.n / all * 100), seen, i);
    return errRise(h('li.lg-v.er-m', h('b.er-no', String(i + 1)), h('span.er-mt', e.m), pct,
      h('i.lg-mb', { 'aria-hidden': 'true' }, errGrow(h('i'), 's' + e.m, e.sure / all, seen, i), errGrow(h('i.maybe'), 'm' + e.m, (e.n - e.sure) / all, seen, i)),
      h('small', { title: e.sure ? `probable chez ${e.sure}` : '' }, `${e.n} sur ${all}`)), seen, i);
  };
  const src = list.filter((e) => e.src);
  return h('section.er-mis', { 'data-tour': 'err.slips' },
    h('div.er-hd', h('b', 'Conceptions erronées les plus fréquentes'), h('small.er-key', h('i'), 'probable', h('i.maybe'), 'possible')),
    h('ol', list.slice(0, 5).map(line)),
    list.length > 5 ? h('details', { 'data-k': 'more' }, h('summary', `${list.length - 5} autres`), h('ol', list.slice(5, 20).map((e, i) => line(e, i + 5)))) : null,
    h('details.er-info', { 'data-k': 'info' }, h('summary', src.length ? 'Remarques et sources' : 'Remarques'),
      h('p', 'Déduit des mauvaises réponses choisies, pas un diagnostic certain. Probable signifie : choisi dans plusieurs questions.'),
      src.length ? h('ul.er-slips', src.map((e) => h('li', h('span', e.m), errSrc(e)))) : null));
}
const noMarks = plain;
/** Zusammenfassung für die KI: häufigste Fehlvorstellungen und Fehler, nur Zahlen und Texte der Fragen, keine Namen */
function errBrief(rows, slips, goals) {
  const plain = (v) => String(v || '').split(/(\$\$?[^$]+\$\$?)/).map((x, i) => (i % 2 ? x : noMarks(x))).join(''); // Formeln bleiben LaTeX
  const pick = (x) => (x.slips || []).filter((s) => s.n && s.o).slice(0, 2).map((s) => `“${plain(s.o)}” (${s.n}×)`).join(', ');
  return [(goals || []).length ? 'Compétences, les plus fragiles d’abord :' : '', ...(goals || []).slice(0, 8).map((g) => `- ${plain(g.t)} (${Math.round(g.ok / g.of * 100)} % de bonnes réponses, fragile chez ${g.low} personnes sur ${g.all})`),
    (slips || []).length ? 'Conceptions erronées possibles, les plus fréquentes d’abord :' : '', ...(slips || []).slice(0, 8).map((e) => `- ${e.m} (${e.n} personnes, chez ${e.sure} dans plusieurs questions)${e.src ? ` – Source : ${e.src}` : ''}`),
    'Erreurs les plus fréquentes :', ...rows.filter((x) => x.open).slice(0, 10).map((x) => `- ${plain(x.t || '')}${x.gap ? ` ${plain(x.gap)}` : ''} – solution : ${(x.sol || []).map(plain).join('; ')}${pick(x) ? ` – souvent choisi : ${pick(x)}` : ''} (${x.open}${x.of ? ` sur ${x.of}` : ''} incorrectes)`)].filter(Boolean).join('\n');
}
/** Einordnung für neue Aufgaben: nur Kompetenzen, die noch nicht sitzen (sind alle sicher, alle) */
const errCur = (cur, goals) => { if (!cur) return null; const weak = (cur.goals || []).filter((g) => (goals || []).some((x) => x.t === g.text && (x.low || x.ok / x.of < .7))); return { ...cur, goals: weak.length ? weak : cur.goals }; };
/** Kompetenzen, schwächste zuerst: Balken = Anteil richtiger Antworten */
function errGoals(list, seen = new Map()) {
  if (!list || !list.length) return null;
  const rows = [...list].sort((a, b) => a.ok / a.of - b.ok / b.of), line = (g, i) => {
    const pct = h('strong');
    errRoll(pct, 'g' + g.t, Math.round(g.ok / g.of * 100), seen, i);
    return errRise(h('li.lg-v.er-m.er-goal', h('b.er-no', String(i + 1)), rich('span.er-mt', g.t), pct, h('i.lg-mb', { 'aria-hidden': 'true' }, errGrow(h('i'), 'k' + g.t, g.ok / g.of, seen, i)),
      h('small', g.low ? `${g.low} sur ${g.all} fragiles` : 'acquis')), seen, i);
  };
  return h('section.er-mis.er-goals', { 'data-tour': 'err.goals' }, h('div.er-hd', h('b', 'Compétences'), h('small.er-key', 'Part de bonnes réponses')), h('ol', rows.slice(0, 5).map(line)),
    rows.length > 5 ? h('details', { 'data-k': 'goals' }, h('summary', `${rows.length - 5} autres`), h('ol', rows.slice(5).map((g, i) => line(g, i + 5)))) : null);
}
/** Aus den Fehlern neue Aufgaben mit der KI erstellen */
const errAi = (rows, slips, title, goals, cur) => (true || !rows.some((x) => x.open) ? null
  : h('button.btn.primary.er-ai', { type: 'button', 'data-tour': 'err.ai', onclick: () => aiDialog({ focus: { title: plain(title || ''), text: errBrief(rows, slips, goals) }, cur: errCur(cur, goals) }) }, icon('sparkle'), ' Nouveaux exercices avec l’IA'));
/** Übersicht: links, was noch dran ist, daneben die Fehlvorstellungen, darunter die Fehler je Frage */
function errSum(rows, slips, all, title, seen = new Map(), goals = null, cur = null) {
  seen.first = !seen.size;
  const has = slips && slips.length, out = [h('div.er-first', errNext(rows, slips, all, title, seen, goals, cur), has ? errSlips(slips, seen) : errRanking(rows, seen)), errGoals(goals, seen), ...(has && rows.length ? [h('b.er-h2', 'Erreurs les plus fréquentes'), errRanking(rows, seen)] : [])];
  return out.filter(Boolean);
}
/** Fehler einer Person mit gewählter Antwort, darüber die Diagnose über alle Fragen */
const errPerson = ({ list, slips, goals }, levels) => h('div.er-body', goals && goals.length ? h('section.er-top', h('b', 'Compétences'),
  h('ul.er-slips', [...goals].sort((a, b) => a.ok / a.of - b.ok / b.of).map((g) => h('li' + (g.low ? '.multi' : ''), rich('span', g.t), h('small', `${g.ok} justes sur ${g.of}`))))) : null, slips && slips.length ? h('section.er-top', h('b', 'Conceptions erronées possibles'),
  h('ul.er-slips', slips.map((e) => h('li' + (e.sure ? '.multi' : ''), h('span', e.m), h('small', e.of === 1 ? errOf(1) : `dans ${e.hit} questions sur ${e.of} à ce sujet${e.sure ? ', probable' : ''}`), errSrc(e))))) : null,
list.length ? errBook(list, { levels, fold: true, host: true, meta: (x) => (x.none ? 'sans réponse' : x.n === 1 ? '1 essai raté' : `${x.n} essais ratés`) }) : h('p.muted', 'Pas encore d’erreurs.'));

/**
 * Fehlerheft mit Umschalter „Übersicht | Einzelansicht“. url: Abfrage für alle, mit ?pid= für eine Person. levels: Stufen anzeigen.
 * people(): Personen mit { id, name, avatar, open }; fehlt es, kommen sie mit der Abfrage. refresh() lädt neu und lässt Aufgeklapptes offen.
 */
const errLast = new Map(); // Adresse → letzter Stand, wenn der Server danach nichts mehr hat (Organisation speichert keine Ergebnisse)
function errKeep(url, all) {
  if (!all) return;
  errLast.set(url, all.all);
  for (const [pid, r] of Object.entries(all.people)) errLast.set(`${url}?pid=${encodeURIComponent(pid)}`, r);
  cleanup.push(() => { for (const k of [...errLast.keys()]) if (k.startsWith(url)) errLast.delete(k); });
}
const errGet = async (url) => errLast.get(url) || api(url);
function errPanel(url, { levels = false, people = null, title = () => '' } = {}) {
  let view = 'all', data = null, q = '', turn = 0;
  const body = h('div.er-body', h('p.muted', 'Chargement …'));
  const bar = seg([['all', 'Aperçu'], ['one', 'Par personne']], view, (v) => { view = v; draw(); });
  bar.dataset.tour = 'err.view';
  const hint = h('p.muted.er-hint'), seen = new Map(), el = h('div.er-panel', h('div.er-hd', bar, hint), body);
  const opened = () => new Set([...body.querySelectorAll('details[open]')].map((d) => d.closest('[data-k]')?.dataset.k));
  function draw() {
    if (!data) return;
    const open = opened();
    if (view === 'all') {
      const rows = data.list[0]?.items ? errFlat(data.list, levels) : data.list;
      hint.textContent = 'Tout le monde ensemble, sans noms.';
      body.replaceChildren(...errSum(rows, data.slips, data.all, title(), seen, data.goals, data.curriculum));
      for (const d of body.querySelectorAll('details')) if (open.has(d.closest('[data-k]')?.dataset.k)) d.open = true;
      return;
    }
    const list = (people ? people() : data.people || []).filter((p) => !q || p.name.toLowerCase().includes(q)).sort((a, b) => b.open - a.open || a.name.localeCompare(b.name, 'de'));
    hint.textContent = 'Des noms figurent ici. Mieux vaut ne pas projeter cette vue.';
    body.replaceChildren(list.length ? h('div.er-people', list.map((p) => {
        const box = h('div.er-one'), d = h('details', { 'data-k': p.id }, h('summary', avatar(p.name, p.avatar), h('b', p.name), h('small', p.open ? `${p.open} en attente` : 'rien à revoir')), box);
        const load = () => errGet(`${url}?pid=${encodeURIComponent(p.id)}`).then((r) => box.replaceChildren(errPerson(r, levels)), (e) => { box.textContent = e.message; });
        d.addEventListener('toggle', () => { if (d.open) load(); });
        if (open.has(p.id)) d.open = true;
        return d;
      })) : h('p.muted', q ? 'Personne trouvé.' : 'Personne ne participe encore.'));
  }
  async function refresh() {
    const mine = ++turn;
    try { const r = await errGet(url); if (mine === turn) { data = r; draw(); } } catch (e) { if (mine === turn && !data) body.textContent = e.message; }
  }
  refresh();
  return { el, refresh, search: (t) => { q = t; if (view === 'one') draw(); } };
}
/** Fehlerheft einer Sitzung als Fenster, mit person gleich deren Fehler */
function errDialog(code, person = null, title = '') {
  const url = `/api/sessions/${code}/errors`;
  const body = person ? h('div.er-body', h('p.muted', 'Chargement …')) : errPanel(url, { title: () => title }).el;
  if (person) errGet(`${url}?pid=${encodeURIComponent(person.id)}`).then((r) => body.replaceChildren(errPerson(r)), (e) => { body.textContent = e.message; });
  modal((close) => [h('h2.er-h', { tabindex: -1, autofocus: true }, person ? avatar(person.name, person.avatar) : icon('clipboard-list'), h('span', person ? person.name : 'Carnet d’erreurs')), person ? h('p.muted', 'Carnet d’erreurs') : null, body,
    h('div.er-foot', h('button.btn.primary', { type: 'button', onclick: close }, 'Fermer'))].filter(Boolean), { wide: true, x: true, tour: person ? null : 'errors' });
}
/** Rangliste aus gespeicherten Ergebnissen (ohne Personen) */
async function errResults(id) {
  let r;
  try { r = await api('/api/results/' + id); } catch (e) { toast(e.message, 'error'); return; }
  const rows = r.errors || [];
  modal((close) => [h('h2.er-h', { tabindex: -1, autofocus: true }, icon('clipboard-list'), h('span', 'Carnet d’erreurs')), h('p.muted', `${plain(r.title)} · ${errPeople(r.participants)}, sans noms`), h('div.er-body', errSum(rows, r.errorSlips, r.participants, r.title, undefined, r.errorGoals, r.curriculum)),
    h('div.er-foot', h('button.btn.primary', { type: 'button', onclick: close }, 'Fermer'))].filter(Boolean), { wide: true, x: true, tour: 'errors' });
}
