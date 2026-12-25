import { expect, test } from '@playwright/test';
import { news } from '../src/news.js';

const now = new Date(2026, 11, 24, 16, 12).getTime();
const hour = 60 * 60 * 1000;
const day = 24 * hour;
const account = (email, seen, trees, people, changedAt = null, verified = true) => ({ email, verified, createdAt: now - 20 * day, seenAt: now - seen * day, trees, people, changedAt });
const figures = {
  now, days: 30,
  activity: Array.from({ length: 26 }, (_, index) => ({ hour: Math.floor((now - index * day) / hour), author: index % 4 ? 'jean@example.org' : 'admin@example.org', action: ['edit', 'merge', 'act', 'create'][index % 4], changes: (index * 7) % 31 })),
  accounts: [account('jean@example.org', 0, 1, 720, now - hour), account('admin@example.org', 0, 5, 637, now - day), account('une.adresse.assez.longue@example.org', 9, 1, 419, null, false)],
  shares: { reader: 2 },
  storage: { database: 532480, maxDatabase: 4e8, files: 23_400_000, fileCount: 11, maxFiles: 8e9, lastBackup: null },
};

const quota = (name, used, limit, rameau) => ({ name, used, limit, rameau });
const quotas = {
  resetsAt: Date.UTC(2026, 11, 25),
  quotas: [quota('requests', 3089, 1e5, 183), quota('rowsRead', 38_223, 5e6, 38_223), quota('rowsWritten', 318, 1e5, 318), quota('neurons', 8456, 1e4, null),
    quota('fileBytes', 7_336_684, 1e10, 7_336_684), quota('fileWrites', 28, 1e6, 15), quota('fileReads', 186, 1e7, 186)],
};

async function signIn(page, admin) {
  // The window of what is new has been read.
  await page.addInitScript(id => localStorage.setItem('rameau-news', id), news[0].id);
  await page.route('**/api/me', route => route.fulfill({ json: { user: { email: 'admin@example.org', verified: true, files: true, acts: true, ...admin && { admin } } } }));
  await page.route('**/api/trees', route => route.fulfill({ json: { owned: [], shared: [] } }));
  await page.route('**/api/admin', route => route.fulfill({ json: figures }));
  await page.route('**/api/admin/quotas', route => route.fulfill({ json: quotas }));
  await page.clock.setFixedTime(now);
}

test('the administrator finds the dashboard in the account menu', async ({ page }) => {
  await signIn(page, true);
  await page.goto('/arbre/exemple');
  await page.locator('#account').click();
  await page.getByRole('menuitem', { name: 'Tableau de bord' }).click();
  await expect(page).toHaveURL(/\/admin$/);
  const dialog = page.getByRole('dialog', { name: 'Tableau de bord' });
  await expect(dialog).toContainText('3 comptes');
  await expect(dialog).toContainText('2 personnes ont utilisé');
  await expect(dialog.getByRole('row', { name: /une.adresse/ })).toContainText('15 déc. 2026, 16:12');
  await dialog.getByRole('button', { name: 'Activité' }).click();
  await expect(page).toHaveURL(/\/admin\/activite$/);
  await expect(dialog.locator('.day-chart li')).toHaveCount(30);
  await dialog.locator('.day-chart li').last().hover();
  await expect(dialog.locator('[data-day-note]')).toContainText('jeudi 24 décembre');
  await dialog.getByRole('button', { name: 'Quotas' }).click();
  await expect(page).toHaveURL(/\/admin\/quotas$/);
  await expect(dialog.getByRole('row', { name: /Lignes lues dans la base/ })).toContainText('0,8');
  await expect(dialog.locator('.is-high')).toHaveText(/85/);
  await dialog.getByRole('button', { name: 'Actualiser' }).click();
  await expect(dialog.locator('.is-high')).toHaveText(/85/);
  await dialog.getByRole('button', { name: 'Retour' }).click();
  await expect(page).toHaveURL(/\/arbre\/exemple$/);
  await page.setViewportSize({ width: 390, height: 800 });
  await page.goto('/admin');
  await expect(dialog).toContainText('jean@example.org');
  for (const name of ['Comptes', 'Activité', 'Quotas']) {
    await dialog.getByRole('button', { name }).click();
    await expect(dialog.getByRole('button', { name })).toHaveAttribute('aria-current', 'true');
    expect(await dialog.locator('.admin-scroll').evaluate(body => body.scrollWidth - body.clientWidth)).toBe(0);
  }
});

test('the dashboard stays when Cloudflare does not give the quotas', async ({ page }) => {
  await signIn(page, true);
  await page.route('**/api/admin/quotas', route => route.fulfill({ json: { failed: true } }));
  await page.goto('/admin/quotas');
  const dialog = page.getByRole('dialog', { name: 'Tableau de bord' });
  await expect(dialog).toContainText('Cloudflare n’a pas donné les quotas');
  await expect(dialog).toContainText('Place utilisée');
  await dialog.getByRole('button', { name: 'Comptes' }).click();
  await expect(dialog).toContainText('3 comptes');
});

test('nobody else sees the dashboard', async ({ page }) => {
  await signIn(page, false);
  await page.goto('/admin');
  await expect(page.locator('#file-status')).toHaveText('Cet écran n’est pas disponible.');
  await expect(page.locator('#admin-dialog')).toBeHidden();
  await page.locator('#account').click();
  await expect(page.getByRole('menuitem', { name: 'Réglages' })).toBeVisible();
  await expect(page.getByRole('menuitem', { name: 'Tableau de bord' })).toHaveCount(0);
});
