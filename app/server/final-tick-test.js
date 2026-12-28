import { disableEvents } from './test-support/events.js';
// #665: 27,000 additions of 1/30 s stop 1.6e-10 short of 900 s. Every ruleset must still end on its own last tick:
// one more tick lets a hit after the deadline turn a win by time into a wipe.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Hub, Room } from './game.js';
import { TICK_HZ, HOSTILE_R, PLAYER_RADIUS } from '../public/shared/content.js';

const DT = 1 / TICK_HZ;
const FORGE = { smithy: true, forgeItems: true, forgeLevels: true };
const NIGHT = { mode: 'night', ticks: 27000, seconds: 900 };
const LUNCH = { mode: 'lunch', ticks: 18000, seconds: 600 };

const CASES = [
	{ name: 'Horde, one hero', ruleset: 'horde', size: 1, edge: true, ...NIGHT },
	{ name: 'Horde, two heroes', ruleset: 'horde', size: 2, ...NIGHT },
	{ name: 'Daily 15 min, solo', daily: true, size: 1, edge: true, ...NIGHT },
	{ name: 'Daily 15 min, duo', daily: true, size: 2, edge: true, ...NIGHT },
	{ name: 'Daily 10 min, solo', daily: true, size: 1, edge: true, ...LUNCH },
	{ name: 'Daily 10 min, duo', daily: true, size: 2, ...LUNCH },
	{ name: 'Forge off, 15 min, solo', flags: {}, size: 1, ...NIGHT },
	{ name: 'Forge off, 15 min, duo', flags: {}, size: 2, ...NIGHT },
	{ name: 'Forge off, 10 min, solo', flags: {}, size: 1, ...LUNCH },
	{ name: 'Forge on, 15 min, solo', forge: true, size: 1, ...NIGHT },
];

function start({ ruleset = 'pve', daily = false, flags = FORGE, forge = false, mode, size, seconds }) {
	const horde = ruleset === 'horde', people = size + (horde ? 1 : 0);
	const hub = new Hub(() => {}, flags);
	for (let pid = 1; pid <= people; pid++) hub.addPlayer(pid, 'P' + pid, 'final-tick-' + pid);
	hub.handle(1, { t: 'create', hero: 'ranger', ruleset }); // the default Knight would block the shot with his shield
	const r = hub.players.get(1).room;
	for (let pid = 2; pid <= people; pid++) hub.handle(pid, { t: 'join', code: r.code, hero: pid === 2 ? 'witch' : 'ranger' });
	if (!horde) hub.handle(1, { t: 'mode', mode });
	if (daily) hub.handle(1, { t: 'daily', enabled: true });
	hub.handle(1, { t: 'start' });
	assert.equal(r.state, 'play');
	assert.equal(r.runLength, seconds);
	assert.equal(r.heroes.size, size);
	assert.equal(!!r.daily, daily);
	assert.equal(!!r.smithyClock, forge, 'the case runs on the intended rules');

	// Only the clock and the real last boss matter: no waves, events, attacks of the heroes or level-up offers.
	r.grantOffer = () => {};
	r.updatePlayers = function (dt, alive) {
		for (const h of this.heroes.values()) h.weapons.clear();
		Room.prototype.updatePlayers.call(this, dt, alive);
	};
	r.nextEliteT = r.nextInvasionT = Infinity;
	r.bossIdx = r.bossAt.length - 1;
	disableEvents(r);
	r.moveEnemies = () => {};
	r.spawn = (dt, alive) => { if (r.fin && !r.fin.lord) Room.prototype.spawn.call(r, dt, alive); };
	if (r.horde) r.horde.ambient = () => {};
	for (const h of r.heroes.values()) h.iframes = seconds + 10;
	return r;
}

const lastBoss = (r) => (r.isHorde ? r.bosses.find((b) => b.hordeBoss) : r.fin?.lord);

