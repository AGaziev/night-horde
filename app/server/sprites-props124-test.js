// #124: pixel sheets of breakable props, the outpost camp and the caravan meet the sheet rules of
// pm/sprite-audit.md §7, and a whole prop is no wider than its hit zone (2 · BREAK_R).
import assert from 'node:assert/strict';
import fs from 'node:fs';
import zlib from 'node:zlib';
import { test } from 'node:test';
import { BREAK_R, BREAKABLE_KINDS } from '../public/shared/content.js';

const DIR = new URL('../public/sprites/', import.meta.url);
const manifest = JSON.parse(fs.readFileSync(new URL('manifest.json', DIR), 'utf8'));
const ART = 0.5; // render.js: one world unit is two art pixels

// Minimal decoder for 8-bit RGBA, non-interlaced PNG (the format of every sheet in the atlas).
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

// id → [cell, frames, anchor]; the renderer picks frames by these meanings (see render.js, #124).
const SHEETS = {
	prop_tomb: [[64, 64], 2, [32, 60]], // whole, broken
	prop_barrel: [[64, 64], 2, [32, 60]], // whole, broken
	prop_lamp: [[64, 96], 4, [32, 92]], // three flicker frames, broken
	outpost_post: [[32, 64], 3, [16, 60]], // three stake variants
	outpost_flag: [[96, 224], 9, [16, 220]], // hostile / cleared / closed × three wave frames
	outpost_chest: [[96, 112], 4, [48, 108]], // by the chest state 0…3
	caravan: [[224, 160], 4, [112, 156]], // guarded × 2 rolling frames, open × 2
};

function boxes(id) {
	const m = manifest[id], [cw, ch] = m.cell;
	const { width, height, px } = decodePng(fs.readFileSync(new URL(m.file, DIR)));
	assert.deepEqual([width, height], [cw * m.frames, ch], `${id}: a horizontal strip of whole cells`);
	const colors = new Set(), out = [];
	for (let f = 0; f < m.frames; f++) {
		let top = ch, bottom = -1, left = cw, right = -1;
		for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) {
			const i = (y * width + f * cw + x) * 4, a = px[i + 3];
			assert.ok(a === 0 || a === 255, `${id} frame ${f}: alpha only 0/255 at ${x},${y}`);
			if (!a) continue;
			colors.add(px.readUIntBE(i, 3));
			top = Math.min(top, y); bottom = Math.max(bottom, y); left = Math.min(left, x); right = Math.max(right, x);
		}
		out.push({ top, bottom, left, right });
	}
	return { colors, out };
}

for (const [id, [cell, frames, anchor]] of Object.entries(SHEETS)) {
	test(`${id}: manifest entry and pixel-art rules`, () => {
		const m = manifest[id];
		assert.ok(m, `${id} is in the manifest`);
		assert.equal(m.file, `${id}.png`);
		assert.deepEqual(m.cell, cell);
		assert.equal(m.frames, frames);
		assert.deepEqual(m.anchor, anchor);
		const { colors, out } = boxes(id);
		out.forEach(({ top, bottom, left, right }, f) => {
			assert.ok(bottom >= 0, `${id} frame ${f}: not empty`);
			assert.ok(left >= 1 && right <= cell[0] - 2 && top >= 1, `${id} frame ${f}: clean cell edges (${left}..${right}, top ${top})`);
			assert.ok(bottom <= anchor[1] + 1 && bottom >= anchor[1] - 6, `${id} frame ${f}: base on the anchor line (${bottom} vs ${anchor[1]})`);
		});
		assert.ok(colors.size <= 24, `${id}: ${colors.size} colours, at most 24`);
	});
}

test('every breakable kind has a sheet; a whole prop is no wider than its hit zone', () => {
	for (const kind of BREAKABLE_KINDS) {
		const id = `prop_${kind}`;
		assert.ok(SHEETS[id], `${kind} has a sheet`);
		const { out } = boxes(id);
		for (const { left, right } of out.slice(0, -1)) {
			const w = (right - left + 1) * ART;
			assert.ok(w <= 2 * BREAK_R + 1 && w >= 6, `${id}: whole width ${w} units against the zone Ø${2 * BREAK_R}`);
		}
	}
});

test('the atlas stays within 3 MB', () => {
	let total = 0;
	for (const f of fs.readdirSync(DIR)) if (f.endsWith('.png')) total += fs.statSync(new URL(f, DIR)).size;
	assert.ok(total <= 3 * 1024 * 1024, `${(total / 1048576).toFixed(2)} MB`);
});
