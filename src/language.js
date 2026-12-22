import { languages, setLanguage } from './i18n.js';

// Which language the application opens in. It is chosen once, before anything else loads: changing it loads the page again.

const key = 'rameau-language';
const dictionaries = { en: () => import('./lang/en.js'), es: () => import('./lang/es.js') };

function stored(name) {
  try { return localStorage.getItem(name); } catch { return null; }
}
export function savedLanguage() {
  const saved = stored(key);
  return Object.hasOwn(languages, saved ?? '') ? saved : null;
}
export function saveLanguage(code) {
  try { localStorage.setItem(key, code); } catch { /* Browser storage is optional. */ }
}

/** The first language of the browser that Rameau speaks; English for the others. */
export const browserLanguage = (wanted = navigator.languages) =>
  wanted.map(code => code.toLowerCase().split('-')[0]).find(code => Object.hasOwn(languages, code)) ?? 'en';

/** The home page is in French, as search engines know it, until a visitor chooses. */
const onHome = ({ pathname, search }) => /^\/(?:bienvenue)?$/.test(pathname) && !/^\?(?:creer|ouvrir)\b/.test(search);

function pickLanguage() {
  const saved = savedLanguage();
  if (saved) return saved;
  // Rameau was in French only: those who already use it keep it that way.
  if (stored('rameau-active-tree') || stored('rameau-account')) return 'fr';
  return onHome(location) ? 'fr' : browserLanguage();
}

export async function loadLanguage(code = pickLanguage()) {
  setLanguage(code, (await dictionaries[code]?.())?.default);
}
