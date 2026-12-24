import { listText, t } from './i18n.js';
import { buildProject, clearDisproven, freeId, isDisproven } from './gedcom.js';

const partnerTags = ['HUSB', 'WIFE', 'PART'];
const memberTags = [...partnerTags, 'CHIL'];
const recordTags = new Set(['CHAN', 'CREA', 'RIN', 'REFN', 'UID', '_UID', 'EXID']);
const node = (tag, value = '', children = [], id) => ({ tag, value, children, id });
const first = (record, tag) => record?.children.find(child => child.tag === tag);

export const linkRoles = {
  parent: t`Parent`,
  sibling: t`Frère ou sœur`,
  partner: t`Partenaire`,
  child: t`Enfant`,
};

/** Families of origin and unions of a person, as the profile shows them. */
export function familyOverview(project, personId) {
  const families = [...(project.people.get(personId)?.families ?? [])];
  return {
    origins: families.filter(family => family.children.has(personId)).map(family => ({
      family, parents: [...family.parents], siblings: [...family.children].filter(id => id !== personId),
    })),
    unions: families.filter(family => family.parents.has(personId) && !family.children.has(personId)).map(family => ({
      family, partners: [...family.parents].filter(id => id !== personId), children: [...family.children],
    })),
  };
}

export function lineage(project, id, direction) {
  const found = new Set();
  const pending = [id];
  while (pending.length) {
    const current = pending.pop();
    for (const family of project.people.get(current)?.families ?? []) {
      const [from, to] = direction === 'up' ? ['children', 'parents'] : ['parents', 'children'];
      if (!family[from].has(current)) continue;
      for (const next of family[to]) {
        if (!found.has(next)) {
          found.add(next);
          pending.push(next);
        }
      }
    }
  }
  return found;
}

const name = (project, id) => project.people.get(id)?.name ?? t`Cette personne`;
const origins = (project, id) => familyOverview(project, id).origins.map(item => item.family);
const unions = (project, id) => familyOverview(project, id).unions.map(item => item.family);

function ageWarning(project, parentId, childId) {
  const parent = Number(project.people.get(parentId)?.birth);
  const child = Number(project.people.get(childId)?.birth);
  if (!parent || !child) return [];
  const gap = child - parent;
  if (gap < 0) return [t`${name(project, parentId)} est né(e) après ${name(project, childId)}.`];
  if (gap < 13) return [t`${name(project, parentId)} n’aurait que ${gap} ans à la naissance de ${name(project, childId)}.`];
  if (gap > 70) return [t`${name(project, parentId)} aurait ${gap} ans à la naissance de ${name(project, childId)}.`];
  return [];
}

/**
 * Works out where a link goes without changing anything.
 * request: { anchorId, role, familyId?, personId?, newFamily? } — personId is omitted for a person not created yet;
 * newFamily starts a new union for a child even when there is one already.
 * Returns { error } or { familyId, merge, leave, warnings }, familyId null meaning a new family. merge is a family
 * folded into it, and leave the one the person leaves for it.
 */
