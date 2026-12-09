// Component tests for the shared UI parts with logic (Phase 11.3): the score breakdown, the odds table and
// the provenance badge. They mount the real components from @gp/ui in jsdom.
import type { PityRules } from '@gp/core';
import { chanceWithin, featuredPmf } from '@gp/engine';
import OddsTable from '@gp/ui/components/OddsTable.svelte';
import ProvenanceBadge from '@gp/ui/components/ProvenanceBadge.svelte';
import ScoreBreakdown from '@gp/ui/components/ScoreBreakdown.svelte';
import { render, screen, within } from '@testing-library/svelte';
import { describe, expect, test } from 'vitest';

describe('ScoreBreakdown', () => {
	const parts = [
		{ label: 'Attack + Stun core', pts: 40, kind: 'synergy' },
		{ label: 'Meta team', pts: 12, kind: 'meta' },
		{ label: 'Clears the Disorder Kafka needs', pts: -15, kind: 'anti' },
	];
	test('lists every part with its signed points, and the parts add up', () => {
		render(ScoreBreakdown, { parts });
		const items = screen.getAllByRole('listitem');
		expect(items).toHaveLength(3);
		const pts = items.map((li) => Number(li.querySelector('.pts')?.textContent));
		expect(pts.reduce((s, x) => s + x, 0)).toBe(37);
		expect(items[0]?.textContent).toContain('+40');
		expect(items[2]?.textContent).toContain('-15');
	});
	test('marks a clash in words for screen readers, not only with an icon', () => {
		render(ScoreBreakdown, { parts });
		const clash = screen.getAllByRole('listitem')[2] as HTMLElement;
		expect(within(clash).getByText('Clash:')).toBeTruthy();
		expect(clash.classList.contains('anti')).toBe(true);
	});
});

describe('OddsTable', () => {
	const agent: PityRules = {
		baseRate: 0.006,
		softStart: 74,
		softStep: 0.06,
		hard: 90,
		featuredChance: 0.5,
		guaranteeAfterLoss: true,
	};
	const weapon: PityRules = {
		baseRate: 0.01,
		softStart: 64,
		softStep: 0.07,
		hard: 80,
		featuredChance: 0.75,
		guaranteeAfterLoss: true,
	};
	test('shows the same chances the engine computes', () => {
		const state = { pity: 30, guaranteed: false };
		render(OddsTable, { agent, weapon, agentState: state, weaponState: { pity: 0, guaranteed: false } });
		const row = screen.getByRole('row', { name: /^Agent/ });
		const cells = within(row)
			.getAllByRole('cell')
			.map((c) => c.textContent);
		const pmf = featuredPmf(agent, state);
		expect(cells).toEqual(
			[40, 60, 80, 100, 120, 140, 160, 180].map((n) => `${Math.round(chanceWithin(pmf, n) * 100)}%`),
		);
	});
	test('a guarantee at 89 pity makes the next pull certain', () => {
		render(OddsTable, {
			agent,
			weapon,
			agentState: { pity: 89, guaranteed: true },
			weaponState: { pity: 0, guaranteed: false },
		});
		const row = screen.getByRole('row', { name: /^Agent/ });
		expect(within(row).getAllByRole('cell')[0]?.textContent).toBe('100%');
	});
});

describe('ProvenanceBadge', () => {
	test.each([
		['official', 'Official'],
		['community', 'Community'],
		['ocr', 'OCR'],
		['estimate', 'Est'],
		['beta', 'Beta'],
		['user', 'Yours'],
	])('confidence %s reads %s', (confidence, label) => {
		render(ProvenanceBadge, { confidence, source: 'hoyolab-news' });
		expect(screen.getByText(label).getAttribute('title')).toBe('From hoyolab-news');
	});
	test('an admin entry reads Manual and says which kind', () => {
		render(ProvenanceBadge, { confidence: 'official', source: 'manual-override' });
		expect(screen.getByText('Manual').getAttribute('title')).toContain('overrides the sources');
	});
});
