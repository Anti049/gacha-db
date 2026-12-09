// End-to-end tests (Phase 11.4): the built web app, the worker's run API (no schedules) and a mock sidecar,
// all against a database seeded from the fixtures. Nothing reaches a real source or HoYoLAB.
//   bun run test:e2e            (from apps/web; set PW_REUSE=1 to keep servers you already started)
import { resolve } from 'node:path';
import { defineConfig, devices } from '@playwright/test';

const DATA_DIR = resolve(import.meta.dirname, 'e2e/.data');
const PORTS = { web: 4173, worker: 4174, sidecar: 4175 };
// One set of variables for all three servers: a throwaway secret and tokens that exist only for this run.
const env = {
	DATA_DIR,
	APP_SECRET: Buffer.from('e2e-only-secret-key-32-bytes-ok!').toString('base64'),
	SIDECAR_URL: `http://localhost:${PORTS.sidecar}`,
	SIDECAR_TOKEN: 'e2e-sidecar',
	WORKER_URL: `http://localhost:${PORTS.worker}`,
	WORKER_TOKEN: 'e2e-worker',
	WORKER_PORT: String(PORTS.worker),
	GP_SCHEDULE: 'off',
	GP_WIKI: 'off',
	ORIGIN: `http://localhost:${PORTS.web}`,
	PORT: String(PORTS.web),
};
const reuse = process.env.PW_REUSE === '1';

export default defineConfig({
	testDir: 'e2e',
	// One worker: the journeys share one database and run in order after the first-run setup.
	workers: 1,
	fullyParallel: false,
	retries: process.env.CI ? 1 : 0,
	reporter: process.env.CI ? [['github'], ['html', { open: 'never' }]] : 'list',
	use: { baseURL: env.ORIGIN, trace: 'retain-on-failure' },
	projects: [
		{ name: 'setup', testMatch: /first-run\.setup\.ts/ },
		{
			name: 'journeys',
			testMatch: /.*\.spec\.ts/,
			dependencies: ['setup'],
			use: { ...devices['Desktop Chrome'], storageState: 'e2e/.auth/admin.json' },
		},
	],
	webServer: [
		{
			command: 'bun e2e/mock-sidecar.ts',
			url: `${env.SIDECAR_URL}/health`,
			env: { ...env, PORT: String(PORTS.sidecar) },
			reuseExistingServer: reuse,
		},
		{
			// Seed first (fresh data every run), then the worker's run API.
			command: 'bun ../worker/scripts/seed-test.ts && bun ../worker/src/main.ts',
			url: `${env.WORKER_URL}/health`,
			env,
			timeout: 120_000,
			reuseExistingServer: reuse,
		},
		{
			command: 'bun --bun vite build && bun build/index.js',
			url: `${env.ORIGIN}/login`,
			env,
			timeout: 240_000,
			reuseExistingServer: reuse,
		},
	],
});
