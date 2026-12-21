import assert from 'node:assert/strict';
import test from 'node:test';
import { demo } from '../src/demo.js';
import { parseGedcom } from '../src/gedcom.js';
import { checkTree, findDuplicates, findInconsistencies } from '../src/tree-checks.js';
import { tree } from './helpers/tree.js';

const titles = project => findInconsistencies(project, new Date(2026, 0, 1)).map(item => item.title);

test('impossible dates are reported', () => {
  assert.deepEqual(titles(tree({ A: ['A /R/', 'M', { BIRT: '1900', DEAT: '1899' }] })), ['Décès avant la naissance']);
  assert.deepEqual(titles(tree({ A: ['A /R/', 'M', { BIRT: '2 MAY 1900', BAPM: '1 MAY 1900' }] })), ['Baptême avant la naissance']);
  assert.deepEqual(titles(tree({ A: ['A /R/', 'M', { BIRT: '2090' }] })), ['Date dans le futur']);
  assert.deepEqual(titles(tree({ A: ['A /R/', 'M', { BIRT: 'ABT' }] })), ['Date non reconnue']);
  assert.deepEqual(titles(tree({ A: ['A /R/', 'M', { BIRT: '1700', DEAT: '1850' }] })), ['Âge au décès très élevé']);
});

test('parents and children are checked against each other', () => {
  const family = (father, mother, child) => titles(tree({ A: ['A /R/', 'M', father], B: ['B /V/', 'F', mother], C: ['C /R/', 'M', child] }, [[['A', 'B'], ['C']]]));
  assert.deepEqual(family({ BIRT: '1920' }, {}, { BIRT: '1900' }), ['Parent né après son enfant']);
  assert.deepEqual(family({}, { BIRT: '1890', DEAT: '1 JAN 1920' }, { BIRT: '1 MAR 1920' }), ['Naissance après le décès d’un parent']);
  assert.deepEqual(family({ BIRT: '1890', DEAT: '1 JAN 1920' }, {}, { BIRT: '1 MAR 1920' }), []);
  assert.deepEqual(family({}, { BIRT: '1840' }, { BIRT: '1900' }), ['Parent très âgé']);
});

test('vague dates never look like contradictions', () => {
  assert.deepEqual(titles(tree({ A: ['A /R/', 'M', { BIRT: 'ABT 1900', DEAT: '1898' }], B: ['B /R/', 'M', { BIRT: '1900', BAPM: '1900', DEAT: '1900' }] })), []);
});

test('twins are fine, siblings four months apart are not', () => {
  const siblings = date => titles(tree({ P: ['P /R/', 'M'], A: ['A /R/', 'M', { BIRT: '1 JAN 1900' }], B: ['B /R/', 'M', { BIRT: date }] }, [[['P'], ['A', 'B']]]));
  assert.deepEqual(siblings('2 JAN 1900'), []);
  assert.deepEqual(siblings('1 MAY 1900'), ['Naissances trop rapprochées']);
});

test('a loop in the lineage is found once', () => {
  assert.deepEqual(titles(tree({ A: ['A /R/', 'M'], B: ['B /R/', 'M'] }, [[['A'], ['B']], [['B'], ['A']]])), ['Boucle dans la filiation']);
});

test('duplicates need more than a name', () => {
  const pairs = people => findDuplicates(tree(people)).map(item => item.people);
  assert.equal(pairs({ A: ['Jean /Roy/', 'M', { BIRT: '1 MAY 1900' }], B: ['Jean /Roy/', 'M', { BIRT: '1 MAY 1900' }] }).length, 1);
  assert.equal(pairs({ A: ['Jeanne /Mercier/', 'F', { BIRT: '1 MAY 1900' }], B: ['Jeanne /Merciet/', 'F', { BIRT: '1 MAY 1900' }] }).length, 1);
  assert.equal(pairs({ A: ['Jean /Roy/', 'M'], B: ['Jean /Roy/', 'M'] }).length, 0);
  assert.equal(pairs({ A: ['Jean /Roy/', 'M', { BIRT: '1 MAY 1900' }], B: ['Jean /Roy/', 'M', { BIRT: '1 MAY 1930' }] }).length, 0);
});

test('the example tree is clean', () => {
  assert.deepEqual(checkTree(parseGedcom(demo)), { duplicates: [], issues: [] });
});
