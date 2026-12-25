import { t } from './i18n.js';
import { hasContent } from './events.js';
import { isConfidential, isConfirmation, isConfirmed, onlyConfidential } from './gedcom.js';
import { itemKinds } from './person-form.js';

export const eventOrder = ['BIRT', 'CHR', 'BAPM', 'CONF', 'FCOM', 'GRAD', 'ORDN', 'NATU', 'EMIG', 'IMMI', 'CENS', 'RETI', 'EVEN', 'WILL', 'DEAT', 'BURI', 'CREM', 'PROB'];
export const factTags = new Set(Object.keys(itemKinds).filter(tag => itemKinds[tag].group === 'facts'));
const noteTags = new Set(['NOTE', 'SNOTE']);
const sourceTags = new Set(['SOUR', 'OBJE']);
// Bookkeeping written by genealogy software, of no use when reading a profile.
const technicalTags = new Set(['REFN', 'RIN', 'CHAN', 'UID', '_UID', 'RESN', 'SUBM', 'ANCI', 'DESI', 'AFN', 'RFN', 'EXID', 'CREA']);
const sexNames = { M: t`Homme`, F: t`Femme`, X: t`Autre` };

const nameText = text => text.replace(/[/_]/g, ' ').replace(/ +/g, ' ').trim();

/**
 * Sorts the fields of a person's record into the sections of the profile. What the header
 * already says (name, nickname, sex, confidential, confirmed) is left out, and nothing else is ever dropped.
 */
export function profileSections(person) {
  const sections = { nickname: '', sex: '', confidential: isConfidential(person.node), confirmed: isConfirmed(person.node), events: [], facts: [], notes: [], sources: [], other: [], technical: [] };
  const primaryName = person.node.children.find(node => node.tag === 'NAME');
  const primarySex = person.node.children.find(node => node.tag === 'SEX');
  for (const node of person.node.children) {
    if (!hasContent(node) || node.tag === 'FAMC' || node.tag === 'FAMS' || onlyConfidential(node) || isConfirmation(node)) continue;
    if (node === primaryName) {
      const nicknames = node.children.filter(child => child.tag === 'NICK' && child.value.trim() && !child.children.some(hasContent));
      sections.nickname = nicknames.map(child => child.value.trim()).join(', ');
      const rest = node.children.filter(child => hasContent(child) && !nicknames.includes(child) &&
        !(['GIVN', 'SURN', 'SPFX'].includes(child.tag) && !child.children.some(hasContent) && person.name.includes(nameText(child.value))));
      if (rest.length || nameText(node.value) !== person.name) sections.other.push({ ...node, children: rest });
    } else if (node === primarySex && !node.children.some(hasContent) && (sexNames[node.value.trim()] || node.value.trim() === 'U')) {
      sections.sex = sexNames[node.value.trim()] ?? '';
    } else if (eventOrder.includes(node.tag)) sections.events.push(node);
    else if (factTags.has(node.tag)) sections.facts.push(node);
    else if (noteTags.has(node.tag)) sections.notes.push(node);
    else if (sourceTags.has(node.tag)) sections.sources.push(node);
    else if (technicalTags.has(node.tag)) sections.technical.push(node);
    else sections.other.push(node);
  }
  sections.events.sort((a, b) => eventOrder.indexOf(a.tag) - eventOrder.indexOf(b.tag));
  return sections;
}
