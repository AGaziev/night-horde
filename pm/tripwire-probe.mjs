// Растяжка (#148): how the wire net behaves when a hero kites like a live player, not the 55–60 px bench circle.
// node pm/tripwire-probe.mjs [seconds=60] [scenarios csv]   APP=<dir> picks a code variant (default ../app).
// Scenarios: kite150 / kite175 — the hero runs a 260 px circle at 150 / 175 px/s (live kiting speed of Страж /
// Следопыт); stand — the hero stands, the stream walks in and is pushed back to a 300 px ring (duo-bench layout).
// Enemies: 80 immortal harmless walkers of the minute-5 mix (bat, skel, wisp, brute) on the real enemy AI.
// Per weapon set it prints dps split into wire / traps(+spikes) / rest, and for the Растяжка net:
//   wireUp   — share of time with at least one thread (two own traps no farther than `link`),
//   visits   — enemy entries into a thread band (r + 6 around the segment) per minute,
//   dry      — share of those entries that left the band without a single wire tick landing.
const APP = process.env.APP ?? new URL('../app/', import.meta.url).pathname;
const { Room } = await import(APP + '/server/game.js');
const { TICK_HZ, DUOS } = await import(APP + '/public/shared/content.js');

const [secS = '60', only = 'kite150,kite175,stand'] = process.argv.slice(2);
const SECS = +secS, dt = 1 / TICK_HZ, scenarios = only.split(',');
const MIX = ['bat', 'bat', 'skel', 'skel', 'skel', 'wisp', 'wisp', 'brute'];
const BAND = +(process.env.WIRE_BAND ?? 6);

