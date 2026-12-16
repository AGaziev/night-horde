// #432 CEO review, #484: «Круг у костра» over the real transport. A guest's bundle is rolled by the server from the state the
// browser sent; when that guest's connection is down at the moment the circle hands things out, the result waits in the
// session and arrives once when the same session comes back. A connected guest is the control. node server/circle-transport-test.js
import { SHOP_ITEMS } from '../public/shared/shop.js';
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
	const wallet = {
		schema: 4, uid: '427', og: 0, cases: 1, own: SHOP_ITEMS.map(it => it.id),
		fac: Object.fromEntries(SHOP_ITEMS.map(it => [it.id, it.id === 's_owl' ? 15 : 31])),
		wear: { sign: 's_owl' }, pick: { s_owl: 'copper' },
	};
	fs.writeFileSync(preload, `import { Server } from 'node:http';
import fs from 'node:fs';
import { setTimeout as wait } from 'node:timers/promises';
import { ProgressStore } from ${JSON.stringify(new URL('./storage.js', import.meta.url).href)};
const data = new Map([['players/427.json', JSON.stringify(${JSON.stringify(wallet)})]]);
Object.defineProperty(ProgressStore.prototype, 'backend', {
 set() { Object.defineProperty(this, 'backend', { value: {
  get: async k => {
   if (k === 'players/428.json') {
    while (!fs.existsSync(process.env.HORDE_RUNS_DIR + '/load')) await wait(10);
    return JSON.stringify({ ...JSON.parse(data.get('players/427.json')), uid: '428',
     wear: { weapon: 'w_knife_feather' }, pick: { w_knife_feather: 'copper' } });
   }
   return data.get(k) ?? null;
  },
  put: async (k, v) => data.set(k, v),
 } }); }
});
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
	async function connection(sid, version = PROTO) {
		const ws = new WebSocket(`ws://127.0.0.1:${port}/ws?sid=${sid}&v=${version}`), messages = [];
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
	const session = async uid => (await (await fetch(url + '/api/session', { headers: uid ? { 'x-vibe-user-id': uid } : {} })).json()).sid;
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
	for (const tab of [a, b]) {
		const { id } = await tab.until(m => m.t === 'circleCheck');
		assert.ok(!tab.messages.some(m => m.phase === 'open'));
		tab.send({ t: 'circle', op: 'checked', id, w: guest });
	}
	const opening = await a.until((m) => m.t === 'circle' && m.phase === 'open');
	assert.equal('pickers' in opening, false, 'no choice step (#484)');
	const saved = await a.until((m) => m.t === 'bundle' && m.op === 'opened');
	await b.until((m) => m.t === 'bundle' && m.op === 'opened');
	const pidA = a.messages.find((m) => m.t === 'welcome').pid;
	const own = opening.bundles.findIndex((x) => x.pid === pidA);
	assert.deepEqual(saved.content, opening.bundles[own].content);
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

	// Hold the portal read until after a real lobby response. A forged selection must never fill the gap.
	const coldSid = await session('428');
	const cold = await connection(coldSid);
	cold.send({ t: 'create', hero: 'ranger', wear: { weapon: 'w_knife_office' } });
	assert.equal((await cold.until(m => m.t === 'lobby')).players[0].wear.weapon, null);
	const vow = { id: 's_owl', facet: 'dawn' };
	cold.send({ t: 'vow', vow, rev: 0 });
	await cold.until(m => m.shop === 'wait');
	const waitFrom = cold.messages.length;
	cold.send({ t: 'wear', slot: 'weapon', id: 'w_knife_office' });
	await cold.until(m => m.shop === 'wait', waitFrom);
	fs.writeFileSync(path.join(dir, 'load'), '');
	await cold.until(m => m.t === 'lobby' && m.players[0].wear.facets?.weapon === 'copper');
	cold.send({ t: 'start' });
	assert.equal((await cold.until(m => m.t === 'start')).players[0].facet, 'copper');
	const other = await connection(await session('428'));
	other.send({ t: 'wear', slot: 'weapon', id: 'w_knife_feather', facet: 'lunar' });
	await other.until(m => m.t === 'worn');
	const back = await connection(coldSid);
	assert.equal((await back.until(m => m.t === 'start')).players[0].facet, 'copper', 'current run is frozen');
	const from = back.messages.length;
	back.send({ t: 'quit' });
	const returned = await back.until(m => m.t === 'lobby', from);
	assert.equal(returned.players[0].wear.facets.weapon, 'lunar');
	back.send({ t: 'start' });
	assert.equal((await back.until(m => m.t === 'start', from)).players[0].facet, 'lunar');

	// A second room uses a stored profile, its second device, a guest observer and a stale tab.
	const portal = await connection(await session('427'));
	const second = await connection(await session('427'));
	const stale = await connection(await session('427'), PROTO - 1);
	for (const c of [portal, second, stale]) await c.until(m => m.t === 'prog' && m.srv);
	stale.send({ t: 'open' });
	await stale.until(m => m.shop === 'version');
	portal.send({ t: 'create', hero: 'ranger', wear: { sign: 's_owl', facets: { sign: 'dawn' } } });
	const room = await portal.until(m => m.t === 'lobby');
	assert.deepEqual(room.players[0].wear.facets, { sign: 'copper' });
	const observer = await connection(await session());
	observer.send({ t: 'join', code: room.code, hero: 'witch' });
	await observer.until(m => m.t === 'lobby');
	second.send({ t: 'wear', slot: 'sign', id: 's_owl', facet: 'dawn' });
	await second.until(m => m.shop === 'wear');
	// #428. Both devices act on revision zero. Exactly one command may win.
	portal.send({ t: 'vow', vow, rev: 0, uid: '428' });
	second.send({ t: 'vow', vow, rev: 0 });
	for (const c of [portal, second]) {
		const progress = await c.until(m => m.t === 'prog' && m.vowRev === 1);
		assert.deepEqual(progress.vow, vow);
	}
	const replies = await Promise.all([portal, second].map(c => c.until(m => m.t === 'vowed' || m.shop === 'stale')));
	assert.equal(replies.filter(m => m.t === 'vowed').length, 1);
	assert.ok(!back.messages.some(m => m.vow), 'other UID never receives a vow');
	assert.ok(!observer.messages.some(m => JSON.stringify(m).includes('s_owl') && m.vow));
	portal.send({ t: 'circle', op: 'put', w: guest });
	await portal.until(m => m.t === 'circle' && m.laid.length === 1);
	second.send({ t: 'open' });
	await second.until(m => m.shop === 'circle');
	portal.send({ t: 'circle', op: 'open' });
	const reveal = await observer.until(m => m.t === 'circle' && m.phase === 'open');
	assert.deepEqual(reveal.bundles[0].content, { id: 's_owl', facet: 'dawn', r: 'star' });
	const pending = await second.until(m => m.t === 'prog' && m.cases === 0);
	assert.equal(pending.jr.length, 0);
	assert.equal(pending.bundlePending, true);
	assert.equal((await portal.until(m => m.t === 'circleVow')).id, reveal.id);
	assert.ok(!observer.messages.some(m => m.t === 'circleVow' || m.vow || m.players?.some(p => p.vow)));
	const grant = await second.until(m => m.t === 'prog' && m.jr?.length === 1);
	assert.ok(grant.jr[0].fulfilled);
	assert.equal(grant.vow, null);
	assert.equal(grant.fac.s_owl, 22);
	assert.equal(grant.wear.facets.sign, 'copper');
	second.send({ t: 'wear', slot: 'sign', id: 's_owl', facet: 'dawn' });
	const changed = await observer.until(m => m.t === 'lobby' && m.players[0].wear.facets?.sign === 'dawn');
	assert.equal('fac' in changed.players[0], false);
	assert.ok(!observer.messages.some(m => m.t === 'bundle' || m.t === 'prog' && m.srv));
	assert.equal(observer.messages.filter(m => m.t === 'chat' && m.m?.text.includes('Сова · Рассветная')).length, 1);
});
