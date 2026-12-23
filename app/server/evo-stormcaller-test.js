// #687: the rope, the cloud and the troika of the storm caller, all through a real room.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Room } from './game.js';
import { arsenalRow } from './arsenal-combat.js';
import { gearOf, generator } from '../public/shared/arsenal.js';
import { TICK_HZ } from '../public/shared/content.js';
import { POSE } from './evo-stormcaller-kit.js';

const dt = 1 / TICK_HZ;
const PAIRS = [['stormcallerBow', 'stormcallerSparrows'], ['stormcallerCloud', 'stormcallerRain'], ['stormcallerTroika', 'stormcallerQueue']];

function arena(cards = [], { ally = null, waves = false, at = 10 } = {}) {
	const room = new Room('GROZA', () => {}, { smithy: true, forgeItems: true, forgeLevels: true });
	room.addPlayer(1, 'A', 'stormcaller');
	if (ally) room.addPlayer(2, 'B', ally);
	assert(room.start());
	if (!waves) room.spawn = () => {};
	room.events.next = room.nextEliteT = room.nextInvasionT = Infinity;
	room.peaks = [];
	room.bossAt = [];
	room.addXp = () => {};
	room.enemies.length = 0;
	room.time = at;
	const h = room.heroes.get(1), mate = room.heroes.get(2);
	h.maxHp = h.hp = 5000;
	h.arsenal = gearOf(['teeth', 'special', ...cards]);
	h.mods.critChance = 0;
	if (mate) {
		mate.maxHp = mate.hp = 5000;
		mate.x = h.x + 900;
	}
	const foe = (x, y, type = 'ghoul', hp = 1e4) => {
		const e = room.spawnEnemy(type, [h], 1, [h.x + x, h.y + y]);
		e.hp = e.maxHp = hp;
		room.rebuildGrid();
		return e;
	};
	const seen = [], gather = () => { for (const f of fx) if (!seen.includes(f)) seen.push(f); };
	// The room drops its events with every snapshot, sometimes inside the very tick that made them.
	let fx = room.fx;
	Object.defineProperty(room, 'fx', { get: () => fx, set: v => { gather(); fx = v; } });
	// Walks for `s` seconds. `way` is a direction or a function of the time that gives one.
	const go = (s, way, each) => {
		for (let i = 0; i < Math.round(s * TICK_HZ); i++) {
			const v = typeof way === 'function' ? way(i * dt) : way;
			if (v && h.st === 0) {
				const l = Math.hypot(v[0], v[1]) || 1;
				h.x += v[0] / l * 160 * dt;
				h.y += v[1] / l * 160 * dt;
				h.movedT = room.time;
			}
			room.tick(dt);
			gather();
			each?.(i);
		}
	};
	const cast = () => {
		h.weapons.get('lightning').t = 0;
		room.tick(dt);
	};
	let request = 0;
	const dash = (x = 1, y = 0) => room.handle(1, { t: 'dash', x, y, run: room.runLog.id, request: ++request, expiresAt: Date.now() + 1400 });
	const stat = id => h.arsenalStats?.[id] ?? 0;
	const extra = () => arsenalRow(h, room)[9];
	const poses = () => { const q = extra()?.[3] || [], out = []; for (let i = 0; i < q.length; i += 4) out.push(q[i + 1]); return out; };
	return { room, h, mate, foe, go, cast, dash, stat, extra, poses, seen, kinds: () => seen.filter(f => f[0] === 'forgefx').map(f => f[2]) };
}
// Her usual bolts would shoot the targets first: here they only wake the moves up.
const quiet = a => {
	a.foe(150, 0);
	a.cast();
	a.h.weapons.get('lightning').t = 1e9;
	a.go(.6);
	a.room.enemies.length = a.seen.length = 0;
	a.room.rebuildGrid();
	a.h.arsenalStats = {};
};

test('#687 Without the cards nothing of the three moves appears, the usual lightning still works', () => {
	const a = arena();
	const foes = [80, 145, 210].map(x => a.foe(x, 0));
	a.cast();
	a.go(.6);
	assert(foes.every(e => e.hp < e.maxHp));
	assert.equal(a.extra() || null, null);
	assert.equal(a.stat('teeth'), 1);
	assert.equal(a.stat('special'), 1);
	assert.deepEqual(a.kinds().filter(k => k >= 10), []);
});

