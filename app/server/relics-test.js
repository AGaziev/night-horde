import { disableEvents } from './test-support/events.js';
// #40 first step: relics — the card in the boss chest, the one-time Totem of salvation. #151 widened the slot to MAX_RELICS items
// (server/items-test.js covers the other items); these checks keep the totem's own rules.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Room } from './game.js';
import { TICK_HZ, CHEST_FLOOR, RELICS, MAX_RELICS, RELIC_TOTEM, PLAYER_IFRAMES, HOSTILE_R, PLAYER_RADIUS } from '../public/shared/content.js';

const dt = 1 / TICK_HZ;
let sent = [];
// Deterministic offers: every room reseeds the shared generator (node:test runs these tests one by one).
let state = 0;
Math.random = () => { state = (Math.imul(state, 1664525) + 1013904223) >>> 0; return state / 2 ** 32; };
function room(heroes = ['ranger'], mode = 'night', seed = 40) {
	sent = [];
	state = seed;
	const r = new Room('RELIC', (pid, msg) => sent.push([pid, msg]));
	r.setMode(mode);
	heroes.forEach((hero, i) => r.addPlayer(i + 1, 'P' + (i + 1), hero));
	r.start();
	r.enemies.length = 0;
	r.time = 400;
	disableEvents(r);
	r.spawn = () => {};
	return r;
}
const lastOffer = (pid = 1) => sent.filter(([p, m]) => p === pid && m.t === 'lvl').at(-1)?.[1];
const lastRel = (pid = 1) => sent.filter(([p, m]) => p === pid && m.t === 'rel').at(-1)?.[1];
const relicIndex = (o) => o.choices.findIndex((c) => c.kind === 'relic');
const pick = (r, pid, i) => r.handle(pid, { t: 'pick', i, offerEpoch: lastOffer(pid).offerEpoch });
// Opens a boss chest as a fresh offer: a skip's xp may already have queued a level-up.
const bossChest = (r, h) => { h.offer = null; h.queue = 0; r.grantOffer(h, false, CHEST_FLOOR.boss, true); };
const totemIndex = (o) => o.choices.findIndex((c) => c.kind === 'relic' && c.id === 'totem');
// #151: a boss chest offers two random items; reopen it until the totem is among them.
const totemChest = (r, h) => {
	for (let i = 0; i < 40; i++) {
		bossChest(r, h);
		if (totemIndex(lastOffer(h.pid)) >= 0) return;
	}
	assert.fail('no totem in 40 boss chests');
};
const totemHero = (r, pid = 1) => {
	const h = r.heroes.get(pid);
	totemChest(r, h);
	pick(r, pid, totemIndex(lastOffer(pid)));
	assert.ok(h.relics.has('totem'));
	h.iframes = 0;
	return h;
};

test('content: the totem is one of the items, numbers in constants', () => {
	assert.ok(RELICS.totem);
	assert.equal(MAX_RELICS, 2);
	assert.ok(RELIC_TOTEM.hpFrac > 0 && RELIC_TOTEM.hpFrac <= 1);
	assert.ok(RELIC_TOTEM.iframes >= PLAYER_IFRAMES);
	assert.match(RELICS.totem.desc, new RegExp(`${Math.round(RELIC_TOTEM.hpFrac * 100)}%`));
});

test('boss chest: two different item cards after a build card, level-ups have none', () => {
	const r = room();
	const h = r.heroes.get(1);
	r.grantOffer(h);
	assert.equal(relicIndex(lastOffer()), -1, 'level-up');
	assert.deepEqual(lastOffer().relicSlots, [0, MAX_RELICS, 0, 1]);
	r.handle(1, { t: 'skip', offerEpoch: lastOffer().offerEpoch });
	bossChest(r, h);
	const o = lastOffer();
	assert.equal(o.spin, 1);
	const items = o.choices.filter((c) => c.kind === 'relic');
	assert.equal(items.length, 2);
	assert.notEqual(items[0].id, items[1].id);
	assert.equal(relicIndex(o), 1, 'slot 1 keeps the build going');
	assert.ok(o.choices.filter((c) => c.kind !== 'relic').length >= 1, 'the chest still offers build progress');
});

test('boss chest: low hp does not hide the relic; a reroll and a forge fallback keep it; a ban cannot touch it', () => {
	const r = room();
	const h = r.heroes.get(1);
	h.hp = 1;
	bossChest(r, h);
	assert.ok(relicIndex(lastOffer()) >= 0);
	r.handle(1, { t: 'reroll', offerEpoch: lastOffer().offerEpoch });
	assert.ok(relicIndex(lastOffer()) >= 0, 'reroll keeps the boss reward');
	const bans = h.bans, offer = h.offer;
	r.handle(1, { t: 'ban', i: relicIndex(lastOffer()), offerEpoch: lastOffer().offerEpoch });
	assert.equal(h.bans, bans, 'a relic cannot be banished');
	assert.equal(h.offer, offer);
});

test('pick: the totem fills a slot, is logged and sent; one totem per run even after it is spent', () => {
	const r = room();
	const h = totemHero(r);
	assert.equal(h.totemTaken, true);
	assert.deepEqual(lastRel().ids, ['totem']);
	assert.ok(r.fx.some((f) => f[0] === 'relic' && f[1] === 1 && f[2] === 'totem'));
	bossChest(r, h);
	assert.equal(totemIndex(lastOffer()), -1, 'the totem is owned');
	assert.deepEqual(lastOffer().relicSlots, [1, MAX_RELICS, 0, 1]);
	r.handle(1, { t: 'skip', offerEpoch: lastOffer().offerEpoch });
	r.hurtPlayer(h, 1e6);
	assert.equal(h.relics.size, 0);
	for (let i = 0; i < 20; i++) {
		bossChest(r, h);
		assert.equal(totemIndex(lastOffer()), -1, 'a spent totem does not come back');
		r.handle(1, { t: 'skip', offerEpoch: lastOffer().offerEpoch });
	}
	const p = r.runLog.build(r, false).team[0];
	assert.deepEqual(p.build.relics, ['totem'], 'the final build keeps the spent relic');
	assert.equal(p.saves.length, 1);
	assert.ok(p.picks.some((e) => e[2] === 'pick' && e[4] === 'relic'));
});

