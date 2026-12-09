// Zenless Zone Zero adapter. Rates are the published ones: 0.6% S-rank Agent, soft pity from pull 74,
// hard pity 90, 50/50; W-Engine 1%, soft pity from 64, hard 80, 75/25.
// The W-Engine soft-pity step is an estimate; Phase 5's gacha-log calibration refines it from real pulls.
import type { GameAdapter } from '@gp/core';
import { enneadCodes, hoyoCodes } from './codes';
import { enkaAvatars, enkaWeapons } from './enka';
import { hoyowikiAgents, hoyowikiCatalog, hoyowikiWeapons } from './hoyowiki';
import { newsAnnouncements, newsBanners, newsEvents, newsVersions } from './news';
import { ocrEventRewards } from './ocr';
import { zzzBuildBuilds, zzzBuildEvents, zzzBuildTeams, zzzBuildTiers } from './zzzbuild';

export const zzz: GameAdapter = {
	game: 'zzz',
	labels: {
		character: 'Agent',
		weapon: 'W-Engine',
		rank: 'Mindscape',
		currency: 'Polychrome',
		ticket: 'Encrypted Master Tape',
	},
	pity: {
		character: {
			baseRate: 0.006,
			softStart: 74,
			softStep: 0.06,
			hard: 90,
			featuredChance: 0.5,
			guaranteeAfterLoss: true,
		},
		weapon: {
			baseRate: 0.01,
			softStart: 64,
			softStep: 0.07,
			hard: 80,
			featuredChance: 0.75,
			guaranteeAfterLoss: true,
		},
	},
	// Lists run in this order; later sources can read what earlier ones wrote (HoYoWiki matches Enka ids).
	sources: {
		characters: [enkaAvatars, hoyowikiAgents],
		weapons: [enkaWeapons, hoyowikiWeapons],
		versions: [newsVersions],
		banners: [newsBanners],
		announcements: [newsAnnouncements],
		events: [newsEvents, zzzBuildEvents, ocrEventRewards],
		tiers: [zzzBuildTiers],
		usage: [zzzBuildTeams],
		builds: [zzzBuildBuilds],
		codes: [hoyoCodes, enneadCodes],
		catalog: [hoyowikiCatalog],
	},
	precedence: {
		name: ['hoyowiki', 'enka-store', 'hoyolab-news', 'zzz-build'],
		faction: ['hoyowiki'],
		kit: ['hoyowiki'],
		iconUrl: ['enka-store', 'hoyowiki'],
		role: ['enka-store', 'hoyowiki'],
		// The in-game calendar (Phase 4, read with a signed-in account) is the most exact for times and A ranks.
		startAt: ['hoyolab-calendar', 'hoyolab-news', 'zzz-build'],
		endAt: ['hoyolab-calendar', 'hoyolab-news', 'zzz-build'],
		featuredA: ['hoyolab-calendar', 'hoyolab-news'],
		premiumCurrency: ['hoyolab-news', 'ocr', 'zzz-build', 'estimate'],
		rewards: ['hoyo-codes', 'ennead'],
	},
};

export * from './codes';
export * from './enka';
export * from './fandom';
export * from './hoyowiki';
export * from './news';
export * from './ocr';
export * from './patterns';
export * from './text';
export * from './wikitext';
export * from './youtube';
export * from './zzzbuild';
