import { disableEvents } from './test-support/events.js';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Room, Hub } from './game.js';
import { RunStore } from './runlog.js';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { TICK_HZ, HEROES, WEAPONS, PASSIVES, forgeItemsEnabled } from '../public/shared/content.js';
import { smithyReward, initSmithy, sendSmithy, smithyTick } from './smithy.js';
import { ITEM_DEFS, ITEM_IDS, ITEM_STEPS, itemNeed, itemHint, itemOptions } from '../public/shared/forge-items.js';

const dt = 1 / TICK_HZ;
function party(heroes = ['spearmaiden'], mode = 'lunch') {
	const messages = [];
	const r = new Room('ITEM', (pid, m) => {
		if (m.t !== 's') messages.push({ pid, ...structuredClone(m) });
	}, { smithy: true, forgeItems: true });
	r.setMode(mode);
	heroes.forEach((hero, i) => r.addPlayer(i + 1, hero, hero, null, String(i + 1)));
	assert.equal(r.start(), true);
	r.spawn = () => {};
	disableEvents(r);
	r.nextEliteT = r.nextInvasionT = Infinity;
	r.peaks = [];
	r.bossAt = [];
	const at = time => { r.time = time - dt; r.tick(dt); };
	const last = (pid = 1) => messages.findLast(m => m.pid === pid && m.t === 'smithy');
	return { r, at, messages, last, h: r.heroes.get(1) };
}

test('#670 only ordinary compatible sessions opt in, rollback remains available', () => {
	assert.equal(forgeItemsEnabled(), true);
	assert.equal(forgeItemsEnabled('0'), false);
	for (const smithy of [true, false]) for (const forgeItems of [true, false]) {
		const messages = [];
		const hub = new Hub((_, msg) => messages.push(msg), { smithy, forgeItems });
		hub.addPlayer(1, 'Страж');
		hub.welcome(1);
		hub.handle(1, { t: 'create', mode: 'lunch', hero: 'knight' });
		hub.handle(1, { t: 'start' });
		for (const t of ['welcome', 'lobby', 'start']) assert.equal(!!messages.find(m => m.t === t).forgeItems, smithy && forgeItems);
		assert.equal(!!messages.find(m => m.t === 'smithy')?.items, smithy && forgeItems);
	}
	const r = new Room('ITEM', () => {}, { smithy: true, forgeItems: true });
	r.dailySelected = true;
	assert.equal(r.forgeItems, false);
	r.dailySelected = false;
	r.ruleset = 'living';
	assert.equal(r.forgeItems, false);
});

test('#670 all four families share one deck, eight hands stay actionable even after a pass', () => {
	assert.equal(ITEM_IDS.length, 16);
	assert.equal(ITEM_STEPS.length, 8);
	for (const group of ['form', 'effect', 'stat', 'rule']) assert.equal(ITEM_IDS.filter(k => ITEM_DEFS[k].group === group).length, 4);
	for (const id of ITEM_IDS) {
		const { name, desc, icon } = ITEM_DEFS[id];
		assert.ok(name && desc && (WEAPONS[icon] || PASSIVES[icon]));
		for (const hero in HEROES) assert.equal(typeof itemHint(id, [], hero), 'string');
	}
	assert.ok(itemNeed('clock', ['boots']));
	assert.equal(itemNeed('clock', ['boots', 'echo']), '');
	assert.ok(itemNeed('chain', ['field']));
	assert.equal(itemNeed('chain', ['lock']), '');
	let n = 1234567;
	const rng = () => (n = Math.imul(n, 1664525) + 1013904223 >>> 0) / 4294967296;
	for (let k = 0; k < 500; k++) {
		const items = [], history = [];
		for (let i = 0; i < 8; i++) {
			const { options, index } = itemOptions(items, history, rng);
			assert.equal(new Set(options).size, 3);
			assert.ok(options.every(id => ITEM_IDS.includes(id) && !items.includes(id)));
			if (!i) assert.ok(options.some(id => ITEM_DEFS[id].group === 'form'));
			assert.ok(options[index] && !itemNeed(options[index], items));
			if (i === 7) assert.ok(options.every(id => !itemNeed(id, items)));
			if (rng() < .9) items.push(options[Math.floor(rng() * 3)]);
			history.push(options);
		}
	}
});

