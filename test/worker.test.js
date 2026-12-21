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

const team = 'famille.cloudflareaccess.com';
const audience = 'aud-rameau';
const { publicKey, privateKey } = await crypto.subtle.generateKey(
  { name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify']);
const jwk = { ...await crypto.subtle.exportKey('jwk', publicKey), kid: 'cle-1', alg: 'RS256' };
const realFetch = globalThis.fetch;
globalThis.fetch = async url => String(url) === `https://${team}/cdn-cgi/access/certs`
  ? Response.json({ keys: [jwk] }) : realFetch(url);

const encode = value => Buffer.from(typeof value === 'string' ? value : JSON.stringify(value)).toString('base64url');
async function accessToken(email, claims = {}, key = privateKey) {
  const body = `${encode({ alg: 'RS256', kid: 'cle-1' })}.${encode({
    aud: [audience], iss: `https://${team}`, email, exp: Date.now() / 1000 + 3600, ...claims,
  })}`;
  const signature = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, new TextEncoder().encode(body));
  return `${body}.${Buffer.from(signature).toString('base64url')}`;
}

function createBucket() {
  const objects = new Map();
  return {
    objects,
    put: async (key, bytes) => void objects.set(key, bytes),
    get: async key => objects.has(key) ? { body: objects.get(key) } : null,
    delete: async keys => [keys].flat().forEach(key => objects.delete(key)),
  };
}

function setup(bindings = {}) {
  const env = {
    ...bindings,
    DB: createD1(),
    ACCESS_TEAM_DOMAIN: team,
    ACCESS_AUD: audience,
    ASSETS: { fetch: async () => new Response('page') },
  };
  const call = async (path, { method = 'GET', body, cookie, headers = {}, raw, form } = {}) => {
    const init = { method, headers: { Origin: origin, ...headers }, redirect: 'manual' };
    if (cookie) init.headers['Cf-Access-Jwt-Assertion'] = cookie;
    if (body !== undefined) {
      init.body = JSON.stringify(body);
      init.headers['Content-Type'] = 'application/json';
    }
    if (form) init.body = form;
    if (raw) {
      init.body = raw;
      init.headers['Content-Type'] ??= 'application/gzip';
    }
    return worker.fetch(new Request(origin + path, init), env);
  };
  const login = email => accessToken(email);
  return { env, call, login };
}

test('the account comes from a valid Cloudflare Access token', async () => {
  const { call, login } = setup();
  const token = await login('Alice@Example.org');
  assert.deepEqual(await (await call('/api/me', { cookie: token })).json(), { user: { email: 'alice@example.org', files: false, acts: false } });
  assert.deepEqual(await (await call('/api/me')).json(), { user: null });
  assert.equal((await call('/api/trees')).status, 401);

  const back = await call('/api/auth/login?retour=%2F%23arbre%3Dx', { cookie: token });
  assert.equal(back.status, 302);
  assert.equal(back.headers.get('Location'), `${origin}/#arbre=x`);
  const elsewhere = await call('/api/auth/login?retour=%2F%2Fevil.test', { cookie: token });
  assert.equal(elsewhere.headers.get('Location'), `${origin}/`);
});

