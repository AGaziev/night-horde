// #164: the two fan warnings use the same timeline before and after a reconnect.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { test } from 'node:test';

const source = fs.readFileSync(new URL('../public/js/game.js', import.meta.url), 'utf8')
	.replaceAll("'/shared/", "'" + new URL('../public/shared/', import.meta.url).href);
const { Game } = await import('data:text/javascript;base64,' + Buffer.from(source).toString('base64'));

const first = left => ['lspk', 50, 0, 0.25, 16, 572, left];
const second = left => ['lspk', 50, 0, 0.446, 16, 572, left];
const both = [first(1.2), second(1.65)];
function client() {
	const game = new Game({ send() {} });
	game.me = 1;
	game.begin({ players: [{ pid: 1, hero: 'ranger', x: 290, y: 0 }] });
	return game;
}

// Drive the render clock in server seconds, independently of wall time.
function frame(game, tm) {
	game.view.tm = tm;
	game.teleTm = Math.min(tm, game.latest().tm);
	game.applyEffects();
	game.advanceHostile();
	game.updateEffects(1 / 60);
	return game.spokes.map(s => s.a0);
}

test('reconnect preserves both fill fractions, then just the second between salvos', () => {
	const g = client();
	g.onTele({ tm: 10.4, fx: [first(0.8), second(1.25)] });
	g.onSnapshot({ tm: 10.5, fx: [] });
	assert.deepEqual(frame(g, 10.4), [0.25, 0.446]);
	g.setPause(true, true);
	for (let i = 0; i < 60; i++) g.updateEffects(1 / 60);
	for (const [i, duration] of [1.2, 1.65].entries()) {
		const s = g.spokes[i];
		assert.deepEqual([s.x, s.y, s.n, s.len], [50, 0, 16, 572]);
		assert.ok(Math.abs(s.t / s.life - 0.4 / duration) < 1e-8);
	}
	g.begin({ players: [] });
	g.onTele({ tm: 11.4, fx: [second(0.25)] });
	g.onSnapshot({ tm: 11.5, fx: [] });
	assert.deepEqual(frame(g, 11.4), [0.446]);
	assert.ok(Math.abs(g.spokes[0].t / g.spokes[0].life - 1.4 / 1.65) < 1e-8);
});

for (const ms of [100, 67, 50, 33, 17]) {
	test(`first snapshot at the deadline, ${ms} ms left on the render clock`, () => {
		const g = client(), left = ms / 1000;
		g.onTele({ tm: 11.2 - left, fx: [first(left), second(left + 0.45)] });
		g.onSnapshot({ tm: 11.2, fx: [] });
		assert.deepEqual(frame(g, 11.19), [0.25, 0.446]);
		assert.deepEqual(frame(g, 11.2), [0.446]);
	});
}

test('the last 50 ms survive a first snapshot after the nominal end, never extend to the shot', () => {
	const g = client();
	g.onTele({ tm: 11.6, fx: [second(0.05)] });
	g.onSnapshot({ tm: 11.7, fx: [] });
	assert.deepEqual(frame(g, 11.64), [0.446]);
	assert.deepEqual(frame(g, 11.65), []);
});

test('the first snapshot can repeat both original events after tele', () => {
	const g = client();
	g.onTele({ tm: 10.033, fx: [first(1.167), second(1.617)] });
	g.onSnapshot({ tm: 10.1, fx: both });
	assert.deepEqual(frame(g, 10.1), [0.25, 0.446]);
	g.onSnapshot({ tm: 11.2, fx: [] });
	assert.deepEqual(frame(g, 11.2), [0.446]);
});

test('timestamp of the first launch corrects both warnings when the windup fell between snapshots', () => {
	const g = client();
	g.onSnapshot({ tm: 10.1, fx: both });
	assert.deepEqual(frame(g, 10.1), [0.25, 0.446]);
	g.onSnapshot({ tm: 11.3, fx: [['eshot', 1, 50, 0, 213, 54, 2.6, 11.233]] });
	assert.deepEqual(frame(g, 11.232), [0.25, 0.446]);
	assert.deepEqual(frame(g, 11.233), [0.446]);
	assert.ok(g.hostile.get(1).show);
	g.onSnapshot({ tm: 11.7, fx: [] });
	assert.deepEqual(frame(g, 11.682), [0.446]);
	assert.deepEqual(frame(g, 11.683), []);
});

test('the first frame can still be before tele, without replaying the elapsed windup', () => {
	const g = client();
	g.onTele({ tm: 11.167, fx: [first(0.033), second(0.483)] });
	g.onSnapshot({ tm: 11.2, fx: [] });
	assert.deepEqual(frame(g, 11.08), []);
	assert.deepEqual(frame(g, 11.167), [0.25, 0.446]);
	assert.deepEqual(frame(g, 11.2), [0.446]);
});
