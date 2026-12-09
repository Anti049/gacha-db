// AES-256-GCM encryption for account secrets (HoYoLAB cookies), keyed by APP_SECRET (32 random bytes, base64).
// Output layout: 12-byte IV, then ciphertext with its 16-byte auth tag. Web and worker both use this.
// The key is imported on first use, so importing this module never throws; a missing key fails the first seal/open.

let keyPromise: Promise<CryptoKey> | undefined;

function key(): Promise<CryptoKey> {
	keyPromise ??= (async () => {
		const raw = process.env.APP_SECRET ?? '';
		const bytes = Uint8Array.from(atob(raw), (c) => c.charCodeAt(0));
		if (bytes.length !== 32)
			throw new Error('APP_SECRET must be 32 bytes, base64-encoded (openssl rand -base64 32)');
		return crypto.subtle.importKey('raw', bytes, 'AES-GCM', false, ['encrypt', 'decrypt']);
	})();
	return keyPromise;
}

/** Encrypts any JSON value. A fresh random IV every time, so equal values never look equal. */
export async function seal(value: unknown): Promise<Uint8Array> {
	const iv = crypto.getRandomValues(new Uint8Array(12));
	const data = new TextEncoder().encode(JSON.stringify(value));
	const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await key(), data));
	const out = new Uint8Array(iv.length + ct.length);
	out.set(iv);
	out.set(ct, iv.length);
	return out;
}

/** Decrypts what seal() produced. Throws if the data was changed or APP_SECRET is different. */
export async function open<T>(blob: Uint8Array): Promise<T> {
	const pt = await crypto.subtle.decrypt(
		{ name: 'AES-GCM', iv: blob.slice(0, 12) },
		await key(),
		blob.slice(12),
	);
	return JSON.parse(new TextDecoder().decode(pt)) as T;
}

/** Test helper: forget the cached key after changing APP_SECRET. */
export const resetSecretKey = () => {
	keyPromise = undefined;
};

/** An AES key from a base64 secret, for re-sealing under a new key (cli rotate-secret). */
export async function keyFromSecret(b64: string): Promise<CryptoKey> {
	const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
	if (bytes.length !== 32) throw new Error('The secret must be 32 bytes, base64-encoded');
	return crypto.subtle.importKey('raw', bytes, 'AES-GCM', false, ['encrypt', 'decrypt']);
}
/** open() with an explicit key. */
export async function openWith<T>(k: CryptoKey, blob: Uint8Array): Promise<T> {
	const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: blob.slice(0, 12) }, k, blob.slice(12));
	return JSON.parse(new TextDecoder().decode(pt)) as T;
}
/** seal() with an explicit key. */
export async function sealWith(k: CryptoKey, value: unknown): Promise<Uint8Array> {
	const iv = crypto.getRandomValues(new Uint8Array(12));
	const ct = new Uint8Array(
		await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, k, new TextEncoder().encode(JSON.stringify(value))),
	);
	const out = new Uint8Array(iv.length + ct.length);
	out.set(iv);
	out.set(ct, iv.length);
	return out;
}
