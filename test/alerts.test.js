import assert from 'node:assert/strict';
import test from 'node:test';
import worker, { alertEmail } from '../alertes/index.js';
import { errorLines, explain, places } from '../alertes/explain.js';
import { errorPlaces } from '../src/error-kinds.js';

const alert = { data: { issue: { id: '7b', title: 'Erreur dans le navigateur : TypeError (media) {"at":["<string>"]}', count: '1', last_observed: '2026-12-22T11:25:10Z' } } };
const post = (body, secret) => new Request('https://alertes.test/', { method: 'POST', body: JSON.stringify(body), headers: { 'cf-webhook-auth': secret } });

test('an alert becomes one email, only for who knows the secret', async () => {
  const sent = [];
  const env = { SECRET: 'bon', TO: 'moi@example.org', EMAIL: { send: async email => sent.push(email) } };
  assert.equal((await worker.fetch(post(alert, 'mauvais'), env)).status, 404);
  assert.equal((await worker.fetch(new Request('https://alertes.test/'), env)).status, 404);
  assert.equal((await worker.fetch(post({ text: 'Hello World!' }, 'bon'), env)).status, 200);
  assert.equal(sent.length, 0);
  assert.equal((await worker.fetch(post(alert, 'bon'), env)).status, 200);
  assert.equal(sent.length, 1);
  assert.equal(sent[0].to, 'moi@example.org');
  assert.equal(sent[0].subject, 'Rameau : erreur pendant l’ajout ou l’affichage d’une photo ou d’un document');
  assert.match(alertEmail(alert).text, /22 décembre 2026 à 12:25/);
});

test('a harmless scan by a robot sends no email, a riskier one does', () => {
  const titled = title => alertEmail({ data: { issue: { ...alert.data.issue, title } } });
  assert.equal(titled('Potential vulnerability scan · secret-files · low risk'), null);
  assert.equal(titled('Potential vulnerability scan · source-control · low risk'), null);
  assert.ok(titled('Potential vulnerability scan · secret-files · medium risk'));
  assert.ok(titled('Potential vulnerability scan · secret-files · high risk'));
  assert.ok(titled('TypeError · low risk'));
});

test('the email says what happened, and whether the problem is new or back', () => {
  const { text } = alertEmail(alert);
  assert.match(text, /première fois/);
  assert.match(text, /une seule fois/);
  assert.match(text, /Type d’erreur : TypeError\nMessage d’erreur : non transmis/);
  const back = alertEmail({ data: { issue: { ...alert.data.issue, count: '4', first_observed: '2026-12-01T11:00:00Z' } } }).text;
  assert.match(back, /déjà apparu le 1 décembre 2026 à 12:00/);
  assert.match(back, /compté 4 fois/);
});

test('every place of a browser error and every error of the server is explained', () => {
  assert.deepEqual(Object.keys(places).sort(), [...errorPlaces].sort());
  assert.match(explain('Sauvegarde impossible · at backUpTrees (index.js)').summary, /sauvegarde/);
  assert.match(explain('HttpServerError · HTTP 507').summary, /507/);
  assert.match(explain('Potential vulnerability scan · secret-files · high risk').details, /« high »/);
  assert.equal(explain('Autre chose').summary, 'erreur inattendue');
});

test('the email gives the type and the message of the error', () => {
  const values = title => errorLines(title).map(([, value]) => value);
  assert.deepEqual(values('Erreur dans le navigateur : TypeError (edit) : Cannot read properties of undefined (reading …)'), ['TypeError', 'Cannot read properties of undefined (reading …)']);
  assert.deepEqual(values("TypeError · Cannot read properties of null (reading 'foo') · at Object.fetch (index.js)"), ['TypeError', "Cannot read properties of null (reading 'foo')", 'Object.fetch (index.js)']);
  assert.deepEqual(values("Erreur du serveur : TypeError: Cannot read properties of null (reading 'foo') · at route (index.js)"), ['TypeError', "Cannot read properties of null (reading 'foo')", 'route (index.js)']);
  assert.deepEqual(values('Lecture d’acte impossible : SyntaxError · at parse (index.js)').slice(0, 1), ['SyntaxError']);
  assert.deepEqual(values('HttpServerError · HTTP 507'), ['HttpServerError', 'HTTP 507']);
  assert.deepEqual(values('Erreur dans le navigateur : CSP img-src (tree)'), ['CSP img-src']);
  assert.deepEqual(values('Autre chose'), ['Autre chose']);
});
