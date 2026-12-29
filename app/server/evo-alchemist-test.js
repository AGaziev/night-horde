import { disableEvents } from './test-support/events.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { registerHooks } from 'node:module';
import { Room } from './game.js';
import { ST, TICK_HZ } from '../public/shared/content.js';
import { gearOf, generator } from '../public/shared/arsenal.js';
import { tickArsenal, arsenalRow } from './arsenal-combat.js';
import { land, pour } from './evo-alchemist.js';
import { requestDash } from './mobility.js';
import { evolutionCards } from '../public/shared/evolutions.js';

const dt = 1 / TICK_HZ;
function arena(cards, duo = false) {
	const room = new Room('BREW', () => {}, { smithy: true, forgeItems: true, forgeLevels: true });
	room.setMode('lunch');
	room.addPlayer(1, 'Алхимик', 'alchemist');
	if (duo) room.addPlayer(2, 'Страж', 'knight');
	assert(room.start());
	room.spawn = () => {};
	room.enemies.length = 0;
	const h = room.heroes.get(1), other = room.heroes.get(2);
	h.x = h.y = h.iframes = 0;
	h.arsenal = gearOf(cards);
	h.mods.critChance = 0;
	if (other) { other.x = 800; other.y = other.iframes = 0; }
	const mob = (x, y = 0, name = 'ghoul') => {
		const e = room.spawnEnemy(name, [h], 1, [x, y]);
		e.hp = e.maxHp = 1e5;
		e.speed = 0;
		room.rebuildGrid();
		return e;
	};
	const tick = (n = 1) => {
		while (n--) {
			room.time += dt;
			room.tickNo++;
			room.updateTimers();
			tickArsenal(room, dt);
		}
	};
	const cast = () => {
		const w = h.weapons.get('flask');
		w.t = 0;
		room.updateWeapon(h, 'flask', w, dt);
	};
	tick();
	const context = (kind = 'main') => ({ room, h, kind, s: h.arsenalState, b: h.arsenal, src: room.srcOf('flask'), area: 1, power: 20 });
	function hit(x, r = 51) {
		const c = context();
		land(c, pour(c, false), { x, y: 0, r }, 20);
	}
	const row = () => arsenalRow(h, room)[8];
	return { room, h, other, mob, cast, tick, hit, row, context };
}

test('#685 Three real flasks still make three pools. Only one can create or use a drop', () => {
	for (const first of [false, true]) {
		const { room, h, mob, cast, tick, row } = arena(first ? ['teeth', 'quicksilver'] : ['teeth']);
		mob(213);
		cast();
		tick(10);
		assert.equal(room.puddles.filter(z => z.tag === 'mixture').length, 3);
		assert.equal(h.arsenalStats.quicksilver || 0, Number(first));
		assert.equal(!!row()?.[0], first);
		if (!first) continue;
		tick(57);
		assert.equal(row()[1], 1);
		cast();
		assert.equal(room.fx.filter(e => e[0] === 'lob' && e.at(-1) === 5).length, 1);
		tick(10);
		assert.equal(row()[2].length, 1);
		assert.equal(row()[0], 0);
	}
});

test('#685 A long path hits along the way and charges a wider wave. A late catch yields no charge', () => {
	function radius(d, miss = false) {
		const { h, mob, hit, tick, row, context } = arena(['quicksilver', 'gild']);
		const victim = mob(d / 2);
		hit(d);
		for (let i = 0; i < 160; i++) {
			if (miss) h.x -= 6;
			tick();
		}
		if (miss) {
			assert(!row());
			return;
		}
		assert.equal(victim.x, d / 2);
		assert(victim.hp < victim.maxHp);
		assert.equal(row()[1], 2);
		for (const kind of ['flag', 'shutter', 'spur', 'spring', 'echo']) assert.equal(pour(context(kind), false), null);
		assert.equal(pour(context(), true), null);
		assert.equal(row()[1], 2);
		hit(128);
		return row()[2][0][3];
	}
	assert(radius(290) > radius(58));
	radius(230, true);
});

test('#685 A single wave hits at the crest, does not gild a boss, an elite or a hazard', () => {
	for (const gold of [true, false]) {
		const { h, room, mob, hit, tick } = arena(gold ? ['quicksilver', 'gild'] : ['quicksilver']);
		hit(220);
		tick(75);
		const near = mob(12), far = mob(86), elite = mob(-22), hazard = mob(0, 30, 'bloater'), boss = mob(-50);
		boss.boss = true;
		elite.elite = true;
		hit(0);
		tick(3);
		assert(near.hp < near.maxHp && far.hp === far.maxHp);
		const after = near.hp;
		tick(11);
		assert.equal(near.hp, after);
		assert(far.hp < far.maxHp);
		assert.equal(far.goldUntil > room.time, gold);
		assert.equal(h.arsenalStats.gild || 0, gold ? 2 : 0);
		for (const e of [boss, elite, hazard]) assert(e.hp < e.maxHp && !e.goldUntil);
	}
});

