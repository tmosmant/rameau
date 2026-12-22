import assert from 'node:assert/strict';
import test from 'node:test';
import { applyFamilyChange, couplesOfParent, relativePrefill, saveEditedPerson, startDraft } from '../src/family-draft.js';
import { parseGedcom } from '../src/gedcom.js';
import { familyOverview } from '../src/kinship.js';
import { exportGedcom } from '../src/person-editor.js';
import { newItem, newUnion, readPersonForm } from '../src/person-form.js';

const person = (id, name, sex, links = '') => `0 @${id}@ INDI\n1 NAME ${name}\n1 SEX ${sex}\n${links}`;
const read = text => parseGedcom(`0 HEAD\n1 GEDC\n2 VERS 5.5.1\n${text}0 TRLR`);
// Paul and Anne are married, with Luc and Rose; Jean is Anne's son, his father unknown. Zoé is alone.
const tree = read(
  person('I1', 'Paul /Rivet/', 'M', '1 FAMS @F1@\n') + person('I2', 'Anne /Colin/', 'F', '1 FAMS @F1@\n1 FAMS @F2@\n') +
  person('I3', 'Luc /Rivet/', 'M', '1 FAMC @F1@\n') + person('I4', 'Rose /Rivet/', 'F', '1 FAMC @F1@\n') +
  person('I5', 'Jean /Colin/', 'M', '1 FAMC @F2@\n') + person('I6', 'Zoé /Petit/', 'F') +
  '0 @F1@ FAM\n1 HUSB @I1@\n1 WIFE @I2@\n1 MARR\n2 DATE 1920\n1 CHIL @I3@\n1 CHIL @I4@\n0 @F2@ FAM\n1 WIFE @I2@\n1 CHIL @I5@\n',
);
const members = (project, id) => { const { parents, children } = project.families.get(id); return [[...parents], [...children]]; };

/** Edits a person as the window does: changes on a draft, then one save. */
function edit(project, id, changes, fill = () => {}) {
  const { form, initial } = readPersonForm(project, id);
  if (!id) form.name.given = 'Nouveau';
  let draft = startDraft(project, id, form.name);
  const self = draft.id;
  for (const change of changes(self)) {
    draft = { ...draft, project: applyFamilyChange(draft.project, change).project };
    form.relations.push(change);
    form.unions = familyOverview(draft.project, self).unions.map(({ family }) => form.unions.find(union => union.familyId === family.id) ?? newUnion(family.id));
  }
  fill(form);
  return { ...saveEditedPerson(project, form, initial), draft: draft.project };
}

const marriage = date => Object.assign(newItem('MARR', 'union'), { fields: { ...newItem('MARR', 'union').fields, DATE: date, TYPE: 'Civil' } });

test('a partner created in the form, the marriage and a child are saved together', () => {
  const { project, linked, draft } = edit(tree, '@I3@', () => [
    { type: 'link', anchorId: '@I3@', role: 'partner', familyId: '', fields: { given: 'Léa', surname: 'Roux', sex: 'F', birthDate: 'vers 1925' } },
    { type: 'link', anchorId: '@I3@', role: 'child', familyId: '@F3@', fields: { given: 'Max', surname: 'Rivet' } },
  ], form => form.unions[0].items.push(marriage('12/06/1948')));
  assert.deepEqual(members(project, '@F3@'), members(draft, '@F3@'));
  assert.deepEqual(members(project, '@F3@'), [['@I3@', '@I7@'], ['@I8@']]);
  assert.match(exportGedcom(project), /0 @F3@ FAM\r\n1 HUSB @I3@\r\n1 WIFE @I7@\r\n1 MARR\r\n2 TYPE Civil\r\n2 DATE 12 JUN 1948\r\n1 CHIL @I8@/);
  assert.match(exportGedcom(project), /2 DATE ABT 1925/);
  assert.deepEqual(new Set(linked), new Set(['@I3@', '@I7@', '@I8@']));
});

test('a person not saved yet can already be given a family', () => {
  const { project, id } = edit(tree, null, self => [
    { type: 'link', anchorId: self, role: 'partner', familyId: '', personId: '@I6@' },
    { type: 'link', anchorId: '@I1@', role: 'child', familyId: '@F1@', personId: self },
  ], form => { form.sex = 'M'; form.unions[0].items.push(marriage('1950')); });
  assert.equal(project.people.get(id).name, 'Nouveau');
  assert.ok(project.families.get('@F1@').children.has(id));
  assert.match(exportGedcom(project), new RegExp(`1 HUSB ${id}\r\n1 WIFE @I6@\r\n1 MARR`));
});

test('a union without a known partner is kept for its marriage, and dropped when it says nothing', () => {
  const union = () => [{ type: 'union', anchorId: '@I6@' }];
  assert.equal(edit(tree, '@I6@', union).project.families.size, 2);
  const { project } = edit(tree, '@I6@', union, form => form.unions[0].items.push(marriage('1950')));
  assert.deepEqual(members(project, '@F3@'), [['@I6@'], []]);
});

