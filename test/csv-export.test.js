import assert from 'node:assert/strict';
import test from 'node:test';
import { exportCsv } from '../src/csv-export.js';
import { parseGedcom } from '../src/gedcom.js';

const lines = (...gedcom) => exportCsv(parseGedcom(gedcom.join('\n'))).split('\r\n');

test('one line per person, with the birth year and the place in reading order', () => {
  assert.deepEqual(lines(
    '0 HEAD', '1 PLAC', '2 FORM Département,Ville',
    '0 @I1@ INDI', '1 NAME Jean_Pierre /Rivet/', '1 BIRT', '2 DATE ABT 12 MAR 1850', '2 PLAC Drôme,Nyons', '1 DEAT', '2 DATE 1901',
    '0 @I2@ INDI', '1 NAME Anne /Colin/', '0 TRLR',
  ), ['\uFEFFPrénoms;Nom;Année de naissance;Lieu de naissance', 'Jean Pierre;Rivet;1850;Nyons, Drôme', 'Anne;Colin;;', '']);
});

test('separators and quotes are escaped, formulas are not run', () => {
  assert.deepEqual(lines(
    '0 HEAD', '0 @I1@ INDI', '1 NAME Paul "Popaul" /Rivet; Colin/', '1 BIRT', '2 PLAC =1+1', '0 TRLR',
  ).slice(1, 2), [`"Paul ""Popaul""";"Rivet; Colin";;'=1+1`]);
});
