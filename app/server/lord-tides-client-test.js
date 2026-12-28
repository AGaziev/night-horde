// #218: Lord gestures follow the server's telegraphs.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { test } from 'node:test';
import { ENEMY_TYPES } from '../public/shared/content.js';

const boss = ENEMY_TYPES.indexOf('boss');

const hooks = registerHooks({
	resolve(id, context, next) {
		return next(id.startsWith('/shared/') ? new URL('../public' + id, import.meta.url).href : id, context);
	},
});
const { Game, displayHealth } = await import('../public/js/game.js');
const { Renderer } = await import('../public/js/render.js');
const { bladeMotion, lordGesture } = await import('../public/js/living-lord.js');
hooks.deregister();
const root = new URL('../public/sprites/', import.meta.url);
const atlas = JSON.parse(readFileSync(new URL('manifest.json', root)));

function scene() {
	const game = new Game({});
	game.running = true;
	const renderer = Object.create(Renderer.prototype);
	renderer.game = game;
	const sprites = new Map(Object.entries(atlas).map(([id, m]) => [id, {
		img: id, flip: id + '-left', cw: m.cell[0], ch: m.cell[1], frames: m.frames,
		fps: m.fps, ax: m.anchor[0], ay: m.anchor[1], body: m.bodyRadius, walk: m.frames,
	}]));
	renderer.sprites = sprites;
	function draw(dx = 0) {
		let image;
		renderer.drawBoss({ drawImage(...args) { image = args; } }, 10, 20, 99, undefined, 0, 21, dx);
		return image;
	}
	return { game, sprites, renderer, draw };
}

for (const [name, life, events] of [
	['court2', 1.2, [['lcue', 'bow', 10, 20], ['lcone', 10, 20, 0, 120, 260, 1.2]]],
	['open2', 1.2, [['lopen', 10, 20, 2.4, 260, 1.2]]],
	['slap', 1.2, [['warn', 10, 20, 170, 1.2], ['lcue', 'slap', 10, 20]]],
	['ebb', 1.2, [['lcue', 'ebb', 10, 20], ['warn', 10, 20, 210, 1.2]]],
	['flood', 1.4, [['lcue', 'flood', 10, 20], ['lring', 10, 20, 190, 480, 1.4]]],
	['crash', 2.2, [['lcrash', 10, 20, 2.2], ['lopen', 10, 20, 2.2, 0, 2.2]]],
]) {
	test(name + ': start with the signal, hold frame 3 until the end, keep the same feet', () => {
		const { game, draw, sprites } = scene();
		for (const ev of events) game.effect(ev);
		const id = 'lord_' + name;
		for (let i = 0; i < 4; i++) {
			assert.deepEqual(draw(-1), [id + '-left', 192 * i, 0, 192, 192, -38, -38, 96, 96]);
			game.updateEffects(0.17);
		}
		game.setPause(true, false);
		game.updateEffects(3);
		game.setPause(false);
		game.updateEffects(life - 0.69);
		assert.deepEqual(draw().slice(0, 2), [id, 576]);
		const sheet = sprites.get(id);
		sprites.delete(id);
		assert.equal(draw()[0], 'boss');
		sprites.set(id, sheet);
		game.updateEffects(0.02);
		assert.equal(draw()[0], 'boss');
	});
}

test('rejoin resumes a tide, including its age, but not unrelated discs or an ambiguous snapshot', () => {
	const { game, draw } = scene();
	game.onTele({ fx: [['warn', 10, 20, 210, 1]] });
	assert.deepEqual(draw().slice(0, 2), ['lord_ebb', 192]);
	game.clearTelegraphs();
	game.onTele({ fx: [['warn', 10, 20, 170, 0.1], ['warn', 100, 100, 100, 1]] });
	assert.equal(draw()[0], 'boss');
	game.onTele({ fx: [['lring', 10, 20, 190, 480, 0.5]] });
	assert.deepEqual(draw().slice(0, 2), ['lord_flood', 576]);
	game.clearTelegraphs();
	game.onSnapshot({ tm: 10, fin: [3, 10, 0, 0, 440, 440, 3, 2, 0] });
	frame(game, 10);
	assert.equal(draw()[0], 'boss');
});

test('phase change and death cancel even a queued crash', () => {
	for (const end of [['finph', 2, 1.4, 10, 20], ['lorddie', 1, 10, 20]]) {
		const { game, draw } = scene();
		game.fxTm = 10;
		game.effect(['lcrash', 10, 20, 2.2]);
		assert.equal(draw()[0], 'boss');
		game.effect(end);
		game.teleTm = 10;
		game.updateEffects(0);
		assert.equal(draw()[0], 'boss');
	}
});

test('the first frame waits for the disc on the server clock, leaving the run drops it', () => {
	const { game, draw } = scene();
	game.fxTm = 10;
	game.effect(['lcue', 'ebb', 10, 20]);
	game.effect(['warn', 10, 20, 210, 1.2]);
	assert.equal(draw()[0], 'boss');
	assert.equal(game.warns.length, 0);
	game.teleTm = 10;
	game.updateEffects(0);
	assert.equal(game.warns.length, 1);
	assert.deepEqual(draw().slice(0, 2), ['lord_ebb', 0]);
	game.stop();
	assert.equal(draw()[0], 'boss');
});

