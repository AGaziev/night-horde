// Проверяем места рисунков в мировых координатах после преобразований Canvas.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import zlib from 'node:zlib';
import { registerHooks } from 'node:module';
import { Room } from './game.js';
import { gearOf, generator } from '../public/shared/arsenal.js';
import { ENEMY_TYPES, ST } from '../public/shared/content.js';

registerHooks({ resolve: (name, ctx, next) => next(name.startsWith('/shared/') ? new URL('../public' + name, import.meta.url).href : name, ctx) });
const { draw } = await import('../public/js/evo-stormcaller.js');

const { Game } = await import('../public/js/game.js');
const { Net } = await import('../public/js/net.js');
const { SnapshotDecoder } = await import('../public/js/snapshot-codec.js');
const { drawWeapons } = await import('../public/js/evo-weapons.js');
const { Renderer } = await import('../public/js/render.js');

const sheets = JSON.parse(readFileSync(new URL('../public/sprites/manifest.json', import.meta.url)));
const enemies = [[120, 66], [338, 72], [361, 90], [401, 97], [455, 53], [477, 71], [552, 80], [609, 84]];
const all = enemies.map((_, i) => i + 1);
const sprite = name => 'evo_stormcaller_' + name;

function canvas() {
	const images = [], stack = [];
	let layer;
	let x = 0, y = 0, angle = 0, mirror = 1;
	const ctx = {
		globalAlpha: 1, globalCompositeOperation: 'source-over',
		save() { stack.push([x, y, angle, mirror, this.globalAlpha, this.globalCompositeOperation]); },
		restore() { [x, y, angle, mirror, this.globalAlpha, this.globalCompositeOperation] = stack.pop(); },
		translate(px, py) { x += px; y += py; },
		rotate(a) { angle += a; },
		scale(sx) { mirror *= sx; },
		drawImage(img, u, v, cw, ch, left, top, width, height) {
			const point = dx => [Math.round(x + Math.cos(angle) * dx * mirror), Math.round(y + Math.sin(angle) * dx * mirror)];
			images.push({ layer, img, frame: u / cw, a: point(left), b: point(left + width), x, y, top, height, alpha: this.globalAlpha, blend: this.globalCompositeOperation });
		},
	};
	const sprites = { ready: true, get(id) {
		const { cell: [cw, ch], frames } = sheets[id];
		return { img: id, flip: id, cw, ch, frames, ax: cw / 2, ay: ch };
	} };
	return { images, ctx, sprites, setLayer(value) { layer = value; } };
}

function paint({ hold, events = [], own = true, lite = false, tm = 10, face = 1, missing, renderer = {} } = {}) {
	const { ctx, sprites, images, setLayer } = canvas();
	Object.assign(renderer, { sprites, lite });
	const row = []; row[10] = face;
	const view = { ctx, renderer, game: {
		local: { fx: face }, enemyPos(id) { const pos = id !== missing && enemies[id - 1]; return pos && { x: pos[0], y: pos[1] }; },
	}, own, row, tm, t: 1, x: 10, y: 70, extra: [0, hold], events };
	for (const layer of ['ground', 'front']) { setLayer(layer); draw({ ...view, layer }); }
	return images;
}

const of = (images, key) => images.filter(pic => pic.img === sprite(key));
const endsAt = (p, xy) => [p.a, p.b].some(end => String(end) === String(xy));

test('Одна непрерывная жила от руки к плечу и дальше между плечами, включая дальнюю цель', () => {
	const images = paint({ hold: [0, 1, 2, 3] });
	const veins = of(images, 'vein'), contacts = of(images, 'contact');
	assert.equal(veins.length, 3);
	assert.equal(contacts.length, 3);
	let from = [26, 62];
	for (const [i, vein] of veins.entries()) {
		const [x, y] = enemies[i], shoulder = [x - 4, y - 8];
		assert(endsAt(vein, from) && endsAt(vein, shoulder));
		assert.deepEqual([contacts[i].x, contacts[i].y], shoulder);
		from = shoulder;
	}
	assert(veins[1].height < veins[0].height);
	for (const own of [true, false]) {
		const left = of(paint({ hold: [0, 1], own, face: -1 }), 'vein')[0];
		assert(endsAt(left, [-6, 62]));
	}
});

