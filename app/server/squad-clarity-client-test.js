import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { after, test } from 'node:test';
import { ENEMY_TYPES, PROJECTILE_KINDS, ST, TICK_HZ } from '../public/shared/content.js';
import { gearOf } from '../public/shared/arsenal.js';
import { Room } from './game.js';
import { extraRow } from './evo-knight.js';
import { harmless as safe } from './evo-puppet.js';
import { requestDash } from './mobility.js';

// Issue #701: who is dangerous, who is out of the fight and whose move this is.
const originalDocument = Object.getOwnPropertyDescriptor(globalThis, 'document');
// A canvas with pixels: enough for the recoloured copies of a sheet.
function canvas() {
	let data = null;
	return { width: 0, height: 0, data: () => data, getContext() {
		return { drawImage: img => { data = new Uint8ClampedArray(img.pixels ?? img.data()); },
			getImageData: () => ({ data }), putImageData: d => { data = d.data; } };
	} };
}
Object.defineProperty(globalThis, 'document', { configurable: true, value: { getElementById: () => null, createElement: canvas } });
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'squad-clarity-'));
fs.writeFileSync(path.join(tmp, 'package.json'), '{"type":"module"}');
const dir = new URL('../public/js/', import.meta.url);
for (const name of fs.readdirSync(dir).filter(n => n.endsWith('.js'))) {
	fs.writeFileSync(path.join(tmp, name), fs.readFileSync(new URL(name, dir), 'utf8').replace(/'(?:\.\.)?\/shared\/([^']+)'/g,
		(_, shared) => JSON.stringify(new URL('../public/shared/' + shared, import.meta.url).href)));
}
const { Squad, dress, harmless, toneOf, outline, recolour, ALLY, UNKNOWN, RIM_RANGE, warm } = await import(pathToFileURL(path.join(tmp, 'squad-clarity.js')));
const { Renderer } = await import(pathToFileURL(path.join(tmp, 'render.js')));
const { P } = await import(pathToFileURL(path.join(tmp, 'game.js')));
const { skins } = await import(pathToFileURL(path.join(tmp, 'evo-knight.js')));
const { drawWeapons } = await import(pathToFileURL(path.join(tmp, 'evo-weapons.js')));
after(() => {
	fs.rmSync(tmp, { recursive: true, force: true });
	if (originalDocument) Object.defineProperty(globalThis, 'document', originalDocument); else delete globalThis.document;
});

const row = (pid, st = 0) => { const r = []; r[P.pid] = pid; r[P.st] = st; return r; };
const at = { 1: { x: 0, y: 0 }, 2: { x: 400, y: 0 } };
const game = (more = {}, rows = [row(1), row(2)]) => ({ me: 1, view: { tm: 10, b: { p: rows, z: [] } }, playerPos: (pid, out) => Object.assign(out, at[pid]),
	shots: new Map(), lobs: new Map(), rings: [], zaps: [], ...more });

// A canvas context that writes down the look of everything it paints.
function recorder() {
	const out = [], stack = [], own = { globalAlpha: 1 };
	const ctx = new Proxy(own, { get(o, k) {
		if (k in o) return o[k];
		return (...a) => {
			if (k === 'save') stack.push({ ...o });
			if (k === 'restore') Object.assign(o, stack.pop());
			if (['fill', 'stroke', 'fillText', 'drawImage', 'fillRect'].includes(k)) out.push({ k, a, alpha: o.globalAlpha, ink: k === 'stroke' ? o.strokeStyle : o.fillStyle, font: o.font });
			if (k.endsWith?.('Gradient')) return { addColorStop() {} };
			if (k === 'measureText') return { width: 9, actualBoundingBoxLeft: 4, actualBoundingBoxRight: 4, actualBoundingBoxAscent: 4, actualBoundingBoxDescent: 4 };
		};
	} });
	return { ctx, out, top: () => Math.max(...out.map(q => q.alpha)) };
}
const strip = () => { const img = { width: 8, height: 8, pixels: new Uint8ClampedArray(256).fill(200) }; return { img, flip: img, cw: 8, ch: 8, frames: 1, walk: 1, fps: 0, ax: 4, ay: 4, body: 8 }; };
const nothing = { rings: [], arcs: [], cones: [], crescents: [], zaps: [], numbers: [], coals: [], particles: [], ghosts: [], coldWaves: [], shots: new Map(), hostile: new Map() };
function renderer(more = {}) {
	return Object.assign(Object.create(Renderer.prototype), { w: 1280, h: 720, dpr: 1, camX: 0, camY: 0, zoom: 1, vx0: -900, vx1: 900, vy0: -900, vy1: 900, tmp: {}, squad: new Squad(),
		sprites: { ready: false, get: () => null }, ecount: {}, ex: {}, ey: {}, fallenTargets: [], ...more });
}

