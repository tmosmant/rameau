// Dates of the French Republican calendar (1793-1805), as civil records of that time write them.

const months = ['vendemiaire', 'brumaire', 'frimaire', 'nivose', 'pluviose', 'ventose', 'germinal', 'floreal', 'prairial', 'messidor', 'thermidor', 'fructidor'];
// Day of September on which each year begins, from year I (1792).
const newYears = [22, 22, 22, 23, 22, 22, 22, 23, 23, 23, 23, 24, 23, 23];
const digitsOfRoman = { i: 1, v: 5, x: 10 };

const numerals = ['', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII', 'XIII', 'XIV'];
export const roman = year => numerals[year] || String(year);

/** Days since 1970 for a Republican day, month from 0 to 12 (12 being the complementary days), or null. */
export function republicanDay(year, month, day) {
  const first = newYears[year - 1];
  // Year III, VII and XI have a sixth complementary day.
  if (!first || day < 1 || day > (month < 12 ? 30 : year % 4 === 3 ? 6 : 5)) return null;
  return Date.UTC(1791 + year, 8, first + month * 30 + day - 1) / 864e5;
}

function yearNumber(text) {
  if (/^\d+$/.test(text)) return Number(text);
  const digits = [...text].map(letter => digitsOfRoman[letter]);
  return digits.reduce((sum, digit, index) => sum + (digit < digits[index + 1] ? -digit : digit), 0);
}

/** « 12 germinal an VI » → « 01/04/1798 » ; null when the text is not a Republican date. */
export function fromRepublican(text) {
  const plain = String(text ?? '').normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().replace(/\s+/g, ' ').trim();
  const match = plain.match(/^(\d{1,2})(?:er|e|eme)? (?:jour )?(?:de )?([a-z]+)(?: de l'| de l’|,)? ?an ([ivx]+|\d{1,2})\b/);
  if (!match) return null;
  const day = Number(match[1]);
  const month = /^(?:jours?|compl|sans)/.test(match[2]) ? 12 : months.indexOf(match[2].replace('thermidore', 'thermidor'));
  const year = yearNumber(match[3]);
  const first = newYears[year - 1];
  if (month < 0 || !first || day < 1 || day > (month === 12 ? 6 : 30)) return null;
  const date = new Date(Date.UTC(1791 + year, 8, first + month * 30 + day - 1));
  return [String(date.getUTCDate()).padStart(2, '0'), String(date.getUTCMonth() + 1).padStart(2, '0'), date.getUTCFullYear()].join('/');
}

/** The last day in force: 31 December 1805, before the Gregorian calendar came back. */
export const lastRepublicanDay = Date.UTC(1805, 11, 31) / 864e5;

/** Days since 1970 → { year, month, day }, month from 0 to 12 as above; null out of the calendar. */
export function toRepublican(days) {
  if (days > lastRepublicanDay) return null;
  for (let year = newYears.length; year > 0; year--) {
    const since = days - republicanDay(year, 0, 1);
    if (since >= 0) return { year, month: Math.floor(since / 30), day: since % 30 + 1 };
  }
  return null;
}
