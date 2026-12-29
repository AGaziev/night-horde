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
import { createInterface } from 'node:readline';
import { Readable } from 'node:stream';

async function openServer(t, { holdReady = false } = {}) {
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'daily-legacy-'));
	const preload = path.join(dir, 'listen.mjs');
	fs.writeFileSync(preload, `import { Server } from 'node:http';
const listen = Server.prototype.listen;
Server.prototype.listen = function (...args) {
 if (typeof args[0] === 'number') {
  args[0] = 0;
  this.once('listening', () => process.send(this.address().port));
 }
 return listen.apply(this, args);
};`);
	let output = '';
	const readyFixture = holdReady ? ['--import', new URL('./test-support/hold-ready.mjs', import.meta.url).pathname] : [];
	const server = spawn(process.execPath, [...readyFixture, '--import', new URL('../../pm/test-runtime.mjs', import.meta.url).pathname, '--import', preload, new URL('./server.js', import.meta.url).pathname], {
		env: { ...process.env, PORT: '3000', HORDE_RUNS_DIR: dir, VIBE_APP_KEY: '' }, stdio: ['ignore', 'pipe', 'pipe', 'ipc'],
	});
	const exit = once(server, 'exit'); const sockets = [];
	server.stdout.on('data', data => { output += data; });
	server.stderr.on('data', data => { output += data; });
	t.after(async () => { for (const ws of sockets) ws.terminate(); server.kill(); await exit; fs.rmSync(dir, { recursive: true, force: true }); });
	const port = await Promise.race([
		once(server, 'message', { signal: t.signal }).then(([value]) => value),
		exit.then(() => { throw Error('Сервер завершился: ' + output); }),
	]);
	const url = 'http://127.0.0.1:' + port;
	assert.ok((await fetch(url + '/health', { signal: AbortSignal.timeout(2000) })).ok, output);
	async function connection(sid, protocol, tab = 0) {
		const ws = new WebSocket(`ws://127.0.0.1:${port}/ws?sid=${sid}&v=${protocol}${tab ? `&tab=${tab}` : ''}`), messages = [];
		sockets.push(ws); ws.on('error', () => {}); ws.on('message', raw => messages.push(JSON.parse(raw.toString())));
		const closed = once(ws, 'close');
		await once(ws, 'open');
		const until = async (predicate, from = 0) => { for (let i = 0; i < 100; i++) { const msg = messages.slice(from).find(predicate); if (msg) return msg; await wait(10); } throw Error('message timeout'); };
		return { ws, messages, until, closed, send: msg => ws.send(JSON.stringify(msg)), close: () => ws.terminate() };
	}
	async function events(sid, tab = 0, attempt = 1, version = PROTO) {
		const query = 'sid=' + sid + (tab ? `&tab=${tab}&stream=${attempt}` : '');
		const controller = new AbortController();
		const stream = await fetch(`${url}/api/events?${query}&v=${version}`, { signal: controller.signal });
		const lines = createInterface({ input: Readable.fromWeb(stream.body) })[Symbol.asyncIterator]();
		const close = () => controller.abort();
		t.after(close);
		const messages = [];
		async function until(predicate) {
			for (;;) {
				const { value: line, done } = await lines.next();
				if (done) throw Error('Поток закрылся до ожидаемого сообщения');
				if (!line.startsWith('data: ')) continue;
				const msg = JSON.parse(line.slice(6));
				messages.push(msg);
				if (predicate(msg)) return msg;
			}
		}
		const send = msg => fetch(`${url}/api/send?${query}`, { method: 'POST', body: JSON.stringify(msg) })
			.then(response => assert.equal(response.status, 204));
		return { messages, until, send, close };
	}
	return { url, connection, events, server };
}

