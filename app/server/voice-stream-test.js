import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
import { startVoices } from './voice-service.js';

// Run both pipes with deterministic substitutes, including framing across the 48 KiB limit.
const dir = await mkdtemp(join(tmpdir(), 'nh-stream-'));
const fake = `#!${process.execPath}
const base = process.argv.at(-2).endsWith('/voice.py');
const gate = process.argv.at(-1) + '/ready';
const ready = () => base || require('fs').existsSync(gate) ? console.log('ready') : setTimeout(ready, 10);
ready();
let failed = false;
require('readline').createInterface({ input: process.stdin }).on('line', line => {
	const job = JSON.parse(line);
	if (base) return console.log('AQACAA==');
	if (Object.keys(job).sort().join() !== 'audio,hero' || job.audio !== 'AQACAA==') process.exit(1);
	if (job.hero === 'smith') return;
	if (job.hero === 'witch' && !failed) {
		failed = true;
		return console.log('{"error":true}');
	}
	console.log(JSON.stringify({ audio: Buffer.alloc(50000, 7).toString('base64'), last: false }));
	if (job.hero === 'ranger') return console.log('{"error":true}');
	console.log('{"audio":"AwAEAA==","last":true}');
});
`;

async function until(check) {
	const deadline = performance.now() + 8000;
	while (!check()) {
		assert.ok(performance.now() < deadline, 'worker did not respond');
		await wait(10);
	}
}
const events = [], room = { code: 'TEST', state: 'lobby', members: new Map([[1, {}], [2, {}]]) };
const hub = { players: new Map([[1, { room }], [2, { room }]]) };
const listener = { pid: 1, conn: { voiceKey: 'key', send: raw => events.push(JSON.parse(raw)) } };
const other = [];
const visitor = { pid: 2, conn: { voiceKey: 'visitor', send(raw) {
	const message = JSON.parse(raw);
	if (!message.audio) return;
	other.push(message);
	service.handle(visitor, { voiceKey: 'visitor', epoch: 2, screen: '' });
} } };
let service;
try {
	await mkdir(join(dir, 'fast/bin'), { recursive: true });
	await writeFile(join(dir, 'fast/bin/python'), fake, { mode: 0o700 });
	process.env.HORDE_VOICE_DIR = process.env.HORDE_TIMBRE_DIR = dir;
	service = startVoices(hub, new Map([[1, listener], [2, visitor]]));
	const subscribe = session => service.handle(session, {
		voiceKey: session.conn.voiceKey, code: room.code, epoch: 1, screen: 'lobby',
	});
	subscribe(listener);
	await until(() => events.some(m => m.state === 'ready'));
	let id = 0;
	const say = (hero, text = 'У моста.') => hub.onChat(room, { id: ++id, hero, text });
	const receive = async target => {
		await until(() => events.some(m => m.id === target && (m.failed || m.last)));
		service.handle(listener, { voiceKey: 'key', epoch: 1, done: target });
		return events.filter(m => m.id === target && m.audio);
	};
	const speak = async (...args) => { say(...args); return receive(id); };
	const base = frames => frames.map(m => m.audio);
	assert.deepEqual(base(await speak('knight')), ['AQACAA=='], 'Silero during warm-up');
	await writeFile(join(dir, 'ready'), '');
	const deadline = performance.now() + 5000;
	while (!(await speak('knight'))[0].stream) assert.ok(performance.now() < deadline);
	assert.equal(other.length, 0, 'unsubscribed');
	subscribe(visitor);

	const text = 'Выходим, держи проход.';
	say('knight', text);
	say('knight', text);
	say('knight', text);
	const frames = await receive(id - 2);
	assert.deepEqual(frames.map(m => Buffer.from(m.audio, 'base64').length), [49152, 848, 4]);
	assert.deepEqual(frames.map(m => m.end), [false, false, true]);
	assert.ok(frames.every((m, i) => m.stream && !m.buffered && m.last === (i === 2)));
	assert.equal(other.length, 1, 'unsubscribe between frames');
	assert.ok((await receive(id - 1)).every(m => m.stream), 'two simultaneous speakers');
	assert.deepEqual(base(await receive(id)), ['AQACAA==', 'AQACAA=='], 'queued message stays on Silero');

	const long = await speak('knight', text.repeat(4));
	assert.ok(long.length > 3 && long.every(m => m.stream && m.buffered) && long.at(-1).last, 'long messages stay complete');
	assert.deepEqual(base(await speak('witch', text)), ['AQACAA=='], 'failure before first sample');
	const partial = await speak('ranger', text);
	assert.equal(partial.length, 2);
	assert.ok(partial.every(m => m.stream && !m.last));
	assert.ok(events.at(-1).failed, 'failure after audio cancels instead of replaying');
	assert.ok((await speak('knight'))[0].stream, 'next message recovers');
	assert.deepEqual(base(await speak('smith')), ['AQACAA=='], 'timeout before first sample');
	assert.deepEqual(base(await speak('knight')), ['AQACAA=='], 'Silero remains available after timeout');
} finally {
	service?.stop();
	await rm(dir, { recursive: true, force: true });
}
console.log('Voice stream: framing, privacy, overload, errors and timeout OK');
