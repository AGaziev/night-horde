// #361: the shield and its guard arc follow the same snapshot direction, even mid-step.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { test } from 'node:test';
import { ENEMY_TYPES, SHIELD_SHIFT, ST } from '../public/shared/content.js';

const hooks = registerHooks({
	resolve(id, context, next) {
		return next(id.startsWith('/shared/') ? new URL('../public' + id, import.meta.url).href : id, context);
	},
});
const { Renderer } = await import('../public/js/render.js');
hooks.deregister();

const atlas = JSON.parse(readFileSync(new URL('../public/sprites/manifest.json', import.meta.url)));
const ty = ENEMY_TYPES.indexOf('shield');
const right = 'shield.png', left = 'flip:shield.png', down = 'shield_down.png', up = 'shield_up.png';
const faces = [right, right, right, down, down, down, left, left, left, left, left, up, up, up, right, right];

function draw(dir, now, flags = 0) {
	const renderer = Object.create(Renderer.prototype);
	renderer.sprites = { get(id) {
		const m = atlas[id];
		return m && { img: m.file, flip: 'flip:' + m.file, cw: m.cell[0], ch: m.cell[1], walk: m.frames,
			fps: m.fps, ax: m.anchor[0], ay: m.anchor[1], body: m.bodyRadius };
	} };
	const buf = value => ({ [ty]: [value] });
	Object.assign(renderer, { ex: buf(100), ey: buf(200), eid: buf(1), edx: buf(-2),
		est: buf(ST.shield | ST.guard | (dir << SHIELD_SHIFT) | flags) });
	const images = [], arcs = [];
	renderer.drawEnemySprites({
		drawImage(...args) { images.push(args); }, arc(...args) { arcs.push(args); },
		save() {}, restore() {}, beginPath() {}, stroke() {},
	}, ty, 1, now);
	assert.equal(images.length, 1);
	assert.equal(arcs.length, 1);
	return { image: images[0], arc: arcs[0] };
}

test('all 16 shield poses match the guard arc without moving the feet or restarting the step', () => {
	for (const [dir, face] of faces.entries()) {
		// Enemy 1 starts on frame 2. Turning must preserve that offset at 6 fps.
		for (const [tick, frame] of [2, 3, 0, 1].entries()) {
			const { image, arc } = draw(dir, (tick + 0.1) / 6);
			assert.deepEqual(image, [face, 96 * frame, 0, 96, 96, 76, 172.85, 48, 48], 'direction ' + dir);
			assert.ok(Math.abs((arc[3] + arc[4]) / 2 - dir * Math.PI / 8) < 1e-8);
		}
	}
});

test('frozen and rooted shields keep their facing on frame zero', () => {
	for (const [dir, face] of faces.entries()) {
		for (const flag of [ST.frozen, ST.root]) {
			assert.deepEqual(draw(dir, 0.2, flag).image.slice(0, 2), [face, 0], 'direction ' + dir);
		}
	}
});
