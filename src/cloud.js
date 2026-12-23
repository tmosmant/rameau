// Client de l'API Rameau : compte, arbres en ligne et partages.
// Les arbres en ligne ont un identifiant « cloud:<uuid> » côté navigateur.
import { t, translateMessage } from './i18n.js';
import { parseGedcom } from './gedcom.js';
import { exportGedcom } from './person-editor.js';
import { cloudPrefix, isCloudId } from './cloud-id.js';
import { forgetOnlineTrees, forgetTree, listTreeCopies, readTreeCopy, writeTreeCopy } from './media-store.js';

export { cloudPrefix, isCloudId };
const serverId = id => id.slice(cloudPrefix.length);
const clientTree = tree => ({ ...tree, id: cloudPrefix + tree.id, cloud: true });

export class ConflictError extends Error {}

async function request(path, { method = 'GET', body, form, file, signal } = {}) {
  const headers = {};
  let payload;
  if (form) payload = form;
  else if (file) {
    headers['Content-Type'] = file.type;
    payload = file;
  } else if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
    payload = JSON.stringify(body);
  }
  let response;
  try {
    response = await fetch(path, { method, headers, body: payload, credentials: 'same-origin', redirect: 'manual', signal });
  } catch (cause) {
    if (cause.name === 'AbortError') throw cause;
    const error = new Error(t`Connexion au serveur impossible. Vérifie ta connexion internet.`);
    error.offline = true;
    throw error;
  }
  if (response.type === 'opaqueredirect' || response.status === 401) {
    const error = new Error(t`Ta connexion a expiré. Reconnecte-toi pour continuer.`);
    error.status = 401;
    throw error;
  }
  if (response.ok) return response;
  let message = t`Le serveur n’a pas pu traiter la demande.`;
  try { message = translateMessage((await response.json()).error) || message; } catch { /* Not JSON. */ }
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

const accountKey = 'rameau-account';
function rememberedEmail() {
  try { return localStorage.getItem(accountKey); } catch { return null; }
}

/** Forgets the account on this device, with the copies of its trees kept for offline use. */
export async function forgetAccount() {
  if (!rememberedEmail()) return;
  try {
    await forgetOnlineTrees();
    localStorage.removeItem(accountKey);
  } catch { /* Tried again at the next start. */ }
}

export async function currentAccount() {
  // Offline, the last account stays open on the copies kept on this device.
  const offline = () => {
    const email = rememberedEmail();
    return email ? { email, files: false, acts: false, offline: true } : null;
  };
  let response;
  try {
    response = await fetch('/api/me', { credentials: 'same-origin', redirect: 'manual' });
  } catch {
    return offline();
  }
  if (response.status >= 500) return offline();
  let user = null;
  try {
    if (response.ok && response.headers.get('Content-Type')?.includes('json')) user = (await response.json()).user;
  } catch {
    return offline();
  }
  if (user?.email !== rememberedEmail()) await forgetAccount();
  if (user) try { localStorage.setItem(accountKey, user.email); } catch { /* No offline copies then. */ }
  return user;
}

// Copies are a convenience: failing to keep one must not disturb the online tree.
const keepCopy = (tree, gedcom) => writeTreeCopy(tree, gedcom).catch(() => {});

// Sign-in links: Rameau opens its sign-in window on them (see auth-view.js).
export function signInUrl(back = location.pathname + location.search + location.hash) {
  return `/api/auth/login?retour=${encodeURIComponent(back)}`;
}

export async function listCloudTrees() {
  try {
    const { owned, shared, waiting = 0 } = await (await request('/api/trees')).json();
    return { owned: owned.map(clientTree), shared: shared.map(clientTree), waiting };
  } catch (error) {
    if (!error.offline) throw error;
    const trees = (await listTreeCopies()).map(copy => copy.tree).sort((a, b) => b.updatedAt - a.updatedAt);
    return {
      offline: true,
      owned: trees.filter(tree => tree.role === 'owner'),
      shared: trees.filter(tree => tree.role !== 'owner').map(tree => ({ ...tree, nodes: tree.nodes.length })),
    };
  }
}

