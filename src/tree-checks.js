import { locale, t } from './i18n.js';
import { daysPerYear, dayNumber, calendarDay, readDate } from './dates.js';
import { eventField } from './events.js';
import { formatGedcomDate, nameKey } from './gedcom.js';
import { familyOverview } from './kinship.js';

// Contradictions in the dates and links of a tree, and people who seem recorded twice.
// Dates are compared as periods: only what is impossible or unlikely for every possible day is reported.

const years = count => count * daysPerYear;
const gapYears = days => Math.floor(days / daysPerYear);
const buried = ['BURI', 'CREM'];

export function facts(person) {
  const events = {};
  for (const node of person.node.children) {
    const value = eventField(node, 'DATE');
    const date = !events[node.tag] && readDate(value);
    if (date) events[node.tag] = { ...date, text: formatGedcomDate(value) };
  }
  const baptism = events.CHR ?? events.BAPM;
  const burial = buried.map(tag => events[tag]).find(Boolean);
  // The latest possible birth is bounded by the baptism; the latest possible death by the burial.
  const birth = events.BIRT ?? (baptism && { ...baptism, start: -Infinity });
  const death = events.DEAT ?? (burial && { ...burial, start: -Infinity });
  return { birth, death, baptism, burial, ownBirth: events.BIRT, ownDeath: events.DEAT };
}

/** Returns [{ key, level: 'error' | 'warning', title, detail, people, section }], errors first. */
export function findInconsistencies(project, now = new Date()) {
  const issues = [];
  const today = calendarDay(now);
  const todayNumber = dayNumber(today.year, today.month, today.day);
  const known = new Map([...project.people.values()].map(person => [person.id, facts(person)]));
  const name = id => project.people.get(id).name;
  const report = (rule, level, title, detail, people, section = 'life') =>
    issues.push({ key: `${rule} ${people.join(' ')}`, level, title, detail, people, section });

  for (const person of project.people.values()) {
    const { id } = person;
    const { birth, death, baptism, burial, ownBirth, ownDeath } = known.get(id);
    if (ownBirth && death && death.end < ownBirth.start) report('death-birth', 'error', t`Décès avant la naissance`, t`Naissance : ${ownBirth.text}. Décès : ${death.text}.`, [id]);
    else if (ownBirth && baptism && baptism.end < ownBirth.start) report('baptism-birth', 'error', t`Baptême avant la naissance`, t`Naissance : ${ownBirth.text}. Baptême : ${baptism.text}.`, [id]);
    if (ownDeath && burial && burial.end < ownDeath.start) report('burial-death', 'error', t`Inhumation avant le décès`, t`Décès : ${ownDeath.text}. Inhumation : ${burial.text}.`, [id]);
    if (birth && death && death.start - birth.end > years(110)) {
      report('too-old', 'warning', t`Âge au décès très élevé`, t`${gapYears(death.start - birth.end)} ans au moins au moment du décès.`, [id]);
    }
    for (const node of person.node.children) {
      const value = eventField(node, 'DATE');
      const date = value && readDate(value);
      if (value && !date && !/^@#|\bB\.?C\b/i.test(value)) {
        report(`unreadable-${node.tag}`, 'warning', t`Date non reconnue`, t`« ${formatGedcomDate(value)} » ne peut pas être placée dans le temps.`, [id]);
      } else if (date && date.start > todayNumber) report(`future-${node.tag}`, 'error', t`Date dans le futur`, t`Une date de ${date.year} est indiquée.`, [id]);
    }
    const { origins } = familyOverview(project, id);
    if (origins.filter(item => item.parents.length).length > 1) {
      report('two-origins', 'warning', t`Deux familles d’origine`, t`Cette personne est enfant de deux couples différents.`, [id], '');
    }
  }

  for (const family of project.families.values()) {
    const { node } = family;
    const parents = [...family.parents];
    const marriages = node.children.filter(child => child.tag === 'MARR').map(child => {
      const value = eventField(child, 'DATE');
      const date = readDate(value);
      return date && { ...date, text: formatGedcomDate(value) };
    }).filter(Boolean);
    for (const id of parents) {
      const { birth, death } = known.get(id);
      const marriage = marriages[0];
      if (!marriage) continue;
      if (birth && marriage.end < birth.start) report('marriage-birth', 'error', t`Mariage avant la naissance`, t`Naissance de ${name(id)} : ${birth.text}. Mariage : ${marriage.text}.`, [id], 'unions');
      else if (birth && marriage.end - birth.start < years(13)) report('marriage-young', 'warning', t`Mariage très jeune`, t`${name(id)} aurait eu moins de 13 ans au mariage (${marriage.text}).`, [id], 'unions');
      if (death && marriage.start > death.end) report('marriage-death', 'error', t`Mariage après le décès`, t`Décès de ${name(id)} : ${death.text}. Mariage : ${marriage.text}.`, [id], 'unions');
    }
    const children = [...family.children];
    for (const childId of children) {
      const child = known.get(childId).birth;
      if (!child) continue;
      for (const parentId of parents) {
        if (parentId === childId) continue;
        const { birth, death } = known.get(parentId);
        const mother = project.people.get(parentId).sex === 'F';
        const pair = [parentId, childId];
        if (birth && child.end < birth.start) report('parent-younger', 'error', t`Parent né après son enfant`, t`Naissance de ${name(parentId)} : ${birth.text}. Naissance de ${name(childId)} : ${child.text}.`, pair);
        else if (birth && child.end - birth.start < years(13)) report('parent-young', 'warning', t`Parent très jeune`, t`${name(parentId)} aurait eu moins de 13 ans à la naissance de ${name(childId)}.`, pair);
        else if (birth && child.start - birth.end > years(mother ? 55 : 80)) report('parent-old', 'warning', t`Parent très âgé`, t`${name(parentId)} aurait eu ${gapYears(child.start - birth.end)} ans à la naissance de ${name(childId)}.`, pair);
        // A father can die during the pregnancy.
        if (death && child.start > death.end + (mother ? 0 : 300)) report('born-after-death', 'error', t`Naissance après le décès d’un parent`, t`Décès de ${name(parentId)} : ${death.text}. Naissance de ${name(childId)} : ${child.text}.`, pair);
      }
    }
    const born = children.map(id => [id, known.get(id).ownBirth]).filter(([, date]) => date?.exact).sort((x, y) => x[1].start - y[1].start);
    for (let index = 1; index < born.length; index++) {
      const gap = born[index][1].start - born[index - 1][1].start;
      // Twins may be born on two days in a row.
      if (gap > 2 && gap < 210) report('close-siblings', 'warning', t`Naissances trop rapprochées`, t`${name(born[index - 1][0])} et ${name(born[index][0])} seraient nés à ${gap} jours d’écart.`, [born[index - 1][0], born[index][0]]);
    }
  }

  for (const loop of findLoops(project)) {
    report('loop', 'error', t`Boucle dans la filiation`, t`${loop.map(name).join(', ')} : quelqu’un serait son propre ancêtre.`, loop, '');
  }
  return issues.sort((a, b) => (a.level === 'warning') - (b.level === 'warning') || a.title.localeCompare(b.title, locale));
}

