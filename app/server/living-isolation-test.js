import assert from 'node:assert/strict';
import { HEROES, NO_TRAIT } from '../public/shared/content.js';
import { Room } from './game.js';

const heroes = Object.keys(HEROES);
const room = new Room('NONE', () => {});
room.setRuleset('living');
heroes.forEach((hero, i) => room.addPlayer(i + 1, hero, hero));
assert(room.start());
assert.equal(room.heroes.size, heroes.length);
for (const h of room.heroes.values()) {
	assert.equal(h.verb, null, h.hero);
	assert.deepEqual(h.trait, NO_TRAIT);
	assert.equal(h.weapons.size, 1);
	room.hurtPlayer(h, 10);
	assert.ok(Math.abs(h.maxHp - h.hp - 10.4) < 1e-8, h.hero);
	h.dash = { x: 1, y: 0 };
	room.onDashStart(h);
	h.dash = null;
}
room.tick(1 / 30);
assert.equal(room.puddles.length, 0);
for (const row of room.snapshot().p) assert.deepEqual(row.slice(14, 16), [0, null]);
room.finish(true);
assert.ok(room.lastLog.team.every(h => !('verb' in h)));
assert.ok(room.overMsg.stats.every(h => !h.verb));

const classic = new Room('GUARD', () => {});
classic.addPlayer(1, 'Guard', 'knight');
classic.addPlayer(2, 'Smith', 'smith');
assert(classic.start());
const [guard, smith] = classic.heroes.values();
assert.equal(smith.trait.dmgTaken, .9);
assert.equal(smith.trait.taunt, 250);
guard.verb.shield = 1;
assert.equal(classic.snapshot().p[0][14], 1);
classic.hurtPlayer(guard, 20);
assert.equal(guard.hp, guard.maxHp);
assert.equal(guard.verb.shield, 0);
classic.finish(true);
assert.ok(classic.lastLog.team.every(h => h.verb));
console.log('PASS all Living heroes without classic passive effects, classic shield and traits intact');
