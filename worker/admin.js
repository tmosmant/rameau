// Tableau de bord de l'administrateur : qui utilise Rameau, et la place prise. Des nombres et des dates seulement :
// ni le nom ni le contenu des arbres ne sont lus.
import { sessionLifetime } from './auth.js';
import { HttpError, json } from './http.js';
import { maxDatabaseBytes, maxTotalFileBytes } from './limits.js';

const hour = 60 * 60 * 1000;
/** Jours montrés par le tableau de bord. */
export const activityDays = 30;

/** L'adresse vient du secret ADMIN_EMAIL (le dépôt est public) : sans lui, il n'y a pas d'administrateur. */
export function isAdmin(env, user) {
  const email = String(env.ADMIN_EMAIL ?? '').trim().toLowerCase();
  // N'importe qui peut s'inscrire avec une adresse sans la prouver.
  return Boolean(email && user?.verified && user.email === email);
}

export async function readDashboard(env, user, now = Date.now()) {
  // Même réponse que pour une adresse qui n'existe pas.
  if (!isAdmin(env, user)) throw new HttpError(404, 'Adresse inconnue.');
  // Un jour de plus : le navigateur compte les jours dans son fuseau horaire.
  const since = Math.floor(now / hour) - (activityDays + 1) * 24;
  const all = async (sql, ...values) => (await env.DB.prepare(sql).bind(...values).all()).results;
  const [accounts, activity, shares, [files], [backups], { meta }] = await Promise.all([
    // Une session se prolonge à l'usage, une fois par heure au plus : sa fin donne la dernière visite, à une heure près.
    // Un arbre importé n'a pas toujours de modification dans l'historique : sa création compte aussi.
    all(`SELECT u.email, u.created_at AS createdAt, u.email_verified_at IS NOT NULL AS verified,
        coalesce(t.trees, 0) AS trees, coalesce(t.people, 0) AS people,
        nullif(max(coalesce(t.created, 0), coalesce(c.last, 0)), 0) AS changedAt,
        max(u.created_at, coalesce(s.seen, 0), coalesce(t.created, 0), coalesce(c.last, 0)) AS seenAt
      FROM users u
      LEFT JOIN (SELECT owner_id, count(*) AS trees, sum(people) AS people, max(created_at) AS created FROM trees GROUP BY owner_id) t ON t.owner_id = u.id
      LEFT JOIN (SELECT author, max(created_at) AS last FROM tree_changes GROUP BY author) c ON c.author = u.email
      LEFT JOIN (SELECT user_id, max(expires_at) - ? AS seen FROM sessions GROUP BY user_id) s ON s.user_id = u.id
      ORDER BY seenAt DESC`, sessionLifetime),
    all('SELECT hour, author, action, changes FROM activity WHERE hour >= ? ORDER BY hour', since),
    all('SELECT role, count(*) AS count FROM tree_shares GROUP BY role'),
    all('SELECT count(*) AS count, coalesce(sum(size), 0) AS bytes FROM tree_files'),
    all('SELECT max(created_at) AS last FROM tree_backups'),
    env.DB.prepare('SELECT 1').run(),
  ]);
  return json({
    now, days: activityDays, activity,
    accounts: accounts.map(account => ({ ...account, verified: Boolean(account.verified) })),
    shares: Object.fromEntries(shares.map(({ role, count }) => [role, count])),
    storage: { database: meta.size_after, maxDatabase: maxDatabaseBytes, files: files.bytes, fileCount: files.count, maxFiles: maxTotalFileBytes, lastBackup: backups.last },
  });
}
