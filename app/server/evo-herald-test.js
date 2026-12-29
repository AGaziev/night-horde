import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Room } from './game.js';
import { arsenalRow, castArsenal, tickArsenal } from './arsenal-combat.js';
import { heroVerbTick, verbDash } from './hero-verbs.js';
import { HERO_VERBS, TICK_HZ } from '../public/shared/content.js';
import { gearOf } from '../public/shared/arsenal.js';
import { row } from './evo-herald.js';

const dt = 1 / TICK_HZ;
function scene(items = [], size = 1, mode = 'lunch', levels = true) {
	const room = new Room('BELL', () => {}, { smithy: true, forgeItems: true, forgeLevels: levels });
	room.setMode(mode);
	for (let i = 1; i <= size; i++) room.addPlayer(i, 'Hero' + i,
		['herald', 'knight', 'ranger', 'alchemist', 'smith', 'witch', 'stormcaller', 'spearmaiden'][i - 1]);
	assert.ok(room.start());
	room.time = 10;
	room.enemies.length = 0;
	const h = room.heroes.get(1);
	h.x = h.y = 0;
	if (levels) {
		h.smithy.items = [...items];
		h.smithy.stage = items.length;
		h.arsenal = gearOf(items);
		room.recalcMods(h);
	}
	h.mods.critChance = 0;
	const w = h.weapons.get('aura');
	function cast() {
		w.t = 0;
		room.updateWeapon(h, 'aura', w, dt);
	}
	function enemy(x, y = 0) {
		const e = room.spawnEnemy('ghoul', [h], 1, [x, y]);
		e.hp = e.maxHp = 100000;
		room.rebuildGrid();
		return e;
	}
	function ticks(n) {
		for (let i = 0; i < n; i++) {
			room.time += dt;
			room.tickNo++;
			room.rebuildGrid();
			room.updateTimers();
			tickArsenal(room, dt);
		}
	}
	return { room, h, w, cast, enemy, ticks };
}
const loss = e => e.maxHp - e.hp;

test('#685 herald: no instant disc, three swept fronts leave from the same bell, then relocate', () => {
	const { room, h, cast, enemy, ticks } = scene();
	const e = enemy(110);
	cast();
	assert.equal(loss(e), 0);
	const snapshot = row(h, room);
	assert.deepEqual(arsenalRow(h, room)[8], snapshot);
	ticks(6);
	assert.deepEqual(row(h, room), snapshot);
	assert.equal(loss(e), 0);
	e.x = 28;
	ticks(1);
	const damage = loss(e);
	assert.ok(damage > 0);
	e.x = 110;
	ticks(15);
	assert.equal(loss(e), damage);
	h.x = 92;
	for (const beat of [2, 3]) {
		cast();
		assert.deepEqual(row(h, room)[0].slice(0, 4), [0, 0, 1000, beat]);
		ticks(22);
		assert.ok(Math.abs(loss(e) - damage * beat) < 1e-6);
	}
	cast();
	assert.equal(row(h, room)[0][0], 92);
	assert.equal(h.verb.bell, 3);
});

test('#685 herald: tuning fork starts 0.38 s after first contact even if its owner kills the target', () => {
	const { room, h, enemy, cast, ticks } = scene(['special']);
	const e = enemy(80);
	e.hp = 1;
	const other = enemy(105);
	cast();
	ticks(10);
	assert.ok(e.dead);
	const q = row(h, room)[1].find(w => w[4] === 4);
	assert.ok(q && q[0] === 80 && q[2] > room.time * 100 + 30);
	ticks(9);
	const before = loss(other);
	ticks(12);
	assert.ok(loss(other) > before);
	ticks(100);
	assert.equal(h.arsenalStats.special, 1);
});

test('#685 herald: дальний звон reaches a distant body, secondary copies never move the bell', () => {
	const { room, h, w, cast, enemy, ticks } = scene(['teeth', 'spring']);
	const e = enemy(212);
	cast();
	ticks(20);
	assert.ok(loss(e) > 0);
	h.x = 60;
	ticks(1);
	h.x += 15;
	ticks(15);
	assert.ok(h.arsenalStats.spring > 0);
	w.t = 0;
	castArsenal(room, h, 'aura', w, dt, 1, { ...room.srcOf('aura'), echo: true });
	assert.equal(row(h, room)[0][3], 1);
	assert.ok(row(h, room)[1].every(wave => wave[4] === 0));
});

