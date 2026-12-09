// OCR for rewards shown only in event banner art. Crops the bottom-right reward box, scales it 4×,
// inverts and thresholds it, then reads digits with Tesseract. Results carry confidence 'ocr' and lose
// to any official value in the merge. Skipped quietly when the tesseract binary is not installed.
import type { GameEvent, Patch, Source } from '@gp/core';
import { getText } from '@gp/http';
import { eventId } from './news';
import { jsonLd } from './zzzbuild';

/** True when a `tesseract` binary is on PATH (the Docker image installs it in Phase 12). */
export const hasTesseract = () => Bun.which('tesseract') !== null;

/** Numbers that follow an "x"/"×" in OCR output: "Polychrome x300" → [300]. */
export function amountsFromOcr(text: string): number[] {
	return [...text.matchAll(/[x×]\s*([\d,]{2,})/gi)]
		.map((m) => Number((m[1] ?? '').replace(/,/g, '')))
		.filter((n) => n > 0);
}

/** Prepares the reward box of a banner image for Tesseract: bottom-right third, 4×, grey, inverted, threshold. */
export async function prepareRewardCrop(image: Uint8Array): Promise<Buffer> {
	// Loaded on first use: the web app imports this adapter for its pity rules and must not bundle sharp.
	const { default: sharp } = await import('sharp');
	const img = sharp(image);
	const { width = 0, height = 0 } = await img.metadata();
	const box = {
		left: Math.floor(width * 0.6),
		top: Math.floor(height * 0.65),
		width: Math.floor(width * 0.4),
		height: Math.floor(height * 0.35),
	};
	return img
		.extract(box)
		.resize(box.width * 4)
		.greyscale()
		.negate()
		.threshold(140)
		.png()
		.toBuffer();
}

/** Runs Tesseract on a PNG and returns its text. */
export async function tesseract(png: Buffer): Promise<string> {
	const path = `${process.env.TMPDIR ?? '/tmp'}/gp-ocr-${crypto.randomUUID()}.png`;
	await Bun.write(path, png);
	try {
		const proc = Bun.spawn(
			['tesseract', path, '-', '--psm', '11', '-c', 'tessedit_char_whitelist=0123456789x×,'],
			{
				stdout: 'pipe',
				stderr: 'ignore',
			},
		);
		return await new Response(proc.stdout).text();
	} finally {
		await Bun.file(path).delete();
	}
}

async function fetchBytes(url: string): Promise<Uint8Array> {
	const res = await fetch(url, { signal: AbortSignal.timeout(20_000) });
	if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
	return new Uint8Array(await res.arrayBuffer());
}

/** Events on the zzz-build schedule whose banner art we can read; the largest "×N" is the Polychrome reward. */
export const ocrEventRewards: Source<GameEvent> = {
	id: 'ocr',
	cadence: '30 */6 * * *',
	async run() {
		if (!hasTesseract()) return { records: [], raw: [] };
		const html = await getText('https://www.zzz-build.com/events', { minGapMs: 3000 });
		const records: Patch<GameEvent>[] = [];
		const nodes = jsonLd(html).find((n) => n['@type'] === 'ItemList')?.itemListElement ?? [];
		for (const li of nodes as { item?: { name?: string; image?: string; endDate?: string } }[]) {
			const e = li.item;
			if (!e?.image || !e.name || !e.endDate || new Date(e.endDate) < new Date()) continue;
			try {
				const amounts = amountsFromOcr(await tesseract(await prepareRewardCrop(await fetchBytes(e.image))));
				const amount = Math.max(0, ...amounts);
				if (!amount) continue;
				records.push({
					game: 'zzz',
					id: eventId(e.name.replace(/\s+—\s+.*$/, '')),
					premiumCurrency: { amount, confidence: 'ocr' },
					provenance: { source: 'ocr', fetchedAt: new Date().toISOString(), confidence: 'ocr', url: e.image },
				});
			} catch {
				// An unreadable image just means no OCR value for that event.
			}
			await Bun.sleep(3000);
		}
		return { records, raw: [] };
	},
};
