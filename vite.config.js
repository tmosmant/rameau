import { readFileSync } from 'node:fs';
import { defineConfig } from 'vite';
import { preloadApplication, sitePages } from './build/pages.js';
import { pdfFiles } from './build/pdf-files.js';
import { serviceWorker } from './build/service-worker.js';

// `npm run preview` applies the Content-Security-Policy of the site, so that what it blocks shows before going live.
const policy = readFileSync(new URL('public/_headers', import.meta.url), 'utf8').match(/Content-Security-Policy: (.+)/)[1];

export default defineConfig({ plugins: [sitePages(), preloadApplication(), pdfFiles(), serviceWorker()], worker: { format: 'es' }, preview: { headers: { 'Content-Security-Policy': policy } } });
