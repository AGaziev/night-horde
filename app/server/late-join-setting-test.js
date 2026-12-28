import { disableEvents } from './test-support/events.js';
// #134: the host allows or forbids joining the running game. Forbidden — a refusal with the reason, the lobby is
// not touched; allowed (the default) — the #9 rules exactly as before.
// node server/late-join-setting-test.js
import assert from 'node:assert/strict';
import { Hub } from './game.js';
import { PROTO, clientProto } from './snapshot-codec.js';

function setup() {
	const sent = [];
	const hub = new Hub((pid, msg) => sent.push([pid, msg]));
	hub.onRunEnd = () => new Map();
	for (const [pid, name] of [[1, 'Аня'], [2, 'Боря'], [3, 'Вика'], [4, 'Гоша']]) { hub.addPlayer(pid, name, 'u' + pid); clientProto.set(pid, PROTO); }
	hub.handle(1, { t: 'create', mode: 'night', hero: 'knight' });
	const room = hub.players.get(1).room;
	hub.handle(2, { t: 'join', code: room.code, hero: 'witch' });
	sent.length = 0;
	return { hub, room, sent };
}
const run = (room, time = 60) => {
	room.start();
	room.enemies.length = 0;
	disableEvents(room);
	room.spawn = () => {};
	room.time = time;
	for (const h of room.heroes.values()) h.level = 10; // a latecomer then drafts catch-up levels (#9)
};
const to = (sent, pid, t) => sent.filter(([p, m]) => p === pid && m.t === t).map(([, m]) => m);
const last = (sent, pid, t) => to(sent, pid, t).at(-1);
const OFF = 'Хост закрыл вход в идущий забег';

// --- 1. allowed by default: the lobby says so, an old client that never sends the setting keeps #9 ---
{
	const { hub, room, sent } = setup();
	assert.equal(room.lateJoin, true);
	assert.equal(room.lobbyMsg().lateJoin, true);
	run(room);
	hub.handle(3, { t: 'join', code: room.code, hero: 'ranger' });
	assert.equal(to(sent, 3, 'err').length, 0, 'no refusal');
	assert.ok(last(sent, 3, 'late'), 'the #9 catch-up draft starts');
}

// --- 2. only the host changes it, in the lobby; everyone sees the new state ---
{
	const { hub, room, sent } = setup();
	hub.handle(2, { t: 'late-join', allow: false });
	assert.equal(room.lateJoin, true, 'a guest cannot change it');
	assert.equal(last(sent, 2, 'err').msg, 'Вход в идущий забег выбирает хост');
	hub.handle(1, { t: 'late-join', allow: 0 });
	assert.equal(room.lateJoin, true, 'a non-boolean value is ignored');
	hub.handle(1, { t: 'late-join', allow: false });
	assert.equal(room.lateJoin, false);
	assert.equal(last(sent, 1, 'lobby').lateJoin, false);
	assert.equal(last(sent, 2, 'lobby').lateJoin, false, 'the guest sees it');
}

// --- 3. forbidden: a refusal with the reason; the player stays where he was, the run is not touched ---
{
	const { hub, room, sent } = setup();
	hub.handle(1, { t: 'late-join', allow: false });
	hub.handle(4, { t: 'create', mode: 'lunch', hero: 'ranger' });
	const own = hub.players.get(4).room;
	run(room);
	const size = room.size;
	hub.handle(3, { t: 'join', code: room.code, hero: 'ranger' });
	assert.equal(last(sent, 3, 'err').msg, OFF, 'the reason is named');
	assert.equal(to(sent, 3, 'late').length, 0, 'no catch-up draft');
	assert.equal(to(sent, 1, 'late-joined').length, 0, 'the players are not told of a newcomer');
	assert.equal(room.size, size);
	assert.equal(room.lateDrafts.size, 0);
	hub.handle(4, { t: 'join', code: room.code, hero: 'ranger' });
	assert.equal(last(sent, 4, 'err').msg, OFF);
	assert.equal(hub.players.get(4).room, own, 'a refused player keeps his own room');
	assert.equal(room.beginLateJoin(3, 'Вика', 'ranger', null, 'u3'), OFF, 'the Room keeps the rule for direct callers');
	// A member reconnecting into his own running game is not a late entry.
	hub.handle(2, { t: 'join', code: room.code });
	assert.equal(hub.players.get(2).room, room);
	assert.equal(to(sent, 2, 'err').length, 0);
	// The setting cannot be flipped from inside the run.
	hub.handle(1, { t: 'late-join', allow: true });
	assert.equal(room.lateJoin, false, 'no change during the run');
}

// --- 4. forbidding late entry does not touch the lobby: new players still come in before the start ---
{
	const { hub, room, sent } = setup();
	hub.handle(1, { t: 'late-join', allow: false });
	hub.handle(3, { t: 'join', code: room.code, hero: 'ranger' });
	assert.equal(to(sent, 3, 'err').length, 0);
	assert.equal(hub.players.get(3).room, room, 'the lobby takes the player');
	// The countdown fixes the run conditions but not this door.
	assert.ok(hub.scheduleStart(room, 1, Date.now() + 60_000));
	hub.handle(1, { t: 'late-join', allow: true });
	assert.equal(room.lateJoin, true, 'changeable on the countdown');
	hub.handle(4, { t: 'join', code: room.code, hero: 'ranger' });
	assert.equal(hub.players.get(4).room, room, 'the countdown lobby takes players too');
}

// --- 5. allowed again: the #9 rules come back unchanged; the choice survives the run and the return to the lobby ---
{
	const { hub, room, sent } = setup();
	hub.handle(1, { t: 'late-join', allow: false });
	run(room);
	room.lateJoin = true;
	hub.handle(3, { t: 'join', code: room.code, hero: 'ranger' });
	assert.ok(last(sent, 3, 'late'), 'the draft starts again');
	room.lateJoin = false;
	room.toLobby();
	assert.equal(room.lateJoin, false, 'the next lobby keeps the host choice');
	assert.equal(room.lobbyMsg().lateJoin, false);
}

// --- 6. the old hard limits keep their own reasons whatever the setting ---
{
	const { room } = setup();
	run(room, room.runLength); // past the 2/3 window
	assert.equal(room.lateJoinError(3, 'u3'), 'Забег почти закончился — присоединиться нельзя', 'allowed: the window still closes');
	room.lateJoin = false;
	room.state = 'over';
	assert.equal(room.lateJoinError(3, 'u3'), 'Забег уже закончился — дождитесь новой игры в лобби', 'a finished run says so first');
	room.state = 'play';
	room.daily = { id: 'x' };
	assert.equal(room.lateJoinError(3, 'u3'), 'В испытание дня нельзя войти после старта', 'the Daily keeps its reason');
	room.daily = null;
	room.ruleset = 'horde';
	assert.equal(room.lateJoinError(3, 'u3'), 'В Орду нельзя войти после начала матча', 'and so does the Horde');
}

console.log('late join setting (#134): allowed by default with the #9 rules, host-only toggle in the lobby and on the countdown, forbidden — reason, no draft, player keeps his room, lobby untouched, kept through the run, old limits keep their reasons: OK');
