/* QuizE – Tabellen-Spiel (Lehrkraft): starten, Live-Tabellen für den Beamer, Auswertung je Spieler/in */
'use strict';

const lgColor = (lv) => (lv >= 0 ? LEVEL_COLORS[lv] : 'var(--brand)');
/** Farben einer Stufe: --lc wie in der Übersicht, --lf = kräftige Fläche (Tabellenkopf), --lt = lesbare Schrift darauf */
const LG_FILL = ['#2f6fe4', '#17934a', '#f7c81e', '#dc3030'];
/** Landschaft je Stufe wie auf den Lernlandkarten (league-map.js), ohne Stufen das Dorf */
const LG_LAND = ['dorf', 'wald', 'wueste', 'dschungel'];
const lgVars = (lv) => (lv >= 0 ? { '--lc': LEVEL_COLORS[lv], '--lf': LG_FILL[lv], '--lt': lv === 2 ? '#2a1e00' : '#fff' } : { '--lc': 'var(--brand)' });
const lgName = (lv) => (lv >= 0 ? LEVEL_LABELS[lv] : 'Wertung');
const LG_DUR = [[45, '45 Min.'], [90, '90 Min.'], [1440, '1 Tag'], [4320, '3 Tage'], [10080, '1 Woche']];
const LG_UNITS = [[1, 'Minuten'], [60, 'Stunden'], [1440, 'Tage']];
const lgN = (n) => Number(n || 0).toLocaleString('de-DE'); // Punkte mit Tausenderpunkt

/**
 * Design des Tabellen-Spiels wählen: Farbe + Folien-Design; die Vorschau zeigt eine kleine Tabelle im jeweiligen Design.
 * Gilt für Beamer, Stufenwahl auf den Handys und alle Quizze des Spiels.
 */
function lgStylePicker(cur, onChange) {
  const box = h('div.lg-style');
  const prev = (d) => {
    const el = h('div.lg-prev.lg-skin', h('div.lg-prev-t', h('div.lg-prev-h', h('i'), h('b')), [3, 2, 1].map((w, i) => h('div.lg-prev-r.r' + (i + 1), h('i.r' + (i + 1)), h('span', { style: { width: w * 22 + '%' } }), h('b')))));
    applyAccent(el, cur.theme, d || null);
    return el;
  };
  const pick = (k) => { cur.design = k || null; onChange(cur); draw(); };
  function draw() {
    box.replaceChildren(
      h('div.theme-dots', THEME_LIST.map(([k, label, a, b]) => h('button.theme-dot' + (cur.theme === k ? '.on' : ''), {
        type: 'button', title: label, 'aria-label': label, 'aria-pressed': String(cur.theme === k), style: { '--a': a, '--b': b },
        onclick: () => { cur.theme = k; onChange(cur); draw(); },
      }))),
      h('div.lg-designs', [['', 'Standard', 'Hell/Dunkel wie eingestellt']].concat(DESIGN_LIST).map(([k, label, sub]) => { const on = (designKey(cur.design) || '') === k; return h('button.lg-design' + (on ? '.on' : ''), {
        type: 'button', title: sub, 'aria-pressed': String(on), onclick: () => pick(on ? cur.design : freshDesign(k)),
      }, prev(on ? cur.design : freshDesign(k)), h('b', label)); })), ...[groundPick(cur.design, pick)].filter(Boolean));
  }
  draw();
  return box;
}

/** Schalter „Lernlandkarten“: nur mit dem Feature-Paket wählbar, sonst steht darunter, wo es das gibt */
function mapsRow(cur, onChange) {
  const on = LearnMaps.on, sw = switchEl(on && cur, onChange);
  sw.querySelector('input').disabled = !on;
  return h('div.sd-opts.lg-maps', h('label.toggle-row.sd-opt' + (on ? '' : '.off'), { 'data-tour': 'lg.maps' },
    h('span.sd-opt-t', h('span.sd-opt-ic', icon('map')), h('span', 'Lernlandkarten', h('small', on ? 'Quizze als Orte auf einer Karte, Tabellen mit Landschaft' : MAPS_MISSING))), sw));
}

/** Schalter „Fehlerheft“ im Ablauf */
function errorsRow(cur, onChange) {
  return h('label.toggle-row.sd-opt', { 'data-tour': 'lg.errors', title: 'Ist der Schalter aus, wird dazu nichts erhoben.' },
    h('span.sd-opt-t', h('span.sd-opt-ic', icon('clipboard-list')), h('span', 'Fehlerheft', h('small', 'merkt sich falsch beantwortete Fragen, bis sie richtig sind'))), switchEl(cur, onChange));
}

/** Schalter „Einlass bei Andrang“ im Ablauf */
function gateRow(cur, onChange) {
  return h('label.toggle-row.sd-opt', { 'data-tour': 'lg.gate', title: 'Schützt vor Störungen: Treten in kurzer Zeit sehr viele bei, warten Neue, bis du sie einlässt. Eine normale Gruppe merkt davon nichts. Ausgeschaltet kommen immer alle sofort hinein.' },
    h('span.sd-opt-t', h('span.sd-opt-ic', icon('people')), h('span', 'Einlass bei Andrang', h('small', 'Nur wenn ungewöhnlich viele auf einmal kommen'))), switchEl(cur, onChange));
}

/** Schalter „Im Vollbild starten“ im Ablauf */
function fullRow(cur, onChange) {
  return h('label.toggle-row.sd-opt', { 'data-tour': 'lg.full', title: 'Die Teilnehmenden kommen beim Beitreten ins Vollbild. Alle können es jederzeit selbst verlassen und wieder starten. Manche Geräte, zum Beispiel iPhones, erlauben es im Browser nicht.' },
    h('span.sd-opt-t', h('span.sd-opt-ic', icon('fullscreen')), h('span', 'Im Vollbild starten', h('small', 'Bei dir und auf den Geräten'))), switchEl(cur, onChange));
}

