import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Room } from './game.js';
import { PASSIVE_IDS, RULE_DUO_PULL_FRAC, WEAPON_IDS } from '../public/shared/content.js';

function scene() {
	const r = new Room('CHEST', () => {});
	r.addPlayer(1, 'P1', 'smith');
	r.start();
	const h = r.heroes.get(1);
	h.weapons.get('orbit').lvl = 3;
	r.time = RULE_DUO_PULL_FRAC * r.runLength;
	return { r, h };
}

for (const chest of [false, true]) {
	test(chest ? 'Вес Мороза в первой карте сундука' : 'Вес Мороза в обычной выдаче', (t) => {
		const { r, h } = scene();
		// Орбита тянет Клинок с весом 2. Мороз подходит той же сборке с базовым весом 1.
		for (const id of WEAPON_IDS) if (!['orbit', 'whip', 'frost'].includes(id)) h.banned.add('weapon:' + id);
		for (const id of PASSIVE_IDS) if (!(chest && id === 'magnet')) h.banned.add('passive:' + id);
		let seed = 345;
		t.mock.method(Math, 'random', () => {
			seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
			return seed / 2 ** 32;
		});
		const threshold = r.time;
		for (const time of [threshold - 1, threshold]) {
			r.time = time;
			let frost = 0;
			const draws = 1024;
			for (let i = 0; i < draws; i++) {
				if (chest) h.floors.push(1);
				const cards = r.makeChoices(h);
				const first = chest ? cards[0] : cards.find(c => c.id === 'whip' || c.id === 'frost');
				assert.ok(first && ['whip', 'frost'].includes(first.id));
				if (chest) {
					assert.equal(cards.length, 3);
					assert.equal(first.draft, 'fit');
					assert.equal(cards[1].draft, 'pivot');
					assert.equal(cards[1].id, 'magnet');
					assert.equal(cards[2].draft, undefined);
					assert.equal(new Set(cards.map(c => c.id)).size, 3);
					assert.ok(cards.some(c => c.rar >= 1));
				}
				if (first.id === 'frost') frost++;
			}
			const share = !chest && time === threshold ? 3 / 5 : 1 / 3;
			t.diagnostic(`t=${time}: Мороз ${frost}/${draws}`);
			assert.ok(Math.abs(frost / draws - share) < 0.05, `Мороз ${frost}/${draws}, ожидается ${share}`);
		}
	});
}

test('При позднем зове повторный Мороз заменяется только в карте по сборке', () => {
	const { r, h } = scene();
	h.recent = new Set(['frost']);
	const frost = { id: 'frost', kind: 'weapon', level: 1 };
	const whip = { ...frost, id: 'whip' };
	for (const draft of [undefined, 'fit']) {
		const out = [{ ...frost, draft }];
		const used = new Set(['weaponfrost']);
		r.preferNovelWeapons(h, out, used, [whip], () => 0);
		assert.equal(out[0].id, draft ? 'whip' : 'frost');
		assert.equal(out[0].draft, draft);
		assert.deepEqual([...used], ['weapon' + out[0].id]);
	}
});
