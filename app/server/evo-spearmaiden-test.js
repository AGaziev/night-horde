import { disableEvents } from './test-support/events.js';
// #687, #760: run, dash and turn of the spearmaiden through a real room and real position packets.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Room } from './game.js';
import { TICK_HZ } from '../public/shared/content.js';
import { gearOf, generator } from '../public/shared/arsenal.js';
import { arsenalRow } from './arsenal-combat.js';
import { heldBy } from './evo-puppet.js';

const dt = 1 / TICK_HZ, RANKS = 'ranks', FULL = 'spearmaidenFull', FENCE = 'spearmaidenFence', HEDGE = 'spearmaidenHedge',
	SWEEP = 'spearmaidenSweep', SECOND = 'spearmaidenSecond';

function fight(cards, { ally = false, levels = true, time = 100, throws = false } = {}) {
	Math.random = generator(77);
	const room = new Room('SPEAR', () => {}, { smithy: true, forgeItems: true, forgeLevels: levels });
	room.addPlayer(1, 'A', 'spearmaiden');
	if (ally) room.addPlayer(2, 'B', 'knight');
	assert(room.start());
	room.spawn = () => {};
	disableEvents(room);
	room.nextEliteT = room.nextInvasionT = Infinity;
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
	const did = id => h.arsenalStats?.[id] ?? 0;
	// Spears of the fence out of the packet, the way the page reads them.
	const stakes = () => { const f = row()[9]?.[1], out = []; if (f) for (let i = 2, x = f[0], y = f[1]; i < f.length; i += 3) out.push({ x: x += f[i], y: y += f[i + 1], a: f[i + 2] }); return out; };
	return { room, h, b, foe, go, stop, dash, row, held, did, stakes };
}
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

test('#760 Without the cards run, dash and turn leave nothing on the field', () => {
	for (const cards of [[], ['teeth']]) {
		const { foe, go, stop, dash, row, h } = fight(cards), e = foe(70, 0);
		go(1, 0, .8); dash(1, 0); go(0, 1, .5); go(0, -1, .5); stop(.6);
		assert.equal(e.hp, e.maxHp);
		assert.equal(row()[8], undefined);
		assert.equal(h.evoHeld, undefined);
	}
	const { go, stop, dash, row } = fight([RANKS, FENCE, SWEEP], { levels: false });
	go(1, 0, .8); dash(1, 0); go(-1, 0, .6); stop(.6);
	assert.equal(row()[8], undefined);
});

test('#760 The point takes five, they ride on fixed seats and bleed, the rest are parted', () => {
	const { h, room, foe, go, row, held } = fight([RANKS]);
	h.maxHp = h.hp = 500;
	const pack = Array.from({ length: 9 }, (_, i) => foe(140 + i * 24, i % 2 ? 6 : -6)), big = foe(560, 0, 1e5, 'brute'), shooter = foe(300, 34, 1e5, 'spitter');
	const y = shooter.y;
	go(1, 0, 1.5);
	const seats = row()[8][2];
	assert.equal(seats.filter(Boolean).length, 5);
	const riders = held('spearRide');
	for (const e of riders) {
		assert(Math.abs(e.y - h.y) < 1, 'on the shaft');
		assert(Math.abs(e.x - h.x - 40 - 19 * seats.indexOf(e.id)) < 1, 'on its seat');
		assert(e.hp < e.maxHp, 'and bleeds');
	}
	const hp = riders.map(e => e.hp);
	go(1, 0, .5);
	assert(riders.every((e, i) => e.hp < hp[i]));
	assert(pack.filter(e => !riders.includes(e)).every(e => Math.abs(e.y - h.y) > 25 || e.x < h.x), 'a clear lane');
	assert.equal(h.hp, 500);
	go(1, 0, .9);
	assert(big.hp < big.maxHp);
	assert(!big.hold && Math.abs(shooter.y - y) < 40);
	assert(room.enemies.every(e => !e.dead));
});

