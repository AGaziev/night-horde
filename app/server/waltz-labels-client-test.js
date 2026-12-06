// #295: the caught hero's «A ⇄ D» / «◀ тапайте ▶» line and the chain icon stand under him, off his name (−40 over his
// centre, 12 px) and below the hp bar and the trap ring. Runs the production render.js on a recording context.
// node server/waltz-labels-client-test.js
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'waltz-labels-'));
try {
	fs.writeFileSync(path.join(tmp, 'package.json'), '{"type":"module"}');
	const dir = new URL('../public/js/', import.meta.url);
	for (const name of fs.readdirSync(dir).filter((n) => n.endsWith('.js'))) {
		fs.writeFileSync(path.join(tmp, name), fs.readFileSync(new URL(name, dir), 'utf8').replace(/'\/shared\/([^']+)'/g,
			(_, shared) => JSON.stringify(new URL('../public/shared/' + shared, import.meta.url).href)));
	}
	const { Renderer } = await import(pathToFileURL(path.join(tmp, 'render.js')));
	const calls = [];
	const ctx = new Proxy({}, { get: (_, k) => (k === 'canvas' ? {} : k === 'measureText' ? () => ({ width: 90 }) : (...a) => { calls.push([k, ...a]); }), set: (_, k, v) => { calls.push(['set', k, v]); return true; } });
	const r = Object.create(Renderer.prototype);
	const strip = (cw) => ({ fps: 8, frames: 5, body: 70, cw, ch: cw, ax: cw / 2, ay: cw / 2, img: 'IMG' + cw, flip: 'F' });
	r.sprites = { ready: true, get: (id) => (id === 'lord_trap' ? strip(160) : id === 'lord_chain_icon' ? strip(32) : null) };
	const X = 100, Y = 200;
	Object.assign(r, { zoom: 1, camX: X, camY: Y, w: 400, h: 800, arrowBox: { obs: [] } }); // #324: a free screen, no HUD over the hint
	const g = {
		me: 1, lordTraps: [], lordChains: [], lordMarks: [],
		latest: () => ({ trap: [[1, X, Y, 4, 8, 2]] }),
		playerPos: (pid, out) => Object.assign(out, { x: X, y: Y }),
		trapOf: () => ({ x: X, y: Y, done: 4, need: 8, rust: 2 }),
	};
	r.drawWaltzHeroes(ctx, g, 1);
	// The name of a hero with a sprite: a 12 px line around Y − 40 (render.js drawPlayers), i.e. Y − 46…Y − 34.
	const name = { top: Y - 46, bottom: Y - 34 };
	const hint = calls.find((c) => c[0] === 'fillText' && /A ⇄ D|тапайте/.test(c[1]));
	assert.ok(hint, 'the own caught hero gets the hint');
	assert.equal(hint[2], X);
	const hintBox = { top: hint[3] - 8, bottom: hint[3] + 8 }; // bold 16 px, baseline middle
	const base = calls.filter((c) => c[0] === 'set' && c[1] === 'textBaseline').at(-1);
	assert.equal(base?.[2], 'middle', 'the hint sets its own baseline instead of inheriting one');
	const icon = calls.find((c) => c[0] === 'drawImage' && c[1] === 'IMG32');
	assert.ok(icon, 'the chain icon is drawn');
	const iconBox = { top: icon[7], bottom: icon[7] + icon[9] };
	for (const [what, b] of [['hint', hintBox], ['chain icon', iconBox]]) {
		assert.ok(b.top >= name.bottom, `${what} off the name: ${b.top} ≥ ${name.bottom}`);
		assert.ok(b.top > Y + 32.5, `${what} under the hp bar (+26) and the trap ring (r 30, stroke 2.5): ${b.top - Y}`);
	}
	assert.ok(iconBox.top >= hintBox.bottom + 4, 'the icon under the hint, apart');
	assert.ok(iconBox.bottom - Y <= 100, 'the stack stays close to the hero');
	// The ring of progress stays around the hero.
	assert.ok(calls.some((c) => c[0] === 'arc' && c[1] === X && c[2] === Y && c[3] === 30), 'the progress ring around him');
	// Another player's trap: no hint (only the own hero is told what to press), the icon still under him.
	calls.length = 0;
	r.drawWaltzHeroes(ctx, { ...g, me: 2 }, 1);
	assert.ok(!calls.some((c) => c[0] === 'fillText'), 'no hint over an ally');
	const icon2 = calls.find((c) => c[0] === 'drawImage' && c[1] === 'IMG32');
	assert.ok(icon2 && icon2[7] > Y + 32.5, 'the ally\'s chain icon under him too');
	const src = fs.readFileSync(new URL('../public/js/render.js', import.meta.url), 'utf8');
	assert.ok(!/x, y - 46, ART \* 1\.4/.test(src) && !/fillText\(text, x, y - 62\)/.test(src), 'the old offsets over the head are gone');
} finally {
	fs.rmSync(tmp, { recursive: true, force: true });
}
console.log('Waltz labels: the caught hero\'s hint and chain icon under him, off his name, the hp bar and the ring: OK');