for (const [mode, scale] of [['lunch', 1], ['night', 1.5]]) test('#670 ' + mode + ': eight personal picks, no automatic pause or second weapon', () => {
	const { r, at, last, messages } = party(Object.keys(HEROES), mode);
	assert.equal(last().stage, 0);
	assert.deepEqual(last().items, []);
	for (const [i, step] of ITEM_STEPS.entries()) {
		const due = i ? step.by * scale : 5;
		at(due - dt);
		assert.equal(last().choice, null);
		at(due);
		for (const h of r.heroes.values()) {
			const { choice, items, stage } = last(h.pid);
			assert.equal(items.length, i);
			assert.equal(stage, i);
			assert.equal(choice.until, due + 18);
			assert.ok(!choice.options.some(id => items.includes(id)));
			for (const other of r.heroes.values()) if (other !== h) assert.notEqual(choice.id, last(other.pid).choice?.id);
			if (h.pid % 2) r.handle(h.pid, { t: 'smithy', id: choice.id, i: choice.index });
		}
		at(due + 18);
		assert.equal(r.frozen, false);
		for (const h of r.heroes.values()) {
			assert.equal(new Set(last(h.pid).items).size, i + 1);
			assert.deepEqual([...h.weapons.keys()], [HEROES[h.hero].weapon]);
			assert.deepEqual(h.smithy.gear, []);
			assert.equal(last(h.pid).choice, null);
			assert.equal(messages.findLast(m => m.pid === h.pid && m.t === 'smithy' && m.reward)?.reward, h.pid % 2 ? 'pick' : 'auto');
		}
	}
	assert.equal(last().next, null);
	assert.equal(last().nextLevel, null);
	assert.equal(last().speedBonus, true);
	assert.ok(!messages.some(m => m.t === 'lvl' || m.reward === 'gear'));
});

test('#670 the visible recommendation is pending, passes apply once, XP brings the next offer forward', () => {
	const { r, h, at, last } = party();
	at(5);
	const { choice } = last();
	const before = h.mods.dmgMul;
	const send = (i, id = choice.id) => r.handle(h.pid, { t: 'smithy', id, i });
	r.handle(h.pid, { t: 'smithy-open', id: choice.id, v: true });
	assert.equal(r.frozen, true);
	for (const i of [-2, 3, 0.1, null, undefined, '0']) send(i);
	send(1, choice.id + '0');
	sendSmithy(r, h);
	assert.deepEqual(last().choice, choice);
	assert.deepEqual(h.smithy.items, []);
	send(-1);
	send(2);
	assert.equal(r.frozen, false);
	assert.ok(Math.abs(h.mods.dmgMul - before - .12) < 1e-6);
	assert.deepEqual(h.smithy.items, []);
	assert.equal(last().reward, 'skip');
	assert.equal(last().stage, 1);
	const initial = last().next;
	h.level = ITEM_STEPS[1].level;
	smithyReward(r, h, 'level');
	assert.ok(last().next < initial);
	at(ITEM_STEPS[1].from);
	assert.ok(last().choice);
	send(2);
	assert.ok(last().choice);
	send(1, last().choice.id);
	assert.equal(h.smithy.items.length, 1);
	assert.equal(r.budFacts(h, null, 1).smithy, 1);
});

