// Finds where the two pages of an open book meet, so that each one is read at its full size.

/** A picture this wide may show two pages side by side. */
export const isWide = (width, height) => width > height * 1.12;

const median = values => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)] ?? 0;

/**
 * Looks for a band without writing near the middle. grey: brightness of each pixel, row by row.
 * Returns its position between 0 and 1, or null when lines of text cross the middle.
 */
export function findGutter(grey, width, height) {
  // Writing changes the brightness from one row to the next; the shadow of the fold does not.
  const [top, bottom, step] = [Math.round(height * 0.06), Math.round(height * 0.94), 2];
  const raw = new Float32Array(width);
  for (let y = top; y < bottom - step; y++) {
    for (let x = 0; x < width; x++) raw[x] += Math.abs(grey[(y + step) * width + x] - grey[y * width + x]);
  }
  const reach = Math.max(1, Math.round(width * 0.003));
  const ink = raw.map((_, x) => {
    const near = raw.subarray(Math.max(0, x - reach), x + reach + 1);
    return near.reduce((sum, value) => sum + value, 0) / near.length;
  });
  const part = (from, to) => ink.slice(Math.round(width * from), Math.round(width * to));
  const written = Math.min(median(part(0.12, 0.4)), median(part(0.6, 0.88)));
  const blank = Math.min(...part(0.02, 0.98));
  // Too little contrast between paper and writing to be sure of anything.
  if (written < blank * 1.35 || (written - blank) / (bottom - top) < 0.4) return null;
  const limit = blank + (written - blank) * 0.35;
  const [from, to] = [Math.round(width * 0.36), Math.round(width * 0.64)];
  let best = null;
  for (let x = from; x < to; x++) {
    const start = x;
    while (x < to && ink[x] < limit) x++;
    if (x - start < width * 0.012) continue;
    const middle = (start + x) / 2;
    // The widest band wins; between two alike, the one nearer to the middle.
    const weight = (x - start) / width - Math.abs(middle / width - 0.5) * 0.2;
    if (!best || weight > best.weight) best = { middle, weight };
  }
  return best && best.middle / width;
}
