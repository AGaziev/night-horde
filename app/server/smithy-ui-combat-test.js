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
