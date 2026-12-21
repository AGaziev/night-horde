import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';

const hooks = registerHooks({
	resolve(id, context, next) {
		return next(id.startsWith('/shared/') ? new URL('../public' + id, import.meta.url).href : id, context);
	},
});
const { Renderer } = await import('../public/js/render.js');
hooks.deregister();

const renderer = Object.create(Renderer.prototype);
const ground = { img: {}, cw: 64 };
const game = renderer.game = { running: true, ruleset: 'living', map: 'field' };
const requests = [];
let tiles = 0, pools = 0;
renderer.k = 1;
renderer.ox = renderer.oy = 0;
renderer.sprites = { ready: true, get(id) {
	requests.push(id);
	return id === 'ground' ? ground : null;
} };
renderer.mapArt = { drawMire() { pools++; } };
const ctx = {
	setTransform() {},
	drawImage(img) { assert.equal(img, ground.img); tiles++; },
};
function draw() {
	requests.length = 0;
	tiles = 0;
	renderer.drawGround(ctx, -1280, -720, 1280, 720);
	assert.ok(tiles > 0);
}

draw();
assert.deepEqual(requests, ['ground'], 'only the grass tile in Living');
assert.equal(pools, 0);
game.map = 'mire';
draw();
assert.deepEqual(requests, ['ground']);
assert.equal(pools, 1, 'keep terrain with a gameplay effect');
game.map = 'field';
game.ruleset = 'pve';
draw();
assert.ok(requests.some(id => id.startsWith('prop_')), 'regular PvE retains scenery');

game.ruleset = 'living';
renderer.sprites.ready = false;
let fills = 0;
renderer.drawGround({ beginPath() {}, rect() {}, fill() { fills++; } }, -640, -360, 640, 360);
assert.ok(fills, 'flat base terrain while the grass tile loads');
