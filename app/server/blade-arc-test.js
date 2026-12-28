// Клинок (#149): the blade cuts an arc toward the densest group, and the 'arc' event shows exactly that sector.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Room } from './game.js';
import { WEAPONS, BLADE_MEND } from '../public/shared/content.js';
import { circleOverlapsArc } from '../public/shared/combat-geometry.js';

function scene(lvl, foes, options) {
	const r = new Room('ARC', () => {}, options);
	if (options?.smithy) assert.ok(r.setMode('lunch'));
	r.addPlayer(1, 'P', 'knight');
	r.start();
	r.time = 100;
	r.enemies = [];
	const h = r.heroes.get(1);
	Object.assign(h, { x: 0, y: 0, fx: 1, fy: 0 });
	h.verb.off = true;
	h.passives = new Map();
	h.weapons = new Map([['whip', { lvl, t: 0 }]]);
	if (h.smithy) h.level = Math.max(1, (lvl - 1) * 3); // В Кузне уровень героя задаёт уровень родного оружия.
	r.recalcMods(h);
	const es = foes.map(([x, y, type = 'ghoul']) => Object.assign(r.spawnEnemy(type, [h], 1), { x, y, hp: 1000, maxHp: 1000 }));
	r.rebuildGrid();
	r.fx = [];
	const swing = () => r.updateWeapon(h, 'whip', h.weapons.get('whip'), 1 / 30);
	return { r, h, es, swing, hit: () => es.map((e) => e.hp < 1000) };
}

test('an enemy straight above the hero is cut (the old side strip missed it)', () => {
	const { es, swing } = scene(1, [[0, -90]]);
	swing();
	assert.ok(es[0].hp < 1000);
});

test('the swing goes to the densest group, not to the nearest enemy', () => {
	const { hit, swing } = scene(1, [[-60, 0], [10, 95], [-10, 100], [30, 100], [0, 80], [-25, 90]]);
	swing();
	const h = hit();
	assert.equal(h[0], false, 'the lone nearest one behind is not the target');
	assert.deepEqual(h.slice(1), [true, true, true, true, true], 'the whole group is cut by one arc');
});

test('levels 1–3 cut only ahead, from level 4 one arc behind too', () => {
	for (const [lvl, back] of [[1, false], [2, false], [3, false], [4, true], [5, true]]) {
		const { hit, swing } = scene(lvl, [[70, 0], [80, 10], [75, -10], [-70, 0]]);
		swing();
		assert.equal(hit()[3], back, `level ${lvl}`);
	}
});

test('reach: the arc cuts an enemy touching its rim, not one past it', () => {
	const R = WEAPONS.whip.levels[0].range;
	for (const [d, cut] of [[R + 13, true], [R + 15, false]]) {
		const { es, swing } = scene(1, [[d, 0]]);
		swing();
		assert.equal(es[0].hp < 1000, cut, `ghoul r14 at ${d}`);
	}
});

test('geometry: straight edges and the rim are exact for a point and a circle', () => {
	const half = Math.PI / 4; // a 90° arc toward +x, reach 100
	const at = (deg, d, r = 0) => circleOverlapsArc(Math.cos((deg * Math.PI) / 180) * d, Math.sin((deg * Math.PI) / 180) * d, r, 0, 0, 0, half, 100);
	assert.equal(at(44, 80), true);
	assert.equal(at(46, 80), false);
	assert.equal(at(-44, 80), true);
	assert.equal(at(180, 5, 6), true, 'an enemy on top of the hero is always cut');
	assert.equal(at(0, 100), true);
	assert.equal(at(0, 100.5), false);
	// A circle past the straight edge: its distance to the edge segment decides.
	const off = (deg, d, r) => at(45 + deg, d, r);
	assert.equal(off(10, 60, 60 * Math.sin(Math.PI / 18) + 0.1), true);
	assert.equal(off(10, 60, 60 * Math.sin(Math.PI / 18) - 0.1), false);
	// Past the far corner: the edge segment ends at the reach.
	assert.equal(circleOverlapsArc(Math.cos(half) * 100 + 8, Math.sin(half) * 100 + 8, 10, 0, 0, 0, half, 100), false);
	assert.equal(circleOverlapsArc(0, 0, 1, 0, 0, 0, Math.PI, 100), true, 'a full circle');
});

