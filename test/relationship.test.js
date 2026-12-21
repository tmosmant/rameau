import assert from 'node:assert/strict';
import test from 'node:test';
import { bloodLinks, findRelationship } from '../src/relationship.js';
import { tree } from './helpers/tree.js';

// GP + GM have P1, P2 and P3; GP also has H with X.
const project = tree({
  GP: ['Henri /Roy/', 'M'], GM: ['Rose /Vial/', 'F'], X: ['Zoé /Petit/', 'F'], H: ['Marc /Roy/', 'M'],
  P1: ['Paul /Roy/', 'M'], P2: ['Lise /Roy/', 'F'], S1: ['Anne /Blanc/', 'F'], S2: ['Karl /Noir/', 'M'],
  A: ['Élise /Roy/', 'F'], B: ['Jules /Noir/', 'M'], SB: ['Mia /Gris/', 'F'], C: ['Nina /Noir/', 'F'], D: ['Tom /Roy/', 'M'],
  SF: ['Guy /Blanc/', 'M'], U: ['Une /Autre/', 'U'], Z: ['Seul /Loin/', 'M'], S1B: ['Léa /Blanc/', 'F'], S1BH: ['Rémi /Vert/', 'M'],
}, [
  [['GP', 'GM'], ['P1', 'P2'], { MARR: '1920' }],
  [['GP', 'X'], ['H']],
  [['P1', 'S1'], ['A', 'U'], { MARR: '1950' }],
  [['S2', 'P2'], ['B'], { MARR: '1951' }],
  [['B', 'SB'], ['C'], { MARR: '1980' }],
  [['SF'], ['S1', 'S1B']],
  [['D', 'A'], [], { MARR: '1982', DIV: '1990' }],
  [['S1BH', 'S1B'], [], { MARR: '1955' }],
]);
const title = (a, b) => findRelationship(project, `@${a}@`, `@${b}@`)?.title;

test('blood relations are named from the first person', () => {
  const expected = {
    'A P1': 'père', 'A GM': 'grand-mère', 'GP A': 'petite-fille', 'C GP': 'arrière-grand-père', 'P1 P2': 'sœur', 'P1 H': 'demi-frère',
    'A P2': 'tante', 'P2 A': 'nièce', 'A B': 'cousin germain', 'B A': 'cousine germaine', 'P1 C': 'petite-nièce', 'C P1': 'grand-oncle',
    'A C': 'fille d’un cousin germain', 'C A': 'cousine germaine du père', 'A U': 'frère ou sœur',
  };
  for (const [pair, name] of Object.entries(expected)) assert.equal(title(...pair.split(' ')), name, pair);
});

test('relations by marriage use their usual name', () => {
  const expected = {
    'P1 S1': 'épouse', 'A D': 'ex-époux', 'P1 S2': 'beau-frère', 'P1 SF': 'beau-père', 'SF P1': 'gendre',
    'P2 SB': 'belle-fille', 'A S2': 'oncle par alliance', 'P1 S1BH': 'époux de la sœur de l’épouse', 'A SB': 'épouse du cousin germain',
  };
  for (const [pair, name] of Object.entries(expected)) assert.equal(title(...pair.split(' ')), name, pair);
});

test('the sentence reads naturally and unrelated people have none', () => {
  assert.equal(findRelationship(project, '@A@', '@B@').sentence, 'Jules Noir est le cousin germain d’Élise Roy.');
  assert.equal(findRelationship(project, '@A@', '@Z@'), null);
  assert.equal(findRelationship(project, '@A@', '@A@').type, 'same');
});

test('common ancestors are grouped by couple, without repeating the ancestors above them', () => {
  const [link, ...rest] = bloodLinks(project, '@A@', '@C@');
  assert.deepEqual([link.ancestors, link.up, link.down, rest.length], [['@GP@', '@GM@'], 2, 3, 0]);
  assert.deepEqual([link.sideA, link.sideB], [['@P1@', '@A@'], ['@P2@', '@B@', '@C@']]);
});

test('cousins who married keep both links', () => {
  const cousins = tree({ G: ['G /R/', 'M'], P: ['P /R/', 'M'], Q: ['Q /R/', 'M'], A: ['A /R/', 'M'], B: ['B /R/', 'F'], K: ['K /R/', 'M'] },
    [[['G'], ['P', 'Q']], [['P'], ['A']], [['Q'], ['B']], [['A', 'B'], ['K'], { MARR: '1900' }]]);
  const result = findRelationship(cousins, '@A@', '@B@');
  assert.equal(result.title, 'cousine germaine');
  assert.equal(result.others[0].title, 'épouse');
  assert.equal(findRelationship(cousins, '@K@', '@G@').title, 'arrière-grand-père');
});

test('siblings without recorded parents are still siblings', () => {
  assert.equal(findRelationship(tree({ A: ['A /R/', 'M'], B: ['B /R/', 'F'] }, [[[], ['A', 'B']]]), '@A@', '@B@').title, 'sœur');
});

test('distant cousins are counted by generation, with what it takes to check it', () => {
  // Two lines of six generations below one couple: A1 and B1 are siblings.
  const people = { G: ['Guy /Roy/', 'M'], H: ['Eve /Roy/', 'F'] };
  const families = [[['G', 'H'], ['A1', 'B1']]];
  for (let depth = 1; depth <= 6; depth++) {
    for (const [side, sex] of [['A', 'M'], ['B', 'F']]) {
      people[`${side}${depth}`] = [`${side === 'A' ? 'Paul' : 'Lise'}${depth} /Roy/`, sex];
      if (depth > 1) families.push([[`${side}${depth - 1}`], [`${side}${depth}`]]);
    }
  }
  const lines = tree(people, families);
  const between = (up, down) => findRelationship(lines, `@A${up}@`, `@B${down}@`);
  assert.deepEqual([2, 3, 4, 5, 6].map(depth => between(depth, depth).title), [
    'cousine germaine', 'cousine issue de germain', 'cousine au 3e degré', 'cousine au 4e degré', 'cousine au 5e degré',
  ]);
  assert.equal(between(4, 5).title, 'fille d’une cousine au 3e degré');
  assert.equal(between(5, 4).title, 'cousine au 3e degré du père');
  assert.deepEqual(between(4, 4).details, [
    'On dit aussi « cousine issue d’issus de germains ».',
    'Lise1 Roy (arrière-grand-mère de Lise4 Roy) et Paul1 Roy (arrière-grand-père de Paul4 Roy) : frère et sœur.',
    '4 générations d’un côté, 4 de l’autre : 8e degré de parenté en droit civil.',
  ]);
  assert.deepEqual(between(1, 1).details, ['1 génération d’un côté, 1 de l’autre : 2e degré de parenté en droit civil.']);
  assert.equal(between(1, 3).details.length, 1);
});
