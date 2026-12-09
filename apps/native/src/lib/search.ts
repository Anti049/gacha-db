// Offline search (12B.7): names first, then kit text, over the stored copy. Small enough to scan per query.
import type { Snapshot } from '@gp/core';

export interface Hit {
	kind: string;
	id: string;
	name: string;
	label: string;
	href: string;
	snippet: string | null;
}

const KIND_TAB: Record<string, string> = {
	disc: 'discs',
	bangboo: 'bangboo',
	material: 'materials',
	enemy: 'enemies',
};

export function searchCopy(s: Snapshot, query: string, limit = 40): Hit[] {
	const q = query.trim().toLowerCase();
	if (!q) return [];
	const scored: (Hit & { score: number })[] = [];
	const add = (h: Hit, name: string, text: string) => {
		const n = name.toLowerCase();
		const score =
			n === q ? 3 : n.startsWith(q) ? 2 : n.includes(q) ? 1.5 : text.toLowerCase().includes(q) ? 1 : 0;
		if (!score) return;
		const at = text.toLowerCase().indexOf(q);
		scored.push({
			...h,
			score,
			snippet: score === 1 && at >= 0 ? `…${text.slice(Math.max(0, at - 40), at + 80)}…` : h.snippet,
		});
	};
	for (const c of s.characters)
		add(
			{
				kind: 'agent',
				id: c.id,
				name: c.name,
				label: `AGENT · ${c.attribute} · ${c.role}`,
				href: `agent/${c.id}`,
				snippet: null,
			},
			`${c.name} ${c.kit?.fullName ?? ''}`,
			[c.kit?.additionalAbility, ...(c.kit?.skills ?? []).map((k) => `${k.name}: ${k.text}`)]
				.filter(Boolean)
				.join('\n'),
		);
	for (const w of s.weapons)
		add(
			{
				kind: 'weapon',
				id: w.id,
				name: w.name,
				label: 'W-ENGINE',
				href: `database/weapons/${w.id}`,
				snippet: null,
			},
			w.name,
			[w.effectName, w.effect].filter(Boolean).join(' '),
		);
	for (const [kind, items] of Object.entries(s.catalog))
		for (const it of items ?? [])
			add(
				{
					kind,
					id: it.id,
					name: it.name,
					label: kind.toUpperCase(),
					href: `database/${KIND_TAB[kind] ?? kind}/${it.id}`,
					snippet: null,
				},
				it.name,
				JSON.stringify(it.data ?? {}),
			);
	return scored
		.sort((a, b) => b.score - a.score || a.name.localeCompare(b.name))
		.slice(0, limit)
		.map(({ score: _s, ...h }) => h);
}
