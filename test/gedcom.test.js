import assert from 'node:assert/strict';
import test from 'node:test';
import { formatGedcomDate, gedcomFieldLabel } from '../src/gedcom.js';

test('GEDCOM date keywords are localized without changing literal phrases', () => {
  assert.equal(formatGedcomDate('BET 2 JAN 1872 AND 3 FEB 1873'), 'entre 2 janvier 1872 et 3 février 1873');
  assert.equal(formatGedcomDate('(ABT the event)'), '(ABT the event)');
});

test('common ceremony fields are translated and ambiguous extensions are preserved', () => {
  assert.equal(gedcomFieldLabel({ tag: 'BAPM', value: '' }), 'Baptême');
  assert.equal(gedcomFieldLabel({ tag: '_WT1', value: '@639@' }), 'Témoin de mariage');
  assert.equal(gedcomFieldLabel({ tag: '_HOR', value: '08:15' }), 'Heure');
  assert.equal(gedcomFieldLabel({ tag: '_HOR', value: 'Autre valeur' }), 'Champ GEDCOM (_HOR)');
});
