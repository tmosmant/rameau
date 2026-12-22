import { dayNumber } from './day-number.js';
import { republicanDay, roman } from './republican.js';

// GEDCOM 7 names the calendar in the date itself: "JULIAN 25 DEC 1699", "FRENCH_R 12 GERM 6".

const republican = {
  VEND: 'vendémiaire', BRUM: 'brumaire', FRIM: 'frimaire', NIVO: 'nivôse', PLUV: 'pluviôse', VENT: 'ventôse', GERM: 'germinal',
  FLOR: 'floréal', PRAI: 'prairial', MESS: 'messidor', THER: 'thermidor', FRUC: 'fructidor', COMP: 'jour complémentaire',
};
const hebrew = {
  TSH: 'tichri', CSH: 'hechvan', KSL: 'kislev', TVT: 'tevet', SHV: 'chevat', ADR: 'adar', ADS: 'adar II',
  NSN: 'nissan', IYR: 'iyar', SVN: 'sivan', TMZ: 'tamouz', AAV: 'av', ELL: 'eloul',
};
const republicanCodes = Object.keys(republican);
const gregorianCodes = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
const frenchMonths = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
const pattern = /\b(GREGORIAN|JULIAN|FRENCH_R|HEBREW) (?:(?:(\d{1,2}) )?([A-Z]{3,4}) )?(\d{1,4})\b/g;

const parts = days => {
  const date = new Date(days * 864e5);
  return { year: date.getUTCFullYear(), month: date.getUTCMonth() + 1, day: date.getUTCDate() };
};

/** Days between the two calendars at a Julian date: 10 in 1600, 11 in 1700, 13 in 1900. */
function julianShift(year, month) {
  const century = Math.floor((month <= 2 ? year - 1 : year) / 100);
  return century - Math.floor(century / 4) - 2;
}

function republicanPeriod(day, code, year) {
  const month = code ? republicanCodes.indexOf(code) : 0;
  if (month < 0) return null;
  const start = republicanDay(year, month, day || 1);
  if (start === null) return null;
  if (day) return { start, end: start };
  // A month or a year ends the day before the next one starts.
  const next = code && month < 12 ? republicanDay(year, month + 1, 1) : republicanDay(year, 12, 5) + (republicanDay(year, 12, 6) === null ? 1 : 2);
  return { start, end: next - 1 };
}

function julianPeriod(day, code, year) {
  const month = code ? gregorianCodes.indexOf(code) + 1 : 0;
  if (code && !month) return null;
  const at = (month, day) => dayNumber(year, month, day) + julianShift(year, month);
  if (!month) return { start: at(1, 1), end: at(12, 31) };
  const last = month === 2 ? year % 4 ? 28 : 29 : [4, 6, 9, 11].includes(month) ? 30 : 31;
  if (day > last) return null;
  return { start: at(month, day || 1), end: at(month, day || last) };
}

/**
 * A single date of another calendar, placed in the Gregorian one: { year, month?, day?, start, end }.
 * Returns null when the text is not such a date, or cannot be placed.
 */
export function readOtherCalendar(text) {
  const match = text.match(new RegExp(`^${pattern.source}$`));
  if (!match || !['JULIAN', 'FRENCH_R'].includes(match[1])) return null;
  const [day, year] = [Number(match[2] ?? 0), Number(match[4])];
  if (match[2] && !day) return null;
  const period = match[1] === 'JULIAN' ? julianPeriod(day, match[3], year) : republicanPeriod(day, match[3], year);
  if (!period) return null;
  // A Republican year starts in September: most of it falls in the next Gregorian year.
  const { year: gregorianYear, ...rest } = parts(day ? period.start : period.end);
  return { year: match[1] === 'JULIAN' && !day ? year : gregorianYear, ...(day ? rest : {}), ...period };
}

/** Replaces each date of another calendar inside a GEDCOM date by its Gregorian year, or drops it. */
export const gregorianYears = value => value.replace(pattern, (date, calendar, day, month, year) =>
  calendar === 'GREGORIAN' ? year : String(readOtherCalendar(date)?.year ?? (calendar === 'JULIAN' ? year : '')));

/** Writes the dates of other calendars in French, with their Gregorian equivalent when a day is given. */
export function describeCalendars(value) {
  return value.replace(pattern, (date, calendar, day, month, year) => {
    if (calendar === 'GREGORIAN') return [day, month, year].filter(Boolean).join(' ');
    if (calendar === 'HEBREW') return `${[day, hebrew[month] ?? month, year].filter(Boolean).join(' ')} (calendrier hébraïque)`;
    const known = readOtherCalendar(date);
    const equivalent = known?.day ? `${known.day} ${frenchMonths[known.month - 1]} ${known.year}` : '';
    if (calendar === 'JULIAN') {
      return `${[day, month, year].filter(Boolean).join(' ')} (calendrier julien${equivalent && `, soit le ${equivalent}`})`;
    }
    const name = republican[month] ?? month;
    const text = [month === 'COMP' && day ? `${day}e` : day, name, `an ${roman(Number(year))}`].filter(Boolean).join(' ');
    return equivalent ? `${text} (${equivalent})` : text;
  });
}
