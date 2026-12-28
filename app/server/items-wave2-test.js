import { disableEvents } from './test-support/events.js';
// #151 items, wave 2 «Ночной дозор»: Оберег (passive) and Фонарь (active) left the weapon pool, new items Соляной круг
// and Костёр привала, the stun of Каменная накидка, swap cards and the dropped item, awakenings, «Против» / «Вас валил».
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Room } from './game.js';
import {
	TICK_HZ, RELICS, RELIC_IDS, RELIC_POOL, WEAPONS, WEAPON_IDS, ITEM_TYPES, RELIC_WARD, RELIC_LANTERN, RELIC_SALT, RELIC_CAMP,
	RELIC_CLOAK, RELIC_DROP, RELIC_WATCH, RELIC_AWAKEN, RELIC_AWAKEN_LEVEL, RELIC_BASTION, DUO_BY_PAIR, duoKey, DUOS,
} from '../public/shared/content.js';

const dt = 1 / TICK_HZ;
let sent = [];
let state = 0;
Math.random = () => { state = (Math.imul(state, 1664525) + 1013904223) >>> 0; return state / 2 ** 32; };
function room(heroes = ['ranger'], seed = 151) {
	sent = [];
	state = seed;
	const r = new Room('ITEMS2', (pid, msg) => sent.push([pid, msg]));
	heroes.forEach((hero, i) => r.addPlayer(i + 1, 'P' + (i + 1), hero));
	r.start();
	r.enemies.length = 0;
	r.time = 400;
	disableEvents(r);
	r.spawn = () => {};
	for (const h of r.heroes.values()) { h.x = h.y = 0; h.iframes = 0; h.weapons = new Map(); }
	return r;
}
function foe(r, x, y, type = 'ghoul', hp = 1e6) {
	const e = r.spawnEnemy(type, [...r.heroes.values()], 1);
	Object.assign(e, { x, y, hp, maxHp: hp, dmg: 0, speed: 0 });
	r.rebuildGrid();
	return e;
}
const give = (r, h, ...ids) => { for (const id of ids) assert.ok(r.takeRelic(h, id), id); };
const run = (r, sec) => { for (let i = 0; i < TICK_HZ * sec; i++) r.tick(dt); };

test('content: Оберег and Фонарь are items, two new actives, two awakened items outside the pool', () => {
	assert.equal(WEAPON_IDS.length, 14);
	for (const id of ['ward', 'lantern']) assert.ok(!WEAPONS[id] && RELICS[id], `${id} is an item`);
	assert.equal(RELICS.ward.type, 'passive');
	for (const id of ['lantern', 'salt', 'camp', 'beacon']) assert.equal(RELICS[id].type, 'active', id);
	assert.equal(RELICS.bastion.type, 'passive');
	assert.ok(RELICS.bastion.awakened && RELICS.beacon.awakened);
	assert.deepEqual(RELIC_POOL.filter((id) => RELICS[id].awakened), []);
	assert.ok(RELIC_POOL.includes('salt') && RELIC_POOL.includes('camp') && !RELIC_POOL.includes('bastion'));
	for (const id of RELIC_IDS) assert.ok(Array.isArray(RELICS[id].counter) && RELICS[id].counter.length, `${id}: «Против»`);
	assert.deepEqual(RELIC_AWAKEN, { ward: ['vigor', 'bastion'], lantern: ['luck', 'beacon'] });
	// The duos of the two items still exist: the item is their catalyst.
	assert.ok(DUO_BY_PAIR[duoKey('ward', 'lightning')] && DUO_BY_PAIR[duoKey('lantern', 'bolt')]);
});

