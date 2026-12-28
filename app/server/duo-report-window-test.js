// #289: only compare the two DPS values if the whole measurement saw the same fight.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Hub, Room } from './game.js';
import { DUOS } from '../public/shared/content.js';
import { HORDE_BOSS_AT } from '../public/shared/horde-content.js';

const id = 'thunderslash';
function scene(mode = 'night', count = 1) {
	const sent = [];
	const send = (pid, msg) => { if (msg.t === 'duorep') sent.push([pid, msg]); };
	let r;
	if (mode === 'horde') {
		const hub = new Hub(send);
		hub.addPlayer(1, 'Director', 'director');
		hub.addPlayer(2, 'Hero', 'hero');
		hub.handle(1, { t: 'create', hero: 'ranger', ruleset: 'horde' });
		r = hub.players.get(1).room;
		hub.handle(2, { t: 'join', code: r.code, hero: 'knight' });
		hub.handle(1, { t: 'start' });
	} else {
		r = new Room('WINDOW', send);
		r.setMode(mode);
		for (let i = 1; i <= count; i++) r.addPlayer(i, 'P' + i, 'knight');
		r.start();
	}
	const heroes = [...r.heroes.values()];
	for (const h of heroes) h.weapons = new Map(['whip', 'lightning', 'bolt', 'orbit'].map(k => [k, { lvl: 3, t: 0 }]));
	const lord = () => r.finaleLord(heroes, r.bossAt.length - 1);
	// Advance just the observer, with an exactly representable gap at the cancellation threshold.
	function until(t) {
		while (r.time < t) {
			r.time = Math.min(t, r.time + 0.5);
			for (const h of heroes) r.sampleDamage(h);
		}
	}
	return { r, heroes, sent, lord, until };
}

function fuse(r, h, key = id, expected = 100) {
	const [a, b] = DUOS[key].parts;
	const card = r.duoCard(h, { id: key, a, b });
	assert.equal(card.now, expected ?? undefined, 'the card keeps the original measured DPS');
	assert.ok(r.fuseDuo(h, card));
	return card;
}

function check(s, before, after = 80, h = s.heroes[0], key = id) {
	const msg = { t: 'duorep', id: key, after };
	if (before !== null) msg.before = before;
	assert.deepEqual(s.sent.filter(([pid]) => pid === h.pid), [[h.pid, msg]]);
	assert.deepEqual(s.r.runLog.p.get(h.pid).duoGain, [[s.r.time, key, before, after]]);
}

for (const mode of ['lunch', 'night']) test(mode + ': absorption before or after the last sample on the same tick', () => {
	for (const first of [true, false]) {
		const s = scene(mode), { r, heroes: [h], lord, until } = s;
		r.sampleDamage(h);
		r.time = 6;
		h.dmgBy.whip = 600;
		fuse(r, h);
		h.dmgBy[id] = 1600;
		until(25.5);
		assert.equal(s.sent.length, 0);
		r.time = 26;
		if (first) lord();
		r.sampleDamage(h);
		if (!first) lord();
		check(s, first ? null : 100);
		until(28);
		assert.equal(s.sent.length, 1);
		assert.equal(r.runLog.p.get(h.pid).duoGain.length, 1);
	}
});

for (const [from, to] of [[1, 2], [2, 3], [1, 3]]) test('Lord phase ' + from + ' → ' + to, () => {
	for (const early of [true, false]) {
		const s = scene(), { r, heroes: [h], lord, until } = s;
		const boss = lord();
		if (from === 2) r.lordPhase(boss, 2);
		r.sampleDamage(h);
		r.time = 6;
		h.dmgBy.whip = 600;
		if (early) r.lordPhase(boss, to);
		fuse(r, h);
		h.dmgBy[id] = 1000;
		until(16);
		if (!early) r.lordPhase(boss, to);
		h.dmgBy[id] += 1400;
		until(26);
		check(s, null, 120);
	}
});

test('same tick: only the hero sampled before absorption loses the comparison', () => {
	const s = scene('night', 2), { r, heroes: [a, b], lord, until } = s;
	r.sampleDamage(a);
	lord();
	r.sampleDamage(b);
	r.time = 6;
	for (const h of [a, b]) {
		h.dmgBy.whip = 600;
		fuse(r, h);
		h.dmgBy[id] = 1600;
	}
	until(26);
	assert.equal(s.sent.length, 2);
	check(s, null, 80, a);
	check(s, 100, 80, b);
});

