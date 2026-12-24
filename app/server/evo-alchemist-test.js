import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { Room } from './game.js';
import { TICK_HZ } from '../public/shared/content.js';
import { gearOf } from '../public/shared/arsenal.js';
import { tickArsenal, arsenalRow } from './arsenal-combat.js';
import { aim, land, pour } from './evo-alchemist.js';
import { requestDash } from './mobility.js';
import { evolutionCards } from '../public/shared/evolutions.js';

const dt = 1 / TICK_HZ;
function arena(cards, duo = false) {
	const room = new Room('BREW', () => {}, { smithy: true, forgeItems: true, forgeLevels: true });
	room.setMode('lunch');
	room.addPlayer(1, 'Алхимик', 'alchemist');
	if (duo) room.addPlayer(2, 'Страж', 'knight');
	assert(room.start());
	room.spawn = () => {};
	room.enemies.length = 0;
	const h = room.heroes.get(1), other = room.heroes.get(2);
	h.x = h.y = h.iframes = 0;
	h.arsenal = gearOf(cards);
	h.mods.critChance = 0;
	if (other) { other.x = 800; other.y = other.iframes = 0; }
	const mob = (x, y = 0, name = 'ghoul') => {
		const e = room.spawnEnemy(name, [h], 1, [x, y]);
		e.hp = e.maxHp = 1e5;
		e.speed = 0;
		room.rebuildGrid();
		return e;
	};
	const tick = (n = 1) => {
		while (n--) {
			room.time += dt;
			room.tickNo++;
			room.updateTimers();
			tickArsenal(room, dt);
		}
	};
	const cast = () => {
		const w = h.weapons.get('flask');
		w.t = 0;
		room.updateWeapon(h, 'flask', w, dt);
	};
	tick();
	const context = (kind = 'main') => ({ room, h, kind, s: h.arsenalState, b: h.arsenal, src: room.srcOf('flask'), area: 1, power: 20 });
	function hit(x, r = 51) {
		const c = context();
		land(c, pour(c, false), { x, y: 0, r }, 20);
	}
	const row = () => arsenalRow(h, room)[8];
	return { room, h, other, mob, cast, tick, hit, row, context };
}

test('#685 Three real flasks still make three pools. Only one can create or use a drop', () => {
	for (const first of [false, true]) {
		const { room, h, mob, cast, tick, row } = arena(first ? ['teeth', 'quicksilver'] : ['teeth']);
		mob(213);
		cast();
		tick(10);
		assert.equal(room.puddles.filter(z => z.tag === 'mixture').length, 3);
		assert.equal(h.arsenalStats.quicksilver || 0, Number(first));
		assert.equal(!!row()?.[0], first);
		if (!first) continue;
		tick(57);
		assert.equal(row()[1], 1);
		cast();
		assert.equal(room.fx.filter(e => e[0] === 'lob' && e.at(-1) === 5).length, 1);
		tick(10);
		assert.equal(row()[2].length, 1);
		assert.equal(row()[0], 0);
	}
});

test('#685 A long path hits along the way and charges a wider wave. A late catch yields no charge', () => {
	function radius(d, miss = false) {
		const { h, mob, hit, tick, row, context } = arena(['quicksilver', 'gild']);
		const victim = mob(d / 2);
		hit(d);
		for (let i = 0; i < 160; i++) {
			if (miss) h.x -= 6;
			tick();
		}
		if (miss) {
			assert(!row());
			return;
		}
		assert.equal(victim.x, d / 2);
		assert(victim.hp < victim.maxHp);
		assert.equal(row()[1], 2);
		for (const kind of ['flag', 'shutter', 'spur', 'spring', 'echo']) assert.equal(pour(context(kind), false), null);
		assert.equal(pour(context(), true), null);
		assert.equal(row()[1], 2);
		hit(128);
		return row()[2][0][3];
	}
	assert(radius(290) > radius(58));
	radius(230, true);
});