test('Оберег: one charge on its own, eats a shot, refills in RELIC_WARD.cd seconds', () => {
	const r = room();
	const h = r.heroes.get(1);
	give(r, h, 'ward');
	run(r, 0.2);
	assert.equal(h.wardMax, RELIC_WARD.charges + h.mods.amount);
	assert.equal(h.ward, h.wardMax);
	const hp = h.hp;
	h.ward = 1;
	r.hurtPlayer(h, 30, 'gunner:shot');
	assert.equal(h.hp, hp, 'a shot is blocked too');
	assert.equal(h.ward, 0);
	h.iframes = 0;
	run(r, RELIC_WARD.cd * h.mods.cdMul + 0.3);
	assert.equal(h.ward, 1, 'the charge is back');
	// Taken off the belt: the shield goes with it.
	r.removeRelic(h, 'ward');
	assert.equal(h.ward, 0);
	assert.equal(h.wardMax, 0);
});

test('Фонарь: the button lights for RELIC_LANTERN.dur seconds and marks the toughest enemy', () => {
	const r = room();
	const h = r.heroes.get(1);
	give(r, h, 'lantern');
	const e = foe(r, 150, 0, 'brute');
	run(r, 1);
	assert.ok(!(e.markT > r.time), 'no light before the button');
	r.handle(1, { t: 'use' });
	assert.ok(h.lanternT > r.time);
	assert.equal(h.relicReady.lantern, r.time + RELICS.lantern.cd);
	run(r, 1);
	assert.ok(e.markT > r.time, 'marked');
	assert.ok(Math.abs(e.markMul - RELIC_LANTERN.mark) < 1e-9);
	run(r, RELIC_LANTERN.dur + 3.5);
	assert.ok(!(h.lanternT > r.time) && !(e.markT > r.time), 'the light went out and the mark faded');
});

test('Соляной круг: ordinary enemies stay outside, a boss walks in slowed', () => {
	const r = room();
	const h = r.heroes.get(1);
	give(r, h, 'salt');
	const e = foe(r, 40, 0, 'ghoul');
	r.handle(1, { t: 'use' });
	assert.equal(r.salts.length, 1);
	run(r, 0.5);
	assert.ok(Math.hypot(e.x, e.y) >= RELIC_SALT.radius * h.mods.areaMul - 1e-6, `pushed to the edge: ${Math.hypot(e.x, e.y)}`);
	const b = foe(r, 30, 0, 'ghoul');
	b.boss = true;
	run(r, 0.2);
	assert.ok(Math.hypot(b.x, b.y) < RELIC_SALT.radius, 'a boss is not pushed');
	assert.ok(b.slowT > r.time, 'but slowed');
	run(r, RELIC_SALT.dur * h.mods.durMul);
	assert.equal(r.salts.length, 0, 'the circle is gone');
});

test('Костёр привала: heals at the fire, speeds a revive, burns enemies', () => {
	const r = room(['ranger', 'knight']);
	const [a, b] = r.heroes.values();
	b.x = 40;
	give(r, a, 'camp');
	b.hp = b.maxHp * 0.5;
	const e = foe(r, -50, 0, 'ghoul');
	r.handle(1, { t: 'use' });
	const hp0 = b.hp;
	run(r, 2);
	assert.ok(b.hp >= hp0 + RELIC_CAMP.heal * 1.5 - 1e-6, `healed: ${hp0} → ${b.hp}`);
	assert.ok(e.hp < e.maxHp, 'burning');
	// A revive at the fire is RELIC_CAMP.revive times faster than away from it.
	b.st = 1; b.rev = 0; b.hp = 0;
	r.updateRevive(1);
	const fast = b.rev;
	r.camps.length = 0;
	b.rev = 0;
	r.updateRevive(1);
	assert.ok(Math.abs(fast - b.rev * RELIC_CAMP.revive) < 1e-9, `${fast} vs ${b.rev}`);
});

test('Каменная накидка stuns the attacker, not a boss', () => {
	const r = room();
	const h = r.heroes.get(1);
	give(r, h, 'cloak');
	h.cloakAt = 0;
	const e = foe(r, 10, 0, 'brute');
	e.dmg = 20;
	const hp = h.hp;
	r.bodyContact(h, e);
	assert.equal(h.hp, hp, 'blocked');
	assert.ok(e.stunT >= r.time + RELIC_CLOAK.stun - 1e-9, 'stunned');
	h.cloakAt = 0; h.iframes = 0;
	const boss = foe(r, 10, 0, 'brute');
	boss.boss = true; boss.dmg = 20;
	r.bodyContact(h, boss);
	assert.ok(!(boss.stunT > r.time), 'bosses are immune');
});