test('Без координат седьмой цели остаются шесть связей и семь известных контактов', () => {
	for (const since of [0, 700]) {
		const images = paint({ hold: [since, ...all], missing: 7, lite: true });
		const beams = of(images, since ? 'charge' : 'vein'), contacts = of(images, 'contact');
		assert.equal(beams.length, 6);
		assert.equal(contacts.length, 7);
		for (let i = 0; i < 6; i++) {
			const shoulder = [enemies[i][0] - 4, enemies[i][1] - 8];
			assert(endsAt(beams[i], i ? [contacts[i-1].x, contacts[i-1].y] : [26, 62]));
			assert(endsAt(beams[i], shoulder));
			assert.deepEqual([contacts[i].x, contacts[i].y], shoulder);
		}
		assert.equal(contacts.at(-1).y, enemies[7][1] - 8);
		assert(Math.abs(contacts.at(-1).x - enemies[7][0]) <= 4);
		// Если пропала первая цель, связь между второй и третьей всё ещё существует.
		const rest = of(paint({ hold: [since, 1, 2, 3], missing: 1 }), since ? 'charge' : 'vein');
		assert.equal(rest.length, 1);
		assert(endsAt(rest[0], [enemies[2][0] - 4, enemies[2][1] - 8]));
	}
});

test('Круг взрыва остаётся на земле во время подскока тела', () => {
	const ty = ENEMY_TYPES.indexOf('bloater'), [x, y] = enemies[0];
	for (const lite of [false, true]) {
		const renderer = Object.create(Renderer.prototype);
		paint({ hold: [700, ...all], lite, renderer });
		for (const key of ['ex', 'ey', 'eh', 'eid', 'edx', 'est']) renderer[key] = ENEMY_TYPES.map(() => new Float64Array(1));
		const circles = [], bodies = [];
		Object.assign(renderer, { tmp: {}, elites: [], ecount: new Int32Array(ENEMY_TYPES.length),
			visible: () => true, drawStates() {}, drawType(ctx, type, n) { if (n) bodies.push(this.ey[type][0]); } });
		const ctx = new Proxy({ arc(cx, cy, r) { circles.push([cx, cy, r]); } }, { get: (obj, k) => obj[k] ?? (() => {}) });
		const snap = { tm: 10, e: [1, ty, x, y, 100, ST.windup], eIdx: new Map([[1, 0]]) };
		renderer.drawEnemies(ctx, { a: snap, b: snap, et: 1 }, 10);
		assert.deepEqual(circles, [[x, y, 60]]);
		assert(bodies.length && bodies.every(top => top === (lite ? y : y - 3)));
	}
});

// Проверяем тот пакет, в котором сервер уже удалил цели, а экран ещё показывает удержание.
function checkHeldPositions({ a, b }, targets, deaths, edge, renderer, contacts, beams) {
	assert.equal(targets.filter(e => e.dead).length, deaths);
	for (const [i, foe] of targets.entries()) {
		const offset = a.eIdx.get(foe.id);
		if (edge && i === 6) {
			assert.equal(offset, undefined);
			assert(!b.eIdx.has(foe.id));
		} else if (foe.dead) {
			assert(!b.eIdx.has(foe.id));
			const centerX = a.e[offset + 2];
			const fromX = i ? contacts[i - 1].x : a.pMap.get(1)[1] + 16;
			const x = centerX + (fromX > centerX ? 4 : -4);
			const y = a.e[offset + 3] - 8 - (renderer.lightningLift?.get(foe.id) ?? 0);
			assert.deepEqual([contacts[i].x, contacts[i].y], [x, y]);
			assert(endsAt(beams[i], [x, Math.round(y)]));
		}
	}
}