export function planLink(project, { anchorId, role, familyId = '', personId = null, newFamily = false }) {
  const anchor = project.people.get(anchorId);
  if (!anchor) return { error: t`La personne à relier n’est plus disponible.` };
  if (!Object.hasOwn(linkRoles, role)) return { error: t`Ce lien n’est pas reconnu.` };
  if (personId && !project.people.has(personId)) return { error: t`Cette personne n’existe plus.` };
  if (personId === anchorId) return { error: t`Une personne ne peut pas être reliée à elle-même.` };
  const pick = (choices, test, missing) => {
    if (!familyId) return { family: null };
    const family = choices.find(item => item.id === familyId);
    if (!family) return { error: missing };
    const error = test?.(family);
    return error ? { error } : { family };
  };
  const ancestors = personId ? lineage(project, anchorId, 'up') : new Set();
  const descendants = personId ? lineage(project, anchorId, 'down') : new Set();
  const personOrigins = personId ? origins(project, personId) : [];
  const warnings = [];
  let target;
  let merge = null;
  let leave = null;

  if (role === 'parent') {
    const own = origins(project, anchorId);
    target = familyId ? pick(own, family => family.parents.size >= 2 && t`${anchor.name} a déjà deux parents dans cette famille.`,
      t`Cette famille d’origine n’est plus disponible.`) : { family: own.find(family => family.parents.size < 2) ?? null };
    if (!familyId && !target.family && own.length) return { error: t`${anchor.name} a déjà deux parents.` };
    if (target.error) return target;
    if (personId) {
      if (descendants.has(personId)) return { error: t`${name(project, personId)} descend de ${anchor.name} : ce lien créerait une boucle.` };
      if (target.family?.parents.has(personId)) return { error: t`${name(project, personId)} est déjà parent de ${anchor.name}.` };
      // The two parents may already form a couple elsewhere: the child joins it rather than starting a second one.
      const [other] = target.family?.parents ?? [];
      const couple = other && !target.family.refuted.size && unions(project, personId)
        .find(family => family !== target.family && family.parents.size === 2 && family.parents.has(other));
      if (couple) {
        merge = target.family.id;
        target = { family: couple };
      }
      warnings.push(...ageWarning(project, personId, anchorId));
    }
  } else if (role === 'child') {
    const own = unions(project, anchorId);
    target = pick(own, null, t`Cette union n’est plus disponible.`);
    if (target.error) return target;
    if (!familyId && !newFamily && own.length > 1) return { error: t`Choisis l’union dans laquelle ajouter cet enfant.` };
    if (!familyId && !newFamily && own.length === 1) target = { family: own[0] };
    if (personId) {
      const coParents = [...(target.family?.parents ?? [anchorId])];
      if (ancestors.has(personId) || coParents.some(id => id !== anchorId && lineage(project, id, 'up').has(personId))) {
        return { error: t`${name(project, personId)} est un ancêtre de ce couple : ce lien créerait une boucle.` };
      }
      if (target.family?.children.has(personId)) return { error: t`${name(project, personId)} est déjà enfant de cette union.` };
      if (coParents.includes(personId)) return { error: t`${name(project, personId)} est parent dans cette union.` };
      const withParents = personOrigins.find(family => family.parents.size);
      // Known so far with only one of the two partners: the child moves to the family of the couple.
      if (withParents && target.family && [...withParents.parents].every(id => target.family.parents.has(id))) leave = withParents.id;
      else if (withParents) {
        const parents = listText([...withParents.parents].map(id => name(project, id)));
        return { error: t`${name(project, personId)} a déjà des parents (${parents}). Complète plutôt ses parents depuis sa fiche.` };
      }
      merge = personOrigins.find(family => family !== target.family && !family.parents.size)?.id ?? null;
      for (const id of coParents) warnings.push(...ageWarning(project, id, personId));
    }
  } else if (role === 'sibling') {
    const own = origins(project, anchorId);
    target = pick(own, null, t`Cette famille d’origine n’est plus disponible.`);
    if (target.error) return target;
    if (!familyId) target = { family: own[0] ?? null };
    if (personId) {
      if (ancestors.has(personId) || descendants.has(personId)) {
        return { error: t`${name(project, personId)} est en ligne directe avec ${anchor.name}.` };
      }
      if (target.family?.children.has(personId)) return { error: t`${name(project, personId)} est déjà dans cette fratrie.` };
      if (target.family?.parents.has(personId)) return { error: t`${name(project, personId)} est parent de ${anchor.name}.` };
      const other = personOrigins.find(family => family !== target.family);
      if (other && !target.family) target = { family: other };
      else if (other) {
        if (target.family.parents.size && other.parents.size) {
          return { error: t`${anchor.name} et ${name(project, personId)} ont déjà chacun des parents différents.` };
        }
        // One of the two sibling groups has no parents: fold it into the other one.
        if (other.parents.size) {
          merge = target.family.id;
          target = { family: other };
        } else merge = other.id;
      }
    }
  } else {
    const own = unions(project, anchorId);
    target = pick(own, family => family.parents.size > 1 && t`Cette union a déjà deux partenaires.`, t`Cette union n’est plus disponible.`);
    if (target.error) return target;
    if (personId) {
      if (ancestors.has(personId) || descendants.has(personId)) {
        return { error: t`${name(project, personId)} est en ligne directe avec ${anchor.name}.` };
      }
      if (own.some(family => family.parents.has(personId))) {
        return { error: t`${anchor.name} et ${name(project, personId)} forment déjà une union.` };
      }
    }
  }
  const child = role === 'child' || role === 'sibling' ? personId : anchorId;
  if (child && target.family?.refuted.has(child)) {
    warnings.push(t`Le fichier indique une filiation réfutée entre ${name(project, child)} et cette famille : la relier retirera cette mention.`);
  }
  return { familyId: target.family?.id ?? null, merge, leave, warnings };
}

