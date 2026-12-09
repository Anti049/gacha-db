// Every regular expression that classifies or reads HoYoLAB news posts lives here, so a wording change
// in the official notices is fixed in one place. Each has a test against a real past subject or body.
import type { Announcement } from '@gp/core';

/** Subject → what kind of post it is. First match wins; order matters. */
export const SUBJECT_KINDS: [RegExp, Announcement['kind']][] = [
	[/Limited-Time Channels|Exclusive Channel/i, 'banner'],
	[/Version \d+\.\d+ .*(Update Announcement|Pre-Download|Update Notice)/i, 'version'],
	[/Maintenance/i, 'maintenance'],
	[/Agent .*(Coming Soon|Profile|Revealed)|New Agent|Character Highlight|Highlight - /i, 'character'],
	[/Event Details$/i, 'event'],
];

export const classifySubject = (subject: string): Announcement['kind'] =>
	SUBJECT_KINDS.find(([re]) => re.test(subject))?.[1] ?? 'other';

/** "Version 3.4" anywhere in a subject or body. */
export const VERSION = /Version (\d+\.\d+)/i;
/** "V3.4 Limited-Time Channels" */
export const CHANNEL_POST_VERSION = /V(?:ersion\s*)?(\d+\.\d+)/i;

/** A channel block's heading line: "Burning Night Into Day" Signal Search Details */
export const CHANNEL_HEADING = /^"([^"]+)" Signal Search Details$/;
/** "…the limited S-Rank Agent Sunbringer (Genesis Flare - Armorer) is significantly boosted" */
export const FEATURED_AGENT = /limited S-Rank Agent (.+?) \(([^)]+)\)/;
/** "…the limited S-Rank W-Engine Dragonfire Mirage (Armorer) is significantly boosted" */
export const FEATURED_WEAPON = /limited S-Rank W-Engine (.+?) \(([^)]+)\)/;
/** Rate-up A ranks when the notice lists them in text: "A-Rank Agents Lucy (Fire - Defense) and …" */
export const FEATURED_A = /A-Rank (?:Agents?|W-Engines?) (.+?) (?:\(|will|are)/;

/**
 * Period line in a channel or event notice. Group 1 is the start ("After the Version 3.4 Update" or a
 * date), group 2 the end date. Dashes vary (–, -, ~).
 */
export const PERIOD =
	/(After the Version \d+\.\d+ [Uu]pdate|\d{4}\/\d{2}\/\d{2} \d{2}:\d{2}(?::\d{2})?)\s*[–\-~]\s*(\d{4}\/\d{2}\/\d{2} \d{2}:\d{2}(?::\d{2})?)\s*\((server time|UTC[+-]\d+)\)/;

/** "[Update Start Time]\n2026/12/02 06:00 (UTC+8)" */
export const UPDATE_START =
	/Update Start Time\]?\s*\n?\s*(\d{4}\/\d{2}\/\d{2} \d{2}:\d{2})\s*\((UTC[+-]\d+)\)/;

/** New characters listed in a version notice: "• S-Rank Agent Sunbringer (Genesis Flare - Armorer)" */
export const NEW_AGENT_LINE = /^[•·*-]?\s*([SA])-Rank Agent (.+?) \(([^)]+)\)\s*$/gm;

/** Reward amounts: "Polychrome ×300", "Encrypted Master Tape ×10", "Polychrome x 60" */
export const REWARD =
	/(Polychrome|Encrypted Master Tape|Master Tape|Boopon|Denny|Hamster Cage Pass)\s*[×x]\s*([\d,]+)/gi;
