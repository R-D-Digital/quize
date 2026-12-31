/* Einsammeln per QR-Code, Seite der Lehrkraft (Server: collect.js, Abgeben: local.js):
 * Einrichten mit Zielordner, danach QR-Code und die Liste der angekommenen Kopien. */
'use strict';

/** Einrichten: Ordner für die Kopien wählen (vorgewählt ist der offene) oder einen neuen anlegen */
function collectDialog({ dirs, dir }) {
  modal((close) => {
    const rows = [{ id: null, name: ROOT_NAME, depth: 0 }, ...dirFlat(dirs)];
    let pick = rows.some((r) => r.id === dir) ? dir : null;
    let created = null; // schon angelegter neuer Ordner (falls der Start danach scheitert)
    const list = h('div.move-tree.col-tree', { 'data-tour': 'col.dir', role: 'listbox', 'aria-label': 'Ordner für die Kopien' });
    const name = h('input.input', { maxlength: 60, placeholder: 'z. B. Referate 7b', autocomplete: 'off' });
    const newLabel = h('span');
    const err = h('div.error-msg', { role: 'alert' });
    const ok = h('button.btn.primary', { 'data-tour': 'col.start', type: 'submit' }, icon('qr'), ' Einsammeln starten');
    const draw = () => {
      const focused = list.contains(document.activeElement);
      list.replaceChildren(...rows.map((r) => h('button.move-row' + (r.id === pick ? '.on' : ''), {
        type: 'button', role: 'option', 'aria-selected': String(r.id === pick), autofocus: r.id === pick, style: { '--d': r.depth }, onclick: () => { pick = r.id; draw(); },
      }, r.id ? folderIcon(false) : h('span.dir-ic.home', { 'aria-hidden': 'true' }, icon('home')), h('span', r.name))));
      newLabel.textContent = `Neuer Ordner in „${rows.find((r) => r.id === pick).name}“ (optional)`;
      const on = list.querySelector('.on');
      if (on) on.scrollIntoView({ block: 'nearest' });
      if (focused) on.focus();
    };
    const form = h('form', { novalidate: true, onsubmit: async (e) => {
      e.preventDefault();
      err.textContent = '';
      ok.disabled = true;
      try {
        const n = name.value.trim();
        if (n && !(created && created.name === n && created.parent === pick)) {
          created = await api('/api/dirs', { body: { name: n, parent: pick } });
          if (dashCache) dashCache.dirs.push(created);
        }
        const { code } = await api('/api/collects', { body: { dir: n ? created.id : pick } });
        close();
        go('#/collect/' + code);
      } catch (er) { err.textContent = er.message; ok.disabled = false; }
    } },
      h('p.muted', { style: { margin: '-4px 0 14px' } }, 'Die Teilnehmenden scannen einen QR-Code, wählen eine Präsentation aus der QuizE-App oder von ihrem Gerät und senden dir eine Kopie. Ein Konto brauchen sie nicht.'),
      h('b.col-h', 'Kopien speichern in'), list,
      h('label.field', { 'data-tour': 'col.new' }, newLabel, name), err,
      h('div.row-between', { style: { justifyContent: 'flex-end' } }, h('button.btn', { type: 'button', onclick: close }, 'Abbrechen'), ok));
    draw();
    return [h('h2', icon('mailbox'), ' Präsentationen einsammeln'), form];
  }, { tour: 'collect' });
}

/** Laufende Sammlung: QR-Code für die Klasse, daneben alles, was angekommen ist */
async function collectHost(code) {
  const link = joinLink(code);
  let qrBox, joinK = '';
  const count = h('span.lc-count', '0');
  const list = h('div.col-list', { 'data-tour': 'colh.list', 'aria-live': 'polite' }, h('div.spinner'));
  const where = h('p.muted.col-where');
  const endBtn = h('button.btn', { 'data-tour': 'colh.end', onclick: end }, icon('lock'), ' Einsammeln beenden');
  let st = null, dirs = dashCache ? dashCache.dirs : [], done = false;
  const seen = new Set();
  const dirName = (d) => (dirs.find((x) => x.id === d) || { name: ROOT_NAME }).name;
  view(topbar(null, 'collecthost'), h('main.t-wrap.col-host',
    h('div.row-between.col-head', h('button.btn.ghost', { onclick: () => go(dirHash(st ? st.dir : lastDir)) }, icon('arrowLeft'), ' Übersicht'), endBtn),
    h('div.col-grid',
      h('section.card.col-join', { 'data-tour': 'colh.qr' },
        h('h1', 'Präsentation abgeben'),
        qrBox = h('div.col-qr', qrSvg(link, { ecc: 'M', margin: 2 })),
        h('p', 'Scannen oder in der QuizE-App und auf ', h('b', QZ.host), ' eingeben:'),
        h('div.col-code', { 'aria-label': 'Code ' + formatCode(code) }, formatCode(code))),
      h('section.card.col-in', h('h2', 'Angekommen ', count), where, list))));
  async function end() {
    if (!(await confirmBox('Einsammeln beenden? Danach kann niemand mehr etwas abgeben. Die Kopien bleiben in deinem Ordner.', 'Beenden', { safe: true }))) return;
    try { await api(`/api/collects/${code}/end`, { method: 'POST' }); finish(); } catch (e) { toast(e.message, 'error'); }
  }
  function finish() {
    if (done) return;
    done = true;
    toast('Einsammeln beendet', 'ok');
    go(dirHash(st ? st.dir : lastDir));
  }
  function draw() {
    if (st.joinKey && st.joinKey !== joinK) qrBox.replaceChildren(qrSvg(joinLink(code, joinK = st.joinKey), { ecc: 'M', margin: 2 })); // Schlüssel kommt mit dem ersten Stand
    lastDir = st.dir;
    count.textContent = String(st.items.length);
    const until = new Date(st.endsAt).toLocaleString('de-DE', { weekday: 'short', hour: '2-digit', minute: '2-digit' });
    where.replaceChildren('Kopien landen in „', h('b', dirName(st.dir)), `“. Endet automatisch am ${until}.`);
    const first = !seen.size && !list.querySelector('.col-item');
    list.replaceChildren(...(st.items.length ? st.items.map((x) => {
      const id = x.sid + x.at, fresh = !seen.has(id) && !first;
      seen.add(id);
      return h('button.col-item' + (fresh ? '.new' : ''), { type: 'button', title: 'Im Editor öffnen', onclick: () => go('#/edit/' + x.sid) },
        h('span.col-who', h('b', x.name), h('span', plain(x.title))),
        h('small', `${x.again ? 'erneut abgegeben · ' : ''}${nOf(x.count, 'Element', 'Elemente')} · ${new Date(x.at).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' })}`));
    }) : [h('p.muted.col-none', 'Noch nichts angekommen. Sobald jemand abgibt, erscheint die Präsentation hier.')]));
  }
  // gibt es die Sammlung noch? (z. B. alter Link, abgelaufen)
  try {
    const [own, dl] = await Promise.all([api('/api/collects'), api('/api/dirs')]);
    dirs = dl;
    if (!own.some((c) => c.code === code)) { toast('Diese Sammlung ist beendet.'); return go(dirHash(lastDir)); }
  } catch (e) { toast(e.message, 'error'); return go(dirHash(lastDir)); }
  if (!endBtn.isConnected) return; // inzwischen woanders
  const es = liveStream(`/api/collects/${code}/stream`, (m) => { if (m.ended) return finish(); st = m; draw(); });
  cleanup.push(() => es.close());
}
