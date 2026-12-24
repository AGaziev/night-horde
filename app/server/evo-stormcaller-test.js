// #687, #694: the leapfrog, the cloud and the troika of the storm caller, all through a real room.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Room } from './game.js';
import { arsenalRow } from './arsenal-combat.js';
import { gearOf, generator } from '../public/shared/arsenal.js';
import { TICK_HZ } from '../public/shared/content.js';
import { POSE } from './evo-stormcaller-kit.js';
import { busy } from './evo-stormcaller-leap.js';
import { registerHooks } from 'node:module';

// The browser serves /shared from public.
registerHooks({ resolve: (name, ctx, next) => next(name.startsWith('/shared/') ? new URL('../public' + name, import.meta.url).href : name, ctx) });
const { Squad } = await import('../public/js/squad-clarity.js');

const dt = 1 / TICK_HZ;
const PAIRS = [['stormcallerLeap', 'stormcallerRelay'], ['stormcallerCloud', 'stormcallerRain'], ['stormcallerTroika', 'stormcallerQueue']];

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

// A pursuit that keeps up with her: the bodies nobody leads walk along at the same places around her.
const chase = (a, n = 8, r = 90) => {
	const foes = Array.from({ length: n }, (_, i) => a.foe(-r - (i % 4) * 34, (i % 5 - 2) * 34));
	const at = foes.map(e => [e.x - a.h.x, e.y - a.h.y]);
	return { foes, keep: () => foes.forEach((e, i) => { if (!e.hold && !e.dead) { e.x = a.h.x + at[i][0]; e.y = a.h.y + at[i][1]; } }) };
};
const circle = t => [Math.cos(t * 2.2), Math.sin(t * 2.2)];

test('#694 Чехарда: a straight run and standing leave the usual lightning alone', () => {
	for (const way of [[1, 0], null]) {
		const a = arena(['stormcallerLeap']);
		const { keep } = chase(a);
		a.go(4, way, keep);
		assert.equal(a.stat('stormcallerLeap'), 0);
		assert.equal(a.extra() || null, null);
		assert(a.stat('main') >= 3, 'the usual bolts go on');
	}
});

test('#694 Чехарда: a turn sends the bolt over the heads at once, for as long as she keeps turning', () => {
	const a = arena(['stormcallerLeap']);
	const { foes, keep } = chase(a);
	a.go(1, [1, 0], keep);
	a.h.weapons.get('lightning').t = 1e9;
	a.go(.5, circle, keep);
	assert.equal(a.stat('stormcallerLeap'), 0);
	assert(Math.abs(a.extra()?.[0]?.[2]) >= 3, 'half a loop is seen winding up');
	a.go(.6, t => circle(t + .5), keep);
	assert(a.stat('stormcallerLeap') >= 1, 'a loop lets it go');
	assert(a.poses().includes(POSE.step));
	const hp = a.h.hp;
	a.go(1.6, t => circle(t + 1.1), keep);
	assert(a.stat('stormcallerLeap') >= 8, 'goes on: ' + a.stat('stormcallerLeap'));
	assert.equal(a.stat('stormcallerSlam'), 0, 'no slam while she turns');
	assert(foes.filter(e => e.hold).length >= 5, 'the pursuit sits');
	assert.equal(a.h.hp, hp);
});

test('#694 Чехарда: the ring at her feet closes the way she turns', () => {
	for (const side of [1, -1]) {
		const a = arena(['stormcallerLeap']);
		const { keep } = chase(a);
		a.go(1, [1, 0], keep);
		a.go(.5, t => [Math.cos(t * 2.2), side * Math.sin(t * 2.2)], keep);
		assert.equal(Math.sign(a.extra()?.[0]?.[2] ?? 0), side);
	}
});

test('#694 Чехарда: straightening up makes it slam into the thickest heap, everyone is free soon after', () => {
	const a = arena(['stormcallerLeap']);
	const { foes, keep } = chase(a);
	a.go(1, [1, 0], keep);
	a.go(1.4, circle, keep);
	const last = circle(1.4);
	a.h.arsenalStats = {};
	a.go(1.1, last, keep);
	assert.equal(a.stat('stormcallerSlam'), 1);
	assert(a.kinds().includes(11));
	assert.equal(a.stat('special'), 1, 'the thunder of the usual card is in the slam');
	a.go(.3, last, keep);
	assert(a.stat('teeth') >= 1, 'and the return to the first one');
	a.go(2.6, last);
	assert(foes.every(e => !e.hold));
	assert(foes.filter(e => e.hp < e.maxHp || e.dead).length >= 6);
	assert.equal(a.extra() || null, null);
});

