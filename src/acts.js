import { ofName, t, tn } from './i18n.js';
import { readDate } from './dates.js';
import { eventField } from './events.js';
import { formatPlace, nameKey } from './gedcom.js';
import { familyOverview, linkPeople, planLink } from './kinship.js';
import { dateInputText, newItem, newNote, newSource, parseDateInput, readPersonForm, savePersonForm } from './person-form.js';
import { fromRepublican } from './republican.js';

// What an act says, compared with the tree. Nothing is written until applyAct: the plan lists what
// could be added to each profile, ticked when it completes the tree and unticked when it contradicts it.

export const actKinds = {
  naissance: t`Acte de naissance`, baptême: t`Acte de baptême`, mariage: t`Acte de mariage`,
  décès: t`Acte de décès`, sépulture: t`Acte de sépulture`, autre: t`Document`,
};
const mainEvents = { naissance: 'birth', baptême: 'baptism', décès: 'death', sépulture: 'burial' };
const events = {
  birth: [t`Naissance`, ['BIRT']], baptism: [t`Baptême`, ['BAPM', 'CHR']], death: [t`Décès`, ['DEAT']], burial: [t`Inhumation`, ['BURI', 'CREM']],
};
const helpers = new Set(['parrain', 'marraine', 'témoin', 'déclarant', 'autre']);

