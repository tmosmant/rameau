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
  // The window stays within reach, and its button opens the import.
  await page.goto('/nouveautes');
  await page.locator('#news-dialog').getByRole('button', { name: 'Importer un fichier' }).click();
  await expect(page.locator('#news-dialog')).toBeHidden();
  await expect(page.locator('#import-dialog')).toBeVisible();
  await expect(page).toHaveURL(/\/import$/);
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

test('a likely soldier of 1914-1918 is found in the real list, and completes the profile', async ({ page }) => {
  // A public record of the ministry, to try the files as they go online.
  await page.goto('/arbre/exemple');
  const soldier = ['0 HEAD', '1 GEDC', '2 VERS 7.0', '0 @I1@ INDI', '1 NAME Gaston /Bisson/', '1 SEX M', '1 BIRT', '2 DATE 28 MAR 1893', '0 @I2@ INDI', '1 NAME Luc /Bisson/', '1 SEX M', '1 BIRT', '2 DATE 1870', '2 PLAC Argentan, Orne', '1 DEAT', '2 DATE 1930', '0 @F1@ FAM', '1 HUSB @I2@', '1 CHIL @I1@', '0 TRLR', ''].join('\n');
  await page.locator('#file').setInputFiles({ name: 'Bisson.ged', mimeType: 'text/plain', buffer: Buffer.from(soldier) });
  await page.locator('#import-notice').getByRole('button', { name: 'Enregistrer cet arbre' }).click();
  await expect(page.locator('#tree-status')).toHaveText('Enregistré sur cet appareil');
  await page.keyboard.press('r');
  await expect(page).toHaveURL(/\/outils\/a-chercher$/);
  const tools = page.locator('#tools-dialog');
  await expect(tools.getByText('Même date, au jour près')).toBeVisible();
  await expect(tools.getByRole('link', { name: 'Archives : Orne' })).toHaveAttribute('href', /archives\.orne\.fr/);
  await tools.getByRole('button', { name: 'C’est lui' }).click();
  await expect(tools.getByText('La fiche de Gaston Bisson est complétée.')).toBeVisible();
  await expect(tools.getByText('Même date, au jour près')).toHaveCount(0);
  await tools.getByRole('button', { name: 'Ignorer' }).first().click();
  await expect(tools.getByText('1 piste ignorée')).toBeVisible();
  await tools.getByRole('button', { name: 'Réafficher' }).click();
  await expect(tools.getByRole('link', { name: 'Archives : Orne' }).first()).toBeVisible();
});

test('old newspapers that mention someone show in the profile', async ({ page }) => {
  const asked = [];
  await page.route('https://openapi.bnf.fr/**', route => {
    const url = new URL(route.request().url());
    const headers = { 'Access-Control-Allow-Origin': '*' };
    if (url.pathname.includes('/recherche/')) {
      asked.push(url.searchParams.get('query'));
      const none = asked.length === 1;
      return route.fulfill({ headers, contentType: 'application/xml', body: `<a><srw:numberOfRecords>${none ? 0 : 1}</srw:numberOfRecords>${none ? '' : '<srw:record><dc:date>1950-05-15</dc:date><dc:title>La Dépêche</dc:title><uri>bpt6k1</uri></srw:record>'}</a>` });
    }
    return route.fulfill({ headers, contentType: 'application/xml', body: "<results><items><item><p_id>PAG_4</p_id><content>M. &lt;span class='highlight'&gt;André Moreau&lt;/span&gt;, menuisier</content></item></items></results>" });
  });
  await page.addInitScript(() => localStorage.setItem('rameau-online-search', '["press"]'));
  await page.goto('/arbre/exemple/personne/I1');
  await page.getByRole('button', { name: 'Chercher dans la presse ancienne' }).click();
  await expect(page.getByText('Aucun journal ne cite « André Moreau » près de Tours')).toBeVisible();
  await page.getByRole('button', { name: 'Chercher sans le lieu' }).click();
  await expect(page.locator('.press-excerpt mark')).toHaveText('André Moreau');
  await expect(page.getByRole('link', { name: 'Lire La Dépêche sur Gallica' })).toHaveAttribute('href', 'https://gallica.bnf.fr/ark:/12148/bpt6k1/f4.item.r=Andr%C3%A9%20Moreau');
  expect(asked[0]).toContain('"Tours"');
  expect(asked[1]).not.toContain('Tours');
});
