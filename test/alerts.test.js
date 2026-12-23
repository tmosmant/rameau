import assert from 'node:assert/strict';
import test from 'node:test';
import worker, { alertEmail } from '../alertes/index.js';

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
  assert.equal(sent[0].subject, 'Rameau : Erreur dans le navigateur : TypeError (media)');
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
