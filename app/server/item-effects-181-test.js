// #181. Check the real events and the pixels requested from each sheet on the snapshot clock.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { Room } from './game.js';

const hooks = registerHooks({
	resolve(id, context, next) {
		return next(id.startsWith('/shared/') ? new URL('../public' + id, import.meta.url).href : id, context);
	},
});
const { Game } = await import('../public/js/game.js');
const { Renderer } = await import('../public/js/render.js');
hooks.deregister();
const manifest = JSON.parse(readFileSync(new URL('../public/sprites/manifest.json', import.meta.url)));

test('smoke excludes its edge, horn includes it and lasts five seconds', () => {
	const r = new Room('ITEMS', () => {});
	for (let i = 1; i <= 3; i++) r.addPlayer(i, 'P' + i, 'ranger');
	r.start();
	const [h, b, c] = r.heroes.values();
	h.x = h.y = b.y = c.y = 0;
	b.x = 340;
	c.x = 341;
	r.useHorn(h);
	assert.deepEqual(r.fx.at(-1), ['horn', 1, 0, 0, 340, 5, [1, 2]]);
	assert.equal(b.hornT, r.time + 5);
	assert.ok(!(c.hornT > r.time));
	r.time++;
	assert.ok(b.hornT > r.time);
	for (const [areaMul, durMul, radius, dur] of [[1, 1, 140, 3], [1.1, 1.12, 154, 3.36]]) {
		Object.assign(h.mods, { areaMul, durMul });
		r.useSmoke(h);
		assert.deepEqual(r.fx.at(-1), ['smoke', 0, 0, radius, dur]);
		r.hostile = [-1, 0, 1].map(d => ({ x: radius + d, y: 0, life: 1 }));
		r.updateSmokes();
		assert.deepEqual(r.hostile.map(s => s.life), [0, 1, 1]);
		r.time = r.smokes[0].t;
		r.updateSmokes();
		assert.equal(r.smokes.length, 0);
	}
});

function scene(lite) {
	const g = new Game({}), renderer = Object.create(Renderer.prototype);
	const sprites = { ready: true, get(id) {
		const m = manifest[id];
		if (!m) return null;
		return { img: id, cw: m.cell[0], ch: m.cell[1], frames: m.frames, fps: m.fps,
			ax: m.anchor[0], ay: m.anchor[1], body: m.bodyRadius };
	} };
	Object.assign(renderer, { lite, sprites, vx0: -100, vx1: 100, vy0: -100, vy1: 100 });
	g.fxTm = g.teleTm = 400;
	const draw = (t) => {
		g.teleTm = 400 + t;
		g.updateEffects(0.016);
		const calls = [];
		const ctx = { globalAlpha: 1, beginPath() {}, stroke() { calls.push('ring'); }, fill() {}, arc() {},
			drawImage(id, sx, sy, sw, sh, x, y, w, h) {
				assert.equal(sw, sh);
				assert.equal(w, h);
				calls.push([id, sx / sw, x + w / 2, y + h / 2, w, this.globalAlpha]);
			} };
		renderer.drawItemZones(ctx, g, 999);
		assert.equal(ctx.globalAlpha, 1);
		return calls;
	};
	return { g, draw, sprites };
}

for (const lite of [false, true]) {
	test('fixed centres, smoke loop, overlapping horn and offscreen arc, lite=' + lite, () => {
		const { g, draw } = scene(lite);
		const events = [];
		g.onEvent = (...a) => events.push(a);
		g.effect(['smoke', 10, 20, 140, 3]);
		g.effect(['horn', 2, 300, 10, 340, 5, [2]]);
		assert.deepEqual(events, [['horn', 2, [2]]]);
		assert.equal(g.rings.length, 0);
		for (const [t, smoke, horn] of [[0.055, 0, 0], [0.165, 1, 1], [0.205, 2, 1], [0.275, 3, 2]]) {
			assert.deepEqual(draw(t), [['item_smoke', smoke, 10, 20, 282, 1], ['item_horn', horn, 300, 10, 682, 1]]);
		}
		assert.equal(draw(0.33).length, 1);
		assert.equal(draw(0.34)[0][1], 0);
		g.local.x = 600;
		g.setPause(true, true);
		for (let i = 0; i < 100; i++) g.updateEffects(0.05);
		assert.deepEqual(draw(0.34), [['item_smoke', 0, 10, 20, 282, 1]]);
		g.setPause(false);
		g.fxTm = g.teleTm = 401;
		g.effect(['smoke', -5, 6, 154, 3.36]);
		const last = draw(2.9);
		assert.ok(last[0][5] > 0 && last[0][5] < 1);
		assert.deepEqual(last[1].slice(2, 4), [-5, 6]);
		assert.ok(Math.abs(last[1][4] - 310.2) < 1e-6);
		assert.equal(draw(3).length, 1);
		assert.deepEqual(draw(4.36), []);
	});
}

test('no sheet: previous indicators only, recover mid-cast, reset clears both', () => {
	const { g, draw, sprites } = scene(false);
	const get = sprites.get;
	sprites.get = () => null;
	g.effect(['smoke', 0, 0]);
	g.effect(['horn', 1, 0, 0]);
	assert.deepEqual(draw(0.05), ['ring', 'ring', 'ring']);
	sprites.get = get;
	assert.deepEqual(draw(0.18).map(c => [c[0], c[1]]), [['item_smoke', 2], ['item_horn', 1]]);
	g.reset();
	assert.deepEqual(draw(0.2), []);
});

test('queued effects catch up to the snapshot clock and cannot cross a clock reset', () => {
	const { g, draw } = scene(false);
	g.fxTm = 401;
	g.effect(['horn', 1, 0, 0, 340, 5]);
	assert.deepEqual(draw(0.9), []);
	assert.deepEqual(draw(1.165)[0].slice(0, 2), ['item_horn', 1]);
	g.fxTm = 402;
	g.effect(['smoke', 0, 0]);
	g.clearTelegraphs();
	assert.deepEqual(draw(1.2), []);
	assert.deepEqual(draw(2.1), []);
});