// People who are their own ancestor, one list per loop. Iterative, since lines can be long.
export function findLoops(project) {
  const state = new Map();
  const found = [];
  const parentsOf = id => [...project.people.get(id).families].filter(family => family.children.has(id)).flatMap(family => [...family.parents]);
  for (const start of project.people.keys()) {
    if (state.has(start)) continue;
    const stack = [{ id: start, next: parentsOf(start) }];
    state.set(start, 'open');
    while (stack.length) {
      const top = stack.at(-1);
      const id = top.next.pop();
      if (id === undefined) {
        state.set(top.id, 'done');
        stack.pop();
      } else if (!state.has(id)) {
        state.set(id, 'open');
        stack.push({ id, next: parentsOf(id) });
      } else if (state.get(id) === 'open') found.push(stack.slice(stack.findIndex(item => item.id === id)).map(item => item.id));
    }
  }
  return found;
}

export function nearlySame(a, b) {
  if (a === b) return true;
  if (Math.min(a.length, b.length) < 5 || Math.abs(a.length - b.length) > 1) return false;
  let start = 0;
  while (start < a.length && a[start] === b[start]) start++;
  let end = 0;
  while (end < Math.min(a.length, b.length) - start && a.at(-1 - end) === b.at(-1 - end)) end++;
  // One letter added, removed, changed, or two neighbours swapped.
  const [restA, restB] = [a.slice(start, a.length - end), b.slice(start, b.length - end)];
  return Math.max(restA.length, restB.length) <= 1 || restA.length === 2 && restA === [...restB].reverse().join('');
}

export function nameParts(person) {
  const name = person.node.children.find(node => node.tag === 'NAME');
  const [before = '', surname = ''] = (name?.value ?? '').split('/');
  const field = tag => name?.children.find(node => node.tag === tag)?.value;
  return { given: nameKey(field('GIVN') || before).split(' ').filter(Boolean), surname: nameKey(field('SURN') || surname) };
}

const overlap = (a, b, margin = 0) => a.start <= b.end + margin && b.start <= a.end + margin;

/**
 * Returns [{ key, people: [id, id], reasons, score }], most likely first.
 * worth(idA, idB) leaves a pair out with false, or adds to its score with { score, reason }.
 */
