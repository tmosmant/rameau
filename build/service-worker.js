import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { pages } from '../src/pages/render.js';

const skipped = new Set(['_headers', 'sw.js', 'robots.txt', 'sitemap.xml']);
// Reading an act needs the network: its PDF engine is not worth keeping on every device.
// The pages around the application are read on the site.
// So is the list of soldiers, which weighs 45 MB.
const onlineOnly = /^\/(?:assets\/pdf|soldats\/|apercu-|(?!index\.html$).+\.html$)/;

/** Writes dist/sw.js with the list of the files of this build, once they are all there. */
export function serviceWorker() {
  let folder;
  return {
    name: 'rameau-service-worker',
    apply: 'build',
    configResolved(config) { folder = join(config.root, config.build.outDir); },
    closeBundle() {
      const template = readFileSync(new URL('sw.js', import.meta.url), 'utf8');
      const hash = createHash('sha256').update(template);
      const files = readdirSync(folder, { recursive: true, withFileTypes: true })
        .filter(entry => entry.isFile() && !skipped.has(entry.name))
        .map(entry => join(entry.parentPath, entry.name)).sort()
        .flatMap(path => {
          const name = `/${relative(folder, path).split(sep).join('/')}`;
          if (onlineOnly.test(name)) return [];
          hash.update(name).update(readFileSync(path));
          return [name === '/index.html' ? '/' : name];
        });
      writeFileSync(join(folder, 'sw.js'), template
        .replace('__VERSION__', hash.digest('hex').slice(0, 12)).replace('__FILES__', JSON.stringify(files))
        .replace('__PAGES__', JSON.stringify(pages.map(({ path }) => path))));
    },
  };
}
