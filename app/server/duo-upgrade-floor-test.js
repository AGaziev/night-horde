import assert from 'node:assert/strict';
import { Room } from './game.js';
import { TICK_HZ, DUOS } from '../public/shared/content.js';

// #147 review: after a 4+5 / 5+4 fusion Засека II carries lineage ×1.33; its level-up card must not lose damage on a
// lone moving boss (the layout of pm/duo-fusion-bench.mjs), and the card names the lineage it spends.
const dt = 1 / TICK_HZ;
function seeded(seed) {
	let s = seed >>> 0;
	return () => {
		s = (s + 0x6d2b79f5) >>> 0;
		let t = s;
		t = Math.imul(t ^ (t >>> 15), t | 1);
		t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}

function fight(parts, upgrade, seed, secs = 40) {
	const orig = Math.random;
	Math.random = seeded(seed);
	try {
		const r = new Room('FLOOR', () => {});
		r.addPlayer(1, 'One', 'knight');
		r.start();
		r.spawn = () => {};
		r.nextEliteT = r.nextInvasionT = Infinity;
		r.peaks = [];
		r.bossAt = [];
		const h = r.heroes.get(1);
		h.hp = h.maxHp = 1e9;
		h.perk.readyAt = Infinity;
		h.weapons = new Map(parts.map(([id, lvl]) => [id, { lvl, t: 0.3 }]));
		// The fusion through the real card path.
		h.offer = r.makeChoices(h).filter((c) => c.kind === 'duo' && c.id === 'abatis');
		assert.equal(h.offer.length, 1, 'the Засека card is offered');
		assert.equal(h.offer[0].level, 2);
		r.onPick(1, { i: 0, e: h.offerEpoch });
		const w = h.weapons.get('abatis');
		assert.ok(w && w.lvl === 2, 'fused at II');
		let card = null;
		if (upgrade) {
			card = r.makeChoices(h).find((c) => c.kind === 'weapon' && c.id === 'abatis');
			assert.ok(card, 'the Засека level-up card is offered');
			h.offer = [card];
			r.onPick(1, { i: 0, e: h.offerEpoch });
			assert.equal(w.lvl, 3, 'upgraded to III');
		}
		h.offer = null;
		const boss = r.spawnEnemy('brute', [h], 1);
		Object.assign(boss, { x: 200, y: 0, hp: 1e9, maxHp: 1e9, speed: 60, dmg: 0, shotT: 1e9, boss: true, bk: null, r: 38 });
		const rnd = Math.random;
		let a = 0;
		const d0 = h.dmg;
		for (let i = 0; i < secs * TICK_HZ; i++) {
			a += 2 * dt;
			const nx = Math.cos(a) * 60, ny = Math.sin(a) * 60;
			h.fx = nx - h.x || 1; h.fy = ny - h.y;
			const l = Math.hypot(h.fx, h.fy); h.fx /= l; h.fy /= l;
			h.mvx = h.fx; h.mvy = h.fy; h.movedT = r.time;
			h.x = nx; h.y = ny;
			r.tick(dt);
			boss.dead = false; boss.hp = 1e9;
			if ((boss.x - h.x) ** 2 + (boss.y - h.y) ** 2 < (boss.r + 16) ** 2) {
				const b = rnd() * Math.PI * 2, d = 300 + rnd() * 40;
				boss.x = h.x + Math.cos(b) * d; boss.y = h.y + Math.sin(b) * d;
			}
			r.fx.length = 0;
		}
		return { dps: (h.dmg - d0) / secs, card };
	} finally {
		Math.random = orig;
	}
}

const mean = (xs) => xs.reduce((s, x) => s + x, 0) / xs.length;
for (const parts of [[['whip', 4], ['traps', 5]], [['whip', 5], ['traps', 4]]]) {
	const keep = [], up = [];
	let card;
	for (const seed of [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]) { // one target and trap placement are noisy: 12 seeds
		keep.push(fight(parts, false, seed).dps);
		const u = fight(parts, true, seed);
		up.push(u.dps);
		card = u.card;
	}
	assert.deepEqual(card.lineage, [1.333, 1], 'the level-up card names the lineage it spends');
	const k = mean(keep), u = mean(up);
	const label = parts.map(([id, l]) => id + l).join('+');
	assert.ok(u >= k * 1.05, `${label}: Засека III ${u.toFixed(1)} dps must beat II with lineage ${k.toFixed(1)} on a moving boss`);
	console.log(`${label}: II ${k.toFixed(1)} → III ${u.toFixed(1)} dps (${((u / k - 1) * 100).toFixed(0)}%)`);
}

// Equal parts: no lineage, no note on the card.
{
	const r = new Room('NOTE', () => {});
	r.addPlayer(1, 'One', 'knight');
	r.start();
	const h = r.heroes.get(1);
	h.weapons = new Map([['abatis', { lvl: 2, t: 0, parts: [{ id: 'whip', lvl: 4, t: 0 }, { id: 'traps', lvl: 4, t: 0 }] }]]);
	const card = r.makeChoices(h).find((c) => c.kind === 'weapon' && c.id === 'abatis');
	assert.ok(card && card.lineage === undefined);
}
assert.equal(DUOS.abatis.levels[2].traps, 2, 'III keeps its second trap');
// Second trap: on the target's side against a lone enemy, behind the hero when someone is there.
for (const behind of [false, true]) {
	const r = new Room('TRAPS', () => {});
	r.addPlayer(1, 'One', 'knight');
	r.start();
	r.enemies.length = 0;
	const h = r.heroes.get(1);
	h.x = h.y = 0;
	const add = (x) => { const e = r.spawnEnemy('brute', [h], 1); Object.assign(e, { x, y: 0, hp: 1e9, maxHp: 1e9, speed: 0 }); };
	add(100);
	if (behind) add(-100);
	r.rebuildGrid();
	r.traps.length = 0;
	assert.ok(r.abatisSwing(h, DUOS.abatis.levels[2]));
	const xs = r.traps.filter((t) => t.src.weapon === 'abatis').map((t) => Math.sign(t.x));
	assert.deepEqual(xs.sort(), behind ? [-1, 1] : [1, 1], behind ? 'one trap behind for the enemy there' : 'both traps on the lone target side');
}
console.log('duo upgrade floor: Засека II → III gains on a moving boss after a 4+5 / 5+4 fusion; the card names the lineage');