test('#760 Полное копьё срывает залп Трубача только при попадании остриём во время замаха', () => {
	const volley = (cards, x, y) => {
		const { room, h, foe, go, stop } = fight(cards);
		const shooter = foe(x, y, 1e5, 'sniper');
		shooter.shotT = 0;
		stop(.1);
		assert(shooter.windT > 0);
		go(1, 0, .5);
		stop(.5);
		assert(!shooter.hold && !shooter.dead);
		const fired = () => room.hostile.some(p => p.from === 'sniper:shot');
		const first = fired();
		if (!first) {
			assert(shooter.x > h.x && shooter.hp < shooter.maxHp);
			let next = false;
			stop(5, () => { next ||= fired(); });
			assert(next, 'после остановки героини Трубач снова может выстрелить');
		}
		return first;
	};
	assert.equal(volley([RANKS, FULL], 230, 0), false);
	assert.equal(volley([RANKS], 135, 0), true, 'попадание без развития оставляет залп');
	assert.equal(volley([RANKS, FULL], 230, 130), true, 'залп сбоку проходит');
});

test('#760 A dead rider frees its seat for the next one', () => {
	const { h, foe, go, row } = fight([RANKS]);
	for (let i = 0; i < 5; i++) foe(130 + i * 22, 0, 1);
	go(1, 0, 1.7);
	assert.equal(row()[8][2].filter(Boolean).length, 0);
	for (let i = 0; i < 7; i++) foe(130 + i * 22, 0);
	go(1, 0, 1.2);
	assert.equal(row()[8][2].filter(Boolean).length, 5);
	assert(h.arsenalStats[RANKS] >= 10);
});

test('#760 The load turns with the spear and slides off on a stop and on a turn back', () => {
	for (const how of ['stop', 'back']) {
		const { h, foe, go, stop, row, held } = fight([RANKS]);
		for (let i = 0; i < 6; i++) foe(140 + i * 22, i % 2 ? 6 : -6);
		go(1, 0, 1);
		go(1, 1, .4); go(0, 1, .4); go(-1, 1, .4);
		const riders = held('spearRide');
		assert.equal(riders.length, 5, 'bends keep the load');
		if (how === 'stop') stop(.3); else go(1, -1, .1);
		assert.equal(held('spearRide').length, 0, how);
		assert(riders.every(e => heldBy(e, h, 'spearDown') && dist(e, h) < 190), 'nobody flies away');
		stop(1.4);
		assert(riders.every(e => !e.hold));
		assert.equal(row()[8], undefined);
	}
});

test('#760 The point follows the run in a bend and stays low through a dash', () => {
	const { go, dash, row, foe, held, h } = fight([RANKS]);
	go(1, 0, .6);
	assert.equal(row()[8][0], 0);
	go(1, 1, .1);
	assert(row()[8][0] > 100 && row()[8][0] < 786, 'on its way, not a jump');
	go(1, 1, .3);
	assert.equal(row()[8][0], 785);
	for (let i = 0; i < 4; i++) foe(100 + i * 15, 100 + i * 15);
	go(1, 1, .6);
	const n = held('spearRide').length;
	assert(n >= 3);
	dash(1, 1);
	assert.equal(row()[8][1], 100);
	assert.equal(held('spearRide').length, n, 'a dash ahead keeps them');
	assert(held('spearRide').every(e => dist(e, h) < 130));
	dash(-1, -1);
	assert.equal(held('spearRide').length, 0, 'a dash back leaves them');
});

test('#760 The full spear takes ten and a stop drops all of them at once, harder with a full shaft', () => {
	const hit = n => {
		const { foe, go, stop, row, held, did, room } = fight([RANKS, FULL]);
		for (let i = 0; i < n; i++) foe(240 + i * 20, i % 2 ? 6 : -6, 1e5);
		go(1, 0, 1.9);
		const riders = held('spearRide');
		assert.equal(row()[8][2].filter(Boolean).length, Math.min(10, n));
		const hp = riders.map(e => e.hp);
		stop(.18);
		assert(riders.every(e => heldBy(e, room.heroes.get(1), 'spearDown')), 'all in one moment');
		assert.equal(did(FULL), 1);
		stop(1.6);
		return Math.min(...riders.map((e, i) => hp[i] - e.hp));
	};
	const few = hit(2), full = hit(12);
	assert(full > few * 1.8, `${few} ${full}`);
});

