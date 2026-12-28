import { disableEvents } from './test-support/events.js';
import assert from 'node:assert/strict';
import { Room } from './game.js';
import { requestDash, stepMobility, dashShotDistance2 } from './mobility.js';
import { DASH } from '../public/shared/mobility.js';
import { PLAYER_RADIUS, HOSTILE_R, ENEMIES } from '../public/shared/content.js';

function action(r, pid, msg) { return requestDash(r, pid, { run: r.runLog.id, request: (r.heroes.get(pid).dashRequest ?? 0) + 1, expiresAt: Date.now() + 1500, ...msg }); }
function setup(n = 1, mode = 'night') {
	const sent = [], r = new Room('DASH', (pid, m) => sent.push({ pid, m }));
	r.setMode(mode);
	for (let i = 1; i <= n; i++) r.addPlayer(i, 'P' + i, 'ranger');
	r.start();
	const h = r.heroes.get(1); h.x = h.y = 0;
	return { r, h, sent };
}
for (const mode of ['night', 'lunch']) for (const n of [1, 2, 4, 8]) {
	const { r, h, sent } = setup(n, mode);
	action(r, 1, { x: 3, y: 4 });
	assert.equal(sent.at(-1).m.ok, true);
	assert.equal(h.iframes, 0, 'dash provides no protection');
	assert.equal(h.dashReadyAt, 2.8);
	for (let i = 0; i < 5; i++) { r.time += 1 / 30; stepMobility(r, 1 / 30); }
	assert.ok(Math.abs(Math.hypot(h.x, h.y) - DASH.distance) < 1e-6);
	assert.equal(h.dash, null);
	const x = h.x;
	r.onPos(1, { x: 0, y: 0 }); assert.equal(h.x, x, 'pre-dash position packets rejected');
	r.onPos(1, { x: x + 1, y: h.y, epoch: 1 }); assert.equal(h.x, x + 1);
	action(r, 1, { x: 1, y: 0 }); assert.equal(sent.at(-1).m.ok, false);
	r.time = 2.8; action(r, 1, { x: 1, y: 0 }); assert.equal(sent.at(-1).m.ok, true);
}
{
	const { r, h, sent } = setup();
	h.offline = true; action(r, 1, { x: 1, y: 0 });
	assert.equal(sent.at(-1).m.ok, false); h.offline = false;
	// #398: in solo an open offer pauses the run and that refuses the dash; in a group it does not (dash-offer-test.js).
	h.offer = [{}]; r.updateFrozen(); action(r, 1, { x: 1, y: 0 });
	assert.equal(sent.at(-1).m.ok, false); h.offer = null; r.updateFrozen();
	r.setPaused(true); action(r, 1, {}); assert.equal(sent.at(-1).m.ok, false);
	r.setPaused(false); action(r, 1, {});
	const before = h.dash.left; r.setPaused(true); r.tick(1);
	assert.equal(h.dash.left, before); assert.equal(r.time, 0, 'pause freezes travel and cooldown');
	r.setPaused(false);
	h.offer = [{}]; r.updateFrozen(); r.tick(1); assert.equal(r.time, 0);
}
{
	const { r, h } = setup();
	h.x = 99990; action(r, 1, { x: 1, y: 0 }); stepMobility(r, 1);
	assert.equal(h.x, 100000);
	h.dashReadyAt = 0; h.x = 80; h.y = 0; r.fin = { cx: 0, cy: 0, r: 100 };
	action(r, 1, { x: 1, y: 0 }); stepMobility(r, 1);
	assert.ok(h.x <= 100 - PLAYER_RADIUS + 1e-6, 'finale wall is solid');
}
{
	const { r, h } = setup();
	const e = r.spawnEnemy('skel', [h], 1);
	Object.assign(e, { x: 100, y: 0, speed: 0 });
	h.weapons.clear(); h.verb.off = true; const hp = h.hp;
	r.spawn = () => {}; r.breakAround = () => {}; disableEvents(r);
	action(r, 1, { x: 1, y: 0 });
	for (let i = 0; i < 5; i++) r.step(1 / 30);
	assert.equal(h.x, DASH.distance);
	assert.ok(h.hp < hp, 'crossing an enemy takes contact damage even when endpoint is clear');
}

