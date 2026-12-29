import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { registerHooks } from 'node:module';
import { test } from 'node:test';
import { Room } from './game.js';
import { tickBossHands } from './boss-items.js';
import { generator } from '../public/shared/arsenal.js';
import { icefortressTick } from './duo-wave1.js';
import { BREAK_DROPS, DUOS, ITEMS, ITEM_TYPES, orbitAngle, MAX_GEMS, PLAYER_RADIUS } from '../public/shared/content.js';
import { SnapshotDecoder } from '../public/js/snapshot-codec.js';

const hooks = registerHooks({ resolve(id, context, next) {
	return next(id.startsWith('/shared/') ? new URL('../public' + id, import.meta.url).href : id, context);
} });
const { Game, groundCallAt } = await import('../public/js/game.js');
const { Renderer } = await import('../public/js/render.js');
hooks.deregister();

function battle(count = 2) {
	const room = new Room('GROUND', () => {}, { smithy: true, forgeItems: true, forgeLevels: true });
	for (const [i, hero] of ['knight', 'witch', 'ranger', 'herald', 'smith', 'stormcaller'].slice(0, count).entries()) {
		room.addPlayer(i + 1, 'Герой ' + (i + 1), hero);
	}
	assert.ok(room.start());
	const heroes = [...room.heroes.values()];
	for (const h of heroes) { h.x = 0; h.y = 0; }
	return { room, heroes };
}

test('Остывший опыт лежит на месте. Магнит расширяет шаг, долю получает и упавший', () => {
	const { room, heroes } = battle();
	const [h, ally] = heroes;
	ally.st = 1;
	room.dropGem(82, 0, 3);
	room.dropGem(5000, 0, 7);
	room.time = 480;
	room.sweepFarGems(heroes);
	room.updateGems(1/30, heroes);
	assert.deepEqual(room.gems.map(g => [g.x, g.cool]), [[82, true], [5000, true]]);
	h.arsenal.reach = 1;
	room.recalcMods(h);
	room.updateGems(1/30, heroes);
	assert.deepEqual(room.gems.map(g => g.x), [5000]);
	assert.equal(h.xp, 3 * room.xpMul);
	assert.equal(ally.xp, h.xp);
});

test('Радиус шага и прибавка Магнита одинаковы с напарником в сети и без него', () => {
	const { room, heroes } = battle();
	const [guard, witch] = heroes;
	guard.x = -500;
	guard.offline = true;
	room.dropGem(60, 0, 1);
	room.dropGem(61, 0, 1);
	room.dropGem(82, 0, 1);
	room.dropGem(83, 0, 1);
	const step = () => room.updateGems(1 / 30, heroes);
	step();
	assert.deepEqual(room.gems.map(g => g.x), [61, 82, 83]);
	guard.offline = false;
	step();
	assert.deepEqual(room.gems.map(g => g.x), [61, 82, 83]);
	assert.equal(room.fx.find(e => e[0] === 'footgem')[1], witch.pid);
	witch.arsenal.reach = 1;
	room.recalcMods(witch);
	step();
	assert.deepEqual(room.gems.map(g => g.x), [83]);
	assert.equal(witch.xp, 3 * room.xpMul);
	assert.equal(guard.xp, witch.xp);
});

