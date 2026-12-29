import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ALTAR_DEALS, EVENT_INDEX } from '../public/shared/content.js';
import { Hub, Room } from './game.js';
import { claimCaravan } from './caravans.js';
import { guardKilled, openOutpostChest } from './outposts.js';

const current = { smithy: true, forgeItems: true, forgeLevels: true };

function party(rules = current) {
	const room = new Room('LATE', () => {}, rules);
	room.setMode('night');
	room.addPlayer(1, '1', 'knight', null, '1');
	assert.equal(room.start(), true);
	return room;
}

function join(room, pid) {
	assert.equal(room.beginLateJoin(pid, String(pid), 'witch', null, String(pid)), null);
	return room.heroes.get(pid);
}

function chest(room) {
	const h = room.heroes.get(1);
	room.dropItem('chest', h.x, h.y);
	room.updateItems(0, [h]);
}

test('Пять открытых сундуков дают вошедшему на четвёртой минуте тот же множитель ×1,60', () => {
	const room = party(), first = room.heroes.get(1);
	for (let i = 0; i < 5; i++) chest(room);
	room.time = 240;
	assert.equal(first.mods.dmgMul, 1.6);
	assert.equal(join(room, 2).mods.dmgMul, first.mods.dmgMul);
});

for (const rules of [current, { smithy: true, forgeItems: true }, { smithy: true }]) {
	test('Награды на первой, четвёртой и восьмой минутах в Кузнице ' + JSON.stringify(rules), () => {
		const room = party(rules), first = room.heroes.get(1);
		room.time = 60;
		room.dropItem('chest', first.x, first.y);
		const early = join(room, 2);
		assert.equal(early.smithyPower, 0);
		room.updateItems(0, [first]);

		room.time = 240;
		const boss = room.spawnBoss(room.bossPlan[0], [first, early], 0);
		room.killEnemy(boss, first, room.srcOf(first.startWeapon));
		room.events.deal(first, ALTAR_DEALS[0]);
		room.caravan = { status: 'open', expires: 495 };
		const middle = join(room, 3);
		assert.equal(middle.smithyPower, rules.forgeLevels ? .12 : .24);
		if (rules.forgeLevels) assert.equal(middle.bossItems.queue.length, 1);
		assert.equal(middle.smithyPower, early.smithyPower);
		assert.equal(first.smithyPower, rules.forgeLevels ? .24 : .36);
		assert.equal(claimCaravan(room), true);
		assert.equal(claimCaravan(room), false);

		room.time = 480;
		// Последний охранник в подготовленной сцене: в обычной Ночи сеть появляется уже на границе входа.
		const post = { total: 1, killed: 0 };
		room.outposts = { status: 'active', target: 1, posts: [post] };
		assert.ok(!middle.victoryBanner);
		guardKilled(room, { outpost: post });
		assert.equal(openOutpostChest(room, post), true);
		const late = join(room, 4);
		assert.equal(late.smithyPower, rules.forgeLevels ? .6 : .72);
		assert.equal(late.smithyPower, middle.smithyPower);
		assert.equal(late.victoryBanner, true);
		assert.equal(late.mods.areaMul, middle.mods.areaMul);
		assert.equal(late.mods.dmgMul, middle.mods.dmgMul);
		assert.equal(late.xp, 0);
		assert.deepEqual(late.smithyRewards, []);
	});
}

test('Проклятый сундук достаётся участнику волны, вошедшие во время и после неё его пропускают', () => {
	const room = party(), first = room.heroes.get(1);
	room.events.begin(EVENT_INDEX.cursed, [first]);
	room.events.openCursed(room.events.active, first, [first]);
	const during = join(room, 2);
	room.time = room.events.active.end;
	room.events.step([first, during]);
	assert.equal(first.smithyPower, .12);
	assert.equal(during.smithyPower, 0);
	assert.equal(join(room, 3).smithyPower, 0);
});

test('Пропущенный караван и закрытые аванпосты ничего не дают вошедшему', () => {
	const room = party();
	room.time = 540;
	room.caravan = { status: 'expired' };
	room.outposts = { status: 'closed', posts: [] };
	const late = join(room, 2);
	assert.equal(late.smithyPower, 0);
	assert.equal(late.victoryBanner, false);
});

test('После закрытия входа отключённый герой возвращается под Знамя отряда', () => {
	const room = party(), ally = join(room, 2);
	room.setOffline(2, true);
	room.time = 660;
	const post = { total: 1, killed: 0 };
	room.outposts = { status: 'active', target: 1, posts: [post] };
	guardKilled(room, { outpost: post });
	assert.ok(room.lateJoinError(3, '3'));
	room.setOffline(2, false);
	room.resync(2);
	assert.equal(ally.mods.dmgMul, 1.24 * 1.25);
	assert.equal(ally.mods.areaMul, 1.15);
});

test('Обрыв сохраняет героя и добычу, добровольный выход закрывает возврат в забег', () => {
	const room = party(), first = room.heroes.get(1);
	chest(room);
	const ally = join(room, 2);
	room.events.deal(ally, ALTAR_DEALS[0]);
	room.setOffline(2, true);
	chest(room);
	room.setOffline(2, false);
	for (let i = 0; i < 2; i++) room.resync(2);
	assert.equal(room.heroes.get(2), ally);
	assert.equal(ally.smithyPower, .36);
	assert.equal(first.smithyPower, .24);
	assert.deepEqual(ally.smithyRewards.map(([, kind]) => kind), ['altar', 'chest']);
	room.removePlayer(2);
	for (const pid of [2, 3]) assert.match(room.beginLateJoin(pid, String(pid), 'witch', null, '2'), /вернуться нельзя/);
	assert.equal(join(room, 4).smithyPower, .24);
	room.finish(false);
	room.handle(1, { t: 'again' });
	assert.equal(room.start(), true);
	assert.equal(join(room, 2).smithyPower, 0);
});

test('Повторный вход по коду сохраняет сборку, а восемь мест делят один счёт сундуков', () => {
	const hub = new Hub(() => {}, current);
	hub.addPlayer(1, '1', '1');
	hub.handle(1, { t: 'create', mode: 'night', hero: 'knight' });
	hub.handle(1, { t: 'start' });
	const room = hub.players.get(1).room, first = room.heroes.get(1);
	while (first.level < 12) room.addXp(first, room.xpNeed(first));
	room.time = 360;
	for (let pid = 2; pid <= 8; pid++) {
		chest(room);
		hub.addPlayer(pid, String(pid), String(pid));
		const request = { t: 'join', code: room.code, hero: 'witch' };
		const average = [...room.heroes.values()].reduce((sum, h) => sum + h.level, 0) / room.heroes.size;
		hub.handle(pid, request);
		const ally = room.heroes.get(pid), hand = ally.smithyChoice;
		assert.equal(ally.level, Math.floor(average) - 1);
		hub.handle(pid, request);
		assert.equal(room.heroes.get(pid), ally);
		assert.equal(ally.smithyChoice, hand);
		assert.deepEqual(ally.smithyRewards, []);
		assert.equal(ally.mods.dmgMul, first.mods.dmgMul);
	}
});
