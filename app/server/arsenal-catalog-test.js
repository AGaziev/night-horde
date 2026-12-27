import assert from 'node:assert/strict';
import { test } from 'node:test';
import { HEROES } from '../public/shared/content.js';
import { iconCell } from '../public/shared/icon-atlas.js';
import { ITEM_DEFS } from '../public/shared/forge-items.js';
import { allowed, bagOf, common, dealt, signatures, gearOf, cardInfo, getName, options, specs } from '../public/shared/arsenal.js';

test('#672 the first three decisions can be replayed on every native weapon', () => {
	// #677: survival cards also use the artifact pictures. Every icon must have a cell in the atlas.
	const icons = new Set([...Object.values(ITEM_DEFS).map(item => item.icon), 'vigor', 'clover', 'mail', 'regen']);
	for (const id of icons) assert(iconCell('weapon', id) >= 0 || iconCell('passive', id) >= 0, id);
	assert.deepEqual(Object.keys(signatures).sort(), Object.keys(HEROES).sort());
	for (const hero of Object.keys(HEROES)) {
		assert.deepEqual(options(hero, [], 7), ['cord', 'spring', 'flag']);
		for (const [first, third] of [['cord', 'spindle'], ['spring', 'stop'], ['flag', 'two']]) {
			assert.deepEqual(options(hero, [first], 13), ['blast', 'ice', 'pin']);
			assert.deepEqual(options(hero, [first, 'blast'], 13), ['teeth', 'special', third]);
		}
		for (const id of Object.keys(common)) {
			const c = cardInfo(hero, {}, id);
			assert.equal(getName(id, hero), c.title);
			assert(c.title && c.body && c.note && icons.has(c.icon), hero + ' ' + id);
			assert(!JSON.stringify(c).match(/undefined|NaN|Infinity/));
		}
	}
});

test('#672 drafts stay live after 58 choices and even when only repeatable upgrades remain', () => {
	const seen = new Set(), hero = 'ranger';
	for (let seed = 0; seed < 32; seed++) {
		const ids = [];
		for (let i = 0; i < 128; i++) {
			const b = gearOf(bagOf(ids)), hand = options(hero, ids, seed);
			assert.equal(new Set(hand).size, 3);
			for (const id of hand) {
				assert(allowed(b, id), id);
				const c = cardInfo(hero, b, id);
				assert.equal(c.n, (b[id] ?? 0) + 1);
				assert(!JSON.stringify(c).match(/undefined|NaN|Infinity/));
				// #693: «Запал» and «Колючки» mostly come along with their finds.
				for (const k of dealt(b, id)) seen.add(k);
			}
			if (i === 6) {
				const swap = options(hero, ids, seed, 1);
				assert(swap.every(id => !hand.includes(id)));
				assert.deepEqual(swap, options(hero, ids, seed, 1));
			}
			ids.push(hand[(i + seed) % 3]);
		}
		const b = gearOf(bagOf(ids));
		assert(!(b.fly && b.hammer));
		assert(!(b.cord && b.flag && b.spring));
		assert(!(b.ice && b.pin && b.blast));
	}
	// #677: the weapon pool still reaches every weapon card and never draws a survival card by itself.
	assert.deepEqual([...seen].sort(), Object.keys(common).filter(id => common[id][1] !== 5 && (!common[id][7] || common[id][7] === hero)).sort());
});

test('#672 tradeoffs and closed branches are shown, individual changes have no global growth', () => {
	assert(!allowed({}, 'two'));
	assert(!allowed({ hammer: 1 }, 'fly'));
	assert(!allowed({ cord: 3 }, 'cord'));
	assert.match(cardInfo('knight', { spring: 1 }, 'flag').note, /Шнур/);
	assert.match(cardInfo('ranger', { ice: 1 }, 'blast').note, /Репей/);
	const base = specs('spearmaiden', {});
	for (const [id, field] of [['width','area'],['ratchet','rate'],['grip','range'],['boots','speed'],['edge','harm'],['reach','reach'],['dash','gallop']]) {
		const changed = specs('spearmaiden', { [id]: 1 });
		assert.notEqual(changed[field], base[field]);
		assert.deepEqual({ ...changed, [field]: base[field], ...(id === 'dash' && { dash: base.dash }) }, base); // #730 «Шпора» also keeps its shorter recharge
	}
});
