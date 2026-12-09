// Offline, every form (save a team, mark wanted, sync…) would post to a server that is not there. This action
// replaces use:enhance on the offline screens: it stops the post and says why, in place.
import type { Action } from 'svelte/action';

/** Submits another action has taken over (offline edits, 12C): stopped, but without the note. */
export const claimed = new WeakSet<Event>();

export const needsServer: Action<HTMLFormElement> = (form) => {
	const stop = (e: SubmitEvent) => {
		e.preventDefault();
		if (claimed.has(e)) return;
		const note = document.createElement('p');
		note.className = 'zz-sub needs-server';
		note.setAttribute('role', 'status');
		note.textContent = 'Needs your server: this works again when the app is live.';
		form.querySelector('.needs-server')?.remove();
		form.append(note);
	};
	form.addEventListener('submit', stop);
	return { destroy: () => form.removeEventListener('submit', stop) };
};
