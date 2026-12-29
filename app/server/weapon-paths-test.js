import assert from 'node:assert/strict';
import { test } from 'node:test';
import { gearOf } from '../public/shared/arsenal.js';
import { PATH_LEVELS, openSteps, pathCard, pathHand, takeStep, weaponPaths } from '../public/shared/weapon-paths.js';
import { evolutionPairs } from '../public/shared/evolutions.js';
import { Room } from './game.js';
import { grantOwnCard, smithyTick } from './smithy.js';

const flags = { smithy: true, forgeItems: true, forgeLevels: true };
function start(enabled = true, count = 2, mode = 'lunch') {
	const messages = [], r = new Room('PATH', (pid, m) => {
		if (pid === 1 && m.t === 'smithy') messages.push(structuredClone(m));
	}, flags);
	r.setMode(mode);
	r.addPlayer(1, 'Гроза', 'stormcaller');
	if (count === 2) r.addPlayer(2, 'Молот', 'smith');
	if (count === 2) r.handle(2, { t: 'weapon-paths', enabled: true });
	assert(!r.weaponPaths);
	r.handle(1, { t: 'weapon-paths', enabled });
	assert(r.start());
	const h = r.heroes.get(1);
	const pick = (i = 0, hand = h.smithyChoice) => r.handle(h.pid, { t: 'smithy', id: hand.id, i });
	const tick = t => { r.time = t; smithyTick(r); };
	const level = () => r.addXp(h, r.xpNeed(h));
	return { r, h, pick, tick, level, messages };
}

test('Восемь героев, 144 уникальные ступени, подписи и параметры из каталога', () => {
	const keys = new Set();
	for (const [hero, paths] of Object.entries(weaponPaths)) {
		assert.equal(paths.length, 6);
		for (const [move] of evolutionPairs(hero)) {
			const hand = pathHand(hero, { [paths[0].id]: 1 }, { [move]: 1 }, {});
			assert.equal(pathCard(hand[1]).path, move);
		}
		assert.deepEqual(pathHand(hero, {}, {}, {}), paths.slice(0, 3).map(p => p.id + ':1'));
		for (const p of paths) {
			assert.equal(p.steps.length, 3);
			for (let n = 1; n <= 3; n++) {
				const c = pathCard(p.id + ':' + n);
				assert(c.line.length <= 40 && c.detail.length && !keys.has(c.key));
				keys.add(c.key);
			}
		}
	}
	assert.equal(keys.size, 144);
});

test('Каждая ветвь десяти выборов после двух изученных приёмов оставляет минимум две карты', () => {
	const hero = 'stormcaller';
	let leaves = 0;
	function visit(depth, ranks, history) {
		if (depth === 10) { leaves++; return; }
		const learned = { stormcallerPet: depth >= 2, stormcallerArrow: depth >= 5 };
		const hand = pathHand(hero, ranks, learned, history);
		assert(hand.length >= 2 && hand.length <= 3);
		assert.equal(new Set(hand).size, hand.length);
		const open = openSteps(hero, ranks, learned);
		if (open.some(c => c.move) && open.some(c => !c.move)) {
			assert(!pathCard(hand[0]).move);
			assert(pathCard(hand[1]).move);
		}
		const shown = { ...history };
		for (const id of hand) shown[id] = depth + 1;
		for (const id of hand) {
			const next = { ...ranks };
			assert(takeStep(hero, next, learned, id));
			assert(!takeStep(hero, next, learned, id));
			assert(weaponPaths[hero].filter(p => !p.move && next[p.id] === 3).length <= 1);
			visit(depth + 1, next, shown);
		}
	}
	visit(0, {}, {});
	assert(leaves > 10000);
});

