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

// Duplicated beams, ground contacts and other simultaneous volleys all
// share the player's drain cooldown. Other heal sources remain independent.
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
assert.equal(h.guard, 1.5);
h.build.leech++;
six(volley());
assert.equal(h.guard, 1.5, 'a new launch cannot reset the leech cooldown');
mock.time = 6;
six(volley());
assert.equal(h.guard, 4.5);
assert.equal(h.guardUntil, 11);
for(let i=0;i<30;i++) {
	mock.time += 2;
	six(volley());
}
assert.equal(h.guard, 8);
h.hp -= 5;
mock.time += 2;
six(volley());
assert.equal(h.guard, 8);
assert.equal(h.hp, h.maxHp - 2);
h.build.bloodshield = 1;
room.healLiving(h, 50);
assert.equal(h.hp,h.maxHp);
assert.equal(h.guard,12);
console.log('PASS leech across crowds, repeats and volleys');

for (const size of [1,2,3,4,8]) {
	const [classic,other] = setup(size, false);
	classic.hurtPlayer(other, 14);
	assert.ok(Math.abs(other.maxHp - other.hp - 14 * other.trait.dmgTaken) < 1e-8);
	if (size > 4) continue;
	const [r,p] = setup(size);
	const damage = () => {
		const before = p.hp;
		r.hurtPlayer(p, 14);
		return before - p.hp;
	};
	const plain = damage();
	const pressure = [.69,.76,.80,.89,.94,.97,1.01,1.04][size-1];
	assert.ok(Math.abs(plain - 14 * p.trait.dmgTaken * pressure) < 1e-8);
	p.build.armor = 2;
	assert.ok(Math.abs(damage() * 1.24 - plain) < 1e-8);
}
console.log('PASS group pressure, armor and classic isolation');

{
	const [r,p] = setup(2);
	const second = r.heroes.get(2);
	const e = r.finaleLord([p,second],4);
	r.time = e.immuneT + .1;
	const strike = (who,amount,crit=false) => r.hurtEnemy(e,amount,who,{weapon:'knife', living:true,crit,perk:true,react:true,tags:[]});
	const read = () => r.snapshot().fx.filter(ev=>ev[0]==='hit');
	const before=e.hp;
	for (let i=0;i<20;i++) strike(p,.32,i===19);
	const expected=Math.round(before-e.hp);
	strike(second,3);
	const hits=read();
	assert.equal(hits.length,2);
	assert.deepEqual(hits.find(x=>x[4]===1).slice(3),[expected,1,p.pid]);
	assert.equal(read().length,0);
	strike(p,.01,true);
	assert.equal(read().length,0);
	console.log('PASS grouped damage per enemy, player and snapshot');
}