test('the arc event carries the swing origin, angle, width and reach', () => {
	const { r, h, swing } = scene(1, [[0, 90]]);
	h.x = 25;
	h.y = -8;
	r.enemies[0].x = 25;
	r.enemies[0].y = 82;
	r.rebuildGrid();
	swing();
	const ev = r.fx.find((f) => f[0] === 'arc');
	const L = WEAPONS.whip.levels[0];
	assert.deepEqual([ev[1], ev[3], ev[4], ev[5], ev[6], ev[7]], [h.pid, L.arc, L.range, 25, -8, 0]);
	assert.ok(Math.abs(ev[2] / 100 - Math.PI / 2) < 0.02, 'toward the enemy below');
});

test('a swing through three enemies heals, at most once per BLADE_MEND.every', () => {
	const { r, h, swing } = scene(1, [[60, 0], [70, 10], [65, -12]]);
	h.hp = 50;
	swing();
	assert.equal(h.hp, 50 + BLADE_MEND.hp);
	h.weapons.get('whip').t = 0;
	swing();
	assert.equal(h.hp, 50 + BLADE_MEND.hp, 'not twice within the interval');
	r.time += BLADE_MEND.every;
	h.weapons.get('whip').t = 0;
	swing();
	assert.equal(h.hp, 50 + 2 * BLADE_MEND.hp);
	const two = scene(1, [[60, 0], [70, 10]]);
	two.h.hp = 50;
	two.swing();
	assert.equal(two.h.hp, 50, 'two enemies do not heal');
});

test('Клинок IV наносит урон обеими дугами, но за двух упырей не лечит', () => {
	const { h, es, swing } = scene(4, [[28, 0], [-8.45, 26.8]]);
	h.hp = 50;
	swing();
	const damage = WEAPONS.whip.levels[3].dmg;
	assert.deepEqual(es.map(e => 1000 - e.hp), [damage, 2 * damage]);
	assert.equal(h.hp, 50);
});

test('три разных врага в двух дугах лечат на 1 раз в 2 секунды', () => {
	const { r, h, es, swing } = scene(4, [[28, 0], [-8.45, 26.8], [-40, 0]]);
	h.hp = 50;
	swing();
	assert.ok(es.every(e => e.hp < 1000));
	assert.equal(h.hp, 51);
	r.time += 1.5;
	h.weapons.get('whip').t = 0;
	swing();
	assert.equal(h.hp, 51);
	r.time += 0.5;
	h.weapons.get('whip').t = 0;
	es[2].hp = 1;
	swing();
	assert.ok(es[2].dead);
	assert.equal(h.hp, 52, 'смертельное попадание тоже учитывается');
});

for (const forgeItems of [false, true]) {
	test(`Кузня ${forgeItems ? 'с предметами' : 'без предметов'} считает разные цели Клинка IV за взмах`, () => {
		const { r, h, es, swing } = scene(4, [[28, 0], [-8.45, 26.8]], { smithy: true, forgeItems, forgeLevels: false });
		assert.ok(h.smithy);
		assert.equal(h.weapons.get('whip').lvl, 4);
		h.hp = 50;
		swing();
		const damage = 1000 - es[0].hp;
		assert.ok(damage > 0);
		assert.equal(1000 - es[1].hp, 2 * damage);
		assert.equal(h.hp, 50);

		const third = r.spawnEnemy('ghoul', [h], 1, [-40, 0]);
		third.hp = 1;
		r.rebuildGrid();
		h.weapons.get('whip').t = 0;
		swing();
		assert.ok(third.dead);
		assert.equal(h.hp, 51);
	});
}

test('no enemies: the blade swings where the hero looks', () => {
	const { r, h, swing } = scene(1, []);
	Object.assign(h, { fx: 0, fy: -1 });
	swing();
	const ev = r.fx.find((f) => f[0] === 'arc');
	assert.ok(Math.abs(ev[2] / 100 + Math.PI / 2) < 0.02);
});
