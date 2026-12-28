import assert from 'node:assert/strict';
import test from 'node:test';
import { ENEMIES, TICK_HZ } from '../public/shared/content.js';
import { Room } from './game.js';

function roomWithTwin() {
	const room = new Room('TWIN', () => {});
	room.addPlayer(1, 'P1', 'ranger');
	room.start();
	const alive = [...room.heroes.values()].filter(h => h.st === 0);
	const twin = room.spawnBoss('twin', alive);
	twin.x = alive[0].x + 200;
	twin.y = alive[0].y + 70;
	twin.hp = twin.maxHp * 0.1;
	return { room, alive, twin };
}

test('Двойня делится в такт падения последнего героя', () => {
	const { room, alive, twin } = roomWithTwin();
	room.hurtPlayer(alive[0], 1e6, 'twin');
	assert.equal(alive[0].st, 1);
	room.moveEnemies(1 / TICK_HZ, alive);

	assert.ok(twin.dead);
	const halves = room.enemies.filter(e => !e.dead);
	assert.equal(halves.length, 2);
	assert.deepEqual(room.bosses, halves);
	for (const half of halves) {
		assert.equal(half.def, ENEMIES.twinhalf);
		assert.equal(half.group, twin.group);
		assert.equal(half.hp, twin.maxHp * ENEMIES.twin.halfHp);
		assert.equal(half.maxHp, half.hp);
	}
});

test('С живым героем половины появляются по сторонам Двойни и дают один сундук на двоих', () => {
	const { room, alive, twin } = roomWithTwin();
	room.splitTwin(twin);
	const [left, right] = room.bosses;
	assert.deepEqual([left.x, left.y, right.x, right.y], [twin.x - 50, twin.y, twin.x + 50, twin.y]);

	room.killEnemy(left, alive[0]);
	assert.equal(room.bossChests, 0);
	room.killEnemy(right, alive[0]);
	assert.equal(room.bossChests, 1);
});
