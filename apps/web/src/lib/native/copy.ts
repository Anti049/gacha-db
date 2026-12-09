// The local copy (12B.6/12B.7): register this device once (a token for the snapshot API), then refresh the copy
// of every enabled game in the background whenever the server's ETag changed.
import { refreshCopy, STORE_KEYS, sqlStore, tauriFetch } from '@gp/offline';
import { GAMES } from '#lib/hosts.ts';

async function settings() {
	const { load } = await import('@tauri-apps/plugin-store');
	return load('settings.json', { autoSave: true, defaults: {} });
}

export async function start() {
	const s = await settings();
	let token = await s.get<string>(STORE_KEYS.token);
	if (!token) {
		const { platform, hostname } = await import('@tauri-apps/plugin-os');
		const res = await fetch('/api/app/devices', {
			method: 'POST',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify({ name: (await hostname()) ?? 'This device', platform: platform() }),
		});
		if (!res.ok) return; // not signed in yet: the next page load tries again
		token = ((await res.json()) as { token: string }).token;
		await s.set(STORE_KEYS.token, token);
	}
	// The server the app opened (the root domain when subdomains are on).
	await s.set(STORE_KEYS.server, (await s.get<string>(STORE_KEYS.server)) ?? location.origin);
	const server = (await s.get<string>(STORE_KEYS.server)) ?? location.origin;
	const store = await sqlStore();
	const fetchFn = await tauriFetch();
	const refresh = async () => {
		for (const g of GAMES.filter((x) => x.enabled))
			await refreshCopy(server, token ?? '', g.id, store, fetchFn).catch((e) =>
				console.warn('copy', g.id, e),
			);
	};
	await refresh();
	// Data changes with syncs during the day: check again every half hour while the app is open.
	setInterval(refresh, 30 * 60_000);
}
