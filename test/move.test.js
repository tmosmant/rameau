import assert from 'node:assert/strict';
import test from 'node:test';
import { leftBehind, placeFor } from '../src/move.js';

test('only the trees changed since the move are still to hand over', () => {
  const trees = [{ id: 'a', updatedAt: 10 }, { id: 'b', updatedAt: 30 }];
  assert.deepEqual(leftBehind(trees, 0).map(tree => tree.id), ['a', 'b']);
  assert.deepEqual(leftBehind(trees, 20).map(tree => tree.id), ['b']);
  assert.deepEqual(leftBehind(trees, 30), []);
});

test('a tree never replaces another version of itself at the new address', () => {
  const tree = { id: 'a', name: 'Rivet', revision: 3, updatedAt: 30 };
  assert.deepEqual(placeFor(tree), { id: 'a', name: 'Rivet' });
  assert.equal(placeFor(tree, { ...tree }), null);
  assert.deepEqual(placeFor(tree, { ...tree, revision: 4, updatedAt: 40 }, () => 'b'), { id: 'b', name: 'Rivet (ancienne adresse)' });
});
