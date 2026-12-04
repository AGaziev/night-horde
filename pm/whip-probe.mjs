// Клинок (#149): how the blade and its duos land in a crowd that comes from every side, not the bench line.
// node pm/whip-probe.mjs [seconds=60] [scenarios csv]   APP=<dir> picks a code variant (default ../app).
// Scenarios:
//   stand    — the hero stands, 80 immortal harmless walkers of the minute-5 mix walk in from every side
//              (pushed back to a 300 px ring when they touch the hero, as in tripwire-probe);
//   kite150  — the hero runs a 260 px circle at 150 px/s with the same immortal crowd;
//   fight    — the hero stands, 40 mortal minute-5 enemies with their real damage; a killed one comes back
//              on a 320 px ring, so the crowd stays the same. Measures kills and damage taken per minute;
//   run      — as fight, but the hero runs the 260 px circle at 150 px/s: the live way to play (enemies come
//              from every side, ahead too, because the dead come back around the hero).
// Per weapon set: dps (and the blade part of it), and for blade-like swings (fx 'slash'/'tslash'/'arc'/'crescent'):
//   swings/min, empty — share of swings that hit nobody while ≥3 enemies stood within the swing reach,
//   cover — enemies hit by a swing / enemies within its reach (range from the hero, edge to edge).
const APP = process.env.APP ?? new URL('../app/', import.meta.url).pathname;
const { Room } = await import(APP + '/server/game.js');
const C = await import(APP + '/public/shared/content.js');
const { TICK_HZ, enemyHpScale, enemyDmgScale, ENEMIES } = C;

const [secS = '60', only = 'stand,kite150,fight,run'] = process.argv.slice(2);
const SECS = +secS, dt = 1 / TICK_HZ, scenarios = only.split(',');
const MIX = ['bat', 'bat', 'skel', 'skel', 'skel', 'wisp', 'wisp', 'brute'];
const SWING = new Set(['whip', 'thunderslash', 'riposte', 'abatis', 'crescent']);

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

