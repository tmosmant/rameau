import { t } from './i18n.js';
import { gedcomFieldLabel } from './gedcom.js';

// Reading the events of a person or a family, shared by the profile, the timeline and the key dates.

/** A node carries something to show when it, or one of its descendants, has a value. */
export function hasContent(node) {
  return Boolean(node.value.trim()) || node.children.some(hasContent);
}

/** Some exporters nest an event inside itself (MARR > MARR > SOUR): show one event. */
export function eventChildren(node) {
  return node.children.flatMap(child => child.tag === node.tag && !child.value.trim() ? child.children : [child]);
}

export const eventField = (node, tag) => node
  ? eventChildren(node).find(child => child.tag === tag && child.value.trim())?.value.trim() ?? '' : '';

export function eventLabel(node) {
  const type = node.tag === 'EVEN' && node.children.find(child => child.tag === 'TYPE')?.value.trim();
  return type || gedcomFieldLabel(node);
}

/** Drops empty placeholders, and a bare EVEN whose type repeats an event already shown (Cent Familles). */
export function visibleEvents(nodes) {
  const labels = new Set(nodes.filter(node => node.tag !== 'EVEN').map(eventLabel));
  return nodes.filter(node => {
    const content = eventChildren(node).filter(hasContent);
    if (node.tag === 'EVEN' && content.every(child => child.tag === 'TYPE') && !node.value.trim()) {
      return content.length && !labels.has(eventLabel(node));
    }
    return content.length || node.value.trim();
  });
}

/** Cent Familles writes the civil marriage first and the religious one second, both as MARR. */
export function familyEventLabel(project, family, node) {
  const marriages = family.node.children.filter(child => child.tag === 'MARR');
  if (node.tag !== 'MARR' || marriages.length !== 2 || !/^CENT FAMILLES\b/i.test(project.software)) return eventLabel(node);
  return node === marriages[0] ? t`Mariage civil` : t`Mariage religieux`;
}