for (const endY of [22, 30]) {
	const { r, h } = setup();
	const dt = 1 / 30, hp = h.hp, speed = ENEMIES.spitter.shotSpeed;
	h.verb.off = true;
	r.hostile.push({ id: 9002, x: 30, y: endY - speed * dt, vx: 0, vy: speed, life: 5, dmg: 9, from: 'spitter:shot' });
	action(r, 1, { x: 1, y: 0 }); stepMobility(r, dt);
	r.updateHostile(dt);
	assert.equal(h.hp, hp - (endY === 22 ? 9 : 0), 'moving shot crossing is hit; a nearby separated path stays clear');
	assert.equal(r.hostile.length, endY === 22 ? 0 : 1);
}
{
	// Travel ends halfway through the tick; the rest is a stationary hero.
	const h = { x: 20, y: 0, dashPath: { x: 0, y: 0, duration: 0.5 } };
	assert.equal(dashShotDistance2(h, 20, 30, 20, -10, 1), 0);
	assert.ok(dashShotDistance2(h, 60, 0, 45, 0, 1) > (PLAYER_RADIUS + HOSTILE_R) ** 2);
}
console.log('Mobility: bounded travel, authority, cooldown, pause, packet epochs and swept contact OK');

{
 const { r, h } = setup();
 const hp = h.hp;
 r.hostile.push({ id: 9001, x: 100, y: 0, vx: 0, vy: 0, life: 5, dmg: 9, r: 6, from: 'test' });
 action(r, 1, { x: 1, y: 0 }); stepMobility(r, 1);
 r.updateHostile(1 / 30);
 assert.equal(h.hp, hp - 9, 'dash cannot cross a projectile endpoint without damage');
 assert.equal(r.hostile.length, 0);
 assert.equal(r.snapshot().p[0].length, 16, 'mobility metadata does not change the player row');
 const before = h.moveEpoch;
 r.resync(1);
 assert.equal(h.moveEpoch, before, 'reconnect preserves the server-owned dash epoch');
}

{
	const { r, h, sent } = setup();
	r.fin = { cx: 0, cy: 0, r: 440 };
	const wall = r.fin.r - PLAYER_RADIUS;
	const starts = [];
	r.onDashStart = () => starts.push(r.time);
	for (const gap of [0, PLAYER_RADIUS, PLAYER_RADIUS + 1]) {
		h.x = wall - gap;
		action(r, 1, { x: 1, y: 0 });
		const charged = gap > PLAYER_RADIUS;
		assert.equal(sent.at(-1).m.cooldown, charged ? 2.8 : 0);
		assert.equal(starts.length, charged ? 1 : 0);
		stepMobility(r, DASH.duration);
		assert.equal(h.x, wall);
	}
	r.time = h.dashReadyAt;
	h.trap = { until: r.time + 2 };
	action(r, 1, { x: -1, y: 0 });
	assert.equal(sent.at(-1).m.ok, false);
	h.trap = null;
	action(r, 1, { x: -1, y: 0 });
	stepMobility(r, DASH.duration);
	assert.equal(h.x, wall - DASH.distance);
	assert.equal(starts.length, 2);
}

// Ближний и дальний шаг упыря. Замедление, корни и толчок действуют и при ускоренной погоне.
{
	const { r, h } = setup();
	const e = r.spawnEnemy('ghoul', [h], 1, [400, 0]);
	const dt = 1 / 30;
	const step = x => {
		e.x = x;
		r.moveEnemies(dt, [h]);
		return x - e.x;
	};
	const far = step(400), near = step(150);
	assert.ok(Math.abs(far - e.speed * dt) < 1e-9);
	assert.ok(Math.abs(near / far - 60 / 78) < 1e-9);
	e.slow = .35; e.slowT = 2;
	assert.ok(Math.abs(step(400) - far * .65) < 1e-9);
	r.root(e, 1, h);
	assert.equal(step(400), 0);
	const before = e.x;
	r.knock(e, 0, 0, 50);
	assert.equal(e.x, before + 50);
}

// Та же брешь в толпе и тот же замах щитом. Стоящий герой получает удар, рывок поперёк полосы спасает.
for (const escape of [false, true]) {
	const { r, h } = setup();
	r.spawn = () => {};
	r.breakAround = () => {};
	disableEvents(r);
	h.verb.off = true;
	h.weapons.clear();
	const shield = r.spawnEnemy('shield', [h], 1, [-170, 0]);
	shield.dcd = 0;
	const hp = h.hp;
	for (const [x,y] of [[0,-120],[130,-100],[155,50],[-160,125]]) r.spawnEnemy('ghoul', [h], 1, [x,y]);
	r.rebuildGrid();
	r.moveEnemies(1 / 30, [h]);
	const warn = r.fx.find(ev => ev[0] === 'bline');
	assert.equal(warn.at(-1), 1.2);
	assert.equal(warn[3] - warn[1], 252);
	for (let tick = 0; tick < 54; tick++) {
		if (escape && tick === 28) action(r, 1, { x: 0, y: 1 });
		r.step(1 / 30);
	}
	assert.ok(Math.abs(shield.x - 82) < 1e-8, 'щит останавливается на конце показанной полосы');
	if (escape) {
		assert.equal(h.y, DASH.distance);
		assert.equal(h.hp, hp);
	} else assert.ok(h.hp < hp);
}
