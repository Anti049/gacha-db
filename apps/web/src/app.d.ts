// App-wide types. locals.profileId is set in hooks.server.ts from the profile cookie (Phase 8 adds sign-in).
declare global {
	namespace App {
		interface Locals {
			profileId: number;
		}
	}
}

export {};
