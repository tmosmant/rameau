import assert from 'node:assert/strict';
import test from 'node:test';
import { readDate } from '../src/dates.js';
import { formatGedcomDate, parseGedcom } from '../src/gedcom.js';
import { exportGedcom } from '../src/person-editor.js';
import { standardDate } from '../src/standard-date.js';
import { tidyFile } from '../src/tree-import.js';

test('dates typed in French, English or Spanish become standard', () => {
  for (const [text, expected] of Object.entries({
    '17 Juillet 1891': '17 JUL 1891', '9 November 1807': '9 NOV 1807', 'March 3, 1850': '3 MAR 1850', '1er août 1914': '1 AUG 1914', '12 Févr 1870': '12 FEB 1870',
    '9 nov. 1856': '9 NOV 1856', '12 de marzo de 1890': '12 MAR 1890', 'Novembre 1856': 'NOV 1856', '19.03.1871': '19 MAR 1871', '05 08 1833': '5 AUG 1833', '1890-03-12': '12 MAR 1890',
    'abt 1822': 'ABT 1822', 'vers mars 1822': 'ABT MAR 1822', 'avant le 3 mai 1822': 'BEF 3 MAY 1822', 'after 1691': 'AFT 1691', '1883-1892': 'BET 1883 AND 1892',
    'entre 1883 et 1892': 'BET 1883 AND 1892', 'from May 1801 to June 1803': 'FROM MAY 1801 TO JUN 1803', '10/14/1911': '14 OCT 1911',
  })) assert.equal(standardDate(text), expected, text);
});

test('what is standard already, impossible or unclear stays as written', () => {
  for (const text of ['', '05 MAR 1900', 'BET 1890 AND 1895', 'FRENCH_R 12 GERM 6', '@#DFRENCH R@ 12 GERM 6', 'INT 1890 (vers la moisson)', '31 février 1890', '17 juil.', 'Minuit', '14/06/2021 09:20', '32/13/1890', '1699/00']) {
    assert.equal(standardDate(text), text);
  }
  assert.equal(standardDate('05/08/1833', ''), '05/08/1833');
});

test('trees imported before still have their dates understood', () => {
  assert.deepEqual([readDate('9 November 1807').start, readDate('abt 1822').year], [readDate('9 NOV 1807').start, 1822]);
  assert.equal(formatGedcomDate('9 November 1807'), '9 novembre 1807');
});

test('figures follow the order the rest of the file shows, citations apart', () => {
  const read = dates => exportGedcom(tidyFile(parseGedcom(['0 HEAD', '0 @I1@ INDI', '1 NAME Paul /Roy/', ...dates.flatMap(([date, cited]) => ['1 RESI', `2 DATE ${date}`, ...cited ? ['2 SOUR Un site', '3 DATA', `4 DATE ${cited}`] : []]), '0 TRLR'].join('\n'))).project).match(/DATE .*(?=\r)/g);
  assert.deepEqual(read([['05/08/1833', '10/14/2011'], ['1850', '02/11/2016']]), ['DATE 5 AUG 1833', 'DATE 14 OCT 2011', 'DATE 1850', 'DATE 11 FEB 2016']);
  assert.deepEqual(read([['05/08/1833'], ['25/12/1850'], ['12/25/1851']]), ['DATE 05/08/1833', 'DATE 25 DEC 1850', 'DATE 25 DEC 1851']);
});

test('a birth told twice is kept once, two different ones both stay', () => {
  const births = (...dates) => exportGedcom(tidyFile(parseGedcom(['0 HEAD', '0 @I1@ INDI', '1 NAME Paul /Roy/', ...dates.flatMap((date, index) => ['1 BIRT', `2 DATE ${date}`, `2 SOUR Source ${index}`]), '0 TRLR'].join('\n'))).project);
  assert.match(births('17 Juillet 1891', '17 Jul 1891'), /1 BIRT\r\n2 DATE 17 JUL 1891\r\n2 SOUR Source 0\r\n2 SOUR Source 1/);
  assert.equal(births('1894', '1897').match(/1 BIRT/g).length, 2);
});

test('people a file holds twice are joined, and their unions become one', () => {
  const lines = (id, name, sex, birth, ...links) => [`0 @${id}@ INDI`, `1 NAME ${name}`, `1 SEX ${sex}`, '1 BIRT', `2 DATE ${birth}`, ...links];
  const file = parseGedcom(['0 HEAD', ...lines('A', 'Marc /Petit/', 'M', '9 November 1807'), ...lines('B', 'Rose /Blanc/', 'F', '3 May 1812'), ...lines('C', 'Luc /Petit/', 'M', '1840'),
    ...lines('X', 'Marc /Petit/', 'M', '9 NOV 1807'), ...lines('Y', 'Rose /Blanc/', 'F', '3 MAY 1812'), ...lines('Z', 'Zoé /Petit/', 'F', '1842'),
    '0 @F1@ FAM', '1 HUSB @A@', '1 WIFE @B@', '1 CHIL @C@', '0 @F2@ FAM', '1 HUSB @X@', '1 WIFE @Y@', '1 CHIL @Z@', '0 TRLR'].join('\n'));
  const { project, joined, twins } = tidyFile(file);
  assert.deepEqual([project.people.size, joined.people.size, joined.families.size, twins.map(twin => twin.name).sort()], [6, 4, 1, ['Marc Petit', 'Rose Blanc']]);
  assert.equal([...joined.families.values()][0].children.size, 2);
});

test('brothers given the same name are not joined', () => {
  const file = parseGedcom(['0 HEAD', ...['1920', '1922', ''].flatMap((birth, index) => [`0 @C${index}@ INDI`, '1 NAME Jean /Roy/', '1 SEX M', ...birth ? ['1 BIRT', `2 DATE ${birth}`] : []]),
    '0 @A@ INDI', '1 NAME Paul /Roy/', '0 @F@ FAM', '1 HUSB @A@', '1 CHIL @C0@', '1 CHIL @C1@', '1 CHIL @C2@', '0 TRLR'].join('\n'));
  assert.deepEqual(tidyFile(file).twins, []);
});
