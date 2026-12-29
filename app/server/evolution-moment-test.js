import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import { decodePng } from './test-png.js';
import { registerHooks } from 'node:module';
import { Room } from './game.js';
import { AIRBORNE, LANDING_RADIUS } from './evolution-moment.js';
import { evolutionCards, evolutionPairs } from '../public/shared/evolutions.js';
import { evolutionBriefs } from '../public/shared/card-brief.js';
import { HEROES } from '../public/shared/content.js';
import { airPose, drawEvolutionLanding, drawEyeFlares, drawFlightPlume, flightMotion } from '../public/js/evo-sprites.js';
import { tickArsenal } from './arsenal-combat.js';
import { hold } from './evo-puppet.js';
import { dashRefusal } from './mobility.js';
import { SnapshotDecoder } from '../public/js/snapshot-codec.js';

const hooks = registerHooks({ resolve(id, context, next) {
	return next(id.startsWith('/shared/') ? new URL('../public' + id, import.meta.url).href : id, context);
} });
const { Renderer } = await import('../public/js/render.js');
const { Game, lerpEnemy } = await import('../public/js/game.js');
const { EvolutionPanel } = await import('../public/js/evolution-moment.js');
hooks.deregister();

function battle(n, mode = 'lunch') {
	const packets = [];
	const room = new Room('EVOL', (pid, msg, json) => {
		if (pid === 1) packets.push(json ? JSON.parse(json) : structuredClone(msg));
	}, { smithy: true, forgeItems: true, forgeLevels: true });
	room.setMode(mode);
	for (const [i, hero] of Object.keys(HEROES).slice(0, n).entries()) room.addPlayer(i + 1, hero, hero);
	assert(room.start());
	const heroes = [...room.heroes.values()];
	for (const h of heroes) room.handle(h.pid, { t: 'evolution-ready' });
	return { room, heroes, packets };
}

function milestone(room, at) {
	room.time = at - 1 / 30;
	room.tick(1 / 30);
}
function pick(room, h, i) { room.handle(h.pid, { t: 'evolution-pick', id: h.flight.id, i }); }

for (const [id, slot] of [['wisp', 'route'], ['furnace', 'hunt']]) {
	test('Полёт сохраняет остаток времени события · ' + id, () => {
		const { room, heroes } = battle(2);
		const dt = 1 / 30;
		room.time = 60 - dt;
		room.eventSlots.start(id, heroes);
		const event = room.eventSlots[slot];
		const remaining = event.end - room.time;
		for (let i = 0; i < 60; i++) {
			room.tick(dt);
			assert(heroes.every(h => h.st === AIRBORNE));
			assert.equal(room.eventSlots[slot], event);
			assert(Math.abs(event.end - room.time - remaining) < 1e-8);
		}
		for (const h of heroes) pick(room, h, 0);
		room.tick(dt);
		assert(Math.abs(event.end - room.time - (remaining - dt)) < 1e-8);
	});
}

test('Первое событие Обеда начинается, пока весь отряд выбирает эволюцию', () => {
	const { room, heroes } = battle(2);
	milestone(room, 60);
	milestone(room, 65);
	assert(heroes.every(h => h.st === AIRBORNE));
	assert(room.events.active?.scheduled);
});

test('Мини-босс снимает замах без наземной цели и снова атакует после посадки', () => {
	const { room, heroes: [h] } = battle(1);
	room.time = 60 - 1 / 30;
	room.eventSlots.start('furnace', [h]);
	const e = room.eventSlots.hunt.enemy;
	e.windT = .1;
	room.tick(1 / 30);
	assert.equal(h.st, AIRBORNE);
	assert.equal(e.windT, 0);
	assert(!room.blasts.length);
	pick(room, h, 0);
	e.shotT = 0;
	room.tick(1 / 30);
	assert.equal(e.windT, 1);
	for (let i = 0; i < 31; i++) room.tick(1 / 30);
	assert(room.blasts.some(b => b.from === 'furnace:blast'));
});

