// Service worker: push alerts (Phase 7.5) and offline use (Phase 9D.6).
//
// Offline: the app shell (the built JS/CSS and the static files) is cached at install, so the app opens with no
// network. Pages and their data are network-first: every page you open is stored, and when the server cannot be
// reached the last stored copy is shown (each page's meta line still says when its data last synced). Nothing
// is cached for /api, share links, sign-in pages or non-GET requests, and signing out clears stored pages.
/// <reference types="@sveltejs/kit" />
/// <reference no-default-lib="true"/>
/// <reference lib="esnext" />
/// <reference lib="webworker" />
// SvelteKit 3: build output and static files come from $app/manifest, the worker's scope from $app/service-worker.
import { version } from '$app/env';
import { assets, immutable } from '$app/manifest';
import { self as sw } from '$app/service-worker';

const SHELL = `shell-${version}`;
const PAGES = 'pages';
// Paths are relative to the base path; requests are compared by their absolute pathname.
const ASSETS = new Set(
	[...immutable, ...assets].map((a) => (a.path.startsWith('/') ? a.path : `/${a.path}`)),
);
/** Paths never stored: live APIs, public share pages, sign-in and sign-out. */
const SKIP = /^\/(api\/|s\/|login|logout)/;

sw.addEventListener('install', (event) => {
	event.waitUntil(
		caches
			.open(SHELL)
			.then((c) => c.addAll([...ASSETS]))
			.then(() => sw.skipWaiting()),
	);
});

sw.addEventListener('activate', (event) => {
	// Old app shells go; stored pages stay (they are still the best offline copy until replaced).
	event.waitUntil(
		caches
			.keys()
			.then((keys) =>
				Promise.all(keys.filter((k) => k.startsWith('shell-') && k !== SHELL).map((k) => caches.delete(k))),
			)
			.then(() => sw.clients.claim()),
	);
});

sw.addEventListener('fetch', (event) => {
	const req = event.request;
	const url = new URL(req.url);
	if (req.method !== 'GET' || url.origin !== sw.location.origin) return;
	if (url.pathname.startsWith('/logout')) {
		// Signing out: forget every stored page so the next person on this device sees nothing.
		event.waitUntil(caches.delete(PAGES));
		return;
	}
	if (SKIP.test(url.pathname)) return;
	if (ASSETS.has(url.pathname)) {
		event.respondWith(caches.match(req).then((hit) => hit ?? fetch(req)));
		return;
	}
	// Pages and their __data.json: network first, stored copy when offline.
	event.respondWith(
		fetch(req)
			.then((res) => {
				if (res.ok && res.type === 'basic') {
					const copy = res.clone();
					event.waitUntil(caches.open(PAGES).then((c) => c.put(req, copy)));
				}
				return res;
			})
			.catch(async () => {
				const hit = await caches.match(req);
				if (hit) return hit;
				return new Response(
					'<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Offline</title><body style="background:#141414;color:#f1f1ec;font:16px system-ui;padding:40px">You are offline, and this page was not opened before on this device. Pages you have opened show their last copy.</body>',
					{ status: 503, headers: { 'content-type': 'text/html; charset=utf-8' } },
				);
			}),
	);
});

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