test('#687 The cards leave the main lightning as strong as it was', () => {
	const hurt = cards => {
		const a = arena(cards);
		const foes = [80, 145, 210].map(x => a.foe(x, 0));
		a.cast();
		return foes.map(e => Math.round(e.maxHp - e.hp));
	};
	for (const cards of [PAIRS[0], PAIRS[1], PAIRS[2]]) assert.deepEqual(hurt(cards), hurt([]));
});

test('#687 Скакалка: a straight run only trails the rope, a swerve makes the pack jump and sit down', () => {
	const a = arena(['stormcallerBow']);
	quiet(a);
	const q = a.h.arsenalState.stormcallerBow;
	assert(q);
	Object.assign(q, { x: a.h.x - 240, y: a.h.y, hop: null });
	const foes = [-60, -90, -130].map(x => a.foe(x, 30));
	const keep = () => foes.forEach((e, i) => { if (!e.hold) { e.x = a.h.x - 60 - i * 35; e.y = 30; } });
	a.go(.35, [1, 0], keep);
	assert.equal(a.stat('stormcallerBow'), 0, 'straight: nobody jumps');
	assert.equal(a.extra()[0][2], 0, 'the rope is dim');
	const hp = a.h.hp;
	a.go(.45, [0, 1], () => {});
	assert(a.stat('stormcallerBow') >= 2, 'the swerve takes them');
	assert(a.poses().every(p => p === POSE.hop));
	assert(foes.filter(e => e.hold).length >= 2);
	assert.equal(a.h.hp, hp);
	a.go(2.2, [0, 1]);
	assert(foes.every(e => !e.hold), 'and lets them go');
	assert(foes.every(e => e.hp < e.maxHp || e.dead));
});

test('#687 Скакалка: the whip reaches the pack that runs beside the rope, white only while it hits', () => {
	for (const side of [70, -70]) {
		const a = arena(['stormcallerBow']);
		quiet(a);
		const q = a.h.arsenalState.stormcallerBow;
		a.go(.8, [1, 0]);
		Object.assign(q, { x: a.h.x - 240, y: a.h.y, hop: null, sat: a.room.time });
		const foes = [-70, -105, -140, -175].map(x => a.foe(x, side));
		foes.forEach(e => { e.stuckAt = { x: e.x, y: e.y }; });
		const stay = () => foes.forEach(e => { if (!e.hold) Object.assign(e, e.stuckAt); });
		a.go(.2, [1, 0], stay);
		assert.equal(a.stat('stormcallerBow'), 0);
		assert.equal(a.extra()[0][2], 0);
		// Away from them for one side, towards them for the other: the same answer.
		a.go(.6, [0, 1], stay);
		assert(a.stat('stormcallerBow') >= 3, side + ': ' + a.stat('stormcallerBow'));
		assert(a.extra()[0][5] > 0 || a.stat('stormcallerBow') === 4);
		a.go(1, [0, 1]);
		assert.equal(a.extra()[0][2], 0, 'blue again');
	}
	// The first tick of the crack has no belly yet: those far on the other side stay on their feet.
	const f = arena(['stormcallerBow']);
	quiet(f);
	f.go(.8, [1, 0]);
	Object.assign(f.h.arsenalState.stormcallerBow, { x: f.h.x - 240, y: f.h.y, hop: null, sat: f.room.time });
	const near = [-80, -120, -160].map(x => f.foe(x, 60)), far = [-80, -120, -160].map(x => f.foe(x, -170));
	const all = [...near, ...far].map(e => [e, e.x, e.y]), fell = new Set();
	f.go(.6, [0, 1], () => { for (const [e, x, y] of all) if (e.hold) fell.add(e); else Object.assign(e, { x, y }); });
	assert(near.filter(e => fell.has(e)).length >= 2, 'the near side falls');
	assert.equal(far.filter(e => fell.has(e)).length, 0, 'the far side stands');
	const b = arena(['stormcallerBow']);
	quiet(b);
	b.go(4, t => (t % 1 < .5 ? [1, 0] : [0, 1]), () => assert.equal(b.extra()[0][2], 0, 'nobody around: never white'));
});

