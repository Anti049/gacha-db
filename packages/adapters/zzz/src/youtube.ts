// Source: YouTube (Phase 9C), through the YouTube Data API v3 only. YouTube's robots.txt disallows the
// public channel feeds (/feeds/videos.xml), so we do not read them: with no YOUTUBE_API_KEY the videos job
// does nothing. With a key, each channel costs one playlistItems call (1 quota unit) on its uploads
// playlist. We keep title, channel, date, thumbnail and link — videos play on YouTube.
import { getJson } from '@gp/http';

export interface VideoRecord {
	id: string;
	title: string;
	channel: string;
	channelId: string;
	publishedAt: string;
	thumb: string;
	url: string;
}

/** A channel id ("UC…") from a channel URL or a bare id; handles (@name) cannot be resolved without a fetch. */
export const channelIdFrom = (s: string) => s.match(/(UC[\w-]{22})/)?.[1] ?? null;

/** A channel's uploads playlist: the channel id with "UC" swapped for "UU" (YouTube's own convention). */
export const uploadsPlaylist = (channelId: string) => `UU${channelId.slice(2)}`;

interface PlaylistItems {
	items?: {
		snippet?: {
			title?: string;
			channelTitle?: string;
			videoOwnerChannelTitle?: string;
			videoOwnerChannelId?: string;
			channelId?: string;
			publishedAt?: string;
			thumbnails?: Record<string, { url?: string }>;
			resourceId?: { videoId?: string };
		};
		contentDetails?: { videoId?: string; videoPublishedAt?: string };
	}[];
}

/** Videos from a playlistItems.list response (part=snippet,contentDetails). Private/deleted ones are skipped. */
export function parsePlaylistItems(r: PlaylistItems): VideoRecord[] {
	return (r.items ?? []).flatMap((it) => {
		const s = it.snippet ?? {};
		const id = it.contentDetails?.videoId ?? s.resourceId?.videoId;
		if (!id || /^(private|deleted) video$/i.test(s.title ?? '')) return [];
		const th = s.thumbnails ?? {};
		return [
			{
				id,
				title: s.title ?? '',
				channel: s.videoOwnerChannelTitle ?? s.channelTitle ?? '',
				channelId: s.videoOwnerChannelId ?? s.channelId ?? '',
				publishedAt: it.contentDetails?.videoPublishedAt ?? s.publishedAt ?? '',
				thumb:
					th.medium?.url ?? th.high?.url ?? th.default?.url ?? `https://i.ytimg.com/vi/${id}/mqdefault.jpg`,
				url: `https://www.youtube.com/watch?v=${id}`,
			},
		];
	});
}

/** The latest uploads of one channel (needs an API key). */
export async function fetchChannel(
	channelId: string,
	key = process.env.YOUTUBE_API_KEY ?? '',
): Promise<VideoRecord[]> {
	if (!key) return [];
	const url = `https://www.googleapis.com/youtube/v3/playlistItems?part=snippet,contentDetails&maxResults=15&playlistId=${uploadsPlaylist(channelId)}&key=${encodeURIComponent(key)}`;
	return parsePlaylistItems(await getJson<PlaylistItems>(url, { minGapMs: 1000 }));
}

/** Prydwen's character page (link only: we never fetch Prydwen). */
export const prydwenUrl = (name: string) =>
	`https://www.prydwen.gg/zenless/characters/${name
		.toLowerCase()
		.replace(/&/g, '')
		.replace(/[^a-z0-9]+/g, '-')
		.replace(/^-|-$/g, '')}`;