export async function loadCloudTree(id) {
  let response;
  try {
    response = await request(`/api/trees/${serverId(id)}/gedcom`);
  } catch (error) {
    // Unshared, deleted, or now entirely confidential: the copy on this device goes too.
    if (error.status === 404 || error.status === 403) await forgetTree(id).catch(() => {});
    const copy = error.offline && await readTreeCopy(id).catch(() => null);
    if (!copy) throw error;
    return { tree: { ...copy.tree, offline: true }, project: parseGedcom(copy.gedcom) };
  }
  const tree = clientTree(JSON.parse(decodeURIComponent(response.headers.get('X-Tree'))));
  const gedcom = await decompress(response);
  const project = parseGedcom(gedcom);
  await keepCopy(tree, gedcom);
  return { tree, project };
}

// The tree, with the change that led to it when there is one (see history.js).
async function treeForm(gedcom, change) {
  const form = new FormData();
  form.set('gedcom', new Blob([await compress(gedcom)], { type: 'application/gzip' }));
  if (change) {
    const { records, ...entry } = change;
    form.set('entry', JSON.stringify(entry));
    form.set('change', new Blob([await compress(JSON.stringify(records))], { type: 'application/gzip' }));
  }
  return form;
}

export async function createCloudTree(name, project, change = null) {
  const query = new URLSearchParams({ name, people: project.people.size });
  const gedcom = exportGedcom(project);
  const response = await request(`/api/trees?${query}`, { method: 'POST', form: await treeForm(gedcom, change) });
  const tree = clientTree(await response.json());
  await keepCopy(tree, gedcom);
  return tree;
}

export async function saveCloudTree(tree, project, change = null) {
  const query = new URLSearchParams({ revision: tree.revision, people: project.people.size });
  const gedcom = exportGedcom(project);
  const response = await request(`/api/trees/${serverId(tree.id)}/gedcom?${query}`, { method: 'PUT', form: await treeForm(gedcom, change) });
  const saved = clientTree(await response.json());
  await keepCopy(saved, gedcom);
  return saved;
}

const filePath = (id, name) => `/api/trees/${serverId(id)}/files/${name}`;
export const uploadFile = (id, name, file) => request(filePath(id, name), { method: 'PUT', file });
export const downloadFile = async (id, name) => (await request(filePath(id, name))).blob();
export const removeFile = (id, name) => request(filePath(id, name), { method: 'DELETE' });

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
  await forgetTree(id).catch(() => {});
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
  return (await request(`/api/trees/${serverId(id)}/shares`, { method: 'DELETE', body: { email } })).json();
}

export async function grantPerson(id, email, person) {
  return (await request(`/api/trees/${serverId(id)}/grants`, { method: 'POST', body: { email, person } })).json();
}

export async function revokePerson(id, email, person) {
  return (await request(`/api/trees/${serverId(id)}/grants`, { method: 'DELETE', body: { email, person } })).json();
}

/** Reads the images of an act (data URLs). onText receives the text as it comes; resolves to the whole text. */
export async function transcribeAct({ images, names, hint }, onText, signal) {
  const response = await request('/api/acts/text', { method: 'POST', body: { images, names, hint }, signal });
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  let pending = '';
  let text = '';
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    pending += value;
    const lines = pending.split('\n');
    pending = lines.pop();
    for (const line of lines) {
      if (!line.startsWith('data: {')) continue;
      const event = JSON.parse(line.slice(6));
      text += event.choices?.[0]?.delta?.content ?? '';
    }
    onText(text);
    // On a page it cannot read, the model may repeat itself until its limit.
    if (/(\S[^]{0,60}?)\1{12}$/.test(text.slice(-900))) {
      reader.cancel().catch(() => {});
      text = text.replace(/(\S[^]{0,60}?)\1{12,}$/, '$1');
      break;
    }
  }
  return text.trim();
}

/** People of the file of deaths (INSEE), for what deathQuery asks in deaths.js. */
export async function searchDeaths(query) {
  return (await (await request('/api/deaths', { method: 'POST', body: query })).json()).persons;
}

/** People, dates and links found in the text of an act (see readAct in acts.js). */
export async function extractAct(text, signal) {
  return (await request('/api/acts/facts', { method: 'POST', body: { text }, signal })).json();
}
