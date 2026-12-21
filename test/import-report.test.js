import assert from 'node:assert/strict';
import test from 'node:test';
import { parseGedcom } from '../src/gedcom.js';
import { importReport } from '../src/import-report.js';
import { tree } from './helpers/tree.js';

test('skipped lines, missing records and contradictions are reported with where they are', () => {
  const project = parseGedcom([
    '0 HEAD', '0 @I1@ INDI', '1 NAME Paul /Rivet/', '1 FAMC @F9@', 'suite perdue', '', '3 DATE 1900', '1 FAMS @I2@', '1 NOTE @VOID@',
    '0 @I2@ INDI', '1 NAME Anne /Colin/', '1 FAMS @F1@', '0 @F1@ FAM', '1 HUSB @I1@', '0 @I2@ INDI', '1 NAME Anne /Double/', '1 FAMS @F1@', '0 TRLR',
  ].join('\n'));
  const report = importReport(project);
  assert.deepEqual(report.map(group => group.count), [2, 1, 1, 2, 1]);
  assert.deepEqual(report[0].items, ['Ligne 5 : suite perdue', 'Ligne 7 : 3 DATE 1900']);
  assert.match(report[1].items[0], /Paul Rivet : Famille d’origine @F9@/);
});

test('a sound file has nothing to report, and long lists are cut but counted', () => {
  assert.deepEqual(importReport(tree({ A: ['Paul /Roy/', 'M'], B: ['Luc /Roy/', 'M'] }, [[['A'], ['B']]])), []);
  const [group] = importReport(parseGedcom(['0 @I1@ INDI', ...Array(300).fill('illisible')].join('\n')));
  assert.equal(group.count, 300);
  assert.equal(group.items.length, 50);
});
