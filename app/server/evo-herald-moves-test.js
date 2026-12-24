// #687 herald: a butt, a ride and a stop, all through a real Room.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Room } from './game.js';
import { gearOf } from '../public/shared/arsenal.js';
import { TICK_HZ } from '../public/shared/content.js';
import { requestDash } from './mobility.js';
import { arsenalRow } from './arsenal-combat.js';
import { extraRow, row } from './evo-herald.js';
import { held } from './evo-puppet.js';

const dt = 1 / TICK_HZ;
const HAT = ['heraldHat', 'heraldBrood'], RIDE = ['heraldRide', 'heraldRink'], TAIL = ['heraldTail', 'heraldPile'];

function fight(cards = [], { ally = false, waves = false, at = 0 } = {}) {
	const room = new Room('MOVES', () => {}, { smithy: true, forgeItems: true, forgeLevels: true });
	room.setMode('lunch');
	room.addPlayer(1, 'A', 'herald');
	if (ally) room.addPlayer(2, 'B', 'witch');
	assert(room.start());
	if (!waves) {
		room.spawn = () => {};
		room.events.next = room.nextEliteT = room.nextInvasionT = Infinity;
		room.peaks = [];
	}
	room.bossAt = [];
	if (at) room.time = at;
	room.enemies.length = 0;
	const h = room.heroes.get(1), b = room.heroes.get(2);
	h.smithy.items = cards.slice();
	h.smithy.stage = cards.length;
	h.arsenal = gearOf(cards);
	room.recalcMods(h);
	h.mods.critChance = 0;
	h.maxHp = h.hp = 900;
	if (b) {
		b.maxHp = b.hp = 900;
		b.x = h.x + 700;
		b.weapons.clear();
	}
	const foe = (x, y, hp = 1, type = 'ghoul') => {
		const e = room.spawnEnemy(type, [h], hp, [h.x + x, h.y + y]);
		room.rebuildGrid();
		return e;
	};
	let request = 0;
	// Walks the hero the way the client does and keeps the room ticking.
	const go = (x, y, seconds, each) => {
		const l = Math.hypot(x, y);
		for (let i = 0; i < Math.round(seconds * TICK_HZ); i++) {
			// The client keeps saying where it is even when it stands.
			if (!h.dash) {
				const v = l && h.speed * h.mods.speedMul * (h.mount?.until > room.time ? h.mount.speed : 1) * dt / l;
				room.onPos(1, { x: h.x + x * v, y: h.y + y * v, fx: x, fy: y, epoch: h.moveEpoch ?? 0 });
			}
			room.tick(dt);
			each?.();
		}
	};
	const dash = (x, y) => requestDash(room, 1, { run: room.runLog?.id, request: ++request, expiresAt: Date.now() + 1000, x, y });
	// The same hero through a bad line: 15 packets a second, `late(k)` seconds of delay for the k-th, in order.
	const lag = (x, y, seconds, late, each) => {
		const line = [], l = Math.hypot(x, y) || 1, p = { x: h.x, y: h.y };
		let k = 0, last = 0, epoch = h.moveEpoch ?? 0;
		for (let i = 0; i < Math.round(seconds * TICK_HZ); i++) {
			if (h.dash || epoch !== (h.moveEpoch ?? 0)) {
				Object.assign(p, { x: h.x, y: h.y });
				epoch = h.moveEpoch ?? 0;
				line.length = 0;
			} else {
				const v = h.speed * h.mods.speedMul * (h.mount?.until > room.time ? h.mount.speed : 1) * dt / l;
				p.x += x * v;
				p.y += y * v;
				if (i % 2 === 0) line.push({ at: last = Math.max(last, i * dt + late(k++)), x: p.x, y: p.y });
			}
			while (line.length && line[0].at <= i * dt + 1e-6) room.onPos(1, { ...line.shift(), fx: x, fy: y, epoch });
			room.tick(dt);
			each?.();
		}
	};
	return { room, h, b, foe, go, lag, dash, stat: id => h.arsenalStats?.[id] ?? 0 };
}

