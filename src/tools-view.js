import { dateWords } from './date-words.js';
import { listText, locale, t, tn } from './i18n.js';
import { yearsText } from './dates.js';
import { createHistoryTab } from './history-view.js';
import { familyOverview } from './kinship.js';
import { createLeadsTab, isLeadKey } from './leads-view.js';
import { keyDates, weddingName } from './key-dates.js';
import { createLists } from './lists-view.js';
import { setMarkup } from './markup.js';
import { mergeError } from './merge.js';
import { searchPeople } from './person-search.js';
import { findRelationship } from './relationship.js';
import { checkTree } from './tree-checks.js';

const tabs = { dates: [t`Dates à fêter`, 'cake'], kinship: [t`Lien de parenté`, 'waypoints'], checks: [t`Vérification`, 'list-checks'], leads: [t`À chercher`, 'search'], lists: [t`Listes`, 'list'], stats: [t`Statistiques`, 'chart-no-axes-column'], history: [t`Historique`, 'history'] };
const pageSize = 60;

/**
 * The tools window: coming anniversaries, relationship between two people, checks of the tree, lists, figures and history.
 * host: { icon, html, getProject, lifespan, avatarTone, canEdit, openPerson, editPerson, showPath, loadIgnored, saveIgnored,
 *   sosaRoot, treeName, changed() after another screen of the window, mergePeople(ids), account, loadHistory, loadChange, undoChange,
 *   deathsOn(), openSearchSettings(), completeSoldier(match) }
 */