test('Сундук охоты дожидается посадки и выдаёт одну награду каждому', () => {
	const { room, heroes } = battle(2);
	const dt = 1 / 30, [h] = heroes;
	room.time = 60 - dt;
	room.eventSlots.start('loom', heroes);
	room.tick(dt);
	assert(heroes.every(hero => hero.st === AIRBORNE));
	const enemy = room.eventSlots.hunt.enemy;
	enemy.x = h.x;
	enemy.y = h.y;
	room.killEnemy(enemy, h);
	const chest = room.items.find(item => item.slotReward);
	assert(chest);
	chest.life = 2 * dt;
	const power = heroes.map(hero => hero.smithyPower);
	for (let i = 0; i < 6; i++) room.tick(dt);
	assert(room.items.includes(chest));
	assert.deepEqual(heroes.map(hero => hero.smithyPower), power);
	pick(room, h, 0);
	room.tick(dt);
	assert(!room.items.includes(chest));
	const rewarded = heroes.map(hero => hero.smithyPower);
	assert(rewarded.every((value, i) => value > power[i]));
	room.tick(dt);
	assert.deepEqual(heroes.map(hero => hero.smithyPower), rewarded);
	assert.equal(room.smithyClock.eliteChests, 1);
});

for (const mode of ['lunch', 'night']) for (const size of [1, 4, 8]) {
	test(mode + ', героев ' + size + ' — четыре общие отметки, очередь и выбор каждого', () => {
		const { room, heroes } = battle(size, mode);
		for (const h of heroes) for (let i = 0; i < 5; i++) room.addXp(h, room.xpNeed(h));
		const clock = mode === 'night' ? 1.5 : 1;
		for (const at of [60, 180, 300, 420]) {
			const hands = heroes.map(h => h.smithyChoice);
			milestone(room, at * clock);
			assert.equal(room.state, 'play');
			for (const [i, h] of heroes.entries()) {
				assert.equal(h.st, AIRBORNE);
				assert.equal(h.flight.until, at * clock + 10);
				const choice = h.flight.options[Math.min(i % 3, h.flight.options.length - 1)];
				assert(evolutionPairs(h.hero).some(pair => pair.includes(choice)));
				const id = h.flight.id;
				room.handle(h.pid, { t: 'smithy', id: hands[i].id, i: 0 });
				pick(room, h, h.flight.options.indexOf(choice));
				room.handle(h.pid, { t: 'evolution-pick', id, i: 0 });
				assert.equal(h.arsenal[choice], 1);
				assert.equal(h.st, 0);
				assert.deepEqual(h.smithyChoice.options, hands[i].options);
				assert.notEqual(h.smithyChoice.id, hands[i].id);
			}
		}
		for (const h of heroes) {
			assert.equal(h.smithy.items.filter(id => evolutionCards[id]).length, 4);
			assert.equal(h.smithy.stage, 0);
			for (let i = 0; i < 5; i++) {
				assert(h.smithyChoice.options.every(id => !evolutionCards[id]));
				room.handle(h.pid, { t: 'smithy', id: h.smithyChoice.id, i: 0 });
			}
			assert.equal(h.smithy.stage, 5);
			assert.equal(h.smithyChoice, null);
		}
	});
}

