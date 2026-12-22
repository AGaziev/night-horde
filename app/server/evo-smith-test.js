import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Room } from './game.js';
import { TICK_HZ } from '../public/shared/content.js';
import { gearOf, specs } from '../public/shared/arsenal.js';
import { tickArsenal } from './arsenal-combat.js';
import { aim, fire, row } from './evo-smith.js';

const dt = 1 / TICK_HZ;
const loss = e => e.maxHp - e.hp;
const close = (actual, expected) => assert.ok(Math.abs(actual - expected) < .001, actual + ' vs ' + expected);

function arena(cards = [], party = false, mode = 'lunch') {
	const r = new Room('MAUL', () => {}, { smithy: true, forgeItems: true, forgeLevels: true });
	r.setMode(mode);
	r.addPlayer(1, 'Smith', 'smith');
	if (party) r.addPlayer(2, 'Ally', 'knight');
	assert.ok(r.start());
	r.time = 10;
	r.enemies.length = r.fx.length = 0;
	const h = r.heroes.get(1);
	h.x = h.y = 0;
	h.smithy.items = [...cards];
	h.smithy.stage = cards.length;
	h.arsenal = gearOf(cards);
	r.recalcMods(h);
	const foe = (x, y = 0) => {
		const e = r.spawnEnemy('ghoul', [h], 1, [x, y]);
		e.hp = e.maxHp = 1e5;
		r.rebuildGrid();
		return e;
	};
	const cast = () => {
		const w = h.weapons.get('orbit');
		w.t = 0;
		r.updateWeapon(h, 'orbit', w, dt);
	};
	function advance(n, move) {
		for (let i = 0; i < n; i++) {
			r.time += dt;
			r.tickNo++;
			move?.(i);
			r.rebuildGrid();
			r.updateTimers();
			r.updateProjectiles(dt);
			r.updateBlasts();
			r.updatePuddles(dt);
			tickArsenal(r, dt);
		}
	}
	return { h, r, foe, cast, advance, power: specs('smith', h.arsenal).harm * h.mods.dmgMul };
}

test('#685 smith throws at the visible edge of a large target and only damages on arrival', () => {
	const { h, r, foe, cast, advance } = arena();
	const range = specs('smith', h.arsenal).range + 105;
	const e = foe(range + 42);
	e.r = 40;
	cast();
	assert.equal(row(h, r), null);
	e.x = range + 18;
	advance(1);
	cast();
	const first = row(h, r);
	assert.equal(first.length, 1);
	advance(4);
	assert.equal(loss(e), 0);
	assert.deepEqual(row(h, r), first);
	advance(8);
	assert.ok(loss(e) > 0);
	advance(24);
	assert.equal(row(h, r), null);
});

test('#685 smith covers the grip and both ends, but the same close body only takes one attack in total', () => {
	for (const x of [0, 5, 28, 63]) {
		const { h, r, foe, cast, advance, power } = arena();
		const e = foe(x);
		cast();
		advance(9);
		close(loss(e), .79 * power);
		const atHand = foe(-21), onLink = foe(65), atHead = foe(138), offLine = foe(65, 75);
		advance(4);
		assert.equal(loss(onLink), 0);
		advance(1);
		close(loss(onLink), .76 * power);
		advance(19);
		close(loss(e), power);
		close(loss(atHand), .76 * power);
		close(loss(onLink), .76 * power);
		close(loss(atHead), .79 * power + .38 * power);
		assert.equal(loss(offLine), 0);
		assert.equal(row(h, r), null);
	}
});

test('#685 smith movement chooses the flank, a direct return hits a lone boss harder', () => {
	function trial(cards, side) {
		const { h, r, foe, cast, advance } = arena(cards, false, 'night');
		const boss = foe(166);
		boss.boss = true;
		cast();
		const up = foe(54, -129), down = foe(54, 129);
		advance(16, i => { if (i < 10) h.y += 4 * side; });
		assert.equal(row(h, r)[0][7] || 0, cards.includes('whirl') ? side : 0);
		advance(20);
		assert.equal(row(h, r), null);
		return [loss(boss), loss(up), loss(down)];
	}
	const direct = trial(['whirl'], 0);
	const up = trial(['whirl'], -1), down = trial(['whirl'], 1);
	assert.ok(direct[0] > up[0] && up[0] > 0);
	assert.ok(up[1] > 0 && !up[2] && !down[1] && down[2] > 0);
	assert.deepEqual(trial([], -1), direct);
	assert.deepEqual(trial(['tremor'], 1), direct);
});

