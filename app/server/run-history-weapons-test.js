import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { Room } from './game.js';
import { RunStore, runStore } from './runlog.js';

function archive(t, store = new RunStore()) {
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'horde-weapons-'));
	t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
	store.persist(dir);
	return store;
}

function log(i) {
	return {
		id: 'W' + String(i).padStart(5, '0'), at: new Date(1700000000000 + i * 1000).toISOString(),
		mode: i % 2 ? 'lunch' : 'night', team: [], summary: [],
	};
}

test('#113: последние два личных PvE за пределами кэша, без чтений при старте и повторе', (t) => {
	const store = archive(t);
	store.add(log(1), ['7'], null, { 7: ['traps'] });
	store.add({ ...log(3), ruleset: 'pve' }, ['7', '8'], { title: 'Итоги' }, { 7: ['bomb', 'bomb'], 8: ['orbit'] });
	store.add(log(2), ['7'], null, { 7: ['frost', 1] }); // старый формат без ruleset, вне порядка дат
	for (let i = 4; i < 34; i++) store.add(log(i), ['8'], null, { 8: ['prism'] });
	assert.equal(store.runs.length, 30);
	assert.deepEqual(store.recentWeapons('7', 2), ['bomb', 'frost']);
	for (let i = 34; i < 70; i++) store.add(log(i), ['7']); // без builds
	store.add(log(70), ['7'], null, { 7: 'invalid' });
	store.add(log(71), ['8'], null, { 7: ['wrong-user'] });
	store.add({ ...log(72), daily: { day: '2026-01-01' } }, ['7'], null, { 7: ['daily'] });
	store.add({ ...log(73), ruleset: 'horde' }, ['7'], null, { 7: ['horde'] });
	fs.writeFileSync(path.join(store.dir, 'W00074.json'), JSON.stringify(log(74)));

	const restored = new RunStore();
	const read = t.mock.method(restored, 'read');
	restored.persist(store.dir);
	assert.equal(read.mock.callCount(), 74);
	for (const s of [store, restored]) {
		for (let i = 0; i < 2; i++) {
			assert.deepEqual(s.recentWeapons('7', 2), ['bomb', 'frost']);
			assert.deepEqual(s.recentWeapons('8', 2), ['prism']);
			assert.deepEqual(s.recentWeapons('9', 2), []);
			assert.deepEqual(s.recentWeapons('7', 1), ['bomb']);
		}
	}
	assert.equal(read.mock.callCount(), 74, 'no extra disk reads for offers');
	const publicData = [restored.list(), restored.history('7'), restored.get(log(3).id), restored.getCard(log(3).id)];
	assert.doesNotMatch(JSON.stringify(publicData), /builds|uids|bomb|orbit|prism|frost/);

	restored.add(log(3), ['7'], null, { 7: ['prism'] });
	assert.deepEqual(restored.recentWeapons('7', 2), ['prism', 'frost']);
	fs.rmSync(path.join(store.dir, 'W00003.json'));
	restored.persist(store.dir);
	assert.deepEqual(restored.recentWeapons('7', 2), ['frost', 'traps']);
	fs.writeFileSync(path.join(store.dir, 'W00002.json'), '{');
	restored.persist(store.dir);
	assert.deepEqual(restored.recentWeapons('7', 2), ['traps']);
	restored.add(log(75), ['7'], null, { 7: [] });
	assert.deepEqual(restored.recentWeapons('7', 1), []);
});

test('#113: сбой чтения пропускает сборку только до следующей успешной загрузки', (t) => {
	const store = archive(t);
	store.add(log(1), [7], null, { 7: ['frost'] });
	store.add(log(2), [7], null, { 7: ['bomb'] });
	const read = fs.readFileSync;
	const fault = t.mock.method(fs, 'readFileSync', (file, ...args) => {
		if (file === path.join(store.dir, 'W00002.json')) throw Object.assign(new Error(), { code: 'EIO' });
		return read(file, ...args);
	});
	store.persist(store.dir);
	assert.deepEqual(store.recentWeapons('7', 2), ['frost']);
	fault.mock.restore();
	store.persist(store.dir);
	assert.deepEqual(store.recentWeapons(7, 2), ['bomb', 'frost']);
});

test('#113: вытеснение 501-м забегом удаляет и сборку', (t) => {
	const store = archive(t);
	store.add(log(1), ['7'], null, { 7: ['bomb'] });
	for (let i = 2; i <= 500; i++) store.remember({ log: log(i), uids: ['8'] });
	assert.deepEqual(store.recentWeapons('7', 2), ['bomb']);
	store.add(log(501), ['8']);
	assert.equal(store.get(log(1).id), null);
	assert.deepEqual(store.recentWeapons('7', 2), []);
});

test('#113: после перезапуска Room применяет порог #18 к вернувшемуся игроку', (t) => {
	archive(t, runStore);
	runStore.add(log(1), ['7'], null, { 7: ['bomb'] });
	for (let i = 2; i <= 31; i++) runStore.add(log(i), ['8']);
	runStore.persist(runStore.dir);
	const room = new Room('W113', () => {});
	room.addPlayer(1, 'Аня', 'knight', null, '7');
	room.start();
	const hero = room.heroes.get(1);
	const bomb = { kind: 'weapon', level: 1, id: 'bomb' };
	for (const [roll, expected] of [[0.49, 'prism'], [0.50, 'bomb']]) {
		const out = [bomb];
		room.preferNovelWeapons(hero, out, new Set(['weaponbomb']), [bomb, { ...bomb, id: 'prism' }], () => roll);
		assert.equal(out[0].id, expected);
	}
});
