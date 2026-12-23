// Erreurs signalées par les navigateurs (src/error-report.js). Elles sont écrites dans les logs, où Cloudflare
// Workers Issues les regroupe et prévient par email (voir « Alertes » dans le README).
import { errorMessages, errorNames, errorPlaces, framePattern, maxFrames } from '../src/error-kinds.js';
import { HttpError, readJson } from './http.js';

const maxBytes = 2000;
const quietTime = 60 * 60 * 1000;
const day = 24 * quietTime;
// L'adresse est ouverte à tous, comme l'accueil, et chaque genre d'erreur nouveau envoie un email : sans limite, une
// personne malveillante en ferait partir des centaines. Le compte est dans D1, commun à toutes les instances du Worker.
const maxKindsPerDay = 5;
const recent = new Map();

/** Un genre déjà admis depuis moins d'un jour le reste ; un nouveau prend une des places du jour. */
async function admit(env, kind, now) {
  const { meta } = await env.DB.prepare(`INSERT INTO auth_attempts (key, count, window_start) SELECT ?1, 1, ?2
    WHERE (SELECT count(*) FROM auth_attempts WHERE key > 'error:' AND key < 'error;' AND window_start > ?3 AND key <> ?1) < ?4
    ON CONFLICT (key) DO UPDATE SET count = count + 1, window_start = CASE WHEN window_start > ?3 THEN window_start ELSE ?2 END`)
    .bind(`error:${kind}`, now, now - day, maxKindsPerDay).run();
  return meta.changes === 1;
}

export async function reportBrowserError(request, env, now = Date.now()) {
  if (!(Number(request.headers.get('Content-Length')) <= maxBytes)) throw new HttpError(413, 'Requête illisible.');
  const { name, place, at, message } = await readJson(request);
  if (!errorNames.has(name) || !errorPlaces.has(place) || !Array.isArray(at) || at.length > maxFrames
    || !at.every(frame => typeof frame === 'string' && framePattern.test(frame))
    || message !== undefined && !errorMessages.has(message)) throw new HttpError(400, 'Requête illisible.');
  for (const [key, time] of recent) if (time <= now - quietTime) recent.delete(key);
  // Une page ouverte avant cette version n'envoie pas de message.
  const kind = `${name} (${place})${message ? ` : ${message}` : ''}`;
  if (!recent.has(kind)) {
    recent.set(kind, now);
    if (await admit(env, kind, now)) console.error(`Erreur dans le navigateur : ${kind}`, { at });
    else console.warn(`Erreur dans le navigateur, sans alerte : ${kind}`, { at });
  }
  return new Response(null, { status: 204 });
}
