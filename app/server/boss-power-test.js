// #199/#206 «Мера силы»: regular bosses follow the team's damage on the previous boss, the Lord keeps his curve,
// CROWD presses only the ordinary horde. node server/boss-power-test.js
import assert from 'node:assert/strict';
import { Room } from './game.js';
import {
	ENEMIES, BOSS_POWER, bossPowerHp, bossHpScale, modeHpMul, enemyHpScale, CROWD, crowdMul, finaleHpMul,
} from '../public/shared/content.js';

const near = (a, b, eps = 1e-6) => Math.abs(a - b) <= eps * Math.max(1, Math.abs(b));
function room(n, mode = 'night', t = 400) {
	const r = new Room('PWR', () => {});
	r.setMode(mode);
	for (let i = 0; i < n; i++) r.addPlayer(i + 1, 'P' + (i + 1), ['knight', 'witch', 'ranger', 'smith'][i % 4]);
	r.start();
	r.enemies.length = 0;
	r.time = t;
	r.events.next = Infinity;
	return r;
}
const alive = (r) => [...r.heroes.values()].filter((h) => h.st === 0);
const soloHp = (r, type, slot) => ENEMIES[type].hp * bossHpScale(r.nt, 1, slot) * modeHpMul(r.mode, 1);

// --- 1. the formula: first boss, clamps, monotony, the Lord's slot is not covered ---
{
	const P = BOSS_POWER;
	assert.equal(bossPowerHp(0, 1000, 2475, null, 1), 1000, 'solo first boss = the solo curve');
	assert.ok(near(bossPowerHp(0, 1000, 2475, null, 4), 1000 * 4 ** P.firstPow), 'group first boss');
	assert.equal(bossPowerHp(P.sec.length, 1000, 2475, { dealt: 1e9, near: 1 }, 1), null, 'the Lord slot is not sized here');
	assert.equal(bossPowerHp(-1, 1000, 2475, null, 1), null, 'no slot — the curve');
	const at = (dealt, n = 1) => bossPowerHp(2, 1000, 2475, { dealt, near: 40 }, n);
	assert.ok(near(at(0), P.floor * 1000), 'no damage shown — the floor');
	assert.ok(near(at(1e9), P.cap * 1000), 'huge damage — the cap');
	assert.ok(near(at(1e9, 3), P.cap * 1000 * 2), 'the cap grows as (n + 1) / 2');
	const mid = 40 * 1000 / P.sec[2]; // dealt that lands inside the corridor for a solo boss
	assert.ok(near(at(mid), 1000), 'inside the corridor: rate × sec');
	assert.ok(at(mid * 1.2) > at(mid) && at(mid) > at(mid * 0.8), 'a faster kill makes the next boss tougher');
	assert.ok(near(bossPowerHp(2, 1000, 2475, { dealt: mid, near: 2 }, 1), bossPowerHp(2, 1000, 2475, { dealt: mid, near: P.minNear }, 1)),
		'a few seconds near the boss count as minNear');
	console.log('formula: OK');
}

// --- 2. in a run: the first boss, the next one from the damage on it, its kill keeps the measure ---
for (const n of [1, 3]) {
	const r = room(n);
	const b0 = r.spawnBoss('ram', alive(r), 0);
	assert.ok(b0.powerSized, 'a regular boss is power-sized');
	assert.ok(near(b0.maxHp, soloHp(r, 'ram', 0) * n ** BOSS_POWER.firstPow), `n=${n}: first boss from the solo curve`);
	const h = alive(r)[0];
	b0.x = h.x + 50;
	b0.y = h.y;
	for (let i = 0; i < 30 * 20; i++) { r.time += 1 / 30; r.trackBossNear(1 / 30, alive(r)); }
	assert.ok(near(r.bossTrack.near, 20, 1e-3), 'seconds near the boss');
	r.hurtEnemy(b0, b0.hp + 1, h);
	assert.ok(b0.hp <= 0);
	const dealt = r.bossTrack.dealt;
	assert.ok(near(dealt, b0.maxHp), 'damage on the boss is capped by its hp');
	r.time = 600;
	const b1 = r.spawnBoss('gunner', alive(r), 1);
	const want = bossPowerHp(1, soloHp(r, 'gunner', 1), ENEMIES.gunner.hp, { dealt, near: 20 }, n);
	assert.ok(near(b1.maxHp, want), `n=${n}: next boss from the damage per second near the last one`);
	assert.equal(r.bossTrack.group, b1.group, 'the new boss is tracked');
}
console.log('run: OK');

