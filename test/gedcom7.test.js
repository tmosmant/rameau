import assert from 'node:assert/strict';
import test from 'node:test';
import { describeCalendars } from '../src/calendars.js';
import { readDate } from '../src/dates.js';
import { formatGedcomDate, parseGedcom, readableCode } from '../src/gedcom.js';
import { readImport } from '../src/import-reader.js';
import { storedNames } from '../src/media.js';
import { exportGedcom } from '../src/person-editor.js';
import { fromRepublican } from '../src/republican.js';
import { writeZip } from '../src/zip.js';

const file = (...lines) => ['0 HEAD', '1 GEDC', '2 VERS 7.0', ...lines, '0 TRLR', ''].join('\r\n');
const bytes = value => new TextEncoder().encode(value);
const jpeg = Uint8Array.of(0xff, 0xd8, 0xff, 0xe0);
const iso = date => [date.year, date.month, date.day];

test('only the @ that starts a line of a GEDCOM 7 text is doubled, and the export writes it back', () => {
  const lines = ['0 @I1@ INDI', '1 NAME Paul /Rivet/', '1 NOTE me@example.com', '2 CONT @@paul est son pseudonyme', '2 CONT @@@@@ quatre', '2 CONT @@I1@', '1 NOTE @VOID@'];
  const project = parseGedcom(file(...lines));
  const [, note] = project.people.get('@I1@').node.children;
  assert.equal(note.value, 'me@example.com\n@paul est son pseudonyme\n@@@@ quatre\n@@I1@');
  assert.equal(exportGedcom(project), file(...lines));
  const old = file(...lines).replace('VERS 7.0', 'VERS 5.5.1');
  assert.match(parseGedcom(old).people.get('@I1@').node.children[1].value, /@@paul/);
  assert.match(exportGedcom(parseGedcom(old)), /2 CONT @@paul est/);
});

test('Republican and Julian dates are placed in time', () => {
  assert.deepEqual(iso(readDate('FRENCH_R 12 GERM 6')), [1798, 4, 1]);
  assert.deepEqual(iso(readDate('FRENCH_R 6 COMP 3')), [1795, 9, 22]);
  assert.deepEqual(iso(readDate('JULIAN 25 DEC 1699')), [1700, 1, 4]);
  assert.deepEqual(iso(readDate('JULIAN 29 FEB 1700')), [1700, 3, 11]);
  assert.deepEqual(iso(readDate('GREGORIAN 2 MAY 1850')), [1850, 5, 2]);
  const between = readDate('BET FRENCH_R 1 VEND 2 AND FRENCH_R 5 COMP 2');
  assert.equal(between.start, readDate('22 SEP 1793').start);
  assert.equal(between.end, readDate('21 SEP 1794').end);
  assert.deepEqual([readDate('FRENCH_R 2').start, readDate('FRENCH_R 2').end], [between.start, between.end]);
  assert.equal(readDate('FRENCH_R GERM 6').end, readDate('19 APR 1798').end);
  for (const value of ['FRENCH_R 6 COMP 2', 'FRENCH_R 31 GERM 6', 'FRENCH_R 1 JAN 6', 'JULIAN 29 FEB 1701', 'HEBREW 5 NSN 5600']) assert.equal(readDate(value), null, value);
});

test('Republican dates agree with the reading of civil records', () => {
  for (const [code, name] of [['VEND', 'vendémiaire'], ['PLUV', 'pluviôse'], ['FRUC', 'fructidor']]) {
    for (let year = 1; year <= 14; year++) {
      const { day, month, year: at } = readDate(`FRENCH_R 17 ${code} ${year}`);
      assert.equal([String(day).padStart(2, '0'), String(month).padStart(2, '0'), at].join('/'), fromRepublican(`17 ${name} an ${year}`));
    }
  }
});

