import assert from 'node:assert/strict';
import { Room } from './game.js';
import { requestDash, stepMobility, mobilitySnapshot } from './mobility.js';
import { ENEMIES, PLAYER_RADIUS } from '../public/shared/content.js';
import { CARDS } from '../public/shared/living.js';
import { cardText } from '../public/shared/living-text.js';

for (const living of [true, false]) {
	const room = new Room('PACE', () => {});
	if (living) room.setRuleset('living');
	else room.setMode('night');
	room.addPlayer(1, 'Hero', 'ranger');
	room.start();
	const h = room.heroes.get(1);
	const dash = request => requestDash(room, h.pid, { request, run:room.runLog.id, expiresAt:Date.now()+1500, x:1, y:0 });
	const cd = living ? 2 : 2.8;
	dash(1);
	assert.equal(h.dashReadyAt, cd);
	assert.equal(mobilitySnapshot(room)[0][4], cd);
	stepMobility(room, .2);
	room.time = cd - .01;
	dash(2);
	assert.equal(h.dash, null);
	if (living) {
		assert.match(cardText(CARDS.recovery, h.hero, h.build, 1).value, /2 → 1,79 с/);
		h.build.recovery = 1;
	}
	room.time = cd;
	dash(3);
	assert.ok(h.dash);
	assert.equal(h.dashReadyAt, cd + (living ? 2/1.12 : 2.8));
	if (living) {
		stepMobility(room, .2);
		room.time = h.dashReadyAt;
		room.fin = { cx: 0, cy: 0, r: 440 };
		h.x = room.fin.r - PLAYER_RADIUS;
		h.y = 0;
		h.fx = -1;
		h.build.rush = 1;
		h.liveRush = 0;
		dash(4);
		assert.equal(h.fx, 1);
		assert.equal(h.dash, null);
		assert.equal(h.liveRush, 0);
		assert.equal(h.dashReadyAt, room.time);
		requestDash(room, h.pid, { request: 5, run: room.runLog.id, expiresAt: Date.now() + 1500, x: -1, y: 0 });
		assert.equal(h.dashCooldown, 2 / 1.12);
		assert.equal(h.liveRush, 1);
		stepMobility(room, .2);
		assert.equal(h.x, 440 - PLAYER_RADIUS - 180);
	}
	const rng = Math.random;
	try {
		Math.random = () => .5;
		for (const type of ['ghoul','sniper','boss']) {
			const e = room.spawnEnemy(type, [h], 1, [300,50]);
			assert.equal(e.speed, (type === 'ghoul' && !living ? 78 : ENEMIES[type].speed) * (living && !e.boss ? 1.07 : 1));
		}
	} finally { Math.random = rng; }
}
console.log('PASS dash reuse, recovery, normal enemy speed and unchanged classic pace');