test('a big one lured by the cape bites in the room and does not look harmless on the screen', () => {
	const dt = 1 / TICK_HZ, r = new Room('PLAY', () => {}, { smithy: true, forgeItems: true, forgeLevels: true });
	r.setMode('lunch');
	r.addPlayer(1, 'Guard', 'knight');
	r.addPlayer(2, 'Friend', 'alchemist');
	assert.ok(r.start());
	r.spawn = () => {};
	r.bossAt = [];
	r.enemies.length = 0;
	const h = r.heroes.get(1), friend = r.heroes.get(2);
	h.x = h.y = 0;
	friend.x = friend.y = 1500;
	h.arsenal = gearOf(['knightOle']);
	r.recalcMods(h);
	for (const q of [h, friend]) q.maxHp = q.hp = 1e6;
	for (const q of [h, friend]) for (const w of q.weapons.values()) w.t = 1e9;
	const spawn = (type, x, y) => { const e = r.spawnEnemy(type, [h], 1, [x, y]); e.hp = e.maxHp = 1e6; return e; };
	for (let i = 0; i < 10; i++) spawn('ghoul', 230 + i % 4 * 34, (i % 5 - 2) * 30);
	const brutes = [spawn('brute', 250, 60), spawn('brute', 250, -60)];
	r.rebuildGrid();
	let lured = 0, led = 0, own = 0, other = 0;
	for (let i = 0; i < TICK_HZ * 1.6; i++) {
		const x = i < TICK_HZ * .45 ? 1 : 0, step = h.speed * h.mods.speedMul * dt;
		if (!h.dash && i < TICK_HZ * .65) r.onPos(1, { x: h.x + x * step, y: h.y - (1 - x) * step, fx: x, fy: x - 1, epoch: h.moveEpoch ?? 0 });
		r.tick(dt);
		const extra = extraRow(h, r);
		if (!extra) continue;
		const row1 = row(1), tm = r.time, b = { p: [row1], e: r.enemies.flatMap(e => [e.id, ENEMY_TYPES.indexOf(e.type)]), eIdx: new Map(r.enemies.map((e, n) => [e.id, n * 2])) };
		row1[P.arsenal] = [];
		row1[P.arsenal][9] = extra;
		const g = me => ({ me, view: { a: null, b, t: 1, tm }, meta: () => ({ hero: 'knight' }), playerPos: (pid, out) => Object.assign(out, { x: h.x, y: h.y }), forgeFx: new Map() });
		const looks = new Map();
		skins({ game: g(1), row: row1, extra, tm, events: [], own: true, x: h.x, y: h.y }, (id, skin) => looks.set(id, skin), () => {});
		for (const e of r.enemies) if (e.hold) {
			if (!safe(e, r.time)) assert.equal(harmless(0, looks.get(e.id)), false, `${e.type} ${e.hold.key} still bites`);
			else led += harmless(0, looks.get(e.id));
			if (e.hold.key === 'lure') lured++;
		}
		for (const me of [1, 2]) {
			const c = recorder(), art = strip();
			drawWeapons(c.ctx, { sprites: { ready: true, get: () => art }, tmp: {} }, g(me), tm, 'front');
			if (me === 1) own = Math.max(own, c.top()); else other = Math.max(other, c.top());
		}
	}
	assert.ok(lured > 0 && brutes.length === 2, 'the big ones were lured');
	assert.ok(led > 0, 'the caught ghouls do look harmless');
	assert.ok(other > 0 && other < own * .4, `the move of a companion is quieter: ${other} against ${own}`);
});