test('#694 Чехарда: the longer the turn, the wider the slam, and she can start again at once', () => {
	const wide = s => {
		const a = arena(['stormcallerLeap']);
		const { keep } = chase(a, 12);
		a.go(1, [1, 0], keep);
		a.go(s, circle, keep);
		a.go(1.1, circle(s), keep);
		const q = a.seen.find(f => f[0] === 'forgefx' && f[2] === 11);
		assert(q, 'slam after ' + s);
		a.go(1.5, t => circle(s + 1 + t), keep);
		assert(a.extra()?.[0], 'the next turn plays again');
		return q[5];
	};
	assert(wide(2.6) > wide(1));
});

test('#694 Чехарда: an about-turn is enough, the slam comes within .8 s after she straightens up however long she turned', () => {
	for (const s of [.1, 1.2, 2.4]) {
		const a = arena(['stormcallerLeap']);
		const { keep } = chase(a, 12);
		a.go(1, [1, 0], keep);
		a.go(s, s < .2 ? [-1, .1] : circle, keep);
		const way = s < .2 ? [-1, .1] : circle(s), from = a.room.time;
		let at = null;
		a.go(1.2, way, () => { keep(); if (at === null && a.stat('stormcallerSlam')) at = a.room.time - from; });
		assert(at !== null && at <= .8, 'turned for ' + s + ', slam after ' + at);
	}
});

test('#694 Чехарда: dodging and single corners do not set it off, only a loop does', () => {
	const ways = [t => [Math.cos(.8 * Math.sin(t * 3)), Math.sin(.8 * Math.sin(t * 3))], t => (t % 2 < 1 ? [1, 0] : [0, 1])];
	for (const way of ways) {
		const a = arena(['stormcallerLeap']);
		const { keep } = chase(a, 12);
		a.go(6, way, keep);
		assert.equal(a.stat('stormcallerLeap'), 0);
		assert(a.stat('main') >= 5);
		a.go(1.1, circle, keep);
		assert(a.stat('stormcallerLeap') >= 1);
	}
});

test('#694 Чехарда: the bolt goes round her the way she turns', () => {
	for (const side of [1, -1]) {
		const a = arena(['stormcallerLeap']);
		const at = Array.from({ length: 16 }, (_, i) => [Math.cos(i / 16 * Math.PI * 2) * 150, Math.sin(i / 16 * Math.PI * 2) * 150]), foes = at.map(p => a.foe(...p));
		const keep = () => foes.forEach((e, i) => { if (!e.hold && !e.dead) { e.x = a.h.x + at[i][0]; e.y = a.h.y + at[i][1]; } });
		a.go(.6, [1, 0], keep);
		let sum = 0, old = null;
		a.go(2.6, t => [Math.cos(t * 2.2), side * Math.sin(t * 2.2)], () => {
			keep();
			const q = a.h.arsenalState.stormcallerLeap;
			if (!q || q.last === old) return;
			if (old) { const d = Math.atan2(q.last.y - a.h.y, q.last.x - a.h.x) - Math.atan2(old.y - a.h.y, old.x - a.h.x); sum += Math.atan2(Math.sin(d), Math.cos(d)); }
			old = q.last;
		});
		assert(sum * side > 1.5, 'side ' + side + ' went ' + sum.toFixed(2));
	}
});

test('#694 Чехарда: a single straggler gets the ordinary bolt', () => {
	const a = arena(['stormcallerLeap']);
	const { keep } = chase(a, 1);
	a.go(5, circle, keep);
	assert.equal(a.stat('stormcallerLeap'), 0);
	assert(a.stat('main') >= 4);
});

