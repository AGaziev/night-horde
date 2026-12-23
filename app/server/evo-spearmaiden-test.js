// #687: run, dash and stop of the spearmaiden through a real room and real position packets.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Room } from './game.js';
import { TICK_HZ } from '../public/shared/content.js';
import { gearOf, generator } from '../public/shared/arsenal.js';
import { arsenalRow } from './arsenal-combat.js';
import { heldBy } from './evo-puppet.js';

const dt = 1 / TICK_HZ, WEDGE = 'ranks', SKEWER = 'spearmaidenSkewer', FENCE = 'spearmaidenFence', HARNESS = 'spearmaidenHarness',
	POLE = 'spearmaidenMaypole', TRANSFER = 'spearmaidenTransfer';

function fight(cards, { ally = false, levels = true, time = 100, throws = false } = {}) {
	Math.random = generator(77);
	const room = new Room('SPEAR', () => {}, { smithy: true, forgeItems: true, forgeLevels: levels });
	room.addPlayer(1, 'A', 'spearmaiden');
	if (ally) room.addPlayer(2, 'B', 'knight');
	assert(room.start());
	room.spawn = () => {};
	room.events.next = room.nextEliteT = room.nextInvasionT = Infinity;
	room.peaks = [];
	room.bossAt = [];
	room.enemies.length = 0;
	room.time = time;
	const h = room.heroes.get(1), b = room.heroes.get(2);
	if (b) { b.x = h.x + 900; b.y = h.y; b.maxHp = b.hp = 1e6; b.weapons.get('whip').t = 1e9; }
	h.maxHp = h.hp = 1e6;
	h.smithy.items = [...cards];
	h.smithy.stage = cards.length;
	h.arsenal = gearOf(cards);
	room.recalcMods(h);
	if (!throws) h.weapons.get('spear').t = 1e9;
	h.lastPosT = room.time;
	const foe = (x, y, hp = 1000, type = 'ghoul') => {
		const e = room.spawnEnemy(type, [h], 1, [h.x + x, h.y + y]);
		e.hp = e.maxHp = hp;
		room.rebuildGrid();
		return e;
	};
	let seq = 0;
	// One packet in two ticks, the way a browser sends them.
	const go = (x, y, seconds, each) => {
		const l = Math.hypot(x, y) || 1;
		for (let i = 0; i < Math.round(seconds * TICK_HZ); i++) {
			if (i % 2 === 0) room.handle(1, { t: 'pos', seq: ++seq, epoch: h.moveEpoch ?? 0, x: h.x + x / l * 10 * !!(x || y), y: h.y + y / l * 10 * !!(x || y), fx: x || 1, fy: y });
			room.tick(dt);
			each?.();
		}
	};
	const stop = (seconds, each) => go(0, 0, seconds, each);
	const dash = (x, y) => {
		h.dashReadyAt = 0;
		room.handle(1, { t: 'dash', x, y, run: room.runLog.id, request: (h.dashAcceptedRequest ?? 0) + 1, expiresAt: Date.now() + 1400 });
		assert(h.dash);
		for (let i = 0; i < 7; i++) room.tick(dt);
	};
	const row = () => arsenalRow(h, room);
	const held = key => room.enemies.filter(e => !e.dead && heldBy(e, h, key));
	return { room, h, b, foe, go, stop, dash, row, held };
}
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

test('#687 Without the cards run, dash and stop leave nothing on the field', () => {
	for (const cards of [[], ['teeth']]) {
		const { foe, go, stop, dash, row, h } = fight(cards), e = foe(70, 0);
		go(1, 0, .8); dash(1, 0); go(0, 1, .5); stop(.6);
		assert.equal(e.hp, e.maxHp);
		assert.equal(row()[8], undefined);
		assert.equal(h.evoHeld, undefined);
	}
	const { go, stop, dash, row } = fight([WEDGE, FENCE, POLE], { levels: false });
	go(1, 0, .8); dash(1, 0); stop(.6);
	assert.equal(row()[8], undefined);
});

