import assert from 'node:assert/strict';
import test from 'node:test';
import { readDate } from '../src/dates.js';
import { landmarksDuring, periodsDuring, withLandmarks } from '../src/landmarks.js';
import { regionOf, regionsLived } from '../src/regions.js';
import { parseGedcom } from '../src/gedcom.js';
import { gatherPoints } from '../src/timeline-strip.js';
import { personTimeline } from '../src/timeline.js';
import { tree } from './helpers/tree.js';

const project = tree({
  A: ['Jean /Roy/', 'M', { DEAT: '1931', BIRT: '10 MAY 1901', BURI: '', OCCU: '1925' }],
  B: ['Anne /Vial/', 'F', { BIRT: '1903', DEAT: '2 FEB 1980' }],
  C: ['Luc /Roy/', 'M', { BIRT: '4 JUN 1926' }],
  D: ['Rose /Roy/', 'F', { BIRT: '8 AUG 1935' }],
  E: ['Louis /Roy/', 'M', { BIRT: '1870', DEAT: '1 MAR 1910' }],
}, [[['A', 'B'], ['C', 'D'], { MARR: '3 SEP 1925' }], [['E'], ['A']]]);

test('a life goes from birth to death with close relatives in between', () => {
  const { entries, living } = personTimeline(project, '@A@', new Date(2026, 0, 1));
  assert.equal(living, false);
  assert.deepEqual(entries.map(item => [item.label, item.age]), [
    ['Naissance', ''],
    ['Décès de son père', '8 ans'],
    ['Profession', 'vers 24 ans'],
    ['Mariage', '24 ans'],
    ['Naissance de son fils', '25 ans'],
    ['Décès', 'vers 30 ans'],
  ]);
});

test('points too close to each other are gathered, wherever they are', () => {
  const at = (...xs) => gatherPoints(xs.map(x => ({ x })), 24).map(group => group.points.length);
  assert.deepEqual(at(0, 1, 8, 200, 210, 400), [3, 2, 1]);
  assert.deepEqual(at(0, 24, 48), [1, 1, 1]);
  // Gathering 30 and 40 moves them against 12, then the whole group stays clear of the next.
  const groups = gatherPoints([5, 30, 40, 52, 90].map(x => ({ x })), 24);
  for (let index = 1; index < groups.length; index++) assert.ok(groups[index].x - groups[index - 1].x >= 24);
});

test('history is limited to the life, and stays between birth and death', () => {
  const timeline = personTimeline(project, '@A@', new Date(2026, 0, 1));
  const landmarks = landmarksDuring(timeline);
  assert.deepEqual(landmarks.map(item => [item.label, item.age]), [
    ['Séparation des Églises et de l’État', '4 ans'], ['Première Guerre mondiale', 'vers 13 ans'], ['Armistice', '17 ans'],
  ]);
  const rows = withLandmarks(timeline.entries, landmarks).map(item => item.label);
  assert.equal(rows[0], 'Naissance');
  assert.equal(rows.at(-1), 'Décès');
  assert.equal(rows.indexOf('Décès de son père') + 1, rows.indexOf('Première Guerre mondiale'));
  assert.equal(rows.length, timeline.entries.length + 3);
  assert.deepEqual(landmarksDuring({ start: null, end: null }), []);
});

test('political periods are cut to the life', () => {
  const day = value => readDate(value).start;
  assert.deepEqual(periodsDuring(day('1 JAN 1860'), day('1 JAN 1950')).map(item => item.label),
    ['Second Empire', 'IIIe République', 'Occupation et Libération', 'IVe République']);
});

test('someone from Savoy has the history of Savoy until 1860', () => {
  const savoy = parseGedcom(`0 HEAD
0 @A@ INDI
1 NAME Jean /Roy/
1 BIRT
2 DATE 1 MAY 1780
2 PLAC Bozel
1 DEAT
2 DATE 1 MAY 1862
2 PLAC Montagny, Savoie
0 @B@ INDI
1 NAME Luc /Vial/
1 BIRT
2 DATE 1 MAY 1810
2 PLAC Bozel, Savoie
1 OCCU Maçon
2 DATE 1840
2 PLAC Paris, Seine
1 DEAT
2 DATE 1 MAY 1855
2 PLAC Paris, Seine
0 TRLR`);
  assert.deepEqual(['Bozel', 'Bozel, Isère', 'Evian 74', 'Vincennes (94)', 'La Roche, Département du Mont Blanc', '', '22 ans en 1806', 'Remich'].map(place => regionOf(savoy, place)),
    ['savoy', 'france', 'savoy', 'france', 'savoy', null, null, null]);
  const read = id => {
    const timeline = personTimeline(savoy, id, new Date(2026, 0, 1));
    const regions = regionsLived(savoy, timeline);
    return [periodsDuring(timeline.start, timeline.end, regions), landmarksDuring(timeline, regions)].map(list => list.map(item => item.label));
  };
  const [periods, landmarks] = read('@A@');
  assert.deepEqual(periods, ['Royaume de Sardaigne', 'Révolution', 'Consulat et Empire', 'Royaume de Sardaigne', 'Second Empire']);
  assert.ok(landmarks.includes('Statut albertin') && landmarks.includes('Sacre de Napoléon') && landmarks.includes('Bataille de Waterloo'));
  assert.ok(!landmarks.includes('Deuxième République') && !landmarks.includes('La Savoie et Nice cédées à la France'));
  // Having moved to Paris, he lives under the French regimes.
  const [moved, seen] = read('@B@');
  assert.deepEqual(moved, ['Consulat et Empire', 'Royaume de Sardaigne', 'Monarchie de Juillet', 'IIe République', 'Second Empire']);
  assert.ok(seen.includes('Deuxième République') && !seen.includes('Statut albertin'));
});
