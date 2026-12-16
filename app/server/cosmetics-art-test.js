import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { HEROES } from '../public/shared/content.js';
import { COSMETICS } from '../public/shared/cosmetics.js';
import { Sprites, blitHero } from '../public/js/sprites.js';

const root = new URL('../public/sprites/', import.meta.url);
const atlas = JSON.parse(fs.readFileSync(new URL('manifest.json', root)));
function checkStrip(id, size, frames) {
	const { file, anchor, cell, frames: count } = atlas[id];
	assert.deepEqual([file, cell, count], [id + '.png', [size, size], frames]);
	const png = fs.readFileSync(new URL(file, root));
	assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [size * frames, size]);
	return anchor;
}

test('the 216 shoulder cells follow the body frame and direction with the same origin and scale', () => {
	checkStrip('cos_icons', 32, 3);
	const sprites = new Sprites();
	for (const hero of Object.keys(HEROES)) for (const sitting of [false, true]) {
		const id = sitting ? 'sit_' + hero : hero;
		const key = 'cos_' + hero + (sitting ? '_sit' : '');
		const frames = sitting ? 4 : 5;
		assert.deepEqual(checkStrip(key, 96, 3 * frames), atlas[hero].anchor);
		const body = { id, cw: 96, ch: 96, ax: 48, ay: 90, img: 'body', flip: 'left' };
		const calls = [];
		const ctx = { drawImage: (...args) => calls.push(args) };
		const draw = (k, flip, cos) => {
			calls.length = 0;
			blitHero(ctx, sprites, body, k, 120, 45, 0.5, flip, cos);
		};
		draw(1, true, 'hunter');
		assert.deepEqual(calls, [['left', 96, 0, 96, 96, 96, 0, 48, 48]]);
		sprites.map.set(key, { ...body, img: 'detail', flip: 'mirror' });
		for (const cos of [null, 'missing']) {
			draw(0, false, cos);
			assert.equal(calls.length, 1);
		}
		for (const [i, cos] of Object.keys(COSMETICS).entries()) for (let k = 0; k < frames; k++) for (const flip of [true, false]) {
			draw(k, flip, cos);
			assert.deepEqual(calls, [
				[flip ? 'left' : 'body', k * 96, 0, 96, 96, 96, 0, 48, 48],
				[flip ? 'mirror' : 'detail', (3 * k + i) * 96, 0, 96, 96, 96, 0, 48, 48],
			]);
		}
	}
});
