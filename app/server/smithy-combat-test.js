// #662. Exercise real casts and projectile, timer and puddle updates at the game's fixed step.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Room } from './game.js';
import { HEROES, TICK_HZ } from '../public/shared/content.js';

const dt = 1 / TICK_HZ;

function field(hero, pair, forge = {}, ally = false) {
	const room = new Room('CAST', () => {}, { smithy: true });
	room.addPlayer(1, 'Tester', hero);
	if (ally) room.addPlayer(2, 'Ally', 'witch');
	room.start();
	room.time = 10;
	room.enemies.length = room.fx.length = 0;
	room.breakAround = () => {};
	const h = room.heroes.get(1);
	h.x = h.y = 0;
	h.smithy = { ...h.smithy, stage: pair.length, pair, ...forge };
	const id = HEROES[hero].weapon, w = h.weapons.get(id);
	w.t = 0;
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
		}
	}
	return { room, h, id, w, foe, cast, advance };
}

test('Призма → Серп sends out two diverging tips that track the moving hand on return', () => {
	const { room, h, foe, cast, advance } = field('spearmaiden', ['prism', 'sickle']);
	foe(210, 0);
	cast();
	let fork, back;
	advance(2, () => {
		const [a, b] = room.projectiles;
		if (!b) return;
		if (a.vx > 0 && b.vx > 0 && a.vy * b.vy < 0) fork = true;
		if (a.vx < 0 && b.vx < 0 && a.vy > 0 && b.vy > 0) back = true;
		h.y = 130;
	});
	assert.ok(fork, 'two outgoing tips');
	assert.ok(back, 'both tips steer toward the new position');
	assert.equal(room.projectiles.length, 0);
});

test('Серп → Призма stays single until the return, then branches on its way back', () => {
	const { room, h, foe, cast, advance } = field('spearmaiden', ['sickle', 'prism']);
	foe(210, 0);
	cast();
	assert.equal(room.projectiles.length, 1);
	let turned, fork;
	advance(2, () => {
		const [a, b] = room.projectiles;
		if (a?.vx < 0 && !b) turned = true;
		if (!b || fork) return;
		assert.ok(turned, 'the single throw already turned');
		assert.ok(a.vx < 0 && b.vx < 0 && a.vy * b.vy < 0, 'fork points back');
		fork = true;
	});
	assert.ok(fork, 'a visible fork on the return');
	assert.deepEqual([h.x, h.y], [0, 0]);
});

const changes = ['prism', 'sickle', 'frost', 'bomb'];
const pairs = changes.flatMap(a => changes.filter(b => b !== a).map(b => [a, b]));

// Dense, stationary test grid with an armoured captain to the east. Record the *addresses*
// of real hits including repeats. A new picture or a higher damage number alone cannot pass.
function pattern(hero, pair, forge) {
	const { room, h, id, w, cast, advance } = field(hero, pair, forge);
	h.verb.off = true;
	h.movedT = room.time;
	h.mvx = 0;
	h.mvy = 1;
	w.lvl = 5;
	for (let x = -230; x <= 300; x += 38) for (let y = -230; y <= 230; y += 38) {
		const e = room.spawnEnemy('ghoul', [h], 1, [x, y]);
		e.hp = e.maxHp = x === 150 && y === -2 ? 2e7 : 1e7;
	}
	room.rebuildGrid();
	const hits = [], hurt = room.hurtEnemy.bind(room);
	room.hurtEnemy = (e, dmg, owner, src) => {
		assert.ok(Number.isFinite(dmg) && dmg > 0);
		if (src.weapon === id) hits.push(e.id);
		return hurt(e, dmg, owner, src);
	};
	cast();
	advance(2.5, () => { h.movedT = room.time; });
	assert.ok(hits.length && h.dmgBy[id] > 0, hero + ' ' + pair);
	assert.equal(room.timers.length, 0);
	assert.deepEqual([...h.weapons.keys()], [id]);
	return hits.sort((a, b) => a - b).join(',');
}

test('8 × 12: reversing a pair changes the location or repetition of real native hits', () => {
	const failures = [];
	for (const hero of Object.keys(HEROES)) {
		const seen = new Map();
		for (const pair of pairs) {
			const marks = pattern(hero, pair);
			if (seen.has(marks)) failures.push(hero + ' ' + seen.get(marks) + ' = ' + pair);
			seen.set(marks, pair);
		}
	}
	assert.deepEqual(failures, []);
});

test('8 × 12: hunting a captain and covering a step cut different paths', () => {
	const failures = [];
	for (const hero of Object.keys(HEROES)) {
		for (const pair of pairs) {
			if (pattern(hero, pair, { technique: 'hunt' }) === pattern(hero, pair, { technique: 'guard' })) {
				failures.push(hero + ' ' + pair);
			}
		}
	}
	assert.deepEqual(failures, []);
});