test('stacked hits fade over the gesture only, including crits, until the sheet goes away', () => {
	const { game, sprites, renderer } = scene();
	renderer.ecount = { [boss]: 1 };
	renderer.ex = { [boss]: [0] };
	renderer.ey = { [boss]: [0] };
	game.numbers = [
		{ x: 0, y: -25, t: 0, v: 11 },
		{ x: 80, y: 0, t: 0, v: 12 },
		{ x: 20, y: 0, t: 0, v: 13, crit: true, mine: true },
		{ x: 80, y: 0, t: 0, v: 14, crit: true, mine: true },
	];
	function alphas() {
		const values = [];
		renderer.drawEffects({
			save() {}, restore() {}, translate() {}, scale() {}, strokeText() {},
			fillText() { values.push(this.globalAlpha); },
		}, game);
		return values;
	}
	const normal = alphas();
	assert.deepEqual(normal, [0.35, 1, 0.35, 1]);
	for (const kind of ['ebb', 'flood', 'crash']) {
		game.effect(kind === 'crash' ? ['lcrash', 0, 0, 2.2] : ['lcue', kind, 0, 0]);
		game.particles.length = 0;
		const [hit, outside, crit, farCrit] = alphas();
		assert.ok(hit > 0 && hit <= 0.05 && crit === hit);
		assert.deepEqual([outside, farCrit], [1, 1]);
		sprites.delete('lord_' + kind);
		assert.deepEqual(alphas(), normal);
		game.clearTelegraphs();
		assert.deepEqual(alphas(), normal);
	}
});

function frame(game, tm) {
	game.view.tm = game.teleTm = tm;
	game.applyEffects();
	game.updateEffects(0);
}

function snapshot(game, tm, fx, left = 0, radius = 0) {
	game.onSnapshot({ tm, e: [21, boss, 10, 20, 90, 0], fin: [2, 30, 0, 0, 440, 440, 2, left, radius], fx });
	frame(game, tm);
}

const bow = ['lcone', 10, 20, 0, 120, 260, 1.2];
const double = ['lcone', 100, 20, 3.14, 120, 260, 1.8];
const lane = ['bline', 10, 20, 650, 20, 80, 1.2];
const slap = ['warn', 10, 20, 170, 1.2];

test('the double keeps its own sector after the bow ends', () => {
	const { game, draw } = scene();
	snapshot(game, 10, [['lcue', 'bow', 10, 20], bow, double, ['ldouble', 100, 20, 1.8]]);
	assert.equal(draw()[0], 'lord_court2');
	assert.equal(game.lordCones.length, 2);
	frame(game, 11.21);
	assert.equal(draw()[0], 'boss');
	assert.deepEqual(game.lordCones.map(c => c.x), [100]);
});

test('one start per Lord lane, even without another cue, never for a foreign lane', () => {
	const { game, draw, sprites } = scene();
	const foreign = [['bline', 0, 0, 200, 200, 80, 1.2], ['bline', 10, 20, 300, 20, 76, 1.2]];
	snapshot(game, 8, foreign);
	assert.equal(draw()[0], 'boss');
	assert.equal(game.blines.length, 2);
	for (const tm of [10, 12.3, 14.6]) {
		snapshot(game, tm, tm === 10 ? [['lcue', 'steps', 10, 20], lane] : [lane]);
		assert.equal(game.lordPoses.length, 1);
		for (let i = 0; i < 4; i++) {
			frame(game, tm + 0.17 * i);
			assert.deepEqual(draw(-1), ['lord_steps4-left', 192 * i, 0, 192, 192, -38, -38, 96, 96]);
		}
		frame(game, tm + 1.19);
		assert.equal(draw()[0], 'lord_steps4');
		frame(game, tm + 1.21);
		assert.equal(draw()[0], 'boss');
	}
	sprites.delete('lord_steps4');
	snapshot(game, 17, [['lcue', 'steps', 10, 20], lane]);
	assert.equal(draw()[0], 'boss');
	assert.equal(game.blines.length, 1);
});

test('crash interrupts the step immediately in either order of the two signals', () => {
	const crash = [['lcrash', 10, 20, 2.2], ['lopen', 10, 20, 2.2, 0, 2.2]];
	for (const fx of [crash, crash.toReversed()]) {
		const { game, draw } = scene();
		snapshot(game, 10, [['lcue', 'steps', 10, 20], lane]);
		snapshot(game, 10.9, fx, 2.2);
		assert.deepEqual(draw().slice(0, 2), ['lord_crash', 0]);
		frame(game, 13.11);
		assert.equal(draw()[0], 'boss');
	}
});

