import { locale, t } from './i18n.js';
import { fullYears, readDate } from './dates.js';
import { eventChildren, eventField, eventLabel, familyEventLabel } from './events.js';
import { formatPlace, nameKey } from './gedcom.js';
import { presumedLiving } from './key-dates.js';
import { ancestorCoverage, ancestorSlots } from './sosa.js';

// People grouped by surname, place or occupation, and figures about the whole tree.

const key = text => nameKey(text).replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const byText = (a, b) => a.localeCompare(b, locale, { sensitivity: 'base', numeric: true });

/** The spelling used most often names the group. */
function commonest(counts) {
  return [...counts].sort((a, b) => b[1] - a[1] || byText(a[0], b[0]))[0][0];
}

function collect(entries) {
  const groups = new Map();
  for (const { text, id, ...more } of entries) {
    const name = text.trim().replace(/\s+/g, ' ');
    const groupKey = key(name);
    if (name && !groupKey) continue;
    if (!groups.has(groupKey)) groups.set(groupKey, { key: groupKey, names: new Map(), people: new Map(), regions: new Map() });
    const group = groups.get(groupKey);
    group.names.set(name, (group.names.get(name) ?? 0) + 1);
    if (more.region) group.regions.set(more.region, (group.regions.get(more.region) ?? 0) + 1);
    if (!group.people.has(id)) group.people.set(id, []);
    if (more.event) group.people.get(id).push(more.event);
  }
  return [...groups.values()].map(({ key: groupKey, names, people, regions }) => ({
    key: groupKey, name: commonest(names), people, regions: [...regions].sort((a, b) => b[1] - a[1]).map(([region]) => region),
  }));
}

const surnames = project => [...project.people.values()].map(({ id, surname }) => ({ text: surname, id }));

const jobs = project => [...project.people.values()].flatMap(({ id, node }) =>
  node.children.filter(item => item.tag === 'OCCU' && item.value.trim()).map(item => ({ text: item.value, id })));

const placeKinds = { BIRT: 'birth', CHR: 'birth', BAPM: 'birth', MARR: 'wedding', MARB: 'wedding', MARC: 'wedding', MARL: 'wedding', DEAT: 'death', BURI: 'death', CREM: 'death' };

/** One entry for each event with a place; the town comes first, whatever the order in the file. */
function places(project) {
  const entries = [];
  const read = (node, id, label) => {
    for (const place of eventChildren(node).filter(child => child.tag === 'PLAC')) {
      const [town, ...rest] = formatPlace(place.value, project.placesReversed).split(', ');
      if (!town) continue;
      const year = eventField(node, 'DATE').match(/\b\d{3,4}\b/g)?.at(-1) ?? '';
      entries.push({ text: town, id, region: rest.join(', '), event: { kind: placeKinds[node.tag] ?? 'other', label, year } });
    }
  };
  for (const person of project.people.values()) for (const node of person.node.children) read(node, person.id, eventLabel(node));
  for (const family of project.families.values()) {
    for (const node of family.node.children) for (const id of family.parents) read(node, id, familyEventLabel(project, family, node));
  }
  return entries;
}

const sources = { names: surnames, places, jobs };

/**
 * Groups for a kind of list ('names', 'places' or 'jobs'), the largest first:
 * { key, name, people: Map(id → events), regions, from, to } — from and to being the years covered.
 * An empty key gathers the people without a surname.
 */
export function peopleGroups(project, kind) {
  return collect(sources[kind](project)).map(group => {
    const years = [...group.people].flatMap(([id, events]) => {
      const person = project.people.get(id);
      return kind === 'places' ? events.map(event => event.year) : [person.birth, person.death];
    }).filter(Boolean).map(Number);
    return { ...group, from: years.length ? Math.min(...years) : null, to: years.length ? Math.max(...years) : null };
  }).sort((a, b) => !a.key - !b.key || b.people.size - a.people.size || byText(a.name, b.name));
}

/** People of a group in order of birth, then the undated ones by name. */
export function groupPeople(project, group, kind = '') {
  return [...group.people].filter(([, events]) => !kind || events.some(event => event.kind === kind))
    .map(([id, events]) => ({ person: project.people.get(id), events: kind ? events.filter(event => event.kind === kind) : events }))
    .sort((a, b) => (Number(a.person.birth || a.person.death) || Infinity) - (Number(b.person.birth || b.person.death) || Infinity) || byText(a.person.name, b.person.name));
}

