import { test } from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { Room } from './game.js';
import { HERO_VERBS, PLAYER_RADIUS, TICK_HZ } from '../public/shared/content.js';
import { gearOf } from '../public/shared/arsenal.js';
import { doublePos } from './hero-verbs.js';
import { arsenalRow } from './arsenal-combat.js';
import { harmless as calmOnServer, held } from './evo-puppet.js';
import { evolutionCards } from '../public/shared/evolutions.js';
import { rideHeading } from '../public/shared/evo-mount.js';
import { FLIGHT } from './evo-witch-flight.js';
import { CIRCLE, TOAD } from './evo-witch-circle.js';
import { PATH } from './evo-witch-path.js';

registerHooks({ resolve: (name, context, next) => next(name.startsWith('/shared/') ? new URL('../public' + name, import.meta.url).href : name, context) });
const { P } = await import('../public/js/game.js');
const { collectSkins, weaponStatus } = await import('../public/js/evo-weapons.js');
const { harmless: calmOnClient } = await import('../public/js/squad-clarity.js');

function setup(cards, ally = false) {
	const events = [];
	const room = new Room('LURE', (pid, msg) => {
		if (pid === 1 && msg.t === 's') events.push(...msg.fx);
	}, { smithy: true, forgeItems: true, forgeLevels: true });
	room.setMode('lunch');
	room.addPlayer(1, 'Ведьма', 'witch');
	if (ally) room.addPlayer(2, 'Друг', ally === true ? 'ranger' : ally);
	assert(room.start());
	const h = room.heroes.get(1), other = room.heroes.get(2);
	h.x = h.y = 0;
	h.arsenal = gearOf(cards);
	room.spawn = () => {};
	room.enemies.length = 0;
	if (other) { other.x = 990; other.y = 0; }
	const dash = () => room.handle(1, { t: 'dash', x: 1, y: 0, run: room.runLog.id, request: 1, expiresAt: Date.now() + 1400 });
	function mob(x, y = 0, type = 'ghoul') {
		const e = room.spawnEnemy(type, [h], 150, [x, y]);
		e.hp = e.maxHp = 1e5;
		return e;
	}
	function tick(n) { for (let i = 0; i < n; i++) room.tick(1 / TICK_HZ); }
	return { room, h, other, dash, mob, tick, events };
}

test('#685 A normal dash retains the old double, no charm or explosion', () => {
	const { h, room, dash, mob, tick } = setup([]);
	mob(-100);
	dash();
	tick(8);
	assert.equal(h.x, 180);
	assert.equal(doublePos(room, h).x, 0);
	assert.equal(h.verb.hold.until, HERO_VERBS.witch.dashHold);
	assert.equal(arsenalRow(h, room)[8], undefined);
	tick(75);
	assert.equal(doublePos(room, h).x, 180);
	assert(!h.arsenalStats?.sabbath);
});

test('#685 Three distinct pursuers raise at most three copies, which fire real sparks and never reproduce', () => {
	const { h, room, dash, mob, tick } = setup(['sabbath', 'teeth', 'special', 'flag', 'blast']);
	for (let k = -2; k <= 2; k++) mob(-128 * Math.cos(k * .86), 128 * Math.sin(k * .86));
	let hits = 0;
	const hurt = room.hurtEnemy.bind(room);
	room.hurtEnemy = (e, amount, owner, src, ...rest) => {
		if (src?.sabbath) { assert.equal(owner, h); assert.equal(src.weapon, 'bolt'); hits++; }
		return hurt(e, amount, owner, src, ...rest);
	};
	dash();
	tick(50);
	assert.equal(h.arsenalStats.summon, 3);
	assert.equal(h.arsenalState.evo.joined.size, 3);
	assert.equal(arsenalRow(h, room)[8].length, 8);
	tick(35);
	assert(hits > 0);
	assert(!h.arsenalState.evo);
	assert.equal(h.arsenalStats.cackle, undefined);
});

test('#685 Cackle detonates once at dash origin, never on a downed or disconnected witch', () => {
	for (const cancel of ['none', 'down', 'offline']) {
		const { h, room, dash, mob, tick, events } = setup(['sabbath', 'cackle'], true);
		mob(-80);
		let hits = 0;
		const hurt = room.hurtEnemy.bind(room);
		room.hurtEnemy = (e, damage, owner, src, ...rest) => {
			if (src?.arsenalEffect === 'sabbath') hits++;
			return hurt(e, damage, owner, src, ...rest);
		};
		dash();
		tick(15);
		if (cancel === 'down') { h.st = 1; h.bleed = 10; }
		if (cancel === 'offline') h.offline = true;
		tick(59);
		assert.equal(hits, 0);
		tick(8);
		const fx = [...events, ...room.fx].filter(f => f[0] === 'forgefx' && f[1] === 1 && f[2] === 1);
		assert.equal(fx.length, Number(cancel === 'none'));
		assert.equal(hits, Number(cancel === 'none'));
		if (hits) assert.deepEqual(fx[0].slice(3), [0, 0, 122]);
	}
});

