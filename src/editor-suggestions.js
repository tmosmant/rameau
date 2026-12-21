import { eventChildren } from './events.js';
import { formatGedcomDate } from './gedcom.js';

export const suggestionPools = {
  given: 'given', surname: 'surname', suffix: 'suffix', job: 'job',
  birthDate: 'date', deathDate: 'date', birthPlace: 'place', deathPlace: 'place', residence: 'place',
  date: 'date', place: 'place', person: 'person', source: 'source',
};

function normalize(text) {
  return text.toLocaleLowerCase('fr').normalize('NFD').replace(/\p{Diacritic}/gu, '')
    .replaceAll('œ', 'oe').replaceAll('æ', 'ae').trim().replace(/\s+/g, ' ');
}

const yieldFrame = () => new Promise(resolve => setTimeout(resolve, 0));
const initialNameParts = { GIVN: 'given', SURN: 'surname', NSFX: 'suffix' };
const byKey = (a, b) => a.key < b.key ? -1 : a.key > b.key ? 1 : 0;

async function sortSuggestions(entries, signal) {
  const size = 4096;
  if (entries.length <= size) return entries.sort(byKey);
  const chunks = [];
  for (let offset = 0; offset < entries.length; offset += size) {
    chunks.push(entries.slice(offset, offset + size).sort(byKey));
    await yieldFrame();
    if (signal?.aborted) return null;
  }
  while (chunks.length > 1) {
    const merged = [];
    for (let index = 0; index < chunks.length; index += 2) {
      const left = chunks[index];
      const right = chunks[index + 1];
      if (!right) {
        merged.push(left);
        continue;
      }
      const output = new Array(left.length + right.length);
      let a = 0;
      let b = 0;
      for (let offset = 0; offset < output.length; offset++) {
        output[offset] = b === right.length || (a < left.length && byKey(left[a], right[b]) <= 0)
          ? left[a++] : right[b++];
        if (offset > 0 && offset % 8192 === 0) {
          await yieldFrame();
          if (signal?.aborted) return null;
        }
      }
      merged.push(output);
    }
    chunks.splice(0, chunks.length, ...merged);
  }
  return chunks[0];
}