test('#705 everybody the knight leads looks exactly as dangerous as he is: running to the springboard and running to the gate', () => {
	const dt = 1 / TICK_HZ, r = new Room('PLAY', () => {}, { smithy: true, forgeItems: true, forgeLevels: true });
	r.setMode('lunch');
	r.addPlayer(1, 'Guard', 'knight');
	assert.ok(r.start());
	r.spawn = () => {};
	r.bossAt = [];
	r.enemies.length = 0;
	const h = r.heroes.get(1), seen = { run: 0, rush: 0 };
	h.x = h.y = 0;
	h.arsenal = gearOf(['outpost', 'knightSpringboard']);
	r.recalcMods(h);
	h.maxHp = h.hp = 1e6;
	for (const w of h.weapons.values()) w.t = 1e9;
	for (let i = 0; i < 24; i++) { const e = r.spawnEnemy('ghoul', [h], 1, [170 + i % 4 * 34, (i % 6 - 2.5) * 30]); e.hp = e.maxHp = 1e6; }
	r.rebuildGrid();
	for (let i = 0; i < TICK_HZ * 9; i++) {
		// Stands for the gate, dashes for the springboard, stands again.
		if (i === TICK_HZ * 3) requestDash(r, 1, { run: r.runLog?.id, request: 1, expiresAt: Date.now() + 1000, x: -1, y: 0 });
		if (!h.dash) r.onPos(1, { x: h.x, y: h.y, fx: 1, fy: 0, epoch: h.moveEpoch ?? 0 });
		r.tick(dt);
		const extra = extraRow(h, r), looks = new Map();
		if (!extra) continue;
		const b = { e: r.enemies.flatMap(e => [e.id, ENEMY_TYPES.indexOf(e.type)]), eIdx: new Map(r.enemies.map((e, n) => [e.id, n * 2])) };
		skins({ game: { view: { b }, enemyPos: () => null }, row: row(1), extra, tm: r.time, events: [], own: true, x: h.x, y: h.y }, (id, skin) => looks.set(id, skin), () => {});
		// The start is rounded to a hundredth: in its first tick a pose may still be ahead of the clock.
		const others = new Map();
		skins({ game: { view: { b }, enemyPos: () => null }, row: row(1), extra, tm: r.time, events: [], own: false, x: h.x, y: h.y }, (id, skin) => others.set(id, skin), () => {});
		for (const e of r.enemies) if (e.hold?.key in seen && r.time > e.hold.from + .01) {
			seen[e.hold.key]++;
			if (e.hold.key === 'rush') assert.equal(others.get(e.id).alpha, 1, 'whoever bites is not paler for a companion');
			assert.equal(harmless(0, looks.get(e.id)), safe(e), e.hold.key);
		}
	}
	assert.ok(seen.run > 20 && seen.rush > 20, JSON.stringify(seen));
});

test('#705 every sheet of a led body is painted ahead', () => {
	const read = name => fs.readFileSync(new URL(name, dir), 'utf8'), ahead = new Set(read('render.js').match(/^const LED_SHEETS = (.*);$/m)[1].match(/evo_\w+/g));
	const real = Object.keys(JSON.parse(fs.readFileSync(new URL('../public/sprites/manifest.json', import.meta.url), 'utf8')));
	for (const id of ahead) assert.ok(real.includes(id), id + ' is no sprite');
	// The bodies of the stormcaller are being redrawn in #694 and join the list after it.
	for (const name of fs.readdirSync(dir).filter(n => /^evo-\w.*\.js$/.test(n) && n !== 'evo-stormcaller.js'))
		for (const [, look] of read(name).matchAll(/sheet: ([^,;]*)/g)) for (const [id] of look.matchAll(/evo_\w+/g)) if (real.includes(id)) assert.ok(ahead.has(id), `${id} of ${name}`);
	// The knight builds his names out of a table of poses.
	const poses = [...read('evo-knight.js').match(/^const poses = {([^}]*)}/m)[1].matchAll(/\['(\w+)', \d+\]/g)].map(m => 'evo_knight_' + m[1]);
	assert.ok(poses.length > 8);
	for (const id of poses) assert.ok(ahead.has(id), id);
	assert.ok(ahead.has('evo_ranger_brute') && ahead.has('evo_ranger_bodies'));
});

test('every effect of a companion is drawn quieter than the own one, alone nothing changes', () => {
	const kinds = {
		zaps: pid => ({ zaps: [{ by: pid, t: 0, pts: [0, 0, 50, 50] }] }),
		rings: pid => ({ rings: [{ pid, x: 0, y: 0, r0: 5, r1: 40, t: 0, life: 1, color: '#fff' }] }),
		arcs: pid => ({ arcs: [{ pid, x: 0, y: 0, a: 0, half: 1, range: 60, t: 0, life: 1, kind: 0 }] }),
		cones: pid => ({ cones: [{ pid, a: 0, half: 1, range: 60, t: 0 }] }),
		crescents: pid => ({ crescents: [{ pid, r: 60, t: 0 }] }),
		shots: pid => ({ shots: new Map([[1, { authorPid: pid, owner: null, kind: 0, x: 200, y: 200, vx: 1, vy: 0, st: 0, show: true, look: null }]]) }),
	};
	const loudness = (make, pid, rows) => {
		const g = { ...game({}, rows), ...nothing, ...make(pid), hasWeapon: () => false, isDirector: () => false }, art = strip();
		const r = renderer({ hasWeapon: () => false, sprites: { ready: true, get: () => art } }), c = recorder();
		r.squad.update(g);
		if (g.cones.length) r.drawCones(c.ctx, g);
		else if (g.crescents.length) r.drawCrescents(c.ctx, g);
		else if (g.shots.size) r.drawShotSprites(c.ctx, [...g.shots.values()], 1);
		else if (g.arcs.length) r.drawArcs(c.ctx, g);
		else if (g.rings.length) r.drawRings(c.ctx, g, g.rings);
		else r.drawEffects(c.ctx, g);
		assert.ok(c.out.length);
		return Math.max(...c.out.filter(q => !g.shots.size || q.k === 'drawImage').map(q => q.alpha));
	};
	for (const [name, make] of Object.entries(kinds)) {
		const own = loudness(make, 1), other = loudness(make, 2);
		assert.ok(own > 0 && Math.abs(other / own - ALLY) < .01, `${name}: ${other} against ${own}`);
		assert.equal(loudness(make, 1, [row(1)]), own, name);
	}
});

