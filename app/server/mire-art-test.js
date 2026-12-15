// #157: compare the production raster against the gameplay lookup at every art pixel.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { inflateSync } from 'node:zlib';
import { mapSpeedAt, mireDepth, mirePoolAt, MIRE_SLOW } from '../public/shared/maps.js';

const maps = new URL('../public/shared/maps.js', import.meta.url);
const src = readFileSync(new URL('../public/js/map-art.js', import.meta.url), 'utf8').replace('/shared/maps.js', maps.href);
const { MapArt, mirePoolPixels } = await import('data:text/javascript;base64,' + Buffer.from(src).toString('base64'));

// Read the supplied opaque indexed PNG (two pixels per byte, filter 0).
const dir = new URL('../public/sprites/', import.meta.url);
const meta = JSON.parse(readFileSync(new URL('mire.json', dir)));
const png = readFileSync(new URL(meta.file, dir));
assert.equal(createHash('sha256').update(png).digest('hex'), meta.sha256);
assert.deepEqual(meta.layers, ['deep', 'shallow', 'mud', 'shore']);
assert.deepEqual(meta.cell, [128, 128]);
assert.equal(meta.frames, 4);
assert.equal(meta.pixelsPerUnit, 2);
assert.equal(png.readUInt32BE(16), 512);
assert.equal(png.readUInt32BE(20), 128);
assert.deepEqual([...png.subarray(24, 29)], [4, 3, 0, 0, 0]);
const chunks = [];
let palette;
for (let i = 8; i < png.length;) {
	const n = png.readUInt32BE(i), type = png.toString('ascii', i + 4, i + 8);
	const data = png.subarray(i + 8, i + 8 + n);
	if (type === 'PLTE') palette = data;
	if (type === 'IDAT') chunks.push(data);
	assert.notEqual(type, 'tRNS');
	i += 12 + n;
}
assert.ok(palette.length <= 24 * 3);
const raw = inflateSync(Buffer.concat(chunks));
const sheet = new Uint32Array(512 * 128);
const bytes = new Uint8Array(sheet.buffer);
for (let y = 0; y < 128; y++) {
	assert.equal(raw[y * 257], 0);
	for (let x = 0; x < 512; x++) {
		const pair = raw[y * 257 + 1 + (x >> 1)];
		const offset = 3 * (x % 2 ? pair & 15 : pair >> 4);
		const i = 4 * (y * 512 + x);
		bytes.set(palette.subarray(offset, offset + 3), i);
		bytes[i + 3] = 255;
	}
}

let centers = 0;
const layers = new Set();
for (const [tx, ty] of [[-2, 0], [0, 0], [2, 5], [-4, -1]]) {
	const p = mirePoolAt(tx, ty);
	const { w, h, px } = mirePoolPixels(p, sheet);
	const fallback = mirePoolPixels(p).px;
	const pixels = new Uint32Array(px.buffer);
	const wet = (x, y) => mireDepth(p, x, y) <= 1;
	for (let y = 0; y < h; y++) {
		for (let x = 0; x < w; x++) {
			const i = y * w + x, a = i * 4 + 3;
			const u = p.x - w / 4 + (x + 0.5) / 2, v = p.y - h / 4 + (y + 0.5) / 2;
			const alpha = mapSpeedAt('mire', u, v) === MIRE_SLOW ? 255 : 0;
			assert.equal(px[a], alpha);
			assert.equal(fallback[a], alpha);
			centers++;
			if (!alpha) continue;
			const edge = !wet(u - 0.5, v) || !wet(u + 0.5, v) || !wet(u, v - 0.5) || !wet(u, v + 0.5);
			const d = mireDepth(p, u, v);
			const layer = edge ? 3 : d > 0.8 ? 2 : d > 0.42 ? 1 : 0;
			layers.add(layer);
			const sample = sheet[(y % 128) * 512 + layer * 128 + x % 128];
			if (pixels[i] !== sample) assert.equal(pixels[i], sample, 'texture sample at ' + u + ',' + v);
		}
	}
}
assert.equal(layers.size, 4);
console.log('Mire atlas, edge and fallback match at', centers, 'centers');

// Exercise the actual load callback, cold draw, deferred replacement and cache hit.
let image;
globalThis.Image = class {
	constructor() { image = this; }
	naturalWidth = 512;
	naturalHeight = 128;
};
globalThis.ImageData = class {
	constructor(data) { this.data = data; }
};
globalThis.OffscreenCanvas = class {
	getContext() { return this; }
	drawImage() {}
	getImageData() { return { data: bytes }; }
	putImageData({ data }) { this.data = data; }
};
const art = new MapArt();
assert.equal(image.src, '/sprites/' + meta.file);
const draws = [];
const ctx = { fillRect() {}, drawImage(...args) { draws.push(args); } };
const draw = () => art.drawMire(ctx, -900, 260, -560, 510);
draw();
assert.equal(draws.length, 1, 'visible on first frame without the PNG');
const pool = mirePoolAt(-2, 0);
assert.deepEqual(draws[0][0].data, mirePoolPixels(pool).px);
const first = bytes[3];
bytes[3] = 0;
image.onload();
assert.equal(art.sheet, null, 'reject a transparent sheet');
bytes[3] = first;
image.onload();
draw();
draw();
draw();
assert.equal(draws.length, 4);
assert.deepEqual(draws[2].slice(1), draws[0].slice(1), 'no offset on replacement');
assert.deepEqual(draws[2][0].data, mirePoolPixels(pool, sheet).px);
assert.equal(draws[3][0], draws[2][0], 'reuse the textured canvas');
console.log('Mire cold fallback, delayed sheet and cache: OK');
