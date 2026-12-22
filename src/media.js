import { t } from './i18n.js';
import { buildProject } from './gedcom.js';

// Photos and documents of a profile. The GEDCOM only holds references (OBJE records whose FILE is
// « medias/<uuid>.jpg »); the files themselves live in IndexedDB or, for online trees, in R2.

export const maxFileBytes = 10_000_000;
export const mediaFolder = 'medias/';
export const mediaTypes = { jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp', pdf: 'application/pdf' };
export const mediaNamePattern = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}\.(?:jpg|png|webp|pdf)$/;

const node = (tag, value = '', children = [], id) => ({ tag, value, children, id });
const child = (parent, tag) => parent.children.find(item => item.tag === tag);
const childValue = (parent, tag) => child(parent, tag)?.value.trim() ?? '';
const reference = /^@[^@]+@$/;
const shownTags = new Set(['FILE', 'FORM', 'TITL', 'MEDI', 'TYPE', 'CHAN', 'RIN', '_PRIM', 'CROP', '_CROP']);
const extensionOf = path => path.match(/\.([a-z0-9]+)$/i)?.[1].toLowerCase() ?? '';

/** Extension matching the first bytes of a file, or null when Rameau does not keep that kind of file. */
export function fileExtension(bytes) {
  const starts = (...values) => values.every((value, index) => bytes[index] === value);
  const text = (from, to) => String.fromCharCode(...bytes.subarray(from, to));
  if (starts(0xff, 0xd8, 0xff)) return 'jpg';
  if (starts(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) return 'png';
  if (text(0, 4) === 'RIFF' && text(8, 12) === 'WEBP') return 'webp';
  if (text(0, 5) === '%PDF-') return 'pdf';
  return null;
}

/** Name of a file kept by Rameau, or null when the GEDCOM points to a file outside of it. */
export function storedName(path) {
  const name = path.startsWith(mediaFolder) ? path.slice(mediaFolder.length) : '';
  return mediaNamePattern.test(name) ? name : null;
}

const baseName = path => path.split(/[\\/]/).at(-1);

// What a file shows, when the GEDCOM says so: these are papers or places, not a face.
const paperKinds = new Set(['book', 'card', 'fiche', 'film', 'magazine', 'manuscript', 'map', 'newspaper', 'tombstone']);
const paperTitle = /\b(?:actes?|documents?|registres?|livret|extrait|certificat|contrat|recensement|matricule|releve|records?|certificates?|census|registers?|actas?|partidas?|documentos?|registros?|certificados?|censo)\b/;

/** Whether a picture is a scanned paper: as told by the file, or else by its title. */
function isPaper(file, record, link, title) {
  const form = child(file, 'FORM') ?? child(record, 'FORM') ?? child(link, 'FORM');
  const kind = [form && childValue(form, 'MEDI'), form && childValue(form, 'TYPE'), childValue(record, 'MEDI'), childValue(link, 'MEDI'), childValue(record, 'TYPE')]
    .find(Boolean)?.toLowerCase();
  if (paperKinds.has(kind)) return true;
  if (kind === 'photo') return false;
  return paperTitle.test(title.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, ' '));
}

/** The photos and documents attached to a person, in the order of the file. */
export function mediaItems(project, person) {
  const items = [];
  person.node.children.forEach((link, index) => {
    if (link.tag !== 'OBJE') return;
    const record = reference.test(link.value.trim()) ? project.records.get(link.value.trim()) : link;
    if (!record) return;
    record.children.forEach((file, at) => {
      if (file.tag !== 'FILE' || !file.value.trim()) return;
      const path = file.value.trim();
      const extension = extensionOf(path);
      items.push({
        link, index, at, path, name: storedName(path),
        title: childValue(file, 'TITL') || childValue(record, 'TITL') || childValue(link, 'TITL'),
        label: childValue(file, 'TITL') || childValue(record, 'TITL') || childValue(link, 'TITL') || (storedName(path) ? '' : baseName(path)),
        image: Boolean(mediaTypes[extension]?.startsWith('image/')),
        paper: isPaper(file, record, link, childValue(file, 'TITL') || childValue(record, 'TITL') || childValue(link, 'TITL')),
        // Notes and other details are not part of the gallery: the profile keeps listing them.
        complete: [...link.children, ...(record === link ? [] : record.children)].every(item => shownTags.has(item.tag)),
      });
    });
  });
  return items;
}

