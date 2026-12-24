import { cloudPrefix, isCloudId } from './cloud-id.js';

// The address of every screen. A route is what the page shows:
//   tree     id of the tree, exampleTree, draftTree (a file not saved yet), or null for the last one used
//   view     how the tree is drawn: { mode: 'branch' | 'ancestors' | 'full' | 'path', … }, or null for the usual one
//   windows  what is open over it, from bottom to top; the top one gives the address
// Names and places never go in the path, which is sent to the server: only record ids do. They stay after the #.

export const exampleTree = 'exemple';
export const draftTree = 'brouillon';

const localPrefix = 'local-';
const simple = {
  settings: 'reglages', trees: 'arbres', account: 'compte', shortcuts: 'raccourcis', news: 'nouveautes',
  share: 'partage', export: 'export', rename: 'renommer', act: 'acte', import: 'import', new: 'nouvelle-personne', print: 'impression',
  signin: 'connexion', signup: 'inscription', security: 'securite', admin: 'admin',
};
const toolTabs = { dates: 'dates', kinship: 'parente', checks: 'verification', leads: 'a-chercher', lists: 'listes', stats: 'statistiques', history: 'historique' };
const adminTabs = { accounts: '', activity: 'activite', quotas: 'quotas' };
const listKinds = { names: 'noms', places: 'lieux', jobs: 'metiers' };
const eventKinds = { birth: 'naissances', wedding: 'mariages', death: 'deces' };
const dateFilters = { memory: 'memoire', all: 'tout' };
const roles = { parent: 'parent', sibling: 'fratrie', partner: 'partenaire', child: 'enfant' };
const sections = { identity: 'identite', life: 'evenements', facts: 'parcours', family: 'famille', unions: 'unions', notes: 'notes', extras: 'autres' };
const chartForms = { fan: 'eventail', lives: 'frise' };
const printKinds = { tree: 'arbre', ancestorTree: 'ancetres', fan: 'eventail', ancestors: 'liste-ancetres', descendants: 'liste-descendants', profile: 'fiche' };
/** Screens that make sense whatever the tree: /reglages opens over the last tree used. */
const anywhere = new Set(['settings', 'trees', 'account', 'shortcuts', 'news', 'signin', 'signup', 'security', 'admin']);
/** Forms: once left, going back does not return to them. */
const passing = new Set(['new', 'link', 'act', 'import', 'merge', 'rename', 'export', 'trees', 'account', 'news', 'edit', 'print', 'photo', 'portrait', 'signin', 'signup', 'security', 'admin']);

const keyOf = (words, word) => Object.keys(words).find(key => words[key] === word);
const pointer = /^@([^@]+)@$/;
const personPart = id => encodeURIComponent(id.match(pointer)?.[1] ?? id);
const personId = part => part && (part.includes('@') ? part : `@${part}@`);
const treePart = id => [exampleTree, draftTree].includes(id) ? id
  : encodeURIComponent(isCloudId(id) ? id.slice(cloudPrefix.length) : localPrefix + id);
const treeId = part => [exampleTree, draftTree].includes(part) ? part
  : part.startsWith(localPrefix) ? part.slice(localPrefix.length) : cloudPrefix + part;

function address(parts, params = {}, fragment = '') {
  const query = new URLSearchParams(Object.entries(params).filter(([, value]) => value !== undefined && value !== null && value !== '')).toString();
  return `/${parts.join('/')}${query ? `?${query}` : ''}${fragment ? `#${encodeURIComponent(fragment)}` : ''}`;
}

function viewAddress(base, view) {
  switch (view?.mode) {
    case 'branch': return address(view.root ? [...base, 'autour', personPart(view.root)] : base);
    case 'ancestors': return address([...base, 'ancetres', personPart(view.root)], { forme: chartForms[view.chart], generations: view.generations });
    case 'full': return address([...base, 'complet']);
    case 'path': return address([...base, 'lien', ...view.ends.map(personPart)]);
    default: return address(base);
  }
}

