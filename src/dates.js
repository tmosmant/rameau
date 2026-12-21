// GEDCOM dates as periods that can be compared: "ABT 1890" or "BET 1890 AND 1895" are
// ranges, not days, so that a vague date never looks like a contradiction.

const months = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
export const monthNames = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
export const daysPerYear = 365.2425;
const aboutMargin = Math.round(5 * daysPerYear);

/** Days since 1970 for a calendar day; month from 1 to 12. */
export function dayNumber(year, month, day) {
  const date = new Date(Date.UTC(2000, month - 1, day));
  date.setUTCFullYear(year, month - 1, day);
  return Math.round(date.getTime() / 864e5);
}

export function calendarDay(date = new Date()) {
  return { year: date.getFullYear(), month: date.getMonth() + 1, day: date.getDate() };
}

const lastDay = (year, month) => month === 12 ? 31 : dayNumber(year, month + 1, 1) - dayNumber(year, month, 1);

function simple(text) {
  const match = text.match(/^(?:(?:(\d{1,2}) )?([A-Z]{3}) )?(\d{3,4})(?:\/\d{2})?$/);
  if (!match) return null;
  const year = Number(match[3]);
  if (!match[2]) return { year, start: dayNumber(year, 1, 1), end: dayNumber(year, 12, 31) };
  const month = months.indexOf(match[2]) + 1;
  if (!month) return null;
  if (!match[1]) return { year, month, start: dayNumber(year, month, 1), end: dayNumber(year, month, lastDay(year, month)) };
  const day = Number(match[1]);
  if (day < 1 || day > lastDay(year, month)) return null;
  const at = dayNumber(year, month, day);
  return { year, month, day, start: at, end: at };
}

/**
 * Reads a GEDCOM date: { year, month?, day?, start, end, exact, about }, start and end being the
 * first and last possible days. Returns null when the date is missing or cannot be placed in time.
 */
export function readDate(value) {
  const text = String(value ?? '').toUpperCase().replace(/^@#DGREGORIAN@/, '').replace(/^INT /, '').replace(/\([^)]*\)/g, '').replace(/\s+/g, ' ').trim();
  let match;
  if ((match = text.match(/^BET (.+) AND (.+)$/)) || (match = text.match(/^FROM (.+) TO (.+)$/))) {
    const [from, to] = [simple(match[1]), simple(match[2])];
    return from && to && from.start <= to.end ? { year: from.year, start: from.start, end: to.end, exact: false, about: true } : null;
  }
  if ((match = text.match(/^(ABT|EST|CAL|BEF|AFT|FROM|TO) (.+)$/))) {
    const date = simple(match[2]);
    if (!date) return null;
    const { year, start, end } = date;
    if (match[1] === 'BEF' || match[1] === 'TO') return { year, start: -Infinity, end, exact: false, about: true };
    if (match[1] === 'AFT' || match[1] === 'FROM') return { year, start, end: Infinity, exact: false, about: true };
    return { year, start: start - aboutMargin, end: end + aboutMargin, exact: false, about: true };
  }
  const date = simple(text);
  return date && { ...date, exact: Boolean(date.day), about: false };
}

/** Where a date sits when events are put in order. */
export function sortDay(date) {
  if (Number.isFinite(date.start) && Number.isFinite(date.end)) return date.about ? (date.start + date.end) / 2 : date.start;
  return Number.isFinite(date.start) ? date.start : date.end;
}

/** Whole years between two exact days, a birthday counting on its day. */
export function fullYears(from, to) {
  return to.year - from.year - (to.month < from.month || to.month === from.month && to.day < from.day ? 1 : 0);
}

/** "28 ans", "5 mois", "vers 28 ans" when a date is partial, '' before birth or without dates. */
export function ageText(birth, date) {
  if (!birth || !date) return '';
  if (birth.exact && date.exact) {
    if (date.start < birth.start) return '';
    const years = fullYears(birth, date);
    if (years >= 2) return `${years} ans`;
    const count = (date.year - birth.year) * 12 + date.month - birth.month - (date.day < birth.day ? 1 : 0);
    if (count >= 1) return count === 12 ? '1 an' : `${count} mois`;
    const days = date.start - birth.start;
    return days ? `${days} jour${days > 1 ? 's' : ''}` : '';
  }
  const years = date.year - birth.year;
  return years > 0 ? `vers ${years} an${years > 1 ? 's' : ''}` : '';
}
