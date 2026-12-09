// System notifications (12B.6): every minute, unread app alerts become notifications and are marked read.
export async function start() {
	const { isPermissionGranted, requestPermission, sendNotification } = await import(
		'@tauri-apps/plugin-notification'
	);
	if (!(await isPermissionGranted()) && (await requestPermission()) !== 'granted') return;
	const poll = async () => {
		const res = await fetch('/api/app/alerts', { cache: 'no-store' });
		if (!res.ok) return;
		const alerts = (await res.json()) as { id: number; title: string; body: string }[];
		for (const a of alerts) sendNotification({ title: a.title, body: a.body });
		if (alerts.length)
			await fetch('/api/app/alerts', {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({ ids: alerts.map((a) => a.id) }),
			});
	};
	await poll();
	setInterval(poll, 60_000);
}
