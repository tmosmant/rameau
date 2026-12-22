import { t, tn } from './i18n.js';
import { ancestorFan, ancestorTree } from './ancestor-chart.js';
import { eventField, eventLabel, familyEventLabel } from './events.js';
import { formatGedcomDate, formatPlace } from './gedcom.js';
import { familyOverview } from './kinship.js';
import { ancestorCoverage, ancestorSlots, formatNumber, generationName } from './sosa.js';
import { xml } from './svg-text.js';
import { layoutTree } from './tree.js';
import { printCardHeight, treeSvg } from './tree-svg.js';

// What goes on paper: drawings cut into sheets, and lists that flow from page to page.

export const papers = { A4: [210, 297], A3: [297, 420] };
export const pageMargin = 10;
const captionHeight = 7;
// Millimetres for one unit of a drawing: names are 12 to 13 units high.
const sizes = { small: 0.145, large: 0.205 };

export const treeDrawing = (project, people, sosa) => {
  const layout = layoutTree(people, printCardHeight);
  return { width: layout.width, height: layout.height, content: area => treeSvg(layout, project, sosa, area) };
};
const whole = ({ width, height, svg }) => ({ width, height, content: () => svg });
export const ancestorTreeDrawing = (...request) => whole(ancestorTree(...request));
export const fanDrawing = (...request) => whole(ancestorFan(...request));

/**
 * Cuts a drawing into sheets. size: 'page' for a single sheet, 'small' or 'large' for sheets to assemble.
 * Turns the paper to use the fewest sheets, then to print as large as possible.
 */
export function planSheets({ width, height }, paper, size) {
  const [short, long] = papers[paper].map(side => side - 2 * pageMargin);
  // Room for the outline of the outermost cards.
  const area = { x: -4, y: -4, width: width + 8, height: height + 8 };
  const plans = [[long, short, true], [short, long, false]].map(([sheetWidth, sheetHeight, landscape]) => {
    const drawingHeight = sheetHeight - captionHeight - 1;
    const single = Math.min(sheetWidth / area.width, drawingHeight / area.height, 0.32);
    const unit = size === 'page' ? single : Math.max(single, sizes[size]);
    const count = (length, sheet) => Math.max(1, Math.ceil(length * unit / sheet - 1e-6));
    return { landscape, unit, columns: count(area.width, sheetWidth), rows: count(area.height, drawingHeight), sheetWidth, drawingHeight };
  });
  const [a, b] = plans;
  const best = a.columns * a.rows - b.columns * b.rows || b.unit - a.unit;
  return { ...(best <= 0 ? a : b), area };
}

/** One element for each sheet that has something on it: { column, row, name, html }. */
export function drawingSheets(drawing, plan, title) {
  const { columns, rows, unit, area, sheetWidth, drawingHeight } = plan;
  const tile = { width: sheetWidth / unit, height: drawingHeight / unit };
  // Centred on the assembled sheets.
  const left = area.x - (columns * tile.width - area.width) / 2;
  const top = area.y - (rows * tile.height - area.height) / 2;
  const sheets = [];
  for (let row = 0; row < rows; row++) {
    for (let column = 0; column < columns; column++) {
      const x = left + column * tile.width, y = top + row * tile.height;
      const content = drawing.content({ x, y, ...tile });
      if (!content) continue;
      const name = `${String.fromCharCode(65 + row % 26)}${row > 25 ? Math.floor(row / 26) : ''}${column + 1}`;
      const where = columns * rows > 1 ? t`Feuille ${name} · ligne ${row + 1} sur ${rows}, colonne ${column + 1} sur ${columns}` : '';
      sheets.push({ column, row, name, html: `<section class="paper-sheet" data-style="width:${sheetWidth}mm">
        <svg viewBox="${[x, y, tile.width, tile.height].map(value => value.toFixed(2)).join(' ')}" data-style="width:${sheetWidth}mm;height:${drawingHeight}mm">${content}</svg>
        <p class="paper-caption"><span>${xml(title)}</span><span>${where}</span></p></section>` });
    }
  }
  return sheets;
}

const dateAndPlace = (project, node) => {
  const date = formatGedcomDate(eventField(node, 'DATE'));
  return [date, formatPlace(eventField(node, 'PLAC'), project.placesReversed)].filter(Boolean).join(', ');
};
const firstEvent = (record, tags) => tags.map(tag => record.children.find(node => node.tag === tag && (eventField(node, 'DATE') || eventField(node, 'PLAC')))).find(Boolean);

/** Birth, occupation and death on one line, with the usual signs. */
export function lifeLine(project, person) {
  const birth = firstEvent(person.node, ['BIRT', 'CHR', 'BAPM']);
  const death = firstEvent(person.node, ['DEAT', 'BURI', 'CREM']);
  const sign = (node, main, symbol) => node && `${node.tag === main ? symbol : `${eventLabel(node)} :`} ${dateAndPlace(project, node)}`;
  const jobs = person.node.children.filter(node => node.tag === 'OCCU').map(node => node.value.trim()).filter(Boolean);
  return [sign(birth, 'BIRT', '°'), sign(death, 'DEAT', '†'), jobs.join(', ')].filter(Boolean).join(' · ');
}
function weddingLine(project, family) {
  return family.node.children.filter(node => node.tag === 'MARR').map(node => {
    const label = familyEventLabel(project, family, node);
    const text = dateAndPlace(project, node);
    return text && (label === t`Mariage` ? text : `${text} (${label.replace(t`Mariage` + ' ', '')})`);
  }).filter(Boolean).join(' ; ');
}

