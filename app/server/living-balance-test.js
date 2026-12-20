import assert from 'node:assert/strict';
import { Room } from './game.js';
import { contact } from './living-effects.js';

function setup(size, living = true) {
	const room = new Room('TEST', () => {});
	if (living) room.setRuleset('living');
	for (let i = 1; i <= size; ++i) room.addPlayer(i, 'Hero' + i, 'ranger');
	assert(room.start());
	return [room, room.heroes.get(1)];
}

// A large volley still benefits from every set of six, but cannot mint
// a full health bar in shields just by crossing the same crowd repeatedly.
const [room, h] = setup(1);
h.build.leech = 1;
const target = { x: 1, y: 1, hp: 10000, maxHp: 10000 };
const mock = { time: 4, hurtEnemy: () => 1 };
const volley = () => ({ power: 1, root: { room: mock, h, b: h.build, targets: new Set(), damage: 0 } });
const path = volley();
const six = p => { for (let i=0; i<6; i++) contact(p, target); };
six(path);
assert.equal(h.guard, 1.5);
for (let i=0; i<9; i++) six(path);
assert.ok(h.guard > 1.5 && h.guard < 6, 'diminishing returns within one attack');
const last = h.guard;
h.build.leech++;
six(volley());
assert.ok(Math.abs(h.guard - last - 3) < 1e-8);
assert.equal(h.guardUntil, 9);
console.log('PASS leech across crowds, repeats and volleys');
