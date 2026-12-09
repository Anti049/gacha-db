// App-wide types. locals.profileId is set in hooks.server.ts from the profile cookie (Phase 8 adds sign-in).
declare global {
	namespace App {
		interface Locals {
			/** The signed-in user (null only on public paths such as /login). */
			user: { id: number; name: string; role: 'admin' | 'member' } | null;
			/** The active profile, always one the user owns (0 when signed out). */
			profileId: number;
			/** Interface language from the gp_lang cookie (Phase 9D.6). */
			lang: import('#lib/i18n/index.ts').Lang;
		}
	}
}

export {};
