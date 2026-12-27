// #342: rule duos (#231 wave 1) have their own place beside MAX_DUOS and a late pull of their partner; trimmed run logs
// keep duo offers. node server/duo-rule-slot-test.js
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { Room } from './game.js';
import { RunStore, trimOffered } from './runlog.js';
import { DUOS, DUO_IDS, EVOS, EVO_BY_WEAPON, MAX_DUOS, MAX_RULE_DUOS, RULE_DUO_PULL_FRAC, isRuleDuo } from '../public/shared/content.js';

function room() {
	const r = new Room('RULE', () => {});
	r.addPlayer(1, 'P1', 'knight');
	r.start();
	r.spawn = () => {};
	const h = r.heroes.get(1);
	h.weapons = new Map();
	h.passives = new Map();
	h.fused = new Set();
	h.recent = new Set();
	h.startWeapon = 'whip';
	return { r, h };
}
const duo = (id) => ({ lvl: 1, t: 0, parts: DUOS[id].parts.map((p) => ({ id: p, lvl: 3, t: 0 })) });
const plain = DUO_IDS.filter((id) => !isRuleDuo(id) && DUOS[id].parts.every((p) => !['sickle', 'traps', 'whip', 'trail'].includes(p)));

// --- the four wave-1 duos are rule duos, the rest are not ---
assert.deepEqual(DUO_IDS.filter(isRuleDuo).sort(), ['firestep', 'icefortress', 'nighthunter', 'thundermarks']);
for (const id of DUO_IDS) assert.equal(isRuleDuo(id), DUOS[id].offerPull === false, `${id}: a rule duo pulls nothing early`);
assert.equal(MAX_DUOS, 2);
assert.equal(MAX_RULE_DUOS, 1);

// --- 7NGRJL: two older duos, Серп 5 + Капканы 5 → «Ночной ловчий» is still offered and fuses ---
{
	const { r, h } = room();
	h.weapons = new Map([[plain[0], duo(plain[0])], [plain[1], duo(plain[1])], ['sickle', { lvl: 5, t: 0 }], ['traps', { lvl: 5, t: 0 }]]);
	assert.equal(r.duoCount(h), 2);
	assert.equal(r.duoSlotOpen(h, plain[2]), false, 'no third older duo');
	assert.equal(r.duoSlotOpen(h, 'nighthunter'), true, 'the rule-duo place is free');
	r.updateCombos(h);
	const ready = h.combos.find((c) => c.ready);
	assert.equal(ready?.id, 'nighthunter', 'the ready pair is found past MAX_DUOS');
	const offer = r.makeChoices(h);
	const card = offer.find((c) => c.kind === 'duo');
	assert.equal(card?.id, 'nighthunter', 'the duo card comes first');
	assert.ok(r.fuseDuo(h, card), 'it fuses');
	assert.equal(r.duoCount(h), 3);
	assert.equal(r.duoCount(h, true), 1);
	assert.equal(r.duoSlotOpen(h, 'firestep'), false, 'one rule duo per player');
}

// --- a rule duo does not take an older duo's place; the card hint and the overclock wait follow each class ---
{
	const { r, h } = room();
	h.weapons = new Map([['firestep', duo('firestep')], [plain[0], duo(plain[0])]]);
	assert.equal(r.duoSlotOpen(h, plain[1]), true, 'one older place left');
	const [a, b] = DUOS[plain[1]].parts;
	h.weapons.set(a, { lvl: 3, t: 0 });
	const hinted = { id: b, kind: 'weapon', level: 1 };
	r.duoHint(h, hinted);
	assert.equal(hinted.duoHint?.id, plain[1], 'an older pair is hinted');
	h.weapons.set(plain[1], duo(plain[1]));
	const none = { id: b, kind: 'weapon', level: 1 };
	r.duoHint(h, none);
	assert.equal(none.duoHint, undefined, 'no hint when that class is full');
	// Both rule-duo parts owned with the rule place taken: Серп 5 overclocks instead of waiting for «Ночной ловчий».
	const { r: r2, h: h2 } = room();
	h2.weapons = new Map([['firestep', duo('firestep')], ['sickle', { lvl: 5, t: 0 }], ['traps', { lvl: 3, t: 0 }]]);
	h2.banned.add('passive:' + EVOS[EVO_BY_WEAPON.sickle].requires); // no evolution to wait for
	assert.ok(r2.ovrList(h2, true).includes('sickle'), 'no wait for a duo that has no place');
	h2.weapons.delete('firestep');
	assert.ok(!r2.ovrList(h2, true).includes('sickle'), 'waits while the rule place is free');
}

