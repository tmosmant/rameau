import assert from 'node:assert/strict';
import test from 'node:test';
import { errorMessages, errorPlaces } from '../src/error-kinds.js';
import { describeError, framesOf, placeOf } from '../src/error-report.js';
import { reportBrowserError } from '../worker/errors.js';
import { logError } from '../worker/http.js';
import { createD1 } from './helpers/d1.js';

const origin = 'https://rameau.test';
const stackOf = (message, ...frames) => `${message}\n${frames.map(frame => `    at f (${frame})`).join('\n')}`;
const failure = (Kind, message, stack = stackOf(message, `${origin}/assets/main-Ab_1-c.js:3:120`)) => Object.assign(new Kind(message), { stack });
const describe = (error, options) => describeError(error, { place: 'media', handled: true, origin, ...options });

/** Runs an action and returns what it logged at error level. */
async function logged(action) {
  const lines = [];
  const real = console.error;
  console.error = (...values) => lines.push(values);
  try { await action(); } finally { console.error = real; }
  return lines;
}
const env = { DB: createD1() };
const post = (body, headers = {}) => {
  const text = JSON.stringify(body);
  return new Request(`${origin}/api/errors`, { method: 'POST', body: text, headers: { 'Content-Type': 'application/json', 'Content-Length': String(text.length), ...headers } });
};

test('a report says what broke and where, never what the message quotes', () => {
  const report = { name: 'TypeError', place: 'media', at: ['main-Ab_1-c.js:3:120'] };
  assert.deepEqual(describe(failure(TypeError, 'Louise Martin is not iterable')), { ...report, message: '… is not iterable' });
  assert.deepEqual(describe(failure(TypeError, 'Louise Martin')), report, 'an unknown message is left out');
  assert.deepEqual(framesOf(`f@${origin}/assets/a.js:1:2\n@${origin}/assets/b.js:3:4`, origin), ['a.js:1:2', 'b.js:3:4'], 'Firefox and Safari');
  assert.deepEqual(framesOf(stackOf('x', `${origin}/arbre/7b/personne/I1:1:2`, 'https://other.test/assets/a.js:1:2'), origin), []);
});

test('the message of an error is reduced to its known wording', () => {
  const messages = {
    "Cannot read properties of undefined (reading 'Louise')": 'Cannot read properties of undefined (reading …)',
    "undefined is not an object (evaluating 'louise.name')": 'undefined is not an object (evaluating …)',
    'can\'t access property "name", louise is undefined': '… is undefined',
    "Can't find variable: louise": 'Can’t find variable: …',
    '"1 NAME Louise /Martin/" is not valid JSON': 'JSON illisible',
  };
  for (const [message, wording] of Object.entries(messages)) {
    assert.equal(describe(failure(TypeError, message)).message, wording);
    assert.ok(errorMessages.has(wording));
  }
});

test('what is not a fault of the code is not reported', () => {
  const own = `${origin}/assets/main.js:1:2`;
  assert.equal(describe(new Error('Cette archive dépasse 256 Mio.')), null, 'a sentence for the person');
  assert.equal(describe(failure(TypeError, 'Failed to fetch')), null);
  assert.equal(describe(failure(TypeError, 'Load failed')), null);
  assert.equal(describe(new DOMException('full', 'QuotaExceededError')), null);
  assert.equal(describe(new DOMException('stopped', 'AbortError')), null);
  assert.equal(describe(Object.assign(new Error('hors ligne'), { offline: true })), null);
  for (const status of [401, 403, 404, 409, 413, 500]) assert.equal(describe(Object.assign(new Error('x'), { status })), null);
  assert.equal(describe(Object.assign(new Error('Requête illisible.'), { status: 400 })).name, 'HTTP 400');
  assert.equal(describe(Object.assign(new Error('Adresse invalide.'), { status: 400 }), { place: 'share' }), null);
  const unhandled = { handled: false, place: 'tree' };
  assert.equal(describe(failure(TypeError, 'x', stackOf('x', 'chrome-extension://abc/a.js:1:2', own)), unhandled), null);
  assert.equal(describe(failure(TypeError, 'x', ''), unhandled), null);
  assert.equal(describe(failure(Error, 'x'), unhandled).name, 'Error');
  assert.equal(describe(null, unhandled), null);
  assert.equal(describe('text', unhandled), null);
});

