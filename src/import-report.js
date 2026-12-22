import { listText, t } from './i18n.js';
import { gedcomFieldLabel, pointedId } from './gedcom.js';

// What an imported file holds that Rameau had to leave aside: unreadable lines and links that lead nowhere.

const expected = { HUSB: 'INDI', WIFE: 'INDI', PART: 'INDI', CHIL: 'INDI', FAMC: 'FAM', FAMS: 'FAM' };
const shown = 50;

/** Returns [{ title, count, items }], empty when everything was understood; items holds the first ones as text. */
export function importReport(project) {
  const group = title => ({ title, count: 0, items: [] });
  const groups = {
    missing: group(t`Liens vers une fiche absente du fichier`),
    wrong: group(t`Liens vers une fiche du mauvais type, ignorés`),
    partners: group(t`Unions contradictoires, ignorées`),
    twice: group(t`Numéros de fiche utilisés deux fois : seule la dernière fiche est affichée`),
  };
  const add = (group, item) => {
    group.count++;
    if (group.items.length < shown) group.items.push(item().slice(0, 240));
  };
  const nameOf = id => project.people.get(id)?.name;
  const owner = record => {
    if (record.tag === 'INDI') return nameOf(record.id) ?? record.id;
    const couple = [...project.families.get(record.id)?.parents ?? []].map(nameOf);
    return couple.length ? t`Famille de ${listText(couple)}` : [record.tag, record.id].filter(Boolean).join(' ');
  };
  const seen = new Set();
  for (const record of project.roots) {
    if (record.id && seen.has(record.id)) add(groups.twice, () => record.id);
    seen.add(record.id);
    const pending = record.children.map(node => ({ node, parent: record }));
    while (pending.length) {
      const { node, parent } = pending.pop();
      for (const child of node.children) pending.push({ node: child, parent: node });
      const id = pointedId(node.value);
      // "@file:id@" points into another file.
      if (!id || id.includes(':')) continue;
      const target = project.records.get(id);
      const text = () => `${owner(record)} : ${gedcomFieldLabel(node, parent.tag)} ${id}`;
      if (!target) add(groups.missing, text);
      else if (parent === record && expected[node.tag] && target.tag !== expected[node.tag]) add(groups.wrong, text);
      else if (node.tag === 'FAMS' && parent === record && !project.families.get(id).parents.has(record.id)) {
        add(groups.partners, () => t`${owner(record)} n’est pas dans le couple de la famille ${id}`);
      }
    }
  }
  const { count, lines } = project.skipped ?? { count: 0, lines: [] };
  return [
    { title: t`Lignes illisibles, laissées de côté`, count, items: lines.slice(0, shown).map(line => t`Ligne ${line.number} : ${line.text}`) },
    ...Object.values(groups),
  ].filter(group => group.count);
}
