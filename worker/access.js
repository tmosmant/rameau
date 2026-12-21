// Identité vérifiée par Cloudflare Access.
// Access place devant /api/* une page de connexion (code à usage unique reçu par email) puis
// transmet un jeton signé (JWT) dans l'en-tête Cf-Access-Jwt-Assertion. Le Worker vérifie
// la signature, l'audience et l'expiration avant de faire confiance à l'adresse email.

const certificateCache = new Map();
const certificateLifetime = 60 * 60 * 1000;

function base64UrlBytes(text) {
  const base64 = text.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(text.length / 4) * 4, '=');
  return Uint8Array.from(atob(base64), char => char.charCodeAt(0));
}

const decodeJson = text => JSON.parse(new TextDecoder().decode(base64UrlBytes(text)));

async function signingKeys(teamDomain) {
  const cached = certificateCache.get(teamDomain);
  if (cached && cached.expires > Date.now()) return cached.keys;
  const response = await fetch(`https://${teamDomain}/cdn-cgi/access/certs`);
  if (!response.ok) throw new Error(`Certificats Access indisponibles (${response.status})`);
  const { keys } = await response.json();
  certificateCache.set(teamDomain, { keys, expires: Date.now() + certificateLifetime });
  return keys;
}

function cookieValue(request, name) {
  for (const part of (request.headers.get('Cookie') ?? '').split(';')) {
    const [key, ...rest] = part.trim().split('=');
    if (key === name) return rest.join('=');
  }
  return null;
}

/** Adresse email vérifiée, ou null si la requête n'a pas de jeton Access valide. */
export async function accessEmail(request, env) {
  const host = new URL(request.url).hostname;
  // Seulement pour `wrangler dev` sur ta machine, où Access n'est pas devant le Worker.
  if (env.DEV_ACCESS_EMAIL && (host === 'localhost' || host === '127.0.0.1')) return env.DEV_ACCESS_EMAIL.toLowerCase();
  if (!env.ACCESS_TEAM_DOMAIN || !env.ACCESS_AUD) return null;
  const token = request.headers.get('Cf-Access-Jwt-Assertion') ?? cookieValue(request, 'CF_Authorization');
  const parts = token?.split('.');
  if (parts?.length !== 3) return null;
  try {
    const header = decodeJson(parts[0]);
    const payload = decodeJson(parts[1]);
    if (header.alg !== 'RS256') return null;
    const now = Date.now() / 1000;
    const audiences = Array.isArray(payload.aud) ? payload.aud : [payload.aud];
    if (!audiences.includes(env.ACCESS_AUD) || payload.iss !== `https://${env.ACCESS_TEAM_DOMAIN}`) return null;
    if (!(payload.exp > now) || (payload.nbf && payload.nbf > now + 60)) return null;
    if (typeof payload.email !== 'string' || !payload.email.includes('@')) return null;
    let keys = await signingKeys(env.ACCESS_TEAM_DOMAIN);
    let jwk = keys.find(key => key.kid === header.kid);
    if (!jwk) {
      // Access renouvelle ses clés : on les recharge une fois avant de refuser.
      certificateCache.delete(env.ACCESS_TEAM_DOMAIN);
      keys = await signingKeys(env.ACCESS_TEAM_DOMAIN);
      jwk = keys.find(key => key.kid === header.kid);
    }
    if (!jwk) return null;
    const key = await crypto.subtle.importKey('jwk', jwk, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
    const valid = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, base64UrlBytes(parts[2]),
      new TextEncoder().encode(`${parts[0]}.${parts[1]}`));
    return valid ? payload.email.trim().toLowerCase() : null;
  } catch (error) {
    console.error('Jeton Access illisible', error);
    return null;
  }
}
