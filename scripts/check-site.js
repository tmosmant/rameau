import { readFile } from 'node:fs/promises';
import { setTimeout as wait } from 'node:timers/promises';

const production = 'https://rameau.mosmant.fr/';
const deployed = process.argv[2] === '--deployed';
const retry = deployed || process.argv[2] === '--retry';
const base = new URL(retry ? production : process.argv[2] ?? production);
const expected = deployed ? assets(await readFile(new URL('../dist/index.html', import.meta.url), 'utf8')) : null;

function assets(html) {
  return {
    script: html.match(/<script[^>]+src="([^"]+)"/)?.[1],
    style: html.match(/<link[^>]+rel="stylesheet"[^>]+href="([^"]+)"/)?.[1],
  };
}

async function request(path, type) {
  const url = new URL(path, base);
  if (url.origin !== base.origin) throw new Error(`Ressource hors du domaine : ${url}`);
  const response = await fetch(url, { signal: AbortSignal.timeout(10_000), redirect: 'error' });
  if (!response.ok || !response.headers.get('content-type')?.includes(type)) {
    throw new Error(`${url.pathname} : HTTP ${response.status}, type ${response.headers.get('content-type')}`);
  }
  return response;
}

async function check() {
  const [home, welcome] = await Promise.all(['/', '/bienvenue'].map(path => request(path, 'text/html')));
  if (!home.headers.get('content-security-policy')) throw new Error('En-tête CSP manquant.');
  const [html, route] = await Promise.all([home.text(), welcome.text()]);
  const { script, style } = assets(html);
  if (!html.includes('<div id="app">') || !script || !style || assets(route).script !== script) {
    throw new Error('La page d’accueil et la route /bienvenue doivent servir la même application.');
  }
  if (expected && (expected.script !== script || expected.style !== style)) throw new Error('Le nouveau build n’est pas encore servi.');
  const resources = await Promise.all([request(script, 'javascript'), request(style, 'text/css'), request('/sw.js', 'javascript')]);
  await Promise.all(resources.map(response => response.body.cancel()));
}

for (let attempt = 1; ; attempt++) {
  try {
    await check();
    console.log(`Rameau répond sur ${base.origin}, routes et ressources comprises.`);
    break;
  } catch (error) {
    if (attempt === (retry ? 12 : 1)) throw error;
    await wait(5_000);
  }
}
