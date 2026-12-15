// Fixed scenes for #15. Run with node --random-seed=150000 pm/issue-15/probes.mjs
import assert from 'node:assert/strict';
import { Room } from '../../app/server/game.js';
import { ENEMIES, DUOS, enemyHpScale, finaleDmgMul } from '../../app/public/shared/content.js';

function room(mode, size, last = 'herald') {
	const r = new Room('PROBE', () => {});
	r.setMode(mode);
	for (let i = 1; i <= size; i++) r.addPlayer(i, 'B' + i, ['witch', 'smith', last][i - 1]);
	r.start();
	assert.equal(r.heroes.size, size);
	return r;
}

const near = (x, y) => assert.ok(Math.abs(x - y) < 1e-6, x + ' != ' + y);
const round = x => Math.round(x * 1000) / 1000;
function scene(mode, n, stage) {
	const r = room(mode, n), hs = [...r.heroes.values()];
	if (stage === 'boss') {
		r.time = r.bossAt[0];
		r.spawnBoss('brood', hs, 0);
		const boss = r.bosses.at(-1);
		assert.ok(boss.powerSized);
		return { r, targets: { boss } };
	}
	if (stage === 'lord') {
		r.time = r.finPlan.lord;
		r.finaleLord(hs, 4);
		return { r, targets: { lord: r.fin.lord } };
	}
	r.time = r.runLength * 2 / 3;
	r.updateOutposts(hs);
	const post = r.outposts.posts[0];
	hs[0].x = post.x;
	hs[0].y = post.y;
	r.updateOutposts(hs);
	const guard = r.enemies.find(e => e.outpost === post && e.def === ENEMIES.skel);
	r.time = r.finPlan.pre - 1;
	const mob = r.spawnEnemy('skel', hs, enemyHpScale(r.nt, n));
	return { r, targets: { guard, mob } };
}

// Compare a real departure to an independently constructed pair. Power-sized bosses
// use a different curve at birth, so report the gap as well as the rescale factor.
for (const mode of ['night', 'lunch']) for (const stage of ['boss', 'late', 'lord']) {
	const finale = stage === 'lord';
	const { r, targets } = scene(mode, 3, stage), pair = scene(mode, 2, stage);
	const before = Object.values(targets).map(e => [e.maxHp, e.dmg]);
	const radius = r.fin?.r;
	for (const e of Object.values(targets)) e.hp = e.maxHp * .37;
	r.removePlayer(3);
	assert.equal(r.heroes.size, 2);
	assert.equal(r.fin?.r, radius);
	if (finale) near(r.finDmg, finaleDmgMul(2, mode));
	if (stage === 'late') assert.equal(r.outposts.target, 4);
	for (const [i, [key, e]] of Object.entries(targets).entries()) {
		const ref = pair.targets[key];
		near(e.hp / e.maxHp, .37);
		if (finale) {
			// Spawn-time damage includes the old finale multiplier. The duel uses waltzDmg.
			near(e.dmg / ref.dmg, finaleDmgMul(3, mode) / r.finDmg);
			near(r.waltzDmg(r.heroes.get(1), .25), pair.r.waltzDmg(pair.r.heroes.get(1), .25));
			console.log(mode, 'lord dmg after / native', round(e.dmg / ref.dmg), 'duel', r.finDmg);
		} else near(e.dmg, ref.dmg);
		near(e.maxHp, key === 'boss' ? before[i][0] * .75 : ref.maxHp);
		console.log(mode, key, 'HP3, HP3→2, HP2, dmg3, dmg3→2',
			...[before[i][0], e.maxHp, ref.maxHp, before[i][1], e.dmg].map(round));
	}
}

for (const [i, level] of DUOS.minefield.levels.entries()) {
	const r = room('night', 2), h = r.heroes.get(1);
	r.time = 100;
	const w = { lvl: i + 1, t: 0 };
	h.weapons = new Map([['minefield', w]]);
	function cast() {
		w.t = 0;
		r.castWeapon(h, 'minefield', w, 1 / 30);
		return r.traps.at(-1);
	}
	const t = cast();
	const e = r.spawnEnemy('brute', [h], 1);
	Object.assign(e, { x: t.x, y: t.y, hp: 1e6, maxHp: 1e6 });
	r.rebuildGrid();
	const tick = () => r.updateTraps(1 / 30);
	tick();
	assert.equal(e.hp, 1e6);
	r.time = t.armT;
	tick();
	assert.ok(e.hp < 1e6 && e.burnOwner === h && e.burnT > r.time);
	const hp = e.hp;
	near(t.armT - r.time, 6);
	r.time = t.armT - .01;
	tick();
	assert.equal(e.hp, hp);
	r.time = t.armT;
	tick();
	assert.ok(e.hp < hp);
	for (let k = 0; k < level.max; k++) cast();
	assert.equal(r.traps.length, level.max);
	assert.ok(!r.traps.includes(t));
	const first = r.traps[0];
	first.x = h.x + 1200;
	first.y = h.y;
	tick();
	assert.ok(r.traps.includes(first));
	first.x++;
	tick();
	assert.ok(!r.traps.includes(first));
	r.removePlayer(1);
	tick();
	assert.equal(r.traps.length, 0);
	console.log('minefield', i + 1, 'cap', level.max, 'recharge, burn, range, owner OK');
}

const r = room('lunch', 2), [h, ally] = r.heroes.values();
for (const fraction of [.5, .49, .2]) {
	h.hp = fraction * h.maxHp;
	const offer = r.makeChoices(h);
	assert.equal(offer.some(c => c.kind === 'heal'), fraction < .5);
}
h.spinQueue = 1;
const chest = r.makeChoices(h);
assert.ok(chest.some(c => c.kind === 'relic') && !chest.some(c => c.kind === 'heal'));
h.offer = r.makeChoices(h);
const old = h.hp;
r.onPick(1, { i: h.offer.findIndex(c => c.kind === 'heal') });
near(h.hp - old, 40);
ally.hp = ally.maxHp - 20;
near(r.healSupport(h, ally, 10, true), 6);
near(r.healSupport(h, ally, 10, true), 0);
near(r.healSupport(h, ally, 40), 14);
near(h.support.healing, 20);
console.log('heal threshold, relic priority, card +40, field cap and effective support OK');

// Same ally and incoming hit, change only proximity to a standing Guard.
function covered(distance) {
	const battle = room('night', 3, 'knight');
	const target = battle.heroes.get(1), knight = battle.heroes.get(3);
	knight.verb.stance = true;
	knight.x = target.x + distance;
	knight.y = target.y;
	const before = target.hp;
	battle.hurtPlayer(target, 40, 'skel');
	assert.equal(knight.support.blocked, 0);
	return before - target.hp;
}
const outside = covered(1000), inside = covered(20);
assert.ok(outside > inside && inside > 0);
console.log('ally damage outside / inside', outside, inside);
