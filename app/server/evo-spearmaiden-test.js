import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Room } from './game.js';
import { TICK_HZ } from '../public/shared/content.js';
import { gearOf } from '../public/shared/arsenal.js';
import { arsenalRow, tickArsenal, afterVerbDash } from './arsenal-combat.js';

const dt = 1 / TICK_HZ;

function arena(cards = [], { party = false, mode = 'lunch', levels = true } = {}) {
	const room = new Room('RANK', () => {}, { smithy: true, forgeItems: true, forgeLevels: levels });
	room.setMode(mode);
	room.addPlayer(1, 'Hero', 'spearmaiden');
	if (party) room.addPlayer(2, 'Ally', 'knight');
	assert.ok(room.start());
	room.time = 10;
	room.enemies.length = room.fx.length = 0;
	const h = room.heroes.get(1);
	h.x = h.y = 0;
	h.smithy.items = [...cards];
	h.smithy.stage = cards.length;
	h.arsenal = gearOf(cards);
	room.recalcMods(h);
	const foe = (x, y) => {
		const e = room.spawnEnemy('ghoul', [h], 1, [x, y]);
		e.hp = e.maxHp = 100000;
		room.rebuildGrid();
		return e;
	};
	const cast = () => {
		const w = h.weapons.get('spear');
		w.t = 0;
		room.updateWeapon(h, 'spear', w, dt);
	};
	function advance(ticks, dx = 0, dy = 0) {
		for (let i = 0; i < ticks; i++) {
			room.time += dt;
			room.tickNo++;
			h.x += dx;
			h.y += dy;
			room.rebuildGrid();
			room.updateTimers();
			room.updateProjectiles(dt);
			room.updateBlasts();
			tickArsenal(room, dt);
		}
	}
	function line(sideways = true) {
		if (sideways) h.y = -110;
		else h.x = 110;
		advance(1);
		advance(22, sideways ? 0 : -5, sideways ? 5 : 0);
	}
	const events = id => room.fx.filter(e => e[0] === 'forgefx' && e[1] === 1 && e[2] === id);
	return { h, room, foe, cast, advance, line, events };
}

test('#685 ranks needs the evolution, ordinary forge levels and accepted travel', () => {
	for (const [cards, levels] of [[[], true], [['hook'], true], [['ranks', 'hook'], false]]) {
		const { h, room, foe, cast, advance, line, events } = arena(cards, { levels });
		line();
		const a = foe(140, 0), b = foe(180, -52);
		cast();
		advance(24);
		assert.ok(a.hp < a.maxHp);
		assert.equal(b.hp, b.maxHp);
		assert.equal(arsenalRow(h, room)[8], undefined);
		assert.equal(events(1).length, 0);
	}
	const { h, room, foe, cast, advance, events } = arena(['ranks']);
	foe(220, 0);
	advance(30);
	cast();
	assert.equal(events(1).length, 0);
	advance(11, 0, 5);
	assert.deepEqual(arsenalRow(h, room)[8].slice(3), [0, 3]);
	advance(11, 5);
	assert.deepEqual(arsenalRow(h, room)[8].slice(3), [3, 55, 0, 6]);
});

test('#685 sideways covers the flank, retreat stacks both shots without requiring contact', () => {
	for (const mode of ['lunch', 'night']) {
		const loss = [];
		for (const side of [true, false]) {
			const { room, h, foe, cast, advance, line, events } = arena(['ranks'], { mode });
			line(side);
			const a = foe(225, 0), b = foe(250, -52), c = foe(250, -104);
			cast();
			assert.equal(events(1).length, 1);
			assert.equal(h.arsenalStats.ranks, 2);
			assert.equal(room.projectiles.length, 1);
			advance(4);
			assert.equal(events(2).length, 0);
			assert.equal(a.hp, a.maxHp);
			advance(24);
			assert.equal(b.hp < b.maxHp, side);
			assert.equal(c.hp < c.maxHp, side);
			assert.equal(events(2).length, 2);
			assert.equal(h.arsenalState.evo.shots.length, 0);
			loss.push(a.maxHp - a.hp);
		}
		assert.ok(loss[1] > loss[0] * 1.4 && loss[1] <= loss[0] * 1.61);
	}
});

