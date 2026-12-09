// Tray menu (12B.6, desktop): Open, Sync now, Quick search, Quit, and a line per game (stamina, pulls on hand,
// check-in) from /api/app/summary, refreshed every five minutes. Created once per app run: a reload re-runs the
// layout, so a sessionStorage flag keeps a second tray from appearing.
import { gameUrl } from '#lib/hosts.ts';

const GAME_NAMES: Record<string, string> = { zzz: 'ZZZ', genshin: 'Genshin', hsr: 'Star Rail', wuwa: 'WuWa' };

export async function start() {
	if (sessionStorage.getItem('gp-tray')) return;
	sessionStorage.setItem('gp-tray', '1');
	const { TrayIcon } = await import('@tauri-apps/api/tray');
	const { Menu, MenuItem, PredefinedMenuItem } = await import('@tauri-apps/api/menu');
	const { defaultWindowIcon } = await import('@tauri-apps/api/app');
	const { getCurrentWindow } = await import('@tauri-apps/api/window');
	const { exit } = await import('@tauri-apps/plugin-process');
	const show = async () => {
		const w = getCurrentWindow();
		await w.show();
		await w.setFocus();
	};
	const build = async () => {
		const lines = await fetch('/api/app/summary')
			.then((r) =>
				r.ok
					? (r.json() as Promise<
							{ game: string; stamina: string | null; pulls: number | null; checkedIn: boolean }[]
						>)
					: [],
			)
			.catch(() => []);
		return Menu.new({
			items: [
				await MenuItem.new({ id: 'open', text: 'Open Gacha Planner', action: show }),
				await MenuItem.new({
					id: 'sync',
					text: 'Sync now',
					action: () =>
						void fetch('/settings?/syncAll', {
							method: 'POST',
							headers: { 'x-sveltekit-action': 'true' },
							body: new FormData(),
						}),
				}),
				await MenuItem.new({
					id: 'search',
					text: 'Quick search',
					action: async () => {
						await show();
						window.location.assign(gameUrl('zzz', '/search'));
					},
				}),
				await PredefinedMenuItem.new({ item: 'Separator' }),
				...(await Promise.all(
					lines.map((l) =>
						MenuItem.new({
							id: `game-${l.game}`,
							enabled: false,
							text: `${GAME_NAMES[l.game] ?? l.game}: ${[l.stamina ? `stamina ${l.stamina}` : null, l.pulls !== null ? `${l.pulls} pulls` : null, l.checkedIn ? 'checked in' : 'not checked in'].filter(Boolean).join(' · ')}`,
						}),
					),
				)),
				await PredefinedMenuItem.new({ item: 'Separator' }),
				await MenuItem.new({ id: 'quit', text: 'Quit', action: () => void exit(0) }),
			],
		});
	};
	const tray = await TrayIcon.new({
		id: 'gacha-planner',
		tooltip: 'Gacha Planner',
		icon: (await defaultWindowIcon()) ?? undefined,
		menu: await build(),
	});
	setInterval(async () => tray.setMenu(await build()), 5 * 60_000);
}
