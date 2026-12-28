import test from 'node:test';
import assert from 'node:assert/strict';
import { steerStorm, stormHand, stormDash } from '../../pm/storm-hand.mjs';

const route = [1, 0];
const hero = s => ({ x: 0, y: 0, hp: 100, maxHp: 100, arsenalState: s });
const room = () => ({ time: 12, enemies: [], hostile: [], blasts: [] });
const target = { x: 70, y: 140 };
const states = [{ stormcallerTroika: { gate: target } }, { stormcallerArrow: { list: [target] } }];
const steer = (r, h, hand) => steerStorm(r, h, route, hand, 180);

test('Ворота и стрела в одной точке дают один и тот же крюк в пределах 60 градусов', () => {
	const [gate, stone] = states.map(s => steer(room(), hero(s), stormHand()));
	assert.deepEqual(gate, stone);
	assert(Math.abs(Math.atan2(gate[1], gate[0]) - Math.PI / 3) < 1e-8);
});
test('Обе сборки одинаково бросают карту при угрозе и ждут следующего окна внимания', () => {
	for (const state of states) {
		const r = room(), h = hero(state), hand = stormHand();
		r.hostile = [{ x: 40, y: 0 }];
		assert.deepEqual(steer(r, h, hand), route);
		assert.equal(Object.values(hand.refused)[0], 1);
		r.hostile = []; r.time += 2;
		assert.deepEqual(steer(r, h, hand), route);
		r.time += 2;
		assert.notDeepEqual(steer(r, h, hand), route);
	}
});
test('Для старой и новой тучи рывок в свободную сторону проходит, через врага отменяется', () => {
	const old = { stormcallerCloud: { n: 9, x: -40, y: 0 } };
	const pet = { stormcallerPet: { n: 9, mode: 0 } };
	for (const state of [old, pet]) {
		const r = room(), h = hero(state);
		r.enemies = [140, 180, 220].map(y => ({ x: 0, y, r: 12 }));
		const hand = stormHand(); steer(r, h, hand);
		assert.deepEqual(stormDash(r, h, hand, null, 180), route);
		r.enemies.push({ x: 60, y: 0, r: 70 });
		assert.equal(stormDash(r, h, stormHand(), route, 180), null);
	}
});
