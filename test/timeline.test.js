import assert from 'node:assert/strict';
import test from 'node:test';
import { personTimeline } from '../src/timeline.js';
import { tree } from './helpers/tree.js';

const project = tree({
  A: ['Jean /Roy/', 'M', { DEAT: '1931', BIRT: '10 MAY 1901', BURI: '', OCCU: '1925' }],
  B: ['Anne /Vial/', 'F', { BIRT: '1903', DEAT: '2 FEB 1980' }],
  C: ['Luc /Roy/', 'M', { BIRT: '4 JUN 1926' }],
  D: ['Rose /Roy/', 'F', { BIRT: '8 AUG 1935' }],
  E: ['Louis /Roy/', 'M', { BIRT: '1870', DEAT: '1 MAR 1910' }],
}, [[['A', 'B'], ['C', 'D'], { MARR: '3 SEP 1925' }], [['E'], ['A']]]);

test('a life goes from birth to death with close relatives in between', () => {
  const { entries, living } = personTimeline(project, '@A@', new Date(2026, 0, 1));
  assert.equal(living, false);
  assert.deepEqual(entries.map(item => [item.label, item.age]), [
    ['Naissance', ''],
    ['Décès de son père', '8 ans'],
    ['Profession', 'vers 24 ans'],
    ['Mariage', '24 ans'],
    ['Naissance de son fils', '25 ans'],
    ['Décès', 'vers 30 ans'],
  ]);
});
