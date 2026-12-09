// Start-up (Phase 12B.1): reach the saved server within four seconds and open it live; otherwise open the
// newest local copy read-only; otherwise say there is no copy yet. No server saved yet: first run.
import type { GameId } from '@gp/core';

export interface Handshake {
	app: string;
	serverVersion: string;
	serverTime: string;
	snapshotSchema: number;
	minAppVersion: string;
	latestAppVersion: string;
}

export type StartDecision =
	| { kind: 'connect' }
	| { kind: 'live'; server: string; handshake: Handshake }
	| { kind: 'offline'; game: GameId }
	| { kind: 'no-copy' };

/** "1.2.10" vs "1.10.0": negative, zero or positive like a sort comparator. */
export function compareVersions(a: string, b: string): number {
	const pa = a.replace(/^v/, '').split('.').map(Number);
	const pb = b.replace(/^v/, '').split('.').map(Number);
	for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
		const d = (pa[i] ?? 0) - (pb[i] ?? 0);
		if (d) return d;
	}
	return 0;
}

/**
 * The decision alone, so it can be tested without Tauri: `handshake` answers within the timeout or throws;
 * `copies` lists stored copies newest first.
 */
export async function decide(
	server: string | null,
	handshake: (server: string) => Promise<Handshake>,
	copies: () => Promise<{ game: GameId; builtAt: string }[]>,
): Promise<StartDecision> {
	if (!server) return { kind: 'connect' };
	try {
		const h = await handshake(server);
		if (h.app === 'gacha-planner') return { kind: 'live', server, handshake: h };
	} catch {
		// Unreachable or too slow: fall through to the local copy.
	}
	const [newest] = await copies();
	return newest ? { kind: 'offline', game: newest.game } : { kind: 'no-copy' };
}

/** The handshake through the Tauri http plugin, abandoned after four seconds. */
export async function tauriHandshake(server: string, timeoutMs = 4000): Promise<Handshake> {
	const { fetch } = await import('@tauri-apps/plugin-http');
	const res = await fetch(`${server}/api/app/handshake`, {
		signal: AbortSignal.timeout(timeoutMs),
		connectTimeout: timeoutMs,
	});
	if (!res.ok) throw new Error(`handshake: HTTP ${res.status}`);
	return (await res.json()) as Handshake;
}
