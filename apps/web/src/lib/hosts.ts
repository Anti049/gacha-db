// Per-game subdomains: zzz.<root>/team is served by the /zzz/team route.
// PUBLIC_ROOT_DOMAIN unset → plain path URLs (/zzz/team), as in local development.
import { PUBLIC_ROOT_DOMAIN } from '$app/env/public';
import { setRootDomain } from './hosts-core.ts';

setRootDomain(PUBLIC_ROOT_DOMAIN || '');

export * from './hosts-core.ts';
