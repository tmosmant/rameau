import { readFile } from 'node:fs/promises';
import { gzipSync } from 'node:zlib';
import { expect, test } from '@playwright/test';
import { readZip, writeZip } from '../src/zip.js';

// Every name here is made up.
const gedcom = `0 HEAD
1 GEDC
2 VERS 7.0
0 @I1@ INDI
1 NAME Paul /Rivet/
1 SEX M
1 BIRT
2 DATE 1900
1 FAMS @F1@
0 @I2@ INDI
1 NAME Anne /Colin/
1 SEX F
1 FAMS @F1@
0 @I3@ INDI
1 NAME Luc /Rivet/
1 SEX M
1 FAMC @F1@
0 @I4@ INDI
1 NAME Marc /Rivet/
1 SEX M
1 FAMC @F1@
2 STAT DISPROVEN
0 @I5@ INDI
1 NAME Rose /Secret/
1 SEX F
1 RESN CONFIDENTIAL
1 NOTE Un secret de famille
1 FAMC @F1@
0 @F1@ FAM
1 HUSB @I1@
1 WIFE @I2@
1 CHIL @I3@
1 CHIL @I4@
1 CHIL @I5@
1 CHIL @I6@
ceci n'est pas une ligne GEDCOM
0 TRLR
`;

async function importTree(page, source = gedcom) {
  await page.goto('/arbre/exemple');
  await page.locator('#file').setInputFiles({ name: 'Rivet.ged', mimeType: 'text/plain', buffer: Buffer.from(source) });
  await expect(page.locator('#filename')).toContainText('Rivet');
}

async function menuAction(page, name) {
  await page.locator('#tree-button').click();
  await page.getByRole('menuitem', { name }).click();
}

async function exported(page, name) {
  const waiting = page.waitForEvent('download');
  await menuAction(page, 'Exporter…');
  await page.locator('#export-dialog').getByRole('button', { name }).click();
  return readFile(await (await waiting).path(), 'utf8');
}

test('an imported tree says it is not saved, then survives a reload once saved', async ({ page }) => {
  const worker = page.waitForEvent('worker');
  await importTree(page);
  expect((await worker).url()).toContain('/assets/import-worker-');
  const notice = page.locator('#import-notice');
  await expect(notice).toContainText('pas encore enregistré');
  await notice.locator('summary').click();
  await expect(notice).toContainText('ceci n\'est pas une ligne GEDCOM');
  await expect(notice).toContainText('@I6@');
  await notice.getByRole('button', { name: 'Enregistrer cet arbre' }).click();
  await expect(page.locator('#tree-status')).toHaveText('Enregistré sur cet appareil');
  await notice.getByRole('button', { name: 'Fermer ce message' }).click();
  await expect(notice).toBeHidden();
  await page.reload();
  await expect(page.locator('#filename')).toContainText('Rivet');
  await expect(notice).toBeHidden();
});

test('a clean file only asks to be saved', async ({ page }) => {
  await importTree(page, '0 HEAD\n0 @I1@ INDI\n1 NAME Paul /Rivet/\n0 TRLR\n');
  await expect(page.locator('#import-notice details')).toHaveCount(0);
  await page.getByRole('button', { name: 'Enregistrer cet arbre' }).click();
  await expect(page.locator('#import-notice')).toBeHidden();
});

test('the export for sharing leaves confidential data out, the full export keeps it', async ({ page }) => {
  await importTree(page);
  const shared = await exported(page, /Pour partager/);
  expect(shared).not.toMatch(/Secret|secret|@I5@/);
  expect(shared).toContain('Luc /Rivet/');
  await expect(page.locator('#file-status')).toContainText('sans 1 fiche marquée confidentielle');
  expect(await exported(page, /Tout l’arbre/)).toContain('Un secret de famille');
});

test('a profile marked confidential says so and leaves the export for sharing', async ({ page }) => {
  await importTree(page);
  await page.locator('#search').fill('Luc');
  await page.keyboard.press('Enter');
  if (!await page.locator('#person-profile').isVisible()) await page.locator('#open-active').click();
  await expect(page.locator('#profile-confidential')).toBeHidden();
  await page.locator('#profile-edit').click();
  await page.getByRole('checkbox', { name: 'Fiche confidentielle' }).check();
  await expect(page.locator('#editor-status')).toHaveText('Modifications non enregistrées');
  await page.locator('#save-person').click();
  await expect(page.locator('#profile-confidential')).toBeVisible();
  await page.locator('#close-profile').click();
  expect(await exported(page, /Pour partager/)).not.toContain('Luc /Rivet/');
  expect(await exported(page, /Tout l’arbre/)).toContain('Luc /Rivet/');
});

test('a confirmed profile shows a check in the tree and keeps it in the file', async ({ page }) => {
  await importTree(page);
  await page.locator('#search').fill('Luc');
  await page.keyboard.press('Enter');
  if (!await page.locator('#person-profile').isVisible()) await page.locator('#open-active').click();
  await expect(page.locator('#profile-confirmed')).toBeHidden();
  await page.locator('#profile-edit').click();
  await page.getByRole('checkbox', { name: 'Fiche confirmée' }).check();
  await page.locator('#save-person').click();
  await expect(page.locator('#profile-confirmed')).toBeVisible();
  await page.locator('#close-profile').click();
  await expect(page.locator('.confirmed-badge')).toHaveCount(1);
  await expect(page.locator('.person-card[data-person="@I3@"] .confirmed-badge')).toBeVisible();
  const text = await exported(page, /Tout l’arbre/);
  expect(text).toContain('1 _CONFIRMED Y');
  // Closing the export goes back in the history, which would cancel a page load started meanwhile.
  await page.waitForURL(url => !url.pathname.endsWith('/export'));
  await importTree(page, text);
  await expect(page.locator('.person-card[data-person="@I3@"] .confirmed-badge')).toBeVisible();
});

