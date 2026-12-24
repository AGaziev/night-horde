// #660 K2–K3: isolate late arrivals from the scheduled wave change.
import assert from 'node:assert/strict';
import { Room } from './game.js';
import { arsenalPackHp } from './arsenal-combat.js';
import { enemyHpScale, spawnRateScale } from '../public/shared/content.js';

const close = (x, y, label) => assert.ok(Math.abs(x - y) < 1e-7, `${label}: ${x} vs ${y}`);
const alive = room => [...room.heroes.values()].filter(h => h.st === 0);

// Classic rules and the forge of levels, whose pack multiplier also depends on the party size.
const RULES = { classic: {}, forge: { smithy: true, forgeItems: true, forgeLevels: true } };
const pack = (room, nt, n) => room.forgeLevels ? arsenalPackHp(nt, n) : 1;

function setup(mode, rules) {
	const room = new Room('LATE', () => {}, RULES[rules]);
	room.setMode(mode);
	for (const [i, id] of ['knight', 'witch', 'herald', 'stormcaller'].entries()) room.addPlayer(i + 1, 'P' + i, id);
	room.start();
	assert.equal(room.forgeLevels, rules === 'forge');
	room.bossAt = [];
	room.spawnSpecials = room.updateOutposts = () => {};
	room.time = 300 / room.tscale; // No other HP or wave step during the next 30 real seconds.
	for (const h of alive(room)) h.level = 5;
	const enemy = room.spawnEnemy('skel', alive(room), enemyHpScale(room.nt, 4));
	enemy.hp *= 0.4;
	const max = enemy.maxHp;
	return { room, enemy, max, born: room.nt };
}

function draft(room, pid) {
	assert.equal(room.beginLateJoin(pid, 'P' + pid, pid === 5 ? 'alchemist' : 'smith'), null);
	// The forge has no catch-up cards: the hero arrives at once.
	if (room.forgeLevels) {
		assert.ok(room.heroes.has(pid));
		return () => {};
	}
	assert.ok(room.lateDrafts.has(pid));
	return () => {
		for (let i = 0; i < 2 && room.lateDrafts.has(pid); i++) {
			room.onSkip(pid, { offerEpoch: room.lateDrafts.get(pid).offerEpoch });
		}
		assert.ok(room.heroes.has(pid));
	};
}

// Sample a real ordinary spawn, removing only the probe. Normalize out type and the clock's early HP multiplier.
function sample(room) {
	const count = room.enemies.length;
	room.spawnAcc = 1;
	room.spawn(0.01, alive(room));
	assert.equal(room.enemies.length, count + 1);
	const e = room.enemies.pop();
	const hp = e.maxHp / (e.def.hp * room.modeHp * room.crowdHp * enemyHpScale(room.nt, 4) * pack(room, room.nt, 4));
	const rate = room.spawnAcc / (0.01 * room.currentWave().rate);
	return { hp, rate };
}

function steady(room, { enemy, max, born }, players) {
	const { hp, rate } = sample(room);
	const expected = enemyHpScale(room.nt, players) / enemyHpScale(room.nt, 4);
	const grown = nt => expected * pack(room, nt, players) / pack(room, nt, 4);
	close(hp, grown(room.nt), 'fresh enemy');
	close(enemy.maxHp / max, grown(born), 'existing enemy');
	close(enemy.hp / enemy.maxHp, 0.4, 'wound');
	close(rate, spawnRateScale(players), 'spawn rate');
}

