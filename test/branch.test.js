import assert from 'node:assert/strict';
import test from 'node:test';
import { branchNeighbors, initialBranch, visibleBranch } from '../src/branch.js';
import { parseGedcom } from '../src/gedcom.js';
import { layoutTree } from '../src/tree.js';

const project = parseGedcom([
  ...['GrandPere', 'GrandMere', 'Pere', 'Oncle', 'Mere', 'Tante', 'Moi', 'Cousine', 'Isole'].map(id =>
    `0 @${id}@ INDI\n1 NAME ${id} /Exemple/`),
  '0 @A@ FAM\n1 HUSB @GrandPere@\n1 WIFE @GrandMere@\n1 CHIL @Pere@\n1 CHIL @Oncle@',
  '0 @B@ FAM\n1 HUSB @Pere@\n1 WIFE @Mere@\n1 CHIL @Moi@',
  '0 @C@ FAM\n1 HUSB @Oncle@\n1 WIFE @Tante@\n1 CHIL @Cousine@',
].join('\n'));

test('a centered view includes the direct family and two generations of ancestors', () => {
  assert.deepEqual(initialBranch(project, '@Moi@'),
    new Set(['@Moi@', '@Pere@', '@Mere@', '@GrandPere@', '@GrandMere@']));
  assert.deepEqual(initialBranch(project, '@Isole@'), new Set(['@Isole@']));
});

test('both cousin branches can be revealed independently from the common grandparent', () => {
  const visible = initialBranch(project, '@GrandPere@');
  assert.equal(visible.size, 4);
  for (const id of branchNeighbors(project, '@Pere@', 'descendants')) visible.add(id);
  assert.ok(visible.has('@Moi@'));
  assert.ok(!visible.has('@Cousine@'));
  for (const id of branchNeighbors(project, '@Oncle@', 'descendants')) visible.add(id);
  const scope = visibleBranch(project, visible);
  assert.equal(scope.people.size, 8);
  assert.ok(!scope.people.has('@Isole@'));
  const childFamily = [...scope.people.get('@Cousine@').families][0];
  assert.deepEqual(childFamily.parents, new Set(['@Oncle@', '@Tante@']));
  assert.deepEqual(childFamily.children, new Set(['@Cousine@']));
  const { positions } = layoutTree(scope, 80);
  assert.equal(positions.get('@Moi@').y, positions.get('@Cousine@').y);
  assert.ok(positions.get('@Cousine@').y > positions.get('@Oncle@').y);
  assert.equal(project.people.size, 9);
});
