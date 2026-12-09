// use:stay: enhance a form that posts to another page's action (Sync now → /settings, Mark as wanted →
// /roster) but stay on the page. SvelteKit 3's use:enhance follows the browser and opens the action's page
// after a successful post; these forms only change data, so the current page just refreshes its data.

import type { Action } from 'svelte/action';
import { enhance } from '$app/forms';

export const stay: Action<HTMLFormElement> = (form) =>
	enhance(
		form,
		() =>
			async ({ update }) =>
				update({ navigate: false }),
	);
