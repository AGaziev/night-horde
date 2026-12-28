import { disableEvents } from './test-support/events.js';
// #151 items, wave 1: item slots (3, one active), Камертон and Теневой якорь moved out of the weapon pool, new items
// (Дымовая шашка, Боевой рог, Каменная накидка), catalyst duos, the `use` message, run logs.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Room } from './game.js';
import {
	TICK_HZ, CHEST_FLOOR, RELICS, RELIC_IDS, MAX_RELICS, MAX_ACTIVE_RELICS, WEAPONS, WEAPON_IDS, ITEM_ATTACKS, ITEM_LEVEL,
	RELIC_ANCHOR, RELIC_SMOKE, RELIC_HORN, RELIC_CLOAK, DUO_BY_PAIR, duoKey, MAX_WEAPONS, partDef, PLAYER_IFRAMES,
	RELIC_PARTY, PASSIVES,
} from '../public/shared/content.js';

const dt = 1 / TICK_HZ;
let sent = [];
let state = 0;
Math.random = () => { state = (Math.imul(state, 1664525) + 1013904223) >>> 0; return state / 2 ** 32; };
function room(heroes = ['ranger'], seed = 151, mode = null) {
	sent = [];
	state = seed;
	const r = new Room('ITEMS', (pid, msg) => sent.push([pid, msg]));
	heroes.forEach((hero, i) => r.addPlayer(i + 1, 'P' + (i + 1), hero));
	if (mode) assert.ok(r.setMode(mode));
	r.start();
	r.enemies.length = 0;
	r.time = 400;
	disableEvents(r);
	r.spawn = () => {};
	for (const h of r.heroes.values()) { h.x = h.y = 0; h.iframes = 0; }
	return r;
}
function foe(r, x, y, type = 'ghoul', hp = 1e6) {
	const e = r.spawnEnemy(type, [...r.heroes.values()], 1);
	Object.assign(e, { x, y, hp, maxHp: hp, dmg: 0 });
	r.rebuildGrid();
	return e;
}
const lastOffer = (pid = 1) => sent.filter(([p, m]) => p === pid && m.t === 'lvl').at(-1)?.[1];
const lastRel = (pid = 1) => sent.filter(([p, m]) => p === pid && m.t === 'rel').at(-1)?.[1];
const give = (r, h, ...ids) => { for (const id of ids) assert.ok(r.takeRelic(h, id), id); };

test('content: items, three of the pool active, the moved weapons left the weapon pool but keep their attacks', () => {
	assert.deepEqual([...RELIC_IDS].sort(), ['anchor', 'bastion', 'beacon', 'camp', 'cloak', 'horn', 'lantern', 'salt', 'smoke', 'totem', 'tuning', 'ward']);
	assert.deepEqual(RELIC_IDS.filter((id) => RELICS[id].type === 'active').sort(), ['anchor', 'beacon', 'camp', 'horn', 'lantern', 'salt', 'smoke']);
	assert.equal(MAX_RELICS, 2);
	assert.equal(MAX_ACTIVE_RELICS, 1);
	for (const id of ['tuning', 'anchor', 'ward', 'lantern']) {
		assert.ok(!WEAPONS[id] && !WEAPON_IDS.includes(id), `${id} is not a weapon`);
		assert.ok(ITEM_ATTACKS[id].levels[ITEM_LEVEL - 1], id);
		assert.equal(partDef(id), ITEM_ATTACKS[id]);
	}
	for (const id of RELIC_IDS) if (RELICS[id].type === 'active') assert.ok(RELICS[id].cd > 0, id);
	assert.equal(WEAPON_IDS.length, 14);
});

test('offers: no weapon card for Камертон or Теневой якорь in a hundred offers', () => {
	const r = room();
	const h = r.heroes.get(1);
	for (let i = 0; i < 100; i++) {
		for (const c of r.makeChoices(h)) assert.ok(!(c.kind === 'weapon' && ITEM_ATTACKS[c.id]), c.id);
	}
});