test('За толпой остаётся один общий запас. Зов требует похода и забирает его один раз', () => {
	const { room, heroes } = battle();
	for (let i = 0; i < MAX_GEMS + 15; i++) room.dropGem(2600 + i, 0, 1);
	room.time = 480;
	room.updateGems(1/30, heroes);
	assert.equal(room.gems.length, MAX_GEMS);
	assert.equal(room.gems.reduce((sum, g) => sum + g.xp, 0), MAX_GEMS + 15);
	room.spawnEnemy('brute', heroes, 1, [35, 0]);
	room.placeGroundCall(heroes);
	room.placeGroundCall(heroes);
	assert.equal(room.items.length, 1);
	const it = room.items[0];
	assert.ok(it.x < 0 && Math.hypot(it.x, it.y) >= 350 && Math.hypot(it.x, it.y) <= 500);
	room.updateItems(1/30, heroes);
	assert.equal(room.items.length, 1);
	heroes[1].x = it.x; heroes[1].y = it.y;
	heroes[1].offline = true;
	room.updateItems(1/30, heroes);
	assert.equal(room.items.length, 1);
	heroes[1].offline = false;
	room.updateItems(1/30, heroes);
	assert.equal(room.items.length, 0);
	assert.equal(room.gems.length, 0);
	assert.equal(room.xpCool, (MAX_GEMS + 15) * room.xpMul);
	assert.deepEqual(room.fx.filter(e => e[0] === 'footgem').map(e => e[1]), [2]);
	room.dropGem(2600, 0, 2);
	room.updateGems(1/30, heroes);
	assert.equal(room.gems.length, 1);
});

for (const key of [false, true]) test('Отклик по часам боя, владелец и запасной рисунок · ' + (key ? 'ключ' : 'дельта'), () => {
	const { room, heroes } = battle();
	const [own, partner] = heroes;
	own.x = 99700; partner.x = 99970;
	const client = new Game({});
	client.begin(room.startMsg());
	client.me = key ? partner.pid : own.pid;
	const sounds = [];
	client.sound = { ready: () => true, gem: (...args) => sounds.push(args), fx() {}, shot() {} };
	const decoder = new SnapshotDecoder();
	let wire;
	room.send = (pid, msg, json) => { if (pid === own.pid && msg.t === 's') wire = JSON.parse(json); };
	room.needKey.add(own.pid);
	room.time = 5;
	const target = room.spawnEnemy('ghoul', heroes, 1, [100000, 0]);
	const blade = DUOS.icefortress.levels[0];
	const angle = orbitAngle(5.04, blade.rps, 0, blade.count);
	const statue = room.spawnEnemy('ghoul', heroes, 1, [own.x + Math.cos(angle)*blade.radius, own.y + Math.sin(angle)*blade.radius]);
	statue.hp = statue.maxHp = 500;
	const boss = room.spawnEnemy('boss', heroes, 1, [99900, 0]);
	boss.immuneT = 20;
	room.dropGem(98000, 0, 5);
	room.dropGem(99999, 0, 1);
	const known = room.gems.at(-1).id;
	room.snapshot();
	client.onSnapshot(decoder.decode(wire));
	room.time = 5.04;
	room.tickNo = 151;
	room.rebuildGrid();
	icefortressTick(room, own, {}, blade);
	assert.ok(statue.statueUntil > room.time && !statue.dead);
	room.onPos(partner.pid, { x: 100002, y: 0 });
	assert.equal(partner.x, 100000);
	room.killEnemy(target, own);
	room.hurtEnemy(boss, 9999, own);
	assert.ok(!boss.dead);
	room.updateGems(1/30, heroes);
	room.time = 5.1;
	if (key) room.needKey.add(own.pid);
	room.snapshot();
	assert.equal(wire.K === 1, key);
	assert.ok(wire.gp && !wire.fn?.includes('footgem'));
	const packet = decoder.decode(wire);
	client.onSnapshot(packet);
	const play = tm => { client.view.tm = tm; client.applyEffects(); };
	const frame = client.latest();
	assert.equal(frame.gemTaken.get(known), 5.04);
	assert.deepEqual(frame.groundBeforePickup, [known, 99999, 0, 0]);
	const sheet = { img: 'gems', cw: 48, ch: 48, ax: 24, ay: 45 };
	const floor = Object.assign(Object.create(Renderer.prototype), { sprites: {get: () => sheet}, tmp: {}, visible: () => true });
	const seen = [];
	const ctx = new Proxy({}, { get: (_, key) => key === 'drawImage' ? (...args) => seen.push(args[0]) : () => {} });
	Object.assign(client.view, { a: client.snaps.at(-2), b: frame, t: .4 });
	play(5.039);
	assert.equal(client.gemFlashes.length, 0);
	floor.drawGems(ctx, client.view, 0);
	assert.deepEqual(seen, ['gems']);
	play(5.04);
	seen.length = 0;
	floor.drawGems(ctx, client.view, 0);
	assert.deepEqual(seen, []);
	assert.deepEqual(client.gemFlashes, [{ pid: partner.pid, x: 99999, y: 0, tier: 0, call: false, start: 5.04 }]);
	client.onSnapshot(packet);
	play(5.15);
	assert.equal(client.gemFlashes.length, 1);
	assert.equal(sounds.length, key ? 1 : 0);
	const images = [];
	const renderer = Object.assign(Object.create(Renderer.prototype), {
		visible: x => x >= partner.x - 640,
		sprites: { get: id => id === 'gem_spark' ? { img: id, cw: 16, ch: 16, ax: 8, ay: 8 } : null },
	});
	renderer.drawGemFlashes({ drawImage: (...args) => images.push(args) }, client);
	assert.equal(images[0][0], 'gem_spark');
	assert.equal(images[0][1], 16);
	play(5.3);
	assert.equal(client.gemFlashes.length, 0);
});

