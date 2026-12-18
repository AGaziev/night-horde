import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { HEROES } from '../public/shared/content.js';
import { startVoices } from './voice-service.js';

// The loudness bounds below are specific to the unconverted Silero waveform.
process.env.HORDE_TIMBRE_DIR = 'off';
execFileSync('python3', ['-I', 'server/timbre_test.py'], { stdio: 'inherit' });
const dir = process.env.HORDE_VOICE_DIR;
const enabled = dir && dir !== 'off';
execFileSync(enabled ? join(dir, 'fast/bin/python') : 'python3', ['-I', 'server/voice_test.py'], { stdio: 'inherit' });

async function probe(expectReady) {
	const room = { members: new Map([[1, {}]]), code: 'TEST', state: 'lobby' };
	const hub = { players: new Map([[1, { room }]]) };
	const events = [];
	let resolve;
	const session = { pid: 1, conn: { voiceKey: 'key', send(raw) {
		const msg = JSON.parse(raw);
		events.push(msg);
		if (msg.failed || msg.last || msg.state === 'ready' || msg.state === 'down') resolve(msg);
	} } };
	const service = startVoices(hub, new Map([[1, session]]));
	const timeout = setTimeout(() => assert.fail('no response from voice service'), 60000);
	try {
		const status = new Promise(done => { resolve = done; });
		service.handle(session, { voiceKey: 'key', code: 'TEST', screen: 'lobby', epoch: 1 });
		assert.equal((await status).state, expectReady ? 'ready' : 'down');
		if (!expectReady) return;
		let id = 0;
		const say = (hero, text) => new Promise(done => {
			resolve = done;
			hub.onChat(room, { id: ++id, hero, text });
		});
		assert.ok((await say('knight', '🔥')).failed);
		assert.equal(session.conn.voice.pending.size, 0);
		const lengths = [];
		for (const hero of Object.keys(HEROES)) {
			assert.ok((await say(hero, 'Выходите к мосту!')).last);
			const audio = events.filter(m => m.id === id && m.audio);
			const bytes = Buffer.concat(audio.map(m => Buffer.from(m.audio, 'base64')));
			const pcm = new Int16Array(bytes.buffer, bytes.byteOffset, bytes.length / 2);
			assert.ok(pcm.length > 44100 / 2 && pcm.length < 44100 * 5);
			assert.ok(pcm.some(x => Math.abs(x) > 4000) && pcm.every(x => Math.abs(x) < .921 * 32768));
			lengths.push(pcm.length);
			service.handle(session, { voiceKey: 'key', epoch: 1, done: id });
		}
		assert.ok(new Set(lengths).size > 1, 'speakers give distinct readings');
		assert.ok((await say('witch', 'У меня 15 HP, держу проход.')).last);
	} finally {
		clearTimeout(timeout);
		service.stop();
	}
}

const empty = await mkdtemp(join(tmpdir(), 'nh-voice-'));
try {
	process.env.HORDE_VOICE_DIR = empty;
	await probe(false);
} finally {
	if (dir === undefined) delete process.env.HORDE_VOICE_DIR;
	else process.env.HORDE_VOICE_DIR = dir;
	await rm(empty, { recursive: true });
}
if (enabled) await probe(true);
console.log('Silero input, checksum, child failure and optional CPU process OK');
