// #122: own sheets of «Трубач» (sniper) and «Щитоносец» (shield) meet the sheet rules of pm/sprite-audit.md §7.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { decodePng } from './test-png.js';
import { test } from 'node:test';
import { ENEMIES } from '../public/shared/content.js';

const DIR = new URL('../public/sprites/', import.meta.url);
const manifest = JSON.parse(fs.readFileSync(new URL('manifest.json', DIR), 'utf8'));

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
