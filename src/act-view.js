import { maxPages, readPages } from './act-pages.js';
import { actKinds, actName, applyAct, checkDate, correctAct, ofName, planAct, planSize, readAct, roleText, treeSurnames } from './acts.js';
import { formatGedcomDate } from './gedcom.js';
import { prepareFile } from './media-view.js';
import { searchPeople } from './person-search.js';

/**
 * The window that reads an act and proposes what it adds to the tree. Nothing is saved before the last button.
 * host: { icon, html, avatarTone, lifespan, getProject, access() → '' or why acts cannot be read, signInUrl,
 *   signedOut(), canAttach(), transcribe(request, onText, signal), extract(text, signal), save({ files, change, subject }) }
 */
const sheet = `<svg class="act-art" viewBox="0 0 132 104" aria-hidden="true">
  <rect class="act-art-back" x="42" y="13" width="62" height="80" rx="4" transform="rotate(7 73 53)"/>
  <rect class="act-art-page" x="31" y="10" width="64" height="84" rx="4" transform="rotate(-3 63 52)"/>
  <g transform="rotate(-3 63 52)">
    <path class="act-art-title" d="M48 24h30"/>
    <path class="act-art-ink" d="M40 36c4-4 5 3 9 0s5 3 9 0 5 3 9 0 5 3 9 0 5 2 9 0M40 46c4-4 5 3 9 0s5 3 9 0 5 3 9 0 5 3 9 0 5 2 9 0M40 56c4-4 5 3 9 0s5 3 9 0 5 3 9 0 5 3 9 0 5 2 9 0M40 66c4-4 5 3 9 0s5 3 9 0"/>
    <path class="act-art-sign" d="M66 82c3-9 7-8 5-2s5 1 7-2 3 3 8 0"/>
  </g></svg>`;

const maxZoom = 4;
const steps = [['open', 'Ouvrir le document'], ['text', 'Lire le texte'], ['facts', 'Retrouver les personnes et les dates']];
const plural = (count, one, many) => `${count} ${count > 1 ? many : one}`;

