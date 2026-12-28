import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { setTimeout } from 'node:timers/promises';
import { test } from 'node:test';
import WebSocket from 'ws';
import { Hub } from './game.js';
import { FX_NAMES, LIVING_PROTOCOL, SnapshotDecoder } from '../public/js/snapshot-codec.js';
import * as codec from './snapshot-codec.js';

const { PROTO, clientProto } = codec;

test('Horde compatibility requires the exact protocol; unannounced test players remain compatible', () => {
	assert.equal(typeof codec.isCompatible, 'function');
	const pid = 900_001;
	try {
		assert.equal(codec.isCompatible(pid), true);
		for (const version of [24, 27, 29, 30, PROTO, PROTO + 1]) {
			clientProto.set(pid, version);
			assert.equal(codec.isCompatible(pid), version === PROTO);
		}
	} finally { clientProto.delete(pid); }
});

test('Horde checks every member before switching rules and starting, including direct Hub callers', () => {
	const frames = [];
	const hub = new Hub((pid, msg) => frames.push({ pid, ...msg }));
	const host = 900_002, hero = 900_003;
	hub.addPlayer(host, 'Host'); hub.addPlayer(hero, 'Hero');
	try {
		hub.handle(host, { t: 'create' });
		const room = hub.players.get(host).room;
		hub.handle(hero, { t: 'join', code: room.code });
		clientProto.set(hero, PROTO - 1);
		hub.handle(host, { t: 'ruleset', id: 'horde' });
		assert.equal(room.isHorde, false, 'an old PvE member must prevent switching everyone into Horde');
		clientProto.set(hero, PROTO);
		hub.handle(host, { t: 'ruleset', id: 'horde' });
		assert.equal(room.isHorde, true);
		hub.handle(hero, { t: 'ready', v: true });
		clientProto.set(hero, PROTO + 1);
		hub.handle(host, { t: 'start' });
		assert.equal(room.state, 'lobby', 'a protocol change after ready must prevent the start');
		assert.equal(frames.some((m) => m.t === 'start'), false);
	} finally { clientProto.delete(host); clientProto.delete(hero); }
});

async function transportServer(t, extra = '') {
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'horde-compatibility-'));
	const preload = path.join(dir, 'ephemeral-port.mjs');
	fs.writeFileSync(preload, `import { Server } from 'node:net';
const listen = Server.prototype.listen;
Server.prototype.listen = function (...args) {
 if (typeof args[0] === 'number') {
  args[0] = 0;
  this.once('listening', () => console.log('TEST_LISTENING:' + this.address().port));
 }
 return listen.apply(this, args);
};\n` + extra);
	const clients = [];
	let output = '', port, origin;
	const child = spawn(process.execPath, ['--import', new URL('../../pm/test-runtime.mjs', import.meta.url).pathname, '--import', preload, new URL('./server.js', import.meta.url).pathname], {
		env: { ...process.env, PORT: '3000', HORDE_RUNS_DIR: dir, VIBE_APP_KEY: '' }, stdio: ['ignore', 'pipe', 'pipe'],
	});
	const exited = once(child, 'exit');
	child.stdout.on('data', (data) => { output += data; port = Number(output.match(/TEST_LISTENING:(\d+)/)?.[1]); });
	child.stderr.on('data', (data) => { output += data; });
	t.after(async () => {
		for (const client of clients) client.socket.terminate();
		child.kill(); await exited;
		fs.rmSync(dir, { recursive: true, force: true });
	});
	let healthy = false;
	for (let i = 0; i < 60; i++) {
		if (port) { origin = `http://127.0.0.1:${port}`; healthy = await fetch(origin + '/health').then((r) => r.ok, () => false); }
		if (healthy) break;
		await setTimeout(50);
	}
	assert.ok(healthy, output);
	async function connect(sid = null, version = PROTO, onOpen = null, living = '') {
		if (!sid) sid = (await (await fetch(origin + '/api/session')).json()).sid;
		const socket = new WebSocket(`ws://127.0.0.1:${port}/ws?sid=${encodeURIComponent(sid)}&v=${version}&living=${living}`);
		const frames = [], client = { sid, socket, frames, send: (msg) => socket.send(JSON.stringify(msg)) };
		clients.push(client);
		if (onOpen) socket.on('open', () => onOpen(client));
		socket.on('message', (data) => frames.push(JSON.parse(data.toString())));
		socket.on('error', () => {});
		client.wait = async (predicate, from = 0) => {
			const until = Date.now() + 3_000;
			while (Date.now() < until) {
				const found = frames.slice(from).find(predicate);
				if (found) return found;
				await setTimeout(10);
			}
			assert.fail('Expected transport frame; received: ' + frames.slice(from).map((m) => m.t + (m.msg ? ':' + m.msg : '')).join(', '));
		};
		client.pid = (await client.wait((m) => m.t === 'welcome')).pid;
		return client;
	}
	async function action(client, msg) {
		const from = client.frames.length;
		client.send(msg);
		return client.wait((m) => m.t === 'err' || m.t === 'lobby' || m.t === 'start', from);
	}
	return { connect, action, origin, output: () => output };
}