test('#685 Neither the dash exit nor the route to a teammate is a lure. Entering the path cancels it immediately', () => {
	const { h, other, dash, tick, mob } = setup(['sabbath'], true);
	const target = mob(-210), front = mob(295), special = mob(-180, 95, 'spitter');
	dash();
	tick(8);
	const q = h.arsenalState.evo;
	assert(q.pulling.has(target.id));
	assert(!q.pulling.has(front.id));
	assert(!q.pulling.has(special.id));
	other.x = -40;
	tick(1);
	assert(!q.pulling.has(target.id));
	assert(other.x - target.x > PLAYER_RADIUS + target.r);
	assert.equal(other.hp, other.maxHp);
	assert.equal(q.copies.length, 0);
});

test('#685 An enemy targeting someone else never changes course toward the witch', () => {
	const { h, other, tick, dash, mob } = setup(['sabbath'], true);
	other.x = -100;
	const target = mob(-230), side = mob(0, -180);
	dash();
	tick(12);
	const q = h.arsenalState.evo;
	assert(!q.pulling.has(target.id) && !q.pulling.has(side.id));
	assert.equal(q.copies.length, 0);
});

test('#685 The pull cannot hand a chase to a stationary ally beside the double, on either side', () => {
	for (const side of [-1, 1]) for (const gap of [94, 350]) {
		const { h, other, dash, mob, tick } = setup(['sabbath'], true);
		other.x = 0;
		other.y = gap * side;
		const target = mob(53, -63 * side, 'skel');
		target.speed = 75;
		dash();
		let pulled = false;
		for (let i = 0; i < 73; i++) {
			tick(1);
			pulled ||= !!h.arsenalState?.evo?.pulling.has(target.id);
			assert(Math.hypot(target.x - h.x, target.y - h.y) <= Math.hypot(target.x - other.x, target.y - other.y));
		}
		assert.equal(other.hp, other.maxHp);
		assert.equal(pulled, gap === 350);
	}
});

test('#685 A visitor on its own path can call a copy beside an ally without any forced movement', () => {
	for (const size of [2, 8]) {
		const room = new Room('PACK', () => {}, { smithy: true, forgeItems: true, forgeLevels: true });
		const roster = ['witch', 'ranger', 'alchemist', 'knight', 'smith', 'herald', 'spearmaiden', 'stormcaller'];
		for (let i = 0; i < size; i++) room.addPlayer(i + 1, 'Герой ' + i, roster[i]);
		assert(room.start());
		room.spawn = () => {};
		room.enemies.length = 0;
		const h = room.heroes.get(1);
		h.arsenal = gearOf(['sabbath']);
		for (const p of room.heroes.values()) {
			p.x = p.y = 0;
			for (const w of p.weapons.values()) w.t = 10;
		}
		const e = room.spawnEnemy('skel', [h], 1, [-104, 0]);
		e.hp = e.maxHp = 1e5;
		e.speed = 75;
		const special = room.spawnEnemy('spitter', [h], 1, [0, 40]);
		special.speed = 0;
		room.handle(1, { t: 'dash', x: 1, y: 0, run: room.runLog.id, request: 1, expiresAt: Date.now() + 1400 });
		for (let i = 0; i < 29; i++) {
			const x = e.x;
			room.tick(1 / TICK_HZ);
			const q = h.arsenalState.evo;
			assert.equal(q.pulling.size, 0);
			assert(e.x - x <= 75 / TICK_HZ + 1e-6);
			if (i < 9) assert.equal(q.copies.length, 0);
			assert(!q.joined.has(special.id));
		}
		const q = h.arsenalState.evo;
		assert.deepEqual([...q.joined], [e.id]);
		assert.equal(q.copies.length, 1);
		assert(q.copies[0].castAt > 0);
		assert.equal(h.arsenalStats.summon, 1);
	}
});


test('#685 A double cannot steer a pursuer into an ally’s taunt radius even when the witch remains nearer', () => {
	for (const gap of [205, 350]) {
		const { h, other, dash, mob, tick } = setup(['sabbath'], 'smith');
		other.x = 0;
		other.y = gap;
		const target = mob(50, -125, 'brute');
		target.speed = 50;
		const distance = () => Math.hypot(target.x - other.x, target.y - other.y);
		assert(distance() > other.trait.taunt);
		dash();
		let pulled = false;
		for (let i = 0; i < 69; i++) {
			tick(1);
			pulled ||= !!h.arsenalState?.evo?.pulling.has(target.id);
			assert(distance() >= other.trait.taunt);
		}
		assert.equal(pulled, gap === 350);
		assert.equal(other.hp, other.maxHp);
	}
});