for (const mode of ['lunch', 'night']) test('Десять улучшений, тихая сила и четыре эволюции · ' + mode, () => {
	const { r, h, level, tick, pick } = start(true, 2, mode);
	const cd = h.mods.cdMul;
	const levels = [], scale = mode === 'night' ? 1.5 : 1;
	for (let n = 2; n <= 34; n++) {
		tick((n - 1) * 17 * scale);
		if (h.smithyChoice?.kind === 'evolution') {
			pick(h.smithyChoice.options.length - 1);
			tick(r.time + 1);
		}
		level();
		if (h.smithyChoice) {
			assert.equal(h.smithyChoice.kind, 'path');
			levels.push(n);
			assert.equal(h.pathDraft.queue.length, 1);
			pick();
		}
	}
	assert.deepEqual(levels, PATH_LEVELS);
	assert.equal(h.smithy.stage, 10);
	assert.equal(h.smithy.items.length, 4);
	assert(Math.abs(h.maxHp - h.baseHp * 1.088) < 1e-8);
	assert(Math.abs(h.mods.dmgMul - 3.97) < 1e-8);
	assert.equal(h.mods.cdMul, cd);
	r.finish(false);
	assert.deepEqual(r.overMsg.card.players[0].smithy.paths, h.smithy.paths);
	assert.match(r.overMsg.log.summary.join(' '), /Цепная гроза I/);
});

test('Выключенный переключатель сохраняет первые карты, перебросы и характеристики v104', () => {
	const { r, h, level, pick } = start(false);
	const before = structuredClone(h.mods);
	r.handle(1, { t: 'weapon-paths', enabled: true });
	assert(!r.startMsg().weaponPaths);
	level();
	assert.deepEqual(h.smithyChoice.options, ['cord', 'spring', 'flag']);
	assert.equal(h.rerolls, 3);
	assert.equal(h.maxHp, h.baseHp);
	assert.deepEqual(h.mods, before);
	pick(1); level();
	assert.deepEqual(h.smithyChoice.options, ['blast', 'ice', 'pin']);
	assert.deepEqual(h.arsenal, gearOf(['spring']));
});

test('Окно сохраняет ответ при обрыве, принимает выбор лёжа, проверяет ID и лечит один раз', () => {
	const { r, h, level, pick, tick, messages } = start();
	level();
	const hand = h.smithyChoice;
	h.hp = 1;
	pick(); pick(0, hand);
	assert(Math.abs(h.hp - (1 + .1 * h.maxHp)) < 1e-8);
	tick(2); level(); level();
	const second = structuredClone(h.smithyChoice);
	r.setOffline(1, true);
	while (h.level < 10) level();
	assert(h.pathDraft.queue.length <= 2);
	pick(); assert.equal(h.smithy.stage, 1);
	tick(61); r.setOffline(1, false); tick(62); r.resync(1);
	assert.deepEqual(messages.at(-1).choice, second);
	pick(-1); assert.equal(h.smithy.stage, 1);
	assert.equal(h.st, 1); pick(); assert.equal(h.hp, 0);
});

test('Третье окно отдаёт старшую левую, приоритет у эволюции и предмета, затем пауза в секунду', () => {
	const { r, h, tick, level, pick } = start();
	while (h.level < 7) level();
	assert.deepEqual(h.smithy.picks, ['chainStorm:1']);
	assert.equal(h.pathDraft.queue.length, 2);
	h.bossItems = { queue: [{}] };
	tick(60);
	assert.equal(h.smithyChoice.kind, 'evolution');
	pick();
	h.bossItems.queue.pop(); h.bossItems.hand = {};
	tick(62); assert.equal(h.smithyChoice, null);
	h.bossItems.hand = null;
	tick(63); tick(63.99); assert.equal(h.smithyChoice, null);
	tick(64); assert(pathCard(h.smithyChoice.options[1]).move);
	assert(!r.frozen);
});

test('Соло продолжает бой на выборе ступени, две награды события не сдвигают уровни, исчерпание даёт рост и лечение', () => {
	const { r, h, pick, tick, level } = start(true, 1);
	level();
	assert.equal(r.frozen, false);
	const offer = h.smithyChoice.id;
	const openedAt = r.time;
	r.step(1 / 30);
	assert(r.time > openedAt);
	assert.equal(h.smithyChoice.id, offer);
	r.setPaused(true);
	const pausedAt = r.time;
	r.step(1 / 30);
	assert.equal(r.time, pausedAt);
	r.setPaused(false);
	pick(); assert(!r.frozen);
	tick(2);
	grantOwnCard(r, h);
	assert.equal(h.smithyChoice.level, 0); pick();
	Object.assign(h.smithy.paths, { chainStorm: 3, thunderclap: 2, forkedStorm: 2 });
	assert.equal(h.mods.dmgMul, 1 + .09);
	h.hp = 1;
	grantOwnCard(r, h);
	assert.equal(h.pathDraft.bonusGrowth, 1);
	assert.equal(h.mods.dmgMul, 1 + 2 * .09);
	assert(h.hp > h.maxHp * .1);
	grantOwnCard(r, h);
	assert.equal(h.pathDraft.bonusGrowth, 1);
	assert.equal(h.level, 2);
});