test('#685 A single wave hits at the crest, does not gild a boss, an elite or a hazard', () => {
	for (const gold of [true, false]) {
		const { h, room, mob, hit, tick } = arena(gold ? ['quicksilver', 'gild'] : ['quicksilver']);
		hit(220);
		tick(75);
		const near = mob(12), far = mob(86), elite = mob(-22), hazard = mob(0, 30, 'bloater'), boss = mob(-50);
		boss.boss = true;
		elite.elite = true;
		hit(0);
		tick(3);
		assert(near.hp < near.maxHp && far.hp === far.maxHp);
		const after = near.hp;
		tick(11);
		assert.equal(near.hp, after);
		assert(far.hp < far.maxHp);
		assert.equal(far.goldUntil > room.time, gold);
		assert.equal(h.arsenalStats.gild || 0, gold ? 2 : 0);
		for (const e of [boss, elite, hazard]) assert(e.hp < e.maxHp && !e.goldUntil);
	}
});

test('#685 Gold allows walking or dashing through the body without protecting against other hits', () => {
	for (const mode of ['walk', 'other', 'dash', 'ally']) {
		const { room, h, other, mob, hit, tick } = arena(['quicksilver', 'gild'], mode === 'ally');
		hit(227);
		tick(76);
		const e = mob(mode === 'dash' ? 82 : 10);
		hit(0);
		tick(12);
		assert(e.goldUntil > room.time);
		const player = other || h, hp = player.hp;
		if (other) { h.x = -155; other.x = 0; }
		if (mode === 'other') mob(-10);
		if (mode === 'dash') room.handle(1, { t: 'dash', x: 1, y: 0, run: room.runLog.id, request: 1, expiresAt: Date.now() + 1400 });
		for (let i = 0; i < 7; i++) room.tick(dt);
		if (mode === 'other') {
			assert(player.hp < hp);
			continue;
		}
		assert.equal(player.hp, hp);
		assert.equal(player.iframes, 0);
		if (mode === 'dash') { assert(h.x >= 170); continue; }
		room.time = e.goldUntil + .01;
		room.tick(dt);
		assert(player.hp < hp);
	}
});

test('#685 Expired drops, teleports and stale casts cannot cross into a new state', () => {
	const { room, h, hit, tick, row, context } = arena(['quicksilver']);
	hit(212);
	h.x += 160;
	tick();
	assert(!row());
	tick();
	const c = context(), dose = pour(c, false);
	h.offline = true;
	tick();
	h.offline = false;
	tick();
	land(c, dose, { x: 100, y: 0, r: 51 }, 50);
	assert(!row());
});

// --- #687. A whole room: movement, contacts and the horde are real, only the waves are switched off.
function fight(cards, { ally = false, flask = true } = {}) {
	const room = new Room('BREW', () => {}, { smithy: true, forgeItems: true, forgeLevels: true });
	room.addPlayer(1, 'A', 'alchemist');
	if (ally) room.addPlayer(2, 'B', 'witch');
	assert(room.start());
	room.spawn = () => {};
	room.events.next = room.nextEliteT = room.nextInvasionT = Infinity;
	room.peaks = [];
	room.bossAt = [];
	room.enemies.length = 0;
	const h = room.heroes.get(1), b = room.heroes.get(2);
	h.x = h.y = 0;
	h.maxHp = h.hp = 900;
	h.arsenal = gearOf(cards);
	h.mods.critChance = 0;
	if (b) { b.x = 2000; b.y = 2000; b.maxHp = b.hp = 900; for (const w of b.weapons.values()) w.t = 1e9; }
	const w = h.weapons.get('flask');
	if (!flask) w.t = 1e9;
	const foe = (x, y, hp = 1, type = 'ghoul') => {
		const e = room.spawnEnemy(type, [h], hp, [x, y]);
		room.rebuildGrid();
		return e;
	};
	const pace = h.speed * h.mods.speedMul * dt;
	const run = s => { for (let i = 0; i < Math.round(s / dt); i++) room.tick(dt); };
	const go = (deg, s, who = h) => {
		for (let i = 0; i < Math.round(s / dt); i++) {
			who.x += Math.cos(deg * Math.PI / 180) * pace;
			who.y += Math.sin(deg * Math.PI / 180) * pace;
			room.tick(dt);
		}
	};
	// A full circle of the given radius, stopped by the fire it lights.
	const curl = r => {
		const lit = h.arsenalStats?.fuel || 0;
		for (let a = 0; a < 420 && (h.arsenalStats?.fuel || 0) === lit; a += pace / r * 57.3) go(a, dt);
	};
	const dash = (x, y) => { room.tick(dt); requestDash(room, 1, { run: room.runLog?.id, request: (h.dashRequest ?? 0) + 1, expiresAt: Date.now() + 1000, x, y }); };
	// Puts the next main flask on the given body at once.
	const throwAt = () => { w.t = 0; run(.3); };
	const rows = () => { const r = arsenalRow(h, room); return { row: r[8] || null, extra: r[9] || null }; };
	const stat = id => h.arsenalStats?.[id] || 0;
	run(dt);
	return { room, h, b, w, foe, run, go, curl, dash, throwAt, rows, stat };
}

