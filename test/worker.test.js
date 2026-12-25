import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import worker, { gunzip, gzip } from '../worker/index.js';
import { network, totpCode } from '../worker/auth.js';
import { maxPreviewFileBytes } from '../worker/limits.js';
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
  const call = async (path, { method = 'GET', body, cookie, access, headers = {}, raw, form } = {}) => {
    const init = { method, headers: { Origin: origin, ...headers }, redirect: 'manual' };
    if (cookie) init.headers.Cookie = cookie;
    if (access) init.headers['Cf-Access-Jwt-Assertion'] = access;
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
  // Compte créé avec un mot de passe, adresse confirmée : renvoie le cookie de session.
  const login = async (email, { verified = true } = {}) => {
    const response = await call('/api/auth/signup', { method: 'POST', body: { email, password: passwordKey } });
    assert.equal(response.status, 200, await response.clone().text());
    if (verified) await env.DB.prepare('UPDATE users SET email_verified_at = 1 WHERE email = ?').bind(email.toLowerCase()).run();
    return sessionOf(response);
  };
  return { env, call, login };
}

// Le navigateur envoie le mot de passe déjà étiré (PBKDF2) : 32 octets en hexadécimal.
const passwordKey = 'a'.repeat(64);
const otherKey = 'b'.repeat(64);
const sessionOf = response => response.headers.getSetCookie().find(value => value.startsWith('rameau_session='))?.split(';')[0];
const step = offset => Math.floor(Date.now() / 30000) + offset;

test('accounts sign up, sign in with their password and sign out', async () => {
  const { call } = setup();
  const signup = await call('/api/auth/signup', { method: 'POST', body: { email: 'Alice@Example.org', password: passwordKey } });
  assert.equal(signup.status, 200);
  const cookie = sessionOf(signup);
  assert.match(signup.headers.get('Set-Cookie'), /HttpOnly; Secure; SameSite=Lax/);
  assert.deepEqual(await (await call('/api/me', { cookie })).json(), { user: { email: 'alice@example.org', verified: false, files: false, acts: false } });
  assert.deepEqual(await (await call('/api/me')).json(), { user: null });
  assert.equal((await call('/api/trees')).status, 401);

  const again = await call('/api/auth/signup', { method: 'POST', body: { email: 'alice@example.org', password: otherKey } });
  assert.equal(again.status, 409);
  assert.equal((await again.json()).reason, 'exists');

  assert.equal((await call('/api/auth/logout', { method: 'POST', cookie })).status, 200);
  assert.deepEqual(await (await call('/api/me', { cookie })).json(), { user: null });

  const wrong = await call('/api/auth/login', { method: 'POST', body: { email: 'alice@example.org', password: otherKey } });
  assert.equal(wrong.status, 401);
  assert.equal(sessionOf(wrong), undefined);
  const right = await call('/api/auth/login', { method: 'POST', body: { email: ' ALICE@example.org ', password: passwordKey } });
  assert.equal(right.status, 200);
  assert.equal((await call('/api/trees', { cookie: sessionOf(right) })).status, 200);
  assert.equal((await call('/api/auth/login', { method: 'POST', body: { email: 'alice@example.org', password: 'secret' } })).status, 400);
});

test('repeated wrong passwords are slowed down', async () => {
  const { call } = setup();
  await call('/api/auth/signup', { method: 'POST', body: { email: 'a@example.org', password: passwordKey } });
  for (let index = 0; index < 10; index += 1) {
    assert.equal((await call('/api/auth/login', { method: 'POST', body: { email: 'a@example.org', password: otherKey } })).status, 401);
  }
  const blocked = await call('/api/auth/login', { method: 'POST', body: { email: 'a@example.org', password: passwordKey } });
  assert.equal(blocked.status, 429);
});

test('simultaneous guesses do not go past the limit, and successes do not count', async () => {
  const { call } = setup();
  await call('/api/auth/signup', { method: 'POST', body: { email: 'a@example.org', password: passwordKey } });
  const signIn = password => call('/api/auth/login', { method: 'POST', body: { email: 'a@example.org', password } });
  for (let index = 0; index < 12; index += 1) assert.equal((await signIn(passwordKey)).status, 200);
  const statuses = (await Promise.all(Array.from({ length: 40 }, () => signIn(otherKey)))).map(response => response.status);
  assert.equal(statuses.filter(status => status === 401).length, 10);
  assert.equal(statuses.filter(status => status === 429).length, 30);
});

test('signing in again gives no more tries at the second factor', async () => {
  const { call, env, login } = setup();
  await login('a@example.org');
  await env.DB.prepare("UPDATE users SET totp_secret = 'JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP', totp_enabled_at = 1").run();
  const guess = async () => {
    const { mfa } = await (await call('/api/auth/login', { method: 'POST', body: { email: 'a@example.org', password: passwordKey } })).json();
    return (await call('/api/auth/code', { method: 'POST', body: { token: mfa, code: 'refuse' } })).status;
  };
  const statuses = [];
  for (let index = 0; index < 8; index += 1) statuses.push(await guess());
  assert.deepEqual(statuses, [401, 401, 401, 401, 401, 429, 429, 429]);
  // Waiting a quarter of an hour each time is not enough either: the day has its own limit.
  let refused = 0;
  for (let index = 0; index < 40; index += 1) {
    await env.DB.prepare("UPDATE auth_attempts SET window_start = 0 WHERE key LIKE 'mfa:%'").run();
    if (await guess() === 401) refused += 1;
  }
  assert.equal(refused, 15);
});

test('testing which addresses have an account is slowed down', async () => {
  const { call } = setup();
  const probe = () => call('/api/auth/signup', { method: 'POST', body: { email: 'a@example.org', password: passwordKey } });
  const statuses = [];
  for (let index = 0; index < 12; index += 1) statuses.push((await probe()).status);
  assert.deepEqual(statuses, [200, ...Array(9).fill(409), 429, 429]);
});

