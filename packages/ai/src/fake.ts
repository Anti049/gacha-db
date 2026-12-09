// A scripted provider for tests: replays recorded replies in order, so parsing and tool loops are tested
// without live calls. Each step is either a final text or a list of tool calls to make first.
import { runTool } from './claude';
import type { AiProvider, ChatOptions, ChatResult, ToolCall } from './types';

// cutOff: pretend the reply hit maxTokens.
export type FakeStep = { text: string; cutOff?: boolean } | { tools: { name: string; args: unknown }[] };

export class FakeProvider implements AiProvider {
	readonly id = 'fake' as const;
	readonly seen: ChatOptions[] = [];
	constructor(
		private steps: FakeStep[],
		readonly model = 'fake-model',
	) {}
	async chat(o: ChatOptions): Promise<ChatResult> {
		this.seen.push(o);
		const calls: ToolCall[] = [];
		for (;;) {
			const step = this.steps.shift();
			if (!step) throw new Error('FakeProvider ran out of recorded replies');
			if ('text' in step)
				return {
					text: step.text,
					toolCalls: calls,
					usage: { input: 100, output: 50 },
					model: this.model,
					...(step.cutOff ? { cutOff: true } : {}),
				};
			for (const c of step.tools) calls.push(await runTool(o.tools, c.name, c.args));
		}
	}
}