test('#687 The wedge parts walkers without a bite, pokes the big ones and leaves shooters alone', () => {
	const { h, room, foe, go, row } = fight([WEDGE]);
	h.maxHp = h.hp = 500;
	const wall = [foe(150, -12), foe(155, 0), foe(160, 12)], big = foe(330, 0, 1e5, 'brute'), shooter = foe(200, 30, 1e5, 'spitter');
	const y = shooter.y;
	go(1, 0, .8);
	assert(wall.every(e => Math.abs(e.y - h.y) > 40), 'a clear lane');
	assert.equal(h.hp, 500);
	assert.equal(row()[8][1], 100);
	assert(row()[8][3].length >= 2);
	assert(Math.abs(shooter.y - y) < 40);
	go(1, 0, .5);
	assert(big.hp < big.maxHp);
	assert(Math.abs(big.y - h.y) < 30, 'a brute is not pushed');
	assert(room.enemies.every(e => !e.dead));
});

test('#687 The point follows the run in a bend, lifts on a stop and on a turn back', () => {
	const { go, stop, row } = fight([WEDGE]);
	go(1, 0, .6);
	assert.equal(row()[8][0], 0);
	go(1, 1, .1);
	assert(row()[8][0] > 100 && row()[8][0] < 786, 'on its way, not a jump');
	assert.equal(row()[8][1], 100, 'a bend keeps the wedge open');
	go(1, 1, .3);
	assert.equal(row()[8][0], 785);
	go(-1, -1, .07);
	assert(row()[8][1] < 100);
	go(-1, -1, .5);
	assert.equal(row()[8][1], 100);
	stop(.3);
	assert.equal(row()[8], undefined);
});

test('#687 The point is low through a dash and works at once after it', () => {
	const { foe, go, dash, h, row } = fight([WEDGE]);
	dash(1, 0);
	const e = foe(80, 5);
	go(1, 0, .1);
	assert.equal(row()[8][1], 100);
	assert(e.hold && Math.abs(e.y - h.y) > 40);
});

test('#687 A connection lost inside a dash does not leave the point down', () => {
	const { room, dash, row } = fight([WEDGE]);
	dash(1, 0);
	assert.equal(row()[8][1], 100);
	for (let i = 0; i < 30; i++) room.tick(dt);
	assert.equal(row()[8], undefined);
});

test('#687 A weak body falls behind the runner, not at the touch of the wedge', () => {
	const { foe, go } = fight([WEDGE]), e = foe(150, 6, 1);
	go(1, 0, .6);
	assert.equal(e.dead, false);
	go(1, 0, 1.2);
	assert.equal(e.dead, true);
});

test('#687 Five ride the spear through gentle bends, one sharp turn throws them the old way', () => {
	const { h, room, foe, go, row, held } = fight([WEDGE, SKEWER]);
	for (let i = 0; i < 7; i++) foe(140 + i * 26, i % 2 ? 6 : -6);
	go(1, 0, 1);
	assert.equal(row()[8][2].length, 5);
	const riders = held('spearRide');
	assert(riders.every(e => dist(e, h) < 130 && e.hp === e.maxHp), 'no damage on the shaft');
	go(1, 1, .4); go(0, 1, .4); go(-1, 1, .4);
	assert.equal(row()[8][2].length, 5, 'three bends of 45 degrees keep the load');
	const pack = [-20, 0, 20].map(j => foe(-200 + j, 200 - j * -1));
	go(1, 1, .07);
	assert.equal(row()[8][2].length, 0);
	assert(row()[9][1], 'the bundle is in the air');
	go(1, 1, 1);
	assert(riders.every(e => e.x < h.x - 90 && e.y > h.y - 120));
	assert(pack.some(e => heldBy(e, h, 'spearDown')), 'the pack lies');
	const near = pack.concat(riders).filter(e => dist(e, h) < 60);
	assert.equal(near.length, 0);
	go(1, 1, 1.6);
	assert(riders.every(e => e.hp < e.maxHp && !e.hold), 'one blow each, then up again');
	assert(room.enemies.every(e => !e.dead));
});