test('#687 «Нахлобучка»: the wearer follows, does not bite and sends the usual waves; running straight never butts it', () => {
	const { room, h, foe, go, stat } = fight(HAT);
	const e = foe(120, 0, 1), far = foe(170, 60, 400), hp = h.hp;
	go(-1, 0, 2.6);
	assert.equal(stat('heraldHat'), 1);
	assert.equal(stat('heraldButt'), 0);
	assert.equal(h.hp, hp);
	assert(stat('main') >= 3, 'the weapon never falls silent');
	assert(far.hp < far.maxHp);
	assert.equal(e.dead, false, 'blows wait until the bell is off');
	assert(Math.hypot(e.x - h.x, e.y - h.y) < 80);
	assert.equal(extraRow(h, room)[0][4], e.id);
	assert.deepEqual(arsenalRow(h, room)[9], extraRow(h, room));
	assert.equal(row(h, room)[0], null, 'no second bell on the grass');
	go(-1, 0, 1.2);
	assert.equal(stat('heraldButt'), 0);
});

test('#687 «Нахлобучка»: a turn to the wearer rolls it through the crowd at once, the thrown land and take the blow there', () => {
	const { room, h, foe, go, stat } = fight(['heraldHat']);
	const e = foe(90, 0, 1);
	go(-1, 0, 1.2);
	const pack = [];
	for (let i = 0; i < 9; i++) pack.push(foe(150 + (i % 3) * 60, -60 + 60 * Math.floor(i / 3), 60));
	const v = h.arsenalState.evo.hat, dx = v.x - h.x, dy = v.y - h.y;
	let first = null;
	go(dx, dy, .3, () => { if (first === null && stat('heraldButt')) first = room.time; });
	assert.equal(stat('heraldButt'), 1);
	const flying = room.enemies.filter(o => o.hold?.data?.kind === 1);
	go(0, 0, .5);
	assert(stat('heraldPins') >= 3, 'pins ' + stat('heraldPins'));
	assert(flying.length || room.enemies.some(o => o.hold?.key === 'heraldBody'));
	assert(pack.filter(o => o.dead || o.hp < o.maxHp).length >= 3);
	go(0, 0, 1);
	assert(e.dead || e.hp < e.maxHp);
	assert.equal(stat('heraldBrood'), 0);
});

test('#687 «Выводок»: three small ones fall out of the bell, patter after it and scatter with its butt; one may be hit alone', () => {
	const { room, h, foe, go, stat } = fight(HAT);
	const more = () => { if (room.enemies.filter(e => !e.dead && !e.hold).length < 6) foe(260 * Math.cos(room.time * 5), 260 * Math.sin(room.time * 5), 30); };
	const crowned = () => { for (let i = 0; i < 60 && (h.arsenalState?.evo?.hat?.mode ?? 2) === 2; i++) go(-1, 0, .1, more); return h.arsenalState.evo.hat; };
	foe(90, 0, 1);
	let q = crowned();
	go(-1, 0, 1, more);
	const brood = h.arsenalState.evo.brood;
	assert.equal(brood.length, 3);
	assert(brood.every(s => Math.hypot(s.x - h.x, s.y - h.y) < 230), 'they keep up');
	assert.equal(extraRow(h, room)[1].length, 15);
	const seen = stat('heraldButt');
	for (let i = 0; i < 40 && stat('heraldButt') === seen; i++) {
		q = crowned();
		go(q.x - h.x, q.y - h.y, .1, more);
	}
	go(-1, 0, .5, more);
	assert(stat('heraldBrood') >= 3);
});

test('#687 «Выводок»: a small one may be hit apart from the big bell', () => {
	const { h, foe, go, stat } = fight(HAT);
	foe(90, 0, 1);
	for (let i = 0; i < 30 && !h.arsenalState?.evo?.brood; i++) go(0, 0, .1);
	go(0, 0, .5);
	const s = h.arsenalState.evo.brood[2], hat = h.arsenalState.evo.hat;
	// From the side where the big one is not.
	const a = Math.atan2(s.y - hat.y, s.x - hat.x);
	h.x = s.x + 50 * Math.cos(a);
	h.y = s.y + 50 * Math.sin(a);
	for (let i = 0; i < 12 && !stat('heraldBrood'); i++) go(s.x - h.x, s.y - h.y, dt);
	assert.equal(stat('heraldBrood'), 1);
	assert.equal(stat('heraldButt'), 0);
});

