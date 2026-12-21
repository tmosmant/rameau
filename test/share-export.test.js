import assert from 'node:assert/strict';
import test from 'node:test';
import { parseGedcom } from '../src/gedcom.js';
import { exportGedcom } from '../src/person-editor.js';
import { hasConfidential, shareableCopy } from '../src/share-export.js';

const share = lines => {
  const project = parseGedcom(lines.join('\n'));
  const before = exportGedcom(project);
  const copy = shareableCopy(project);
  assert.equal(exportGedcom(project), before, 'the open tree is left alone');
  return { ...copy, text: exportGedcom(copy), project };
};

test('a confidential person leaves with the links, notes and events that were only theirs', () => {
  const { text, people, project } = share([
    '0 HEAD', '0 @I1@ INDI', '1 NAME Paul /Rivet/', '1 FAMS @F1@', '1 NOTE @N2@', '1 ASSO @I2@', '2 RELA ami', '1 BAPM', '2 _GMM Rose_Secret',
    '0 @I2@ INDI', '1 NAME Rose /Secret/', '1 RESN confidential', '1 FAMS @F1@', '1 NOTE @N1@', '1 NOTE @N2@',
    '0 @I3@ INDI', '1 NAME Luc /Rivet/', '1 FAMC @F1@',
    '0 @F1@ FAM', '1 HUSB @I1@', '1 WIFE @I2@', '1 CHIL @I3@', '1 MARR', '2 PLAC Annecy',
    '0 @N1@ NOTE Note privée', '1 SOUR @S1@', '0 @N2@ NOTE Note commune', '0 @S1@ SOUR', '1 TITL Lettre privée', '0 @S2@ SOUR', '1 TITL Jamais citée', '0 TRLR',
  ]);
  assert.equal(people, 1);
  assert.ok(hasConfidential(project));
  assert.doesNotMatch(text, /@I2@|Secret|privée|Annecy|ami/);
  assert.match(text, /Note commune/);
  assert.match(text, /Jamais citée/);
  const again = parseGedcom(text);
  assert.deepEqual([...again.families.get('@F1@').parents], ['@I1@']);
  assert.deepEqual([...again.families.get('@F1@').children], ['@I3@']);
});

test('confidential events, families and GEDCOM 7 lists are left out, locked records stay', () => {
  const { text, people, details } = share([
    '0 HEAD', '0 @I1@ INDI', '1 NAME Paul /Rivet/', '1 RESN LOCKED', '1 FAMS @F1@', '1 DEAT', '2 DATE 1950', '2 RESN LOCKED, CONFIDENTIAL', '1 OCCU Meunier',
    '0 @I2@ INDI', '1 NAME Anne /Colin/', '1 FAMS @F1@', '0 @F1@ FAM', '1 RESN privacy', '1 HUSB @I1@', '1 WIFE @I2@', '0 TRLR',
  ]);
  assert.deepEqual([people, details], [0, 2]);
  assert.doesNotMatch(text, /1950|@F1@/);
  assert.match(text, /Meunier/);
});

test('a tree without any mark is shared whole', () => {
  const { text, project } = share(['0 HEAD', '0 @I1@ INDI', '1 NAME Paul /Rivet/', '1 FAMS @F1@', '0 @F1@ FAM', '1 HUSB @I1@', '0 TRLR']);
  assert.equal(hasConfidential(project), false);
  assert.equal(text, exportGedcom(project));
});

test('private auxiliary records are removed even when they cite each other', () => {
  const { text } = share([
    '0 HEAD', '0 @I1@ INDI', '1 NAME Paul /Rivet/',
    '0 @I2@ INDI', '1 NAME Rose /Secret/', '1 RESN PRIVACY', '1 NOTE @N1@',
    '0 @N1@ NOTE Note privée', '1 NOTE @N2@',
    '0 @N2@ NOTE Autre note privée', '1 NOTE @N1@', '0 TRLR',
  ]);
  assert.doesNotMatch(text, /privée|@N1@|@N2@/);
});
