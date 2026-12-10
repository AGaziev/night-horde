import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { pathToFileURL } from 'node:url';
import { test } from 'node:test';
import { ITEM_TYPES } from '../public/shared/content.js';

// Issue #123: pickups on the ground and XP gems are Codex pixel strips (pm/sprite-audit.md §7): 48² cells at density ×2,
// alpha 0/255 only, at most 24 colours over all nine sheets, clean cell edges, a steady foot row, the atlas within
// budget. The renderer takes a strip by id and keeps the vector look when that strip is missing.
const SPRITES = new URL('../public/sprites/', import.meta.url);
const manifest = JSON.parse(fs.readFileSync(new URL('manifest.json', SPRITES), 'utf8'));
const CELL = 48, ITEM_FRAMES = 4, GEM_FRAMES = 8;

function decodePng(buf) {
	assert.equal(buf.subarray(0, 8).toString('hex'), '89504e470d0a1a0a', 'a PNG file');
	let width = 0, height = 0, depth = 0, type = 0, palette = null, trns = null;
	const idat = [];
	for (let off = 8; off < buf.length;) {
		const len = buf.readUInt32BE(off), kind = buf.toString('latin1', off + 4, off + 8), data = buf.subarray(off + 8, off + 8 + len);
		if (kind === 'IHDR') { width = data.readUInt32BE(0); height = data.readUInt32BE(4); depth = data[8]; type = data[9]; assert.equal(data[12], 0, 'not interlaced'); }
		if (kind === 'PLTE') palette = data;
		if (kind === 'tRNS') trns = data;
		if (kind === 'IDAT') idat.push(data);
		off += 12 + len;
	}
	assert.equal(depth, 8, 'eight bits per sample');
	const channels = { 6: 4, 2: 3, 3: 1 }[type];
	assert.ok(channels, `colour type ${type} is RGBA, RGB or indexed`);
	const raw = zlib.inflateSync(Buffer.concat(idat)), stride = width * channels, px = Buffer.alloc(width * height * 4);
	let prev = Buffer.alloc(stride);
	for (let y = 0; y < height; y++) {
		const f = raw[y * (stride + 1)], line = Buffer.from(raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1)));
		for (let i = 0; i < stride; i++) {
			const a = i >= channels ? line[i - channels] : 0, b = prev[i], c = i >= channels ? prev[i - channels] : 0;
			const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
			line[i] = (line[i] + [0, a, b, (a + b) >> 1, pa <= pb && pa <= pc ? a : pb <= pc ? b : c][f]) & 255;
		}
		for (let x = 0; x < width; x++) {
			const o = (y * width + x) * 4;
			if (type === 3) { const k = line[x]; px[o] = palette[k * 3]; px[o + 1] = palette[k * 3 + 1]; px[o + 2] = palette[k * 3 + 2]; px[o + 3] = trns && k < trns.length ? trns[k] : 255; }
			else { for (let ch = 0; ch < channels; ch++) px[o + ch] = line[x * channels + ch]; if (channels === 3) px[o + 3] = 255; }
		}
		prev = line;
	}
	return { width, height, px };
}

// Opaque box of one cell: [x0, y0, x1, y1] inclusive, or null for an empty cell.
function cellBox({ width, px }, k) {
	let x0 = CELL, y0 = CELL, x1 = -1, y1 = -1;
	for (let y = 0; y < CELL; y++) for (let x = 0; x < CELL; x++) {
		if (!px[(y * width + k * CELL + x) * 4 + 3]) continue;
		x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y);
	}
	return x1 < 0 ? null : [x0, y0, x1, y1];
}

const ids = [...ITEM_TYPES.map((t) => 'item_' + t), 'gems'];
const sheets = Object.fromEntries(ids.map((id) => [id, manifest[id] && decodePng(fs.readFileSync(new URL(manifest[id].file, SPRITES)))]));

test('every pickup type and the gems have a strip in the manifest', () => {
	for (const type of ITEM_TYPES) {
		const m = manifest['item_' + type];
		assert.ok(m, `item_${type} in the manifest`);
		assert.equal(m.file, `item_${type}.png`);
		assert.deepEqual(m.cell, [CELL, CELL], `${type}: 48² keeps today's size at density ×2`);
		assert.equal(m.frames, ITEM_FRAMES, `${type}: four idle frames`);
		assert.equal(m.fps, 8);
		assert.deepEqual(m.anchor, [24, 46], `${type}: the foot point`);
	}
	assert.deepEqual(manifest.gems.cell, [CELL, CELL]);
	assert.equal(manifest.gems.frames, GEM_FRAMES, 'two frames per tier: plain and glint');
});

