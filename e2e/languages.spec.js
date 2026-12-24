import { expect, test } from '@playwright/test';

const file = { name: 'family.ged', mimeType: 'text/plain', buffer: Buffer.from('0 HEAD\n1 GEDC\n2 VERS 7.0\n0 @I1@ INDI\n1 NAME Paul /Rivet/\n1 SEX M\n1 BIRT\n2 DATE ABT 1890\n1 FAMC @F9@\n0 TRLR\n') };

test('the settings change the language, and it stays', async ({ page }) => {
  await page.goto('/arbre/exemple/personne/I1');
  await expect(page.getByRole('heading', { name: 'Événements' })).toBeVisible();
  await page.goto('/reglages');
  await page.getByRole('radio', { name: 'English' }).check();
  await expect(page.locator('#settings-title')).toHaveText('Settings');
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await page.goto('/');
  await expect(page.locator('#welcome-title')).toHaveText('Your family tree, simple and free');
});

test.describe('in an English browser', () => {
  test.use({ locale: 'en-GB' });

  test('the home page is in French, and offers English', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('#welcome-title')).toHaveText('Ton arbre généalogique, simple et gratuit');
    await page.getByRole('button', { name: 'English' }).click();
    await expect(page.locator('#welcome-title')).toHaveText('Your family tree, simple and free');
    await expect(page.locator('#welcome-language')).toBeHidden();
  });

  test('a visitor who goes on in French stays in French', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('button', { name: 'Voir un exemple' }).click();
    await expect(page).toHaveURL(/arbre\/exemple/);
    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('lang', 'fr');
  });

  test('a link into a tree opens in English', async ({ page }) => {
    await page.goto('/arbre/exemple/outils/parente?qui=I2&pour=I8');
    await expect(page.locator('.kin-sentence')).toHaveText('Lucie Bernard is the grandmother of Élise Moreau.');
  });

  test('an imported file reports its problems in English, and dates are typed in English', async ({ page }) => {
    await page.goto('/en/open-gedcom-file');
    await page.locator('input[type="file"]').setInputFiles(file);
    await expect(page.locator('#import-notice')).toContainText('1 problem in the file');
    await page.getByText('1 problem in the file').click();
    await expect(page.locator('#import-notice')).toContainText('Links to a record missing from the file');
    await page.getByRole('button', { name: 'Save this tree' }).click();
    await expect(page.locator('#import-notice')).toContainText('Tree imported and saved.');
    // The address follows the screen a moment later.
    await expect(page).toHaveURL(/\/arbre\/local-/);
    await page.goto(`${new URL(page.url()).pathname.match(/^\/arbre\/[^/]+/)[0]}/personne/I1/modifier/evenements`);
    const date = page.locator('[data-field="DATE"]').first();
    await expect(date).toHaveValue('about 1890');
    await date.fill('before March 1891');
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(page.locator('.life-event').first()).toContainText('before March 1891');
  });
});

test('a Spanish page opens the application in Spanish', async ({ page }) => {
  await page.goto('/es/');
  await page.getByRole('link', { name: 'Ver un ejemplo' }).click();
  await expect(page.locator('html')).toHaveAttribute('lang', 'es');
  await expect(page.locator('#tools')).toHaveText(/Herramientas/);
});
