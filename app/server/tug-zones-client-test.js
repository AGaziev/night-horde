import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

// #268 «Капкан» on a phone: the ◀/▶ tug arrows are drawn where a tap reaches the canvas — clear of the HUD boxes and
// the floating buttons — at one height when there is one, else each in its own half nearest its ideal point.
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tug-zones-client-'));
const saved = { document: globalThis.document, matchMedia: globalThis.matchMedia };
try {
	fs.writeFileSync(path.join(tmp, 'package.json'), '{"type":"module"}');
	const dir = new URL('../public/js/', import.meta.url);
	for (const name of fs.readdirSync(dir).filter((n) => n.endsWith('.js'))) {
		fs.writeFileSync(path.join(tmp, name), fs.readFileSync(new URL(name, dir), 'utf8').replace(/'\/shared\/([^']+)'/g,
			(_, shared) => JSON.stringify(new URL('../public/shared/' + shared, import.meta.url).href)));
	}
	const { Renderer } = await import(pathToFileURL(path.join(tmp, 'render.js')));
	const canvas = { id: 'game' };
	const box = (x, y, w, h) => ({ left: x, top: y, right: x + w, bottom: y + h, width: w, height: h });
	const inside = (b, x, y) => x >= b.left && x < b.right && y >= b.top && y < b.bottom;
	// A fake page: these boxes take taps (elementFromPoint hits them), everything else is the canvas.
	const page = (boxes) => {
		const els = boxes.map((b) => ({ hidden: false, closest: () => null, getBoundingClientRect: () => b }));
		globalThis.document = {
			querySelectorAll: () => els,
			elementFromPoint: (x, y) => els.find((e) => inside(e.getBoundingClientRect(), x, y)) ?? canvas,
		};
	};
	const renderer = (w, h) => {
		const r = Object.create(Renderer.prototype);
		Object.assign(r, { w, h, canvas, tugBox: { at: -1, w: 0, h: 0, lx: 0, ly: 0, rx: 0, ry: 0, size: 44 } });
		return r;
	};
	const check = (label, w, h, boxes, T) => {
		const G = T.size / 2, k = G - 6;
		const clear = (bs, x, y) => !bs.some((b) => x + G > b.left && x - G < b.right && y + G > b.top && y - G < b.bottom);
		assert.ok(clear(boxes, T.lx, T.ly) && clear(boxes, T.rx, T.ry), `${label}: both glyphs clear of the HUD ${JSON.stringify(T)}`);
		assert.ok(T.lx - G >= 0 && T.lx < w / 2 && T.rx >= w / 2 && T.rx + G <= w, `${label}: each in its own half ${JSON.stringify(T)}`);
		assert.ok(T.ly - G >= 0 && T.ly + G <= h && T.ry - G >= 0 && T.ry + G <= h, `${label}: on screen ${JSON.stringify(T)}`);
		for (const [x, y] of [[T.lx, T.ly], [T.rx, T.ry]]) {
			for (const [dx, dy] of [[0, 0], [-k, -k], [k, -k], [-k, k], [k, k]]) {
				assert.equal(document.elementFromPoint(x + dx, y + dy), canvas, `${label}: a tap at ${x + dx},${y + dy} lands on the field`);
			}
		}
	};

	// 568×320, the v49 playtest: the left column down to 113, two support lines 113–161, sound 134–212, the dash.
	{
		const boxes = [box(10, 4, 548, 6), box(10, 14, 300, 99), box(470, 14, 90, 30), box(10, 113, 548, 48),
			box(6, 166, 50, 78), box(448, 236, 104, 56), box(500, 172, 52, 56)];
		page(boxes);
		const r = renderer(568, 320), T = r.updateTugZones(1);
		assert.ok(boxes.some((b) => inside(b, Math.round(568 / 3) / 2, 160)), 'the old spot (w/6, h/2) is under the support lines');
		check('568×320', 568, 320, boxes, T);
		assert.notEqual(T.ly, 160, 'the left arrow moved off h/2');
		assert.equal(T.size, 44, 'room for the full-size glyph');
	}

	// 568×320 with the fullest HUD as measured on the stand (pm/tug-zones-browser.mjs): no room for a 44 px glyph in the
	// left half, so both glyphs get smaller and still lie clear of the HUD.
	{
		const boxes = [[0, 0, 568, 14], [6, 134, 50, 226], [6, 270, 50, 314], [10, 18, 230, 34], [10, 38, 249, 68], [10, 72, 249, 98],
			[10, 102, 249, 128], [10, 193, 479, 240], [56, 134, 249, 147], [56, 137, 165, 182], [56, 170, 249, 197], [62, 279, 356, 306],
			[236, 98, 560, 116], [237, 79, 558, 94], [269, 45, 340, 58], [276, 61, 481, 74], [278, 18, 340, 42], [348, 24, 368, 40],
			[348, 42, 488, 61], [368, 250, 472, 294], [424, 180, 472, 224], [484, 212, 560, 288], [508, 18, 552, 62]]
			.map(([l, t, r, b]) => box(l, t, r - l, b - t));
		page(boxes);
		const T = renderer(568, 320).updateTugZones(1);
		check('568×320 full', 568, 320, boxes, T);
		assert.ok(T.size < 44 && T.size >= 26, `a smaller glyph: ${T.size}`);
	}

	// 320×568, a full left column down to 300, support below, sound 300–374, the dash at the bottom right.
	{
		const boxes = [box(8, 4, 304, 6), box(8, 14, 200, 286), box(250, 14, 62, 40), box(8, 300, 304, 30),
			box(4, 334, 50, 78), box(200, 488, 104, 56)];
		page(boxes);
		const T = renderer(320, 568).updateTugZones(1);
		check('320×568', 320, 568, boxes, T);
		assert.ok(T.ly > 284 && T.ly === T.ry, `one height for both, below the column: ${JSON.stringify(T)}`);
	}

	// The right ideal column is blocked at every height: the right arrow moves left, still in the right half.
	{
		const w = 390, h = 844, rx = w - Math.round(w / 3) / 2;
		const boxes = [box(rx - 30, 0, 60, h)];
		page(boxes);
		const T = renderer(w, h).updateTugZones(1);
		check('blocked right', w, h, boxes, T);
		assert.ok(T.rx < rx && T.rx > w / 2, `the right arrow went left of its column: ${JSON.stringify(T)}`);
		assert.equal(T.lx, Math.round(w / 3) / 2, 'the left arrow keeps its column');
	}

	// Measured twice a second: a moved HUD is picked up after 0.5 s or a resize, not every frame.
	{
		page([]);
		const r = renderer(390, 844), T = r.updateTugZones(1);
		assert.equal(T.ly, 422, 'a free screen keeps the middle');
		page([box(0, 380, 390, 90)]);
		assert.equal(r.updateTugZones(1.2).ly, 422, 'cached within 0.5 s');
		assert.notEqual(r.updateTugZones(1.6).ly, 422, 're-measured after 0.5 s');
	}

	// drawTugZones draws the glyphs at the chosen spots, centred, and nothing without a trap or on a desktop.
	{
		const calls = [];
		const ctx = new Proxy({}, { get: (_, k) => (...a) => { calls.push([k, ...a]); }, set: (_, k, v) => { calls.push(['=' + String(k), v]); return true; } });
		const boxes = [box(10, 113, 548, 48)];
		page(boxes);
		globalThis.matchMedia = (q) => ({ matches: q === '(hover: none)' });
		const r = renderer(568, 320);
		r.drawTugZones(ctx, { myTrap: () => ({}) }, 1, 568, 320);
		const T = r.tugBox, glyphs = calls.filter((c) => c[0] === 'fillText');
		assert.deepEqual(glyphs, [['fillText', '◀', T.lx, T.ly], ['fillText', '▶', T.rx, T.ry]]);
		assert.notEqual(T.ly, 160, 'not at h/2 under the support lines');
		assert.ok(calls.some((c) => c[0] === '=textBaseline' && c[1] === 'middle'), 'centred on the measured spot');
		const at = (k) => calls.findIndex((c) => c[0] === k);
		assert.ok(at('save') >= 0 && at('save') < at('fillText') && calls.findLastIndex((c) => c[0] === 'restore') > at('fillText'), 'canvas state kept');
		calls.length = 0;
		r.drawTugZones(ctx, { myTrap: () => null }, 2, 568, 320);
		globalThis.matchMedia = () => ({ matches: false });
		r.drawTugZones(ctx, { myTrap: () => ({}) }, 3, 568, 320);
		assert.equal(calls.length, 0, 'nothing without a trap or on a desktop');
	}

	// The obstacle list keeps the HUD parts that sit where the arrows go.
	const src = fs.readFileSync(new URL('render.js', dir), 'utf8');
	for (const sel of ['#hud-support', '.hud-left > *', '#snd', '#hud-marks', '#hud-dash', '.fx-minimap', '#chat-toggle']) {
		assert.ok(src.includes(sel), `TUG_OBSTACLES keeps ${sel}`);
	}
	console.log('Tug zones (client): ◀/▶ clear of the HUD where taps reach the field on 568×320, 320×568 and 390×844: OK');
} finally {
	globalThis.document = saved.document;
	globalThis.matchMedia = saved.matchMedia;
	fs.rmSync(tmp, { recursive: true, force: true });
}
