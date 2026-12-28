import assert from 'node:assert/strict';
import { test } from 'node:test';
import { generator } from '../public/shared/arsenal.js';
import { Room } from './game.js';

function pick(room, hero, index) {
	room.handle(hero.pid, { t: 'pick', i: index, offerEpoch: hero.offerEpoch });
}

function checkBonus(room, ally, percent) {
	const target = room.spawnEnemy('brute', [ally], 4);
	const hp = target.hp;
	room.hurtEnemy(target, 100, ally);
	assert.deepEqual([room.snapshot().syn, hp - target.hp], [percent, 100 + percent]);
}

for (const mode of ['night', 'lunch']) {
	for (const duplicate of [false, true]) {
		test(`${mode}: вход с ${duplicate ? 'уже имеющимся' : 'новым'} Планетарием и переподключение`, t => {
			t.mock.method(Math, 'random', generator(111));
			const room = new Room('LATE', () => {}, { smithy: false });
			room.setMode(mode);
			room.addPlayer(1, '1', 'knight');
			assert.ok(room.start());
			room.time = 300;
			const ally = room.heroes.get(1);
			ally.level = 24;
			if (duplicate) {
				ally.weapons.set('bolt', { lvl: 3, t: 0 });
				ally.weapons.set('orbit', { lvl: 3, t: 0 });
				room.grantOffer(ally);
				pick(room, ally, ally.offer.findIndex(c => c.kind === 'duo' && c.id === 'orrery'));
				assert.ok(ally.weapons.has('orrery'));
			}

			assert.equal(room.beginLateJoin(2, '2', 'witch'), null);
			const late = room.lateDrafts.get(2);
			const picks = late.queue + 1;
			for (let n = 0; n < picks && late.offer && !late.weapons.has('orrery'); n++) {
				const index = late.offer.findIndex(c => (c.kind === 'duo' && c.id === 'orrery')
					|| (c.kind === 'weapon' && ['bolt', 'orbit'].includes(c.id) && (late.weapons.get(c.id)?.lvl ?? 0) < 3));
				if (index >= 0) pick(room, late, index);
				else room.handle(2, { t: 'skip', offerEpoch: late.offerEpoch });
			}
			const duo = late.weapons.get('orrery');
			assert.ok(duo);
			assert.ok(room.lateDrafts.has(2));
			room.resync(2);
			checkBonus(room, ally, duplicate ? 4 : 0);

			for (let left = late.queue + 1; left > 0; left--) {
				room.handle(2, { t: 'skip', offerEpoch: late.offerEpoch });
			}
			assert.equal(room.heroes.get(2), late);
			checkBonus(room, ally, 4);
			room.setOffline(2, true);
			room.setOffline(2, false);
			room.resync(2);
			assert.equal(room.heroes.get(2), late);
			assert.equal(late.weapons.get('orrery'), duo);
			checkBonus(room, ally, 4);
		});
	}
}
