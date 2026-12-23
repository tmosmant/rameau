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
  await page.getByRole('button', { name: 'Choisir mes recherches' }).click();
  await expect(page.locator('#news-dialog')).toBeHidden();
  await expect(page.getByRole('checkbox', { name: 'Décès depuis 1970' })).toBeFocused();
  await expect(page).toHaveURL(/\/reglages$/);
  await page.getByRole('button', { name: 'Terminé' }).click();
  await expect(page).not.toHaveURL(/\/reglages$/);
  await page.goto('/');
  await expect(page.locator('#filename')).toContainText('Rivet');
  await page.waitForTimeout(500);
  await expect(page.locator('#news-dialog')).toBeHidden();
});

test('a death found in the file of the INSEE completes the profile', async ({ page }) => {
  const asked = [];
  let status = 429;
  await page.route('**/api/me', route => route.fulfill({ json: { user: { email: 'paul@example.org', verified: true, files: false, acts: false } } }));
  const tree = { id: 'a1', name: 'Rivet', role: 'owner', revision: 1, people: 1, nodes: [] };
  await page.route('**/api/trees*', route => route.request().method() === 'POST' ? route.fulfill({ status: 201, json: tree }) : route.fulfill({ json: { owned: [], shared: [] } }));
  await page.route('**/api/trees/a1/**', route => route.fulfill({ json: { ...tree, revision: 2 } }));
  await page.route('**/api/deaths', route => {
    asked.push(route.request().postDataJSON());
    return route.fulfill(status === 429 ? { status, json: { error: 'Le fichier des décès reçoit trop de recherches. Réessaie un peu plus tard.' } } : {
      json: { persons: [{
        id: 'x', name: { first: ['Paul', 'Louis'], last: 'Rivet' }, sex: 'M',
        birth: { date: '19251104', location: { city: 'Tours', departmentCode: '37', country: 'France' } },
        death: { date: '20050312', certificateId: '42', age: 79, location: { city: 'Lyon', departmentCode: '69', country: 'France' } },
      }] },
    });
  });
  await page.addInitScript(() => localStorage.setItem('rameau-online-search', '["deaths"]'));
  await page.goto('/arbre/exemple');
  await page.locator('#file').setInputFiles({ name: 'Rivet.ged', mimeType: 'text/plain', buffer: Buffer.from('0 HEAD\n1 GEDC\n2 VERS 7.0\n0 @I1@ INDI\n1 NAME Paul /Rivet/\n1 SEX M\n1 BIRT\n2 DATE 4 NOV 1925\n0 TRLR\n') });
  await expect(page.locator('#tree-status')).toHaveText('Enregistré dans ton compte');
  await page.getByRole('button', { name: 'Ouvrir la fiche de Paul Rivet' }).click();
  expect(asked).toHaveLength(0);
  await page.getByRole('button', { name: 'Chercher son décès' }).click();
  await expect(page.getByText('reçoit trop de recherches')).toBeVisible();
  status = 200;
  await page.getByRole('button', { name: 'Réessayer' }).click();
  await expect(page.getByText('Même date de naissance')).toBeVisible();
  expect(asked[1]).toEqual({ lastName: 'Rivet', firstName: 'Paul', birth: [1923, 1927] });
  await page.getByRole('button', { name: /C’est cette personne/ }).click();
  await expect(page.locator('#profile-status')).toContainText('Fiche complétée');
  await expect(page.locator('#profile-body, .profile-body').first()).toContainText('12 mars 2005');
  await expect(page.getByText('Lyon (69), France').first()).toBeVisible();
  await expect(page.getByRole('button', { name: 'Chercher son décès' })).toHaveCount(0);
});

test('without an account, the search for a death asks to sign in', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('rameau-online-search', '["deaths"]'));
  let answer = () => {};
  const known = new Promise(resolve => { answer = resolve; });
  let user = null;
  await page.route('**/api/me', async route => { await known; await route.fulfill({ json: { user } }); });
  await page.route('**/api/trees*', route => route.fulfill({ json: { owned: [], shared: [] } }));
  await page.goto('/arbre/exemple/personne/I1');
  await expect(page.getByText('connecte-toi pour l’utiliser')).toBeVisible();
  // The profile opens before the account is known, then follows it.
  user = { email: 'paul@example.org', verified: true, files: false, acts: false };
  answer();
  await expect(page.getByRole('button', { name: 'Chercher son décès' })).toBeVisible();
});
