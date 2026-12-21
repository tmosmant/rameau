// Dates of the French Republican calendar (1793-1805), as civil records of that time write them.

const months = ['vendemiaire', 'brumaire', 'frimaire', 'nivose', 'pluviose', 'ventose', 'germinal', 'floreal', 'prairial', 'messidor', 'thermidor', 'fructidor'];
// Day of September on which each year begins, from year I (1792).
const newYears = [22, 22, 22, 23, 22, 22, 22, 23, 23, 23, 23, 24, 23, 23];
const roman = { i: 1, v: 5, x: 10 };

function yearNumber(text) {
  if (/^\d+$/.test(text)) return Number(text);
  const digits = [...text].map(letter => roman[letter]);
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
