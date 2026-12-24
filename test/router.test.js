import assert from 'node:assert/strict';
import test from 'node:test';
import { exampleTree, formatRoute, historyMove, moveTrail, parseRoute } from '../src/router.js';

const tree = 'cloud:0d475d1a';
const read = address => parseRoute(new URL(address, 'https://rameau.test'));
const person = (id, timeline = false) => ({ name: 'person', id, timeline });
const at = (...windows) => ({ tree: exampleTree, view: null, windows });

test('every screen has an address that leads back to it', () => {
  const views = [
    [{ mode: 'branch', root: '@I2@' }, '/arbre/exemple/autour/I2'],
    [{ mode: 'full' }, '/arbre/exemple/complet'],
    [{ mode: 'path', ends: ['@I1@', '@I2@'] }, '/arbre/exemple/lien/I1/I2'],
    [{ mode: 'ancestors', root: '@I2@', chart: 'lives', generations: null }, '/arbre/exemple/ancetres/I2?forme=frise'],
    [{ mode: 'ancestors', root: '@I2@', chart: 'fan', generations: 6 }, '/arbre/exemple/ancetres/I2?forme=eventail&generations=6'],
    [{ mode: 'ancestors', root: '@I2@', chart: 'tree', generations: null }, '/arbre/exemple/ancetres/I2'],
  ];
  for (const [view, address] of views) {
    assert.equal(formatRoute({ tree: exampleTree, view, windows: [] }), address);
    assert.deepEqual(read(address), { tree: exampleTree, view, windows: [] });
  }
  const windows = {
    '/personne/I1': [person('@I1@')],
    '/personne/I1/frise': [person('@I1@', true)],
    '/personne/I1/modifier': [person('@I1@'), { name: 'edit', id: '@I1@', section: '' }],
    '/personne/I1/modifier/evenements': [person('@I1@'), { name: 'edit', id: '@I1@', section: 'life' }],
    '/personne/I1/photo/2': [person('@I1@'), { name: 'photo', id: '@I1@', index: 1 }],
    '/personne/I1/photo-de-profil': [person('@I1@'), { name: 'portrait', id: '@I1@' }],
    '/personne/I1/ajouter/enfant?famille=F3': [person('@I1@'), { name: 'link', id: '@I1@', role: 'child', familyId: '@F3@' }],
    '/nouvelle-personne': [{ name: 'new' }],
    '/outils/dates?afficher=memoire': [{ name: 'tools', tab: 'dates', filter: 'memory' }],
    '/outils/parente?qui=I2&pour=I1': [{ name: 'tools', tab: 'kinship', a: '@I1@', b: '@I2@' }],
    '/outils/verification': [{ name: 'tools', tab: 'checks' }],
    '/outils/a-chercher': [{ name: 'tools', tab: 'leads' }],
    '/outils/listes/lieux?ordre=alphabetique&evenements=mariages#saint-malo': [{ name: 'tools', tab: 'lists', kind: 'places', order: 'name', eventKind: 'wedding', group: 'saint-malo' }],
    '/outils/listes/noms#-': [{ name: 'tools', tab: 'lists', kind: 'names', order: 'count', eventKind: '', group: '' }],
    '/outils/statistiques': [{ name: 'tools', tab: 'stats' }],
    '/outils/historique': [{ name: 'tools', tab: 'history' }],
    '/fusion/I1/I2': [{ name: 'tools', tab: 'checks' }, { name: 'merge', people: ['@I1@', '@I2@'] }],
    '/impression?document=eventail&personne=I1&generations=4&papier=A3': [{ name: 'print', kind: 'fan', id: '@I1@', generations: 4, paper: 'A3' }],
    '/renommer?arbre=local-x': [{ name: 'rename', tree: 'x' }],
    '/partage': [{ name: 'share' }], '/export': [{ name: 'export' }], '/acte': [{ name: 'act' }], '/reglages': [{ name: 'settings' }],
    '/raccourcis': [{ name: 'shortcuts' }], '/nouveautes': [{ name: 'news' }], '/arbres': [{ name: 'trees' }], '/compte': [{ name: 'account' }],
    '/connexion': [{ name: 'signin' }], '/inscription': [{ name: 'signup' }], '/securite': [{ name: 'security' }],
    '/admin': [{ name: 'admin', tab: 'accounts' }], '/admin/activite': [{ name: 'admin', tab: 'activity' }], '/admin/quotas': [{ name: 'admin', tab: 'quotas' }],
  };
  for (const [end, stack] of Object.entries(windows)) {
    const address = `/arbre/exemple${end}`;
    assert.equal(formatRoute(at(...stack)), address);
    assert.deepEqual(read(address), at(...stack));
  }
});