test('plain numbers are smaller in a squad, the size of a solo run stays', () => {
	const font = rows => {
		const g = { ...game({}, rows), ...nothing, numbers: [{ x: 0, y: 0, v: 7, t: 0 }] }, r = renderer(), c = recorder();
		r.squad.update(g);
		r.drawEffects(c.ctx, g);
		return c.out.find(q => q.k === 'fillText').font;
	};
	assert.match(font([row(1)]), /14px/);
	assert.match(font(), /12px/);
});

test('enemy shots wear the colour of danger, with a sheet and without it', () => {
	const shot = more => ({ show: true, x: 0, y: 0, vx: 1, vy: 0, st: 0, ...more }), sheet = strip();
	for (const sprites of [{ ready: true, get: () => sheet }, { ready: false, get: () => null }]) {
		const c = recorder();
		renderer({ sprites }).drawHostile(c.ctx, { hostile: new Map([[1, shot()], [2, shot({ r: 9 })]]) }, 1);
		for (const q of c.out) {
			if (q.k === 'drawImage') { assert.equal(q.a[0], dress(sheet, 'danger').img); continue; }
			if (typeof q.ink !== 'string') continue;
			const [red, green, blue] = q.ink[0] === '#' ? [1, 3, 5].map(i => parseInt(q.ink.slice(i, i + 2), 16)) : q.ink.match(/[\d.]+/g).map(Number);
			assert.ok(red >= green && red >= blue, q.ink);
		}
		assert.equal(c.out.some(q => q.k === 'drawImage'), sprites.ready);
	}
});

test('an effect keeps the author it had at its start, another run starts clean', () => {
	const squad = new Squad(), far = { x: 0, y: 600, owner: null }, ring = { x: 0, y: 600 };
	const g = game({ shots: new Map([[1, far]]), rings: [ring], lobs: new Map([[1, { x0: 0, y0: 0, x1: 150, y1: 150, st: 10, fuse: .3 }]]) });
	squad.update(g);
	far.y = ring.y = 0;
	squad.update(g);
	assert.deepEqual([squad.loud(far.by), squad.loud(ring.by)], [UNKNOWN, UNKNOWN]);
	assert.equal(squad.landed.length, 1);
	g.lobs.clear();
	g.view.tm = 1;
	squad.update(g);
	assert.equal(squad.landed.length, 0);
});

test('only a led, frozen or golden enemy looks harmless: a stunned and a trapped one still bite', () => {
	assert.equal(harmless(0, { calm: true }), true);
	assert.equal(harmless(ST.frozen), true);
	assert.equal(harmless(ST.gold), true);
	for (const st of [0, ST.stun, ST.root, ST.chill, ST.burn]) assert.equal(harmless(st, null), false);
	assert.equal(harmless(0, { lift: 4 }), false, 'a led body that still hurts keeps its colours');
	assert.equal(toneOf(ST.chill, null), 'chill');
	assert.equal(toneOf(ST.frozen | ST.chill, null), 'frozen');
	assert.equal(toneOf(ST.chill, { calm: true }), 'muted');
	assert.equal(toneOf(0, null), null);
});

test('the author is known by pid, by the place of the start or by the chain, else the effect is of middle strength', () => {
	const shots = new Map([[1, { x: 20, y: 0, owner: null }], [2, { x: 390, y: 0, owner: null }], [3, { x: 200, y: 300, owner: null }], [4, { x: 0, y: 0, owner: 2 }], [5, { x: 5, y: 0, owner: null, authorPid: 2 }]]);
	const zaps = [{ pts: [10, 0, 200, 200] }, { pts: [201, 199, 300, 300] }, { pts: [900, 900, 950, 950] }];
	const rings = [{ x: 0, y: 0, pid: 2 }, { x: 395, y: 5 }, { x: 0, y: 600 }];
	const g = game({ shots, zaps, rings }), squad = new Squad();
	squad.update(g);
	assert.deepEqual([...shots.values()].map(s => squad.loud(s.by)), [1, ALLY, UNKNOWN, ALLY, ALLY]);
	assert.deepEqual(zaps.map(z => squad.loud(z.by)), [1, 1, UNKNOWN]);
	assert.deepEqual(rings.map(r => squad.loud(r.by)), [ALLY, ALLY, UNKNOWN]);
	assert.ok(ALLY < UNKNOWN && UNKNOWN < 1);
});

