import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Room } from './game.js';
import { TICK_HZ } from '../public/shared/content.js';
import { allowed, common, gearOf, generator, specs } from '../public/shared/arsenal.js';
import { tickArsenal } from './arsenal-combat.js';
import { aim, fire, row, extraRow } from './evo-smith.js';
import { requestDash } from './mobility.js';
import { owedTo } from './evo-puppet.js';
import { POSE } from './evo-smith-folk.js';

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
function fight(cards, { ally = null, at = 100, hp = 1e6 } = {}) {
	const room = new Room('SMITH', () => {}, { smithy: true, forgeItems: true, forgeLevels: true });
	room.setMode('lunch');
	room.addPlayer(1, 'A', 'smith');
	if (ally) room.addPlayer(2, 'B', ally);
	assert.ok(room.start());
	room.spawn = () => {};
	room.events.next = room.nextEliteT = room.nextInvasionT = Infinity;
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
	const posed = code => room.enemies.filter(e => !e.dead && e.hold?.h === h && e.hold.data?.code === code);
	const stat = id => h.arsenalStats?.[id] ?? 0;
	const quiet = () => { h.weapons.get('orbit').t = 1e9; };
	return { room, h, foe, go, dash, posed, stat, quiet };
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

test('#687 «Юла»: one knocked body spins among its own and every new turn whips it wider', () => {
	const f = fight(['whirl', 'smithTop']);
	pack(f, 140, 40, 16, 1e5);
	f.go(.4, 0, -1);
	f.go(.2, 1, -1);
	f.go(1.6, 1, -1, () => assert.ok(f.posed(POSE.top).length <= 1));
	const [top] = f.posed(POSE.top);
	assert.ok(top);
	assert.ok(f.stat('smithTop') > 0);
	f.go(.8, 0, 1);
	assert.ok(f.stat('smithLash') >= 1);
	assert.ok(top.hold.data.dir > 0, 'the client draws it wider');
	f.go(12, 1, 0);
	assert.notEqual(top.hold?.key, 'top', 'it stops at last');
});

test('#687 «По уши»: a stop nails the nearest and the chase trips over the heads', () => {
	const f = fight(['smithNails']);
	f.quiet();
	const crowd = pack(f, 60, -24, 9, 1e5);
	f.go(.4, 0, -1);
	assert.equal(f.stat('smithSlam'), 0, 'nothing happens on the run');
	f.go(.4);
	assert.equal(f.stat('smithSlam'), 1);
	assert.equal(f.posed(POSE.nail).length, 6);
	const at = f.posed(POSE.nail).map(e => [e.x, e.y]);
	f.foe(150, 0, 1e5);
	f.go(2.5, -1, 0);
	assert.deepEqual(f.posed(POSE.nail).slice(0, 6).map(e => [e.x, e.y]), at, 'heads stay in the ground');
	assert.ok(f.stat('smithTrip') > 0);
	f.go(4, -1, 0);
	assert.equal(f.posed(POSE.nail).length, 0);
	assert.ok(crowd.filter(e => loss(e) > 0).length >= 6);
	const alone = fight(['smithNails']);
	alone.foe(400, 0);
	alone.go(1);
	assert.equal(alone.stat('smithSlam'), 0, 'standing without a chase keeps the hammer');
});

test('#687 «По уши»: whoever made him stop from further off gets the blow, not the bare ground', () => {
	for (const x of [140, 175, 200]) {
		const f = fight(['smithNails']);
		f.quiet();
		const big = f.foe(x, 0, 1e5, 'brute');
		big.speed = big.spd = 0;
		f.go(.6);
		assert.equal(f.stat('smithSlam'), 1, x);
		assert.ok(loss(big) > 0, 'missed at ' + x);
	}
});

test('#687 «По уши»: with grown decks a stop by a lone boss or a brute does not cost damage', () => {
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
			card += dealt([...cards, 'smithNails'], seed, boss);
		}
		assert.ok(plain > 0 && card >= plain * .85, `${boss ? 'boss' : 'brute'}: ${(card / plain).toFixed(2)} of the plain damage`);
	}
});

test('#687 «Репка»: a queue pulls a head, pops it by itself, and the next stop pops them all', () => {
	const f = fight(['smithNails', 'smithTurnip']);
	pack(f, 70, -24, 15, 1e5);
	f.go(.2, 0, -1);
	f.go(.4);
	f.go(1, -1, 0);
	assert.ok(f.posed(POSE.pull).length > 0);
	assert.ok(f.posed(POSE.pull).length <= 12);
	f.go(3.5, -1, 0);
	assert.ok(f.stat('smithTurnip') > 0 && f.stat('smithPull') > 0);
	const g = fight(['smithNails', 'smithTurnip']);
	pack(g, 70, -24, 15, 1e5);
	g.go(.2, 0, -1);
	g.go(.4);
	g.go(.9, -1, 0);
	const rows = g.h.arsenalState.smithRows.length, before = g.stat('smithTurnip');
	assert.ok(rows > 0);
	g.go(.4);
	assert.ok(g.stat('smithTurnip') >= before + rows);
	// Heads that nobody pulls jump out as well, wherever the smith has stopped.
	const k = fight(['smithNails', 'smithTurnip']);
	pack(k, 70, -24, 6, 1e5);
	k.go(.2, 0, -1);
	k.go(.4);
	const heads = k.posed(POSE.nail);
	assert.equal(heads.length, 6);
	k.go(1.6, -1, 0);
	assert.equal(k.stat('smithTurnip'), 0, 'nobody to pull');
	k.go(.4);
	assert.equal(k.stat('smithTurnip'), 6);
	assert.ok(heads.every(e => e.hold?.data.code === POSE.pop));
});

