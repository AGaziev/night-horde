// #324: caught on a portrait phone, the tug hint «◀ тапайте ▶» and the chain icon under the hero slide down past the
// HUD that reaches over them (the support line of a full column on 320×568) and report their screen box; the phone
// toasts placed under the hero start below that box. Runs the production render.js on a recording context; ui.js and
// main.js are checked for the hand-over. node server/trap-hint-toasts-client-test.js
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'trap-hint-toasts-'));
try {
	fs.writeFileSync(path.join(tmp, 'package.json'), '{"type":"module"}');
	const dir = new URL('../public/js/', import.meta.url);
	for (const name of fs.readdirSync(dir).filter((n) => n.endsWith('.js'))) {
		fs.writeFileSync(path.join(tmp, name), fs.readFileSync(new URL(name, dir), 'utf8').replace(/'\/shared\/([^']+)'/g,
			(_, shared) => JSON.stringify(new URL('../public/shared/' + shared, import.meta.url).href)));
	}
	const { Renderer } = await import(pathToFileURL(path.join(tmp, 'render.js')));
	const calls = [];
	const ctx = new Proxy({}, { get: (_, k) => (k === 'canvas' ? {} : k === 'measureText' ? () => ({ width: 96 }) : (...a) => { calls.push([k, ...a]); }),
		set: (_, k, v) => { calls.push(['set', k, v]); return true; } });
	const strip = (cw) => ({ fps: 8, frames: 5, body: 70, cw, ch: cw, ax: cw / 2, ay: cw / 2, img: 'IMG' + cw, flip: 'F' });
	// 320×568 at the zoom of the stand (0.6): the hero in the middle of the screen, at (160, 284).
	const X = 1000, Y = 1000, Z = 0.6, W = 320, H = 568;
	const make = (obs) => {
		const r = Object.create(Renderer.prototype);
		r.sprites = { ready: true, get: (id) => (id === 'lord_trap' ? strip(160) : id === 'lord_chain_icon' ? strip(32) : null) };
		Object.assign(r, { zoom: Z, camX: X, camY: Y, w: W, h: H, arrowBox: { obs: obs.map(([l, t, rr, b]) => ({ left: l, top: t, right: rr, bottom: b })) } });
		return r;
	};
	const g = (me = 1) => ({
		me, lordTraps: [], lordChains: [], lordMarks: [],
		latest: () => ({ trap: [[1, X, Y, 4, 8, 2]] }),
		playerPos: (pid, out) => Object.assign(out, { x: X, y: Y }),
		trapOf: () => ({ x: X, y: Y, done: 4, need: 8, rust: 2 }),
	});
	const drawn = (r, me) => {
		calls.length = 0; r.trapHint = null;
		r.drawWaltzHeroes(ctx, g(me), 1);
		const hint = calls.find((c) => c[0] === 'fillText' && /тапайте|A ⇄ D/.test(c[1]));
		const icon = calls.find((c) => c[0] === 'drawImage' && c[1] === 'IMG32');
		// World → screen: (v − cam) × zoom + half the screen.
		const sy = (v) => (v - Y) * Z + H / 2;
		return { hint: hint && sy(hint[3]), iconTop: icon && sy(icon[7]), iconBottom: icon && sy(icon[7] + icon[9]), box: r.trapHint };
	};
	const overlaps = (a, b) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;

	// A free screen: the stack stays where #295 put it (+62 / +88 under the hero) and its screen box holds both.
	{
		const d = drawn(make([]), 1);
		assert.ok(Math.abs(d.hint - (H / 2 + 62 * Z)) < 1e-6, `unmoved hint at ${d.hint}`);
		assert.ok(d.box && d.box.top <= d.hint - 8 * Z && d.box.bottom >= d.iconBottom - 1e-6, `the box holds the hint and the icon: ${JSON.stringify(d.box)}`);
		assert.ok(d.box.left <= W / 2 - 48 * Z && d.box.right >= W / 2 + 48 * Z, 'the box is as wide as the hint');
	}

	// The support line of a full column (10–310 × 323–386 on 320×568, the stand) over the hint: the stack slides under it.
	{
		const support = { left: 10, top: 323, right: 310, bottom: 386 };
		const d = drawn(make([[10, 323, 310, 386], [6, 335, 50, 427]]), 1);
		assert.ok(!overlaps(d.box, support), `the stack off the support line: ${JSON.stringify(d.box)}`);
		assert.ok(d.hint - 8 * Z >= support.bottom && d.iconTop >= support.bottom, `hint ${d.hint} and icon ${d.iconTop} under the line`);
		assert.ok(d.box.top - support.bottom < 8, 'right under it, not further');
		assert.ok(d.iconTop > d.hint, 'the icon still under the hint');
	}

	// HUD down to the bottom buttons: no free spot — the stack keeps its place (no NaN, never off screen).
	{
		const d = drawn(make([[0, 300, 320, 568]]), 1);
		assert.ok(Math.abs(d.hint - (H / 2 + 62 * Z)) < 1e-6 && Number.isFinite(d.box.bottom), `kept: ${d.hint}`);
	}

	// An ally's trap: his chain icon is drawn, no hint and no box (the toasts keep below the own hint only).
	{
		const d = drawn(make([[10, 323, 310, 386]]), 2);
		assert.ok(d.hint === undefined && d.iconTop > H / 2 && d.box === null, 'no hint and no box for an ally');
	}

	const ui = fs.readFileSync(new URL('ui.js', dir), 'utf8'), main = fs.readFileSync(new URL('main.js', dir), 'utf8');
	const render = fs.readFileSync(new URL('render.js', dir), 'utf8');
	const body = ui.match(/\n\tplaceToasts\(\) \{([\s\S]*?)\n\t\}\n/)?.[1];
	assert.ok(body, 'placeToasts');
	assert.match(body, /const y0 = Math\.max\(innerHeight \/ 2 \+ 36, hint \? hint\.bottom \+ 10 : 0\);/, 'the toasts under the hero start under the hint');
	assert.match(body, /key = `[^`]*hint \? Math\.round\(hint\.bottom \/ 8\)/, 'placed again when the hint comes, goes or moves');
	assert.match(main, /ui\.trapHint = renderer\.trapHint;[^\n]*\n\s*ui\.updateHud\(game\);/, 'the renderer hands the box over before the HUD update');
	assert.match(render, /this\.dt = dt;\n\t\tthis\.trapHint = null;/, 'no stale box after the trap');
} finally {
	fs.rmSync(tmp, { recursive: true, force: true });
}
console.log('Trap hint: slides under the support line, keeps its place with no free spot, the toasts stand under it: OK');
