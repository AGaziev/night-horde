import { disableEvents } from './test-support/events.js';
// #687: a body led by a weapon move, a ride and the delayed blows.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Room } from './game.js';
import { gearOf } from '../public/shared/arsenal.js';
import { TICK_HZ } from '../public/shared/content.js';
import { rideHeading } from '../public/shared/evo-mount.js';
import { hold, held, heldBy, release, pass, flight, mount, mountSpeed } from './evo-puppet.js';
import { effectSource } from './arsenal-effects.js';

const dt = 1 / TICK_HZ;
function fight(ally = false) {
	const room = new Room('HOLD', () => {}, { smithy: true, forgeItems: true, forgeLevels: true });
	room.addPlayer(1, 'A', 'knight');
	if (ally) room.addPlayer(2, 'B', 'witch');
	assert(room.start());
	room.spawn = () => {};
	disableEvents(room);
	room.nextEliteT = room.nextInvasionT = Infinity;
	room.peaks = [];
	room.bossAt = [];
	room.enemies.length = 0;
	const h = room.heroes.get(1);
	h.maxHp = h.hp = 500;
	h.arsenal = gearOf([]);
	h.weapons.get('whip').t = 1e9; // the native sword stays out of these checks
	const foe = (x, y, hp = 1, type = 'ghoul') => {
		const e = room.spawnEnemy(type, [h], hp, [h.x + x, h.y + y]);
		room.rebuildGrid();
		return e;
	};
	return { room, h, foe, run(s) { for (let i = 0; i < Math.round(s * TICK_HZ); i++) room.tick(dt); } };
}
test('#687 A led body goes where the move wants, does not bite and returns to the chase', () => {
	const { room, h, foe, run } = fight();
	run(.1);
	const e = foe(20, 0, 1000), hp = h.hp;
	let ended = '';
	assert(hold(room, h, e, 'demo', 1, { move: b => { b.x = h.x + 10; b.y = h.y; }, end: (_, why) => { ended = why; } }));
	assert.equal(hold(room, h, e, 'other', 1), null, 'one body, one owner');
	run(.8);
	assert.equal(h.hp, hp, 'no bite while led');
	assert.equal(Math.round(e.x - h.x), 10);
	run(.4);
	assert.equal(ended, 'time');
	assert.equal(e.hold, null);
	assert.equal(held(h).length, 0);
	run(1);
	assert(h.hp < hp, 'the ordinary body bites again');
});

test('#687 Blows wait for the release and keep their author', () => {
	const { room, h, foe, run } = fight(true);
	run(.1);
	const e = foe(300, 0, 1), b = room.heroes.get(2), src = effectSource(room.weaponSource(h, { weapon: 'whip', tags: [] }), 'demo');
	hold(room, h, e, 'demo', 5);
	assert(room.hurtEnemy(e, 9999, b, src) > 0);
	assert.equal(e.dead, false);
	const kills = b.kills;
	release(e);
	assert.equal(e.dead, true);
	assert.equal(b.kills, kills + 1);
	const f = foe(300, 40, 1);
	hold(room, h, f, 'demo', 5, { debt: who => who === h });
	room.hurtEnemy(f, 9999, h, src);
	assert.equal(f.dead, false);
	room.hurtEnemy(f, 9999, b, src);
	assert.equal(f.dead, true, 'only the owner is delayed');
});

test('#687 The body is free at once when its owner falls or loses the arsenal, a handover keeps the debt', () => {
	const { room, h, foe, run } = fight();
	run(.1);
	const e = foe(300, 0, 1000), f = foe(300, 90, 1);
	hold(room, h, e, 'demo', 9);
	hold(room, h, f, 'demo', 9);
	room.hurtEnemy(f, 9999, h, effectSource(room.weaponSource(h, { weapon: 'whip', tags: [] }), 'demo'));
	assert(pass(f, h, 'next', 9));
	assert.equal(heldBy(f, h, 'demo'), null);
	assert.equal(f.dead, false);
	release(f);
	assert.equal(f.dead, true);
	h.arsenalState = { ...h.arsenalState };
	run(dt * 2);
	assert.equal(e.hold, null);
});

test('#687 A hero who leaves the room lets everybody go, a led body is never picked for an elite', () => {
	const { room, h, foe, run } = fight(true);
	run(.1);
	const e = foe(120, 0, 1000), free = foe(140, 0, 1000);
	hold(room, h, e, 'demo', 9);
	const random = Math.random;
	Math.random = () => 0;
	room.makeElite([h]);
	Math.random = random;
	assert(!e.elite && free.elite);
	room.removePlayer(1);
	run(dt * 2);
	assert.equal(e.hold, null);
});

test('#687 Bosses, elites, guards and attackers cannot be led; a flight lands on the point', () => {
	const { room, h, foe, run } = fight();
	run(.1);
	const e = foe(200, 0, 1000);
	for (const key of ['boss', 'elite', 'outpost', 'caravan']) {
		e[key] = 'x';
		assert.equal(hold(room, h, e, 'demo', 1), null, key);
		e[key] = null;
	}
	const to = { x: h.x + 260, y: h.y + 40 };
	hold(room, h, e, 'demo', 3, { ghost: true, move: flight(e, to, .3) });
	run(.35);
	assert.equal(e.hold, null);
	assert(Math.hypot(e.x - to.x, e.y - to.y) < 12);
});

test('#687 A ride allows longer steps only while it lasts, its heading turns no faster than told', () => {
	const { room, h, run } = fight();
	run(.1);
	assert.equal(mountSpeed(h, room.time), 1);
	mount(room, h, .5, { speed: 2 });
	assert.equal(mountSpeed(h, room.time), 2);
	run(.9);
	assert.equal(mountSpeed(h, room.time), 1);
	const d = rideHeading({ x: 1, y: 0 }, { x: -1, y: .01 }, 480, .05);
	assert(Math.abs(Math.atan2(d.y, d.x) - 24 * Math.PI / 180) < 1e-6);
	assert.deepEqual(rideHeading({ x: 0, y: 1 }, { x: 0, y: 0 }, 480, .05), { x: 0, y: 1 });
});
