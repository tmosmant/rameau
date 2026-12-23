// API de Rameau : comptes (email et mot de passe, voir auth.js), arbres enregistrés dans D1,
// partage en lecture seule et écriture limitée à une fiche, photos et documents dans R2.
// Les ressources statiques (dist/) sont servies par Cloudflare ; seul /api/* passe par ce Worker.
import { buildProject, isConfidential, parseGedcom } from '../src/gedcom.js';
import { exportGedcom, savePerson } from '../src/person-editor.js';
import { changeActions, diffRecords, historyLimit } from '../src/history.js';
import { planLink } from '../src/kinship.js';
import { fileExtension, maxFileBytes, mediaNamePattern, mediaTypes, storedNames } from '../src/media.js';
import { hasConfidential, shareableCopy } from '../src/share-export.js';
import { authRoute, currentUser, forgetAttempts, requireUser, withSession } from './auth.js';
import { HttpError, json, logError, normalizeEmail, readJson, secure } from './http.js';
import { searchDeaths } from './deaths.js';
import { reportBrowserError } from './errors.js';
import { backUpTrees } from './backups.js';
import { maxPreviewFileBytes, maxTotalFileBytes } from './limits.js';
import { explainFailure, extract, extractionInput, readingInput, transcribe } from './acts.js';

// D1 refuse une valeur de plus de 2 Mo : on garde de la marge.
const maxStoredBytes = 1_900_000;
const maxSharesPerTree = 100;
const maxAccountFileBytes = 1_000_000_000;
// Une ligne de tree_files sans type est une place réservée : l'envoi vers R2 n'est pas terminé.
const uploading = '';
const uploadTimeout = 5 * 60 * 1000;
// La base D1 gratuite s'arrête à 500 Mo pour tout le monde : chaque compte a sa part, et les nouveaux
// arbres sont refusés avant la fin pour que ceux qui existent puissent encore être enregistrés.
const maxTreesPerAccount = 20;
const maxAccountTreeBytes = 15_000_000;
const maxAccountHistoryBytes = 10_000_000;
const maxDatabaseBytes = 400_000_000;
const maxGrantsPerTree = 500;
// Chaque acte demande deux appels à l'IA (lecture, puis extraction) : de quoi lire une vingtaine d'actes par jour.
const maxActCalls = 40;
const relativeRoles = new Set(['parent', 'child']);
const personFields = ['given', 'surname', 'suffix', 'sex', 'birthDate', 'birthPlace', 'deathDate', 'deathPlace', 'job', 'residence', 'note'];

// --- Arbres ------------------------------------------------------------------

const treeColumns = 't.id, t.name, t.people, t.revision, t.updated_at AS updatedAt';

async function treeAccess(env, user, id) {
  const tree = await env.DB.prepare(`SELECT ${treeColumns}, t.owner_id, u.email AS owner FROM trees t JOIN users u ON u.id = t.owner_id WHERE t.id = ?`)
    .bind(id).first();
  if (!tree) return null;
  const { owner_id: ownerId, people, ...meta } = tree;
  if (ownerId === user.id) return { ...meta, people, role: 'owner', nodes: [] };
  // Un invité ne reçoit pas le nombre de fiches : il compterait celles qui lui sont cachées.
  // Les partages se font par adresse : il faut l'avoir prouvée (code reçu par email) pour en profiter.
  if (!user.verified) return null;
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
    env.DB.prepare(`SELECT t.id, t.name, t.revision, t.updated_at AS updatedAt, u.email AS owner,
        (SELECT count(*) FROM node_grants g WHERE g.tree_id = t.id AND g.email = ?1) AS nodes
      FROM trees t JOIN users u ON u.id = t.owner_id
      WHERE t.owner_id <> ?2 AND t.id IN (SELECT tree_id FROM tree_shares WHERE email = ?1 UNION SELECT tree_id FROM node_grants WHERE email = ?1)
      ORDER BY t.updated_at DESC`).bind(user.email, user.id).all(),
  ]);
  // Sans adresse prouvée, on dit seulement combien d'arbres attendent la confirmation.
  if (!user.verified) return json({ owned: owned.results, shared: [], waiting: shared.results.length });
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
  const { meta } = await env.DB.prepare('SELECT 1').run();
  if (meta.size_after > maxDatabaseBytes) throw new HttpError(507, 'L’espace des arbres en ligne de Rameau est plein. Ton arbre peut rester sur cet appareil.');
  // Les limites sont vérifiées par l'écriture elle-même : des envois simultanés ne les dépassent pas.
  const [created] = await env.DB.batch([
    env.DB.prepare(`INSERT INTO trees (id, owner_id, name, people, revision, gedcom, created_at, updated_at)
      SELECT ?1, ?2, ?3, ?4, 1, ?5, ?6, ?6 FROM (SELECT count(*) AS trees, coalesce(sum(length(gedcom)), 0) AS bytes FROM trees WHERE owner_id = ?2)
      WHERE trees < ?7 AND bytes + ?8 <= ?9`)
      .bind(id, user.id, name, peopleCount(url.searchParams.get('people')), gedcom, now, maxTreesPerAccount, gedcom.length, maxAccountTreeBytes),
    ...entry ? [
      env.DB.prepare(`INSERT INTO tree_changes (tree_id, revision, author, action, subject, undoes, change, created_at)
        SELECT id, 1, ?, ?, ?, ?, ?, ? FROM trees WHERE id = ?`).bind(user.email, entry.action, entry.subject, entry.undoes, entry.change, now, id),
      trimHistory(env, id),
    ] : [],
  ]);
  if (!created.meta.changes) {
    throw new HttpError(413, `Ton compte a atteint sa limite d’arbres en ligne (${maxTreesPerAccount} arbres ou ${maxAccountTreeBytes / 1_000_000} Mo). Supprimes-en un avant d’en ajouter.`);
  }
  return json(await requireTree(env, user, id), 201);
}

