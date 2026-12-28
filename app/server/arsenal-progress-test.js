import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BASE_MAGNET, HEROES, TICK_HZ, forgeLevelsEnabled, forgeXpForNext } from '../public/shared/content.js';
import { allowed, gearOf } from '../public/shared/arsenal.js';
import { Hub, Room } from './game.js';
import { smithyReward, smithyTick } from './smithy.js';

const dt = 1 / TICK_HZ;

function party(heroes = ['spearmaiden'], mode = 'lunch') {
	const messages = [];
	const r = new Room('CARD', (pid, msg) => {
		if (msg.t === 'smithy') messages.push({ pid, ...structuredClone(msg) });
	}, { smithy: true, forgeItems: true, forgeLevels: true });
	r.setMode(mode);
	heroes.forEach((hero, i) => r.addPlayer(i + 1, hero, hero, null, String(i + 1)));
	assert.ok(r.start());
	const last = (pid = 1) => messages.findLast(m => m.pid === pid);
	const pick = (i, pid = 1, id = last(pid).choice.id) => r.handle(pid, { t: 'smithy', id, i });
	return { r, h: r.heroes.get(1), messages, last, pick };
}

function power(h) {
	return { ...h.mods, hp: h.hp, maxHp: h.maxHp, weapons: [...h.weapons].map(([id, w]) => [id, w.lvl]) };
}

test('#672 the room and private hand advertise levels together, with independent fallback switches', () => {
	assert.equal(forgeLevelsEnabled(), true);
	assert.equal(forgeLevelsEnabled('0'), false);
	for (const [smithy, forgeItems, forgeLevels] of [[true, true, true], [true, true, false], [true, false, true], [false, true, true]]) {
		const sent = [];
		const hub = new Hub((_, msg) => sent.push(msg), { smithy, forgeItems, forgeLevels });
		hub.addPlayer(1, 'Страж');
		hub.welcome(1);
		hub.handle(1, { t: 'create', mode: 'lunch', hero: 'knight' });
		hub.handle(1, { t: 'start' });
		const levels = smithy && forgeItems && forgeLevels;
		for (const t of ['welcome', 'lobby', 'start']) assert.equal(!!sent.find(m => m.t === t).forgeLevels, levels);
		assert.equal(!!sent.find(m => m.t === 'smithy')?.levels, levels);
	}
	const r = new Room('CARD', () => {}, { smithy: true, forgeItems: true, forgeLevels: true });
	r.dailySelected = true;
	assert.equal(r.forgeLevels, false);
	r.dailySelected = false;
	for (const ruleset of ['living', 'horde']) {
		r.ruleset = ruleset;
		assert.equal(r.forgeLevels, false);
	}
});

// #672. Level and burst rows of the ranger's live.csv in seconds. Loot and timed v92 steps are not XP.
// #693. From the second level on, one level costs what two of these did.
const times = [
	11.4, 21.9, 34.8, 54.3, 70.5, 89.7, 99.5, 124.8, 139.8, 158.3, 187.2, 205.8, 207.7, 220.1, 232.6,
	252.6, 272.1, 285.4, 301.2, 315.3, 345.2, 350.3, 353.2, 371.5, 388.7, 395.6, 407.6, 411.1, 418.1,
	436.6, 453.4, 481.4, 492.8, 504.8, 518.8, 535.2, 551.7, 565.8, 574.2, 586.9, 603.3, 630.1, 633.9,
	654.2, 670.6, 676.7, 684.5, 690.8, 696.2, 698.7, 709.2, 717, 752.1, 766.1, 767.1, 776.9, 790.3, 808.7,
].filter((_, i) => i % 2 === 0);

