import { buildProject, freeId } from './gedcom.js';
import { detachParent, discardPerson, dissolveFamily, emptyFamilies, familyOverview, linkPeople, planLink, startUnion, unlinkPerson } from './kinship.js';
import { readPersonFields, savePerson } from './person-editor.js';
import { savePersonForm, writeNewUnions } from './person-form.js';

// While a person is being edited, changes to their family are applied to a draft of the tree, one after the
// other, and noted in the form. Saving writes the fields of the form first, then plays the same changes again:
// both start from the same records, so the changes find, and create, the same ids.

/** The tree the changes start from. A person not saved yet gets the record that saving will create. */
export function startDraft(project, id, { given = '', surname = '' } = {}) {
  if (id) return { project, id };
  const roots = structuredClone(project.roots);
  const name = { tag: 'NAME', value: [given.trim(), surname.trim() && `/${surname.trim()}/`].filter(Boolean).join(' ').replace(/[\r\n]/g, ' '), children: [] };
  const person = { tag: 'INDI', value: '', id: freeId(roots, 'I'), children: name.value ? [name] : [] };
  const end = roots.findIndex(item => item.tag === 'TRLR');
  roots.splice(end < 0 ? roots.length : end, 0, person);
  return { project: buildProject(roots), id: person.id };
}

/**
 * Applies one change and returns { project, personId, familyId }, the last two being who and what it concerns.
 *   link      { anchorId, role, familyId, newFamily, personId }, or fields instead of personId to create the person
 *   update    { personId, fields }    corrects a person created by an earlier change
 *   union     { anchorId }            a union whose partner is unknown
 *   unlink    { familyId, personId }
 *   parent    { familyId, personId, childId }    takes a parent away from this child only
 *   dissolve  { familyId }
 *   discard   { personId }            takes back a person created by an earlier change
 */
export function applyFamilyChange(project, change) {
  switch (change.type) {
    case 'link': {
      const { type, fields, ...request } = change;
      let base = project;
      if (fields) {
        const plan = planLink(project, request);
        if (plan.error) throw new Error(plan.error);
        const created = savePerson(project, null, fields);
        base = created.project;
        request.personId = created.id;
      }
      const familyId = planLink(base, request).familyId;
      const linked = linkPeople(base, request);
      return { project: linked, personId: request.personId, familyId: familyId ?? [...linked.families.keys()].find(id => !base.families.has(id)) };
    }
    case 'update': return { project: savePerson(project, change.personId, change.fields).project, personId: change.personId };
    case 'union': return startUnion(project, change.anchorId);
    case 'unlink': return { project: unlinkPerson(project, change.familyId, change.personId, { keepFamily: true }), ...change };
    case 'parent': return detachParent(project, change.familyId, change.personId, change.childId);
    case 'dissolve': return { project: dissolveFamily(project, change.familyId), familyId: change.familyId };
    case 'discard': return { project: discardPerson(project, change.personId), personId: change.personId };
    default: throw new Error(`Unknown family change: ${change.type}`);
  }
}

/** Saves the form of a person with the changes made to their family. `linked` lists the relatives added. */
export function saveEditedPerson(project, form, initial, relationship) {
  const saved = savePersonForm(project, form, initial, relationship);
  if (!form.relations.length) return { ...saved, linked: [] };
  const linked = new Set();
  const touched = new Set();
  let draft = saved.project;
  for (const change of form.relations) {
    const before = draft;
    const result = applyFamilyChange(before, change);
    draft = result.project;
    if (change.type === 'link') linked.add(result.personId).add(change.anchorId);
    if (result.familyId) touched.add(result.familyId);
  }
  draft = writeNewUnions(draft, form.unions);
  // What was left without anyone to link, nor anything to tell, is no family.
  return { project: emptyFamilies(draft, touched), id: saved.id, linked: [...linked].filter(id => draft.people.has(id)) };
}

/** What is already known of a relative about to be created. */
export function relativePrefill(project, { anchorId, role, familyId }, self = {}) {
  const read = id => ({ sex: project.people.get(id).sex, surname: readPersonFields(project.people.get(id).node).surname, ...(id === anchorId ? self : {}) });
  const anchor = read(anchorId);
  const family = project.families.get(familyId);
  if (role === 'sibling') return { surname: anchor.surname };
  if (role === 'child') {
    const father = [...(family?.parents ?? [anchorId])].map(read).find(parent => parent.sex === 'M');
    return { surname: (father ?? anchor).surname };
  }
  if (role === 'parent') {
    const [other] = [...(family?.parents ?? [])].map(id => read(id).sex);
    return other === 'M' ? { sex: 'F' } : other === 'F' ? { sex: 'M', surname: anchor.surname } : {};
  }
  return {};
}

/**
 * The couples a parent about to be linked already belongs to. Without choosing one, the child would get
 * a family of its own beside the couple's, and the parent a union too many.
 */
export function couplesOfParent(project, { anchorId, familyId, personId }) {
  const plan = planLink(project, { anchorId, role: 'parent', familyId, personId });
  if (plan.error || project.families.get(plan.familyId)?.parents.size) return [];
  return familyOverview(project, personId).unions.filter(union => union.partners.length)
    .map(({ family, partners }) => ({ familyId: family.id, partners }))
    .filter(union => !planLink(project, { anchorId: personId, role: 'child', familyId: union.familyId, personId: anchorId }).error);
}
