import assert from 'node:assert/strict';
import test from 'node:test';
import { parseGedcom } from '../src/gedcom.js';
import { demo } from '../src/demo.js';
import { familyOverview, linkPeople, planLink, unlinkPerson } from '../src/kinship.js';
import { exportGedcom, savePerson } from '../src/person-editor.js';

const tree = parseGedcom(demo);
const loose = parseGedcom([
  '0 HEAD', '1 GEDC', '2 VERS 7.0',
  '0 @I1@ INDI', '1 NAME Paul /Roy/', '1 SEX M', '1 BIRT', '2 DATE 1900',
  '0 @I2@ INDI', '1 NAME Anne /Roy/', '1 SEX F', '1 BIRT', '2 DATE 1925',
  '0 @I3@ INDI', '1 NAME Luc /Roy/', '1 SEX M', '1 BIRT', '2 DATE 1928',
  '0 @I4@ INDI', '1 NAME Rose /Vial/', '1 SEX F', '1 BIRT', '2 DATE 1903',
  '0 TRLR',
].join('\n'));

test('the overview separates the family of origin from each union', () => {
  const { origins, unions } = familyOverview(tree, '@I5@');
  assert.deepEqual(origins.map(item => [item.family.id, item.parents, item.siblings]), [['@F1@', ['@I1@', '@I2@'], []]]);
  assert.deepEqual(unions.map(item => [item.family.id, item.partners, item.children]),
    [['@F3@', ['@I6@'], ['@I7@', '@I8@', '@I9@']]]);
});

test('two people already in the tree can become parent and child', () => {
  const withFather = linkPeople(loose, { anchorId: '@I2@', role: 'parent', personId: '@I1@' });
  const family = [...withFather.families.values()][0];
  assert.deepEqual(family.parents, new Set(['@I1@']));
  assert.deepEqual(family.children, new Set(['@I2@']));
  // The second parent goes into the same family instead of creating another one.
  const withMother = linkPeople(withFather, { anchorId: '@I2@', role: 'parent', personId: '@I4@' });
  assert.equal(withMother.families.size, 1);
  assert.deepEqual([...withMother.families.values()][0].parents, new Set(['@I1@', '@I4@']));
  assert.match(exportGedcom(withMother), /1 HUSB @I1@\r\n1 WIFE @I4@\r\n1 CHIL @I2@/);
  assert.equal(planLink(withMother, { anchorId: '@I2@', role: 'parent' }).error, 'Anne Roy a déjà deux parents.');
});

test('a child added to a chosen union gets both partners as parents', () => {
  const couple = linkPeople(loose, { anchorId: '@I1@', role: 'partner', personId: '@I4@' });
  const union = [...couple.families.keys()][0];
  const next = linkPeople(couple, { anchorId: '@I4@', role: 'child', familyId: union, personId: '@I3@' });
  assert.deepEqual(next.families.get(union).children, new Set(['@I3@']));
  assert.deepEqual(next.families.get(union).parents, new Set(['@I1@', '@I4@']));
});

test('a child cannot be added without choosing among several unions', () => {
  const first = linkPeople(loose, { anchorId: '@I1@', role: 'partner', personId: '@I4@' });
  const second = linkPeople(first, { anchorId: '@I1@', role: 'partner', personId: '@I2@' });
  assert.match(planLink(second, { anchorId: '@I1@', role: 'child', personId: '@I3@' }).error, /Choisis l’union/);
});

test('siblings share one family that later receives their parents', () => {
  const siblings = linkPeople(loose, { anchorId: '@I2@', role: 'sibling', personId: '@I3@' });
  const family = [...siblings.families.values()][0];
  assert.deepEqual(family.children, new Set(['@I2@', '@I3@']));
  const parent = linkPeople(siblings, { anchorId: '@I3@', role: 'parent', personId: '@I1@' });
  assert.equal(parent.families.size, 1);
  assert.deepEqual([...parent.families.values()][0].parents, new Set(['@I1@']));
});

