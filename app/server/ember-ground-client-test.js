import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import { decodePng } from './test-support/decode-png.js';
import { Room } from './game.js';
import { SnapshotDecoder } from '../public/js/snapshot-codec.js';
import { TICK_HZ } from '../public/shared/content.js';
import { gearOf } from '../public/shared/arsenal.js';

const hooks = registerHooks({
	resolve(id, context, next) {
		return next(id.startsWith('/shared/') ? new URL('../public' + id, import.meta.url).href : id, context);
	},
});
const { Game } = await import('../public/js/game.js');
const { Renderer } = await import('../public/js/render.js');
hooks.deregister();

const dir = new URL('../public/sprites/', import.meta.url);
const atlas = JSON.parse(readFileSync(new URL('manifest.json', dir)));

test('Угли · семь кадров ленты помещаются в PNG', () => {
	const { file, cell: [w, h], frames } = atlas.ember_ground;
	const png = readFileSync(new URL(file, dir));
	assert.equal(frames, 7);
	assert.equal(png.readUInt32BE(16), frames * w);
	assert.equal(png.readUInt32BE(20), h);
});

test('Угли · оранжевый жар, светлое ядро и тёмная корка отдельно от красного предупреждения', () => {
	const { file, cell: [w, h], frames } = atlas.ember_ground;
	const { width, px } = decodePng(readFileSync(new URL(file, dir)));
	for (let frame = 0; frame < frames; frame++) {
		let visible = 0, red = 0, orange = 0, core = 0, crust = 0, mustard = 0;
		for (let y = 0; y < h; y++) {
			for (let x = frame * w; x < (frame + 1) * w; x++) {
				const i = 4 * (y * width + x);
				if (!px[i + 3]) continue;
				visible++;
				const [r, g, b] = px.subarray(i, i + 3);
				if (Math.max(r, g, b) <= 45) crust++;
				if (r >= 245 && g >= 217 && b >= 145 && r > g && g > b) core++;
				// У всех проверяемых тёплых оттенков красный канал максимален.
				const chroma = r - Math.min(g, b);
				if (r < g || r < b || !chroma || chroma < 0.2 * r) continue;
				const hue = 60 * (g - b) / chroma;
				if (hue > -15 && hue < 14) red++;
				if (hue >= 20 && hue <= 32 && chroma >= 0.7 * r && r >= 150) orange++;
				if (hue >= 35 && hue <= 60 && r >= 70 && r < 205) mustard++;
			}
		}
		assert.ok(visible > 0, `Пустой кадр ${frame + 1}`);
		assert.ok(red / visible <= 0.03, `Кадр ${frame + 1}: ${red}/${visible} пикселей в цвете угрозы`);
		assert.ok(mustard / visible <= 0.03, `Кадр ${frame + 1}: слишком много горчичного`);
		assert.ok(crust / visible >= 0.20, `Кадр ${frame + 1}: исчезла тёмная корка`);
		if (frame <= 2) {
			assert.ok(orange / visible >= 0.08, `Кадр ${frame + 1}: мало раскалённого оранжевого`);
			assert.ok(core > 0 && core / visible <= 0.04, `Кадр ${frame + 1}: размер светлых ядер`);
		}
	}
});

for (const mode of ['full', 'lite']) {
	test('Угли · радиус, фазы по снимкам и предел рисования · ' + mode, () => {
		const game = new Game({});
		const renderer = Object.create(Renderer.prototype);
		renderer.lite = mode === 'lite';
		renderer.sprites = { ready: true, get(id) {
			const m = atlas[id];
			return m && { img: id, cw: m.cell[0], ch: m.cell[1], body: m.bodyRadius };
		} };
		let fills = 0, arcs = 0;
		const images = [], gradient = { addColorStop() {} };
		const ctx = {
			globalAlpha: 1, save() {}, restore() {}, translate() {}, rotate() {},
			createRadialGradient: () => gradient, beginPath() {}, ellipse() {}, fill() { fills++; }, moveTo() {}, arc() { arcs++; }, stroke() {},
			drawImage: (...args) => images.push(args),
		};
		function snap(tm, z, fx = []) {
			game.onSnapshot({ tm, z, fx });
			return game.snaps.at(-1);
		}
		function draw(a, b, tm) {
			images.length = 0;
			fills = arcs = 0;
			game.view = { a, b, tm, t: a === b ? 1 : (tm - a.tm) / (b.tm - a.tm) };
			renderer.drawPuddles(ctx, b, 9876, game);
			return images.map(([id, sx, , cw, , , , w]) => {
				assert.equal(id, 'ember_ground');
				return [sx / cw, w * atlas[id].bodyRadius / cw];
			});
		}
		const z = [31, 50, 20, 41, 32, 85, 25, 64];
		const start = snap(10, z, [['zk', 31, 1], ['zk', 32, 1]]);
		assert.deepEqual(draw(start, start, 10), [[0, 41], [0, 64]]);
		assert.equal(fills, 0);
		const mid = snap(11, z);
		assert.deepEqual(draw(mid, mid, 11), [[2, 41], [2, 64]]);
		const last = snap(11.6, z);
		const one = snap(11.7, z.slice(4));
		const fading = draw(last, one, 11.68);
		assert.ok(fading[0][0] > 2);
		assert.deepEqual(fading[1], [2, 64]);
		assert.deepEqual(draw(last, one, 11.7), [[2, 64]]);
		const gone = snap(13.1, []);
		assert.deepEqual(draw(one, gone, 13.1), []);

		const mixed = snap(14, [...z, 33, -20, -40, 26], [['zk', 31, 1], ['zk', 32, 1]]);
		renderer.vx1 = 20; // Первый огонь заходит в кадр краем, второй целиком за экраном.
		assert.deepEqual(draw(mixed, mixed, 14), [[0, 41]]);
		assert.equal(arcs, 4, 'только обычная лужа пузырится');
	});
}

