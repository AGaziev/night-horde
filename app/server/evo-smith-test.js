import { disableEvents } from './test-support/events.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { pathToFileURL } from 'node:url';
import path from 'node:path';
import { Room } from './game.js';
import { TICK_HZ } from '../public/shared/content.js';
import { allowed, common, gearOf, generator, specs } from '../public/shared/arsenal.js';
import { tickArsenal } from './arsenal-combat.js';
import { aim, fire, row, extraRow } from './evo-smith.js';
import { requestDash } from './mobility.js';
import { bossDash } from './boss-items.js';
import { owedTo } from './evo-puppet.js';
import { heat } from './evo-smith-anvil.js';

registerHooks({
	resolve: (name, context, next) => next(name.startsWith('/shared/')
		? pathToFileURL(path.join(import.meta.dirname, '../public', name)).href : name, context),
});
const dt = 1 / TICK_HZ;
const loss = e => e.maxHp - e.hp + owedTo(e); // a led body remembers its blows
const close = (actual, expected) => assert.ok(Math.abs(actual - expected) < .001, actual + ' vs ' + expected);

function arena(cards = [], party = false, mode = 'lunch') {
	const r = new Room('MAUL', () => {}, { smithy: true, forgeItems: true, forgeLevels: true });
	r.setMode(mode);
	r.addPlayer(1, 'Smith', 'smith');
	if (party) r.addPlayer(2, 'Ally', 'knight');
	assert.ok(r.start());
	r.time = 10;
	r.enemies.length = r.fx.length = 0;
	const h = r.heroes.get(1);
	h.x = h.y = 0;
	h.smithy.items = [...cards];
	h.smithy.stage = cards.length;
	h.arsenal = gearOf(cards);
	r.recalcMods(h);
	const foe = (x, y = 0) => {
		const e = r.spawnEnemy('ghoul', [h], 1, [x, y]);
		e.hp = e.maxHp = 1e5;
		r.rebuildGrid();
		return e;
	};
	const cast = () => {
		const w = h.weapons.get('orbit');
		w.t = 0;
		r.updateWeapon(h, 'orbit', w, dt);
	};
	function advance(n, move) {
		for (let i = 0; i < n; i++) {
			r.time += dt;
			r.tickNo++;
			move?.(i);
			r.rebuildGrid();
			r.updateTimers();
			r.updateProjectiles(dt);
			r.updateBlasts();
			r.updatePuddles(dt);
			tickArsenal(r, dt);
		}
	}
	return { h, r, foe, cast, advance, power: specs('smith', h.arsenal).harm * h.mods.dmgMul };
}

test('#685 smith throws at the visible edge of a large target and only damages on arrival', () => {
	const { h, r, foe, cast, advance } = arena();
	const range = specs('smith', h.arsenal).range + 105;
	const e = foe(range + 42);
	e.r = 40;
	cast();
	assert.equal(row(h, r), null);
	e.x = range + 18;
	advance(1);
	cast();
	const first = row(h, r);
	assert.equal(first.length, 1);
	advance(4);
	assert.equal(loss(e), 0);
	assert.deepEqual(row(h, r), first);
	advance(8);
	assert.ok(loss(e) > 0);
	advance(24);
	assert.equal(row(h, r), null);
});

test('#685 smith covers the grip and both ends, but the same close body only takes one attack in total', () => {
	for (const x of [0, 5, 28, 63]) {
		const { h, r, foe, cast, advance, power } = arena();
		const e = foe(x);
		cast();
		advance(9);
		close(loss(e), .79 * power);
		const atHand = foe(-21), onLink = foe(65), atHead = foe(138), offLine = foe(65, 75);
		advance(4);
		assert.equal(loss(onLink), 0);
		advance(1);
		close(loss(onLink), .76 * power);
		advance(19);
		close(loss(e), power);
		close(loss(atHand), .76 * power);
		close(loss(onLink), .76 * power);
		close(loss(atHead), .79 * power + .38 * power);
		assert.equal(loss(offLine), 0);
		assert.equal(row(h, r), null);
	}
});

test('#685 smith stays out of earlier modes, including the previous forge', () => {
	for (const options of [{}, { smithy: true, forgeItems: true }]) {
		const room = new Room('PREV', () => {}, options);
		room.addPlayer(1, 'Smith', 'smith');
		assert.ok(room.start());
		const h = room.heroes.get(1), c = { room, h, id: 'orbit' };
		assert.equal(aim(c, h, 'main', 250), undefined);
		assert.equal(fire(c), false);
		assert.equal(row(h, room), null);
	}
});

test('#685 smith keeps the opposite throw, landing and powder without recursive casts', () => {
	const { h, r, foe, cast, advance } = arena(['teeth', 'special', 'blast', 'shutter', 'shutter', 'shutter']);
	const front = foe(120), rear = foe(-129), splash = foe(163, 57);
	cast();
	assert.equal(row(h, r).length, 2);
	advance(35, i => { if (i < 9) h.y += 4; });
	assert.ok(loss(front) && loss(rear) && loss(splash));
	assert.equal(h.arsenalStats.special, 1);
	assert.ok(h.arsenalStats.blast > 0);
	cast();
	cast();
	advance(90, i => { if (i < 9) h.y -= 4; });
	assert.equal(h.arsenalStats.main, 3);
	assert.equal(h.arsenalStats.shutter, 1);
	assert.equal(row(h, r), null);
	const dmg = h.dmg;
	advance(75);
	assert.equal(h.dmg, dmg);
});

