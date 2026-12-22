import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Room } from './game.js';
import { TICK_HZ } from '../public/shared/content.js';
import { gearOf } from '../public/shared/arsenal.js';
import { tickArsenal, arsenalRow } from './arsenal-combat.js';
import { land, pour } from './evo-alchemist.js';
import { ignite, wallImpact } from './evo-fuel.js';

const dt = 1 / TICK_HZ;
function arena(cards, duo = false) {
	const room = new Room('BREW', () => {}, { smithy: true, forgeItems: true, forgeLevels: true });
	room.setMode('lunch');
	room.addPlayer(1, 'Алхимик', 'alchemist');
	if (duo) room.addPlayer(2, 'Страж', 'knight');
	assert(room.start());
	room.spawn = () => {};
	room.enemies.length = 0;
	const h = room.heroes.get(1), other = room.heroes.get(2);
	h.x = h.y = h.iframes = 0;
	h.arsenal = gearOf(cards);
	h.mods.critChance = 0;
	if (other) { other.x = 800; other.y = other.iframes = 0; }
	const mob = (x, y = 0, name = 'ghoul') => {
		const e = room.spawnEnemy(name, [h], 1, [x, y]);
		e.hp = e.maxHp = 1e5;
		e.speed = 0;
		room.rebuildGrid();
		return e;
	};
	const tick = (n = 1) => {
		while (n--) {
			room.time += dt;
			room.tickNo++;
			room.updateTimers();
			tickArsenal(room, dt);
		}
	};
	const cast = () => {
		const w = h.weapons.get('flask');
		w.t = 0;
		room.updateWeapon(h, 'flask', w, dt);
	};
	tick();
	const context = (kind = 'main') => ({ room, h, kind, s: h.arsenalState, b: h.arsenal, src: room.srcOf('flask'), area: 1, power: 20 });
	function hit(x, r = 51) {
		const c = context();
		land(c, pour(c, false), { x, y: 0, r }, 20);
	}
	const row = () => arsenalRow(h, room)[8];
	return { room, h, other, mob, cast, tick, hit, row, context };
}

test('#685 Three real flasks still make three pools. Only one can create or use a drop', () => {
	for (const first of [false, true]) {
		const { room, h, mob, cast, tick, row } = arena(first ? ['teeth', 'quicksilver'] : ['teeth']);
		mob(213);
		cast();
		tick(10);
		assert.equal(room.puddles.filter(z => z.tag === 'mixture').length, 3);
		assert.equal(h.arsenalStats.quicksilver || 0, Number(first));
		assert.equal(!!row()?.[0], first);
		if (!first) continue;
		tick(57);
		assert.equal(row()[1], 1);
		cast();
		assert.equal(room.fx.filter(e => e[0] === 'lob' && e.at(-1) === 5).length, 1);
		tick(10);
		assert.equal(row()[2].length, 1);
		assert.equal(row()[0], 0);
	}
});

test('#685 A long path hits along the way and charges a wider wave. A late catch yields no charge', () => {
	function radius(d, miss = false) {
		const { h, mob, hit, tick, row, context } = arena(['quicksilver', 'gild']);
		const victim = mob(d / 2);
		hit(d);
		for (let i = 0; i < 160; i++) {
			if (miss) h.x -= 6;
			tick();
		}
		if (miss) {
			assert(!row());
			return;
		}
		assert.equal(victim.x, d / 2);
		assert(victim.hp < victim.maxHp);
		assert.equal(row()[1], 2);
		for (const kind of ['flag', 'shutter', 'spur', 'spring', 'echo']) assert.equal(pour(context(kind), false), null);
		assert.equal(pour(context(), true), null);
		assert.equal(row()[1], 2);
		hit(128);
		return row()[2][0][3];
	}
	assert(radius(290) > radius(58));
	radius(230, true);
});

test('#685 A single wave hits at the crest, does not gild a boss, an elite or a hazard', () => {
	for (const gold of [true, false]) {
		const { h, room, mob, hit, tick } = arena(gold ? ['quicksilver', 'gild'] : ['quicksilver']);
		hit(220);
		tick(75);
		const near = mob(12), far = mob(86), elite = mob(-22), hazard = mob(0, 30, 'bloater'), boss = mob(-50);
		boss.boss = true;
		elite.elite = true;
		hit(0);
		tick(3);
		assert(near.hp < near.maxHp && far.hp === far.maxHp);
		const after = near.hp;
		tick(11);
		assert.equal(near.hp, after);
		assert(far.hp < far.maxHp);
		assert.equal(far.goldUntil > room.time, gold);
		assert.equal(h.arsenalStats.gild || 0, gold ? 2 : 0);
		for (const e of [boss, elite, hazard]) assert(e.hp < e.maxHp && !e.goldUntil);
	}
});

test('#685 Gold allows walking or dashing through the body without protecting against other hits', () => {
	for (const mode of ['walk', 'other', 'dash', 'ally']) {
		const { room, h, other, mob, hit, tick } = arena(['quicksilver', 'gild'], mode === 'ally');
		hit(227);
		tick(76);
		const e = mob(mode === 'dash' ? 82 : 10);
		hit(0);
		tick(12);
		assert(e.goldUntil > room.time);
		const player = other || h, hp = player.hp;
		if (other) { h.x = -155; other.x = 0; }
		if (mode === 'other') mob(-10);
		if (mode === 'dash') room.handle(1, { t: 'dash', x: 1, y: 0, run: room.runLog.id, request: 1, expiresAt: Date.now() + 1400 });
		for (let i = 0; i < 7; i++) room.tick(dt);
		if (mode === 'other') {
			assert(player.hp < hp);
			continue;
		}
		assert.equal(player.hp, hp);
		assert.equal(player.iframes, 0);
		if (mode === 'dash') { assert(h.x >= 170); continue; }
		room.time = e.goldUntil + .01;
		room.tick(dt);
		assert(player.hp < hp);
	}
});