test('#685 herald: no friendly fire, only real contacts charge the party heal', () => {
	const { room, h, cast, enemy, ticks } = scene(['cup'], 4);
	const ally = room.heroes.get(2);
	ally.hp -= 25;
	const hp = ally.hp;
	for (let i = 0; i < HERO_VERBS.herald.max; i++) enemy(85, i - 20);
	cast();
	assert.equal(h.verb.bell, 0);
	ticks(20);
	assert.equal(ally.hp, hp);
	assert.equal(h.verb.bell, HERO_VERBS.herald.max);
	h.dash = {};
	verbDash(room, h);
	assert.ok(ally.hp > hp && ally.verbHasteT > room.time);
	assert.equal(h.verb.bell, 0);
	h.verb.bell = HERO_VERBS.herald.max;
	h.verb.fullAt = room.time - 7;
	heroVerbTick(room, h, dt);
	assert.equal(h.verb.bell, 0);
	assert.equal(h.verb.stats.autoTolls, 1);
});

test('#685 herald: pending waves and fork do not survive a down, disconnect, teleport or finale', () => {
	for (const reset of [
		({ h }) => { h.st = 1; },
		({ h }) => { h.offline = true; },
		({ h }) => { h.x = 900; },
		({ room }) => { room.fin = {}; },
		({ room }) => { room.heroes.delete(1); },
	]) {
		const s = scene(['special']);
		const e = s.enemy(92);
		s.cast();
		s.ticks(11);
		const before = loss(e);
		assert.ok(before > 0);
		reset(s);
		s.ticks(1);
		s.h.st = 0;
		s.h.offline = false;
		s.ticks(50);
		assert.equal(loss(e), before);
		assert.equal(row(s.h, s.room), null);
	}
});

test('#685 herald: older forge has no stationary bell', () => {
	const { room, h, cast, enemy, ticks } = scene([], 1, 'lunch', false);
	enemy(70);
	cast();
	ticks(20);
	assert.ok(!h.arsenal);
	assert.equal(row(h, room), null);
});

test('#685 herald: opening range still counts half a large body, damage waits for the rim', () => {
	const { h, cast, enemy, ticks } = scene();
	const e = enemy(194);
	e.r = 40;
	ticks(1);
	cast();
	assert.equal(h.arsenalStats?.main, undefined);
	e.x = 170;
	ticks(1);
	cast();
	ticks(3);
	assert.equal(loss(e), 0);
	ticks(12);
	assert.ok(loss(e) > 0);
});

test('#685 herald: solo Lord and party keep the original boss budgets after travel time', () => {
	for (const [size, lane, boss, lord] of [
		[1, 1, 1, 2.13], [2, 1.14, 1, 2.05], [3, 1.45, 1.09, 2.6], [4, 1.78, 1.2, 3.2],
		[5, 2.1, 1.26, 3.4], [8, 2.9, 1.4, 3.35],
	]) {
		const { cast, enemy, ticks } = scene([], size);
		const pack = enemy(55), heavy = enemy(-55), final = enemy(0, 55);
		heavy.boss = final.boss = final.finLord = true;
		final.by = new Map();
		cast();
		ticks(12);
		assert.ok(Math.abs(loss(pack) / loss(heavy) - lane / boss) < 1e-8);
		assert.ok(Math.abs(loss(final) / loss(heavy) - lord / boss * (size === 1 ? 1.25 : 1)) < 1e-8);
	}
});

test('#685 herald: the second and third beats continue after an ally kills the only target', () => {
	const { h, room, cast, enemy, ticks } = scene([], 2);
	const e = enemy(80);
	cast();
	e.hp = 1;
	room.hurtEnemy(e, 40, room.heroes.get(2), room.srcOf('whip'));
	assert.ok(e.dead);
	ticks(22);
	h.x = 90;
	cast();
	ticks(22);
	cast();
	const arrival = enemy(130);
	ticks(19);
	assert.ok(loss(arrival) > 0);
	assert.equal(h.arsenalStats.main, 3);
});

