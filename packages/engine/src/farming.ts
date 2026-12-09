// Farming planner: what is still missing for your goals, grouped by the activity that drops it, with the
// Battery it costs and how many days of Battery that is.

export interface MaterialInfo {
	name: string;
	activity: string; // where it drops ("Notorious Hunt", "Combat Simulation: Ether")
	batteryPerRun: number;
	dropsPerRun: number; // average; 'estimate' unless a source states it
}

export interface FarmingPlan {
	activities: { activity: string; runs: number; battery: number; items: { name: string; need: number }[] }[];
	/** Materials with no known drop source (event shops, Denny): listed, not planned. */
	unplanned: { name: string; need: number }[];
	totalBattery: number;
	days: number;
}

/** Battery regenerates 1 per 6 minutes: 240 a day. */
export const BATTERY_PER_DAY = 240;

export function farmingPlan(
	goals: { name: string; count: number }[][],
	inventory: Map<string, number>,
	materials: Map<string, MaterialInfo>,
	batteryPerDay = BATTERY_PER_DAY,
): FarmingPlan {
	// Sum every goal's costs, then subtract what you have.
	const need = new Map<string, number>();
	for (const g of goals) for (const m of g) need.set(m.name, (need.get(m.name) ?? 0) + m.count);
	const byActivity = new Map<
		string,
		{ activity: string; runs: number; battery: number; items: { name: string; need: number }[] }
	>();
	const unplanned: { name: string; need: number }[] = [];
	for (const [name, total] of need) {
		const missing = total - (inventory.get(name) ?? 0);
		if (missing <= 0) continue;
		const info = materials.get(name);
		if (!info || info.dropsPerRun <= 0) {
			unplanned.push({ name, need: missing });
			continue;
		}
		const a = byActivity.get(info.activity) ?? { activity: info.activity, runs: 0, battery: 0, items: [] };
		// Items from one activity drop together, so the activity needs the most runs any one item needs.
		const runs = Math.ceil(missing / info.dropsPerRun);
		a.runs = Math.max(a.runs, runs);
		a.battery = a.runs * info.batteryPerRun;
		a.items.push({ name, need: missing });
		byActivity.set(info.activity, a);
	}
	const activities = [...byActivity.values()].sort((a, b) => b.battery - a.battery);
	const totalBattery = activities.reduce((s, a) => s + a.battery, 0);
	return { activities, unplanned, totalBattery, days: Math.ceil(totalBattery / batteryPerDay) };
}
