import { test } from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { Room } from './game.js';
import { armRicochet } from './ranger-path.js';
import { tickBossFields } from './boss-items.js';
import { gearOf } from '../public/shared/arsenal.js';

const hooks = registerHooks({
	resolve(id, context, next) {
		return next(id.startsWith('/shared/') ? new URL('../public' + id, import.meta.url).href : id, context);
	},
});
const { Game, E_STRIDE } = await import('../public/js/game.js');
const { Net } = await import('../public/js/net.js');
const { SnapshotDecoder } = await import('../public/js/snapshot-codec.js');
const { drawRicochet, drawCatch } = await import('../public/js/ranger-path.js');
hooks.deregister();

const dt = 1 / 30;
function arena(camera = 1) {
	let packet;
	const room = new Room(
		'KNIFE',
		(pid, m, wire) => {
			if (pid === camera && m.t === 's') packet = wire;
		},
		{ smithy: true, forgeItems: true, forgeLevels: true },
	);
	room.addPlayer(1, 'Герой', 'ranger');
	room.addPlayer(2, 'Напарник', 'witch');
	room.handle(1, { t: 'weapon-paths', enabled: true });
	assert.ok(room.start());
	const [h, ally] = room.heroes.values();
	assert.equal(h.pathDraft, undefined);
	h.smithy.paths = { ricochet: 3 };
	Object.assign(h, { x: 0, y: 0, fx: 1, fy: 0 });
	Object.assign(ally, { x: 0, y: 0 });
	h.mods.critChance = 0;
	const spawn = (x, y, hp = 10000, type = 'ghoul') => {
		const e = room.spawnEnemy(type, [h], 1, [x, y]);
		e.hp = e.maxHp = hp;
		room.rebuildGrid();
		return e;
	};
	const knife = (x, y, a = 0, rank = 3) => {
		const p = room.addProjectile(h, 'knife', a, 600, 30, 1, 0.6, null, 0, { x, y, r: 5, src: room.srcOf('knives') });
		armRicochet(room, p, rank, 1);
		return p;
	};
	const step = () => {
		room.time += dt;
		room.tickNo++;
		room.rebuildGrid();
		room.updateProjectiles(dt);
	};
	return { room, h, ally, spawn, knife, step, packet: () => packet };
}

for (const rank of [1, 2, 3])
	test('Ступень ' + rank + ' проходит по телам в порядке полёта', () => {
		const { room, spawn, knife, step } = arena();
		for (const [x, y] of [
			[100, 0],
			[104, 60],
			[154, 96],
			[210, 120],
		])
			spawn(x, y);
		knife(0, 0, 0, rank);
		for (let i = 0; i < 55; i++) step();
		const hits = room.fx.filter((e) => e[0] === 'pathContact');
		const out = hits.filter((e) => e[6] < 4);
		assert.deepEqual(
			out.map((e) => e[6]),
			rank === 1 ? [0, 1] : [0, 1, 2, 3],
		);
		assert.equal(new Set(out.map((e) => e[4][0])).size, out.length);
		const back = hits.filter((e) => e[6] === 5);
		assert.equal(new Set(back.map((e) => e[4][0])).size, back.length);
		const rest = room.fx.filter((e) => e[0] === 'knifeRest');
		assert.equal(rest.length, 1);
		assert.equal(rest[0][5], Number(rank === 3));
		assert.equal(room.projectiles.length, 0);
	});

test('Одинокий босс получает прямой и возвратный удары, иммунитет оставляет попытку', () => {
	const { room, spawn, knife, step } = arena();
	const boss = spawn(105, 0, 10000, 'ram');
	boss.immuneT = 0.17;
	knife(0, 0);
	for (let i = 0; i < 40; i++) step();
	const hits = room.fx.filter((e) => e[0] === 'pathContact');
	assert.deepEqual(
		hits.map((e) => e[6]),
		[0, 5],
	);
	assert.ok(hits.every((e) => e[3] / 1000 >= boss.immuneT && e[4][0] === boss.id));
	assert.ok(room.fx.some((e) => e[0] === 'knifeRest' && e[5]));
});

test('Стекло и удержание получают долг за оба прохода без искры и сдвига', () => {
	for (const glass of [false, true]) {
		const { room, spawn, knife, step } = arena();
		const enemy = spawn(110, 0);
		if (glass) {
			enemy.glassUntil = 10;
			enemy.glass = { owed: [], at: 5 };
		} else enemy.hold = { debt: true };
		knife(0, 0);
		for (let i = 0; i < 45; i++) step();
		assert.equal(enemy.hp, enemy.maxHp);
		assert.deepEqual([enemy.x, enemy.y], [110, 0]);
		assert.equal(room.fx.filter((e) => e[0] === 'pathContact').length, 0);
		const debt = glass
			? enemy.glass.owed.reduce((n, [v]) => n + v, 0)
			: enemy.hold.owed.reduce((n, d) => n + d.dmg, 0);
		assert.equal(debt, 48);
	}
});

