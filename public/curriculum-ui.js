'use strict';
/*
 * Fach, Klasse und Kompetenzen im Bereich der ‹Lehrkraft›: Filter und Fächerliste der Übersicht, Leiste im offenen Ordner,
 * Dialog „Fach und Kompetenzen“ und das Laden aus dem Lehrplan mit einer KI (Auftrag kopieren, Antwort einfügen, auswählen).
 * Daten und Vererbung: curriculum.js. Aufträge an die KI: ki.js (curriculumPrompt).
 */
const curGrade = (g) => (Words.kind === 'school' && /^\d{1,2}$/.test(g || '') ? `Jahrgang ${g}` : g || '');
/** „Mathematik · Jahrgang 6 · Bruchrechnung“ */
const curText = (c) => (c ? [subjectHidden(c.subject) ? null : c.subject, curGrade(c.grade), c.topic].filter(Boolean).join(' · ') : '');
const curOrt = (c) => (c ? [c.region, c.country === /*@staat*/'Deutschland' && c.region ? '' : c.country, c.school].filter(Boolean).map((x) => aiMeta?.labels?.[x] || x).join(' · ') : '');
const byText = (a, b) => a.localeCompare(b, 'de', { sensitivity: 'base', numeric: true });

/** Angaben je Eintrag der Übersicht samt dem, was die Ordner darüber vererben. data: { dirs, folders, surveys } */
function curOf(data) {
  const memo = new Map();
  const dir = (id) => { if (!id) return null; if (!memo.has(id)) memo.set(id, Curriculum.ofDir(data.dirs, id)); return memo.get(id); };
  const group = (f) => Curriculum.merge(f.curriculum, dir(f.parent));
  const survey = (s) => { const f = s.folder && data.folders.find((x) => x.id === s.folder); return Curriculum.merge(s.cur, f ? group(f) : dir(s.dir)); };
  return { dir, group, survey };
}
/** Bereits vorhandene Zuordnungen bleiben beim Ausblenden erhalten. Neue Quellen aktivieren das Fach wieder. */
function subjectSources(data) {
  if (!data) return [];
  return [...data.dirs.map(d => ['d:'+d.id,d.curriculum?.subject]),
    ...data.folders.map(f => ['f:'+f.id,f.curriculum?.subject]),
    ...data.surveys.map(s => ['s:'+s.id,s.cur?.subject])].filter(([,name]) => name);
}
const subjectHas = (list,name) => list.some(x => Curriculum.same(x,name));
const subjectHidden = name => !!name && user?.inactiveSubjects?.some(x => Curriculum.same(x.name,name));
function activeSubjects(data = dashCache) {
  return Curriculum.subjects([...(user?.subjects || []), ...subjectSources(data).map(([,name]) => name)]
    .filter(name => !subjectHidden(name))).sort(byText);
}
// Erkennung nach dem Laden der Übersicht. Bei parallelen Änderungen hat die Kontoeinstellung Vorrang.
const subjectRequests = new WeakMap();
function discoverSubjects(data,onChange) {
  const account = user;
  if (!account?.id || account.pupil || account.ephemeral || window.LocalWork || window.lessonStore?.offline()) return;
  if (subjectRequests.has(account)) return subjectRequests.get(account);
  const inactive = account.inactiveSubjects || [], list = account.subjects || [];
  const added = [];
  for (const [id,name] of subjectSources(data)) {
    if (list.length + added.length >= Curriculum.MAX_SUBJECTS) break;
    if (subjectHas(list,name) || subjectHas(added,name)) continue;
    if (!inactive.some(x => Curriculum.same(x.name,name) && x.seen.includes(id))) added.push(name);
  }
  if (!added.length) return;
  const revision = account.subjectRevision || 0;
  const job = api('/api/me/subjects',{method:'PUT',body:{activate:added,revision}})
    .then(r => {
      if (user?.id !== account.id || (user.subjectRevision || 0) !== revision) return;
      Object.assign(user,r);
      if (inactive.length || r.subjectRevision !== revision + 1) onChange?.();
    }).catch(e => { if (account === user) toast(e.message,'error'); })
    .finally(() => subjectRequests.delete(account));
  subjectRequests.set(account,job);
  return job;
}
function curFound(data) {
  const all = [...data.dirs, ...data.folders].map(x => x.curriculum).concat(data.surveys.map(s => s.cur)).filter(Boolean);
  return { subjects:activeSubjects(data), grades:Curriculum.subjects(all.map(c => c.grade)).sort(byText) };
}

