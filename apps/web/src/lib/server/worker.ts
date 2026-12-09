// Asks the worker to run a job now (POST /run/:job with WORKER_TOKEN). Fire-and-forget by default: the
// page reloads its data a few seconds later; `wait` blocks until the job finishes.
import { WORKER_TOKEN, WORKER_URL } from '$app/env/private';

export async function runJob(
	name: string,
	wait = false,
	params: Record<string, string> = {},
): Promise<{ ok: boolean; status: string }> {
	const base = WORKER_URL;
	// Job parameters ride in the query string (the worker passes everything except `wait` to the job).
	const q = new URLSearchParams({ ...params, ...(wait ? { wait: '1' } : {}) }).toString();
	try {
		const res = await fetch(`${base}/run/${name}${q ? `?${q}` : ''}`, {
			method: 'POST',
			headers: { authorization: `Bearer ${WORKER_TOKEN}` },
			signal: AbortSignal.timeout(wait ? 300_000 : 5_000),
		});
		const body = (await res.json().catch(() => ({}))) as { status?: string; error?: string };
		return { ok: res.ok, status: body.status ?? body.error ?? String(res.status) };
	} catch (e) {
		// The worker may simply not be running in development; the page still works from the database.
		return { ok: false, status: `worker unreachable: ${e instanceof Error ? e.message : e}` };
	}
}