test('slap takes over at the exact end of the bonus, last waltz stays open without a slap', () => {
	const { game, draw } = scene();
	snapshot(game, 10, [['lopen', 10, 20, 2.4, 260, 1.2]], 1.2, 260);
	frame(game, 11.199);
	assert.deepEqual(draw().slice(0, 2), ['lord_open2', 576]);
	snapshot(game, 11.2, [slap, ['lcue', 'slap', 10, 20]]);
	assert.deepEqual(draw().slice(0, 2), ['lord_slap', 0]);
	frame(game, 12.4);
	assert.equal(draw()[0], 'boss');
	snapshot(game, 14, [['lopen', 10, 20, 2.5, 0, 2.5]], 2.5);
	assert.deepEqual(draw().slice(0, 2), ['lord_open2', 0]);
	frame(game, 16.499);
	assert.deepEqual(draw().slice(0, 2), ['lord_open2', 576]);
	frame(game, 16.5);
	assert.equal(draw()[0], 'boss');
});

test('rejoin restores the frame from remaining life, never from the double alone', () => {
	for (const [fx, left, radius, id] of [
		[[[...bow.slice(0, -1), 1], [...double.slice(0, -1), 1.6]], 0, 0, 'court2'],
		[[[...double.slice(0, -1), 0.4]], 0, 0, null],
		[[[...lane.slice(0, -1), 1]], 0, 0, 'steps4'],
		[[[...slap.slice(0, -1), 1]], 0, 0, 'slap'],
		[[], 1, 260, 'open2'],
		[[], 1, 0, null],
	]) {
		const { game, draw } = scene();
		if (fx.length) game.onTele({ tm: 10, fx });
		snapshot(game, 10, [], left, radius);
		if (id) assert.deepEqual(draw().slice(0, 2), ['lord_' + id, 192]);
		else assert.equal(draw()[0], 'boss');
		frame(game, 11.01);
		assert.equal(draw()[0], 'boss');
	}
});

test('stacked hits clear the four gestures without moving distant hits or dimming the numbers', () => {
	const { game, sprites, renderer } = scene();
	renderer.ecount = { [boss]: 1 };
	renderer.ex = { [boss]: [10] };
	renderer.ey = { [boss]: [20] };
	game.numbers = [{ x: 10, y: 10, t: 0, v: 51 }, { x: 90, y: 10, t: 0, v: 20 },
		{ x: 10, y: 50, t: 0.23, v: 26 }, { x: 12, y: 10, t: 0, v: 80, crit: true, mine: true }];
	function hits() {
		const rows = [];
		renderer.drawEffects({
			save() {}, restore() {}, translate(x, y) { this.y = y; }, scale() {}, strokeText() {},
			fillText(value, x, y) { rows.push([this.y ?? y, this.globalAlpha]); },
		}, game);
		return rows;
	}
	const normal = hits();
	for (const [tm, fx] of [[10, [['lcue', 'bow', 10, 20], bow]], [12, [lane]],
		[14, [['lopen', 10, 20, 2.4, 260, 1.2]]], [15.2, [slap, ['lcue', 'slap', 10, 20]]]]) {
		snapshot(game, tm, fx);
		game.rings.length = 0;
		const [hit, outside, low, crit] = hits();
		assert.ok(hit[0] <= -42 && low[0] <= -42 && crit[0] <= -42);
		assert.deepEqual([hit[1], crit[1]], [0.35, 0.35]);
		assert.deepEqual(outside, normal[1]);
	}
	sprites.delete('lord_slap');
	assert.deepEqual(hits(), normal);
});

test('returning to a hidden tab keeps the remaining warning and its pose together', () => {
	const { game, draw } = scene();
	for (let i = 0; i <= 9; i++) game.onSnapshot({ tm: 10 + i / 10, fx: i ? [] : [['lcue', 'bow', 10, 20], bow] });
	frame(game, 10.9);
	assert.equal(game.lordCones.length, 1);
	assert.deepEqual(draw().slice(0, 2), ['lord_court2', 576]);
});

test('tele plus a first snapshot carrying the same lane cannot restart the windup', () => {
	const { game, draw } = scene();
	game.onTele({ tm: 10, fx: [[...lane.slice(0, -1), 1.14]] });
	snapshot(game, 10.06, [['lcue', 'steps', 10, 20], lane]);
	assert.equal(game.lordPoses.length, 1);
	frame(game, 10.12);
	assert.deepEqual(draw().slice(0, 2), ['lord_steps4', 192]);
	frame(game, 11.15);
	assert.equal(draw()[0], 'boss');
});

test('a lone late cone can be the double even with two living rows on rejoin', () => {
	// Offline heroes still have st=0. The snapshot cannot tell who was online when the Lord bowed.
	const hero = [1, 10, 20, 100, 100, 1, 0, 10, 0];
	const ally = [2, 70, 20, 100, 100, 1, 0, 10, 0];
	for (const p of [[hero], [hero, ally]]) {
		const { game, draw } = scene();
		game.onTele({ tm: 10, fx: [[...bow.slice(0, -1), 0.4]] });
		game.onSnapshot({ tm: 10, p, e: [21, boss, 10, 20, 90, 0], fin: [2, 30, 0, 0, 440, 440, 2, 0, 0] });
		frame(game, 10);
		assert.deepEqual(game.lordCones.map(c => c.life), [0.4]);
		assert.equal(draw()[0], 'boss');
	}
});

