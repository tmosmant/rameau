// Petits outils HTTP partagés par l'API.

export class HttpError extends Error {
  constructor(status, message, extra = {}) {
    super(message);
    this.status = status;
    this.extra = extra;
  }
}

// Ce qui est écrit au niveau « error » part dans une alerte (voir « Alertes » dans le README). Le message d'une
// SyntaxError cite le texte illisible, qui peut être un arbre ou un acte : seul l'endroit est gardé.
export function logError(label, error) {
  // Un seul texte : avec l'erreur en second argument, Cloudflare oublie le libellé, que l'email d'alerte explique.
  if (!(error instanceof SyntaxError)) return console.error(`${label} : ${error?.stack ?? error}`);
  const frames = String(error.stack).split('\n').filter(line => /^\s+at /.test(line));
  console.error([`${label} : SyntaxError`, ...frames].join('\n'));
}

export const json = (body, status = 200, headers = {}) => new Response(JSON.stringify(body), {
  status,
  headers: { 'Content-Type': 'application/json; charset=utf-8', ...headers },
});

export function secure(response) {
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

export async function readJson(request) {
  if (!request.headers.get('Content-Type')?.startsWith('application/json')) {
    throw new HttpError(415, 'Requête attendue en JSON.');
  }
  let body;
  try {
    body = await request.json();
  } catch {
    // Traité comme un contenu vide.
  }
  if (body === null || typeof body !== 'object') throw new HttpError(400, 'Requête illisible.');
  return body;
}

export function cookieValue(request, name) {
  for (const part of (request.headers.get('Cookie') ?? '').split(';')) {
    const [key, ...rest] = part.trim().split('=');
    if (key === name) return rest.join('=');
  }
  return null;
}

/** Same-origin path to go back to after a redirect, or "/". */
export function safeReturn(value) {
  const target = String(value ?? '/');
  // Un navigateur ignore les tabulations et retours à la ligne : « /⇥/autre.site » mènerait ailleurs.
  return /^\/(?![/\\])/.test(target) && !/[\x00-\x1f]/.test(target) ? target : '/';
}
