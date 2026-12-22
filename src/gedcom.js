import { describeCalendars, gregorianYears } from './calendars.js';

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
  _WT1: 'Témoin', _WT2: 'Témoin', WITN: 'Témoin', _WITN: 'Témoin',
  _GDD: 'Parrain', _GMM: 'Marraine', _GODP: 'Parrain ou marraine', GODP: 'Parrain ou marraine',
  _GODF: 'Parrain', _GODM: 'Marraine', AGNC: 'Organisme responsable',
  MARC: 'Contrat de mariage', MARB: 'Publication des bans', MARL: 'Autorisation de mariage',
  MARS: 'Convention de mariage', ENGA: 'Fiançailles', ANUL: 'Annulation', DIVF: 'Demande de divorce',
  CONF: 'Confirmation', FCOM: 'Première communion', BARM: 'Bar mitzvah', BASM: 'Bat mitzvah',
  BLES: 'Bénédiction', ORDN: 'Ordination', CREM: 'Crémation', GRAD: 'Diplôme', RETI: 'Retraite',
  NATU: 'Naturalisation', EMIG: 'Émigration', IMMI: 'Immigration', PROB: 'Homologation du testament',
  WILL: 'Testament', DSCR: 'Description physique', PROP: 'Biens', FACT: 'Fait', IDNO: 'Numéro d’identification',
  NCHI: 'Nombre d’enfants', NMR: 'Nombre de mariages', CAST: 'Rang social', SSN: 'Numéro de sécurité sociale',
  ADR1: 'Adresse', ADR2: 'Adresse (suite)', CITY: 'Ville', POST: 'Code postal', STAE: 'Région', CTRY: 'Pays',
  PHON: 'Téléphone', EMAIL: 'Courriel', WWW: 'Site web', MAP: 'Coordonnées', LATI: 'Latitude', LONG: 'Longitude',
  ROMN: 'Forme romanisée', FONE: 'Forme phonétique', LANG: 'Langue', CALN: 'Cote', MEDI: 'Support',
  AUTH: 'Auteur', PUBL: 'Publication', ABBR: 'Abréviation', REFN: 'Référence', RIN: 'Identifiant',
  RESN: 'Restriction', SUBM: 'Auteur du fichier', ALIA: 'Autre identité', ANCI: 'Recherche d’ascendants',
  DESI: 'Recherche de descendants', _UID: 'Identifiant unique', UID: 'Identifiant unique',
  STAT: 'Statut', QUAY: 'Qualité de la source', REPO: 'Dépôt d’archives',
  CHIL: 'Enfant', PEDI: 'Lien de filiation', CHAN: 'Modification', TIME: 'Heure',
  NO: 'N’a pas eu lieu', SDATE: 'Date de tri', TRAN: 'Autre version', EXID: 'Identifiant externe', CREA: 'Création',
  CHRA: 'Baptême adulte', FAX: 'Télécopie', CROP: 'Cadrage', _CROP: 'Cadrage', _PRIM: 'Photo de profil', TOP: 'Haut', LEFT: 'Gauche', HEIGHT: 'Hauteur', WIDTH: 'Largeur',
  BAPL: 'Baptême mormon', CONL: 'Confirmation mormone', INIL: 'Initiation mormone', ENDL: 'Dotation mormone',
  SLGC: 'Scellement aux parents', SLGS: 'Scellement des époux', TEMP: 'Temple',
};

const dateTerms = {
  JAN: 'janvier', FEB: 'février', MAR: 'mars', APR: 'avril', MAY: 'mai', JUN: 'juin',
  JUL: 'juillet', AUG: 'août', SEP: 'septembre', OCT: 'octobre', NOV: 'novembre', DEC: 'décembre',
  ABT: 'vers', BEF: 'avant', AFT: 'après', BET: 'entre', AND: 'et', FROM: 'de', TO: 'à',
  EST: 'estimé', CAL: 'calculé', BCE: 'av. J.-C.',
};

export function formatGedcomDate(value) {
  return describeCalendars(value).replace(/\([^)]*\)|@[^@]+@|\b[A-Z]{2,4}\b|\b0(\d)(?= [A-Z]{3}\b)/g,
    (term, day) => day ?? dateTerms[term] ?? term);
}

// Some exporters (Cent Familles, for instance) store the place hierarchy from the
// largest to the smallest jurisdiction ("Drôme,Nyons"). Reading order puts the town first.
export function placeOrderIsReversed(roots) {
  const head = roots.find(node => node.tag === 'HEAD');
  const form = head?.children.find(node => node.tag === 'PLAC')?.children.find(node => node.tag === 'FORM')?.value || '';
  const parts = form.split(',').map(part => part.trim().toLowerCase()).filter(Boolean);
  const local = /^(?:town|city|ville|commune|village|paroisse|parish|lieu-dit|hamlet|hameau)$/;
  return parts.length > 1 && local.test(parts.at(-1)) && !local.test(parts[0]);
}