/** Filter der Übersicht: ein Knopf öffnet Fach und Stufe, das Gewählte steht gut sichtbar daneben. Je Konto auf dem Gerät gemerkt */
function curFilter(onChange) {
  const key = 'ms:cur', id = user?.id || '-', st = Object.assign({ subject: '', grade: '' }, store.get(key, {})[id]);
  const save = () => store.set(key, { ...store.get(key, {}), [id]: { subject: st.subject, grade: st.grade } });
  const subject = h('select.input', { name: 'subject', 'aria-label': 'Nach Fach filtern' });
  const grade = h('select.input', { name: 'grade', 'aria-label': 'Nach Stufe filtern' });
  const gradeRow = h('label.field', h('span', Words.kind === 'school' ? 'Jahrgangsstufe' : 'Stufe oder Zielgruppe'), grade);
  const reset = h('button', { type: 'button', onclick: () => { shut(); set({ subject: '', grade: '' }); } }, icon('close'), 'Filter aufheben');
  const pop = h('div.menu-pop.cur-pop', { role: 'dialog', 'aria-label': 'Filter' }, h('label.field', h('span', 'Fach'), subject), gradeRow, h('div.menu-sep', { role: 'separator' }), reset,
    h('button', { type: 'button', onclick: () => { shut(); subjectsDialog(); } }, icon('book'), 'Fächer verwalten …'));
  const shut = () => { if (pop.isConnected) pop._close(); };
  const open = () => { if (pop.isConnected) return shut(); $('.menu-pop')?._close(); popAt(btn, pop); subject.focus(); };
  const btn = h('button.btn.icon.cur-btn', { type: 'button', 'data-tour': 'dash.subject', title: 'Nach Fach filtern', 'aria-label': 'Nach Fach filtern', 'aria-haspopup': 'dialog', onclick: open }, icon('funnel'));
  const label = h('span'), chip = h('div.cur-on', { hidden: true }, h('button.cur-on-main', { type: 'button', title: 'Filter ändern', onclick: open }, icon('book'), label),
    h('button.cur-on-x', { type: 'button', title: 'Filter aufheben', 'aria-label': 'Filter aufheben', onclick: () => { shut(); set({ subject: '', grade: '' }); } }, icon('close')));
  const el = h('div.cur-filter', chip, btn);
  const set = (x) => { Object.assign(st, x); save(); onChange(); };
  subject.addEventListener('change', () => set({ subject: subject.value }));
  grade.addEventListener('change', () => set({ grade: grade.value }));
  function draw(data) {
    const { subjects, grades } = curFound(data), was = st.subject + st.grade;
    // Gibt es das gewählte Fach nicht mehr, gilt wieder alles
    if (st.subject && !subjects.some((x) => Curriculum.same(x, st.subject))) st.subject = '';
    if (st.grade && !grades.some((x) => Curriculum.same(x, st.grade))) st.grade = '';
    if (was !== st.subject + st.grade) save();
    const opt = (el, list, value) => { el.replaceChildren(...list.map(([v, t]) => h('option', { value: v }, t))); el.value = list.find(([v]) => Curriculum.same(v, value))?.[0] ?? ''; };
    opt(subject, [['', 'Alle Fächer'], ...subjects.map((x) => [x, x])], st.subject);
    opt(grade, [['', Words.kind === 'school' ? 'Alle Jahrgänge' : 'Alle Stufen'], ...grades.map((x) => [x, curGrade(x)])], st.grade);
    gradeRow.hidden = !grades.length;
    chip.hidden = reset.hidden = !active(); btn.classList.toggle('on', active()); label.textContent = text();
  }
  const active = () => !!(st.subject || st.grade), text = () => [st.subject, curGrade(st.grade)].filter(Boolean).join(' · ');
  const match = (c) => (!st.subject || Curriculum.same(c?.subject, st.subject)) && (!st.grade || Curriculum.same(c?.grade, st.grade));
  /** Ordner, die selbst passen oder in denen etwas Passendes liegt */
  function dirsShown(data, cur) {
    const show = new Set(data.dirs.filter((d) => match(cur.dir(d.id))).map((d) => d.id));
    const by = new Map(data.dirs.map((d) => [d.id, d]));
    const up = (id) => { for (let d = by.get(id), n = 0; d && n < 50; d = by.get(d.parent), n++) show.add(d.id); };
    for (const id of [...show]) up(id);
    for (const s of data.surveys) if (!s.folder && s.dir && match(cur.survey(s))) up(s.dir);
    for (const f of data.folders) if (match(cur.group(f)) || data.surveys.some((s) => s.folder === f.id && match(cur.survey(s)))) up(f.parent);
    return show;
  }
  return { el, draw, shut, active, match, dirsShown, st, clear: () => set({ subject: '', grade: '' }), text,
    /** Neues unter aktivem Filter bekommt dessen Angaben, sonst wäre es gleich wieder verschwunden */
    preset: () => (active() ? { ...(st.subject ? { subject: st.subject } : {}), ...(st.grade ? { grade: st.grade } : {}) } : null) };
}

