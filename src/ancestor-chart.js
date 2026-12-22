import { t } from './i18n.js';
import { ancestorSlots, formatNumber } from './sosa.js';
import { clip, firstWords, shortName, textWidth, xml } from './svg-text.js';

// The ancestors of one person as a drawing, either a tree read from left to right or a fan.
// Each of the four grandparents gives its colour to a whole branch.

// The colour of paper, which a dark screen replaces (see theme.css).
const tint = (name, color) => `var(--chart-${name}, ${color})`;
const branchColors = ['#e3ecee', '#e9ece8', '#f1ede1', '#f1e8e5'].map((color, index) => tint(index, color));
const branchLines = ['#7f9ba2', '#93a08f', '#b0a076', '#b3938a'];
const rootColor = '#24545f';
const ink = tint('ink', '#1f2628');
const quiet = tint('quiet', '#5a6568');

/** 0 to 3 from the third generation, null for the root and parents. */
function branchOf(number) {
  let top = number;
  while (top > 7) top = Math.floor(top / 2);
  return top >= 4 ? top - 4 : null;
}
const fillOf = number => number === 1 ? rootColor : number < 4 ? tint('parents', '#eef0f0') : branchColors[branchOf(number)];
const lineOf = number => number < 4 ? tint('parents-line', '#8f999b') : branchLines[branchOf(number)];

export const lifeYears = ({ birth, death }) => birth && death ? `${birth} – ${death}` : birth ? `° ${birth}` : death ? `† ${death}` : '';

const linkAttributes = person => `class="chart-person" data-chart-person="${xml(person.id)}" tabindex="0" role="button" aria-label="${xml(t`Ouvrir la fiche de ${person.name}`)}"`;

const box = { width: 178, height: 42, gapX: 26, gapY: 8 };

/** Left to right: the root, then one column for each generation. An ancestor met again is not unfolded twice. */
export function ancestorTree(project, rootId, generations) {
  const slots = new Map(ancestorSlots(project, rootId, generations).map(slot => [slot.number, slot]));
  // Below a repeated ancestor, everyone has already been drawn.
  const drawn = [];
  let bottom = 0;
  function place(number) {
    const slot = slots.get(number);
    if (!slot) return null;
    const parents = slot.first ? [] : [place(number * 2), place(number * 2 + 1)].filter(Boolean);
    const x = (slot.generation - 1) * (box.width + box.gapX);
    let y;
    if (parents.length) y = (parents[0].y + parents.at(-1).y) / 2;
    else {
      y = bottom;
      bottom += box.height + box.gapY;
    }
    const item = { ...slot, x, y, parents };
    drawn.push(item);
    return item;
  }
  place(1);
  const shownGenerations = Math.max(...drawn.map(item => item.generation));
  const width = shownGenerations * (box.width + box.gapX) - box.gapX;
  const height = Math.max(bottom - box.gapY, box.height);
  const middle = box.height / 2;
  const links = drawn.flatMap(item => item.parents.map(parent => {
    const from = item.x + box.width;
    const bend = from + box.gapX / 2;
    return `<path d="M${from} ${item.y + middle}H${bend}V${parent.y + middle}H${parent.x}" fill="none" stroke="${lineOf(parent.number)}" stroke-width="1.6"/>`;
  }));
  const boxes = drawn.map(({ number, id, first, x, y }) => {
    const person = project.people.get(id);
    const root = number === 1;
    const label = formatNumber(number);
    const badge = textWidth(label, 9.5) + 8;
    const years = lifeYears(person);
    const detail = first ? t`Déjà au nº ${formatNumber(first)}` : [years, person.place.split(',')[0]].filter(Boolean).join(' · ');
    return `<g ${linkAttributes(person)} transform="translate(${x} ${y})"><title>${xml([person.name, years, person.place].filter(Boolean).join(' · '))}</title>
      <rect width="${box.width}" height="${box.height}" rx="7" fill="${fillOf(number)}" stroke="${root ? rootColor : lineOf(number)}"${first ? ' stroke-dasharray="4 3"' : ''}/>
      <text x="10" y="17.5" font-size="12" font-weight="700" fill="${root ? '#fff' : ink}">${xml(shortName(person, box.width - badge - 16, 12.4))}</text>
      <text x="${box.width - 8}" y="17" font-size="9.5" font-weight="700" text-anchor="end" fill="${root ? '#dde9ec' : quiet}">${label}</text>
      <text x="10" y="33" font-size="10.5" fill="${root ? '#dde9ec' : quiet}">${xml(clip(detail, box.width - 18, 10.5))}</text></g>`;
  });
  const positions = new Map();
  for (const { id, x, y, number } of [...drawn].sort((a, b) => a.number - b.number)) {
    if (!positions.has(id)) positions.set(id, { x, y, width: box.width, height: box.height, number });
  }
  return { width, height, svg: [...links, ...boxes].join(''), positions, generations: shownGenerations, count: positions.size };
}

const spread = 200;
export const fanLimit = 8;
// Rings where the name follows the arc, then rings where it runs along the radius.
const rings = [58, 62, 62, 62, 112, 112, 112, 104];

const polar = (radius, degrees) => {
  const angle = (degrees - 90) * Math.PI / 180;
  return [radius * Math.cos(angle), radius * Math.sin(angle)].map(value => Math.round(value * 100) / 100);
};

