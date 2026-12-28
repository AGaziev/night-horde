import { disableEvents } from './test-support/events.js';
// #221: the last player to disconnect can still be standing when the others return.
import assert from 'node:assert/strict';
import { Room } from './game.js';
import { TICK_HZ } from '../public/shared/content.js';

const dt = 1 / TICK_HZ;
for (const mode of ['night', 'lunch']) for (const reconnect of [false, true]) {
	const r = new Room('MOON', () => {});
	r.setMode(mode);
	r.addPlayer(1, 'A', 'witch');
	r.addPlayer(2, 'B', 'knight');
	r.addPlayer(3, 'C', 'ranger');
	r.start();
	const heroes = [...r.heroes.values()], [a, b, c] = heroes;
	for (const h of heroes) {
		h.weapons.clear();
		h.x = h.y = 0;
	}
	r.time = r.finPlan.lord;
	r.bossIdx = r.bossAt.length;
	disableEvents(r);
	r.nextEliteT = r.nextInvasionT = Infinity;
	r.startFinale(heroes);
	const f = r.fin, lord = r.finaleLord(heroes, r.bossIdx - 1);
	f.phase = 2;
	r.time = f.fightAt + r.finPhaseAt(2) - dt / 2;
	lord.x = 220;
	lord.atkAt = r.time + 0.5;
	r.lightIslands = () => [[-200, 0], [200, 0]];
	c.x = -200;

	for (const h of heroes) r.setOffline(h.pid, true);
	assert.ok(r.frozen);
	for (const h of [a, b]) r.setOffline(h.pid, false);
	r.tick(dt);
	assert.equal(f.revived, 2);
	assert.deepEqual([c.offline, c.st], [true, 0]);

	for (let i = 0; i < 3 * TICK_HZ && !f.midnight; i++) r.tick(dt);
	const hit = f.hits.find(p => p.kind === 'midnight');
	assert.ok(hit);
	a.x = -234;
	b.x = -166;
	for (let i = 0; i < 71; i++) r.tick(dt);
	assert.ok(f.hits.includes(hit));
	assert.deepEqual([a.hp, b.hp, a.iframes, b.iframes], [50, 75, 0, 0]);
	assert.deepEqual([c.offline, c.st], [true, 0]);
	if (reconnect) r.setOffline(c.pid, false);
	r.tick(dt);
	assert.ok(!f.hits.includes(hit));
	if (reconnect) {
		assert.deepEqual([a.st, b.st], [1, 1], mode + ': three connected heroes overfill the island at impact');
		assert.ok(c.hp < c.maxHp, 'the returning hero takes the same strike even after both allies fall');
		assert.deepEqual(heroes.map(h => h.dawnN || 0), [0, 0, 0]);
	} else {
		assert.deepEqual([a.hp, b.hp], [50, 75], mode + ': both places belong to the connected pair');
		assert.deepEqual(heroes.map(h => h.dawnN || 0), [1, 1, 0]);
	}
}