// --- 3. the Lord, the horde mode and slot-less bosses keep the curve ---
{
	const r = room(2);
	const b = r.spawnBoss('ram', alive(r));
	assert.ok(!b.powerSized && near(b.maxHp, ENEMIES.ram.hp * bossHpScale(r.nt, 2) * r.modeHp), 'no slot — the curve');
	let lords = 0;
	for (const mode of ['night', 'lunch']) for (const n of [1, 2, 4]) {
		const f = room(n, mode, 0);
		f.time = f.bossAt.at(-1) + 0.01;
		f.spawn(1 / 30, alive(f));
		const lord = f.enemies.find((e) => e.finLord);
		if (!lord) continue; // a mode without the finale duel
		const want = ENEMIES.boss.hp * bossHpScale(f.nt, n, 4) * modeHpMul(mode, n) * finaleHpMul(mode, n);
		assert.ok(near(lord.maxHp, want), `${mode} ×${n}: the Lord's hp is untouched`);
		assert.ok(!lord.powerSized);
		lords++;
	}
	assert.equal(lords, 6, 'the Lord came in every case');
	console.log('lord: OK');
}

// --- 4. CROWD: ordinary enemies only; a leaving hero rescales it ---
{
	const saved = structuredClone(CROWD);
	CROWD.night.hp = [1, 1.5, 2, 2.5];
	CROWD.night.dmg = [1, 1.2, 1.4, 1.6];
	try {
		const r = room(3);
		const skel = r.spawnEnemy('skel', alive(r), enemyHpScale(r.nt, 3));
		const plain = ENEMIES.skel.hp * enemyHpScale(r.nt, 3) * r.modeHp;
		assert.ok(near(skel.maxHp, plain * 2), 'the horde gets CROWD hp');
		const boss = r.spawnBoss('ram', alive(r), 2);
		assert.ok(near(boss.dmgMul * 1.4, skel.dmgMul), 'a boss does not carry CROWD damage');
		const [hp, dmg, bhp] = [skel.maxHp, skel.dmg, boss.maxHp];
		r.removePlayer(3);
		const k = (enemyHpScale(r.nt, 2) / enemyHpScale(r.nt, 3)) * (modeHpMul('night', 2) / modeHpMul('night', 3));
		assert.ok(near(skel.maxHp / hp, k * 1.5 / 2), 'CROWD hp follows the group size');
		assert.ok(skel.dmg / dmg < 1 && near(r.crowdDmg, crowdMul('night', 'dmg', 2)), 'CROWD damage follows the group size');
		assert.ok(near(boss.maxHp / bhp, 3 / 4), 'a power-sized boss keeps its (n + 1) / 2 share');
		const solo = room(1, 'lunch');
		assert.equal(solo.crowdHp, crowdMul('lunch', 'hp', 1));
	} finally {
		Object.assign(CROWD, saved);
	}
	console.log('crowd: OK');
}