function firstStep(t, me, { deaths = 0, key = false, edge = false, growth = false, wall = false, gold = false } = {}) {
	const count = growth ? 11 : 8;
	let ms = 0, packet, eventTime, snap;
	t.mock.method(performance, 'now', () => ms);
	t.mock.method(Math, 'random', generator(845));
	const net = Object.assign(Object.create(Net.prototype), { outbox: [], handlers: new Map(), snapDec: new SnapshotDecoder() });
	net.resetSnapshots();
	const game = new Game(net);
	game.me = me;
	net.on('s', msg => game.onSnapshot(msg));
	const room = new Room('TEST', (pid, msg, wire) => {
		if (pid !== me || msg.t !== 's') return;
		const event = msg.fx.find(ev => ev[0] === 'forgefx' && ev[2] === 74);
		if (event) {
			snap = event;
			eventTime = msg.tm;
			packet = wire;
			assert.equal(JSON.parse(wire).K === 1, key);
			assert.equal(snap.length, 6 + count * 2);
		}
		net.receive(wire);
	}, { smithy: true, forgeItems: true, forgeLevels: true });
	for (let pid = 1; pid <= me; pid++) room.addPlayer(pid, String(pid), 'stormcaller');
	assert(room.start());
	game.begin(room.startMsg());
	room.time = me === 8 ? 600 : 45;
	if (me === 8) {
		for (const h of room.heroes.values()) if (h.pid !== 1) h.weapons.clear();
	}
	room.spawn = room.addXp = () => {};
	const hero = room.heroes.get(1);
	hero.arsenal = gearOf(['teeth', 'special', 'stormcallerSnap', ...Array(growth ? 4 : 1).fill('stormcallerHold')]);
	if (wall) hero.x = 99998;
	// Радиус снимка общий для группы. Дальний край должен быть за ним у всех.
	if (edge || wall) for (const h of room.heroes.values()) { h.x = hero.x; h.y = hero.y; }
	// Седьмой упырь чуть за радиусом снимка, восьмой снова внутри.
	const positions = edge ? [[220, 0], [366, 0], [511, 0], [656, 0], [801, 0], [946, 0], [1030, 0], [976, 130]]
		: enemies.map(([, y], i) => [80 + i * 46, y]);
	if (growth) positions.push(...(edge ? [[930,182],[875,215],[820,246]] : [[450,60],[495,80],[540,40]]));
	for (const [x, y] of positions) {
		const foe = room.spawnEnemy('ghoul', [hero], 1, [hero.x + (wall ? -x : x), hero.y + y]);
		foe.hp = foe.maxHp = 10000;
		foe.speed = 0;
	}
	room.rebuildGrid();
	const { ctx, sprites, images } = canvas(), renderer = { tmp: {}, sprites };
	const input = { vector: () => ({ x: 0, y: 0 }) };
	let heldFrames = 0, flashFrames = 0, deliveredAgain = false;
	let targets;
	for (let frame = 0; frame < 660; frame++) {
		ms = frame * 10;
		// Обычные 30 тактов и 10 снимков в секунду, экран читает очередь между ними.
		if (Math.floor(ms * .03) !== Math.floor((ms - 10) * .03)) {
			if (ms >= 4800 && !targets) {
				targets = hero.arsenalState.stormcallerHold.chain;
				assert.equal(targets.length, count);
				for (const foe of deaths === 1 ? [targets[3]] : targets.slice(0, deaths)) {
					foe.hp = 1;
					// Удар придётся чуть дальше последней видимой позиции.
					foe.y += 12;
				}
				if (gold) targets.at(-1).goldUntil = room.time + 1;
				if (key) room.needKey.add(me);
			}
			hero.weapons.get('lightning').t = 100;
			room.onPos(1, { x: hero.x + (ms >= 4800 ? 2 : 0), y: hero.y, fx: 1, fy: 0, epoch: hero.moveEpoch ?? 0 });
			room.tick(1 / 30);
		}
		game.update(.01, input);
		if (!packet) continue;
		const age = game.view.tm - eventTime;
		if (age >= .32 && !deliveredAgain) { net.receive(packet); deliveredAgain = true; }
		images.length = 0;
		for (const layer of ['ground', 'front']) drawWeapons(ctx, renderer, game, ms / 1000, layer);
		const beams = of(images, 'charge');
		if (age < .06 && age >= -.1) {
			const gap = edge && age < 0;
			if (gap) assert(!game.view.a.eIdx.has(targets[6].id));
			assert.equal(beams.length, count - (gap ? 2 : 0), 'связи, время относительно обрыва ' + age);
			const contacts = of(images, 'contact');
			assert.equal(contacts.length, count - (gap ? 1 : 0));
			if (age < 0) {
				heldFrames++;
				if (game.view.b.tm === eventTime) {
					checkHeldPositions(game.view, targets, deaths, edge, renderer, contacts, beams);
				}
				assert(beams.every(b => b.frame === (me === 1 ? 2 : 4)));
			} else {
				if (flashFrames++ === 0) {
					if (wall) assert.equal(snap[3], 100000);
					if (gold) {
						const packet = game.snaps.find(s => s.tm === eventTime);
						const index = packet.eIdx.get(targets.at(-1).id);
						assert(packet.e[index + 5] & ST.gold);
					}
					let fromX = snap[3] + 16;
					for (const [i, contact] of contacts.entries()) {
						const x = snap[6 + 2 * i], y = snap[7 + 2 * i] - 8;
						fromX = x + (fromX > x ? 4 : -4);
						assert.deepEqual([contact.x, contact.y], [fromX, y]);
						assert(endsAt(beams[i], [fromX, y]));
					}
				}
				assert(beams.every(b => b.frame === (me === 1 ? 3 : 7)));
			}
		}
		if (deliveredAgain) {
			assert(!beams.some(b => b.frame === 3 || b.frame === 7));
			assert((game.forgeFx.get(1) ?? []).filter(f => f.data[0] === 74).length <= 1);
		}
	}
	assert(heldFrames >= 8 && flashFrames >= 5 && deliveredAgain, 'проверены стойка, вспышка и старый пакет');
}