test('asking to sign in with a passkey is limited per network, and writes nothing past the limit', async () => {
  const { call, env } = setup();
  const ask = address => call('/api/auth/passkey/options', { method: 'POST', headers: { 'CF-Connecting-IP': address } });
  const statuses = [];
  for (let index = 0; index < 62; index += 1) statuses.push((await ask('192.0.2.7')).status);
  assert.deepEqual(statuses, [...Array(60).fill(200), 429, 429]);
  assert.equal(env.DB.raw.prepare('SELECT count(*) AS total FROM auth_challenges').get().total, 60);
  assert.equal((await ask('192.0.2.8')).status, 200);
  await env.DB.prepare('UPDATE auth_attempts SET window_start = 0').run();
  assert.equal((await ask('192.0.2.7')).status, 200);
});

test('the API serves nothing over plain HTTP, except on this machine', async () => {
  const { env } = setup();
  const fetch = (url, init) => worker.fetch(new Request(url, init), env);
  const read = await fetch('http://rameau.test/api/me?a=1');
  assert.deepEqual([read.status, read.headers.get('Location')], [301, 'https://rameau.test/api/me?a=1']);
  const body = JSON.stringify({ email: 'a@example.org', password: passwordKey });
  const write = await fetch('http://rameau.test/api/auth/signup', { method: 'POST', body, headers: { Origin: 'http://rameau.test' } });
  assert.equal(write.status, 403);
  assert.equal(env.DB.raw.prepare('SELECT count(*) AS total FROM users').get().total, 0);
  assert.equal((await fetch('http://localhost:8787/api/me')).status, 200);
});

test('an IPv6 connection counts as one network', () => {
  const of = address => network(new Request(origin, { headers: { 'CF-Connecting-IP': address } }));
  assert.equal(of('192.0.2.7'), '192.0.2.7');
  assert.equal(of('2001:db8:1:2:3:4:5:6'), '2001:db8:1:2::/64');
  assert.equal(of('2001:db8:1:2::9'), '2001:db8:1:2::/64');
  assert.equal(of('2001:db8::9'), '2001:db8:0:0::/64');
  assert.notEqual(of('2001:db8:1:3::9'), of('2001:db8:1:2::9'));
});

test('a link of Rameau never leads to another site, and an empty request is no failure', async () => {
  const { call } = setup();
  for (const target of ['//evil.test', '/%5Cevil.test', '/%09/evil.test', '/%0A/evil.test', 'https://evil.test']) {
    assert.equal((await call(`/api/auth/login?retour=${target}`)).headers.get('Location'), `${origin}/?compte=connexion`, target);
  }
  assert.equal((await call('/api/auth/login', { method: 'POST', body: null })).status, 400);
});

