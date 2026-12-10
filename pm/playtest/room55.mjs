// v55 counters on the real Room (no browser). APP=<app dir> N=400 node pm/playtest/room55.mjs → JSON
//  reforge: «Легендарная перековка» (#380) — weapon at levels 1..max-1 (+2, capped), duo, artifact; rerolls; the result
//           message; Кузня card text; caravan (the game's own claimCaravan) and outposts (the game's own path)
//  hats:    #381 — one run's counters (hatRunStats through the real finish → `over`): solo night Lord, trio night/lunch
//           flawless, a fall, a catch-up hero; mid-run openings (hatTick inside step): hood by kills, halo by revives,
//           horns by Lord damage; no live opening in the Horde, daily and for a catch-up; the Lord's solo hp per mode
//  marks:   #376 — Horde: two heroes mark, the director does not and gets no `mk`; one hero — no marks
const APP = (process.env.APP || new URL('../../app/', import.meta.url).pathname).replace(/\/?$/, '/');
const { Room } = await import(APP + 'server/game.js');
const C = await import(APP + 'public/shared/content.js');
const N = +(process.env.N || 400);
const out = { app: APP, version: C.GAME_VERSION };
const sec = async (name, fn) => { try { out[name] = await fn(); } catch (e) { out[name] = { error: String(e.stack).split('\n').slice(0, 4).join(' | ') }; } };
function mk(heroes = ['knight'], mode = 'night', frac = 0.3, sent = null) {
	const r = new Room('PT55', (pid, msg) => sent?.push({ pid, msg }));
	r.setMode?.(mode);
	heroes.forEach((hero, i) => r.addPlayer(i + 1, 'Т' + i, hero));
	r.start();
	r.time = frac * r.runLength;
	return r;
}