test('#685 Gold allows walking or dashing through the body without protecting against other hits', () => {
	for (const mode of ['walk', 'other', 'dash', 'ally']) {
		const { room, h, other, mob, hit, tick } = arena(['quicksilver', 'gild'], mode === 'ally');
		hit(227);
		tick(76);
		const e = mob(mode === 'dash' ? 82 : 10);
		hit(0);
		tick(12);
		assert(e.goldUntil > room.time);
		const player = other || h, hp = player.hp;
		if (other) { h.x = -155; other.x = 0; }
		if (mode === 'other') mob(-10);
		if (mode === 'dash') room.handle(1, { t: 'dash', x: 1, y: 0, run: room.runLog.id, request: 1, expiresAt: Date.now() + 1400 });
		for (let i = 0; i < 7; i++) room.tick(dt);
		if (mode === 'other') {
			assert(player.hp < hp);
			continue;
		}
		assert.equal(player.hp, hp);
		assert.equal(player.iframes, 0);
		if (mode === 'dash') { assert(h.x >= 170); continue; }
		room.time = e.goldUntil + .01;
		room.tick(dt);
		assert(player.hp < hp);
	}
});

test('#685 Expired drops, teleports and stale casts cannot cross into a new state', () => {
	const { room, h, hit, tick, row, context } = arena(['quicksilver']);
	hit(212);
	h.x += 160;
	tick();
	assert(!row());
	tick();
	const c = context(), dose = pour(c, false);
	h.offline = true;
	tick();
	h.offline = false;
	tick();
	land(c, dose, { x: 100, y: 0, r: 51 }, 50);
	assert(!row());
});

// --- #687. A whole room: movement, contacts and the horde are real, only the waves are switched off.
function fight(cards, { ally = false, flask = true } = {}) {
	const room = new Room('BREW', () => {}, { smithy: true, forgeItems: true, forgeLevels: true });
	room.addPlayer(1, 'A', 'alchemist');
	if (ally) room.addPlayer(2, 'B', 'witch');
	assert(room.start());
	room.spawn = () => {};
	disableEvents(room);
	room.nextEliteT = room.nextInvasionT = Infinity;
	room.peaks = [];
	room.bossAt = [];
	room.enemies.length = 0;
	const h = room.heroes.get(1), b = room.heroes.get(2);
	h.x = h.y = 0;
	h.maxHp = h.hp = 900;
	h.arsenal = gearOf(cards);
	h.mods.critChance = 0;
	if (b) { b.x = 2000; b.y = 2000; b.maxHp = b.hp = 900; for (const w of b.weapons.values()) w.t = 1e9; }
	const w = h.weapons.get('flask');
	if (!flask) w.t = 1e9;
	const foe = (x, y, hp = 1, type = 'ghoul') => {
		const e = room.spawnEnemy(type, [h], hp, [x, y]);
		room.rebuildGrid();
		return e;
	};
	const pace = h.speed * h.mods.speedMul * dt;
	const run = s => { for (let i = 0; i < Math.round(s / dt); i++) room.tick(dt); };
	const go = (deg, s, who = h) => {
		for (let i = 0; i < Math.round(s / dt); i++) {
			who.x += Math.cos(deg * Math.PI / 180) * pace;
			who.y += Math.sin(deg * Math.PI / 180) * pace;
			room.tick(dt);
		}
	};
	// A full circle of the given radius, stopped by the fire it lights.
	const curl = r => {
		const lit = h.arsenalStats?.fuel || 0;
		for (let a = 0; a < 420 && (h.arsenalStats?.fuel || 0) === lit; a += pace / r * 57.3) go(a, dt);
	};
	const dash = (x, y) => { room.tick(dt); requestDash(room, 1, { run: room.runLog?.id, request: (h.dashRequest ?? 0) + 1, expiresAt: Date.now() + 1000, x, y }); };
	// Puts the next main flask on the given body at once.
	const throwAt = () => { w.t = 0; run(.3); };
	const rows = () => { const r = arsenalRow(h, room); return { row: r[8] || null, extra: r[9] || null }; };
	const stat = id => h.arsenalStats?.[id] || 0;
	run(dt);
	return { room, h, b, w, foe, run, go, curl, dash, throwAt, rows, stat };
}

// Every event of the fight, the snapshots do not take them away.
function keepFx(room) {
	const all = [];
	Object.defineProperty(room, 'fx', { get: () => all, set() {} });
	return all;
}

