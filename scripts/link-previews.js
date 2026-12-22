import { readFileSync } from 'node:fs';
import { chromium } from '@playwright/test';
import { lifeMap } from '../src/home.js';
import { contents } from '../src/pages/render.js';

// Draws public/apercu-<language>.png, the picture shown with a shared link.
const fonts = new URL('../node_modules/@fontsource-variable/bricolage-grotesque/files/bricolage-grotesque-latin-wght-normal.woff2', import.meta.url);
const css = readFileSync(new URL('../src/pages/site.css', import.meta.url), 'utf8');
const theme = readFileSync(new URL('../src/theme.css', import.meta.url), 'utf8').replace(/@font-face \{.*\}\n/g, '');
const sprout = readFileSync(new URL('../node_modules/lucide-static/icons/sprout.svg', import.meta.url), 'utf8');
const headings = { fr: 'Ton arbre généalogique, simple et gratuit', en: contents.en.home.heading, es: contents.es.home.heading };
const weddings = { fr: 'Mariage', en: 'Wedding', es: 'Boda' };

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM });
const page = await browser.newPage({ viewport: { width: 1200, height: 630 } });
for (const [language, heading] of Object.entries(headings)) {
  await page.setContent(`<style>@font-face { font-family: "Bricolage Grotesque"; font-weight: 200 800; src: url(data:font/woff2;base64,${readFileSync(fonts).toString('base64')}); }
    ${theme}${css}
    body { height: 630px; overflow: hidden; padding: 56px 64px 0; font-family: "Bricolage Grotesque"; } .brand { font-size: 40px; gap: 14px; } .brand-icon { width: 52px; height: 52px; border-radius: 13px; } .brand-icon svg { width: 32px; height: 32px; }
    h1 { max-width: 15em; margin: 34px 0 0; font-size: 72px; } .home-map-wrap { width: 1240px; margin: 26px 0 0 -20px; }</style>
    <div class="brand"><span class="brand-icon">${sprout}</span><span>Rameau<span class="brand-dot">.</span></span></div><h1>${heading}</h1>${lifeMap({ open: name => name, wedding: weddings[language], map: '' })}`);
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: new URL(`../public/apercu-${language}.png`, import.meta.url).pathname });
}
await browser.close();