test('with both cones at the same centre only the first one restores the bow', () => {
	const { game, draw } = scene();
	game.onTele({ tm: 10, fx: [[...bow.slice(0, -1), 0.4], [...bow.slice(0, -1), 1]] });
	snapshot(game, 10, []);
	assert.deepEqual(draw().slice(0, 2), ['lord_court2', 576]);
	frame(game, 10.41);
	assert.equal(draw()[0], 'boss');
	assert.deepEqual(game.lordCones.map(c => c.life), [1]);
});

test('phase, death and leaving the run discard pending gestures', () => {
	for (const end of [['finph', 3, 1.4, 10, 20], ['lorddie', 1, 10, 20]]) {
		const { game, draw } = scene();
		snapshot(game, 10, [['lopen', 10, 20, 2.4, 260, 1.2]], 1.2, 260);
		snapshot(game, 10.1, [end]);
		assert.equal(draw()[0], 'boss');
	}
	const { game, draw } = scene();
	game.onSnapshot({ tm: 10, fx: [['lcue', 'bow', 10, 20], bow] });
	game.stop();
	frame(game, 10);
	assert.equal(draw()[0], 'boss');
});

test('Living: rejoin resumes the same travelling crest, no second warning or replay', () => {
	const { game, draw } = scene();
	game.ruleset = 'living';
	const cast = { kind: 'flood', x: 10.25, y: 20.25, born: 10, duration: 2.2 };
	const row = left => ['lring', cast.x, cast.y, 190, 480, left, cast];
	game.onTele({ tm: 11.6, fx: [row(.6)] });
	game.onSnapshot({ tm: 11.6, fx: [row(2.2)] });
	frame(game, 11.6);
	assert.equal(game.lordCasts.length, 1);
	assert.equal(game.lordBands.length, 0);
	assert(Math.abs(game.lordCasts[0].t - 1.6) < 1e-6);
	assert.equal(draw()[0], 'lord_flood');
	game.effect(['finph', 3, 1.4, 10, 20, 1, 1]);
	assert.equal(game.lordCasts.length, 0);
	assert.equal(draw()[0], 'boss');
});

test('Living: moving chain remembers the server endpoints on release and clears on exit', () => {
	const { game } = scene();
	game.ruleset = 'living';
	const cast = { kind: 'chain', x: -40, y: 1, born: 10, duration: 2.2 };
	game.onTele({ tm: 11, fx: [['lchain', 1, 2, 1.2, 300, cast]] });
	game.onSnapshot({ tm: 11 });
	frame(game, 11);
	assert.equal(game.lordChains.length, 0);
	assert.equal(game.lordCasts[0].t, 1);
	game.onSnapshot({ tm: 12.2, fx: [['lchainend', 10, 20, 30, 40]] });
	frame(game, 12.2);
	assert.deepEqual(game.lordCasts[0].ends, [{ x: 10, y: 20 }, { x: 30, y: 40 }]);
	game.stop();
	assert.equal(game.lordCasts.length, 0);
});

test('Living: the hand turns continuously across clock beats and resumes mid-turn', () => {
	const hand = (i, t) => bladeMotion({ kind: 'clock', t, duration: 1.2 + i * .3,
		ev: ['lcone', -9, 40, .1 + i * Math.PI / 5, 22, 425] });
	for (let i = 0; i < 3; i++) {
		const at = 1.2 + i * .3, hit = hand(i, at);
		assert.equal(hit.length, 425);
		assert.equal(hit.angle, hit.aim);
		if (i === 2) break;
		assert(Math.abs(hand(i + 1, at).angle - hit.angle) < 1e-6);
		assert.equal(hand(i + 1, at).length, hit.length);
		assert(Math.abs(hand(i + 1, at + .15).angle - hit.angle - Math.PI / 10) < 1e-6);
	}
});

test('Living: aimed bow turns against walk direction, shadow swings from its own centre later', () => {
	const { game, draw } = scene();
	game.ruleset = 'living';
	const shape = (kind, x, a, duration) => ['lcone', x, 20, a, 120, 260, duration,
		{ kind, x: 10, y: 20, born: 10, duration }];
	game.onSnapshot({ tm: 10, fx: [shape('bow', 10, Math.PI, 1.2), shape('double', -100, 0, 1.8)] });
	frame(game, 11.1);
	assert.deepEqual(draw(1).slice(0, 2), ['lord_court2-left', 576]);
	assert.deepEqual(game.lordCones.map(c => [c.cast, c.x]), [['bow', 10], ['double', -100]]);
	const [first, echo] = game.lordCasts.map(bladeMotion);
	assert(first.swing > 0 && first.swing < 1 && first.length === 260);
	assert.equal(echo.swing, 0);
	frame(game, 11.8);
	const end = bladeMotion(game.lordCasts.at(-1));
	assert.equal(end.length, 260);
	assert(Math.abs(end.angle - Math.PI / 3) < 1e-6);
});