test('#687 Oil lights only from its own older part or a dash. A straight run, a flask and a drop leave it alone', () => {
	const a = fight(['fuel', 'quicksilver']);
	a.foe(260, 60, 1e4).speed = 0;
	a.go(0, 2.4);
	assert.equal(a.stat('fuel'), 0);
	assert(a.stat('quicksilver') > 0 && a.rows().row[3].length > 16);
	a.curl(48);
	assert.equal(a.stat('fuel'), 1);
	assert(a.rows().row[4].length === 1 && a.rows().row[3].length < 6, 'the next line starts from the boots');
	const d = fight(['fuel'], { flask: false });
	d.go(0, 1.5);
	d.dash(1, 0);
	d.run(.3);
	assert.equal(d.stat('fuel'), 1);
	const [, origin, ...path] = d.rows().row[4][0];
	assert.equal(origin, path.length / 2 - 1, 'the fire starts where the dash did');
	const none = fight([], { flask: false });
	none.go(0, 1.5);
	none.curl(48);
	assert.equal(none.rows().row, null);
});

test('#687 A curl in front of eight pursuers sends most of them running, weak bodies fall only at the end', t => {
	const random = Math.random, seeds = 24;
	t.after(() => { Math.random = random; });
	for (const type of ['bat', 'ghoul', 'skel']) {
		let torches = 0;
		for (let seed = 1; seed <= seeds; seed++) {
			Math.random = generator(seed);
			const { room, h, foe, go, curl, run, stat } = fight(['fuel'], { flask: false }), pack = [], at = type + ', seed ' + seed;
			for (let i = 0; i < 8; i++) pack.push(foe(-150 - i % 4 * 30, (i - 4) * 22, 1, type));
			const hp = h.hp;
			go(0, 1);
			curl(48);
			go(0, .6);
			torches += stat('torch');
			const lit = pack.filter(e => e.hold?.key === 'torch');
			assert(lit.length && lit.every(e => !e.dead), at);
			const before = lit.map(e => Math.hypot(e.x - h.x, e.y - h.y));
			run(.2);
			assert(lit.every((e, i) => e.dead || Math.hypot(e.x - h.x, e.y - h.y) > before[i]), at + ': away from the hero');
			run(1.6);
			if (type === 'bat') assert(lit.every(e => e.dead), at);
			assert(h.hp >= hp - 60, at);
			assert(!room.enemies.some(e => e.hold), at);
		}
		// «Most» is more than half of the pack on average: one fight may light three of eight, the usual one lights six.
		assert(torches / seeds > 4, type + ' ' + torches / seeds);
	}
});

test('#687 Fire flares its own pools and burns a boss without moving it, shots fly on', () => {
	const { room, h, foe, go, curl, run, rows, stat } = fight(['fuel']);
	const boss = foe(150, 0, 5, 'ram');
	boss.speed = 0;
	const hp = boss.hp;
	go(0, .3);
	run(.4);
	assert(room.puddles.some(z => z.owner === h));
	const at = [boss.x, boss.y];
	h.weapons.get('flask').t = 1e9;
	run(2);
	const cold = boss.hp;
	for (let i = 0; i < 3; i++) { go(0, .4); curl(48); }
	run(.5);
	assert(stat('fuel') > 0 && boss.hp < cold && cold < hp);
	assert(!boss.hold);
	assert(Math.hypot(boss.x - at[0], boss.y - at[1]) < 60);
	assert.equal(rows().extra?.[0] ?? 0, 0);
});

test('#687 The salamander lives on the drawn loop, leaps to a new one and runs once after a dash', () => {
	const { room, h, foe, go, curl, run, rows, stat, dash } = fight(['fuel', 'alchemistSalamander'], { flask: false });
	go(0, 1.2);
	curl(60);
	let s = rows().extra[0];
	assert.equal(s[2], 1);
	const xs = s.slice(6).filter((_, i) => i % 2 === 0), ys = s.slice(6).filter((_, i) => i % 2);
	assert(Math.max(...xs) - Math.min(...xs) >= 80 && Math.max(...ys) - Math.min(...ys) >= 80);
	go(0, 1.7);
	const e = foe(xs[3], ys[3], 1);
	run(1);
	assert(stat('lizardTorch') >= 1);
	run(1);
	assert(e.dead || e.hold || Math.hypot(e.x - xs[3], e.y - ys[3]) > 40);
	run(3);
	go(0, 1);
	curl(60);
	go(0, 1);
	curl(60);
	s = rows().extra[0];
	assert.equal(s[5], 1, 'jumps from the old loop');
	run(5);
	assert(!rows().extra?.[0]);
	go(0, 1);
	dash(1, 0);
	run(.2);
	assert.equal(rows().extra[0][2], 0);
	run(3);
	assert(!rows().extra?.[0]);
	assert.equal(room.enemies.filter(o => !o.dead && o.hold).length, 0);
	// A hairpin is opened up into a ring.
	const u = fight(['fuel', 'alchemistSalamander'], { flask: false });
	u.go(0, 1.3);
	u.go(180, 1);
	const q = u.rows().extra[0].slice(6), y = q.filter((_, i) => i % 2);
	assert(Math.max(...y) - Math.min(...y) >= 85);
});

