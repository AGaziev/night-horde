import assert from 'node:assert/strict';
import { test } from 'node:test';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { Room } from './game.js';
import { RunStore } from './runlog.js';
import { emptyRecord, recordJson, parseRecord, progressMsg, progressJson, unlockedOf } from './storage.js';
import { START_HEROES, TICK_HZ, EVENT_INDEX, mergeAchStats, unlockedHeroes, unlockProgress } from '../public/shared/content.js';
import { applyRun, budTemplate, budText, ensureBoard, emptyBud, sanitizeBudState } from '../public/shared/budniki.js';

function run(hero, smithy = true, mode = 'lunch') {
	const r = new Room('HIST', () => {}, { smithy });
	r.setMode(mode);
	r.addPlayer(1, 'Игрок', hero);
	assert.ok(r.start());
	const h = r.heroes.get(1);
	const at = t => { r.time = t - 1 / TICK_HZ; r.tick(1 / TICK_HZ); };
	const kill = () => {
		const enemy = r.spawnEnemy('ghoul', [h], 1, [300, 300]);
		r.killEnemy(enemy, h, r.srcOf(h.startWeapon));
		r.compactEnemies();
	};
	return { r, h, at, kill };
}

test('#662 Starter weapons open the ranger without forging a second weapon or losing v91.1 progress', () => {
	for (const hero of START_HEROES) {
		const { r, h, at, kill } = run(hero);
		kill();
		assert.equal(r.runAchievements(h, false).knifeKills, 0);
		at(85);
		for (let n = 0; n < 600; n++) kill();
		const ach = r.runAchievements(h, false);
		assert.equal(ach.knifeKills, 600);
		assert.ok(unlockedHeroes(ach).includes('ranger'));
		assert.match(unlockProgress('ranger', ach, true), /двумя свойствами/);
		assert.match(unlockProgress('ranger', ach, false), /ножами/);
		const facts = r.budFacts(h, null, 1);
		assert.equal(facts.knifeKills, 0);
		assert.equal(facts.smithyKills, 600);
		assert.equal(facts.duos, 0);
		assert.equal(facts.weapons, 1);
	}
	const saved = emptyRecord('1');
	Object.assign(saved, { duos: ['thunderslash'], cos: 'dawn', og: 48 });
	saved.ach = mergeAchStats({ wins: 1, knifeKills: 599 }, {});
	const { r, h, at, kill } = run('knight');
	at(85);
	kill();
	saved.ach = mergeAchStats(saved.ach, r.runAchievements(h, false));
	const restored = parseRecord(recordJson(saved), '1');
	assert.equal(restored.ach.knifeKills, 600);
	assert.ok(unlockedOf(restored).includes('ranger'));
	assert.deepEqual([restored.cos, restored.duos, restored.og], ['dawn', ['thunderslash'], 48]);
	const old = run('knight', false);
	old.kill();
	assert.equal(old.r.runAchievements(old.h, false).knifeKills, 0);
});

for (const mode of ['lunch', 'night']) test('#662 ' + mode + ': old weekday board counts real alternatives, including a borrowed ranger task', () => {
	const day = '2026-12-14', seed = 'u:1';
	const w = emptyBud();
	const board = ensureBoard(w, day, seed);
	board.slots = [
		{ k: 'arsenal', where: 'portal', thr: { lunch: 4, night: 5 }, need: 4 },
		{ k: 'duo', where: 'personal', thr: { lunch: 1, night: 1 }, need: 1 },
		{ k: 'h_knives', hero: 'ranger', where: 'mine', thr: { lunch: 150, night: 250 }, need: 150 },
	].map(slot => ({ ...slot, prog: 0, done: false, src: null }));
	const stored = sanitizeBudState(JSON.parse(JSON.stringify(w)));
	assert.match(budText(stored.bud.slots[0], mode, true), /ковк/iu);
	assert.match(budText(stored.bud.slots[0], mode, false), /оруж/iu);
	assert.match(budText(stored.bud.slots[1], mode, true), /свойств/iu);
	assert.match(budText(stored.bud.slots[2], mode, true), /свойств/iu);
	const { r, h, at, kill } = run('witch', true, mode);
	at(130);
	assert.deepEqual(applyRun(stored, r.budFacts(h, null, 1), day, seed).done, [1]);
	at(mode === 'night' ? 608 : 275);
	for (let n = 0; n < 150; n++) kill();
	const facts = r.budFacts(h, null, 1);
	assert.equal(facts.smithy, mode === 'night' ? 5 : 4);
	assert.deepEqual(applyRun(stored, facts, day, seed).done, [0, 2]);
	assert.equal(stored.cases, 1);
	assert.deepEqual(applyRun(stored, facts, day, seed).done, []);
	const classic = sanitizeBudState(w);
	assert.deepEqual(applyRun(classic, { mode, weapons: 6, duos: 1, hero: 'ranger', knifeKills: 150 }, day, seed).done, [0, 1, 2]);
});

