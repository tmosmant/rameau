import en from './content-en.js';
import es from './content-es.js';
import fr from './content-fr.js';
import { paths, siteFooter } from './footer.js';

// Writes the HTML of the pages around the application, and what search engines need to find them.

export const origin = 'https://rameau.org';
export const contents = { fr, en, es };
const escape = text => text.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
const locales = { fr: 'fr_FR', en: 'en_GB', es: 'es_ES' };

/** Every page but the French home page, which is index.html: { key, language, path, file, … }. */
export const pages = Object.entries(contents).flatMap(([language, content]) => Object.entries(content).map(([key, page]) => {
  const path = paths[key][language];
  return { ...page, key, language, path, file: `${path.slice(1)}${path.endsWith('/') ? 'index' : ''}.html` };
}));

const alternates = key => {
  const known = Object.entries(paths[key]);
  return known.length < 2 ? [] : [...known, ['x-default', paths[key].en]];
};

/** The tags of <head> that say what a page is, for search engines and for the previews of shared links. */
function headLinks({ key, language, path, title, description }) {
  return `${alternates(key).map(([code, address]) => `<link rel="alternate" hreflang="${code}" href="${origin}${address}">`).join('\n    ')}
    <meta property="og:type" content="website">
    <meta property="og:site_name" content="Rameau">
    <meta property="og:locale" content="${locales[language]}">
    <meta property="og:url" content="${origin}${path}">
    <meta property="og:title" content="${escape(title)}">
    <meta property="og:description" content="${escape(description)}">
    <meta property="og:image" content="${origin}/apercu-${language}.png">
    <meta property="og:image:width" content="1200">
    <meta property="og:image:height" content="630">
    <meta name="twitter:card" content="summary_large_image">`;
}

// "Rameau" is first a composer: tell search engines that this one is a genealogy application.
const about = {
  '@context': 'https://schema.org',
  '@graph': [
    { '@type': 'WebSite', '@id': `${origin}/#site`, url: `${origin}/`, name: 'Rameau', alternateName: ['Rameau généalogie', 'rameau.org'], inLanguage: ['fr', 'en', 'es'] },
    {
      '@type': 'WebApplication', name: 'Rameau', url: `${origin}/`, image: `${origin}/icons/rameau-512.png`, inLanguage: ['fr', 'en', 'es'],
      applicationCategory: 'LifestyleApplication', operatingSystem: 'Web', browserRequirements: 'JavaScript',
      description: 'Application de généalogie en ligne : créer un arbre généalogique, ouvrir et exporter des fichiers GEDCOM.',
      offers: { '@type': 'Offer', price: '0', priceCurrency: 'EUR' },
    },
  ],
};

export function homeLinks(title, description) {
  return `${headLinks({ key: 'home', language: 'fr', path: '/', title, description })}
    <script type="application/ld+json">${JSON.stringify(about)}</script>`;
}

const start = { fr: ['Créer mon arbre', '/?creer'], en: ['Start my tree', '/?creer'], es: ['Crear mi árbol', '/?creer'] };

/** scripts: the tags that load src/pages/site.js and its styles. */
export function renderPage(page, scripts, icon) {
  const { key, language, title, description, heading, lead, tool, body, path } = page;
  const [startText, startLink] = start[language];
  return `<!doctype html>
<html lang="${language}">
  <head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <meta name="color-scheme" content="light dark">
    <link rel="icon" type="image/png" href="/rameau-logo.png">
    <link rel="apple-touch-icon" href="/icons/rameau-apple-180.png">
    <title>${escape(title)}</title>
    <meta name="description" content="${escape(description)}">
    <link rel="canonical" href="${origin}${path}">
    ${headLinks(page)}
    ${scripts}
  </head>
  <body>
    <header class="site-top"><a class="brand" href="${paths.home[language]}"><span class="brand-icon">${icon('sprout')}</span><span>Rameau<span class="brand-dot">.</span></span></a>
      ${key === 'home' ? '' : `<a class="home-second" href="${startLink}">${startText}</a>`}</header>
    <main>
      <h1>${heading}</h1>
      <p class="lead">${lead}</p>
      ${tool}
      ${body}
    </main>
    ${siteFooter(language, key)}
  </body>
</html>
`;
}

export function sitemap() {
  const entry = (key, path) => `  <url><loc>${origin}${path}</loc>${alternates(key).map(([code, address]) =>
    `<xhtml:link rel="alternate" hreflang="${code}" href="${origin}${address}"/>`).join('')}</url>`;
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">
${[entry('home', '/'), ...pages.map(({ key, path }) => entry(key, path))].join('\n')}
</urlset>
`;
}

export const robots = `# Trees are private: they need an account, and their addresses answer "noindex" (public/_headers).
User-agent: *
Disallow: /api/

Sitemap: ${origin}/sitemap.xml
`;
