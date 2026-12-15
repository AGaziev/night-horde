// #432: the Candler's bundles (public/shared/bundles.js) — the same code rolls on the server and in a guest's browser.
// Odds shown = odds rolled, no repeats, both guarantees, the weight of an empty rarity, the refund when everything is
// collected, the journal. node server/bundles-test.js
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
	RARITY, RARITY_ORDER, PITY, BUNDLE_PRICE, JOURNAL_KEEP, oddsFor, rollBundle, openBundle, buyBundle, receive,
	freshRarities, itemsOf, liveRarities, sanitizePity, sanitizeJournal, shelfCount, caseWord, emptyPity, rewardLists,
} from '../public/shared/bundles.js';
import { SHOP_ITEMS, shopItem } from '../public/shared/shop.js';
import { seeded } from '../public/shared/budniki.js';

const fresh = () => ({ og: 0, own: [], wear: { title: null, sign: null, plate: null }, cases: 0, pity: emptyPity(), jr: [] });
const day = '2026-12-10';

test('редкости: 58/30/10/2, шансы в сумме 100', () => {
	assert.deepEqual(RARITY_ORDER.map((r) => RARITY[r].chance), [58, 30, 10, 2]);
	assert.deepEqual(PITY, { flame: 6, star: 25 });
	assert.equal(BUNDLE_PRICE, 150);
	assert.deepEqual(liveRarities(), RARITY_ORDER);
	const o = oddsFor(fresh());
	assert.deepEqual(o.odds, { soot: 58, candle: 30, flame: 10, star: 2 });
	assert.equal(o.flameIn, 6);
	assert.equal(o.starIn, 25);
	assert.equal(o.refund, false);
	for (const r of RARITY_ORDER) assert.ok(itemsOf(r).every((it) => it.rarity === r));
	assert.equal(SHOP_ITEMS.every((it) => RARITY[it.rarity]), true);
});

test('рулетка честная: частоты сходятся с показанными шансами (20 000 свёртков)', () => {
	const rnd = seeded('fair');
	const w = fresh();
	const n = 20000, got = { soot: 0, candle: 0, flame: 0, star: 0 };
	// The pity counter is kept at 0 so only the base odds are measured.
	for (let i = 0; i < n; i++) got[rollBundle(w, rnd).r]++;
	const o = oddsFor(w).odds;
	for (const r of RARITY_ORDER) assert.ok(Math.abs((got[r] / n) * 100 - o[r]) < 1.2, `${r}: ${(got[r] / n) * 100} vs ${o[r]}`);
});

test('без повторов: каждый свёрток приносит новую вещь, пока они есть; потом огарки назад', () => {
	const rnd = seeded('collect');
	const w = fresh();
	w.cases = 202 + 3;
	const seen = new Set();
	for (let i = 0; i < 202; i++) {
		const r = openBundle(w, day, rnd);
		assert.equal(r.ok, true);
		assert.ok(shopItem(r.content.id), `bundle ${i} brings an item`);
		const key = r.content.id + '/' + (r.content.facet ?? 'native');
		assert.equal(seen.has(key), false, 'never a repeat');
		seen.add(key);
	}
	assert.equal(w.own.length, SHOP_ITEMS.length);
	assert.deepEqual(freshRarities(w), []);
	assert.equal(oddsFor(w).refund, true);
	const og0 = w.og;
	const r = openBundle(w, day, rnd);
	assert.equal(r.content.og, RARITY[r.content.r].refund);
	assert.equal(w.og, og0 + r.content.og, 'refund goes to the wallet, outside the daily cap');
	assert.equal(w.jr.at(-1).og, r.content.og);
	assert.deepEqual(openBundle({ ...fresh(), cases: 0 }, day), { code: 'cases' });
	assert.equal(w.jr.length, 50);
	assert.equal(Object.keys(w.fac).length, 35);
});

test('гарантия Звезды: 25-й свёрток без Звезды приносит её; счётчик сбрасывается по полученной редкости', () => {
	const w = fresh();
	const never = () => 0; // always the commonest rarity and the first item
	let star = -1;
	for (let i = 0; i < 30; i++) {
		const c = rollBundle(w, never);
		receive(w, c, day);
		w.own = []; // a shelf that never runs out: only the counter is measured
		if (c.r === 'star') { star = i; break; }
	}
	assert.equal(star, PITY.star - 1, 'the 25th bundle');
	assert.equal(w.pity.s, 0);
	assert.equal(oddsFor(w).starIn, PITY.star);
	// The guarantee is shown as the remaining count and forced odds on the last one.
	const near = { ...fresh(), pity: { f: 0, s: 24 } };
	assert.deepEqual(oddsFor(near).odds, { soot: 0, candle: 0, flame: 0, star: 100 });
	assert.equal(oddsFor(near).starIn, 1);
	// In the circle the counter moves by what was TAKEN: a taken Звезда resets it, a taken Копоть adds one.
	const v = { ...fresh(), pity: { f: 0, s: 10 } };
	receive(v, { r: 'star', id: itemsOf('star')[0].id }, day, 'Вера');
	assert.equal(v.pity.s, 0);
	assert.equal(v.jr.at(-1).by, 'Вера');
	receive(v, { r: 'soot', id: itemsOf('soot')[0].id }, day);
	assert.equal(v.pity.s, 1);
	// All the stars collected: the counter freezes, the odds of Звезда go to Пламя.
	const all = { ...fresh(), own: itemsOf('star').map((i) => i.id), pity: { f: 0, s: 7 } };
	all.fac = Object.fromEntries(all.own.map(id => [id, 31]));
	assert.equal(oddsFor(all).starIn, null);
	assert.equal(oddsFor(all).odds.star, 0);
	assert.equal(oddsFor(all).odds.flame, 12);
	receive(all, { r: 'soot', id: itemsOf('soot')[0].id }, day);
	assert.equal(all.pity.s, 7, 'frozen, not grown');
});

