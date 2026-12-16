// #446: the ordinary trap between throws, separate from the hook's immediate snap.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Room } from './game.js';
import { nighthunterCast } from './duo-wave1.js';
import { DUOS, HERO_VERBS, TICK_HZ } from '../public/shared/content.js';

function scene(hero = 'knight', target = true) {
	const room = new Room('WISP', () => {});
	room.addPlayer(1, 'Hunter', hero);
	room.start();
	room.time = 100;
	room.enemies.length = 0;
	const h = room.heroes.get(1);
	h.x = h.y = 0;
	const w = { lvl: 3, t: 0 };
	h.weapons = new Map([['nighthunter', w]]);
	const spawn = (type, x, y = 0) => room.spawnEnemy(type, [h], 100, [x, y]);
	// Let the hook finish far from the scene before the pursuers arrive.
	if (target) spawn('brute', -300);
	room.rebuildGrid();
	const L = DUOS.nighthunter.levels[2];
	nighthunterCast(room, h, w, L, L.dmg, room.srcOf('nighthunter'));
	const due = room.time + w.t / 2;
	room.time = due - 0.01;
	room.updateTimers();
	assert.equal(room.traps.length, 0, 'no early placement');
	function place() {
		room.rebuildGrid();
		room.time = due;
		room.updateTimers();
		return room.traps.map(t => [t.x, t.y]);
	}
	return { room, h, spawn, place };
}

for (const [distance, expected] of [[89, 0], [90, 63], [91, 63.7], [200, 110]]) {
	test('wisp at ' + distance + ' px', () => {
		const { spawn, place } = scene();
		spawn('wisp', distance);
		assert.deepEqual(place().map(([x, y]) => [Math.round(x * 100) / 100, y]), [[expected, 0]]);
	});
}

test('a closer ghoul does not hide a wisp near the moving owner', () => {
	const { h, spawn, place } = scene();
	spawn('ghoul', 10);
	spawn('wisp', 83, 72);
	h.x = 30;
	assert.deepEqual(place(), [[30, 0]]);
});

test('a dead wisp does not override the nearest living enemy', () => {
	const { spawn, place } = scene();
	spawn('wisp', 40).dead = true;
	spawn('ghoul', 100);
	assert.deepEqual(place(), [[70, 0]]);
});

test('without a nearby target the ordinary ring placement remains', () => {
	const { place } = scene();
	assert.deepEqual(place(), [[48, 0]]);
});

test('full chase still puts the trap on the ranger’s trail', () => {
	const { h, spawn, place } = scene('ranger');
	h.verb.gauge = HERO_VERBS.ranger.full;
	spawn('wisp', 60);
	assert.deepEqual(place(), [[-36, 0]]);
});

test('no throw or lost duo means no trap even with a wisp nearby', () => {
	for (const target of [false, true]) {
		const { h, spawn, place } = scene('knight', target);
		if (target) h.weapons.delete('nighthunter');
		spawn('wisp', 60);
		assert.deepEqual(place(), []);
	}
});

test('the pursuing wisp takes damage only after the trap arms', () => {
	const { room, spawn, place } = scene();
	const wisp = spawn('wisp', 89);
	place();
	const hp = wisp.hp;
	wisp.x = 5;
	room.rebuildGrid();
	const laid = room.time;
	room.time = laid + 0.24;
	room.updateTraps(1 / TICK_HZ);
	assert.equal(wisp.hp, hp);
	room.time = laid + 0.25;
	room.updateTraps(1 / TICK_HZ);
	assert.ok(wisp.hp < hp && wisp.rootT > room.time);
	assert.equal(room.traps.length, 1);
	assert.equal(room.traps[0].uses, 1, 'ordinary trap remains for its second use');
});