test('десять секунд над толпой, выстрел проходит насквозь, замах босса заканчивается', () => {
	const { room, heroes: [h] } = battle(1);
	h.hp -= 15;
	const hp = h.hp;
	h.dash = { x: 1, y: 0, left: .1 };
	h.trap = { at: 59, x: h.x, y: h.y };
	const gun = room.spawnEnemy('gunner', [h], 1, [h.x + 150, h.y]);
	gun.bs = 'wind'; gun.bt = gun.windT = .15;
	const brood = room.spawnEnemy('brood', [h], 1, [h.x + 200, h.y]);
	brood.bs = 'call'; brood.bt = brood.windT = .15; brood.tx = h.x + 300; brood.ty = h.y;
	const originalIds = new Set(room.enemies.map(e => e.id));
	const ghoul = room.spawnEnemy('ghoul', [h], 1, [h.x, h.y]);
	milestone(room, 60);
	const spot = [h.x, h.y];
	assert.equal(h.trap, null);
	assert.equal(h.dash, null);
	assert(dashRefusal(room, h));
	room.onPos(1, { x: h.x + 150, y: h.y });
	const chosen = h.flight.options[2];
	room.handle(1, { t: 'evolution-focus', id: h.flight.id, i: 2 });
	for (let i = 1; i < 300; i++) {
		room.tick(1 / 30);
		assert.equal(h.hp, hp);
		assert.deepEqual([h.x, h.y], spot);
		assert.equal(h.st, AIRBORNE);
	}
	assert.notEqual(gun.bs, 'wind');
	assert.notEqual(brood.bs, 'call');
	assert(room.enemies.some(e => !originalIds.has(e.id) && Math.abs(Math.hypot(e.x - brood.tx, e.y - brood.ty) - brood.def.call.ring) < 1));
	assert.deepEqual([ghoul.x, ghoul.y], spot);
	room.tick(1 / 30);
	assert.equal(h.st, 0);
	assert.equal(h.arsenal[chosen], 1);
	assert(Math.hypot(ghoul.x - h.x, ghoul.y - h.y) > LANDING_RADIUS - 10);
});

test('напарник, упавший и отключившийся сохраняют личные сроки', () => {
	const { room, heroes: [h, down, mate, off], packets } = battle(4);
	room.downHero(down, 'test');
	down.rev = 40;
	milestone(room, 60);
	assert.equal(down.flight, undefined);
	const foe = room.spawnEnemy('ghoul', [mate], 1, [mate.x + 100, mate.y]);
	pick(room, mate, 0);
	const d = Math.hypot(mate.x - foe.x, mate.y - foe.y);
	room.tick(1 / 30);
	assert(Math.hypot(mate.x - foe.x, mate.y - foe.y) < d);
	assert.equal(down.st, 1);
	const selected = off.flight.options[1];
	room.handle(off.pid, { t: 'evolution-focus', id: off.flight.id, i: 1 });
	room.setOffline(off.pid, true);
	assert.equal(off.st, 1);
	assert.equal(off.arsenal[selected], 1);
	room.manualRevive(down, [mate]);
	room.tick(1 / 30);
	assert.equal(down.st, AIRBORNE);
	assert(down.flight.until > h.flight.until);
	room.resync(h.pid);
	assert.equal(packets.findLast(m => m.t === 'smithy').flight.id, h.flight.id);
});

test('последнее соединение замораживает срок, опоздавший начинает со следующей отметки', () => {
	const { room, heroes: [h] } = battle(1);
	milestone(room, 60);
	room.setOffline(1, true);
	room.tick(1);
	assert.equal(room.time, 60);
	room.setOffline(1, false);
	assert.equal(h.flight.until, 70);
	pick(room, h, 0);
	room.time = 80;
	assert.equal(room.beginLateJoin(2, 'Страж', 'knight', null, 'late'), null);
	const late = room.heroes.get(2);
	room.handle(2, { t: 'evolution-ready' });
	room.tick(1 / 30);
	assert(!late.flight);
	milestone(room, 180);
	assert.equal(late.flight.until, 190);
});

