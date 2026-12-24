import assert from 'node:assert/strict';
import test from 'node:test';
import { changesBy, changesByDay, shareText } from '../src/admin-view.js';

const hour = 60 * 60 * 1000;
const at = (month, day, hours) => new Date(2026, month, day, hours).getTime();
const item = (time, changes, author = 'a', action = 'edit') => ({ hour: Math.floor(time / hour), changes, author, action });

test('changes are counted by day where the reader is, empty days included', () => {
  const activity = [item(at(9, 24, 0), 2), item(at(9, 24, 23), 3), item(at(9, 26, 1), 4), item(at(8, 1, 1), 9)];
  // The clocks change on 25 October in France.
  const days = changesByDay(activity, at(9, 26, 12), 4);
  assert.deepEqual(days.map(({ count }) => count), [0, 5, 0, 4]);
  assert.deepEqual(days.map(day => new Date(day.at).getDate()), [23, 24, 25, 26]);
});

test('changes are totalled by author or action, largest first', () => {
  const activity = [item(at(9, 24, 0), 2), item(at(9, 24, 1), 3, 'b', 'merge'), item(at(9, 1, 1), 9)];
  assert.deepEqual(changesBy(activity, 'author', at(9, 20, 0)), [['b', 3], ['a', 2]]);
  assert.deepEqual(changesBy(activity, 'action', at(9, 20, 0)), [['merge', 3], ['edit', 2]]);
});

test('a small share of a quota is not shown as nothing', () => {
  const text = (used, limit) => shareText(used, limit).replace(/\s/g, ' ');
  assert.equal(text(0, 100), '0 %');
  assert.equal(text(1, 1e6), '< 0,1 %');
  assert.equal(text(38_223, 5e6), '0,8 %');
  assert.equal(text(8_456, 1e4), '85 %');
});
