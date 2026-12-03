import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Room } from './game.js';
import { HORDE_COMBAT, HORDE_PACKS } from '../public/shared/horde-content.js';
import { supportStats } from './support.js';

const DT = 1 / 30;
const close = (actual, expected, message) => assert.ok(Math.abs(actual - expected) < 1e-9, `${message}: ${actual} !== ${expected}`);

// A seeded source makes every run identical and counts draws, so the observer can be shown not to consume RNG.
function seeded(seed = 7) {
	let s = seed >>> 0, draws = 0;
	return { next: () => { draws++; s = (s * 1664525 + 1013904223) >>> 0; return s / 2 ** 32; }, get draws() { return draws; } };
}

function withRng(rng, fn) {
	const original = Math.random;
	Math.random = rng.next;
	try { return fn(); } finally { Math.random = original; }
}

// A legally purchased Brute carries a ready director Frost; only positions are arranged.
function encounter(rng, heroCount = 1) {
	return withRng(rng, () => {
		const room = new Room('FROST', () => {});
		room.addPlayer(1, 'Director', 'ranger'); room.setRuleset('horde');
		for (let i = 0; i < heroCount; i++) room.addPlayer(i + 2, `Hero${i}`, 'ranger');
		assert.equal(room.start(), true);
		room.horde.build = { packs: { brutes: 1 }, weapons: { frost: 1 }, artifacts: {} };
		const before = new Set(room.enemies.map((e) => e.id));
		room.horde.resource = room.horde.resourceCap;
		room.handle(1, { t: 'horde', roundId: room.horde.roundId, seq: room.horde.lastSeq + 1, action: 'spawn', pack: 'brutes', x: -1000, y: 0 });
		assert.equal(room.horde.pending.length, 1, 'fixture must create a real paid order');
		room.time += 2;
		room.horde.tick(0, [...room.heroes.values()].filter((h) => h.st === 0));
		const cohort = room.enemies.filter((e) => !before.has(e.id) && e.hordeSource === 'manual');
		assert.ok(cohort.length >= HORDE_PACKS.brutes.units.length);
		room.enemies = cohort;
		cohort.forEach((e, i) => { e.x = -1000; e.y = i * 2; });
		const heroes = [...room.heroes.values()];
		heroes.forEach((h, i) => { h.x = 100 + i * 80; h.y = 0; });
		const carrier = cohort[0]; carrier.x = 0; carrier.y = 0;
		return { room, combat: room.horde.combat, carrier, cohort, heroes, hero: heroes[0], rng };
	});
}

// One server interval: the shared control budget is reset before combat, as Room.step does in moveEnemies.
function frame(f, blockBudget = false) {
	withRng(f.rng, () => {
		f.room.time += DT;
		f.room.tickNo++;
		f.room.controlCredited.clear();
		if (blockBudget) f.room.controlCredited.add(f.carrier);
		f.combat.tick(DT);
	});
}

function battleState(f) {
	return JSON.stringify({
		time: f.room.time, tickNo: f.room.tickNo, draws: f.rng.draws,
		enemies: f.room.enemies.map((e) => [e.id, e.x, e.y, e.hp, e.frozenT, e.thawT, e.dead]),
		heroes: f.heroes.map((h) => [h.pid, h.x, h.y, h.hp, h.iframes, f.combat.heroSpeedMul(h)]),
		shots: f.combat.shots.map((s) => [s.x, s.y, s.vx, s.vy]),
		cooldowns: [...f.combat.cooldowns], procs: f.combat.procs, procTick: f.combat.procTick,
		events: f.combat.events.map((e) => e.at),
	});
}

test('without freeze the ready Frost fires: hero loses 5 HP and is slowed 18%, no control is credited', () => {
	const f = encounter(seeded());
	const hp = f.hero.hp;
	frame(f);
	assert.equal(f.combat.shots.length, 1, 'ready Frost fires exactly one projectile');
	withRng(f.rng, () => f.combat.tickProjectiles(0.5));
	assert.equal(hp - f.hero.hp, 5);
	close(f.combat.heroSpeedMul(f.hero), 0.82, 'Frost slow');
	assert.equal(f.hero.support.control, 0);
});