for (const legacy of [24, PROTO - 1]) test(`CEO54-3 real transport: protocol ${legacy} normal client works, daily join and active downgrade are denied without dropping the live connection`, { timeout: 20_000 }, async t => {
	const { url, connection } = await openServer(t);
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
	assert.doesNotMatch(sse, /^event: replaced$/m, 'отказ из-за версии не означает вытеснение');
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
	const [code, reason] = await c.closed;
	assert.equal(code, 4000);
	assert.equal(reason.toString(), 'replaced');

	const stream = await fetch(`${url}/api/events?sid=${sid}&v=${PROTO}`, { signal: AbortSignal.timeout(5000) });
	assert.equal(stream.status, 200);
	const next = await connection(sid, PROTO);
	const displaced = await stream.text();
	assert.ok(displaced.includes('"t":"welcome"'));
	assert.ok(/event: replaced\ndata:[^\n]*\n\n$/.test(displaced), 'последнее событие SSE сообщает о вытеснении');
	assert.equal((await next.until(m => m.t === 'welcome')).pid, pid);
	await next.until(m => m.t === 's');
	assert.notEqual((await old.closed)[0], 4000, 'отказ из-за версии не означает вытеснение');
});

for (const transport of ['WS', 'SSE']) {
	for (const legacy of [false, true]) {
		test(`#729: ${transport}, ${legacy ? 'повтор старого клиента' : 'возврат после обрыва'} сохраняет новую вкладку`, { timeout: 20_000 }, async t => {
			const { url, connection } = await openServer(t);
			const session = async (sid = '') => (await fetch(url + '/api/session?sid=' + sid)).json();
			const first = await session();
			const oldTab = legacy ? 0 : first.tab;
			const connect = tab => transport === 'WS'
				? connection(first.sid, PROTO, tab)
				: fetch(`${url}/api/events?sid=${first.sid}&v=${PROTO}${tab ? `&tab=${tab}` : ''}`, { signal: AbortSignal.timeout(5000) });
			const old = await connect(oldTab);
			if (transport === 'WS') await old.until(m => m.t === 'welcome');
			if (!legacy) {
				if (transport === 'WS') { old.ws.terminate(); await old.closed; }
				else await old.body.cancel();
			}
			const next = await session(first.sid);
			assert.equal(next.sid, first.sid);
			const owner = await connection(next.sid, PROTO, next.tab);
			const welcome = await owner.until(m => m.t === 'welcome');
			if (legacy) {
				if (transport === 'WS') assert.equal((await old.closed)[0], 4000);
				else assert.match(await old.text(), /event: replaced/);
			}
			const retry = await connect(oldTab);
			// Дождаться обработки повтора до проверки владельца.
			if (transport === 'WS') {
				const result = await Promise.race([
					retry.closed.then(([code]) => code),
					owner.closed.then(() => 'новая вкладка отключена'),
				]);
				assert.equal(result, 4000);
				assert.equal(retry.messages.length, 0);
			} else {
				const result = await Promise.race([retry.text(), owner.closed.then(() => 'новая вкладка отключена')]);
				assert.match(result, /event: replaced/);
				assert.doesNotMatch(result, /"t":"welcome"/);
			}
			owner.send({ t: 'ping', c: 729 });
			await owner.until(m => m.t === 'pong' && m.c === 729);
			owner.ws.terminate(); await owner.closed;
			const returned = await connection(next.sid, PROTO, next.tab);
			assert.equal((await returned.until(m => m.t === 'welcome')).pid, welcome.pid);
		});
	}
}

