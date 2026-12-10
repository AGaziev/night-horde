// #156 «Хвост кометы» + #481: a gem left outside every magnet cools once and, lying still, reaches out to the nearest
// living hero: its reach grows past the hero's radius at GEM_COOL.speed (+ magnetSpeed × «Магнит») px/s.
// node server/gem-cool-test.js
import assert from 'node:assert/strict';
import { Room, legacySnapshot } from './game.js';
import { logText } from './runlog.js';
import { GEM_COOL, BASE_MAGNET, MAX_GEMS, gemTier } from '../public/shared/content.js';
import { PROTO } from '../public/js/snapshot-codec.js';

const DT = 1 / 30;
function room(n = 1, mode = 'night') {
	const r = new Room('COOL', () => {});
	r.setMode(mode);
	for (let i = 0; i < n; i++) r.addPlayer(i + 1, 'P' + (i + 1), ['knight', 'witch', 'ranger', 'smith'][i % 4]);
	r.start();
	r.enemies.length = 0;
	r.gems.length = 0;
	r.time = 200;
	return r;
}
const alive = (r) => [...r.heroes.values()].filter((h) => h.st === 0);
// Run updateGems only (no spawns, no sweeps) for `sec` seconds of room time.
function run(r, sec) {
	for (let t = 0; t < sec; t += DT) {
		r.time += DT;
		r.updateGems(DT, alive(r));
	}
}
// Seconds of updateGems until the gem with this id is gone (Infinity if it outlives `max`); it must never move.
function takenAfter(r, id, max) {
	const g = r.gems.find((x) => x.id === id);
	const x0 = g.x, y0 = g.y;
	for (let t = 0; t < max; t += DT) {
		r.time += DT;
		r.updateGems(DT, alive(r));
		if (!r.gems.includes(g)) return t + DT;
		assert.ok(g.x === x0 && g.y === y0, '#481: a gem never moves');
	}
	return Infinity;
}

assert.equal(PROTO, 44, '#156: cooled gems ride `g` as tier + 4');

// --- 1. a gem out of reach waits GEM_COOL.after s hot, then cools once; it never moves, its reach grows instead ---
{
	const r = room();
	const h = r.heroes.get(1);
	h.x = 0; h.y = 0;
	r.dropGem(600, 0, 4);
	const g = r.gems[0];
	run(r, GEM_COOL.after - 0.2);
	assert.equal(g.cool, false, 'still hot before GEM_COOL.after');
	assert.equal(g.x, 600, 'a hot gem lies still');
	run(r, 0.4);
	assert.equal(g.cool, true, 'cooled after GEM_COOL.after');
	assert.equal(g.xp, 4 * GEM_COOL.mul, 'cooling cuts the xp once');
	assert.equal(g.x, 600, 'a cooled gem lies still too');
	// The snapshot keeps the birth tier and adds 4.
	const s = r.snapshot?.() ?? null;
	if (s) {
		const i = s.g.indexOf(g.id);
		assert.equal(s.g[i + 3], gemTier(4, false) + 4, 'snapshot: tier + 4');
	}
	// It is taken when its reach covers the hero: (600 − radius) / speed after cooling — the old crawl's time.
	const lvl0 = h.level, xp0 = h.xp;
	const left = (600 - BASE_MAGNET * h.mods.magnetMul) / GEM_COOL.speed - 0.2;
	const t = takenAfter(r, g.id, 10);
	assert.ok(Math.abs(t - left) < 0.15, `taken ${t.toFixed(2)} s after, expected ≈${left.toFixed(2)}`);
	assert.equal(g.xp, 4 * GEM_COOL.mul, 'no second cut');
	assert.ok(h.level > lvl0 || h.xp > xp0, 'its xp is credited');
	assert.ok(Math.abs(r.xpCool - 4 * GEM_COOL.mul * r.xpMul) < 1e-6, 'counted as cooled');
	assert.equal(r.xpHot, 0);
}

