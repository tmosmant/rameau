// Fichier des décès de l'INSEE, par l'API ouverte de matchID (https://matchid.io/link-api). L'API n'autorise pas les pages
// d'un autre site à la lire (pas de CORS, vérifié le 2026-12-23) : le Worker pose la question à leur place.
// Les noms cherchés ne sont ni gardés ni écrits dans les logs.
import { takeAttempt } from './auth.js';
import { HttpError, json, readJson } from './http.js';

const address = 'https://deces.matchid.io/deces/api/v1/search';
const day = 24 * 60 * 60 * 1000;
// Sans jeton, matchID accepte environ une centaine d'appels par adresse IP, partagés par tous les comptes.
const maxPerDay = 60;
const maxName = 80;
const maxResults = 20;

const name = value => typeof value === 'string' && value.trim() && value.length <= maxName ? value.trim() : '';
const years = value => Array.isArray(value) && value.length === 2
  && value.every(year => Number.isInteger(year) && year >= 1800 && year <= 2100) && value[0] <= value[1] ? value.join('-') : '';

export function deathQuery({ lastName, firstName, birth, death }) {
  const params = { lastName: name(lastName), firstName: name(firstName), birthDate: years(birth), deathDate: years(death), size: maxResults };
  if (!params.lastName || !params.birthDate && !params.deathDate) return null;
  return new URLSearchParams(Object.entries(params).filter(([, value]) => value));
}

export async function searchDeaths(request, env, user) {
  const query = deathQuery(await readJson(request));
  if (!query) throw new HttpError(400, 'Requête illisible.');
  if (!await takeAttempt(env, `deaths:${user.id}`, day, maxPerDay)) {
    throw new HttpError(429, 'Tu as cherché beaucoup de décès aujourd’hui. Reviens demain pour les suivants.');
  }
  let status = 0;
  let answer = null;
  try {
    const response = await fetch(`${address}?${query}`, { signal: AbortSignal.timeout(20_000) });
    status = response.status;
    if (response.ok) answer = await response.json();
  } catch { /* Traité comme une réponse vide. */ }
  const persons = answer?.response?.persons;
  if (Array.isArray(persons)) return json({ persons });
  // Un 4xx plutôt qu'un 5xx : une panne chez matchID n'est pas une erreur de Rameau, et n'envoie pas d'alerte.
  console.warn(`Fichier des décès : pas de réponse utilisable (${status})`);
  if ([401, 403, 429].includes(status)) throw new HttpError(429, 'Le fichier des décès reçoit trop de recherches. Réessaie un peu plus tard.');
  throw new HttpError(424, 'Le fichier des décès ne répond pas pour l’instant. Réessaie plus tard.');
}
