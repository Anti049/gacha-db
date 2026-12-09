// Quick search (12B.6, desktop): Ctrl/Cmd + Shift + G from anywhere shows the window and opens search.
// Off when the first-run switch turned it off.
import { STORE_KEYS } from '@gp/offline';
import { gameUrl } from '#lib/hosts.ts';

export async function start() {
	const { load } = await import('@tauri-apps/plugin-store');
	if (
		(await (
			await load('settings.json', { autoSave: true, defaults: {} })
		).get<boolean>(STORE_KEYS.shortcut)) === false
	)
		return;
	const { register, isRegistered } = await import('@tauri-apps/plugin-global-shortcut');
	const { getCurrentWindow } = await import('@tauri-apps/api/window');
	const keys = 'CommandOrControl+Shift+G';
	if (await isRegistered(keys)) return; // a reload re-runs the layout
	await register(keys, async (e) => {
		if (e.state !== 'Pressed') return;
		const w = getCurrentWindow();
		await w.show();
		await w.setFocus();
		window.location.assign(gameUrl('zzz', '/search'));
	});
}