// ===================================================== Eingabefelder
// Eigene Angaben und Ordner haben Vorrang. Beim Organisationswechsel keine fremden Formularwerte übernehmen.
const aiFormKey = () => user?.workOrgId ? 'ai-form:' + user.id + ':' + user.workOrgId : user?.orgs?.length ? 'ai-form:' + user.id : 'ai-form';
const curDefaults = (cur) => Words.kind === 'school' ? Curriculum.merge(cur, user?.education) : cur;
const curLast = () => { const l = store.get(aiFormKey(), {}); return { ...(Words.kind === 'school' ? { country: l.staat || /*@staat*/'Deutschland', region: l.land || '', school: l.schulart || '' } : {}) }; };
async function curMeta() {
  if (aiMeta && aiMeta.kind === Words.kind) return aiMeta;
  try { aiMeta = { ...await api('/api/ai/meta'), kind: Words.kind }; } catch { /* offline: Land und Bundesland als freie Felder */ }
  return aiMeta;
}
/** Felder für Fach, Stufe, Oberthema, Land, Bundesland und Schulart. fields: welche; get() liefert die Angaben */
function curFields(c, fields, onInput = () => {}, orgProfile = false) {
  const school = orgProfile || Words.kind === 'school', v = { ...c };
  const put = (k, x) => { if (x) v[k] = x; else delete v[k]; onInput(); };
  const text = (k, label, attrs = {}) => { const el = h('input.input', { name: k, value: v[k] || '', maxlength: Curriculum.TEXT[k], autocomplete: 'off', ...attrs }); el.addEventListener('input', () => put(k, el.value.trim())); return h('label.field', h('span', label), el); };
  const pick = (k, label, list, labels = {}) => {
    const has = !v[k] || list.includes(v[k]);
    const el = h('select.input', { name: k }, h('option', { value: '' }, 'Keine Angabe'), [...(has ? [] : [v[k]]), ...list].map((x) => h('option', { value: x, selected: x === v[k] }, labels[x] || x)));
    el.addEventListener('change', () => { put(k, el.value); if (k === 'country') { put('region', ''); draw(); } });
    return h('label.field', h('span', label), el);
  };

  const el = h('div.cur-fields');
  const make = {
    subject: () => {
      const current = v.subject;
      const names = activeSubjects();
      if (current && !subjectHidden(current) && !subjectHas(names,current)) names.push(current);
      const select = h('select.input',{name:'subject','aria-label':'Fach'},
        h('option',{value:''},subjectHidden(current) ? 'Deaktiviertes Fach beibehalten' : 'Keine Angabe'),
        names.map(x => h('option',{value:x,selected:!!current && Curriculum.same(x,current)},x)));
      select.onchange = () => { put('subject',select.value); draw(); };
      return h('div.field',h('span.lbl-row','Fach',h('button.linklike',{type:'button',onclick:() => subjectsDialog(draw)},'Verwalten')),select);
    },
    grade: () => (school ? pick('grade', 'Jahrgangsstufe', Array.from({ length: 13 }, (_, i) => String(i + 1)), Object.fromEntries(Array.from({ length: 13 }, (_, i) => [i + 1, `Jahrgang ${i + 1}`]))) : text('grade', 'Stufe oder Zielgruppe')),
    topic: () => text('topic', 'Oberthema', { placeholder: 'z. B. Bruchrechnung' }),
    country: () => (school ? pick('country', 'Land', aiMeta?.staaten || [/*@staat*/'Deutschland'], aiMeta?.labels) : null),
    region: () => { const list = aiMeta?.regionen?.[v.country]; return !school || !v.country ? null : list ? pick('region', v.country === /*@staat*/'Schweiz' ? 'Kanton' : 'Bundesland', list, aiMeta.labels) : text('region', 'Region'); },
    school: () => (school ? pick('school', orgProfile ? 'Schulform' : 'Schulart', aiMeta?.schularten || [], aiMeta?.labels) : null),
  };
  const draw = () => el.replaceChildren(...fields.flatMap((f) => make[f]()).filter(Boolean));
  draw();
  if (school && !aiMeta) curMeta().then((m) => { if (m && el.isConnected) draw(); });
  return { el, get: () => ({ ...v }), draw };
}

