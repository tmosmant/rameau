import assert from 'node:assert/strict';
import test from 'node:test';
import { parseGedcom } from '../src/gedcom.js';
import { diffRecords, revertChange } from '../src/history.js';
import { exportGedcom } from '../src/person-editor.js';
import { addToTree, filesToStore, planImport } from '../src/tree-import.js';
import { tree } from './helpers/tree.js';

const file = lines => parseGedcom(['0 HEAD', ...lines, '0 TRLR'].join('\n'));
const sure = plan => new Set(plan.pairs.filter(pair => pair.sure));
const add = (base, incoming, preferFile) => {
  const plan = planImport(base, incoming);
  return { plan, ...addToTree(plan, sure(plan), preferFile) };
};
const people = project => [...project.people.values()].map(person => person.name).sort();

const base = tree({
  A: ['Paul /Roy/', 'M', { BIRT: '1900' }], B: ['Anne /Blanc/', 'F', { BIRT: '1902' }], C: ['Luc /Roy/', 'M', { BIRT: '12 MAR 1925' }],
}, [[['A', 'B'], ['C'], { MARR: '1924' }]]);

test('the same file again changes nothing', () => {
  const again = add(base, parseGedcom(exportGedcom(base)));
  assert.equal(again.changed, 0);
  assert.equal(exportGedcom(again.project), exportGedcom(base));
});

test('a profile confirmed in the file is confirmed in the tree, once', () => {
  const confirmed = parseGedcom(exportGedcom(base).replace('1 NAME Luc /Roy/', '1 NAME Luc /Roy/\r\n1 _CONFIRMED Y'));
  assert.equal(exportGedcom(add(base, confirmed).project).match(/_CONFIRMED Y/g)?.length, 1);
  assert.equal(add(confirmed, confirmed).changed, 0);
  assert.equal(add(confirmed, base).changed, 0);
});

test('people known on both sides are completed, the others join their family', () => {
  // The same couple under other numbers, with a more precise date, one more child and the grandparents.
  const incoming = tree({
    C: ['Zoé /Roy/', 'F', { BIRT: '1930' }], A: ['Luc /Roy/', 'M', { BIRT: '12 MAR 1925', DEAT: '1990' }],
    X: ['Paul /Roy/', 'M', { BIRT: '7 MAY 1900' }], Y: ['Anne /Blanc/', 'F'], Z: ['Jules /Roy/', 'M', { BIRT: '1870' }],
  }, [[['X', 'Y'], ['A', 'C'], { MARR: '3 JUN 1924' }], [['Z'], ['X']]]);
  const { project, added, completed, families, differences, twoOrigins, plan } = add(base, incoming);
  assert.equal(plan.pairs.length, 3);
  assert.deepEqual(people(project), ['Anne Blanc', 'Jules Roy', 'Luc Roy', 'Paul Roy', 'Zoé Roy']);
  assert.equal(added.length, 2);
  assert.deepEqual([families, differences, twoOrigins], [1, [], []]);
  assert.ok(completed.includes('@A@') && completed.includes('@C@'));
  assert.equal(project.people.get('@C@').death, '1990');
  assert.equal(project.families.get('@F1@').children.size, 2);
  const text = exportGedcom(project);
  assert.match(text, /2 DATE 7 MAY 1900/);
  assert.match(text, /1 MARR\r\n2 DATE 3 JUN 1924/);
  assert.equal(text.match(/1 MARR/g).length, 1);
  // One entry of the history takes it all back.
  assert.equal(exportGedcom(revertChange(project, diffRecords(base.roots, project.roots))), exportGedcom(base));
});

test('two trees with the same numbers but nobody in common live side by side', () => {
  const { project, plan, added, completed } = add(base, tree({ A: ['Rose /Petit/', 'F'], B: ['Marc /Petit/', 'M'] }, [[['B'], ['A']]]));
  assert.equal(plan.pairs.length, 0);
  assert.deepEqual([project.people.size, project.families.size, added.length, completed.length], [5, 2, 2, 0]);
  assert.equal(project.people.get('@A@').name, 'Paul Roy');
  const rose = [...project.people.values()].find(person => person.given === 'Rose');
  assert.deepEqual([...[...rose.families][0].parents].map(id => project.people.get(id).name), ['Marc Petit']);
});

test('where both contradict each other, the chosen side wins and the difference is told', () => {
  const incoming = tree({ A: ['Paul /Roy/', 'M', { BIRT: '1901' }], B: ['Anne /Blanc/', 'F', { BIRT: '1902' }], C: ['Luc /Roy/', 'M', { BIRT: '12 MAR 1925' }] }, [[['A', 'B'], ['C']]]);
  const mine = add(base, incoming);
  assert.deepEqual(mine.differences, [{ id: '@A@', label: 'Naissance', values: ['1900', '1901'] }]);
  assert.equal(mine.project.people.get('@A@').birth, '1900');
  assert.equal(mine.changed, 0);
  assert.equal(add(base, incoming, true).project.people.get('@A@').birth, '1901');
});

