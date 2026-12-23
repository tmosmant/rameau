import { readDate } from './dates.js';
import { canFindDeath } from './deaths.js';
import { departmentOf } from './departments.js';
import { eventField } from './events.js';
import { formatPlace, isConfidential, nameKey } from './gedcom.js';
import { lifeEvent, searchable } from './online-search.js';
import { ancestorSlots, parentsOf } from './sosa.js';

// What is still missing about the ancestors of a person, and where each of them is most likely to be found.

const generation = 30;
const registers = 1793;
/** A birth stays closed for 75 years, and the sites of the archives stop a few years before that. */
const closedYears = 100;
const census = { from: 1836, to: 1936 };

const events = { birth: ['BIRT', 'CHR', 'BAPM'], death: ['DEAT', 'BURI', 'CREM'] };
const nodesOf = (person, tags) => tags.flatMap(tag => person.node.children.filter(node => node.tag === tag));
const placesOf = (project, person, kind) => nodesOf(person, events[kind]).map(node => formatPlace(eventField(node, 'PLAC'), project.placesReversed)).filter(Boolean);
const hasDay = (person, kind) => nodesOf(person, events[kind]).some(node => readDate(eventField(node, 'DATE'))?.exact);

let countries;
/** Whether a place ends with the name of another country. */
export function isAbroad(place) {
  const last = nameKey(place.split(',').at(-1));
  if (!countries) {
    const names = new Intl.DisplayNames(['fr'], { type: 'region' });
    const letters = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'];
    countries = new Set(letters.flatMap(a => letters.map(b => a + b)).filter(code => names.of(code) !== code).map(code => nameKey(names.of(code))).filter(name => name && name !== 'france'));
  }
  return countries.has(last);
}

/** The year of a birth: the one of the profile, or a guess from the death, the marriage or the children. */
function birthYear(project, person) {
  const known = lifeEvent(project, person, events.birth).period;
  if (known) return { year: known.year, guessed: known.about };
  const children = [...project.families.values()].filter(family => family.parents.has(person.id)).flatMap(family => [...family.children])
    .map(id => Number(project.people.get(id)?.birth)).filter(Boolean);
  if (children.length) return { year: Math.min(...children) - generation, guessed: true };
  return null;
}

/**
 * Where to look: { kind, year, guessed, department, town }.
 * kind: 'archives' (registers of a department), 'deaths' (file of the INSEE), 'hall' (too recent to be online), 'census', 'abroad' or 'sites'.
 */
function whereToLook(project, person, missing, thisYear) {
  const birth = birthYear(project, person);
  const death = lifeEvent(project, person, events.death).period;
  const birthPlace = placesOf(project, person, 'birth')[0] ?? '';
  const deathPlace = placesOf(project, person, 'death')[0] ?? '';
  const aboutBirth = missing.some(item => !['death', 'deathDay'].includes(item));
  const place = (aboutBirth ? birthPlace || deathPlace : deathPlace || birthPlace);
  const act = aboutBirth ? birth && birth.year < registers ? 'baptism' : 'birth' : birth && birth.year + 40 < registers ? 'burial' : 'death';
  const hint = { act, year: aboutBirth ? birth?.year ?? null : death?.year ?? null, guessed: aboutBirth && Boolean(birth?.guessed), department: departmentOf(place), town: place.split(',')[0].replace(/\([^)]*\)|\d/g, '').trim() };
  if (place && !hint.department && isAbroad(place)) return { ...hint, kind: 'abroad' };
  if (!aboutBirth && canFindDeath(project, person, thisYear)) return { ...hint, kind: 'deaths' };
  if (hint.year && hint.year > thisYear - closedYears) return { ...hint, kind: 'hall' };
  if (hint.department) return { ...hint, kind: 'archives' };
  const [from, to] = [birth?.year ?? (death ? death.year - 60 : null), death?.year ?? (birth ? birth.year + 60 : null)];
  if (from && to && from <= census.to && to >= census.from) return { ...hint, kind: 'census' };
  return { ...hint, kind: 'sites' };
}

/**
 * The ancestors of a person with something missing, the closest first:
 * [{ id, generation, missing: ['birth' | 'birthDay' | 'birthPlace' | 'parents' | 'father' | 'mother' | 'death' | 'deathDay'], hint }].
 * People who may be alive, confidential or without a surname are left out.
 */
export function findLeads(project, rootId, thisYear = new Date().getFullYear()) {
  const leads = [];
  for (const { id, generation: level, first } of ancestorSlots(project, rootId)) {
    if (first !== null) continue;
    const person = project.people.get(id);
    if (isConfidential(person.node) || searchable(person, thisYear) !== 'yes') continue;
    const { father, mother } = parentsOf(project, id);
    const missing = [
      !hasDay(person, 'birth') && (lifeEvent(project, person, events.birth).period ? 'birthDay' : 'birth'), !placesOf(project, person, 'birth').length && 'birthPlace',
      !father && !mother ? 'parents' : !father ? 'father' : !mother && 'mother',
      !hasDay(person, 'death') && (lifeEvent(project, person, events.death).period ? 'deathDay' : 'death'),
    ].filter(Boolean);
    if (missing.length) leads.push({ id, generation: level, missing, hint: whereToLook(project, person, missing, thisYear) });
  }
  return leads;
}