for (const transport of ['WS', 'SSE']) {
	test(`#724: старая вкладка возвращается к своему герою по ${transport} с одним sid`, { timeout: 20_000 }, async t => {
		const { url, connection, events } = await openServer(t);
		const session = async () => (await fetch(url + '/api/session', { headers: { 'x-vibe-user-id': '724' } })).json();
		const menu = await connection((await session()).sid, PROTO);
		const owner = await session();
		const game = await connection(owner.sid, PROTO, owner.tab);
		const { pid } = await game.until(m => m.t === 'welcome');
		game.send({ t: 'create', mode: 'night', hero: 'witch' });
		const { code } = await game.until(m => m.t === 'lobby');
		game.send({ t: 'start' });
		const start = await game.until(m => m.t === 'start');
		game.ws.close();
		await game.closed;
		menu.send({ t: 'join', code });
		const { sid } = await menu.until(m => m.t === 'resume');

		const back = transport === 'WS' ? await connection(sid, PROTO) : await events(sid);
		const welcome = await back.until(m => m.t === 'welcome');
		const resumed = await back.until(m => m.t === 'start');
		await back.send({ t: 'ping', c: 724 });
		await back.until(m => m.t === 'pong' && m.c === 724);
		assert.equal(welcome.pid, pid);
		assert.equal(resumed.mobilityRun, start.mobilityRun);
		const squad = msg => msg.players.map(p => [p.pid, p.hero]);
		assert.deepEqual(squad(resumed), squad(start));
		const stale = await connection(owner.sid, PROTO, owner.tab);
		assert.equal((await stale.closed)[0], 4000, 'автоповтор прежней вкладки отклонён');
	});
}

for (const transport of ['WS', 'SSE']) {
	for (const legacy of [false, true]) {
		test(`#729: готовность при смене вкладки, ${transport}, ${legacy ? 'без номера' : 'с номером'}`, { timeout: 15_000 }, async t => {
			const { url, connection, events, server } = await openServer(t, { holdReady: true });
			const session = async sid => (await fetch(url + '/api/session?sid=' + sid)).json();
			const first = await session('');
			const oldTab = legacy ? 0 : first.tab;
			const connect = tab => transport === 'WS' ? connection(first.sid, PROTO, tab) : events(first.sid, tab);
			const old = await connect(oldTab);
			const { pid } = await old.until(m => m.t === 'welcome');
			await old.send({ t: 'create', hero: 'witch' });
			const lobby = await old.until(m => m.t === 'lobby');
			const held = once(server, 'message', { signal: t.signal });
			const pending = old.send({ t: 'ready', v: true });
			// Второй POST задержался целиком. Его адрес уже выбрала прежняя вкладка.
			const delivery = Promise.withResolvers();
			const queued = transport === 'SSE' && delivery.promise.then(() => old.send({ t: 'ready', v: true }));
			assert.equal((await held)[0], 'ready-held');
			old.close(); // Первый сигнал о замене до этой вкладки не дойдёт.
			const next = await session(first.sid);
			const owner = await connect(next.tab);
			assert.equal((await owner.until(m => m.t === 'welcome')).pid, pid);
			const mine = m => m.players.find(player => player.pid === pid);
			const current = await owner.until(m => m.t === 'lobby');
			assert.equal(current.code, lobby.code);
			assert.equal(mine(current).hero, 'witch');
			assert.equal(mine(current).ready, false);
			const delivered = once(server, 'message', { signal: t.signal });
			server.send('deliver-ready');
			assert.equal((await delivered)[0], 'ready-delivered');
			await pending;
			delivery.resolve();
			await queued;
			await owner.send({ t: 'ping', c: 729 });
			await owner.until(m => m.t === 'pong' && m.c === 729);
			assert.equal(mine(owner.messages.findLast(m => m.t === 'lobby')).ready, false);
			const from = owner.messages.length;
			await owner.send({ t: 'ready', v: true });
			assert.equal(mine(await owner.until(m => m.t === 'lobby', from)).ready, true);
			await owner.send({ t: 'start' });
			assert.equal(mine(await owner.until(m => m.t === 'start')).hero, 'witch');
		});
	}
}