test('ключ, дельта, край цели, превращение и гибель, взгляд союзника, повтор пакета', () => {
	const { room, heroes: [h, mate], packets } = battle(4);
	const game = new Game({ send() {} }), decoder = new SnapshotDecoder();
	game.me = mate.pid;
	game.begin(room.startMsg());
	const feed = () => {
		room.snapshot();
		const wire = packets.at(-1), decoded = decoder.decode(wire);
		assert(decoded);
		game.onSnapshot(decoded);
		return wire;
	};
	h.x = 99990;
	room.time = 59.9;
	feed();
	room.onPos(h.pid, { x: 100020, y: h.y });
	assert.equal(h.x, 100000);
	mate.x = 99989;
	milestone(room, 60);
	pick(room, mate, 0);
	tickArsenal(room, 1 / 30);
	const edge = room.spawnEnemy('brute', [h], 1, [h.x - LANDING_RADIUS - 4, h.y]);
	const immune = room.spawnEnemy('gunner', [h], 1, [h.x - 15, h.y]);
	immune.immuneT = 80;
	const doomed = room.spawnEnemy('ghoul', [h], 1, [h.x - 10, h.y]);
	const gold = room.spawnEnemy('ghoul', [h], 1, [h.x - 20, h.y]);
	const owned = room.spawnEnemy('ghoul', [mate], 1, [h.x - 30, h.y]);
	const lost = room.spawnEnemy('bat', [h], 1, [h.x - 5, h.y]);
	room.needKey.add(1);
	assert.equal(feed().K, 1);
	const before = game.latest();
	room.time = 60.05;
	assert(hold(room, mate, owned, 'test', 1));
	gold.goldFrom = room.time; gold.goldUntil = 80;
	pick(room, h, 0);
	assert.equal(room.landingPushes.some(j => j[0] === edge.id), true);
	assert.equal(room.landingPushes.some(j => [immune.id, gold.id, owned.id].includes(j[0])), false);
	assert.equal(immune.x, 99985);
	room.hurtEnemy(doomed, doomed.hp + 100, mate, { weapon: 'bolt', tags: [], raw: true });
	assert(doomed.dead);
	lost.x -= 5000;
	room.time = 60.1;
	const delta = feed();
	assert(!delta.K);
	const after = game.latest(), i = after.eIdx.get(edge.id);
	const translations = [];
	const canvas = new Proxy({ globalAlpha: 1, measureText: () => ({ width: 144 }), translate(x, y) { translations.push([x, y]); } }, {
		get: (target, key) => target[key] ?? (() => {}),
	});
	const renderer = Object.assign(Object.create(Renderer.prototype), { tmp: {}, visible: x => x > 99980,
		heroMotion: new Map(), sprites: { ready: true, get: id => ({ img: id, cw: 64, ch: 64 }),
			tinted: id => ({ img: id, cw: 144, ch: 144, ax: 72, ay: 135, body: 14 }) } });
	for (const tm of [60.04, 60.05, 60.1]) {
		game.view = { a: before, b: after, tm, t: (tm - 60) * 10, et: (tm - 60) * 10 };
		game.applyEffects();
		translations.length = 0;
		renderer.drawEvolutionLights(canvas, game, tm, true);
		renderer.drawEvolutionLights(canvas, game, tm);
		renderer.drawPlayers(canvas, game, tm);
		assert.equal(translations.length, tm < 60.05 ? 3 : 0);
		if (translations.length) assert.equal(translations[2][0], 100000);
		const p = lerpEnemy(game.view, i, {});
		assert.equal(p.x, tm < 60.05 ? before.e[before.eIdx.get(edge.id) + 2] : Math.round(edge.x));
	}
	assert(!after.eIdx.has(doomed.id) && !after.eIdx.has(lost.id));
	assert.equal(after.flights.find(f => f[0] === h.pid)[2], 60.05);
	assert.equal(decoder.decode(delta), null);
});

test('прежняя вкладка сохраняет обычную выдачу и заканчивает Обед', () => {
	const room = new Room('OLD', () => {}, { smithy: true, forgeItems: true, forgeLevels: true });
	room.setMode('lunch'); room.addPlayer(1, 'Страж', 'knight'); room.start();
	const h = room.heroes.get(1);
	milestone(room, 60);
	assert.equal(h.flight, undefined);
	milestone(room, 600);
	assert.equal(room.state, 'over');
});

test('кольцо удерживает героя в полёте, поставленное оружие отзывается', () => {
	const { room, heroes } = battle(8);
	for (const h of heroes) h.arsenalState = { evo: { placed: true } };
	milestone(room, 60);
	for (const h of heroes) assert.equal(h.arsenalState, null);
	const [h] = heroes;
	room.startFinale(heroes);
	const f = room.fin;
	h.x = f.cx + f.r + 100;
	room.finaleWall();
	assert(h.x < f.cx + f.r && h.x > f.cx);
	pick(room, h, 0);
	assert.equal(h.flightPose[3], h.x);
});

