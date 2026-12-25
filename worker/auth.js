// Comptes de Rameau : email et mot de passe, double authentification par application (TOTP),
// codes de secours et passkeys. Une session dure un mois et se prolonge tant qu'on revient.
// Cloudflare Access ne sert plus qu'à prouver une adresse email par un code reçu par email :
// mot de passe oublié, confirmation de l'adresse, et reprise des comptes créés avant les mots de passe.
import {
  generateAuthenticationOptions, generateRegistrationOptions, verifyAuthenticationResponse, verifyRegistrationResponse,
} from '@simplewebauthn/server';
import { accessEmail } from './access.js';
import { HttpError, cookieValue, json, normalizeEmail, readJson, safeReturn } from './http.js';

const sessionCookie = 'rameau_session';
const mfaCookie = 'rameau_mfa';
const day = 24 * 60 * 60 * 1000;
export const sessionLifetime = 30 * day;
// Le tableau de bord en tire la dernière visite : elle est connue à ce délai près.
const sessionRenewal = 60 * 60 * 1000;
const challengeLifetime = 5 * 60 * 1000;
// Après un code reçu par email, on peut choisir un nouveau mot de passe sans l'ancien pendant ce délai.
const resetWindow = 30 * 60 * 1000;
// Le navigateur étire déjà le mot de passe (600 000 tours de PBKDF2) : le serveur ajoute un sel
// propre au compte sans dépasser le temps de calcul de l'offre gratuite de Workers.
const serverIterations = 10_000;
const maxLoginFailures = 10;
const maxNetworkFailures = 50;
const failureWindow = 15 * 60 * 1000;
const maxSignupsPerNetwork = 10;
// Chaque demande de connexion par passkey écrit dans la base, sans compte : sans limite, un robot épuiserait le quota du jour.
const maxPasskeyRequests = 60;
const maxMfaAttempts = 5;
// Un code à six chiffres finit par se deviner : sans limite par jour, un quart d'heure d'attente ne suffit pas.
const maxDailyMfaAttempts = 20;
const maxPasskeys = 20;
const recoveryCodeCount = 10;
const totpStep = 30;

const encoder = new TextEncoder();
const requestState = new WeakMap();

// --- Petits outils ------------------------------------------------------------

const hex = bytes => [...new Uint8Array(bytes)].map(byte => byte.toString(16).padStart(2, '0')).join('');
const fromHex = text => Uint8Array.from(text.match(/../g) ?? [], pair => parseInt(pair, 16));
const randomBytes = length => crypto.getRandomValues(new Uint8Array(length));
const base64Url = bytes => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const sha256 = async text => hex(await crypto.subtle.digest('SHA-256', encoder.encode(text)));

function sameBytes(a, b) {
  if (a.length !== b.length) return false;
  let difference = 0;
  for (let index = 0; index < a.length; index += 1) difference |= a[index] ^ b[index];
  return difference === 0;
}

/** Une connexion IPv6 dispose de milliards d'adresses : on compte par réseau (/64), pas par adresse. */
export function network(request) {
  const address = request.headers.get('CF-Connecting-IP') ?? 'local';
  if (!address.includes(':')) return address;
  const [start, end] = address.toLowerCase().split('::');
  const groups = start ? start.split(':') : [];
  if (end !== undefined) {
    const last = end ? end.split(':') : [];
    while (groups.length + last.length < 8) groups.push('0');
    groups.push(...last);
  }
  return `${groups.slice(0, 4).map(group => group.replace(/^0+(?=.)/, '')).join(':')}::/64`;
}

// --- Mots de passe ------------------------------------------------------------

/** The browser sends the password already stretched: 32 bytes in hexadecimal. */
function passwordKey(value) {
  const text = String(value ?? '');
  if (!/^[0-9a-f]{64}$/.test(text)) throw new HttpError(400, 'Mot de passe illisible. Recharge la page et réessaie.');
  return text;
}

async function pbkdf2(secret, salt, iterations) {
  const key = await crypto.subtle.importKey('raw', encoder.encode(secret), 'PBKDF2', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations }, key, 256));
}

