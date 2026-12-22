// Sauvegarde hebdomadaire des arbres en ligne : une copie GEDCOM (gzip) dans R2, lancée par les
// Cron Triggers de wrangler.jsonc. Elle complète Time Travel de D1, qui ne remonte qu'à 7 jours.
import { logError } from './http.js';
import { maxBackupBytes } from './limits.js';

const day = 24 * 60 * 60 * 1000;
// Workers Free permet 50 appels à D1 et R2 par passage (3 par arbre) : les arbres restants sont pris
// au passage suivant, quelques minutes plus tard.
export const treesPerRun = 12;
export const versionsPerTree = 4;
const deletedTreeRetention = 30 * day;
// Les passages d'une même nuit ne sauvegardent pas deux fois un arbre modifié entre-temps.
const minimumInterval = 5 * day;

const backupKey = (tree, now) => `sauvegardes/${tree.id}/${new Date(now).toISOString().slice(0, 10)}-r${tree.revision}.ged.gz`;

// Seuls les arbres modifiés depuis leur dernière copie sont repris. Les plus petits passent d'abord :
// un arbre trop lourd pour le temps de calcul gratuit ne bloque pas les autres.
async function treesToBackUp(env, now) {
  const { results } = await env.DB.prepare(`SELECT t.id FROM trees t WHERE NOT EXISTS
      (SELECT 1 FROM tree_backups b WHERE b.tree_id = t.id AND (b.revision >= t.revision OR b.created_at > ?))
    ORDER BY length(t.gedcom), t.id LIMIT ?`).bind(now - minimumInterval, treesPerRun).all();
  return results.map(row => row.id);
}

/** Renvoie la taille de la copie, ou 0 si l'arbre a été supprimé entre-temps. */
async function backUpTree(env, id, now, room) {
  const tree = await env.DB.prepare(`SELECT t.id, t.name, t.people, t.revision, t.gedcom, u.email AS owner
    FROM trees t JOIN users u ON u.id = t.owner_id WHERE t.id = ?`).bind(id).first();
  if (!tree) return 0;
  // Le GEDCOM est déjà compressé dans la base : il est copié tel quel, presque sans calcul.
  const gedcom = new Uint8Array(tree.gedcom);
  if (gedcom.length > room) throw new Error('La place réservée aux sauvegardes dans R2 est pleine.');
  const key = backupKey(tree, now);
  await env.MEDIA.put(key, gedcom, {
    httpMetadata: { contentType: 'application/gzip' },
    // De quoi retrouver à qui rendre un arbre supprimé.
    customMetadata: { name: encodeURIComponent(tree.name), owner: tree.owner, people: String(tree.people), revision: String(tree.revision) },
  });
  await env.DB.prepare('INSERT OR REPLACE INTO tree_backups (key, tree_id, revision, size, created_at) VALUES (?, ?, ?, ?, ?)')
    .bind(key, id, tree.revision, gedcom.length, now).run();
  return gedcom.length;
}

// Garde les dernières versions de chaque arbre, quel que soit leur âge : si les sauvegardes s'arrêtent,
// les anciennes restent. Celles d'un arbre supprimé disparaissent au bout d'un mois.
async function deleteOldBackups(env, now) {
  const { results } = await env.DB.prepare(`SELECT key FROM (
      SELECT key, tree_id, created_at, row_number() OVER (PARTITION BY tree_id ORDER BY created_at DESC, revision DESC) AS position FROM tree_backups
    ) b WHERE position > ? OR (created_at < ? AND NOT EXISTS (SELECT 1 FROM trees t WHERE t.id = b.tree_id)) LIMIT 1000`)
    .bind(versionsPerTree, now - deletedTreeRetention).all();
  if (!results.length) return 0;
  const keys = results.map(row => row.key);
  await env.MEDIA.delete(keys);
  await env.DB.prepare('DELETE FROM tree_backups WHERE key IN (SELECT value FROM json_each(?))').bind(JSON.stringify(keys)).run();
  return keys.length;
}

export async function backUpTrees(env, now = Date.now()) {
  if (!env.MEDIA) throw new Error('Sauvegarde impossible : la liaison R2 MEDIA est absente.');
  const summary = { saved: 0, failed: 0, deleted: 0 };
  let { used } = await env.DB.prepare('SELECT coalesce(sum(size), 0) AS used FROM tree_backups').first();
  for (const id of await treesToBackUp(env, now)) {
    try {
      const size = await backUpTree(env, id, now, maxBackupBytes - used);
      used += size;
      if (size) summary.saved++;
    } catch (error) {
      summary.failed++;
      logError('Sauvegarde impossible', error);
      console.log('Arbre non sauvegardé', id);
    }
  }
  summary.deleted = await deleteOldBackups(env, now);
  console.log('Sauvegarde des arbres', summary);
  return summary;
}
