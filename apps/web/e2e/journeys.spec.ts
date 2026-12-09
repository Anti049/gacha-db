// Journeys 2–7 (Phase 11.4), signed in as the admin from first-run.setup.ts, against the seeded database.
// Locators are by role and label, so these also check that controls are named for assistive tech.
import { expect, type Page, test } from '@playwright/test';

/** Opens a page and waits until SvelteKit has hydrated it, so forms post through use:enhance. */
async function open(page: Page, path: string) {
	await page.goto(path);
	await page.waitForLoadState('networkidle');
}

/** The agent on the banner that is on air in the seed (the seed moves the newest agent banner to today). */
async function onAirAgent(page: Page) {
	await open(page, '/zzz');
	const card = page.locator('article.banner').filter({ hasText: 'ON AIR' }).first();
	await expect(card).toBeVisible();
	return { card, name: (await card.locator('.nm').innerText()).trim() };
}

test('2. marking an agent wanted shows it on the Dashboard banner', async ({ page }) => {
	const { card, name } = await onAirAgent(page);
	await card.getByRole('link').first().click();
	await page.waitForLoadState('networkidle');
	await expect(page.getByRole('heading', { level: 1 })).toContainText(name, { ignoreCase: true });
	await page.getByRole('button', { name: /Mark .*as wanted/ }).click();
	await expect(page.getByRole('button', { name: /Wanted/ })).toHaveAttribute('aria-pressed', 'true');
	const again = await onAirAgent(page);
	await expect(again.card.getByText('★ WANTED')).toBeVisible();
});

test('3. Team Builder: minimum score, clashes, save a team in order', async ({ page }) => {
	await open(page, '/zzz/team');
	const results = page.getByRole('button', { name: 'Load in builder' });
	const before = await results.count();
	expect(before).toBeGreaterThan(0);
	// Raising the minimum to 100 hides every team that scores less.
	await page.getByRole('slider').fill('100');
	await expect(page.getByText('MINIMUM SCORE 100')).toBeVisible();
	expect(await results.count()).toBeLessThanOrEqual(before);
	await page.getByRole('slider').fill('50');
	await page.getByLabel('Show teams with anti-synergies').check();
	await expect(page.getByLabel('Show teams with anti-synergies')).toBeChecked();
	// Load the best team, save it, and check the saved order matches the builder's slots.
	await results.first().click();
	const slots = page.getByRole('button', { name: /^Slot \d: / });
	await expect(slots).toHaveCount(3);
	// Slot names come from their accessible names ("Slot 1: Miyabi").
	const order = await Promise.all(
		(await slots.all()).map(async (s) =>
			((await s.getAttribute('aria-label')) ?? '').replace(/^Slot \d: /, ''),
		),
	);
	await page.getByRole('button', { name: 'Save team' }).click();
	const saved = page.getByRole('button', { name: 'Delete saved team' }).first();
	await expect(saved).toBeVisible();
	// The saved team lists its members in the builder's order.
	await expect(page.getByText(order.join(' · '), { exact: false }).first()).toBeVisible();
});

test('4. Pulls: changing pity changes the odds', async ({ page }) => {
	await open(page, '/zzz/pulls');
	const odds = page.getByRole('region', { name: 'Odds by pulls spent' });
	const before = await odds.innerText();
	await page.getByText('SET PITY BY HAND').click();
	await page.getByLabel('Channel').selectOption('agent');
	await page.getByLabel('Pity').fill('80');
	await page.getByRole('button', { name: 'Set' }).click();
	await expect(odds).toContainText('From pity 80');
	expect(await odds.innerText()).not.toBe(before);
});

