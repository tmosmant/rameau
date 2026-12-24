import { formatCount, listText, t, tn } from './i18n.js';
import { reportError } from './error-report.js';
import { familyOverview } from './kinship.js';
import { addToTree, planImport } from './tree-import.js';

const pageSize = 40;

/** What a file holds that could not be used, folded under its count. Empty when everything was understood. */
export function issuesMarkup(issues, html, open = false) {
  const count = issues.reduce((total, group) => total + group.count, 0);
  return count ? `<details class="import-issues"${open ? ' open' : ''}><summary>${tn(count, '{n} anomalie dans le fichier', '{n} anomalies dans le fichier')}</summary>
      <p>${t`L’export complet garde les liens tels quels. Les lignes illisibles, elles, n’y seront pas : garde le fichier d’origine.`}</p>
      ${issues.map(group => `<h3>${html(group.title)} (${formatCount(group.count)})</h3>
        <ul>${group.items.map(item => `<li>${html(item)}</li>`).join('')}${group.count > group.items.length ? `<li>${t`… et ${formatCount(group.count - group.items.length)} de plus`}</li>` : ''}</ul>`).join('')}
    </details>` : '';
}

/**
 * The window that asks what to do with a file: add it to the open tree, or open it as another tree. Nothing is written
 * before the last button.
 * host: { icon, html, lifespan, getProject, treeName, unsaved, choose, cancel, openAsNew(file), add(file, plan, result) }
 */
