import assert from 'node:assert/strict';
import fs from 'node:fs';
import { decodePng } from './test-png.js';
import { test } from 'node:test';
import { MARKS, MARK_INDEX, MARK_STRIP_FILE } from '../public/shared/marks.js';

// Issue #157: the team mark icons (here, help, gather) are a pixel strip by the rules of pm/sprite-audit.md §3 and §7:
// 32×32 cells in the order of MARKS.list, alpha 0/255 only, at most 24 colours, a dark outline, clean cell edges.
// The game draws a cell in the world under the mark ring and on the HUD buttons (render.js drawMarks, team-marks.js).
const SPRITES = new URL('../public/sprites/', import.meta.url);
const CELL = 32;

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
