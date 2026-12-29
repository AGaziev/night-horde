import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Room } from './game.js';
import { castArsenal, tickArsenal } from './arsenal-combat.js';
import { effectSource } from './arsenal-effects.js';

const dt = 1 / 30;

// Цель за краем следующего удара появляется после добивания, пока горит запал.
function strikeBloater(path, charged) {
	const hero = { thunderclap: 'stormcaller', chainStorm: 'stormcaller', heavyHammer: 'smith', bellEcho: 'herald', belfry: 'herald', cleave: 'knight', longBlade: 'knight', splashes: 'alchemist', boiling: 'alchemist', ricochet:'ranger' }[path];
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
		if (hero === 'alchemist') room.updatePuddles(dt);
		if (hero === 'ranger') room.updateProjectiles(dt);
	};
	const source = room.srcOf(h.startWeapon);
	castArsenal(room, h, h.startWeapon, { t: 0 }, dt, 1, source);
	const castArea = h.arsenalArea;
	h.bossItems.flames = !charged && ['knight','alchemist','ranger'].includes(hero) ? 4 : 0;
	if (path === 'ricochet') {
		bloater = spawn('bloater', 58, 65 * castArea, 1);
	} else if (path === 'splashes') {
		bloater = spawn('bloater', 60, 89 * castArea, 1);
	} else if (path === 'boiling') {
		bloater = spawn('bloater', 60, 90 * castArea, 1);
	} else if (path === 'cleave' || path === 'longBlade') {
		bloater = spawn('bloater', path === 'cleave' ? 270 : 185, 0, 1);
	} else if (path === 'heavyHammer') {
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
	for (let i = 0; i < (path === 'boiling' ? 110 : 65) && !bloater.dead; i++) step();
	assert.ok(bloater.dead);
	assert.equal(lastHit.owner, h);
	assert.equal(lastHit.src.weapon, h.startWeapon);
	if (['heavyHammer', 'bellEcho', 'cleave', 'splashes', 'boiling', 'ricochet'].includes(path)) assert.equal(lastHit.src.arsenalEffect, path);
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

for (const path of ['thunderclap', 'chainStorm', 'heavyHammer', 'bellEcho', 'belfry', 'longBlade', 'cleave', 'splashes', 'boiling', 'ricochet']) {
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

function moveRoom(hero, move, flames) {
	const r = new Room('MOVE', () => {}, { smithy: true, forgeItems: true, forgeLevels: true });
	r.addPlayer(1, '1', hero);
	r.addPlayer(2, '2', 'knight');
	r.handle(1, { t: 'weapon-paths', enabled: true });
	assert.ok(r.start());
	r.spawn = () => {};
	r.moveEnemies = () => null;
	const [h, ally] = r.heroes.values();
	h.x = h.y = ally.y = 0;
	ally.x = -450;
	for (const p of [h, ally]) for (const w of p.weapons.values()) w.t = Infinity;
	h.smithy.items.push(move);
	h.arsenal = { [move]: 1 };
	h.smithy.paths[move] = 3;
	Object.assign(h.bossItems, { ids: ['lamp', 'lantern', 'debt'], flames, nextFlame: 100,
		souls: 0, debts: [{ paid: 6, kills: 8, end: 4 }] });
	const enemy = (type, x, hp) => {
		const e = r.spawnEnemy(type, [h, ally], 1, [x, 0]);
		e.hp = e.maxHp = hp;
		return e;
	};
	const cast = () => {
		r.rebuildGrid();
		castArsenal(r, h, h.startWeapon, { t: 0 }, dt, 1, r.srcOf(h.startWeapon));
	};
	return { r, h, ally, enemy, cast };
}

for (const flames of [2, 0]) test('Наковальня III наследует бросок · языков при запуске ' + flames, () => {
	const { r, h, ally, cast, enemy } = moveRoom('smith', 'smithAnvil', flames);
	h.x = 150;
	r.step(dt);
	r.handle(1, { t: 'dash', run: r.runLog.id, request: 1, expiresAt: Date.now() + 1000, x: -1, y: 0 });
	for (let i = 0; i < 5; i++) r.step(dt);
	enemy('brute', 200, 1e6);
	cast();
	const [parent] = h.arsenalState.evo;
	if (flames) r.hurtPlayer(h, 10, 'ghoul');
	else h.bossItems.nextFlame = r.time + 2 * dt;
	h.hp = 40;
	h.mods.regen = 0;
	let child;
	for (let i = 0; i < 20 && !child; i++) {
		r.step(dt);
		child = h.arsenalState.evo.find(q => q.anvilCast);
	}
	assert.ok(child);
	assert.equal(h.bossItems.flames, flames ? 0 : 1);
	assert.equal(child.damage, parent.damage);
	assert.equal(!!child.src.lampBoost, !!flames);
	h.x = -10;
	const bloater = enemy('bloater', 275, 1);
	let finisher, other, blastHit;
	const hurt = r.hurtEnemy;
	r.hurtEnemy = function(e, damage, owner, src, ...rest) {
		const dealt = hurt.call(this, e, damage, owner, src, ...rest);
		if (e === bloater && dealt > 0) finisher = { owner, src };
		if (e === other && dealt > 0) blastHit = { owner, src };
		return dealt;
	};
	for (let i = 0; i < 10 && !bloater.dead; i++) r.step(dt);
	assert.ok(bloater.dead);
	assert.equal(finisher.owner, h);
	assert.equal(finisher.src, child.src);
	const blast = r.blasts.find(b => b.kind === 1);
	assert.equal(blast.owner, h);
	assert.equal(!!blast.src.bossItem, !!flames);
	h.x = 65;
	while (r.time + 2 * dt < blast.t) r.step(dt);
	other = enemy('ghoul', blast.x, 1);
	other.y = blast.y + blast.r - 4;
	for (let i = 0; i < 24; i++) r.step(dt);
	assert.ok(other.dead);
	assert.equal(blastHit.owner, h);
	assert.equal(blastHit.src, blast.src);
	assert.equal(ally.kills, 0);
	assert.deepEqual([h.bossItems.souls, h.hp, h.bossItems.debts.length], flames ? [1, 40, 1] : [2, 46, 0]);
});

test('Перекличка III сохраняет силу начального звона на всех трёх ответах', () => {
	const { r, h, cast, enemy } = moveRoom('herald', 'heraldCall', 0);
	enemy('brute', 110, 1e6);
	cast();
	for (let i = 0; i < 65; i++) { h.x += 4; r.step(dt); }
	h.bossItems.flames = 2;
	cast();
	const call = h.arsenalState.evo.call;
	assert.ok(call.bend && call.src.lampBoost);
	r.hurtPlayer(h, 10, 'ghoul');
	const waves = new Set();
	for (let i = 0; i < 90; i++) {
		r.step(dt);
		for (const w of h.arsenalState.evo.waves) waves.add(w);
	}
	assert.equal(waves.size, 4);
	for (const w of waves) {
		assert.equal(w.damage, call.damage);
		assert.ok(w.src.lampBoost);
	}
});

test('Эхо возвращается к одинокому боссу один раз за общий взмах звонницы и сохраняет Лампаду', () => {
	for (const flames of [0, 4]) {
		const { r, h, ally, cast, enemy } = moveRoom('herald', 'heraldAlarm', flames);
		h.smithy.paths = { bellEcho: 3, belfry: 3 };
		h.mods.critChance = 0;
		const boss = enemy('ram', 38, 1e6);
		cast();
		const parent = h.arsenalState.evo.waves[0];
		h.bossItems.flames = flames ? 0 : 4;
		const hits = [], hurt = r.hurtEnemy.bind(r);
		r.hurtEnemy = (e, amount, owner, src, ...args) => {
			const dealt = hurt(e, amount, owner, src, ...args);
			if (e === boss && dealt > 0) hits.push({ amount, owner, src });
			return dealt;
		};
		for (let i = 0; i < 50; i++) {
			r.time += dt;
			tickArsenal(r, dt);
		}
		const returns = hits.filter(hit => Math.abs(hit.amount - parent.damage * .68 * .6) < 1e-8);
		assert.equal(returns.length, 1);
		const [hit] = returns;
		assert.equal(hit.owner, h);
		assert.equal(hit.src.weapon, h.startWeapon);
		assert.equal(hit.src.arsenalEffect, 'bellEcho');
		assert.equal(hit.src.smithy, parent.src.smithy);
		assert.equal(!!hit.src.lampBoost, !!flames);
		assert.equal(ally.kills, 0);
	}
});
