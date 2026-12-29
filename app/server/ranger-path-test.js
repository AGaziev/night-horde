import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import { decodePng } from './test-png.js';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { Room } from './game.js';
import { armRicochet } from './ranger-path.js';
import { Sprites } from '../public/js/sprites.js';
import manifest from '../public/sprites/manifest.json' with { type: 'json' };
import { tickBossFields } from './boss-items.js';
import { gearOf } from '../public/shared/arsenal.js';

const hooks = registerHooks({
	resolve(id, context, next) {
		return next(id.startsWith('/shared/') ? new URL('../public' + id, import.meta.url).href : id, context);
	},
});
const { Game, E_STRIDE } = await import('../public/js/game.js');
const { Renderer } = await import('../public/js/render.js');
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

function paint(rows, time, blocked, atlas) {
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
	const art = atlas ?? { get: (id) => (blocked && id === 'path_ranger' ? null : { img: id, cw: 48, ch: 48, frames: manifest[id].frames }) };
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

// Настоящие проходы Renderer. На выходе фиксируем ID стоящих и листы падения.
function paintBodies(game, a, b, tm) {
	const standing = new Map(), falls = [];
	const et = (tm - a.tm) / (b.tm - a.tm);
	Object.assign(game.view, { a, b, tm, t: et, et });
	game.applyEffects();
	const renderer = Object.assign(Object.create(Renderer.prototype), {
		ecount: new Uint16Array(64), tmp: {}, elites: [], visible: () => true,
		drawWindupWarnings() {}, drawStates() {}, facing: () => 1,
		drawType(ctx, type, count) {
			for (let k = 0; k < count; k++) standing.set(this.eid[type][k], [this.ex[type][k], this.ey[type][k]]);
		},
		sprites: { get: id => ({ img: id, flip: id, cw: 48, ch: 48, ax: 24, ay: 24 }) },
	});
	for (const name of ['ex', 'ey', 'eh', 'eid', 'edx', 'est']) {
		renderer[name] = Array.from({ length: 64 }, () => new Float64Array(8));
	}
	const ctx = new Proxy({ drawImage: id => falls.push(id) }, { get: (o, k) => o[k] ?? (() => {}) });
	renderer.drawEnemyFalls(ctx, game, tm);
	renderer.drawEnemies(ctx, game.view, tm);
	return { standing, falls };
}

for (const camera of [1, 2]) for (const key of [true, false]) for (const stage of [0, 1, 5]) {
	test('Падение в кадре ножа · этап ' + stage + ' · камера ' + camera + ' · ключ ' + key, () => {
		const { room, h, ally, spawn, knife, packet } = arena(camera);
		room.spawn = () => {};
		h.weapons.clear();
		ally.weapons.clear();
		const first = spawn(75, 0, stage === 0 ? 1 : stage === 5 ? 40 : 1000);
		const second = spawn(137, 0, stage === 1 ? 1 : 1000);
		first.speed = second.speed = 0;
		const victim = stage === 1 ? second : first;
		const neighbour = victim === first ? second : first;
		const net = Object.assign(Object.create(Net.prototype), {
			outbox: [], handlers: new Map(), snapDec: new SnapshotDecoder(),
		});
		net.resetSnapshots();
		const game = new Game(net);
		game.me = camera;
		game.begin(room.startMsg());
		net.on('s', m => game.onSnapshot(m));
		room.tickNo = 1;
		room.snapshot();
		net.receive(packet());
		knife(0, 0);
		for (let i = 0; i < 45; i++) {
			const wire = packet(), a = game.latest();
			if (key) room.needKey.add(camera);
			room.step(dt);
			if (wire === packet()) continue;
			net.receive(packet());
			const b = game.latest();
			const impact = b.fx.find(e => e[0] === 'pathContact' && e[4][0] === victim.id && e[6] === stage);
			if (!impact) continue;
			assert.equal(JSON.parse(packet()).K === 1, key);
			const at = impact[3] / 1000;
			assert.ok(a.tm < at && at < b.tm, 'Удар внутри интервала ' + [a.tm, at, b.tm]);
			assert.ok(victim.dead && !neighbour.dead);
			const before = paintBodies(game, a, b, at - .00001);
			assert.ok(before.standing.has(victim.id));
			assert.deepEqual(before.falls, []);
			const count = game.numbers.length;
			const contact = paintBodies(game, a, b, at);
			assert.ok(game.numbers.length > count);
			assert.ok(paint(b.knifeRows, at).some(([, cell, x, y]) =>
				cell === 1 && x === impact[5][0] && y === impact[5][1]));
			assert.deepEqual(contact.falls, ['fall_ghoul']);
			assert.deepEqual(game.enemyFalls.map(f => f.id), [victim.id]);
			assert.ok(!contact.standing.has(victim.id) && contact.standing.has(neighbour.id));
			net.receive(packet());
			const end = paintBodies(game, a, b, b.tm);
			assert.ok(!end.standing.has(victim.id) && end.standing.has(neighbour.id));
			assert.deepEqual(end.falls, ['fall_ghoul']);
			return;
		}
		assert.fail('Нет смертельного контакта на этапе ' + stage);
	});
}

test('Свободное тело отскакивает на контакте, сосед на якоре сохраняет позу', () => {
	const { room, spawn, knife, step, packet } = arena();
	const target = spawn(75, 0), anchored = spawn(75, 60);
	anchored.anchorUntil = 5;
	const decoder = new SnapshotDecoder(), game = new Game({});
	game.me = 1;
	game.begin(room.startMsg());
	room.snapshot();
	game.onSnapshot(decoder.decode(JSON.parse(packet())));
	const a = game.latest();
	for (const e of [target, anchored]) knife(43, e.y);
	step();
	assert.ok(target.hp < target.maxHp && anchored.hp < anchored.maxHp);
	room.time = .1;
	room.snapshot();
	game.onSnapshot(decoder.decode(JSON.parse(packet())));
	const b = game.latest();
	const at = b.knifeRows.find(e => e[0] === 'pathContact')[3] / 1000;
	const before = paintBodies(game, a, b, at - .00001).standing;
	assert.deepEqual(before.get(target.id), [75, 0]);
	assert.deepEqual(before.get(anchored.id), [75, 60]);
	const onHit = paintBodies(game, a, b, at).standing;
	assert.deepEqual(onHit.get(target.id), [target.x, -6]);
	assert.deepEqual(onHit.get(anchored.id), [75, 60]);
});

test('Одно лезвие в кадре поворота и возврата, в том числе без PNG пути', () => {
	const rows = [
		['knifeTravel', 0, 100, 4, 0, 10, 0, 60, 0],
		['knifeTravel', 100, 200, 4, 1, 60, 0, 90, 15],
		['knifeTravel', 200, 350, 4, 5, 90, 15, 5, 0],
	];
	for (const [at, cell] of [[.05, 0], [.1, 3], [.15, 3], [.2, 3], [.3, 3]]) {
		const loaded = paint(rows, at, false), blocked = paint(rows, at, true);
		assert.deepEqual(loaded.map(r => r.slice(0, 2)), [['path_ranger', cell]]);
		assert.deepEqual(blocked.map(r => r.slice(0, 2)), [['knife', 0]]);
		assert.deepEqual(loaded[0].slice(2), blocked[0].slice(2));
	}
});

test('Возврат идёт ручкой вперёд, а сноп меньше ножа и гаснет к 140 мс', () => {
	for (const [dx, dy] of [[40, 0], [-40, 0], [15, 30], [-15, -30]]) {
		const draws = [];
		let angle;
		const ctx = {
			save() { angle = 0; }, restore() {}, translate() {}, rotate(r) { angle = r; },
			drawImage(img, sx, sy, sw, sh, x, y, width) { draws.push({ cell: sx / sw, angle, width }); },
		};
		const atlas = { get: () => ({ img: { width: 192 }, cw: 48, ch: 48 }) };
		const travel = stage => ['knifeTravel', 100, 200, 7, stage, 0, 0, dx, dy];
		const hit = ['pathContact', 1, 'ricochet', 110, [4], [dx, dy], 5, 7];
		drawRicochet(ctx, atlas, [travel(0)], .15);
		drawRicochet(ctx, atlas, [travel(5), hit], .15);
		const [thrown, spark, back] = draws;
		assert.deepEqual(draws.map(d => d.cell), [0, 1, 3]);
		assert.deepEqual([thrown.width, back.width], [39, 58]);
		assert.ok(Math.cos(back.angle) * dx + Math.sin(back.angle) * dy < -.99 * Math.hypot(dx, dy));
		assert.ok(spark.width < back.width);
		drawRicochet(ctx, atlas, [hit], .110);
		drawRicochet(ctx, atlas, [[...hit.slice(0, 6), 0, 7]], .110);
		assert.deepEqual(draws.slice(-2).map(d => d.width), [34, 44]);
		drawRicochet(ctx, atlas, [hit], .249);
		drawRicochet(ctx, atlas, [hit], .250);
		assert.equal(draws.length, 6);
	}
});

test('Размер видимых пикселей ножа и искр на ПК 1280×720', () => {
	const file = readFileSync(new URL('../public/sprites/path_ranger.png', import.meta.url));
	const { width, px } = decodePng(file);
	const { cell: [cw, ch] } = manifest.path_ranger;
	const atlas = { get: () => ({ img: { width }, cw, ch }) };
	function extent(cell, size, alpha) {
		let first = size, last = -1;
		for (let x = 0; x < size; x++) {
			const sx = cell * cw + Math.floor((x + .5) * cw / size);
			for (let y = 0; y < ch; y++) {
				if (px[(y * width + sx) * 4 + 3] < alpha) continue;
				first = Math.min(first, x);
				last = x;
				break;
			}
		}
		return last - first + 1;
	}
	const widths = [];
	const ctx = {
		save() {}, restore() {}, rotate() {}, translate() {},
		drawImage(img, sx, sy, sw, sh, x, y, size) {
			const cell = sx / cw;
			// Сталь непрозрачна, у искр учитываем полупрозрачные концы.
			widths.push(extent(cell, size, cell === 1 ? 128 : 220));
		},
	};
	for (const stage of [0, 1, 5]) {
		drawRicochet(ctx, atlas, [['knifeTravel', 0, 100, 1, stage, 0, 0, 10, 0]], .05);
	}
	for (const stage of [0, 1]) {
		drawRicochet(ctx, atlas, [['pathContact', 1, 'ricochet', 0, [2], [4, 8], stage, 1]], 0);
	}
	const bounds = [[34, 38], [50, 56], [50, 56], [34, 40], [26, 30]];
	assert.equal(widths.length, bounds.length);
	widths.forEach((value, i) => assert.ok(value >= bounds[i][0] && value <= bounds[i][1], String(widths)));
	assert.ok(file.length <= 6000);
});

test('Новый удар по тому же телу переносит искры к своему острию', () => {
	const hits = [
		['pathContact', 1, 'ricochet', 100, [7], [45, 50], 0, 3],
		['pathContact', 1, 'ricochet', 110, [7], [60, 53], 3, 5],
	];
	for (const blocked of [false, true]) {
		assert.deepEqual(paint(hits, .109, blocked).map(e => e.slice(2)), [[45, 50]]);
		assert.deepEqual(paint(hits, .110, blocked).map(e => e.slice(2)), [[60, 53]]);
	}
});

test('Отказ PNG пути в загрузчике и старый лист из трёх ячеек оставляют нож видимым', async t => {
	const atlas = new Sprites();
	class BlockedImage {
		set src(url) {
			assert.equal(url, '/sprites/path_ranger.png');
			this.onerror(new Error('PNG заблокирован'));
		}
	}
	const original = Object.getOwnPropertyDescriptor(globalThis, 'Image');
	Object.defineProperty(globalThis, 'Image', { configurable: true, value: BlockedImage });
	t.after(() => original ? Object.defineProperty(globalThis, 'Image', original) : delete globalThis.Image);
	await assert.rejects(atlas.loadOne('path_ranger', manifest.path_ranger), /PNG заблокирован/);
	for (const id of ['knife', 'evo_ranger_pop']) atlas.map.set(id, { img: id, cw: 48, ch: 48 });
	const rows = [
		['knifeTravel', 100, 200, 1, 1, 60, 0, 90, 15],
		['pathContact', 1, 'ricochet', 100, [7], [58, 0], 0, 1],
	];
	assert.deepEqual(paint(rows, .1, false, atlas).map(e => e[0]), ['evo_ranger_pop', 'knife']);
	atlas.map.set('path_ranger', { img: 'старый лист', cw: 48, ch: 48, frames: 3 });
	assert.deepEqual(paint(rows, .1, false, atlas).map(e => e.slice(0, 2)), [['старый лист', 1], ['старый лист', 0]]);
});

test('После сорока смертей в пакете падение ножа приходит в общей группе pathFalls', () => {
	const { room, h, spawn, knife, step, packet } = arena();
	const target = spawn(75, 0, 1);
	const mob = Array.from({ length: 40 }, (_, i) => spawn(-400 - i, 280, 1));
	const game = new Game({}), codec = new SnapshotDecoder();
	game.me = 1;
	game.begin(room.startMsg());
	room.snapshot();
	game.onSnapshot(codec.decode(JSON.parse(packet())));
	const a = game.latest();
	for (const e of mob) room.hurtEnemy(e, 2, h, room.srcOf('bolt'));
	knife(43, 0);
	step();
	assert.ok(target.dead);
	room.time = .1;
	room.snapshot();
	const overflow = codec.decode(JSON.parse(packet()));
	assert.equal(overflow.fx.filter(e => e[0] === 'die').length, 40);
	assert.deepEqual(overflow.fx.filter(e => e[0] === 'pathFalls').map(e => e.slice(1).map(d => d[7])), [[target.id]]);
	game.onSnapshot(overflow);
	const b = game.latest(), at = b.knifeRows.find(e => e[0] === 'pathContact')[3] / 1000;
	assert.equal(b.fx.filter(e => e[0] === 'die').length, 40);
	assert.deepEqual(b.timedDeaths.map(e => e[7]), [target.id]);
	assert.ok(paintBodies(game, a, b, at - .00001).standing.has(target.id));
	const hit = paintBodies(game, a, b, at);
	assert.ok(!hit.standing.has(target.id));
	assert.ok(hit.falls.includes('fall_ghoul'));
	assert.deepEqual(game.enemyFalls.map(f => f.id), [target.id]);
});
