import assert from 'node:assert/strict';
import fs from 'node:fs';
import zlib from 'node:zlib';
import { test } from 'node:test';

// Issue #503: equal-width slicing of Codex sources moved pieces of a pose into the neighbouring cell (the feet of a
// fallen hero beside the last walk frame, gunner's pipes). The client only drops pieces that touch the cell side, so these must
// not be in the sheets: no detached piece under a quarter of the figure with its centre in the outer quarter of the
// cell.
// Left out by design: the wisp's floating motes and the wisps of smoke around the boss in its last attack frame.
const SPRITES = new URL('../public/sprites/', import.meta.url);
const manifest = JSON.parse(fs.readFileSync(new URL('manifest.json', SPRITES), 'utf8'));
const SHEETS = ['knight', 'witch', 'ranger', 'herald', 'smith', 'stormcaller', 'alchemist', 'spearmaiden',
	'bat', 'ghoul', 'skel', 'brute', 'spitter', 'bloater', 'sniper', 'shield', 'goldshade',
	'boss', 'brood', 'ram', 'gunner', 'twin', 'twinhalf'];
const DRAWN_APART = new Set(['boss:5']);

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

// Detached pieces of one cell (8-connected), each as its pixel count and horizontal extent.
function pieces({ width, px }, k, cw, ch) {
	const seen = new Uint8Array(cw * ch), out = [];
	const opaque = (x, y) => px[(y * width + k * cw + x) * 4 + 3] > 0;
	for (let s = 0; s < cw * ch; s++) {
		if (seen[s] || !opaque(s % cw, s / cw | 0)) continue;
		seen[s] = 1;
		const stack = [s];
		let size = 0, x0 = cw, x1 = -1;
		while (stack.length) {
			const i = stack.pop(), x = i % cw, y = i / cw | 0;
			size++;
			x0 = Math.min(x0, x);
			x1 = Math.max(x1, x);
			for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
				const nx = x + dx, ny = y + dy, j = ny * cw + nx;
				if (nx < 0 || ny < 0 || nx >= cw || ny >= ch || seen[j] || !opaque(nx, ny)) continue;
				seen[j] = 1;
				stack.push(j);
			}
		}
		out.push({ size, x0, x1 });
	}
	return out;
}

test('#503: no sliver of a neighbouring frame beside the figure', () => {
	const found = [];
	for (const id of SHEETS) {
		const m = manifest[id];
		assert.ok(m, `${id} is in the manifest`);
		const [cw, ch] = m.cell, png = decodePng(fs.readFileSync(new URL(m.file, SPRITES)));
		for (let k = 0; k < m.frames; k++) {
			if (DRAWN_APART.has(`${id}:${k}`)) continue;
			const ps = pieces(png, k, cw, ch), main = Math.max(...ps.map((p) => p.size));
			for (const p of ps) {
				const centre = (p.x0 + p.x1) / 2;
				if (p.size >= main * 0.25 || (centre >= cw * 0.25 && centre <= cw * 0.75)) continue;
				found.push(`${id} frame ${k}: ${p.size} px at x ${p.x0}–${p.x1}`);
			}
		}
	}
	assert.deepEqual(found, []);
});

test('#503: hero masks stay inside their sheets', () => {
	for (const [id, m] of Object.entries(manifest)) {
		if (!m.mask) continue;
		const png = (f) => decodePng(fs.readFileSync(new URL(f, SPRITES)));
		const sheet = png(m.file), mask = png(m.mask);
		let stray = 0;
		for (let i = 3; i < mask.px.length; i += 4) if (mask.px[i] && !sheet.px[i]) stray++;
		assert.equal(stray, 0, `${m.mask}: mask pixels where ${m.file} is transparent`);
	}
});
