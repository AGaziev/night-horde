// Issue #150: «Уголёк» heat — a share of each hit that burns out over EMBER.dur s and jumps on a kill.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Room } from './game.js';
import { EMBER, PASSIVES, ST, passiveDesc, passiveStep } from '../public/shared/content.js';

const dt = 1 / 30;
function arena(ember = 5, extra = []) {
	const r = new Room('EMB', () => {});
	r.addPlayer(1, 'One', 'knight');
	r.addPlayer(2, 'Two', 'knight');
	r.start();
	r.time = 100;
	r.enemies.length = 0;
	for (const h of r.heroes.values()) {
		h.x = h.y = 0;
		h.perk.readyAt = Infinity;
		h.weapons = new Map();
		h.passives = new Map();
		h.pval = {};
		r.recalcMods(h);
	}
	const h = r.heroes.get(1);
	h.passives = new Map([['ember', ember], ...extra]);
	r.recalcMods(h);
	return { r, h, ally: r.heroes.get(2) };
}
function foe(r, x, y = 0, hp = 10000) {
	const e = r.spawnEnemy('brute', [...r.heroes.values()], 1);
	Object.assign(e, { x, y, hp, maxHp: hp, speed: 0, dmg: 0, shotT: Infinity });
	r.rebuildGrid();
	return e;
}
const WHIP = { weapon: 'whip', tags: ['phys'] };
const BOMB = { weapon: 'bomb', tags: ['fire', 'aoe'] };
// Drains the heat of e with the real tick (no movement, no other enemies' AI).
function burnOut(r, e, seconds) {
	for (let t = 0; t < seconds; t += dt) {
		r.time += dt;
		if (e.heat > 0 && !e.dead) r.heatTick(e, dt);
	}
}

test('a hit stores emberHeat × its damage; a fire hit ×fireMul; the card shows the number', () => {
	const { r, h } = arena(5);
	assert.equal(h.mods.emberHeat, PASSIVES.ember.perLevel * 5);
	const e = foe(r, 40);
	r.hurtEnemy(e, 100, h, WHIP);
	assert.ok(Math.abs(e.heat - 100 * h.mods.emberHeat) < 1e-9);
	assert.equal(e.heatOwner, h);
	const f = foe(r, 80);
	r.hurtEnemy(f, 100, h, BOMB);
	assert.ok(Math.abs(f.heat - 100 * h.mods.emberHeat * EMBER.fireMul) < 1e-9, 'fire hits store more heat');
	const v = passiveStep('ember', 0);
	assert.match(passiveDesc('ember', v), new RegExp(`\\+${Math.round(v * 100)}% урона удара`), 'the card names its share of the hit');
	assert.match(PASSIVES.ember.desc, /6% урона удара за уровень/);
});

test('heat burns out by EMBER.dur after the last hit; its ticks store no new heat', () => {
	const { r, h } = arena(5);
	const e = foe(r, 40);
	r.hurtEnemy(e, 100, h, WHIP);
	const stored = e.heat, hp0 = e.hp;
	burnOut(r, e, EMBER.dur + 0.6);
	assert.equal(e.heat, 0, 'the pool is empty after the burn-out window');
	assert.ok(Math.abs((hp0 - e.hp) - stored) < 0.1, `all stored heat is dealt once (${hp0 - e.hp} vs ${stored})`);
	assert.ok(Math.abs(h.dmgBy.ember - stored) < 0.1, 'heat damage is booked as «Уголёк»');
});

test('a weapon burn tick feeds heat ×1; a reaction does not', () => {
	const { r, h } = arena(5);
	const e = foe(r, 40);
	r.burn(e, h, 20, 3);
	r.burnTick(e, 0.5);
	assert.ok(Math.abs(e.heat - 20 * 0.5 * h.mods.emberHeat) < 1e-9);
	const g = foe(r, 120);
	r.hurtEnemy(g, 100, h, { weapon: 'r_flash', tags: [], react: true });
	assert.equal(g.heat, 0);
});

test('a kill with heat left sends jumpFrac of it to the nearest enemy within jumpR; jumps are capped per tick', () => {
	const { r, h } = arena(5);
	const e = foe(r, 40, 0, 50), near = foe(r, 40 + EMBER.jumpR - 10), far = foe(r, 40 + EMBER.jumpR + 60);
	r.hurtEnemy(e, 40, h, WHIP);
	const left = e.heat;
	r.fx.length = 0;
	r.hurtEnemy(e, 40, h, WHIP);
	assert.ok(e.dead);
	assert.ok(Math.abs(near.heat - left * EMBER.jumpFrac) < 1e-9, 'the nearest enemy gets the coal');
	assert.equal(far.heat, 0, 'out of range: no jump');
	assert.equal(h.emberJumps, 1);
	assert.ok(r.fx.some((f) => f[0] === 'coal'), 'the jump is shown as a flying coal');
	r.heatJumps = EMBER.maxJumps;
	near.hp = 1;
	r.hurtEnemy(near, 5, h, WHIP);
	assert.ok(near.dead && far.heat === 0 && near.heat === 0, 'over the cap the heat is dropped, not carried');
});

