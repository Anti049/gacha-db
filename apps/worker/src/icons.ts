// Icon cache: every character / weapon / catalog icon is downloaded once into DATA_DIR/icons, so the UI
// never depends on Enka or HoYoLAB being up. The web app serves these files from Phase 6.

import { existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { dataDir } from '@gp/db';
import { getBytes } from '@gp/http';
import type { Rec } from './kinds';

export const iconDir = () => join(dataDir(), 'icons');

/** Where one icon lives on disk: icons/<game>/<kind>/<id>.<ext>. */
export function iconPath(game: string, kind: string, id: string, url: string) {
	const ext = url.match(/\.(png|webp|jpg|jpeg|gif)(?:\?|$)/i)?.[1]?.toLowerCase() ?? 'png';
	return join(iconDir(), game, kind, `${id.replace(/[^\w.-]/g, '_')}.${ext}`);
}

/** Downloads icons not yet on disk. Failures are counted, not thrown: a missing icon is cosmetic. */
export async function cacheIcons(
	game: string,
	kind: string,
	rows: Iterable<Rec>,
): Promise<{ saved: number; failed: number }> {
	let saved = 0;
	let failed = 0;
	for (const r of rows) {
		const url = r.iconUrl;
		const id = String(r.id ?? '');
		if (typeof url !== 'string' || !/^https?:/.test(url) || !id) continue;
		const path = iconPath(game, kind, id, url);
		if (existsSync(path)) continue;
		try {
			const bytes = await getBytes(url, { minGapMs: 250 });
			mkdirSync(join(path, '..'), { recursive: true });
			await Bun.write(path, bytes);
			saved++;
		} catch {
			failed++;
		}
	}
	return { saved, failed };
}