test('#687 The load leaves the spear on a stop, a dash and after five seconds', () => {
	for (const how of ['stop', 'dash', 'time']) {
		const { foe, go, stop, dash, row, held } = fight([WEDGE, SKEWER]);
		foe(140, 4); foe(170, -4);
		go(1, 0, .9);
		assert.equal(held('spearRide').length, 2, how);
		if (how === 'stop') stop(.3);
		if (how === 'dash') dash(0, 1);
		if (how === 'time') go(1, 0, 4.7);
		assert.equal(held('spearRide').length, 0, how);
		go(1, 0, 1);
		assert.equal(held('spearDown').length > 0 || row()[9] === undefined, true);
	}
});

test('#687 A bundle breaks on a boss with a blow that grows with the load', () => {
	const hit = n => {
		const { foe, go } = fight([WEDGE, SKEWER]);
		for (let i = 0; i < n; i++) foe(130 + i * 24, 0);
		go(1, 0, .9);
		const boss = foe(230, 0, 1e6);
		boss.boss = true;
		go(0, 1, .8);
		return boss.maxHp - boss.hp;
	};
	assert(hit(4) > hit(1) && hit(1) > 0);
});

test('#687 The fence stands between her and the chase, the pack hangs and does not bite', () => {
	const { h, foe, go, dash, row, held } = fight([FENCE]);
	const pack = [];
	for (let i = 0; i < 12; i++) pack.push(foe(-60 - (i % 3) * 26, (Math.floor(i / 3) - 1.5) * 40));
	const brute = foe(-30, 0, 1e5, 'brute');
	dash(1, 0);
	const f = row()[9][2];
	assert(f && f[0] < h.x && h.x - f[0] <= 170);
	go(1, 0, 1.6);
	assert(held('spearHang').length >= 8);
	assert(held('spearHang').every(e => e.hp === e.maxHp));
	assert(held('spearHang').every(e => dist(e, { x: f[0], y: f[1] }) < 190));
	go(1, 0, 2.2);
	assert(brute.x > f[0], 'a brute steps over');
	assert(brute.hp < brute.maxHp);
	go(1, 0, 1);
	assert.equal(row()[9]?.[2] || 0, 0, 'it falls by itself');
	assert(held('spearDown').length >= 8);
	go(1, 0, 2);
	assert(pack.every(e => !e.hold));
	assert(pack.filter(e => e.hp < e.maxHp).length >= 8);
});

test('#687 A new dash calls the hanging ones over to the new fence, a far fence falls, a short dash builds nothing', () => {
	const pack = foe => { for (let i = 0; i < 10; i++) foe(-70 - (i % 2) * 24, (Math.floor(i / 2) - 2) * 34); };
	for (const cards of [[FENCE], [FENCE, HARNESS]]) {
		const { room, h, foe, go, dash, row, held } = fight(cards);
		pack(foe);
		dash(1, 0);
		const first = row()[9][2];
		go(1, 0, .9);
		const gang = held('spearHang');
		assert(gang.length >= 6);
		dash(0, 1);
		go(0, 1, .1);
		const f = h.arsenalState.spearFence;
		assert.notEqual(row()[9][2][4], first[4]);
		assert(gang.every(e => heldBy(e, h, 'spearHang')), 'nobody falls');
		assert(gang.every(e => e.hp === e.maxHp));
		assert.equal(room.fx.filter(e => e[0] === 'forgefx' && e[2] === 22).length <= 1, true);
		go(0, 1, .55);
		assert(gang.every(e => dist(e, f) < 200), 'all of them are on the new one');
		if (cards.length > 1) { go(0, 1, .8); assert.equal(row()[9][2][6], 1, 'and rush again'); }
	}
	{
		const { h, foe, go, dash, held } = fight([FENCE]);
		pack(foe);
		dash(1, 0);
		go(1, 0, 1);
		const gang = held('spearHang');
		assert(gang.length >= 6);
		h.arsenalState.spearFence.x -= 400;
		dash(1, 0);
		go(1, 0, .1);
		assert(gang.every(e => heldBy(e, h, 'spearDown')), 'left behind');
	}
	{
		const { room, h, foe, go, dash, held } = fight([FENCE, HARNESS]);
		pack(foe);
		dash(1, 0);
		go(1, 0, .8);
		const gang = held('spearHang');
		const fell = new Set(), look = () => { for (const e of gang) if (!heldBy(e, h, 'spearHang')) fell.add(e); };
		for (let i = 0; i < 4; i++) { go(1, 0, 2.2, look); assert.equal(fell.size, 0); dash(i % 2 ? 1 : -1, 0); }
		go(1, 0, 1.5, look);
		assert.equal(fell.size, gang.length, 'ten seconds at most');
		assert(room.enemies.every(e => !e.dead));
	}
});