test('Уход за край видимости и выпадение без подбора оставляют землю без вспышки', () => {
	const { room, heroes } = battle();
	const client = new Game({});
	client.begin(room.startMsg());
	room.dropGem(700, 0, 3);
	room.time = 20;
	client.onSnapshot(room.snapshot());
	for (const h of heroes) h.x = -400;
	room.time = 20.1;
	client.onSnapshot(room.snapshot());
	client.view.tm = 20.1;
	client.applyEffects();
	assert.equal(room.gems.length, 1);
	assert.deepEqual(client.latest().g, []);
	assert.deepEqual(client.gemFlashes, []);
});

test('Салют забирает свою добычу, завершённая серия — оставшийся запас', () => {
	const { room, heroes } = battle();
	room.time = 200;
	room.dropGem(1300, 0, 4);
	const victim = room.spawnEnemy('ghoul', heroes, 1, [750, 0]);
	room.killEnemy(victim, heroes[1], { weapon: 'fireworks' });
	room.updateGems(1/30, heroes);
	assert.deepEqual(room.gems.map(g => g.x), [1300]);
	assert.equal(room.fx.find(e => e[0] === 'footgem')[1], heroes[1].pid);
	room.events.force = 'streak';
	room.events.next = 0;
	room.events.tick(heroes);
	assert.equal(room.events.active.id, 'streak');
	room.kills += room.events.active.b;
	room.time += 1;
	room.events.tick(heroes);
	const was = room.xpHot;
	room.updateGems(1/30, heroes);
	assert.equal(room.gems.length, 0);
	assert.equal(room.xpHot, was + 4 * room.xpMul);
	assert.ok(heroes.every(h => h.streakT > room.time));
});

test('Первый зов приходит на 45-й секунде и оставляет время на подход', () => {
	const { room, heroes } = battle();
	room.dropGem(3500, 0, 1);
	heroes[1].x = 48;
	room.time = 44.95;
	room.tick(1/30);
	assert.ok(!room.items.some(it => it.groundCall));
	room.tick(1/30);
	const item = room.items.find(it => it.groundCall);
	assert.ok(item);
	room.tick(1/30);
	assert.ok(room.items.includes(item));
	heroes[0].x = item.x; heroes[0].y = item.y;
	room.tick(1/30);
	assert.ok(!room.items.includes(item));
	assert.equal(room.xpCool, room.xpMul);
});

function stock(room, heroes) {
	room.dropGem(3200, 0, 5);
	room.time = 45;
	room.updateGems(1 / 30, heroes);
}