export function formatPlace(value, reversed = false) {
  const parts = String(value ?? '').split(',').map(part => part.trim()).filter(Boolean);
  return (reversed ? parts.reverse() : parts).join(', ');
}

const measures = {
  _HOR: ['Heure', /^(?:[01]?\d|2[0-3])\s*(?::|h)\s*[0-5]\d(?::[0-5]\d(?:[.,]\d+)?)?$/i],
  _WGT: ['Poids', /^\d+(?:[.,]\d+)?\s*(?:kg|g|lbs?|livres?)\b/i],
  _SIZ: ['Taille', /^\d+(?:[.,]\d+)?\s*(?:cm|m|mm|in|pouces?)\b/i],
};

export function gedcomFieldLabel({ tag, value }, parentTag = '') {
  // Vendor extensions do not have a standard meaning. Interpret them only when the value fits.
  if (Object.hasOwn(measures, tag)) {
    const [label, pattern] = measures[tag];
    return pattern.test(value.trim()) ? label : `Champ GEDCOM (${tag})`;
  }
  // Cent Familles stores the cause or circumstances of a death in AGNC.
  if (tag === 'AGNC' && parentTag === 'DEAT') return 'Circonstances';
  return Object.hasOwn(fieldLabels, tag) ? fieldLabels[tag] : `Champ GEDCOM (${tag})`;
}

const associationRoles = {
  godfather: 'Parrain', godmother: 'Marraine', godparent: 'Parrain ou marraine', godp: 'Parrain ou marraine',
  parrain: 'Parrain', marraine: 'Marraine', witness: 'Témoin', witn: 'Témoin', temoin: 'Témoin',
  friend: 'Ami(e)', fath: 'Père', moth: 'Mère', father: 'Père', mother: 'Mère', spou: 'Conjoint(e)',
  husb: 'Époux', wife: 'Épouse', chil: 'Enfant', clergy: 'Membre du clergé', officiator: 'Officiant',
  nghbr: 'Voisin(e)', neighbor: 'Voisin(e)', informant: 'Déclarant', informer: 'Déclarant',
  parent: 'Parent', other: 'Autre', guardian: 'Tuteur', godchild: 'Filleul(e)', multiple: 'Jumeau ou jumelle',
};

export function associationRole(value) {
  const key = String(value ?? '').normalize('NFD').replace(/\p{Diacritic}/gu, '').trim().toLowerCase();
  return associationRoles[key] || String(value ?? '').trim();
}

// Codes that GEDCOM uses in place of words, by the field that holds them.
const nameTypes = { birth: 'Nom de naissance', maiden: 'Nom de jeune fille', married: 'Nom marital', aka: 'Autre nom', immigrant: 'Nom d’immigration', professional: 'Nom professionnel', other: 'Autre' };
const codes = {
  PEDI: { birth: 'Naissance', adopted: 'Adoption', foster: 'Famille d’accueil', sealing: 'Scellement', other: 'Autre' },
  STAT: { proven: 'Prouvée', challenged: 'Contestée', disproven: 'Réfutée' },
  ADOP: { husb: 'Par le premier partenaire', wife: 'Par le second partenaire', both: 'Par les deux partenaires' },
  MEDI: {
    audio: 'Enregistrement sonore', book: 'Livre', card: 'Carte ou fiche', electronic: 'Numérique', fiche: 'Microfiche', film: 'Microfilm',
    magazine: 'Revue', manuscript: 'Manuscrit', map: 'Plan ou carte', newspaper: 'Journal', photo: 'Photo', tombstone: 'Pierre tombale', video: 'Vidéo', other: 'Autre',
  },
};

/** The value of a field in words when it is a code of the standard, or the value itself. */
export function readableCode({ tag, value }, parentTag = '') {
  const key = value.trim().toLowerCase();
  if (tag === 'ROLE') return associationRole(value);
  if (tag === 'NO') return Object.hasOwn(fieldLabels, value.trim()) ? fieldLabels[value.trim()] : value;
  const words = tag === 'TYPE' ? parentTag === 'NAME' && nameTypes : Object.hasOwn(codes, tag) && codes[tag];
  return words && Object.hasOwn(words, key) ? words[key] : value;
}