test('older Living tabs cannot enter a full night or replace a current tab', { timeout: 15_000 }, async (t) => {
	const { connect, action, origin } = await transportServer(t);
	const current = await connect(null, PROTO, null, LIVING_PROTOCOL);
	const lobby = await action(current, { t:'create', ruleset:'living' });
	assert.equal(lobby.ruleset, 'living');
	for (const version of ['1','2','3','4','5']) {
		const old = await connect(null, PROTO, null, version);
		assert.equal((await action(old, { t:'create', ruleset:'living' })).t, 'err');
		assert.equal((await action(old, { t:'join', code:lobby.code })).t, 'err');
		assert.equal((await action(old, { t:'create' })).ruleset, 'pve');
		const reply = await fetch(origin+'/api/events?sid='+current.sid+'&v='+PROTO+'&living='+version, {signal:AbortSignal.timeout(3000)});
		assert.match(await reply.text(), /обновите страницу/i);
	}
	assert.equal((await action(current, { t:'start' })).ruleset, 'living');
});

test('real WS refuses old or future Horde entry and keeps plain PvE playable', { timeout: 15_000 }, async (t) => {
	const { connect, action, output } = await transportServer(t);
	const legacy = await connect(null, PROTO - 1);
	await legacy.wait((m) => m.t === 'err');
	assert.equal((await action(legacy, { t: 'create', ruleset: 'horde' })).t, 'err', 'old client cannot create Horde');
	assert.equal((await action(legacy, { t: 'create' })).ruleset, 'pve');
	assert.equal((await action(legacy, { t: 'ruleset', id: 'horde' })).t, 'err');
	assert.equal((await action(legacy, { t: 'start' })).ruleset, 'pve', 'plain PvE still accepts the older protocol');
	legacy.send({ t: 'leave' });

	const director = await connect(), future = await connect(null, PROTO + 1);
	director.send({ t: 'create', ruleset: 'horde' });
	const lobby = await director.wait((m) => m.t === 'lobby' && m.ruleset === 'horde');
	for (const client of [legacy, future]) {
		assert.equal((await action(client, { t: 'join', code: lobby.code })).t, 'err', 'mismatched client cannot join Horde');
	}
	assert.doesNotMatch(output(), /handle error|TypeError|ReferenceError/);
});

