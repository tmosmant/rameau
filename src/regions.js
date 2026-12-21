import { sortDay } from './dates.js';
import { eventField } from './events.js';
import { formatPlace, nameKey } from './gedcom.js';

// Savoy only became French for good in 1860: people who lived there have another history before.
const savoyard = /\bsavoie\b|\bmont blanc\b|\b7[34](?:\d{3})?\b/;
// Cent Familles users also type remarks in the place: "22 ans en 1806", "DCD avant 1853".
const remark = /\b(?:\d+ (?:ans?|mois)|dcd|avant|acte|vivante?|\d{4})\b/;
const partsOf = place => String(place ?? '').replace(/[()]/g, ',').split(',').map(nameKey).filter(Boolean);
const knownTowns = new WeakMap();

// Many places are written without their department: a town named with it elsewhere in the tree is recognized.
function savoyTowns(project) {
  let towns = knownTowns.get(project);
  if (!towns) {
    knownTowns.set(project, towns = new Set());
    for (const { node } of [...project.people.values(), ...project.families.values()]) {
      for (const event of node.children) {
        const parts = partsOf(eventField(event, 'PLAC'));
        if (parts.length > 1 && parts.some(part => savoyard.test(part))) {
          for (const part of parts) if (!savoyard.test(part) && !/\d/.test(part)) towns.add(part);
        }
      }
    }
  }
  return towns;
}

/** 'savoy', 'france' (anywhere else), or null when the place does not tell. */
export function regionOf(project, place) {
  const parts = partsOf(formatPlace(place));
  if (!parts.length) return null;
  if (parts.some(part => savoyard.test(part))) return 'savoy';
  if (parts.some(part => remark.test(part))) return null;
  // A town alone says nothing, unless the tree names its department elsewhere.
  if (parts.length === 1) return savoyTowns(project).has(parts[0]) ? 'savoy' : null;
  return 'france';
}

/**
 * Where a life took place, from the places of the person's own events and of their children's births:
 * [{ start, region }], in order, the first one standing for everything before it.
 */
export function regionsLived(project, { entries, undated }) {
  const located = list => list.map(entry => ({ start: entry.date ? sortDay(entry.date) : -Infinity, region: regionOf(project, entry.place) }))
    .filter(item => item.region);
  const home = located([...undated, ...entries].filter(entry => entry.home));
  // Without any, the relatives' places are the best guess.
  const known = home.length ? home : located(entries).slice(0, 1);
  if (!known.length) return [{ start: -Infinity, region: 'france' }];
  known.sort((a, b) => a.start - b.start);
  known[0] = { ...known[0], start: -Infinity };
  return known.filter((item, index) => !index || item.region !== known[index - 1].region);
}

export const regionAt = (regions, day) => regions.findLast(item => item.start <= day)?.region ?? regions[0].region;
