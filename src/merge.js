import { listText, t } from './i18n.js';
import { buildProject, clearDisproven, formatGedcomDate, formatPlace, gedcomFieldLabel, isDisproven, nameKey } from './gedcom.js';
import { editableCopy, familyOverview, lineage } from './kinship.js';

// Merging two records of the same person. Everything both records say is kept once; where they
// disagree on something that can only have one value, a choice is needed between the two.

const partnerTags = new Set(['HUSB', 'WIFE', 'PART']);
const memberTags = new Set([...partnerTags, 'CHIL']);
const linkTags = new Set([...memberTags, 'FAMC', 'FAMS']);
/** Details an event has only once. */
const singleTags = new Set(['TYPE', 'DATE', 'TIME', '_HOR', 'PLAC', 'AGE', 'CAUS', 'AGNC', '_GDD', '_GMM', '_WT1', '_WT2', '_WGT', '_SIZ']);
/** Events a person has only once; the two baptism tags mean the same thing. */
const singleEvents = [['BIRT'], ['BAPM', 'CHR'], ['DEAT'], ['BURI'], ['CREM']];
const nameParts = new Set(['GIVN', 'SURN', 'NPFX', 'NSFX', 'SPFX']);
const sexNames = { M: t`Homme`, F: t`Femme`, X: t`Autre` };

const first = (record, tag) => record?.children.find(child => child.tag === tag);
const clean = text => text.replace(/[/_]/g, ' ').replace(/\s+/g, ' ').trim();
const dateKey = text => text.toUpperCase().replace(/\b0+(\d)/g, '$1').replace(/\s+/g, ' ').trim();
const sameText = (tag, a, b) => tag === 'DATE' ? dateKey(a) === dateKey(b) : clean(a) === clean(b);
const signature = node => JSON.stringify([node.tag, node.value.trim(), node.children.map(signature)]);
const said = node => node.value.trim() && node.value.trim() !== 'Y' ? node.value.trim() : '';

function precision(tag, value) {
  if (tag !== 'DATE') return nameKey(value.replaceAll(',', ' ')).length;
  const text = dateKey(value);
  const parts = /^\d{1,2} [A-Z]{3} \d{3,4}$/.test(text) ? 6 : /[A-Z]{3} \d{3,4}$/.test(text) ? 4 : /\d{3,4}/.test(text) ? 2 : 0;
  return parts - (/^(?:ABT|BEF|AFT|EST|CAL|BET|FROM|TO)\b/.test(text) ? 1 : 0);
}

/** The own details of an event that two records give differently, or alike. */
function comparison(a, b) {
  const pairs = b.children.filter(child => singleTags.has(child.tag) && child.value.trim())
    .map(child => [first(a, child.tag), child]).filter(([own]) => own?.value.trim());
  if (said(a) && said(b)) pairs.push([a, b]);
  const alike = pairs.filter(([own, other]) => sameText(own.tag, own.value, other.value)).length;
  return { alike, compatible: alike === pairs.length };
}

/** Two events tell the same story: they share something and contradict each other on nothing. */
function agree(a, b) {
  const { alike, compatible } = comparison(a, b);
  return signature(a) === signature(b) || compatible && alike > 0;
}

/** Adds what `other` says to `kept`. ask(tag, keptNode, otherNode) returns true to take the other value. */
function absorb(kept, other, ask = () => false) {
  if (!said(kept) && said(other)) kept.value = other.value;
  for (const child of other.children) {
    const own = singleTags.has(child.tag) ? first(kept, child.tag) : null;
    if (own && child.value.trim()) {
      if (!own.value.trim() || !sameText(child.tag, own.value, child.value) && ask(child.tag, own, child)) {
        own.value = child.value;
        own.children = child.children;
      } else if (sameText(child.tag, own.value, child.value)) absorb(own, child);
    } else if (!own && !kept.children.some(item => signature(item) === signature(child))) kept.children.push(child);
  }
  if (kept.value.trim() === 'Y' && kept.children.length) kept.value = '';
}

function insert(record, child) {
  const last = record.children.findLastIndex(item => item.tag === child.tag);
  const before = record.children.findIndex(item => ['FAMC', 'FAMS', 'CHAN'].includes(item.tag));
  record.children.splice(last >= 0 ? last + 1 : before >= 0 ? before : record.children.length, 0, child);
}

