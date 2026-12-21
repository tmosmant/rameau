import { maxPages, readPages } from './act-pages.js';
import { actKinds, actName, applyAct, checkDate, correctAct, ofName, planAct, planSize, readAct, roleText, treeSurnames } from './acts.js';
import { formatGedcomDate } from './gedcom.js';
import { prepareFile } from './media-view.js';
import { searchPeople } from './person-search.js';

/**
 * The window that reads an act and proposes what it adds to the tree. Nothing is saved before the last button.
 * host: { icon, html, avatarTone, lifespan, getProject, access() → '' or why acts cannot be read, signInUrl,
 *   canAttach(), transcribe(request, onText, signal), extract(text, signal), save({ files, change, subject }) }
 */
export function createActReader(dialog, input, host) {
  const { icon, html } = host;
  const $ = selector => dialog.querySelector(selector);
  const body = $('.act-body');
  let state = null;
  let running = null;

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
      return `<div class="tool-empty">${icon('scan-text')}<strong>Lire un acte</strong><p>${html(blocked)}</p>
        ${host.signedOut() ? `<a class="import" href="${html(host.signInUrl())}">Se connecter</a>` : ''}</div>`;
    }
    return `<button type="button" class="act-drop" data-choose>
        ${icon('scan-text')}<strong>Dépose ici un acte, en photo ou en PDF</strong>
        <span>ou clique pour choisir un fichier (${maxPages} pages au plus)</span></button>
      <ul class="act-tips">
        <li>Rameau lit le texte, retrouve les personnes dans l’arbre et te propose ce qui manque. Rien n’est ajouté sans ton accord.</li>
        <li>Les actes tapés ou bien écrits se lisent bien. Sur une écriture ancienne, des noms peuvent être faux : tu pourras tout corriger.</li>
        <li>Cadre un seul acte, bien droit et net. L’image est envoyée à l’IA de Cloudflare pour être lue.</li>
      </ul>`;
  }

  function sourceMarkup() {
    const tab = (id, symbol, label) => `<button type="button" data-tab="${id}" aria-pressed="${state.tab === id}">${icon(symbol)} ${label}</button>`;
    return `<section class="act-source" aria-label="Document">
      <div class="act-source-bar"><div class="mode-switch" role="group" aria-label="Afficher">${tab('image', 'image', 'Document')}${tab('text', 'file-text', 'Texte lu')}</div>
        ${state.tab === 'image' ? `<span class="act-zoom"><button type="button" class="icon-button" data-zoom="-1" aria-label="Réduire">${icon('minus')}</button>
          <button type="button" class="icon-button" data-zoom="1" aria-label="Agrandir">${icon('plus')}</button></span>` : ''}</div>
      ${state.tab === 'image' ? `<div class="act-pages">${state.images.map((_, index) => `<img data-page="${index}" alt="Page ${index + 1} du document">`).join('')}</div>`
        : `<div class="act-text">
          <textarea id="act-text" aria-label="Texte lu dans le document"${state.busy ? ' readonly' : ''}>${html(state.text)}</textarea>
          ${state.busy ? '' : `<button type="button" class="secondary" data-extract>${icon('list-checks')} Reprendre avec ce texte corrigé</button>
          <label class="act-hint">Relire l’image avec un indice
            <span><input id="act-hint" maxlength="300" value="${html(state.hint)}" placeholder="Nom, commune, année…" autocomplete="off">
            <button type="button" class="secondary" data-reread>Relire</button></span></label>`}
        </div>`}
    </section>`;
  }

  function rowMarkup(row) {
    const id = `act-${row.key}`;
    const off = Boolean(row.error);
    const reading = row.date && !row.error && checkDate(row.value).value;
    const note = row.error || (row.state === 'conflict' ? `Dans l’arbre : ${row.current}` : row.state === 'refine' ? `Plus complet que « ${row.current} »` : '');
    const spoken = reading && !/^\d{1,2} |^\d{4}$/.test(row.value) && !note ? formatGedcomDate(reading) : '';
    return `<div class="act-row is-${row.state}${row.error ? ' has-error' : ''}">
      <input type="checkbox" id="${html(id)}-on" data-check="${html(row.key)}"${row.checked ? ' checked' : ''}${off ? ' disabled' : ''} aria-label="${html(`Ajouter : ${row.label}`)}">
      <label for="${html(id)}${row.fixed ? '-on' : ''}">${html(row.label)}</label>
      <div>${row.fixed ? `<span class="act-fixed">${html(row.value)}</span>`
        : `<input id="${html(id)}" data-value="${html(row.key)}" value="${html(row.value)}" autocomplete="off">`}
        ${note || spoken ? `<small>${html(note || spoken)}</small>` : ''}</div>
    </div>`;
  }

  function personMarkup(part) {
    const { person, target, candidates, sure, rows, same } = part;
    const project = host.getProject();
    const known = project.people.get(target);
    const options = [...new Set([...known ? [known.id] : [], ...candidates])].map(id => {
      const other = project.people.get(id);
      return `<option value="${html(id)}"${id === target ? ' selected' : ''}>${html([other.name, host.lifespan(other)].filter(Boolean).join(' · '))}</option>`;
    }).join('');
    const doubt = sure ? '' : known ? 'Vérifie que c’est bien cette personne.' : target === 'new' ? 'Des fiches de l’arbre lui ressemblent : regarde dans la liste.' : '';
    const id = html(person.id);
    return `<section class="act-person${target === 'skip' ? ' is-skipped' : ''}" data-person="${id}" aria-label="${html(actName(person))}">
      <header>
        <span class="avatar ${host.avatarTone(person)}" aria-hidden="true">${html([person.given, person.surname].map(text => text[0] ?? '').join('') || '?')}</span>
        <div><strong>${html(actName(person))}</strong><small>${html([roleText(state.act, person), person.age && `${person.age.replace(/^(\d+)$/, '$1 ans')} dans l’acte`].filter(Boolean).join(' · '))}</small></div>
        <select id="act-target-${id}" data-target aria-label="${html(`Fiche ${ofName(actName(person))}`)}"${doubt ? ' class="is-unsure"' : ''}>
          ${options ? `<optgroup label="Dans l’arbre">${options}</optgroup>` : ''}
          <option value="new"${target === 'new' ? ' selected' : ''}>Nouvelle fiche</option>
          <option value="skip"${target === 'skip' ? ' selected' : ''}>Ne pas l’ajouter</option>
          <option value="search">Chercher dans l’arbre…</option>
        </select>
      </header>
      ${state.searching === person.id ? `<div class="act-search"><input id="act-search" type="search" placeholder="Nom de la personne dans l’arbre" aria-label="Chercher dans l’arbre" autocomplete="off"><div class="act-found"></div></div>` : ''}
      ${doubt && target !== 'skip' ? `<p class="act-doubt">${icon('triangle-alert')} ${doubt}</p>` : ''}
      ${rows.map(rowMarkup).join('')}
      ${target !== 'skip' && !rows.length ? `<p class="act-same">${icon('check')} Tout est déjà dans l’arbre.</p>` : same && known ? `<p class="act-same">${icon('check')} ${same === 1 ? 'Une information est déjà dans l’arbre.' : `${same} informations sont déjà dans l’arbre.`}</p>` : ''}
    </section>`;
  }

  function marriageMarkup({ marriage, rows }) {
    if (!rows.length) return '';
    const name = id => actName(state.act.people.find(person => person.id === id));
    return `<section class="act-person" aria-label="Mariage"><header><span class="act-symbol" aria-hidden="true">${icon('heart')}</span>
      <div><strong>${html(`${name(marriage.husband)} et ${name(marriage.wife)}`)}</strong><small>Mariage</small></div></header>${rows.map(rowMarkup).join('')}</section>`;
  }

  function resultMarkup() {
    if (state.busy) return `<div class="tool-empty act-wait"><span class="act-spinner" aria-hidden="true"></span><strong>${html(state.busy)}</strong><p>Compte une demi-minute pour une page.</p></div>`;
    if (!state.act) return `<div class="tool-empty">${icon('circle-alert')}<strong>Pas encore de résultat</strong><p>${html(state.error)}</p><button type="button" class="secondary" data-retry>Réessayer</button></div>`;
    const { act, plan } = state;
    if (!act.people.length) return `<div class="tool-empty">${icon('circle-alert')}<strong>Aucune personne trouvée</strong><p>Corrige le texte lu, ou relis l’image avec un indice, dans l’onglet « Texte lu ».</p></div>`;
    const active = plan.people.filter(part => part.target !== 'skip');
    const skipped = plan.people.filter(part => part.target === 'skip');
    return `<p class="act-summary"><strong>${html(actKinds[act.kind])}</strong>${html([act.place, act.date].filter(Boolean).map(text => ` · ${text}`).join(''))}</p>
      <p class="act-warning">${icon('triangle-alert')}<span>L’IA peut mal lire, surtout les noms et une écriture ancienne. Compare avec le document avant d’enregistrer.</span></p>
      ${state.skipped ? `<p class="act-warning">${icon('circle-alert')}<span>Seules les ${maxPages} premières pages ont été lues.</span></p>` : ''}
      ${active.map(personMarkup).join('')}${plan.marriages.map(marriageMarkup).join('')}
      ${skipped.length ? `<h3 class="act-heading">Aussi nommés dans l’acte</h3>${skipped.map(personMarkup).join('')}` : ''}`;
  }

  function renderFoot() {
    const ready = state.step === 'read' && state.act && !state.busy;
    $('.editor-foot').hidden = state.step === 'choose';
    $('#act-error').textContent = state.act ? state.error : '';
    const subject = state.act?.people.find(person => person.id === state.act.subject);
    const attach = ready && host.canAttach() && state.plan.people.find(part => part.person === subject)?.target !== 'skip';
    $('.act-options').innerHTML = !ready || !subject ? '' : `
      ${attach ? `<label><input type="checkbox" data-option="attach"${state.attach ? ' checked' : ''}> Joindre le document à la fiche ${html(ofName(actName(subject)))}</label>` : ''}
      <label><input type="checkbox" data-option="keepText"${state.keepText ? ' checked' : ''}> Garder le texte lu en note</label>`;
    const count = ready ? planSize(state.plan) : 0;
    const saveable = count || attach && state.attach || state.keepText;
    $('#act-save').hidden = !state.act;
    $('#act-save').disabled = !ready || !saveable || state.saving;
    $('#act-save').textContent = state.saving ? 'Enregistrement…' : count ? `Ajouter à l’arbre (${count})` : 'Ajouter à l’arbre';
    $('#act-cancel').textContent = state.armed ? 'Abandonner cette lecture ?' : 'Annuler';
    $('#act-cancel').classList.toggle('danger', state.armed);
  }

  function drawPages() {
    for (const image of body.querySelectorAll('[data-page]')) {
      image.src = state.images[image.dataset.page];
      image.style.width = `${state.zoom * 100}%`;
    }
  }

  function renderSource() {
    const current = $('.act-source');
    if (!current) return;
    current.outerHTML = sourceMarkup();
    drawPages();
  }

  function render() {
    const result = $('.act-result');
    const scroll = result?.scrollTop ?? 0;
    const focused = dialog.contains(document.activeElement) ? document.activeElement.id : '';
    if (state.step === 'choose') body.innerHTML = chooseMarkup();
    else if (!result) {
      body.innerHTML = `${sourceMarkup()}<div class="act-result" tabindex="-1">${resultMarkup()}</div>`;
      drawPages();
    } else {
      result.innerHTML = resultMarkup();
      result.scrollTop = scroll;
    }
    body.classList.toggle('is-reading', state.step !== 'choose');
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
    state.busy = '';
    renderSource();
    render();
  }

  async function transcribe(signal, live) {
    Object.assign(state, { busy: 'Lecture du document…', text: '', tab: 'text' });
    renderSource();
    render();
    const text = await host.transcribe({ images: state.images, names: treeSurnames(host.getProject()), hint: state.hint }, partial => {
      if (!live()) return;
      state.text = partial;
      const field = $('#act-text');
      if (!field) return;
      field.value = partial;
      field.scrollTop = field.scrollHeight;
    }, signal);
    if (!live()) return;
    if (!text) throw new Error('Aucun texte n’a été trouvé dans ce document.');
    state.text = text;
    await extract(signal, live);
  }

  async function extract(signal, live) {
    state.busy = 'Recherche des personnes et des dates…';
    render();
    const facts = await host.extract(state.text, signal);
    if (!live()) return;
    Object.assign(state, { act: readAct(facts), targets: new Map(), checks: new Map(), searching: null, tab: 'image' });
    compute();
  }

  const start = files => {
    state = { ...fresh(), step: 'read', files, busy: 'Ouverture du document…' };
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
    if (!force && state?.act && !state.armed) {
      state.armed = true;
      return renderFoot();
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
    if (button.id === 'act-save') return save();
    if (button.dataset.tab) {
      state.tab = button.dataset.tab;
      renderSource();
      return $(`[data-tab="${state.tab}"]`).focus();
    }
    if (button.dataset.zoom) {
      state.zoom = Math.min(4, Math.max(1, state.zoom * (button.dataset.zoom > 0 ? 1.4 : 1 / 1.4)));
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
        || (event.target.value.trim() ? '<p>Personne de ce nom dans l’arbre.</p>' : '');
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
  dialog.addEventListener('cancel', event => {
    event.preventDefault();
    close();
  });

  return { open, close: () => { if (dialog.open) close(true); }, requestClose: () => close(), busy: () => Boolean(state?.act || state?.saving || running) };
}
