// #42: exact contacts sampled at 30 Hz, independent of the snapshot rate.
import assert from 'node:assert/strict';
import { Room } from './game.js';
import { TICK_HZ } from '../public/shared/content.js';
const dt = 1 / TICK_HZ;
function scene(n = 2, mode = 'lunch') {
	const r = new Room('SAVE', () => {});
	r.setMode(mode);
	for (let i = 1; i <= n; i++) r.addPlayer(i, 'P' + i, 'ranger');
	r.start();
	const hs = [...r.heroes.values()];
	r.startFinale(hs);
	r.time = r.finPlan.lord + 1;
	r.finaleLord(hs, r.bossAt.length - 1);
	const l = r.fin.lord;
	Object.assign(l, { x: r.fin.cx, y: r.fin.cy, immuneT: 0 });
	for (const h of hs) Object.assign(h, { x: l.x + 275, y: l.y, weapons: new Map() });
	r.downHero(hs[1], 'test');
	hs[1].x = l.x + 330;
	r.lordOpen(l, 'heart');
	function steps(count) {
		for (let i = 0; i < count; i++) {
			r.updateRevive(dt);
			r.tickNo++;
			r.time += dt;
		}
	}
	return { r, l, steps, hs };
}
for (const k of [0, 15, 17, 18, 21]) for (const d of [59, 59.99, 60, 60.01, 61, 500]) {
	const { r, steps, hs: [a, b] } = scene();
	a.x = b.x - 85;
	steps(k);
	a.x = b.x - d;
	steps(53);
	assert.equal(b.st, 1);
	steps(1);
	const saved = k < 18 && d < 60;
	assert.equal(!b.st, saved, 'distance ' + d + ', start ' + k);
	assert.equal(!!r.fin.rescueUsed, saved);
	if (saved) {
		assert.deepEqual([b.hp, b.iframes, b.rev, a.revives], [b.maxHp / 2, 1.5, 0, 1]);
		assert.equal(r.fx.filter(e => e[0] === 'up').length, 1);
		r.downHero(b, 'again');
		r.lordOpen(r.fin.lord, 'heart');
		steps(54);
		assert.equal(b.st, 1);
	}
}
for (const [hands, rev, camp, ticks, used] of [[1, 0, 1, 54, true], [2, 0, 1, 54, true],
	[3, 0, 1, 45, false], [1, 0, 2, 45, false], [1, 50, 1, 45, false], [1, 40, 1, 54, false]]) {
	const { r, steps, hs } = scene(hands + 1, 'night');
	hs[1].rev = rev;
	r.campMul = () => camp;
	steps(ticks - 1);
	assert.equal(hs[1].st, 1);
	steps(1);
	assert.equal(hs[1].st, 0);
	assert.equal(!!r.fin.rescueUsed, used);
	for (const h of hs) assert.equal(h.revives, h === hs[1] ? 0 : 1);
}
{
	const { r, steps, hs: [a, b, c] } = scene(3);
	c.x -= 100;
	steps(30);
	a.x -= 100;
	c.x += 100;
	steps(24);
	assert.deepEqual([a.revives, b.st, c.revives], [0, 0, 1]);
	assert.equal(r.fx.filter(e => e[0] === 'rhold').length, 1);
}
for (const offset of [0, 1]) {
	const { r, steps, hs: [a, b, c] } = scene(3);
	r.downHero(c, 'test');
	r.heroes.delete(3);
	c.pid = 10;
	c.x = b.x - offset;
	r.heroes = new Map([[10, c], [2, b], [1, a]]);
	steps(1);
	(offset ? b : c).x = a.x;
	steps(53);
	assert.equal((offset ? c : b).st, 0);
	assert.equal((offset ? b : c).st, 1);
}
for (const k of [17, 18]) {
	const { steps, hs: [a, b] } = scene();
	steps(k - 1);
	a.x -= 100;
	steps(1);
	a.x += 100;
	steps(54);
	assert.equal(b.st, k === 17 ? 0 : 1);
}
for (const cancel of [
	(r, l) => l.dead = true, r => r.fin.phase++, (r, l) => l.ep++, (r, l) => l.bs = 'stun',
	(r, l) => l.openKind = 'last', r => r.time = r.runLength, r => r.daily = {},
	(r, l, a) => a.offline = true, (r, l, a, b) => b.offline = true, r => r.state = 'over',
	(r, l, a, b) => { r.dawnRevive(); r.downHero(b, 'again'); },
]) {
	const { r, l, steps, hs: [a, b] } = scene();
	steps(53);
	cancel(r, l, a, b);
	steps(1);
	assert.equal(b.st, 1, String(cancel));
	assert.ok(!r.fin.rescueUsed);
}
{
	const { r, steps, hs: [a, b] } = scene();
	steps(53);
	r.dawnRevive();
	steps(1);
	assert.deepEqual([a.revives, b.st, !!r.fin.rescueUsed], [0, 0, false]);
}
for (const x of [245, 275]) {
	const { r, l, steps, hs: [a, b] } = scene();
	a.x = l.x + x;
	steps(15);
	assert.equal(r.hurtEnemy(l, 100, a), x === 245 ? 160 : 100);
	steps(15);
	a.x = b.x - 61;
	steps(15);
	assert.ok(Math.abs(b.rev - (x === 245 ? 0 : 25)) < 1e-6);
}

