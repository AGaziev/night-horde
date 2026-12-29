import assert from 'node:assert/strict';
import { test } from 'node:test';
import { HEROES, ITEMS, ITEM_TYPES, REVIVE_HP_FRACTION, TICK_HZ } from '../public/shared/content.js';
import { bagOf, cardInfo, common, gearOf, options } from '../public/shared/arsenal.js';
import { EVOLUTION_HANDS } from '../public/shared/evolutions.js';
import { BOSS_TAKEN, LINES, PARTY_LINES, VITALS, WAVE_TAKEN, bandageHp } from '../public/shared/forge-vitals.js';
import { arsenalIncoming } from './arsenal-combat.js';
import { heroVerbTick, verbDash } from './hero-verbs.js';
import { Room } from './game.js';
import { PROTO, clientProto } from './snapshot-codec.js';

const dt = 1 / TICK_HZ;
const isVital = id => common[id][1] === 5;
const vitalOf = hand => hand.options.find(isVital) ?? null;
const near = (a, b, text) => assert.ok(Math.abs(a - b) < 1e-8, (text ?? '') + ' ' + a + ' vs ' + b);

function party(heroes = ['stormcaller'], { mode = 'lunch', seed = 7 } = {}) {
	const messages = [];
	const r = new Room('LIFE', (pid, msg) => {
		if (msg.t === 'smithy') messages.push({ pid, ...structuredClone(msg) });
	}, { smithy: true, forgeItems: true, forgeLevels: true });
	r.setMode(mode);
	heroes.forEach((hero, i) => r.addPlayer(i + 1, hero, hero, null, String(i + 1)));
	assert.ok(r.start());
	for (const h of r.heroes.values()) {
		h.forgeSeed = seed;
		h.x = h.y = 0;
	}
	const h = r.heroes.get(1);
	const last = (pid = 1) => messages.findLast(m => m.pid === pid);
	const level = (o = h) => r.addXp(o, r.xpNeed(o));
	const pick = (i, o = h, id = o.smithyChoice.id) => r.handle(o.pid, { t: 'smithy', id, i });
	const take = (id, o = h) => {
		const i = o.smithyChoice.options.indexOf(id);
		assert.ok(i >= 0, id + ' is in the hand');
		pick(i, o);
	};
	const refuse = (o = h) => pick(o.smithyChoice.options.findIndex(id => !isVital(id)), o);
	// Exact ranks for the rules of combat.
	const equip = (ids, o = h) => {
		o.smithy.items = [...ids];
		o.smithy.picks = [...ids];
		o.smithy.stage = ids.length;
		o.arsenal = gearOf(ids);
		o.level = ids.length + 1;
		o.xp = 0;
		o.smithyChoice = null;
		r.recalcMods(o);
	};
	// Put the hero right before the hand after these taken cards. Nothing is open or queued.
	const deck = (cards, o = h) => {
		equip(bagOf(cards), o);
		o.smithy.picks = [...cards];
		o.smithy.stage = cards.length;
		o.level = cards.length + 1;
		o.evoTurns = EVOLUTION_HANDS.filter(hand => hand <= cards.length).length;
	};
	// An already open hand with a known survival card.
	const hold = (id, o = h) => {
		o.level = o.smithy.picks.length + 2;
		o.smithyChoice = { id: 'hold-' + id + o.smithy.picks.length, options: ['edge', id, 'ratchet'] };
	};
	return { r, h, messages, last, level, pick, take, refuse, equip, deck, hold };
}

const filler = n => ['cord', 'blast', 'teeth', ...Array(Math.max(0, n - 3)).fill('edge')].slice(0, n);

