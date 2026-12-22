import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Room } from './game.js';
import { TICK_HZ } from '../public/shared/content.js';
import { gearOf } from '../public/shared/arsenal.js';
import { tickArsenal, arsenalRow } from './arsenal-combat.js';

const dt = 1 / TICK_HZ;
function arena(...ids) {
	const room = new Room('FAN', () => {}, { smithy: true, forgeItems: true, forgeLevels: true });
	room.addPlayer(1, 'Следопыт', 'ranger');
	assert(room.start());
	room.enemies.length = 0;
	room.time = 10;
	const h = room.heroes.get(1);
	h.x = h.y = 0;
	h.arsenal = gearOf(ids);
	h.mods.critChance = 0;
	function foe(x, y = 0) {
		const e = room.spawnEnemy('ghoul', [h], 1, [x, y]);
		e.hp = e.maxHp = 1e5;
		room.rebuildGrid();
		return e;
	}
	function tick(n) {
		while (n--) {
			room.time += dt;
			room.tickNo++;
			room.updateProjectiles(dt);
			tickArsenal(room, dt);
		}
	}
	function cast() {
		const w = h.weapons.get('knives');
		w.t = 0;
		room.updateWeapon(h, 'knives', w, dt);
		return room.projectiles.slice();
	}
	return { room, h, foe, cast, tick };
}

test('#685 A step, a short stop and the very first step after it switch the same five knives', () => {
	const { h, foe, tick, cast, room } = arena('focus', 'teeth');
	const targets = [-2, -1, 0, 1, 2].map(j => {
		const d = j ? 181 : 167;
		return foe(d * Math.cos(j * .22), d * Math.sin(j * .22));
	});
	const losses = () => targets.map(e => Math.round(e.maxHp - e.hp));
	tick(5);
	assert.equal(arsenalRow(h, room)[8], undefined);
	assert.equal(cast().length, 5);
	tick(11);
	const fan = losses();
	assert(fan.every(v => v > 0));
	assert.equal(arsenalRow(h, room)[8][0], targets[2].id);
	assert.equal(cast().length, 5);
	tick(11);
	const focus = losses().map((d, i) => d - fan[i]);
	assert(focus[2] >= 4 * fan[2]);
	assert.deepEqual(focus.toSpliced(2, 1), [0, 0, 0, 0]);
	h.y += 1;
	assert.equal(arsenalRow(h, room)[8], undefined);
	assert(cast().some(q => q.vy > 180));
	tick(11);
	assert(losses().every((d, i) => d > focus[i] + fan[i]));
});

test('#685 No auto-focus without the card. Only the focused upgrade crosses one body and lodges once', () => {
	for (const ids of [[], ['focus'], ['focus', 'pierce']]) {
		const { room, h, foe, tick, cast } = arena('special', ...ids);
		const front = foe(90), back = foe(170), last = foe(250);
		tick(8);
		const shots = cast();
		assert.equal(shots.length, 3);
		assert.equal(!!arsenalRow(h, room)[8], ids.includes('focus'));
		tick(24);
		assert(front.hp < front.maxHp);
		assert.equal(back.hp < back.maxHp, ids.includes('pierce'));
		assert.equal(last.hp, last.maxHp);
		assert.equal(h.arsenalState.needles.length, 3);
		assert.equal(h.arsenalStats.pierce || 0, Number(ids.includes('pierce')));
	}
});

test('#685 Target sign and cast select the same priority target. A dash cancels focus', () => {
	const { room, h, foe, tick, cast } = arena('focus');
	foe(75, 120);
	const boss = foe(240);
	boss.boss = true;
	tick(8);
	assert.equal(arsenalRow(h, room)[8][0], boss.id);
	assert(cast().every(q => Math.abs(q.vy) < 20));
	h.dash = {};
	assert.equal(arsenalRow(h, room)[8], undefined);
});

test('#685 All five focused knives connect across a full 20-unit simulation step at long range', () => {
	for (let x = 330; x <= 350; x++) {
		const { room, foe, tick, cast } = arena('cord', 'ice', 'teeth', 'focus', 'grip');
		const target = foe(x);
		tick(8);
		const shots = cast();
		assert.equal(shots.length, 5);
		for (let j = 0; j < 18; j++) {
			target.x -= 60 * dt;
			room.rebuildGrid();
			tick(1);
		}
		assert(shots.every(q => q.hit.includes(target.id)), 'range ' + x);
	}
});
