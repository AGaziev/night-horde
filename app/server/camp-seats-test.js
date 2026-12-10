// #453: eight places at the camp fire. A joining player takes a random free place; it stays his while he is in the room.
// node server/camp-seats-test.js
import assert from 'node:assert/strict';
import { Hub } from './game.js';
import { HEROES, MAX_PLAYERS } from '../public/shared/content.js';

const ALL = Object.keys(HEROES);
const last = (sent, pid, t) => sent.filter(([p, m]) => p === pid && m.t === t).map(([, m]) => m).at(-1);

function room(n) {
	const sent = [];
	const h = new Hub((pid, msg) => sent.push([pid, msg]));
	h.onRunEnd = () => new Map();
	for (let i = 1; i <= n; i++) h.addPlayer(i, 'Игрок' + i, 'u' + i);
	h.handle(1, { t: 'create', hero: 'knight', heroes: ALL });
	const r = h.players.get(1).room;
	for (let i = 2; i <= n; i++) h.handle(i, { t: 'join', code: r.code, heroes: ALL });
	return { hub: h, room: r, sent };
}
const seats = (lobby) => new Map(lobby.players.map((p) => [p.pid, p.seat]));

// --- 1. a full room: every player has his own place 0..7, and the lobby tells it ---
{
	const { sent } = room(MAX_PLAYERS);
	const lobby = last(sent, 1, 'lobby');
	assert.equal(lobby.players.length, MAX_PLAYERS);
	const list = [...seats(lobby).values()];
	for (const s of list) assert.ok(Number.isInteger(s) && s >= 0 && s < MAX_PLAYERS, `place ${s} is one of ${MAX_PLAYERS}`);
	assert.equal(new Set(list).size, MAX_PLAYERS, 'no two players share a place');
}

// --- 2. a place stays the player's when others come and go; a freed place is taken again ---
{
	const { hub: h, room: r, sent } = room(4);
	const before = seats(last(sent, 1, 'lobby'));
	h.handle(3, { t: 'leave' });
	const after = seats(last(sent, 1, 'lobby'));
	for (const pid of [1, 2, 4]) assert.equal(after.get(pid), before.get(pid), `player ${pid} keeps his place after a leave`);
	assert.ok(!after.has(3));
	for (let i = 5; i <= 9; i++) {
		h.addPlayer(i, 'Игрок' + i, 'u' + i);
		h.handle(i, { t: 'join', code: r.code, heroes: ALL });
	}
	const full = seats(last(sent, 1, 'lobby'));
	for (const pid of [1, 2, 4]) assert.equal(full.get(pid), before.get(pid), `player ${pid} keeps his place after joins`);
	assert.equal(new Set(full.values()).size, MAX_PLAYERS, 'the freed place went to a newcomer');
}

// --- 3. the place is random among the free ones, not the first free ---
{
	const { room: r } = room(1);
	const taken = r.members.get(1).seat;
	const free = Array.from({ length: MAX_PLAYERS }, (_, i) => i).filter((i) => i !== taken);
	assert.equal(r.freeSeat(() => 0), free[0]);
	assert.equal(r.freeSeat(() => 0.999), free.at(-1));
	const seen = new Set();
	for (let i = 0; i < 400; i++) seen.add(r.freeSeat());
	assert.equal(seen.size, MAX_PLAYERS - 1, 'every free place can come up');
	assert.ok(!seen.has(taken), 'a held place never comes up');
}

// --- 4. a game and a return to the lobby keep the places ---
{
	const { hub: h, room: r, sent } = room(3);
	const before = seats(last(sent, 1, 'lobby'));
	h.handle(1, { t: 'start' });
	assert.equal(r.state, 'play');
	r.finish?.(false, 0, 'test');
	if (r.state !== 'lobby') r.state = 'lobby';
	r.sendLobby();
	assert.deepEqual(seats(last(sent, 1, 'lobby')), before, 'places survive the run');
}

// --- 5. the ninth player does not come in, so the places never run out; a role or hero change keeps the place ---
{
	const { hub: h, room: r, sent } = room(MAX_PLAYERS);
	h.addPlayer(99, 'Лишний', 'u99');
	h.handle(99, { t: 'join', code: r.code, heroes: ALL });
	assert.ok(!r.members.has(99), 'a full room takes nobody');
	const before = seats(last(sent, 1, 'lobby'));
	const other = [...r.members.values()].find((m) => m.pid === 2);
	const free = ALL.find((id) => ![...r.members.values()].some((m) => m.hero === id));
	if (free) h.handle(2, { t: 'hero', hero: free });
	h.handle(3, { t: 'ready', v: true });
	assert.deepEqual(seats(last(sent, 1, 'lobby')), before, 'hero and ready changes keep the places');
	assert.ok(other);
}

// --- 6. the Horde: the director and the heroes have places too, a side change keeps them ---
{
	const sent = [];
	const h = new Hub((pid, msg) => sent.push([pid, msg]));
	h.onRunEnd = () => new Map();
	for (let i = 1; i <= 3; i++) h.addPlayer(i, 'Игрок' + i, 'u' + i);
	h.handle(1, { t: 'create', hero: 'ranger', ruleset: 'horde' });
	const r = h.players.get(1).room;
	for (const i of [2, 3]) h.handle(i, { t: 'join', code: r.code, hero: 'witch' });
	const before = seats(last(sent, 1, 'lobby'));
	assert.equal(new Set(before.values()).size, 3);
	h.handle(2, { t: 'role', role: 'director' });
	h.handle(2, { t: 'role', role: 'hero' });
	assert.deepEqual(seats(last(sent, 1, 'lobby')), before, 'a side change keeps the place');
}

// --- 7. a latecomer of a running night gets a free place as well ---
{
	const { hub: h, room: r } = room(2);
	r.start();
	h.addPlayer(3, 'Опоздавший', 'u3');
	h.handle(3, { t: 'join', code: r.code, heroes: ALL });
	const m = r.members.get(3);
	assert.ok(m, 'the latecomer is in');
	const all = [...r.members.values()].map((x) => x.seat);
	assert.ok(Number.isInteger(m.seat) && m.seat >= 0 && m.seat < MAX_PLAYERS);
	assert.equal(new Set(all).size, all.length, 'his place is free');
}

console.log('camp-seats-test: ok');