test('#760 On the full spear weak bodies last until the stop, then die together', () => {
	const { room, foe, go, stop, row } = fight([RANKS, FULL]);
	const pack = Array.from({ length: 8 }, (_, i) => foe(230 + i * 22, i % 2 ? 6 : -6, 20));
	go(1, 0, 2.2);
	assert.equal(row()[8][2].filter(Boolean).length, 8);
	assert(pack.every(e => !e.dead));
	let first = 0, last = 0;
	stop(1, () => { const n = pack.filter(e => e.dead).length; if (n && !first) first = room.time; if (n === 8 && !last) last = room.time; });
	assert(last && last - first < .1);
});

test('#760 The fence stands between her and the chase, they run into it and get pricked, nobody is held', () => {
	const { h, room, foe, go, dash, stakes, did } = fight([FENCE]), pack = [];
	for (let i = 0; i < 12; i++) pack.push(foe(-70 - (i % 3) * 26, (Math.floor(i / 3) - 1.5) * 40));
	dash(1, 0);
	const f = stakes(), x = f[5].x;
	assert(f.length === 10 && x < h.x && h.x - x <= 205);
	assert(f.every(p => p.a === 8), 'points to the chase');
	go(1, 0, 1.9);
	assert(pack.every(e => !e.hold));
	assert(pack.every(e => e.x < x + 40), 'all of them are still behind it');
	assert(pack.filter(e => e.hp < e.maxHp).length >= 8);
	assert(did(FENCE) >= 8);
	go(1, 0, 2.9);
	assert.equal(stakes().length, 0, 'it goes by itself');
	assert(room.enemies.every(e => !e.dead));
});

test('#760 A big one breaks a gap, a dash into an empty field still leaves a fence, a short one does not', () => {
	const { foe, go, dash, stakes } = fight([FENCE]), brute = foe(30, 0, 1e5, 'brute');
	dash(1, 0);
	assert.equal(stakes().length, 10);
	go(1, 0, 2.4);
	assert(brute.hp < brute.maxHp);
	const left = stakes().length;
	assert(left < 10 && left >= 5, String(left));
	const empty = fight([FENCE]);
	empty.dash(0, 1);
	assert.equal(empty.stakes().length, 10);
	const none = fight([FENCE]);
	none.h.arsenalState && (none.h.arsenalState.spearFence = null);
	none.go(1, 0, 1);
	assert.equal(none.stakes().length, 0);
});

test('#760 With the hedge the row grows after her for three seconds in one line and turns where she turns', () => {
	const { h, go, dash, stakes, row } = fight([FENCE, HEDGE]);
	dash(1, 0);
	go(0, -1, 1.1); go(-1, 0, 1.1);
	const f = stakes(), at = i => f[i];
	assert(f.length > 20, String(f.length));
	for (let i = 1; i < f.length; i++) assert(dist(at(i - 1), at(i)) < 32, 'no holes');
	assert(dist(f.at(-1), h) < 70, 'right behind her');
	assert(JSON.stringify(row()[9]).length < 420);
	go(-1, 0, .8);
	const n = stakes().at(-1);
	go(-1, 0, .6);
	assert.deepEqual([stakes().at(-1).x, stakes().at(-1).y], [n.x, n.y], 'three seconds, no more');
	go(-1, 0, 5);
	assert.equal(row()[9]?.[1] || 0, 0);
});