test('elite chest: an item card by chance (luck), never on level-ups', () => {
	const r = room();
	const h = r.heroes.get(1);
	h.mods.luck = -1;
	for (let i = 0; i < 10; i++) {
		r.grantOffer(h, true, CHEST_FLOOR.elite, false, true);
		assert.ok(!h.offer.some((c) => c.kind === 'relic'), 'chance 0');
		h.offer = null; h.queue = 0;
	}
	h.mods.luck = 100;
	r.grantOffer(h, true, CHEST_FLOOR.elite, false, true);
	assert.equal(h.offer.filter((c) => c.kind === 'relic').length, 1);
	assert.equal(h.offer.findIndex((c) => c.kind === 'relic'), h.offer.length - 1);
	h.offer = null; h.queue = 0;
	r.grantOffer(h);
	assert.ok(!h.offer.some((c) => c.kind === 'relic'), 'level-up');
});

test('slots: two items, one active at most; full slots and an owned active item shape the offers', () => {
	const r = room();
	const h = r.heroes.get(1);
	give(r, h, 'anchor');
	assert.equal(r.takeRelic(h, 'smoke'), false, 'second active');
	for (let i = 0; i < 20; i++) {
		assert.ok(!(r.rollRelics(h, 2) ?? []).some((id) => RELICS[id].type === 'active'));
	}
	give(r, h, 'tuning');
	assert.equal(h.relics.size, MAX_RELICS);
	assert.equal(r.takeRelic(h, 'totem'), false, 'slots full');
	assert.equal(r.rollRelics(h, 2), null, 'an elite chest only fills a free place');
	h.offer = null; h.queue = 0;
	// #151 wave 2: a boss chest offers items that replace one in the belt (an active item only the active one).
	r.grantOffer(h, false, CHEST_FLOOR.boss, true);
	const cards = h.offer.filter((c) => c.kind === 'relic');
	assert.ok(cards.length > 0, 'swap cards');
	for (const c of cards) assert.deepEqual(c.swap.map((x) => x.id), [RELICS[c.id].type === 'active' ? 'anchor' : 'tuning'], c.id);
	assert.deepEqual(lastOffer().relicSlots, [2, MAX_RELICS, 1, MAX_ACTIVE_RELICS]);
});

test('boss chest: pick an item card, it lands in the slot and the message `rel`', () => {
	const r = room();
	const h = r.heroes.get(1);
	r.grantOffer(h, false, CHEST_FLOOR.boss, true);
	const o = lastOffer();
	const i = o.choices.findIndex((c) => c.kind === 'relic');
	const id = o.choices[i].id;
	assert.equal(o.choices[i].type, RELICS[id].type);
	r.handle(1, { t: 'pick', i, offerEpoch: o.offerEpoch });
	assert.ok(h.relics.has(id));
	assert.deepEqual(lastRel().ids, [id]);
});