test('#677 a fifth hand keeps a weapon and a basic upgrade on their original keys alongside one line', () => {
	for (const mode of ['lunch', 'night']) for (const heroes of [['stormcaller'], ['stormcaller', 'knight']]) {
		const places = new Set(), lines = new Set();
		// Adjacent seeds can have the same first draw. Cover the full 32-bit range used in a real room.
		for (let i = 1; i <= 24; i++) {
			const seed = Math.imul(i, 0x9e3779b1) >>> 0;
			const { h, level, refuse } = party(heroes, { mode, seed });
			let passed = null;
			for (let hand = 1; hand <= 25; hand++) {
				level();
				const { options: now } = h.smithyChoice, plain = options(h.hero, h.smithy.picks, seed);
				assert.equal(new Set(now).size, 3);
				const vital = vitalOf(h.smithyChoice);
				assert.equal(!!vital, hand % 5 === 0, 'hand ' + hand);
				if (!vital) assert.deepEqual(now, plain);
				else {
					const at = now.indexOf(vital);
					assert.ok(now.some(id => common[id][1] === 4), 'a basic upgrade remains available');
					assert.ok(now.some(id => common[id][1] < 4), 'a weapon card remains available');
					assert.deepEqual(now.toSpliced(at, 1), plain.toSpliced(at, 1));
					assert.notEqual(vital, passed, 'a refused line skips the next show');
					places.add(at);
					lines.add(vital);
					passed = vital;
				}
				refuse();
			}
		}
		assert.deepEqual([...places].sort(), [0, 1, 2]);
		assert.deepEqual([...lines].sort(), LINES.filter(id => heroes.length > 1 || !PARTY_LINES.includes(id)).sort());
	}
});

test('#677 declining a line or an emergency bandage never costs the only basic upgrade, including after T', () => {
	const ids = ['spring', 'ice', 'stop', 'edge'];
	for (let seed = 0; seed < 100; seed++) for (const reroll of [0, 1, 2]) {
		const plain = options('stormcaller', ids, seed, reroll);
		for (const id of ['heart', 'bandage']) {
			const hand = options('stormcaller', ids, seed, reroll, id);
			const key = hand.indexOf(id);
			assert.ok(key >= 0);
			assert.deepEqual(hand.toSpliced(key, 1), plain.toSpliced(key, 1));
			assert.ok(hand.some(k => common[k][1] === 4));
			assert.ok(hand.some(k => common[k][1] < 4));
		}
	}
});

test('#677 T is a refusal: it may swap the line, never repeats it and the refused line returns two shows later', () => {
	const { h, level, pick, refuse, deck } = party();
	deck(filler(4));
	level();
	const first = vitalOf(h.smithyChoice);
	pick(-1);
	const second = vitalOf(h.smithyChoice);
	assert.equal(new Set(h.smithyChoice.options).size, 3);
	pick(-1);
	assert.deepEqual([first, second, vitalOf(h.smithyChoice)].sort(), ['heart', 'mail', 'sap']);
	pick(-1);
	assert.equal(vitalOf(h.smithyChoice), null, 'no line is left, the upgrade is back');
	refuse();
	for (let hand = 6; hand <= 15; hand++) {
		level();
		if (hand === 10) assert.equal(vitalOf(h.smithyChoice), null);
		if (hand === 15) assert.ok(vitalOf(h.smithyChoice));
		refuse();
	}
});

test('#677 one card fills a line, the second line closes the rest, a full pair returns the upgrade', () => {
	for (let seed = 1; seed <= 16; seed++) {
		const { h, level, deck, pick } = party(['stormcaller', 'knight'], { seed });
		deck([...filler(8), 'heart']);
		assert.equal(h.arsenal.heart, 2);
		level();
		assert.ok(['sap', 'mail', 'shoulder', 'cup'].includes(vitalOf(h.smithyChoice)));
		deck([...filler(7), 'heart', 'mail']);
		level();
		assert.equal(vitalOf(h.smithyChoice), null);
		// Even a forged hand cannot open a third line or a third rank.
		for (const id of ['sap', 'heart']) {
			h.smithyChoice = { id: 'forged', options: ['edge', id, 'ratchet'] };
			pick(1);
			assert.equal(h.smithy.picks.length, 9);
		}
	}
	const closes = (b, id, live) => cardInfo('stormcaller', b, id, live).note;
	assert.match(closes({ heart: 1 }, 'mail', { party: false }), /Закроет «Живицу» до конца/);
	assert.match(closes({ heart: 1 }, 'shoulder', { party: true }), /Закроет «Живицу», «Кольчугу» и «Общую чашу»/);
	assert.doesNotMatch(closes({ heart: 1 }, 'heart', { party: true }), /Закроет/);
	assert.doesNotMatch(closes({ heart: 1, mail: 1 }, 'mail', { party: true }), /Закроет/);
});