test('Зов у большей группы в углу карты. Упавшие и отключённые не образуют группу', () => {
	const { room, heroes } = battle(6);
	const [solo, a, b, down, offline, c] = heroes;
	a.x = b.x = c.x = 99990;
	a.y = c.y = 99990;
	b.y = 99920;
	c.x -= 60;
	down.st = 1;
	offline.offline = true;
	stock(room, heroes);
	room.placeGroundCall(heroes);
	const [it] = room.items;
	assert.ok(it.x <= 100000 && it.y <= 100000);
	const gap = Math.min(...[a, b, c].map(h => Math.hypot(it.x - h.x, it.y - h.y)));
	assert.ok(gap >= 350 && gap <= 500);
	assert.ok([a, b, c].some(h => Math.abs(it.y - h.y) <= 320));
	assert.ok(Math.hypot(it.x - solo.x, it.y - solo.y) > 500);
});

test('Опасность проверяется у предмета: сторона босса, взрыв, красная полоса и враг вплотную', () => {
	const { room, heroes } = battle(1);
	stock(room, heroes);
	room.spawnEnemy('boss', heroes, 1, [900, 0]);
	const foe = room.spawnEnemy('brute', heroes, 1, [-430, 200]);
	room.addBlast(-450, -100, 170, 45, 0, null, 1, 2);
	room.snapshot(); // Круг уже отправлен. Красная полоса ещё в текущем пакете.
	room.fx.push(['bline', -600, 0, 0, 0, 64, 1]);
	room.placeGroundCall(heroes);
	const [it] = room.items;
	assert.ok(it.x <= 0 && Math.abs(it.y) > 32 + PLAYER_RADIUS);
	assert.ok(Math.hypot(it.x + 450, it.y + 100) > 170 + PLAYER_RADIUS);
	assert.ok(Math.hypot(it.x - foe.x, it.y - foe.y) > foe.r + 48);
	assert.ok(Math.hypot(it.x, it.y) >= 350 && Math.hypot(it.x, it.y) <= 500);
	room.addBlast(0, 0, 700, 45, 0, null, 1, 50);
	room.placeGroundCall(heroes);
	assert.deepEqual(room.items, [it]);
	room.updateItems(100, heroes);
	for (let i = 0; i < 90; i++) room.dropItem('dew', 800, 1000);
	assert.ok(room.items.includes(it));
	room.snapshot();
	room.time += 101;
	room.placeGroundCall(heroes);
	assert.equal(room.items.filter(o => o.groundCall).length, 1);
	assert.ok(!room.items.includes(it));
});

test('В прологе последний зов заменяет прежний и лежит в 200–300 единицах внутри кольца', () => {
	const { room, heroes } = battle(1);
	heroes[0].x = -99998;
	stock(room, heroes);
	room.placeGroundCall(heroes);
	const old = room.items[0];
	room.time = room.finPlan.pre - 1 / 60;
	room.tick(1 / 30);
	const [it] = room.items;
	assert.ok(it.groundCall && it.id !== old.id);
	const d = Math.hypot(it.x - heroes[0].x, it.y - heroes[0].y);
	assert.ok(d >= 200 && d <= 300 && it.x >= -100000);
	assert.ok(Math.hypot(it.x - room.fin.cx, it.y - room.fin.cy) < room.fin.r1);
});

test('Отправленная красная полоса закрывает прежнюю точку, после замаха снова открывает', () => {
	const { room, heroes } = battle(1);
	stock(room, heroes);
	room.placeGroundCall(heroes);
	const [first] = room.items;
	room.fx.push(['bline', first.x - 180, first.y, first.x + 180, first.y, 80, 1]);
	room.snapshot();
	room.placeGroundCall(heroes);
	const [next] = room.items;
	assert.ok(Math.abs(next.y - first.y) > 40 || Math.abs(next.x - first.x) > 180);
	room.time += 2;
	room.placeGroundCall(heroes);
	assert.deepEqual(room.items.map(it => [it.x, it.y]), [[first.x, first.y]]);
});

test('Без живых героев в сети зов не появляется и не подбирается', () => {
	const { room, heroes } = battle();
	stock(room, heroes);
	heroes[0].offline = true;
	heroes[1].st = 1;
	room.placeGroundCall(heroes);
	assert.deepEqual(room.items, []);
	heroes[0].offline = false;
	room.placeGroundCall(heroes);
	const [it] = room.items;
	heroes[0].offline = true;
	for (const h of heroes) { h.x = it.x; h.y = it.y; }
	room.updateItems(1, heroes);
	assert.deepEqual(room.items, [it]);
});