test('anchor: the throw pulls ordinary enemies into a point and roots them; bosses stay; cooldown and refusals', () => {
	const r = room(['ranger', 'witch']);
	const h = r.heroes.get(1);
	give(r, h, 'anchor');
	const near = [foe(r, 180, 0), foe(r, 180, 100), foe(r, 250, 40), foe(r, 120, 60)];
	const boss = foe(r, 200, -100, 'brood');
	const spread = () => { const cx = near.reduce((a, e) => a + e.x, 0) / near.length, cy = near.reduce((a, e) => a + e.y, 0) / near.length;
		return near.reduce((a, e) => a + Math.hypot(e.x - cx, e.y - cy), 0); };
	const before = spread();
	const bossAt = [boss.x, boss.y];
	r.handle(1, { t: 'use' });
	assert.equal(h.relicUses.anchor, 1);
	const after = spread();
	assert.ok(after < before * 0.3, `pulled together: ${before} → ${after}`);
	assert.ok(near.every((e) => e.rootT > r.time), 'rooted');
	assert.deepEqual([boss.x, boss.y], bossAt, 'a boss is not pulled');
	assert.ok(near.every((e) => e.hp < e.maxHp), 'damaged');
	assert.equal(lastRel().ready.anchor, r.time + RELIC_ANCHOR.cd);
	// Cooldown, then a downed / choosing / paused hero cannot use it.
	r.handle(1, { t: 'use' });
	assert.equal(h.relicUses.anchor, 1, 'cooldown');
	r.time += RELIC_ANCHOR.cd;
	h.offer = [{ kind: 'heal' }];
	r.handle(1, { t: 'use' });
	assert.equal(h.relicUses.anchor, 1, 'choosing a card');
	h.offer = null;
	h.st = 1;
	r.handle(1, { t: 'use' });
	assert.equal(h.relicUses.anchor, 1, 'downed');
	h.st = 0;
	r.handle(1, { t: 'use' });
	assert.equal(h.relicUses.anchor, 2);
	// Nothing to throw at: no use, no cooldown.
	const r2 = room();
	const h2 = r2.heroes.get(1);
	give(r2, h2, 'anchor');
	r2.handle(1, { t: 'use' });
	assert.equal(h2.relicUses.anchor ?? 0, 0);
	assert.equal(h2.relicReady.anchor, r2.time);
});

test('anchor: the solo pause blocks the use', () => {
	const r = room();
	const h = r.heroes.get(1);
	give(r, h, 'anchor');
	foe(r, 150, 0);
	r.handle(1, { t: 'pause', v: true });
	r.handle(1, { t: 'use' });
	assert.equal(h.relicUses.anchor ?? 0, 0);
	r.handle(1, { t: 'pause', v: false });
	r.handle(1, { t: 'use' });
	assert.equal(h.relicUses.anchor, 1);
});

for (const [levels, seconds] of [[0, 3], [1, 3.27], [5, 4.35]]) {
	test(`Дымовая шашка в «Обеде»: обычных Песочных часов — ${levels}, дым действует ${seconds} с`, () => {
		const r = room(['ranger'], 558, 'lunch');
		const h = r.heroes.get(1);
		for (let level = 1; level <= levels; level++) {
			const card = { kind: 'passive', id: 'hourglass', level };
			r.setRarity(h, card, 0);
			h.offer = [card];
			r.handle(1, { t: 'pick', i: 0 });
		}
		const smoke = r.relicCard(h, 'smoke');
		h.offer = [smoke];
		r.handle(1, { t: 'pick', i: 0 });
		r.handle(1, { t: 'use' });
		assert.equal(r.smokes[0].t, r.time + seconds);
		assert.equal(r.fx.find(([kind]) => kind === 'smoke')[4], seconds);
		assert.match(smoke.desc, /без Песочных часов.*3 с.*дольше/i);
	});
}

test('Песочные часы упоминают дым в описании и на обычной карте', () => {
	const r = room();
	const card = { kind: 'passive', id: 'hourglass', level: 1 };
	r.setRarity(r.heroes.get(1), card, 0);
	assert.match(card.desc, /\+9%.*дым/);
	assert.match(PASSIVES.hourglass.desc, /дым/);
});

