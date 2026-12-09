// Typed client for the Python sidecar. Posts JSON with the shared token; {error} replies become a
// SidecarError carrying the stable code from the sidecar's errors.py.

export type SidecarCode =
	| 'cookies_expired'
	| 'already_claimed'
	| 'captcha_required'
	| 'code_claimed'
	| 'code_cooldown'
	| 'code_invalid'
	| 'login_failed'
	| 'code_rate_limited'
	| 'captcha_failed'
	| 'data_not_public'
	| 'authkey_expired'
	| 'authkey_invalid'
	| 'rate_limited'
	| 'login_expired'
	| 'login_wrong_step'
	| 'upstream_error'
	| 'unreachable';

export class SidecarError extends Error {
	constructor(
		public code: SidecarCode | string,
		public detail: string,
	) {
		super(`${code}: ${detail}`);
	}
}

const base = () => process.env.SIDECAR_URL ?? 'http://localhost:8787';

/** POSTs to a sidecar route. Long timeout: sign-in steps wait for HoYoLAB and roster reads take a while. */
export async function call<T>(path: string, body: unknown, timeoutMs = 90_000): Promise<T> {
	let res: Response;
	try {
		res = await fetch(base() + path, {
			method: 'POST',
			headers: {
				'content-type': 'application/json',
				authorization: `Bearer ${process.env.SIDECAR_TOKEN ?? ''}`,
			},
			body: JSON.stringify(body),
			signal: AbortSignal.timeout(timeoutMs),
		});
	} catch (e) {
		throw new SidecarError('unreachable', `Sidecar not reachable at ${base()}: ${e}`);
	}
	const data = (await res.json().catch(() => ({}))) as T & { error?: string; detail?: string };
	if (res.status === 401) throw new SidecarError('unreachable', 'Sidecar rejected SIDECAR_TOKEN');
	if (!res.ok || (data && typeof data === 'object' && 'error' in data && data.error))
		throw new SidecarError(data.error ?? 'upstream_error', data.detail ?? `HTTP ${res.status}`);
	return data;
}

// ── Response shapes (mirroring services/hoyo-sidecar/src/sidecar/*.py) ──
export interface GameAccount {
	game: string; // "nap" (ZZZ), "hk4e" (Genshin), "hkrpg" (HSR)…
	uid: number;
	server: string;
	serverName: string;
	nickname: string;
	level: number;
}
export interface RosterAgent {
	id: string;
	name: string;
	level: number;
	rank: number;
	weapon: { id: string; name: string; level: number; refinement: number; rarity: string } | null;
	discs: {
		slot: number;
		setId: string | null;
		setName: string | null;
		rarity: string;
		level: number;
		main: { name: string; value: string }[];
		subs: { name: string; value: string }[];
	}[];
	skills: { type: number | string; level: number }[];
	/** Final stats from the character screen (Phase 9D build card); absent for partial agents and older sidecars. */
	stats?: { name: string; value: string }[];
}
export interface CalendarBanner {
	kind: 'agent' | 'weapon' | 'standard' | 'bangboo';
	rerun: boolean;
	status: string;
	version: string;
	start: string | null;
	end: string | null;
	featured: string[];
	aRanks: string[];
}
export interface CalendarEvent {
	id: string;
	name: string;
	status: string;
	start: string | null;
	end: string | null;
	monochromes: { obtained: number; max: number };
}
export interface Signal {
	gachaId: string;
	bannerType: string;
	itemId: string;
	name: string;
	rarity: string;
	time: string;
}

/** HoYoLAB game_biz prefixes → our game ids. */
export const GAME_OF_BIZ: Record<string, string> = { nap: 'zzz', hk4e: 'genshin', hkrpg: 'hsr' };