// Every event of the fight, the snapshots do not take them away.
function keepFx(room) {
	const all = [];
	Object.defineProperty(room, 'fx', { get: () => all, set() {} });
	return all;
}

// A hero who has just become a giant on an empty field.
function giant() {
	const f = fight(['alchemistTiny', 'alchemistGiant']);
	for (let i = 0; i < 6; i++) f.foe(150 + i * 6, (i - 3) * 10, 1);
	f.throwAt();
	f.h.weapons.get('flask').t = 1e9;
	f.go(180, 1.6);
	f.go(270, .8);
	assert(f.rows().extra[5]);
	for (const e of f.room.enemies) e.dead = true;
	f.room.compactEnemies();
	f.run(dt);
	return f;
}

test('#687 Oil lights only from its own older part or a dash. A straight run, a flask and a drop leave it alone', () => {
	const a = fight(['fuel', 'quicksilver']);
	a.foe(260, 60, 1e4).speed = 0;
	a.go(0, 2.4);
	assert.equal(a.stat('fuel'), 0);
	assert(a.stat('quicksilver') > 0 && a.rows().row[3].length > 16);
	a.curl(48);
	assert.equal(a.stat('fuel'), 1);
	assert(a.rows().row[4].length === 1 && a.rows().row[3].length < 6, 'the next line starts from the boots');
	const d = fight(['fuel'], { flask: false });
	d.go(0, 1.5);
	d.dash(1, 0);
	d.run(.3);
	assert.equal(d.stat('fuel'), 1);
	const [, origin, ...path] = d.rows().row[4][0];
	assert.equal(origin, path.length / 2 - 1, 'the fire starts where the dash did');
	const none = fight([], { flask: false });
	none.go(0, 1.5);
	none.curl(48);
	assert.equal(none.rows().row, null);
});

test('#687 A curl in front of eight pursuers sends most of them running, weak bodies fall only at the end', () => {
	for (const type of ['bat', 'ghoul', 'skel']) {
		const { room, h, foe, go, curl, run, stat } = fight(['fuel'], { flask: false }), pack = [];
		for (let i = 0; i < 8; i++) pack.push(foe(-150 - i % 4 * 30, (i - 4) * 22, 1, type));
		const hp = h.hp;
		go(0, 1);
		curl(48);
		go(0, .6);
		assert(stat('torch') >= 4, type + ' ' + stat('torch'));
		const lit = pack.filter(e => e.hold?.key === 'torch');
		assert(lit.length && lit.every(e => !e.dead));
		const before = lit.map(e => Math.hypot(e.x - h.x, e.y - h.y));
		run(.2);
		assert(lit.every((e, i) => e.dead || Math.hypot(e.x - h.x, e.y - h.y) > before[i]), 'away from the hero');
		run(1.6);
		if (type === 'bat') assert(lit.every(e => e.dead));
		assert(h.hp >= hp - 60);
		assert(!room.enemies.some(e => e.hold));
	}
});

test('#687 Fire flares its own pools and burns a boss without moving it, shots fly on', () => {
	const { room, h, foe, go, curl, run, rows, stat } = fight(['fuel']);
	const boss = foe(150, 0, 5, 'ram');
	boss.speed = 0;
	const hp = boss.hp;
	go(0, .3);
	run(.4);
	assert(room.puddles.some(z => z.owner === h));
	const at = [boss.x, boss.y];
	h.weapons.get('flask').t = 1e9;
	run(2);
	const cold = boss.hp;
	for (let i = 0; i < 3; i++) { go(0, .4); curl(48); }
	run(.5);
	assert(stat('fuel') > 0 && boss.hp < cold && cold < hp);
	assert(!boss.hold);
	assert(Math.hypot(boss.x - at[0], boss.y - at[1]) < 60);
	assert.equal(rows().extra?.[0] ?? 0, 0);
});

