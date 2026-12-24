import { t } from './i18n.js';
import { buildProject, nameKey, pointedId } from './gedcom.js';
import { diffRecords } from './history.js';
import { editable, familyOverview } from './kinship.js';
import { mediaFolder, storedName, storedNames } from './media.js';
import { finerValue, joinRepeatedEvents, mergeCouple, mergeError, mergePeople, mergeRecords, redirect, richerFirst, sameFamily } from './merge.js';
import { standardizeDates } from './standard-date.js';
import { contradicts, facts, findDuplicates, findLoops, nameParts, nearlySame } from './tree-checks.js';

// Adding a whole file to the open tree. planImport() gets the records of the file ready and looks for the people both
// sides know; addToTree() then builds the resulting tree, as often as the choices change. Neither touches the open tree.

/** What describes the file itself. The open tree has its own. */
const fileRecords = new Set(['HEAD', 'TRLR', 'SUBM', 'SUBN']);
const letters = { INDI: 'I', FAM: 'F', SOUR: 'S', REPO: 'R', OBJE: 'O', NOTE: 'N', SNOTE: 'N' };
/** Shared records, the ones that others cite last. */
const sharedOrder = ['REPO', 'NOTE', 'SNOTE', 'OBJE', 'SOUR'];
const stampTags = new Set(['CHAN', 'CREA']);
const identifierTags = new Set(['UID', '_UID', 'EXID']);
/** From this score on, two people are taken as the same without asking. */
const sureScore = 6;

const isVersion7 = project => Boolean(project.roots.find(record => record.tag === 'HEAD')?.children.find(item => item.tag === 'GEDC')
  ?.children.find(item => item.tag === 'VERS')?.value.trim().startsWith('7.'));

const content = (record, ids) => JSON.stringify([record.value.trim(), ...record.children.filter(child => !stampTags.has(child.tag)).map(function read(node) {
  return [node.tag, ids.get(node.value.trim()) ?? node.value.trim(), ...node.children.map(read)];
})]);

/**
 * The records of the file, ready to live next to those of the tree: ids nobody uses yet, places in the same order, links
 * to missing records left out, and sources, notes or documents the tree already has replaced by its own.
 * Returns { roots, origins }, origins giving the id each record had in the file.
 */
function prepareRecords(base, incoming, earlierNames) {
  const taken = new Set();
  const note = node => {
    if (node.id) taken.add(node.id);
    const target = pointedId(node.value);
    if (target) taken.add(target);
    node.children.forEach(note);
  };
  base.roots.forEach(note);

  // Of two records with the same id, only the last one is part of the tree.
  let roots = structuredClone([...incoming.records.values()].filter(record => !fileRecords.has(record.tag)));
  const known = new Set(roots.map(record => record.id));
  const kept = storedNames(base);
  const noteTag = isVersion7(base) ? 'SNOTE' : 'NOTE';
  const adapt = node => {
    node.children = node.children.filter(child => {
      const target = pointedId(child.value);
      return !target || target.includes(':') || known.has(target);
    });
    for (const child of node.children) {
      if (child.tag === 'PLAC' && base.placesReversed !== incoming.placesReversed) child.value = child.value.split(',').map(part => part.trim()).reverse().join(', ');
      if (child.tag === 'FILE') {
        const earlier = earlierNames.get(storedName(child.value.trim()));
        if (kept.has(earlier)) child.value = mediaFolder + earlier;
      }
      if (['NOTE', 'SNOTE'].includes(child.tag) && pointedId(child.value)) child.tag = noteTag;
      adapt(child);
    }
  };
  for (const record of roots) {
    adapt(record);
    if (['NOTE', 'SNOTE'].includes(record.tag)) record.tag = noteTag;
  }

  const ids = new Map();
  const twins = new Map();
  for (const record of base.roots) if (record.id && sharedOrder.includes(record.tag)) twins.set(record.tag + content(record, ids), record.id);
  const replaced = new Set();
  const rank = record => sharedOrder.indexOf(record.tag);
  for (const record of roots.filter(record => rank(record) >= 0).sort((a, b) => rank(a) - rank(b))) {
    const twin = twins.get(record.tag + content(record, ids));
    if (!twin) continue;
    ids.set(record.id, twin);
    replaced.add(record);
  }
  roots = roots.filter(record => !replaced.has(record));

  const origins = new Map();
  const next = {};
  // Numbers the file keeps are out of reach for the ones that change.
  for (const { id } of roots) if (!taken.has(id)) origins.set(id, id);
  for (const record of roots) {
    if (origins.has(record.id)) continue;
    const letter = letters[record.tag] ?? 'X';
    let id;
    do {
      next[letter] = (next[letter] ?? 0) + 1;
      id = `@${letter}${next[letter]}@`;
    } while (taken.has(id) || origins.has(id));
    origins.set(id, record.id);
    ids.set(record.id, id);
  }
  const rename = node => {
    const target = pointedId(node.value);
    if (ids.has(target)) node.value = ids.get(target);
    node.children.forEach(rename);
  };
  for (const record of roots) {
    if (ids.has(record.id)) record.id = ids.get(record.id);
    record.children.forEach(rename);
  }
  return { roots, origins };
}

