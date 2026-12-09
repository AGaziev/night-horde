// #133: the host keeps the room open or closes it. A closed room takes no new players — not in the lobby,
// not into a running game — but keeps its members, and lets in the portal users the host invited to this start.
// node server/room-open-test.js
import assert from 'node:assert/strict';
import { Hub } from './game.js';
import { PROTO, clientProto } from './snapshot-codec.js';

function setup() {
	const sent = [];
	const hub = new Hub((pid, msg) => sent.push([pid, msg]));
	hub.onRunEnd = () => new Map();
	hub.addPlayer(1, 'Аня', 'u1');
	hub.addPlayer(2, 'Боря', 'u2');
	hub.addPlayer(3, 'Вика', 'u3');
	hub.addPlayer(4, 'Гоша', null);
	hub.handle(1, { t: 'create', mode: 'night', hero: 'knight' });
	const room = hub.players.get(1).room;
	hub.handle(2, { t: 'join', code: room.code, hero: 'witch' });
	sent.length = 0;
	return { hub, room, sent };
}
const to = (sent, pid, t) => sent.filter(([p, m]) => p === pid && m.t === t).map(([, m]) => m);
const last = (sent, pid, t) => to(sent, pid, t).at(-1);
const CLOSED = 'Комната закрыта хостом';

// --- 1. by default the room is open: the lobby, the list and an old client without the field see nothing new ---
{
	const { hub, room, sent } = setup();
	assert.equal(room.open, true);
	assert.equal(room.lobbyMsg().open, true, 'the lobby tells everyone');
	hub.handle(3, { t: 'list' });
	assert.equal(last(sent, 3, 'rooms').rooms[0].open, true, 'the room list carries the flag');
	hub.handle(3, { t: 'join', code: room.code, hero: 'ranger' });
	assert.equal(hub.players.get(3).room, room, 'a new player comes in as before');
}

// --- 2. only the host closes it; every member and the menu learn it at once ---
{
	const { hub, room, sent } = setup();
	hub.handle(2, { t: 'room-open', open: false });
	assert.equal(room.open, true, 'a guest cannot close the room');
	assert.equal(last(sent, 2, 'err').msg, 'Доступ в комнату выбирает хост');
	hub.handle(1, { t: 'room-open', open: 'no' });
	assert.equal(room.open, true, 'a non-boolean value is ignored');
	sent.length = 0;
	hub.handle(1, { t: 'room-open', open: false });
	assert.equal(room.open, false);
	assert.equal(last(sent, 1, 'lobby').open, false, 'the host sees the new state');
	assert.equal(last(sent, 2, 'lobby').open, false, 'the guest sees it too');
	assert.equal(last(sent, 3, 'rooms').rooms[0].open, false, 'the menu list is pushed with the closed room');
}

// --- 3. a closed lobby refuses a new player by code or link and leaves him where he was ---
{
	const { hub, room, sent } = setup();
	hub.handle(1, { t: 'room-open', open: false });
	hub.handle(3, { t: 'create', mode: 'lunch', hero: 'ranger' });
	const own = hub.players.get(3).room;
	hub.handle(3, { t: 'join', code: room.code.toLowerCase(), hero: 'ranger' });
	assert.equal(last(sent, 3, 'err').msg, CLOSED, 'the refusal says why');
	assert.equal(hub.players.get(3).room, own, 'the player keeps his own room');
	assert.equal(room.size, 2, 'nobody was added');
	// The members themselves are not touched: a reconnecting guest re-joins his own room.
	hub.handle(2, { t: 'join', code: room.code });
	assert.equal(hub.players.get(2).room, room);
	assert.equal(to(sent, 2, 'err').length, 0, 'a member is never refused');
	// Reopening lets the same player in.
	hub.handle(1, { t: 'room-open', open: true });
	hub.handle(3, { t: 'join', code: room.code, hero: 'ranger' });
	assert.equal(hub.players.get(3).room, room);
}