test('#687 Скакалка: the rope puts out spit as it did before', () => {
	const a = arena(['stormcallerBow']);
	quiet(a);
	const q = a.h.arsenalState.stormcallerBow;
	Object.assign(q, { x: a.h.x + 200, y: a.h.y, hop: null });
	a.go(.1);
	// The spit flies over the post straight at her.
	const from = a.foe(290, 0, 'spitter', 1e6), at = { x: from.x, y: from.y };
	a.go(9, null, () => {
		Object.assign(q, { x: a.h.x + 200, y: a.h.y, hop: null, sat: a.room.time });
		Object.assign(from, at);
	});
	assert(a.stat('stormcallerShield') >= 2, 'put out: ' + a.stat('stormcallerShield'));
	assert.equal(a.h.hp, 5000);
});

test('#687 Воробьи: birds gather while she runs straight, one swerve and each leaves with an enemy', () => {
	const a = arena(PAIRS[0]);
	quiet(a);
	const q = a.h.arsenalState.stormcallerBow;
	const far = () => { Object.assign(q, { x: a.h.x - 240, y: a.h.y, hop: null, sat: a.room.time }); };
	a.go(3, [1, 0], far);
	assert(a.extra()[0][4] >= 4, 'birds in the row');
	assert.equal(a.stat('stormcallerSparrows'), 0);
	const foes = [-60, -90, -120, -150, -180].map(x => a.foe(x, 26));
	a.go(.3, [0, 1]);
	assert(a.stat('stormcallerSparrows') >= 3);
	assert(a.poses().includes(POSE.bird));
	const before = foes.filter(e => e.hold?.data.m === POSE.bird).map(e => [e, Math.hypot(e.x - a.h.x, e.y - a.h.y)]);
	a.go(.8, [0, 1]);
	assert(before.length && before.every(([e, d]) => e.dead || Math.hypot(e.x - a.h.x, e.y - a.h.y) > d + 90), 'carried away from her');
	assert(a.extra()[0][4] <= 3, 'the rope is almost empty');
	// The rope itself does not have to touch anybody, and without prey the birds only flutter.
	const b = arena(PAIRS[0]);
	quiet(b);
	b.go(3, [1, 0]);
	const birds = b.extra()[0][4];
	b.go(.5, [0, 1]);
	assert.equal(b.stat('stormcallerSparrows'), 0);
	assert(b.extra()[0][4] >= birds, 'nobody left');
	b.foe(150, 120);
	b.go(.4, [-1, 0]);
	assert.equal(b.stat('stormcallerSparrows'), 1);
});

test('#687 Сытая туча: it eats the pursuit, waits while she stays under it and thunders when she leaves', () => {
	const a = arena(['stormcallerCloud']);
	quiet(a);
	const foes = Array.from({ length: 9 }, (_, i) => a.foe(-60 - i * 6, (i % 3 - 1) * 24));
	const stay = () => foes.forEach((e, i) => { if (!e.hold) { e.x = a.h.arsenalState.stormcallerCloud.x + (i % 3 - 1) * 30; e.y = a.h.arsenalState.stormcallerCloud.y + 40; } });
	a.go(1, null, stay);
	assert(a.extra()[1][2] >= 8, 'fat');
	assert.equal(a.stat('stormcallerCloud'), 0, 'nothing while she stands in the shade');
	a.go(2.2, [1, 0], () => { if (!a.stat('stormcallerCloud')) stay(); });
	assert.equal(a.stat('stormcallerCloud'), 9);
	assert(a.kinds().includes(21));
	assert(foes.every(e => e.hold || e.hp < e.maxHp));
	assert.equal(a.extra()[1][2], 0, 'thin again');
});

