import assert from 'node:assert/strict';
import test from 'node:test';
import { parseGedcom } from '../src/gedcom.js';
import { addMedia, adoptFiles, fileExtension, mediaItems, putMediaFirst, removeMedia, renameMedia, storedNames } from '../src/media.js';
import { exportGedcom } from '../src/person-editor.js';
import { isZip, readZip, writeZip } from '../src/zip.js';
import { tree } from './helpers/tree.js';

const portrait = '11111111-1111-4111-8111-111111111111.jpg';
const deed = '22222222-2222-4222-8222-222222222222.pdf';
const items = (project, id = '@A@') => mediaItems(project, project.people.get(id));

test('attached files become OBJE records that survive an export', () => {
  const project = addMedia(tree({ A: ['Paul /Roy/', 'M'] }), '@A@', [{ name: portrait, title: 'Paul à Nyons' }, { name: deed, title: '' }]);
  const text = exportGedcom(project);
  assert.match(text, /0 @O1@ OBJE\r\n1 FILE medias\/1{8}[^\r]+\.jpg\r\n2 FORM jpg\r\n2 TITL Paul à Nyons/);
  assert.match(text, /1 OBJE @O1@\r\n1 OBJE @O2@/);
  const [first, second] = items(parseGedcom(text));
  assert.deepEqual([first.name, first.title, first.image, first.complete], [portrait, 'Paul à Nyons', true, true]);
  assert.deepEqual([second.name, second.image], [deed, false]);
});

test('GEDCOM 7 files get a media type', () => {
  const project = parseGedcom('0 HEAD\n1 GEDC\n2 VERS 7.0\n0 @A@ INDI\n1 NAME Paul /Roy/\n0 TRLR');
  assert.match(exportGedcom(addMedia(project, '@A@', [{ name: portrait }])), /2 FORM image\/jpeg/);
});

test('titles and order change without touching the other files', () => {
  let project = addMedia(tree({ A: ['Paul /Roy/', 'M'] }), '@A@', [{ name: deed, title: 'Acte' }, { name: portrait }]);
  project = renameMedia(project, '@A@', items(project)[1], '  Portrait  ');
  project = putMediaFirst(project, '@A@', items(project)[1]);
  assert.deepEqual(items(project).map(item => item.title), ['Portrait', 'Acte']);
  project = renameMedia(project, '@A@', items(project)[0], '');
  assert.deepEqual(items(project).map(item => item.title), ['', 'Acte']);
});

test('a file is only orphaned once nobody refers to it', () => {
  const people = { A: ['Paul /Roy/', 'M'], B: ['Anne /Roy/', 'F'] };
  let project = addMedia(tree(people), '@A@', [{ name: portrait }]);
  project = parseGedcom(exportGedcom(project).replace('1 NAME Anne /Roy/', '1 NAME Anne /Roy/\r\n1 OBJE @O1@'));
  const once = removeMedia(project, '@A@', items(project)[0]);
  assert.deepEqual(once.orphans, []);
  assert.equal(items(once.project, '@B@').length, 1);
  const twice = removeMedia(once.project, '@B@', items(once.project, '@B@')[0]);
  assert.deepEqual(twice.orphans, [portrait]);
  assert.equal(twice.project.records.has('@O1@'), false);
});

test('files from other software are listed, and linked when they come along', () => {
  const project = parseGedcom('0 HEAD\n0 @A@ INDI\n1 NAME Paul /Roy/\n1 OBJE\n2 FORM jpeg\n2 TITL Paul\n2 FILE Photos\\Été.JPG\n1 OBJE\n2 FILE C:\\scans\\acte.pdf\n2 NOTE Illisible\n0 TRLR');
  assert.deepEqual(items(project).map(({ name, label, complete }) => [name, label, complete]), [[null, 'Paul', true], [null, 'acte.pdf', false]]);
  const names = adoptFiles(project, new Map([['photos/été.jpg', { extension: 'jpg' }], ['autre.png', { extension: 'png' }]]));
  assert.deepEqual([...names.keys()], ['photos/été.jpg']);
  assert.deepEqual([...storedNames(project)], [...names.values()]);
});

test('the kind of a file comes from its content', () => {
  assert.equal(fileExtension(Uint8Array.of(0xff, 0xd8, 0xff, 0xe0)), 'jpg');
  assert.equal(fileExtension(new TextEncoder().encode('%PDF-1.7')), 'pdf');
  assert.equal(fileExtension(new TextEncoder().encode('<svg onload="x">')), null);
  assert.equal(fileExtension(new Uint8Array()), null);
});

test('archives are read back as written', async () => {
  const bytes = new Uint8Array(await writeZip([
    { path: 'gedcom.ged', bytes: new TextEncoder().encode('0 HEAD') },
    { path: 'medias/été.jpg', bytes: Uint8Array.of(1, 2, 3) },
  ]).arrayBuffer());
  assert.ok(isZip(bytes));
  const entries = readZip(bytes);
  assert.deepEqual(entries.map(entry => entry.path), ['gedcom.ged', 'medias/été.jpg']);
  assert.deepEqual([...await entries[1].read()], [1, 2, 3]);
  assert.throws(() => readZip(bytes.subarray(0, 40)), /abîmée/);
});
