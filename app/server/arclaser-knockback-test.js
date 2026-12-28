import assert from 'node:assert/strict';
import test from 'node:test';
import { DUOS } from '../public/shared/content.js';
import { Room } from './game.js';

for (const lit of [false, true]) {
	test(lit ? 'Оберег вытолкнул гуля из веера до попадания лазера' : 'Без горящего фитиля гуля задевают луч и молния', () => {
		const room = new Room('L417', () => {});
		room.addPlayer(1, 'A', 'knight');
		room.start();
		room.time = 100;
		room.enemies.length = 0;
		const hero = room.heroes.get(1);
		hero.x = hero.y = 0;
		hero.verb.off = true;
		const laser = { lvl: 1, t: 0 };
		hero.weapons = new Map([['arclaser', laser]]);
		room.takeRelic(hero, 'ward');
		room.wardTick(hero, hero.itemWard, room.itemShieldLevel(hero), 1 / 30);

		const bubble = room.spawnEnemy('bloater', [hero], 1);
		Object.assign(bubble, { x: 12, y: 0, hp: 1, fuseT: lit ? 0.25 : 0 });
		const ghoul = room.spawnEnemy('ghoul', [hero], 1);
		const start = { x: 70, y: 61 };
		Object.assign(ghoul, start, { hp: 200, maxHp: 200 });
		room.rebuildGrid();

		const hits = [];
		const hurt = room.hurtEnemy.bind(room);
		room.hurtEnemy = (enemy, damage, owner, src) => {
			if (enemy === ghoul) hits.push(src.weapon);
			return hurt(enemy, damage, owner, src);
		};
		room.updateWeapon(hero, 'arclaser', laser, 1 / 30);

		const beams = room.fx.filter(([kind]) => kind === 'buildbeam');
		assert.equal(beams.length, 3);
		const width = DUOS.arclaser.levels[0].width * hero.mods.areaMul + ghoul.r;
		// Лучи выходят из (0, 0), обе позиции гуля заведомо ближе их концов.
		const inFan = ({ x, y }) => beams.some(([, , , dx, dy]) =>
			x * dx + y * dy >= 0 && Math.abs(x * dy - y * dx) <= width * Math.hypot(dx, dy));
		assert.ok(bubble.dead);
		assert.ok(inFan(start), 'до выстрела гуль в веере');
		assert.equal(hero.ward, lit ? 0 : 1);
		assert.equal(inFan(ghoul), !lit, 'горящий фитиль вызывает немедленный ответ Оберега');
		assert.deepEqual(hits, lit ? ['ward'] : ['arclaser', 'arclaser']);
	});
}

function castWithAllyWard(allyX, allyY) {
	const room = new Room('L417', () => {});
	room.addPlayer(1, 'A', 'knight');
	room.addPlayer(2, 'B', 'knight');
	room.members.get(2).ready = true;
	assert.ok(room.start());
	room.time = 100;
	room.enemies.length = 0;
	const hero = room.heroes.get(1), ally = room.heroes.get(2);
	hero.x = hero.y = 0;
	Object.assign(ally, { x: allyX, y: allyY });
	hero.verb.off = ally.verb.off = true;
	const laser = { lvl: 1, t: 0 };
	hero.weapons = new Map([['arclaser', laser]]);
	room.takeRelic(ally, 'ward');
	room.wardTick(ally, ally.itemWard, room.itemShieldLevel(ally), 1 / 30);
	assert.equal(ally.ward, 1);

	function spawn(type, x, y, hp) {
		const enemy = room.spawnEnemy(type, [hero, ally], 2);
		return Object.assign(enemy, { x, y, hp, maxHp: hp });
	}
	const bubble = spawn('bloater', 34, -37, 1);
	bubble.fuseT = 0.25;
	const focus = spawn('ghoul', 95, 0, 1000);
	const next = spawn('ghoul', 129, 13, 1000);
	const rear = spawn('ghoul', 149, -19, 1000);
	room.rebuildGrid();
	const level = DUOS.arclaser.levels[0];
	assert.deepEqual(room.densestPoints(hero, 1, level.range)[0], { x: focus.x, y: focus.y });

	const direct = [], hurt = room.hurtEnemy.bind(room);
	room.hurtEnemy = (enemy, damage, owner, src) => {
		if (src.weapon === 'arclaser' && damage !== level.dmg * 0.35) direct.push([enemy, damage]);
		return hurt(enemy, damage, owner, src);
	};
	room.updateWeapon(hero, 'arclaser', laser, 1 / 30);

	assert.ok(bubble.dead);
	assert.equal(ally.ward, 0);
	const beams = room.fx.filter(([kind]) => kind === 'buildbeam');
	assert.equal(beams.length, 3);
	const inFan = e => beams.some(([, , , dx, dy]) => {
		const along = e.x * dx + e.y * dy;
		return along >= 0 && along <= dx * dx + dy * dy &&
			Math.abs(e.x * dy - e.y * dx) <= (level.width * hero.mods.areaMul + e.r) * Math.hypot(dx, dy);
	});
	assert.ok(!focus.dead && (focus.x !== 95 || focus.y !== 0), 'Оберег сдвинул исходную цель');
	return { direct, focus, next, rear, bubble, level, inFan };
}

test('Оберег союзника вытолкнул фокус, усиление получает один из двух гулей под лучами', () => {
	const { direct, focus, next, rear, bubble, level, inFan } = castWithAllyWard(85, -80);
	assert.ok(!inFan(focus) && inFan(next) && inFan(rear));
	assert.deepEqual(direct.map(([e]) => e.id).sort(), [bubble.id, next.id, rear.id].sort());
	assert.deepEqual(direct[0], [bubble, level.dmg]);
	assert.deepEqual(direct.map(([, damage]) => damage).sort((a, b) => a - b),
		[level.dmg, level.dmg, level.dmg * level.focusMul]);
});

test('Оберег союзника сдвинул фокус внутри веера, усиление остаётся у прежнего гуля', () => {
	const { direct, focus, bubble, level, inFan } = castWithAllyWard(75, -35);
	assert.ok(inFan(focus));
	assert.deepEqual(direct[0], [bubble, level.dmg]);
	assert.deepEqual(direct.filter(([, damage]) => damage !== level.dmg), [[focus, level.dmg * level.focusMul]]);
	assert.equal(direct.length, new Set(direct.map(([e]) => e.id)).size);
});