test('без PNG земли запасной рисунок совпадает с тактом и полным радиусом толчка', () => {
	const drawn = [], requested = [];
	const ctx = { save() {}, restore() {}, translate() {}, globalAlpha: 1, drawImage(...args) { drawn.push(args); } };
	const sprites = { get(id) {
		requested.push(id);
		return id === 'evo_herald_dust' ? { img: 'dust', frames: 1, cw: 64, ch: 64 } : null;
	} };
	const flights = [[1, 60, 65, 20, 10, LANDING_RADIUS]];
	for (const tm of [64.999, 65, 66]) drawEvolutionLanding(ctx, sprites, flights, tm);
	assert.deepEqual(requested, ['evolution_earth', 'evo_herald_dust']);
	assert.equal(drawn.length, 1);
	assert.equal(drawn[0][0], 'dust');
	assert.equal(drawn[0][7], LANDING_RADIUS * 2);
});

test('взлёт сохраняет столб и два луча при недоступных листах', () => {
	const drawn = [];
	const origins = [], sides = [];
	const ctx = { save() {}, restore() {}, rotate() {}, scale(side) { sides.push(side); },
		translate(x, y) { origins.push([x, y]); }, globalAlpha: 1,
		drawImage(img, sx, sy, sw, sh, x, y, width, height) { drawn.push({ img, width, height }); } };
	const available = new Set(['evo_smith_flame', 'evo_stormcaller_spark']);
	const sprites = { get(id) { return available.has(id) ? { img: id, cw: 64, ch: 64 } : null; } };
	const flight = [1, 60, null], a = { tm: 60 };
	assert.equal(flightMotion({ a, tm: 60 }, flight).lift, 0);
	const motion = flightMotion({ a, tm: 60.4 }, flight);
	drawFlightPlume(ctx, sprites, 30, 40, motion);
	drawEyeFlares(ctx, sprites, 27, 33, 40 - motion.lift, motion);
	assert.deepEqual(drawn.map(d => d.img), ['evo_smith_flame', 'evo_stormcaller_spark', 'evo_stormcaller_spark']);
	assert(drawn[0].height >= motion.lift && motion.lift >= 130);
	assert(drawn.slice(1).every(d => d.width > 100));
	assert.deepEqual(sides, [-1, 1]);
	assert.deepEqual(origins.slice(1), [[27, 40 - motion.lift], [33, 40 - motion.lift]]);
});

test('оба лазера держат длину и свет от взлёта до посадки, медленно проходят дугу в 12°', () => {
	const sprites = { get: () => ({ cw: 384, ch: 64 }) };
	let alpha, angle;
	const beams = [], angles = [];
	const ctx = {
		globalAlpha: 1, save() { alpha = this.globalAlpha; }, restore() { this.globalAlpha = alpha; },
		rotate(a) { angle = a * 180 / Math.PI; }, translate() {}, scale() {},
		drawImage(...args) { beams.push({ width: args[7], energy: this.globalAlpha, angle }); },
	};
	for (let frame = 0; frame < 600; frame++) {
		beams.length = 0;
		drawEyeFlares(ctx, sprites, -2, 2, 10, { age: frame / 60 });
		assert.equal(beams.length, 2);
		for (const beam of beams) {
			assert(beam.width >= 150 && beam.width <= 220);
			assert(beam.energy >= .87 && beam.energy <= 1);
			assert(beam.angle <= -8 && beam.angle >= -20);
		}
		if (frame) assert(Math.abs(beams[0].angle - angles.at(-1)) < .15);
		angles.push(beams[0].angle);
	}
	assert(Math.max(...angles) - Math.min(...angles) > 11.9);
});