test('#685 smith cannot sweep across a teleport, a new finale or a lost life', () => {
	for (const change of ['warp', 'finale', 'down', 'offline', 'leave']) {
		const { r, h, foe, cast, advance } = arena([], true);
		const e = foe(215);
		cast();
		assert.ok(row(h, r));
		if (change === 'warp') h.x = 620;
		if (change === 'finale') r.startFinale([...r.heroes.values()]);
		if (change === 'down') h.st = 1;
		if (change === 'offline') h.offline = true;
		if (change === 'leave') r.removePlayer(1);
		advance(1);
		assert.equal(row(h, r), null);
		h.st = 0;
		h.offline = false;
		advance(36);
		assert.equal(loss(e), 0);
	}
});

// --- #687: whole fights through room.tick with movement as the client sends it ---
function fight(cards, { ally = null, at = 100, hp = 1e6, send = () => {} } = {}) {
	const room = new Room('SMITH', send, { smithy: true, forgeItems: true, forgeLevels: true });
	room.setMode('lunch');
	room.addPlayer(1, 'A', 'smith');
	if (ally) room.addPlayer(2, 'B', ally);
	assert.ok(room.start());
	room.spawn = () => {};
	disableEvents(room);
	room.nextEliteT = room.nextInvasionT = Infinity;
	room.peaks = [];
	room.bossAt = [];
	room.time = at;
	room.enemies.length = 0;
	const h = room.heroes.get(1);
	h.maxHp = h.hp = hp;
	h.smithy.items = [...cards];
	h.arsenal = gearOf(cards);
	room.recalcMods(h);
	if (ally) {
		const b = room.heroes.get(2);
		b.maxHp = b.hp = 1e6;
		b.x = h.x + 3000;
		for (const w of b.weapons.values()) w.t = 1e9;
	}
	const foe = (x, y, life = 1000, type = 'ghoul') => {
		const e = room.spawnEnemy(type, [h], 1, [h.x + x, h.y + y]);
		e.hp = e.maxHp = life;
		e.dmg = 0;
		room.rebuildGrid();
		return e;
	};
	let n = 0, req = 0;
	const go = (seconds, x = 0, y = 0, see) => {
		for (let i = 0; i < Math.round(seconds * TICK_HZ); i++) {
			if (n++ % 2 === 0 && !h.dash) {
				const l = Math.hypot(x, y) || 1, step = h.speed * h.mods.speedMul * 2 * dt;
				room.onPos(1, { x: h.x + x / l * step, y: h.y + y / l * step, fx: x || 1, fy: y, epoch: h.moveEpoch ?? 0 });
			}
			room.tick(dt);
			see?.();
		}
	};
	const dash = (x, y) => {
		requestDash(room, 1, { run: room.runLog?.id, request: ++req, expiresAt: Date.now() + 1000, x, y });
		return !!h.dash;
	};
	const stat = id => h.arsenalStats?.[id] ?? 0;
	const quiet = () => { h.weapons.get('orbit').t = 1e9; };
	return { room, h, foe, go, dash, stat, quiet };
}
const pack = (f, x, y, n = 9, life = 1000) => Array.from({ length: n }, (_, i) => f.foe(x + i % 3 * 24, y + Math.floor(i / 3) * 24, life));

test('#687 «Раскрутка»: a turn swings the hammer at once, a straight run throws it into the thickest heap', () => {
	const f = fight(['whirl']);
	const lone = f.foe(-140, 0), crowd = pack(f, 150, 60);
	f.go(.5, 0, -1);
	assert.equal(f.stat('whirl'), 0, 'a straight run keeps the ordinary throws');
	f.go(.2, 1, -1);
	assert.equal(f.stat('whirl'), 1);
	assert.ok(extraRow(f.h, f.room)[0], 'the circle is on the wire');
	f.go(1.6, 1, -1);
	assert.equal(f.stat('whirlOut'), 1);
	assert.ok(crowd.filter(e => loss(e) > 0).length >= 4, 'the heap is bowled over');
	assert.ok(crowd.reduce((n, e) => n + loss(e), 0) > loss(lone));
	// The hammer reaches the heap it has chosen even after a short turn.
	const long = fight(['whirl']);
	for (const e of pack(long, 400, -190)) e.speed = 0;
	long.foe(-60, -40, 1e5);
	long.go(.4, 0, -1);
	long.go(.2, 1, -1);
	let out = null;
	long.go(1.4, 1, -1, () => { out ??= long.h.arsenalState.smithWhirl?.out; });
	assert.ok(out?.goal && out.hit.size >= 4, 'it does not fall short: ' + out?.hit.size);
	const plain = fight([]);
	plain.foe(120, 0);
	plain.go(.5, 0, -1);
	plain.go(1.5, 1, -1);
	assert.equal(plain.stat('whirl'), 0);
	assert.equal(extraRow(plain.h, plain.room), null);
});

test('#687 «Раскрутка»: the throw comes soon after the last corner and always lands, even if he turns again', () => {
	for (const bend of [Math.PI / 4, Math.PI / 2]) {
		const f = fight(['whirl', 'special']);
		pack(f, 150, 60, 12, 1e5);
		f.go(.5, 0, -1);
		const began = f.room.time;
		let q = null, landed = false;
		f.go(1, Math.sin(bend), -Math.cos(bend), () => { const w = f.h.arsenalState.smithWhirl; if (w?.out) q ??= w; });
		assert.ok(q && q.out.at - began < .9, 'late by ' + (q?.out.at - began));
		// Turns on while the hammer is still flying or coming back.
		for (let i = 0; i < 4; i++) f.go(.15, Math.cos(i), Math.sin(i), () => { landed ||= q.landed; });
		assert.ok(landed && f.stat('special') >= 1, 'the last blow of the throw is not lost');
	}
	// A half circle walked with the keys stays one swing: its corners take the throw back.
	const f = fight(['whirl']);
	pack(f, 90, 0, 16, 1e5);
	f.go(.5, 0, -1);
	for (const a of [-.25, 0, .25]) f.go(.36, Math.cos(a * Math.PI), Math.sin(a * Math.PI), () => assert.ok(!f.h.arsenalState.smithWhirl?.out));
	assert.equal(f.stat('whirl'), 1);
	const row = extraRow(f.h, f.room)[0];
	assert.ok(row.length === 6 || row.length === 9);
	f.go(.8, 0, 1);
	assert.equal(f.stat('whirlOut'), 1);
});

