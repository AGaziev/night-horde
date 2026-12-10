// #436: does «Ночной ловчий» bring the crowd to its owner? A kiting hero at minute T of the night with the real spawner,
// damage taken per second by enemy kind, the duo at level LVL vs. its parts (Серп 5 + Капканы 5) on the same seeds.
// APP=<app dir> PLAYERS=5 MOVE=kite|slow|stand node pm/nighthunter-pull-bench.mjs [seeds=20] [seconds=40] [T=630] [LVL=3]
// PLAYERS: the room size (the spawner scales the crowd); allies follow the measured hero 120 px apart with knives only.
// MOVE: kite — away from the crowd at full speed; slow — at 60 % speed (a player who also fights the screen); stand.
// Prints one JSON line per variant: {variant, dps, byKind, pulled, pulledNear, dealtPerSec, killsPerMin} — pulledNear: hooked plain enemies that
// touched the owner within 1.5 s after their landing.
const APP = process.env.APP ?? new URL('../app/', import.meta.url).pathname;
const { Room } = await import(APP + '/server/game.js');
const { TICK_HZ, DUOS, HEROES } = await import(APP + '/public/shared/content.js');
const [seedsS = '20', secsS = '40', TS = '630', LVLS = '3'] = process.argv.slice(2);
const SEEDS = +seedsS, SECS = +secsS, T = +TS, LVL = +LVLS;
const dt = 1 / TICK_HZ;
const PLAYERS = +(process.env.PLAYERS ?? 5), MOVE = process.env.MOVE ?? 'slow';

// Seeded Math.random: the spawner and the trap jitter use it, so both variants see the same night.
function seeded(seed) {
	let s = seed >>> 0;
	Math.random = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}

function run(seed, variant) {
	seeded(seed);
	const r = new Room('NH' + seed, () => {});
	for (let p = 1; p <= PLAYERS; p++) r.addPlayer(p, 'P' + p, 'ranger');
	r.start();
	r.time = T;
	r.events.next = Infinity;
	r.bossAt = [];
	r.nextInvasionT = Infinity;
	r.grantOffer = () => {};
	const h = r.heroes.get(1);
	const own = [['knives', { lvl: 5, t: 0 }]];
	if (variant === 'parts') own.push(['sickle', { lvl: 5, t: 0 }], ['traps', { lvl: 5, t: 0 }]);
	else own.push(['nighthunter', { lvl: LVL, t: 0.3, parts: DUOS.nighthunter.parts.map((id) => ({ id, lvl: 5, t: 0 })) }]);
	h.weapons = new Map(own);
	r.recalcMods(h);
	h.hp = h.maxHp = 1e9;
	const allies = [...r.heroes.values()].filter((o) => o !== h);
	for (const o of allies) { o.weapons = new Map([['knives', { lvl: 5, t: 0 }]]); r.recalcMods(o); o.hp = o.maxHp = 1e9; }
	const byKind = {};
	let taken = 0;
	const hurt = r.hurtPlayer.bind(r);
	r.hurtPlayer = (hh, dmg, from, at) => {
		const hp = hh.hp;
		hurt(hh, dmg, from, at);
		const lost = hp - hh.hp;
		taken += lost;
		byKind[from] = (byKind[from] ?? 0) + lost;
		if (hh.st !== 0) { hh.st = 0; hh.hp = 1e9; }
		if (hh !== h) { taken -= lost; byKind[from] -= lost; }
	};
	// Damage dealt and kills by the measured hero's non-knife weapons (the duo or its parts).
	let dealt = 0, kills = 0;
	const hurtE = r.hurtEnemy.bind(r);
	r.hurtEnemy = (e, dmg, owner, src, ...rest) => {
		const hp = e.hp, dead = e.dead;
		const out = hurtE(e, dmg, owner, src, ...rest);
		if (owner === h && src?.weapon !== 'knives') { dealt += Math.max(0, hp - Math.max(0, e.hp)); if (!dead && e.dead) kills++; }
		return out;
	};
	const speed = HEROES.ranger.speed;
	const pulled = new Map(); // enemy → landing time
	let pulledN = 0, pulledNear = 0;
	for (let i = 0; i < SECS * TICK_HZ; i++) {
		// Kite: away from the nearby crowd, weighted by closeness, with a slow sideways drift.
		let fx = 0, fy = 0;
		for (const e of r.enemies) {
			if (e.dead) continue;
			const dx = h.x - e.x, dy = h.y - e.y, d2 = dx * dx + dy * dy;
			if (d2 > 260 * 260) continue;
			const w = 1 / Math.max(400, d2);
			fx += dx * w; fy += dy * w;
		}
		const a = r.time * 0.15;
		fx += Math.cos(a) * 0.002; fy += Math.sin(a) * 0.002;
		const n = Math.hypot(fx, fy) || 1, step = (MOVE === 'stand' ? 0 : MOVE === 'slow' ? 0.6 : 1) * speed * h.mods.speedMul * dt;
		h.x += fx / n * step; h.y += fy / n * step;
		h.mvx = fx / n; h.mvy = fy / n; h.movedT = r.time; h.lastPosT = r.time;
		allies.forEach((o, k) => {
			const a2 = k / allies.length * Math.PI * 2;
			o.x = h.x + Math.cos(a2) * 120; o.y = h.y + Math.sin(a2) * 120; o.lastPosT = r.time; o.st = 0;
		});
		r.tick(dt);
		for (const e of r.enemies) {
			if (e.chain && !pulled.has(e)) { pulled.set(e, e.chain.t1); pulledN++; }
		}
		for (const [e, t1] of pulled) {
			if (e.dead || r.time > t1 + 1.5) { pulled.delete(e); continue; }
			if (r.time >= t1 && Math.hypot(e.x - h.x, e.y - h.y) < e.r + 16 + 4) { pulledNear++; pulled.delete(e); }
		}
	}
	return { taken, byKind, pulledN, pulledNear, dealt, kills };
}

for (const variant of ['parts', 'duo']) {
	const sum = { taken: 0, byKind: {}, pulledN: 0, pulledNear: 0, dealt: 0, kills: 0 };
	for (let s = 0; s < SEEDS; s++) {
		const o = run(4360 + s, variant);
		sum.taken += o.taken; sum.pulledN += o.pulledN; sum.pulledNear += o.pulledNear; sum.dealt += o.dealt; sum.kills += o.kills;
		for (const [k, v] of Object.entries(o.byKind)) sum.byKind[k] = (sum.byKind[k] ?? 0) + v;
	}
	const per = SEEDS * SECS;
	const byKind = Object.fromEntries(Object.entries(sum.byKind).sort((a, b) => b[1] - a[1]).map(([k, v]) => [k, +(v / per).toFixed(2)]));
	console.log(JSON.stringify({ variant, dps: +(sum.taken / per).toFixed(2), byKind, pulled: sum.pulledN, pulledNear: sum.pulledNear, dealtPerSec: +(sum.dealt / per).toFixed(1), killsPerMin: +(sum.kills / per * 60).toFixed(1) }));
}
