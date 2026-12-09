// A stand-in for the HoYoLAB sidecar in the end-to-end tests: the sign-in asks for a captcha, then an email
// code, then succeeds with sample cookies and one sample ZZZ account. Account routes answer with empty data.
// Nothing here talks to HoYoLAB.
const port = Number(process.env.PORT ?? 4175);
const json = (body: unknown, status = 200) => Response.json(body, { status });

Bun.serve({
	port,
	async fetch(req) {
		const path = new URL(req.url).pathname;
		if (path === '/health') return json({ ok: true, fake: true });
		if (req.headers.get('authorization') !== `Bearer ${process.env.SIDECAR_TOKEN ?? ''}`)
			return json({ error: 'unauthorized' }, 401);
		const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
		switch (path) {
			case '/login/start':
				return json({ status: 'captcha', login_id: 'e2e-1', mmt: { captcha_id: 'e2e-captcha' } });
			case '/login/captcha':
				return json({ status: 'email_code', login_id: body.login_id ?? 'e2e-1' });
			case '/login/email-code':
				return body.code === '123456'
					? json({ status: 'done', cookies: { ltuid_v2: '100000001', ltoken_v2: 'sample' } })
					: json({ error: 'wrong_code', detail: 'That code is not right' }, 422);
			case '/accounts':
				return json([
					{
						game: 'nap_global',
						uid: 1300000001,
						server: 'prod_gf_us',
						serverName: 'America',
						nickname: 'SAMPLE Proxy',
						level: 60,
					},
				]);
			case '/zzz/roster':
				return json([]);
			default:
				return json({});
		}
	},
});
console.log(`mock sidecar on ${port}`);
