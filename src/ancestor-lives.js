import { t } from './i18n.js';
import { lifeYears } from './ancestor-chart.js';
import { readDate } from './dates.js';
import { eventField } from './events.js';
import { presumedLiving } from './key-dates.js';
import { ancestorSlots, formatNumber, originFamily } from './sosa.js';
import { textWidth, xml } from './svg-text.js';

// The ancestors of one person along the years: one line for each life. The lines of two parents
// come together at their wedding, and the line of their child starts between them.

const yearWidth = 9;
const rowHeight = 58;
// From the line of a child to those of the parents, on either side.
const apart = 26;
const usualAge = 28;
const nameSize = 14;
const yearsSize = 13;

function weddingYear(family) {
  const nodes = family?.node.children.filter(node => node.tag === 'MARR') ?? [];
  return nodes.map(node => readDate(eventField(node, 'DATE'))?.year).find(Boolean) ?? null;
}

function lastYear(person, birth, now, child) {
  const death = Number(person.death);
  if (death) return { end: Math.max(death, birth), open: false };
  if (presumedLiving(person, now, birth)) return { end: now, open: false };
  // Nothing says when this life ended: the line stops, in dots, after the last thing known.
  return { end: Math.max(birth, child?.birth ?? birth) + 10, open: true };
}

/** Same result as ancestorTree(): the size, the SVG and where each person is. */
export function ancestorLives(project, rootId, generations, now = new Date().getFullYear()) {
  const slots = new Map(ancestorSlots(project, rootId, generations).map(slot => [slot.number, slot]));
  const drawn = [];
  let row = 0;
  // From top to bottom: the father's side, the person, the mother's side.
  function place(number, child) {
    const slot = slots.get(number);
    if (!slot) return null;
    const person = project.people.get(slot.id);
    const known = Number(person.birth) || null;
    const parentBirths = [number * 2, number * 2 + 1].map(parent => Number(project.people.get(slots.get(parent)?.id)?.birth)).filter(Boolean);
    const guess = child ? child.birth - usualAge : parentBirths.length ? Math.max(...parentBirths) + usualAge : now - usualAge;
    const birth = known ?? Math.min(guess, Number(person.death) || guess);
    const item = { ...slot, person, birth, guessed: !known, ...lastYear(person, birth, now, child) };
    const father = slot.first ? null : place(number * 2, item);
    item.y = row++ * rowHeight;
    const mother = slot.first ? null : place(number * 2 + 1, item);
    drawn.push(item);
    const parents = [father, mother].filter(Boolean);
    if (!parents.length) return item;
    item.wedding = weddingYear(originFamily(project, slot.id));
    // They are together by the birth of the child at the latest, and while both are alive.
    item.joined = Math.min(item.wedding ?? Infinity, birth - 1, ...parents.map(parent => parent.end));
    if (father) Object.assign(father, { joins: item.joined, target: item.y - apart });
    if (mother) Object.assign(mother, { joins: item.joined, target: item.y + apart });
    item.couple = parents.length === 2;
    return item;
  }
  place(1, null);

  const first = Math.floor((Math.min(...drawn.map(item => item.birth)) - 2) / 10) * 10;
  const last = Math.max(...drawn.map(item => item.end));
  const margin = 36;
  const at = year => margin + (year - first) * yearWidth;
  // Room for the names of the first and last rows, then for the years written above and below.
  const top = 74;
  const drawnHeight = top + (row - 1) * rowHeight + 84;
  const unsure = item => item.guessed || item.open || item.first;
  const height = drawnHeight + (drawn.some(unsure) ? 26 : 0);

  const positions = new Map();
  let width = at(last) + margin;
  const lines = [], names = [], stations = [];
  for (const item of [...drawn].sort((a, b) => b.number - a.number)) {
    const { person, number, id } = item;
    const y = top + item.y;
    const start = at(item.birth), end = Math.max(at(item.end), start + yearWidth);
    let path = `M${start} ${y}`;
    let finalY = y;
    if (item.joins !== undefined) {
      const joined = Math.max(at(item.joins), start + 24);
      const bend = Math.max(start, joined - 70);
      finalY = top + item.target;
      const middle = (bend + joined) / 2;
      path += `H${bend}C${middle} ${y} ${middle} ${finalY} ${joined} ${finalY}`;
      if (end > joined) path += `H${end}`;
    } else path += `H${end}`;
    const years = lifeYears(person) || t`dates inconnues`;
    const note = item.first ? t`${years} · déjà au nº ${formatNumber(item.first)}` : years;
    const nameWidth = textWidth(person.name, nameSize) + 6;
    const labelWidth = nameWidth + textWidth(note, yearsSize);
    width = Math.max(width, start + labelWidth + margin);
    const stop = item.open || item.end === now && !Number(person.death) ? '' : `<path class="life-end" d="M${Math.max(end, item.joins !== undefined ? at(item.joins) : end)} ${finalY - 7}v14"/>`;
    lines.push(`<g class="life${number === 1 ? ' is-root' : ''}${unsure(item) ? ' is-unsure' : ''}"><path d="${path}"/>${stop}<circle cx="${start}" cy="${y}" r="5.5"/></g>`);
    names.push(`<g class="chart-person life-name" data-chart-person="${xml(id)}" tabindex="0" role="button" aria-label="${xml(t`Ouvrir la fiche de ${person.name}`)}"><title>${xml([`${formatNumber(number)}. ${person.name}`, years, person.place].filter(Boolean).join(' · '))}</title>
      <path class="life-touch" d="${path}"/><rect class="life-box" x="${start - 8}" y="${y - 26}" width="${Math.ceil(labelWidth) + 16}" height="36" rx="7"/>
      <text x="${start - 2}" y="${y - 10}"><tspan class="life-who">${xml(person.name)}</tspan><tspan dx="6">${xml(note)}</tspan></text></g>`);
    if (item.couple) {
      const x = at(item.wedding ?? item.joined);
      if (item.wedding && item.wedding >= item.joined) {
        stations.push(`<g class="life-wedding"><rect x="${x - 7}" y="${y - apart - 7}" width="14" height="${2 * apart + 14}" rx="7"/><text x="${x + 13}" y="${y + apart + 17}">${t`Mariage, ${item.wedding}`}</text></g>`);
      }
    }
    // An ancestor met again keeps the place of the smallest number, which comes last here.
    positions.set(id, { x: start - 8, y: y - 26, width: Math.ceil(labelWidth) + 16, height: 36, number });
  }
  const step = last - first > 300 ? 25 : 10;
  const ticks = [];
  for (let year = Math.ceil(first / step) * step; at(year) <= width - 20; year += step) {
    if (year > now) break;
    ticks.push(`<path d="M${at(year)} 26V${drawnHeight - 26}"/><text x="${at(year)}" y="16">${year}</text><text x="${at(year)}" y="${drawnHeight - 8}">${year}</text>`);
  }
  return {
    width: Math.ceil(width), height, positions, count: positions.size, generations: Math.max(...drawn.map(item => item.generation)),
    // The names come last: a line must not cross them, nor take the click meant for them.
    svg: `<g class="life-years">${ticks.join('')}${height > drawnHeight ? `<text class="life-note" x="${margin}" y="${height - 6}">${t`En pointillés : il manque une date, ou la personne est déjà dessinée ailleurs.`}</text>` : ''}</g>${lines.join('')}${stations.join('')}${names.join('')}`,
  };
}
