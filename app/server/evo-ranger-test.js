import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Room } from './game.js';
import { TICK_HZ } from '../public/shared/content.js';
import { gearOf } from '../public/shared/arsenal.js';
import { tickArsenal, arsenalRow } from './arsenal-combat.js';
import { held, heldBy, hold } from './evo-puppet.js';
import { requestDash } from './mobility.js';

const dt = 1 / TICK_HZ;
function arena(...ids) {
	const room = new Room('FAN', () => {}, { smithy: true, forgeItems: true, forgeLevels: true });
	room.addPlayer(1, 'Следопыт', 'ranger');
	assert(room.start());
	room.enemies.length = 0;
	room.time = 10;
	const h = room.heroes.get(1);
	h.x = h.y = 0;
	h.arsenal = gearOf(ids);
	h.mods.critChance = 0;
	function foe(x, y = 0) {
		const e = room.spawnEnemy('ghoul', [h], 1, [x, y]);
		e.hp = e.maxHp = 1e5;
		room.rebuildGrid();
		return e;
	}
	function tick(n) {
		while (n--) {
			room.time += dt;
			room.tickNo++;
			room.updateProjectiles(dt);
			tickArsenal(room, dt);
		}
	}
	function cast() {
		const w = h.weapons.get('knives');
		w.t = 0;
		room.updateWeapon(h, 'knives', w, dt);
		return room.projectiles.slice();
	}
	return { room, h, foe, cast, tick };
}

test('#685 A step, a short stop and the very first step after it switch the same five knives', () => {
	const { h, foe, tick, cast, room } = arena('focus', 'teeth');
	const targets = [-2, -1, 0, 1, 2].map(j => {
		const d = j ? 181 : 167;
		return foe(d * Math.cos(j * .22), d * Math.sin(j * .22));
	});
	const losses = () => targets.map(e => Math.round(e.maxHp - e.hp));
	tick(5);
	assert.equal(arsenalRow(h, room)[8], undefined);
	assert.equal(cast().length, 5);
	tick(11);
	const fan = losses();
	assert(fan.every(v => v > 0));
	assert.equal(arsenalRow(h, room)[8][0], targets[2].id);
	assert.equal(cast().length, 5);
	tick(11);
	const focus = losses().map((d, i) => d - fan[i]);
	assert(focus[2] >= 4 * fan[2]);
	assert.deepEqual(focus.toSpliced(2, 1), [0, 0, 0, 0]);
	h.y += 1;
	assert.equal(arsenalRow(h, room)[8], undefined);
	assert(cast().some(q => q.vy > 180));
	tick(11);
	assert(losses().every((d, i) => d > focus[i] + fan[i]));
});

test('#685 No auto-focus without the card. Only the focused upgrade crosses one body and lodges once', () => {
	for (const ids of [[], ['focus'], ['focus', 'pierce']]) {
		const { room, h, foe, tick, cast } = arena('special', ...ids);
		const front = foe(90), back = foe(170), last = foe(250);
		tick(8);
		const shots = cast();
		assert.equal(shots.length, 3);
		assert.equal(!!arsenalRow(h, room)[8], ids.includes('focus'));
		tick(24);
		assert(front.hp < front.maxHp);
		assert.equal(back.hp < back.maxHp, ids.includes('pierce'));
		assert.equal(last.hp, last.maxHp);
		assert.equal(h.arsenalState.needles.length, 3);
		assert.equal(h.arsenalStats.pierce || 0, Number(ids.includes('pierce')));
	}
});

test('#685 Target sign and cast select the same priority target. A dash cancels focus', () => {
	const { room, h, foe, tick, cast } = arena('focus');
	foe(75, 120);
	const boss = foe(240);
	boss.boss = true;
	tick(8);
	assert.equal(arsenalRow(h, room)[8][0], boss.id);
	assert(cast().every(q => Math.abs(q.vy) < 20));
	h.dash = {};
	assert.equal(arsenalRow(h, room)[8], undefined);
});

test('#685 All five focused knives connect across a full 20-unit simulation step at long range', () => {
	for (let x = 330; x <= 350; x++) {
		const { room, foe, tick, cast } = arena('cord', 'ice', 'teeth', 'focus', 'grip');
		const target = foe(x);
		tick(8);
		const shots = cast();
		assert.equal(shots.length, 5);
		for (let j = 0; j < 18; j++) {
			target.x -= 60 * dt;
			room.rebuildGrid();
			tick(1);
		}
		assert(shots.every(q => q.hit.includes(target.id)), 'range ' + x);
	}
});