test('full belt: a swap card drops the old item, an ally picks it up, the owner waits RELIC_DROP.allyOnly', () => {
	const r = room(['ranger', 'knight']);
	const [a, b] = r.heroes.values();
	b.x = 300;
	give(r, a, 'smoke', 'cloak');
	const card = r.relicCard(a, 'salt');
	assert.deepEqual(card.swap.map((x) => x.id), ['smoke'], 'an active replaces only the active');
	a.offer = [card];
	r.handle(1, { t: 'pick', i: 0, drop: 'cloak' });
	assert.ok(a.relics.has('cloak') && !a.relics.has('salt'), 'a wrong drop is refused');
	r.handle(1, { t: 'pick', i: 0, drop: 'smoke' });
	assert.ok(a.relics.has('salt') && !a.relics.has('smoke'));
	assert.deepEqual(a.relicSwaps.map(([, d, t]) => [d, t]), [['smoke', 'salt']]);
	assert.equal(r.relicDrops.length, 1);
	const g = r.relicDrops[0];
	assert.equal(g.until, r.time + RELIC_DROP.life);
	// Snapshot: the dropped item rides the `it` channel after the field items.
	const it = r.snapshot().it;
	const at = it.indexOf(g.id);
	assert.equal(it[at + 1], ITEM_TYPES.length + RELIC_IDS.indexOf('smoke'));
	// The owner stands on it: nothing; an ally walks over it: taken.
	a.relics.delete('salt');
	r.updateRelicDrops();
	assert.ok(!a.relics.has('smoke'), 'the owner waits');
	b.x = g.x; b.y = g.y;
	r.updateRelicDrops();
	assert.ok(b.relics.has('smoke'));
	assert.equal(r.relicDrops.length, 0);
	assert.deepEqual(a.relicGifts.map(([, id, pid]) => [id, pid]), [['smoke', 2]]);
	assert.deepEqual(r.runLog.p.get(1).relicGifts?.map(([, id, pid]) => [id, pid]), [['smoke', 2]]);
	assert.deepEqual(r.runLog.p.get(1).relicSwaps?.map(([, d, t]) => [d, t]), [['smoke', 'salt']]);
});

for (const [dropped, held] of [['bastion', 'ward'], ['ward', 'bastion']]) {
	test(`Подбор с земли: ${RELICS[dropped].name} при предмете «${RELICS[held].name}» в поясе`, () => {
		const r = room(['ranger', 'knight', 'witch']);
		const [owner, ally, other] = r.heroes.values();
		give(r, owner, dropped, 'horn');
		give(r, ally, held);
		give(r, other, 'salt');
		other.x = 300;

		owner.offer = [r.relicCard(owner, 'cloak')];
		r.handle(owner.pid, { t: 'pick', i: 0, drop: dropped });
		assert.deepEqual([...owner.relics], ['horn', 'cloak']);
		assert.deepEqual(r.relicDrops.map(g => g.relic), [dropped]);

		r.updateRelicDrops();
		assert.deepEqual([...ally.relics], [held]);
		assert.deepEqual(r.relicDrops.map(g => g.relic), [dropped]);
		assert.deepEqual(owner.relicGifts, []);

		other.x = owner.x;
		r.updateRelicDrops();
		assert.deepEqual([...other.relics], ['salt', dropped]);
		assert.equal(r.relicDrops.length, 0);
		assert.deepEqual(owner.relicGifts, [[r.time, dropped, other.pid]]);
	});
}

