import { t } from './i18n.js';
import { ageText, calendarDay, dayNumber, readDate, sortDay } from './dates.js';
import { eventField, eventLabel, familyEventLabel, visibleEvents } from './events.js';
import { formatGedcomDate, formatPlace } from './gedcom.js';
import { familyOverview } from './kinship.js';
import { presumedLiving } from './key-dates.js';
import { eventOrder, factTags } from './profile-sections.js';

const familyTags = new Set(['ENGA', 'MARB', 'MARC', 'MARL', 'MARS', 'MARR', 'DIVF', 'DIV', 'ANUL', 'EVEN', 'CENS', 'RESI']);
// Order of events that share the same day or year.
const rank = { BIRT: 0, CHR: 1, BAPM: 1, DEAT: 8, CREM: 9, BURI: 9, PROB: 10 };

/**
 * The life of a person in order: own events, unions, and the births and deaths of close relatives
 * during that life. Returns { entries, undated, start, end, living }; start and end are day numbers.
 */
export function personTimeline(project, personId, now = new Date()) {
  const person = project.people.get(personId);
  const entries = [];
  const undated = [];
  const own = tag => person.node.children.find(node => node.tag === tag && readDate(eventField(node, 'DATE')));
  const birth = readDate(eventField(own('BIRT') ?? own('CHR') ?? own('BAPM'), 'DATE'));
  const deathNode = own('DEAT') ?? own('BURI') ?? own('CREM');
  const death = readDate(eventField(deathNode, 'DATE'));

  const add = (kind, node, label, { people = [], detail = '', home = true } = {}) => {
    const value = eventField(node, 'DATE');
    const date = readDate(value);
    const entry = {
      kind, tag: node.tag, label, detail, people, date, home,
      when: value && formatGedcomDate(value), place: formatPlace(eventField(node, 'PLAC'), project.placesReversed), age: '',
    };
    if (!date) {
      if (kind !== 'relative') undated.push(entry);
      return;
    }
    if (kind === 'relative') {
      // Only what happened during this life, as far as the dates can tell.
      if (birth && date.end < birth.start || death && date.start > death.end) return;
      if (!death && !presumedLiving(person, now.getFullYear()) && !(birth && date.year - birth.year <= 90)) return;
    }
    if (!['BIRT', 'BURI', 'CREM', 'PROB'].includes(node.tag) || kind === 'relative') entry.age = ageText(birth, date);
    entries.push(entry);
  };

  for (const node of visibleEvents(person.node.children.filter(node => eventOrder.includes(node.tag)))) {
    add('own', node, eventLabel(node), { detail: node.value.trim() === 'Y' ? '' : node.value.trim() });
  }
  for (const node of person.node.children) {
    if (factTags.has(node.tag) && readDate(eventField(node, 'DATE'))) add('fact', node, eventLabel(node), { detail: node.value.trim() });
  }

  const seen = new Set([personId]);
  const relative = (id, birthLabels, deathLabels, isChild = false) => {
    if (seen.has(id)) return;
    seen.add(id);
    const { node, sex } = project.people.get(id);
    const pick = ([female, male, other]) => sex === 'F' ? female : sex === 'M' ? male : other;
    for (const [tag, words] of [['BIRT', birthLabels], ['DEAT', deathLabels]]) {
      const event = words && node.children.find(child => child.tag === tag && readDate(eventField(child, 'DATE')));
      if (event) add('relative', event, pick(words), { people: [id], home: isChild && tag === 'BIRT' });
    }
  };
  const { origins, unions } = familyOverview(project, personId);
  for (const { family, partners } of unions) {
    for (const node of visibleEvents(family.node.children.filter(node => familyTags.has(node.tag)))) {
      add('union', node, familyEventLabel(project, family, node), { people: partners, detail: node.value.trim() === 'Y' ? '' : node.value.trim() });
    }
  }
  const childBirth = [t`Naissance de sa fille`, t`Naissance de son fils`, t`Naissance de son enfant`];
  const childDeath = [t`Décès de sa fille`, t`Décès de son fils`, t`Décès de son enfant`];
  const grandchildBirth = [t`Naissance de sa petite-fille`, t`Naissance de son petit-fils`, t`Naissance de son petit-enfant`];
  const siblingBirth = [t`Naissance de sa sœur`, t`Naissance de son frère`, t`Naissance dans sa fratrie`];
  const siblingDeath = [t`Décès de sa sœur`, t`Décès de son frère`, t`Décès dans sa fratrie`];
  const parentDeath = [t`Décès de sa mère`, t`Décès de son père`, t`Décès de son parent`];
  const partnerDeath = [t`Décès de sa partenaire`, t`Décès de son partenaire`, t`Décès de son partenaire`];
  for (const { parents, siblings } of origins) {
    for (const id of parents) relative(id, null, parentDeath);
    for (const id of siblings) relative(id, siblingBirth, siblingDeath);
  }
  for (const { partners, children } of unions) {
    for (const id of partners) relative(id, null, partnerDeath);
    for (const id of children) relative(id, childBirth, childDeath, true);
  }
  for (const { children } of unions) for (const id of children) {
    for (const { children: next } of familyOverview(project, id).unions) for (const grandId of next) relative(grandId, grandchildBirth, null);
  }

  // A life opens with the birth and closes with the death, however vague their dates are.
  const place = entry => entry.kind === 'own' ? rank[entry.tag] ?? 4 : 4;
  const act = entry => place(entry) === 0 ? 0 : place(entry) >= 8 ? 2 : 1;
  entries.sort((a, b) => act(a) - act(b) || sortDay(a.date) - sortDay(b.date) || place(a) - place(b));
  const today = calendarDay(now);
  const living = !death && presumedLiving(person, today.year);
  const days = entries.map(entry => sortDay(entry.date));
  const start = birth ? sortDay(birth) : days.length ? Math.min(...days) : null;
  const end = living && birth ? dayNumber(today.year, today.month, today.day) : days.length ? Math.max(...days) : null;
  return { entries, undated, start, end, living, birth, death };
}
