// The language of the application. The source is written in French, and each French text is the key of its translations:
//   t`Ajouter ${name}`                        → key "Ajouter {0}" in src/lang/en.js and src/lang/es.js
//   tn(3, '{n} personne', '{n} personnes')    → key "{n} personne", whose translation is [one, several]
//   t`Taille|impression`                      → what follows the bar only tells two meanings apart
// Every module may use t as it loads: boot.js chooses the language first. The Worker and the tests stay in French.

export const languages = { fr: 'Français', en: 'English', es: 'Español' };
const locales = { fr: 'fr-FR', en: 'en-GB', es: 'es-ES' };

export let language = 'fr';
/** For dates, numbers and sorting. */
export let locale = locales.fr;
let dictionary = {};
let patterns = null;

export function setLanguage(code, words = {}) {
  [language, locale, dictionary, patterns] = [code, locales[code], words, null];
}

const keys = new WeakMap();
function keyOf(strings) {
  if (!keys.has(strings)) keys.set(strings, strings.reduce((text, part, index) => `${text}{${index - 1}}${part}`));
  return keys.get(strings);
}
const fill = (text, values) => values.length ? text.replace(/\{(\d+)\}/g, (_, index) => values[index]) : text;
const withoutContext = text => text.replace(/\|[^|]*$/, '');

/** The text in the language of the application; French when it has no translation. */
export function t(strings, ...values) {
  const key = keyOf(strings);
  return fill(Object.hasOwn(dictionary, key) ? dictionary[key] : withoutContext(key), values);
}

/** A text that depends on a count, written {n}. French says "0 personne", English and Spanish "0 people". */
export function tn(count, one, many, ...values) {
  const [single, several] = Object.hasOwn(dictionary, one) ? dictionary[one] : [one, many];
  const text = (language === 'fr' ? Math.abs(count) < 2 : count === 1) ? single : several;
  return fill(text.replaceAll('{n}', formatCount(count)), values);
}

export const formatCount = count => count.toLocaleString(locale);

/** "3e", "3rd", "3.º" */
export function ordinal(number) {
  if (language === 'fr') return `${number}e`;
  if (language === 'es') return `${number}.º`;
  const ending = number % 100 > 10 && number % 100 < 14 ? 'th' : ['th', 'st', 'nd', 'rd'][number % 10] ?? 'th';
  return `${number}${ending}`;
}

const vowel = /^[aeiouyh]/i;
/** "de Marie", "d’Élise", ready to follow a noun. */
export function ofName(name) {
  if (language === 'en') return `of ${name}`;
  return language === 'fr' && vowel.test(name.normalize('NFD')) ? `d’${name}` : `de ${name}`;
}

/** "a, b et c" */
export const listText = items => items.length < 2 ? items.join('') : t`${items.slice(0, -1).join(', ')} et ${items.at(-1)}`;

/** Translates a message that the server wrote in French, values included. */
export function translateMessage(message) {
  if (language === 'fr' || !message) return message;
  if (typeof dictionary[message] === 'string') return dictionary[message];
  patterns ??= Object.entries(dictionary).filter(([key, text]) => typeof text === 'string' && key.includes('{0}') && key.replace(/\{\d+\}/g, '').length > 14)
    .map(([key, text]) => [new RegExp(`^${key.split(/\{\d+\}/).map(part => part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('(.+)')}$`, 's'), text])
    .sort(([a], [b]) => b.source.length - a.source.length);
  for (const [pattern, text] of patterns) {
    const found = message.match(pattern);
    if (found) return fill(text, found.slice(1));
  }
  return message;
}
