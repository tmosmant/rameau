// API de Rameau : comptes (connexion par code envoyé par email), arbres enregistrés dans D1,
// partage en lecture seule et écriture limitée à une fiche.
// Les ressources statiques (dist/) sont servies par Cloudflare ; seul /api/* passe par ce Worker.
import { parseGedcom } from '../src/gedcom.js';
import { exportGedcom, savePerson } from '../src/person-editor.js';
import { planLink } from '../src/kinship.js';

const minute = 60_000;
const codeLifetime = 10 * minute;
const codeResendDelay = 30_000;
const codeSendsPerHour = 5;
const codeAttempts = 5;
const sessionLifetime = 30 * 24 * 60 * minute;
const sessionCookie = '__Host-rameau-session';
// D1 refuse une valeur de plus de 2 Mo : on garde de la marge.
const maxStoredBytes = 1_900_000;
const maxSharesPerTree = 100;
const relativeRoles = new Set(['parent', 'child']);
const personFields = ['given', 'surname', 'suffix', 'sex', 'birthDate', 'birthPlace', 'deathDate', 'deathPlace', 'job', 'residence', 'note'];

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

const json = (body, status = 200, headers = {}) => new Response(JSON.stringify(body), {
  status,
  headers: { 'Content-Type': 'application/json; charset=utf-8', ...headers },
});

function secure(response) {
  const headers = new Headers(response.headers);
  headers.set('Cache-Control', 'no-store');
  headers.set('X-Content-Type-Options', 'nosniff');
  headers.set('Referrer-Policy', 'no-referrer');
  return new Response(response.body, { status: response.status, headers });
}

export function normalizeEmail(value) {
  const email = String(value ?? '').trim().toLowerCase();
  if (email.length > 254 || !/^[^\s@<>()",;:]+@[^\s@<>()",;:]+\.[^\s@<>()",;:]+$/.test(email)) {
    throw new HttpError(400, 'Cette adresse email n’est pas valide.');
  }
  return email;
}

async function sha256(text) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map(byte => byte.toString(16).padStart(2, '0')).join('');
}