// ---------------------------------------------------------------- #752
// The room as the browser sees it: a position packet every other tick with the allowed speed and turn.
function walker(cards, ally = false) {
	const c = setup(cards, ally), { room, h } = c, step = 1 / TICK_HZ;
	h.arsenalState = undefined;
	h.hp = h.maxHp = 1e6;
	const row = () => arsenalRow(h, room)?.[9] ?? [];
	let wait = 0, n = 0, request = 1, face = { x: 1, y: 0 };
	function go(seconds, dir, until = () => false) {
		for (let i = 0; i < seconds * TICK_HZ; i++) {
			if (until()) return true;
			const d = typeof dir === 'function' ? dir() : dir, l = d ? Math.hypot(d[0], d[1]) : 0;
			wait += step;
			if (n++ % 2 && h.st === 0 && !h.dash) {
				const m = h.mount?.until > room.time ? h.mount : null, v = h.speed * h.mods.speedMul * (m ? m.speed : 1) * wait;
				if (l > .5) face = m ? rideHeading(face, { x: d[0], y: d[1] }, m.turn, wait) : { x: d[0] / l, y: d[1] / l };
				room.onPos(1, { x: h.x + (l > .5 ? face.x * v : 0), y: h.y + (l > .5 ? face.y * v : 0), fx: face.x, fy: face.y, epoch: h.moveEpoch ?? 0 });
				wait = 0;
			}
			room.tick(step);
		}
		return until();
	}
	const rush = (x = 1, y = 0) => {
		h.dashReadyAt = 0;
		face = { x, y };
		room.handle(1, { t: 'dash', x, y, run: room.runLog.id, request: request++, expiresAt: Date.now() + 1400 });
	};
	// Once around a circle of this radius. The middle is above the start.
	const round = (r, turns = 1.1, until) => {
		let a = 0;
		return go(turns * Math.PI * 2 * r / (h.speed * h.mods.speedMul), () => { a += h.speed * h.mods.speedMul / r / TICK_HZ; return [Math.cos(a), Math.sin(a)]; }, until);
	};
	const weak = (x, y, type = 'ghoul') => { const e = c.mob(x, y, type); e.hp = e.maxHp = 1e4; return e; };
	const still = (x, y) => { const e = weak(x, y); e.speed = 0; return e; };
	return { ...c, row, go, rush, round, weak, still };
}
const stats = h => h.arsenalStats ?? {};
const DASH_TIME = .55; // the dash with the plain flight

test('#752 The dash goes on as a flight a little longer than a dash, and the first answer already tells the client', () => {
	const messages = [], { h, room, go, rush, row } = walker(['witchFlight']);
	const send = room.send.bind(room);
	room.send = (pid, msg) => { if (msg.t === 'dash') messages.push(msg); return send(pid, msg); };
	go(.2, null);
	const x = h.x;
	rush();
	assert.deepEqual(messages[0].ride.slice(2), [1, FLIGHT.turn]);
	assert(messages[0].ride[1] / 100 > room.time + .4);
	go(1.2, [1, 0], () => !row()[0] && h.x > x + 200);
	const flown = h.x - x;
	assert(flown > 255 && flown < 330, `flown ${flown}`);
	assert.equal(stats(h).witchFlight, 1);
	assert(!h.mount || h.mount.until <= room.time, 'the ride ends with the flight');
	const plain = walker(['witchCircle']), sent = [];
	plain.room.send = (pid, msg) => { if (msg.t === 'dash') sent.push(msg); };
	plain.go(.2, null);
	plain.rush();
	assert(!('ride' in sent[0]), 'an ordinary dash is as before');
});

