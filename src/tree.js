export const cardWidth = 196;
const columnGap = 30;
const laneGap = 14;
/** The lines of the families on paper. The screen has its own, with the same numbers (--line-0… in theme.css). */
export const lineColors = ['#2f55e0', '#d8452b', '#0b8a6f', '#b27300', '#8a3fd1', '#cb2c80'];

function connectedComponents(people) {
  const visited = new Set();
  const components = [];
  for (const root of people.keys()) {
    if (visited.has(root)) continue;
    const ids = [root];
    const families = new Set();
    const ranks = new Map([[root, 0]]);
    visited.add(root);
    for (const id of ids) {
      for (const family of people.get(id).families) {
        if (families.has(family)) continue;
        families.add(family);
        const rank = ranks.get(id) - Number(!family.parents.has(id));
        for (const [members, level] of [[family.parents, rank], [family.children, rank + 1]]) {
          for (const member of members) {
            if (visited.has(member)) continue;
            visited.add(member);
            ranks.set(member, level);
            ids.push(member);
          }
        }
      }
    }
    components.push({ ids, ranks, families });
  }
  return components;
}

function orderGenerations({ ids, ranks, families }) {
  // A spouse's preferred row must never put a parent below their own child.
  const remaining = new Map(ids.map(id => [id, 0]));
  const outgoing = new Map(ids.map(id => [id, []]));
  for (const family of families) {
    for (const parent of family.parents) {
      outgoing.get(parent).push(family);
      for (const child of family.children) {
        if (parent !== child) remaining.set(child, remaining.get(child) + 1);
      }
    }
  }
  const ready = ids.filter(id => remaining.get(id) === 0);
  for (const parent of ready) {
    for (const family of outgoing.get(parent)) {
      for (const child of family.children) {
        if (child === parent) continue;
        ranks.set(child, Math.max(ranks.get(child), ranks.get(parent) + 1));
        const count = remaining.get(child) - 1;
        remaining.set(child, count);
        if (!count) ready.push(child);
      }
    }
  }
  const groups = new Map();
  for (const id of ids) {
    const rank = ranks.get(id);
    if (!groups.has(rank)) groups.set(rank, []);
    groups.get(rank).push(id);
  }
  return [...groups].sort(([a], [b]) => a - b).map(([, row]) => row);
}

function orderRow(row, people, positions) {
  const members = new Set(row);
  const visited = new Set();
  const groups = [];
  for (const first of row) {
    if (visited.has(first)) continue;
    visited.add(first);
    const partners = [first];
    const ancestors = new Set();
    for (const id of partners) {
      for (const family of people.get(id).families) {
        if (family.children.has(id)) {
          for (const parent of family.parents) {
            if (positions.has(parent)) ancestors.add(parent);
          }
        }
        if (!family.parents.has(id)) continue;
        for (const partner of family.parents) {
          if (!members.has(partner) || visited.has(partner)) continue;
          visited.add(partner);
          partners.push(partner);
        }
      }
    }
    const center = ancestors.size
      ? [...ancestors].reduce((sum, id) => sum + positions.get(id).x, 0) / ancestors.size
      : null;
    groups.push({ partners, center });
  }
  const anchored = groups.filter(group => group.center !== null).sort((a, b) => a.center - b.center);
  let next = 0;
  return groups.flatMap(group => group.center === null ? group.partners : anchored[next++].partners);
}

function port(ports, position, bottom) {
  const point = { x: 0, y: 0 };
  ports.push(point);
  point.position = position;
  point.bottom = bottom;
  return point;
}

/** One line for each family: never the same as a family that shares someone with it, nor as the one before. */
function familyLines(families) {
  const lines = new Map();
  const linesOf = new Map();
  let previous = -1;
  for (const family of families) {
    const members = [...family.parents, ...family.children];
    const taken = new Set(members.flatMap(id => linesOf.get(id) ?? []));
    const choices = lineColors.map((_, step) => (previous + 1 + step) % lineColors.length);
    const line = choices.find(choice => choice !== previous && !taken.has(choice)) ?? choices[0];
    lines.set(family.id, line);
    for (const id of members) linesOf.set(id, [...linesOf.get(id) ?? [], line]);
    previous = line;
  }
  return lines;
}