test('покупка за огарки, полка, журнал, очистка чужих данных', () => {
	const w = { ...fresh(), og: 149 };
	assert.deepEqual(buyBundle(w), { code: 'funds', need: 1 });
	w.og = 300;
	assert.deepEqual(buyBundle(w), { ok: true });
	assert.deepEqual([w.og, w.cases], [150, 1]);
	assert.deepEqual(sanitizePity({ f: -3, s: 1e9 }), { f: 0, s: 24 });
	assert.deepEqual(sanitizePity('x'), { f: 0, s: 0 });
	const long = Array.from({ length: JOURNAL_KEEP + 10 }, (_, i) => ({ d: day, r: 'soot', id: 's_owl', by: 'А'.repeat(40 + i) }));
	const jr = sanitizeJournal([...long, { d: day, r: 'nope', id: 's_owl' }, { d: '2026', r: 'soot', id: 's_owl' }, { d: day, r: 'soot', id: 'zz' }]);
	assert.equal(jr.length, JOURNAL_KEEP - 3);
	assert.equal(jr[0].by.length, 20);
	const count = shelfCount(['s_owl']);
	assert.equal(count.candle.have + count.soot.have + count.star.have, 1);
	assert.deepEqual(count.flame, { have: 0, of: 6 });
	assert.deepEqual([1, 2, 5, 11, 22, 25].map(caseWord), ['свёрток', 'свёртка', 'свёртков', 'свёртков', 'свёртка', 'свёртков']);
});

const sizes = w => Object.values(rewardLists(w)).map(list => list.length);
const full = () => ({ ...fresh(), cases: 250, own: SHOP_ITEMS.map(i => i.id), fac: {} });
const rolled = (w, rarity, item) => {
	const stream = [rarity, item];
	return rollBundle(w, () => stream.shift());
};
test('К1–К7: интервалы, обе гарантии, последняя Сова и полный возврат', () => {
	assert.deepEqual(sizes(fresh()), [16, 10, 6, 3]);
	const w = full();
	assert.deepEqual(sizes(w), [64, 37, 24, 42]);
	for (const [k, x] of [0, .58, .88, .98].entries()) {
		const r = RARITY_ORDER[k], list = rewardLists(w)[r];
		for (let i = 0; i < list.length; i++) {
			const c = rolled(w, x, (i + .5) / list.length);
			assert.deepEqual(c, list[i]);
			assert.equal(c.r, c.facet === 'dawn' ? 'star' : shopItem(c.id).rarity);
		}
	}
	w.pity = { f: 5, s: 23 };
	assert.deepEqual(Object.values(oddsFor(w).weight), [0, 0, 10, 2]);
	assert.equal(rolled(w, 10/12, 0).r, 'star');
	w.pity.s++;
	assert.equal(rolled(w, 0, 0).r, 'star');
	w.pity = emptyPity();
	for (const c of rewardLists(w).candle) receive(w, c, day);
	w.pity = emptyPity();
	assert.deepEqual(Object.values(oddsFor(w).weight), [88, 0, 10, 2]);
	for (const c of rewardLists(w).flame) receive(w, c, day);
	w.pity = { f: 5, s: 0 };
	assert.equal(oddsFor(w).flameIn, null);
	assert.equal(rolled(w, 0, 0).r, 'soot');
	for (const c of rewardLists(w).soot) receive(w, c, day);
	for (const c of rewardLists(w).star) {
		if (!(c.id === 's_owl' && c.facet === 'dawn' || c.id === 's_raven' && c.facet === 'lunar')) receive(w, c, day);
	}
	assert.deepEqual(sizes(w), [0, 0, 0, 2]);
	const pair = [.49999, .5].map(x => rolled(w, .1, x));
	assert.deepEqual(pair.map(c => c.id).sort(), ['s_owl', 's_raven']);
	receive(w, pair.find(c => c.id === 's_raven'), day);
	assert.equal(oddsFor(w).odds.star, 100);
	const owl = { id: 's_owl', facet: 'dawn', r: 'star' };
	assert.deepEqual(openBundle(w, day, () => 0).content, owl);
	assert.deepEqual(w.jr.at(-1), { ...owl, d: day });
	assert.deepEqual(w.pity, emptyPity());
	w.ogDay = { day, n: 60 };
	for (const x of [0,.58,.88,.98]) openBundle(w, day, () => x);
	assert.equal(w.og, 255);
	assert.equal(w.ogDay.n, 60);
	for (const facet of ['native', 'dawn2', null, 'ashen', 'blued', 'bad']) assert.deepEqual(sanitizeJournal([{ ...owl, d: day, facet }]), []);
});

test('К13: из 23 старых вещей до 202, Звезда возвращается после последней базы Свечи', () => {
	const w = full();
	w.own = w.own.filter(id => !id.startsWith('w_') && !['s_clip','s_inkwell','s_hourglass','s_horseshoe','p_table','p_board'].includes(id));
	assert.deepEqual(sizes(w), [4,2,6,11]);
	for (const c of rewardLists(w).star) receive(w, c, day);
	receive(w, rewardLists(w).candle[0], day);
	assert.deepEqual(sizes(w), [4,1,6,0]);
	receive(w, rewardLists(w).candle[0], day);
	assert.deepEqual(sizes(w), [4,37,6,10]);
	for (let i = 13; i < 179; i++) assert.ok(openBundle(w, day, () => .5).content.id);
	assert.ok(oddsFor(w).refund);
});