for (const me of [1, 2]) {
	test('Первый шаг через очередь снимков, камера ' + (me === 1 ? 'соло' : 'напарника'), t => firstStep(t, me));
}

for (const me of [1, 8]) {
	const camera = me === 1 ? 'соло' : 'напарника';
	for (const deaths of [1, 8]) for (const key of [false, true]) {
		test(`Обрыв, погибло ${deaths} из 8, камера ${camera}, ${key ? 'ключ' : 'дельта'}`,
			t => firstStep(t, me, { deaths, key }));
	}
}

test('Удержание у края снимков оставляет разрыв на месте седьмой цели', t => firstStep(t, 1, { edge: true }));

for (const me of [1, 8]) for (const key of [false, true]) {
	test(`#863 Обрыв одиннадцати звеньев, камера ${me}, ${key ? 'ключ' : 'дельта'}`,
		t => firstStep(t, me, { growth: true, key, deaths: key ? 11 : 1 }));
}
test('#863 Последняя цель стала статуей, героиня дошла до границы между снимками',
	t => firstStep(t, 1, { growth: true, gold: true, wall: true, deaths: 1 }));
test('#863 Одно из одиннадцати звеньев за краем снимка напарника',
	t => firstStep(t, 2, { growth: true, edge: true }));

// Запись комнаты на часах сервера. Граница «Обрыва» ровно 50 с на обеих камерах.
function lethalFrames(t, me, kills, key, { edge = false, allyKill = false } = {}) {
	t.mock.method(Math, 'random', generator(845));
	const net = Object.assign(Object.create(Net.prototype), { outbox: [], handlers: new Map(), snapDec: new SnapshotDecoder() });
	net.resetSnapshots();
	const game = new Game(net), ordinary = new Game(net);
	game.me = ordinary.me = me;
	// Обычный показ тех же смертей задаёт время появления чужого опыта, в том числе при анимации падения.
	net.on('s', msg => ordinary.onSnapshot({ ...msg, fx: msg.fx.filter(e => e[0] !== 'forgefx' || e[2] !== 74) }));
	net.on('s', msg => game.onSnapshot(msg));
	let packet;
	const room = new Room('TEST', (pid, msg, wire) => {
		if (pid !== me || msg.t !== 's') return;
		if (msg.tm === 50) packet = wire;
		net.receive(wire);
	}, { smithy: true, forgeItems: true, forgeLevels: true });
	for (let pid = 1; pid <= me; pid++) room.addPlayer(pid, String(pid), 'stormcaller');
	assert(room.start());
	game.begin(room.startMsg());
	ordinary.begin(room.startMsg());
	room.time = 45;
	room.spawn = room.addXp = () => {};
	const hero = room.heroes.get(1);
	for (const h of room.heroes.values()) {
		h.x = h.y = 0;
		if (h !== hero) h.weapons.clear();
	}
	hero.arsenal = gearOf(['teeth', 'special', 'stormcallerHold', 'stormcallerSnap']);
	const positions = edge ? [[220,0],[366,0],[511,0],[656,0],[801,0],[946,0],[1030,0],[976,130]]
		: enemies.map(([, y], i) => [100 + 48 * i, y]);
	for (const xy of positions) {
		const e = room.spawnEnemy('ghoul', [hero], 1, xy);
		e.maxHp = 10000;
		e.hp = 6000;
		e.speed = 0;
	}
	const other = room.spawnEnemy('bat', [hero], 1, [-400, 100]);
	other.speed = 0;
	room.rebuildGrid();
	let targets, otherDrop;
	for (let tick = 1; tick <= 153; tick++) {
		if (tick === 150) {
			targets = [...hero.arsenalState.stormcallerHold.chain];
			assert.equal(targets.length, 8);
			for (const e of kills === 1 ? [targets[3]] : targets) e.hp = 1;
			// Чужая гибель и новый чужой кристалл в точке четвёртой цели.
			other.x = targets[3].x; other.y = targets[3].y;
			room.killEnemy(other, hero);
			otherDrop = room.gems.at(-1).id;
			if (allyKill) room.killEnemy(targets[3], room.heroes.get(me));
			if (key) room.needKey.add(me);
		}
		hero.weapons.get('lightning').t = 100;
		room.onPos(1, { x: hero.x + (tick >= 150 ? 2 : 0), y: hero.y, fx: 1, fy: 0, epoch: hero.moveEpoch ?? 0 });
		room.tick(1 / 30);
	}
	assert.equal(JSON.parse(packet).K === 1, key);
	const impact = game.snaps.find(s => s.tm === 50), previous = game.snaps.find(s => s.tm === 49.9);
	assert.equal(impact.fx.filter(e => e[0] === 'forgefx' && e[2] === 74).length, 1);
	const visible = targets.filter(e => previous.eIdx.has(e.id));
	assert.equal(visible.length, edge ? 7 : 8);
	const dead = visible.filter(e => e.dead);
	const deaths = [], effect = game.effect.bind(game);
	t.mock.method(game, 'effect', (ev, snap) => {
		if (ev[0] === 'die' && ENEMY_TYPES[ev[3]] === 'ghoul') deaths.push(ev.slice(1, 3));
		effect(ev, snap);
	});
	const { ctx, images, sprites } = canvas();
	const surface = new Proxy(ctx, { get: (obj, key) => obj[key] ?? (() => {}) });
	const renderer = Object.assign(Object.create(Renderer.prototype), { tmp: {}, sprites, visible: () => true,
		elites: [], ecount: new Int32Array(ENEMY_TYPES.length) });
	for (const k of ['ex','ey','eh','eid','edx','est']) renderer[k] = ENEMY_TYPES.map(() => new Float64Array(16));
	game.clockRef = ordinary.clockRef = 0;
	const frames = [];
	for (let ms = 49880; ms <= 50100; ms += 10) frames.push(ms);
	frames.splice(frames.indexOf(50000), 0, 49999.5);
	for (const ms of frames) {
		const tm = ms / 1000, flashed = ms >= 50000;
		game.renderTm = null; // Задаём точное время кадра, включая саму границу.
		game.updateView(tm);
		assert.equal(game.view.tm, tm);
		game.applyEffects();
		game.updateEffects(.01);
		if (ms === 50060) net.receive(packet);
		images.length = 0;
		renderer.lightningLift?.clear();
		drawWeapons(surface, renderer, game, tm, 'ground');
		renderer.drawGems(surface, game.view, tm);
		renderer.drawEnemies(surface, game.view, tm);
		drawWeapons(surface, renderer, game, tm, 'front');
		const spritesOf = id => images.filter(p => p.img === id);
		const bodyCount = visible.length - (flashed ? dead.length : 0);
		const contactCount = flashed && allyKill || !flashed && edge ? 7 : 8;
		const actualGems = spritesOf('gems');
		ordinary.renderTm = null;
		ordinary.updateView(tm);
		const reference = ordinary.view;
		const g = reference.b.g;
		const shown = flashed ? g : g.filter((_, i) => g[i - i % 4] === otherDrop);
		const expectedImages = images.length;
		renderer.drawGems(surface, { ...reference, b: { ...reference.b, g: shown } }, tm);
		const gemCount = images.length - expectedImages;
		assert.deepEqual(actualGems, images.splice(expectedImages), 'кристаллы тех же врагов в точках дропа');
		assert.deepEqual([spritesOf('ghoul').length, of(images, 'contact').length, deaths.length, spritesOf('gems').length],
			[bodyCount, contactCount, flashed ? kills : 0, gemCount], 'тела, контакты, die, кристаллы · ' + ms);
		assert.equal(spritesOf('bat').length, Number(ms <= 49900), 'чужое тело · ' + ms);
		const ty = ENEMY_TYPES.indexOf('ghoul'), n = renderer.ecount[ty];
		const ids = [...renderer.eid[ty].subarray(0,n)];
		assert.deepEqual(new Set(ids), new Set(visible.filter(e => !flashed || !e.dead).map(e => e.id)));
		if (!flashed) for (const foe of dead) {
			const i = ids.indexOf(foe.id), j = previous.eIdx.get(foe.id);
			if (ms >= 49900) assert.equal(renderer.eh[ty][i], previous.e[j + 4], 'здоровье до гибели');
			assert.equal(renderer.ex[ty][i], previous.e[j + 2]);
			assert.equal(renderer.ey[ty][i], previous.e[j + 3] - (renderer.lightningLift?.get(foe.id) ?? 0));
		}
		if (ms === 50000) for (const foe of dead) {
			const offset = previous.eIdx.get(foe.id);
			assert(deaths.some(([x, y]) => x === previous.e[offset + 2] && y === previous.e[offset + 3]), 'начало падения на месте тела');
		}
		if (flashed) for (const xy of deaths) {
			if (allyKill && xy[0] === Math.round(targets[3].x) && xy[1] === Math.round(targets[3].y)) continue;
			assert(impact.fx.some(ev => ev[0] === 'forgefx' && ev[2] === 74 &&
			ev.slice(6).some((x, i, coords) => i % 2 === 0 && x === xy[0] && coords[i + 1] === xy[1])));
		}
	}
}