test('smoke: hostile shots die inside the cloud, enemies there are slowed, the hero takes no shot damage', () => {
	const r = room();
	const h = r.heroes.get(1);
	give(r, h, 'smoke');
	h.weapons.clear();
	const e = foe(r, 60, 0);
	r.handle(1, { t: 'use' });
	assert.ok(r.fx.some((f) => f[0] === 'smoke'));
	const hp = h.hp;
	r.hostile = [{ id: 901, x: -400, y: 0, vx: 400, vy: 0, life: 3, dmg: 50, from: 'spitter:shot', bornAt: r.time }];
	for (let i = 0; i < TICK_HZ * 1.5; i++) r.tick(dt);
	assert.equal(h.hp, hp, 'the shot never reached the hero');
	assert.equal(r.hostile.length, 0);
	assert.ok(e.slowT > r.time || e.slow > 0, 'slowed in the cloud');
	// Without smoke the same shot hits.
	const r2 = room();
	const h2 = r2.heroes.get(1);
	h2.weapons.clear();
	const hp2 = h2.hp;
	r2.hostile = [{ id: 902, x: -400, y: 0, vx: 400, vy: 0, life: 3, dmg: 50, from: 'spitter:shot', bornAt: r2.time }];
	for (let i = 0; i < TICK_HZ * 1.5; i++) r2.tick(dt);
	assert.ok(h2.hp < hp2, 'control: the shot hits without smoke');
	// The cloud ends.
	r.time += RELIC_SMOKE.dur + 1;
	r.updateSmokes();
	assert.equal(r.smokes.length, 0);
});

test('дым гасит выстрел Плевуна на входе в облако до попадания в героя', () => {
	for (const smoke of [false, true]) {
		const r = room();
		const h = r.heroes.get(1);
		if (smoke) r.useSmoke(h);
		h.x = 116;
		const e = foe(r, 143, 0, 'spitter');
		r.fireHostile(e, h);
		const shot = r.hostile[0];
		const hp = h.hp;
		r.tick(dt);
		assert.equal(r.hostile.length, 0);
		const end = r.fx.find(f => f[0] === 'epend' && f[1] === shot.id);
		if (smoke) {
			assert.equal(h.hp, hp);
			assert.deepEqual(end.slice(3), [140, 0, 0]);
		} else {
			assert.ok(h.hp < hp);
			assert.deepEqual(end.slice(3), [137, 0, 1]);
		}
	}
});

for (const [name, heroX, endX, hit] of [
	['герой снаружи', 170, 191, true],
	['центр героя на границе', 140, 161, true],
	['край попадания на границе', 119, 140, true],
	['герой за облаком', -190, 140, false],
]) {
	test('быстрый выстрел за один такт — ' + name, () => {
		const r = room();
		const h = r.heroes.get(1);
		r.useSmoke(h);
		h.x = heroX;
		const hp = h.hp;
		r.hostile.push({ id: 901, x: 200, y: 0, vx: -12000, vy: 0, life: 1, dmg: 10, from: 'spitter:shot' });
		r.tick(dt);
		assert.equal(h.hp < hp, hit);
		assert.equal(r.hostile.length, 0);
		const end = r.fx.find(f => f[0] === 'epend' && f[1] === 901);
		assert.deepEqual(end.slice(3), [endX, 0, Number(hit)]);
	});
}

test('из двух облаков отряда выстрел гасит первое по ходу движения', () => {
	const r = room(['ranger', 'witch']);
	const [a, b] = r.heroes.values();
	r.useSmoke(a);
	b.x = 100;
	r.useSmoke(b);
	const hp = [a.hp, b.hp];
	r.hostile.push({ id: 901, x: 260, y: 0, vx: -12000, vy: 0, life: 1, dmg: 10, from: 'spitter:shot' });
	r.tick(dt);
	assert.deepEqual([a.hp, b.hp], hp);
	assert.equal(r.hostile.length, 0);
	const end = r.fx.find(f => f[0] === 'epend' && f[1] === 901);
	assert.deepEqual(end.slice(3), [240, 0, 0]);
});

test('касание границы не гасит вражеский выстрел, нож героя проходит через облако', () => {
	const r = room();
	r.time = 0;
	const h = r.heroes.get(1);
	r.useSmoke(h);
	r.hostile.push({ id: 901, x: -200, y: 140, vx: 12000, vy: 0, life: 1, dmg: 10, from: 'spitter:shot' });
	const knife = r.addProjectile(h, 'knife', 0, 12000, 10, 1, 1, null, 0, { x: -200, y: 0 });
	r.tick(dt);
	assert.equal(r.hostile[0]?.x, 200);
	assert.ok(r.projectiles.includes(knife));
	assert.equal(knife.x, 200);
});

