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

for (const legacy of [24, PROTO - 1]) test(`CEO54-3 real transport: protocol ${legacy} normal client works, daily join and active downgrade are denied without dropping the live connection`, { timeout: 20_000 }, async t => {
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'daily-legacy-'));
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
	const exit = once(server, 'exit'); const sockets = [];
	server.stdout.on('data', data => { output += data; port = Number(output.match(/TEST_LISTENING:(\d+)/)?.[1]); });
	server.stderr.on('data', data => { output += data; });
	t.after(async () => { for (const ws of sockets) ws.terminate(); server.kill(); await exit; fs.rmSync(dir, { recursive: true, force: true }); });
	let ready = false;
	for (let i = 0; i < 50 && !ready; i++) {
		if (port) { url = `http://127.0.0.1:${port}`; ready = await fetch(url + '/health', { signal: AbortSignal.timeout(2000) }).then(r => r.ok, () => false); }
		if (!ready) await wait(50);
	}
	assert.ok(ready, output);
	async function connection(sid, protocol) {
		const ws = new WebSocket(`ws://127.0.0.1:${port}/ws?sid=${sid}&v=${protocol}`), messages = [];
		sockets.push(ws); ws.on('error', () => {}); ws.on('message', raw => messages.push(JSON.parse(raw.toString())));
		await once(ws, 'open');
		const until = async (predicate, from = 0) => { for (let i = 0; i < 100; i++) { const msg = messages.slice(from).find(predicate); if (msg) return msg; await wait(10); } throw Error('message timeout'); };
		return { ws, messages, until, send: msg => ws.send(JSON.stringify(msg)) };
	}
	const sid = (await (await fetch(url + '/api/session')).json()).sid;
	let c = await connection(sid, legacy); await c.until(m => m.t === 'welcome');
	c.send({ t: 'create', hero: 'witch' }); await c.until(m => m.t === 'lobby');
	c.send({ t: 'start' }); await c.until(m => m.t === 'start');
	assert.ok(c.messages.some(m => m.t === 'start'), 'legacy ordinary mode remains supported');
	c.send({ t: 'quit' }); await wait(30);
	c = await connection(sid, PROTO); await c.until(m => m.t === 'lobby');
	c.send({ t: 'daily', enabled: true }); const lobby = await c.until(m => m.t === 'lobby' && m.dailySelected);
	const strangerSid = (await (await fetch(url + '/api/session')).json()).sid;
	const stranger = await connection(strangerSid, legacy); stranger.send({ t: 'join', code: lobby.code, hero: 'witch' });
	await stranger.until(m => m.t === 'err' && /испытании/.test(m.msg));
	assert.ok(!stranger.messages.some(m => m.t === 'lobby' && m.code === lobby.code));
	c.send({ t: 'start' }); await c.until(m => m.t === 'start' && m.daily);
	const old = await connection(sid, legacy); await old.until(m => m.t === 'err'); await wait(100);
	assert.equal(old.ws.readyState, WebSocket.CLOSED);
	assert.deepEqual(old.messages.filter(m => !['welcome', 'err'].includes(m.t)), [], 'no over, accepted pick, choices or FX reaches an unupdated client');
	// An old progress handler has no run/FX input on which it could persist a duo or achievement.
	const oldProgress = new Set();
	for (const msg of old.messages) for (const fx of msg.fx ?? []) if (fx[0] === 'duo') oldProgress.add(fx[2]);
	assert.equal(oldProgress.size, 0);
	// #74: the denied same-SID client must not take over or close the live compatible connection (WS and SSE).
	const alive = async label => {
		const from = c.messages.length;
		await c.until(m => m.t === 's', from).catch(() => assert.fail(`${label}: live connection stopped receiving snapshots`));
		assert.equal(c.ws.readyState, WebSocket.OPEN, `${label}: live connection preserved`);
	};
	await alive('WS reject');
	const sse = await fetch(`${url}/api/events?sid=${sid}&v=${legacy}`, { signal: AbortSignal.timeout(5000) }).then(r => r.text());
	assert.match(sse, /"t":"welcome"/);
	assert.match(sse, /"t":"err"/);
	assert.doesNotMatch(sse, /"t":"s"/, 'no snapshot reaches an unupdated SSE client');
	await alive('SSE reject');
	assert.equal((await (await fetch(url + '/api/busy')).json()).playing, 1);
	// A compatible reconnect still replaces the connection and keeps the PID and the Daily run.
	const pid = c.messages.find(m => m.t === 'welcome').pid;
	const re = await connection(sid, PROTO);
	assert.equal((await re.until(m => m.t === 'welcome')).pid, pid);
	await re.until(m => m.t === 's');
	for (let i = 0; i < 50 && c.ws.readyState !== WebSocket.CLOSED; i++) await wait(10);
	assert.equal(c.ws.readyState, WebSocket.CLOSED, 'compatible reconnect replaces the old connection');
	assert.equal((await (await fetch(url + '/api/busy')).json()).playing, 1);
});
