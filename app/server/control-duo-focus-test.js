// #168: control duos hit their main target harder — «фокус» (focusMul) goes to a boss in reach, otherwise to the nearest
// enemy; Минное поле hits a boss in the blast ×bossMul and nobody else; level III of the flat duos outgrows level II.
import assert from 'node:assert/strict';
import { Room } from './game.js';
import { CONFLUENCES } from '../public/shared/confluences.js';
import { DUOS, weaponDef } from '../public/shared/content.js';

function room() {
	const r = new Room('F168', () => {});
	r.addPlayer(1, 'One', 'knight');
	r.start();
	r.time = 100;
	r.enemies.length = 0;
	r.spawn = () => {};
	r.nextEliteT = r.nextInvasionT = Infinity;
	const h = r.heroes.get(1);
	h.x = h.y = 0;
	h.verb.off = true;
	return { r, h };
}
function foe(r, h, x, y, boss = false) {
	const e = r.spawnEnemy(boss ? 'brute' : 'ghoul', [h], 1);
	Object.assign(e, { x, y, hp: 1e9, maxHp: 1e9, speed: 0, dmg: 0 });
	if (boss) Object.assign(e, { boss: true, bk: null, r: 38 });
	return e;
}
// The raw damage each enemy is asked to take (before crits and armour), so the ratio is exactly the multiplier.
function recorder(r) {
	const got = new Map(), hurt = r.hurtEnemy.bind(r);
	r.hurtEnemy = (e, amount, ...rest) => { got.set(e, (got.get(e) ?? 0) + amount); return hurt(e, amount, ...rest); };
	return got;
}
// One cast of a confluence at level 1 against a ghoul nearest to the aim and a boss a bit further along the same line.
function cast(id, withBoss) {
	const { r, h } = room();
	const near = foe(r, h, 70, 0), mid = foe(r, h, 90, 6), boss = withBoss ? foe(r, h, 130, 0, true) : foe(r, h, 130, 0);
	r.rebuildGrid();
	const got = recorder(r);
	const w = { lvl: 1, t: 0 };
	h.weapons = new Map([[id, w]]);
	r.castWeapon(h, id, w, 1 / 30);
	if (CONFLUENCES[id].effect === 'choirWave') r.updateColdWaves(0.5);
	return { near: got.get(near) ?? 0, mid: got.get(mid) ?? 0, boss: got.get(boss) ?? 0 };
}

for (const id of ['spectral', 'sunprism', 'crystalchoir', 'resonantshield']) {
	const m = CONFLUENCES[id].levels[0].focusMul;
	assert.ok(m > 1, `${id}: has a focus`);
	const a = cast(id, true);
	assert.ok(a.mid > 0 && a.near > 0 && a.boss > 0, `${id}: the strike reaches all three`);
	assert.ok(Math.abs(a.boss / a.mid - m) < 1e-6, `${id}: the boss in reach is the focus ×${m} (${a.boss} vs ${a.mid})`);
	// (Звонкий бастион's shield also answers the nearest enemy on its own, so «near» may take a bit more than the wave.)
	assert.ok(a.near >= a.mid && a.near < a.mid * m, `${id}: the nearest enemy is not the focus while a boss is in reach`);
	const b = cast(id, false);
	assert.ok(Math.abs(b.boss - b.mid) < 1e-6 && b.near >= b.mid * m - 1e-6, `${id}: without a boss the nearest enemy is the focus`);
}
// A boss in reach pulls the strike away from a denser crowd on the other side.
for (const id of ['spectral', 'sunprism', 'crystalchoir']) {
	const { r, h } = room();
	const crowd = [0, 1, 2, 3, 4].map((i) => foe(r, h, -110 - i * 8, i * 6 - 12));
	const boss = foe(r, h, 150, 0, true);
	r.rebuildGrid();
	const got = recorder(r);
	const w = { lvl: 1, t: 0 };
	h.weapons = new Map([[id, w]]);
	r.castWeapon(h, id, w, 1 / 30);
	if (CONFLUENCES[id].effect === 'choirWave') r.updateColdWaves(0.6);
	assert.ok((got.get(boss) ?? 0) > 0, `${id}: the strike turns on the boss`);
	assert.ok(crowd.every((e) => !got.has(e)), `${id}: the crowd behind the hero is not hit this time`);
}
// A boss out of the attack's reach does not take the focus from a reachable enemy (CEO review of #414): hero at 0, the
// group at 200–216, the boss at 500 beyond the 320–340 px range. Exactly one enemy of the group takes the focus, once.
for (const id of ['spectral', 'sunprism', 'crystalchoir']) {
	const { r, h } = room();
	const m = CONFLUENCES[id].levels[0].focusMul;
	const group = [0, 1, 2].map((i) => foe(r, h, 200 + i * 8, i * 6 - 6));
	const boss = foe(r, h, 500, 0, true);
	r.rebuildGrid();
	const calls = [], hurt = r.hurtEnemy.bind(r);
	r.hurtEnemy = (e, amount, ...rest) => { calls.push([e, amount]); return hurt(e, amount, ...rest); };
	const w = { lvl: 1, t: 0 };
	h.weapons = new Map([[id, w]]);
	r.castWeapon(h, id, w, 1 / 30);
	if (CONFLUENCES[id].effect === 'choirWave') r.updateColdWaves(1);
	assert.ok(!calls.some(([e]) => e === boss), `${id}: the unreachable boss takes nothing`);
	const amounts = calls.filter(([e]) => group.includes(e)).map(([, a]) => a), plain = Math.min(...amounts);
	assert.equal(amounts.length, 3, `${id}: each of the group is hit once`);
	assert.equal(amounts.filter((a) => Math.abs(a / plain - m) < 1e-6).length, 1, `${id}: one reachable enemy takes the focus ×${m}`);
}
// Дуговой лазер keeps its nearest-target focus.
{
	const a = cast('arclaser', true);
	assert.ok(a.boss < a.near * CONFLUENCES.arclaser.levels[0].focusMul, 'Дуговой лазер does not retarget the boss');
}

