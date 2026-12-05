import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

// #42 the finale duel on the client: the Lord's needle spokes are a telegraph like lanes and warn circles (they count
// the windup down, wait over a pause, go with clearTelegraphs), the snapshot's duel phase and window reach finale(),
// a phase roar shakes the screen and reaches the UI, and an older server's six-field `fin` still reads.
const file = new URL('../public/js/game.js', import.meta.url);
const source = fs.readFileSync(file, 'utf8').replaceAll("'/shared/", "'" + new URL('../public/shared/', import.meta.url).href);
const { Game } = await import('data:text/javascript;base64,' + Buffer.from(source).toString('base64'));
const events = [];
const g = new Game({ send() {} }); g.me = 1;
g.onEvent = (...a) => events.push(a);
g.begin({ players: [{ pid: 1, hero: 'knight', name: 'One', x: 0, y: 0 }] });

// Spokes: [x, y, a0, n, len, delay].
g.effect(['lspk', 100, 50, 0.25, 16, 572, 1.2]);
assert.equal(g.spokes.length, 1, 'spokes are kept');
assert.deepEqual([g.spokes[0].x, g.spokes[0].y, g.spokes[0].a0, g.spokes[0].n, g.spokes[0].len, g.spokes[0].life], [100, 50, 0.25, 16, 572, 1.2]);
g.updateEffects(0.5);
g.setPause(true, false);
for (let i = 0; i < 120; i++) g.updateEffects(1 / 60);
assert.ok(g.spokes.length === 1 && Math.abs(g.spokes[0].t - 0.5) < 1e-9, 'they wait over a pause');
g.setPause(false);
g.updateEffects(0.69);
assert.equal(g.spokes.length, 1, 'shown for the whole windup');
g.updateEffects(0.02);
assert.equal(g.spokes.length, 0, 'gone when the needles fly');
g.effect(['lspk', 0, 0, 0, 999, 500, 1.2]);
assert.equal(g.spokes[0].n, 64, 'the spoke count is bounded');
g.clearTelegraphs();
assert.equal(g.spokes.length, 0, 'cleared with the other telegraphs (reconnect, new run)');

// The phase roar.
g.shake = 0;
g.effect(['finph', 2, 1.4, 0, 0]);
assert.ok(g.shake >= 10 && g.evoFlash, 'shake and flash');
assert.deepEqual(events.at(-1), ['finph', 2, 0]);
g.effect(['finph', 3, 1.4, 0, 0, 1]);
assert.deepEqual(events.at(-1), ['finph', 3, 1], 'the rage says the ring closed on the group');

// finale(): the duel phase and the window from the snapshot; an older server sends six fields.
const snap = (fin) => ({ at: performance.now() / 1000, fin });
g.latest = () => snap([2, 40, 0, 0, 440, 440, 2, 1.5]);
const f = g.finale();
assert.ok(f.duel === 2 && f.open > 1.4 && f.open <= 1.5 && f.phase === 2 && f.r1 === 440, JSON.stringify(f));
g.latest = () => snap([3, 40, 0, 0, 440, 440]);
const old = g.finale();
assert.ok(old.duel === 0 && old.open === 0 && old.phase === 3, 'older server: no duel fields');
console.log('Finale duel (client): needle spokes as a telegraph, phase roar, duel phase and window in finale(), older fin: OK');