// ===================================================== Fächerliste
async function subjectsDialog(onDone) {
  const account = user, page = location.hash;
  let data = dashCache;
  if (!data) {
    try {
      const [surveys,folders,dirs] = await Promise.all(['/api/surveys','/api/folders','/api/dirs'].map(path => api(path)));
      if (user?.id !== account.id) return;
      data = {surveys,folders,dirs};
    } catch (e) { toast(e.message,'error'); return; }
  }
  if (subjectRequests.has(account)) await subjectRequests.get(account);
  if (user?.id !== account.id || location.hash !== page) return;
  const sources = subjectSources(data);
  const revision = user.subjectRevision || 0;
  modal(close => {
    let list = activeSubjects(data);
    const known = [...list,...(user.inactiveSubjects || []).map(x => x.name)];
    const catalog = Words.kind === 'school' ? FAECHER : Words.kind === 'uni' ? STUDIENFAECHER : [];
    const err = h('div',{role:'alert',style:{color:'var(--red)'}}), box = h('div.cur-chips',{'data-tour':'subjects.list'}), tips = h('div.cur-chips');
    const count = h('b',{role:'status'}), heading = h('b','Weitere Fächer');
    const input = h('input.input',{maxlength:Curriculum.TEXT.subject,placeholder:'Eigenes Fach', 'aria-label':'Eigenes Fach',autocomplete:'off'});
    function add(value) {
      const [name] = Curriculum.subjects([value]);
      if (!name || subjectHas(list,name)) return true;
      err.textContent = '';
      if (list.length >= Curriculum.MAX_SUBJECTS) {
        err.textContent = 'Du kannst bis zu ' + Curriculum.MAX_SUBJECTS + ' Fächer aktivieren.'; return false;
      }
      list.push(name);
      if (!subjectHas(known,name)) known.push(name);
      return true;
    }
    function draw() {
      count.textContent = 'Aktive Fächer (' + list.length + ')';
      box.replaceChildren(...(list.length ? [...list].sort(byText).map(x =>
        h('button.cur-chip',{type:'button',title:'Deaktivieren','aria-label':x+' deaktivieren',style:{cursor:'pointer',maxWidth:'100%',overflowWrap:'anywhere'},
          onclick:() => { list = list.filter(y => y !== x); err.textContent = ''; draw(); }},x,icon('close'))) :
        [h('p.muted','Wähle unten ein Fach aus oder füge ein eigenes hinzu.')]));
      const more = [];
      for (const x of [...known,...catalog]) if (!subjectHas(list,x) && !subjectHas(more,x)) more.push(x);
      heading.hidden = !more.length;
      tips.replaceChildren(...more.sort(byText).map(x => h('button.cur-chip.add',{type:'button','aria-label':x+' aktivieren',style:{maxWidth:'100%',overflowWrap:'anywhere'},
        onclick:() => { if (add(x)) draw(); }},icon('plus'),x)));
    }
    const form = h('form.cur-add',{'data-tour':'subjects.add',onsubmit:e => {
      e.preventDefault();
      if (add(input.value)) { input.value = ''; draw(); input.focus(); }
    }},input,h('button.btn',{type:'submit'},icon('plus'),' Hinzufügen'));
    draw();
    const ok = h('button.btn.primary',{type:'button','data-tour':'subjects.save',onclick:async () => {
      if (!add(input.value)) return;
      const inactiveSubjects = known.filter(name => !subjectHas(list,name)).map(name => ({
        name,seen:sources.filter(([,x]) => Curriculum.same(x,name)).map(([id]) => id)
      }));
      ok.disabled = true;
      try {
        const r = await api('/api/me/subjects',{method:'PUT',body:{subjects:list,inactiveSubjects,revision}});
        if (user?.id !== account.id) return;
        Object.assign(user,r);
        close();
        onDone?.();
        document.dispatchEvent(new Event('quize-subjects'));
      } catch(e) { err.textContent = e.message; ok.disabled = false; }
    }},'Speichern');
    return [h('h2',icon('book'),' Fächer'),
      h('p.muted','Nur aktive Fächer erscheinen im Filter und bei Ordnern und Präsentationen. Neue Fächer aus geteilten oder importierten Inhalten werden automatisch aktiviert.'),
      count,box,form,h('button.btn.cur-ai',{type:'button','data-tour':'subjects.ai',onclick:() =>
        curLoad({what:'subjects',cur:{},have:list,onTake:items => { for (const x of items) add(x.text); draw(); }})},icon('sparkle'),' Fächer mit KI laden'),
      heading,tips,err,h('div.insp-actions',h('button.btn',{type:'button',onclick:close},'Abbrechen'),ok)];
  },{wide:true,x:true,tour:'subjects'});
}

