import assert from 'node:assert/strict';
import test from 'node:test';
import { ancestorFan, ancestorTree } from '../src/ancestor-chart.js';
import { ancestorCoverage, ancestorSlots, parentsOf, sosaNumbers } from '../src/sosa.js';
import { tree } from './helpers/tree.js';

const people = {
  A: ['Anna /Roy/', 'F', { BIRT: '1950' }], P: ['Paul /Roy/', 'M', { BIRT: '1920' }], M: ['Marie /Petit/', 'F', { BIRT: '1922' }],
  G: ['Guy /Roy/', 'M', { BIRT: '1890' }], H: ['Hélène /Bon/', 'F', { BIRT: '1892' }], I: ['Inès /Vial/', 'F', { BIRT: '1895' }],
};

test('numbers fathers 2n and mothers 2n + 1, whatever their order in the file', () => {
  const project = tree(people, [[['M', 'P'], ['A']], [['G', 'H'], ['P']], [['I'], ['M']]]);
  assert.deepEqual(parentsOf(project, '@A@'), { father: '@P@', mother: '@M@' });
  assert.deepEqual([...sosaNumbers(project, '@A@')].map(([id, numbers]) => [id, numbers]),
    [['@A@', [1]], ['@P@', [2]], ['@M@', [3]], ['@G@', [4]], ['@H@', [5]], ['@I@', [7]]]);
  assert.deepEqual(ancestorCoverage(ancestorSlots(project, '@A@')).map(({ found, possible }) => [found, possible]), [[1, 1], [2, 2], [3, 4]]);
});

test('an ancestor of both sides has two numbers and is drawn once in full', () => {
  const project = tree(people, [[['P', 'M'], ['A']], [['G', 'H'], ['P', 'M']]]);
  assert.deepEqual(sosaNumbers(project, '@A@').get('@G@'), [4, 6]);
  assert.equal(ancestorSlots(project, '@A@').find(slot => slot.number === 6).first, 4);
  assert.match(ancestorTree(project, '@A@', 9).svg, /Déjà au nº 4/);
});

test('a loop in the file does not run forever', () => {
  const project = tree(people, [[['P'], ['A']], [['A'], ['P']]]);
  assert.deepEqual(ancestorSlots(project, '@A@').map(slot => slot.number), [1, 2]);
});

test('charts stop at the requested generation and escape names', () => {
  const project = tree({ ...people, P: ['Paul <b> /Roy/', 'M'] }, [[['P', 'M'], ['A']], [['G', 'H'], ['P']]]);
  for (const chart of [ancestorTree, ancestorFan]) {
    const drawn = chart(project, '@A@', 2);
    assert.equal(drawn.generations, 2);
    assert.equal(drawn.positions.has('@G@'), false);
    assert.equal(drawn.svg.includes('<b>'), false);
    assert.equal(/NaN|undefined/.test(drawn.svg), false);
  }
});

test('boxes of the ancestor tree never overlap', () => {
  const project = tree(people, [[['P', 'M'], ['A']], [['G', 'H'], ['P']], [['I'], ['M']]]);
  const boxes = [...ancestorTree(project, '@A@', 9).positions.values()];
  for (const a of boxes) for (const b of boxes) if (a !== b && a.x === b.x) assert.ok(Math.abs(a.y - b.y) >= a.height);
});
