import { reportError } from './error-report.js';
import { archiveSites, departments } from './departments.js';
import { formatGedcomDate } from './gedcom.js';
import { listText, t, tn } from './i18n.js';
import { findLeads } from './leads.js';
import { searchLinks } from './online-search.js';
import { loadSoldiers, matchSoldiers, soldierCandidates } from './soldiers.js';

/**
 * The "To look for" tab of the tools: likely soldiers of 1914-1918 in the whole tree, then what is missing about the ancestors.
 * tools: { empty, more, shown(), refresh() }; the rest of host is described in tools-view.js.
 */
export function createLeadsTab(host, { empty, more, shown, refresh }) {
  const { icon, html } = host;
  const project = () => host.getProject();
  const person = id => project().people.get(id);
  // Reading the list starts with the tab, and again when the tree changes: { project, state: 'busy' | 'done' | 'failed', found, candidates }
  let soldiers = { project: null };
  let leads = { project: null };

  async function load() {
    const search = soldiers = { project: project(), state: 'busy', candidates: soldierCandidates(project()), found: [] };
    try {
      search.found = search.candidates.length ? matchSoldiers(search.project, search.candidates, await loadSoldiers(search.candidates)) : [];
      search.state = 'done';
    } catch (error) {
      // Being offline is not a fault of Rameau.
      if (navigator.onLine) reportError(error, 'tools');
      search.state = 'failed';
    }
    if (soldiers === search) refresh();
  }

  const kept = list => {
    const ignored = new Set(host.loadIgnored());
    return list.filter(item => !ignored.has(item.key));
  };
  const nameButton = id => `<button type="button" class="inline-link" data-open="${html(id)}">${html(person(id).name)}</button>`;
  const link = (url, label) => `<a class="secondary" href="${html(url)}" target="_blank" rel="noopener noreferrer">${html(label)} ${icon('external-link')}</a>`;
  const event = (label, { date, place }) => date || place ? `<p>${html(`${label} ${[date && formatGedcomDate(date), place].filter(Boolean).join(', ')}`)}</p>` : '';

  function soldierCard({ key, id, soldier, level, url }) {
    return `<li class="check-card lead-card"><div class="check-text"><strong>${nameButton(id)}</strong> <small>${html(host.lifespan(person(id)))}</small>
        <p>${html([`${soldier.given} ${soldier.surname}`, soldier.unit].filter(Boolean).join(', '))}</p>
        ${event(t`Naissance :`, soldier.birth)}${event(t`Décès :`, soldier.death)}
        <p class="lead-reason">${level === 3 ? `${icon('check')} ${t`Même date, au jour près : très probable`}` : t`Même nom, même année et même lieu de naissance : à vérifier`}</p></div>
      <div class="lead-actions">${host.canEdit() ? `<button type="button" class="secondary" data-soldier="${html(key)}">${t`C’est lui`}</button>` : ''}
        ${link(url, t`Voir sur Mémoire des hommes`)}
        <button type="button" class="section-edit is-quiet" data-ignore="${html(key)}">${t`Ce n’est pas lui`}</button></div></li>`;
  }

  function soldiersMarkup() {
    if (soldiers.project !== project()) load();
    const heading = count => `<h3 class="tool-heading">${t`Morts pour la France, 1914-1918`}${count ? ` (${count})` : ''}</h3>`;
    if (soldiers.state === 'busy') return `${heading()}<p class="tool-note" role="status">${t`Comparaison de l’arbre avec la liste des soldats…`}</p>`;
    if (soldiers.state === 'failed') return `${heading()}<p class="tool-note" role="status">${t`La liste des soldats n’a pas pu être lue. Vérifie ta connexion.`}
      <button type="button" class="link-button" data-soldiers-retry>${t`Réessayer`}</button></p>`;
    const found = kept(soldiers.found);
    if (!found.length) return `${heading()}<p class="tool-note">${soldiers.candidates.length
      ? tn(soldiers.candidates.length, '{n} homme comparé à la liste du ministère des Armées : personne à signaler.', '{n} hommes comparés à la liste du ministère des Armées : personne à signaler.')
      : t`Aucun homme de l’arbre n’a l’âge d’avoir fait cette guerre, ou son année de naissance manque.`}</p>`;
    return `${heading(found.length)}<p class="tool-note">${t`Ces hommes de l’arbre ressemblent à des soldats de la liste du ministère des Armées (Mémoire des hommes, décembre 2022). Aucun nom n’a été envoyé.`}</p>
      <ul class="check-list">${found.map(soldierCard).join('')}</ul>`;
  }

  const missingText = { birth: t`date de naissance`, birthDay: t`jour de naissance`, birthPlace: t`lieu de naissance`, parents: t`parents`, father: t`père`, mother: t`mère`,
    death: t`date de décès`, deathDay: t`jour du décès` };

  /** What to look for, and where: { text, links }. */
  function advice(id, { act, kind, year, guessed, department, town }) {
    const actName = { birth: t`Acte de naissance`, baptism: t`Acte de baptême`, death: t`Acte de décès`, burial: t`Acte de sépulture` }[act];
    const when = !year ? actName : guessed || kind === 'census' ? t`${actName} vers ${year}` : `${actName}, ${year}`;
    const site = name => searchLinks(project(), person(id), [name]).map(({ url }) => link(url, { census: t`Recensements`, geneanet: 'Geneanet', familysearch: 'FamilySearch' }[name])).join('');
    switch (kind) {
      case 'archives': return {
        text: act === 'baptism' || act === 'burial' ? t`${when}, dans les registres paroissiaux${town ? ` (${town})` : ''}.` : t`${when}, dans l’état civil${town ? ` (${town})` : ''}.`,
        links: link(archiveSites[department], t`Archives : ${departments[department]}`) + site('census'),
      };
      case 'deaths': return { text: t`Son décès est peut-être dans le fichier de l’INSEE, qui commence en 1970.`, links: host.deathsOn()
        ? `<button type="button" class="secondary" data-open="${html(id)}">${t`Ouvrir sa fiche`}</button>` : `<button type="button" class="secondary" data-search-settings>${t`Activer cette recherche`}</button>` };
      case 'hall': return { text: town ? t`${when} : trop récent pour être en ligne, à demander à la mairie (${town}).` : t`${when} : trop récent pour être en ligne, à demander à la mairie.`, links: site('geneanet') };
      case 'census': return { text: t`Un recensement peut donner son foyer, son âge et sa commune.`, links: site('census') + site('geneanet') };
      case 'abroad': return { text: `${when}${town ? ` (${town})` : ''}.`, links: site('familysearch') };
      default: return { text: t`Commence par les arbres et les relevés des autres.`, links: site('geneanet') };
    }
  }

  function leadCard({ id, missing, hint }) {
    const { text, links } = advice(id, hint);
    return `<li class="check-card lead-card"><div class="check-text"><strong>${nameButton(id)}</strong> <small>${html(host.lifespan(person(id)))}</small>
        <p>${html(t`Il manque : ${listText(missing.map(item => missingText[item]))}.`)}</p><p>${html(text)}</p></div>
      <div class="lead-actions">${links}<button type="button" class="section-edit is-quiet" data-ignore="lead ${html(id)}">${t`Ignorer`}</button></div></li>`;
  }

  function markup() {
    const root = host.sosaRoot() ?? host.activePerson();
    if (leads.project !== project() || leads.root !== root) {
      leads = { project: project(), root, list: root ? findLeads(project(), root).map(lead => ({ ...lead, key: `lead ${lead.id}` })) : [] };
    }
    const list = kept(leads.list);
    const all = [...leads.list, ...soldiers.project === project() ? soldiers.found : []];
    const soldiersPart = soldiersMarkup();
    const hidden = all.length - kept(all).length;
    return `${soldiersPart}
      <h3 class="tool-heading">${root ? html(t`Ancêtres de ${person(root).name}`) : t`Ancêtres`}${list.length ? ` (${list.length})` : ''}</h3>
      ${list.length ? `<p class="tool-note">${t`Ce qui manque, des plus proches aux plus lointains, et où le chercher.`}</p>
        <ul class="check-list">${list.slice(0, shown()).map(leadCard).join('')}</ul>${more(list.length)}`
    : empty('circle-check', t`Rien à chercher`, t`Rien ne manque dans les fiches de ses ancêtres décédés. Pour partir d’une autre personne, ouvre d’abord sa fiche.`)}
      ${hidden ? `<p class="tool-note">${tn(hidden, '{n} piste ignorée', '{n} pistes ignorées')}. <button type="button" class="link-button" data-restore-leads>${t`Réafficher`}</button></p>` : ''}`;
  }

  /** Handles a click of the tab; false when it is not one of its own buttons. */
  function click(target) {
    if (target.matches('[data-soldiers-retry]')) {
      soldiers = { project: null };
      refresh();
    } else if (target.dataset.soldier) host.completeSoldier(soldiers.found.find(({ key }) => key === target.dataset.soldier));
    else if (target.matches('[data-search-settings]')) host.openSearchSettings();
    else if (target.matches('[data-restore-leads]')) {
      host.saveIgnored(host.loadIgnored().filter(key => !isLeadKey(key)));
      refresh();
    } else return false;
    return true;
  }
  return { markup, click };
}

/** Leads set aside are kept with the ignored checks, but each list shows its own again. */
export const isLeadKey = key => /^(?:lead|soldier) /.test(key);
