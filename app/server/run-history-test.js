import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { setTimeout } from 'node:timers/promises';
import { test } from 'node:test';
import { RELICS } from '../public/shared/content.js';
import { Hub, Room } from './game.js';
import { RunStore, runStore } from './runlog.js';

function tempDir(t) {
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'horde-history-'));
	t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
	return dir;
}

function fixture(i) {
	return {
		id: 'Z' + String(i).padStart(5, '0'), at: new Date(1_700_000_000_000 + i * 1000).toISOString(),
		v: 'v29', win: false, time: 45, team: [{ name: 'Аня', hero: 'witch', level: 1 }],
		summary: ['Сводка забега ' + i],
	};
}

test('листы истории ограничены 20 записями и фильтруются по участнику среди 500 сохранённых забегов', (t) => {
	const dir = tempDir(t);
	const archive = new RunStore();
	archive.persist(dir);
	for (let i = 1; i <= 501; i++) archive.add(fixture(i), i <= 100 ? ['111'] : ['222']);

	const restored = new RunStore();
	restored.persist(dir);
	assert.equal(fs.readdirSync(dir).length, 500);
	assert.equal(restored.get('Z00001'), null);
	assert.deepEqual(restored.get('Z00002'), fixture(2));
	assert.equal(restored.list().length, 30);
	const history = restored.history('111');
	assert.deepEqual(history.mine.map(({ id }) => id), Array.from({ length: 20 }, (_, i) => 'Z00' + String(100 - i).padStart(3, '0')));
	assert.deepEqual(history.recent.map(({ id }) => id), Array.from({ length: 20 }, (_, i) => 'Z00' + (501 - i)));
	assert.deepEqual(restored.history(null).mine, []);
});

test('при первом запуске старые логи переходят в общую историю и остаются после удаления временной папки', (t) => {
	const root = tempDir(t);
	const legacy = path.join(root, 'old');
	const dir = path.join(root, 'new');
	fs.mkdirSync(legacy);
	const old = fixture(1);
	fs.writeFileSync(path.join(legacy, old.id + '.json'), JSON.stringify(old));
	fs.writeFileSync(path.join(legacy, 'BAD000.json'), '{');
	const archive = new RunStore();
	archive.persist(dir, legacy);
	fs.rmSync(legacy, { recursive: true });
	const restored = new RunStore();
	restored.persist(dir);
	assert.deepEqual(restored.get(old.id), old);
	assert.equal(restored.history('111').recent[0].id, old.id);
	assert.deepEqual(restored.history('111').mine, []);
});

test('подобранный рог и потраченный тотем остаются у получателя в итогах и после чтения архива', (t) => {
	const dir = tempDir(t);
	runStore.persist(dir);
	const room = new Room('RELICS', () => {});
	room.addPlayer(1, 'P1', 'ranger');
	room.addPlayer(2, 'P2', 'witch');
	room.start();
	const [giver, recipient] = room.heroes.values();
	recipient.x = giver.x;
	recipient.y = giver.y;
	assert.ok(room.takeRelic(giver, 'totem'));
	assert.ok(room.takeRelic(giver, 'horn'));
	assert.ok(room.takeRelic(giver, 'cloak', 'totem'));
	assert.ok(room.takeRelic(giver, 'smoke', 'horn'));
	room.updateRelicDrops();
	assert.deepEqual([...recipient.relics], ['totem', 'horn']);
	recipient.iframes = 0;
	room.hurtPlayer(recipient, 1e6, 'boss');
	assert.ok(recipient.totemUsed);
	assert.deepEqual([...recipient.relics], ['horn']);
	room.finish(false);

	const archive = new RunStore();
	archive.persist(dir);
	const { runId, log, card } = room.overMsg;
	for (const result of [log, archive.get(runId)]) {
		const player = result.team.find((p) => p.pid === recipient.pid);
		assert.deepEqual(player.build.relics, ['totem', 'horn']);
	}
	for (const result of [card, archive.getCard(runId)]) {
		const player = result.players.find((p) => p.pid === recipient.pid);
		assert.deepEqual(player.items.map(([, name]) => name), [RELICS.totem.name, RELICS.horn.name]);
	}
});

for (const giftFirst of [true, false]) {
	const order = giftFirst ? 'подарок до сундука' : 'сундук до подарка';
	test(`повторный рог (${order}) указан один раз с двумя применениями в итогах и архиве`, (t) => {
		const dir = tempDir(t);
		runStore.persist(dir);
		const room = new Room(giftFirst ? 'GIFT' : 'CHEST', () => {});
		room.addPlayer(1, 'P1', 'ranger');
		room.addPlayer(2, 'P2', 'witch');
		room.start();
		const [giver, recipient] = room.heroes.values();
		recipient.x = giver.x;
		recipient.y = giver.y;
		assert.ok(room.takeRelic(giver, 'cloak'));
		assert.ok(room.takeRelic(giver, 'horn'));
		assert.ok(room.takeRelic(recipient, 'totem'));

		function pick(hero, id, drop) {
			hero.offer = [room.relicCard(hero, id)];
			room.handle(hero.pid, { t: 'pick', i: 0, drop });
			assert.ok(hero.relics.has(id));
		}
		function giveHorn() {
			pick(giver, 'salt', 'horn');
			room.updateRelicDrops();
			assert.ok(recipient.relics.has('horn'));
		}

		if (giftFirst) giveHorn();
		else pick(recipient, 'horn');
		room.onUse(recipient.pid);
		assert.equal(recipient.relicUses.horn, 1);
		pick(recipient, 'smoke', 'horn');
		if (giftFirst) pick(recipient, 'horn', 'smoke');
		else {
			// Для подбора с земли нужно свободное место под активный предмет.
			room.removeRelic(recipient, 'smoke');
			giveHorn();
		}
		room.onUse(recipient.pid);
		assert.equal(recipient.relicUses.horn, 2);
		recipient.iframes = 0;
		room.hurtPlayer(recipient, 1e6, 'boss');
		assert.ok(recipient.totemUsed);
		room.finish(false);

		const { runId, log, card } = room.overMsg;
		const archive = new RunStore();
		archive.persist(dir);
		for (const result of [card, archive.getCard(runId)]) {
			const player = result.players.find((p) => p.pid === recipient.pid);
			assert.deepEqual(player.items.map(([, name, uses]) => [name, uses]), [
				[RELICS.totem.name, 0], [RELICS.horn.name, 2], [RELICS.smoke.name, 0],
			]);
		}
		for (const result of [log, archive.get(runId)]) {
			const sender = result.team.find((p) => p.pid === giver.pid);
			assert.deepEqual(sender.relicGifts, [[room.time, 'horn', recipient.pid]]);
			const player = result.team.find((p) => p.pid === recipient.pid);
			assert.deepEqual(player.build.relics, ['totem', 'horn', 'smoke']);
		}
	});
}