test('#687 Упыриный дождь: the thunder swallows up to six, the next way out drops them on the others', () => {
	const a = arena(PAIRS[1]);
	quiet(a);
	const foes = Array.from({ length: 8 }, (_, i) => a.foe(-50 - i * 5, (i % 3 - 1) * 20));
	const c = a.h.arsenalState.stormcallerCloud;
	const stay = () => foes.forEach((e, i) => { if (!e.hold) { e.x = c.x + (i % 3 - 1) * 30; e.y = c.y + 40; } });
	a.go(.5, null, stay);
	a.go(2.4, [1, 0], () => { if (!c.load) stay(); else return; });
	assert.equal(a.kinds().filter(k => k === 21).length, 1);
	const inside = foes.filter(e => e.hold?.data.m === POSE.belly);
	assert(inside.length >= 4 && inside.length <= 6, 'in the belly: ' + inside.length);
	assert.equal(a.extra()[1][3], inside.length);
	assert.equal(a.stat('stormcallerRain'), 0);
	// The free ones are out of its reach: the catch is not spilled on the bare ground.
	for (const e of foes) if (!inside.includes(e)) e.dead = true;
	a.go(3, [1, 0]);
	assert.equal(a.stat('stormcallerRain'), 0, 'keeps the catch');
	assert.equal(a.extra()[1][3], inside.length);
	const pins = [0, 1, 2, 3, 4].map(i => a.foe(-230 + (i % 3) * 30, 90 + i * 14, 'ghoul'));
	const felled = new Set();
	a.go(1.8, [1, 0], () => { for (const e of pins) if (e.hold?.data.m === POSE.toss) felled.add(e); });
	assert.equal(a.stat('stormcallerRain'), inside.length);
	assert(felled.size >= 2, 'knocked over like ninepins: ' + felled.size);
	assert(pins.filter(e => e.hold || e.hp < e.maxHp).length >= 3);
	a.go(2, [1, 0]);
	assert(inside.every(e => !e.hold && Number.isFinite(e.x)));
	assert(a.kinds().includes(25));
});

test('#687 Упыриный дождь: the cloud rests after the fall and does not swallow those it has just hit', () => {
	const a = arena(PAIRS[1]);
	quiet(a);
	const c = a.h.arsenalState.stormcallerCloud;
	const foes = Array.from({ length: 5 }, (_, i) => a.foe(-50 - i * 5, (i % 3 - 1) * 20));
	const under = list => list.forEach((e, i) => { if (!e.hold) Object.assign(e, { x: c.x + (i % 3 - 1) * 30, y: c.y + 40 }); });
	a.go(.5, null, () => under(foes));
	a.go(2.4, [1, 0], () => { if (!c.load) under(foes); });
	assert(c.load?.length >= 4);
	// They feed the full cloud and die before she leaves: the thunder finds an empty shade.
	const snack = [0, 1, 2].map(i => a.foe(c.x - a.h.x + i * 12, c.y - a.h.y));
	a.go(.3, null, () => under(snack));
	assert(c.n >= 2);
	for (const e of snack) e.dead = true;
	for (let i = 0; i < 90 && c.under; i++) a.go(dt, [1, 0]);
	assert(c.load && !c.under, 'full, and she has just left');
	const pins = Array.from({ length: 9 }, (_, i) => a.foe(c.x - a.h.x - 170 - (i % 3) * 26, c.y - a.h.y + (Math.floor(i / 3) - 1) * 26));
	let fell = 0, early = 0;
	a.go(3, [1, 0], () => {
		const kinds = a.kinds();
		if (!fell && kinds.includes(24)) fell = a.room.time;
		if (fell && a.room.time < fell + 1.4 && kinds.lastIndexOf(21) > kinds.indexOf(24)) early++;
	});
	assert(fell, 'the catch fell');
	assert(pins.some(e => e.hold || e.hp < e.maxHp));
	assert.equal(early, 0, 'no thunder on top of the fall');
});

test('#687 Сытая туча and Упыриный дождь do not go off while nobody is around', () => {
	const a = arena(PAIRS[1]);
	quiet(a);
	a.go(8, t => [Math.cos(t), Math.sin(t)]);
	assert.deepEqual(a.kinds().filter(k => k >= 21), []);
});

const throughGate = (a, s = 6) => a.go(s, () => {
	const g = a.h.arsenalState?.stormcallerTroika?.gate;
	return g ? [g.x - a.h.x, g.y - a.h.y] : [1, 0];
});

test('#687 Тройка: the gate stands clear and aside, running through it carries the pursuit away', () => {
	const a = arena(['stormcallerTroika']);
	quiet(a);
	a.go(.4, [1, 0]);
	const foes = Array.from({ length: 10 }, (_, i) => a.foe(-90 - (i % 5) * 28, (i % 3 - 1) * 30));
	a.go(.4, [1, 0]);
	const gate = a.extra()[2][0];
	assert(gate, 'the gate is up');
	assert(Math.abs(gate[1] - a.h.y) > 60, 'aside of the run');
	throughGate(a, 1.6);
	const rider = () => foes.filter(e => e.hold?.data.m === POSE.seat).length;
	let most = 0;
	a.go(1.6, [1, 0], () => { most = Math.max(most, rider()); });
	assert(a.stat('stormcallerTroika') >= 3, 'seated ' + most);
	assert(most <= 7);
	assert(a.kinds().includes(31) && a.kinds().includes(32));
	a.go(2.5, [1, 0]);
	assert(foes.every(e => !e.hold));
});