function replay(t) {
	let now = 0;
	t.mock.method(performance, 'now', () => now * 1000);
	let wire;
	const room = new Room('COAL', (_pid, msg, json) => { if (msg.t === 's') wire = JSON.parse(json); }, { smithy: true, forgeItems: true, forgeLevels: true });
	room.addPlayer(1, 'Страж', 'knight');
	assert(room.start());
	const h = room.heroes.get(1);
	h.x = h.y = 0;
	const game = new Game({});
	const decoder = new SnapshotDecoder();
	return { room, h, game, clock(time) { now = time; }, snapshot(key = false) {
		if (key) room.needKey.add(h.pid);
		room.snapshot();
		game.onSnapshot(decoder.decode(wire));
		return wire;
	} };
}

function sheet(id) {
	const m = atlas[id];
	return m && { img: id, flip: id, cw: m.cell[0], ch: m.cell[1], body: m.bodyRadius, ax: m.anchor[0], ay: m.anchor[1] };
}

function canvas(images) {
	return new Proxy({ globalAlpha: 1, drawImage: (...args) => images.push(args) }, {
		get: (o, key) => o[key] ?? (() => {}),
	});
}

for (const rank of [1, 2, 3]) {
	test('Угли · такты урона между ключом и дельтами, ранг ' + rank, t => {
		const { room, h, game, clock, snapshot } = replay(t);
		h.smithy.items = Array(rank).fill('ash');
		h.arsenal = gearOf(h.smithy.items);
		const foe = x => room.spawnEnemy('ghoul', [h], 1, [x, 0]);
		const victim = foe(0), inside = foe(0), outside = foe(0);
		// Площадь снята с родного удара. Сервер проверяет край тела врага.
		const area = rank, radius = 41 * area;
		inside.x = radius + inside.r / 2 - 0.25;
		outside.x = radius + outside.r / 2 + 0.25;
		outside.hp = inside.hp = outside.maxHp = inside.maxHp = 10000;
		room.rebuildGrid();
		const images = [], ctx = canvas(images), r = Object.create(Renderer.prototype);
		r.sprites = { get: sheet };
		const history = [];
		let checked = 0, hits = 0;
		for (let frame = 0; frame <= 520; frame++) {
			const time = 10 + frame / (4 * TICK_HZ);
			clock(time + 0.275);
			if (frame % 4 === 0) {
				room.time = time;
				if (frame === 16) {
					room.killEnemy(victim, h, { weapon: h.startWeapon, arsenalHit: { power: 40, area } });
				}
				room.updateTimers();
				const hp = inside.hp;
				room.updatePuddles(1 / TICK_HZ);
				const active = room.puddles.some(z => z.tag === 'embers');
				if (inside.hp < hp) { hits++; assert(active); }
				assert.equal(outside.hp, outside.maxHp);
				history.push({ time: Math.round(time * 1000) / 1000, active });
				if (frame % 12 === 0) snapshot();
			}
			game.updateView(time + 0.275);
			const tm = game.view.tm;
			const expected = history.findLast(row => row.time <= tm)?.active ?? false;
			images.length = 0;
			r.drawPuddles(ctx, game.view.b, time, game);
			assert.equal(images.length, Number(expected), 'время поляны ' + tm);
			if (expected) {
				const [id, , , cw, , , , w, height] = images[0];
				assert.equal(id, 'ember_ground');
				assert.equal(w, height);
				assert.equal(w * atlas[id].bodyRadius / cw, radius);
				checked++;
			}
		}
		assert(checked >= 190 && hits >= 4);
		assert.equal(room.puddles.length, 0);
		assert.equal(images.length, 0);
	});
}

