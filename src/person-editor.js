import { buildProject, surnameOf, writeAt } from './gedcom.js';
import { newItem, newNote, readPersonForm, savePersonForm } from './person-form.js';

const first = (node, tag) => node?.children.find(child => child.tag === tag);
const nodeValue = (node, tag) => first(node, tag)?.value || '';
const node = (tag, value = '', children = [], id) => ({ tag, value, children, id });
const reference = /^@[^@]+@$/;
const editableNote = person => person?.children.find(item => item.tag === 'NOTE' && !reference.test(item.value));

export function readPersonFields(person) {
  const name = first(person, 'NAME');
  const [before = '', , after = ''] = (name?.value || '').split('/');
  const birth = first(person, 'BIRT');
  const death = first(person, 'DEAT');
  const residence = first(person, 'RESI');
  return {
    given: nodeValue(name, 'GIVN') || before.trim(),
    surname: surnameOf(name),
    suffix: after.trim(),
    sex: nodeValue(person, 'SEX'),
    birthDate: nodeValue(birth, 'DATE'),
    birthPlace: nodeValue(birth, 'PLAC'),
    deathDate: nodeValue(death, 'DATE'),
    deathPlace: nodeValue(death, 'PLAC'),
    job: nodeValue(person, 'OCCU'),
    residence: nodeValue(residence, 'PLAC') || residence?.value || '',
    note: editableNote(person)?.value || '',
  };
}

function updateValue(parent, existing, tag, value) {
  if (!existing) {
    if (value) parent.children.push(node(tag, value));
    return;
  }
  if (value || existing.children.length) existing.value = value;
  else parent.children.splice(parent.children.indexOf(existing), 1);
}

export function emptyTree() {
  return buildProject([
    node('HEAD', '', [node('GEDC', '', [node('VERS', '7.0')]), node('SOUR', 'Rameau')]),
    node('TRLR'),
  ]);
}

/** Saves the few common fields of a person (used by scripts and tests; the editor saves a full form). */
export function savePerson(project, id, fields, relationship) {
  const { form, initial } = readPersonForm(project, id);
  const set = (key, value) => value !== undefined && (form.name[key] = String(value));
  for (const key of ['given', 'surname', 'suffix']) set(key, fields[key]);
  if (fields.sex !== undefined) form.sex = fields.sex;
  const card = (tag, create) => {
    let item = form.items.find(entry => entry.tag === tag);
    if (!item && create) form.items.push(item = newItem(tag));
    return item;
  };
  for (const [prefix, tag] of [['birth', 'BIRT'], ['death', 'DEAT']]) {
    const date = fields[prefix + 'Date'];
    const place = fields[prefix + 'Place'];
    const item = card(tag, Boolean(date || place));
    if (!item) continue;
    if (date !== undefined) item.fields.DATE = String(date);
    if (place !== undefined) item.fields.PLAC = String(place);
    if (item.index !== null && !item.fields.DATE.trim() && !item.fields.PLAC.trim() && item.extras.length === 0 && item.sources.length === 0 &&
      Object.values(item.fields).every(value => !value)) form.items.splice(form.items.indexOf(item), 1);
  }
  if (fields.job !== undefined) {
    const item = card('OCCU', Boolean(fields.job));
    if (item) item.value = String(fields.job);
  }
  if (fields.residence !== undefined) {
    const item = card('RESI', Boolean(fields.residence));
    if (item) item.fields.PLAC = String(fields.residence);
  }
  if (fields.note !== undefined) {
    if (form.notes.length) form.notes[0].text = String(fields.note);
    else if (fields.note) form.notes.push({ ...newNote(), text: String(fields.note) });
  }
  return savePersonForm(project, form, initial, relationship);
}

export function exportGedcom(project) {
  const roots = structuredClone(project.roots);
  let header = roots.find(item => item.tag === 'HEAD');
  if (!header) {
    header = node('HEAD', '', [node('GEDC', '', [node('VERS', '5.5.1')])]);
    roots.unshift(header);
  }
  let standard = first(header, 'GEDC');
  if (!standard) {
    standard = node('GEDC');
    header.children.push(standard);
  }
  if (!nodeValue(standard, 'VERS')) updateValue(standard, first(standard, 'VERS'), 'VERS', '5.5.1');
  const version = nodeValue(standard, 'VERS');
  const legacy = !version.startsWith('7.');
  const charset = first(header, 'CHAR');
  if (legacy || charset) updateValue(header, charset, 'CHAR', legacy ? 'UTF-8' : '');
  if (!roots.some(item => item.tag === 'TRLR')) roots.push(node('TRLR'));
  const lines = [];
  function writeText(prefix, value, depth) {
    if (!legacy || prefix.length >= 252 || prefix.length + value.length < 253) {
      lines.push(value ? prefix + ' ' + value : prefix);
      return;
    }
    const characters = Array.from(value);
    let offset = 0;
    while (offset < characters.length) {
      const limit = 252 - prefix.length;
      lines.push(prefix + ' ' + characters.slice(offset, offset + limit).join(''));
      offset += limit;
      prefix = `${depth + 1} CONC`;
    }
  }
  function write(record, depth) {
    const [value, ...continuation] = record.value.split(/\r\n|\n|\r/).map(text => legacy ? text : writeAt(text));
    const prefix = [depth, record.id, record.tag].filter(part => part !== undefined).join(' ');
    writeText(prefix, value, depth);
    for (const text of continuation) writeText(`${depth + 1} CONT`, text, depth);
    for (const child of record.children) write(child, depth + 1);
  }
  for (const root of roots) write(root, 0);
  return lines.join('\r\n') + '\r\n';
}