function layoutComponent(component, people, cardHeight) {
  const positions = new Map();
  const rows = orderGenerations(component);
  const rowWidth = row => row.length * (cardWidth + columnGap) - columnGap;
  const contentWidth = rows.reduce((max, row) => Math.max(max, rowWidth(row)), 0);
  rows.forEach((row, rank) => {
    orderRow(row, people, positions).forEach((id, index) => {
      positions.set(id, {
        x: (contentWidth - rowWidth(row)) / 2 + index * (cardWidth + columnGap),
        y: 0, rank, top: [], bottom: [],
      });
    });
  });
  const plans = [];
  for (const family of component.families) {
    const parents = [...family.parents].map(id => positions.get(id));
    if (!parents.length) continue;
    const children = [...family.children].filter(id => !family.parents.has(id)).map(id => positions.get(id));
    if (parents.length === 1 && !children.length) continue;
    plans.push({
      familyId: family.id,
      parents: parents.map(position => port(position.bottom, position, true)),
      children: children.map(position => port(position.top, position, false)),
    });
  }
  for (const position of positions.values()) {
    for (const ports of [position.top, position.bottom]) {
      ports.forEach((point, index) => {
        point.x = position.x + cardWidth / 2 + (index - (ports.length - 1) / 2) * Math.min(20, 148 / ports.length);
      });
    }
  }

  const gaps = Array.from({ length: rows.length + 1 }, () => [[], []]);
  let railX = contentWidth;
  const segments = [];
  const nodes = [];
  const lines = familyLines(component.families);
  const gapBus = (rank, stage, sources, x, familyId, withNode = false) => {
    const line = lines.get(familyId);
    const hub = { x, y: 0 };
    const taps = sources.map(source => ({ x: source.x, y: 0 }));
    let left = x;
    let right = x;
    for (const tap of taps) {
      left = Math.min(left, tap.x);
      right = Math.max(right, tap.x);
    }
    gaps[rank + 1][stage].push({ hub, taps, left, right, line, familyId });
    sources.forEach((source, i) => segments.push({ a: source, b: taps[i], line, familyId }));
    if (withNode) nodes.push({ point: hub, line, familyId });
    return hub;
  };
  const groupByRank = ports => {
    const groups = new Map();
    for (const point of ports) {
      const rank = point.position.rank;
      if (!groups.has(rank)) groups.set(rank, []);
      groups.get(rank).push(point);
    }
    return groups;
  };

  for (const { familyId, parents, children } of plans) {
    const parentGroups = groupByRank(parents);
    const rank = parents.reduce((deepest, point) => Math.max(deepest, point.position.rank), 0);
    const commonParents = parentGroups.get(rank);
    let source;
    if (parents.length === 1) {
      source = parents[0];
    } else {
      const xs = commonParents.map(point => point.x);
      const x = xs.reduce((sum, value) => sum + value, 0) / xs.length;
      const remote = [...parentGroups].filter(([parentRank]) => parentRank !== rank);
      if (remote.length) {
        railX += laneGap;
        const rail = { x: railX, y: 0 };
        source = gapBus(rank, 0, [...commonParents, rail], x, familyId, true);
        rail.anchor = source;
        for (const [parentRank, members] of remote) {
          const endpoint = gapBus(parentRank, 0, members, railX, familyId);
          segments.push({ a: endpoint, b: rail, line: lines.get(familyId), familyId });
        }
      } else {
        source = gapBus(rank, 0, commonParents, x, familyId, true);
      }
    }
    let longRoute;
    for (const [childRank, members] of groupByRank(children)) {
      if (childRank === rank + 1) {
        const hub = gapBus(rank, 1, members, source.x, familyId);
        segments.push({ a: source, b: hub, line: lines.get(familyId), familyId });
      } else {
        if (!longRoute) {
          railX += laneGap;
          longRoute = gapBus(rank, 1, [source], railX, familyId);
        }
        const hub = gapBus(childRank - 1, 1, members, longRoute.x, familyId);
        segments.push({ a: longRoute, b: hub, line: lines.get(familyId), familyId });
      }
    }
  }

  let y = 0;
  const rowY = [];
  gaps.forEach((stages, index) => {
    const start = y;
    const hasTracks = stages.some(stage => stage.length);
    if (hasTracks) y += 15;
    for (const stage of stages) {
      const lanes = [];
      stage.sort((a, b) => a.left - b.left);
      for (const bus of stage) {
        const { hub, taps, left, right, line, familyId } = bus;
        let lane = lanes.findIndex(end => end + 10 < left);
        if (lane < 0) lane = lanes.length;
        lanes[lane] = right;
        hub.y = y + lane * laneGap;
        for (const tap of taps) tap.y = hub.y;
        if (left !== right) {
          segments.push({ a: { x: left, y: hub.y }, b: { x: right, y: hub.y }, line, familyId });
        }
      }
      y += lanes.length * laneGap;
    }
    if (index > 0 && index < rows.length) y = Math.max(y + 12, start + 78);
    if (index < rows.length) {
      rowY.push(y);
      y += cardHeight;
    }
  });
  for (const position of positions.values()) {
    position.y = rowY[position.rank];
    for (const point of [...position.top, ...position.bottom]) {
      point.y = position.y + (point.bottom ? cardHeight : 0);
    }
  }
  for (const segment of segments) {
    for (const point of [segment.a, segment.b]) {
      if (point.anchor) point.y = point.anchor.y;
    }
  }
  return { positions, segments, nodes, width: railX, height: y, generations: rows.length };
}