test('#687 The salamander lives on the drawn loop, leaps to a new one and runs once after a dash', () => {
	const { room, h, foe, go, curl, run, rows, stat, dash } = fight(['fuel', 'alchemistSalamander'], { flask: false });
	go(0, 1.2);
	curl(60);
	let s = rows().extra[0];
	assert.equal(s[2], 1);
	const xs = s.slice(6).filter((_, i) => i % 2 === 0), ys = s.slice(6).filter((_, i) => i % 2);
	assert(Math.max(...xs) - Math.min(...xs) >= 80 && Math.max(...ys) - Math.min(...ys) >= 80);
	go(0, 1.7);
	const e = foe(xs[3], ys[3], 1);
	run(1);
	assert(stat('lizardTorch') >= 1);
	run(1);
	assert(e.dead || e.hold || Math.hypot(e.x - xs[3], e.y - ys[3]) > 40);
	run(3);
	go(0, 1);
	curl(60);
	go(0, 1);
	curl(60);
	s = rows().extra[0];
	assert.equal(s[5], 1, 'jumps from the old loop');
	run(5);
	assert(!rows().extra?.[0]);
	go(0, 1);
	dash(1, 0);
	run(.2);
	assert.equal(rows().extra[0][2], 0);
	run(3);
	assert(!rows().extra?.[0]);
	assert.equal(room.enemies.filter(o => !o.dead && o.hold).length, 0);
	// A hairpin is opened up into a ring.
	const u = fight(['fuel', 'alchemistSalamander'], { flask: false });
	u.go(0, 1.3);
	u.go(180, 1);
	const q = u.rows().extra[0].slice(6), y = q.filter((_, i) => i % 2);
	assert(Math.max(...y) - Math.min(...y) >= 85);
});

test('#687 A pink flask shrinks up to ten, they trot aside without biting and never fall under a straight run', () => {
	const { h, foe, go, throwAt, rows, stat } = fight(['alchemistTiny']);
	const pack = Array.from({ length: 12 }, (_, i) => foe(150 + i % 4 * 12, (i - 6) * 8, 1));
	pack.push(foe(150, 10, 1, 'spitter'));
	const r = pack[0].r;
	throwAt();
	const small = pack.filter(e => e.hold?.key === 'tiny');
	assert.equal(small.length, 10);
	assert(small.every(e => !e.dead && e.r < r));
	assert.equal(rows().extra[3].length, 40);
	h.weapons.get('flask').t = 1e9;
	const hp = h.hp;
	go(180, 2);
	assert.equal(stat('crush'), 0);
	assert(small.filter(e => { const d = Math.hypot(e.x - h.x, e.y - h.y); return d > 45 && d < 150; }).length >= 8, 'two files beside the hero');
	assert.equal(h.hp, hp);
	go(270, .9);
	assert(stat('crush') >= 2, 'crushed ' + stat('crush'));
	assert(small.filter(e => e.dead).length === stat('crush'));
});

test('#687 Whoever got away swells up far from the feet with the old body and pays the debt', () => {
	const { room, h, foe, go, run, throwAt, rows } = fight(['alchemistTiny']);
	const e = foe(160, 0, 50), r = e.r, weak = foe(170, 20, 1);
	throwAt();
	assert(e.hold && weak.hold);
	const hp = e.hp;
	h.weapons.get('flask').t = 1e9;
	assert(!rows().extra[5]);
	go(180, 5.3);
	assert.equal(e.r, r);
	assert(weak.hp < weak.maxHp && !e.dead && e.hp < hp);
	assert(Math.hypot(e.x - h.x, e.y - h.y) > 100);
	assert.equal(e.hold?.key, 'dazed');
	run(1.2);
	assert(!e.hold && !rows().extra);
});