test('#677 the heart fills only its own increase once and leaves percent strikes at the starting health', () => {
	const { r, h, hold, take } = party();
	const base = HEROES.stormcaller.hp;
	r.finDmg = 0.45;
	const strike = r.waltzDmg(h, 0.3);
	h.hp = 84;
	hold('heart');
	take('heart');
	assert.deepEqual([h.hp, h.maxHp], [89, 95]);
	r.recalcMods(h);
	r.recalcMods(h);
	assert.deepEqual([h.hp, h.maxHp], [89, 95]);
	hold('heart');
	take('heart');
	assert.deepEqual([h.hp, h.maxHp], [95, 101]);
	assert.equal(h.baseHp, base);
	assert.equal(r.waltzDmg(h, 0.3), strike);
	const lost = o => {
		const before = o.hp;
		r.hurtPlayer(o, r.waltzDmg(o, 0.3), 'boss:dash');
		return before - o.hp;
	};
	near(lost(h), 0.3 * base * 0.45 - VITALS.armor);
	// A fallen hero gets the ceiling now and the health only when lifted.
	const down = party(['stormcaller', 'knight']);
	down.r.downHero(down.h, 'other');
	down.hold('heart');
	down.take('heart');
	assert.deepEqual([down.h.hp, down.h.maxHp, down.h.st], [0, 95, 1]);
	down.r.manualRevive(down.h, [down.r.heroes.get(2)]);
	near(down.h.hp, 95 * REVIVE_HP_FRACTION);
});

test('#677 the starting defence stays, sap counts from the starting health and mail cuts after armour', () => {
	const { r, h, equip } = party();
	const base = HEROES.stormcaller.hp;
	assert.equal(h.mods.armor, 2.5);
	near(h.mods.regen, base * 0.0065);
	equip(['heart', 'heart', 'sap']);
	near(h.mods.regen, base * 0.007);
	equip(['heart', 'heart', 'sap', 'sap']);
	near(h.mods.regen, base * 0.0075);
	for (const [ids, cut] of [[[], 0], [['mail'], 0.03], [['mail', 'mail'], 0.06]]) {
		equip(ids);
		h.hp = h.maxHp;
		r.hurtPlayer(h, 20, 'other');
		near(h.maxHp - h.hp, (20 - 2.5) * (1 - cut), ids.join());
		for (const weak of [0, 1]) {
			h.hp = h.maxHp;
			r.hurtPlayer(h, weak, 'other');
			near(h.maxHp - h.hp, 1, 'a weak hit still takes one');
		}
		h.hp = h.maxHp;
		h.ward = 1;
		const blocked = h.support.blocked;
		r.hurtPlayer(h, 20, 'other');
		near(h.support.blocked - blocked, (20 - 2.5) * (1 - cut));
		h.ward = 0;
	}
});

test('#692 a fallen hero picks cards: a bandage goes to the reserve and never lifts, a weapon card counts at once', () => {
	const { r, h, hold, pick, take, last } = party(['stormcaller', 'knight']);
	r.downHero(h, 'other');
	hold('bandage');
	const { id } = h.smithyChoice;
	take('bandage');
	pick(1, h, id);
	assert.deepEqual([h.st, h.hp, h.vitals.aid, h.smithy.items], [1, 0, 2, ['bandage']]);
	assert.equal(last().aid, 2);
	hold('heart');
	take('edge');
	assert.deepEqual([h.st, h.hp, h.arsenal.edge, h.arsenal.ash], [1, 0, 1, 1]);
});

