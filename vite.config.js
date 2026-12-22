import { readFileSync } from 'node:fs';
import { defineConfig } from 'vite';
import { sitePages } from './build/pages.js';
import { pdfFiles } from './build/pdf-files.js';
import { serviceWorker } from './build/service-worker.js';

// `npm run preview` applies the Content-Security-Policy of the site, so that what it blocks shows before going live.
const policy = readFileSync(new URL('public/_headers', import.meta.url), 'utf8').match(/Content-Security-Policy: (.+)/)[1];

export default defineConfig({ plugins: [sitePages(), pdfFiles(), serviceWorker()], preview: { headers: { 'Content-Security-Policy': policy } } });