test('три кадра ткани на героя, плавный размер и касание земли в момент толчка', () => {
	const open = [1, 60, null], landed = [1, 60, 65];
	const sizes = [], sheets = [], eyes = [];
	const ctx = new Proxy({ translate(x, y) { eyes.push([x, y]); } }, { get: (o, k) => o[k] ?? (() => {}) });
	const renderer = Object.assign(Object.create(Renderer.prototype), {
		sprites: { tinted: () => ({ cw: 144, ch: 144, ax: 72, ay: 135 }), get: () => ({ cw: 144, ch: 48 }) },
		drawHeroSprite(_ctx, sheet, x, y, color, fx, fy, now, me, moving, pid, meta, marker, frame, lift, size) {
			assert.equal(fx, 0);
			sizes.push(size); sheets.push(frame);
		},
	});
	const allFrames = new Set();
	for (const hero of Object.keys(HEROES)) {
		sheets.length = 0;
		const pose = airPose(hero, 1);
		for (const age of [1.05, 1.25, 1.45, 1.65]) {
			eyes.length = 0;
			const motion = flightMotion({ a: { tm: 60 }, tm: 60 + age }, open);
			renderer.drawAirHero(ctx, 200, 300, { hero }, null, motion, age, false, 2, true);
			renderer.drawAirHero(ctx, 200, 300, { hero }, null, motion, age, false, 2);
			assert.deepEqual(eyes.map(([x]) => x), [pose.left, pose.right].map(x => 200 + (x - 72) * .5));
			assert.equal(eyes[0][1], 300 + 14 * .95 - motion.lift + (pose.eyeY - 135) * .5);
			assert.equal(sizes.at(-1), 1);
		}
		assert.equal(new Set(sheets).size, 3);
		for (const frame of sheets) allFrames.add(frame);
	}
	assert.equal(allFrames.size, 24);
	sizes.length = 0;
	for (const [tm, f] of [[60, open], [60.19, open], [60.4, open], [64.95, landed], [65, landed]]) {
		const motion = flightMotion({ a: { tm: f === open ? 60 : 64.9 }, tm }, f);
		renderer.drawAirHero(ctx, 0, 0, { hero: 'knight' }, null, motion, tm, true, 1);
		if (tm === 65) assert.equal(motion.lift, 0);
	}
	assert.equal(sizes[0], 2 / 3);
	assert(sizes[0] < sizes[1] && sizes[1] < sizes[2]);
	assert.equal(sizes[2], 1);
	assert(sizes[2] > sizes[3] && sizes[3] > sizes[4]);
	assert.equal(sizes[4], sizes[0]);
});

test('лист и маска совпадают во всех 24 клетках, глаза и прозрачные края сохраняются', () => {
	const base = new URL('../public/sprites/', import.meta.url);
	const manifest = JSON.parse(readFileSync(new URL('manifest.json', base)));
	const entry = manifest.evolution_heroes;
	const read = file => decodePng(readFileSync(new URL(file, base)));
	const art = read(entry.file), mask = read(entry.mask);
	const [cw, ch] = entry.cell;
	assert.deepEqual([art.width, art.height], [24 * cw, ch]);
	assert.deepEqual([mask.width, mask.height], [art.width, art.height]);
	const flares = read(manifest.evolution_eyes.file);
	assert.deepEqual([flares.width, flares.height], manifest.evolution_eyes.cell);
	assert.equal(manifest.evolution_eyes.frames, 1);
	// От глаза до рассыпающегося конца на каждом срезе есть светлая сердцевина.
	for (let x = 2; x < flares.width * .87; x++) {
		let lit = false;
		for (let y = 25; y < 40; y++) {
			const k = (y * flares.width + x) * 4;
			if (flares.px[k] > 225 && flares.px[k + 1] > 195 && flares.px[k + 3] > 205) lit = true;
		}
		assert(lit, 'Разрыв луча на пикселе ' + x);
	}
	assert.equal(flares.px[3], 0);
	for (const hero of Object.keys(HEROES)) {
		for (const age of [.05, .25, .65]) {
			const { frame, left, right, eyeY } = airPose(hero, age);
			let cloth = 0;
			const edgeAlpha = new Set();
			for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) {
				const k = ((y * art.width) + frame * cw + x) * 4;
				if (x === 0 || !y || x === cw - 1 || y === ch - 1) assert.equal(art.px[k + 3], 0);
				if (mask.px[k + 3]) { cloth++; assert.equal(art.px[k + 3], 255); }
				if (art.px[k + 3] > 0 && art.px[k + 3] < 255) {
					const [r, g, b, a] = art.px.subarray(k, k + 4);
					assert(r > g && g > b && a < 128, 'Мягкий золотой край');
					edgeAlpha.add(a);
				}
			}
			assert(cloth > 0);
			assert(edgeAlpha.size >= 4, 'Свет рассеивается от края каждой позы');
			for (const x of [left, right]) {
				const k = ((eyeY * art.width) + frame * cw + x) * 4;
				const [r, g, b, a] = art.px.subarray(k, k + 4);
				assert.equal(a, 255);
				assert(r >= g && g > b, 'Золотой глаз ' + hero);
				assert.equal(mask.px[k + 3], 0, 'Плащ не перекрашивает глаза');
			}
		}
	}
});