// #866. Урон отряда уже учитывает всех, кто попал. У первого босса и Владыки свои кривые.
{
	const measure = { dealt: 4800, near: 30 };
	const forge = n => bossPowerHp(1, 2000, BOSS_POWER.ref, measure, n, true);
	for (let n = 1; n <= 8; n++) {
		// Для этого замера прогноз внутри границ у всех восьми составов.
		assert.ok(near(forge(n), 23200 * (1 + Math.max(0, n - 4) * 0.08)));
	}
	assert.equal(bossPowerHp(1, 2000, BOSS_POWER.ref, { dealt: 1, near: 60 }, 4, true), 9600);
	assert.ok(bossPowerHp(2, 2000, BOSS_POWER.ref, { dealt: 1, near: 60 }, 4, true) < 8000);
	assert.equal(bossPowerHp(0, 1000, 2475, measure, 8, true), bossPowerHp(0, 1000, 2475, measure, 8));
	assert.equal(bossPowerHp(4, 1000, 2475, measure, 8, true), null);

	// Проверяем поправки на рывок и деление между границами коридора.
	const hpFor = boss => bossPowerHp(2, 8000, boss, measure, 1, true);
	for (const type of ['ram', 'twin']) {
		const boss = ENEMIES[type];
		const single = hpFor(boss.hp);
		const part = type === 'ram' ? boss.rest / (boss.rest + boss.dashTime) : 1 / (1 - boss.splitAt + boss.halfHp);
		assert.ok(near(hpFor(boss), single * part), type);
	}

	// Свободный прицел и две половины дают слишком разные замеры для следующей одиночной цели.
	const bounded = (slot, dealt) => bossPowerHp(slot, 2000, BOSS_POWER.ref, { dealt, near: 40 }, 4, true, 1, 20000);
	assert.ok(near(bounded(1, 0), 22000), 'нижняя граница после боя без фокуса');
	assert.equal(bounded(3, 0), 10000, 'нижняя граница после боя с фокусом');
	assert.equal(bounded(2, 1e8), 48000, 'верхняя граница после боя с фокусом');
	assert.equal(bounded(3, 20000), 23000, 'внутри коридора остаётся измеренный темп');

	// Верхняя граница прогноза известна: поправка дуэта применяется к готовому здоровью.
	for (const type of ['ram', 'gunner', 'brood', 'twin']) {
		const boss = ENEMIES[type];
		const weight = Math.sqrt(boss.hp / BOSS_POWER.ref);
		for (const mode of ['lunch', 'night']) for (let n = 1; n <= 8; n++) {
			for (const slot of [1, 2, 3]) {
				const hp = bossPowerHp(slot, 8000, boss, { dealt: 1e9, near: 40 }, n, true, 1, 20000, mode);
				const cap = slot === 1 ? 12 * (8000 * (n + 1) / 2 / weight) : 2.4 * (20000 / weight);
				let expected = cap * (1 + Math.max(0, n - 4) * 0.08);
				if (mode === 'lunch' && n === 2 && slot === 3) {
					if (type === 'ram') expected *= 0.67;
					if (type === 'gunner') expected *= 1.35;
				}
				assert.equal(hp, expected, `${type}, ${mode}, игроков ${n}, слот ${slot}`);
			}
		}
	}

	const party = new Room('PACK', () => {}, { smithy: true, forgeItems: true, forgeLevels: true });
	party.setMode('night');
	for (let pid = 1; pid <= 8; pid++) party.addPlayer(pid, 'P' + pid, 'smith');
	party.start();
	party.time = party.bossAt[0];
	party.spawnBoss('brood', alive(party), 0);
	party.time = party.bossAt[1];
	const second = party.spawnBoss('ram', alive(party), 1);
	const groupCurve = ENEMIES.ram.hp * bossHpScale(party.nt, 8, 1) * modeHpMul('night', 8);
	assert.ok(near(second.maxHp, 1.32 * 1.1 * groupCurve / Math.sqrt(ENEMIES.ram.hp / BOSS_POWER.ref)),
		'при слабом первом замере комната применяет кривую восьмерых');

	const r = new Room('LIFE', () => {}, { smithy: true, forgeItems: true, forgeLevels: true });
	r.setMode('lunch');
	r.addPlayer(1, 'P1', 'smith');
	r.start();
	const h = alive(r)[0];
	assert.deepEqual(r.bossAt, [120, 240, 360, 465, 540]);
	r.time = 120;
	const first = r.spawnBoss('twin', [h], 0);
	r.time += 60;
	assert.equal(first.focusTarget, false);
	assert.equal(r.hurtEnemy(first, 10, h), 10);

	const twin = r.spawnBoss('twin', [h], 1);
	twin.immuneT = r.time + 1;
	assert.equal(r.hurtEnemy(twin, 100, h), 0);
	assert.equal(twin.focusTarget, true);
	assert.equal(r.bossTrack.dealt, 0);
	r.time += 60;
	assert.equal(r.hurtEnemy(twin, 10, h), 10, 'ожидание перед первым ударом не даёт бонуса');
	assert.equal(r.hurtEnemy(twin, 10, h), 10);
	assert.equal(r.hurtEnemy(twin, 10, h), 10);
	assert.equal(r.hurtEnemy(twin, 20, null), 20);
	assert.equal(r.bossTrack.dealt, 30, 'урон окружения не измеряет силу оружия');
	r.time += 35;
	r.splitTwin(twin);
	const halves = r.bosses.filter(e => e.group === twin.id);
	assert.equal(halves.length, 2);
	for (const half of halves) {
		assert.equal(half.focusTarget, true);
		assert.equal(r.hurtEnemy(half, 10, h), 10);
	}
	assert.equal(r.bossTrack.dealt, 50);
	for (const half of halves) { half.x = h.x; half.y = h.y; }
	r.trackBossNear(1, [h]);
	r.trackBossNear(1, [h]);
	assert.equal(r.bossTrack.near, 2, 'две цели доступны в одну секунду');
	r.hurtEnemy(halves[0], halves[0].hp + 1, h);
	assert.equal(r.bossTrack.gearPower, undefined);
	r.time++;
	r.trackBossNear(1, [h]);
	assert.equal(r.bossTrack.near, 3);
	r.hurtEnemy(halves[1], halves[1].hp + 1, h);
	const tracked = r.bossTrack;
	assert.ok(tracked.gearPower > 0, 'сборка запомнена до награды за последнюю половину');
	h.level++;
	h.smithyChoice = { id: 'edge', options: ['edge'] };
	r.handle(h.pid, { t: 'smithy', id: 'edge', i: 0 });
	assert.ok(h.arsenal.edge);
	const growth = r.forgeWeaponPower() / tracked.gearPower;
	assert.ok(growth > 1);
	// Замер внутри коридора, чтобы границы здоровья не скрыли поправку от карты.
	tracked.near = tracked.dealt / 150;
	const expected = g => bossPowerHp(2, soloHp(r, 'ram', 2), ENEMIES.ram, tracked, 1, true, g);
	const ram = r.spawnBoss('ram', [h], 2);
	assert.ok(near(ram.maxHp, expected(growth)) && ram.maxHp > expected(1));
	console.log('forge: OK');
}
