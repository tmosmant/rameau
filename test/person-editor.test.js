import assert from 'node:assert/strict';
import test from 'node:test';
import { parseGedcom } from '../src/gedcom.js';
import { emptyTree, exportGedcom, readPersonFields, relationshipFamilies, savePerson } from '../src/person-editor.js';

const project = parseGedcom([
  '0 HEAD', '1 GEDC', '2 VERS 5.5.1', '1 CHAR ANSI',
  '0 @I1@ INDI', '1 NAME Marie /Dumas/', '2 GIVN Marie', '2 SURN Dumas', '2 NICK Mimi',
  '1 NAME Maria /Dumas/', '1 BIRT', '2 DATE ABT 1888', '2 PLAC Dijon', '2 SOUR @S1@',
  '1 NOTE @N1@', '1 FAMS @F1@',
  '0 @I2@ INDI', '1 NAME Henri /Perrin/', '1 FAMS @F1@',
  '0 @F1@ FAM', '1 _EXTRA Valeur de famille',
  '0 @S1@ SOUR', '1 TITL Registre local', '0 @N1@ NOTE Note liée', '0 TRLR',
].join('\n'));

test('editing one person preserves alternate names, sources, traits and linked notes across export', () => {
  const multiline = 'Été '.repeat(130) + '\nUne seconde ligne';
  const { project: edited } = savePerson(project, '@I1@', {
    given: 'Marianne', surname: 'Dumas', birthDate: '19/05/1889', birthPlace: '', note: multiline,
  });
  const result = exportGedcom(edited);
  assert.match(result, /1 CHAR UTF-8/);
  assert.match(result, /2 GIVN Marianne/);
  assert.match(result, /2 NICK Mimi/);
  assert.match(result, /1 NAME Maria \/Dumas\//);
  assert.match(result, /2 SOUR @S1@/);
  assert.match(result, /1 NOTE @N1@/);
  assert.ok(result.split('\r\n').every(line => line.length <= 253));
  const decoded = readPersonFields(parseGedcom(result).people.get('@I1@').node);
  assert.equal(decoded.birthDate, '19 MAY 1889');
  assert.equal(decoded.birthPlace, '');
  assert.equal(decoded.note, multiline);
  assert.equal(project.people.get('@I1@').name, 'Marie Dumas');
});

test('a child can be attached to a chosen legacy family without losing its partners', () => {
  assert.deepEqual(relationshipFamilies(project, '@I1@', 'child').map(item => item.id), ['@F1@']);
  const { project: edited, id } = savePerson(project, null, { given: 'Zoé', surname: 'Perrin' },
    { anchorId: '@I1@', role: 'child', familyId: '@F1@' });
  assert.equal(id, '@I3@');
  assert.deepEqual(edited.families.get('@F1@').parents, new Set(['@I1@', '@I2@']));
  assert.deepEqual(edited.families.get('@F1@').children, new Set([id]));
  assert.match(exportGedcom(edited), /1 FAMC @F1@/);
  assert.match(exportGedcom(edited), /1 _EXTRA Valeur de famille/);
});

test('first person begins a valid export and invalid dates leave the original intact', () => {
  const tree = emptyTree();
  assert.throws(() => savePerson(tree, null, { given: 'Ada', birthDate: '31/02/1890' }), /date/);
  assert.equal(tree.people.size, 0);
  const added = savePerson(tree, null, { given: 'Ada', birthDate: '1890-02-28' });
  const reopened = parseGedcom(exportGedcom(added.project));
  assert.equal(reopened.people.get(added.id).name, 'Ada');
  assert.equal(readPersonFields(reopened.people.get(added.id).node).birthDate, '28 FEB 1890');
});