test('#687 Тройка: a missed gate costs nothing, another one grows soon', () => {
	const a = arena(['stormcallerTroika']);
	quiet(a);
	a.go(.4, [1, 0]);
	const near = [0, 1, 2, 3, 4].map(i => a.foe(-120 - i * 8, i * 30 - 60));
	const pull = () => near.forEach((e, i) => { if (!e.hold) { e.x = a.h.x - 140 - i * 12; e.y = a.h.y + i * 30 - 60; } });
	let gates = 0, last = 0;
	a.go(14, [1, 0], () => {
		pull();
		const born = a.extra()[2][0]?.[2] ?? 0;
		if (born && born !== last) {
			last = born;
			gates++;
		}
	});
	assert(gates >= 2, 'gates ' + gates);
	assert.equal(a.stat('stormcallerTroika'), 0);
});

test('#687 Тройка: no gate for two stragglers', () => {
	const a = arena(['stormcallerTroika']);
	quiet(a);
	const foes = [a.foe(-140, 0), a.foe(-170, 40)];
	a.go(3, [1, 0], () => foes.forEach((e, i) => { e.x = a.h.x - 140; e.y = a.h.y + i * 40; }));
	assert.equal(a.extra()[2][0], 0);
});

test('#687 Кто последний?: the pursuit queues at the lamp and the next gate takes the whole queue', () => {
	const a = arena(PAIRS[2]);
	quiet(a);
	Array.from({ length: 16 }, (_, i) => a.foe(-90 - (i % 6) * 26, (i % 5 - 2) * 30));
	throughGate(a, 2);
	let line = 0;
	a.go(1.8, t => [Math.cos(t * 2), Math.sin(t * 2)], () => { line = Math.max(line, a.extra()[2][2]?.[4] ?? 0); });
	assert(line >= 4 && line <= 8, 'line ' + line);
	assert(a.poses().includes(POSE.queue));
	throughGate(a, 5);
	assert(a.stat('stormcallerQueue') >= line - 1, 'taken ' + a.stat('stormcallerQueue'));
	a.go(9, [1, 0]);
	assert(!a.poses().includes(POSE.queue), 'nobody is left standing for ever');
});

test('#687 Кто последний?: the gate comes even when the whole pursuit already stands in the line', () => {
	for (const way of [t => [Math.cos(t * 2), Math.sin(t * 2)], () => [1, 0]]) {
		const a = arena(PAIRS[2]);
		quiet(a);
		const foes = Array.from({ length: 8 }, (_, i) => a.foe(-90 - i * 14, (i % 5 - 2) * 30));
		const s = a.h.arsenalState.stormcallerTroika;
		s.next = a.room.time + 60;
		s.lamp = { x: a.h.x - 60, y: a.h.y, at: a.room.time };
		a.go(1.3);
		assert.equal(a.extra()[2][2]?.[4], 8, 'everybody stands in the line');
		assert(!a.extra()[2][0]);
		s.next = a.room.time;
		let gate = 0;
		a.go(.5, way, () => { gate ||= a.extra()[2][0]; });
		assert(gate, 'the gate is up');
		throughGate(a, 4);
		assert.equal(a.stat('stormcallerQueue'), 8);
		assert(foes.every(e => e.stormRode));
	}
});

test('#687 Тройка: the sledge does not start on top of her, whichever side the line is', () => {
	for (const [x, y] of [[420, 0], [-420, 0], [0, 420], [-300, -300]]) {
		const a = arena(PAIRS[2]);
		quiet(a);
		const s = a.h.arsenalState.stormcallerTroika;
		Array.from({ length: 8 }, (_, i) => a.foe(x + (i % 4 - 2) * 30, y + (i % 3 - 1) * 30));
		s.next = a.room.time + 60;
		s.lamp = { x: a.h.x + x, y: a.h.y + y, at: a.room.time };
		a.go(1.3);
		assert(a.extra()[2][2]?.[4] >= 6);
		s.gate = { x: a.h.x + 60, y: a.h.y, born: a.room.time - 1, until: a.room.time + 5, open: 0 };
		let ticks = 0, near = Infinity;
		a.go(1, [1, 0], () => {
			const r = s.ride;
			if (r && ticks++ < 8) near = Math.min(near, Math.hypot(r.x - r.dx * 62 - a.h.x, r.y - r.dy * 62 - a.h.y));
		});
		assert(ticks > 4);
		assert(near > 50, [x, y] + ': the back of the sledge ' + near);
		a.go(2, [1, 0]);
		assert(a.stat('stormcallerQueue') >= 6, 'all of them ride');
	}
});