test('#687 The client sparkles exactly where the server lights, four pools at most burn high', () => {
	const ready = file => +fs.readFileSync(new URL(file, import.meta.url), 'utf8').match(/READY = (\d+)/)[1];
	assert.equal(ready('./evo-fuel.js'), ready('../public/js/evo-alchemist.js'));
	const short = fight(['fuel'], { flask: false });
	short.go(0, .5);
	short.go(180, .5);
	assert.equal(short.stat('fuel'), 0, 'a step back is not a loop');
	const { room, h, go, run, stat } = fight(['fuel'], { flask: false });
	go(0, .4);
	for (let i = 0; i < 7; i++) room.addPatch(h, h.x + (i - 3) * 30, h.y + 30, 51, 3, 1, 1, room.srcOf('flask'), 0, 'mixture', 15, { wet: true, slow: .1, zk: 5 });
	const fx = keepFx(room);
	const lit = stat('fuel');
	for (let a = 0; a < 500; a += 8) go(a, dt);
	run(.7);
	assert.equal(stat('fuel'), lit + 1);
	const pools = fx.filter(f => f[0] === 'forgefx' && f[2] === 12);
	assert(pools.length > 4 && pools.filter(f => f[6]).length === 4, pools.length + '');
});

test('#687 A fall, a disconnect, the finale and a jump clear the field and let every body go', () => {
	for (const reason of ['down', 'offline', 'finale', 'jump']) {
		const { h, foe, go, curl, run, throwAt, rows } = fight(['fuel', 'alchemistSalamander'], { ally: true });
		const pack = Array.from({ length: 8 }, (_, i) => foe(-60 - i * 9, (i - 4) * 14, 30));
		throwAt();
		h.weapons.get('flask').t = 1e9;
		go(0, 1);
		curl(50);
		assert(pack.some(e => e.hold), reason);
		if (reason === 'down') h.st = 1;
		if (reason === 'offline') h.offline = true;
		if (reason === 'jump') { h.x += 400; h.y += 40; }
		if (reason === 'finale') h.arsenalState.evo.finale = 'old';
		run(.1);
		assert(pack.every(e => e.dead || !e.hold), reason);
		if (reason !== 'down' && reason !== 'offline') { assert(!rows().extra); continue; }
		h.st = 0;
		h.offline = false;
		run(.1);
		assert(!rows().extra && !rows().row);
		go(0, .5);
		assert(rows().row, 'works again after the return');
	}
});

test('#687 Every set of special cards survives twenty seconds of a crowd with dashes', () => {
	const pairs = [['quicksilver', 'gild'], ['fuel', 'alchemistSalamander'], ['alchemistGlass', 'alchemistShatter']];
	assert.deepEqual(Object.keys(evolutionCards).filter(id => evolutionCards[id][7] === 'alchemist').sort(), pairs.flat().sort());
	const sets = [], fired = {};
	for (let n = 0; n < 64; n++) {
		const ids = pairs.flat().filter((_, i) => n >> i & 1);
		if (ids.length <= 4 && pairs.every(([a, b]) => !ids.includes(b) || ids.includes(a))) sets.push(ids);
	}
	assert(sets.length > 15);
	for (const [n, ids] of sets.entries()) {
		const { room, h, foe, go, run, dash } = fight(['teeth', 'special', ...ids], { ally: n % 2 === 0 });
		h.maxHp = h.hp = 1e5;
		for (let t = 0; t < 40; t++) {
			for (let i = 0; i < 3; i++) foe(h.x + Math.cos(t * 2 + i) * 240, h.y + Math.sin(t * 2 + i) * 240, 1 + t / 9, ['ghoul', 'skel', 'bat', 'brute', 'spitter', 'bloater'][(t + i) % 6]);
			if (t === 20) foe(h.x + 260, h.y, 1, 'ram');
			if (t % 6 === 5) { h.dashReadyAt = 0; dash(Math.cos(t), Math.sin(t)); }
			if (t % 8 === 3) run(1.2);
			go(t * 65, .5);
			const r = arsenalRow(h, room);
			const sent = JSON.stringify([r[8] || 0, r[9] || 0]);
			assert(sent.length < 2600 && !sent.includes('null'), ids.join() + ' ' + sent.length);
			room.fx.length = 0;
		}
		assert(room.enemies.every(e => Number.isFinite(e.x + e.y + e.hp) && (e.hold || e.r === e.def.r)), ids.join());
		for (const id of ids) fired[id] = (fired[id] || 0) + (h.arsenalStats[id] || 0);
	}
	// One hero running in circles may miss a chance, all of them together may not.
	for (const id of pairs.flat()) assert(fired[id] > 0, id);
});