/** The pictures a person's portrait can be made from: one per link, since a link carries one framing. */
export function portraitChoices(project, person) {
  const seen = new Set();
  return mediaItems(project, person).filter(item => item.image && item.name && !seen.has(item.link) && seen.add(item.link));
}

/** The picture that stands for a person: the one chosen (_PRIM Y), or else the first photo that nobody set aside (_PRIM N). */
export function portraitOf(project, person) {
  const choices = portraitChoices(project, person);
  const mark = item => childValue(item.link, '_PRIM').toUpperCase();
  return choices.find(item => mark(item) === 'Y') ?? choices.find(item => mark(item) !== 'N' && !item.paper) ?? null;
}

/** The part of a picture kept for the portrait, in pixels: { left, top, width, height }, each one maybe missing. Null for all of it. */
export function cropOfLink(link) {
  const crop = child(link, 'CROP') ?? child(link, '_CROP');
  if (!crop) return null;
  const pixels = tag => /^\d+$/.test(childValue(crop, tag)) ? Number(childValue(crop, tag)) : undefined;
  return { left: pixels('LEFT'), top: pixels('TOP'), width: pixels('WIDTH') || undefined, height: pixels('HEIGHT') || undefined };
}

function files(roots) {
  const found = [];
  const visit = item => {
    if (item.tag === 'FILE') found.push(item);
    item.children.forEach(visit);
  };
  roots.forEach(visit);
  return found;
}

/** Names of all the files of a tree that Rameau keeps. */
export const storedNames = project => new Set(files(project.roots).map(file => storedName(file.value.trim())).filter(Boolean));

function edit(project, personId, change) {
  const roots = structuredClone(project.roots);
  const person = roots.find(item => item.id === personId && item.tag === 'INDI');
  if (!person) throw new Error(t`Cette personne n’existe plus.`);
  change(person, roots);
  return buildProject(roots);
}

function recordOf(roots, link) {
  return reference.test(link.value.trim()) ? roots.find(item => item.id === link.value.trim()) : link;
}

const isVersion7 = roots => childValue(child(roots.find(item => item.tag === 'HEAD') ?? node('HEAD'), 'GEDC') ?? node('GEDC'), 'VERS').startsWith('7.');

/** Attaches files, given as [{ name, title, paper }], to a person. A paper, such as an act, never becomes the portrait by itself. */
export function addMedia(project, personId, added) {
  return edit(project, personId, (person, roots) => {
    const recent = isVersion7(roots);
    const ids = new Set(roots.map(item => item.id));
    let number = 1;
    for (const { name, title, paper } of added) {
      while (ids.has(`@O${number}@`)) number++;
      const id = `@O${number}@`;
      ids.add(id);
      const extension = extensionOf(name);
      const kind = paper ? [recent ? node('MEDI', 'MANUSCRIPT') : node('TYPE', 'manuscript')] : [];
      const file = node('FILE', mediaFolder + name, [node('FORM', recent ? mediaTypes[extension] : extension, kind)]);
      if (title) file.children.push(node('TITL', title));
      const end = roots.findIndex(item => item.tag === 'TRLR');
      roots.splice(end < 0 ? roots.length : end, 0, node('OBJE', '', [file], id));
      person.children.push(node('OBJE', id));
    }
  });
}

