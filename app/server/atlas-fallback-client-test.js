// Issue #125: without the sprite atlas every enemy type is still drawn — as the embedded pixel silhouette, never blank
// and never in vector next to sprites. A sheet that failed to load is requested again.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { pathToFileURL } from 'node:url';
import { test } from 'node:test';
import { ENEMY_TYPES, ENEMIES } from '../public/shared/content.js';

const atlas = JSON.parse(fs.readFileSync(new URL('../public/sprites/manifest.json', import.meta.url), 'utf8'));
const { FALLBACK_SPRITES } = await import('../public/js/fallback-sprites.js');

// Minimal decoder for 8-bit RGBA, non-interlaced PNG.
function decodePng(buf) {
	assert.equal(buf.toString('latin1', 1, 4), 'PNG');
	let pos = 8, width = 0, height = 0;
	const idat = [];
	while (pos < buf.length) {
		const len = buf.readUInt32BE(pos), kind = buf.toString('latin1', pos + 4, pos + 8), data = buf.subarray(pos + 8, pos + 8 + len);
		if (kind === 'IHDR') {
			width = data.readUInt32BE(0); height = data.readUInt32BE(4);
			assert.deepEqual([data[8], data[9], data[12]], [8, 6, 0], 'RGBA 8 bit, not interlaced');
		} else if (kind === 'IDAT') idat.push(data);
		pos += 12 + len;
	}
	const raw = zlib.inflateSync(Buffer.concat(idat)), stride = width * 4, px = Buffer.alloc(stride * height);
	for (let y = 0; y < height; y++) {
		const f = raw[y * (stride + 1)], row = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1)), o = y * stride;
		for (let x = 0; x < stride; x++) {
			const a = x >= 4 ? px[o + x - 4] : 0, b = y ? px[o - stride + x] : 0, c = x >= 4 && y ? px[o - stride + x - 4] : 0;
			const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
			const pred = [0, a, b, (a + b) >> 1, pa <= pb && pa <= pc ? a : pb <= pc ? b : c][f];
			px[o + x] = (row[x] + pred) & 255;
		}
	}
	return { width, height, px };
}

test('one embedded silhouette strip per enemy type, matching the atlas cell, anchor and body radius', () => {
	assert.deepEqual(Object.keys(FALLBACK_SPRITES).sort(), [...ENEMY_TYPES].sort());
	let bytes = 0;
	for (const type of ENEMY_TYPES) {
		const m = FALLBACK_SPRITES[type], a = atlas[type];
		assert.deepEqual(m.cell, a.cell, `${type}: cell`);
		assert.deepEqual(m.anchor, a.anchor, `${type}: anchor`);
		assert.equal(m.bodyRadius, ENEMIES[type].r, `${type}: bodyRadius = r`);
		assert.equal(m.frames, 2, `${type}: two walk frames`);
		assert.equal(m.attackFrames, undefined, `${type}: no attack frames`);
		assert.match(m.file, /^data:image\/png;base64,/, `${type}: embedded, no network`);
		const png = Buffer.from(m.file.split(',')[1], 'base64');
		bytes += png.length;
		const { width, height, px } = decodePng(png);
		assert.deepEqual([width, height], [m.cell[0] * m.frames, m.cell[1]], `${type}: strip size`);
		const colors = new Set();
		const opaque = new Array(m.frames).fill(0);
		for (let i = 0; i < px.length; i += 4) {
			const alpha = px[i + 3];
			assert.ok(alpha === 0 || alpha === 255, `${type}: alpha only 0/255`);
			if (!alpha) continue;
			colors.add(px.readUInt32BE(i));
			opaque[Math.floor((i / 4) % width / m.cell[0])]++;
		}
		assert.ok(colors.size <= 24, `${type}: ${colors.size} colours`);
		for (const [k, n] of opaque.entries()) assert.ok(n > m.cell[0] * m.cell[1] * 0.04, `${type}: frame ${k} has a figure (${n} px)`);
	}
	assert.ok(bytes <= 80000, `silhouettes ${bytes} B`);
});