// --- 4. a closed room takes nobody into its running game either; a member who left cannot come back ---
{
	const { hub, room, sent } = setup();
	hub.handle(1, { t: 'room-open', open: false });
	room.start();
	room.time = 60;
	hub.handle(3, { t: 'join', code: room.code, hero: 'ranger' });
	assert.equal(last(sent, 3, 'err').msg, CLOSED, 'no late entry into a closed room');
	assert.equal(to(sent, 3, 'late').length, 0, 'no catch-up draft starts');
	assert.equal(room.lateDrafts.size, 0);
	// The same room opened: the usual late entry (#9) works.
	room.open = true;
	hub.handle(3, { t: 'join', code: room.code, hero: 'ranger' });
	assert.equal(hub.players.get(3).room, room, 'an open room keeps the #9 late entry');
	// Closed again: the setting stays through the run and back to the lobby.
	room.open = false;
	room.toLobby();
	assert.equal(room.open, false, 'the next lobby keeps the host choice');
	assert.equal(room.lobbyMsg().open, false);
}

// --- 5. a closed room still takes the portal users the host invited to this start ---
{
	const { hub, room, sent } = setup();
	hub.handle(1, { t: 'room-open', open: false });
	assert.ok(hub.scheduleStart(room, 1, Date.now() + 60_000, { id: 'b1', startsAt: 0, ids: ['u3'] }));
	hub.handle(3, { t: 'join', code: room.code, hero: 'ranger' });
	assert.equal(hub.players.get(3).room, room, 'the invited employee comes in');
	hub.handle(4, { t: 'join', code: room.code, hero: 'ranger' });
	assert.equal(last(sent, 4, 'err').msg, CLOSED, 'a guest without a portal account is not on the list');
	assert.equal(room.admits('u9'), false, 'nor is anyone else');
	assert.equal(room.admits(null), false);
	// The host closes after the invitations: the invited still pass; a new batch replaces the list.
	room.inviteBatch = { id: 'b2', ids: [] };
	assert.equal(room.admits('u3'), false, 'only the current invitation counts');
}

// --- 6. the Horde lobby obeys the same setting ---
{
	const { hub, room, sent } = setup();
	for (const pid of [1, 2, 3]) clientProto.set(pid, PROTO);
	hub.handle(1, { t: 'ruleset', id: 'horde' });
	hub.handle(1, { t: 'room-open', open: false });
	assert.equal(room.isHorde, true);
	assert.equal(room.open, false);
	hub.handle(3, { t: 'join', code: room.code });
	assert.equal(last(sent, 3, 'err').msg, CLOSED, 'refused for the closed room, not for the protocol');
	assert.notEqual(hub.players.get(3).room, room);
}

// --- 7. after the start the setting cannot be changed (there is no lobby to show it) ---
{
	const { hub, room } = setup();
	room.start();
	hub.handle(1, { t: 'room-open', open: false });
	assert.equal(room.open, true, 'changes only in the lobby');
}

// --- 8. the door can still be shut during the countdown: it is not a condition of the run, unlike mode or map ---
{
	const { hub, room, sent } = setup();
	assert.ok(hub.scheduleStart(room, 1, Date.now() + 60_000));
	hub.handle(1, { t: 'mode', mode: 'lunch' });
	assert.equal(room.mode, 'night', 'the run conditions are fixed by the countdown');
	hub.handle(1, { t: 'room-open', open: false });
	assert.equal(room.open, false, 'access is not');
	hub.handle(3, { t: 'join', code: room.code, hero: 'ranger' });
	assert.equal(last(sent, 3, 'err').msg, CLOSED);
}

// --- 9. the Room itself keeps the rule for direct callers, not only the hub ---
{
	const { room } = setup();
	room.open = false;
	assert.equal(room.addPlayer(3, 'Вика', 'ranger', null, 'u3'), CLOSED, 'addPlayer refuses');
	assert.equal(room.size, 2);
	room.start();
	room.time = 60;
	assert.equal(room.lateJoinError(3, 'u3'), CLOSED, 'lateJoinError refuses');
	assert.equal(room.beginLateJoin(3, 'Вика', 'ranger', null, 'u3'), CLOSED, 'and so does beginLateJoin');
	room.open = true;
	assert.equal(room.lateJoinError(3, 'u3'), null, 'an open room keeps the #9 rules');
}

console.log('room open (#133): open by default, host-only toggle pushed to the lobby and the list, closed lobby and run refuse with a reason, members and invited employees pass, Horde, kept through the run, toggle on the countdown, Room invariant: OK');