// #208 «Полночный вальс» on the client: the new shapes are telegraphs (kept for their windup, wait over a pause, go with
// clearTelegraphs), Midnight and the heart reach the UI, the heart's radius reaches finale(), the renderer draws them.
{
	delete g.latest; // the real snapshot buffer again (the duel checks above stubbed it)
	g.clearTelegraphs();
	events.length = 0;
	g.effect(['lring', 10, 20, 190, 480, 1.4]);
	g.effect(['lcone', 0, 0, 0.5, 150, 340, 1.2]);
	g.effect(['lwhirl', 0, 0, 0.1, 3, 0.873, 2.4, 200, 1.2]);
	g.effect(['ldark', 5, 5, 100, 5]);
	g.effect(['light', 300, 0, 75, 2.4, 2]);
	g.effect(['mid', 2.4, 2]);
	assert.deepEqual([g.lordBands[0].r0, g.lordBands[0].r1, g.lordBands[0].life], [190, 480, 1.4], 'the band of «Прилив»');
	assert.ok(Math.abs(g.lordCones[0].half - (75 * Math.PI) / 180) < 1e-9 && g.lordCones[0].r === 340, 'the cone of «Поклон»: half its arc');
	assert.ok(g.lordWhirls[0].arms === 3 && g.lordWhirls[0].dur === 2.4 && g.lordWhirls[0].speed === 200, 'the spiral of «Вихрь»');
	assert.ok(g.lordDarks[0].life === 5 && g.lordLights[0].cap === 2 && g.lordNight.length === 1, 'pools, islands, the night');
	assert.deepEqual(events.at(-1), ['mid', 2, 2.4], 'Midnight reaches the UI (with its windup for the banner)');
	g.updateEffects(1.3);
	assert.ok(g.lordCones.length === 0 && g.lordWhirls.length === 0 && g.lordBands.length === 1, 'each for its own windup');
	g.setPause(true, false);
	for (let i = 0; i < 120; i++) g.updateEffects(1 / 60);
	assert.equal(g.lordBands.length, 1, 'they wait over a pause');
	g.setPause(false);
	g.updateEffects(1.2);
	assert.ok(g.lordBands.length === 0 && g.lordLights.length === 0 && g.lordNight.length === 0 && g.lordDarks.length === 1, 'the pool stays its life');
	g.effect(['lwhirl', 0, 0, 0, 99, 1, 2, 200, 1.2]);
	assert.equal(g.lordWhirls[0].arms, 8, 'the arm count is bounded');
	g.clearTelegraphs();
	assert.ok([g.lordBands, g.lordCones, g.lordWhirls, g.lordDarks, g.lordLights, g.lordNight].every((l) => l.length === 0), 'cleared');
	// A reconnect: the server resends the telegraphs under way with the time left (`tele`), Midnight says so again.
	g.onTele({ t: 'tele', tm: 12.5, fx: [['mid', 1.6, 2], ['light', 300, 0, 75, 1.6, 2], ['light', -300, 0, 75, 1.6, 2], ['lring', 0, 0, 190, 480, 0.9]] });
	assert.ok(g.lordNight.length + g.teleWait.length >= 1 && events.at(-1)[0] === 'mid', 'Midnight is back with its banner');
	const back = [...g.lordLights, ...g.teleWait.filter(([l]) => l === g.lordLights).map(([, i]) => i)];
	assert.ok(back.length === 2 && back.every((l) => l.life === 1.6 && l.cap === 2), 'both islands with the time they have left');
	g.clearTelegraphs();
	g.effect(['lopen', 0, 0, 2.4, 260, 1.2]);
	g.effect(['lcrash', 0, 0, 2.2]);
	assert.deepEqual(events.slice(-2), [['lopen', 260], ['lcrash']], 'the heart and the crash reach the UI');
	g.latest = () => snap([3, 40, 0, 0, 440, 440, 3, 1.1, 260]);
	assert.equal(g.finale().openR, 260, 'the heart radius from the snapshot');
	g.latest = () => snap([2, 40, 0, 0, 440, 440, 2, 1.5]);
	assert.equal(g.finale().openR, 0, 'an older server: no radius (from anywhere)');

	// The renderer: every shape is drawn under and over the bodies, Midnight cuts the islands out of the dark.
	const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'finale-waltz-client-'));
	try {
		fs.writeFileSync(path.join(tmp, 'package.json'), '{"type":"module"}');
		const dir = new URL('../public/js/', import.meta.url);
		for (const name of fs.readdirSync(dir).filter((n) => n.endsWith('.js'))) {
			fs.writeFileSync(path.join(tmp, name), fs.readFileSync(new URL(name, dir), 'utf8').replace(/'\/shared\/([^']+)'/g,
				(_, shared) => JSON.stringify(new URL('../public/shared/' + shared, import.meta.url).href)));
		}
		const { Renderer } = await import(pathToFileURL(path.join(tmp, 'render.js')));
		const calls = [];
		const ctx = new Proxy({}, { get: (_, k) => (k === 'canvas' ? {} : (...a) => { calls.push([k, ...a]); }), set: () => true });
		const r = Object.create(Renderer.prototype);
		const game = { lordBands: [{ x: 0, y: 0, r0: 190, r1: 480, t: 0.7, life: 1.4 }], lordCones: [{ x: 0, y: 0, a: 0, half: 1.3, r: 340, t: 0.6, life: 1.2 }],
			lordWhirls: [{ x: 0, y: 0, a0: 0, arms: 3, spin: 0.87, dur: 2.4, speed: 200, t: 0.6, life: 1.2 }], lordDarks: [{ x: 0, y: 0, r: 100, t: 1, life: 5 }],
			lordLights: [{ x: 250, y: 0, r: 75, cap: 2, t: 1, life: 2.4 }, { x: -250, y: 0, r: 75, cap: 2, t: 1, life: 2.4 }], lordNight: [{ n: 2, t: 1, life: 2.4 }] };
		r.drawWaltz(ctx, game, 1, false);
		assert.ok(calls.some((c) => c[0] === 'fill' && c[1] === 'evenodd'), 'the band is a ring with a hole');
		const n0 = calls.length;
		r.drawWaltz(ctx, game, 1, true);
		assert.ok(calls.length > n0 && calls.slice(n0).some((c) => c[0] === 'setLineDash'), 'running edges over the bodies');
		// The darkness pool is the atlas strip `lord_dark` (#218), its rim at r; no vector fill. Without the atlas — the edge only.
		calls.length = 0;
		r.sprites = { ready: true, get: (id) => (id === 'lord_dark' ? { fps: 6, frames: 4, body: 200, cw: 416, ch: 416, ax: 208, ay: 208, img: 'IMG', flip: 'FLIP' } : null) };
		r.drawWaltz(ctx, { lordBands: [], lordCones: [], lordWhirls: [], lordDarks: [{ x: 10, y: 20, r: 100, t: 1, life: 5 }] }, 1, false);
		const img = calls.find((c) => c[0] === 'drawImage');
		assert.ok(img && img[1] === 'IMG' && img[4] === 416 && Math.abs(img[8] - 208) < 1e-9 && Math.abs(img[6] - (10 - 104)) < 1e-9, `the pool strip: its rim on r 100: ${JSON.stringify(img)}`);
		assert.ok(!calls.some((c) => c[0] === 'fill' || c[0] === 'arc'), 'no procedural fill of the pool');
		const drawnAt = (t) => {
			calls.length = 0;
			r.drawWaltz(ctx, { lordBands: [], lordCones: [], lordWhirls: [], lordDarks: [{ x: 10, y: 20, r: 100, t, life: 5 }] }, 1, false);
			return calls.some((c) => c[0] === 'drawImage');
		};
		assert.ok(drawnAt(4.25) && !drawnAt(4.3), 'it blinks in its last 0.8 s (it is about to dry up)');
		r.sprites = null;
		calls.length = 0;
		r.drawMidnight(ctx, game, 1, -500, -500, 500, 500);
		const arcs = calls.filter((c) => c[0] === 'arc' && c[3] === 75);
		assert.ok(calls.some((c) => c[0] === 'fill' && c[1] === 'evenodd') && arcs.length >= 4, 'the dark with the islands cut out, the islands drawn');
		calls.length = 0;
		r.drawMidnight(ctx, { lordNight: [], lordLights: [] }, 1, 0, 0, 1, 1);
		r.drawWaltz(ctx, { lordBands: [], lordCones: [], lordWhirls: [], lordDarks: [] }, 1, true);
		assert.equal(calls.length, 0, 'nothing to draw — nothing drawn');
	} finally {
		fs.rmSync(tmp, { recursive: true, force: true });
	}
	console.log('Finale waltz (client): band, cone, spiral, pools, islands and Midnight as telegraphs; the heart radius; drawn: OK');
}
