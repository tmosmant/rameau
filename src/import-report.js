import { gedcomFieldLabel, pointedId } from './gedcom.js';

// What an imported file holds that Rameau had to leave aside: unreadable lines and links that lead nowhere.

const expected = { HUSB: 'INDI', WIFE: 'INDI', PART: 'INDI', CHIL: 'INDI', FAMC: 'FAM', FAMS: 'FAM' };
const shown = 50;

/** Returns [{ title, count, items }], empty when everything was understood; items holds the first ones as text. */
export function importReport(project) {
  const groups = { missing: [], wrong: [], partners: [], twice: [] };
  const nameOf = id => project.people.get(id)?.name;
  const owner = record => {
    if (record.tag === 'INDI') return nameOf(record.id) ?? record.id;
    const couple = [...project.families.get(record.id)?.parents ?? []].map(nameOf);
    return couple.length ? `Famille de ${couple.join(' et ')}` : [record.tag, record.id].filter(Boolean).join(' ');
  };
  const seen = new Set();
  for (const record of project.roots) {
    if (record.id && seen.has(record.id)) groups.twice.push(record.id);
    seen.add(record.id);
    const pending = record.children.map(node => ({ node, parent: record }));
    while (pending.length) {
      const { node, parent } = pending.pop();
      for (const child of node.children) pending.push({ node: child, parent: node });
      const id = pointedId(node.value);
      // "@file:id@" points into another file.
      if (!id || id.includes(':')) continue;
      const target = project.records.get(id);
      const text = `${owner(record)} : ${gedcomFieldLabel(node, parent.tag)} ${id}`;
      if (!target) groups.missing.push(text);
      else if (parent === record && expected[node.tag] && target.tag !== expected[node.tag]) groups.wrong.push(text);
      else if (node.tag === 'FAMS' && parent === record && !project.families.get(id).parents.has(record.id)) {
        groups.partners.push(`${owner(record)} n’est pas dans le couple de la famille ${id}`);
      }
    }
  }
  const { count, lines } = project.skipped ?? { count: 0, lines: [] };
  return [
    { title: 'Lignes illisibles, laissées de côté', count, items: lines.map(line => `Ligne ${line.number} : ${line.text}`) },
    { title: 'Liens vers une fiche absente du fichier', items: groups.missing },
    { title: 'Liens vers une fiche du mauvais type, ignorés', items: groups.wrong },
    { title: 'Unions contradictoires, ignorées', items: groups.partners },
    { title: 'Numéros de fiche utilisés deux fois : seule la dernière fiche est affichée', items: groups.twice },
  ].map(group => ({ count: group.items.length, ...group, items: group.items.slice(0, shown) })).filter(group => group.count);
}
