// #699. The cloud treads on the main lightning: legs, bodies and damage by how fat it is.
import test from 'node:test';
import assert from 'node:assert/strict';
import { treads, waits, legs } from './evo-stormcaller-cloud.js';
import { registerHooks } from 'node:module';

// The browser serves /shared from public.
registerHooks({ resolve: (name, ctx, next) => next(name.startsWith('/shared/') ? new URL('../public' + name, import.meta.url).href : name, ctx) });
const { Squad } = await import('../public/js/squad-clarity.js');
const { Sound } = await import('../public/js/audio.js');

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

test('#699 One, two and three legs, as many bodies and as much damage as the plain chain', () => {
	for (const [n, count, bodies, sum] of [[0, 1, 3, 3], [3, 1, 3, 3], [4, 2, 3, 3], [7, 2, 3, 3], [8, 3, 3, 3], [14, 3, 3, 3]]) {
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

test('#699 The extra legs step over whoever cannot be hurt and over the catch in the belly', () => {
	const foes = [body(1, -100, 0), body(2, 5, 0), body(3, 40, 40, { immuneT: 99 }), body(4, -40, 40, { outpost: true }), body(5, 60, -40), body(6, -50, -50)];
	const q = scene(0, foes, { load: [foes[1]] });
	legs(q.c, {}, q.api);
	assert.equal(q.fx[0][5], 3, 'as thick as those of a fat one');
	assert.equal(q.fx[0].length, 6 + 2 * 2, 'a catch leaves two legs');
	assert.deepEqual(q.hits.map(x => x[0]).sort(), [1, 6]);
	const fat = scene(14, foes);
	legs(fat.c, {}, fat.api);
	assert.equal(fat.fx[0].length, 6 + 3 * 2, 'three without it');
	assert.deepEqual(fat.hits.map(x => x[0]).sort(), [1, 2, 6]);
	const own = scene(0, foes, { load: [foes[1]] });
	own.c.target = foes[1];
	legs(own.c, {}, own.api);
	assert.ok(own.hits.length && own.hits.every(x => x[0] !== 2), 'not even when it was her own target');
});

test('#699 The jumps far from her carry her number, so the allies see whose lightning it is', () => {
	const q = scene(0, pack(12)), near = { pid: 2, x: -140, y: -40 };
	legs(q.c, {}, q.api);
	const zaps = q.fx.filter(f => f[0] === 'zap');
	assert.equal(zaps.length, 2);
	assert.ok(zaps.every(f => f[5] === 1));
	const row = pid => Object.assign([], { 0: pid, 8: 0 }), at = { 1: q.c.h, 2: near };
	const squad = new Squad(), game = { me: 2, meta: () => ({}), view: { tm: 1, b: { p: [row(1), row(2)] } }, playerPos: pid => at[pid],
		zaps: zaps.map(f => ({ pts: f.slice(1, 5), t: 0, by: f[5] })) };
	squad.update(game);
	assert.ok(game.zaps.every(z => z.by === 1), 'not the ally who stands next to the enemy');
	assert.ok(squad.loud(game.zaps[0].by) < 1);
});

test('#699 A shot from the cloud sounds like her lightning even when it does not jump', () => {
	const heard = [], at = { at: (key, game, x, y) => (heard.push([key, x, y]), null), playFx: Sound.prototype.playFx };
	const q = scene(0, [body(1, 20, 0, { boss: true })]), game = hero => ({ meta: () => ({ hero }) });
	legs(q.c, {}, q.api);
	const shot = q.fx.find(f => f[0] === 'forgefx');
	at.playFx(shot, game('stormcaller'));
	assert.deepEqual(heard, [['zap', 20, 0]]);
	at.playFx(shot, game('smith'));
	assert.equal(heard.length, 1);
});