function absorbChild(record, child) {
  const twin = record.children.find(item => item.tag === child.tag && agree(item, child));
  if (twin) absorb(twin, child);
  else insert(record, child);
}

/** Points every link to `from` at `to`, then drops the links that became double. */
function redirect(roots, from, to) {
  const visit = node => {
    let touched = false;
    for (const child of node.children) {
      if (child.value === from) {
        child.value = to;
        touched = true;
      }
      touched = visit(child) || touched;
    }
    return touched;
  };
  for (const record of roots) {
    if (!visit(record) && record.id !== to) continue;
    const seen = new Map();
    record.children = record.children.filter(child => {
      if (!linkTags.has(child.tag)) return !(record.id === to && ['ASSO', 'ALIA'].includes(child.tag) && child.value === to);
      const key = `${child.tag} ${child.value}`;
      if (!seen.has(key)) return seen.set(key, child);
      const twin = seen.get(key);
      // One record refutes the filiation and the other states it: it stays established.
      if (isDisproven(twin) !== isDisproven(child)) for (const link of [twin, child]) clearDisproven(link);
      absorb(twin, child);
      return false;
    });
  }
}

function mergeFamilies(project, keptId, otherId) {
  const { roots, records, addParent, addChild } = editableCopy(project);
  const kept = records.get(keptId);
  const other = records.get(otherId);
  // Older files may name members only on their own record: write them on the family first.
  for (const id of [keptId, otherId].flatMap(family => [...project.families.get(family).parents])) addParent(kept, id);
  for (const id of project.families.get(otherId).children) addChild(kept, id);
  roots.splice(roots.indexOf(other), 1);
  redirect(roots, otherId, keptId);
  const facts = other.children.filter(child => !memberTags.has(child.tag));
  for (const tag of new Set(facts.map(child => child.tag))) {
    const mine = kept.children.filter(child => child.tag === tag);
    const theirs = facts.filter(child => child.tag === tag);
    // The rank matters: Cent Familles writes the civil marriage first, then the religious one.
    if (mine.length === theirs.length && mine.every((child, index) => comparison(child, theirs[index]).compatible)) {
      mine.forEach((child, index) => absorb(child, theirs[index]));
    } else for (const child of theirs) absorbChild(kept, child);
  }
  return buildProject(roots);
}

const within = (a, b) => [...a].every(id => b.has(id));

// Families of the two records that turn out to be one: same couple, or an incomplete version of it.
function sameFamily(project, id, familyA, familyB) {
  const [a, b] = [project.families.get(familyA), project.families.get(familyB)];
  if (!a || !b || a === b) return false;
  const nested = within(a.parents, b.parents) || within(b.parents, a.parents);
  if (a.children.has(id) && b.children.has(id)) return nested;
  if (!a.parents.has(id) || !b.parents.has(id)) return false;
  return nested && (a.parents.size > 1 && b.parents.size > 1 || [...a.children].some(child => b.children.has(child)));
}

/** Why two records cannot be merged, or an empty string. */
export function mergeError(project, keepId, dropId) {
  const [kept, other] = [project.people.get(keepId), project.people.get(dropId)];
  if (!kept || !other) return t`Une des deux fiches n’existe plus.`;
  if (kept === other) return t`Choisis deux fiches différentes.`;
  if (lineage(project, keepId, 'up').has(dropId) || lineage(project, dropId, 'up').has(keepId)) {
    return t`${kept.name} et ${other.name} sont en ligne directe : ce sont deux personnes différentes.`;
  }
  if ([...kept.families].some(family => family.parents.has(keepId) && family.parents.has(dropId))) {
    return t`${kept.name} et ${other.name} forment un couple : ce sont deux personnes différentes.`;
  }
  return '';
}

/**
 * Merges the record dropId into keepId. choices: { [row key]: 0 (kept record) | 1 (other record) }.
 * Returns { project, id, rows, warnings }, rows being what the two records say, side by side:
 * [{ key, label, values: [text, text], conflict, suggested }].
 */