test('forged, expired or foreign tokens are refused', async () => {
  const { call } = setup();
  const other = await crypto.subtle.generateKey(
    { name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign']);
  const tokens = [
    await accessToken('a@example.org', {}, other.privateKey),
    await accessToken('a@example.org', { exp: Date.now() / 1000 - 10 }),
    await accessToken('a@example.org', { aud: ['autre-appli'] }),
    await accessToken('a@example.org', { iss: 'https://autre.cloudflareaccess.com' }),
    'pas.un.jeton',
  ];
  for (const token of tokens) assert.deepEqual(await (await call('/api/me', { cookie: token })).json(), { user: null });
});

test('writes from another site are refused', async () => {
  const { call, login } = setup();
  const response = await call('/api/trees?name=X', { method: 'POST', cookie: await login('a@example.org'), headers: { Origin: 'https://evil.test' } });
  assert.equal(response.status, 403);
});

test('owners save trees, share them read-only and grant writing on one person', async () => {
  const { call, login } = setup();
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

test('only the owner renames a tree, without changing its revision', async () => {
  const { call, login } = setup();
  const owner = await login('owner@example.org');
  const reader = await login('reader@example.org');
  const tree = await (await call('/api/trees?name=arbre.ged', { method: 'POST', cookie: owner, raw: await gzip(gedcom) })).json();
  await call(`/api/trees/${tree.id}/shares`, { method: 'POST', cookie: owner, body: { email: 'reader@example.org' } });

  const rename = (cookie, name) => call(`/api/trees/${tree.id}`, { method: 'PATCH', cookie, body: { name } });
  assert.equal((await rename(reader, 'Autre')).status, 404);
  assert.equal((await rename(owner, '   ')).status, 400);
  const renamed = await (await rename(owner, ' Famille Martin ')).json();
  assert.equal(renamed.name, 'Famille Martin');
  assert.equal(renamed.revision, tree.revision);
  assert.equal((await (await call('/api/trees', { cookie: reader })).json()).shared[0].name, 'Famille Martin');
});

test('non-gzip bodies are refused', async () => {
  const { call, login } = setup();
  const owner = await login('owner@example.org');
  const response = await call('/api/trees?name=X', { method: 'POST', cookie: owner, raw: new TextEncoder().encode(gedcom) });
  assert.equal(response.status, 400);
});

async function treeForm(text, entry, records) {
  const form = new FormData();
  form.set('gedcom', new Blob([await gzip(text)]));
  if (entry) {
    form.set('entry', JSON.stringify(entry));
    form.set('change', new Blob([await gzip(JSON.stringify(records))]));
  }
  return form;
}

test('the owner alone sees who changed what in an online tree', async () => {
  const { env, call, login } = setup();
  const owner = await login('owner@example.org');
  const reader = await login('reader@example.org');
  const tree = await (await call('/api/trees?name=Martin&people=3', { method: 'POST', cookie: owner, form: await treeForm(gedcom) })).json();
  const path = `/api/trees/${tree.id}`;
  const list = async cookie => (await (await call(`${path}/changes`, { cookie })).json()).changes;
  assert.deepEqual(await list(owner), []);
  await call(`${path}/grants`, { method: 'POST', cookie: owner, body: { email: 'reader@example.org', person: '@I3@' } });
  const added = await call(`${path}/relatives`, { method: 'POST', cookie: reader, body: { anchorId: '@I3@', role: 'child', fields: { given: 'Hugo' } } });
  assert.equal(added.status, 201);

  const records = [{ id: '@I1@', index: 1, before: null, after: null }];
  const put = async (revision, entry) => call(`${path}/gedcom?revision=${revision}&people=4`, { method: 'PUT', cookie: owner, form: await treeForm(gedcom, entry, records) });
  assert.equal((await put(1, { action: 'edit', subject: 'Louise' })).status, 409);
  assert.equal((await put(2, { action: 'pirate', subject: 'Louise' })).status, 400);
  assert.equal((await put(2, { action: 'undo', subject: 'Louise', undoes: 2 })).status, 200);
  const changes = await list(owner);
  assert.deepEqual(changes.map(({ at, ...change }) => change), [
    { revision: 3, author: 'owner@example.org', action: 'undo', subject: 'Louise', undoes: 2 },
    { revision: 2, author: 'reader@example.org', action: 'create', subject: 'Hugo', undoes: null },
  ]);
  const change = await call(`${path}/changes/2`, { cookie: owner });
  assert.deepEqual(JSON.parse(await gunzip(new Uint8Array(await change.arrayBuffer()))).map(record => [record.id, Boolean(record.before)]),
    [['@I3@', true], ['@I4@', false], ['@F2@', false]]);
  assert.equal((await call(`${path}/changes`, { cookie: reader })).status, 404);
  assert.equal((await call(`${path}/changes/2`, { cookie: reader })).status, 404);
  assert.equal((await call(`${path}/changes/9`, { cookie: owner })).status, 404);

  // Old changes are forgotten, and deleting the tree erases its history.
  const insert = env.DB.raw.prepare("INSERT INTO tree_changes SELECT tree_id, ?, author, action, subject, undoes, change, created_at FROM tree_changes WHERE revision = 2");
  for (let revision = 4; revision < 210; revision++) insert.run(revision);
  env.DB.raw.exec('UPDATE trees SET revision = 209');
  assert.equal((await put(209, { action: 'edit', subject: 'Louise' })).status, 200);
  const kept = await list(owner);
  assert.deepEqual([kept.length, kept[0].revision, kept.at(-1).revision], [200, 210, 11]);
  await call(path, { method: 'DELETE', cookie: owner });
  assert.equal(env.DB.raw.prepare('SELECT count(*) AS total FROM tree_changes').get().total, 0);
});

test('photos follow the rights of their tree and disappear with it', async () => {
  const MEDIA = createBucket();
  const { env, call, login } = setup({ MEDIA });
  const [owner, reader, stranger] = await Promise.all(['owner', 'reader', 'stranger'].map(name => login(`${name}@example.org`)));
  const tree = await (await call('/api/trees?name=X', { method: 'POST', cookie: owner, raw: await gzip(gedcom) })).json();
  await call(`/api/trees/${tree.id}/shares`, { method: 'POST', cookie: owner, body: { email: 'reader@example.org' } });
  const name = '11111111-1111-4111-8111-111111111111.jpg';
  const path = `/api/trees/${tree.id}/files/${name}`;
  const jpeg = Uint8Array.of(0xff, 0xd8, 0xff, 0xe0, 1, 2);
  const put = (cookie, raw = jpeg, to = path) => call(to, { method: 'PUT', cookie, raw, headers: { 'Content-Type': 'text/html' } });

  assert.equal((await put(reader)).status, 404);
  assert.equal((await put(owner, new TextEncoder().encode('<script>'))).status, 415);
  assert.equal((await put(owner, jpeg, path.replace('.jpg', '.html'))).status, 400);
  assert.equal((await put(owner, new Uint8Array(10_000_001))).status, 413);
  assert.equal((await put(owner)).status, 201);
  assert.equal((await put(owner)).status, 400);

  const seen = await call(path, { cookie: reader });
  assert.equal(seen.headers.get('Content-Type'), 'image/jpeg');
  assert.deepEqual(new Uint8Array(await seen.arrayBuffer()), jpeg);
  assert.equal((await call(path, { cookie: stranger })).status, 404);
  assert.equal((await call(path)).status, 401);
  assert.equal((await call(path, { method: 'DELETE', cookie: reader })).status, 404);

  // The storage never grows past the free allowance.
  env.DB.raw.exec('UPDATE tree_files SET size = 999999999');
  const second = path.replace('1111.jpg', '1112.jpg');
  assert.equal((await put(owner, jpeg, second)).status, 413);
  env.DB.raw.exec('UPDATE tree_files SET size = 6');
  assert.equal((await put(owner, jpeg, second)).status, 201);
  assert.equal((await call(second, { method: 'DELETE', cookie: owner })).status, 204);
  assert.equal(MEDIA.objects.size, 1);

  assert.equal((await call(`/api/trees/${tree.id}`, { method: 'DELETE', cookie: owner })).status, 204);
  assert.equal(MEDIA.objects.size, 0);
});

test('without a bucket, photos are refused and the rest works', async () => {
  const { call, login } = setup();
  const owner = await login('owner@example.org');
  const tree = await (await call('/api/trees?name=X', { method: 'POST', cookie: owner, raw: await gzip(gedcom) })).json();
  const response = await call(`/api/trees/${tree.id}/files/11111111-1111-4111-8111-111111111111.jpg`, { method: 'PUT', cookie: owner, raw: Uint8Array.of(0xff, 0xd8, 0xff) });
  assert.equal(response.status, 503);
  assert.equal((await call(`/api/trees/${tree.id}`, { method: 'DELETE', cookie: owner })).status, 204);
});

const page = 'data:image/jpeg;base64,/9j/4AAQSkZJRg==';

test('acts are read by the model for signed-in accounts, within a daily limit', async () => {
  const asked = [];
  const facts = { type: 'autre', date: '', lieu: '', personnes: [], mariages: [] };
  const AI = {
    run: async (model, request) => {
      asked.push(request);
      return request.stream ? new Blob(['data: {"choices":[{"delta":{"content":"Le douze"}}]}\n\ndata: [DONE]\n\n']).stream()
        : { choices: [{ message: { content: JSON.stringify(facts) } }] };
    },
  };
  const { call, login, env } = setup({ AI });
  const cookie = await login('lecteur@example.org');
  assert.equal((await (await call('/api/me', { cookie })).json()).user.acts, true);
  assert.equal((await call('/api/acts/text', { method: 'POST', body: { images: [page] } })).status, 401);

  const read = await call('/api/acts/text', { method: 'POST', cookie, body: { images: [page], names: ['Martin'], hint: 'Vouvray' } });
  assert.equal(read.status, 200);
  assert.match(read.headers.get('Content-Type'), /event-stream/);
  assert.match(await read.text(), /Le douze/);
  assert.equal(asked[0].messages[1].content[0].image_url.url, page);
  assert.match(asked[0].messages[1].content[1].text, /Martin[^]*Vouvray/);
  assert.deepEqual(await (await call('/api/acts/facts', { method: 'POST', cookie, body: { text: 'Le douze mars' } })).json(), facts);

  for (const body of [{}, { images: [] }, { images: ['https://example.org/a.jpg'] }, { images: ['data:image/svg+xml;base64,AAAA'] }, { images: [page, page, page, page] }]) {
    assert.equal((await call('/api/acts/text', { method: 'POST', cookie, body })).status, 400);
  }
  assert.equal((await call('/api/acts/facts', { method: 'POST', cookie, body: { text: 'x'.repeat(13_000) } })).status, 400);

  env.DB.raw.exec('UPDATE act_reads SET count = 40');
  assert.equal((await call('/api/acts/facts', { method: 'POST', cookie, body: { text: 'Le douze mars' } })).status, 429);
  env.DB.raw.exec("UPDATE act_reads SET day = '2020-01-01'");
  assert.equal((await call('/api/acts/facts', { method: 'POST', cookie, body: { text: 'Le douze mars' } })).status, 200);
  assert.equal(env.DB.raw.prepare('SELECT count(*) AS total FROM act_reads').get().total, 1);
});

test('when the model does not answer, the reason is given in plain words', async () => {
  let reason = '';
  const { call, login, env } = setup({ AI: { run: async () => { throw new Error(reason); } } });
  const cookie = await login('lecteur@example.org');
  const facts = () => call('/api/acts/facts', { method: 'POST', cookie, body: { text: 'Le douze mars' } });
  const log = console.error;
  console.error = () => {};
  try {
    reason = '3036: You have used up your daily free allocation of 10,000 neurons.';
    assert.match((await (await facts()).json()).error, /demain/);
    reason = '3040: Capacity temporarily exceeded, please try again.';
    assert.equal((await facts()).status, 503);
    reason = 'boom';
    assert.equal((await facts()).status, 502);
  } finally {
    console.error = log;
  }
  env.AI = undefined;
  assert.equal((await facts()).status, 503);
});
