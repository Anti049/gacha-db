// Journey 1 — first run: a fresh install offers "Create the first account"; that account becomes the admin,
// takes over the seeded "Test profile", and lands on the hub. Its session is saved for the other journeys.
import { expect, test as setup } from '@playwright/test';

setup('first run: create the admin, sign in, see the hub', async ({ page }) => {
	await page.goto('/login');
	await expect(page.getByRole('heading', { name: 'Create the first account' })).toBeVisible();
	await page.getByLabel('Name').fill('e2e-admin');
	await page.getByLabel('Password').fill('e2e-password-123');
	await page.getByRole('button', { name: 'Create account' }).click();
	await expect(page).not.toHaveURL(/\/login/);
	await expect(page.getByRole('link', { name: /Zenless Zone Zero/i }).first()).toBeVisible();
	await page.context().storageState({ path: 'e2e/.auth/admin.json' });
});
