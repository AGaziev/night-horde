import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Room } from './game.js';
import { SnapshotDecoder, PROTO } from '../public/js/snapshot-codec.js';
import { clientProto } from './snapshot-codec.js';
import { ST, TICK_HZ } from '../public/shared/content.js';

const dt = 1 / TICK_HZ;
function scene(type, dx, dy, send = () => {}) {
	const room = new Room('AIM', send);
	room.addPlayer(1, '1', 'ranger');
	room.addPlayer(2, '2', 'witch');
	room.start();
	const [target, ally] = room.heroes.values();
	target.x = target.y = 0;
	ally.x = 900;
	ally.y = 0;
	const enemy = room.spawnEnemy(type, [target, ally], 1, [dx, dy]);
	enemy.shotT = 0;
	function step() {
		room.time += dt;
		room.moveEnemies(dt, [target, ally].filter(h => h.st === 0));
		room.updateHostile(dt);
	}
	return { room, target, ally, enemy, step };
}

for (const type of ['spitter', 'sniper']) {
	test(type + ' подходит к полю адресата, останавливается на замах и погибает до выпуска', () => {
		const { room, enemy, step } = scene(type, 0, 315);
		step();
		assert.equal(enemy.windT, 0);
		assert.ok(enemy.y < 315);
		for (let i = 0; i < 120 && !enemy.windT; i++) step();
		assert.equal(enemy.windT, enemy.def.windup);
		assert.ok(enemy.y <= 280);
		const position = [enemy.x, enemy.y];
		step();
		assert.deepEqual([enemy.x, enemy.y], position);
		room.killEnemy(enemy, null);
		for (let i = 0; i < TICK_HZ; i++) step();
		assert.equal(room.fx.some(ev => ev[0] === 'eorb' || ev[0] === 'eshot'), false);
	});
}

test('Трубач проверяет горизонтальную границу именно у адресата', () => {
	const { room, enemy, target, ally, step } = scene('sniper', 541, 0);
	// Ближний союзник видит стрелка, но адресата выбирает провокация.
	target.trait = { ...target.trait, taunt: 600 };
	ally.x = 800;
	step();
	assert.equal(enemy.windT, 0);
	enemy.x = 540;
	step();
	assert.equal(enemy.windT, enemy.def.windup);
	assert.ok(room.enemyState(enemy) & ST.aimLeft);
});

test('шаг поперёк после начала замаха спасает от сгустка', () => {
	const { room, target, enemy, step } = scene('spitter', 210, 0);
	step();
	assert.equal(enemy.windT, enemy.def.windup);
	const hp = target.hp;
	for (let i = 0; i < TICK_HZ * 2; i++) {
		if (i < TICK_HZ / 2) target.y += target.speed * dt;
		step();
	}
	const shot = room.fx.find(ev => ev[0] === 'eshot');
	assert.ok(shot && shot[4] < 0);
	assert.equal(shot[5], 0);
	assert.equal(target.hp, hp);
});

test('падение адресата сохраняет направление сгустка, следующий замах достаётся союзнику', () => {
	const { room, target, ally, enemy, step } = scene('spitter', 210, 0);
	ally.x = 455;
	step();
	assert.ok(room.enemyState(enemy) & ST.aimLeft);
	room.downHero(target, 'other');
	while (enemy.windT > 0) step();
	assert.ok(room.hostile[0].vx < 0);
	for (let i = 0; i < TICK_HZ * 4 && !enemy.windT; i++) step();
	assert.equal(enemy.windT, enemy.def.windup);
	assert.equal(room.enemyState(enemy) & ST.aimLeft, 0);
	while (enemy.windT > 0) step();
	assert.ok(room.hostile.at(-1).vx > 0);
});

test('возврат во время замаха Плевуна передаёт его позу в ключе и в старой полной строке', () => {
	const wires = new Map();
	const { room, enemy, step } = scene('spitter', 210, 0, (pid, msg, json) => {
		if (msg.t === 's') wires.set(pid, JSON.parse(json));
	});
	try {
		clientProto.set(1, PROTO);
		clientProto.set(2, 41);
		step();
		room.snapshot();
		for (const pid of [1, 2]) room.resync(pid);
		room.snapshot();
		assert.equal(wires.get(1).K, 1);
		assert.equal(wires.get(2).sq, undefined);
		for (const wire of wires.values()) {
			const { e } = new SnapshotDecoder().decode(wire);
			assert.equal(e.length, 6);
			assert.equal(e[0], enemy.id);
			assert.equal(e[5] & (ST.windup | ST.aimLeft), ST.windup | ST.aimLeft);
		}
		while (enemy.windT > 0) step();
		assert.equal(room.hostile.length, 1);
	} finally {
		clientProto.delete(1);
		clientProto.delete(2);
	}
});

for (const type of ['spitter', 'sniper']) {
	test(type + ' на перезарядке входит через ближнюю сторону и держит дистанцию', () => {
		const { enemy, target, step } = scene(type, 160, 340);
		enemy.shotT = 20;
		step();
		assert.equal(enemy.x, 160);
		assert.ok(enemy.y < 340);
		for (let i = 0; i < 5 * TICK_HZ; i++) step();
		const distance = Math.hypot(enemy.x, enemy.y);
		assert.ok(distance >= enemy.def.keep[0] - 1e-8 && distance <= enemy.def.keep[1] + 1e-8);
		assert.ok(enemy.y < 280);
		const resting = [enemy.x, enemy.y];
		for (let i = 0; i < TICK_HZ; i++) step();
		assert.deepEqual([enemy.x, enemy.y], resting);
		target.x = enemy.x;
		target.y = enemy.y - 50;
		step();
		assert.ok(Math.hypot(enemy.x - target.x, enemy.y - target.y) > 50);
	});
}

test('корни дают вклад за сорванный подход, пока стрелок на позиции перезаряжается — нет', () => {
	const { room, enemy, target, step } = scene('spitter', 290, 0);
	enemy.shotT = enemy.def.shotCd;
	room.root(enemy, 1, target);
	step();
	assert.equal(target.support.control, 0);
	target.y += 320;
	step();
	assert.equal(target.support.control, dt);
	assert.deepEqual([enemy.x, enemy.y], [290, 0]);
});