test('#752 She turns back within one flight, lands when the keys are let go in a long one, but a silent line is not a stop', () => {
	const turn = walker(['witchFlight']);
	turn.go(.2, null);
	turn.rush();
	turn.go(.16, [1, 0]);
	const from = { x: turn.h.x, y: turn.h.y };
	turn.go(.2, [-1, .01]);
	const last = turn.h.x;
	turn.go(1 / TICK_HZ, [-1, .01]);
	assert(turn.row()[0] && turn.h.x < last - 5, `already flies back: ${last} to ${turn.h.x}`);
	assert(turn.h.y - from.y > 40, `an arc, not a spin on the spot: ${turn.h.y - from.y}`);
	const stop = walker(['witchFlight', 'witchVirage']);
	stop.go(.2, null);
	for (let i = 0; i < 20; i++) stop.still(stop.h.x + 40 + i * 9, stop.h.y + (i % 2 ? 12 : -12));
	stop.rush();
	stop.go(.32, [1, 0]);
	assert(stop.row()[0][1] / 100 > stop.room.time + .4, 'the crowd has prolonged it');
	assert(stop.go(.28, null, () => !stop.row()[0]), 'let go');
	const silent = walker(['witchFlight']);
	silent.go(.2, null);
	silent.rush();
	silent.go(.2, [1, 0]);
	for (let i = 0; i < 6; i++) silent.room.tick(1 / TICK_HZ);
	assert(silent.row()[0], 'still in the air');
});

test('#752 The flight strikes everybody once, throws the ordinary aside, leaves the big in place and is not bitten', () => {
	const { h, room, go, rush, still, events } = walker(['witchFlight']);
	go(.2, null);
	const crowd = [90, 150, 220, 290].map((d, i) => still(h.x + d, h.y + (i % 2 ? 14 : -14)));
	const boss = room.spawnEnemy('ram', [h], 5, [h.x + 200, h.y + 60]);
	boss.hp = boss.maxHp = 1e6;
	boss.speed = 0;
	const hp = h.hp, y = crowd.map(e => e.y), hits = new Map(), hurt = room.hurtEnemy.bind(room);
	room.hurtEnemy = (e, d, o, src, ...rest) => { if (src?.arsenalEffect === 'witchFlight') hits.set(e, (hits.get(e) ?? 0) + 1); return hurt(e, d, o, src, ...rest); };
	rush();
	go(.4, [1, 0]);
	assert.equal(h.hp, hp);
	crowd.forEach((e, i) => {
		assert.equal(hits.get(e), 1);
		assert(Math.sign(e.y - y[i]) === (i % 2 ? 1 : -1) && Math.abs(e.y - y[i]) > 25, `aside ${e.y - y[i]}`);
	});
	assert(hits.get(boss) >= 1 && !boss.hold);
	go(1.4, [1, 0]);
	assert.equal(held(h).length, 0, 'everybody is back on his feet');
	assert(events.some(e => e[0] === 'forgefx' && e[2] === 50) && events.some(e => e[0] === 'forgefx' && e[2] === 51));
});

test('#752 «Вираж»: every swept enemy prolongs the flight, never past the limit. Without it the crowd changes nothing', () => {
	const time = (cards, n) => {
		const { h, go, rush, row, still, room } = walker(cards);
		go(.2, null);
		for (let i = 0; i < n; i++) still(h.x + 40 + i * 16, h.y + (i % 2 ? 12 : -12));
		rush();
		const from = room.time;
		assert(go(4, [1, 0], () => !row()[0] && room.time > from + .2));
		return room.time - from;
	};
	const base = time(['witchFlight'], 0), few = time(['witchFlight', 'witchVirage'], 4), many = time(['witchFlight', 'witchVirage'], 60);
	assert(Math.abs(time(['witchFlight'], 40) - base) < .05);
	assert(few > base + .2, `${base} → ${few}`);
	assert(many > few && many < FLIGHT.most + .1, `${many}`);
});

test('#752 440 is the limit of the whole way with any boots, and the plain flight does not grow with them either', () => {
	const way = (cards, n) => {
		const { h, go, rush, row, still, room } = walker(cards);
		room.recalcMods(h);
		go(.2, null);
		for (let i = 0; i < n; i++) still(h.x + 40 + i * 14, h.y + (i % 2 ? 12 : -12));
		rush();
		const from = room.time;
		let x = h.x, y = h.y, sum = 0;
		assert(go(4, [1, 0], () => { sum += Math.hypot(h.x - x, h.y - y); x = h.x; y = h.y; return !row()[0] && room.time > from + .2; }));
		return [sum, h.mods.speedMul];
	};
	for (const boots of [0, 1, 2, 5]) {
		const own = Array(boots).fill('boots'), [plain, mul] = way(['witchFlight', ...own], 0), [long] = way(['witchFlight', 'witchVirage', ...own], 60);
		assert(boots ? mul > 1 : mul === 1);
		assert(plain > 255 && plain < 330, `${boots}: ${plain}`);
		assert(long > 400 && long <= FLIGHT.range, `${boots}: ${long}`);
	}
	// The boots put on in the middle of the flight do not carry her further either.
	const { h, go, rush, row, still, room } = walker(['witchFlight', 'witchVirage']);
	go(.2, null);
	for (let i = 0; i < 60; i++) still(h.x + 40 + i * 14, h.y + (i % 2 ? 12 : -12));
	const x = h.x;
	rush();
	go(.2, [1, 0]);
	h.mods.speedMul = 1.6;
	assert(go(2, [1, 0], () => !row()[0]));
	assert(h.x - x > 400 && h.x - x <= FLIGHT.range, `${h.x - x}`);
});

