import { dateWords, linkDate } from './date-words.js';
import { formatCount, t } from './i18n.js';
import { standardDate } from './standard-date.js';
import { describeCalendars, gregorianYears } from './calendars.js';

export const fieldLabels = {
  NAME: t`Nom`, GIVN: t`Prénoms`, SURN: t`Nom de famille`, SEX: t`Sexe`,
  BIRT: t`Naissance`, DEAT: t`Décès`, BURI: t`Inhumation`, CHR: t`Baptême`, BAPM: t`Baptême`,
  OCCU: t`Profession`, RESI: t`Résidence`, DATE: t`Date`, PLAC: t`Lieu`,
  ADDR: t`Adresse`, NOTE: t`Note`, SNOTE: t`Note`, SOUR: t`Source`, TITL: t`Titre`,
  TEXT: t`Texte`, PAGE: t`Page`, DATA: t`Données`, OBJE: t`Document`, FILE: t`Fichier`,
  FORM: t`Format`, MARR: t`Mariage`, DIV: t`Divorce`, EVEN: t`Événement`, TYPE: t`Type`,
  ADOP: t`Adoption`, EDUC: t`Études`, RELI: t`Religion`, NATI: t`Nationalité`, NICK: t`Surnom`,
  FAMC: t`Famille d’origine`, FAMS: t`Famille fondée`, HUSB: t`Partenaire`, WIFE: t`Partenaire`,
  ASSO: t`Personne associée`, ROLE: t`Rôle`, RELA: t`Lien`, PHRASE: t`Expression originale`,
  // Cent Familles accepts any text here: "Minuit", "+ de 4 kg".
  _HOR: t`Heure`, _WGT: t`Poids`, _SIZ: t`Taille`,
  AGE: t`Âge`, CAUS: t`Cause`, CEME: t`Cimetière`, CENS: t`Recensement`,
  MARNM: t`Nom marital`, NPFX: t`Préfixe du nom`, NSFX: t`Suffixe du nom`, SPFX: t`Particule`,
  _WT1: t`Témoin`, _WT2: t`Témoin`, WITN: t`Témoin`, _WITN: t`Témoin`,
  _GDD: t`Parrain`, _GMM: t`Marraine`, _GODP: t`Parrain ou marraine`, GODP: t`Parrain ou marraine`,
  _GODF: t`Parrain`, _GODM: t`Marraine`, AGNC: t`Organisme responsable`,
  MARC: t`Contrat de mariage`, MARB: t`Publication des bans`, MARL: t`Autorisation de mariage`,
  MARS: t`Convention de mariage`, ENGA: t`Fiançailles`, ANUL: t`Annulation`, DIVF: t`Demande de divorce`,
  CONF: t`Confirmation`, FCOM: t`Première communion`, BARM: t`Bar mitzvah`, BASM: t`Bat mitzvah`,
  BLES: t`Bénédiction`, ORDN: t`Ordination`, CREM: t`Crémation`, GRAD: t`Diplôme`, RETI: t`Retraite`,
  NATU: t`Naturalisation`, EMIG: t`Émigration`, IMMI: t`Immigration`, PROB: t`Homologation du testament`,
  WILL: t`Testament`, DSCR: t`Description physique`, PROP: t`Biens`, FACT: t`Fait`, IDNO: t`Numéro d’identification`,
  NCHI: t`Nombre d’enfants`, NMR: t`Nombre de mariages`, CAST: t`Rang social`, SSN: t`Numéro de sécurité sociale`,
  ADR1: t`Adresse`, ADR2: t`Adresse (suite)`, CITY: t`Ville`, POST: t`Code postal`, STAE: t`Région`, CTRY: t`Pays`,
  PHON: t`Téléphone`, EMAIL: t`Courriel`, WWW: t`Site web`, MAP: t`Coordonnées`, LATI: t`Latitude`, LONG: t`Longitude`,
  ROMN: t`Forme romanisée`, FONE: t`Forme phonétique`, LANG: t`Langue`, CALN: t`Cote`, MEDI: t`Support`,
  AUTH: t`Auteur`, PUBL: t`Publication`, ABBR: t`Abréviation`, REFN: t`Référence`, RIN: t`Identifiant`,
  RESN: t`Restriction`, SUBM: t`Auteur du fichier`, ALIA: t`Autre identité`, ANCI: t`Recherche d’ascendants`,
  DESI: t`Recherche de descendants`, _UID: t`Identifiant unique`, UID: t`Identifiant unique`,
  STAT: t`Statut`, QUAY: t`Qualité de la source`, REPO: t`Dépôt d’archives`,
  CHIL: t`Enfant`, PEDI: t`Lien de filiation`, CHAN: t`Modification`, TIME: t`Heure`,
  NO: t`N’a pas eu lieu`, SDATE: t`Date de tri`, TRAN: t`Autre version`, EXID: t`Identifiant externe`, CREA: t`Création`,
  CHRA: t`Baptême adulte`, FAX: t`Télécopie`, CROP: t`Cadrage`, _CROP: t`Cadrage`, _PRIM: t`Photo de profil`, _CONFIRMED: t`Fiche confirmée`, TOP: t`Haut`, LEFT: t`Gauche`, HEIGHT: t`Hauteur`, WIDTH: t`Largeur`,
  BAPL: t`Baptême mormon`, CONL: t`Confirmation mormone`, INIL: t`Initiation mormone`, ENDL: t`Dotation mormone`,
  SLGC: t`Scellement aux parents`, SLGS: t`Scellement des époux`, TEMP: t`Temple`,
};

