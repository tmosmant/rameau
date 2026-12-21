import assert from 'node:assert/strict';
import test from 'node:test';
import worker, { gunzip, gzip } from '../worker/index.js';
import { parseGedcom } from '../src/gedcom.js';
import { createD1 } from './helpers/d1.js';

const origin = 'https://rameau.test';
const gedcom = [
  '0 HEAD', '1 GEDC', '2 VERS 5.5.1', '1 CHAR UTF-8',
  '0 @I1@ INDI', '1 NAME Louise /Martin/', '1 SEX F', '1 FAMS @F1@',
  '0 @I2@ INDI', '1 NAME Paul /Bernard/', '1 SEX M', '1 FAMS @F1@',
  '0 @I3@ INDI', '1 NAME Claire /Bernard/', '1 SEX F', '1 FAMC @F1@',
  '0 @F1@ FAM', '1 HUSB @I2@', '1 WIFE @I1@', '1 CHIL @I3@', '0 TRLR', '',
].join('\r\n');

function setup() {
  const sent = [];
  const env = {
    DB: createD1(),
    EMAIL: { send: async message => { sent.push(message); return { messageId: String(sent.length) }; } },
    ASSETS: { fetch: async () => new Response('page') },
  };
  const call = async (path, { method = 'GET', body, cookie, headers = {}, raw } = {}) => {
    const init = { method, headers: { Origin: origin, ...headers } };
    if (cookie) init.headers.Cookie = cookie;
    if (body !== undefined) {
      init.body = JSON.stringify(body);
      init.headers['Content-Type'] = 'application/json';
    }
    if (raw) {
      init.body = raw;
      init.headers['Content-Type'] = 'application/gzip';
    }
    return worker.fetch(new Request(origin + path, init), env, { waitUntil() {} });
  };
  const login = async email => {
    assert.equal((await call('/api/auth/code', { method: 'POST', body: { email } })).status, 204);
    const code = sent.at(-1).subject.slice(0, 6);
    const response = await call('/api/auth/verify', { method: 'POST', body: { email, code } });
    assert.equal(response.status, 200);
    return response.headers.get('Set-Cookie').split(';')[0];
  };
  return { env, sent, call, login };
}

test('login sends a one-time code by email and opens a session', async () => {
  const { sent, call, login } = setup();
  const cookie = await login(' Alice@Example.org ');
  assert.equal(sent[0].to, 'alice@example.org');
  assert.match(sent[0].text, /\b\d{6}\b/);
  assert.match(cookie, /^__Host-rameau-session=/);
  const me = await call('/api/me', { cookie });
  assert.deepEqual(await me.json(), { user: { email: 'alice@example.org' } });
  assert.equal((await call('/api/auth/logout', { method: 'POST', cookie })).status, 204);
  assert.deepEqual(await (await call('/api/me', { cookie })).json(), { user: null });
});

test('a code works once, and wrong codes are limited', async () => {
  const { sent, call, env } = setup();
  await call('/api/auth/code', { method: 'POST', body: { email: 'bob@example.org' } });
  const code = sent[0].subject.slice(0, 6);
  const wrong = code === '000000' ? '111111' : '000000';
  for (let attempt = 0; attempt < 5; attempt++) {
    assert.equal((await call('/api/auth/verify', { method: 'POST', body: { email: 'bob@example.org', code: wrong } })).status, 400);
  }
  const locked = await call('/api/auth/verify', { method: 'POST', body: { email: 'bob@example.org', code } });
  assert.equal(locked.status, 400, 'the right code no longer works after five mistakes');
  // A new code can only be asked after a short delay.
  assert.equal((await call('/api/auth/code', { method: 'POST', body: { email: 'bob@example.org' } })).status, 429);
  env.DB.raw.exec('UPDATE login_codes SET sent_at = 0');
  await call('/api/auth/code', { method: 'POST', body: { email: 'bob@example.org' } });
  const fresh = sent.at(-1).subject.slice(0, 6);
  assert.equal((await call('/api/auth/verify', { method: 'POST', body: { email: 'bob@example.org', code: fresh } })).status, 200);
  assert.equal((await call('/api/auth/verify', { method: 'POST', body: { email: 'bob@example.org', code: fresh } })).status, 400);
});

test('writes from another site are refused', async () => {
  const { call } = setup();
  const response = await call('/api/auth/code', { method: 'POST', body: { email: 'a@example.org' }, headers: { Origin: 'https://evil.test' } });
  assert.equal(response.status, 403);
});