test('#677 the shoulder speeds up a lift and only the best rank among the helpers counts', () => {
	const lift = (...ranks) => {
		const { r, h, equip } = party(['stormcaller', 'knight', 'smith'].slice(0, ranks.length + 1));
		ranks.forEach((n, i) => equip(Array(n).fill('shoulder'), r.heroes.get(i + 2)));
		r.downHero(h, 'other');
		let ticks = 0;
		while (h.st && ticks < 200) {
			r.updateRevive(dt);
			ticks++;
		}
		return [ticks * dt, h.hp / h.maxHp];
	};
	for (const [ranks, seconds, hp] of [
		[[0], 3, 0.5], [[1], 3 / 1.1, 0.53], [[2], 3 / 1.2, 0.55],
		[[0, 0], 2, 0.5], [[1, 0], 2 / 1.1, 0.53], [[1, 2], 2 / 1.2, 0.55], [[2, 2], 2 / 1.2, 0.55],
	]) {
		const [t, share] = lift(...ranks);
		assert.ok(Math.abs(t - seconds) <= 2 * dt, ranks + ' took ' + t);
		near(share, hp, ranks.join());
	}
	// The dawn lifts without a helper.
	const { r, h, equip } = party(['stormcaller', 'knight']);
	equip(['shoulder'], r.heroes.get(2));
	r.downHero(h, 'other');
	r.dawnRevive();
	near(h.hp, h.maxHp * REVIVE_HP_FRACTION);
});

test('#677 the shared cup heals the living nearby once in five seconds, whoever drinks', () => {
	const { r, h, equip } = party(['stormcaller', 'knight', 'smith', 'witch']);
	const [, a, full, far] = [...r.heroes.values()];
	const drink = o => r.useItem(o, { type: ITEM_TYPES.indexOf('dew'), x: 0, y: 0 }, [...r.heroes.values()]);
	a.hp = 50;
	drink(h);
	assert.equal(a.hp, 50, 'a plain cup is personal');
	equip(['cup']);
	equip(['cup', 'cup'], full);
	far.x = VITALS.cup.radius + 1;
	far.hp = 50;
	h.hp = 40;
	drink(h);
	assert.equal(h.hp, 40 + ITEMS.dew.heal);
	assert.deepEqual([a.hp, far.hp, full.hp], [56, 50, full.maxHp]);
	assert.equal(h.support.healing, 6);
	drink(h);
	drink(full);
	assert.equal(a.hp, 56, 'a second owner shares the same pause');
	full.hp = 100;
	h.hp = h.maxHp;
	drink(h);
	assert.equal(full.hp, 106, 'full health did not spend the pause');
	r.time += VITALS.cup.again;
	drink(full);
	assert.equal(a.hp, 66);
	r.time += VITALS.cup.again;
	r.downHero(a, 'other');
	drink(h);
	assert.deepEqual([a.hp, a.st], [0, 1]);
});

test('#677 the bell adds the cup before its half-strength toll', () => {
	for (const [rank, full, half] of [[0, 4, 2], [1, 5, 2.5], [2, 6, 3]]) {
		const { r, h, equip } = party(['herald', 'knight']);
		const ally = r.heroes.get(2);
		r.rebuildGrid();
		equip(Array(rank).fill('cup'));
		ally.hp = 50;
		h.verb.bell = 40;
		h.dash = {};
		verbDash(r, h);
		near(ally.hp, 50 + full);
		r.time = 20;
		h.verb.bell = 40;
		h.verb.fullAt = 0;
		heroVerbTick(r, h, dt);
		near(ally.hp, 50 + full + half);
	}
});

