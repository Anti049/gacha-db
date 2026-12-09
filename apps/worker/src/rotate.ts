// Key rotation (Phase 8.4): re-seals every stored secret (HoYoLAB cookies, alert channel settings) from
// APP_SECRET to APP_SECRET_NEW in one transaction. Decrypt everything first, so a wrong old key changes nothing.
import { type Db, t } from '@gp/db';
import { keyFromSecret, openWith, sealWith } from '@gp/db/secrets';
import { eq } from 'drizzle-orm';

export async function rotateSecret(db: Db, oldSecret: string, newSecret: string) {
	const [oldKey, newKey] = [await keyFromSecret(oldSecret), await keyFromSecret(newSecret)];
	const accounts: { id: number; blob: Uint8Array }[] = [];
	for (const a of db.select().from(t.accounts).all())
		if (a.secret) accounts.push({ id: a.id, blob: await sealWith(newKey, await openWith(oldKey, a.secret)) });
	const profiles: { id: number; settings: Record<string, unknown> }[] = [];
	for (const p of db.select().from(t.profiles).all()) {
		const s = { ...(p.settings as Record<string, unknown>) };
		if (typeof s.alertChannels !== 'string') continue;
		const value = await openWith(oldKey, Buffer.from(s.alertChannels, 'base64'));
		s.alertChannels = Buffer.from(await sealWith(newKey, value)).toString('base64');
		profiles.push({ id: p.id, settings: s });
	}
	db.transaction((tx) => {
		for (const a of accounts)
			tx.update(t.accounts)
				.set({ secret: Buffer.from(a.blob) })
				.where(eq(t.accounts.id, a.id))
				.run();
		for (const p of profiles)
			tx.update(t.profiles).set({ settings: p.settings }).where(eq(t.profiles.id, p.id)).run();
	});
	return { accounts: accounts.length, profiles: profiles.length };
}
