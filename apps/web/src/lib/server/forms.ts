// Forms that post to another page's action (the agent page's "Mark as wanted" and "Add a goal" post to
// Agents and Goals). With JavaScript, use:enhance keeps you where you are. Without it (or before the page has
// hydrated) the browser would land on the action's page, so a plain post is sent back where it came from.
import { redirect } from '@sveltejs/kit';

/** Call at the end of a successful action that other pages post to. */
export function backWhenPlainPost(request: Request, url: URL) {
	if (request.headers.get('x-sveltekit-action') === 'true') return;
	const from = request.headers.get('referer');
	// Only same-site pages: never redirect to wherever a Referer header claims.
	const back = from && new URL(from, url).origin === url.origin ? new URL(from, url) : null;
	if (back && back.pathname !== url.pathname) redirect(303, back.pathname + back.search);
}
