import { softened } from './acts.js';
import { completeFrom } from './deaths.js';
import { dayNumber, readDate } from './dates.js';
import { departmentOf, departments } from './departments.js';
import { eventField } from './events.js';
import { formatPlace, isConfidential, nameKey } from './gedcom.js';
import { t } from './i18n.js';
import { lifeEvent } from './online-search.js';

// Soldiers of the tree among those who died for France in 1914-1918 (Mémoire des hommes, ministère des Armées).
// The list is cut into files by surname (scripts/build-soldiers.js) and compared on this device: no name is sent.

export const shardCount = 2048;
const firstBirth = 1850;
const lastBirth = 1905;
const war = { start: dayNumber(1914, 8, 1), end: dayNumber(1922, 12, 31) };
const months = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];

/** The number of the file that holds a surname, the same for the script and the page. */
export function shardOf(surname) {
  let hash = 2166136261;
  for (const char of nameKey(surname)) hash = Math.imul(hash ^ char.codePointAt(0), 16777619) >>> 0;
  return hash % shardCount;
}

const givenNames = text => nameKey(text).split(' ').filter(Boolean);
const eventOf = (person, tag) => person.node.children.find(node => node.tag === tag);
const placeOf = (project, person, tag) => {
  const node = eventOf(person, tag);
  return node ? formatPlace(eventField(node, 'PLAC'), project.placesReversed) : '';
};

/** Men who may have died in the war, as far as the tree tells. */
export function soldierCandidates(project) {
  return [...project.people.values()].filter(person => {
    if (person.sex === 'F' || !person.surname.trim() || !person.given.trim() || isConfidential(person.node)) return false;
    const birth = lifeEvent(project, person, ['BIRT', 'CHR', 'BAPM']).period;
    if (!birth || birth.to < firstBirth || birth.from > lastBirth) return false;
    const death = readDate(eventOf(person, 'DEAT') ? eventField(eventOf(person, 'DEAT'), 'DATE') : '');
    return !death || death.start <= war.end && death.end >= war.start;
  });
}

/** "18930412" → "12 APR 1893"; zeros stand for what is not known. */
export function listDay(value) {
  const [, year, month, day] = String(value ?? '').match(/^(\d{4})(\d{2})(\d{2})$/) ?? [];
  if (!Number(year)) return '';
  const name = months[Number(month) - 1];
  return [name && Number(day) ? Number(day) : '', name, year].filter(Boolean).join(' ');
}

/** One line of a file: surname, given names, birth, town, department, death, place, department, unit, id of the record. */
export function readSoldier(line) {
  const [surname, given, born, town, department, died, deathTown, deathDepartment, unit, ark] = line.split('\t');
  // Outside France the department is the name of a country.
  const place = (name, code) => [name, departments[code] ?? code].filter(Boolean).join(', ');
  return {
    ark, given, surname: softened(surname), unit, town, department: departments[department] ? department : '',
    birth: { date: listDay(born), place: place(town, department) }, death: { date: listDay(died), place: place(deathTown, deathDepartment) },
  };
}

const sameDay = (a, b) => Boolean(a?.exact && b?.exact && a.start === b.start);

/** How well a soldier fits a person: 3 the same day of birth or of death, 2 the same year and place, 0 nobody to report. */
function likeness(project, person, soldier) {
  const [given, listed] = [givenNames(person.given), givenNames(soldier.given)];
  if (!given.length || !listed.length || !listed.includes(given[0]) && !given.includes(listed[0])) return 0;
  const [birth, death] = ['BIRT', 'DEAT'].map(tag => eventOf(person, tag) && readDate(eventField(eventOf(person, tag), 'DATE')));
  const [born, died] = [readDate(soldier.birth.date), readDate(soldier.death.date)];
  // A day known on both sides decides: another one is another man.
  if (birth?.exact && born?.exact && birth.start !== born.start) return 0;
  if (death?.exact && died?.exact && death.start !== died.start) return 0;
  if (birth && born && (born.start > birth.end || born.end < birth.start)) return 0;
  if (death && died && (died.start > death.end || died.end < death.start)) return 0;
  if (sameDay(birth, born) || sameDay(death, died)) return 3;
  if (!birth || !born) return 0;
  const place = placeOf(project, person, 'BIRT') || placeOf(project, person, 'CHR') || placeOf(project, person, 'BAPM');
  const sameTown = soldier.town && nameKey(place.split(/[,(]/)[0].replace(/\d/g, '')) === nameKey(soldier.town);
  const department = departmentOf(place);
  if (department && soldier.department && department !== soldier.department) return 0;
  return sameTown || !birth.about && department && department === soldier.department ? 2 : 0;
}

const recordAddress = ark => `https://www.memoiredeshommes.defense.gouv.fr/ark:/40699/${ark}`;
/** The likely soldiers of the tree: [{ key, id, soldier, level, url }], the surest first. `lines` holds the files read. */
export function matchSoldiers(project, candidates, lines) {
  const bySurname = new Map();
  for (const line of lines) {
    const key = nameKey(line.slice(0, line.indexOf('\t')));
    if (bySurname.has(key)) bySurname.get(key).push(line);
    else bySurname.set(key, [line]);
  }
  const found = candidates.flatMap(person => (bySurname.get(nameKey(person.surname)) ?? []).map(readSoldier)
    .map(soldier => ({ key: `soldier ${person.id} ${soldier.ark}`, id: person.id, soldier, level: likeness(project, person, soldier), url: recordAddress(soldier.ark) }))
    .filter(({ level }) => level)
    // Homonyms born the same year in the same place are all shown, unless one of them has the right day.
    .filter(({ level }, index, all) => level === Math.max(...all.map(item => item.level))));
  // A record already given as a source has nothing more to tell.
  const known = found.length ? JSON.stringify(project.roots) : '';
  return found.filter(({ soldier }) => !known.includes(soldier.ark))
    .sort((a, b) => b.level - a.level || a.soldier.surname.localeCompare(b.soldier.surname));
}

const unpack = async response => (await new Response(response.body.pipeThrough(new DecompressionStream('gzip'))).text()).split('\n').filter(Boolean);

const read = new Map();
/** Reads the files that may hold these people; each is fetched once. */
export async function loadSoldiers(candidates, get = url => fetch(url)) {
  const shards = [...new Set(candidates.map(person => shardOf(person.surname)))];
  const waiting = shards.filter(shard => !read.has(shard));
  const next = async () => {
    for (let shard = waiting.pop(); shard !== undefined; shard = waiting.pop()) {
      const response = await get(`/soldats/${shard}.bin`);
      if (!response.ok) throw new Error(t`La liste des soldats n’a pas pu être lue.`);
      read.set(shard, await unpack(response));
    }
  };
  await Promise.all(Array.from({ length: 6 }, next));
  return shards.flatMap(shard => read.get(shard));
}

export const completeFromSoldier = (project, id, { soldier, url }) =>
  completeFrom(project, id, soldier, t`Mémoire des hommes, Morts pour la France de la Première Guerre mondiale, ${url}`);
