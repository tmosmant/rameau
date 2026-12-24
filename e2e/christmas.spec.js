import { expect, test } from '@playwright/test';

const root = page => page.locator('html');

test('the Christmas decoration can be turned off, and stays off', async ({ page }) => {
  await page.clock.setFixedTime(new Date(2026, 11, 24, 12));
  await page.goto('/arbre/exemple');
  await expect(root(page)).toHaveClass(/christmas/);
  await page.goto('/reglages');
  const choice = page.getByRole('checkbox', { name: 'Décor de Noël' });
  await expect(choice).toBeChecked();
  await choice.uncheck();
  await expect(root(page)).not.toHaveClass(/christmas/);
  await page.reload();
  await expect(choice).not.toBeChecked();
  await expect(root(page)).not.toHaveClass(/christmas/);
  await page.getByRole('button', { name: 'Réinitialiser' }).click();
  await expect(choice).toBeChecked();
  await expect(root(page)).toHaveClass(/christmas/);
});

test('the Christmas decoration leaves by itself on 7 January, even in a page left open', async ({ page }) => {
  await page.clock.setFixedTime(new Date(2027, 0, 6, 23, 59));
  await page.goto('/reglages');
  await expect(root(page)).toHaveClass(/christmas/);
  await page.clock.setFixedTime(new Date(2027, 0, 7));
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await expect(root(page)).not.toHaveClass(/christmas/);
  await expect(page.locator('#christmas-setting')).toBeHidden();
});
