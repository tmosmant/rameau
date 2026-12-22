import { ofName, t, tn } from './i18n.js';
import { reportError } from './error-report.js';
import { maxPages, readPages } from './act-pages.js';
import { actKinds, ageInAct, actName, applyAct, checkDate, correctAct, joinActs, planAct, planSize, readAct, roleText, splitActs, treeSurnames } from './acts.js';
import { formatGedcomDate, nameKey } from './gedcom.js';
import { prepareFile } from './media-view.js';
import { searchPeople } from './person-search.js';

/**
 * The window that reads an act and proposes what it adds to the tree. Nothing is saved before the last button.
 * It can be put aside: the reading goes on, and the strip in the page tells where it is and brings it back.
 * host: { icon, html, avatarTone, lifespan, getProject, treeKey() → changes with the tree on screen, access() → '' or why acts cannot be read, signInUrl,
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
const steps = [['open', t`Ouvrir le document`], ['text', t`Lire le texte`], ['facts', t`Retrouver les personnes et les dates`]];

export function createActReader(dialog, input, strip, host) {
  const { icon, html } = host;
  const $ = selector => dialog.querySelector(selector);
  const body = $('.act-body');
  let state = null;
  let running = null;
  // On a narrow screen the document, its text and the result take turns, each with the whole width.
  const narrow = matchMedia('(max-width: 940px)');
  const shownTab = () => narrow.matches || state.tab !== 'result' ? state.tab : 'image';

  const fresh = () => ({
    step: 'choose', files: [], split: 'auto', pages: [], skipped: 0, page: 0, zoom: 1, tab: 'image', hint: '', busy: '', error: '', notice: '',
    // The text while it comes, then the acts found in it. current: the one on screen, or null to choose among several.
    draft: '', acts: [], current: null, tree: '', searching: null, armed: false, saving: false,
  });
  const newEntry = ({ title, text }) => ({ title, text, act: null, plan: null, targets: new Map(), checks: new Map(), attach: true, keepText: false, done: false });
  const entry = () => state.acts[state.current] ?? null;
  const several = () => state.acts.length > 1;
  const left = () => state.acts.filter(act => !act.done);
  /** One act at least is in the tree, and none is being read: the others may not matter. */
  const finished = () => !state.busy && !entry() && left().length < state.acts.length;
  /** Something would be lost by closing: a reading takes time, and there are only so many a day. */
  const busy = () => Boolean(state && (state.busy || running || state.saving || left().some(({ act }) => !act || act.people.length)));

  function compute() {
    const current = entry();
    const project = host.getProject();
    // Put aside, the window may come back over another tree, or over one that has changed.
    if (state.tree !== host.treeKey()) for (const act of state.acts) act.targets.clear();
    state.tree = host.treeKey();
    if (!current?.act) return;
    for (const [person, target] of current.targets) if (!project.people.has(target) && !['new', 'skip'].includes(target)) current.targets.delete(person);
    current.plan = planAct(project, current.act, current);
  }

  // --- Markup ---------------------------------------------------------------

  function chooseMarkup() {
    const blocked = host.access();
    if (blocked) {
      return `<div class="act-message">${sheet}<h3>${host.signedOut() ? t`Connecte-toi pour lire un acte` : t`Impossible pour l’instant`}</h3><p>${html(blocked)}</p>
        ${host.signedOut() ? `<a class="import" href="${html(host.signInUrl())}">${t`Se connecter`}</a>` : `<button type="button" class="secondary" data-close>${t`Fermer`}</button>`}</div>`;
    }
    return `<p class="act-lead">${t`Rameau lit l’acte et te propose ce qui manque dans l’arbre. Rien n’est ajouté sans ton accord.`}</p>
      <button type="button" class="act-drop" data-choose>
        ${sheet}<strong>${t`Dépose un acte ici`}</strong>
        <span class="import">${icon('upload')} ${t`Choisir une photo ou un PDF`}</span></button>
      <ul class="act-tips">
        <li>${icon('image')}<span><strong>${t`Une page, ou un registre ouvert sur deux pages`}</strong>, ${t`bien droit et net. ${maxPages} pages au plus.`}</span></li>
        <li>${icon('pencil')}<span><strong>${t`Tu pourras tout corriger.`}</strong> ${t`Sur une écriture ancienne, des noms peuvent être mal lus.`}</span></li>
        <li>${icon('cloud')}<span><strong>${t`L’outil de lecture ne garde rien.`}</strong> ${t`L’image lui est envoyée, avec les noms de famille de ton arbre pour l’aider : c’est une reconnaissance d’écriture hébergée chez Cloudflare. Le document n’est enregistré que si tu le joins à une fiche.`}</span></li>
      </ul>`;
  }

  function failedMarkup() {
    const again = kind => `<button type="button" class="${kind}" data-retry>${t`Réessayer`}</button>`;
    const other = kind => `<button type="button" class="${kind}" data-choose>${t`Choisir un autre fichier`}</button>`;
    return `<div class="act-message" role="alert">${icon('circle-alert')}<h3>${t`La lecture n’a pas abouti`}</h3><p>${html(state.error)}</p>
      <div class="act-choices">${state.pages.length ? again('import') + other('secondary') : other('import') + again('secondary')}</div></div>`;
  }

  const plainWords = text => ` ${nameKey(text).replace(/[^\p{L}\p{N}]+/gu, ' ')} `;
  const pageName = index => ({ gauche: t`Page de gauche`, droite: t`Page de droite` })[state.pages[index].side] ?? t`Page ${index + 1}`;

  function viewMarkup() {
    if (!state.pages.length) return '<div class="act-view"><span class="act-blank" aria-hidden="true"></span></div>';
    const { pages, page } = state;
    // A wide picture may have been cut in two by mistake, or the reverse.
    const cut = pages.some(({ side }) => side);
    const other = state.busy || !pages.some(({ wide }) => wide) ? '' : `<p class="act-split">${cut ? t`Deux pages séparées pour mieux les lire.` : t`Lu comme une seule page.`}
      <button type="button" class="link-button" data-split="${cut ? 'never' : 'always'}">${cut ? t`Relire en une seule page` : t`Ce sont deux pages : relire`}</button></p>`;
    return `<div class="act-view">
        <div class="act-pages" tabindex="0" role="group" aria-label="${t`${pageName(page)} du document`}"><span class="act-sheet"><img data-page alt="${t`${pageName(page)} du document`}" draggable="false">${state.busy ? '<span class="act-beam" aria-hidden="true"></span>' : ''}</span></div>
      </div>
      <div class="act-view-bar">
        ${pages.length > 1 ? `<div class="act-thumbs" role="group" aria-label="${t`Pages du document`}">${pages.map((_, index) => `<button type="button" data-thumb="${index}" aria-pressed="${index === page}"><img alt="" draggable="false">${pages[index].side ? `<span><span class="act-long">${pageName(index)}</span><span class="act-short">${pages[index].side === 'gauche' ? t`gauche` : t`droite`}</span></span>` : `<span>${pageName(index)}</span>`}</button>`).join('')}</div>` : ''}
        <span class="act-zoom"><button type="button" data-zoom="-1" aria-label="${t`Réduire l’image`}">${icon('minus')}</button><button type="button" data-zoom="1" aria-label="${t`Agrandir l’image`}">${icon('plus')}</button></span>
      </div>${other}`;
  }

  function sourceMarkup() {
    const shown = shownTab();
    const tab = (id, symbol, label) => `<button type="button" data-tab="${id}" aria-pressed="${shown === id}">${icon(symbol)} ${label}</button>`;
    return `<section class="act-source" aria-label="${t`Document`}">
      ${state.busy ? '' : `<div class="mode-switch" role="group" aria-label="${t`Afficher`}">${tab('result', 'list-checks', t`Résultat`)}${tab('image', 'image', t`Document`)}${tab('text', 'file-text', t`Texte lu`)}</div>`}
      ${shown === 'text' && !state.busy ? `<div class="act-text">
          <label for="act-text">${several() && !entry() ? t`Corrige le texte si des mots sont mal lus. Chaque acte commence par une ligne « ## ».` : t`Corrige le texte si des mots sont mal lus, puis cherche à nouveau les personnes.`}</label>
          <textarea id="act-text">${html(entry()?.text ?? state.draft)}</textarea>
          <button type="button" class="secondary" data-extract>${several() && !entry() ? t`${icon('list')} Séparer à nouveau les actes` : t`${icon('users')} Chercher avec ce texte`}</button>
          <div class="act-hint"><label for="act-hint">${t`Ou relis l’image avec un indice`}</label>
            <span><input id="act-hint" maxlength="300" value="${html(state.hint)}" placeholder="${t`Nom, commune, année…`}" autocomplete="off">
            <button type="button" class="secondary" data-reread>${t`Relire`}</button></span></div>
        </div>` : viewMarkup()}
    </section>`;
  }

  function rowMarkup(row) {
    const id = `act-${row.key}`;
    const off = Boolean(row.error);
    const reading = row.date && !row.error && checkDate(row.value).value;
    const note = row.error || (row.state === 'conflict' ? t`L’arbre dit : ${row.current}. Coche pour remplacer.` : row.state === 'refine' ? t`Plus complet que « ${row.current} »` : '');
    const spoken = reading && !/^\d{1,2} |^\d{4}$/.test(row.value) && !note ? formatGedcomDate(reading) : '';
    const tone = row.error ? ' has-error' : row.state === 'conflict' ? ' is-conflict' : '';
    return `<div class="act-row${tone}">
      <label class="act-tick"><input type="checkbox" id="${html(id)}-on" data-check="${html(row.key)}"${row.checked ? ' checked' : ''}${off ? ' disabled' : ''} aria-label="${html(t`Ajouter : ${row.label}`)}"></label>
      <label class="act-label" for="${html(id)}${row.fixed ? '-on' : ''}">${html(row.label)}</label>
      <div>${row.fixed ? `<span class="act-fixed">${html(row.value)}</span>`
        : `<input id="${html(id)}" data-value="${html(row.key)}" value="${html(row.value)}" autocomplete="off"${note ? ` aria-describedby="${html(id)}-note"` : ''}${row.error ? ' aria-invalid="true"' : ''}>`}
        ${spoken ? `<small class="act-spoken">${html(spoken)}</small>` : ''}
        ${note ? `<small class="act-note" id="${html(id)}-note">${tone ? icon('triangle-alert') : ''}<span>${html(note)}</span></small>` : ''}</div>
    </div>`;
  }

  const initials = person => html([person.given, person.surname].map(text => text[0] ?? '').join('') || '?');
  const aboutPerson = person => html([roleText(entry().act, person), person.age && t`${ageInAct(person.age)} dans l’acte`].filter(Boolean).join(' · '));

  function targetMarkup({ person, target, candidates }, unsure) {
    const project = host.getProject();
    const options = [...new Set([...project.people.has(target) ? [target] : [], ...candidates])].map(id => {
      const other = project.people.get(id);
      return `<option value="${html(id)}"${id === target ? ' selected' : ''}>${html([other.name, host.lifespan(other)].filter(Boolean).join(' · '))}</option>`;
    }).join('');
    return `<select id="act-target-${html(person.id)}" data-target aria-label="${html(t`Fiche ${ofName(actName(person))}`)}"${unsure ? ' class="is-unsure"' : ''}>
      ${options ? `<optgroup label="${t`Dans l’arbre`}">${options}</optgroup>` : ''}
      <option value="new"${target === 'new' ? ' selected' : ''}>${t`Nouvelle fiche`}</option>
      <option value="skip"${target === 'skip' ? ' selected' : ''}>${t`Ne pas ajouter`}</option>
      ${project.people.size ? `<option value="search">${t`Chercher dans l’arbre…`}</option>` : ''}
    </select>`;
  }

  const searchMarkup = person => state.searching === person.id ? `<div class="act-search"><input id="act-search" type="search" placeholder="${t`Nom de la personne dans l’arbre`}" aria-label="${t`Chercher dans l’arbre`}" autocomplete="off"><div class="act-found"></div></div>` : '';

  function personMarkup(part) {
    const { person, target, sure, rows, same } = part;
    const known = host.getProject().people.has(target);
    const doubt = sure ? '' : known ? t`Vérifie que c’est bien cette personne.` : t`Des fiches de l’arbre lui ressemblent : regarde dans la liste.`;
    return `<section class="act-person" data-person="${html(person.id)}" aria-label="${html(actName(person))}">
      <header><span class="avatar ${host.avatarTone(person)}" aria-hidden="true">${initials(person)}</span>
        <div><h4>${html(actName(person))}</h4><small>${aboutPerson(person)}</small></div></header>
      <div class="act-target"><label for="act-target-${html(person.id)}">${t`Fiche dans l’arbre`}</label>
        ${targetMarkup(part, doubt)}
        ${doubt ? `<p class="act-doubt">${icon('triangle-alert')} ${doubt}</p>` : ''}</div>
      ${searchMarkup(person)}
      ${rows.length ? `<div class="act-rows">${rows.map(rowMarkup).join('')}</div>` : ''}
      ${!rows.length ? `<p class="act-same">${icon('check')} ${t`Tout est déjà dans l’arbre.`}</p>` : same && known ? `<p class="act-same">${icon('check')} ${tn(same, '{n} information est déjà dans l’arbre.', '{n} informations sont déjà dans l’arbre.')}</p>` : ''}
    </section>`;
  }

  const skippedMarkup = part => `<li data-person="${html(part.person.id)}"><div><strong>${html(actName(part.person))}</strong><small>${aboutPerson(part.person)}</small></div>
    ${targetMarkup(part)}${searchMarkup(part.person)}</li>`;

  function marriageMarkup({ marriage, rows }) {
    if (!rows.length) return '';
    const name = id => actName(entry().act.people.find(person => person.id === id));
    return `<section class="act-person" aria-label="${t`Mariage`}"><header><span class="avatar rose" aria-hidden="true">${icon('heart')}</span>
      <div><h4>${html(t`${name(marriage.husband)} et ${name(marriage.wife)}`)}</h4><small>${t`Mariage`}</small></div></header><div class="act-rows">${rows.map(rowMarkup).join('')}</div></section>`;
  }

  function busyMarkup() {
    const current = steps.findIndex(([id]) => id === state.busy);
    const text = entry()?.text ?? state.draft;
    return `<div class="act-progress"><h3>${t`Lecture de l’acte`}</h3><p>${t`Compte une demi-minute par page. Tu peux réduire cette fenêtre et continuer à utiliser l’arbre.`}</p>
      <ol>${steps.map(([, label], index) => `<li class="${index < current ? 'is-done' : index === current ? 'is-current' : ''}"${index === current ? ' aria-current="step"' : ''}>
        <span class="act-step" aria-hidden="true">${index < current ? icon('check') : ''}</span>${label}</li>`).join('')}</ol>
      <p class="act-live" aria-hidden="true"${text ? '' : ' hidden'}>${html(text)}</p>
      <p class="sr-only" role="status">${steps[current][1]}…</p></div>`;
  }

  function pickMarkup() {
    const names = treeSurnames(host.getProject(), 400).filter(name => name.length > 2).map(name => [name, plainWords(name)]);
    const done = state.acts.length - left().length;
    return `<header class="act-summary"><h3>${done ? tn(left().length, 'Encore {n} acte dans ce document', 'Encore {n} actes dans ce document') : tn(state.acts.length, '{n} acte dans ce document', '{n} actes dans ce document')}</h3>
        <p>${done ? t`Choisis le suivant, ou ferme cette fenêtre si tu as fini.` : t`Choisis celui à lire. Tu pourras faire les autres ensuite.`}</p></header>
      <ul class="act-list">${state.acts.map(({ title, text, done }, index) => {
        const words = plainWords(`${title} ${text}`);
        const known = names.filter(([, key]) => words.includes(key)).slice(0, 4).map(([name]) => name);
        return `<li><button type="button" data-act="${index}"><span><strong>${html(title || t`Acte ${index + 1}`)}</strong>
          ${done ? `<small class="act-done">${icon('check')} ${t`Ajouté à l’arbre`}</small>` : known.length ? `<small class="act-known">${icon('users')} ${t`Noms de ton arbre : ${html(known.join(', '))}`}</small>` : ''}
          <small class="act-extract">${html(text.replace(/\s+/g, ' ').slice(0, 180))}</small></span>${icon('chevron-right')}</button></li>`;
      }).join('')}</ul>`;
  }

  function resultMarkup() {
    if (state.busy) return busyMarkup();
    if (several() && !entry()) return pickMarkup();
    const back = several() ? `<button type="button" class="act-back" data-pick>${icon('arrow-left')} ${t`Les ${state.acts.length} actes du document`}</button>` : '';
    if (!entry()?.act) return back + failedMarkup();
    const { act, plan } = entry();
    if (!act.people.length) {
      return `${back}<div class="act-message">${icon('users')}<h3>${t`Aucune personne trouvée`}</h3><p>${t`Corrige le texte lu, ou relis l’image avec un indice comme un nom ou une commune.`}</p>
        <div class="act-choices"><button type="button" class="import" data-tab="text">${t`Voir le texte lu`}</button>
          <button type="button" class="secondary" data-choose>${t`Choisir un autre fichier`}</button></div></div>`;
    }
    const active = plan.people.filter(part => part.target !== 'skip');
    const skipped = plan.people.filter(part => part.target === 'skip');
    const written = checkDate(act.date).value;
    return `${back}<header class="act-summary"><h3>${html(actKinds[act.kind])}</h3>
        <p>${html([act.place, written ? formatGedcomDate(written) : act.date, tn(act.people.length, '{n} personne', '{n} personnes')].filter(Boolean).join(' · '))}</p></header>
      <p class="act-warning">${icon('eye')}<span>${t`Compare avec le document : l’IA peut mal lire, surtout les noms et une écriture ancienne.`}</span></p>
      ${state.skipped ? `<p class="act-warning is-strong">${icon('triangle-alert')}<span>${t`Seules les ${maxPages} premières pages ont été lues.`}</span></p>` : ''}
      ${active.map(personMarkup).join('')}${plan.marriages.map(marriageMarkup).join('')}
      ${skipped.length ? `<h3 class="act-heading">${t`Aussi nommés dans l’acte`}</h3><ul class="act-skipped">${skipped.map(skippedMarkup).join('')}</ul>` : ''}`;
  }

  function renderFoot() {
    const current = entry();
    const ready = state.step === 'read' && Boolean(current?.act?.people.length) && !state.busy;
    const blocked = ready ? host.access() : '';
    // Nothing to save yet: the window only needs its way out while it reads.
    $('.editor-foot').hidden = !ready && !state.busy && !state.armed && !state.notice;
    $('#act-error').textContent = state.notice || (ready ? state.error || blocked : '');
    $('#act-minimize').hidden = !busy() || state.saving;
    const subject = current?.act?.people.find(person => person.id === current.act.subject);
    const attach = ready && host.canAttach() && current.plan.people.find(part => part.person === subject)?.target !== 'skip';
    $('.act-options').innerHTML = !ready || !subject ? '' : `
      ${attach ? `<label><input type="checkbox" data-option="attach"${current.attach ? ' checked' : ''}> <span>${t`Joindre le document`}<span class="act-whose"> ${t`à la fiche ${html(ofName(actName(subject)))}`}</span></span></label>` : ''}
      <label><input type="checkbox" data-option="keepText"${current.keepText ? ' checked' : ''}> ${t`Garder le texte lu en note`}</label>`;
    const count = ready ? planSize(current.plan) : 0;
    const saveable = count || attach && current?.attach || current?.keepText;
    $('#act-save').hidden = !ready;
    $('#act-save').disabled = !saveable || state.saving || Boolean(blocked);
    $('#act-save').innerHTML = state.saving ? `<span class="act-spinner" aria-hidden="true"></span> ${t`Enregistrement…`}` : `${t`Ajouter à l’arbre`}${count ? ` <span class="act-count">${count}</span>` : ''}`;
    $('#act-cancel').disabled = Boolean(state.saving);
    $('#act-cancel').textContent = state.busy ? t`Arrêter la lecture` : t`Annuler`;
    $('.act-options').hidden = $('.editor-buttons').hidden = state.armed;
    $('.editor-confirm').hidden = !state.armed;
    body.inert = Boolean(state.saving);
    renderStrip();
  }

  /** What the page shows while the window is put aside. */
  function renderStrip() {
    guard();
    strip.hidden = !state || dialog.open || state.step === 'choose';
    if (strip.hidden) return strip.replaceChildren();
    const act = entry()?.act;
    const [symbol, title, text, action] = state.busy ? ['', t`Lecture de l’acte…`, steps.find(([id]) => id === state.busy)[1], t`Rouvrir`]
      : several() && !entry() ? ['list', left().length < state.acts.length ? tn(left().length, 'Encore {n} acte à lire', 'Encore {n} actes à lire') : tn(state.acts.length, '{n} acte trouvé', '{n} actes trouvés'), '', t`Choisir un acte`]
        : act?.people.length ? ['circle-check', t`${actKinds[act.kind]} à vérifier`, t`Rien n’est encore ajouté à l’arbre`, t`Vérifier`]
          : ['circle-alert', act ? t`Aucune personne trouvée` : t`La lecture n’a pas abouti`, act ? t`Le texte lu peut être corrigé` : state.error, t`Voir`];
    const markup = `${symbol ? icon(symbol) : '<span class="act-spinner" aria-hidden="true"></span>'}<p><strong>${html(title)}</strong>${text ? ` <span>${html(text)}</span>` : ''}</p>`;
    // Kept as it is while nothing changes, so that it is announced once and keeps the focus.
    if (strip.dataset.shown !== title + text || !strip.firstChild) strip.innerHTML = `<div role="status">${markup}</div><button type="button" class="${state.busy ? 'secondary' : 'import'}">${action}</button>${finished() ? `<button type="button" class="icon-button" data-end aria-label="${t`Fermer cette lecture`}" title="${t`Fermer cette lecture`}">${icon('x')}</button>` : ''}`;
    strip.dataset.shown = title + text;
  }

  // Leaving the page would lose the reading: the browser asks first.
  let guarded = false;
  const warn = event => {
    event.preventDefault();
    event.returnValue = true;
  };
  function guard() {
    if (guarded === busy()) return;
    guarded = !guarded;
    window[guarded ? 'addEventListener' : 'removeEventListener']('beforeunload', warn);
  }

  function drawPages() {
    const image = body.querySelector('[data-page]');
    if (!image) return;
    const { src } = state.pages[state.page];
    if (image.getAttribute('src') !== src) image.src = src;
    image.parentElement.style.width = `${state.zoom * 100}%`;
    for (const thumb of body.querySelectorAll('[data-thumb]')) {
      thumb.firstChild.src = state.pages[thumb.dataset.thumb].src;
      thumb.setAttribute('aria-pressed', String(Number(thumb.dataset.thumb) === state.page));
    }
    const [less, more] = body.querySelectorAll('[data-zoom]');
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
    const compact = state.step === 'choose' || !state.busy && !state.pages.length;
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
    if (!waiting && state && entry()?.act && dialog.open) render();
  }

  // --- Reading ----------------------------------------------------------------

  async function run(steps) {
    running?.abort();
    const control = running = new AbortController();
    const mine = state;
    const live = () => state === mine && running === control;
    Object.assign(state, { error: '', notice: '', armed: false });
    try {
      await steps(control.signal, live);
    } catch (error) {
      reportError(error, 'act');
      if (!live() || error.name === 'AbortError') return;
      state.error = error.message || t`La lecture a échoué.`;
    }
    if (!live()) return;
    running = null;
    Object.assign(state, { busy: '', tab: 'result' });
    renderSource();
    render();
  }

  async function transcribe(signal, active) {
    Object.assign(state, { busy: 'text', draft: '', current: null });
    renderSource();
    render();
    const text = await host.transcribe({ images: state.pages.map(({ src }) => src), names: treeSurnames(host.getProject()), hint: state.hint }, partial => {
      if (!active()) return;
      state.draft = partial;
      const live = $('.act-live');
      if (!live) return;
      live.hidden = false;
      live.textContent = partial;
      live.scrollTop = live.scrollHeight;
    }, signal);
    if (!active()) return;
    if (!text) throw new Error(t`Aucun texte n’a été trouvé dans ce document.`);
    await separate(text, signal, active);
  }

  /** Takes the acts out of the text; a single one is read at once. */
  async function separate(text, signal, active) {
    state.acts = splitActs(text).map(newEntry);
    state.draft = joinActs(state.acts);
    state.current = several() ? null : 0;
    if (!several()) await extract(signal, active);
  }

  async function extract(signal, active) {
    const current = entry();
    if (!current) return separate(state.draft, signal, active);
    const again = !state.busy;
    state.busy = 'facts';
    if (again) renderSource();
    render();
    const facts = await host.extract([current.title, current.text].filter(Boolean).join('\n'), signal);
    if (!active()) return;
    Object.assign(current, { act: readAct(facts), targets: new Map(), checks: new Map() });
    state.searching = null;
    compute();
  }

  const start = (files, split = 'auto') => {
    state = { ...fresh(), step: 'read', files, split, busy: 'open' };
    body.replaceChildren();
    render();
    return run(async (signal, live) => {
      const { pages, skipped } = await readPages(files, split);
      if (!live()) return;
      Object.assign(state, { pages, skipped });
      await transcribe(signal, live);
    });
  };

  /** Puts the window aside; the reading goes on. */
  function minimize() {
    if (!busy() || state.saving) return;
    state.armed = false;
    dialog.close();
    renderFoot();
  }

  function restore() {
    compute();
    if (!dialog.open) dialog.showModal();
    renderSource();
    render();
    $('.act-result')?.focus({ preventScroll: true });
  }

  /** Stops what is being read, and keeps what was read before. */
  function stop() {
    running?.abort();
    running = null;
    if (!state.acts.length) return close(true);
    Object.assign(state, { busy: '', tab: 'result', current: several() && !entry()?.act ? null : state.current ?? 0 });
    if (!several() && !entry().act) return close(true);
    renderSource();
    render();
  }

  function open(files = []) {
    if (busy()) {
      if (files.length) state.notice = t`Termine ou abandonne cette lecture avant de déposer un autre document.`;
      return restore();
    }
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
    if (!force && busy() && !finished() && !state.armed) {
      Object.assign(state, { armed: true, notice: '' });
      renderFoot();
      return $('[data-keep]').focus();
    }
    running?.abort();
    running = null;
    state = null;
    if (dialog.open) dialog.close();
    renderStrip();
  }

  async function save() {
    if (state.saving || running) return;
    const current = entry();
    const { act, plan, text } = current;
    state.saving = true;
    state.error = '';
    renderFoot();
    try {
      const subject = act.people.find(person => person.id === act.subject);
      const attached = current.attach && host.canAttach() && plan.people.find(part => part.person === subject)?.target !== 'skip';
      const prepared = [];
      if (attached) for (const file of state.files) prepared.push({ ...await prepareFile(file), title: act.source || actKinds[act.kind] });
      const note = current.keepText ? `${act.source}\n${text}` : '';
      await host.save({ files: prepared, subject: actName(subject), change: project => applyAct(project, plan, { note }) });
      state.saving = false;
      current.done = true;
      if (!left().length) return close(true);
      // The other acts of the document wait in the strip, under the profile just completed.
      Object.assign(state, { current: null, armed: false, tab: 'result' });
      renderSource();
      render();
      minimize();
    } catch (error) {
      reportError(error, 'act');
      if (!state) return;
      state.saving = false;
      state.error = error.message || t`Impossible d’enregistrer.`;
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
    entry().targets.set(id, target);
    state.searching = null;
    compute();
    render();
  }

  dialog.addEventListener('click', event => {
    if (!state) return;
    const button = event.target.closest('button');
    if (!button) return;
    if (button.id === 'act-cancel' && state.busy) return stop();
    if (button.id === 'act-minimize') return minimize();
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
    if (button.dataset.thumb) {
      state.page = Number(button.dataset.thumb);
      renderSource();
      return $(`[data-thumb="${state.page}"]`).focus();
    }
    if (button.dataset.split) return start(state.files, button.dataset.split);
    if (button.hasAttribute('data-pick')) {
      Object.assign(state, { current: null, error: '', searching: null });
      renderSource();
      render();
      return $('.act-list button')?.focus();
    }
    if (button.dataset.act) {
      Object.assign(state, { current: Number(button.dataset.act), error: '' });
      if (!entry().act) return run(extract);
      compute();
      renderSource();
      render();
      return $('.act-result').focus();
    }
    if (button.dataset.zoom) {
      state.zoom = Math.min(maxZoom, Math.max(1, state.zoom * (button.dataset.zoom > 0 ? 1.4 : 1 / 1.4)));
      return drawPages();
    }
    if (button.dataset.found) return choosePerson(state.searching, button.dataset.found);
    if (button.hasAttribute('data-retry')) return state.pages.length ? run(state.acts.length ? extract : transcribe) : start(state.files, state.split);
    if (button.hasAttribute('data-extract')) return run(extract);
    if (button.hasAttribute('data-reread')) return run(transcribe);
  });
  dialog.addEventListener('input', event => {
    if (!state) return;
    if (event.target.id === 'act-text') {
      if (entry()) entry().text = event.target.value;
      else state.draft = event.target.value;
    }
    if (event.target.id === 'act-hint') state.hint = event.target.value;
    if (event.target.id === 'act-search') {
      const { matches } = searchPeople(host.getProject().people.values(), event.target.value, 6);
      $('.act-found').innerHTML = matches.map(person => `<button type="button" class="link-result" data-found="${html(person.id)}"><strong>${html(person.name)}</strong><small>${html(host.lifespan(person) || t`Dates inconnues`)}</small></button>`).join('')
        || (event.target.value.trim() ? `<p>${t`Aucune personne de ce nom dans l’arbre.`}</p>` : '');
    }
  });
  dialog.addEventListener('change', event => {
    const field = event.target;
    if (!state || !entry()?.act || state.busy) return;
    Object.assign(state, { armed: false, notice: '' });
    if (field.dataset.option) {
      entry()[field.dataset.option] = field.checked;
      return renderFoot();
    }
    if (field.dataset.check) entry().checks.set(field.dataset.check, field.checked);
    else if (field.dataset.value) {
      correctAct(entry().act, field.dataset.value, field.value);
      entry().checks.set(field.dataset.value, Boolean(field.value.trim()));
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
    // Escape never loses a reading: it puts the window aside.
    if (busy()) minimize();
    else close();
  });
  strip.addEventListener('click', event => {
    const button = event.target.closest('button');
    if (button) button.hasAttribute('data-end') ? close() : restore();
  });

  // The mouse drags a page larger than its frame; fingers already do.
  let grip = null;
  body.addEventListener('pointerdown', event => {
    const frame = event.target.closest('.act-pages');
    if (!frame || event.pointerType !== 'mouse' || event.button) return;
    grip = { frame, x: event.clientX + frame.scrollLeft, y: event.clientY + frame.scrollTop };
    frame.setPointerCapture(event.pointerId);
  });
  body.addEventListener('pointermove', event => {
    if (!grip) return;
    grip.frame.scrollLeft = grip.x - event.clientX;
    grip.frame.scrollTop = grip.y - event.clientY;
  });
  for (const name of ['pointerup', 'pointercancel']) body.addEventListener(name, () => { grip = null; });

  return { open, busy, minimize, close: () => busy() ? minimize() : dialog.open && close(true) };
}
