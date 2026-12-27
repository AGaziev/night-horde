// #338: more allies lifting a fallen hero lift him faster (1 → 3 s, 2 → 2 s, 3 → 1.5 s); an ally out of range does not
// speed it up, every helper is credited with the revive, and the fallback without helpers is unchanged.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Room } from './game.js';
import {
	TICK_HZ, REVIVE_RADIUS, REVIVE_SECONDS, REVIVE_HELPER_BONUS, reviveSpeedMul,
} from '../public/shared/content.js';

const dt = 1 / TICK_HZ;

function room(n) {
	const r = new Room('REV', () => {});
	r.setMode('night');
	for (let i = 1; i <= n; i++) r.addPlayer(i, 'P' + i, 'ranger');
	r.start();
	r.enemies.length = 0;
	for (const h of r.heroes.values()) { h.x = 0; h.y = 0; }
	return r;
}

function down(h) {
	h.st = 1;
	h.hp = 0;
	h.rev = 0;
}

// Ticks of updateRevive until the fallen hero (pid 1) is up; Infinity if not within 10 s.
function ticksToRise(r) {
	const h = r.heroes.get(1);
	for (let i = 1; i <= 10 * TICK_HZ; i++) {
		r.updateRevive(dt);
		if (h.st === 0) return i;
	}
	return Infinity;
}

test('speed multiplier: +50% for each extra helper', () => {
	assert.equal(REVIVE_HELPER_BONUS, 0.5);
	assert.equal(reviveSpeedMul(0), 1);
	assert.equal(reviveSpeedMul(1), 1);
	assert.equal(reviveSpeedMul(2), 1.5);
	assert.equal(reviveSpeedMul(3), 2);
});

for (const [helpers, seconds] of [[1, 3], [2, 2], [3, 1.5]]) {
	test(`${helpers} helper(s) lift in ${seconds} s (±1 tick), every helper gets the revive`, () => {
		const r = room(helpers + 1);
		const fallen = r.heroes.get(1);
		down(fallen);
		[...r.heroes.values()].slice(1).forEach((o, i) => { o.x = 10 + i * 10; o.y = 0; });
		const ticks = ticksToRise(r);
		assert.ok(Math.abs(ticks - seconds * TICK_HZ) <= 1, `${ticks} ticks, want ${seconds * TICK_HZ} ± 1`);
		for (const o of [...r.heroes.values()].slice(1)) assert.equal(o.revives, 1, `P${o.pid} credited`);
		assert.equal(fallen.revives, 0);
	});
}

test('an ally outside REVIVE_RADIUS neither speeds the revive up nor gets credit', () => {
	const r = room(3);
	const [fallen, near, far] = [1, 2, 3].map((pid) => r.heroes.get(pid));
	down(fallen);
	near.x = 20;
	far.x = REVIVE_RADIUS + 10;
	const ticks = ticksToRise(r);
	assert.ok(Math.abs(ticks - REVIVE_SECONDS * TICK_HZ) <= 1, `${ticks} ticks, want ${REVIVE_SECONDS * TICK_HZ} ± 1`);
	assert.equal(near.revives, 1);
	assert.equal(far.revives, 0);
});

test('a downed ally does not count as a helper', () => {
	const r = room(3);
	const [fallen, helper, other] = [1, 2, 3].map((pid) => r.heroes.get(pid));
	down(fallen);
	down(other);
	helper.x = 20;
	other.x = 10;
	const ticks = ticksToRise(r);
	assert.ok(Math.abs(ticks - REVIVE_SECONDS * TICK_HZ) <= 1, `${ticks} ticks`);
	assert.equal(other.revives, 0);
});

test('without helpers the progress still decays at the old pace, whatever the group size was', () => {
	const r = room(3);
	const fallen = r.heroes.get(1);
	down(fallen);
	const [b, c] = [r.heroes.get(2), r.heroes.get(3)];
	b.x = 10;
	c.x = 20;
	for (let i = 0; i < TICK_HZ / 2; i++) r.updateRevive(dt); // 0.5 s with two helpers: 25 progress
	const lifted = fallen.rev;
	assert.ok(Math.abs(lifted - 25) < 1e-6, String(lifted));
	b.x = c.x = 1000;
	for (let i = 0; i < TICK_HZ; i++) r.updateRevive(dt); // 1 s alone: -(100 / 3) / 2
	assert.ok(Math.abs(fallen.rev - (lifted - 100 / REVIVE_SECONDS / 2)) < 1e-6, String(fallen.rev));
	assert.equal(fallen.st, 1);
});

test('#730 в дуэли всадник помогает поднять, прибавку к скорости дают пешие', () => {
	const r = room(4);
	const [fallen, rider, second, third] = [...r.heroes.values()];
	down(fallen);
	third.x = REVIVE_RADIUS + 10;
	const saddle = { gallop: -1, until: r.time + 2 };
	rider.mount = saddle;
	const progress = () => {
		fallen.rev = 0;
		r.updateRevive(REVIVE_SECONDS / 10);
		return fallen.rev;
	};
	assert.equal(progress(), 15); // До дуэли оба ускоряют подъём.
	r.startFinale([rider, second, third]);
	assert.equal(progress(), 15); // Предупреждение перед Владыкой.
	r.finaleLord([rider, second, third], 4);
	assert.equal(progress(), 10);
	second.mount = saddle;
	assert.equal(progress(), 10); // Два всадника всё равно поднимают.
	second.x = REVIVE_RADIUS + 10;
	assert.equal(progress(), 10); // Один всадник.
	second.x = third.x = 0;
	second.mount = { speed: 1.5, until: r.time + 2 }; // Своя езда героя.
	assert.equal(progress(), 15);
	r.time = saddle.until;
	assert.equal(progress(), 20);
	rider.mount = { ...saddle, until: r.time + 1 };
	fallen.rev = 99;
	r.updateRevive(.1);
	assert.equal(fallen.st, 0);
	assert.deepEqual([rider.revives, second.revives, third.revives], [1, 1, 1]);
});
