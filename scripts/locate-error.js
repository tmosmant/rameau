import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { SourceMap } from 'node:module';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { build } from 'vite';

// Finds the source line of a position given by an alert (src/error-report.js), such as main-DTJU74np.js:1:2345.
// To run at the root of the repository, on the commit that was online at that time: the name of the file changes with its content.
const [, file, line, column] = process.argv[2]?.match(/^([\w.-]+\.js):(\d+):(\d+)$/) ?? [];
if (!file) throw new Error('Usage : node scripts/locate-error.js main-DTJU74np.js:1:2345');

const folder = mkdtempSync(join(tmpdir(), 'rameau-'));
try {
  await build({ logLevel: 'error', build: { outDir: relative('.', folder), emptyOutDir: true, sourcemap: 'hidden' } });
  if (!readdirSync(join(folder, 'assets')).includes(file)) throw new Error(`${file} vient d’une autre version : place-toi sur le commit déployé au moment de l’erreur.`);
  const map = new SourceMap(JSON.parse(readFileSync(join(folder, 'assets', `${file}.map`), 'utf8')));
  const { originalSource, originalLine, originalColumn } = map.findEntry(line - 1, column - 1);
  console.log(`${originalSource?.replace(/^.*\/(?=(?:src|node_modules)\/)/, '')}:${originalLine + 1}:${originalColumn + 1}`);
} finally {
  rmSync(folder, { recursive: true, force: true });
}
