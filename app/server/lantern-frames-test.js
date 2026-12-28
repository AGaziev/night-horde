import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { test } from 'node:test';
import { BREAK_TILE } from '../public/shared/content.js';

const hooks = registerHooks({
	resolve(id, context, next) {
		return next(id.startsWith('/shared/') ? new URL('../public' + id, import.meta.url).href : id, context);
	},
});
const { Renderer } = await import('../public/js/render.js');
hooks.deregister();

const { prop_lamp: lamp } = JSON.parse(readFileSync(new URL('../public/sprites/manifest.json', import.meta.url)));
const sheet = { cw: lamp.cell[0], ch: lamp.cell[1], ax: lamp.anchor[0], ay: lamp.anchor[1], frames: lamp.frames, fps: lamp.fps };

function lampFrame(tx, ty, now, broken = false) {
	const renderer = Object.create(Renderer.prototype);
	renderer.vx0 = renderer.vx1 = (tx + 0.5) * BREAK_TILE;
	renderer.vy0 = renderer.vy1 = (ty + 0.5) * BREAK_TILE;
	renderer.sprites = { ready: true, get(id) { assert.equal(id, 'prop_lamp'); return sheet; } };
	const frames = [];
	renderer.drawProps({
		beginPath() {}, ellipse() {}, fill() {},
		drawImage(img, sx) { frames.push(sx / sheet.cw); },
	}, { broken: new Set(broken ? [tx * 100003 + ty] : []) }, now);
	assert.equal(frames.length, 1);
	return frames[0];
}

test('Целый фонарь проходит три кадра при обоих знаках координат и в начале отсчёта', () => {
	for (const [tx, ty, cycle] of [
		[-2, -9, [1, 2, 0]], [2, 1, [2, 0, 1]], [-2, 10, [2, 0, 1]], [3, -10, [1, 2, 0]],
	]) {
		for (let tick = 0; tick <= 18; tick++) {
			assert.equal(lampFrame(tx, ty, tick / lamp.fps), cycle[tick % 3], `клетка (${tx}, ${ty}), такт ${tick}`);
		}
	}
});

test('Соседние фонари мерцают со сдвигом', () => {
	for (let tick = 0; tick < 3; tick++) {
		const now = tick / lamp.fps;
		assert.notEqual(lampFrame(5, 4, now), lampFrame(5, 5, now));
	}
});

test('Разбитый фонарь остаётся на кадре 3', () => {
	for (const now of [0, 1, 3]) assert.equal(lampFrame(-2, -9, now, true), 3);
});