export async function buildSuggestionIndex(project, signal) {
  const pools = new Map([...new Set(Object.values(suggestionPools))].map(pool => [pool, new Map()]));
  function add(pool, input) {
    const value = input?.trim();
    if (!value || value.length > 220 || /[\r\n]/.test(value)) return;
    const label = pool === 'date' ? formatGedcomDate(value) : value;
    const key = normalize(label);
    const entries = pools.get(pool);
    if (!entries.has(key)) entries.set(key, { value, label });
    if (pool === 'source') sourceUses.set(key, (sourceUses.get(key) ?? 0) + 1);
  }
  const sourceUses = new Map();
  const sourceText = value => /^@[^@]+@$/.test(value) ? project.records.get(value)?.children.find(item => item.tag === 'TITL')?.value : value;

  let scanned = 0;
  let sliceStarted = performance.now();
  for (const person of project.people.values()) add('person', person.name);
  for (const records of [project.people.values(), project.families.values()]) {
    for (const { node } of records) {
      for (const field of node.children) {
        if (field.tag === 'NAME') {
          const [given, surname, suffix] = field.value.split('/');
          add('given', given);
          add('surname', surname);
          add('suffix', suffix);
          for (const part of field.children) {
            if (Object.hasOwn(initialNameParts, part.tag)) add(initialNameParts[part.tag], part.value);
          }
        }
        if (field.tag === 'OCCU') add('job', field.value);
        if (field.tag === 'RESI' && !field.children.some(item => item.tag === 'PLAC')) add('place', field.value);
        for (const item of field.children) {
          if (item.tag === 'PLAC') add('place', item.value);
          if (item.tag === 'DATE') add('date', item.value);
        }
        for (const item of eventChildren(field)) if (item.tag === 'SOUR') add('source', sourceText(item.value));
      }
      if (++scanned % 128 === 0 && performance.now() - sliceStarted > 7) {
        await yieldFrame();
        if (signal?.aborted) return null;
        sliceStarted = performance.now();
      }
    }
  }

  const index = new Map();
  // The same few sources come back all the time: they are offered before anything is typed.
  index.set('frequent-sources', [...pools.get('source')].sort(([a], [b]) => sourceUses.get(b) - sourceUses.get(a)).slice(0, 6).map(([, entry]) => entry));
  for (const [pool, entries] of pools) {
    const sorted = [];
    let indexed = 0;
    for (const [key, entry] of entries) {
      sorted.push({ key, entry });
      // Index the start of each word so “Étienne” also finds “Saint-Étienne”.
      for (const match of key.matchAll(/[\s,.'’/-]+(?=[\p{L}\p{N}])/gu)) {
        const wordStart = match.index + match[0].length;
        sorted.push({ key: key.slice(wordStart), entry });
      }
      if (++indexed % 128 === 0 && performance.now() - sliceStarted > 7) {
        await yieldFrame();
        if (signal?.aborted) return null;
        sliceStarted = performance.now();
      }
    }
    const sortedPool = await sortSuggestions(sorted, signal);
    if (!sortedPool || signal?.aborted) return null;
    index.set(pool, sortedPool);
    if (performance.now() - sliceStarted > 7) {
      await yieldFrame();
      if (signal?.aborted) return null;
      sliceStarted = performance.now();
    }
  }
  return index;
}

export function searchSuggestions(index, field, input, limit = 6) {
  const entries = index?.get(suggestionPools[field] ?? field);
  if (!entries?.length) return [];
  const query = normalize(input);
  if (!query && field === 'source') return index.get('frequent-sources').slice(0, limit);
  let lower = 0;
  let upper = entries.length;
  while (lower < upper) {
    const middle = Math.floor((lower + upper) / 2);
    if (entries[middle].key < query) lower = middle + 1;
    else upper = middle;
  }
  const matches = [];
  const seen = new Set([input.trim()]);
  for (let cursor = lower; cursor < entries.length && matches.length < limit; cursor++) {
    const { key, entry } = entries[cursor];
    if (!key.startsWith(query)) break;
    if (seen.has(entry.value)) continue;
    seen.add(entry.value);
    matches.push(entry);
  }
  return matches;
}

export function attachEditorSuggestions(dialog, querySuggestions) {
  const list = dialog.querySelector('#editor-suggestions');
  const body = dialog.querySelector('.editor-body');
  let input;
  let highlighted = -1;
  let values = [];

  function hide() {
    list.hidden = true;
    input?.setAttribute('aria-expanded', 'false');
    input?.removeAttribute('aria-activedescendant');
    input = null;
  }

  function positionList() {
    if (!input || list.hidden) return;
    const box = input.getBoundingClientRect();
    const area = body.getBoundingClientRect();
    const visual = window.visualViewport;
    const top = Math.max(area.top, visual?.offsetTop ?? 0);
    const bottom = Math.min(area.bottom, visual ? visual.offsetTop + visual.height : window.innerHeight);
    if (box.bottom <= top || box.top >= bottom) return hide();
    const above = box.top - top - 4;
    const below = bottom - box.bottom - 4;
    const opensUp = below < 140 && above > below;
    const space = opensUp ? above : below;
    if (space < 35) return hide();
    list.style.left = `${box.left}px`;
    list.style.width = `${box.width}px`;
    list.style.top = `${opensUp ? box.top - 4 : box.bottom + 4}px`;
    list.style.transform = opensUp ? 'translateY(-100%)' : '';
    list.style.maxHeight = `${Math.min(space, 218)}px`;
  }

  function render(field, allowEmpty = false) {
    if (input && input !== field) hide();
    if (!field.value.trim() && !allowEmpty) return hide();
    values = querySuggestions(field.dataset.suggest, field.value);
    if (!values.length) return hide();
    input = field;
    highlighted = -1;
    const items = values.map(({ label }, index) => {
      const item = document.createElement('li');
      item.setAttribute('role', 'option');
      item.setAttribute('aria-selected', 'false');
      item.id = `editor-suggestion-${index}`;
      item.dataset.suggestion = index;
      item.textContent = label;
      return item;
    });
    list.replaceChildren(...items);
    list.scrollTop = 0;
    list.hidden = false;
    input.setAttribute('aria-expanded', 'true');
    input.removeAttribute('aria-activedescendant');
    positionList();
  }

  function select(index) {
    if (!input || !values[index]) return;
    input.value = values[index].value;
    input.dispatchEvent(new Event('change', { bubbles: true }));
    hide();
  }

  // Fields are drawn and redrawn by the editor: listen on the dialog for any field with a pool.
  const suggested = target => target instanceof HTMLInputElement && target.dataset.suggest ? target : null;
  const offersEmpty = field => field.dataset.suggest === 'source' && !field.value.trim();
  dialog.addEventListener('focusin', event => {
    const field = suggested(event.target);
    if (field && offersEmpty(field)) render(field, true);
    if (!field || field.hasAttribute('role')) return;
    field.autocomplete = 'off';
    field.setAttribute('role', 'combobox');
    field.setAttribute('aria-autocomplete', 'list');
    field.setAttribute('aria-expanded', String(input === field));
    field.setAttribute('aria-controls', list.id);
  });
  dialog.addEventListener('input', event => {
    const field = suggested(event.target);
    if (field && !event.isComposing) render(field, offersEmpty(field));
  });
  dialog.addEventListener('compositionend', event => { const field = suggested(event.target); if (field) render(field); });
  dialog.addEventListener('focusout', event => { if (input && event.target === input) hide(); });
  dialog.addEventListener('keydown', event => {
    const field = suggested(event.target);
    if (!field || event.isComposing) return;
    if (event.key === 'Escape' && input === field) {
      event.preventDefault();
      event.stopPropagation();
      hide();
    } else if (event.key === 'Enter' && input === field && highlighted !== -1) {
      event.preventDefault();
      select(highlighted);
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      if (input !== field) render(field, true);
      if (input !== field) return;
      event.preventDefault();
      const step = event.key === 'ArrowDown' ? 1 : -1;
      highlighted = highlighted < 0 && step < 0 ? values.length - 1
        : (highlighted + step + values.length) % values.length;
      for (const [index, item] of [...list.children].entries()) {
        item.setAttribute('aria-selected', String(index === highlighted));
      }
      const item = list.children[highlighted];
      field.setAttribute('aria-activedescendant', item.id);
      item.scrollIntoView({ block: 'nearest' });
    }
  }, true);
  list.addEventListener('mousedown', event => event.preventDefault());
  list.addEventListener('click', event => {
    const item = event.target.closest('[data-suggestion]');
    if (item) select(Number(item.dataset.suggestion));
  });
  body.addEventListener('scroll', positionList, { passive: true });
  window.addEventListener('resize', positionList);
  window.visualViewport?.addEventListener('resize', positionList);
  window.visualViewport?.addEventListener('scroll', positionList);
  dialog.addEventListener('close', hide);
  return {
    refresh() {
      const field = document.activeElement;
      if (dialog.open && dialog.contains(field) && field.dataset?.suggest && (field.value.trim() || offersEmpty(field))) render(field, true);
    },
  };
}
