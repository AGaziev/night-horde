import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { ENEMY_TYPES, ENEMIES, ST, ELITE_R_MUL } from '../public/shared/content.js';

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

	// 1. The Lord is drawn after spitters and bloaters (higher type indices) and after an elite standing no lower.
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

	// 1b. Issue #136: bosses and elites are drawn by depth among themselves — the lower feet (larger y) go on top.
	const depth = (rows) => {
		const m = make(), seq = [];
		m.drawType = () => {}; m.drawStates = () => {}; m.drawWindupWarnings = () => {};
		m.drawBoss = (_, x, y, now, ty) => seq.push('boss:' + ENEMY_TYPES[ty] + '@' + y);
		m.drawElite = (_, el) => seq.push('elite:' + ENEMY_TYPES[el.type] + '@' + el.y);
		const flat = rows.flatMap(([id, ty, y, st = 0]) => [id, T(ty), 0, y, 100, st]);
		m.drawEnemies(ctx, { a: { eIdx: new Map(), e: [] }, b: { e: flat, tm: 1 }, et: 1 }, 0);
		return seq;
	};
	assert.deepEqual(depth([[1, 'boss', 0], [2, 'ghoul', 200, ST.elite]]), ['boss:boss@0', 'elite:ghoul@200'],
		'an elite standing below the Lord covers him');
	assert.deepEqual(depth([[1, 'boss', 200], [2, 'ghoul', 0, ST.elite]]), ['elite:ghoul@0', 'boss:boss@200'],
		'the Lord standing below an elite covers it');
	assert.deepEqual(depth([[1, 'ram', 300], [2, 'ghoul', 250, ST.elite], [3, 'boss', 100], [4, 'bat', -50, ST.elite], [5, 'brood', 180]]),
		['elite:bat@-50', 'boss:boss@100', 'boss:brood@180', 'elite:ghoul@250', 'boss:ram@300'], 'several bosses and elites interleave by y');
	// Feet, not centres: at equal centres the larger body reaches lower and is drawn later.
	const lordFeet = ENEMIES.boss.r * 0.85, eliteFeet = ENEMIES.ghoul.r * ELITE_R_MUL * 0.85;
	assert.ok(lordFeet > eliteFeet, 'precondition: the Lord is larger than an elite ghoul');
	assert.deepEqual(depth([[1, 'boss', 0], [2, 'ghoul', 0, ST.elite]]), ['elite:ghoul@0', 'boss:boss@0'], 'equal centres: the Lord\'s feet are lower');
	const shift = lordFeet - eliteFeet + 1;
	assert.deepEqual(depth([[1, 'boss', 0], [2, 'ghoul', shift, ST.elite]]), ['boss:boss@0', 'elite:ghoul@' + shift], 'an elite whose feet are lower covers the Lord');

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

	// 4. Step 2: the Lord's mark is drawn after the effects and damage numbers, so the fight centre cannot hide him.
	assert.ok(at('drawBossMarks') > at('drawEffects') && at('drawBossMarks') > at('drawHordeCombatFx')
		&& at('drawBossMarks') > at('drawReactions'), `Lord mark over effects and numbers: ${calls.join(',')}`);

	// 5. v43 (#42, the owner's signal on the gold contour): no permanent outline; a windup ring in the telegraph colours
	// while he winds up, a flat ground ring at his feet in the window after his hit; other bosses and an empty frame stay clean.
	const BT = T('boss'), R = ENEMIES.boss.r;
	const lordAt = (x, y, st = 0, ty = BT, open = 0) => {
		const m = make();
		m.ecount[ty] = 1; m.ex[ty][0] = x; m.ey[ty][0] = y; m.est[ty][0] = st; m.lordOpen = open;
		return m;
	};
	const marks = (m) => { ops.length = 0; Renderer.prototype.drawBossMarks.call(m, rec, 0); return ops.filter(o => o[0] === 'arc' || o[0] === 'ellipse'); };
	assert.equal(marks(lordAt(100, 50)).length, 0, 'no permanent outline around the Lord');
	const wind = marks(lordAt(100, 50, ST.windup));
	assert.ok(wind.length >= 1 && wind.every(a => a[0] === 'arc' && a[1] === 100 && a[2] === 50 && a[3] > R), 'windup ring centred, outside the body');
	assert.ok(ops.filter(o => o[0] === 'fill').length === 0, 'strokes only: the cues never cover the sprite');
	const win = marks(lordAt(100, 50, 0, BT, 0.9));
	assert.ok(win.length === 1 && win[0][0] === 'ellipse' && win[0][1] === 100 && win[0][2] > 50 && win[0][4] < win[0][3], 'window: a flat ring at his feet');
	assert.equal(marks(make()).length, 0, 'no Lord — no canvas work');
	assert.equal(ops.length, 0);
	const other = ENEMY_TYPES.findIndex((t, i) => ENEMIES[t].boss && i !== BT);
	assert.ok(other >= 0, 'precondition: a non-finale boss type exists');
	assert.equal(marks(lordAt(100, 50, ST.windup, other, 0.9)).length, 0, 'only the finale Lord gets the cues');

	// 5b. #42 visual review: no yellow windup disc under the Lord's sprite (it read as a permanent golden aura in the duel);
	// other bosses keep theirs.
	const windupFills = (ty) => {
		const seen = [];
		const c = new Proxy({}, { get: (o, k) => (k in o ? o[k] : (...a) => { if (k === 'fill') seen.push(o.fillStyle); }), set: (o, k, v) => { o[k] = v; return true; } });
		// The glow comes before the sprite; the test renderer has no sprites, so the call may stop right after it.
		try { Renderer.prototype.drawBoss.call(make(), c, 0, 0, 0, ty, ST.windup); } catch { /* no sprite store */ }
		return seen.filter((f) => String(f).startsWith('rgba(255,235,59'));
	};
	assert.equal(windupFills(BT).length, 0, "no windup disc under the Lord");
	assert.ok(windupFills(other).length > 0, "other bosses keep their windup glow");

	// 6. Death particles and damage numbers over the Lord's body are dimmed; elsewhere they keep full strength.
	const seen = [];
	const actx = new Proxy({ globalAlpha: 1 }, {
		get: (o, k) => (k in o ? o[k] : (...a) => { if (k === 'fillText') seen.push([a[0], o.globalAlpha]); }),
		set: (o, k, v) => { o[k] = v; return true; },
	});
	const fills = [];
	const pctx = new Proxy({ globalAlpha: 1 }, {
		get: (o, k) => (k in o ? o[k] : (...a) => { if (k === 'fillRect') fills.push([a[0], o.globalAlpha]); }),
		set: (o, k, v) => { o[k] = v; return true; },
	});
	const parts = { rings: [], slashes: [], zaps: [], numbers: [], particles: [
		{ x: 100, y: 50, size: 4, color: '#fff', t: 0, life: 1 }, { x: 900, y: 50, size: 4, color: '#fff', t: 0, life: 1 },
	] };
	Renderer.prototype.drawEffects.call(lordAt(100, 50), pctx, parts);
	assert.ok(fills[0][1] < 0.5 && fills[1][1] === 1, `particles over the Lord dimmed: ${JSON.stringify(fills)}`);
	const fx = { rings: [], slashes: [], zaps: [], particles: [], numbers: [
		{ x: 100, y: 50 + R * 0.2, v: 11, t: 0 }, { x: 900, y: 50, v: 22, t: 0 },
		{ x: 100, y: 50, v: 33, t: 0, crit: true, mine: true }, { x: 900, y: 900, v: 44, t: 0, crit: true, mine: true },
	] };
	Renderer.prototype.drawEffects.call(lordAt(100, 50), actx, fx);
	const alpha = (v) => seen.find(s => s[0] === v || s[0] === v + '!')[1];
	assert.ok(alpha(11) < 0.5 && alpha(33) < 0.5, `numbers over the Lord dimmed: ${JSON.stringify(seen)}`);
	assert.equal(alpha(22), 1); assert.equal(alpha(44), 1);
	seen.length = 0;
	Renderer.prototype.drawEffects.call(make(), actx, fx);
	assert.equal(alpha(11), 1, 'no Lord on screen — numbers untouched');
	console.log('Boss readability client: Lord over the horde, bosses and elites by feet depth, telegraph edges between horde and heroes, Lord mark over effects, numbers and particles dimmed over the Lord: OK');
} finally { fs.rmSync(tmp, { recursive: true, force: true }); }