test('#687 «Раскрутка»: the circle hits everything around, an empty one does not keep the hammer from the chase', () => {
	const f = fight(['whirl']);
	const ring = Array.from({ length: 10 }, (_, i) => f.foe(Math.cos(i * .628) * 100, Math.sin(i * .628) * 100, 1e5));
	for (let i = 0; i < 6; i++) f.go(.2, Math.cos(i * .8), Math.sin(i * .8));
	assert.ok(ring.every(e => loss(e) > 0));
	const far = fight(['whirl']);
	for (const e of pack(far, 280, -40)) e.speed = 0;
	far.go(.3, 0, -1);
	for (let i = 0; i < 8; i++) far.go(.2, Math.cos(i * .8 - 1), Math.sin(i * .8 - 1));
	assert.ok(far.stat('whirlOut') > 0);
});

test('#750 «Раскрутка» without its second card keeps one hammer on the wire', () => {
	const f = fight(['whirl']);
	pack(f, 150, 60, 12, 1e5);
	f.go(.4, 0, -1);
	f.go(.2, 1, -1);
	f.go(1.6, 1, -1, () => {
		const q = f.h.arsenalState.smithWhirl, line = extraRow(f.h, f.room)?.[0];
		assert.ok(!q?.twin && (!line || line.length <= 15));
	});
	assert.equal(f.stat('smithTwin'), 0);
});

test('#750 «Два молота»: two heads circle opposite each other, then fly one after another into two heaps', () => {
	const f = fight(['whirl', 'smithTwin']);
	const one = pack(f, 170, -60, 12, 1e5), two = pack(f, -170, -140, 9, 1e5);
	for (const e of [...one, ...two]) e.speed = 0;
	f.go(.4, 0, -1);
	f.go(.2, 1, -1);
	assert.equal(extraRow(f.h, f.room)[0][4] & 4, 4);
	let q = null, long = 0;
	f.go(1.8, 1, -1, () => {
		const w = f.h.arsenalState.smithWhirl;
		if (w?.twin?.out) q ??= w;
		long = Math.max(long, extraRow(f.h, f.room)?.[0]?.length ?? 0);
	});
	assert.ok(q, 'the second hammer leaves too');
	assert.equal(long, 24);
	const gap = q.twin.out.at - q.out.at;
	assert.ok(gap >= .1 && gap <= .4, 'a beat between them: ' + gap);
	assert.ok(Math.hypot(q.out.goal.x - q.twin.out.goal.x, q.out.goal.y - q.twin.out.goal.y) > 60, 'each has its own heap');
	assert.ok(q.landed && q.twin.landed);
	assert.ok(one.some(e => loss(e)) && two.some(e => loss(e)));
	f.go(1.2, 1, -1);
	assert.ok(!f.h.arsenalState.smithWhirl, 'both are back in the hand');
	// A lone body gets both.
	const g = fight(['whirl', 'smithTwin']), boss = g.foe(150, 0, 1e6);
	boss.boss = true;
	boss.speed = 0;
	g.go(.4, 0, -1);
	g.go(.2, 1, -1);
	g.go(1.6, 1, -1);
	assert.equal(g.stat('smithTwin'), 1);
});

test('#750 «Два молота»: a body inside the circle is hit about twice as often', () => {
	const dealt = cards => {
		const f = fight(cards), e = f.foe(110, 0, 1e7, 'brute');
		e.speed = e.spd = 0;
		e.elite = true;
		for (let i = 0; i < 10; i++) f.go(.2, Math.cos(i * .8), Math.sin(i * .8), () => { e.x = f.h.x + 110; e.y = f.h.y; });
		return loss(e);
	};
	const ratio = dealt(['whirl', 'smithTwin']) / dealt(['whirl']);
	assert.ok(ratio > 1.5 && ratio < 2.5, ratio);
});

test('#750 «Сплеча»: a stop drops the hammer on the nearest heap, hurts and stuns it, nobody is buried', () => {
	const f = fight(['smithBlow']);
	f.quiet();
	const crowd = pack(f, 60, -24, 9, 1e5);
	f.go(.4, 0, -1);
	assert.equal(f.stat('smithBlow'), 0, 'nothing happens on the run');
	f.go(.4);
	assert.equal(f.stat('smithBlow'), 1);
	const hit = crowd.filter(e => loss(e) > 0);
	assert.ok(hit.length >= 6);
	assert.ok(hit.every(e => e.stunT > f.room.time && !e.hold));
	const alone = fight(['smithBlow']);
	alone.foe(400, 0);
	alone.go(1);
	assert.equal(alone.stat('smithBlow'), 0, 'standing without a chase keeps the hammer');
});

test('#750 «Сплеча»: whoever made him stop from further off gets the blow, not the bare ground', () => {
	for (const x of [140, 175, 200]) {
		const f = fight(['smithBlow']);
		f.quiet();
		const big = f.foe(x, 0, 1e5, 'brute');
		big.speed = big.spd = 0;
		f.go(.6);
		assert.equal(f.stat('smithBlow'), 1, x);
		assert.ok(loss(big) > 0, 'missed at ' + x);
	}
});

