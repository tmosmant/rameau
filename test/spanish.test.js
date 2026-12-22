import assert from 'node:assert/strict';
import test from 'node:test';
import { speak, testDates } from './helpers/languages.js';

const app = await speak('es');
const { buildProject, findRelationship, formatGedcomDate, listText, parseGedcom, tn } = app;
const { demo } = await import('../src/demo.js');

testDates(app, [
  ['hacia 1890', 'ABT 1890', 'hacia 1890'], ['antes del 12 de marzo de 1890', 'BEF 12 MAR 1890'], ['antes de 1890', 'BEF 1890', 'antes de 1890'],
  ['después de marzo de 1890', 'AFT MAR 1890', 'después de marzo de 1890'], ['entre 1890 y 1895', 'BET 1890 AND 1895', 'entre 1890 y 1895'],
  ['desde 1890 hasta 1895', 'FROM 1890 TO 1895', 'desde 1890 hasta 1895'], ['de 1890 a 1895', 'FROM 1890 TO 1895'], ['desde 1890', 'FROM 1890'], ['hasta 1890', 'TO 1890'],
  ['12 de marzo de 1890', '12 MAR 1890'], ['3 ene. 1890', '3 JAN 1890'], ['marzo 1890', 'MAR 1890', 'marzo de 1890'], ['calculado 1890', 'CAL 1890'], ['vers 1890', 'ABT 1890'],
]);

test('shown dates', () => {
  assert.equal(formatGedcomDate('BEF 1 JAN 1890'), 'antes del 1 de enero de 1890');
  assert.equal(formatGedcomDate('FROM JAN 1890 TO 1895'), 'desde enero de 1890 hasta 1895');
  assert.match(formatGedcomDate('FRENCH_R 12 GERM 6'), /^12 germinal año VI/);
});

test('counts, lists and kinship', () => {
  assert.equal(tn(2, '{n} jour', '{n} jours'), '2 días');
  assert.equal(listText(['a', 'b']), 'a y b');
  const project = buildProject(parseGedcom(demo).roots);
  assert.equal(findRelationship(project, '@I8@', '@I2@').sentence, 'Lucie Bernard es la abuela de Élise Moreau.');
});
