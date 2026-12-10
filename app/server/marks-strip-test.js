import assert from 'node:assert/strict';
import fs from 'node:fs';
import zlib from 'node:zlib';
import { test } from 'node:test';
import { MARKS, MARK_INDEX, MARK_STRIP_FILE } from '../public/shared/marks.js';

// Issue #157: the team mark icons (here, help, gather) are a pixel strip by the rules of pm/sprite-audit.md §3 and §7:
// 32×32 cells in the order of MARKS.list, alpha 0/255 only, at most 24 colours, a dark outline, clean cell edges.
// The game draws a cell in the world under the mark ring and on the HUD buttons (render.js drawMarks, team-marks.js).
const SPRITES = new URL('../public/sprites/', import.meta.url);
const CELL = 32;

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

const { width, height, px } = decodePng(fs.readFileSync(new URL(MARK_STRIP_FILE.replace('/sprites/', ''), SPRITES)));
const at = (x, y) => px.readUInt32BE((y * width + x) * 4);

test('one 32×32 cell per command, in the order of MARKS.list', () => {
	assert.equal(height, CELL);
	assert.equal(width, CELL * MARKS.list.length);
	assert.deepEqual(MARKS.list.map((m) => MARK_INDEX.get(m.id)), [0, 1, 2]);
	assert.deepEqual(MARKS.list.map((m) => m.id), ['here', 'help', 'gather'], 'the strip order is here, help, gather');
});

test('pixel art: alpha 0/255, at most 24 colours on the strip, a dark outline', () => {
	const colours = new Set();
	let semi = 0, dark = 0;
	for (let i = 0; i < width * height; i++) {
		const a = px[i * 4 + 3];
		if (a > 0 && a < 255) semi++;
		if (a !== 255) continue;
		colours.add(px.readUInt32BE(i * 4) >>> 8);
		if (px[i * 4] + px[i * 4 + 1] + px[i * 4 + 2] < 120) dark++;
	}
	assert.equal(semi, 0, 'no half-transparent pixels');
	assert.ok(colours.size <= 24, `${colours.size} colours`);
	assert.ok(dark > 0, 'a dark outline is there');
});

test('every cell is its own picture with a clear margin', () => {
	const cells = [];
	for (let c = 0; c < MARKS.list.length; c++) {
		let solid = 0, edge = 0, sig = '';
		for (let y = 0; y < CELL; y++) for (let x = 0; x < CELL; x++) {
			const v = at(c * CELL + x, y), on = (v & 255) === 255;
			sig += on ? (v >>> 8).toString(16) : '.';
			if (!on) continue;
			solid++;
			if (x < 2 || y < 2 || x >= CELL - 2 || y >= CELL - 2) edge++;
		}
		assert.ok(solid >= 60, `cell ${c} (${MARKS.list[c].id}) has a picture: ${solid} px`);
		assert.equal(edge, 0, `cell ${c} keeps a 2 px margin`);
		cells.push(sig);
	}
	assert.equal(new Set(cells).size, cells.length, 'no two cells are the same');
});