// Departure and reconnect cannot carry a hold across another fall or restore a spent rescue.
{
	const { r, steps, hs: [a, b, c] } = scene(3);
	c.x -= 100;
	steps(20);
	r.removePlayer(c.pid);
	steps(1);
	assert.equal(r.fin.hold.start, 0);
	r.setOffline(b.pid, true);
	assert.equal(r.rescueSnapshot(), undefined);
	r.setOffline(b.pid, false);
	steps(33);
	assert.equal(b.st, 1);
	r.dawnRevive();
	r.downHero(b, 'fresh');
	r.lordOpen(r.fin.lord, 'heart');
	steps(54);
	r.setOffline(b.pid, true);
	r.setOffline(b.pid, false);
	r.resync(a.pid);
	assert.deepEqual(r.snapshot().rs, [3]);
	assert.equal(a.revives, 1);
}
{
	const { r, steps, hs: [a, b] } = scene();
	steps(20);
	r.removePlayer(b.pid);
	assert.equal(r.rescueSnapshot(), undefined);
	assert.equal(r.fin.hold, null);
	assert.equal(a.revives, 0);
}
// A new contact can take over in the same tick when the previous target loses its last hand.
for (const k of [17, 18]) {
	const { r, steps, hs: [a, b, c] } = scene(3);
	r.downHero(c, 'test');
	c.x = a.x - 100;
	steps(k);
	a.x = c.x;
	steps(54);
	assert.equal(c.st, k === 17 ? 0 : 1);
	assert.equal(b.st, 1);
}
// The ordinary path remains available after the cutoff, in other openings and with the daily rules.
for (const kind of ['crash', 'last', 'daily']) {
	const { r, l, steps, hs: [a, b] } = scene();
	if (kind === 'daily') r.daily = {};
	else r.lordOpen(l, kind);
	steps(54);
	assert.equal(b.st, 1);
	steps(36);
	assert.equal(b.st, 0);
	assert.equal(a.revives, 1);
	assert.equal(r.fin.rescueUsed, false);
}
// The ray is checked earlier in Room.tick. A later manual success must not consume it.
{
	const { r, steps, hs: [a, b] } = scene();
	steps(54);
	assert.equal(r.fin.ray, false);
	assert.equal(b.st, 0);
	r.downHero(b, 'test');
	r.time += 3;
	r.lordPhase(r.fin.lord, 3);
	r.updateFinale(dt, [a]);
	assert.deepEqual([r.fin.ray, r.fin.revived, b.st, a.revives], [true, 1, 0, 1]);
}