for (const mode of ['full', 'lite']) {
	test('Угли · старый самоцвет и свой герой поверх пятна в ' + mode, t => {
		const { room, h, game, clock, snapshot } = replay(t);
		game.running = true;
		game.me = h.pid;
		game.visual.effects = mode;
		room.time = 20;
		clock(20);
		room.dropGem(4, 0, 5);
		room.gems[0].born = room.time - 10;
		room.crawlGem(room.gems[0], [h], 0);
		snapshot();
		room.time = 20.1;
		clock(20.1);
		room.addPatch(h, 0, 0, 41, 1.7, 8, .43, { weapon: h.startWeapon }, 0, 'embers', 12, { zk: 1 });
		snapshot();
		clock(20.24);
		game.updateView(20.24);
		const images = [], ctx = canvas(images);
		const r = Object.assign(Object.create(Renderer.prototype), {
			ctx, w: 1280, h: 720, dpr: 1, baseZoom: 1, warmed: true, tmp: {}, heroMotion: new Map(),
			sprites: { ready: true, get: sheet, tinted: () => sheet('knight') },
			squad: { zones: new Map(), update() {}, fill: () => 1 },
			overlay: { hurt() {}, peak() {}, arrows() {} }, dprCtl: { frame() {} },
			arrowList: () => null, updateMinimap() {},
		});
		const layers = ['draw', 'drawFireGround', 'drawPuddles', 'drawGems', 'drawPlayers', 'drawHeroSprite'];
		for (const name of Object.getOwnPropertyNames(Renderer.prototype)) {
			if (name.startsWith('draw') && !layers.includes(name)) r[name] = () => {};
		}
		r.draw(game, 1 / 60);
		assert.deepEqual(images.map(args => args[0]), ['ember_ground', 'gems_cool', 'knight']);
	});
}

test('Угли · вытеснение, возврат по ключу и запоздалое удаление', t => {
	const { room, h, game, clock, snapshot } = replay(t);
	const r = Object.assign(Object.create(Renderer.prototype), { sprites: { get: sheet } });
	const images = [], ctx = canvas(images), history = [];
	let resumed, duringGap = false;
	for (let frame = 0; frame <= 320; frame++) {
		const now = 8 + frame / (4 * TICK_HZ);
		clock(now);
		if (frame % 4 === 0) {
			room.time = now;
			const tick = frame / 4;
			// Первое пятно вытесняется до естественного конца, оба перехода между снимками.
			if (tick === 1 || tick === 7) {
				room.addPatch(h, 0, 0, tick === 1 ? 41 : 63, 1.7, 8, .43, { weapon: h.startWeapon }, 0, 'embers', 1, { zk: 1 });
			}
			room.updatePuddles(1 / TICK_HZ);
			history.push({ tm: Math.round(now * 1000) / 1000, r: room.puddles[0]?.r });
			if (tick % 3 === 0 && (tick < 57 || tick >= 66)) {
				const wire = snapshot(tick === 30);
				if (tick === 30) {
					assert(wire.K);
					resumed = new Game({});
					resumed.onSnapshot(new SnapshotDecoder().decode(wire));
					resumed.updateView(now);
					images.length = 0;
					r.drawPuddles(ctx, resumed.view.b, now, resumed);
					assert.equal(images.length, 1);
					assert.equal(images[0][1] / sheet('ember_ground').cw, 2, 'возврат к горячим углям без новой вспышки');
				}
			}
		}
		game.updateView(now);
		const tm = game.view.tm, expected = history.findLast(row => row.tm <= tm)?.r;
		images.length = 0;
		r.drawPuddles(ctx, game.view.b, now, game);
		assert.deepEqual(images.map(q => q[7]), expected ? [expected * atlas.ember_ground.cell[0] / atlas.ember_ground.bodyRadius] : []);
		if (!expected && game.latest().z.length && tm > 9.9) duringGap = true;
	}
	assert(duringGap, 'уголь погас до следующего пакета с пустым списком зон');
});

test('Угли · пятно пропало из видимой области раньше срока', t => {
	const { room, h, game, clock, snapshot } = replay(t);
	const images = [], ctx = canvas(images), r = Object.assign(Object.create(Renderer.prototype), { sprites: { get: sheet } });
	const z = room.addPatch(h, 0, 0, 41, 3.1, 8, .43, { weapon: h.startWeapon }, 0, 'embers', 12, { zk: 1 });
	const seen = new Set();
	for (let frame = 0; frame <= 84; frame++) {
		const now = frame / 120;
		clock(now);
		if (frame % 12 === 0) {
			room.time = now;
			if (frame === 24) h.x = 9000;
			if (frame === 48) h.x = 0;
			snapshot();
		}
		game.updateView(now);
		images.length = 0;
		r.drawPuddles(ctx, game.view.b, now, game);
		const tm = game.view.tm;
		const phase = tm < .2 ? 'видно' : tm < .4 ? 'за экраном' : 'вернулось';
		assert.equal(images.length, Number(phase !== 'за экраном'), 'время поляны ' + tm);
		if (phase === 'вернулось') assert.equal(images[0][1] / sheet('ember_ground').cw, 2, 'возраст сохранён');
		seen.add(phase);
	}
	assert(z.life > 3);
	assert.deepEqual([...seen], ['видно', 'за экраном', 'вернулось']);
});