function randomToken() {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function randomCode() {
  // Rejet des valeurs hautes pour un tirage uniforme entre 000000 et 999999.
  const limit = 4_294_000_000;
  let value;
  do value = crypto.getRandomValues(new Uint32Array(1))[0]; while (value >= limit);
  return String(value % 1_000_000).padStart(6, '0');
}

async function readJson(request) {
  if (!request.headers.get('Content-Type')?.startsWith('application/json')) {
    throw new HttpError(415, 'Requête attendue en JSON.');
  }
  try {
    return await request.json();
  } catch {
    throw new HttpError(400, 'Requête illisible.');
  }
}

function cookieValue(request, name) {
  for (const part of (request.headers.get('Cookie') ?? '').split(';')) {
    const [key, ...rest] = part.trim().split('=');
    if (key === name) return rest.join('=');
  }
  return null;
}

async function currentUser(request, env) {
  const token = cookieValue(request, sessionCookie);
  if (!token) return null;
  const row = await env.DB.prepare(
    'SELECT u.id, u.email, s.expires_at FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ?',
  ).bind(await sha256(token)).first();
  if (!row || row.expires_at < Date.now()) return null;
  return { id: row.id, email: row.email };
}

async function requireUser(request, env) {
  const user = await currentUser(request, env);
  if (!user) throw new HttpError(401, 'Connecte-toi pour continuer.');
  return user;
}

function sendEmail(env, { to, subject, text }) {
  if (!env.EMAIL) {
    if (env.LOG_EMAILS === 'true') {
      console.log(`Email pour ${to} : ${subject}\n${text}`);
      return Promise.resolve();
    }
    return Promise.reject(new Error('Aucun service d’envoi d’emails n’est configuré.'));
  }
  return env.EMAIL.send({
    from: { email: env.EMAIL_FROM || 'connexion@mosmant.fr', name: 'Rameau' },
    to, subject, text,
  });
}

// --- Connexion ---------------------------------------------------------------

async function requestCode(request, env) {
  const email = normalizeEmail((await readJson(request)).email);
  if (env.LOGIN_LIMIT) {
    const ip = request.headers.get('CF-Connecting-IP') ?? 'inconnue';
    const { success } = await env.LOGIN_LIMIT.limit({ key: `code:${ip}` });
    if (!success) throw new HttpError(429, 'Trop de demandes. Réessaie dans une minute.');
  }
  const now = Date.now();
  const previous = await env.DB.prepare('SELECT sent_at, window_start, sends FROM login_codes WHERE email = ?').bind(email).first();
  if (previous && now - previous.sent_at < codeResendDelay) {
    throw new HttpError(429, 'Un code vient d’être envoyé. Attends quelques secondes avant d’en redemander un.');
  }
  const sameWindow = previous && now - previous.window_start < 60 * minute;
  if (sameWindow && previous.sends >= codeSendsPerHour) {
    throw new HttpError(429, 'Trop de codes demandés pour cette adresse. Réessaie dans une heure.');
  }
  const code = randomCode();
  await env.DB.prepare(`INSERT INTO login_codes (email, code_hash, expires_at, attempts, sent_at, window_start, sends)
    VALUES (?1, ?2, ?3, 0, ?4, ?5, ?6)
    ON CONFLICT (email) DO UPDATE SET code_hash = ?2, expires_at = ?3, attempts = 0, sent_at = ?4, window_start = ?5, sends = ?6`)
    .bind(email, await sha256(`${email}:${code}`), now + codeLifetime, now, sameWindow ? previous.window_start : now,
      sameWindow ? previous.sends + 1 : 1)
    .run();
  try {
    await sendEmail(env, {
      to: email,
      subject: `${code} est ton code de connexion à Rameau`,
      text: `Bonjour,\n\nVoici ton code de connexion à Rameau : ${code}\n\nIl est valable 10 minutes. Si tu n’as rien demandé, ignore ce message.\n`,
    });
  } catch (error) {
    console.error('Envoi du code impossible', error);
    await env.DB.prepare('UPDATE login_codes SET expires_at = 0 WHERE email = ?').bind(email).run();
    throw new HttpError(502, 'Impossible d’envoyer le code pour le moment. Réessaie plus tard.');
  }
  return new Response(null, { status: 204 });
}

async function verifyCode(request, env) {
  const body = await readJson(request);
  const email = normalizeEmail(body.email);
  const code = String(body.code ?? '').replace(/\s+/g, '');
  const row = await env.DB.prepare('SELECT code_hash, expires_at, attempts FROM login_codes WHERE email = ?').bind(email).first();
  const now = Date.now();
  if (!row || row.expires_at < now || row.attempts >= codeAttempts) {
    throw new HttpError(400, 'Ce code a expiré. Demande un nouveau code.');
  }
  if (!/^\d{6}$/.test(code) || await sha256(`${email}:${code}`) !== row.code_hash) {
    await env.DB.prepare('UPDATE login_codes SET attempts = attempts + 1 WHERE email = ?').bind(email).run();
    const left = codeAttempts - row.attempts - 1;
    throw new HttpError(400, left > 0 ? `Code incorrect. Encore ${left} essai${left > 1 ? 's' : ''}.` : 'Code incorrect. Demande un nouveau code.');
  }
  // Le code ne sert qu'une fois, mais la limite d'envois de l'heure reste en place.
  await env.DB.prepare('UPDATE login_codes SET expires_at = 0 WHERE email = ?').bind(email).run();
  await env.DB.prepare('INSERT INTO users (id, email, created_at) VALUES (?, ?, ?) ON CONFLICT (email) DO NOTHING')
    .bind(crypto.randomUUID(), email, now).run();
  const user = await env.DB.prepare('SELECT id, email FROM users WHERE email = ?').bind(email).first();
  const token = randomToken();
  await env.DB.batch([
    env.DB.prepare('DELETE FROM sessions WHERE user_id = ? AND expires_at < ?').bind(user.id, now),
    env.DB.prepare('INSERT INTO sessions (token_hash, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)')
      .bind(await sha256(token), user.id, now, now + sessionLifetime),
  ]);
  return json({ user: { email: user.email } }, 200, {
    'Set-Cookie': `${sessionCookie}=${token}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${sessionLifetime / 1000}`,
  });
}

async function logout(request, env) {
  const token = cookieValue(request, sessionCookie);
  if (token) await env.DB.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(await sha256(token)).run();
  return new Response(null, { status: 204, headers: { 'Set-Cookie': `${sessionCookie}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0` } });
}

// --- Arbres ------------------------------------------------------------------

const treeColumns = 't.id, t.name, t.people, t.revision, t.updated_at AS updatedAt';

async function treeAccess(env, user, id) {
  const tree = await env.DB.prepare(`SELECT ${treeColumns}, t.owner_id, u.email AS owner FROM trees t JOIN users u ON u.id = t.owner_id WHERE t.id = ?`)
    .bind(id).first();
  if (!tree) return null;
  const { owner_id: ownerId, ...meta } = tree;
  if (ownerId === user.id) return { ...meta, role: 'owner', nodes: [] };
  const [share, grants] = await Promise.all([
    env.DB.prepare('SELECT 1 AS found FROM tree_shares WHERE tree_id = ? AND email = ?').bind(id, user.email).first(),
    env.DB.prepare('SELECT person_id FROM node_grants WHERE tree_id = ? AND email = ?').bind(id, user.email).all(),
  ]);
  const nodes = grants.results.map(row => row.person_id);
  if (!share && !nodes.length) return null;
  return { ...meta, role: 'reader', nodes };
}

async function requireTree(env, user, id, owner = false) {
  const tree = await treeAccess(env, user, id);
  // Un arbre auquel on n'a pas accès est présenté comme inexistant.
  if (!tree || (owner && tree.role !== 'owner')) throw new HttpError(404, 'Cet arbre est introuvable.');
  return tree;
}

async function listTrees(env, user) {
  const [owned, shared] = await Promise.all([
    env.DB.prepare(`SELECT ${treeColumns} FROM trees t WHERE t.owner_id = ? ORDER BY t.updated_at DESC`).bind(user.id).all(),
    env.DB.prepare(`SELECT ${treeColumns}, u.email AS owner,
        (SELECT count(*) FROM node_grants g WHERE g.tree_id = t.id AND g.email = ?1) AS nodes
      FROM trees t JOIN users u ON u.id = t.owner_id
      WHERE t.owner_id <> ?2 AND t.id IN (SELECT tree_id FROM tree_shares WHERE email = ?1 UNION SELECT tree_id FROM node_grants WHERE email = ?1)
      ORDER BY t.updated_at DESC`).bind(user.email, user.id).all(),
  ]);
  return json({ owned: owned.results, shared: shared.results });
}

async function readGedcomBody(request) {
  const bytes = new Uint8Array(await request.arrayBuffer());
  if (bytes.length > maxStoredBytes) {
    throw new HttpError(413, 'Cet arbre est trop volumineux pour être enregistré en ligne.');
  }
  // Le navigateur envoie le GEDCOM compressé : on vérifie seulement la signature gzip.
  if (bytes.length < 18 || bytes[0] !== 0x1f || bytes[1] !== 0x8b) throw new HttpError(400, 'Contenu d’arbre invalide.');
  return bytes;
}

function treeName(value) {
  const name = String(value ?? '').trim().slice(0, 200);
  if (!name) throw new HttpError(400, 'Donne un nom à cet arbre.');
  return name;
}

const peopleCount = value => Math.max(0, Math.min(10_000_000, Number.parseInt(value, 10) || 0));

async function createTree(request, env, user) {
  const url = new URL(request.url);
  const name = treeName(url.searchParams.get('name'));
  const gedcom = await readGedcomBody(request);
  const id = crypto.randomUUID();
  const now = Date.now();
  await env.DB.prepare('INSERT INTO trees (id, owner_id, name, people, revision, gedcom, created_at, updated_at) VALUES (?, ?, ?, ?, 1, ?, ?, ?)')
    .bind(id, user.id, name, peopleCount(url.searchParams.get('people')), gedcom, now, now).run();
  return json(await requireTree(env, user, id), 201);
}

async function readTreeGedcom(env, user, id) {
  const tree = await requireTree(env, user, id);
  const row = await env.DB.prepare('SELECT gedcom, revision FROM trees WHERE id = ?').bind(id).first();
  return new Response(new Uint8Array(row.gedcom), {
    headers: { 'Content-Type': 'application/gzip', 'X-Revision': String(row.revision), 'X-Tree': encodeURIComponent(JSON.stringify(tree)) },
  });
}

async function replaceTreeGedcom(request, env, user, id) {
  await requireTree(env, user, id, true);
  const url = new URL(request.url);
  const revision = Number.parseInt(url.searchParams.get('revision'), 10);
  const gedcom = await readGedcomBody(request);
  const result = await env.DB.prepare('UPDATE trees SET gedcom = ?, people = ?, revision = revision + 1, updated_at = ? WHERE id = ? AND revision = ?')
    .bind(gedcom, peopleCount(url.searchParams.get('people')), Date.now(), id, revision).run();
  if (!result.meta.changes) {
    throw new HttpError(409, 'Cet arbre a été modifié entre-temps (par toi sur un autre appareil ou par une personne avec qui tu le partages). Recharge-le avant de continuer.');
  }
  return json(await requireTree(env, user, id));
}

async function renameTree(request, env, user, id) {
  await requireTree(env, user, id, true);
  const name = treeName((await readJson(request)).name);
  await env.DB.prepare('UPDATE trees SET name = ? WHERE id = ?').bind(name, id).run();
  return json(await requireTree(env, user, id));
}

async function deleteTree(env, user, id) {
  await requireTree(env, user, id, true);
  await env.DB.batch([
    env.DB.prepare('DELETE FROM tree_shares WHERE tree_id = ?').bind(id),
    env.DB.prepare('DELETE FROM node_grants WHERE tree_id = ?').bind(id),
    env.DB.prepare('DELETE FROM trees WHERE id = ?').bind(id),
  ]);
  return new Response(null, { status: 204 });
}

// --- Partage -----------------------------------------------------------------

async function listShares(env, id) {
  const [readers, grants] = await Promise.all([
    env.DB.prepare('SELECT email FROM tree_shares WHERE tree_id = ? ORDER BY created_at').bind(id).all(),
    env.DB.prepare('SELECT email, person_id AS person FROM node_grants WHERE tree_id = ? ORDER BY created_at').bind(id).all(),
  ]);
  return json({ readers: readers.results.map(row => row.email), grants: grants.results });
}

async function countShares(env, id) {
  const row = await env.DB.prepare(`SELECT count(*) AS total FROM (SELECT email FROM tree_shares WHERE tree_id = ?1
    UNION SELECT email FROM node_grants WHERE tree_id = ?1)`).bind(id).first();
  return row.total;
}

function notifyShare(env, ctx, request, user, tree, email, detail) {
  const origin = new URL(request.url).origin;
  const sending = sendEmail(env, {
    to: email,
    subject: `${user.email} a partagé l’arbre « ${tree.name} » avec toi`,
    text: `Bonjour,\n\n${user.email} a partagé l’arbre généalogique « ${tree.name} » avec toi sur Rameau. ${detail}\n\nPour l’ouvrir, connecte-toi avec cette adresse email : ${origin}/connexion\n`,
  }).catch(error => console.error('Notification de partage impossible', error));
  ctx?.waitUntil?.(sending);
}

async function addReader(request, env, ctx, user, id) {
  const tree = await requireTree(env, user, id, true);
  const email = normalizeEmail((await readJson(request)).email);
  if (email === user.email) throw new HttpError(400, 'Tu as déjà accès à tes propres arbres.');
  const existing = await env.DB.prepare('SELECT 1 AS found FROM tree_shares WHERE tree_id = ? AND email = ?').bind(id, email).first();
  if (!existing) {
    if (await countShares(env, id) >= maxSharesPerTree) throw new HttpError(400, 'Cet arbre est déjà partagé avec trop de personnes.');
    await env.DB.prepare('INSERT INTO tree_shares (tree_id, email, created_at) VALUES (?, ?, ?)').bind(id, email, Date.now()).run();
    notifyShare(env, ctx, request, user, tree, email, 'Tu peux le consulter en lecture seule.');
  }
  return listShares(env, id);
}

async function removeReader(env, user, id, email) {
  await requireTree(env, user, id, true);
  const address = normalizeEmail(email);
  // Retirer l'accès retire aussi les droits d'écriture sur des fiches.
  await env.DB.batch([
    env.DB.prepare('DELETE FROM tree_shares WHERE tree_id = ? AND email = ?').bind(id, address),
    env.DB.prepare('DELETE FROM node_grants WHERE tree_id = ? AND email = ?').bind(id, address),
  ]);
  return listShares(env, id);
}

async function loadProject(env, id) {
  const row = await env.DB.prepare('SELECT gedcom, revision FROM trees WHERE id = ?').bind(id).first();
  if (!row) throw new HttpError(404, 'Cet arbre est introuvable.');
  return { project: parseGedcom(await gunzip(new Uint8Array(row.gedcom))), revision: row.revision };
}

async function addGrant(request, env, ctx, user, id) {
  const tree = await requireTree(env, user, id, true);
  const body = await readJson(request);
  const email = normalizeEmail(body.email);
  const person = String(body.person ?? '');
  if (email === user.email) throw new HttpError(400, 'Tu peux déjà modifier tes propres arbres.');
  const { project } = await loadProject(env, id);
  if (!project.people.has(person)) throw new HttpError(400, 'Cette fiche n’existe pas dans l’arbre.');
  const existing = await env.DB.prepare('SELECT 1 AS found FROM node_grants WHERE tree_id = ? AND email = ? AND person_id = ?')
    .bind(id, email, person).first();
  if (!existing) {
    const known = await env.DB.prepare(`SELECT 1 AS found FROM tree_shares WHERE tree_id = ?1 AND email = ?2
      UNION SELECT 1 FROM node_grants WHERE tree_id = ?1 AND email = ?2`).bind(id, email).first();
    if (!known && await countShares(env, id) >= maxSharesPerTree) throw new HttpError(400, 'Cet arbre est déjà partagé avec trop de personnes.');
    await env.DB.prepare('INSERT INTO node_grants (tree_id, email, person_id, created_at) VALUES (?, ?, ?, ?)')
      .bind(id, email, person, Date.now()).run();
    notifyShare(env, ctx, request, user, tree, email,
      `Tu peux ajouter des parents et des enfants à la fiche de ${project.people.get(person).name}.`);
  }
  return listShares(env, id);
}

async function removeGrant(request, env, user, id) {
  await requireTree(env, user, id, true);
  const body = await readJson(request);
  await env.DB.prepare('DELETE FROM node_grants WHERE tree_id = ? AND email = ? AND person_id = ?')
    .bind(id, normalizeEmail(body.email), String(body.person ?? '')).run();
  return listShares(env, id);
}

// Une personne autorisée sur une fiche ajoute un parent ou un enfant à cette fiche.
// Le serveur applique lui-même la modification : rien d'autre dans l'arbre ne peut changer.
async function addRelative(request, env, user, id) {
  const tree = await requireTree(env, user, id);
  const body = await readJson(request);
  const anchorId = String(body.anchorId ?? '');
  const role = String(body.role ?? '');
  const familyId = String(body.familyId ?? '');
  if (tree.role !== 'owner' && !tree.nodes.includes(anchorId)) {
    throw new HttpError(403, 'Tu ne peux pas compléter cette fiche.');
  }
  if (!relativeRoles.has(role)) throw new HttpError(400, 'Seuls des parents et des enfants peuvent être ajoutés ici.');
  const fields = {};
  for (const key of personFields) {
    if (body.fields?.[key] === undefined) continue;
    fields[key] = String(body.fields[key]).slice(0, key === 'note' ? 10_000 : 500);
  }
  for (let attempt = 0; attempt < 3; attempt++) {
    const { project, revision } = await loadProject(env, id);
    const plan = planLink(project, { anchorId, role, familyId });
    if (plan.error) throw new HttpError(400, plan.error);
    let saved;
    try {
      saved = savePerson(project, null, fields, { anchorId, role, familyId });
    } catch (error) {
      throw new HttpError(400, error.message || 'Impossible d’ajouter cette personne.');
    }
    const gedcom = await gzip(exportGedcom(saved.project));
    if (gedcom.length > maxStoredBytes) throw new HttpError(413, 'Cet arbre est trop volumineux pour être enregistré en ligne.');
    const result = await env.DB.prepare('UPDATE trees SET gedcom = ?, people = ?, revision = revision + 1, updated_at = ? WHERE id = ? AND revision = ?')
      .bind(gedcom, saved.project.people.size, Date.now(), id, revision).run();
    if (result.meta.changes) return json({ person: saved.id, tree: await requireTree(env, user, id) }, 201);
  }
  throw new HttpError(409, 'L’arbre est en cours de modification. Réessaie dans un instant.');
}

export async function gzip(text) {
  const stream = new Blob([text]).stream().pipeThrough(new CompressionStream('gzip'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

export async function gunzip(bytes) {
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
  return new Response(stream).text();
}

// --- Routage -----------------------------------------------------------------

async function route(request, env, ctx) {
  const url = new URL(request.url);
  const { pathname } = url;
  const method = request.method;
  // Protection CSRF : toute écriture doit venir d'une page de Rameau.
  if (!['GET', 'HEAD'].includes(method) && request.headers.get('Origin') !== url.origin) {
    throw new HttpError(403, 'Requête refusée.');
  }
  if (pathname === '/api/auth/code' && method === 'POST') return requestCode(request, env);
  if (pathname === '/api/auth/verify' && method === 'POST') return verifyCode(request, env);
  if (pathname === '/api/auth/logout' && method === 'POST') return logout(request, env);
  if (pathname === '/api/me' && method === 'GET') {
    const user = await currentUser(request, env);
    return json({ user: user ? { email: user.email } : null });
  }

  const user = await requireUser(request, env);
  if (pathname === '/api/trees') {
    if (method === 'GET') return listTrees(env, user);
    if (method === 'POST') return createTree(request, env, user);
  }
  const match = pathname.match(/^\/api\/trees\/([0-9a-f-]{36})(\/[a-z]+)?(?:\/([^/]+))?$/);
  if (match) {
    const [, id, section = '', extra] = match;
    if (section === '' && !extra) {
      if (method === 'GET') return json(await requireTree(env, user, id));
      if (method === 'PATCH') return renameTree(request, env, user, id);
      if (method === 'DELETE') return deleteTree(env, user, id);
    }
    if (section === '/gedcom' && !extra) {
      if (method === 'GET') return readTreeGedcom(env, user, id);
      if (method === 'PUT') return replaceTreeGedcom(request, env, user, id);
    }
    if (section === '/shares') {
      if (!extra && method === 'GET') return (await requireTree(env, user, id, true), listShares(env, id));
      if (!extra && method === 'POST') return addReader(request, env, ctx, user, id);
      if (extra && method === 'DELETE') return removeReader(env, user, id, decodeURIComponent(extra));
    }
    if (section === '/grants' && !extra) {
      if (method === 'POST') return addGrant(request, env, ctx, user, id);
      if (method === 'DELETE') return removeGrant(request, env, user, id);
    }
    if (section === '/relatives' && !extra && method === 'POST') return addRelative(request, env, user, id);
  }
  throw new HttpError(404, 'Adresse inconnue.');
}

export default {
  async fetch(request, env, ctx) {
    const { pathname } = new URL(request.url);
    if (!pathname.startsWith('/api/')) return env.ASSETS.fetch(request);
    try {
      return secure(await route(request, env, ctx));
    } catch (error) {
      if (error instanceof HttpError) return secure(json({ error: error.message }, error.status));
      console.error(error);
      return secure(json({ error: 'Erreur du serveur. Réessaie plus tard.' }, 500));
    }
  },
};