test('#750 «Сплеча»: with grown decks a stop by a lone boss or a brute does not cost damage', () => {
	const ids = Object.keys(common).filter(id => Array.isArray(common[id]) && common[id][1] < 5), real = Math.random;
	const deck = seed => {
		const random = generator(seed), out = [], taken = {};
		while (out.length < 25) {
			const open = ids.filter(id => allowed(taken, id, 'smith')), id = open[Math.floor(random() * open.length)];
			taken[id] = (taken[id] || 0) + 1;
			out.push(id);
		}
		return out;
	};
	const dealt = (cards, seed, boss) => {
		Math.random = generator(seed);
		try {
			const f = fight(cards), big = f.foe(110, 0, 1e7, 'brute');
			big.speed = big.spd = 0;
			big.boss = boss;
			f.go(12);
			return loss(big);
		} finally { Math.random = real; }
	};
	for (const boss of [true, false]) {
		let plain = 0, card = 0;
		for (let seed = 1; seed <= 12; seed++) {
			const cards = deck(seed * 7919);
			plain += dealt(cards, seed, boss);
			card += dealt([...cards, 'smithBlow'], seed, boss);
		}
		assert.ok(plain > 0 && card >= plain * .85, `${boss ? 'boss' : 'brute'}: ${(card / plain).toFixed(2)} of the plain damage`);
	}
});

test('#750 «Раскол»: the split runs from the blow through a stretched chase and stops at its end', () => {
	const run = cards => {
		const f = fight(cards);
		f.quiet();
		const line = Array.from({ length: 18 }, (_, i) => f.foe(60 + i * 34, 0, 1e5)), aside = f.foe(260, 120, 1e5);
		for (const e of [...line, aside]) e.speed = 0;
		f.go(.3, -1, 0);
		f.go(.7);
		return { f, line, aside, hit: line.filter(e => loss(e) > 0).length };
	};
	const plain = run(['smithBlow']), split = run(['smithBlow', 'smithCrack']);
	assert.equal(plain.f.stat('smithCrack'), 0);
	assert.ok(split.hit >= plain.hit + 5, `${split.hit} against ${plain.hit}`);
	assert.equal(loss(split.aside), 0, 'only those on its way');
	assert.equal(loss(split.line.at(-1)), 0, 'it has an end');
});

test('#750 «Наковальня»: a dash leaves it behind, it stays until the next dash and only a hammer makes it ring', () => {
	const f = fight(['smithAnvil']);
	f.quiet();
	const from = [f.h.x, f.h.y];
	assert.equal(extraRow(f.h, f.room), null);
	assert.ok(f.dash(-1, 0));
	f.go(.3, -1, 0);
	const q = f.h.arsenalState.smithAnvil;
	assert.deepEqual([q.x, q.y], from);
	const crowd = pack(f, q.x - f.h.x - 24, q.y - f.h.y - 24, 9, 1e5);
	f.go(11, -1, 0);
	assert.equal(f.h.arsenalState.smithAnvil, q, 'still there when the next dash is nearly ready');
	assert.equal(f.stat('smithAnvil'), 0);
	assert.ok(crowd.every(e => !loss(e)), 'it does nothing by itself');
	f.go(1.5, -1, 0);
	assert.ok(f.dash(-1, 0));
	assert.notEqual(f.h.arsenalState.smithAnvil, q);
});

test('#750 «Наковальня»: a turn right after the dash reaches it, the wave hurts all around, a wall of distance does not ring', () => {
	const f = fight(['whirl', 'smithAnvil']);
	f.go(.3, -1, 0);
	assert.ok(f.dash(-1, 0));
	f.go(.17, -1, 0);
	const q = f.h.arsenalState.smithAnvil;
	const around = Array.from({ length: 8 }, (_, i) => f.foe(q.x - f.h.x + Math.cos(i * .785) * 120, q.y - f.h.y + Math.sin(i * .785) * 120, 1e5));
	for (const e of around) e.speed = 0;
	f.go(.5, 0, -1);
	f.go(.8, 1, -1);
	assert.ok(f.stat('smithAnvil') >= 1, 'rushed, turned, rang');
	assert.ok(around.every(e => loss(e) > 0), 'everybody around is struck');
	const far = fight(['whirl', 'smithAnvil']);
	assert.ok(far.dash(-1, 0));
	far.go(2, -1, 0);
	pack(far, -90, 0, 9, 1e5);
	far.go(.5, 0, -1);
	far.go(1, 1, -1);
	assert.ok(far.stat('whirl') > 0);
	assert.equal(far.stat('smithAnvil'), 0);
});

test('#750 «Наковальня»: one throw rings once, a stop beside it strikes the iron, a split reaches it from afar', () => {
	const f = fight(['smithAnvil']);
	assert.ok(f.dash(-1, 0));
	f.go(.2, -1, 0);
	const q = f.h.arsenalState.smithAnvil, e = f.foe(q.x - f.h.x + 20, 0, 1e6);
	e.speed = 0;
	f.h.weapons.get('orbit').t = 0;
	f.go(.1);
	f.quiet();
	f.go(1.2);
	assert.equal(f.stat('smithAnvil'), 1);
	const g = fight(['smithBlow', 'smithAnvil']);
	g.quiet();
	assert.ok(g.dash(-1, 0));
	g.go(.2, -1, 0);
	const at = g.h.arsenalState.smithAnvil;
	g.go(.35, 1, 0);
	g.foe(at.x - g.h.x + 90, 40, 1e5);
	g.go(.5);
	assert.equal(g.stat('smithBlow'), 1);
	assert.equal(g.stat('smithAnvil'), 1);
	const k = fight(['smithBlow', 'smithCrack', 'smithAnvil']);
	k.quiet();
	assert.ok(k.dash(-1, 0));
	k.go(.5, -1, 0);
	const heap = pack(k, 60, -24, 9, 1e5);
	for (const o of heap) o.speed = 0;
	k.go(.8);
	assert.equal(k.stat('smithCrack'), 1);
	assert.equal(k.stat('smithAnvil'), 1, 'the split has run into the anvil');
});