async function readTreeGedcom(env, user, id) {
  const tree = await requireTree(env, user, id);
  let gedcom;
  let revision;
  if (tree.role === 'owner') {
    const row = await env.DB.prepare('SELECT gedcom, revision FROM trees WHERE id = ?').bind(id).first();
    [gedcom, revision] = [new Uint8Array(row.gedcom), row.revision];
  } else {
    const copy = await guestCopy(env, id);
    ({ gedcom, revision } = copy);
    if (copy.hidden) tree.nodes = tree.nodes.filter(person => !copy.hidden.has(person));
  }
  return new Response(gedcom, {
    headers: { 'Content-Type': 'application/gzip', 'X-Revision': String(revision), 'X-Tree': encodeURIComponent(JSON.stringify(tree)) },
  });
}

// --- Données confidentielles ---------------------------------------------------

// Ce que le fichier marque confidentiel (RESN) ne quitte jamais le serveur pour un invité, même s'il
// peut compléter une fiche. Préparer sa copie coûte du calcul : les dernières restent en mémoire.
const guestCopies = new Map();
const keptGuestCopies = 4;

/** { gedcom, revision, hidden, files } : hidden (fiches retirées) et files (fichiers visibles) sont null si rien n'est caché. */
async function guestCopy(env, id) {
  const version = await env.DB.prepare('SELECT revision, updated_at FROM trees WHERE id = ?').bind(id).first();
  const known = version && guestCopies.get(`${id} ${version.revision} ${version.updated_at}`);
  if (known) return known;
  const row = await env.DB.prepare('SELECT gedcom, revision, updated_at FROM trees WHERE id = ?').bind(id).first();
  if (!row) throw new HttpError(404, 'Cet arbre est introuvable.');
  const copy = await withoutConfidential(new Uint8Array(row.gedcom), row.revision);
  guestCopies.set(`${id} ${row.revision} ${row.updated_at}`, copy);
  if (guestCopies.size > keptGuestCopies) guestCopies.delete(guestCopies.keys().next().value);
  return copy;
}

async function withoutConfidential(gedcom, revision) {
  const whole = { gedcom, revision, hidden: null, files: null };
  const text = await gunzip(gedcom);
  // La plupart des arbres n'ont aucune marque : inutile alors de les analyser.
  if (!/RESN/i.test(text)) return whole;
  const project = parseGedcom(text);
  if (!hasConfidential(project)) return whole;
  const visible = buildProject(shareableCopy(project).roots);
  if (!visible.people.size) throw new HttpError(403, 'Toutes les fiches de cet arbre sont confidentielles : son propriétaire est seul à les voir.');
  return {
    gedcom: await gzip(exportGedcom(visible)), revision,
    hidden: new Set([...project.people.keys()].filter(person => !visible.people.has(person))),
    files: storedNames(visible),
  };
}