test('#694 Эстафета: the last one runs off with the bolt, hands it over and falls, the turn calls it back', () => {
	const a = arena(PAIRS[0]);
	const { keep } = chase(a, 10);
	// The others stand further back, that is where the baton goes.
	const crew = Array.from({ length: 14 }, (_, i) => a.foe(-240 - (i % 7) * 40, (i % 4 - 1.5) * 50)), spot = crew.map(e => [e.x, e.y]);
	const stay = () => { keep(); crew.forEach((e, i) => { if (!e.hold) [e.x, e.y] = spot[i]; }); };
	a.go(.5, [1, 0], stay);
	a.go(1.2, circle, stay);
	const way = circle(1.2);
	let ran = 0;
	a.go(3, way, () => {
		stay();
		const n = a.poses().filter(p => p === POSE.run).length;
		assert(n <= 1, 'one baton');
		ran += n;
	});
	assert(ran > 10, 'somebody runs');
	assert(a.stat('stormcallerRelay') >= 2, 'passes ' + a.stat('stormcallerRelay'));
	const s = a.h.arsenalState;
	if (!s.stormRelay) return assert(a.stat('stormcallerRelay') >= 5, 'it was carried to the end');
	let called = null;
	a.go(1.2, t => circle(1.2 + t), () => {
		stay();
		if (!called && s.stormcallerLeap && !s.stormcallerLeap.over) called = { to: s.stormcallerLeap.path[1].id, flag: s.stormcallerLeap.called, now: s.stormRelay?.e?.id };
	});
	assert(called, 'the loop starts a new game');
	assert(called.flag && called.to === called.now, 'the bolt goes straight to the baton');
});

test('#694 Эстафета: there is one baton even when the runner is too far to be called', () => {
	const a = arena(PAIRS[0]);
	const { foes, keep } = chase(a, 10), s = () => a.h.arsenalState;
	a.go(.5, [1, 0], keep);
	a.go(1.2, circle, keep);
	a.go(2, circle(1.2), () => { if (!s().stormRelay?.e) keep(); });
	const far = s().stormRelay?.e;
	assert(far, 'somebody runs');
	let batons = 0, slams = a.stat('stormcallerSlam');
	a.go(5, t => (t % 2.4 < 1.2 ? circle(t) : circle(1.2)), () => {
		const r = s().stormRelay?.e;
		if (r === far) Object.assign(r, { x: a.h.x - 900, y: a.h.y });
		keep();
		batons = Math.max(batons, a.poses().filter(p => p === POSE.run).length);
	});
	assert(a.stat('stormcallerSlam') > slams, 'a new slam came');
	assert.equal(batons, 1);
	assert(foes.length);
});

test('#694 Эстафета: a boss who got the slam is shown with the bolt', () => {
	const a = arena(PAIRS[0]), b = a.room.spawnEnemy('ram', [a.h], .5, [a.h.x - 150, a.h.y + 20]);
	b.hp = b.maxHp = 1e7;
	let shown = false;
	const keep = () => { b.x = a.h.x - 120; b.y = a.h.y + 20; };
	a.go(1, [1, 0], keep);
	a.go(1, circle, keep);
	a.go(1.5, circle(1), () => { keep(); const q = a.extra()?.[0]; shown ||= !!q && q[0] === b.id && q[1] === 1; });
	assert(shown);
});

