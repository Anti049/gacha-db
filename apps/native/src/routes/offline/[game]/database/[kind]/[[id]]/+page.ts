// Offline Database: W-Engines, Drive Discs, Bangboo, materials and enemies from the stored copy. The wiki
// tabs (story, lore…) are not part of the copy and say so.
import { type DatabaseKind, databaseView } from '@gp/ui/data';
import type { PageLoad } from './$types';

const KINDS: DatabaseKind[] = ['weapons', 'discs', 'bangboo', 'materials', 'enemies'];

export const load: PageLoad = async ({ parent, params }) => {
	const { reader } = await parent();
	const kind = params.kind as DatabaseKind;
	return {
		v: KINDS.includes(kind) ? await databaseView(reader, kind, params.id ?? null) : null,
		kind: params.kind,
	};
};