export function mergePeople(project, keepId, dropId, choices = {}) {
  const error = mergeError(project, keepId, dropId);
  if (error) throw new Error(error);
  const { roots, records } = editableCopy(project);
  const kept = records.get(keepId);
  const other = records.get(dropId);
  const rows = [];

  const show = (tag, node) => !node ? '' : tag === 'DATE' ? formatGedcomDate(node.value.trim())
    : tag === 'PLAC' ? formatPlace(node.value, project.placesReversed) : tag === 'SEX' ? sexNames[node.value.trim()] ?? node.value.trim() : clean(node.value);
  function row(key, label, tag, own, theirs) {
    const values = [show(tag, own), show(tag, theirs)];
    if (!values[0] && !values[1]) return false;
    const conflict = Boolean(values[0] && values[1]) && !sameText(tag, own.value, theirs.value);
    const suggested = !values[0] || conflict && precision(tag, theirs.value) > precision(tag, own.value) ? 1 : 0;
    rows.push({ key, label, values, conflict, suggested });
    return (conflict ? choices[key] ?? suggested : suggested) === 1;
  }

  // Name and sex.
  const [ownName, otherName] = [first(kept, 'NAME'), first(other, 'NAME')];
  if (row('NAME', t`Nom`, 'NAME', ownName, otherName)) {
    if (ownName) {
      const extra = ownName.children.filter(child => !nameParts.has(child.tag));
      Object.assign(ownName, { value: otherName.value, children: otherName.children });
      for (const child of extra) absorbChild(ownName, child);
    } else kept.children.unshift(otherName);
  } else for (const child of otherName?.children ?? []) if (!nameParts.has(child.tag)) absorbChild(ownName, child);
  const known = node => node && node.value.trim() !== 'U' ? node : undefined;
  if (row('SEX', t`Sexe`, 'SEX', known(first(kept, 'SEX')), known(first(other, 'SEX')))) {
    const value = first(other, 'SEX').value;
    if (first(kept, 'SEX')) first(kept, 'SEX').value = value;
    else kept.children.splice(kept.children.findIndex(child => child.tag === 'NAME') + 1, 0, { tag: 'SEX', value, children: [] });
  }

  // Events that happen once are compared detail by detail.
  const done = new Set([otherName, ...other.children.filter(child => child.tag === 'SEX')]);
  for (const tags of singleEvents) {
    const [mine, theirs] = [kept, other].map(record => record.children.filter(child => tags.includes(child.tag)));
    if (mine.length > 1 || theirs.length > 1 || !mine.length && !theirs.length) continue;
    const event = gedcomFieldLabel(mine[0] ?? theirs[0]);
    const taken = new Set();
    for (const tag of singleTags) {
      const [a, b] = [mine[0], theirs[0]].map(node => node && first(node, tag));
      const label = tag === 'DATE' || tag === 'PLAC' ? '' : gedcomFieldLabel(b ?? a ?? { tag, value: '' }, tags[0]);
      if (row(`${tags[0]}.${tag}`, label ? `${event} · ${label}` : tag === 'PLAC' ? `${event} · ${t`Lieu`}` : event, tag, a, b)) taken.add(tag);
    }
    if (!theirs.length) continue;
    done.add(theirs[0]);
    if (mine.length) absorb(mine[0], theirs[0], tag => taken.has(tag));
    else insert(kept, theirs[0]);
  }
  for (const child of other.children) {
    if (done.has(child) || ['CHAN', 'RIN'].includes(child.tag) && first(kept, child.tag)) continue;
    if (child.tag === 'FAMC' || child.tag === 'FAMS') kept.children.push(child);
    else absorbChild(kept, child);
  }

  roots.splice(roots.indexOf(other), 1);
  redirect(roots, dropId, keepId);
  let merged = buildProject(roots);
  for (const own of project.people.get(keepId).families) {
    for (const theirs of project.people.get(dropId).families) {
      if (sameFamily(merged, keepId, own.id, theirs.id)) merged = mergeFamilies(merged, own.id, theirs.id);
    }
  }

  const warnings = [];
  const couples = familyOverview(merged, keepId).origins.filter(item => item.parents.length)
    .map(item => listText(item.parents.map(id => merged.people.get(id).name)));
  if (couples.length > 1) {
    warnings.push(t`Les deux fiches n’ont pas les mêmes parents (${couples.join(' ; ')}). Si ces parents sont aussi en double, fusionne-les ensuite : les deux familles n’en feront plus qu’une.`);
  }
  return { project: merged, id: keepId, rows, warnings };
}

/** The record to keep by default: the one with the most information and links. */
export function richerFirst(project, [a, b]) {
  const size = node => 1 + node.children.reduce((total, child) => total + size(child), 0);
  const weight = id => size(project.people.get(id).node) + project.people.get(id).families.size * 3;
  return weight(b) > weight(a) ? [b, a] : [a, b];
}