for (const spent of [false, true]) test(`gifted totem: recipient's final build and results after resync (spent=${spent})`, () => {
	const r = room(['ranger', 'witch']);
	const [a, b] = r.heroes.values();
	give(r, a, 'totem', 'horn');
	assert.ok(r.takeRelic(a, 'ward', 'totem'));
	r.updateRelicDrops();
	assert.ok(b.relics.has('totem'));
	if (spent) r.hurtPlayer(b, 1e6, 'boss');
	r.resync(b.pid);
	assert.equal(b.relics.has('totem'), !spent);
	r.finish(false);
	const [sender, recipient] = r.lastLog.team;
	assert.deepEqual(sender.build.relics, ['totem', 'horn', 'ward']);
	assert.deepEqual(sender.relicGifts, [[400, 'totem', b.pid]]);
	assert.equal(recipient.saves.length, spent ? 1 : 0);
	assert.deepEqual(recipient.build.relics, ['totem']);
	const player = r.overMsg.card.players.find((p) => p.pid === b.pid);
	assert.deepEqual(player.items.map(([, name]) => name), [RELICS.totem.name]);
});

test('a returned totem appears only once in the original holder’s build', () => {
	const r = room(['ranger', 'witch']);
	const [a, b] = r.heroes.values();
	give(r, a, 'totem');
	r.removeRelic(a, 'totem', true);
	r.updateRelicDrops();
	r.removeRelic(b, 'totem', true);
	r.updateRelicDrops();
	assert.ok(a.relics.has('totem'));
	assert.deepEqual(r.runLog.build(r, false).team.map((p) => p.build.relics), [['totem'], ['totem']]);
});

test('a dropped totem goes only to a hero who never spent one; a drop expires', () => {
	const r = room(['ranger', 'knight']);
	const [a, b] = r.heroes.values();
	give(r, a, 'totem');
	r.removeRelic(a, 'totem', true);
	b.totemUsed = true;
	r.time += RELIC_DROP.allyOnly + 0.1;
	r.updateRelicDrops();
	assert.ok(!b.relics.has('totem'), 'a spent totem blocks it');
	r.time += RELIC_DROP.life;
	r.updateRelicDrops();
	assert.equal(r.relicDrops.length, 0, 'gone after RELIC_DROP.life');
});

test('awakening: Оберег + Крепость 5 → Бастион, Фонарь + Подкова 5 → Маяк', () => {
	const r = room();
	const h = r.heroes.get(1);
	give(r, h, 'ward');
	h.passives.set('vigor', RELIC_AWAKEN_LEVEL - 1);
	assert.equal(r.readyEvo(h), null);
	h.passives.set('vigor', RELIC_AWAKEN_LEVEL);
	assert.equal(r.readyEvo(h), 'bastion');
	const card = r.evoCard(h, 'bastion');
	assert.equal(card.item, 1);
	assert.equal(card.name, RELICS.bastion.name);
	assert.ok(r.evolve(h, card));
	assert.ok(h.relics.has('bastion') && !h.relics.has('ward'));
	run(r, 0.2);
	assert.equal(h.wardMax, RELIC_BASTION.charges + h.mods.amount, 'two charges');
	assert.equal(r.readyEvo(h), null, 'awakened once');

	const r2 = room();
	const h2 = r2.heroes.get(1);
	give(r2, h2, 'lantern');
	h2.passives.set('luck', RELIC_AWAKEN_LEVEL);
	assert.equal(r2.readyEvo(h2), 'beacon');
	h2.relicReady.lantern = r2.time + 5;
	assert.ok(r2.evolve(h2, r2.evoCard(h2, 'beacon')));
	assert.ok(h2.relics.has('beacon') && !h2.relics.has('lantern'));
	assert.equal(h2.relicReady.beacon, r2.time + 5, 'the cooldown carries over');
	assert.ok(!r2.rollRelics(h2, 3, true).includes('lantern'), 'an awakened item blocks its base in the pool');
});

test('item cards: «Против», «Вас валил», the awakening it leads to', () => {
	const r = room();
	const h = r.heroes.get(1);
	h.downsBy = { spitter: 2, ghoul: 3 };
	const c = r.relicCard(h, 'ward');
	assert.deepEqual(c.counter, RELICS.ward.counter);
	assert.deepEqual(c.killer, { id: 'spitter', n: 2 }, 'only what the item is against');
	assert.deepEqual([c.awaken.id, c.awaken.req, c.awaken.need], ['bastion', 'vigor', RELIC_AWAKEN_LEVEL]);
	assert.equal(r.relicCard(h, 'camp').killer.n, 5, 'Костёр counts every down');
	assert.equal(r.relicCard(h, 'horn').killer, undefined);
	// A real down is counted by its source.
	h.hp = 1; h.iframes = 0;
	r.hurtPlayer(h, 50, 'spitter:shot');
	assert.equal(h.downsBy.spitter, 3);
});