// The whole Room runs here: chase, bites, movement, dash.
const PACK = ['ghoul', 'skel', 'bat', 'wisp', 'spitter', 'bloater', 'brute'];
function fight(ids, { ally = false, waves = false, at = 10, hp = 5e4 } = {}) {
	const room = new Room('RNGR', () => {}, { smithy: true, forgeItems: true, forgeLevels: true });
	room.addPlayer(1, 'A', 'ranger');
	if (ally) room.addPlayer(2, 'B', 'witch');
	assert(room.start());
	room.time = at;
	room.events.next = room.nextEliteT = room.nextInvasionT = Infinity;
	room.bossAt = [];
	if (!waves) { room.spawn = () => {}; room.peaks = []; }
	room.enemies.length = 0;
	const h = room.heroes.get(1);
	h.maxHp = h.hp = hp;
	h.arsenal = gearOf(ids);
	h.mods.critChance = 0;
	h.offers = [];
	const foe = (x, y, type = 'ghoul', life = 1e5) => {
		const e = room.spawnEnemy(type, [h], 1, [h.x + x, h.y + y]);
		e.hp = e.maxHp = life;
		room.rebuildGrid();
		return e;
	};
	const rows = [];
	const kinds = new Set();
	const watch = list => {
		list.push = (...all) => { for (const f of all) if (f[0] === 'forgefx' && f[1] === 1) kinds.add(f[2]); return Array.prototype.push.apply(list, all); };
		return list;
	};
	let fx = watch(room.fx);
	Object.defineProperty(room, 'fx', { get: () => fx, set: v => { fx = watch(v); } });
	const run = (s, dx = 0, dy = 0) => {
		for (let i = 0; i < Math.round(s * TICK_HZ); i++) {
			if ((dx || dy) && !h.dash) {
				const k = h.speed * h.mods.speedMul * dt / Math.hypot(dx, dy);
				room.onPos(1, { epoch: h.moveEpoch ?? 0, x: h.x + dx * k, y: h.y + dy * k });
			}
			room.tick(dt);
			rows.push(arsenalRow(h, room)[9] ?? null);
		}
	};
	let request = 0;
	const dash = (x, y) => {
		requestDash(room, 1, { request: ++request, run: room.runLog.id, expiresAt: Date.now() + 1000, x, y });
		return !!h.dash;
	};
	const quiet = () => { h.weapons.get('knives').t = 1e9; };
	const circle = () => { for (const [x, y] of [[0, -1], [1, -1], [1, 0], [1, 0], [1, 1], [0, 1], [0, 1], [-1, 1], [-1, 0], [-1, 0], [-1, -1], [0, -1]]) run(.45, x, y); };
	return { room, h, foe, run, dash, quiet, circle, rows, stats: () => h.arsenalStats, seen: k => kinds.has(k) };
}
function seeded(t, seed) {
	const real = Math.random;
	Math.random = () => (seed = Math.imul(seed, 1664525) + 1013904223 >>> 0) / 4294967296;
	t.after(() => { Math.random = real; });
}
const pack = f => PACK.concat(PACK).map((type, i) => f.foe(110 + 40 * (i % 4), -70 + 40 * Math.floor(i / 4), type));

// Knives thrown while the pack stands, then a dash. `side` 1: away from the knives, -1: over them.
function field(ids, { side = 1, ally = false, foes = 6, throws = 3 } = {}) {
	const f = fight(['teeth', 'rangerRecall', ...ids], { ally });
	const pack = Array.from({ length: foes }, (_, i) => { const e = f.foe(170 + 12 * i, -50 + 20 * i); e.rootT = 99; return e; });
	for (let i = 0; i < throws; i++) { f.h.weapons.get('knives').t = 0; f.run(.6); }
	f.quiet();
	f.run(.8);
	const ground = () => (f.rows.at(-1)?.[1] || []).length / 4, flying = () => (f.rows.at(-1)?.[2] || []).length / 3;
	const go = () => f.dash(-side, 0);
	return { ...f, pack, ground, flying, go };
}

