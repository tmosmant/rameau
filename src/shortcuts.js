// Keyboard shortcuts: the table shown by the help, and what each key does.

import { t } from './i18n.js';

/** Groups for the help window: [title, [[keys, what it does], …]]. */
export const shortcutHelp = [
  [t`Partout`, [[['/'], t`Rechercher une personne`], [['M'], t`Ouvrir le menu des arbres`], [['N'], t`Ajouter une personne`], [['Ctrl', 'P'], t`Imprimer ou créer un PDF`], [['?'], t`Afficher cette aide`], [[t`Échap`], t`Fermer la fenêtre`]]],
  [t`Dans l’arbre`, [[['←', '↑', '→', '↓'], t`Aller à la personne voisine`], [[t`Maj`, '← ↑ → ↓'], t`Déplacer la vue`], [[t`Entrée`], t`Ouvrir sa fiche`], [['E'], t`Modifier sa fiche`], [['C'], t`Les proches`], [['A'], t`Vue des ancêtres`], [['T'], t`Tout l’arbre`], [['+', '−'], t`Zoomer, dézoomer`], [['0'], t`Recentrer`], [['X'], t`Plein écran`]]],
  [t`Dans une fiche`, [[['E'], t`Modifier`], [['F'], t`Frise`], [['C'], t`Centrer l’arbre sur la personne`], [['P'], t`Chercher un lien de parenté`], [['Ctrl', 'S'], t`Enregistrer les modifications`]]],
  [t`Outils`, [[['D'], t`Dates à fêter`], [['P'], t`Lien de parenté`], [['V'], t`Vérification`], [['R'], t`À chercher`], [['L'], t`Listes`], [['S'], t`Statistiques`], [['H'], t`Historique`]]],
];

const toolKeys = { d: 'dates', p: 'kinship', v: 'checks', r: 'leads', l: 'lists', s: 'stats', h: 'history' };
const treeKeys = { c: 'centred', a: 'ancestors', t: 'full', '+': 'zoomIn', '=': 'zoomIn', '-': 'zoomOut', '−': 'zoomOut', x: 'fullscreen', e: 'edit', enter: 'open' };
const profileKeys = { e: 'edit', f: 'timeline', c: 'centre', p: 'kinship' };
const arrows = { arrowleft: 'left', arrowright: 'right', arrowup: 'up', arrowdown: 'down' };

/**
 * The action of a key press, or null: { name, value }.
 * place: 'tree', 'person', 'tools', 'edit' or '' for any other window; typing: the focus is in a field.
 * On a French keyboard the digits need Shift, so 0 is also read from the position of its key.
 */
export function shortcutFor({ key, code = '', ctrlKey, metaKey, altKey, shiftKey }, place, typing) {
  // The browser sends key presses without a key when it fills in a field by itself.
  if (!key) return null;
  const letter = key.toLowerCase();
  if ((ctrlKey || metaKey) && !altKey) return place === 'edit' && letter === 's' && !shiftKey ? { name: 'save' } : null;
  if (altKey || typing) return null;
  if (key === '?') return ['tree', 'person', 'tools'].includes(place) ? { name: 'help' } : null;
  if (place === 'tools') return toolKeys[letter] ? { name: 'tool', value: toolKeys[letter] } : null;
  if (place === 'person') return profileKeys[letter] ? { name: `person-${profileKeys[letter]}` } : null;
  if (place !== 'tree') return null;
  if (key === '0' || code === 'Digit0' || code === 'Numpad0') return { name: 'fit' };
  if (arrows[letter]) return { name: shiftKey ? 'pan' : 'move', value: arrows[letter] };
  if (letter === '/') return { name: 'search' };
  if (letter === 'm') return { name: 'trees' };
  if (letter === 'n') return { name: 'new' };
  if (treeKeys[letter]) return { name: treeKeys[letter] };
  return toolKeys[letter] ? { name: 'tool', value: toolKeys[letter] } : null;
}

const directions = { left: [-1, 0], right: [1, 0], up: [0, -1], down: [0, 1] };

/** The nearest person in a direction, relatives first: positions maps ids to the corner of their card. */
export function neighbour(positions, from, direction, relatives = new Set()) {
  const start = positions.get(from);
  if (!start) return null;
  const [dx, dy] = directions[direction];
  const middle = ({ x, y, width = 0, height = 0 }) => [x + width / 2, y + height / 2];
  const [x0, y0] = middle(start);
  let best = null;
  for (const [id, position] of positions) {
    if (id === from) continue;
    const [x, y] = middle(position);
    const along = (x - x0) * dx + (y - y0) * dy;
    const aside = Math.abs((x - x0) * dy) + Math.abs((y - y0) * dx);
    const relative = relatives.has(id);
    // A relative counts even when far to the side, as parents are in a wide tree.
    if (along <= 1 || !relative && aside > along * 1.2) continue;
    const distance = (relative ? 0 : 1e6) + along + aside * (relative ? 0.2 : 2);
    if (!best || distance < best.distance) best = { id, distance };
  }
  return best?.id ?? null;
}