// --- 2. gold keeps its value; «Магнит» makes the reach grow faster; beyond GEM_COOL.reach it is never taken ---
{
	const r = room();
	const h = r.heroes.get(1);
	h.x = 0; h.y = 0;
	r.dropGem(800, 0, 25, true);
	r.dropGem(0, GEM_COOL.reach + 200, 3);
	h.passives.set('magnet', 3);
	h.mods.magnetMul = 1; // the radius stays the base one: only the reach bonus is measured
	run(r, GEM_COOL.after + 0.1);
	const [gold, far] = r.gems;
	assert.equal(gold.cool, true);
	assert.equal(gold.xp, 25 * GEM_COOL.goldMul, 'gold keeps goldMul');
	const v = GEM_COOL.speed + GEM_COOL.magnetSpeed * 3;
	const left = (800 - BASE_MAGNET) / v - 0.1;
	const t = takenAfter(r, gold.id, 10);
	assert.ok(Math.abs(t - left) < 0.15, `«Магнит» 3: ${v} px/s, taken ${t.toFixed(2)} s after, expected ≈${left.toFixed(2)}`);
	assert.equal(far.cool, true, 'a far gem cools too');
	assert.equal(takenAfter(r, far.id, 20), Infinity, 'beyond reach it stays');
}

// --- 3. the reach goes to a living hero, never to a downed one ---
{
	const r = room(2);
	const a = r.heroes.get(1), b = r.heroes.get(2);
	a.x = 0; a.y = 0; b.x = 1000; b.y = 0;
	r.dropGem(900, 0, 3);
	b.st = 1; // down, 100 px away
	run(r, GEM_COOL.after + 2);
	assert.equal(r.gems.length, 1, 'the downed hero next to it does not take it');
	run(r, 8);
	assert.equal(r.gems.length, 0, 'the living one far away does');
	assert.ok(a.xp > 0 || a.level > 1);
}

// --- 4. no cooling or crawl from the finale prelude on and in «Орда»; the gems left stay for the fight with the Lord ---
{
	const r = room();
	r.heroes.get(1).x = 0;
	r.dropGem(600, 0, 3);
	r.fin = { cx: 0, cy: 0, r: 900, lord: null };
	run(r, GEM_COOL.after + 2);
	assert.equal(r.gems[0].cool, false, 'no cooling in the finale');
	assert.equal(r.gems[0].x, 600, 'it lies where it fell in the finale');
	r.fin = null;
	r.finaleLord(alive(r), 0);
	assert.equal(r.gems.length, 1, 'the gems stay on the arena');
	assert.equal(r.gems[0].x, 600, 'in place');
	assert.equal(r.gems[0].cool, false, 'still hot');
	assert.ok(!r.fx.some((f) => f[0] === 'gabsorb'), 'no gabsorb fx');
}
{
	const r = room();
	r.ruleset = 'horde';
	if (r.isHorde) {
		r.heroes.get(1).x = 0;
		r.dropGem(600, 0, 3);
		run(r, GEM_COOL.after + 2);
		assert.equal(r.gems[0].cool, false, 'no cooling in «Орда»');
	}
}

// --- 5. the cap merge keeps a cooled gem cooled; a gem inside a magnet never cools ---
{
	const r = room();
	const h = r.heroes.get(1);
	h.x = 0; h.y = 0;
	for (let i = 0; i < MAX_GEMS; i++) r.gems.push({ id: 10000 + i, x: 50000 + i, y: 50, xp: 1, gold: false, claim: null, born: 0, cool: false, base: 1 });
	r.gems[3].cool = true;
	r.gems[3].x = 90000; // the farthest one folds into the new gem
	r.dropGem(300, 0, 2);
	assert.equal(r.gems.at(-1).cool, true, 'a merged cooled gem stays cooled');
	assert.equal(r.gems.at(-1).xp, 3);
	r.gems.length = 0;
	r.dropGem(BASE_MAGNET - 10, 0, 2);
	run(r, 0.5);
	assert.equal(r.gems.length, 0, 'inside the magnet it is picked up hot');
	assert.equal(r.xpCool, 0);
}

