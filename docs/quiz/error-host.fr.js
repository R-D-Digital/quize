/* QuizE Demo, 2027-01-02 · AGPL-3.0-only · lokale Pfade, Self-Pace ohne Netzwerk, 3D und Ton */
'use strict';
/*
 * Lernheft für den Host (Sitzungen und Tabellen-Spiel): Rangliste der häufigsten Fehler ohne Namen, mögliche Fehlvorstellungen dazu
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
  const m = slips && slips[0], x = m ? rows.filter((q) => q.slips?.some((s) => errKey(s.m) === errKey(m.m) && s.n)).sort((a, b) => b.open - a.open)[0] : rows.find((q) => q.open);
  if (!m && !x) return null;
  const n = m ? m.n : x.open, of = Math.max(m ? m.all || 0 : x.of || all || 0, n), p = n / of, share = n / Math.max(m ? m.total || of : of, 1), num = h('b'), ring = h('span.er-ring', { style: { '--ep': p } }, num);
  errRoll(num, 'next', Math.round(p * 100), seen);
  const from = seen.get('ring') ?? 0; seen.set('ring', p);
  if (from !== p && !prefersReducedMotion()) ring.animate([{ '--ep': from }, { '--ep': p }], { duration: 900, delay: seen.first ? 150 : 0, easing: 'cubic-bezier(.2, .8, .2, 1)', fill: 'backwards' });
  return errRise(h('section.lg-v.er-next', { 'data-tour': 'err.next' }, h('div.er-next-h', ring, h('div', h('b', icon('target'), ' À retravailler'), h('span.er-for', share >= .5 ? 'avec tout le monde' : share >= .2 ? 'en petit groupe' : 'individuellement'))),
    m ? h('p.er-next-t', m.m) : rich('p.er-next-t', x.t || `Question ${x.no}`),
    m && x ? h('p.er-next-q', h('small', 'Question pour commencer'), rich('span', x.t || `Question ${x.no}`), x.from ? h('small', x.from) : null) : null, errAi({ rows, slips, goals, all, title, cur })), seen, 0);
}
/** Diagnose für alle, ohne Namen: kurze Balkenliste, häufigste zuerst. Kräftig = in mehreren Fragen gewählt (wahrscheinlich), blass = einzelner Treffer.
 *  Formen und Füllungen je Design wie in der Auswertung (.lg-v, .lg-mb). Quellen stehen zugeklappt darunter */