/**
 * Où un invité ajoute une personne, d'après ce qu'il voit. Le lien est ensuite appliqué à l'arbre
 * complet : rien de ce qui lui est caché n'est perdu, et aucun message n'en révèle le contenu.
 */
function guestLink(project, request) {
  if (!hasConfidential(project)) return request;
  if (isConfidential(project.people.get(request.anchorId)?.node ?? { children: [] })) throw new HttpError(403, 'Tu ne peux pas compléter cette fiche.');
  const seen = planLink(buildProject(shareableCopy(project).roots), request);
  if (seen.error) throw new HttpError(400, seen.error);
  const link = { ...request, familyId: seen.familyId ?? '', newFamily: !seen.familyId };
  const plan = planLink(project, link);
  // Des parents cachés occupent déjà la place : l'invité ne peut pas le savoir.
  if (plan.error || plan.familyId !== seen.familyId) {
    throw new HttpError(400, 'Cette fiche ne peut pas être complétée ainsi. Demande à la personne qui partage l’arbre.');
  }
  return link;
}

// Au-delà de sa part, un compte oublie ses modifications les plus anciennes, tous arbres confondus.
const trimHistory = (env, id) => env.DB.prepare(`DELETE FROM tree_changes WHERE rowid IN (SELECT entry FROM (
    SELECT c.rowid AS entry, sum(length(c.change)) OVER (ORDER BY c.created_at DESC, c.rowid DESC) AS used
    FROM tree_changes c JOIN trees t ON t.id = c.tree_id WHERE t.owner_id = (SELECT owner_id FROM trees WHERE id = ?)
  ) WHERE used > ?)`).bind(id, maxAccountHistoryBytes);

// Un arbre ne peut grossir que dans la part de son propriétaire ; il peut toujours rétrécir.
const fitsAccount = `(length(trees.gedcom) >= ? OR
  ? + (SELECT coalesce(sum(length(o.gedcom)), 0) FROM trees o WHERE o.owner_id = trees.owner_id AND o.id <> trees.id) <= ?)`;

// Remplace le contenu d'un arbre si personne ne l'a changé entre-temps, et note la modification dans
// l'historique. Tout passe dans une seule transaction : l'historique est écrit avant l'arbre, tant que
// la révision attendue est encore celle de l'arbre. Renvoie false si elle ne l'est plus.
async function writeTree(env, user, id, revision, gedcom, people, entry) {
  const now = Date.now();
  const size = [gedcom.length, gedcom.length, maxAccountTreeBytes];
  const results = await env.DB.batch([
    ...entry ? [
      env.DB.prepare(`INSERT INTO tree_changes (tree_id, revision, author, action, subject, undoes, change, created_at)
        SELECT id, revision + 1, ?, ?, ?, ?, ?, ? FROM trees WHERE id = ? AND revision = ? AND ${fitsAccount}`)
        .bind(user.email, entry.action, entry.subject, entry.undoes, entry.change, now, id, revision, ...size),
      env.DB.prepare(`DELETE FROM tree_changes WHERE tree_id = ?1 AND revision NOT IN
        (SELECT revision FROM tree_changes WHERE tree_id = ?1 ORDER BY revision DESC LIMIT ?2)`).bind(id, historyLimit),
      trimHistory(env, id),
    ] : [],
    env.DB.prepare(`UPDATE trees SET gedcom = ?, people = ?, revision = revision + 1, updated_at = ? WHERE id = ? AND revision = ? AND ${fitsAccount}`)
      .bind(gedcom, people, now, id, revision, ...size),
  ]);
  if (results.at(-1).meta.changes) return true;
  const current = await env.DB.prepare('SELECT revision FROM trees WHERE id = ?').bind(id).first();
  if (current?.revision === revision) throw new HttpError(413, `Les arbres en ligne de ce compte ont atteint ${maxAccountTreeBytes / 1_000_000} Mo. Supprimes-en un avant de continuer.`);
  return false;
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
  // Tant qu'un fichier est compté, l'arbre reste : sinon ce fichier resterait dans R2 sans être compté.
  // Partages, droits et historique partent avec l'arbre (ON DELETE CASCADE).
  const { meta } = await env.DB.prepare('DELETE FROM trees WHERE id = ?1 AND NOT EXISTS (SELECT 1 FROM tree_files WHERE tree_id = ?1)').bind(id).run();
  if (!meta.changes) throw uploadInProgress();
  return new Response(null, { status: 204 });
}

