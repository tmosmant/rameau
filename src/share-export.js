import { nameKey, namedRoles, pointedId } from './gedcom.js';

// The copy of a tree meant for other people: without what the file marks as confidential (RESN).
// Used by the export for sharing, and by the Worker for the guests of an online tree.

const memberTags = new Set(['HUSB', 'WIFE', 'PART', 'CHIL']);
/** Records that stand on their own. The others (notes, sources, documents…) only matter through what cites them. */
const ownRecords = new Set(['HEAD', 'TRLR', 'INDI', 'FAM', 'SUBM', 'SUBN']);

// GEDCOM 7 allows a list ("CONFIDENTIAL, LOCKED"); GEDCOM 5.5.1 also has "privacy".
export const isConfidential = node => node.children.some(child => child.tag === 'RESN' && /\b(?:confidential|privacy)\b/i.test(child.value));

export function hasConfidential(project) {
  const pending = [...project.roots];
  while (pending.length) {
    const node = pending.pop();
    if (isConfidential(node)) return true;
    for (const child of node.children) pending.push(child);
  }
  return false;
}

function citedIds(roots, follow) {
  const cited = new Set();
  const pending = roots.slice();
  while (pending.length) {
    const node = pending.pop();
    const id = pointedId(node.value);
    if (id && !cited.has(id)) {
      cited.add(id);
      const target = follow?.get(id);
      if (target) pending.push(target);
    }
    for (const child of node.children) pending.push(child);
  }
  return cited;
}

/**
 * Returns { roots, people, details }: the records to export, and how many profiles and pieces of
 * information were left out. What pointed at a removed record goes too, as do the notes, sources and
 * documents that nothing else cites, and the couple's own events when one of the partners is removed.
 */
export function shareableCopy(project) {
  let roots = structuredClone(project.roots);
  const dropped = new Set();
  let people = 0;
  let details = 0;
  roots = roots.filter(record => {
    if (!isConfidential(record)) return true;
    if (record.id) dropped.add(record.id);
    if (record.tag === 'INDI') people++;
    else details++;
    return false;
  });
  const namesDropped = (node) => namedRoles.has(node.tag) && dropped.has(project.peopleByName.get(nameKey(node.value))?.id);
  const prune = node => {
    node.children = node.children.filter(child => {
      if (isConfidential(child)) {
        details++;
        return false;
      }
      if (dropped.has(child.value.trim()) || namesDropped(child)) return false;
      prune(child);
      return true;
    });
  };
  const citedBefore = citedIds(project.roots);
  const lostPartner = family => [...project.families.get(family.id)?.parents ?? []].some(id => dropped.has(id));
  for (let before = -1; before !== dropped.size;) {
    before = dropped.size;
    roots.forEach(prune);
    roots = roots.filter(record => {
      if (record.tag !== 'FAM' || !record.id) return true;
      if (lostPartner(record)) record.children = record.children.filter(child => memberTags.has(child.tag));
      const touched = record.children.length < project.records.get(record.id).children.length;
      const useless = touched && record.children.length < 2 && record.children.every(child => memberTags.has(child.tag));
      if (useless) dropped.add(record.id);
      return !useless;
    });
    const records = new Map(roots.filter(record => record.id).map(record => [record.id, record]));
    const retained = record => ownRecords.has(record.tag) || !citedBefore.has(record.id);
    // Reachability from retained records also removes private notes that only cite one another.
    const cited = citedIds(roots.filter(retained), records);
    roots = roots.filter(record => {
      if (retained(record) || cited.has(record.id)) return true;
      dropped.add(record.id);
      return false;
    });
  }
  return { roots, people, details };
}