test('«Дозор каждому»: the first boss chest with items carries Оберег or Фонарь, later chests are plain', () => {
	for (let seed = 1; seed <= 20; seed++) {
		const r = room(['ranger'], seed);
		const h = r.heroes.get(1);
		const first = r.rollRelics(h, 2, true);
		assert.ok(RELIC_WATCH.first.includes(first[0]), `seed ${seed}: ${first}`);
		assert.equal(first.length, 2);
		assert.ok(h.watchDone);
		assert.ok(!r.rollRelics(h, 1, false)?.some((id) => !RELIC_POOL.includes(id)));
	}
	// An elite chest does not spend the guarantee; a hero who already owns both gets none.
	const r = room(['ranger'], 7);
	const h = r.heroes.get(1);
	r.rollRelics(h, 1, false);
	assert.equal(h.watchDone, false);
	give(r, h, 'ward', 'lantern');
	const out = r.rollRelics(h, 2, true) ?? [];
	assert.ok(!out.includes('ward') && !out.includes('lantern'), String(out));
	// Full belt with an active item: Фонарь comes as a swap card.
	const s = room(['ranger'], 9);
	const g = s.heroes.get(1);
	give(s, g, 'anchor', 'ward');
	const offer = s.rollRelics(g, 2, true);
	assert.equal(offer[0], 'lantern');
	assert.deepEqual(s.relicSwapTargets(g, 'lantern'), ['anchor']);
});

test('a new run after «снова» starts without the last run\'s salt, camp or dropped item', () => {
	const r = room(['ranger', 'witch']);
	const [a, b] = [r.heroes.get(1), r.heroes.get(2)];
	give(r, a, 'salt');
	give(r, b, 'camp');
	r.useSalt(a);
	r.useCamp(b);
	r.removeRelic(a, 'salt', true);
	assert.ok(r.salts.length && r.camps.length && r.relicDrops.length);
	r.finish(false);
	r.toLobby();
	r.start();
	assert.equal(r.time, 0);
	assert.deepEqual([r.salts.length, r.camps.length, r.relicDrops.length], [0, 0, 0]);
	for (const h of r.heroes.values()) assert.equal(r.campMul(h), 1, 'no revive bonus from the old fire');
});

test('an item picked up under an open offer: the cards follow the belt, a stale pick reopens the choice', () => {
	const r = room(['ranger', 'knight']);
	const [a, b] = r.heroes.values();
	b.x = 300;
	give(r, a, 'cloak');
	give(r, b, 'tuning');
	a.offer = [r.relicCard(a, 'salt'), r.relicCard(a, 'totem')];
	assert.ok(!a.offer[1].swap, 'the totem fits now');
	// The ally drops Камертон at the hero's feet: the belt fills while the offer is open.
	r.removeRelic(b, 'tuning', true);
	r.relicDrops[0].x = a.x; r.relicDrops[0].y = a.y;
	sent.length = 0;
	r.updateRelicDrops();
	assert.ok(a.relics.has('tuning') && a.relics.size === 2);
	const lvl = sent.filter(([pid, m]) => pid === 1 && m.t === 'lvl').at(-1)?.[1];
	assert.ok(lvl?.choices, 'a fresh offer is sent');
	assert.deepEqual(lvl.choices.find((c) => c.id === 'totem').swap.map((x) => x.id), ['cloak', 'tuning'], 'the totem now asks what to replace');
	// A pick without a drop is refused, and the open offer is sent again instead of leaving the panel hidden.
	sent.length = 0;
	const i = a.offer.findIndex((c) => c.id === 'totem');
	r.handle(1, { t: 'pick', i, offerEpoch: a.offerEpoch });
	assert.ok(!a.relics.has('totem'));
	assert.ok(sent.some(([pid, m]) => pid === 1 && m.t === 'lvl' && m.choices?.length), 'the choice is open again');
	r.handle(1, { t: 'pick', i, drop: 'tuning', offerEpoch: a.offerEpoch });
	assert.ok(a.relics.has('totem') && !a.relics.has('tuning'));
});