test('#685 herald: a queued spring cannot follow a revived owner into a new fight', () => {
	const { h, enemy, ticks, room } = scene(['spring', 'spring']);
	const e = enemy(80);
	ticks(1);
	for (let i = 0; i < 21; i++) {
		h.x += i < 10 ? -10 : 10;
		ticks(1);
	}
	ticks(6);
	assert.ok(h.arsenalStats.release > 0);
	h.st = 1;
	ticks(1);
	h.st = 0;
	ticks(40);
	assert.equal(loss(e), 0);
	assert.equal(row(h, room), null);
});

test('#867 Большой колокол даёт волны 230 и 310, на третьем ударе вершины — 620', () => {
	for (const rank of [1,2,3]) {
		const f=scene(); f.h.smithy.paths={greatBell:rank};
		f.enemy(215); const far=f.enemy(460);
		const radii=[];
		for (let i=0;i<3;i++) { f.cast(); radii.push(row(f.h,f.room)[1].at(-1)[3]); f.ticks(44); }
		assert.deepEqual(radii,rank===1 ? [230,230,230] : rank===2 ? [310,310,310] : [310,310,620]);
		assert.equal(loss(far)>0,rank===3);
	}
});

test('#867 Эхо от одного и трёх тел, на вершине до девяти волн до второго поколения', () => {
	for (const rank of [1,2,3]) {
		const f=scene(); f.h.smithy.paths={bellEcho:rank};
		for (let i=0;i<12;i++) f.enemy(40+i*4,i%3*7);
		f.cast(); const volley=f.h.arsenalState.evo.waves[0].volley;
		f.ticks(45);
		assert.equal(volley.echoes,[0,1,3,9][rank]);
	}
});

test('#867 Звонница даёт 2/3 отдельных источника. Три полных волны задевают одно тело максимум дважды', () => {
	for (const rank of [1,2,3]) {
		const f=scene(); f.h.smithy.paths={belfry:rank};
		const e=f.enemy(0,40); f.cast();
		const waves=f.h.arsenalState.evo.waves;
		assert.equal(waves.length,rank===1 ? 2 : 3);
		assert.equal(new Set(waves.map(q=>q.x+','+q.y)).size,waves.length);
		assert.equal(waves[1].damage/waves[0].damage,rank===3 ? 1 : .6);
		assert.equal(new Set(waves.map(q=>q.start)).size,rank===3 ? 1 : waves.length);
		const volley=waves[0].volley;
		f.ticks(16);
		if (rank===3) assert.equal(volley.hits.get(e.id),2);
	}
});

test('Возврат эха не ранит свиту, сменившуюся цель и босса под защитой', () => {
	for (const change of ['свита', 'смена', 'защита', 'гибель', 'уход']) {
		const f = scene();
		f.h.smithy.paths = { bellEcho: 3 };
		const boss = f.room.spawnEnemy('ram', [f.h], 1, [50, 0]);
		f.room.rebuildGrid();
		f.cast();
		let reply;
		for (let i = 0; i < 30 && !reply; i++) {
			f.ticks(1);
			reply = f.h.arsenalState.evo.waves.find(q => q.soloBoss);
		}
		assert.equal(reply?.soloBoss, boss);
		const hits = [], hurt = f.room.hurtEnemy.bind(f.room);
		f.room.hurtEnemy = (e, amount, owner, src, ...rest) => {
			const dealt = hurt(e, amount, owner, src, ...rest);
			if (src === reply.src && dealt > 0) hits.push(e.id);
			return dealt;
		};
		if (change === 'свита') f.enemy(60);
		if (change === 'смена') boss.boss = false;
		if (change === 'защита') boss.immuneT = f.room.time + 5;
		if (change === 'гибель') boss.dead = true;
		if (change === 'уход') boss.x += 300;
		f.ticks(24);
		assert.deepEqual(hits, [], change);
		assert.ok(!row(f.h, f.room)?.[1].some(w => w[2] === Math.round(reply.start * 100) && w[4] === 4));
		assert.equal(reply.hits, undefined);
	}
});
