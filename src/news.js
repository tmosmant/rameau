import { t } from './i18n.js';

// What is new in Rameau, told once to those who already used it. The newest comes first; its id is kept on the device
// once read, so a new entry with a new id shows the window again. Only for what is worth interrupting someone.

export const news = [
  {
    id: '2026-12-23-recherche', date: '2026-12-23', title: t`Chercher un ancêtre en ligne`,
    text: t`Un bouton sur chaque fiche peut maintenant ouvrir Geneanet, FamilySearch ou Ancestry, avec le nom, les dates et le lieu déjà remplis.`,
    more: t`C’est désactivé au départ : choisis les sites qui t’intéressent dans les réglages.`,
    action: { settings: 'online-search', label: t`Choisir mes sites` },
  },
];

const key = 'rameau-news';

export function newsRead() {
  try { localStorage.setItem(key, news[0].id); } catch { /* Browser storage is optional. */ }
}

/** Whether something is new for this visitor. Someone who comes for the first time has nothing to catch up on. */
export function unreadNews(newcomer) {
  let read;
  try { read = localStorage.getItem(key); } catch { return false; }
  if (read === news[0].id) return false;
  if (newcomer && !read) newsRead();
  return !newcomer;
}