async function loadClient(tag) {
	const tmp = fs.mkdtempSync(path.join(os.tmpdir(), tag));
	fs.writeFileSync(path.join(tmp, 'package.json'), '{"type":"module"}');
	const dir = new URL('../public/js/', import.meta.url);
	for (const name of fs.readdirSync(dir).filter((n) => n.endsWith('.js'))) {
		const source = fs.readFileSync(new URL(name, dir), 'utf8').replace(/'\/shared\/([^']+)'/g,
			(_, shared) => JSON.stringify(new URL('../public/shared/' + shared, import.meta.url).href));
		fs.writeFileSync(path.join(tmp, name), source);
	}
	return tmp;
}

test('without the atlas every enemy type, bosses and elites included, is blitted from its silhouette', async () => {
	const originalDocument = Object.getOwnPropertyDescriptor(globalThis, 'document');
	Object.defineProperty(globalThis, 'document', { configurable: true, value: { getElementById: () => null, createElement: () => ({}) } });
	const tmp = await loadClient('atlas-fallback-');
	try {
		const { Renderer } = await import(pathToFileURL(path.join(tmp, 'render.js')));
		const calls = [];
		const ctx = new Proxy({}, {
			get: (_, key) => key === 'createRadialGradient' || key === 'createLinearGradient' ? () => ({ addColorStop() {} }) : (...args) => calls.push([key, ...args]),
			set: () => true,
		});
		const strips = new Map(ENEMY_TYPES.map((t) => {
			const m = FALLBACK_SPRITES[t];
			return [t, { img: { t, side: 'right' }, flip: { t, side: 'left' }, cw: m.cell[0], ch: m.cell[1], frames: 2, walk: 2, attack: null, fps: m.fps, ax: m.anchor[0], ay: m.anchor[1], body: m.bodyRadius }];
		}));
		const renderer = Object.create(Renderer.prototype);
		renderer.sprites = { get: () => null, visual: (id) => strips.get(id) || null };
		renderer.one = { x: [0], y: [0], h: [0], id: [0], dx: [0], st: [0] };
		const buf = (v) => new Array(ENEMY_TYPES.length).fill(null).map(() => [v]);
		Object.assign(renderer, { ex: buf(100), ey: buf(200), eh: buf(100), eid: buf(3), est: buf(0), edx: buf(-1) });
		for (const [ty, type] of ENEMY_TYPES.entries()) {
			const boss = !!ENEMIES[type].boss;
			for (const elite of [false, true]) {
				calls.length = 0;
				if (elite) renderer.drawElite(ctx, { type: ty, x: 100, y: 200, h: 100, id: 3, dx: -1, st: 0 }, 1.25);
				else if (boss) renderer.drawBoss(ctx, 100, 200, 1.25, ty, 0, 3, -1);
				else renderer.drawType(ctx, ty, 1, 1.25);
				const blits = calls.filter(([k]) => k === 'drawImage');
				assert.equal(blits.length, 1, `${type}${elite ? ' elite' : ''}: one body`);
				assert.equal(blits[0][1].t, type, `${type}: its own silhouette`);
				// The Shieldbearer faces its shield, not its walk.
				if (type !== 'shield') assert.equal(blits[0][1].side, 'left', `${type}: mirrored when walking left`);
				const r = ENEMIES[type].r, s = strips.get(type), sc = 0.5;
				if (!elite && type !== 'spitter') { // the Spitter breathes (scale pulse); the rest stand still
					// Same placement as an atlas sheet: anchor on the shadow line, 2 art px per world unit.
					assert.deepEqual(blits[0].slice(6).map((v) => Math.round(v * 100) / 100),
						[100 - (s.cw - s.ax) * sc, 200 + r * 0.85 - s.ay * sc, s.cw * sc, s.ch * sc].map((v) => Math.round(v * 100) / 100), `${type}: placement`);
				}
			}
		}
		// The atlas sheet wins over the silhouette when it is there.
		const real = { ...strips.get('ghoul'), img: { t: 'atlas' }, flip: { t: 'atlas' } };
		renderer.sprites = { get: (id) => (id === 'ghoul' ? real : null), visual: (id) => (id === 'ghoul' ? real : strips.get(id)) };
		calls.length = 0;
		renderer.drawType(ctx, ENEMY_TYPES.indexOf('ghoul'), 1, 1.25);
		assert.equal(calls.filter(([k]) => k === 'drawImage')[0][1].t, 'atlas');
	} finally {
		fs.rmSync(tmp, { recursive: true, force: true });
		if (originalDocument) Object.defineProperty(globalThis, 'document', originalDocument); else delete globalThis.document;
	}
});

