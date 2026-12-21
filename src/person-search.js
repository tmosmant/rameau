// Name search for the top bar: accent-insensitive, every term must match, best matches first.

const fold = char => char.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLocaleLowerCase('fr');

export const searchTerms = query => fold(query).trim().split(/\s+/).filter(Boolean);

// Folded text plus, for each folded character, the index of the source character it came from.
function folded(text) {
  let value = '';
  const origin = [];
  for (let index = 0; index < text.length; index++) {
    const part = fold(text[index]);
    value += part;
    for (let step = 0; step < part.length; step++) origin.push(index);
  }
  return { value, origin };
}

const wordStart = (text, index) => index === 0 || /[\s'’-]/.test(text[index - 1]);

function score(person, terms) {
  const name = fold(person.name);
  let total = 0;
  for (const term of terms) {
    const at = name.indexOf(term);
    if (at === -1) total += 3; // Found only in another recorded name.
    else if (!wordStart(name, at)) total += 1;
  }
  return total;
}

export function searchPeople(people, query, limit = 8) {
  const terms = searchTerms(query);
  if (!terms.length) return { matches: [], total: 0 };
  const found = [];
  for (const person of people) {
    const aliases = fold(person.aliases ?? person.name);
    if (terms.every(term => aliases.includes(term))) found.push({ person, score: score(person, terms) });
  }
  found.sort((a, b) => a.score - b.score || a.person.name.localeCompare(b.person.name, 'fr'));
  return { matches: found.slice(0, limit).map(item => item.person), total: found.length };
}

// Ranges [start, end) of the displayed name that match the query, merged and sorted.
export function matchRanges(text, query) {
  const terms = searchTerms(query);
  const { value, origin } = folded(text);
  const ranges = [];
  for (const term of terms) {
    for (let at = value.indexOf(term); at !== -1; at = value.indexOf(term, at + 1)) {
      ranges.push([origin[at], origin[at + term.length - 1] + 1]);
    }
  }
  ranges.sort((a, b) => a[0] - b[0]);
  const merged = [];
  for (const range of ranges) {
    const last = merged.at(-1);
    if (last && range[0] <= last[1]) last[1] = Math.max(last[1], range[1]);
    else merged.push([...range]);
  }
  return merged;
}
