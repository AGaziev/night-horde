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



test('#685 A throw never spawns companion spears. Only a straight approach lowers the point', () => {
	for (const [cards, levels] of [[[], true], [['hook'], true], [['ranks', 'hook'], false]]) {
		const { h, room, foe, advance, line } = arena(cards, { levels });
		const e = foe(70, 0);
		line(false);
		advance(3, -5);
		assert.equal(e.hp, e.maxHp);
		assert.equal(arsenalRow(h, room)[8], undefined);
	}
	const { h, room, foe, cast, advance, events } = arena(['ranks']);
	foe(220, 0);
	advance(30);
	cast();
	assert.equal(room.projectiles.length, 1);
	assert.equal(events(1).length, 0);
	assert.equal(arsenalRow(h, room)[8], undefined);
	advance(10, 0, 5);
	assert(arsenalRow(h, room)[8][2] < 100);
	advance(1, 0, 5);
	assert.deepEqual(arsenalRow(h, room)[8], [0, 1571, 100]);
	advance(1, -5);
	assert(arsenalRow(h, room)[8][2] < 100);
	advance(11, -5);
	assert.equal(arsenalRow(h, room)[8][2], 100);
	advance(6);
	assert.equal(arsenalRow(h, room)[8], undefined);
});

test('#685 The player directs a wedge through a wall even with a closer target behind them', () => {
	for (const mode of ['lunch', 'night']) for (const turn of [false, true]) {
		const { h, room, foe, advance, events } = arena(['ranks'], { mode });
		const back = foe(-28, 0), north = foe(0, -112);
		const wall = [foe(104, -9), foe(110, 0), foe(120, 11)];
		advance(1);
		advance(10, 5);
		assert.ok(wall.every(e => e.hp === e.maxHp));
		if (turn) advance(12, 0, -5);
		else advance(12, 5);
		assert.equal(back.hp, back.maxHp);
		assert.equal(wall.every(e => e.hp === e.maxHp), turn);
		assert.equal(events(1).length, 0);
		assert.equal(room.projectiles.length, 0);
		if (!turn) {
			assert.ok(wall.every(e => Math.abs(e.y) > e.r + 40));
			assert.equal(h.arsenalStats.ranks, 3);
			assert.equal(events(2).length, 2);
			assert.equal(h.iframes, 0);
		}
		assert.equal(north.hp, north.maxHp);
	}
});

test('#685 A pinned enemy cannot be shoved into an ally. Only that body is staggered, no ward against other hits', () => {
	const { h, room, foe, advance } = arena(['ranks'], { party: true });
	const ally = room.heroes.get(2);
	ally.x = 110; ally.y = 63;
	const target = foe(110, 11), back = foe(-10, 0);
	advance(1);
	advance(12, 5);
	assert.equal(target.y, 11);
	assert(target.stunT > room.time);
	assert.equal(h.arsenalStats.ranks, 1);
	h.iframes = 0;
	room.bodyContact(h, target);
	assert.equal(h.hp, h.maxHp);
	assert.equal(h.iframes, 0);
	room.bodyContact(h, back);
	assert(h.hp < h.maxHp);
	advance(32);
	h.iframes = 0;
	const hp = h.hp;
	room.bodyContact(h, target);
	assert(h.hp < hp);
	assert.equal(ally.hp, ally.maxHp);
});

test('#685 Specials and attacks from outside the wedge stay dangerous', () => {
	for (const flags of [{ boss: true }, { elite: 'leech' }, { ai: 'exploder' }, { champion: true }, { caravan: true }, { outpost: true }]) {
		const { h, room, foe, advance } = arena(['ranks']);
		const p = Object.assign(foe(123, 0), flags);
		advance(1);
		advance(14, 5);
		assert.equal(p.hp, p.maxHp);
		assert.equal(p.y, 0);
		assert.equal(p.pikeUntil, undefined);
		assert.equal(h.arsenalStats?.ranks, undefined);
		h.iframes = 0;
		room.hurtPlayer(h, 16, 'spitter');
		assert(h.hp < h.maxHp);
	}
});