test('Рога, цепь, гвоздь и якорь сохраняют положение жертвы при каждом ударе', () => {
	for (const state of [
		{ hornCarrier: 2 },
		{ chain: {} },
		{ nail: { end: 7, field: {} } },
		{ anchorUntil: 7 },
		{ frozenT: 7 },
	]) {
		const { spawn, knife, step } = arena(),
			e = spawn(100, 0);
		Object.assign(e, state);
		knife(0, 0);
		for (let i = 0; i < 45; i++) step();
		assert.ok(e.hp < e.maxHp);
		assert.deepEqual([e.x, e.y], [100, 0]);
	}
});

test('Личина сохраняет ранг, место, силу Лампады и владельца до возврата', () => {
	const { room, h, spawn, step } = arena();
	const boss = spawn(130, 0, 1e6, 'ram');
	Object.assign(h.bossItems, { ids: ['face', 'lamp', 'lantern'], flames: 2, souls: 0 });
	room.updateWeapon(h, 'knives', Object.assign(h.weapons.get('knives'), { t: 0 }), dt);
	const copy = h.bossItems.echoes[0];
	assert.equal(copy.ricochet, 3);
	assert.ok(copy.lampBoost);
	h.smithy.paths = {};
	h.bossItems.flames = 0;
	h.x = -50;
	for (let i = 0; i < 45; i++) step();
	room.time = copy.at;
	tickBossFields(room, dt);
	const copies = room.projectiles.filter((p) => p.src.weapon === 'face');
	assert.equal(copies.length, 3);
	for (const p of copies) {
		assert.equal(p.x, 0);
		assert.equal(p.owner, h);
		assert.ok(p.ricochet.src.raw && p.ricochet.src.bossItem && p.ricochet.src.lampBoost);
	}
	const lost = boss.hp;
	for (let i = 0; i < 60; i++) step();
	assert.ok(boss.hp < lost);
	assert.ok(room.fx.some((e) => e[0] === 'pathContact' && e[6] === 5 && e[3] > 1500));
	assert.equal(h.bossItems.souls, 0);
});

test('Прицел и Навылет сохраняют залп, два попадания, застрявшие ножи и общий предел', () => {
	const { room, h, spawn, step } = arena();
	h.arsenal = gearOf(['focus', 'pierce', 'teeth', 'special']);
	spawn(85, 0, 1e6);
	spawn(165, 0, 1e6);
	const cast = () => room.updateWeapon(h, 'knives', Object.assign(h.weapons.get('knives'), { t: 0 }), dt);
	cast();
	room.projectiles.length = 0;
	room.fx.length = 0;
	h.arsenalState.still = 1;
	cast();
	assert.equal(room.projectiles.length, 5);
	assert.ok(room.projectiles.every((p) => p.pierce === 2 && Math.abs(p.vy) < 100));
	assert.ok(room.fx.some((e) => e[0] === 'forgefx' && e[2] === 1));
	for (let i = 0; i < 60; i++) step();
	assert.equal(h.arsenalState.needles.length, 5);
	assert.ok(h.arsenalStats.pierce >= 1);
	for (let i = 0; i < 8; i++) cast();
	assert.equal(room.projectiles.length, 15);
	assert.ok(room.projectiles.every((p) => p.ricochet));
});

function paint(rows, time, blocked) {
	const images = [];
	let origin;
	const ctx = {
		save() {},
		restore() {},
		rotate() {},
		translate(x, y) {
			origin = [x, y];
		},
		drawImage(img, sx) {
			images.push([img, sx / 48, ...origin]);
		},
	};
	const art = { get: (id) => (blocked && id === 'path_ranger' ? null : { img: id, cw: 48, ch: 48 }) };
	drawRicochet(ctx, art, rows, time);
	drawCatch(ctx, art, rows, time, { playerPos: () => null });
	return images;
}

