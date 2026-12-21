import assert from 'node:assert/strict';
import test from 'node:test';
import { keyDates, weddingName } from '../src/key-dates.js';
import { tree } from './helpers/tree.js';

const now = new Date(2026, 11, 21);
const project = tree({
  A: ['Jean /Roy/', 'M', { BIRT: '21 DEC 1956' }],
  B: ['Anne /Vial/', 'F', { BIRT: '3 JAN 1960' }],
  C: ['Luc /Roy/', 'M', { BIRT: '29 FEB 1984' }],
  D: ['Rose /Roy/', 'F', { BIRT: '20 DEC 1900', DEAT: '' }],
  E: ['Paul /Roy/', 'M', { BIRT: '1950' }],
}, [[['A', 'B'], ['C'], { MARR: '24 DEC 1976' }]]);

test('the next occurrences come in order, starting today', () => {
  const dates = keyDates(project, now);
  assert.deepEqual(dates.map(item => [item.kind, item.people[0], item.next.inDays, item.years, item.living]), [
    ['birth', '@A@', 0, 70, true],
    ['wedding', '@A@', 3, 50, true],
    ['birth', '@B@', 13, 67, true],
    ['birth', '@C@', 69, 43, true],
    ['birth', '@D@', 364, 127, false],
  ]);
  assert.equal(dates[3].next.day, 28);
  assert.ok(dates[0].round);
});

test('a couple is no longer celebrated once widowed or divorced', () => {
  const people = { A: ['Jean /Roy/', 'M', { BIRT: '1 MAR 1950' }], B: ['Anne /Vial/', 'F', { BIRT: '3 JAN 1950', DEAT: '2000' }] };
  const wedding = fields => keyDates(tree(people, [[['A', 'B'], [], fields]]), now).find(item => item.kind === 'wedding');
  assert.equal(wedding({ MARR: '4 MAY 1975' }).living, false);
  assert.equal(wedding({ MARR: '4 MAY 1975', DIV: '1990' }), undefined);
});

test('wedding anniversaries have their French names', () => {
  assert.equal(weddingName(50), 'noces d’or');
  assert.equal(weddingName(60), 'noces de diamant');
  assert.equal(weddingName(51), '');
});