test('#685 hook takes only the first free gem per spear and survives a teammate killing the aimed foe', () => {
	for (const hook of [false, true]) {
		const { h, room, foe, cast, advance, line, events } = arena(hook ? ['ranks', 'hook'] : ['ranks'], { party: true });
		const ally = room.heroes.get(2);
		ally.x = 280;
		ally.y = -52;
		line();
		const a = foe(140, 0), b = foe(210, -52);
		const gem = (x, y, pull = null) => ({ x, y, xp: 1, pull });
		const gems = [gem(110, -52), gem(105, -52), gem(65, -52, ally), gem(98, -104), gem(70, -78), gem(470, -104)];
		room.gems.push(...gems);
		cast();
		room.hurtEnemy(a, 1e7, ally, room.srcOf('whip'));
		assert.ok(a.dead);
		advance(3);
		assert.equal(events(3).length, 0);
		advance(30);
		assert.deepEqual(gems.map(g => g.caught === h), [false, hook, false, hook, false, false]);
		assert.equal(events(3).length, hook ? 2 : 0);
		assert.equal(gems[2].pull, ally);
		assert.ok(b.hp < b.maxHp);
		assert.equal(b.x, 210);
		assert.equal(b.y, -52);
		assert.equal(ally.hp, ally.maxHp);
	}
});

test('#685 teeth, cross, powder, flint and shutter cannot create another formation', () => {
	const { h, room, foe, cast, advance, line, events } = arena(['ranks', 'hook', 'teeth', 'special', 'blast', 'flint', 'flint', 'flint', 'shutter', 'shutter', 'shutter', 'fly', 'fly']);
	line();
	for (const y of [0, -52, -104]) foe(230, y).outpost = true; // Stationary targets keep both teeth in range.
	room.gems.push(...[-52, -104].map(y => ({ x: 150, y, xp: 1, born: room.time })));
	h.arsenalState.casts = 2;
	cast();
	assert.equal(room.projectiles.length, 2);
	advance(8);
	room.updateGems(dt, [h]);
	advance(90);
	assert.equal(h.arsenalStats.main, 1);
	assert.equal(h.arsenalStats.flint, 1);
	assert.equal(h.arsenalStats.shutter, 1);
	assert.equal(h.arsenalStats.special, 6);
	assert.ok(h.arsenalStats.blast > 0);
	assert.equal(events(1).length, 1);
	assert.equal(events(3).length, 2);
	assert.equal(room.projectiles.length, 0);
	assert.equal(h.arsenalState.evo.shots.length, 0);
});

test('#685 dead, offline, relocated and dashing owners cannot hit or collect from the old path', () => {
	for (const reason of ['down', 'offline', 'teleport', 'dash', 'epoch']) {
		const { h, room, foe, cast, advance, line, events } = arena(['ranks', 'hook']);
		line();
		foe(120, 0);
		const target = foe(250, -52);
		room.gems.push({ x: 150, y: -52, xp: 1 });
		cast();
		if (reason === 'down') h.st = 1;
		if (reason === 'offline') h.offline = true;
		if (reason === 'teleport') h.x += 600;
		if (reason === 'dash') afterVerbDash(room, h);
		if (reason === 'epoch') h.moveEpoch = (h.moveEpoch ?? 0) + 1;
		advance(1);
		h.st = 0;
		h.offline = false;
		advance(28);
		assert.equal(arsenalRow(h, room)[8], undefined, reason);
		assert.equal(target.hp, target.maxHp, reason);
		assert.equal(events(3).length, 0, reason);
	}
});

test('#685 a packed line cannot compound secondary ram damage on a boss', () => {
	const { h, room, foe, cast, advance, line } = arena(['ranks']);
	line(false);
	const boss = foe(310, 0);
	boss.boss = true;
	room.bosses.push(boss);
	for (let i = 0; i < 10; i++) foe(140 + 12 * i, 0);
	const losses = [];
	const hurt = room.hurtEnemy.bind(room);
	room.hurtEnemy = (e, value, hero, src) => {
		if (e === boss && !src.arsenalHit?.onFirst) losses.push(value);
		return hurt(e, value, hero, src);
	};
	cast();
	advance(26);
	assert.equal(losses.length, 2);
	for (const value of losses) assert.ok(value > 0 && value <= h.arsenalPower * .41);
});