function errSlips(list, seen = new Map(), levels = false) {
  if (!list || !list.length) return null;
  const line = (e, i) => {
    const all = Math.max(e.all || 0, e.n), pct = h('strong');
    errRoll(pct, 'p' + e.m, Math.round(e.n / all * 100), seen, i);
    return errRise(h('li.lg-v.er-m', h('b.er-no', String(i + 1)), h('span.er-mt', e.m), pct,
      h('i.lg-mb', { 'aria-hidden': 'true' }, errGrow(h('i'), 's' + e.m, e.sure / all, seen, i), errGrow(h('i.maybe'), 'm' + e.m, (e.n - e.sure) / all, seen, i)),
      h('small', { title: e.sure ? `probable chez ${e.sure}` : '' }, `${e.n} sur ${all}`), errPlaces(e.where, levels)), seen, i);
  };
  const src = list.filter((e) => e.src);
  return h('section.er-mis', { 'data-tour': 'err.slips' },
    h('div.er-hd', h('b', 'Conceptions erronées les plus fréquentes'), h('small.er-key', h('i'), 'probable', h('i.maybe'), 'possible')),
    h('ol', list.slice(0, 5).map(line)),
    list.length > 5 ? h('details', { 'data-k': 'more' }, h('summary', `${list.length - 5} autres`), h('ol', list.slice(5, 20).map((e, i) => line(e, i + 5)))) : null,
    h('details.er-info', { 'data-k': 'info' }, h('summary', src.length ? 'Remarques et sources' : 'Remarques'),
      h('p', 'Déduit des mauvaises réponses choisies, ce n’est pas un diagnostic certain. Probable signifie : choisi dans plusieurs questions. Seules les personnes ayant déjà répondu à des questions sur ce point sont comptées.'),
      src.length ? h('ul.er-slips', src.map((e) => h('li', h('span', e.m), errSrc(e)))) : null));
}
const noMarks = plain;
/** Kompetenzen, schwächste zuerst: Balken = Anteil richtiger Antworten */
function errGoals(list, seen = new Map()) {
  if (!list || !list.length) return null;
  const rows = [...list].sort((a, b) => a.ok / a.of - b.ok / b.of), line = (g, i) => {
    const pct = h('strong');
    errRoll(pct, 'g' + g.t, Math.round(g.ok / g.of * 100), seen, i);
    return errRise(h('li.lg-v.er-m.er-goal', h('b.er-no', String(i + 1)), rich('span.er-mt', g.t), pct, h('i.lg-mb', { 'aria-hidden': 'true' }, errGrow(h('i'), 'k' + g.t, g.ok / g.of, seen, i)),
      h('small', g.low ? `${g.low} sur ${g.all} fragiles` : 'acquis'), errSteps(g.steps)), seen, i);
  };
  return h('section.er-mis.er-goals', { 'data-tour': 'err.goals' }, h('div.er-hd', h('b', 'Compétences'), h('small.er-key', 'Part de bonnes réponses')), h('ol', rows.slice(0, 5).map(line)),
    rows.length > 5 ? h('details', { 'data-k': 'goals' }, h('summary', `${rows.length - 5} autres`), h('ol', rows.slice(5).map((g, i) => line(g, i + 5)))) : null);
}
/** Aus den Fehlern neue Aufgaben mit der KI erstellen */
const errAi = ({ rows, slips, goals, all = 0, title = '', cur = null, one = false }) => {
  if (typeof QuizAI === 'undefined' || typeof aiDialog === 'undefined' || !user?.id || user.pupil || user.ephemeral) return null;
  if (!rows.some((x) => x.open) && !slips?.length) return null;
  return h('button.btn.primary.er-ai', { type: 'button', ...(one ? {} : { 'data-tour': 'err.ai' }), onclick: () => aiDialog({ focus: { title: plain(title || ''), one, small: one || all < 10, ...QuizAIProvider.brief({ rows, slips, goals, all, one }) }, cur: errCur(cur, goals) }) }, icon('sparkle'), ' Nouveaux exercices avec l’IA');
};
/** Einordnung für neue Aufgaben: nur Kompetenzen, die noch nicht sitzen (sind alle sicher, alle) */
const errCur = (cur, goals) => { if (!cur) return null; const weak = (cur.goals || []).filter((g) => (goals || []).some((x) => errKey(x.t) === errKey(g.text) && (x.low || x.ok / x.of < .7))); return { ...cur, goals: weak.length ? weak : cur.goals }; };
/** Alle Fragen mit Fehlern, zugeklappt: Im Mittelpunkt steht, was dahintersteckt */
function errMore(rows, seen) {
  const list = errRanking(rows, seen);
  delete list.dataset.tour;
  return h('details.er-more', { 'data-k': 'rows', 'data-tour': 'err.list' }, h('summary', `Questions une par une (${rows.length})`), list);
}
/** Übersicht: links, was noch dran ist, daneben die Fehlvorstellungen, darunter die Kompetenzen. Die einzelnen Fragen stehen zugeklappt am Ende */
function errSum(rows, slips, all, title, seen = new Map(), goals = null, cur = null, levels = false) {
  seen.first = !seen.size;
  const has = slips && slips.length, out = [h('div.er-first', errNext(rows, slips, all, title, seen, goals, cur), has ? errSlips(slips, seen, levels) : errRanking(rows, seen)), errGoals(goals, seen), ...(has && rows.length ? [errMore(rows, seen)] : [])];
  return out.filter(Boolean);
}
/** Eine Person: mögliche Fehlvorstellungen mit den Fragen, in denen sie sich zeigen, Kompetenzen, übrige Fehler */
const errPerson = (r, levels, { title = '', cur = null } = {}) => h('div.er-body', errAi({ rows: r.list.flatMap((g) => g.items), slips: r.slips, goals: r.goals, title, cur: r.curriculum || cur, one: true }), r.list.length || r.goals?.length ? errFocus(r, { levels, fold: true, host: true, source: errSrc, meta: (x) => (x.none ? 'sans réponse' : x.n === 1 ? '1 essai raté' : `${x.n} essais ratés`) }) : h('p.muted', 'Pas encore d’erreurs.'));