const gedcomMonths = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
const dateTerms = { ...Object.fromEntries(gedcomMonths.map((code, index) => [code, dateWords.months[index]])), ...dateWords.terms };

export function formatGedcomDate(value) {
  return linkDate(describeCalendars(standardDate(value)).replace(/\([^)]*\)|@[^@]+@|\b[A-Z]{2,4}\b|\b0(\d)(?= [A-Z]{3}\b)/g,
    (term, day) => day ?? dateTerms[term] ?? term));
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

const clockTime = /^(?:[01]?\d|2[0-3])\s*(?::|h)\s*[0-5]\d(?::[0-5]\d(?:[.,]\d+)?)?\s*\??$/i;
/** A time read on a clock ("8h15", "16h00?"), rather than told in words ("Minuit"). */
export const isClockTime = value => clockTime.test(value.trim());

export function gedcomFieldLabel({ tag }, parentTag = '') {
  // Cent Familles stores the cause or circumstances of a death in AGNC.
  if (tag === 'AGNC' && parentTag === 'DEAT') return t`Circonstances`;
  return Object.hasOwn(fieldLabels, tag) ? fieldLabels[tag] : t`Champ GEDCOM (${tag})`;
}

const associationRoles = {
  godfather: t`Parrain`, godmother: t`Marraine`, godparent: t`Parrain ou marraine`, godp: t`Parrain ou marraine`,
  parrain: t`Parrain`, marraine: t`Marraine`, witness: t`Témoin`, witn: t`Témoin`, temoin: t`Témoin`,
  friend: t`Ami(e)`, fath: t`Père`, moth: t`Mère`, father: t`Père`, mother: t`Mère`, spou: t`Conjoint(e)`,
  husb: t`Époux`, wife: t`Épouse`, chil: t`Enfant`, clergy: t`Membre du clergé`, officiator: t`Officiant`,
  nghbr: t`Voisin(e)`, neighbor: t`Voisin(e)`, informant: t`Déclarant`, informer: t`Déclarant`,
  parent: t`Parent`, other: t`Autre`, guardian: t`Tuteur`, godchild: t`Filleul(e)`, multiple: t`Jumeau ou jumelle`,
};

export function associationRole(value) {
  const key = String(value ?? '').normalize('NFD').replace(/\p{Diacritic}/gu, '').trim().toLowerCase();
  return associationRoles[key] || String(value ?? '').trim();
}