/** verbleibende Zeit: unter einem Tag als Uhr (1:05:09), sonst „2 Tage 4 Std.“ */
function lgLeft(ms) {
  ms = Math.max(0, ms);
  const s = Math.floor(ms / 1000);
  if (s >= 86400) { const d = Math.floor(s / 86400), hr = Math.floor((s % 86400) / 3600); return `${d} ${d === 1 ? 'Tag' : 'Tage'}${hr ? ` ${hr} Std.` : ''}`; }
  const hh = Math.floor(s / 3600), mm = Math.floor((s % 3600) / 60), ss = s % 60;
  return (hh ? hh + ':' + String(mm).padStart(2, '0') : String(mm)) + ':' + String(ss).padStart(2, '0');
}
const lgWhen = (t) => new Date(t).toLocaleString('de-DE', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
const lgDur = (min) => (min % 1440 === 0 ? `${min / 1440} ${min === 1440 ? 'Tag' : 'Tage'}` : min % 60 === 0 ? `${min / 60} Std.` : `${min} Min.`);

// ===================================================== Starten (im Ordner)
/**
 * Tabellen-Spiel starten in drei Schritten (Design wie „Sitzung starten“):
 * 1. Quizze – Name, Quizze des Ordners, Tabellen (Stufen)
 * 2. Ablauf – Dauer (Minuten bis Tage), Antworten mischen
 * 3. Design – Farbe + Folien-Design
 * Das erste gewählte Quiz entscheidet die Art:
 *  - mit Stufen → je Stufe eine Tabelle (Stufen abwählbar); Quizze ohne Stufen sind dann gesperrt
 *  - ohne Stufen → eine gemeinsame Tabelle; Quizze mit Stufen gehen auch, dafür wird je Quiz eine Stufe gewählt (je Präsentation gemerkt)
 * Die letzte Wahl (Dauer, Mischen, Design) wird gemerkt – „Sofort starten“ übernimmt sie direkt nach Schritt 1.
 * surveys = Einträge aus /api/surveys (nur Quizze), dirTitle = Name des Ordners
 */
function leagueDialog({ dir, dirTitle, surveys }) {
  const prefs = store.get('ms:lgPrefs', {});
  const known = prefs.minutes != null; // schon einmal gestartet → „Sofort starten“ anbieten
  const sel = new Set(); // in Auswahl-Reihenfolge
  const lvOff = new Set();
  const pick = {}; // eine Tabelle: gewählte Stufe je Quiz mit Stufen
  let mode = null; // 'lv' = je Stufe eine Tabelle, 'plain' = eine Tabelle; entscheidet das erste gewählte Quiz
  let minutes = Number(prefs.minutes) || 90;
  const style = { theme: prefs.theme || null, design: prefs.design || null }; // null = wie das erste gewählte Quiz
  let styleTouched = !!prefs.theme;
  let maps = prefs.maps !== false; // Lernlandkarten (Standard: an, wenn das Feature-Paket da ist)
  let mix = prefs.mix !== false; // Antworten mischen (Standard: an)
  let errors = prefs.errors === true; // Fehlerheft (Standard: aus, dann wird nichts erhoben)
  let full = prefs.full === true;
  let gate = prefs.gate !== false; // Einlass bei Andrang (Standard: an)
  const withErrors = () => errors && !user?.errorsOff; // von der Organisation abgeschaltet: Die gemerkte Wahl bleibt, gilt aber nicht
  let lang = Lang.list.includes(prefs.lang) ? prefs.lang : '';
  const langBtn = langChoice(lang, (l) => { lang = l; }, 'lg.lang');
  let step = 1;
  const hasLv = (s) => Array.isArray(s.levels);
  const lvQs = (s, l) => (Array.isArray(s.levelQs) ? s.levelQs[l] : s.levels[l]) || 0;
  const lvAvail = (s) => [0, 1, 2, 3].filter((l) => lvQs(s, l));
  const chosen = () => [...sel].map((id) => surveys.find((s) => s.id === id)).filter(Boolean);
  const allowed = (s) => mode !== 'lv' || hasLv(s);
  const used = () => [0, 1, 2, 3].filter((l) => chosen().some((s) => hasLv(s) && lvQs(s, l)));
  const tiers = () => (mode === 'plain' ? [-1] : used().filter((l) => !lvOff.has(l)));
  const noPick = () => (mode === 'plain' ? chosen().find((s) => hasLv(s) && pick[s.id] == null) : null);
  const ready = () => sel.size > 0 && tiers().length > 0 && !noPick();
  const why = () => { const np = noPick(); return !sel.size ? 'Bitte mindestens ein Quiz auswählen' : !tiers().length ? 'Bitte mindestens eine Stufe wählen' : np ? `Bitte für „${plain(np.title) || 'Ohne Titel'}“ eine Stufe wählen` : ''; };
  const autoStyle = () => { if (styleTouched) return; const f = chosen()[0]; if (f) { style.theme = f.theme || 'violett'; style.design = f.design || null; } };
  /** Quiz an-/abwählen; das erste gewählte legt die Art fest, ohne Auswahl ist sie wieder offen */
  function toggle(s, on) {
    if (on) {
      if (!sel.size) mode = hasLv(s) ? 'lv' : 'plain';
      if (!allowed(s)) return;
      sel.add(s.id);
      if (mode === 'plain' && hasLv(s) && pick[s.id] == null) {
        const av = lvAvail(s), last = store.get('ms:lvl:' + s.id, null);
        pick[s.id] = av.includes(last) ? last : av.length === 1 ? av[0] : null; // sonst muss die Lehrkraft wählen
      }
    } else sel.delete(s.id);
    if (!sel.size) { mode = null; lvOff.clear(); }
  }

  // optionaler Name (z. B. „Klasse 5e“); leer = Name des Ordners bzw. „Tabellen-Spiel“
  const fallbackTitle = dir && dirTitle ? dirTitle : 'Tabellen-Spiel';
  const titleIn = h('input.input.sd-name-in', { maxlength: 60, placeholder: fallbackTitle, 'aria-label': 'Name (optional)', autocomplete: 'off',
    onkeydown: (e) => { if (e.key === 'Enter') { e.preventDefault(); const p = foot.querySelector('.btn.primary'); if (p && !p.disabled) p.click(); } } });
  const nameBox = h('label.sd-name', { 'data-tour': 'lg.name' }, h('span.sd-name-l', h('span', icon('tag'), ' Name'), h('small', 'optional – z. B. „‹Kurs A›“, damit du die Auswertung später zuordnen kannst')), titleIn);
  const list = h('div.lg-pick', { 'data-tour': 'lg.list' });
  const lvBox = h('div.lg-lv-box', { 'data-tour': 'lg.tables' });
  const segBox = h('div');
  const endTxt = h('p.lg-ends');
  const numIn = h('input.input.lg-num', { type: 'number', min: 1, max: 999, 'aria-label': 'Dauer', placeholder: 'Zahl' });
  const unitSel = h('select.input.lg-unit', { 'aria-label': 'Einheit' }, LG_UNITS.map(([f, l]) => h('option', { value: f }, l)));
  const fromCustom = () => { if (!numIn.value) return; const n = Math.max(1, Number(numIn.value) || 0); minutes = Math.min(43200, Math.max(5, n * Number(unitSel.value))); drawDur(); };
  numIn.addEventListener('input', fromCustom);
  unitSel.addEventListener('change', fromCustom);
  const head = h('div.sd-head');
  const body = h('div.sd-body');
  const foot = h('div.sd-foot');

  /** Schritt 1: Quizliste und Stufen-Chips (ohne den Schritt neu aufzubauen – Scrollstand bleibt) */
  function drawPick() {
    list.replaceChildren(...surveys.map((s) => {
      const off = !allowed(s);
      const on = sel.has(s.id);
      const lvPick = on && mode === 'plain' && hasLv(s); // eine Tabelle: welche Stufe dieses Quizzes?
      return h('div.lg-pick-row' + (on ? '.on' : '') + (off ? '.off' : '') + (lvPick && pick[s.id] == null ? '.need' : ''), { title: off ? 'Je Stufe eine Tabelle: hier gehen nur Quizze mit Schwierigkeitsstufen' : '' },
        h('label.lg-pick-main',
          h('input', { type: 'checkbox', checked: on, disabled: off, onchange: (e) => { toggle(s, e.target.checked); drawPick(); } }),
          h('span.lg-pick-t', h('b', plain(s.title) || 'Ohne Titel'), h('small', lvDots(s.levels), contentLabel(s))),
          hasLv(s) ? null : h('span.lg-pick-tag', 'ohne Stufen')),
        lvPick ? h('div.lg-pick-lv', { role: 'group', 'aria-label': `Stufe für „${plain(s.title) || 'Ohne Titel'}“` },
          h('span.lg-pick-lv-l', pick[s.id] == null ? [icon('pointer'), ' Welche Stufe?'] : 'Stufe:'),
          [0, 1, 2, 3].map((l) => h('button.lg-lv-chip.small' + (pick[s.id] === l ? '.on' : ''), {
            type: 'button', style: { '--lc': LEVEL_COLORS[l] }, 'aria-pressed': String(pick[s.id] === l), disabled: !lvQs(s, l),
            title: lvQs(s, l) ? `Stufe „${LEVEL_LABELS[l]}“ trainieren` : 'Diese Stufe hat keine Quizfragen',
            onclick: () => { pick[s.id] = l; drawPick(); },
          }, lvSig(l), ' ', LEVEL_LABELS[l]))) : null);
    }));
    if (mode === 'lv') {
      lvBox.replaceChildren(h('h3', /*@title*/'Tabellen'), h('div.lg-lv-chips', used().map((l) => h('button.lg-lv-chip' + (lvOff.has(l) ? '' : '.on'), {
        type: 'button', style: { '--lc': LEVEL_COLORS[l] }, 'aria-pressed': String(!lvOff.has(l)),
        onclick: () => { if (lvOff.has(l)) lvOff.delete(l); else lvOff.add(l); drawPick(); },
      }, lvSig(l), ' ', LEVEL_LABELS[l]))), h('p.muted.lg-hint', 'Je Stufe eine Tabelle. Abgewählte Stufen werden nicht trainiert. Quizze ohne Stufen gehen hier nicht.'));
    } else lvBox.replaceChildren(h('p.muted.lg-hint', mode === 'plain'
      ? [icon('clipboard-list'), ' Eine gemeinsame Tabelle. Bei Quizzen mit Stufen wählst du, welche Stufe trainiert wird.']
      : [icon('pointer'), ' Das erste gewählte Quiz entscheidet: mit Stufen → je Stufe eine Tabelle, ohne Stufen → eine gemeinsame Tabelle.']));
    drawHead();
    drawFoot();
  }
  /** Schritt 2: Dauer-Knöpfe + Endzeit (das eigene Zahlenfeld bleibt stehen, damit der Fokus nicht verloren geht) */
  function drawDur() {
    segBox.replaceChildren(h('div.seg', LG_DUR.map(([m, l]) => h('button' + (m === minutes && !numIn.value ? '.on' : ''), { type: 'button', onclick: () => { minutes = m; numIn.value = ''; drawDur(); } }, l))));
    endTxt.textContent = `Läuft ${lgDur(minutes)} – bis ${lgWhen(Date.now() + minutes * 60e3)}. Verlängern geht jederzeit.`;
  }
  function drawHead() {
    head.replaceChildren(
      h('div.sd-title', h('h2', icon('trophy'), ' Tabellen-Spiel starten'), h('p.sd-sub', `Quizze in „${dirTitle}“`)),
      h('div.sd-steps', { role: 'tablist' }, [[1, /*@step*/'Quizze', 'lg.s1'], [2, 'Ablauf', 'lg.s2'], [3, 'Design', 'lg.s3']].map(([n, label, tour]) =>
        h('button.sd-step' + (step === n ? '.on' : '') + (step > n ? '.done' : ''), { type: 'button', role: 'tab', 'data-tour': tour, 'aria-selected': String(step === n), disabled: n > 1 && !ready(), title: n > 1 && !ready() ? why() : '', onclick: () => go2(n) },
          h('span.sd-num', step > n ? icon('check') : String(n)), h('span', label)))),
      ...(langBtn ? [langBtn] : []),
      tourBtn('league'),
      h('button.btn.icon.ghost.sd-x', { type: 'button', title: 'Schließen', 'aria-label': 'Schließen', onclick: () => close() }, icon('close')));
  }
  function drawFoot() {
    const next = h('button.btn.primary', { type: 'button', onclick: () => go2(step + 1), disabled: !ready(), title: why() }, 'Weiter ', icon('arrowRight'));
    if (step === 1) {
      foot.replaceChildren(
        known ? h('button.btn', { 'data-tour': 'lg.quick', type: 'button', onclick: () => start(), disabled: !ready(), title: why() || `Mit der letzten Wahl starten: ${lgDur(minutes)}${mix ? ', Antworten gemischt' : ''}${withErrors() ? ', mit Fehlerheft' : ''}` }, playIcon(), ' Sofort starten') : h('span'),
        h('div.sd-foot-r', next));
    } else {
      foot.replaceChildren(
        h('button.btn', { type: 'button', onclick: () => go2(step - 1) }, icon('arrowLeft'), ' Zurück'),
        h('div.sd-foot-r', step === 2 ? next : h('button.btn.primary', { 'data-tour': 'lg.go', type: 'button', onclick: () => start(), disabled: !ready() }, playIcon(), ' Starten')));
    }
  }
  /** Zusammenfassung der vorigen Schritte – Klick springt zurück */
  function summary() {
    const n = sel.size, t = tiers(), nm = titleIn.value.trim();
    const dot = () => h('span.sd-dot', '·');
    return h('button.sd-sum', { type: 'button', onclick: () => go2(1), title: 'Quizze ändern' },
      nm ? [icon('tag'), nm, dot()] : null,
      icon('library'), ` ${n} ${n === 1 ? 'Quiz' : 'Quizze'}`, dot(),
      t[0] === -1 ? '1 Tabelle' : [t.map((l) => lvSig(l)), ` ${t.length} ${t.length === 1 ? 'Tabelle' : 'Tabellen'}`],
      step === 3 ? [dot(), icon('timer'), lgDur(minutes), mix ? [dot(), icon('shuffle')] : null, withErrors() ? [dot(), icon('clipboard-list')] : null] : null,
      h('span.sd-edit', 'ändern'));
  }
  function go2(n) {
    if (n > 1 && !ready()) { toast(why(), 'error'); n = 1; }
    step = Math.max(1, Math.min(3, n));
    if (step === 1) {
      body.replaceChildren(
        nameBox,
        h('p.muted.lg-intro', { 'data-tour': 'lg.rules' }, 'Alle trainieren im eigenen Tempo: Stufe wählen, Quiz wählen, beliebig oft trainieren – je Quiz zählt das beste Ergebnis. Wer in einer höheren Stufe ein Quiz startet, steigt sofort in deren Tabelle auf. Punkte aus leichteren Stufen zählen dort mit, je Stufe Abstand halb so viel (50 %, 25 %, 12,5 %).'),
        h('div.row-between.lg-pick-head', h('h3', 'Quizze'), h('button.btn.ghost.small', { type: 'button', onclick: () => {
          // ohne Auswahl: die häufigere Art; je Stufe eine Tabelle: alle mit Stufen; eine Tabelle: alle
          const k = mode || (lvFirst ? 'lv' : 'plain');
          const pool = surveys.filter((s) => (k === 'plain' && mode) || (k === 'lv') === hasLv(s));
          if (pool.every((s) => sel.has(s.id))) [...sel].forEach((id) => toggle({ id }, false)); else pool.forEach((s) => toggle(s, true));
          drawPick();
        } }, 'Alle / keine')),
        list, lvBox);
      drawPick();
    } else if (step === 2) {
      drawDur();
      body.replaceChildren(
        summary(),
        h('h3', 'Dauer'),
        h('div.lg-dur', { 'data-tour': 'lg.dur' }, segBox, h('div.lg-custom', h('span.muted', 'oder'), numIn, unitSel)),
        endTxt,
        h('h3', 'Optionen'),
        h('div.sd-opts', h('label.toggle-row.sd-opt', { 'data-tour': 'lg.mix', title: 'Die Antworten der Quizfragen stehen bei jedem Durchlauf an anderer Stelle – so merkt man sich beim Wiederholen keine Farben-Reihenfolge.' },
          h('span.sd-opt-t', h('span.sd-opt-ic', icon('shuffle')), h('span', 'Antworten mischen', h('small', 'bei jedem Durchlauf neu'))),
          switchEl(mix, (v) => { mix = v; })), user?.errorsOff ? null : errorsRow(errors, (v) => { errors = v; }), gateRow(gate, (v) => { gate = v; }), fullRow(full, (v) => { full = v; })));
      drawHead(); drawFoot();
    } else {
      autoStyle();
      body.replaceChildren(
        summary(),
        h('h3', 'Farbe und Design'),
        h('p.muted.lg-hint.lg-hint-top', 'Gilt für die Tabellen am Beamer, die Stufenwahl auf den Handys und alle Quizze dieses Spiels.'),
        mapsRow(maps, (v) => { maps = v; }),
        tourMark('lg.style', lgStylePicker({ theme: style.theme || 'violett', design: style.design }, (c) => { styleTouched = true; Object.assign(style, c); })),
        h('p.keep-warn', icon('warning'), h('span', keepDays() ? `Nach dem Ende bleiben die Ergebnisse nur ${keepSpan()} gespeichert, dann werden sie endgültig gelöscht.` : 'Die Ergebnisse werden nicht gespeichert. Nach dem Ende sieht sie nur, wer das Spiel dann offen hat.')));
      drawHead(); drawFoot();
    }
    body.classList.remove('sd-in'); void body.offsetWidth; body.classList.add('sd-in');
    const p = foot.querySelector('.btn.primary');
    if (p && box.isConnected && step > 1) p.focus({ preventScroll: true });
  }
  async function start() {
    if (!ready()) { toast(why(), 'error'); return; }
    if (full) Full.set(true); // gleich hier: Browser erlauben es nur direkt nach dem Klick
    autoStyle();
    foot.querySelectorAll('.btn').forEach((b) => { b.disabled = true; });
    try {
      const picks = {};
      for (const s of chosen()) if (hasLv(s) && mode === 'plain') { picks[s.id] = pick[s.id]; store.set('ms:lvl:' + s.id, pick[s.id]); } // Stufe je Präsentation merken (wie beim Sitzungsstart)
      store.set('ms:lgPrefs', { minutes, mix, errors, gate, full, maps, lang, ...(styleTouched ? { theme: style.theme, design: style.design } : {}) });
      const r = await api('/api/leagues', { body: { surveyIds: [...sel], ...(mode === 'lv' ? { levels: tiers() } : { single: true, pick: picks }), minutes, title: titleIn.value.trim() || fallbackTitle, dir, theme: style.theme || 'violett', design: style.design || '', ...(lang ? { lang } : {}), ...(mix ? {} : { shuffle: false }), ...(gate ? {} : { gate: false }), ...(full ? { full: true } : {}), maps: maps && LearnMaps.on, ...(withErrors() ? { errors: true } : {}) } });
      close();
      go('#/league/' + r.code);
    } catch (e) { if (full) Full.set(false); toast(e.message, 'error'); drawFoot(); }
  }
  // vorauswählen: alle Quizze der häufigeren Art (mit bzw. ohne Stufen) – damit steht auch die Art fest
  const nLv = surveys.filter(hasLv).length;
  const lvFirst = nLv >= surveys.length - nLv;
  for (const s of surveys) if (hasLv(s) === lvFirst) toggle(s, true);
  const box = h('div.sd.lg-dlg', head, body, foot);
  go2(1);
  const close = modal(() => [box], { wide: true });
}

// ===================================================== Live-Tabellen (Beamer) und Auswertung
async function leagueHost(code) {
  let joinUrl = joinLink(code), joinK = '';
  let st = null;
  let mode = store.get('ms:lgView', 'tables'); // tables | report
  const rSeen = new Map(), rMove = new Map(); // Auswertung: zuletzt gezeigte Werte und laufende Bewegungen je Feld
  let rSig = '', rTick = 0;
  const qr = qrSvg(joinUrl, { ecc: 'M', margin: 1 });
  const join = h('button.lg-join', { 'data-tour': 'lp.join', type: 'button', title: 'QR-Code groß zeigen', onclick: () => bigQr() }, qr, h('span', h('small', QZ.host), h('b', formatCode(code))));
  const titleEl = h('div.lg-title');
  const clock = h('span.lg-clock.lg-badge', { 'data-tour': 'lp.clock' });
  const people = h('button.lg-people.lg-badge', { 'data-tour': 'lp.people', type: 'button', title: 'Teilnehmende (P)', 'aria-expanded': 'false', onclick: () => drawer('people') });
  const viewBtn = h('button.btn.lg-view-btn', { 'data-tour': 'lp.report', type: 'button', onclick: () => setMode(mode === 'tables' ? 'report' : 'tables') });
  const moreBtn = h('button.btn.icon.lg-more', { 'data-tour': 'lp.more', type: 'button', title: 'Mehr', 'aria-label': 'Weitere Aktionen', 'aria-haspopup': 'menu', onclick: () => menuAt(moreBtn, menu()) }, icon('ellipsis'));
  const explain = () => { if (mode === 'report') setMode('tables'); moreBtn.focus({ preventScroll: true }); startTour('leagueplay'); }; // die Regeln stehen an den Tabellen; das Fenster kommt aus dem ⋯-Knopf
  const back = h('a.btn.icon.ghost.lg-back', { href: homeHash(), title: 'Zur Übersicht', 'aria-label': 'Zur Übersicht' }, icon('prev'));
  const tablesEl = h('div.lg-tables', { 'data-tour': 'lp.tables' });
  const reportEl = h('div.lg-report', { hidden: true });
  const snack = h('div.lg-snack', { 'aria-live': 'polite' });
  const resBtn = h('button.btn.lg-res-btn', { type: 'button', title: 'Ereignisse (E)', 'aria-label': 'Ereignisse', 'aria-expanded': 'false', onclick: () => drawer('results') }, icon('list'), h('span', ' Ereignisse'));
  const banners = h('div.lg-banners');
  const keepText = h('span'), keepBar = h('div.keep-warn.lg-gone', { role: 'status', hidden: true }, icon('warning'), keepText, h('button.btn.small', { type: 'button', onclick: () => exportXlsx(), title: 'Auswertung als Excel-Tabelle (.xlsx)' }, icon('download'), h('span', 'Excel')));
  const root = h('div.lg-host.lg-skin', h('header.lg-top', h('div.lg-top-l', back, join), titleEl, clock, keepBar), tablesEl, reportEl,
    // unten wie in der normalen Sitzung: Aktionen in der Leiste, Teilnehmende ganz rechts; neue Ergebnisse kurz in der Mitte
    h('footer.lg-foot', h('div.lg-foot-l', viewBtn, resBtn), snack, h('div.lg-foot-r', Full.btn('.btn.icon.p-full', ' (F)') || '', moreBtn, people)), banners);
  view(root);
  document.documentElement.dataset.theme = store.get('ms:ptheme', 'light');
  document.body.style.overflow = 'hidden';

  function bigQr() {
    qrDialog(root, joinUrl, QZ.host, code);
  }
  /** Schlüssel für den QR-Code kommt mit dem ersten Stand */
  function setJoinKey(k) {
    if (!k || k === joinK) return;
    joinK = k; joinUrl = joinLink(code, k);
    join.querySelector('svg').replaceWith(qrSvg(joinUrl, { ecc: 'M', margin: 1 }));
  }
  const waiting = waitChip((...a) => ctl(...a).catch(() => {}));
  const ctl = (action, extra = {}) => api(`/api/leagues/${code}/control`, { body: { action, ...extra } }).catch((e) => { toast(e.message, 'error'); throw e; });
  function menu() {
    const ended = st && st.phase === 'ended', gone = !!st?.gone; // gone: Der Server hat das Spiel nicht mehr
    return [
      ['?', 'So läuft das Tabellen-Spiel', explain], null,
      ...(gone ? [] : [[icon('timer'), ended ? 'Weiter trainieren …' : 'Zeit ändern …', timeDialog], [icon('palette'), 'Design ändern …', styleDialog]]),
      ...(st && st.errors ? [[icon('clipboard-list'), 'Fehlerheft ansehen', () => { rView = 'errors'; setMode('report'); }], ...(gone ? [] : [[icon('close'), 'Fehlerheft ausschalten …', async () => { if (await confirmBox('Fehlerheft ausschalten? Alle gesammelten Fehler werden sofort gelöscht, auch auf den Geräten der Teilnehmenden.', 'Ausschalten')) { await ctl('errors', { on: false }); toast('Fehlerheft ausgeschaltet und gelöscht', 'ok'); } }]])]
        : st && !ended && !st.errorsOff ? [[icon('clipboard-list'), 'Fehlerheft einschalten', async () => { await ctl('errors', { on: true }); toast('Fehlerheft ist an. Es zählt, was ab jetzt beantwortet wird.', 'ok'); }]] : []),
      ...(gone ? [] : [[icon('qr'), 'QR-Code groß', bigQr]]),
      ...(Full.can() && innerWidth <= 700 ? [[icon(Full.on() ? 'fullscreen-exit' : 'fullscreen'), Full.on() ? 'Vollbild verlassen' : 'Vollbild starten', Full.toggle]] : []), // sonst eigener Knopf daneben
      ...(st && st.design ? [] : [[icon('sun-moon'), 'Hell / Dunkel', () => { const t = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark'; document.documentElement.dataset.theme = t; store.set('ms:ptheme', t); }]]),
      ...(gone ? [] : [null,
      ended ? [icon('trash'), 'Auswertung jetzt löschen', async () => { if (await confirmBox('Tabellen und Auswertung jetzt endgültig löschen? Auch die Mitspielenden sehen ihr Ergebnis dann nicht mehr.')) { await ctl('delete'); go(homeHash()); } }, true]
        : ['■', 'Beenden', async () => { if (await confirmBox((st?.keepDays ?? 2) ? `Tabellen-Spiel jetzt beenden? Angefangene Quizze zählen dann nicht mehr. Die Auswertung bleibt nur ${keepSpan(st?.keepDays ?? 2)}.` : 'Tabellen-Spiel jetzt beenden? Angefangene Quizze zählen dann nicht mehr. Die Auswertung wird nicht gespeichert. Du siehst sie, bis du diese Ansicht verlässt.', 'Beenden')) ctl('end'); }, true]]),
    ];
  }
  function timeDialog() {
    const ended = st.phase === 'ended';
    const opts = ended ? [[15, '15 Min.'], [45, '45 Min.'], [90, '90 Min.'], [1440, '1 Tag'], [10080, '1 Woche']]
      : [[-15, '− 15 Min.'], [15, '+ 15 Min.'], [30, '+ 30 Min.'], [60, '+ 1 Std.'], [1440, '+ 1 Tag'], [10080, '+ 1 Woche']];
    modal((close) => [
      h('h2', ended ? [icon('play'), ' Weiter trainieren'] : [icon('timer'), ' Zeit ändern']),
      h('p.muted', ended ? 'Das Spiel geht mit allen Ergebnissen weiter – für:' : `Endet jetzt ${lgWhen(st.endsAt)}.`),
      h('div.lg-time-btns', opts.map(([m, l]) => h('button.btn' + (m > 0 ? '' : '.ghost'), { type: 'button', onclick: async () => { await ctl('extend', { minutes: m }); close(); toast(ended ? 'Es geht weiter!' : 'Zeit geändert', 'ok'); } }, l))),
      h('div.row-between', { style: { justifyContent: 'flex-end', marginTop: '14px' } }, h('button.btn', { onclick: close }, 'Schließen')),
    ]);
  }
  function styleDialog() {
    let maps = !!st.maps;
    const cur = { theme: st.theme, design: st.design || null };
    modal((close) => [
      h('h2', icon('palette'), ' Design'),
      h('p.muted', 'Gilt sofort für die Tabellen, die Stufenwahl auf den Handys und alle Quizze dieses Spiels.'),
      mapsRow(maps, (v) => { maps = v; ctl('style', { maps: v }).catch(() => {}); }),
      lgStylePicker(cur, (c) => { ctl('style', { theme: c.theme, design: c.design || '' }).catch(() => {}); }),
      h('div.row-between', { style: { justifyContent: 'flex-end', marginTop: '14px' } }, h('button.btn.primary', { onclick: close }, 'Fertig')),
    ], { wide: true });
  }
  function setMode(m) {
    mode = m;
    rSeen.clear(); rMove.clear(); rSig = ''; // beim Öffnen baut sich die Auswertung auf
    store.set('ms:lgView', m);
    tablesEl.hidden = m !== 'tables';
    reportEl.hidden = m !== 'report';
    root.classList.toggle('report', m === 'report');
    viewBtn.replaceChildren(icon(m === 'tables' ? 'clipboard-list' : 'trophy'), m === 'tables' ? ' Auswertung' : ' Tabellen');
    if (st) { if (m === 'report') drawReport(); else drawTables(true); }
  }

  // ---- Uhr
  function tickClock() {
    if (!st) return;
    if (st.phase === 'ended') { clock.replaceChildren(icon('flag'), ' Beendet'); clock.title = st.gone ? '' : `Auswertung bis ${lgWhen(st.keepUntil)}`; clock.classList.remove('low'); return; }
    const left = st.endsAt - serverTime();
    clock.replaceChildren(icon('hourglass'), h('b', lgLeft(left)));
    clock.title = `Endet ${lgWhen(st.endsAt)}`;
    clock.classList.toggle('low', left < 5 * 60e3);
  }
  const clockT = setInterval(tickClock, 1000);
  cleanup.push(() => clearInterval(clockT));

  // ---- Tabellen
  const T = new Map(); // lv -> { card, body, head, count, rows: Map(pid -> row), pauseUntil }
  const rowLv = new Map(); // pid -> lv der Zeile
  let lastEv = null; // höchste schon gezeigte Ereignis-ID (null = erster Stand, nichts animieren)
  const survTitle = (sid) => { const s = st.surveys.find((x) => x.sid === sid); return s ? plain(s.title) : ''; };
  function tableCard(t) {
    const body = h('div.lg-body');
    const count = h('small.lg-count');
    const card = h('section.lg-table', { style: lgVars(t.lv), 'data-land': st.maps ? LG_LAND[Math.max(0, t.lv)] : null, 'data-eine': t.lv < 0 ? '' : null },
      h('header.lg-th', { 'data-tour': st.levels ? 'lp.levels' : 'lp.single' }, h('span.lg-th-ic', st.levels ? lvSig(t.lv) : icon('trophy')), h('span.lg-th-t', h('b', st.levels ? t.name : plain(st.title)), count)),
      body, h('div.lg-empty', h('span.lg-empty-ic', icon('flag')), h('span', 'Noch niemand hier'), h('small', 'Wer ein Quiz dieser Stufe startet, erscheint in der Tabelle.')));
    const x = { card, body, count, rows: new Map(), pauseUntil: 0 };
    body.addEventListener('pointerenter', () => { x.pauseUntil = Date.now() + 8000; });
    return x;
  }
  function makeRow(pid) {
    return h('div.lg-row', { 'data-pid': pid, role: 'button', tabindex: 0, 'aria-haspopup': 'dialog' }, h('b.lg-rk'), h('span.lg-ava'), h('span.lg-nm', h('span.lg-n'), h('small.lg-sub')), h('strong.lg-sc', '0'), h('i.lg-bar', { 'aria-hidden': 'true' }));
  }
  // Zeile antippen (oder Enter/Leertaste): kompakter Stand dieser Person
  const openRow = (e) => { const r = e.target.closest('.lg-row'); if (r) { e.preventDefault(); standDialog(r.dataset.pid); } };
  tablesEl.addEventListener('click', openRow);
  tablesEl.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') openRow(e); });
  /** Was jemand gerade macht: Stift, Stufe (nur wenn nicht die der Tabelle), Quiz und Fortschritt */
  function activity(c, lv) {
    return [h('b.lg-act', { style: { '--p': c.n ? (c.k / c.n).toFixed(3) : 0 } }, icon('edit'), c.n ? `${c.k}/${c.n}` : null),
      ...(st.levels && c.lv !== lv ? [h('i.lg-rs-lv', { style: lgVars(c.lv) }, lvSig(c.lv))] : []), h('em', survTitle(c.sid))];
  }
  function fillRow(r, x, P, t) {
    const rk = r.querySelector('.lg-rk');
    const medal = x.rank <= 3 && x.score > 0;
    rk.textContent = String(x.rank);
    rk.classList.toggle('medal', medal);
    r.dataset.r = medal ? x.rank : '';
    r.style.setProperty('--pct', t.total ? Math.min(1, x.score / t.total).toFixed(3) : 0);
    const ak = (P.avatar ? JSON.stringify(P.avatar) : '') + P.name;
    if (r.dataset.ak !== ak) { r.dataset.ak = ak; r.querySelector('.lg-ava').replaceChildren(avatar(P.name, P.avatar)); }
    r.querySelector('.lg-n').textContent = P.name;
    const sub = r.querySelector('.lg-sub');
    sub.title = '';
    if (P.cur) { const a = activity(P.cur, t.lv); sub.replaceChildren(...a); sub.title = `trainiert gerade: ${survTitle(P.cur.sid)}`; sub.classList.add('playing'); }
    else { sub.textContent = `${x.played}/${t.surveys} ${t.surveys === 1 ? 'Quiz' : 'Quizze'}`; sub.classList.remove('playing'); }
    r.classList.toggle('off', !P.online);
    r.classList.toggle('top', x.rank <= 3 && x.score > 0);
    const sc = r.querySelector('.lg-sc');
    if (sc.dataset.v !== String(x.score)) countUp(sc, x.score, { ms: 900, group: true });
    sc.title = `${lgN(x.score)} von ${lgN(t.total)} Punkten` + (x.extra ? ` · davon ${lgN(x.extra)} aus leichteren Stufen` : '');
  }
  /** Zeilenhöhe je Tabelle: alle sichtbar, solange es passt – sonst blättert die Tabelle (Top 3 bleiben stehen, keine halbe Zeile am Rand) */
  function sizeTable(x, n) {
    if (!n) { x.body.style.height = ''; x.card.classList.remove('compact', 'over'); return; }
    const box = getComputedStyle(tablesEl), cs = getComputedStyle(x.body), px = (v) => parseFloat(v) || 0;
    const lines = Math.ceil(T.size / box.gridTemplateColumns.split(' ').length);
    const room = matchMedia('(max-width: 900px) and (max-height: 899px)').matches ? innerHeight * 0.7 // Handy: die Seite scrollt
      : (tablesEl.clientHeight - px(box.paddingTop) - px(box.paddingBottom) - px(box.rowGap) * (lines - 1)) / lines;
    const pad = px(cs.paddingTop) + px(cs.paddingBottom);
    x.card.style.alignSelf = 'start'; // Höhe ohne Zeilen messen, auch wenn die Tabelle die ganze Spalte füllt („Legende“)
    const avail = Math.max(120, Math.floor(room - (x.card.offsetHeight - x.body.offsetHeight) - pad));
    x.card.style.alignSelf = '';
    const W = x.body.clientWidth || 400, max = Math.max(44, Math.min(innerHeight * 0.1, W * 0.17, 104));
    const min = Math.max(40, Math.min(54, innerHeight * 0.047)); // auf großen Bildschirmen größer, von hinten noch lesbar
    const over = n * min > avail;
    const rh = over ? avail / Math.floor(avail / min) : Math.min(max, avail / n);
    x.body.style.setProperty('--rh', rh.toFixed(2) + 'px');
    x.body.style.height = (over ? avail : n * rh) + pad + 'px';
    x.card.classList.toggle('compact', rh < Math.max(46, min));
    x.card.classList.toggle('over', over);
  }
  function drawTables(force) {
    const players = new Map(st.players.map((p) => [p.id, p]));
    tablesEl.style.setProperty('--cols', st.tables.length);
    tablesEl.classList.toggle('solo', st.tables.length === 1);
    if (force || [...T.keys()].join() !== st.tables.map((t) => t.lv).join()) {
      T.clear(); rowLv.clear();
      tablesEl.replaceChildren(...st.tables.map((t) => { const meta = st.tiers.find((x) => x.lv === t.lv); const x = tableCard({ ...meta }); T.set(t.lv, x); return x.card; }));
    }
    // vorher: wo stand jede Zeile (für Platzwechsel und Aufstiege)
    const before = new Map();
    for (const x of T.values()) for (const [pid, r] of x.rows) before.set(pid, r.getBoundingClientRect());
    for (const x of T.values()) for (const r of x.rows.values()) if (r.slide) { r.slide.cancel(); r.slide = null; } // sonst misst der neue Stand die halbe Bewegung mit
    const moved = []; // Aufstiege: [pid, alte Position]
    const fresh = [];
    for (const t of st.tables) {
      const x = T.get(t.lv);
      const meta = st.tiers.find((m) => m.lv === t.lv);
      x.count.textContent = `max. ${lgN(meta.total)} Punkte`;
      if (st.maps) x.card.dataset.land = LG_LAND[Math.max(0, t.lv)]; else delete x.card.dataset.land;
      x.card.classList.toggle('is-empty', !t.rows.length);
      const keep = new Set(t.rows.map((r) => r.id));
      for (const [pid, r] of x.rows) if (!keep.has(pid)) { r.remove(); x.rows.delete(pid); }
      t.rows.forEach((row, i) => {
        const P = players.get(row.id);
        if (!P) return;
        let r = x.rows.get(row.id), rose = false;
        if (!r) {
          r = makeRow(row.id); x.rows.set(row.id, r);
          const from = rowLv.get(row.id);
          if (from != null && from !== t.lv && before.has(row.id)) { rose = true; moved.push([row.id, before.get(row.id), r]); } else if (lastEv != null) fresh.push(r);
        }
        rowLv.set(row.id, t.lv);
        const had = Number(r.querySelector('.lg-sc').dataset.v || 0), rank = Number(r.dataset.rank || 0);
        fillRow(r, row, P, meta);
        r.dataset.rank = row.rank;
        if (lastEv != null && !rose && row.score > had) gain(r, row.score - had, rank && row.rank < rank);
        r.style.setProperty('--k', i);
        if (x.body.children[i] !== r) x.body.insertBefore(r, x.body.children[i] || null);
      });
      sizeTable(x, t.rows.length);
    }
    for (const pid of [...rowLv.keys()]) if (!players.has(pid) || ![...T.values()].some((x) => x.rows.has(pid))) rowLv.delete(pid);
    if (prefersReducedMotion()) return;
    if (lastEv == null || force) return enter();
    // Platzwechsel innerhalb einer Tabelle (FLIP): Zeilen gleiten, wer durch neue Punkte aufrückt, gleitet darüber hinweg
    for (const x of T.values()) for (const [pid, r] of x.rows) {
      const old = before.get(pid);
      if (!old || moved.some((m) => m[0] === pid)) continue;
      const dy = old.top - r.getBoundingClientRect().top;
      if (Math.abs(dy) < 2) continue;
      const lead = r.classList.contains('gain') && dy > 0;
      r.slide = r.animate(lead
        ? [{ transform: `translateY(${dy}px)`, zIndex: 5 }, { transform: `translateY(${dy}px) scale(1.035)`, zIndex: 5, offset: 0.18 }, { transform: 'translateY(0) scale(1.035)', zIndex: 5, offset: 0.8 }, { transform: 'none', zIndex: 5 }]
        : [{ transform: `translateY(${dy}px)` }, { transform: 'none' }], { duration: lead ? 1300 : 900, easing: lead ? 'cubic-bezier(.5,0,.2,1)' : 'cubic-bezier(.3,1.25,.4,1)', delay: lead ? 0 : 160, fill: 'backwards' });
    }
    for (const r of fresh) r.animate([{ transform: 'translateX(-24px) scale(.8)', opacity: 0 }, { transform: 'scale(1.04)', opacity: 1, offset: 0.6 }, { transform: 'none', opacity: 1 }], { duration: 700, easing: 'ease-out' });
    for (const [, from, r] of moved) fly(r, from);
  }
  /** Auftritt: Tabellen kommen nacheinander, die Zeilen bauen sich darin von unten nach oben auf */
  function enter() {
    let k = 0;
    for (const x of T.values()) {
      const wait = 120 + 110 * k++, rows = [...x.body.children].slice(0, 26), step = Math.min(70, 700 / Math.max(1, rows.length));
      rows.forEach((r, i) => { r.slide = r.animate([{ transform: 'translateY(26px) scale(.96)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 520, delay: wait + (rows.length - 1 - i) * step, easing: 'cubic-bezier(.2,1.3,.4,1)', fill: 'backwards' }); });
    }
  }
  /** Neue Punkte: „+300“ steigt neben dem Punktestand auf, die Zeile leuchtet kurz; wer Plätze gutmacht, bekommt einen Pfeil */
  function gain(r, plus, up) {
    clearTimeout(r.gainT);
    r.classList.remove('gain', 'rise'); void r.offsetWidth;
    r.classList.add('gain'); if (up) r.classList.add('rise');
    r.querySelector('.lg-plus')?.remove();
    r.append(h('span.lg-plus', { 'aria-hidden': 'true' }, '+' + lgN(plus)));
    r.gainT = setTimeout(() => { r.classList.remove('gain', 'rise'); r.querySelector('.lg-plus')?.remove(); }, 3600);
  }
  /** Aufstieg: die Zeile fliegt im Bogen aus der alten in die neue Tabelle */
  function fly(r, from) {
    const to = r.getBoundingClientRect();
    if (!to.width) return;
    const ghost = r.cloneNode(true);
    ghost.classList.add('lg-ghost');
    const sc = ghost.querySelector('.lg-sc'); // die neue Zeile zählt gerade erst hoch – im Flug den Endstand zeigen
    if (sc) sc.textContent = lgN(Number(r.querySelector('.lg-sc').dataset.v || 0));
    Object.assign(ghost.style, { left: from.left + 'px', top: from.top + 'px', width: from.width + 'px', height: from.height + 'px' });
    for (const k of ['--lc', '--lf', '--lt']) ghost.style.setProperty(k, getComputedStyle(r).getPropertyValue(k));
    ghost.querySelector('.lg-plus')?.remove();
    ghost.style.setProperty('--rh', from.height + 'px');
    root.append(ghost); // im Spiel-Element, damit Design-Farben gelten
    r.style.opacity = '0';
    const dx = to.left - from.left, dy = to.top - from.top;
    const lift = Math.min(110, Math.abs(dx) * 0.2 + 40);
    ghost.animate([
      { transform: 'none' },
      { transform: 'scale(1.1) rotate(-1.5deg)', offset: 0.16 },
      { transform: `translate(${dx * 0.5}px, ${dy * 0.5 - lift}px) scale(1.16) rotate(${dx < 0 ? -3 : 3}deg)`, offset: 0.55 },
      { transform: `translate(${dx}px, ${dy}px) scale(1.06)`, offset: 0.9 },
      { transform: `translate(${dx}px, ${dy}px) scale(1)` },
    ], { duration: 1700, easing: 'cubic-bezier(.45,0,.25,1)' }).onfinish = () => {
      ghost.remove();
      r.style.opacity = '';
      r.classList.add('land'); setTimeout(() => r.classList.remove('land'), 1700);
    };
  }
  /** Tabelle zu einer Zeile scrollen (lange Tabellen) und kurz hervorheben */
  function spotlight(pid) {
    const lv = rowLv.get(pid);
    const x = lv != null && T.get(lv);
    const r = x && x.rows.get(pid);
    if (!r) return;
    x.pauseUntil = Date.now() + 9000;
    if (x.card.classList.contains('over')) {
      const top = r.offsetTop - x.body.clientHeight / 2 + r.offsetHeight / 2;
      x.body.scrollTo({ top: Math.max(0, top), behavior: 'smooth' });
    }
    r.classList.remove('hit'); void r.offsetWidth; r.classList.add('hit');
    setTimeout(() => r.classList.remove('hit'), 3000);
  }
  // lange Tabellen blättern von selbst weiter (Top 3 bleiben oben stehen); Maus darüber hält an
  const pager = setInterval(() => {
    if (mode !== 'tables') return;
    for (const x of T.values()) {
      if (!x.card.classList.contains('over') || Date.now() < x.pauseUntil) continue;
      const b = x.body, rh = parseFloat(b.style.getPropertyValue('--rh')) || 40;
      const maxTop = b.scrollHeight - b.clientHeight;
      const next = b.scrollTop >= maxTop - 2 ? 0 : Math.min(maxTop, b.scrollTop + Math.max(rh, Math.floor((b.clientHeight - 2) / rh - 3) * rh));
      b.scrollTo({ top: next, behavior: 'smooth' });
    }
  }, 6000);
  cleanup.push(() => clearInterval(pager));
  const onResize = () => { if (st && mode === 'tables') for (const t of st.tables) { const x = T.get(t.lv); if (x) sizeTable(x, t.rows.length); } };
  const watch = new ResizeObserver(onResize); // auch wenn Kopf oder Laufband höher werden
  watch.observe(tablesEl);
  cleanup.push(() => watch.disconnect());

  // ---- Ereignisse: kurze Meldung in der Leiste, Liste im Seitenmenü, Aufstiegs-Banner
  const EV_IC = { up: 'up', new: 'flag', best: 'star', again: 'repeat' };
  const evKind = (e) => (typeof e.from === 'number' ? 'up' : e.from === 'new' ? 'new' : e.best ? 'best' : 'again');
  /** Zuwachs in der Tabelle; 0 ohne neuen Bestwert */
  const evGain = (e) => e.gain ?? (e.best ? e.pts - (e.prev || 0) : 0);
  /** Meldung: so knapp wie die Zeile im Seitenmenü, also Name, Quiz und Zuwachs */
  function evShort(e, kind) {
    const gain = evGain(e);
    return h('span', h('span.lg-ev-t', h('b', e.name), ` · ${plain(e.title)}`),
      gain > 0 ? h('b.lg-ev-p', gain === 1 ? '+1 Punkt' : `+${lgN(gain)} Punkte`) : h('small', kind === 'new' ? 'neu dabei' : 'Bestwert bleibt'));
  }
  function evText(e) {
    const pts = e.pts == null ? null : h('b.lg-ev-p', `${lgN(e.pts)}/${lgN(e.max)}`); // Einstieg und Aufstieg beim Start: noch ohne Punkte
    const lvTxt = st.levels ? ` (${lgName(e.lv)})` : '';
    const line = (t, ...rest) => h('span', h('span.lg-ev-t', h('b', e.name), t), ...rest); // langer Titel wird gekürzt, die Punkte bleiben ganz
    if (e.from === 'new') return ['🎉', line(` steigt ein${st.levels ? ' in ' + lgName(e.lv) : ''} · ${plain(e.title)} `, pts)];
    if (typeof e.from === 'number') return ['⬆', line(` steigt auf: ${lgName(e.from)} → ${lgName(e.lv)} · ${plain(e.title)} `, pts)];
    if (e.best) return ['⭐', line(` · ${plain(e.title)}${lvTxt} `, h('b.lg-ev-p', `${lgN(e.pts)}/${lgN(e.max)}`), e.prev != null ? h('small', ` (vorher ${lgN(e.prev)})`) : '')];
    return ['↻', line(` · ${plain(e.title)}${lvTxt} ${lgN(e.pts)}/${lgN(e.max)} – Bestwert bleibt ${lgN(e.prev)}`)];
  }
  /** Seitenmenüs: 'results' = Ereignisse, neueste oben; 'people' = Teilnehmende verwalten (wie in der normalen Sitzung). Ohne Angabe oder erneut: schließen */
  let side = null, sideKind = '', peopleSig = '';
  const veil = h('div.drawer-veil', { onclick: () => drawer() });
  function drawer(kind) {
    const was = sideKind, btn = (k) => (k === 'people' ? people : resBtn);
    side?.remove(); veil.remove(); side = null; sideKind = ''; peopleSig = '';
    if (was) btn(was).setAttribute('aria-expanded', 'false');
    if (!kind || kind === was) { if (was) btn(was).focus({ preventScroll: true }); return; }
    sideKind = kind;
    btn(kind).setAttribute('aria-expanded', 'true');
    const isPeople = kind === 'people';
    side = h('aside.drawer.lg-drawer', { role: 'dialog', 'aria-label': isPeople ? 'Teilnehmende' : 'Ereignisse' },
      h('div.row-between.lg-dr-top', h('h2.lg-dr-h', isPeople ? [icon('people'), h('span', 'Teilnehmende'), h('b.lg-dr-n')] : [icon('list'), h('span', 'Ereignisse')]), h('button.btn.icon.lg-dr-x', { type: 'button', onclick: () => drawer(), 'aria-label': 'Schließen' }, icon('close'))),
      h('div' + (isPeople ? '.lg-pp-list' : '.lg-res-list'), { role: 'list' }));
    drawSide();
    if (isPeople) root.append(veil);
    root.append(side); // im Spiel: übernimmt Farben, Schrift und Stil des gewählten Designs
    side.querySelector('.btn').focus({ preventScroll: true });
  }
  function drawSide() { if (sideKind === 'people') drawPeople(); else drawResults(); }
  /** Teilnehmende: Name öffnet die Details, das Menü enthält auch die Moderationsaktionen. */
  function drawPeople() {
    const sig = JSON.stringify([st.levels, st.players.map((p) => [p.id, p.name, p.avatar, p.online, p.tier, p.cur, placeOf(p)])]);
    if (sig === peopleSig) return; // nichts Neues: Fokus und Stelle in der Liste bleiben
    peopleSig = sig;
    side.querySelector('.lg-dr-n').textContent = st.players.length;
    side.querySelector('.lg-pp-list').replaceChildren(...(st.players.length ? st.players.map((p) => {
      const place = placeOf(p);
      return h('div.p-row.lg-pp.lg-dr-c' + (p.online ? '' : '.off'), { role: 'listitem' }, avatar(p.name, p.avatar),
        h('button.lg-pp-t', { type: 'button', title: 'Details ansehen', onclick: () => playerDialog(p.id) }, h('b', p.name, p.online ? '' : ' (offline)'),
          h('small', p.tier == null ? 'noch kein Ergebnis' : [st.levels ? [h('i.lg-rs-lv', { style: lgVars(p.tier) }, lvSig(p.tier)), h('em', lgName(p.tier))] : null, place ? h('em', `Platz ${place.rank}`) : null],
            p.cur ? h('span.p-step', { title: 'trainiert gerade' }, '✎ ', `${p.cur.k}/${p.cur.n}`) : null)),
        place ? h('strong.lg-pp-s', lgN(place.score)) : null,
        h('button.btn.icon.person-more', { type: 'button', title: 'Optionen', 'aria-label': `${p.name}: Optionen`, 'aria-haspopup': 'menu',
          onclick: (e) => menuAt(e.currentTarget, [
            h('div.menu-head', h('b', p.name), h('small', 'Teilnehmer:in')),
            ...nameActions(p.name, st.players.filter((x) => x.id !== p.id).map((x) => x.name),
              (action, name) => ctl(action, { pid: p.id, name }).catch(() => {})),
            [icon('eye'), 'Details ansehen', () => playerDialog(p.id)],
            null,
            [icon('log-out'), 'Entfernen', () => removePlayer(p), true],
          ], root) }, icon('ellipsis')));
    }) : [h('p.lg-dr-c.lg-dr-none', 'Noch niemand dabei.')]));
  }
  async function removePlayer(p) {
    if (!(await confirmBox(`„${p.name}“ aus dem Tabellen-Spiel entfernen? Alle Ergebnisse dieser Person werden gelöscht.`, 'Entfernen'))) return false;
    await ctl('kick', { pid: p.id });
    return true;
  }
  /** Kompakte Zeile: Symbol am Avatar (dabei, Aufstieg, Bestwert, wiederholt), Stufe als Balken, rechts nur der Zuwachs in der Tabelle. Der ganze Satz steht im Tooltip */
  function resRow(e) {
    const kind = evKind(e), up = kind === 'up', full = evText(e)[1].textContent;
    const gain = evGain(e), sig = (lv) => h('i.lg-rs-lv', { style: lgVars(lv) }, lvSig(lv));
    return h('div.p-row.lg-rs.lg-dr-c.' + kind, { role: 'listitem', title: full, 'aria-label': full },
      h('div.lg-rs-face', avatar(e.name, e.avatar), h('i.lg-rs-ic', icon(EV_IC[kind]))),
      h('div.lg-rs-t', h('b', e.name), h('small', st.levels ? [up ? [sig(e.from), icon('arrowRight')] : null, sig(e.lv)] : null, h('em', plain(e.title)))),
      h('div.lg-rs-p', gain > 0 ? h('i.lg-rs-plus', '+' + lgN(gain)) : null, e.at ? h('time', new Date(e.at).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' })) : null));
  }
  function drawResults() {
    side.querySelector('.lg-res-list').replaceChildren(...(st.feed.length ? [...st.feed].reverse().map(resRow) : [h('p.lg-dr-c.lg-dr-none', 'Noch keine Ereignisse.')]));
  }
  // Meldungen nacheinander; stauen sich viele, steht nur noch die Anzahl da
  const snQ = [];
  let snBusy = false, snT = 0;
  cleanup.push(() => clearTimeout(snT));
  function snackbar(e) {
    snQ.push(e);
    if (!snBusy) nextSnack();
  }
  function nextSnack() {
    if (!snQ.length || !root.isConnected) { snBusy = false; return; }
    snBusy = true;
    let el;
    if (snQ.length > 3) el = h('div.lg-ev.many.best', h('i.lg-rs-ic', icon('star')), h('b', `${snQ.splice(0).length} neue Ereignisse`));
    else {
      const e = snQ.shift(), kind = evKind(e);
      el = h('div.lg-ev.' + kind, { 'data-pid': e.pid, style: lgVars(e.lv) }, h('div.lg-rs-face', avatar(e.name, e.avatar), h('i.lg-rs-ic', icon(EV_IC[kind]))), evShort(e, kind));
    }
    snack.replaceChildren(el);
    snT = setTimeout(() => { el.classList.add('out'); snT = setTimeout(() => { el.remove(); nextSnack(); }, 300); }, snQ.length ? 2500 : 4500);
  }
  // Aufstiegs-Banner nacheinander (nie mehrere übereinander); stauen sich viele, kommen sie zusammengefasst
  const banQ = [];
  let banBusy = false, banT = 0;
  cleanup.push(() => clearTimeout(banT));
  function banner(e) {
    banQ.push(e);
    if (!banBusy) nextBanner();
  }
  function nextBanner() {
    if (!banQ.length || !root.isConnected) { banBusy = false; return; }
    banBusy = true;
    let el;
    if (banQ.length > 3) {
      const list = banQ.splice(0);
      el = h('div.lg-banner.many', { 'data-pid': list.map((x) => x.pid).join(' '), style: lgVars(Math.max(...list.map((x) => x.lv))) }, h('span.lg-banner-ic', '⬆'),
        h('span', h('b', `${list.length} Aufstiege: `), list.slice(0, 6).map((x) => x.name).join(', ') + (list.length > 6 ? ' …' : '')));
    } else {
      const e = banQ.shift();
      el = h('div.lg-banner', { 'data-pid': e.pid, style: lgVars(e.lv) }, avatar(e.name, e.avatar), h('span', h('b', e.name), ' steigt auf in ', h('b', lgName(e.lv)), '!'), h('span.lg-banner-ic', '⬆'));
    }
    banners.replaceChildren(el);
    banT = setTimeout(() => { el.classList.add('out'); banT = setTimeout(() => { el.remove(); nextBanner(); }, 500); }, banQ.length ? 2200 : 3400);
  }

  // ---- Auswertung: je Spieler/in das beste Ergebnis je Quiz und Stufe
  let rq = '', rsort = 'table';
  const rSearch = h('input.input', { type: 'search', placeholder: 'Name suchen …', 'aria-label': 'Name suchen' });
  rSearch.addEventListener('input', () => { rq = rSearch.value.trim().toLowerCase(); errs?.search(rq); drawReport(); });
  // Umschalter „Ergebnisse | Fehlerheft“ (nur mit eingeschaltetem Fehlerheft)
  let rView = 'results', errs = null, errSig = '', errT = 0;
  const rTable = h('div.lg-rep-wrap'), errBox = h('div.lg-rep-err', { hidden: true }), rSwitch = h('div.lg-rep-switch', { hidden: true });
  const drawSwitch = () => rSwitch.replaceChildren(seg([['results', 'Ergebnisse'], ['errors', 'Fehlerheft']], rView, (v) => { rView = v; rSig = ''; drawReport(); }));
  cleanup.push(() => clearTimeout(errT));
  /** Fehlerheft in der Auswertung; bei neuen Antworten lädt es höchstens alle 2 Sekunden nach */
  function drawErrors() {
    const sig = JSON.stringify(st.players.map((p) => [p.id, p.name, p.errs]));
    if (!errs) { errs = errPanel(`/api/leagues/${code}/errors`, { levels: st.levels, title: () => st.title, people: () => st.players.map((p) => ({ id: p.id, name: p.name, avatar: p.avatar, open: p.errs || 0 })) }); errs.search(rq); errBox.replaceChildren(errs.el); errSig = sig; return; }
    if (sig === errSig || errT) return;
    errT = setTimeout(() => { errT = 0; if (!errs || !root.isConnected) return; errSig = JSON.stringify(st.players.map((p) => [p.id, p.name, p.errs])); errs.refresh(); }, 2000);
  }
  const rSort = h('label.lg-rep-sort', h('span.muted', 'Sortieren'), (() => { const s = h('select.input', h('option', { value: 'table' }, 'nach Tabelle und Platz'), h('option', { value: 'name' }, 'nach Name'), h('option', { value: 'total' }, 'nach Punkten')); s.addEventListener('change', () => { rsort = s.value; drawReport(); }); return s; })());
  reportEl.append(h('div.lg-rep-bar', rSwitch, rSearch, rSort,
    h('button.btn', { type: 'button', onclick: () => exportXlsx(), title: 'Auswertung als Excel-Tabelle (.xlsx)' }, '⤓ Excel')), rTable, errBox);
  /** Spalten: je Quiz die Stufen, die es im Spiel hat */
  const columns = () => st.surveys.flatMap((s) => st.tiers.filter((t) => s.lv[t.lv]).map((t) => ({ sid: s.sid, lv: t.lv, max: s.lv[t.lv].max })));
  /** Anteil, mit dem die Stufe lv in der Tabelle der Person zählt (wie weight in league.js) */
  const weightOf = (p, lv) => (p.tier == null || lv > p.tier ? 0 : 0.5 ** (p.tier - lv));
  const share = (w) => (w * 100).toLocaleString('de-DE');
  function placeOf(p) {
    if (p.tier == null) return null;
    const t = st.tables.find((x) => x.lv === p.tier);
    const r = t && t.rows.find((x) => x.id === p.id);
    return r ? { rank: r.rank, score: r.score, extra: r.extra || 0, n: t.rows.length, max: (st.tiers.find((x) => x.lv === p.tier) || {}).total || 0 } : null;
  }
  function reportRows() {
    let list = st.players.map((p) => ({ p, place: placeOf(p) }));
    if (rq) list = list.filter((x) => x.p.name.toLowerCase().includes(rq));
    const tierRank = (x) => (x.p.tier == null ? 99 : -x.p.tier);
    if (rsort === 'name') list.sort((a, b) => a.p.name.localeCompare(b.p.name, 'de'));
    else if (rsort === 'total') list.sort((a, b) => (b.place ? b.place.score : -1) - (a.place ? a.place.score : -1) || tierRank(a) - tierRank(b));
    else list.sort((a, b) => tierRank(a) - tierRank(b) || (a.place ? a.place.rank : 999) - (b.place ? b.place.rank : 999) || a.p.name.localeCompare(b.p.name, 'de'));
    return list;
  }
  /** erreichter Anteil in ganzen Prozent; 100 nur, wenn wirklich alles erreicht ist */
  const pctOf = (pts, max) => (!max ? 0 : pts >= max ? 100 : Math.min(99, Math.round(pts / max * 100)));
  const R_MS = 900, rEase = (x) => 1 - (1 - x) ** 3;
  /** Wert der Auswertung: Punkte, Balken und Prozent. Neue und verbesserte Werte wachsen vom alten Stand aus */
  function meter(key, pts, max, { tries = 0, weight = 1, order = 0 } = {}) {
    const now = performance.now(), old = rSeen.get(key);
    if (old !== pts && !prefersReducedMotion()) rMove.set(key, { from: old || 0, t0: now + (old == null ? Math.min(order, 14) * 45 : 0), up: old != null && pts > old });
    rSeen.set(key, pts);
    const m = rMove.get(key);
    const num = h('b', `${lgN(pts)}/${lgN(max)}`), pct = h('strong', `${pctOf(pts, max)} %`), bar = h('i.lg-mb', { 'aria-hidden': 'true' }, h('i'));
    const el = h('div.lg-v' + (weight < 1 ? '.part' : ''), h('span', num, tries > 1 ? h('small', `×${tries}`) : null), bar, h('span', pct, weight < 1 ? h('small.lg-share', `zählt ${share(weight)} %`) : null));
    const draw = (v) => { bar.firstChild.style.width = (max ? Math.min(100, v / max * 100) : 0) + '%'; num.textContent = `${lgN(Math.round(v))}/${lgN(max)}`; pct.textContent = `${pctOf(Math.round(v), max)} %`; };
    draw(pts);
    if (m && now < m.t0 + R_MS) { m.draw = (t) => draw(m.from + (pts - m.from) * rEase(Math.max(0, Math.min(1, (t - m.t0) / R_MS)))); m.draw(now); if (m.up) { el.classList.add('up'); el.style.animationDelay = m.t0 - now + 'ms'; } } else rMove.delete(key);
    return el;
  }
  function runMeters() {
    cancelAnimationFrame(rTick);
    rTick = requestAnimationFrame(function step() {
      const t = performance.now();
      for (const [k, m] of rMove) { m.draw?.(t); if (t >= m.t0 + R_MS) rMove.delete(k); }
      if (rMove.size) rTick = requestAnimationFrame(step);
    });
  }
  function cell(p, c, order) {
    const b = p.best[c.sid] && p.best[c.sid][c.lv];
    if (!b) return h('td.lg-c.none', '–');
    const w = weightOf(p, c.lv);
    return h('td.lg-c', { style: lgVars(c.lv), title: `${lgN(b.pts)} von ${lgN(b.max)} Punkten · ${b.tries}× trainiert${w < 1 ? ` · zählt ${share(w)} % = ${lgN(Math.round(b.pts * w))}` : ''}` },
      meter(`${p.id}|${c.sid}|${c.lv}`, b.pts, b.max, { tries: b.tries, weight: w, order }));
  }
  function drawReport() {
    if (mode !== 'report' || !st) return;
    if (!st.errors) { rView = 'results'; errs = null; errBox.replaceChildren(); }
    if (rSwitch.hidden === !!st.errors || rSwitch.dataset.v !== rView) { rSwitch.hidden = !st.errors; rSwitch.dataset.v = rView; drawSwitch(); }
    const inErrs = rView === 'errors';
    rTable.hidden = rSort.hidden = inErrs; errBox.hidden = !inErrs;
    if (inErrs) { drawErrors(); return; }
    const cols = columns();
    const rows = reportRows();
    // Nur neu aufbauen, wenn sich etwas Sichtbares geändert hat (der Stand kommt auch bei jeder Antwort)
    const sig = JSON.stringify([rq, rsort, st.players.length, st.surveys, rows.map(({ p, place }) => [p.id, p.name, p.avatar, p.tier, p.best, !!p.cur, place])]);
    if (sig === rSig) return;
    const first = !rSig; rSig = sig;
    const tops = new Map([...rTable.querySelectorAll('tbody tr')].map((r) => [r.dataset.id, r.offsetTop]));
    const scroll = rTable.querySelector('.lg-rep-scroll');
    const keep = scroll ? [scroll.scrollLeft, scroll.scrollTop] : null;
    const head1 = h('tr', h('th.lg-h-name', { rowspan: st.levels ? 2 : 1 }, `Spieler/in (${st.players.length})`), h('th', { rowspan: st.levels ? 2 : 1 }, 'Tabelle'), h('th', { rowspan: st.levels ? 2 : 1 }, 'Platz'), h('th', { rowspan: st.levels ? 2 : 1 }, /*@title*/'Punkte'),
      ...st.surveys.map((s) => { const n = cols.filter((c) => c.sid === s.sid).length; return n ? h('th.lg-h-s', { colspan: n, title: plain(s.title) }, plain(s.title)) : null; }));
    const head2 = st.levels ? h('tr', cols.map((c, i) => h('th.lg-h-lv' + (i && cols[i - 1].sid === c.sid ? '' : '.start'), { style: lgVars(c.lv), title: `${lgName(c.lv)} · max. ${lgN(c.max)} Punkte` }, lvSig(c.lv), h('span', lgName(c.lv).slice(0, 1))))) : null;
    const body = rows.map(({ p, place }, i) => h('tr', { 'data-id': p.id, onclick: () => playerDialog(p.id) },
      h('th.lg-r-name', avatar(p.name, p.avatar), h('span', p.name), p.cur ? h('i.lg-playing', { title: 'trainiert gerade' }, '✎') : null),
      h('td', p.tier != null ? h('span.lg-tier', { style: lgVars(p.tier) }, lgName(p.tier)) : h('span.muted', '–')),
      h('td', place ? h('span.lg-pl' + (place.rank <= 3 ? '.r' + place.rank : ''), h('b', `${place.rank}.`), h('small', `/ ${place.n}`)) : '–'),
      h('td.lg-total', place ? meter(p.id, place.score, place.max, { order: i }) : '–'),
      ...cols.map((c, k) => cell(p, c, i + k + 1))));
    rTable.replaceChildren(h('div.lg-rep-scroll', h('table.lg-rep', h('thead', head1, head2), h('tbody', body))),
      rows.length ? null : h('p.muted.lg-rep-note', { style: { padding: '20px' } }, st.players.length ? 'Niemand gefunden.' : 'Noch niemand dabei.'),
      h('p.muted.lg-rep-note', 'Die Prozentzahl zeigt, wie viel der möglichen Punkte erreicht ist. Es zählt je Quiz und Stufe nur das beste Ergebnis (×n = so oft trainiert). „zählt 50 %“: Ergebnis aus einer leichteren Stufe, das nur zu diesem Anteil zählt. Zeile antippen für Details.'));
    const s2 = rTable.querySelector('.lg-rep-scroll');
    if (head2) s2.style.setProperty('--hh', Math.round(head1.lastElementChild.getBoundingClientRect().height) + 'px'); // zweite Kopfzeile klebt genau unter der ersten
    if (keep) { s2.scrollLeft = keep[0]; s2.scrollTop = keep[1]; }
    runMeters();
    if (prefersReducedMotion()) return;
    const last = s2.scrollTop + s2.clientHeight, tr = [...s2.querySelectorAll('tbody tr')].filter((r) => r.offsetTop < last);
    if (first) tr.forEach((r, i) => r.animate([{ opacity: 0, transform: 'translateY(14px)' }, { opacity: 1, transform: 'none' }], { duration: 420, delay: Math.min(i, 14) * 45, easing: 'cubic-bezier(.16, 1, .3, 1)', fill: 'backwards' }));
    else for (const r of tr) { // Platzwechsel gleiten
      const d = tops.has(r.dataset.id) ? tops.get(r.dataset.id) - r.offsetTop : 0;
      if (d) r.animate([{ transform: `translateY(${d}px)` }, { transform: 'none' }], { duration: 650, easing: 'cubic-bezier(.3, 1, .4, 1)' });
    }
  }
  /** Popup aus der Tabelle: Platz, Punkte und Fortschritt je Quiz auf einen Blick. Läuft mit, solange es offen ist */
  let standBox = null; // { draw, close }
  /** Popup im Design des Spiels: Rahmen und Knöpfe wie beim großen QR-Code (.qr-bg/.qr-win) */
  function skinned(el) {
    const box = el.closest('.modal'), bg = box.parentNode;
    box.classList.add('qr-win', 'lg-pw'); bg.classList.add('qr-bg');
    for (const k of ['design', 'ground', 'frame']) if (root.dataset[k]) bg.dataset[k] = root.dataset[k];
    root.append(bg);
  }
  function standDialog(pid) {
    const title = h('h2.lg-pd-h'), body = h('div.lg-ps'), errsAt = h('div');
    let sig = '', seen = null;
    const draw = () => {
      const p = st.players.find((x) => x.id === pid), place = p && placeOf(p);
      if (!place) return false; // inzwischen entfernt
      const n = st.errors ? p.errs || 0 : -1;
      if (n !== seen) { seen = n; const next = personErrors(pid); errsAt.replaceChildren(...[next].filter(Boolean)); }
      const tier = st.tiers.find((t) => t.lv === p.tier);
      const now = JSON.stringify([p, place, st.surveys, tier]);
      if (now === sig) return true;
      sig = now;
      title.replaceChildren(avatar(p.name, p.avatar), h('span', p.name, p.online ? '' : ' (offline)'), st.levels ? h('span.lg-tier', { style: lgVars(p.tier) }, lgName(p.tier)) : '');
      const ring = (part, txt, cls = '') => h('span.lg-pr' + cls, { style: { '--p': Math.max(0, Math.min(1, part || 0)).toFixed(3) } }, h('b', txt));
      const done = st.surveys.filter((s) => p.best[s.sid] && p.best[s.sid][p.tier]).length;
      const tile = (r, label, val) => h('div.lg-ps-k', r, h('small', label), h('span', val));
      body.replaceChildren(
        h('div.lg-ps-ks', { style: lgVars(p.tier) },
          tile(ring(1, `${place.rank}.`, '.big' + (place.rank <= 3 && place.score > 0 ? '.m' + place.rank : '')), 'Platz', `${place.rank} / ${place.n}`),
          tile(ring(place.max ? place.score / place.max : 0, `${pctOf(place.score, place.max)} %`, '.big'), /*@title*/'Punkte', `${lgN(place.score)} / ${lgN(place.max)}`),
          tile(ring(done / tier.surveys, String(done), '.big'), 'Quizze', `${done} / ${tier.surveys}`)),
        p.cur ? h('div.lg-ps-now', { style: lgVars(p.cur.lv) }, icon('edit'), h('span', `trainiert gerade: ${survTitle(p.cur.sid)}`), st.levels ? h('i.lg-rs-lv', lvSig(p.cur.lv)) : null, p.cur.n ? ring(p.cur.k / p.cur.n, `${p.cur.k}/${p.cur.n}`) : null) : '',
        h('div.lg-ps-q.lg-ps-hd', h('h3', 'Fortschritt'), h('div.lg-ps-lvs', st.levels ? st.tiers.map((t) => h('span.lg-ps-lh', { title: t.name }, lvSig(t.lv), h('small', t.name))) : null)),
        h('div.lg-ps-list', st.surveys.map((s) => h('div.lg-ps-q', h('span.lg-ps-t', { title: plain(s.title) }, plain(s.title)),
          h('div.lg-ps-lvs', st.tiers.map((t) => {
            if (!s.lv[t.lv]) return h('span');
            const b = p.best[s.sid] && p.best[s.sid][t.lv];
            const txt = (st.levels ? t.name + ': ' : '') + (b ? `${lgN(b.pts)} von ${lgN(b.max)} Punkten` : 'nicht trainiert');
            return h('span.lg-ps-lv' + (b ? '' : '.none'), { style: lgVars(t.lv), title: txt, role: 'img', 'aria-label': txt }, ring(b && b.max ? b.pts / b.max : 0, b ? `${pctOf(b.pts, b.max)} %` : '–'));
          }))))));
      return true;
    };
    if (!draw()) return;
    const close = modal((shut) => [title, h('div.lg-ps-scroll', body, errsAt),
      h('div.row-between', { style: { marginTop: '16px' } },
        h('button.btn.lg-pw-b', { type: 'button', onclick: () => { shut(); playerDialog(pid); } }, 'Details ansehen'),
        h('button.btn.primary.qr-close', { type: 'button', onclick: shut }, 'Schließen')),
    ], { x: true, onClose: () => { standBox = null; tablesEl.querySelector(`.lg-row[data-pid="${CSS.escape(pid)}"]`)?.focus({ preventScroll: true }); } });
    skinned(body);
    standBox = { draw, close };
  }
  /** Fehlerheft einer Person, unter ihren Ergebnissen */
  function personErrors(pid) {
    if (!st.errors) return null;
    const box = h('section.lg-pd-err', h('h3', 'Fehlerheft'), h('p.muted', 'Wird geladen …'));
    errGet(`/api/leagues/${code}/errors?pid=${encodeURIComponent(pid)}`).then((r) => box.lastChild.replaceWith(errPerson(r, st.levels)), (e) => { box.lastChild.textContent = e.message; });
    return box;
  }
  function playerDialog(pid) {
    const p = st.players.find((x) => x.id === pid);
    if (!p) return;
    const place = placeOf(p), list = h('div.lg-pd-list');
    modal((close) => [
      h('h2.lg-pd-h', avatar(p.name, p.avatar), h('span', p.name)),
      h('p.lg-pd-sum', p.tier != null ? [h('span.lg-tier', { style: lgVars(p.tier) }, lgName(p.tier)), place ? ` Platz ${place.rank} von ${place.n} · ${lgN(place.score)} von ${lgN(place.max)} Punkten` + (place.extra ? ` · davon ${lgN(place.extra)} aus leichteren Stufen` : '') : ''] : 'Noch kein Ergebnis abgegeben.',
        p.cur ? h('span.muted', ` · trainiert gerade ${survTitle(p.cur.sid)}${st.levels ? ' (' + lgName(p.cur.lv) + ')' : ''}`) : null),
      (list.append(...st.surveys.map((s) => h('div.lg-pd-s', h('b', plain(s.title)),
        h('div.lg-pd-lvs', st.tiers.filter((t) => s.lv[t.lv]).map((t) => {
          const b = p.best[s.sid] && p.best[s.sid][t.lv];
          return h('div.lg-pd-lv' + (b ? '' : '.none') + (b && weightOf(p, t.lv) < 1 ? '.part' : ''), { style: { '--lc': lgColor(t.lv), '--p': b && b.max ? (b.pts / b.max).toFixed(2) : 0 } },
            st.levels ? h('span', lvSig(t.lv), ' ', t.name) : null,
            h('strong', b ? [`${lgN(b.pts)}/${lgN(b.max)}`, h('em', `${pctOf(b.pts, b.max)} %`)] : '–'),
            h('small', b ? `${b.tries}× trainiert · ${new Date(b.at).toLocaleString('de-DE', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}` : 'nicht trainiert'),
            b && weightOf(p, t.lv) < 1 ? h('small.lg-share', `zählt ${share(weightOf(p, t.lv))} % = ${lgN(Math.round(b.pts * weightOf(p, t.lv)))}`) : null,
            h('i', { 'aria-hidden': 'true' }));
        }))))), list.append(...[personErrors(pid)].filter(Boolean)), list),
      h('div.row-between', { style: { marginTop: '16px' } },
        h('button.btn.danger.lg-pw-b', { type: 'button', onclick: async () => { if (await removePlayer(p)) close(); } }, 'Entfernen'),
        h('button.btn.primary.qr-close', { type: 'button', onclick: close }, 'Schließen')),
    ], { wide: true, x: true });
    skinned(list);
  }
  function exportXlsx() {
    const cols = columns();
    const H = { s: 1 };
    const head = ['Spieler/in', 'Tabelle', 'Platz', /*@title*/'Punkte', 'Höchstpunkte', ...(st.errors ? ['Offene Fehler'] : []), ...cols.map((c) => plain(st.surveys.find((s) => s.sid === c.sid).title) + (st.levels ? ` (${lgName(c.lv)})` : ''))].map((v) => ({ v, s: H.s }));
    const rows = reportRows().map(({ p, place }) => [p.name, p.tier != null ? lgName(p.tier) : '–', place ? place.rank : '', place ? place.score : '', place ? place.max : '', ...(st.errors ? [p.errs || 0] : []),
      ...cols.map((c) => { const b = p.best[c.sid] && p.best[c.sid][c.lv]; return b ? `${b.pts}/${b.max} · ${pctOf(b.pts, b.max)} %${weightOf(p, c.lv) < 1 ? ` (zählt ${share(weightOf(p, c.lv))} %)` : ''}` : ''; })]);
    const sheets = [{ name: 'Auswertung', cols: [22, 14, 8, 9, 13, ...(st.errors ? [13] : []), ...cols.map(() => 18)], freeze: 3, rows: [[{ v: `${plain(st.title)} – Tabellen-Spiel`, s: 3 }], [new Date(st.createdAt).toLocaleString('de-DE') + (st.phase === 'ended' ? ' · beendet' : ' · läuft')], head, ...rows] }];
    for (const t of st.tables) {
      const meta = st.tiers.find((x) => x.lv === t.lv);
      sheets.push({ name: st.levels ? 'Tabelle ' + meta.name : 'Tabelle', cols: [8, 22, 10, 12, 24], freeze: 1, rows: [['Platz', 'Spieler/in', /*@title*/'Punkte', 'Quizze', ...(st.levels ? ['davon aus leichteren Stufen'] : [])].map((v) => ({ v, s: 1 })),
        ...t.rows.map((r) => [r.rank, (st.players.find((p) => p.id === r.id) || {}).name || '', r.score, r.played, ...(st.levels ? [r.extra || 0] : [])])] });
    }
    downloadFile(safeFileName(plain(st.title) + '_Tabellen-Spiel') + '.xlsx', xlsxBlob(sheets), 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  }

  // ---- Live-Stand
  function onState(s) {
    if (!s.league) return;
    setJoinKey(s.joinKey);
    waiting(s);
    syncClock(s.now);
    const first = !st;
    const prevPhase = st && st.phase;
    // Eine bereits eingeblendete oder wartende Meldung darf den alten Namen nicht erneut zeigen.
    if (st && (snBusy || banBusy)) {
      const names = new Map(s.players.map((p) => [p.id, p.name]));
      const changed = new Set(st.players.filter((p) => names.get(p.id) !== p.name).map((p) => p.id));
      for (const queue of [snQ, banQ]) for (let i = queue.length - 1; i >= 0; i--) {
        if (changed.has(queue[i].pid)) queue.splice(i, 1);
      }
      for (const box of [snack, banners]) {
        if (box.firstElementChild?.dataset.pid?.split(' ').some((id) => changed.has(id))) box.replaceChildren();
      }
    }
    st = s;
    if (s.gone) { stream.close(); holdPage(); errKeep(`/api/leagues/${code}/errors`, s.finalErrors); } // Dieser Stand ist der letzte
    else if (endNext === code) { endNext = ''; ctl('end').catch(() => {}); }
    applyAccent(root, s.theme, s.design || null);
    titleEl.replaceChildren(h('b', plain(s.title)));
    const on = s.players.filter((p) => p.online).length;
    people.replaceChildren(icon('people'), h('b', String(s.players.length)), on ? h('small', ` · ${on} online`) : null);
    root.classList.toggle('ended', s.phase === 'ended');
    keepBar.hidden = s.phase !== 'ended';
    if (!keepBar.hidden) keepText.textContent = s.gone ? 'Auf dem Server ist nichts mehr gespeichert. Sichere die Ergebnisse als Excel-Tabelle, bevor du diese Ansicht verlässt.' : `Alle Ergebnisse werden am ${lgWhen(s.keepUntil)} endgültig gelöscht. Sichere sie vorher als Excel-Tabelle.`;
    tickClock();
    if (side) drawSide();
    if (standBox && !standBox.draw()) standBox.close();
    if (first) setMode(mode);
    else if (mode === 'tables') drawTables(false); else drawReport();
    const maxId = s.feed.length ? s.feed[s.feed.length - 1].id : 0;
    const news = lastEv == null ? [] : s.feed.filter((e) => e.id > lastEv);
    for (const e of news) {
      if (typeof e.from === 'number') banner(e); else snackbar(e);
      setTimeout(() => spotlight(e.pid), typeof e.from === 'number' ? 2200 : 200);
    }
    lastEv = Math.max(lastEv || 0, maxId);
    if (prevPhase === 'open' && s.phase === 'ended') {
      root.classList.add('finale'); setTimeout(() => root.classList.remove('finale'), 4000);
      confetti({ count: 200 }); // und je ein Regen über jeder Spitze
      if (mode === 'tables') [...T.values()].filter((x) => x.rows.size).forEach((x, i) => { const b = x.card.getBoundingClientRect(); setTimeout(() => { if (root.isConnected) confetti({ count: 60, x: (b.left + b.width / 2) / innerWidth, y: (b.top + 40) / innerHeight }); }, 500 + i * 350); });
    }
  }
  const stream = liveStream(`/api/leagues/${code}/stream`, onState, (stt) => root.classList.toggle('offline', stt !== 'online'));
  cleanup.push(() => { stream.close(); Full.set(false); });
  onKey((e) => {
    if ($('.modal-bg') || isTyping(e)) return;
    if (e.key === 'Escape' && side && !$('.menu-pop, .tour')) drawer();
    if ((e.key === 'e' || e.key === 'E') && !e.ctrlKey && !e.metaKey && !e.altKey) drawer('results');
    if ((e.key === 'p' || e.key === 'P') && !e.ctrlKey && !e.metaKey && !e.altKey) drawer('people');
    if (e.key === 'a' || e.key === 'A') setMode(mode === 'tables' ? 'report' : 'tables');
    if (e.key === 'f' || e.key === 'F') Full.toggle();
  });
}