test('#670 time jumps and late entry grant each completed pick and defence exactly once', () => {
	const { r, h } = party();
	r.time = 550;
	smithyTick(r);
	assert.equal(h.smithy.stage, 8);
	assert.equal(h.smithy.items.length, 8);
	assert.equal(h.smithyChoice, null);
	assert.equal(h.maxHp, h.baseHp + 40);
	const hp = h.hp;
	smithyTick(r);
	assert.equal(h.hp, hp);
	initSmithy(r, h);
	r.recalcMods(h);
	assert.equal(h.smithy.items.length, 8);
	assert.equal(h.maxHp, h.baseHp + 40);
	assert.equal(h.smithyChoice, null);
});

test('#670 rejoining preserves the current offer and cannot claim a different player’s hand', () => {
	const { r, at, last, h } = party();
	at(5);
	const hand = last().choice;
	r.handle(1, { t: 'smithy-open', v: true, id: hand.id });
	r.setOffline(1, true);
	r.setOffline(1, false);
	r.resync(1);
	assert.equal(r.frozen, true);
	assert.deepEqual(last().choice, hand);
	assert.equal(r.beginLateJoin(2, 'Игрок', 'witch', null, '2'), null);
	assert.equal(r.frozen, false);
	const other = last(2).choice;
	assert.equal(other.until, hand.until);
	assert.notEqual(hand.id, other.id);
	r.handle(2, { t: 'smithy', id: hand.id, i: -1 });
	assert.equal(last(2).stage, 0);
	r.handle(1, { t: 'smithy', id: hand.id, i: 0 });
	r.setOffline(1, true);
	at(hand.until);
	r.setOffline(1, false);
	r.resync(1);
	assert.deepEqual(h.smithy.items, [hand.options[0]]);
	assert.deepEqual(last(2).items, [other.options[other.index]]);
	assert.equal(last().choice, null);
	assert.equal(last(2).choice, null);
	assert.equal(r.runAchievements(r.heroes.get(2), true), null);
});

test('#670 saved item ids and skips survive a storage restart alongside classic and v92 results', t => {
	const dir = mkdtempSync(join(tmpdir(), 'horde-items-'));
	t.after(() => rmSync(dir, { recursive: true, force: true }));
	const store = new RunStore();
	store.persist(dir);
	const { r, at, last, h } = party();
	const tokens = [];
	for (const [i, step] of ITEM_STEPS.entries()) {
		at(step.by);
		const { id } = last().choice;
		tokens.push(id);
		r.handle(1, { t: 'smithy', id, i: i % 3 ? 0 : -1 });
	}
	r.finish(false);
	const { log, card } = r.overMsg;
	assert.equal(h.smithy.items.length, 5);
	assert.equal(h.smithy.stage, 8);
	assert.equal(log.team[0].smithyRewards.filter(([, type]) => type === 'skip').length, 3);
	assert.equal(log.team[0].smithyRewards.filter(([, type]) => type === 'pick').length, 5);
	assert.ok(!tokens.some(id => JSON.stringify(r.overMsg).includes(id)));
	assert.deepEqual(card.players[0].smithy, h.smithy);
	assert.deepEqual(log.team[0].build.smithy, h.smithy);
	assert.match(log.summary.join(' '), /кузня 8\/8/);
	store.add(log, ['1'], card);
	store.add({ ...log, id: 'TEST01' }, ['1']);
	const old = [];
	for (const smithy of [false, true]) {
		const room = new Room('PAST', () => {}, { smithy });
		room.addPlayer(1, 'Hero', 'witch');
		room.start();
		room.finish(false);
		store.add(room.overMsg.log, ['1']);
		old.push(room.overMsg.log.id);
	}
	const restored = new RunStore();
	restored.persist(dir);
	assert.equal(restored.history('1').mine.length, 4);
	for (const key of [log.id, 'TEST01']) assert.deepEqual(restored.getCard(key).players[0].smithy, h.smithy);
	assert.equal(restored.getCard(old[0]).players[0].smithy, undefined);
	assert.deepEqual(restored.getCard(old[1]).players[0].smithy.pair, []);
	assert.equal(restored.getCard(old[1]).players[0].smithy.items, undefined);
});