test('#685 smith first arc contact triggers one terminal tremor, never stuns the boss or hurts an ally', () => {
	for (const withCard of [false, true]) {
		const { h, r, foe, cast, advance } = arena(withCard ? ['whirl', 'tremor'] : ['whirl'], true);
		const ally = r.heroes.get(2);
		ally.x = 100;
		ally.y = -31;
		const hp = ally.hp;
		const first = foe(102);
		cast();
		advance(11, i => { if (i < 9) h.y += 4; });
		const near = foe(100, -31), boss = foe(105, -45), outside = foe(100, -105);
		boss.boss = true;
		advance(5);
		assert.ok(loss(first) > 0);
		assert.equal(loss(near) > 0, withCard);
		assert.equal(near.stunT > r.time, withCard);
		assert.equal(loss(boss) > 0, withCard);
		assert.ok(!(boss.stunT > r.time));
		assert.equal(loss(outside), 0);
		advance(45);
		assert.equal(ally.hp, hp);
		assert.equal(ally.arsenalStats?.tremor, undefined);
		assert.equal(h.arsenalStats.tremor || 0, Number(withCard));
		assert.equal(r.fx.filter(f => f[0] === 'forgefx' && f[2] === 2).length, Number(withCard));
	}
});

test('#685 smith keeps the opposite throw, landing and powder without recursive casts', () => {
	const { h, r, foe, cast, advance } = arena(['teeth', 'special', 'whirl', 'tremor', 'blast', 'shutter', 'shutter', 'shutter']);
	const front = foe(120), rear = foe(-129), splash = foe(163, 57);
	cast();
	assert.equal(row(h, r).length, 2);
	advance(35, i => { if (i < 9) h.y += 4; });
	assert.ok(loss(front) && loss(rear) && loss(splash));
	assert.equal(h.arsenalStats.special, 1);
	assert.equal(h.arsenalStats.whirl, 1);
	assert.equal(h.arsenalStats.tremor, 1);
	assert.ok(h.arsenalStats.blast > 0);
	cast();
	cast();
	advance(90, i => { if (i < 9) h.y -= 4; });
	assert.equal(h.arsenalStats.main, 3);
	assert.equal(h.arsenalStats.shutter, 1);
	assert.ok(h.arsenalStats.tremor <= 3);
	assert.equal(row(h, r), null);
	const dmg = h.dmg;
	advance(75);
	assert.equal(h.dmg, dmg);
});

test('#685 smith cannot sweep across a teleport, a new finale or a lost life', () => {
	for (const change of ['warp', 'finale', 'down', 'offline', 'leave']) {
		const { r, h, foe, cast, advance } = arena(['whirl', 'tremor'], true);
		const e = foe(215);
		cast();
		assert.ok(row(h, r));
		if (change === 'warp') h.x = 620;
		if (change === 'finale') r.startFinale([...r.heroes.values()]);
		if (change === 'down') h.st = 1;
		if (change === 'offline') h.offline = true;
		if (change === 'leave') r.removePlayer(1);
		advance(1);
		assert.equal(row(h, r), null);
		h.st = 0;
		h.offline = false;
		advance(36);
		assert.equal(loss(e), 0);
	}
});

test('#685 smith stays out of earlier modes, including the previous forge', () => {
	for (const options of [{}, { smithy: true, forgeItems: true }]) {
		const room = new Room('PREV', () => {}, options);
		room.addPlayer(1, 'Smith', 'smith');
		assert.ok(room.start());
		const h = room.heroes.get(1), c = { room, h, id: 'orbit' };
		assert.equal(aim(c, h, 'main', 250), undefined);
		assert.equal(fire(c), false);
		assert.equal(row(h, room), null);
	}
});

test('#685 smith cards are fixed at launch, secondary spring throws never whirl', () => {
	const { h, r, foe, cast, advance } = arena(['spring']);
	const first = foe(182);
	cast();
	h.arsenal = gearOf(['spring', 'whirl', 'tremor']);
	advance(40, i => { if (i < 16) h.y += 5; });
	assert.ok(loss(first) > 0);
	assert.ok(h.arsenalStats.spring > 0);
	assert.equal(h.arsenalStats.whirl, undefined);
	const shots = row(h, r);
	assert.ok(shots?.length);
	assert.ok(shots.every(q => !(q[5] & 4) && !(q[5] & 16)));
	advance(50);
	assert.equal(row(h, r), null);
	assert.equal(h.arsenalStats.tremor, undefined);
});

test('#685 smith never floods spark events or stacks a reaction per target in a crowd', () => {
	const { h, r, foe, cast, advance } = arena(['whirl', 'tremor']);
	foe(165);
	cast();
	for (let i = 0; i < 80; i++) foe(50 + i, 20 + i % 5);
	advance(50, i => { if (i < 9) h.y += 4; });
	assert.ok(r.enemies.every(e => loss(e) > 0));
	assert.equal(h.arsenalStats.tremor, 1);
	assert.ok(r.fx.filter(f => f[0] === 'forgefx' && f[2] === 1).length <= 4);
	assert.equal(row(h, r), null);
});
