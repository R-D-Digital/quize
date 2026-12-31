/* QR-Codes mit der Kamera oder aus einem Bild lesen: Beitritt in der Übersicht (join-session.js), auf der Startseite (student.js) und
 * auf dem Startbildschirm der App (app/launcher). Überall derselbe Leser, ohne Google-Dienste.
 * Der Leser (vendor/jsqr) lädt erst beim ersten Scan. Bilder verlassen das Gerät nicht. */
'use strict';
/** result(Text) je erkanntem Code; es wird weitergelesen, bis stop() kommt. error(Text) zeigt Meldungen ('' = keine), change(an) meldet die Kamera,
 *  open() = Fenster noch offen. parts = Video, Dateifeld und „QR-Code aus Bild lesen“ zum Einsetzen */
function qrReader({ result, error, change = () => {}, open }) {
  const video = h('video', { playsinline: true, muted: true, hidden: true });
  const photo = h('input', { type: 'file', accept: 'image/*', hidden: true });
  const choose = h('button.linkish', { type: 'button', onclick: () => photo.click() }, 'QR-Code aus Bild lesen');
  const canvas = document.createElement('canvas');
  let stream = null, timer, attempt = 0, near = false;
  function stop() {
    attempt++;
    clearTimeout(timer);
    stream?.getTracks().forEach(track => track.stop());
    stream = null;
    video.srcObject = null;
    video.hidden = true;
    change(false);
  }
  /** part < 1: nur die Bildmitte, dafür schärfer – für Codes, die weit weg am Beamer stehen */
  function read(source, w, h, part = 1) {
    if (!w || !h) return;
    const side = Math.min(w, h) * part, cw = part < 1 ? side : w, ch = part < 1 ? side : h;
    const scale = Math.min(1, (source === video ? 720 : 1800) / Math.max(cw, ch));
    canvas.width = Math.round(cw * scale);
    canvas.height = Math.round(ch * scale);
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(source, (w - cw) / 2, (h - ch) / 2, cw, ch, 0, 0, canvas.width, canvas.height);
    const image = ctx.getImageData(0, 0, canvas.width, canvas.height);
    return window.jsQR(image.data, image.width, image.height)?.data;
  }
  function poll() {
    if (!stream || !open()) return;
    const raw = video.readyState >= 2 && read(video, video.videoWidth, video.videoHeight, near ? .5 : 1);
    near = !near; // abwechselnd ganzes Bild und Mitte
    if (raw) result(raw);
    if (stream) timer = setTimeout(poll, 180);
  }
  async function start() {
    const token = ++attempt;
    try {
      if (!navigator.mediaDevices?.getUserMedia) throw new Error();
      const camera = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } }, audio: false });
      if (token !== attempt || !open()) { camera.getTracks().forEach(t => t.stop()); return; }
      stream = camera;
      video.srcObject = stream;
      video.hidden = false;
      change(true);
      await Promise.all([video.play(), qrDecoder()]);
      if (token === attempt) poll();
    } catch {
      if (token !== attempt) return;
      stop();
      error('Kamera nicht verfügbar. Erlaube den Kamerazugriff oder wähle ein Bild.');
    }
  }
  photo.onchange = async () => {
    const file = photo.files[0];
    if (!file) return;
    stop();
    error('');
    photo.value = '';
    const src = URL.createObjectURL(file);
    try {
      const img = new Image();
      img.src = src;
      await Promise.all([img.decode(), qrDecoder()]);
      const raw = read(img, img.naturalWidth, img.naturalHeight);
      if (raw) return result(raw);
      error('Kein QR-Code im Bild gefunden.');
    } catch { error('Das Bild konnte nicht gelesen werden.'); }
    finally { URL.revokeObjectURL(src); }
  };
  return { start, stop, choose, parts: [video, photo, choose], get on() { return !!stream; } };
}
let qrLoading = null;
function qrDecoder() {
  if (window.jsQR) return Promise.resolve();
  return qrLoading ||= new Promise((resolve, reject) => {
    document.head.append(h('script', { src: platformAsset('/vendor/jsqr/dist/jsQR.js'), onload: resolve,
      onerror: () => { qrLoading = null; reject(new Error()); } }));
  });
}
/** Sitzungscode dieser Plattform? → { value } oder { error } */
function qrSessionCode(raw) {
  const parsed = QuizeQR.parseScan(raw, { dev: true });
  if (parsed.kind === 'join' && parsed.server !== QZ.origin) return { error: 'Dieser QR-Code gehört zu einer anderen Plattform.' };
  if (!['code', 'join'].includes(parsed.kind)) return { error: 'Bitte einen sechsstelligen Sitzungscode oder einen QuizE-QR-Code verwenden.' };
  return { value: { code: parsed.code, k: parsed.key || '' } };
}
/** Eigenes Fenster mit Kamera: check(Text) prüft jeden gelesenen Code, done(Wert) nach dem ersten passenden */
function qrScanDialog(done, check = qrSessionCode) {
  const back = document.activeElement;
  const dialog = h('dialog.join-dialog', { 'aria-label': 'QR-Code scannen' });
  const error = h('div.error-msg', { role: 'alert' });
  const reader = qrReader({ open: () => dialog.open, error: (text) => { error.textContent = text; }, result: (raw) => {
    const found = check(raw);
    if (found.error) error.textContent = found.error;
    else { dialog.close(); done(found.value); }
  } });
  const pause = () => { if (document.hidden) reader.stop(); };
  dialog.onclose = () => { reader.stop(); document.removeEventListener('visibilitychange', pause); dialog.remove(); back?.focus?.({ preventScroll: true }); };
  document.addEventListener('visibilitychange', pause);
  dialog.append(h('header', h('h2', 'QR-Code scannen'), h('button.btn.icon.ghost', { type: 'button', title: 'Schließen', 'aria-label': 'Schließen', onclick: () => dialog.close() }, icon('close'))),
    h('div.qr-box', reader.parts, error));
  document.body.append(dialog);
  dialog.showModal();
  reader.start();
}