test('#685 Oil burns outwards from the impact, hits once per trace and respects unlit gaps', () => {
	const { h, mob, tick, hit, row } = arena(['fuel']);
	for (let i = 1; i <= 8; i++) { h.x = 24 * i; tick(); }
	assert.equal(row()[3].length, 16);
	const left = mob(24), middle = mob(96), right = mob(192), aside = mob(96, 50);
	hit(96);
	const burn = row()[4][0];
	assert.equal(burn[1], 3);
	assert.equal(burn[2], 55);
	tick();
	assert(middle.hp < middle.maxHp);
	const hp = middle.hp;
	assert.equal(left.hp, left.maxHp);
	assert.equal(right.hp, right.maxHp);
	tick(9);
	assert(left.hp < left.maxHp && right.hp < right.maxHp);
	assert.equal(middle.hp, hp);
	assert.equal(aside.hp, aside.maxHp);
	tick(30);
	assert(!row());
});

test('#685 In either order a returning drop lights a trail beyond the flask and still charges gold', () => {
	for (const pairs of [[['quicksilver', 'gild'], ['fuel', 'firewall']], [['fuel', 'firewall'], ['quicksilver', 'gild']]]) {
		const { h, hit, tick, row } = arena(pairs[0]);
		h.arsenal = gearOf(pairs.flat());
		for (let j = 0; j < 5; j++) { h.x += 24; tick(); }
		h.x -= 92;
		tick();
		hit(288);
		assert.equal(row()[4].length, 0);
		tick(50);
		assert.equal(h.arsenalStats.fuel, 1);
		assert.equal(row()[4][0][2], 165);
		tick(24);
		assert.equal(row()[1], 2);
		hit(6);
		assert.equal(row()[2][0][4], 1);
	}
});

function wall(x = 84, enhanced = true) {
	const a = arena(enhanced ? ['fuel', 'firewall'] : ['fuel'], true);
	const { room, h, other, tick, hit } = a;
	for (let j = 0; j < 7; j++) { h.x += 12; tick(); }
	hit(48);
	h.y = 95;
	tick(5);
	other.x = x;
	other.hostilePos = { x, y: 0 };
	function shot(from, props = {}) {
		const s = { id: room.nextId++, x: -110, y: 0, vx: 7000, vy: 0, life: .8, dmg: 25, from, ...props };
		room.hostile.push(s);
		room.time += dt;
		room.updateHostile(dt);
		return s;
	}
	return { ...a, shot };
}

test('#685 Wall resolves the first physical impact against a shot, including a teammate in front of the flame', () => {
	for (const from of ['sniper:shot', 'spitter:shot', 'boss:night', 'elite:shot']) {
		for (const x of [-60, 84]) {
			const { room, h, other, shot } = wall(x);
			const hp = other.hp;
			const s = shot(from);
			const blocked = x === 84 && ['sniper:shot', 'spitter:shot'].includes(from);
			assert.equal(other.hp === hp, blocked, from + ' at ' + x);
			assert.equal(h.arsenalStats.firewall || 0, Number(blocked));
			assert.equal(room.hostile.length, 0);
			const end = room.fx.filter(f => f[0] === 'epend' && f[1] === s.id);
			assert.equal(end.length, 1);
			if (blocked) assert(end[0][3] < 24 && end[0][3] > -10);
		}
	}
});

test('#685 A shot can only hit active flames within its own lifetime. No barrier before the upgrade or after a reset', () => {
	for (const reason of ['down', 'offline', 'finale', 'base', 'expired', 'before', 'short']) {
		const { room, h, other, tick, shot } = wall(84, reason !== 'base');
		const hp = other.hp;
		if (reason === 'down') h.st = 1;
		if (reason === 'offline') h.offline = true;
		if (reason === 'finale') room.fin = !room.fin;
		if (reason === 'expired') tick(58);
		if (reason === 'before' || reason === 'short') {
			const q = h.arsenalState.evo.burns[0];
			const at = reason === 'before' ? q.points[1].start - .2 : room.time;
			assert.equal(wallImpact(room, { from: 'spitter:shot', vx: 7000, vy: 0 }, 3, at, .009, -110, 0), null);
		} else {
			shot('spitter:shot');
			assert(other.hp < hp, reason);
			assert(!h.arsenalStats.firewall);
		}
	}
});

test('#685 Expired drops, teleports, stale casts and old oil cannot cross into a new state', () => {
	const { room, h, hit, tick, row, context } = arena(['fuel', 'quicksilver']);
	hit(212);
	h.x += 160;
	tick();
	assert(!row());
	tick();
	const c = context(), dose = pour(c, false);
	h.offline = true;
	tick();
	h.offline = false;
	tick();
	land(c, dose, { x: 100, y: 0, r: 51 }, 50);
	assert(!row());
	const m = h.arsenalState.evo;
	m.trace = [{ x: 24, y: 0, born: room.time - 4 }, { x: 48, y: 0, born: room.time }];
	ignite(context(), m, { x: 48, y: 0 }, 20);
	assert(!m.burns.length);
	assert.equal(m.trace.length, 1);
});