// --- #758. The drop, the crossing and the glass
test('#758 The drop hurts everybody it rolls over, from edge to edge of its picture', () => {
	const { h, mob, hit, tick } = arena(['quicksilver']);
	const bodies = [];
	for (let i = 0; i < 9; i++) for (const side of [-1, 1]) bodies.push(mob(230 - i * 22, side * (4 + i % 3 * 12)));
	const rim = mob(120, 0), beside = mob(120, -120);
	rim.y = 37 + .85 * rim.r; // the drop is 37 wide here; the old circle reached only to the half of a body
	hit(260);
	tick(70);
	assert(bodies.every(e => e.hp < e.maxHp), bodies.filter(e => e.hp === e.maxHp).length + ' untouched');
	assert(rim.hp < rim.maxHp);
	assert.equal(beside.hp, beside.maxHp);
	assert(h.arsenalStats.caught === 1);
});

test('#758 Any crossing of the own trace lights it: a tiny curl, a sharp corner, a figure of eight. Dodging does not', () => {
	const shapes = {
		curl: f => { f.go(0, .8); for (let a = 0; a < 400; a += 12) f.go(a, dt); f.go(40, .3); },
		corner: f => { f.go(0, 1); f.go(120, .45); f.go(-100, .8); },
		eight: f => { f.go(45, .6); f.go(180, .5); f.go(-45, .8); },
	};
	for (const [name, walk] of Object.entries(shapes)) {
		const f = fight(['fuel'], { flask: false });
		walk(f);
		assert(f.stat('fuel') >= 1, name);
	}
	const f = fight(['fuel'], { flask: false });
	for (let i = 0; i < 12; i++) f.go(i % 2 ? 70 : -70, .3);
	for (let i = 0; i < 4; i++) { f.go(0, .2); f.go(180, .2); f.go(0, .4); }
	assert.equal(f.stat('fuel'), 0, 'dodging');
});

const glassy = f => f.room.enemies.filter(e => !e.dead && e.glassUntil > f.room.time);
const bitOf = (f, e) => f.room.enemyState(e) & (ST.glass | ST.stun);

test('#758 В сцене лобби склянка созревает, а толпа стекленеет и разлетается на осколки', async t => {
	const { scenes } = await import('../../pm/reels/scenes.mjs');
	const scene = scenes.alchemistGlass;
	t.mock.method(Math, 'random', generator(scene.seed ?? 709));
	const f = fight(scene.cards);
	[f.h.x, f.h.y] = scene.place.map((v, i) => v + scene.from[i]);
	for (const [x, y, type, hp] of scene.foes) f.foe(scene.place[0] + x, scene.place[1] + y, hp, type);
	const stages = new Set();
	let flight = false, glass = 0;
	for (let i = -scene.warm * TICK_HZ; i < scene.length * TICK_HZ; i++) {
		const at = i / TICK_HZ;
		const keys = scene.hand.find(([from, to]) => at >= from && at < to)?.[2] ?? '';
		const dx = Number(keys.includes('D')) - Number(keys.includes('A'));
		const dy = Number(keys.includes('S')) - Number(keys.includes('W'));
		if (at < scene.attack[0]) f.w.t = .05;
		if (dx || dy) f.go(Math.atan2(dy, dx) * 180 / Math.PI, dt);
		else f.run(dt);
		if (i < 0) continue;
		const extra = f.rows().extra;
		const since = extra?.[3]?.[0];
		if (since && !flight) {
			const age = f.room.time - since / 100;
			stages.add([.5, 1.1, 1.8].filter(s => age >= s).length);
		}
		if (extra?.[4]?.[6] === 3) flight = true;
		if (!glass && f.stat('glazed')) glass = glassy(f).length;
	}
	assert.deepEqual([...stages], [0, 1, 2, 3]);
	assert(flight);
	assert(glass >= 15);
	assert(f.stat('rung') > 0);
	t.diagnostic(`Заряд 1–3, застекленело при броске ${glass}, разбитий с цепочкой ${f.stat('rung')}`);
});

// Stands for so long, then makes a step: the flask flies.
const throwAfter = (f, seconds, more = .5) => { f.run(seconds); f.go(Math.PI / 2, .1); f.run(more); };

