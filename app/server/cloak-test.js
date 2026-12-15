// #170. A cloak stops one instance of damage, including a distant wave, but not a shot.
import assert from 'node:assert/strict';
import { Room } from './game.js';
import { FINALE, FINAL_BOSS, RELICS } from '../public/shared/content.js';

function scene({ pair = false, hero = 'witch', cloak = true } = {}) {
	const r = new Room('CLOAK', () => {});
	r.addPlayer(1, 'A', hero);
	if (pair) r.addPlayer(2, 'B', 'witch');
	r.start();
	r.time = 400;
	const [h, ally] = r.heroes.values();
	for (const player of r.heroes.values()) {
		Object.assign(player, { x: 0, y: 0, hp: 100, maxHp: 100, iframes: 0 });
		player.weapons.clear();
	}
	if (cloak) {
		assert.ok(r.takeRelic(h, 'cloak'));
		assert.equal(h.cloakAt, r.time);
	}
	return { r, h, ally };
}

function advance(r, h, seconds) {
	r.time += seconds;
	h.iframes = Math.max(0, h.iframes - seconds);
}

function brute(r, h) {
	return Object.assign(r.spawnEnemy('brute', [h], 1), { x: h.x, y: h.y, dmg: 20 });
}

function blocked(r, h, enemy, stun = false) {
	assert.equal(h.hp, 100);
	assert.equal(h.cloakAt, r.time + 20);
	assert.equal(h.iframes, 0.4);
	if (stun) assert.equal(enemy.stunT, r.time + 1);
	else assert.ok(!(enemy.stunT > r.time));
}

// Only the attacker is stunned. Check the two cooldown boundaries in separate rooms.
for (const delay of [19.999, 20]) {
	const { r, h } = scene();
	const attacker = brute(r, h), other = brute(r, h);
	r.bodyContact(h, attacker);
	blocked(r, h, attacker, true);
	assert.ok(!(other.stunT > r.time));
	advance(r, h, delay);
	r.bodyContact(h, other);
	if (delay === 20) blocked(r, h, other, true);
	else assert.equal(h.hp, 80);
}

// Original Lord wave, before the current finale. 160 is well outside body contact.
for (const cloak of [false, true]) {
	const { r, h } = scene({ cloak });
	const boss = r.spawnEnemy(FINAL_BOSS.type, [h], 1);
	Object.assign(boss, { x: 160, y: 0, bcd: 0, bs: 0, finLord: true });
	r.lordTick(boss, h, 160, 1 / 30, false);
	const wave = r.blasts.find(b => b.from === 'boss:wave');
	assert.equal(wave.r, 190);
	r.time = wave.t + 1e-6;
	r.updateBlasts();
	if (cloak) blocked(r, h, boss);
	else assert.ok(h.hp < 100);
}

function finale(opts) {
	const { r, h, ally } = scene(opts);
	const boss = r.finaleLord([...r.heroes.values()], 4);
	Object.assign(boss, { x: 160, y: 0 });
	return { r, h, ally, boss };
}

for (const state of [0, 'dash']) {
	const { r, h, boss } = finale();
	boss.bs = state; // Ordinary contact and «Три шага».
	r.bodyContact(h, boss);
	blocked(r, h, boss);
}

for (const kind of ['ebb', 'pincer', 'trap']) {
	const { r, h, ally, boss } = finale({ pair: kind === 'ebb' });
	r.launchStrike(boss, kind);
	advance(r, h, FINALE.atk[kind].warn);
	if (kind === 'pincer') {
		// Avoid the initial strike to isolate the first two ticks of the lingering pool.
		h.iframes = 0.1;
		r.updateWaltz(0);
		assert.ok(h.cloakAt <= r.time);
		advance(r, h, 0.5);
	}
	r.updateWaltz(0);
	blocked(r, h, boss);
	if (kind === 'trap') assert.ok(h.trap);
	if (kind === 'ebb') {
		assert.ok(ally.hp < 100);
		advance(r, h, 0.5);
		const foe = brute(r, h);
		r.bodyContact(h, foe);
		assert.equal(h.hp, 80);
		assert.ok(!(foe.stunT > r.time));
	}
	if (kind === 'pincer') {
		advance(r, h, 0.5);
		r.updateWaltz(0.5);
		assert.ok(h.hp < 100);
	}
}