test('Living: both hands stay on the rigid hammer and its face starts the ground split in every direction', async () => {
	const { hammerPose, SHOCK_TRAVEL, FACE_RADIUS } = await import('../public/js/lord-hammer.js');
	const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
	for (let deg = 0; deg < 360; deg += 5) {
		const x = Math.round(220 * Math.cos(deg * Math.PI / 180));
		const y = Math.round(220 * Math.sin(deg * Math.PI / 180));
		const cast = { x: 87, y: -59, duration: 1.6, ev: ['warn', 87 + x, y - 59, 80, 1.6] };
		for (let frame = 0; frame < 96; frame++) {
			const p = hammerPose({ ...cast, t: frame / 60 });
			assert(distance(p.front, p.grip) <= 31 && distance(p.back, p.fore) <= 31, 'wrist in reach');
			assert(Math.abs(distance(p.grip, p.fore) - 13) < 1e-6);
		}
		const { angle, grip, flip } = hammerPose({ ...cast, t: 1.2 - SHOCK_TRAVEL });
		const face = {
			x: (flip ? -1 : 1) * (grip.x + 42 * Math.cos(angle) - 15 * Math.sin(angle)),
			y: grip.y + 42 * Math.sin(angle) + 15 * Math.cos(angle),
		};
		const k = FACE_RADIUS / Math.hypot(x, y);
		assert(distance(face, { x: x * k, y: y * k }) < 1e-6);
	}
});

test('Living: rejoin during hammer recovery resumes from the remaining disc alone', async () => {
	const { hammerPose } = await import('../public/js/lord-hammer.js');
	const { game } = scene();
	game.ruleset = 'living';
	const cast = { kind: 'hammer', x: 10, y: 20, born: 10, duration: 1.6 };
	const row = ['warn', -180, -47, 80, .3, cast];
	game.onTele({ tm: 11.3, fx: [row] });
	game.onSnapshot({ tm: 11.3 });
	frame(game, 11.3);
	assert.equal(game.blines.length, 0);
	assert.equal(game.lordCasts.length, 1);
	const resumed = hammerPose(game.lordCasts[0]);
	assert(resumed.flip);
	assert(Math.abs(resumed.t - .54) < 1e-6);
	assert.equal(game.warns[0].life, 1.6);
});

test('Living: a repeated hammer keeps the same hands and facing through the rest, without a second hazard', async () => {
	const { hammerPose } = await import('../public/js/lord-hammer.js');
	const { game } = scene();
	game.ruleset = 'living';
	const blow = born => [
		['bline', 10, 20, -190, 20, 64, 1.2, { kind: 'hammer', born, x: 10, y: 20, duration: 1.2 }],
		['warn', -190, 20, 80, 1.6, { kind: 'hammer', born, x: 10, y: 20, duration: 1.6 }],
	];
	game.onSnapshot({ tm: 10, fx: blow(10) });
	frame(game, 11.59);
	assert.equal(lordGesture(game).hammer.born, 10);
	for (const time of [11.61, 11.75, 11.82, 11.899]) {
		frame(game, time);
		const pose = lordGesture(game);
		assert.equal(pose.hammer.born, 10);
		assert(pose.flip);
		assert.equal(game.warns.length + game.blines.length, 0);
	}
	assert.equal(game.lordCasts.length, 0);
	const end = hammerPose({ ...lordGesture(game).hammer, t: 1.9 });
	game.onSnapshot({ tm: 11.9, fx: blow(11.9) });
	frame(game, 11.91);
	const next = lordGesture(game);
	assert(next.carry && next.flip && !next.prev);
	assert.equal(next.hammer.born, 11.9);
	const start = hammerPose({ ...next.hammer, t: 0 });
	for (const point of ['grip', 'fore', 'hip', 'neck']) {
		assert(Math.hypot(start[point].x - end[point].x, start[point].y - end[point].y) < 1e-6);
	}
	assert(Math.abs(start.angle - end.angle) < 1e-6);
	assert.equal(game.warns.length, 1);
	frame(game, 13.79);
	assert.equal(lordGesture(game).hammer.born, 11.9);
	game.clearTelegraphs();
	assert(!lordGesture(game));
});

test('Living: different beats pass the pose directly to the new gesture, never past a phase change', () => {
	const { game } = scene();
	game.ruleset = 'living';
	game.onSnapshot({ tm: 10, fx: [['warn', 190, 20, 80, 1.6, { kind: 'hammer', born: 10, x: 10, y: 20, duration: 1.6 }]] });
	frame(game, 10.1);
	frame(game, 11.82);
	assert(lordGesture(game).hammer);
	game.onSnapshot({ tm: 11.9, fx: [['lcone', 10, 20, Math.PI, 32, 305, 1.2,
		{ kind: 'shears', born: 11.9, x: 10, y: 20, duration: 1.2 }]] });
	frame(game, 11.93);
	assert(lordGesture(game).prev.hammer);
	assert.equal(lordGesture(game).kind, 'slap');
	frame(game, 12.08);
	assert(!lordGesture(game).prev);
	frame(game, 13.35);
	assert.equal(lordGesture(game).kind, 'slap');
	game.effect(['finph', 3, 1.4, 10, 20, 1, 1]);
	assert(!lordGesture(game));
});

