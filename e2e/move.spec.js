import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { writeZip } from '../src/zip.js';

const oldAddress = 'https://rameau.mosmant.fr';
const plainAddress = 'http://rameau.mosmant.fr';
const newAddress = 'https://rameau.org';

// Both addresses show the local build, with the header that decides whether their windows may talk to each other.
const headers = readFileSync(new URL('../public/_headers', import.meta.url), 'utf8');
function openerPolicy(url) {
  if (url.origin === oldAddress) return headers.match(/rameau\.mosmant\.fr\/\*\n.+\n\s+Cross-Origin-Opener-Policy: (.+)/)[1];
  return url.pathname === '/transfert' && /\n\/transfert\n\s+! Cross-Origin-Opener-Policy\n/.test(headers) ? 'unsafe-none' : 'same-origin';
}

test.beforeEach(async ({ context, baseURL }) => {
  await context.route(url => [oldAddress, plainAddress, newAddress].includes(url.origin), async route => {
    const url = new URL(route.request().url());
    if (url.pathname.startsWith('/api/')) return route.fulfill({ json: { user: null } });
    const response = await route.fetch({ url: baseURL + url.pathname });
    await route.fulfill({ response, headers: { ...response.headers(), 'cross-origin-opener-policy': openerPolicy(url) } });
  });
});

async function importAtOldAddress(page) {
  const archive = writeZip([
    { path: 'gedcom.ged', bytes: new TextEncoder().encode('0 @I1@ INDI\n1 NAME Paul /Rivet/\n1 OBJE @M1@\n0 @M1@ OBJE\n1 FILE media/acte.pdf\n0 TRLR') },
    { path: 'media/acte.pdf', bytes: new TextEncoder().encode('%PDF-1.7') },
  ]);
  // Offline, the old address still opens: a tree can be made there.
  await page.addInitScript(() => {
    if (location.protocol === 'https:' && sessionStorage.getItem('test-online') === null) Object.defineProperty(navigator, 'onLine', { get: () => false });
  });
  await page.goto(`${oldAddress}/arbre/exemple`);
  await page.locator('#file').setInputFiles({ name: 'Rivet.zip', mimeType: 'application/zip', buffer: Buffer.from(await archive.arrayBuffer()) });
  await expect(page.locator('#tree-status')).toHaveText('Enregistré sur cet appareil');
  await page.evaluate(async () => {
    sessionStorage.setItem('test-online', '');
    const open = name => new Promise(resolve => { const request = indexedDB.open(name, 1); request.onsuccess = () => resolve(request.result); });
    const id = await new Promise(async resolve => {
      const request = (await open('rameau-trees')).transaction('trees').objectStore('trees').getAllKeys();
      request.onsuccess = () => resolve(request.result[0]);
    });
    localStorage.setItem(`rameau-sosa:${id}`, '@I1@');
  });
}

test('without a tree in this browser, the old address leads to the same screen of the new one', async ({ page }) => {
  await page.goto(`${oldAddress}/arbre/exemple/personne/I1#haut`);
  await page.waitForURL(`${newAddress}/arbre/exemple/personne/I1**`);
  await expect(page.locator('#profile-title')).toHaveText('André Moreau');
});

test('the trees kept at the old address are handed over to the new one, once', async ({ page }) => {
  await importAtOldAddress(page);
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Rameau a déménagé sur rameau.org' })).toBeVisible();
  await expect(page.locator('.move li')).toHaveText(['Rivet']);
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/move.png` });
  await page.getByRole('button', { name: 'Transférer mon arbre' }).click();
  await page.waitForURL(`${newAddress}/**`);
  await expect(page.locator('#filename')).toContainText('Rivet');
  await expect(page.locator('#tree-status')).toHaveText('Enregistré sur cet appareil');
  expect(await page.evaluate(() => Object.keys(localStorage).some(key => key.startsWith('rameau-sosa:')))).toBe(true);
  expect(await page.evaluate(() => new Promise(resolve => {
    const request = indexedDB.open('rameau-media', 1);
    request.onsuccess = () => {
      const files = request.result.transaction('files').objectStore('files').getAll();
      files.onsuccess = async () => resolve(await Promise.all(files.result.map(file => file.text())));
    };
  }))).toEqual(['%PDF-1.7']);
  await page.goto(`${oldAddress}/arbre/exemple`);
  await page.waitForURL(`${newAddress}/arbre/exemple`);
});

test('over plain HTTP, the old address still offers the trees kept over HTTPS', async ({ page }) => {
  await importAtOldAddress(page);
  await page.goto(`${plainAddress}/arbre/exemple`);
  await expect(page.getByRole('heading', { name: 'Rameau a déménagé sur rameau.org' })).toBeVisible();
  expect(page.url()).toBe(`${oldAddress}/arbre/exemple`);
});

test('one can stay at the old address for this visit', async ({ page }) => {
  await importAtOldAddress(page);
  await page.reload();
  await page.getByRole('button', { name: 'Rester ici pour cette fois' }).click();
  await expect(page.locator('#filename')).toContainText('Rivet');
  expect(new URL(page.url()).origin).toBe(oldAddress);
});

test('nothing breaks at the old address while it leads to the new one', async ({ page }) => {
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  // The new address never answers: the old page stays long enough to be drawn.
  await page.route(`${newAddress}/**`, () => {});
  await page.goto(`${oldAddress}/`);
  await expect(page.locator('body')).toHaveClass(/starting/);
  await page.setViewportSize({ width: 800, height: 600 });
  await page.waitForTimeout(500);
  expect(errors).toEqual([]);
});
