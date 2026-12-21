// API de Rameau : comptes (connexion par Cloudflare Access), arbres enregistrés dans D1,
// partage en lecture seule et écriture limitée à une fiche, photos et documents dans R2.
// Les ressources statiques (dist/) sont servies par Cloudflare ; seul /api/* passe par ce Worker.
import { parseGedcom } from '../src/gedcom.js';
import { exportGedcom, savePerson } from '../src/person-editor.js';
import { changeActions, diffRecords, historyLimit } from '../src/history.js';
import { planLink } from '../src/kinship.js';
import { fileExtension, maxFileBytes, mediaNamePattern, mediaTypes } from '../src/media.js';
import { accessEmail } from './access.js';
import { explainFailure, extract, extractionInput, readingInput, transcribe } from './acts.js';

// D1 refuse une valeur de plus de 2 Mo : on garde de la marge.
const maxStoredBytes = 1_900_000;
const maxSharesPerTree = 100;
// R2 est gratuit jusqu'à 10 Go : on refuse les envois avant d'y arriver, pour ne jamais rien payer.
const maxTotalFileBytes = 9_000_000_000;
const maxAccountFileBytes = 1_000_000_000;
// Chaque acte demande deux appels à l'IA (lecture, puis extraction) : de quoi lire une vingtaine d'actes par jour.
const maxActCalls = 40;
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

async function currentUser(request, env) {
  const email = await accessEmail(request, env);
  if (!email) return null;
  let user = await env.DB.prepare('SELECT id, email FROM users WHERE email = ?').bind(email).first();
  if (!user) {
    await env.DB.prepare('INSERT INTO users (id, email, created_at) VALUES (?, ?, ?) ON CONFLICT (email) DO NOTHING')
      .bind(crypto.randomUUID(), email, Date.now()).run();
    user = await env.DB.prepare('SELECT id, email FROM users WHERE email = ?').bind(email).first();
  }
  return user;
}

