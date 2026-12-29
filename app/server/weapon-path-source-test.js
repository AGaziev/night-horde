import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Room } from './game.js';
import { castArsenal, tickArsenal } from './arsenal-combat.js';
import { effectSource } from './arsenal-effects.js';

const dt = 1 / 30;

// Цель за краем следующего удара появляется после добивания, пока горит запал.
function strikeBloater(path, charged) {
	const hero = { thunderclap: 'stormcaller', chainStorm: 'stormcaller', heavyHammer: 'smith', bellEcho: 'herald', belfry: 'herald' }[path];
	const room = new Room('PATH', () => {}, { smithy: true, forgeItems: true, forgeLevels: true });
	room.addPlayer(1, 'Первый', hero);
	room.addPlayer(2, 'Второй', 'knight');
	room.handle(1, { t: 'weapon-paths', enabled: true });
	assert.ok(room.start());
	const h = room.heroes.get(1), ally = room.heroes.get(2);
	Object.assign(h, { x: 0, y: 0, iframes: 10, hp: 40 });
	h.mods.critChance = 0;
	h.smithy.paths = { [path]: 3 };
	Object.assign(h.bossItems, { ids: ['lantern', 'debt', ...(charged ? ['lamp'] : [])], souls: 0,
		flames: charged ? 4 : 0, debts: [{ paid: 6, kills: 8, end: 4 }] });
	const spawn = (kind, x, y, hp) => {
		const e = room.spawnEnemy(kind, [h], 1, [x, y]);
		e.hp = e.maxHp = hp;
		room.rebuildGrid();
		return e;
	};
	const target = spawn('brute', 60, 0, 1e6);
	let bloater, lastHit, other, blastHit;
	const hurt = room.hurtEnemy;
	room.hurtEnemy = function(e, amount, owner, src, ...rest) {
		const damage = hurt.call(this, e, amount, owner, src, ...rest);
		if (e === bloater && damage > 0) lastHit = { owner, src, damage };
		if (e === other && damage > 0) blastHit = { owner, src };
		return damage;
	};
	if (path === 'thunderclap') {
		spawn('brute', 70, 0, 1e6);
		spawn('brute', 80, 0, 1e6);
		bloater = spawn('bloater', 105, 0, 1);
	} else if (path === 'chainStorm') bloater = spawn('bloater', 82, 0, 1e6);
	else if (path === 'belfry') bloater = spawn('bloater', -86, 36, 1);
	const step = () => {
		room.time += dt;
		room.tickNo++;
		room.updateTimers();
		tickArsenal(room, dt);
	};
	const source = room.srcOf(h.startWeapon);
	castArsenal(room, h, h.startWeapon, { t: 0 }, dt, 1, source);
	const castArea = h.arsenalArea;
	h.bossItems.flames = 0;
	if (path === 'heavyHammer') {
		const q = h.arsenalState.evo[0];
		bloater = spawn('bloater', q.end.x, q.end.y + 145 * q.area, 1);
	} else if (path === 'bellEcho') {
		while (room.time < .39) step();
		const echo = h.arsenalState.evo.waves.find(q => q.generation === 1);
		assert.ok(echo);
		assert.ok(Math.abs(echo.radius - 68 * castArea) < 1e-9);
		bloater = spawn('bloater', target.x - 40, 0, 1);
	} else if (path === 'chainStorm') {
		assert.ok(bloater.hp < bloater.maxHp);
		bloater.hp = 1;
	}
	for (let i = 0; i < 65 && !bloater.dead; i++) step();
	assert.ok(bloater.dead);
	assert.equal(lastHit.owner, h);
	assert.equal(lastHit.src.weapon, h.startWeapon);
	if (path === 'heavyHammer' || path === 'bellEcho') assert.equal(lastHit.src.arsenalEffect, path);
	assert.equal(h.kills, 1);
	const blast = room.blasts.find(b => b.kind === 1);
	assert.equal(blast.owner, h);
	other = spawn('ghoul', bloater.x, bloater.y + blast.r - 4, 1);
	room.time = blast.t;
	room.updateBlasts();
	assert.ok(other.dead);
	assert.equal(h.kills, 2);
	assert.equal(ally.kills, 0);
	assert.equal(blastHit.owner, h);
	assert.equal(blastHit.src.weapon, 'blast');
	return { damage: lastHit.damage, boosted: !!lastHit.src.lampBoost, souls: h.bossItems.souls, hp: h.hp };
}

for (const path of ['thunderclap', 'chainStorm', 'heavyHammer', 'bellEcho', 'belfry']) {
	test(path + ' сохраняет автора и усиление исходного удара до добивания', () => {
		const base = strikeBloater(path, false), charged = strikeBloater(path, true);
		assert.equal(charged.boosted, true);
		assert.equal(base.boosted, false);
		assert.ok(Math.abs(charged.damage / base.damage - 1.48) < 1e-9);
		assert.deepEqual([base.souls, base.hp], [2, 46]);
		assert.deepEqual([charged.souls, charged.hp], [1, 40]);
	});
}

test('Вторичный удар предмета сохраняет источник и обходит усиления обычного оружия', () => {
	const parent = { weapon: 'face', raw: true, bossItem: true, tags: [], smithy: { pack: 1, boss: 1, lord: 1 } };
	const hit = effectSource(parent, 'heavyHammer');
	assert.equal(hit.weapon, parent.weapon);
	assert.equal(hit.smithy, parent.smithy);
	assert.equal(hit.bossItem, true);
	assert.equal(hit.raw, true);
});