test('the list of people is exported for a spreadsheet', async ({ page }) => {
  await importTree(page);
  const list = await exported(page, /CSV/);
  expect(list).toContain('Prénoms;Nom;Année de naissance;Lieu de naissance');
  expect(list).toContain('Luc;Rivet;');
});

test('a refuted filiation is told on the profile, not shown as a parent', async ({ page }) => {
  await importTree(page);
  await page.locator('#search').fill('Marc');
  await page.keyboard.press('Enter');
  if (!await page.locator('#person-profile').isVisible()) await page.locator('#open-active').click();
  const profile = page.locator('#person-profile');
  await expect(profile.getByRole('heading', { name: 'Filiation réfutée' })).toBeVisible();
  await expect(profile.locator('.relative-role')).toHaveCount(0);
});

test('notes that cite each other do not flood a profile', async ({ page }) => {
  const notes = Array.from({ length: 25 }, (_, index) => `0 @N${index}@ NOTE Niveau ${index}\n1 NOTE @N${index + 1}@\n1 NOTE @N${index + 1}@\n1 NOTE @N${index + 1}@`);
  await importTree(page, ['0 HEAD', '0 @I1@ INDI', '1 NAME Paul /Rivet/', '1 NOTE @N0@', ...notes, '0 @N25@ NOTE Fin', '0 TRLR'].join('\n'));
  await page.locator('#open-active').click();
  await expect(page.locator('.profile-notes')).toContainText('La suite n’est pas affichée ici');
  expect(await page.locator('.profile-notes .datum').count()).toBeLessThan(510);
});

test('detaching a relative asks to confirm first', async ({ page }) => {
  await page.goto('/arbre/exemple/personne/I8/modifier/famille');
  const editor = page.locator('#person-editor');
  const detach = editor.getByRole('button', { name: 'Détacher Philippe Moreau de cette famille', exact: true });
  await detach.click();
  const confirm = editor.getByRole('button', { name: 'Confirmer : Détacher Philippe Moreau de cette famille' });
  await expect(confirm).toHaveText('Détacher ?');
  await expect(editor.getByText('Philippe Moreau reste parent de Mathieu Moreau et Thomas Moreau.')).toBeVisible();
  // Going elsewhere calls it off.
  await page.locator('#editor-title').click();
  await expect(detach).toHaveText('');
  await detach.click();
  await confirm.click();
  await expect(detach).toHaveCount(0);
  await editor.getByRole('button', { name: 'Enregistrer' }).click();
  await expect(page.locator('#profile-title')).toHaveText('Élise Moreau');
  await expect(page.locator('#person-profile .kin-row', { hasText: 'Philippe Moreau' })).toHaveCount(0);
});

test('a tree is renamed, then deleted, from the same window', async ({ page }) => {
  await importTree(page);
  await page.locator('#tree-button').click();
  await page.getByRole('menuitem', { name: /Modifier « Rivet/ }).click();
  const dialog = page.getByRole('dialog');
  // A file that is not saved yet has nothing to delete.
  await expect(dialog.getByRole('button', { name: /Supprimer/ })).toBeHidden();
  await dialog.getByLabel('Nom de l’arbre').fill('Famille Rivet');
  await dialog.getByRole('button', { name: 'Enregistrer' }).click();
  await expect(page.locator('#filename')).toHaveText('Famille Rivet');
  await page.locator('#tree-button').click();
  await page.getByRole('menuitem', { name: 'Modifier « Famille Rivet »' }).click();
  await dialog.getByRole('button', { name: 'Supprimer l’arbre…' }).click();
  await dialog.getByRole('button', { name: 'Garder l’arbre' }).click();
  await expect(dialog.getByLabel('Nom de l’arbre')).toHaveValue('Famille Rivet');
  await dialog.getByRole('button', { name: 'Supprimer l’arbre…' }).click();
  await expect(dialog).toContainText('sera effacé de cet appareil');
  await dialog.getByRole('button', { name: 'Supprimer', exact: true }).click();
  await expect(dialog).toBeHidden();
  await expect(page.locator('#filename')).toHaveText('Famille Moreau');
  await page.locator('#tree-button').click();
  await expect(page.getByText('Famille Rivet', { exact: true })).toHaveCount(0);
});

test('two tabs cannot overwrite each other', async ({ context, page }) => {
  await importTree(page);
  await page.getByRole('button', { name: 'Enregistrer cet arbre' }).click();
  await expect(page.locator('#tree-status')).toHaveText('Enregistré sur cet appareil');
  const other = await context.newPage();
  await other.goto(page.url());
  await expect(other.locator('#filename')).toContainText('Rivet');
  const rename = async (tab, given) => {
    await tab.locator('#edit-active').click();
    await tab.locator('#person-form input').first().fill(given);
    await tab.locator('#save-person').click();
  };
  await rename(page, 'Premier');
  await expect(page.locator('#person-editor')).toBeHidden();
  await rename(other, 'Second');
  await expect(other.locator('#editor-error')).toContainText('dans un autre onglet');
  await expect(other.locator('#person-editor')).toBeVisible();
  await page.reload();
  await expect(page.locator('#active-name')).toContainText('Premier');
});