// Reach of one swing of the set's blade at its level (to count "enemies the swing could have hit").
function reachOf(weapons) {
	for (const [id, lvl] of weapons) {
		if (!SWING.has(id)) continue;
		const def = C.WEAPONS[id] ?? C.DUOS[id] ?? C.EVOS[id];
		const L = def.levels[Math.min(lvl, def.levels.length) - 1];
		return { id, reach: L.radius ?? L.range };
	}
	return null;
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
		const fight = scenario === 'fight' || scenario === 'run';
		const speed = scenario === 'kite150' || scenario === 'run' ? 150 : 0, R = 260;
		if (speed) h.x = R;
		const N = fight ? 40 : 80, hpMul = enemyHpScale(300, 1), dmgMul = enemyDmgScale(300, 1);
		const place = (e, d) => {
			const a = rnd() * Math.PI * 2;
			e.x = h.x + Math.cos(a) * d; e.y = h.y + Math.sin(a) * d;
		};
		const spawn = (i, d) => {
			const type = MIX[i % MIX.length];
			const e = r.spawnEnemy(type, [h], fight ? hpMul : 1);
			place(e, d);
			if (fight) Object.assign(e, { dmg: ENEMIES[type].dmg * dmgMul, shotT: Infinity });
			else Object.assign(e, { hp: 1e9, maxHp: 1e9, dmg: 0, shotT: Infinity });
			return e;
		};
		let foes = [];
		for (let i = 0; i < N; i++) foes.push(spawn(i, 180 + rnd() * 260));
		const sw = reachOf(weapons);
		let swings = 0, empty = 0, inReach = 0, hitSum = 0, kills = 0, swingDmg = 0;
		const hitNow = new Set();
		// Trap bites (Засека) are not swings: keep them out of the swing cover.
		let inTraps = false;
		const traps = r.updateTraps.bind(r);
		r.updateTraps = (...a) => { inTraps = true; try { return traps(...a); } finally { inTraps = false; } };
		const hurt = r.hurtEnemy.bind(r);
		r.hurtEnemy = (e, d, hh, src, ...rest) => {
			const hp0 = e.hp;
			const v = hurt(e, d, hh, src, ...rest);
			if (sw && src && (src.weapon === sw.id || r.weaponSource(hh, src).weapon === sw.id)) {
				if (!inTraps) hitNow.add(e);
				swingDmg += Math.max(0, hp0 - Math.max(0, e.hp));
			}
			return v;
		};
		// The snapshot may flush r.fx inside a tick: catch swing events as they are pushed.
		let swingNow = false;
		const SWING_FX = new Set(['slash', 'tslash', 'arc', ...(sw?.id === 'crescent' ? ['crescent'] : [])]);
		const watch = (list) => {
			const push = list.push.bind(list);
			list.push = (...evs) => { for (const f of evs) if (SWING_FX.has(f[0]) && f[1] === h.pid) swingNow = true; return push(...evs); };
			return list;
		};
		let fxList = watch(r.fx);
		Object.defineProperty(r, 'fx', { get: () => fxList, set: (v) => { fxList = watch(v); }, configurable: true });
		let ang = 0;
		for (let i = 0; i < SECS * TICK_HZ; i++) {
			if (speed) {
				ang += (speed / R) * dt;
				const nx = Math.cos(ang) * R, ny = Math.sin(ang) * R;
				const dx = nx - h.x, dy = ny - h.y, d = Math.hypot(dx, dy) || 1;
				h.fx = h.mvx = dx / d; h.fy = h.mvy = dy / d; h.movedT = r.time;
				h.x = nx; h.y = ny;
			}
			hitNow.clear();
			// Who stood within reach right before this tick's swing.
			const reach = sw ? sw.reach * h.mods.areaMul : 0;
			const near = sw ? foes.filter((e) => !e.dead && Math.hypot(e.x - h.x, e.y - h.y) - e.r < reach).length : 0;
			r.tick(dt);
			const swung = sw && swingNow;
			swingNow = false;
			if (swung) {
				swings++;
				const n = [...hitNow].length;
				if (near >= 3) {
					inReach += near;
					hitSum += Math.min(n, near);
					if (n === 0) empty++;
				}
			}
			foes = foes.map((e, k) => {
				if (fight) {
					if (e.dead || !r.enemies.includes(e)) {
						kills++;
						return spawn(k, 320 + rnd() * 30);
					}
					return e;
				}
				e.dead = false;
				e.hp = 1e9;
				const d2 = (e.x - h.x) ** 2 + (e.y - h.y) ** 2;
				if (d2 < (e.r + 16) ** 2 || d2 > 700 * 700) place(e, 300 + rnd() * 40);
				return e;
			});
			r.fx.length = 0;
		}
		return {
			dps: h.dmg / SECS, blade: swingDmg / SECS, swings: (swings * 60) / SECS, empty: swings ? empty / swings : 0,
			cover: inReach ? hitSum / inReach : 0, kills: (kills * 60) / SECS, taken: ((1e9 - h.hp) * 60) / SECS,
		};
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

const SETS = (process.env.SETS ?? [
	'whip:1', 'whip:3', 'whip:5', 'bolt:1', 'knives:1', 'orbit:1', 'aura:1', 'bolt:5', 'knives:5', 'orbit:5', 'aura:5',
	'thunderslash:1', 'whip:3,lightning:3', 'windmill:1', 'orbit:3,whip:3', 'riposte:1', 'whip:3,ward:3', 'abatis:1', 'whip:3,traps:3',
].join('|')).split('|');
const r1 = (v) => Math.round(v);
const pc = (v) => Math.round(v * 100) + '%';
console.log('| Сценарий | Набор | урон/с | клинок | взмахов/мин | пустых | накрыто | убийств/мин | урон по герою/мин |');
console.log('|---|---|---|---|---|---|---|---|---|');
const out = [];
for (const sc of scenarios) for (const set of SETS) {
	const w = set.split(',').map((s) => { const [id, l] = s.split(':'); return [id, +l]; });
	const a = avg(w, sc);
	out.push({ scenario: sc, set, ...a });
	const s = reachOf(w);
	const f = sc === 'fight' || sc === 'run';
	console.log(`| ${sc} | ${set} | ${r1(a.dps)} | ${s ? r1(a.blade) : '—'} | ${s ? r1(a.swings) : '—'} | ${s ? pc(a.empty) : '—'} | ${s ? pc(a.cover) : '—'} | ${f ? r1(a.kills) : '—'} | ${f ? r1(a.taken) : '—'} |`);
}
if (process.env.JSON) console.log(JSON.stringify(out));
