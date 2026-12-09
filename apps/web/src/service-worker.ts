// Service worker (Phase 7.5): shows push alerts and opens the alert's page when one is clicked.
// Kept to push only: caching for offline use belongs to the native apps (Phase 12B).
/// <reference types="@sveltejs/kit" />
/// <reference no-default-lib="true"/>
/// <reference lib="esnext" />
/// <reference lib="webworker" />

const sw = self as unknown as ServiceWorkerGlobalScope;

sw.addEventListener('push', (event) => {
	const a = (event.data?.json() ?? {}) as {
		title?: string;
		body?: string;
		url?: string;
		imageUrl?: string;
		type?: string;
	};
	event.waitUntil(
		sw.registration.showNotification(a.title ?? 'Gacha Planner', {
			body: a.body ?? '',
			...(a.imageUrl ? { icon: a.imageUrl } : {}),
			data: { url: a.url ?? '/' },
			tag: a.type,
		}),
	);
});

sw.addEventListener('notificationclick', (event) => {
	event.notification.close();
	const url = (event.notification.data as { url?: string })?.url ?? '/';
	event.waitUntil(sw.clients.openWindow(url));
});
