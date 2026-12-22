// Sosa-Stradonitz numbering: a person is 1, the father of n is 2n and the mother 2n + 1.

import { formatCount, t } from './i18n.js';

// Numbers stay exact well past any real tree, and loops or heavy pedigree collapse stay bounded.
const deepest = 50;
const mostSlots = 20000;

const pedigree = (person, family) => person.node.children
  .find(node => node.tag === 'FAMC' && node.value === family.id)?.children.find(node => node.tag === 'PEDI')?.value.trim().toLowerCase();

/** The family whose parents count for numbering: the one of birth when the file tells them apart. */
export function originFamily(project, id) {
  const person = project.people.get(id);
  const families = [...(person?.families ?? [])].filter(family => family.children.has(id) && family.parents.size);
  return families.find(family => !['adopted', 'foster', 'sealing'].includes(pedigree(person, family))) ?? families[0] ?? null;
}

/** { father, mother }, each an id or null. Sex decides; otherwise the order in the family does. */
export function parentsOf(project, id) {
  const [first = null, second = null] = [...(originFamily(project, id)?.parents ?? [])].filter(parent => parent !== id);
  const sex = parent => project.people.get(parent)?.sex;
  const swapped = sex(first) === 'F' && sex(second) !== 'F' || sex(second) === 'M' && sex(first) !== 'M';
  return swapped ? { father: second, mother: first } : { father: first, mother: second };
}

/**
 * Ancestors in numbering order: { number, id, generation, first }. Generation 1 is the root.
 * An ancestor reached twice has a second entry whose `first` is the number met before.
 */
export function ancestorSlots(project, rootId, generations = deepest) {
  if (!project.people.has(rootId)) return [];
  const slots = [{ number: 1, id: rootId, generation: 1, first: null, line: null }];
  const met = new Map([[rootId, 1]]);
  const limit = Math.min(generations, deepest);
  for (const slot of slots) {
    if (slot.generation >= limit || slots.length >= mostSlots) continue;
    const { father, mother } = parentsOf(project, slot.id);
    [father, mother].forEach((id, side) => {
      if (!id) return;
      // A person who is their own ancestor is an error in the file: stop there.
      for (let below = slot; below; below = below.line) if (below.id === id) return;
      const number = slot.number * 2 + side;
      slots.push({ number, id, generation: slot.generation + 1, first: met.get(id) ?? null, line: slot });
      if (!met.has(id)) met.set(id, number);
    });
  }
  return slots.map(({ line, ...slot }) => slot);
}

/** Map of person id to all their Sosa numbers, smallest first. */
export function sosaNumbers(project, rootId) {
  const numbers = new Map();
  for (const { id, number } of ancestorSlots(project, rootId)) {
    if (numbers.has(id)) numbers.get(id).push(number);
    else numbers.set(id, [number]);
  }
  return numbers;
}

/** How much of each generation is known: [{ generation, found, possible }]. */
export function ancestorCoverage(slots) {
  const rows = [];
  for (const { generation } of slots) {
    rows[generation - 1] ??= { generation, found: 0, possible: 2 ** (generation - 1) };
    rows[generation - 1].found++;
  }
  return rows;
}

const names = ['', t`Personne de départ`, t`Parents`, t`Grands-parents`, t`Arrière-grands-parents`];
export const generationName = generation => names[generation] ?? t`Arrière-grands-parents (${generation - 3}e degré)`;

export const formatNumber = number => formatCount(number).replace(/\s/g, '\u00a0');