test('#758 A flask ripens while the hero stands; the first step throws it into the thickest place, a short stop throws nothing', () => {
	const f = fight(['alchemistGlass'], { flask: false });
	const lone = f.foe(-150, 0, 1e4), pack = [[200, 0], [220, 20], [215, -25], [240, 5]].map(q => f.foe(...q, 1e4));
	for (const e of [lone, ...pack]) e.speed = 0;
	throwAfter(f, .3);
	assert.equal(f.stat('alchemistGlass'), 0);
	f.run(.7);
	assert(f.rows().extra[3][0] > 0, 'it ripens in the hand');
	f.go(Math.PI / 2, .1);
	assert.equal(f.rows().extra[4].length, 7, 'it flies');
	f.run(.4);
	assert.equal(f.stat('alchemistGlass'), 1);
	assert.deepEqual(new Set(glassy(f)), new Set(pack));
	for (const e of pack) assert.equal(bitOf(f, e), ST.glass, 'a state of the snapshot, a page after F5 sees it too');
	assert.equal(f.h.evoHeld?.size ?? 0, 0, 'glass takes no place of the led ones');
});

test('#758 The longer he stands, the more bodies turn into glass, never more than the limit', () => {
	const caught = seconds => {
		const f = fight(['alchemistGlass'], { flask: false });
		for (let i = 0; i < 63; i++) f.foe(60 + (i % 9) * 36, (Math.floor(i / 9) - 3) * 40, 1e4).speed = 0;
		throwAfter(f, seconds, .42);
		return f.stat('glazed');
	};
	const [a, b, c] = [.6, 1.2, 1.9].map(caught);
	assert(a > 0 && a < b && b <= c, `${a} ${b} ${c}`);
	assert.equal(c, 24);
});

test('#758 Any blow, an ally\'s too, breaks one; the shards ring through the glass and hurt the neighbours', () => {
	const f = fight(['alchemistGlass'], { ally: true, flask: false });
	const pack = [[200, 0], [230, 0], [260, 0], [300, 0]].map(q => f.foe(...q, 1e4)), beside = f.foe(185, -74, 1e4), far = f.foe(200, 260, 1e4);
	for (const e of [...pack, beside, far]) e.speed = 0;
	throwAfter(f, .7, .45);
	assert.equal(glassy(f).length, 4);
	const hp = [...pack, beside, far].map(e => e.hp);
	f.room.hurtEnemy(pack[0], 5, f.b, { weapon: 'x', tags: [] });
	assert.equal(pack[0].hp, hp[0], 'fresh glass is firm, the blow is remembered');
	assert.equal(glassy(f).length, 4);
	f.run(1.2);
	assert.equal(glassy(f).length, 0);
	assert.equal(f.stat('rung'), 4);
	pack.forEach((e, i) => assert(e.hp < hp[i]));
	assert(beside.hp < hp[4] && far.hp === hp[5]);
	assert.equal(f.stat('alchemistShatter'), 0);
});

test('#758 Untouched glass lets go; frozen bodies do not bite and do not walk', () => {
	const f = fight(['alchemistGlass'], { flask: false });
	const e = f.foe(150, 0, 1e4);
	throwAfter(f, .7, .45);
	assert.equal(glassy(f).length, 1);
	const at = [e.x, e.y], hp = f.h.hp;
	f.h.x = e.x; f.h.y = e.y; f.h.iframes = 0;
	f.run(1);
	assert.deepEqual([e.x, e.y], at);
	assert.equal(f.h.hp, hp);
	f.run(3.2);
	assert.equal(glassy(f).length, 0);
	assert.equal(f.stat('rung'), 0);
	assert(!(e.stunT > f.room.time));
});

test('#758 Bosses and elites crack and are hurt, they neither stop nor look stopped', () => {
	const f = fight(['alchemistGlass'], { flask: false });
	const boss = f.foe(200, 0, 1e4, 'ram'), elite = f.foe(230, 30, 1e4);
	elite.elite = true;
	const hp = [boss.hp, elite.hp];
	throwAfter(f, 1.2, .5);
	[boss, elite].forEach((e, i) => { assert(e.hp < hp[i]); assert.equal(bitOf(f, e), 0); assert(!(e.stunT > f.room.time)); });
});

test('#758 With the development the shards make new glass, three steps deep and sixteen bodies at most', () => {
	const f = fight(['alchemistGlass', 'alchemistShatter'], { flask: false });
	const row = Array.from({ length: 40 }, (_, i) => f.foe(150 + i * 45, 0, 1e5));
	for (const e of row) e.speed = 0;
	throwAfter(f, .7, .45);
	const first = f.stat('glazed');
	f.room.hurtEnemy(glassy(f)[0], 5, f.h, { weapon: 'x', tags: [] });
	f.run(5);
	const more = f.stat('alchemistShatter');
	assert(more > 0 && more <= 16, String(more));
	assert.equal(f.stat('rung'), first + more);
	assert.equal(glassy(f).length, 0, 'it ends by itself');
	const g = fight(['alchemistGlass', 'alchemistShatter'], { flask: false });
	for (let i = 0; i < 90; i++) g.foe(120 + (i % 15) * 26, (Math.floor(i / 15) - 3) * 26, 1e5).speed = 0;
	throwAfter(g, 1.9, .45);
	g.room.hurtEnemy(glassy(g)[0], 5, g.h, { weapon: 'x', tags: [] });
	g.run(5);
	assert.equal(g.stat('alchemistShatter'), 16);
});