test('#752 «Вираж» is prolonged and counted only by the really swept: an elite and a boss are struck and give nothing', () => {
	const fly = put => {
		const w = walker(['witchFlight', 'witchVirage']);
		w.go(.2, null);
		const foes = [100, 150, 200, 250].map((d, i) => put(w, w.h.x + d, w.h.y + (i % 2 ? 14 : -14)));
		w.rush();
		const from = w.room.time;
		let n = 0, said = '';
		assert(w.go(4, [1, 0], () => {
			const q = w.row()[0];
			if (q) { n = q[2]; said = weaponStatus('witch', 'witchVirage', { extra: w.row() }); }
			return !q && w.room.time > from + .2;
		}));
		return { n, said, time: w.room.time - from, stat: stats(w.h).witchSwept ?? 0, struck: foes.filter(e => e.hp < e.maxHp).length };
	};
	const elite = fly((w, x, y) => { const e = w.still(x, y); w.room.setElite(e, 'armored'); return e; });
	const boss = fly((w, x, y) => { const e = w.room.spawnEnemy('ram', [w.h], 5, [x, y]); e.hp = e.maxHp = 1e6; e.speed = 0; return e; });
	const dead = fly((w, x, y) => { const e = w.still(x, y); e.hp = 1; return e; });
	const crowd = fly((w, x, y) => w.still(x, y));
	for (const big of [elite, boss]) {
		assert(big.struck > 0);
		assert.deepEqual([big.n, big.stat, big.said], [0, 0, '']);
		assert(big.time < DASH_TIME, `${big.time}`);
	}
	for (const light of [dead, crowd]) {
		assert(light.n >= 3 && light.stat === light.n, JSON.stringify(light));
		assert.equal(light.said, `сбито ${light.n}`);
		assert(light.time > elite.time + .15);
	}
});

test('#752 Only who is harmless on the server looks thrown and harmless, for both players and after a reconnect', () => {
	for (const type of ['ordinary', 'elite', 'boss']) {
		const w = walker(['witchFlight'], true), { room, h, other } = w;
		w.go(.2, null);
		const foe = type === 'boss' ? room.spawnEnemy('ram', [h], 150, [h.x + 110, h.y + 35]) : w.still(h.x + 110, h.y + 35);
		foe.hp = foe.maxHp = 1e6;
		foe.speed = 0;
		if (type === 'elite') room.setElite(foe, 'armored');
		other.x = h.x + 600;
		let before = null, calm = 0, raised = 0;
		// `history`: the previous snapshot and the flashes. A player who has just come back has neither.
		const look = (me, history) => {
			const gear = arsenalRow(h, room), row = [], prev = [];
			row[P.pid] = prev[P.pid] = 1;
			row[P.st] = prev[P.st] = 0;
			row[P.arsenal] = gear;
			prev[P.arsenal] = before;
			const art = { cw: 96, ch: 80 }, renderer = { skins: new Map(), heroSkins: new Map(), sprites: { ready: true, get: () => art, tinted: () => art } };
			const fx = w.events.filter(e => e[0] === 'forgefx' && e[2] === 52).map(e => ({ data: e.slice(2), age: .05 }));
			collectSkins(renderer, { forgeLevels: true, me, meta: () => ({ hero: 'witch' }), playerPos: () => ({ x: h.x, y: h.y }), teleNow: () => room.time,
				forgeFx: history ? new Map([[1, fx]]) : new Map(),
				view: { a: history && before ? { pMap: new Map([[1, prev]]) } : null, b: { p: [row], tm: room.time }, t: 1, tm: room.time } });
			return renderer.skins.get(foe.id);
		};
		w.rush();
		w.go(1.6, [1, 0], () => {
			const real = calmOnServer(foe);
			for (const me of [1, 2]) for (const history of [true, false]) {
				const skin = look(me, history);
				assert.equal(calmOnClient(room.enemyState(foe), skin), real, `${type} ${me} ${history} ${room.time}`);
				if (!real) assert(!skin?.lift);
				raised = Math.max(raised, skin?.lift ?? 0);
			}
			calm += real;
			before = arsenalRow(h, room);
			return false;
		});
		assert(foe.hp < foe.maxHp, `${type} is struck`);
		assert(w.events.some(e => e[0] === 'forgefx' && e[2] === 52), `${type}: the flash of the blow is for everybody`);
		if (type === 'ordinary') assert(calm > 20 && raised > 10, `${calm} ${raised}`);
		else assert.equal(calm + raised, 0, type);
	}
});

