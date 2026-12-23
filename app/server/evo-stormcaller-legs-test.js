// #699. The cloud treads on the main lightning: legs, bodies and damage by how fat it is.
import test from 'node:test';
import assert from 'node:assert/strict';
import { treads, waits, legs } from './evo-stormcaller-cloud.js';

const body = (id, x, y, o = {}) => ({ id, x, y, r: 12, dead: false, def: {}, ...o });
function scene(n, enemies, o = {}) {
	const hits = [], fx = [], k = { x: 0, y: 0, n, at: 0, leap: null, boom: 0, held: [], ...o };
	const room = { time: 10, maxEnemyR: 20, fx, enemies, grid: { query: (x, y, r) => enemies.filter(e => Math.hypot(e.x - x, e.y - y) <= r) },
		nearestFrom: (p, seen, range) => enemies.filter(e => !e.dead && !seen.includes(e) && Math.hypot(e.x - p.x, e.y - p.y) <= range).sort((a, b) => Math.hypot(a.x - p.x, a.y - p.y) - Math.hypot(b.x - p.x, b.y - p.y))[0] ?? null,
		hurtEnemy: (e, dmg) => { hits.push([e.id, dmg]); return dmg; } };
	const h = { pid: 1, x: 85, y: 0 }, after = [];
	return { c: { room, h, s: { stormcallerCloud: k }, b: {}, area: 1, power: 10, mul: 1, range: 336, target: enemies[0] }, k, hits, fx, after, api: { targetFor: () => enemies.find(e => !e.dead), afterStorm: (c, end) => after.push(end) } };
}
const pack = n => Array.from({ length: n }, (_, i) => body(i + 1, -140 + (i % 6) * 50, i < 6 ? -40 : 40));

test('#699 One, two and three legs, never fewer bodies than the plain chain, bounded damage', () => {
	for (const [n, count, bodies, sum] of [[0, 1, 3, 3], [3, 1, 3, 3], [4, 2, 4, 3], [7, 2, 4, 3], [8, 3, 6, 3.2], [14, 3, 6, 3.2]]) {
		const q = scene(n, pack(12));
		legs(q.c, {}, q.api);
		assert.equal(q.fx.find(f => f[0] === 'forgefx')[5], count, 'legs at ' + n);
		assert.equal(q.hits.length, bodies);
		assert.equal(new Set(q.hits.map(x => x[0])).size, bodies, 'nobody is struck twice');
		assert.ok(Math.abs(q.hits.reduce((a, x) => a + x[1], 0) / 10 - sum) < 1e-9);
		assert.equal(q.hits.find(x => x[0] === 1)[1], 10, 'her own target takes the whole shot');
		assert.equal(q.after.length, 1, 'the attack cards answer once');
	}
});

test('#699 A lone boss takes one whole blow whatever the cloud has eaten', () => {
	for (const n of [0, 5, 14]) {
		const q = scene(n, [body(1, 20, 0, { boss: true })]);
		legs(q.c, {}, q.api);
		assert.deepEqual(q.hits, [[1, 10]]);
	}
});

test('#699 A shot next to the thunder waits, a target lost meanwhile is replaced', () => {
	const q = scene(9, pack(6), { at: 10.1 });
	assert.ok(waits(q.k, 10));
	assert.ok(waits({ ...q.k, at: 0, boom: 9.8 }, 10));
	assert.ok(!waits({ ...q.k, at: 0, boom: 9.6 }, 10));
	q.c.target.dead = true;
	assert.notEqual(treads({ ...q.c, aim: q.api.targetFor }, q.k).target, q.c.target);
});