test('Зов ждёт освобождения поля после события, каравана, аванпостов и пика', () => {
	const { room, heroes } = battle();
	stock(room, heroes);
	for (const [owner, key, busy] of [
		[room.events, 'cur', { id: 'star' }],
		[room.eventSlots, 'route', { id: 'seals' }],
		[room.eventSlots, 'hunt', { id: 'hunt' }],
		[room, 'caravan', { status: 'guarded' }],
		[room, 'caravan', { status: 'open' }],
		[room, 'outposts', { status: 'active' }],
		[room, 'peak', { id: 'rush' }],
	]) {
		owner[key] = busy;
		room.placeGroundCall(heroes);
		assert.deepEqual(room.items, []);
		owner[key] = null;
	}
	room.placeGroundCall(heroes);
	assert.equal(room.items.length, 1);
});

test('Зов обходит обе наковальни, находку и сундук. Карта босса остаётся доступной после подбора', () => {
	const { room, heroes } = battle();
	stock(room, heroes);
	const [h] = heroes;
	const placed = () => {
		room.placeGroundCall(heroes);
		return room.items.find(it => it.groundCall);
	};
	const anvil = placed();
	h.arsenalState = { smithAnvil: anvil };
	const old = placed();
	h.arsenalState.oldAnvils = [old];
	const stake = placed();
	room.mapFinds.add(stake.x, stake.y);
	const next = placed();
	const chest = room.dropItem('chest', next.x, next.y);
	const call = placed();
	for (const p of [anvil, old, stake, chest]) assert.ok(Math.hypot(p.x-call.x, p.y-call.y) > 64);
	const boss = room.spawnBoss('ram', heroes, 1);
	room.killEnemy(boss, h);
	tickBossHands(room, 1/30);
	const hand = h.bossItems.hand;
	assert.ok(hand);
	h.x = call.x; h.y = call.y;
	room.updateItems(1/30, heroes);
	assert.equal(room.gems.length, 0);
	assert.ok(room.items.includes(chest));
	assert.equal(h.bossItems.hand.id, hand.id);
	room.handle(h.pid, { t: 'boss-pick', id: hand.id, i: hand.index });
	assert.ok(h.bossItems.ids.includes(hand.options[hand.index]));
});

test('Разбитая бочка даёт горсть опыта в Кузне и прежний магнит в классике', t => {
	const { room, heroes } = battle(1);
	const index = BREAK_DROPS.findIndex(([id]) => id === 'magnet');
	const weight = rows => rows.reduce((sum, [, w]) => sum+w, 0);
	t.mock.method(Math, 'random', () => (weight(BREAK_DROPS.slice(0,index))+.5) / weight(BREAK_DROPS));
	room.events.cur = { id: 'star' };
	const prop = { x: 700, y: 0, tx: 1, ty: 0 };
	room.breakProp(prop, heroes[0]);
	assert.equal(room.gems.length, 5);
	assert.equal(room.gems.reduce((n,g) => n+g.xp, 0), 15);
	assert.deepEqual(room.items, []);
	const classic = new Room('CLASSIC', () => {});
	classic.addPlayer(1, 'Герой', 'knight');
	assert.ok(classic.start());
	classic.breakProp(prop, classic.heroes.get(1));
	assert.deepEqual(classic.items.map(it => ITEM_TYPES[it.type]), ['magnet']);
});

test('На заполненном поле зов освобождает место для награды события', () => {
	for (const type of ['chest', 'star']) {
		const { room, heroes } = battle(1);
		stock(room, heroes);
		room.placeGroundCall(heroes);
		assert.ok(room.items[0].groundCall);
		for (let i=0; i<79; i++) room.dropItem('chest', 1000, 0);
		const reward = room.dropItem(type, 900, 0);
		assert.ok(reward && room.items.includes(reward));
		assert.equal(room.items.length, 80);
		assert.ok(room.items.every(it => !it.groundCall));
	}
});