test('#687 A throw looks for the crowd: a little ahead, then wider, at last over the shoulder', () => {
	for (const [x, y] of [[240, 20], [130, 190], [130, -190], [-210, 30]]) {
		const { h, room, foe, go, held } = fight([WEDGE, SKEWER]);
		foe(140, 0); foe(168, 0);
		go(1, 0, .9);
		assert.equal(held('spearRide').length, 2);
		const pack = [-18, 0, 18].map(j => foe(x + j, y, 1000, 'skel'));
		for (const e of pack) e.speed = 0;
		go(0, -1, 1);
		assert(pack.some(e => e.hp < e.maxHp || e.hold?.key === 'spearDown'), `${x} ${y}`);
		assert(h.hp > 0 && room.enemies.every(e => !e.dead));
	}
});

test('#687 Out of a crowd both walls of the lane fall, a small group only steps aside', () => {
	for (const n of [3, 12]) {
		const { room, foe, go, held } = fight([WEDGE]);
		for (let i = 0; i < n; i++) foe(110 + i * 9, i % 2 ? 14 : -14);
		let most = 0;
		go(1, 0, 1.9, () => { most = Math.max(most, held('spearDown').length); });
		assert.equal(most > 0, n === 12);
		assert.equal(room.fx.filter(e => e[0] === 'forgefx' && e[2] === 3).length <= 1, true);
	}
});

test('#687 With the harness the hanging pack rushes after her and misses the turn', () => {
	const { h, foe, go, dash, row, held } = fight([FENCE, HARNESS]);
	h.maxHp = h.hp = 500;
	for (let i = 0; i < 10; i++) foe(-70 - (i % 2) * 24, (Math.floor(i / 2) - 2) * 34);
	dash(1, 0);
	go(1, 0, 2.3);
	const f = row()[9][2], n = f.length - 7;
	assert.equal(f[6], 1);
	assert(n >= 6);
	assert(dist(h, { x: f[0], y: f[1] }) < 150, 'at her heels');
	const crowd = [-30, 0, 30].map(j => foe(210, j));
	let passed = false, side = 0;
	go(0, 1, .9, () => { const g = row()[9]?.[2]; if (g && g[6] === 2) { passed = true; side = g[0] - h.x; } });
	assert(passed && side > 0, 'they run past the place of the turn');
	assert(crowd.some(e => e.hold), 'and sweep the ones who came');
	assert(h.hp > 480);
	go(-1, 0, 6.5);
	assert.equal(held('spearHang').length, 0);
});

test('#687 A stop plants one maypole, eight fly, the rest get heels, no one bites inside', () => {
	const { h, foe, go, stop, row, held } = fight([POLE]);
	h.maxHp = h.hp = 500;
	const pack = [];
	for (let i = 0; i < 16; i++) pack.push(foe(100 + Math.cos(i * .8) * (50 + i * 3), Math.sin(i * .8) * (50 + i * 3)));
	go(1, 0, .66);
	const hp = h.hp;
	stop(.6);
	const p = row()[9][3];
	assert.equal(p.slice(5).filter(Boolean).length, 8);
	assert.equal(held('spearRibbon').length, 8);
	stop(1.5);
	assert(hp - h.hp <= 20, 'a quiet middle');
	assert(held('spearRibbon').every(e => Math.abs(dist(e, { x: p[0], y: p[1] }) - 80) < 6 && e.hp === e.maxHp));
	assert.deepEqual(row()[9][3].slice(0, 3), p.slice(0, 3), 'a long stop is one pole');
	go(-1, 0, 3);
	assert.equal(row()[9]?.[3] || 0, 0);
	go(-1, 0, 2);
	assert(pack.filter(e => e.hp < e.maxHp).length >= 8);
	assert(pack.every(e => !e.hold));
});