const identifiers = person => new Set(person.node.children.filter(child => identifierTags.has(child.tag) && child.value.trim()).map(child => child.value.trim()));

/**
 * The records that are about the same person: [{ id, other, sure, reasons }], each record being in one pair at most.
 * sides(a, b) returns [the record to keep, the other one], or null for a pair that is not to be considered.
 */
function matchPeople(both, sides, origins = new Map()) {
  const codes = new Map([...both.people.values()].map(person => [person.id, identifiers(person)]));
  const candidates = findDuplicates(both, (a, b) => {
    const pair = sides(a, b);
    if (!pair) return false;
    const [mine, theirs] = pair;
    if ([...codes.get(mine)].some(code => codes.get(theirs).has(code))) return { score: 6, reason: t`même identifiant` };
    // A file that comes from this very tree, exported or edited elsewhere, still has its numbers.
    const same = origins.get(theirs) === mine && nameKey(both.people.get(mine).name) === nameKey(both.people.get(theirs).name);
    return same ? { score: 4, reason: t`même numéro de fiche` } : null;
  }).map(({ people: [a, b], score, reasons }) => {
    const [id, other] = sides(a, b);
    return { id, other, score, reasons };
  });

  const relatives = new Map();
  const relativesOf = id => {
    if (!relatives.has(id)) {
      const { origins, unions } = familyOverview(both, id);
      relatives.set(id, [origins.flatMap(item => item.parents), unions.flatMap(item => item.partners), unions.flatMap(item => item.children)]);
    }
    return relatives.get(id);
  };
  // Who is recognised makes their relatives easier to recognise, until nothing more comes out of it.
  const found = new Map();
  const taken = new Set();
  const pairs = [];
  const keep = ({ id, other, reasons }, sure) => {
    found.set(other, id);
    taken.add(id).add(other);
    pairs.push({ id, other, sure, reasons });
  };
  const support = ({ id, other }) => {
    const [mine, theirs] = [relativesOf(id), relativesOf(other)];
    const now = person => found.get(person) ?? person;
    // Parents both share as one record say nothing, since brothers have the same. A shared child does: nobody has two mothers of the same name.
    return theirs.reduce((sum, list, role) => sum + list.filter(person => mine[role].some(own => (role || own !== person) && now(own) === now(person))).length, 0);
  };
  let left = candidates;
  for (;;) {
    left = left.filter(item => !taken.has(item.id) && !taken.has(item.other));
    for (const item of left) item.total = item.score + 3 * support(item);
    left.sort((a, b) => b.total - a.total);
    const totals = new Map();
    for (const { id, other, total } of left) for (const person of [id, other]) totals.set(person, [...totals.get(person) ?? [], total]);
    // Someone else who fits almost as well, such as a brother given the same name, makes it a question.
    const clear = left.filter(({ id, other, total }) => total >= sureScore && [id, other].every(person => {
      const [first, second = 0] = totals.get(person);
      return first === total && total - second >= 2;
    }));
    if (!clear.length) break;
    for (const item of clear) keep(item, true);
  }

  // Relatives whose name is incomplete are recognised by their place next to someone already recognised.
  const entry = id => ({ person: both.people.get(id), ...nameParts(both.people.get(id)), ...facts(both.people.get(id)) });
  const close = (a, b) => !a || !b || nearlySame(a, b);
  const alone = list => list.length === 1 ? list[0] : null;
  for (const pair of pairs) {
    if (!pair.sure) continue;
    const [mine, theirs] = [pair.id, pair.other].map(id => familyOverview(both, id));
    const [own, their] = [mine, theirs].map(({ origins }) => alone(origins.filter(item => item.parents.length))?.parents ?? []);
    const partners = [mine, theirs].map(({ unions }) => alone(unions.filter(item => item.partners.length))?.partners ?? []);
    for (const [ours, others, role] of [[own, their, 'parent'], [...partners, 'partner']]) {
      for (const id of ours) for (const other of others) {
        if (taken.has(id) || taken.has(other)) continue;
        const [a, b] = [entry(id), entry(other)];
        if (contradicts(a, b) || !close(a.surname, b.surname) || !close(a.given[0] ?? '', b.given[0] ?? '')) continue;
        if ([a, b].every(({ given, surname }) => given.length && surname)) continue;
        // Two parents without a sex could be either of them.
        if (role === 'parent' && Math.max(ours.length, others.length) > 1 && !(a.person.sex && a.person.sex === b.person.sex)) continue;
        const { name } = both.people.get(pair.id);
        keep({ id, other, reasons: [role === 'parent' ? t`parent de ${name}` : t`partenaire de ${name}`] }, true);
      }
    }
  }
  for (const item of left) if (!taken.has(item.id) && !taken.has(item.other)) keep(item, false);
  return pairs;
}

