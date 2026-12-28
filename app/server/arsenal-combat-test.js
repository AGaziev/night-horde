import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Room } from './game.js';
import { HEROES, TICK_HZ } from '../public/shared/content.js';
import { GUARD, gearOf, specs, options } from '../public/shared/arsenal.js';
import { arsenalIncoming, arsenalRow, tickArsenal } from './arsenal-combat.js';
import { smithyAction } from './smithy.js';
import { colourLabs, heroVerbTick } from './hero-verbs.js';

const dt = 1 / TICK_HZ;
function arena(hero, ids = [], party = false) {
	const room = new Room('GRIP', () => {}, { smithy: true, forgeItems: true, forgeLevels: true });
	room.addPlayer(1, 'Hero', hero);
	const size = typeof party === 'number' ? party : party ? 2 : 1;
	for (let id = 2; id <= size; id++) room.addPlayer(id, 'Ally' + id, 'knight');
	assert.ok(room.start());
	room.time = 10;
	room.enemies.length = room.fx.length = 0;
	room.breakAround = () => {};
	const h = room.heroes.get(1);
	h.x = h.y = 0;
	h.smithy.items = [...ids];
	h.smithy.stage = ids.length;
	h.arsenal = gearOf(ids);
	room.recalcMods(h);
	const id = HEROES[hero].weapon,
		w = h.weapons.get(id);
	w.t = 0;
	const foe = (x, y = 0, hp = 1e6) => {
		const e = room.spawnEnemy('ghoul', [h], 1, [x, y]);
		e.hp = e.maxHp = hp;
		room.rebuildGrid();
		return e;
	};
	const fire = () => room.updateWeapon(h, id, w, dt);
	const cast = () => {
		w.t = 0;
		fire();
	};
	function advance(ticks, before = null, verbs = false) {
		for (let i = 0; i < ticks; i++) {
			room.time += dt;
			room.tickNo++;
			before?.(i);
			room.rebuildGrid();
			if (verbs) heroVerbTick(room, h, dt);
			room.updateProjectiles(dt);
			room.updateBlasts();
			room.updateTimers();
			room.updatePuddles(dt);
			tickArsenal(room, dt);
		}
	}
	return { room, h, foe, cast, fire, advance };
}

test('#672 both personal alterations change the attack of each of the eight heroes', () => {
	for (const hero in HEROES) {
		const damage = [];
		for (const extra of [[], ['teeth'], ['special']]) {
			const { room, h, cast, foe, advance } = arena(hero, extra);
			for (const [x, y] of [
				[60, 0],
				[80, 40],
				[80, -40],
				[110, 0],
				[148, 0],
				[171, 0],
				[245, 0],
				[60, 69],
				[60, -69],
				[-70, 0],
				[-60, -30],
			])
				foe(x, y);
			cast();
			advance(
				115,
				i => {
					if (i >= 9 && i < 19 && hero === 'ranger') h.y += 5;
				},
				true
			);
			assert.deepEqual([...h.weapons.keys()], [HEROES[hero].weapon]);
			assert.ok(Number.isFinite(h.dmg) && h.dmg > 0, hero);
			assert.ok(
				room.enemies.every(e => Number.isFinite(e.hp)),
				hero
			);
			if (extra.length) assert.notEqual(h.dmg, damage[0], hero + ' ' + extra);
			damage.push(h.dmg);
		}
	}
});

test('#672 close-range weapons aim at the part of a large target inside their reach', () => {
	for (const hero of ['knight', 'herald', 'smith']) {
		const { foe, cast, advance, h } = arena(hero);
		const r = specs(hero, h.arsenal).range + (hero === 'smith' ? 105 : 0),
			target = foe(r + 42);
		target.r = 40;
		cast();
		advance(2);
		assert.equal(h.dmg, 0, hero);
		assert.equal(h.arsenalStats?.main, undefined);
		target.x = r + 18;
		advance(1);
		cast();
		assert.equal(h.arsenalStats.main, 1, hero);
		// Real travel time of the thrown hammer and the moving bell front.
		advance(18);
		assert.ok(target.hp < target.maxHp, hero);
	}
	const { h, foe, cast, advance } = arena('knight', ['special']);
	const target = foe(specs('knight', h.arsenal).range + 120);
	cast();
	advance(7);
	assert.ok(target.hp < target.maxHp);
});

