import { t } from './i18n.js';
import { reportError } from './error-report.js';
import { addMedia, cropOfLink, fileExtension, maxFileBytes, mediaItems, portraitOf, removeMedia, renameMedia } from './media.js';
import { frameOf } from './portrait-crop.js';

const longestSide = 2600;
// Sharp enough for a card zoomed in on a dense screen.
const portraitSide = 180;

/** Makes a chosen file ready to keep: photos are turned upright, reduced and stripped of their GPS position. */
export async function prepareFile(file) {
  const bytes = new Uint8Array(await file.slice(0, 16).arrayBuffer());
  const title = file.name.replace(/\.[^.]+$/, '');
  if (fileExtension(bytes) === 'pdf') {
    if (file.size > maxFileBytes) throw new Error(t`« ${file.name} » est trop volumineux (10 Mo maximum).`);
    return { name: `${crypto.randomUUID()}.pdf`, title, blob: new Blob([file], { type: 'application/pdf' }) };
  }
  let bitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new Error(t`« ${file.name} » n’est pas lisible par ce navigateur. Choisis une photo JPEG ou PNG, ou un PDF.`);
  }
  const scale = Math.min(1, longestSide / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  const context = canvas.getContext('2d');
  context.fillStyle = '#fff';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.imageSmoothingQuality = 'high';
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', 0.85));
  if (!blob) throw new Error(t`« ${file.name} » n’a pas pu être préparée.`);
  return { name: `${crypto.randomUUID()}.jpg`, title, blob };
}

/**
 * The gallery of a profile and its viewer.
 * host: { icon, html, getProject, treeId, personId, canAdd, canEdit, load(name), save(change), refresh, changed, choosePortrait(index) }
 * save({ files, change }) keeps the files, applies change(project) → { project, orphans } and stores the tree.
 */