test('Пепельная печать: an enemy with heat counts as burning and spreads the stronger fire', () => {
	const { r, h } = arena(5, [['ashseal', 3]]);
	const e = foe(r, 40, 0, 1000), n = foe(r, 80);
	e.ashSeedAt = { [h.pid]: Infinity }; // no fresh ash seed: only the heat makes it burn
	r.addHeat(e, h, 300);
	const dps = r.heatDps(e);
	e.hp = 1;
	r.hurtEnemy(e, 5, h, { weapon: 'whip', tags: ['phys'], raw: true });
	assert.ok(e.dead);
	assert.ok(n.burnT > r.time, 'the death of a heated enemy spreads the Seal fire');
	assert.ok(Math.abs(n.burnDps - dps * 0.8) < 1e-6, 'the Seal passes on the heat strength');
});

test('regression: a killing fire hit on a slowed, heat-only enemy (steam puts the heat out) spreads the Seal, no crash', () => {
	const { r, h } = arena(5, [['ashseal', 3]]);
	const e = foe(r, 40, 0, 10), n = foe(r, 80);
	e.ashSeedAt = { [h.pid]: Infinity };
	r.addHeat(e, h, 200);
	const dps = r.heatDps(e);
	e.slowT = r.time + 2;
	e.slow = 0.3;
	assert.equal(e.burnOwner, null, 'the enemy has never had a weapon burn');
	assert.doesNotThrow(() => r.hurtEnemy(e, 50, h, BOMB));
	assert.ok(e.dead && e.steamT > r.time, 'the hit made steam and killed');
	assert.ok(n.burnT > r.time && Math.abs(n.burnDps - dps * 0.8) < 1e-6, 'the heat taken before the steam spreads');
});

test('flash detonates heat into its blast; steam puts it out', () => {
	const { r, h } = arena(5);
	const e = foe(r, 40);
	r.burn(e, h, 5, 3);
	r.addHeat(e, h, 400);
	const before = h.dmgBy.r_flash ?? 0;
	r.hurtEnemy(e, 10, h, { weapon: 'lightning', tags: ['shock'] });
	// The old pool is gone; only the share of the lightning hit itself is stored again.
	assert.ok(e.heat <= 10 * h.mods.emberHeat + 1e-9, 'the flash consumes the stored heat');
	assert.ok((h.dmgBy.r_flash ?? 0) - before >= 400, 'the stored heat goes into the flash');
	const s = foe(r, 200);
	r.burn(s, h, 5, 3);
	r.addHeat(s, h, 100);
	r.hurtEnemy(s, 10, h, { weapon: 'frost', tags: ['cold'] });
	assert.ok(s.steamT > r.time && s.heat <= 10 * h.mods.emberHeat + 1e-9, 'steam puts out the stored heat');
});

test('snapshot: heat sets ST.burn, and ST.hot once the heat can finish the enemy', () => {
	const { r, h } = arena(5);
	const e = foe(r, 40, 0, 1000);
	r.addHeat(e, h, 50);
	assert.ok(r.enemyState(e) & ST.burn);
	assert.ok(!(r.enemyState(e) & ST.hot));
	r.addHeat(e, h, EMBER.hotFrac * 1000);
	assert.ok(r.enemyState(e) & ST.hot);
});

test('co-op: the heat on an enemy is shared; the larger deposit owns it', () => {
	const { r, h, ally } = arena(5);
	ally.passives = new Map([['ember', 1]]);
	r.recalcMods(ally);
	const e = foe(r, 40);
	r.hurtEnemy(e, 100, h, WHIP);
	r.hurtEnemy(e, 10, ally, WHIP);
	assert.equal(e.heatOwner, h, 'a smaller deposit adds heat but keeps the owner');
	assert.ok(Math.abs(e.heat - (100 * h.mods.emberHeat + 10 * ally.mods.emberHeat)) < 1e-9);
	r.hurtEnemy(e, 1000, ally, WHIP);
	assert.equal(e.heatOwner, ally, 'a deposit at least as big as the pool takes it over');
});

test('heroes without «Уголёк» store no heat', () => {
	const { r, ally } = arena(5);
	const e = foe(r, 40);
	r.hurtEnemy(e, 100, ally, WHIP);
	assert.equal(e.heat, 0);
});

