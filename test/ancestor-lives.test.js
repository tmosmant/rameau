import assert from 'node:assert/strict';
import test from 'node:test';
import { ancestorLives } from '../src/ancestor-lives.js';
import { demo } from '../src/demo.js';
import { buildProject, parseGedcom } from '../src/gedcom.js';

const read = lines => { const parsed = parseGedcom(lines); return parsed.people ? parsed : buildProject(parsed); };

test('every ancestor has a line, the father above and the mother below', () => {
  const { positions, svg, generations } = ancestorLives(read(demo), '@I8@', 5, 2026);
  assert.equal(positions.size, 7);
  assert.equal(generations, 3);
  assert.ok(positions.get('@I5@').y < positions.get('@I8@').y);
  assert.ok(positions.get('@I6@').y > positions.get('@I8@').y);
  // Older people start further left.
  assert.ok(positions.get('@I1@').x < positions.get('@I5@').x);
  assert.match(svg, /Mariage, 1984/);
});

test('missing and impossible dates still give a drawing', () => {
  const project = read(['0 HEAD', '0 @I1@ INDI', '1 NAME Paul /Rivet/', '1 FAMC @F1@', '0 @I2@ INDI', '1 NAME Jean <b> /Rivet/', '1 SEX M', '1 FAMS @F1@',
    '0 @I3@ INDI', '1 NAME Rose /Pré/', '1 SEX F', '1 BIRT', '2 DATE 1990', '1 DEAT', '2 DATE 1900', '1 FAMS @F1@',
    '0 @F1@ FAM', '1 HUSB @I2@', '1 WIFE @I3@', '1 CHIL @I1@', '1 MARR', '2 DATE 2050', '0 TRLR'].join('\n'));
  const { width, height, svg, positions } = ancestorLives(project, '@I1@', 5, 2026);
  assert.equal(positions.size, 3);
  assert.ok(Number.isFinite(width) && Number.isFinite(height));
  assert.doesNotMatch(svg, /NaN|Infinity|<b>/);
});
