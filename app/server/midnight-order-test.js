// #550: a fall during Midnight must not free a place for the rest of the same strike.
import assert from 'node:assert/strict';
import { Room } from './game.js';
import { FINALE } from '../public/shared/content.js';

const heroes = { A: 'witch', B: 'knight', C: 'ranger' };
const orders = ['ABC', 'ACB', 'BAC', 'CAB', 'CBA']; // compared with BCA below

function strike(mode, order, scenario) {
	const room = new Room('MOON', () => {});
	room.setMode(mode);
	for (const id of order) room.addPlayer(order.indexOf(id) + 1, id, heroes[id]);
	room.start();
	const group = [...room.heroes.values()];
	const [a, b, c] = [...'ABC'].map(id => group[order.indexOf(id)]);
	for (const h of group) {
		h.verb.off = true;
		h.x = h.y = 0;
	}
	room.time = room.finPlan.lord;
	const lord = room.finaleLord(group, room.bossAt.length - 1);
	room.lightIslands = () => [[-200, 0], [200, 0]];
	const at = room.time + FINALE.atk.midnight.warn;
	room.lordMidnight(lord, at);

	a.hp = scenario === 'full' ? a.maxHp : scenario === 'half' ? 50 : 1;
	a.x = -230;
	b.x = -200;
	c.x = scenario === 'split' ? 200 : -170;
	if (scenario === 'ward') b.ward = 1;
	if (scenario === 'immune') c.iframes = 1;
	room.time = at;
	room.updateWaltz(0);
	return [a, b, c].map(h => [h.hp, h.st, h.dawnN || 0, h.ward]);
}

for (const mode of ['night', 'lunch']) {
	for (const scenario of ['low', 'half', 'full', 'split', 'ward', 'immune']) {
		const reference = strike(mode, 'BCA', scenario); // the fragile hero is processed last
		const [a, b, c] = reference;
		if (scenario === 'split') {
			assert.deepEqual(reference.map(row => row.slice(0, 3)), [[1, 0, 1], [150, 0, 1], [110, 0, 1]]);
		} else {
			assert.equal(a[1], scenario === 'full' ? 0 : 1);
			assert.ok(a[0] < 100);
			assert.equal(b[0] < 150, scenario !== 'ward');
			assert.equal(c[0] < 110, scenario !== 'immune');
			assert.equal(b[3], 0);
			assert.deepEqual(reference.map(row => row[2]), [0, 0, 0]);
		}
		for (const order of orders) assert.deepEqual(strike(mode, order, scenario), reference, [mode, scenario, order].join(' '));
	}
}