export function createTools(dialog, host) {
  const { icon, html } = host;
  const nav = dialog.querySelector('.editor-tabs');
  const body = dialog.querySelector('.tool-body');
  let tab = 'dates';
  let filter = 'celebrate';
  let shown = pageSize;
  let pair = { a: null, b: null };
  let cached = { project: null };
  let notice = '';
  const lists = createLists(body, host, () => render(), host.changed);

  const project = () => host.getProject();
  // Results are kept until the tree or the day changes.
  function results() {
    const day = new Date().toDateString();
    if (cached.project !== project() || cached.day !== day) cached = { project: project(), day };
    return cached;
  }
  const dates = () => results().dates ??= keyDates(project());
  const checks = () => results().checks ??= checkTree(project());
  const person = id => project().people.get(id);
  const word = (id, female, male, other) => ({ F: female, M: male })[person(id).sex] ?? other;
  const avatar = id => `<span class="avatar ${host.avatarTone(person(id))}" aria-hidden="true">${html(person(id).initials)}</span>`;
  const empty = (symbol, title, text) => `<div class="tool-empty">${icon(symbol)}<strong>${title}</strong><p>${text}</p></div>`;
  const more = total => total > shown ? `<button type="button" class="add-button" data-more>${t`Afficher la suite (${total - shown})`}</button>` : '';

  const history = createHistoryTab(host, { empty, refresh: () => { if (tab === 'history') refresh(); } });

  const leads = createLeadsTab(host, { empty, more, shown: () => shown, refresh: () => { if (tab === 'leads') refresh(); } });

  // --- Coming dates -------------------------------------------------------

  const filters = { celebrate: t`À fêter`, memory: t`En mémoire`, all: t`Tout` };

  function dateRow({ kind, living, people, next, years, round }) {
    const names = listText(people.map(id => person(id).name));
    const age = yearsText(years);
    const what = kind === 'wedding' ? [t`${age} de mariage`, weddingName(years)].filter(Boolean).join(' · ')
      : kind === 'death' ? word(people[0], t`Morte il y a ${age}`, t`Mort il y a ${age}`, t`Mort(e) il y a ${age}`)
        : living ? t`Fête ses ${age}` : word(people[0], t`Née il y a ${age}`, t`Né il y a ${age}`, t`Né(e) il y a ${age}`);
    const when = next.inDays === 0 ? t`Aujourd’hui` : next.inDays === 1 ? t`Demain` : next.inDays <= 30 ? t`Dans ${next.inDays} jours`
      : new Date(next.year, next.month - 1, next.day).toLocaleDateString(locale, { weekday: 'long' });
    return `<li><button type="button" class="date-row" data-open="${html(people[0])}">
      <span class="date-day"><strong>${next.day}</strong><small>${dateWords.short[next.month - 1]}</small></span>
      <span class="date-kind is-${living ? kind : 'memory'}">${icon(kind === 'wedding' ? 'gem' : kind === 'death' ? 'flower-2' : living ? 'cake' : 'baby')}</span>
      <span class="date-text"><strong>${html(names)}</strong><small>${html(what)}</small></span>
      ${round ? `<span class="date-round">${t`Compte rond`}</span>` : ''}
      <span class="date-when${next.inDays < 2 ? ' is-near' : ''}">${when}</span>
    </button></li>`;
  }

  function datesMarkup() {
    const list = dates().filter(item => filter === 'all' || item.living === (filter === 'celebrate'));
    const now = new Date();
    const group = ({ next }) => next.inDays === 0 ? t`Aujourd’hui` : next.inDays <= 7 ? t`Dans les 7 jours`
      : `${dateWords.months[next.month - 1]}${next.year === now.getFullYear() ? '' : ` ${next.year}`}`;
    let current = '';
    const rows = list.slice(0, shown).map(item => {
      const title = group(item);
      const heading = title === current ? '' : `${current ? '</ul>' : ''}<h3 class="tool-heading">${title}</h3><ul class="date-list">`;
      current = title;
      return heading + dateRow(item);
    }).join('');
    return `<div class="segmented tool-filter" role="radiogroup" aria-label="${t`Dates à afficher`}">${Object.entries(filters).map(([value, label]) =>
      `<label><input type="radio" name="date-filter" value="${value}"${value === filter ? ' checked' : ''}><span>${label}</span></label>`).join('')}</div>
      ${list.length ? `${rows}</ul>${more(list.length)}` : empty('cake', filter === 'memory' ? t`Aucune date à rappeler` : t`Aucune date à fêter`,
    t`Une date apparaît ici quand la fiche indique le jour et le mois. Une année seule ne suffit pas.`)}
      ${filter === 'memory' || !list.length ? '' : `<p class="tool-note">${t`Une personne sans décès indiqué est supposée vivante jusqu’à 110 ans.`}</p>`}`;
  }

  // --- Relationship -------------------------------------------------------

  const node = (id, edge = false) => id ? `<button type="button" class="kin-node${edge ? ' is-edge' : ''}" data-open="${html(id)}">
      ${avatar(id)}<span><strong>${html(person(id).name)}</strong><small>${html(host.lifespan(person(id)) || t`Dates inconnues`)}</small></span></button>`
    : `<span class="kin-node is-unknown">${t`Parents non renseignés`}</span>`;

  function diagram({ link, steps }) {
    const { a, b } = pair;
    const edge = id => id === a || id === b;
    if (!link) {
      return `<ol class="kin-chain">${steps.map(({ id, role }) => `<li>${role ? `<span class="kin-role">${html(role)}</span>` : ''}${node(id, edge(id))}</li>`).join('')}</ol>`;
    }
    const column = ids => `<ol class="kin-chain">${ids.map(id => `<li>${node(id, edge(id))}</li>`).join('')}</ol>`;
    if (!link.up || !link.down) return column([link.ancestors[0], ...link.sideA, ...link.sideB]);
    return `<div class="kin-tree"><p class="kin-caption">${link.ancestors.length > 1 ? t`Ancêtres communs` : t`Ancêtre commun`}</p>
      <div class="kin-top">${link.ancestors.map(id => node(id)).join('')}</div>
      <div class="kin-sides">${column(link.sideB)}${column(link.sideA)}</div></div>`;
  }

  function relationMarkup() {
    const { a, b } = pair;
    if (!a || !b) return empty('waypoints', t`Choisis deux personnes`, t`Rameau cherche leurs ancêtres communs, ou les mariages qui les relient.`);
    const found = results().relation?.key === `${a} ${b}` ? results().relation.value : findRelationship(project(), a, b);
    results().relation = { key: `${a} ${b}`, value: found };
    if (!found) return empty('waypoints', t`Aucun lien trouvé`, t`Rien ne relie ${html(person(a).name)} et ${html(person(b).name)} dans cet arbre.`);
    if (found.type === 'same') return empty('user', t`C’est la même personne`, t`Choisis deux personnes différentes.`);
    const back = found.type === 'chain' ? null : findRelationship(project(), b, a);
    const facts = [back && t`Dans l’autre sens : ${back.sentence}`, found.detail,
      ...found.details ?? [],
      ...found.others.map(other => other.ancestors.length
        ? t`Autre lien : ${other.title}, par ${listText(other.ancestors.map(id => person(id).name))}.` : t`Aussi : ${other.title}.`)].filter(Boolean);
    return `<div class="kin-result"><div><p class="kin-sentence">${html(found.sentence)}</p>${facts.map(text => `<p>${html(text)}</p>`).join('')}</div>
        <button type="button" class="secondary" data-path>${icon('network')} ${t`Voir dans l’arbre`}</button></div>
      ${diagram(found)}`;
  }

  function picker(side, label) {
    const id = pair[side];
    return `<div class="kin-picker"><label for="kin-${side}">${label}</label>
      <div class="link-search">${id ? avatar(id) : icon('search')}<input id="kin-${side}" data-side="${side}" type="search" role="combobox" aria-expanded="false"
        aria-autocomplete="list" aria-controls="kin-${side}-results" placeholder="${t`Nom ou prénom…`}" autocomplete="off" value="${html(id ? person(id).name : '')}"></div>
      <ul id="kin-${side}-results" class="kin-options" role="listbox" aria-label="${t`Personnes trouvées`}" hidden></ul></div>`;
  }

  const kinshipMarkup = () => `<div class="kin-form">${picker('b', t`Qui est`)}
      <button type="button" class="icon-button" data-swap aria-label="${t`Inverser les deux personnes`}" title="${t`Inverser`}">${icon('arrow-left-right')}</button>
      ${picker('a', t`pour`)}</div>
    <div id="kin-result" aria-live="polite">${relationMarkup()}</div>`;

  function renderOptions(input) {
    const list = body.querySelector(`#kin-${input.dataset.side}-results`);
    const { matches } = searchPeople(project().people.values(), input.value, 7);
    list.innerHTML = matches.map((match, index) => `<li role="option" id="kin-option-${index}" aria-selected="${!index}" data-pick="${html(match.id)}">
      <strong>${html(match.name)}</strong><small>${html([host.lifespan(match), match.place].filter(Boolean).join(' · '))}</small></li>`).join('')
      || `<li class="link-hint">${t`Personne de ce nom dans l’arbre.`}</li>`;
    toggleOptions(input, Boolean(input.value.trim()));
  }
  function toggleOptions(input, open) {
    body.querySelector(`#kin-${input.dataset.side}-results`).hidden = !open;
    input.setAttribute('aria-expanded', String(open));
    if (open && body.querySelector('[data-pick]')) input.setAttribute('aria-activedescendant', 'kin-option-0');
    else input.removeAttribute('aria-activedescendant');
  }
  function pick(side, id) {
    pair[side] = id;
    render();
    host.changed();
    const missing = !pair.b ? 'b' : !pair.a ? 'a' : '';
    if (missing) body.querySelector(`#kin-${missing}`).focus();
    else body.querySelector('[data-path]')?.focus({ preventScroll: true });
  }

  // --- Checks -------------------------------------------------------------

  function pending() {
    const ignored = new Set(host.loadIgnored());
    const { duplicates, issues } = checks();
    const keep = list => list.filter(item => !ignored.has(item.key));
    const kept = { duplicates: keep(duplicates), issues: keep(issues) };
    return { ...kept, ignored: duplicates.length + issues.length - kept.duplicates.length - kept.issues.length };
  }

  function duplicateCard({ key, people, reasons }) {
    const side = id => {
      const { origins, unions } = familyOverview(project(), id);
      const names = ids => listText(ids.map(other => person(other).name));
      const lines = [host.lifespan(person(id)) || t`Dates inconnues`, person(id).place,
        origins.some(item => item.parents.length) && t`Parents : ${names(origins.flatMap(item => item.parents))}`,
        unions.some(item => item.partners.length) && t`Avec : ${names(unions.flatMap(item => item.partners))}`].filter(Boolean);
      return `<button type="button" class="twin" data-open="${html(id)}"><strong>${html(person(id).name)}</strong>${lines.map(line => `<small>${html(line)}</small>`).join('')}</button>`;
    };
    return `<li class="check-card"><div class="twins">${people.map(side).join('')}</div>
      <div class="check-foot"><p>${html(`${reasons.join(', ')}.`.replace(/^./, char => char.toUpperCase()))}</p>
      <button type="button" class="section-edit is-quiet" data-ignore="${html(key)}">${t`Deux personnes différentes`}</button>
      ${host.canEdit() && !mergeError(project(), ...people) ? `<button type="button" class="secondary" data-merge="${html(key)}">${icon('merge')} ${t`Fusionner…`}</button>` : ''}</div></li>`;
  }

  function issueCard({ key, level, title, detail, people, section }) {
    return `<li class="check-card is-${level}"><span class="check-icon">${icon(level === 'error' ? 'circle-alert' : 'triangle-alert')}</span>
      <div class="check-text"><strong>${html(title)}</strong><p>${html(detail)}</p>
        <p class="check-people">${[...new Set(people)].map(id => `<button type="button" class="inline-link" data-open="${html(id)}">${html(person(id).name)}</button>`).join(' ')}</p></div>
      <div class="check-actions">${host.canEdit() && people.length === 1 && section
    ? `<button type="button" class="section-edit" data-fix="${html(people[0])}" data-section="${section}">${icon('pencil')} ${t`Corriger`}</button>` : ''}
        <button type="button" class="section-edit is-quiet" data-ignore="${html(key)}">${t`Ignorer`}</button></div></li>`;
  }

  const noticeMarkup = () => notice ? `<p class="tool-notice" role="status">${html(notice)} <button type="button" class="link-button" data-tab="history">${t`Voir l’historique pour annuler`}</button></p>` : '';

  function checksMarkup() {
    const { duplicates, issues, ignored } = pending();
    const section = (title, text, items, render) => items.length ? `<h3 class="tool-heading">${title} (${items.length})</h3><p class="tool-note">${text}</p>
      <ul class="check-list">${items.slice(0, shown).map(render).join('')}</ul>${more(items.length)}` : '';
    return `${noticeMarkup()}
      ${duplicates.length + issues.length ? '' : empty('circle-check', t`Rien à signaler`, t`Aucun doublon ni date impossible dans cet arbre.`)}
      ${section(t`Doublons possibles`, t`La même personne semble avoir deux fiches. Compare-les, puis fusionne-les si c’est bien elle.`, duplicates, duplicateCard)}
      ${section(t`Incohérences`, t`Dates ou liens impossibles, ou très improbables. Les dates approximatives sont prises avec leur marge.`, issues, issueCard)}
      ${ignored ? `<p class="tool-note">${tn(ignored, '{n} signalement ignoré', '{n} signalements ignorés')}. <button type="button" class="link-button" data-restore>${t`Réafficher`}</button></p>` : ''}`;
  }

  // --- Window -------------------------------------------------------------

  function renderTabs() {
    const { duplicates, issues } = pending();
    const count = { checks: duplicates.length + issues.length };
    // Only the people who can change the whole tree see its history.
    nav.innerHTML = Object.entries(tabs).filter(([id]) => id !== 'history' || host.canEdit()).map(([id, [label, symbol]]) =>
      `<button type="button" data-tab="${id}" aria-current="${id === tab}">${icon(symbol)} ${label}${count[id] ? ` <small>${count[id]}</small>` : ''}</button>`).join('');
    // On a narrow screen the strip scrolls: bring the current tab into it.
    const current = nav.querySelector('[aria-current="true"]');
    if (current) nav.scrollLeft = current.offsetLeft - nav.offsetLeft - 24;
  }
  function render() {
    for (const side of ['a', 'b']) if (!person(pair[side])) pair[side] = null;
    renderTabs();
    setMarkup(body, tab === 'dates' ? datesMarkup() : tab === 'kinship' ? kinshipMarkup() : tab === 'lists' ? lists.listsMarkup() : tab === 'stats' ? lists.statsMarkup() : tab === 'history' ? history.markup() : tab === 'leads' ? noticeMarkup() + leads.markup() : checksMarkup());
  }
  function refresh() {
    if (!dialog.open) return;
    const { scrollTop } = body;
    const { change, undo } = body.contains(document.activeElement) ? document.activeElement.dataset : {};
    render();
    body.scrollTop = scrollTop;
    // Keep the keyboard where it was in the history, whose rows are redrawn as they load.
    if (change ?? undo) body.querySelector(`[data-change="${change ?? undo}"]`)?.focus({ preventScroll: true });
  }
  function open(next = tab, people = null) {
    if (next !== tab) notice = '';
    if (!dialog.open || next !== tab) lists.reset();
    tab = next;
    shown = pageSize;
    if (tab === 'history') history.load();
    if (people) pair = { a: null, b: null, ...people };
    display();
  }
  function display() {
    if (!dialog.open) dialog.showModal();
    render();
    host.changed();
    body.scrollTop = 0;
    if (tab === 'kinship') body.querySelector(`#kin-${pair.a && !pair.b ? 'b' : 'a'}`).focus();
    else nav.querySelector('[aria-current="true"]').focus({ preventScroll: true, focusVisible: false });
  }

  nav.addEventListener('click', event => {
    const button = event.target.closest('[data-tab]');
    if (button) open(button.dataset.tab, button.dataset.tab === 'kinship' && !pair.a && !pair.b ? { a: host.activePerson() } : null);
  });
  dialog.addEventListener('click', event => {
    if (event.target === dialog || event.target.closest('[data-close]')) return dialog.close();
    const target = event.target.closest('button, [data-pick]');
    if (!target) return;
    const { open: id, pick: choice, ignore, fix, section } = target.dataset;
    if (tab === 'history' && history.click(target) || tab === 'leads' && leads.click(target)) return;
    if (choice) pick(target.closest('.kin-picker').querySelector('input').dataset.side, choice);
    else if (id) host.openPerson(id);
    else if (target.dataset.tab && body.contains(target)) open(target.dataset.tab);
    else if (target.dataset.merge) host.mergePeople(checks().duplicates.find(item => item.key === target.dataset.merge).people);
    else if (fix) host.editPerson(fix, section);
    else if (ignore) {
      host.saveIgnored([...new Set([...host.loadIgnored(), ignore])]);
      refresh();
      nav.querySelector('[aria-current="true"]').focus({ preventScroll: true });
    } else if (target.matches('[data-restore]')) {
      host.saveIgnored(host.loadIgnored().filter(isLeadKey));
      refresh();
    } else if (target.matches('[data-more]')) {
      shown += pageSize * 4;
      refresh();
    } else if (target.matches('[data-swap]')) {
      pair = { a: pair.b, b: pair.a };
      render();
      host.changed();
      body.querySelector('[data-swap]').focus();
    } else if (target.matches('[data-path]')) {
      dialog.close();
      host.showPath(pair.a, pair.b);
    }
  });
  body.addEventListener('change', event => {
    if (event.target.name !== 'date-filter') return;
    filter = event.target.value;
    shown = pageSize;
    render();
    host.changed();
    body.querySelector('[name="date-filter"]:checked').focus();
  });
  body.addEventListener('focusin', event => { if (event.target.matches('[data-side]')) event.target.select(); });
  body.addEventListener('input', event => { if (event.target.matches('[data-side]')) renderOptions(event.target); });
  body.addEventListener('mousedown', event => { if (event.target.closest('[data-pick]')) event.preventDefault(); });
  body.addEventListener('focusout', event => {
    if (!event.target.matches('[data-side]') || !event.target.isConnected) return;
    toggleOptions(event.target, false);
    event.target.value = person(pair[event.target.dataset.side])?.name ?? '';
  });
  body.addEventListener('keydown', event => {
    const input = event.target;
    if (!input.matches('[data-side]') || event.isComposing || input.getAttribute('aria-expanded') !== 'true') return;
    const options = [...body.querySelectorAll(`#kin-${input.dataset.side}-results [data-pick]`)];
    const at = options.findIndex(option => option.getAttribute('aria-selected') === 'true');
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      toggleOptions(input, false);
    } else if (event.key === 'Enter' && options.length) {
      event.preventDefault();
      pick(input.dataset.side, options[Math.max(at, 0)].dataset.pick);
    } else if (options.length && ['ArrowDown', 'ArrowUp'].includes(event.key)) {
      event.preventDefault();
      const next = (at + (event.key === 'ArrowDown' ? 1 : -1) + options.length) % options.length;
      options.forEach((option, index) => option.setAttribute('aria-selected', String(index === next)));
      input.setAttribute('aria-activedescendant', options[next].id);
      options[next].scrollIntoView({ block: 'nearest' });
    }
  });

  return {
    open,
    /** The screen of the window, as written in the address, and the way back to it. */
    route: () => ({ name: 'tools', tab, ...tab === 'dates' ? { filter } : tab === 'kinship' ? { ...pair } : tab === 'lists' ? lists.route() : {} }),
    show(item) {
      notice = '';
      tab = item.tab === 'history' && !host.canEdit() ? 'dates' : item.tab;
      shown = pageSize;
      lists.reset();
      if (tab === 'dates') filter = item.filter ?? 'celebrate';
      if (tab === 'kinship') pair = { a: item.a ?? null, b: item.b ?? null };
      if (tab === 'lists') lists.show(item);
      if (tab === 'history') history.load();
      display();
    },
    /** Redraws the window after the tree changed underneath it; the message is shown in the checks and the leads. */
    refresh(message = notice) {
      notice = message;
      if (dialog.open && tab === 'history') history.reload();
      refresh();
    },
    close() { if (dialog.open) dialog.close(); },
    /** What to print when the window shows a list, or null. */
    printable: () => dialog.open && tab === 'lists' ? lists.listDocument() : null,
    /** Names celebrated today, for the button that opens the window. */
    today: () => dates().filter(item => item.living && item.next.inDays === 0).map(item => listText(item.people.map(id => person(id).name))),
  };
}
