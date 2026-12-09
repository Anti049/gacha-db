// gacha:// links (12B.6): gacha://zzz/team opens the Team Builder of ZZZ, on its subdomain when subdomains are on.

import type { GameId } from '@gp/core';
import { gameUrl } from '#lib/hosts.ts';

/** gacha://<game>/<path> → the app URL, or null for anything else. */
export function linkTarget(url: string): string | null {
	const m = url.match(/^gacha:\/\/([a-z]+)(\/[^\s]*)?$/);
	if (!m?.[1]) return null;
	return gameUrl(m[1] as GameId, m[2] ?? '/');
}

export async function start() {
	const { onOpenUrl } = await import('@tauri-apps/plugin-deep-link');
	await onOpenUrl((urls) => {
		const target = urls.map(linkTarget).find(Boolean);
		if (target) window.location.assign(target);
	});
}