test('#752 While the double stands, the swept fly to it and the sabbath gathers more guests', () => {
	const run = cards => {
		const { h, go, rush, still } = walker(cards);
		go(.2, null);
		const at = { x: h.x, y: h.y }, foe = still(h.x + 150, h.y + 20);
		rush();
		go(.5, [1, 0]);
		return Math.hypot(foe.x - at.x, foe.y - at.y);
	};
	assert(run(['witchFlight', 'sabbath']) < 80);
	assert(run(['witchFlight']) > 140);
});

test('#752 A wider circle makes a bigger toad, up to a limit. She lands in the middle and crushes', () => {
	for (const [r, size] of [[78, 0], [112, 1], [150, 2], [185, 2]]) {
		const { h, room, go, round, row, still } = walker(['witchCircle']);
		go(.2, null);
		const foe = still(h.x + 6, h.y + r);
		foe.hp = foe.maxHp = 1e5;
		let seen = null;
		assert(round(r, 1.15, () => { if (row()[1]?.length > 1) seen = row()[1]; return !!row()[2]; }), `closed at ${r}`);
		const toad = row()[2];
		assert.equal(toad[0], size, `radius ${r}`);
		assert(seen, 'the coming toad is announced');
		assert.equal(seen[3], size);
		assert(Math.hypot(toad[3] - seen[1], toad[4] - seen[2]) < 40, 'and announced in the same place');
		assert(Math.hypot(toad[3] - foe.x, toad[4] - foe.y) < 45, 'in the middle');
		go(.7, null);
		assert.equal(stats(h).toadHop, 1);
		assert(foe.hp < foe.maxHp);
		assert.equal(row()[1], 0, 'no second circle while she is out');
		assert(go(8, [1, 0], () => !row()[2]));
		assert.equal(stats(h).toadHop, TOAD.hops[size]);
		assert.equal(room.heroes.get(1).hp, h.maxHp);
	}
});

test('#752 No toad for a hairpin, a tiny loop, a straight run or a circle with nobody around', () => {
	const runs = {
		straight: w => w.go(8, [1, .2]),
		hairpin: w => { w.go(2.2, [1, 0]); w.go(.2, [0, 1]); w.go(2.2, [-1, 0]); },
		tiny: w => w.round(38, 3),
	};
	for (const [name, run] of Object.entries(runs)) {
		const w = walker(['witchCircle', 'witchTsar']);
		for (let i = 0; i < 6; i++) w.weak(w.h.x + 150 + i * 20, 120);
		run(w);
		assert(!stats(w.h).witchCircle, name);
	}
	const empty = walker(['witchCircle']);
	empty.round(110, 1.3);
	assert(!stats(empty.h).witchCircle, 'the circle is not wasted');
	empty.still(empty.h.x, empty.h.y + 60);
	assert(empty.round(110, 1.1, () => !!empty.row()[2]), 'and works as soon as somebody comes');
});

test('#752 «Царь-жаба»: a new circle calls the toad to its middle and makes her grow to the last size', () => {
	const { h, go, round, row, still } = walker(['witchCircle', 'witchTsar']);
	go(.2, null);
	const near = () => { for (let i = 0; i < 4; i++) still(h.x + i * 8, h.y + 80 + i * 8); };
	let shown = null;
	const look = () => { if (row()[1]?.length > 1) shown = row()[1].slice(1, 4); };
	near();
	assert(round(80, 1.2, () => { look(); return !!row()[2]; }));
	const sizes = [row()[2][0]], promised = [shown[2]];
	for (let k = 0; k < 4; k++) {
		near();
		const n = stats(h).witchTsar ?? 0;
		shown = null;
		assert(round(80, 1.4, () => { look(); return (stats(h).witchTsar ?? 0) > n; }), `call ${k}`);
		sizes.push(row()[2][0]);
		promised.push(shown[2]);
		assert.equal(row()[2][7], TOAD.hops[sizes.at(-1)] + TOAD.stay);
	}
	assert.deepEqual(sizes, [0, 1, 2, 3, 3]);
	assert.deepEqual(promised, sizes, 'the toad shown in advance is the one that comes');
	assert.equal(stats(h).witchCircle, 1, 'it is the same toad');
	assert(go(12, [1, 0], () => !row()[2]), 'she leaves at last');
	near();
	shown = null;
	assert(round(80, 1.4, () => { look(); return !!row()[2]; }));
	assert.deepEqual([shown[2], row()[2][0]], [0, 0], 'and the next one is small again');
});

