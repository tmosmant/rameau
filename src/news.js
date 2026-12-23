import { t } from './i18n.js';

// What is new in Rameau, told once to those who already used it. The newest comes first; its id is kept on the device
// once read, so a new entry with a new id shows the window again. Only for what is worth interrupting someone.

export const news = [
  {
    id: '2026-12-24-pistes', date: '2026-12-24', title: t`Chercher un ancêtre`,
    text: t`Rameau t’aide maintenant à retrouver ce qui manque à ton arbre.`,
    points: [
      [t`À chercher`, t`Dans les outils : les hommes de l’arbre qui sont peut-être Morts pour la France en 14-18, puis ce qui manque à chaque ancêtre et le site où le trouver.`],
      [t`Décès depuis 1970`, t`Une fiche retrouve la personne dans le fichier de l’INSEE, et se complète en un clic.`],
      [t`Presse ancienne`, t`Les journaux de Gallica qui citent la personne s’affichent dans sa fiche.`],
      [t`Recensements, Geneanet, FamilySearch et Ancestry`, t`Ils s’ouvrent avec le nom déjà rempli.`],
    ],
    more: t`Les recherches des fiches sont désactivées au départ : choisis celles qui t’intéressent dans les réglages.`,
    actions: [{ tool: 'leads', label: t`Voir ce qu’il y a à chercher` }, { settings: 'online-search', label: t`Choisir mes recherches` }],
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
