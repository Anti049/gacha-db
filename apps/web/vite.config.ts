// Vite config for the web app. SvelteKit 3 takes its options here instead of svelte.config.js.
import adapter from '@sveltejs/adapter-node';
import { sveltekit } from '@sveltejs/kit/vite';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'vite';

export default defineConfig({
	// One .env at the repo root serves the web app, the worker and the CLI.
	envDir: '../..',
	plugins: [
		tailwindcss(),
		sveltekit({
			// Runes everywhere in our own code; libraries decide for themselves.
			compilerOptions: {
				runes: ({ filename }) => (filename.split(/[/\\]/).includes('node_modules') ? undefined : true),
			},
			// adapter-node produces a standalone server we run with Bun in Docker.
			adapter: adapter({ out: 'build' }),
		}),
	],
});