for (const rules in RULES) for (const mode of ['night', 'lunch']) {
	{
		const run = setup(mode, rules), { room, enemy, max } = run;
		const admit = draft(room, 5);
		if (!room.forgeLevels) {
			room.time += 3;
			steady(room, run, 4);
		}
		admit();
		close(enemy.maxHp, max, 'arrival must not instantly increase HP');
		steady(room, run, 4);
		let last = { hp: 1, rate: spawnRateScale(4) }, grownMax = max;
		for (let second = 1; second <= 20; second++) {
			room.time++;
			const now = sample(room);
			assert.ok(now.hp > last.hp && now.rate > last.rate, 'HP and frequency ramp throughout the window');
			assert.ok(enemy.maxHp > grownMax, 'existing enemies ramp too');
			grownMax = enemy.maxHp;
			// In the forge an existing enemy keeps the pack multiplier of its birth, so only the classic ratios coincide.
			if (!room.forgeLevels) close(enemy.maxHp / max, now.hp, 'existing and new enemies follow the same ramp');
			close(enemy.hp / enemy.maxHp, 0.4, 'rescaling preserves wounds');
			if (second === 8) {
				draft(room, 6)();
				close(enemy.maxHp, grownMax, 'second arrival must continue from current HP');
				const joined = sample(room);
				close(joined.hp, now.hp, 'second arrival keeps fresh HP continuous');
				close(joined.rate, now.rate, 'second arrival keeps spawn rate continuous');
			}
			last = now;
		}
		room.time += 8;
		steady(room, run, 6);
		room.removePlayer(6);
		steady(room, run, 5);
	}
	for (const leave of [true, false]) {
		const run = setup(mode, rules), { room, enemy, max } = run;
		draft(room, 5)();
		room.time += 9;
		const mid = sample(room);
		const full = () => enemyHpScale(room.nt, 5) / enemyHpScale(room.nt, 4) * pack(room, room.nt, 5) / pack(room, room.nt, 4);
		assert.ok(mid.hp > 1 && mid.hp < full());
		room.setOffline(5, true);
		room.setOffline(5, false);
		close(sample(room).hp, mid.hp, 'reconnect must not restart ramp');
		if (leave) {
			room.removePlayer(5);
			steady(room, run, 4);
		}
		room.time += 11;
		if (leave) steady(room, run, 4);
		else {
			// A reconnected hero is still down, so only check HP here.
			close(full(), sample(room).hp, 'original deadline');
			close(enemy.hp / enemy.maxHp, 0.4, 'reconnect preserves wounds');
		}
	}
	console.log(rules, mode, 'late arrivals, exit and reconnect: OK');
}

// A minute changes the relative HP curves for parties of 1–3. Existing
// enemies keep the curve they were born on, even after overlapping joins.
for (const rules in RULES) for (const mode of ['night', 'lunch']) {
	for (const n of [1, 2, 3, 4]) {
		const r = new Room('STEP', () => {}, RULES[rules]);
		r.setMode(mode);
		for (let i = 1; i <= n; i++) r.addPlayer(i, 'P' + i, 'knight');
		r.start();
		r.bossAt = [];
		r.spawnSpecials = r.updateOutposts = () => {};
		r.time = 419.9 / r.tscale;
		const e = r.spawnEnemy('skel', alive(r), enemyHpScale(r.nt, n));
		const max = e.maxHp;
		e.hp *= 0.4;
		for (let j = 1; j <= 2; j++) assert.equal(r.beginLateJoin(n + j, 'Late' + j, 'smith'), null);
		close(e.maxHp, max, 'two instant arrivals');
		r.time = 420.1 / r.tscale;
		r.spawn(0.01, alive(r));
		assert.ok(e.maxHp >= max, 'no HP drop on minute boundary');
		r.removePlayer(n + 1);
		r.removePlayer(n + 2);
		close(e.maxHp, max, 'no residual scale across minute boundary');
		close(e.hp / max, 0.4, 'no wound drift');
	}
	const { room } = setup(mode, rules);
	draft(room, 5)();
	room.setOffline(5, true);
	close(sample(room).rate, spawnRateScale(4), 'newly offline player only discounted once');
	room.time += 10;
	close(sample(room).rate, spawnRateScale(4), 'four active heroes while the arrival is down');
}

// «Орда 2.0» keeps its own pace: no blended wave and no ramp, even at the length of the night.
{
	const r = new Room('LIVE', () => {});
	r.setRuleset('living');
	for (const [i, id] of ['knight', 'witch'].entries()) r.addPlayer(i + 1, 'P' + i, id);
	r.start();
	r.time = 415 / r.tscale;
	assert.equal(r.wavePressure().share, 0);
	const had = r.heroes.size;
	r.heroes.set(3, { ...r.heroes.get(1), pid: 3 });
	r.rescaleGroup(had, had + 1, 3);
	assert.deepEqual([r.arrivals.length, r.entrySize], [0, null]);
	console.log('living rules untouched: OK');
}