// --- Photos et documents -------------------------------------------------------

// Sans R2 (liaison MEDIA absente), Rameau marche comme avant, sans photos en ligne.
function requireFiles(env, name) {
  if (!env.MEDIA) throw new HttpError(503, 'Les photos ne sont pas encore disponibles pour les arbres en ligne.');
  if (!mediaNamePattern.test(name)) throw new HttpError(400, 'Nom de fichier invalide.');
}

const fileKey = (id, name) => `${id}/${name}`;
const fileRow = (env, id, name) => env.DB.prepare('SELECT name, type, created_at FROM tree_files WHERE tree_id = ? AND name = ?').bind(id, name).first();
const uploadInProgress = () => new HttpError(423, 'Une photo est encore en cours d’envoi. Réessaie dans quelques minutes.');
// Un envoi interrompu ne se termine jamais : passé ce délai, sa place peut être libérée.
const isUploading = row => row.type === uploading && row.created_at > Date.now() - uploadTimeout;

// Le fichier est effacé de R2 avant de ne plus être compté : en cas d'échec, il reste compté.
// La date distingue un fichier renvoyé entre-temps sous le même nom.
async function eraseFiles(env, id, rows) {
  // R2 supprime au plus 1 000 objets par appel.
  for (let start = 0; start < rows.length; start += 1000) {
    const part = rows.slice(start, start + 1000);
    await env.MEDIA.delete(part.map(row => fileKey(id, row.name)));
    await env.DB.prepare("DELETE FROM tree_files WHERE tree_id = ? AND name || ' ' || created_at IN (SELECT value FROM json_each(?))")
      .bind(id, JSON.stringify(part.map(row => `${row.name} ${row.created_at}`))).run();
  }
}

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
  // La place est réservée en une seule écriture : des envois simultanés ne dépassent pas les limites.
  const now = Date.now();
  const reserved = await env.DB.prepare(`INSERT INTO tree_files (tree_id, name, type, size, created_at)
    SELECT ?1, ?2, ?3, ?4, ?5 FROM (SELECT coalesce(sum(f.size), 0) AS total, coalesce(sum(CASE WHEN t.owner_id = ?6 THEN f.size END), 0) AS account
      FROM tree_files f JOIN trees t ON t.id = f.tree_id)
    WHERE account + ?4 <= ?7 AND total + ?4 <= ?8 ON CONFLICT DO NOTHING`)
    .bind(id, name, uploading, bytes.length, now, user.id, maxAccountFileBytes, env.PREVIEW ? maxPreviewFileBytes : maxTotalFileBytes).run();
  if (!reserved.meta.changes) {
    if (await fileRow(env, id, name)) throw new HttpError(400, 'Ce fichier existe déjà.');
    const account = await env.DB.prepare('SELECT coalesce(sum(f.size), 0) AS size FROM tree_files f JOIN trees t ON t.id = f.tree_id WHERE t.owner_id = ?').bind(user.id).first();
    if (account.size + bytes.length > maxAccountFileBytes) throw new HttpError(413, 'Ton compte a atteint 1 Go de photos et documents. Supprimes-en avant d’en ajouter.');
    throw new HttpError(507, 'L’espace de stockage des photos de Rameau est plein.');
  }
  try {
    await env.MEDIA.put(fileKey(id, name), bytes);
  } catch (error) {
    await eraseFiles(env, id, [{ name, created_at: now }]);
    throw error;
  }
  const stored = await env.DB.prepare('UPDATE tree_files SET type = ? WHERE tree_id = ? AND name = ? AND created_at = ?').bind(mediaTypes[extension], id, name, now).run();
  if (!stored.meta.changes) {
    // Envoi si long que sa place a été libérée entre-temps.
    await env.MEDIA.delete(fileKey(id, name));
    throw new HttpError(408, 'L’envoi a pris trop de temps. Réessaie.');
  }
  return json({ name }, 201);
}

async function readFile(env, user, id, name) {
  requireFiles(env, name);
  const tree = await requireTree(env, user, id);
  if (tree.role !== 'owner') {
    const { files } = await guestCopy(env, id);
    if (files && !files.has(name)) throw new HttpError(404, 'Ce fichier est introuvable.');
  }
  const row = await fileRow(env, id, name);
  const file = row?.type && await env.MEDIA.get(fileKey(id, name));
  if (!file) throw new HttpError(404, 'Ce fichier est introuvable.');
  return new Response(file.body, {
    headers: { 'Content-Type': row.type, 'Content-Disposition': 'attachment', 'Content-Security-Policy': "default-src 'none'; sandbox" },
  });
}

