// Text fitted without measuring it: the same drawings are made for the screen, for paper and in tests.

const escapes = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const xml = value => String(value ?? '').replace(/[&<>"']/g, char => escapes[char]);

const narrow = /[iljtfrI.,'’ ()|:;!-]/;
const wide = /[mwMWÆŒ@]/;
/** Approximate width of a sans-serif text, on the generous side. */
export function textWidth(text, size) {
  let units = 0;
  for (const char of text) units += narrow.test(char) ? 0.33 : wide.test(char) ? 0.9 : /\p{Lu}/u.test(char) ? 0.7 : 0.56;
  return units * size;
}

export function clip(text, width, size) {
  if (textWidth(text, size) <= width) return text;
  let kept = text;
  while (kept && textWidth(`${kept}…`, size) > width) kept = kept.slice(0, -1);
  return kept.trim() ? `${kept.trimEnd()}…` : '';
}

/** Splits a text over at most `count` lines, cutting the last one if needed. */
export function wrap(text, width, size, count = 2) {
  const lines = [''];
  const words = text.split(/\s+/).filter(Boolean);
  words.forEach((word, index) => {
    const next = lines.at(-1) ? `${lines.at(-1)} ${word}` : word;
    if (!lines.at(-1) || textWidth(next, size) <= width) lines[lines.length - 1] = next;
    else if (lines.length < count) lines.push(word);
    else if (!lines.full) {
      lines[lines.length - 1] = `${lines.at(-1)} ${words.slice(index).join(' ')}`;
      lines.full = true;
    }
  });
  return [...lines].map(line => clip(line, width, size));
}

/** Keeps the first words that fit: "Daniel Charles François" becomes "Daniel Charles". */
export function firstWords(text, width, size) {
  const words = text.split(/\s+/).filter(Boolean);
  while (words.length > 1 && textWidth(words.join(' '), size) > width) words.pop();
  return clip(words.join(' '), width, size);
}

/** "Jean Marie Paul Roy": the first given name and the surname when the full name is too long. */
export function shortName(person, width, size) {
  if (textWidth(person.name, size) <= width) return person.name;
  const brief = [person.given?.split(/\s+/)[0], person.surname].filter(Boolean).join(' ');
  return clip(brief || person.name, width, size);
}
