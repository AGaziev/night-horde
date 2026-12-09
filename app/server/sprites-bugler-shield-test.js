// #122: own sheets of «Трубач» (sniper) and «Щитоносец» (shield) meet the sheet rules of pm/sprite-audit.md §7.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import zlib from 'node:zlib';
import { test } from 'node:test';
import { ENEMIES } from '../public/shared/content.js';

const DIR = new URL('../public/sprites/', import.meta.url);
const manifest = JSON.parse(fs.readFileSync(new URL('manifest.json', DIR), 'utf8'));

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

for (const [type, frames] of [['sniper', 6], ['shield', 4]]) {
	test(`${type}: own sheet, bodyRadius = r, pixel-art rules`, () => {
		const m = manifest[type];
		assert.equal(m.file, `${type}.png`);
		assert.deepEqual(m.cell, [96, 96]);
		assert.equal(m.frames, frames);
		assert.equal(m.bodyRadius, ENEMIES[type].r, 'bodyRadius equals the game radius');
		if (type === 'sniper') assert.deepEqual(m.attackFrames, [4, 5], 'two wind-up frames after four walk frames');
		const [cw, ch] = m.cell, [, ay] = m.anchor;
		const { width, height, px } = decodePng(fs.readFileSync(new URL(m.file, DIR)));
		assert.deepEqual([width, height], [cw * frames, ch], 'a horizontal strip of whole cells');
		const colors = new Set();
		for (let f = 0; f < frames; f++) {
			let top = ch, bottom = -1, left = cw, right = -1;
			for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) {
				const i = (y * width + f * cw + x) * 4, a = px[i + 3];
				assert.ok(a === 0 || a === 255, `${type} frame ${f}: alpha only 0/255 at ${x},${y}`);
				if (!a) continue;
				colors.add(px.readUIntBE(i, 3));
				top = Math.min(top, y); bottom = Math.max(bottom, y); left = Math.min(left, x); right = Math.max(right, x);
			}
			assert.ok(bottom >= 0, `${type} frame ${f}: not empty`);
			assert.ok(left >= 2 && right <= cw - 3 && top >= 2, `${type} frame ${f}: clean cell edges (${left}..${right}, top ${top})`);
			assert.ok(bottom <= ay && bottom >= ay - 3, `${type} frame ${f}: feet on the anchor line (${bottom} vs ${ay})`);
		}
		assert.ok(colors.size <= 24, `${type}: ${colors.size} colours, at most 24`);
	});
}