test('#866 родное оружие достаёт второго босса, когда толпа стоит с другой стороны', () => {
	for (const hero of Object.keys(HEROES)) {
		const { room, h, foe, cast, advance } = arena(hero);
		const boss = room.spawnBoss('brood', [h], 1);
		boss.x = 135;
		boss.y = 0;
		for (let i = 0; i < 8; i++) foe(-25 - 4 * i, 5 * i);
		cast();
		advance(60);
		assert.ok(boss.hp < boss.maxHp, hero);
	}
});

test('#866 заточка сразу усиливает удар клинка по живому боссу', () => {
	const { room, h, cast, advance } = arena('knight');
	const boss = room.spawnBoss('ram', [h], 1);
	boss.x = 90;
	boss.y = 0;
	const maxHp = boss.maxHp;
	room.rebuildGrid();
	function strike() {
		const hp = boss.hp;
		cast();
		advance(9);
		return hp - boss.hp;
	}
	const blade = specs(h.hero, h.arsenal).harm * 1.07;
	for (let i = 0; i < 3; i++) assert.ok(Math.abs(strike() - blade) < 1e-8);
	h.level++;
	h.smithyChoice = { id: 'card', options: ['edge'] };
	smithyAction(room, h.pid, { t: 'smithy', id: 'card', i: 0 });
	assert.equal(h.arsenal.edge, 1);
	for (let i = 0; i < 3; i++) assert.ok(Math.abs(strike() - blade * 1.12) < 1e-8);
	assert.equal(boss.maxHp, maxHp);
});

test('#866 болт попадает в заслон, а далёкий босс не отвлекает от ближней цели', () => {
	for (const x of [300, 900]) {
		const { room, h, foe, cast, advance } = arena('witch');
		const boss = room.spawnBoss('ram', [h], 2);
		boss.x = x;
		boss.y = 0;
		const blocker = foe(x === 300 ? 80 : -80);
		cast();
		advance(60);
		assert.ok(blocker.hp < blocker.maxHp);
		assert.equal(boss.hp, boss.maxHp);
	}
});

test('#672 fractional cooldowns survive 30 Hz ticks and the double casts on the same tick', () => {
	for (const hero of ['witch', 'ranger']) {
		const counts = [];
		for (const rank of [2, 3]) {
			const { h, foe, advance, fire } = arena(hero, ['fly', 'fly', ...Array(rank).fill('ratchet')]);
			foe(90);
			advance(30 * TICK_HZ, fire);
			const actual = h.arsenalStats.main;
			assert.equal(actual, Math.ceil(30 * specs(hero, h.arsenal).rate), hero);
			if (hero === 'witch') assert.equal(h.arsenalStats.echo, actual);
			counts.push(actual);
		}
		assert.ok(counts[1] > counts[0], hero);
	}
	const { h, foe, advance, fire } = arena('witch');
	foe(90);
	advance(30 * TICK_HZ, fire);
	assert.equal(h.arsenalStats.main, 53);
	assert.equal(h.arsenalStats.echo, 53);
});

for (const [start, end] of [[4, 5], [5, 4]]) {
	test(`#675 Раскат и Угли после перехода ${start} → ${end} сохраняют урон исходного состава`, () => {
		function strike(finalSize) {
			const { room, h, foe, cast, advance } = arena('stormcaller', ['special', 'ash'], start);
			h.mods.critChance = 0;
			foe(40);
			foe(120);
			const weak = foe(200, 0, 110), neighbour = foe(225, 0, 1000);
			cast();
			assert.ok(weak.hp > 0 && weak.hp < weak.maxHp);
			assert.equal(neighbour.hp, neighbour.maxHp);
			const bolt = weak.maxHp - weak.hp;
			if (finalSize > start) assert.equal(room.beginLateJoin(5, 'Ally5', 'knight'), null);
			if (finalSize < start) room.removePlayer(5);
			assert.equal(room.heroes.size, finalSize);

			const beforeThunder = neighbour.hp;
			advance(12); // 0,4 с до Раската
			assert.ok(weak.dead);
			const thunder = beforeThunder - neighbour.hp;
			assert.ok(Math.abs(thunder - bolt * 0.74) < 1e-8);
			const beforeAsh = neighbour.hp;
			advance(4);
			assert.equal(h.arsenalStats.ash, 1);
			const ash = beforeAsh - neighbour.hp;
			if (finalSize === start) assert.ok(Math.abs(ash - bolt * 0.24) < 1e-8);
			neighbour.hp = 1;
			advance(16); // второй тик убивает соседа, затем исполняются отложенные эффекты
			assert.ok(neighbour.dead);
			assert.equal(h.arsenalStats.ash, 1);
			return ash;
		}
		const control = strike(start);
		const changed = strike(end);
		assert.ok(Math.abs(changed - control) < 1e-8, `первый тик: ${changed}, при постоянном составе: ${control}`);
	});
}