test('#762 «Все ко мне»: every knife stays where its flight ended, two dozen at most, nothing without the card', () => {
	const plain = fight(['teeth']);
	plain.foe(170);
	plain.run(3);
	assert.equal(plain.rows.at(-1), null);
	const f = field([]);
	assert.equal(f.ground(), 15);
	assert.equal(field([], { throws: 8 }).ground(), 24);
	// The knives lodged for the second card of the hero land when it lets them go.
	const both = field(['special'], { throws: 1 });
	const lodged = both.h.arsenalState.needles.length;
	assert(lodged > 0 && both.ground() + lodged === 5, both.ground() + ' ' + lodged);
	both.run(4);
	assert.equal(both.h.arsenalState.needles.length, 0);
	assert.equal(both.ground(), 5);
});

test('#762 A dash brings the knives home through those between, one enemy is hit three times at most', () => {
	const f = field([]), before = f.pack.map(e => e.hp), power = f.h.arsenalPower * .78 * .6;
	assert(f.go());
	f.run(.2);
	assert.equal(f.ground(), 0);
	assert.equal(f.flying(), 15);
	f.run(1.3);
	assert.equal(f.flying(), 0);
	const lost = f.pack.map((e, i) => before[i] - e.hp);
	assert(lost.filter(v => v > 0).length >= 4, String(lost));
	assert(lost.every(v => v <= 3 * power + 1.5), lost + ' of ' + power);
	assert.equal(f.stats().rangerRecall, 1);
	assert.equal(f.stats().rangerVolley, undefined);
	assert(f.seen(30) && f.seen(31));
});

test('#762 An empty dash is an ordinary one: no knives, or all of them ahead, and nothing is spent', () => {
	const none = field([], { throws: 0 });
	assert(none.go());
	none.run(1);
	assert.equal(none.stats()?.rangerRecall, undefined);
	const f = field([], { side: -1 });
	// Stand far enough: the end of the dash is still short of the knives.
	for (const k of f.h.arsenalState.rangerKnives.ground) k.x += 200;
	assert(f.go());
	f.run(1);
	assert.equal(f.ground(), 15);
	assert.equal(f.stats().rangerRecall, undefined);
});

test('#762 «Второй бросок»: the caught knives fly where he dashed and land there for the next dash', () => {
	const f = field(['rangerVolley']), far = [];
	for (let i = 0; i < 5; i++) { const e = f.foe(-430, -60 + 30 * i); e.rootT = 99; far.push(e); }
	assert(f.go());
	f.run(2.5);
	assert.equal(f.stats().rangerVolley, 1);
	assert(far.filter(e => e.hp < e.maxHp).length >= 4);
	assert.equal(f.ground(), 15, 'no knife is lost');
	assert(f.h.arsenalState.rangerKnives.ground.every(k => k.x < f.h.x), 'all lie ahead');
});

test('#762 A blow that has begun is not lost to the next dash: both bunches come home and fly again', () => {
	const f = field(['rangerVolley']);
	assert(f.go());
	f.run(.25);
	const first = f.flying();
	assert(first > 0);
	// Three more knives land meanwhile, the second dash comes at once.
	for (let i = 0; i < 3; i++) f.h.arsenalState.rangerKnives.ground.push({ id: 900 + i, x: f.h.x + 90, y: 10 * i, a: 0 });
	f.h.dashReadyAt = 0;
	assert(f.go());
	f.run(.2);
	assert.equal(f.stats().rangerRecall, 2);
	assert(f.flying() > 3, 'the first bunch still flies: ' + f.flying());
	f.run(2.5);
	assert.equal(f.stats().rangerVolley, 2);
	assert.equal(f.ground(), first + 3);
});

test('#762 The knives catch up with a hero in «Подковы» too', () => {
	const f = field([]);
	f.h.mods.speedMul = 1.9;
	assert(f.go());
	f.run(1.3, -1);
	assert.equal(f.flying(), 0);
	assert.equal(f.stats().rangerRecall, 1);
});