test('#687 A dash moves the post to where she started and never breaks the three moves', () => {
	const a = arena(['stormcallerBow', 'stormcallerCloud', 'stormcallerTroika']);
	quiet(a);
	const from = { x: a.h.x, y: a.h.y };
	a.dash(1, 0);
	assert(a.h.dash, 'the dash is accepted');
	a.go(1);
	const q = a.h.arsenalState.stormcallerBow;
	assert(Math.hypot(q.x - from.x, q.y - from.y) < 60, `${q.x} ${q.y}`);
	assert(a.extra()[1] && a.extra()[2]);
});

test('#687 Скакалка: a dash out of a ring of enemies knocks a good part of it down', () => {
	const a = arena(['stormcallerBow']);
	quiet(a);
	Array.from({ length: 24 }, (_, i) => a.foe(Math.cos(i * .262) * (75 + i % 3 * 38), Math.sin(i * .262) * (75 + i % 3 * 38)));
	a.dash(1, 0);
	a.go(1);
	assert(a.stat('stormcallerBow') >= 5, 'down ' + a.stat('stormcallerBow'));
});

test('#687 A boss is struck by all three, never led, and the queue goes past him', () => {
	const a = arena(['stormcallerBow', 'stormcallerCloud', ...PAIRS[2]]);
	quiet(a);
	const boss = a.room.spawnEnemy('ram', [a.h], .5, [a.h.x - 90, a.h.y + 20]);
	boss.hp = boss.maxHp = 1e6;
	a.room.rebuildGrid();
	a.go(9, t => {
		const g = a.h.arsenalState?.stormcallerTroika?.gate;
		return g && t % 3 > 1 ? [g.x - a.h.x, g.y - a.h.y] : [Math.cos(t * 2.4), Math.sin(t * 2.4)];
	}, () => {
		assert(!boss.hold);
		// A charging ram would leave the arena.
		if (Math.hypot(boss.x - a.h.x, boss.y - a.h.y) > 170) Object.assign(boss, { x: a.h.x - 90, y: a.h.y + 20 });
	});
	assert(boss.hp < boss.maxHp - 60);
	for (const id of ['stormcallerBow', 'stormcallerCloud', 'stormcallerTroika']) assert(a.stat(id) > 0, id);
});

test('#687 Spitters and bloaters are led too, the elite is only slowed', () => {
	const a = arena(['stormcallerCloud']);
	quiet(a);
	const c = a.h.arsenalState.stormcallerCloud;
	const foes = ['spitter', 'bloater', 'skel', 'bat', 'brute'].map((t, i) => a.foe(-60, i * 8, t, 1e5)), big = a.foe(-50, 0, 'ghoul', 1e5);
	big.elite = true;
	a.go(3, [1, 0], () => [...foes, big].forEach((e, i) => { if (!e.hold && !a.stat('stormcallerCloud')) { e.x = c.x + i * 8 - 20; e.y = c.y + 30; } }));
	assert.equal(a.stat('stormcallerCloud'), 6);
	assert(!big.hold && big.hp < big.maxHp);
	assert(foes.every(e => e.hold || e.hp < e.maxHp));
});

test('#687 A fall lets everybody out, after the rescue the moves come back', () => {
	const a = arena([...PAIRS[1], ...PAIRS[2]], { ally: 'witch' });
	quiet(a);
	const foes = Array.from({ length: 12 }, (_, i) => a.foe(-70 - i * 9, (i % 3 - 1) * 26));
	throughGate(a, 2.2);
	a.go(1.2, [0, 1]);
	assert(foes.some(e => e.hold), 'somebody is led at the moment of the fall');
	a.room.downHero(a.h, 'ghoul');
	assert.equal(a.h.st, 1);
	a.go(.2);
	assert(foes.every(e => !e.hold), 'all free');
	assert.equal(a.extra() || null, null);
	a.room.dawnRevive();
	assert.equal(a.h.st, 0);
	a.h.weapons.get('lightning').t = 0;
	a.foe(80, 0);
	a.go(.6, [1, 0]);
	assert(a.extra()?.[1], 'the cloud is back');
	assert(a.extra()[2]);
});