test('strips: exact size, alpha 0/255, clean cell edges, at most 24 colours over all sheets', () => {
	const colours = new Set();
	for (const id of ids) {
		const s = sheets[id], frames = manifest[id].frames;
		assert.equal(s.width, CELL * frames, `${id} width`);
		assert.equal(s.height, CELL, `${id} height`);
		for (let i = 0; i < s.px.length; i += 4) {
			const a = s.px[i + 3];
			assert.ok(a === 0 || a === 255, `${id}: no half-transparent pixels`);
			if (a) colours.add((s.px[i] << 16) | (s.px[i + 1] << 8) | s.px[i + 2]);
		}
		for (let k = 0; k < frames; k++) {
			const box = cellBox(s, k);
			assert.ok(box, `${id} frame ${k} is drawn`);
			const [x0, y0, x1, y1] = box;
			assert.ok(x0 >= 2 && y0 >= 2 && x1 <= CELL - 3 && y1 <= CELL - 3, `${id} frame ${k}: 2 px clear of the cell edge (${box})`);
		}
	}
	assert.ok(colours.size <= 24, `${colours.size} colours over the item and gem sheets`);
});

test('pickups keep today\'s size and stand still on their foot row', () => {
	for (const type of ITEM_TYPES) {
		const s = sheets['item_' + type], boxes = [0, 1, 2, 3].map((k) => cellBox(s, k));
		for (const [x0, y0, x1, y1] of boxes) {
			const big = Math.max(x1 - x0 + 1, y1 - y0 + 1);
			// 36–46 art px = 18–23 world units: the old vector icons were 18–26.
			assert.ok(big >= 36 && big <= 46, `${type}: ${big} px across`);
			assert.ok(y1 >= 43 && y1 <= 46, `${type}: foot on row ${y1}`);
		}
		const feet = new Set(boxes.map((b) => b[3]));
		assert.ok(Math.max(...feet) - Math.min(...feet) <= 1, `${type}: the foot does not jump between frames`);
	}
});

test('gem tiers grow with the tier and keep their reward colours', () => {
	const s = sheets.gems, heights = [];
	const hue = { 0: (r, g, b) => b > r && b > g - 10, 1: (r, g, b) => g > r && g > b - 30, 2: (r, g, b) => r > g + 40 && b > g, 3: (r, g, b) => r > b + 60 && g > b + 30 };
	for (let tier = 0; tier < 4; tier++) {
		const [, y0, , y1] = cellBox(s, tier * 2);
		heights.push(y1 - y0 + 1);
		// The dominant coloured pixel family of the plain frame is the tier's colour.
		let match = 0, total = 0;
		for (let y = 0; y < CELL; y++) for (let x = 0; x < CELL; x++) {
			const o = (y * s.width + tier * 2 * CELL + x) * 4;
			if (!s.px[o + 3]) continue;
			const r = s.px[o], g = s.px[o + 1], b = s.px[o + 2];
			if (Math.max(r, g, b) - Math.min(r, g, b) < 40) continue; // outline, white glint, grey
			total++;
			if (hue[tier](r, g, b)) match++;
		}
		assert.ok(total && match / total >= 0.6, `tier ${tier}: ${match}/${total} pixels in the tier colour`);
	}
	for (let i = 1; i < 4; i++) assert.ok(heights[i] > heights[i - 1], `tier ${i} taller than tier ${i - 1}: ${heights}`);
});

test('the whole sprite atlas stays within 3 MB', () => {
	let bytes = 0;
	for (const name of fs.readdirSync(SPRITES)) bytes += fs.statSync(new URL(name, SPRITES)).size;
	assert.ok(bytes <= 3 * 1024 * 1024, `${bytes} bytes`);
});

