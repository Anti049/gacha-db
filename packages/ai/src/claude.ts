// Claude through the Messages API with tools: loop while the reply stops for tool_use, run each tool and
// send back tool_result blocks, at most MAX_TOOL_ROUNDS rounds.
import Anthropic from '@anthropic-ai/sdk';
import { type AiProvider, type ChatOptions, type ChatResult, MAX_TOOL_ROUNDS, type ToolCall } from './types';

/** The part of the SDK client we use, so tests can pass a recorded fake. */
export interface MessagesClient {
	messages: { create(body: Anthropic.MessageCreateParamsNonStreaming): Promise<Anthropic.Message> };
}

export class ClaudeProvider implements AiProvider {
	readonly id = 'claude' as const;
	private client: MessagesClient;
	constructor(
		readonly model: string,
		opts: { apiKey?: string | undefined; client?: MessagesClient } = {},
	) {
		this.client = opts.client ?? new Anthropic({ apiKey: opts.apiKey });
	}

	async chat(o: ChatOptions): Promise<ChatResult> {
		const tools = o.tools ?? [];
		const messages: Anthropic.MessageParam[] = o.messages.map((m) => ({ role: m.role, content: m.content }));
		const calls: ToolCall[] = [];
		const usage = { input: 0, output: 0 };
		for (let round = 0; ; round++) {
			const res = await this.client.messages.create({
				model: this.model,
				max_tokens: o.maxTokens ?? 1024,
				system: o.system,
				messages,
				...(tools.length
					? {
							tools: tools.map((t) => ({
								name: t.name,
								description: t.description,
								input_schema: t.input as Anthropic.Tool.InputSchema,
							})),
						}
					: {}),
			});
			usage.input += res.usage.input_tokens;
			usage.output += res.usage.output_tokens;
			const text = res.content
				.filter((b): b is Anthropic.TextBlock => b.type === 'text')
				.map((b) => b.text)
				.join('');
			const uses = res.content.filter((b): b is Anthropic.ToolUseBlock => b.type === 'tool_use');
			if (res.stop_reason !== 'tool_use' || !uses.length)
				return { text, toolCalls: calls, usage, model: this.model, cutOff: res.stop_reason === 'max_tokens' };
			if (round >= MAX_TOOL_ROUNDS - 1)
				return {
					text: text || 'I stopped after too many tool calls without an answer.',
					toolCalls: calls,
					usage,
					model: this.model,
				};
			// Echo the assistant turn, then answer every tool_use in one user turn.
			messages.push({ role: 'assistant', content: res.content as Anthropic.ContentBlockParam[] });
			const results: Anthropic.ToolResultBlockParam[] = [];
			for (const u of uses) {
				const call = await runTool(tools, u.name, u.input);
				calls.push(call);
				results.push({
					type: 'tool_result',
					tool_use_id: u.id,
					content: JSON.stringify(call.error ? { error: call.error } : call.result),
					...(call.error ? { is_error: true } : {}),
				});
			}
			messages.push({ role: 'user', content: results });
		}
	}
}

/** Runs one tool by name; an unknown tool or a throw becomes an error result the model can read. */
export async function runTool(
	tools: ChatOptions['tools'] = [],
	name: string,
	args: unknown,
): Promise<ToolCall> {
	const tool = tools.find((t) => t.name === name);
	if (!tool) return { name, args, result: null, error: `No tool named ${name}` };
	try {
		return { name, args, result: await tool.run(args ?? {}) };
	} catch (e) {
		return { name, args, result: null, error: e instanceof Error ? e.message : String(e) };
	}
}
