// "Ask your roster" (Phase 9.6): the model answers only from tool results and names the tool behind each
// number. The UI shows which tools were called under the answer.
import type { AiProvider, ChatMessage, ChatResult, ChatTool } from './types';

export const ASK_SYSTEM = `You help a Zenless Zone Zero player plan teams and pulls, using only the tools you are given.
- Every number you state (scores, chances, pulls, gains) must come from a tool result in this conversation. After each number, name the tool in brackets, e.g. "score 142 [best_teams]".
- If the tools cannot answer, say "I can't tell from the data" and what is missing. Never estimate or recall numbers from memory.
- Chances are given as 0–1 by the tools; write them as percentages.
- For game knowledge (kits, lore, modes, story, guides, news), use search_knowledge and say where each fact came from (its title), instead of recalling it.
- When compare_investments marks an option as an estimate, say it is an estimate.
- Be brief: a short answer, then at most a few bullet points. Use the agents' names, not ids.`;

/** Keeps the conversation short: the last few turns are enough context and keep token use predictable. */
const MAX_HISTORY = 8;

export async function askRoster(
	provider: AiProvider,
	tools: ChatTool[],
	question: string,
	history: ChatMessage[] = [],
): Promise<ChatResult> {
	const q = question.trim().slice(0, 2000);
	if (!q) throw new Error('Ask a question');
	return provider.chat({
		system: ASK_SYSTEM,
		messages: [...history.slice(-MAX_HISTORY), { role: 'user', content: q }],
		tools,
		maxTokens: 1200,
	});
}