test('#672 embers are never laboratories and cannot evict a real mixture', () => {
	const { h, room, foe, cast, advance } = arena('alchemist', ['ash', 'special']);
	for (let i = 0; i < 8; i++) foe(180 + 5 * i, 0, 1);
	cast();
	advance(15, null, true);
	const hot = room.puddles.filter(z => z.tag === 'embers');
	assert.equal(hot.length, 8);
	assert.ok(hot.every(z => z.lab === false && z.life <= 1.7 && !z.slow));
	assert.deepEqual(
		h.verb.labs.map(z => z.tag),
		['mixture']
	);
	advance(50, null, true);
	assert.equal(room.puddles.filter(z => z.tag === 'embers').length, 0);
	assert.ok(h.verb.labs[0].life > 0);
});

test('#842: сервер выдаёт отдельные вспышки огненной лужи и «Кипения»', () => {
	const { room, h, foe, cast, advance } = arena('alchemist', ['special'], 5);
	const target = foe(120);
	cast();
	advance(15, null, true);
	const [pool] = h.verb.labs;
	assert.ok(pool.life > 0);
	const expected = ['buildring', Math.round(pool.x), Math.round(pool.y), Math.round(pool.r), 3];
	colourLabs(room, target, { tags: ['fire'] });
	assert.equal(pool.elem, 'fire');
	assert.deepEqual(room.fx.at(-1), expected);
	room.fx.length = 0;
	advance(Math.ceil(pool.life * TICK_HZ) + 1);
	assert.ok(h.arsenalStats.special > 0);
	assert.deepEqual(room.fx.filter(ev => ev[0] === 'buildring'), [expected]);
});

test('#672 the same level-two powder supports three different movement decisions', () => {
	for (const first of [0, 1, 2]) {
		const ids = [];
		for (const i of [first, 0, 2]) ids.push(options('spearmaiden', ids, 7)[i]);
		assert.equal(ids[1], 'blast');
		const { room, h, foe, cast, advance } = arena('spearmaiden', ids);
		const e = foe(185);
		e.boss = true;
		advance(1);
		cast();
		advance(16);
		assert.equal(h.arsenalStats.blast, undefined);
		if (first === 0) {
			assert.equal(h.arsenalStats.cord, undefined);
			advance(6, () => (h.y += 5));
			assert.equal(h.arsenalStats.cord, 1);
			advance(6);
			assert.equal(h.arsenalStats.spindle, 1);
		} else if (first === 1) {
			advance(26, () => (h.y += 5));
			assert.equal(arsenalRow(h)[0], 2);
			advance(5);
			assert.equal(h.arsenalStats.spring, undefined);
			advance(18);
			assert.equal(h.arsenalStats.spring, 2);
			assert.equal(arsenalRow(h)[0], 0);
		} else {
			advance(1);
			assert.equal(arsenalRow(h)[2], 1);
			advance(16, () => (h.y += 5));
			assert.equal(arsenalRow(h)[2], 2);
			cast();
			advance(16);
			assert.equal(h.arsenalStats.flag, 1);
		}
		const blasts = room.fx.filter(f => f[0] === 'buildring' && f[5] === 2);
		assert.ok(blasts.length > 0, ids[0]);
		assert.equal(blasts.length, h.arsenalStats.blast);
		assert.ok(
			blasts.every(f => f[1] === 185 && f[2] === 0 && f[3] === 55 && f[4] === 3),
			ids[0]
		);
		assert.deepEqual([e.x, e.y], [185, 0]);
	}
});

test('#672 a flag charges one shield from eight different targets and never pulls them', () => {
	const { room, h, foe, advance } = arena('spearmaiden', ['flag', 'blast', 'two']);
	advance(18);
	advance(40, () => (h.x += 5));
	const outside = foe(84, 58);
	const targets = Array.from({ length: GUARD }, (_, i) => foe(20 * (i + 1)));
	advance(1);
	assert.equal(arsenalRow(h)[1], GUARD);
	assert.equal(outside.hp, outside.maxHp);
	assert.ok(targets.every((e, i) => e.x === 20 * (i + 1) && e.y === 0 && e.hp < e.maxHp));
	const hp = h.hp;
	room.hurtPlayer(h, 33, 'boss:dash');
	assert.equal(h.hp, hp);
	advance(20);
	assert.equal(arsenalRow(h)[1], 0);
	h.iframes = 0;
	room.hurtPlayer(h, 33, 'boss:dash');
	assert.ok(h.hp < hp);
});

