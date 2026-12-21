import assert from 'node:assert/strict';
import test from 'node:test';
import { buildSuggestionIndex, searchSuggestions } from '../src/editor-suggestions.js';
import { parseGedcom } from '../src/gedcom.js';

test('suggestions are taken from the tree and match a word prefix without needing accents', async () => {
  const tree = parseGedcom([
    '0 @I1@ INDI', '1 NAME Émilie /Durand/', '1 NAME Amélie /Dumas/',
    '1 BIRT', '2 PLAC Saint-Étienne, Loire', '2 DATE 14 JAN 1872',
    '1 OCCU Sage-femme', '1 OCCU Institutrice', '1 NOTE Texte confidentiel',
    '0 @I2@ INDI', '1 NAME Étienne /Durand/',
    '1 RESI', '2 PLAC Saint-Étienne, Loire', '0 TRLR',
  ].join('\n'));
  const index = await buildSuggestionIndex(tree);
  assert.deepEqual(searchSuggestions(index, 'given', 'emil').map(item => item.value), ['Émilie']);
  assert.deepEqual(searchSuggestions(index, 'surname', 'dum').map(item => item.value), ['Dumas']);
  assert.deepEqual(searchSuggestions(index, 'deathPlace', 'etienne').map(item => item.value), ['Saint-Étienne, Loire']);
  assert.deepEqual(searchSuggestions(index, 'job', 'inst').map(item => item.value), ['Institutrice']);
  assert.deepEqual(searchSuggestions(index, 'deathDate', 'janv'), [{ value: '14 JAN 1872', label: '14 janvier 1872' }]);
  assert.deepEqual(searchSuggestions(index, 'note', 'texte'), []);
});

test('large indexes merge sorted chunks and cap the number of suggestions', async () => {
  const tree = parseGedcom(Array.from({ length: 4600 }, (_, index) =>
    `0 @I${index}@ INDI\n1 NAME Personne ${index} /Famille ${index}/`).join('\n'));
  const index = await buildSuggestionIndex(tree);
  assert.equal(searchSuggestions(index, 'surname', 'famille').length, 6);
  assert.deepEqual(searchSuggestions(index, 'surname', '460').map(item => item.value), ['Famille 460']);
  assert.deepEqual(searchSuggestions(index, 'surname', '4599').map(item => item.value), ['Famille 4599']);
});