test('Sprites: silhouettes decode without the network, failed sheets are requested again, the atlas wins', async () => {
	const saved = {};
	for (const k of ['document', 'Image', 'fetch', 'createImageBitmap', 'OffscreenCanvas', 'setTimeout']) saved[k] = Object.getOwnPropertyDescriptor(globalThis, k);
	const set = (k, value) => Object.defineProperty(globalThis, k, { configurable: true, writable: true, value });
	const tmp = await loadClient('atlas-fallback-sprites-');
	try {
		const ctx2 = () => ({ drawImage() {}, setTransform() {}, getImageData(x, y, w, h) {
			assert.ok(w > 0 && h > 0, 'Canvas требует непустую область');
			return { data: new Uint8ClampedArray(w * h * 4) };
		}, putImageData() {} });
		set('OffscreenCanvas', class { constructor(w, h) { this.width = w; this.height = h; } getContext() { return ctx2(); } });
		set('createImageBitmap', undefined);
		set('document', { getElementById: () => null, createElement: () => ({ getContext: ctx2 }) });
		let down = new Set(['bat.png']), requests = [];
		set('Image', class {
			set src(v) {
				requests.push(v);
				queueMicrotask(() => (v.startsWith('/sprites/') && (down.has('*') || down.has(v.slice(9))) ? this.onerror?.(new Error('net')) : this.onload?.()));
			}
		});
		const manifest = { bat: atlas.bat, ghoul: atlas.ghoul, evo_witch_ride: atlas.evo_witch_ride, evo_witch_ride_bare: atlas.evo_witch_ride_bare };
		set('fetch', async () => ({ ok: true, json: async () => manifest }));
		const timers = [];
		set('setTimeout', (f, ms) => { timers.push([f, ms]); return { unref() {} }; });
		const { Sprites, RETRY_MS } = await import(pathToFileURL(path.join(tmp, 'sprites.js')));
		// The module's own singleton loads on import; let it settle and drop its retry.
		await new Promise((r) => saved.setTimeout.value(r, 30));
		timers.length = 0;
		const sp = new Sprites();
		await sp.load();
		await sp.loadFallback();
		for (const id of ['evo_witch_ride', 'evo_witch_ride_bare']) assert.ok(sp.get(id)?.mask, id);
		assert.ok(ENEMY_TYPES.every((t) => sp.fallback.has(t)), 'every silhouette decoded');
		assert.ok(requests.filter((r) => r.startsWith('data:image/png')).length >= ENEMY_TYPES.length, 'silhouettes come from data URLs');
		assert.equal(sp.get('bat'), null, 'bat sheet failed');
		assert.equal(sp.visual('bat'), sp.fallback.get('bat'), 'bat drawn as its silhouette meanwhile');
		assert.equal(sp.visual('ghoul'), sp.get('ghoul'), 'loaded sheet wins');
		assert.deepEqual(timers.map(([, ms]) => ms), [RETRY_MS[0]], 'one retry scheduled');
		// Second try still fails, third succeeds.
		requests = [];
		await timers.shift()[0]();
		assert.deepEqual(requests, ['/sprites/bat.png'], 'only the missing sheet is requested again');
		assert.deepEqual(timers.map(([, ms]) => ms), [RETRY_MS[1]]);
		down = new Set();
		await timers.shift()[0]();
		assert.ok(sp.get('bat'), 'bat sheet arrived on retry');
		assert.equal(sp.visual('bat'), sp.get('bat'));
		assert.equal(timers.length, 0, 'no more retries');

		// No atlas at all: ready stays false, retries stop after RETRY_MS.length tries, silhouettes still there.
		down = new Set(['*']);
		const none = new Sprites();
		await none.load();
		await none.loadFallback();
		for (let i = 0; i < 10 && timers.length; i++) await timers.shift()[0]();
		assert.equal(none.ready, false);
		assert.equal(none.map.size, 0);
		assert.ok(ENEMY_TYPES.every((t) => none.visual(t) === none.fallback.get(t)));
	} finally {
		fs.rmSync(tmp, { recursive: true, force: true });
		for (const [k, d] of Object.entries(saved)) if (d) Object.defineProperty(globalThis, k, d); else delete globalThis[k];
	}
});