test('#685 The upgraded point picks one free crystal per flank through the shared XP path', () => {
	for (const hook of [false, true]) {
		const { h, room, advance, events } = arena(hook ? ['ranks', 'hook'] : ['ranks'], { party: true });
		const other = room.heroes.get(2);
		other.x = 500; other.y = 0;
		const gems = [[-20, 0], [84, -77], [90, 62], [87, 77], [97, 78], [105, 179]].map(
			([x, y]) => ({ x, y, xp: 1, born: room.time }));
		gems[2].pull = other;
		room.gems.push(...gems);
		advance(1);
		advance(11, 5);
		assert.deepEqual(gems.map(g => g.caught === h), [false, hook, false, hook, false, false]);
		assert.equal(events(3).length, hook ? 2 : 0);
		assert.equal(gems[2].pull, other);
		const xp = [h.xp, other.xp];
		room.updateGems(dt, [h, other]);
		room.updateGems(dt, [h, other]);
		assert.equal(h.xp > xp[0], hook);
		assert.equal(other.xp > xp[1], hook);
	}
});

test('#685 Teeth and secondary effects keep their normal casts, no duplication from the wedge', () => {
	const cards = ['ranks', 'hook', 'teeth', 'special', 'blast', 'flint', 'flint', 'flint', 'shutter', 'shutter', 'shutter', 'fly', 'fly'];
	const { h, room, foe, cast, advance, events } = arena(cards);
	advance(1);
	for (const y of [0, -52, -104]) foe(230, y).outpost = true;
	room.gems.push(...[-77, 77].map(y => ({ x: 85, y, xp: 1, born: room.time })));
	advance(11, 5);
	h.arsenalState.casts = 2;
	cast();
	assert.equal(room.projectiles.length, 2);
	room.updateGems(dt, [h]);
	advance(105);
	assert.equal(h.arsenalStats.main, 1);
	assert.equal(h.arsenalStats.flint, 1);
	assert.equal(h.arsenalStats.shutter, 1);
	assert.equal(h.arsenalStats.special, 6);
	assert.ok(h.arsenalStats.blast > 0);
	assert.equal(events(1).length, 0);
	assert.equal(events(3).length, 2);
	assert.equal(room.projectiles.length, 0);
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


test('#685 A brief gap between movement packets preserves the run, never contacts or pickups while waiting', () => {
	for (const stop of ['silence', 'release', 'timeout', 'batch-end', 'batch-run']) {
		const { h, room, foe, advance, events } = arena(['ranks', 'hook']);
		let seq = 0;
		const stride = x => room.handle(1, { t: 'pos', seq: ++seq, epoch: h.moveEpoch ?? 0, x: h.x + x, y: h.y, fx: 1, fy: 0 });
		advance(1);
		for (let i = 0; i < 7; i++) {
			stride(10);
			if (i === 6 && stop === 'batch-end') stride(0);
			if (i === 6 && stop === 'batch-run') { stride(0); stride(5); }
			advance(2);
		}
		assert.equal(arsenalRow(h, room)[8][2], 100);
		const keep = stop === 'silence' || stop === 'batch-run';
		const e = foe(h.x + 96, 0);
		const gem = { x: h.x + 78, y: 40, xp: 1 };
		room.gems.push(gem);
		if (stop === 'release') stride(0);
		advance(stop === 'timeout' ? 13 : 7);
		assert.equal(e.hp, e.maxHp);
		assert.equal(gem.caught, undefined);
		assert.equal(events(2).length, 0);
		assert.equal(arsenalRow(h, room)[8]?.[2], keep ? 100 : undefined, stop);
		stride(5);
		advance(1);
		assert.equal(arsenalRow(h, room)[8][2] === 100, keep, stop);
		assert.equal(e.hp < e.maxHp, keep, stop);
		assert.equal(gem.caught === h, keep, stop);
	}
});
