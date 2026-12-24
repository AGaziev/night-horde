import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Room } from './game.js';
import { HEROES } from '../public/shared/content.js';
import { allowed, bagOf, common, gearOf, options } from '../public/shared/arsenal.js';
import { EVOLUTION, EVOLUTION_HANDS, FOLLOWUP, SPECIAL_LIMIT, evolutionCards } from '../public/shared/evolutions.js';

const isMove = id => Object.hasOwn(evolutionCards, id);
const initial = ['spring', 'ice', 'stop'];
const pathIds = hero => Object.keys(evolutionCards).filter(id => common[id][7] === hero && common[id][1] === EVOLUTION);

function roomFor(mode) {
	const sent = [];
	const r = new Room('DRAFT', (pid, msg) => {
		if (msg.t === 'smithy') sent.push({ pid, ...structuredClone(msg) });
	}, { smithy: true, forgeItems: true, forgeLevels: true });
	r.setMode(mode);
	r.addPlayer(1, 'Звонарь', 'herald', null, '1');
	assert(r.start());
	const h = r.heroes.get(1);
	h.forgeSeed = 17;
	const level = () => r.addXp(h, r.xpNeed(h));
	const choose = (i, player = h, id = player.smithyChoice.id) => r.handle(player.pid, { t: 'smithy', id, i });
	const last = player => sent.findLast(m => m.pid === player.pid);
	return { r, h, sent, level, choose, last };
}

test('#687 A single T reaches the third style, the second special hand offers it even without T', () => {
	for (const hero in HEROES) {
		const moves = pathIds(hero);
		assert.equal(moves.length, 3, hero);
		const hidden = new Set();
		for (let seed of [0, 1, 2, 0x80000000, 0x80000001, 0xffffffff]) {
			const first = options(hero, initial, seed);
			const next = options(hero, initial, seed, 1);
			assert.equal(first.filter(isMove).length, 2);
			assert.equal(next.filter(isMove).length, 1);
			const third = next.find(isMove);
			hidden.add(third);
			assert(!first.includes(third));
			assert.deepEqual(new Set([...first, ...next].filter(isMove)), new Set(moves));
			for (const pick of first) {
				const ids = [...initial, pick, 'edge'];
				const later = options(hero, ids, seed);
				assert(later.includes(third));
				if (isMove(pick)) {
					assert(later.some(id => common[id][1] === FOLLOWUP && common[id][6][0] === pick));
					assert(!later.includes(pick));
				}
			}
			// Later T keep it, they never take the evolution away.
			for (const reroll of [2, 3]) assert.deepEqual(options(hero, initial, seed, reroll).filter(isMove), [third]);
		}
		assert.deepEqual(hidden, new Set(moves));
	}
});

test('#687 Postponement solely belongs to the injured player. Every emergency window survives T, a gap and duplicate input', () => {
	for (const mode of ['lunch', 'night']) for (const target of EVOLUTION_HANDS) {
		const { r, h, level, choose, last } = roomFor(mode);
		for (let i = 1; i < target; i++) {
			level();
			choose(h.smithyChoice.options.findIndex(id => !isMove(id)));
		}
		h.hp = .4 * h.maxHp;
		level();
		const bandage = h.smithyChoice;
		assert(bandage.options.includes('bandage'));
		assert(!bandage.options.some(isMove));
		choose(-1);
		const after = h.smithyChoice;
		assert(after.options.every(id => !bandage.options.includes(id) && !isMove(id)));
		choose(bandage.options.indexOf('bandage'), h, bandage.id);
		assert.equal(h.rerolls, 2);
		assert.equal(h.vitals.aid, 0);
		assert.equal(h.hp, .4 * h.maxHp);
		choose(0);
		level();
		const offered = h.smithyChoice;
		assert.equal(offered.options.filter(isMove).length, 2);
		r.setOffline(1, true);
		choose(-1);
		r.setOffline(1, false);
		r.resync(1);
		assert.deepEqual(last(h).choice, offered);
		assert.equal(h.rerolls, 2);
		choose(-1);
		const rerolled = h.smithyChoice;
		assert(rerolled.options.every(id => !offered.options.includes(id)));
		assert.equal(rerolled.options.filter(isMove).length, 1);
		choose(-1, h, offered.id);
		assert.equal(h.rerolls, 1);
		const i = rerolled.options.findIndex(isMove);
		choose(i);
		choose(i, h, rerolled.id);
		assert.equal(h.smithy.stage, target + 1);
		assert.equal(h.smithy.items.filter(isMove).length, 1);
		assert.equal(h.arsenal[rerolled.options[i]], 1);
		level();
		assert.equal(h.smithyChoice.options.some(isMove), EVOLUTION_HANDS.includes(target + 2));
	}
});

test('#687 A late ally cannot use someone else’s draft, a fallen one keeps his own hand, defeat closes every draft', () => {
	for (const mode of ['lunch','night']) {
		const { r, h, level, choose, last } = roomFor(mode);
		r.time = 25;
		for (let i = 0; i < 15; i++) level();
		for (let i = 0; i < 7; i++) choose(0);
		const host = h.smithyChoice;
		assert.equal(r.beginLateJoin(2, 'Лучник', 'ranger', null, '2'), null);
		const ally = r.heroes.get(2);
		assert.equal(ally.level, 15);
		choose(0, ally);
		const offered = ally.smithyChoice;
		assert(offered.options.some(isMove));
		assert.notEqual(offered.id, host.id);
		choose(-1, ally, host.id);
		assert.equal(ally.rerolls, 3);
		const pick = offered.options.findIndex(isMove);
		ally.st = 1; // waiting for help is a fine moment to choose
		r.resync(2);
		assert.deepEqual(last(ally).choice, offered);
		choose(pick, ally);
		ally.st = 0;
		assert.equal(ally.smithy.stage, 2);
		assert.deepEqual(h.smithyChoice, host);
		r.finish(false);
		choose(-1, h, host.id);
		choose(0, h, host.id);
		assert.equal(h.rerolls, 3);
		assert.equal(h.smithy.stage, 7);
	}
});

test('#687 The three paths are independent in all 27 states and obey every legal prerequisite', () => {
	for (const hero in HEROES) {
		const paths = pathIds(hero).map(id => [id, Object.keys(evolutionCards).find(k => common[k][6]?.[0] === id)]);
		const seen = new Set();
		for (let state = 0; state < 27; state++) {
			const ranks = paths.map((_, i) => Math.floor(state / 3 ** i) % 3);
			const selected = paths.flatMap((pair, i) => pair.slice(0, ranks[i]));
			seen.add(selected.join('/'));
			for (const order of [selected, [...selected].reverse()]) {
				const ids = [...order, ...Array(21 - order.length).fill('edge')];
				const b = gearOf(bagOf(ids));
				const full = selected.length >= SPECIAL_LIMIT;
				const remaining = full ? [] : paths.flatMap((pair, i) => pair.slice(ranks[i], ranks[i] + 1));
				const offered = new Set();
				for (let t = 0; t < 4; t++) {
					const hand = options(hero, ids, 51, t);
					assert.equal(new Set(hand).size, 3);
					assert(hand.some(id => !isMove(id)));
					for (const id of hand) {
						assert(allowed(b,id,hero));
						if (isMove(id)) offered.add(id);
					}
				}
				assert.deepEqual([...offered].sort(), remaining.sort());
			}
		}
		assert.equal(seen.size, 27);
	}
});
