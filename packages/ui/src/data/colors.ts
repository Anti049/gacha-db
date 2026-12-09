// Attribute colours from the ZZZ mockups (the Agents page's map), shared by tiles, cards and filters.
export const ATTRIBUTE_COLOR: Record<string, string> = {
	Physical: '#F2C94C',
	Fire: '#FF8A3D',
	Ice: '#8FDCF2',
	Electric: '#4FA3FF',
	Ether: '#E37CF7',
	Wind: '#5EE0A6',
	Lumiflux: '#FFF3B0',
	'Auric Ink': '#D9B44A',
	'Genesis Flare': '#FF8A3D',
	'Honed Edge': '#E8B84A',
	Frost: '#8FDCF2',
};
/** The colour for an agent: its attribute variant first (Frost, Auric Ink…), then its attribute. */
export const attributeColor = (variant: string | null | undefined, attribute?: string | null) =>
	ATTRIBUTE_COLOR[variant ?? ''] ?? ATTRIBUTE_COLOR[attribute ?? ''] ?? '#C9C9C2';

/** Two-letter monogram for an agent without a portrait: initials of a two-word name, else its first letters. */
export const monogram = (name: string) => {
	const w = name
		.replace(/[^\p{L}\s]/gu, '')
		.split(/\s+/)
		.filter(Boolean);
	return (w.length > 1 ? `${w[0]?.[0] ?? ''}${w[1]?.[0] ?? ''}` : name.slice(0, 2)).toUpperCase();
};
