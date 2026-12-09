// App updates (12B.10, desktop): check once at start; a signed update downloads, then the app shows
// "Update ready — Restart now" (the notice in the root layout), which installs it and relaunches.
import { native } from './state.svelte.ts';

export async function start() {
	const { check } = await import('@tauri-apps/plugin-updater');
	const update = await check();
	if (!update) return;
	await update.download();
	native.update = {
		version: update.version,
		install: async () => {
			await update.install();
			const { relaunch } = await import('@tauri-apps/plugin-process');
			await relaunch();
		},
	};
}