// ===================================================== Aus dem Lehrplan laden
const CUR_LOAD = {
  subjects: { title: 'Fächer laden', fields: ['country', 'region', 'school', 'grade'], need: ['region'], read: (d) => d.subjects, ok: 'Fächer übernehmen' },
  topics: { title: 'Oberthemen laden', fields: ['subject', 'grade', 'country', 'region', 'school'], need: ['subject', 'grade', 'region'], read: (d) => d.topics, ok: 'Ordner anlegen' },
  goals: { title: 'Kompetenzen laden', fields: ['subject', 'topic', 'grade', 'country', 'region', 'school'], need: ['subject', 'topic', 'grade', 'region'], read: (d) => d.goals, ok: 'Kompetenzen übernehmen' },
};
/** Antwort der KI lesen: [{ text, note }] */
function curAnswer(text, what) {
  const d = aiJson(text), list = Array.isArray(d) ? d : CUR_LOAD[what].read(d) || Object.values(d).find(Array.isArray);
  const out = [];
  for (const x of Array.isArray(list) ? list : []) {
    const t = String((x && typeof x === 'object' ? x.title ?? x.text ?? x.name : x) ?? '').replace(/\s+/g, ' ').trim().slice(0, what === 'goals' ? Curriculum.GOAL : 60);
    if (!t) continue;
    const item = out.find(y => Curriculum.same(y.text, t));
    const entry = item || { text: t, note: String(x?.note || '').replace(/\s+/g, ' ').trim().slice(0, Curriculum.NOTE) };
    if (what === 'topics' && Array.isArray(x?.goals)) entry.goals = Curriculum.goals([...(entry.goals || []), ...x.goals]);
    if (what === 'topics' && (x?.content || x?.misconceptions)) {
      const { content, misconceptions } = Curriculum.folder({ topic:t, content:x.content, misconceptions:x.misconceptions });
      Object.assign(entry,{content,misconceptions});
    }
    if (!item) out.push(entry);
  }
  if (!out.length) throw new Error('In der Antwort steht keine Liste. Bitte die vollständige Antwort einfügen.');
  return out.slice(0, 60);
}
/** Der Server erzeugt beide Varianten aus denselben aktuellen Formularwerten. */
function curLinked(what, close) {
  if (what === 'subjects' || !canConnectAI() || !kiLinked) return null;
  const chats = AI_CHATS.filter((c) => kiApps.some((a) => c.app.test(a)));
  const ask = chats.length === 1 ? AIS[chats[0].key].ask : '', out = h('p.cur-say', { tabindex: 0 });
  const copy = copyButton(() => out.textContent, 'Auftrag kopieren');
  copy.disabled = true;
  const el = h('div.ai-step.ai-linked', { 'data-tour': 'curload.linked' }, h('h3', icon('plug'), 'Deine KI ist verbunden'),
    h('p', 'Sende den Auftrag an deine KI. Sie legt passende Ordner automatisch an und meldet dir die Quellen.'), out,
    h('div.ai-open', copy, chats.map(c => openAiChat(c, () => copy.disabled ? '' : AIS[c.key].ask + out.textContent.slice(ask.length), close))),
    h('p.muted', 'Kann deine KI in QuizE nichts anlegen, geht es unten mit Kopieren und Einfügen.'));
  return { el, draw(text) {
    copy.disabled = !text;
    out.textContent = text ? ask + text : '…';
    out.scrollTop = 0;
  } };
}
/** Geführt in drei Schritten. cur: bekannte Angaben, have: Titel, die es schon gibt, onTake(Auswahl, Angaben) übernimmt */
function curLoad({ what, cur, have = [], onTake, title = '' }) {
  const L = CUR_LOAD[what], school = Words.kind === 'school';
  modal((close) => {
    let linked = null, prompt = '', turn = 0, timer = null, items = [];
    const params = () => {
      const c = F.get();
      return { was: what, linked: !!linked, staat: c.country, land: c.region, schulart: c.school, klasse: school ? c.grade : undefined,
        zielgruppe: school ? '' : c.grade, fach: c.subject, oberthema: c.topic, sprache: Lang.now, vorhanden: have };
    };
    const refresh = async () => {
      const t = ++turn;
      try {
        const r = await api('/api/ai/curriculum', { body: params() });
        if (t !== turn) return false;
        prompt = r.prompt;
        linked?.draw(r.linked);
        return true;
      } catch (e) { if (t === turn) err.textContent = e.message; return false; }
    };
    const later = () => {
      linked?.draw(); prompt = ''; turn++; out.hidden = true; err.textContent = '';
      clearTimeout(timer); timer = setTimeout(refresh, 250);
    };
    const err = h('div.ai-err', { role: 'alert' }), out = h('textarea.input', { readonly: true, hidden: true, rows: 6, 'aria-label': 'Prompt' });
    const F = curFields(Curriculum.merge(curDefaults(cur), curLast()) || {}, L.fields, later);
    F.el.dataset.tour = 'curload.where';
    linked = curLinked(what, close);
    refresh();
    const copy = h('button.btn.primary', { type: 'button', 'data-tour': 'curload.copy', onclick: async () => {
      const c = F.get();
      if (school) store.set(aiFormKey(), { ...store.get(aiFormKey(), {}), staat: c.country, land: c.region, schulart: c.school });
      if (!prompt) { clearTimeout(timer); if (!await refresh()) return; }
      out.value = prompt;
      try { await navigator.clipboard.writeText(prompt); copy.replaceChildren(icon('check'), ' Kopiert'); setTimeout(() => copy.replaceChildren(icon('clipboard-list'), ' Prompt kopieren'), 2000); } catch { out.hidden = false; out.select(); }
    } }, icon('clipboard-list'), ' Prompt kopieren');
    const answer = h('textarea.input', { rows: 5, placeholder: 'Antwort der KI hier einfügen …', 'aria-label': 'Antwort der KI', 'data-tour': 'curload.answer' });
    const info = h('div.cur-info', { role: 'status' }), box = h('div.cur-pick'), take = h('button.btn.primary', { type: 'button', disabled: true }, 'Übernehmen');
    const count = () => { const n = items.filter((x) => x.on).length; take.disabled = !n; take.textContent = n ? `${L.ok} (${n})` : 'Übernehmen'; };
    const draw = () => {
      const free = items.filter((x) => !x.old), all = free.length && free.every((x) => x.on);
      box.replaceChildren(...(items.length ? [h('button.linklike', { type: 'button', onclick: () => { for (const x of free) x.on = !all; draw(); } }, all ? 'Keine auswählen' : 'Alle auswählen'),
        ...items.map((x) => { const c = h('input', { type: 'checkbox', checked: x.on, disabled: x.old, onchange: () => { x.on = c.checked; count(); } }); return h('label' + (x.old ? '.old' : ''), c, h('span', h('b', x.text), x.old ? h('small.cur-old', ' schon vorhanden') : null, x.note ? h('small', x.note) : null, x.goals?.length ? h('small', x.goals.map(g => g.text).join(' · ')) : null)); })] : []));
      count();
    };
    answer.addEventListener('input', () => {
      items = []; info.textContent = '';
      if (answer.value.trim()) try {
        items = curAnswer(answer.value, what).map((x) => { const old = have.some((y) => Curriculum.same(x.text, y)); return { ...x, old, on: !old }; });
        info.className = 'cur-info ok'; info.textContent = `✓ ${items.length} gefunden. Wähle aus, was du übernehmen möchtest.`;
      } catch (e) { info.className = 'cur-info bad'; info.textContent = e.message; }
      draw();
    });
    take.addEventListener('click', async () => {
      take.disabled = true;
      try {
        const c = F.get();
        const names = { subject: 'Fach', topic: 'Oberthema', grade: school ? 'Jahrgangsstufe' : 'Zielgruppe', country: 'Land', region: c.country === /*@staat*/'Schweiz' ? 'Kanton' : 'Bundesland' };
        const need = school ? [...L.need, 'country'] : what === 'subjects' ? ['grade'] : L.need.filter(k => !['grade','region'].includes(k));
        const miss = need.filter(k => !c[k] && (k !== 'region' || !!aiMeta?.regionen?.[c.country]));
        if (miss.length) throw new Error(`Bitte noch angeben: ${miss.map(k => names[k]).join(', ')}`);
        await onTake(items.filter(x => x.on).map(({ old, on, ...item }) => item), c);
        close();
      } catch (e) { info.className = 'cur-info bad'; info.textContent = e.message; count(); }
    });
    return [h('h2', icon('sparkle'), ' ', title || L.title),
      h('div.ai-steps',
        h('div.ai-step', h('h3', h('i', '1'), 'Wofür?'), F.el, err, linked ? null : [copy, out]), linked?.el,
        h('div.ai-step', { 'data-tour': 'curload.open' }, h('h3', h('i', '2'), 'In deine KI einfügen'), linked ? [copy, out] : null, h('p.muted', school ? 'Die Websuche muss eingeschaltet sein: Die KI sucht im aktuellen Lehrplan.' : 'Die Websuche muss eingeschaltet sein: Die KI sucht in verlässlichen Quellen.'),
          h('div.ai-open', AI_CHATS.map((c) => h('a.btn', { href: c.url, target: '_blank', rel: 'noopener noreferrer' }, c.name + ' ', icon('arrow-up-right'))))),
        h('div.ai-step', h('h3', h('i', '3'), 'Antwort einfügen und auswählen'), answer, info, box, take, h('p.muted', 'Bitte prüfen: Auch eine KI macht Fehler.')))];
  }, { wide: true, x: true, tour: 'curload' });
}