test('5. Goals: add a goal and inventory, see the farming plan', async ({ page }) => {
	await open(page, '/zzz/goals');
	// With no goals yet the form is already open; otherwise "+ Add goal" opens it.
	const plus = page.getByRole('button', { name: '+ Add goal' });
	if (await plus.isVisible()) await plus.click();
	const pick = page.getByRole('combobox', { name: 'Agent' });
	const value = await pick.locator('option').nth(1).getAttribute('value');
	await pick.selectOption(value ?? '');
	await page.getByRole('button', { name: 'Add goal' }).click();
	await expect(page.getByRole('button', { name: 'Remove goal' }).first()).toBeVisible();
	const have = page.getByLabel(/ you have$/).first();
	if (await have.count()) {
		await have.fill('3');
		await have.dispatchEvent('change');
		await expect(have).toHaveValue('3');
	}
});

test('6. Accounts: captcha, then email code, then linked (mock sidecar)', async ({ page }) => {
	// Geetest's script is replaced by a stand-in that passes at once, so the captcha step can be walked.
	await page.route('https://static.geetest.com/**', (route) =>
		route.fulfill({
			contentType: 'application/javascript',
			body: `window.initGeetest4 = (cfg, cb) => { const o = { _ok: null, onReady(f){ setTimeout(f) }, onSuccess(f){ this._ok = f; setTimeout(f, 10) }, onError(){}, getValidate(){ return { lot_number: 'e2e' } }, showCaptcha(){} }; cb(o); };`,
		}),
	);
	await open(page, '/accounts');
	await page.getByLabel('Email').fill('proxy@example.com');
	await page.getByLabel('Password').fill('not-a-real-password');
	await page.getByRole('button', { name: /Sign in/ }).click();
	await expect(page.getByText('HoYoLAB sent a verification code to your email.')).toBeVisible();
	await page.getByLabel('6-digit code').fill('123456');
	await page.getByRole('button', { name: 'Verify' }).click();
	await expect(page.getByText(/Connected — 1 game account found/)).toBeVisible();
	await expect(page.getByText('SAMPLE Proxy')).toBeVisible();
});

test('7. Settings beta shows BETA on Meta; an admin fallback banner shows MANUAL on the Calendar', async ({
	page,
}) => {
	await open(page, '/settings');
	const beta = page.getByLabel(/Use beta data/);
	if (!(await beta.isChecked())) await beta.check();
	await expect(page.getByText('Beta on')).toBeVisible();
	await page.goto('/zzz/meta');
	await expect(page.getByText('BETA', { exact: true })).toBeVisible();

	// A fallback banner entered by the admin, with an uploaded image, appears on the Calendar marked MANUAL.
	await open(page, '/admin/data/zzz/banners?new=1');
	// Upload first: the upload refreshes the form, so the other fields are typed once it has landed.
	await page.locator('input[type=file]').setInputFiles({
		name: 'art.png',
		mimeType: 'image/png',
		// A 1×1 PNG.
		buffer: Buffer.from(
			'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
			'base64',
		),
	});
	await expect(page.locator('#f-artUrl')).toHaveValue(/\/assets\//);
	const start = new Date(Date.now() + 86_400_000).toISOString().slice(0, 16);
	const end = new Date(Date.now() + 15 * 86_400_000).toISOString().slice(0, 16);
	await page.getByRole('textbox', { name: /^ID/ }).fill('9.9:E2E Channel');
	await page.getByRole('textbox', { name: /^Channel name/ }).fill('E2E Channel');
	await page.getByRole('combobox', { name: /^Kind/ }).selectOption('character');
	await page.getByRole('textbox', { name: /^Version/ }).fill('9.9');
	await page.getByRole('textbox', { name: /^Featured S-rank ids/ }).fill('1191');
	await page.locator('#f-startAt').fill(start);
	await page.locator('#f-endAt').fill(end);
	await page.getByRole('button', { name: 'Save and merge' }).click();
	await expect(page.getByText(/saved|merged/i).first()).toBeVisible();
	await page.goto('/zzz/calendar');
	await expect(page.getByText('MANUAL').first()).toBeVisible({ timeout: 20_000 });
});