test('owners save trees, share them read-only and grant writing on one person', async () => {
  const { call, login, sent } = setup();
  const owner = await login('owner@example.org');
  const reader = await login('reader@example.org');
  const stranger = await login('stranger@example.org');

  const created = await call('/api/trees?name=Famille%20Martin&people=3', { method: 'POST', cookie: owner, raw: await gzip(gedcom) });
  assert.equal(created.status, 201);
  const tree = await created.json();
  assert.equal(tree.role, 'owner');
  assert.equal(tree.revision, 1);

  assert.equal((await call(`/api/trees/${tree.id}/gedcom`, { cookie: reader })).status, 404);
  const shared = await call(`/api/trees/${tree.id}/shares`, { method: 'POST', cookie: owner, body: { email: 'Reader@example.org' } });
  assert.deepEqual((await shared.json()).readers, ['reader@example.org']);
  assert.match(sent.at(-1).subject, /a partagé l’arbre « Famille Martin »/);

  const list = await (await call('/api/trees', { cookie: reader })).json();
  assert.equal(list.shared[0].name, 'Famille Martin');
  assert.equal(list.shared[0].owner, 'owner@example.org');
  const download = await call(`/api/trees/${tree.id}/gedcom`, { cookie: reader });
  assert.equal(await gunzip(new Uint8Array(await download.arrayBuffer())), gedcom);

  // Readers cannot overwrite, share or add relatives.
  assert.equal((await call(`/api/trees/${tree.id}/gedcom?revision=1`, { method: 'PUT', cookie: reader, raw: await gzip(gedcom) })).status, 404);
  assert.equal((await call(`/api/trees/${tree.id}/shares`, { method: 'POST', cookie: reader, body: { email: 'x@example.org' } })).status, 404);
  const refused = await call(`/api/trees/${tree.id}/relatives`, { method: 'POST', cookie: reader, body: { anchorId: '@I3@', role: 'child', fields: { given: 'Léa' } } });
  assert.equal(refused.status, 403);
  assert.equal((await call(`/api/trees/${tree.id}/gedcom`, { cookie: stranger })).status, 404);

  // Writing on Claire's profile lets the reader add her children, and nothing else.
  await call(`/api/trees/${tree.id}/grants`, { method: 'POST', cookie: owner, body: { email: 'reader@example.org', person: '@I3@' } });
  const added = await call(`/api/trees/${tree.id}/relatives`, { method: 'POST', cookie: reader, body: { anchorId: '@I3@', role: 'child', fields: { given: 'Léa', surname: 'Roux' } } });
  assert.equal(added.status, 201);
  const { person, tree: after } = await added.json();
  assert.equal(after.revision, 2);
  const project = parseGedcom(await gunzip(new Uint8Array(await (await call(`/api/trees/${tree.id}/gedcom`, { cookie: owner })).arrayBuffer())));
  assert.equal(project.people.get(person).name, 'Léa Roux');
  const union = [...project.people.get(person).families][0];
  assert.ok(union.parents.has('@I3@'));
  const elsewhere = await call(`/api/trees/${tree.id}/relatives`, { method: 'POST', cookie: reader, body: { anchorId: '@I1@', role: 'parent', fields: { given: 'Jean' } } });
  assert.equal(elsewhere.status, 403);
  const partner = await call(`/api/trees/${tree.id}/relatives`, { method: 'POST', cookie: reader, body: { anchorId: '@I3@', role: 'partner', fields: { given: 'Marc' } } });
  assert.equal(partner.status, 400);

  // The owner's stale copy is refused instead of erasing the new child.
  const stale = await call(`/api/trees/${tree.id}/gedcom?revision=1&people=3`, { method: 'PUT', cookie: owner, raw: await gzip(gedcom) });
  assert.equal(stale.status, 409);
  const saved = await call(`/api/trees/${tree.id}/gedcom?revision=2&people=4`, { method: 'PUT', cookie: owner, raw: await gzip(gedcom) });
  assert.equal((await saved.json()).revision, 3);

  // Removing the reader also removes the writing grant.
  await call(`/api/trees/${tree.id}/shares/${encodeURIComponent('reader@example.org')}`, { method: 'DELETE', cookie: owner });
  assert.equal((await call(`/api/trees/${tree.id}`, { cookie: reader })).status, 404);

  assert.equal((await call(`/api/trees/${tree.id}`, { method: 'DELETE', cookie: owner })).status, 204);
  assert.deepEqual((await (await call('/api/trees', { cookie: owner })).json()).owned, []);
});

test('non-gzip bodies are refused', async () => {
  const { call, login } = setup();
  const owner = await login('owner@example.org');
  const response = await call('/api/trees?name=X', { method: 'POST', cookie: owner, raw: new TextEncoder().encode(gedcom) });
  assert.equal(response.status, 400);
});
