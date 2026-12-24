import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { Room } from './game.js';
import { ST, TICK_HZ } from '../public/shared/content.js';
import { gearOf } from '../public/shared/arsenal.js';
import { tickArsenal, arsenalRow } from './arsenal-combat.js';
import { land, pour } from './evo-alchemist.js';
import { requestDash } from './mobility.js';
import { draw } from '../public/js/evo-alchemist.js';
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
	room.events.next = room.nextEliteT = room.nextInvasionT = Infinity;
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

test('#687 A curl in front of eight pursuers sends most of them running, weak bodies fall only at the end', () => {
	for (const type of ['bat', 'ghoul', 'skel']) {
		const { room, h, foe, go, curl, run, stat } = fight(['fuel'], { flask: false }), pack = [];
		for (let i = 0; i < 8; i++) pack.push(foe(-150 - i % 4 * 30, (i - 4) * 22, 1, type));
		const hp = h.hp;
		go(0, 1);
		curl(48);
		go(0, .6);
		assert(stat('torch') >= 4, type + ' ' + stat('torch'));
		const lit = pack.filter(e => e.hold?.key === 'torch');
		assert(lit.length && lit.every(e => !e.dead));
		const before = lit.map(e => Math.hypot(e.x - h.x, e.y - h.y));
		run(.2);
		assert(lit.every((e, i) => e.dead || Math.hypot(e.x - h.x, e.y - h.y) > before[i]), 'away from the hero');
		run(1.6);
		if (type === 'bat') assert(lit.every(e => e.dead));
		assert(h.hp >= hp - 60);
		assert(!room.enemies.some(e => e.hold));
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
		const { h, foe, go, curl, run, throwAt, rows } = fight(['fuel', 'alchemistReaction', 'alchemistSalamander'], { ally: true });
		const pack = Array.from({ length: 8 }, (_, i) => foe(-60 - i * 9, (i - 4) * 14, 30));
		throwAt();
		h.weapons.get('flask').t = 1e9;
		go(0, 1);
		curl(50);
		assert(pack.some(e => e.hold) && rows().extra[3].length, reason);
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
	const pairs = [['quicksilver', 'gild'], ['fuel', 'alchemistSalamander'], ['alchemistReaction', 'alchemistChain']];
	assert.deepEqual(Object.keys(evolutionCards).filter(id => evolutionCards[id][7] === 'alchemist').sort(), pairs.flat().sort());
	const sets = [], fired = {};
	for (let n = 0; n < 64; n++) {
		const ids = pairs.flat().filter((_, i) => n >> i & 1);
		if (ids.length <= 4 && pairs.every(([a, b]) => !ids.includes(b) || ids.includes(a))) sets.push(ids);
	}
	assert(sets.length > 15);
	for (const [n, ids] of sets.entries()) {
		const { room, h, foe, go, dash } = fight(['teeth', 'special', ...ids], { ally: n % 2 === 0 });
		h.maxHp = h.hp = 1e5;
		for (let t = 0; t < 40; t++) {
			for (let i = 0; i < 3; i++) foe(h.x + Math.cos(t * 2 + i) * 240, h.y + Math.sin(t * 2 + i) * 240, 1 + t / 9, ['ghoul', 'skel', 'bat', 'brute', 'spitter', 'bloater'][(t + i) % 6]);
			if (t === 20) foe(h.x + 260, h.y, 1, 'ram');
			if (t % 6 === 5) { h.dashReadyAt = 0; dash(Math.cos(t), Math.sin(t)); }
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

// --- #758. The drop, the crossing and the reaction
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

// Pools of the given places without waiting for the flasks.
const spread = (f, spots, r = 51) => {
	for (const [x, y] of spots) {
		const z = f.room.addPatch(f.h, x, y, r, .01, 1, 1, f.room.srcOf('flask'), 0, 'mixture', 99, { wet: true, slow: .18, zk: 5 });
		land({ room: f.room, h: f.h, kind: 'main', s: f.h.arsenalState, b: f.h.arsenal, src: f.room.srcOf('flask'), area: 1, power: 20 }, null, z, 20);
	}
	f.run(2 * dt);
};

test('#758 The flasks leave lees by themselves, they wait for the next dash and hurt nobody', () => {
	const f = fight(['alchemistReaction']), e = f.foe(170, 0, 1e4);
	e.speed = 0;
	f.run(6);
	assert(f.rows().extra[3].length >= 4);
	f.w.t = 1e9;
	f.run(2);
	const hp = e.hp;
	f.run(4);
	assert(f.rows().extra[3].length >= 4, 'still there');
	assert.equal(e.hp, hp);
	assert(!(e.dragT > f.room.time) && !(e.markT > f.room.time));
	f.run(7);
	assert.equal(f.rows().extra, null);
	const plain = fight([]);
	plain.foe(170, 0, 1e4).speed = 0;
	plain.run(4);
	assert.equal(plain.rows().extra, null);
});

test('#758 A dash through the pools boils them: a splash, a slow and more damage from everybody, then it wears off', () => {
	const f = fight(['alchemistReaction'], { ally: true, flask: false });
	spread(f, [[90, 0], [90, 400]]);
	const e = f.foe(100, 20, 1e4), boss = f.foe(80, -20, 1e3, 'ram'), far = f.foe(90, 400, 1e4);
	for (const o of [e, boss, far]) { o.speed = 0; o.dcd = o.bcd = 1e9; }
	const loss = (o, h) => { const hp = o.hp; f.room.hurtEnemy(o, 10, h, { weapon: 'x', tags: [] }); return hp - o.hp; };
	const before = loss(e, f.b), was = e.hp;
	f.dash(1, 0);
	f.run(.4);
	assert.equal(f.stat('alchemistReaction'), 1);
	assert(e.hp < was, 'the splash');
	assert.equal(f.rows().extra[4].length, 5);
	assert.equal(f.rows().extra[3].length, 4, 'the far pool stays, the boiled one is spent');
	assert(e.dragT > f.room.time && !(boss.dragT > f.room.time));
	for (const o of [e, boss]) assert(Math.abs(loss(o, f.b) / before - 1.25) < 1e-6);
	assert(Math.abs(loss(far, f.b) - before) < 1e-6);
	f.run(4.4);
	assert(Math.abs(loss(e, f.b) / before - 1.25) < 1e-6);
	f.run(2.2);
	assert(Math.abs(loss(e, f.b) - before) < 1e-6);
	assert(!(e.dragT > f.room.time));
	assert(f.b.support !== undefined && f.h.supportDamage > 0, 'the help is credited');
});

test('#758 One splash for a dash, several clouds do not add up', () => {
	const hurt = spots => {
		const f = fight(['alchemistReaction'], { flask: false });
		spread(f, spots);
		const e = f.foe(100, 0, 1e4);
		e.speed = 0;
		const hp = e.hp;
		f.dash(1, 0);
		f.run(.5);
		return [hp - e.hp, e.markMul];
	};
	assert.deepEqual(hurt([[100, 0]]), hurt([[70, 0], [115, 20], [100, -45]]));
});

test('#758 An escape is enough: the reagent runs back to the pools under the chase, nobody has to be jumped through', () => {
	const f = fight(['alchemistReaction'], { flask: false });
	spread(f, [[-60, 90], [-190, 0], [-150, -120], [-700, 0]]);
	const chase = [f.foe(-190, 10, 1e4), f.foe(-150, -110, 1e4)];
	for (const e of chase) e.speed = 0;
	const hp = chase.map(e => e.hp);
	f.dash(1, 0);
	const { extra } = f.rows();
	assert.equal(extra[6].length, 14, 'two streams');
	assert.deepEqual(new Set([extra[6][2], extra[6][9]]), new Set([-190, -150]), 'those with the chase in them, not the nearest empty one');
	f.run(.15);
	assert.equal(f.stat('alchemistReaction'), 0, 'it is still on its way');
	f.run(.5);
	assert.equal(f.stat('alchemistReaction'), 2);
	assert(f.h.x > 150);
	chase.forEach((e, i) => assert(e.hp < hp[i] && e.dragT > f.room.time));
	assert.equal(f.rows().extra[3].length, 8, 'the others wait for the next dash');
});

test('#758 Empty pools behind boil as well, with none near the dash is only a dash', () => {
	const f = fight(['alchemistReaction'], { flask: false });
	spread(f, [[-200, 60]]);
	f.dash(1, 0);
	f.run(.7);
	assert.equal(f.stat('alchemistReaction'), 1);
	const g = fight(['alchemistReaction'], { flask: false });
	spread(g, [[-600, 0], [260, 200]]);
	g.dash(1, 0);
	assert.equal(g.rows().extra[5], 0);
	assert.deepEqual(g.rows().extra[6], []);
	g.run(1);
	assert.equal(g.stat('alchemistReaction'), 0);
	assert.equal(g.stat('reactionDash'), 0);
});

test('#758 A flask that lands on the pool while the stream is on its way does not rob it', () => {
	const f = fight(['alchemistReaction'], { flask: false });
	spread(f, [[-200, 0]]);
	f.dash(1, 0);
	spread(f, [[-190, 12]]);
	f.run(.7);
	assert.equal(f.stat('alchemistReaction'), 1);
	assert.equal(f.rows().extra[3].length, 0);
});

test('#758 With the development one touched pool sets off the whole row, a gap stops it, new flasks are not caught', () => {
	const spots = [[90, 0], [90, 180], [90, 360], [90, 700]];
	const one = fight(['alchemistReaction'], { flask: false }), all = fight(['alchemistReaction', 'alchemistChain'], { flask: false });
	for (const f of [one, all]) { spread(f, spots); f.dash(1, 0); f.run(1); }
	assert.equal(one.rows().extra[4].length / 5, 1);
	assert.equal(all.rows().extra[4].length / 5, 3);
	assert.equal(all.stat('alchemistChain'), 2);
	assert.equal(all.rows().extra[3].length / 4, 1);
	spread(all, [[200, 360]]);
	all.run(1);
	assert.equal(all.rows().extra[4].length / 5, 3);
});

test('#758 The fire of the trace bursts the vapour once and leaves it standing', () => {
	const f = fight(['fuel', 'alchemistReaction'], { flask: false });
	f.go(0, 1.4);
	spread(f, [[f.h.x - 30, 40]]);
	const e = f.foe(f.h.x - 40, 80, 1e4);
	e.speed = 0;
	f.dash(1, 0);
	f.run(.8);
	assert.equal(f.stat('fuel'), 1);
	assert.equal(f.stat('vapourFire'), 1);
	assert.equal(f.rows().extra[4].length, 5);
});


test('#758 The weakened are marked by the server: outside the vapour, for a page that has just come, for a boss; nobody is held', () => {
	const f = fight(['alchemistReaction'], { flask: false });
	spread(f, [[90, 0]]);
	const e = f.foe(100, 20, 1e4), boss = f.foe(80, -20, 1e3, 'ram'), far = f.foe(90, 500, 1e4);
	for (const o of [e, boss, far]) { o.speed = 0; o.dcd = o.bcd = 1e9; }
	const seen = o => f.room.enemyState(o) & (ST.acid | ST.mark);
	assert.equal(seen(e), 0);
	f.dash(1, 0);
	f.run(.4);
	assert.deepEqual([e, boss, far].map(seen), [ST.acid, ST.acid, 0]);
	assert(!e.hold && !boss.hold, 'the vapour takes no place of those who are held');
	e.x += 600;
	f.room.rebuildGrid();
	f.run(1);
	assert.equal(seen(e), ST.acid, 'he has left the cloud and is still weak');
	assert(e.markT > f.room.time);
	f.run(.8);
	assert.equal(seen(e), 0);
	assert(!(e.markT > f.room.time));
	assert.equal(seen(boss), ST.acid, 'the cloud is still there');
});

test('#758 The pools and the vapour are drawn on every side of the map', () => {
	const seen = [], ctx = new Proxy({ globalAlpha: 1 }, {
		get: (o, k) => k in o ? o[k] : (...q) => { if (k === 'drawImage') seen.push(q[1]); },
		set: (o, k, v) => { o[k] = v; return true; },
	});
	const sprites = { ready: true, get: () => ({ img: {}, cw: 32, ch: 32, frames: 8, ax: 16, ay: 16 }) };
	for (let x = -400; x <= 400; x += 37) for (const tm of [3, 3.2, 3.4]) for (const layer of ['ground', 'front']) {
		draw({
			ctx, renderer: { sprites }, game: { me: 1, dashRemaining: () => 0, enemyPos: () => null }, row: [1], state: null, prev: null,
			extra: [0, [], [], [x, -x, 51, 900], [x, x, 69, 200, 900], [x, 0, x + 170, 0, 280, 900], [x, 0, x - 200, 90, 280, 310, 900]], t: 0, tm, layer, events: [], own: true, x, y: 0,
		});
	}
	assert(seen.length > 100);
	assert(seen.every(q => q >= 0 && Number.isInteger(q)), 'a frame outside the sheet is not drawn at all');
});
