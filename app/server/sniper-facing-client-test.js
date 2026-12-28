import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { test } from 'node:test';
import { ENEMY_TYPES, ST } from '../public/shared/content.js';

// Issue #360: in its windup the Sniper («Трубач») faces its volley — the side comes from the server bit ST.aimLeft,
// not from the client walk direction; outside the windup the sprite faces the way it moves, as before.
for (const type of ['sniper', 'spitter']) test(type + ' смотрит в сторону выстрела при замахе и по движению при ходьбе', async () => {
	const typeIndex = ENEMY_TYPES.indexOf(type);
	const originalDocument = Object.getOwnPropertyDescriptor(globalThis, 'document');
	Object.defineProperty(globalThis, 'document', { configurable: true, value: { getElementById: () => null, createElement: () => ({}) } });
	const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'sniper-facing-'));
	try {
		fs.writeFileSync(path.join(tmp, 'package.json'), '{"type":"module"}');
		const dir = new URL('../public/js/', import.meta.url);
		for (const name of fs.readdirSync(dir).filter((n) => n.endsWith('.js'))) {
			const source = fs.readFileSync(new URL(name, dir), 'utf8').replace(/'\/shared\/([^']+)'/g,
				(_, shared) => JSON.stringify(new URL('../public/shared/' + shared, import.meta.url).href));
			fs.writeFileSync(path.join(tmp, name), source);
		}
		const { Renderer } = await import(pathToFileURL(path.join(tmp, 'render.js')));
		const calls = [];
		const ctx = new Proxy({}, {
			get: (_, key) => key === 'createRadialGradient' || key === 'createLinearGradient' ? () => ({ addColorStop() {} }) : (...args) => calls.push([key, ...args]),
			set: () => true,
		});
		const strip = { img: { side: 'right' }, flip: { side: 'left' }, cw: 64, ch: 64, frames: 4, walk: 2, attack: [2, 2], fps: 8, ax: 32, ay: 60, body: 17 };
		const renderer = Object.create(Renderer.prototype);
		renderer.sprites = { get: (id) => (id === type ? strip : null) };
		const side = (st, dx) => {
			const buf = (v) => Object.assign(new Array(ENEMY_TYPES.length).fill(null).map(() => [0]), { [typeIndex]: [v] });
			Object.assign(renderer, { ex: buf(0), ey: buf(0), eid: buf(7), est: buf(st), edx: buf(dx) });
			calls.length = 0;
			renderer.drawEnemySprites(ctx, typeIndex, 1, 1.25);
			const drawn = calls.filter(([k]) => k === 'drawImage');
			assert.equal(drawn.length, 1, 'стрелок нарисован один раз');
			if (type === 'spitter' && (st & ST.windup)) assert.equal(drawn[0][2], 0, 'на замахе ноги стоят');
			return drawn[0][1].side;
		};
		assert.equal(side(ST.windup | ST.aimLeft, 2), 'left', 'windup to the left while drifting right: faces the volley');
		assert.equal(side(ST.windup, -2), 'right', 'windup to the right while drifting left: faces the volley');
		assert.equal(side(0, -2), 'left', 'walking left: faces left as before');
		assert.equal(side(0, 2), 'right', 'walking right: faces right as before');
		assert.equal(side(ST.aimLeft, 2), 'right', 'a stray bit without the windup does not turn it');
	} finally {
		fs.rmSync(tmp, { recursive: true, force: true });
		if (originalDocument) Object.defineProperty(globalThis, 'document', originalDocument); else delete globalThis.document;
	}
});