test('changing the partner keeps the marriage and the children', () => {
  const { project } = edit(tree, '@I1@', () => [
    { type: 'unlink', familyId: '@F1@', personId: '@I2@' },
    { type: 'link', anchorId: '@I1@', role: 'partner', familyId: '@F1@', personId: '@I6@' },
  ]);
  assert.deepEqual(members(project, '@F1@'), [['@I1@', '@I6@'], ['@I3@', '@I4@']]);
  assert.match(exportGedcom(project), /2 DATE 1920/);
});

test('a deleted union leaves its members in the tree, and its id can serve again', () => {
  const { project } = edit(tree, '@I1@', () => [
    { type: 'dissolve', familyId: '@F1@' }, { type: 'link', anchorId: '@I1@', role: 'partner', familyId: '', personId: '@I6@' },
  ], form => form.unions[0].items.push(marriage('1930')));
  assert.equal(project.people.size, 6);
  assert.deepEqual(members(project, '@F1@'), [['@I1@', '@I6@'], []]);
  const text = exportGedcom(project);
  assert.doesNotMatch(text, /1920/);
  assert.doesNotMatch(text.split('0 @I3@ INDI')[1].split('\r\n0 ')[0], /FAMC/);
});

test('detaching a parent from one child leaves the couple and the other children alone', () => {
  const { project } = edit(tree, '@I3@', () => [{ type: 'parent', familyId: '@F1@', personId: '@I1@', childId: '@I3@' }]);
  assert.deepEqual(members(project, '@F1@'), [['@I1@', '@I2@'], ['@I4@']]);
  assert.deepEqual(members(project, '@F3@'), [['@I2@'], ['@I3@']]);
  assert.match(exportGedcom(project), /1 MARR\r\n2 DATE 1920/);
});

test('adding the other parent joins the couple they already form', () => {
  const { project } = edit(tree, '@I5@', () => [{ type: 'link', anchorId: '@I5@', role: 'parent', familyId: '@F2@', personId: '@I1@' }]);
  assert.equal(project.families.size, 1);
  assert.deepEqual(members(project, '@F1@'), [['@I1@', '@I2@'], ['@I3@', '@I4@', '@I5@']]);
  assert.doesNotMatch(exportGedcom(project), /@F2@/);
});

test('a child known with one of the partners can join the couple', () => {
  const { project } = edit(tree, '@I1@', () => [{ type: 'link', anchorId: '@I1@', role: 'child', familyId: '@F1@', personId: '@I5@' }]);
  assert.deepEqual(members(project, '@F1@')[1], ['@I3@', '@I4@', '@I5@']);
  assert.ok(!project.families.has('@F2@'));
});

test('the couples of a parent are offered only when no parent is known', () => {
  assert.deepEqual(couplesOfParent(tree, { anchorId: '@I6@', familyId: '', personId: '@I1@' }), [{ familyId: '@F1@', partners: ['@I2@'] }]);
  assert.deepEqual(couplesOfParent(tree, { anchorId: '@I5@', familyId: '@F2@', personId: '@I1@' }), []);
});

test('a relative created by mistake can be corrected, then taken back', () => {
  const add = { type: 'link', anchorId: '@I6@', role: 'sibling', familyId: '', fields: { given: 'Lea' } };
  const fixed = edit(tree, '@I6@', () => [add, { type: 'update', personId: '@I7@', fields: { given: 'Léa', birthDate: '1901' } }]).project;
  assert.equal(fixed.people.get('@I7@').name, 'Léa');
  const gone = edit(tree, '@I6@', () => [add, { type: 'unlink', familyId: '@F3@', personId: '@I7@' }, { type: 'discard', personId: '@I7@' }]).project;
  assert.equal(exportGedcom(gone), exportGedcom(tree));
});

test('a relative to create starts with what the family tells', () => {
  assert.deepEqual(relativePrefill(tree, { anchorId: '@I2@', role: 'child', familyId: '@F1@' }), { surname: 'Rivet' });
  assert.deepEqual(relativePrefill(tree, { anchorId: '@I5@', role: 'parent', familyId: '@F2@' }), { sex: 'M', surname: 'Colin' });
  assert.deepEqual(relativePrefill(tree, { anchorId: '@I6@', role: 'child', familyId: '' }, { surname: 'Neuf', sex: 'M' }), { surname: 'Neuf' });
});

test('a marriage says whether it is civil or religious, and the repeated event of Cent Familles is no card', () => {
  const cent = parseGedcom('0 HEAD\n1 SOUR CENT FAMILLES\n' + person('I1', 'Paul /Rivet/', 'M', '1 FAMS @F1@\n') +
    '0 @F1@ FAM\n1 HUSB @I1@\n1 MARR\n2 DATE 1920\n1 MARR\n1 EVEN\n2 TYPE Mariage\n0 TRLR');
  const labels = project => readPersonForm(project, '@I1@').form.unions[0].items.map(item => item.label);
  assert.deepEqual(labels(cent), ['Mariage civil', 'Mariage religieux']);
  const { form, initial } = readPersonForm(cent, '@I1@');
  form.unions[0].items[1].fields.TYPE = 'Civil';
  form.unions[0].items[1].fields.DATE = '1921';
  const { project } = saveEditedPerson(cent, form, initial);
  assert.deepEqual(labels(project), ['Mariage', 'Mariage civil']);
  assert.match(exportGedcom(project), /1 EVEN\r\n2 TYPE Mariage/);
});
