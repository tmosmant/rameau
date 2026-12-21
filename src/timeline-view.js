import { calendarDay, daysPerYear, fullYears, sortDay } from './dates.js';
import { personTimeline } from './timeline.js';

const kinds = { own: 'Sa vie', union: 'Unions', fact: 'Parcours', relative: 'Proches' };
const yearOf = day => new Date(day * 864e5).getUTCFullYear();

function strip({ entries, start, end, living }, { html }) {
  if (start === null || end - start < daysPerYear) return '';
  const span = end - start;
  const at = day => Math.max(0, Math.min(100, (day - start) / span * 100));
  const step = span / daysPerYear > 60 ? 20 : span / daysPerYear > 24 ? 10 : 5;
  const ticks = [];
  for (let year = Math.ceil(yearOf(start) / step) * step; year <= yearOf(end); year += step) {
    const left = at((year - 1970) * daysPerYear);
    // Leave room for the first and last years, written at both ends.
    if (left > 7 && left < 93) ticks.push(`<i data-style="left:${left.toFixed(2)}%"><span>${year}</span></i>`);
  }
  const points = entries.map((entry, index) => `<button type="button" class="strip-point is-${entry.kind}" data-entry="${index}" tabindex="-1"
    data-style="left:${at(sortDay(entry.date)).toFixed(2)}%" title="${html(`${entry.when} : ${entry.label}`)}" aria-label="${html(`${entry.label}, ${entry.when}`)}"></button>`);
  return `<div class="life-strip${living ? ' is-living' : ''}" aria-hidden="true">
    <div class="strip-line"></div>${ticks.join('')}${points.join('')}
    <span class="strip-end">${yearOf(start)}</span><span class="strip-end">${living ? 'aujourd’hui' : yearOf(end)}</span>
  </div>`;
}

/** The timeline of a person, as shown in place of the profile's sections. */
export function timelineMarkup(project, person, { icon, html, relatives, canEdit }) {
  const timeline = personTimeline(project, person.id);
  const hasRelatives = timeline.entries.some(entry => entry.kind === 'relative');
  if (!relatives) timeline.entries = timeline.entries.filter(entry => entry.kind !== 'relative');
  const { entries, undated, living, birth } = timeline;
  if (!entries.length) {
    return `<div class="timeline"><div class="tool-empty">${icon('history')}<strong>Pas encore de date connue</strong>
      <p>La frise se remplit avec les dates de naissance, de mariage, de décès et celles des proches.</p>
      ${canEdit ? '<button type="button" class="import" data-edit-section="life">Ajouter une date</button>' : ''}</div></div>`;
  }
  const names = entry => entry.people.map(id =>
    `<button type="button" class="inline-link" data-jump="${html(id)}">${html(project.people.get(id).name)}</button>`).join(', ');
  const row = (entry, index) => `<li class="moment is-${entry.kind}"${index === null ? '' : ` id="moment-${index}"`}>
      <span class="moment-date">${html(entry.when || 'Sans date')}</span>
      <div class="moment-text"><strong>${html(entry.label)}</strong>${entry.people.length ? ` <span>${entry.kind === 'union' ? 'avec ' : ''}${names(entry)}</span>` : ''}
        ${entry.detail || entry.place ? `<small>${html([entry.detail, entry.place].filter(Boolean).join(' · '))}</small>` : ''}</div>
      ${entry.age ? `<span class="moment-age">${html(entry.age)}</span>` : ''}
    </li>`;
  const today = calendarDay();
  const age = living && birth && (birth.exact ? `${fullYears(birth, today)} ans` : `vers ${today.year - birth.year} ans`);
  const used = Object.keys(kinds).filter(kind => entries.some(entry => entry.kind === kind));
  return `<div class="timeline">
    <div class="timeline-head">
      <p class="timeline-legend">${used.map(kind => `<span class="is-${kind}">${kinds[kind]}</span>`).join('')}</p>
      ${hasRelatives ? `<label class="switch"><input type="checkbox" id="timeline-relatives"${relatives ? ' checked' : ''}> Montrer les proches</label>` : ''}
    </div>
    ${strip(timeline, { html })}
    <ol class="moments">${entries.map(row).join('')}${age ? `<li class="moment is-today"><span class="moment-date">Aujourd’hui</span><div class="moment-text"></div><span class="moment-age">${age}</span></li>` : ''}</ol>
    ${undated.length ? `<h4 class="tool-heading">Sans date</h4><ol class="moments">${undated.map(entry => row(entry, null)).join('')}</ol>` : ''}
  </div>`;
}
