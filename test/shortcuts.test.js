import assert from 'node:assert/strict';
import test from 'node:test';
import { neighbour, shortcutFor } from '../src/shortcuts.js';

const press = (key, more = {}) => ({ key, ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, ...more });

test('a key means what the window in front makes of it', () => {
  assert.deepEqual(shortcutFor(press('p'), 'tree', false), { name: 'tool', value: 'kinship' });
  assert.deepEqual(shortcutFor(press('p'), 'person', false), { name: 'person-kinship' });
  assert.deepEqual(shortcutFor(press('s'), 'tools', false), { name: 'tool', value: 'stats' });
  assert.equal(shortcutFor(press('n'), '', false), null);
  assert.equal(shortcutFor(press('n'), 'person', false), null);
});

test('typing and the shortcuts of the browser are left alone', () => {
  assert.equal(shortcutFor(press('n'), 'tree', true), null);
  assert.equal(shortcutFor(press('c', { ctrlKey: true }), 'tree', false), null);
  assert.deepEqual(shortcutFor(press('s', { metaKey: true }), 'edit', true), { name: 'save' });
  assert.equal(shortcutFor(press('s', { ctrlKey: true }), 'tree', false), null);
});

test('a field filled in by the browser is not a key press', () => {
  assert.equal(shortcutFor({}, 'tree', true), null);
});

test('French keyboards: 0 without Shift, capitals', () => {
  assert.deepEqual(shortcutFor(press('à', { code: 'Digit0' }), 'tree', false), { name: 'fit' });
  assert.deepEqual(shortcutFor(press('N', { shiftKey: true }), 'tree', false), { name: 'new' });
  assert.deepEqual(shortcutFor(press('/', { shiftKey: true }), 'tree', false), { name: 'search' });
});

test('arrows go to the nearest card, and to relatives first', () => {
  const cards = new Map([['me', { x: 200, y: 200 }], ['partner', { x: 420, y: 200 }], ['father', { x: 900, y: 40 }], ['stranger', { x: 210, y: 40 }]]);
  assert.equal(neighbour(cards, 'me', 'right'), 'partner');
  assert.equal(neighbour(cards, 'me', 'up'), 'stranger');
  assert.equal(neighbour(cards, 'me', 'up', new Set(['father'])), 'father');
  assert.equal(neighbour(cards, 'me', 'left'), null);
  assert.equal(neighbour(cards, 'absent', 'left'), null);
});
