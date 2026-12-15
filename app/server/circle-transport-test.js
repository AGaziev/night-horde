// #432 CEO review, #484: «Круг у костра» over the real transport. A guest's bundle is rolled by the server from the state the
// browser sent; when that guest's connection is down at the moment the circle hands things out, the result waits in the
// session and arrives once when the same session comes back. A connected guest is the control. node server/circle-transport-test.js
import { PROTO } from './snapshot-codec.js';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { setTimeout as wait } from 'node:timers/promises';
import WebSocket from 'ws';

test('гость, отключившийся до выдачи Круга, получает свою вещь ровно один раз после возврата', { timeout: 30_000 }, async (t) => {
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'circle-transport-'));
	const preload = path.join(dir, 'listen.mjs');
	fs.writeFileSync(preload, `import { Server } from 'node:http';
const listen = Server.prototype.listen;
Server.prototype.listen = function (...args) {
 if (typeof args[0] === 'number') {
  args[0] = 0;
  this.once('listening', () => console.log('TEST_LISTENING:' + this.address().port));
 }
 return listen.apply(this, args);
};`);
	let output = '', port, url;
	const server = spawn(process.execPath, ['--import', new URL('../../pm/test-runtime.mjs', import.meta.url).pathname, '--import', preload, new URL('./server.js', import.meta.url).pathname], {
		env: { ...process.env, PORT: '3000', HORDE_RUNS_DIR: dir, VIBE_APP_KEY: '' }, stdio: ['ignore', 'pipe', 'pipe'],
	});
	const exit = once(server, 'exit');
	const sockets = [];
	server.stdout.on('data', (data) => { output += data; port = Number(output.match(/TEST_LISTENING:(\d+)/)?.[1]); });
	server.stderr.on('data', (data) => { output += data; });
	t.after(async () => { for (const ws of sockets) ws.terminate(); server.kill(); await exit; fs.rmSync(dir, { recursive: true, force: true }); });
	let ready = false;
	for (let i = 0; i < 100 && !ready; i++) {
		if (port) { url = `http://127.0.0.1:${port}`; ready = await fetch(url + '/health', { signal: AbortSignal.timeout(2000) }).then((r) => r.ok, () => false); }
		if (!ready) await wait(50);
	}
	assert.ok(ready, output);
	async function connection(sid) {
		const ws = new WebSocket(`ws://127.0.0.1:${port}/ws?sid=${sid}&v=${PROTO}`), messages = [];
		sockets.push(ws);
		ws.on('error', () => {});
		ws.on('message', (raw) => messages.push(JSON.parse(raw.toString())));
		await once(ws, 'open');
		const until = async (predicate, from = 0) => {
			for (let i = 0; i < 300; i++) { const msg = messages.slice(from).find(predicate); if (msg) return msg; await wait(10); }
			throw Error('message timeout');
		};
		return { ws, messages, until, send: (msg) => ws.send(JSON.stringify(msg)) };
	}
	const session = async () => (await (await fetch(url + '/api/session')).json()).sid;
	const sidA = await session(), sidB = await session();
	let a = await connection(sidA);
	const b = await connection(sidB);
	await a.until((m) => m.t === 'welcome');
	await b.until((m) => m.t === 'welcome');
	a.send({ t: 'create', mode: 'lunch', hero: 'knight' });
	const lobby = await a.until((m) => m.t === 'lobby');
	b.send({ t: 'join', code: lobby.code, hero: 'witch' });
	await b.until((m) => m.t === 'lobby');
	const guest = { own: [], pity: { f: 0, s: 0 }, cases: 1 };
	a.send({ t: 'circle', op: 'put', w: guest });
	b.send({ t: 'circle', op: 'put', w: guest });
	await b.until((m) => m.t === 'circle' && m.laid?.length === 2);
	b.send({ t: 'circle', op: 'open' });
	const opening = await a.until((m) => m.t === 'circle' && m.phase === 'open');
	assert.equal('pickers' in opening, false, 'no choice step (#484)');
	await a.until((m) => m.t === 'bundle' && m.op === 'opened');
	await b.until((m) => m.t === 'bundle' && m.op === 'opened');
	const pidA = a.messages.find((m) => m.t === 'welcome').pid;
	const own = opening.bundles.findIndex((x) => x.pid === pidA);
	const ownB = 1 - own;
	// A's connection drops during the opening; the circle hands out while A is away.
	a.ws.terminate();
	await wait(150);
	const fromB = b.messages.length;
	const gotB = await b.until((m) => m.t === 'bundle' && m.op === 'got', fromB);
	assert.deepEqual(gotB.content, opening.bundles[ownB].content, 'the connected guest gets their own bundle (control)');
	assert.equal(gotB.by, null, 'no «from the bundle of» mark');
	await b.until((m) => m.t === 'circle' && m.phase === 'idle', fromB);
	// A comes back in the same session: exactly one `got`, with the content of A's own bundle.
	a = await connection(sidA);
	await a.until((m) => m.t === 'welcome');
	const gotA = await a.until((m) => m.t === 'bundle' && m.op === 'got');
	assert.equal(gotA.by, null);
	assert.deepEqual(gotA.content, opening.bundles[own].content);
	await wait(200);
	assert.deepEqual(a.messages.filter(m => m.t === 'bundle').map(m => [m.op, m.id]), [['opened', opening.id], ['got', opening.id]]);
	for (const op of ['opened', 'got']) a.send({ t: 'bundleAck', op, id: opening.id });
	a.send({ t: 'chat', text: 'ok', cid: 'ack-0427' });
	await a.until(m => m.t === 'chat' && m.m?.cid === 'ack-0427');
	// A second reconnect brings nothing again.
	const again = await connection(sidA);
	await again.until((m) => m.t === 'welcome');
	await wait(200);
	assert.equal(again.messages.filter((m) => m.t === 'bundle').length, 0);
});