export function findDuplicates(project, worth = () => null) {
  const entries = [...project.people.values()].map(person => {
    const { origins, unions } = familyOverview(project, person.id);
    return {
      person, ...nameParts(person), ...facts(person),
      parents: origins.flatMap(item => item.parents), siblings: origins.flatMap(item => item.siblings),
      partners: unions.flatMap(item => item.partners), children: unions.flatMap(item => item.children),
    };
  }).filter(entry => entry.given.length && entry.surname);
  const names = new Map([...project.people.values()].map(person => [person.id, nameKey(person.name)]));
  const nameOf = id => names.get(id);

  // Compare people only within small groups: same surname and first name, or same day of birth.
  const groups = new Map();
  const put = (key, entry) => groups.has(key) ? groups.get(key).push(entry) : groups.set(key, [entry]);
  for (const entry of entries) {
    put(`name ${entry.surname} ${entry.given[0].slice(0, 2)}`, entry);
    if (entry.ownBirth?.exact) put(`birth ${entry.ownBirth.start}`, entry);
  }
  const found = new Map();
  for (const group of groups.values()) {
    for (let i = 0; i < group.length; i++) for (let j = i + 1; j < group.length; j++) {
      const [a, b] = [group[i], group[j]];
      const extra = worth(a.person.id, b.person.id);
      if (extra === false) continue;
      const people = [a.person.id, b.person.id];
      const key = `duplicate ${[...people].sort().join(' ')}`;
      if (found.has(key)) continue;
      const match = compare(a, b, nameOf, extra);
      if (match) found.set(key, { key, people, ...match });
    }
  }
  return [...found.values()].sort((a, b) => b.score - a.score);
}

/** Sex and dates that no single person can have. */
export function contradicts(a, b) {
  const [first, second] = [a.person.sex, b.person.sex];
  if (first && second && first !== second && [first, second].every(sex => 'MF'.includes(sex))) return true;
  if (a.ownBirth && b.ownBirth && !overlap(a.ownBirth, b.ownBirth, years(1))) return true;
  if (a.ownDeath && b.ownDeath && !overlap(a.ownDeath, b.ownDeath, years(1))) return true;
  return Boolean(a.ownBirth && b.ownDeath && b.ownDeath.end < a.ownBirth.start || b.ownBirth && a.ownDeath && a.ownDeath.end < b.ownBirth.start);
}

function compare(a, b, nameOf, extra) {
  const [{ person: first }, { person: second }] = [a, b];
  if (contradicts(a, b)) return null;
  if (!nearlySame(a.surname, b.surname) || !nearlySame(a.given[0], b.given[0])) return null;
  if ([a.parents, a.partners, a.children].some(ids => ids.includes(second.id))) return null;
  // Second given names that disagree point to two different people.
  const [short, long] = a.given.length < b.given.length ? [a.given, b.given] : [b.given, a.given];
  if (short.length > 1 && !short.slice(1).every(part => long.some(other => nearlySame(part, other)))) return null;
  const siblings = a.siblings.includes(second.id);
  const sameName = nameOf(first.id) === nameOf(second.id);
  const reasons = [sameName ? t`même nom` : t`noms très proches`];
  let score = sameName ? 2 : 1;
  const compareDates = (x, y, exact, sameYear) => {
    if (!x || !y) return;
    if (x.exact && y.exact && x.start === y.start) {
      score += 4;
      reasons.push(exact);
    } else if (x.exact && y.exact) score -= 3;
    else if (x.year === y.year) {
      score += 2;
      reasons.push(sameYear);
    }
  };
  compareDates(a.ownBirth, b.ownBirth, t`même date de naissance`, t`même année de naissance`);
  compareDates(a.ownDeath, b.ownDeath, t`même date de décès`, t`même année de décès`);
  if (first.place && nameKey(first.place) === nameKey(second.place)) {
    score += 1;
    reasons.push(t`même lieu de naissance`);
  }
  const shared = (x, y) => x.some(id => y.includes(id) || y.some(other => nameOf(id) === nameOf(other)));
  for (const [field, reason] of [['parents', t`mêmes parents`], ['partners', t`même partenaire`], ['children', t`enfant en commun`]]) {
    if (shared(a[field], b[field])) {
      score += siblings && field === 'parents' ? 1 : 2;
      reasons.push(reason);
    }
  }
  if (extra) {
    score += extra.score;
    reasons.push(extra.reason);
  }
  return score >= 4 ? { reasons, score } : null;
}

/** Everything the checks window shows. */
export function checkTree(project, now = new Date()) {
  return { duplicates: findDuplicates(project), issues: findInconsistencies(project, now).filter(issue => issue.people.length) };
}
