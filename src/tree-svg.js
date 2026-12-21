import { lifeYears } from './ancestor-chart.js';
import { formatNumber } from './sosa.js';
import { clip, textWidth, wrap, xml } from './svg-text.js';
import { cardWidth } from './tree.js';

const tones = { M: ['#e6eee2', '#7f9f7c'], F: ['#f6e9e3', '#bb8270'] };
export const printCardHeight = 62;

/**
 * The part of a tree layout inside an area, drawn as SVG for paper. Returns '' when nothing is there,
 * so that blank sheets can be left out.
 */
export function treeSvg(layout, project, sosa, area) {
  const right = area.x + area.width, bottom = area.y + area.height;
  const inside = (x1, y1, x2, y2) => x2 >= area.x && x1 <= right && y2 >= area.y && y1 <= bottom;
  const vertical = [], horizontal = [], nodes = [], cards = [];
  for (const component of layout.components) {
    for (const { a, b, color } of component.segments) {
      if (a.x === b.x && a.y === b.y || !inside(Math.min(a.x, b.x), Math.min(a.y, b.y), Math.max(a.x, b.x), Math.max(a.y, b.y))) continue;
      const line = `M${a.x} ${a.y}L${b.x} ${b.y}`;
      if (a.y === b.y) horizontal.push([line, color]);
      else vertical.push([line, color]);
    }
    for (const { point, color } of component.nodes) {
      if (inside(point.x, point.y, point.x, point.y)) nodes.push(`<circle cx="${point.x}" cy="${point.y}" r="3.2" fill="${color}"/>`);
    }
  }
  for (const [id, { x, y }] of layout.positions) {
    if (!inside(x, y, x + cardWidth, y + printCardHeight)) continue;
    const person = project.people.get(id);
    const [fill, stroke] = tones[person.sex] ?? ['#efece1', '#a79c84'];
    const number = sosa.get(id) ? formatNumber(sosa.get(id)[0]) : '';
    const lines = wrap(person.name, cardWidth - 20, 13, 2);
    const detail = clip([lifeYears(person), person.place.split(',')[0]].filter(Boolean).join(' · '), cardWidth - 24 - (number ? textWidth(number, 10) : 0), 11);
    cards.push(`<g transform="translate(${x} ${y})"><rect width="${cardWidth}" height="${printCardHeight}" rx="8" fill="${fill}" stroke="${stroke}"/>
      ${lines.map((line, index) => `<text x="10" y="${(lines.length > 1 ? 18 : 25) + index * 15}" font-size="13" font-weight="700" fill="#243128">${xml(line)}</text>`).join('')}
      <text x="10" y="${lines.length > 1 ? 51 : 43}" font-size="11" fill="#59635a">${xml(detail)}</text>
      ${number ? `<text x="${cardWidth - 8}" y="54" font-size="10" font-weight="700" text-anchor="end" fill="#2f523e">${number}</text>` : ''}</g>`);
  }
  if (!cards.length && !vertical.length && !horizontal.length) return '';
  const paths = (list, width) => list.map(([line, color]) => `<path d="${line}" stroke="${color}" stroke-width="${width}"/>`).join('');
  // White under the horizontal lines leaves a gap at crossings, as on screen.
  return `<g fill="none">${paths(vertical, 1.6)}${paths(horizontal.map(([line]) => [line, '#fff']), 6)}${paths(horizontal, 1.6)}</g>${nodes.join('')}${cards.join('')}`;
}