test('завершённый забег сохраняет участников по ID, а HTTP и игровые сообщения не раскрывают ID', async (t) => {
	const dir = tempDir(t);
	runStore.persist(dir);
	fs.writeFileSync(path.join(dir, 'Z00001.json'), JSON.stringify(fixture(1)));
	const messages = [];
	const hub = new Hub((pid, msg) => messages.push(msg));
	hub.addPlayer(1, 'Аня', '12345678');
	hub.addPlayer(2, 'Аня', '87654321');
	hub.handle(1, { t: 'create', hero: 'witch', mode: 'lunch' });
	const room = hub.players.get(1).room;
	hub.handle(2, { t: 'join', code: room.code, hero: 'ranger' });
	room.start();
	hub.handle(2, { t: 'leave' });
	room.time = 91;
	room.finish(false);
	const log = room.lastLog;
	assert.doesNotMatch(JSON.stringify(messages), /12345678|87654321/);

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
	let output = '', port;
	const server = spawn(process.execPath, ['--import', new URL('../../pm/test-runtime.mjs', import.meta.url).pathname, '--import', preload, new URL('./server.js', import.meta.url).pathname], {
		env: { ...process.env, PORT: '3000', HORDE_RUNS_DIR: dir, VIBE_APP_KEY: '' }, stdio: ['ignore', 'pipe', 'pipe'],
	});
	const closed = once(server, 'exit');
	server.stdout.on('data', data => { output += data; port = Number(output.match(/TEST_LISTENING:(\d+)/)?.[1]); });
	server.stderr.on('data', data => { output += data; });
	t.after(async () => { server.kill(); await closed; });
	const request = (route, uid) => fetch('http://127.0.0.1:' + port + route, {
		headers: uid ? { 'X-Vibe-User-Id': uid } : {},
	});
	let ready = false;
	for (let i = 0; i < 50 && !ready; i++) {
		if (port) ready = await request('/health').then((r) => r.ok, () => false);
		if (!ready) await setTimeout(50);
	}
	assert.ok(ready, 'сервер запустился с архивом из предыдущего процесса: ' + output);
	const history = async (uid, query = '') => {
		const res = await request('/api/runs/history' + query, uid);
		assert.equal(res.status, 200);
		assert.equal(res.headers.get('cache-control'), 'no-store');
		const text = await res.text();
		assert.doesNotMatch(text, /12345678|87654321/);
		return JSON.parse(text);
	};
	for (const uid of ['12345678', '87654321']) {
		const rows = await history(uid);
		assert.equal(rows.personal, true);
		assert.deepEqual(rows.mine, rows.recent.slice(0, 1));
		assert.deepEqual(rows.mine[0], {
			id: log.id, at: log.at, v: log.v, mode: 'lunch', ruleset: 'pve', win: false, grade: 0, time: 91,
			players: [{ name: 'Аня', hero: 'witch', level: 1 }],
		});
	}
	const other = await history('11111111', '?uid=12345678');
	assert.equal(other.personal, true);
	assert.deepEqual(other.mine, []);
	for (const uid of [null, 'user-12345678']) {
		const guest = await history(uid);
		assert.equal(guest.personal, false);
		assert.deepEqual(guest.mine, []);
		assert.equal(guest.recent[0].id, log.id);
	}
	assert.deepEqual(await (await request('/api/runs/' + log.id)).json(), JSON.parse(JSON.stringify(log)));
	assert.equal(await (await request('/api/runs/' + log.id.toLowerCase() + '.summary')).text(), log.summary.join('\n'));
	assert.equal((await request('/api/runs/MISS00.summary')).status, 404);
	const restoredCard = await request('/api/runs/' + log.id.toLowerCase() + '.card');
	assert.equal(restoredCard.status, 200);
	assert.deepEqual(await restoredCard.json(), JSON.parse(JSON.stringify(room.overMsg.card)));
	const legacyCard = await request('/api/runs/Z00001.card');
	assert.equal(legacyCard.status, 200);
	assert.deepEqual((await legacyCard.json()).players.map(({ name, hero, level, bestHit }) => ({ name, hero, level, bestHit })), [
		{ name: 'Аня', hero: 'witch', level: 1, bestHit: null },
	]);
	assert.equal((await request('/api/runs/MISS00.card')).status, 404);
});
