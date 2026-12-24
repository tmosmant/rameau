// Quotas gratuits de Cloudflare, pour le tableau de bord de l'administrateur. Ils sont communs à tous les projets du
// compte Cloudflare : la part de Rameau (site et aperçus de PR) est donnée à côté du total.
import { isAdmin } from './admin.js';
import { HttpError, json } from './http.js';

// https://developers.cloudflare.com/workers/platform/pricing/ et https://developers.cloudflare.com/r2/pricing/
const limits = { requests: 100_000, rowsRead: 5_000_000, rowsWritten: 100_000, neurons: 10_000, fileBytes: 10_000_000_000, fileWrites: 1_000_000, fileReads: 10_000_000 };

// Les noms et numéros de wrangler.jsonc.
const ours = new Set(['rameau', '0d475d1a-7710-4d36-a95c-7c9c4c94cbb8', '4ffe2e07-e958-4f6f-aee7-daa63ca7d7cd', 'rameau-medias', 'rameau-medias-apercus']);

const query = `query ($account: String!, $day: Date!, $yesterday: Date!, $month: Date!) { viewer { accounts(filter: { accountTag: $account }) {
  workers: workersInvocationsAdaptive(limit: 1000, filter: { date: $day }) { sum { requests } dimensions { scriptName } }
  database: d1AnalyticsAdaptiveGroups(limit: 1000, filter: { date: $day }) { sum { rowsRead rowsWritten } dimensions { databaseId } }
  ai: aiInferenceAdaptiveGroups(limit: 1, filter: { date: $day }) { sum { totalNeurons } }
  files: r2StorageAdaptiveGroups(limit: 1000, filter: { date_geq: $yesterday }) { max { payloadSize metadataSize } dimensions { bucketName } }
  operations: r2OperationsAdaptiveGroups(limit: 1000, filter: { date_geq: $month }) { sum { requests } dimensions { actionType bucketName } }
} } }`;

/** Une opération inconnue compte comme une écriture, dont le quota est le plus petit. */
function operationKind(action) {
  if (/^(Delete|Abort)/.test(action)) return 'free';
  return /^(Head|Get)|UsageSummary$/.test(action) ? 'read' : 'write';
}

/** Total du compte et part de Rameau. */
function usage(groups, value) {
  const sum = list => Math.round(list.reduce((total, group) => total + value(group), 0));
  return { used: sum(groups), rameau: sum(groups.filter(({ dimensions }) => ours.has(dimensions.scriptName ?? dimensions.databaseId ?? dimensions.bucketName))) };
}

/** Un échec n'est pas une panne de Rameau : il s'affiche à l'écran, sans alerte. */
export async function readQuotas(env, user, now = Date.now()) {
  if (!isAdmin(env, user)) throw new HttpError(404, 'Adresse inconnue.');
  if (!env.CLOUDFLARE_STATS_TOKEN || !env.CLOUDFLARE_ACCOUNT_ID) return json({ missing: true });
  // Cloudflare remet les compteurs à zéro à minuit UTC.
  const date = at => new Date(at).toISOString().slice(0, 10);
  const day = date(now);
  let account;
  try {
    const response = await fetch('https://api.cloudflare.com/client/v4/graphql', {
      method: 'POST', signal: AbortSignal.timeout(10_000),
      headers: { Authorization: `Bearer ${env.CLOUDFLARE_STATS_TOKEN}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ query, variables: { account: env.CLOUDFLARE_ACCOUNT_ID, day, yesterday: date(now - 24 * 60 * 60 * 1000), month: `${day.slice(0, 7)}-01` } }),
    });
    const { data, errors } = await response.json();
    account = data?.viewer?.accounts?.[0];
    if (!account) throw new Error(`réponse ${response.status}, ${errors?.[0]?.message ?? 'sans compte'}`);
  } catch (error) {
    console.warn(`Quotas Cloudflare illisibles : ${error.message}`);
    return json({ failed: true });
  }
  const { workers, database, ai, files, operations } = account;
  const operationsOf = kind => operations.filter(({ dimensions }) => operationKind(dimensions.actionType) === kind);
  const requests = ({ sum }) => sum.requests;
  const quotas = {
    requests: usage(workers, requests),
    rowsRead: usage(database, ({ sum }) => sum.rowsRead),
    rowsWritten: usage(database, ({ sum }) => sum.rowsWritten),
    // Cloudflare ne dit pas quel projet a utilisé l'IA.
    neurons: { used: Math.round(ai[0]?.sum.totalNeurons ?? 0), rameau: null },
    fileBytes: usage(files, ({ max }) => max.payloadSize + max.metadataSize),
    fileWrites: usage(operationsOf('write'), requests),
    fileReads: usage(operationsOf('read'), requests),
  };
  return json({ resetsAt: Date.parse(day) + 24 * 60 * 60 * 1000, quotas: Object.entries(quotas).map(([name, figures]) => ({ name, limit: limits[name], ...figures })) });
}
