// Image uploads for admin data entry (Phase 8.9). Uploaded bytes are never served as-is: the file must
// start with PNG, JPEG or WebP magic bytes, is decoded and re-encoded to WebP by sharp (which drops any
// metadata or trailing payload), and is stored once per content hash under DATA_DIR/uploads.
import { mkdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { getDb, t } from '@gp/db';
import { uploadsDir } from './admin.ts';

export const MAX_UPLOAD = 5 * 1024 * 1024;
const MAX_SIDE = 1024; // icons and portraits; larger images are scaled down

/** The image type from the first bytes, or null when it is not one we accept. */
export function sniff(b: Uint8Array): 'png' | 'jpeg' | 'webp' | null {
	if (
		b.length >= 8 &&
		b[0] === 0x89 &&
		b[1] === 0x50 &&
		b[2] === 0x4e &&
		b[3] === 0x47 &&
		b[4] === 0x0d &&
		b[5] === 0x0a &&
		b[6] === 0x1a &&
		b[7] === 0x0a
	)
		return 'png';
	if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'jpeg';
	const ascii = (from: number, to: number) => String.fromCharCode(...b.subarray(from, to));
	if (b.length >= 12 && ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WEBP') return 'webp';
	return null;
}

export class UploadError extends Error {}

/** Checks, re-encodes and stores an upload; returns its hash (the file is served at /assets/<hash>). */
export async function storeUpload(
	file: File,
	userId: number | null,
): Promise<{ hash: string; width: number; height: number }> {
	if (file.size > MAX_UPLOAD) throw new UploadError('Images can be at most 5 MB');
	const bytes = new Uint8Array(await file.arrayBuffer());
	if (!sniff(bytes)) throw new UploadError('Only PNG, JPEG and WebP images are accepted');
	const sharp = (await import('sharp')).default;
	let out: { data: Buffer; info: { width: number; height: number } };
	try {
		out = await sharp(bytes, { limitInputPixels: 40_000_000 })
			.rotate() // apply EXIF orientation before the metadata is dropped
			.resize({ width: MAX_SIDE, height: MAX_SIDE, fit: 'inside', withoutEnlargement: true })
			.webp({ quality: 88 })
			.toBuffer({ resolveWithObject: true });
	} catch {
		throw new UploadError('That file could not be read as an image');
	}
	const hash = new Bun.CryptoHasher('sha256').update(out.data).digest('hex');
	await mkdir(uploadsDir(), { recursive: true });
	await Bun.write(join(uploadsDir(), `${hash}.webp`), out.data);
	getDb()
		.insert(t.assets)
		.values({
			hash,
			originalName: file.name.slice(0, 200),
			width: out.info.width,
			height: out.info.height,
			uploadedBy: userId,
			uploadedAt: new Date().toISOString(),
		})
		.onConflictDoNothing()
		.run();
	return { hash, width: out.info.width, height: out.info.height };
}

/** The stored WebP for a hash, or null. The hash is checked as 64 hex characters, so no path tricks. */
export async function readUpload(hash: string): Promise<Uint8Array | null> {
	if (!/^[a-f0-9]{64}$/.test(hash)) return null;
	try {
		return new Uint8Array(await readFile(join(uploadsDir(), `${hash}.webp`)));
	} catch {
		return null;
	}
}
