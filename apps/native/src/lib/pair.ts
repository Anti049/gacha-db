// Phone pairing (12B.9): which scanned QR codes the app accepts. Only https addresses on a server this build was
// made for (or one of its game subdomains), on the /pair path, with a code; anything else is refused.
export function pairTarget(text: string, servers: string[]): URL | null {
	try {
		const u = new URL(text);
		const ok = servers.some((s) => {
			const host = new URL(s).host;
			return u.protocol === 'https:' && (u.host === host || u.host.endsWith(`.${host}`));
		});
		return ok && u.pathname === '/pair' && u.searchParams.get('code') ? u : null;
	} catch {
		return null;
	}
}