export function createActReader(dialog, input, host) {
  const { icon, html } = host;
  const $ = selector => dialog.querySelector(selector);
  const body = $('.act-body');
  let state = null;
  let running = null;
  // On a narrow screen the document, its text and the result take turns, each with the whole width.
  const narrow = matchMedia('(max-width: 940px)');
  const shownTab = () => narrow.matches || state.tab !== 'result' ? state.tab : 'image';

  const fresh = () => ({
    step: 'choose', files: [], images: [], skipped: 0, zoom: 1, tab: 'image', text: '', hint: '', busy: '', error: '', act: null, plan: null,
    targets: new Map(), checks: new Map(), searching: null, attach: true, keepText: false, armed: false,
  });

  function compute() {
    state.plan = planAct(host.getProject(), state.act, state);
  }

  // --- Markup ---------------------------------------------------------------

  function chooseMarkup() {
    const blocked = host.access();
    if (blocked) {
      return `<div class="act-message">${sheet}<h3>${host.signedOut() ? 'Connecte-toi pour lire un acte' : 'Impossible pour l’instant'}</h3><p>${html(blocked)}</p>
        ${host.signedOut() ? `<a class="import" href="${html(host.signInUrl())}">Se connecter</a>` : '<button type="button" class="secondary" data-close>Fermer</button>'}</div>`;
    }
    return `<p class="act-lead">Rameau lit l’acte et te propose ce qui manque dans l’arbre. Rien n’est ajouté sans ton accord.</p>
      <button type="button" class="act-drop" data-choose>
        ${sheet}<strong>Dépose un acte ici</strong>
        <span class="import">${icon('upload')} Choisir une photo ou un PDF</span></button>
      <ul class="act-tips">
        <li>${icon('image')}<span><strong>Un seul acte à la fois</strong>, bien droit et net, sur ${maxPages} pages au plus.</span></li>
        <li>${icon('pencil')}<span><strong>Tu pourras tout corriger.</strong> Sur une écriture ancienne, des noms peuvent être mal lus.</span></li>
        <li>${icon('cloud')}<span>L’image est envoyée à l’IA de Cloudflare pour être lue.</span></li>
      </ul>`;
  }

  function failedMarkup() {
    const again = kind => `<button type="button" class="${kind}" data-retry>Réessayer</button>`;
    const other = kind => `<button type="button" class="${kind}" data-choose>Choisir un autre fichier</button>`;
    return `<div class="act-message" role="alert">${icon('circle-alert')}<h3>La lecture n’a pas abouti</h3><p>${html(state.error)}</p>
      <div class="act-choices">${state.images.length ? again('import') + other('secondary') : other('import') + again('secondary')}</div></div>`;
  }

  function sourceMarkup() {
    const shown = shownTab();
    const tab = (id, symbol, label) => `<button type="button" data-tab="${id}" aria-pressed="${shown === id}">${icon(symbol)} ${label}</button>`;
    const pages = state.images.length
      ? `<div class="act-pages" tabindex="0" aria-label="Pages du document">${state.images.map((_, index) => `<img data-page="${index}" alt="Page ${index + 1} du document">`).join('')}</div>
        ${state.busy ? '<span class="act-beam" aria-hidden="true"></span>' : `<span class="act-zoom"><button type="button" data-zoom="-1" aria-label="Réduire">${icon('minus')}</button>
          <button type="button" data-zoom="1" aria-label="Agrandir">${icon('plus')}</button></span>`}`
      : '<span class="act-blank" aria-hidden="true"></span>';
    return `<section class="act-source" aria-label="Document">
      ${state.busy ? '' : `<div class="mode-switch" role="group" aria-label="Afficher">${tab('result', 'list-checks', 'Résultat')}${tab('image', 'image', 'Document')}${tab('text', 'file-text', 'Texte lu')}</div>`}
      ${shown === 'text' && !state.busy ? `<div class="act-text">
          <label for="act-text">Corrige le texte si des mots sont mal lus, puis cherche à nouveau les personnes.</label>
          <textarea id="act-text">${html(state.text)}</textarea>
          <button type="button" class="secondary" data-extract>${icon('users')} Chercher avec ce texte</button>
          <div class="act-hint"><label for="act-hint">Ou relis l’image avec un indice</label>
            <span><input id="act-hint" maxlength="300" value="${html(state.hint)}" placeholder="Nom, commune, année…" autocomplete="off">
            <button type="button" class="secondary" data-reread>Relire</button></span></div>
        </div>` : `<div class="act-view">${pages}</div>`}
    </section>`;
  }

  function rowMarkup(row) {
    const id = `act-${row.key}`;
    const off = Boolean(row.error);
    const reading = row.date && !row.error && checkDate(row.value).value;
    const note = row.error || (row.state === 'conflict' ? `L’arbre dit : ${row.current}. Coche pour remplacer.` : row.state === 'refine' ? `Plus complet que « ${row.current} »` : '');
    const spoken = reading && !/^\d{1,2} |^\d{4}$/.test(row.value) && !note ? formatGedcomDate(reading) : '';
    const tone = row.error ? ' has-error' : row.state === 'conflict' ? ' is-conflict' : '';
    return `<div class="act-row${tone}">
      <label class="act-tick"><input type="checkbox" id="${html(id)}-on" data-check="${html(row.key)}"${row.checked ? ' checked' : ''}${off ? ' disabled' : ''} aria-label="${html(`Ajouter : ${row.label}`)}"></label>
      <label class="act-label" for="${html(id)}${row.fixed ? '-on' : ''}">${html(row.label)}</label>
      <div>${row.fixed ? `<span class="act-fixed">${html(row.value)}</span>`
        : `<input id="${html(id)}" data-value="${html(row.key)}" value="${html(row.value)}" autocomplete="off"${note ? ` aria-describedby="${html(id)}-note"` : ''}${row.error ? ' aria-invalid="true"' : ''}>`}
        ${spoken ? `<small class="act-spoken">${html(spoken)}</small>` : ''}
        ${note ? `<small class="act-note" id="${html(id)}-note">${tone ? icon('triangle-alert') : ''}<span>${html(note)}</span></small>` : ''}</div>
    </div>`;
  }

  const initials = person => html([person.given, person.surname].map(text => text[0] ?? '').join('') || '?');
  const aboutPerson = person => html([roleText(state.act, person), person.age && `${person.age.replace(/^(\d+)$/, '$1 ans')} dans l’acte`].filter(Boolean).join(' · '));

  function targetMarkup({ person, target, candidates }, unsure) {
    const project = host.getProject();
    const options = [...new Set([...project.people.has(target) ? [target] : [], ...candidates])].map(id => {
      const other = project.people.get(id);
      return `<option value="${html(id)}"${id === target ? ' selected' : ''}>${html([other.name, host.lifespan(other)].filter(Boolean).join(' · '))}</option>`;
    }).join('');
    return `<select id="act-target-${html(person.id)}" data-target aria-label="${html(`Fiche ${ofName(actName(person))}`)}"${unsure ? ' class="is-unsure"' : ''}>
      ${options ? `<optgroup label="Dans l’arbre">${options}</optgroup>` : ''}
      <option value="new"${target === 'new' ? ' selected' : ''}>Nouvelle fiche</option>
      <option value="skip"${target === 'skip' ? ' selected' : ''}>Ne pas ajouter</option>
      ${project.people.size ? '<option value="search">Chercher dans l’arbre…</option>' : ''}
    </select>`;
  }

  const searchMarkup = person => state.searching === person.id ? `<div class="act-search"><input id="act-search" type="search" placeholder="Nom de la personne dans l’arbre" aria-label="Chercher dans l’arbre" autocomplete="off"><div class="act-found"></div></div>` : '';

  function personMarkup(part) {
    const { person, target, sure, rows, same } = part;
    const known = host.getProject().people.has(target);
    const doubt = sure ? '' : known ? 'Vérifie que c’est bien cette personne.' : 'Des fiches de l’arbre lui ressemblent : regarde dans la liste.';
    return `<section class="act-person" data-person="${html(person.id)}" aria-label="${html(actName(person))}">
      <header><span class="avatar ${host.avatarTone(person)}" aria-hidden="true">${initials(person)}</span>
        <div><h4>${html(actName(person))}</h4><small>${aboutPerson(person)}</small></div></header>
      <div class="act-target"><label for="act-target-${html(person.id)}">Fiche dans l’arbre</label>
        ${targetMarkup(part, doubt)}
        ${doubt ? `<p class="act-doubt">${icon('triangle-alert')} ${doubt}</p>` : ''}</div>
      ${searchMarkup(person)}
      ${rows.length ? `<div class="act-rows">${rows.map(rowMarkup).join('')}</div>` : ''}
      ${!rows.length ? `<p class="act-same">${icon('check')} Tout est déjà dans l’arbre.</p>` : same && known ? `<p class="act-same">${icon('check')} ${same === 1 ? 'Une information est déjà dans l’arbre.' : `${same} informations sont déjà dans l’arbre.`}</p>` : ''}
    </section>`;
  }

  const skippedMarkup = part => `<li data-person="${html(part.person.id)}"><div><strong>${html(actName(part.person))}</strong><small>${aboutPerson(part.person)}</small></div>
    ${targetMarkup(part)}${searchMarkup(part.person)}</li>`;

  function marriageMarkup({ marriage, rows }) {
    if (!rows.length) return '';
    const name = id => actName(state.act.people.find(person => person.id === id));
    return `<section class="act-person" aria-label="Mariage"><header><span class="avatar rose" aria-hidden="true">${icon('heart')}</span>
      <div><h4>${html(`${name(marriage.husband)} et ${name(marriage.wife)}`)}</h4><small>Mariage</small></div></header><div class="act-rows">${rows.map(rowMarkup).join('')}</div></section>`;
  }

  function busyMarkup() {
    const current = steps.findIndex(([id]) => id === state.busy);
    return `<div class="act-progress"><h3>Lecture de l’acte</h3><p>Compte une demi-minute par page.</p>
      <ol>${steps.map(([, label], index) => `<li class="${index < current ? 'is-done' : index === current ? 'is-current' : ''}"${index === current ? ' aria-current="step"' : ''}>
        <span class="act-step" aria-hidden="true">${index < current ? icon('check') : ''}</span>${label}</li>`).join('')}</ol>
      <p class="act-live" aria-hidden="true"${state.text ? '' : ' hidden'}>${html(state.text)}</p>
      <p class="sr-only" role="status">${steps[current][1]}…</p></div>`;
  }

  function resultMarkup() {
    if (state.busy) return busyMarkup();
    if (!state.act) return failedMarkup();
    const { act, plan } = state;
    if (!act.people.length) {
      return `<div class="act-message">${icon('users')}<h3>Aucune personne trouvée</h3><p>Corrige le texte lu, ou relis l’image avec un indice comme un nom ou une commune.</p>
        <div class="act-choices"><button type="button" class="import" data-tab="text">Voir le texte lu</button>
          <button type="button" class="secondary" data-choose>Choisir un autre fichier</button></div></div>`;
    }
    const active = plan.people.filter(part => part.target !== 'skip');
    const skipped = plan.people.filter(part => part.target === 'skip');
    const written = checkDate(act.date).value;
    return `<header class="act-summary"><h3>${html(actKinds[act.kind])}</h3>
        <p>${html([act.place, written ? formatGedcomDate(written) : act.date, plural(act.people.length, 'personne', 'personnes')].filter(Boolean).join(' · '))}</p></header>
      <p class="act-warning">${icon('eye')}<span>Compare avec le document : l’IA peut mal lire, surtout les noms et une écriture ancienne.</span></p>
      ${state.skipped ? `<p class="act-warning is-strong">${icon('triangle-alert')}<span>Seules les ${maxPages} premières pages ont été lues.</span></p>` : ''}
      ${active.map(personMarkup).join('')}${plan.marriages.map(marriageMarkup).join('')}
      ${skipped.length ? `<h3 class="act-heading">Aussi nommés dans l’acte</h3><ul class="act-skipped">${skipped.map(skippedMarkup).join('')}</ul>` : ''}`;
  }

  function renderFoot() {
    const found = Boolean(state.act?.people.length);
    const ready = state.step === 'read' && found && !state.busy;
    // Nothing to save yet: the window only needs its way out while it reads.
    $('.editor-foot').hidden = !ready && !state.busy;
    $('#act-error').textContent = ready ? state.error : '';
    const subject = state.act?.people.find(person => person.id === state.act.subject);
    const attach = ready && host.canAttach() && state.plan.people.find(part => part.person === subject)?.target !== 'skip';
    $('.act-options').innerHTML = !ready || !subject ? '' : `
      ${attach ? `<label><input type="checkbox" data-option="attach"${state.attach ? ' checked' : ''}> <span>Joindre le document<span class="act-whose"> à la fiche ${html(ofName(actName(subject)))}</span></span></label>` : ''}
      <label><input type="checkbox" data-option="keepText"${state.keepText ? ' checked' : ''}> Garder le texte lu en note</label>`;
    const count = ready ? planSize(state.plan) : 0;
    const saveable = count || attach && state.attach || state.keepText;
    $('#act-save').hidden = !ready;
    $('#act-save').disabled = !saveable || state.saving;
    $('#act-save').innerHTML = state.saving ? '<span class="act-spinner" aria-hidden="true"></span> Enregistrement…' : `Ajouter à l’arbre${count ? ` <span class="act-count">${count}</span>` : ''}`;
    $('#act-cancel').disabled = Boolean(state.saving);
    $('#act-cancel').textContent = state.busy ? 'Arrêter la lecture' : 'Annuler';
    $('.act-options').hidden = $('.editor-buttons').hidden = state.armed;
    $('.editor-confirm').hidden = !state.armed;
    body.inert = Boolean(state.saving);
  }

  function drawPages() {
    for (const image of body.querySelectorAll('[data-page]')) {
      image.src = state.images[image.dataset.page];
      image.style.width = `${state.zoom * 100}%`;
    }
    const [less, more] = body.querySelectorAll('[data-zoom]');
    if (!less) return;
    less.disabled = state.zoom <= 1;
    more.disabled = state.zoom >= maxZoom;
  }

  function renderSource() {
    const current = $('.act-source');
    if (!current) return;
    current.outerHTML = sourceMarkup();
    body.dataset.tab = shownTab();
    drawPages();
  }

  function render() {
    const result = $('.act-result');
    const scroll = result?.scrollTop ?? 0;
    const focused = dialog.contains(document.activeElement) ? document.activeElement.id : '';
    // Without a page to show, the window keeps the size of its message.
    const compact = state.step === 'choose' || !state.busy && !state.images.length;
    if (state.step === 'choose') body.innerHTML = chooseMarkup();
    else if (compact) body.innerHTML = failedMarkup();
    else if (!result) {
      body.innerHTML = `${sourceMarkup()}<div class="act-result" tabindex="-1">${resultMarkup()}</div>`;
      body.dataset.tab = shownTab();
      drawPages();
    } else {
      result.innerHTML = resultMarkup();
      result.scrollTop = scroll;
    }
    const live = $('.act-live');
    if (live) live.scrollTop = live.scrollHeight;
    dialog.classList.toggle('is-compact', compact);
    body.classList.toggle('is-reading', !compact);
    body.classList.toggle('is-busy', Boolean(state.busy));
    renderFoot();
    if (focused) document.getElementById(focused)?.focus({ preventScroll: true });
  }

  // A correction is taken when its field is left: wait for the click that left it before redrawing.
  let pressed = false;
  let waiting = false;
  document.addEventListener('pointerdown', () => { pressed = true; }, true);
  for (const name of ['pointerup', 'pointercancel']) document.addEventListener(name, () => {
    pressed = false;
    if (waiting) setTimeout(renderLater);
  }, true);
  function renderLater() {
    waiting = pressed;
    if (!waiting && state?.act && dialog.open) render();
  }

  // --- Reading ----------------------------------------------------------------

  async function run(steps) {
    running?.abort();
    const control = running = new AbortController();
    const mine = state;
    const live = () => state === mine && running === control;
    Object.assign(state, { error: '', armed: false });
    try {
      await steps(control.signal, live);
    } catch (error) {
      if (!live() || error.name === 'AbortError') return;
      state.error = error.message || 'La lecture a échoué.';
    }
    if (!live()) return;
    running = null;
    Object.assign(state, { busy: '', tab: 'result' });
    renderSource();
    render();
  }

  async function transcribe(signal, active) {
    Object.assign(state, { busy: 'text', text: '' });
    renderSource();
    render();
    const text = await host.transcribe({ images: state.images, names: treeSurnames(host.getProject()), hint: state.hint }, partial => {
      if (!active()) return;
      state.text = partial;
      const live = $('.act-live');
      if (!live) return;
      live.hidden = false;
      live.textContent = partial;
      live.scrollTop = live.scrollHeight;
    }, signal);
    if (!active()) return;
    if (!text) throw new Error('Aucun texte n’a été trouvé dans ce document.');
    state.text = text;
    await extract(signal, active);
  }

  async function extract(signal, live) {
    const again = !state.busy;
    state.busy = 'facts';
    if (again) renderSource();
    render();
    const facts = await host.extract(state.text, signal);
    if (!live()) return;
    Object.assign(state, { act: readAct(facts), targets: new Map(), checks: new Map(), searching: null });
    compute();
  }

  const start = files => {
    state = { ...fresh(), step: 'read', files, busy: 'open' };
    body.replaceChildren();
    render();
    return run(async (signal, live) => {
      const { images, skipped } = await readPages(files);
      if (!live()) return;
      Object.assign(state, { images, skipped });
      await transcribe(signal, live);
    });
  };

  function open(files = []) {
    running?.abort();
    state = fresh();
    body.replaceChildren();
    if (!dialog.open) dialog.showModal();
    if (files.length && !host.access()) start(files);
    else {
      render();
      body.querySelector('button, a')?.focus();
    }
  }

  function close(force = false) {
    if (state?.saving) return;
    if (!force && state?.act?.people.length && !state.armed) {
      state.armed = true;
      renderFoot();
      return $('[data-keep]').focus();
    }
    running?.abort();
    running = null;
    state = null;
    dialog.close();
  }

  async function save() {
    if (state.saving || running) return;
    const { act, plan, text, files } = state;
    state.saving = true;
    state.error = '';
    renderFoot();
    try {
      const subject = act.people.find(person => person.id === act.subject);
      const attached = state.attach && host.canAttach() && plan.people.find(part => part.person === subject)?.target !== 'skip';
      const prepared = [];
      if (attached) for (const file of files) prepared.push({ ...await prepareFile(file), title: act.source || actKinds[act.kind] });
      const note = state.keepText ? `${act.source}\n${text}` : '';
      await host.save({ files: prepared, subject: actName(subject), change: project => applyAct(project, plan, { note }) });
      state.saving = false;
      close(true);
    } catch (error) {
      if (!state) return;
      state.saving = false;
      state.error = error.message || 'Impossible d’enregistrer.';
      renderFoot();
    }
  }

  // --- Events -----------------------------------------------------------------

  input.addEventListener('change', () => {
    const files = [...input.files];
    input.value = '';
    if (files.length && dialog.open) start(files);
  });

  function choosePerson(id, target) {
    state.targets.set(id, target);
    state.searching = null;
    compute();
    render();
  }

  dialog.addEventListener('click', event => {
    if (!state) return;
    const button = event.target.closest('button');
    if (!button) return;
    if (button.hasAttribute('data-close')) return close();
    if (state.saving) return;
    if (button.hasAttribute('data-choose')) return input.click();
    if (button.hasAttribute('data-keep')) {
      state.armed = false;
      renderFoot();
      return $('#act-cancel').focus();
    }
    if (button.id === 'act-save') return save();
    if (button.dataset.tab) {
      state.tab = button.dataset.tab;
      renderSource();
      return $(`.act-source [data-tab="${state.tab}"]`).focus();
    }
    if (button.dataset.zoom) {
      state.zoom = Math.min(maxZoom, Math.max(1, state.zoom * (button.dataset.zoom > 0 ? 1.4 : 1 / 1.4)));
      return drawPages();
    }
    if (button.dataset.found) return choosePerson(state.searching, button.dataset.found);
    if (button.hasAttribute('data-retry')) return state.images.length ? run(state.text ? extract : transcribe) : start(state.files);
    if (button.hasAttribute('data-extract')) return run(extract);
    if (button.hasAttribute('data-reread')) return run(transcribe);
  });
  dialog.addEventListener('input', event => {
    if (!state) return;
    if (event.target.id === 'act-text') state.text = event.target.value;
    if (event.target.id === 'act-hint') state.hint = event.target.value;
    if (event.target.id === 'act-search') {
      const { matches } = searchPeople(host.getProject().people.values(), event.target.value, 6);
      $('.act-found').innerHTML = matches.map(person => `<button type="button" class="link-result" data-found="${html(person.id)}"><strong>${html(person.name)}</strong><small>${html(host.lifespan(person) || 'Dates inconnues')}</small></button>`).join('')
        || (event.target.value.trim() ? '<p>Aucune personne de ce nom dans l’arbre.</p>' : '');
    }
  });
  dialog.addEventListener('change', event => {
    const field = event.target;
    if (!state?.act || state.busy) return;
    state.armed = false;
    if (field.dataset.option) {
      state[field.dataset.option] = field.checked;
      return renderFoot();
    }
    if (field.dataset.check) state.checks.set(field.dataset.check, field.checked);
    else if (field.dataset.value) {
      correctAct(state.act, field.dataset.value, field.value);
      state.checks.set(field.dataset.value, Boolean(field.value.trim()));
    } else if (field.hasAttribute('data-target')) {
      const { person } = field.closest('[data-person]').dataset;
      if (field.value !== 'search') return choosePerson(person, field.value);
      state.searching = person;
      render();
      return $('#act-search').focus();
    } else return;
    compute();
    renderLater();
  });
  dialog.addEventListener('keydown', event => {
    if (event.key !== 'Enter' || event.isComposing || !event.target.matches('input')) return;
    if (event.target.id === 'act-hint') run(transcribe);
    if (event.target.id === 'act-search') $('.act-found button')?.click();
  });
  narrow.addEventListener('change', () => { if (state && !state.busy) renderSource(); });
  dialog.addEventListener('cancel', event => {
    event.preventDefault();
    close();
  });

  return { open, close: () => { if (dialog.open) close(true); }, requestClose: () => close(), busy: () => Boolean(state?.act || state?.saving || running) };
}