export async function hashPassword(key) {
  const salt = randomBytes(16);
  return `pbkdf2-sha256$${serverIterations}$${hex(salt)}$${hex(await pbkdf2(key, salt, serverIterations))}`;
}

export async function checkPassword(key, stored) {
  const [scheme, iterations, salt, expected] = String(stored ?? '').split('$');
  if (scheme !== 'pbkdf2-sha256') return false;
  return sameBytes(await pbkdf2(key, fromHex(salt), Number(iterations)), fromHex(expected));
}

// --- Freins -------------------------------------------------------------------

/**
 * Compte un essai avant de le vérifier, en une seule écriture : des essais simultanés ne dépassent pas la limite.
 * Renvoie false si elle est atteinte. Un essai réussi est rendu (giveBack).
 */
export async function takeAttempt(env, key, windowMs, max) {
  const now = Date.now();
  const { meta } = await env.DB.prepare(`INSERT INTO auth_attempts (key, count, window_start) VALUES (?1, 1, ?2)
    ON CONFLICT (key) DO UPDATE SET
      count = CASE WHEN window_start > ?3 THEN count + 1 ELSE 1 END,
      window_start = CASE WHEN window_start > ?3 THEN window_start ELSE ?2 END
    WHERE window_start <= ?3 OR count < ?4`)
    .bind(key, now, now - windowMs, max).run();
  return meta.changes === 1;
}

const giveBack = (env, ...keys) => env.DB.batch(keys.map(key =>
  env.DB.prepare('UPDATE auth_attempts SET count = count - 1 WHERE key = ? AND count > 0').bind(key)));

/** Oublie les compteurs terminés (le plus long dure un jour) : lancé avec les sauvegardes. */
export const forgetAttempts = (env, now) => env.DB.prepare('DELETE FROM auth_attempts WHERE window_start < ?').bind(now - 2 * day).run();

const tooManyAttempts = () => new HttpError(429, 'Trop d’essais. Attends un quart d’heure, ou reçois un code par email.');
const tooManyCodes = () => new HttpError(429, 'Trop de codes refusés. Attends un quart d’heure (un jour si cela continue), ou connecte-toi avec une passkey.');

// --- Sessions -----------------------------------------------------------------

function cookie(name, value, maxAge, path = '/api') {
  return `${name}=${value}; Path=${path}; Max-Age=${maxAge}; HttpOnly; Secure; SameSite=Lax`;
}

async function openSession(env, userId, method) {
  const token = base64Url(randomBytes(32));
  const now = Date.now();
  await env.DB.prepare('INSERT INTO sessions (token_hash, user_id, created_at, expires_at, method) VALUES (?, ?, ?, ?, ?)')
    .bind(await sha256(token), userId, now, now + sessionLifetime, method).run();
  // Ménage des sessions expirées de ce compte.
  await env.DB.prepare('DELETE FROM sessions WHERE user_id = ? AND expires_at < ?').bind(userId, now).run();
  return cookie(sessionCookie, token, sessionLifetime / 1000);
}

const userColumns = `u.id, u.email, u.password_hash AS passwordHash, u.email_verified_at AS verifiedAt,
  u.totp_secret AS totpSecret, u.totp_enabled_at AS totpEnabledAt, u.totp_last_step AS totpLastStep`;

async function findUser(env, email) {
  return env.DB.prepare(`SELECT ${userColumns} FROM users u WHERE u.email = ?`).bind(email).first();
}

/** The signed-in account, or null. Renews the session cookie once an hour at most. */
export async function currentUser(request, env) {
  if (requestState.has(request)) return requestState.get(request).user;
  const state = { user: null, cookies: [] };
  requestState.set(request, state);
  const token = cookieValue(request, sessionCookie);
  if (!token || token.length > 100) return null;
  const tokenHash = await sha256(token);
  const row = await env.DB.prepare(`SELECT ${userColumns}, s.expires_at AS expiresAt, s.created_at AS sessionStart, s.method
    FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ?`).bind(tokenHash).first();
  const now = Date.now();
  if (!row || row.expiresAt < now) return null;
  if (row.expiresAt - now < sessionLifetime - sessionRenewal) {
    await env.DB.prepare('UPDATE sessions SET expires_at = ? WHERE token_hash = ?').bind(now + sessionLifetime, tokenHash).run();
    state.cookies.push(cookie(sessionCookie, token, sessionLifetime / 1000));
  }
  const { expiresAt, ...user } = row;
  state.user = { ...user, tokenHash, verified: Boolean(user.verifiedAt) };
  return state.user;
}

