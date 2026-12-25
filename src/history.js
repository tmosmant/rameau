import { listText, t } from './i18n.js';
import { buildProject, formatGedcomDate, formatPlace, gedcomFieldLabel, isConfirmation, readableCode } from './gedcom.js';

// The history of a tree is a list of changes. A change holds the records it touched, before and
// after, so that it can be shown and undone without keeping a copy of the whole tree each time.

export const historyLimit = 200;
export const changeActions = {
  create: t`Fiche ajoutée`, edit: t`Fiche modifiée`, link: t`Lien ajouté`, unlink: t`Lien retiré`, merge: t`Fiches fusionnées`,
  media: t`Photos ou documents modifiés`, unmedia: t`Photo ou document supprimé`, act: t`Acte lu et ajouté`, import: t`Fichier ajouté`, undo: t`Annulation|défaire`, redo: t`Rétablissement`,
};

/** The file of a deleted photo is erased, so bringing its record back would show nothing. */
export const canUndo = action => action !== 'unmedia';

const linkTags = new Set(['HUSB', 'WIFE', 'PART', 'CHIL', 'FAMC', 'FAMS']);
const signature = node => JSON.stringify([node.tag, node.id ?? '', node.value, node.children.map(signature)]);
const first = (record, tag) => record?.children.find(child => child.tag === tag);

/** The records that differ: [{ id, index, before, after }], null standing for a missing record. */
export function diffRecords(before, after) {
  const next = new Map(after.filter(record => record.id).map(record => [record.id, record]));
  const known = new Set();
  const changes = [];
  before.forEach((record, index) => {
    if (!record.id) return;
    known.add(record.id);
    const current = next.get(record.id) ?? null;
    if (current !== record && (!current || signature(current) !== signature(record))) changes.push({ id: record.id, index, before: record, after: current });
  });
  after.forEach((record, index) => {
    if (record.id && !known.has(record.id)) changes.push({ id: record.id, index, before: null, after: record });
  });
  return changes;
}

/** Items of each list that the other one does not have, repeated items counted. */
function difference(before, after) {
  const count = new Map();
  for (const item of after) count.set(signature(item), (count.get(signature(item)) ?? 0) + 1);
  const removed = before.filter(item => {
    const left = count.get(signature(item)) ?? 0;
    if (left) count.set(signature(item), left - 1);
    return !left;
  });
  const added = [...after].reverse().filter(item => {
    const left = count.get(signature(item)) ?? 0;
    if (left) count.set(signature(item), left - 1);
    return left > 0;
  }).reverse();
  return { removed, added };
}

const links = record => record.children.filter(child => linkTags.has(child.tag)).map(signature).sort().join('\n');

const recordName = record => {
  const text = record?.tag === 'INDI' ? first(record, 'NAME')?.value.replace(/[/_]/g, ' ')
    : record?.tag === 'OBJE' ? (first(first(record, 'FILE'), 'TITL') ?? first(record, 'TITL'))?.value || t`Sans titre` : first(record, 'TITL')?.value;
  return text?.replace(/\s+/g, ' ').trim() || '';
};

/**
 * Undoes one change, whatever came after it, as long as what it wrote is still there.
 * Throws when a later change touched the same information.
 */
export function revertChange(project, records) {
  const roots = structuredClone(project.roots);
  const current = new Map(roots.filter(record => record.id).map(record => [record.id, record]));
  const blocked = record => {
    const name = recordName(record.after ?? record.before);
    return new Error(t`${name ? t`« ${name} »` : t`Une famille concernée`} a encore changé depuis. Annule d’abord les modifications plus récentes.`);
  };
  const removed = [];
  const restored = [];
  for (const record of records) {
    const { before, after } = record;
    const target = current.get(record.id);
    if (!after) {
      if (target) throw blocked(record);
      restored.push(record);
    } else if (!target) throw blocked(record);
    else if (!before) {
      if (signature(target) !== signature(after)) throw blocked(record);
      removed.push(record);
    } else {
      if (before.value !== after.value) {
        if (target.value !== after.value) throw blocked(record);
        target.value = before.value;
      }
      const changed = difference(before.children, after.children);
      // Bringing back a family link is only safe in the family as this change left it.
      if (changed.removed.some(child => linkTags.has(child.tag)) && links(target) !== links(after)) throw blocked(record);
      const returning = structuredClone(changed.removed);
      const positions = new Map(returning.map((child, index) => [child, before.children.indexOf(changed.removed[index])]));
      for (const child of changed.added) {
        const at = target.children.findIndex(item => signature(item) === signature(child));
        if (at < 0) throw blocked(record);
        const same = returning.findIndex(item => item.tag === child.tag);
        target.children.splice(at, 1, ...(same < 0 ? [] : returning.splice(same, 1)));
      }
      for (const child of returning) target.children.splice(Math.min(positions.get(child), target.children.length), 0, child);
    }
  }
  const end = () => {
    const at = roots.findIndex(record => record.tag === 'TRLR');
    return at < 0 ? roots.length : at;
  };
  for (const { index, before } of restored.sort((a, b) => a.index - b.index)) roots.splice(Math.min(index, end()), 0, structuredClone(before));
  const gone = new Set(removed.map(record => record.id));
  const cited = new Set();
  const collect = node => {
    if (gone.has(node.value)) cited.add(node.value);
    node.children.forEach(collect);
  };
  for (const root of roots) if (!gone.has(root.id)) collect(root);
  for (const record of removed) {
    if (cited.has(record.id)) {
      // A source cited elsewhere since then stays; a person or a family must not leave broken links.
      if (['INDI', 'FAM'].includes(record.after.tag)) throw blocked(record);
      continue;
    }
    roots.splice(roots.findIndex(root => root.id === record.id), 1);
  }
  const reverted = buildProject(roots);
  if (!reverted.people.size) throw new Error(t`Cette modification a créé l’arbre : supprime plutôt l’arbre depuis son menu.`);
  return reverted;
}

