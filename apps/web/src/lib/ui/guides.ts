// Guide statuses as the Guides mockup colours them (shared by the index, the detail page and agent tabs).
export const GUIDE_STATUS: Record<string, { label: string; color: string }> = {
	wiki: { label: 'WIKI', color: '#F5C518' },
	approved: { label: 'APPROVED', color: '#5EE0A6' },
	draft: { label: 'AI DRAFT', color: '#8EC5FF' },
	yours: { label: 'YOURS', color: '#FF8A3D' },
	external: { label: 'EXTERNAL', color: '#C9C9C2' },
};
export const GUIDE_CATEGORIES = [
	['basics', 'Basics'],
	['activities', 'Activities'],
	['agents', 'Agents'],
	['teams', 'Teams'],
	['events', 'Events'],
] as const;
/** Where a guide card leads: external guides open the site; the rest open the guide page. */
export const guideHref = (base: string, g: { id: number; status: string; url: string | null }) =>
	g.status === 'external' && g.url ? g.url : `${base}/guides/${g.id}`;
