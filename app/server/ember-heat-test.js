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
	assert.match(PASSIVES.ember.desc, /8% урона удара за уровень/);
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
