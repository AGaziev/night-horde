// #724: a portal player closed the tab during a run and opened the room again. The real net.js in a new tab (empty
// sessionStorage) against the real server.js: he is back at his own hero. node server/run-return-test.js
import assert from 'node:assert/strict';
import { test } from 'node:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { setTimeout as wait } from 'node:timers/promises';
import WebSocket from 'ws';
import { Hub } from './game.js';
import { PROTO, clientProto } from './snapshot-codec.js';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'run-return-'));
const preload = path.join(dir, 'listen.mjs');
fs.writeFileSync(preload, `import { Server } from 'node:http';
const listen = Server.prototype.listen;
Server.prototype.listen = function (...args) {
 if (typeof args[0] === 'number') { args[0] = 0; this.once('listening', () => console.log('TEST_LISTENING:' + this.address().port)); }
 return listen.apply(this, args);
};`);
const server = spawn(process.execPath, ['--import', new URL('../../pm/test-runtime.mjs', import.meta.url).pathname, '--import', preload, new URL('./server.js', import.meta.url).pathname], {
	env: { ...process.env, PORT: '3000', HORDE_RUNS_DIR: dir, VIBE_APP_KEY: '' }, stdio: ['ignore', 'pipe', 'inherit'],
});
let output = '';
server.stdout.on('data', (data) => { output += data; });
for (let i = 0; i < 100 && !/TEST_LISTENING:\d+/.test(output); i++) await wait(100);
if (!/TEST_LISTENING:\d+/.test(output)) { server.kill(); throw new Error('the server did not start: ' + output); }
const host = `127.0.0.1:${output.match(/TEST_LISTENING:(\d+)/)?.[1]}`;

// The browser around net.js. Net reads the tab's storage and transport when it is created or connects.
const request = globalThis.fetch;
let tab;
globalThis.WebSocket = WebSocket;
globalThis.sessionStorage = { getItem: (k) => tab.store.get(k) ?? null, setItem: (k, v) => tab.store.set(k, v), removeItem: (k) => tab.store.delete(k) };
globalThis.location = { protocol: 'http:', host, search: '' };
globalThis.fetch = (url, init) => request(new URL(url, `http://${host}`), { ...init, headers: tab.uid ? { 'x-vibe-user-id': tab.uid } : {} });
// Net never stops its heartbeat. The timers must not hold the process: a forced exit would hide failed checks.
const every = globalThis.setInterval;
globalThis.setInterval = (...args) => every(...args).unref();
const { Net } = await import('../public/js/net.js');

const tabs = [];
async function openTab(uid) {
	tab = { uid, store: new Map(), got: [] };
	const me = tab, net = tab.net = new Net();
	const emit = net.emit.bind(net);
	net.emit = (type, msg) => { if (type !== 's') me.got.push({ ...msg, t: type }); emit(type, msg); };
	me.last = (t) => me.got.findLast((m) => m.t === t);
	me.until = async (t, ok = () => true) => {
		for (let i = 0; i < 80; i++) { const m = me.last(t); if (m && ok(m)) return m; await wait(50); }
		assert.fail(`no ${t}; got ${me.got.map((m) => m.t).join()}; last err: ${me.last('err')?.msg}`);
	};
	tabs.push(me);
	await net.start();
	await me.until('welcome');
	return me;
}
const closeTab = async (t) => { t.net.attempt++; clearTimeout(t.net.reconnectTimer); t.net.connected = false; t.net.ws?.close(); await wait(150); };

async function run({ setup = [], ready = () => true, uid = String(1000 + tabs.length) } = {}) {
	const mate = await openTab(String(5000 + tabs.length));
	mate.net.send({ t: 'create', mode: 'night', hero: 'smith' });
	const { code } = await mate.until('lobby');
	const player = await openTab(uid);
	player.net.send({ t: 'join', code, hero: 'witch' });
	await player.until('lobby');
	player.net.send({ t: 'ready', v: true });
	await mate.until('lobby', (m) => m.players.length === 2 && m.players[1].ready);
	for (const msg of setup) mate.net.send(msg);
	await mate.until('lobby', ready);
	mate.net.send({ t: 'start' });
	const start = await player.until('start');
	return { mate, player, code, uid, start, pid: player.last('welcome').pid };
}