test('#672 a return cuts through the first victim, collects one crystal and never recursively explodes', () => {
	const { room, h, foe, cast, advance } = arena('spearmaiden', ['cord', 'blast', 'scythe', 'spool']);
	const e = foe(215);
	e.boss = true;
	room.dropGem(146, 0, 1);
	cast();
	advance(39);
	assert.equal(h.arsenalStats.scythe, 1);
	assert.equal(h.arsenalStats.blast, 1);
	assert.equal(e.x, 215);
	assert.equal(room.gems[0]?.caught, h);
	room.updateGems(dt, [h]);
	assert.equal(room.gems.length, 0);
	const xp = h.xp;
	room.updateGems(dt, [h]);
	assert.equal(h.xp, xp);
	advance(90);
	assert.equal(h.arsenalStats.blast, 1);
	assert.equal(h.arsenalStats.scythe, 1);
});

test('#672 powder belongs to the player who applied it and dead players cannot fire a delayed copy', () => {
	const { room, h, foe, cast, advance } = arena('spearmaiden', ['cord', 'blast', 'scythe'], true);
	const ally = room.heroes.get(2);
	ally.arsenal = { blast: 1 };
	ally.x = ally.y = 0;
	const target = foe(90);
	target.boss = true;
	cast();
	advance(6);
	const w = ally.weapons.get(ally.startWeapon);
	w.t = 0;
	room.updateWeapon(ally, ally.startWeapon, w, dt);
	advance(5);
	assert.equal(target.arsenalMarks.size, 2);
	assert.ok([...target.arsenalMarks.values()].every(s => s.mark > room.time));
	h.st = 1;
	advance(30);
	assert.ok(!h.arsenalStats.scythe && !ally.arsenalStats.blast && !h.arsenalStats.blast);
	assert.equal(h.arsenalState, null);
});

test('#672 wave protection applies before armour and only to a wave source', () => {
	const wave = { stormcaller: 0.6, witch: 0.67, ranger: 0.67, alchemist: 0.67, spearmaiden: 0.85 };
	for (const hero in HEROES) {
		for (const from of [
			'ghoul',
			'sniper:shot',
			'bloater:blast',
			'boss:dash',
			'twinhalf',
			'elite:blast',
			'outpost',
			'other',
		]) {
			const { room, h } = arena(hero);
			const multiplier = ['ghoul', 'sniper:shot', 'bloater:blast'].includes(from) ? (wave[hero] ?? 1) : 1;
			const lost = 20 * multiplier * h.trait.dmgTaken - h.mods.armor - h.guard;
			const before = h.hp;
			room.hurtPlayer(h, 20, from);
			assert.ok(Math.abs(before - h.hp - lost) < 1e-8, hero + ' ' + from + ' ' + (before - h.hp) + ' vs ' + lost);
		}
	}
	const duo = arena('stormcaller', [], true);
	duo.room.heroes.get(2).st = 1;
	const hp = duo.h.hp;
	duo.room.hurtPlayer(duo.h, 20, 'ghoul');
	assert.ok(Math.abs(hp - duo.h.hp - (20 * 0.54 * duo.h.trait.dmgTaken - duo.h.mods.armor)) < 1e-8);
	const { room, h } = arena('stormcaller');
	h.ward = 1;
	const prevented = 12 * h.trait.dmgTaken - h.mods.armor - h.guard;
	room.hurtPlayer(h, 20, 'spitter:shot');
	assert.equal(h.support.blocked, prevented);
	assert.equal(h.hp, h.maxHp);
});

test('#672 intermediate bosses in small groups only, independent of surviving players', () => {
	const soft = ['stormcaller', 'witch', 'ranger', 'alchemist', 'spearmaiden'];
	const sources = ['brood', 'ram:dash', 'twin', 'twinhalf', 'gunner:shot', 'boss', 'boss:dash', 'elite:blast', 'outpost'];
	for (const hero in HEROES) {
		for (const size of [1, 2, 3, 4, 5, 6, 7, 8]) {
			for (const from of sources) {
				const affected =
					soft.includes(hero) &&
					size >= 2 &&
					size <= 4 &&
					['brood', 'ram:dash', 'twin', 'twinhalf', 'gunner:shot'].includes(from);
				assert.equal(arsenalIncoming(hero, from, size), affected ? 0.85 : 1, [hero, size, from].join(' '));
			}
		}
	}
	const { room, h } = arena('spearmaiden', [], true);
	room.heroes.get(2).st = 1;
	const hp = h.hp;
	room.hurtPlayer(h, 20, 'twinhalf');
	const damage = 20 * 0.85 * h.trait.dmgTaken - h.mods.armor - h.guard;
	assert.ok(Math.abs(hp - h.hp - damage) < 1e-8);
});