test('#729: после обрыва SSE вкладка принимает команды нового потока', { timeout: 10_000 }, async t => {
	const { url, events } = await openServer(t);
	const { sid, tab } = await (await fetch(url + '/api/session')).json();
	const old = await events(sid, tab, 1);
	const { pid } = await old.until(m => m.t === 'welcome');
	const delivery = Promise.withResolvers();
	const queued = delivery.promise.then(() => old.send({ t: 'ping', c: 1 }));
	old.close();
	const current = await events(sid, tab, 2);
	assert.equal((await current.until(m => m.t === 'welcome')).pid, pid);
	delivery.resolve();
	await queued;
	await current.send({ t: 'ping', c: 2 });
	assert.equal((await current.until(m => m.t === 'pong')).c, 2);
});

for (const transport of ['WS', 'SSE']) {
	for (const version of [66, 67, 69]) {
		test(`#868: возврат вкладки ${version} в обычный забег по ${transport}`, {timeout: 20000}, async t => {
			const {url, connection, events} = await openServer(t);
			const {sid} = await (await fetch(url + '/api/session')).json();
			const old = await connection(sid, version);
			await old.until(m => m.t === 'welcome');
			old.send({t: 'create', hero: 'witch', mode: 'lunch'});
			await old.until(m => m.t === 'lobby');
			old.send({t: 'start'});
			const first = await old.until(m => m.t === 'start');
			old.ws.close();
			await old.closed;
			const back = transport === 'WS' ? await connection(sid, version) : await events(sid, 0, 1, version);
			const welcome = await back.until(m => m.t === 'welcome');
			if (version === 66) {
				assert.equal(welcome.v, PROTO);
				await back.until(m => m.t === 'err');
				assert(!back.messages.some(m => m.t === 'start' || m.t === 's'));
				return;
			}
			assert.equal(welcome.v, version);
			assert.equal((await back.until(m => m.t === 'start')).mobilityRun, first.mobilityRun);
			await back.send({t: 'ping', c: 868});
			await back.until(m => m.t === 'pong' && m.c === 868);
		});
	}
}

for (const transport of ['WS', 'SSE']) test('#867: хост видит возврат гостя с прежней версии по ' + transport, { timeout: 15000 }, async t => {
	const { url, connection, events } = await openServer(t);
	const session = async () => (await fetch(url + '/api/session')).json();
	const host = await connection((await session()).sid, PROTO);
	await host.until(m => m.t === 'welcome');
	host.send({ t: 'create', hero: 'smith' });
	const { code } = await host.until(m => m.t === 'lobby');
	host.send({ t: 'weapon-paths', enabled: true });
	await host.until(m => m.t === 'lobby' && m.weaponPaths);
	const { sid, tab } = await session();
	const connect = (version, stream) => transport === 'WS' ? connection(sid, version, tab) : events(sid, tab, stream, version);
	const old = await connect(PROTO - 1, 1);
	const { pid } = await old.until(m => m.t === 'welcome');
	await old.send({ t: 'join', code, hero: 'herald' });
	await host.until(m => m.t === 'lobby' && m.players.length === 2 && !m.weaponPaths);
	await old.send({ t: 'ready', v: true });
	await host.until(m => m.t === 'lobby' && m.players.some(p => p.pid === pid && p.ready));
	const mark = host.messages.length;
	const back = await connect(PROTO, 2);
	assert.equal((await back.until(m => m.t === 'welcome')).pid, pid);
	const restored = await host.until(m => m.t === 'lobby' && m.weaponPaths, mark);
	assert.ok(restored.players.every(p => !p.ready));
	assert.ok((await back.until(m => m.t === 'lobby')).weaponPaths);
	host.send({ t: 'weapon-paths', enabled: false });
	await host.until(m => m.t === 'lobby' && !m.weaponPaths, mark);
	await back.send({ t: 'ready', v: true });
	await host.until(m => m.t === 'lobby' && m.players.some(p => p.pid === pid && p.ready), mark);
	host.send({ t: 'start' });
	assert.equal((await host.until(m => m.t === 'start')).weaponPaths, undefined);
});
