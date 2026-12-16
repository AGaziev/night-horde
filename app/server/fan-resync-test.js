// #634: a replacement connection receives the Lord's needles already in flight.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { Room } from './game.js';

const source = fs.readFileSync(new URL('../public/js/game.js', import.meta.url), 'utf8')
	.replaceAll("'/shared/", "'" + new URL('../public/shared/', import.meta.url).href);
const { Game } = await import('data:text/javascript;base64,' + Buffer.from(source).toString('base64'));

const messages = [];
const room = new Room('FAN', (pid, msg) => messages.push({ pid, msg }));
room.addPlayer(1, 'One', 'ranger');
room.addPlayer(2, 'Two', 'witch');
room.start();
const client = new Game({ send() {} });
const sounds = [];
client.sound = { shot(ev) { if (ev[0] === 'eshot') sounds.push(ev[1]); } };
function resume(pid) {
	messages.length = 0;
	room.resync(pid);
	assert.ok(messages.every(m => m.pid === pid), 'only the returning player');
	const start = JSON.parse(JSON.stringify(messages[0].msg));
	assert.equal(start.t, 'start');
	client.me = pid;
	client.begin(start);
}
function frame(tm) {
	client.view.tm = tm;
	client.advanceHostile();
	return [...client.hostile].filter(([, s]) => s.show).map(([id]) => id);
}
function fire(angle, from = 'boss:shot') {
	room.lordShot(null, 50, 0, angle, 220, 2.6, 0.12, from);
	return room.hostile.at(-1).id;
}
function advance(dt) {
	room.time += dt;
	room.updateHostile(dt);
}

for (const h of room.heroes.values()) Object.assign(h, { x: 900, y: 900 * h.pid });
room.time = 10;
const first = fire(0.25);
fire(1, 'boss:whirl:shot');
const original = room.snapshot().fx.find(e => e[0] === 'eshot');
advance(0.2);
resume(1);
client.onSnapshot(room.snapshot());
assert.deepEqual(frame(10.2), [first], 'first frame restores only the fan');
const needle = client.hostile.get(first);
assert.ok(Math.abs(needle.x - 92.6) < 1e-8 && Math.abs(needle.y - 10.8) < 1e-8);
assert.deepEqual([needle.vx, needle.vy, needle.st, needle.end], [213, 54, 10, 12.6]);
client.shotEvent(original);
assert.equal(client.hostile.get(first), needle, 'no second launch');
assert.deepEqual(sounds, [], 'old launches are silent');

// A second needle is already live but its launch still awaits the next snapshot.
advance(0.267);
const second = fire(0.446);
resume(2);
assert.deepEqual(frame(10.4), [first], 'no early appearance on the delayed render clock');
const queued = room.snapshot();
const launch = queued.fx.find(e => e[1] === second);
client.onSnapshot(queued);
client.onSnapshot(queued);
assert.deepEqual(frame(10.5), [first, second]);
assert.deepEqual(sounds, [second], 'only the current launch sounds once');
assert.equal(client.hostile.get(second).st, 10.467);

// A protected contact also consumes the projectile, even before its first snapshot.
room.heroes.get(1).iframes = 1;
room.lordShot(null, 900, 900, 0, 220, 2.6, 0.12, 'boss:shot');
const spent = room.hostile.at(-1).id;
advance(0);
assert.ok(!room.hostile.some(s => s.id === spent));
resume(1);
client.onSnapshot(room.snapshot());
assert.ok(!client.hostile.has(spent), 'queued launch cannot restore a spent needle');
assert.deepEqual(sounds, [second]);
assert.deepEqual(frame(12.6), [second]);
assert.deepEqual(frame(13.067), []);
client.shotEvent(launch);
assert.deepEqual(frame(13.1), [], 'late delivery cannot restart an expired flight');

client.begin({ players: [] });
client.shotEvent(original);
assert.deepEqual(frame(10.2), [first], 'old server or new run uses normal launches');
console.log('Fan resync: live IDs, trajectory, overlapping launch, consumption, expiry and reset OK');