test('#758 A blow taken by fresh glass is not lost, it comes back when the glass rings', () => {
	const hurt = blow => {
		const f = fight(['alchemistGlass'], { ally: true, flask: false }), e = f.foe(200, 0, 1e4);
		e.speed = 0;
		throwAfter(f, .7, .45);
		f.room.hurtEnemy(e, blow, f.b, { weapon: 'x', tags: [], raw: true });
		f.run(1.2);
		assert.equal(f.stat('rung'), 1);
		return 1e4 - e.hp;
	};
	assert(hurt(905) - hurt(5) > 899);
});

for (const reason of ['падение', 'обрыв связи', 'выход']) {
	test(`#758 Досрочное освобождение возвращает удар союзнику один раз: ${reason}`, () => {
		const f = fight(['alchemistGlass', 'alchemistShatter'], { ally: true, flask: false });
		const e = f.foe(200, 0, 1e4);
		e.speed = 0;
		throwAfter(f, .7, .45);
		const near = f.foe(225, 0, 1e4);
		near.speed = 0;
		const src = { weapon: 'bolt', raw: true, tags: [] };
		const hp = e.hp;
		f.room.hurtEnemy(e, 905, f.b, src);
		assert.equal(e.hp, hp);
		if (reason === 'падение') f.room.downHero(f.h, 'ghoul');
		if (reason === 'обрыв связи') f.room.setOffline(f.h.pid, true);
		if (reason === 'выход') f.room.removePlayer(f.h.pid);
		// При выходе участника комната пересчитывает здоровье врагов под новый состав.
		const remaining = e.hp, beside = near.hp;
		f.run(.15);
		assert.equal(f.room.state, 'play');
		assert.equal(e.glass, null);
		assert.equal(f.b.dmgBy.bolt, 905);
		f.run(1.2);
		assert.equal(f.b.dmgBy.bolt, 905);
		assert.equal(e.hp, remaining - 905);
		assert.equal(near.hp, beside);
		assert.equal(f.stat('rung'), 0);
		assert.equal(f.stat('alchemistShatter'), 0);
	});
}

test('#758 После двенадцатого удара раскол сохраняет героя и оружие каждого вклада', () => {
	const f = fight(['alchemistGlass'], { ally: true, flask: false });
	const e = f.foe(200, 0, 1e4);
	e.speed = 0;
	throwAfter(f, .7, .45);
	const hp = e.hp;
	const bolt = { weapon: 'bolt', raw: true, tags: [] };
	const whip = { weapon: 'whip', raw: true, tags: [] };
	for (let i = 0; i < 12; i++) f.room.hurtEnemy(e, 1, f.h, bolt);
	f.room.hurtEnemy(e, 905, f.b, bolt);
	f.room.hurtEnemy(e, 17, f.b, whip);
	f.room.hurtEnemy(e, 33, f.h, whip);
	assert.equal(e.hp, hp);
	f.run(1.2);
	assert.equal(f.stat('rung'), 1);
	assert.deepEqual([f.h.dmgBy.bolt, f.b.dmgBy.bolt, f.b.dmgBy.whip, f.h.dmgBy.whip], [12, 905, 17, 33]);
});

test('#758 У двух перекрывающихся бросков свой предел целей и глубины', () => {
	const { room, h, mob, tick } = arena(['alchemistGlass', 'alchemistShatter']);
	const toss = () => { tick(22); h.x++; tick(14); };
	const hit = e => room.hurtEnemy(e, 1, h, { weapon: 'bolt', raw: true, tags: [] });
	const roots = Array.from({ length: 5 }, () => mob(200));
	toss();
	assert(roots.every(e => e.glass));
	// Разводим пять исходных целей: четыре раскола наберут 16, пятый ждёт второго броска.
	for (const [i, e] of roots.entries()) e.x = 800 + i * 200;
	const groups = roots.map(e => Array.from({ length: 4 }, (_, i) => mob(e.x + 10 + i)));
	for (const e of roots.slice(0, 4)) hit(e);
	tick(26);
	assert(groups.slice(0, 4).flat().every(e => e.glass));
	assert.equal(h.arsenalStats.alchemistShatter, 16);
	tick(20);
	const second = mob(200);
	toss();
	assert.equal(h.arsenalStats.alchemistGlass, 2);
	assert(second.glass && roots[4].glass);
	hit(roots[4]);
	tick();
	assert(groups[4].every(e => !e.glass), 'второй бросок не пополнил первый');
	assert.equal(h.arsenalStats.alchemistShatter, 16);
	// По одной свежей цели впереди каждого звена. Позади осколки тоже могут попасть в соседей.
	const line = [1, 2, 3, 4].map(i => mob(second.x + i * 70));
	hit(second);
	tick(25);
	assert.equal(line[0].glass?.gen, 1);
	tick(17);
	assert.equal(line[1].glass?.gen, 2);
	tick(17);
	assert.equal(line[2].glass?.gen, 3);
	tick(17);
	assert(!line[3].glass && line[3].hp < line[3].maxHp, 'четвёртая цель получила только урон');
});