test('Living: a late snapshot cue cannot replace the actual slap on the first recovery frame', async () => {
	const { figurePose } = await import('../public/js/lord-motion.js');
	const cast = { kind: 'slap', x: 10, y: 20, born: 833.433, duration: 1.2 };
	for (const rejoin of [false, true]) {
		const { game } = scene();
		game.ruleset = 'living';
		if (rejoin) game.onTele({ tm: 833.5, fx: [['warn', 10, 20, 170, 1.133, cast]] });
		snapshot(game, 833.5, [[...slap, cast], ['lcue', 'slap', 10, 20]]);
		frame(game, 834.62);
		assert.equal(game.warns.length, 1);
		for (const tm of [834.64, 834.69, 834.71, 834.85]) {
			frame(game, tm);
			const pose = lordGesture(game);
			assert(Number.isFinite(figurePose(pose.cast).angle));
			assert.equal(pose.cast.born, cast.born);
			assert.equal(game.warns.length, 0);
		}
	}
});

test('Living: only vulnerability and stun use untargeted poses, even with late attack cues', () => {
	for (const [kind, event] of [['open2', ['lopen', 10, 20, 2.4, 260, 1.2]], ['crash', ['lcrash', 10, 20, 2.2]]]) {
		const { game } = scene();
		game.ruleset = 'living';
		snapshot(game, 10, [event, ...['bow', 'ebb', 'flood', 'slap'].map(cue => ['lcue', cue, 10, 20])]);
		assert.equal(lordGesture(game).cast.kind, kind);
		assert.equal(game.lordPoses.length, 1);
	}
});

test('Living: all gestures use fixed shoulders and reachable wrists', async () => {
	const { figurePose } = await import('../public/js/lord-motion.js');
	const kinds = ['clock', 'bow', 'double', 'shears', 'slap', 'crosscut', 'guillotine', 'trident', 'crown',
		'comet', 'eclipse', 'trap', 'chain', 'mark', 'undertow', 'ebb', 'flood', 'steps', 'guards', 'fan',
		'whirl', 'pincer', 'midnight', 'open2', 'crash', 'idle'];
	for (const kind of kinds) {
		const ev = kind === 'steps' ? ['bline', 0, 0, 400, 0, 60] : ['lcone', 0, 0, 1, 120, 260, 2.4];
		const duration = kind === 'whirl' ? 1.2 : 1.8;
		const motion = new Set();
		for (let i = 0; i < 220; i++) {
			const p = figurePose({ kind, t: i / 60, duration, ev }, true);
			for (const [a, b] of [[p.front, p.grip], [p.back, p.fore]]) {
				assert(Math.hypot(a.x - b.x, a.y - b.y) <= 31, kind);
			}
			assert(Math.abs(Math.hypot(p.front.x - p.back.x, p.front.y - p.back.y) - 16) < 1e-6);
			motion.add(Math.round(100 * p.grip.y));
		}
		assert(motion.size >= 12, kind);
	}
});

test('Living: reconnect restores a moving spiral without a new warning or shot', () => {
	const { game } = scene();
	game.ruleset = 'living';
	const pose = { born: 10, t: 1.7, life: 4.1, duration: 1.2, kind: 'whirl', x: 10, y: 20,
		ev: ['lwhirl', 10, 20, .8, 3, .873, 2.4, 200, 1.2] };
	game.onTele({ tm: 11.7, fx: [], pose });
	game.onSnapshot({ tm: 11.7 });
	frame(game, 12.5);
	assert.equal(lordGesture(game).cast.t, 2.5);
	assert.equal(game.lordWhirls.length + game.lordCasts.length + game.hostile.size, 0);
	frame(game, 14.2);
	assert(!lordGesture(game));
});

test('Living: simultaneous trap and fan use both hands and the later volley survives the throw', () => {
	const { game } = scene();
	game.ruleset = 'living';
	const cue = (kind, duration) => ({ kind, x: 10, y: 20, born: 10, duration });
	game.onSnapshot({ tm: 10, fx: [
		['ltrap', -90, 45, 70, 1.4, { ...cue('trap', 1.4), paired: true }],
		['lspk', 10, 20, .2, 16, 572, 1.2, cue('fan', 1.2)],
		['lspk', 10, 20, .4, 16, 572, 1.65, cue('fan', 1.65)],
	] });
	frame(game, 10.42);
	assert(lordGesture(game).flip);
	assert.equal(lordGesture(game).secondary.duration, 1.65);
	frame(game, 11.51);
	assert.equal(lordGesture(game).secondary.kind, 'fan');
	assert(lordGesture(game).flip);
	assert.equal(game.lordTraps.length, 0);
	frame(game, 11.84);
	assert.equal(lordGesture(game).secondary.kind, 'fan');
	assert(lordGesture(game).flip);
});

