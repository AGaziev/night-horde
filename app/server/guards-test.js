// #42: one summon in the first combo of phase II, at simulation frequency.
import assert from 'node:assert/strict';
import { Room } from './game.js';
import { TICK_HZ } from '../public/shared/content.js';
import { clientProto, PROTO } from './snapshot-codec.js';

function scene(n = 2, mode = 'lunch') {
	const r = new Room('GATE', () => {});
	r.setMode(mode);
	for (let i = 1; i <= n; i++) r.addPlayer(i, 'P' + i, i === 1 ? 'smith' : 'witch');
	r.start();
	const hs = [...r.heroes.values()];
	r.startFinale(hs);
	r.time = r.finPlan.lord + 12;
	const l = r.finaleLord(hs, 4);
	r.lordPhase(l, 2);
	Object.assign(l, { x: r.fin.cx, y: r.fin.cy, atkAt: 0, immuneT: 0 });
	for (const [i, h] of hs.entries()) Object.assign(h, { x: l.x + 110, y: l.y + 176 * i, iframes: 0 });
	function start() { r.lordDuelTick(l, hs[0], 110, 1 / TICK_HZ); }
	function ticks(n) {
		while (n--) {
			r.tickNo++;
			r.time += 1 / TICK_HZ;
			r.updateWaltz(1 / TICK_HZ);
			r.updateTimers();
		}
	}
	return { r, l, hs, start, ticks };
}
for (const mode of ['night', 'lunch']) for (const n of [2, 3, 4, 5, 6, 7, 8]) {
	const { r, l, start, ticks, hs: [a, b] } = scene(n, mode);
	start();
	assert.deepEqual(l.combo, [['guards'], ['flood']]);
	const gd = r.snapshot().gd;
	assert.deepEqual(gd.slice(2), [l.x - 150, l.y, l.x + 150, l.y, 60, 36]);
	a.y += 90;
	ticks(35);
	assert.equal(r.snapshot().gd[7], 1);
	ticks(1);
	assert.equal(a.dawnN, 1);
	assert.equal(a.hp, a.maxHp);
	assert.equal(r.snapshot().gd[7], 0);
	ticks(9);
	assert.equal(r.snapshot().gd, undefined);
	assert.equal(r.fin.hits[0].kind, 'flood');
	b.hp = 1;
	ticks(42);
	assert.equal(b.st, 1);
	assert.equal(l.bs, 'open');
	assert.equal(r.fin.shown, 1);
	assert.equal(r.fin.combos, 1);
	ticks(36);
	assert.equal(r.fin.hits[0].kind, 'slap');
	ticks(36);
	assert.equal(r.fin.hits.length, 0);
}

for (const [change, why] of [
	[({ hs }) => hs[1].offline = true, 'online'],
	[({ hs, l }) => hs[0].x = l.x, 'axis'],
	[({ hs, l }) => hs.forEach(h => h.x = l.x + 300), 'empty'],
	[({ r, l }) => l.x = r.fin.cx + r.fin.r - 248 + 0.01, 'wall'],
	[({ hs }) => hs[0].speed = 100, 'exit'],
	[({ r, hs: [h] }) => r.fin.pools.push({ x: h.x, y: h.y, until: r.time + 2 }), 'exit'],
	[({ r }) => r.time = r.runLength - 1, 'time'],
]) {
	const s = scene();
	if (why === 'wall') {
		s.l.x = s.r.fin.cx + s.r.fin.r - 248;
		for (const h of s.hs) h.x = s.l.x + 110;
	}
	change(s);
	s.start();
	assert.deepEqual(s.l.combo, [['ebb'], ['flood']], why);
	assert.equal(s.r.runLog.fin.guards.skip, why);
}
for (const change of [s => s.r.daily = {}, s => s.r.runLength = 100, s => s.r.fin.phase = 1]) {
	const s = scene();
	change(s);
	s.start();
	assert.equal(s.r.snapshot().gd, undefined);
}
for (const d of [73.99, 74, 74.01]) for (const end of [true, false]) {
	const { r, l, start, ticks, hs: [a, b] } = scene();
	start();
	a.x = l.x;
	a.y = l.y;
	b.x = l.x + (end ? 150 + d : 0);
	b.y = l.y + (end ? 0 : d);
	ticks(36);
	assert.equal(b.hp < b.maxHp, d < 74);
	assert.equal(a.hp < a.maxHp, true);
	assert.equal(r.runLog.fin.hit.guards, d < 74 ? 2 : 1);
}
for (const cancel of [s => s.r.lordPhase(s.l, 3), s => s.l.dead = true, s => s.l.ep++, s => s.l.bs = 'stun']) {
	const s = scene();
	s.start();
	cancel(s);
	s.ticks(46);
	assert.equal(s.r.snapshot().gd, undefined);
	assert.equal(s.hs[0].hp, s.hs[0].maxHp);
	assert.equal(s.r.fin.hits.length, 0);
}
{
	const r = new Room('OLD', () => {});
	r.addPlayer(1, 'A', 'smith');
	r.addPlayer(2, 'B', 'witch');
	clientProto.set(2, PROTO - 1);
	try { assert.equal(r.start(), false); } finally { clientProto.delete(2); }
}

{
	const { r, l, hs: [a, b], start } = scene();
	l.x = r.fin.cx + r.fin.r - 248;
	a.x = b.x = l.x + 110;
	start();
	assert.ok(r.fin.guards, 'exactly 84 between cap centre and movement limit');
}
{
	const { r, l, hs: [a, b], start } = scene();
	b.x = l.x;
	b.y = l.y + 110;
	r.heroes = new Map([[2, b], [1, a]]);
	start();
	assert.equal(r.fin.guards.a.x, l.x - 150, 'pid tie independent of insertion order');
}
{
	const { r, l, hs: [a, b], start, ticks } = scene();
	start();
	a.y += 90;
	ticks(1);
	b.y = l.y;
	ticks(1);
	a.y -= 90;
	a.ward = 1;
	ticks(34);
	const g = r.runLog.fin.guards;
	assert.deepEqual(g.exits, [[1, 1]]);
	assert.deepEqual(g.entries, [[2, 2], [1, 3]]);
	assert.deepEqual(g.hits, [1, 2]);
	assert.deepEqual(g.marks, []);
	assert.deepEqual(g.blocks, [1]);
	assert.equal(g.hp[0][0], 2);
	assert.equal(r.runLog.fin.taken.adds, 0);
}
{
	// A tab from v67 can still play alone. A current latecomer must not
	// silently turn that run into one with an invisible threat.
	const r = new Room('SOLO', () => {});
	r.addPlayer(1, 'A', 'smith');
	clientProto.set(1, PROTO - 1);
	try {
		r.start();
		assert.equal(r.state, 'play');
		assert.match(r.lateJoinError(2, null), /обновить/);
		assert.equal(r.requiresGuardProtocol(), false);
	} finally { clientProto.delete(1); }
	assert.equal(r.lateJoinError(2, null), null);
}
for (const announced of [false, true]) {
	const { r, start, ticks } = scene();
	assert.equal(r.requiresGuardProtocol(), true);
	if (announced) start();
	r.removePlayer(2);
	assert.equal(r.requiresGuardProtocol(), announced);
	if (!announced) start();
	assert.equal(!!r.snapshot().gd, announced);
	ticks(45);
	assert.equal(r.requiresGuardProtocol(), false);
}
console.log('Створ: timing, exits, fallback, cancellation and old page OK');
