// Compare agents (mockup ZZZ-Compare-agents): two or three agents side by side, a build card for one of them
// (HTML preview here, PNG from /compare/card/<id>) and the limited disc optimizer.
import { buildCard, compareView, discAdvice } from '#lib/server/compare.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = ({ locals, params, url }) => {
	// At most three agents; duplicates dropped, order kept.
	const ids = [...new Set((url.searchParams.get('ids') ?? '').split(',').filter(Boolean))].slice(0, 3);
	const v = compareView(locals.profileId, params.game, ids);
	// The card shows ?card=<id>, else the first compared agent you own, else the first one.
	const cardId = url.searchParams.get('card') ?? ids.find((id) => v.owned.includes(id)) ?? ids[0] ?? null;
	return {
		title: 'Compare agents',
		ids,
		...v,
		card: cardId ? buildCard(locals.profileId, params.game, cardId) : null,
		swaps: discAdvice(locals.profileId, params.game, ids),
	};
};
