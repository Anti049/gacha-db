// A stand-in for the network that answers every ZZZ source's URLs from the saved responses in ./fixtures.
// Used with useFetch() from @gp/http by the source tests and by the seeded test database (apps/worker
// scripts/seed-test.ts), so both run the real fetch → parse → merge code with no network at all.
//
// Where a list names pages we have not saved, the list is trimmed to the saved ones (agents, W-Engines,
// news) so no record is invented; catalog entries without a saved page get an empty page, because their
// useful data (name, icon, enemy weaknesses) comes from the list itself. Anything else is a 404.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const DIR = join(import.meta.dir, 'fixtures');
const read = (f: string) => readFileSync(join(DIR, f), 'utf8');
const json = (body: unknown) =>
	new Response(JSON.stringify(body), { headers: { 'content-type': 'application/json' } });
const text = (body: string, type = 'text/html') => new Response(body, { headers: { 'content-type': type } });

/** Saved HoYoWiki entry pages by entry id (read from each file's own data). */
const ENTRIES = new Map<string, string>(
	readdirSync(DIR)
		.filter((f) => f.startsWith('wiki-entry-'))
		.map((f) => [
			String((JSON.parse(read(f)) as { data: { page: { id: string | number } } }).data.page.id),
			f,
		]),
);
/** Saved HoYoLAB posts by post id. */
const POSTS = new Set(
	readdirSync(DIR)
		.filter((f) => /^post-\d+\.json$/.test(f))
		.map((f) => f.slice(5, -5)),
);
/** Menus whose lists are trimmed to saved entries (their records come from the entry page). */
const TRIM = new Set(['8', '11']);

/** Every URL a recorded request asked for (tests read it to check what was fetched). */
export const requested: string[] = [];

export async function fixtureFetch(url: string, init: RequestInit = {}): Promise<Response> {
	requested.push(url);
	const u = new URL(url);
	// Enka store files.
	if (u.host === 'raw.githubusercontent.com') {
		const file = u.pathname.split('/').pop() ?? '';
		const map: Record<string, string> = {
			'avatars.json': 'enka-avatars.json',
			'weapons.json': 'enka-weapons.json',
			'locs.json': 'enka-locs.json',
		};
		return map[file] ? text(read(map[file]), 'application/json') : new Response('', { status: 404 });
	}
	// HoYoWiki list (POST with the menu in the body) and entry pages.
	if (u.pathname.endsWith('/get_entry_page_list')) {
		const body = JSON.parse(String(init.body ?? '{}')) as { menu_id: string; page_num: number };
		const name = `wiki-list-${body.menu_id}.json`;
		if (!readdirSync(DIR).includes(name)) return json({ retcode: 0, data: { list: [], total: 0 } });
		const d = JSON.parse(read(name)) as { data: { list: { entry_page_id: string }[]; total: number } };
		if (body.page_num > 1) return json({ retcode: 0, data: { list: [], total: d.data.total } });
		if (TRIM.has(body.menu_id)) {
			d.data.list = d.data.list.filter((x) => ENTRIES.has(String(x.entry_page_id)));
			d.data.total = d.data.list.length;
		}
		return json(d);
	}
	if (u.pathname.endsWith('/entry_page')) {
		const id = u.searchParams.get('entry_page_id') ?? '';
		const file = ENTRIES.get(id);
		return file
			? text(read(file), 'application/json')
			: json({ retcode: 0, data: { page: { id, name: '', modules: [] } } });
	}
	// HoYoLAB news: the notices list (only posts we saved) and each post.
	if (u.pathname.endsWith('/getNewsList')) {
		if (u.searchParams.get('type') !== '1') return json({ retcode: 0, data: { list: [] } });
		const d = JSON.parse(read('news-1.json')) as { data: { list: { post: { post_id: string } }[] } };
		d.data.list = d.data.list.filter((x) => POSTS.has(x.post.post_id));
		return json(d);
	}
	if (u.pathname.endsWith('/getPostFull')) {
		const id = u.searchParams.get('post_id') ?? '';
		return POSTS.has(id)
			? text(read(`post-${id}.json`), 'application/json')
			: new Response('', { status: 404 });
	}
	// zzz-build pages.
	if (u.host === 'www.zzz-build.com') {
		const pages: Record<string, string> = {
			'/tier-list': 'tier-list.html',
			'/best-teams': 'best-teams.html',
			'/events': 'events.html',
			'/patch-notes': 'zzzbuild-patch-notes.html',
			'/agents/severian/build': 'build-severian.html',
			'/agents/severian/materials': 'materials-severian.html',
		};
		const f = pages[u.pathname] ?? (u.pathname.startsWith('/news/') ? 'zzzbuild-article.html' : undefined);
		return f ? text(read(f)) : new Response('not saved', { status: 404 });
	}
	// Codes.
	if (u.host === 'hoyo-codes.seria.moe') return text(read('codes-seria.json'), 'application/json');
	if (u.host === 'api.ennead.cc') return text(read('codes-ennead.json'), 'application/json');
	// YouTube Data API.
	if (u.host === 'www.googleapis.com') return text(read('youtube-playlist-items.json'), 'application/json');
	return new Response('no fixture for this URL', { status: 404 });
}
