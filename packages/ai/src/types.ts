// The provider interface (Phase 9.2): one shape over Claude and Ollama, so nothing else in the app imports
// a vendor SDK. Tools are read-only functions the model may call; every number it reports must come
// from one of their results.

export interface ChatTool {
	name: string;
	description: string;
	/** JSON Schema for the arguments (both Claude and Ollama take this shape). */
	input: Record<string, unknown>;
	run(args: unknown): Promise<unknown>;
}

export interface ChatMessage {
	role: 'user' | 'assistant';
	content: string;
}

export interface ChatOptions {
	system: string;
	messages: ChatMessage[];
	tools?: ChatTool[];
	maxTokens?: number;
}

/** One tool call the model made, with what it returned (shown under each answer). */
export interface ToolCall {
	name: string;
	args: unknown;
	result: unknown;
	error?: string;
}

export interface ChatResult {
	text: string;
	toolCalls: ToolCall[];
	usage: { input: number; output: number };
	model: string;
}

export interface AiProvider {
	readonly id: 'claude' | 'ollama' | 'off' | 'fake';
	readonly model: string;
	chat(opts: ChatOptions): Promise<ChatResult>;
}

/** Thrown when the provider is Off (or not configured): callers hide their AI panel. */
export class AiDisabled extends Error {
	constructor(reason = 'AI assist is off') {
		super(reason);
		this.name = 'AiDisabled';
	}
}

/** Thrown when this month's token budget is used up. */
export class AiBudgetExceeded extends Error {
	constructor(used: number, budget: number) {
		super(
			`This month's AI budget is used up (${used.toLocaleString()} of ${budget.toLocaleString()} tokens)`,
		);
		this.name = 'AiBudgetExceeded';
	}
}

/** The most tool rounds in one answer, so a confused model cannot loop forever. */
export const MAX_TOOL_ROUNDS = 8;