test('#687 «Нахлобучка»: an ally may pass the bell, a boss sends it back and is never moved by it', () => {
	const { room, h, b, foe, go, stat } = fight(['heraldHat'], { ally: true });
	const lord = foe(150, 0, 900);
	lord.boss = true;
	lord.speed = 0;
	go(0, 0, .6);
	const q = h.arsenalState.evo.hat;
	assert.equal(q.mode, 3, 'nobody to wear it');
	assert(q.x > h.x);
	const at = [lord.x, lord.y];
	b.x = q.x - 90;
	b.y = q.y;
	for (let i = 0; i < 12; i++) {
		room.onPos(2, { x: b.x + 8, y: b.y, fx: 1, fy: 0, epoch: b.moveEpoch ?? 0 });
		go(0, 0, dt);
	}
	assert.equal(stat('heraldButt'), 1);
	const hp = lord.hp;
	go(0, 0, .5);
	assert(stat('heraldTennis') >= 1);
	assert(lord.hp < hp);
	assert.deepEqual([lord.x, lord.y], at);
	assert.equal(b.hp, 900);
});

test('#687 «С ветерком»: the ride starts with the dash, throws the pack, protects from ordinary bites and ends by itself', () => {
	const { room, h, foe, go, dash, stat } = fight(['heraldRide']);
	for (let i = 0; i < 14; i++) foe(150 + i * 42, (i % 3 - 1) * 26, 40);
	go(1, 0, .1);
	const x = h.x, hp = h.hp;
	dash(1, 0);
	assert(h.mount && h.mount.glide);
	go(1, 0, 1.4);
	assert(h.x - x > 420, 'far ' + (h.x - x));
	assert(stat('heraldRammed') >= 6, 'rammed ' + stat('heraldRammed'));
	assert.equal(h.hp, hp);
	assert.equal(extraRow(h, room)[2][1], stat('heraldRammed'));
	go(1, 0, 4);
	assert.equal(h.mount, null);
	assert.equal(h.arsenalState.evo.ride, null);
	assert(!extraRow(h, room)?.[3], 'no ice without the development');
});

test('#687 «С ветерком»: released keys end it, an empty dash only runs further, without the card a dash is a dash', () => {
	const a = fight(['heraldRide']);
	a.dash(0, 1);
	a.go(0, 1, .5);
	assert(a.h.mount);
	a.go(0, 0, .5);
	assert.equal(a.h.mount, null);
	const b = fight([]);
	b.dash(0, 1);
	b.go(0, 1, .5);
	assert.equal(b.h.mount, undefined);
});

test('#687 «С ветерком»: a boss is a bumper, he stays where he was and the hero bounces off', () => {
	const { room, h, foe, go, dash, stat } = fight(['heraldRide']);
	const lord = foe(260, 0, 900);
	lord.boss = true;
	lord.speed = 0;
	const at = [lord.x, lord.y];
	dash(1, 0);
	let back = false;
	go(1, 0, .8, () => { back ||= stat('heraldBumper') > 0 && h.x < at[0] - 80; });
	assert(back);
	assert(lord.hp < lord.maxHp);
	assert.deepEqual([lord.x, lord.y], at);
	assert.equal(room.state, 'play');
});

test('#687 «Каток»: the chase slips without a wound, stepping back on the ice starts the ride again', () => {
	const { room, h, b, foe, go, dash, stat } = fight(RIDE, { ally: true });
	dash(1, 0);
	go(1, 0, 1.9);
	const ice = h.arsenalState.evo.ice.map(q => ({ ...q }));
	assert(ice.length > 4);
	const e = foe(0, 0, 30);
	e.x = ice[3].x;
	e.y = ice[3].y - 40;
	b.x = ice[2].x;
	b.y = ice[2].y;
	go(0, 1, .7);
	assert.equal(stat('heraldRink'), 1);
	assert.equal(e.hp, e.maxHp);
	assert(b.mount?.speed > 1);
	const last = ice.at(-1);
	for (let i = 0; i < 40 && !stat('heraldAgain'); i++) go(last.x - h.x, last.y - h.y, .1);
	assert.equal(stat('heraldAgain'), 1);
	assert(h.mount);
	go(1, 0, 8);
	assert.equal(h.mount, null);
	assert.equal(b.mount.until < room.time, true);
	assert(!extraRow(h, room)?.[3]);
});