test('Опоздавшему приходят догоняющий уровень и не больше трёх ручных решений', () => {
	const { h, r, tick } = start();
	for (const ally of r.heroes.values()) ally.level = 32;
	tick(310);
	assert.equal(r.beginLateJoin(3, 'Звонарь', 'herald'), null);
	const late = r.heroes.get(3), missed = PATH_LEVELS.filter(n => n <= late.level).length;
	assert(late.smithy.paths && h.smithy.paths);
	assert.equal(late.pathDraft.queue.length, 3);
	assert.equal(late.smithy.stage, missed - 3);
	const steps = late.level - 1;
	assert.equal(late.maxHp, late.baseHp + late.baseHp * .16 * steps / (steps + 12));
});

test('Все десять уровней до первой эволюции оставляют два окна, долг автовыбора погашается после эволюции', () => {
	const { h, level, tick, pick } = start();
	while (h.level < 33) {
		level();
		assert(h.pathDraft.queue.length <= 2);
	}
	assert.equal(h.smithy.stage + h.pathDraft.queue.length + h.pathDraft.owed.length, 10);
	tick(60); pick(); tick(61);
	assert.equal(h.pathDraft.owed.length, 0);
	assert.equal(h.smithy.stage + h.pathDraft.queue.length, 10);
});

for (const count of [1, 2]) test('Один такт для полёта, предмета и пути · героев ' + count, () => {
	const { r, h, level, messages } = start(true, count);
	const dt = 1 / 30;
	r.handle(h.pid, { t: 'evolution-ready' });
	r.time = 60;
	if (count === 1) {
		r.handle(h.pid, { t: 'pause', v: true });
		r.step(dt);
		assert.equal(r.time, 60);
		assert.equal(h.flight, undefined);
		assert.equal(h.smithyChoice, null);
		r.handle(h.pid, { t: 'pause', v: false });
	}
	level();
	const old = h.smithyChoice.id;
	const boss = r.spawnBoss('ram', [...r.heroes.values()], 0);
	r.killEnemy(boss, h);
	r.step(dt);
	assert.ok(h.flight);
	assert.equal(h.smithyChoice, null);
	assert.ok(!h.bossItems.hand);
	assert.equal(r.frozen, false);
	const flight = { t: 'evolution-pick', id: h.flight.id, i: 0 };
	r.handle(h.pid, { t: 'smithy', id: old, i: 0 });
	assert.equal(messages.at(-1).flight.id, flight.id);
	r.handle(h.pid, flight);
	r.handle(h.pid, flight);
	assert.equal(h.smithy.items.length, 1);
	for (let i = 0; i < 33; i++) {
		r.step(dt);
		assert.equal(h.smithyChoice, null);
	}
	const hand = h.bossItems.hand;
	assert.ok(hand);
	if (count === 1) {
		r.handle(h.pid, { t: 'pause', v: true });
		const before = [r.time, hand.left];
		r.step(dt);
		assert.deepEqual([r.time, hand.left], before);
		r.handle(h.pid, { t: 'pause', v: false });
	}
	const item = { t: 'boss-pick', id: hand.id, i: 0 };
	r.handle(h.pid, item);
	r.handle(h.pid, item);
	assert.deepEqual(h.bossItems.ids, [hand.options[0]]);
	for (let i = 0; i < 30; i++) { r.step(dt); assert.equal(h.smithyChoice, null); }
	r.step(dt);
	const path = h.smithyChoice;
	assert.equal(path.kind, 'path');
	assert.equal(path.level, 2);
	assert.notEqual(path.id, old);
	r.handle(h.pid, { t: 'smithy', id: old, i: 0 });
	assert.equal(messages.at(-1).choice.id, path.id);
	const answer = { t: 'smithy', id: path.id, i: 0 };
	r.handle(h.pid, answer);
	const rev = messages.at(-1).rev;
	r.handle(h.pid, answer);
	assert.ok(messages.at(-1).rev > rev);
	assert.equal(messages.at(-1).choice, null);
	assert.equal(h.smithy.stage, 1);
	assert.equal(h.pathDraft.queue.length, 0);
	assert.equal(r.frozen, false);
});

