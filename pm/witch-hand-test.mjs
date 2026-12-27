import test from 'node:test';
import assert from 'node:assert/strict';

process.env.SIM_WITCH_AWARE = '1';
const { start, steer } = await import('./witch-hand.mjs');

test('#752 Обе Ведьмы обходят удержанного врага, пока он может укусить', () => {
	for (const kind of ['broom', 'circle']) {
		const h = { x: 0, y: 0, maxHp: 100, hp: 100 };
		const extra = [[1, 100, 0], [0, 0, 0, 0, 100, 0]];
		const e = { x: 50, y: 0, r: 10 };
		const r = { time: 1, hostile: [], enemies: [e] };
		const s = start();
		s.act = { kind, was: 0, till: 5 };
		const direction = () => steer(r, h, s, extra, 1, 0);
		const avoid = direction();
		assert.notDeepEqual(avoid, [1, 0]);
		e.hold = { calm: false };
		assert.deepEqual(direction(), avoid);
		e.hold.calm = true;
		assert.deepEqual(direction(), [1, 0]);
	}
});
