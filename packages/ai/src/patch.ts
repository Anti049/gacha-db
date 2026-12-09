// Patch impact (Phase 9.7): on a version update, the patch notice plus this profile's roster and wishlist
// become a short list of what changes for this player. The model uses the same read-only tools as "Ask
// your roster" (pull_priority gives each new agent's value), so its numbers come from the engine.

import { gunzipSync } from 'node:zlib';
import { parsePost } from '@gp/adapter-zzz';
import { type Db, t } from '@gp/db';
import { and, desc, eq, like } from 'drizzle-orm';
import { rosterTools } from './tools';
import type { AiProvider } from './types';

export const PATCH_SYSTEM = `You summarise a Zenless Zone Zero version update for one player.
Use the patch notice text and the tools. Reply in Markdown with at most three short sections, each a few bullets:
"New agents" (how each fits the player's teams; use pull_priority for value), "Reruns you want" (wishlist agents with banners),
"Your agents" (changes to agents the player owns). Skip a section that has nothing. Every number must come from a tool, named in brackets.`;

/**
 * The version's notice text: the version announcement(s) for this version, read from the HoYoLAB post the
 * news source already fetched and stored as a snapshot (no new request). Character posts follow it.
 */
export function patchNotice(db: Db, game: string, version: string): string {
	const posts = db
		.select()
		.from(t.announcements)
		.where(and(eq(t.announcements.game, game), like(t.announcements.subject, `%${version}%`)))
		.orderBy(desc(t.announcements.postedAt))
		.all()
		// Character entries split from one post share its id ("47627486:kafka"); read each post once,
		// version announcements first.
		.sort((a, b) => Number(b.kind === 'version') - Number(a.kind === 'version'));
	const seen = new Set<string>();
	const out: string[] = [];
	for (const a of posts) {
		const postId = a.postId.split(':')[0] as string;
		if (seen.has(postId)) continue;
		seen.add(postId);
		const snap = db
			.select()
			.from(t.snapshots)
			.where(and(eq(t.snapshots.source, 'hoyolab-news'), eq(t.snapshots.key, `post:${postId}`)))
			.orderBy(desc(t.snapshots.fetchedAt))
			.get();
		if (!snap) continue;
		try {
			const post = parsePost(gunzipSync(snap.body as Uint8Array).toString('utf8'));
			out.push(`# ${post.subject}\n${post.text.replace(/\n{3,}/g, '\n\n')}`);
		} catch {
			// A snapshot that cannot be read is skipped; the summary says when there is no notice text.
		}
		if (out.join('').length > 16_000) break;
	}
	return out.join('\n\n').slice(0, 16_000);
}

export interface PatchImpact {
	version: string;
	markdown: string;
	tools: string[];
	model: string | null;
	createdAt: string;
}

export function cachedPatch(db: Db, profileId: number, version?: string): PatchImpact | null {
	const rows = db
		.select()
		.from(t.aiCache)
		.where(and(eq(t.aiCache.kind, 'patch'), like(t.aiCache.key, `${profileId}:${version ?? ''}%`)))
		.orderBy(desc(t.aiCache.createdAt))
		.all();
	return (rows[0]?.data as PatchImpact | undefined) ?? null;
}

export async function patchImpact(
	db: Db,
	provider: AiProvider,
	profileId: number,
	version: string,
	game = 'zzz',
): Promise<PatchImpact> {
	const notice = patchNotice(db, game, version);
	const wish = db
		.select()
		.from(t.wishlist)
		.where(and(eq(t.wishlist.profileId, profileId), eq(t.wishlist.game, game)))
		.all();
	const names = new Map(
		db
			.select({ id: t.characters.id, name: t.characters.name })
			.from(t.characters)
			.where(eq(t.characters.game, game))
			.all()
			.map((c) => [c.id, c.name]),
	);
	const res = await provider.chat({
		system: PATCH_SYSTEM,
		messages: [
			{
				role: 'user',
				content: [
					`Version ${version}.`,
					`Wishlist: ${wish.map((w) => names.get(w.characterId) ?? w.characterId).join(', ') || 'empty'}.`,
					'Call list_roster for the roster.',
					'Patch notice:',
					notice || '(no notice text stored yet)',
				].join('\n'),
			},
		],
		tools: rosterTools(db, profileId, game),
		maxTokens: 900,
	});
	const out: PatchImpact = {
		version,
		markdown: res.text.trim(),
		tools: [...new Set(res.toolCalls.map((c) => c.name))],
		model: res.model,
		createdAt: new Date().toISOString(),
	};
	const row = {
		kind: 'patch',
		key: `${profileId}:${version}`,
		hash: version,
		data: out,
		model: res.model,
		createdAt: out.createdAt,
	};
	db.insert(t.aiCache)
		.values(row)
		.onConflictDoUpdate({ target: [t.aiCache.kind, t.aiCache.key], set: row })
		.run();
	return out;
}