test('Подбор Оберега союзника обновляет открытую карточку Противовеса', () => {
	const r = room(['ranger', 'knight']);
	const [hero, ally] = r.heroes.values();
	give(r, ally, 'ward');
	hero.offer = [{ kind: 'passive', id: 'counterweight', level: 1 }];
	r.sendOffer(hero);
	const initialEpoch = hero.offerEpoch;
	r.removeRelic(ally, 'ward', true);
	sent.length = 0;
	r.updateRelicDrops();
	assert.ok(hero.relics.has('ward'));
	const currentOffer = () => sent.findLast(([pid, m]) => pid === hero.pid && m.t === 'lvl')?.[1];
	const updated = currentOffer();
	assert.ok(updated, 'герой сразу получил обновлённую карточку');
	assert.deepEqual(updated.choices[0].synHint, { withName: 'Оберег', desc: 'блок усиливает следующее попадание на 55%' });
	assert.notEqual(updated.offerEpoch, initialEpoch);
	sent.length = 0;
	r.resync(hero.pid);
	assert.deepEqual(currentOffer(), updated);
});

test('Оберег: two ward duos share one shield with one refill timer; «Эхо» adds no charge to the item shield', () => {
	const r = room(['ranger']);
	const h = r.heroes.get(1);
	give(r, h, 'ward');
	h.weapons.set('phalanx', { lvl: 1, t: 0 });
	h.weapons.set('riposte', { lvl: 1, t: 0 });
	run(r, 0.2);
	const L = DUOS[r.wardDuo(h)].levels[0];
	assert.equal(h.wardMax, L.charges);
	h.ward = 0;
	run(r, L.cd * h.mods.cdMul + 0.1);
	assert.equal(h.ward, 1, 'one charge per refill, not one per duo');
	// The item alone, then the awakened item, with «Эхо».
	const s = room(['ranger']);
	const g = s.heroes.get(1);
	g.passives.set('echo', 1);
	s.recalcMods(g);
	assert.ok(g.mods.amount >= 1);
	give(s, g, 'ward');
	run(s, 0.2);
	assert.equal(g.wardMax, RELIC_WARD.charges, 'Оберег keeps 1');
	g.relics.delete('ward');
	g.relics.add('bastion');
	run(s, 0.2);
	assert.equal(g.wardMax, RELIC_BASTION.charges, 'Бастион keeps 2');
});

test('Оберег: a second ward duo in an earlier slot takes over the shield with its running recharge', () => {
	const r = room(['ranger']);
	const h = r.heroes.get(1);
	h.verb.off = true; // #232: no hero verb or shield in the way
	give(r, h, 'ward');
	h.weapons = new Map([['whip', { lvl: 3, t: 0 }], ['spear', { lvl: 3, t: 0 }]]);
	const fuse = (id, a, b) => {
		h.offer = [r.duoCard(h, { id, a, b })];
		r.sendOffer(h);
		r.handle(1, { t: 'pick', i: 0, offerEpoch: h.offerEpoch });
		assert.ok(h.weapons.has(id), `${id} fused`);
	};
	fuse('phalanx', 'spear', 'ward');
	run(r, 0.2);
	assert.equal(r.wardDuo(h), 'phalanx');
	h.ward = 0;
	h.weapons.get('phalanx').t = 5;
	fuse('riposte', 'whip', 'ward');
	assert.equal(r.wardDuo(h), 'riposte', 'the earlier slot owns the shield now');
	const w = h.weapons.get('riposte');
	r.updateWeapon(h, 'riposte', w, dt);
	assert.equal(h.ward, 0, 'no free charges');
	assert.ok(Math.abs(w.t - (5 - dt)) < 1e-6, `the running recharge carries over: ${w.t}`);
});