test('#760 A crowd closed in a ring of spears stays inside', () => {
	const { room, h, foe, dash, go, stakes } = fight([FENCE, HEDGE]);
	dash(1, 0);
	const pack = Array.from({ length: 8 }, (_, i) => foe(-10 + (i % 4) * 12, 110 + (i >> 2) * 14));
	for (const e of pack) e.speed = 30;
	for (let i = 0; i < 12; i++) go(Math.cos(i * .5), Math.sin(i * .5), .24);
	assert(stakes().length > 20);
	const inside = pack.filter(e => { const near = Math.min(...stakes().map(p => dist(p, e))); return near < 140; });
	assert(inside.length >= 6);
	assert(room.enemies.every(e => Number.isFinite(e.x + e.y)) && h.hp > 0);
});

test('#760 She runs away, turns back and sweeps everybody who followed, a longer run reaches farther', () => {
	const swing = seconds => {
		const { h, foe, go, row, did } = fight([SWEEP]);
		go(1, 0, seconds);
		const spark = row()[8]?.[4] ?? 0;
		const back = [-60, -100, -150, -190].map((x, i) => foe(x, (i % 2 ? 1 : -1) * 20)), ahead = foe(150, 0);
		go(-1, 0, .3);
		assert.equal(did(SWEEP), 1);
		assert(back[0].hold && back[0].x < h.x - 40, 'thrown away from her');
		go(-1, 0, .8);
		assert.equal(ahead.hp, ahead.maxHp, 'only the side of the chase');
		return { spark, n: back.filter(e => e.hp < e.maxHp).length, dmg: back[0].maxHp - back[0].hp };
	};
	const short = swing(.9), long = swing(2.6);
	assert(long.spark > short.spark && long.n > short.n && long.dmg > short.dmg, JSON.stringify([short, long]));
	assert.equal(long.n, 4);
});

test('#760 Ordinary running never swings: zigzag, circles, detours and short steps to and fro', () => {
	const ways = {
		'zigzag 45': i => [1, i % 2 ? 1 : 0], 'zigzag 90': i => [i % 2 ? 1 : -1, 1], 'steps of a stair': i => (i % 2 ? [1, 0] : [0, 1]),
		circle: i => [Math.cos(i * .45), Math.sin(i * .45)], 'to and fro': i => [i % 2 ? 1 : -1, 0], 'square': i => [[1, 0], [0, 1], [-1, 0], [0, -1]][(i >> 1) % 4],
	};
	for (const [name, way] of Object.entries(ways)) for (const step of [.2, .3, .4]) {
		if (name === 'to and fro' && step > .3) continue;
		const { h, foe, go, did } = fight([SWEEP, SECOND]);
		go(1, 0, .1);
		for (let i = 0; i < 24; i++) {
			go(...way(i), step);
			if (i % 6 === 0) for (let k = 0; k < 6; k++) foe(Math.cos(k) * 90, Math.sin(k) * 90, 1e5);
		}
		assert.equal(did(SWEEP) + did(SECOND), 0, `${name} ${step}`);
		assert(h.hp > 0);
	}
});

test('#760 Between two diagonals one key is up for a moment: such a zigzag never swings, a real turn right after it does', () => {
	for (const gap of [1 / 30, 2 / 30]) for (const lone of [[0, 1], [0, -1]]) {
		const { foe, go, did } = fight([SWEEP, SECOND]);
		go(-1, 1, 1);
		for (let i = 0; i < 12; i++) {
			const down = i % 2 ? 1 : -1;
			go(...(lone[1] === down ? lone : [-1, 0]), gap);
			go(-1, down, .33);
			if (i % 4 === 0) for (let k = 0; k < 6; k++) foe(Math.cos(k) * 90, Math.sin(k) * 90, 1e5);
		}
		assert.equal(did(SWEEP) + did(SECOND), 0, `gap ${gap} ${lone}`);
		foe(80, 0, 1e5);
		go(1, 0, .4);
		assert.equal(did(SWEEP), 1);
	}
});