test('передний свет маскируется тем же кадром героя, поле остаётся нижнему слою', () => {
	const layer = [], front = [];
	const face = {
		canvas: {}, globalAlpha: 1, clearRect() { layer.length = 0; },
		save() {}, restore() {}, scale() {}, rotate() {}, translate() {},
		drawImage(img, sx) { layer.push([img, sx, this.globalCompositeOperation]); },
	};
	const sheet = { img: 'hero', cw: 144, ch: 144, ax: 72, ay: 135 };
	const renderer = Object.assign(Object.create(Renderer.prototype), {
		airLight: face, sprites: { tinted: () => sheet, get: () => ({ img: 'beam', cw: 384, ch: 64 }) },
		drawHeroSprite(...args) { front.push([args[1].img, args[13], args[16]]); },
	});
	const ctx = { drawImage(img) { front.push(img); } };
	const age = .65, pose = airPose('smith', age);
	renderer.drawAirHero(ctx, 200, 300, { hero: 'smith' }, null, { age, amount: 1, lift: 134 }, 10, true, 1);
	assert.deepEqual(layer.map(([img]) => img), ['beam', 'beam', 'hero']);
	assert.deepEqual(layer.at(-1), ['hero', pose.frame * sheet.cw, 'destination-in']);
	assert.deepEqual(front, [['hero', pose.frame, true], face.canvas]);
});

test('без листа полёта остаются обычный герой в воздухе и два световых акцента', () => {
	const sprite = { body: 14, ax: 48, ay: 90 };
	const calls = [];
	const renderer = Object.assign(Object.create(Renderer.prototype), {
		sprites: { tinted: () => null, get: id => id === 'evo_stormcaller_spark' ? { img: id, cw: 64, ch: 48 } : null },
		drawHeroSprite(...args) { calls.push([args[1], args[14], args[15]]); },
	});
	const ctx = new Proxy({ drawImage(img) { calls.push(img); } }, { get: (o, k) => o[k] ?? (() => {}) });
	const motion = flightMotion({ tm: 61, a: { tm: 60.9 } }, [2, 60, null]);
	renderer.drawAirHero(ctx, 10, 20, { hero: 'ranger' }, sprite, motion, 61, false, 2, true);
	renderer.drawAirHero(ctx, 10, 20, { hero: 'ranger' }, sprite, motion, 61, false, 2);
	assert.deepEqual(calls, ['evo_stormcaller_spark', 'evo_stormcaller_spark', [sprite, motion.lift, 1.5]]);
});

function panelFixture() {
	const requests = [], elements = new Map(), sent = [];
	class Element {
		set src(url) { this.url = url; requests.push(url); }
		get src() { return this.url; }
		style = {};
		children = [];
		attrs = {};
		hidden = true;
		append(...nodes) { this.children.push(...nodes); }
		replaceChildren() { this.children = []; }
		setAttribute(name, val) { this.attrs[name] = val; }
		removeAttribute(name) { delete this[name]; }
		focus() { this.onfocus?.(); }
		contains() { return false; }
		load() { this.loaded = true; }
		play() { this.playing = true; return Promise.resolve(); }
		pause() { this.playing = false; }
	}
	const panel = new EvolutionPanel({ createElement: () => new Element(), getElementById(id) {
		if (!elements.has(id)) elements.set(id, new Element());
		return elements.get(id);
	} }, msg => sent.push(msg));
	return { panel, requests, sent };
}