test('Смешанный отряд получает награду маршрута по своей Кузне', () => {
	const r = new Room('PATH', () => {}, flags);
	r.addPlayer(1, 'Кузнец', 'smith');
	r.addPlayer(2, 'Рыцарь', 'knight');
	r.handle(1, { t: 'weapon-paths', enabled: true });
	assert.ok(r.start());
	const [smith, knight] = r.heroes.values();
	r.eventSlots.start('wisp', [smith, knight]);
	r.eventSlots.finishRoute(true);
	assert.equal(smith.smithyChoice.level, 0);
	assert.equal(knight.xp, .4 * r.xpNeed(knight));
	r.addXp(knight, r.xpNeed(knight));
	assert.deepEqual(knight.smithyChoice.options, ['cord', 'spring', 'flag']);
	assert.equal(knight.rerolls, 3);
	assert.equal(knight.pathDraft, undefined);
	const before = [smith.xp, knight.xp];
	r.eventSlots.start('seals', [smith, knight]);
	r.eventSlots.finishRoute(true);
	assert.equal(smith.xp, before[0] + .4 * r.xpNeed(smith));
	assert.equal(knight.xp, before[1] + .4 * r.xpNeed(knight));
	assert.equal(smith.rerolls, 0);
	assert.equal(knight.rerolls, 4);
});

test('Вкладка 72 возвращается в обычную Кузню с предметами, пробная комната требует 73', async () => {
	const { clientProto } = await import('./snapshot-codec.js');
	for (const enabled of [false, true]) {
		const { r } = start(enabled);
		try {
			for (const version of [70, 71, 72]) {
				clientProto.set(1, version);
				assert.equal(r.canResumeEvents(1, version), version === 72 && !enabled);
			}
		} finally { clientProto.delete(1); }
	}
});

test('При медленном наборе опыта герой получает десять ступеней к 28-му уровню с интервалом в 2–3 уровня', () => {
	const { h, r, level, tick, pick } = start();
	const earned = [];
	for (let n = 2; n <= 28; n++) {
		tick((n - 1) * 19);
		if (h.smithyChoice?.kind === 'evolution') { pick(); tick(r.time + 1); }
		level();
		if (h.smithyChoice) {
			assert.equal(h.smithyChoice.kind, 'path');
			earned.push(n);
			pick();
		}
	}
	assert.equal(earned.length, 10);
	assert.ok(earned.slice(1).every((n, i) => n - earned[i] >= 2 && n - earned[i] <= 3));
	assert.ok(r.time < 540);
});