test('a code received by email recovers an account, confirms the address and claims accounts made before passwords', async () => {
  const { call, env } = setup();
  await env.DB.prepare('INSERT INTO users (id, email, created_at, email_verified_at) VALUES (?, ?, 1, 1)').bind('ancien', 'ancien@example.org').run();
  const claim = await call('/api/auth/signup', { method: 'POST', body: { email: 'ancien@example.org', password: passwordKey } });
  assert.equal(claim.status, 409);
  assert.equal((await claim.json()).reason, 'claim');
  assert.equal((await (await call('/api/auth/login', { method: 'POST', body: { email: 'ancien@example.org', password: passwordKey } })).json()).reason, 'claim');

  const proof = await call('/api/auth/email?retour=%2F%23arbre%3Dx', { access: await accessToken('Ancien@example.org') });
  assert.equal(proof.status, 302);
  assert.equal(proof.headers.get('Location'), `${origin}/?compte=mot-de-passe#arbre=x`);
  const cookie = sessionOf(proof);
  const security = await (await call('/api/account/security', { cookie })).json();
  assert.equal(security.password, false);
  assert.equal(security.resetAllowed, true);
  assert.equal((await call('/api/account/password', { method: 'POST', cookie, body: { password: passwordKey } })).status, 200);
  assert.equal((await call('/api/auth/login', { method: 'POST', body: { email: 'ancien@example.org', password: passwordKey } })).status, 200);
  // Un mot de passe existe désormais : le changer demande l'ancien.
  assert.equal((await call('/api/account/password', { method: 'POST', cookie, body: { password: otherKey } })).status, 400);

  const elsewhere = await call('/api/auth/email?retour=%2F%2Fevil.test', { access: await accessToken('ancien@example.org') });
  assert.equal(elsewhere.headers.get('Location'), `${origin}/?compte=nouveau-mot-de-passe`);
  const forgotten = sessionOf(elsewhere);
  assert.equal((await (await call('/api/account/security', { cookie: forgotten })).json()).resetAllowed, true);
  assert.equal((await call('/api/account/password', { method: 'POST', cookie: forgotten, body: { password: otherKey } })).status, 200);
  // Le mot de passe changé, les autres appareils sont déconnectés.
  assert.deepEqual(await (await call('/api/me', { cookie })).json(), { user: null });
  assert.equal((await call('/api/auth/login', { method: 'POST', body: { email: 'ancien@example.org', password: otherKey } })).status, 200);

  const other = await crypto.subtle.generateKey(
    { name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign']);
  for (const access of [
    await accessToken('ancien@example.org', {}, other.privateKey),
    await accessToken('ancien@example.org', { exp: Date.now() / 1000 - 10 }),
    await accessToken('ancien@example.org', { aud: ['autre-appli'] }),
    await accessToken('ancien@example.org', { iss: 'https://autre.cloudflareaccess.com' }),
    'pas.un.jeton',
    undefined,
  ]) {
    assert.equal((await call('/api/auth/email', { access })).status, 401);
  }
});

test('shared trees wait until the address is confirmed, and confirming it evicts whoever used it first', async () => {
  const { call, login } = setup();
  const owner = await login('owner@example.org');
  const created = await (await call('/api/trees?name=Famille&people=3', { method: 'POST', cookie: owner, raw: await gzip(gedcom) })).json();
  await call(`/api/trees/${created.id}/shares`, { method: 'POST', cookie: owner, body: { email: 'reader@example.org' } });

  const squatter = await login('reader@example.org', { verified: false });
  assert.deepEqual(await (await call('/api/trees', { cookie: squatter })).json(), { owned: [], shared: [], waiting: 1 });
  assert.equal((await call(`/api/trees/${created.id}/gedcom`, { cookie: squatter })).status, 404);

  // La vraie propriétaire de l'adresse prouve qu'elle la reçoit : le compte devient le sien.
  const proof = await call('/api/auth/email', { access: await accessToken('reader@example.org') });
  assert.equal(proof.headers.get('Location'), `${origin}/?compte=mot-de-passe`);
  const reader = sessionOf(proof);
  assert.deepEqual(await (await call('/api/me', { cookie: squatter })).json(), { user: null });
  assert.equal((await call('/api/auth/login', { method: 'POST', body: { email: 'reader@example.org', password: passwordKey } })).status, 401);
  assert.equal((await (await call('/api/trees', { cookie: reader })).json()).shared.length, 1);

  // Signed in, the same proof only confirms the address.
  const fresh = await login('new@example.org', { verified: false });
  const confirm = await call('/api/auth/email', { cookie: fresh, access: await accessToken('new@example.org') });
  assert.equal(confirm.headers.get('Location'), `${origin}/?compte=adresse-confirmee`);
  assert.equal((await (await call('/api/me', { cookie: fresh })).json()).user.verified, true);
  const mismatch = await call('/api/auth/email', { cookie: fresh, access: await accessToken('autre@example.org') });
  assert.equal(mismatch.headers.get('Location'), `${origin}/?compte=autre-adresse`);
});

test('two-factor codes from an app and recovery codes guard the sign-in', async () => {
  const { call, env, login } = setup();
  const cookie = await login('a@example.org');
  const { secret, uri } = await (await call('/api/account/totp/setup', { method: 'POST', cookie })).json();
  assert.match(uri, /^otpauth:\/\/totp\/Rameau%3Aa%40example\.org\?secret=[A-Z2-7]{32}&issuer=Rameau/);
  assert.equal((await call('/api/account/totp/enable', { method: 'POST', cookie, body: { code: '000000' } })).status, 400);
  const enabled = await call('/api/account/totp/enable', { method: 'POST', cookie, body: { code: await totpCode(secret, step(0)) } });
  const { codes } = await enabled.json();
  assert.equal(codes.length, 10);
  assert.match(codes[0], /^[a-z2-9]{4}-[a-z2-9]{4}$/);

  const first = await (await call('/api/auth/login', { method: 'POST', body: { email: 'a@example.org', password: passwordKey } })).json();
  assert.ok(first.mfa);
  assert.equal(first.user, undefined);
  // The code already used to switch it on does not work twice.
  assert.equal((await call('/api/auth/code', { method: 'POST', body: { token: first.mfa, code: await totpCode(secret, step(0)) } })).status, 401);
  const ok = await call('/api/auth/code', { method: 'POST', body: { token: first.mfa, code: await totpCode(secret, step(1)) } });
  assert.equal(ok.status, 200);
  assert.ok(sessionOf(ok));
  assert.equal((await call('/api/auth/code', { method: 'POST', body: { token: first.mfa, code: codes[0] } })).status, 401);

  const second = await (await call('/api/auth/login', { method: 'POST', body: { email: 'a@example.org', password: passwordKey } })).json();
  assert.equal((await call('/api/auth/code', { method: 'POST', body: { token: second.mfa, code: codes[0].toUpperCase() } })).status, 200);
  const third = await (await call('/api/auth/login', { method: 'POST', body: { email: 'a@example.org', password: passwordKey } })).json();
  assert.equal((await call('/api/auth/code', { method: 'POST', body: { token: third.mfa, code: codes[0] } })).status, 401);
  for (let index = 0; index < 4; index += 1) await call('/api/auth/code', { method: 'POST', body: { token: third.mfa, code: '123456' } });
  assert.equal((await call('/api/auth/code', { method: 'POST', body: { token: third.mfa, code: codes[1] } })).status, 429);
  await env.DB.prepare("UPDATE auth_attempts SET window_start = 0 WHERE key LIKE 'mfa:%'").run();

  // With the email code too, the second factor is still asked.
  const proof = await call('/api/auth/email', { access: await accessToken('a@example.org') });
  assert.equal(proof.headers.get('Location'), `${origin}/?compte=code`);
  assert.equal(sessionOf(proof), undefined);
  const pending = proof.headers.getSetCookie().find(value => value.startsWith('rameau_mfa=')).split(';')[0];
  const viaEmail = await call('/api/auth/code', { method: 'POST', cookie: pending, body: { code: codes[2] } });
  assert.equal(viaEmail.status, 200);
  assert.equal((await (await call('/api/account/security', { cookie: sessionOf(viaEmail) })).json()).resetAllowed, true);

  const security = await (await call('/api/account/security', { cookie })).json();
  assert.equal(security.totp, true);
  assert.equal(security.recoveryLeft, 8);
  assert.equal((await call('/api/account/totp/disable', { method: 'POST', cookie, body: { code: codes[3] } })).status, 200);
  assert.equal((await (await call('/api/auth/login', { method: 'POST', body: { email: 'a@example.org', password: passwordKey } })).json()).mfa, undefined);
});

test('writes from another site are refused', async () => {
  const { call, login } = setup();
  const response = await call('/api/trees?name=X', { method: 'POST', cookie: await login('a@example.org'), headers: { Origin: 'https://evil.test' } });
  assert.equal(response.status, 403);
});

test('owners save trees and share them to be read', async () => {
  const { call, login } = setup();
  const owner = await login('owner@example.org');
  const reader = await login('reader@example.org');
  const stranger = await login('stranger@example.org');

  const created = await call('/api/trees?name=Famille%20Martin&people=3', { method: 'POST', cookie: owner, raw: await gzip(gedcom) });
  assert.equal(created.status, 201);
  const tree = await created.json();
  assert.equal(tree.role, 'owner');
  assert.equal(tree.revision, 1);

  const path = `/api/trees/${tree.id}`;
  const share = body => call(`${path}/shares`, { method: 'POST', cookie: owner, body });
  assert.equal((await call(`${path}/gedcom`, { cookie: reader })).status, 404);
  assert.deepEqual(await (await share({ email: 'Reader@example.org' })).json(), { people: [{ email: 'reader@example.org', role: 'reader' }] });
  assert.equal((await share({ email: 'reader@example.org', role: 'owner' })).status, 400);
  assert.equal((await share({ email: 'owner@example.org' })).status, 400);

  const list = await (await call('/api/trees', { cookie: reader })).json();
  assert.equal(list.shared[0].name, 'Famille Martin');
  assert.equal(list.shared[0].owner, 'owner@example.org');
  const download = await call(`${path}/gedcom`, { cookie: reader });
  assert.equal(await gunzip(new Uint8Array(await download.arrayBuffer())), gedcom);

  // Readers change nothing, and no profile can be opened to them alone.
  assert.equal((await call(`${path}/gedcom?revision=1`, { method: 'PUT', cookie: reader, raw: await gzip(gedcom) })).status, 403);
  assert.equal((await call(`${path}/shares`, { method: 'POST', cookie: reader, body: { email: 'x@example.org' } })).status, 404);
  assert.equal((await call(`${path}/grants`, { method: 'POST', cookie: owner, body: { email: 'reader@example.org', person: '@I3@' } })).status, 404);
  assert.equal((await call(`${path}/relatives`, { method: 'POST', cookie: reader, body: { anchorId: '@I3@', role: 'child', fields: { given: 'Léa' } } })).status, 404);
  assert.equal((await call(`${path}/gedcom`, { cookie: stranger })).status, 404);

  // A stale copy is refused instead of erasing what was saved since.
  const put = revision => gzip(gedcom).then(raw => call(`${path}/gedcom?revision=${revision}&people=3`, { method: 'PUT', cookie: owner, raw }));
  assert.equal((await (await put(1)).json()).revision, 2);
  assert.equal((await put(1)).status, 409);

  const unshared = await call(`${path}/shares`, { method: 'DELETE', cookie: owner, body: { email: 'reader@example.org' } });
  assert.deepEqual(await unshared.json(), { people: [] });
  assert.equal((await call(path, { cookie: reader })).status, 404);

  assert.equal((await call(path, { method: 'DELETE', cookie: owner })).status, 204);
  assert.deepEqual((await (await call('/api/trees', { cookie: owner })).json()).owned, []);
});

test('a tree shared in full can be changed, and stays its owner’s', async () => {
  const MEDIA = createBucket();
  const { env, call, login } = setup({ MEDIA });
  const [owner, editor] = await Promise.all(['owner', 'editor'].map(name => login(`${name}@example.org`)));
  const secret = gedcom.replace('1 NAME Paul /Bernard/', '1 NAME Paul /Bernard/\r\n1 RESN confidential');
  const tree = await (await call('/api/trees?name=Martin&people=3', { method: 'POST', cookie: owner, raw: await gzip(secret) })).json();
  const path = `/api/trees/${tree.id}`;
  const share = role => call(`${path}/shares`, { method: 'POST', cookie: owner, body: { email: 'editor@example.org', role } });
  const read = async () => gunzip(new Uint8Array(await (await call(`${path}/gedcom`, { cookie: editor })).arrayBuffer()));
  const put = async (revision, text) => call(`${path}/gedcom?revision=${revision}&people=3`, { method: 'PUT', cookie: editor, form: await treeForm(text, { action: 'edit', subject: 'Louise' }, []) });
  const photo = `${path}/files/11111111-1111-4111-8111-111111111111.jpg`;
  const send = () => call(photo, { method: 'PUT', cookie: editor, raw: Uint8Array.of(0xff, 0xd8, 0xff, 0xe0, 1) });

  await share('reader');
  assert.doesNotMatch(await read(), /Paul/);
  assert.equal((await put(1, secret)).status, 403);
  assert.equal((await send()).status, 403);

  // The same request changes what the address may do. All is seen, so that saving loses nothing.
  assert.deepEqual((await (await share('editor')).json()).people, [{ email: 'editor@example.org', role: 'editor' }]);
  assert.equal((await (await call('/api/trees', { cookie: editor })).json()).shared[0].role, 'editor');
  assert.equal(await read(), secret);
  const saved = await put(1, secret.replace('Louise', 'Louisa'));
  assert.equal(saved.status, 200);
  assert.deepEqual([(await saved.json()).role, await read()], ['editor', secret.replace('Louise', 'Louisa')]);
  const { changes } = await (await call(`${path}/changes`, { cookie: owner })).json();
  assert.equal(changes[0].author, 'editor@example.org');
  assert.equal((await call(`${path}/changes`, { cookie: editor })).status, 200);

  // Photos take the room of the owner's account, not of the editor's.
  env.DB.raw.prepare("INSERT INTO tree_files (tree_id, name, type, size, created_at) VALUES (?, 'full', 'x', 1000000000, 1)").run(tree.id);
  const full = await send();
  assert.equal(full.status, 413);
  assert.match((await full.json()).error, /personne qui partage/);
  env.DB.raw.exec("DELETE FROM tree_files WHERE name = 'full'");
  assert.equal((await send()).status, 201);
  assert.equal((await call(photo, { method: 'DELETE', cookie: editor })).status, 204);

  // Sharing, renaming and deleting stay with the owner.
  assert.equal((await call(`${path}/shares`, { cookie: editor })).status, 404);
  assert.equal((await call(`${path}/shares`, { method: 'POST', cookie: editor, body: { email: 'x@example.org' } })).status, 404);
  assert.equal((await call(path, { method: 'PATCH', cookie: editor, body: { name: 'X' } })).status, 404);
  assert.equal((await call(path, { method: 'DELETE', cookie: editor })).status, 404);

  await share('reader');
  assert.equal((await put(2, secret)).status, 403);
  assert.doesNotMatch(await read(), /Paul/);
});

test('who could only complete one profile keeps seeing the tree', () => {
  const db = new DatabaseSync(':memory:');
  const folder = new URL('../migrations/', import.meta.url);
  const files = readdirSync(folder).sort();
  const last = files.indexOf('0008_partage_entier.sql');
  const run = name => db.exec(readFileSync(new URL(name, folder), 'utf8'));
  files.slice(0, last).forEach(run);
  db.exec(`INSERT INTO users (id, email, created_at) VALUES ('u', 'owner@example.org', 1);
    INSERT INTO trees (id, owner_id, name, gedcom, created_at, updated_at) VALUES ('t', 'u', 'Martin', x'00', 1, 1);
    INSERT INTO tree_shares (tree_id, email, created_at) VALUES ('t', 'both@example.org', 5);
    INSERT INTO node_grants VALUES ('t', 'both@example.org', '@I1@', 6), ('t', 'one@example.org', '@I1@', 8), ('t', 'one@example.org', '@I2@', 7);`);
  run(files[last]);
  assert.deepEqual(db.prepare('SELECT email, role, created_at AS at FROM tree_shares ORDER BY email').all().map(row => ({ ...row })),
    [{ email: 'both@example.org', role: 'reader', at: 5 }, { email: 'one@example.org', role: 'reader', at: 7 }]);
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
  await call(`${path}/shares`, { method: 'POST', cookie: owner, body: { email: 'reader@example.org' } });

  const records = [{ id: '@I1@', index: 1, before: null, after: null }];
  const put = async (revision, entry) => call(`${path}/gedcom?revision=${revision}&people=4`, { method: 'PUT', cookie: owner, form: await treeForm(gedcom, entry, records) });
  assert.equal((await put(1, { action: 'create', subject: 'Hugo' })).status, 200);
  assert.equal((await put(1, { action: 'edit', subject: 'Louise' })).status, 409);
  assert.equal((await put(2, { action: 'pirate', subject: 'Louise' })).status, 400);
  assert.equal((await put(2, { action: 'undo', subject: 'Louise', undoes: 2 })).status, 200);
  const changes = await list(owner);
  assert.deepEqual(changes.map(({ at, ...change }) => change), [
    { revision: 3, author: 'owner@example.org', action: 'undo', subject: 'Louise', undoes: 2 },
    { revision: 2, author: 'owner@example.org', action: 'create', subject: 'Hugo', undoes: null },
  ]);
  const change = await call(`${path}/changes/2`, { cookie: owner });
  assert.deepEqual(JSON.parse(await gunzip(new Uint8Array(await change.arrayBuffer()))), records);
  assert.equal((await call(`${path}/changes`, { cookie: reader })).status, 403);
  assert.equal((await call(`${path}/changes/2`, { cookie: reader })).status, 403);
  assert.equal((await call(`${path}/changes/9`, { cookie: owner })).status, 404);

  // Old changes are forgotten, and deleting the tree erases its history.
  const insert = env.DB.raw.prepare("INSERT INTO tree_changes SELECT tree_id, ?, author, action, subject, undoes, change, created_at FROM tree_changes WHERE revision = 2");
  for (let revision = 4; revision < 209; revision++) insert.run(revision);
  env.DB.raw.exec('UPDATE trees SET revision = 208');
  const stored = () => env.DB.raw.prepare('SELECT count(*) AS total FROM tree_changes').get().total;
  assert.equal((await put(208, { action: 'edit', subject: 'Louise' })).status, 200);
  // The cleaning waits for a tenth revision, but the list never shows more than its limit.
  assert.deepEqual([stored(), (await list(owner)).length], [208, 200]);
  assert.equal((await put(209, { action: 'edit', subject: 'Louise' })).status, 200);
  assert.equal(stored(), 200);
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

  assert.equal((await put(reader)).status, 403);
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
  assert.equal((await call(path, { method: 'DELETE', cookie: reader })).status, 403);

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

const photoName = number => `11111111-1111-4111-8111-${String(number).padStart(12, '0')}.jpg`;
const photo = Uint8Array.of(0xff, 0xd8, 0xff, 0xe0, 1, 2);

test('every stored photo stays counted, even when deleted during its upload', async () => {
  const MEDIA = createBucket();
  const { env, call, login } = setup({ MEDIA });
  const owner = await login('owner@example.org');
  const tree = await (await call('/api/trees?name=X', { method: 'POST', cookie: owner, raw: await gzip(gedcom) })).json();
  const path = `/api/trees/${tree.id}`;
  const upload = number => call(`${path}/files/${photoName(number)}`, { method: 'PUT', cookie: owner, raw: photo });
  const remove = to => call(to, { method: 'DELETE', cookie: owner });
  const counted = () => env.DB.raw.prepare('SELECT count(*) AS total FROM tree_files').get().total;

  // The upload is held inside R2 while the file, then the tree, are deleted.
  const store = MEDIA.put;
  let started, finish;
  const inside = new Promise(resolve => { started = resolve; });
  MEDIA.put = async (key, bytes) => {
    started();
    await new Promise(resolve => { finish = resolve; });
    await store(key, bytes);
  };
  const pending = upload(1);
  await inside;
  assert.equal((await call(`${path}/files/${photoName(1)}`, { cookie: owner })).status, 404);
  assert.equal((await remove(`${path}/files/${photoName(1)}`)).status, 423);
  assert.equal((await remove(path)).status, 423);
  finish();
  assert.equal((await pending).status, 201);
  assert.deepEqual([MEDIA.objects.size, counted()], [1, 1]);

  // An upload cut short frees its place after a few minutes.
  MEDIA.put = store;
  env.DB.raw.exec("UPDATE tree_files SET type = ''");
  assert.equal((await remove(`${path}/files/${photoName(1)}`)).status, 423);
  env.DB.raw.exec('UPDATE tree_files SET created_at = created_at - 600000');
  assert.equal((await remove(`${path}/files/${photoName(1)}`)).status, 204);
  assert.deepEqual([MEDIA.objects.size, counted()], [0, 0]);

  // A file that R2 fails to delete is still counted.
  assert.equal((await upload(2)).status, 201);
  const erase = MEDIA.delete;
  const log = console.error;
  console.error = () => {};
  MEDIA.delete = async () => { throw new Error('R2'); };
  assert.equal((await remove(path)).status, 500);
  console.error = log;
  MEDIA.delete = erase;
  assert.equal(counted(), 1);
  assert.equal((await remove(path)).status, 204);
  assert.deepEqual([MEDIA.objects.size, counted()], [0, 0]);
});

test('previews of pull requests get a small share of the photo storage', async () => {
  const { env, call, login } = setup({ MEDIA: createBucket(), PREVIEW: 'true' });
  const owner = await login('owner@example.org');
  const { id } = await (await call('/api/trees?name=X', { method: 'POST', cookie: owner, raw: await gzip(gedcom) })).json();
  const upload = number => call(`/api/trees/${id}/files/${photoName(number)}`, { method: 'PUT', cookie: owner, raw: photo });
  assert.equal((await upload(1)).status, 201);
  env.DB.raw.exec(`UPDATE tree_files SET size = ${maxPreviewFileBytes}`);
  assert.equal((await upload(2)).status, 507);
});

test('simultaneous uploads do not go past the photo limits', async () => {
  const MEDIA = createBucket();
  const { env, call, login } = setup({ MEDIA });
  const [owner, other] = await Promise.all([login('owner@example.org'), login('other@example.org')]);
  const create = async cookie => (await (await call('/api/trees?name=X', { method: 'POST', cookie, raw: await gzip(gedcom) })).json()).id;
  const [id, otherId] = [await create(owner), await create(other)];
  const upload = (number, tree = id, cookie = owner) => call(`/api/trees/${tree}/files/${photoName(number)}`, { method: 'PUT', cookie, raw: photo });
  const fill = env.DB.raw.prepare("INSERT INTO tree_files VALUES (?, 'plein', 'image/jpeg', ?, 0)");
  fill.run(id, 1_000_000_000 - 3 * photo.length);
  const statuses = (await Promise.all(Array.from({ length: 10 }, (_, number) => upload(number)))).map(response => response.status);
  assert.equal(statuses.filter(status => status === 201).length, 3);
  assert.equal(statuses.filter(status => status === 413).length, 7);
  env.DB.raw.exec(`UPDATE tree_files SET size = 9000000000 WHERE name = 'plein'`);
  assert.equal((await upload(1, otherId, other)).status, 507);
});

test('an account has a limited share of the database', async () => {
  const { env, call, login } = setup();
  const [owner, other] = await Promise.all([login('owner@example.org'), login('other@example.org')]);
  const small = await gzip(gedcom);
  const create = (cookie = owner, options = { raw: small }) => call('/api/trees?name=X', { method: 'POST', cookie, ...options });
  const created = await Promise.all(Array.from({ length: 25 }, () => create()));
  assert.equal(created.filter(response => response.status === 201).length, 20);
  assert.equal(created.filter(response => response.status === 413).length, 5);
  assert.equal((await create(other)).status, 201);

  // Trees can only grow within the share; saving a smaller version always works.
  const trees = (await (await call('/api/trees', { cookie: owner })).json()).owned;
  const heavy = size => { const bytes = new Uint8Array(size); bytes.set(small); return bytes; };
  for (const tree of trees.slice(0, 8)) env.DB.raw.prepare('UPDATE trees SET gedcom = ? WHERE id = ?').run(heavy(1_870_000), tree.id);
  const save = (tree, revision, raw) => call(`/api/trees/${tree.id}/gedcom?revision=${revision}`, { method: 'PUT', cookie: owner, raw });
  const refused = await save(trees[9], 1, heavy(100_000));
  assert.equal(refused.status, 413);
  assert.equal((await save(trees[9], 7, heavy(100_000))).status, 409);
  assert.equal((await save(trees[0], 1, heavy(1_800_000))).status, 200);

  // Past its share of history, the account forgets its oldest changes first, never the latest one.
  const insert = env.DB.raw.prepare("INSERT INTO tree_changes VALUES (?, ?, 'a', 'edit', '', NULL, ?, ?)");
  for (let revision = 100; revision < 106; revision++) insert.run(trees[1].id, revision, heavy(1_800_000), revision);
  // A heavy change is cleaned up at once, whatever its revision.
  const noise = Buffer.from(crypto.getRandomValues(new Uint8Array(30_000))).toString('base64');
  const form = await treeForm(gedcom, { action: 'edit', subject: 'Louise' }, [noise]);
  assert.equal((await call(`/api/trees/${trees[0].id}/gedcom?revision=2`, { method: 'PUT', cookie: owner, form })).status, 200);
  assert.deepEqual(env.DB.raw.prepare('SELECT revision FROM tree_changes ORDER BY created_at').all().map(row => row.revision), [101, 102, 103, 104, 105, 3]);

  // Once the database is nearly full, new trees are refused but existing ones can still be saved.
  const prepare = env.DB.prepare;
  env.DB.prepare = sql => sql === 'SELECT 1' ? { run: async () => ({ meta: { size_after: 400_000_001 } }) } : prepare(sql);
  assert.equal((await create(other)).status, 507);
  assert.equal((await save(trees[0], 3, small)).status, 200);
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

  for (const body of [{}, { images: [] }, { images: ['https://example.org/a.jpg'] }, { images: ['data:image/svg+xml;base64,AAAA'] }, { images: [page, page, page, page, page] }]) {
    assert.equal((await call('/api/acts/text', { method: 'POST', cookie, body })).status, 400);
  }
  assert.equal((await call('/api/acts/facts', { method: 'POST', cookie, body: { text: 'x'.repeat(25_000) } })).status, 400);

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

test('guests never receive what the tree marks as confidential', async () => {
  const MEDIA = createBucket();
  const { call, login } = setup({ MEDIA });
  const [owner, guest] = await Promise.all(['owner', 'guest'].map(name => login(`${name}@example.org`)));
  const photo = digit => `${String(digit).repeat(8)}-1111-4111-8111-111111111111.jpg`;
  const secret = [
    '0 HEAD', '1 GEDC', '2 VERS 5.5.1', '1 CHAR UTF-8',
    '0 @I1@ INDI', '1 NAME Paul /Rivet/', '1 FAMS @F1@', '1 FAMC @F2@', '1 OBJE @O1@', '1 DEAT', '2 CAUS maladie cachée', '2 RESN confidential',
    '0 @I2@ INDI', '1 NAME Rose /Secret/', '1 RESN confidential', '1 FAMS @F1@', '1 OBJE @O2@',
    '0 @I3@ INDI', '1 NAME Ancien /Secret/', '1 RESN CONF', '2 CONC IDENTIAL', '1 FAMS @F2@',
    '0 @I4@ INDI', '1 NAME Mère /Secret/', '1 RESN privacy', '1 FAMS @F2@',
    '0 @F1@ FAM', '1 HUSB @I1@', '1 WIFE @I2@', '1 MARR', '2 PLAC Annecy',
    '0 @F2@ FAM', '1 HUSB @I3@', '1 WIFE @I4@', '1 CHIL @I1@',
    `0 @O1@ OBJE`, `1 FILE medias/${photo(1)}`, '2 FORM jpg', '0 @O2@ OBJE', `1 FILE medias/${photo(2)}`, '2 FORM jpg', '0 TRLR', '',
  ].join('\r\n');
  const tree = await (await call('/api/trees?name=X&people=4', { method: 'POST', cookie: owner, raw: await gzip(secret) })).json();
  const path = `/api/trees/${tree.id}`;
  for (const digit of [1, 2]) await call(`${path}/files/${photo(digit)}`, { method: 'PUT', cookie: owner, raw: Uint8Array.of(0xff, 0xd8, 0xff, 0xe0, digit) });
  await call(`${path}/shares`, { method: 'POST', cookie: owner, body: { email: 'guest@example.org' } });

  const read = async cookie => {
    const response = await call(`${path}/gedcom`, { cookie });
    return { meta: JSON.parse(decodeURIComponent(response.headers.get('X-Tree'))), text: await gunzip(new Uint8Array(await response.arrayBuffer())) };
  };
  const hidden = /Secret|cachée|Annecy|@I2@|@O2@|22222222/;
  const seen = await read(guest);
  assert.match(seen.text, /Paul/);
  assert.doesNotMatch(seen.text, hidden);
  assert.ok(!('people' in seen.meta));
  assert.ok(!('people' in (await (await call('/api/trees', { cookie: guest })).json()).shared[0]));
  assert.equal((await read(owner)).text, secret);
  assert.equal((await call(`${path}/files/${photo(1)}`, { cookie: guest })).status, 200);
  assert.equal((await call(`${path}/files/${photo(2)}`, { cookie: guest })).status, 404);
  assert.equal((await call(`${path}/files/${photo(2)}`, { cookie: owner })).status, 200);
  assert.equal((await call(`${path}/changes`, { cookie: guest })).status, 403);
});

test('a tree whose every profile is confidential stays closed to guests', async () => {
  const { call, login } = setup();
  const [owner, guest] = await Promise.all(['owner', 'guest'].map(name => login(`${name}@example.org`)));
  const only = ['0 HEAD', '0 @I1@ INDI', '1 NAME Rose /Secret/', '1 RESN confidential', '0 TRLR'].join('\n');
  const tree = await (await call('/api/trees?name=X', { method: 'POST', cookie: owner, raw: await gzip(only) })).json();
  await call(`/api/trees/${tree.id}/shares`, { method: 'POST', cookie: owner, body: { email: 'guest@example.org' } });
  assert.equal((await call(`/api/trees/${tree.id}/gedcom`, { cookie: guest })).status, 403);
});

test('the file of deaths is asked for a signed-in account, within a daily limit', async t => {
  const asked = [];
  let answer = () => Response.json({ response: { persons: [{ id: 'x' }] } });
  t.mock.method(globalThis, 'fetch', async url => (asked.push(new URL(url)), answer()));
  const { call, login, env } = setup();
  const body = { lastName: 'Rivet', firstName: 'Paul', birth: [1923, 1927] };
  const ask = (cookie, query = body) => call('/api/deaths', { method: 'POST', cookie, body: query });
  assert.equal((await ask()).status, 401);
  const cookie = await login('lecteur@example.org');
  for (const wrong of [{}, { ...body, lastName: ' ' }, { ...body, birth: null }, { ...body, birth: [1927, 1923] }, { ...body, birth: ['1923', '1927'] }, { ...body, lastName: 'x'.repeat(81) }]) {
    assert.equal((await ask(cookie, wrong)).status, 400);
  }
  assert.equal(asked.length, 0);
  assert.deepEqual(await (await ask(cookie)).json(), { persons: [{ id: 'x' }] });
  assert.equal(asked[0].origin, 'https://deces.matchid.io');
  assert.deepEqual(Object.fromEntries(asked[0].searchParams), { lastName: 'Rivet', firstName: 'Paul', birthDate: '1923-1927', size: '20' });

  t.mock.method(console, 'warn', () => {});
  for (const [reply, status] of [[() => new Response('', { status: 401 }), 429], [() => new Response('panne', { status: 502 }), 424], [() => { throw new TypeError('réseau'); }, 424], [() => new Response('<html>'), 424]]) {
    answer = reply;
    assert.equal((await ask(cookie)).status, status);
  }
  env.DB.raw.exec("UPDATE auth_attempts SET count = 60 WHERE key LIKE 'deaths:%'");
  const before = asked.length;
  assert.equal((await ask(cookie)).status, 429);
  assert.equal(asked.length, before);
});

test('the dashboard opens only for the confirmed address of the administrator', async () => {
  const { env, call, login } = setup();
  const pretender = await login('chef@example.org', { verified: false });
  const other = await login('alice@example.org');
  const open = cookie => call('/api/admin', { cookie });
  const adminOf = async cookie => (await (await call('/api/me', { cookie })).json()).user.admin;
  // Without the secret, nobody is the administrator.
  await env.DB.prepare("UPDATE users SET email_verified_at = 1 WHERE email = 'chef@example.org'").run();
  assert.equal((await open(pretender)).status, 404);
  env.ADMIN_EMAIL = ' Chef@example.org ';
  assert.equal((await open(pretender)).status, 200);
  assert.equal(await adminOf(pretender), true);
  await env.DB.prepare("UPDATE users SET email_verified_at = NULL WHERE email = 'chef@example.org'").run();
  assert.equal((await open(pretender)).status, 404);
  assert.equal(await adminOf(pretender), undefined);
  assert.equal((await open(other)).status, 404);
  assert.equal(await adminOf(other), undefined);
  assert.equal((await open()).status, 401);
});

test('the dashboard counts accounts, trees and changes, without anything from the trees', async () => {
  const { env, call, login } = setup();
  env.ADMIN_EMAIL = 'chef@example.org';
  const cookie = await login('chef@example.org');
  const alice = await login('alice@example.org');
  const form = async (action, subject) => {
    const data = new FormData();
    data.set('gedcom', new Blob([await gzip(gedcom)]));
    data.set('entry', JSON.stringify({ action, subject }));
    data.set('change', new Blob([await gzip('[]')]));
    return data;
  };
  const { id } = await (await call('/api/trees?name=Secret&people=3', { method: 'POST', cookie: alice, raw: await gzip(gedcom) })).json();
  for (const revision of [1, 2]) {
    assert.equal((await call(`/api/trees/${id}/gedcom?revision=${revision}&people=4`, { method: 'PUT', cookie: alice, form: await form('edit', 'Louise Martin') })).status, 200);
  }
  await call(`/api/trees/${id}/shares`, { method: 'POST', cookie: alice, body: { email: 'paul@example.org' } });
  const read = async () => {
    const text = await (await call('/api/admin', { cookie })).text();
    assert.doesNotMatch(text, /Secret|Louise|paul@/);
    return JSON.parse(text);
  };
  const figures = await read();
  const account = figures.accounts.find(({ email }) => email === 'alice@example.org');
  assert.equal(account.trees, 1);
  assert.equal(account.people, 4);
  assert.ok(Date.now() - account.seenAt < 60_000 && Date.now() - account.changedAt < 60_000);
  assert.equal(figures.accounts.find(({ email }) => email === 'chef@example.org').changedAt, null);
  const edits = ({ activity }) => activity.filter(({ author, action }) => author === 'alice@example.org' && action === 'edit').reduce((sum, { changes }) => sum + changes, 0);
  assert.equal(edits(figures), 2);
  assert.deepEqual(figures.shares, { reader: 1 });
  assert.ok(figures.storage.database > 0);
  // The history goes with its tree; the count stays.
  assert.equal((await call(`/api/trees/${id}`, { method: 'DELETE', cookie: alice })).status, 204);
  assert.equal(edits(await read()), 2);
});

test('the quotas of Cloudflare are read for the administrator only, and Rameau is told apart', async t => {
  const asked = [];
  const accounts = [{
    workers: [{ dimensions: { scriptName: 'rameau' }, sum: { requests: 180 } }, { dimensions: { scriptName: 'autre' }, sum: { requests: 2700 } }],
    database: [{ dimensions: { databaseId: '0d475d1a-7710-4d36-a95c-7c9c4c94cbb8' }, sum: { rowsRead: 900, rowsWritten: 30 } }, { dimensions: { databaseId: 'autre' }, sum: { rowsRead: 100, rowsWritten: 0 } }],
    ai: [],
    files: [{ dimensions: { bucketName: 'rameau-medias' }, max: { payloadSize: 1000, metadataSize: 5 } }],
    operations: [['PutObject', 12], ['GetObject', 6], ['HeadBucket', 4], ['DeleteObjects', 50]].map(([actionType, requests]) => ({ dimensions: { actionType, bucketName: 'rameau-medias' }, sum: { requests } })),
  }];
  let answer = () => Response.json({ data: { viewer: { accounts } }, errors: null });
  t.mock.method(globalThis, 'fetch', async (url, init) => (asked.push({ url, init }), answer()));
  const { env, call, login } = setup({ ADMIN_EMAIL: 'chef@example.org', CLOUDFLARE_ACCOUNT_ID: 'compte' });
  const cookie = await login('chef@example.org');
  const open = async () => (await call('/api/admin/quotas', { cookie })).json();
  assert.equal((await call('/api/admin/quotas', { cookie: await login('alice@example.org') })).status, 404);
  assert.deepEqual(await open(), { missing: true });
  assert.equal(asked.length, 0);

  env.CLOUDFLARE_STATS_TOKEN = 'jeton';
  const { quotas, resetsAt } = await open();
  assert.equal(asked[0].init.headers.Authorization, 'Bearer jeton');
  assert.ok(resetsAt > Date.now() && resetsAt % 86_400_000 === 0);
  assert.deepEqual(Object.fromEntries(quotas.map(({ name, used, rameau }) => [name, [used, rameau]])), {
    requests: [2880, 180], rowsRead: [1000, 900], rowsWritten: [30, 30], neurons: [0, null], fileBytes: [1005, 1005], fileWrites: [12, 12], fileReads: [10, 10],
  });

  const warn = t.mock.method(console, 'warn', () => {});
  const error = t.mock.method(console, 'error', () => {});
  for (const reply of [() => Response.json({ data: null, errors: [{ message: 'not authorized' }] }), () => new Response('<html>', { status: 502 }), () => { throw new TypeError('réseau'); }]) {
    answer = reply;
    assert.deepEqual(await open(), { failed: true });
  }
  assert.equal(warn.mock.callCount(), 3);
  assert.equal(error.mock.callCount(), 0);
});

test('the dashboard tells the last visit to within an hour, even without a change', async () => {
  const { env, call, login } = setup({ ADMIN_EMAIL: 'chef@example.org' });
  const cookie = await login('chef@example.org');
  const alice = await login('alice@example.org');
  const hour = 60 * 60 * 1000;
  const seen = async () => (await (await call('/api/admin', { cookie })).json()).accounts.find(({ email }) => email === 'alice@example.org').seenAt;
  await env.DB.prepare("UPDATE users SET created_at = 1 WHERE email = 'alice@example.org'").run();
  const visitedAgo = async time => {
    await env.DB.prepare("UPDATE sessions SET expires_at = ? WHERE user_id = (SELECT id FROM users WHERE email = 'alice@example.org')").bind(Date.now() - time + 30 * 24 * hour).run();
    return call('/api/me', { cookie: alice });
  };
  assert.equal((await visitedAgo(2 * hour)).headers.has('Set-Cookie'), true);
  assert.ok(Date.now() - await seen() < 60_000);
  // Not written again at each request.
  assert.equal((await visitedAgo(hour / 2)).headers.has('Set-Cookie'), false);
  assert.ok(Math.abs(Date.now() - hour / 2 - await seen()) < 60_000);
});