await sec('reforge', async () => {
	const res = { card: null, weapon: {}, duo: null, passive: null, sources: {} };
	const sent = [];
	const r = mk(['knight'], 'night', 0.3, sent); const h = r.heroes.get(1);
	const max = C.weaponMaxLevel('whip');
	for (let lvl = 1; lvl < max; lvl++) {
		const tally = { n: 0, to: {}, rerollsAdded: {}, msg: null };
		for (let i = 0; i < 50; i++) {
			h.weapons = new Map([['whip', { lvl, t: 0.3, oc: 0 }]]); h.passives = new Map(); r.recalcMods(h);
			const before = h.rerolls; sent.length = 0;
			const R = r.legendaryReforge(h);
			const w = h.weapons.get('whip').lvl;
			tally.n++; tally.to[w] = (tally.to[w] ?? 0) + 1; tally.rerollsAdded[h.rerolls - before] = (tally.rerollsAdded[h.rerolls - before] ?? 0) + 1;
			tally.msg ??= sent.find((s) => s.msg.t === 'reforge')?.msg.result ?? null;
		}
		res.weapon[`whip ${lvl}/${max}`] = tally;
	}
	// a duo weapon (its own max) at max-1 and lower
	const duo = Object.keys(C.DUOS)[0], dmax = C.weaponMaxLevel(duo);
	res.duo = { id: duo, max: dmax, at: {} };
	for (const lvl of [1, dmax - 1]) {
		h.weapons = new Map([[duo, { lvl, t: 0.3, parts: C.DUOS[duo].parts.map((p) => ({ id: p, lvl: 5, t: 0.3 })) }]]); h.passives = new Map(); r.recalcMods(h);
		const b = h.rerolls; r.legendaryReforge(h); res.duo.at[lvl] = { to: h.weapons.get(duo).lvl, rerolls: h.rerolls - b };
	}
	// an artifact: +1 level with a legendary step (unchanged by #380)
	h.weapons = new Map(); h.passives = new Map([['might', 2]]); r.recalcMods(h); sent.length = 0;
	{ const b = h.rerolls; r.legendaryReforge(h); res.passive = { to: h.passives.get('might'), rerolls: h.rerolls - b, result: sent.find((s) => s.msg.t === 'reforge')?.msg.result }; }
	// weapon AND artifact in the pool: how often the weapon is chosen (one entry per item)
	{ let wpn = 0; for (let i = 0; i < N; i++) { h.weapons = new Map([['whip', { lvl: 2, t: 0.3, oc: 0 }]]); h.passives = new Map([['might', 2]]); r.recalcMods(h); r.legendaryReforge(h); if (h.weapons.get('whip').lvl > 2) wpn++; } res.mixedPoolWeaponShare = +(wpn / N).toFixed(3); }
	// caravan: the game's own claimCaravan for a group of three
	try {
		const { claimCaravan } = await import(APP + 'server/caravans.js');
		const sc = []; const rc = mk(['knight', 'witch', 'herald'], 'lunch', 0.4, sc);
		const before = [...rc.heroes.values()].map((x) => { x.weapons = new Map([['whip', { lvl: 1, t: 0.3, oc: 0 }]]); x.passives = new Map(); rc.recalcMods(x); return { lvl: 1, rerolls: x.rerolls }; });
		rc.caravan = { status: 'open', expires: 1e9, killed: 0, total: 0, shots: [] };
		const ok = claimCaravan(rc);
		res.sources.caravan = { claimed: ok, heroes: [...rc.heroes.values()].map((x, i) => ({ to: x.weapons.get('whip').lvl, rerolls: x.rerolls - before[i].rerolls })), msgs: sc.filter((s) => s.msg.t === 'reforge').map((s) => ({ source: s.msg.source, bonus: s.msg.result?.bonus })) };
	} catch (e) { res.sources.caravan = { error: String(e.message) }; }
	// outposts: the same legendaryReforge(h, 'outposts') from outposts.js (net won) — called the way it does
	{ const so = []; const ro = mk(['knight'], 'lunch', 0.4, so); const x = ro.heroes.get(1); x.weapons = new Map([['whip', { lvl: 3, t: 0.3, oc: 0 }]]); x.passives = new Map(); ro.recalcMods(x); const b = x.rerolls;
		ro.legendaryReforge(x, 'outposts'); res.sources.outposts = { to: x.weapons.get('whip').lvl, rerolls: x.rerolls - b, msg: so.find((s) => s.msg.t === 'reforge')?.msg };
	}
	// the forge card text in a real offer (stand-free: forced card)
	{ const so = []; const ro = mk(['knight'], 'night', 0.3, so); const x = ro.heroes.get(1); let card = null;
		for (let i = 0; i < 4000 && !card; i++) { x.swapPending = false; x.duoDefer = {}; x.recent?.clear?.(); x.offerNo = (x.offerNo ?? 0) + 1; card = ro.makeChoices(x).find((c) => c.id === 'forge') ?? null; }
		res.card = card ? { name: card.name, desc: card.desc } : 'not seen in 4000 offers'; }
	return res;
});