test('#687 «Каток»: circling on the own ice does not make one endless ride', () => {
	const { room, h, foe, go, dash } = fight(RIDE);
	for (let i = 0; i < 40; i++) foe(Math.cos(i) * (60 + i * 6), Math.sin(i) * (60 + i * 6), 1e6);
	dash(1, 0);
	let ride = 0, longest = 0, total = 0, a = 0;
	go(1, 0, .3);
	for (let i = 0; i < 300; i++) {
		a += .1 * 5;
		go(Math.cos(a), Math.sin(a), .1);
		ride = h.mount?.until > room.time ? ride + .1 : 0;
		total += ride ? .1 : 0;
		longest = Math.max(longest, ride);
	}
	assert(longest > 2 && longest < 7, 'longest ride ' + longest);
	assert(total < 21, 'mounted ' + total + ' s of 30');
});

test('#687 «Гуськом»: a walking ringer collects a queue that repeats his way, a stop lays it down', () => {
	const { room, h, foe, go, stat } = fight(['heraldTail']);
	const pack = Array.from({ length: 6 }, (_, i) => foe(80 + i * 12, (i - 2) * 24, 40));
	const hp = h.hp;
	go(-1, 0, 2.2);
	assert(stat('heraldTail') >= 5, 'asleep ' + stat('heraldTail'));
	assert.equal(h.hp, hp);
	assert.equal(pack.filter(e => e.dead).length, 0);
	const ids = extraRow(h, room)[4];
	assert.equal(ids.length, held(h, 'heraldTail').length);
	const d = ids.map(id => { const e = pack.find(o => o.id === id); return Math.hypot(e.x - h.x, e.y - h.y); });
	assert(d.every((v, i) => !i || v > d[i - 1]), 'in line ' + d.map(Math.round));
	const lying = () => pack.filter(e => e.hold?.data?.kind === 7).length;
	const stood = pack.map(e => [e.x, e.y]);
	go(0, 0, 1);
	assert.equal(stat('heraldCollapse'), 1);
	assert(stat('heraldFell') >= 5);
	assert(lying() >= 4, 'the row stays on the ground for a moment, ' + lying());
	assert(pack.every((e, i) => Math.hypot(e.x - stood[i][0], e.y - stood[i][1]) < 110), 'and lies where it stood');
	go(0, 0, 1);
	assert.equal(lying(), 0);
	assert(pack.filter(e => e.hp < e.maxHp).length >= 5);
	assert(!extraRow(h, room)?.[7]);
});

test('#687 «Гуськом»: whoever stands puts nobody to sleep; without a stop the oldest ones sit down one by one and nobody falls', () => {
	const a = fight(['heraldTail']);
	a.foe(100, 0, 60);
	a.go(0, 0, 2);
	assert.equal(a.stat('heraldTail'), 0);
	const b = fight(['heraldTail']), e = b.foe(100, 0, 60);
	b.go(-1, 0, 1.5);
	assert.equal(b.stat('heraldTail'), 1);
	assert.equal(e.hp, e.maxHp);
	let sat = false;
	b.go(-1, 0, 6.5, () => { sat ||= e.hold?.data?.kind === 8; });
	assert(sat);
	assert.equal(b.stat('heraldYawn') >= 1, true);
	assert.equal(b.stat('heraldCollapse') + b.stat('heraldFell'), 0);
	assert(e.dead || e.hp < e.maxHp, 'the slept blows come later, not never');
});

test('#687 «Гуськом» and «Куча-мала»: a late packet is not a stop, a real stop lays the line down within a quarter of a second', () => {
	for (const late of [k => (k % 9 === 5 ? .15 : 0), k => (k % 9 === 5 ? .25 : 0), k => (k % 20 === 12 ? .4 : 0), k => .06 * (k * 7 % 5) / 4]) {
		const { h, foe, go, lag, stat } = fight(TAIL);
		for (let i = 0; i < 6; i++) foe(80 + i * 12, (i - 2) * 24, 400);
		lag(-1, 0, 4, late);
		assert(stat('heraldTail') >= 5, 'asleep ' + stat('heraldTail'));
		assert.equal(stat('heraldCollapse') + stat('heraldFell') + stat('heraldPile'), 0);
		assert(h.arsenalState.evo.tail.length >= 5);
		go(0, 0, .25);
		assert.equal(stat('heraldCollapse'), 1);
	}
});

