import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { Room } from './game.js';
import { ENEMY_TYPES } from '../public/shared/content.js';
import { WANDERERS } from '../public/shared/living-encounters.js';

const hooks = registerHooks({
	resolve(id, context, next) {
		return next(id.startsWith('/shared/') ? new URL('../public' + id, import.meta.url).href : id, context);
	},
});
const { Renderer } = await import('../public/js/render.js');
hooks.deregister();
const r = new Room('HUNT', () => {});
r.setRuleset('living');
r.addPlayer(1, 'Hero', 'ranger');
r.start();
const team = [...r.heroes.values()];
const calls = [];
const ctx = new Proxy({}, {
	get: (_, method) => (...args) => calls.push([method, ...args]),
	set: (_, key, value) => (calls.push([key, value]), true),
});
const renderer = Object.create(Renderer.prototype);
renderer.sprites = { visual: body => ({ img: body, cw: 32, ch: 32, ax: 16, ay: 30, body: 16, walk: 1 }) };
const buf = v => ENEMY_TYPES.map(() => [v]);
const shapes = new Set();
for (const def of Object.values(WANDERERS)) {
	const e = r.spawnEnemy(def.id, team, 1, [80, 60]);
	const draw = () => {
		calls.length = 0;
		Object.assign(renderer, { ex: buf(80), ey: buf(60), eid: buf(1), est: buf(r.enemyState(e)), edx: buf(0) });
		renderer.drawEnemySprites(ctx, e.type, 1, .5);
		assert.deepEqual(calls.filter(([op]) => op === 'drawImage').map(c => c[1]), [def.body]);
		assert(calls.some(([, value]) => value === def.color), def.name);
		return calls.map(c => c[0]).join();
	};
	shapes.add(draw());
	e.windT = 1;
	draw();
	assert(calls.some(([op]) => op === 'arc'), 'visible cast warning');
}
assert.equal(shapes.size, 3, 'specialists must differ by silhouette, not only colour');
console.log('PASS three sprite silhouettes and cast markers');