test('#677 the bandage needs low health, rests for four hands after a refusal and is taken once', () => {
	const shown = takes => {
		const { h, level, take, refuse } = party();
		const hands = [];
		for (let hand = 1; hand <= 40; hand++) {
			h.hp = 30;
			level();
			assert.ok(h.smithyChoice.options.filter(isVital).length <= 1);
			if (h.smithyChoice.options.includes('bandage')) {
				hands.push(hand);
				if (takes) {
					take('bandage');
					continue;
				}
			}
			refuse();
		}
		return hands;
	};
	assert.deepEqual(shown(false), [4, 9, 14, 19, 24, 29, 34, 39]);
	assert.deepEqual(shown(true), [4]);

	const { r, h, level, deck, pick, refuse, take } = party();
	deck(filler(3));
	h.hp = h.maxHp / 2;
	level();
	assert.ok(!h.smithyChoice.options.includes('bandage'), 'exactly half is not low');
	h.hp = 20;
	for (let i = 0; i < 3; i++) {
		pick(-1);
		assert.ok(!h.smithyChoice.options.includes('bandage'), 'T never creates it');
	}
	// On a fifth hand the bandage goes first and T leaves the line for the next fifth.
	h.rerolls = 3;
	refuse();
	level();
	assert.equal(vitalOf(h.smithyChoice), 'bandage');
	pick(-1);
	assert.equal(vitalOf(h.smithyChoice), null);
	refuse();
	// Full lines do not block it, a filled reserve does.
	deck([...filler(18), 'heart', 'mail']);
	h.hp = 20;
	level();
	take('bandage');
	assert.equal(h.vitals.aid, 1);
	deck([...filler(30)]);
	h.hp = 20;
	h.vitals.aid = 1;
	level();
	assert.ok(!h.smithyChoice.options.includes('bandage'));
	// A hand that opens while the hero lies has no wound to treat.
	const down = party(['stormcaller', 'knight']);
	down.deck(filler(5));
	down.r.downHero(down.h, 'other');
	down.level();
	assert.equal(vitalOf(down.h.smithyChoice), null);
	assert.equal(r.state, 'play');
});

test('#677 the answer heals or stores by the health of that moment, the reserve saves from a wound and not from death', () => {
	const heal = bandageHp(HEROES.stormcaller.hp);
	assert.equal(heal, 23);
	const wound = party();
	wound.h.hp = 38;
	wound.hold('bandage');
	const { id } = wound.h.smithyChoice;
	wound.take('bandage');
	assert.deepEqual([wound.last().reward, wound.last().heal, wound.last().aid], ['pick', heal, 1]);
	wound.pick(1, wound.h, id);
	wound.pick(1, wound.h, id);
	assert.deepEqual([wound.h.hp, wound.h.vitals.aid, wound.h.arsenal.bandage], [61, 1, 1]);
	assert.deepEqual([wound.last().reward, wound.last().heal, wound.last().aid], [null, undefined, 1]);

	// The hand opened at low health, the hero recovered before answering.
	const { r, h, level, deck, take, last, messages } = party();
	deck(filler(3));
	h.hp = 30;
	level();
	h.hp = h.maxHp - heal + 0.5;
	const before = h.hp;
	take('bandage');
	assert.equal(h.hp, before);
	assert.deepEqual([last().aid, last().aidSpent, last().heal], [2, 0, undefined]);
	const hit = to => r.hurtPlayer(h, h.hp - to + 2.5, 'other');
	const above = h.maxHp * 0.35 + 0.01;
	hit(above);
	near(h.hp, above, 'a wound above the threshold does not spend it');
	assert.equal(h.vitals.aid, 2);
	r.resync(1);
	assert.deepEqual([last().aid, last().reward], [2, null]);
	hit(10);
	near(h.hp, 10 + heal);
	assert.deepEqual([last().aid, last().aidSpent, last().reward, last().heal], [1, 1, 'aid', heal]);
	hit(5);
	near(h.hp, 5 + heal, 'the second charge');
	assert.deepEqual([last().aid, last().aidSpent], [0, 2]);
	hit(5);
	near(h.hp, 5);
	assert.equal(messages.filter(m => m.reward === 'aid').length, 2);

	const fatal = party(['stormcaller', 'knight']);
	fatal.h.vitals.aid = 1;
	fatal.r.hurtPlayer(fatal.h, 500, 'other');
	assert.deepEqual([fatal.h.hp, fatal.h.st, fatal.h.vitals.aid], [0, 1, 1]);
	fatal.hold('bandage');
	fatal.h.vitals.aid = 0;
	fatal.take('bandage');
	assert.deepEqual([fatal.h.hp, fatal.h.vitals.aid], [0, 2], 'a fallen hero keeps it for later');
});

