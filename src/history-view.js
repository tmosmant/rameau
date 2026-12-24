import { locale, t, tn } from './i18n.js';
import { reportError } from './error-report.js';
import { canUndo, changeActions, withUndone } from './history.js';

const symbols = { create: 'user-plus', edit: 'pencil', link: 'link', unlink: 'unlink', merge: 'merge', media: 'image', unmedia: 'trash-2', act: 'scan-text', import: 'file-up', undo: 'undo-2', redo: 'redo-2' };
const pageSize = 60;
const maxLines = 14;
// A whole file can touch thousands of records.
const maxRecords = 60;

/**
 * The "Historique" tab of the tools: what changed in the tree, by whom, with a way back.
 * host: { icon, html, account, loadHistory, loadChange(revision), undoChange(entry) }; refresh redraws the tab.
 */
export function createHistoryTab(host, { empty, refresh }) {
  const { icon, html } = host;
  let state = { status: 'idle', entries: [] };
  let shown = pageSize;
  let request = 0;

  async function load() {
    const current = ++request;
    state = { status: 'loading', entries: state.entries, open: null, details: new Map(), message: state.message };
    try {
      const entries = withUndone(await host.loadHistory());
      if (current !== request) return;
      state = { ...state, status: 'ready', entries };
    } catch (error) {
      reportError(error, 'history');
      if (current !== request) return;
      state = { ...state, status: 'error', entries: [], message: { text: error.message, error: true } };
    }
    refresh();
  }

  function detailsMarkup(revision) {
    const details = state.details.get(revision);
    if (!details) return `<p class="tool-note">${t`Lecture…`}</p>`;
    if (details.error) return `<p class="tool-note">${html(details.error)}</p>`;
    if (!details.length) return `<p class="tool-note">${t`Seul l’ordre des informations a changé.`}</p>`;
    return details.slice(0, maxRecords).map(({ title, status, lines }) => `<div class="change-record">
        <h4>${html(title)}${status === 'changed' ? '' : `<small>${status === 'added' ? t`ajoutée` : t`supprimée`}</small>`}</h4>
        <ul>${lines.slice(0, maxLines).map(({ label, before, after }) => `<li><span>${html(label)}</span>
          <span>${before ? `<del>${html(before)}</del>` : ''}${before && after ? ' ' : ''}${after ? `<ins>${html(after)}</ins>` : ''}</span></li>`).join('')}
        ${lines.length > maxLines ? `<li><span></span><span>${tn(lines.length - maxLines, 'et {n} autre information', 'et {n} autres informations')}</span></li>` : ''}</ul></div>`).join('') + (details.length > maxRecords ? `<p class="tool-note">${tn(details.length - maxRecords, 'et {n} autre fiche', 'et {n} autres fiches')}</p>` : '');
  }

  function entryRow(entry) {
    const { revision, action, subject, at, author, undone } = entry;
    const open = state.open === revision;
    const time = new Date(at).toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' });
    const who = author ? author === host.account() ? t`toi` : author : '';
    return `<li class="change${undone ? ' is-undone' : ''}">
      <div class="change-row">
        <button type="button" class="change-toggle" data-change="${revision}" aria-expanded="${open}">
          <span class="date-kind is-${html(action)}">${icon(symbols[action] ?? 'pencil')}</span>
          <span class="date-text"><strong>${html(subject || t`Arbre`)}</strong><small>${html([changeActions[action], time, who && t`par ${who}`].filter(Boolean).join(' · '))}</small></span>
          ${icon('chevron-down')}
        </button>
        ${undone ? `<span class="change-state">${t`Annulée`}</span>`
          : !canUndo(action) ? `<span class="change-state">${t`Définitif`}</span>` : `<button type="button" class="section-edit" data-undo="${revision}"${state.busy ? ' disabled' : ''}
            aria-label="${html(`${t`Annuler|défaire`} : ${changeActions[action]}, ${subject}`)}">${icon('undo-2')} ${action === 'undo' ? t`Rétablir` : t`Annuler|défaire`}</button>`}
      </div>
      ${open ? `<div class="change-details">${detailsMarkup(revision)}</div>` : ''}</li>`;
  }

  async function toggle(revision) {
    state.open = state.open === revision ? null : revision;
    refresh();
    if (state.open === null || state.details.has(revision)) return;
    const { details } = state;
    try {
      details.set(revision, await host.loadChange(revision));
    } catch (error) {
      reportError(error, 'history');
      details.set(revision, { error: error.message || t`Impossible de lire cette modification.` });
    }
    if (state.details === details) refresh();
  }

  async function undo(revision) {
    const entry = state.entries.find(item => item.revision === revision);
    if (!entry || state.busy) return;
    state.busy = true;
    state.message = null;
    refresh();
    try {
      await host.undoChange(entry);
      state.message = { text: entry.action === 'undo' ? t`La modification est rétablie.` : t`La modification est annulée.` };
    } catch (error) {
      reportError(error, 'history');
      state.message = { text: error.message || t`Impossible d’annuler cette modification.`, error: true };
    }
    state.busy = false;
    await load();
  }

  return {
    load() {
      state.message = null;
      shown = pageSize;
      return load();
    },
    reload: load,
    markup() {
      const { entries, status, message } = state;
      const notice = message ? `<p class="tool-notice${message.error ? ' is-error' : ''}" role="status">${html(message.text)}</p>` : '';
      if (!entries.length) {
        return notice + (status === 'ready' ? empty('history', t`Aucune modification pour l’instant`, t`Chaque fiche ajoutée, modifiée ou fusionnée apparaîtra ici, et tu pourras l’annuler.`)
          : status === 'error' ? '' : `<p class="tool-note">${t`Lecture de l’historique…`}</p>`);
      }
      let current = '';
      const rows = entries.slice(0, shown).map(entry => {
        const date = new Date(entry.at);
        const days = Math.round((new Date().setHours(0, 0, 0, 0) - new Date(entry.at).setHours(0, 0, 0, 0)) / 864e5);
        const title = days === 0 ? t`Aujourd’hui` : days === 1 ? t`Hier` : date.toLocaleDateString(locale, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
        const heading = title === current ? '' : `${current ? '</ul>' : ''}<h3 class="tool-heading">${title}</h3><ul class="date-list">`;
        current = title;
        return heading + entryRow(entry);
      }).join('');
      return `${notice}${rows}</ul>
        ${entries.length > shown ? `<button type="button" class="add-button" data-older>${t`Afficher la suite (${entries.length - shown})`}</button>` : ''}
        <p class="tool-note">${t`Les 200 dernières modifications sont gardées. Une annulation peut elle-même être rétablie.`}</p>`;
    },
    /** Handles a click on one of the tab's buttons; returns false for any other. */
    click(target) {
      if (target.dataset.change) toggle(Number(target.dataset.change));
      else if (target.dataset.undo) undo(Number(target.dataset.undo));
      else if (target.matches('[data-older]')) {
        shown += pageSize;
        refresh();
      } else return false;
      return true;
    },
  };
}