test('#750 «Наковальня»: a boss takes most of an aimed ring, a hammer brushing the iron on its circle gives him little', () => {
	// The share of the ring that reaches the boss, by the way the hammer came.
	const share = (cards, play) => {
		const f = fight(cards), took = [];
		f.quiet();
		assert.ok(f.dash(-1, 0));
		f.go(.2, -1, 0);
		const q = f.h.arsenalState.smithAnvil, boss = f.foe(q.x - f.h.x + 70, 0, 1e7), hurt = f.room.hurtEnemy;
		boss.boss = true;
		boss.speed = 0;
		f.room.hurtEnemy = function (e, power, h, src, ...rest) {
			if (e === boss && src?.arsenalEffect === 'smithAnvil') took.push(power / f.h.arsenalState.smithWaves[0].power);
			return hurt.call(this, e, power, h, src, ...rest);
		};
		play(f);
		assert.ok(took.length, cards.join());
		return took[0];
	};
	const aimed = share(['smithBlow', 'smithAnvil'], f => { f.go(.35, 1, 0); f.go(.6); });
	const grazed = share(['whirl', 'smithAnvil'], f => { f.go(.5, 0, -1); f.go(.8, 1, -1); });
	assert.ok(aimed >= .7 && grazed <= aimed / 3, `${aimed} and ${grazed}`);
});

test('#750 «Наковальня»: a ring on its way runs out where it began, even if the smith rushes off again', () => {
	// The hammer rings the hot iron, `again` puts a new anvil two ticks later.
	const run = (cards, play, again) => {
		const seen = new Map([[1, []], [2, []]]);
		const f = fight([...cards, 'smithHeat'], { ally: 'knight', send: (pid, m) => {
			if (m.t === 's') for (const e of m.fx ?? []) if (e[0] === 'forgefx' && e[2] === 30) seen.get(pid)?.push(e.slice(2));
		} });
		f.room.heroes.get(2).x = f.h.x + 260; // sees the anvil from aside
		f.quiet();
		assert.ok(f.dash(-1, 0));
		f.go(.2, -1, 0);
		const q = f.h.arsenalState.smithAnvil, spot = [q.x, q.y], hits = [], hurt = f.room.hurtEnemy;
		const put = (name, x, y) => Object.assign(f.foe(q.x - f.h.x + x, q.y - f.h.y + y, 1e7), { name, speed: 0 });
		put('near', 30, 0);
		put('far', 0, 150);
		put('boss', 0, -150).boss = true;
		q.heat = 2;
		q.rang = f.room.time - 1;
		const before = q.rang;
		f.room.hurtEnemy = function (e, power, h, src, ...rest) {
			if (src?.arsenalEffect === 'smithAnvil') hits.push([e.name, Math.round(power * 100) / 100]);
			return hurt.call(this, e, power, h, src, ...rest);
		};
		let rang = null, fresh = null;
		// Until the first ring is over, before the hammer can ring once more.
		for (let i = 0; i < 90 && !(rang !== null && f.room.time - rang > .3); i++) {
			f.go(dt, ...play(i * dt));
			if (q.rang === before) continue;
			rang ??= f.room.time;
			if (again && !fresh && f.room.time - rang > .05) {
				f.h.dashReadyAt = 0;
				assert.ok(f.dash(-1, 0));
				fresh = f.h.arsenalState.smithAnvil;
				assert.notEqual(fresh, q);
				assert.deepEqual([fresh.heat, fresh.rang < 0], [0, true], 'the new anvil is cold and silent');
				assert.ok(hits.every(([name]) => name === 'near'), 'the ring has not reached the far ones yet');
			}
		}
		assert.ok(rang !== null && (!again || fresh), cards.join());
		return { spot, seen, rang, first: new Map([...hits].reverse()), n: name => hits.filter(h => h[0] === name).length };
	};
	const blow = t => t < .35 ? [1, 0] : [0, 0], turn = t => t < .5 ? [0, -1] : [1, -1];
	for (const [cards, play, part] of [[['smithBlow', 'smithAnvil'], blow, .8], [['whirl', 'smithAnvil'], turn, .2]]) {
		const plain = run(cards, play, false), rushed = run(cards, play, true);
		for (const r of [plain, rushed]) {
			for (const name of ['near', 'far', 'boss']) assert.equal(r.n(name), 1, `${cards}: ${name} is hit once`);
			assert.ok(Math.abs(r.first.get('boss') / r.first.get('far') - part) < .01, 'the share of the boss');
			for (const pid of [1, 2]) {
				assert.equal(r.seen.get(pid).length, 1, 'both see one ring');
				const [, x, y, radius, n, contactMs] = r.seen.get(pid)[0];
				assert.deepEqual([x, y, n, contactMs], [...r.spot.map(Math.round), 2, Math.round(r.rang * 1000)]);
				assert.ok(radius > 165);
			}
		}
		assert.deepEqual([...rushed.first], [...plain.first]);
	}
});

test('#750 «Пока горячо»: every blow in a row rings wider and harder, a rest cools it', () => {
	const rings = cards => {
		const f = fight(cards), out = [];
		f.quiet();
		assert.ok(f.dash(-1, 0));
		f.go(.2, -1, 0);
		f.go(.45, 1, 0);
		const q = f.h.arsenalState.smithAnvil, e = f.foe(q.x - f.h.x + 60, 0, 1e7);
		e.speed = 0;
		let seen = 0;
		f.go(8, 0, 0, () => { e.x = q.x + 60; e.y = q.y; const w = f.h.arsenalState.smithWaves?.at(-1); if (q.rang !== seen && w) { seen = q.rang; out.push([w.r, w.power, q.heat]); } });
		return { f, q, out };
	};
	const plain = rings(['smithBlow', 'smithAnvil']).out;
	assert.ok(plain.length >= 4 && plain.every(r => r[0] === plain[0][0] && r[1] === plain[0][1] && r[2] === 0));
	const { f, q, out } = rings(['smithBlow', 'smithAnvil', 'smithHeat']);
	for (let i = 1; i < 5; i++) assert.ok(out[i][0] > out[i - 1][0] && out[i][1] > out[i - 1][1], 'step ' + i);
	assert.ok(out.length < 6 || out[5][0] === out[4][0], 'there is a limit');
	assert.equal(q.heat, 4);
	f.go(9, -1, 0);
	assert.equal(heat(q, f.room.time), 0);
});