test('the tree can be explored with the keyboard alone', async ({ page }) => {
  await page.goto('/arbre/exemple');
  const name = page.locator('#active-name');
  await expect(name).not.toBeEmpty();
  const start = await name.textContent();
  const cards = page.locator('.cards');
  const transform = await cards.evaluate(element => element.style.transform);
  await page.keyboard.press('Shift+ArrowRight');
  await expect.poll(() => cards.evaluate(element => element.style.transform)).not.toBe(transform);
  await expect(name).toHaveText(start);
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('ArrowUp');
  await expect(name).not.toHaveText(start);
  const parent = await name.textContent();
  await page.keyboard.press('Enter');
  await expect(page.locator('#profile-title')).toHaveText(parent);
  await page.keyboard.press('Escape');
  await expect(page.locator('#person-profile')).toBeHidden();
  await page.keyboard.press('l');
  await expect(page.locator('#tools-dialog .group-list')).toBeVisible();
});

test('opening a record moves the tree just enough to keep its person in sight', async ({ page }) => {
  await page.setViewportSize({ width: 1920, height: 650 });
  await page.goto('/arbre/exemple');
  const record = page.locator('#person-profile');
  const covered = page.locator('[data-person="@I9@"] .card-toggle');
  const before = await covered.boundingBox();
  expect(before.x + before.width).toBeGreaterThan(1920 - 640);
  await covered.click();
  await expect(record).toBeVisible();
  await expect.poll(async () => { const box = await covered.boundingBox(); return Math.round(box.x + box.width); }).toBeLessThanOrEqual(1920 - 640 - 14);
  await page.waitForTimeout(300); // The end of the glide.
  const after = await covered.boundingBox();
  expect(before.x - after.x).toBeLessThan(100);

  await page.keyboard.press('Escape');
  const inSight = page.locator('[data-person="@I1@"] .card-toggle');
  const still = await inSight.boundingBox();
  await inSight.click();
  await expect(record).toBeVisible();
  await page.waitForTimeout(300);
  expect((await inSight.boundingBox()).x).toBe(still.x);
});

test('the years go by once on the home page', async ({ page }) => {
  await page.goto('/bienvenue');
  // The years go by once, then the whole drawing stays.
  const curtain = page.locator('#map-time rect');
  await expect(page.locator('.map-now')).toHaveClass(/is-shown/);
  await expect(curtain).toHaveAttribute('width', '1366', { timeout: 15000 });
});

test('the ancestors can be drawn as lives along the years', async ({ page }) => {
  await page.goto('/arbre/exemple/ancetres/I8?forme=frise');
  await expect(page.locator('#chart-lives')).toHaveAttribute('aria-pressed', 'true');
  await page.locator('.life-who', { hasText: 'Lucie Bernard' }).click();
  await expect(page.locator('#profile-title')).toHaveText('Lucie Bernard');
});