async function deleteFile(env, user, id, name) {
  requireFiles(env, name);
  await requireTree(env, user, id, true);
  const row = await fileRow(env, id, name);
  if (row && isUploading(row)) throw uploadInProgress();
  if (row) await eraseFiles(env, id, [row]);
  return new Response(null, { status: 204 });
}

async function deleteAllFiles(env, id) {
  if (!env.MEDIA) return;
  const { results } = await env.DB.prepare('SELECT name, type, created_at FROM tree_files WHERE tree_id = ?').bind(id).all();
  await eraseFiles(env, id, results.filter(row => !isUploading(row)));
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
  if (isConfidential(project.people.get(person).node)) throw new HttpError(400, 'Cette fiche est confidentielle : les invités ne la voient pas.');
  const existing = await env.DB.prepare('SELECT 1 AS found FROM node_grants WHERE tree_id = ? AND email = ? AND person_id = ?')
    .bind(id, email, person).first();
  if (!existing) {
    const known = await env.DB.prepare(`SELECT 1 AS found FROM tree_shares WHERE tree_id = ?1 AND email = ?2
      UNION SELECT 1 FROM node_grants WHERE tree_id = ?1 AND email = ?2`).bind(id, email).first();
    if (!known && await countShares(env, id) >= maxSharesPerTree) throw new HttpError(400, 'Cet arbre est déjà partagé avec trop de personnes.');
    const grants = await env.DB.prepare('SELECT count(*) AS total FROM node_grants WHERE tree_id = ?').bind(id).first();
    if (grants.total >= maxGrantsPerTree) throw new HttpError(400, 'Trop de fiches de cet arbre sont déjà ouvertes à la modification.');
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
    const link = tree.role === 'owner' ? { anchorId, role, familyId } : guestLink(project, { anchorId, role, familyId });
    const plan = planLink(project, link);
    if (plan.error) throw new HttpError(400, plan.error);
    let saved;
    try {
      saved = savePerson(project, null, fields, link);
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
    const { status, message } = explainFailure(error);
    // Le quota gratuit épuisé est prévu : inutile d'en faire une alerte.
    if (status === 429) console.warn('Lecture d’acte refusée : quota gratuit du jour épuisé.');
    else logError('Lecture d’acte impossible', error);
    throw new HttpError(status, message);
  }
}

async function readAct(request, env, user, step) {
  if (!env.AI) throw new HttpError(503, 'La lecture d’actes n’est pas disponible.');
  const body = await readJson(request);
  if (step === 'text') {
    const input = readingInput(body);
    if (!input) throw new HttpError(400, 'Document illisible : dépose une à quatre pages en photo ou en PDF.');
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
  if (pathname === '/api/errors' && method === 'POST') return reportBrowserError(request, env);
  const auth = await authRoute(request, env, url);
  if (auth) return auth;
  if (pathname === '/api/me' && method === 'GET') {
    const user = await currentUser(request, env);
    return json({ user: user ? { email: user.email, verified: user.verified, files: Boolean(env.MEDIA), acts: Boolean(env.AI) } : null });
  }

  const user = await requireUser(request, env);
  if (pathname === '/api/trees') {
    if (method === 'GET') return listTrees(env, user);
    if (method === 'POST') return createTree(request, env, user);
  }
  if (method === 'POST' && pathname === '/api/acts/text') return readAct(request, env, user, 'text');
  if (method === 'POST' && pathname === '/api/acts/facts') return readAct(request, env, user, 'facts');
  if (method === 'POST' && pathname === '/api/deaths') return searchDeaths(request, env, user);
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
      // L'adresse vient dans le corps : une URL se retrouve dans les logs et les alertes.
      if (!extra && method === 'DELETE') return removeReader(env, user, id, (await readJson(request)).email);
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
      return secure(withSession(request, await route(request, env)));
    } catch (error) {
      if (error instanceof HttpError) return secure(json({ error: error.message, ...error.extra }, error.status));
      logError('Erreur du serveur', error);
      return secure(json({ error: 'Erreur du serveur. Réessaie plus tard.' }, 500));
    }
  },
  async scheduled(controller, env) {
    await backUpTrees(env, controller.scheduledTime);
    await forgetAttempts(env, controller.scheduledTime);
  },
};
