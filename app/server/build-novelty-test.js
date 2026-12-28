import { disableEvents } from './test-support/events.js';
// #18: soft novelty — a new-weapon card repeating the player's last two runs may give way to another new weapon.
// The favourite stays available: it is only swapped with NOVELTY.swap probability and only for an unseen alternative.
// node server/build-novelty-test.js
import assert from 'node:assert/strict';
import { Room, NOVELTY } from './game.js';
import { runStore, RunStore } from './runlog.js';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { WEAPONS, DUOS, EVOS, DUO_BY_PAIR, duoKey, HEROES } from '../public/shared/content.js';

// A seeded generator keeps every offer reproducible.
function seeded(seed, fn) {
	const real = Math.random;
	let a = seed >>> 0; // mulberry32
	Math.random = () => {
		a = (a + 0x6D2B79F5) >>> 0;
		let t = Math.imul(a ^ (a >>> 15), a | 1);
		t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
	try { return fn(); } finally { Math.random = real; }
}

function room({ uid = '7', hero = 'ranger', daily = false } = {}) {
	const r = new Room('N18', () => {});
	r.addPlayer(1, 'P1', hero, null, uid);
	if (daily) r.handle(1, { t: 'daily', enabled: true });
	r.start();
	r.enemies.length = 0;
	disableEvents(r);
	return { r, h: r.heroes.get(1) };
}

const card = (id) => ({ id, kind: 'weapon', name: WEAPONS[id].name, icon: WEAPONS[id].icon, desc: WEAPONS[id].desc, level: 1 });
const partnerOf = (start) => Object.keys(WEAPONS).find((id) => id !== start && DUO_BY_PAIR[duoKey(id, start)]);

// 1. The swap rule itself.
{
	const { r, h } = room();
	h.recent = new Set(['bomb']);
	const out = [card('bomb')], used = new Set(['weaponbomb']);
	r.preferNovelWeapons(h, out, used, [card('bomb'), card('prism')], () => 0);
	assert.equal(out[0].id, 'prism', 'a repeated new weapon gives way to an unseen one');
	assert.equal(out[0].kind, 'weapon');
	assert.equal(out[0].level, 1);
	assert.ok(used.has('weaponprism') && !used.has('weaponbomb'), 'the used set follows the swap');

	const keep = [card('bomb')];
	r.preferNovelWeapons(h, keep, new Set(['weaponbomb']), [card('bomb'), card('prism')], () => 0.99);
	assert.equal(keep[0].id, 'bomb', 'above the swap chance the favourite stays');

	const alone = [card('bomb')];
	r.preferNovelWeapons(h, alone, new Set(['weaponbomb']), [card('bomb')], () => 0);
	assert.equal(alone[0].id, 'bomb', 'no unseen alternative — no swap');

	const taken = [card('bomb'), card('prism')];
	r.preferNovelWeapons(h, taken, new Set(['weaponbomb', 'weaponprism']), [card('bomb'), card('prism')], () => 0);
	assert.deepEqual(taken.map((c) => c.id), ['bomb', 'prism'], 'an alternative already in the offer is not duplicated');

	const upgrade = [{ ...card('bomb'), level: 3 }];
	r.preferNovelWeapons(h, upgrade, new Set(['weaponbomb']), [card('prism')], () => 0);
	assert.equal(upgrade[0].id, 'bomb', 'upgrades are never swapped');

	h.recent = new Set();
	const fresh = [card('bomb')];
	r.preferNovelWeapons(h, fresh, new Set(['weaponbomb']), [card('prism')], () => 0);
	assert.equal(fresh[0].id, 'bomb', 'without history nothing changes');
}

// 2. The duo partner of the hero's starting weapon keeps its priority.
{
	const { r, h } = room();
	const partner = partnerOf(h.startWeapon);
	assert.ok(partner, 'the starting weapon has a duo partner');
	h.recent = new Set([partner]);
	const out = [card(partner)];
	r.preferNovelWeapons(h, out, new Set(['weapon' + partner]), [card(partner), card('prism')], () => 0);
	assert.equal(out[0].id, partner);
}

// 3. A «fit» draft card is swapped only for another weapon that fits the build.
{
	const { r, h } = room();
	h.recent = new Set(['bomb']);
	const out = [{ ...card('bomb'), draft: 'fit' }];
	const misfit = Object.keys(WEAPONS).find((id) => id !== 'bomb' && !h.weapons.has(id) && !r.fitsBuild(h, card(id)));
	r.preferNovelWeapons(h, out, new Set(['weaponbomb']), [card(misfit)], () => 0);
	assert.equal(out[0].id, 'bomb', 'no fitting alternative — the fit card stays');
}

// 4. Over many offers recent weapons appear as new cards less often, but still appear; no history = identical offers.
{
	const ids = (cs) => cs.map((c) => `${c.kind}:${c.id}:${c.level}`).join(',');
	const run = (recent) => seeded(1801, () => {
		const { r, h } = room({ uid: null });
		h.recent = recent;
		const offers = [];
		for (let k = 0; k < 600; k++) {
			h.lastOfferNewW = false;
			offers.push(r.makeChoices(h));
		}
		return { h, offers };
	});
	const none = run(new Set()), undef = run(undefined);
	assert.equal(none.offers.map(ids).join('|'), undef.offers.map(ids).join('|'), 'an empty history leaves offers unchanged');
	const recent = new Set(['bomb', 'prism', 'lightning', 'orbit', 'flask', 'knives']);
	const soft = run(recent);
	const share = ({ h, offers }) => {
		let rec = 0, all = 0;
		for (const o of offers) for (const c of o) if (c.kind === 'weapon' && c.level === 1 && !h.weapons.has(c.id)) { all++; if (recent.has(c.id)) rec++; }
		return { rec, all };
	};
	const a = share(none), b = share(soft);
	assert.ok(a.all > 100 && b.all > 100, 'enough new-weapon cards to compare');
	assert.ok(b.rec > 0, 'the favourite is not banned');
	// #151: with 16 weapons two separately drawn offer streams differ by more than the effect, so the share is compared
	// inside one stream: recent new-weapon cards right before and right after the novelty swap of the same offers.
	const swap = Room.prototype.preferNovelWeapons;
	let before = 0, after = 0;
	const count = (h, out) => out.filter((c) => c.kind === 'weapon' && c.level === 1 && h.recent?.has(c.id)).length;
	Room.prototype.preferNovelWeapons = function (h, out, ...rest) {
		before += count(h, out);
		swap.call(this, h, out, ...rest);
		after += count(h, out);
	};
	try { run(recent); } finally { Room.prototype.preferNovelWeapons = swap; }
	assert.ok(before > 100, `enough recent cards before the swap: ${before}`);
	assert.ok(after < before * 0.85, `recent weapons are offered less often: ${before} → ${after} (shares ${a.rec}/${a.all} → ${b.rec}/${b.all})`);
	assert.equal(none.offers.flat().length, soft.offers.flat().length, 'the number of cards is the same');
}

// 5. History: finish stores base weapons per uid, the next run reads the last NOVELTY.runs ordinary runs.
{
	runStore.runs = []; runStore.index.clear();
	const duo = Object.keys(DUOS)[0], evo = Object.keys(EVOS)[0];
	const play = (uid, weapons, opts) => {
		const { r, h } = room({ uid, ...opts });
		h.weapons = new Map(weapons.map((id) => [id, { lvl: 1, t: 0 }]));
		r.finish(false);
		return r;
	};
	play('7', [duo]);
	play('7', [evo, 'bomb']);
	const { h } = room({ uid: '7' });
	assert.deepEqual([...h.recent].sort(), [...new Set([...DUOS[duo].parts, EVOS[evo].from, 'bomb'])].sort(), 'duos and evolutions count as their base weapons');
	play('7', ['prism']);
	assert.deepEqual([...room({ uid: '7' }).h.recent].sort(), [...new Set([EVOS[evo].from, 'bomb', 'prism'])].sort(),
		'only the last NOVELTY.runs runs count');
	assert.equal(NOVELTY.runs, 2);
	assert.equal(room({ uid: '8' }).h.recent.size, 0, 'another player has no history');
	assert.equal(room({ uid: null }).h.recent.size, 0, 'a guest has no history');
	assert.equal(room({ uid: '7', daily: true }).h.recent.size, 0, 'the daily challenge is the same for everyone');
	const before = runStore.runs.length;
	play('9', ['bomb'], { daily: true });
	assert.equal(runStore.runs.length, before + 1);
	assert.equal(room({ uid: '9' }).h.recent.size, 0, 'a daily run is not history');
	for (const rec of runStore.runs) assert.ok(!('builds' in rec.log), 'builds stay out of the public log');
	assert.ok(HEROES.ranger);
}

// 6. The history survives a restart; old archive records without builds still load.
{
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'novelty-'));
	try {
		const src = runStore.runs.find((r) => r.builds?.['7']);
		const a = new RunStore();
		a.persist(dir);
		a.add({ ...src.log, id: 'AAAAA1', at: '2026-01-01T00:00:00.000Z' }, ['7'], null, { 7: ['bomb', 'prism'] });
		a.add({ ...src.log, id: 'AAAAA2', at: '2026-01-02T00:00:00.000Z' }, ['7']);
		const b = new RunStore();
		b.persist(dir);
		assert.deepEqual(b.recentWeapons('7', 2).sort(), ['bomb', 'prism']);
		assert.ok(!('builds' in b.get('AAAAA1')), 'the public log has no builds');
		assert.ok(!JSON.stringify(b.list()).includes('prism'), 'the public list has no builds');
	} finally {
		fs.rmSync(dir, { recursive: true, force: true });
	}
}

console.log('build-novelty-test: OK');