async function requireUser(request, env) {
  const user = await currentUser(request, env);
  if (!user) throw new HttpError(401, 'Connecte-toi pour continuer.');
  return user;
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

// L'arbre arrive avec la modification qui y a mené (formulaire), ou seul (page ouverte avant l'historique).
async function readTreeBody(request) {
  if (!request.headers.get('Content-Type')?.startsWith('multipart/form-data')) {
    return { gedcom: checkGzip(new Uint8Array(await request.arrayBuffer())), entry: null };
  }
  let form;
  try {
    form = await request.formData();
  } catch {
    throw new HttpError(400, 'Requête illisible.');
  }
  const file = async name => {
    const part = form.get(name);
    if (!part || typeof part === 'string') throw new HttpError(400, 'Contenu d’arbre invalide.');
    return checkGzip(new Uint8Array(await part.arrayBuffer()));
  };
  const gedcom = await file('gedcom');
  if (!form.has('entry')) return { gedcom, entry: null };
  let entry;
  try {
    entry = JSON.parse(form.get('entry'));
  } catch {
    throw new HttpError(400, 'Requête illisible.');
  }
  if (!Object.hasOwn(changeActions, entry?.action ?? '')) throw new HttpError(400, 'Modification inconnue.');
  const undoes = Number.isSafeInteger(entry.undoes) && entry.undoes > 0 ? entry.undoes : null;
  return { gedcom, entry: { action: entry.action, subject: String(entry.subject ?? '').slice(0, 300), undoes, change: await file('change') } };
}

function checkGzip(bytes) {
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
  const { gedcom, entry } = await readTreeBody(request);
  const id = crypto.randomUUID();
  const now = Date.now();
  await env.DB.batch([
    env.DB.prepare('INSERT INTO trees (id, owner_id, name, people, revision, gedcom, created_at, updated_at) VALUES (?, ?, ?, ?, 1, ?, ?, ?)')
      .bind(id, user.id, name, peopleCount(url.searchParams.get('people')), gedcom, now, now),
    ...entry ? [env.DB.prepare(`INSERT INTO tree_changes (tree_id, revision, author, action, subject, undoes, change, created_at)
      VALUES (?, 1, ?, ?, ?, ?, ?, ?)`).bind(id, user.email, entry.action, entry.subject, entry.undoes, entry.change, now)] : [],
  ]);
  return json(await requireTree(env, user, id), 201);
}

async function readTreeGedcom(env, user, id) {
  const tree = await requireTree(env, user, id);
  const row = await env.DB.prepare('SELECT gedcom, revision FROM trees WHERE id = ?').bind(id).first();
  return new Response(new Uint8Array(row.gedcom), {
    headers: { 'Content-Type': 'application/gzip', 'X-Revision': String(row.revision), 'X-Tree': encodeURIComponent(JSON.stringify(tree)) },
  });
}

// Remplace le contenu d'un arbre si personne ne l'a changé entre-temps, et note la modification dans
// l'historique. Tout passe dans une seule transaction : l'historique est écrit avant l'arbre, tant que
// la révision attendue est encore celle de l'arbre. Renvoie false si elle ne l'est plus.
async function writeTree(env, user, id, revision, gedcom, people, entry) {
  const now = Date.now();
  const results = await env.DB.batch([
    ...entry ? [
      env.DB.prepare(`INSERT INTO tree_changes (tree_id, revision, author, action, subject, undoes, change, created_at)
        SELECT id, revision + 1, ?, ?, ?, ?, ?, ? FROM trees WHERE id = ? AND revision = ?`)
        .bind(user.email, entry.action, entry.subject, entry.undoes, entry.change, now, id, revision),
      env.DB.prepare(`DELETE FROM tree_changes WHERE tree_id = ?1 AND revision NOT IN
        (SELECT revision FROM tree_changes WHERE tree_id = ?1 ORDER BY revision DESC LIMIT ?2)`).bind(id, historyLimit),
    ] : [],
    env.DB.prepare('UPDATE trees SET gedcom = ?, people = ?, revision = revision + 1, updated_at = ? WHERE id = ? AND revision = ?')
      .bind(gedcom, people, now, id, revision),
  ]);
  return Boolean(results.at(-1).meta.changes);
}

// L'historique contient des valeurs effacées et les adresses des participants : seul le propriétaire le voit.
async function listChanges(env, user, id) {
  await requireTree(env, user, id, true);
  const { results } = await env.DB.prepare(`SELECT revision, author, action, subject, undoes, created_at AS at
    FROM tree_changes WHERE tree_id = ? ORDER BY revision DESC`).bind(id).all();
  return json({ changes: results });
}

async function readChange(env, user, id, revision) {
  await requireTree(env, user, id, true);
  const row = await env.DB.prepare('SELECT change FROM tree_changes WHERE tree_id = ? AND revision = ?').bind(id, Number(revision)).first();
  if (!row) throw new HttpError(404, 'Cette modification n’est plus dans l’historique.');
  return new Response(new Uint8Array(row.change), { headers: { 'Content-Type': 'application/gzip' } });
}

async function replaceTreeGedcom(request, env, user, id) {
  await requireTree(env, user, id, true);
  const url = new URL(request.url);
  const revision = Number.parseInt(url.searchParams.get('revision'), 10);
  const { gedcom, entry } = await readTreeBody(request);
  if (!await writeTree(env, user, id, revision, gedcom, peopleCount(url.searchParams.get('people')), entry)) {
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
  await deleteAllFiles(env, id);
  await env.DB.batch([
    env.DB.prepare('DELETE FROM tree_shares WHERE tree_id = ?').bind(id),
    env.DB.prepare('DELETE FROM node_grants WHERE tree_id = ?').bind(id),
    env.DB.prepare('DELETE FROM tree_changes WHERE tree_id = ?').bind(id),
    env.DB.prepare('DELETE FROM trees WHERE id = ?').bind(id),
  ]);
  return new Response(null, { status: 204 });
}

// --- Photos et documents -------------------------------------------------------

// Sans R2 (liaison MEDIA absente), Rameau marche comme avant, sans photos en ligne.
function requireFiles(env, name) {
  if (!env.MEDIA) throw new HttpError(503, 'Les photos ne sont pas encore disponibles pour les arbres en ligne.');
  if (!mediaNamePattern.test(name)) throw new HttpError(400, 'Nom de fichier invalide.');
}

const fileKey = (id, name) => `${id}/${name}`;

async function putFile(request, env, user, id, name) {
  requireFiles(env, name);
  await requireTree(env, user, id, true);
  const tooBig = () => new HttpError(413, 'Ce fichier est trop volumineux (10 Mo maximum).');
  if (Number(request.headers.get('Content-Length')) > maxFileBytes) throw tooBig();
  const bytes = new Uint8Array(await request.arrayBuffer());
  if (bytes.length > maxFileBytes) throw tooBig();
  // Le type servi plus tard vient du contenu réel, jamais de ce qu'annonce le navigateur.
  const extension = fileExtension(bytes);
  if (!extension || !name.endsWith(`.${extension}`)) throw new HttpError(415, 'Seuls les photos (JPEG, PNG, WebP) et les PDF sont acceptés.');
  const used = await env.DB.prepare(`SELECT coalesce(sum(f.size), 0) AS total,
      coalesce(sum(CASE WHEN t.owner_id = ? THEN f.size END), 0) AS account
    FROM tree_files f JOIN trees t ON t.id = f.tree_id`).bind(user.id).first();
  if (used.account + bytes.length > maxAccountFileBytes) throw new HttpError(413, 'Ton compte a atteint 1 Go de photos et documents. Supprimes-en avant d’en ajouter.');
  if (used.total + bytes.length > maxTotalFileBytes) throw new HttpError(507, 'L’espace de stockage des photos de Rameau est plein.');
  const row = await env.DB.prepare('INSERT INTO tree_files (tree_id, name, type, size, created_at) VALUES (?, ?, ?, ?, ?) ON CONFLICT DO NOTHING')
    .bind(id, name, mediaTypes[extension], bytes.length, Date.now()).run();
  if (!row.meta.changes) throw new HttpError(400, 'Ce fichier existe déjà.');
  try {
    await env.MEDIA.put(fileKey(id, name), bytes);
  } catch (error) {
    await env.DB.prepare('DELETE FROM tree_files WHERE tree_id = ? AND name = ?').bind(id, name).run();
    throw error;
  }
  return json({ name }, 201);
}

async function readFile(env, user, id, name) {
  requireFiles(env, name);
  await requireTree(env, user, id);
  const row = await env.DB.prepare('SELECT type FROM tree_files WHERE tree_id = ? AND name = ?').bind(id, name).first();
  const file = row && await env.MEDIA.get(fileKey(id, name));
  if (!file) throw new HttpError(404, 'Ce fichier est introuvable.');
  return new Response(file.body, {
    headers: { 'Content-Type': row.type, 'Content-Disposition': 'attachment', 'Content-Security-Policy': "default-src 'none'; sandbox" },
  });
}

async function deleteFile(env, user, id, name) {
  requireFiles(env, name);
  await requireTree(env, user, id, true);
  await env.MEDIA.delete(fileKey(id, name));
  await env.DB.prepare('DELETE FROM tree_files WHERE tree_id = ? AND name = ?').bind(id, name).run();
  return new Response(null, { status: 204 });
}

async function deleteAllFiles(env, id) {
  if (!env.MEDIA) return;
  const { results } = await env.DB.prepare('SELECT name FROM tree_files WHERE tree_id = ?').bind(id).all();
  // R2 supprime au plus 1 000 objets par appel.
  for (let start = 0; start < results.length; start += 1000) {
    await env.MEDIA.delete(results.slice(start, start + 1000).map(row => fileKey(id, row.name)));
  }
  await env.DB.prepare('DELETE FROM tree_files WHERE tree_id = ?').bind(id).run();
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

async function addReader(request, env, user, id) {
  await requireTree(env, user, id, true);
  const email = normalizeEmail((await readJson(request)).email);
  if (email === user.email) throw new HttpError(400, 'Tu as déjà accès à tes propres arbres.');
  const existing = await env.DB.prepare('SELECT 1 AS found FROM tree_shares WHERE tree_id = ? AND email = ?').bind(id, email).first();
  if (!existing) {
    if (await countShares(env, id) >= maxSharesPerTree) throw new HttpError(400, 'Cet arbre est déjà partagé avec trop de personnes.');
    await env.DB.prepare('INSERT INTO tree_shares (tree_id, email, created_at) VALUES (?, ?, ?)').bind(id, email, Date.now()).run();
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

async function addGrant(request, env, user, id) {
  await requireTree(env, user, id, true);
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
    const entry = {
      action: 'create', subject: saved.project.people.get(saved.id).name.slice(0, 300), undoes: null,
      change: await gzip(JSON.stringify(diffRecords(project.roots, saved.project.roots))),
    };
    if (await writeTree(env, user, id, revision, gedcom, saved.project.people.size, entry)) return json({ person: saved.id, tree: await requireTree(env, user, id) }, 201);
  }
  throw new HttpError(409, 'L’arbre est en cours de modification. Réessaie dans un instant.');
}

// --- Lecture d'actes -----------------------------------------------------------

async function countActCall(env, user) {
  const day = new Date().toISOString().slice(0, 10);
  const [, row] = await env.DB.batch([
    env.DB.prepare('DELETE FROM act_reads WHERE user_id = ? AND day <> ?').bind(user.id, day),
    env.DB.prepare(`INSERT INTO act_reads (user_id, day, count) VALUES (?1, ?2, 1)
      ON CONFLICT (user_id, day) DO UPDATE SET count = count + 1 WHERE count < ?3`).bind(user.id, day, maxActCalls),
  ]);
  if (!row.meta.changes) throw new HttpError(429, 'Tu as lu beaucoup d’actes aujourd’hui. Reviens demain pour les suivants.');
}

async function askModel(action) {
  try {
    return await action();
  } catch (error) {
    console.error('Lecture d’acte impossible', error);
    const { status, message } = explainFailure(error);
    throw new HttpError(status, message);
  }
}

async function readAct(request, env, user, step) {
  if (!env.AI) throw new HttpError(503, 'La lecture d’actes n’est pas disponible.');
  const body = await readJson(request);
  if (step === 'text') {
    const input = readingInput(body);
    if (!input) throw new HttpError(400, 'Document illisible : dépose une à trois pages en photo ou en PDF.');
    await countActCall(env, user);
    // Le texte est transmis au fil de la lecture.
    return new Response(await askModel(() => transcribe(env.AI, input)), { headers: { 'Content-Type': 'text/event-stream; charset=utf-8' } });
  }
  const transcription = extractionInput(body);
  if (!transcription) throw new HttpError(400, 'Le texte de l’acte est vide ou trop long.');
  await countActCall(env, user);
  return json(await askModel(() => extract(env.AI, transcription)));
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

async function route(request, env) {
  const url = new URL(request.url);
  const { pathname } = url;
  const method = request.method;
  // Protection CSRF : toute écriture doit venir d'une page de Rameau.
  if (!['GET', 'HEAD'].includes(method) && request.headers.get('Origin') !== url.origin) {
    throw new HttpError(403, 'Requête refusée.');
  }
  // Lien de connexion : Access demande le code reçu par email avant d'arriver ici, puis on revient à l'appli.
  if (pathname === '/api/auth/login' && method === 'GET') {
    await requireUser(request, env);
    const target = url.searchParams.get('retour') ?? '/';
    const safe = target.startsWith('/') && !target.startsWith('//') && !target.startsWith('/\\') ? target : '/';
    return new Response(null, { status: 302, headers: { Location: new URL(safe, url.origin).href } });
  }
  if (pathname === '/api/me' && method === 'GET') {
    const user = await currentUser(request, env);
    return json({ user: user ? { email: user.email, files: Boolean(env.MEDIA), acts: Boolean(env.AI) } : null });
  }

  const user = await requireUser(request, env);
  if (pathname === '/api/trees') {
    if (method === 'GET') return listTrees(env, user);
    if (method === 'POST') return createTree(request, env, user);
  }
  if (method === 'POST' && pathname === '/api/acts/text') return readAct(request, env, user, 'text');
  if (method === 'POST' && pathname === '/api/acts/facts') return readAct(request, env, user, 'facts');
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
      if (!extra && method === 'POST') return addReader(request, env, user, id);
      if (extra && method === 'DELETE') return removeReader(env, user, id, decodeURIComponent(extra));
    }
    if (section === '/grants' && !extra) {
      if (method === 'POST') return addGrant(request, env, user, id);
      if (method === 'DELETE') return removeGrant(request, env, user, id);
    }
    if (section === '/changes' && method === 'GET') {
      if (!extra) return listChanges(env, user, id);
      if (/^\d{1,12}$/.test(extra)) return readChange(env, user, id, extra);
    }
    if (section === '/files' && extra) {
      if (method === 'GET') return readFile(env, user, id, extra);
      if (method === 'PUT') return putFile(request, env, user, id, extra);
      if (method === 'DELETE') return deleteFile(env, user, id, extra);
    }
    if (section === '/relatives' && !extra && method === 'POST') return addRelative(request, env, user, id);
  }
  throw new HttpError(404, 'Adresse inconnue.');
}

export default {
  async fetch(request, env) {
    const { pathname } = new URL(request.url);
    if (!pathname.startsWith('/api/')) return env.ASSETS.fetch(request);
    try {
      return secure(await route(request, env));
    } catch (error) {
      if (error instanceof HttpError) return secure(json({ error: error.message }, error.status));
      console.error(error);
      return secure(json({ error: 'Erreur du serveur. Réessaie plus tard.' }, 500));
    }
  },
};
