import { readFileSync } from 'node:fs';
import { homeMarkup } from '../src/home.js';
import { homeLinks, pages, renderPage, robots, sitemap } from '../src/pages/render.js';

const icon = name => readFileSync(new URL(`../node_modules/lucide-static/icons/${name}.svg`, import.meta.url), 'utf8');
const entry = '/src/pages/site.js';

/** The application waits for its language (src/boot.js): its code is fetched meanwhile. */
export function preloadApplication() {
  return {
    name: 'rameau-preload',
    transformIndexHtml: {
      order: 'post',
      handler(_, { path, bundle }) {
        const main = path === '/index.html' && Object.values(bundle ?? {}).find(item => item.facadeModuleId?.endsWith('/src/main.js'));
        if (main) return [main.fileName, ...main.imports].map(name => ({ tag: 'link', attrs: { rel: 'modulepreload', crossorigin: true, href: `/${name}` }, injectTo: 'head' }));
      },
    },
  };
}

/** Writes the text of the home page into index.html, and the pages of src/pages beside it. */
export function sitePages() {
  let building = false;
  return {
    name: 'rameau-pages',
    config: () => ({ build: { rollupOptions: { input: { index: 'index.html', site: entry.slice(1) } } } }),
    configResolved(config) { building = config.command === 'build'; },
    transformIndexHtml: {
      order: 'pre',
      handler(html, { path }) {
        if (path !== '/index.html') return html;
        const title = html.match(/<title>(.+)<\/title>/)[1];
        const description = html.match(/name="description" content="(.+?)"/)[1];
        return html.replace('<!--links-->', () => homeLinks(title, description))
          .replace('<!--home-->', () => homeMarkup(icon).replace('class="home" aria-labelledby="welcome-title" hidden', 'class="home is-written" aria-labelledby="welcome-title"'));
      },
    },
    configureServer(server) {
      server.middlewares.use(async (request, response, next) => {
        const { pathname } = new URL(request.url, 'http://localhost');
        const page = pages.find(({ path }) => path === pathname);
        if (!page) return next();
        try {
          response.setHeader('Content-Type', 'text/html; charset=utf-8');
          response.end(await server.transformIndexHtml(pathname, renderPage(page, `<script type="module" src="${entry}"></script>`, icon)));
        } catch (error) { next(error); }
      });
    },
    generateBundle: {
      order: 'post',
      handler(options, bundle) {
        if (!building) return;
        const chunk = Object.values(bundle).find(item => item.type === 'chunk' && item.isEntry && item.facadeModuleId?.endsWith(entry));
        // The styles and the code shared with the application are in files of their own.
        const [styles, scripts] = [new Set(), new Set()];
        const visit = item => {
          for (const name of item.imports) {
            if (scripts.has(name)) continue;
            scripts.add(name);
            visit(bundle[name]);
          }
          item.viteMetadata?.importedCss.forEach(name => styles.add(name));
        };
        visit(chunk);
        const tags = [...[...styles].map(name => `<link rel="stylesheet" href="/${name}">`), ...[...scripts].map(name => `<link rel="modulepreload" href="/${name}">`),
          `<script type="module" src="/${chunk.fileName}"></script>`].join('\n    ');
        for (const page of pages) this.emitFile({ type: 'asset', fileName: page.file, source: renderPage(page, tags, icon) });
        this.emitFile({ type: 'asset', fileName: 'sitemap.xml', source: sitemap() });
        this.emitFile({ type: 'asset', fileName: 'robots.txt', source: robots });
      },
    },
  };
}
