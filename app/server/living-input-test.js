import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { test } from 'node:test';
import { Input } from '../public/js/input.js';

const hooks = registerHooks({
	resolve(id, context, next) {
		return next(id.startsWith('/shared/') ? new URL('../public' + id, import.meta.url).href : id, context);
	},
});
const { Game } = await import('../public/js/game.js');
hooks.deregister();

function setup(players = [{ pid: 1 }]) {
	const handlers = {};
	const original = globalThis.addEventListener;
	let input;
	try {
		globalThis.addEventListener = (name, fn) => { handlers[name] = fn; };
		input = new Input(new EventTarget(), {});
	} finally {
		if (original) globalThis.addEventListener = original;
		else delete globalThis.addEventListener;
	}
	const sent = [];
	const game = new Game({ send: msg => sent.push(msg) });
	game.me = 1;
	game.begin({ ruleset: 'living', players, mobilityRun: 'run' });
	input.setEnabled(true);
	input.onDash = () => game.requestDash(input);
	const down = (code, target, repeat = false) => handlers.keydown({ code, target, repeat, preventDefault() {} });
	const up = code => handlers.keyup({ code });
	function tick(dt = 1 / 15) {
		const count = sent.length;
		game.update(dt, input);
		return sent.length > count ? sent.at(-1) : null;
	}
	return { game, input, sent, down, up, blur: handlers.blur, tick };
}

test('held arrows aim in eight directions without walking and release to idle', () => {
	const { game, down, up, tick } = setup();
	for (const [keys, ax, ay] of [
		[['Right'], 1, 0], [['Right', 'Down'], 1, 1], [['Down'], 0, 1], [['Down', 'Left'], -1, 1],
		[['Left'], -1, 0], [['Left', 'Up'], -1, -1], [['Up'], 0, -1], [['Up', 'Right'], 1, -1],
	]) {
		for (const k of keys) down('Arrow' + k);
		for (let i = 0; i < 2; i++) {
			const pos = tick();
			assert.deepEqual([pos.t, pos.x, pos.y, pos.ax, pos.ay], ['pos', 0, 0, ax, ay]);
			const scale = keys.length === 2 ? Math.SQRT1_2 : 1;
			assert(Math.abs(game.liveAim.x - ax * scale) < 1e-10);
			assert(Math.abs(game.liveAim.y - ay * scale) < 1e-10);
		}
		for (const k of keys) up('Arrow' + k);
		const idle = tick();
		assert.deepEqual([idle.ax, idle.ay, game.liveAim], [0, 0, null]);
	}
});

test('WASD controls movement and dash during a team offer even when firing backwards', () => {
	const { game, sent, down, up, tick } = setup([{ pid: 1 }, { pid: 2 }]);
	game.offer = { choices: [] };
	down('KeyD');
	down('ArrowLeft');
	const pos = tick();
	assert(pos.x > 0);
	assert.deepEqual([pos.y, pos.fx, pos.fy, pos.ax, pos.ay], [0, 1, 0, -1, 0]);
	up('ArrowLeft');
	assert(tick().x > pos.x);
	down('ArrowUp');
	down('Space');
	const dash = sent.at(-1);
	assert.deepEqual([dash.t, dash.x, dash.y], ['dash', 1, 0]);
});

test('a dash keeps sending aim without any client movement or prediction', () => {
	const { game, sent, down, up, tick } = setup();
	down('KeyD');
	down('ArrowLeft');
	tick();
	down('Space');
	const dash=sent.at(-1);
	up('ArrowLeft');
	const release=tick();
	assert.deepEqual(release,{t:'pos',epoch:0,dashRequest:dash.request,ax:0,ay:0});
	game.acceptDash({...dash,ok:true,epoch:1,dx:1,dy:0,readyAt:4});
	down('ArrowUp');
	const turn=tick();
	assert.deepEqual(turn,{t:'pos',epoch:1,dashRequest:0,ax:0,ay:-1});
});

test('the most recent arrow on each axis wins until released, ignoring key repeats', () => {
	const { input, down, up, tick } = setup();
	down('ArrowDown');
	down('ArrowLeft');
	down('ArrowUp');
	down('ArrowRight');
	down('ArrowDown', null, true);
	down('ArrowLeft', null, true);
	const pos = tick();
	assert.deepEqual([pos.ax, pos.ay], [1, -1]);
	assert.deepEqual(input.vector(), { x: 0, y: 0 }, 'classic movement still cancels opposite keys');
	up('ArrowRight');
	assert.equal(tick().ax, -1);
	up('ArrowUp');
	assert.equal(tick().ay, 1);
});