test('Очаг указывает путь до такта подбора. Все видимые кристаллы вспыхивают один раз', () => {
	const { room, heroes: [h, ally] } = battle();
	h.x = 0;
	ally.x = -4000;
	room.dropGem(80, 31, 1);
	room.dropGem(210, -17, 15, true);
	room.dropGem(15000, -7000, 3);
	room.time = 45;
	room.updateGems(1 / 30, [h, ally]);
	room.placeGroundCall([h, ally]);
	const [it] = room.items;
	const clients = [h.pid, ally.pid].map(pid => {
		const game = new Game({});
		game.begin(room.startMsg());
		game.me = pid;
		const notices = [];
		game.onEvent = kind => notices.push(kind);
		return { pid, game, decoder: new SnapshotDecoder(), notices };
	});
	room.send = (pid, msg, json) => {
		if (msg.t !== 's') return;
		const c = clients.find(c => c.pid === pid);
		c.wire = JSON.parse(json);
		c.packet = c.decoder.decode(c.wire);
		c.game.onSnapshot(c.packet);
	};
	const play = (game, tm) => {
		Object.assign(game.view, { a: game.snaps.at(-2), b: game.latest(), tm });
		game.applyEffects();
		return groundCallAt(game.view);
	};
	room.snapshot();
	for (const { game, notices } of clients) {
		assert.equal(play(game, 45).id, it.id);
		assert.equal(notices.filter(k => k === 'groundcall').length, 1);
	}
	h.x = it.x; h.y = it.y;
	room.time = 45.04;
	room.updateItems(.04, [h, ally]);
	room.time = 45.1;
	room.snapshot();
	for (const { wire, packet, game, notices } of clients) {
		assert.ok(wire.gp);
		assert.ok(!wire.fn?.includes('footgem'));
		assert.equal(packet.fx.filter(e => e[0] === 'footgem').length, 1);
		assert.equal(play(game, 45.039).id, it.id);
		assert.equal(game.gemFlashes.length, 0);
		assert.equal(play(game, 45.04), null);
		assert.deepEqual(game.gemFlashes.map(f => [f.x,f.y,f.tier,f.call]), [[80,31,0,true],[210,-17,3,true]]);
		game.onSnapshot(packet);
		play(game, 45.12);
		assert.equal(game.gemFlashes.length, 2);
		assert.equal(notices.filter(k => k === 'groundcall').length, 1);
		play(game, 45.27);
		assert.equal(game.gemFlashes.length, 0);
	}
});

test('Очаг остаётся на радаре и у края экрана вдали от отряда, обе метки исчезают при подборе', t => {
	const { room, heroes: [h] } = battle(1);
	stock(room, [h]);
	room.placeGroundCall([h]);
	const [it] = room.items;
	h.x = it.x + 4500;
	const game = new Game({});
	game.begin(room.startMsg());
	game.me = h.pid;
	const images = [];
	const ctx = new Proxy({}, { get: (_, k) => k === 'drawImage' ? img => images.push(img) : () => {} });
	const previousWindow = globalThis.window;
	globalThis.window = { devicePixelRatio: 1 };
	t.after(() => { if (previousWindow) globalThis.window = previousWindow; else delete globalThis.window; });
	const renderer = Object.assign(Object.create(Renderer.prototype), {
		w: 1280, h: 720, zoom: 1, camX: h.x, camY: h.y, tmp: {},
		overlay: { mm: { style: {}, clientWidth: 120, getContext: () => ctx } },
		arrowBuf: [], allyArrows: [], itemArrows: [], updateArrowBox() {},
		edgeArrow: (target, options) => options, glideArrows() {},
		sprites: { get: id => ({ img: id, cw: 48, ch: 48, ax: 24, ay: 44 }) },
	});
	const markers = () => {
		game.onSnapshot(room.snapshot());
		Object.assign(game.view, { b: game.latest(), tm: room.time });
		images.length = 0;
		renderer.updateMinimap(game, room.time, true);
		return renderer.arrowList(game, room.time).filter(a => a.id === 'groundcall');
	};
	assert.equal(markers()[0].name, 'Зов углей · 4500 ед.');
	assert.deepEqual(images, ['ground_call']);
	h.x = it.x; h.y = it.y;
	room.time += 1;
	room.updateItems(.1, [h]);
	assert.deepEqual(markers(), []);
	assert.deepEqual(images, []);
});

