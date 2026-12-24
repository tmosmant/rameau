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

/** host: { icon(name), html(text), load() → figures } */
export function createAdmin({ icon, html, load }) {
  const dialog = document.createElement('dialog');
  dialog.id = 'admin-dialog';
  dialog.className = 'small-sheet';
  dialog.tabIndex = -1;
  dialog.setAttribute('aria-labelledby', 'admin-title');
  document.body.append(dialog);
  let days = [];

  const tile = (value, text, note) => `<div class="stat-tile"><strong>${value}</strong><span>${text}</span><small>${note}</small></div>`;
  const block = (title, content, note = '') => `<section class="stat-block"><h3>${title}</h3>${content}${note ? `<p class="tool-note">${note}</p>` : ''}</section>`;
  const bars = rows => `<ul class="stat-bars">${rows.map(([text, share, value]) => `<li><span>${text}</span>
      <span class="stat-track"><i data-style="width:${share ? Math.max(1, Math.min(100, share * 100)) : 0}%"></i></span><b>${value}</b></li>`).join('')}</ul>`;
  const dayText = ({ at, count }) => `${dateText(at, { weekday: 'long', day: 'numeric', month: 'long' })} : ${tn(count, '{n} modification', '{n} modifications')}`;

  function chart() {
    const most = Math.max(1, ...days.map(({ count }) => count));
    return `<div class="day-chart"><span class="day-most">${formatCount(most)}</span>
        <ul>${days.map((item, index) => `<li data-day="${index}" aria-label="${dayText(item)}"><i data-style="height:${item.count ? Math.max(2, item.count / most * 100) : 0}%"></i></li>`).join('')}</ul>
        <p class="day-axis" aria-hidden="true"><span>${dateText(days[0].at, { day: 'numeric', month: 'short' })}</span><span>${t`Aujourd’hui`}</span></p></div>`;
  }
  const chartNote = () => {
    const total = days.reduce((sum, { count }) => sum + count, 0);
    return total ? tn(total, '{n} modification en {0} jours', '{n} modifications en {0} jours', days.length) : t`Aucune modification pour l’instant`;
  };

  function accountsTable({ accounts, now }, byAuthor) {
    const cell = (label, value, note = '') => `<td data-label="${label}">${value}${note ? ` <small>${note}</small>` : ''}</td>`;
    return `<table class="admin-table"><thead><tr><th scope="col">${t`Compte`}</th><th scope="col">${t`Dernière visite`}</th><th scope="col">${t`Dernière modification`}</th>
        <th scope="col">${t`Modifications`}</th><th scope="col">${t`Arbres`}</th></tr></thead>
      <tbody>${accounts.map(account => `<tr><th scope="row">${html(account.email)}<small>${t`Inscrit le ${dateText(account.createdAt)}`}${account.verified ? '' : ` · ${t`adresse non confirmée`}`}</small></th>
        ${cell(t`Dernière visite`, when(account.seenAt, now))}
        ${cell(t`Dernière modification`, account.changedAt ? when(account.changedAt, now, true) : '–')}
        ${cell(t`Modifications`, formatCount(byAuthor.get(account.email) ?? 0))}
        ${cell(t`Arbres`, formatCount(account.trees), account.trees ? '· ' + tn(account.people, '{n} fiche', '{n} fiches') : '')}</tr>`).join('')}</tbody></table>`;
  }

  function markup(figures) {
    const { accounts, activity, shares, storage, now } = figures;
    const since = days[0].at;
    const seenWithin = count => accounts.filter(({ seenAt }) => seenAt > now - count * day).length;
    const newcomers = accounts.filter(({ createdAt }) => createdAt > now - 7 * day).length;
    const last = Math.max(0, ...accounts.map(({ changedAt }) => changedAt ?? 0));
    const sum = key => accounts.reduce((total, account) => total + account[key], 0);
    const actions = changesBy(activity, 'action', since);
    const shared = (shares.reader ?? 0) + (shares.editor ?? 0);
    return `<div class="stat-tiles">
        ${tile(tn(accounts.length, '{n} compte', '{n} comptes'), tn(newcomers, 'dont {n} créé en 7 jours', 'dont {n} créés en 7 jours'), '')}
        ${tile(tn(seenWithin(7), '{n} actif', '{n} actifs'), t`ces 7 derniers jours`, t`${formatCount(seenWithin(30))} en 30 jours`)}
        ${tile(last ? when(last, now, true) : '–', t`dernière modification`, '')}
        ${tile(tn(sum('trees'), '{n} arbre en ligne', '{n} arbres en ligne'), tn(sum('people'), '{n} fiche', '{n} fiches'), tn(shared, '{n} partage', '{n} partages'))}
      </div>
      <section class="stat-block"><h3>${t`Modifications par jour`}</h3><p class="tool-note" data-day-note>${chartNote()}</p>${chart()}</section>
      ${block(t`Comptes`, accountsTable(figures, new Map(changesBy(activity, 'author', since))), t`Dernière visite à un jour près. Modifications des ${days.length} derniers jours.`)}
      <div class="stat-grid">
        ${block(t`Ce qui a été fait`, actions.length ? bars(actions.map(([action, count]) => [html(changeActions[action] ?? action), count / actions[0][1], formatCount(count)]))
    : `<p class="stat-names">${t`Aucune modification pour l’instant`}</p>`, t`Sur ${days.length} jours.`)}
        ${block(t`Place utilisée`, bars([
    [t`Arbres`, storage.database / storage.maxDatabase, t`${sizeText(storage.database)} sur ${sizeText(storage.maxDatabase)}`],
    [t`Photos`, storage.files / storage.maxFiles, t`${sizeText(storage.files)} sur ${sizeText(storage.maxFiles)}`],
  ]), storage.lastBackup ? t`Dernière sauvegarde : ${when(storage.lastBackup, now, true)}` : t`Pas encore de sauvegarde : elle se fait le dimanche.`)}
      </div>
      <p class="tool-note">${t`Les arbres gardés sur un appareil, sans compte, ne sont pas comptés.`}</p>`;
  }

  function render(body) {
    setMarkup(dialog, `<header class="editor-head"><div class="editor-heading"><h2 id="admin-title">${t`Tableau de bord`}</h2></div>
      <button class="icon-button" type="button" data-close aria-label="${t`Fermer`}">${icon('x')}</button></header><div class="sheet-body">${body}</div>`);
  }

  dialog.addEventListener('click', event => {
    if (event.target.closest('[data-close]')) dialog.close();
  });
  dialog.addEventListener('pointerdown', event => {
    if (event.target === dialog) dialog.close();
  });
  // The day under the pointer, or the finger, is told above the bars.
  dialog.addEventListener('pointerover', event => {
    const item = event.target.closest('[data-day]');
    const note = dialog.querySelector('[data-day-note]');
    if (note) note.textContent = item ? dayText(days[item.dataset.day]) : chartNote();
  });

  async function open() {
    render(`<p class="tool-note" role="status">${t`Lecture…`}</p>`);
    if (!dialog.open) dialog.showModal();
    dialog.focus();
    try {
      const figures = await load();
      days = changesByDay(figures.activity, figures.now, figures.days);
      render(markup(figures));
    } catch (error) {
      reportError(error, 'account');
      render(`<p class="tool-notice is-error" role="alert">${html(error.message)}</p>`);
    }
  }

  return { dialog, open };
}
