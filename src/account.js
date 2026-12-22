// Client des comptes : inscription, connexion, double authentification, passkeys.
// Le mot de passe ne quitte jamais le navigateur en clair : il est d'abord étiré (PBKDF2,
// 600 000 tours, sel tiré de l'adresse), puis le serveur ajoute son propre sel.
import { t, translateMessage } from './i18n.js';
import { startAuthentication, startRegistration } from '@simplewebauthn/browser';

export const passwordIterations = 600_000;
export const minPasswordLength = 8;

export const normalizeEmail = value => String(value ?? '').trim().toLowerCase();

/** Stretched password sent to the server: 32 bytes in hexadecimal. */
export async function passwordKey(email, password) {
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey('raw', encoder.encode(String(password).normalize('NFC')), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt: encoder.encode(`rameau:${normalizeEmail(email)}`), iterations: passwordIterations }, key, 256);
  return [...new Uint8Array(bits)].map(byte => byte.toString(16).padStart(2, '0')).join('');
}

export class AuthError extends Error {
  constructor(message, status, reason) {
    super(message);
    this.status = status;
    this.reason = reason;
  }
}

async function call(path, { method = 'POST', body } = {}) {
  let response;
  try {
    response = await fetch(path, {
      method,
      credentials: 'same-origin',
      headers: body === undefined ? {} : { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new AuthError(t`Connexion au serveur impossible. Vérifie ta connexion internet.`, 0);
  }
  let data = {};
  try { data = await response.json(); } catch { /* Not JSON. */ }
  if (!response.ok) throw new AuthError(translateMessage(data.error) || t`Le serveur n’a pas pu traiter la demande.`, response.status, data.reason);
  return data;
}

export async function signUp(email, password) {
  return call('/api/auth/signup', { body: { email, password: await passwordKey(email, password) } });
}

/** Returns { user } once signed in, or { mfa } when a second factor is asked. */
export async function signIn(email, password) {
  return call('/api/auth/login', { body: { email, password: await passwordKey(email, password) } });
}

export const sendSecondFactor = (token, code) => call('/api/auth/code', { body: { token, code } });
export const signOutAccount = () => call('/api/auth/logout').catch(() => {});

export const passkeysSupported = () => typeof window !== 'undefined' && Boolean(window.PublicKeyCredential);

export async function signInWithPasskey() {
  const { id, options } = await call('/api/auth/passkey/options');
  let response;
  try {
    response = await startAuthentication({ optionsJSON: options });
  } catch (error) {
    throw passkeyCancelled(error);
  }
  return call('/api/auth/passkey', { body: { id, response } });
}

function passkeyCancelled(error) {
  if (error?.name === 'NotAllowedError' || error?.name === 'AbortError') return new AuthError(t`Passkey annulée.`, 0, 'cancelled');
  if (error?.name === 'InvalidStateError') return new AuthError(t`Cet appareil a déjà une passkey pour ton compte.`, 0);
  return new AuthError(t`Ce navigateur n’a pas pu utiliser de passkey.`, 0);
}

/** Link to receive a code by email (Cloudflare Access), then come back to `back`. */
export const emailCodeUrl = back => `/api/auth/email?retour=${encodeURIComponent(back)}`;

// --- Sécurité du compte -------------------------------------------------------

export const readSecurity = () => call('/api/account/security', { method: 'GET' });

export async function changePassword(email, password, current) {
  return call('/api/account/password', {
    body: { password: await passwordKey(email, password), ...(current === undefined ? {} : { current: await passwordKey(email, current) }) },
  });
}

export const startTotp = () => call('/api/account/totp/setup');
export const enableTotp = code => call('/api/account/totp/enable', { body: { code } });
export const disableTotp = code => call('/api/account/totp/disable', { body: { code } });
export const renewRecoveryCodes = code => call('/api/account/recovery', { body: { code } });
export const signOutOthers = () => call('/api/account/sessions/others');
export const removePasskey = id => call(`/api/account/passkeys/${encodeURIComponent(id)}`, { method: 'DELETE' });

export async function addPasskey() {
  const { id, options } = await call('/api/account/passkeys/options');
  let response;
  try {
    response = await startRegistration({ optionsJSON: options });
  } catch (error) {
    throw passkeyCancelled(error);
  }
  return call('/api/account/passkeys', { body: { id, response } });
}