export function layoutTree({ people }, cardHeight) {
  const components = connectedComponents(people).map(component => layoutComponent(component, people, cardHeight));
  const area = components.reduce((sum, part) => sum + (part.width + 76) * (part.height + 70), 0);
  const maxWidth = components.reduce((max, part) => Math.max(max, part.width), 0);
  const shelfWidth = Math.max(maxWidth, Math.sqrt(area * 1.6));
  const positions = new Map();
  let width = 0, height = 0, x = 0, y = 0, shelfHeight = 0, generations = 0;
  for (const part of components) {
    if (x && x + part.width > shelfWidth) {
      y += shelfHeight + 70;
      x = shelfHeight = 0;
    }
    for (const [id, point] of part.positions) {
      positions.set(id, { x: point.x + x, y: point.y + y });
    }
    const shifted = new Set();
    for (const point of [...part.segments.flatMap(({ a, b }) => [a, b]), ...part.nodes.map(({ point }) => point)]) {
      if (shifted.has(point)) continue;
      shifted.add(point);
      point.x += x;
      point.y += y;
    }
    part.x = x;
    part.y = y;
    width = Math.max(width, x + part.width);
    height = Math.max(height, y + part.height);
    generations = Math.max(generations, part.generations);
    shelfHeight = Math.max(shelfHeight, part.height);
    x += part.width + 76;
  }
  return { positions, width, height, generations, components };
}

export const cardDetailZoom = 0.22;

/** colors: { lines, 'far-card', page }, those of the screen. */
export function paintTree(canvas, layout, view, activeFamilyIds, cardHeight, colors) {
  const ctx = canvas.getContext('2d');
  const ratio = window.devicePixelRatio || 1;
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  const width = canvas.width / ratio, height = canvas.height / ratio;
  ctx.clearRect(0, 0, width, height);
  ctx.translate(view.x, view.y);
  ctx.scale(view.zoom, view.zoom);
  const left = -view.x / view.zoom, right = (width - view.x) / view.zoom;
  const top = -view.y / view.zoom, bottom = (height - view.y) / view.zoom;
  const segments = [];
  const nodes = [];
  for (const component of layout.components) {
    if (component.x > right || component.x + component.width < left ||
        component.y > bottom || component.y + component.height < top) continue;
    for (const segment of component.segments) {
      const { a, b } = segment;
      if (Math.max(a.x, b.x) < left || Math.min(a.x, b.x) > right ||
          Math.max(a.y, b.y) < top || Math.min(a.y, b.y) > bottom) continue;
      segments.push(segment);
    }
    for (const node of component.nodes) {
      const { x, y } = node.point;
      if (x >= left && x <= right && y >= top && y <= bottom) nodes.push(node);
    }
  }
  const stroke = (a, b, color, width, cap = 'round') => {
    ctx.beginPath();
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.lineCap = cap;
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
  };
  const weight = familyId => activeFamilyIds.has(familyId) ? 5.5 : 3.5;
  const colorFor = ({ line, familyId }) => {
    const color = colors.lines[line];
    return activeFamilyIds.size && !activeFamilyIds.has(familyId) ? color + '64' : color;
  };
  const vertical = segments.filter(segment => segment.a.y !== segment.b.y);
  const horizontal = segments.filter(segment => segment.a.y === segment.b.y && segment.a.x !== segment.b.x);
  for (const segment of vertical) stroke(segment.a, segment.b, colorFor(segment), weight(segment.familyId));
  // Leave a gap under crossings so they read as independent lines.
  ctx.globalCompositeOperation = 'destination-out';
  for (const { a, b } of horizontal) stroke(a, b, '#000', 11, 'butt');
  ctx.globalCompositeOperation = 'source-over';
  for (const segment of horizontal) stroke(segment.a, segment.b, colorFor(segment), weight(segment.familyId));
  for (const segment of vertical) {
    const { a, b, familyId } = segment;
    const color = colorFor(segment);
    const length = Math.min(8, Math.abs(b.y - a.y) / 2);
    const delta = Math.sign(b.y - a.y) * length;
    stroke(a, { x: a.x, y: a.y + delta }, color, weight(familyId));
    stroke(b, { x: b.x, y: b.y - delta }, color, weight(familyId));
  }
  if (view.zoom < cardDetailZoom) {
    ctx.fillStyle = colors['far-card'];
    for (const { x, y } of layout.positions.values()) {
      if (x + cardWidth >= left && x <= right && y + cardHeight >= top && y <= bottom) {
        ctx.fillRect(x, y, cardWidth, cardHeight);
      }
    }
  }
  // A couple is a station on the line.
  for (const { point, line, familyId } of nodes) {
    ctx.fillStyle = colors.page;
    ctx.strokeStyle = colors.lines[line];
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(point.x, point.y, activeFamilyIds.has(familyId) ? 7 : 5.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }
}
