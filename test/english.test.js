import assert from 'node:assert/strict';
import test from 'node:test';
import { speak, testDates } from './helpers/languages.js';

const app = await speak('en');
const { buildProject, findRelationship, formatGedcomDate, listText, ordinal, parseGedcom, tn, translateMessage } = app;
const { demo } = await import('../src/demo.js');

testDates(app, [
  ['about 1890', 'ABT 1890', 'about 1890'], ['before 12 March 1890', 'BEF 12 MAR 1890'], ['after 1890', 'AFT 1890', 'after 1890'],
  ['between 1890 and 1895', 'BET 1890 AND 1895', 'between 1890 and 1895'], ['from 1890 to 1895', 'FROM 1890 TO 1895', 'from 1890 to 1895'],
  ['March 12, 1890', '12 MAR 1890'], ['12th of March 1890', '12 MAR 1890'], ['March 1890', 'MAR 1890', 'March 1890'], ['since 1890', 'FROM 1890'], ['until 1890', 'TO 1890'],
  ['12/03/1890', '12 MAR 1890', '12/03/1890'], ['vers 1890', 'ABT 1890'], ['estimated 1890', 'EST 1890'],
]);

test('shown dates', () => {
  assert.equal(formatGedcomDate('BET 1 JAN 1890 AND 1895'), 'between 1 January 1890 and 1895');
  assert.match(formatGedcomDate('FRENCH_R 12 GERM 6'), /^12 Germinal Year VI/);
});

test('counts, lists and messages', () => {
  assert.equal(tn(0, '{n} personne', '{n} personnes'), '0 people');
  assert.equal(tn(1, '{n} personne', '{n} personnes'), '1 person');
  assert.equal(listText(['a', 'b', 'c']), 'a, b and c');
  assert.deepEqual([1, 2, 3, 11, 12, 21, 113].map(ordinal), ['1st', '2nd', '3rd', '11th', '12th', '21st', '113th']);
  assert.equal(translateMessage('Cet arbre est introuvable.'), 'This tree cannot be found.');
  assert.equal(translateMessage('Les arbres en ligne de ce compte ont atteint 20 Mo. Supprimes-en un avant de continuer.'),
    'The online trees of this account have reached 20 MB. Delete one before continuing.');
});

test('kinship', () => {
  const project = buildProject(parseGedcom(demo).roots);
  const said = (a, b) => findRelationship(project, a, b).sentence;
  assert.equal(said('@I8@', '@I2@'), 'Lucie Bernard is the grandmother of Élise Moreau.');
  assert.equal(said('@I2@', '@I1@'), 'André Moreau is the husband of Lucie Bernard.');
});
