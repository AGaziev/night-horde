import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Room } from './game.js';
import { TICK_HZ } from '../public/shared/content.js';

const dt = 1 / TICK_HZ;
const heroes = ['stormcaller', 'alchemist', 'knight', 'ranger', 'herald'];

function salvo(mode, size, first, second, wet, { burn = false, mark = false } = {}) {
	const room = new Room('COND', () => {}, { smithy: true, forgeItems: true, forgeLevels: true });
	room.setMode(mode);
	heroes.slice(0, size).forEach((hero, i) => room.addPlayer(i + 1, hero, hero));
	assert.ok(room.start());
	room.enemies.length = 0;
	const caster = room.heroes.get(1), alchemist = room.heroes.get(2);
	for (const h of [caster, alchemist]) {
		h.x = h.y = 0;
		h.mods.critChance = 0;
	}
	alchemist.x = 40;
	const cast = h => {
		const w = h.weapons.get(h.startWeapon);
		w.t = 0;
		room.updateWeapon(h, h.startWeapon, w, dt);
	};

	const primary = room.spawnEnemy(first, [caster], 10, [320, 0]);
	const secondary = room.spawnEnemy(second, [caster], 10, [360, 0]);
	room.rebuildGrid();
	if (wet) {
		cast(alchemist);
		room.time += 0.25;
		room.updateTimers();
		room.updatePuddles(0.45);
		assert.equal(primary.wetZ?.owner, alchemist);
		assert.equal(secondary.wetZ, primary.wetZ);
	}
	if (burn) room.burn(primary, alchemist, 5, 3);
	if (mark) Object.assign(primary, { markT: room.time + 1, markMul: 0.25, markOwner: alchemist });
	const hp = [primary.hp, secondary.hp], support = alchemist.supportDamage;
	room.fx.length = 0;
	cast(caster);
	assert.deepEqual(room.fx.find(fx => fx[0] === 'zap')?.slice(1, 5), [0, 0, 320, 0]);
	assert.equal(room.reactN.cond, Number(wet));
	return { first: hp[0] - primary.hp, second: hp[1] - secondary.hp, cond: caster.dmgBy.r_cond ?? 0,
		support: alchemist.supportDamage - support };
}

function close(value, expected, what) {
	assert.ok(Math.abs(value - expected) < 1e-8, `${what}: ${value} / ожидалось ${expected}`);
}

for (const mode of ['lunch', 'night']) {
	// Прямые удары без карт на базе #674, в том числе прибавка по толпе вчетвером.
	for (const [size, brute, ram] of [[3, 54.81, 30.52], [4, 90.8334, 33.6], [5, 79.38, 35.28]]) {
		test(`#674 Проводник в ${mode}, героев: ${size}`, () => {
			for (const [first, second] of [['brute', 'ram'], ['ram', 'brute'], ['brute', 'brute']]) {
				const dry = salvo(mode, size, first, second, false);
				const wet = salvo(mode, size, first, second, true);
				close(dry.first, first === 'ram' ? ram : brute, 'Первый удар без лужи');
				close(dry.second, second === 'ram' ? ram : brute, 'Второй удар без лужи');
				assert.equal(dry.cond, 0);
				close(wet.first, dry.first, 'Прямой удар по первой цели');
				close(wet.second - dry.second, wet.cond, 'Прибавка к урону второй цели от лужи');
				close(wet.cond, dry.second / 2, 'Половина прямого удара по ' + second);
			}
		});
	}
}

test('#674 метка усиливает оружейную часть разряда, основа Вспышки сохраняется', () => {
	const shot = (wet, mark) => salvo('night', 4, 'brute', 'ram', wet, { burn: true, mark });
	const plain = shot(true, false), marked = shot(true, true);
	const direct = salvo('night', 4, 'brute', 'ram', false).second;
	close(plain.cond, (direct * 1.3 + 10) / 2, 'Проводник после Вспышки');
	close(marked.cond, (direct * 1.3 * 1.25 + 10) / 2, 'Проводник после Вспышки с меткой');
	close(marked.support - shot(false, true).support, marked.cond - plain.cond, 'Вклад метки в Проводник');
});