for (const me of [1, 8]) for (const kills of [1, 8]) for (const key of [false, true]) {
	test(`Тела и опыт каждые 10 мс, камера ${me}, добито ${kills}, ${key ? 'ключ' : 'дельта'}`,
		t => lethalFrames(t, me, kills, key));
}
test('Добивание на краю обоих снимков сохраняет только видимые тела', t => lethalFrames(t, 1, 8, false, { edge: true }));
test('Напарник добивает удержанную цель в том же пакете', t => lethalFrames(t, 8, 1, false, { allyKill: true }));

test('Заряд от одной до трёх секунд меняет рисунок, жар и толщину независимо от числа целей', () => {
	for (const lite of [false, true]) {
		const run = paint({ hold: [0, 1], lite });
		assert.equal(of(run, 'vein').length, 1);
		assert.equal(of(run, 'star').length, 0);
		let prevHeight = 0, prevHand = 0;
		for (let sec = 1; sec <= 3; sec++) {
			const frame = paint({ hold: [1000 - sec * 100, 1], lite });
			const beam = of(frame, 'charge')[0], hand = of(frame, 'star')[0];
			assert.ok(beam, 'в стойке нужен отдельно нарисованный ствол');
			assert.equal(beam.frame, sec - 1);
			assert(endsAt(beam, [26, 62]) && endsAt(beam, [116, 58]));
			assert(beam.height > prevHeight && hand.height > prevHand);
			assert.deepEqual([hand.x, hand.y], [26, 62]);
			if (sec === 3) assert(beam.height >= 100, 'полный ствол на первой связи');
			prevHeight = beam.height;
			prevHand = hand.height;
		}
	}
});

