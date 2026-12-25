import { dateWords, linkDate, monthNumbers } from './date-words.js';
import { standardDate } from './standard-date.js';
import { t } from './i18n.js';
import { eventChildren, familyEventLabel, hasContent, visibleEvents } from './events.js';
import { buildProject, formatGedcomDate, formatPlace, freeId, gedcomFieldLabel, isConfidential, isConfirmation, isConfirmed, onlyConfidential, readableCode, setConfidential, setConfirmed, surnameOf } from './gedcom.js';
import { linkPeople } from './kinship.js';

// The editor works on a plain "form" read from a person's GEDCOM record and the
// unions they are a partner in. Saving writes back only what changed, so every
// field Rameau does not know about survives an edit untouched.

const node = (tag, value = '', children = [], id) => ({ tag, value, children, id });
const first = (record, tag) => record?.children.find(child => child.tag === tag);
const pointer = /^@[^@]+@$/;
const witnesses = ['_WT1', '_WT2'];
const godparents = ['_GDD', '_GMM'];

/** Sub-fields an event or fact card can show, in display order. */
export const fieldKinds = {
  TYPE: { label: t`Nom de l’événement`, placeholder: t`Service militaire, communion…` },
  DATE: { label: t`Date`, kind: 'date', placeholder: t`12/03/1890, vers 1890…` },
  TIME: { label: t`Heure`, kind: 'time', placeholder: '14:30' },
  PLAC: { label: t`Lieu`, kind: 'place', placeholder: t`Ville, département…` },
  AGE: { label: t`Âge`, placeholder: t`42 ans` },
  CAUS: { label: t`Cause` },
  AGNC: { label: t`Circonstances` },
  _GDD: { label: t`Parrain`, kind: 'person' },
  _GMM: { label: t`Marraine`, kind: 'person' },
  _WT1: { label: t`Témoin`, kind: 'person' },
  _WT2: { label: t`Second témoin`, kind: 'person' },
  _WGT: { label: t`Poids`, placeholder: t`3,2 kg` },
  _SIZ: { label: t`Taille`, placeholder: '50 cm' },
  NOTE: { label: t`Note`, kind: 'text' },
};

const event = (label, more = ['TIME', ...witnesses, 'NOTE'], extra = {}) =>
  ({ label, fields: ['DATE', 'PLAC'], more, ...extra });
const fact = (label, valueLabel, placeholder) =>
  ({ label, group: 'facts', valueLabel, placeholder, fields: ['DATE', 'PLAC'], more: ['NOTE'] });
const baptism = () => event(t`Baptême`, ['TIME', ...godparents, ...witnesses, 'NOTE']);

/** What can be recorded about a person or a union. */
export const itemKinds = {
  BIRT: event(t`Naissance`, ['TIME', '_WGT', '_SIZ', ...witnesses, 'NOTE'], { single: true }),
  CHR: baptism(),
  BAPM: baptism(),
  CONF: event(t`Confirmation`, [...godparents, 'NOTE']),
  FCOM: event(t`Première communion`),
  DEAT: event(t`Décès`, ['TIME', 'AGE', 'CAUS', 'AGNC', ...witnesses, 'NOTE'], { single: true }),
  BURI: event(t`Inhumation`, ['TIME', 'NOTE']),
  CREM: event(t`Crémation`, ['NOTE']),
  GRAD: event(t`Diplôme`, ['NOTE']),
  ORDN: event(t`Ordination`, ['NOTE']),
  NATU: event(t`Naturalisation`, ['NOTE']),
  EMIG: event(t`Émigration`, ['NOTE']),
  IMMI: event(t`Immigration`, ['NOTE']),
  CENS: event(t`Recensement`, ['NOTE']),
  WILL: event(t`Testament`, ['NOTE']),
  PROB: event(t`Homologation du testament`, ['NOTE']),
  RETI: event(t`Retraite`, ['NOTE']),
  EVEN: event(t`Autre événement`, ['TIME', ...witnesses, 'NOTE'], { typed: true }),
  OCCU: fact(t`Profession`, t`Métier`, t`Menuisier, institutrice…`),
  RESI: { label: t`Résidence`, group: 'facts', fields: ['PLAC', 'DATE'], more: ['NOTE'] },
  EDUC: fact(t`Études`, t`Formation`),
  TITL: fact(t`Titre`, t`Titre`, t`Docteur, comte…`),
  RELI: fact(t`Religion`, t`Religion`),
  NATI: fact(t`Nationalité`, t`Nationalité`),
  DSCR: fact(t`Description physique`, t`Description`),
};