const legend = `<p class="paper-legend">° ${t`naissance · × mariage · † décès`}</p>`;
const heading = (title, subtitle) => `<header class="paper-title"><h1>${xml(title)}</h1><p>${xml(subtitle)}</p></header>`;

/** Ancestors generation by generation, with their Sosa numbers. */
export function ancestorList(project, rootId, generations) {
  const slots = ancestorSlots(project, rootId, generations);
  const known = new Set(slots.map(slot => slot.number));
  const sections = ancestorCoverage(slots).map(({ generation, found, possible }) => {
    const rows = slots.filter(slot => slot.generation === generation).sort((a, b) => a.number - b.number).map(({ number, id, first }) => {
      const person = project.people.get(id);
      // The wedding is given once, with the husband.
      const wife = number > 1 && number % 2 === 0 && known.has(number + 1) ? slots.find(slot => slot.number === number + 1).id : null;
      const family = wife && [...person.families].find(item => item.parents.has(id) && item.parents.has(wife));
      const wedding = family && weddingLine(project, family);
      const details = first ? [t`Déjà cité au nº ${formatNumber(first)}`] : [lifeLine(project, person), wedding && t`× ${wedding}, avec le nº ${formatNumber(number + 1)}`].filter(Boolean);
      return `<li><b class="paper-number">${formatNumber(number)}</b><div><strong>${xml(person.name)}</strong>${details.map(text => `<p>${xml(text)}</p>`).join('')}</div></li>`;
    }).join('');
    return `<section><h2>${t`Génération ${generation} · ${generationName(generation)}`}${generation > 1 ? ` <small>${t`${formatNumber(found)} sur ${formatNumber(possible)}`}</small>` : ''}</h2><ol>${rows}</ol></section>`;
  }).join('');
  const people = new Set(slots.map(slot => slot.id)).size - 1;
  return `<article class="paper-document">${heading(t`Ancêtres de ${project.people.get(rootId).name}`, `${tn(people, '{n} ancêtre', '{n} ancêtres')} · ${t`numérotation Sosa`}`)}${sections}${legend}</article>`;
}

/** Descendants, numbered 1, 1.1, 1.2… (d’Aboville), with each union. */
export function descendantList(project, rootId, generations = Infinity) {
  const met = new Set([rootId]);
  const render = (id, number, depth) => {
    const person = project.people.get(id);
    let child = 0;
    const unions = familyOverview(project, id).unions.map(({ family, partners, children }) => {
      const wedding = weddingLine(project, family);
      const partner = partners.map(other => {
        const { name } = project.people.get(other);
        const line = lifeLine(project, project.people.get(other));
        return `<strong>${xml(name)}</strong>${line ? ` (${xml(line)})` : ''}`;
      }).join(t` et `) || t`partenaire non renseigné`;
      const below = depth >= generations ? '' : children.map(next => {
        child++;
        const label = `${number}.${child}`;
        if (met.has(next)) return `<li><b class="paper-number">${label}</b><div><strong>${xml(project.people.get(next).name)}</strong><p>${t`Déjà cité plus haut`}</p></div></li>`;
        met.add(next);
        return render(next, label, depth + 1);
      }).join('');
      return `<p class="paper-union">× ${wedding ? t`${xml(wedding)}, avec ${partner}` : partner}</p>${below ? `<ol>${below}</ol>` : ''}`;
    }).join('');
    const line = lifeLine(project, person);
    return `<li><b class="paper-number">${number}</b><div><strong>${xml(person.name)}</strong>${line ? `<p>${xml(line)}</p>` : ''}</div>${unions}</li>`;
  };
  const body = render(rootId, '1', 1);
  return `<article class="paper-document is-descent">${heading(t`Descendants de ${project.people.get(rootId).name}`, tn(met.size - 1, '{n} descendant', '{n} descendants'))}<ol>${body}</ol>${legend}</article>`;
}

/** How many generations are known below someone, themselves included. */
export function descendantDepth(project, rootId) {
  let depth = 0;
  const met = new Set([rootId]);
  for (let row = [rootId]; row.length; depth++) {
    row = row.flatMap(id => familyOverview(project, id).unions.flatMap(union => union.children)).filter(id => !met.has(id) && met.add(id));
  }
  return depth;
}

export function tableDocument(title, subtitle, headings, rows) {
  return `<article class="paper-document">${heading(title, subtitle)}<table><thead><tr>${headings.map(text => `<th>${xml(text)}</th>`).join('')}</tr></thead>
    <tbody>${rows.map(row => `<tr>${row.map(text => `<td>${xml(text)}</td>`).join('')}</tr>`).join('')}</tbody></table></article>`;
}

export const profileDocument = (person, meta, content) => `<article class="paper-document is-profile">${heading(person.name, meta)}${content}</article>`;
