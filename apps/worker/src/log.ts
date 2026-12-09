// One JSON line per job run and per error on stdout; Docker and Unraid keep it.
// Secrets never reach the log: redact() masks them in any object before it is printed.

const SECRET_KEYS =
	/^(cookie|cookies|token|ltoken|ltoken_v2|stoken|cookie_token|authkey|password|secret|authorization)$/i;

/** Deep copy with every secret-looking key's value replaced by "***". */
export function redact(value: unknown): unknown {
	if (Array.isArray(value)) return value.map(redact);
	if (value && typeof value === 'object')
		return Object.fromEntries(
			Object.entries(value).map(([k, v]) => [k, SECRET_KEYS.test(k) ? '***' : redact(v)]),
		);
	if (typeof value === 'string')
		return value.replace(/(ltoken(?:_v2)?|stoken|cookie_token(?:_v2)?|authkey)=[^;&\s]+/gi, '$1=***');
	return value;
}

/** Prints one JSON line with a timestamp. */
export function log(fields: Record<string, unknown>) {
	console.log(JSON.stringify({ at: new Date().toISOString(), ...(redact(fields) as object) }));
}
export function logError(where: string, e: unknown) {
	console.error(
		JSON.stringify({ at: new Date().toISOString(), level: 'error', where, error: redact(String(e)) }),
	);
}
