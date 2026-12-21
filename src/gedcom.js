export const fieldLabels = {
  NAME: 'Nom', GIVN: 'Prénoms', SURN: 'Nom de famille', SEX: 'Sexe',
  BIRT: 'Naissance', DEAT: 'Décès', BURI: 'Inhumation', CHR: 'Baptême', BAPM: 'Baptême',
  OCCU: 'Profession', RESI: 'Résidence', DATE: 'Date', PLAC: 'Lieu',
  ADDR: 'Adresse', NOTE: 'Note', SNOTE: 'Note', SOUR: 'Source', TITL: 'Titre',
  TEXT: 'Texte', PAGE: 'Page', DATA: 'Données', OBJE: 'Document', FILE: 'Fichier',
  FORM: 'Format', MARR: 'Mariage', DIV: 'Divorce', EVEN: 'Événement', TYPE: 'Type',
  ADOP: 'Adoption', EDUC: 'Études', RELI: 'Religion', NATI: 'Nationalité', NICK: 'Surnom',
  FAMC: 'Famille d’origine', FAMS: 'Famille fondée', HUSB: 'Partenaire', WIFE: 'Partenaire',
  ASSO: 'Personne associée', ROLE: 'Rôle', RELA: 'Lien', PHRASE: 'Expression originale',
  AGE: 'Âge', CAUS: 'Cause', CEME: 'Cimetière', CENS: 'Recensement',
  MARNM: 'Nom marital', NPFX: 'Préfixe du nom', NSFX: 'Suffixe du nom', SPFX: 'Particule',
  _WT1: 'Témoin de mariage', _WT2: 'Témoin de mariage',
  STAT: 'Statut', QUAY: 'Qualité de la source', REPO: 'Dépôt d’archives',
  CHIL: 'Enfant', PEDI: 'Lien de filiation', CHAN: 'Modification', TIME: 'Heure',
};

const dateTerms = {
  JAN: 'janvier', FEB: 'février', MAR: 'mars', APR: 'avril', MAY: 'mai', JUN: 'juin',
  JUL: 'juillet', AUG: 'août', SEP: 'septembre', OCT: 'octobre', NOV: 'novembre', DEC: 'décembre',
  ABT: 'vers', BEF: 'avant', AFT: 'après', BET: 'entre', AND: 'et', FROM: 'de', TO: 'à',
  EST: 'estimé', CAL: 'calculé',
};

export function formatGedcomDate(value) {
  return value.replace(/\([^)]*\)|@[^@]+@|\b[A-Z]{2,4}\b/g, term => dateTerms[term] ?? term);
}

export function gedcomFieldLabel({ tag, value }) {
  // Vendor extensions do not have a standard meaning. Interpret _HOR only when its value is a time.
  if (tag === '_HOR' && /^(?:[01]?\d|2[0-3])\s*(?::|h)\s*[0-5]\d(?::[0-5]\d(?:[.,]\d+)?)?$/i.test(value.trim())) return 'Heure';
  return Object.hasOwn(fieldLabels, tag) ? fieldLabels[tag] : `Champ GEDCOM (${tag})`;
}

const first = (node, tag) => node?.children.find(child => child.tag === tag);
const value = (node, tag) => first(node, tag)?.value || '';
const year = date => date.match(/\b\d{3,4}\b/g)?.at(-1) || '';

export function parseGedcom(source) {
  const roots = [];
  const stack = [];
  for (const line of source.replace(/^\uFEFF/, '').split(/\r\n|\n|\r/)) {
    const match = line.match(/^\s*(\d+)\s+(?:(@[^@]+@)\s+)?([\w:.-]+)(?:[ \t](.*))?$/);
    if (!match) continue;
    const [, depth, id, type, content = ''] = match;
    const level = Number(depth);
    const parent = stack[level - 1];
    if (level && !parent) continue;
    const tag = type.toUpperCase();
    stack.length = level;
    if (parent && (tag === 'CONC' || tag === 'CONT')) {
      parent.value += (tag === 'CONT' ? '\n' : '') + content;
      continue;
    }
    const node = { id, tag, value: content, children: [] };
    (parent ? parent.children : roots).push(node);
    stack[level] = node;
  }
  const project = buildProject(roots);
  if (!project.people.size) throw new Error('Ce fichier ne contient aucune fiche individuelle GEDCOM.');
  return project;
}

export function buildProject(roots) {
  const records = new Map(roots.filter(node => node.id).map(node => [node.id, node]));
  const people = new Map();
  const families = new Map();
  for (const node of records.values()) {
    if (node.tag === 'FAM') {
      families.set(node.id, {
        id: node.id, parents: new Set(), children: new Set(), node,
        explicitPartners: node.children.some(link => ['HUSB', 'WIFE', 'PART'].includes(link.tag)),
      });
    }
    if (node.tag !== 'INDI') continue;
    const name = first(node, 'NAME');
    const [before = '', surname = '', after = ''] = (name?.value || '').split('/');
    const given = value(name, 'GIVN') || before.trim();
    const last = value(name, 'SURN') || surname.trim();
    const display = [given, last, after.trim()].filter(Boolean).join(' ') || 'Personne sans nom';
    const aliases = node.children.filter(item => item.tag === 'NAME').flatMap(item =>
      [item.value.replaceAll('/', ' '), value(item, 'GIVN'), value(item, 'SURN')]);
    people.set(node.id, {
      id: node.id, node, name: display, aliases: [display, ...aliases].join(' '),
      initials: [given, last].map(part => part[0] || '').join('').toLocaleUpperCase('fr') || '?',
      sex: value(node, 'SEX'), birth: year(value(first(node, 'BIRT'), 'DATE')),
      death: year(value(first(node, 'DEAT'), 'DATE')),
      place: value(first(node, 'BIRT'), 'PLAC'), job: value(node, 'OCCU'),
      residence: value(first(node, 'RESI'), 'PLAC') || value(node, 'RESI'),
      families: new Set(),
    });
  }
  for (const family of families.values()) {
    for (const link of family.node.children) {
      if (!people.has(link.value)) continue;
      if (['HUSB', 'WIFE', 'PART'].includes(link.tag)) family.parents.add(link.value);
      if (link.tag === 'CHIL') family.children.add(link.value);
    }
  }
  for (const person of people.values()) {
    for (const link of person.node.children) {
      const family = families.get(link.value);
      if (link.tag === 'FAMC') family?.children.add(person.id);
      // A reverse pointer can recover a missing partner list, but must not
      // add a third partner to an explicitly identified family.
      if (link.tag === 'FAMS' && family && !family.explicitPartners) family.parents.add(person.id);
    }
  }
  for (const family of families.values()) {
    for (const id of [...family.parents, ...family.children]) people.get(id).families.add(family);
  }
  return { roots, people, families, records };
}

export async function readGedcom(file) {
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (bytes[0] === 255 && bytes[1] === 254 || bytes[1] === 0) {
    return parseGedcom(new TextDecoder('utf-16le').decode(bytes));
  }
  if (bytes[0] === 254 && bytes[1] === 255 || bytes[0] === 0) {
    return parseGedcom(new TextDecoder('utf-16be').decode(bytes));
  }
  let source;
  try {
    source = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    source = new TextDecoder('windows-1252').decode(bytes);
  }
  if (/^1 CHAR ANSEL\s*$/im.test(source)) {
    throw new Error('Ce fichier utilise ANSEL. Réexportez-le en GEDCOM UTF-8 pour préserver les caractères.');
  }
  return parseGedcom(source);
}
