import { disableEvents } from './test-support/events.js';
// #133 × #134: the two host settings are independent. For every pair (open × lateJoin) check who enters the lobby
// and who enters the running game: a stranger, an invited employee and a member reconnecting.
// node server/room-settings-combination-test.js
import assert from 'node:assert/strict';
import { Hub } from './game.js';
import { PROTO, clientProto } from './snapshot-codec.js';

const CLOSED = 'Комната закрыта хостом';
const LATE_OFF = 'Хост закрыл вход в идущий забег';

// Host 1 and member 2; 3 is a stranger, 4 is invited to this start (portal uid u4).
function setup(open, lateJoin, running) {
	const sent = [];
	const hub = new Hub((pid, msg) => sent.push([pid, msg]));
	hub.onRunEnd = () => new Map();
	for (const pid of [1, 2, 3, 4]) { hub.addPlayer(pid, 'P' + pid, 'u' + pid); clientProto.set(pid, PROTO); }
	hub.handle(1, { t: 'create', mode: 'night', hero: 'knight' });
	const room = hub.players.get(1).room;
	hub.handle(2, { t: 'join', code: room.code, hero: 'witch' });
	hub.handle(1, { t: 'room-open', open });
	hub.handle(1, { t: 'late-join', allow: lateJoin });
	assert.equal(room.open, open);
	assert.equal(room.lateJoin, lateJoin);
	assert.ok(hub.scheduleStart(room, 1, Date.now() + 60_000, { id: 'b', startsAt: 0, ids: ['u4'] }));
	if (running) {
		room.start();
		room.enemies.length = 0;
		disableEvents(room);
		room.spawn = () => {};
		room.time = 60;
		for (const h of room.heroes.values()) h.level = 10;
	}
	sent.length = 0;
	return { hub, room, sent };
}
const err = (sent, pid) => sent.filter(([p, m]) => p === pid && m.t === 'err').map(([, m]) => m.msg).at(-1) ?? null;

// Expected refusal (null = enters) for [stranger, invited] by open × lateJoin × where.
const cases = [
	// open, lateJoin, running, stranger, invited
	[true, true, false, null, null],
	[true, false, false, null, null], // #134 does not touch the lobby
	[false, true, false, CLOSED, null],
	[false, false, false, CLOSED, null],
	[true, true, true, null, null], // the #9 late entry
	[true, false, true, LATE_OFF, LATE_OFF],
	[false, true, true, CLOSED, null], // the invited employee may still come late into a closed room
	[false, false, true, CLOSED, LATE_OFF], // the closed room is named first
];
for (const [open, lateJoin, running, stranger, invited] of cases) {
	const label = `open=${open} lateJoin=${lateJoin} ${running ? 'run' : 'lobby'}`;
	for (const [pid, expected] of [[3, stranger], [4, invited]]) {
		const { hub, room, sent } = setup(open, lateJoin, running);
		hub.handle(pid, { t: 'join', code: room.code, hero: 'ranger' });
		assert.equal(err(sent, pid), expected, `${label}: player ${pid}`);
		assert.equal(hub.players.get(pid).room === room, expected === null, `${label}: player ${pid} ${expected ? 'stays out' : 'is in'}`);
	}
	// A member reconnecting into his own room is never refused.
	const { hub, room, sent } = setup(open, lateJoin, running);
	hub.handle(2, { t: 'join', code: room.code });
	assert.equal(err(sent, 2), null, `${label}: member reconnects`);
	assert.equal(hub.players.get(2).room, room);
	// Both flags reach the lobby message independently.
	room.toLobby();
	assert.deepEqual([room.lobbyMsg().open, room.lobbyMsg().lateJoin], [open, lateJoin], `${label}: lobby shows both`);
}

console.log('room settings (#133 × #134): 2×2 for lobby and run — stranger, invited employee and reconnecting member; closed named before late-off; flags independent in the lobby: OK');
