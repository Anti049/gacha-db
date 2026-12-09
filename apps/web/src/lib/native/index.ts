// Native extras for the live app (Phase 12B.6), called once from the root layout. In a normal browser
// isTauri() is false and nothing here loads; inside the app each part starts on the platforms it fits.
import { isTauri } from '@tauri-apps/api/core';
import { native } from './state.svelte.ts';

export async function startNative() {
	if (!isTauri()) return;
	const { platform } = await import('@tauri-apps/plugin-os');
	const desktop = !['android', 'ios'].includes(platform());
	native.desktop = desktop;
	const parts = [import('./alerts.ts'), import('./links.ts'), import('./copy.ts')];
	if (desktop) parts.push(import('./tray.ts'), import('./shortcut.ts'), import('./updates.ts'));
	for (const part of await Promise.all(parts)) {
		try {
			await part.start();
		} catch (e) {
			// One extra failing (a denied permission, no tray on this desktop) must not stop the others.
			console.warn('native extra failed', e);
		}
	}
}
