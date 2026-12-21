import { defineConfig } from '@playwright/test';

// Browser tests (npm run test:browser). They run on the production build, with the Content-Security-Policy of the site.
export default defineConfig({
  testDir: 'e2e',
  forbidOnly: Boolean(process.env.CI),
  use: { baseURL: 'http://localhost:4173', locale: 'fr-FR', channel: process.env.PLAYWRIGHT_CHROME ? 'chrome' : undefined, serviceWorkers: 'block', viewport: { width: 1366, height: 650 } },
  webServer: { command: 'npm run build && npm run preview -- --port 4173 --strictPort', url: 'http://localhost:4173', reuseExistingServer: !process.env.CI },
});
