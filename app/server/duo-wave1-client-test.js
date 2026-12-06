// #231 wave 1 on the client: rods and arcs from the snapshot, duo fx, the dash cooldown of «Огненный рывок».
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { test } from 'node:test';
const source = fs.readFileSync(new URL('../public/js/game.js', import.meta.url), 'utf8')
	.replaceAll("'/shared/", "'" + new URL('../public/shared/', import.meta.url).href);
const { Game } = await import('data:text/javascript;base64,' + Buffer.from(source).toString('base64'));
const still = { vector: () => ({ x: 0, y: 0 }) }, right = { vector: () => ({ x: 1, y: 0 }) };
function setup() {
	const sent = [], g = new Game({ send: (m) => sent.push(m), cancelDash: () => {} });
	g.me = 1;
	g.begin({ mobilityRun: 'run-a', serverNow: Date.now(), players: [{ pid: 1, hero: 'knight', x: 0, y: 0, fx: 1, fy: 0 }] });
	return { g, sent };
}
const row = (x) => [1, x, 0, 100, 100, 1, 0, 10, 0, 0, 1, 0];

test('rods and arcs travel in the snapshot as `pol` and `pla`', () => {
	const { g } = setup();
	g.onSnapshot({ tm: 1, p: [row(0)], pol: [[7, 1, 120, 40, 6.5]], pla: [[1, 7, -1]] });
	const b = g.latest();
	assert.deepEqual(b.pol, [[7, 1, 120, 40, 6.5]]);
	assert.deepEqual(b.pla, [[1, 7, -1]], 'an arc from rod 7 to hero 1');
	g.onSnapshot({ tm: 1.1, p: [row(0)] });
	assert.deepEqual(g.latest().pol, [], 'no rods — an empty list, not the old one');
});

test('duo fx: hook, shards and the dash cut live for their time and go', () => {
	const { g } = setup();
	g.onSnapshot({ tm: 1, p: [row(0)] });
	for (const ev of [['hook', 1, 5, 0.3, 0.25], ['icesh', 50, 60, 1], ['dashcut', 1, 0, 0, 180, 0]]) g.effect(ev); // as applyEffects plays them
	assert.deepEqual(g.duoFx.map((f) => f.kind).sort(), ['cut', 'hook', 'icesh']);
	for (let i = 0; i < 40; i++) g.update(1 / 60, still);
	assert.equal(g.duoFx.length, 0, 'all gone within 0.7 s');
});

test('«Огненный рывок»: the ack and the mobility row carry the shorter cooldown', () => {
	const { g, sent } = setup();
	assert.equal(g.requestDash(right), true);
	g.acceptDash({ ...sent.at(-1), ok: true, epoch: 1, x: 0, y: 0, dx: 1, dy: 0, readyAt: 7, cooldown: 7 });
	assert.ok(Math.abs(g.dashSyncAt - 0.15) < 1e-9, 'the dash ends 0.15 s after its start, not 12 − 7 s earlier');
	g.onSnapshot({ tm: 0.3, p: [row(180)], mob: [[1, 1, 7, 0, 7]] });
	g.update(0, still);
	assert.equal(g.dashReadyAt, 7);
});