test('old transition rolls out; heart, Midnight and dawn in phase 3 keep the comparison', () => {
	const s = scene(), { r, heroes: [h], lord, until } = s;
	r.sampleDamage(h);
	const boss = lord();
	r.lordPhase(boss, 3);
	until(22);
	assert.equal(h.dmgWin[0].t, 2);
	h.dmgBy.whip = 2000;
	fuse(r, h);
	r.lordOpen(boss, 'heart');
	r.lordMidnight(boss, r.time + 2);
	r.peak = { id: 'dawn' };
	r.updateFinale(0, [h]);
	assert.ok(r.fin.last);
	h.dmgBy[id] = 1600;
	until(42);
	check(s, 100);
});

test('Horde boss and ambient waves are not a PvE finale', () => {
	const s = scene('horde'), { r, heroes: [h], until } = s;
	r.time = HORDE_BOSS_AT - 16;
	r.sampleDamage(h);
	r.time += 6;
	h.dmgBy.whip = 600;
	fuse(r, h);
	until(HORDE_BOSS_AT);
	r.spawnAcc = 2;
	r.horde.tick(0, [h]);
	assert.ok(r.enemies.some(e => e.hordeBoss));
	assert.ok(r.enemies.some(e => e.hordeSource === 'ambient'));
	h.dmgBy[id] = 1600;
	until(HORDE_BOSS_AT + 10);
	check(s, 100);
});

test('no, short and zero baseline; prelude alone still allows a six-second baseline', () => {
	for (const span of [null, 5.999, 6, 8]) {
		const s = scene(), { r, heroes: [h], until } = s;
		if (span !== null) { r.time = 8 - span; r.sampleDamage(h); }
		r.time = 8;
		h.dmgBy.whip = span === 8 ? 0 : 600;
		const before = span === null || span < 6 ? null : span === 6 ? 100 : 0;
		fuse(r, h, id, before);
		r.startFinale([h]);
		h.dmgBy[id] = 1600;
		until(28);
		check(s, before);
	}
});

test('a gap over half a second cancels even a mixed report, frozen game time does not', () => {
	for (const gap of [0.5, 0.501]) {
		const s = scene(), { r, heroes: [h], lord, until } = s;
		r.sampleDamage(h);
		r.time = 6;
		h.dmgBy.whip = 600;
		fuse(r, h);
		lord();
		h.dmgBy[id] = 1600;
		until(25.5);
		r.setPaused(true);
		for (let i = 0; i < 30; i++) r.tick(1 / 30);
		assert.equal(r.time, 25.5);
		r.setPaused(false);
		r.time += gap;
		r.sampleDamage(h);
		if (gap === 0.5) check(s, null);
		else {
			until(48);
			assert.deepEqual(s.sent, []);
			assert.equal(r.runLog.p.get(h.pid).duoGain?.length ?? 0, 0);
		}
	}
});

test('only a successful subsequent fusion replaces the pending report and its baseline', () => {
	const s = scene(), { r, heroes: [h], lord, until } = s;
	r.sampleDamage(h);
	r.time = 6;
	h.dmgBy.whip = 600;
	fuse(r, h);
	lord();
	until(14);
	h.dmgBy.bolt = 750;
	const card = fuse(r, h, 'orrery');
	until(26);
	assert.deepEqual(s.sent, []);
	assert.equal(r.fuseDuo(h, card), false);
	h.dmgBy.orrery = 1600;
	until(34);
	check(s, 100, 80, h, 'orrery');
});

function afterRevive(fight, down) {
	const s = scene('night', 2), { r, heroes: [h, ally] } = s;
	for (let t = 0; t <= fight; t += 2) {
		r.time = t;
		h.dmgBy.whip = 100 * t;
		r.sampleDamage(h);
	}
	r.downHero(h, 'brute');
	r.time += down;
	r.manualRevive(h, [ally]);
	return s;
}

test('после 120 с падения слияние даёт только новый DPS', () => {
	const { r, heroes: [h], until, sent } = afterRevive(24, 120);
	const parts = { id, a: 'whip', b: 'lightning' };
	const atRevive = r.duoCard(h, parts);
	until(144.5);
	const card = r.currentDuoCard(h, atRevive);
	assert.ok(r.fuseDuo(h, card));
	h.dmgBy[id] = 4000;
	until(164.5);
	assert.deepEqual({
		atRevive: atRevive.now, now: card.now, sent, log: r.runLog.p.get(h.pid).duoGain,
	}, {
		atRevive: undefined, now: undefined,
		sent: [[h.pid, { t: 'duorep', id, after: 200 }]], log: [[164.5, id, null, 200]],
	});
});

