import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SnapshotDecoder } from '../public/js/snapshot-codec.js';
import { FINALE } from '../public/shared/content.js';
import { Room } from './game.js';
import { soloRoomWithLord } from './finale-lord-fixture.js';

test('ключ и дельта отличают последнее окно от оглушения при одинаковом остатке бонуса', () => {
	const room = soloRoomWithLord(Room);
	const lord = room.fin.lord;
	const end = room.time + 5;
	let packet;
	room.send = (pid, msg, json) => { if (msg.t === 's') packet = JSON.parse(json); };
	function sample(kind, duration) {
		room.time = end - duration;
		room.lordOpen(lord, kind);
		room.snapshot(); // Событие открытия уже прошло до подключения.
		room.time = end - 1;
		room.resync(1);
		const plain = room.snapshot();
		assert.equal(packet.K, 1);
		const decoder = new SnapshotDecoder();
		const key = decoder.decode(packet);
		assert.deepEqual(key.fin, plain.fin);
		assert.deepEqual(key.fx, []);
		assert.deepEqual(key.fin.slice(7), [1, 0, Number(kind === 'last')]);

		// Пока округлённый остаток уже нулевой, точный серверный бонус ещё действует.
		room.time = end - .03;
		// Плановый ключ отправляется каждый десятый снимок. Для проверки дельты
		// достаточно следующего пакета с тем же состоянием.
		room.snapshot();
		if (packet.K) { decoder.decode(packet); room.snapshot(); }
		assert.equal(packet.K, undefined);
		assert.deepEqual(decoder.decode(packet).fin.slice(7), [0, 0, Number(kind === 'last')]);
		room.time = end;
		assert.equal(room.snapshot().fin[9], 0);
		return key.fin.slice(0, 9);
	}
	assert.deepEqual(sample('last', FINALE.open.last), sample('crash', FINALE.open.crash));
});

test('на первом такте диска Отмашки под критом ключ уже гасит ядро', () => {
	const room = soloRoomWithLord(Room);
	const lord = room.fin.lord;
	room.lordOpen(lord, 'heart');
	for (let i = 0; i < 35; i++) room.time += 1 / 30;
	assert.equal(room.snapshot().fin[9], 1);
	room.time += 1 / 30;
	room.updateTimers();
	room.fx.push(['hit', lord.x, lord.y, 99, 1, 1]);
	let key;
	room.send = (pid, msg, json) => { if (msg.t === 's') key = JSON.parse(json); };
	room.resync(1);
	room.snapshot();
	assert.equal(key.K, 1);
	const snap = new SnapshotDecoder().decode(key);
	assert.ok(snap.fx.some(ev => ev[0] === 'warn' && ev[3] === FINALE.atk.slap.r));
	assert.ok(snap.fx.some(ev => ev[0] === 'hit' && ev[4] === 1));
	assert.equal(snap.fin[9], 0);
});
