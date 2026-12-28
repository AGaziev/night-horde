import assert from 'node:assert/strict';
import fs from 'node:fs';
import { test } from 'node:test';
import { Room } from './game.js';
import { Net } from '../public/js/net.js';
import { SnapshotDecoder } from '../public/js/snapshot-codec.js';

const source = fs.readFileSync(new URL('../public/js/game.js', import.meta.url), 'utf8')
	.replaceAll("'/shared/", "'" + new URL('../public/shared/', import.meta.url).href);
const { Game } = await import('data:text/javascript;base64,' + Buffer.from(source).toString('base64'));

function scene(players = 3) {
	const net = Object.assign(Object.create(Net.prototype), { handlers: new Map(), snapDec: new SnapshotDecoder(), outbox: [], sentPings: new Map() });
	const game = new Game(net);
	game.me = 1;
	net.on('start', msg => game.begin(msg));
	net.on('s', msg => game.onSnapshot(msg));
	net.onConnected('WS');
	let wire, dropNext = false;
	const room = new Room('ZONE', (pid, msg, json) => {
		if (pid !== game.me) return;
		if (msg.t === 's') {
			wire = JSON.parse(json);
			if (dropNext) { dropNext = false; return; }
		}
		net.receive(json ?? JSON.stringify(msg));
	});
	net.send = msg => room.handle(game.me, msg);
	for (let pid = 1; pid <= players; pid++) room.addPlayer(pid, 'P' + pid, 'ranger');
	room.start();
	const [fire, salt, lamp] = room.heroes.values();
	room.time = 9;
	room.snapshot();
	room.time = 10;
	for (const [h, id, x] of [[fire, 'camp', -160], [salt, 'salt', 160], [lamp, 'lantern', 0]]) {
		Object.assign(h, { x, y: 0 });
		assert.ok(room.takeRelic(h, id));
		room.handle(h.pid, { t: 'use' });
	}
	const target = room.spawnEnemy('brute', [lamp], 1);
	Object.assign(target, { x: 70, y: 70, hp: 10000 });
	room.rebuildGrid();
	const frame = () => {
		room.snapshot();
		game.view.tm = room.time;
		game.applyEffects();
		return wire;
	};
	const reconnect = () => {
		net.onConnected('WS');
		room.resync(game.me);
	};
	const resume = (beforeKey = () => {}) => {
		reconnect();
		beforeKey();
		assert.equal(frame().K, 1);
	};
	const assets = () => [game.camps.map(z => [z.x, z.y, z.r, z.end]),
		game.salts.map(z => [z.x, z.y, z.r, z.end]), [...game.lights]];
	const server = () => structuredClone({
		heroes: [...room.heroes.values()].map(h => [h.hp, h.xp, h.relicReady, h.relicUses, h.lanternT, h.itemLight.t]),
		zones: [...room.camps, ...room.salts].map(z => [z.x, z.y, z.r, z.t, z.tickT]), target: [target.hp, target.markT],
	});
	return { room, game, net, lamp, frame, reconnect, resume, assets, server, dropNext: () => { dropNext = true; } };
}

test('Возврат восстанавливает костёр, соль и фонарь на оставшиеся 7, 3 и 4 секунды', () => {
	const s = scene();
	s.frame();
	const expected = [[[-160, 0, 120, 18]], [[160, 0, 130, 14]], [[3, { end: 15, beacon: false }]]];
	assert.deepEqual(s.assets(), expected);
	s.room.time = 11;
	const server = s.server();
	for (let i = 0; i < 2; i++) {
		s.resume();
		assert.deepEqual(s.assets(), expected);
		assert.deepEqual(s.server(), server);
		assert.equal(s.game.rings.length, 1);
		assert.deepEqual([s.game.rings[0].t, s.game.rings[0].life], [1, 8]);
	}
	s.game.view.tm = 18;
	s.game.updateEffects(0);
	assert.equal(s.game.rings.length, 0);
	// Срок уже вышел, но очередной такт ещё не убрал зону из серверного массива.
	s.room.time = 14;
	s.resume();
	assert.deepEqual(s.assets(), [expected[0], [], expected[2]]);
	s.room.time = 15;
	s.resume();
	assert.deepEqual(s.assets(), [expected[0], [], []]);
	s.room.time = 18;
	s.resume();
	assert.deepEqual(s.assets(), [[], [], []]);
});

test('Первый кадр восстанавливает направление и возраст ещё видимого луча', () => {
	const s = scene();
	s.frame();
	s.room.time = 10.8;
	s.room.updateRelics(s.lamp, 0.1);
	s.frame();
	const [cone] = s.game.cones;
	assert.equal(cone.pid, s.lamp.pid);
	assert.equal(cone.a, 0.79);
	s.room.time = 11;
	const server = s.server();
	s.resume();
	assert.equal(s.game.cones.length, 1);
	const [restored] = s.game.cones;
	assert.deepEqual([restored.pid, restored.a, restored.range, restored.half], [cone.pid, cone.a, cone.range, cone.half]);
	assert.ok(Math.abs(restored.t - 0.2) < 1e-9);
	assert.deepEqual(s.server(), server);
	s.game.view.tm = 11.25;
	s.game.updateEffects(0);
	assert.equal(s.game.cones.length, 0);
	s.room.time = 11.25;
	s.resume();
	assert.equal(s.game.cones.length, 0);
});