for (const miss of ['outside', 'invulnerable']) {
	const { r, h, boss } = finale();
	const ready = h.cloakAt;
	r.launchStrike(boss, 'ebb');
	advance(r, h, FINALE.atk.ebb.warn);
	if (miss === 'outside') h.x = -200;
	else h.iframes = 0.1;
	r.updateWaltz(0);
	assert.equal(h.hp, 100);
	assert.equal(h.cloakAt, ready);
}

// Compare the same shot with and without a cloak, including the altar's damage multiplier.
function shot(kind, curse, cloak) {
	const { r, h, boss } = finale({ cloak });
	const ready = h.cloakAt;
	if (curse) h.altarCurseT = r.time + 10;
	if (kind === 'spitter') {
		const enemy = r.spawnEnemy(kind, [h], 1);
		Object.assign(enemy, { x: 8, y: 0 });
		r.fireHostile(enemy, h);
	} else {
		r.launchStrike(boss, kind);
		advance(r, h, FINALE.atk[kind].warn);
		r.updateTimers();
		// Put the hero on the first real needle regardless of the random start angle.
		h.x = r.hostile[0].x;
		h.y = r.hostile[0].y;
	}
	r.updateHostile(1 / 30);
	assert.ok(h.hp < 100);
	assert.equal(h.cloakAt, ready);
	const hp = h.hp;
	if (cloak) {
		advance(r, h, 0.5);
		const foe = brute(r, h);
		r.bodyContact(h, foe);
		assert.equal(h.hp, hp);
		assert.equal(foe.stunT, r.time + 1);
	}
	return hp;
}
for (const kind of ['spitter', 'fan', 'whirl']) {
	const normal = shot(kind, false, false), cursed = shot(kind, true, false);
	assert.ok(cursed < normal);
	assert.equal(shot(kind, false, true), normal);
	assert.equal(shot(kind, true, true), cursed);
}

// A gift, an own charge and the Guard's shield all precede the cloak.
{
	const { r, h, ally } = scene({ pair: true, hero: 'knight' });
	h.sharedWard = { owner: ally, until: r.time + 8 };
	h.ward = 1;
	h.verb.shield = 1;
	const ready = h.cloakAt;
	const enemy = brute(r, h);
	for (const [ward, shield] of [[1, 1], [0, 1], [0, 0]]) {
		r.bodyContact(h, enemy);
		assert.ok(!h.sharedWard);
		assert.deepEqual([h.ward, h.verb.shield], [ward, shield]);
		assert.equal(h.cloakAt, ready);
		assert.ok(!(enemy.stunT > r.time));
		advance(r, h, 0.5);
	}
	r.bodyContact(h, enemy);
	blocked(r, h, enemy, true);
}

console.log('Cloak damage, cooldown and stun OK');
{
	const { r, h } = scene({ cloak: false });
	const card = r.relicCard(h, 'cloak');
	assert.equal(card.desc, RELICS.cloak.desc);
	assert.deepEqual(card.counter, ['brute', 'skel']);
	assert.ok(r.takeRelic(h, 'ward') && r.takeRelic(h, 'tuning'));
	const swap = r.relicCard(h, 'cloak');
	assert.equal(swap.desc, card.desc);
	assert.equal(swap.swap.length, 2);
	for (const rule of [/20 с/, /урон от одного удара/, /волны или взрыва/, /Снаряды проходят/, /блоке удара телом/, /оглушён на 1 с/, /не босс/]) {
		assert.match(card.desc.replace(/\s+/g, ' '), rule);
	}
}
console.log('Cloak offer and replacement OK');