await sec('hats', async () => {
	const H = await import(APP + 'server/hats-run.js');
	const S = await import(APP + 'public/shared/hats.js');
	const res = {};
	// solo Lord hp per mode (the per-run cap of «Рога Владыки») → runs needed for 1 000 000
	// the real Lord (finale reached by the room's own tick) solo / 2 / 3 / 4 per mode: maxHp and the per-run cap soloHp
	res.lord = {};
	for (const mode of ['night', 'lunch']) for (const n of [1, 2, 3, 4]) {
		const r = new Room('L' + n, () => {}); r.setMode(mode);
		for (let i = 0; i < n; i++) r.addPlayer(i + 1, 'P' + i, 'knight');
		r.start(); r.time = r.finPlan.pre - 1; r.bossIdx = r.bossAt.length - 1; r.events.next = Infinity; r.hurtPlayer = () => {}; r.grantOffer = () => {};
		for (let i = 0; i < 60 * 20 && !(r.fin?.lord && r.time >= r.fin.lord.immuneT); i++) r.tick(1 / 20);
		const L = r.fin?.lord;
		res.lord[mode + n] = L ? { maxHp: Math.round(L.maxHp), soloHp: Math.round(L.soloHp), evenShare: Math.round(L.maxHp / n), countedOfEven: +(L.soloHp / (L.maxHp / n)).toFixed(3), lordKillsFor1M: Math.ceil(1e6 / Math.min(L.soloHp, L.maxHp / n)) } : 'no lord';
	}
	// one run's counters through the real finish → `over` stats[].ach and stats[].hats
	const finishRun = (heroes, mode, { win = true, grade = 1, shares = null, fall = false, late = false, taken = null, base = {} } = {}) => {
		const sent = []; const r = mk(heroes, mode, 0.99, sent);
		for (const m of r.members.values()) m.hatBase = { ...base };
		const hs = [...r.heroes.values()];
		if (late) hs.at(-1).lateJoin = true;
		if (taken) hs.forEach((h, i) => { h.taken = taken[i] ?? 0; });
		if (fall) r.countDown(hs[0], 'brute');
		if (shares) { const L = { by: new Map(hs.map((h, i) => [h.pid, shares[i] * 1e5])), soloHp: 6e4 }; r.fin = { lord: L }; }
		r.time = r.runLength; r.finish(win, grade);
		const over = sent.find((s) => s.msg.t === 'over')?.msg;
		return { stats: over?.stats?.map((s) => ({ n: s.name, hero: s.hero, ach: s.ach && Object.fromEntries(['lordHeroes', 'lordDmg', 'cleanNight', 'packFlawless', 'kills'].map((k) => [k, s.ach[k]])), hats: s.hats ?? null })), chat: sent.filter((s) => s.msg.t === 'chat').map((s) => s.msg.m?.text) };
	};
	res.run = {
		soloNightLordSlain: finishRun(['knight'], 'night', { grade: 2, shares: [1], taken: [80] }),
		soloNightTook101: finishRun(['knight'], 'night', { grade: 1, taken: [101] }),
		soloLunchTook0: finishRun(['knight'], 'lunch', { grade: 1, taken: [0] }),
		trioNightFlawless: finishRun(['knight', 'witch', 'herald'], 'night', { grade: 1 }),
		trioLunchFlawless: finishRun(['knight', 'witch', 'herald'], 'lunch', { grade: 1 }),
		trioNightOneFall: finishRun(['knight', 'witch', 'herald'], 'night', { grade: 1, fall: true }),
		trioWithCatchup: finishRun(['knight', 'witch', 'herald'], 'night', { grade: 1, late: true }),
		quadLordShares: finishRun(['knight', 'witch', 'herald', 'smith'], 'night', { grade: 2, shares: [0.5, 0.3, 0.13, 0.07] }),
		quadLordSharesBase: finishRun(['knight', 'witch', 'herald', 'smith'], 'night', { grade: 2, shares: [0.5, 0.3, 0.13, 0.07], base: { lordHeroes: 0b11111111 - C.heroBit('smith') } }),
	};
	// mid-run: the room's own step (hatTick inside), base near the threshold
	const live = (mode, setup, { horde = false, daily = false, late = false } = {}) => {
		const sent = []; const r = mk(['knight', 'witch'], mode, 0.3, sent);
		if (daily) r.daily = { mods: {} };
		const hs = [...r.heroes.values()];
		if (late) hs[0].lateJoin = true;
		setup(r, hs);
		const dt = 1 / C.TICK_HZ; let firstAt = null;
		const st = r.step.bind(r); const t0 = r.time;
		for (let t = 0; t < 2.5; t += dt) { try { st(dt); } catch (e) { return { error: String(e.message) }; } if (firstAt === null && sent.some((s) => s.msg.t === 'hatOpen')) firstAt = +(r.time - t0).toFixed(2); }
		const opens = sent.filter((s) => s.msg.t === 'hatOpen' && s.pid === 2).map((s) => s.msg);
		return { opens: opens.map((m) => ({ to: m.name, hat: m.hat })), heroHat: hs.map((h) => h.hat ?? null), afterS: firstAt };
	};
	res.live = {
		hood: live('night', (r, hs) => { r.members.get(1).hatBase = { kills: 99_995 }; r.members.get(2).hatBase = {}; hs[0].kills = 5; }),
		hoodBelow: live('night', (r, hs) => { r.members.get(1).hatBase = { kills: 99_995 }; r.members.get(2).hatBase = {}; hs[0].kills = 4; }),
		halo: live('lunch', (r, hs) => { r.members.get(1).hatBase = { revives: 99 }; r.members.get(2).hatBase = {}; hs[0].revives = 1; }),
		haloAlreadyOwned: live('lunch', (r, hs) => { r.members.get(1).hatBase = { revives: 100 }; r.members.get(2).hatBase = {}; hs[0].revives = 1; }),
		hoodDaily: live('night', (r, hs) => { r.members.get(1).hatBase = { kills: 99_995 }; hs[0].kills = 50; }, { daily: true }),
		hoodCatchup: live('night', (r, hs) => { r.members.get(1).hatBase = { kills: 99_995 }; hs[0].kills = 50; }, { late: true }),
	};
	// the halo text in the lobby vs the old counter
	res.lines = Object.fromEntries(S.HAT_IDS.map((id) => [id, S.hatProgress(id, { revives: 37, kills: 1234, lordDmg: 214000, lordHeroes: 5, cleanNight: 660 })]));
	return res;
});