test('#687 «Гармошка»: a dash calls the anvil, it hops after the smith through those he leads', () => {
	const f = fight(['smithAccordion']);
	f.quiet();
	pack(f, 40, -30, 16, 1e5);
	f.go(.3, 1, 0);
	assert.equal(extraRow(f.h, f.room), null);
	assert.ok(f.dash(-1, 0));
	f.go(.7, -1, 0);
	assert.equal(f.stat('smithAnvil'), 1);
	assert.ok(f.posed(POSE.flat).length > 1);
	// He walks a circle with the chase at his heels: every landing stays beside him and pays.
	const q = f.h.arsenalState.smithAnvil;
	let n = 1, lost = 0;
	for (let i = 0; i < 24; i++) f.go(.25, Math.cos(2.6 + i * .5), Math.sin(2.6 + i * .5), () => {
		if (q.n > n) { n = q.n; lost += Math.abs(q.from.x - f.h.x) > 600 || Math.abs(q.from.y - f.h.y) > 330; }
	});
	assert.ok(f.stat('smithAnvil') >= 5 && f.stat('smithAnvil') <= 8, f.stat('smithAnvil') + ' blows');
	assert.equal(lost, 0, 'no blow is lost behind the screen');
	f.go(6, -1, 0);
	assert.equal(f.posed(POSE.flat).length, 0);
	assert.equal(extraRow(f.h, f.room), null);
	// A lone boss that has fallen behind still gets every blow.
	const b = fight(['smithAccordion']), boss = b.foe(215, 0, 1e6);
	boss.boss = true;
	boss.speed = 60;
	assert.ok(b.dash(-1, 0));
	for (let i = 0; i < 24; i++) b.go(.25, Math.cos(2.6 + i * .5), Math.sin(2.6 + i * .5));
	assert.equal(b.stat('smithAnvil'), 5);
	assert.equal(boss.hold ?? null, null);
	// With nobody around it keeps up for a while, spends nothing and leaves by itself.
	const g = fight(['smithAccordion']);
	assert.ok(g.dash(-1, 0));
	g.go(1.5, -1, 0);
	assert.ok(g.h.arsenalState.smithAnvil && !g.stat('smithAnvil'));
	g.go(3, -1, 0);
	assert.ok(!g.h.arsenalState.smithAnvil);
});

test('#687 «Плясовая»: the folded follow the smith, listeners dance and a boss is only hurt', () => {
	const f = fight(['smithAccordion', 'smithDance']);
	f.quiet();
	pack(f, 40, -30, 16, 1e5);
	assert.ok(f.dash(-1, 0));
	f.go(1.6, -1, 0);
	assert.ok(f.posed(POSE.band).length > 0 && f.posed(POSE.band).length <= 6);
	f.go(1.4, 0, -1);
	for (const e of f.posed(POSE.band)) assert.ok(Math.hypot(e.x - f.h.x, e.y - f.h.y) < 260, 'the band keeps up');
	const [m] = f.posed(POSE.band), dancers = Array.from({ length: 4 }, (_, i) => f.foe(m.x - f.h.x + 30 + i * 9, m.y - f.h.y, 1e5));
	const boss = f.foe(m.x - f.h.x + 40, m.y - f.h.y + 40, 1e6);
	boss.boss = true;
	let danced = false;
	f.go(.7, 0, -1, () => { danced ||= dancers.some(e => e.hold?.data.code === POSE.dance); });
	assert.ok(danced);
	assert.ok(loss(boss) > 0);
	assert.equal(boss.hold ?? null, null);
	f.go(12, 0, -1);
	assert.equal(f.posed(POSE.band).length, 0);
});

const ALL = ['whirl', 'smithTop', 'smithNails', 'smithTurnip', 'smithAccordion', 'smithDance'];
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

test('#687 a fall, a leave or a jump drops every led body, the revived smith starts clean', () => {
	for (const change of ['down', 'offline', 'jump', 'leave']) {
		const f = fight(['whirl', 'smithTop', 'smithNails', 'smithAccordion'], { ally: 'knight' });
		const crowd = pack(f, 60, -30, 16, 1e6);
		f.go(.4, 0, -1);
		f.go(.45);
		f.dash(-1, 0);
		f.go(.8, -1, 0);
		assert.ok(crowd.some(e => e.hold), change);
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
		assert.ok(!f.h.arsenalState.smithAnvil && !f.h.arsenalState.smithTop);
	}
});

test('#687 the moves never hurt, push or credit an ally', () => {
	const f = fight(['whirl', 'smithNails', 'smithAccordion', 'smithDance'], { ally: 'knight' });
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