export async function requireUser(request, env) {
  const user = await currentUser(request, env);
  if (!user) throw new HttpError(401, 'Connecte-toi pour continuer.');
  return user;
}

/** Adds the renewed session cookie, if any, to the response. */
export function withSession(request, response) {
  const cookies = requestState.get(request)?.cookies ?? [];
  if (!cookies.length) return response;
  const headers = new Headers(response.headers);
  for (const value of cookies) headers.append('Set-Cookie', value);
  return new Response(response.body, { status: response.status, headers });
}

function signedIn(user, cookies, extra = {}) {
  const response = json({ user: { email: user.email }, ...extra });
  for (const value of [cookies].flat()) response.headers.append('Set-Cookie', value);
  return response;
}

// --- Double authentification (TOTP, RFC 6238) ---------------------------------

const base32Alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

export function base32(bytes) {
  let bits = '';
  for (const byte of bytes) bits += byte.toString(2).padStart(8, '0');
  return bits.match(/.{1,5}/g).map(chunk => base32Alphabet[parseInt(chunk.padEnd(5, '0'), 2)]).join('');
}

function fromBase32(text) {
  const bits = [...text.toUpperCase()].map(char => base32Alphabet.indexOf(char).toString(2).padStart(5, '0')).join('');
  return Uint8Array.from(bits.match(/.{8}/g) ?? [], chunk => parseInt(chunk, 2));
}

export async function totpCode(secret, step) {
  const counter = new Uint8Array(8);
  new DataView(counter.buffer).setBigUint64(0, BigInt(step));
  const key = await crypto.subtle.importKey('raw', fromBase32(secret), { name: 'HMAC', hash: 'SHA-1' }, false, ['sign']);
  const mac = new Uint8Array(await crypto.subtle.sign('HMAC', key, counter));
  const offset = mac[19] & 15;
  const value = ((mac[offset] & 127) << 24) | (mac[offset + 1] << 16) | (mac[offset + 2] << 8) | mac[offset + 3];
  return String(value % 1_000_000).padStart(6, '0');
}

/** Time step matched by the code (one step of clock drift allowed), or null. */
async function matchTotp(secret, code, lastStep = 0) {
  const clean = String(code ?? '').replace(/\s/g, '');
  if (!/^\d{6}$/.test(clean)) return null;
  const now = Math.floor(Date.now() / 1000 / totpStep);
  for (const step of [now, now - 1, now + 1]) {
    if (step > (lastStep ?? 0) && sameBytes(encoder.encode(await totpCode(secret, step)), encoder.encode(clean))) return step;
  }
  return null;
}

