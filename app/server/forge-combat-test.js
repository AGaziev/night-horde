import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Room } from './game.js';
import { HEROES, TICK_HZ } from '../public/shared/content.js';
import { ITEM_IDS } from '../public/shared/forge-items.js';
import { SnapshotDecoder } from '../public/js/snapshot-codec.js';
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

test('#670 dash still pierces and refunds, but a sideways knock cannot feed an ally a brute', () => {
	for (const side of [-1, 1]) for (const exposed of [true, false]) {
		const { room, h } = arena('spearmaiden', ['back', 'fan'], true);
		const other = room.heroes.get(2);
		other.x = 142;
		other.y = (exposed ? 72 : -72) * side;
		const e = room.spawnEnemy('brute', [h, other], 1, [142, side * 12]);
		e.hp = e.maxHp = 1000;
		const before = other.hp;
		room.rebuildGrid();
		room.handle(h.pid, { t: 'dash', run: room.runLog.id, request: 1, expiresAt: Date.now() + 1000, x: 1, y: 0 });
		assert.ok(h.dash && e.hp < 1000);
		assert.equal(h.verb.stats.pierced, 1);
		assert.ok(h.verb.stats.refund > 0);
		if (exposed) assert.equal(e.y, 12 * side);
		else assert.ok(e.y * side > 12);
		room.tick(dt);
		assert.equal(other.hp, before);
	}
});

test('#670 a radial knock cannot move an enemy toward another player or consume its safe kick', () => {
	const { room, foe } = arena('knight', ['echo', 'wheel'], true);
	const ally = room.heroes.get(2);
	ally.x = 127;
	ally.y = 25;
	const e = foe(70, 0);
	room.knock(e, 0, 0, 50);
	assert.deepEqual([e.x, e.y], [70, 0]);
	room.knock(e, 70, 20, 50);
	assert.deepEqual([e.x, e.y], [70, -50]);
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

test('#670 one flask primes a target once while the remaining liquid still deals damage', () => {
	const { room, foe, cast, advance } = arena('alchemist', ['tar', 'spark', 'venom']);
	const e = foe(182, 0);
	cast();
	advance(.4);
	const after = e.hp;
	advance(1.7);
	assert.ok(e.hp < after);
	assert.equal(e.forgeMarks.get(1).poison.length, 1);
	assert.equal(e.forgeMarks.get(1).spark.length, 1);
	assert.ok(e.forgeMarks.get(1).tar > room.time);
	assert.equal(room.fx.filter(f => f[0] === 'buildring' && f[4] === 3).length, 0);
	cast();
	advance(.4);
	assert.equal(room.fx.filter(f => f[0] === 'buildring' && f[4] === 3).length, 1);
});

test('#670 overlapping laboratory pools wet the same ground without multiplying every damage tick', () => {
	const run = n => {
		const { foe, cast, advance } = arena('alchemist', []);
		const e = foe(182, 0);
		for (let i = 0; i < n; i++) cast();
		advance(.4);
		const before = e.hp;
		advance(.8);
		return before - e.hp;
	};
	const single = run(1);
	assert.ok(single > 0);
	assert.ok(Math.abs(run(6) - single) < .001);
});

test('#670 the alchemist’s imprint is not a second laboratory, puddle entrants can still be marked', () => {
	const { room, h, foe, cast, advance, id, w } = arena('alchemist', ['field', 'tar']);
	const e = foe(160, 0);
	cast();
	advance(.35);
	const z = room.puddles.find(z => z.tag === 'imprint');
	assert.equal(z.lab, false);
	const incoming = foe(e.x, e.y);
	advance(.4);
	assert.ok(incoming.forgeMarks.get(1).tar > room.time);
	assert.equal(room.puddles.filter(z => z.tag === 'imprint').length, 1);
	assert.equal(h.weapons.get(id), w);
});

test('#670 damage snapshots use the real weapon radius after taking width', () => {
	for (const hero of ['smith', 'herald']) {
		const { h, room } = arena(hero, ['width']);
		const snapshots = [];
		room.send = (_, msg, json) => {
			if (msg.t === 's') snapshots.push(new SnapshotDecoder().decode(JSON.parse(json)));
		};
		room.snapshot();
		assert.equal(snapshots[0].p[0][12][0][6], Math.round(h.mods.areaMul * 1350));
	}
});

test('#670 overlapping imprints cover more ground but do not multiply damage on one target', () => {
	const { room, foe, cast, advance } = arena('ranger', ['field', 'fan', 'width']);
	for (const i of [-1, 0, 1]) foe(150, i * 31);
	cast();
	advance(.55);
	const fields = room.puddles.filter(z => z.tag === 'imprint');
	assert.equal(fields.length, 3);
	const target = foe(150, 0);
	const start = target.hp;
	advance(.42);
	assert.ok(target.hp < start);
	assert.ok(start - target.hp <= fields[0].dmg + .001);
});

test('#670 shackles survive physical follow-up hits and release the target before another root', () => {
	for (const hero of ['knight', 'ranger', 'herald', 'stormcaller', 'smith', 'spearmaiden']) {
		const { room, foe, cast, advance } = arena(hero, ['lock', 'fan', 'wheel', 'stand']);
		const e = foe(65, 0);
		room.knock = () => {};
		for (let i = 0; i < 3; i++) { cast(); advance(.2); }
		assert.ok(e.rootT >= room.time + 1.35, hero);
		assert.equal(e.rootOwner.pid, 1);
		assert.ok(!e.frozenT);
		const end = e.rootT;
		for (let i = 0; i < 11; i++) { cast(); advance(.2); }
		assert.equal(e.rootT, end, hero);
		assert.ok(e.rootT < room.time);
		assert.equal(room.reactN.shatter ?? 0, 0);
		advance(1);
		for (let i = 0; i < 3; i++) { cast(); advance(.2); }
		assert.ok(e.rootT > room.time);
	}
});

test('#670 shackles respect bosses and share the control cooldown across the party', () => {
	const { room, foe, cast, advance } = arena('stormcaller', ['lock'], true);
	const ally = room.heroes.get(2);
	ally.x = ally.y = 0;
	ally.smithy.items = ['lock'];
	const e = foe(150, 0), boss = foe(167, 0);
	boss.boss = true;
	for (let i = 0; i < 3; i++) { cast(); advance(.2); }
	const end = e.rootT;
	assert.ok(end > room.time);
	assert.equal(boss.rootT, 0);
	for (let i = 0; i < 5; i++) {
		ally.weapons.get('bolt').t = 0;
		room.updateWeapon(ally, 'bolt', ally.weapons.get('bolt'), dt);
		advance(.25);
	}
	assert.equal(e.rootT, end);
	assert.equal(boss.rootT, 0);
});

test('#670 neighbouring deaths never multiply splash on a single victim in the same tick', () => {
	const run = count => {
		const { room, foe, cast, advance } = arena('spearmaiden', ['chain', 'frost']);
		for (let i = 0; i < count; i++) foe(160, 0, 1);
		cast();
		const target = foe(160, 49);
		advance(.55);
		assert.ok(room.kills >= count);
		return target.maxHp - target.hp;
	};
	const single = run(1);
	assert.ok(single > 0);
	assert.equal(run(9), single);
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
