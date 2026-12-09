// use:stay — the app's progressive enhancement for every form. SvelteKit 3's use:enhance follows the browser
// after a post: it opens the action's URL, which for "?/save" on a page like /team?ids=… or /admin/…?new=1
// drops the query and resets the page, and for "/roster?/wish" leaves the agent page. Our forms only change
// data, so stay where you are and refresh the page's data (the SvelteKit 2 behaviour). Redirects returned by
// an action (sign-in, sign-out) are still followed.

import type { Action } from 'svelte/action';
import { enhance } from '$app/forms';

export const stay: Action<HTMLFormElement> = (form) =>
	enhance(
		form,
		() =>
			async ({ update }) =>
				update({ navigate: false }),
	);