test('a pool belongs to the one who threw the flask', () => {
	const lobs = new Map([[1, { x0: 0, y0: 0, x1: 150, y1: 150, st: 9.8, fuse: .3 }], [2, { x0: 400, y0: 0, x1: 600, y1: 100, st: 9.8, fuse: .3 }]]);
	const g = game({ lobs }), squad = new Squad();
	squad.update(g);
	lobs.clear();
	g.view.b.z = [71, 152, 149, 40, 72, 600, 100, 40, 73, -500, -500, 40];
	g.view.tm = 10.3;
	squad.update(g);
	assert.deepEqual([71, 72, 73].map(id => squad.loud(squad.zones.get(id))), [1, ALLY, UNKNOWN]);
	g.view.b.z = [];
	squad.update(g);
	assert.equal(squad.zones.size, 0);
});

test('a pile of plain numbers is thinned once, the own crit always stays', () => {
	const squad = new Squad(), n = (x, y, mine = false) => ({ x, y, t: 0, v: 9, mine });
	const list = [n(0, 0), n(5, 4), n(60, 0), n(3, 2, true)];
	squad.thin(list);
	assert.ok(list.every(q => q.quiet === undefined), 'nothing changes in a solo run');
	squad.update(game());
	squad.thin(list);
	assert.deepEqual(list.map(q => q.quiet), [false, true, false, false]);
	list.shift();
	squad.thin(list);
	assert.equal(list[0].quiet, true, 'a hidden number does not pop up later');
});

test('a solo run keeps the full strength of effects and has no rims', () => {
	const squad = new Squad();
	squad.update(game({}, [row(1)]));
	assert.equal(squad.loud(null), 1);
	assert.equal(squad.loud(2), 1);
	assert.equal(squad.rim(10, 10), false);
	squad.update(game());
	assert.equal(squad.rim(10, 10), true);
	assert.equal(squad.rim(RIM_RANGE + 1, 0), false);
	assert.deepEqual([squad.rim(130, 0), squad.rim(180, 0)], [true, false], '#705: only those about to bite');
	squad.update(game({}, [row(1, 1), row(2)]));
	assert.equal(squad.rim(10, 10), false, 'nobody hunts the fallen');
});

test('the rim stays inside its own frame and never touches the figure', () => {
	const w = 24, h = 5, p = new Uint8ClampedArray(w * h * 4), px = (x, y) => [...p.slice((y * w + x) * 4, (y * w + x) * 4 + 4)];
	p.set([10, 20, 30, 255], (2 * w + 11) * 4); // the last column of the first of two frames
	outline(p, w, h, 12);
	assert.deepEqual(px(11, 2), [10, 20, 30, 255]);
	for (const x of [10, 7]) {
		const [red, green, blue, alpha] = px(x, 2);
		assert.ok(red > 240 && green < 80 && blue < 80 && alpha === 255, '#705: red as an enemy shot, not orange as the own fire');
	}
	assert.ok(Math.max(...px(6, 2).slice(0, 3)) < 40 && px(6, 2)[3] === 255, 'a dark edge parts it from bright effects');
	assert.equal(px(12, 2)[3], 0, 'nothing in the neighbour frame');
	assert.equal(px(5, 2)[3], 0);
});

test('a recoloured body keeps its transparency and its light and shade', () => {
	for (const tone of ['muted', 'chill', 'frozen', 'danger']) {
		const p = new Uint8ClampedArray([20, 20, 20, 255, 230, 230, 230, 255, 9, 9, 9, 0]);
		recolour(p, tone);
		const sum = i => p[i] + p[i + 1] + p[i + 2];
		assert.ok(sum(4) > sum(0) + 150, tone);
		assert.deepEqual([...p.slice(8)], [9, 9, 9, 0]);
	}
});

test('frost climbs from the feet of a slowed enemy, a frozen one is ice from top to toe', () => {
	const grey = () => new Uint8ClampedArray(Array.from({ length: 8 * 10 }, () => [120, 110, 100, 255]).flat()), blue = (p, y) => p[y * 32 + 2] - p[y * 32];
	const slow = grey(), ice = grey();
	recolour(slow, 'chill', 8);
	recolour(ice, 'frozen', 8);
	assert.ok(blue(slow, 0) < 20 && blue(slow, 9) > 60);
	assert.ok(blue(ice, 0) > 60 && blue(ice, 9) > 60);
	const near = grey();
	recolour(near, 'chill', 8, true);
	assert.ok(blue(near, 6) < 20 && blue(near, 9) > 60, '#705: next to the hero only the feet are blue, it still bites');
	assert.ok(blue(slow, 6) > 60);
	// Two cells, the body of the first one ends higher: it has feet of its own.
	const bat = grey();
	for (let y = 5; y < 10; y++) for (let x = 0; x < 4; x++) bat[(y * 8 + x) * 4 + 3] = 0;
	const img = { width: 8, height: 10, pixels: bat }, cold = dress({ img, flip: img, cw: 4 }, 'chill', true).img.data();
	assert.ok(blue(cold, 4) > 60 && blue(cold, 2) < 20);
	const sheet = strip(), knees = rim => dress(sheet, 'chill', rim).img.data(), at = 5 * 32;
	assert.ok(knees(false)[at + 2] - knees(false)[at] > 60 && knees(true)[at + 2] - knees(true)[at] < 20, 'the copy with a rim is the one with blue feet');
});

