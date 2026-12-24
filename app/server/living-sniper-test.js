import assert from 'node:assert/strict';
import { Room } from './game.js';
import { ENEMIES } from '../public/shared/content.js';

for (const living of [true, false]) {
	const room = new Room('VOLLEY', () => {});
	if (living) room.setRuleset('living');
	else room.setMode('night');
	room.addPlayer(1, 'Archer', 'ranger');
	room.start();
	const h = room.heroes.get(1);
	const e = room.spawnEnemy('sniper', [h], 1, [h.x + 370, h.y]);
	e.shotT = 0;
	const E = ENEMIES.sniper;
	assert(room.sniperTick(e, h, 370, .01));
	assert.equal(room.fx.filter(row => row[0] === 'bline').length, living ? 0 : E.fan);
	assert.equal(e.windT, E.windup);
	assert.ok(e.bvx < 0);
	room.sniperTick(e, h, 370, E.windup - .05);
	assert.equal(room.hostile.length, 0);
	room.sniperTick(e, h, 370, .06);
	assert.equal(room.hostile.length, E.fan);
	assert(room.hostile.every(s => s.vx < 0 && s.r === E.shotR));
}
console.log('PASS sniper keeps its windup and full volley, lanes only in classic');