test('#760 После пустого разворота погоня догоняет стоящую Копейщицу, заряд ждёт нового движения', () => {
	const { h, foe, go, stop, row, did } = fight([SWEEP, SECOND]);
	go(1, 0, 3);
	const spark = row()[8][4];
	assert.equal(spark, 100);
	const runner = foe(-245, 0);
	go(-1, 0, dt);
	assert.equal(did(SWEEP), 0);
	const x = h.x, y = h.y;
	assert(dist(h, runner) > 210 + runner.r);
	stop(.55, () => {
		assert.deepEqual([h.x, h.y], [x, y]);
		assert.equal(did(SWEEP), 0);
	});
	assert(runner.x < x && dist(h, runner) < 210, 'преследователь сам вошёл в сектор');
	stop(.4);
	assert(!runner.hold && runner.hp === runner.maxHp);
	assert.equal(row()[8][4], spark);
	go(1, 0, .34);
	go(-1, 0, dt);
	assert.equal(did(SWEEP), 1);
	assert(row()[8][4] < 0);
});

test('#760 Бег в том же направлении после пустого разворота тоже не запускает взмах', () => {
	const { foe, go, did, row } = fight([SWEEP]);
	go(1, 0, 2);
	const spark = row()[8][4];
	const runner = foe(-260, 0);
	go(-1, 0, .45);
	assert.equal(did(SWEEP), 0);
	assert(row()[8][4] >= spark);
	assert(!runner.hold && runner.hp === runner.maxHp);
});

test('#760 Разворот с целью на краю сектора начинает взмах в том же такте', () => {
	const { h, foe, go, stop, did } = fight([SWEEP]);
	go(1, 0, 3);
	const target = foe(25, 0);
	const reach = 210 + target.r - 6;
	target.y += Math.sqrt(reach ** 2 - 25 ** 2) + .1;
	assert(dist(h, target) > reach);
	go(-1, 0, dt);
	const angle = Math.atan2(Math.abs(target.y - h.y), h.x - target.x) * 180 / Math.PI;
	assert(dist(h, target) < reach, 'цель вошла в досягаемость на такте поворота');
	assert(angle > 98 && angle < 100, String(angle));
	assert.equal(did(SWEEP), 1);
	stop(.25);
	assert(heldBy(target, h, 'spearDown'));
});

test('#760 With the second swing every sharp turn of two seconds strikes, later ones do not', () => {
	for (const cards of [[SWEEP], [SWEEP, SECOND]]) {
		const { foe, go, did, row } = fight(cards);
		const ring = () => { for (let k = 0; k < 8; k++) foe(Math.cos(k * .8) * 95, Math.sin(k * .8) * 95, 1e5); };
		go(1, 0, 1.6);
		ring();
		go(-1, 0, .45);
		assert.equal(did(SWEEP), 1);
		if (cards.length > 1) assert(row()[8][4] < 0);
		ring(); go(0, 1, .45);
		ring(); go(1, 0, .45);
		assert.equal(did(SECOND), cards.length > 1 ? 2 : 0);
		go(1, 0, 1.4);
		const n = did(SECOND);
		ring(); go(0, 1, .3);
		assert.equal(did(SECOND), n);
	}
});

test('#760 The moves meet: the sweep reaches over the fence, the point runs through the rest', () => {
	const { h, foe, go, dash, did, held, row } = fight([RANKS, FENCE, SWEEP]);
	const pack = Array.from({ length: 10 }, (_, i) => foe(60 - (i % 2) * 24, (Math.floor(i / 2) - 2) * 30));
	dash(1, 0);
	go(1, 0, .15);
	go(-1, 0, dt);
	assert.equal(did(SWEEP), 1);
	go(-1, 0, .8 - dt);
	assert(pack.filter(e => heldBy(e, h, 'spearDown') || e.hp < e.maxHp).length >= 6);
	for (let i = 0; i < 6; i++) foe(-150 - i * 20, 0);
	go(-1, 0, .9);
	assert(held('spearRide').length >= 3);
	assert(row()[8][2].some(Boolean));
});

