import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Room } from './game.js';
import { arsenalRow, tickArsenal } from './arsenal-combat.js';
import { TICK_HZ } from '../public/shared/content.js';
import { gearOf } from '../public/shared/arsenal.js';

const dt = 1 / TICK_HZ;
function arena(ids, size = 1) {
	const room = new Room('ORBS', () => {}, { smithy: true, forgeItems: true, forgeLevels: true });
	for (let i = 1; i <= size; i++) room.addPlayer(i, 'Гроза ' + i, 'stormcaller');
	assert(room.start());
	room.enemies.length = room.fx.length = 0;
	room.time = 10;
	const h = room.heroes.get(1);
	for (const hero of room.heroes.values()) {
		hero.x = hero.y = 0;
		hero.arsenal = gearOf(ids);
		hero.mods.critChance = 0;
	}
	function enemy(x, y = 0, boss = false) {
		const e = room.spawnEnemy('ghoul', [h], 1, [x, y]);
		e.hp = e.maxHp = 1e5;
		if (boss) e.boss = true;
		room.rebuildGrid();
		return e;
	}
	function cast(hero = h) {
		const w = hero.weapons.get('lightning');
		w.t = 0;
		room.updateWeapon(hero, 'lightning', w, dt);
	}
	function tick(n = 1) {
		for (let i = 0; i < n; i++) {
			room.time += dt;
			room.tickNo++;
			room.updateTimers();
			tickArsenal(room, dt);
		}
	}
	function take(q, hero = h) {
		for (let n = 0; n < 3; n++) {
			hero.x = q.x * (n + 1) / 4;
			hero.y = q.y * (n + 1) / 4;
			tick();
		}
	}
	const row = () => arsenalRow(h, room)[8];
	const strikes = () => room.fx.filter(e => e[0] === 'forgefx' && e[2] !== 3);
	return { room, h, enemy, tick, cast, take, row, strikes };
}

test('#685 Ordinary lightning, a return and a delayed blast survive. No orb without its card', () => {
	for (const ids of [[], ['arc'], ['orb']]) {
		const { h, enemy, tick, cast, row } = arena(['teeth', 'special', ...ids]);
		const targets = [80, 145, 210, 275].map(x => enemy(x));
		cast();
		assert.deepEqual(targets.map(e => e.hp < e.maxHp), [true, true, true, false]);
		tick(14);
		assert.equal(h.arsenalStats.teeth, 1);
		assert.equal(h.arsenalStats.special, 1);
		assert.equal(!!row(), ids.includes('orb'));
	}
});

test('#685 Same gear: take the stationary orb for a strong single hit or leave it for five', () => {
	for (const pickup of [true, false]) {
		const { h, enemy, tick, cast, row, take, strikes } = arena(['orb']);
		const boss = enemy(120, 0, true);
		cast();
		const q = h.arsenalState.evo.orb;
		const before = row();
		assert.equal(before[6], boss.id);
		const pack = Array.from({ length: 7 }, (_, j) => enemy(q.x - 60 - 24 * j, q.y));
		const hp = boss.hp;
		if (pickup) take(q);
		else {
			h.x = 35;
			tick(40);
			assert.deepEqual(row(), before);
			assert.equal(strikes().length, 0);
		}
		tick(54);
		assert.equal(row(), undefined);
		assert.equal(pack.filter(e => e.hp < e.maxHp).length, pickup ? 0 : 5);
		assert.equal(hp - boss.hp > 50, pickup);
		assert.equal(strikes().length, 1);
		assert.equal(strikes()[0][2], pickup ? 1 : 2);
		assert.equal(strikes()[0][4], pickup ? 1 : 5);
		assert.equal(h.arsenalStats.orb, 1);
	}
});

test('#685 Arc adds only bodies on the path, at most three. No double hit, ally damage or recursive contacts', () => {
	for (const arc of [false, true]) {
		const { h, room, enemy, tick, cast, take, strikes } = arena(['orb', 'blast', 'ice', ...(arc ? ['arc'] : [])], 2);
		const target = enemy(150, 0, true);
		cast();
		const q = h.arsenalState.evo.orb;
		const ally = room.heroes.get(2);
		take(q, ally);
		assert.equal(strikes().length, 0);
		const hp = ally.hp;
		const path = [.08, .16, .24, .32, .40].map(k => enemy(q.x * .75 * (1 - k) + k * 150, q.y * .75 * (1 - k)));
		const away = enemy(q.x - 80, q.y + 85);
		take(q);
		tick(240);
		assert.equal(strikes().length, 1);
		assert.equal(path.filter(e => e.hp < e.maxHp).length, arc ? 3 : 0);
		assert.equal(h.arsenalStats.arc || 0, arc ? 3 : 0);
		assert.equal(h.arsenalStats.blast, 1);
		assert.equal(h.verb.net.size, 1);
		assert(h.verb.net.has(target));
		assert.equal(away.hp, away.maxHp);
		assert.equal(ally.hp, hp);
		assert.equal(ally.arsenalStats?.orb, undefined);
		assert.equal(strikes()[0].length, arc ? 15 : 9);
	}
});