export const filterGroups = (groups, query) => {
  const terms = key(query).split(' ').filter(Boolean);
  return groups.filter(group => terms.every(term => key([group.name, ...group.regions].join(' ')).includes(term)));
};

const average = values => values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null;

/** Age in years between two dates, only when both are precise enough to mean something. */
function yearsBetween(from, to) {
  if (!from || !to || from.about || to.about) return null;
  const years = (to.start - from.start) / 365.2425;
  return years >= 0 && years < 115 ? years : null;
}

/** Figures about the tree. Averages come with the number of people they rest on. */
export function treeStatistics(project, sosaRoot = null, year = new Date().getFullYear()) {
  const people = [...project.people.values()];
  const dateOf = (record, tag) => readDate(eventField(record.children.find(node => node.tag === tag && eventField(node, 'DATE')), 'DATE'));
  const births = new Map(people.map(person => [person.id, dateOf(person.node, 'BIRT')]));
  // Among recent births only the early deaths are known: they would pull every average down.
  const complete = Math.floor((year - 110) / 100);
  const lives = people.map(person => ({ person, years: yearsBetween(births.get(person.id), dateOf(person.node, 'DEAT')) }))
    .filter(item => item.years !== null);
  const past = lives.filter(({ person }) => births.get(person.id).year <= complete * 100);
  const centuries = new Map();
  for (const { person, years } of past) {
    const century = Math.ceil(Number(births.get(person.id).year) / 100);
    centuries.set(century, [...centuries.get(century) ?? [], years]);
  }
  const weddingAges = { M: [], F: [] };
  const firstWeddings = new Map();
  for (const family of project.families.values()) {
    const date = dateOf(family.node, 'MARR');
    if (!date) continue;
    for (const id of family.parents) if (!firstWeddings.has(id) || date.start < firstWeddings.get(id).start) firstWeddings.set(id, date);
  }
  for (const [id, date] of firstWeddings) {
    const age = yearsBetween(births.get(id), date);
    if (age !== null && age >= 12) weddingAges[project.people.get(id).sex]?.push(age);
  }
  const children = [...project.families.values()].filter(family => family.parents.size && family.children.size).map(family => family.children.size);
  const perPeriod = new Map();
  for (const person of people) {
    if (!person.birth) continue;
    const period = Math.floor(Number(person.birth) / 25) * 25;
    perPeriod.set(period, (perPeriod.get(period) ?? 0) + 1);
  }
  const periods = [];
  if (perPeriod.size) for (let at = Math.min(...perPeriod.keys()); at <= Math.max(...perPeriod.keys()); at += 25) periods.push({ from: at, count: perPeriod.get(at) ?? 0 });
  const givenNames = sex => collect(people.filter(person => person.sex === sex && person.given)
    .map(person => ({ text: person.given.split(/[\s,]+/)[0], id: person.id })))
    .sort((a, b) => b.people.size - a.people.size || byText(a.name, b.name)).slice(0, 5).map(group => ({ name: group.name, count: group.people.size }));
  const summary = values => ({ value: average(values), count: values.length });
  const oldest = lives.reduce((best, item) => !best || item.years > best.years ? item : best, null);
  const wholeYears = ({ person, years }) => {
    const [birth, death] = [births.get(person.id), dateOf(person.node, 'DEAT')];
    return birth.exact && death.exact ? fullYears(birth, death) : Math.floor(years);
  };
  const known = test => people.filter(test).length;
  return {
    people: people.length, men: known(person => person.sex === 'M'), women: known(person => person.sex === 'F'),
    families: project.families.size, living: known(person => presumedLiving(person, year)),
    lifespan: summary(past.map(item => item.years)),
    lifespans: [...centuries].sort(([a], [b]) => a - b).map(([century, values]) => ({ century, ...summary(values) })),
    oldest: oldest && { id: oldest.person.id, years: wholeYears(oldest) },
    weddingAge: { men: summary(weddingAges.M), women: summary(weddingAges.F) },
    children: { ...summary(children), most: Math.max(0, ...children) },
    periods, givenNames: { men: givenNames('M'), women: givenNames('F') },
    complete: [
      [t`Date de naissance`, known(person => person.birth)],
      [t`Lieu de naissance`, known(person => person.place)],
      [t`Deux parents connus`, known(person => [...person.families].some(family => family.children.has(person.id) && family.parents.size > 1))],
      [t`Profession`, known(person => person.job)],
    ].map(([label, count]) => ({ label, count })),
    coverage: sosaRoot ? ancestorCoverage(ancestorSlots(project, sosaRoot)) : [],
  };
}