test('a ready Frost suppressed by a hero freeze is credited to the freeze owner every interval', () => {
	const f = encounter(seeded());
	const hp = f.hero.hp;
	assert.equal(f.room.freeze(f.carrier, 0.65, f.hero), true);
	frame(f);
	close(f.hero.support.control, DT, 'one interval of suppressed Frost');
	for (let i = 0; i < 2; i++) frame(f);
	close(f.hero.support.control, 3 * DT, 'credit accumulates while the shot stays suppressed');
	assert.equal(f.combat.shots.length, 0, 'freeze still suppresses the shot');
	assert.equal(f.hero.hp, hp);
	assert.equal(f.combat.heroSpeedMul(f.hero), 1);
	assert.equal(f.combat.cooldowns.get('frost') ?? 0, 0, 'army cooldown is not spent by the observer');
	assert.equal(f.room.snapshot().support.find((r) => r[0] === f.hero.pid)[4], 0.1, 'snapshot shows the control');
	assert.equal(supportStats(f.hero).control, 0.1);
});

test('after thaw the delayed Frost fires once with unchanged damage and slow, and control stops growing', () => {
	const f = encounter(seeded());
	const hp = f.hero.hp;
	f.room.freeze(f.carrier, 0.65, f.hero);
	while (f.carrier.frozenT > f.room.time + DT) frame(f);
	const credited = f.hero.support.control;
	assert.ok(credited > 0.6 - 1e-9 && credited <= 0.65 + 1e-9, `whole freeze credited: ${credited}`);
	frame(f);
	assert.equal(f.combat.shots.length, 1, 'shot is delayed, not cancelled');
	assert.equal(f.hero.support.control, credited);
	withRng(f.rng, () => f.combat.tickProjectiles(0.5));
	assert.equal(hp - f.hero.hp, 5);
	close(f.combat.heroSpeedMul(f.hero), 0.82, 'Frost slow');
});

test('no credit when Frost could not fire even without the freeze', () => {
	const cases = {
		cooldown: (f) => f.combat.cooldowns.set('frost', f.room.time + 5),
		range: (f) => { f.hero.x = 500; },
		procCap: (f) => { f.combat.procTick = f.room.tickNo; f.combat.procs = HORDE_COMBAT.maxProcsPerTick; },
		shotCap: (f) => { f.combat.shots = Array.from({ length: HORDE_COMBAT.maxHostile }, () => ({ x: 9999, y: 9999, vx: 0, vy: 0, life: 99, attack: { id: 'venom' } })); },
		otherCarrier: (f) => { const other = f.cohort[1]; other.x = 380; other.y = 0; },
		noWeapon: (f) => { f.room.horde.build.weapons = {}; f.cohort.forEach((e) => { e.hordeBuild = f.room.horde.build; }); },
	};
	for (const [name, setup] of Object.entries(cases)) {
		const f = encounter(seeded());
		f.room.freeze(f.carrier, 0.65, f.hero);
		setup(f);
		// cast() directly keeps the prepared tick-scoped budgets; the shot cap must not be drained by projectile travel.
		withRng(f.rng, () => { f.room.controlCredited.clear(); f.combat.cast('frost', f.combat.units(), DT); });
		assert.equal(f.hero.support.control, 0, `${name}: no suppressed shot, no credit`);
	}
});

test('shared budget: an enemy already credited this interval earns nothing more; nearest frozen carrier owner wins', () => {
	const f = encounter(seeded());
	f.room.freeze(f.carrier, 0.65, f.hero);
	frame(f, true);
	assert.equal(f.hero.support.control, 0, 'budget already used by another control branch');
	frame(f);
	close(f.hero.support.control, DT, 'next interval credits again');

	const g = encounter(seeded(), 2);
	const [near, far] = g.heroes;
	const other = g.cohort[1]; other.x = 50; other.y = 0;
	g.room.freeze(g.carrier, 0.65, near);
	g.room.freeze(other, 0.65, far);
	frame(g);
	close(near.support.control + far.support.control, DT, 'one suppressed shot credits exactly one owner');
	close(far.support.control, DT, 'carrier nearest to a target is the one whose shot was suppressed');
});

test('observer does not change battle state or RNG', () => {
	const credited = encounter(seeded(11)), blocked = encounter(seeded(11));
	for (const f of [credited, blocked]) f.room.freeze(f.carrier, 0.65, f.hero);
	for (let i = 0; i < 30; i++) { frame(credited); frame(blocked, true); }
	assert.ok(credited.hero.support.control > 0.6);
	assert.equal(blocked.hero.support.control, 0);
	assert.equal(battleState(credited), battleState(blocked));
});
