import { expect, test } from '@playwright/test';

test('the search is off until a site is chosen in the settings', async ({ page }) => {
  await page.goto('/arbre/exemple/personne/I1');
  await expect(page.getByRole('heading', { name: 'Événements' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Chercher en ligne' })).toHaveCount(0);
  await page.goto('/reglages');
  await expect(page.locator('#search-sites input:checked')).toHaveCount(0);
  await page.getByRole('checkbox', { name: 'Geneanet' }).check();
  await page.goto('/arbre/exemple/personne/I1');
  const link = page.getByRole('link', { name: /sur Geneanet/ });
  await expect(link).toHaveAttribute('href', /nom=Moreau&prenom=Andr%C3%A9/);
  await expect(link).toHaveAttribute('rel', 'noopener noreferrer');
  await expect(page.getByRole('link', { name: /sur Ancestry/ })).toHaveCount(0);
  await page.goto('/arbre/exemple/personne/I5');
  await expect(page.getByText('peut-être encore en vie')).toBeVisible();
  await page.goto('/reglages');
  await page.getByRole('button', { name: 'Réinitialiser' }).click();
  await expect(page.locator('#search-sites input:checked')).toHaveCount(0);
});

test('someone new is told nothing, someone who comes back is told once', async ({ page }) => {
  await page.goto('/arbre/exemple');
  await expect.poll(() => page.evaluate(() => localStorage.getItem('rameau-news'))).toBeTruthy();
  await expect(page.locator('#news-dialog')).toBeHidden();

  // A tree saved before the news existed.
  await page.locator('#file').setInputFiles({ name: 'Rivet.ged', mimeType: 'text/plain', buffer: Buffer.from('0 HEAD\n1 GEDC\n2 VERS 7.0\n0 @I1@ INDI\n1 NAME Paul /Rivet/\n0 TRLR\n') });
  await page.locator('#import-notice').getByRole('button', { name: 'Enregistrer cet arbre' }).click();
  await expect(page.locator('#tree-status')).toHaveText('Enregistré sur cet appareil');
  await page.evaluate(() => localStorage.removeItem('rameau-news'));
  await page.goto('/');
  await expect(page.locator('#news-dialog')).toBeVisible();
  await expect(page).toHaveURL(/\/nouveautes$/);
  await page.getByRole('button', { name: 'Choisir mes sites' }).click();
  await expect(page.locator('#news-dialog')).toBeHidden();
  await expect(page.getByRole('checkbox', { name: 'Geneanet' })).toBeFocused();
  await expect(page).toHaveURL(/\/reglages$/);
  await page.getByRole('button', { name: 'Terminé' }).click();
  await page.goto('/');
  await expect(page.locator('#filename')).toContainText('Rivet');
  await page.waitForTimeout(500);
  await expect(page.locator('#news-dialog')).toBeHidden();
});
