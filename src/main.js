import './style.css';
import { demo } from './demo.js';
import { fieldLabels, parseGedcom, readGedcom } from './gedcom.js';
import { cardDetailZoom, cardWidth, layoutTree, paintTree } from './tree.js';

const icons = import.meta.glob('/node_modules/lucide-static/icons/{sprout,search,settings-2,network,file-text,upload,rotate-ccw,shield-check,scan,minus,plus,mouse-pointer-2,x,chevron-up,chevron-down}.svg', { eager: true, query: '?raw', import: 'default' });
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
let preferences = ['dates'];
try {
  const saved = JSON.parse(localStorage.getItem('rameau-fields') ?? localStorage.getItem('geneal-fields'));
  if (Array.isArray(saved)) preferences = saved.filter(field => Object.hasOwn(fields, field));
} catch { /* Local storage may be unavailable. */ }

document.querySelector('#app').innerHTML = `
  <header class="topbar">
    <div class="brand"><div class="brand-icon">${icon('sprout')}</div><span>Rameau<span class="brand-dot">.</span></span></div>
    <div class="search-wrap"><label class="search">${icon('search')}<input id="search" type="search" aria-label="Rechercher par nom ou prénom" aria-controls="results" placeholder="Rechercher un nom, un prénom…" autocomplete="off"><kbd>/</kbd></label><div id="results" hidden></div></div>
    <button class="settings secondary" id="settings" aria-label="Réglages">${icon('settings-2')} <span>Réglages</span></button>
  </header>
  <div class="workspace">
    <aside class="sidebar">
      <div>
        <h2 class="eyebrow">Mon espace</h2>
        <div class="nav-active">${icon('network')} <span>Arbre généalogique</span></div>
        <div class="sidebar-rule"></div>
        <h2 class="eyebrow">Fichier source</h2>
        <div class="file-card"><div class="file-icon">${icon('file-text')}</div><div class="file-text"><strong id="filename"></strong><small id="file-description">Fichier GEDCOM</small></div></div>
        <button id="import" class="import">${icon('upload')} Importer un fichier</button>
        <input id="file" type="file" accept=".ged,.gedcom,text/plain" hidden>
        <p id="file-status" role="status"></p>
        <button id="demo" class="text-button" hidden>${icon('rotate-ccw')} Revenir à l’exemple</button>
      </div>
      <div class="privacy">${icon('shield-check')} <span>Vos données restent<br> sur cet appareil.</span></div>
    </aside>
    <main>
      <div class="tree-header">
        <div><h1>Arbre généalogique</h1><p id="summary"></p></div>
        <button id="fit" class="secondary">${icon('scan')} <span>Recentrer</span></button>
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
  </div>
  <dialog id="settings-dialog" aria-labelledby="settings-title">
    <div class="dialog-header"><h2 id="settings-title">Réglages</h2><form method="dialog"><button class="icon-button" aria-label="Fermer">${icon('x')}</button></form></div>
    <h3>Fiches repliées</h3>
    <p>Choisissez les informations à afficher sous le nom de chaque personne.</p>
    <div id="choices"></div>
    <form method="dialog" class="dialog-footer"><button class="import">Terminé</button></form>
  </dialog>`;

const $ = selector => document.querySelector(selector);
const viewport = $('#viewport');
const canvas = $('canvas');
const cards = $('.cards');
const search = $('#search');
const results = $('#results');
const dialog = $('#settings-dialog');
let data, layout, cardHeight, selected, focused, searchMatches;
const mountedCards = new Map();
let view = { x: 0, y: 0, zoom: 1 };
let importVersion = 0;

function setData(next, filename, isDemo) {
  data = next;
  selected = focused = null;
  search.value = '';
  results.hidden = true;
  $('#filename').textContent = filename;
  $('#file-description').textContent = isDemo ? 'Arbre de démonstration' : 'Fichier GEDCOM';
  $('#demo').hidden = isDemo;
  rebuild();
  fit();
  if (view.zoom < cardDetailZoom) {
    const first = layout.positions.values().next().value;
    view.zoom = 0.8;
    view.x = viewport.clientWidth / 2 - (first.x + cardWidth / 2) * view.zoom;
    view.y = viewport.clientHeight / 3 - first.y * view.zoom;
    draw();
  }
}

function rebuild() {
  cardHeight = 80 + Math.max(0, preferences.length - 1) * 17;
  layout = layoutTree(data, cardHeight);
  $('#summary').textContent = [
    plural(data.people.size, 'personne'), plural(layout.generations, 'génération'), plural(data.families.size, 'famille'),
  ].join('  ·  ');
  mountedCards.clear();
  cards.replaceChildren();
}