test('#687 «С ветерком» and «Каток»: late packets neither throw the rider out nor cut his track', () => {
	const time = late => {
		const { h, lag, dash, room } = fight(RIDE);
		dash(1, 0);
		const from = room.time;
		let end = null;
		lag(1, 0, 3, late, () => { if (end === null && !h.arsenalState.evo.ride) end = room.time - from; });
		const ice = h.arsenalState.evo.ice;
		assert(ice.length > 8);
		for (let i = 1; i < ice.length; i++) assert(Math.hypot(ice[i].x - ice[i - 1].x, ice[i].y - ice[i - 1].y) < 42);
		return end;
	};
	const even = time(() => 0);
	assert(even > 1.6);
	for (const late of [.15, .25, .35, .45]) assert(Math.abs(time(k => (k % 12 === 5 ? late : 0)) - even) < .05, 'late by ' + late);
});

test('#687 «Куча-мала»: the fallen snore even when beaten, the next chaser trips once over each heap', () => {
	const { room, h, foe, go, stat } = fight(TAIL);
	for (let i = 0; i < 6; i++) foe(80 + i * 12, (i - 2) * 24, 40);
	go(-1, 0, 2.2);
	go(0, 0, .7);
	const heaps = extraRow(h, room)[7];
	assert(heaps.length >= 5 && heaps.length <= 30);
	const list = h.arsenalState.evo.heaps;
	assert(list.every((p, i) => list.every((o, k) => k <= i || Math.hypot(p.x - o.x, p.y - o.y) >= 90)), 'near ones are one');
	const q = h.arsenalState.evo.heaps[0], e = foe(q.x - h.x + 60, q.y - h.y, 60);
	go(-1, 0, 1.2);
	assert(stat('heraldPile') >= 1);
	assert(e.dead || e.hold || e.hp < e.maxHp);
	go(-1, 0, 7);
	assert(!extraRow(h, room)?.[7]);
});

test('#687 «Нахлобучка»: against one big foe on any side nearly every butt comes home, the bell returns between them', () => {
	const { h, foe, go, stat } = fight(['heraldHat']);
	const lord = foe(170, 0, 90000);
	lord.boss = true;
	lord.speed = 0;
	for (let i = 0; i < 90 && stat('heraldButt') < 12; i++) {
		const q = h.arsenalState?.evo?.hat, a = i * .45;
		// He keeps running around, sometimes behind the hero's back.
		lord.x = h.x + 190 * Math.cos(a);
		lord.y = h.y + 190 * Math.sin(a);
		if (q && q.mode !== 2 && q.mode !== 4) go(q.x - h.x, q.y - h.y, .3);
		else go(Math.cos(i), Math.sin(i), .3);
		if (q?.mode === 3 && q.wall) assert(Math.hypot(q.x - h.x, q.y - h.y) < 190);
	}
	assert(stat('heraldButt') >= 10, 'butts ' + stat('heraldButt'));
	assert(stat('heraldTennis') >= stat('heraldButt') * .8, stat('heraldTennis') + ' of ' + stat('heraldButt'));
});

test('#687 «Каток»: a steep track has no holes and carries the hero back to its other end', () => {
	const { h, go, dash, stat } = fight(RIDE);
	dash(0, -1);
	go(0, -1, 1.9);
	const ice = h.arsenalState.evo.ice.map(q => ({ ...q }));
	assert(ice.length > 8);
	for (let i = 1; i < ice.length; i++) assert(Math.hypot(ice[i].x - ice[i - 1].x, ice[i].y - ice[i - 1].y) < 42);
	go(1, 0, .6);
	go(-1, 1, .5);
	assert.equal(stat('heraldAgain'), 1);
	const y = h.y;
	// Not quite along: a person never holds the line exactly.
	for (let i = 0; i < 12 && h.mount; i++) go(i % 2 ? .35 : -.35, 1, .15);
	assert(h.y - y > 330, 'rode back ' + Math.round(h.y - y));
	assert.equal(stat('heraldAgain'), 1);
});

test('#687 «Гуськом»: the boss neither sleeps nor falls, his empty bells fly back to him', () => {
	const { h, foe, go, stat, room } = fight(['heraldTail']);
	const lord = foe(90, 0, 900);
	lord.boss = true;
	lord.speed = 60;
	go(-1, 0, 1.6);
	assert(stat('heraldJingle') >= 1);
	assert(extraRow(h, room)[5].length >= 2);
	assert.equal(lord.hold, undefined);
	const hp = lord.hp;
	go(0, 0, .15);
	go(0, 0, .6);
	assert(lord.hp < hp);
});

