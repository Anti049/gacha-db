<!--
  Agent page, as the mockup (ZZZ-Pyrois.dc.html): breadcrumb, a large cut-corner portrait beside the name,
  attribute / specialty / rank / faction / tier chips, your account stats (owned, W-Engine, skills, build
  score) and the wanted / planned buttons; then tabs kept in the URL (?tab=), each one a mockup section.
  The How to play, Lore, Voice lines, Outfits, Media & videos, Story and Review tabs (Phase 9C) show when
  the host app passes `hub`.
-->
<script lang="ts">
	import type { Action } from 'svelte/action';
	import Tile from '../components/Tile.svelte';
	import { attributeColor, monogram as mono } from '../data/colors';
	import type { AgentHub } from '../data/hub';
	import type { agentView } from '../data/views';

	type View = NonNullable<Awaited<ReturnType<typeof agentView>>>;
	let {
		v,
		base,
		tab = 'summary',
		hub = null,
		isAdmin = false,
		enhance = () => {},
	}: { v: View; base: string; tab?: string; hub?: AgentHub | null; isAdmin?: boolean; enhance?: Action<HTMLFormElement> } = $props();

	const TABS = [
		['summary', 'Summary'],
		['ascension', 'Ascension'],
		['skills', 'Skills'],
		['mindscapes', 'Mindscapes'],
		['build', 'Your build'],
		['howto', 'How to play'],
		['tiers', 'Activity tiers'],
		// Phase 9C: the knowledge hub (shown when the host app passes `hub`).
		['lore', 'Lore'],
		['voice', 'Voice lines'],
		['outfits', 'Outfits'],
		['media', 'Media & videos'],
		['story', 'Story'],
		['review', 'Review'],
	] as const;
	const HUB_TABS = new Set(['howto', 'lore', 'voice', 'outfits', 'media', 'story', 'review']);
	const tabs = $derived(TABS.filter(([id]) => hub || !HUB_TABS.has(id)));
	const current = $derived(tabs.some(([id]) => id === tab) ? tab : 'summary');
	/** "From the ZZZ wiki · <page> · CC BY-SA" under wiki-sourced blocks. */
	const credit = (page: string) => `From the ZZZ wiki · ${page} · CC BY-SA`;
	const day = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : '');
	const howto = $derived(hub?.howto.find((g) => g.status !== 'external') ?? null);
	const external = $derived(hub?.howto.filter((g) => g.status === 'external') ?? []);
	const loreMain = $derived(hub?.lore?.sections.filter((x) => !/trivia|etymology|shared va/i.test(x.heading)) ?? []);
	const loreTrivia = $derived(hub?.lore?.sections.filter((x) => /trivia|etymology|shared va/i.test(x.heading)) ?? []);
	const voiceGroups = $derived([...new Set(hub?.voice.map((l) => l.group) ?? [])]);
	const SOURCE: Record<string, string> = { prydwen: 'Opens on prydwen.gg', 'zzz-build': 'Opens on zzz-build.com', youtube: 'Video review on YouTube' };

	const c = $derived(v.character);
	const kit = $derived(c.kit ?? {});
	const color = $derived(attributeColor(c.attributeVariant, c.attribute));
	const groups = $derived([...new Set((kit.skills ?? []).map((s) => s.group))]);
	type Disc = { slot: number; setName: string | null; main: { name: string; value: string }[]; subs: { name: string; value: string }[] };
	const gear = $derived((v.owned?.gear ?? null) as { discs?: Disc[]; skills?: { type: string | number; level: number }[] } | null);
	/** The W-Engine list, best first: the guide's order, with the signature first when the guide leaves it out. */
	const engines = $derived.by(() => {
		const names = [...(v.build?.weapons ?? [])];
		if (v.signature && !names.includes(v.signature.name)) names.unshift(v.signature.name);
		return names.slice(0, 5).map((name) => ({
			name,
			info: v.weaponByName[name] ?? null,
			signature: v.signature?.name === name,
			mine: v.myWeapon?.name === name,
		}));
	});
	const skillLine = $derived(gear?.skills?.length ? gear.skills.map((s) => s.level).join(' / ') : null);
	const modeName = (m: string) => (m === 'shiyu' ? 'Shiyu Defense' : m === 'deadly-assault' || m === 'assault' ? 'Deadly Assault' : m);
	/** Best usage per endgame mode, for the Activity tiers tab. */
	const byMode = $derived.by(() => {
		const best = new Map<string, (typeof v.usedIn)[number]>();
		for (const u of v.usedIn) if (!best.has(u.mode) || (best.get(u.mode)?.appearance ?? 0) < u.appearance) best.set(u.mode, u);
		return [...best.values()];
	});
	const teamsWithAgent = $derived(v.teams.filter((t) => !t.projected).length);
