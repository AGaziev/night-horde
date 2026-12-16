import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import zlib from 'node:zlib';
import { test } from 'node:test';
import { WEAPONS, PASSIVES, RELICS, DUOS, EVOS, ROLES, AFFINITY, EMBERS } from '../public/shared/content.js';
import { ICON_ATLAS_FILE, ICON_ORDER, iconCell, iconCellStyle } from '../public/shared/icon-atlas.js';

// Issue #121: the weapon and artifact icons are one pixel atlas (pm/sprite-audit.md §7): a horizontal PNG strip of
// 32×32 cells, alpha 0/255 only, at most 24 colours on the sheet, clean cell edges, every weapon and artifact its own
// picture, the strip within the atlas budget.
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

const file = new URL(ICON_ATLAS_FILE.replace('/sprites/', ''), SPRITES);
const bytes = fs.readFileSync(file);
const { width, height, px } = decodePng(bytes);

test('the atlas order is the manifest order and covers every definition once', () => {
	const manifest = JSON.parse(fs.readFileSync(new URL('icons.json', SPRITES), 'utf8'));
	assert.equal('/sprites/' + manifest.file, ICON_ATLAS_FILE);
	assert.deepEqual(manifest.cell, [CELL, CELL]);
	assert.deepEqual(manifest.order, ICON_ORDER, 'shared/icon-atlas.js and sprites/icons.json list the same cells');
	const groups = { weapon: WEAPONS, passive: PASSIVES, item: RELICS, duo: DUOS, evo: EVOS, role: ROLES, affinity: AFFINITY, ember: EMBERS };
	const want = Object.entries(groups).flatMap(([kind, defs]) => Object.keys(defs)
		.filter(id => kind !== 'evo' || !RELICS[id]).map(id => kind + ':' + id));
	assert.deepEqual([...ICON_ORDER].sort(), want.sort(), 'awakened items reuse their item cells');
	assert.equal(new Set(ICON_ORDER).size, ICON_ORDER.length);
	assert.equal(iconCell('weapon', 'traps'), ICON_ORDER.indexOf('weapon:traps'));
	assert.equal(iconCell('weapon', 'thunderslash'), -1, 'a duo is not a plain weapon');
	assert.deepEqual(ICON_ORDER.slice(40, 46), ['item:tuning', 'item:anchor', 'item:smoke', 'item:horn', 'item:cloak', 'item:totem']);
	assert.equal(iconCell('item', 'ward'), 14, 'Оберег kept its cell');
	assert.deepEqual(iconCellStyle(0), { backgroundSize: `${ICON_ORDER.length * 100}% 100%`, backgroundPosition: '0% 0' });
	assert.equal(iconCellStyle(ICON_ORDER.length - 1).backgroundPosition, '100% 0');
});

test('the strip is 32×32 cells in one row, hard-edged, at most 24 colours, within budget', () => {
	assert.equal(width, CELL * ICON_ORDER.length, 'one cell per icon');
	assert.equal(height, CELL, 'one row');
	assert.ok(bytes.length <= 150 * 1024, `atlas ${bytes.length} B within 150 KB (the whole atlas budget is 3 MB)`);
	const colours = new Set();
	for (let i = 0; i < px.length; i += 4) {
		assert.ok(px[i + 3] === 0 || px[i + 3] === 255, `pixel ${i / 4}: alpha 0 or 255, got ${px[i + 3]}`);
		if (px[i + 3]) colours.add(px.readUInt32BE(i));
	}
	assert.ok(colours.size <= 24, `${colours.size} colours on the sheet, at most 24`);
});

test('every cell is a picture of its own with a clear border', () => {
	const seen = new Map();
	for (const [k, key] of ICON_ORDER.entries()) {
		let opaque = 0, edge = 0, sig = '';
		for (let y = 0; y < CELL; y++) for (let x = 0; x < CELL; x++) {
			const o = (y * width + k * CELL + x) * 4, on = px[o + 3] > 0;
			sig += on ? px.toString('hex', o, o + 4) : '-';
			if (!on) continue;
			opaque++;
			if (x === 0 || y === 0 || x === CELL - 1 || y === CELL - 1) edge++;
		}
		assert.ok(opaque >= 60, `${key}: a real picture (${opaque} px)`);
		assert.equal(edge, 0, `${key}: nothing on the cell border`);
		assert.ok(!seen.has(sig), `${key}: not a copy of ${seen.get(sig)}`);
		seen.set(sig, key);
	}
});

test('#181 keeps the original 40 RGBA cells and ships the generated atlas verbatim', () => {
	const hash = createHash('sha256');
	for (let y = 0; y < CELL; y++) hash.update(px.subarray(y * width * 4, (y * width + 40 * CELL) * 4));
	assert.equal(hash.digest('hex'), '6200ca0773fe625464b5890303bf9cffd6bdbc4d2ac8ab2f65c2acbac46af9c8');
	for (const name of ['icons.png', 'icons.json']) {
		assert.deepEqual(fs.readFileSync(new URL(name, SPRITES)), fs.readFileSync(new URL('../../sprites/out/' + name, import.meta.url)));
	}
});

test('#351 preserves the first 46 cells and the approved 68 pictures in exact order', () => {
	const digest = data => createHash('sha256').update(data).digest('hex');
	const base = [], extra = [];
	for (let y = 0; y < CELL; y++) {
		const split = (y * width + 46 * CELL) * 4;
		base.push(px.subarray(y * width * 4, split));
		extra.push(px.subarray(split, (y + 1) * width * 4));
	}
	assert.equal(digest(Buffer.concat(base)), '053c338eeb61feaba79e0688c591c685d657d500ad6567ec3eb1900c8e6af6ae');
	assert.equal(digest(Buffer.concat(extra)), '9ff70af60c61fa3a3b7b9d1279ab0fba1e8ecef21e30e23d57c383dc760c5d46');
	assert.equal(digest(ICON_ORDER.slice(46).join('\n')), '87d8e3d53157e49acc274513b0f486fd8115d351b65225ca53c4e9ff664d6601');
});