test('Восемь плеч, один сгусток у руки, импульс идёт к следующей цели и чужая цепь тише', () => {
	for (const lite of [false, true]) {
		const hold = [700, ...all], own = paint({ hold, lite }), ally = paint({ hold, lite, own: false });
		assert.equal(own.length, 17);
		const beams = of(own, 'charge');
		assert.equal(beams.length, 8);
		assert(beams.every(beam => beam.layer === 'ground'));
		assert(of(own, 'contact').every(arc => arc.layer === 'front'));
		assert(beams.slice(1).every(p => p.height < beams[0].height));
		assert(ally.every((pic, i) => pic.alpha === own[i].alpha * .5));
		const contacts = t => of(paint({ hold, lite, tm: t }), 'contact').map(p => p.height);
		const a = contacts(10), b = contacts(10.15);
		assert.notEqual(a.indexOf(Math.max(...a)), b.indexOf(Math.max(...b)));
	}
});

test('При импульсе плечо приподнимается вместе с целью, в лёгком режиме остаётся на месте', () => {
	const hold = [700, ...all];
	const full = of(paint({ hold }), 'contact'), lite = of(paint({ hold, lite: true }), 'contact');
	assert.equal(full[0].y, lite[0].y - 3);
	assert(full.slice(1).every((p, i) => p.y === lite[i + 1].y));
	const later = of(paint({ hold, tm: 10.15 }), 'contact');
	assert.equal(later[0].y, lite[0].y);
	assert(later[1].y < lite[1].y);
});

