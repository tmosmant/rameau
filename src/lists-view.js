import { filterGroups, groupPeople, peopleGroups, treeStatistics } from './people-lists.js';
import { setMarkup } from './markup.js';
import { tableDocument } from './print.js';
import { generationName } from './sosa.js';

// The "Listes" and "Statistiques" tabs of the tools window.

const kinds = { names: ['Noms', 'nom'], places: ['Lieux', 'lieu', 'lieux'], jobs: ['Métiers', 'métier'] };
const eventKinds = { '': 'Tous', birth: 'Nés', wedding: 'Mariés', death: 'Décédés' };
const pageSize = 80;
const plural = (count, word, words = `${word}s`) => `${count.toLocaleString('fr-FR')} ${count > 1 ? words : word}`;
const decimal = (value, digits = 0) => value.toLocaleString('fr-FR', { maximumFractionDigits: digits });
const span = ({ from, to }) => !from ? '' : from === to ? String(from) : `${from} – ${to}`;

/** host: { icon, html, getProject, lifespan, avatarTone, sosaRoot, treeName }; render redraws the tab, changed tells that another list is shown. */
export function createLists(body, host, render, changed) {
  const { icon, html } = host;
  let kind = 'names', query = '', order = 'count', openKey = null, eventKind = '', shown = pageSize, listScroll = 0;
  let cached = {};
  const project = () => host.getProject();
  function groups() {
    if (cached.project !== project()) cached = { project: project() };
    return cached[kind] ??= peopleGroups(project(), kind);
  }
  const label = group => group.name || 'Sans nom de famille';
  const openGroup = () => groups().find(group => group.key === openKey);
  const segmented = (name, options, value, aria) => `<div class="segmented" role="radiogroup" aria-label="${aria}">${Object.entries(options).map(([key, text]) =>
    `<label><input type="radio" name="${name}" value="${key}"${key === value ? ' checked' : ''}><span>${text}</span></label>`).join('')}</div>`;
  const more = total => total > shown ? `<button type="button" class="add-button" data-list-more>Afficher la suite (${total - shown})</button>` : '';

  function visibleGroups() {
    const found = filterGroups(groups(), query);
    return order === 'count' ? found : [...found].sort((a, b) => !a.key - !b.key || a.name.localeCompare(b.name, 'fr', { sensitivity: 'base' }));
  }
  function rowsMarkup() {
    const list = visibleGroups();
    const most = Math.max(1, ...groups().map(group => group.people.size));
    if (!list.length) return `<p class="link-hint">${query ? `Rien ne correspond à « ${html(query)} ».` : 'Rien à lister : cette information manque dans l’arbre.'}</p>`;
    return `<ul class="group-list">${list.slice(0, shown).map(group => `<li><button type="button" class="group-row" data-group="${html(group.key)}">
        <span class="group-name"><strong>${html(label(group))}</strong>${group.regions.length ? `<small>${html(group.regions.join(' ; '))}</small>` : ''}</span>
        <span class="group-years">${span(group)}</span>
        <span class="group-bar" aria-hidden="true"><i data-style="width:${Math.max(2, group.people.size / most * 100)}%"></i></span>
        <span class="group-count" title="${plural(group.people.size, 'personne')}">${group.people.size}</span></button></li>`).join('')}</ul>${more(list.length)}`;
  }

  const eventsText = events => [...new Set([...events].sort((a, b) => (a.year || 9999) - (b.year || 9999)).map(event => [event.label, event.year].filter(Boolean).join(' ')))].join(', ');
  function members() {
    const group = openGroup();
    if (kind !== 'places') return groupPeople(project(), group);
    return groupPeople(project(), group, eventKind);
  }
  function detailMarkup(group) {
    const list = members();
    const present = Object.fromEntries(Object.entries(eventKinds).filter(([key]) => !key || [...group.people.values()].some(events => events.some(event => event.kind === key))));
    return `<div class="list-tools"><button type="button" class="secondary" data-list-back aria-label="Revenir à la liste">${icon('arrow-left')}</button>
        <h3 class="list-title">${html(label(group))} <small>${plural(list.length, 'personne')}</small></h3>
        ${kind === 'places' && Object.keys(present).length > 2 ? segmented('event-kind', present, eventKind, 'Événements à ce lieu') : ''}</div>
      <ul class="group-list">${list.slice(0, shown).map(({ person, events }) => {
    const detail = kind === 'places' ? eventsText(events) : [person.place, kind === 'names' && person.job].filter(Boolean).join(' · ');
    return `<li><button type="button" class="group-row is-person" data-open="${html(person.id)}"><span class="avatar ${host.avatarTone(person)}" aria-hidden="true">${html(person.initials)}</span>
          <span class="group-name"><strong>${html(person.name)}</strong><small>${html(detail)}</small></span><span class="group-years">${html(host.lifespan(person))}</span></button></li>`;
  }).join('')}</ul>${more(list.length)}`;
  }

  function listsMarkup() {
    const group = openKey === null ? null : openGroup();
    if (group) return detailMarkup(group);
    openKey = null;
    const [, one, many] = kinds[kind];
    return `<div class="list-tools">${segmented('list-kind', Object.fromEntries(Object.entries(kinds).map(([key, [text]]) => [key, text])), kind, 'Liste à afficher')}
        <label class="link-search">${icon('search')}<input type="search" data-list-filter aria-label="Filtrer la liste" placeholder="Filtrer ${plural(groups().filter(item => item.key).length, one, many)}…" autocomplete="off" value="${html(query)}"></label>
        <button type="button" class="secondary" data-list-order title="Changer l’ordre">${icon('arrow-up-down')} <span>${order === 'count' ? 'Par nombre' : 'De A à Z'}</span></button></div>
      <div data-list-rows>${rowsMarkup()}</div>`;
  }

  // --- Figures --------------------------------------------------------------

  const tile = (value, text, note = '') => `<div class="stat-tile"><strong>${value}</strong><span>${text}</span>${note ? `<small>${note}</small>` : ''}</div>`;
  /** Horizontal bars, all in one colour, with the figure written beside each. */
  const bars = rows => `<ul class="stat-bars">${rows.map(({ label: text, share, value, title = '' }) => `<li title="${html(title || `${text} : ${value}`)}"><span>${html(text)}</span>
      <span class="stat-track"><i data-style="width:${share ? Math.max(1, share * 100) : 0}%"></i></span><b>${html(value)}</b></li>`).join('')}</ul>`;
  const block = (title, content, note = '') => `<section class="stat-block"><h3>${title}</h3>${content}${note ? `<p class="tool-note">${note}</p>` : ''}</section>`;

  function statsMarkup() {
    const root = host.sosaRoot();
    if (cached.project !== project()) cached = { project: project() };
    if (!cached.stats || cached.root !== root) Object.assign(cached, { root, stats: treeStatistics(project(), root) });
    const stats = cached.stats;
    const known = ({ count }) => `sur ${plural(count, 'personne')}`;
    const most = Math.max(1, ...stats.periods.map(item => item.count));
    // An average over a handful of lives says nothing.
    const lifespans = stats.lifespans.filter(item => item.count >= 5);
    const longest = Math.max(1, ...lifespans.map(item => item.value));
    const names = list => list.length ? list.map(({ name, count }) => `${html(name)} <small>${count}</small>`).join(', ') : 'Aucun';
    const oldest = stats.oldest && project().people.get(stats.oldest.id);
    return `<div class="stat-tiles">
        ${tile(plural(stats.people, 'personne'), `${plural(stats.men, 'homme')}, ${plural(stats.women, 'femme')}`)}
        ${tile(plural(stats.families, 'famille'), stats.children.count ? `${decimal(stats.children.value, 1)} enfants connus en moyenne` : 'Aucun enfant connu', stats.children.most > 1 ? `Jusqu’à ${stats.children.most}` : '')}
        ${stats.weddingAge.men.count + stats.weddingAge.women.count ? tile(`${[stats.weddingAge.women.count && `${decimal(stats.weddingAge.women.value)} ans`, stats.weddingAge.men.count && `${decimal(stats.weddingAge.men.value)} ans`].filter(Boolean).join(' et ')}`,
    `au premier mariage ${stats.weddingAge.women.count && stats.weddingAge.men.count ? '(femmes, hommes)' : ''}`, `Sur ${stats.weddingAge.women.count} et ${stats.weddingAge.men.count} personnes`) : ''}
        ${oldest ? `<button type="button" class="stat-tile" data-open="${html(oldest.id)}"><strong>${stats.oldest.years} ans</strong><span>${html(oldest.name)}</span><small>La plus longue vie connue</small></button>` : ''}
      </div>
      <div class="stat-grid">
        ${stats.periods.length ? block('Naissances par quart de siècle', bars(stats.periods.map(({ from, count }) => ({ label: `${from} – ${from + 24}`, share: count / most, value: String(count) })))) : ''}
        <div>
          ${stats.coverage.length > 1 ? block(`Ancêtres trouvés de ${html(project().people.get(root).name)}`, bars(stats.coverage.slice(1).map(({ generation, found, possible }) => ({
    label: generation <= 4 ? generationName(generation) : `Génération ${generation}`, share: found / possible, value: `${found} sur ${possible}`,
  })))) : root ? '' : block('Ancêtres trouvés', '<p class="stat-names">Choisis la personne nº 1 dans la vue « Ancêtres » pour suivre tes recherches génération par génération.</p>')}
          ${lifespans.length ? block('Âge moyen au décès, selon le siècle de naissance', bars(lifespans.map(item => ({ label: `${item.century}e siècle`, share: item.value / longest, value: `${decimal(item.value)} ans`, title: known(item) }))),
    `En moyenne ${stats.lifespan.count ? decimal(stats.lifespan.value) : 0} ans, sur ${plural(stats.lifespan.count, 'personne')} aux deux dates connues. Les naissances trop récentes sont écartées.`) : ''}
          ${block('Fiches renseignées', bars(stats.complete.map(({ label: text, count }) => ({ label: text, share: count / stats.people, value: `${Math.round(count / stats.people * 100)} %`, title: `${count} sur ${stats.people}` }))))}
          ${block('Prénoms les plus donnés', `<p class="stat-names"><b>Femmes</b> ${names(stats.givenNames.women)}</p><p class="stat-names"><b>Hommes</b> ${names(stats.givenNames.men)}</p>`)}
        </div>
      </div>`;
  }

  /** The list on screen, for paper: { content, fileName }. */
  function listDocument() {
    const group = openKey === null ? null : openGroup();
    const tree = host.treeName();
    if (!group) {
      const list = visibleGroups();
      const title = `${kinds[kind][0]} · ${tree}`;
      const wide = kind === 'places';
      return { fileName: title, content: tableDocument(title, plural(list.length, kinds[kind][1], kinds[kind][2]), [kinds[kind][1].replace(/^./, char => char.toUpperCase()), ...wide ? ['Département ou région'] : [], 'Années', 'Personnes'],
        list.map(item => [label(item), ...wide ? [item.regions.join(' ; ')] : [], span(item), item.people.size])) };
    }
    const list = members();
    const title = `${label(group)}${eventKind && kind === 'places' ? ` (${eventKinds[eventKind].toLowerCase()})` : ''} · ${tree}`;
    return { fileName: title, content: tableDocument(title, plural(list.length, 'personne'), ['Nom', 'Naissance', 'Décès', kind === 'places' ? 'Événements' : 'Lieu de naissance', ...kind === 'names' ? ['Profession'] : []],
      list.map(({ person, events }) => [person.name, person.birth, person.death, kind === 'places' ? eventsText(events) : person.place, ...kind === 'names' ? [person.job] : []])) };
  }

  body.addEventListener('input', event => {
    if (!event.target.matches('[data-list-filter]')) return;
    query = event.target.value;
    shown = pageSize;
    setMarkup(body.querySelector('[data-list-rows]'), rowsMarkup());
  });
  body.addEventListener('change', event => {
    const { name, value } = event.target;
    if (name === 'list-kind') [kind, query, openKey] = [value, '', null];
    else if (name === 'event-kind') eventKind = value;
    else return;
    shown = pageSize;
    render();
    changed();
    body.scrollTop = 0;
    body.querySelector(`[name="${name}"]:checked`).focus();
  });
  body.addEventListener('click', event => {
    const target = event.target.closest('button');
    if (!target) return;
    if (target.hasAttribute('data-group')) {
      listScroll = body.scrollTop;
      [openKey, eventKind, shown] = [target.dataset.group, '', pageSize];
      render();
      changed();
      body.scrollTop = 0;
      body.querySelector('[data-list-back]').focus({ preventScroll: true });
    } else if (target.hasAttribute('data-list-back')) {
      const from = openKey;
      openKey = null;
      // Enough rows to come back to the one that was opened.
      shown = Math.max(pageSize, visibleGroups().findIndex(group => group.key === from) + pageSize);
      render();
      changed();
      body.scrollTop = listScroll;
      [...body.querySelectorAll('[data-group]')].find(row => row.dataset.group === from)?.focus({ preventScroll: true });
    } else if (target.hasAttribute('data-list-order')) {
      order = order === 'count' ? 'name' : 'count';
      render();
      changed();
      body.querySelector('[data-list-order]').focus();
    } else if (target.hasAttribute('data-list-more')) {
      const { scrollTop } = body;
      shown += pageSize * 3;
      render();
      body.scrollTop = scrollTop;
    }
  });

  return {
    listsMarkup, statsMarkup, listDocument,
    reset() { [openKey, query, shown] = [null, '', pageSize]; },
    /** The list on screen, as written in the address. */
    route: () => ({ kind, order, group: openKey, eventKind: openKey === null ? '' : eventKind }),
    show(next) { ({ kind, order, group: openKey = null, eventKind } = next); },
  };
}
