// App sign-in (Phase 8.2): argon2id password hashes (Bun.password), 32-byte random session tokens of which only
// the SHA-256 is stored, 30-day sessions renewed on use, and a login rate limit.
import { getDb, t } from '@gp/db';
import { eq, lt } from 'drizzle-orm';
import { rootDomain, SUBDOMAINS } from '../hosts-core.ts';

export const SESSION_COOKIE = 'gp_session';
const DAY = 86_400_000;
const SESSION_DAYS = 30;

export interface SessionUser {
	id: number;
	name: string;
	role: 'admin' | 'member';
}

/** Checked against when the name is unknown, so a wrong name takes as long as a wrong password. */
let dummyHash: Promise<string> | undefined;

export const hashToken = (token: string) => new Bun.CryptoHasher('sha256').update(token).digest('hex');

export async function createUser(name: string, password: string, role: 'admin' | 'member') {
	if (password.length < 10) throw new Error('Use at least 10 characters for the password');
	const passwordHash = await Bun.password.hash(password); // argon2id by default
	return getDb()
		.insert(t.users)
		.values({ name: name.trim(), passwordHash, role, createdAt: new Date().toISOString() })
		.returning({ id: t.users.id })
		.get().id;
}

/** The user for these credentials, or null. Always runs a hash check so timing does not reveal valid names. */
export async function checkPassword(name: string, password: string): Promise<SessionUser | null> {
	const u = getDb().select().from(t.users).where(eq(t.users.name, name.trim())).get();
	dummyHash ??= Bun.password.hash('not-a-real-password');
	const ok = await Bun.password.verify(password, u?.passwordHash ?? (await dummyHash));
	return u && ok ? { id: u.id, name: u.name, role: u.role as SessionUser['role'] } : null;
}

export function createSession(userId: number): { token: string; expires: Date } {
	const token = Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString('base64url');
	const expires = new Date(Date.now() + SESSION_DAYS * DAY);
	getDb()
		.insert(t.sessions)
		.values({ idHash: hashToken(token), userId, expiresAt: expires.toISOString() })
		.run();
	return { token, expires };
}

/** The signed-in user for a token; renews sessions with less than 29 days left (so active use never expires). */
export function validateSession(token: string | undefined): { user: SessionUser; renewed?: Date } | null {
	if (!token) return null;
	const db = getDb();
	const s = db
		.select()
		.from(t.sessions)
		.where(eq(t.sessions.idHash, hashToken(token)))
		.get();
	if (!s) return null;
	if (s.expiresAt < new Date().toISOString()) {
		db.delete(t.sessions).where(eq(t.sessions.idHash, s.idHash)).run();
		return null;
	}
	const u = db.select().from(t.users).where(eq(t.users.id, s.userId)).get();
	if (!u) return null;
	const user = { id: u.id, name: u.name, role: u.role as SessionUser['role'] };
	if (Date.parse(s.expiresAt) - Date.now() < (SESSION_DAYS - 1) * DAY) {
		const renewed = new Date(Date.now() + SESSION_DAYS * DAY);
		db.update(t.sessions)
			.set({ expiresAt: renewed.toISOString() })
			.where(eq(t.sessions.idHash, s.idHash))
			.run();
		return { user, renewed };
	}
	return { user };
}

export function endSession(token: string | undefined) {
	if (token)
		getDb()
			.delete(t.sessions)
			.where(eq(t.sessions.idHash, hashToken(token)))
			.run();
	getDb().delete(t.sessions).where(lt(t.sessions.expiresAt, new Date().toISOString())).run();
}

/** Cookie options: HttpOnly, Lax, Secure over HTTPS, and Domain=<root> so one sign-in covers every game host. */
export function cookieOptions(url: URL, expires: Date) {
	const root = rootDomain().split(':')[0];
	return {
		path: '/',
		httpOnly: true,
		sameSite: 'lax' as const,
		secure: url.protocol === 'https:',
		expires,
		...(root && root !== 'localhost' ? { domain: root } : {}),
	};
}

/** Login rate limit: 5 failures per IP per 15 minutes (one app instance, so memory is enough). */
const failures = new Map<string, { count: number; until: number }>();
export const LOGIN_LIMIT = 5;
export function loginBlocked(ip: string): boolean {
	const f = failures.get(ip);
	if (f && f.until < Date.now()) failures.delete(ip);
	return (failures.get(ip)?.count ?? 0) >= LOGIN_LIMIT;
}
export function loginFailed(ip: string) {
	const f = failures.get(ip);
	failures.set(ip, { count: (f && f.until > Date.now() ? f.count : 0) + 1, until: Date.now() + 15 * 60_000 });
}
export const loginSucceeded = (ip: string) => failures.delete(ip);

/**
 * Where to go after signing in. Only paths on this site, or absolute URLs on the root domain or one of its
 * game subdomains, so the login page cannot send people to another site.
 */
export function safeNext(next: string | null): string {
	if (!next) return '/';
	if (next.startsWith('/') && !next.startsWith('//') && !next.startsWith('/\\')) return next;
	try {
		const u = new URL(next);
		const root = rootDomain().split(':')[0];
		if (!root) return '/';
		const host = u.hostname;
		if (host === root || Object.keys(SUBDOMAINS).some((sub) => host === `${sub}.${root}`))
			return u.toString();
	} catch {
		// not a URL
	}
	return '/';
}
