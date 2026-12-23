// #719: one portal user holds one place in the lobby. A second tab takes the place over instead of adding a double
// who keeps the player's own hero. node server/lobby-second-tab-test.js
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { Hub } from './game.js';
import { LIVING } from '../public/shared/living.js';
import { PROTO, clientProto } from './snapshot-codec.js';

function setup({ ruleset = 'pve' } = {}) {
	const sent = [];
	const hub = new Hub((pid, msg) => sent.push([pid, structuredClone(msg)]));
	hub.onRunEnd = () => new Map();
	for (const [pid, name, uid] of [[1, 'Аня', '101'], [2, 'Боря', '102'], [3, 'Вика', '103'], [12, 'Боря', '102'], [11, 'Аня', '101'], [21, 'Игрок 1', null], [22, 'Игрок 2', null]]) {
		hub.addPlayer(pid, name, uid);
		clientProto.set(pid, PROTO);
	}
	hub.handle(1, { t: 'create', mode: 'lunch', hero: 'knight', ruleset });
	const room = hub.players.get(1).room;
	hub.handle(2, { t: 'join', code: room.code, hero: 'witch' });
	hub.handle(3, { t: 'join', code: room.code, hero: 'ranger' });
	sent.length = 0;
	return { hub, room, sent };
}
const last = (sent, pid, t) => sent.filter(([p, m]) => p === pid && m.t === t).at(-1)?.[1];
const pids = (room) => [...room.members.keys()];
const place = ({ hero, color, seat, ready }) => ({ hero, color, seat, ready });

// --- 1. the second tab gets the same place, hero, colour and seat; nobody sees a double ---
for (const ruleset of ['pve', LIVING]) {
	const { hub, room, sent } = setup({ ruleset });
	hub.handle(2, { t: 'ready', v: true });
	assert.equal(room.members.get(2).ready, true);
	const was = place(room.members.get(2));
	hub.handle(12, { t: 'join', code: room.code, hero: 'alchemist' });
	assert.deepEqual(pids(room), [1, 12, 3], `${ruleset}: the new tab stands where the old one stood`);
	assert.deepEqual(place(room.members.get(12)), { ...was, ready: false }, `${ruleset}: the hero in the room wins over the one the tab remembers`);
	assert.equal(last(sent, 1, 'lobby').players.filter((p) => p.name === 'Боря').length, 1, `${ruleset}: the others see one`);
	assert.equal(last(sent, 12, 'hero-swap'), undefined, `${ruleset}: his own hero is not «taken»`);
	hub.handle(12, { t: 'hero', hero: 'spearmaiden' });
	hub.handle(12, { t: 'hero', hero: 'witch' });
	assert.equal(room.members.get(12).hero, 'witch', `${ruleset}: he leaves and takes his hero freely`);
}

// --- 2. the old tab learns it, is out of the room and its late removal does not touch the new one ---
{
	const { hub, room, sent } = setup();
	hub.handle(12, { t: 'join', code: room.code, hero: 'witch' });
	assert.match(last(sent, 2, 'moved').msg, /другой вкладке/);
	assert.equal(hub.players.get(2).room, null);
	assert.equal(last(sent, 12, 'moved'), undefined);
	hub.handle(2, { t: 'hero', hero: 'smith' });
	hub.welcome(2);
	assert.equal(last(sent, 2, 'welcome').room, null, 'a reconnect of the old tab stays in the menu');
	hub.removePlayer(2);
	assert.deepEqual(pids(room), [1, 12, 3]);
	assert.equal(room.members.get(12).hero, 'witch');
}

// --- 3. the host keeps the room, alone or not ---
{
	const { hub, room, sent } = setup();
	hub.handle(11, { t: 'join', code: room.code, hero: 'knight' });
	assert.equal(room.host, 11);
	assert.equal(last(sent, 3, 'lobby').host, 11);
	hub.handle(2, { t: 'leave' });
	hub.handle(3, { t: 'leave' });
	hub.handle(1, { t: 'join', code: room.code, hero: 'knight' });
	assert.equal(room.host, 1, 'back to the first tab');
	assert.equal(hub.rooms.get(room.code), room, 'a room of one is not dropped on the way');
}

// --- 4. no new place is needed: a full and a closed room let the owner of the place in, a stranger not ---
{
	const { hub, room, sent } = setup();
	hub.handle(1, { t: 'room-open', open: false });
	hub.handle(12, { t: 'join', code: room.code, hero: 'witch' });
	assert.equal(hub.players.get(12).room, room);
	hub.handle(21, { t: 'join', code: room.code });
	assert.equal(last(sent, 21, 'err').msg, 'Комната закрыта хостом');
	hub.handle(1, { t: 'room-open', open: true });
	for (let pid = 31; room.size < room.maxMembers; pid++) {
		hub.addPlayer(pid, 'Г' + pid, String(pid));
		clientProto.set(pid, PROTO);
		hub.handle(pid, { t: 'join', code: room.code });
	}
	hub.handle(2, { t: 'join', code: room.code, hero: 'witch' });
	assert.equal(hub.players.get(2).room, room, 'full, but the place is his');
	assert.equal(room.size, room.maxMembers);
	hub.handle(21, { t: 'join', code: room.code });
	assert.equal(last(sent, 21, 'err').msg, 'Комната заполнена');
}

// --- 5. a tab that was in another room leaves it; a bundle laid by the old tab goes back to its owner ---
{
	const { hub, room } = setup();
	hub.handle(12, { t: 'create', mode: 'night', hero: 'witch' });
	const other = hub.players.get(12).room;
	room.circle.laid.set(2, { pid: 2, name: 'Боря', guest: null, treat: false });
	hub.handle(12, { t: 'join', code: room.code, hero: 'witch' });
	assert.equal(hub.rooms.has(other.code), false);
	assert.equal(room.circle.laid.size, 0);
}

// --- 6. guests have no profile: two of them are two players; the running game and the Horde refuse as before ---
{
	const { hub, room, sent } = setup();
	hub.handle(21, { t: 'join', code: room.code });
	hub.handle(22, { t: 'join', code: room.code });
	assert.equal(room.size, 5);
	assert.equal(last(sent, 21, 'moved'), undefined);
	room.start();
	hub.handle(12, { t: 'join', code: room.code, hero: 'witch' });
	assert.equal(last(sent, 12, 'err').msg, 'Вы уже участвуете в этом забеге');
	assert.equal(hub.players.get(2).room, room);

	const horde = setup();
	horde.hub.handle(1, { t: 'ruleset', id: 'horde' });
	assert.equal(horde.room.isHorde, true);
	horde.hub.handle(12, { t: 'join', code: horde.room.code, hero: 'witch' });
	assert.match(last(horde.sent, 12, 'err').msg, /только одно место/);
	assert.deepEqual(pids(horde.room), [1, 2, 3]);
}
// --- 7. the old page: the actual main.js handler leaves the lobby and says why; it does not ask for the room again ---
{
	const main = fs.readFileSync(new URL('../public/js/main.js', import.meta.url), 'utf8');
	const body = main.match(/net\.on\('moved', \(msg\) => \{([\s\S]*?)\n\}\);/)?.[1];
	assert.ok(body, 'the actual handler found');
	const did = [];
	new Function('msg', 'goMenu', 'ui', 'net', body)({ msg: 'причина' }, () => did.push('menu'),
		{ focusScreen: () => did.push('focus'), toast: (text) => did.push(text) }, { send: (m) => did.push(m.t) });
	assert.deepEqual(did, ['menu', 'focus', 'причина']);
}
console.log('lobby second tab: OK');