export function renameMedia(project, personId, { index, at }, title) {
  const text = title.trim().replace(/\s+/g, ' ');
  return edit(project, personId, (person, roots) => {
    const link = person.children[index];
    const record = recordOf(roots, link);
    const file = record.children[at];
    const holder = [file, record, link].find(item => childValue(item, 'TITL')) ?? (record === link ? link : file);
    const existing = child(holder, 'TITL');
    if (existing) existing.value = text;
    else if (text) holder.children.push(node('TITL', text));
    holder.children = holder.children.filter(item => item !== existing || text || item.children.length);
  });
}

const without = (link, ...tags) => { link.children = link.children.filter(item => !tags.includes(item.tag)); };

/** Makes a picture the portrait of a person, framed by crop: { left, top, width, height } in pixels. The file itself is not touched. */
export function setPortrait(project, personId, { index }, crop) {
  return edit(project, personId, (person, roots) => {
    for (const link of person.children) if (link.tag === 'OBJE' && childValue(link, '_PRIM').toUpperCase() === 'Y') without(link, '_PRIM');
    const link = person.children[index];
    without(link, '_PRIM', 'CROP', '_CROP');
    // CROP belongs to GEDCOM 7: before it, this is a tag of our own.
    link.children.push(node('_PRIM', 'Y'), node(isVersion7(roots) ? 'CROP' : '_CROP', '',
      ['top', 'left', 'height', 'width'].map(key => node(key.toUpperCase(), String(crop[key])))));
  });
}

/** Leaves a person without a portrait. The pictures stay on the profile, and a photo added later can become the portrait. */
export function clearPortrait(project, personId) {
  const indexes = new Set(portraitChoices(project, project.people.get(personId)).map(item => item.index));
  return edit(project, personId, person => {
    for (const index of indexes) {
      without(person.children[index], '_PRIM');
      person.children[index].children.push(node('_PRIM', 'N'));
    }
  });
}

/** Detaches a file from a person. `orphans` names the files nothing in the tree refers to any more. */
export function removeMedia(project, personId, { index, at }) {
  const next = edit(project, personId, (person, roots) => {
    const link = person.children[index];
    const record = recordOf(roots, link);
    const mentions = item => Number(item.tag === 'OBJE' && item.value.trim() === record.id) + item.children.reduce((sum, inner) => sum + mentions(inner), 0);
    const shared = record !== link && roots.reduce((sum, item) => sum + mentions(item), 0) > 1;
    if (!shared && record.children.filter(item => item.tag === 'FILE').length > 1) {
      record.children.splice(at, 1);
      return;
    }
    person.children.splice(index, 1);
    if (record !== link && !shared) roots.splice(roots.indexOf(record), 1);
  });
  const kept = storedNames(next);
  return { project: next, orphans: [...storedNames(project)].filter(name => !kept.has(name)) };
}

const normalPath = path => {
  let text = path.trim().replace(/\\/g, '/').replace(/^(?:\.\/)+/, '');
  try { text = decodeURIComponent(text); } catch { /* A plain file name with a percent sign. */ }
  return text.normalize('NFC').toLowerCase();
};

/**
 * Links the FILE references of a freshly read project to the files that came with it, given as a
 * Map path → { extension }. Returns a Map path → name under which each file must be kept.
 */
export function adoptFiles(project, supplied) {
  const byPath = new Map([...supplied].map(([path, info]) => [normalPath(path), { path, ...info }]));
  const names = new Map();
  for (const file of files(project.roots)) {
    const match = byPath.get(normalPath(file.value));
    if (!match) continue;
    if (!names.has(match.path)) names.set(match.path, `${crypto.randomUUID()}.${match.extension}`);
    file.value = mediaFolder + names.get(match.path);
  }
  return names;
}

/** The local files a project refers to that are not among the given paths. Web addresses are not expected in an archive. */
export function missingPaths(project, paths) {
  const present = new Set(paths.map(normalPath));
  const cited = files(project.roots).map(file => file.value.trim())
    .filter(path => path && !storedName(path) && !/^(?!file:)[a-z][a-z0-9+.-]+:/i.test(path) && !present.has(normalPath(path)));
  return [...new Set(cited)];
}
