import assert from 'node:assert/strict';
import test from 'node:test';
import { readImport } from '../src/import-reader.js';
import { storedNames } from '../src/media.js';
import { writeZip } from '../src/zip.js';

test('GEDZIP import preserves supported attachments and returns the GEDCOM report', async () => {
  const gedcom = '0 @I1@ INDI\n1 NAME Ariane /Essai/\n1 OBJE @M1@\n0 @M1@ OBJE\n1 FILE media/acte.pdf\n0 TRLR';
  const write = value => new TextEncoder().encode(value);
  const archive = writeZip([
    { path: 'gedcom.ged', bytes: write(gedcom) },
    { path: 'media/acte.pdf', bytes: write('%PDF-1.7') },
  ]);
  const { project, files } = await readImport(archive);
  assert.equal(project.people.size, 1);
  assert.equal(project.skipped.count, 0);
  const [name] = storedNames(project);
  assert.equal(files.get(name).type, 'application/pdf');
  assert.equal(await files.get(name).text(), '%PDF-1.7');
});

test('files over 10 MB are left out and named', async () => {
  const archive = writeZip([
    { path: 'gedcom.ged', bytes: new TextEncoder().encode('0 @I1@ INDI\n1 NAME Ariane /Essai/\n0 TRLR') },
    { path: 'media/grand.pdf', bytes: new Uint8Array(10 * 1024 * 1024 + 1) },
  ]);
  const { skippedFiles, files } = await readImport(archive);
  assert.deepEqual(skippedFiles, ['media/grand.pdf']);
  assert.equal(files.size, 0);
});