for (const width of [320, 360, 390, 768]) {
  test(`nothing overlaps or overflows at ${width} px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 640 });
    await importTree(page);
    const [legend, zoom] = [await page.locator('.legend').boundingBox(), await page.locator('.zoom').boundingBox()];
    expect(legend).not.toBeNull();
    expect(legend.x + legend.width <= zoom.x || legend.y + legend.height <= zoom.y).toBe(true);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    await expect(page.getByRole('button', { name: 'Enregistrer cet arbre' })).toBeInViewport({ ratio: 1 });
  });
}

test('a GEDZIP import retains its attachments when exported again', async ({ page }) => {
  const encode = value => new TextEncoder().encode(value);
  const archive = writeZip([
    { path: 'gedcom.ged', bytes: encode('0 @I1@ INDI\n1 NAME Paul /Rivet/\n1 OBJE @M1@\n0 @M1@ OBJE\n1 FILE media/acte.pdf\n0 TRLR') },
    { path: 'media/acte.pdf', bytes: encode('%PDF-1.7') },
  ]);
  await page.goto('/arbre/exemple');
  await page.locator('#file').setInputFiles({ name: 'Rivet.zip', mimeType: 'application/zip', buffer: Buffer.from(await archive.arrayBuffer()) });
  await expect(page.locator('#tree-status')).toHaveText('Enregistré sur cet appareil');
  await expect(page.locator('#file-status')).toBeEmpty();
  await page.reload();
  await expect(page.locator('#filename')).toHaveText('Rivet');
  const waiting = page.waitForEvent('download');
  await menuAction(page, 'Exporter…');
  await page.getByRole('button', { name: /Avec les photos/ }).click();
  const entries = readZip(await readFile(await (await waiting).path()));
  const document = entries.find(entry => entry.path.endsWith('.pdf'));
  expect(document?.path).toMatch(/^medias\//);
  expect(new TextDecoder().decode(await document.read())).toBe('%PDF-1.7');
});

// The reading is done by the server: here it answers with a made-up act.
async function readAct(page, { saved = true, files = false, text = 'Acte de Luc Rivet', file } = {}) {
  const person = more => ({ role: 'père', sexe: 'M', age: '', metier: '', residence: '', naissance_date: '', naissance_lieu: '', deces_date: '', deces_lieu: '', feu: false, pere: '', mere: '', ...more });
  const tree = { id: 'a1', name: 'Acte', role: 'owner', revision: 1, people: 2, nodes: [] };
  await page.route('**/api/me', route => route.fulfill({ json: { user: { email: 'test@example.org', files, acts: true } } }));
  await page.route('**/api/trees*', route => route.request().method() !== 'POST' ? route.fulfill({ json: { trees: [] } })
    : saved ? route.fulfill({ status: 201, json: tree }) : route.fulfill({ status: 507, json: { error: 'Plus de place pour cet arbre.' } }));
  await page.route('**/api/acts/text', route => route.fulfill({ contentType: 'text/event-stream', body: `data: ${JSON.stringify({ choices: [{ delta: { content: text } }] })}\n\n` }));
  await page.route('**/api/acts/facts', route => route.fulfill({ json: {
    type: 'naissance', date: '02/01/1925', lieu: 'Annecy', mariages: [],
    personnes: [person({ id: 'p1', role: 'sujet', prenoms: 'Luc', nom: 'RIVET', naissance_date: '01/01/1925', pere: 'p2' }), person({ id: 'p2', prenoms: 'Paul', nom: 'RIVET' })],
  } }));
  await page.goto('/arbre/exemple/acte');
  const dialog = page.locator('#act-dialog');
  await expect(dialog.getByRole('button', { name: 'Choisir une photo ou un PDF' })).toBeVisible();
  const pixel = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';
  await page.locator('#act-file').setInputFiles(file ?? { name: 'acte.png', mimeType: 'image/png', buffer: Buffer.from(pixel, 'base64') });
  await expect(dialog.getByRole('heading', { name: file ? '2 actes dans ce document' : 'Acte de naissance' })).toBeVisible();
  return dialog;
}

test('an act is compared with its document, then its people join the tree', async ({ page }) => {
  const dialog = await readAct(page);
  await expect(dialog.getByAltText('Page 1 du document')).toBeVisible();
  await dialog.getByRole('button', { name: 'Texte lu' }).click();
  await expect(dialog.getByRole('textbox', { name: /Corrige le texte/ })).toHaveValue('Acte de Luc Rivet');
  await expect(dialog.getByRole('heading', { name: 'Paul Rivet' })).toBeVisible();
  // Leaving asks first, and staying keeps everything.
  await dialog.getByRole('button', { name: 'Fermer' }).click();
  await dialog.getByRole('button', { name: 'Continuer' }).click();
  await dialog.getByRole('button', { name: /Ajouter à l’arbre/ }).click();
  await expect(dialog).toBeHidden();
  await expect(page.locator('#profile-title')).toHaveText('Luc Rivet');
});

test('an act attached to a profile without a photo does not become its portrait', async ({ page }) => {
  await page.route('**/api/trees/a1/**', route => route.fulfill({ json: { id: 'a1', name: 'Acte', role: 'owner', revision: 2, people: 2, nodes: [] } }));
  const dialog = await readAct(page, { files: true });
  await dialog.getByRole('button', { name: /Ajouter à l’arbre/ }).click();
  await expect(page.locator('#profile-title')).toHaveText('Luc Rivet');
  // The thumbnail of the gallery is there: the avatar had its chance to follow.
  await expect(page.locator('.media-grid .media-frame img')).toHaveCount(1);
  await expect(page.locator('#profile-avatar')).toHaveText('LR');
});

test('an act that cannot be saved stays open and says why', async ({ page }) => {
  const dialog = await readAct(page, { saved: false });
  await dialog.getByRole('button', { name: /Ajouter à l’arbre/ }).click();
  await expect(dialog.getByRole('alert')).toHaveText('Plus de place pour cet arbre.');
  await dialog.getByRole('button', { name: 'Annuler' }).click();
  await dialog.getByRole('button', { name: 'Abandonner' }).click();
  await expect(dialog).toBeHidden();
});

test('on a phone, the result, the document and its text take turns', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 640 });
  const dialog = await readAct(page);
  const [result, image] = [dialog.locator('.act-result'), dialog.getByAltText('Page 1 du document')];
  await expect(image).toBeHidden();
  await dialog.getByRole('button', { name: 'Document', exact: true }).click();
  await expect(image).toBeVisible();
  await expect(result).toBeHidden();
  await dialog.getByRole('button', { name: 'Résultat' }).click();
  await expect(result).toBeVisible();
  expect(await dialog.evaluate(element => element.scrollWidth - element.clientWidth)).toBeLessThanOrEqual(0);
});

test('a GEDCOM 7 archive shows its dates, its people without a record and the photo of an event', async ({ page }) => {
  const pixel = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');
  const tree = ['0 HEAD', '1 GEDC', '2 VERS 7.0', '0 @I1@ INDI', '1 NAME Paul /de Rivet/', '2 SPFX de', '2 SURN Rivet', '1 BIRT', '2 DATE FRENCH_R 12 GERM 6',
    '3 TIME 08:30', '3 PHRASE le jour des Rameaux', '2 OBJE @O1@', '1 ASSO @VOID@', '2 PHRASE Jean Colin', '2 ROLE GODP', '1 NO MARR',
    '0 @O1@ OBJE', '1 FILE media/acte%20de%20naissance.png', '2 FORM image/png', '0 TRLR'].join('\n');
  const archive = writeZip([
    { path: 'gedcom.ged', bytes: new TextEncoder().encode(tree) },
    { path: 'media/acte de naissance.png', bytes: pixel },
    { path: 'media/voix.mp3', bytes: new TextEncoder().encode('ID3') },
  ]);
  await page.goto('/arbre/exemple');
  await page.locator('#file').setInputFiles({ name: 'Rivet.gdz', mimeType: 'application/octet-stream', buffer: Buffer.from(await archive.arrayBuffer()) });
  await expect(page.locator('#tree-status')).toHaveText('Enregistré sur cet appareil');
  await expect(page.locator('#import-notice')).toContainText('1 anomalie');
  await page.locator('#import-notice summary').click();
  await expect(page.locator('#import-notice')).toContainText('media/voix.mp3');
  await page.locator('#open-active').click();
  const profile = page.locator('#person-profile');
  await expect(page.locator('#profile-title')).toHaveText('Paul de Rivet');
  await expect(profile).toContainText('12 germinal an VI (1 avril 1798) à 08:30 (« le jour des Rameaux »)');
  await expect(profile.locator('.datum', { hasText: 'Parrain ou marraine' })).toContainText('Jean Colin');
  await expect(profile.locator('.datum', { hasText: 'N’a pas eu lieu' })).toContainText('Mariage');
  await expect(profile.locator('.media-link img')).toBeVisible();
  const opened = page.waitForEvent('popup');
  await profile.locator('.media-link').click();
  expect((await opened).url()).toMatch(/^blob:/);
});

// A picture whose four quarters have their own colour: red, green, blue, yellow.
async function quarters(page) {
  const data = await page.evaluate(() => {
    const canvas = Object.assign(document.createElement('canvas'), { width: 800, height: 800 });
    const context = canvas.getContext('2d');
    for (const [index, color] of ['#f00', '#0f0', '#00f', '#ff0'].entries()) {
      context.fillStyle = color;
      context.fillRect(index % 2 * 400, Math.floor(index / 2) * 400, 400, 400);
    }
    return canvas.toDataURL('image/png').split(',')[1];
  });
  return { name: 'Paul.png', mimeType: 'image/png', buffer: Buffer.from(data, 'base64') };
}
const cornerColor = image => image.evaluate(async element => {
  await element.decode();
  const canvas = Object.assign(document.createElement('canvas'), { width: 1, height: 1 });
  const context = canvas.getContext('2d');
  context.drawImage(element, element.naturalWidth * 0.8, element.naturalHeight * 0.8, 1, 1, 0, 0, 1, 1);
  return [...context.getImageData(0, 0, 1, 1).data].slice(0, 3).map(value => Math.round(value / 255));
});

test('a profile photo is added, framed, kept after a reload, then removed', async ({ page }) => {
  await importTree(page);
  await page.locator('#open-active').click();
  const photo = page.locator('#profile-photo');
  await photo.click();
  await expect(page).toHaveURL(/\/photo-de-profil$/);
  const dialog = page.locator('#portrait-dialog');
  await dialog.locator('input[type="file"]').setInputFiles(await quarters(page));
  const stage = dialog.locator('.portrait-stage');
  await expect(stage.locator('img')).toBeVisible();
  // Zoom on the middle, then drag the picture down and right to its red corner.
  await dialog.getByRole('slider', { name: 'Zoom' }).fill('0.5');
  const box = await stage.boundingBox();
  await page.mouse.move(box.x + 100, box.y + 100);
  await page.mouse.down();
  await page.mouse.move(box.x + 900, box.y + 900, { steps: 5 });
  await page.mouse.up();
  await expect(dialog).toBeVisible();
  await dialog.getByRole('button', { name: 'Enregistrer' }).click();
  await expect(dialog).toBeHidden();
  await expect(page).toHaveURL(/\/personne\/I\d$/);
  const avatar = page.locator('#profile-avatar img');
  expect(await cornerColor(avatar)).toEqual([1, 0, 0]);
  await page.reload();
  expect(await cornerColor(avatar)).toEqual([1, 0, 0]);
  expect(await cornerColor(page.locator('.person-card .avatar img').first())).toEqual([1, 0, 0]);
  // The original is untouched, and the framing opens as it was left.
  await page.locator('.media-thumb').first().click();
  expect(await cornerColor(page.locator('.media-view img'))).toEqual([1, 1, 0]);
  await page.locator('#media-dialog').getByRole('button', { name: 'Recadrer' }).click();
  await expect(dialog.getByRole('slider', { name: 'Zoom' })).toHaveValue('0.5');
  await dialog.getByRole('button', { name: 'Retirer' }).click();
  await expect(dialog).toBeHidden();
  await expect(avatar).toHaveCount(0);
  await expect(page.locator('#profile-avatar')).not.toBeEmpty();
  await expect(page.locator('.media-grid .media-thumb')).toHaveCount(1);
});

// Two pages of a made-up register, photographed side by side.
async function openRegister(page) {
  const urls = await Promise.all(['gauche', 'droite'].map(async side => `data:image/jpeg;base64,${await readFile(new URL(`fixtures/registre-${side}.jpg`, import.meta.url), 'base64')}`));
  await page.goto('about:blank');
  const book = await page.evaluate(async sources => {
    const canvas = Object.assign(document.createElement('canvas'), { width: 2000, height: 1400 });
    for (const [index, src] of sources.entries()) {
      const image = Object.assign(new Image(), { src });
      await image.decode();
      canvas.getContext('2d').drawImage(image, index * 1000, 0);
    }
    return canvas.toDataURL('image/jpeg', 0.8).split(',')[1];
  }, urls);
  return { name: 'registre.jpg', mimeType: 'image/jpeg', buffer: Buffer.from(book, 'base64') };
}

test('both pages of an open book are read, and each of its acts can be added', async ({ page }) => {
  const file = await openRegister(page);
  const sent = page.waitForRequest('**/api/acts/text');
  const dialog = await readAct(page, { file, text: '## Naissance de Luc Rivet\nLe premier janvier…\n\n## Mariage de Paul Rivet\nLe deux avril…' });
  expect((await sent).postDataJSON().images).toHaveLength(2);
  await expect(dialog.getByAltText('Page de gauche du document')).toBeVisible();
  await dialog.getByRole('button', { name: 'Page de droite' }).click();
  await expect(dialog.getByAltText('Page de droite du document')).toBeVisible();
  await dialog.getByRole('button', { name: /Naissance de Luc Rivet/ }).click();
  await dialog.getByRole('button', { name: /Ajouter à l’arbre/ }).click();
  // The other act waits in the page, under the profile just added.
  await expect(page.locator('#profile-title')).toHaveText('Luc Rivet');
  await page.keyboard.press('Escape');
  await expect(page.locator('#act-strip')).toContainText('Encore 1 acte à lire');
  await page.getByRole('button', { name: 'Choisir un acte' }).click();
  await expect(dialog.getByRole('button', { name: /Naissance de Luc Rivet/ })).toContainText('Ajouté à l’arbre');
  await dialog.getByRole('button', { name: 'Fermer' }).click();
  await expect(page.locator('#act-strip')).toBeHidden();
});

test('a reading put aside keeps its corrections, and the tab does not close without asking', async ({ page }) => {
  const dialog = await readAct(page);
  await dialog.getByRole('textbox', { name: 'Prénoms' }).first().fill('Lucien');
  await dialog.getByRole('button', { name: 'Réduire', exact: true }).click();
  await expect(dialog).toBeHidden();
  await expect(page).not.toHaveURL(/acte/);
  await page.getByRole('button', { name: 'Ancêtres' }).click();
  const strip = page.locator('#act-strip');
  await expect(strip).toContainText('Acte de naissance à vérifier');
  const asked = page.waitForEvent('dialog');
  page.close({ runBeforeUnload: true });
  const question = await asked;
  expect(question.type()).toBe('beforeunload');
  await question.dismiss();
  await strip.getByRole('button', { name: 'Vérifier' }).click();
  await expect(dialog.getByRole('textbox', { name: 'Prénoms' }).first()).toHaveValue('Lucien');
  // The way back puts it aside too.
  await page.goBack();
  await expect(dialog).toBeHidden();
  await expect(strip).toBeVisible();
});

test('a failure in the browser is reported without any name', async ({ page }) => {
  const pixel = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';
  const reports = [];
  await page.route('**/api/errors', route => {
    reports.push(route.request().postDataJSON());
    return route.fulfill({ status: 204 });
  });
  // The browser cannot draw the photo: the person is told, and so is the server.
  await page.addInitScript(() => { HTMLCanvasElement.prototype.toBlob = () => { throw new TypeError('Rose Secret'); }; });
  await page.goto('/arbre/exemple/personne/I1');
  await page.locator('#profile-photo').click();
  await page.locator('#portrait-dialog input[type="file"]').setInputFiles({ name: 'Rose Secret.png', mimeType: 'image/png', buffer: Buffer.from(pixel, 'base64') });
  await expect(page.locator('#portrait-dialog .media-error')).toHaveText('Rose Secret');
  await expect.poll(() => reports).toHaveLength(1);
  expect(reports[0]).toEqual({ name: 'TypeError', place: 'portrait', at: expect.any(Array) });
  for (const frame of reports[0].at) expect(frame).toMatch(/^[\w-]+\.js:\d+:\d+$/);
});

test('a crash while a file is read is reported, although its worker stops at once', async ({ page, context }) => {
  const reports = [];
  await context.route('**/api/errors', route => {
    reports.push(route.request().postDataJSON());
    return route.fulfill({ status: 204 });
  });
  // The first thing the reader of files needs is broken.
  await context.route('**/assets/import-worker-*.js', async route => {
    const response = await route.fetch();
    await route.fulfill({ response, body: `self.TextDecoder = class { constructor() { throw new TypeError('Rose Secret'); } };\n${await response.text()}` });
  });
  await page.goto('/arbre/exemple');
  await page.locator('#file').setInputFiles({ name: 'Rivet.ged', mimeType: 'text/plain', buffer: Buffer.from(gedcom) });
  await expect(page.locator('#file-status')).toHaveText('Rose Secret');
  await expect.poll(() => reports).toEqual([{ name: 'TypeError', place: 'import', at: expect.any(Array) }]);
});

test('a marriage and relatives are added from Modifier, and saved together', async ({ page }) => {
  await page.goto('/arbre/exemple/personne/I7');
  const profile = page.locator('#person-profile');
  await expect(profile.getByRole('heading', { name: 'Mathieu Moreau' })).toBeVisible();
  await expect(profile.getByRole('button', { name: /Détacher|Ajouter un (parent|enfant)|Ajouter une union/ })).toHaveCount(0);
  await profile.getByRole('button', { name: 'Modifier : Famille' }).click();
  const editor = page.locator('#person-editor');
  const press = name => editor.getByRole('button', { name, exact: true }).click();
  await press('Ajouter une union');
  await page.keyboard.type('Claire');
  await press('Créer une nouvelle personne');
  await editor.locator('#kin-surname').fill('Durand');
  await press('Ajouter');
    await page.keyboard.type('12/06/2015');
  await press('Ajouter un enfant');
  await press('Créer une nouvelle personne');
  await expect(editor.locator('#kin-surname')).toHaveValue('Moreau');
  await editor.locator('#kin-given').fill('Zoé');
  // The child still being typed is saved with the rest.
  await press('Enregistrer');
  await expect(editor).toBeHidden();
  for (const text of ['Claire Durand', '12 juin 2015', 'Zoé Moreau']) await expect(profile.getByText(text).last()).toBeVisible();
});

test('cancelling leaves the family as it was', async ({ page }) => {
  await page.goto('/arbre/exemple/personne/I7/modifier/famille');
  const editor = page.locator('#person-editor');
  await editor.getByRole('button', { name: 'Détacher Philippe Moreau de cette famille', exact: true }).click();
  await editor.getByRole('button', { name: 'Confirmer : Détacher Philippe Moreau de cette famille' }).click();
  await expect(editor.getByText('Philippe Moreau')).toHaveCount(0);
  await editor.getByRole('button', { name: 'Annuler' }).click();
  await editor.getByRole('button', { name: 'Abandonner' }).click();
  await expect(page.locator('#person-profile').getByText('Philippe Moreau')).toBeVisible();
});

test('the date of a marriage is one click away, and an empty one writes nothing', async ({ page }) => {
  await page.goto('/arbre/exemple/personne/I7/modifier/unions');
  const editor = page.locator('#person-editor');
  const profile = page.locator('#person-profile');
  await editor.getByRole('button', { name: 'Ajouter une union' }).click();
  await editor.getByRole('button', { name: 'Créer une nouvelle personne' }).click();
  await editor.locator('#kin-given').fill('Claire');
  await page.keyboard.press('Enter');
  await editor.getByRole('button', { name: 'Enregistrer' }).click();
  await expect(profile.getByText('Claire').last()).toBeVisible();
  await expect(profile.locator('.family-events')).toHaveCount(0);
  await profile.getByRole('button', { name: 'Modifier cette union' }).click();
  await expect(editor.locator('[data-family] [data-field="DATE"]')).toBeFocused();
  await page.keyboard.type('juin 1950');
  await editor.getByLabel('Témoin', { exact: true }).fill('Luc Petit');
  await editor.getByRole('radio', { name: 'Religieux' }).check();
  await editor.getByRole('button', { name: 'Ajouter un autre mariage' }).click();
  await page.keyboard.type('mai 1950');
  await editor.getByRole('button', { name: 'Enregistrer' }).click();
  await expect(profile.locator('.family-events')).toContainText(/Mariage religieux\s*juin 1950[\s\S]*Luc Petit[\s\S]*Mariage civil\s*mai 1950/);
});

test('a profile shows the years of relatives, and a source on one line', async ({ page }) => {
  await page.goto('/arbre/exemple');
  await page.locator('#file').setInputFiles({ name: 'Rivet.ged', mimeType: 'text/plain', buffer: Buffer.from('0 HEAD\n1 GEDC\n2 VERS 7.0\n0 @I1@ INDI\n1 NAME Paul /Rivet/\n1 SEX M\n1 BIRT\n2 DATE 4 NOV 1921\n2 SOUR @S1@\n1 FAMC @F1@\n0 @I2@ INDI\n1 NAME Joseph /Rivet/\n1 SEX M\n1 BIRT\n2 DATE 1890\n1 DEAT\n2 DATE 1961\n1 FAMS @F1@\n0 @F1@ FAM\n1 HUSB @I2@\n1 CHIL @I1@\n0 @S1@ SOUR\n1 TITL Registre de 1921\n0 TRLR\n') });
  await page.getByRole('button', { name: 'Ouvrir la fiche de Paul Rivet' }).click();
  const profile = page.locator('#person-profile');
  await expect(profile.getByRole('button', { name: 'Père Joseph Rivet' })).toContainText('1890 – 1961');
  await expect(profile.locator('.life-event .datum')).toHaveText(/^\s*Source\s*Registre de 1921\s*$/);
});

test('a tree is shared to be read or changed, and unshared', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  const tree = { id: '11111111-1111-4111-8111-111111111111', name: 'Rivet', role: 'owner', revision: 1, people: 5 };
  let people = [];
  await page.route('**/api/me', route => route.fulfill({ json: { user: { email: 'luc@example.org', verified: true, files: false, acts: false } } }));
  await page.route('**/api/trees', route => route.fulfill({ json: { owned: [tree], shared: [] } }));
  await page.route('**/api/trees/*/gedcom', route => route.fulfill({ body: gzipSync(gedcom), headers: { 'X-Tree': encodeURIComponent(JSON.stringify(tree)) } }));
  await page.route('**/api/trees/*/shares', route => {
    const request = route.request();
    if (request.method() !== 'GET') {
      const { email, role } = request.postDataJSON();
      if (email === 'luc@example.org') return route.fulfill({ status: 400, json: { error: 'Tu as déjà accès à tes propres arbres.' } });
      people = [...people.filter(person => person.email !== email), ...request.method() === 'POST' ? [{ email, role }] : []];
    }
    return route.fulfill({ json: { people } });
  });
  await page.goto(`/arbre/${tree.id}/partage`);
  const dialog = page.getByRole('dialog', { name: 'Partager l’arbre' });
  const status = dialog.getByRole('status');
  await expect(dialog.getByText('Personne pour l’instant.')).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Copier le lien' })).toBeHidden();
  const field = dialog.getByLabel('Adresse email de la personne');
  await field.fill('luc@example.org');
  await field.press('Enter');
  await expect(dialog.getByRole('alert')).toHaveText('Tu as déjà accès à tes propres arbres.');
  await field.fill('anne@example.org');
  await dialog.getByRole('radio', { name: /^Partage total/ }).check();
  await field.press('Enter');
  await expect(status).toHaveText('anne@example.org peut maintenant voir et modifier tout l’arbre.');
  await expect(dialog.getByRole('alert')).toHaveCount(0);
  await expect(field).toHaveValue('');
  await expect(dialog.getByRole('radio', { name: /^Lecture seule/ })).toBeChecked();
  const right = dialog.getByRole('combobox', { name: 'Droit de anne@example.org' });
  await expect(right).toHaveValue('editor');
  await dialog.getByRole('button', { name: 'Copier le lien' }).click();
  await expect(dialog.getByRole('button', { name: 'Lien copié' })).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(`${new URL(page.url()).origin}/arbre/${tree.id}`);
  // Taking someone back gives them what they had.
  await dialog.getByRole('button', { name: 'Retirer anne@example.org' }).click();
  await expect(status).toContainText('anne@example.org ne voit plus l’arbre.');
  await expect(dialog.getByText('Personne pour l’instant.')).toBeVisible();
  await dialog.getByRole('button', { name: 'Annuler' }).click();
  await expect(right).toHaveValue('editor');
  await right.selectOption('Lecture seule');
  await expect(status).toHaveText('anne@example.org peut maintenant voir l’arbre, sans le modifier.');
  expect(people).toEqual([{ email: 'anne@example.org', role: 'reader' }]);
});

test('a tree shared in full is changed like one’s own, except its name and its sharing', async ({ page }) => {
  const tree = { id: '11111111-1111-4111-8111-111111111111', name: 'Rivet', role: 'editor', owner: 'luc@example.org', revision: 1, people: 5, nodes: [] };
  let saved = 0;
  await page.route('**/api/me', route => route.fulfill({ json: { user: { email: 'anne@example.org', verified: true, files: false, acts: false } } }));
  await page.route('**/api/trees', route => route.fulfill({ json: { owned: [], shared: [tree] } }));
  await page.route('**/api/trees/*/gedcom*', route => {
    if (route.request().method() === 'GET') return route.fulfill({ body: gzipSync(gedcom), headers: { 'X-Tree': encodeURIComponent(JSON.stringify(tree)) } });
    saved++;
    return route.fulfill({ json: { ...tree, revision: 2 } });
  });
  await page.goto(`/arbre/${tree.id}/personne/I3/modifier`);
  await expect(page.locator('#tree-status')).toHaveText('Partagé par luc@example.org · tu peux le modifier');
  await page.locator('#person-editor').getByLabel('Prénom(s)').first().fill('Lucien');
  await page.locator('#person-editor').getByRole('button', { name: /^Enregistrer/ }).click();
  await expect(page.locator('#person-profile')).toContainText('Lucien Rivet');
  expect(saved).toBe(1);
  await page.goto(`/arbre/${tree.id}/arbres`);
  const menu = page.locator('#tree-menu');
  await expect(menu.getByText('de luc@example.org · tu peux le modifier')).toBeVisible();
  await expect(menu.getByRole('menuitem', { name: /Partager|Modifier/ })).toHaveCount(0);
  await page.goto(`/arbre/${tree.id}/renommer`);
  await expect(page.locator('#file-status')).toContainText('Cet arbre ne peut pas être modifié.');
});

test('a shared tree can be read but not changed', async ({ page }) => {
  const tree = { id: '11111111-1111-4111-8111-111111111111', name: 'Rivet', role: 'reader', owner: 'luc@example.org', revision: 1, nodes: [] };
  await page.route('**/api/me', route => route.fulfill({ json: { user: { email: 'anne@example.org', verified: true, files: false, acts: false } } }));
  await page.route('**/api/trees', route => route.fulfill({ json: { owned: [], shared: [tree] } }));
  await page.route('**/api/trees/*/gedcom', route => route.fulfill({ body: gzipSync(gedcom), headers: { 'X-Tree': encodeURIComponent(JSON.stringify(tree)) } }));
  await page.goto(`/arbre/${tree.id}/personne/I3`);
  await expect(page.locator('#tree-status')).toHaveText('Partagé par luc@example.org · lecture seule');
  const profile = page.locator('#person-profile');
  await expect(profile.getByText('Parents et fratrie')).toBeVisible();
  await expect(profile.getByRole('button', { name: /Modifier|Ajouter/ })).toHaveCount(0);
  await page.goto(`/arbre/${tree.id}/personne/I3/ajouter/enfant/nouveau`);
  await expect(page.locator('#file-status')).toContainText('Ce lien ne peut pas être ajouté ici.');
  await expect(page.locator('#person-editor')).toBeHidden();
});