test('the place of an address holds no id', () => {
  const places = { '/': 'home', '/bienvenue': 'home', '/arbre/7b': 'tree', '/arbre/7b/personne/I1': 'person', '/arbre/7b/personne/I1/modifier': 'edit', '/arbre/7b/outils/listes': 'tools', '/reglages': 'page' };
  for (const [path, place] of Object.entries(places)) {
    assert.equal(placeOf(path), place, path);
    assert.ok(errorPlaces.has(place));
  }
});

test('the Worker writes each kind of error once an hour, and a few new kinds a day at most', async () => {
  const start = Date.now();
  const report = (name, place, now = start) => reportBrowserError(post({ name, place, at: ['main.js:1:2'] }), env, now);
  const lines = await logged(async () => {
    assert.equal((await report('TypeError', 'media')).status, 204);
    await report('TypeError', 'media');
  });
  assert.deepEqual(lines, [['Erreur dans le navigateur : TypeError (media)', { at: ['main.js:1:2'] }]]);
  assert.equal((await logged(() => report('TypeError', 'media', start + 3_600_001))).length, 1);
  const detailed = await logged(() => reportBrowserError(post({ name: 'TypeError', place: 'media', at: [], message: '… is not iterable' }), env, start));
  assert.deepEqual(detailed, [['Erreur dans le navigateur : TypeError (media) : … is not iterable', { at: [] }]]);
  const later = start + 90_000_000;
  const flood = await logged(async () => { for (const place of errorPlaces) await report('RangeError', place, later); });
  assert.equal(flood.length, 5);
  // Another instance of the Worker has its own memory, but the same database.
  const { reportBrowserError: elsewhere } = await import('../worker/errors.js?elsewhere');
  const more = await logged(async () => {
    for (const place of errorPlaces) await elsewhere(post({ name: 'URIError', place, at: [] }), env, later);
    await elsewhere(post({ name: 'RangeError', place: 'import', at: [] }), env, later);
  });
  assert.deepEqual(more, [['Erreur dans le navigateur : RangeError (import)', { at: [] }]], 'only a kind already accepted that day');
  assert.equal((await logged(() => report('URIError', 'home', later + 90_000_000))).length, 1);
});

test('the Worker refuses anything else than known words and positions', async () => {
  const good = { name: 'TypeError', place: 'media', at: [] };
  const refused = [null, { ...good, name: 'Louise Martin' }, { ...good, place: 'Annecy' }, { ...good, at: ['Louise Martin'] }, { ...good, message: 'Louise is not iterable' }, { ...good, message: null }, { ...good, at: ['a.js:1:2\nLouise'] }, { ...good, at: 'a.js:1:2' }, { ...good, at: Array(4).fill('a.js:1:2') }];
  const lines = await logged(async () => {
    for (const body of refused) await assert.rejects(reportBrowserError(post(body), env), { status: 400 });
    await assert.rejects(reportBrowserError(post(good, { 'Content-Length': '5000' }), env), { status: 413 });
  });
  assert.deepEqual(lines, []);
});

test('an unreadable text is not quoted in the logs', async () => {
  const [[line]] = await logged(() => { try { JSON.parse('Louise Martin'); } catch (error) { logError('Lecture impossible', error); } });
  assert.match(line, /^Lecture impossible : SyntaxError\n\s+at /);
  assert.doesNotMatch(line, /Louise/);
});

test('an error of the server is logged as one text that begins with its label', async () => {
  const [line] = await logged(() => logError('Sauvegarde impossible', new TypeError('panne')));
  assert.equal(line.length, 1);
  assert.match(line[0], /^Sauvegarde impossible : TypeError: panne\n\s+at /);
});
