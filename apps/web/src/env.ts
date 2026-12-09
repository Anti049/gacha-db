// Environment variables the web app reads (Kit 3.5: declared here, imported from $app/env/public|private).
// Everything else (DATA_DIR, APP_SECRET, SIDECAR_*) is read by the shared packages from process.env.
import { defineEnvVars } from '@sveltejs/kit/env';

const optional = (value: string | undefined) => value ?? '';

export const variables = defineEnvVars({
	PUBLIC_ROOT_DOMAIN: {
		public: true,
		schema: optional,
		description:
			'Root domain for per-game subdomains (e.g. gacha-db.moe, or localhost:5173). Empty: path URLs.',
	},
	WORKER_URL: {
		schema: (v) => v ?? 'http://localhost:8788',
		description: "Internal URL of the worker's job API",
	},
	WORKER_TOKEN: { schema: optional, description: 'Shared secret for the worker job API' },
	VAPID_PUBLIC_KEY: {
		schema: optional,
		description: 'Web push public key (bunx web-push generate-vapid-keys); the browser needs it to subscribe',
	},
	PUBLIC_BASE_URL: {
		schema: (v) => v ?? 'http://localhost:5173',
		description: 'Public base URL (iCal links, alert buttons)',
	},
});
