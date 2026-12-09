// Component tests (Phase 11.3): Vitest with the Svelte plugin and jsdom. Kept apart from vite.config.ts so the
// SvelteKit plugin (routes, adapter) is not needed to mount a single component.
import { svelte } from '@sveltejs/vite-plugin-svelte';
import { defineConfig } from 'vitest/config';

export default defineConfig({
	plugins: [svelte({ compilerOptions: { runes: true } })],
	// Components import the browser build of Svelte (mount, not the server renderer).
	resolve: { conditions: ['browser'] },
	test: {
		environment: 'jsdom',
		include: ['src/**/*.test.ts'],
		setupFiles: ['src/lib/test/setup.ts'],
	},
});
