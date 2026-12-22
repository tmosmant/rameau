import { t, tn } from './i18n.js';
import { reportError } from './error-report.js';
import { familyOverview } from './kinship.js';
import { mergeError, mergePeople, richerFirst } from './merge.js';

/**
 * The window that merges two records of the same person: both are shown side by side, and a
 * choice is asked only where they disagree.
 * host: { icon, html, getProject, lifespan, avatarTone, onMerge(result, dropId) }
 */
export function createMergeDialog(dialog, { icon, html, getProject, lifespan, avatarTone, onMerge }) {
  const $ = selector => dialog.querySelector(selector);
  const body = $('.merge-body');
  let state = null;

  const person = id => getProject().people.get(id);
  const names = (project, ids) => ids.map(id => project.people.get(id).name).join(', ');

  function relatives(project, id) {
    const { origins, unions } = familyOverview(project, id);
    const parents = origins.flatMap(item => item.parents);
    return [
      parents.length ? [t`Parents`, names(project, parents)] : null,
      ...unions.map(({ partners, children }) => [partners.length ? t`Avec ${names(project, partners)}` : t`Partenaire inconnu`,
        children.length ? names(project, children) : t`Pas d’enfant renseigné`]),
    ].filter(Boolean);
  }

  function choice(row, side) {
    const value = row.values[side];
    if (!row.conflict) return `<span class="merge-value${value ? '' : ' is-empty'}">${html(value || '—')}</span>`;
    const checked = (state.choices[row.key] ?? row.suggested) === side;
    return `<label class="merge-value is-choice"><input type="radio" name="merge-${html(row.key)}" data-row="${html(row.key)}" value="${side}"${checked ? ' checked' : ''}>
      <span>${html(value)}</span></label>`;
  }

  function render() {
    const { keepId, dropId, result } = state;
    const conflicts = result.rows.filter(row => row.conflict);
    const rows = [...conflicts, ...result.rows.filter(row => !row.conflict)];
    const head = (id, side) => `<div class="merge-person"><span class="avatar ${avatarTone(person(id))}" aria-hidden="true">${html(person(id).initials)}</span>
      <span><strong>${html(person(id).name)}</strong><small>${html(lifespan(person(id)) || t`Dates inconnues`)}</small></span>
      ${conflicts.length > 1 ? `<button type="button" class="chip" data-side="${side}">${t`Tout prendre ici`}</button>` : ''}</div>`;
    body.innerHTML = `<p class="tool-note">${conflicts.length
      ? t`Les deux fiches ne disent pas la même chose sur les lignes en couleur : choisis la bonne valeur. Tout le reste est gardé.`
      : t`Les deux fiches ne se contredisent pas : tout ce qu’elles contiennent est gardé.`}</p>
      ${result.warnings.map(text => `<p class="merge-warning">${icon('triangle-alert')}<span>${html(text)}</span></p>`).join('')}
      <div class="merge-table">
        <div class="merge-row merge-head"><span></span>${head(keepId, 0)}${head(dropId, 1)}</div>
        ${rows.map(row => `<div class="merge-row${row.conflict ? ' is-conflict' : ''}"${row.conflict ? ` role="radiogroup" aria-label="${html(row.label)}"` : ''}>
          <span class="merge-label">${html(row.label)}</span>${choice(row, 0)}${choice(row, 1)}</div>`).join('')}
      </div>
      <h3 class="tool-heading">${t`Famille après la fusion`}</h3>
      <dl class="merge-family">${relatives(result.project, keepId).map(([label, text]) => `<div><dt>${html(label)}</dt><dd>${html(text)}</dd></div>`).join('')
        || `<div><dt>${t`Aucun proche relié`}</dt></div>`}</dl>
      <p class="tool-note">${t`Professions, notes, sources et autres événements des deux fiches sont réunis, sans répétition.`}</p>`;
    $('#merge-status').textContent = conflicts.length ? tn(conflicts.length, '{n} valeur à vérifier', '{n} valeurs à vérifier') : '';
  }

  function compute() {
    state.result = mergePeople(getProject(), state.keepId, state.dropId, state.choices);
  }

  function setBusy(busy) {
    state.busy = busy;
    for (const control of dialog.querySelectorAll('button, input')) control.disabled = busy;
    $('#merge-confirm').textContent = busy ? t`Fusion…` : t`Fusionner`;
  }

  body.addEventListener('change', event => {
    const { row } = event.target.dataset;
    if (!row) return;
    state.choices[row] = Number(event.target.value);
    compute();
  });
  dialog.addEventListener('click', async event => {
    const button = event.target.closest('button');
    if (!button || !state || state.busy) return;
    if (button.hasAttribute('data-close')) return dialog.close();
    if (button.dataset.side) {
      const side = Number(button.dataset.side);
      for (const row of state.result.rows) if (row.conflict) state.choices[row.key] = side;
      compute();
      render();
      return body.querySelector(`[data-side="${side}"]`).focus();
    }
    if (button.id !== 'merge-confirm') return;
    $('#merge-error').textContent = '';
    setBusy(true);
    try {
      await onMerge(state.result, state.dropId);
      setBusy(false);
      dialog.close();
    } catch (error) {
      reportError(error, 'merge');
      setBusy(false);
      $('#merge-error').textContent = error.message || t`Impossible de fusionner ces fiches.`;
    }
  });
  dialog.addEventListener('cancel', event => { if (state?.busy) event.preventDefault(); });

  return {
    open(people) {
      const [keepId, dropId] = richerFirst(getProject(), people);
      const error = mergeError(getProject(), keepId, dropId);
      if (error) throw new Error(error);
      state = { keepId, dropId, choices: {}, busy: false };
      compute();
      render();
      $('#merge-error').textContent = '';
      dialog.showModal();
      body.scrollTop = 0;
      (body.querySelector('input:checked') ?? $('#merge-confirm')).focus({ preventScroll: true });
    },
    close() { if (dialog.open) dialog.close(); },
    route: () => ({ name: 'merge', people: [state.keepId, state.dropId] }),
    busy: () => Boolean(dialog.open && state?.busy),
  };
}
