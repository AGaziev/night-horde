import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ProgressStore, playerKey, progressMsg } from './storage.js';
import { Room } from './game.js';

const uid = '157';
const key = playerKey(uid);
const look = (id, from) => ({ t: 'cos', id, from });
const member = { role: 'hero', uid };
const room = { state: 'lobby', members: new Map([[1, member]]) };

test('portal selection is explicit, guarded by membership and previous value, independent of migration', async () => {
	let raw = JSON.stringify({ schema: 1, uid, ach: { revives: 10, wins: 0, bosses: 4 } });
	let read = false, write = false, now = 100000;
	const backend = {
		async get() { if (!read) throw Error(); return raw; },
		async put(k, text) { assert.equal(k, key); if (!write) throw Error(); raw = text; },
	};
	const store = new ProgressStore({ backend, now: () => now, log: {} });
	const pick = (msg, where = room, pid = 1) => store.chooseCos(uid, msg, where, pid);
	const loading = store.retain(uid);
	assert.ok(pick(look('keeper', null)));
	await loading;
	assert.ok(pick(look('keeper', null)));
	read = true;
	now += 60000;
	const rec = await store.load(uid);
	assert.equal(rec.cos, null);
	assert.ok(pick(look('dawn', null)));
	assert.ok(pick(look('hunter', null)));
	store.migrate(uid, { ach: { wins: 1, bosses: 5 }, cos: 'keeper' });
	assert.equal(rec.cos, null);
	for (const state of ['play', 'over']) assert.ok(pick(look('keeper', null), { ...room, state }));
	assert.ok(pick(look('keeper', null), room, 2));
	assert.ok(pick(look('keeper', null), { ...room, members: new Map([[1, { ...member, uid: '158' }]]) }));
	member.role = 'director';
	assert.ok(pick(look('keeper', null)));
	member.role = 'hero';
	assert.equal(rec.cos, null);
	assert.equal(pick(look('keeper', null)), null);
	for (const id of [undefined, 'unknown', {}, 0]) assert.ok(pick(look(id, 'keeper')));
	assert.equal(rec.cos, 'keeper');
	assert.equal(pick(look(null, 'keeper')), null);
	for (const from of ['keeper', false, {}, 0, '']) assert.ok(pick(look('keeper', from)));
	assert.match(pick({ t: 'cos', id: 'keeper' }), /обновите/i);
	assert.equal(rec.cos, null);
	assert.equal(pick(look('hunter', null)), null);
	await store.flush();
	assert.equal(progressMsg(store, rec).cosSave, 'retry');
	write = true;
	now += 60000;
	await Promise.all(store.tick());
	assert.equal(JSON.parse(raw).cos, 'hunter');
	assert.equal(pick(look(null, 'hunter')), null);
	await store.flush();
	assert.equal(progressMsg(store, rec).cosSave, undefined);
	const restored = await new ProgressStore({ backend }).retain(uid);
	assert.equal(restored.cos, null);
	assert.equal(restored.ach.revives, 10);
	assert.equal(restored.ach.bosses, 5);
});

test('start, catch-up, resync and results use the actual hero, even when the profile changes', () => {
	const sent = [];
	const r = new Room('ABCD', (pid, m) => sent.push(m));
	r.addPlayer(7, 'Аня', 'knight', null, uid, 'keeper');
	r.start();
	r.members.get(7).cos = null;
	assert.equal(r.startMsg().players[0].cos, 'keeper');
	r.time = 60;
	r.beginLateJoin(11, 'Вика', 'witch', null, '158', 'hunter');
	r.members.get(11).cos = 'dawn';
	const late = sent.find(m => m.t === 'late-joined' && m.arena);
	assert.equal(late?.cos, 'hunter');
	assert.deepEqual(r.startMsg().players.map(p => p.cos), ['keeper', 'hunter']);
	r.finish(false);
	for (const s of r.overMsg.stats) {
		assert.equal(s.cos, s.pid === 7 ? 'keeper' : 'hunter');
		assert.equal(s.color, r.members.get(s.pid).color);
	}
});

test('stored choice survives lower totals, removal survives an old command and the next read', async () => {
	let raw = JSON.stringify({ schema: 1, uid, ach: { revives: 9 }, cos: 'keeper' });
	const backend = { async get() { return raw; }, async put(_, text) { raw = text; } };
	const store = new ProgressStore({ backend });
	const rec = await store.retain(uid);
	const pick = msg => store.chooseCos(uid, msg, room, 1);
	assert.equal(pick({ id: 'keeper' }), null);
	assert.equal(rec.cos, 'keeper');
	assert.equal(pick(look(null, 'keeper')), null);
	assert.ok(pick({ id: 'keeper' }));
	assert.ok(pick(look('keeper', null)));
	store.migrate(uid, { ach: { revives: 10, lordHeroes: 255 }, duos: ['thunderslash'], hat: 'crown' });
	assert.ok(pick({ id: 'keeper' }));
	store.migrate(uid, { cos: 'keeper' });
	await store.flush();
	const restored = await new ProgressStore({ backend }).retain(uid);
	assert.equal(restored.cos, null);
	assert.equal(restored.hat, 'crown');
	assert.deepEqual(restored.duos, ['thunderslash']);
	assert.equal(restored.ach.revives, 10);
});

test('completing an older write does not confirm a newer choice', async () => {
	let resolve, raw;
	const backend = {
		async get() { return JSON.stringify({ schema: 1, uid, ach: { wins: 1 } }); },
		put(_, text) { return new Promise(done => { resolve = () => { raw = text; done(); }; }); },
	};
	const store = new ProgressStore({ backend });
	const rec = await store.retain(uid);
	assert.equal(store.chooseCos(uid, look('dawn', null), room, 1), null);
	const [first] = store.tick();
	assert.equal(store.chooseCos(uid, look(null, 'dawn'), room, 1), null);
	resolve();
	await first;
	assert.equal(JSON.parse(raw).cos, 'dawn');
	assert.equal(rec.cos, null);
	assert.equal(progressMsg(store, rec).cosSave, 'pending');
	const second = store.flush();
	resolve();
	await second;
	assert.equal(JSON.parse(raw).cos, null);
	assert.equal(progressMsg(store, rec).cosSave, undefined);
});

test('an outfit stays on the draft hero, not on the pending notification', () => {
	const sent = [];
	const r = new Room('LATE', (_, msg) => sent.push(msg));
	r.addPlayer(7, 'Аня', 'knight');
	r.start();
	r.heroes.get(7).level = 10;
	r.time = 60;
	r.beginLateJoin(11, 'Вика', 'witch', null, '158', 'dawn');
	const draft = r.lateDrafts.get(11);
	assert.equal(draft.cos, 'dawn');
	assert.equal('cos' in sent.find(m => m.t === 'late-joined'), false);
	r.members.get(11).cos = null;
	r.resync(11);
	r.admitLate(draft);
	assert.equal(sent.find(m => m.t === 'late-joined' && m.arena).cos, 'dawn');
	assert.equal(r.startMsg().players.find(p => p.pid === 11).cos, 'dawn');
	assert.equal(r.lobbyMsg().players.find(p => p.pid === 11).cos, null);
});