test('после долгого падения для сравнения нужны шесть свежих секунд', () => {
	const s = afterRevive(24, 120), { r, heroes: [h], until } = s;
	s.lord(); // Старая фаза боя тоже должна выйти из окна.
	r.sampleDamage(h);
	const parts = { id, a: 'whip', b: 'lightning' };
	until(149.5);
	h.dmgBy.whip += 825;
	assert.equal(r.duoCard(h, parts).now, undefined);
	until(150);
	h.dmgBy.whip += 75;
	fuse(r, h, id, 150);
	h.dmgBy[id] = 4000;
	until(170);
	check(s, 150, 200);
});

test('после обычного подъёма недавний бой остаётся в сравнении', () => {
	const s = afterRevive(10, 3), { r, heroes: [h], until } = s;
	fuse(r, h, id, 77); // 1000 урона за 13 с игрового времени.
	h.dmgBy[id] = 4000;
	until(33);
	check(s, 77, 200);
});

test('соло-пауза сохраняет базу и оставшееся время отчёта', () => {
	const s = scene(), { r, heroes: [h], until } = s;
	r.sampleDamage(h);
	until(6);
	h.dmgBy.whip = 600;
	function pause() {
		r.setPaused(true);
		for (let i = 0; i < 120 * 30; i++) r.tick(1 / 30);
		r.setPaused(false);
	}
	pause();
	assert.equal(r.time, 6);
	fuse(r, h);
	until(16);
	pause();
	assert.equal(r.time, 16);
	h.dmgBy[id] = 4000;
	until(25.5);
	assert.deepEqual(s.sent, []);
	until(26);
	check(s, 100, 200);
});

test('при пересчёте открытой карточки после подъёма старое поле «Сейчас» исчезает', () => {
	const { r, heroes: [h, ally], until } = scene('night', 2);
	r.sampleDamage(h);
	until(6);
	h.dmgBy.whip = 600;
	h.offer = [r.duoCard(h, { id, a: 'whip', b: 'lightning' })];
	r.sendOffer(h);
	assert.equal(h.offer[0].now, 100);
	r.downHero(h, 'brute');
	r.time += 120;
	r.manualRevive(h, [ally]);
	h.weapons.get('whip').lvl = 5;
	r.handle(h.pid, { t: 'pick', i: 0, offerEpoch: h.offerEpoch });
	assert.equal(h.offer[0].level, 2);
	assert.equal(h.offer[0].now, undefined);
});

for (const lift of ['вручную', 'рассветом']) test(`открытая тройка при подъёме ${lift} получает свежий DPS без смены уровня`, () => {
	const { r, heroes: [h, ally] } = scene('night', 2);
	const offers = [];
	r.send = (pid, msg) => { if (pid === h.pid && msg.t === 'lvl') offers.push(structuredClone(msg)); };
	h.weapons = new Map(['whip', 'lightning'].map(id => [id, { lvl: 3, t: 0 }]));
	r.updateCombos(h);
	r.sampleDamage(h);
	r.time = 6; h.dmgBy.whip = 600;
	h.offer = r.makeChoices(h);
	assert.equal(h.offer.length, 3);
	assert.equal(h.offer[0].kind, 'duo');
	h.queue = 2; r.sendOffer(h);
	const [first] = offers;
	assert.equal(first.choices[0].now, 100);

	r.downHero(h, 'brute');
	r.time += 120;
	if (lift === 'вручную') r.manualRevive(h, [ally]);
	else r.dawnRevive();
	assert.equal(offers.length, 2, 'обновление до первого кадра поднятого героя');
	const fresh = offers[1];
	const expected = structuredClone(first.choices);
	expected[0].now = undefined;
	assert.deepEqual(fresh.choices, expected);
	assert.equal(fresh.pending, first.pending);
	assert.notEqual(fresh.offerEpoch, first.offerEpoch);
	r.handle(h.pid, { t: 'pick', i: 0, offerEpoch: first.offerEpoch });
	assert.deepEqual(h.offer, expected);
	assert.equal(h.queue, 2);

	if (lift === 'рассветом') {
		r.handle(h.pid, { t: 'pick', i: 0, offerEpoch: fresh.offerEpoch });
		assert.equal(h.duoRep.before, null);
		return;
	}
	r.sampleDamage(h);
	const count = offers.length;
	for (let t = 1; t <= 6; t++) {
		r.time++;
		h.dmgBy.whip += 150;
		r.sampleDamage(h);
		if (t < 6) assert.equal(offers.length, count);
	}
	expected[0].now = 150;
	assert.equal(offers.length, count + 1);
	assert.deepEqual(offers.at(-1).choices, expected);
	assert.equal(offers.at(-1).pending, 2);
	r.handle(h.pid, { t: 'pick', i: 0, offerEpoch: offers.at(-1).offerEpoch });
	assert.equal(h.duoRep.before, 150);
});
