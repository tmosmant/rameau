/**
 * Gathers points that would touch each other. points: [{ x, ... }] in pixels, any order.
 * Returns [{ x, points }] from left to right, at least `gap` pixels apart.
 */
export function gatherPoints(points, gap) {
  const groups = [];
  for (const point of [...points].sort((a, b) => a.x - b.x)) {
    let group = { x: point.x, points: [point] };
    // A group moves to its middle, which can bring it against the one before.
    while (groups.length && group.x - groups.at(-1).x < gap) {
      const all = [...groups.pop().points, ...group.points];
      group = { x: all.reduce((sum, item) => sum + item.x, 0) / all.length, points: all };
    }
    groups.push(group);
  }
  return groups;
}