// --- late pull: from RULE_DUO_PULL_FRAC of the run an owned part ≥ 3 multiplies its rule-duo partner's card ---
{
	const { r, h } = room();
	h.weapons = new Map([['sickle', { lvl: 3, t: 0 }]]);
	const early = RULE_DUO_PULL_FRAC * r.runLength - 1;
	r.time = early;
	assert.equal(r.ruleDuoPull(h, 'traps'), false, 'not before the late pull');
	r.time = early + 2;
	assert.equal(r.ruleDuoPull(h, 'traps'), true, 'Капканы are pulled by Серп');
	assert.equal(r.ruleDuoPull(h, 'whip'), false, 'only the rule-duo partner');
	assert.equal(r.fitsBuild(h, { id: 'traps', kind: 'weapon' }), false, 'the late pull is not «fits the build»');
	h.weapons.get('sickle').lvl = 2;
	assert.equal(r.ruleDuoPull(h, 'traps'), false, 'the owned part needs level 3');
	h.weapons.get('sickle').lvl = 3;
	h.weapons.get('sickle').imprint = 'x';
	assert.equal(r.ruleDuoPull(h, 'traps'), false, 'an imprint carrier joins no duo');
	delete h.weapons.get('sickle').imprint;
	h.weapons.set('firestep', duo('firestep'));
	assert.equal(r.ruleDuoPull(h, 'traps'), false, 'no pull once the rule place is taken');
	h.weapons.delete('firestep');
	// Offers with Капканы: ~4 % before, ~11 % with the pull.
	const share = (time) => {
		r.time = time;
		let traps = 0;
		for (let k = 0; k < 4000; k++) {
			h.offer = null;
			h.lastOfferNewW = false;
			if (r.makeChoices(h).some((c) => c.id === 'traps' && c.kind === 'weapon')) traps++;
		}
		return traps / 4000;
	};
	const before = share(early), after = share(early + 2);
	assert.ok(after > before * 2, `Капканы offered more often late (${(before * 100).toFixed(1)}% → ${(after * 100).toFixed(1)}%)`);
	// The novelty swap (#18) keeps a late-pulled partner, as it keeps the starting weapon's partner.
	h.recent = new Set(['traps']);
	h.startWeapon = 'sickle'; // Серп + Капканы is a rule duo: no early pull from the starting weapon
	const out = [{ id: 'traps', kind: 'weapon', level: 1 }];
	r.preferNovelWeapons(h, out, new Set(['weapontraps']), [{ id: 'knives', kind: 'weapon', level: 1 }], () => 0);
	assert.equal(out[0].id, 'traps', 'not swapped for an unseen weapon');
	r.time = early;
	r.preferNovelWeapons(h, out, new Set(['weapontraps']), [{ id: 'knives', kind: 'weapon', level: 1 }], () => 0);
	assert.equal(out[0].id, 'knives', 'swapped before the late pull');
}

// --- run log: a trimmed offer list keeps duo cards and rule-duo parts ---
{
	assert.equal(trimOffered('thunderslash,swift4,knives'), 'thunderslash,…');
	assert.equal(trimOffered('sickle3*2,whip~1,area'), 'sickle3*2,…', 'a rule-duo part with its level and rarity');
	assert.equal(trimOffered('area,heal'), null, 'nothing to keep');
	assert.equal(trimOffered('nighthunter2,traps'), 'nighthunter2,traps', 'nothing removed, no mark');
}
test('после поздней обрезки архив хранит предложения связок всем пяти игрокам', (t) => {
	const r = new Room('RLOG', () => {});
	for (let i = 1; i <= 5; i++) r.addPlayer(i, 'P' + i, 'knight');
	r.start();
	for (const p of r.runLog.p.values()) {
		for (let k = 0; k < 150; k++) p.picks.push([k, k, 'pick', 'area', 'passive', 2, 0, 'area2,knives,heal,magnet3']);
		p.picks.push([700, 60, 'pick', 'nighthunter', 'duo', 1, null, 'nighthunter,swift4,knives']);
		p.picks.push([710, 61, 'skip', 'traps,heal,area']);
	}
	const passive = { id: 'area', kind: 'passive', level: 2, rar: 0 };
	for (const h of r.heroes.values()) {
		r.time = 720 + h.pid;
		r.runLog.choice(r, h, 'pick', passive, [
			{ id: 'nighthunter', kind: 'duo', level: 1 }, passive, { id: 'sickle', kind: 'weapon', level: 3, rar: 2 },
		]);
		r.runLog.choice(r, h, 'pick', passive, [passive]);
	}
	const log = r.runLog.build(r, false);
	const dir = mkdtempSync(join(tmpdir(), 'horde-duo-offers-'));
	t.after(() => rmSync(dir, { recursive: true, force: true }));
	const store = new RunStore();
	store.persist(dir);
	store.add(log);
	const reader = new RunStore();
	reader.persist(dir);
	const saved = reader.get(log.id);
	assert.equal(saved.team.length, 5);
	assert.ok(Buffer.byteLength(JSON.stringify(saved)) <= 28 * 1024);
	for (const p of saved.team) {
		assert.ok(p.picks.every((e) => e[e.length - 1] !== 'area2,knives,heal,magnet3'), 'plain lists are dropped');
		assert.deepEqual(p.picks.find((e) => e[3] === 'nighthunter'), [700, 60, 'pick', 'nighthunter', 'duo', 1, null, 'nighthunter,…']);
		assert.deepEqual(p.picks.find((e) => e[2] === 'skip' && e[0] === 710), [710, 61, 'skip', 'traps,…']);
		assert.deepEqual(p.picks.filter((e) => e[4] === 'passive'), [
			[720 + p.pid, p.level, 'pick', 'area', 'passive', 2, 0, 'nighthunter,sickle3*2,…'],
		]);
	}
});