await sec('marks', async () => {
	// the Hub path of a real Horde room (create with ruleset horde, join, start): who may mark, who receives `mk`
	const { Hub } = await import(APP + 'server/game.js');
	const run = (heroes, leaveAfter = 0) => {
		const wire = [];
		const hub = new Hub((pid, msg, json) => { if (msg.t === 's') wire.push({ pid, json }); });
		for (let i = 1; i <= heroes + 1; i++) hub.addPlayer(i, 'P' + i, 'pt55-' + heroes + '-' + i);
		hub.handle(1, { t: 'create', hero: 'ranger', ruleset: 'horde' });
		const room = hub.players.get(1).room;
		for (let i = 2; i <= heroes + 1; i++) hub.handle(i, { t: 'join', code: room.code, hero: 'witch' });
		hub.handle(1, { t: 'start' });
		room.spawn = () => {}; room.time = 40;
		hub.handle(1, { t: 'mark', kind: 'gather' });
		const dirMarked = (room.snapshot().mk ?? []).some((m) => m[0] === 1);
		hub.handle(2, { t: 'mark', kind: 'help' });
		const heroMarked = (room.snapshot().mk ?? []).some((m) => m[0] === 2);
		const r = { horde: room.isHorde, director: room.directorPid, heroes: room.heroes.size, marksOn: room.marksOn(), dirMarked, heroMarked };
		if (leaveAfter) {
			for (let i = 0; i < leaveAfter; i++) hub.handle(heroes + 1 - i, { t: 'leave' });
			room.time += 40;
			hub.handle(2, { t: 'mark', kind: 'here' });
			r.afterLeave = { heroes: room.heroes.size, state: room.state, marksOn: room.marksOn(), mk: (room.snapshot().mk ?? []).map((m) => m.slice(0, 2)) };
		}
		wire.length = 0; room.needKey.add(1); room.needKey.add(2);
		room.step(1 / C.TICK_HZ); room.step(1 / C.TICK_HZ); room.step(1 / C.TICK_HZ);
		r.mkFrames = {}; for (const w of wire) { r.mkFrames[w.pid] ??= [0, 0]; r.mkFrames[w.pid][0]++; if (w.json.includes('"mk"')) r.mkFrames[w.pid][1]++; }
		return r;
	};
	// a hat does not open mid-run in the Horde: hero 2 is 5 kills short of «Капюшон жнеца» and makes them
	const hordeHat = (() => {
		const wire = [];
		const hub = new Hub((pid, msg) => wire.push({ pid, msg }));
		for (let i = 1; i <= 3; i++) hub.addPlayer(i, 'P' + i, 'pt55h-' + i);
		hub.handle(1, { t: 'create', hero: 'ranger', ruleset: 'horde' });
		const room = hub.players.get(1).room;
		for (let i = 2; i <= 3; i++) hub.handle(i, { t: 'join', code: room.code, hero: 'witch', hat: null, hatBase: { kills: 99_995 } }); // server.js hatMsg turns a guest's ach into hatBase
		hub.handle(1, { t: 'start' });
		room.spawn = () => {};
		const h = room.heroes.get(2); h.kills += 5;
		for (let i = 0; i < 60; i++) room.step(1 / C.TICK_HZ);
		return { horde: room.isHorde, base: room.members.get(2).hatBase ?? null, kills: h.kills, hatOpen: wire.filter((w) => w.msg.t === 'hatOpen').length, heroHat: h.hat ?? null };
	})();
	return { heroes1: run(1), heroes2: run(2), heroes3: run(3), heroes3leave2: run(3, 2), hordeHat };
});

console.log(JSON.stringify(out, null, 1));