// Stands a pack around the first body and lets the usual throw stick the knife into it.
const SPOTS = [[0, 0], [40, 0], [-40, 0], [0, 40], [0, -40], [30, 30], [-30, 30], [30, -30], [-30, -30]];
function sheaf(ids, { type = 'brute', at = 10, dist = 130, ally = false } = {}) {
	const f = fight(['rangerSheaf', ...ids], { at, ally });
	const foes = SPOTS.map(([x, y], i) => { const e = f.foe(dist + x, y, i ? 'ghoul' : type); e.rootT = 99; return e; });
	f.h.weapons.get('knives').t = 0;
	const row = () => f.rows.at(-1)?.[0];
	for (let i = 0; i < 40 && row()?.[0] !== 1; i++) f.run(1 / TICK_HZ);
	f.quiet();
	// Runs round the first body: `part` of the full circle at the same distance.
	const round = part => {
		const v = f.h.speed * f.h.mods.speedMul, from = f.h.arsenalState.rangerSheaf?.turn ?? 0;
		for (let i = 0; i < 400 && row()?.[0] === 1 && Math.abs(f.h.arsenalState.rangerSheaf.turn - from) < part * 2 * Math.PI; i++) {
			const q = f.h.arsenalState.rangerSheaf, dx = f.h.x - q.x, dy = f.h.y - q.y, d = Math.hypot(dx, dy), k = (dist - d) / 20;
			f.run(1 / TICK_HZ, -dy / d + dx / d * k, dx / d + dy / d * k);
		}
		return v;
	};
	const away = s => { const q = f.h.arsenalState.rangerSheaf; f.run(s, f.h.x - q.x, f.h.y - q.y); };
	return { ...f, foes, row, round, away };
}

test('#762 «Сноп»: the knife holds the sturdiest body, nothing without the card', () => {
	const f = sheaf([]);
	assert.equal(f.row()[0], 1);
	assert.equal(f.row()[3], f.foes[0].id);
	assert(f.seen(20) && heldBy(f.foes[0], f.h, 'rangerSheaf'));
	const g = fight([]);
	g.foe(130, 0);
	g.run(1);
	assert.equal(g.rows.at(-1), null);
});

test('#762 The rope takes those it touched: half a circle ties a part, a full one ties all, no closing is needed', () => {
	const n = [.25, 1].map(part => {
		const f = sheaf([]);
		f.round(part);
		assert.equal(f.row()[0], 1, 'the knot waits for a step away');
		f.away(.7);
		assert.equal(f.row()[0], 2);
		assert.equal(f.stats().rangerSheaf, 1);
		return f.row().length - 9;
	});
	assert(n[0] >= 2 && n[0] < n[1], String(n));
	assert.equal(n[1], 8);
});

test('#762 Running straight away ties nobody: the rope slips and the next knife is soon ready', () => {
	const f = sheaf([]);
	f.run(1.5, -1);
	assert.equal(f.row(), undefined);
	assert.equal(f.stats().rangerSheaf, undefined);
	assert.equal(held(f.h).length, 0);
	assert(f.h.arsenalState.rangerRopeAt - f.room.time <= 2);
});

test('#762 The tied stand for three seconds without a bite, half of the strongest blow reaches everyone once', () => {
	const f = sheaf([]);
	f.round(1);
	f.away(.6);
	const q = f.h.arsenalState.rangerSheaf, tied = [q.e, ...q.bodies], hp = f.h.hp;
	assert.equal(tied.length, 9);
	f.run(.2);
	const src = f.room.weaponSource(f.h, { weapon: 'knives', tags: [] }), before = tied.map(e => e.hp);
	f.room.hurtEnemy(tied[2], 100, f.h, src);
	const blow = before[2] - tied[2].hp;
	f.run(.1);
	tied.forEach((e, i) => { if (i !== 2) assert(Math.abs(before[i] - e.hp - blow / 2) < 1.5, i + ' ' + (before[i] - e.hp)); });
	const all = tied.map(e => e.hp);
	for (const e of tied) f.room.hurtEnemy(e, 100, f.h, src);
	f.run(.1);
	tied.forEach((e, i) => assert(all[i] - e.hp < blow + 1.5, 'a blow through everyone is not multiplied'));
	f.run(2);
	assert.equal(f.h.hp, hp);
	f.run(1);
	assert.equal(held(f.h).length, 0);
	assert(f.seen(23));
});

test('#762 Связанный враг останавливает выстрел Трубача или Плевальщика только на его пути', () => {
	const f = sheaf(['rangerNoose']);
	f.round(1);
	f.away(.5);
	const q = f.h.arsenalState.rangerSheaf;
	assert.equal(q.mode, 2);
	const x = q.x, y = q.y;
	function blocked(from, offset = 0) {
		const shot = { id: f.room.nextId++, x: x - 100, y: y + offset, vx: 200 / dt, vy: 0, life: 1, dmg: 10, from };
		f.room.hostile = [shot];
		f.room.updateHostile(dt);
		return !f.room.hostile.includes(shot);
	}
	assert(blocked('sniper:shot'));
	assert(blocked('spitter:shot'));
	assert.equal(blocked('sniper:shot', 100), false);
	assert.equal(blocked('boss:shot'), false);
	f.run(4);
	assert.equal(blocked('sniper:shot'), false);
});

