import { nameKey } from './gedcom.js';
import { softened } from './acts.js';
import { readDate } from './dates.js';
import { t } from './i18n.js';
import { lifeEvent } from './online-search.js';
import { dateInputText, newItem, newSource, readPersonForm, savePersonForm } from './person-form.js';

// Finds a death in the file of the INSEE (deaths declared in France since 1970), through the open API of matchID, asked
// by the Worker (worker/deaths.js). Nothing is sent before a click.

const firstYear = 1970;
const oldestBirth = 1850;
/** Without a recorded death, nobody younger is offered a search. */
const youngest = 60;
const shown = 8;
const months = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];

const lifeOf = (project, person) => ({
  birth: lifeEvent(project, person, ['BIRT', 'CHR', 'BAPM']).period,
  death: lifeEvent(project, person, ['DEAT', 'BURI', 'CREM']).period,
});
const cardOf = (form, tag) => form.items.find(item => item.tag === tag);
const rawDate = (person, tag) => person.node.children.find(node => node.tag === tag)?.children.find(node => node.tag === 'DATE')?.value;
const isExact = date => Boolean(readDate(date)?.exact);

/** Whether the file may hold something this profile does not say yet. */
export function canFindDeath(project, person, year = new Date().getFullYear()) {
  if (!person.surname.trim()) return false;
  const { birth, death } = lifeOf(project, person);
  const { form } = readPersonForm(project, person.id);
  const complete = tag => isExact(rawDate(person, tag)) && Boolean(cardOf(form, tag)?.fields.PLAC.trim());
  if (complete('BIRT') && complete('DEAT')) return false;
  if (birth && birth.to < oldestBirth) return false;
  if (death) return death.to >= firstYear;
  // A death with a date the file cannot match, such as "before 1950", is not one to look for.
  if (rawDate(person, 'DEAT')) return false;
  return Boolean(birth) && year - birth.year >= youngest;
}

/** What is asked of the file: the first name only, and a few years around the birth, or the death when it is all there is. */
export function deathQuery(project, person) {
  const { birth, death } = lifeOf(project, person);
  const query = { lastName: person.surname.trim(), firstName: person.given.trim().split(/\s+/)[0] };
  return birth ? { ...query, birth: [birth.from, birth.to] } : { ...query, death: [Math.max(death.from, firstYear), death.to] };
}

/** "19251104" → "4 NOV 1925"; the file writes 00 for what is not known. */
export function readFileDate(value) {
  const [, year, month, day] = String(value ?? '').match(/^(\d{4})(\d{2})(\d{2})$/) ?? [];
  if (!Number(year)) return '';
  const name = months[Number(month) - 1];
  return [name && Number(day) ? Number(day) : '', name, year].filter(Boolean).join(' ');
}

function readFilePlace({ city, departmentCode, country } = {}) {
  const town = softened(String([city].flat()[0] ?? '').trim());
  const land = softened(String(country ?? '').trim());
  const inFrance = nameKey(land) === 'france';
  return [town && inFrance && departmentCode ? `${town} (${departmentCode})` : town, land].filter(Boolean).join(', ');
}

const readEvent = event => ({ date: readFileDate(event?.date), place: readFilePlace(event?.location) });

/** Reads the people found by the API, the likeliest first. */
export function readDeaths(project, person, persons) {
  const { birth, death } = lifeOf(project, person);
  const exactBirth = rawDate(person, 'BIRT');
  const list = persons.filter(item => item?.name && item.death).map(item => {
    const found = {
      id: String(item.id ?? ''), given: softened([item.name.first].flat().filter(Boolean).join(' ')), surname: softened(String(item.name.last ?? '')),
      sex: item.sex, birth: readEvent(item.birth), death: { ...readEvent(item.death), age: item.death.age, act: String(item.death.certificateId ?? '').trim() },
    };
    const died = readDate(found.death.date);
    found.sameBirth = isExact(exactBirth) && isExact(found.birth.date) && readDate(exactBirth).start === readDate(found.birth.date).start;
    found.likely = (found.sameBirth ? 4 : 0) + (nameKey(found.surname) === nameKey(person.surname) ? 2 : 0)
      + (death && died && died.year >= death.from && died.year <= death.to ? 1 : 0);
    return found;
  }).filter(found => found.death.date && !(['M', 'F'].includes(person.sex) && ['M', 'F'].includes(found.sex) && person.sex !== found.sex)
    && !(birth && readDate(found.birth.date) && (readDate(found.birth.date).year < birth.from || readDate(found.birth.date).year > birth.to)));
  return list.sort((a, b) => b.likely - a.likely).slice(0, shown);
}

/**
 * Completes a profile with the birth and the death of a public list, and says which: what was typed is kept, except a vague date that becomes exact.
 * Returns { project, id }.
 */
export function completeFrom(project, id, found, text) {
  const { form, initial } = readPersonForm(project, id);
  const person = project.people.get(id);
  for (const [tag, event] of [['BIRT', found.birth], ['DEAT', found.death]]) {
    if (!event.date && !event.place) continue;
    let item = cardOf(form, tag);
    if (!item) form.items.push(item = newItem(tag));
    if (event.date && (!item.fields.DATE.trim() || !isExact(rawDate(person, tag)) && isExact(event.date))) item.fields.DATE = dateInputText(event.date);
    if (!item.fields.PLAC.trim()) item.fields.PLAC = event.place;
  }
  const { sources } = cardOf(form, 'DEAT');
  if (!sources.some(source => source.text.trim() === text)) sources.push({ ...newSource(), text });
  return savePersonForm(project, form, initial);
}

export function completeFromDeath(project, id, found) {
  const { act } = found.death;
  return completeFrom(project, id, found, act ? t`Fichier des décès de l’INSEE, acte n° ${act}` : t`Fichier des décès de l’INSEE`);
}