test('#672 the ranger can defer all 29 decisions, including the last 8, without gaining power', () => {
	const { r, h, last, pick, messages } = party(['ranger'], 'night');
	h.forgeSeed = 718; // the size of a build depends on the draw, forge-pace-test.js checks it over many seeds
	const initial = power(h);
	let first;
	for (const [i, t] of times.entries()) {
		r.time = t;
		smithyTick(r);
		r.addXp(h, r.xpNeed(h));
		first ??= last().choice;
		assert.deepEqual(last().choice, first);
		assert.equal(last().pending, i + 1);
		assert.equal(last().level, i + 2);
		assert.equal(last().burstUntil, 0);
		assert.equal(last().next, null);
		assert.deepEqual(power(h), initial);
	}
	assert.deepEqual(Object.keys(first).sort(), ['id', 'options']);
	assert.equal(messages.filter(m => m.reward === 'level').length, 29);
	assert.equal(messages.filter(m => m.reward === 'level' && m.tm > 627.5).length, 8);
	assert.equal(h.level, 30);
	assert.equal(h.smithy.stage, 0);
	assert.deepEqual(h.arsenal, {});
	const hands = new Set();
	for (let n = 0; n < 29; n++) {
		const { id, options } = last().choice;
		hands.add(id);
		assert.equal(new Set(options).size, 3);
		assert.ok(options.every(key => allowed(h.arsenal, key)));
		pick(n % 3);
		assert.equal(last().reward, 'pick');
		pick(1, 1, id); // a repeat brings the state and takes nothing
		assert.equal(last().reward, null);
		assert.equal(last().pending, 28 - n);
		assert.equal(last().stage, n + 1);
		assert.equal(last().picks.at(-1), options[n % 3]);
		assert.deepEqual(h.arsenal, gearOf(last().items));
	}
	assert.equal(hands.size, 29);
	assert.equal(last().choice, null);
	assert.equal(h.smithy.picks.length, 29);
	assert.equal(h.smithy.items.length, 51, 'every accepted card gave all it promises');
	assert.equal(messages.filter(m => m.reward === 'pick').length, 29);
	r.addXp(h, r.xpNeed(h));
	assert.equal(last().pending, 1);
	assert.ok(!hands.has(last().choice.id));
});

test('#672 time never grants a hand, 106 XP grant three personal hands with one XP left', () => {
	const { r, h, last, pick, messages } = party();
	const initial = power(h);
	r.time = 550;
	smithyTick(r);
	assert.equal(messages.length, 1);
	assert.equal(last().levels, true);
	assert.equal(last().pending, 0);
	assert.equal(last().choice, null);
	assert.deepEqual(power(h), initial);
	r.addXp(h, 106);
	assert.deepEqual([h.level, h.xp, last().pending], [4, 1, 3]);
	assert.equal(r.frozen, false);
	assert.deepEqual(last().choice.options, ['cord', 'spring', 'flag']);
	for (const i of [-2, 3, 0.1, undefined, true, '0', null]) pick(i);
	pick(0, 1, 'other');
	assert.deepEqual(last().items, []);
	pick(1);
	assert.deepEqual(last().choice.options, ['blast', 'ice', 'pin']);
	pick(0);
	assert.deepEqual(last().choice.options, ['teeth', 'special', 'stop']);
	pick(2);
	assert.deepEqual(last().items, ['spring', 'blast', 'blastCord', 'stop', 'spring']);
	assert.deepEqual(h.arsenal, { spring: 2, blast: 1, blastCord: 1, stop: 1 });
	assert.equal(last().choice, null);
	assert.equal(last().pending, 0);
	assert.deepEqual(power(h), initial);
});

test('#672 three rerolls per run keep the level, change the ID and do not claim a reward', () => {
	const { r, h, last, pick } = party();
	r.addXp(h, 106);
	const initial = power(h);
	assert.equal(last().rerolls, 3);
	r.handle(1, { t: 'smithy-open', id: last().choice.id, v: true });
	for (let left = 2; left >= 0; left--) {
		const old = last().choice;
		pick(-1);
		pick(0, 1, old.id);
		pick(-1, 1, old.id);
		assert.notEqual(last().choice.id, old.id);
		assert.ok(last().choice.options.every(id => !old.options.includes(id)));
		assert.equal(last().pending, 3);
		assert.equal(last().rerolls, left);
		assert.deepEqual(last().items, []);
		assert.equal(last().reward, null);
		assert.equal(r.frozen, true);
		assert.deepEqual(power(h), initial);
	}
	const final = last();
	r.setOffline(1, true);
	r.setOffline(1, false);
	r.resync(1);
	assert.ok(last().rev > final.rev); // the same hand in a newer message
	final.rev = last().rev;
	assert.deepEqual(last(), final);
	pick(-1);
	assert.deepEqual(last(), final);
	pick(1);
	assert.equal(r.frozen, false);
	assert.equal(last().pending, 2);
	assert.equal(last().rerolls, 0);
	assert.equal(h.smithyRewards.filter(([, type]) => type === 'reroll').length, 3);
});

