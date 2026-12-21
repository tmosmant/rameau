import assert from 'node:assert/strict';
import test from 'node:test';
import { parseGedcom } from '../src/gedcom.js';
import { cardWidth, layoutTree } from '../src/tree.js';

const height = 80;
const person = (id, fields = '') => `0 @${id}@ INDI\n1 NAME ${id} /Exemple/\n${fields}`;
const family = (id, parent, partner, children) => [
  `0 @${id}@ FAM`, `1 HUSB @${parent}@`, `1 WIFE @${partner}@`, ...children.map(id => `1 CHIL @${id}@`),
].join('\n');

test('each cousin connects to their own parents and each partnership has its own junction', () => {
  const data = parseGedcom([
    person('Cousine'), person('Moi'), person('Oncle', '1 FAMS @Parents@'),
    person('Mère'), person('Tante'), person('Père'), person('Grandmère'), person('Grandpère'),
    family('Grandsparents', 'Grandpère', 'Grandmère', ['Père', 'Oncle']),
    family('Parents', 'Père', 'Mère', ['Moi']),
    family('Autrebranche', 'Oncle', 'Tante', ['Cousine']),
  ].join('\n'));
  assert.deepEqual([...data.families.get('@Parents@').parents], ['@Père@', '@Mère@']);
  const layout = layoutTree(data, height);
  const component = layout.components[0];
  const touches = (point, card, edge) => point.y === card.y + edge && point.x >= card.x && point.x <= card.x + cardWidth;
  for (const [familyId, parents, child] of [
    ['@Parents@', ['@Père@', '@Mère@'], '@Moi@'],
    ['@Autrebranche@', ['@Oncle@', '@Tante@'], '@Cousine@'],
  ]) {
    const points = component.segments.filter(segment => segment.familyId === familyId)
      .flatMap(segment => [segment.a, segment.b]);
    const childCard = layout.positions.get(child);
    assert.ok(points.some(point => touches(point, childCard, 0)));
    for (const id of parents) {
      const parent = layout.positions.get(id);
      assert.ok(parent.y < childCard.y);
      assert.ok(points.some(point => touches(point, parent, height)));
    }
    const siblingBranch = layout.positions.get(child === '@Moi@' ? '@Cousine@' : '@Moi@');
    assert.ok(points.every(point => !touches(point, siblingBranch, 0)));
    assert.equal(component.nodes.filter(node => node.familyId === familyId).length, 1);
  }
  assert.equal(layout.positions.get('@Moi@').y, layout.positions.get('@Cousine@').y);
});

test('overlapping family branches use separate horizontal tracks', () => {
  const data = parseGedcom([
    ...['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'].map(id => person(id)),
    family('Première', 'A', 'B', ['C', 'D', 'E']),
    family('Seconde', 'A', 'F', ['G', 'H']),
    family('Troisième', 'C', 'G', []),
  ].join('\n'));
  const [component] = layoutTree(data, height).components;
  const lines = component.segments.filter(({ a, b }) => a.y === b.y && a.x < b.x);
  for (const [index, lhs] of lines.entries()) {
    for (const rhs of lines.slice(index + 1)) {
      if (lhs.familyId === rhs.familyId || lhs.a.y !== rhs.a.y) continue;
      assert.ok(lhs.b.x < rhs.a.x || rhs.b.x < lhs.a.x);
    }
  }
});

test('a descendant stays below both parents when the same branch is reached via a shorter route', () => {
  const data = parseGedcom([
    ...['A', 'B', 'C', 'D', 'E', 'F', 'G'].map(id => person(id)),
    family('Ancêtres', 'A', 'B', ['C', 'D']),
    family('GénérationSuivante', 'C', 'F', ['E']),
    family('Parents', 'D', 'E', ['G']),
  ].join('\n'));
  const { positions } = layoutTree(data, height);
  assert.ok(positions.get('@G@').y > positions.get('@E@').y);
  assert.ok(positions.get('@G@').y > positions.get('@D@').y);
});

test('a family never has the colour of a family that shares someone with it', () => {
  const data = parseGedcom([
    ...['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'].map(id => person(id)),
    family('F1', 'A', 'B', ['C', 'D']), family('F2', 'C', 'E', ['F']), family('F3', 'D', 'G', []), family('F4', 'F', 'H', []),
  ].join('\n'));
  const lines = new Map(layoutTree(data, height).components[0].segments.map(({ familyId, line }) => [familyId, line]));
  assert.equal(lines.size, 4);
  for (const one of data.families.values()) {
    const members = new Set([...one.parents, ...one.children]);
    for (const other of data.families.values()) {
      if (one !== other && [...other.parents, ...other.children].some(id => members.has(id))) assert.notEqual(lines.get(one.id), lines.get(other.id));
    }
  }
});