test('#687 Two storm callers do not take each other’s bodies, a partner may run through the gate', () => {
	const a = arena(['stormcallerCloud', 'stormcallerTroika'], { ally: 'stormcaller' });
	quiet(a);
	a.mate.arsenal = gearOf(['teeth', 'special', ...PAIRS[0]]);
	const foes = Array.from({ length: 10 }, (_, i) => a.foe(-80 - i * 10, (i % 3 - 1) * 26));
	a.go(.8, [1, 0]);
	const g = a.h.arsenalState.stormcallerTroika.gate;
	assert(g);
	a.mate.x = g.x - 90;
	a.mate.y = g.y;
	for (let i = 0; i < 40; i++) {
		a.mate.x += 160 * dt;
		a.go(dt, [1, 0], () => { for (const e of foes) if (e.hold) assert([a.h, a.mate].includes(e.hold.h)); });
	}
	assert(a.kinds().includes(36), 'the gate opened for the partner');
	assert(a.kinds().includes(31));
});

test('#687 Early waves of ordinary enemies already give every move something to do', () => {
	const random = Math.random;
	try {
		for (const [card, next] of PAIRS) for (const cards of [[card], [card, next]]) {
			Math.random = generator(7);
			const a = arena(cards, { waves: true, at: 95 });
			a.go(24, t => {
				const g = a.h.arsenalState?.stormcallerTroika?.gate;
				return g ? [g.x - a.h.x, g.y - a.h.y] : [Math.cos(t * 1.1), Math.sin(t * 1.1)];
			});
			// The field is empty for the first eight seconds. A few enemies go to the birds, the rope has nobody left.
			const id = cards.at(-1);
			assert(a.stat(id) >= (id === 'stormcallerRain' ? 1 : 3), id + ' ' + a.stat(id));
		}
	} finally { Math.random = random; }
});

test('#687 Every set of up to four cards survives twenty seconds of a thick fight with dashes', () => {
	const random = Math.random, sets = [];
	for (let i = 0; i < 27; i++) {
		const set = PAIRS.flatMap((p, k) => p.slice(0, Math.floor(i / 3 ** k) % 3));
		if (set.length <= 4) sets.push(set);
	}
	assert.equal(sets.length, 23);
	try {
		sets.forEach((cards, n) => {
			Math.random = generator(40 + n);
			const a = arena(cards, { waves: true, at: 250 });
			for (let i = 0; i < 60; i++) a.foe(Math.cos(i * 2.4) * (120 + i * 5), Math.sin(i * 2.4) * (120 + i * 5), ['ghoul', 'bat', 'skel', 'wisp', 'spitter', 'bloater', 'brute'][i % 7], 40);
			let dashes = 0, heaviest = 0;
			a.go(20, t => [Math.cos(t * 1.7 + Math.sin(t)), Math.sin(t * 1.7)], i => {
				if (i % 45 === 20) {
					a.dash(Math.cos(i), Math.sin(i));
					dashes += !!a.h.dash;
				}
				const x = a.extra();
				if (x) heaviest = Math.max(heaviest, JSON.stringify(x).length);
				assert(!/null|NaN/.test(JSON.stringify(x ?? 0)));
				assert((a.h.evoHeld?.size ?? 0) <= 40);
			});
			assert(dashes >= 2, 'dashes ' + dashes);
			assert(Number.isFinite(a.h.x + a.h.y));
			assert(a.room.enemies.every(e => Number.isFinite(e.x) && Number.isFinite(e.y) && Number.isFinite(e.hp)), cards.join());
			assert(heaviest < 1200, 'row ' + heaviest);
		});
	} finally { Math.random = random; }
});

test('#687 Losing the card on the way drops the thing and frees the bodies', () => {
	const a = arena([...PAIRS[0], ...PAIRS[2]]);
	quiet(a);
	const foes = Array.from({ length: 10 }, (_, i) => a.foe(-80 - i * 10, (i % 3 - 1) * 26));
	throughGate(a, 2.4);
	a.h.arsenal = gearOf(['teeth', 'special']);
	a.go(10);
	assert(foes.every(e => !e.hold));
	assert.equal(a.extra() || null, null);
});
