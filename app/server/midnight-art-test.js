// #218 A: the Midnight pose and islands share the warning clock, even after rejoining.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { test } from 'node:test';

const hooks = registerHooks({
	resolve(id, context, next) {
		return next(id.startsWith('/shared/') ? new URL('../public' + id, import.meta.url).href : id, context);
	},
});
const { Game } = await import('../public/js/game.js');
const { Renderer } = await import('../public/js/render.js');
hooks.deregister();
const root = new URL('../public/sprites/', import.meta.url);
const atlas = JSON.parse(readFileSync(new URL('manifest.json', root)));

test('Midnight uses world coordinates, a fixed safe rim and the original windup', () => {
	const g = new Game({});
	const r = Object.create(Renderer.prototype);
	r.game = g;
	r.sprites = { get(id) {
		const m = atlas[id];
		return m && { img: id, flip: id + '-left', cw: m.cell[0], ch: m.cell[1], frames: m.frames,
			fps: m.fps, ax: m.anchor[0], ay: m.anchor[1], body: m.bodyRadius, walk: m.frames };
	} };
	const images = [], arcs = [], fills = [], tiles = [];
	const ctx = {
		save() {}, restore() {}, beginPath() {}, rect() {}, moveTo() {}, stroke() {},
		createPattern(img, mode) { return { setTransform(m) { tiles.push([img, mode, m.a, m.d]); } }; },
		fill(rule) { fills.push([rule, this.globalAlpha]); },
		arc(...args) { arcs.push(args); },
		drawImage(...args) { images.push(args); },
	};
	for (const [t, life, pose, glint] of [[0, 2.4, 0, 0], [0.2, 2.4, 1, 1], [0.4, 2.4, 2, 2],
		[0.6, 2.4, 3, 3], [0.7, 2.4, 2, 0], [0, 1.2, 3, 3]]) {
		g.lordNight = [{ t, life }];
		g.lordLights = [{ t, life, x: -40, y: 80, r: 75, cap: 2 }];
		images.length = arcs.length = fills.length = 0;
		r.drawBoss(ctx, 10, 20, 99, undefined, 0, 21, -1);
		r.drawMidnight(ctx, g, 99, -500, -500, 500, 500);
		assert.deepEqual(images, [
			['lord_midnight-left', pose * 192, 0, 192, 192, -38, -38, 96, 96],
			['lord_light', glint * 320, 0, 320, 320, -120, 0, 160, 160],
		]);
		assert.deepEqual(arcs, [[-40, 80, 75, 0, 2 * Math.PI],
			[-40, 80, 82, -Math.PI / 2, -Math.PI / 2 + 2 * Math.PI * (t / life)],
			[-48, -11, 5, 0, 2 * Math.PI], [-32, -11, 5, 0, 2 * Math.PI]]);
		assert.deepEqual(fills[0], ['evenodd', 0.25 + 0.45 * (t / life)]);
	}
	assert.deepEqual(tiles, [['lord_night', 'repeat', 0.5, 0.5]]);
	g.lordNight.length = 0;
	r.drawBoss(ctx, 10, 20, 99);
	assert.equal(images.at(-1)[0], 'boss');
});
