import './style.css';
import { demo } from './demo.js';
import { branchNeighbors, initialBranch, visibleBranch } from './branch.js';
import { formatGedcomDate, gedcomFieldLabel, parseGedcom, readGedcom } from './gedcom.js';
import { cardDetailZoom, cardWidth, layoutTree, paintTree } from './tree.js';

const icons = import.meta.glob('/node_modules/lucide-static/icons/{sprout,search,settings-2,network,file-text,upload,rotate-ccw,scan,minus,plus,mouse-pointer-2,x,chevron-down,chevron-right}.svg', { eager: true, query: '?raw', import: 'default' });
const icon = name => icons[`/node_modules/lucide-static/icons/${name}.svg`] || '';
const html = value => String(value ?? '').replace(/[&<>"']/g, char =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
const normalize = text => text.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLocaleLowerCase('fr');
const plural = (count, singular, multiple = singular + 's') => `${count} ${count === 1 ? singular : multiple}`;
const fields = {
  dates: ['Années de vie', p => p.birth && p.death ? `${p.birth} – ${p.death}` : p.birth ? `Né(e) en ${p.birth}` : p.death ? `Décès en ${p.death}` : ''],
  place: ['Lieu de naissance', p => p.place],
  job: ['Profession', p => p.job],
  residence: ['Résidence', p => p.residence],
  sex: ['Sexe', p => ({ M: 'Masculin', F: 'Féminin', X: 'Autre', U: 'Inconnu' })[p.sex] || p.sex],
};
const defaultFields = ['dates'];
const preferenceKeys = {
  fields: 'rameau-fields',
  legacyFields: 'geneal-fields',
  legacySidebar: 'rameau-sidebar-collapsed',
};
let preferences = [...defaultFields];
try {
  const saved = JSON.parse(localStorage.getItem(preferenceKeys.fields) ?? localStorage.getItem(preferenceKeys.legacyFields));
  if (Array.isArray(saved)) preferences = saved.filter(field => Object.hasOwn(fields, field));
} catch { /* Local storage may be unavailable. */ }

document.querySelector('#app').innerHTML = `
  <header class="topbar">
    <div class="brand"><div class="brand-icon">${icon('sprout')}</div><span>Rameau<span class="brand-dot">.</span></span></div>
    <div class="search-wrap"><label class="search">${icon('search')}<input id="search" type="search" aria-label="Rechercher par nom ou prénom" aria-controls="results" placeholder="Rechercher un nom, un prénom…" autocomplete="off"><kbd>/</kbd></label><div id="results" hidden></div></div>
    <div class="topbar-actions">
      <button id="import" class="import">${icon('upload')} Importer un fichier</button>
      <input id="file" type="file" accept=".ged,.gedcom,text/plain" hidden>
      <button class="settings secondary" id="settings" aria-label="Réglages">${icon('settings-2')} <span>Réglages</span></button>
    </div>
  </header>
    <main>
      <div class="tree-header">
        <div class="tree-heading">
          <h1>Arbre généalogique</h1>
          <p id="summary"></p>
          <div class="source-row">
            ${icon('file-text')} <span id="filename"></span>
            <button id="demo" class="text-button" hidden>${icon('rotate-ccw')} Revenir à l’exemple</button>
          </div>
          <p id="file-status" role="status"></p>
        </div>
        <div class="tree-controls">
          <div class="view-switch" role="group" aria-label="Vue de l’arbre">
            <button id="branch-view" type="button" aria-pressed="true">Vue centrée</button>
            <button id="full-view" type="button" aria-pressed="false">Arbre complet</button>
          </div>
          <button id="fit" class="secondary">${icon('scan')} <span>Recentrer</span></button>
        </div>
      </div>
      <div class="viewport" id="viewport" aria-label="Arbre généalogique interactif">
        <canvas aria-hidden="true"></canvas>
        <div class="cards"></div>
        <div class="legend"><span><i></i> Filiation</span><span><i></i> Couple / coparents</span></div>
        <div class="zoom" aria-label="Contrôles du zoom">
          <button id="out" title="Dézoomer" aria-label="Dézoomer">${icon('minus')}</button>
          <output id="percentage"></output>
          <button id="in" title="Zoomer" aria-label="Zoomer">${icon('plus')}</button>
        </div>
      </div>
      <footer>${icon('mouse-pointer-2')} <span class="touchpad-hint">Pavé tactile · Deux doigts pour déplacer l’arbre, pincez pour zoomer.</span><span class="touch-hint">Touchez une fiche pour voir ses informations.</span></footer>
    </main>
  <dialog id="settings-dialog" aria-labelledby="settings-title">
    <div class="dialog-header"><h2 id="settings-title">Réglages</h2><form method="dialog"><button class="icon-button" aria-label="Fermer">${icon('x')}</button></form></div>
    <h3>Fiches repliées</h3>
    <p>Choisissez les informations à afficher sous le nom de chaque personne.</p>
    <div id="choices"></div>
    <p id="settings-status" role="status"></p>
    <form method="dialog" class="dialog-footer">
      <button id="reset-settings" type="button" class="secondary">Réinitialiser mes réglages</button>
      <button class="import">Terminé</button>
    </form>
  </dialog>`;

const $ = selector => document.querySelector(selector);
const viewport = $('#viewport');
const canvas = $('canvas');
const cards = $('.cards');
const search = $('#search');
const results = $('#results');
const dialog = $('#settings-dialog');

let data, layout, cardHeight, selected, focused, searchMatches;
let rootId, visible, mode = 'branch';
const branchDirections = {
  ancestors: ['Parents', 'Afficher les parents de'],
  descendants: ['Enfants et partenaires', 'Afficher les enfants et partenaires de'],
};
const mountedCards = new Map();
let view = { x: 0, y: 0, zoom: 1 };
let importVersion = 0;

function setData(next, filename, isDemo) {
  data = next;
  selected = focused = null;
  search.value = '';
  results.hidden = true;
  $('#filename').textContent = filename;
  $('#demo').hidden = isDemo;
  const first = [...data.people.values()].find(person => {
    const families = [...person.families];
    return families.some(family => family.children.has(person.id)) &&
      families.some(family => family.parents.has(person.id) && family.children.size);
  });
  setBranchRoot(first?.id ?? data.people.keys().next().value);
}

function setBranchRoot(id) {
  rootId = id;
  visible = initialBranch(data, id);
  setMode('branch');
}

function setMode(next) {
  mode = next;
  selected = focused = null;
  $('#branch-view').setAttribute('aria-pressed', mode === 'branch');
  $('#full-view').setAttribute('aria-pressed', mode === 'full');
  rebuild();
  fit();
}

function rebuild() {
  cardHeight = 80 + Math.max(0, preferences.length - 1) * 17;
  layout = layoutTree(mode === 'branch' ? visibleBranch(data, visible) : data, cardHeight);
  $('#summary').textContent = mode === 'branch'
    ? `${data.people.get(rootId).name} · ${visible.size} sur ${plural(data.people.size, 'personne')}`
    : [
      plural(data.people.size, 'personne'), plural(layout.generations, 'génération'), plural(data.families.size, 'famille'),
    ].join('  ·  ');
  mountedCards.clear();
  cards.replaceChildren();
}

const vitalEvents = ['BIRT', 'CHR', 'BAPM', 'DEAT', 'BURI'];
const familyReferences = new Set(['FAMC', 'FAMS']);
const familyMemberTags = new Set(['HUSB', 'WIFE', 'PART', 'CHIL']);

function profile(person, branchControls) {
  function personLink(relative, role = '') {
    return `<button type="button" class="person-link" data-jump="${html(relative.id)}">
      ${role ? `<span class="relative-role">${html(role)}</span>` : ''}
      <span class="relative-name">${html(relative.name)}</span>${icon('chevron-right')}
    </button>`;
  }

  function details(nodes, visited = new Set()) {
    return nodes.map(node => {
      const target = data.records.get(node.value);
      const relative = data.people.get(node.value);
      const familyReference = familyReferences.has(node.tag);
      const reference = target && !['INDI', 'FAM'].includes(target.tag) && !visited.has(target.id) ? target : null;
      const children = reference ? [...node.children, ...reference.children] : node.children;
      let text = reference?.value || (reference ? '' : node.value);
      if (familyReference) text = 'Famille non renseignée';
      if (node.tag === 'NAME') text = text.replaceAll('/', ' ').replace(/ +/g, ' ').trim();
      if (node.tag === 'SEX') text = fields.sex[1]({ sex: text });
      if (node.tag === 'DATE') text = formatGedcomDate(text);
      if (text === 'Y' && ['DEAT', 'BIRT', 'MARR', 'DIV'].includes(node.tag)) text = 'Oui';
      return `<div class="datum"><dt>${html(gedcomFieldLabel(node))}</dt>
        ${relative && !familyReference ? `<dd>${personLink(relative)}</dd>` : text ? `<dd>${html(text)}</dd>` : ''}
        ${children.length ? `<dd><dl>${details(children, reference ? new Set([...visited, reference.id]) : visited)}</dl></dd>` : ''}
      </div>`;
    }).join('');
  }

  const events = vitalEvents.flatMap(tag => person.node.children.filter(node => node.tag === tag));
  const primaryName = person.node.children.find(node => node.tag === 'NAME');
  const information = person.node.children.filter(node => {
    if (vitalEvents.includes(node.tag)) return false;
    if (node === primaryName && person.name.length <= 65 && !node.children.length &&
      node.value.replaceAll('/', ' ').replace(/ +/g, ' ').trim() === person.name) return false;
    if (!familyReferences.has(node.tag)) return true;
    const family = data.families.get(node.value);
    return !family?.[node.tag === 'FAMC' ? 'children' : 'parents'].has(person.id);
  });
  const timeline = events.map(node => {
    const date = node.children.find(child => child.tag === 'DATE' && child.value && !child.children.length);
    const place = node.children.find(child => child.tag === 'PLAC' && child.value && !child.children.length);
    const extra = node.children.filter(child => child !== date && child !== place);
    return `<li class="life-event">
      <div class="life-heading"><strong>${html(gedcomFieldLabel(node))}</strong>${date ? `<span>${html(formatGedcomDate(date.value))}</span>` : ''}</div>
      ${place ? `<div class="life-place">${html(place.value)}</div>` : ''}
      ${node.value && node.value !== 'Y' ? `<div class="life-place">${html(node.value)}</div>` : ''}
      ${extra.length ? `<dl>${details(extra)}</dl>` : ''}
    </li>`;
  }).join('');
  const familyDetails = [...person.families].map(family => {
    const origin = family.children.has(person.id);
    const nodes = family.node.children.filter(node => !familyMemberTags.has(node.tag));
    const links = person.node.children.filter(node => familyReferences.has(node.tag) && node.value === family.id &&
      family[node.tag === 'FAMC' ? 'children' : 'parents'].has(person.id));
    const extra = [...nodes, ...links.flatMap(link => link.children)];
    const members = [...new Set([...family.parents, ...family.children])].filter(id => id !== person.id).map(id => {
      const parent = family.parents.has(id);
      const role = parent ? (origin ? 'Parent' : 'Partenaire') : (origin ? 'Fratrie' : 'Enfant');
      return personLink(data.people.get(id), role);
    }).join('');
    return `<div class="family-group">
      <h4>${origin ? 'Famille d’origine' : 'Famille fondée'}</h4>
      ${members || '<p>Aucun autre membre renseigné.</p>'}
      ${extra.length ? `<dl>${details(extra)}</dl>` : ''}
    </div>`;
  }).join('');
  const centerAction = mode === 'full' || rootId !== person.id
    ? `<button type="button" class="branch-center secondary" data-center="${html(person.id)}">${icon('network')} Voir autour de cette personne</button>` : '';
  return `<div class="profile-content" tabindex="0" aria-label="Informations sur ${html(person.name)}">
      ${timeline ? `<section class="profile-section"><h3>Événements</h3><ol class="life-events">${timeline}</ol></section>` : ''}
      ${familyDetails ? `<section class="profile-section"><h3>Famille</h3>${familyDetails}</section>` : ''}
      ${information.length ? `<section class="profile-section"><h3>Autres informations</h3><dl>${details(information)}</dl></section>` : ''}
      ${!timeline && !familyDetails && !information.length ? '<p class="profile-empty">Aucune autre information dans le fichier.</p>' : ''}
    </div>
    ${centerAction || branchControls ? `<div class="profile-actions">${branchControls}${centerAction}</div>` : ''}`;
}

function cardMarkup(person) {
  const expanded = selected === person.id;
  const meta = expanded ? [] : preferences.map(field => fields[field][1](person)).filter(Boolean);
  const controls = mode === 'branch' ? Object.entries(branchDirections).map(([direction, [label, action]]) => {
    const hidden = [...branchNeighbors(data, person.id, direction)].filter(id => !visible.has(id)).length;
    return hidden ? `<button type="button" class="branch-expand ${direction}" data-extend="${direction}"
      aria-label="${html(`${action} ${person.name}`)}" title="${html(`${action} ${person.name}`)}">${icon('plus')} ${label} <span>${hidden}</span></button>` : '';
  }).join('') : '';
  return `<button class="card-toggle" type="button" aria-expanded="${expanded}" aria-label="${html(person.name)}"${expanded ? ' title="Replier la fiche"' : ''}>
      <span class="avatar ${person.sex === 'F' ? 'rose' : person.sex === 'M' ? 'sage' : 'neutral'}">${html(person.initials)}</span>
      <span class="card-text"><strong>${html(person.name)}</strong>${meta.map(text => `<small>${html(text)}</small>`).join('')}</span>
      <span class="chevron">${icon(expanded ? 'x' : 'chevron-down')}</span>
    </button>${expanded ? profile(person, controls) : controls}`;
}

function renderVisibleCards() {
  const margin = 180 / view.zoom;
  const left = -view.x / view.zoom - margin;
  const top = -view.y / view.zoom - margin;
  const right = left + viewport.clientWidth / view.zoom + 2 * margin;
  const bottom = top + viewport.clientHeight / view.zoom + 2 * margin;
  const fragment = document.createDocumentFragment();
  for (const [id, { x, y }] of layout.positions) {
    const visible = view.zoom >= cardDetailZoom && x + cardWidth >= left && x <= right && y + cardHeight >= top && y <= bottom;
    const existing = mountedCards.get(id);
    if (!visible && id !== selected && id !== focused) {
      existing?.remove();
      mountedCards.delete(id);
      continue;
    }
    if (existing) continue;
    const card = document.createElement('article');
    card.dataset.person = id;
    card.className = 'person-card';
    card.style.cssText = `left:${x}px;top:${y}px;--card-height:${cardHeight}px;--card-width:${cardWidth}px`;
    mountedCards.set(id, card);
    updateCard(id);
    fragment.append(card);
  }
  cards.append(fragment);
}

function updateCard(id) {
  const card = mountedCards.get(id);
  if (!card) return;
  card.classList.toggle('expanded', id === selected);
  card.classList.toggle('focused', id === focused);
  card.classList.toggle('branch-root', mode === 'branch' && id === rootId);
  card.innerHTML = cardMarkup(data.people.get(id));
}

function findPerson(id) {
  if (mode === 'branch' && id !== rootId) setBranchRoot(id);
  openPerson(id, true, mode === 'full');
}

function extendBranch(id, direction) {
  const before = layout.positions.get(id);
  const added = [...branchNeighbors(data, id, direction)].filter(relative => !visible.has(relative));
  if (!added.length) return;
  for (const relative of added) visible.add(relative);
  rebuild();
  const after = layout.positions.get(id);
  view.x += (before.x - after.x) * view.zoom;
  view.y += (before.y - after.y) * view.zoom;
  const points = added.map(relative => layout.positions.get(relative));
  const nearest = points.reduce((best, point) => Math.abs(point.x - after.x) < Math.abs(best.x - after.x) ? point : best);
  const targetX = (nearest.x + cardWidth / 2) * view.zoom + view.x;
  const targetY = (nearest.y + cardHeight / 2) * view.zoom + view.y;
  if (targetX < 40 || targetX > viewport.clientWidth - 40) {
    view.x = viewport.clientWidth / 2 - ((after.x + nearest.x + cardWidth) / 2) * view.zoom;
  }
  if (targetY < 48 || targetY > viewport.clientHeight - 55) {
    view.y = viewport.clientHeight / 2 - ((after.y + nearest.y + cardHeight) / 2) * view.zoom;
  }
  const availableX = viewport.clientWidth - layout.width * view.zoom - 24;
  if (availableX >= 24) view.x = Math.max(24, Math.min(view.x, availableX));
  const availableY = viewport.clientHeight - layout.height * view.zoom - 54;
  if (availableY >= 30) view.y = Math.max(30, Math.min(view.y, availableY));
  draw();
  const card = mountedCards.get(id);
  (card?.querySelector(`[data-extend="${direction}"]`) ?? card?.querySelector('.card-toggle'))?.focus({ preventScroll: true });
}

const profileWidth = 398;
const profileInset = 14;
const profileBottomSpace = 62;

function openPerson(id, expanded, center) {
  const previous = new Set([selected, focused, id]);
  selected = expanded ? id : null;
  focused = id;
  for (const changed of previous) updateCard(changed);

  const position = layout.positions.get(id);
  const refocus = center || (expanded && view.zoom < 0.8);
  if (refocus) {
    view.zoom = 1;
    const width = expanded ? Math.min(profileWidth, viewport.clientWidth - 2 * profileInset) : cardWidth;
    view.x = (viewport.clientWidth - width) / 2 - position.x;
    view.y = viewport.clientHeight * (expanded ? 0.16 : 0.48) - position.y;
  }
  draw();
  const card = mountedCards.get(id);
  if (expanded && card) {
    const bounds = viewport.getBoundingClientRect();
    const sheet = card.getBoundingClientRect();
    const left = sheet.left - bounds.left - viewport.clientLeft;
    const top = sheet.top - bounds.top - viewport.clientTop;
    view.x += Math.max(profileInset - left, Math.min(0, viewport.clientWidth - profileInset - left - sheet.width));
    view.y += Math.max(profileInset - top, Math.min(0, viewport.clientHeight - profileBottomSpace - top - sheet.height));
    draw();
  }
  card?.querySelector('.card-toggle')?.focus({ preventScroll: true });
}

function draw() {
  cards.style.transform = `translate(${view.x}px, ${view.y}px) scale(${view.zoom})`;
  if (selected) {
    cards.style.setProperty('--profile-width', `${Math.min(profileWidth, (viewport.clientWidth - 2 * profileInset) / view.zoom)}px`);
    cards.style.setProperty('--profile-height', `${Math.min(520, (viewport.clientHeight - profileBottomSpace - profileInset) / view.zoom)}px`);
  }
  const familyIds = new Set([...(data.people.get(selected)?.families || [])].map(family => family.id));
  paintTree(canvas, layout, view, familyIds, cardHeight);
  renderVisibleCards();
  $('#percentage').textContent = `${Math.round(view.zoom * 100)} %`;
}

let pendingFrame = null;
function scheduleDraw() {
  if (pendingFrame !== null) return;
  pendingFrame = requestAnimationFrame(() => {
    pendingFrame = null;
    draw();
  });
}

function fit() {
  const width = viewport.clientWidth;
  const height = viewport.clientHeight;
  view.zoom = Math.min(1, Math.max(Number.EPSILON, Math.min((width - 48) / layout.width, (height - 110) / layout.height)));
  view.x = (width - layout.width * view.zoom) / 2;
  view.y = (height - layout.height * view.zoom) / 2 - 14;
  if (mode === 'branch' && view.zoom < 0.72) {
    const root = layout.positions.get(rootId);
    view.zoom = 0.72;
    view.x = width / 2 - (root.x + cardWidth / 2) * view.zoom;
    view.y = height / 2 - (root.y + cardHeight / 2) * view.zoom;
  }
  draw();
}

function zoom(multiplier, x = viewport.clientWidth / 2, y = viewport.clientHeight / 2) {
  const next = Math.max(Math.min(0.01, view.zoom), Math.min(2.5, view.zoom * multiplier));
  view.x = x - (x - view.x) * next / view.zoom;
  view.y = y - (y - view.y) * next / view.zoom;
  view.zoom = next;
  scheduleDraw();
}

$('#fit').onclick = fit;
$('#branch-view').onclick = () => {
  if (mode === 'branch') return;
  if (focused && focused !== rootId) setBranchRoot(focused);
  else setMode('branch');
};
$('#full-view').onclick = () => { if (mode !== 'full') setMode('full'); };
$('#in').onclick = () => zoom(1.2);
$('#out').onclick = () => zoom(1 / 1.2);
function zoomAtPointer(event, multiplier) {
  const rect = viewport.getBoundingClientRect();
  zoom(multiplier, event.clientX - rect.left - viewport.clientLeft,
    event.clientY - rect.top - viewport.clientTop);
}

let pinchScale = null;
viewport.addEventListener('wheel', event => {
  if (!event.ctrlKey && event.target.closest('.profile-content')) return;
  event.preventDefault();
  const mode = event.deltaMode;
  const dx = event.deltaX * (mode === 1 ? 16 : mode === 2 ? viewport.clientWidth : 1);
  const dy = event.deltaY * (mode === 1 ? 16 : mode === 2 ? viewport.clientHeight : 1);
  if (event.ctrlKey) {
    if (pinchScale === null) zoomAtPointer(event, Math.exp(-dy * 0.004));
    return;
  }
  view.x -= dx;
  view.y -= dy;
  scheduleDraw();
}, { passive: false });

// Safari reports a cumulative scale through native gesture events.
viewport.addEventListener('gesturestart', event => {
  event.preventDefault();
  pinchScale = 1;
}, { passive: false });
viewport.addEventListener('gesturechange', event => {
  if (pinchScale === null || !Number.isFinite(event.scale) || event.scale <= 0) return;
  event.preventDefault();
  zoomAtPointer(event, event.scale / pinchScale);
  pinchScale = event.scale;
}, { passive: false });
viewport.addEventListener('gestureend', event => {
  if (pinchScale === null) return;
  event.preventDefault();
  pinchScale = null;
}, { passive: false });

let drag;
viewport.addEventListener('pointerdown', event => {
  if (event.button !== 0 || event.target.closest('button, .person-card, .zoom, .legend')) return;
  drag = { x: event.clientX - view.x, y: event.clientY - view.y, id: event.pointerId };
  viewport.setPointerCapture(event.pointerId);
  viewport.classList.add('dragging');
});
viewport.addEventListener('pointermove', event => {
  if (drag?.id !== event.pointerId) return;
  view.x = event.clientX - drag.x;
  view.y = event.clientY - drag.y;
  scheduleDraw();
});
for (const name of ['pointerup', 'pointercancel', 'lostpointercapture']) {
  viewport.addEventListener(name, () => {
    drag = null;
    viewport.classList.remove('dragging');
  });
}
cards.addEventListener('click', event => {
  const extend = event.target.closest('[data-extend]');
  if (extend) return extendBranch(extend.closest('[data-person]').dataset.person, extend.dataset.extend);
  const center = event.target.closest('[data-center]');
  if (center) {
    setBranchRoot(center.dataset.center);
    return mountedCards.get(rootId)?.querySelector('.card-toggle')?.focus({ preventScroll: true });
  }
  const jump = event.target.closest('[data-jump]');
  if (jump) return findPerson(jump.dataset.jump);
  const toggle = event.target.closest('.card-toggle');
  if (toggle) {
    const id = toggle.closest('[data-person]').dataset.person;
    openPerson(id, selected !== id, false);
  }
});

search.addEventListener('input', () => {
  const query = normalize(search.value).trim().split(/\s+/).filter(Boolean);
  results.hidden = !query.length;
  searchMatches = [];
  if (query.length) {
    for (const person of data.people.values()) {
      if (query.every(term => normalize(person.aliases).includes(term))) searchMatches.push(person);
      if (searchMatches.length === 10) break;
    }
  }
  results.innerHTML = searchMatches.length ? searchMatches.map(person =>
    `<button data-result="${html(person.id)}"><strong>${html(person.name)}</strong><small>${html(fields.dates[1](person))}</small></button>`).join('') :
    '<p>Aucune personne trouvée.</p>';
});
search.addEventListener('keydown', event => {
  if (event.key === 'Enter' && !results.hidden && searchMatches?.length) {
    results.hidden = true;
    findPerson(searchMatches[0].id);
  }
  if (event.key === 'Escape') results.hidden = true;
  if (event.key === 'ArrowDown' && !results.hidden) {
    event.preventDefault();
    results.querySelector('button')?.focus();
  }
});
results.addEventListener('click', event => {
  const result = event.target.closest('[data-result]');
  if (!result) return;
  search.value = data.people.get(result.dataset.result).name;
  results.hidden = true;
  findPerson(result.dataset.result);
});
document.addEventListener('click', event => {
  if (!event.target.closest('.search-wrap')) results.hidden = true;
});
document.addEventListener('keydown', event => {
  if (event.key === '/' && !dialog.open && !event.target.matches('input, textarea, [contenteditable]')) {
    event.preventDefault();
    search.focus();
  }
  if (event.key === 'Escape' && event.target.closest('.person-card') && selected) openPerson(selected, false, false);
});

const fileInput = $('#file');
$('#import').onclick = () => fileInput.click();
fileInput.addEventListener('change', async () => {
  const [file] = fileInput.files;
  fileInput.value = '';
  if (!file) return;
  const current = ++importVersion;
  $('#file-status').textContent = 'Lecture du fichier…';
  try {
    const project = await readGedcom(file);
    if (current !== importVersion) return;
    setData(project, file.name, false);
    $('#file-status').textContent = '';
  } catch (error) {
    if (current === importVersion) $('#file-status').textContent = error.message || 'Impossible de lire ce fichier.';
  }
});
function loadDemo() {
  importVersion++;
  $('#file-status').textContent = '';
  setData(parseGedcom(demo), 'Famille Moreau', true);
}
$('#demo').onclick = loadDemo;
function renderSettings() {
  $('#choices').innerHTML = Object.entries(fields).map(([field, [label]]) =>
    `<label class="choice"><span>${label}</span><input type="checkbox" value="${field}" ${preferences.includes(field) ? 'checked' : ''}></label>`).join('');
}
$('#settings').onclick = () => {
  $('#settings-status').textContent = '';
  renderSettings();
  dialog.showModal();
};
$('#choices').addEventListener('change', () => {
  $('#settings-status').textContent = '';
  preferences = [...$('#choices').querySelectorAll('input:checked')].map(input => input.value);
  try { localStorage.setItem(preferenceKeys.fields, JSON.stringify(preferences)); } catch { /* Browser storage is optional. */ }
  rebuild();
  draw();
});
$('#reset-settings').addEventListener('click', () => {
  preferences = [...defaultFields];
  try {
    for (const key of Object.values(preferenceKeys)) localStorage.removeItem(key);
  } catch { /* Browser storage is optional. */ }
  renderSettings();
  rebuild();
  draw();
  $('#settings-status').textContent = 'Réglages réinitialisés.';
});
loadDemo();
let viewportWidth = viewport.clientWidth;
let viewportHeight = viewport.clientHeight;
new ResizeObserver(() => {
  const { clientWidth, clientHeight } = viewport;
  view.x += (clientWidth - viewportWidth) / 2;
  view.y += (clientHeight - viewportHeight) / 2;
  viewportWidth = clientWidth;
  viewportHeight = clientHeight;
  const ratio = window.devicePixelRatio || 1;
  canvas.width = Math.round(clientWidth * ratio);
  canvas.height = Math.round(clientHeight * ratio);
  draw();
}).observe(viewport);