function seeded(seed) {
	let s = seed >>> 0;
	return () => {
		s = (s + 0x6d2b79f5) >>> 0;
		let t = s;
		t = Math.imul(t ^ (t >>> 15), t | 1);
		t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}

function segDist2(e, a, b) {
	const lx = b.x - a.x, ly = b.y - a.y, l2 = lx * lx + ly * ly;
	const k = Math.max(0, Math.min(1, ((e.x - a.x) * lx + (e.y - a.y) * ly) / l2));
	const px = a.x + lx * k, py = a.y + ly * k;
	return (e.x - px) ** 2 + (e.y - py) ** 2;
}

function run(weapons, scenario, seed) {
	const rnd = seeded(seed);
	const orig = Math.random;
	Math.random = rnd;
	try {
		const r = new Room('PROBE', () => {});
		r.addPlayer(1, 'P', 'knight');
		r.start();
		r.spawn = () => {};
		r.nextEliteT = r.nextInvasionT = Infinity;
		r.peaks = [];
		r.bossAt = [];
		r.events.next = Infinity;
		r.addXp = () => {};
		r.enemies.length = 0;
		const h = r.heroes.get(1);
		h.weapons = new Map(weapons.map(([id, lvl]) => [id, { lvl, t: 0.2 }]));
		h.passives = new Map();
		h.perk.readyAt = Infinity;
		h.hp = h.maxHp = h.baseHp = 1e9;
		r.recalcMods(h);
		h.x = h.y = 0;
		const speed = scenario === 'kite150' ? 150 : scenario === 'kite175' ? 175 : 0, R = 260;
		if (speed) h.x = R;
		const foes = [];
		for (let i = 0; i < 80; i++) {
			const e = r.spawnEnemy(MIX[i % MIX.length], [h], 1);
			const a = rnd() * Math.PI * 2, d = 180 + rnd() * 260;
			Object.assign(e, { x: h.x + Math.cos(a) * d, y: h.y + Math.sin(a) * d, hp: 1e9, maxHp: 1e9, dmg: 0, shotT: Infinity });
			foes.push(e);
		}
		// Split the damage by phase: wireHits — the thread, updateTraps — traps and knife spikes, the rest — knives.
		const by = { wire: 0, traps: 0 };
		for (const [m, k] of [['wireHits', 'wire'], ['updateTraps', 'traps']]) {
			const f = r[m].bind(r);
			r[m] = (...a) => { const d0 = h.dmg; const v = f(...a); by[k] += h.dmg - d0; return v; };
		}
		let wireTicks = 0;
		const origWire = r.wireHits.bind(r);
		const landed = new Set();
		r.wireHits = (...a) => {
			wireTicks++;
			const before = new Map(foes.map((e) => [e, e.hp]));
			const v = origWire(...a);
			for (const e of foes) if (e.hp < before.get(e)) landed.add(e);
			return v;
		};
		const inBand = new Map();
		let upFrames = 0, visits = 0, dry = 0, ang = 0;
		for (let i = 0; i < SECS * TICK_HZ; i++) {
			if (speed) {
				ang += (speed / R) * dt;
				const nx = Math.cos(ang) * R, ny = Math.sin(ang) * R;
				const dx = nx - h.x, dy = ny - h.y, d = Math.hypot(dx, dy) || 1;
				h.fx = h.mvx = dx / d; h.fy = h.mvy = dy / d; h.movedT = r.time;
				h.x = nx; h.y = ny;
			}
			r.tick(dt);
			const mine = r.traps.filter((t) => t.owner === h && t.kind === 0);
			const link = weapons[0][0] === 'tripwire' ? DUOS.tripwire.levels[weapons[0][1] - 1].link : 0;
			const pairs = [];
			for (let a = 0; a < mine.length; a++) for (let b = a + 1; b < mine.length; b++) {
				const l2 = (mine[a].x - mine[b].x) ** 2 + (mine[a].y - mine[b].y) ** 2;
				if (l2 <= link * link && l2 >= 1) pairs.push([mine[a], mine[b]]);
			}
			if (pairs.length) upFrames++;
			for (const e of foes) {
				const rr = (e.r + BAND) ** 2;
				const now = pairs.some(([a, b]) => segDist2(e, a, b) < rr);
				const was = inBand.get(e);
				if (now && !was) { visits++; landed.delete(e); }
				if (!now && was && !landed.has(e)) dry++;
				inBand.set(e, now);
			}
			for (const e of foes) {
				e.dead = false;
				e.hp = 1e9;
				const d2 = (e.x - h.x) ** 2 + (e.y - h.y) ** 2;
				if (d2 < (e.r + 16) ** 2 || d2 > 700 * 700) {
					const b = rnd() * Math.PI * 2, d = 300 + rnd() * 40;
					e.x = h.x + Math.cos(b) * d; e.y = h.y + Math.sin(b) * d;
				}
			}
			r.fx.length = 0;
		}
		const rest = h.dmg - by.wire - by.traps;
		return { dps: h.dmg / SECS, wire: by.wire / SECS, traps: by.traps / SECS, rest: rest / SECS, wireUp: upFrames / (SECS * TICK_HZ), visits: (visits * 60) / SECS, dry: visits ? dry / visits : 0 };
	} finally {
		Math.random = orig;
	}
}

function avg(weapons, scenario) {
	const rs = [1, 2, 3].map((s) => run(weapons, scenario, s));
	const o = {};
	for (const k of Object.keys(rs[0])) o[k] = rs.reduce((n, x) => n + x[k], 0) / rs.length;
	return o;
}

const SETS = (process.env.SETS ?? 'tripwire:1|tripwire:2|tripwire:3|knives:3,traps:3|knives:5,traps:5|knives:3|traps:3').split('|');
const r1 = (v) => Math.round(v);
const pc = (v) => Math.round(v * 100) + '%';
console.log('| Сценарий | Набор | урон/с | нить | капканы+шипы | ножи/прочее | нить есть | входов в нить/мин | без урона |');
console.log('|---|---|---|---|---|---|---|---|---|');
const out = [];
for (const sc of scenarios) for (const set of SETS) {
	const w = set.split(',').map((s) => { const [id, l] = s.split(':'); return [id, +l]; });
	const a = avg(w, sc);
	out.push({ scenario: sc, set, ...a });
	const tw = w[0][0] === 'tripwire';
	console.log(`| ${sc} | ${set} | ${r1(a.dps)} | ${r1(a.wire)} | ${r1(a.traps)} | ${r1(a.rest)} | ${tw ? pc(a.wireUp) : '—'} | ${tw ? r1(a.visits) : '—'} | ${tw ? pc(a.dry) : '—'} |`);
}
if (process.env.JSON) console.log(JSON.stringify(out));