test('#752 With a partner in the middle the toad is shown where she really comes down', () => {
	const { h, other, go, round, row, still } = walker(['witchCircle'], true);
	go(.2, null);
	other.x = h.x + 5;
	other.y = h.y + 100;
	still(h.x + 3, h.y + 180);
	let shown;
	assert(round(100, 1.2, () => { if (row()[1]?.length > 1) shown = row()[1]; return !!row()[2]; }));
	assert(Math.hypot(row()[2][3] - shown[1], row()[2][4] - shown[2]) < 25, `${shown} ${row()[2]}`);
});

test('#752 The trail in the air counts: a flight closes the circle that was begun on foot', () => {
	const { h, go, rush, row, still } = walker(['witchFlight', 'witchCircle']);
	go(.2, null);
	still(h.x + 80, h.y + 80);
	go(1.7, [1, 0]);
	go(1, [0, 1]);
	rush(-1, 0);
	assert(go(.7, [0, -1], () => !!row()[2]), 'closed before she lands');
	assert.equal(stats(h).witchFlight, 1);
});

test('#752 Fall, disconnect, a teleport and the finale clear the flight, the circle and the toad', () => {
	for (const why of ['down', 'offline', 'jump']) {
		const { h, room, go, round, rush, row, still } = walker(['witchFlight', 'witchCircle'], true);
		go(.2, null);
		still(h.x, h.y + 100);
		assert(round(100, 1.2, () => !!row()[2]));
		still(h.x + 60, h.y);
		rush();
		go(.2, [1, 0]);
		assert(row()[0] && row()[2]);
		if (why === 'down') h.st = 1;
		if (why === 'offline') h.offline = true;
		if (why === 'jump') h.x += 400;
		for (let i = 0; i < 3; i++) room.tick(1 / TICK_HZ);
		assert(!row()[0] && !row()[2], why);
		assert.equal(room.enemies.filter(e => e.hold).length, 0, why);
		if (why === 'down') { h.st = 0; h.hp = h.maxHp; go(1, [1, 0]); assert(row().length); }
	}
});

test('#752 Nobody is thrown or hopped onto a partner', () => {
	const { h, other, go, rush, still, round, row } = walker(['witchFlight', 'witchCircle'], true);
	go(.2, null);
	other.hp = other.maxHp = 1e6;
	other.x = h.x + 150;
	other.y = h.y + 70;
	const foe = still(h.x + 150, h.y + 12);
	rush();
	go(.45, [1, 0]);
	assert(Math.hypot(foe.x - other.x, foe.y - other.y) >= 55);
	still(h.x, h.y + 100);
	other.x = h.x;
	other.y = h.y + 100;
	assert(round(100, 1.2, () => !!row()[2]));
	assert(Math.hypot(row()[2][3] - other.x, row()[2][4] - other.y) >= 45);
});

test('#752 Every set of up to four special cards survives a dense fight with dashes', () => {
	const own = Object.keys(evolutionCards).filter(id => evolutionCards[id][7] === 'witch');
	assert.equal(own.length, 6);
	const sets = [];
	for (let m = 1; m < 1 << own.length; m++) {
		const ids = own.filter((_, i) => m >> i & 1);
		if (ids.length <= 4 && ids.every(id => { const need = evolutionCards[id][6]?.[0]; return !need || ids.includes(need); })) sets.push(ids);
	}
	assert(sets.length > 15);
	const used = {};
	for (const ids of sets) {
		const { h, room, go, rush, row } = walker([...ids, 'blast', 'edge'], true);
		for (let s = 0; s < 20; s++) {
			for (let i = 0; i < 9; i++) {
				const a = i * 2.4 + s, e = room.spawnEnemy(['ghoul', 'skel', 'bat', 'brute'][i % 4], [h], 2, [h.x + Math.cos(a) * 170, h.y + Math.sin(a) * 170]);
				if (e && i % 4 === 3) e.hp = e.maxHp = 200;
			}
			if (s === 8) room.spawnEnemy('ram', [h], 2, [h.x + 240, h.y]);
			if (s % 4 === 1) rush(Math.cos(s), Math.sin(s));
			let a = s;
			go(1, () => { a += 1.35 / TICK_HZ; return [Math.cos(a), Math.sin(a)]; });
			for (const cell of row().flat()) assert(cell === undefined || Number.isInteger(cell), `${ids} ${JSON.stringify(row())}`);
			assert(held(h).length <= 40);
			assert(Number.isFinite(h.x + h.y) && room.enemies.every(e => Number.isFinite(e.x + e.y + e.hp)), ids.join());
		}
		for (const [k, n] of Object.entries(stats(h))) used[k] = (used[k] ?? 0) + n;
	}
	for (const k of ['witchFlight', 'witchSwept', 'witchCircle', 'toadCrush', 'sabbath', 'summon']) assert(used[k] > 0, k);
});