// #710: the table of pages from v98 (protocol 54). The number of every event outside it is its length plus an index,
// so one more name at the end moves them all: an old page in a classic solo run lost the cone of the Lord's bow.
const FX_54 = [
	'hit', 'shot', 'pend', 'zap', 'ptgt', 'eshot', 'epend', 'shard', 'boom', 'zk', 'lob', 'die', 'tslash', 'hurt',
	'snap', 'orb', 'tfan', 'crescent', 'bell', 'frost', 'ward', 'warn', 'bline', 'brk', 'inv', 'elite', 'boss',
	'slash', 'down', 'up', 'lvl', 'chest', 'slowz', 'duo', 'evo', 'cone', 'item', 'open', 'blink', 'react',
	'banner', 'eorb', 'evt', 'evte', 'altar', 'apulse', 'ovr', 'finw', 'fin', 'absorb', 'lorddie', 'ray',
	'buildring', 'buildbeam', 'forgefx',
];
const importText = (text) => import('data:text/javascript;base64,' + Buffer.from(text).toString('base64'));
// The codec as a page or a server of protocol 54 has it.
async function codec54() {
	const table = /export const FX_NAMES = \[[^]*?\];/;
	const page = fs.readFileSync(new URL('../public/js/snapshot-codec.js', import.meta.url), 'utf8');
	assert.match(page, table);
	const text = page.replace(table, `export const FX_NAMES = ${JSON.stringify(FX_54)};`);
	const url = 'data:text/javascript;base64,' + Buffer.from(text).toString('base64');
	const server = fs.readFileSync(new URL('./snapshot-codec.js', import.meta.url), 'utf8').replaceAll("'../public/js/snapshot-codec.js'", `'${url}'`);
	return { ...await import(url), ...await importText(server) };
}

test('no event changes its number between versions, keys and deltas read the same both ways', async () => {
	assert.deepEqual(FX_NAMES, FX_54, 'the table is closed: send a new event by name');
	const old = await codec54();
	const fx = [['lcue', 'bow', 10, 20], ['hit', 1, 2, 3], ['lcone', 10, 20, .5, 120, 260, 1.2], ['wire', 1, 2, 3, 4, 1], ['thread', 5, 6, 1]];
	for (const [Encoder, Decoder] of [[codec.SnapshotEncoder, old.SnapshotDecoder], [old.SnapshotEncoder, SnapshotDecoder]]) {
		const encoder = new Encoder({ e: 6, g: 4, z: 4, tr: 6, it: 4 }), decoder = new Decoder();
		for (let i = 0; i < 3; i++) {
			const packed = encoder.encode({ t: 's', tm: 10 + i / 10, gd: 0, e: [], g: [], z: [], tr: [], it: [], p: [], fx });
			const wire = JSON.parse(JSON.stringify(i ? packed.delta : packed.key()));
			assert.deepEqual(decoder.decode(wire).fx, fx, i ? 'delta' : 'key');
		}
	}
});

// Brings the Lord into every classic run at once and makes him bow again and again, at every place of the key cycle.
const LORD = `
import { Room } from ${JSON.stringify(new URL('./game.js', import.meta.url).href)};
const tick = Room.prototype.tick;
Room.prototype.tick = function (dt) {
 for (let i = this.state === 'play' && !this.fin?.lord ? 12 : 1; i-- && this.state === 'play';) {
  for (const h of this.heroes.values()) { h.hp = h.maxHp; h.iframes = 9; while (h.offer) this.handle(h.pid, { t: 'skip' }); }
  if (!this.jumped) {
   this.jumped = true;
   this.bossIdx = this.bossAt.length - 1;
   this.time = this.finPlan.pre - .5;
   this.nextEliteT = this.nextInvasionT = Infinity;
  }
  const lord = this.fin?.lord;
  if (lord && !(this.time < this.bowAt)) {
   this.bowAt = this.time + .42; // 13 ticks: no common divisor with the 30 of the key cycle
   lord.immuneT = lord.bs = 0;
   lord.atkAt = Infinity;
   lord.hp = lord.maxHp;
   this.startCombo(lord, [['bow']]);
  }
  tick.call(this, dt);
 }
};
`;

