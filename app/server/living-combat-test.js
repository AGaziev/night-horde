import assert from 'node:assert/strict';
import { HEROES } from '../public/shared/content.js';
import { geometry, returnCount, fanAngle, elements, bounce, crossing } from '../public/shared/living-geometry.js';

for (const [fork, back, out, incoming] of [
	[0, 0, 1, 0], [0, 1, 1, 1], [1, 1, 3, 6], [2, 1, 5, 15], [2, 2, 5, 30], [4, 1, 9, 45], [11, 11, 23, 3036],
]) {
	assert.equal(returnCount(fork, back), incoming);
	const g = geometry('ranger', { fork, back });
	assert.equal(g.count, out);
	assert.equal(g.returns, incoming);
}
assert.equal(fanAngle(1, 3), 0);
assert.equal(fanAngle(0, 3), -fanAngle(2, 3));
for (const hero in HEROES) {
	const plain = geometry(hero, {});
	const boosted = geometry(hero, { power: 1, range: 1, rate: 1, width: 1 });
	for (const prop of ['damage', 'range', 'rate', 'width']) assert(boosted[prop] > plain[prop]);
}
for (const build of [{ furnace: 1, winding: 2 }, { winding: 2, furnace: 1 }]) {
	assert.deepEqual(elements('phys', build, 120), { phys: 48, fire: 24, shock: 48 });
	assert.deepEqual(elements('shock', build, 120), { shock: 96, fire: 24 });
}
assert.deepEqual(bounce(3, 4, 0, -1), { x: 3, y: -4 });
assert.deepEqual(crossing({ x: 0, y: 0 }, { x: 3, y: 3 }, { x: 2, y: 0 }, { x: 0, y: 2 }), { x: 1, y: 1 });
assert.deepEqual(crossing({ x: 0, y: 0 }, { x: 3, y: 0 }, { x: 2, y: 0 }, { x: 4, y: 0 }), { x: 2, y: 0 });
console.log('PASS geometry, normalised elements, fan count up to 3036');

import { newVerb } from './hero-verbs.js';
import { livingTick, livingDash, livingHurt } from './living-combat.js';
import { livingHeal } from './living-effects.js';

function battle(hero, build = {}, points = [[70, 0]]) {
	const h = { hero, build, x: 0, y: 0, mvx: 1, mvy: 0, movedT: 0, st: 0, pid: 1,
		hp: 100, maxHp: 100, guard: 0, level: 1, verb: newVerb(hero), mods: { dmgMul: 1 } };
	const enemies = points.map(([x, y], i) => ({ id: i + 1, x, y, hp: 1e6, maxHp: 1e6, r: 12 }));
	const room = {
		time: 0, enemies, fx: [], hostile: [], heroes: new Map([[h.pid, h]]), hits: [],
		grid: { query: () => enemies }, maxEnemyR: 12, knock() {}, stun(e, duration) { e.stunT = room.time + duration; },
		hurtEnemy(e, damage, attacker, src) {
			assert.ok(Number.isFinite(damage) && damage > 0);
			assert.equal(src.weapon, HEROES[attacker.hero].weapon);
			room.hits.push({ e, damage, attacker, src, t: room.time });
			e.hp -= damage;
			if (e.hp <= 0) e.dead = true;
			return damage;
		},
	};
	function run(n) {
		for (let i = 0; i < n; i++) {
			room.time += 1 / 30;
			livingTick(room, h, 1 / 30);
		}
	}
	return { room, h, run, e: enemies[0] };
}

for (const hero in HEROES) {
	const { h, run, room } = battle(hero);
	run(12);
	assert.ok(room.hits.length, hero);
	assert.ok(room.fx.some(row => row[0] === 'living' && row[1] === h.pid));
	assert.equal(h.livingBest.targets, 1);
}
{
	const { room, h } = battle('smith', { bloodshield: 1 });
	livingHurt(room, h);
	assert(h.verb.heat > 0);
	h.hp = 99;
	assert.equal(livingHeal(room, h, 3), 1);
	assert.equal(h.guard, 2);
}
{
	const { room, h } = battle('witch');
	h.dash = { x: 1, y: 0 };
	livingDash(room, h);
	assert.equal(h.verb.hold.until, 2.5);
}
console.log('PASS native attacks, dash, combat stats and healing');