test('decline: another card or skip leaves the slot empty; the next boss chest offers the relic again', () => {
	const r = room();
	const h = r.heroes.get(1);
	bossChest(r, h);
	const o = lastOffer();
	pick(r, 1, relicIndex(o) === 0 ? 1 : 0);
	assert.equal(h.relics.size, 0);
	assert.equal(h.totemTaken, false);
	bossChest(r, h);
	assert.ok(relicIndex(lastOffer()) >= 0);
	r.handle(1, { t: 'skip', offerEpoch: lastOffer().offerEpoch });
	assert.equal(h.relics.size, 0);
	bossChest(r, h);
	assert.ok(relicIndex(lastOffer()) >= 0);
});

test('daily and horde runs offer no relics', () => {
	const r = room();
	r.daily = { id: 'test' };
	bossChest(r, r.heroes.get(1));
	assert.equal(relicIndex(lastOffer()), -1);
	const r2 = room();
	Object.defineProperty(r2, 'isHorde', { value: true });
	assert.equal(r2.rollRelics(r2.heroes.get(1), 2), null);
});

for (const mode of ['night', 'lunch']) test(`totem: a lethal hit is prevented once, the hero stands with the totem hp ${mode}`, () => {
	const r = room(['ranger'], mode);
	const h = totemHero(r);
	const downs = r.fx.filter((f) => f[0] === 'down').length;
	r.hurtPlayer(h, 1e6, 'probe');
	assert.equal(h.st, 0);
	assert.equal(h.hp, Math.max(1, Math.round(h.maxHp * RELIC_TOTEM.hpFrac)));
	assert.ok(h.iframes >= RELIC_TOTEM.iframes);
	assert.equal(h.relics.has('totem'), false);
	assert.deepEqual(lastRel().ids, []);
	assert.equal(r.fx.filter((f) => f[0] === 'down').length, downs);
	assert.ok(r.fx.some((f) => f[0] === 'save' && f[1] === 1));
	// Solo: the run goes on.
	assert.equal(r.checkAllDown(), false);
	assert.equal(r.state, 'play');
	// No second save: the next lethal hit downs the hero.
	h.iframes = 0;
	r.hurtPlayer(h, 1e6, 'probe');
	assert.equal(h.st, 1);
	assert.equal(r.fx.filter((f) => f[0] === 'save').length, 1);
	const p = r.runLog.build(r, false).team[0];
	assert.equal(p.saves.length, 1);
	assert.equal(p.downs.length, 1, 'only the second hit is a down');
});

test('totem: a non-lethal hit does not spend it; without a totem a lethal hit downs as before', () => {
	const r = room(['ranger', 'witch']);
	const h = totemHero(r);
	r.hurtPlayer(h, 1, 'probe');
	assert.ok(h.relics.has('totem'));
	const b = r.heroes.get(2);
	b.iframes = 0;
	r.hurtPlayer(b, 1e6, 'probe');
	assert.equal(b.st, 1);
	assert.equal(b.hp, 0);
});

test('totem: two lethal contacts in one tick — one save, the second is blocked', () => {
	const r = room();
	const h = totemHero(r);
	h.x = h.y = 0;
	r.time = 500;
	const radius = HOSTILE_R + PLAYER_RADIUS;
	const shot = (id, at) => ({ id, x: h.x - radius - 512 * (at - r.time), y: 0, vx: 512, vy: 0, life: 1, dmg: 1e6, from: 'race' });
	r.hostile = [shot(801, r.time + 0.005), shot(802, r.time + 0.010)];
	r.tick(dt);
	assert.equal(h.st, 0);
	assert.equal(h.relics.size, 0);
	assert.equal(r.fx.filter((f) => f[0] === 'save').length, 1);
	assert.ok(h.hp > 0);
});

test('co-op: a saved hero is not downed and needs no revive; an ordinary down still revives', () => {
	const r = room(['ranger', 'witch']);
	const [a, b] = [r.heroes.get(1), r.heroes.get(2)];
	a.x = b.x = a.y = b.y = 0;
	totemHero(r, 1);
	r.hurtPlayer(a, 1e6);
	assert.equal(a.st, 0);
	for (let i = 0; i < TICK_HZ; i++) r.updateRevive(dt);
	assert.equal(b.revives, 0);
	b.iframes = 0;
	r.hurtPlayer(b, 1e6);
	assert.equal(b.st, 1);
	for (let i = 0; i < 20 * TICK_HZ && b.st === 1; i++) r.updateRevive(dt);
	assert.equal(b.st, 0, 'revive still works');
	assert.equal(a.revives, 1);
});

test('reconnect: going offline downs without spending the totem; resync sends it back', () => {
	const r = room(['ranger', 'witch']);
	const h = totemHero(r);
	r.setOffline(1, true);
	assert.equal(h.st, 1);
	assert.ok(h.relics.has('totem'));
	r.setOffline(1, false);
	sent.length = 0;
	r.resync(1);
	assert.deepEqual(lastRel().ids, ['totem']);
});