export const nameKey = text => String(text ?? '').normalize('NFD').replace(/\p{Diacritic}/gu, '')
  .toLowerCase().replace(/[/_\-.]/g, ' ').split(/\s+/).filter(Boolean).join(' ');

const first = (node, tag) => node?.children.find(child => child.tag === tag);
const value = (node, tag) => first(node, tag)?.value || '';
const year = date => gregorianYears(date).match(/\b\d{3,4}\b/g)?.at(-1) || '';

// Vendor fields that name a person in plain text rather than with a pointer.
export const namedRoles = new Set(['_GDD', '_GMM', '_GODP', '_GODF', '_GODM', '_WT1', '_WT2', '_WITN']);

const spaced = text => text.replaceAll('_', ' ').replace(/\s+/g, ' ').trim();

/**
 * The surname of a NAME. SURN leaves out the particle (SPFX) and can be repeated for compound names:
 * the name between slashes, which has it all, is then the one to show.
 */
export function surnameOf(name) {
  const written = spaced(name?.value.split('/')[1] ?? '');
  const parts = name?.children.filter(child => child.tag === 'SURN' && child.value.trim()) ?? [];
  const partial = parts.length > 1 || parts.length && value(name, 'SPFX').trim();
  if (partial && written && parts.every(part => written.includes(spaced(part.value)))) return written;
  return spaced(parts[0]?.value ?? '') || written;
}

