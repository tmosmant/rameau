import { listText, t } from './i18n.js';
import { buildProject, clearDisproven, formatGedcomDate, formatPlace, gedcomFieldLabel, isDisproven, nameKey } from './gedcom.js';
import { editableCopy, familyOverview, lineage } from './kinship.js';
import { readDate } from './dates.js';
import { standardDate } from './standard-date.js';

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
const dateKey = text => standardDate(text).toUpperCase().replace(/\b0+(\d)/g, '$1').replace(/\s+/g, ' ').trim();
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
  const alike = pairs.filter(([own, other]) => sameText(own.tag, own.value, other.value) || finerValue(own.tag, own.value, other.value) !== null).length;
  return { alike, compatible: alike === pairs.length };
}

/** Two events tell the same story: they share something and contradict each other on nothing. */
function agree(a, b) {
  const { alike, compatible } = comparison(a, b);
  return signature(a) === signature(b) || compatible && alike > 0;
}

/**
 * Which of two different values says the same thing with more detail: 0 for the first, 1 for the second,
 * null when they contradict each other. "1890" and "12 MAR 1890" agree, "1890" and "1891" do not.
 */
export function finerValue(tag, a, b) {
  if (tag === 'DATE') {
    const [first, second] = [readDate(a), readDate(b)];
    const gap = precision(tag, b) - precision(tag, a);
    return first && second && gap && first.start <= second.end && second.start <= first.end ? Number(gap > 0) : null;
  }
  const [mine, theirs] = [a, b].map(text => new Set(nameKey(text.replaceAll(',', ' ')).split(' ')));
  const inside = (some, all) => [...some].every(word => all.has(word));
  if (inside(theirs, mine) && inside(mine, theirs)) return 0;
  // A longer place is often another way to write it, not a better one.
  if (tag !== 'NAME') return null;
  return inside(theirs, mine) ? 0 : inside(mine, theirs) ? 1 : null;
}

/** Adds what `other` says to `kept`. ask(tag, keptNode, otherNode) returns true to take the other value:
    by default, when it says the same with more detail. */
function absorb(kept, other, ask = (tag, own, theirs) => finerValue(tag, own.value, theirs.value) === 1) {
  const bare = !kept.children.length;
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
  if (bare && kept.value.trim() === 'Y' && kept.children.length) kept.value = '';
}

/** Some sites repeat the birth or the death for each source: the ones that agree become one, sources included. */
export function joinRepeatedEvents(record) {
  let joined = false;
  for (const tag of singleEvents.flat()) {
    const events = record.children.filter(child => child.tag === tag);
    for (const [index, event] of events.entries()) {
      const twin = events.slice(0, index).find(item => record.children.includes(item) && agree(item, event));
      if (!twin) continue;
      absorb(twin, event);
      record.children.splice(record.children.indexOf(event), 1);
      joined = true;
    }
  }
  return joined;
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

/** Points every link at its new record, given as a Map from → to, then drops the links that became double. */
export function redirect(roots, moved) {
  const targets = new Set(moved.values());
  const visit = node => {
    let touched = false;
    for (const child of node.children) {
      if (moved.has(child.value)) {
        child.value = moved.get(child.value);
        touched = true;
      }
      touched = visit(child) || touched;
    }
    return touched;
  };
  for (const record of roots) {
    if (!visit(record) && !targets.has(record.id)) continue;
    const seen = new Map();
    record.children = record.children.filter(child => {
      if (!linkTags.has(child.tag)) return !(targets.has(record.id) && ['ASSO', 'ALIA'].includes(child.tag) && child.value === record.id);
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

/** Adds the events, notes and sources of a couple to those of the other record of the same couple. */
export function mergeCouple(kept, other) {
  const facts = other.children.filter(child => !memberTags.has(child.tag) && !(['CHAN', 'RIN'].includes(child.tag) && first(kept, child.tag)));
  for (const tag of new Set(facts.map(child => child.tag))) {
    const mine = kept.children.filter(child => child.tag === tag);
    const theirs = facts.filter(child => child.tag === tag);
    // The rank matters: Cent Familles writes the civil marriage first, then the religious one.
    if (mine.length === theirs.length && mine.every((child, index) => comparison(child, theirs[index]).compatible)) {
      mine.forEach((child, index) => absorb(child, theirs[index]));
    } else for (const child of theirs) absorbChild(kept, child);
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
  redirect(roots, new Map([[otherId, keptId]]));
  mergeCouple(kept, other);
  return buildProject(roots);
}

const within = (a, b) => [...a].every(id => b.has(id));

// Families of the two records that turn out to be one: same couple, or an incomplete version of it.
export function sameFamily(project, id, familyA, familyB) {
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
 * Adds the record of a person to another one, in place. choose(row) returns 1 to take the other value of a row in conflict.
 * Returns what the two records say, side by side: [{ key, tag, label, values: [text, text], raw, conflict, suggested }].
 */
export function mergeRecords(kept, other, { placesReversed, choose = row => row.suggested }) {
  const rows = [];

  const show = (tag, node) => !node ? '' : tag === 'DATE' ? formatGedcomDate(node.value.trim())
    : tag === 'PLAC' ? formatPlace(node.value, placesReversed) : tag === 'SEX' ? sexNames[node.value.trim()] ?? node.value.trim() : clean(node.value);
  function row(key, label, tag, own, theirs) {
    const values = [show(tag, own), show(tag, theirs)];
    if (!values[0] && !values[1]) return false;
    const conflict = Boolean(values[0] && values[1]) && !sameText(tag, own.value, theirs.value);
    const suggested = !values[0] || conflict && precision(tag, theirs.value) > precision(tag, own.value) ? 1 : 0;
    const item = { key, tag, label, values, raw: [own, theirs].map(node => node?.value.trim() ?? ''), conflict, suggested };
    rows.push(item);
    return (conflict ? choose(item) : suggested) === 1;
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
  return rows;
}

/**
 * Merges the record dropId into keepId. choices: { [row key]: 0 (kept record) | 1 (other record) }.
 * Returns { project, id, rows, warnings }, with the rows of mergeRecords.
 */
export function mergePeople(project, keepId, dropId, choices = {}) {
  const error = mergeError(project, keepId, dropId);
  if (error) throw new Error(error);
  const { roots, records } = editableCopy(project);
  const other = records.get(dropId);
  const rows = mergeRecords(records.get(keepId), other, { placesReversed: project.placesReversed, choose: row => choices[row.key] ?? row.suggested });
  roots.splice(roots.indexOf(other), 1);
  redirect(roots, new Map([[dropId, keepId]]));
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
