import assert from 'node:assert/strict';
import test from 'node:test';
import { canUndo, describeChange, diffRecords, revertChange, withUndone } from '../src/history.js';
import { linkPeople, unlinkPerson } from '../src/kinship.js';
import { addMedia } from '../src/media.js';
import { exportGedcom, savePerson } from '../src/person-editor.js';
import { tree } from './helpers/tree.js';

const family = () => tree({
  A: ['Paul /Roy/', 'M', { BIRT: '1900' }], B: ['Anne /Blanc/', 'F'], C: ['Luc /Roy/', 'M'], D: ['Zoé /Noir/', 'F'],
}, [[['A', 'B'], ['C'], { MARR: '1925' }]]);

test('a change is described in words and undone without losing the later ones', () => {
  const start = family();
  const dated = savePerson(start, '@A@', { birthDate: '12/03/1901' }).project;
  const change = diffRecords(start.roots, dated.roots);
  assert.deepEqual(describeChange(dated, change), [
    { title: 'Paul Roy', status: 'changed', lines: [{ label: 'Naissance · Date', before: '1900', after: '12 mars 1901' }] },
  ]);
  const later = savePerson(dated, '@A@', { job: 'Menuisier' }).project;
  const undone = revertChange(later, change);
  assert.equal(undone.people.get('@A@').birth, '1900');
  assert.equal(undone.people.get('@A@').job, 'Menuisier');
  const corrected = savePerson(later, '@A@', { birthDate: '1902' }).project;
  assert.throws(() => revertChange(corrected, change), /« Paul Roy » a encore changé/);
});

test('undoing an undo brings the change back', () => {
  const start = family();
  const { project: added } = savePerson(start, null, { given: 'Léa', surname: 'Roy' }, { anchorId: '@A@', role: 'child', familyId: '@F1@' });
  const back = revertChange(added, diffRecords(start.roots, added.roots));
  assert.equal(exportGedcom(back), exportGedcom(start));
  assert.equal(exportGedcom(revertChange(back, diffRecords(added.roots, back.roots))), exportGedcom(added));
  const marked = withUndone([{ revision: 4, undoes: 3 }, { revision: 3, undoes: 2 }, { revision: 2 }, { revision: 1 }]);
  assert.deepEqual(marked.map(entry => entry.undone), [false, true, false, false]);
});

test('a family link comes back only if the family has not changed since', () => {
  const start = family();
  const alone = unlinkPerson(start, '@F1@', '@B@');
  const change = diffRecords(start.roots, alone.roots);
  assert.deepEqual([...revertChange(alone, change).families.get('@F1@').parents], ['@A@', '@B@']);
  const remarried = linkPeople(alone, { anchorId: '@A@', role: 'partner', familyId: '@F1@', personId: '@D@' });
  assert.throws(() => revertChange(remarried, change), /a encore changé/);
});

test('an added person with relatives of their own is not removed by an undo', () => {
  const start = family();
  const { project, id } = savePerson(start, null, { given: 'Léa' }, { anchorId: '@C@', role: 'child' });
  const next = savePerson(project, null, { given: 'Tom' }, { anchorId: id, role: 'child' }).project;
  assert.throws(() => revertChange(next, diffRecords(start.roots, project.roots)), /a encore changé/);
});

test('a deleted photo stays in the history but cannot come back', () => {
  const start = family();
  const added = addMedia(start, '@A@', [{ name: '11111111-1111-4111-8111-111111111111.jpg', title: 'Mariage' }]);
  assert.deepEqual(describeChange(added, diffRecords(start.roots, added.roots)), [
    { title: 'Paul Roy', status: 'changed', lines: [{ label: 'Document', before: '', after: 'Mariage' }] },
    { title: 'Photo ou document', status: 'added', lines: [{ label: 'Titre', before: '', after: 'Mariage' }] },
  ]);
  assert.deepEqual([canUndo('media'), canUndo('unmedia')], [true, false]);
});
