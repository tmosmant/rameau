import { t } from './i18n.js';
import { calendarDay, dayNumber, readDate } from './dates.js';
import { eventField } from './events.js';

// Birthdays, wedding anniversaries and remembrance days of the coming year.

const deathTags = new Set(['DEAT', 'BURI', 'CREM', 'PROB']);
const longestLife = 110;

const weddingNames = {
  1: t`noces de coton`, 5: t`noces de bois`, 10: t`noces d’étain`, 15: t`noces de cristal`, 20: t`noces de porcelaine`, 25: t`noces d’argent`,
  30: t`noces de perle`, 35: t`noces de rubis`, 40: t`noces d’émeraude`, 45: t`noces de vermeil`, 50: t`noces d’or`, 55: t`noces d’orchidée`,
  60: t`noces de diamant`, 65: t`noces de palissandre`, 70: t`noces de platine`, 75: t`noces d’albâtre`, 80: t`noces de chêne`,
};
export const weddingName = years => weddingNames[years] ?? '';

/** Any trace of a death counts, even undated; without one, nobody is presumed alive past 110. */
export function presumedLiving(person, year, latestBirth = null) {
  if (person.node.children.some(node => deathTags.has(node.tag))) return false;
  const birth = Number(person.birth) || latestBirth;
  return Boolean(birth) && year - birth <= longestLife;
}

function nextOccurrence(date, today) {
  const at = dayNumber(today.year, today.month, today.day);
  for (const year of [today.year, today.year + 1]) {
    // People born on 29 February are celebrated on the 28th in other years.
    const leap = dayNumber(year, 3, 1) - dayNumber(year, 2, 28) === 2;
    const day = date.month === 2 && date.day === 29 && !leap ? 28 : date.day;
    const start = dayNumber(year, date.month, day);
    if (start >= at) return { year, month: date.month, day, inDays: start - at };
  }
  return null;
}

/**
 * Every complete date of the tree, by its next anniversary.
 * kind: birth, wedding or death; living tells celebrations from remembrance.
 */
export function keyDates(project, now = new Date()) {
  const today = calendarDay(now);
  const found = [];
  const add = (kind, date, living, people) => {
    if (!date?.exact) return;
    const next = nextOccurrence(date, today);
    const years = next && next.year - date.year;
    if (years > 0) found.push({ kind, living, people, date, next, years, round: years % 10 === 0 || years >= 25 && years % 25 === 0 });
  };
  const eventDate = (record, tag) => {
    for (const node of record.children) {
      const date = node.tag === tag && readDate(eventField(node, 'DATE'));
      if (date?.exact) return date;
    }
    return null;
  };
  for (const person of project.people.values()) {
    add('birth', eventDate(person.node, 'BIRT'), presumedLiving(person, today.year), [person.id]);
    add('death', eventDate(person.node, 'DEAT'), false, [person.id]);
  }
  for (const family of project.families.values()) {
    if (!family.parents.size) continue;
    const date = eventDate(family.node, 'MARR');
    if (!date) continue;
    const separated = family.node.children.some(node => ['DIV', 'ANUL'].includes(node.tag) && (node.value.trim() || eventField(node, 'DATE')));
    if (separated) continue;
    const living = family.parents.size > 1 &&
      [...family.parents].every(id => presumedLiving(project.people.get(id), today.year, date.year - 20));
    add('wedding', date, living, [...family.parents]);
  }
  const order = { birth: 0, wedding: 1, death: 2 };
  return found.sort((a, b) => a.next.inDays - b.next.inDays || order[a.kind] - order[b.kind] || b.years - a.years);
}
