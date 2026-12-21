import assert from 'node:assert/strict';
import { HEROES, NO_TRAIT } from '../public/shared/content.js';
import { Room } from './game.js';

const heroes = Object.keys(HEROES);
for (const team of [heroes.slice(0, 4), heroes.slice(4)]) {
	const room = new Room('NONE', () => {}, { smithy: true });
	assert.equal(room.lobbyMsg().smithy, true);
	room.setRuleset('living');
	team.forEach((hero, i) => room.addPlayer(i + 1, hero, hero));
	assert.equal(room.smithy, false);
	assert.equal(room.lobbyMsg().smithy, undefined);
	assert(room.start());
	assert.equal(room.smithyClock, null);
	assert.equal(room.startMsg().smithy, undefined);
	assert.equal(room.heroes.size, 4);
	for (const h of room.heroes.values()) {
		assert.ok(!h.smithy, h.hero);
		assert.equal(h.verb, null, h.hero);
		assert.deepEqual(h.trait, NO_TRAIT);
		assert.equal(h.weapons.size, 1);
		room.hurtPlayer(h, 10);
		assert.ok(Math.abs(h.maxHp - h.hp - 8.9) < 1e-8, h.hero);
		h.dash = { x: 1, y: 0 };
		room.onDashStart(h);
		h.dash = null;
	}
	room.tick(1 / 30);
	assert.equal(room.puddles.length, 0);
	for (const row of room.snapshot().p) assert.deepEqual(row.slice(14, 16), [0, null]);
	room.finish(true);
	assert.ok(room.lastLog.team.every(h => !('verb' in h)));
	assert.ok(room.overMsg.stats.every(h => !h.verb));
}

const classic = new Room('GUARD', () => {});
classic.addPlayer(1, 'Guard', 'knight');
classic.addPlayer(2, 'Smith', 'smith');
assert(classic.start());
const [guard, smith] = classic.heroes.values();
assert.equal(smith.trait.dmgTaken, .9);
assert.equal(smith.trait.taunt, 250);
guard.verb.shield = 1;
assert.equal(classic.snapshot().p[0][14], 1);
classic.hurtPlayer(guard, 20);
assert.equal(guard.hp, guard.maxHp);
assert.equal(guard.verb.shield, 0);
classic.finish(true);
assert.ok(classic.lastLog.team.every(h => h.verb));
console.log('PASS all Living heroes without classic passive effects, classic shield and traits intact');

// A vertical aim has an explicit zero X component. The player marker must not
// point diagonally right or keep the direction of movement while firing.
import { registerHooks } from 'node:module';
const hooks = registerHooks({
	resolve(id, context, next) {
		return next(id.startsWith('/shared/') ? new URL('../public' + id, import.meta.url).href : id, context);
	},
});
const { Game } = await import('../public/js/game.js');
const { Renderer } = await import('../public/js/render.js');
hooks.deregister();
const game = new Game({});
const row = [1, 0, 0, 80, 100, 1, 0, 0, 0, 0, -1, 0, [], 0, 0, null];
const snap = { p: [row], pMap: new Map([[1, row]]) };
Object.assign(game, {
	ruleset: 'living', me: 1, running: true,
	view: { a: snap, b: snap, t: 1, et: 1, tm: 12 },
	local: { x: 0, y: 0, fx: -1, fy: 0 },
});
game.players.set(1, { pid: 1, hero: 'witch', name: 'Witch', color: '#fff' });
const ctx = { strokeText() {}, fillText() {}, fillRect() {} };
let facing, bars = 0, doubles = 0;
const renderer = Object.assign(Object.create(Renderer.prototype), {
	sprites: { ready: true, tinted: () => ({}) }, tmp: {},
	visible: () => true, heroMoving: () => true,
	drawHeroSprite: (_, sprite, x, y, color, fx, fy) => { facing = [fx, fy]; },
	drawVerbBar: () => bars++, drawWitchDouble: () => doubles++,
	drawWard() {}, drawHordeHeroStatus() {},
});
for (const aim of [{ x: 0, y: -1 }, { x: 1, y: 0 }, null]) {
	game.liveAim = aim;
	renderer.drawPlayers(ctx, game, 1);
	assert.deepEqual(facing, aim ? [aim.x, aim.y] : [-1, 0]);
}
assert.deepEqual([bars, doubles], [0, 0]);
game.ruleset = 'pve';
renderer.drawPlayers(ctx, game, 1);
assert.deepEqual([bars, doubles], [1, 1]);
console.log('PASS Living facing and passive-free HUD, classic gauge and witch unchanged');