test('#687 A boss and an elite stay big, a small copy bounces off and its crunch hurts them', () => {
	for (const kind of ['boss', 'elite']) {
		const { room, h, foe, go, throwAt, rows, stat } = fight(['alchemistTiny']);
		const e = foe(170, 0, 20, kind === 'boss' ? 'ram' : 'brute');
		if (kind === 'elite') e.elite = 'armored';
		e.speed = 0;
		e.dcd = e.bcd = 1e9;
		throwAt();
		assert(!e.hold);
		assert.equal(rows().extra[4].length, 1);
		assert(!(room.enemies.length > 1), 'a copy is not an enemy');
		h.weapons.get('flask').t = 1e9;
		room.puddles.length = 0;
		go(180, 1.2);
		const hp = e.hp;
		for (let i = 0; i < 30 && !stat('crush'); i++) {
			const [, x, y] = rows().extra[4][0];
			go(Math.atan2(y - h.y, x - h.x) * 57.3, .1);
		}
		assert.equal(stat('crush'), 1, kind);
		assert(e.hp < hp);
	}
});

test('#687 The first crunch makes a giant for a while, full-size bodies fall under the boot, shots still hurt', () => {
	const { room, h, foe, go, run, throwAt, rows, stat } = fight(['alchemistTiny', 'alchemistGiant']);
	for (let i = 0; i < 6; i++) foe(150 + i * 6, (i - 3) * 10, 1);
	throwAt();
	h.weapons.get('flask').t = 1e9;
	go(180, 1.6);
	go(270, .8);
	assert(stat('crush') > 0 && stat('alchemistGiant') === 1 && rows().extra[5]);
	const e = foe(h.x + 60, h.y, 1), f = foe(h.x + 90, h.y, 60), hp = h.hp;
	go(0, .4);
	assert(e.dead && stat('trample') > 0);
	assert(f.hold?.key === 'flat' && !f.dead);
	assert.equal(h.hp, hp);
	room.hostile.push({ id: room.nextId++, x: h.x, y: h.y, vx: 0, vy: 0, life: .5, dmg: 20, from: 'spitter:shot' });
	run(.1);
	assert(h.hp < hp);
	run(5.2);
	assert(!rows().extra?.[5]);
	const m = h.arsenalState.evo.tiny;
	assert(m.pinkAt > room.time - 2, 'a pause after the giant');
});

test('#687 A shieldbearer goes flat like the rest, whichever way he faces and even in a charge', () => {
	for (const face of [0, Math.PI]) for (const charge of [false, true]) {
		const { h, foe, go, run, rows, room, stat } = giant();
		const weak = foe(h.x + 90, h.y, .1, 'shield'), firm = foe(h.x + 130, h.y, 60, 'shield'), hp = h.hp;
		for (const e of [weak, firm]) { e.fa = face; if (charge) { e.bs = 'dash'; e.bt = .5; e.bvx = -1; e.bvy = 0; } }
		go(0, .5);
		assert(weak.dead && stat('trample') > 0);
		assert(firm.stunT > room.time && !firm.dead && firm.bs === 'rest');
		assert(rows().extra[6].includes(firm.id), 'drawn as a pancake');
		assert.equal(h.hp, hp);
		run(.2);
		assert.equal(h.hp, hp);
	}
});

test('#687 An elite under the boot does not bite for a while, then it does. A boss and a marked attack always do', () => {
	for (const kind of ['elite', 'boss', 'windup']) {
		const { h, foe, go, run, room } = giant(), e = foe(h.x + 70, h.y, 200, kind === 'boss' ? 'ram' : 'brute');
		if (kind === 'elite' || kind === 'windup') room.setElite(e, 'armored');
		e.dcd = e.bcd = 1e9;
		if (kind === 'windup') e.windT = 5;
		const hp = h.hp;
		go(0, .3);
		run(.2);
		assert.equal(h.hp === hp, kind === 'elite', kind);
		assert(e.hp < e.maxHp);
		if (kind !== 'elite') continue;
		run(.8);
		assert(h.hp < hp, 'the giant who stands still is bitten');
	}
});

