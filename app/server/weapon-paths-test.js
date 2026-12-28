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
	assert(Math.abs(h.maxHp - h.baseHp * 1.33) < 1e-8);
	assert(Math.abs(h.mods.dmgMul - 2.155) < 1e-8);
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

test('Соло стоит на выборе, две награды события не сдвигают уровни, исчерпание даёт рост и лечение', () => {
	const { r, h, pick, tick, level } = start(true, 1);
	level(); assert(r.frozen);
	pick(); assert(!r.frozen);
	tick(2);
	grantOwnCard(r, h);
	assert.equal(h.smithyChoice.level, 0); pick();
	Object.assign(h.smithy.paths, { chainStorm: 3, thunderclap: 2, forkedStorm: 2 });
	assert.equal(h.mods.dmgMul, 1 + .035);
	h.hp = 1;
	grantOwnCard(r, h);
	assert.equal(h.pathDraft.bonusGrowth, 1);
	assert.equal(h.mods.dmgMul, 1 + 2 * .035);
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
	assert.equal(late.maxHp, late.baseHp * (1 + .01 * (late.level - 1)));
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
