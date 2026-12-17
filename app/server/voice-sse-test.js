import assert from 'node:assert/strict';
import { VoiceQueue } from './voice-queue.js';
import { Speech } from '../public/js/speech.js';

let time = 0;
const clock = () => time;
const member = {}, room = { members: new Map([[1, member]]), code: 'TEST', state: 'lobby' };
const packets = [], jobs = [], posts = [];
const conn = { sse: true, send: raw => packets.push(JSON.parse(raw)) };
const service = new VoiceQueue(() => conn, job => jobs.push(job), clock);
service.status('ready');
const speech = new Speech({ ready: () => true }, { me: 1 }, () => 'lobby', () => {}, msg => posts.push(msg), clock);
speech.connect('key', true);
speech.join('TEST');
speech.enable(true);
const first = posts.at(-1);
const deliver = msg => service.subscribe(conn, room, msg, 1);
const step = ms => { time += ms; speech.update(); };
const flush = () => { while (packets.length) speech.packet(packets.shift()); };
const say = id => service.accept(room, { id, hero: 'knight', text: 'У моста.' });
deliver(first);
flush();
say(1);
deliver(first); // repeated POST must not replace the audience of in-flight work
await service.result(Int16Array.of(1));
assert.equal(packets.filter(p => p.audio).length, 1);
packets.length = 0;
speech.enable(false);
const off = posts.pop(); // first off POST lost
step(600);
assert.equal(posts.at(-1).epoch, off.epoch, 'retry the current state until acknowledged');
deliver(posts.pop());
flush();
deliver(first);
say(2);
assert.equal(jobs.length, 1, 'delayed old subscription cannot undo the revocation');
speech.enable(true);
const on = posts.pop(); // first on POST lost
step(600);
const retry = posts.pop();
assert.equal(retry.epoch, on.epoch);
deliver(retry);
flush();
deliver(off); // lost response caused an old unsubscribe retry
say(3);
assert.equal(jobs.length, 2);
speech.enable(false); // lose all further POSTs, including retries
step(6500);
await service.result(Int16Array.of(2));
deliver(retry);
say(4);
assert.ok(!packets.some(p => p.audio), 'no late audio after expiry');
assert.equal(jobs.length, 2, 'expired subscription cannot be revived by replay');
console.log('SSE lost and duplicate subscribe, lost unsubscribe, expiry and stale POST OK');