test('#762 «Удавка»: every few steps away cut all the tied at once, a dash gives the rest of the notches', () => {
	const loss = ids => {
		const f = sheaf(ids);
		f.round(1);
		f.away(.5);
		const q = f.h.arsenalState.rangerSheaf, tied = [q.e, ...q.bodies], before = tied.map(e => e.hp);
		return { f, q, lost: () => tied.map((e, i) => before[i] - e.hp) };
	};
	const plain = loss([]);
	plain.f.away(.5);
	assert.equal(plain.f.stats().rangerNoose, undefined);
	const run = loss(['rangerNoose']);
	run.f.away(.5);
	const cuts = run.f.stats().rangerNoose;
	assert(cuts >= 2 && cuts < 5, 'cuts ' + cuts);
	const least = Math.min(...run.lost());
	assert(least > 0 && least > 2 * Math.min(...plain.lost()), String([plain.lost(), run.lost()]));
	const dash = loss(['rangerNoose']), { h } = dash.f;
	assert(dash.f.dash(h.x - dash.q.x, h.y - dash.q.y));
	dash.f.run(.3);
	assert.equal(dash.f.stats().rangerNoose, 5);
});

test('#762 The last jerk of «Удавка» is the strongest one', () => {
	const f = sheaf(['rangerNoose']);
	f.round(1);
	f.away(.45);
	const q = f.h.arsenalState.rangerSheaf, e = q.bodies[0], cuts = [];
	for (let i = 0; i < 90 && f.h.arsenalState.rangerSheaf === q; i++) {
		const n = q.notch, hp = e.hp;
		f.away(1 / TICK_HZ);
		if (q.notch > n) cuts.push(hp - e.hp);
	}
	assert(cuts.length >= 3, String(cuts));
	assert(cuts.at(-1) > 2 * cuts[0], String(cuts));
});

test('#762 The end is on the screen of 1280×720: running straight away in any direction, with a dash and in «Подковы»', () => {
	for (const ids of [[], ['rangerNoose']]) for (const [dx, dy] of [[1, 0], [0, 1], [0, -1], [-1, 1]]) for (const how of ['run', 'dash', 'fast']) {
		const f = sheaf(ids), name = ids + ' ' + dx + ' ' + dy + ' ' + how;
		f.round(1);
		if (how === 'fast') f.h.mods.speedMul = 1.6;
		const q = f.h.arsenalState.rangerSheaf;
		let tied = false, last = null;
		for (let i = 0; i < 150 && f.h.arsenalState.rangerSheaf === q; i++) {
			if (how === 'dash' && q.mode === 2 && !tied) assert(f.dash(dx, dy));
			tied ||= q.mode === 2;
			last = [Math.abs(f.h.x - q.x), Math.abs(f.h.y - q.y)];
			f.run(1 / TICK_HZ, dx, dy);
		}
		assert(tied && f.seen(23), name);
		assert(last[0] < 600 && last[1] < 335, name + ' ended at ' + last.map(Math.round));
	}
});

test('#762 The rope slips off an elite and a boss: they are hit, never held and never named in the row', () => {
	for (const mark of ['elite', 'boss']) {
		const f = sheaf([]), one = f.foe(f.foes[0].x - f.h.x + 10, 55);
		one[mark] = true;
		f.round(1);
		assert(one.hp < one.maxHp);
		assert.equal(one.hold ?? null, null);
		assert(!f.row().slice(9).includes(one.id) && f.row()[3] !== one.id, mark);
		assert(f.seen(24));
	}
	const alone = fight(['rangerSheaf']), e = alone.foe(130, 0, 'brute');
	e.elite = true;
	alone.run(4);
	assert.equal(alone.stats()?.rangerRope, undefined, 'the knife does not stick into an elite');
});

test('#762 A dense crowd does not take all the places of the led: another move finds one', t => {
	seeded(t, 5);
	const f = sheaf([]);
	for (let i = 0; i < 90; i++) f.foe(130 + 60 * Math.cos(i * 2.4) * (i % 9) / 5, 60 * Math.sin(i * 2.4) * (i % 9) / 5).rootT = 99;
	f.round(1);
	const e = f.foe(400, 300);
	assert(held(f.h).length >= 20 && held(f.h).length <= 25, 'held ' + held(f.h).length);
	assert(hold(f.room, f.h, e, 'another', 1));
});

