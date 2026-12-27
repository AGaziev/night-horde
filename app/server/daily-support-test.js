import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Room } from './game.js';
import { PASSIVES, RELIC_AWAKEN, RELIC_AWAKEN_LEVEL, WEAPONS, xpForNext } from '../public/shared/content.js';
import { dailyFor } from '../public/shared/daily.js';
import { SnapshotDecoder } from '../public/js/snapshot-codec.js';

const dt = 1 / 30;
function scene() {
	const frames = [], messages = [], r = new Room('DAILY-SUPPORT', (pid, msg, json) => {
		messages.push(msg); if (pid === 1 && json) frames.push(JSON.parse(json));
	});
	r.setMode('lunch');
	for (let pid = 1; pid <= 2; pid++) r.addPlayer(pid, `P${pid}`, 'ranger');
	r.handle(1, { t: 'daily', enabled: true });
	let day = Date.UTC(2026, 10, 14); while (dailyFor(day).id !== 'swarm') day += 86_400_000;
	r.lockDaily(day); r.start();
	const [h, donor] = r.heroes.values();
	for (const p of [h, donor]) { p.x = p.y = 0; p.weapons.clear(); p.verb.off = true; }
	return { r, h, donor, frames, messages };
}
function pick(r, h, card) {
	h.offer = [card]; r.sendOffer(h);
	r.handle(h.pid, { t: 'pick', i: 0, offerEpoch: h.offerEpoch });
}

for (const age of [7.99, 8]) test(`Swarm v5: native fusion grant, gift at age ${age}, wire and saved support stay together`, () => {
	const { r, h, donor, frames, messages } = scene();
	r.time = r.swarm.cohorts[0].at + 1;
	const daily = structuredClone(r.daily), birth = r.time;
	// #357: Оберег is an item (a catalyst at ITEM_LEVEL), Бастион its awakening; neither sits in the weapon slots.
	assert.ok(r.takeRelic(h, 'ward')); h.weapons = new Map([['aura', { lvl: 3, t: 0 }]]); r.updateCombos(h);
	r.updateRelics(h, dt); assert.equal(h.ward, 1); r.hurtPlayer(h, 10); h.iframes = 0;
	assert.equal(h.ward, 0, 'the item charge is spent, so the hero can take a gift');
	const [req, awakened] = RELIC_AWAKEN.ward;
	assert.ok(r.takeRelic(donor, 'ward')); donor.passives.set(req, RELIC_AWAKEN_LEVEL);
	assert.equal(r.readyEvo(donor), awakened);
	pick(r, donor, r.evoCard(donor, awakened));
	assert.ok(donor.relics.has('bastion') && !donor.relics.has('ward') && !donor.weapons.size);
	r.updateRelics(donor, dt); r.hurtPlayer(donor, 10);
	assert.equal(h.sharedWard?.grantedAt, birth); assert.equal(h.sharedWard?.until, birth + 8);
	// The Противовес card on top of a ward item: the synergy hint must not read the old Ward weapon.
	const brace = { id: 'counterweight', kind: 'passive', name: PASSIVES.counterweight.name, level: 1 };
	r.waveHints(h, brace);
	assert.deepEqual(brace.synHint, { withName: 'Оберег', desc: 'блок усиливает следующее попадание на 55%' });
	r.grantOffer(h);
	const offer = messages.findLast(m => m.t === 'lvl' && m.choices.some(c => c.id === 'dome'));
	assert.ok(offer, 'production grant offers the ready III+III Dome');
	r.handle(h.pid, { t: 'pick', i: offer.choices.findIndex(c => c.id === 'dome'), offerEpoch: offer.offerEpoch });
	assert.deepEqual([...h.weapons.keys()], ['dome']); assert.ok(h.relics.has('ward')); assert.equal(h.ward, 0, 'no free charge');
	const expected = r.snapshot(), decoded = new SnapshotDecoder().decode(frames.at(-1));
	assert.deepEqual(decoded.wardGift, [[h.pid, birth + 8]]);
	assert.deepEqual(decoded.support, expected.support); assert.deepEqual(decoded.swarm, expected.swarm);
	// The Dome takes over the item shield with its running recharge: no own charge before the gift ends.
	r.updateWeapon(h, 'dome', h.weapons.get('dome'), dt);
	assert.equal(h.ward, 0); assert.ok(h.weapons.get('dome').t > 8); h.iframes = 0;
	const hp = h.hp;
	const blocked = donor.support.blocked;
	r.time = birth + age; r.hurtPlayer(h, 10, 'daily-contact', r.time);
	assert.equal(h.ward, 0); assert.equal(h.sharedWard, null);
	assert.ok(age < 8 ? h.hp === hp : h.hp < hp, `the gift holds the hit at ${age} s only`);
	assert.equal(donor.support.blocked - blocked, age < 8 ? 10 : 0);
	assert.deepEqual(r.daily, daily); r.finish(true, 1);
	assert.deepEqual(r.lastLog.daily, daily); assert.deepEqual(r.overMsg.card.daily, daily);
	for (const p of r.lastLog.team) assert.deepEqual(p.support, r.overMsg.card.players.find(row => row.pid === p.pid).support);
	assert.deepEqual(r.lastLog.team[0].build.weapons, ['dome1']);
	assert.ok(r.overMsg.stats.every(row => row.ach === null && row.tot === undefined));
});