test('#687 herald: a fall, an exit, a jump and the finale free everybody and leave no thing behind', () => {
	for (const reset of [
		({ h }) => { h.st = 1; },
		({ h }) => { h.offline = true; },
		({ h }) => { h.x += 900; },
		({ room }) => { room.fin = { cx: 0, cy: 0, r: 1e5 }; },
	]) {
		const s = fight([...HAT, 'heraldRide', 'heraldTail'], { ally: true }), { room, h, foe, go, dash } = s;
		for (let i = 0; i < 12; i++) foe(150 * Math.cos(i), 150 * Math.sin(i), 60);
		for (let i = 0; i < 40 && !(h.evoHeld?.size > 2); i++) go(-1, 0, .1);
		dash(-1, 0);
		go(-1, 0, .4);
		assert(h.evoHeld?.size > 0);
		const old = h.arsenalState.evo, holds = [...h.evoHeld].map(e => e.hold).filter(q => q.key !== 'heraldBody');
		assert(holds.length);
		reset(s);
		const step = room.updateFinale;
		room.updateFinale = () => {};
		room.finaleWall = () => {};
		room.tick(dt);
		room.tick(dt);
		assert.notEqual(h.arsenalState?.evo, old);
		assert.equal([...h.evoHeld].filter(e => !e.dead && holds.includes(e.hold)).length, 0);
		h.offline = false;
		h.st = 0;
		assert(!extraRow(h, room)?.[2]);
		room.updateFinale = step;
	}
});

test('#687 herald: every set of up to four special cards survives 20 seconds of real waves with dashes', () => {
	const pairs = [HAT, RIDE, TAIL], sets = [];
	for (let m = 1; m < 27; m++) {
		const set = pairs.flatMap((p, i) => p.slice(0, Math.floor(m / 3 ** i) % 3));
		if (set.length <= 4) sets.push(set);
	}
	assert(sets.length > 20);
	for (const [n, set] of sets.entries()) {
		const { room, h, foe, go, dash } = fight(['teeth', 'special', 'spring', ...set], { waves: true, at: 120 + n * 7, ally: n % 2 === 0 });
		h.maxHp = h.hp = 5000;
		for (let i = 0; i < 24; i++) foe(260 * Math.cos(i), 260 * Math.sin(i), 1.5, i % 8 ? i % 3 ? 'ghoul' : 'bat' : 'brute');
		for (let k = 0; k < 20; k++) {
			if (k % 5 === 2) { h.dashReadyAt = 0; dash(Math.cos(k), Math.sin(k)); }
			go(k % 4 === 3 ? 0 : Math.cos(k * 1.7), k % 4 === 3 ? 0 : Math.sin(k * 1.7), 1);
			assert(JSON.stringify(arsenalRow(h, room)).length < 1500, 'the row stays short');
		}
		assert.equal(h.st, 0);
		assert(set.some(id => h.arsenalStats[id] > 0), set.join());
	}
});

test('#687 herald: the first waves of plain ghouls are enough for every move', () => {
	for (const [cards, stat] of [[['heraldHat'], 'heraldPins'], [['heraldRide'], 'heraldRammed'], [['heraldTail'], 'heraldFell']]) {
		const s = fight(cards, { waves: true, at: 80 });
		s.h.maxHp = s.h.hp = 5000;
		for (let k = 0; k < 60; k++) {
			const near = s.room.enemies.filter(e => !e.dead && !e.hold && Math.hypot(e.x - s.h.x, e.y - s.h.y) < 380);
			const x = near.reduce((a, e) => a + e.x - s.h.x, 0), y = near.reduce((a, e) => a + e.y - s.h.y, 0), q = s.h.arsenalState?.evo?.hat;
			const f = near.sort((a, b) => Math.hypot(a.x - s.h.x, a.y - s.h.y) - Math.hypot(b.x - s.h.x, b.y - s.h.y))[0];
			if (near.length > 2 && (s.h.dashReadyAt ?? 0) <= s.room.time) s.dash(f.x - s.h.x, f.y - s.h.y);
			if (s.h.mount && f) s.go(f.x - s.h.x, f.y - s.h.y, .3);
			else if (k % 6 === 5) s.go(0, 0, .3);
			else if (q && q.mode !== 2 && k % 3 === 2) s.go(q.x - s.h.x, q.y - s.h.y, .5);
			else s.go(-x || 1, -y, .5);
		}
		assert(s.stat(stat) >= 3, stat + ' ' + s.stat(stat));
	}
});
