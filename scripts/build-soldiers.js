// Prépare public/soldats/ : la liste des Morts pour la France de 14-18, coupée en petits fichiers par nom de famille.
// La base du ministère des Armées (Mémoire des hommes, licence ouverte Etalab) se télécharge en deux archives :
//   https://www.memoiredeshommes.defense.gouv.fr/_recherche-images/download/38333/fichier/1461/0 et …/1462/0
// À lancer seulement quand la base change, avec les CSV une fois sortis des archives :
//   node scripts/build-soldiers.js <dossier des CSV>
import { createReadStream, mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { gzipSync } from 'node:zlib';
import { shardCount, shardOf } from '../src/soldiers.js';

const [source] = process.argv.slice(2);
if (!source) throw new Error('Indique le dossier des CSV.');
const target = new URL('../public/soldats/', import.meta.url).pathname;

/** Une ligne de CSV : champs séparés par « ; », entre guillemets s'il le faut, sans retour à la ligne. */
function cells(line) {
  const found = [];
  for (const [, quoted, bare] of line.matchAll(/(?:^|;)(?:"((?:[^"]|"")*)"|([^;]*))/g)) found.push(quoted === undefined ? bare : quoted.replaceAll('""', '"'));
  return found;
}
const clean = text => (text ?? '').replace(/\s+/g, ' ').trim();
const day = text => /^\d{4}-\d\d-\d\d$/.test(text) && !text.startsWith('0000') ? text.replaceAll('-', '') : '';
/** "20 - 2A - Corse-du-Sud" → "20", "974 - La Réunion" → "La Réunion". */
const department = text => /^\d\d - /.test(text) ? text.slice(0, 2) : text.replace(/^\d+ - /, '');
/** "Oran (ex département d'Oran)" → "Oran", "Loges (Les)" → "Les Loges". */
const town = text => clean(text).replace(/ \(ex [^)]*\)/g, '').replace(/^(.+) \((L[ea]s?|L')\)$/, (_, name, article) => article === "L'" ? `L'${name}` : `${article} ${name}`);
const country = text => ['France', 'Indéterminé', ''].includes(text) ? '' : town(text);

const shards = Array.from({ length: shardCount }, () => []);
let kept = 0;
for (const file of readdirSync(source, { recursive: true }).filter(name => name.endsWith('.csv')).sort()) {
  let at = null;
  for await (const line of createInterface({ input: createReadStream(join(source, file)), crlfDelay: Infinity })) {
    const row = cells(line.replace(/^\uFEFF/, ''));
    if (!at) {
      at = Object.fromEntries(row.map((name, index) => [name, index]));
      continue;
    }
    const field = name => clean(row[at[name]]);
    const surname = field('nom');
    const ark = field('lien_ark_fiche').match(/ark:\/(40699\/\w+)$/)?.[1];
    if (field('id_mention_intitule') !== 'Mort pour la France' || !surname || !field('prenom') || !ark) continue;
    const birth = day(field('naissance_jour_mois_annee'));
    const death = day(field('deces_jour_mois_annee'));
    if (!birth && !death) continue;
    const died = department(field('id_deces_departement_intitule'));
    shards[shardOf(surname)].push([
      surname, field('prenom'), birth, town(field('id_naissance_lieu_intitule')), department(field('id_naissance_departement_intitule')) || country(field('id_naissance_pays_intitule')),
      death, town(field('id_deces_lieu_intitule')), died || country(field('id_deces_pays_intitule')),
      field('id_unite_intitule').replace(/ \([^)]*\)$/, ''), ark.slice('40699/'.length),
    ].join('\t'));
    kept++;
  }
}

rmSync(target, { recursive: true, force: true });
mkdirSync(target, { recursive: true });
let bytes = 0;
let largest = 0;
shards.forEach((lines, index) => {
  const packed = gzipSync(lines.sort().join('\n'), { level: 9 });
  bytes += packed.length;
  largest = Math.max(largest, packed.length);
  writeFileSync(join(target, `${index}.bin`), packed);
});
console.log(`${kept} soldats, ${shardCount} fichiers, ${(bytes / 1e6).toFixed(1)} Mo, le plus gros ${(largest / 1e3).toFixed(0)} ko`);
