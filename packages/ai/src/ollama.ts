// A local model through Ollama's /api/chat (non-streaming) with the same tool loop. Needs a tool-capable
// model (e.g. qwen3, llama3.1). Arguments arrive as an object; results go back as role "tool" messages.
import { runTool } from './claude';
import { type AiProvider, type ChatOptions, type ChatResult, MAX_TOOL_ROUNDS, type ToolCall } from './types';

interface OllamaMessage {
	role: 'system' | 'user' | 'assistant' | 'tool';
	content: string;
	tool_calls?: { function: { name: string; arguments: unknown } }[];
	tool_name?: string;
}
interface OllamaReply {
	message: OllamaMessage;
	done_reason?: string; // "length" when num_predict ran out
	prompt_eval_count?: number;
	eval_count?: number;
}

export class OllamaProvider implements AiProvider {
	readonly id = 'ollama' as const;
	constructor(
		readonly model: string,
		private url: string,
		private fetcher: typeof fetch = fetch,
	) {}

	async chat(o: ChatOptions): Promise<ChatResult> {
		const tools = o.tools ?? [];
		const messages: OllamaMessage[] = [{ role: 'system', content: o.system }, ...o.messages];
		const calls: ToolCall[] = [];
		const usage = { input: 0, output: 0 };
		for (let round = 0; ; round++) {
			const res = await this.fetcher(`${this.url.replace(/\/$/, '')}/api/chat`, {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({
					model: this.model,
					messages,
					stream: false,
					options: { num_predict: o.maxTokens ?? 1024 },
					...(tools.length
						? {
								tools: tools.map((t) => ({
									type: 'function',
									function: { name: t.name, description: t.description, parameters: t.input },
								})),
							}
						: {}),
				}),
				signal: AbortSignal.timeout(180_000),
			});
			if (!res.ok) throw new Error(`Ollama ${res.status}: ${(await res.text()).slice(0, 200)}`);
			const reply = (await res.json()) as OllamaReply;
			usage.input += reply.prompt_eval_count ?? 0;
			usage.output += reply.eval_count ?? 0;
			const uses = reply.message.tool_calls ?? [];
			if (!uses.length)
				return {
					text: reply.message.content,
					toolCalls: calls,
					usage,
					model: this.model,
					cutOff: reply.done_reason === 'length',
				};
			if (round >= MAX_TOOL_ROUNDS - 1)
				return {
					text: reply.message.content || 'I stopped after too many tool calls without an answer.',
					toolCalls: calls,
					usage,
					model: this.model,
				};
			messages.push(reply.message);
			for (const u of uses) {
				// Some models send the arguments as a JSON string.
				const args =
					typeof u.function.arguments === 'string' ? safeJson(u.function.arguments) : u.function.arguments;
				const call = await runTool(tools, u.function.name, args);
				calls.push(call);
				messages.push({
					role: 'tool',
					tool_name: u.function.name,
					content: JSON.stringify(call.error ? { error: call.error } : call.result),
				});
			}
		}
	}
}

function safeJson(s: string): unknown {
	try {
		return JSON.parse(s);
	} catch {
		return {};
	}
}