test('#662 old and new results survive a storage restart with and without cached cards', t => {
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'horde-forge-'));
	t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
	const store = new RunStore();
	store.persist(dir);
	const { r, h, at } = run('spearmaiden');
	at(20);
	const { id } = h.smithyChoice;
	r.handle(1, { t: 'smithy', id, i: 1 });
	at(405);
	const active = h.smithyChoice.id;
	r.finish(false);
	const { log, card } = r.overMsg;
	assert.deepEqual(log.team[0].build.smithy, h.smithy);
	assert.deepEqual(card.players[0].smithy, h.smithy);
	assert.equal(log.team[0].smithyRewards.filter(([, kind]) => kind === 'forge').length, 5);
	assert.doesNotMatch(log.summary.join(' '), /Эволюций|Редкость карточек|слоты 6/);
	assert.ok(!JSON.stringify(r.overMsg).includes(active));
	assert.ok(!JSON.stringify(r.overMsg).includes(id));
	const old = run('witch', false);
	old.h.weapons.set('knives', { lvl: 3, t: 0 });
	old.r.runLog.fused(old.r, old.h, 'duo', 'thunderslash');
	old.r.runLog.fused(old.r, old.h, 'evo', 'bladestorm');
	old.r.finish(true);
	const classic = old.r.overMsg.log;
	assert.equal(classic.team[0].build.weapons.length, 2);
	store.add(classic, ['1']);
	store.add(log, ['1'], card);
	store.add({ ...log, id: 'TEST01' }, ['1']);
	const restored = new RunStore();
	restored.persist(dir);
	for (const key of [log.id, 'TEST01']) assert.deepEqual(restored.getCard(key).players[0].smithy, h.smithy);
	const previous = restored.getCard(classic.id).players[0];
	assert.equal(previous.smithy, undefined);
	assert.equal(previous.fused.length, 2);
	assert.equal(restored.history('1').mine.length, 3);
});

test('#662 the cursed chest announces the actual reward in each saved ruleset', () => {
	for (const smithy of [true, false]) {
		const { r, h } = run('knight', smithy);
		r.events.begin(EVENT_INDEX.cursed, [h]);
		r.events.openCursed(r.events.active, h, [h]);
		r.time = r.events.active.end;
		r.events.step([h]);
		if (smithy) assert.ok(h.smithyPower > 0 && !h.offer);
		else assert.ok(h.offer);
		r.finish(false);
		const { log, card } = r.overMsg;
		const expected = smithy ? /оружие.*сильнее/ : /эпическая награда/;
		assert.match(log.summary.join(' '), expected);
		assert.match(card.events[0][2], expected);
	}
});

for (const mode of ['lunch', 'night']) test(`Кузня, ${mode}: пятая карта закрывает будник, ранг оружия остаётся первым до 31-го уровня героя`, () => {
	const r = new Room('CARD', () => {}, { smithy: true, forgeItems: true, forgeLevels: true });
	r.setMode(mode);
	r.addPlayer(1, 'Игрок', 'witch');
	assert.ok(r.start());
	const h = r.heroes.get(1);
	for (let i = 0; i < 5; i++) r.addXp(h, r.xpNeed(h));
	const old = budTemplate('h_weapon'), cards = budTemplate('h_cards') ?? old, slot = { hero: 'witch' };
	const value = () => cards.v(r.budFacts(h, null, 1), slot);
	assert.equal(value(), 0, 'заработанные уровни без выбора карты не считаются');
	r.handle(1, { t: 'smithy', id: h.smithyChoice.id, i: -1 });
	assert.equal(value(), 0, 'замена тройки не даёт карту');
	for (let i = 1; i <= 5; i++) {
		r.handle(1, { t: 'smithy', id: h.smithyChoice.id, i: 0 });
		assert.equal(value(), i, 'карта с довеском даёт один выбор');
	}
	assert.equal(value(), cards.thr[mode]);
	for (let level = 7; level <= 31; level++) {
		r.addXp(h, r.xpNeed(h));
		r.handle(1, { t: 'smithy', id: h.smithyChoice.id, i: 0 });
		assert.equal(r.budFacts(h, null, 1).startLvl, 1);
	}
	r.finish(false);
	const facts = r.overMsg.stats.find(s => s.pid === 1).bf;
	assert.equal(facts.startLvl, 1);
	assert.ok(old.v(facts, slot) < old.thr[mode]);
	assert.deepEqual([facts.lvl, cards.v(facts, slot)], [31, 30]);
	assert.equal(cards.v(facts, { hero: 'knight' }), 0);
});

test('портал отдаёт исправленную утреннюю доску и сохраняет её при перезапуске', () => {
	const day = '2026-12-14', now = Date.parse(day + 'T12:00:00Z');
	const saved = emptyRecord('1');
	const b = ensureBoard(saved, day, 'u:1');
	b.slots = ['awards', 'daily', 'h_weapon'].map((k, i) => {
		const t = budTemplate(k);
		return { k, where: ['portal', 'personal', 'mine'][i], ...(i === 2 ? { hero: 'witch' } : {}),
			thr: t.thr, need: t.thr.lunch, prog: i === 0 ? 2 : 0, done: false, src: null };
	});
	b.swap = 1;
	saved.seals = 2;
	saved.cases = 3;
	const loaded = parseRecord(recordJson(saved), '1');
	const msg = progressMsg({ enabled: true }, loaded, now);
	assert.deepEqual(msg.bud.slots.map(s => s.k), ['awards', 'gain', 'h_cards']);
	assert.deepEqual([msg.bud.swap, msg.bud.slots[0].prog, msg.seals, msg.cases], [1, 2, 2, 3]);
	const stale = JSON.parse(progressJson(msg, 59));
	assert.deepEqual(stale.ach, msg.ach);
	assert.ok(!('og' in stale) && !('bud' in stale), 'до обновления старая вкладка сохраняет свою доску');
	assert.deepEqual(JSON.parse(progressJson(msg, 68)).bud, msg.bud);
	const again = parseRecord(recordJson(loaded), '1');
	assert.deepEqual(progressMsg({ enabled: true }, again, now).bud, msg.bud);
});
