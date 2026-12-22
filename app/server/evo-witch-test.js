import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Room } from './game.js';
import { HERO_VERBS, PLAYER_RADIUS, TICK_HZ } from '../public/shared/content.js';
import { gearOf } from '../public/shared/arsenal.js';
import { doublePos } from './hero-verbs.js';
import { arsenalRow } from './arsenal-combat.js';

function setup(cards, ally = false) {
	const events = [];
	const room = new Room('LURE', (pid, msg) => {
		if (pid === 1 && msg.t === 's') events.push(...msg.fx);
	}, { smithy: true, forgeItems: true, forgeLevels: true });
	room.setMode('lunch');
	room.addPlayer(1, 'Ведьма', 'witch');
	if (ally) room.addPlayer(2, 'Друг', ally === true ? 'ranger' : ally);
	assert(room.start());
	const h = room.heroes.get(1), other = room.heroes.get(2);
	h.x = h.y = 0;
	h.arsenal = gearOf(cards);
	room.spawn = () => {};
	room.enemies.length = 0;
	if (other) { other.x = 990; other.y = 0; }
	const dash = () => room.handle(1, { t: 'dash', x: 1, y: 0, run: room.runLog.id, request: 1, expiresAt: Date.now() + 1400 });
	function mob(x, y = 0, type = 'ghoul') {
		const e = room.spawnEnemy(type, [h], 150, [x, y]);
		e.hp = e.maxHp = 1e5;
		return e;
	}
	function tick(n) { for (let i = 0; i < n; i++) room.tick(1 / TICK_HZ); }
	return { room, h, other, dash, mob, tick, events };
}

test('#685 A normal dash retains the old double, no charm or explosion', () => {
	const { h, room, dash, mob, tick } = setup([]);
	mob(-100);
	dash();
	tick(8);
	assert.equal(h.x, 180);
	assert.equal(doublePos(room, h).x, 0);
	assert.equal(h.verb.hold.until, HERO_VERBS.witch.dashHold);
	assert.equal(arsenalRow(h, room)[8], undefined);
	tick(75);
	assert.equal(doublePos(room, h).x, 180);
	assert(!h.arsenalStats?.sabbath);
});

test('#685 Three distinct pursuers raise at most three copies, which fire real sparks and never reproduce', () => {
	const { h, room, dash, mob, tick } = setup(['sabbath', 'teeth', 'special', 'flag', 'blast']);
	for (let k = -2; k <= 2; k++) mob(-128 * Math.cos(k * .86), 128 * Math.sin(k * .86));
	let hits = 0;
	const hurt = room.hurtEnemy.bind(room);
	room.hurtEnemy = (e, amount, owner, src, ...rest) => {
		if (src?.sabbath) { assert.equal(owner, h); assert.equal(src.weapon, 'bolt'); hits++; }
		return hurt(e, amount, owner, src, ...rest);
	};
	dash();
	tick(50);
	assert.equal(h.arsenalStats.summon, 3);
	assert.equal(h.arsenalState.evo.joined.size, 3);
	assert.equal(arsenalRow(h, room)[8].length, 8);
	tick(35);
	assert(hits > 0);
	assert(!h.arsenalState.evo);
	assert.equal(h.arsenalStats.cackle, undefined);
});

test('#685 Cackle detonates once at dash origin, never on a downed or disconnected witch', () => {
	for (const cancel of ['none', 'down', 'offline']) {
		const { h, room, dash, mob, tick, events } = setup(['sabbath', 'cackle'], true);
		mob(-80);
		let hits = 0;
		const hurt = room.hurtEnemy.bind(room);
		room.hurtEnemy = (e, damage, owner, src, ...rest) => {
			if (src?.arsenalEffect === 'sabbath') hits++;
			return hurt(e, damage, owner, src, ...rest);
		};
		dash();
		tick(15);
		if (cancel === 'down') { h.st = 1; h.bleed = 10; }
		if (cancel === 'offline') h.offline = true;
		tick(59);
		assert.equal(hits, 0);
		tick(8);
		const fx = [...events, ...room.fx].filter(f => f[0] === 'forgefx' && f[1] === 1 && f[2] === 1);
		assert.equal(fx.length, Number(cancel === 'none'));
		assert.equal(hits, Number(cancel === 'none'));
		if (hits) assert.deepEqual(fx[0].slice(3), [0, 0, 122]);
	}
});

