import assert from 'node:assert/strict';
import { Room } from './game.js';
import { arsenalPackHp } from './arsenal-combat.js';
import { ENEMIES, MAX_ENEMIES, enemyHpScale, spawnRateScale } from '../public/shared/content.js';

// Classic rules and the forge of levels, whose pack multiplier also depends on the party size.
const RULES = { classic: {}, forge: { smithy: true, forgeItems: true, forgeLevels: true } };

function setup(n, mode, rules) {
	const room = new Room('WAVE', () => {}, RULES[rules]);
	room.setMode(mode);
	for (let i = 1; i <= n; i++) room.addPlayer(i, 'P' + i, 'knight');
	room.start();
	assert.equal(room.forgeLevels, rules === 'forge');
	room.bossAt = [];
	room.spawnSpecials = room.updateOutposts = () => {};
	return room;
}

// Integrate the actual rates and both spawn branches, independently of RNG and the cap.
function pressure(r, nt) {
	r.time = nt / r.tscale;
	const active = [...r.heroes.values()];
	r.spawnAcc = 0;
	r.spawn(0.01, active);
	const rate = r.spawnAcc * 100;
	const { wave, next, share, hpNt, nextNt } = r.wavePressure();
	const mean = (w) => Object.entries(w.types).reduce((s, [id, weight]) => s + ENEMIES[id].hp * weight, 0)
		/ Object.values(w.types).reduce((a, b) => a + b);
	const scale = r.modeHp * r.crowdHp * (r.forgeLevels ? arsenalPackHp(nt, active.length) : 1);
	const hp = t => enemyHpScale(t, active.length) * r.entryFactor(t);
	const old = r.currentWave();
	const legacy = old.rate * spawnRateScale(active.length) * mean(old) * enemyHpScale(nt, active.length) * scale;
	return { rate, legacy, load: rate * scale * (mean(wave) * hp(hpNt) * (1 - share) + (next ? mean(next) * hp(nextNt) * share : 0)) };
}

for (const rules in RULES) for (const mode of ['night', 'lunch']) {
	for (let n = 1; n <= 8; n++) {
		const r = setup(n, mode, rules);
		let total = 0, original = 0, last;
		for (let i = 0; i < 300; i++) {
			const nt = 405 + (i + 0.5) / 10;
			const { load, legacy } = pressure(r, nt);
			if (last) assert.ok(Math.abs(load / last - 1) < 0.01);
			last = load;
			total += load;
			original += legacy;
		}
		assert.ok(Math.abs(total / original - 1) < 0.002, mode + ' ' + n);
		for (const nt of [404, 435, 450, 480]) {
			const { load, legacy } = pressure(r, nt);
			assert.ok(Math.abs(load - legacy) < 1e-6);
		}
	}

	const r = setup(4, mode, rules);
	const loads = [];
	for (let i = 0; i <= 45; i++) {
		const nt = 405 + i * r.tscale;
		if (r.heroes.size === 4 && nt >= 420.9) {
			r.time = 420.9 / r.tscale;
			assert.equal(r.beginLateJoin(5, 'P5', 'alchemist'), null);
			assert.equal(r.heroes.size, 5);
		}
		const { load, legacy } = pressure(r, nt);
		if (nt >= 420.9 + 20 * r.tscale) assert.ok(Math.abs(load - legacy) < 1e-6);
		if (i) assert.ok(Math.abs(load / loads.at(-1) - 1) < 0.12, mode + ' at ' + nt);
		loads.push(load);
	}
	console.log(rules, mode, '4→5 peak increase per second', Math.max(...loads.slice(1).map((x, i) => x / loads[i] - 1)));
	const capped = setup(5, mode, rules);
	capped.time = 420 / capped.tscale;
	const hs = [...capped.heroes.values()];
	for (let i = 0; i < MAX_ENEMIES; i++) capped.spawnEnemy('skel', hs, 1);
	capped.spawn(2, hs);
	assert.equal(capped.spawnAcc, 0);
	assert.equal(capped.enemies.length, MAX_ENEMIES);
	capped.enemies.length = 0;
	capped.spawn(0.01, hs);
	assert.equal(capped.enemies.length, 0);
}

// Exercise real spawns on both sides of the minute, with each stream present.
// A solo player gaining a teammate must see the same fresh HP at admission.
for (const rules in RULES) for (const mode of ['night', 'lunch']) {
	const room = setup(1, mode, rules);
	room.time = 419.9 / room.tscale;
	assert.equal(room.beginLateJoin(2, 'P2', 'witch'), null);
	const solo = setup(1, mode, rules);
	const pack = rules === 'forge' ? arsenalPackHp(room.nt, 1) : 1;
	const originalRandom = Math.random;
	try {
		for (const [roll, nt] of [[0.1, 420], [0.9, 419.9]]) {
			Math.random = () => roll;
			room.spawnAcc = 1;
			room.spawn(0.001, [...room.heroes.values()]);
			const e = room.enemies.at(-1);
			const expected = e.def.hp * enemyHpScale(nt, 1) * solo.modeHp * solo.crowdHp * pack;
			assert.ok(Math.abs(e.maxHp - expected) < 1e-6, 'each stream uses its own HP curve');
		}
	} finally {
		Math.random = originalRandom;
	}
	const max = room.enemies.map(e => e.maxHp);
	room.time += 21;
	room.spawn(0.001, [...room.heroes.values()]);
	room.removePlayer(2);
	max.forEach((value, i) => assert.ok(Math.abs(room.enemies[i].maxHp - value) < 1e-6));
}
