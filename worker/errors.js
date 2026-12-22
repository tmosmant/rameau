// Erreurs signalées par les navigateurs (src/error-report.js). Elles sont écrites dans les logs, où Cloudflare
// Workers Issues les regroupe et prévient par email (voir « Alertes » dans le README).
import { errorNames, errorPlaces, framePattern, maxFrames } from '../src/error-kinds.js';
import { HttpError, readJson } from './http.js';

const maxBytes = 2000;
const quietTime = 60 * 60 * 1000;
// L'adresse est ouverte à tous, comme l'accueil : on borne ce qu'une personne malveillante peut faire écrire.
const maxKinds = 10;
const recent = new Map();

export async function reportBrowserError(request, now = Date.now()) {
  if (!(Number(request.headers.get('Content-Length')) <= maxBytes)) throw new HttpError(413, 'Requête illisible.');
  const { name, place, at } = await readJson(request) ?? {};
  if (!errorNames.has(name) || !errorPlaces.has(place) || !Array.isArray(at) || at.length > maxFrames
    || !at.every(frame => typeof frame === 'string' && framePattern.test(frame))) throw new HttpError(400, 'Requête illisible.');
  for (const [key, time] of recent) if (time <= now - quietTime) recent.delete(key);
  const kind = `${name} (${place})`;
  if (!recent.has(kind) && recent.size < maxKinds) {
    recent.set(kind, now);
    console.error(`Erreur dans le navigateur : ${kind}`, { at });
  }
  return new Response(null, { status: 204 });
}