test('horn: allies in range deal more damage for a while and get healed; far allies do not', () => {
	const r = room(['ranger', 'witch', 'knight']);
	const [a, b, c] = [1, 2, 3].map((pid) => r.heroes.get(pid));
	give(r, a, 'horn');
	b.x = 100; c.x = RELIC_HORN.radius + 100;
	b.hp = b.maxHp - 50;
	r.handle(1, { t: 'use' });
	assert.ok(a.hornT > r.time && b.hornT > r.time);
	assert.ok(!(c.hornT > r.time), 'out of range');
	assert.equal(b.hp, b.maxHp - 50 + RELIC_HORN.heal);
	const hit = (h) => { const e = foe(r, 500, 500); const hp0 = e.hp; r.hurtEnemy(e, 100, h, { weapon: 'bolt', tags: ['proj'] }); return hp0 - e.hp; };
	const boosted = hit(b), plain = hit(c);
	assert.ok(Math.abs(boosted / plain - RELIC_HORN.mul) < 0.02, `${boosted} vs ${plain}`);
	r.time += RELIC_HORN.dur + 0.1;
	assert.ok(Math.abs(hit(b) / plain - 1) < 0.02, 'the horn wears off');
});

test('cloak: swallows one hit every RELIC_CLOAK.cd seconds', () => {
	const r = room();
	const h = r.heroes.get(1);
	give(r, h, 'cloak');
	const hp = h.hp;
	r.hurtPlayer(h, 30, 'brute');
	assert.equal(h.hp, hp, 'first hit blocked');
	assert.equal(h.iframes, PLAYER_IFRAMES);
	h.iframes = 0;
	r.hurtPlayer(h, 30, 'brute');
	assert.ok(h.hp < hp, 'second hit within the cooldown lands');
	const after = h.hp;
	r.time += RELIC_CLOAK.cd;
	h.iframes = 0;
	r.hurtPlayer(h, 30, 'brute');
	assert.equal(h.hp, after, 'blocks again after the cooldown');
});

test('tuning: the passive item waves on its own, marks resonance and keeps its damage source', () => {
	const r = room();
	const h = r.heroes.get(1);
	h.weapons.clear();
	give(r, h, 'tuning');
	const e = foe(r, 80, 0);
	for (let i = 0; i < TICK_HZ * 3; i++) r.tick(dt);
	assert.ok(e.hp < e.maxHp);
	assert.ok(h.dmgBy.tuning > 0);
	assert.ok(e.resonanceT > r.time - 3);
});

test('catalyst: Призма 3 + Камертон in the slots fuse into Спектральный резонатор I; the item stays', () => {
	const r = room();
	const h = r.heroes.get(1);
	h.weapons = new Map([['knives', { lvl: 2, t: 0 }], ['prism', { lvl: 3, t: 0 }]]);
	give(r, h, 'tuning');
	r.updateCombos(h);
	const combo = h.combos.find((c) => c.id === 'spectral');
	assert.ok(combo?.ready, 'ready with an item');
	const card = r.duoCard(h, combo);
	assert.equal(card.level, 1, `3 + item (${ITEM_LEVEL}) = I`);
	assert.deepEqual(card.items, ['tuning']);
	h.offer = [card];
	r.handle(1, { t: 'pick', i: 0 });
	assert.ok(h.weapons.has('spectral') && !h.weapons.has('prism'));
	assert.deepEqual([...h.weapons.keys()], ['knives', 'spectral'], 'the duo keeps the weapon slot');
	assert.ok(h.relics.has('tuning'), 'the catalyst stays');
	assert.ok(h.fused.has('prism') && !h.fused.has('tuning'));
	// The duo attacks.
	const e = foe(r, 150, 0);
	for (let i = 0; i < TICK_HZ * 3; i++) r.tick(dt);
	assert.ok(h.dmgBy.spectral > 0);
	assert.ok(e.hp < e.maxHp);
	// A weapon card shows the item as a duo partner.
	const r2 = room();
	const h2 = r2.heroes.get(1);
	give(r2, h2, 'anchor');
	const c = { id: 'traps', kind: 'weapon', level: 1 };
	r2.duoHint(h2, c);
	assert.equal(c.duoHint?.id, DUO_BY_PAIR[duoKey('anchor', 'traps')]);
	assert.equal(c.duoHint.item, 1);
});