export function createImportDialog(dialog, host) {
  const { icon, html } = host;
  const $ = selector => dialog.querySelector(selector);
  const body = $('.import-body');
  const confirm = $('#import-confirm');
  // step: 'choose' | 'reading' | 'review' | 'failed'
  let state = { step: 'choose' };

  const chooseMarkup = title => `<button type="button" class="act-drop" data-choose>
      <strong>${title}</strong><span class="import">${icon('upload')} ${t`Choisir un fichier`}</span></button>
    <p class="tool-note">${t`Un fichier GEDCOM (.ged) de n’importe quel logiciel de généalogie, ou une archive avec les photos (.gdz, .zip).`}</p>`;

  function side(id, label) {
    const { both } = state.plan;
    const person = both.people.get(id);
    const { origins, unions } = familyOverview(both, id);
    const names = ids => listText(ids.map(other => both.people.get(other).name));
    const [parents, partners] = [origins.flatMap(item => item.parents), unions.flatMap(item => item.partners)];
    const lines = [[host.lifespan(person) || t`Dates inconnues`, person.place].filter(Boolean).join(' · '),
      parents.length && t`Parents : ${names(parents)}`, partners.length && t`Avec : ${names(partners)}`].filter(Boolean);
    return `<div class="twin"><small class="twin-side">${label}</small><strong>${html(person.name)}</strong>${lines.map(line => `<small>${html(line)}</small>`).join('')}</div>`;
  }

  function pairRow(pair) {
    const index = state.plan.pairs.indexOf(pair);
    return `<li class="check-card"><div class="twins">${side(pair.id, t`Dans ton arbre`)}${side(pair.other, t`Dans le fichier`)}</div>
      <label class="choice"><input type="checkbox" data-pair="${index}"${state.same.has(pair) ? ' checked' : ''}><span>${t`C’est la même personne`}
        <small>${html(`${pair.reasons.join(', ')}.`.replace(/^./, char => char.toUpperCase()))}</small></span></label></li>`;
  }

  function pairList(kind) {
    const pairs = state.plan.pairs.filter(pair => pair.sure === (kind === 'sure'));
    const shown = pairs.slice(0, state.shown[kind]);
    return `<ul class="check-list">${shown.map(pairRow).join('')}</ul>
      ${pairs.length > shown.length ? `<button type="button" class="add-button" data-more="${kind}">${t`Afficher la suite (${formatCount(pairs.length - shown.length)})`}</button>` : ''}`;
  }

  /** What the open tree would become, in a few lines. */
  function outcomeMarkup() {
    const { result, same } = state;
    const { added, completed, differences, loops, twoOrigins, changed, project } = result;
    const warning = text => `<p class="merge-warning">${icon('triangle-alert')}<span>${html(text)}</span></p>`;
    const some = ids => listText(ids.length > 3 ? [...ids.slice(0, 3).map(id => project.people.get(id).name), tn(ids.length - 3, '{n} autre personne', '{n} autres personnes')] : ids.map(id => project.people.get(id).name));
    if (loops.length) return warning(t`Quelqu’un deviendrait son propre ancêtre (${some(loops[0])}). Décoche une des personnes ci-dessous.`);
    if (!changed) return `<p class="import-same">${icon('circle-check')}<span>${differences.length ? t`Rien de nouveau : tout le reste du fichier est déjà dans ton arbre.` : t`Tout ce que contient ce fichier est déjà dans ton arbre.`}</span></p>`;
    const lines = [
      added.length && ['user-plus', tn(added.length, '<strong>{n} personne</strong> ajoutée', '<strong>{n} personnes</strong> ajoutées')],
      completed.length && ['pencil', tn(completed.length, '<strong>{n} personne</strong> de ton arbre complétée', '<strong>{n} personnes</strong> de ton arbre complétées')],
      same.size > completed.length && ['check', tn(same.size - completed.length, '<strong>{n} personne</strong> déjà là, sans rien de nouveau', '<strong>{n} personnes</strong> déjà là, sans rien de nouveau')],
      !added.length && !completed.length && ['heart', t`Des familles, des sources ou des notes complétées`],
    ].filter(Boolean);
    return `<ul class="import-outcome">${lines.map(([symbol, text]) => `<li>${icon(symbol)}<span>${text}</span></li>`).join('')}</ul>
      ${same.size ? '' : warning(t`Personne en commun : les deux familles seront côte à côte, sans lien entre elles.`)}
      ${twoOrigins.length ? warning(t`${some(twoOrigins)} : les parents ne sont pas les mêmes dans le fichier. Les deux couples seront gardés, à vérifier dans les outils.`) : ''}`;
  }

  function differencesMarkup() {
    const { differences } = state.result;
    if (!differences.length) return '';
    const { people } = state.plan.base;
    const shown = differences.slice(0, state.shown.differences);
    return `<section class="sheet-section"><h3>${tn(differences.length, '{n} information ne dit pas la même chose', '{n} informations ne disent pas la même chose')}</h3>
      <div class="segmented" role="radiogroup" aria-label="${t`Quelle version garder`}">
        ${[['tree', t`Garder mon arbre`], ['file', t`Prendre le fichier`]].map(([value, label]) =>
    `<label><input type="radio" name="import-prefer" value="${value}"${state.preferFile === (value === 'file') ? ' checked' : ''}><span>${label}</span></label>`).join('')}</div>
      <details data-fold="differences"${state.open.differences ? ' open' : ''}><summary>${t`Voir le détail`}</summary>
        <ul class="import-differences">${shown.map(({ id, label, values }) => `<li><strong>${html(people.get(id).name)}</strong> <span>${html(label)}</span>
          ${values.map((value, at) => `<span class="${at === Number(state.preferFile) ? 'is-kept' : 'is-left'}"><small>${at ? t`Fichier` : t`Arbre`}</small> <b>${html(value)}</b></span>`).join('')}</li>`).join('')}</ul>
        ${differences.length > shown.length ? `<button type="button" class="add-button" data-more="differences">${t`Afficher la suite (${formatCount(differences.length - shown.length)})`}</button>` : ''}
      </details></section>`;
  }

  /** The people the file itself holds twice, often because two branches of it meet. */
  function twinsMarkup() {
    const { twins } = state.file;
    if (!twins.length) return '';
    return `<div class="import-twins"><label class="choice"><input type="checkbox" name="import-unite"${state.unite ? ' checked' : ''}>
        <span>${tn(twins.length, 'Réunir {n} personne en double dans le fichier', 'Réunir {n} personnes en double dans le fichier')}
        <small>${t`Leurs unions et leurs enfants sont réunis aussi.`}</small></span></label>
      <details data-fold="twins"${state.open.twins ? ' open' : ''}><summary>${t`Voir le détail`}</summary>
        <ul>${twins.map(twin => `<li><strong>${html(twin.name)}</strong> ${html(host.lifespan(twin))}<small>${html(twin.reasons.join(', '))}</small></li>`).join('')}</ul></details></div>`;
  }

  function reviewMarkup() {
    const { file, target, plan, result, alone } = state;
    const { issues, name } = file;
    const project = chosen();
    const card = (value, title, detail) => `<label class="import-target"><input type="radio" name="import-target" value="${value}"${target === value ? ' checked' : ''}>
      <span><strong>${title}</strong><small>${detail}</small></span></label>`;
    const unsure = alone ? 0 : plan.pairs.filter(pair => !pair.sure).length;
    const sure = alone ? 0 : plan.pairs.length - unsure;
    return `<div class="import-file">${icon('file-text')}<span><strong>${html(name)}</strong>
        <small>${tn(project.people.size, '{n} personne', '{n} personnes')} · ${tn(project.families.size, '{n} famille', '{n} familles')}</small></span>
        <button type="button" class="section-edit" data-choose>${t`Changer`}</button></div>
      ${issuesMarkup(issues, html, state.open.issues)}
      ${twinsMarkup()}
      ${alone ? '' : `<div class="import-targets" role="radiogroup" aria-label="${t`Que faire de ce fichier`}">
        ${card('tree', t`L’ajouter à « ${html(host.treeName())} »`, t`Les personnes déjà dans ton arbre sont reconnues, sans doublon.`)}
        ${card('new', t`L’ouvrir comme un autre arbre`, host.unsaved() ? t`Attention : « ${html(host.treeName())} » n’est pas encore enregistré, il sera perdu.` : t`« ${html(host.treeName())} » ne change pas.`)}
      </div>`}
      ${target === 'new' ? '' : `<section class="sheet-section" aria-live="polite">${outcomeMarkup()}</section>
        ${unsure ? `<section class="sheet-section"><h3>${tn(unsure, '{n} personne à vérifier', '{n} personnes à vérifier')}</h3>
          <p>${t`Coche si c’est la même personne. Dans le doute, laisse décoché : les deux fiches sont gardées, et tu pourras les fusionner plus tard.`}</p>${pairList('unsure')}</section>` : ''}
        ${result.loops.length ? '' : differencesMarkup()}
        ${sure ? `<section class="sheet-section"><details data-fold="sure"${state.open.sure ? ' open' : ''}><summary>${tn(sure, '{n} personne reconnue', '{n} personnes reconnues')}</summary>
          ${state.open.sure ? pairList('sure') : ''}</details></section>` : ''}`}`;
  }

  function render() {
    const { step, target, result, busy } = state;
    const scroll = body.scrollTop;
    body.setAttribute('aria-busy', step === 'reading');
    body.innerHTML = step === 'choose' ? chooseMarkup(t`Dépose ton fichier ici`)
      : step === 'reading' ? `<div class="import-reading" role="status"><span class="act-spinner" aria-hidden="true"></span><p>${html(state.message)}</p></div>`
        : step === 'failed' ? `<p class="merge-warning" role="alert">${icon('circle-alert')}<span>${html(state.error)}</span></p>${chooseMarkup(t`Essaie avec un autre fichier`)}`
          : reviewMarkup();
    body.scrollTop = scroll;
    confirm.hidden = step !== 'review';
    if (step !== 'review') return;
    confirm.textContent = busy ? t`Enregistrement…` : target === 'new' ? t`Ouvrir le fichier` : t`Ajouter à l’arbre`;
    confirm.disabled = busy || target === 'tree' && Boolean(!result.changed || result.loops.length);
  }

  /** Draws again without losing the place of whoever uses the keyboard. */
  function redraw() {
    const { name, value, dataset } = document.activeElement ?? {};
    render();
    const again = dataset?.pair ? body.querySelector(`[data-pair="${dataset.pair}"]`) : name ? [...body.querySelectorAll(`input[name="${name}"]`)].find(input => input.value === value) : null;
    again?.focus({ preventScroll: true });
  }

  const chosen = () => state.unite ? state.file.joined : state.file.project;
  function compare() {
    if (state.alone) return;
    state.plan = planImport(host.getProject(), chosen(), state.file.earlierNames);
    state.same = new Set(state.plan.pairs.filter(pair => pair.sure));
    compute();
  }
  const compute = () => { state.result = addToTree(state.plan, state.same, state.preferFile); };
  const fail = error => {
    state = { step: 'failed', error: error.message || t`Impossible de lire ce fichier.` };
    render();
    body.querySelector('[data-choose]').focus();
  };
  // Lets the browser show the message before a long calculation.
  const painted = () => new Promise(resolve => { requestAnimationFrame(() => setTimeout(resolve)); });

  function show() {
    $('#import-error').textContent = '';
    if (!dialog.open) dialog.showModal();
  }

  body.addEventListener('change', event => {
    const { name, value, checked, dataset } = event.target;
    if (state.step !== 'review' || state.busy) return;
    if (name === 'import-target') state.target = value;
    else if (name === 'import-unite') state.unite = checked;
    else if (name === 'import-prefer') state.preferFile = value === 'file';
    else if (dataset.pair) state.same[checked ? 'add' : 'delete'](state.plan.pairs[dataset.pair]);
    if (name === 'import-unite') compare();
    else if (name !== 'import-target') compute();
    redraw();
  });
  body.addEventListener('toggle', event => {
    if (state.step !== 'review') return;
    const fold = event.target.dataset.fold ?? 'issues';
    if (state.open[fold] === event.target.open) return;
    state.open[fold] = event.target.open;
    // The list of everyone recognised can be long: it is only written once asked for.
    if (fold === 'sure') event.target.querySelector('summary').insertAdjacentHTML('afterend', event.target.open && !event.target.querySelector('ul') ? pairList('sure') : '');
  }, true);
  dialog.addEventListener('click', async event => {
    const button = event.target.closest('button');
    if (!button || state.busy) return;
    if (button.hasAttribute('data-close')) return dialog.close();
    if (button.hasAttribute('data-choose')) return host.choose();
    if (button.dataset.more) {
      const { scrollTop } = body;
      state.shown[button.dataset.more] += pageSize;
      render();
      body.scrollTop = scrollTop;
      return;
    }
    if (button !== confirm) return;
    const { file, target, plan, result } = state;
    const project = chosen();
    if (target === 'new') {
      dialog.close();
      return host.openAsNew({ ...file, project });
    }
    state.busy = true;
    $('#import-error').textContent = '';
    render();
    for (const control of dialog.querySelectorAll('button, input')) control.disabled = true;
    try {
      await host.add(file, plan, result);
      state.busy = false;
      dialog.close();
    } catch (error) {
      reportError(error, 'import');
      state.busy = false;
      $('#import-error').textContent = error.message || t`Impossible d’enregistrer cet arbre.`;
    }
    for (const control of dialog.querySelectorAll('button, input')) control.disabled = false;
    if (dialog.open) render();
  });
  dialog.addEventListener('cancel', event => { if (state.busy) event.preventDefault(); });
  dialog.addEventListener('close', () => {
    // Told late: the window may be open again by now.
    if (dialog.open) return;
    if (state.step === 'reading') host.cancel();
    // The file and the trees made from it can be large.
    state = { step: 'choose' };
    body.replaceChildren();
  });

  return {
    /** Without a file yet: the window asks for one. */
    open() {
      state = { step: 'choose' };
      show();
      render();
    },
    reading(name) {
      state = { step: 'reading', message: t`Lecture de « ${name} »…` };
      show();
      render();
    },
    /**
     * file: { name, project, joined, twins, files, earlierNames, issues }, see tidyFile(). alone: there is no tree to complete,
     * only the people the file holds twice to talk about.
     */
    async review(file, alone = false) {
      const reading = state = { step: 'reading', message: t`Comparaison avec ton arbre…` };
      show();
      render();
      await painted();
      if (state !== reading) return;
      try {
        state = {
          step: 'review', file, alone, unite: file.twins.length > 0, preferFile: false, busy: false, target: 'new',
          open: {}, shown: { sure: pageSize, unsure: pageSize, differences: pageSize },
        };
        compare();
        // A file about nobody of the tree is more likely another family.
        if (!alone && state.plan.pairs.length) state.target = 'tree';
      } catch (error) {
        reportError(error, 'import');
        return fail(error);
      }
      render();
      body.scrollTop = 0;
      (body.querySelector('[name="import-target"]:checked') ?? confirm).focus({ preventScroll: true });
    },
    fail,
    close() { if (dialog.open) dialog.close(); },
    busy: () => Boolean(dialog.open && state.busy),
  };
}