test('real WS and SSE: a page of another version in a classic solo run sees the cone of the Lord', { timeout: 30_000 }, async (t) => {
	const { connect, action, origin, output } = await transportServer(t, LORD);
	const old = await codec54();
	// The frames a page gets, read by its own codec: how many whole cones came in keys and in deltas.
	const cones = (frames, Decoder) => {
		const decoder = new Decoder(), seen = { key: 0, delta: 0 };
		for (const m of frames.filter((f) => f.t === 's')) {
			const snap = decoder.decode(m);
			for (const ev of snap?.fx ?? []) {
				assert.equal(typeof ev[0], 'string', 'every event has a name');
				if (ev[0] === 'lcone' && ev.length === 7 && ev[4] > 0 && ev[5] > 0) seen[m.K === 1 ? 'key' : 'delta']++;
			}
		}
		return seen;
	};
	const enough = (seen) => seen.key > 0 && seen.delta > 1;
	await Promise.all([[54, old.SnapshotDecoder], [PROTO + 1, SnapshotDecoder]].map(async ([version, Decoder]) => {
		const page = await connect(null, version);
		await page.wait((m) => m.t === 'err'); // «update the page» comes after the welcome, it is not the answer to `create`
		await action(page, { t: 'create', hero: 'knight' });
		const start = await action(page, { t: 'start' });
		assert.equal(start.t, 'start');
		for (let i = 0; i < 1200 && !enough(cones(page.frames, Decoder)); i++) await setTimeout(10);
		assert.ok(enough(cones(page.frames, Decoder)), `WS ${version}: ${JSON.stringify(cones(page.frames, Decoder))}`);
		assert.equal(page.frames.some((m) => m.t === 'smithy'), false, 'without the forge there are no threads');
		const stop = new AbortController(), res = await fetch(`${origin}/api/events?sid=${page.sid}&v=${version}`, { signal: stop.signal });
		const frames = [], text = new TextDecoder();
		let rest = '';
		const until = Date.now() + 12_000;
		for await (const chunk of res.body) {
			const parts = (rest + text.decode(chunk, { stream: true })).split('\n\n');
			rest = parts.pop();
			for (const part of parts) if (part.startsWith('data: ')) frames.push(JSON.parse(part.slice(6)));
			if (enough(cones(frames, Decoder)) || Date.now() > until) break;
		}
		stop.abort();
		assert.ok(enough(cones(frames, Decoder)), `SSE ${version}: ${JSON.stringify(cones(frames, Decoder))}`);
	}));
	assert.doesNotMatch(output(), /handle error|TypeError|ReferenceError/);
});

// #710: the threads are rows of p[16] and no longer flashes. A page of another version would show none of them.
test('real WS and SSE never send a run with threads to a page of another version', { timeout: 20_000 }, async (t) => {
	const { connect, action, origin, output } = await transportServer(t);
	const page = await connect();
	await action(page, { t: 'create', hero: 'spearmaiden' });
	assert.equal((await action(page, { t: 'start' })).t, 'start');
	await page.wait((m) => m.t === 's' && m.K === 1);
	for (const version of [54, PROTO - 1, PROTO + 1]) {
		const ws = await connect(page.sid, version);
		await ws.wait((m) => m.t === 'err' && /обновите/.test(m.msg));
		assert.deepEqual([ws.frames[0].t, ws.frames[0].v], ['welcome', PROTO], 'the page learns the version first and reloads');
		assert.equal(ws.frames.some((m) => ['start', 'smithy', 's'].includes(m.t)), false, `WS ${version} got no battle state`);
		const sse = await fetch(`${origin}/api/events?sid=${page.sid}&v=${version}`, { signal: AbortSignal.timeout(3000) }).then((res) => res.text());
		assert.match(sse, new RegExp(`"t":"welcome","v":${PROTO}`));
		assert.doesNotMatch(sse, /"t":"(?:start|smithy|s)"/, `SSE ${version} got no battle state`);
		assert.equal(page.socket.readyState, WebSocket.OPEN, 'the current page goes on');
	}
	assert.doesNotMatch(output(), /handle error|TypeError|ReferenceError/);
});