test('#687 A late packet is not a stop', () => {
	const { room, h, foe, go, row } = fight([POLE]);
	foe(200, 0);
	go(1, 0, .5);
	for (let i = 0; i < 12; i++) room.tick(dt);
	assert.equal(row()[9]?.[3] || 0, 0);
	assert(h);
});

test('#687 The next stop pulls the riders over through the chase, without the card they are thrown', () => {
	for (const cards of [[POLE], [POLE, TRANSFER]]) {
		const { h, foe, go, stop, row, held } = fight(cards);
		for (let i = 0; i < 8; i++) foe(Math.cos(i) * 70, Math.sin(i) * 70);
		stop(.7);
		const riders = held('spearRibbon');
		assert(riders.length >= 6);
		go(1, 0, 1.4);
		const between = [-15, 0, 15].map(j => foe(-110, j));
		stop(.25);
		if (cards.length === 1) { assert(riders.every(e => !heldBy(e, h, 'spearRibbon'))); continue; }
		assert(row()[9][3][4] > 0, 'on the way');
		stop(.6);
		assert(riders.filter(e => heldBy(e, h, 'spearRibbon')).length >= 6);
		assert(riders.every(e => dist(e, h) < 130));
		assert(between.some(e => e.x !== undefined && (e.hold || e.hp < e.maxHp)));
	}
});

test('#687 A blow waits until a rider is down, a teammate gets the credit for it', () => {
	const { room, h, b, foe, stop, go, held } = fight([POLE], { ally: true });
	foe(60, 0, 5); foe(-60, 0, 5);
	stop(.6);
	const e = held('spearRibbon')[0], kills = b.kills;
	room.hurtEnemy(e, 100, b, room.weaponSource(b, { weapon: 'whip', tags: [] }));
	assert.equal(e.dead, false);
	go(1, 0, 7);
	assert.equal(e.dead, true);
	assert.equal(b.kills, kills + 1);
	assert.equal(h.st, 0);
});

test('#687 Moves meet: the load takes ribbons, the bundle hangs on the fence, the rushing fence spins on the pole', () => {
	{
		const { foe, go, stop, held } = fight([WEDGE, SKEWER, POLE]);
		foe(140, 0); foe(168, 4); foe(196, -4);
		go(1, 0, .9);
		assert.equal(held('spearRide').length, 3);
		stop(.4);
		assert.equal(held('spearRibbon').length, 3);
	}
	{
		const { h, foe, go, dash, held } = fight([WEDGE, SKEWER, FENCE]);
		const far = foe(10, 0, 1e5, 'skel');
		dash(1, 0);
		assert(far.x < h.arsenalState.spearFence.x);
		const e = foe(-95, 0);
		go(-1, 0, .42);
		assert(heldBy(e, h, 'spearRide'));
		go(0, 1, .4);
		assert(held('spearHang').includes(e));
	}
	{
		const { h, foe, go, stop, dash, row } = fight([FENCE, HARNESS, POLE]);
		for (let i = 0; i < 10; i++) foe(-70 - (i % 2) * 24, (Math.floor(i / 2) - 2) * 34);
		dash(1, 0);
		go(1, 0, 1.6);
		stop(1.4);
		assert.equal(row()[9][2][6], 4, 'a propeller');
		assert(dist({ x: row()[9][2][0], y: row()[9][2][1] }, h) < 40);
		go(1, 0, 6);
		assert.equal(row()[9]?.[2] || 0, 0);
		assert.equal(h.evoHeld.size, 0);
	}
});