export const unionKinds = {
  ENGA: event(t`Fiançailles`, ['NOTE']),
  MARB: event(t`Publication des bans`, ['NOTE']),
  MARC: event(t`Contrat de mariage`, ['NOTE']),
  MARR: { ...event(t`Mariage`, ['TYPE', 'TIME', 'NOTE']), fields: ['DATE', 'PLAC', ...witnesses] },
  DIVF: event(t`Demande de divorce`, ['NOTE']),
  DIV: event(t`Divorce`, ['NOTE']),
  ANUL: event(t`Annulation`, ['NOTE']),
  EVEN: event(t`Autre événement`, ['TIME', ...witnesses, 'NOTE'], { typed: true }),
};

export const kindsFor = scope => scope === 'union' ? unionKinds : itemKinds;
const memberTags = new Set(['HUSB', 'WIFE', 'PART', 'CHIL']);

// ---------------------------------------------------------------------------
// Dates: GEDCOM <-> what people type.

const gedcomMonths = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
const plain = text => text.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase()
  .replace(/[’']/g, '\'').replace(/\s+/g, ' ').trim();

function checkedDate(day, month, year, source) {
  if (month < 1 || month > 12) throw new Error(t`La date « ${source} » a un mois invalide.`);
  if (day === undefined) return `${gedcomMonths[month - 1]} ${year}`;
  const date = new Date(Date.UTC(Number(year), month - 1, day));
  date.setUTCFullYear(Number(year));
  if (date.getUTCDate() !== day) throw new Error(t`La date « ${source} » n’existe pas.`);
  return `${day} ${gedcomMonths[month - 1]} ${year}`;
}

function simpleDate(text, source) {
  let match;
  if ((match = text.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/))) return checkedDate(Number(match[3]), Number(match[2]), match[1], source);
  if ((match = text.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{3,4})$/))) return checkedDate(Number(match[1]), Number(match[2]), match[3], source);
  if ((match = text.match(/^(\d{1,2})[/.-](\d{3,4})$/))) return checkedDate(undefined, Number(match[1]), match[2], source);
  if ((match = text.match(/^(\d{1,2})(?:er|st|nd|rd|th)? (?:de |of )?([a-z]+)\.?,? (?:del? )?(\d{3,4})$/)) && monthNumbers[match[2]]) {
    return checkedDate(Number(match[1]), monthNumbers[match[2]], match[3], source);
  }
  if ((match = text.match(/^([a-z]+)\.? (\d{1,2})(?:st|nd|rd|th)?,? (\d{3,4})$/)) && monthNumbers[match[1]]) {
    return checkedDate(Number(match[2]), monthNumbers[match[1]], match[3], source);
  }
  if ((match = text.match(/^([a-z]+)\.? (?:del? )?(\d{3,4})$/)) && monthNumbers[match[1]]) return checkedDate(undefined, monthNumbers[match[1]], match[2], source);
  if ((match = text.match(/^(\d{3,4})$/))) return match[1];
  return null;
}