test('dates of other calendars are written in French', () => {
  assert.equal(formatGedcomDate('FRENCH_R 12 GERM 6'), '12 germinal an VI (1 avril 1798)');
  assert.equal(formatGedcomDate('BET FRENCH_R GERM 6 AND FRENCH_R 7'), 'entre germinal an VI et an VII');
  assert.equal(formatGedcomDate('JULIAN 25 DEC 1699'), '25 décembre 1699 (calendrier julien, soit le 4 janvier 1700)');
  assert.equal(formatGedcomDate('ABT GREGORIAN MAY 1850'), 'vers mai 1850');
  assert.equal(formatGedcomDate('44 BCE'), '44 av. J.-C.');
  assert.equal(describeCalendars('HEBREW 5 NSN 5600'), '5 nissan 5600 (calendrier hébraïque)');
});

test('a Republican birth gives its Gregorian year', () => {
  const person = parseGedcom(file('0 @I1@ INDI', '1 NAME Paul /Rivet/', '1 BIRT', '2 DATE FRENCH_R 12 GERM 6', '1 DEAT', '2 DATE HEBREW 5600')).people.get('@I1@');
  assert.deepEqual([person.birth, person.death], ['1798', '']);
});

test('particles and compound surnames are kept whole', () => {
  const surname = (...lines) => parseGedcom(file('0 @I1@ INDI', ...lines)).people.get('@I1@').surname;
  assert.equal(surname('1 NAME Paul /de Rivet/', '2 SPFX de', '2 SURN Rivet'), 'de Rivet');
  assert.equal(surname('1 NAME Paul /Rivet Colin/', '2 SURN Rivet', '2 SURN Colin'), 'Rivet Colin');
  assert.equal(surname('1 NAME Paul /RIVET/', '2 SURN Rivet'), 'Rivet');
});

test('codes of the standard are put into words', () => {
  assert.equal(readableCode({ tag: 'TYPE', value: 'MAIDEN' }, 'NAME'), 'Nom de jeune fille');
  assert.equal(readableCode({ tag: 'TYPE', value: 'MAIDEN' }, 'EVEN'), 'MAIDEN');
  assert.equal(readableCode({ tag: 'PEDI', value: 'foster' }), 'Famille d’accueil');
  assert.equal(readableCode({ tag: 'ROLE', value: 'CLERGY' }), 'Membre du clergé');
  assert.equal(readableCode({ tag: 'NO', value: 'MARR' }), 'Mariage');
  assert.equal(readableCode({ tag: 'PEDI', value: 'constructor' }), 'constructor');
});

test('a GEDZIP brings the photos of events and families, and names what it leaves out', async () => {
  const tree = file('0 @I1@ INDI', '1 NAME Paul /Rivet/', '1 BIRT', '2 OBJE @O1@', '1 FAMS @F1@', '0 @F1@ FAM', '1 HUSB @I1@', '1 OBJE @O2@',
    '0 @O1@ OBJE', '1 FILE media/n%C3%A9%20en%201900.jpg', '2 FORM image/jpeg', '0 @O2@ OBJE', '1 FILE media/noces.jpg', '2 FORM image/jpeg',
    '1 FILE media/voix.mp3', '2 FORM audio/mpeg', '1 FILE media/perdu.jpg', '2 FORM image/jpeg', '1 FILE https://example.org/photo.jpg', '2 FORM image/jpeg');
  const archive = writeZip([
    { path: '__MACOSX/._gedcom.ged', bytes: bytes('rien') },
    { path: 'autre.ged', bytes: bytes(file('0 @I9@ INDI', '1 NAME Autre /Arbre/')) },
    { path: 'gedcom.ged', bytes: bytes(tree) },
    { path: 'media/né en 1900.jpg', bytes: jpeg },
    { path: 'media/noces.jpg', bytes: jpeg },
    { path: 'media/voix.mp3', bytes: bytes('ID3') },
  ]);
  const { project, files, unsupportedFiles, missingFiles } = await readImport(archive);
  assert.equal(project.people.get('@I1@').name, 'Paul Rivet');
  assert.deepEqual([...files.keys()].sort(), [...storedNames(project)].sort());
  assert.equal(files.size, 2);
  assert.deepEqual(unsupportedFiles, ['autre.ged', 'media/voix.mp3']);
  assert.deepEqual(missingFiles, ['media/perdu.jpg']);
});