for (const [label, flight, missed] of [
	['штатный туман до 810 с', false, false],
	['туман продлён до 820 с', true, false],
	['туман до 820 с и пропущенный очаг', true, true],
]) test('Последний очаг при закрытии событий пролога · ' + label, t => {
	t.mock.method(Math, 'random', generator(481));
	const { room, heroes: [runner, ally] } = battle();
	const dt = 1 / 30;
	assert.equal(room.finPlan.pre, 815);
	room.handle(ally.pid, { t: 'evolution-ready' });
	ally.momentIndex = 3;
	room.setOffline(ally.pid, true);
	runner.iframes = ally.iframes = 1000;
	room.bossIdx = room.bossAt.length - 1;
	room.nextGroundCall = 830;
	room.eventSlots.index = room.eventSlots.slots.length - 1;
	room.time = 785 - dt;
	let old;
	if (missed) {
		runner.x = 2000;
		room.dropGem(3500, 0, 9);
		room.gems.at(-1).cool = true;
		room.placeGroundCall([runner]);
		old = room.items.find(it => it.groundCall);
		assert.ok(old.x > 1500);
		runner.x = 0;
	}
	const advanceTo = end => {
		while (room.time < end - 1e-8) {
			const time = room.time;
			room.tick(dt);
			assert.ok(room.time > time);
		}
	};
	advanceTo(785);
	assert.equal(room.events.cur.id, 'fog');
	assert.equal(room.events.cur.end, 810);
	advanceTo(803);
	if (flight) {
		room.setOffline(ally.pid, false);
		room.manualRevive(ally, [runner]);
		advanceTo(804);
		assert.equal(ally.flight.until, 813.033);
	}
	advanceTo(814);
	assert.equal(Math.round(room.events.cur?.end ?? 0), flight ? 820 : 0);
	room.dropGem(1500, 0, 9);
	room.gems.at(-1).cool = true;
	advanceTo(815.1);
	assert.equal(room.events.cur, null);
	assert.ok(room.fin && !room.fin.lord);
	const calls = room.items.filter(it => it.groundCall);
	assert.equal(calls.length, 1);
	const [it] = calls;
	assert.notEqual(it.id, old?.id);
	assert.ok(Math.hypot(it.x - room.fin.cx, it.y - room.fin.cy) <= room.fin.r1 - PLAYER_RADIUS);
	const gap = Math.min(...[runner, ally].filter(h => !h.st && !h.offline).map(h => Math.hypot(it.x-h.x, it.y-h.y)));
	assert.ok(gap >= 200 && gap <= 300);
	advanceTo(816);
	assert.deepEqual(room.items.filter(it => it.groundCall), [it]);
});

test('Пролог без запаса снимает дальний очаг и его указатель', () => {
	const { room, heroes: [hero] } = battle(1);
	const game = new Game({});
	game.begin(room.startMsg());
	const frame = () => {
		game.onSnapshot(room.snapshot());
		return groundCallAt({ a: game.snaps.at(-2), b: game.latest(), tm: game.latest().tm });
	};
	hero.x = 2000;
	stock(room, [hero]);
	room.placeGroundCall([hero]);
	const old = frame();
	assert.ok(old.x > 1500);
	hero.x = 3200;
	room.updateGems(1 / 30, [hero]);
	assert.equal(room.gems.length, 0);
	hero.x = 0;
	room.bossIdx = room.bossAt.length - 1;
	room.eventSlots.index = room.eventSlots.slots.length;
	room.time = room.finPlan.pre - 1 / 60;
	room.tick(1 / 30);
	assert.ok(room.fin.r1 < old.x);
	assert.equal(room.items.some(it => it.groundCall), false);
	assert.ok(!frame());
});