test('#687 A crunch shows no more than was left of the body, and the results of the run stay honest', () => {
	const { room, h, foe, go, throwAt, stat } = fight(['alchemistTiny']);
	h.mods.critChance = 1;
	h.mods.dmgMul = 3;
	for (let i = 0; i < 8; i++) foe(150 + i % 3 * 8, (i - 4) * 9, 12, i % 2 ? 'brute' : 'ghoul');
	throwAt();
	h.weapons.get('flask').t = 1e9;
	const most = Math.max(...room.enemies.map(e => e.hp));
	go(180, 1.6);
	room.puddles.length = room.fx.length = 0;
	h.bestHit = [0, null, 0];
	const fx = keepFx(room);
	for (let i = 0; i < .9 / dt; i++) { room.hitFx = 0; go(270, dt); }
	assert(stat('crush') > 0);
	const shown = fx.filter(f => f[0] === 'hit').map(f => f[3]);
	assert(shown.length && Math.max(...shown) <= most + 1, shown.join());
	assert(h.bestHit[0] > 0 && h.bestHit[0] <= most + 1);
});

test('#687 The client sparkles exactly where the server lights, four pools at most burn high', () => {
	const ready = file => +fs.readFileSync(new URL(file, import.meta.url), 'utf8').match(/READY = (\d+)/)[1];
	assert.equal(ready('./evo-fuel.js'), ready('../public/js/evo-alchemist.js'));
	const short = fight(['fuel'], { flask: false });
	short.go(0, .5);
	short.go(180, .5);
	assert.equal(short.stat('fuel'), 0, 'a step back is not a loop');
	const { room, h, go, run, stat } = fight(['fuel'], { flask: false });
	go(0, .4);
	for (let i = 0; i < 7; i++) room.addPatch(h, h.x + (i - 3) * 30, h.y + 30, 51, 3, 1, 1, room.srcOf('flask'), 0, 'mixture', 15, { wet: true, slow: .1, zk: 5 });
	const fx = keepFx(room);
	const lit = stat('fuel');
	for (let a = 0; a < 500; a += 8) go(a, dt);
	run(.7);
	assert.equal(stat('fuel'), lit + 1);
	const pools = fx.filter(f => f[0] === 'forgefx' && f[2] === 12);
	assert(pools.length > 4 && pools.filter(f => f[6]).length === 4, pools.length + '');
});

test('#687 A friend may crush the small ones too, his own weapon reaches them, he never becomes a giant', () => {
	const { room, h, b, foe, run, throwAt, rows, stat } = fight(['alchemistTiny', 'alchemistGiant'], { ally: true });
	for (let i = 0; i < 5; i++) foe(150, (i - 2) * 14, 1);
	throwAt();
	h.weapons.get('flask').t = 1e9;
	run(1);
	const e = room.enemies.find(o => o.hold), kills = b.kills;
	b.x = e.x - 60; b.y = e.y;
	for (let i = 0; i < 12; i++) { b.x += 10; room.tick(dt); }
	assert(stat('crush') >= 1 && b.kills > kills);
	assert(!rows().extra[5]);
	const o = room.enemies.find(q => !q.dead && q.hold);
	room.hurtEnemy(o, 999, h, room.srcOf('flask'));
	assert(!o.dead, 'the owner waits');
	room.hurtEnemy(o, 999, b, room.srcOf('flask'));
	assert(o.dead);
});

test('#687 Potions prefer free bodies and are never silent; a caught drop keeps its mercury flask', () => {
	const { room, h, w, foe, run, throwAt, stat } = fight(['alchemistTiny', 'quicksilver']);
	foe(150, 0, 1);
	throwAt();
	const main = stat('main');
	w.t = 0;
	run(.1);
	assert(stat('main') > main, 'only small ones around: throws at them');
	const free = foe(-260, 0, 1e3);
	free.speed = 0;
	const c = { room, h };
	assert.equal(aim(c, h, 'main', 330), free);
	h.arsenalState.evo.charge = { growth: 1, gold: false };
	h.arsenalState.evo.tiny.list = [];
	h.arsenalState.evo.tiny.pinkAt = 0;
	const dose = pour({ room, h, kind: 'main', s: h.arsenalState, b: h.arsenal, src: room.srcOf('flask'), area: 1, power: 20, target: free }, false);
	assert(dose.charge && !dose.pink);
});