test('При обрыве разом вспыхивают все связи и плечи, свет гаснет по порядку до возврата бегущей цепи', () => {
	const data = [74, 2, 46, 165, ...enemies.flat()];
	for (const lite of [false, true]) {
		const frame = age => paint({ lite, events: Array.from({ length: 48 }, () => ({ data, age })) });
		const first = frame(.04), beams = of(first, 'charge'), contacts = of(first, 'contact');
		assert.equal(first.length, 16);
		assert(beams.every(beam => beam.frame === 3));
		assert.equal(beams.length, 8);
		assert.equal(contacts.length, 8);
		let from = [18, 38];
		for (const [i, beam] of beams.entries()) {
			const [x, y] = enemies[i], shoulder = [x - 4, y - 8];
			assert(endsAt(beam, from) && endsAt(beam, shoulder));
			assert.deepEqual([contacts[i].x, contacts[i].y], shoulder);
			from = shoulder;
		}
		const tail = of(frame(.22), 'contact');
		assert(tail.length > 0 && tail.length < 8);
		assert.equal(tail.at(-1).x, enemies.at(-1)[0] - 4);
		assert.equal(frame(.30).length, 0);
	}
});

test('Жила из тучи и падающей стрелы доходит до места их удара', () => {
	for (const [data, feet] of [
		[[26, 40, 80, 2, 120, 66, 338, 72], [[120, 66], [338, 72]]],
		[[71, 40, 80, 8, 120, 66], [[120, 66]]],
		[[75, 90, 130, 2], [[90, 130]]],
		[[77, 90, 130, 100, 2], [[76, -90], [90, 134]]],
	]) {
		const veins = of(paint({ events: [{ data, age: .05 }] }), 'vein');
		assert.equal(veins.length, feet.length);
		for (const [i, foot] of feet.entries()) assert(endsAt(veins[i], foot));
	}
});

// Читаем пиксели выбранной игрой клетки, включая собственную альфу рисунка.
function decodePng(buf) {
	assert.equal(buf.toString('latin1', 1, 4), 'PNG');
	let pos = 8, width = 0, height = 0;
	const idat = [];
	while (pos < buf.length) {
		const len = buf.readUInt32BE(pos), kind = buf.toString('latin1', pos + 4, pos + 8), data = buf.subarray(pos + 8, pos + 8 + len);
		if (kind === 'IHDR') {
			width = data.readUInt32BE(0); height = data.readUInt32BE(4);
			assert.deepEqual([data[8], data[9], data[12]], [8, 6, 0], 'RGBA 8 bit, not interlaced');
		} else if (kind === 'IDAT') idat.push(data);
		pos += 12 + len;
	}
	const raw = zlib.inflateSync(Buffer.concat(idat)), stride = width * 4, px = Buffer.alloc(stride * height);
	for (let y = 0; y < height; y++) {
		const f = raw[y * (stride + 1)], row = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1)), o = y * stride;
		for (let x = 0; x < stride; x++) {
			const a = x >= 4 ? px[o + x - 4] : 0, b = y ? px[o - stride + x] : 0, c = x >= 4 && y ? px[o - stride + x - 4] : 0;
			const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
			const pred = [0, a, b, (a + b) >> 1, pa <= pb && pa <= pc ? a : pb <= pc ? b : c][f];
			px[o + x] = (row[x] + pred) & 255;
		}
	}
	return { width, height, px };
}
const cores = new Map(), meanLight = new Map();
function trunkColors(pic) {
	const key = pic.img + pic.frame;
	if (cores.has(key)) return cores.get(key);
	const { file, cell: [cw, ch], frames } = sheets[pic.img];
	const { width, height, px } = decodePng(readFileSync(new URL('../public/sprites/' + file, import.meta.url)));
	assert.deepEqual([width, height], [cw * frames, ch]);
	const colors = new Set();
	let totalLight = 0;
	for (let x = cw / 4; x < cw * .75; x += 4) {
		let brightest = -1, sample;
		for (let y = 0; y < ch; y++) {
			const i = (y * width + pic.frame * cw + x) * 4;
			const light = (px[i] + 2 * px[i + 1] + px[i + 2]) * px[i + 3];
			totalLight += light;
			if (light > brightest) {
				brightest = light;
				sample = i;
			}
		}
		assert(brightest > 0, 'разрыв в середине ствола');
		colors.add(px.readUInt32BE(sample));
	}
	const result = [...colors].map(c => [c >>> 24, c >>> 16 & 255, c >>> 8 & 255, (c & 255) / 255]);
	cores.set(key, result);
	meanLight.set(key, totalLight / (cw * ch));
	return result;
}