function contactScene({ ruleset = 'living', before = 80, after = 48, at = 10.035,
	tm = 10.1, events = [['hurt', 1], ['lcontact', 30, 42, at]], first = false, frozen = false } = {}) {
	const { game } = scene();
	game.me = 1;
	game.ruleset = ruleset;
	const packet = (time, hp, fx) => ({ tm: time, fin: [2, 30, 0, 0, 440, 440, 2, 0, 0],
		p: [[1, 30, 42, hp, 100, 1, 0, 100, hp <= 0 ? 1 : 0], [2, 50, 20, hp, 100, 1, 0, 100, 0]], fx });
	if (!first) {
		game.onSnapshot(packet(10, before, []));
		frame(game, 10);
	}
	game.frozen = frozen;
	game.onSnapshot(packet(tm, after, events));
	const snap = game.latest();
	return { game, snap, hp: id => displayHealth(game, snap, snap.pMap.get(id)) };
}

test('Living: HP, flash and contact meet on the same display frame without delaying server state', () => {
	const { game, snap, hp } = contactScene();
	assert.equal(snap.pMap.get(1)[3], 48);
	frame(game, 10.034);
	assert.equal(hp(1), 80);
	assert.equal(hp(2), 48); // no Lord impact for this hero
	assert.equal(game.hurtFlash, 0);
	assert.equal(game.lordCasts.length, 0);
	frame(game, 10.035);
	assert.equal(hp(1), 48);
	assert.equal(game.hurtFlash, 1);
	assert.deepEqual(game.lordCasts.map(c => [c.kind, c.x, c.y, c.born]), [['contact', 30, 42, 10.035]]);
	game.hurtFlash = 0;
	frame(game, 10.1);
	assert.equal(game.hurtFlash, 0);
	assert.equal(game.lordCasts.length, 1);
	frame(game, 10.3);
	assert.equal(game.lordCasts.length, 0);
});

test('Living: simultaneous player rows use their own times, and other events keep their snapshot', () => {
	const events = [['hurt', 2], ['lcontact', 50, 20, 10.01], ['hurt', 1], ['lcontact', 30, 42, 10.06], ['warn', 1, 2, 18, .8]];
	const { game, hp } = contactScene({ events });
	frame(game, 10.04);
	assert.deepEqual([hp(1), hp(2), game.hurtFlash, game.warns.length], [80, 48, 0, 0]);
	frame(game, 10.07);
	assert.deepEqual([hp(1), hp(2), game.hurtFlash, game.warns.length], [48, 48, 1, 0]);
	frame(game, 10.11);
	assert.deepEqual([game.lordCasts.length, game.warns.length, events.length], [2, 1, 5]);
});

test('Living: no old HP on death, first snapshot, pause, recovery, stale or unrelated damage', () => {
	for (const options of [{ after: 0 }, { first: true }, { frozen: true }, { ruleset: 'classic' },
		{ tm: 10.5 }, { at: 9.2 }, { at: 10.7 }, { events: [['hurt', 1]] }, { events: [['lcontact', 30, 42, 10.035]] },
		{ events: [['hurt', 1], ['lcontact', 30, 42, 10.035], ['hurt', 1]] }, { after: 85 }]) {
		const { game, hp } = contactScene(options);
		frame(game, 10.02);
		assert.equal(hp(1), options.after ?? 48, JSON.stringify(options));
	}
	const { game, snap, hp } = contactScene();
	frame(game, 10.01);
	game.awaitingSnapshot = true;
	assert.equal(hp(1), 48);
	game.awaitingSnapshot = false;
	snap.at -= .2;
	assert.equal(hp(1), 48);
});

test('Living: a late frame consumes the hit once, including a contact rounded past the packet time', () => {
	const { game, snap, hp } = contactScene({ at: 10.103 });
	frame(game, 10.05);
	assert.equal(hp(1), 80);
	frame(game, 10.1);
	assert.equal(hp(1), 48);
	assert.equal(game.lordCasts.length, 1);
	game.onSnapshot({ tm: 10.1, p: snap.p, fx: [['hurt', 1], ['lcontact', 30, 42, 10.103]] });
	frame(game, 10.15);
	assert.equal(game.lordCasts.length, 1);
	frame(game, 11);
	assert.equal(game.lordCasts.length, 0);
});

test('Living: a following snapshot cannot move HUD health ahead of the same visible impact', () => {
	const { game, snap } = contactScene({ at: 10.095 });
	frame(game, 10.068);
	game.onSnapshot({ tm: 10.2, p: snap.p, fin: snap.fin });
	const read = s => displayHealth(game, s, s.pMap.get(1));
	frame(game, 10.08557);
	assert.equal(game.latest().pMap.get(1)[3], 48);
	assert.deepEqual([read(game.latest()), read(snap), game.hurtFlash, game.lordCasts.length], [80, 80, 0, 0]);
	frame(game, 10.10261);
	assert.deepEqual([read(game.latest()), read(snap), game.hurtFlash, game.lordCasts.length], [48, 48, 1, 1]);
	game.hurtFlash = 0;
	frame(game, 10.2);
	assert.deepEqual([game.hurtFlash, game.lordCasts.length], [0, 1]);
});