const ALL = ['whirl', 'smithTwin', 'smithBlow', 'smithCrack', 'smithAnvil', 'smithHeat'];
const sets = [];
for (let mask = 1; mask < 64; mask++) {
	const set = ALL.filter((_, i) => mask & 1 << i);
	const odd = [1, 3, 5].some(i => mask & 1 << i && !(mask & 1 << i - 1));
	if (!odd && set.length <= 4) sets.push(set);
}

test('#687 smith never holds bosses, elites or guards, alone or with all the moves', () => {
	for (const set of sets) {
		const f = fight(set);
		const big = [f.foe(120, 0, 1e7), f.foe(90, 50, 1e7), f.foe(90, -50, 1e7)];
		big[0].boss = true;
		big[1].elite = true;
		big[2].outpost = 1;
		pack(f, 60, -20, 6, 1e5);
		for (let i = 0; i < 12; i++) {
			if (i === 3) f.dash(-1, 0);
			f.go(.3, i % 4 ? Math.cos(i) : 0, i % 4 ? Math.sin(i) : 0, () => assert.ok(big.every(e => !e.hold)));
		}
		assert.ok(loss(big[0]) > 0, set.join());
	}
});

test('#750 on the screen only those fly and lose their warning whom the server has really knocked down', async () => {
	const { skins } = await import('../public/js/evo-smith.js');
	for (const set of [['whirl', 'smithTwin', 'smithAnvil', 'smithHeat'], ['smithBlow', 'smithCrack', 'smithAnvil', 'smithHeat']]) {
		const f = fight(set), firm = [f.foe(120, 0, 1e7), f.foe(90, 50, 1e7), f.foe(90, -50, 1e7), f.foe(70, 70, 1e7, 'brute')];
		firm[0].boss = true;
		firm[1].elite = 'swift';
		firm[2].champion = true;
		const crowd = pack(f, 60, -20, 9, 1e6);
		let prev = null, flown = 0;
		const look = (extra, before, t) => {
			const shown = new Set(), list = f.room.enemies, b = { eIdx: new Map(list.map((e, i) => [e.id, i * 2])), e: list.flatMap(() => [0, 0]) };
			skins({ game: { view: { b } }, row: [1], own: true, x: f.h.x, y: f.h.y, tm: f.room.time, t, state: [], extra, prevExtra: before, events: [] },
				id => shown.add(id), () => {});
			return shown;
		};
		for (let i = 0; i < 40; i++) {
			if (i === 3 || i === 9) { f.h.dashReadyAt = 0; f.dash(i === 3 ? -1 : 1, 0); }
			f.go(.3, i % 4 ? Math.cos(i) : 0, i % 4 ? Math.sin(i) : 0, () => {
				const extra = extraRow(f.h, f.room), held = new Set(f.room.enemies.filter(e => e.hold).map(e => e.id));
				// In the middle of the run, and right after F5, when there is no packet before this one.
				const running = look(extra, prev, 1), fresh = look(extra, null, 1);
				assert.deepEqual([...fresh].sort(), [...held].sort(), 'after F5');
				assert.deepEqual([...running].sort(), [...fresh].sort());
				for (const e of firm) assert.ok(!look(extra, prev, .5).has(e.id) && !e.hold, set.join());
				assert.ok(f.room.enemies.every(e => !e.hold || !(e.windT > 0)), 'a led body has no warning to lose');
				flown += held.size;
				prev = extra;
			});
		}
		assert.ok(flown > 0 && crowd.length && firm.every(e => loss(e) > 0), set.join());
	}
});

test('#687 a fall, a leave or a jump drops every led body, the revived smith starts clean', () => {
	for (const change of ['down', 'offline', 'jump', 'leave']) {
		let held = false;
		const f = fight(['whirl', 'smithTwin', 'smithBlow', 'smithAnvil'], { ally: 'knight' });
		const crowd = pack(f, 60, -30, 16, 1e6);
		f.go(.4, 0, -1);
		f.go(.45);
		f.dash(-1, 0);
		f.go(.3, -1, 0);
		f.go(.6, 0, -1, () => { held ||= crowd.some(e => e.hold); });
		assert.ok(held && f.h.arsenalState.smithAnvil, change);
		if (change === 'down') f.h.st = 1;
		if (change === 'offline') f.h.offline = true;
		if (change === 'jump') { f.h.dash = f.h.dashPath = null; f.h.x += 700; }
		if (change === 'leave') f.room.removePlayer(1);
		for (let i = 0; i < (change === 'leave' ? 300 : 3); i++) f.room.tick(dt);
		assert.ok(crowd.every(e => !e.hold), change + ' lets everybody go');
		assert.equal(extraRow(f.h, f.room), null);
		if (change !== 'down') continue;
		f.h.st = 0;
		f.h.hp = f.h.maxHp;
		f.go(.3, 0, -1);
		assert.ok(!f.h.arsenalState.smithAnvil && !f.h.arsenalState.smithWhirl);
	}
});