test('the harmless are painted before the living, each body once, the near living one with a rim', () => {
	const T = ENEMY_TYPES.indexOf('skel'), pixels = new Uint8ClampedArray(8 * 8 * 4).fill(200);
	const img = { width: 8, height: 8, pixels }, strip = { img, flip: img, cw: 8, ch: 8, frames: 1, walk: 1, fps: 0, ax: 4, ay: 8, body: 13 };
	const drawn = [], ctx = new Proxy({}, { get: (_, k) => (...a) => { if (k === 'drawImage') drawn.push(a[0]); }, set: () => true });
	const r = Object.create(Renderer.prototype), buf = list => ENEMY_TYPES.map((_, i) => i === T ? list : []);
	r.sprites = { get: id => id === 'skel' ? strip : null };
	r.squad = new Squad();
	r.squad.update(game());
	r.skins = new Map([[12, { calm: true }]]);
	Object.assign(r, { ex: buf([50, 1000, 60, 70]), ey: buf([0, 0, 0, 0]), eid: buf([10, 11, 12, 13]), edx: buf([0, 0, 0, 0]), est: buf([0, 0, 0, ST.frozen]) });
	for (r.pass = 1; r.pass < 3; r.pass++) r.drawEnemySprites(ctx, T, 4, 1);
	assert.deepEqual(drawn, [dress(strip, 'muted').img, dress(strip, 'frozen').img, dress(strip, null, true).img, strip.img]);
	drawn.length = 0;
	r.pass = 0; // an elite is drawn alone
	r.drawEnemySprites(ctx, T, 4, 1);
	assert.equal(drawn.length, 4);
});

test('the copies are painted ahead one at a time', () => {
	const img = { width: 8, height: 8, pixels: new Uint8ClampedArray(256).fill(200) }, sheet = { img, flip: img, cw: 8 }, calls = [];
	warm([sheet, null], [], cb => calls.push(cb));
	let n = 0;
	while (calls.length) { assert.equal(calls.length, 1); calls.shift()(); n++; }
	assert.equal(n, 6);
	assert.equal(dress(sheet, 'muted'), dress(sheet, 'muted'));
});

test('cold is not a bubble over the body, a boss and a missing sheet keep the circle', () => {
	const arcs = painted => {
		let n = 0;
		const ctx = new Proxy({}, { get: (_, k) => () => { if (k === 'arc') n++; }, set: () => true }), r = Object.create(Renderer.prototype);
		r.sprites = { ready: true, get: () => null };
		for (const st of [ST.chill, ST.frozen]) r.drawStateOne(ctx, 0, 0, 14, st, 1, painted);
		return n;
	};
	assert.equal(arcs(true), 0);
	assert.equal(arcs(false), 2);
	const T = ENEMY_TYPES.indexOf('skel'), one = v => ENEMY_TYPES.map((_, i) => i === T ? [v] : []), c = recorder(), art = strip();
	const r = renderer({ sprites: { ready: true, get: () => art }, ex: one(0), ey: one(0), eid: one(5), est: one(ST.chill) });
	r.drawStates(c.ctx, ENEMY_TYPES.map((_, i) => +(i === T)), 1);
	assert.equal(c.out.length, 0, 'nothing over a slowed one in the horde');
});

test('enemy shots are painted after every friendly effect and number', () => {
	const src = fs.readFileSync(new URL('render.js', dir), 'utf8'), draw = src.slice(src.indexOf('\tdraw(game, dt'), src.indexOf('\tscaleAt('));
	const last = Math.max(...['drawProjectiles', 'drawEffects', 'drawHordeCombatFx', 'drawReactions'].map(n => draw.indexOf(`this.${n}(`)));
	assert.ok(draw.indexOf('this.drawHostile(') > last);
	assert.equal(draw.split('this.drawHostile(').length, 2);
});

