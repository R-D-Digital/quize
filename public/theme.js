/* Hell/Dunkel schon vor dem ersten Bild setzen (gleiche Regel wie applyTheme in shared.js), sonst blitzt beim Laden die helle Seite auf */
try { document.documentElement.dataset.theme = JSON.parse(localStorage.getItem('ms:theme')) === 'dark' ? 'dark' : 'light'; } catch { /* Standard ist hell */ }

/* Von der App-Startseite geöffnet (?look=dark): Das Ladebild bleibt so hell oder dunkel wie dort, bis es sich auflöst (splash.js) */
{
  const q = new URLSearchParams(location.search), look = q.get('look');
  if (look === 'dark' || look === 'light') {
    document.documentElement.dataset.splash = look;
    q.delete('look'); // gilt nur für dieses eine Laden
    history.replaceState(history.state, '', location.pathname + (q.size ? '?' + q : '') + location.hash);
  }
}

/* Vorschau im Editor (Mitmachen-Seite im Rahmen, PREVIEW in student.js): ohne Ladebild */
if (window.parent !== window && new URLSearchParams(location.search).has('preview')) document.documentElement.classList.add('splash-skip');