const recoveryAlphabet = 'abcdefghjkmnpqrstuvwxyz23456789';
const normalizeRecovery = code => String(code ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');

async function newRecoveryCodes(env, userId) {
  const codes = Array.from({ length: recoveryCodeCount }, () => {
    const chars = [...randomBytes(8)].map(byte => recoveryAlphabet[byte % recoveryAlphabet.length]).join('');
    return `${chars.slice(0, 4)}-${chars.slice(4)}`;
  });
  await env.DB.batch([
    env.DB.prepare('DELETE FROM recovery_codes WHERE user_id = ?').bind(userId),
    ...await Promise.all(codes.map(async code => env.DB.prepare('INSERT INTO recovery_codes (user_id, code_hash) VALUES (?, ?)')
      .bind(userId, await sha256(normalizeRecovery(code))))),
  ]);
  return codes;
}

/** Checks an app code or a recovery code (used once). */
async function checkSecondFactor(env, user, code) {
  const step = await matchTotp(user.totpSecret, code, user.totpLastStep);
  if (step) {
    const { meta } = await env.DB.prepare('UPDATE users SET totp_last_step = ?1 WHERE id = ?2 AND coalesce(totp_last_step, 0) < ?1')
      .bind(step, user.id).run();
    return meta.changes === 1;
  }
  const recovery = normalizeRecovery(code);
  if (recovery.length !== 8) return false;
  const { meta } = await env.DB.prepare('DELETE FROM recovery_codes WHERE user_id = ? AND code_hash = ?')
    .bind(user.id, await sha256(recovery)).run();
  return meta.changes === 1;
}

/** Same check, within the limits of the account: starting the sign-in again gives no more tries. */
async function trySecondFactor(env, user, code) {
  const [short, daily] = [`mfa:${user.id}`, `mfa-day:${user.id}`];
  if (!await takeAttempt(env, short, failureWindow, maxMfaAttempts) || !await takeAttempt(env, daily, day, maxDailyMfaAttempts)) throw tooManyCodes();
  if (!await checkSecondFactor(env, user, code)) return false;
  await giveBack(env, short, daily);
  return true;
}

// --- Étapes en attente --------------------------------------------------------

async function newChallenge(env, kind, userId = null, challenge = '') {
  const id = base64Url(randomBytes(24));
  const now = Date.now();
  await env.DB.batch([
    // Les plus anciennes d'abord, quelques-unes à la fois : relire toute la table à chaque demande épuiserait le quota de D1.
    env.DB.prepare('DELETE FROM auth_challenges WHERE rowid IN (SELECT rowid FROM auth_challenges ORDER BY rowid LIMIT 20) AND expires_at < ?').bind(now),
    env.DB.prepare('INSERT INTO auth_challenges (id, kind, user_id, challenge, expires_at) VALUES (?, ?, ?, ?, ?)')
      .bind(id, kind, userId, challenge, now + challengeLifetime),
  ]);
  return id;
}

async function readChallenge(env, id, kind) {
  const row = await env.DB.prepare('SELECT id, user_id AS userId, challenge, attempts, expires_at AS expiresAt FROM auth_challenges WHERE id = ? AND kind = ?')
    .bind(String(id ?? ''), kind).first();
  return row && row.expiresAt > Date.now() ? row : null;
}

const dropChallenge = (env, id) => env.DB.prepare('DELETE FROM auth_challenges WHERE id = ?').bind(id).run();

// --- Inscription et connexion -------------------------------------------------

async function signup(request, env) {
  const body = await readJson(request);
  const email = normalizeEmail(body.email);
  const key = passwordKey(body.password);
  const place = `signup:${network(request)}`;
  // Compté même si l'adresse est prise : sinon on pourrait tester sans fin qui a un compte.
  if (!await takeAttempt(env, place, 60 * 60 * 1000, maxSignupsPerNetwork)) throw tooManyAttempts();
  const existing = await findUser(env, email);
  if (existing?.passwordHash) throw new HttpError(409, 'Un compte existe déjà avec cette adresse. Connecte-toi.', { reason: 'exists' });
  if (existing) {
    throw new HttpError(409, 'Ce compte existe déjà, sans mot de passe. Reçois un code par email pour en choisir un.', { reason: 'claim' });
  }
  const id = crypto.randomUUID();
  await env.DB.prepare('INSERT INTO users (id, email, created_at, password_hash) VALUES (?, ?, ?, ?)')
    .bind(id, email, Date.now(), await hashPassword(key)).run();
  return signedIn({ email }, await openSession(env, id, 'password'));
}

async function login(request, env) {
  const body = await readJson(request);
  const email = normalizeEmail(body.email);
  const key = passwordKey(body.password);
  const place = `net:${network(request)}`;
  const account = `email:${email}`;
  if (!await takeAttempt(env, place, failureWindow, maxNetworkFailures) || !await takeAttempt(env, account, failureWindow, maxLoginFailures)) {
    throw tooManyAttempts();
  }
  const user = await findUser(env, email);
  if (!user?.passwordHash || !await checkPassword(key, user.passwordHash)) {
    if (user && !user.passwordHash) {
      throw new HttpError(401, 'Ce compte n’a pas encore de mot de passe. Reçois un code par email pour en choisir un.', { reason: 'claim' });
    }
    throw new HttpError(401, 'Adresse email ou mot de passe incorrect.');
  }
  await giveBack(env, place, account);
  if (user.totpEnabledAt) {
    const token = await newChallenge(env, 'mfa', user.id, 'password');
    return json({ mfa: token });
  }
  return signedIn(user, await openSession(env, user.id, 'password'));
}

async function secondFactor(request, env) {
  const body = await readJson(request);
  const token = body.token || cookieValue(request, mfaCookie);
  const pending = await readChallenge(env, token, 'mfa');
  if (!pending) throw new HttpError(401, 'Cette étape a expiré. Recommence la connexion.', { reason: 'expired' });
  if (pending.attempts >= maxMfaAttempts) {
    await dropChallenge(env, pending.id);
    throw new HttpError(429, 'Trop d’essais. Recommence la connexion.', { reason: 'expired' });
  }
  const user = await env.DB.prepare(`SELECT ${userColumns} FROM users u WHERE u.id = ?`).bind(pending.userId).first();
  if (!user || !await trySecondFactor(env, user, body.code)) {
    await env.DB.prepare('UPDATE auth_challenges SET attempts = attempts + 1 WHERE id = ?').bind(pending.id).run();
    throw new HttpError(401, 'Ce code ne correspond pas. Vérifie l’heure de ton téléphone, ou utilise un code de secours.');
  }
  await dropChallenge(env, pending.id);
  return signedIn(user, [await openSession(env, user.id, pending.challenge), cookie(mfaCookie, '', 0)]);
}

async function logout(request, env) {
  const token = cookieValue(request, sessionCookie);
  if (token) await env.DB.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(await sha256(token)).run();
  return json({ ok: true }, 200, { 'Set-Cookie': cookie(sessionCookie, '', 0) });
}

// --- Code reçu par email (Cloudflare Access) ----------------------------------

function backTo(url, step) {
  const target = new URL(safeReturn(url.searchParams.get('retour')), url.origin);
  if (step) target.searchParams.set('compte', step);
  return target.href;
}

const redirect = (location, cookies = []) => {
  const response = new Response(null, { status: 302, headers: { Location: location } });
  for (const value of cookies) response.headers.append('Set-Cookie', value);
  return response;
};

/**
 * Access a déjà vérifié le code reçu par email. On confirme l'adresse du compte connecté,
 * ou on ouvre une session sur ce compte (en le créant au besoin) : c'est aussi le « mot de passe oublié ».
 */
async function emailProof(request, env, url) {
  const email = await accessEmail(request, env);
  if (!email) throw new HttpError(401, 'Code email non vérifié.');
  const now = Date.now();
  const signed = await currentUser(request, env);
  if (signed) {
    if (signed.email !== email) return redirect(backTo(url, 'autre-adresse'));
    if (!signed.verified) await env.DB.prepare('UPDATE users SET email_verified_at = ? WHERE id = ?').bind(now, signed.id).run();
    return redirect(backTo(url, 'adresse-confirmee'));
  }
  let user = await findUser(env, email);
  if (!user) {
    const id = crypto.randomUUID();
    await env.DB.prepare('INSERT INTO users (id, email, created_at, email_verified_at) VALUES (?, ?, ?, ?)').bind(id, email, now, now).run();
    user = await findUser(env, email);
  } else if (!user.verified && !user.verifiedAt) {
    // Le compte avait été créé avec cette adresse sans la prouver : celui qui la prouve en devient
    // le seul propriétaire. Ses mots de passe, passkeys et sessions précédents ne valent plus rien.
    await env.DB.batch([
      env.DB.prepare('UPDATE users SET email_verified_at = ?, password_hash = NULL, totp_secret = NULL, totp_enabled_at = NULL WHERE id = ?').bind(now, user.id),
      env.DB.prepare('DELETE FROM sessions WHERE user_id = ?').bind(user.id),
      env.DB.prepare('DELETE FROM passkeys WHERE user_id = ?').bind(user.id),
      env.DB.prepare('DELETE FROM recovery_codes WHERE user_id = ?').bind(user.id),
    ]);
    user = await findUser(env, email);
  }
  if (user.totpEnabledAt) {
    // La double authentification reste demandée, même avec le code email.
    const token = await newChallenge(env, 'mfa', user.id, 'email');
    return redirect(backTo(url, 'code'), [cookie(mfaCookie, token, challengeLifetime / 1000)]);
  }
  const step = user.passwordHash ? 'nouveau-mot-de-passe' : 'mot-de-passe';
  return redirect(backTo(url, step), [await openSession(env, user.id, 'email')]);
}

// --- Passkeys -----------------------------------------------------------------

const relyingParty = url => ({ rpID: url.hostname, origin: url.origin });

async function passkeyLoginOptions(request, env, url) {
  if (!await takeAttempt(env, `passkey:${network(request)}`, failureWindow, maxPasskeyRequests)) throw tooManyAttempts();
  const options = await generateAuthenticationOptions({ rpID: relyingParty(url).rpID, userVerification: 'preferred' });
  const id = await newChallenge(env, 'passkey-login', null, options.challenge);
  return json({ id, options });
}

async function passkeyLogin(request, env, url) {
  const body = await readJson(request);
  const pending = await readChallenge(env, body.id, 'passkey-login');
  if (!pending) throw new HttpError(401, 'Cette étape a expiré. Réessaie.');
  await dropChallenge(env, pending.id);
  const credentialId = String(body.response?.id ?? '');
  const stored = await env.DB.prepare('SELECT id, user_id AS userId, public_key AS publicKey, counter, transports FROM passkeys WHERE id = ?')
    .bind(credentialId).first();
  const refused = new HttpError(401, 'Cette passkey n’est pas reconnue. Elle a peut-être été retirée de ton compte.');
  if (!stored) throw refused;
  const { rpID, origin } = relyingParty(url);
  let result;
  try {
    result = await verifyAuthenticationResponse({
      response: body.response, expectedChallenge: pending.challenge, expectedOrigin: origin, expectedRPID: rpID,
      requireUserVerification: false,
      credential: { id: stored.id, publicKey: new Uint8Array(stored.publicKey), counter: stored.counter, transports: JSON.parse(stored.transports) },
    });
  } catch {
    throw refused;
  }
  if (!result.verified) throw refused;
  await env.DB.prepare('UPDATE passkeys SET counter = ?, used_at = ? WHERE id = ?').bind(result.authenticationInfo.newCounter, Date.now(), stored.id).run();
  const user = await env.DB.prepare('SELECT id, email FROM users WHERE id = ?').bind(stored.userId).first();
  return signedIn(user, await openSession(env, user.id, 'passkey'));
}

async function passkeyRegistrationOptions(env, url, user) {
  const existing = await env.DB.prepare('SELECT id, transports FROM passkeys WHERE user_id = ?').bind(user.id).all();
  if (existing.results.length >= maxPasskeys) throw new HttpError(400, `${maxPasskeys} passkeys au plus par compte.`);
  const options = await generateRegistrationOptions({
    rpName: 'Rameau', rpID: relyingParty(url).rpID, userName: user.email, userID: encoder.encode(user.id),
    attestationType: 'none',
    excludeCredentials: existing.results.map(row => ({ id: row.id, transports: JSON.parse(row.transports) })),
    authenticatorSelection: { residentKey: 'required', userVerification: 'preferred' },
  });
  const id = await newChallenge(env, 'passkey-add', user.id, options.challenge);
  return json({ id, options });
}

function deviceName(request) {
  const agent = request.headers.get('User-Agent') ?? '';
  const system = [['iPhone', 'iPhone'], ['iPad', 'iPad'], ['Android', 'Android'], ['Mac OS X', 'Mac'], ['Windows', 'Windows'], ['Linux', 'Linux']]
    .find(([needle]) => agent.includes(needle))?.[1];
  return system ? `Passkey ${system}` : 'Passkey';
}

async function addPasskey(request, env, url, user) {
  const body = await readJson(request);
  const pending = await readChallenge(env, body.id, 'passkey-add');
  if (!pending || pending.userId !== user.id) throw new HttpError(400, 'Cette étape a expiré. Réessaie.');
  await dropChallenge(env, pending.id);
  const { rpID, origin } = relyingParty(url);
  let result;
  try {
    result = await verifyRegistrationResponse({
      response: body.response, expectedChallenge: pending.challenge, expectedOrigin: origin, expectedRPID: rpID, requireUserVerification: false,
    });
  } catch {
    throw new HttpError(400, 'La passkey n’a pas pu être enregistrée. Réessaie.');
  }
  if (!result.verified) throw new HttpError(400, 'La passkey n’a pas pu être enregistrée. Réessaie.');
  const { credential } = result.registrationInfo;
  const name = String(body.name ?? '').trim().slice(0, 60) || deviceName(request);
  await env.DB.prepare('INSERT INTO passkeys (id, user_id, public_key, counter, transports, name, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .bind(credential.id, user.id, credential.publicKey, credential.counter, JSON.stringify(credential.transports ?? []), name, Date.now()).run();
  return security(env, user);
}

// --- Sécurité du compte -------------------------------------------------------

async function security(env, user) {
  const [fresh, passkeys, recovery, sessions] = await Promise.all([
    env.DB.prepare(`SELECT ${userColumns} FROM users u WHERE u.id = ?`).bind(user.id).first(),
    env.DB.prepare('SELECT id, name, created_at AS createdAt, used_at AS usedAt FROM passkeys WHERE user_id = ? ORDER BY created_at').bind(user.id).all(),
    env.DB.prepare('SELECT count(*) AS left FROM recovery_codes WHERE user_id = ?').bind(user.id).first(),
    env.DB.prepare('SELECT count(*) AS open FROM sessions WHERE user_id = ? AND expires_at > ?').bind(user.id, Date.now()).first(),
  ]);
  return json({
    email: fresh.email,
    verified: Boolean(fresh.verifiedAt),
    password: Boolean(fresh.passwordHash),
    // Sans l'ancien mot de passe juste après un code reçu par email, ou s'il n'y en a pas encore.
    resetAllowed: !fresh.passwordHash || (user.method === 'email' && Date.now() - user.sessionStart < resetWindow),
    totp: Boolean(fresh.totpEnabledAt),
    recoveryLeft: fresh.totpEnabledAt ? recovery.left : 0,
    passkeys: passkeys.results,
    otherSessions: Math.max(0, sessions.open - 1),
  });
}

async function changePassword(request, env, user) {
  const body = await readJson(request);
  const key = passwordKey(body.password);
  const fresh = await env.DB.prepare('SELECT password_hash AS passwordHash FROM users WHERE id = ?').bind(user.id).first();
  const reset = !fresh.passwordHash || (user.method === 'email' && Date.now() - user.sessionStart < resetWindow);
  if (!reset) {
    if (body.current === undefined) throw new HttpError(400, 'Indique ton mot de passe actuel.');
    const current = passwordKey(body.current);
    const attempt = `password:${user.id}`;
    if (!await takeAttempt(env, attempt, failureWindow, maxLoginFailures)) throw tooManyAttempts();
    if (!await checkPassword(current, fresh.passwordHash)) throw new HttpError(400, 'Le mot de passe actuel est incorrect.');
    await giveBack(env, attempt);
  }
  // Les autres appareils sont déconnectés : utile si le mot de passe avait fuité.
  await env.DB.batch([
    env.DB.prepare('UPDATE users SET password_hash = ? WHERE id = ?').bind(await hashPassword(key), user.id),
    env.DB.prepare('DELETE FROM sessions WHERE user_id = ? AND token_hash <> ?').bind(user.id, user.tokenHash),
    env.DB.prepare("UPDATE sessions SET method = 'password' WHERE token_hash = ?").bind(user.tokenHash),
  ]);
  return security(env, { ...user, method: 'password' });
}

async function startTotp(env, user) {
  if (user.totpEnabledAt) throw new HttpError(400, 'La double authentification est déjà activée.');
  const secret = base32(randomBytes(20));
  await env.DB.prepare('UPDATE users SET totp_secret = ? WHERE id = ?').bind(secret, user.id).run();
  const label = encodeURIComponent(`Rameau:${user.email}`);
  return json({ secret, uri: `otpauth://totp/${label}?secret=${secret}&issuer=Rameau&algorithm=SHA1&digits=6&period=${totpStep}` });
}

async function enableTotp(request, env, user) {
  const { code } = await readJson(request);
  const fresh = await env.DB.prepare(`SELECT ${userColumns} FROM users u WHERE u.id = ?`).bind(user.id).first();
  if (fresh.totpEnabledAt) throw new HttpError(400, 'La double authentification est déjà activée.');
  if (!fresh.totpSecret) throw new HttpError(400, 'Recommence l’activation.');
  const step = await matchTotp(fresh.totpSecret, code);
  if (!step) throw new HttpError(400, 'Ce code ne correspond pas. Vérifie que l’heure de ton téléphone est juste.');
  await env.DB.prepare('UPDATE users SET totp_enabled_at = ?, totp_last_step = ? WHERE id = ?').bind(Date.now(), step, user.id).run();
  return json({ codes: await newRecoveryCodes(env, user.id) });
}

async function requireSecondFactor(request, env, user) {
  const { code } = await readJson(request);
  const fresh = await env.DB.prepare(`SELECT ${userColumns} FROM users u WHERE u.id = ?`).bind(user.id).first();
  if (!fresh.totpEnabledAt) throw new HttpError(400, 'La double authentification n’est pas activée.');
  if (!await trySecondFactor(env, fresh, code)) throw new HttpError(400, 'Ce code ne correspond pas.');
}

async function disableTotp(request, env, user) {
  await requireSecondFactor(request, env, user);
  await env.DB.batch([
    env.DB.prepare('UPDATE users SET totp_secret = NULL, totp_enabled_at = NULL, totp_last_step = NULL WHERE id = ?').bind(user.id),
    env.DB.prepare('DELETE FROM recovery_codes WHERE user_id = ?').bind(user.id),
  ]);
  return security(env, user);
}

async function renewRecoveryCodes(request, env, user) {
  await requireSecondFactor(request, env, user);
  return json({ codes: await newRecoveryCodes(env, user.id) });
}

async function removePasskey(env, user, id) {
  await env.DB.prepare('DELETE FROM passkeys WHERE id = ? AND user_id = ?').bind(id, user.id).run();
  return security(env, user);
}

async function signOutElsewhere(env, user) {
  await env.DB.prepare('DELETE FROM sessions WHERE user_id = ? AND token_hash <> ?').bind(user.id, user.tokenHash).run();
  return security(env, user);
}

// --- Routage ------------------------------------------------------------------

/** Handles /api/auth/* and /api/account/*; returns null for other paths. */
export async function authRoute(request, env, url) {
  const { pathname } = url;
  const method = request.method;
  if (pathname.startsWith('/api/auth/')) {
    const action = pathname.slice('/api/auth/'.length);
    if (action === 'email' && method === 'GET') return emailProof(request, env, url);
    // Old sign-in links, and pages without JavaScript: Rameau opens its sign-in window.
    if (action === 'login' && method === 'GET') return redirect(backTo(url, 'connexion'));
    if (method !== 'POST') return null;
    if (action === 'signup') return signup(request, env);
    if (action === 'login') return login(request, env);
    if (action === 'code') return secondFactor(request, env);
    if (action === 'logout') return logout(request, env);
    if (action === 'passkey/options') return passkeyLoginOptions(request, env, url);
    if (action === 'passkey') return passkeyLogin(request, env, url);
    return null;
  }
  if (!pathname.startsWith('/api/account/')) return null;
  const user = await requireUser(request, env);
  const action = pathname.slice('/api/account/'.length);
  if (action === 'security' && method === 'GET') return security(env, user);
  if (method === 'POST') {
    if (action === 'password') return changePassword(request, env, user);
    if (action === 'totp/setup') return startTotp(env, user);
    if (action === 'totp/enable') return enableTotp(request, env, user);
    if (action === 'totp/disable') return disableTotp(request, env, user);
    if (action === 'recovery') return renewRecoveryCodes(request, env, user);
    if (action === 'passkeys/options') return passkeyRegistrationOptions(env, url, user);
    if (action === 'passkeys') return addPasskey(request, env, url, user);
    if (action === 'sessions/others') return signOutElsewhere(env, user);
  }
  const passkey = action.match(/^passkeys\/([A-Za-z0-9_-]{1,512})$/);
  if (passkey && method === 'DELETE') return removePasskey(env, user, passkey[1]);
  return null;
}
