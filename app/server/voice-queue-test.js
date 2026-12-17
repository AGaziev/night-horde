import assert from 'node:assert/strict';
import { Hub } from './game.js';

const events = [];
const hub = new Hub((pid, msg) => events.push([pid, msg]));
const confirmed = [];
hub.onChat = (room, m) => confirmed.push([room, m]);
for (const pid of [1, 2, 3, 4]) hub.addPlayer(pid, 'Игрок ' + pid);
hub.handle(1, { t: 'create', hero: 'knight' });
const room = hub.players.get(1).room;
for (const pid of [2, 3]) hub.handle(pid, { t: 'join', code: room.code });
hub.handle(4, { t: 'create' });
const chat = { t: 'chat', text: 'У моста.', cid: 'aaaabbbb', hero: 'witch' };
hub.handle(1, chat);
hub.handle(1, chat);
assert.equal(confirmed.length, 1, 'only a new accepted message triggers voice');
assert.equal(confirmed[0][1].hero, 'knight');
assert.equal(confirmed[0][0], room);
assert.equal(events.filter(([, m]) => m.t === 'chat' && m.m).length, 4);

const { VoiceQueue } = await import('./voice-queue.js');
const jobs = [], received = [];
const connections = new Map();
function connect(pid) {
	connections.set(pid, { send: json => received.push([pid, JSON.parse(json)]) });
}
for (const pid of hub.players.keys()) connect(pid);
const voices = new VoiceQueue(pid => connections.get(pid), job => jobs.push(job));
voices.status('ready');
const say = id => voices.accept(room, { ...confirmed[0][1], id });
say(1);
assert.equal(jobs.length, 0);
function listen(pid, epoch = 1) {
	voices.subscribe(connections.get(pid), hub.players.get(pid).room, { epoch, code: room.code, screen: 'lobby' }, pid);
}
listen(4); // cannot subscribe to another room
listen(1);
listen(2);
for (let id = 2; id <= 10; id++) say(id);
assert.deepEqual(jobs, [{ hero: 'knight', text: 'У моста.' }]);
assert.equal(voices.queue.length, 8);
assert.ok(received.some(([, m]) => m.busy));
const answer = () => voices.result(Int16Array.of(10, -5));
await answer();
const audio = () => received.filter(([, m]) => m.audio);
assert.deepEqual(audio().map(([pid]) => pid), [1, 2]);
assert.equal(audio()[0][1].audio, 'CgD7/w==');
assert.equal(jobs.length, 2);
connect(2);
listen(2); // same pid, another connection
await answer();
assert.deepEqual(audio().map(([pid]) => pid), [1, 2, 1]);
listen(1, 2);
await answer();
assert.equal(audio().length, 3);
assert.equal(voices.queue.length, 0);
say(11);
hub.handle(1, { t: 'leave' });
connections.get(2).voice = null;
await answer();
assert.equal(audio().length, 3);
listen(2);
say(12);
voices.status('down');
assert.equal(voices.queue.length, 0);
say(13);
assert.equal(voices.queue.length, 0);
voices.status('ready');
say(14);
await answer();
assert.equal(audio().at(-1)[1].id, 14);

say(15);
say(16);
voices.fail();
assert.equal(connections.get(2).voice.pending.has(15), false);
assert.equal(received.at(-1)[1].failed, true);
assert.equal(voices.queue[0].id, 16);
await answer();
assert.equal(audio().at(-1)[1].id, 16);

// Fill two rooms, then reject a third even though its own listener has free slots.
const burst = new VoiceQueue(pid => connections.get(pid), () => {});
burst.status('ready');
for (const pid of [2, 4, 5]) {
	if (pid === 5) {
		connect(pid);
		hub.addPlayer(pid, 'Пятый');
		hub.handle(pid, { t: 'create' });
	}
	const current = hub.players.get(pid).room;
	burst.subscribe(connections.get(pid), current, { code: current.code, screen: 'lobby', epoch: 5 }, pid);
	for (let id = 1; id <= 8; id++) burst.accept(current, { id, hero: 'knight', text: 'К мосту!' });
}
assert.equal(burst.queue.length, 16);
assert.equal(connections.get(5).voice.pending.size, 0);
assert.equal(received.filter(([pid, m]) => pid === 5 && m.busy).length, 8);

console.log('Live chat only, bounded FIFO, shared work, audience isolation and recovery OK');