/** Marks the entries (newest first) whose effect has been undone. An undone undo counts for nothing. */
export function withUndone(entries) {
  const undone = new Set();
  return entries.map(entry => {
    const isUndone = undone.has(entry.revision);
    if (entry.undoes && !isUndone) undone.add(entry.undoes);
    return { ...entry, undone: isUndone };
  });
}

const pointer = /^@[^@]+@$/;

/** A change in words: [{ title, status: 'added' | 'removed' | 'changed', lines: [{ label, before, after }] }]. */
export function describeChange(project, records) {
  const touched = new Map(records.flatMap(({ id, before, after }) => [[id, after ?? before]]));
  const nameOf = id => project.people.get(id)?.name || recordName(touched.get(id)) || recordName(project.records.get(id)) || t`Fiche supprimée`;
  const text = node => pointer.test(node.value) ? nameOf(node.value) : node.tag === 'DATE' ? formatGedcomDate(node.value)
    : node.tag === 'PLAC' ? formatPlace(node.value, project.placesReversed)
      : node.tag === 'RESN' ? readableCode(node)
      : isConfirmation(node) ? t`Oui`
      : node.tag === 'SEX' ? ({ M: t`Homme`, F: t`Femme`, X: t`Autre`, U: t`Inconnu` })[node.value.trim()] ?? node.value.trim()
      : node.tag === 'NAME' ? node.value.replace(/[/_]/g, ' ').replace(/\s+/g, ' ').trim() : node.value.trim();
  const hidden = (record, node) => record.tag === 'INDI' && ['FAMC', 'FAMS'].includes(node.tag);
  function flatten(node, parentTag, path = '') {
    const nested = node.tag === parentTag && !node.value.trim();
    const label = nested ? path : [path, gedcomFieldLabel(node, parentTag)].filter(Boolean).join(' · ');
    const own = text(node) === 'Y' || !text(node) ? [] : [{ label, text: text(node) }];
    const children = node.tag === 'NAME' ? node.children.filter(child => !['GIVN', 'SURN'].includes(child.tag)) : node.children;
    return [...own, ...children.flatMap(child => flatten(child, node.tag, label))];
  }
  // The name under which Rameau keeps a file means nothing to a reader.
  const read = record => record?.tag === 'OBJE' ? [{ label: t`Titre`, text: recordName(record) }] : record ? record.children.filter(node => !hidden(record, node)).flatMap(node => flatten(node, record.tag)) : [];

  return records.map(({ before, after }) => {
    const record = after ?? before;
    const older = read(before);
    const newer = read(after);
    const lines = [];
    const key = line => `${line.label}\n${line.text}`;
    const left = new Map();
    for (const line of newer) left.set(key(line), (left.get(key(line)) ?? 0) + 1);
    const removed = older.filter(line => {
      const count = left.get(key(line)) ?? 0;
      if (count) left.set(key(line), count - 1);
      return !count;
    });
    const added = newer.filter(line => {
      const count = left.get(key(line)) ?? 0;
      if (count) left.set(key(line), count - 1);
      return count > 0;
    });
    for (const line of removed) {
      const at = added.findIndex(item => item.label === line.label);
      lines.push({ label: line.label, before: line.text, after: at < 0 ? '' : added.splice(at, 1)[0].text });
    }
    for (const line of added) lines.push({ label: line.label, before: '', after: line.text });
    const partners = record.children.filter(child => ['HUSB', 'WIFE', 'PART'].includes(child.tag)).map(child => nameOf(child.value));
    const title = record.tag === 'FAM' ? partners.length ? t`Famille de ${listText(partners)}` : t`Famille sans parents`
      : record.tag === 'OBJE' ? t`Photo ou document` : record.tag === 'SOUR' ? t`Source « ${recordName(record)} »` : recordName(record) || t`Fiche`;
    return { title, status: !before ? 'added' : !after ? 'removed' : 'changed', lines };
  }).filter(item => item.lines.length || item.status !== 'changed');
}