test('#687 No body is ever led beside a living teammate, boss, elite and guards are never led', () => {
	const { room, h, b, foe, go, dash, stop } = fight([WEDGE, SKEWER, FENCE, POLE], { ally: true });
	const guard = [['boss', true], ['elite', 'leech'], ['outpost', { x: h.x, y: h.y }], ['champion', true]].map(([k, v], i) => { const e = foe(90 + i * 20, (i - 2) * 22, 1e6); e[k] = v; return e; });
	for (let i = 0; i < 20; i++) foe(160 + i * 9, (i % 5 - 2) * 24);
	const check = () => assert(guard.every(e => !e.hold));
	go(1, 0, 1.4, check); go(0, 1, .6, check); dash(-1, 0); go(-1, 0, 1, check); stop(1, check);
	b.x = h.x + 160; b.y = h.y;
	const hp = b.hp;
	go(1, 0, 5, () => { for (const e of room.enemies) if (e.hold?.key === 'spearDown' && e.hold.data.down && e.hold.from + .4 > room.time) assert(dist(e, b) > 45); });
	assert(b.hp <= hp);
});

test('#687 A fall, a leave, the finale and a jump of the hero free everyone at once', () => {
	for (const how of ['down', 'offline', 'fin', 'jump']) {
		const { room, h, foe, go, dash, stop, row } = fight([WEDGE, SKEWER, FENCE, POLE], { ally: true });
		for (let i = 0; i < 14; i++) foe(-90 + i * 26, (i % 3 - 1) * 26);
		dash(1, 0); go(1, 0, .8); stop(.4);
		assert(h.evoHeld.size > 0, how);
		const born = row()[9][3][2];
		if (how === 'down') h.st = 1;
		if (how === 'offline') h.offline = true;
		if (how === 'jump') h.x += 700;
		if (how === 'fin') { for (const e of room.enemies) if (e.hold) e.hold.fin = !e.hold.fin; h.arsenalState.spearPole.fin = true; if (h.arsenalState.spearFence) h.arsenalState.spearFence.fin = true; }
		room.tick(dt); room.tick(dt);
		if (how !== 'fin') assert(room.enemies.every(e => !['spearHang', 'spearRibbon'].includes(e.hold?.key)), how);
		if (how !== 'jump') { h.st = 0; h.offline = false; }
		room.tick(dt);
		assert.equal(row()[9]?.[2] || 0, 0, how);
		assert.notEqual(row()[9]?.[3]?.[2], born, how); // the finale may already have its own pole
	}
});

test('#687 Every set of up to four special cards survives a 20 second brawl', () => {
	const pairs = [[WEDGE, SKEWER], [FENCE, HARNESS], [POLE, TRANSFER]], sets = [];
	const branch = ([a, b]) => [[], [a], [a, b]];
	for (const A of branch(pairs[0])) for (const B of branch(pairs[1])) for (const C of branch(pairs[2])) {
		const set = [...A, ...B, ...C];
		if (set.length && set.length <= 4) sets.push(set);
	}
	assert(sets.length > 15);
	for (const [n, set] of sets.entries()) {
		const { room, h, foe, go, stop, dash } = fight(['teeth', 'special', ...set], { ally: n % 2 === 0, time: 140, throws: true });
		let i = 0, bytes = 0;
		const add = () => { for (let k = 0; k < 16; k++, i++) foe(Math.cos(i * 2.4) * (130 + i % 7 * 25), Math.sin(i * 2.4) * (130 + i % 7 * 25), i % 4 ? 30 : 160, ['ghoul', 'skel', 'bat', 'brute', 'spitter', 'bloater'][i % 11 % 6]); };
		const look = () => {
			const [, , , , , , , , a, b] = arsenalRow(h, room);
			bytes = Math.max(bytes, JSON.stringify([a ?? 0, b ?? 0]).length);
			for (const e of room.enemies) assert(Number.isFinite(e.x + e.y + e.hp), set.join());
			assert((h.evoHeld?.size ?? 0) <= 44);
		};
		for (let t = 0; t < 5; t++) {
			if (room.enemies.length < 70) add();
			go(1, t % 2, 1, look); go(0, 1, .7, look); dash(t % 2 ? -1 : 1, 0); go(-1, 0, .9, look); stop(.4, look); go(1, -1, .7, look);
		}
		assert.equal(h.st, 0);
		for (const id of set) assert(h.arsenalStats[id] > 0, `${id} in ${set.join()}`);
		assert(bytes < 700, bytes);
	}
});
