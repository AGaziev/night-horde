// #691: the host leaves the results — the next one learns it at once and can return the room to the lobby.
// node server/results-host-test.js
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Hub } from './game.js';

function results({ ruleset } = {}) {
	const sent = [];
	const hub = new Hub((pid, msg) => sent.push({ pid, msg: structuredClone(msg) }));
	for (const pid of [1, 2, 3]) hub.addPlayer(pid, `P${pid}`, `results-host-${pid}`);
	hub.handle(1, { t: 'create', hero: 'ranger', ...(ruleset ? { ruleset } : {}) });
	const room = hub.players.get(1).room;
	for (const pid of [2, 3]) hub.handle(pid, { t: 'join', code: room.code, hero: 'ranger' });
	hub.handle(1, { t: 'start' });
	assert.equal(room.state, 'play');
	room.finish(false);
	sent.length = 0;
	const got = (pid, t) => sent.filter((s) => s.pid === pid && s.msg.t === t).map((s) => s.msg);
	return { hub, room, sent, got };
}

for (const ruleset of [undefined, 'horde']) test(`К1: everyone left on the results learns the new host (${ruleset ?? 'night'})`, () => {
	const { hub, room, got } = results({ ruleset });
	hub.handle(1, { t: 'leave' });
	assert.equal(room.state, 'over', 'the results stay');
	for (const pid of [2, 3]) assert.deepEqual(got(pid, 'host'), [{ t: 'host', host: 2 }]);
	assert.deepEqual(got(1, 'host'), [], 'the player who left is out of the room');
});

test('К1: a host whose session expired is replaced the same way', () => {
	const { hub, got } = results();
	hub.removePlayer(1);
	assert.deepEqual(got(2, 'host'), [{ t: 'host', host: 2 }]);
});

test('К1: the results repeated after a reconnect name the new host', () => {
	const { hub, got } = results();
	hub.handle(1, { t: 'leave' });
	hub.welcome(2);
	assert.equal(got(2, 'over').at(-1).host, 2);
});

test('К1: a guest leaving the results changes nothing for the others', () => {
	const { hub, sent } = results();
	hub.handle(3, { t: 'leave' });
	assert.deepEqual(sent.filter((s) => s.msg.t === 'host'), []);
});

test('К2: «Ещё раз» of the new host returns the room to the lobby, a guest still cannot', () => {
	const { hub, room, got } = results();
	hub.handle(1, { t: 'leave' });
	hub.handle(3, { t: 'again' });
	assert.equal(room.state, 'over');
	hub.handle(2, { t: 'again' });
	assert.equal(room.state, 'lobby');
	for (const pid of [2, 3]) {
		const lobby = got(pid, 'lobby').at(-1);
		assert.equal(lobby.host, 2);
		assert.deepEqual(lobby.players.map((p) => p.pid), [2, 3]);
	}
});