</script>

<nav class="crumb zz-monob" aria-label="Breadcrumb"><a class="zz-lime" href="{base}/roster">AGENTS</a> <span aria-hidden="true">/</span> <span>{c.name.toUpperCase()}</span></nav>

<header class="hero">
	<div class="portrait" style="background: linear-gradient(180deg, #262626 20%, {color}99 160%); border-bottom: 4px solid {color}">
		{#if c.iconUrl}<img src={c.iconUrl} alt={c.name} />{:else}<span aria-hidden="true">{mono(c.name)}</span>{/if}
	</div>
	<div class="who">
		<h1 class="name">{c.name}</h1>
		<div class="chips">
			<span class="ac"><span class="dot" style="background: {color}"></span>{c.attributeVariant ?? c.attribute}</span>
			<span class="ac b">{c.role}</span>
			<span class="rank" style="background: {c.rarity === 'S' ? '#F5C518' : '#B57BFF'}">{c.rarity}</span>
			{#if c.faction}<span class="ac dim">{c.faction}</span>{/if}
			{#if v.tier}<span class="ac tier">TIER {v.tier}</span>{/if}
			{#if !c.released}<span class="ac" style="color: #8ec5ff">Upcoming{kit.version ? ` · ${kit.version}` : ''}</span>{/if}
		</div>
		<div class="facts">
			<div class="fact"><span>OWNED</span><b>{v.owned ? `Mindscape ${v.owned.rank} · Lv ${v.owned.level}` : 'Not owned'}</b></div>
			{#if v.owned}<div class="fact"><span>W-ENGINE</span><b>{v.myWeapon ? `${v.myWeapon.name} R${v.owned.weaponRank ?? 1}` : 'None'}</b></div>{/if}
			{#if skillLine}<div class="fact"><span>SKILLS</span><b>{skillLine}</b></div>{/if}
			{#if v.buildScore}<div class="fact"><span>BUILD SCORE</span><b>{v.buildScore.total} / 100</b></div>{/if}
		</div>
		<form method="POST" action="{base}/roster?/wish" use:enhance class="acts">
			<input type="hidden" name="id" value={c.id} />
			<button class="zz-btn" class:on={v.wish?.wanted} name="field" value="wanted" aria-pressed={v.wish?.wanted ?? false}>★ {v.wish?.wanted ? `Wanted${v.owned ? `: Mindscape ${v.owned.rank + 1}` : ''}` : v.owned ? `Mark Mindscape ${v.owned.rank + 1} as wanted` : 'Mark as wanted'}</button>
			<button class="zz-btn" class:on={v.wish?.planned} name="field" value="planned" aria-pressed={v.wish?.planned ?? false}>{v.wish?.planned ? 'Planned ✓' : 'Plan to pull'}</button>
			<!-- Same form, other action: adds a level-60 goal for this agent on Goals & Farming. -->
			<button class="zz-btn" formaction="{base}/goals?/add">Add a goal</button>
			<!-- Phase 9D: open this agent on Compare agents (a plain link inside the action row). -->
			<a class="zz-btn" href="{base}/compare?ids={c.id}">Compare</a>
		</form>
	</div>
</header>

<nav class="tabs" aria-label="Agent sections">
	{#each tabs as [id, label] (id)}<a href="?tab={id}" class="zz-btn" class:on={current === id} aria-current={current === id ? 'page' : undefined}>{label}</a>{/each}
</nav>

{#if current === 'summary'}
	<div class="zz-cols two">
		<div class="col main">
			<section class="zz-card" aria-labelledby="we">
				<div class="zz-between hd"><h2 id="we" class="zz-h2s">W-Engines</h2><span class="zz-monos">RANKED BY THE BUILD GUIDE · {v.build?.provenance.source.toUpperCase() ?? 'WIKI'}</span></div>
				{#each engines as e, i (e.name)}
					<div class="line">
						<span class="num">#{i + 1}</span>
						<span class="wbox">{#if e.info?.iconUrl}<img src={e.info.iconUrl} alt="" />{:else}W{/if}</span>
						<div class="grow">
							<div>{#if e.info}<a class="nm" href="{base}/database/weapons/{e.info.id}">{e.name}</a>{:else}<span class="nm">{e.name}</span>{/if}{#if e.signature}<span class="zz-tag solid" style="margin-left: 6px">SIGNATURE</span>{/if}</div>
							<span class="zz-monos" style="color: {e.mine ? '#5ee0a6' : '#a3a39c'}">{e.mine ? `YOU USE IT · R${v.owned?.weaponRank ?? 1}` : e.info ? `${e.info.rarity}-RANK` : ''}</span>
						</div>
					</div>
				{:else}<p class="zz-sub">No build guide data yet.</p>{/each}
			</section>

			<section class="zz-card" aria-labelledby="dd">
				<div class="zz-between hd"><h2 id="dd" class="zz-h2s">Drive Discs</h2><span class="zz-monos">4-PIECE + 2-PIECE</span></div>
				{#if v.build?.discSets.four}
					{#each v.build.discSets.two?.length ? v.build.discSets.two : [null] as two (two)}
						<div class="line"><span class="grow">{v.build.discSets.four} ×4{two ? ` + ${two} ×2` : ''}</span></div>
					{/each}
				{:else}<p class="zz-sub">No disc sets in the guide yet.</p>{/if}
				{#if v.build?.mainStats}
					<div class="boxes">{#each Object.entries(v.build.mainStats) as [slot, stats] (slot)}<div class="box"><span>DISC {slot}</span><b>{stats.join(' / ')}</b></div>{/each}</div>
				{/if}
				{#if v.build?.subPriority?.length}<p class="subs"><span class="zz-monos">SUB-STATS</span> {v.build.subPriority.join(' > ')}</p>{/if}
			</section>

			<section class="zz-card" aria-labelledby="tm">
				<div class="zz-between hd"><h2 id="tm" class="zz-h2s">Teams</h2><span class="zz-monos">{v.usedIn.length ? 'FROM ENDGAME USAGE' : 'FROM YOUR ROSTER'}</span></div>
				{#each v.usedIn.slice(0, 3) as u (u.stage + u.members.join())}
					<a class="line team" href="{base}/team?ids={u.members.join(',')}">
						{#each u.members as id (id)}<span class="mem"><Tile name={v.names[id] ?? id} src={v.icons[id] ?? null} size={40} /><span>{v.names[id] ?? id}</span></span>{/each}
						<span class="grow"></span><span class="pct">{u.appearance.toFixed(1)}%</span>
					</a>
				{:else}
					{#each v.teams.slice(0, 3) as t (t.ids.join())}
						<a class="line team" href="{base}/team?ids={t.ids.join(',')}">
							{#each t.ids as id (id)}<span class="mem"><Tile name={v.names[id] ?? id} src={v.icons[id] ?? null} size={40} /><span>{v.names[id] ?? id}</span></span>{/each}
							<span class="grow"></span>{#if t.projected}<span class="zz-tag solid">PROJECTED</span>{/if}<span class="pct">{t.total}</span>
						</a>
					{:else}<p class="zz-sub">No teams yet{v.owned ? '' : ': mark this agent planned to see projected teams'}.</p>{/each}
				{/each}
				<a class="zz-monob zz-lime more" href="{base}/team?ids={c.id}">OPEN IN TEAM BUILDER →</a>
			</section>
		</div>

		<div class="col side">
			<section class="zz-card" aria-labelledby="role">
				<h2 id="role" class="zz-h2s">Role</h2>
				<div class="zz-row" style="gap: 6px; margin: 10px 0 8px"><span class="zz-tag solid">{c.role.toUpperCase()}</span>{#if c.attributeVariant}<span class="zz-tag" style="background: #8ec5ff; color: #0a0a0a">{c.attributeVariant.toUpperCase()}</span>{/if}</div>
				{#if v.build?.skillPriority?.length}<p class="zz-sub" style="margin: 0">Skill priority: {v.build.skillPriority.join(' > ')}</p>{:else}<p class="zz-sub" style="margin: 0">{c.faction ?? ''}{kit.version ? ` · since ${kit.version}` : ''}</p>{/if}
			</section>
			<section class="zz-card" aria-labelledby="aa">
				<div class="zz-between hd"><h2 id="aa" class="zz-h2s">Additional Ability</h2><span class="zz-monos">FROM HOYOWIKI</span></div>
				<p class="zz-sub prose">{kit.additionalAbility ?? 'Not on the wiki yet.'}</p>
				{#if kit.additionalAbility && teamsWithAgent}<span class="zz-monob zz-lime">IN {teamsWithAgent} OF YOUR BEST TEAMS</span>{/if}
			</section>
			{#if v.buildScore}
				<section class="zz-card" aria-labelledby="bs">
					<div class="zz-between hd"><h2 id="bs" class="zz-h2s">Build score</h2><span class="zz-monos">YOUR GEAR VS THE GUIDE</span></div>
					<div class="zz-row" style="gap: 10px; align-items: baseline"><span class="big">{v.buildScore.total}</span>{#if v.buildScore.parts.find((p) => p.hint)}<span class="zz-sub">{v.buildScore.parts.find((p) => p.hint)?.hint}</span>{/if}</div>
					<a class="zz-monob more" style="color: #f1f1ec" href="?tab=build">SEE THE “YOUR BUILD” TAB</a>
				</section>
			{/if}
			{#if v.gain}
				<section class="zz-card" aria-labelledby="gn">
					<h2 id="gn" class="zz-h2s">Pull value</h2>
					<p class="zz-sub" style="margin: 8px 0 0">{v.gain.points > 0 ? `+${v.gain.points} to your endgame picks` : 'Small gain for your current picks'}{v.gain.duplicate ? ' from the next Mindscape' : ''}.</p>
				</section>
			{/if}
		</div>
	</div>
{:else if current === 'ascension'}
	<div class="zz-cols two">
		<section class="zz-card main" aria-labelledby="st">
			<div class="zz-between hd"><h2 id="st" class="zz-h2s">Stats</h2><span class="zz-monos">LEVEL 60 · SYNCED FROM HOYOWIKI</span></div>
			{#if kit.stats && Object.keys(kit.stats).length}
				<div class="boxes">{#each Object.entries(kit.stats) as [k, val] (k)}<div class="box"><span>{k.toUpperCase()}</span><b>{val}</b></div>{/each}</div>
			{:else}<p class="zz-sub">Not on the wiki yet.</p>{/if}
		</section>
		<section class="zz-card side" aria-labelledby="pm">
			<div class="zz-between hd"><h2 id="pm" class="zz-h2s">Promotion materials</h2><span class="zz-monos">FULL BUILD</span></div>
			{#each v.build?.materials ?? [] as m (m.name)}
				<div class="line"><a class="grow zz-lime" href="{base}/database/materials?q={encodeURIComponent(m.name)}">{m.name}</a><span class="zz-monob">×{m.count.toLocaleString('en-US')}</span></div>
			{:else}<p class="zz-sub">No material list yet.</p>{/each}
		</section>
	</div>
{:else if current === 'skills'}
	<div class="tiles4">
		{#each groups as g (g)}
			<section class="zz-card">
				<h2 class="zz-h3">{g}</h2>
				{#each (kit.skills ?? []).filter((s) => s.group === g) as s (s.name)}<details><summary><b>{s.name}</b></summary><p class="zz-sub prose">{s.text}</p></details>{/each}
			</section>
		{:else}<p class="zz-sub">Skills are not on the wiki yet.</p>{/each}
	</div>
{:else if current === 'mindscapes'}
	<div class="tiles4">
		{#each kit.mindscapes ?? [] as m, i (m.name)}
			{@const have = (v.owned?.rank ?? 0) > i}
			<section class="zz-card">
				<div class="zz-between hd"><h2 class="zz-h3">Mindscape {i + 1}</h2><span class="zz-monos" style="color: {have ? '#5ee0a6' : '#a3a39c'}">{have ? 'UNLOCKED' : 'NOT UNLOCKED'}</span></div>
				<b style="font-size: 14px">{m.name}</b>
				<p class="zz-sub prose">{m.text}</p>
				{#if v.gain?.duplicate && v.owned && i === v.owned.rank && v.gain.points > 0}<span class="zz-monob zz-lime">TEAM GAIN +{v.gain.points}</span>{/if}
			</section>
		{:else}<p class="zz-sub">Mindscapes are not on the wiki yet.</p>{/each}
	</div>
{:else if current === 'build'}
	<div class="zz-cols two">
		<section class="zz-card main" aria-labelledby="eq">
			<div class="zz-between hd"><h2 id="eq" class="zz-h2s">Equipped (from HoYoLAB)</h2><span class="zz-monos">SYNCED ON ADD</span></div>
			{#if !v.owned}
				<p class="zz-sub">You don't own {c.name}. Link HoYoLAB on Accounts &amp; imports to see your build here.</p>
			{:else}
				<p style="margin: 8px 0 12px"><b>W-Engine:</b> {v.myWeapon ? `${v.myWeapon.name} R${v.owned.weaponRank ?? 1} · Lv 60` : 'none'}{v.signature && v.myWeapon?.id !== v.signature.id ? ` — not the signature (${v.signature.name})` : ''}</p>
				<div class="discs">
					{#each gear?.discs ?? [] as d (d.slot)}
						<div class="box"><span>DISC {d.slot} · {(d.setName ?? '—').toUpperCase()}</span><b class="zz-good">{d.main.map((m) => m.name).join(', ')}</b><span class="zz-sub" style="font-size: 12px">{d.subs.map((s) => `${s.name} ${s.value}`).join(' · ')}</span></div>
					{:else}<p class="zz-sub">No disc data from HoYoLAB yet.</p>{/each}
				</div>
			{/if}
		</section>
		{#if v.buildScore}
			<section class="zz-card side" aria-labelledby="bs2">
				<div class="zz-between hd"><h2 id="bs2" class="zz-h2s">Build score {v.buildScore.total}</h2><span class="zz-monos">VS THE GUIDE</span></div>
				{#each v.buildScore.parts as p (p.label)}<div class="line"><span class="grow">{p.label}</span><span class="zz-monob" style="color: {p.pts >= p.max ? '#5ee0a6' : '#ff8a3d'}">{p.pts} / {p.max}</span></div>{/each}
				{#each v.buildScore.parts.filter((p) => p.hint) as p (p.label)}<p class="zz-sub" style="margin: 8px 0 0">{p.hint}</p>{/each}
			</section>
		{/if}
	</div>
{:else if current === 'howto' && hub}
	<div class="zz-cols two">
		<div class="col main">
			<section class="zz-card" aria-labelledby="mech">
				<div class="zz-between hd"><h2 id="mech" class="zz-h2s">Mechanics</h2>{#if howto}<span class="zz-monos">{howto.title.toUpperCase()}</span>{/if}</div>
				{#if howto}
					{#if howto.status === 'draft'}<div class="draft">AI DRAFT · NEEDS REVIEW</div>{/if}
					<p class="prose">{howto.body}</p>
					<a class="zz-monob zz-lime" href="{base}/guides/{howto.id}">OPEN THE GUIDE →</a>
				{:else}<p class="zz-sub">No guide yet. With AI assist on, a draft is written from the kit text after the next sync.</p>{/if}
			</section>
			<section class="zz-card" aria-labelledby="rot">
				<div class="zz-between hd"><h2 id="rot" class="zz-h2s">Rotation</h2>{#if hub.rotation}<span class="zz-monos">{hub.rotation.title.replace(/ rotation$/, '').toUpperCase()}</span>{/if}</div>
				{#if hub.rotation}
					{#if hub.rotation.status === 'draft'}<div class="draft">AI DRAFT · NEEDS REVIEW</div>{/if}
					<p class="prose">{hub.rotation.body}</p>
				{:else}<p class="zz-sub">No rotation for this agent's best team yet.</p>{/if}
			</section>
		</div>
		<section class="zz-card side" aria-labelledby="fg">
			<div class="zz-between hd"><h2 id="fg" class="zz-h2s">From the guide</h2><span class="zz-monos">APPROVED GUIDE OR LINK</span></div>
			{#if howto && howto.status !== 'draft'}<p class="zz-sub" style="margin: 0">An approved guide is on the left.</p>{:else}<p class="zz-sub" style="margin: 0">No approved guide yet.{howto ? ' The AI draft on the left was written from the kit text.' : ''}</p>{/if}
			{#each external as g (g.id)}<a class="zz-line" href={g.url} target="_blank" rel="noreferrer" style="color: #f1f1ec; gap: 8px"><span class="grow">{g.title}</span><span class="zz-lime">↗</span></a>{/each}
			{#if isAdmin && howto?.status === 'draft'}<a class="zz-btn wide" href="{base}/guides/{howto.id}">Review draft</a>{/if}
		</section>
	</div>
{:else if current === 'lore' && hub}
	{#if hub.lore}
		<div class="zz-cols two">
			<section class="zz-card main" aria-labelledby="prof">
				<h2 id="prof" class="zz-h2s">Profile</h2>
				<span class="zz-monos">{credit(hub.lore.title)}</span>
				{#each loreMain as sec (sec.heading)}<h3 class="zz-h3" style="margin-top: 10px">{sec.heading}</h3><p class="prose">{sec.text}</p>{/each}
				<a class="zz-monob zz-lime" href={hub.lore.url} target="_blank" rel="noreferrer">THE FULL PAGE ON THE WIKI ↗</a>
			</section>
			<section class="zz-card side" aria-labelledby="triv">
				<h2 id="triv" class="zz-h2s">Trivia &amp; etymology</h2>
				<span class="zz-monos">{credit(hub.lore.title)}</span>
				{#each loreTrivia as sec (sec.heading)}<p class="prose">{sec.text}</p>{:else}<p class="zz-sub">No trivia on the wiki yet.</p>{/each}
				{#each Object.entries(hub.lore.facts) as [k, val] (k)}<div class="box"><span>{k.toUpperCase()}</span><b>{val}</b></div>{/each}
			</section>
		</div>
	{:else}<p class="zz-sub">The wiki's lore page for {c.name} has not synced yet.</p>{/if}
{:else if current === 'voice' && hub}
	<section class="zz-card" aria-labelledby="vo">
		<h2 id="vo" class="zz-h2s">Voice lines</h2>
		<span class="zz-monos">{credit(`${hub.wikiTitle}/Voice-Overs`)}{#if hub.voiceUrl} · <a href={hub.voiceUrl} target="_blank" rel="noreferrer" style="color: inherit; text-decoration: underline">LISTEN ON THE WIKI</a>{/if}</span>
		{#if !hub.voice.length}<p class="zz-orange" style="margin: 0">The wiki has no Voice-Overs page for {c.name} yet. This tab fills in when it appears.</p>{/if}
		{#each voiceGroups as g (g)}
			<h3 class="zz-h3" style="margin-top: 10px">{g}</h3>
			{#each hub.voice.filter((l) => l.group === g) as l (l.title + l.text)}
				<div class="line vl"><div class="grow"><b class="nm">{l.title}</b><p class="prose" style="margin: 2px 0 0">{l.text}</p></div></div>
			{/each}
		{/each}
	</section>
{:else if current === 'outfits' && hub}
	<div class="outfits">
		{#each hub.outfits as o (o.name)}
			<a class="zz-card outfit" href={o.url} target="_blank" rel="noreferrer">
				<div class="oart" style="background: linear-gradient(180deg, #262626 20%, {color}99 160%)">{mono(c.name)}</div>
				<b>{o.name}</b>
				<span class="zz-monos">{o.kind === 'Default' ? (v.owned ? 'OWNED' : 'DEFAULT') : (o.obtain ?? o.kind ?? 'How to get it: on the wiki').toUpperCase()}</span>
				{#if o.description}<span class="zz-sub" style="font-size: 12px">{o.description}</span>{/if}
			</a>
		{:else}<p class="zz-sub">No outfits on the wiki for {c.name} yet.</p>{/each}
	</div>
	<span class="zz-monos">{credit(`${hub.wikiTitle} outfits`)} · PICTURES STAY ON THE WIKI</span>
{:else if current === 'media' && hub}
	<section class="zz-card" aria-labelledby="off">
		<div class="zz-between hd"><h2 id="off" class="zz-h2s">Official</h2><span class="zz-monos">THE OFFICIAL YOUTUBE CHANNEL</span></div>
		{#each hub.official as m (m.url)}<a class="line vid" href={m.url} target="_blank" rel="noreferrer"><span class="thumb">{#if m.thumb}<img src={m.thumb} alt="" loading="lazy" referrerpolicy="no-referrer" />{/if}<i>▶</i></span><span class="grow"><b class="nm">{m.title}</b><span class="zz-monos" style="display: block">{day(m.publishedAt)}</span></span></a>{:else}<p class="zz-sub">No official videos about {c.name} in the feed yet.</p>{/each}
	</section>
	<section class="zz-card" aria-labelledby="yv">
		<div class="zz-between hd"><h2 id="yv" class="zz-h2s">Videos from your channels</h2><span class="zz-monos">YOUTUBE · CHOSEN ON NEWS</span></div>
		{#each hub.videos as m (m.url)}<a class="line vid" href={m.url} target="_blank" rel="noreferrer"><span class="thumb">{#if m.thumb}<img src={m.thumb} alt="" loading="lazy" referrerpolicy="no-referrer" />{/if}<i>▶</i></span><span class="grow"><b class="nm">{m.title}</b><span class="zz-monos" style="display: block">{m.channel ?? ''} · {day(m.publishedAt)}</span></span></a>{:else}<p class="zz-sub">No videos naming {c.name} from your channels yet. <a class="zz-lime" href="{base}/news">Choose channels on News</a>.</p>{/each}
	</section>
{:else if current === 'story' && hub}
	<section class="zz-card" aria-labelledby="st2">
		<div class="zz-between hd"><h2 id="st2" class="zz-h2s">Story appearances</h2><span class="zz-monos">FROM THE WIKI'S EPISODE AND COMMISSION PAGES</span></div>
		<span class="zz-monos">{credit('episode pages')}</span>
		{#each hub.story as s2 (s2.url)}
			<a class="line" href={s2.url} target="_blank" rel="noreferrer"><span class="grow"><span style="font-size: 16px">{s2.title}</span>{#if s2.summary}<span class="zz-sub" style="display: block; font-size: 13px">{s2.summary}</span>{/if}</span><span class="zz-monos">{s2.kind.toUpperCase()}</span></a>
		{:else}<p class="zz-sub">No story pages list {c.name} yet.</p>{/each}
	</section>
{:else if current === 'review' && hub}
	<section class="zz-card" aria-labelledby="rv">
		<div class="zz-between hd"><h2 id="rv" class="zz-h2s">Reviews</h2><span class="zz-monos">LINKS ONLY</span></div>
		{#each hub.reviews as r (r.url)}
			<a class="line" href={r.url} target="_blank" rel="noreferrer"><span class="grow"><b class="nm">{r.source === 'youtube' ? r.title : r.source === 'prydwen' ? 'Prydwen review' : 'zzz-build guide'}</b><span class="zz-sub" style="display: block; font-size: 13px">{SOURCE[r.source] ?? r.url}</span></span><span class="zz-lime" style="font-size: 20px">{r.source === 'youtube' ? '▶' : '↗'}</span></a>
		{:else}<p class="zz-sub">No review links yet.</p>{/each}
		<p class="zz-sub" style="font-size: 12px; margin: 0">Review text stays on each site; the app shows links.</p>
	</section>
{:else}
	<section class="zz-card" aria-labelledby="ti">
		<div class="zz-between hd"><h2 id="ti" class="zz-h2s">Tier by activity</h2><span class="zz-monos">FROM USAGE STATS AND THE TIER LIST</span></div>
		<table class="tbl">
			<thead><tr><th>ACTIVITY</th><th>TIER</th><th>BASED ON</th></tr></thead>
			<tbody>
				<tr><td>Overall</td><td>{#if v.tier}<span class="zz-tag solid">{v.tier}</span>{:else}—{/if}</td><td class="zz-sub">The synced tier list</td></tr>
				{#each byMode as u (u.mode)}<tr><td>{modeName(u.mode)}</td><td><span class="zz-tag out zz-lime">{u.appearance.toFixed(1)}%</span></td><td class="zz-sub">Share of {u.stage} clears with {c.name}</td></tr>{/each}
				<!-- Modes without usage stats: an approved guide naming the agent for the mode counts; else no data. -->
				{#each [['Hollow Zero', 'hollow-zero'], ['Enigma of the Labyrinth', 'labyrinth']] as const as [label, modeId] (modeId)}
					{@const g = hub?.howto.find((x) => x.status === 'approved' && x.subjects.includes(modeId))}
					<tr><td>{label}</td><td>{#if g}<span class="zz-tag" style="background: #8ec5ff; color: #0a0a0a">GUIDE</span>{:else}<span class="zz-tag" style="background: #3a3a3a; color: #c9c9c2">—</span>{/if}</td><td class="zz-sub">{g ? 'Approved guide' : 'No data yet'}</td></tr>
				{/each}
			</tbody>
		</table>
	</section>
{/if}

<style>
	.crumb { letter-spacing: 0.04em; color: #a3a39c; }
	.hero { display: flex; gap: 26px; flex-wrap: wrap; align-items: flex-start; }
	/* The mockup's portrait: 260×304 with a cut top-right corner and the attribute colour along the bottom. */
	.portrait { width: 260px; height: 300px; flex: none; clip-path: polygon(0 0, 88% 0, 100% 6%, 100% 100%, 0 100%); display: flex; align-items: center; justify-content: center; font: 400 110px Anton, sans-serif; color: #f1f1ec; overflow: hidden; }
	.portrait img { width: 100%; height: 100%; object-fit: cover; object-position: top; }
	.who { display: flex; flex-direction: column; gap: 14px; min-width: 0; flex: 1; padding-top: 22px; }
	.name { margin: 0; font: 400 72px/1 Anton, sans-serif; text-transform: uppercase; color: #f1f1ec; }
	.chips { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
	.ac { min-height: 34px; box-sizing: border-box; display: inline-flex; align-items: center; gap: 6px; padding: 0 12px; border: 1px solid #2c2c2c; background: #0f0f0f; font: 600 13px Archivo, sans-serif; color: #f1f1ec; }
	.ac.b { font-weight: 700; }
	.ac.dim { color: #c9c9c2; font-weight: 500; }
	.ac.tier { background: #d4f34a; border-color: #d4f34a; color: #0a0a0a; font: 700 12px 'JetBrains Mono', monospace; }
	.dot { width: 12px; height: 12px; border-radius: 50%; }
	.rank { width: 26px; height: 34px; display: inline-flex; align-items: center; justify-content: center; font: 400 18px Anton, sans-serif; color: #0a0a0a; }
	.facts { display: flex; flex-wrap: wrap; gap: 10px; }
	.fact { border: 1px solid #2c2c2c; background: #0f0f0f; padding: 8px 12px; display: flex; flex-direction: column; gap: 2px; }
	.fact span { font: 600 10px 'JetBrains Mono', monospace; color: #a3a39c; letter-spacing: 0.04em; }
	.fact b { font: 600 14px Archivo, sans-serif; color: #f1f1ec; }
	.acts { display: flex; flex-wrap: wrap; gap: 8px; margin: 0; }
	.tabs { display: flex; flex-wrap: wrap; gap: 6px; padding-bottom: 14px; border-bottom: 1px solid #2c2c2c; }
	.two { gap: 16px; align-items: flex-start; }
	.col { display: flex; flex-direction: column; gap: 16px; min-width: 0; }
	.main { flex: 3 1 560px; min-width: 0; }
	.side { flex: 2 1 360px; min-width: 0; }
	.hd { align-items: baseline; gap: 10px; margin-bottom: 6px; }
	.line { display: flex; gap: 14px; align-items: center; padding: 14px 0; border-top: 1px solid #2c2c2c; color: #f1f1ec; text-decoration: none; }
	.grow { flex: 1; min-width: 0; }
	.num { font: 400 24px Anton, sans-serif; color: #8a8a84; width: 36px; }
	.wbox { width: 40px; height: 40px; border: 1px solid #f5c518; display: flex; align-items: center; justify-content: center; font: 700 14px Archivo, sans-serif; color: #f1f1ec; overflow: hidden; }
	.wbox img { width: 100%; height: 100%; object-fit: cover; }
	.nm { font: 700 14px Archivo, sans-serif; color: #f1f1ec !important; }
	.pct { font: 400 24px Anton, sans-serif; color: #d4f34a; }
	.big { font: 400 64px/1 Anton, sans-serif; color: #d4f34a; }
	.boxes { display: grid; grid-template-columns: repeat(auto-fill, minmax(170px, 1fr)); gap: 10px; margin-top: 12px; }
	.discs { display: grid; grid-template-columns: repeat(auto-fill, minmax(220px, 1fr)); gap: 10px; }
	.box { border: 1px solid #2c2c2c; background: #0f0f0f; padding: 10px 12px; display: flex; flex-direction: column; gap: 4px; }
	.box span:first-child { font: 600 10px 'JetBrains Mono', monospace; color: #a3a39c; }
	.box b { font: 700 14px Archivo, sans-serif; }
	.subs { margin: 12px 0 0; font-size: 13px; color: #c9c9c2; }
	.team { gap: 18px; }
	.mem { display: flex; flex-direction: column; align-items: center; gap: 4px; font-size: 12px; width: 60px; text-align: center; }
	.more { display: inline-block; margin-top: 14px; }
	.prose { white-space: pre-line; line-height: 1.5; }
	.tiles4 { display: grid; grid-template-columns: repeat(auto-fill, minmax(290px, 1fr)); gap: 16px; }
	.tiles4 .zz-card { display: flex; flex-direction: column; gap: 8px; }
	details { border-top: 1px solid #2c2c2c; padding: 8px 0; }
	summary { cursor: pointer; color: #f1f1ec; }
	.draft { background: #8ec5ff; color: #0a0a0a; font: 700 11px 'JetBrains Mono', monospace; padding: 4px 8px; }
	.vl { align-items: flex-start; }
	.outfits { display: grid; grid-template-columns: repeat(auto-fill, minmax(200px, 1fr)); gap: 14px; }
	.outfit { padding: 12px; gap: 6px; color: #f1f1ec !important; text-decoration: none; }
	.oart { height: 220px; display: flex; align-items: center; justify-content: center; font: 400 60px Anton, sans-serif; color: #f1f1ec; }
	.vid { gap: 16px; }
	.thumb { position: relative; width: 130px; height: 74px; flex: none; background: #0f0f0f; border: 1px solid #2c2c2c; display: flex; align-items: center; justify-content: center; overflow: hidden; }
	.thumb img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; opacity: 0.85; }
	.thumb i { position: relative; font-style: normal; color: #f1f1ec; font-size: 18px; }
	.tbl { width: 100%; border-collapse: collapse; margin-top: 8px; }
	.tbl th { text-align: left; font: 600 10px 'JetBrains Mono', monospace; color: #a3a39c; padding: 6px 8px 6px 0; }
	.tbl td { padding: 10px 8px 10px 0; border-top: 1px solid #2c2c2c; }
</style>