test('real WS and SSE reject mismatched Horde reconnect without resync, replacing the live connection or accepting stale WS commands', { timeout: 15_000 }, async (t) => {
	const { connect, origin, output } = await transportServer(t);
	const director = await connect(), hero = await connect();
	director.send({ t: 'create', ruleset: 'horde' });
	const lobby = await director.wait((m) => m.t === 'lobby' && m.ruleset === 'horde');
	hero.send({ t: 'join', code: lobby.code });
	await hero.wait((m) => m.t === 'lobby' && m.players.length === 2);
	hero.send({ t: 'ready', v: true });
	await director.wait((m) => m.t === 'lobby' && m.players.some((p) => p.pid === hero.pid && p.ready));
	director.send({ t: 'start' });
	await hero.wait((m) => m.t === 'start' && m.ruleset === 'horde');
	await director.wait((m) => m.t === 'horde');
	for (const version of [27, 29, PROTO - 1, PROTO + 1]) {
		const rejected = await connect(director.sid, version, (client) => client.send({ t: 'leave' }));
		assert.equal(rejected.frames.find((m) => m.t === 'welcome').v, PROTO);
		await rejected.wait((m) => m.t === 'err' && /обновите/.test(m.msg));
		assert.equal(rejected.frames.some((m) => ['start', 'horde', 's'].includes(m.t)), false, 'rejection must not resync Horde');
		for (let i = 0; i < 50 && rejected.socket.readyState !== WebSocket.CLOSED; i++) await setTimeout(10);
		assert.equal(rejected.socket.readyState, WebSocket.CLOSED, 'rejection must close the incompatible connection');
		assert.equal(director.socket.readyState, WebSocket.OPEN, 'rejection must preserve the current connection');
		const from = director.frames.length;
		director.send({ t: 'ping', c: version });
		await director.wait((m) => m.t === 'pong' && m.c === version, from);
		assert.equal(hero.frames.some((m) => m.t === 'over'), false, 'a rejected connection cannot issue leave as the current pid');
	}
	const rejectedSse = await fetch(`${origin}/api/events?sid=${director.sid}&v=${PROTO - 1}`).then((res) => res.text());
	assert.match(rejectedSse, /"t":"welcome"/);
	assert.match(rejectedSse, /"t":"err"/);
	assert.doesNotMatch(rejectedSse, /"t":"(?:start|horde|s)"/);
	assert.equal(director.socket.readyState, WebSocket.OPEN);
	assert.equal((await (await fetch(origin + '/api/busy')).json()).playing, 1);
	assert.doesNotMatch(output(), /handle error|TypeError|ReferenceError/);
});

// #694: the row of the storm caller changed its meaning, so no page of another version may see a run with it.
test('real WS and SSE never send a forge run to a page of another version', { timeout: 20_000 }, async (t) => {
	const { connect, action, origin, output } = await transportServer(t);
	const battle = (m) => ['start', 'smithy', 's'].includes(m.t), others = [53, 54, 56, 57, PROTO + 1];
	const page = await connect();
	await action(page, { t: 'create', hero: 'stormcaller' });
	const start = await action(page, { t: 'start' });
	assert.equal(start.t, 'start');
	await page.wait((m) => m.t === 'smithy');
	await page.wait((m) => m.t === 's' && m.K === 1);
	await page.wait((m) => m.t === 's' && m.K !== 1);
	for (const version of others) {
		const ws = await connect(page.sid, version);
		await ws.wait((m) => m.t === 'err' && /обновите/.test(m.msg));
		for (let i = 0; i < 100 && ws.socket.readyState !== WebSocket.CLOSED; i++) await setTimeout(10);
		assert.equal(ws.socket.readyState, WebSocket.CLOSED, `WS ${version} is closed`);
		assert.equal(ws.frames[0].t, 'welcome');
		assert.equal(ws.frames[0].v, PROTO, 'the page learns the version first and reloads');
		assert.equal(ws.frames.some(battle), false, `WS ${version} got no battle state`);
		const sse = await fetch(`${origin}/api/events?sid=${page.sid}&v=${version}`, { signal: AbortSignal.timeout(3000) }).then((res) => res.text());
		assert.match(sse, new RegExp(`"t":"welcome","v":${PROTO}`));
		assert.doesNotMatch(sse, /"t":"(?:start|smithy|s)"/, `SSE ${version} got no battle state`);
		assert.equal(page.socket.readyState, WebSocket.OPEN, 'the current page goes on');
	}
	// A tab whose reload failed can still play alone from the lobby, but without the forge and its rows.
	const old = await connect(null, 53);
	await action(old, { t: 'create', hero: 'stormcaller' });
	const plain = await action(old, { t: 'start' });
	assert.equal(plain.t, 'start');
	await old.wait((m) => m.t === 's');
	assert.equal(old.frames.some((m) => m.t === 'smithy'), false);
	assert.doesNotMatch(output(), /handle error|TypeError|ReferenceError/);
});

