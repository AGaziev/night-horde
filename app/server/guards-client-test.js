// #42: lose the first delta, then decode a recovery key and replay old packets.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { Room } from './game.js';
import { Net } from '../public/js/net.js';
import { SnapshotDecoder } from '../public/js/snapshot-codec.js';

const source = fs.readFileSync(new URL('../public/js/game.js', import.meta.url), 'utf8')
	.replaceAll("'/shared/", "'" + new URL('../public/shared/', import.meta.url).href);
const { Game } = await import('data:text/javascript;base64,' + Buffer.from(source).toString('base64'));

for (const drop of [false, true]) {
	const net = Object.assign(Object.create(Net.prototype), {
		snapDec: new SnapshotDecoder(), keyAskedAt: -Infinity, handlers: new Map(),
	});
	const game = new Game(net), requested = [], cues = [];
	game.onEvent = () => {};
	game.sound = { shot() {}, fx: e => { if (e[0] === 'lcue') cues.push(e[1]); } };
	net.send = m => requested.push(m);
	net.on('s', s => game.onSnapshot(s));
	let wire;
	const r = new Room('KEY', (pid, msg, json) => { if (pid === 1 && msg.t === 's') wire = json; });
	r.addPlayer(1, 'One', 'smith');
	r.addPlayer(2, 'Two', 'witch');
	r.start();
	const hs = [...r.heroes.values()];
	r.startFinale(hs);
	r.time = r.finPlan.lord + 12;
	const l = r.finaleLord(hs, 4);
	r.lordPhase(l, 2);
	Object.assign(l, { x: 0.125, y: 1.5, atkAt: 0, immuneT: 0 });
	for (const [i, h] of hs.entries()) Object.assign(h, { x: l.x + 110, y: l.y + i * 176 });
	function receive(data) {
		net.receive(data);
		game.view.tm = r.time + 0.1;
		game.applyEffects();
	}
	function advance() {
		for (let i = 0; i < 3; i++) {
			r.tickNo++;
			r.time += 1 / 30;
			r.updateWaltz(1 / 30);
			r.updateTimers();
		}
		r.snapshot();
		receive(wire);
	}
	r.snapshot();
	receive(wire);
	r.lordDuelTick(l, hs[0], 110, 1 / 30);
	r.tickNo++;
	r.time += 1 / 30;
	r.snapshot();
	const first = wire;
	if (!drop) receive(first);
	advance();
	assert.equal(game.guard.tick, 4);
	assert.equal(game.guard.ax, l.x - 150);
	assert.equal(game.guard.by, l.y);
	if (drop) assert.equal(requested.at(-1).t, 'kf');
	r.needKey.add(1);
	advance();
	const key = wire;
	assert.equal(game.guard.tick, 7);
	assert.equal(game.guard.ep, l.ep);
	assert.equal(game.guard.r, 60);
	for (let i = 0; i < 9; i++) advance();
	assert.equal(game.guard.tick, 34);
	// Server stalls with two ticks to go. Even half a second later the
	// renderer must still see the warning (tick < 36), with no replay.
	const before = cues.slice();
	game.guard.at -= 500;
	game.update(1 / 60);
	assert.equal(game.guard?.tick, 35);
	r.needKey.add(1);
	r.snapshot();
	receive(wire);
	assert.equal(game.guard.tick, 35);
	assert.deepEqual(cues, before);
	advance();
	assert.equal(game.guard.tick, 37);
	receive(first);
	receive(key);
	assert.equal(game.guard.tick, 37);
	assert.deepEqual(cues, drop ? ['shut'] : ['guards', 'shut']);
	game.guard.at -= 500;
	game.update(1 / 60);
	assert.equal(game.guard?.tick, 44);
	advance();
	assert.equal(game.guard.tick, 44);
	assert.deepEqual(cues, drop ? ['shut'] : ['guards', 'shut']);
	advance();
	advance();
	assert.equal(game.guard, null);
	receive(key);
	assert.equal(game.guard, null);
	assert.equal(cues.at(-1), 'flood');
}