test('#687 A golden wave turns the small ones into statuettes, fire makes them small torches', () => {
	const { h, room, foe, throwAt, run, go, curl } = fight(['alchemistTiny', 'quicksilver', 'gild', 'fuel']);
	const e = foe(150, 0, 1), r = e.r;
	throwAt();
	assert(e.hold);
	h.weapons.get('flask').t = 1e9;
	const m = h.arsenalState.evo;
	m.waves.push({ x: e.x, y: e.y, start: room.time, gold: true, max: 110, r: 0, seen: new Set(), power: 20, src: room.srcOf('flask') });
	run(.4);
	assert(!e.dead && e.hold.data.gold > room.time);
	const at = [e.x, e.y];
	run(.3);
	assert.deepEqual([e.x, e.y], at);
	run(1.3);
	go(180, 1);
	curl(60);
	run(.3);
	if (e.hold?.key === 'torch') { run(1.2); assert(e.dead || e.r === r); }
});

test('#687 A fall, a disconnect, the finale and a jump clear the field and give every body its size back', () => {
	for (const reason of ['down', 'offline', 'finale', 'jump']) {
		const { room, h, foe, go, curl, run, throwAt, rows } = fight(['fuel', 'alchemistTiny', 'alchemistSalamander'], { ally: true });
		const pack = Array.from({ length: 8 }, (_, i) => foe(150 + i * 4, (i - 4) * 12, 30)), r = pack[0].r;
		throwAt();
		h.weapons.get('flask').t = 1e9;
		go(180, 1);
		curl(50);
		assert(pack.some(e => e.hold), reason);
		if (reason === 'down') h.st = 1;
		if (reason === 'offline') h.offline = true;
		if (reason === 'jump') { h.x += 400; h.y += 40; }
		if (reason === 'finale') h.arsenalState.evo.finale = 'old';
		run(.1);
		assert(pack.every(e => e.dead || !e.hold && e.r === r), reason);
		if (reason !== 'down' && reason !== 'offline') { assert(!rows().extra); continue; }
		h.st = 0;
		h.offline = false;
		run(.1);
		assert(!rows().extra && !rows().row);
		go(0, .5);
		assert(rows().row, 'works again after the return');
	}
});

test('#687 Every set of special cards survives twenty seconds of a crowd with dashes', () => {
	const pairs = [['quicksilver', 'gild'], ['fuel', 'alchemistSalamander'], ['alchemistTiny', 'alchemistGiant']];
	assert.deepEqual(Object.keys(evolutionCards).filter(id => evolutionCards[id][7] === 'alchemist').sort(), pairs.flat().sort());
	const sets = [], fired = {};
	for (let n = 0; n < 64; n++) {
		const ids = pairs.flat().filter((_, i) => n >> i & 1);
		if (ids.length <= 4 && pairs.every(([a, b]) => !ids.includes(b) || ids.includes(a))) sets.push(ids);
	}
	assert(sets.length > 15);
	for (const [n, ids] of sets.entries()) {
		const { room, h, foe, go, dash } = fight(['teeth', 'special', ...ids], { ally: n % 2 === 0 });
		h.maxHp = h.hp = 1e5;
		for (let t = 0; t < 40; t++) {
			for (let i = 0; i < 3; i++) foe(h.x + Math.cos(t * 2 + i) * 240, h.y + Math.sin(t * 2 + i) * 240, 1 + t / 9, ['ghoul', 'skel', 'bat', 'brute', 'spitter', 'bloater'][(t + i) % 6]);
			if (t === 20) foe(h.x + 260, h.y, 1, 'ram');
			if (t % 6 === 5) { h.dashReadyAt = 0; dash(Math.cos(t), Math.sin(t)); }
			go(t * 65, .5);
			const r = arsenalRow(h, room);
			const sent = JSON.stringify([r[8] || 0, r[9] || 0]);
			assert(sent.length < 2600 && !sent.includes('null'), ids.join() + ' ' + sent.length);
			room.fx.length = 0;
		}
		assert(room.enemies.every(e => Number.isFinite(e.x + e.y + e.hp) && (e.hold || e.r === e.def.r)), ids.join());
		for (const id of ids) fired[id] = (fired[id] || 0) + (h.arsenalStats[id] || 0);
	}
	// One hero running in circles may miss a chance, all of them together may not.
	for (const id of pairs.flat()) assert(fired[id] > 0, id);
});
