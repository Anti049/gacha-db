// Running it (Phase 13.2): what Settings shows about the install itself — database size, the newest
// backup, and whether the worker reports problems (a stalled scheduler or a failed backup).
import { readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { dataDir, dbPath } from '@gp/db';

const size = (f: string) => {
	try {
		return statSync(f).size;
	} catch {
		return 0;
	}
};

/** Database size in bytes (with its -wal file) and the newest backup's file name and time, if any. */
export function storage() {
	let newest: { file: string; at: string } | null = null;
	try {
		const dir = join(dataDir(), 'backups');
		const file = readdirSync(dir)
			.filter((f) => /^planner-.*\.sqlite$/.test(f))
			.sort()
			.at(-1);
		if (file) newest = { file, at: statSync(join(dir, file)).mtime.toISOString() };
	} catch {
		// No backups folder yet: the first nightly backup creates it.
	}
	return { dbBytes: size(dbPath) + size(`${dbPath}-wal`), lastBackup: newest };
}

/** The worker's own verdict from /health: [] when fine, its problems, or that it can't be reached. */
export async function workerProblems(workerUrl: string): Promise<string[]> {
	try {
		const res = await fetch(`${workerUrl}/health`, { signal: AbortSignal.timeout(2000) });
		const body = (await res.json()) as { problems?: string[] };
		return body.problems ?? (res.ok ? [] : [`Worker health check: HTTP ${res.status}`]);
	} catch {
		return ['The worker is not reachable'];
	}
}

/** 1536 → "1.5 KB", for the Settings line. */
export function bytes(n: number): string {
	const units = ['B', 'KB', 'MB', 'GB'];
	let i = 0;
	let v = n;
	while (v >= 1024 && i < units.length - 1) {
		v /= 1024;
		i++;
	}
	return `${v < 10 && i ? v.toFixed(1) : Math.round(v)} ${units[i]}`;
}
