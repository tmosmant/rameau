import { t } from './i18n.js';
import { calendarDay, daysPerYear, fullYears, sortDay, yearsText } from './dates.js';
import { landmarksDuring, periodsDuring, withLandmarks } from './landmarks.js';
import { regionsLived } from './regions.js';
import { gatherPoints } from './timeline-strip.js';
import { personTimeline } from './timeline.js';

const kinds = { own: t`Sa vie`, union: t`Unions`, fact: t`Parcours`, relative: t`Proches`, context: t`Histoire` };
const yearOf = day => new Date(day * 864e5).getUTCFullYear();

const pointGap = 24;

// width: the room for the strip in pixels, which decides how many points fit side by side.
function strip({ entries, start, end, living }, { html, width, context, regions }) {
  if (start === null || end - start < daysPerYear) return '';
  const span = end - start;
  const at = day => Math.max(0, Math.min(1, (day - start) / span)) * width;
  const left = x => `left:${(x / width * 100).toFixed(2)}%`;
  const years = span / daysPerYear;
  const step = [5, 10, 20, 25, 50].find(size => years / size * 60 <= width) ?? 50;
  const ticks = [];
  for (let year = Math.ceil(yearOf(start) / step) * step; year <= yearOf(end); year += step) {
    const x = at((year - 1970) * daysPerYear);
    // Leave room for the first and last years, written at both ends.
    if (x > 42 && x < width - (living ? 80 : 42)) ticks.push(`<i data-style="${left(x)}"><span>${year}</span></i>`);
  }
  const importance = ['own', 'union', 'fact', 'relative'];
  const lane = kinds => {
    const points = entries.map((entry, index) => ({ entry, index, x: at(sortDay(entry.date)) })).filter(({ entry }) => kinds.includes(entry.kind));
    if (!points.length) return '';
    return `<div class="strip-lane${kinds.includes('relative') ? ' is-relatives' : ''}">${gatherPoints(points, pointGap).map(group => {
      const kind = importance.find(name => group.points.some(point => point.entry.kind === name));
      const text = group.points.map(({ entry }) => `${entry.when} : ${entry.label}`).join('\n');
      return `<button type="button" class="strip-point is-${kind}${group.points.length > 1 ? ' is-group' : ''}" data-entries="${group.points.map(point => point.index).join(' ')}"
        tabindex="-1" data-style="${left(group.x)}" title="${html(text)}">${group.points.length > 1 ? group.points.length : ''}</button>`;
    }).join('')}</div>`;
  };
  const bands = context ? `<div class="strip-periods">${periodsDuring(start, end, regions).map((period, index) => {
    const [from, to] = [at(period.start), at(period.end)];
    // A name that does not fit is left to the tooltip.
    return `<span class="${index % 2 ? 'is-odd' : ''}" data-style="${left(from)};width:${((to - from) / width * 100).toFixed(2)}%" title="${html(`${period.label} (${yearOf(period.start)} – ${yearOf(period.end)})`)}">${to - from > period.label.length * 6.3 + 10 ? html(period.label) : ''}</span>`;
  }).join('')}</div>` : '';
  return `<div class="life-strip${living ? ' is-living' : ''}" aria-hidden="true">
    ${lane(['own', 'union', 'fact'])}${lane(['relative'])}
    <div class="strip-axis">${ticks.join('')}<span class="strip-end">${yearOf(start)}</span><span class="strip-end">${living ? t`aujourd’hui` : yearOf(end)}</span></div>
    ${bands}
  </div>`;
}

/** The timeline of a person, as shown in place of the profile's sections. */
export function timelineMarkup(project, person, { icon, html, relatives, context, width, canEdit }) {
  const timeline = personTimeline(project, person.id);
  const regions = regionsLived(project, timeline);
  const hasRelatives = timeline.entries.some(entry => entry.kind === 'relative');
  if (!relatives) timeline.entries = timeline.entries.filter(entry => entry.kind !== 'relative');
  const { entries, undated, living, birth } = timeline;
  if (!entries.length) {
    return `<div class="timeline"><div class="tool-empty">${icon('history')}<strong>${t`Pas encore de date connue`}</strong>
      <p>${t`La frise se remplit avec les dates de naissance, de mariage, de décès et celles des proches.`}</p>
      ${canEdit ? `<button type="button" class="import" data-edit-section="life">${t`Ajouter une date`}</button>` : ''}</div></div>`;
  }
  const names = entry => entry.people.map(id =>
    `<button type="button" class="inline-link" data-jump="${html(id)}">${html(project.people.get(id).name)}</button>`).join(', ');
  const row = (entry, index) => `<li class="moment is-${entry.kind}"${index === null ? '' : ` id="moment-${index}"`}>
      <span class="moment-date">${html(entry.when || t`Sans date`)}</span>
      <div class="moment-text"><strong>${html(entry.label)}</strong>${entry.people.length ? ` <span>${entry.kind === 'union' ? t`avec ${names(entry)}` : names(entry)}</span>` : ''}
        ${entry.detail || entry.place ? `<small>${html([entry.detail, entry.place].filter(Boolean).join(' · '))}</small>` : ''}</div>
      ${entry.age ? `<span class="moment-age">${html(entry.age)}</span>` : ''}
    </li>`;
  const landmarks = landmarksDuring(timeline, regions);
  const rows = context ? withLandmarks(entries, landmarks) : entries;
  const today = calendarDay();
  const age = living && birth && (birth.exact ? yearsText(fullYears(birth, today)) : t`vers ${yearsText(today.year - birth.year)}`);
  const used = Object.keys(kinds).filter(kind => rows.some(entry => entry.kind === kind));
  return `<div class="timeline">
    <div class="timeline-head">
      <p class="timeline-legend">${used.map(kind => `<span class="is-${kind}">${kinds[kind]}</span>`).join('')}</p>
      <div class="timeline-options">
        ${hasRelatives ? `<label class="switch"><input type="checkbox" data-timeline-option="relatives"${relatives ? ' checked' : ''}> ${t`Proches`}</label>` : ''}
        ${landmarks.length ? `<label class="switch"><input type="checkbox" data-timeline-option="context"${context ? ' checked' : ''}> ${t`Contexte historique`}</label>` : ''}
      </div>
    </div>
    ${strip(timeline, { html, width, context, regions })}
    <ol class="moments">${rows.map(entry => row(entry, entry.kind === 'context' ? null : entries.indexOf(entry))).join('')}${age ? `<li class="moment is-today"><span class="moment-date">${t`Aujourd’hui`}</span><div class="moment-text"></div><span class="moment-age">${age}</span></li>` : ''}</ol>
    ${undated.length ? `<h4 class="tool-heading">${t`Sans date`}</h4><ol class="moments">${undated.map(entry => row(entry, null)).join('')}</ol>` : ''}
  </div>`;
}