test('#687 the moves never hurt, push or credit an ally', () => {
	const f = fight(['whirl', 'smithBlow', 'smithAnvil', 'smithHeat'], { ally: 'knight' });
	const b = f.room.heroes.get(2);
	b.x = f.h.x + 90;
	b.y = f.h.y;
	b.arsenal = null;
	const spot = [b.x, b.y], hp = b.hp;
	pack(f, 70, -30, 16, 1e5);
	f.go(.4, 0, -1);
	f.go(.4);
	f.dash(-1, 0);
	f.go(3, -1, 1);
	assert.deepEqual([b.x, b.y], spot);
	assert.equal(b.hp, hp);
	assert.equal(b.arsenalStats?.smithAnvil, undefined);
});

test('#687 every build lives through a 20 second early and late crowd and its row stays short', t => {
	t.mock.method(Math, 'random', generator(687));
	for (const [i, set] of sets.entries()) {
		const at = i % 2 ? 60 : 280, f = fight(set, { at });
		const types = at < 100 ? ['ghoul', 'bat', 'wisp'] : ['ghoul', 'skel', 'brute', 'bat'];
		let a = 0;
		for (let k = 0; k < 40; k++) {
			while (f.room.enemies.length < 45) { a += 2.4; f.foe(Math.cos(a) * 260, Math.sin(a) * 260, 160, types[Math.floor(a) % types.length]); }
			if (k === 4 || k === 30) f.dash(Math.cos(k), Math.sin(k));
			const still = k % 5 === 0;
			f.go(.5, still ? 0 : Math.cos(Math.floor(k / 3) * 1.4), still ? 0 : Math.sin(Math.floor(k / 3) * 1.4), () => {
				const r = extraRow(f.h, f.room);
				if (r) assert.ok(r.flat().every(Number.isInteger) && JSON.stringify(r).length < 900, set.join());
			});
		}
		for (const id of set) assert.ok(f.stat(id) > 0, id + ' in ' + set);
	}
});

test('#867 Коромысло даёт два или четыре пути. На вершине концы проходят четверть оборота', () => {
	for (const rank of [1,2,3]) {
		const f = arena(); f.h.smithy.paths = { hammerYoke:rank };
		f.foe(190); f.cast();
		const arms = f.h.arsenalState.evo;
		assert.equal(arms.length,rank === 1 ? 2 : 4);
		assert.equal(new Set(arms.map(q=>Math.round(Math.atan2(q.end.y,q.end.x)*100))).size,arms.length);
		f.advance(Math.ceil((arms[0].out + .19) / dt));
		assert.equal(arms[0].head.y > 150,rank === 3);
	}
});

test('#867 Тяжёлый молот расширяет удар до 80/110 и раскалывает дальнюю землю через четверть секунды', () => {
	for (const rank of [1,2,3]) {
		const f = arena(); f.h.smithy.paths = { heavyHammer:rank };
		f.foe(140); f.cast();
		const q = f.h.arsenalState.evo[0], far = f.foe(q.end.x,135);
		f.advance(Math.ceil(q.out/dt));
		assert.equal(f.r.fx.find(ev=>ev[0]==='forgefx' && ev[2]===4)[5],rank === 1 ? 80 : 110);
		assert.equal(loss(far),0);
		f.advance(Math.ceil(.26/dt));
		assert.equal(loss(far)>0,rank === 3);
	}
});

test('#867 Длинная цепь достаёт дальнего, возвращается в полную силу и расчищает дорогу на третьей ступени', () => {
	for (const rank of [0,1,2,3]) {
		const f = arena(); f.h.smithy.paths = { longChain:rank };
		f.h.mods.critChance = 0;
		const e = f.foe(340), elite = f.foe(310); elite.elite = true;
		f.cast();
		if (!rank) { assert(!row(f.h,f.r)); continue; }
		const q = f.h.arsenalState.evo[0];
		assert(q.end.x >= 340 && q.end.x <= 370);
		f.advance(Math.ceil((q.out+.20)/dt)); const outgoing = loss(e);
		f.advance(Math.ceil(.42/dt));
		assert(outgoing>0 && loss(e)>outgoing);
		if (rank === 3) f.r.moveEnemies(dt, [f.h]);
		assert.equal(Math.abs(e.y) > e.r + 12, rank === 3);
		assert(e.x >= 340);
		assert(elite.x>280);
		if (rank>=2) assert(loss(e)-outgoing > outgoing);
	}
});

test('#867 Возврат очищает обе стороны всей полосы, сохраняет урон и чужое управление', () => {
	for (const rank of [2, 3]) {
		const { r, h, foe, cast, advance, power } = arena();
		h.smithy.paths = { longChain: rank };
		h.mods.critChance = 0;
		foe(330);
		cast();
		const q = h.arsenalState.evo[0];
		advance(Math.floor((q.out + .23) / dt));
		const crowd = Array.from({length: 18}, (_, i) => {
			const x = 35 + i * 16, y = [0, 8, -8][i % 3];
			return { e: foe(x,y), x, y };
		});
		const boss = foe(250), elite = foe(220), horns = foe(160), immune = foe(280);
		boss.boss = elite.elite = true;
		horns.hornCarrier = 2;
		immune.immuneT = r.time + 1;
		advance(1);
		assert(!boss.chain && !elite.chain && !immune.chain && !horns.chain);
		if (rank === 3) {
			// Рывок с якорем начинается в том же такте, пока тела летят от цепи.
			const bait = Array.from({length:5}, (_, i) => foe(70, 70+i*12));
			h.bossItems.ids.push('anchor');
			bossDash(r,h);
			assert(bait.every(e => e.chain && e.anchorUntil > r.time));
		}
		for (const {e} of crowd) {
			close(loss(e), power);
			assert.equal(!!e.chain, rank === 3);
			assert.equal(e.anchorUntil, undefined);
		}
		assert.equal(horns.hornCarrier, 2);
		assert(!horns.chain);
		if (rank === 2) continue;
		// Проверяем конечные позиции из штатного шага движения, включая тела на оси.
		while (row(h,r)) {
			advance(1);
			r.moveEnemies(dt, [h]);
		}
		for (const {e,x,y} of crowd) {
			assert(!e.chain && Math.hypot(e.x-h.x,e.y-h.y) >= Math.hypot(x,y));
			assert(Math.abs(e.y) > e.r + 12 && e.x > x);
			if (y) assert.equal(Math.sign(e.y), Math.sign(y));
		}
	}
});