test('Смена условий на отсчёте, уход прежнего хоста и вход старой вкладки', async () => {
	const { Hub } = await import('./game.js');
	const { PROTO, clientProto } = await import('./snapshot-codec.js');
	const messages = [];
	const hub = new Hub((pid, msg) => { if (msg.t === 'lobby') messages.push({ pid, msg }); }, flags);
	for (const pid of [1, 2, 3]) hub.addPlayer(pid, String(pid));
	hub.handle(1, { t: 'create', hero: 'smith' });
	const room = hub.players.get(1).room, code = room.code;
	hub.handle(2, { t: 'join', code, hero: 'herald' });
	hub.handle(1, { t: 'weapon-paths', enabled: true });
	hub.handle(2, { t: 'ready', v: true });
	try {
		assert.ok(hub.scheduleStart(room, 1, 10000));
		clientProto.set(3, PROTO - 1);
		hub.handle(3, { t: 'join', code, hero: 'knight' });
		const last = pid => messages.findLast(m => m.pid === pid).msg;
		for (const pid of [1, 2, 3]) {
			assert.equal(last(pid).startsAt, null);
			assert.equal(last(pid).weaponPaths, undefined);
			assert.ok(last(pid).players.every(p => !p.ready));
		}
		hub.tick(0, 10000);
		assert.equal(room.state, 'lobby');
		hub.handle(1, { t: 'leave' });
		assert.equal(last(2).host, 2);
		hub.handle(3, { t: 'ready', v: true });
		assert.ok(hub.scheduleStart(room, 2, 20000));
		clientProto.set(3, PROTO);
		hub.welcome(3, true);
		for (const pid of [2, 3]) {
			assert.ok(last(pid).weaponPaths);
			assert.equal(last(pid).startsAt, null);
			assert.ok(last(pid).players.every(p => !p.ready));
		}
		hub.tick(0, 20000);
		assert.equal(room.state, 'lobby');
		clientProto.set(3, PROTO - 1);
		hub.welcome(3, true);
		hub.handle(3, { t: 'leave' });
		assert.ok(last(2).weaponPaths);
		hub.handle(2, { t: 'weapon-paths', enabled: false });
		assert.equal(last(2).weaponPaths, undefined);
	} finally { clientProto.delete(3); }
});

for (const enabled of [false, true]) test('Старая вкладка пропала перед запланированным стартом, ' + (enabled ? 'хост оставил пути' : 'хост отключил пути'), async () => {
	const { Hub } = await import('./game.js');
	const { PROTO, clientProto } = await import('./snapshot-codec.js');
	const events = [], gone = new Set();
	const hub = new Hub((pid, msg) => { if (pid === 1 && ['lobby', 'start'].includes(msg.t)) events.push(msg); }, flags);
	hub.isConnected = pid => !gone.has(pid);
	for (const pid of [1, 2, 3]) hub.addPlayer(pid, String(pid));
	hub.handle(1, { t: 'create', hero: 'smith' });
	const room = hub.players.get(1).room;
	hub.handle(1, { t: 'weapon-paths', enabled: true });
	try {
		clientProto.set(3, PROTO - 1);
		hub.handle(2, { t: 'join', code: room.code, hero: 'herald' });
		hub.handle(3, { t: 'join', code: room.code, hero: 'knight' });
		for (const pid of [2, 3]) hub.handle(pid, { t: 'ready', v: true });
		assert.equal(events.at(-1).weaponPaths, undefined);
		assert.ok(hub.scheduleStart(room, 1, 10000));
		gone.add(3);
		events.length = 0;
		hub.tick(0, 10000);
		assert.equal(room.size, 2);
		assert.equal(room.state, 'lobby');
		assert.ok(events.every(m => m.t === 'lobby'));
		assert.ok(events.at(-1).weaponPaths);
		assert.equal(events.at(-1).startsAt, null);
		assert.ok(events.at(-1).players.every(p => !p.ready));
		hub.tick(0, 10001);
		assert.equal(room.state, 'lobby');
		if (!enabled) hub.handle(1, { t: 'weapon-paths', enabled: false });
		hub.handle(2, { t: 'ready', v: true });
		assert.ok(hub.scheduleStart(room, 1, 20000));
		hub.tick(0, 20000);
		assert.equal(room.state, 'play');
		assert.equal(events.findLast(m => m.t === 'start').weaponPaths, enabled || undefined);
	} finally { clientProto.delete(3); }
});

test('Пропавшая вкладка той же версии не отменяет запланированный старт', async () => {
	const { Hub } = await import('./game.js');
	const gone = new Set();
	const hub = new Hub(() => {}, flags);
	hub.isConnected = pid => !gone.has(pid);
	for (const pid of [1, 2]) hub.addPlayer(pid, String(pid));
	hub.handle(1, { t: 'create', hero: 'smith' });
	const room = hub.players.get(1).room;
	hub.handle(1, { t: 'weapon-paths', enabled: true });
	hub.handle(2, { t: 'join', code: room.code, hero: 'herald' });
	hub.handle(2, { t: 'ready', v: true });
	assert.ok(hub.scheduleStart(room, 1, 10000));
	gone.add(2);
	hub.tick(0, 10000);
	assert.equal(room.size, 1);
	assert.equal(room.state, 'play');
});
