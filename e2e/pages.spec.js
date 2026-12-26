import { expect, test } from '@playwright/test';

const file = { name: 'famille.ged', mimeType: 'text/plain', buffer: Buffer.from('0 HEAD\n1 GEDC\n2 VERS 7.0\n0 @I1@ INDI\n1 NAME Paul /Rivet/\n1 SEX M\n0 TRLR\n') };

test('the home page can be read without JavaScript', async ({ browser }) => {
  const page = await (await browser.newContext({ javaScriptEnabled: false })).newPage();
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Ton arbre généalogique, simple et gratuit');
  await expect(page.getByRole('link', { name: 'Ouvrir un fichier GEDCOM' })).toBeVisible();
});

test('a file chosen on the GEDCOM page opens in the application', async ({ page }) => {
  await page.goto('/ouvrir-fichier-gedcom');
  await page.locator('input[type="file"]').setInputFiles(file);
  await expect(page.locator('#welcome')).toBeHidden();
  await expect(page.getByRole('button', { name: 'Enregistrer cet arbre' })).toBeVisible();
  await expect(page).toHaveTitle(/Paul Rivet/);
  // Handed over once only.
  await page.goto('/?ouvrir');
  await expect(page.locator('#welcome')).toBeVisible();
});

test('a page can start a new tree', async ({ page }) => {
  await page.goto('/en/');
  await page.getByRole('link', { name: 'Start my tree' }).click();
  await expect(page.locator('#person-editor[open], dialog[open]').first()).toBeVisible();
  await expect(page).toHaveURL(/nouvelle-personne$/);
});

test('the tools answer', async ({ page }) => {
  await page.goto('/calculer-lien-de-parente');
  await page.getByLabel('Pour toi').selectOption('3');
  await page.getByLabel('L’autre personne est').selectOption('F');
  await expect(page.locator('output')).toContainText('C’est une cousine germaine de ton père ou de ta mère.');
  await page.goto('/en/french-republican-calendar-converter');
  await expect(page.locator('[data-tool="from-republican"] output')).toHaveText('Sunday, 1 April 1798');
  await page.locator('[data-tool="to-republican"]').getByLabel('Year').selectOption('1792');
  await expect(page.locator('[data-tool="to-republican"] output')).toContainText('began on 22 September 1792');
});

test('the blank chart follows the choices, and prints alone', async ({ page }) => {
  await page.goto('/es/arbol-genealogico-para-imprimir');
  await page.getByLabel('Forma').selectOption('tree');
  await page.getByLabel('Generaciones').selectOption('3');
  await expect(page.locator('.blank-chart rect')).toHaveCount(7);
  await page.emulateMedia({ media: 'print' });
  await expect(page.locator('h1')).toBeHidden();
  await expect(page.locator('.blank-chart')).toBeVisible();
});

test('an address that leads nowhere says so, and stays out of search engines', async ({ page }) => {
  await page.goto('/nimportequoi');
  await expect(page.locator('#welcome-notice')).toHaveText('Cette page n’existe pas. Voici l’accueil de Rameau.');
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', 'noindex');
  await page.goto('/');
  await expect(page.locator('meta[name="robots"]')).toHaveCount(0);
});

for (const path of ['/calculer-lien-de-parente', '/en/', '/es/convertir-fecha-calendario-republicano', '/arbre-genealogique-a-imprimer']) {
  test(`${path} fits a small screen`, async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 640 });
    await page.goto(path);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  });
}

test('a browser too old for the application is told so', async ({ page }) => {
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.addInitScript(() => { delete Object.hasOwn; });
  for (const path of ['/', '/arbre/exemple']) {
    await page.goto(path);
    await expect(page.getByRole('status')).toHaveText(/^Ton navigateur est trop ancien/);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Créer mon arbre' })).toBeHidden();
  }
  expect(errors).toEqual([]);
});