test('#758 A body that dies in glass still breaks and hurts the neighbour', () => {
	const f = fight(['alchemistGlass'], { flask: false }), a = f.foe(200, 0, 1e4), b = f.foe(240, 0, 1e4);
	a.speed = b.speed = 0;
	throwAfter(f, .7, .45);
	f.run(.8);
	const hp = b.hp;
	f.room.hurtEnemy(a, 1e6, f.h, { weapon: 'x', tags: [], raw: true });
	assert(a.dead);
	f.run(.3);
	assert.equal(f.stat('rung'), 2);
	assert(b.hp < hp);
});

test('#758 Nobody stays in glass without the one who threw it: a fall, a disconnect, the finale and a jump let go', () => {
	for (const reason of ['down', 'offline', 'finale', 'jump']) {
		const f = fight(['alchemistGlass', 'alchemistShatter'], { ally: true, flask: false });
		const pack = [[200, 0], [230, 0], [215, 30]].map(q => f.foe(...q, 1e4));
		for (const e of pack) e.speed = 0;
		throwAfter(f, .7, .45);
		assert.equal(glassy(f).length, 3, reason);
		if (reason === 'down') f.h.st = 1;
		if (reason === 'offline') f.h.offline = true;
		if (reason === 'jump') { f.h.x += 400; f.h.y += 40; }
		if (reason === 'finale') f.h.arsenalState.evo.finale = 'old';
		f.run(.3);
		assert.equal(glassy(f).length, 0, reason);
		assert.equal(f.room.glass.size, 0, reason);
		for (const e of pack) assert(!(e.stunT > f.room.time) && !e.glass, reason);
	}
});

test('#758 A second flask on the same bodies glazes nobody twice', () => {
	const f = fight(['alchemistGlass'], { flask: false });
	const pack = Array.from({ length: 6 }, (_, i) => f.foe(200 + i * 20, 0, 1e4));
	for (const e of pack) e.speed = 0;
	throwAfter(f, 1.2, .45);
	assert.equal(glassy(f).length, 6);
	throwAfter(f, .7, .45);
	// The second flask falls on what is glass already: nothing is glazed twice.
	assert.equal(f.stat('glazed'), 6);
	assert.equal(new Set(f.h.arsenalState.evo.flask.bodies).size, f.room.glass.size);
});

test('#758 Блик на склянке отмечает каждую ступень и гаснет при выходе из стойки', async () => {
	const hooks = registerHooks({
		resolve(name, context, next) {
			return next(name.startsWith('/shared/') ? new URL('../public' + name, import.meta.url).href : name, context);
		},
	});
	const { draw } = await import('../public/js/evo-alchemist.js').finally(() => hooks.deregister());
	const flashes = [];
	const ctx = {
		save() {}, restore() {}, translate() {}, rotate() {},
		drawImage(img, sx, sy, sw, sh, dx, dy, width) { flashes.push(width); },
	};
	const renderer = { sprites: { get: id => id === 'evo_alchemist_sparkle' ? { img: {}, cw: 32, ch: 32 } : null } };
	const game = {};
	function widthAt(age, charge = [100, 0, 0]) {
		flashes.length = 0;
		draw({ ctx, renderer, game, extra: [0, [], [], charge, 0], layer: 'front', tm: 1 + age,
			x: 0, y: 0, events: [], own: true, row: [] });
		return flashes.slice();
	}
	for (const [at, width] of [[.5, 28], [1.1, 36], [1.8, 44]]) {
		assert.deepEqual(widthAt(at - .01), []);
		assert.deepEqual(widthAt(at + .01), [width]);
		assert.deepEqual(widthAt(at + .31), []);
	}
	assert.deepEqual(widthAt(1.81, [0, 3, 500]), []);
	assert.deepEqual(widthAt(1.81, 0), []);
});
