import test from 'node:test';
import assert from 'node:assert/strict';
import { matchRanges, searchPeople } from '../src/person-search.js';

const people = [
  { name: 'Marie Danielle Roux', aliases: 'Marie Danielle Roux' },
  { name: 'Daniel Pariat', aliases: 'Daniel Pariat' },
  { name: 'Hélène Daniel', aliases: 'Hélène Daniel' },
  { name: 'Jeanne Martin', aliases: 'Jeanne Martin Jeanne Dupont Dupont' },
];

test('search ignores accents and needs every term', () => {
  assert.deepEqual(searchPeople(people, 'helene').matches.map(p => p.name), ['Hélène Daniel']);
  assert.deepEqual(searchPeople(people, 'dan par').matches.map(p => p.name), ['Daniel Pariat']);
  assert.equal(searchPeople(people, '   ').total, 0);
});

test('search ranks word starts before other names', () => {
  const { matches, total } = searchPeople(people, 'dani', 2);
  assert.equal(total, 3);
  assert.deepEqual(matches.map(p => p.name), ['Daniel Pariat', 'Hélène Daniel']);
  assert.deepEqual(searchPeople(people, 'dupont').matches.map(p => p.name), ['Jeanne Martin']);
});

test('match ranges follow the displayed name', () => {
  assert.deepEqual(matchRanges('Hélène Daniel', 'hele dan'), [[0, 4], [7, 10]]);
  assert.deepEqual(matchRanges('Anna', 'an nn'), [[0, 3]]);
  assert.deepEqual(matchRanges('Jeanne Martin', 'dupont'), []);
});