test('a sibling joins the family of origin of the other when only one has parents', () => {
  const withParent = linkPeople(loose, { anchorId: '@I2@', role: 'parent', personId: '@I1@' });
  const joined = linkPeople(withParent, { anchorId: '@I3@', role: 'sibling', personId: '@I2@' });
  assert.equal(joined.families.size, 1);
  assert.deepEqual([...joined.families.values()][0].children, new Set(['@I2@', '@I3@']));
});

test('a parentless group of siblings is merged into the union that receives one of them', () => {
  const siblings = linkPeople(loose, { anchorId: '@I2@', role: 'sibling', personId: '@I3@' });
  const merged = linkPeople(siblings, { anchorId: '@I1@', role: 'child', personId: '@I2@' });
  assert.equal(merged.families.size, 1);
  const family = [...merged.families.values()][0];
  assert.deepEqual(family.parents, new Set(['@I1@']));
  assert.deepEqual(family.children, new Set(['@I2@', '@I3@']));
  assert.doesNotMatch(exportGedcom(merged), /@F1@ FAM\r\n0/);
});

test('links that would make a loop or duplicate a parent are refused', () => {
  assert.match(planLink(tree, { anchorId: '@I1@', role: 'parent', personId: '@I9@' }).error, /boucle/);
  assert.match(planLink(tree, { anchorId: '@I9@', role: 'child', familyId: '', personId: '@I1@' }).error, /boucle|Choisis/);
  assert.match(planLink(tree, { anchorId: '@I5@', role: 'child', familyId: '@F3@', personId: '@I1@' }).error, /boucle/);
  assert.match(planLink(tree, { anchorId: '@I9@', role: 'parent', personId: '@I1@' }).error, /deux parents/);
  assert.match(planLink(tree, { anchorId: '@I7@', role: 'child', personId: '@I8@' }).error, /déjà des parents/);
  assert.match(planLink(tree, { anchorId: '@I5@', role: 'partner', personId: '@I6@' }).error, /déjà une union/);
  assert.match(planLink(tree, { anchorId: '@I5@', role: 'sibling', personId: '@I5@' }).error, /elle-même/);
});

test('an unlikely age gap is a warning, not an error', () => {
  const plan = planLink(loose, { anchorId: '@I3@', role: 'parent', personId: '@I2@' });
  assert.equal(plan.error, undefined);
  assert.deepEqual(plan.warnings, ['Anne Roy n’aurait que 3 ans à la naissance de Luc Roy.']);
});

test('detaching a child keeps the couple, detaching a partner of a bare union removes it', () => {
  const noChild = unlinkPerson(tree, '@F3@', '@I9@');
  assert.deepEqual(noChild.families.get('@F3@').children, new Set(['@I7@', '@I8@']));
  assert.doesNotMatch(exportGedcom(noChild).split('0 @I9@ INDI')[1].split('\r\n0 ')[0], /FAMC/);
  const couple = linkPeople(loose, { anchorId: '@I1@', role: 'partner', personId: '@I4@' });
  const id = [...couple.families.keys()][0];
  const single = unlinkPerson(couple, id, '@I4@');
  assert.equal(single.families.size, 0);
  assert.doesNotMatch(exportGedcom(single), /FAMS/);
});

test('detaching from a family with its own events keeps the record', () => {
  const kept = unlinkPerson(tree, '@F1@', '@I5@');
  assert.ok(kept.families.has('@F1@'));
  assert.deepEqual(kept.families.get('@F1@').children, new Set());
});

test('a new relative is created and linked in one step, and nothing changes on refusal', () => {
  const { project, id } = savePerson(tree, null, { given: 'Léa', surname: 'Moreau' },
    { anchorId: '@I5@', role: 'child', familyId: '@F3@' });
  assert.ok(project.families.get('@F3@').children.has(id));
  assert.throws(() => savePerson(tree, null, { given: 'Paul' }, { anchorId: '@I9@', role: 'parent', familyId: '' }), /deux parents/);
  assert.equal(tree.people.size, 9);
});
