import { disableEvents } from './test-support/events.js';
// #215: «Ни царапины» never goes to a hero who fell in the run, the finale included, and its text has no gender
// («без падений, принято всего N урона»). Real Room: a lunch run jumps to the finale, the fight with the Lord starts,
// hero 1 takes real hits (hurtPlayer) until he is down. node server/clean-award-finale-test.js
import assert from 'node:assert/strict';
import { Room } from './game.js';
import { awards } from './runlog.js';
import { TICK_HZ, FINALE } from '../public/shared/content.js';

const dt = 1 / TICK_HZ;
function finaleDown(n) {
	const r = new Room('CLEAN', () => {});
	r.setMode('lunch');
	r.addPlayer(1, 'P1', 'knight');
	if (n === 2) r.addPlayer(2, 'P2', 'witch');
	r.start();
	// #244: random kills and damage can fill both of P2's award slots before «Ни царапины».
	if (n === 2) r.heroes.get(2).weapons.clear();
	disableEvents(r);
	const step = (keep) => {
		for (const h of r.heroes.values()) {
			if (keep(h) && h.st === 0) { h.hp = h.maxHp; h.iframes = 9; }
			while (h.offer) r.handle(h.pid, { t: 'skip' });
		}
		r.tick(dt);
	};
	for (let i = 0; i < 30 * TICK_HZ && r.state === 'play'; i++) step(() => true);
	r.bossIdx = r.bossAt.length - 1;
	r.time = r.finPlan.pre - 0.5;
	r.nextEliteT = r.nextInvasionT = Infinity;
	for (let i = 0; i < (FINALE.prelude + 8) * TICK_HZ && r.state === 'play' && !(r.fin?.lord && r.time > r.fin.fightAt + 3); i++) step(() => true);
	assert.ok(r.fin?.lord && r.time > r.fin.fightAt, 'the fight with the Lord is on');
	const h = r.heroes.get(1);
	assert.equal(h.st, 0, 'hero 1 is standing before the finale hits');
	for (let k = 0; k < 40; k++) {
		h.iframes = 0;
		r.hurtPlayer(h, h.maxHp * 2, 'boss:wave');
		if (h.st === 1) break;
		r.tick(dt);
		assert.equal(h.st, 0, 'hero 1 must fall from the scripted hit');
	}
	assert.equal(h.st, 1, 'hero 1 is down in the finale');
	for (let i = 0; i < 3 * TICK_HZ && r.state === 'play'; i++) step((x) => x.pid !== 1);
	if (r.state === 'play') r.finish(false);
	return r.overMsg.card;
}

for (const n of [1, 2]) {
	const c = finaleDown(n);
	assert.ok(c.fin && c.fin.grade === 0, 'the finale is in the card');
	const p = c.players.find((x) => x.pid === 1);
	assert.equal(p.downs, 1, `${n}: the finale down is counted`);
	const clean = c.awards.find((a) => a.id === 'clean');
	assert.notEqual(clean?.pid, 1, `${n}: no «Ни царапины» for the hero who fell in the finale`);
	if (n === 2) {
		const partner = c.players.find((x) => x.pid === 2);
		assert.equal(partner.downs, 0, 'the partner never fell');
		assert.equal(partner.state, 'alive', 'the partner is standing at the end');
		assert.equal(clean?.pid, 2, 'the partner who never fell still gets it');
	}
}

// The text has no gender: what is taken, not who took it.
const P = (pid, o) => ({ pid, name: 'P' + pid, downs: 0, drops: 0, minHp: 100, maxHp: 100, taken: 0, revives: 0, kills: 0, dmg: 0, embers: 0, ...o });
const [hit] = awards([P(1, { taken: 13 })], { finale: null }).filter((a) => a.id === 'clean');
assert.equal(hit?.text, 'без падений, принято всего 13 урона');
const [none] = awards([P(1, { taken: 0 })], { finale: null }).filter((a) => a.id === 'clean');
assert.equal(none?.text, 'ни одного удара');
for (const a of [hit, none]) assert.doesNotMatch(a.text, /упал|принял\b/, 'no gendered verb');
console.log('#215 «Ни царапины»: a finale down is counted and loses the award (solo and duo), neutral text: OK');
