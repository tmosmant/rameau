// The administrator's dashboard: who uses Rameau, when, and the room left. The figures come from worker/admin.js.
import { reportError } from './error-report.js';
import { changeActions } from './history.js';
import { formatCount, locale, t, tn } from './i18n.js';
import { setMarkup } from './markup.js';

const hour = 60 * 60 * 1000;
const day = 24 * hour;
const startOfDay = at => new Date(at).setHours(0, 0, 0, 0);

/** Changes of each of the last days, oldest first, in the time zone of the browser: [{ at, count }]. */
export function changesByDay(activity, now, days) {
  const counts = new Map();
  for (const item of activity) {
    const at = startOfDay(item.hour * hour);
    counts.set(at, (counts.get(at) ?? 0) + item.changes);
  }
  const today = new Date(now);
  return Array.from({ length: days }, (_, index) => {
    // By date and not by adding 24 hours: some days have 23 or 25.
    const at = new Date(today.getFullYear(), today.getMonth(), today.getDate() - days + 1 + index).getTime();
    return { at, count: counts.get(at) ?? 0 };
  });
}

/** Total of the changes shown, by author or by action, largest first: [[key, count]]. */
export function changesBy(activity, key, since) {
  const counts = new Map();
  for (const item of activity) if (item.hour * hour >= since) counts.set(item[key], (counts.get(item[key]) ?? 0) + item.changes);
  return [...counts].sort((a, b) => b[1] - a[1]);
}

const dateText = (at, options = { day: 'numeric', month: 'short', year: 'numeric' }) => new Date(at).toLocaleDateString(locale, options);
/** "Aujourd’hui", "Hier" or the date, with the time when it is known. */
function when(at, now, withTime) {
  const days = Math.round((startOfDay(now) - startOfDay(at)) / day);
  const name = days <= 0 ? t`Aujourd’hui` : days === 1 ? t`Hier` : dateText(at);
  return withTime ? `${name}, ${new Date(at).toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' })}` : name;
}
function sizeText(bytes) {
  const [value, unit] = bytes >= 1e9 ? [bytes / 1e9, 'gigabyte'] : [bytes / 1e6, 'megabyte'];
  return new Intl.NumberFormat(locale, { style: 'unit', unit, maximumFractionDigits: 1 }).format(value);
}

/** 0.76 → "0,8 %", 3 → "3 %": a small share is not shown as nothing. */
export function shareText(used, limit) {
  const share = used / limit;
  if (used && share < .001) return `< ${new Intl.NumberFormat(locale, { style: 'percent', maximumFractionDigits: 1 }).format(.001)}`;
  return new Intl.NumberFormat(locale, { style: 'percent', maximumFractionDigits: share < .1 ? 1 : 0 }).format(share);
}