/**
 * Compares a file that was just read with the open tree.
 * Returns { base, roots, pairs, … }: pairs lists the people both have, { id, other, sure, reasons }, `other` being the
 * person of the file as found in `both`, a project that holds the two sides without merging anything.
 */
export function planImport(base, incoming, earlierNames = new Map()) {
  const { roots, origins } = prepareRecords(base, incoming, earlierNames);
  const both = buildProject([...base.roots, ...roots]);
  both.placesReversed = base.placesReversed;
  const plan = { base, both, roots, origins, loops: new Set(findLoops(both).flat()) };
  const isNew = id => origins.has(id) && !base.people.has(id);
  plan.pairs = matchPeople(both, (a, b) => isNew(a) === isNew(b) ? null : isNew(a) ? [b, a] : [a, b], origins);
  // Two homonyms mixed up, such as a father and his son, would make someone their own ancestor.
  for (let round = 0; round < 10; round++) {
    const { loops } = addToTree(plan, new Set(plan.pairs.filter(pair => pair.sure)));
    if (!loops.length) break;
    const involved = new Set(loops.flat());
    for (const pair of plan.pairs) if (involved.has(pair.id)) pair.sure = false;
  }
  return plan;
}

/**
 * Adds the file to the tree. same: the pairs of the plan that are one person; preferFile: whether the file is right where
 * the two contradict each other. A more precise date or a more complete name is always taken.
 * Returns { project, added, completed, families, differences, loops, twoOrigins, changed }: ids of the people added and
 * completed, [{ id, label, values: [tree, file] }], and what the merge would break.
 */