const pointer = /^@[^@#][^@]*@$/;
/** The record a value points at, or an empty string. GEDCOM 7 writes @VOID@ for "nothing on purpose". */
export const pointedId = text => {
  const id = text.trim();
  return pointer.test(id) && id !== '@VOID@' ? id : '';
};

// GEDCOM 7 doubles the @ that starts a line of text, and only that one, to tell it from a pointer.
// What would read as a pointer without its double @ keeps it.
const likePointer = /^@+[^@]+@$/;
const readAt = text => text.startsWith('@@') && !likePointer.test(text) ? text.slice(1) : text;
export const writeAt = text => text.startsWith('@') && !likePointer.test(text) ? '@' + text : text;

/** An id no record has and no link mentions: a link to a missing record must not find a new one. */
export function freeId(roots, type) {
  const taken = new Set();
  const pending = [...roots];
  while (pending.length) {
    const node = pending.pop();
    if (node.id) taken.add(node.id);
    const target = pointedId(node.value);
    if (target) taken.add(target);
    for (const child of node.children) pending.push(child);
  }
  let index = 1;
  while (taken.has(`@${type}${index}@`)) index++;
  return `@${type}${index}@`;
}

const refuted = node => node.tag === 'STAT' && node.value.trim().toUpperCase() === 'DISPROVEN';
/** A FAMC link kept in the file to say that the person is not a child of that family. */
export const isDisproven = link => link.tag === 'FAMC' && link.children.some(refuted);
export const clearDisproven = link => { link.children = link.children.filter(node => !refuted(node)); };

// The standard stops at level 99.
const deepestLevel = 99;
const keptSkippedLines = 100;
export const maxGedcomBytes = 32 * 1024 * 1024;
export const maxImportFields = 1_000_000;

export function parseGedcom(source, { maxFields = Infinity } = {}) {
  const roots = [];
  const stack = [];
  // What could not be read, for the report shown after an import.
  const skipped = { count: 0, lines: [] };
  const skip = (line, index) => {
    if (!line.trim()) return;
    skipped.count++;
    if (skipped.lines.length < keptSkippedLines) skipped.lines.push({ number: index + 1, text: line.trim().slice(0, 120) });
  };
  let fieldCount = 0;
  let gedcom7 = false;
  let index = -1;
  for (const [, line] of source.replace(/^\uFEFF/, '').matchAll(/^([^\r\n]*)(?:\r\n|\n|\r|$)/gm)) {
    index++;
    const match = line.match(/^\s*(\d+)\s+(?:(@[^@]+@)\s+)?([\w:.-]+)(?:[ \t](.*))?$/);
    if (!match) {
      skip(line, index);
      continue;
    }
    const [, depth, id, type, written = ''] = match;
    const content = gedcom7 ? readAt(written) : written;
    const level = Number(depth);
    const parent = stack[level - 1];
    if (level && !parent || level > deepestLevel) {
      skip(line, index);
      continue;
    }
    const tag = type.toUpperCase();
    stack.length = level;
    if (parent && (tag === 'CONC' || tag === 'CONT')) {
      parent.value += (tag === 'CONT' ? '\n' : '') + content;
      continue;
    }
    if (++fieldCount > maxFields) throw new Error(`Ce fichier contient plus de ${maxFields.toLocaleString('fr-FR')} champs GEDCOM.`);
    const node = { id, tag, value: content, children: [] };
    if (tag === 'VERS' && parent?.tag === 'GEDC') gedcom7 = content.trim().startsWith('7.');
    (parent ? parent.children : roots).push(node);
    stack[level] = node;
  }
  const project = buildProject(roots);
  if (!project.people.size) throw new Error('Ce fichier ne contient aucune fiche individuelle GEDCOM.');
  return Object.assign(project, { skipped });
}

export function buildProject(roots) {
  const records = new Map(roots.filter(node => node.id).map(node => [node.id, node]));
  const people = new Map();
  const families = new Map();
  const placesReversed = placeOrderIsReversed(roots);
  const place = text => formatPlace(text, placesReversed);
  for (const node of records.values()) {
    if (node.tag === 'FAM') {
      families.set(node.id, {
        id: node.id, parents: new Set(), children: new Set(), refuted: new Set(), node,
        explicitPartners: node.children.some(link => ['HUSB', 'WIFE', 'PART'].includes(link.tag)),
      });
    }
    if (node.tag !== 'INDI') continue;
    const name = first(node, 'NAME');
    const [before = '', , after = ''] = (name?.value || '').split('/');
    // Some exporters join given names with underscores ("Jean_Pierre/Dupont/").
    const given = (value(name, 'GIVN') || before).replaceAll('_', ' ').trim();
    const last = surnameOf(name);
    const display = [given, last, after.replaceAll('_', ' ').trim()].filter(Boolean).join(' ') || 'Personne sans nom';
    const aliases = node.children.filter(item => item.tag === 'NAME').flatMap(item =>
      [item.value.replace(/[/_]/g, ' '), value(item, 'GIVN'), value(item, 'SURN')]);
    people.set(node.id, {
      id: node.id, node, name: display, given, surname: last, aliases: [display, ...aliases].join(' '),
      initials: [given, last].map(part => part[0] || '').join('').toLocaleUpperCase('fr') || '?',
      sex: value(node, 'SEX'), birth: year(value(first(node, 'BIRT'), 'DATE')),
      death: year(value(first(node, 'DEAT'), 'DATE')),
      place: place(value(first(node, 'BIRT'), 'PLAC')), job: value(node, 'OCCU'),
      residence: place(value(first(node, 'RESI'), 'PLAC')) || value(node, 'RESI'),
      families: new Set(),
    });
  }
  // A refuted filiation is written on the person only, while the family still lists the child:
  // it has to be known before either side is read.
  for (const person of people.values()) {
    const links = person.node.children.filter(link => link.tag === 'FAMC');
    const affirmed = new Set(links.filter(link => !isDisproven(link)).map(link => link.value));
    for (const link of links) {
      if (!affirmed.has(link.value)) families.get(link.value)?.refuted.add(person.id);
    }
  }
  for (const family of families.values()) {
    for (const link of family.node.children) {
      if (!people.has(link.value)) continue;
      if (['HUSB', 'WIFE', 'PART'].includes(link.tag)) family.parents.add(link.value);
      if (link.tag === 'CHIL' && !family.refuted.has(link.value)) family.children.add(link.value);
    }
  }
  for (const person of people.values()) {
    for (const link of person.node.children) {
      const family = families.get(link.value);
      if (link.tag === 'FAMC' && !family?.refuted.has(person.id)) family?.children.add(person.id);
      // A reverse pointer can recover a missing partner list, but must not
      // add a third partner to an explicitly identified family.
      if (link.tag === 'FAMS' && family && !family.explicitPartners) family.parents.add(person.id);
    }
  }
  for (const family of families.values()) {
    for (const id of [...family.parents, ...family.children]) people.get(id).families.add(family);
  }
  const peopleByName = new Map();
  for (const person of people.values()) {
    const key = nameKey(person.name);
    peopleByName.set(key, peopleByName.has(key) ? null : person);
  }
  const software = roots.find(node => node.tag === 'HEAD')?.children.find(node => node.tag === 'SOUR')?.value.trim() || '';
  return { roots, people, families, records, placesReversed, peopleByName, software };
}

export async function readGedcom(file) {
  if (file.size > maxGedcomBytes) throw new Error('Le fichier GEDCOM dépasse 32 Mio.');
  const parse = source => parseGedcom(source, { maxFields: maxImportFields });
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (bytes[0] === 255 && bytes[1] === 254 || bytes[1] === 0) {
    return parse(new TextDecoder('utf-16le').decode(bytes));
  }
  if (bytes[0] === 254 && bytes[1] === 255 || bytes[0] === 0) {
    return parse(new TextDecoder('utf-16be').decode(bytes));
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
  return parse(source);
}
