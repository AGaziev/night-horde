import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { after, test } from 'node:test';
import { ENEMY_TYPES, ST } from '../public/shared/content.js';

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
after(() => {
	fs.rmSync(tmp, { recursive: true, force: true });
	if (originalDocument) Object.defineProperty(globalThis, 'document', originalDocument); else delete globalThis.document;
});

const row = (pid, st = 0) => { const r = []; r[P.pid] = pid; r[P.st] = st; return r; };
const at = { 1: { x: 0, y: 0 }, 2: { x: 400, y: 0 } };
const game = (more = {}, rows = [row(1), row(2)]) => ({ me: 1, view: { tm: 10, b: { p: rows, z: [] } }, playerPos: (pid, out) => Object.assign(out, at[pid]),
	shots: new Map(), lobs: new Map(), rings: [], zaps: [], ...more });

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
	const shots = new Map([[1, { x: 20, y: 0, owner: null }], [2, { x: 390, y: 0, owner: null }], [3, { x: 200, y: 300, owner: null }], [4, { x: 0, y: 0, owner: 2 }]]);
	const zaps = [{ pts: [10, 0, 200, 200] }, { pts: [201, 199, 300, 300] }, { pts: [900, 900, 950, 950] }];
	const rings = [{ x: 0, y: 0, pid: 2 }, { x: 395, y: 5 }, { x: 0, y: 600 }];
	const g = game({ shots, zaps, rings }), squad = new Squad();
	squad.update(g);
	assert.deepEqual([...shots.values()].map(s => squad.loud(s.by)), [1, ALLY, UNKNOWN, ALLY]);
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
	squad.update(game({}, [row(1, 1), row(2)]));
	assert.equal(squad.rim(10, 10), false, 'nobody hunts the fallen');
});

test('the rim stays inside its own frame and never touches the figure', () => {
	const w = 12, h = 5, p = new Uint8ClampedArray(w * h * 4), px = (x, y) => [...p.slice((y * w + x) * 4, (y * w + x) * 4 + 4)];
	p.set([10, 20, 30, 255], (2 * w + 5) * 4); // the last column of the first of two frames
	outline(p, w, h, 6);
	assert.deepEqual(px(5, 2), [10, 20, 30, 255]);
	assert.deepEqual(px(4, 2), [255, 104, 52, 255]);
	assert.deepEqual(px(2, 2), [255, 104, 52, 255]);
	assert.equal(px(6, 2)[3], 0, 'nothing in the neighbour frame');
	assert.equal(px(1, 2)[3], 0);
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
	warm([sheet, null], cb => calls.push(cb));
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
});

test('enemy shots are painted after every friendly effect and number', () => {
	const src = fs.readFileSync(new URL('render.js', dir), 'utf8'), draw = src.slice(src.indexOf('\tdraw(game, dt'), src.indexOf('\tscaleAt('));
	const last = Math.max(...['drawProjectiles', 'drawEffects', 'drawHordeCombatFx', 'drawReactions'].map(n => draw.indexOf(`this.${n}(`)));
	assert.ok(draw.indexOf('this.drawHostile(') > last);
	assert.equal(draw.split('this.drawHostile(').length, 2);
});
