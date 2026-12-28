// #426: ogranka sheets (sprites/build_ogranka.py). Every ogranka of an item is its native look with only the zone
// repainted: the same zone in every row, the outline and everything outside the zone untouched. Palettes keep away from
// red, bright gold and the player colours (shop-longevity.md §7); a palette that coincides with the native look is not
// issued to that item.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import zlib from 'node:zlib';
import { test } from 'node:test';
import { PLAYER_COLORS } from '../public/shared/content.js';

const DIR = new URL('../public/sprites/ogranka/', import.meta.url);
const manifest = JSON.parse(fs.readFileSync(new URL('ogranka.json', DIR), 'utf8'));
const OUTLINE = [0x15, 0x13, 0x20];

// Minimal decoder for 8-bit RGBA, non-interlaced PNG (as in sprites-bugler-shield-test.js).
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

const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
function hsl([r, g, b]) {
	const mx = Math.max(r, g, b) / 255, mn = Math.min(r, g, b) / 255, l = (mx + mn) / 2, d = mx - mn;
	const s = d ? d / (1 - Math.abs(2 * l - 1)) : 0;
	let h = 0;
	if (d) {
		const [R, G, B] = [r / 255, g / 255, b / 255];
		h = mx === R ? ((G - B) / d) % 6 : mx === G ? (B - R) / d + 2 : (R - G) / d + 4;
		h = (h * 60 + 360) % 360;
	}
	return { h, s, l };
}

function nearbyPlayerColors(tone) {
	const c = hsl(hex(tone));
	return PLAYER_COLORS.filter(color => {
		const pc = hsl(hex(color)), hueDiff = Math.abs(c.h - pc.h);
		return tone === color || (Math.min(hueDiff, 360 - hueDiff) < 12 && c.s > 0.45 && Math.abs(c.l - pc.l) < 0.2);
	});
}

test('Проверка огранок распознаёт каждый цвет, который комната выдаёт игрокам', () => {
	for (const color of PLAYER_COLORS) assert.ok(nearbyPlayerColors(color).includes(color), color);
});

test('Огранки: пять палитр по четыре тона, без красного, яркого золота и конфликтов с цветами комнаты', () => {
	assert.deepEqual(manifest.palettes.map((p) => p.id), ['ashen', 'copper', 'lunar', 'blued', 'dawn']);
	for (const p of manifest.palettes) {
		assert.equal(p.tones.length, 4, p.name);
		for (const [index, t] of p.tones.entries()) {
			const c = hsl(hex(t));
			assert.ok(!(c.s > 0.5 && (c.h < 15 || c.h > 340)), `${p.name} ${t} is red`);
			assert.ok(!(c.s > 0.6 && c.h >= 40 && c.h <= 60 && c.l > 0.45), `${p.name} ${t} is bright gold`);
			// Блик занимает ≤ 20 % зоны. С цветами игроков сравниваем тень, средний и светлый тона.
			if (index === 3) continue;
			for (const color of nearbyPlayerColors(t)) {
				// #443: только утверждённый светлый тон меди может быть близок к оранжевому плащу.
				assert.ok(p.id === 'copper' && index === 2 && t === '#bd7d4b' && color === '#ff8a65',
					`${p.name} ${t} близок к цвету игрока ${color}`);
			}
		}
	}
});

for (const [id, it] of Object.entries(manifest.items)) {
	test(`${id}: native first, every ogranka repaints only one zone`, () => {
		const img = decodePng(fs.readFileSync(new URL(it.file, DIR)));
		const [cw, ch] = it.cell;
		assert.equal(img.width, cw * it.frames, 'frames across');
		assert.equal(img.height, ch * it.rows.length, 'one row per look');
		assert.equal(it.rows[0], 'native');
		const issued = manifest.palettes.map((p) => p.id).filter((p) => !(p in (it.notIssued || {})));
		const expected = ['native', ...issued.flatMap((p) => (p === 'dawn' ? ['dawn', 'dawn2'] : [p]))];
		assert.deepEqual(it.rows, expected, 'rows: native, then every issued ogranka');
		assert.ok(issued.length >= 3, 'at least three ogranki per item');
		assert.ok(it.zoneShare >= 0.25 && it.zoneShare <= 0.6, `zone share ${it.zoneShare}`);
		const at = (row, x, y) => { const i = ((row * ch + y) * img.width + x) * 4; return [...img.px.subarray(i, i + 4)]; };
		let zone = null;
		for (let r = 1; r < it.rows.length; r++) {
			const changed = new Set();
			for (let y = 0; y < ch; y++) {
				for (let x = 0; x < img.width; x++) {
					const n = at(0, x, y), o = at(r, x, y);
					assert.ok([0, 255].includes(o[3]), 'alpha 0/255');
					assert.equal(o[3], n[3], 'the silhouette does not change');
					if (n.join() === o.join()) continue;
					assert.notDeepEqual(n.slice(0, 3), OUTLINE, `${it.rows[r]}: outline repainted at ${x},${y}`);
					changed.add(y * img.width + x);
				}
			}
			assert.ok(changed.size >= 12 * it.frames, `${it.rows[r]}: the zone is visible`);
			// Tones can coincide with the native ones on a few pixels, so the zone of each row lies inside the union.
			zone = zone ? new Set([...zone, ...changed]) : changed;
		}
		let body = 0;
		for (let y = 0; y < ch; y++) for (let x = 0; x < img.width; x++) {
			const n = at(0, x, y);
			if (!n[3] || n.slice(0, 3).join() === OUTLINE.join()) continue;
			if (it.kind === 'plate') {
				const lx = x % cw, s = it.slice;
				if (lx >= s && lx < cw - s && y >= s && y < ch - s) {
					assert.ok(!zone.has(y * img.width + x), 'the centre under the name is never repainted');
					continue;
				}
			}
			body++;
		}
		assert.ok(zone.size / body <= 0.6 + 1e-9, `repainted ${zone.size} of ${body}`);
	});
}

test('К4: all 23 sheets and all issued rows are used exactly once', async () => {
	const { SHOP_ITEMS } = await import('../public/shared/shop.js');
	assert.equal(SHOP_ITEMS.length, 35);
	const { SHEETS, PALETTES } = await import('../public/shared/ogranka.js');
	assert.deepEqual(PALETTES, manifest.palettes);
	assert.deepEqual(SHOP_ITEMS.map(i => i.sheet).filter(Boolean).sort(), Object.keys(manifest.items).sort());
	for (const i of SHOP_ITEMS) {
		const sheet = manifest.items[i.sheet];
		if (i.slot === 'title') assert.equal(sheet, undefined);
		else {
			assert.equal(sheet.name, i.name);
			for (const key of Object.keys(SHEETS[i.sheet])) assert.deepEqual(SHEETS[i.sheet][key], sheet[key]);
		}
		assert.deepEqual(i.facets, PALETTES.map(p => p.id).filter(k => !sheet || sheet.rows.includes(k)));
	}
});