function addReference(record, tag, id) {
  if (!record.children.some(item => item.tag === tag && item.value === id)) record.children.push(node(tag, id));
}

function removeReferences(record, tags, id) {
  record.children = record.children.filter(item => !(tags.includes(item.tag) && item.value === id));
}

export const editableCopy = project => editable(structuredClone(project.roots));

/** What it takes to add families and links to these records, which are changed in place. */
export function editable(roots) {
  const records = new Map(roots.filter(item => item.id).map(item => [item.id, item]));
  const addFamily = () => {
    const family = node('FAM', '', [], freeId(roots, 'F'));
    const end = roots.findIndex(item => item.tag === 'TRLR');
    roots.splice(end < 0 ? roots.length : end, 0, family);
    records.set(family.id, family);
    return family;
  };
  const addParent = (family, id) => {
    const parent = records.get(id);
    if (!family.children.some(item => partnerTags.includes(item.tag) && item.value === id)) {
      const sex = first(parent, 'SEX')?.value;
      const slots = sex === 'F' ? ['WIFE', 'HUSB'] : ['HUSB', 'WIFE'];
      const slot = slots.find(tag => !first(family, tag));
      if (!slot) throw new Error(t`Cette famille contient déjà deux partenaires renseignés.`);
      // Keep partners ahead of children, as genealogy software writes them.
      const child = family.children.findIndex(item => item.tag === 'CHIL');
      family.children.splice(child < 0 ? family.children.length : child, 0, node(slot, id));
    }
    addReference(parent, 'FAMS', family.id);
  };
  const addChild = (family, id) => {
    addReference(family, 'CHIL', id);
    const child = records.get(id);
    addReference(child, 'FAMC', family.id);
    // Linking them again takes back what refuted the filiation.
    for (const link of child.children) if (link.value === family.id && isDisproven(link)) clearDisproven(link);
  };
  return { roots, records, addFamily, addParent, addChild };
}

/** Links two people of the tree. Throws when planLink refuses the link. */
export function linkPeople(project, request) {
  const plan = planLink(project, request);
  if (plan.error) throw new Error(plan.error);
  const { anchorId, role, personId } = request;
  if (!personId) throw new Error(t`Choisis la personne à relier.`);
  const copy = editableCopy(project);
  const { records, addFamily, addParent, addChild } = copy;
  const family = plan.familyId ? records.get(plan.familyId) : addFamily();
  // A legacy GED may name partners only through FAMS: write them on the family before adding anyone.
  if (plan.familyId) for (const id of project.families.get(plan.familyId).parents) addParent(family, id);
  if (role === 'parent') {
    addChild(family, anchorId);
    addParent(family, personId);
  } else if (role === 'child') {
    if (!plan.familyId) addParent(family, anchorId);
    addChild(family, personId);
  } else if (role === 'sibling') {
    addChild(family, anchorId);
    addChild(family, personId);
  } else {
    addParent(family, anchorId);
    addParent(family, personId);
  }
  if (plan.leave) {
    removeReferences(records.get(plan.leave), ['CHIL'], personId);
    removeReferences(records.get(personId), ['FAMC'], plan.leave);
    return emptyFamilies(buildProject(copy.roots), [plan.leave]);
  }
  if (plan.merge && plan.merge !== family.id) {
    const old = records.get(plan.merge);
    const parents = project.families.get(plan.merge).parents;
    for (const id of parents) {
      removeReferences(old, partnerTags, id);
      removeReferences(records.get(id), ['FAMS'], old.id);
    }
    // What it says about the couple follows; its own identifiers do not.
    if (parents.size) {
      family.children.push(...old.children.filter(item => item.tag !== 'CHIL' && !recordTags.has(item.tag)));
      old.children = old.children.filter(item => item.tag === 'CHIL');
    }
    for (const id of project.families.get(plan.merge).children) {
      removeReferences(records.get(id), ['FAMC'], old.id);
      addChild(family, id);
    }
    old.children = old.children.filter(item => item.tag !== 'CHIL');
    if (!old.children.length) copy.roots.splice(copy.roots.indexOf(old), 1);
  }
  return buildProject(copy.roots);
}

