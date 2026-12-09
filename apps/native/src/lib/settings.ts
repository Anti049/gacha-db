// The app's own settings (Tauri store plugin, settings.json in the app's data folder): the server address,
// this device's token and the first-run switches. Only the keys in STORE_KEYS are used.
import type { STORE_KEYS } from '@gp/offline';

type Key = (typeof STORE_KEYS)[keyof typeof STORE_KEYS];

async function store() {
	const { load } = await import('@tauri-apps/plugin-store');
	return load('settings.json', { autoSave: true, defaults: {} });
}

export async function getSetting<T>(key: Key): Promise<T | null> {
	return ((await (await store()).get<T>(key)) ?? null) as T | null;
}

export async function setSetting(key: Key, value: unknown) {
	await (await store()).set(key, value);
}
