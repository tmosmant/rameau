import { expect, test } from '@playwright/test';

// Every name here is made up.
const person = (id, name, sex, birth, place, ...more) => [`0 @${id}@ INDI`, `1 NAME ${name}`, `1 SEX ${sex}`, ...birth ? ['1 BIRT', `2 DATE ${birth}`, ...place ? [`2 PLAC ${place}`] : []] : [], ...more];
const family = (id, husband, wife, children, ...more) => [`0 @${id}@ FAM`, `1 HUSB @${husband}@`, `1 WIFE @${wife}@`, ...children.map(child => `1 CHIL @${child}@`), ...more];
const file = (name, ...records) => ({ name, mimeType: 'text/plain', buffer: Buffer.from(['0 HEAD', ...records.flat(), '0 TRLR'].join('\n')) });

const mine = file('Famille Rivet.ged',
  person('I1', 'Paul /Rivet/', 'M', '1900', 'Bozel, Savoie'), person('I2', 'Anne /Colin/', 'F', '4 FEB 1903', 'Moûtiers, Savoie'),
  person('I3', 'Luc /Rivet/', 'M', '12 MAR 1925', 'Bozel, Savoie'), person('I4', 'Jean /Rivet/', 'M', '1928'), person('I5', 'Jean /Rivet/', 'M', '1931'),
  family('F1', 'I1', 'I2', ['I3', 'I4', 'I5'], '1 MARR', '2 DATE 1924'));
const cousins = file('Cousins de Bozel.ged',
  person('I1', 'Jules /Rivet/', 'M', '1868', 'Bozel, Savoie'), person('I2', 'Rose /Blanc/', 'F', '1872'),
  person('I3', 'Paul /Rivet/', 'M', '7 SEP 1900', 'Bozel, Savoie', '1 DEAT', '2 DATE 1971'), person('I4', 'Marie /Rivet/', 'F', '1904'),
  person('I5', 'Anne /Colin/', 'F', '14 FEB 1903', 'Moûtiers, Savoie'), person('I6', 'Luc /Rivet/', 'M', '12 MAR 1925', 'Bozel, Savoie'), person('I7', 'Jean /Rivet/', 'M'),
  family('F1', 'I1', 'I2', ['I3', 'I4']), family('F2', 'I3', 'I5', ['I6', 'I7', 'I9'], '1 MARR', '2 DATE 3 JUN 1924'));

async function open(page, source = mine) {
  await page.goto('/arbre/exemple');
  await page.locator('#file').setInputFiles(source);
  await page.getByRole('button', { name: 'Enregistrer cet arbre' }).click();
  await expect(page.locator('#tree-status')).toHaveText('Enregistré sur cet appareil');
}
const people = async page => {
  await page.locator('#tree-button').click();
  const text = await page.locator('#tree-menu [aria-checked="true"] small').textContent();
  await page.keyboard.press('Escape');
  await expect(page).not.toHaveURL(/\/arbres$/);
  return text;
};

test('a file completes the open tree, and one click takes it back', async ({ page }) => {
  await open(page);
  await page.locator('#file').setInputFiles(cousins);
  const dialog = page.locator('#import-dialog');
  await expect(dialog.getByRole('radio', { name: /L’ajouter à « Famille Rivet »/ })).toBeChecked();
  await expect(page).toHaveURL(/\/import$/);
  await expect(dialog.locator('.import-outcome')).toContainText('4 personnes ajoutées');
  await expect(dialog).toContainText('1 personne à vérifier');
  await expect(dialog).toContainText('1 information ne dit pas la même chose');
  await dialog.getByRole('checkbox', { name: /C’est la même personne/ }).check();
  await expect(dialog.locator('.import-outcome')).toContainText('3 personnes ajoutées');
  await dialog.getByRole('button', { name: 'Ajouter à l’arbre' }).click();
  await expect(dialog).toBeHidden();
  const notice = page.locator('#import-notice');
  await expect(notice).toContainText('3 personnes ajoutées');
  expect(await people(page)).toContain('8 personnes');
  await page.reload();
  expect(await people(page)).toContain('8 personnes');

  // The same file again has nothing left to bring, save for the brother who was a guess.
  await page.locator('#file').setInputFiles(cousins);
  await expect(dialog.locator('.import-outcome, .import-same')).not.toContainText('complétée');
  await dialog.getByRole('button', { name: 'Annuler' }).click();
  await expect(page).not.toHaveURL(/\/import$/);
  await page.goto(page.url().replace(/\/arbre\/([^/]+).*/, '/arbre/$1/outils/historique'));
  await expect(page.locator('#tools-dialog')).toContainText('Fichier ajouté');
  await page.locator('#tools-dialog').getByRole('button', { name: /^Annuler : Fichier ajouté/ }).click();
  await expect(page.locator('#tools-dialog')).toContainText('La modification est annulée');
  await page.keyboard.press('Escape');
  expect(await people(page)).toContain('5 personnes');
});

