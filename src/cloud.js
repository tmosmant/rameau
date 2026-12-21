// Client de l'API Rameau : compte, arbres en ligne et partages.
// Les arbres en ligne ont un identifiant « cloud:<uuid> » côté navigateur.
import { parseGedcom } from './gedcom.js';
import { exportGedcom } from './person-editor.js';

export const cloudPrefix = 'cloud:';
export const isCloudId = id => typeof id === 'string' && id.startsWith(cloudPrefix);
const serverId = id => id.slice(cloudPrefix.length);
const clientTree = tree => ({ ...tree, id: cloudPrefix + tree.id, cloud: true });

export class ConflictError extends Error {}

async function request(path, { method = 'GET', body, form } = {}) {
  const headers = {};
  let payload;
  if (form) payload = form;
  else if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
    payload = JSON.stringify(body);
  }
  let response;
  try {
    // Without a valid sign-in, Access answers with a redirect to its login page.
    response = await fetch(path, { method, headers, body: payload, credentials: 'same-origin', redirect: 'manual' });
  } catch {
    throw new Error('Connexion au serveur impossible. Vérifie ta connexion internet.');
  }
  if (response.type === 'opaqueredirect' || response.status === 401) {
    const error = new Error('Ta connexion a expiré. Reconnecte-toi pour continuer.');
    error.status = 401;
    throw error;
  }
  if (response.ok) return response;
  let message = 'Le serveur n’a pas pu traiter la demande.';
  try { message = (await response.json()).error || message; } catch { /* Not JSON. */ }
  const error = response.status === 409 ? new ConflictError(message) : new Error(message);
  error.status = response.status;
  throw error;
}

async function compress(text) {
  const stream = new Blob([text]).stream().pipeThrough(new CompressionStream('gzip'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

async function decompress(response) {
  return new Response(response.body.pipeThrough(new DecompressionStream('gzip'))).text();
}

export async function currentAccount() {
  try {
    const response = await fetch('/api/me', { credentials: 'same-origin', redirect: 'manual' });
    if (!response.ok || !response.headers.get('Content-Type')?.includes('json')) return null;
    return (await response.json()).user;
  } catch {
    return null;
  }
}

// Cloudflare Access shows its own sign-in page (code sent by email), then comes back here.
export function signInUrl(back = location.pathname + location.hash) {
  return `/api/auth/login?retour=${encodeURIComponent(back)}`;
}

// Access ends the session, then comes back to Rameau.
export const signOutUrl = back => `/cdn-cgi/access/logout?returnTo=${encodeURIComponent(back)}`;

export async function listCloudTrees() {
  const { owned, shared } = await (await request('/api/trees')).json();
  return { owned: owned.map(clientTree), shared: shared.map(clientTree) };
}

export async function loadCloudTree(id) {
  const response = await request(`/api/trees/${serverId(id)}/gedcom`);
  const tree = clientTree(JSON.parse(decodeURIComponent(response.headers.get('X-Tree'))));
  return { tree, project: parseGedcom(await decompress(response)) };
}

// The tree, with the change that led to it when there is one (see history.js).
async function treeForm(project, change) {
  const form = new FormData();
  form.set('gedcom', new Blob([await compress(exportGedcom(project))], { type: 'application/gzip' }));
  if (change) {
    const { records, ...entry } = change;
    form.set('entry', JSON.stringify(entry));
    form.set('change', new Blob([await compress(JSON.stringify(records))], { type: 'application/gzip' }));
  }
  return form;
}

export async function createCloudTree(name, project, change = null) {
  const query = new URLSearchParams({ name, people: project.people.size });
  const response = await request(`/api/trees?${query}`, { method: 'POST', form: await treeForm(project, change) });
  return clientTree(await response.json());
}

export async function saveCloudTree(tree, project, change = null) {
  const query = new URLSearchParams({ revision: tree.revision, people: project.people.size });
  const response = await request(`/api/trees/${serverId(tree.id)}/gedcom?${query}`, { method: 'PUT', form: await treeForm(project, change) });
  return clientTree(await response.json());
}

/** Changes of an online tree, newest first, without their content. */
export async function listCloudChanges(id) {
  return (await (await request(`/api/trees/${serverId(id)}/changes`)).json()).changes;
}

export async function loadCloudChange(id, revision) {
  return JSON.parse(await decompress(await request(`/api/trees/${serverId(id)}/changes/${revision}`)));
}

export async function renameCloudTree(id, name) {
  const response = await request(`/api/trees/${serverId(id)}`, { method: 'PATCH', body: { name } });
  return clientTree(await response.json());
}

export async function deleteCloudTree(id) {
  await request(`/api/trees/${serverId(id)}`, { method: 'DELETE' });
}

export async function addCloudRelative(id, { anchorId, role, familyId }, fields) {
  const response = await request(`/api/trees/${serverId(id)}/relatives`, { method: 'POST', body: { anchorId, role, familyId, fields } });
  const result = await response.json();
  return { person: result.person, tree: clientTree(result.tree) };
}

export async function listShares(id) {
  return (await request(`/api/trees/${serverId(id)}/shares`)).json();
}

export async function shareTree(id, email) {
  return (await request(`/api/trees/${serverId(id)}/shares`, { method: 'POST', body: { email } })).json();
}

export async function unshareTree(id, email) {
  return (await request(`/api/trees/${serverId(id)}/shares/${encodeURIComponent(email)}`, { method: 'DELETE' })).json();
}

export async function grantPerson(id, email, person) {
  return (await request(`/api/trees/${serverId(id)}/grants`, { method: 'POST', body: { email, person } })).json();
}

export async function revokePerson(id, email, person) {
  return (await request(`/api/trees/${serverId(id)}/grants`, { method: 'DELETE', body: { email, person } })).json();
}