test('a brother given the same name is asked about, never merged silently', () => {
  const family = tree({ A: ['Paul /Roy/', 'M'], B: ['Anne /Blanc/', 'F'], C: ['Jean /Roy/', 'M', { BIRT: '1920' }], D: ['Jean /Roy/', 'M', { BIRT: '1921' }] }, [[['A', 'B'], ['C', 'D']]]);
  const incoming = tree({ X: ['Paul /Roy/', 'M'], Y: ['Anne /Blanc/', 'F'], Z: ['Jean /Roy/', 'M'] }, [[['X', 'Y'], ['Z']]]);
  const { pairs } = planImport(family, incoming);
  assert.deepEqual(pairs.filter(pair => ['@C@', '@D@'].includes(pair.id)).map(pair => pair.sure), [false]);
});

test('a father and his son of the same name do not become each other', () => {
  const line = tree({ A: ['Jean /Roy/', 'M'], B: ['Jean /Roy/', 'M', { BIRT: '1900' }] }, [[['A'], ['B']]]);
  const incoming = tree({ X: ['Jean /Roy/', 'M', { BIRT: '1900' }], Y: ['Jean /Roy/', 'M'] }, [[['X'], ['Y']]]);
  assert.deepEqual(add(line, incoming).loops, []);
});

test('a parent whose name is incomplete is recognised by the child', () => {
  const incoming = tree({ X: ['Luc /Roy/', 'M', { BIRT: '12 MAR 1925' }], Y: ['Anne //', 'F'], Z: ['Paul /Roy/', 'M', { BIRT: '1900' }] }, [[['Z', 'Y'], ['X']]]);
  const { plan, project, added } = add(base, incoming);
  assert.ok(plan.pairs.some(pair => pair.id === '@B@' && pair.sure && pair.reasons[0].includes('parent de')));
  assert.equal(added.length, 0);
  assert.equal(project.people.get('@B@').name, 'Anne Blanc');
  assert.equal(project.families.size, 1);
});

test('sources are shared, places follow the order of the tree, and broken links stay out', () => {
  const own = parseGedcom(['0 HEAD', '1 PLAC', '2 FORM Département,Ville', '0 @1@ INDI', '1 NAME Paul/Roy/', '1 BIRT', '2 DATE 1 MAR 1900', '2 PLAC Drôme,Nyons', '2 SOUR @S1@',
    '0 @9@ INDI', '1 NAME Personne/Autre/', '0 @S1@ SOUR', '1 TITL Registre', '1 CHAN', '2 DATE 1 JAN 2020', '0 TRLR'].join('\n'));
  const { project, added } = add(own, file(['0 @S1@ SOUR', '1 TITL Autre registre', '0 @S2@ SOUR', '1 TITL Registre',
    '0 @1@ INDI', '1 NAME Paul/Roy/', '1 BIRT', '2 DATE 1 MAR 1900', '2 PLAC Nyons, Drôme', '2 SOUR @S2@', '1 FAMS @F1@',
    '0 @2@ INDI', '1 NAME Rose/Petit/', '1 BIRT', '2 PLAC Nyons, Drôme', '2 SOUR @S1@', '1 FAMS @F1@', '0 @F1@ FAM', '1 HUSB @1@', '1 WIFE @2@', '1 CHIL @9@']));
  assert.equal(added.length, 1);
  assert.equal(project.people.get(added[0]).place, 'Nyons, Drôme');
  const text = exportGedcom(project);
  assert.equal(text.match(/1 TITL Registre/g).length, 1);
  assert.equal(text.match(/0 @S\d+@ SOUR/g).length, 2);
  assert.equal(text.match(/2 SOUR @S1@/g).length, 1);
  // The missing child @9@ of the file must not become the @9@ of the tree.
  assert.equal(project.people.get('@9@').families.size, 0);
});

test('shared notes take the tag of the version of the tree', () => {
  const incoming = parseGedcom(['0 HEAD', '1 GEDC', '2 VERS 7.0', '0 @I1@ INDI', '1 NAME Rose /Petit/', '1 SNOTE @N1@', '0 @N1@ SNOTE Une note', '0 TRLR'].join('\n'));
  assert.match(exportGedcom(add(base, incoming).project), /1 NOTE @N1@[^]*0 @N1@ NOTE Une note/);
});

test('photos the tree already has are not stored twice', () => {
  const [old, renamed, fresh] = ['1', '2', '3'].map(digit => `${digit.repeat(8)}-1111-4111-8111-111111111111.jpg`);
  const person = (name, id, photo) => [`0 @${id}@ INDI`, `1 NAME ${name}`, '1 BIRT', '2 DATE 1 MAR 1900', `1 OBJE @O${id}@`, `0 @O${id}@ OBJE`, `1 FILE medias/${photo}`, '2 FORM jpg'];
  const own = file(person('Paul /Roy/', 'I1', old));
  const plan = planImport(own, file([...person('Paul /Roy/', 'I1', renamed), ...person('Rose /Petit/', 'I2', fresh)]), new Map([[renamed, old]]));
  const { project, completed } = addToTree(plan, sure(plan));
  assert.deepEqual(completed, []);
  assert.deepEqual([...filesToStore(own, project, new Map([[renamed, 'a'], [fresh, 'b']]))], [[fresh, 'b']]);
});
