import { monthNumbers } from './date-words.js';
import { dayNumber } from './day-number.js';

// Some software writes the date as it was typed: "17 Juillet 1891", "November 9, 1807", "10/14/2011", "abt 1822".
// GEDCOM has one way to write each of them: "17 JUL 1891", "9 NOV 1807", "14 OCT 2011", "ABT 1822".

const codes = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
const standard = new RegExp(`^(?:(?:ABT|BEF|AFT|EST|CAL) )?(?:(?:\\d{1,2} )?(?:${codes.join('|')}) )?\\d{3,4}$`);
const prefixes = [
  [/^(?:abt|about|around|approx(?:imately)?|circa|ca|c|vers|environ|env|hacia|alrededor de|sobre)\b\.? */, 'ABT'],
  [/^(?:bef|before|prior to|avant(?: le)?|av|antes del?)\b\.? */, 'BEF'],
  [/^(?:aft|after|apres(?: le)?|ap|despues del?)\b\.? */, 'AFT'],
  [/^(?:est|estimated|estimee?|estimad[ao])\b\.? */, 'EST'],
  [/^(?:cal|calc|calculated|calculee?|calculad[ao])\b\.? */, 'CAL'],
];
const plain = text => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/,/g, ' ').replace(/\s+/g, ' ').trim();

const numeric = /^(\d{1,2})([/.\- ])(\d{1,2})\2(\d{4})$/;

/** 'dmy' or 'mdy' when a date in figures can only be read one way, '' otherwise. */
function onlyOrder(text) {
  const [, first, , second] = text.match(numeric) ?? [];
  return !first || first > 12 === second > 12 ? '' : first > 12 ? 'dmy' : 'mdy';
}

function write(day, month, year) {
  if (!(month >= 1 && month <= 12)) return null;
  const [y, m, d] = [year, month, day].map(Number);
  if (day !== undefined && !(d >= 1 && d <= (m === 12 ? 31 : dayNumber(y, m + 1, 1) - dayNumber(y, m, 1)))) return null;
  return [day && String(d), codes[m - 1], year].filter(Boolean).join(' ');
}

function single(text, order) {
  if (/^\d{3,4}$/.test(text)) return text;
  let match = text.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (match) return write(match[3], match[2], match[1]);
  match = text.match(numeric);
  if (match) {
    const known = onlyOrder(text) || order;
    return known === 'dmy' ? write(match[1], match[3], match[4]) : known === 'mdy' ? write(match[3], match[1], match[4]) : null;
  }
  match = text.match(/^(\d{1,2})[/.](\d{4})$/);
  if (match) return write(undefined, match[1], match[2]);
  const month = word => Object.hasOwn(monthNumbers, word) ? monthNumbers[word] : 0;
  // "le 1er mars 1850", "12-mar-1890", "12 de marzo de 1890"
  match = text.match(/^(?:le |the |el )?(\d{1,2})(?:er|st|nd|rd|th|e|º|°)?[ .\-/]*(?:de |of )?([a-z]+)\.?[ \-/]*(?:del? )?(\d{3,4})$/);
  if (match) return write(match[1], month(match[2]), match[3]);
  match = text.match(/^([a-z]+)\.? (\d{1,2})(?:st|nd|rd|th)? (\d{3,4})$/);
  if (match) return write(match[2], month(match[1]), match[3]);
  match = text.match(/^(?:en )?([a-z]+)\.?[ \-/]*(?:de )?(\d{3,4})$/);
  return match && write(undefined, month(match[1]), match[2]);
}

/**
 * A date as GEDCOM writes it, or the same text when it is already standard or cannot be understood.
 * order says how to read "05/08/1933": 'dmy', 'mdy', or '' to leave it.
 */
export function standardDate(value, order = 'dmy') {
  const source = String(value ?? '').trim();
  if (!source || standard.test(source) || /[(@]/.test(source)) return value;
  const text = plain(source);
  const pair = (match, write) => {
    const [a, b] = match ? [single(match[1], order), single(match[2], order)] : [];
    return a && b ? write(a, b) : null;
  };
  const between = (a, b) => `BET ${a} AND ${b}`;
  const found = single(text, order)
    ?? pair(text.match(/^(\d{4}) ?[-–] ?(\d{4})$/), between)
    ?? pair(text.match(/^(?:bet|between|entre)\.? (?:le |el )?(.+?) (?:and|et|y|-)(?: le| el)? (.+)$/), between)
    ?? pair(text.match(/^(?:from|du|de|desde) (.+?) (?:to|au|a|hasta) (.+)$/), (a, b) => `FROM ${a} TO ${b}`);
  if (found) return found;
  for (const [pattern, keyword] of prefixes) {
    const date = pattern.test(text) && single(text.replace(pattern, ''), order);
    if (date) return `${keyword} ${date}`;
  }
  return value;
}

/** Rewrites every date of these records the standard way, in place. Returns how many changed. */
export function standardizeDates(roots) {
  // The citation of an American site and the events someone typed do not put the month at the same place.
  const groups = { own: [], cited: [] };
  const visit = (node, group) => {
    if (node.tag === 'DATE' && node.value.trim()) groups[group].push(node);
    const next = node.tag === 'SOUR' ? 'cited' : group;
    for (const child of node.children) visit(child, next);
  };
  for (const root of roots) visit(root, 'own');
  let count = 0;
  for (const dates of Object.values(groups)) {
    const orders = new Set(dates.map(node => onlyOrder(node.value.trim())).filter(Boolean));
    const order = orders.size > 1 ? '' : [...orders][0] ?? 'dmy';
    for (const node of dates) {
      const value = standardDate(node.value, order);
      if (value !== node.value) count++;
      node.value = value;
    }
  }
  return count;
}