/**
 * Removes a person from a family, and the family itself once it no longer links anyone, unless keepFamily is set:
 * a union can then be given another partner without losing its events.
 */
export function unlinkPerson(project, familyId, personId, { keepFamily = false } = {}) {
  const family = project.families.get(familyId);
  if (!family || !(family.parents.has(personId) || family.children.has(personId))) {
    throw new Error(t`Ce lien n’existe plus.`);
  }
  const copy = editableCopy(project);
  const record = copy.records.get(familyId);
  // Write legacy FAMS-only partners on the family so that removing one does not hide the other.
  for (const id of family.parents) copy.addParent(record, id);
  removeReferences(record, memberTags, personId);
  removeReferences(copy.records.get(personId), ['FAMC', 'FAMS'], familyId);
  const unlinked = buildProject(copy.roots);
  return keepFamily ? unlinked : emptyFamilies(unlinked, [familyId]);
}

/** Whether a family holds more than its members: a marriage, a note, a source… */
const tellsMore = family => family.node.children.some(item => !memberTags.includes(item.tag) && !recordTags.has(item.tag));

/** Removes, among these families, the ones that link nobody any more and say nothing else. */
export function emptyFamilies(project, ids) {
  const empty = [...ids].filter(id => {
    const family = project.families.get(id);
    const members = family ? family.parents.size + family.children.size + family.refuted.size : 2;
    return !members || members === 1 && !tellsMore(family);
  });
  return empty.reduce(dissolveFamily, project);
}

/** Removes a family: its members stay in the tree, without the links it made between them. */
export function dissolveFamily(project, familyId) {
  const family = project.families.get(familyId);
  if (!family) throw new Error(t`Cette union n’est plus disponible.`);
  const { roots, records } = editableCopy(project);
  for (const id of new Set([...family.parents, ...family.children, ...family.refuted])) removeReferences(records.get(id), ['FAMC', 'FAMS'], familyId);
  roots.splice(roots.indexOf(records.get(familyId)), 1);
  return buildProject(roots);
}

/**
 * Takes a parent away from one child only: brothers and sisters keep both, and so does the couple.
 * The child follows the other parent, if any, into a family of their own.
 */
export function detachParent(project, familyId, parentId, childId) {
  const family = project.families.get(familyId);
  if (!family?.parents.has(parentId) || !family.children.has(childId)) throw new Error(t`Ce lien n’existe plus.`);
  if (family.children.size === 1 && !tellsMore(family)) return { project: unlinkPerson(project, familyId, parentId, { keepFamily: true }), familyId };
  const { roots, records, addFamily, addParent, addChild } = editableCopy(project);
  removeReferences(records.get(familyId), ['CHIL'], childId);
  removeReferences(records.get(childId), ['FAMC'], familyId);
  const others = [...family.parents].filter(id => id !== parentId);
  if (!others.length) return { project: buildProject(roots), familyId };
  const own = addFamily();
  for (const id of others) addParent(own, id);
  addChild(own, childId);
  return { project: buildProject(roots), familyId: own.id };
}

/** Starts a union whose partner is not known. */
export function startUnion(project, anchorId) {
  const { roots, addFamily, addParent } = editableCopy(project);
  const family = addFamily();
  addParent(family, anchorId);
  return { project: buildProject(roots), familyId: family.id };
}

/** Removes a person nothing links any more. */
export function discardPerson(project, id) {
  const roots = structuredClone(project.roots);
  roots.splice(roots.findIndex(item => item.id === id), 1);
  return buildProject(roots);
}