test('#685 Ally removes the forecast target. A stored charge waits for a vulnerable replacement and expires', () => {
	for (const wait of [30, 130]) {
		const { h, room, enemy, cast, tick, take, row, strikes } = arena(['orb'], 2);
		const target = enemy(120);
		cast();
		assert.equal(row()[6], target.id);
		room.hurtEnemy(target, 1e6, room.heroes.get(2), room.srcOf('lightning'));
		assert(target.dead);
		take(h.arsenalState.evo.orb);
		assert.equal(row()[0], 1);
		const boss = enemy(65, 50, true);
		boss.immuneT = room.time + wait * dt;
		tick(wait - 1);
		assert.equal(strikes().length, 0);
		tick(8);
		assert.equal(boss.hp < boss.maxHp, wait === 30);
		assert.equal(strikes().length, wait === 30 ? 1 : 0);
		assert.equal(row(), undefined);
	}
});

test('#685 Blocked route retries after a gap opens. No extra orb during shutter, flag, spring or cooldown', () => {
	const { h, enemy, cast, tick, row, take } = arena(['orb', 'spring', 'flag', 'shutter']);
	const block = enemy(5);
	enemy(195);
	cast();
	assert.equal(row(), undefined);
	block.dead = true;
	tick(8);
	assert(row());
	take(h.arsenalState.evo.orb);
	tick(22);
	h.x += 82;
	tick();
	for (let i = 0; i < 6; i++) cast();
	tick(23);
	assert(h.arsenalStats.flag && h.arsenalStats.shutter && h.arsenalStats.spring);
	assert.equal(row(), undefined);
	assert.equal(h.arsenalStats.orb, 1);
	tick(70);
	cast();
	assert(row());
});

test('#685 Fallen, offline, moved to finale or teleported: no stale shot on return', () => {
	for (const reset of ['down', 'offline', 'teleport', 'finale']) {
		const { room, h, enemy, cast, tick, row, strikes } = arena(['orb']);
		enemy(150);
		cast();
		assert(row());
		if (reset === 'down') h.st = 1;
		if (reset === 'offline') h.offline = true;
		if (reset === 'teleport') h.x += 150;
		if (reset === 'finale') room.fin = { cx: 0, cy: 0, r: 300 };
		tick();
		h.st = 0;
		h.offline = false;
		tick(180);
		assert.equal(row(), undefined);
		assert.equal(strikes().length, 0);
	}
});

test('#685 No orb state in the classic or living ruleset', () => {
	for (const living of [false, true]) {
		const r = new Room('BASE', () => {});
		if (living) r.setRuleset('living');
		r.addPlayer(1, 'Гроза', 'stormcaller');
		assert(r.start());
		const h = r.heroes.get(1);
		r.spawnEnemy('ghoul', [h], 1, [h.x + 128, h.y]);
		for (let i = 0; i < 90; i++) r.tick(dt);
		assert(!h.arsenalState?.evo && !h.arsenalStats?.orb);
	}
});

test('#685 A long shot pierces the intervening enemy but stops at the marked boss, even in a dense pack', () => {
	const { h, enemy, tick, cast, take, strikes } = arena(['orb', 'arc', 'width']);
	const boss = enemy(135, 0, true);
	cast();
	const q = h.arsenalState.evo.orb;
	const x = q.x * .75, y = q.y * .75;
	const between = enemy((boss.x + x) / 2, y / 2);
	const behind = enemy(boss.x + (boss.x - x) * .025, -y * .025);
	const outside = enemy(x + (x - boss.x) * .025, y * 1.025);
	const hp = boss.hp;
	take(q);
	tick(15);
	assert.equal(h.arsenalStats.arc, 1);
	assert(between.hp < between.maxHp);
	assert.equal(behind.hp, behind.maxHp);
	assert.equal(outside.hp, outside.maxHp);
	assert.equal(strikes()[0][4], 1);
	assert(Math.abs(hp - boss.hp - 28 * 2.05) < .001);
});