for (const daily of [false, true]) test('Обычный магнит притягивает кристаллы · ' + (daily ? 'Испытание дня' : 'классика'), () => {
	const room = new Room('MAGNET', () => {}, { smithy: daily, forgeItems: daily, forgeLevels: daily });
	room.dailySelected = daily;
	room.addPlayer(1, 'Герой', 'knight');
	assert.ok(room.start());
	const game = new Game({});
	game.begin(room.startMsg());
	const toasts = [];
	const handler = readFileSync(new URL('../public/js/main.js', import.meta.url), 'utf8').match(/^game\.onEvent = [\s\S]*?^\};/m)[0];
	runInNewContext(handler, { game, ITEMS, state: { me: 1 }, ui: { toast: text => toasts.push(text) }, sound: { ui() {} } });
	const frame = () => {
		game.onSnapshot(room.snapshot());
		game.view.tm = room.time;
		game.applyEffects();
		assert.ok(!game.latest().groundCall);
	};
	const hero = room.heroes.get(1);
	room.dropGem(1500, 0, 3);
	const magnet = room.dropItem('magnet', 400, 0);
	frame();
	room.time += .1;
	hero.x = magnet.x; hero.y = magnet.y;
	room.updateItems(.1, [hero]);
	frame();
	assert.deepEqual(toasts, ['Зов углей: Все кристаллы летят к вам']);
	assert.equal(hero.xp, 0);
	assert.equal(room.gems[0].pull, hero);
});

test('Возврат в тот же забег восстанавливает указатель без повторного зова и подбора', () => {
	const { room, heroes: [h] } = battle(1);
	const game = new Game({});
	const decoder = new SnapshotDecoder();
	const calls = [];
	game.onEvent = kind => { if (kind === 'groundcall') calls.push(kind); };
	room.send = (_pid, msg, json) => {
		if (msg.t === 'start') {
			game.begin(msg);
			decoder.reset();
		}
		if (msg.t === 's') {
			game.onSnapshot(decoder.decode(JSON.parse(json)));
			game.view.tm = game.latest().tm;
			game.applyEffects();
		}
	};
	game.begin(room.startMsg());
	stock(room, [h]);
	room.placeGroundCall([h]);
	room.snapshot();
	const call = game.latest().groundCall;
	const resume = () => {
		room.resync(h.pid);
		room.time += .1;
		room.snapshot();
	};
	resume();
	assert.deepEqual(game.latest().groundCall, call);
	h.x = call.x; h.y = call.y;
	room.updateItems(.1, [h]);
	room.time += .1;
	room.snapshot();
	const xp = room.xpCool;
	assert.ok(xp > 0);
	resume();
	assert.ok(!game.latest().groundCall);
	assert.deepEqual(game.gemFlashes, []);
	assert.equal(room.xpCool, xp);
	assert.equal(calls.length, 1);
});

test('Пролог дожидается приземления, если весь отряд в воздухе', t => {
	t.mock.method(Math, 'random', generator(481));
	const { room, heroes } = battle();
	stock(room, heroes);
	room.bossIdx = room.bossAt.length - 1;
	room.nextGroundCall = 830;
	room.time = 807;
	for (const h of heroes) {
		room.handle(h.pid, { t: 'evolution-ready' });
		h.momentIndex = 3;
		h.iframes = 100;
	}
	room.tick(1 / 30);
	assert.ok(heroes.every(h => h.flight));
	room.time = room.finPlan.pre - 1 / 60;
	room.tick(1 / 30);
	assert.ok(room.fin && !room.fin.lord);
	assert.ok(room.items.every(it => !it.groundCall));
	room.time = heroes[0].flight.until - 1 / 60;
	room.tick(1 / 30);
	assert.ok(heroes.every(h => !h.flight));
	assert.equal(room.items.filter(it => it.groundCall).length, 1);
});