test('Swarm resolution and the support interval both run in the native boundary tick', () => {
	const { r, h, donor } = scene(), cohort = r.swarm.cohorts[0];
	r.time = cohort.at; r.updatePeaks([h, donor]);
	const enemies = r.enemies.filter(e => e.swarmCohort === cohort);
	assert.ok(enemies.length > 0);
	for (const e of enemies.slice(0, Math.ceil(enemies.length * .7))) r.killEnemy(e, h);
	assert.ok(cohort.killed * 10 >= cohort.spawned * 7);
	r.enemies = []; r.gems = []; r.items = []; r.time = cohort.end - dt;
	const e = r.spawnEnemy('ghoul', [h, donor], 1);
	Object.assign(e, { x: 200, y: 0, hp: 1e6, maxHp: 1e6, speed: 20, dmg: 0 });
	r.freeze(e, 2, donor); r.controlCredited.add(e);
	h.xp = donor.xp = 0;
	const reward = xpForNext(h.level, 2) * .15;
	r.tick(dt);
	assert.equal(cohort.resolved, true); assert.equal(cohort.success, true);
	assert.equal(h.xp, reward); assert.equal(donor.xp, reward);
	assert.equal(h.support.control, 0); assert.equal(donor.support.control, dt);
	const snap = r.snapshot();
	assert.equal(snap.swarmResult.success, true);
	assert.equal(snap.support.find(row => row[0] === donor.pid)[4], 0, 'sub-tenth credit is only rounded for display');
});

test('Оберег и Противовес показывают сочетание только владельцу и усиливают физическое попадание один раз', () => {
	const { r, h, donor } = scene();
	const brace = { id: 'counterweight', kind: 'passive', level: 1 };
	assert.equal(r.rollRelics(donor, 2, true), null, 'в Испытании дня даже сундук босса не предлагает предметы');
	assert.ok(r.takeRelic(donor, 'ward'));
	r.waveHints(h, brace);
	assert.equal(brace.synHint, undefined);
	assert.equal(r.relicCard(h, 'ward').synHint, undefined);

	pick(r, h, { ...brace, name: PASSIVES.counterweight.name });
	const ward = r.relicCard(h, 'ward');
	assert.deepEqual(ward.synHint, { withName: 'Противовес', desc: 'блок усиливает следующее попадание на 55%' });
	pick(r, h, ward);
	assert.ok(h.relics.has('ward') && !h.weapons.has('ward'));
	r.updateRelics(h, dt);
	r.hurtPlayer(h, 10);
	assert.equal(h.blockCharge, 1);
	const target = r.spawnEnemy('ghoul', [h], 1);
	target.hp = target.maxHp = 100;
	const hit = () => r.hurtEnemy(target, 20, h, { weapon: 'knives', tags: WEAPONS.knives.tags });
	assert.equal(hit(), 31);
	assert.equal(hit(), 20);
});