test('press, turn and release bypass the position timer without streaming unchanged aim', () => {
	const { down, up, tick } = setup();
	const frame = () => tick(1 / 120);
	assert.equal(frame().ax, 0);
	down('ArrowLeft');
	assert.equal(frame()?.ax, -1);
	assert.equal(frame(), null);
	down('ArrowRight');
	assert.equal(frame()?.ax, 1);
	up('ArrowLeft');
	assert.equal(frame(), null);
	up('ArrowRight');
	assert.equal(frame()?.ax, 0);
	for (let i = 0; i < 6; i++) assert.equal(frame(), null);
	assert.equal(tick()?.ax, 0, 'periodic position updates resume');
});

test('fields keep arrows and focus loss clears both channels', () => {
	const { game, input, down, up, blur, tick } = setup();
	down('KeyW');
	down('ArrowUp');
	assert.equal(tick().ay, -1);
	blur();
	down('ArrowUp', null, true); // an auto-repeat from before the focus change
	down('ArrowRight', { tagName: 'INPUT' });
	const pos = tick(1 / 120);
	assert.deepEqual([pos.ax, pos.ay, game.liveAim], [0, 0, null]);
	assert.equal(tick().y, pos.y);
	down('ArrowLeft');
	assert.equal(tick().ax, -1);
	input.setEnabled(false);
	input.setEnabled(true);
	assert.equal(tick().ax, 0);
});

test('solo offers, pause, stale snapshots and downed heroes suppress aiming', () => {
	const { game, down, tick } = setup();
	down('ArrowRight');
	assert.equal(tick().ax, 1);
	game.offer = { choices: [] };
	assert.equal(tick(), null);
	assert.equal(game.liveAim, null);
	game.offer = null;
	game.setPause(true, false);
	assert.equal(tick(), null);
	game.setPause(false, false);
	assert.equal(tick(), null);
	game.onSnapshot({ tm: 1, p: [[1, 0, 0, 100, 100, 1, 0, 10, 0]] });
	assert.equal(tick().ax, 1);
	game.latest().at -= 1;
	assert.equal(tick(), null);
	assert.equal(game.liveAim, null);
	game.onSnapshot({ tm: 2, p: [[1, 0, 0, 0, 100, 1, 0, 10, 1]] });
	assert.equal(tick(), null);
	assert.equal(game.liveAim, null);
});

test('stalled position acknowledgements suppress aim until a fresh probe is confirmed', () => {
	const { game, down, tick } = setup();
	down('ArrowRight');
	assert.equal(tick().ax, 1);
	game.ackAt -= 2;
	const probe = tick();
	assert.deepEqual([probe.ax, probe.ay, game.liveAim], [0, 0, null]);
	game.onSnapshot({ tm: 1, p: [[1, 0, 0, 100, 100, 1, 0, 10, 0]], pa: [[1, probe.seq, 0]] });
	assert.equal(tick().ax, 1);
});

test('a trap allows aiming with arrows while only A/D tug the chain', () => {
	const { game, sent, down, up, tick } = setup();
	game.onSnapshot({ tm: 1, p: [[1, 6, 8, 100, 100, 1, 0, 10, 0]], trap: [[1, 6, 8, 0, 3, 0]] });
	game.tugAt = -1000;
	down('ArrowLeft');
	const pos = tick();
	assert.equal(sent.length, 1);
	assert.deepEqual([pos.t, pos.x, pos.y, pos.ax, pos.ay], ['pos', 6, 8, -1, 0]);
	up('ArrowLeft');
	down('KeyD');
	const idle = tick();
	assert.deepEqual(sent[1], { t: 'tug', d: 1 });
	assert.deepEqual([idle.x, idle.y, idle.ax, idle.ay], [6, 8, 0, 0]);
});

test('after a living run classic arrows move again with the original packet and trap behavior', () => {
	const { game, input, sent, down, tick } = setup();
	down('ArrowUp');
	tick();
	game.stop();
	input.setEnabled(false);
	assert.equal(game.liveAim, null);
	game.begin({ players: [{ pid: 1 }] });
	input.setEnabled(true);
	down('ArrowDown');
	const pos = tick(1 / 60);
	assert(pos.y > 0);
	assert.deepEqual(pos, { t: 'pos', seq: 1, epoch: 0, x: 0, y: pos.y, fx: 0, fy: 1 });
	game.update(1 / 60, input);
	assert.equal(sent.length, 2);
	game.onSnapshot({ tm: 1, p: [[1, 0, 0, 100, 100, 1, 0, 10, 0]], trap: [[1, 0, 0, 0, 3, 0]] });
	assert.equal(tick(), null);
});

test('flight is queued at simulation time before the display clock reaches a snapshot', () => {
	const { game } = setup();
	const ev = ['living', 1, 'knife', 0, 0, 72, 0, 13, 67, 1, 1033, 12, 1033, 0, 0];
	const snap = { tm: 1.1, p: [], e: [], b: [], g: [], fx: [ev] };
	game.onSnapshot(snap);
	assert.equal(game.livingFx[0]?.start, 1.033);
	game.onSnapshot(snap);
	game.effect(ev, snap);
	assert.equal(game.livingFx.length, 1, 'stale packets and delayed effects never replay a launch');
});