// Минное поле: a boss on a mine takes ×bossMul, an ordinary enemy in the same blast the plain mine.
for (const lvl of [1, 2, 3]) {
	const { r, h } = room();
	const L = DUOS.minefield.levels[lvl - 1];
	assert.ok(L.bossMul >= 3, 'the mine hits a boss at least three times harder');
	const boss = foe(r, h, 300, 0, true), ghoul = foe(r, h, 320, 0);
	r.layTrap(h, { kind: 1, x: 300, y: 0, r: L.trigger, dmg: 100, blastR: L.radius, kb: 0, recharge: 6, max: 8, bossMul: L.bossMul });
	r.time += 1;
	r.rebuildGrid();
	const got = recorder(r);
	r.updateTraps(1 / 30);
	assert.equal(got.get(boss), 100 * L.bossMul, `mine ${lvl}: the boss takes ×${L.bossMul}`);
	assert.equal(got.get(ghoul), 100, `mine ${lvl}: an ordinary enemy takes the plain blast`);
}
// A plain trap mine (no bossMul) and other blasts are unchanged.
{
	const { r, h } = room();
	const boss = foe(r, h, 300, 0, true);
	r.layTrap(h, { kind: 1, x: 300, y: 0, r: 26, dmg: 100, blastR: 80, recharge: 6 });
	r.time += 1;
	r.rebuildGrid();
	const got = recorder(r);
	r.updateTraps(1 / 30);
	assert.equal(got.get(boss), 100, 'a mine without bossMul hits a boss as before');
}

// Level III of the flat duos is not weaker than level II in raw single-target numbers.
assert.ok(CONFLUENCES.gravitybell.levels[2].dmg > CONFLUENCES.gravitybell.levels[1].dmg, 'Гравитационный звон III > II');
for (const [id, keys] of [['riposte', ['dmg']], ['phalanx', ['dmg']], ['frostsnare', ['dmg', 'waveDmg']]]) {
	for (const k of keys) assert.ok(DUOS[id].levels[2][k] > DUOS[id].levels[1][k], `${id}.${k}: III > II`);
}

// Cards say what the focus is.
assert.match(DUOS.minefield.desc, /босс/);
for (const id of ['spectral', 'sunprism', 'crystalchoir', 'resonantshield']) assert.match(CONFLUENCES[id].desc, /цел/, `${id}: card names the target`);
{
	const { r, h } = room();
	const id = 'resonantshield';
	const [a, b] = DUOS[id].parts;
	h.relics.add(a);
	h.relics.add(b);
	const card = r.duoCard(h, { id, a, b });
	assert.equal(card.desc, weaponDef(id).desc, 'Карточка и подсказка оружия описывают одну волну');
	assert.doesNotMatch(card.desc, /ближайш\S* (?:крупн\S*|босс\S*)/iu, 'Расстояние не определяет выбор босса');
	assert.match(card.desc, /босса в кольце/iu);
	assert.match(card.desc, /без босса — ближайшую цель/iu);
}
console.log('control duo focus (#168): boss focus, mine bossMul, level III growth and cards passed');