export function createMedia(dialog, input, host) {
  const { icon, html } = host;
  const urls = new Map();
  // Small framed portraits: file and framing → address, or a promise of it.
  const portraits = new Map();
  // What each avatar on screen is meant to show: a picture that comes too late is dropped.
  const wanted = new WeakMap();
  let shown = 0;
  let busy = false;
  let target = null;

  const items = (id = host.personId()) => {
    const person = host.getProject().people.get(id);
    return person ? mediaItems(host.getProject(), person) : [];
  };
  const isPortrait = item => {
    const project = host.getProject();
    const current = portraitOf(project, project.people.get(host.personId()));
    return current?.index === item.index && current.at === item.at;
  };
  const fallbackLabel = item => item.label || (item.image ? t`Photo` : t`Document`);

  // Each file is read once, then stays available while its tree is open.
  function url(name) {
    const tree = host.treeId();
    if (!tree || !name) return Promise.reject(new Error(t`Fichier absent.`));
    const key = `${tree}/${name}`;
    if (!urls.has(key)) {
      const pending = host.load(name).then(blob => URL.createObjectURL(blob));
      urls.set(key, pending);
      pending.catch(() => urls.delete(key));
    }
    return urls.get(key);
  }

  function reset() {
    for (const pending of urls.values()) pending.then(value => URL.revokeObjectURL(value), () => {});
    urls.clear();
    for (const source of portraits.values()) Promise.resolve(source).then(URL.revokeObjectURL, () => {});
    portraits.clear();
    if (dialog.open) dialog.close();
  }

  function thumbnail(item, index) {
    return `<li><button type="button" class="media-thumb" data-media="${index}" title="${html(fallbackLabel(item))}">
      <span class="media-frame"${item.image && item.name ? ` data-file="${html(item.name)}"` : ''}>${icon(item.image ? 'image' : 'file-text')}</span>
      <span class="media-label">${html(fallbackLabel(item))}</span></button></li>`;
  }

  /** A file cited by an event, a family or a source: a thumbnail that opens the file in a new tab. */
  function fileLink(name) {
    const image = !name.endsWith('.pdf');
    return `<a class="media-thumb media-link" data-open-file="${html(name)}" target="_blank" rel="noopener" title="${t`Ouvrir dans un nouvel onglet`}">
      <span class="media-frame"${image ? ` data-file="${html(name)}"` : ''}>${icon(image ? 'image' : 'file-text')}</span>
      <span class="media-label">${image ? t`Photo` : t`Document PDF`}</span></a>`;
  }

  /** The gallery, or an empty string when there is nothing to show nor to add. */
  function markup(id) {
    const list = items(id);
    if (!list.length && !host.canAdd()) return '';
    return `<section class="profile-section">
      <div class="section-title">${icon('image')}<h3>${t`Photos et documents`}</h3>${host.canAdd()
        ? `<button type="button" class="section-edit" data-media-add aria-label="${t`Ajouter une photo ou un document`}">${icon('plus')} ${t`Ajouter`}</button>` : ''}</div>
      <div class="profile-card">${list.length ? `<ul class="media-grid">${list.map(thumbnail).join('')}</ul>`
        : `<p class="profile-empty">${t`Aucune photo pour l’instant. Ajoute un portrait, un acte scanné ou un PDF.`}</p>`}</div>
    </section>`;
  }

  function fill(frame, name) {
    return url(name).then(source => {
      if (!frame.isConnected) return;
      const image = document.createElement('img');
      image.src = source;
      image.alt = '';
      frame.replaceChildren(image);
      return image.decode().catch(() => {});
    }, () => frame.classList.add('is-missing'));
  }

  /** Loads the pictures of a printed gallery; resolves once they can be drawn. */
  const loadPictures = root => Promise.all([...root.querySelectorAll('[data-file]')].map(frame => fill(frame, frame.dataset.file)));

  /** Loads the pictures of the gallery. */
  function hydrate(root) {
    for (const frame of root.querySelectorAll('[data-file]')) fill(frame, frame.dataset.file);
    for (const link of root.querySelectorAll('[data-open-file]')) url(link.dataset.openFile).then(source => { link.href = source; }, () => {});
  }

  async function shrink(source, crop) {
    const picture = new Image();
    picture.src = source;
    await picture.decode();
    const { left, top, side } = frameOf({ width: picture.naturalWidth, height: picture.naturalHeight }, crop);
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = Math.max(1, Math.round(Math.min(portraitSide, side)));
    const context = canvas.getContext('2d');
    context.imageSmoothingQuality = 'high';
    context.drawImage(picture, left, top, side, side, 0, 0, canvas.width, canvas.height);
    return URL.createObjectURL(await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', 0.85)));
  }

  /** Shows the portrait of a person in place of the initials, at once when it is already known. Tells whether there is one. */
  function showPortrait(avatar, id) {
    const person = host.getProject().people.get(id);
    const item = person && host.treeId() ? portraitOf(host.getProject(), person) : null;
    if (!item) {
      wanted.delete(avatar);
      return false;
    }
    const crop = cropOfLink(item.link);
    const key = [host.treeId(), item.name, crop?.left, crop?.top, crop?.width, crop?.height].join('/');
    wanted.set(avatar, key);
    const show = source => {
      if (wanted.get(avatar) !== key) return;
      const image = document.createElement('img');
      image.src = source;
      image.alt = '';
      avatar.replaceChildren(image);
    };
    if (!portraits.has(key)) {
      const pending = url(item.name).then(source => shrink(source, crop));
      portraits.set(key, pending);
      pending.then(source => { if (portraits.get(key) === pending) portraits.set(key, source); }, () => portraits.delete(key));
    }
    const known = portraits.get(key);
    if (typeof known === 'string') show(known);
    else known.then(show, () => { /* The initials stay. */ });
    return true;
  }

  async function add(files) {
    if (busy || !files.length || !target) return;
    const { person, tree } = target;
    target = null;
    busy = true;
    host.status(files.length > 1 ? t`Ajout des fichiers…` : t`Ajout du fichier…`, false);
    try {
      const prepared = [];
      for (const file of files) prepared.push(await prepareFile(file));
      if (host.treeId() !== tree || host.personId() !== person) throw new Error(t`La fiche a changé pendant la préparation : rien n’a été ajouté.`);
      await host.save({ files: prepared, change: project => ({ project: addMedia(project, person, prepared), orphans: [] }) });
      host.refresh();
    } catch (error) {
      reportError(error, 'media');
      host.status(error.message || t`Impossible d’ajouter ce fichier.`, true);
    } finally {
      busy = false;
    }
  }

  /** Opens the viewer on the portrait of the person. */
  function openPortrait() {
    return open(items().findIndex(isPortrait));
  }

  function choose() {
    target = { person: host.personId(), tree: host.treeId() };
    input.click();
  }
  input.addEventListener('change', () => {
    const files = [...input.files];
    input.value = '';
    add(files);
  });

  const $ = selector => dialog.querySelector(selector);

  function render() {
    const list = items();
    if (!list.length) return dialog.close();
    shown = (shown + list.length) % list.length;
    host.changed();
    const item = list[shown];
    const editable = host.canEdit();
    dialog.innerHTML = `
      <header class="editor-head">
        ${editable ? `<input id="media-title" type="text" maxlength="200" value="${html(item.title)}" placeholder="${t`Ajouter un titre`}" aria-label="${t`Titre`}">`
          : `<div class="editor-heading"><h2>${html(fallbackLabel(item))}</h2></div>`}
        <button class="icon-button" type="button" data-close aria-label="${t`Fermer`}">${icon('x')}</button>
      </header>
      <div class="media-stage">
        ${list.length > 1 ? `<button type="button" class="icon-button" data-step="-1" aria-label="${t`Précédent`}">${icon('chevron-left')}</button>` : ''}
        <div class="media-view">${icon(item.image ? 'image' : 'file-text')}<p>${item.name ? t`Chargement…`
          : `${t`Ce fichier n’a pas été importé avec l’arbre.`}<br><small>${html(item.path)}</small>`}</p></div>
        ${list.length > 1 ? `<button type="button" class="icon-button" data-step="1" aria-label="${t`Suivant`}">${icon('chevron-right')}</button>` : ''}
      </div>
      <p class="media-error" role="alert"></p>
      <footer class="editor-foot media-foot">
        <span>${list.length > 1 ? t`${shown + 1} sur ${list.length}` : ''}</span>
        ${editable && item.image && item.name
          ? `<button type="button" class="secondary" data-portrait>${icon('crop')} <span>${isPortrait(item) ? t`Recadrer` : t`Photo de profil`}</span></button>` : ''}
        <a class="secondary" data-download hidden>${icon('download')} <span>${t`Télécharger`}</span></a>
        ${editable ? `<button type="button" class="danger" data-remove>${icon('trash-2')} <span>${t`Supprimer`}</span></button>` : ''}
      </footer>`;
    if (!item.name) return;
    const view = $('.media-view');
    url(item.name).then(source => {
      if (!view.isConnected) return;
      const link = $('[data-download]');
      link.href = source;
      link.download = `${(item.title || fallbackLabel(item)).replace(/[\\/:*?"<>|]/g, '-')}.${item.name.split('.').at(-1)}`;
      link.hidden = false;
      if (!item.image) return void (view.querySelector('p').textContent = t`Document PDF : télécharge-le pour le lire.`);
      const image = document.createElement('img');
      image.src = source;
      image.alt = fallbackLabel(item);
      view.replaceChildren(image);
    }, error => {
      if (view.isConnected) view.querySelector('p').textContent = error.message || t`Ce fichier est introuvable.`;
    });
  }

  async function update(change, follow) {
    if (busy) return false;
    busy = true;
    try {
      await host.save({ files: [], change });
      follow?.();
      host.refresh();
      if (dialog.open) render();
      return true;
    } catch (error) {
      reportError(error, 'media');
      if (dialog.open) $('.media-error').textContent = error.message || t`Impossible d’enregistrer ce changement.`;
      return false;
    } finally {
      busy = false;
    }
  }

  function open(index) {
    if (!items()[index]) return false;
    shown = index;
    render();
    dialog.showModal();
    // Do not start by editing the title.
    $('[data-close]').focus();
    return true;
  }

  // The title is saved when leaving its field, whatever the way out.
  async function saveTitle() {
    const field = $('#media-title');
    const item = items()[shown];
    if (!field || !item || field.value.trim() === item.title) return true;
    const person = host.personId();
    const title = field.value;
    return update(project => ({ project: renameMedia(project, person, item, title), orphans: [] }));
  }
  async function close() {
    if (busy) return;
    if (await saveTitle()) dialog.close();
  }
  async function step(by) {
    if (busy || !await saveTitle()) return;
    shown += by;
    render();
    $(`[data-step="${by}"]`)?.focus();
  }

  dialog.addEventListener('click', async event => {
    if (event.target === dialog || event.target.closest('[data-close]')) return close();
    const stepper = event.target.closest('[data-step]');
    if (stepper) return step(Number(stepper.dataset.step));
    const person = host.personId();
    if (event.target.closest('[data-portrait]')) {
      if (busy || !await saveTitle()) return;
      const { index } = items()[shown];
      dialog.close();
      return host.choosePortrait(index);
    }
    const remove = event.target.closest('[data-remove]');
    if (!remove) return;
    if (!remove.classList.contains('armed')) {
      remove.classList.add('armed');
      remove.querySelector('span').textContent = t`Confirmer la suppression ?`;
      return;
    }
    const item = items()[shown];
    update(project => removeMedia(project, person, item));
  });
  dialog.addEventListener('cancel', event => {
    event.preventDefault();
    close();
  });
  dialog.addEventListener('keydown', event => {
    if (event.target.matches('input')) {
      if (event.key === 'Enter' && !event.isComposing) {
        event.preventDefault();
        saveTitle();
      }
      return;
    }
    if (items().length < 2) return;
    if (event.key === 'ArrowLeft') step(-1);
    if (event.key === 'ArrowRight') step(1);
  });

  return { markup, fileLink, hydrate, showPortrait, loadPictures, url, open, openPortrait, choose, reset, index: () => shown };
}
