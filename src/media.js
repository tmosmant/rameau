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
const shownTags = new Set(['FILE', 'FORM', 'TITL', 'MEDI', 'TYPE', 'CHAN', 'RIN']);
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
        // Notes and other details are not part of the gallery: the profile keeps listing them.
        complete: [...link.children, ...(record === link ? [] : record.children)].every(item => shownTags.has(item.tag)),
      });
    });
  });
  return items;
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

/** Attaches files, given as [{ name, title }], to a person. */
export function addMedia(project, personId, added) {
  return edit(project, personId, (person, roots) => {
    const version = childValue(child(roots.find(item => item.tag === 'HEAD') ?? node('HEAD'), 'GEDC') ?? node('GEDC'), 'VERS');
    const ids = new Set(roots.map(item => item.id));
    let number = 1;
    for (const { name, title } of added) {
      while (ids.has(`@O${number}@`)) number++;
      const id = `@O${number}@`;
      ids.add(id);
      const extension = extensionOf(name);
      const file = node('FILE', mediaFolder + name, [node('FORM', version.startsWith('7.') ? mediaTypes[extension] : extension)]);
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

/** Moves a photo ahead of the others: the first one is the portrait. */
export function putMediaFirst(project, personId, { index }) {
  return edit(project, personId, person => {
    const [link] = person.children.splice(index, 1);
    const first = person.children.findIndex(item => item.tag === 'OBJE');
    person.children.splice(first < 0 ? person.children.length : first, 0, link);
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