test('#762 A fall frees everyone', () => {
	const f = sheaf([], { ally: true });
	f.round(.5);
	assert(held(f.h, 'rangerSheaf').length >= 2);
	f.h.hp = 0;
	f.h.st = 1;
	f.run(.1);
	assert.equal(f.room.enemies.filter(e => e.hold).length, 0);
});

test('#762 Everything vanishes on a fall and a jump, and works again after the revival', () => {
	for (const end of ['fall', 'jump']) {
		const f = fight(['rangerRecall', 'rangerVolley', 'rangerSheaf', 'rangerNoose'], { ally: true });
		pack(f);
		f.run(1.5);
		assert(held(f.h).length, 'the rope holds');
		assert(f.rows.at(-1)[1].length, 'the knives lie');
		if (end === 'fall') { f.h.hp = 0; f.h.st = 1; } else f.h.x += 900;
		f.run(1 / TICK_HZ);
		assert.equal(f.room.enemies.filter(e => e.hold).length, 0, end);
		assert(!f.rows.at(-1), end + ' ' + JSON.stringify(f.rows.at(-1)));
		if (end === 'fall') { f.h.st = 0; f.h.hp = 5e4; }
		pack(f);
		f.run(3);
		assert(f.dash(-1, 0), 'the dash is ready');
		f.run(1);
		assert(f.stats().rangerRecall >= 1 && f.stats().rangerRope >= 2, JSON.stringify(f.stats()));
	}
});

test('#687 Any set of up to four moves survives twenty seconds of a live wave, an ally does not lead the ranger’s cards', t => {
	const moves = ['focus', 'pierce', 'rangerRecall', 'rangerVolley', 'rangerSheaf', 'rangerNoose'];
	const needs = { pierce: 'focus', rangerVolley: 'rangerRecall', rangerNoose: 'rangerSheaf' };
	const total = {};
	seeded(t, 687);
	for (let mask = 0; mask < 64; mask++) {
		const ids = moves.filter((_, i) => mask >> i & 1);
		if (ids.length > 4 || ids.some(id => needs[id] && !ids.includes(needs[id]))) continue;
		const f = fight(['teeth', 'width', 'edge', 'reach', ...ids], { ally: true, waves: true, at: mask % 2 ? 95 : 240 });
		for (let k = 0; k < 40; k++) {
			const a = k * .8;
			if (k % 8 === 3) f.dash(Math.cos(a), Math.sin(a));
			f.run(.5, k % 5 === 4 ? 0 : Math.sign(Math.round(Math.cos(a))), k % 5 === 4 ? 0 : Math.sign(Math.round(Math.sin(a))));
			const row = f.rows.at(-1);
			assert(!row || row.flat().every(Number.isFinite), ids + ' ' + JSON.stringify(row));
		}
		for (const [k, v] of Object.entries(f.stats() ?? {})) total[k] = (total[k] || 0) + v;
		for (const e of f.room.enemies) assert(Number.isFinite(e.x + e.y + e.hp), String(ids));
		assert(f.room.enemies.filter(e => e.hold).length <= 40);
	}
	for (const k of ['rangerRecall', 'rangerThrough', 'rangerVolley', 'rangerSheaf', 'rangerNoose', 'focus']) assert(total[k] > 0, k + ' ' + JSON.stringify(total));
});

test('#687 An early wave of ordinary enemies is enough for both moves', t => {
	seeded(t, 90);
	const f = fight(['rangerRecall', 'rangerSheaf'], { waves: true, at: 90 });
	for (let k = 0; k < 450; k++) {
		const a = k * .084, q = f.h.arsenalState?.rangerSheaf;
		if (k % 130 === 100) f.dash(Math.cos(a), Math.sin(a));
		// Round the held body, then away. Otherwise a wide walk.
		const dx = q ? f.h.x - q.x : 0, dy = q ? f.h.y - q.y : 0, d = Math.hypot(dx, dy) || 1, k2 = (110 - d) / 30;
		if (q?.mode === 1 && Math.abs(q.turn) < 5) f.run(.1, -dy / d + dx / d * k2, dx / d + dy / d * k2);
		else if (q?.mode === 1) f.run(.1, dx / d, dy / d);
		else f.run(.1, Math.cos(a), Math.sin(a));
	}
	assert(f.stats().rangerThrough >= 3, JSON.stringify(f.stats()));
	assert(f.stats().rangerSheaf >= 1, JSON.stringify(f.stats()));
});