test('catalyst: two items make Гравитационный звон only with a free weapon slot', () => {
	const r = room();
	const h = r.heroes.get(1);
	give(r, h, 'tuning', 'anchor');
	r.updateCombos(h);
	const combo = h.combos.find((c) => c.id === 'gravitybell');
	assert.ok(combo?.ready);
	assert.equal(r.duoCard(h, combo).level, 1, 'item + item at ITEM_LEVEL 3 = I');
	h.offer = [r.duoCard(h, combo)];
	r.handle(1, { t: 'pick', i: 0 });
	assert.ok(h.weapons.has('gravitybell'));
	assert.equal(h.weapons.size, 2, 'start weapon + the new duo');
	const r2 = room();
	const h2 = r2.heroes.get(1);
	h2.weapons = new Map(['bolt', 'whip', 'knives', 'orbit', 'aura', 'flask'].map((id) => [id, { lvl: 1, t: 0 }]));
	assert.equal(h2.weapons.size, MAX_WEAPONS);
	give(r2, h2, 'tuning', 'anchor');
	r2.updateCombos(h2);
	assert.ok(!h2.combos.some((c) => c.id === 'gravitybell'), 'no free weapon slot');
});

test('reconnect and run log: resync sends the items with the cooldown; the log has uses and a summary line', () => {
	const r = room(['ranger', 'witch']);
	const h = r.heroes.get(1);
	give(r, h, 'horn', 'cloak');
	r.handle(1, { t: 'use' });
	sent.length = 0;
	r.resync(1);
	const rel = lastRel();
	assert.deepEqual(rel.ids, ['horn', 'cloak']);
	assert.equal(rel.ready.horn, r.time + RELIC_HORN.cd);
	const log = r.runLog.build(r, false);
	const p = log.team[0];
	assert.deepEqual(p.build.relics, ['horn', 'cloak']);
	assert.deepEqual(p.uses, { horn: 1 });
	assert.ok(log.summary.some((line) => /предметы: Боевой рог ×1, Каменная накидка/.test(line)), log.summary.join('\n'));
});

test('daily and horde: no items', () => {
	const r = room();
	r.daily = { id: 'test' };
	assert.equal(r.rollRelics(r.heroes.get(1), 2), null);
	r.daily = null;
	Object.defineProperty(r, 'isHorde', { value: true });
	assert.equal(r.canRollRelic(r.heroes.get(1)), false);
});

test('«Трофей отряда»: in a party of 3+ the boss chest items go to one hero (fewest items, then least damage); pairs keep them', () => {
	const killBoss = (r) => {
		const e = foe(r, 300, 0, 'brood');
		r.bosses.push(e); // a scheduled boss: its death opens the boss chest
		r.killEnemy(e, r.heroes.get(1));
	};
	const relicCards = (h) => (h.offer ?? []).filter((c) => c.kind === 'relic');
	const r = room(['ranger', 'witch', 'knight'], 151, 'lunch');
	const [a, b, c] = [1, 2, 3].map((pid) => r.heroes.get(pid));
	give(r, a, 'cloak');
	b.dmg = 5000; c.dmg = 100;
	killBoss(r);
	assert.ok(r.fx.some((f) => f[0] === 'trophy' && f[1] === 3), 'the hero with fewer items and less damage');
	assert.equal(relicCards(c).length, 2);
	assert.ok(relicCards(c).every((x) => x.trophy === 1));
	assert.equal(relicCards(a).length, 0);
	assert.equal(relicCards(b).length, 0);
	assert.ok(a.offer.length && b.offer.length, 'the others still open a boss chest');
	// A pair: both heroes get their own item cards, no trophy.
	const r2 = room(['ranger', 'witch'], 151, 'lunch');
	killBoss(r2);
	for (const h of r2.heroes.values()) assert.equal(relicCards(h).length, 2);
	assert.ok(!r2.fx.some((f) => f[0] === 'trophy'));
	// The elite chest of a big party: only the opener may see an item.
	const r3 = room(['ranger', 'witch', 'knight']);
	for (const h of r3.heroes.values()) h.mods.luck = 100;
	const opener = r3.heroes.get(2);
	for (const h of r3.heroes.values()) r3.grantOffer(h, h === opener, CHEST_FLOOR.elite, false, h === opener || !r3.bigParty());
	assert.equal(relicCards(opener).length, 1);
	assert.equal(relicCards(r3.heroes.get(1)).length + relicCards(r3.heroes.get(3)).length, 0);
});

