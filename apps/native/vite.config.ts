// The native apps' bundled pages (Phase 12B.4): a static single-page build (Tauri serves files only). It holds
// the start page, the first-run screens and the read-only offline app; the live app is your server itself.
import adapter from '@sveltejs/adapter-static';
import { sveltekit } from '@sveltejs/kit/vite';
import { defineConfig } from 'vite';

export default defineConfig({
	plugins: [
		sveltekit({
			compilerOptions: {
				runes: ({ filename }) => (filename.split(/[/\\]/).includes('node_modules') ? undefined : true),
			},
			adapter: adapter({ fallback: 'index.html' }),
		}),
	],
	// Tauri's dev URL (src-tauri/tauri.conf.json); strict so it never silently moves.
	server: { port: 5174, strictPort: true },
	// Tauri's webviews: Chromium-based on Windows/Android, WebKit on macOS/iOS/Linux.
	build: { target: ['es2022', 'chrome105', 'safari15'] },
});
