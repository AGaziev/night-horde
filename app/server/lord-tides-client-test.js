// #218: the Lord signals the direction of the tide and slumps at the wall.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { test } from 'node:test';

const hooks = registerHooks({
	resolve(id, context, next) {
		return next(id.startsWith('/shared/') ? new URL('../public' + id, import.meta.url).href : id, context);
	},
});
const { Game } = await import('../public/js/game.js');
const { Renderer } = await import('../public/js/render.js');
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

test('rejoin resumes a tide, including its age, but not other discs or a final opening', () => {
	const { game, draw } = scene();
	game.onTele({ fx: [['warn', 10, 20, 210, 1]] });
	assert.deepEqual(draw().slice(0, 2), ['lord_ebb', 192]);
	game.clearTelegraphs();
	game.onTele({ fx: [['warn', 10, 20, 170, 0.1], ['warn', 100, 100, 100, 1]] });
	assert.equal(draw()[0], 'boss');
	game.onTele({ fx: [['lring', 10, 20, 190, 480, 0.5]] });
	assert.deepEqual(draw().slice(0, 2), ['lord_flood', 576]);
	game.clearTelegraphs();
	game.effect(['lopen', 10, 20, 2.5, 0, 2.5]);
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

test('stacked hits fade over the gesture only, including crits, until the sheet goes away', async () => {
	const { ENEMY_TYPES } = await import('../public/shared/content.js');
	const boss = ENEMY_TYPES.indexOf('boss');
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