// --- 6. the run log carries hot / cooled / left xp, the summary and the results card show it ---
{
	const r = room();
	const h = r.heroes.get(1);
	h.x = 0; h.y = 0;
	r.dropGem(10, 0, 4);
	r.dropGem(400, 0, 4);
	run(r, GEM_COOL.after + 6);
	r.dropGem(5000, 0, 2); // left on the field at the end
	r.finish(false);
	const log = r.lastLog;
	assert.ok(log.xp, 'log.xp');
	assert.equal(log.xp.hot, Math.round(4 * r.xpMul));
	assert.equal(log.xp.cool, Math.round(4 * GEM_COOL.mul * r.xpMul));
	assert.equal(log.xp.left, Math.round(2 * r.xpMul));
	assert.match(logText(log), /Опыт: горячим \d+ \(\d+%\), остывшим \d+ \(\d+%\), остался в ночи \d+ \(\d+%\)/);
	assert.deepEqual(r.overMsg.card.xp, [log.xp.hot, log.xp.cool, log.xp.left], "the results card");
}

// --- 7. a page of the older protocol gets a cooled gem as its plain tier; the original snapshot stays untouched ---
{
	const msg = { t: 's', g: [7, 1, 2, 5, 8, 3, 4, 3, 9, 5, 6, 0] };
	assert.deepEqual(legacySnapshot(msg).g, [7, 1, 2, 1, 8, 3, 4, 3, 9, 5, 6, 0]);
	assert.deepEqual(msg.g, [7, 1, 2, 5, 8, 3, 4, 3, 9, 5, 6, 0], 'not mutated');
	const plain = { t: 's', g: [1, 0, 0, 2] };
	assert.equal(legacySnapshot(plain), plain, 'nothing to change — the same object');
}

// --- 8. #481: no gem ever moves; one inside the radius is taken the same tick where it lies ---
{
	const r = room(2);
	const a = r.heroes.get(1), b = r.heroes.get(2);
	a.x = 0; a.y = 0; b.x = 3000; b.y = 0;
	r.dropGem(BASE_MAGNET * a.mods.magnetMul - 5, 0, 2);
	r.dropGem(BASE_MAGNET * a.mods.magnetMul + 5, 0, 2);
	const out = r.gems[1];
	run(r, DT);
	assert.deepEqual(r.gems, [out], 'inside the radius: taken at once; just outside: stays');
	assert.equal(out.x, BASE_MAGNET * a.mods.magnetMul + 5, 'and does not move');
	// «Зов углей»: every gem on the map is taken by the hero at once, wherever it lies.
	for (let i = 0; i < 5; i++) r.dropGem(500 + i * 400, 300, 3);
	const it = r.dropItem('magnet', a.x, a.y);
	r.updateItems(DT, alive(r));
	assert.ok(!r.items.includes(it));
	const xs = r.gems.map((g) => [g.x, g.y]);
	assert.equal(r.gems.length, 6);
	assert.deepEqual(r.gems.map((g) => [g.x, g.y]), xs, 'claimed gems stay where they are until taken');
	const xp0 = a.xp + a.level * 1e6;
	run(r, DT);
	assert.equal(r.gems.length, 0, '«Зов углей»: all taken on the next tick');
	assert.ok(a.xp + a.level * 1e6 > xp0);
	// A claim by a downed hero lapses: the gem stays and follows the usual rules.
	r.dropGem(1500, 0, 3);
	r.gems[0].claim = a;
	a.st = 1;
	run(r, DT);
	assert.equal(r.gems.length, 1, 'a downed claimant takes nothing');
	assert.equal(r.gems[0].claim, null);
}

console.log('gem-cool-test: ok');