test('три заранее загруженных фильма, таймер, мышь, стрелки, цифры и пробел', () => {
	const { panel, sent } = panelFixture();
	panel.prepare('knight');
	const options = evolutionPairs('knight').map(([root]) => root);
	for (const id of options) {
		const v = panel.videos.get(id);
		assert(v.loaded && v.loop && v.muted && v.playsInline);
		assert.equal(v.src, '/reels/' + id + '.mp4');
	}
	panel.sync({ nextFlight: 60 }, 10);
	assert.equal(panel.next.textContent, 'Эволюция в 1:00');
	const flight = { id: 'one', index: 0, until: 70, options };
	panel.sync({ flight }, 60);
	assert.equal(panel.list.children.length, 3);
	assert.equal(panel.clock.textContent, '10 с');
	for (const v of panel.videos.values()) assert(v.playing);
	assert(panel.key({ code: 'ArrowUp' }));
	assert.equal(sent.at(-1).i, 2);
	assert(panel.key({ code: 'Space' }));
	assert.deepEqual(sent.at(-1), { t: 'evolution-pick', i: 2, id: 'one' });
	panel.list.children[0].onpointerenter();
	panel.list.children[0].onclick();
	assert.equal(sent.at(-1).i, 0);
	for (let i = 1; i <= 3; i++) {
		assert(panel.key({ code: 'Digit' + i }));
		assert.equal(sent.at(-1).i, i - 1);
	}
	panel.sync({ flight }, 69.8);
	assert.equal(panel.clock.textContent, '1 с');
	panel.sync({ nextFlight: 180 }, 70);
	assert(panel.panel.hidden);
	for (const v of panel.videos.values()) assert(!v.playing);
});

test('при входе и возврате все три кадра героя запрашиваются раньше любого MP4', () => {
	const { panel, requests } = panelFixture();
	for (const hero of Object.keys(HEROES)) {
		requests.length = 0;
		panel.prepare(hero);
		const moves = evolutionPairs(hero).map(([id]) => id);
		assert.deepEqual(requests, [
			...moves.map(id => '/reel-posters/' + id + '.webp'),
			...moves.map(id => '/reels/' + id + '.mp4'),
		]);
		assert(panel.panel.hidden);
		for (const poster of panel.posters.values()) assert.equal(poster.fetchPriority, 'high');
	}
});

test('первый кадр, задержка и ошибка видео, отказ картинки и развитие на холодном возврате', () => {
	const { panel } = panelFixture();
	panel.prepare('knight');
	const moves = evolutionPairs('knight');
	const options = moves.map(([first, next], i) => i === 2 ? next : first);
	const [gate, cape, shield] = moves.map(([id]) => panel.posters.get(id));
	gate.onload(); // Первый кадр успел до открытия, остальные ещё в пути.
	panel.sync({ flight: { id: 'rejoin', until: 70, index: 0, options } }, 62.57);
	assert.equal(panel.clock.textContent, '8 с');
	for (const [i, [root]] of moves.entries()) {
		const button = panel.list.children[i];
		const [brief, poster, video] = button.children[0].children;
		assert.equal(poster, panel.posters.get(root));
		assert.equal(video, panel.videos.get(root));
		assert.equal(video.className, '');
		assert.equal(poster.hidden, i !== 0);
		const [icon, phrase] = brief.children;
		assert.equal(icon.className, 'arsenal-evolution-icon');
		assert.equal(icon.style.backgroundPositionX, -32 * evolutionCards[options[i]][8] + 'px');
		assert.equal(phrase, evolutionBriefs[options[i]][1]);
		assert.equal(button.attrs['aria-description'], phrase);
	}
	const video = panel.videos.get(moves[0][0]);
	video.onplaying();
	assert.equal(video.className, 'playing');
	video.onerror();
	assert.equal(video.className, '');
	assert.equal(gate.hidden, false);
	cape.onload();
	panel.videos.get(moves[1][0]).onerror();
	assert.equal(cape.hidden, false);
	shield.onerror();
	panel.videos.get(moves[2][0]).onerror();
	assert(shield.hidden);
	assert.equal(panel.videos.get(moves[2][0]).className, '');
});
