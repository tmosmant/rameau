import { errorNames, errorPlaces, maxFrames, wordingOf } from './error-kinds.js';

// Tells the server that something broke in the browser, so that a failure does not go unnoticed.
// Works in pages and in Web Workers.

const maxReports = 5;
const sent = new Set();

// Not a fault of the code: a connection lost, a full device, a permission refused, a closed tab.
const connection = /fetch|load failed|network|dynamically imported|importing a module/i;
// The plain errors of Rameau are sentences meant for the person. Of the refusals of the server, these mean that the page sent something wrong.
const refusals = new Set([400, 415]);
const sending = new Set(['import', 'save', 'media', 'portrait', 'act']);

/** Positions in the code of the site at `origin`, innermost first; none when the error comes from a browser extension. */
export function framesOf(stack, origin) {
  const text = String(stack ?? '');
  if (/\b[a-z-]*extension:\/\//.test(text)) return [];
  const start = `${origin}/assets/`;
  return [...text.matchAll(/(https?:\/\/[^\s()@]+?):(\d+):(\d+)/g)].filter(([, file]) => file.startsWith(start) && !file.slice(start.length).includes('/'))
    .slice(0, maxFrames).map(([, file, line, column]) => `${file.slice(start.length)}:${line}:${column}`);
}

/** The kind of screen an address shows, without the ids it holds. */
export function placeOf(path) {
  const [head, , screen, , action] = path.split('/').slice(1);
  if (head !== 'arbre') return ['', 'bienvenue', 'en', 'es'].includes(head) ? 'home' : 'page';
  if (screen === 'personne') return action ? 'edit' : 'person';
  return { outils: 'tools', fusion: 'merge', impression: 'print', acte: 'act' }[screen] ?? 'tree';
}

/** What to send about an error: { name, place, at, message? }, or null when it is not a fault of the code. handled: the person was told. */
export function describeError(error, { place, handled, origin }) {
  if (!error || error.offline || !errorPlaces.has(place)) return null;
  let name = String(error.name ?? '');
  if (error.status !== undefined) {
    if (!refusals.has(error.status) || !sending.has(place)) return null;
    name = `HTTP ${error.status}`;
  } else if (handled && name === 'Error') return null;
  if (!errorNames.has(name) || connection.test(String(error.message))) return null;
  const at = framesOf(error.stack, origin);
  if (!handled && !at.length) return null;
  const message = error.status === undefined && wordingOf(String(error.message));
  return { name, place, at, ...message && { message } };
}

function send(report) {
  if (!report || !import.meta.env.PROD || location.hostname.endsWith('.workers.dev')) return;
  const key = JSON.stringify(report);
  if (sent.has(key) || sent.size >= maxReports) return;
  sent.add(key);
  // Nothing to do when it fails: this only helps to repair Rameau.
  fetch('/api/errors', { method: 'POST', credentials: 'omit', keepalive: true, headers: { 'Content-Type': 'application/json' }, body: key }).catch(() => {});
}

/** For the places that catch an error and show it to the person. */
export function reportError(error, place) {
  try { send(describeError(error, { place, handled: true, origin: location.origin })); } catch { /* Never one more error. */ }
}

/** Reports what nothing caught in this page. */
export function watchErrors() {
  // A browser too old for Rameau is not a fault of the code.
  if (!Object.hasOwn) return;
  const unhandled = error => {
    try { send(describeError(error, { place: placeOf(location.pathname), handled: false, origin: location.origin })); } catch { /* Never one more error. */ }
  };
  window.addEventListener('error', event => unhandled(event.error));
  window.addEventListener('unhandledrejection', event => unhandled(event.reason));
  // Something of ours that the security policy of the site blocks (public/_headers).
  document.addEventListener('securitypolicyviolation', event => {
    const name = `CSP ${event.effectiveDirective.replace(/-(?:attr|elem)$/, '')}`;
    const at = framesOf(`${event.sourceFile}:${event.lineNumber}:${event.columnNumber}`, location.origin);
    if (at.length && errorNames.has(name)) send({ name, place: placeOf(location.pathname), at });
  });
}
