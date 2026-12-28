/* Sitzungsteilnahme im selben Schulkontext. Die Lehrkraftansicht bleibt montiert. */
'use strict';
function sessionJoinItem(trigger, beforeJoin) {
  return [icon('joinCode'), 'Sitzung beitreten', () => joinSession(trigger, beforeJoin)];
}

/** at = Plattform der Sitzung; die lokale Übersicht (local.js) gibt die eigene Seite an, auch wenn ein anderer Session-Server gewählt ist */
function joinSession(trigger, beforeJoin, at = { origin: QZ.origin, host: QZ.host, info: code => api('/api/s/' + code) }) {
  const dialog = h('dialog.join-dialog', { 'aria-label': 'Sitzung beitreten' });
  const title = h('h2', 'Sitzung beitreten');
  const close = h('button.btn.icon.ghost', { type: 'button', 'aria-label': 'Zurück zur Arbeit', title: 'Schließen', onclick: () => dialog.close() }, icon('close'));
  const input = h('input.input', { inputmode: 'numeric', autocomplete: 'off', placeholder: '123 456', maxlength: 7, 'aria-label': 'Sitzungscode' });
  const error = h('div.error-msg', { role: 'alert' });
  const submit = h('button.btn.primary.big.block', { type: 'submit' }, 'Beitreten');
  const scan = h('button.btn.block', { type: 'button', onclick: startScan }, icon('qr'), 'QR-Code scannen');
  const reader = qrReader({ result: enter, error: text => { error.textContent = text; }, open: () => dialog.open,
    change: on => scan.replaceChildren(...(on ? ['Kamera schließen'] : [icon('qr'), 'QR-Code scannen'])) });
  const { choose } = reader;
  const form = h('form', { onsubmit: e => { e.preventDefault(); enter(input.value); } },
    h('p.muted', 'Gib den sechsstelligen Code von ', h('b', at.host), ' ein.'),
    input, error, submit, scan, reader.parts);
  let busy = false;
  const stopScan = reader.stop;
  async function enter(raw) {
    if (busy || !dialog.open) return;
    stopScan();
    const parsed = QuizeQR.parseScan(raw, { dev: true });
    if (parsed.kind === 'join' && parsed.server !== at.origin) {
      error.textContent = 'Dieser QR-Code gehört zu einer anderen Plattform.';
      return;
    }
    if (!['code', 'join'].includes(parsed.kind)) {
      error.textContent = 'Bitte einen sechsstelligen Sitzungscode oder einen QuizE-QR-Code verwenden.';
      return;
    }
    input.value = QuizeQR.formatCode(parsed.code);
    busy = submit.disabled = scan.disabled = choose.disabled = input.disabled = true;
    error.textContent = '';
    try {
      const info = await at.info(parsed.code);
      if (info.ended) throw new Error('Diese Sitzung ist beendet.');
      if (!dialog.open) return;
      await beforeJoin?.();
      if (!dialog.open) return;
      if (info.collect) { location.href = '/bauen.html#/abgeben/' + parsed.code; return; } // Präsentation abgeben (local.js)
      const frame = h('iframe', { title: 'Teilnahme an der Sitzung', src: '/?join=1&c=' + parsed.code,
        allow: 'fullscreen; autoplay', allowfullscreen: true });
      title.textContent = 'Sitzung · ' + input.value;
      dialog.classList.add('in-session');
      form.replaceWith(frame);
      close.focus();
    } catch (e) {
      error.textContent = e.status === 404 ? 'Keine Sitzung mit diesem Code gefunden.' :
        e instanceof TypeError ? 'Keine Verbindung zur Plattform.' : e.message;
      busy = submit.disabled = scan.disabled = choose.disabled = input.disabled = false;
      input.focus(); input.select();
    }
  }
  function startScan() {
    if (reader.on) return stopScan();
    error.textContent = '';
    reader.start();
  }
  input.oninput = () => {
    error.textContent = '';
    input.value = input.value.replace(/\D/g, '').slice(0, 6).replace(/^(\d{3})(\d+)/, '$1 $2');
  };
  const away = () => dialog.close();
  const pause = () => { if (document.hidden) stopScan(); };
  dialog.addEventListener('keydown', e => e.stopPropagation());
  dialog.onclose = () => {
    stopScan();
    window.removeEventListener('hashchange', away);
    document.removeEventListener('visibilitychange', pause);
    dialog.remove();
    trigger.focus({ preventScroll: true });
  };
  window.addEventListener('hashchange', away);
  document.addEventListener('visibilitychange', pause);
  dialog.append(h('header', title, close), form);
  document.body.append(dialog);
  dialog.showModal();
  input.focus();
}