// #42 duel: the heat works on the finale Lord within his rules — phase floors, the stance immunity, the kill.
test('the finale Lord: heat burns him, stops at the phase threshold, does nothing in the stance, jumps on his death', async () => {
	const { TICK_HZ, FINALE } = await import('../public/shared/content.js');
	const step = 1 / TICK_HZ;
	const r = new Room('FIN', () => {});
	r.setMode('night');
	r.addPlayer(1, 'P1', 'knight');
	r.start();
	r.events.next = Infinity;
	const h = r.heroes.get(1);
	h.weapons = new Map();
	h.passives = new Map([['ember', 5]]);
	r.recalcMods(h);
	const run = (sec, until) => {
		for (let i = 0; i < Math.round(sec * TICK_HZ) && r.state === 'play'; i++) {
			if (h.st === 0) { h.hp = h.maxHp; h.iframes = 9; }
			while (h.offer) r.handle(h.pid, { t: 'skip' });
			r.tick(step);
			if (until?.()) return true;
		}
		return false;
	};
	r.bossIdx = r.bossAt.length - 1;
	r.time = r.finPlan.pre - 0.5;
	r.nextEliteT = r.nextInvasionT = Infinity;
	assert.ok(run(FINALE.prelude + 2, () => r.fin?.lord), 'the Lord came out');
	const lord = r.fin.lord;
	run(FINALE.lordSpawnWarn + 0.1);
	assert.ok(!(lord.immuneT > r.time), 'the Lord can be hit');
	r.hurtEnemy(lord, 400, h, WHIP);
	assert.ok(lord.heat > 0 && lord.heatOwner === h, 'a hit on the Lord stores heat');
	const hp0 = lord.hp;
	run(1.2);
	assert.ok(lord.hp < hp0 && h.dmgBy.ember > 0, 'the heat burns the Lord');
	// Phase floor: the heat cannot push him past the threshold that starts the stance.
	r.hurtEnemy(lord, lord.hp - lord.maxHp * FINALE.phases[0] - 1, h, { weapon: 'whip', tags: ['phys'], raw: true });
	r.addHeat(lord, h, lord.maxHp);
	run(1.5);
	assert.ok(lord.hp >= lord.maxHp * FINALE.phases[0] - 1e-6, `the heat respects the phase floor (${lord.hp / lord.maxHp})`);
	// The stance (immuneT): the heat deals nothing while it lasts.
	lord.immuneT = r.time + 2;
	const hp1 = lord.hp, dealt1 = h.dmgBy.ember;
	run(1);
	assert.equal(lord.hp, hp1, 'no heat damage in the stance');
	assert.equal(h.dmgBy.ember, dealt1);
	// The kill: the heat left on him jumps to an enemy beside him.
	lord.immuneT = 0;
	const near = r.spawnEnemy('ghoul', [h], 1);
	Object.assign(near, { x: lord.x + 30, y: lord.y, hp: 1e6, maxHp: 1e6, speed: 0, dmg: 0 });
	r.rebuildGrid();
	r.fin.phase = 3;
	r.fin.shown = 99;
	r.fin.last = true;
	r.fin.lastWaltz = 2; // #208: the last waltz is danced, the kill floor is lifted
	r.addHeat(lord, h, 500);
	r.hurtEnemy(lord, lord.hp + 1, h, { weapon: 'whip', tags: ['phys'], raw: true });
	assert.ok(lord.dead, 'the Lord fell');
	assert.ok(near.heat > 0, 'his heat jumped to the enemy beside him');
});

// #151 items: Ember stays an artifact; hits of item attacks store heat like weapon hits, the horn buff does not inflate it.
test('items: a real Tuning fork wave stores heat; the horn multiplies the hit but not the heat base', async () => {
	const { RELIC_HORN } = await import('../public/shared/content.js');
	const { r, h } = arena(5);
	assert.ok(r.takeRelic(h, 'tuning'), 'the Tuning fork is taken as an item');
	assert.ok(h.passives.has('ember') && !h.relics.has('ember'), 'Ember is still an artifact, not an item');
	const e = foe(r, 30);
	for (let i = 0; i < 300 && !(h.dmgBy.tuning > 0); i++) { r.time += dt; r.updateRelics(h, dt); }
	assert.ok(h.dmgBy.tuning > 0, 'the item wave hit');
	assert.ok(e.heat > 0 && e.heatOwner === h, 'the item hit stored heat');
	const plain = foe(r, 200), horned = foe(r, 260);
	r.hurtEnemy(plain, 100, h, WHIP);
	h.hornT = r.time + 5;
	const dealt = r.hurtEnemy(horned, 100, h, WHIP);
	assert.ok(Math.abs(dealt - 100 * RELIC_HORN.mul) < 1e-6, 'the horn buffs the hit');
	assert.ok(Math.abs(horned.heat - plain.heat) < 1e-9, 'heat comes from the hit before buffs');
});
