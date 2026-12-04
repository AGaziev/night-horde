import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { ENEMY_TYPES, ENEMIES, ST } from '../public/shared/content.js';

// Issue #42: the final boss and attack telegraphs stay readable in a dense horde (client draw order only).
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'boss-readability-client-'));
try {
	fs.writeFileSync(path.join(tmp, 'package.json'), '{"type":"module"}');
	const dir = new URL('../public/js/', import.meta.url);
	for (const name of fs.readdirSync(dir).filter(name => name.endsWith('.js'))) {
		const source = fs.readFileSync(new URL(name, dir), 'utf8').replace(/'\/shared\/([^']+)'/g,
			(_, shared) => JSON.stringify(new URL('../public/shared/' + shared, import.meta.url).href));
		fs.writeFileSync(path.join(tmp, name), source);
	}
	const { Renderer } = await import(pathToFileURL(path.join(tmp, 'render.js')));
	const { E_STRIDE } = await import(pathToFileURL(path.join(tmp, 'game.js')));
	const ctx = new Proxy({}, { get: () => () => {}, set: () => true });
	const make = () => {
		const r = Object.create(Renderer.prototype);
		const n = ENEMY_TYPES.length, cap = 64;
		Object.assign(r, { tmp: { x: 0, y: 0 }, elites: [], ecount: new Int32Array(n), ex: [], ey: [], eh: [], eid: [], edx: [], est: [] });
		for (let i = 0; i < n; i++) for (const [k, T] of [['ex', Float32Array], ['ey', Float32Array], ['eh', Float32Array], ['eid', Int32Array], ['edx', Float32Array], ['est', Int32Array]]) r[k].push(new T(cap));
		r.visible = () => true;
		return r;
	};

	// 1. The Lord is drawn after spitters and bloaters (higher type indices) and after elites.
	const T = (id) => ENEMY_TYPES.indexOf(id);
	assert.ok(T('spitter') > T('boss') && T('bloater') > T('boss'), 'precondition: horde types after the Lord in ENEMY_TYPES');
	const r = make(), order = [];
	r.drawType = (_, ty, n) => { if (n) order.push(ENEMY_TYPES[ty]); };
	r.drawBoss = (_, x, y, now, ty) => order.push('boss:' + ENEMY_TYPES[ty]);
	r.drawElite = (_, el) => order.push('elite:' + ENEMY_TYPES[el.type]);
	r.drawStates = () => {};
	r.drawWindupWarnings = () => {};
	const row = (id, ty, x, st = 0) => [id, ty, x, 0, 100, st];
	const e = [...row(1, T('boss'), 0), ...row(2, T('spitter'), 10), ...row(3, T('bloater'), 20), ...row(4, T('bat'), 30)];
	e.push(...row(5, T('ghoul'), 40, ST.elite));
	assert.equal(e.length % E_STRIDE, 0);
	r.drawEnemies(ctx, { a: { eIdx: new Map(), e: [] }, b: { e, tm: 1 }, et: 1 }, 0);
	assert.equal(order.at(-1), 'boss:boss', `Lord drawn last, got ${order.join(' → ')}`);
	assert.ok(order.indexOf('spitter') < order.indexOf('boss:boss') && order.indexOf('bloater') < order.indexOf('boss:boss'));
	assert.equal(order.filter(o => o === 'boss:boss').length, 1, 'the Lord is drawn exactly once');

	// 2. Telegraph edges are drawn over enemies and under heroes; the tinted area stays under the horde.
	const calls = [];
	const d = make();
	for (const name of Object.getOwnPropertyNames(Renderer.prototype)) {
		if (name !== 'draw' && (name.startsWith('draw') || name === 'trackSlowPuddles')) d[name] = () => calls.push(name);
	}
	Object.assign(d, { ctx, w: 800, h: 600, dpr: 1, baseZoom: 1, idle: 0 });
	const local = { x: 0, y: 0 };
	const game = {
		isDirector: () => false, cameraAnchor: () => local, running: true, view: { b: { e: [], tm: 1 } }, local,
		shake: 0, visual: {}, blines: [], warns: [],
	};
	// Only the overlay/HUD after the world pass may need a DOM; any failure before the heroes are drawn is a real error.
	try { d.draw(game, 0.016); } catch (err) { if (!calls.includes('drawPlayers')) throw err; }
	const at = (n) => calls.indexOf(n);
	assert.ok(at('drawWarns') >= 0 && at('drawWarns') < at('drawEnemies'), 'telegraph areas under the horde');
	assert.ok(at('drawEnemies') < at('drawWarnEdges') && at('drawWarnEdges') < at('drawPlayers'), `edges between horde and heroes: ${calls.join(',')}`);

	// 3. Edges cover every live telegraph: one closed lane outline per charge lane and one ring + progress arc per circle.
	const ops = [];
	const rec = new Proxy({}, { get: (_, k) => (...a) => ops.push([k, ...a]), set: () => true });
	const g2 = { blines: [{ x1: 0, y1: 0, x2: 100, y2: 0, w: 80, t: 0.4, life: 0.8 }], warns: [{ x: 50, y: 50, r: 120, t: 0.3, life: 0.6 }] };
	Renderer.prototype.drawWarnEdges.call(make(), rec, g2, 0);
	assert.equal(ops.filter(o => o[0] === 'closePath').length, 1, 'lane outline');
	const arcs = ops.filter(o => o[0] === 'arc');
	assert.ok(arcs.some(a => a[3] === 120), 'full ring of the circle');
	assert.ok(arcs.some(a => Math.abs(a[3] - 60) < 1e-9), 'progress arc at t/life');
	assert.ok(ops.filter(o => o[0] === 'stroke').length >= 2, 'dark under-stroke and bright dashed edge');
	ops.length = 0;
	Renderer.prototype.drawWarnEdges.call(make(), rec, { blines: [], warns: [] }, 0);
	assert.equal(ops.length, 0, 'no canvas work without telegraphs');
	assert.ok(ENEMIES.boss.boss);
	console.log('Boss readability client: Lord over the horde and elites, telegraph edges between horde and heroes: OK');
} finally { fs.rmSync(tmp, { recursive: true, force: true }); }