// ===================================================== Dialog „Fach und Kompetenzen“
/** cur: eigene Angaben, up: was der Ordner darüber vorgibt, save(cur) speichert. goals: false = ohne Kompetenzen (Gruppenordner) */
function curDialog({ title, cur, up = null, goals = true, save }) {
  modal((close) => {
    const eff = Curriculum.merge(cur, up) || {}, { goals: own, ...rest } = cur || {};
    let list = (own || []).map((g) => ({ ...g }));
    const F = curFields({ ...curDefaults(eff), goals: undefined }, ['subject', 'grade', 'topic', 'country', 'region', 'school']);
    F.el.dataset.tour = 'cur.fields';
    const err = h('div.error-msg', { role: 'alert' }), box = h('div.cur-goals-edit', { 'data-tour': 'cur.goals' });
    const draw = (focus) => {
      box.replaceChildren(h('b', 'Kompetenzen'), h('p.muted', 'Was sollen am Ende alle können? Fragen lassen sich einer Kompetenz zuordnen, dann zeigt das Fehlerheft, was noch nicht sitzt.'),
        ...list.map((g, i) => {
          const t = h('input.input', { value: g.text, maxlength: Curriculum.GOAL, placeholder: 'z. B. Brüche mit gleichem Nenner addieren', 'aria-label': `Kompetenz ${i + 1}` }), note = h('textarea.input', { rows: 2, maxlength: Curriculum.NOTE, placeholder: 'Erklärung mit Beispiel (freiwillig)', 'aria-label': `Erklärung zu Kompetenz ${i + 1}` });
          note.value = g.note || '';
          t.addEventListener('input', () => { g.text = t.value; }); note.addEventListener('input', () => { g.note = note.value; });
          return h('div.cur-goal-row', h('div', t, note), h('button.btn.icon.ghost', { type: 'button', title: 'Kompetenz entfernen', 'aria-label': `Kompetenz ${i + 1} entfernen`, onclick: () => { list.splice(i, 1); draw(); } }, icon('trash')));
        }),
        h('div.cur-acts', h('button.btn', { type: 'button', disabled: list.length >= Curriculum.MAX_GOALS, onclick: () => { list.push({ text: '' }); draw(true); } }, icon('plus'), ' Kompetenz'),
          h('button.btn', { type: 'button', 'data-tour': 'cur.ai', onclick: () => curLoad({ what: 'goals', cur: F.get(), have: list.map((g) => g.text), onTake: (items) => { list = Curriculum.goals([...list, ...items]); draw(); } }) }, icon('sparkle'), ' Mit KI laden')));
      if (focus) box.querySelectorAll('.cur-goal-row input')[list.length - 1]?.focus();
    };
    if (goals) draw();
    const ok = h('button.btn.primary', { type: 'button', 'data-tour': 'cur.save', onclick: async () => {
      ok.disabled = true;
      // Unverändertes vom Ordner darüber nicht festschreiben: Es soll sich weiter mit ihm ändern
      try { await save(Curriculum.own({ ...F.get(), goals: goals ? list : own }, up, rest)); close(); } catch (e) { err.textContent = e.message; ok.disabled = false; }
    } }, 'Speichern');
    return [h('h2', icon('book'), ' ', goals ? 'Fach und Kompetenzen' : 'Fach und Oberthema'), title ? h('p.muted', title) : null, F.el, goals ? box : null, err,
      h('div.insp-actions', h('button.btn', { type: 'button', onclick: close }, 'Abbrechen'), ok)].filter(Boolean);
  }, { wide: true, x: true, tour: goals ? 'cur' : 'curgroup' });
}