export function addToTree({ base, roots: records, origins, loops: knownLoops }, same, preferFile = false) {
  const roots = structuredClone(base.roots);
  const end = roots.findIndex(record => record.tag === 'TRLR');
  roots.splice(end < 0 ? roots.length : end, 0, ...structuredClone(records));
  const byId = new Map(roots.filter(record => record.id).map(record => [record.id, record]));
  const moved = new Map();
  const differences = [];
  for (const { id, other } of same) {
    const rows = mergeRecords(byId.get(id), byId.get(other), {
      placesReversed: base.placesReversed,
      choose: row => finerValue(row.tag, ...row.raw) ?? Number(preferFile),
    });
    for (const { tag, label, values, raw, conflict } of rows) if (conflict && finerValue(tag, ...raw) === null) differences.push({ id, label, values });
    moved.set(other, id);
  }
  let kept = roots.filter(record => !moved.has(record.id));
  redirect(kept, moved);

  const merged = buildProject(kept);
  const isNew = id => origins.has(id) && !base.records.has(id);
  const { addParent, addChild } = editable(kept);
  const folded = new Map();
  const couples = new Map([...merged.families.values()].map(family => [family.id, new Set(family.parents)]));
  for (const family of merged.families.values()) {
    if (!isNew(family.id)) continue;
    const members = [...family.parents, ...family.children];
    const alike = (a, b) => a.size === b.size && [...a].every(id => b.has(id));
    const fits = own => {
      const joined = new Set([...couples.get(own.id), ...family.parents]);
      if (joined.size > 2) return 0;
      const sameId = origins.get(family.id) === own.id;
      const sameCouple = alike(own.parents, family.parents);
      if (sameCouple && family.parents.size && (sameId || !own.children.size && !family.children.size)) return 3;
      return members.some(id => sameFamily(merged, id, own.id, family.id)) ? 1 + Number(sameCouple) : 0;
    };
    const candidates = new Set(members.flatMap(id => [...merged.people.get(id).families]).filter(own => !isNew(own.id)));
    const [own] = [...candidates].map(item => [item, fits(item)]).filter(([, score]) => score).sort((a, b) => b[1] - a[1])[0] ?? [];
    if (!own) continue;
    const target = byId.get(own.id);
    const missing = [...family.parents].filter(id => !couples.get(own.id).has(id));
    // Older files may name partners only on their own record: write them on the family before adding one.
    if (missing.length) {
      for (const id of [...own.parents, ...missing]) addParent(target, id);
      for (const id of missing) couples.get(own.id).add(id);
    }
    for (const id of family.children) if (!own.children.has(id)) addChild(target, id);
    mergeCouple(target, byId.get(family.id));
    folded.set(family.id, own.id);
  }
  kept = kept.filter(record => !folded.has(record.id));
  redirect(kept, folded);

  const project = buildProject(kept);
  const changes = diffRecords(base.roots, kept);
  const people = changes.filter(({ after }) => after?.tag === 'INDI');
  const parentCouples = (tree, id) => familyOverview(tree, id).origins.filter(item => item.parents.length).length;
  return {
    project, differences, changed: changes.length,
    added: people.filter(change => !change.before).map(change => change.id),
    completed: people.filter(change => change.before).map(change => change.id),
    families: changes.filter(({ before, after }) => !before && after.tag === 'FAM').length,
    loops: findLoops(project).filter(loop => !loop.some(id => knownLoops.has(id))),
    twoOrigins: [...same].map(pair => pair.id).filter(id => parentCouples(project, id) > 1 && parentCouples(base, id) < 2),
  };
}

/**
 * Tidies a file that was just read: dates written the standard way, and a birth or a death told several times kept once.
 * Returns { project, joined, twins }: joined is the project without the people the file holds twice, twins says who they are,
 * [{ name, sex, birth, death, reasons }].
 */
export function tidyFile(read) {
  const dates = standardizeDates(read.roots);
  const repeated = read.roots.filter(record => record.tag === 'INDI').filter(joinRepeatedEvents);
  const project = dates || repeated.length ? Object.assign(buildProject(read.roots), { skipped: read.skipped }) : read;
  let joined = project;
  const twins = [];
  const knownLoops = findLoops(project).length;
  // Bringing two records together can reveal others: their parents, their partners.
  for (let round = 0; round < 6; round++) {
    const pairs = matchPeople(joined, (a, b) => richerFirst(joined, [a, b])).filter(pair => pair.sure);
    let progress = false;
    for (const { id, other, reasons } of pairs) {
      if (mergeError(joined, id, other)) continue;
      const next = mergePeople(joined, id, other).project;
      if (findLoops(next).length > knownLoops) continue;
      joined = next;
      const { name, sex, birth, death } = joined.people.get(id);
      twins.push({ name, sex, birth, death, reasons });
      progress = true;
    }
    if (!progress) break;
  }
  return { project, joined: twins.length ? joined : null, twins };
}

/** The files to store with the new tree, out of those that came with the import. */
export function filesToStore(base, project, supplied) {
  const kept = storedNames(base);
  return new Map([...storedNames(project)].filter(name => !kept.has(name) && supplied.has(name)).map(name => [name, supplied.get(name)]));
}