test('#762 Напарник видит ножи Следопыта до и после переподключения, старая вкладка не получает бой', async t => {
	const fixture = `
import { Room } from '${new URL('./game.js', import.meta.url)}';
import { gearOf } from '${new URL('../public/shared/arsenal.js', import.meta.url)}';
const start = Room.prototype.start;
Room.prototype.start = function (...args) {
	if (!start.apply(this, args)) return false;
	const h = this.heroes.get(this.host);
	h.smithy.items = ['teeth', 'rangerRecall', 'rangerSheaf'];
	h.arsenal = gearOf(h.smithy.items);
	for (let i = 0; i < 6; i++) this.spawnEnemy('ghoul', [h], 20, [h.x + 95, h.y + i * 6]);
	this.rebuildGrid();
	return true;
};`;
	const { connect, action, origin } = await transportServer(t, fixture);
	const host = await connect(), ally = await connect();
	const lobby = await action(host, { t: 'create', hero: 'ranger', heroes: ['ranger'] });
	await action(ally, { t: 'join', code: lobby.code, hero: 'knight' });
	await action(ally, { t: 'ready', v: true });
	const start = await action(host, { t: 'start' });
	assert.equal(start.t, 'start');
	const row = frame => new SnapshotDecoder().decode(frame).p.find(p => p[0] === host.pid)?.[16]?.[9];
	const key = frame => frame.t === 's' && frame.K === 1 && row(frame)?.[1]?.length > 0;
	async function compare(client) {
		const frame = await client.wait(key);
		const same = await host.wait(m => m.t === 's' && m.K === 1 && m.sq === frame.sq);
		assert.deepEqual(row(frame), row(same));
	}
	await compare(ally);
	const from = host.frames.length;
	for (const version of [59, PROTO - 1, 66]) {
		const old = await connect(ally.sid, version);
		await old.wait(m => m.t === 'err' && /F5/.test(m.msg));
		assert(!old.frames.some(m => ['s', 'start', 'smithy'].includes(m.t)));
		const sse = await fetch(origin + '/api/events?sid=' + ally.sid + '&v=' + version, { signal: AbortSignal.timeout(3000) });
		const text = await sse.text();
		assert.match(text, /F5/);
		assert.doesNotMatch(text, /"t":"(?:s|start|smithy)"/);
		assert.equal(ally.socket.readyState, WebSocket.OPEN);
	}
	await host.wait(key, from);
	const closed = once(ally.socket, 'close');
	ally.socket.close();
	await closed;
	const back = await connect(ally.sid);
	assert.equal(back.pid, ally.pid);
	assert.equal((await back.wait(m => m.t === 'start')).mobilityRun, start.mobilityRun);
	// После подключения личный полный снимок может прийти между общими. Сверяем ближайший общий снимок.
	const at = back.frames.length;
	const common = await host.wait(key, host.frames.length);
	const other = await back.wait(m => key(m) && m.sq === common.sq, at);
	assert.deepEqual(row(other), row(common));
});