test('each temper changes the reach of the chosen property, either first or last', () => {
	const same = [];
	for (const hero of Object.keys(HEROES)) for (const pair of pairs) {
		const plain = pattern(hero, pair);
		for (const temper of pair) {
			if (pattern(hero, pair, { temper }) === plain) same.push(hero + ' ' + pair + ' ' + temper);
		}
	}
	assert.deepEqual(same, []);
});

test('one cast owns its recipe through a replacement and a change of power', () => {
	const { h, room, foe, cast, advance } = field('spearmaiden', ['prism', 'bomb']);
	foe(280, 0);
	cast();
	h.smithy.pair = ['frost', 'sickle'];
	h.smithy.temper = 'prism';
	h.smithy.mastery = 'double';
	h.mods.dmgMul *= 100;
	advance(2);
	assert.equal(room.fx.filter(e => e[0] === 'boom').length, 2);
	assert.equal(room.fx.filter(e => e[0] === 'frost').length, 0);
	assert.ok(h.dmg < 1000, 'no retroactive amplification');
	assert.equal(room.projectiles.length + room.timers.length, 0);
});

test('Смена порядка alternates attacks, Двойная закалка retains both temperatures', () => {
	const setup = mastery => {
		const f = field('spearmaiden', ['prism', 'bomb'], { stage: 5, temper: 'prism', mastery });
		f.foe(150, 0, 1e8);
		return () => {
			f.room.fx.length = 0;
			f.cast();
			f.advance(2);
			assert.deepEqual(f.h.smithy.pair, ['prism', 'bomb']);
			return f.room.fx.filter(e => e[0] === 'boom').map(e => e[3]);
		};
	};
	const reverse = setup('reverse'), both = setup('double');
	const first = reverse(), second = reverse(), third = reverse(), hot = both();
	assert.deepEqual([first.length, second.length, third.length], [3, 1, 3]);
	assert.equal(hot.length, 3);
	assert.ok(hot.every(r => r > first[0]));
	assert.deepEqual(both(), hot);
});

test('Иней holds longer when tempered, Петарда detonates after a fuse', () => {
	const elapsed = temper => {
		const { room, foe, cast, advance } = field('herald', ['frost', 'bomb'], { temper });
		const e = foe(40, 0);
		cast();
		advance(0.25);
		assert.ok(e.frozenT > room.time);
		assert.ok(!room.fx.some(ev => ev[0] === 'boom'));
		const left = e.frozenT - room.time;
		advance(0.7);
		assert.ok(room.fx.some(ev => ev[0] === 'boom'));
		return left;
	};
	assert.ok(elapsed('frost') > elapsed('bomb'));
});

test('Таран pierces progressively harder, refunds dash and only knocks outwards', () => {
	const { room, h, foe, cast, advance } = field('spearmaiden', ['sickle']);
	const line = [60, 120, 180].map(x => foe(x, 0));
	h.verb.dashAt = room.time;
	h.dashReadyAt = room.time + 8;
	h.dashCooldown = 8;
	cast();
	advance(0.27);
	const dmg = line.map(e => e.maxHp - e.hp);
	assert.ok(dmg[0] > 0 && dmg[1] > dmg[0] && dmg[2] > dmg[1]);
	assert.ok(h.dashCooldown < 8);
	const pushed = line.map(e => e.x);
	assert.ok(pushed.every((x, i) => x > (i + 1) * 60));
	advance(1.7);
	assert.deepEqual(line.map(e => e.x), pushed);
	assert.deepEqual([h.x, h.y], [0, 0]);
});

test('an ally crossing a lane is never fed enemies by the outward or returning spear', () => {
	for (const pair of pairs) {
		const { room, h, foe, cast, advance } = field('spearmaiden', pair, { mastery: 'double', temper: pair[0] }, true);
		const ally = room.heroes.get(2);
		ally.x = 280;
		ally.y = 0;
		const e = foe(135, 0);
		cast();
		advance(2);
		assert.ok(e.hp < e.maxHp);
		assert.deepEqual([e.x, e.y, ally.x, ally.y, h.x, h.y], [135, 0, 280, 0, 0, 0], pair.join('/'));
	}
});

test('all 8 × 12 native builds damage a vulnerable Lord and respect his invulnerable entrance', () => {
	for (const hero of Object.keys(HEROES)) for (const pair of pairs) {
		const { room, w, h, id, cast, advance } = field(hero, pair, { stage: 5, technique: 'hunt', temper: pair[0], mastery: 'double' });
		w.lvl = 5;
		const lord = room.finaleLord([h], 4);
		lord.x = 94;
		lord.y = 0;
		room.rebuildGrid();
		cast();
		advance(0.7);
		assert.equal(lord.hp, lord.maxHp);
		advance(1.2);
		cast();
		advance(1.5);
		assert.ok(lord.hp < lord.maxHp && lord.by.get(h.pid) > 0 && h.dmgBy[id] > 0, hero + ' ' + pair);
		assert.ok(lord.hp >= lord.maxHp * 0.66 - 1e-6, 'phase floor');
	}
});
