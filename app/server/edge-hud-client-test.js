import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

// #311: an edge pointer (the ally «● Боб», «☠ Владыка») off the left edge keeps its icon and caption off the left HUD —
// the sound buttons, the rows of the column, the support line, the chat button and the command row: it slides along the
// edge (or onto the next one) to the nearest free spot, its icon still turned to the target, never to the other side.
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'edge-hud-client-'));
const saved = globalThis.document;
try {
	fs.writeFileSync(path.join(tmp, 'package.json'), '{"type":"module"}');
	const dir = new URL('../public/js/', import.meta.url);
	for (const name of fs.readdirSync(dir).filter((n) => n.endsWith('.js'))) {
		fs.writeFileSync(path.join(tmp, name), fs.readFileSync(new URL(name, dir), 'utf8').replace(/'\/shared\/([^']+)'/g,
			(_, shared) => JSON.stringify(new URL('../public/shared/' + shared, import.meta.url).href)));
	}
	const { Renderer } = await import(pathToFileURL(path.join(tmp, 'render.js')));
	const box = ([l, t, r, b]) => ({ left: l, top: t, right: r, bottom: b, width: r - l, height: b - t });
	const page = (boxes, hudBottom) => {
		const els = boxes.map((b) => ({ hidden: false, closest: () => null, getBoundingClientRect: () => box(b) }));
		globalThis.document = {
			querySelectorAll: sel => ['#hud-boss', '#banner'].includes(sel) ? [] : els,
			querySelector: (sel) => (sel === '.hud-top' ? { getBoundingClientRect: () => box([0, 0, 100, hudBottom]) } : null),
		};
	};
	const renderer = (w, h, mm) => {
		const r = Object.create(Renderer.prototype);
		Object.assign(r, { w, h, arrowBox: { at: -1, w: 0, h: 0, l: 0, r: 0, t: 0, b: 0, mmX: Infinity, mmY: Infinity },
			overlay: { mm: { getBoundingClientRect: () => box(mm) }, labelSizes: new Map([['● Боб', { w: 44, h: 18 }], ['☠ Владыка', { w: 78, h: 18 }]]) } });
		r.updateArrowBox(1);
		return r;
	};
	const hits = (r, a, boxes) => r.edgeBoxes(a.x, a.y, a).flatMap((b, i) => boxes.filter(([l, t, rr, bb]) => b.r > l && b.l < rr && b.b > t && b.t < bb).map((o) => `${i ? 'caption' : 'icon'}×${o}`));
	const point = (r, tx, ty, name, icon) => r.edgeArrow({ x: tx, y: ty }, { pulse: 1, color: '#8ad', name, icon, kind: name === 'Боб' ? 'ally' : undefined });
	const bearing = (r, tx, ty) => Math.atan2(ty - r.h / 2, tx - r.w / 2);

	// 568×320 with the fullest left column (the boxes measured on the stand pm/tug-zones-browser.mjs): sound 134–226,
	// rows to 197, support 193–240, chat 270–314, command row; the minimap at the bottom right.
	{
		const boxes = [[0, 0, 568, 14], [6, 134, 50, 226], [6, 270, 50, 314], [10, 18, 230, 34], [10, 38, 249, 68], [10, 72, 249, 98],
			[10, 102, 249, 128], [10, 193, 479, 240], [56, 134, 249, 147], [56, 137, 165, 182], [56, 170, 249, 197], [56, 270, 200, 314]];
		page(boxes, 128);
		const r = renderer(568, 320, [484, 236, 560, 312]);
		for (const [name, icon, tx, ty] of [['Боб', '●', -800, 130], ['Владыка', '☠', -600, 220], ['Боб', '●', -900, 160]]) {
			const old = r.edgeArrow.call(Object.assign(Object.create(r), { arrowBox: { ...r.arrowBox, obs: [], soft: [] } }), { x: tx, y: ty }, { pulse: 1, name, icon });
			assert.ok(hits(r, old, boxes).length > 0, `${name} at ${ty}: the plain projection lies on the HUD (the case of #311)`);
			const a = point(r, tx, ty, name, icon);
			assert.deepEqual(hits(r, a, boxes), [], `${name} at ${ty}: icon and caption off the HUD at ${a.x},${a.y}`);
			assert.ok(Math.abs(a.ang - bearing(r, tx, ty)) < 1e-9, `${name}: the icon still turns to the target`);
			assert.ok(a.x < r.w / 3, `${name}: still on the left side (${a.x})`);
			assert.ok(a.y >= r.arrowBox.t && a.y <= r.arrowBox.b, `${name}: inside the arrow box (${a.y})`);
		}
	}

	// 320×568 with the fullest column: rows to 297, support 323–386, sound 335–427, chat 518–562, command row at the bottom.
	{
		const boxes = [[0, 0, 320, 14], [10, 18, 125, 34], [10, 40, 125, 130], [10, 136, 125, 192], [10, 198, 125, 226], [10, 234, 125, 260],
			[10, 252, 119, 297], [10, 287, 125, 327], [10, 323, 310, 386], [6, 335, 50, 427], [6, 518, 50, 562], [60, 480, 224, 536]];
		page(boxes, 130);
		const r = renderer(320, 568, [236, 460, 312, 536]);
		for (const [name, icon, tx, ty] of [['Боб', '●', -700, 300], ['Владыка', '☠', -500, 380]]) {
			const a = point(r, tx, ty, name, icon);
			assert.deepEqual(hits(r, a, boxes), [], `320×568 ${name}: icon and caption off the HUD at ${a.x},${a.y}`);
			assert.ok(a.x < r.w / 2, `320×568 ${name}: still on the left side (${a.x})`);
			const skew = Math.abs(Math.atan2(a.y - r.h / 2, a.x - r.w / 2) - a.ang);
			assert.ok(skew <= 1.35 + 1e-9, `320×568 ${name}: near the target's bearing (${skew})`);
		}
	}

	// A free left edge: the pointer stays at the plain projection; the right edge is not touched by the left HUD.
	{
		page([[10, 18, 120, 60]], 60);
		const r = renderer(844, 390, [740, 286, 836, 382]);
		const a = point(r, -900, 195, 'Боб', '●');
		assert.ok(Math.abs(a.x - r.arrowBox.l) < 1e-6 && Math.abs(a.y - 195) < 1e-6, `unmoved when free: ${a.x},${a.y}`);
		const e = point(r, 2000, 195, 'Боб', '●');
		assert.ok(Math.abs(e.x - r.arrowBox.r) < 1e-6 && Math.abs(e.y - 195) < 1e-6, `the east edge as before: ${e.x},${e.y}`);
	}

	// HUD everywhere: no free spot — the pointer keeps its plain projection (no NaN, never the other side).
	{
		page([[0, 0, 568, 320]], 100);
		const r = renderer(568, 320, [484, 236, 560, 312]);
		const a = point(r, -800, 160, 'Боб', '●');
		assert.ok(Number.isFinite(a.x) && Number.isFinite(a.y) && Math.abs(a.x - r.arrowBox.l) < 1e-6, `kept: ${a.x},${a.y}`);
	}

	// The minimap corner is still kept out of.
	{
		page([], 60);
		const r = renderer(568, 320, [484, 236, 560, 312]);
		const a = point(r, 2000, 1000, 'Боб', '●');
		assert.ok(!(a.x > r.arrowBox.mmX && a.y > r.arrowBox.mmY), `off the minimap: ${a.x},${a.y}`);
	}

	// The obstacles are re-measured with the arrow box (twice a second), not every frame.
	{
		page([], 60);
		const r = renderer(568, 320, [484, 236, 560, 312]);
		page([[0, 100, 120, 220]], 60);
		r.updateArrowBox(1.2);
		assert.equal(r.arrowBox.obs.length, 0, 'cached within 0.5 s');
		r.updateArrowBox(1.6);
		assert.equal(r.arrowBox.obs.length, 1, 're-measured after 0.5 s');
	}

	const src = fs.readFileSync(new URL('render.js', dir), 'utf8'), display = fs.readFileSync(new URL('display.js', dir), 'utf8');
	for (const sel of ['#snd', '.hud-left > *', '#hud-support', '#chat-toggle', '#hud-marks']) assert.ok(/ARROW_OBSTACLES = '[^']*/.exec(src)[0].includes(sel), `ARROW_OBSTACLES keeps ${sel}`);
	assert.match(display, /this\.labelSizes\.set\(p\.label\.textContent, p\.arrowSize\)/, 'the overlay hands the measured caption size over');
	console.log('Edge pointers (client): off the sound buttons, the left column, the support line and the command row on 568×320 and 320×568, turned to the target: OK');
} finally {
	globalThis.document = saved;
	fs.rmSync(tmp, { recursive: true, force: true });
}