/** A fan with the root at the bottom; paternal side on the left. `key` keeps ids apart when two fans share a page. */
export function ancestorFan(project, rootId, generations, key = 'arc') {
  const slots = ancestorSlots(project, rootId, Math.min(generations, fanLimit));
  const known = new Set(slots.map(slot => slot.number));
  const shownGenerations = Math.max(1, ...slots.map(slot => slot.generation));
  const edges = [0];
  for (const ring of rings.slice(0, shownGenerations)) edges.push(edges.at(-1) + ring);
  const radius = edges.at(-1);
  const drop = Math.max(edges[1], radius * Math.sin((spread / 2 - 90) * Math.PI / 180));
  const width = 2 * radius + 8;
  const height = radius + drop + 8;
  const positions = new Map();
  const parts = [];
  const sector = (number, generation) => {
    const size = spread / 2 ** (generation - 1);
    const from = -spread / 2 + (number - 2 ** (generation - 1)) * size;
    return { from, to: from + size, size, inner: edges[generation - 1], outer: edges[generation] };
  };
  const outline = ({ from, to, inner, outer }) => {
    const [x1, y1] = polar(outer, from), [x2, y2] = polar(outer, to), [x3, y3] = polar(inner, to), [x4, y4] = polar(inner, from);
    const large = to - from > 180 ? 1 : 0;
    return `M${x1} ${y1}A${outer} ${outer} 0 ${large} 1 ${x2} ${y2}L${x3} ${y3}A${inner} ${inner} 0 ${large} 0 ${x4} ${y4}Z`;
  };
  for (const { number, generation } of slots) {
    if (generation >= shownGenerations) continue;
    for (const parent of [number * 2, number * 2 + 1]) {
      if (!known.has(parent)) parts.push(`<path d="${outline(sector(parent, generation + 1))}" fill="${tint('empty', '#fbfbfb')}" stroke="${tint('empty-line', '#e3e6e6')}" stroke-width=".8"/>`);
    }
  }
  for (const { number, id, generation } of slots) {
    const person = project.people.get(id);
    const years = lifeYears(person);
    const title = `<title>${xml([`${formatNumber(number)}. ${person.name}`, years, person.place].filter(Boolean).join(' · '))}</title>`;
    if (generation === 1) {
      const lines = [firstWords(person.given || person.name, 98, 12.5), person.given ? clip(person.surname, 98, 12.5) : ''].filter(Boolean);
      const top = -(lines.length * 14) / 2 + 5;
      parts.push(`<g ${linkAttributes(person)}>${title}<circle r="${edges[1]}" fill="${rootColor}"/>
        ${lines.map((line, index) => `<text y="${top + index * 14}" text-anchor="middle" font-size="12.5" font-weight="700" fill="#fff">${xml(line)}</text>`).join('')}
        <text y="${top + lines.length * 14}" text-anchor="middle" font-size="10" fill="#dde9ec">${xml(years)}</text></g>`);
      positions.set(id, { x: radius + 4 - edges[1], y: radius + 4 - edges[1], width: 2 * edges[1], height: 2 * edges[1], number });
      continue;
    }
    const area = sector(number, generation);
    const middle = (area.from + area.to) / 2;
    const center = (area.inner + area.outer) / 2;
    let text;
    if (generation <= 4) {
      const room = center * area.size * Math.PI / 180 - 12;
      const size = generation === 4 ? 10.5 : 12;
      const lines = [firstWords(person.given || person.name, room, size), person.given ? clip(person.surname, room, size) : '',
        clip([formatNumber(number), years].filter(Boolean).join(' · '), room, size - 1.8)];
      text = lines.map((line, index) => {
        if (!line) return '';
        const at = center + (1 - index) * 14.5 - 4;
        const [x1, y1] = polar(at, area.from), [x2, y2] = polar(at, area.to);
        const path = `${key}-${number}-${index}`;
        return `<path id="${path}" d="M${x1} ${y1}A${at} ${at} 0 0 1 ${x2} ${y2}" fill="none"/><text font-size="${index === 2 ? size - 1.8 : size}" ${index === 2 ? `fill="${quiet}"` : `font-weight="700" fill="${ink}"`} text-anchor="middle"><textPath href="#${path}" startOffset="50%">${xml(line)}</textPath></text>`;
      }).join('');
    } else {
      const band = center * area.size * Math.PI / 180;
      const size = Math.min(10.5, band * (band > 22 ? 0.42 : 0.72));
      const room = area.outer - area.inner - 10;
      const flipped = middle < 0;
      const name = shortName(person, room, size);
      const lines = band > 22 ? [name, clip([formatNumber(number), years].filter(Boolean).join(' · '), room, size - 1)] : [name];
      const [x, y] = polar(center, middle);
      text = `<g transform="translate(${x} ${y}) rotate(${(middle + (flipped ? 90 : -90)).toFixed(2)})">${lines.map((line, index) =>
        `<text y="${((index - (lines.length - 1) / 2) * size * 1.15 + size * 0.35).toFixed(1)}" text-anchor="middle" font-size="${(index ? size - 1 : size).toFixed(1)}" ${index ? `fill="${quiet}"` : `font-weight="600" fill="${ink}"`}>${xml(line)}</text>`).join('')}</g>`;
    }
    parts.push(`<g ${linkAttributes(person)}>${title}<path d="${outline(area)}" fill="${fillOf(number)}" stroke="${tint('gap', '#fff')}" stroke-width="1.4"/>${text}</g>`);
    if (!positions.has(id)) {
      const [x, y] = polar(center, middle);
      positions.set(id, { x: x + radius + 4 - 40, y: y + radius + 4 - 20, width: 80, height: 40, number });
    }
  }
  return {
    width, height, svg: `<g transform="translate(${radius + 4} ${radius + 4})">${parts.join('')}</g>`,
    positions, generations: shownGenerations, count: positions.size,
  };
}
