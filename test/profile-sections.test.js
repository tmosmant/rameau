import test from 'node:test';
import assert from 'node:assert/strict';
import { parseGedcom } from '../src/gedcom.js';
import { profileSections } from '../src/profile-sections.js';

const sectionsOf = lines => profileSections(parseGedcom(['0 HEAD', '0 @I1@ INDI', ...lines, '0 TRLR'].join('\n')).people.get('@I1@'));
const tags = nodes => nodes.map(node => node.tag);

test('name, nickname and sex go to the header instead of the other information', () => {
  const sections = sectionsOf(['1 NAME Jean_Paul/Dupont/', '2 SURN Dupont', '2 GIVN Jean Paul', '2 NICK Jeannot', '1 SEX M', '1 OCCU Commerçant']);
  assert.equal(sections.nickname, 'Jeannot');
  assert.equal(sections.sex, 'Homme');
  assert.deepEqual(tags(sections.facts), ['OCCU']);
  assert.deepEqual(sections.other, []);
});

test('fields are grouped by subject, and unknown ones are kept', () => {
  const sections = sectionsOf(['1 NAME Jean /Dupont/', '1 DEAT', '2 DATE 1950', '1 CONF', '2 DATE 1912', '1 BIRT', '2 DATE 1900',
    '1 NOTE Une note', '1 SOUR Livret de famille', '1 RIN 42', '1 _FOO bar', '1 FAMS @F1@']);
  assert.deepEqual(tags(sections.events), ['BIRT', 'CONF', 'DEAT']);
  assert.deepEqual(tags(sections.notes), ['NOTE']);
  assert.deepEqual(tags(sections.sources), ['SOUR']);
  assert.deepEqual(tags(sections.technical), ['RIN']);
  assert.deepEqual(tags(sections.other), ['_FOO']);
});

test('details of the name that the header does not show stay visible', () => {
  const sections = sectionsOf(['1 NAME Marie /Dupont/', '2 NICK Mimi', '2 NPFX Dr', '1 NAME Marie /Durand/', '2 TYPE married', '1 SEX F', '2 SOUR Acte']);
  assert.deepEqual(sections.other.map(node => [node.tag, node.value, tags(node.children)]), [
    ['NAME', 'Marie /Dupont/', ['NPFX']], ['NAME', 'Marie /Durand/', ['TYPE']], ['SEX', 'F', ['SOUR']],
  ]);
});
