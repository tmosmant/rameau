import assert from 'node:assert/strict';
import test from 'node:test';
import { christmasSeason } from '../src/christmas.js';

test('Christmas lasts from 1 December to 6 January, every year', () => {
  const during = (...date) => christmasSeason(new Date(...date));
  assert.equal(during(2026, 10, 30, 23, 59), false);
  assert.equal(during(2026, 11, 1), true);
  assert.equal(during(2026, 11, 24), true);
  assert.equal(during(2027, 0, 6, 23, 59), true);
  assert.equal(during(2027, 0, 7), false);
  assert.equal(during(2027, 11, 24), true);
});