test('Living: a newer packet cannot restart the hold or mask a heal, hit, max HP change, fall or pause', () => {
	for (const [health, max, st] of [[61, 100, 0], [20, 100, 0], [48, 110, 0], [0, 100, 1], [48, 100, 1]]) {
		const { game, snap } = contactScene({ at: 10.095 });
		game.onSnapshot({ tm: 10.2, fin: snap.fin, p: [[1, 30, 42, health, max, 1, 0, 100, st]] });
		frame(game, 10.08557);
		assert.equal(displayHealth(game, game.latest(), game.latest().pMap.get(1)), health);
		assert.equal(displayHealth(game, snap, snap.pMap.get(1)), 48);
	}
	for (const pause of [false, true]) {
		const { game, snap } = contactScene({ at: 10.095 });
		game.onSnapshot({ tm: 10.2, p: snap.p, fin: snap.fin });
		frame(game, 10.08557);
		if (pause) game.setPause(true, true);
		else snap.at -= .2;
		assert.equal(displayHealth(game, game.latest(), game.latest().pMap.get(1)), 48);
	}
});

test('Living: a sub-millisecond render lead does not advance the HP and flash before the crest', () => {
	const { game, hp } = contactScene({ at: 10.1 });
	frame(game, 10.0996);
	assert.deepEqual([hp(1), game.hurtFlash, game.lordCasts.length], [80, 0, 0]);
	frame(game, 10.1);
	assert.deepEqual([hp(1), game.hurtFlash, game.lordCasts.length], [48, 1, 1]);
});

for (const ruleset of ['pve', 'living']) {
	test(ruleset + ': ядро на застёжке следует снимку при входе, паузе и смене окна', () => {
		const { game, draw, renderer } = scene();
		game.ruleset = ruleset;
		const push = (tm, left, radius, heart, fx = []) => game.onSnapshot({
			tm, e: [21, boss, 10, 20, 90, 0], fin: [2, 30, 0, 0, 440, 440, 3, left, radius, heart], fx,
		});
		for (const lite of [false, true]) {
			renderer.lite = lite;
			game.begin({ ruleset, players: [] });
			// Первый ключ в середине последнего окна приходит без события открытия.
			push(10, 1, 0, 1);
			frame(game, 10);
			assert.equal(lordGesture(game).t, 1.5);
			assert.deepEqual(draw(1).slice(0, 2), ['lord_heart', 40]);
			assert.equal(draw(-1)[0], 'lord_heart-left');
			game.setPause(true, true);
			game.updateEffects(4);
			assert.equal(lordGesture(game).t, 1.5);
			assert.deepEqual(draw(1).slice(0, 2), ['lord_heart', 40]);
			game.setPause(false);

			push(11, 0, 0, 0);
			frame(game, 11);
			assert.equal(draw(1)[0], 'boss');
			push(12, 1.2, 260, 1);
			frame(game, 12);
			const disc = ruleset === 'living' ? [...slap, { kind: 'slap', x: 10, y: 20, born: 13.2, duration: 1.2 }] : slap;
			push(13.2, 0, 0, 0, [disc, ['lcue', 'slap', 10, 20]]);
			frame(game, 13.19);
			assert.equal(draw(1)[0], 'lord_heart');
			frame(game, 13.2);
			assert.deepEqual(draw(1).slice(0, 2), ['lord_heart', 20]);
			assert.equal(game.warns.length, 1);

			push(15, .6, 260, 1);
			frame(game, 15);
			assert.equal(draw(1)[0], 'lord_heart');
			push(15.1, 0, 0, 0, [['finph', 3, 1.4, 10, 20]]);
			frame(game, 15.1);
			assert.equal(draw(1)[0], 'boss');
			game.begin({ ruleset, players: [] });
			push(20, 1, 0, 0); // F5 за секунду до конца оглушения.
			frame(game, 20);
			assert.equal(draw(1)[0], 'boss');
			push(21, .5, 260, 1); // Вход посреди обычного окна, без lopen.
			frame(game, 21);
			assert.deepEqual(draw(1).slice(0, 2), ['lord_heart', 40]);
			game.stop();
			assert.equal(draw(1)[0], 'boss');
		}
	});
}

test('Камень C следует кадру, опоре и отражению позы, включая остаток замаха после входа', () => {
	const { game, renderer } = scene();
	game.onSnapshot({ tm: 12, fin: [2, 30, 0, 0, 440, 440, 1, 0, 0, 0] });
	const poses = {
		open2: [[123, 96, 0], [121, 96, 1], [120, 96, 2], [121, 96, 2]],
		slap: [[121, 94, 1], [119, 94, 0], null, null],
	};
	for (const [kind, frames] of Object.entries(poses)) {
		for (const [frame, clasp] of frames.entries()) for (const flip of [false, true]) {
			const calls = [];
			const ctx = { drawImage(...args) { calls.push(args); } };
			renderer.drawLordPose(ctx, { kind, t: 0, offset: frame / 6, heart: kind === 'open2', flip }, 0, 0, 40, 0);
			const side = flip ? '-left' : '';
			const expected = [['lord_' + kind + side, 192 * frame, 0, 192, 192, -48, -58, 96, 96]];
			if (clasp) {
				const [x, y, cell] = clasp;
				expected.push(['lord_heart' + side, cell * 20, 0, 20, 20,
					((flip ? 192 - x : x) - 96) / 2 - 5, (y - 116) / 2 - 5, 10, 10]);
			}
			assert.deepEqual(calls, expected);
		}
	}
});