function windowAddress(base, item) {
  const person = [...base, 'personne', item.id && personPart(item.id)];
  switch (item.name) {
    case 'person': return address(item.timeline ? [...person, 'frise'] : person);
    case 'edit': return address([...person, 'modifier', ...item.section ? [sections[item.section]] : []]);
    case 'photo': return address([...person, 'photo', item.index + 1]);
    case 'portrait': return address([...person, 'photo-de-profil']);
    case 'link': return address([...person, 'ajouter', roles[item.role]], { famille: item.familyId && item.familyId.replaceAll('@', '') });
    case 'merge': return address([...base, 'fusion', ...item.people.map(personPart)]);
    case 'rename': return address([...base, simple.rename], { arbre: item.tree && treePart(item.tree) });
    case 'print': return address([...base, simple.print], {
      document: printKinds[item.kind], personne: item.id?.replaceAll('@', ''), generations: item.generations || '', papier: item.paper === 'A3' ? 'A3' : '',
    });
    case 'tools': {
      const parts = [...base, 'outils', toolTabs[item.tab]];
      if (item.tab === 'dates') return address(parts, { afficher: dateFilters[item.filter] });
      if (item.tab === 'kinship') return address(parts, { qui: item.b?.replaceAll('@', ''), pour: item.a?.replaceAll('@', '') });
      if (item.tab === 'lists') {
        return address([...parts, listKinds[item.kind]], { ordre: item.order === 'name' ? 'alphabetique' : '', evenements: eventKinds[item.eventKind] },
          item.group === null || item.group === undefined ? '' : item.group || '-');
      }
      return address(parts);
    }
    case 'admin': return address([...base, simple.admin, ...adminTabs[item.tab] ? [adminTabs[item.tab]] : []]);
    default: return address([...base, simple[item.name]]);
  }
}

export function formatRoute({ tree, view, windows = [], welcome }) {
  if (welcome && !windows.length) return '/bienvenue';
  const base = tree && !welcome ? ['arbre', treePart(tree)] : [];
  return windows.length ? windowAddress(base, windows.at(-1)) : viewAddress(base, view);
}

/** What an address shows, or null when it names no screen. */
function readScreen(parts, params, fragment) {
  const [head, first, second, third, ...rest] = parts;
  const reference = name => personId(params.get(name)) || null;
  const found = (windows, view = null) => ({ windows, view });
  if (rest.length) return null;
  if (!head) return found([]);
  if (head === 'complet' && !first) return found([], { mode: 'full' });
  if (head === 'autour' && first && !second) return found([], { mode: 'branch', root: personId(first) });
  if (head === 'ancetres' && first && !second) {
    const generations = Number(params.get('generations'));
    return found([], { mode: 'ancestors', root: personId(first), chart: Object.keys(chartForms).find(chart => chartForms[chart] === params.get('forme')) ?? 'tree', generations: generations >= 2 ? Math.floor(generations) : null });
  }
  if (head === 'lien' && first && second && !third) return found([], { mode: 'path', ends: [personId(first), personId(second)] });
  if (head === 'fusion' && first && second && !third) return found([{ name: 'tools', tab: 'checks' }, { name: 'merge', people: [personId(first), personId(second)] }]);
  if (head === 'personne' && first) {
    const id = personId(first);
    const person = { name: 'person', id, timeline: second === 'frise' };
    if (!second || second === 'frise' && !third) return found([person]);
    if (second === 'modifier' && (!third || keyOf(sections, third))) return found([person, { name: 'edit', id, section: keyOf(sections, third) ?? '' }]);
    if (second === 'photo' && /^[1-9]\d*$/.test(third)) return found([person, { name: 'photo', id, index: Number(third) - 1 }]);
    if (second === 'photo-de-profil' && !third) return found([person, { name: 'portrait', id }]);
    return null;
  }
  if (head === 'outils') {
    const tab = first ? keyOf(toolTabs, first) : 'dates';
    if (!tab || third || second && tab !== 'lists') return null;
    if (tab === 'dates') return found([{ name: 'tools', tab, filter: keyOf(dateFilters, params.get('afficher')) ?? 'celebrate' }]);
    if (tab === 'kinship') return found([{ name: 'tools', tab, a: reference('pour'), b: reference('qui') }]);
    if (tab === 'lists') {
      const kind = second ? keyOf(listKinds, second) : 'names';
      if (!kind) return null;
      return found([{
        name: 'tools', tab, kind, order: params.get('ordre') === 'alphabetique' ? 'name' : 'count',
        eventKind: keyOf(eventKinds, params.get('evenements')) ?? '', group: fragment ? fragment === '-' ? '' : fragment : null,
      }]);
    }
    return found([{ name: 'tools', tab }]);
  }
  const name = keyOf(simple, head);
  if (name === 'admin') {
    const tab = keyOf(adminTabs, first ?? '');
    return tab && !second ? found([{ name, tab }]) : null;
  }
  if (!name || first) return null;
  if (name === 'rename') return found([{ name, tree: params.get('arbre') ? treeId(params.get('arbre')) : null }]);
  if (name === 'print') {
    return found([{ name, kind: keyOf(printKinds, params.get('document')) ?? null, id: reference('personne'),
      generations: Number(params.get('generations')) || 0, paper: params.get('papier') === 'A3' ? 'A3' : 'A4' }]);
  }
  return found([{ name }]);
}