test('«Трофей отряда» in «Полная ночь»: a party of 3+ gets the trophy every RELIC_PARTY.every.night-th boss; pairs keep every chest', () => {
	const killBoss = (r) => {
		const e = foe(r, 300, 0, 'brood');
		r.bosses.push(e);
		r.killEnemy(e, r.heroes.get(1));
		const cards = [...r.heroes.values()].map((h) => (h.offer ?? []).filter((c) => c.kind === 'relic').length);
		const trophy = r.fx.filter((f) => f[0] === 'trophy').length;
		for (const h of r.heroes.values()) { h.offer = null; h.trophyQueue.length = 0; }
		r.fx.length = 0;
		return { items: cards.reduce((a, n) => a + n, 0), trophy };
	};
	const r = room(['ranger', 'witch', 'knight', 'mage'], 151, 'night');
	const night = [1, 2, 3, 4].map(() => killBoss(r));
	// #151 wave 2: every.night went 2 → 1 (Оберег and Фонарь left the weapon pool), the rule itself stays.
	const every = RELIC_PARTY.every.night;
	const due = [1, 2, 3, 4].map((n) => (n % every === 0 ? 1 : 0));
	assert.deepEqual(night.map((x) => x.trophy), due, `trophy fx from every ${every}-th boss`);
	assert.deepEqual(night.map((x) => x.items), due.map((d) => d * 2), 'the other boss chests bring no item cards');
	const lunch = room(['ranger', 'witch', 'knight'], 151, 'lunch');
	assert.deepEqual([1, 2].map(() => killBoss(lunch).trophy), [1, 1], '«Обед» keeps the trophy on every boss');
	const pair = room(['ranger', 'witch'], 151, 'night');
	assert.deepEqual([1, 2].map(() => killBoss(pair).items), [4, 4], 'a night pair keeps its own item cards');
});

test('key F: a living hero applies the active item; with nothing to apply F falls through to «К себе» (#129)', async () => {
	const handlers = {};
	const saved = globalThis.addEventListener;
	globalThis.addEventListener = (type, fn) => { (handlers[type] ??= []).push(fn); };
	try {
		const { Input } = await import('../public/js/input.js');
		const input = new Input({ addEventListener() {} }, { firstElementChild: {}, style: {} });
		input.enabled = true;
		const calls = [];
		let usable = true;
		input.onUse = () => { calls.push('use'); return usable; };
		input.onReturnCamera = () => calls.push('camera');
		const press = () => {
			let prevented = false;
			for (const fn of handlers.keydown) fn({ code: 'KeyF', repeat: false, target: {}, preventDefault() { prevented = true; } });
			return prevented;
		};
		assert.equal(press(), true);
		assert.deepEqual(calls, ['use'], 'alive with an item: the item, not the camera');
		usable = false;
		calls.length = 0;
		press();
		assert.deepEqual(calls, ['use', 'camera'], 'downed (nothing to apply): «К себе»');
	} finally {
		globalThis.addEventListener = saved;
	}
});