const clean = value => String(value ?? '').replace(/\(\?\)|\[?…\]?/g, '').replace(/\s+/g, ' ').trim();
const capitals = text => /\p{Lu}{2}/u.test(text) && text === text.toLocaleUpperCase('fr');
export const softened = text => capitals(text) ? text.toLocaleLowerCase('fr').replace(/(^|[\s'’-])(\p{L})/gu, (_, before, letter) => before + letter.toLocaleUpperCase('fr')) : text;
const words = text => nameKey(text).split(' ').filter(Boolean);

function dateText(value) {
  const text = clean(value);
  return fromRepublican(text) ?? text;
}

/** Reads a typed date: { value: GEDCOM date or '', error }. */
export function checkDate(text) {
  if (!text.trim()) return { value: '', error: '' };
  try {
    const { value, recognized } = parseDateInput(fromRepublican(text) ?? text);
    return recognized ? { value, error: '' } : { value: '', error: t`Date non reconnue` };
  } catch (error) {
    return { value: '', error: error.message };
  }
}

/**
 * A document may hold several acts: each starts with a title line, « ## Naissance de … ».
 * Returns [{ title, text }], with one part without a title when nothing separates them.
 */
export function splitActs(text) {
  const parts = [{ title: '', lines: [] }];
  for (const line of text.split('\n')) {
    const title = line.match(/^\s*#{1,4}\s+(.+)/)?.[1].replace(/\*\*/g, '').trim();
    if (title) parts.push({ title, lines: [] });
    else parts.at(-1).lines.push(line);
  }
  const [start, ...acts] = parts.map(({ title, lines }) => ({ title, text: lines.join('\n').trim() }));
  if (!acts.length) return start.text ? [start] : [];
  // A few words above the first title are a page number or a heading; more is the end of an act begun earlier.
  if (start.text.length > 80) acts.unshift({ title: t`Début du document`, text: start.text });
  else if (start.text) acts[0].text = `${start.text}\n${acts[0].text}`;
  return acts.filter(act => act.text || act.title);
}

export const joinActs = acts => acts.map(({ title, text }) => title ? `## ${title}\n${text}` : text).join('\n\n');

const yearOf = text => readDate(checkDate(text).value)?.year ?? null;

/** Turns the answer of the model into an act: texts are the ones shown and typed in Rameau. */
export function readAct(raw) {
  const list = value => Array.isArray(value) ? value.filter(item => item && typeof item === 'object') : [];
  const kind = Object.hasOwn(actKinds, raw?.type) ? raw.type : 'autre';
  const date = dateText(raw?.date);
  const place = clean(raw?.lieu);
  const people = [];
  for (const item of list(raw?.personnes)) {
    const [given, surname] = [softened(clean(item.prenoms)), softened(clean(item.nom))];
    const id = clean(item.id);
    if (!id || !given && !surname || people.some(person => person.id === id)) continue;
    people.push({
      id, given, surname, role: clean(item.role) || 'autre', sex: ['M', 'F'].includes(item.sexe) ? item.sexe : '',
      job: clean(item.metier), residence: clean(item.residence), age: clean(item.age),
      birthDate: dateText(item.naissance_date), birthPlace: clean(item.naissance_lieu),
      baptismDate: '', baptismPlace: '', burialDate: '', burialPlace: '',
      deathDate: dateText(item.deces_date), deathPlace: clean(item.deces_lieu), late: item.feu === true,
      father: clean(item.pere), mother: clean(item.mere), guessed: new Set(),
    });
  }
  const known = id => people.find(person => person.id === id);
  const marriages = list(raw?.mariages).map(item => ({ husband: clean(item.epoux), wife: clean(item.epouse), date: dateText(item.date), place: clean(item.lieu) }))
    .filter(item => known(item.husband) && known(item.wife) && item.husband !== item.wife);
  if (kind === 'mariage') {
    const [first] = marriages;
    if (first && !first.date) first.date = date;
    if (first && !first.place) first.place = place;
  }

  const subjects = people.filter(person => person.role === 'sujet');
  const subject = kind !== 'mariage' && subjects.length === 1 ? subjects[0] : null;
  for (const person of people) {
    for (const [side, role] of [['father', 'père'], ['mother', 'mère']]) {
      if (!known(person[side]) || person[side] === person.id) person[side] = '';
      if (person === subject && !person[side]) person[side] = people.find(other => other.role === role)?.id ?? '';
    }
  }
  const year = yearOf(date);
  if (subject) {
    const event = mainEvents[kind];
    if (event === 'baptism' || event === 'burial') {
      subject[`${event}Date`] = date;
      subject[`${event}Place`] = place;
    } else if (event) {
      // The act is dated when it was declared: without the date of the event itself, only the year is sure.
      if (!subject[`${event}Date`] && year) subject[`${event}Date`] = String(year);
      if (!subject[`${event}Place`]) subject[`${event}Place`] = place;
    }
    if (event === 'birth' || event === 'baptism') Object.assign(subject, { residence: '', job: '', age: '' });
  }
  for (const person of people) {
    const count = person.age.match(/\d+/)?.[0];
    if (!person.birthDate && count && year) {
      person.birthDate = t`vers ${year - (/mois|jour|semaine|heure/i.test(person.age) ? 0 : Number(count))}`;
      person.guessed.add('birthDate');
    }
    if (person.late && !person.deathDate && year) {
      person.deathDate = t`avant ${date}`;
      person.guessed.add('deathDate');
    }
  }
  const source = [actKinds[kind], place, date].filter(Boolean).join(', ');
  return { kind, date, place, source, people, marriages, subject: subject?.id ?? marriages[0]?.husband ?? subjects[0]?.id ?? people[0]?.id ?? null };
}

/** The age written in the act: « 42 » and « 42 ans » are understood, the rest stays as it is. */
export function ageInAct(age) {
  const years = age.match(/^(\d+)(?: ans?)?$/)?.[1];
  return years ? tn(Number(years), '{n} an', '{n} ans') : age;
}

export const actName = person => [person.given, person.surname].filter(Boolean).join(' ') || t`Personne sans nom`;

// The reader model answers with these French words: they are only translated on screen.
const roleNames = {
  sujet: t`Sujet`, époux: t`Époux`, épouse: t`Épouse`, père: t`Père`, mère: t`Mère`, parrain: t`Parrain`, marraine: t`Marraine`, témoin: t`Témoin`, déclarant: t`Déclarant`,
};

/** The part a person plays in the act: « Père de Jean », « Témoin »… */
export function roleText(act, person) {
  const child = act.people.find(other => [other.father, other.mother].includes(person.id));
  if (child) return `${child.father === person.id ? t`Père` : t`Mère`} ${ofName(child.given || child.surname)}`;
  const marriage = act.marriages.find(item => [item.husband, item.wife].includes(person.id));
  if (person.role === 'sujet' && act.kind !== 'mariage') return { naissance: t`Enfant`, baptême: t`Enfant baptisé`, décès: t`Défunt`, sépulture: t`Défunt` }[act.kind] ?? t`Personne concernée`;
  if (marriage) {
    const other = act.people.find(item => item.id === (marriage.husband === person.id ? marriage.wife : marriage.husband));
    return `${marriage.husband === person.id ? t`Époux` : t`Épouse`} ${ofName(other.given || other.surname)}`;
  }
  return person.role === 'autre' ? t`Personne citée` : roleNames[person.role] ?? person.role;
}

// ---------------------------------------------------------------------------
// Finding the people of the act in the tree.

function distance(a, b) {
  let row = Array.from({ length: b.length + 1 }, (_, index) => index);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) next[j] = Math.min(next[j - 1] + 1, row[j] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    row = next;
  }
  return row[b.length];
}

/** 3 for the same name, 2 for one letter of difference, 1 for two in a long name, 0 otherwise. */
function likeness(a, b) {
  if (!a || !b) return 0;
  if (a === b) return 3;
  const size = Math.min(a.length, b.length);
  if (size < 4 || Math.abs(a.length - b.length) > 2) return 0;
  const gap = distance(a, b);
  return gap <= 1 ? 2 : gap === 2 && size >= 6 ? 1 : 0;
}

function birthOf(person) {
  const node = person.node.children.find(child => child.tag === 'BIRT');
  return readDate(eventField(node, 'DATE'));
}
const deathOf = person => readDate(eventField(person.node.children.find(child => child.tag === 'DEAT'), 'DATE'));
const overlap = (a, b, margin = 0) => a.start <= b.end + margin && b.start <= a.end + margin;
const oneYear = 366;

function nameScore(person, other) {
  const surname = likeness(nameKey(person.surname), nameKey(other.surname));
  if (!surname) return 0;
  const [given, own] = [words(person.given), words(other.given)];
  if (!given.length || !own.length) return 0;
  const first = likeness(given[0], own[0]);
  // The name used every day is not always the first one of the act.
  const shared = given.filter(word => own.some(item => likeness(word, item) >= 2)).length;
  if (!first && !shared) return 0;
  const contradiction = given.length > 1 && own.length > 1 && shared < Math.min(given.length, own.length) ? 1 : 0;
  return surname + Math.max(first, shared ? 2 : 0) + (shared > 1 ? 1 : 0) - contradiction;
}

/** How well a profile fits a person of the act; 0 when it cannot be the same person. */
function score(act, person, other, latest) {
  if (person.sex && 'MF'.includes(other.sex) && other.sex && person.sex !== other.sex) return 0;
  let total = nameScore(person, other);
  if (!total) return 0;
  const compare = (text, known) => {
    const said = readDate(checkDate(text).value);
    if (!said || !known) return 0;
    if (said.exact && known.exact) return said.start === known.start ? 4 : overlap(said, known, 31) ? 1 : -4;
    return overlap(said, known, oneYear) ? 2 : -5;
  };
  const [birth, death] = [birthOf(other), deathOf(other)];
  total += compare(person.birthDate, birth);
  if (!person.guessed.has('deathDate')) total += compare(person.deathDate, death);
  if (birth && latest) {
    if (birth.start > latest.end) return 0;
    if (latest.year - birth.year > 110) return 0;
    if (person.role !== 'sujet' && !person.father && act.people.some(child => [child.father, child.mother].includes(person.id))) {
      const age = readDate(checkDate(act.date).value)?.year - birth.year;
      if (age < 13) return 0;
    }
  }
  const written = readDate(checkDate(act.date).value);
  if (death && written && !person.late && !person.deathDate && death.end < written.start - oneYear) total -= 5;
  if (person.birthPlace && other.place && words(person.birthPlace)[0] === words(other.place)[0]) total += 1;
  return total;
}

const parentsOf = (project, id) => familyOverview(project, id).origins.flatMap(item => item.parents);
const partnersOf = (project, id) => familyOverview(project, id).unions.flatMap(item => item.partners);

/**
 * Looks for the people of the act in the tree.
 * Returns Map id → { candidates: [person id], best: person id | null, sure }.
 */
export function matchAct(project, act) {
  const dates = [act.date, ...act.marriages.map(item => item.date), ...act.people.flatMap(person => person.guessed.has('deathDate') ? [] : [person.deathDate])]
    .map(text => readDate(checkDate(text).value)).filter(Boolean);
  const latest = dates.reduce((last, date) => !last || date.end > last.end ? date : last, null);
  const scores = new Map(act.people.map(person => {
    const found = new Map();
    for (const other of project.people.values()) {
      const points = score(act, person, other, latest);
      if (points >= 3) found.set(other.id, points);
    }
    return [person.id, found];
  }));

  // People who are related both in the act and in the tree confirm each other.
  const links = [
    ...act.people.flatMap(person => [person.father, person.mother].filter(Boolean).map(parent => [person.id, parent, parentsOf])),
    ...act.marriages.map(({ husband, wife }) => [husband, wife, partnersOf]),
  ];
  const boosts = new Map(act.people.map(person => [person.id, new Map()]));
  for (const [one, two, relatives] of links) {
    for (const id of scores.get(one).keys()) {
      for (const relative of relatives(project, id)) {
        if (!scores.get(two).has(relative)) continue;
        for (const [who, target] of [[one, id], [two, relative]]) boosts.get(who).set(target, (boosts.get(who).get(target) ?? 0) + 4);
      }
    }
  }
  for (const [id, extra] of boosts) for (const [target, points] of extra) scores.get(id).set(target, scores.get(id).get(target) + points);

  const ranked = [];
  const result = new Map();
  for (const [id, found] of scores) {
    const list = [...found].sort((a, b) => b[1] - a[1]);
    result.set(id, { candidates: list.slice(0, 6).map(([target]) => target), best: null, sure: false });
    const [top, second] = list;
    // Two profiles that fit equally well: better ask than guess.
    if (top && top[1] >= 5 && (!second || top[1] - second[1] >= 2)) ranked.push({ id, target: top[0], points: top[1] });
  }
  const taken = new Set();
  for (const { id, target, points } of ranked.sort((a, b) => b.points - a.points)) {
    if (taken.has(target)) continue;
    taken.add(target);
    Object.assign(result.get(id), { best: target, sure: points >= 8 });
  }
  // A parent whose name was badly read is still the parent of a child who was recognized.
  for (const person of act.people) {
    const child = result.get(person.id);
    if (!child.sure) continue;
    for (const [side, sex] of [['father', 'M'], ['mother', 'F']]) {
      const parent = person[side] && result.get(person[side]);
      if (!parent || parent.candidates.length) continue;
      const target = parentsOf(project, child.best).find(id => project.people.get(id).sex === sex && !taken.has(id));
      if (!target) continue;
      taken.add(target);
      Object.assign(parent, { candidates: [target], best: target, sure: false });
    }
  }
  return result;
}

// ---------------------------------------------------------------------------
// What the act adds.

const precise = date => date.about ? 0 : date.day ? 3 : date.month ? 2 : 1;

function compareDates(current, text) {
  const { value } = checkDate(text);
  if (!current) return 'add';
  const [known, said] = [readDate(current), readDate(value)];
  if (!known || !said) return 'conflict';
  if (!overlap(known, said)) return 'conflict';
  return precise(said) > precise(known) ? 'refine' : 'same';
}

function comparePlaces(current, text) {
  if (!current) return 'add';
  const [known, said] = [current, text].map(place => place.split(',').map(nameKey).filter(Boolean));
  if (said.every(part => known.includes(part))) return 'same';
  return known.every(part => said.includes(part)) ? 'refine' : 'conflict';
}

function compareNames(current, text) {
  if (!current) return 'add';
  const [known, said] = [words(current), words(text)];
  if (said.every(word => known.includes(word))) return 'same';
  return known.every(word => said.includes(word)) ? 'refine' : 'conflict';
}

/** Writes places and surnames the way the tree already does. */
function treeHabits(project) {
  const places = new Map();
  const add = text => {
    const full = formatPlace(text, project.placesReversed);
    const town = nameKey(full.split(',')[0]);
    if (town) places.set(town, (places.get(town) ?? new Set()).add(full));
  };
  const visit = node => {
    if (node.tag === 'PLAC') add(node.value);
    node.children.forEach(visit);
  };
  project.roots.filter(node => node.id).forEach(visit);
  const surnames = [...project.people.values()].map(person => person.surname).filter(name => name.length > 1);
  const upper = surnames.length > 0 && surnames.filter(capitals).length > surnames.length * 0.7;
  return {
    place(text) {
      const known = [...places.get(nameKey(text.split(',')[0])) ?? []];
      const fitting = known.filter(full => comparePlaces(full, text) === 'same');
      return fitting.length === 1 ? fitting[0] : text;
    },
    surname: text => upper ? text.toLocaleUpperCase('fr') : text,
  };
}

const marriageOf = (union, date) => {
  const list = union.items.filter(item => item.tag === 'MARR');
  return list.find(item => date && checkDate(item.fields.DATE).value === checkDate(date).value) ?? list[0];
};
const commonFamily = (project, a, b) => [...project.people.get(a)?.families ?? []].find(family => family.parents.has(a) && family.parents.has(b));
const eventCard = (form, event) => form.items.find(item => events[event][1].includes(item.tag));

/**
 * Compares the act with the tree.
 * targets: Map act person → profile id, 'new' or 'skip', for the choices already made; checks: Map row key → boolean.
 * Returns { people: [{ person, target, sure, candidates, rows, same }], marriages: [{ marriage, rows }] },
 * a row being { key, field, label, value, current, state: 'add' | 'refine' | 'conflict', checked, error, fixed }.
 */
export function planAct(project, act, { targets = new Map(), checks = new Map() } = {}) {
  const matches = matchAct(project, act);
  const habits = treeHabits(project);
  const chosen = new Set([...targets.values()]);
  const central = new Set([act.subject, ...act.people.filter(person => person.role === 'sujet').map(person => person.id),
    ...act.people.flatMap(person => [person.father, person.mother]), ...act.marriages.flatMap(item => [item.husband, item.wife])]);
  const decided = new Map(act.people.map(person => {
    if (targets.has(person.id)) return [person.id, targets.get(person.id)];
    const { best } = matches.get(person.id);
    if (best && !chosen.has(best)) return [person.id, best];
    return [person.id, central.has(person.id) && !helpers.has(person.role) || person.id === act.subject || isRelative(act, person) ? 'new' : 'skip'];
  }));
  const label = id => {
    const target = decided.get(id);
    return project.people.get(target)?.name ?? actName(act.people.find(person => person.id === id));
  };

  function finish(rows) {
    const shown = rows.filter(row => row.state !== 'same');
    for (const row of shown) {
      row.checked = !row.error && !row.blocked && Boolean(row.fixed || row.value.trim()) && (checks.get(row.key) ?? row.state !== 'conflict');
    }
    return { rows: shown, same: rows.length - shown.length };
  }

  const people = act.people.map(person => {
    const target = decided.get(person.id);
    const { candidates, best, sure } = matches.get(person.id);
    const base = { person, target, candidates, sure: targets.has(person.id) || (target === best ? sure : !candidates.length) };
    if (target === 'skip') return { ...base, rows: [], same: 0 };
    const known = project.people.get(target);
    const { form } = readPersonForm(project, known?.id ?? null);
    const rows = [];
    const row = (field, text, value, current, compare, more = {}) => {
      if (!value) return;
      rows.push({ key: `${person.id}.${field}`, field, label: text, value, current, state: current ? compare(current, value) : 'add', error: '', ...more });
    };
    const date = (field, text, item) => {
      const current = item?.fields.DATE ?? '';
      if (person.guessed.has(field) && (current || item && field === 'deathDate')) return;
      const value = person[field];
      const { error } = checkDate(value);
      row(field, text, value, current, (known, said) => compareDates(checkDate(known).value || known, said), { error, date: true });
    };
    row('given', t`Prénoms`, person.given, form.name.given, compareNames);
    row('surname', t`Nom|famille`, habits.surname(person.surname), form.name.surname, (known, said) => nameKey(known) === nameKey(said) ? 'same' : 'conflict');
    if (person.sex && !'MFX'.includes(form.sex || '-')) row('sex', t`Sexe`, { M: t`Homme`, F: t`Femme` }[person.sex], '', null, { fixed: true });
    for (const [event, [text]] of Object.entries(events)) {
      const item = known && eventCard(form, event);
      date(`${event}Date`, text, item);
      const place = person[`${event}Place`];
      row(`${event}Place`, t`Lieu ${ofName(text.toLowerCase())}`, place && habits.place(place), item?.fields.PLAC ?? '', comparePlaces);
    }
    const isSubject = person.id === act.subject;
    if (isSubject && mainEvents[act.kind]) {
      const item = known && eventCard(form, mainEvents[act.kind]);
      const named = role => act.people.filter(other => other.role === role).map(actName);
      if (act.kind === 'baptême') {
        for (const [tag, text, name] of [['_GDD', t`Parrain`, named('parrain')[0]], ['_GMM', t`Marraine`, named('marraine')[0]]]) row(tag, text, name, item?.fields[tag] ?? '', compareNames);
      }
      const witnesses = named('témoin');
      if (!item?.fields._WT1 && !item?.fields._WT2) ['_WT1', '_WT2'].forEach((tag, index) => act.kind !== 'sépulture' && row(tag, t`Témoin`, witnesses[index], '', null));
      if (!item?.sources.some(source => source.text === act.source)) row('source', t`Source`, act.source, '', null);
    }
    if (!form.items.some(item => item.tag === 'OCCU' && nameKey(item.value) === nameKey(person.job))) row('job', t`Profession`, person.job, '', null);
    if (!form.items.some(item => item.tag === 'RESI' && comparePlaces(item.fields.PLAC, person.residence) === 'same')) {
      row('residence', t`Résidence`, person.residence && habits.place(person.residence), '', null);
    }
    for (const [side, text] of [['father', t`Père`], ['mother', t`Mère`]]) {
      const parent = person[side] && decided.get(person[side]);
      if (!parent || parent === 'skip') continue;
      const current = known ? parentsOf(project, known.id) : [];
      if (current.includes(parent)) {
        rows.push({ state: 'same' });
        continue;
      }
      const plan = known && project.people.has(parent) ? planLink(project, { anchorId: known.id, role: 'parent', personId: parent })
        : { error: current.length >= 2 ? t`${known.name} a déjà deux parents dans l’arbre.` : '' };
      rows.push({ key: `${person.id}.${side}`, field: side, label: text, value: label(person[side]), current: '', state: 'add', error: plan.error ?? '', fixed: true });
    }
    return { ...base, ...finish(rows) };
  });

  const marriages = act.marriages.map((marriage, index) => {
    const ends = [marriage.husband, marriage.wife].map(id => decided.get(id));
    if (ends.includes('skip')) return { marriage, rows: [], same: 0 };
    const both = ends.every(id => project.people.has(id));
    const family = both ? commonFamily(project, ...ends) : null;
    const union = family && readPersonForm(project, ends[0]).form.unions.find(item => item.familyId === family.id);
    const item = union && marriageOf(union, marriage.date);
    const rows = [];
    const key = field => `m${index}.${field}`;
    if (family) rows.push({ state: 'same' });
    else {
      const { error = '' } = both ? planLink(project, { anchorId: ends[0], role: 'partner', personId: ends[1] }) : {};
      rows.push({ key: key('link'), field: 'link', label: t`Couple`, value: t`${label(marriage.husband)} et ${label(marriage.wife)}`, current: '', state: 'add', error, fixed: true });
    }
    if (marriage.date) {
      const current = item?.fields.DATE ?? '';
      rows.push({ key: key('date'), field: 'date', label: t`Date`, value: marriage.date, current, date: true, error: checkDate(marriage.date).error,
        state: current ? compareDates(checkDate(current).value || current, marriage.date) : 'add' });
    }
    if (marriage.place) {
      const [value, current] = [habits.place(marriage.place), item?.fields.PLAC ?? ''];
      rows.push({ key: key('place'), field: 'place', label: t`Lieu`, value, current, error: '', state: comparePlaces(current, value) });
    }
    if (act.kind === 'mariage' && index === 0) {
      const witnesses = act.people.filter(person => person.role === 'témoin').map(actName);
      if (!item?.fields._WT1 && !item?.fields._WT2) {
        ['_WT1', '_WT2'].forEach((tag, at) => witnesses[at] && rows.push({ key: key(tag), field: tag, label: t`Témoin`, value: witnesses[at], current: '', error: '', state: 'add' }));
      }
      if (!item?.sources.some(source => source.text === act.source)) rows.push({ key: key('source'), field: 'source', label: t`Source`, value: act.source, current: '', error: '', state: 'add' });
    }
    return { marriage, ...finish(rows) };
  });
  return { act, people, marriages };
}

const isRelative = (act, person) => act.people.some(other => [other.father, other.mother].includes(person.id)) ||
  act.marriages.some(item => item.date && [item.husband, item.wife].includes(person.id));

/** Changes a value of the act after a correction typed by the reader. */
export function correctAct(act, key, value) {
  const [owner, field] = key.split('.');
  if (field === 'source') act.source = value;
  else if (/^m\d+$/.test(owner)) {
    const marriage = act.marriages[Number(owner.slice(1))];
    if (field.startsWith('_WT')) correctName(act, 'témoin', field === '_WT1' ? 0 : 1, value);
    else marriage[field] = value;
  } else if (field.startsWith('_')) {
    const [role, index] = { _GDD: ['parrain', 0], _GMM: ['marraine', 0], _WT1: ['témoin', 0], _WT2: ['témoin', 1] }[field];
    correctName(act, role, index, value);
  } else {
    const person = act.people.find(item => item.id === owner);
    person[field] = value;
    person.guessed.delete(field);
  }
}

function correctName(act, role, index, value) {
  const person = act.people.filter(item => item.role === role)[index];
  const parts = value.trim().split(/\s+/);
  person.surname = parts.length > 1 ? parts.pop() : '';
  person.given = parts.join(' ');
}

const checkedRows = part => new Map(part.rows.filter(row => row.checked).map(row => [row.field, row]));
export const planSize = plan => [...plan.people, ...plan.marriages].reduce((sum, part) => sum + checkedRows(part).size, 0);

function write(item, tag, row) {
  if (row) item.fields[tag] = row.date ? dateInputText(checkDate(row.value).value) : row.value.trim();
}

function fillPerson(project, { person, target }, rows, act, note) {
  const { form, initial } = readPersonForm(project, project.people.has(target) ? target : null);
  for (const field of ['given', 'surname']) if (rows.has(field)) form.name[field] = rows.get(field).value.trim();
  if (rows.has('sex')) form.sex = person.sex;
  const isMain = event => person.id === act.subject && mainEvents[act.kind] === event;
  for (const event of Object.keys(events)) {
    const more = isMain(event) ? ['_GDD', '_GMM', '_WT1', '_WT2'].filter(tag => rows.has(tag)) : [];
    const wanted = [`${event}Date`, `${event}Place`].some(field => rows.has(field)) || more.length || isMain(event) && (rows.has('source') || note);
    if (!wanted) continue;
    let item = eventCard(form, event);
    if (!item) {
      // Cent Familles only knows CHR.
      const tag = event === 'baptism' && /^CENT FAMILLES\b/i.test(project.software) ? 'CHR' : events[event][1][0];
      form.items.push(item = newItem(tag));
    }
    write(item, 'DATE', rows.get(`${event}Date`));
    write(item, 'PLAC', rows.get(`${event}Place`));
    for (const tag of more) write(item, tag, rows.get(tag));
    if (isMain(event) && rows.has('source')) item.sources.push({ ...newSource(), text: rows.get('source').value.trim() });
  }
  const when = checkDate(act.date).value ? act.date : '';
  if (rows.has('job')) form.items.push({ ...newItem('OCCU'), value: rows.get('job').value.trim(), fields: { ...newItem('OCCU').fields, DATE: when } });
  if (rows.has('residence')) form.items.push({ ...newItem('RESI'), fields: { ...newItem('RESI').fields, PLAC: rows.get('residence').value.trim(), DATE: when } });
  if (note) form.notes.push({ ...newNote(), text: note });
  return savePersonForm(project, form, initial);
}

function linkChild(project, child, parents) {
  const missing = parents.filter(id => !parentsOf(project, child).includes(id));
  if (!missing.length) return project;
  const origin = familyOverview(project, child).origins.find(item => item.parents.length);
  if (!origin && parents.length === 2) {
    const [father, mother] = parents;
    const next = commonFamily(project, father, mother) ? project : linkPeople(project, { anchorId: father, role: 'partner', personId: mother });
    return linkPeople(next, { anchorId: father, role: 'child', familyId: commonFamily(next, father, mother).id, personId: child });
  }
  return missing.reduce((next, id) => linkPeople(next, {
    anchorId: child, role: 'parent', familyId: familyOverview(next, child).origins.find(item => item.parents.length)?.family.id, personId: id,
  }), project);
}

/**
 * Writes the ticked rows of a plan. note: the text of the act, to keep as a note.
 * Returns { project, subject: profile id, people: Map act person → profile id }.
 */
export function applyAct(project, plan, { note = '' } = {}) {
  const { act } = plan;
  const ids = new Map();
  let next = project;
  for (const part of plan.people) {
    if (part.target === 'skip') continue;
    const rows = checkedRows(part);
    const text = part.person.id === act.subject ? note : '';
    const known = project.people.has(part.target);
    if (known && ![...rows.values()].some(row => !['father', 'mother'].includes(row.field)) && !text) {
      ids.set(part.person.id, part.target);
      continue;
    }
    if (!known && !rows.has('given') && !rows.has('surname')) throw new Error(t`Garde au moins le prénom ou le nom ${ofName(actName(part.person))}, ou choisis « Ne pas l’ajouter ».`);
    const saved = fillPerson(next, part, rows, act, text);
    next = saved.project;
    ids.set(part.person.id, saved.id);
  }
  for (const part of plan.people) {
    const rows = checkedRows(part);
    const parents = ['father', 'mother'].filter(side => rows.has(side)).map(side => ids.get(part.person[side]));
    // A parent already linked still tells which couple the other one belongs to.
    if (parents.length) next = linkChild(next, ids.get(part.person.id), parents);
  }
  for (const { marriage, rows: all } of plan.marriages) {
    const rows = checkedRows({ rows: all });
    const [husband, wife] = [marriage.husband, marriage.wife].map(id => ids.get(id));
    if (!husband || !wife || !rows.size) continue;
    if (!commonFamily(next, husband, wife)) {
      if (!rows.has('link')) continue;
      next = linkPeople(next, { anchorId: husband, role: 'partner', personId: wife });
    }
    const details = [...rows.keys()].filter(field => field !== 'link');
    if (!details.length) continue;
    const { form, initial } = readPersonForm(next, husband);
    const union = form.unions.find(item => item.familyId === commonFamily(next, husband, wife).id);
    let item = marriageOf(union, marriage.date);
    if (!item) union.items.push(item = newItem('MARR', 'union'));
    write(item, 'DATE', rows.get('date'));
    write(item, 'PLAC', rows.get('place'));
    for (const tag of ['_WT1', '_WT2']) write(item, tag, rows.get(tag));
    if (rows.has('source')) item.sources.push({ ...newSource(), text: rows.get('source').value.trim() });
    next = savePersonForm(next, form, initial).project;
  }
  return { project: next, subject: ids.get(act.subject) ?? ids.values().next().value ?? null, people: ids };
}

/** The surnames of the tree, most frequent first: they help to read the names of an act. */
export function treeSurnames(project, limit = 120) {
  const count = new Map();
  for (const { surname } of project.people.values()) if (surname) count.set(surname, (count.get(surname) ?? 0) + 1);
  return [...count].sort((a, b) => b[1] - a[1]).slice(0, limit).map(([name]) => name);
}
