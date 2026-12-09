// Knowledge-hub data for the agent page's extra tabs (Phase 9C). The host app reads it from its database
// (the web server) or its offline copy (the Tauri apps) and passes it in; @gp/ui only renders it.

export interface HubGuide {
	id: number;
	title: string;
	status: string; // draft | approved | yours | external | wiki
	body: string | null;
	url: string | null;
	model: string | null;
	subjects: string[];
}

export interface AgentHub {
	/** "How to play" guides about this agent: an approved/written one first, then the AI draft, then external. */
	howto: HubGuide[];
	/** A rotation guide for the agent's best team, when one exists. */
	rotation: HubGuide | null;
	lore: {
		title: string;
		url: string;
		summary: string | null;
		sections: { heading: string; text: string }[];
		facts: Record<string, string>;
	} | null;
	voice: { group: string; title: string; text: string }[];
	voiceUrl: string | null;
	outfits: {
		name: string;
		kind: string | null;
		description: string | null;
		obtain: string | null;
		url: string;
	}[];
	official: {
		title: string;
		url: string;
		publishedAt: string | null;
		thumb: string | null;
		channel: string | null;
	}[];
	videos: {
		title: string;
		url: string;
		publishedAt: string | null;
		thumb: string | null;
		channel: string | null;
	}[];
	story: { title: string; kind: string; chapter: string | null; summary: string | null; url: string }[];
	reviews: { source: string; title: string; url: string }[];
	/** The wiki's page for this agent, for the CC BY-SA credit lines. */
	wikiTitle: string | null;
}