test('#694 A lone boss is hopped on again and again, no weaker than by the usual bolt, and never led', () => {
	const loss = cards => {
		const a = arena(cards);
		const boss = a.room.spawnEnemy('ram', [a.h], .5, [a.h.x - 90, a.h.y + 20]);
		boss.hp = boss.maxHp = 1e6;
		a.room.rebuildGrid();
		a.go(9, t => (t % 3 < 2 ? circle(t) : circle(t - t % 3 + 2)), () => {
			assert(!boss.hold);
			Object.assign(boss, { x: a.h.x - 90, y: a.h.y + 20 });
		});
		return [boss.maxHp - boss.hp, a];
	};
	const [plain] = loss([]);
	for (const cards of [['stormcallerLeap'], PAIRS[0]]) {
		const [n, a] = loss(cards);
		assert(n >= plain * .9 && n < plain * 2.2, `${cards}: ${n} against ${plain}`);
		assert(a.stat('stormcallerLeap') > 5);
	}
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

test('#687 A dash never breaks the three moves', () => {
	const a = arena(['stormcallerLeap', 'stormcallerCloud', 'stormcallerTroika']);
	quiet(a);
	const { keep } = chase(a);
	a.go(.6, circle, keep);
	assert(a.extra()[0], 'the bolt is out');
	a.dash(1, 0);
	assert(a.h.dash, 'the dash is accepted');
	a.go(1.5, null, keep);
	assert(!a.extra()[0], 'it has slammed and is gone');
	assert(a.extra()[1] && a.extra()[2]);
});

test('#687 A boss is struck by all three, never led, and the queue goes past him', () => {
	const a = arena(['stormcallerLeap', 'stormcallerCloud', ...PAIRS[2]]);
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
	for (const id of ['stormcallerLeap', 'stormcallerCloud', 'stormcallerTroika']) assert(a.stat(id) > 0, id);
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
				// Round the crowd, then a stretch straight ahead.
				const u = (t - Math.max(0, t % 4 - 2.6)) * 1.4;
				return g ? [g.x - a.h.x, g.y - a.h.y] : [Math.cos(u), Math.sin(u)];
			});
			// The field is empty for the first eight seconds. The rest is up to the crowd.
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

test('#694 Attack cards count on a lone boss while she turns: the leaps carry the ordinary volleys', () => {
	const random = Math.random, many = (id, n) => Array(n).fill(id);
	try {
		for (const cards of [['fly', ...many('ratchet', 3)], ['blast', 'ice', 'hold'], ['blast', 'ice', 'hold', 'fly', ...many('ratchet', 3), ...many('edge', 3)]]) {
			const dealt = more => [1, 2].reduce((sum, seed) => {
				Math.random = generator(seed);
				const a = arena([...cards, ...more]), b = a.room.spawnEnemy('ram', [a.h], .5, [a.h.x - 150, a.h.y + 20]);
				b.hp = b.maxHp = 1e7;
				a.room.rebuildGrid();
				a.go(24, t => (t % 6 < 3 ? [Math.cos(.9 * Math.sin(t * 1.6)), Math.sin(.9 * Math.sin(t * 1.6))] : circle(t)));
				return sum + b.maxHp - b.hp;
			}, 0);
			const usual = dealt([]);
			for (const more of [['stormcallerLeap'], PAIRS[0]]) {
				const k = dealt(more) / usual;
				assert(k >= .9 && k <= 1.8, [...cards, ...more].join() + ': ' + k.toFixed(2));
			}
		}
	} finally {
		Math.random = random;
	}
});

test('#694 Losing the card in the middle of a leap and a far jump free everybody at once, the ordinary bolt is back', () => {
	for (const how of ['card', 'jump']) {
		const a = arena(PAIRS[0]);
		const { foes, keep } = chase(a, 10);
		a.go(1, [1, 0], keep);
		a.go(1.2, circle, keep);
		assert(a.h.arsenalState.stormcallerLeap && foes.some(e => e.hold), 'in the middle of it');
		if (how === 'card') a.h.arsenal = gearOf(['teeth', 'special']);
		else a.h.x += 400;
		a.go(dt * 2, [1, 0]);
		assert(foes.every(e => !e.hold), how);
		assert(!a.h.arsenalState.stormcallerLeap, how + ': no leap out of a jump');
		const main = a.stat('main');
		a.go(3, [1, 0], keep);
		assert(a.stat('main') > main, how);
	}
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

test('#699 The cloud keeps silent while the leap is out, afterwards the lightning is its own again', () => {
	const a = arena(['stormcallerLeap', 'stormcallerCloud', 'shutter', 'shutter', 'shutter']);
	const { keep } = chase(a, 10);
	const shots = { leaping: 0, usual: 0 };
	let before = 0, was = false, leaping = 0;
	a.go(20, t => (t % 5 < 2.4 ? [1, 0] : circle(t)), i => {
		const n = a.seen.filter(f => f[0] === 'forgefx' && f[2] === 26).length, now = busy(a.h.arsenalState);
		// The very tick in which the leap begins or ends belongs to neither side.
		if (was && now) {
			shots.leaping += n - before;
			leaping++;
		} else if (!was && !now) shots.usual += n - before;
		before = n;
		was = now;
		keep(i);
	});
	assert(leaping > 60, 'she did leap: ' + leaping);
	assert.equal(shots.leaping, 0, 'never two main lightnings at once');
	assert(shots.usual >= 4, 'and the cloud did strike: ' + shots.usual);
	assert(a.stat('stormcallerCloud') > 0, 'the thunder is there too');
});

test('#699 With a catch on board every leg finds somebody the player can see', () => {
	const a = arena(PAIRS[1]), { keep } = chase(a, 12, 60);
	let shots = 0;
	const hurt = a.room.hurtEnemy, hit = [];
	a.room.hurtEnemy = function (e, ...rest) { hit.push(e); return hurt.call(this, e, ...rest); };
	a.go(24, t => (t % 4 < 2 ? [1, 0] : circle(t)), i => {
		const k = a.h.arsenalState.stormcallerCloud, now = a.seen.splice(0).filter(f => f[0] === 'forgefx');
		if (now.some(f => f[2] === 27)) a.fed = true;
		for (const f of now) if (f[2] === 26 && k?.load) {
			shots++;
			assert(f.length <= 6 + 2 * 2, 'two legs at most');
			for (let j = 6; j < f.length; j += 2) assert(Math.hypot(f[j] - f[3], f[j + 1] - f[4]) > 1, 'a bolt into the ground under the cloud');
		}
		keep(i);
	});
	assert(a.fed, 'the souls fly to the cloud');
	assert(shots >= 5, 'shots with a catch: ' + shots);
});

test('#699 «Затвор» repeats the shot out of the cloud, and a shot held back by the thunder does come out', () => {
	const a = arena(['stormcallerCloud', 'shutter', 'shutter', 'shutter']);
	a.foe(150, 0);
	a.foe(190, 30);
	const count = () => a.seen.filter(f => f[0] === 'forgefx' && f[2] === 26).length;
	for (let i = 0; i < 9; i++) {
		a.cast();
		a.h.weapons.get('lightning').t = 1e9;
		a.go(.5);
	}
	assert.equal(a.stat('shutter'), 3);
	assert.equal(count(), a.stat('main') + 3, 'the repeats come out of the cloud too');
	const k = a.h.arsenalState.stormcallerCloud, n = count();
	k.boom = a.room.time;
	a.cast();
	a.h.weapons.get('lightning').t = 1e9;
	a.go(.1);
	assert.equal(count(), n, 'silent right after the thunder');
	a.go(.5);
	assert(count() > n, 'then it strikes');
	assert.equal(k.held.length, 0);
});

// What the two players see of the same bolts: 1 is one's own, .5 an ally's, .65 nobody can tell.
const loudness = (a, zaps) => {
	const row = pid => Object.assign([], { 0: pid, 8: 0 }), at = { 1: a.h, 2: a.mate };
	return [1, 2].map(me => {
		const squad = new Squad(), game = { me, meta: () => ({}), view: { tm: 1, b: { p: [row(1), row(2)] } }, playerPos: pid => at[pid],
			zaps: zaps.map(f => ({ pts: f.slice(1, 5), t: 0, by: f[5] })) };
		squad.update(game);
		return [...new Set(game.zaps.map(z => squad.loud(z.by)))];
	});
};
const frost = (cards = []) => {
	const a = arena(['ice', 'rime', ...cards], { ally: 'smith' });
	a.mate.arsenal = gearOf(['ice', 'rime']);
	a.mate.y = a.h.y + 900;
	for (const [x, y] of [[230, 0], [270, 30], [300, -20], [250, 60]]) a.foe(x, y).def = { ...a.room.enemies.at(-1).def, speed: 0 };
	// Her own current runs between the wet ones too: only the bolts of the frost are taken.
	const hurt = a.room.hurtEnemy, bolts = [];
	a.room.hurtEnemy = function (e, dmg, h, src) {
		if (src?.arsenalEffect === 'rime') bolts.push(this.fx.at(-1));
		return hurt.apply(this, arguments);
	};
	a.frost = () => bolts.splice(0);
	return a;
};

test('#699 «Иней» answering a bolt from the cloud is hers for both players', () => {
	const a = frost(['stormcallerCloud']);
	for (let i = 0; i < 3; i++) {
		a.cast();
		a.go(.5);
	}
	assert(a.h.arsenalState.stormcallerCloud, 'the cloud is there');
	const zaps = a.frost();
	assert(zaps.length > 0 && zaps.length === a.stat('rime'), 'the frost did answer');
	assert(zaps.every(f => f.length === 6 && f[5] === 1), 'every bolt names her');
	assert.deepEqual(loudness(a, zaps), [[1], [.5]]);
});

test('#699 The usual «Иней» stays as it was: another hero next to the cloud, and she without the cloud', () => {
	const a = frost(['stormcallerCloud']);
	a.cast();
	a.go(.5);
	a.frost();
	const far = a.room.enemies[0], src = { weapon: a.mate.startWeapon, tags: [], arsenalHit: { b: a.mate.arsenal, area: 1, base: 10, power: 10 } };
	for (let i = 0; i < 2; i++) a.room.hurtEnemy(far, 10, a.mate, src);
	assert(a.mate.arsenalStats.rime > 0);
	const his = a.frost();
	assert.equal(his.length, a.mate.arsenalStats.rime);
	assert(his.every(f => f.length === 5), 'no name on the frost of the smith');
	assert.deepEqual(loudness(a, his), [[.65], [.65]]);

	const plain = frost();
	for (let i = 0; i < 3; i++) {
		plain.cast();
		plain.go(.5);
	}
	const hers = plain.frost();
	assert(hers.length > 0);
	assert(hers.every(f => f.length === 5), 'nor on hers out of the staff');
});