test('#724 return to the run from a new tab', { timeout: 60_000 }, async (t) => {
	t.after(async () => {
		for (const x of tabs) await closeTab(x);
		server.kill();
		if (server.exitCode === null && server.signalCode === null) await once(server, 'exit');
		fs.rmSync(dir, { recursive: true, force: true });
	});

	await t.test('the same hero, no second member; also when nobody new may enter', async () => {
		for (const o of [{},
			{ setup: [{ t: 'late-join', allow: false }, { t: 'room-open', open: false }], ready: (m) => !m.lateJoin && !m.open },
			{ setup: [{ t: 'daily', enabled: true }], ready: (m) => m.dailySelected }]) {
			const r = await run(o);
			await closeTab(r.player);
			const back = await openTab(r.uid);
			back.net.send({ t: 'join', code: r.code, hero: 'knight' });
			const start = await back.until('start');
			assert.equal(back.last('welcome').pid, r.pid);
			assert.deepEqual(start.players.map((p) => [p.pid, p.hero]), r.start.players.map((p) => [p.pid, p.hero]));
			assert.equal(back.store.get('nh.sid'), r.player.store.get('nh.sid'), 'a reload of the new tab stays in the run');
			assert.equal(back.last('err'), undefined);
			assert.equal(r.mate.last('late-joined'), undefined, 'the squad sees no newcomer');
			await wait(300);
			assert.equal(back.net.connected, true);
		}
	});

	await t.test('the host comes back too', async () => {
		const r = await run();
		await closeTab(r.mate);
		const back = await openTab(r.mate.uid);
		back.net.send({ t: 'join', code: r.code });
		await back.until('start');
		assert.equal(back.last('welcome').pid, r.mate.last('welcome').pid);
	});

	await t.test('a live first tab keeps the place, strangers and guests never get it', async () => {
		const r = await run();
		const second = await openTab(r.uid);
		second.net.send({ t: 'join', code: r.code });
		assert.equal((await second.until('err')).msg, 'Вы уже участвуете в этом забеге');
		assert.equal(r.player.net.connected, true);
		await closeTab(r.player);
		for (const uid of ['7777', null]) {
			const other = await openTab(uid);
			other.net.send({ t: 'join', code: r.code, uid: r.uid });
			await wait(400);
			assert.equal(other.last('resume'), undefined);
			assert.notEqual(other.last('welcome').pid, r.pid);
			assert.notEqual(other.store.get('nh.sid'), r.player.store.get('nh.sid'));
		}
	});

	await t.test('after an explicit leave the run stays closed', async () => {
		const r = await run();
		r.player.net.send({ t: 'leave' });
		await wait(150);
		const back = await openTab(r.uid);
		back.net.send({ t: 'join', code: r.code });
		assert.equal((await back.until('err')).msg, 'В этот забег вернуться нельзя');
	});
});

test('#724 the kept place: in the run and on its results, not in the lobby and not in the Horde', () => {
	const setup = (ruleset) => {
		const back = [], errs = [];
		const hub = new Hub((pid, msg) => { if (msg.t === 'err') errs.push(msg.msg); });
		hub.onRunEnd = () => new Map();
		hub.isConnected = (pid) => pid !== 2;
		hub.onReturn = (pid, seat) => back.push([pid, seat]);
		for (const [pid, uid] of [[1, 'a'], [2, 'b'], [3, 'c'], [12, 'b']]) { hub.addPlayer(pid, 'P' + pid, uid); clientProto.set(pid, PROTO); }
		hub.handle(1, { t: 'create', mode: 'night', hero: 'knight', ruleset });
		const room = hub.players.get(1).room;
		for (const pid of [2, 3]) hub.handle(pid, { t: 'join', code: room.code, hero: 'witch' });
		return { hub, room, back, errs, join: () => hub.handle(12, { t: 'join', code: room.code, hero: 'witch' }) };
	};
	// A room of its own: in the lobby the second tab takes the place over (#719), so the kept one is gone.
	const lobby = setup('pve');
	lobby.join();
	assert.deepEqual(lobby.back, [], 'the lobby has its own rule');
	const pve = setup('pve');
	pve.room.start();
	pve.join();
	assert.deepEqual(pve.back, [[12, 2]]);
	pve.room.finish(true, 2);
	pve.join();
	assert.deepEqual(pve.back, [[12, 2], [12, 2]], 'the results are his too');
	const horde = setup('horde');
	horde.hub.handle(1, { t: 'start' });
	assert.equal(horde.room.state, 'play');
	horde.join();
	assert.deepEqual(horde.back, []);
	assert.equal(horde.errs.at(-1), 'В Орду нельзя войти после начала матча');
});