test('#867 Последнее касание у руки освобождает полосу в такт возврата', () => {
	const { r, h, foe, cast, advance } = arena();
	h.smithy.paths = { longChain: 3 };
	foe(320);
	cast();
	const q = h.arsenalState.evo[0];
	while (r.time + dt < q.at + q.out + .23 + .34) advance(1);
	const late = foe(8, -6);
	advance(1);
	assert.equal(row(h,r), null);
	assert(loss(late) > 0 && !late.chain);
	assert(late.y < -late.r - 12 && late.x > 8);
});

test('#867 Цепь не перехватывает начавшийся рывок с Теневым якорем', () => {
	const { r, h, foe, cast, advance } = arena();
	h.smithy.paths = { longChain: 3 };
	foe(320);
	cast();
	const q = h.arsenalState.evo[0];
	advance(Math.floor((q.out+.23)/dt));
	const group = Array.from({length:5}, (_,i) => foe(80+i*18));
	h.bossItems.ids.push('anchor');
	bossDash(r,h);
	const paths = group.map(e => e.chain);
	advance(Math.ceil(.4/dt));
	for (const [i,e] of group.entries()) {
		assert(loss(e)>0);
		assert.equal(e.chain,paths[i]);
		assert.equal(e.chain.x1,h.x);
	}
});

test('#867 Наковальни хранят свой жар, вытесняется старейшая, вершина выбивает раскалённый молот', () => {
	for (const rank of [1,2,3]) {
		const f=fight(['smithAnvil']); f.h.smithy.paths={smithAnvil:rank};
		f.foe(35,0,1e6); f.go(.1);
		for(let i=0;i<4;i++) {
			f.h.dashReadyAt=0; assert(f.dash(1,0)); f.go(.32,1,0);
		}
		const s=f.h.arsenalState;
		assert.equal(s.oldAnvils.length,Math.min(2,rank));
		assert(s.oldAnvils.every(q=>q.born<s.smithAnvil.born));
		f.foe(50,0,1e6); f.go(2);
		assert.equal(f.stat('anvil')>0,rank===3);
	}
});

test('#867 Раскрутка расширяет орбиту, удваивает бросок и выпускает родной молот из точки падения', () => {
	const lengths = [];
	for (const rank of [0,1,2,3]) {
		const f = fight(['whirl']); f.h.smithy.paths = { whirl:rank };
		for (const e of pack(f,150,60,12,1e5)) e.speed = 0;
		const far = f.foe(380,150,1e6); far.speed = 0;
		f.go(.4,0,-1);
		let q, launch, released;
		f.go(2.5,1,-1,() => {
			const w=f.h.arsenalState.smithWhirl;
			if (w && !q) q=w;
			if (w?.out && !launch) launch={x:f.h.x,y:f.h.y};
			released ||= f.h.arsenalState.evo?.find(arm => !arm.main && !arm.hand);
		});
		assert(q?.landed && launch);
		assert.equal(q.wider,rank>0);
		lengths.push(Math.hypot(q.out.to.x-launch.x,q.out.to.y-launch.y));
		assert.equal(!!released,rank===3);
		if (released) assert.deepEqual(released.start,q.out.to);
	}
	assert(Math.abs(lengths[2]-Math.min(600,2*lengths[1]))<1);
});

test('#867 Сплеча расширяет удар и повторяет его через 0,35 с. Вершина сразу бросает родной молот', () => {
	for (const rank of [1,2,3]) {
		const f=fight(['smithBlow']); f.h.smithy.paths={smithBlow:rank}; f.quiet();
		const e=f.foe(60,0,1e6); e.speed=0;
		const hits=[];
		// Снимки опустошают очередь. Читаем события через тот же выход, что и клиент.
		const original=f.room.snapshot.bind(f.room);
		f.room.snapshot=()=>{const snap=original();hits.push(...snap.fx.filter(fx=>fx[0]==='forgefx' && fx[2]===20));return snap;};
		f.go(.93);
		assert.equal(hits.length,rank>=2 ? 2 : 1);
		assert(hits.every(fx=>fx[5]===135));
		assert.equal(f.stat('path'),rank===3 ? 1 : 0);
	}
});

for (const move of ['smithBlow', 'whirl']) test('#867 Бросок из приёма сохраняет силу замаха · ' + move, () => {
	const f = fight([move]);
	f.h.smithy.paths = { [move]: 3 };
	f.quiet();
	for (const e of pack(f, 150, 60, 12, 1e5)) e.speed = 0;
	f.foe(60, 0, 1e6).speed = 0;
	f.foe(380, 150, 1e6).speed = 0;
	Object.assign(f.h.bossItems, { ids: ['lamp'], flames: 2, nextFlame: Infinity });
	if (move === 'whirl') f.go(.4, 0, -1);
	let launchPower, child;
	f.go(2.5, move === 'whirl' ? 1 : 0, move === 'whirl' ? -1 : 0, () => {
		const s = f.h.arsenalState;
		if (launchPower === undefined && (s.smithSlam || s.smithWhirl)) {
			launchPower = f.h.arsenalPower;
			f.h.bossItems.flames = 0;
			f.h.mods.dmgMul *= 2;
		}
		child ??= s.evo?.find(q => !q.main && !q.hand);
	});
	assert.ok(child && launchPower > 0);
	assert.equal(child.damage, launchPower);
	assert.ok(child.src.lampBoost);
});
