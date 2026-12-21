import assert from 'node:assert/strict';
import test from 'node:test';
import { parseGedcom } from '../src/gedcom.js';
import { diffRecords, revertChange } from '../src/history.js';
import { mergeError, mergePeople, richerFirst } from '../src/merge.js';
import { exportGedcom } from '../src/person-editor.js';
import { tree } from './helpers/tree.js';

const twice = parseGedcom([
  '0 HEAD', '1 SOUR CENT FAMILLES', '1 GEDC', '2 VERS 5.5', '1 PLAC', '2 FORM Département,Ville',
  '0 @1@ INDI', '1 NAME Marie/Roy/', '2 GIVN Marie', '1 SEX F', '1 BIRT', '2 DATE 1900', '2 PLAC Savoie,Bozel', '2 SOUR Directe', '1 OCCU Cultivatrice', '1 FAMS @10@',
  '0 @2@ INDI', '1 NAME Marie_Louise/Roy/', '2 GIVN Marie Louise', '1 SEX F', '1 BIRT', '2 DATE 05 MAR 1900', '2 PLAC Savoie,Bozel', '2 SOUR Etat civil', '1 DEAT', '2 DATE 1970', '1 OCCU Cultivatrice', '1 NOTE Une note', '1 FAMS @11@',
  '0 @3@ INDI', '1 NAME Jean/Blanc/', '1 SEX M', '1 FAMS @10@', '1 FAMS @11@',
  '0 @4@ INDI', '1 NAME Luc/Blanc/', '1 FAMC @10@',
  '0 @5@ INDI', '1 NAME Zoé/Blanc/', '1 FAMC @11@', '2 PEDI birth',
  '0 @10@ FAM', '1 HUSB @3@', '1 WIFE @1@', '1 CHIL @4@', '1 MARR', '2 DATE 1920', '1 MARR',
  '0 @11@ FAM', '1 HUSB @3@', '1 WIFE @2@', '1 CHIL @5@', '1 MARR', '2 PLAC Savoie,Bozel', '1 MARR', '2 DATE 1921', '0 TRLR',
].join('\n'));

test('merging keeps everything once and joins the two unions with the same partner', () => {
  const { project, rows, warnings } = mergePeople(twice, '@1@', '@2@');
  assert.deepEqual(rows.filter(row => row.conflict).map(row => [row.key, row.values, row.suggested]), [
    ['NAME', ['Marie Roy', 'Marie Louise Roy'], 1], ['BIRT.DATE', ['1900', '5 mars 1900'], 1],
  ]);
  assert.deepEqual(warnings, []);
  const text = exportGedcom(project);
  assert.match(text, /0 @1@ INDI\r\n1 NAME Marie_Louise\/Roy\/\r\n2 GIVN Marie Louise\r\n1 SEX F\r\n1 BIRT\r\n2 DATE 05 MAR 1900\r\n2 PLAC Savoie,Bozel\r\n2 SOUR Directe\r\n2 SOUR Etat civil/);
  assert.equal(text.match(/OCCU/g).length, 1);
  assert.match(text, /1 DEAT\r\n2 DATE 1970/);
  assert.match(text, /1 NOTE Une note/);
  assert.match(text, /0 @5@ INDI\r\n1 NAME Zoé\/Blanc\/\r\n1 FAMC @10@\r\n2 PEDI birth/);
  assert.match(text, /0 @10@ FAM\r\n1 HUSB @3@\r\n1 WIFE @1@\r\n1 CHIL @4@\r\n1 MARR\r\n2 DATE 1920\r\n2 PLAC Savoie,Bozel\r\n1 MARR\r\n2 DATE 1921\r\n1 CHIL @5@/);
  assert.doesNotMatch(text, /@2@|@11@/);
  assert.equal(project.people.get('@3@').families.size, 1);
});

test('the chosen values win, and a merge can be undone', () => {
  const { project } = mergePeople(twice, '@1@', '@2@', { NAME: 0, 'BIRT.DATE': 0 });
  assert.equal(project.people.get('@1@').name, 'Marie Roy');
  assert.match(exportGedcom(project), /1 BIRT\r\n2 DATE 1900/);
  assert.equal(exportGedcom(revertChange(project, diffRecords(twice.roots, project.roots))), exportGedcom(twice));
});

test('duplicated branches merge step by step, and relatives are never merged together', () => {
  const doubled = tree({
    A: ['Paul /Roy/', 'M'], B: ['Anne /Blanc/', 'F'], C: ['Luc /Roy/', 'M'],
    X: ['Paul /Roy/', 'M'], Y: ['Anne /Blanc/', 'F'], Z: ['Luc /Roy/', 'M'],
  }, [[['A', 'B'], ['C']], [['X', 'Y'], ['Z']]]);
  assert.deepEqual(richerFirst(doubled, ['@A@', '@X@']), ['@A@', '@X@']);
  const child = mergePeople(doubled, '@C@', '@Z@');
  assert.equal(child.warnings.length, 1);
  const father = mergePeople(child.project, '@A@', '@X@');
  const mother = mergePeople(father.project, '@B@', '@Y@');
  assert.deepEqual([mother.project.people.size, mother.project.families.size], [3, 1]);
  assert.match(mergeError(doubled, '@A@', '@B@'), /forment un couple/);
  assert.match(mergeError(doubled, '@A@', '@C@'), /ligne directe/);
  assert.throws(() => mergePeople(doubled, '@A@', '@A@'), /deux fiches différentes/);
});
