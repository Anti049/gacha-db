// AI settings (Settings → Automation, admins only) and the metered provider every caller uses. The API key
// stays in the environment (ANTHROPIC_API_KEY) and is never written to the database.
import { type Db, t } from '@gp/db';
import { eq, sql } from 'drizzle-orm';
import { ClaudeProvider, type MessagesClient } from './claude';
import { OllamaProvider } from './ollama';
import { AiBudgetExceeded, AiDisabled, type AiProvider, type ChatOptions, type ChatResult } from './types';

export type ProviderChoice = 'claude' | 'ollama' | 'off';
/** small: extraction, summaries, patch notes. large: "Ask your roster". */
export type Purpose = 'small' | 'large';

export interface AiConfig {
	provider: ProviderChoice;
	claudeSmall: string;
	claudeLarge: string;
	ollamaModel: string;
	ollamaUrl: string;
	/** Tokens (input + output) per calendar month; 0 means no limit. */
	monthlyTokens: number;
}

/**
 * Defaults: off until an admin turns it on. Model ids are only defaults; Settings can change them (check
 * the current ids at https://docs.claude.com/en/docs/about-claude/models).
 */
export const DEFAULT_AI: AiConfig = {
	provider: 'off',
	claudeSmall: 'claude-haiku-5-5',
	claudeLarge: 'claude-sonnet-5-5',
	ollamaModel: 'qwen3:8b',
	ollamaUrl: '',
	monthlyTokens: 2_000_000,
};

export function readAiConfig(db: Db): AiConfig {
	const row = db.select().from(t.appSettings).where(eq(t.appSettings.key, 'ai')).get();
	return { ...DEFAULT_AI, ...((row?.value as Partial<AiConfig>) ?? {}) };
}

export function writeAiConfig(db: Db, patch: Partial<AiConfig>): AiConfig {
	const value = { ...readAiConfig(db), ...patch };
	db.insert(t.appSettings)
		.values({ key: 'ai', value, updatedAt: new Date().toISOString() })
		.onConflictDoUpdate({ target: t.appSettings.key, set: { value, updatedAt: new Date().toISOString() } })
		.run();
	return value;
}

export const thisMonth = (d = new Date()) => d.toISOString().slice(0, 7);

export function usageThisMonth(db: Db) {
	const row = db.select().from(t.aiUsage).where(eq(t.aiUsage.month, thisMonth())).get();
	return { input: row?.inputTokens ?? 0, output: row?.outputTokens ?? 0, calls: row?.calls ?? 0 };
}

/** Wraps a provider: refuses calls once the month's budget is spent, and records what each call used. */
export class MeteredProvider implements AiProvider {
	constructor(
		private db: Db,
		private inner: AiProvider,
		private budget: number,
	) {}
	get id() {
		return this.inner.id;
	}
	get model() {
		return this.inner.model;
	}
	async chat(o: ChatOptions): Promise<ChatResult> {
		const u = usageThisMonth(this.db);
		if (this.budget > 0 && u.input + u.output >= this.budget)
			throw new AiBudgetExceeded(u.input + u.output, this.budget);
		const res = await this.inner.chat(o);
		this.db
			.insert(t.aiUsage)
			.values({ month: thisMonth(), inputTokens: res.usage.input, outputTokens: res.usage.output, calls: 1 })
			.onConflictDoUpdate({
				target: t.aiUsage.month,
				set: {
					inputTokens: sql`${t.aiUsage.inputTokens} + ${res.usage.input}`,
					outputTokens: sql`${t.aiUsage.outputTokens} + ${res.usage.output}`,
					calls: sql`${t.aiUsage.calls} + 1`,
				},
			})
			.run();
		return res;
	}
}

/** A provider whose every call throws AiDisabled. */
export const OFF: AiProvider = {
	id: 'off',
	model: '',
	chat: async () => {
		throw new AiDisabled();
	},
};

/** Why AI is unavailable, or null when it can be used. The web app hides every AI panel when this is set. */
export function aiUnavailable(c: AiConfig, env = process.env): string | null {
	if (c.provider === 'off') return 'AI assist is off';
	if (c.provider === 'claude' && !env.ANTHROPIC_API_KEY) return 'ANTHROPIC_API_KEY is not set';
	if (c.provider === 'ollama' && !(c.ollamaUrl || env.OLLAMA_URL))
		return 'No Ollama URL (Settings or OLLAMA_URL)';
	return null;
}

/** The provider for a purpose, metered against the monthly budget; OFF when AI is off or not configured. */
export function providerFor(
	db: Db,
	purpose: Purpose,
	opts: { claudeClient?: MessagesClient; fetcher?: typeof fetch } = {},
): AiProvider {
	const c = readAiConfig(db);
	if (aiUnavailable(c) && !opts.claudeClient && !opts.fetcher) return OFF;
	const inner =
		c.provider === 'claude'
			? new ClaudeProvider(purpose === 'large' ? c.claudeLarge : c.claudeSmall, {
					apiKey: process.env.ANTHROPIC_API_KEY,
					...(opts.claudeClient ? { client: opts.claudeClient } : {}),
				})
			: c.provider === 'ollama'
				? new OllamaProvider(c.ollamaModel, c.ollamaUrl || process.env.OLLAMA_URL || '', opts.fetcher)
				: OFF;
	return inner === OFF ? OFF : new MeteredProvider(db, inner, c.monthlyTokens);
}