function profile(person) {
  const formatValue = (tag, value) => {
    if (tag === 'NAME') return value.replaceAll('/', ' ').replace(/ +/g, ' ').trim();
    if (tag === 'SEX') return fields.sex[1]({ sex: value });
    if (value === 'Y' && ['DEAT', 'BIRT', 'MARR', 'DIV'].includes(tag)) return 'Oui';
    return value;
  };
  function details(nodes, visited = new Set()) {
    return nodes.map(node => {
      const target = data.records.get(node.value);
      const personLink = data.people.get(node.value);
      const reference = target && !['INDI', 'FAM'].includes(target.tag) && !visited.has(target.id) ? target : null;
      const children = reference ? [...node.children, ...reference.children] : node.children;
      const text = formatValue(node.tag, reference?.value || (reference ? '' : node.value));
      return `<div class="datum"><dt>${html(fieldLabels[node.tag] || node.tag)}</dt>
        ${personLink ? `<dd><button class="person-link" data-jump="${html(personLink.id)}">${html(personLink.name)}</button></dd>` : text ? `<dd>${html(text)}</dd>` : ''}
        ${children.length ? `<dd><dl>${details(children, reference ? new Set([...visited, reference.id]) : visited)}</dl></dd>` : ''}</div>`;
    }).join('');
  }
  const familyDetails = [...person.families].map(family => {
    const nodes = family.node.children.filter(node => !['HUSB', 'WIFE', 'PART', 'CHIL'].includes(node.tag));
    const role = family.children.has(person.id) ? 'Famille d’origine' : 'Famille fondée';
    const members = [...family.parents, ...family.children].filter(id => id !== person.id).map(id => {
      const parent = family.parents.has(id);
      return { tag: parent ? (family.children.has(person.id) ? 'Parent' : 'Partenaire') : (family.children.has(person.id) ? 'Fratrie' : 'CHIL'), value: id, children: [] };
    });
    return `<h3>${role}</h3><dl>${details([...members, ...nodes])}</dl>`;
  }).join('');
  return `<div class="profile-content"><dl>${details(person.node.children)}</dl>${familyDetails}</div>`;
}

function cardMarkup(person) {
  const expanded = selected === person.id;
  const meta = preferences.map(field => fields[field][1](person)).filter(Boolean);
  return `<button class="card-toggle" type="button" aria-expanded="${expanded}" aria-label="${html(person.name)}">
      <span class="avatar ${person.sex === 'F' ? 'rose' : person.sex === 'M' ? 'sage' : 'neutral'}">${html(person.initials)}</span>
      <span class="card-text"><strong>${html(person.name)}</strong>${meta.map(text => `<small>${html(text)}</small>`).join('')}</span>
      <span class="chevron">${icon(expanded ? 'chevron-up' : 'chevron-down')}</span>
    </button>${expanded ? profile(person) : ''}`;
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
  card.innerHTML = cardMarkup(data.people.get(id));
}

function openPerson(id, expanded, center) {
  const previous = new Set([selected, focused, id]);
  selected = expanded ? id : null;
  focused = id;
  for (const changed of previous) updateCard(changed);
  const position = layout.positions.get(id);
  if (center || (expanded && view.zoom < 0.8)) {
    view.zoom = Math.max(view.zoom, Math.min(1, (viewport.clientWidth - 38) / 310));
    view.x = viewport.clientWidth / 2 - (position.x + (expanded ? 150 : cardWidth / 2)) * view.zoom;
    view.y = viewport.clientHeight * (expanded ? 0.16 : 0.48) - position.y * view.zoom;
  } else if (expanded) {
    const maxZoom = (viewport.clientWidth - 28) / 310;
    view.zoom = Math.min(view.zoom, maxZoom);
    const left = position.x * view.zoom + view.x;
    const top = position.y * view.zoom + view.y;
    const width = 310 * view.zoom;
    const height = Math.min(430 * view.zoom, viewport.clientHeight - 62);
    view.x += Math.max(14 - left, Math.min(0, viewport.clientWidth - 14 - left - width));
    view.y += Math.max(14 - top, Math.min(0, viewport.clientHeight - 50 - top - height));
  }
  draw();
  cards.querySelector(`[data-person="${CSS.escape(id)}"] .card-toggle`)?.focus({ preventScroll: true });
}

function draw() {
  cards.style.transform = `translate(${view.x}px, ${view.y}px) scale(${view.zoom})`;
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
  const jump = event.target.closest('[data-jump]');
  if (jump) return openPerson(jump.dataset.jump, true, true);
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
    openPerson(searchMatches[0].id, true, true);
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
  openPerson(result.dataset.result, true, true);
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
$('#settings').onclick = () => {
  $('#choices').innerHTML = Object.entries(fields).map(([field, [label]]) =>
    `<label class="choice"><span>${label}</span><input type="checkbox" value="${field}" ${preferences.includes(field) ? 'checked' : ''}></label>`).join('');
  dialog.showModal();
};
$('#choices').addEventListener('change', () => {
  preferences = [...$('#choices').querySelectorAll('input:checked')].map(input => input.value);
  try { localStorage.setItem('rameau-fields', JSON.stringify(preferences)); } catch { /* Browser storage is optional. */ }
  rebuild();
  draw();
});
new ResizeObserver(() => {
  const ratio = window.devicePixelRatio || 1;
  canvas.width = Math.round(viewport.clientWidth * ratio);
  canvas.height = Math.round(viewport.clientHeight * ratio);
  draw();
}).observe(viewport);
loadDemo();
