import { t } from './i18n.js';

// What is new in Rameau, told once to those who already used it. The newest comes first; its id is kept on the device
// once read, so a new entry with a new id shows the window again. Only for what is worth interrupting someone.

export const news = [
  {
    id: '2026-12-25-fiche-confirmee', date: '2026-12-25', title: t`Fiche confirmée`,
    text: t`Tu peux marquer une fiche comme confirmée, une fois que tu l’as vérifiée.`,
    points: [
      [t`Visible dans l’arbre`, t`Une coche s’affiche sur la personne.`],
      [t`Gardée dans le GEDCOM`, t`Elle est exportée avec l’arbre et relue à l’import.`],
    ],
    more: t`Pour confirmer une fiche : ouvre-la, clique sur « Modifier », puis coche « Fiche confirmée ».`,
  },
  {
    id: '2026-12-24-import', date: '2026-12-24', title: t`Compléter ton arbre avec un fichier`,
    text: t`Un fichier GEDCOM, celui d’un cousin par exemple, peut maintenant s’ajouter à l’arbre ouvert.`,
    points: [
      [t`Sans tout recommencer`, t`Rameau reconnaît les personnes déjà dans ton arbre, complète leurs fiches et te demande en cas de doute. L’ajout s’annule en un clic.`],
      [t`Des dates mieux lues`, t`Les dates écrites en toutes lettres, en français ou en anglais, sont comprises et uniformisées.`],
      [t`Moins de doublons`, t`Les personnes que le fichier contient deux fois sont réunies, avec leurs unions.`],
    ],
    actions: [{ screen: 'import', label: t`Importer un fichier` }],
  },
  {
    id: '2026-12-24-partage', date: '2026-12-24', title: t`Partager ton arbre`,
    text: t`Un arbre enregistré dans ton compte se partage en entier. Tu choisis pour chaque personne :`,
    points: [
      [t`Lecture seule`, t`Elle voit l’arbre, sauf les fiches confidentielles.`],
      [t`Partage total`, t`Elle voit tout, et peut aussi modifier les fiches et les photos.`],
    ],
    more: t`Pour partager : clique sur le nom de l’arbre, puis sur « Partager… ».`,
  },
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