test('#685 Neither the dash exit nor the route to a teammate is a lure. Entering the path cancels it immediately', () => {
	const { h, other, dash, tick, mob } = setup(['sabbath'], true);
	const target = mob(-210), front = mob(295), special = mob(-180, 95, 'spitter');
	dash();
	tick(8);
	const q = h.arsenalState.evo;
	assert(q.pulling.has(target.id));
	assert(!q.pulling.has(front.id));
	assert(!q.pulling.has(special.id));
	other.x = -40;
	tick(1);
	assert(!q.pulling.has(target.id));
	assert(other.x - target.x > PLAYER_RADIUS + target.r);
	assert.equal(other.hp, other.maxHp);
	assert.equal(q.copies.length, 0);
});

test('#685 An enemy targeting someone else never changes course toward the witch', () => {
	const { h, other, tick, dash, mob } = setup(['sabbath'], true);
	other.x = -100;
	const target = mob(-230), side = mob(0, -180);
	dash();
	tick(12);
	const q = h.arsenalState.evo;
	assert(!q.pulling.has(target.id) && !q.pulling.has(side.id));
	assert.equal(q.copies.length, 0);
});

test('#685 The pull cannot hand a chase to a stationary ally beside the double, on either side', () => {
	for (const side of [-1, 1]) for (const gap of [94, 350]) {
		const { h, other, dash, mob, tick } = setup(['sabbath'], true);
		other.x = 0;
		other.y = gap * side;
		const target = mob(53, -63 * side, 'skel');
		target.speed = 75;
		dash();
		let pulled = false;
		for (let i = 0; i < 73; i++) {
			tick(1);
			pulled ||= !!h.arsenalState?.evo?.pulling.has(target.id);
			assert(Math.hypot(target.x - h.x, target.y - h.y) <= Math.hypot(target.x - other.x, target.y - other.y));
		}
		assert.equal(other.hp, other.maxHp);
		assert.equal(pulled, gap === 350);
	}
});

test('#685 A visitor on its own path can call a copy beside an ally without any forced movement', () => {
	for (const size of [2, 8]) {
		const room = new Room('PACK', () => {}, { smithy: true, forgeItems: true, forgeLevels: true });
		const roster = ['witch', 'ranger', 'alchemist', 'knight', 'smith', 'herald', 'spearmaiden', 'stormcaller'];
		for (let i = 0; i < size; i++) room.addPlayer(i + 1, 'Герой ' + i, roster[i]);
		assert(room.start());
		room.spawn = () => {};
		room.enemies.length = 0;
		const h = room.heroes.get(1);
		h.arsenal = gearOf(['sabbath']);
		for (const p of room.heroes.values()) {
			p.x = p.y = 0;
			for (const w of p.weapons.values()) w.t = 10;
		}
		const e = room.spawnEnemy('skel', [h], 1, [-104, 0]);
		e.hp = e.maxHp = 1e5;
		e.speed = 75;
		const special = room.spawnEnemy('spitter', [h], 1, [0, 40]);
		special.speed = 0;
		room.handle(1, { t: 'dash', x: 1, y: 0, run: room.runLog.id, request: 1, expiresAt: Date.now() + 1400 });
		for (let i = 0; i < 29; i++) {
			const x = e.x;
			room.tick(1 / TICK_HZ);
			const q = h.arsenalState.evo;
			assert.equal(q.pulling.size, 0);
			assert(e.x - x <= 75 / TICK_HZ + 1e-6);
			if (i < 9) assert.equal(q.copies.length, 0);
			assert(!q.joined.has(special.id));
		}
		const q = h.arsenalState.evo;
		assert.deepEqual([...q.joined], [e.id]);
		assert.equal(q.copies.length, 1);
		assert(q.copies[0].castAt > 0);
		assert.equal(h.arsenalStats.summon, 1);
	}
});


test('#685 A double cannot steer a pursuer into an ally’s taunt radius even when the witch remains nearer', () => {
	for (const gap of [205, 350]) {
		const { h, other, dash, mob, tick } = setup(['sabbath'], 'smith');
		other.x = 0;
		other.y = gap;
		const target = mob(50, -125, 'brute');
		target.speed = 50;
		const distance = () => Math.hypot(target.x - other.x, target.y - other.y);
		assert(distance() > other.trait.taunt);
		dash();
		let pulled = false;
		for (let i = 0; i < 69; i++) {
			tick(1);
			pulled ||= !!h.arsenalState?.evo?.pulling.has(target.id);
			assert(distance() >= other.trait.taunt);
		}
		assert.equal(pulled, gap === 350);
		assert.equal(other.hp, other.maxHp);
	}
});
