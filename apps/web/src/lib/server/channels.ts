// A profile's alert channels, stored sealed in settings.alertChannels (Phase 7). Shared by Settings and the hub.
import { open } from '@gp/db/secrets';

export interface Channels {
	discordWebhook?: string;
	adminDiscordWebhook?: string;
	email?: string;
}

export async function readChannels(settings: Record<string, unknown>): Promise<Channels> {
	if (typeof settings.alertChannels !== 'string') return {};
	return open<Channels>(Buffer.from(settings.alertChannels, 'base64')).catch(() => ({}));
}