test('the message of the import undoes it', async ({ page }) => {
  await open(page);
  await page.locator('#file').setInputFiles(cousins);
  await page.getByRole('button', { name: 'Ajouter à l’arbre' }).click();
  await page.getByRole('button', { name: 'Annuler l’ajout' }).click();
  await expect(page.locator('#import-notice')).toBeHidden();
  await expect(page.locator('#file-status')).toContainText('est annulé');
  expect(await people(page)).toContain('5 personnes');
});

test('the file can also open on its own, and the open tree stays as it was', async ({ page }) => {
  await open(page);
  await page.locator('#file').setInputFiles(cousins);
  await page.getByRole('radio', { name: /comme un autre arbre/ }).check();
  await page.getByRole('button', { name: 'Ouvrir le fichier' }).click();
  await expect(page.locator('#filename')).toContainText('Cousins de Bozel');
  await expect(page.locator('#import-notice')).toContainText('pas encore enregistré');
  await page.locator('#tree-button').click();
  await expect(page.getByRole('menuitemradio', { name: /Famille Rivet/ })).toContainText('5 personnes');
});

test('an unreadable file says so in the window, which takes another one', async ({ page }) => {
  await open(page);
  const address = page.url();
  await page.locator('#file').setInputFiles({ name: 'photo.ged', mimeType: 'text/plain', buffer: Buffer.from('rien') });
  const dialog = page.locator('#import-dialog');
  await expect(dialog.getByRole('alert').first()).toContainText('aucune fiche individuelle');
  await page.locator('#file').setInputFiles(mine);
  await expect(dialog).toContainText('Tout ce que contient ce fichier est déjà dans ton arbre.');
  await expect(dialog.getByRole('button', { name: 'Ajouter à l’arbre' })).toBeDisabled();
  await page.keyboard.press('Escape');
  await expect(page).toHaveURL(address);
  await page.goto(address.replace(/\/arbre\/([^/]+).*/, '/arbre/$1/import'));
  await expect(dialog).toContainText('Dépose ton fichier ici');
});

test('dates in words are understood, and people the file holds twice are joined with their unions', async ({ page }) => {
  await page.goto('/arbre/exemple');
  await page.locator('#file').setInputFiles(file('Double.ged',
    person('I1', 'Marc /Petit/', 'M', '9 November 1807', 'Bozel'), person('I2', 'Rose /Blanc/', 'F', '3 Février 1812', 'Bozel'), person('I3', 'Luc /Petit/', 'M', '17 Juillet 1840'),
    person('I4', 'Marc /Petit/', 'M', '9 NOV 1807', 'Bozel'), person('I5', 'Rose /Blanc/', 'F', '3 FEB 1812', 'Bozel'), person('I6', 'Zoé /Petit/', 'F', 'abt 1842'),
    family('F1', 'I1', 'I2', ['I3'], '1 MARR', '2 DATE 14 June 1835'), family('F2', 'I4', 'I5', ['I6'], '1 MARR', '2 DATE 14 JUN 1835')));
  const dialog = page.locator('#import-dialog');
  await expect(dialog.getByRole('checkbox', { name: /Réunir 2 personnes en double/ })).toBeChecked();
  await expect(dialog).toContainText('4 personnes · 1 famille');
  await expect(dialog.getByRole('radio')).toHaveCount(0);
  await dialog.getByRole('button', { name: 'Ouvrir le fichier' }).click();
  await expect(page.locator('#filename')).toContainText('Double');
  expect(await people(page)).toContain('4 personnes');
  await page.locator('#search').fill('Luc');
  await page.keyboard.press('Enter');
  if (!await page.locator('#person-profile').isVisible()) await page.locator('#open-active').click();
  await expect(page.locator('#person-profile')).toContainText('17 juillet 1840');
});
