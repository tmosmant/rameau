import assert from 'node:assert/strict';
import test from 'node:test';
import { ancestorList, descendantDepth, descendantList, drawingSheets, planSheets, tableDocument, treeDrawing } from '../src/print.js';
import { tree } from './helpers/tree.js';

const project = tree({
  A: ['Paul /Roy/', 'M', { BIRT: '12 MAR 1890', DEAT: '1950' }], B: ['Marie /Petit/', 'F'], C: ['Luc /Roy/', 'M', { BIRT: '1920' }],
  D: ['Anne /Roy/', 'F'], E: ['Zoé /<Roy>/', 'F'],
}, [[['A', 'B'], ['C', 'D'], { MARR: '1 MAY 1915' }], [['C'], ['E']]]);

test('a drawing fits on one sheet or is cut into sheets that cover it', () => {
  const drawing = { width: 4000, height: 900, content: () => '<g/>' };
  const single = planSheets(drawing, 'A4', 'page');
  assert.deepEqual([single.columns, single.rows, single.landscape], [1, 1, true]);
  const poster = planSheets(drawing, 'A4', 'large');
  assert.ok(poster.columns * poster.rows > 1);
  assert.ok(poster.columns * poster.sheetWidth >= poster.area.width * poster.unit);
  assert.equal(drawingSheets(drawing, poster, 'Titre').length, poster.columns * poster.rows);
  assert.ok(planSheets(drawing, 'A3', 'large').columns < poster.columns);
});

test('a small drawing is never spread over several sheets', () => {
  const { columns, rows } = planSheets({ width: 300, height: 200 }, 'A4', 'large');
  assert.deepEqual([columns, rows], [1, 1]);
});

test('sheets with nothing on them are left out', () => {
  const drawing = { width: 4000, height: 2000, content: area => area.x > 500 ? '' : '<g/>' };
  const plan = planSheets(drawing, 'A4', 'large');
  assert.ok(drawingSheets(drawing, plan, '').length < plan.columns * plan.rows);
});

test('everyone in the tree is on paper, with their Sosa number', () => {
  const drawing = treeDrawing(project, project, new Map([['@A@', [2]]]));
  const svg = drawing.content({ x: -10, y: -10, width: drawing.width + 20, height: drawing.height + 20 });
  for (const name of ['Paul Roy', 'Marie Petit', 'Luc Roy', 'Anne Roy', '&lt;Roy&gt;']) assert.ok(svg.includes(name), name);
  assert.match(svg, />2<\/text>/);
});

test('lists ancestors by number and descendants by branch', () => {
  const ancestors = ancestorList(project, '@C@');
  assert.match(ancestors, /° 12 mars 1890 · † 1950/);
  assert.match(ancestors, /× 1 mai 1915, avec le nº 3/);
  const descendants = descendantList(project, '@A@');
  assert.match(descendants, />1\.1\.1</);
  assert.match(descendants, /&lt;Roy&gt;/);
  assert.equal(descendantDepth(project, '@A@'), 3);
  assert.equal(descendantList(project, '@A@', 2).includes('1.1.1'), false);
});

test('tables escape what comes from the file', () => {
  assert.equal(tableDocument('T', '', ['Nom'], [['<img>']]).includes('<img>'), false);
});
