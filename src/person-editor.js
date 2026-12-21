import { buildProject } from './gedcom.js';

const first = (node, tag) => node?.children.find(child => child.tag === tag);
const nodeValue = (node, tag) => first(node, tag)?.value || '';
const node = (tag, value = '', children = [], id) => ({ tag, value, children, id });
const reference = /^@[^@]+@$/;
const editableNote = person => person?.children.find(item => item.tag === 'NOTE' && !reference.test(item.value));

export function readPersonFields(person) {
  const name = first(person, 'NAME');
  const [before = '', surname = '', after = ''] = (name?.value || '').split('/');
  const birth = first(person, 'BIRT');
  const death = first(person, 'DEAT');
  const residence = first(person, 'RESI');
  return {
    given: nodeValue(name, 'GIVN') || before.trim(),
    surname: nodeValue(name, 'SURN') || surname.trim(),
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

function updateEvent(person, eventTag, changes) {
  if (!changes.length) return;
  let event = first(person, eventTag);
  if (!event) {
    event = node(eventTag);
    person.children.push(event);
  }
  for (const [tag, value] of changes) updateValue(event, first(event, tag), tag, value);
  if (!event.value && !event.children.length) person.children.splice(person.children.indexOf(event), 1);
}

function appendRecord(roots, record) {
  const end = roots.findIndex(item => item.tag === 'TRLR');
  roots.splice(end < 0 ? roots.length : end, 0, record);
}

function nextId(records, type) {
  let index = 1;
  while (records.has(`@${type}${index}@`)) index++;
  return `@${type}${index}@`;
}

export const relationshipLabels = { child: 'Enfant', parent: 'Parent', partner: 'Partenaire' };

export function relationshipFamilies(project, anchorId, role) {
  const anchor = project.people.get(anchorId);
  return [...(anchor?.families ?? [])].filter(family => {
    if (role === 'parent') return family.children.has(anchorId) && family.parents.size < 2;
    if (role === 'partner') return family.parents.has(anchorId) && family.parents.size === 1;
    return role === 'child' && family.parents.has(anchorId);
  });
}

function linkNewRelative(project, records, person, { anchorId, role, familyId }, roots) {
  const anchor = records.get(anchorId);
  if (anchor?.tag !== 'INDI' || !Object.hasOwn(relationshipLabels, role)) {
    throw new Error('La personne à relier n’est plus disponible.');
  }
  const link = (record, tag, id) => {
    if (!record.children.some(item => item.tag === tag && item.value === id)) record.children.push(node(tag, id));
  };
  if (familyId && !relationshipFamilies(project, anchorId, role).some(family => family.id === familyId)) {
    throw new Error('Cette famille n’est plus disponible pour ce lien.');
  }
  const family = familyId ? records.get(familyId) : node('FAM', '', [], nextId(records, 'F'));
  if (!familyId) appendRecord(roots, family);
  const addParent = parent => {
    const memberTags = ['HUSB', 'WIFE', 'PART'];
    if (!family.children.some(item => memberTags.includes(item.tag) && item.value === parent.id)) {
      const slots = nodeValue(parent, 'SEX') === 'F' ? ['WIFE', 'HUSB'] : ['HUSB', 'WIFE'];
      const slot = slots.find(tag => !first(family, tag));
      if (!slot) throw new Error('Cette famille contient déjà deux partenaires renseignés.');
      link(family, slot, parent.id);
    }
    link(parent, 'FAMS', family.id);
  };
  const addChild = child => {
    link(family, 'CHIL', child.id);
    link(child, 'FAMC', family.id);
  };
  // Preserve existing partners when a legacy GED describes them only through reverse links.
  if (familyId) {
    for (const id of project.families.get(familyId).parents) addParent(records.get(id));
  }
  if (role === 'child') {
    addParent(anchor);
    addChild(person);
  } else if (role === 'parent') {
    addChild(anchor);
    addParent(person);
  } else {
    addParent(anchor);
    addParent(person);
  }
}

const months = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
function normalizeDate(value) {
  const iso = value.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  const french = value.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (!iso && !french) return value;
  const [year, month, day] = iso ? iso.slice(1) : french.slice(1).reverse();
  const date = new Date(`${year}-${month.padStart(2, '0')}-${day.padStart(2, '0')}T00:00:00Z`);
  if (date.getUTCDate() !== Number(day) || date.getUTCMonth() + 1 !== Number(month)) {
    throw new Error(`La date « ${value} » est invalide.`);
  }
  return `${Number(day)} ${months[Number(month) - 1]} ${year}`;
}

export function emptyTree() {
  return buildProject([
    node('HEAD', '', [node('GEDC', '', [node('VERS', '7.0')]), node('SOUR', 'Rameau')]),
    node('TRLR'),
  ]);
}

export function savePerson(project, id, fields, relationship) {
  const existing = id ? project.people.get(id)?.node : undefined;
  if (id && !existing) throw new Error('Cette fiche n’existe plus.');
  const before = readPersonFields(existing);
  const values = Object.fromEntries(Object.keys(before).map(key => {
    const input = String(fields[key] ?? before[key]);
    return [key, input === before[key] ? input : input.trim()];
  }));
  const changed = key => values[key] !== before[key];
  if (!values.given && !values.surname) throw new Error('Saisis au moins un prénom ou un nom.');
  if (['given', 'surname', 'suffix'].some(key => changed(key) && /[/\r\n]/.test(values[key]))) {
    throw new Error('Le prénom, le nom et le suffixe doivent tenir sur une ligne et ne pas contenir de barre oblique.');
  }

  const roots = structuredClone(project.roots);
  const records = new Map(roots.filter(item => item.id).map(item => [item.id, item]));
  const person = existing ? records.get(id) : node('INDI', '', [], nextId(records, 'I'));
  if (!existing) appendRecord(roots, person);
  if (!existing || ['given', 'surname', 'suffix'].some(changed)) {
    let name = first(person, 'NAME');
    if (!name) {
      name = node('NAME');
      person.children.unshift(name);
    }
    const parts = [values.given, values.surname ? `/${values.surname}/` : values.suffix ? '//' : '', values.suffix];
    name.value = parts.filter(Boolean).join(' ');
    for (const [key, tag] of [['given', 'GIVN'], ['surname', 'SURN']]) {
      const explicit = first(name, tag);
      if (explicit && changed(key)) updateValue(name, explicit, tag, values[key]);
    }
  }
  for (const [key, tag] of [['sex', 'SEX'], ['job', 'OCCU']]) {
    if (changed(key)) updateValue(person, first(person, tag), tag, values[key]);
  }
  for (const [prefix, tag] of [['birth', 'BIRT'], ['death', 'DEAT']]) {
    const changes = [];
    if (changed(prefix + 'Date')) changes.push(['DATE', normalizeDate(values[prefix + 'Date'])]);
    if (changed(prefix + 'Place')) changes.push(['PLAC', values[prefix + 'Place']]);
    updateEvent(person, tag, changes);
  }
  if (changed('residence')) {
    const residence = first(person, 'RESI');
    if (residence?.value && !first(residence, 'PLAC')) updateValue(person, residence, 'RESI', values.residence);
    else updateEvent(person, 'RESI', [['PLAC', values.residence]]);
  }
  if (changed('note')) {
    if (reference.test(values.note)) throw new Error('Ajoute du texte à la note pour la distinguer d’une référence GEDCOM.');
    updateValue(person, editableNote(person), 'NOTE', values.note);
  }
  if (!existing && relationship) linkNewRelative(project, records, person, relationship, roots);
  return { project: buildProject(roots), id: person.id };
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
    const [value, ...continuation] = record.value.split(/\r\n|\n|\r/);
    const prefix = [depth, record.id, record.tag].filter(part => part !== undefined).join(' ');
    writeText(prefix, value, depth);
    for (const text of continuation) writeText(`${depth + 1} CONT`, text, depth);
    for (const child of record.children) write(child, depth + 1);
  }
  for (const root of roots) write(root, 0);
  return lines.join('\r\n') + '\r\n';
}