test('the own hero of a squad has a pass of his own over friendly effects, under enemy shots', () => {
	const src = fs.readFileSync(new URL('render.js', dir), 'utf8'), draw = src.slice(src.indexOf('\tdraw(game, dt'), src.indexOf('\tscaleAt('));
	const own = draw.search(/if \(this\.apart\) {\s+this\.drawShotLanes\(ctx, game\);\s+this\.drawWarnEdges\(ctx, game, now\);[^\n]*\s+this\.drawPlayers\(ctx, game, now, true\);\s+this\.drawWaltzHeroes\(/);
	for (const n of ['drawOrbits', 'drawProjectiles', 'drawThunder', 'drawLobs', 'drawEffects', 'drawHordeCombatFx', 'drawReactions']) {
		assert.ok(draw.indexOf(`this.${n}(`) > 0 && draw.indexOf(`this.${n}(`) < own, n);
	}
	assert.ok(own > 0 && own < draw.indexOf('this.drawHostile('));
	assert.ok(draw.includes('if (!this.apart) this.drawWaltzHeroes('), 'the snares of the Lord are painted once');
	assert.ok(draw.includes('if (!this.lordFrame && !this.apart) this.drawWarnEdges('), 'the zones are painted once, over the blasts of a squad');
	assert.ok(draw.indexOf('this.apart = !!this.squad?.on && !this.lordFrame;') > draw.indexOf('this.squad?.update(game)'), 'the entrance of the Lord has its own order');

	const paint = (rows, apart, ownLayer, near = 60) => {
		const { ctx, out } = recorder(), sheet = strip(), names = { 1: 'own', 2: 'ally', 3: 'fallen' };
		const r = renderer({ apart, heroMotion: new Map(), dt: .016, sprites: { ready: true, get: () => null, tinted: () => sheet } });
		for (const n of ['drawWard', 'drawVerbBar', 'drawHordeHeroStatus', 'drawWitchDouble', 'drawDowned']) r[n] = () => {};
		r.scaleAt = () => assert.fail('only the entrance of the Lord enlarges the hero');
		const g = { ...game({}, rows), meta: pid => ({ hero: 'hunter', color: '#0f0', name: names[pid] }), local: { x: 0, y: 0, fx: 1, fy: 0 }, relics: [], awakened: new Map(), lights: new Map(), numbers: [], running: true, isDirector: () => false };
		g.view.a = g.view.b;
		g.view.t = 1;
		g.view.b.pMap = g.view.a.pMap = new Map(rows.map(q => [q[P.pid], q]));
		at[3] = { x: near, y: 0 };
		r.squad.me = rows.some(q => q[P.pid] === 1 && !q[P.st]) ? { x: 0, y: 0 } : null;
		r.drawPlayers(ctx, g, 1, ownLayer);
		return { names: out.filter(q => q.k === 'fillText').map(q => q.a[0]), bodies: out.filter(q => q.k === 'drawImage').map(q => q.a[0]), sheet };
	};
	const full = (pid, st) => { const q = row(pid, st); q[P.fx] = 1; q[P.fy] = 0; q[P.hp] = q[P.maxHp] = 10; q[P.w] = []; return q; };
	const squad = [full(1), full(2), full(3, 1)];
	const others = paint(squad, true, false);
	assert.deepEqual(others.names, ['ally', 'fallen']);
	assert.deepEqual(others.bodies, [others.sheet.img], 'a companion has no rim');
	assert.deepEqual(paint(squad, true, false, 20).names, ['ally']);
	assert.deepEqual(paint(squad, true, true, 20).names, ['own', 'fallen'], 'the one he lifts lies over him');
	assert.deepEqual(paint([full(1, 1), full(2), full(3, 1)], true, false, 20).names, ['ally', 'own', 'fallen']);
	const early = [false, true].map(layer => paint([full(2), full(3, 1)], true, layer).bodies.length);
	assert.deepEqual(early, [1, 1], 'before his first snapshot he is painted once as well');
	const mine = paint(squad, true, true);
	assert.deepEqual(mine.names, ['own'], 'each hero once');
	assert.equal(mine.bodies[0], dress(mine.sheet, null, 'own').img);
	assert.deepEqual(paint([full(1, 1), full(2)], true, false).names, ['ally', 'own'], 'the fallen own hero stays with the fallen');
	assert.deepEqual(paint([full(1, 1), full(2)], true, true).names, []);
	const solo = paint([full(1)], false, false);
	assert.deepEqual(solo.names, ['own']);
	assert.equal(solo.bodies[0], solo.sheet.img, 'alone the hero looks as before');
});

test('the rim of the own hero is light, not the red of those who bite', () => {
	const pixels = new Uint8ClampedArray(20 * 20 * 4);
	pixels.set([90, 90, 90, 255], (10 * 20 + 10) * 4);
	const img = { width: 20, height: 20, pixels }, sheet = { img, flip: img, cw: 20 };
	const near = look => [...dress(sheet, null, look).img.data().slice((10 * 20 + 11) * 4, (10 * 20 + 11) * 4 + 4)];
	assert.deepEqual(near('own'), [255, 244, 214, 255]);
	assert.deepEqual(near(true), [255, 58, 48, 255]);
});

test('#725 only a zone that hurts has a closed frame: no blast of the squad looks like it', () => {
	const paint = (ring, pid = 1) => {
		const { ctx, out } = recorder(), dashes = [], r = renderer();
		ctx.setLineDash = d => dashes.push(...d);
		const g = { ...game(), ...nothing, rings: [{ x: 300, y: 300, r0: 10, r1: 60, t: .1, life: .4, by: pid, ...ring }] };
		r.squad.update(g);
		r.drawRings(ctx, g, g.rings);
		assert.deepEqual(dashes, []);
		return { frames: out.filter(q => q.k === 'stroke'), fills: out.filter(q => q.k === 'fill') };
	};
	for (const color of ['#ffb74d', '#ff9d55', '#ff7043', '#ffd47e']) for (const fill of [true, false]) {
		const own = paint({ color, fill });
		assert.equal(own.frames.length, 0, `${color} ${fill}`);
		assert.ok(own.fills.some(q => q.ink === color), 'and still wears its own colour');
	}
	assert.equal(paint({ color: '#9ee8ff', fill: true }).frames.length, 0);
	assert.equal(paint({ color: '#80deea' }).frames.length, 1, 'a cold circle stays as it was');
	const foe = paint({ color: '#ef9a9a', fill: true, foe: true }, 2);
	assert.equal(foe.frames.length, 2, 'a blast that hurts wears the frame');
	assert.ok(Math.abs(foe.frames[0].alpha - .75) < .01, 'at full strength whoever stands there');
	const zone = recorder(), r = renderer();
	r.drawWarnEdges(zone.ctx, { ...nothing, warns: [{ x: 0, y: 0, r: 50, t: 0, life: 1 }], blines: [{ x1: 0, y1: 0, x2: 90, y2: 0, w: 20, t: 0, life: 1 }] }, 0);
	assert.equal(zone.out.filter(q => q.k === 'stroke' && q.ink === foe.frames[1].ink).length, 3, 'the same frame, and the time left');
	const src = fs.readFileSync(new URL('render.js', dir), 'utf8');
	for (const n of ['drawBanners', 'drawWarns', 'drawWarnEdges', 'drawWindupWarnings', 'drawRings']) {
		const body = src.slice(src.indexOf(`\t${n}(ctx`), src.indexOf('\n\t}\n', src.indexOf(`\t${n}(ctx`)));
		assert.ok(body.length > 100 && !body.includes('setLineDash'), n);
	}
	const event = fs.readFileSync(new URL('game.js', dir), 'utf8');
	assert.match(event, /kind === 1 \|\| kind === 2\) && \{ foe: true \}/, 'the bloater and the volatile one hurt the heroes');
});

test('#725 only a shot that is going to hit the own hero draws its lane, up to him and no further', async () => {
	const { lane, LANE_REACH } = await import(new URL('danger-sign.js', dir));
	const me = { x: 0, y: 0 }, reach = 21;
	const shot = o => ({ x: -200, y: 0, x0: -200, y0: 0, vx: 300, vy: 0, st: 0, end: 3, ...o });
	assert.deepEqual(lane(shot(), me, reach), { x1: -200, y1: 0, x2: 0, y2: 0, w: 42 });
	assert.ok(lane(shot({ y: 20, y0: 20 }), me, reach), 'the edge of the hit');
	assert.equal(lane(shot({ y: 22, y0: 22 }), me, reach), null, 'it flies past');
	assert.equal(lane(shot({ vx: -300 }), me, reach), null, 'it flies away');
	assert.equal(lane(shot({ x: 5, x0: -200 }), me, reach), null, 'it has passed');
	assert.equal(lane(shot({ end: .5 }), me, reach), null, 'it dies on the way');
	assert.equal(lane(shot({ x: -LANE_REACH - 1 }), me, reach), null, 'too far to matter');
	assert.equal(lane(shot({ vx: 0 }), me, reach), null);
	const draw = (rows, shots) => {
		const c = recorder(), r = renderer(), g = { ...game({}, rows), ...nothing, hostile: new Map(shots.map((s, i) => [i, { show: true, ...s }])) };
		r.squad.update(g);
		const at = r.squad.me;
		for (const s of g.hostile.values()) if (at) { s.x += at.x; s.x0 += at.x; s.y += at.y; s.y0 += at.y; }
		r.drawShotLanes(c.ctx, g);
		return c.out.filter(q => q.k === 'stroke').length / 2;
	};
	assert.equal(draw(undefined, [shot(), shot({ y: 60, y0: 60 })]), 1);
	assert.equal(draw(undefined, [1, 2, 3, 4, 5].map(i => shot({ x: -100 - i * 30, x0: -100 - i * 30 }))), 3, 'no more than three');
	assert.equal(draw(undefined, [shot({ show: false })]), 0);
	assert.equal(draw([row(1)], [shot()]), 0, 'alone nothing changes');
});