test('the renderer draws the strips and falls back to vectors without them', async () => {
	const originalDocument = Object.getOwnPropertyDescriptor(globalThis, 'document');
	Object.defineProperty(globalThis, 'document', { configurable: true, value: { getElementById: () => null, createElement: () => ({}) } });
	const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'item-sprites-'));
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
			get: (_, key) => key === 'createLinearGradient' ? () => ({ addColorStop() {} }) : (...args) => calls.push([key, ...args]),
			set: () => true,
		});
		const strip = (id, frames) => ({ id, img: { id }, flip: { id }, cw: CELL, ch: CELL, frames, walk: frames, fps: 8, ax: 24, ay: id === 'gems' ? 45 : 46, body: 12 });
		const renderer = Object.create(Renderer.prototype);
		const types = ITEM_TYPES.map((_, i) => i);
		const snap = { it: types.flatMap((k, i) => [100 + i, k, i * 60, 0]), g: [1, 0, 50, 0, 2, 0, 50, 3] };
		const view = { a: { g: snap.g, gIdx: new Map([[1, 0], [2, 4]]) }, b: snap, t: 1 };
		Object.assign(renderer, { tmp: {}, lite: false, visible: () => true });

		renderer.sprites = { get: (id) => (id === 'gems' ? strip('gems', GEM_FRAMES) : id.startsWith('item_') ? strip(id, ITEM_FRAMES) : null) };
		renderer.drawItems(ctx, snap, 0.3);
		const drawn = calls.filter(([k]) => k === 'drawImage').map((c) => c[1].id);
		assert.deepEqual(drawn, ITEM_TYPES.map((t) => 'item_' + t), 'one strip per pickup, by its type');
		assert.ok(calls.some(([k]) => k === 'fillRect'), 'the chest keeps its light pillar');
		calls.length = 0;
		renderer.drawGems(ctx, view, 0.3);
		const gems = calls.filter(([k]) => k === 'drawImage');
		assert.equal(gems.length, 2);
		assert.deepEqual(gems.map((c) => Math.floor(c[2] / CELL / 2)), [0, 3], 'frame of the gem tier: tier 0 and the gold tier 3');
		assert.ok(!calls.some(([k]) => k === 'lineTo'), 'no vector diamonds under the pixel gems');

		// #156: a cooled gem (tier + 4) takes its frame from gems_cool; one that crawls between the snapshots trails three
		// sparks (frames 0, 1, 2) behind it, a resting one none; without gems_cool it falls back to the plain frame, no glint.
		const spark = { id: 'gem_spark', img: { id: 'gem_spark' }, flip: { id: 'gem_spark' }, cw: 16, ch: 16, frames: 3, walk: 3, fps: 0, ax: 8, ay: 8 };
		const coolView = { a: { g: [1, -20, 50, 4, 2, 0, 50, 7], gIdx: new Map([[1, 0], [2, 4]]) }, b: { g: [1, 0, 50, 4, 2, 0, 50, 7] }, t: 1 };
		const coolStrips = { gems: strip('gems', GEM_FRAMES), gems_cool: { ...strip('gems', GEM_FRAMES), id: 'gems_cool', img: { id: 'gems_cool' } }, gem_spark: spark };
		renderer.sprites = { get: (id) => coolStrips[id] ?? null };
		calls.length = 0;
		renderer.drawGems(ctx, coolView, 0.3);
		let img = calls.filter(([k]) => k === 'drawImage');
		assert.deepEqual(img.filter((c) => c[1].id === 'gems_cool').map((c) => Math.floor(c[2] / CELL / 2)), [0, 3], 'cooled: own sheet, birth tier');
		assert.deepEqual(img.filter((c) => c[1].id === 'gem_spark').map((c) => c[2] / 16), [0, 1, 2], 'three sparks behind the crawling one only');
		const sparkX = img.filter((c) => c[1].id === 'gem_spark').map((c) => c[6]);
		assert.ok(sparkX[0] > sparkX[1] && sparkX[1] > sparkX[2] && sparkX[0] < -4, `the tail lies behind, farther each spark (it crawled right): ${sparkX}`);
		renderer.sprites = { get: (id) => (id === 'gems' ? coolStrips.gems : null) };
		calls.length = 0;
		renderer.drawGems(ctx, coolView, 0.3);
		img = calls.filter(([k]) => k === 'drawImage');
		assert.deepEqual(img.map((c) => [c[1].id, c[2] / CELL]), [['gems', 0], ['gems', 6]], 'no gems_cool: the plain frame without glint, no sparks');
		// The tail cap: 70 crawling cooled gems — 60 tails, 30 on a touch device.
		const many = [], moved = [];
		for (let i = 0; i < 70; i++) { many.push(i + 1, i * 3, 0, 4); moved.push(i + 1, i * 3 - 10, 0, 4); }
		const manyView = { a: { g: moved, gIdx: new Map(moved.map((v, i) => [v, i]).filter((_, i) => i % 4 === 0)) }, b: { g: many }, t: 1 };
		renderer.sprites = { get: (id) => coolStrips[id] ?? null };
		for (const [phone, cap] of [[false, 60], [true, 30]]) {
			renderer.phone = phone;
			calls.length = 0;
			renderer.drawGems(ctx, manyView, 0.3);
			assert.equal(calls.filter(([k, im]) => k === 'drawImage' && im.id === 'gem_spark').length, cap * 3, `${cap} tails`);
		}
		renderer.phone = false;
		renderer.sprites = { get: (id) => (id === 'gems' ? strip('gems', GEM_FRAMES) : id.startsWith('item_') ? strip(id, ITEM_FRAMES) : null) };

		calls.length = 0;
		renderer.sprites = { get: () => null };
		renderer.drawItems(ctx, snap, 0.3);
		renderer.drawGems(ctx, view, 0.3);
		assert.ok(!calls.some(([k]) => k === 'drawImage'), 'no strip — no image');
		assert.ok(calls.filter(([k]) => k === 'arc').length >= ITEM_TYPES.length, 'vector glow and shapes are back');
		assert.ok(calls.some(([k]) => k === 'lineTo'), 'vector diamonds are back');
	} finally {
		fs.rmSync(tmp, { recursive: true, force: true });
		if (originalDocument) Object.defineProperty(globalThis, 'document', originalDocument); else delete globalThis.document;
	}
});
