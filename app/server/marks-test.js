import assert from 'node:assert/strict';
import { Room, Hub } from './game.js';
import { MARKS, MARK_INDEX } from '../public/shared/marks.js';
import { SnapshotDecoder } from '../public/js/snapshot-codec.js';
import { clientProto, PROTO } from './snapshot-codec.js';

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

{
	// #135 the Horde: heroes mark like in co-op; the director (host, not a hero) neither marks nor receives marks.
	const wire = [];
	const hub = new Hub((pid, msg, json) => { if (msg.t === 's') wire.push({ pid, msg, json }); });
	for (let i = 1; i <= 4; i++) hub.addPlayer(i, 'P' + i, 'horde-marks-' + i);
	hub.handle(1, { t: 'create', hero: 'ranger', ruleset: 'horde' });
	const room = hub.players.get(1).room;
	for (let i = 2; i <= 3; i++) hub.handle(i, { t: 'join', code: room.code, hero: 'ranger' });
	hub.handle(1, { t: 'start' });
	assert.equal(room.isHorde, true);
	assert.equal(room.directorPid, 1);
	assert.equal(room.heroes.has(1), false, 'director is not a hero');
	room.spawn = () => {}; room.time = 40;
	hub.handle(1, { t: 'mark', kind: 'gather' });
	assert.equal(room.snapshot().mk, undefined, 'director cannot place a mark');
	hub.handle(2, { t: 'mark', kind: 'help' });
	assert.deepEqual(room.snapshot().mk.map((m) => m.slice(0, 2)), [[2, MARK_INDEX.get('help')]], 'a Horde hero marks');
	// Same rate limit as co-op.
	hub.handle(2, { t: 'mark', kind: 'here' });
	assert.equal(room.snapshot().mk[0][1], MARK_INDEX.get('help'));
	// Delivery: heroes get mk, the director gets every frame (key and delta) without it.
	const director = new SnapshotDecoder(), hero = new SnapshotDecoder();
	wire.length = 0;
	room.needKey.add(1); room.needKey.add(3);
	for (let i = 0; i < 3; i++) { room.time += 0.05; room.snapshot(); }
	const of = (pid) => wire.filter((w) => w.pid === pid);
	assert.equal(of(1).length, 3);
	assert.equal(JSON.parse(of(1)[0].json).K, 1, 'the director key frame is covered');
	for (const w of of(1)) {
		assert.equal(w.msg.mk, undefined);
		assert.equal('mk' in JSON.parse(w.json), false);
		const frame = director.decode(JSON.parse(w.json));
		assert.equal(frame.mk, undefined);
		assert.ok(Number.isFinite(frame.tm) && Array.isArray(frame.p), 'director still gets the snapshot');
	}
	for (const w of of(3)) assert.deepEqual(hero.decode(JSON.parse(w.json)).mk.map((m) => m[0]), [2], 'teammate receives the mark');
	assert.ok(of(2).every((w) => Array.isArray(w.msg.mk)));
	// An older client in the director seat gets the plain snapshot without marks too.
	clientProto.set(1, PROTO - 1);
	wire.length = 0; room.time += 0.05; room.snapshot();
	clientProto.delete(1);
	assert.equal('mk' in JSON.parse(of(1)[0].json), false, 'legacy director frame has no marks');
	// A lone Horde hero has nobody to call.
	room.removePlayer(3);
	room.time += MARKS.cooldown + MARKS.life + 1;
	hub.handle(2, { t: 'mark', kind: 'here' });
	assert.equal(room.snapshot().mk, undefined, 'one hero left: no marks');
}

console.log('Team marks: server position, kinds, rate limit, expiry, downed hero, solo, run reset, room-only delivery, Horde heroes yes / director no: OK');