test('#677 an open hand survives a queue, a reconnect and a leaving ally, a late ally earns lines of his own', () => {
	let seed = 1, game;
	do {
		game = party(['stormcaller', 'knight'], { seed: seed++ });
		game.deck(filler(4));
		game.level();
	} while (!PARTY_LINES.includes(vitalOf(game.h.smithyChoice)));
	const { r, h, level, take, last } = game;
	const hand = structuredClone(h.smithyChoice), id = vitalOf(hand);
	level();
	r.setOffline(1, true);
	r.setOffline(1, false);
	r.resync(1);
	assert.deepEqual(last().choice, hand);
	r.manualRevive(h, []); // the break laid the hero down, the last one standing must not leave
	r.removePlayer(2);
	assert.deepEqual(h.smithyChoice, hand);
	take(id);
	assert.equal(h.arsenal[id], 2);
	assert.equal(h.smithy.picks.length, 5);
	// Alone a party line does not come.
	for (let s = 1; s <= 12; s++) {
		game.deck([...filler(8), id]);
		h.forgeSeed = s;
		level();
		assert.ok(!PARTY_LINES.includes(vitalOf(h.smithyChoice)));
	}

	const solo = party();
	solo.r.time = 25;
	while (solo.h.level < 12) solo.level();
	assert.equal(solo.r.beginLateJoin(2, 'Игрок', 'witch', null, '2'), null);
	const ally = solo.r.heroes.get(2);
	assert.equal(solo.last(2).aid, 0);
	for (let n = 1; n <= 5; n++) {
		assert.equal(!!vitalOf(ally.smithyChoice), n === 5);
		solo.refuse(ally);
	}
	assert.equal(solo.h.smithy.picks.length, 0);
	assert.deepEqual(solo.h.vitals.shown, {});
});

test('#677 other rulesets keep their health, armour and hands', () => {
	for (const flags of [{}, { smithy: true }, { smithy: true, forgeItems: true }]) {
		const r = new Room('LIFE', () => {}, flags);
		r.addPlayer(1, 'Игрок', 'stormcaller');
		assert.ok(r.start());
		const h = r.heroes.get(1);
		assert.equal(h.vitals, undefined);
		h.maxHp = 200;
		r.finDmg = 1;
		assert.equal(r.waltzDmg(h, 0.25), 50);
	}
});

test('#677 the book quotes the protection that combat applies', () => {
	for (const hero of Object.keys(HEROES)) {
		for (const players of [1, 2, 4, 8]) {
			assert.equal(arsenalIncoming(hero, 'ghoul', players), WAVE_TAKEN[hero]?.[players > 1 ? 1 : 0] ?? 1, hero);
			const boss = WAVE_TAKEN[hero] && players >= 2 && players <= 4 ? BOSS_TAKEN : 1;
			assert.equal(arsenalIncoming(hero, 'ram:dash', players), boss, hero);
		}
	}
	const double = cardInfo('stormcaller', { spring: 1 }, 'double');
	assert.match(double.body, /один удар в 95% силы/);
	assert.match(double.note, /цель/);
	assert.match(cardInfo('stormcaller', { spring: 1 }, 'spring').note, /64 шага /);
	assert.match(cardInfo('stormcaller', { spring: 1 }, 'stop').note, /64 шага /);
	assert.match(cardInfo('stormcaller', { spring: 1, pawl: 3 }, 'pawl').body, /32 шага /);
});

test('#677 a v95 page must refresh before it can receive an unknown card', t => {
	const v95 = 50;
	const old = 501, current = 502;
	const msgs = [];
	const r = new Room('LIFE', (_, m) => msgs.push(m), { smithy: true, forgeItems: true, forgeLevels: true });
	clientProto.set(old, v95);
	clientProto.set(current, PROTO);
	t.after(() => { clientProto.delete(old); clientProto.delete(current); });
	r.addPlayer(old, 'one', 'stormcaller', null, String(old));
	assert.equal(r.forgeLevels, false);
	r.addPlayer(current, 'two', 'knight', null, String(current));
	assert.equal(r.start(), false);
	assert.ok(msgs.some(m => m.t === 'err' && m.msg.includes('обновить страницу')));
	assert.equal(msgs.some(m => m.t === 'smithy'), false);
	clientProto.set(old, PROTO);
	assert.equal(r.forgeLevels, true);
	assert.equal(r.start(), true);
});
