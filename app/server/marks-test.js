import assert from 'node:assert/strict';
import { Room, Hub } from './game.js';
import { MARKS, MARK_INDEX } from '../public/shared/marks.js';

// Team marks (#22): a quick command puts a mark at the author's hero, lives MARKS.life seconds,
// one per player per MARKS.cooldown, and reaches only the members of the author's room.
function setup(n = 2) {
	const sent = [];
	const r = new Room('MARKS', (pid, msg) => sent.push({ pid, msg }));
	r.setMode('lunch');
	for (let i = 1; i <= n; i++) r.addPlayer(i, 'P' + i, 'knight');
	r.start();
	r.spawn = () => {};
	r.enemies = [];
	r.time = 100;
	return { r, sent, hs: [...r.heroes.values()] };
}
const row = (r, pid) => (r.snapshot().mk ?? []).find((m) => m[0] === pid);

assert.deepEqual(MARKS.list.map((m) => m.id), ['here', 'help', 'gather']);
assert.ok(MARKS.life > 0 && MARKS.cooldown > 0);

{
	const { r, hs } = setup();
	hs[0].x = 123.4; hs[0].y = -56.6;
	r.handle(1, { t: 'mark', kind: 'help', x: 9999, y: 9999 });
	const m = row(r, 1);
	assert.ok(m, 'mark appears in the snapshot');
	assert.deepEqual(m.slice(0, 4), [1, MARK_INDEX.get('help'), 123, -57], 'position comes from the hero, not the client');
	assert.equal(m[4], 100 + MARKS.life);
	assert.equal(m[5], 100 + MARKS.cooldown);
	assert.equal(r.snapshot().p[0].length, 15, 'player rows keep their width');

	// Rate limit: repeats before the cooldown are ignored, even a flood in one tick.
	hs[0].x = 500;
	for (let i = 0; i < 30; i++) r.handle(1, { t: 'mark', kind: 'here' });
	assert.equal((r.snapshot().mk ?? []).filter((x) => x[0] === 1).length, 1);
	assert.equal(row(r, 1)[1], MARK_INDEX.get('help'), 'flood does not replace the live mark');
	r.time = 100 + MARKS.cooldown - 0.01;
	r.handle(1, { t: 'mark', kind: 'here' });
	assert.equal(row(r, 1)[1], MARK_INDEX.get('help'));
	r.time = 100 + MARKS.cooldown + 1e-6;
	r.handle(1, { t: 'mark', kind: 'here' });
	assert.deepEqual(row(r, 1).slice(0, 3), [1, MARK_INDEX.get('here'), 500], 'accepted after the cooldown');

	// Expiry: the row leaves the snapshot once both the mark and the cooldown are over.
	r.time += Math.max(MARKS.life, MARKS.cooldown) + 0.1;
	assert.equal(row(r, 1), undefined);
	assert.equal(r.snapshot().mk, undefined, 'no field without marks');
}

{
	const { r, hs } = setup(3);
	for (const bad of [{ t: 'mark' }, { t: 'mark', kind: 'nope' }, { t: 'mark', kind: 0 }, { t: 'mark', kind: ['here'] }, { t: 'mark', kind: '__proto__' }, { t: 'mark', kind: 'toString' }]) r.handle(1, bad);
	assert.equal(r.snapshot().mk, undefined, 'unknown kinds are ignored');
	// A downed hero can still call for help: that is the main use.
	hs[1].st = 1; hs[1].hp = 0;
	r.handle(2, { t: 'mark', kind: 'help' });
	assert.ok(row(r, 2));
	// Leaving the room removes the mark; a new run starts clean.
	r.removePlayer(2);
	assert.equal(row(r, 2), undefined);
	r.handle(1, { t: 'mark', kind: 'here' });
	assert.ok(row(r, 1));
	r.toLobby();
	r.handle(1, { t: 'mark', kind: 'here' });
	r.start();
	r.time = 0;
	assert.equal(r.snapshot().mk, undefined, 'marks do not survive into the next run and are refused in the lobby');
}

{
	// Solo run: nobody to coordinate with.
	const { r } = setup(1);
	r.handle(1, { t: 'mark', kind: 'here' });
	assert.equal(r.snapshot().mk, undefined);
}

{
	// Delivery: only the author's room sees the mark (two rooms through the hub).
	const sent = [];
	const hub = new Hub((pid, msg) => sent.push({ pid, msg }));
	for (let i = 1; i <= 4; i++) hub.addPlayer(i, 'P' + i);
	hub.handle(1, { t: 'create', hero: 'knight' });
	const a = hub.players.get(1).room;
	hub.handle(2, { t: 'join', code: a.code, hero: 'witch' });
	hub.handle(3, { t: 'create', hero: 'knight' });
	const b = hub.players.get(3).room;
	hub.handle(4, { t: 'join', code: b.code, hero: 'witch' });
	for (const room of [a, b]) { room.start(); room.spawn = () => {}; room.enemies = []; room.time = 50; }
	sent.length = 0;
	hub.handle(1, { t: 'mark', kind: 'gather' });
	a.snapshot();
	b.snapshot();
	const got = (pid) => sent.filter((s) => s.pid === pid && s.msg.t === 's' && Array.isArray(s.msg.mk));
	assert.equal(got(1).length, 1);
	assert.equal(got(2).length, 1, 'teammate receives the mark');
	assert.deepEqual(got(2)[0].msg.mk[0].slice(0, 2), [1, MARK_INDEX.get('gather')]);
	assert.equal(got(3).length + got(4).length, 0, 'another room never sees it');
	// A player of another room cannot place a mark into this one.
	hub.handle(3, { t: 'mark', kind: 'here' });
	assert.equal((a.snapshot().mk ?? []).some((m) => m[0] === 3), false);
}

console.log('Team marks: server position, kinds, rate limit, expiry, downed hero, solo, run reset, room-only delivery: OK');