test('trees on the device, online and unsaved have their own addresses', () => {
  for (const [id, address] of [[tree, '/arbre/0d475d1a'], ['abc-1', '/arbre/local-abc-1'], ['brouillon', '/arbre/brouillon']]) {
    assert.equal(formatRoute({ tree: id, view: null }), address);
    assert.equal(read(address).tree, id);
  }
  assert.deepEqual(moveTrail(['/arbre/exemple', '/arbre/exemple/complet', '/arbre/exemples'], exampleTree, 'x'), ['/arbre/local-x', '/arbre/local-x/complet', '/arbre/exemples']);
});

test('record ids with unusual characters survive', () => {
  for (const id of ['@I 1/2@', '@é?#@', 'sans arobase@']) assert.equal(read(formatRoute(at(person(id)))).windows[0].id, id);
});

test('other addresses: home, old links, shortcuts without a tree, mistakes', () => {
  assert.equal(read('/').home, true);
  assert.equal(read('/bienvenue').welcome, true);
  assert.deepEqual(read('/#personne=%40I1%40&arbre=cloud%3Ax'), { tree: 'cloud:x', view: null, windows: [person('@I1@')] });
  assert.deepEqual(read('/reglages'), { tree: null, view: null, windows: [{ name: 'settings' }] });
  assert.deepEqual(read('/admin/quotas'), { tree: null, view: null, windows: [{ name: 'admin', tab: 'quotas' }] });
  for (const address of ['/nimporte', '/admin/x', '/admin/quotas/x', '/reglages/x', '/outils/dates', '/personne/I1', '/partage', '/arbre/exemple/nimporte', '/arbre/exemple/outils/x', '/arbre/exemple/personne/I1/x', '/arbre/exemple/personne/I1/photo/0', '/arbre/exemple/personne/I1/ajouter/x', '/arbre/exemple/personne', '/arbre/%E0%A4%A']) {
    assert.ok(read(address).unknown || address.includes('%E0'), address);
  }
});

test('history: opening adds an entry, closing goes back to where the window was opened', () => {
  const home = '/arbre/exemple';
  const profile = at(person('@I1@'));
  assert.deepEqual(historyMove(at(), profile, []), { type: 'push' });
  assert.deepEqual(historyMove(profile, at(), [home]), { type: 'back', steps: 1 });
  assert.deepEqual(historyMove(at(person('@I2@')), at(), [home, `${home}/personne/I1`]), { type: 'back', steps: 2 });
  assert.deepEqual(historyMove(profile, at(), []), { type: 'replace' });
  assert.deepEqual(historyMove(profile, profile, [home]), { type: 'none' });
});

test('history: filters and form sections replace the entry, forms do not come back', () => {
  const edit = section => at(person('@I1@'), { name: 'edit', id: '@I1@', section });
  assert.equal(historyMove(edit(''), edit('life'), []).type, 'replace');
  const dates = filter => at({ name: 'tools', tab: 'dates', filter });
  assert.equal(historyMove(dates('celebrate'), dates('all'), []).type, 'replace');
  assert.equal(historyMove(dates('all'), at({ name: 'tools', tab: 'checks' }), []).type, 'push');
  assert.equal(historyMove(at({ name: 'new' }), at(person('@I9@')), ['/arbre/exemple']).type, 'replace');
  assert.equal(historyMove(at({ name: 'account' }), at({ name: 'settings' }), ['/arbre/exemple']).type, 'replace');
});

test('an older link to a new relative opens the form that adds them now', () => {
  assert.deepEqual(read('/arbre/exemple/personne/I1/ajouter/parent/nouveau').windows.at(-1), { name: 'link', id: '@I1@', role: 'parent', familyId: '' });
});

test('signing in opens over the home page, or over a tree', () => {
  assert.deepEqual(read('/connexion'), { tree: null, view: null, windows: [{ name: 'signin' }], welcome: true });
  const home = { tree: exampleTree, view: null, windows: [], welcome: true };
  const door = { ...home, windows: [{ name: 'signin' }] };
  assert.equal(formatRoute(door), '/connexion');
  assert.deepEqual(historyMove(home, door, []), { type: 'push' });
  assert.deepEqual(historyMove(door, home, ['/bienvenue']), { type: 'back', steps: 1 });
  assert.deepEqual(historyMove(door, { ...home, windows: [{ name: 'signup' }] }, ['/bienvenue']), { type: 'replace' });
});
