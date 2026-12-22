import assert from 'node:assert/strict';
import test from 'node:test';
import { cropOf, fitFrame, frameOf, resizeFrame, sideAt, zoomOf } from '../src/portrait-crop.js';

const size = { width: 1000, height: 600 };

test('without a crop, the frame is the middle of the picture', () => {
  assert.deepEqual(frameOf(size, null), { left: 200, top: 0, side: 600 });
});

test('crops of any shape, or partly outside, give a square inside the picture', () => {
  assert.deepEqual(frameOf(size, { left: 100, top: 100, width: 300, height: 200 }), { left: 150, top: 100, side: 200 });
  assert.deepEqual(frameOf(size, { left: 900, top: 0 }), { left: 900, top: 250, side: 100 });
  const outside = frameOf(size, { left: 5000, top: 5000, width: 10, height: 10 });
  assert.ok(outside.left + outside.side <= 1000 && outside.top + outside.side <= 600);
});

test('a frame survives being saved and read back', () => {
  const frame = { left: 12, top: 34, side: 210 };
  assert.deepEqual(frameOf(size, cropOf(frame)), frame);
});

test('moving stops at the edges', () => {
  assert.deepEqual(fitFrame(size, { left: -50, top: 900, side: 200 }), { left: 0, top: 400, side: 200 });
});

test('zooming keeps the point under the finger, within limits', () => {
  const frame = { left: 300, top: 100, side: 400 };
  const closer = resizeFrame(size, frame, 200, 0.25, 0.75);
  assert.equal(closer.left + closer.side * 0.25, frame.left + frame.side * 0.25);
  assert.equal(closer.top + closer.side * 0.75, frame.top + frame.side * 0.75);
  assert.equal(resizeFrame(size, frame, 1).side, 60);
  assert.equal(resizeFrame(size, frame, 9999).side, 600);
  assert.ok(Math.abs(sideAt(size, zoomOf(size, frame)) - 400) < 1e-9);
  // A picture smaller than the smallest frame is taken whole.
  assert.deepEqual(frameOf({ width: 40, height: 30 }, null), { left: 5, top: 0, side: 30 });
  assert.equal(zoomOf({ width: 40, height: 30 }, { side: 30 }), 0);
});
