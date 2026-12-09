// Generates the app icon: src/lib/assets/favicon.svg (text as paths, so no font is needed to show it) and the
// PNG sizes the web manifest and the Tauri apps use, in apps/web/static/icons. Run after changing the design:
//   bun apps/web/scripts/make-icons.ts
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { Resvg } from '@resvg/resvg-js';
import satori from 'satori';

const web = new URL('../', import.meta.url).pathname;
const require = createRequire(`${web}package.json`);
const anton = readFileSync(require.resolve('@fontsource/anton/files/anton-latin-400-normal.woff'));

/** The mark: "GP" in Anton on the ZZZ lime, on a near-black rounded square. */
async function svg(size: number, maskable: boolean) {
	const pad = maskable ? size * 0.12 : 0; // maskable icons keep the mark inside the 80% safe zone
	return satori(
		{
			type: 'div',
			props: {
				style: {
					width: size,
					height: size,
					display: 'flex',
					alignItems: 'center',
					justifyContent: 'center',
					background: maskable ? '#141414' : 'transparent',
				},
				children: {
					type: 'div',
					props: {
						style: {
							width: size - pad * 2,
							height: size - pad * 2,
							display: 'flex',
							alignItems: 'center',
							justifyContent: 'center',
							background: '#d4f34a',
							borderRadius: maskable ? 0 : size * 0.18,
							color: '#0a0a0a',
							fontFamily: 'Anton',
							fontSize: (size - pad * 2) * 0.56,
							letterSpacing: -size * 0.01,
						},
						children: 'GP',
					},
				},
			},
		},
		{ width: size, height: size, fonts: [{ name: 'Anton', data: anton, weight: 400, style: 'normal' }] },
	);
}

mkdirSync(`${web}static/icons`, { recursive: true });
// The favicon gets a <title> (accessible name; Biome checks SVGs for one).
writeFileSync(
	`${web}src/lib/assets/favicon.svg`,
	(await svg(64, false)).replace(/^(<svg[^>]*>)/, '$1<title>Gacha Planner</title>'),
);
for (const [size, maskable] of [
	[192, false],
	[512, false],
	[512, true],
	[180, true], // apple-touch-icon: iOS rounds the corners itself
] as const) {
	const png = new Resvg(await svg(size, maskable)).render().asPng();
	const name = size === 180 ? 'apple-touch-icon.png' : `icon-${size}${maskable ? '-maskable' : ''}.png`;
	writeFileSync(`${web}static/icons/${name}`, png);
}
console.log('icons written');