// Walks the circle and records where every body goes from tick to tick.
function strides(cards, r, turns, place) {
	const w = walker(cards), { h, room, go } = w, v = h.speed * h.mods.speedMul, marks = new Map(), rings = [];
	go(.2, null);
	const at = { x: h.x, y: h.y + r }, foes = place(w, at);
	let a = 0;
	for (const e of foes) marks.set(e, { x: e.x, y: e.y, from: { x: e.x, y: e.y }, hp: e.hp, most: 0, moved: 0, first: Infinity });
	const ended = go(turns * Math.PI * 2 * r / v, () => { a += v / r / TICK_HZ; return [Math.cos(a), Math.sin(a)]; }, () => {
		if (w.row()[1]?.length > 1) rings.push(room.time);
		for (const [e, m] of marks) {
			const d = Math.hypot(e.x - m.x, e.y - m.y);
			m.most = Math.max(m.most, d);
			m.moved += d;
			if (d > .01) m.first = Math.min(m.first, room.time);
			m.x = e.x; m.y = e.y;
		}
		return !!w.row()[2];
	});
	return { ...w, foes, marks, ended, ring: rings[0] ?? Infinity };
}

test('#752 The mushrooms of a circle in its second half slide the ordinary off the trail: once, smoothly, without damage', () => {
	const r = 115, spots = [.8, 1.6, 4, 4.5, 5, 5.5]; // angles from the start, all right on the trail
	const c = strides(['witchCircle'], r, 1.15, (w, at) => spots.map(a => w.still(at.x + r * Math.sin(a), at.y - r * Math.cos(a))));
	assert(c.ended, 'the circle closes as before');
	const near = c.foes.map(e => c.marks.get(e));
	for (const m of near.slice(2)) {
		const off = Math.hypot(m.x - m.from.x, m.y - m.from.y);
		assert(m.first > .2 + 2.9 * r / (c.h.speed * c.h.mods.speedMul), 'not in the first half');
		assert(off > 30 && off < 75, `aside ${off}`);
		assert(m.moved < off * 1.15, `one way, no trembling: ${m.moved} for ${off}`);
		assert(m.most < 9, `no jump: ${m.most} in a tick`);
	}
	assert(near[1].moved < .01, 'she has passed him before that');
	c.foes.slice(2).forEach(e => assert(!e.hold && !calmOnServer(e), 'nobody is disarmed'));
});

test('#752 The mushrooms move neither elites nor bosses, and never fight the flight', () => {
	const r = 115, spot = (at, a) => [at.x + r * Math.sin(a), at.y - r * Math.cos(a)];
	const c = strides(['witchCircle'], r, 1.15, (w, at) => {
		const elite = w.still(...spot(at, 4.2)), boss = w.room.spawnEnemy('ram', [w.h], 150, spot(at, 5));
		w.room.setElite(elite, 'armored');
		elite.speed = boss.speed = 0;
		boss.hp = boss.maxHp = 1e6;
		return [elite, boss];
	});
	assert(c.ended && c.ring < Infinity);
	assert(c.marks.get(c.foes[0]).moved < .01);
	const both = strides(['witchCircle', 'witchFlight'], r, .8, (w, at) => [w.still(...spot(at, 4.2))]);
	both.h.arsenalState.witchPath?.clear();
	both.rush(Math.cos(5), Math.sin(5));
	both.go(.1, [1, 0]);
	assert(both.row()[0], 'in the air');
	assert.equal(both.h.arsenalState.witchPath?.size ?? 0, 0, 'she throws, the mushrooms wait');
});

test('#752 Running on without closing the circle is not a wall against the horde', () => {
	const w = walker(['witchCircle']), { h, room, go } = w, v = h.speed * h.mods.speedMul;
	go(.2, null);
	let a = 0, cleared = 0, ran = 0, last = 0;
	go(16, () => {
		const r = 100 + 17 * a; // every turn passes far outside the previous one
		a += v / r / TICK_HZ;
		ran += v / TICK_HZ;
		return [Math.cos(a), Math.sin(a)];
	}, () => {
		if (!room.enemies.some(e => !e.dead && Math.hypot(e.x - h.x, e.y - h.y) < 300)) w.still(h.x + 200, h.y);
		const now = h.arsenalState.witchCircle?.cleared ?? 0;
		if (now > last && now <= PATH.most) cleared += now - last;
		last = now;
		return false;
	});
	assert(!w.row()[2], 'never closed');
	assert(cleared > 100 && cleared < ran * .45, `${cleared} of ${ran}`);
});