// Тёмная трава. Белый центр имеет все каналы ≥235, у цветного синий
// не слабее зелёного и превосходит красный минимум на 35% от синего.
function assertLight(pic, whiteOnly = false) {
	for (const [r, g, b, coverage] of trunkColors(pic)) {
		const a = pic.alpha * coverage;
		const red = 17 + (r - 17) * a, green = 30 + (g - 30) * a, blue = 23 + (b - 23) * a;
		const white = Math.min(red, green, blue) >= 235;
		assert(white || (!whiteOnly && blue >= green && blue - red >= blue * .35),
			`${pic.img}[${pic.frame}] α=${pic.alpha}: RGB ${[red, green, blue].map(Math.round)}`);
	}
}

test('Белое ядро сохраняется во всех фазах мерцания каждой ступени заряда', () => {
	for (const lite of [false, true]) for (const sec of [1, 2, 3]) {
		for (let ms = 0; ms < 1000; ms += 7) {
			const beams = of(paint({ lite, hold: [100, ...all], tm: 1 + sec + ms / 1000 }), 'charge');
			assert.equal(beams.length, 8);
			for (const beam of beams) assertLight(beam, true);
		}
	}
});

test('Цвет ствола над травой при угасании обрыва, тучи и стрелы', () => {
	const cases = [
		[[74, 10, 70, 165, ...enemies.flat()], 'charge', 180],
		[[26, 40, 80, 2, 120, 66, 180, 80], 'vein', 300],
		[[71, 40, 80, 8, 120, 66], 'vein', 300],
		[[72, 40, 80, 100], 'vein', 300],
		[[75, 90, 130, 2], 'vein', 220],
		[[77, 90, 130, 100, 2], 'vein', 340],
	];
	for (const own of [true, false]) for (const [data, sheet, life] of cases) {
		for (let ms = 0; ms < life; ms++) {
			const beams = of(paint({ own, events: [{ data, age: ms / 1000 }] }), sheet);
			assert(beams.length > 0);
			for (const beam of beams) assertLight(beam);
		}
	}
});

test('Обрыв ярче и шире стойки все первые 60 мс, затем остаются синие нити и искры', () => {
	const held = of(paint({ hold: [700, ...all], lite: true }), 'charge');
	const snap = age => paint({ events: [{ data: [74, 10, 70, 85, ...enemies.flat()], age }] });
	for (let ms = 0; ms < 60; ms++) {
		const beams = of(snap(ms / 1000), 'charge');
		assert.equal(beams.length, held.length);
		assert(beams.every((b, i) => b.height > held[i].height * 1.10));
		assert(beams.every(b => b.frame === 3));
		for (const pic of [beams[0], held[0]]) trunkColors(pic);
		assert(meanLight.get(beams[0].img + beams[0].frame) > meanLight.get(held[0].img + held[0].frame));
	}
	const cyan = of(snap(.09), 'charge')[0], blue = of(snap(.17), 'charge')[0];
	assert(blue.height < cyan.height && cyan.height < held[0].height);
	for (const [r, g, b] of trunkColors(cyan)) assert(b > r && g > 145);
	for (const [r, g, b] of trunkColors(blue)) assert(b > 2 * r && b < 160 && g < 90);
	assert.equal(of(snap(.18), 'charge').length, 0);
	assert(of(snap(.18), 'contact').length > 0);
});

test('Семь чужих цепей на одном месте оставляют насыщенное ядро даже в миг обрыва', () => {
	const data = [74, 10, 70, 165, ...enemies.flat()];
	for (const age of [0, .059, .09, .14, .17]) {
		const beams = of(paint({ events: [{ data, age }], own: false }), 'charge');
		assert.equal(beams.length, 8);
		for (const beam of beams) {
			assert.equal(beam.blend, 'source-over');
			assert.equal(beam.layer, 'ground');
			assert.equal(beam.alpha, .5);
			// Семь одинаковых верхних пикселей над одним пикселем травы.
			assertLight({ ...beam, alpha: 1 - (1 - beam.alpha) ** 7 });
			for (const [red, , blue] of trunkColors(beam)) assert(red < .65 * blue);
		}
	}
});
