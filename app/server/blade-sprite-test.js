// #205: exercise the client event, sprite placement and telegraph together.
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
const ids = ['blade_steel', 'blade_thunder', 'blade_thunder_third'];
const rad = Math.PI / 180;
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-8, a + ' vs ' + b);

function scene() {
	const game = new Game({});
	const renderer = Object.create(Renderer.prototype);
	renderer.sprites = { get(id) {
		const m = atlas[id];
		return m && { img: id, cw: m.cell[0], ch: m.cell[1], frames: m.frames, fps: m.fps,
			ax: m.anchor[0], ay: m.anchor[1], body: m.bodyRadius };
	} };
	function draw() {
		const calls = [];
		const ctx = {
			createRadialGradient() { return { addColorStop() {} }; },
			save() {}, restore() {}, beginPath() {}, closePath() {}, moveTo() {}, lineTo() {},
			fill() { calls.push(['fill', this.fillStyle]); },
			stroke() { calls.push(['stroke', this.lineWidth, this.strokeStyle]); },
			arc(...args) { calls.push(['arc', ...args]); },
			translate(x, y) { calls.push(['origin', x, y]); },
			rotate(a) { calls.push(['angle', a]); },
			drawImage(...args) { calls.push(['image', ...args]); },
		};
		renderer.drawArcs(ctx, game);
		return calls;
	}
	return { game, renderer, draw };
}

test('one moving cut per sector, including the rear and the narrow lunge', () => {
	const { game, draw } = scene();
	for (const [R, width, angle] of [[115, 140, 0], [125, 150, 78], [135, 160, -301], [145, 170, 0], [145, 105, 314], [272, 70, 235]]) {
		game.effect(['arc', 1, angle, width, R, 12, -9, 0]);
		for (const t of [0, 0.0625, 0.1, 0.2]) {
			game.arcs[0].t = t;
			const a = angle / 100, sweep = Math.min(1, t / 0.1);
			const calls = draw();
			assert.deepEqual(calls.map(c => c[0]), ['arc', 'stroke', 'origin', 'angle', 'image']);
			assert.deepEqual(calls[0].slice(1, 4), [12, -9, R]);
			near(calls[0][4], a - width * rad / 2);
			near(calls[0][5], a + width * rad / 2);
			assert.equal(calls[1][1], 3);
			assert.deepEqual(calls[2], ['origin', 12, -9]);
			near(calls[3][1], a + (4 - width / 2 + (width - 30) * sweep) * rad);
			const [, , , , , , x, y, w, h] = calls[4];
			near(x + w * 0.75, R * 11 / 12);
			near(y + h / 2, 0);
			near(w, R / 3);
			near(h, R * 8 / 9);
		}
		game.arcs.length = 0;
	}
});

test('four phases from event age, no looping or old trail on a new swing', () => {
	for (const [kind, id] of ids.entries()) {
		const { game, draw } = scene();
		const step = kind ? 0.08 : 0.0625, life = kind ? 0.32 : 0.22;
		game.effect(['arc', 2, 0, 170, 145, 0, 0, kind]);
		for (const t of [0, step - 0.0001, step, 2 * step, 3 * step, life - 0.0001]) {
			game.arcs[0].t = t;
			assert.deepEqual(draw().at(-1).slice(0, 6), ['image', id, Math.floor(t / step) * 96, 0, 96, 256]);
		}
		game.arcs[0].t = 0;
		game.updateEffects(life);
		assert.deepEqual(draw(), []);
		game.updateEffects(0.03);
		game.effect(['arc', 2, 314, 105, 145, 60, 10, kind]);
		assert.deepEqual(draw()[2], ['origin', 60, 10]);
		assert.equal(draw().at(-1)[2], 0);
		const png = readFileSync(new URL(atlas[id].file, root));
		assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [384, 256]);
	}
});

test('lite and missing sheet keep the original sector, switching preserves age', () => {
	const { game, renderer, draw } = scene();
	game.effect(['arc', 1, 0, 170, 180, 0, 0, 2]);
	game.updateEffects(0.09);
	renderer.lite = true;
	const lite = draw();
	assert.deepEqual(lite.map(c => c[0]), ['arc', 'fill', 'arc', 'stroke', 'stroke']);
	assert.deepEqual(lite.at(-1), ['stroke', 4, 'rgba(225,245,254,0.95)']);
	renderer.lite = false;
	const atlas = renderer.sprites;
	renderer.sprites = { get: () => null };
	assert.deepEqual(draw(), lite);
	renderer.sprites = atlas;
	assert.deepEqual(draw().at(-1).slice(0, 3), ['image', ids[2], 96]);
	renderer.lite = true;
	game.updateEffects(0.1);
	assert.equal(draw().length, 4);
});