/** host: { icon(name), html(text), load() → figures, loadQuotas() → quotas of Cloudflare, changed() after another tab } */
export function createAdmin({ icon, html, load, loadQuotas, changed }) {
  const dialog = document.createElement('dialog');
  dialog.id = 'admin-dialog';
  dialog.tabIndex = -1;
  dialog.setAttribute('aria-labelledby', 'admin-title');
  dialog.innerHTML = `<header class="admin-head"><div>
      <button class="secondary" type="button" data-close>${icon('arrow-left')} ${t`Retour`}</button>
      <h2 id="admin-title">${t`Tableau de bord`}</h2>
      <button class="secondary" type="button" data-refresh>${icon('rotate-cw')} ${t`Actualiser`}</button></div>
      <nav class="editor-tabs" aria-label="${t`Tableau de bord`}"></nav></header>
    <div class="admin-scroll"><div class="admin-page" aria-live="polite"></div></div>`;
  document.body.append(dialog);
  const page = dialog.querySelector('.admin-page');
  const refresh = dialog.querySelector('[data-refresh]');
  const nav = dialog.querySelector('nav');
  const tabs = { accounts: t`Comptes`, activity: t`Activité`, quotas: t`Quotas` };
  let tab = 'accounts';
  let days = [];
  let figures = null;
  let quotas = null;

  const section = (title, content) => `<section><h3>${title}</h3>${content}</section>`;
  const dayText = ({ at, count }) => `${dateText(at, { weekday: 'long', day: 'numeric', month: 'long' })} : ${tn(count, '{n} modification', '{n} modifications')}`;

  function summary({ accounts, now }) {
    const active = accounts.filter(({ seenAt }) => seenAt > now - 7 * day).length;
    const last = Math.max(0, ...accounts.map(({ changedAt }) => changedAt ?? 0));
    return `<p class="admin-summary"><strong>${tn(active, '{n} personne a utilisé Rameau ces 7 derniers jours', '{n} personnes ont utilisé Rameau ces 7 derniers jours')}</strong>
      ${last ? `<span>${t`Dernière modification : ${when(last, now, true).toLocaleLowerCase(locale)}`}</span>` : ''}</p>`;
  }

  function accountsTable({ accounts, activity, shares, now }) {
    const changes = new Map(changesBy(activity, 'author', days[0].at));
    const sum = key => accounts.reduce((total, account) => total + account[key], 0);
    const shared = (shares.reader ?? 0) + (shares.editor ?? 0);
    const labels = { seen: t`Dernière visite`, changed: t`Dernière modification`, changes: t`Modifications en ${days.length} jours`, trees: t`Arbres`, people: t`Fiches` };
    const cell = (key, value) => `<td data-label="${labels[key]}"${['seen', 'changed'].includes(key) ? '' : ' class="is-number"'}>${value}</td>`;
    return `<table class="admin-table"><thead><tr><th scope="col">${t`Compte`}</th>${Object.entries(labels).map(([key, label]) =>
      `<th scope="col"${['seen', 'changed'].includes(key) ? '' : ' class="is-number"'}>${label}</th>`).join('')}</tr></thead>
      <tbody>${accounts.map(account => `<tr><th scope="row">${html(account.email)}<small>${t`Inscrit le ${dateText(account.createdAt)}`}${account.verified ? '' : `, ${t`adresse non confirmée`}`}</small></th>
        ${cell('seen', when(account.seenAt, now, true))}${cell('changed', account.changedAt ? when(account.changedAt, now, true) : t`Jamais`)}
        ${cell('changes', formatCount(changes.get(account.email) ?? 0))}${cell('trees', formatCount(account.trees))}${cell('people', formatCount(account.people))}</tr>`).join('')}</tbody>
      <tfoot><tr><th scope="row" colspan="3">${tn(accounts.length, '{n} compte', '{n} comptes')}<small>${tn(shared, '{n} partage', '{n} partages')}</small></th>
        ${cell('changes', formatCount([...changes.values()].reduce((total, count) => total + count, 0)))}${cell('trees', formatCount(sum('trees')))}${cell('people', formatCount(sum('people')))}</tr></tfoot></table>
      <p class="admin-note">${t`La dernière visite est connue à une heure près. Les arbres gardés sur un appareil, sans compte, ne sont pas comptés.`}</p>`;
  }

  const chartNote = () => {
    const total = days.reduce((sum, { count }) => sum + count, 0);
    return total ? tn(total, '{n} modification en {0} jours', '{n} modifications en {0} jours', days.length) : t`Aucune modification pour l’instant`;
  };
  function chart() {
    const most = Math.max(1, ...days.map(({ count }) => count));
    // One date a week, counted back from today.
    const dated = index => (days.length - 1 - index) % 7 === 0;
    return `<p class="day-note" data-day-note>${chartNote()}</p>
      <div class="day-chart"><span class="day-most">${formatCount(most)}</span>
        <ul>${days.map((item, index) => `<li data-day="${index}" aria-label="${dayText(item)}"><i data-style="height:${item.count ? Math.max(2, item.count / most * 100) : 0}%"></i>${dated(index)
    ? `<span aria-hidden="true">${index === days.length - 1 ? t`Aujourd’hui` : dateText(item.at, { day: 'numeric', month: 'short' })}</span>` : ''}</li>`).join('')}</ul></div>`;
  }

  function actionsList({ activity }) {
    const actions = changesBy(activity, 'action', days[0].at);
    if (!actions.length) return `<p class="admin-note">${t`Aucune modification pour l’instant`}</p>`;
    return `<ul class="stat-bars">${actions.map(([action, count]) => `<li><span>${html(changeActions[action] ?? action)}</span>
      <span class="stat-track"><i data-style="width:${Math.max(1, count / actions[0][1] * 100)}%"></i></span><b>${formatCount(count)}</b></li>`).join('')}</ul>`;
  }

  function storageList({ storage, now }) {
    const rows = [
      [t`Arbres`, t`${sizeText(storage.database)} sur ${sizeText(storage.maxDatabase)}`],
      [t`Photos et documents`, t`${sizeText(storage.files)} sur ${sizeText(storage.maxFiles)}`],
      [t`Dernière sauvegarde`, storage.lastBackup ? when(storage.lastBackup, now, true) : t`Aucune, la prochaine est dimanche`],
    ];
    return `<dl class="admin-facts">${rows.map(([name, value]) => `<div><dt>${name}</dt><dd>${value}</dd></div>`).join('')}</dl>`;
  }

  function quotasTable({ missing, failed, quotas, resetsAt }) {
    if (missing) return `<p class="admin-note">${t`Pas encore reliés : il manque le jeton de lecture de Cloudflare.`}</p>`;
    if (failed) return `<p class="admin-note">${t`Cloudflare n’a pas donné les quotas. Réessayez dans un moment.`}</p>`;
    const names = {
      requests: [t`Requêtes`, t`par jour`], rowsRead: [t`Lignes lues dans la base`, t`par jour`], rowsWritten: [t`Lignes écrites dans la base`, t`par jour`],
      neurons: [t`Lecture d’actes par l’IA`, t`neurones par jour`], fileBytes: [t`Fichiers stockés`, t`photos et sauvegardes`],
      fileWrites: [t`Envois de fichiers`, t`par mois`], fileReads: [t`Lectures de fichiers`, t`par mois`],
    };
    const labels = [t`Utilisé`, t`Tout le compte`, t`Limite gratuite`, t`Dont Rameau`];
    const cell = (index, value, high) => `<td data-label="${labels[index]}" class="is-number${high ? ' is-high' : ''}">${value}</td>`;
    const rows = quotas.map(({ name, used, limit, rameau }) => {
      const text = name === 'fileBytes' ? sizeText : formatCount;
      return `<tr><th scope="row">${names[name][0]}<small>${names[name][1]}</small></th>
        ${cell(0, shareText(used, limit), used >= limit * .8)}${cell(1, text(used))}${cell(2, text(limit))}${cell(3, rameau === null ? t`Non précisé` : text(rameau))}</tr>`;
    });
    const reset = new Date(resetsAt).toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' });
    return `<table class="admin-table"><thead><tr><th scope="col">${t`Quota`}</th>${labels.map(label => `<th scope="col" class="is-number">${label}</th>`).join('')}</tr></thead>
      <tbody>${rows.join('')}</tbody></table>
      <p class="admin-note">${t`Les limites sont communes à tous vos projets Cloudflare. Celles du jour repartent de zéro à ${reset}. Les chiffres peuvent avoir quelques minutes de retard.`}</p>`;
  }

  dialog.addEventListener('click', event => {
    if (event.target.closest('[data-close]')) dialog.close();
    if (event.target.closest('[data-refresh]')) read();
    const button = event.target.closest('[data-tab]');
    if (!button || button.dataset.tab === tab) return;
    tab = button.dataset.tab;
    render();
    page.parentElement.scrollTop = 0;
    changed();
  });
  // The day under the pointer, or the finger, is told above the bars.
  dialog.addEventListener('pointerover', event => {
    const item = event.target.closest('[data-day]');
    const note = dialog.querySelector('[data-day-note]');
    if (note) note.textContent = item ? dayText(days[item.dataset.day]) : chartNote();
  });

  const content = {
    accounts: () => summary(figures) + section(t`Comptes`, accountsTable(figures)),
    activity: () => section(t`Modifications par jour`, chart()) + section(t`Ce qui a été fait`, actionsList(figures)),
    quotas: () => section(t`Place utilisée`, storageList(figures)) + section(t`Quotas Cloudflare`, quotas ? quotasTable(quotas) : `<p class="admin-note">${t`Lecture…`}</p>`),
  };
  function render() {
    for (const button of nav.children) button.setAttribute('aria-current', button.dataset.tab === tab);
    if (!figures) return;
    setMarkup(page, content[tab]());
    if (tab === 'quotas' && !quotas) readQuotas();
  }

  /** Cloudflare is only asked when its tab is open. */
  async function readQuotas() {
    const asked = figures;
    const answer = await loadQuotas().catch(error => (reportError(error, 'account'), { failed: true }));
    // Refreshed in the meantime: another answer is coming.
    if (asked !== figures) return;
    quotas = answer;
    if (tab === 'quotas') render();
  }

  async function read() {
    refresh.disabled = true;
    try {
      const next = await load();
      days = changesByDay(next.activity, next.now, next.days);
      figures = next;
      quotas = null;
      render();
    } catch (error) {
      reportError(error, 'account');
      figures = null;
      page.innerHTML = `<p class="tool-notice is-error" role="alert">${html(error.message)}</p>`;
    } finally {
      refresh.disabled = false;
    }
  }

  function open(next = 'accounts') {
    tab = next;
    if (dialog.open && figures) return render();
    figures = null;
    render();
    page.innerHTML = `<p class="admin-note">${t`Lecture…`}</p>`;
    if (!dialog.open) dialog.showModal();
    dialog.focus();
    return read();
  }

  nav.innerHTML = Object.entries(tabs).map(([id, label]) => `<button type="button" data-tab="${id}">${label}</button>`).join('');
  return { dialog, open, tab: () => tab };
}