// ===================================================== Leiste im offenen Ordner
/** d: Ordner, eff: Angaben samt Geerbtem, uses(id): Zahl der Präsentationen dazu, on: { edit, topics, goals, make(goals) } */
function curPanel(d, eff, uses, on) {
  if (!eff || !(eff.subject || eff.topic || d.curriculum)) return [];
  const own = d.curriculum?.goals || [], where = curOrt(eff);
  const head = h('div.cur-head', icon('book'), h('div', h('b', curText(eff) || (subjectHidden(eff.subject) ? 'Fach deaktiviert' : 'Ohne Fach')), where ? h('small', where) : null), h('button.btn.small', { type: 'button', onclick: on.edit }, icon('edit'), ' Bearbeiten'));
  const resources = eff.content || eff.misconceptions?.length ? h('details.cur-goals',
    h('summary', 'Inhalte und Fehlvorstellungen'), eff.content ? h('p', eff.content) : null,
    h('ul', (eff.misconceptions || []).map(x => h('li', h('div', h('b',x.text), h('p',x.source)))))) : null;
  const step = (text, label, fn, tour) => h('div.cur-step', h('span', text), h('button.btn' + (d.kids ? '' : '.primary'), { type: 'button', 'data-tour': tour, onclick: fn }, icon('sparkle'), ' ', label));
  if (!eff.topic && !own.length) return [h('section.cur-panel', { 'data-tour': 'dash.cur' }, head, eff.subject ? step(Words.kind === 'school' ? 'Hol dir die Oberthemen aus dem Lehrplan. Jedes wird ein eigener Ordner, du wählst aus.' : 'Hol dir passende Oberthemen. Jedes wird ein eigener Ordner, du wählst aus.', 'Oberthemen laden', on.topics, 'dash.curload') : null)];
  if (!own.length) return [h('section.cur-panel', { 'data-tour': 'dash.cur' }, head, resources, d.curriculum?.topic || !eff.goals ? step('Welche Kompetenzen gehören zu diesem Oberthema?', 'Kompetenzen laden', on.goals, 'dash.curload') : null)];
  const open = store.get('ms:cur:goals', true);
  return [h('section.cur-panel', { 'data-tour': 'dash.cur' }, head, resources,
    h('details.cur-goals', { open, ontoggle: (e) => store.set('ms:cur:goals', e.currentTarget.open) }, h('summary', `Kompetenzen (${own.length})`),
      h('ul', own.map((g) => { const n = uses(g.id); return h('li', h('div', h('b', g.text), g.note ? h('p', g.note) : null, n ? h('small', nOf(n, 'Präsentation', 'Präsentationen')) : null),
        h('button.btn.small', { type: 'button', title: 'Quiz oder Präsentation zu dieser Kompetenz erstellen', 'aria-label': `Material zu „${g.text}“ erstellen`, onclick: () => on.make([g]) }, icon('sparkle'), ' Erstellen')); })),
      h('div.cur-acts', h('button.btn.primary', { type: 'button', 'data-tour': 'dash.curmake', onclick: () => on.make(own) }, icon('sparkle'), ' Quiz oder Präsentation zu allen'), h('button.btn', { type: 'button', onclick: on.goals }, icon('plus'), ' Weitere laden'))))];
}