test('#760 No body falls on a living teammate, boss, elite and guards are never led or shut out', () => {
	const { room, h, b, foe, go, dash, stop } = fight([RANKS, FULL, FENCE, SWEEP], { ally: true });
	const guard = [['boss', true], ['elite', 'leech'], ['outpost', { x: h.x, y: h.y }], ['champion', true]].map(([k, v], i) => { const e = foe(90 + i * 20, (i - 2) * 22, 1e6); e[k] = v; return e; });
	for (let i = 0; i < 20; i++) foe(160 + i * 9, (i % 5 - 2) * 24);
	const check = () => assert(guard.every(e => !e.hold));
	go(1, 0, 1.4, check); go(0, 1, .6, check); dash(-1, 0); go(-1, 0, 1, check); go(1, 0, .6, check); stop(1, check);
	b.x = h.x + 160; b.y = h.y;
	const hp = b.hp;
	go(1, 0, 3, () => { for (const e of room.enemies) if (e.hold?.key === 'spearDown' && e.hold.data.down && e.hold.from + .3 > room.time) assert(dist(e, b) > 45); });
	assert(b.hp <= hp);
});

test('#760 A fall, a leave, the finale and a jump of the hero free everyone at once', () => {
	for (const how of ['down', 'offline', 'fin', 'jump']) {
		const { room, h, foe, go, dash, row } = fight([RANKS, FULL, FENCE, SWEEP], { ally: true });
		for (let i = 0; i < 14; i++) foe(-90 + i * 26, (i % 3 - 1) * 26);
		dash(1, 0); go(1, 0, .8);
		assert(h.evoHeld.size > 0, how);
		if (how === 'down') h.st = 1;
		if (how === 'offline') h.offline = true;
		if (how === 'jump') h.x += 700;
		if (how === 'fin') { for (const e of room.enemies) if (e.hold) e.hold.fin = !e.hold.fin; const s = h.arsenalState; s.spearFence.fin = s.spearDrag.fin = s.spearWedge.finale = true; }
		room.tick(dt); room.tick(dt);
		assert(room.enemies.every(e => e.hold?.key !== 'spearRide'), how);
		h.st = 0; h.offline = false;
		room.tick(dt);
		assert.equal(row()[9]?.[1] || 0, 0, how);
		assert.equal(row()[8]?.[4] || 0, 0, how);
	}
});

test('#760 Every set of up to four special cards survives a 20 second brawl', () => {
	const branch = ([a, b]) => [[], [a], [a, b]], sets = [];
	for (const A of branch([RANKS, FULL])) for (const B of branch([FENCE, HEDGE])) for (const C of branch([SWEEP, SECOND])) {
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
			go(1, t % 2, 1, look); stop(.3, look); go(0, 1, .7, look); dash(t % 2 ? -1 : 1, 0); go(-1, 0, .9, look); go(1, 0, .4, look); go(0, 1, .4, look); stop(.4, look);
		}
		assert.equal(h.st, 0);
		for (const id of set) assert(h.arsenalStats[id] > 0, `${id} in ${set.join()}`);
		assert(bytes < 900, String(bytes));
	}
});

test('#760 Запас Частокола восстанавливается за 4,5 с, промежуточный рывок сохраняет Ограду', () => {
	const { h, room, go, stop, stakes, did } = fight([FENCE, HEDGE]);
	let request = 0;
	const press = () => room.handle(1, { t: 'dash', x: 1, y: 0, run: room.runLog.id,
		request: ++request, expiresAt: Date.now() + 1000 });
	const start = room.time;
	press();
	assert(h.dash);
	assert.equal(h.dashReadyAt, start + 2.8);
	go(0, 1, 3.5);
	assert(stakes().length > 10);
	const fence = h.arsenalState.spearFence;
	assert.equal(h.dashMoveReadyAt, fence.born + 4.5);
	press();
	assert(h.dash);
	stop(.3);
	assert.equal(h.arsenalState.spearFence, fence);
	assert.equal(h.dashMoveReadyAt, fence.born + 4.5);
	assert.equal(did(FENCE), 1);
	stop(4.5);
	assert.equal(stakes().length, 0);
	press();
	assert(h.dash);
	stop(.4);
	assert.equal(did(FENCE), 2);
	assert.equal(stakes().length, 10);
});