test('#672 only packs take the increased bolt and only the solo Lord takes the stronger bell', () => {
	const shot = (hero, party, boss, finLord) => {
		const { h, foe, cast, advance } = arena(hero, [], party);
		h.mods.critChance = 0;
		const e = foe(55);
		e.boss = boss;
		e.finLord = finLord;
		if (finLord) e.by = new Map();
		cast();
		if (hero === 'herald') {
			assert.equal(e.hp, e.maxHp, 'the bell now travels to the target');
			advance(10);
		}
		assert.ok(e.hp < e.maxHp, hero);
		return e.maxHp - e.hp;
	};
	for (const [size, lane, boss, lord] of [
		[1, 1, 1, 2.13],
		[2, 1.14, 1, 2.05],
		[3, 1.45, 1.09, 2.6],
		[4, 1.78, 1.2, 3.2],
		[5, 2.1, 1.26, 3.4],
		[8, 2.9, 1.4, 3.35],
	]) {
		for (const hero of ['stormcaller', 'herald']) {
			const base = shot(hero, size, true, false);
			const ratio = shot(hero, size, false, false) / base;
			const final = shot(hero, size, true, true) / base;
			const pack = hero === 'stormcaller' ? 1.35 * (size === 4 ? 1.35 : 1) : 1;
			assert.ok(Math.abs(ratio - (lane / boss) * pack) < 1e-8, hero + ' pack ' + size);
			assert.ok(
				Math.abs(final - (lord / boss) * (size === 1 && hero === 'herald' ? 1.25 : 1)) < 1e-8,
				hero + ' lord ' + size
			);
		}
	}
});

test('#672 Lord pressure is solo only and updates if a player leaves the duel', () => {
	for (const mode of ['lunch', 'night'])
		for (const duo of [true, false]) {
			const r = new Room('DUEL', () => {}, { smithy: true, forgeItems: true, forgeLevels: true });
			r.setMode(mode);
			r.addPlayer(1, 'Hero', 'ranger');
			if (duo) r.addPlayer(2, 'Ally', 'knight');
			assert.ok(r.start());
			r.time = r.finPlan.lord;
			r.finaleLord([...r.heroes.values()], 4);
			if (duo) {
				assert.equal(r.finDmg, mode === 'lunch' ? 0.73 : 0.79);
				r.removePlayer(2);
			}
			assert.equal(r.finDmg, 0.45);
			const h = r.heroes.get(1);
			assert.equal(r.waltzDmg(h, 0.25), 0.25 * h.maxHp * 0.45);
		}
});

test('#672 the Lord’s contact matches a native party after each departure, even across a pressure step', () => {
	const spawn = (mode, count) => {
		const room = new Room('LORD', () => {}, { smithy: true, forgeItems: true, forgeLevels: true });
		room.setMode(mode);
		const heroes = ['ranger', ...Object.keys(HEROES).filter(id => id !== 'ranger')];
		for (let i = 0; i < count; i++) room.addPlayer(i + 1, heroes[i], heroes[i]);
		assert.ok(room.start());
		room.time = room.finPlan.lord;
		const lord = room.finaleLord([...room.heroes.values()], 4);
		room.time = room.runLength - 0.1;
		return { room, lord };
	};
	const contact = ({ room, lord }) => {
		const h = room.heroes.get(1);
		h.iframes = 0;
		h.hp = h.maxHp;
		room.bodyContact(h, lord);
		return h.maxHp - h.hp;
	};
	for (const mode of ['lunch', 'night']) {
		const party = spawn(mode, 8);
		for (let n = 7; n >= 1; n--) {
			party.room.removePlayer(n + 1);
			const native = spawn(mode, n);
			assert.equal(party.room.heroes.size, n);
			assert.equal(party.room.finDmg, native.room.finDmg);
			assert.ok(Math.abs(contact(party) - contact(native)) < 1e-8, mode + ' ' + n + ' players');
			for (const field of ['dmg', 'dmgMul']) assert.ok(Math.abs(party.lord[field] - native.lord[field]) < 1e-8, field);
		}
	}
});