// ===================================================== Editor und KI
/** Angaben und Kompetenzen einer KI-Antwort in die Präsentation aufnehmen, die Fragen zeigen danach auf deren Kennungen */
function curJoin(cur, more, items) {
  const have = cur?.goals || [], add = Array.isArray(more?.goals) ? more.goals : [];
  const { goals: _, ...rest } = more || {};
  const out = Curriculum.clean({ ...rest, ...cur, goals: [...have, ...add] });
  Curriculum.link(out, items.filter((x) => x && typeof x === 'object'), { goals: add });
  return out;
}
/** Feld „Kompetenz“ im Abschnitt Didaktik einer Frage */
function curGoalField(survey, q, save, redraw) {
  const goals = survey.curriculum?.goals || [], edit = () => curDialog({ title: plain(survey.title), cur: survey.curriculum, save: (c) => { survey.curriculum = c; Curriculum.link(c, [q]); redraw(); } });
  if (!goals.length) return h('div.field', h('span', 'Kompetenz'), h('button.btn', { type: 'button', onclick: edit }, icon('plus'), ' Kompetenzen eintragen'));
  const el = h('select.input', { 'aria-label': 'Kompetenz' }, h('option', { value: '' }, 'Keine Angabe'), goals.map((g) => h('option', { value: g.id, selected: g.id === q.goal }, g.text)), h('option', { value: '+' }, 'Kompetenzen bearbeiten …'));
  el.addEventListener('change', () => { if (el.value === '+') { el.value = q.goal || ''; return edit(); } if (el.value) q.goal = el.value; else delete q.goal; save(); });
  return h('label.field', h('span', 'Kompetenz'), el);
}
/** Zusatz für den Beispielsatz an die verbundene KI (chatExample): Fach, Jahrgang, Land und gewählte Kompetenzen */
function curAsk(c, folderId) {
  if (!c || !(c.subject || c.grade || c.topic || c.goals?.length)) return '';
  const place = [curText(c), c.country, c.region, c.school].filter(Boolean).join(' · ');
  return [place, folderId ? 'Prüfe diesen Ordner mit list_folders (folderId): ' + folderId : '', 'Nutze passende Ordnerangaben und melde mir den Ablageort', c.goals?.length ? tx('Kompetenzen: ') + c.goals.map((g) => g.text).join('; ') : ''].filter(Boolean).join('. ');
}