// The tick before the last one: only the last boss, away from the heroes, who have 1 HP and `guard` seconds of protection.
function eve(c, guard) {
	const r = start(c);
	runTo(r, 1000);
	if (c.size === 1 && !r.isHorde) {
		const at = r.time;
		r.handle(1, { t: 'pause', v: true });
		for (let i = 0; i < 100; i++) r.tick(DT);
		assert.equal(r.tickNo, 1000, 'a paused tick is not an active one');
		assert.equal(r.time, at);
		r.handle(1, { t: 'pause', v: false });
	}
	runTo(r, c.ticks - 1);
	const boss = lastBoss(r), heroes = [...r.heroes.values()];
	assert.ok(boss?.hp > 0, 'the last boss is alive');
	r.enemies = r.enemies.filter((e) => e === boss);
	r.hostile = [];
	r.blasts = [];
	r.timers = [];
	r.updateFinale = () => {};
	const { cx = 0, cy = 0 } = r.fin ?? {}; // inside the ring of the finale, or its wall moves the heroes off the shot
	Object.assign(boss, { x: cx - 250, y: cy });
	heroes.forEach((h, i) => Object.assign(h, { x: cx + i * 120, y: cy, hostilePos: null, hp: 1, ward: 0, guard: 0, iframes: guard }));
	return { r, boss, heroes };
}

// A real shot of the mode's own shooter that touches the hero `ticks` ticks from now.
function shoot(r, boss, h, ticks) {
	if (r.isHorde) {
		const e = r.spawnEnemy('spitter', [h], 1, [h.x, h.y - 400]);
		r.fireHostile(e, h);
		r.enemies = r.enemies.filter((o) => o !== e);
	} else r.lordShot(boss, h.x, h.y - 400, Math.PI / 2, 300, 3, .3, 'boss:shot');
	const s = r.hostile.at(-1);
	s.y = h.y - (s.r ?? HOSTILE_R) - PLAYER_RADIUS - s.vy * ticks * DT;
}

function runTo(r, tickNo) {
	while (r.tickNo < tickNo && r.state === 'play') r.tick(DT);
	assert.equal(r.tickNo, tickNo);
	assert.equal(r.state, 'play');
}

for (const c of CASES) test(`${c.name}: tick ${c.ticks} is the last one, a shot after it changes nothing`, () => {
	const { r, boss, heroes } = eve(c, DT + .001);
	for (const h of heroes) shoot(r, boss, h, 1.5);
	r.tick(DT);
	r.tick(DT);
	assert.equal(r.state, 'over');
	assert.equal(r.overMsg.win, true, 'the heroes lived to the dawn');
	assert.equal(r.overMsg.grade, 1);
	assert.equal(r.tickNo, c.ticks, 'no tick after the deadline');
	assert.equal(r.time, c.seconds);
	assert.ok(heroes.every((h) => h.st === 0));
	assert.ok(boss.hp > 0);
	if (r.isHorde) assert.equal(r.resultReason, 'time');
});

for (const c of CASES.filter((o) => o.edge)) {
	test(`${c.name}: a shot inside the last tick still counts before the dawn`, () => {
		const { r, boss, heroes } = eve(c, 0);
		for (const h of heroes) shoot(r, boss, h, .5);
		r.tick(DT);
		assert.equal(r.state, 'over');
		assert.equal(r.tickNo, c.ticks);
		assert.equal(r.overMsg.win, false);
		if (r.isHorde) assert.equal(r.resultReason, 'wipe');
	});

	test(`${c.name}: the boss falling with the last heroes in the last tick is a win over him`, () => {
		const { r, boss, heroes } = eve(c, 0);
		for (const h of heroes) shoot(r, boss, h, .5);
		r.updateHostile = function (dt) {
			Room.prototype.updateHostile.call(this, dt);
			assert.ok(heroes.every((h) => h.st === 1), 'the whole group is down');
			this.killEnemy(boss, heroes[0]);
		};
		r.tick(DT);
		assert.equal(r.state, 'over');
		assert.equal(r.tickNo, c.ticks);
		assert.equal(r.overMsg.win, true);
		assert.equal(r.overMsg.grade, 2);
		if (r.isHorde) assert.equal(r.resultReason, 'boss');
	});
}
