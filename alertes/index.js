// Worker « rameau-alertes » : reçoit les alertes de Cloudflare (webhook) et les envoie par email depuis alerte@rameau.org.
// Les emails d'alerte de Cloudflare n'arrivaient pas. Il est séparé de Rameau pour prévenir même quand Rameau ne démarre plus.
// Secrets : SECRET (partagé avec le webhook) et TO (adresse vérifiée dans Email Routing). Voir « Alertes » dans le README.

import { errorLines, explain } from './explain.js';

async function sameText(given, expected) {
  const digest = text => crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)).then(bytes => new Uint8Array(bytes));
  const [a, b] = await Promise.all([digest(given), digest(expected)]);
  return a.reduce((different, byte, index) => different | byte ^ b[index], 0) === 0;
}

const week = 7 * 24 * 60 * 60 * 1000;
const time = value => new Date(value).toLocaleString('fr-FR', { timeZone: 'Europe/Paris', dateStyle: 'long', timeStyle: 'short' });

// Des robots cherchent des fichiers secrets sur tous les sites. « low risk » : Cloudflare n'a pas vu le Worker transmettre
// la demande ailleurs. Ces passages restent dans le tableau de bord ; un risque plus élevé part toujours par email.
const harmlessScan = /^Potential vulnerability scan · .+ · low risk$/;

/** L'email d'une alerte : { subject, text }, ou null s'il n'y a rien à envoyer (message d'essai du webhook, robot sans danger). */
export function alertEmail(alert) {
  const issue = alert?.data?.issue;
  if (!issue || harmlessScan.test(issue.title)) return null;
  const title = String(issue.title).replace(/ \{"at":.*$/, '').replace(/\s+/g, ' ').slice(0, 200);
  const { summary, details } = explain(title);
  const [first, last] = [issue.first_observed ?? issue.last_observed, issue.last_observed];
  const back = new Date(last) - new Date(first) > week;
  const count = Number(issue.count);
  return {
    subject: `Rameau : ${summary}`.slice(0, 150),
    text: `${details}

${back ? `Ce problème était déjà apparu le ${time(first)}. Il est revenu le ${time(last)}, après au moins 7 jours de calme.` : `C’est la première fois que ce problème apparaît. Il date du ${time(last)}.`} ${count > 1 ? `Il a été compté ${count} fois en tout.` : 'Il a été compté une seule fois.'}

${errorLines(title).map(([name, value]) => `${name} : ${value}`).join('\n')}
Numéro : ${issue.id}
Détails, gardés 7 jours : https://dash.cloudflare.com/?to=/:account/workers/services/view/rameau/production/issues?status=active
`,
  };
}

export default {
  async fetch(request, env) {
    if (request.method !== 'POST' || !await sameText(request.headers.get('cf-webhook-auth') ?? '', env.SECRET)) return new Response(null, { status: 404 });
    const email = alertEmail(await request.json());
    // Un échec répond 500 : Cloudflare voit que l'alerte n'est pas partie.
    if (email) await env.EMAIL.send({ from: { email: 'alerte@rameau.org', name: 'Alerte Rameau' }, to: env.TO, ...email });
    return new Response('ok');
  },
};
