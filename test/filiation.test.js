import assert from 'node:assert/strict';
import test from 'node:test';
import { freeId, parseGedcom } from '../src/gedcom.js';
import { linkPeople, planLink, unlinkPerson } from '../src/kinship.js';
import { exportGedcom, savePerson } from '../src/person-editor.js';

const file = (status, extra = []) => parseGedcom([
  '0 HEAD', '0 @I1@ INDI', '1 NAME Paul /Rivet/', '1 SEX M', '1 FAMS @F1@', '0 @I2@ INDI', '1 NAME Luc /Rivet/', '1 FAMC @F1@', `2 STAT ${status}`, ...extra,
  '0 @F1@ FAM', '1 HUSB @I1@', '1 CHIL @I2@', '0 TRLR',
].join('\n'));

test('a refuted filiation is kept in the file but not in the tree, whichever side is read', () => {
  for (const status of ['DISPROVEN', 'disproven']) {
    const project = file(status);
    const family = project.families.get('@F1@');
    assert.equal(family.children.size, 0);
    assert.ok(family.refuted.has('@I2@'));
    assert.equal(project.people.get('@I2@').families.size, 0);
    assert.match(exportGedcom(project), new RegExp(`1 FAMC @F1@\\r\\n2 STAT ${status}`));
    assert.match(exportGedcom(project), /1 CHIL @I2@/);
  }
  assert.ok(file('CHALLENGED').families.get('@F1@').children.has('@I2@'));
  assert.ok(file('DISPROVEN', ['1 FAMC @F1@', '2 PEDI ADOPTED']).families.get('@F1@').children.has('@I2@'), 'another link to the same family still counts');
});

test('linking a refuted child again warns, then takes the refutation back', () => {
  const request = { anchorId: '@I1@', role: 'child', familyId: '@F1@', personId: '@I2@' };
  const project = file('DISPROVEN', ['0 @I3@ INDI', '1 NAME Zoé /Rivet/', '1 FAMC @F1@']);
  assert.match(planLink(project, request).warnings.join(), /réfutée/);
  assert.ok(linkPeople(project, request).families.get('@F1@').children.has('@I2@'));
  assert.ok(unlinkPerson(project, '@F1@', '@I3@').families.has('@F1@'), 'the family a refuted link mentions is kept');
});

test('a new person never takes an id that a link already mentions', () => {
  const project = parseGedcom(['0 HEAD', '0 @I1@ INDI', '1 NAME Paul /Rivet/', '1 FAMS @F1@', '0 @F1@ FAM', '1 HUSB @I1@', '1 CHIL @I2@', '1 CHIL @I3@', '0 TRLR'].join('\n'));
  const { project: saved, id } = savePerson(project, null, { given: 'Nouvelle', surname: 'Personne' });
  assert.equal(id, '@I4@');
  assert.equal(saved.people.get(id).families.size, 0);
  assert.equal(freeId([{ tag: 'NOTE', value: '@F1@', children: [] }], 'F'), '@F2@');
});
