import { t } from './i18n.js';
import { reportError } from './error-report.js';
import { addMedia, clearPortrait, cropOfLink, portraitChoices, portraitOf, setPortrait } from './media.js';
import { prepareFile } from './media-view.js';
import { cropOf, fitFrame, frameOf, resizeFrame, sideAt, zoomOf } from './portrait-crop.js';

/**
 * The window of the profile photo: which picture, and which part of it. Nothing is kept before « Enregistrer ».
 * host: { icon, html, getProject, personId, canAdd, url(name), save({ files, change }), refresh }
 */
export function createPortrait(dialog, host) {
  const { icon, html } = host;
  const $ = selector => dialog.querySelector(selector);
  // choices: the pictures of the profile, and the new one while it is not saved yet: { key, item, source, crop, file }
  let state = null;
  const fingers = new Map();

  dialog.innerHTML = `
    <header class="editor-head">
      <div class="editor-heading"><h2 id="portrait-title">${t`Photo de profil`}</h2><p class="sheet-meta"></p></div>
      <button class="icon-button" type="button" data-close aria-label="${t`Fermer`}">${icon('x')}</button>
    </header>
    <div class="sheet-body portrait-body">
      <div class="portrait-stage" tabindex="0" role="group" aria-label="${t`Cadrage de la photo : flèches pour déplacer, plus et moins pour zoomer`}">
        <img alt="" draggable="false" hidden><span class="portrait-ring" aria-hidden="true"></span><p></p>
      </div>
      <div class="portrait-zoom">
        <button type="button" class="icon-button" data-zoom="-1" aria-label="${t`Dézoomer`}">${icon('minus')}</button>
        <input type="range" min="0" max="1" step="0.01" value="0" aria-label="${t`Zoom`}">
        <button type="button" class="icon-button" data-zoom="1" aria-label="${t`Zoomer`}">${icon('plus')}</button>
      </div>
      <div class="portrait-choices" role="group" aria-label="${t`Choisir la photo`}"></div>
      <input type="file" accept="image/*" hidden>
    </div>
    <p class="media-error" role="alert"></p>
    <footer class="editor-foot"><div class="editor-foot-row">
      <button type="button" class="delete-link" data-clear title="${t`La photo reste dans la fiche`}">${icon('user')} ${t`Retirer`}</button>
      <div class="editor-buttons">
        <button type="button" class="secondary" data-close>${t`Annuler`}</button>
        <button type="button" class="import" data-save>${t`Enregistrer`}</button>
      </div>
    </div></footer>`;
  const stage = $('.portrait-stage');
  const picture = $('.portrait-stage img');
  const slider = $('[type="range"]');
  const input = $('[type="file"]');

  const person = () => host.getProject().people.get(state.person);
  const current = () => state.choices.find(choice => choice.key === state.key);

  function draw() {
    const ready = Boolean(state.size) && !state.busy;
    picture.hidden = !state.size;
    slider.disabled = !ready;
    for (const button of dialog.querySelectorAll('[data-zoom], [data-save]')) button.disabled = !ready;
    if (!state.size) return;
    // The ring is centred in the stage, and shows the frame.
    const ring = $('.portrait-ring').offsetWidth;
    const scale = ring / state.frame.side;
    picture.style.width = `${state.size.width * scale}px`;
    picture.style.height = `${state.size.height * scale}px`;
    picture.style.transform = `translate(${(stage.clientWidth - ring) / 2 - state.frame.left * scale}px, ${(stage.clientHeight - ring) / 2 - state.frame.top * scale}px)`;
    slider.value = String(zoomOf(state.size, state.frame));
  }

  function say(text) {
    $('.portrait-stage p').textContent = text;
  }

  function renderChoices() {
    const list = state.choices;
    $('.portrait-choices').innerHTML = `${list.map(({ key, item }) => `<button type="button" class="media-thumb" data-choice="${html(String(key))}" aria-pressed="${key === state.key}" aria-label="${html(item?.label || (item ? t`Photo` : t`Nouvelle photo`))}" title="${html(item?.label || (item ? t`Photo` : t`Nouvelle photo`))}"><span class="media-frame">${icon('image')}</span></button>`).join('')}
      ${host.canAdd() ? `<button type="button" class="media-thumb portrait-add" data-add><span class="media-frame">${icon('image-plus')}<span>${list.length ? t`Ajouter` : t`Choisir une photo`}</span></span></button>` : ''}`;
    for (const button of dialog.querySelectorAll('[data-choice]')) {
      const choice = list.find(({ key }) => String(key) === button.dataset.choice);
      choice.source().then(source => {
        const image = document.createElement('img');
        image.src = source;
        image.alt = '';
        button.firstElementChild.replaceChildren(image);
      }, () => button.firstElementChild.classList.add('is-missing'));
    }
  }

  async function show(key) {
    const mine = state;
    Object.assign(state, { key, size: null, frame: null });
    for (const button of dialog.querySelectorAll('[data-choice]')) button.setAttribute('aria-pressed', String(button.dataset.choice === String(key)));
    const choice = current();
    $('.portrait-body').classList.toggle('is-empty', !choice);
    say(choice ? t`Chargement…` : t`Aucune photo pour l’instant.`);
    draw();
    if (!choice) return;
    try {
      const source = await choice.source();
      const image = new Image();
      image.src = source;
      await image.decode();
      if (state !== mine || state.key !== key) return;
      state.size = { width: image.naturalWidth, height: image.naturalHeight };
      // Each picture keeps the framing it was given while the window is open.
      state.frame = choice.frame ??= frameOf(state.size, choice.crop);
      picture.src = source;
      say('');
      draw();
    } catch (error) {
      reportError(error, 'portrait');
      if (state === mine && state.key === key) say(error.name === 'EncodingError' ? t`Cette photo est illisible.` : error.message || t`Cette photo est introuvable.`);
    }
  }

  function frame(next) {
    state.frame = current().frame = next;
    draw();
  }

  /** index: the picture to start from, by its place on the profile. */
  function open(index) {
    const project = host.getProject();
    const id = host.personId();
    if (!project.people.has(id)) return false;
    const items = portraitChoices(project, project.people.get(id));
    if (!items.length && !host.canAdd()) return false;
    const portrait = portraitOf(project, project.people.get(id));
    state = {
      person: id, size: null, frame: null, busy: false, fresh: null,
      choices: items.map(item => ({ key: item.index, item, crop: cropOfLink(item.link), source: () => host.url(item.name) })),
    };
    $('.sheet-meta').textContent = person().name;
    $('.media-error').textContent = '';
    $('[data-clear]').hidden = !portrait;
    fingers.clear();
    dialog.showModal();
    const first = items.find(item => item.index === index) ?? portrait ?? items.find(item => !item.paper) ?? items[0];
    state.key = first?.index;
    renderChoices();
    show(first?.index);
    (first ? stage : $('[data-add]')).focus();
    return true;
  }

  async function add(file) {
    const mine = state;
    $('.media-error').textContent = '';
    try {
      const prepared = await prepareFile(file);
      if (state !== mine) return;
      if (!prepared.blob.type.startsWith('image/')) throw new Error(t`Choisis une photo, pas un PDF.`);
      if (state.fresh) URL.revokeObjectURL(state.fresh);
      const source = state.fresh = URL.createObjectURL(prepared.blob);
      state.choices = [{ key: 'new', file: prepared, source: async () => source }, ...state.choices.filter(({ key }) => key !== 'new')];
      state.key = 'new';
      renderChoices();
      show('new');
      stage.focus();
    } catch (error) {
      reportError(error, 'portrait');
      if (state === mine) $('.media-error').textContent = error.message || t`Impossible de lire cette photo.`;
    }
  }

  async function keep(files, change) {
    if (state.busy) return;
    state.busy = true;
    $('.media-error').textContent = '';
    draw();
    try {
      await host.save({ files, change: project => ({ project: change(project), orphans: [] }) });
      state.busy = false;
      dialog.close();
      host.refresh();
    } catch (error) {
      reportError(error, 'portrait');
      state.busy = false;
      $('.media-error').textContent = error.message || t`Impossible d’enregistrer cette photo.`;
      draw();
    }
  }

  function save() {
    if (!state.size) return;
    const { person: id } = state;
    const { item, file } = current();
    const crop = cropOf(state.frame);
    if (item) return keep([], project => setPortrait(project, id, item, crop));
    return keep([file], project => {
      const next = addMedia(project, id, [file]);
      return setPortrait(next, id, portraitChoices(next, next.people.get(id)).find(({ name }) => name === file.name), crop);
    });
  }

  const zoomBy = by => frame(resizeFrame(state.size, state.frame, sideAt(state.size, Math.min(1, Math.max(0, zoomOf(state.size, state.frame) + by)))));

  dialog.addEventListener('click', event => {
    if (state.busy) return;
    if (event.target.closest('[data-close]')) return dialog.close();
    if (event.target.closest('[data-add]')) return input.click();
    const choice = event.target.closest('[data-choice]');
    if (choice) return show(state.choices.find(({ key }) => String(key) === choice.dataset.choice).key);
    if (event.target.closest('[data-save]')) return save();
    const { person: id } = state;
    if (event.target.closest('[data-clear]')) return keep([], project => clearPortrait(project, id));
    const zoom = event.target.closest('[data-zoom]');
    if (zoom) zoomBy(Number(zoom.dataset.zoom) * 0.1);
  });
  dialog.addEventListener('cancel', event => {
    // Closing the file picker of the system also sends « cancel ».
    if (event.target === dialog && state.busy) event.preventDefault();
  });
  dialog.addEventListener('close', () => {
    if (state?.fresh) URL.revokeObjectURL(state.fresh);
    picture.removeAttribute('src');
    state = null;
  });
  input.addEventListener('change', () => {
    const [file] = input.files;
    input.value = '';
    if (file && state && !state.busy) add(file);
  });
  slider.addEventListener('input', () => frame(resizeFrame(state.size, state.frame, sideAt(state.size, Number(slider.value)))));

  // --- Under the hand: one finger moves the picture, two resize it. ---
  const adjustable = () => state?.size && !state.busy;
  const middle = () => {
    const points = [...fingers.values()];
    return { x: points.reduce((sum, { x }) => sum + x, 0) / points.length, y: points.reduce((sum, { y }) => sum + y, 0) / points.length };
  };
  const spread = () => {
    const [a, b] = [...fingers.values()];
    return b ? Math.hypot(a.x - b.x, a.y - b.y) : 0;
  };
  /** A point of the screen as fractions of the ring. */
  function inRing({ x, y }) {
    const box = $('.portrait-ring').getBoundingClientRect();
    return [(x - box.left) / box.width, (y - box.top) / box.height];
  }
  stage.addEventListener('pointerdown', event => {
    if (!adjustable() || event.button) return;
    fingers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    stage.setPointerCapture(event.pointerId);
  });
  stage.addEventListener('pointermove', event => {
    if (!fingers.has(event.pointerId) || !adjustable()) return;
    const [from, apart] = [middle(), spread()];
    fingers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    const [to, now] = [middle(), spread()];
    const scale = state.frame.side / $('.portrait-ring').offsetWidth;
    const moved = fitFrame(state.size, { ...state.frame, left: state.frame.left - (to.x - from.x) * scale, top: state.frame.top - (to.y - from.y) * scale });
    frame(apart && now ? resizeFrame(state.size, moved, moved.side * apart / now, ...inRing(to)) : moved);
  });
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) stage.addEventListener(type, event => fingers.delete(event.pointerId));
  stage.addEventListener('wheel', event => {
    if (!adjustable()) return;
    event.preventDefault();
    const lines = event.deltaMode === 1 ? 30 : 1;
    frame(resizeFrame(state.size, state.frame, state.frame.side * Math.exp(event.deltaY * lines / 500), ...inRing({ x: event.clientX, y: event.clientY })));
  }, { passive: false });
  stage.addEventListener('keydown', event => {
    if (!adjustable() || event.ctrlKey || event.metaKey || event.altKey) return;
    const [x, y] = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[event.key] ?? [];
    const zoom = { '+': 1, '=': 1, '-': -1 }[event.key];
    if (x === undefined && !zoom) return;
    event.preventDefault();
    if (zoom) return zoomBy(zoom * 0.05);
    const step = state.frame.side / 20;
    frame(fitFrame(state.size, { ...state.frame, left: state.frame.left + x * step, top: state.frame.top + y * step }));
  });
  window.addEventListener('resize', () => { if (state) draw(); });

  return { open, busy: () => Boolean(state?.busy) };
}