test('#672 solo R survives resync, a late ally joins with personal decisions and releases the pause', () => {
	const { r, h, last, pick } = party();
	r.time = 25;
	while (h.level < 12) r.addXp(h, r.xpNeed(h));
	pick(0);
	const hand = last().choice;
	const pause = () => r.handle(1, { t: 'smithy-open', v: true, id: hand.id });
	pause();
	r.tick(dt);
	assert.equal(r.time, 25);
	r.setOffline(1, true);
	r.setOffline(1, false);
	r.resync(1);
	assert.equal(r.frozen, true);
	assert.equal(last().pending, 10);
	assert.deepEqual(last().items, ['cord']);
	assert.deepEqual(last().choice, hand);
	assert.equal(last().reward, null);
	assert.equal(r.beginLateJoin(2, 'Игрок', 'witch', null, '2'), null);
	const ally = r.heroes.get(2);
	assert.equal(ally.level, 11);
	assert.equal(last(2).pending, 10);
	assert.equal(last(2).stage, 0);
	assert.equal(last(2).rerolls, 3);
	assert.notEqual(last(2).choice.id, hand.id);
	assert.deepEqual(last(2).choice.options, ['cord', 'spring', 'flag']);
	assert.equal(r.frozen, false);
	pause();
	r.tick(dt);
	assert.ok(r.time > 25);
	pick(0, 2, hand.id);
	assert.equal(last(2).pending, 10);
	pick(2, 2);
	assert.equal(last(2).pending, 9);
	assert.equal(last().pending, 10);
	assert.deepEqual(last().choice, hand);
});

test('#672 a burst of 58 shared levels reaches all eight heroes, even offline, in order', () => {
	const { r, h, last, pick, messages } = party(Object.keys(HEROES), 'night');
	const ally = r.heroes.get(2);
	r.setOffline(2, true);
	const levels = Array.from({ length: 58 }, (_, i) => i + 2);
	r.collectGem(h, levels.reduce((xp, level) => xp + forgeXpForNext(level - 1, 8), 1));
	const hand = ally.smithyChoice;
	pick(1, 2, hand.id);
	assert.equal(ally.smithy.stage, 0);
	for (const hero of r.heroes.values()) {
		assert.deepEqual([hero.level, hero.xp], [59, 1]);
		assert.deepEqual([...hero.weapons.keys()], [HEROES[hero.hero].weapon]);
		const earned = messages.filter(m => m.pid === hero.pid && m.reward === 'level');
		assert.deepEqual(earned.map(m => m.level), levels);
		assert.ok(earned.every(m => m.pending === m.level - 1 && m.choice.id === hero.smithyChoice.id));
		if (hero !== ally) for (let n = 0; n < 58; n++) pick((n + hero.pid) % 3, hero.pid);
	}
	r.time = 400;
	smithyTick(r);
	r.setOffline(2, false);
	r.resync(2);
	assert.deepEqual(last(2).choice, hand);
	assert.equal(last(2).pending, 58);
	pick(1, 2);
	pick(2, 2, hand.id);
	assert.deepEqual(last(2).items, ['spring']);
	for (const hero of r.heroes.values()) assert.equal(last(hero.pid).pending, hero === ally ? 57 : 0);
	assert.equal(r.frozen, false);
	r.finish(false);
	for (const p of r.overMsg.log.team) {
		assert.deepEqual(p.build.smithy.items, last(p.pid).items);
		assert.equal(p.smithyRewards.filter(([, type]) => type === 'level').length, 58);
		assert.equal(p.smithyRewards.filter(([, type]) => type === 'pick').length, p.build.smithy.stage);
	}
});

test('#672 only chosen boots, magnet and explicit event rewards modify the hero', () => {
	const { r, h, last } = party();
	r.addXp(h, 5);
	const first = last().choice;
	const initial = power(h);
	// Weapon stats live in specs. Recalculating hero modifiers must never apply them again.
	h.arsenal = { boots: 2, reach: 3, edge: 2, hammer: 1, ratchet: 3, width: 1, grip: 1 };
	for (let i = 0; i < 2; i++) {
		r.recalcMods(h);
		assert.deepEqual(power(h), { ...initial, speedMul: 1.16, magnetMul: 1 + 66 / BASE_MAGNET });
	}
	for (const [source, amount] of [['chest', .12], ['altar', .12], ['outposts', .24], ['caravan', .24]]) {
		const before = h.mods.dmgMul;
		smithyReward(r, h, source);
		assert.ok(Math.abs(h.mods.dmgMul - before - amount) < 1e-8);
		assert.equal(last().reward, source);
		assert.equal(last().pending, 1);
		assert.deepEqual(last().choice, first);
	}
});