/**
 * Lernheft mit Umschalter „Übersicht | Einzelansicht“. url: Abfrage für alle, mit ?pid= für eine Person. levels: Stufen anzeigen.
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
      hint.textContent = url.includes('/leagues/') ? 'Tous les quiz réunis, sans noms.' : 'Tout le monde ensemble, sans noms.';
      body.replaceChildren(...errSum(rows, data.slips, data.all, title(), seen, data.goals, data.curriculum, levels));
      for (const d of body.querySelectorAll('details')) if (open.has(d.closest('[data-k]')?.dataset.k)) d.open = true;
      return;
    }
    const list = (people ? people() : data.people || []).filter((p) => !q || p.name.toLowerCase().includes(q)).sort((a, b) => b.open - a.open || a.name.localeCompare(b.name, 'de'));
    hint.textContent = 'Des noms figurent ici. Mieux vaut ne pas projeter cette vue.';
    body.replaceChildren(list.length ? h('div.er-people', list.map((p) => {
        const box = h('div.er-one'), d = h('details', { 'data-k': p.id }, h('summary', avatar(p.name, p.avatar), h('b', p.name), h('small', p.open ? `${p.open} en attente` : 'rien à revoir')), box);
        const load = () => errGet(`${url}?pid=${encodeURIComponent(p.id)}`).then((r) => box.replaceChildren(errPerson(r, levels, { title: title(), cur: data.curriculum })), (e) => { box.textContent = e.message; });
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
/** Lernheft einer Sitzung als Fenster, mit person gleich deren Fehler */
function errDialog(code, person = null, title = '') {
  const url = `/api/sessions/${code}/errors`;
  const body = person ? h('div.er-body', h('p.muted', 'Chargement …')) : errPanel(url, { title: () => title }).el;
  if (person) errGet(`${url}?pid=${encodeURIComponent(person.id)}`).then((r) => body.replaceChildren(errPerson(r, false, { title })), (e) => { body.textContent = e.message; });
  modal((close) => [h('h2.er-h', { tabindex: -1, autofocus: true }, person ? avatar(person.name, person.avatar) : icon('clipboard-list'), h('span', person ? person.name : 'Carnet d’apprentissage')), person ? h('p.muted', 'Carnet d’apprentissage') : null, body,
    h('div.er-foot', h('button.btn.primary', { type: 'button', onclick: close }, 'Fermer'))].filter(Boolean), { wide: true, x: true, tour: person ? null : 'errors' });
}
/** Rangliste aus gespeicherten Ergebnissen (ohne Personen) */
async function errResults(id) {
  let r;
  try { r = await api('/api/results/' + id); } catch (e) { toast(e.message, 'error'); return; }
  const rows = r.errors || [];
  modal((close) => [h('h2.er-h', { tabindex: -1, autofocus: true }, icon('clipboard-list'), h('span', 'Carnet d’apprentissage')), h('p.muted', `${plain(r.title)} · ${errPeople(r.participants)}, sans noms`), h('div.er-body', errSum(rows, r.errorSlips, r.participants, r.title, undefined, r.errorGoals, r.curriculum)),
    h('div.er-foot', h('button.btn.primary', { type: 'button', onclick: close }, 'Fermer'))].filter(Boolean), { wide: true, x: true, tour: 'errors' });
}
