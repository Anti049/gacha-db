// Build card as a PNG (Phase 9D.3): satori lays the card out as SVG, resvg rasterises it. The layout mirrors
// the HTML preview on the Compare page (mockup ZZZ-Compare-agents): monogram block, name, the lime info line,
// W-Engine, disc sets and stats, and the "GACHA PLANNER · <profile>" footer.

// Fonts ship with the app (SIL OFL): Anton for titles, Space Grotesk for text. satori reads WOFF, not WOFF2.
import antonUrl from '@fontsource/anton/files/anton-latin-400-normal.woff?inline';
import groteskUrl from '@fontsource/space-grotesk/files/space-grotesk-latin-400-normal.woff?inline';
import groteskBoldUrl from '@fontsource/space-grotesk/files/space-grotesk-latin-700-normal.woff?inline';
import { Resvg } from '@resvg/resvg-js';
import satori from 'satori';
import type { BuildCard } from './compare.ts';

const W = 1120;
const H = 620;
/** `?inline` gives a data: URL; satori wants the bytes. */
const bytes = (dataUrl: string) => Buffer.from(dataUrl.slice(dataUrl.indexOf(',') + 1), 'base64');
const FONTS = [
	{ name: 'Anton', data: bytes(antonUrl), weight: 400 as const, style: 'normal' as const },
	{ name: 'Grotesk', data: bytes(groteskUrl), weight: 400 as const, style: 'normal' as const },
	{ name: 'Grotesk', data: bytes(groteskBoldUrl), weight: 700 as const, style: 'normal' as const },
];

type Node = {
	type: string;
	props: {
		style?: Record<string, unknown>;
		children?: unknown;
		src?: string;
		width?: number;
		height?: number;
	};
};
const el = (type: string, style: Record<string, unknown>, children?: unknown): Node => ({
	type,
	props: { style, children },
});

/** Inner height: the card's height less its 40px padding and the 4px frame on both sides. */
const INNER = H - 2 * 40 - 2 * 4;

export async function renderCard(card: BuildCard): Promise<Uint8Array> {
	// The portrait block shows the agent's monogram, as in the mockup: game art is never copied into images.
	const left = el(
		'div',
		{
			width: 300,
			height: INNER,
			display: 'flex',
			alignItems: 'center',
			justifyContent: 'center',
			background: `linear-gradient(180deg, #2a2a2a 0%, ${card.color} 140%)`,
			fontFamily: 'Anton',
			fontSize: 110,
			color: '#f1f1ec',
		},
		card.mono,
	);
	const line = (text: string | null, style: Record<string, unknown> = {}) =>
		text
			? el('div', { fontFamily: 'Grotesk', fontSize: 24, color: '#e8e8e2', marginTop: 10, ...style }, text)
			: null;
	const right = el(
		'div',
		{ display: 'flex', flexDirection: 'column', flex: 1, paddingLeft: 32, height: INNER },
		[
			el(
				'div',
				{ fontFamily: 'Anton', fontSize: 72, color: '#f1f1ec', lineHeight: 1, textTransform: 'uppercase' },
				card.name,
			),
			el(
				'div',
				{
					fontFamily: 'Grotesk',
					fontWeight: 700,
					fontSize: 22,
					color: '#d4f34a',
					marginTop: 22,
					letterSpacing: 2,
				},
				card.line,
			),
			line(card.weapon, { color: '#f1f1ec', marginTop: 14 }),
			line(card.discs),
			line(card.stats),
			el('div', { flex: 1 }),
			el(
				'div',
				{ fontFamily: 'Grotesk', fontWeight: 700, fontSize: 16, color: '#a3a39c', letterSpacing: 3 },
				`GACHA PLANNER${card.owner ? ` · ${card.owner.toUpperCase()}` : ''}`,
			),
		].filter(Boolean),
	);
	// The lime frame is an outer box with the card inset 4px: more predictable in satori than a CSS border.
	const card4 = el(
		'div',
		{
			// Satori sizes boxes content-box: padding adds to these, so they are the content size.
			width: W - 8 - 80,
			height: INNER,
			display: 'flex',
			padding: 40,
			background: `linear-gradient(135deg, #1b1b1b 0%, #1b1b1b 35%, ${card.color}66 160%)`,
		},
		[left, right],
	);
	const root = el('div', { width: W, height: H, display: 'flex', padding: 4, background: '#d4f34a' }, [
		card4,
	]);
	const svg = await satori(root as Parameters<typeof satori>[0], { width: W, height: H, fonts: FONTS });
	return new Resvg(svg).render().asPng();
}
