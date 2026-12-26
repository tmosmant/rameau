// Runs before the page shows. index.html holds the text of the home page, for search engines and first visits:
// it must not flash when the address, or a tree already open on this device, leads elsewhere.
// It also tells the browsers too old for the application, which must be able to read this file: no recent syntax here.
(function () {
  // What the application cannot open without: Chrome 98, Firefox 94, Safari 16.4.
  var recent = Object.hasOwn && window.structuredClone && [].findLast;
  try { new RegExp('(?<!a)b'); } catch (error) { recent = false; }
  if (!recent) {
    document.documentElement.className = 'outdated';
    document.addEventListener('DOMContentLoaded', function () {
      var texts = {
        fr: 'Ton navigateur est trop ancien pour ouvrir Rameau. Mets-le à jour, ou utilise un autre appareil.',
        en: 'Your browser is too old to open Rameau. Update it, or use another device.',
        es: 'Tu navegador es demasiado antiguo para abrir Rameau. Actualízalo o usa otro dispositivo.'
      };
      var code = String(navigator.language).slice(0, 2);
      var notice = document.getElementById('welcome-notice');
      notice.lang = texts[code] ? code : 'en';
      notice.textContent = texts[notice.lang];
      notice.hidden = false;
    });
    return;
  }
  var fresh = /^\/(?:bienvenue)?$/.test(location.pathname) && !location.search && !location.hash;
  try {
    if (localStorage.getItem('rameau-active-tree') || localStorage.getItem('rameau-account')) fresh = false;
    // The text of index.html is in French.
    if (/^(en|es)$/.test(localStorage.getItem('rameau-language'))) fresh = false;
  } catch (error) { /* Browser storage is optional. */ }
  if (location.hostname === 'rameau.mosmant.fr') fresh = false;
  document.documentElement.className = fresh ? 'fresh' : 'app';
})();
