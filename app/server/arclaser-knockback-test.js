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
