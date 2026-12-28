import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { test } from 'node:test';
import { weaponLevel } from '../public/shared/content.js';
import { smithyOrbitCode, smithyOrbitRadius } from '../public/shared/smithy-weapons.js';

const hooks = registerHooks({
	resolve(id, context, next) {
		return next(id.startsWith('/shared/') ? new URL('../public' + id, import.meta.url).href : id, context);
	},
});
const { Game, P } = await import('../public/js/game.js');
const { Renderer } = await import('../public/js/render.js');
hooks.deregister();

test('#662: Path accelerates prediction until the run ends, including a reconnect to classical rules', () => {
	const g = new Game({});
	g.begin({ smithy: true });
	assert.equal(g.speedMul(), 1);
	g.smithy = { gear: ['path'] };
	assert.equal(g.speedMul(), 1.10);
	g.begin({});
	assert.equal(g.speedMul(), 1);
	assert.equal(g.smithy, null);
});

test('#662: the return pulse visibly travels inward, ordinary rings still expand', () => {
	const g = new Game({});
	g.effect(['buildring', 300, 400, 100, 1, 1]);
	g.effect(['buildring', 300, 400, 100, 1]);
	assert.deepEqual(g.rings.map(r => [r.r0, r.r1]), [[100, 12], [25, 100]]);
});

// События проходят тем же путём, что и эффекты из сетевого снимка.
function blastScene(size, forgeLevels = true) {
	const g = new Game({});
	g.forgeLevels = forgeLevels;
	const snap = { p: Array.from({ length: size }, (_, i) => [i + 1]) };
	const hit = (x, r = 100) => g.effect(['buildring', x, 0, r, 3, 2], snap);
	return { g, hit, snap };
}

test('#842: соседние подрывы дают одну вспышку, дальний и более крупный сохраняют свой радиус', () => {
	const { g, hit } = blastScene(8);
	for (const x of [0, 5, -12, 25, 240]) hit(x);
	hit(0, 200);
	assert.deepEqual(g.rings.map(r => [r.x, r.r0, r.r1]), [[0, 25, 100], [240, 25, 100], [0, 50, 200]]);
	const single = blastScene(1);
	single.hit(0);
	for (const key of ['life', 'fill', 'color', 'r0', 'r1']) assert.equal(g.rings[0][key], single.g.rings[0][key]);
});

test('#842: повторный удар не продлевает яркую вспышку, на исходе вспышки загорается новая', () => {
	const { g, hit } = blastScene(8);
	hit(0);
	g.rings[0].t = .10;
	hit(0);
	assert.equal(g.rings.length, 1);
	assert.equal(g.rings[0].t, .10);
	g.rings[0].t = .25;
	hit(0);
	assert.deepEqual(g.rings.map(r => r.t), [.25, 0]);
});

test('#842: сливаются только подрывы меток в большом отряде Кузни', () => {
	for (const [size, forge, expected] of [[1, true, 2], [4, true, 2], [8, false, 2], [5, true, 1], [8, true, 1]]) {
		const { g, hit, snap } = blastScene(size, forge);
		g.effect(['buildring', 0, 0, 100, 1], snap);
		g.effect(['buildring', 0, 0, 100, 3, 1], snap);
		hit(0);
		hit(0);
		g.effect(['boom', 0, 0, 60, 1]);
		assert.equal(g.rings.length, expected + 3);
		assert.ok(g.rings[1].r0 > g.rings[1].r1);
		assert.equal(g.rings.at(-1).color, '#ef9a9a');
	}
});

test('#842: одиночная Петарда в большом отряде сохраняет полную вспышку', () => {
	const { g, hit } = blastScene(8);
	hit(10, 55);
	assert.equal(g.rings.length, 1);
	const { x, y, t, life, r0, r1, color, fill } = g.rings[0];
	assert.deepEqual([x, y, t, life, r0, r1, color, fill], [10, 0, 0, .33, 13.75, 55, '#ff9d55', true]);
});

test('#842: Петарда после «Кипения» видна на той же цели', () => {
	const { g, hit, snap } = blastScene(5);
	g.effect(['buildring', 0, 0, 51, 3], snap);
	g.updateEffects(.2);
	hit(0, 55);
	assert.deepEqual(g.rings.map(q => [q.r1, q.t]), [[51, .2], [55, 0]]);
});

// Все эти события приходят без признака подрыва. Их вид совпадает с обычным
// кольцом в записях прежней версии и не даёт права объединять вспышки.
for (const [source, radius] of [
	['Кипение', 51], ['Огненная лужа Полевой лаборатории', 42], ['Жар Ореола', 22],
	['Пепельная печать', 66], ['Удар молота', 100], ['Перековка', 100], ['Первичный взрыв прежней Кузни', 62],
]) {
	test(`#842: ${source} после Петарды сохраняет своё кольцо`, () => {
		const { g, hit, snap } = blastScene(5);
		hit(0, 100);
		g.updateEffects(.2);
		g.effect(['buildring', 0, 0, radius, 3], snap);
		assert.deepEqual(g.rings.map(q => [q.r1, q.t]), [[100, .2], [radius, 0]]);
	});
}

test('#662: another hero’s aura and both hammer skins use the authoritative radius and sweep', () => {
	const g = new Game({});
	const renderer = Object.create(Renderer.prototype);
	const row = [2];
	g.view.b = { p: [row] };
	g.meta(2).hero = 'smith';
	g.playerPos = () => ({ x: 0, y: 0 });
	const radii = [];
	const ctx = {
		save() {}, restore() {}, rotate() {}, fillRect() {}, rect() {}, beginPath() {}, closePath() {},
		fill() {}, stroke() {}, moveTo() {}, lineTo() {}, setLineDash() {},
		translate(x, y) { radii.push(Math.hypot(x, y)); },
		arc(x, y, r) { radii.push(r); },
	};
	row[P.w] = [['aura', 5, 0, 0, 0, 0, 1430]];
	renderer.drawAuras(ctx, g, 0);
	assert.equal(radii.pop(), weaponLevel('aura', 5).radius * 1.43);
	const code = smithyOrbitCode(['prism', 'sickle'], true, false);
	const def = weaponLevel('orbit', 5);
	row[P.w] = [['orbit', 5, 0, 0, 0, code, 1170]];
	renderer.sprites = { get: () => ({ frames: 1, fps: 1 }) };
	renderer.rotBlit = (_, sheet, frame, x, y) => radii.push(Math.hypot(x, y));
	renderer.endRot = () => {};
	for (const skin of [false, true]) {
		if (skin) g.looks.set(2, { attack: 'orbit', row: 0 });
		for (const tm of [0.25 / def.rps, 0.75 / def.rps]) {
			renderer.drawOrbits(ctx, g, tm);
			assert.equal(radii.length, def.count);
			radii.forEach((r, i) => assert.ok(Math.abs(r - smithyOrbitRadius(tm, def.rps, i, def.radius * 1.17, code)) < 1e-8));
			radii.length = 0;
		}
	}
});