for (const camera of [1, 2])
	for (const key of [true, false])
		for (const all of [true, false])
			test('Очередь ножа · камера ' + camera + ' · ключ ' + key + ' · погибли все ' + all, () => {
				const { h, ally, room, spawn, knife, step, packet } = arena(camera);
				Object.assign(h, { x: 99998, y: 0 });
				Object.assign(ally, { x: 99960, y: 0 });
				const net = Object.assign(Object.create(Net.prototype), {
					outbox: [],
					handlers: new Map(),
					snapDec: new SnapshotDecoder(),
				});
				net.resetSnapshots();
				const game = new Game(net);
				game.me = camera;
				game.begin(room.startMsg());
				net.on('s', (m) => game.onSnapshot(m));
				const dead = spawn(99850, 0, 1),
					changed = spawn(99850, 100, all ? 1 : 1000),
					gone = spawn(99850, -100, all ? 1 : 1000);
				const edge = spawn(99850, 210, all ? 1 : 1000);
				edge.r = 45;
				const immune = spawn(99850, -210);
				immune.immuneT = 20;
				immune.boss = true;
				const other = spawn(99850, 310);
				room.time = 10;
				room.snapshot();
				net.receive(packet());
				const previous = game.latest();
				for (const e of [dead, changed, gone, edge, immune]) knife(e.x + e.r + 16, e.y, Math.PI, 1);
				room.onPos(1, { x: h.x + 20, y: 0, fx: 1, fy: 0 });
				assert.equal(h.x, 100000);
				step();
				assert.ok(dead.dead);
				assert.equal(immune.hp, immune.maxHp);
				if (!all) {
					changed.goldUntil = 20;
					gone.x -= 2000;
				}
				room.hurtEnemy(other, 7, ally, room.srcOf('bolt'));
				room.time = 10.1;
				if (key) room.needKey.add(camera);
				room.snapshot();
				assert.equal(JSON.parse(packet()).K === 1, key);
				net.receive(packet());
				const snap = game.latest(),
					contacts = snap.knifeRows.filter((e) => e[0] === 'pathContact');
				assert.deepEqual(new Set(contacts.map((e) => e[4][0])), new Set([dead.id, changed.id, gone.id, edge.id]));
				for (const e of [dead, gone]) {
					assert.ok(!snap.eIdx.has(e.id));
					assert.ok(snap.beforeBreakEnemies.some((v, i) => i % E_STRIDE === 0 && v === e.id));
				}
				if (!all) {
					const state = snap.eIdx.get(changed.id) + 5;
					assert.equal(snap.beforeBreakEnemies[state], previous.e[previous.eIdx.get(changed.id) + 5]);
					assert.notEqual(snap.e[state], snap.beforeBreakEnemies[state]);
				}
				const at = contacts[0][3] / 1000,
					edgeHit = contacts.find((e) => e[4][0] === edge.id);
				game.view.tm = at - 0.00001;
				game.applyEffects();
				assert.equal(paint(snap.knifeRows, game.view.tm).filter((e) => e[1] === 1).length, 0);
				assert.ok(paint(snap.knifeRows, game.view.tm, true).some((e) => e[0] === 'knife'));
				const count = game.numbers.length;
				game.view.tm = at;
				game.applyEffects();
				assert.ok(game.numbers.length > count);
				const [x, y] = edgeHit[5];
				assert.ok(paint(snap.knifeRows, at).some((e) => e[1] === 1 && e[2] === x && e[3] === y));
				assert.ok(paint(snap.knifeRows, at, true).some((e) => e[0] === 'evo_ranger_pop' && e[2] === x));
				assert.equal(Math.hypot(x - 99850, y - 210), 45);
				const n = game.numbers.length;
				net.receive(packet());
				game.applyEffects();
				assert.equal(game.numbers.length, n);
				assert.equal(game.latest().knifeRows, snap.knifeRows);
			});

test('Отскоки и возврат между снимками дают блик и число в кадре касания', () => {
	const { room, spawn, knife, step, packet } = arena(2);
	for (const [x, y] of [
		[100, 0],
		[104, 60],
		[154, 96],
		[210, 120],
	])
		spawn(x, y);
	const net = Object.assign(Object.create(Net.prototype), {
		outbox: [],
		handlers: new Map(),
		snapDec: new SnapshotDecoder(),
	});
	net.resetSnapshots();
	const game = new Game(net);
	game.me = 2;
	game.begin(room.startMsg());
	net.on('s', (m) => game.onSnapshot(m));
	room.snapshot();
	net.receive(packet());
	knife(0, 0);
	const stages = new Set();
	for (let i = 0; i < 42; i++) {
		step();
		if (i % 3 !== 2) continue;
		room.snapshot();
		net.receive(packet());
		const snap = game.latest();
		for (const e of snap.fx.filter((e) => e[0] === 'pathContact')) {
			const [, , , ms, , [x, y], stage, original] = e;
			const at = ms / 1000;
			const frame = snap.knifeRows.find(
				(row) =>
					row[0] === 'knifeTravel' &&
					row[1] <= ms &&
					ms <= row[2] &&
					row.some((id, i) => i >= 3 && (i - 3) % 6 === 0 && id === original && row[i + 1] === stage),
			);
			assert.ok(frame, 'Нужен полёт в точке удара на этапе ' + stage);
			const u = (ms - frame[1]) / (frame[2] - frame[1]);
			const col = frame.findIndex((id, i) => i >= 3 && (i - 3) % 6 === 0 && id === original);
			const px = frame[col + 2] + u * (frame[col + 4] - frame[col + 2]),
				py = frame[col + 3] + u * (frame[col + 5] - frame[col + 3]);
			assert.ok(Math.hypot(px - x, py - y) <= 6, 'Касание в пределах полуширины ножа и округления координат');
			assert.ok(snap.bossHits.some((hit) => hit[6] === at && hit[7] === 'knives'));
			game.view.tm = at - 0.00001;
			game.applyEffects();
			const before = game.numbers.length;
			game.view.tm = at;
			game.applyEffects();
			assert.ok(game.numbers.length > before);
			assert.ok(
				paint(snap.knifeRows, at).some(
					([id, cell, fx, fy]) => id === 'path_ranger' && cell === 1 && fx === x && fy === y,
				),
			);
			stages.add(stage);
		}
	}
	assert.deepEqual([...stages], [0, 1, 2, 3, 5]);
});