test('Применения в очереди первого ключа не дублируют зоны и импульс', () => {
	const s = scene();
	s.room.updateRelics(s.lamp, 0.1);
	const server = s.server();
	s.room.time = 10.2;
	const uses = [];
	s.game.onEvent = (kind, pid) => { if (kind === 'use') uses.push(pid); };
	s.resume();
	assert.deepEqual(uses, []);
	assert.deepEqual(s.assets(), [[[-160, 0, 120, 18]], [[160, 0, 130, 14]], [[3, { end: 15, beacon: false }]]]);
	assert.equal(s.game.cones.length, 1);
	assert.ok(Math.abs(s.game.cones[0].t - 0.2) < 1e-9);
	assert.deepEqual(s.server(), server);
});

test('Запоздавший ключ учитывает истечение соли и новое применение союзника', () => {
	const s = scene();
	const h = s.room.heroes.get(1);
	s.room.time = 13;
	s.resume(() => {
		s.room.time = 14;
		s.room.removeRelic(h, 'camp');
		assert.ok(s.room.takeRelic(h, 'salt'));
		s.room.handle(h.pid, { t: 'use' });
	});
	assert.deepEqual(s.assets(), [[[-160, 0, 120, 18]], [[-160, 0, 130, 18]], [[3, { end: 15, beacon: false }]]]);
	assert.deepEqual(h.relicUses, { camp: 1, salt: 1 });
});

test('Соло на паузе получает кадр действующего костра сразу при возврате', () => {
	const s = scene();
	s.room.removePlayer(2);
	s.room.removePlayer(3);
	s.frame();
	s.room.time = 11;
	s.room.handle(1, { t: 'pause', v: true });
	assert.equal(s.room.frozen, true);
	s.reconnect();
	assert.equal(s.game.latest()?.tm, 11);
	assert.deepEqual(s.game.camps, [{ x: -160, y: 0, r: 120, end: 18 }]);
});

test('Следующий ключ возвращает соль союзника из потерянного кадра', () => {
	const s = scene(8);
	s.frame();
	s.room.time = 11;
	s.reconnect();
	const ally = s.room.heroes.get(8);
	assert.ok(s.room.takeRelic(ally, 'salt'));
	s.room.handle(ally.pid, { t: 'use' });
	s.dropNext();
	s.room.time = 11.03;
	assert.equal(s.frame().K, 1);
	s.room.time = 11.1;
	s.frame();
	s.room.time = 11.2;
	assert.equal(s.frame().K, 1);
	assert.deepEqual(s.game.salts.map(z => z.end), [14, 15]);
	assert.deepEqual(ally.relicUses, { salt: 1 });
});

test('После потери ключа на паузе костру остаётся семь секунд', () => {
	const s = scene();
	s.room.removePlayer(2);
	s.room.removePlayer(3);
	s.frame();
	s.room.time = 11;
	s.room.handle(1, { t: 'pause', v: true });
	s.dropNext();
	s.reconnect();
	assert.ok(!s.game.latest());
	for (let i = 0; i < 150; i++) s.room.tick(1 / 30);
	assert.equal(s.room.time, 11);
	assert.equal(s.game.latest()?.tm, 11);
	assert.deepEqual(s.game.camps.map(z => z.end), [18]);
	assert.deepEqual(s.room.heroes.get(1).relicUses, { camp: 1 });
});

test('Пауза сразу после потери ключа при возврате восстанавливает костёр', () => {
	const s = scene();
	s.room.removePlayer(2);
	s.room.removePlayer(3);
	s.frame();
	s.room.time = 10.9;
	s.reconnect();
	s.dropNext();
	for (let i = 0; i < 3; i++) s.room.tick(1 / 30);
	assert.ok(!s.game.latest());
	const pausedAt = s.room.time;
	s.net.send({ t: 'pause', v: true });
	assert.equal(s.room.frozen, true);
	s.room.tick(1 / 30);
	assert.equal(s.room.time, pausedAt);
	assert.equal(s.game.latest()?.tm, 11);
	assert.deepEqual(s.game.camps.map(z => z.end), [18]);
	assert.deepEqual(s.room.heroes.get(1).relicUses, { camp: 1 });
});

test('Последний импульс остаётся виден после окончания света Фонаря', () => {
	const s = scene();
	s.frame();
	s.room.time = 14.9;
	s.room.updateRelics(s.lamp, 0.1);
	s.frame();
	s.room.time = 15.1;
	s.resume();
	assert.equal(s.game.lights.size, 0);
	assert.deepEqual(s.game.cones.map(c => c.born), [14.9]);
	s.game.view.tm = 15.35;
	s.game.updateEffects(0);
	assert.equal(s.game.cones.length, 0);
});

test('После второй потери на паузе клиент повторяет запрос до получения ключа', t => {
	let now = 0;
	t.mock.method(performance, 'now', () => now);
	const s = scene();
	s.room.removePlayer(2);
	s.room.removePlayer(3);
	s.frame();
	s.room.time = 11;
	s.room.handle(1, { t: 'pause', v: true });
	s.dropNext();
	s.reconnect();
	s.dropNext();
	s.room.tick(1 / 30);
	assert.ok(!s.game.latest());
	now += 2000;
	s.net.heartbeat();
	s.room.tick(1 / 30);
	assert.equal(s.game.latest()?.tm, 11);
	assert.deepEqual(s.game.camps.map(z => z.end), [18]);
	const received = s.room.snapCodec.sq;
	now += 2000;
	s.net.heartbeat();
	s.room.tick(1 / 30);
	assert.equal(s.room.snapCodec.sq, received);
});
