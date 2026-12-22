import test from 'node:test';
import assert from 'node:assert/strict';
import { findGutter, isWide } from '../src/gutter.js';

// Draws lines of writing between two positions of the width, on paper with a little grain.
function sheet(columns, { fold = 0 } = {}) {
  const [width, height] = [600, 400];
  const grey = new Float32Array(width * height);
  let seed = 7;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const at = x / width;
      const written = y % 16 < 6 && columns.some(([from, to]) => at > from && at < to) && random() < 0.5;
      const shade = fold ? Math.max(0, 1 - Math.abs(at - fold) * 14) * 110 : 0;
      grey[y * width + x] = (written ? 70 : 220) - shade + random() * 6;
    }
  }
  return [grey, width, height];
}

test('the middle of an open book is found, with or without the shadow of its fold', () => {
  for (const fold of [0, 0.5]) {
    const at = findGutter(...sheet([[0.06, 0.46], [0.54, 0.94]], { fold }));
    assert.ok(Math.abs(at - 0.5) < 0.02, `${at}`);
  }
  assert.ok(Math.abs(findGutter(...sheet([[0.06, 0.4], [0.46, 0.94]])) - 0.43) < 0.02);
});

test('a page whose lines cross the middle stays whole', () => {
  assert.equal(findGutter(...sheet([[0.06, 0.94]])), null);
  assert.equal(findGutter(...sheet([[0.06, 0.2], [0.24, 0.94]], { fold: 0.5 })), null);
  assert.equal(findGutter(...sheet([])), null);
  assert.ok(isWide(1400, 1000) && !isWide(1000, 1400));
});
