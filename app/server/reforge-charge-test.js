import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Room } from './game.js';
import { PASSIVE_IDS, WEAPON_IDS, MAX_LEVEL } from '../public/shared/content.js';

// После награды «Сила» достигает потолка. В пуле остаются дубликат Хоровода и одна замена.
function replaceMaxedCard(t, replacement) {
	const r = new Room('REFORGE', () => {});
	r.addPlayer(1, 'P1', 'smith');
	r.start();
	const h = r.heroes.get(1);
	h.passives.set('might', MAX_LEVEL - 1);
	for (const id of WEAPON_IDS) if (id !== 'orbit' && id !== replacement) h.banned.add('weapon:' + id);
	for (const id of PASSIVE_IDS) if (id !== 'might' && id !== replacement) h.banned.add('passive:' + id);
	const orbit = { kind: 'weapon', id: 'orbit', native: 'smith' };
	r.setRarity(h, orbit, 0);
	const original = structuredClone(orbit);
	h.offer = [orbit, { kind: 'passive', id: 'might', level: MAX_LEVEL }];
	h.verb.reforge = 1;
	t.mock.method(Math, 'random', () => 0.5); // награда достаётся «Силе», исходная редкость обычная
	const result = r.legendaryReforge(h, 'outposts');
	assert.deepEqual([result.id, result.to], ['might', MAX_LEVEL]);
	assert.deepEqual(h.offer.map(c => c.id), ['orbit', replacement]);
	assert.deepEqual(h.offer[0], original);
	return { r, h };
}

test('#473: отсеянный дубликат родной карты сохраняет заряд Кузнеца', t => {
	const { r, h } = replaceMaxedCard(t, 'crit');
	assert.equal(h.verb.reforge, 1);
	assert.equal(h.verb.stats.reforged ?? 0, 0);
	assert.equal(h.offer[1].forged, undefined);
	r.handle(h.pid, { t: 'reroll', offerEpoch: h.offerEpoch });
	const orbit = h.offer.find(c => c.id === 'orbit');
	assert.deepEqual([orbit.rar, orbit.forged, h.verb.reforge, h.verb.stats.reforged], [1, 1, 0, 1]);
});

test('#473: заряд повышает редкость оставленной родной замены после отсева дубликата', t => {
	const { h } = replaceMaxedCard(t, 'bomb');
	const card = h.offer[1];
	// Первая новая родная карта уже редкая. Перековка делает её эпической и даёт два уровня.
	assert.deepEqual([card.rar, card.forged, card.add, card.level], [2, 1, 2, 2]);
	assert.equal(h.verb.reforge, 0);
	assert.equal(h.verb.stats.reforged, 1);
});
