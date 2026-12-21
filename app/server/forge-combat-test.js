import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Room } from './game.js';
import { HEROES, TICK_HZ } from '../public/shared/content.js';
import { ITEM_IDS } from '../public/shared/forge-items.js';
import { tickForgeEffects } from './forge-effects.js';

const dt = 1 / TICK_HZ;
function arena(hero, items, ally = false) {
	const room = new Room('ITEM', () => {}, { smithy: true, forgeItems: true });
	room.addPlayer(1, 'Hero', hero);
	if (ally) room.addPlayer(2, 'Ally', 'witch');
	room.start();
	room.time = 10;
	room.enemies.length = room.fx.length = 0;
	room.breakAround = () => {};
	const h = room.heroes.get(1);
	h.x = h.y = 0;
	h.smithy.items = [...items];
	h.smithy.stage = items.length;
	const id = HEROES[hero].weapon, w = h.weapons.get(id);
	const foe = (x, y, hp = 1e6) => {
		const e = room.spawnEnemy('ghoul', [h], 1, [x, y]);
		e.hp = e.maxHp = hp;
		room.rebuildGrid();
		return e;
	};
	const cast = () => { w.t = 0; room.updateWeapon(h, id, w, dt); };
	function advance(seconds, move = null) {
		for (let i = 0; i < Math.round(seconds * TICK_HZ); i++) {
			room.time += dt;
			room.tickNo++;
			move?.();
			room.rebuildGrid();
			room.updateProjectiles(dt);
			room.updateBlasts();
			room.updateTimers();
			room.updatePuddles(dt);
			tickForgeEffects(room);
		}
	}
	return { room, h, id, w, foe, cast, advance };
}

test('#670 eight weapons can use all sixteen items without changing their identity', () => {
	for (const hero in HEROES) for (const id of ITEM_IDS) {
		const { h, foe, cast, advance, room } = arena(hero, [id]);
		for (let i = 0; i < 10; i++) foe(62 * Math.cos(i * .6), 62 * Math.sin(i * .6));
		cast();
		advance(2);
		assert.deepEqual([...h.weapons.keys()], [HEROES[hero].weapon]);
		assert.ok(Number.isFinite(h.dmg) && h.dmg > 0, hero + ' ' + id);
		assert.ok(room.enemies.every(e => Number.isFinite(e.hp)));
	}
});

test('#670 storm branches deal direct damage but share one stack on each enemy per pass', () => {
	const { foe, cast, advance, room } = arena('stormcaller', ['fan', 'spark', 'venom', 'lock', 'tar', 'field', 'cord']);
	const e = foe(170, 0);
	cast();
	advance(.16);
	const s = e.forgeMarks.get(1);
	assert.ok(s.tar > room.time);
	assert.equal(s.spark.length, 1);
	assert.equal(s.poison.length, 1);
	assert.ok(!e.frozenT);
	assert.equal(room.puddles.filter(z => z.tag === 'imprint').length, 1);
	assert.equal(room.fx.filter(f => f[0] === 'zap').length, 3);
});

test('#670 a spear that returns detonates on the live target, never on the hero or through an ally', () => {
	const { room, h, cast, advance, foe } = arena('spearmaiden', ['back', 'tar'], true);
	const e = foe(140, 0);
	const ally = room.heroes.get(2);
	ally.x = 190;
	ally.y = 0;
	const kicks = [];
	room.knock = (...args) => kicks.push(args);
	cast();
	advance(.24);
	assert.ok(e.forgeMarks.get(1).tar > room.time);
	e.x = 106;
	advance(1.3);
	const explosions = room.fx.filter(f => f[0] === 'buildring' && f[4] === 3);
	assert.equal(explosions.length, 1);
	assert.deepEqual(explosions[0].slice(1, 3), [106, 0]);
	assert.equal(kicks.length, 0);
	assert.equal(h.x, 0);
});

test('#670 independent owners do not spend one another’s tar, and in-flight shots keep their items', () => {
	const { room, h, cast, advance, foe } = arena('spearmaiden', ['tar'], true);
	const ally = room.heroes.get(2);
	ally.x = ally.y = 0;
	ally.smithy.items = ['tar'];
	const e = foe(155, 0);
	cast();
	h.smithy.items.push('venom');
	ally.weapons.get('bolt').t = 0;
	room.updateWeapon(ally, 'bolt', ally.weapons.get('bolt'), dt);
	advance(.8);
	assert.ok(e.forgeMarks.get(1).tar > room.time && e.forgeMarks.get(2).tar > room.time);
	assert.equal(e.forgeMarks.get(1).poison?.length ?? 0, 0);
	assert.equal(room.fx.filter(f => f[0] === 'buildring' && f[4] === 3).length, 0);
});

test('#670 an entire volley including its echoes seeds at most three distinct fields, which cannot make any more', () => {
	const { room, foe, cast, advance } = arena('ranger', ['fan', 'echo', 'field', 'back', 'venom', 'tar', 'spark', 'chain']);
	for (let i = -4; i <= 4; i++) foe(170 * Math.cos(i * .21), 170 * Math.sin(i * .21));
	cast();
	advance(1.5);
	const fields = room.puddles.filter(z => z.tag === 'imprint');
	assert.equal(fields.length, 3);
	assert.equal(new Set(fields.map(z => z.x + '/' + z.y)).size, 3);
	advance(7);
	assert.equal(room.puddles.length, 0);
	assert.equal(room.timers.length, 0);
	assert.equal(room.projectiles.length, 0);
});

test('#670 a moving string cuts each new enemy once without displacing it', () => {
	const { h, foe, cast, advance } = arena('spearmaiden', ['cord', 'frost']);
	foe(200, 0);
	cast();
	advance(.65);
	const e = foe(100, 64);
	h.y = 128;
	advance(.2);
	assert.ok(e.hp < e.maxHp);
	const hp = e.hp;
	assert.ok(e.slowT > 0);
	advance(.6);
	assert.equal(e.hp, hp);
	assert.deepEqual([e.x, e.y], [100, 64]);
});

test('#670 stand and boots reward different movement and clock accelerates the second shot', () => {
	const tempo = (items, idle) => {
		const { h, room, foe, cast, w, id } = arena('spearmaiden', items);
		h.movedT = room.time - idle;
		foe(250, 0);
		cast();
		const echo = room.timers[0]?.t - room.time;
		// Measure actual time to the next release, including changes in stance while recharging.
		for (let tick = 1; tick < TICK_HZ * 5; tick++) {
			room.time += dt;
			if (!idle) h.movedT = room.time;
			const before = w.t;
			room.updateWeapon(h, id, w, dt);
			if (w.t > before) return [tick, echo];
		}
		throw new Error('Second attack was never released');
	};
	const [plain] = tempo([], 0);
	assert.ok(tempo(['stand'], 1)[0] < tempo(['stand'], 0)[0]);
	assert.ok(tempo(['boots'], 0)[0] < tempo(['boots'], 1)[0]);
	assert.ok(tempo(['boots'], 1)[0] > plain);
	assert.ok(tempo(['echo', 'clock', 'boots'], 0)[1] < tempo(['echo', 'boots'], 0)[1]);
});