const decode = text => { try { return decodeURIComponent(text); } catch { return text; } };

/** Reads an address. `unknown` is set when it leads nowhere, `home` when it does not ask for anything. */
export function parseRoute({ pathname, search = '', hash = '' }) {
  const parts = pathname.split('/').filter(Boolean).map(decode);
  const params = new URLSearchParams(search);
  const fragment = decode(hash.replace(/^#/, ''));
  const nothing = { tree: null, view: null, windows: [] };
  if (!parts.length) {
    // Addresses from before every screen had its own: /#personne=@I1@&arbre=…
    const old = new URLSearchParams(hash.replace(/^#/, ''));
    const id = old.get('personne');
    if (id) return { tree: old.get('arbre') ?? exampleTree, view: null, windows: [{ name: 'person', id, timeline: false }] };
    return { ...nothing, home: true };
  }
  if (parts[0] === 'bienvenue' && parts.length === 1) return { ...nothing, welcome: true };
  if (parts[0] === 'arbre' && parts[1]) {
    const tree = treeId(parts[1]);
    // personne/<id>/ajouter/<rôle>, with « nouveau » after it in older links.
    const [head, id, action, role, last] = parts.slice(2);
    if (head === 'personne' && action === 'ajouter' && parts.length <= 7) {
      const kind = keyOf(roles, role);
      if (!kind || last && last !== 'nouveau') return { ...nothing, tree, unknown: true };
      const anchor = personId(id);
      const familyId = params.get('famille') ? `@${params.get('famille')}@` : '';
      return { tree, view: null, windows: [{ name: 'person', id: anchor, timeline: false }, { name: 'link', id: anchor, role: kind, familyId }] };
    }
    const screen = readScreen(parts.slice(2), params, fragment);
    return screen ? { tree, ...screen } : { ...nothing, tree, unknown: true };
  }
  const screen = readScreen(parts, params, fragment);
  const name = screen?.windows?.[0]?.name;
  if (!anywhere.has(name)) return { ...nothing, unknown: true };
  // Without a tree, signing in happens over the home page.
  return { tree: null, ...screen, ...name === 'signin' || name === 'signup' ? { welcome: true } : {} };
}

/** Rewrites addresses when a tree gets its own place, once saved for the first time. */
export const moveTrail = (trail, from, to) => trail.map(url => {
  const [before, after] = [from, to].map(tree => address(['arbre', treePart(tree)]));
  return url === before || url.startsWith(`${before}/`) || url.startsWith(`${before}?`) ? after + url.slice(before.length) : url;
});

const placeOf = url => {
  const { pathname, hash } = new URL(url, 'https://rameau.invalid');
  return pathname + hash;
};

/**
 * How the browser's history follows a change of screen:
 * { type: 'none' | 'replace' | 'push' } or { type: 'back', steps }.
 * trail holds the addresses that led here, oldest first, without the current one.
 */
export function historyMove(from, to, trail) {
  const url = formatRoute(to);
  const current = formatRoute(from);
  if (url === current) return { type: 'none' };
  const top = from.windows.at(-1);
  const next = to.windows.at(-1);
  const closed = to.windows.length < from.windows.length;
  const left = top && passing.has(top.name) && !(to.windows.some(item => item.name === top.name));
  if (closed || left) {
    const at = trail.lastIndexOf(url);
    return at < 0 ? { type: 'replace' } : { type: 'back', steps: trail.length - at };
  }
  // A filter, another section of the form, the next photo: the same screen, seen otherwise.
  const same = top && next && top.name === next.name && passing.has(top.name) && from.windows.length === to.windows.length;
  return { type: same || placeOf(url) === placeOf(current) ? 'replace' : 'push' };
}
