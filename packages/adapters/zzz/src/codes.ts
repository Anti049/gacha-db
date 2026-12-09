// Sources: redemption codes. hoyo-codes is primary; ennead is the fallback and also lists inactive codes.
// Codes are merged by code; the worker marks a code expired after two syncs in which no source lists it.
import type { Code, Patch, Source } from '@gp/core';
import { getText } from '@gp/http';

const prov = (source: string, url: string) => ({
	source,
	fetchedAt: new Date().toISOString(),
	confidence: 'community' as const,
	url,
});
const today = () => new Date().toISOString();

/** "Polychrome*60;Denny*6,666" → "Polychrome ×60, Denny ×6,666". Free text is kept as written. */
export const tidyRewards = (s: string) =>
	s
		.split(/;|\n/)
		.map((p) => p.trim().replace(/\s*\*\s*/, ' ×'))
		.filter(Boolean)
		.join(', ');

const SERIA = 'https://hoyo-codes.seria.moe/codes?game=nap';
export function parseSeria(raw: string): Patch<Code>[] {
	const j = JSON.parse(raw) as { codes: { code: string; status: string; rewards: string }[] };
	return j.codes
		.filter((c) => c.status === 'OK')
		.map((c) => ({
			game: 'zzz',
			code: c.code.trim().toUpperCase(),
			rewards: tidyRewards(c.rewards),
			firstSeen: today(),
			provenance: prov('hoyo-codes', SERIA),
		}));
}

const ENNEAD = 'https://api.ennead.cc/mihoyo/zenless/codes';
export function parseEnnead(raw: string): Patch<Code>[] {
	const j = JSON.parse(raw) as {
		active?: { code: string; rewards: string[] }[];
		inactive?: { code: string; rewards: string[] }[];
	};
	const row = (c: { code: string; rewards: string[] }, expired: boolean): Patch<Code> => ({
		game: 'zzz',
		code: c.code.trim().toUpperCase(),
		rewards: c.rewards.join(', ').replace(/\s*x(\d)/g, ' ×$1'),
		firstSeen: today(),
		...(expired ? { expiredAt: today() } : {}),
		provenance: prov('ennead', ENNEAD),
	});
	return [...(j.active ?? []).map((c) => row(c, false)), ...(j.inactive ?? []).map((c) => row(c, true))];
}

export const hoyoCodes: Source<Code> = {
	id: 'hoyo-codes',
	cadence: '0 * * * *',
	async run() {
		const body = await getText(SERIA);
		return { records: parseSeria(body), raw: [{ key: 'codes', body }] };
	},
	parse: (raw) => ({ records: parseSeria(raw.need('codes')) }),
};

export const enneadCodes: Source<Code> = {
	id: 'ennead',
	cadence: '0 * * * *',
	async run() {
		const body = await getText(ENNEAD);
		return { records: parseEnnead(body), raw: [{ key: 'codes', body }] };
	},
	parse: (raw) => ({ records: parseEnnead(raw.need('codes')) }),
};
