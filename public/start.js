// Runs before the page shows. index.html holds the text of the home page, for search engines and first visits:
// it must not flash when the address, or a tree already open on this device, leads elsewhere.
(function () {
  var fresh = /^\/(?:bienvenue)?$/.test(location.pathname) && !location.search && !location.hash;
  try {
    if (localStorage.getItem('rameau-active-tree') || localStorage.getItem('rameau-account')) fresh = false;
    // The text of index.html is in French.
    if (/^(en|es)$/.test(localStorage.getItem('rameau-language'))) fresh = false;
  } catch (error) { /* Browser storage is optional. */ }
  if (location.hostname === 'rameau.mosmant.fr') fresh = false;
  document.documentElement.className = fresh ? 'fresh' : 'app';
})();
