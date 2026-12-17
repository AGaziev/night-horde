import assert from 'node:assert/strict';
import { createServer } from 'node:net';
import { spawn } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { once } from 'node:events';
import { PROTO } from './snapshot-codec.js';

const runs = await mkdtemp(join(tmpdir(), 'nh-voice-test-'));
const probe = createServer().listen(0);
await once(probe, 'listening');
const { port } = probe.address();
probe.close();
await once(probe, 'close');
const server = spawn(process.execPath, ['server/server.js'], {
	env: { PORT: String(port), HORDE_RUNS_DIR: runs, HORDE_VOICE_DIR: 'off' },
});
let ws;
try {
	for await (const chunk of server.stdout.iterator({ destroyOnReturn: false })) {
		if (chunk.toString().includes('http://localhost:')) break;
	}
	const base = 'http://127.0.0.1:' + port;
	const { sid } = await (await fetch(base + '/api/session')).json();
	ws = new WebSocket('ws://127.0.0.1:' + port + '/ws?sid=' + sid + '&v=' + PROTO);
	const messages = [];
	ws.onmessage = ({ data }) => messages.push(JSON.parse(data));
	const take = async t => {
		while (!messages.some(m => m.t === t)) await once(ws, 'message', { signal: AbortSignal.timeout(2000) });
		return messages.splice(messages.findIndex(m => m.t === t), 1)[0];
	};
	const send = m => ws.send(JSON.stringify(m));
	const { voiceKey } = await take('welcome');
	assert.ok(voiceKey, 'connection-specific subscription key');
	send({ t: 'create', hero: 'knight' });
	const { code } = await take('lobby');
	const request = { t: 'voice', screen: 'lobby', code, epoch: 1 };
	send({ ...request, voiceKey: 'foreign' });
	send({ ...request, epoch: 2, voiceKey });
	const response = await take('voice');
	assert.equal(response.epoch, 2);
	assert.equal(response.state, 'down');
	send({ t: 'chat', text: 'У моста.', cid: 'aaaabbbb' });
	let echo;
	do { echo = await take('chat'); } while (!echo.m);
	assert.equal(echo.m.text, 'У моста.');
	assert.match(await (await fetch(base + '/silero-license.txt')).text(), /Silero Team/);
	for (const url of ['/ort/ort.wasm.min.mjs', '/js/tts.worker.js', '/voice/1', '/base.pt', '/server/voice.py']) {
		assert.equal((await fetch(base + url)).status, 404);
	}
} finally {
	ws?.close();
	server.kill();
	await rm(runs, { recursive: true, force: true });
}
console.log('Voice subscription scoped to connection, no public voice URLs, text fallback OK');