// Codes that GEDCOM uses in place of words, by the field that holds them.
const nameTypes = { birth: t`Nom de naissance`, maiden: t`Nom de jeune fille`, married: t`Nom marital`, aka: t`Autre nom`, immigrant: t`Nom d’immigration`, professional: t`Nom professionnel`, other: t`Autre` };
const codes = {
  PEDI: { birth: t`Naissance`, adopted: t`Adoption`, foster: t`Famille d’accueil`, sealing: t`Scellement`, other: t`Autre` },
  RESN: { confidential: t`Confidentiel`, privacy: t`Confidentiel`, locked: t`Verrouillé` },
  STAT: { proven: t`Prouvée`, challenged: t`Contestée`, disproven: t`Réfutée` },
  ADOP: { husb: t`Par le premier partenaire`, wife: t`Par le second partenaire`, both: t`Par les deux partenaires` },
  MEDI: {
    audio: t`Enregistrement sonore`, book: t`Livre`, card: t`Carte ou fiche`, electronic: t`Numérique`, fiche: t`Microfiche`, film: t`Microfilm`,
    magazine: t`Revue`, manuscript: t`Manuscrit`, map: t`Plan ou carte`, newspaper: t`Journal`, photo: t`Photo`, tombstone: t`Pierre tombale`, video: t`Vidéo`, other: t`Autre`,
  },
};

// GEDCOM 7 allows a list ("CONFIDENTIAL, LOCKED"); GEDCOM 5.5.1 also has "privacy".
const restrictions = value => value.split(/[\s,]+/).filter(Boolean);
const confidentialWord = /^(?:confidential|privacy)$/i;
export const isConfidential = node => node.children.some(child => child.tag === 'RESN' && restrictions(child.value).some(word => confidentialWord.test(word)));
/** A restriction that says nothing else than "confidential". */
export const onlyConfidential = node => node.tag === 'RESN' && !node.children.length && Boolean(node.value.trim()) && restrictions(node.value).every(word => confidentialWord.test(word));

/** Marks a record as confidential or takes the mark back; other restrictions, such as "locked", stay. */
export function setConfidential(record, confidential, gedcom7) {
  if (confidential === isConfidential(record)) return;
  if (confidential) {
    const word = gedcom7 ? 'CONFIDENTIAL' : 'confidential';
    // A record has one RESN at most.
    const existing = record.children.find(child => child.tag === 'RESN');
    if (existing) existing.value = [...restrictions(existing.value), word].join(', ');
    else record.children.push({ tag: 'RESN', value: word, children: [] });
    return;
  }
  record.children = record.children.filter(child => !onlyConfidential(child));
  for (const child of record.children) {
    if (child.tag === 'RESN') child.value = restrictions(child.value).filter(word => !confidentialWord.test(word)).join(', ');
  }
}

/** GEDCOM has no field for a profile someone checked, so this one is Rameau's own. */
export const isConfirmation = node => node.tag === '_CONFIRMED' && !node.children.length && node.value.trim().toUpperCase() === 'Y';
export const isConfirmed = record => record.children.some(isConfirmation);

export function setConfirmed(record, confirmed) {
  if (confirmed === isConfirmed(record)) return;
  if (confirmed) record.children.push({ tag: '_CONFIRMED', value: 'Y', children: [] });
  else record.children = record.children.filter(child => !isConfirmation(child));
}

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
    if (++fieldCount > maxFields) throw new Error(t`Ce fichier contient plus de ${formatCount(maxFields)} champs GEDCOM.`);
    const node = { id, tag, value: content, children: [] };
    if (tag === 'VERS' && parent?.tag === 'GEDC') gedcom7 = content.trim().startsWith('7.');
    (parent ? parent.children : roots).push(node);
    stack[level] = node;
  }
  const project = buildProject(roots);
  if (!project.people.size) throw new Error(t`Ce fichier ne contient aucune fiche individuelle GEDCOM.`);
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
    const display = [given, last, after.replaceAll('_', ' ').trim()].filter(Boolean).join(' ') || t`Personne sans nom`;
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
  if (file.size > maxGedcomBytes) throw new Error(t`Le fichier GEDCOM dépasse 32 Mio.`);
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
    throw new Error(t`Ce fichier utilise ANSEL. Réexportez-le en GEDCOM UTF-8 pour préserver les caractères.`);
  }
  return parse(source);
}