const prefixes = [
  [/^(?:vers|env\.?|environ|circa|ca\.?|~|abt|about|around|hacia|alrededor de|sobre)\s*(.+)$/, 'ABT'],
  [/^(?:avant|av\.?|bef|before|antes del?)\s+(.+)$/, 'BEF'],
  [/^(?:apres|ap\.?|aft|after|despues del?)\s+(.+)$/, 'AFT'],
  [/^(?:estime|est|estimated|estimado)\s+(.+)$/, 'EST'],
  [/^(?:calcule|cal|calculated|calculado)\s+(.+)$/, 'CAL'],
  [/^(?:depuis|a partir de|des|from|since|desde(?: el)?)\s+(.+)$/, 'FROM'],
  [/^(?:jusqu'(?:a|au|en)|to|until|hasta(?: el)?)\s+(.+)$/, 'TO'],
];

/**
 * Turns what someone typed ("12/03/1890", "vers 1890", "entre 1890 et 1895"…) into a
 * GEDCOM date. Text that is not recognized is kept as typed (recognized: false).
 */
export function parseDateInput(input) {
  const source = String(input ?? '').trim();
  if (!source) return { value: '', recognized: true };
  const text = plain(source);
  let match;
  if ((match = text.match(/^(?:entre|bet|between)\s+(.+?)\s+(?:et|and|y)\s+(.+)$/))) {
    const [a, b] = [simpleDate(match[1], source), simpleDate(match[2], source)];
    if (a && b) return { value: `BET ${a} AND ${b}`, recognized: true };
  }
  if ((match = text.match(/^(?:du|from|desde(?: el)?|del?)\s+(.+?)\s+(?:au|to|hasta(?: el)?|al?)\s+(.+)$/))) {
    const [a, b] = [simpleDate(match[1], source), simpleDate(match[2], source)];
    if (a && b) return { value: `FROM ${a} TO ${b}`, recognized: true };
  }
  for (const [pattern, keyword] of prefixes) {
    const found = text.match(pattern);
    const date = found && simpleDate(found[1], source);
    if (date) return { value: `${keyword} ${date}`, recognized: true };
  }
  const date = simpleDate(text, source);
  return date ? { value: date, recognized: true } : { value: source, recognized: false };
}

function simpleDateText(gedcom) {
  let match;
  if ((match = gedcom.match(/^(\d{1,2}) ([A-Z]{3}) (\d{3,4})$/)) && gedcomMonths.includes(match[2])) {
    return `${match[1].padStart(2, '0')}/${String(gedcomMonths.indexOf(match[2]) + 1).padStart(2, '0')}/${match[3]}`;
  }
  if ((match = gedcom.match(/^([A-Z]{3}) (\d{3,4})$/)) && gedcomMonths.includes(match[1])) {
    return linkDate(`${dateWords.months[gedcomMonths.indexOf(match[1])]} ${match[2]}`);
  }
  return /^\d{3,4}$/.test(gedcom) ? gedcom : null;
}

const sameDate = (a, b) => a.replace(/\b0(\d)\b/g, '$1') === b.replace(/\b0(\d)\b/g, '$1');

/** A GEDCOM date as it is shown in the editor; dates Rameau cannot write back stay as they are. */
export function dateInputText(value) {
  const gedcom = String(value ?? '').trim().replace(/\s+/g, ' ');
  if (!gedcom) return '';
  const upper = standardDate(gedcom).toUpperCase();
  let text = null;
  let match;
  if ((match = upper.match(/^BET (.+) AND (.+)$/))) {
    const [a, b] = [simpleDateText(match[1]), simpleDateText(match[2])];
    if (a && b) text = `${dateWords.terms.BET} ${a} ${dateWords.terms.AND} ${b}`;
  } else if ((match = upper.match(/^FROM (.+) TO (.+)$/))) {
    const [a, b] = [simpleDateText(match[1]), simpleDateText(match[2])];
    if (a && b) text = `${dateWords.terms.FROM} ${a} ${dateWords.terms.TO} ${b}`;
  } else if ((match = upper.match(/^(ABT|BEF|AFT|EST|CAL|FROM|TO) (.+)$/))) {
    const date = simpleDateText(match[2]);
    const words = { ...dateWords.terms, FROM: dateWords.since, TO: dateWords.until };
    if (date) text = `${words[match[1]]} ${date}`;
  } else {
    text = simpleDateText(upper);
  }
  if (!text) return gedcom;
  try {
    return sameDate(parseDateInput(text).value, upper) ? text : gedcom;
  } catch {
    return gedcom;
  }
}

/** A short reading of a typed date, to confirm how it will be understood. */
export function describeDateInput(input) {
  if (!String(input ?? '').trim()) return { text: '', error: false };
  try {
    const { value, recognized } = parseDateInput(input);
    return recognized
      ? { text: formatGedcomDate(value), error: false }
      : { text: t`Format non reconnu : la date sera gardée telle quelle.`, error: false, warning: true };
  } catch (error) {
    return { text: error.message, error: true };
  }
}

// ---------------------------------------------------------------------------
// Reading a record into a form.

function nameParts(name) {
  const [before = '', , after = ''] = (name?.value || '').split('/');
  const clean = text => text.replaceAll('_', ' ').replace(/\s+/g, ' ').trim();
  return {
    given: clean(first(name, 'GIVN')?.value || before),
    surname: surnameOf(name),
    suffix: clean(after),
    nickname: first(name, 'NICK')?.value.trim() || '',
  };
}

/** How each child of a record is handled by the editor. */
function classify(record, scope) {
  const kinds = kindsFor(scope);
  const seen = new Set();
  // Cent Familles repeats a marriage as a bare « EVEN, TYPE Mariage », which profiles do not show: a card
  // for it would look like one more marriage to fill in.
  const repeated = new Set(scope === 'union' && record.children.some(child => child.tag === 'MARR')
    ? record.children.filter(child => child.tag === 'EVEN' && hasContent(child) && !visibleEvents(record.children).includes(child)) : []);
  return record.children.map(child => {
    const once = tag => !seen.has(tag) && seen.add(tag);
    if (scope === 'person' && child.tag === 'NAME' && once('NAME')) return 'name';
    if (scope === 'person' && child.tag === 'SEX' && once('SEX')) return 'sex';
    if (scope === 'person' && onlyConfidential(child)) return 'confidential';
    if (scope === 'person' && isConfirmation(child)) return 'confirmed';
    if (scope === 'person' && ['FAMC', 'FAMS'].includes(child.tag)) return 'keep';
    if (scope === 'union' && memberTags.has(child.tag)) return 'keep';
    if (repeated.has(child)) return 'extra';
    if (Object.hasOwn(kinds, child.tag)) return 'item';
    if (child.tag === 'NOTE' && !pointer.test(child.value)) return 'note';
    return 'extra';
  });
}

function timeNode(item) {
  return first(item, '_HOR') ?? first(first(item, 'DATE'), 'TIME');
}

function readFieldValue(item, tag, context) {
  if (tag === 'TIME') return timeNode(item)?.value.trim() ?? '';
  const child = first(item, tag);
  if (!child) return '';
  if (tag === 'DATE') return dateInputText(child.value);
  if (tag === 'PLAC') return formatPlace(child.value, context.placesReversed);
  if (tag === 'NOTE' && pointer.test(child.value)) return '';
  return child.value;
}

const sourceTitle = record => record?.tag === 'SOUR' ? first(record, 'TITL')?.value.trim() || '' : '';

/**
 * The sources a card shows as plain text: a description written on the event, or a link to a
 * source record. A citation with details of its own (page, quote…) stays with the other data.
 */
function plainSources(item, records) {
  return eventChildren(item).filter(child => child.tag === 'SOUR' && !child.children.length && child.value.trim() && !/[\r\n]/.test(child.value))
    .map(citation => ({ citation, text: pointer.test(citation.value) ? sourceTitle(records.get(citation.value)) : citation.value.trim() }))
    .filter(source => source.text);
}

/** Children that a card shows as fields; everything else is listed under it. */
function fieldChildren(item, kind) {
  const handled = new Set();
  for (const tag of [...(kind.typed ? ['TYPE'] : []), ...kind.fields, ...kind.more]) {
    if (tag === 'TIME') {
      const time = first(item, '_HOR');
      if (time) handled.add(time);
      continue;
    }
    const child = first(item, tag);
    if (child && !(tag === 'NOTE' && pointer.test(child.value))) handled.add(child);
  }
  return handled;
}

function describeNode(child, project, parentTag) {
  const target = project.records.get(child.value);
  const label = gedcomFieldLabel(child, parentTag);
  if (!target) return { label, linked: '' };
  if (target.tag === 'INDI') return { label, linked: project.people.get(target.id)?.name || t`Personne` };
  const title = first(target, 'TITL')?.value || first(target, 'FILE')?.value || target.value || first(target, 'NAME')?.value || '';
  return { label, linked: title.trim() || t`Fiche liée` };
}

function summarize(children, project, parentTag, depth = 0) {
  return children.filter(child => child.value.trim() || child.children.length).map(child => {
    const { label, linked } = describeNode(child, project, parentTag);
    const text = linked || (child.tag === 'DATE' ? formatGedcomDate(child.value) : readableCode(child, parentTag).trim());
    const nested = depth < 1 && child.children.length ? summarize(child.children, project, child.tag, depth + 1) : '';
    return [label + (text ? ` : ${text}` : ''), nested && `(${nested})`].filter(Boolean).join(' ');
  }).join(' · ');
}

function readExtra(child, index, project, parentTag, depth = 0, hidden = new Set()) {
  const { label, linked } = describeNode(child, project, parentTag);
  const editable = !pointer.test(child.value);
  const nested = depth < 3;
  return {
    uid: nextUid(), index, tag: child.tag, label,
    value: editable ? child.value : '',
    linked, editable,
    multiline: child.value.includes('\n') || child.value.length > 90 || child.tag === 'NOTE',
    children: nested ? child.children.map((grandchild, position) => hidden.has(grandchild) ? null
      : readExtra(grandchild, position, project, child.tag, depth + 1, hidden)).filter(Boolean) : [],
    details: nested ? '' : summarize(child.children, project, child.tag),
  };
}

let uid = 0;
const nextUid = () => `item-${++uid}`;

function readItem(child, index, scope, project, family) {
  const kind = kindsFor(scope)[child.tag];
  const context = { placesReversed: project.placesReversed };
  const handled = fieldChildren(child, kind);
  const sources = plainSources(child, project.records);
  for (const { citation } of sources) handled.add(citation);
  // An event nested in itself (Cent Familles) only to hold sources has nothing more to show.
  for (const inner of child.children) {
    if (inner.tag === child.tag && inner.children.length && inner.children.every(grandchild => handled.has(grandchild))) handled.add(inner);
  }
  const residenceInValue = child.tag === 'RESI' && child.value.trim() && !first(child, 'PLAC');
  const fields = {};
  for (const tag of ['TYPE', ...kind.fields, ...kind.more]) fields[tag] = tag === 'TYPE' && !kind.typed && !kind.more.includes('TYPE') ? '' : readFieldValue(child, tag, context);
  if (residenceInValue) fields.PLAC = formatPlace(child.value, project.placesReversed);
  const shown = [...(kind.typed ? ['TYPE'] : []), ...kind.fields, ...kind.more.filter(tag => fields[tag])];
  return {
    uid: nextUid(), index, tag: child.tag, scope,
    label: family && child.tag === 'MARR' ? familyEventLabel(project, { node: family }, child) : kind.label,
    value: kind.valueLabel ? child.value : '',
    residenceInValue: Boolean(residenceInValue),
    fields, shown,
    sources: sources.map(({ text }, position) => ({ uid: nextUid(), index: position, text })),
    extras: child.children.map((grandchild, position) => handled.has(grandchild) ? null : readExtra(grandchild, position, project, child.tag, 0, handled))
      .filter(Boolean),
  };
}

function readRecord(record, scope, project, family) {
  const roles = classify(record, scope);
  const items = [];
  const notes = [];
  const extras = [];
  record.children.forEach((child, index) => {
    if (roles[index] === 'item') items.push(readItem(child, index, scope, project, family));
    if (roles[index] === 'note') notes.push({ uid: nextUid(), index, text: child.value, details: summarize(child.children, project, 'NOTE') });
    if (roles[index] === 'extra') extras.push(readExtra(child, index, project, record.tag));
  });
  return { items, notes, extras };
}

/** Everything the editor shows for a person, or an empty form for a new one. */
export function readPersonForm(project, id = null, prefill = {}) {
  const record = id ? project.people.get(id)?.node : null;
  if (id && !record) throw new Error(t`Cette fiche n’existe plus.`);
  const person = record ? readRecord(record, 'person', project) : { items: [], notes: [], extras: [] };
  const unions = record ? [...project.families.values()]
    .filter(family => family.parents.has(id) && !family.children.has(id))
    .map(family => ({
      familyId: family.id,
      ...readRecord(family.node, 'union', project, family.node),
    })) : [];
  const name = nameParts(first(record, 'NAME'));
  const form = {
    id: record ? id : null,
    name,
    sex: first(record, 'SEX')?.value.trim() || '',
    confidential: Boolean(record) && isConfidential(record),
    confirmed: Boolean(record) && isConfirmed(record),
    ...person,
    unions,
    // What was changed in the family, in order: see family-draft.js.
    relations: [],
  };
  const initial = structuredClone(form);
  // A new person starts with a birth card ready to fill; it is dropped if left empty.
  if (!record) form.items.push({ ...newItem('BIRT'), template: true });
  if (prefill.given) form.name.given = prefill.given;
  if (prefill.surname) form.name.surname = prefill.surname;
  if (prefill.sex) form.sex = prefill.sex;
  return { form, initial };
}

/** A new, empty card for an event or fact. */
export function newItem(tag, scope = 'person') {
  const kind = kindsFor(scope)[tag];
  if (!kind) throw new Error(t`Type d’information inconnu : ${tag}.`);
  return {
    uid: nextUid(), index: null, tag, scope, label: kind.label, value: '', residenceInValue: false,
    fields: Object.fromEntries(['TYPE', ...kind.fields, ...kind.more].map(field => [field, ''])),
    shown: [...(kind.typed ? ['TYPE'] : []), ...kind.fields], sources: [], extras: [],
  };
}

/** A union started in the editor. */
export const newUnion = familyId => ({ familyId, created: true, items: [], notes: [], extras: [] });

export const newSource = () => ({ uid: nextUid(), index: null, text: '' });

export const newNote = () => ({ uid: nextUid(), index: null, text: '', details: '' });

// ---------------------------------------------------------------------------
// Writing a form back.

function updateValue(parent, existing, tag, value) {
  if (!existing) {
    if (value) parent.children.push(node(tag, value));
    return;
  }
  if (value || existing.children.length) existing.value = value;
  else parent.children.splice(parent.children.indexOf(existing), 1);
}

function fieldError(message, uid, field) {
  const error = new Error(message);
  error.field = { uid, field };
  return error;
}

function placeValue(text, context) {
  const value = text.trim();
  if (!context.placesReversed) return value;
  return value.split(',').map(part => part.trim()).filter(Boolean).reverse().join(',');
}

function writeField(target, tag, input, context, uid) {
  const value = tag === 'NOTE' || tag === 'TYPE' ? input.replace(/\s+$/, '') : input.trim();
  if (tag === 'DATE') {
    let date;
    try {
      date = parseDateInput(value).value;
    } catch (error) {
      throw fieldError(error.message, uid, 'DATE');
    }
    return updateValue(target, first(target, 'DATE'), 'DATE', date);
  }
  if (tag === 'TIME') {
    const existing = first(target, '_HOR') ?? first(first(target, 'DATE'), 'TIME');
    if (existing) return updateValue(existing === first(target, '_HOR') ? target : first(target, 'DATE'), existing, existing.tag, value);
    const date = first(target, 'DATE');
    // Cent Familles keeps the time next to the date; GEDCOM puts it under the date.
    if (date && !context.centFamilles) return updateValue(date, null, 'TIME', value);
    return updateValue(target, null, '_HOR', value);
  }
  if (tag === 'PLAC') return updateValue(target, first(target, 'PLAC'), 'PLAC', placeValue(value, context));
  if (tag === 'NOTE') {
    if (pointer.test(value)) throw fieldError(t`Ajoute du texte à la note pour la distinguer d’une référence GEDCOM.`, uid, 'NOTE');
    const note = target.children.find(child => child.tag === 'NOTE' && !pointer.test(child.value));
    return updateValue(target, note, 'NOTE', value);
  }
  return updateValue(target, first(target, tag), tag, value);
}

function writeExtras(children, extras, initialExtras, removed) {
  const before = new Map(initialExtras.map(extra => [extra.index, extra]));
  const kept = new Set(extras.map(extra => extra.index));
  for (const [index] of before) if (!kept.has(index)) removed.add(children[index]);
  for (const extra of extras) {
    const original = before.get(extra.index);
    const child = children[extra.index];
    if (!original || !child) continue;
    if (extra.editable && extra.value !== original.value) {
      child.value = extra.tag === 'NOTE' ? extra.value.replace(/\s+$/, '') : extra.value.trim();
    }
    if (!original.children.length) continue;
    const nestedRemoved = new Set();
    writeExtras([...child.children], extra.children, original.children, nestedRemoved);
    child.children = child.children.filter(grandchild => !nestedRemoved.has(grandchild));
  }
}

/** Nothing was written in this card. */
export function itemIsEmpty(item) {
  return !item.value.trim() && Object.values(item.fields).every(value => !String(value).trim()) &&
    item.sources.every(source => !source.text.trim());
}

/** What to write after SOUR: a link to a source record where the file uses them, plain text otherwise. */
function citationValue(text, context, uid) {
  if (pointer.test(text)) throw fieldError(t`Ajoute du texte à la source pour la distinguer d’une référence GEDCOM.`, uid, 'SOUR');
  const { records, roots } = context;
  const sources = roots.filter(record => record.id && record.tag === 'SOUR');
  const known = sources.find(record => sourceTitle(record) === text);
  if (known) return known.id;
  if (!sources.length && !context.gedcom7) return text;
  const record = node('SOUR', '', [node('TITL', text)], freeId(context.roots, 'S'));
  records.set(record.id, record);
  appendRecord(roots, record);
  return record.id;
}

function writeSources(target, item, original, context) {
  const existing = plainSources(target, context.records);
  const inner = target.children.find(child => child.tag === target.tag && !child.value.trim());
  for (const { index } of original?.sources ?? []) {
    const { citation, text } = existing[index];
    const next = item.sources.find(source => source.index === index);
    const value = next?.text.trim() ?? '';
    if (value === text) continue;
    if (value) citation.value = citationValue(value, context, next.uid);
    else for (const holder of [target, inner]) if (holder) holder.children = holder.children.filter(child => child !== citation);
  }
  for (const source of item.sources) {
    const text = source.text.trim();
    // Cent Familles keeps the sources of a marriage in a nested event: add new ones beside them.
    if (source.index === null && text) (inner ?? target).children.push(node('SOUR', citationValue(text, context, source.uid)));
  }
  if (inner && original?.sources.length && !inner.children.length) target.children = target.children.filter(child => child !== inner);
}

function writeItem(target, item, original, context) {
  const kind = kindsFor(item.scope)[item.tag];
  // Cent Familles writes empty placeholders ("1 DIV"): saving must not turn them into facts.
  const placeholder = original && !target.value && !target.children.length;
  const removed = new Set();
  writeExtras([...target.children], item.extras, original?.extras ?? [], removed);
  writeSources(target, item, original, context);
  if (kind.typed && !item.fields.TYPE.trim()) throw fieldError(t`Donne un nom à cet événement.`, item.uid, 'TYPE');
  if (kind.valueLabel && item.value !== (original?.value ?? '')) target.value = item.value.trim();
  for (const tag of ['TYPE', ...kind.fields, ...kind.more]) {
    const value = item.fields[tag] ?? '';
    if (value === (original?.fields[tag] ?? '')) continue;
    if (tag === 'PLAC' && original?.residenceInValue) {
      target.value = placeValue(value, context);
      continue;
    }
    writeField(target, tag, value, context, item.uid);
  }
  target.children = target.children.filter(child => !removed.has(child));
  // A card that stays in the form means the event happened, even with no date or place.
  if (!placeholder && !kind.valueLabel && item.tag !== 'RESI' && !target.value && !target.children.length) target.value = 'Y';
}

function insertNew(record, nodes, scope) {
  if (!nodes.length) return;
  const kinds = kindsFor(scope);
  const lastItem = record.children.findLastIndex(child => Object.hasOwn(kinds, child.tag) || ['NAME', 'SEX'].includes(child.tag));
  const before = record.children.findIndex(child => ['FAMC', 'FAMS', 'NOTE', 'SOUR', 'OBJE', 'CHAN', '_UID', 'CHIL'].includes(child.tag));
  const position = lastItem >= 0 ? lastItem + 1 : before >= 0 ? before : record.children.length;
  record.children.splice(position, 0, ...nodes);
}

function writeRecord(record, part, initialPart, scope, context) {
  const roles = classify(record, scope);
  const originalChildren = [...record.children];
  const removed = new Set();
  const initialItems = new Map(initialPart.items.map(item => [item.index, item]));
  const keptItems = new Set(part.items.filter(item => item.index !== null).map(item => item.index));
  const keptNotes = new Set(part.notes.filter(note => note.index !== null).map(note => note.index));
  originalChildren.forEach((child, index) => {
    if (roles[index] === 'item' && !keptItems.has(index)) removed.add(child);
    if (roles[index] === 'note' && !keptNotes.has(index)) removed.add(child);
  });
  for (const item of part.items) {
    if (item.index === null) continue;
    writeItem(originalChildren[item.index], item, initialItems.get(item.index), context);
  }
  const initialNotes = new Map(initialPart.notes.map(note => [note.index, note]));
  for (const note of part.notes) {
    if (note.index === null || note.text === initialNotes.get(note.index)?.text) continue;
    const text = note.text.replace(/\s+$/, '');
    if (pointer.test(text)) throw fieldError(t`Ajoute du texte à la note pour la distinguer d’une référence GEDCOM.`, note.uid, 'text');
    if (!text && !originalChildren[note.index].children.length) removed.add(originalChildren[note.index]);
    else originalChildren[note.index].value = text;
  }
  writeExtras(originalChildren, part.extras, initialPart.extras, removed);
  record.children = record.children.filter(child => !removed.has(child));
  const created = [];
  for (const item of part.items) {
    if (item.index !== null || itemIsEmpty(item) && (item.template || kindsFor(scope)[item.tag].valueLabel)) continue;
    const target = node(item.tag);
    writeItem(target, item, null, context);
    created.push(target);
  }
  insertNew(record, created, scope);
  for (const note of part.notes) {
    if (note.index !== null || !note.text.trim()) continue;
    if (pointer.test(note.text.trim())) throw fieldError(t`Ajoute du texte à la note pour la distinguer d’une référence GEDCOM.`, note.uid, 'text');
    const position = record.children.findIndex(child => child.tag === 'CHAN');
    record.children.splice(position < 0 ? record.children.length : position, 0, node('NOTE', note.text.replace(/\s+$/, '')));
  }
}

function appendRecord(roots, record) {
  const end = roots.findIndex(item => item.tag === 'TRLR');
  roots.splice(end < 0 ? roots.length : end, 0, record);
}

function writeName(person, name, initial) {
  const changed = key => name[key].trim() !== initial[key];
  for (const key of ['given', 'surname', 'suffix']) {
    if (changed(key) && /[/\r\n]/.test(name[key])) {
      throw fieldError(t`Le prénom, le nom et le suffixe doivent tenir sur une ligne, sans barre oblique.`, 'name', key);
    }
  }
  let record = first(person, 'NAME');
  if (!record) {
    record = node('NAME');
    person.children.unshift(record);
  }
  if (!record.value || ['given', 'surname', 'suffix'].some(changed)) {
    const [before = ''] = record.value.split('/');
    // Keep the exporter's habit of joining compound given names with underscores.
    const given = before.includes('_') && !before.trim().includes(' ') ? name.given.trim().replace(/\s+/g, '_') : name.given.trim();
    const parts = [given, name.surname.trim() ? `/${name.surname.trim()}/` : name.suffix.trim() ? '//' : '', name.suffix.trim()];
    record.value = parts.filter(Boolean).join(' ');
    for (const [key, tag] of [['given', 'GIVN'], ['surname', 'SURN']]) {
      const explicit = first(record, tag);
      if (explicit && changed(key)) updateValue(record, explicit, tag, name[key].trim());
    }
  }
  if (name.nickname.trim() !== initial.nickname) updateValue(record, first(record, 'NICK'), 'NICK', name.nickname.trim());
}

function writingContext(project, roots, records) {
  const version = first(first(roots.find(item => item.tag === 'HEAD'), 'GEDC'), 'VERS')?.value ?? '';
  return {
    placesReversed: project.placesReversed, centFamilles: /^CENT FAMILLES\b/i.test(project.software),
    // GEDCOM 7 only allows links to source records.
    gedcom7: version.trim().startsWith('7'), roots, records,
  };
}

/** Writes what the form says of the unions it started, once their families are in the tree. */
export function writeNewUnions(project, unions) {
  const roots = structuredClone(project.roots);
  const records = new Map(roots.filter(item => item.id).map(item => [item.id, item]));
  const context = writingContext(project, roots, records);
  for (const union of unions) {
    if (union.created && records.has(union.familyId)) writeRecord(records.get(union.familyId), union, newUnion(union.familyId), 'union', context);
  }
  return buildProject(roots);
}

/** Saves an edited form. Returns the new project and the id of the person. */
export function savePersonForm(project, form, initial, relationship) {
  if (!form.name.given.trim() && !form.name.surname.trim()) {
    throw fieldError(t`Saisis au moins un prénom ou un nom.`, 'name', 'given');
  }
  const roots = structuredClone(project.roots);
  const records = new Map(roots.filter(item => item.id).map(item => [item.id, item]));
  const existing = form.id ? records.get(form.id) : null;
  if (form.id && !existing) throw new Error(t`Cette fiche n’existe plus.`);
  const person = existing ?? node('INDI', '', [], freeId(roots, 'I'));
  const context = writingContext(project, roots, records);
  writeName(person, form.name, initial.name);
  if (form.sex !== initial.sex) updateValue(person, first(person, 'SEX'), 'SEX', form.sex);
  writeRecord(person, form, initial, 'person', context);
  if (form.confidential !== initial.confidential) setConfidential(person, form.confidential, context.gedcom7);
  if (form.confirmed !== initial.confirmed) setConfirmed(person, form.confirmed);
  const initialUnions = new Map(initial.unions.map(union => [union.familyId, union]));
  for (const union of form.unions) {
    const family = records.get(union.familyId);
    const before = initialUnions.get(union.familyId);
    if (family && before && !union.created) writeRecord(family, union, before, 'union', context);
  }
  if (!existing) appendRecord(roots, person);
  const saved = buildProject(roots);
  if (existing || !relationship) return { project: saved, id: person.id };
  return { project: linkPeople(saved, { ...relationship, personId: person.id }), id: person.id };
}
