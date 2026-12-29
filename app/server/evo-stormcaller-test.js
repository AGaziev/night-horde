import { disableEvents } from './test-support/events.js';
// #751: the hunting cloud, the lightning that burns on and the thunder stone, all through a real room.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { Room } from './game.js';
import { arsenalRow } from './arsenal-combat.js';
import { gearOf, generator } from '../public/shared/arsenal.js';
import { TICK_HZ } from '../public/shared/content.js';
import { FX } from './evo-stormcaller-kit.js';
import { FULL, MODE, farewellRadius, look, treads, legs } from './evo-stormcaller-cloud.js';
import { HOLD, snapPower } from './evo-stormcaller-hold.js';
import { ARROW, THUNDER } from './evo-stormcaller-arrow.js';
import { registerHooks } from 'node:module';

// The browser serves /shared from public.
registerHooks({ resolve: (name, ctx, next) => next(name.startsWith('/shared/') ? new URL('../public' + name, import.meta.url).href : name, ctx) });
const { Squad } = await import('../public/js/squad-clarity.js');
const { Game } = await import('../public/js/game.js');
const { SnapshotDecoder } = await import('../public/js/snapshot-codec.js');

const dt = 1 / TICK_HZ;
const PAIRS = [['stormcallerHold', 'stormcallerSnap'], ['stormcallerPet', 'stormcallerFarewell'], ['stormcallerArrow', 'stormcallerThird']];

function arena(cards = [], { ally = null, waves = false, at = 10 } = {}) {
	const room = new Room('GROZA', () => {}, { smithy: true, forgeItems: true, forgeLevels: true });
	room.addPlayer(1, 'A', 'stormcaller');
	if (ally) room.addPlayer(2, 'B', ally);
	assert(room.start());
	if (!waves) room.spawn = () => {};
	disableEvents(room);
	room.nextEliteT = room.nextInvasionT = Infinity;
	room.peaks = [];
	room.bossAt = [];
	room.addXp = () => {};
	room.enemies.length = 0;
	room.time = at;
	const h = room.heroes.get(1), mate = room.heroes.get(2);
	h.maxHp = h.hp = 5000;
	h.arsenal = gearOf(['teeth', 'special', ...cards]);
	h.mods.critChance = 0;
	if (mate) {
		mate.maxHp = mate.hp = 5000;
		mate.x = h.x + 900;
	}
	const foe = (x, y, type = 'ghoul', hp = 1e4) => {
		const e = room.spawnEnemy(type, [h], 1, [h.x + x, h.y + y]);
		e.hp = e.maxHp = hp;
		room.rebuildGrid();
		return e;
	};
	const seen = [], gather = () => { for (const f of fx) if (!seen.includes(f)) seen.push(f); };
	// The room drops its events with every snapshot, sometimes inside the very tick that made them.
	let fx = room.fx;
	Object.defineProperty(room, 'fx', { get: () => fx, set: v => { gather(); fx = v; } });
	// Walks for `s` seconds. `way` is a direction or a function of the time that gives one.
	const go = (s, way, each) => {
		for (let i = 0; i < Math.round(s * TICK_HZ); i++) {
			const v = typeof way === 'function' ? way(i * dt) : way;
			if (v && h.st === 0) {
				const l = Math.hypot(v[0], v[1]) || 1;
				h.x += v[0] / l * 160 * dt;
				h.y += v[1] / l * 160 * dt;
				h.movedT = room.time;
			}
			room.tick(dt);
			gather();
			each?.(i);
		}
	};
	const cast = () => {
		h.weapons.get('lightning').t = 0;
		room.tick(dt);
	};
	let request = 0;
	const dash = (x = 1, y = 0) => room.handle(1, { t: 'dash', x, y, run: room.runLog.id, request: ++request, expiresAt: Date.now() + 1400 });
	const stat = id => h.arsenalStats?.[id] ?? 0;
	const extra = () => arsenalRow(h, room)[9];
	return { room, h, mate, foe, go, cast, dash, stat, extra, seen, kinds: () => seen.filter(f => f[0] === 'forgefx').map(f => f[2]) };
}
const calm = a => { a.h.weapons.get('lightning').t = 1e9; };
const loss = foes => foes.map(e => Math.round(e.maxHp - e.hp));

test('#751 Without the cards nothing of the three moves appears, the usual lightning still works', () => {
	const a = arena(), foes = [80, 145, 210].map(x => a.foe(x, 0));
	a.cast();
	a.go(.6, [1, 0]);
	assert(foes.every(e => e.hp < e.maxHp));
	assert.equal(a.extra() || null, null);
	assert.deepEqual(a.kinds(), []);
});

test('#751 Every card leaves the main lightning as strong as it was, on a crowd and on a lone boss', () => {
	const hurt = (cards, spots, n = 0) => {
		const a = arena(cards), foes = spots.map(x => a.foe(x, 0));
		a.go(dt, [1, 0]);
		if (n) a.h.arsenalState.stormcallerPet.n = n;
		for (const e of foes) e.hp = e.maxHp;
		a.cast();
		return loss(foes);
	};
	for (const spots of [[80, 145, 210], [80]]) for (const [first] of PAIRS) assert.deepEqual(hurt([first], spots), hurt([], spots), first);
	assert.deepEqual(hurt(['stormcallerPet'], [80, 145, 210], FULL), hurt([], [80, 145, 210]), 'a full cloud has more legs, not more damage');
});

test('#751 Вторая нога тучи обходит раздутого на пути героини, если есть другая цель', () => {
	const { room, h, foe } = arena(['stormcallerPet']);
	const target = foe(-45, 0), spare = foe(-60, 60), mine = foe(100, 0, 'bloater');
	const run = { x: 1, y: 0 }, cloud = { n: 4, x: h.x + 38, y: h.y };
	const feet = () => treads({ room, h, target, area: 1, s: { stormRun: run } }, cloud).map(path => path[0]);
	assert.deepEqual(feet(), [target, spare]);
	run.x = -1;
	assert.deepEqual(feet(), [target, mine]);
	run.x = 1;
	spare.dead = true;
	assert.deepEqual(feet(), [target, mine]);
});

test('#751 Переход молнии с первой ноги тучи обходит раздутого на пути к следующей цели', () => {
	const { room, h, foe } = arena(['stormcallerPet']);
	const target = foe(0, 40), foot = foe(36, -20), mine = foe(80, 0, 'bloater', 1), spare = foe(-96, 50);
	const run = { x: 1, y: 0 }, cloud = { n: 4, x: h.x + 38, y: h.y, mode: MODE.home };
	const c = { room, h, s: { stormRun: run, stormcallerPet: cloud }, target, area: 1, power: 20, mul: 1 };
	const shot = () => treads(c, cloud);
	// В обратную сторону взрыв безопасен. Если в досягаемости остался только раздутый, переход всё ещё бьёт.
	run.x = -1;
	assert.deepEqual(shot()[0], [target, mine]);
	run.x = 1;
	spare.dead = true;
	assert.deepEqual(shot()[0], [target, mine]);
	spare.dead = false;

	h.iframes = 0;
	const before = h.taken;
	legs(c, { weapon: 'lightning', tags: [] }, { afterStorm() {} });
	for (let i = 0; i < 16; i++) {
		h.x += 160 * dt;
		room.time += dt;
		room.updateBlasts();
	}
	assert.equal(h.taken - before, 0, 'путь через место возможного взрыва');
	assert.equal(mine.dead, false);
	assert([target, foot, spare].every(e => e.hp < e.maxHp));
});

test('#751 Ручная туча: fills in about nine seconds of a fight, sooner than the next dash', () => {
	const a = arena(['stormcallerPet']);
	for (const x of [-150, -110, 110, 150]) a.foe(x, 60);
	const keep = () => a.room.enemies.forEach((e, i) => { e.x = a.h.x + [-150, -110, 110, 150][i]; e.y = a.h.y + 60; });
	const k = () => a.h.arsenalState.stormcallerPet;
	a.go(3, [1, 0], keep);
	assert(k().n > 2 && k().n < 7, String(k().n));
	const seen = look(k());
	a.go(8, [-1, 0], keep);
	assert.equal(k().n, FULL);
	assert(look(k()) > seen, 'more legs than before');
	assert.equal(k().mode, MODE.home, 'never leaves without a dash');
});

test('#751 Ручная туча: a dash sends it, it strikes, runs out and comes back empty', () => {
	const a = arena(['stormcallerPet']), foes = Array.from({ length: 9 }, (_, i) => a.foe(-160 - (i % 3) * 40, -40 + 40 * Math.floor(i / 3)));
	calm(a);
	a.go(.2, [1, 0]);
	const k = a.h.arsenalState.stormcallerPet;
	k.n = FULL;
	a.dash(1, 0);
	a.go(.3, [1, 0]);
	assert.equal(k.mode, MODE.hunt);
	assert.equal(a.extra()[0][3], MODE.hunt);
	a.go(2, [1, 0]);
	assert(k.n > 0 && k.n < FULL, 'lets the air out with every strike');
	a.go(2, [1, 0]);
	assert(foes.filter(e => e.hp < e.maxHp).length >= 5);
	assert.equal(a.kinds().filter(q => q === FX.strike).length, FULL);
	a.go(1.4, [1, 0]);
	assert.equal(k.mode, MODE.home);
	assert(k.n < 1.5, 'and starts again');
	assert(Math.hypot(k.x - a.h.x, k.y - a.h.y) < 120);
	assert.equal(a.stat('stormcallerFarewell'), 0);
});

test('#751 Ручная туча: an empty one stays, without a prey it keeps its strength and returns', () => {
	const a = arena(['stormcallerPet']);
	calm(a);
	a.go(.2, [1, 0]);
	const k = a.h.arsenalState.stormcallerPet;
	k.n = 1;
	a.dash();
	a.go(.3, [1, 0]);
	assert.equal(k.mode, MODE.home);
	k.n = 9;
	a.h.dashReadyAt = 0;
	a.dash();
	a.go(.3, [1, 0]);
	assert.equal(k.mode, MODE.hunt);
	a.go(2.5);
	assert.equal(k.mode, MODE.home);
	assert(k.n >= 9);
});

test('#751 Гром напоследок: the fuller it has left, the wider the last thunder', () => {
	assert(farewellRadius(FULL) > farewellRadius(4) + 40);
	const hit = n => {
		const a = arena(['stormcallerPet', 'stormcallerFarewell']);
		calm(a);
		a.go(.2, [1, 0]);
		const bait = a.foe(-150, 0), ring = Array.from({ length: 12 }, (_, i) => a.foe(-150 + Math.cos(i) * 130, Math.sin(i) * 130));
		for (const e of [bait, ...ring]) e.speed = 0;
		const k = a.h.arsenalState.stormcallerPet;
		k.n = n;
		a.dash(1, 0);
		a.go(4.2);
		assert.equal(a.stat('stormcallerFarewell'), 1);
		return a.seen.find(f => f[0] === 'forgefx' && f[2] === FX.farewell)[5];
	};
	assert.equal(hit(FULL), Math.round(farewellRadius(FULL)));
	assert.equal(hit(3), Math.round(farewellRadius(3)));
});

test('#751 Долгая молния: clings to three on the run, grows to eight in a stance and is short again after it', () => {
	const a = arena(['stormcallerHold']), foes = Array.from({ length: 12 }, (_, i) => a.foe(90 + i * 28, (i % 2) * 40));
	for (const e of foes) e.speed = 0;
	calm(a);
	a.go(1.5, i => [i % .4 < .2 ? -1 : 1, 0]);
	assert.equal(a.extra()[1].length - 1, HOLD.run, 'three on the run, never more');
	assert.equal(a.extra()[1][0], 0, 'the page knows the short one');
	assert.equal(a.stat('stormcallerHold'), 0, 'a run is no stance');
	assert.equal(foes.filter(e => e.hp < e.maxHp).length, HOLD.run);
	a.go(.3);
	assert(a.extra()[1][0] > 0);
	assert.equal(a.stat('stormcallerHold'), 1);
	a.go(3);
	assert.equal(a.extra()[1].length - 1, HOLD.most);
	assert.equal(foes.filter(e => e.hp < e.maxHp).length, HOLD.most);
	assert(foes[0].hp < foes[5].hp, 'who is on it longer has lost more');
	a.go(.1, [-1, 0]);
	assert.equal(a.extra()[1].length - 1, HOLD.run);
	assert.equal(a.stat('stormcallerSnap'), 0);
});

test('#751 Долгая молния: on the run the usual shot stays one shot, and the cloud keeps its legs and its pace', () => {
	const run = (cards, n = 0) => {
		const a = arena(cards), foes = [80, 145, 210].map(x => a.foe(x, 0));
		for (const e of foes) e.speed = 0;
		calm(a);
		a.go(1.1, i => [i % .4 < .2 ? -1 : 1, 0]);
		if (n) a.h.arsenalState.stormcallerPet.n = n;
		const q = a.h.arsenalState.stormcallerHold;
		if (q) q.tick = 1e9; // only the shot itself
		for (const e of foes) e.hp = e.maxHp;
		const from = a.kinds().length;
		a.cast();
		a.go(dt, [1, 0]); // the room gives its events away
		return { hurt: loss(foes), kinds: a.kinds().slice(from), full: a.h.arsenalState.stormcallerPet?.n };
	};
	assert.deepEqual(run(['stormcallerHold']).hurt, run([]).hurt);
	const both = run(['stormcallerHold', 'stormcallerPet'], 6), pet = run(['stormcallerPet'], 6);
	assert.deepEqual(both, pet);
	assert(both.kinds.includes(FX.legs));
});

test('#751 Короткая молния на бегу отталкивает подошедшего громилу, пока три звена заняты', () => {
	const a = arena(['stormcallerHold']);
	calm(a);
	const linked = [270, 320, 370].map(x => a.foe(x, 0));
	for (const e of linked) e.speed = 0;
	a.go(.9, [1, 0]);
	const chain = a.h.arsenalState.stormcallerHold;
	assert.equal(chain.chain.length, 3);
	a.go(Math.max(0, chain.tick - a.room.time - dt), [1, 0]);
	const brute = a.foe(56, 0, 'brute');
	brute.speed = 0;
	const start = brute.x, taken = a.h.taken, before = linked.map(e => e.hp);
	a.go(.2, [1, 0]);
	assert.equal(a.h.taken, taken, 'громила не успевает ударить на том же пути');
	assert(brute.x > start);
	assert.equal(brute.hp, brute.maxHp);
	assert.deepEqual(chain.chain.map(e => e.id).sort(), linked.map(e => e.id).sort());
	assert(linked.every((e, i) => e.hp < before[i]));
});

test('#751 Обрыв: a run does not load it, one snap for one stance, then the short lightning is back', () => {
	const a = arena(['stormcallerHold', 'stormcallerSnap']), foes = [90, 150, 210, 270, 330].map(x => a.foe(x, 0));
	for (const e of foes) e.speed = 0;
	calm(a);
	const jog = i => [i % .4 < .2 ? -1 : 1, 0], snaps = () => a.seen.filter(f => f[0] === 'forgefx' && f[2] === FX.snap);
	a.go(4, jog);
	assert.equal(snaps().length, 0, 'nothing breaks on the run');
	a.go(.4);
	a.go(1.6, jog);
	assert.equal(snaps().length, 1);
	assert(snaps()[0][5] < 70, 'a short stance gives a weak snap after a long run: ' + snaps()[0][5]);
	assert.equal(a.extra()[1].length - 1, HOLD.run);
	assert.equal(a.extra()[1][0], 0);
});

test('#751 Долгая молния: a dead body lets go, the rest is held; one that walked away cuts the end off', () => {
	const a = arena(['stormcallerHold']), foes = [100, 190, 280].map(x => a.foe(x, 0));
	for (const e of foes) e.speed = 0;
	calm(a);
	a.go(1.5);
	assert.deepEqual(a.extra()[1].slice(1), foes.map(e => e.id));
	foes[1].dead = true;
	a.go(dt);
	assert.deepEqual(a.extra()[1].slice(1), [foes[0].id, foes[2].id]);
	foes[2].x += 700;
	a.go(dt);
	assert.deepEqual(a.extra()[1].slice(1), [foes[0].id]);
	a.go(1);
	assert(a.extra()[1].slice(1).every(id => id !== foes[1].id && id !== foes[2].id));
});

test('#751 Долгая молния: never gets shorter while there is somebody to grab, and outlives a short pause', () => {
	const a = arena(['stormcallerHold']), foes = Array.from({ length: 12 }, (_, i) => a.foe(70 + (i % 6) * 40, i < 6 ? 0 : 45));
	calm(a);
	a.go(1.6);
	const q = a.h.arsenalState.stormcallerHold, long = q.chain.length;
	assert(long >= 4, String(long));
	for (const e of q.chain.slice(1, 4)) e.dead = true;
	a.go(dt * 2);
	assert(q.chain.length >= long, 'the next ones take the places of the fallen');
	assert(q.chain.every(e => !e.dead));
	for (const e of foes) e.dead = true;
	a.go(.3);
	assert.equal(a.h.arsenalState.stormcallerHold, q);
	assert.equal(a.extra() || null, null, 'nothing to draw meanwhile');
	a.foe(90, 0);
	a.go(dt);
	assert.equal(q.chain.length, 1);
});

for (const posFirst of [true, false]) {
	test(`#751 Переподключение в стойке сохраняет молнию, пакет позиции ${posFirst ? 'до' : 'после'} ключевого снимка`, () => {
		const a = arena(['stormcallerHold', 'stormcallerSnap']);
		const { room, h } = a;
		for (let i = 0; i < 8; i++) a.foe(80 + 32 * i, 0).speed = 0;
		calm(a);
		const pos = { t: 'pos', x: 13.4, y: -8.2 };
		room.handle(h.pid, pos);
		room.handle(h.pid, pos); // Второй пакет подтверждает остановку.
		a.go(2.5);
		const before = room.snapshot().p[0][16][9][1];
		assert.equal(before.length, 9);
		assert(before[0] > 0);

		room.setOffline(h.pid, true);
		room.setOffline(h.pid, false);
		const game = new Game({ send: msg => room.handle(h.pid, msg) });
		game.me = h.pid;
		const decoder = new SnapshotDecoder(), packets = [];
		room.send = (_, msg, json) => {
			if (msg.t === 'start') game.begin(msg);
			if (msg.t !== 's') return;
			const packet = JSON.parse(json);
			packets.push(packet);
			game.onSnapshot(decoder.decode(packet));
		};
		room.resync(h.pid);
		const idle = { vector: () => ({ x: 0, y: 0 }) };
		if (!posFirst) {
			room.snapshot();
			assert.deepEqual(game.latest().p[0][16][9][1], before);
		}
		game.update(dt, idle);
		a.go(.2);
		assert.equal(packets[0].K, 1);
		assert(game.snaps.length >= 2);
		for (const [i, frame] of game.snaps.entries()) {
			assert.deepEqual(frame.p[0][16]?.[9]?.[1], before, `Снимок ${i + 1}, срабатываний «Обрыва» ${a.stat('stormcallerSnap')}`);
		}
		assert.equal(a.stat('stormcallerSnap'), 0);
	});
}

test('#751 Обрыв: the first step or a dash strikes everybody on it, the longer the harder', () => {
	assert(snapPower(3) > snapPower(1) * 1.7);
	assert.equal(snapPower(9), snapPower(3));
	for (const way of ['step', 'dash']) {
		const a = arena(['stormcallerHold', 'stormcallerSnap']), foes = [100, 170, 240, 310].map(x => a.foe(x, 0));
		for (const e of foes) e.speed = 0;
		calm(a);
		a.go(2);
		const before = foes.map(e => e.hp);
		if (way === 'dash') a.dash(-1, 0);
		a.go(.1, way === 'step' ? [-1, 0] : null);
		assert.equal(a.stat('stormcallerSnap'), 1, way);
		for (const [i, e] of foes.entries()) assert(before[i] - e.hp > a.h.arsenalPower * .9, way);
		assert.equal(a.seen.find(f => f[0] === 'forgefx' && f[2] === FX.snap).length, 6 + foes.length * 2);
	}
});

test('#751 Громовая стрела: lands before her within the screen, waits for a touch, fades without it', () => {
	const a = arena(['stormcallerArrow']);
	calm(a);
	a.foe(-300, 0).speed = 0;
	a.go(1.2, [1, 0]);
	const q = a.extra()[2];
	assert.equal(q.length, 6);
	const x = q[0] - a.h.x, y = q[1] - a.h.y;
	assert(x > 40 && Math.abs(y) < 200, x + ' ' + y);
	a.go(ARROW.life + .3);
	assert.equal(a.stat('stormcallerArrow'), 0);
	assert(!a.kinds().includes(FX.thunder));
	assert.equal(a.extra()?.[2] || 0, 0);
});

const stone = (cards, step = 1) => {
	const a = arena(cards);
	calm(a);
	a.foe(-240, 200).speed = 0;
	a.go(1.1, [1, 0]);
	const g = a.h.arsenalState.stormcallerArrow.list[0];
	g.step = step;
	return { a, g, reach() { for (let i = 0; i < 90 && !g.lit; i++) a.go(dt, [g.x - a.h.x, g.y - a.h.y]); assert(g.lit); } };
};

test('#751 Громовая стрела: her touch calls the sky, it strikes those who are there by then and not before', () => {
	const { a, g, reach } = stone(['stormcallerArrow']);
	reach();
	const late = a.foe(g.x - a.h.x, g.y - a.h.y), far = a.foe(g.x - a.h.x + 260, g.y - a.h.y);
	late.speed = far.speed = 0;
	a.go(ARROW.fuse - .1, [1, 0]);
	assert.equal(late.hp, late.maxHp);
	a.go(.2, [1, 0]);
	assert(late.maxHp - late.hp > a.h.arsenalPower * 1.9);
	assert.equal(far.hp, far.maxHp);
	assert.equal(a.stat('stormcallerArrow'), 1);
	a.go(1, [1, 0]);
	assert.equal(a.extra()?.[2] || 0, 0, 'one stone, one thunder, then a pause');
});

test('#751 Громовая стрела: a dash across it counts, the hunting cloud lights it too', () => {
	const { a, g } = stone(['stormcallerArrow', 'stormcallerPet']);
	a.h.x = g.x - 90;
	a.h.y = g.y;
	a.h.arsenalState.old = { x: a.h.x, y: a.h.y };
	a.dash(1, 0);
	a.go(.2);
	assert(g.lit);
	const b = stone(['stormcallerArrow', 'stormcallerPet']);
	const k = b.a.h.arsenalState.stormcallerPet;
	b.a.foe(b.g.x - b.a.h.x, b.g.y - b.a.h.y).speed = 0;
	b.a.h.x -= 300;
	b.a.h.arsenalState.old = { x: b.a.h.x, y: b.a.h.y };
	Object.assign(k, { mode: MODE.hunt, n: 6, from: 6, x: b.g.x - 100, y: b.g.y, idle: b.a.room.time + 1, next: 0, left: 3 });
	b.a.go(.5);
	assert(b.g.lit, 'the cloud over it');
});

test('#751 Бог троицу любит: the second and the third fall ahead, each thunder is stronger, a miss starts anew', () => {
	assert(THUNDER.every((q, i) => !i || q.r > THUNDER[i - 1].r && q.power > THUNDER[i - 1].power));
	const { a, reach } = stone(['stormcallerArrow', 'stormcallerThird']);
	const v = a.h.arsenalState.stormcallerArrow;
	reach();
	for (const n of [2, 3]) {
		const next = v.list.find(q => q.step === n);
		assert(next && !next.lit, 'step ' + n);
		for (let i = 0; i < 90 && !next.lit; i++) a.go(dt, [next.x - a.h.x, next.y - a.h.y]);
		assert(next.lit);
	}
	a.go(ARROW.fuse + .1, [1, 0]);
	assert.deepEqual(a.seen.filter(f => f[0] === 'forgefx' && f[2] === FX.thunder).map(f => f[6]), [1, 2, 3]);
	assert.equal(v.list.length, 0);
	const miss = stone(['stormcallerArrow', 'stormcallerThird']), w = miss.a.h.arsenalState.stormcallerArrow;
	miss.reach();
	miss.a.go(ARROW.next + ARROW.pause + .8);
	assert.deepEqual(w.list.map(q => q.step), [1]);
});

test('#751 Bosses and guards: a boss takes the blows, a guard of the outpost is never touched', () => {
	const a = arena(['stormcallerHold', 'stormcallerPet', 'stormcallerArrow']);
	const boss = a.room.spawnEnemy('ram', [a.h], 1, [a.h.x + 200, a.h.y]);
	boss.hp = boss.maxHp = 1e6;
	const guard = a.foe(120, 0);
	guard.outpost = {};
	guard.speed = boss.speed = 0;
	a.room.rebuildGrid();
	calm(a);
	a.go(1);
	assert(!a.extra()[1]?.slice(1).includes(guard.id));
	assert(boss.hp < boss.maxHp);
});

test('#751 A fall, a teleport and the loss of the cards leave nothing of the moves on the field', () => {
	const cards = ['stormcallerHold', 'stormcallerPet', 'stormcallerArrow'];
	const full = () => {
		const a = arena(cards);
		for (const x of [100, 160, 220]) a.foe(x, 0).speed = 0;
		a.go(1.2);
		assert(a.extra()[0] && a.extra()[1] && a.extra()[2]);
		return a;
	};
	const down = full();
	down.h.st = 1;
	down.go(.1);
	assert.equal(down.extra() || null, null);
	const bare = full();
	bare.h.arsenal = gearOf(['teeth', 'special']);
	bare.go(.1);
	assert.equal(bare.extra() || null, null);
	const moved = full();
	moved.h.x += 5000;
	moved.go(dt);
	assert(!moved.extra()?.[1] && !moved.extra()?.[2]);
	assert(Math.hypot(moved.extra()[0][0] - moved.h.x, moved.extra()[0][1] - moved.h.y) < 100);
});

test('#751 The far jumps of the cloud carry her number and every shot of hers is heard', async () => {
	const { Sound } = await import('../public/js/audio.js');
	const a = arena(['stormcallerPet'], { ally: 'witch' });
	a.go(dt, [1, 0]);
	for (const x of [100, 170, 240]) a.foe(x, 0);
	a.cast();
	a.go(dt);
	const zaps = a.seen.filter(f => f[0] === 'zap' && f.length > 5);
	assert(zaps.length && zaps.every(f => f[5] === 1));
	const squad = new Squad(), row = pid => Object.assign([], { 0: pid, 8: 0 }), at = { 1: a.h, 2: { x: zaps[0][3], y: zaps[0][4] } };
	const game = { me: 2, meta: () => ({}), view: { tm: 1, b: { p: [row(1), row(2)] } }, playerPos: pid => at[pid], zaps: zaps.map(f => ({ pts: f.slice(1, 5), t: 0, by: f[5] })) };
	squad.update(game);
	assert(game.zaps.every(z => z.by === 1));
	const heard = [], stub = { at: key => (heard.push(key), null), atPlayer: key => (heard.push(key), null), playFx: Sound.prototype.playFx, storm: Sound.prototype.storm };
	const on = hero => ({ meta: () => ({ hero }) });
	for (const kind of [FX.legs, FX.strike, FX.snap, FX.stuck, FX.touch, FX.hold, FX.launch]) {
		heard.length = 0;
		stub.playFx(['forgefx', 1, kind, 0, 0, 1, 10, 20], on('stormcaller'));
		assert.equal(heard.length, 1, String(kind));
		stub.playFx(['forgefx', 1, kind, 0, 0, 1, 10, 20], on('smith'));
		assert.equal(heard.length, 1, 'of another hero: ' + kind);
	}
});

test('#751 The page draws and names every mix of the three moves, an empty place in the row is a zero', async () => {
	const { draw, status } = await import('../public/js/evo-stormcaller.js');
	const ids = PAIRS.flat(), pictures = [], real = JSON.parse(fs.readFileSync(new URL('../public/sprites/manifest.json', import.meta.url), 'utf8'));
	const sheets = real.sprites ?? real, ctx = new Proxy({}, { get: (_, k) => (k === 'globalAlpha' ? 1 : () => {}), set: () => true });
	const sprites = { get: id => {
		assert(sheets[id], id + ' is no sprite');
		pictures.push(id);
		return { img: {}, cw: sheets[id].cell[0], ch: sheets[id].cell[1], frames: sheets[id].frames };
	} };
	const events = Object.values(FX).map(kind => ({ data: [kind, 20, 30, kind === FX.snap ? 150 : 3, 2, 40, 50, 90, 60], age: .05 }));
	const base = { renderer: { sprites }, ctx, own: true, x: 0, y: 0, t: .5, tm: 10, game: { enemyPos: id => (id === 9 ? null : { x: id * 30, y: 10 }) } };
	for (const cloud of [0, [40, 10, 0, 0, 0], [40, 10, 120, 0, 0], [200, 10, 55, 1, 120], [90, 10, 0, 2, 120]])
		for (const hold of [0, [900, 1, 9, 2, 3, 4, 5, 6], [0, 1, 9, 2]])
			for (const arrows of [0, [10, 20, 900, 1600, 0, 1], [10, 20, 900, 1600, 1050, 2], [10, 20, 900, 1600, 1050, 2, 50, 60, 990, 1330, 0, 3]])
				for (const extra of cloud || hold || arrows ? [[cloud, hold, arrows]] : [null, undefined]) {
					for (const id of ids) assert.equal(typeof status(id, { extra }), 'string', id + JSON.stringify(extra));
					for (const layer of ['ground', 'front']) for (const prevExtra of [extra, null]) for (const now of [events, []]) draw({ ...base, layer, extra, prevExtra, events: now });
				}
	assert.deepEqual([...new Set(pictures)].sort(), Object.keys(sheets).filter(id => id.startsWith('evo_stormcaller_')).sort(), 'and no picture is left unused');
});

test('#867 Долгая молния держит 5/10 и 7/12, переходит через просвет и выпускает родную грозу', () => {
	for (const rank of [1, 2, 3]) {
		const a = arena(['stormcallerHold']);
		a.h.smithy.paths = { stormcallerHold: rank };
		calm(a);
		for (let i = 0; i < 12; i++) a.foe(90 + i * 47 + (rank >= 2 && i === 11 ? 145 : 0), 0).speed = 0;
		a.go(2, t => [t % .4 < .2 ? -1 : 1, 0]);
		assert.equal(a.extra()[1].length - 1, rank === 1 ? 5 : 7);
		a.go(3.6);
		assert.equal(a.extra()[1].length - 1, rank === 1 ? 10 : 12);
		assert.equal(!!a.stat('path'), rank === 3);
	}
});

test('#867 Туча раздаёт пять подтверждённых ног, летит во вторую толпу и выпускает не больше трёх гроз', () => {
	for (const rank of [1, 2, 3]) {
		const a = arena(['stormcallerPet']);
		a.h.smithy.paths = { stormcallerPet: rank };
		calm(a);
		const pack = x => Array.from({length:5}, (_, i) => a.foe(x, (i-2)*38));
		const first = pack(95), second = pack(335);
		for (const e of [...first,...second]) e.speed = 0;
		a.go(dt);
		const k = a.h.arsenalState.stormcallerPet;
		k.n = FULL; a.dash();
		a.go(2.7);
		const feet = a.seen.filter(ev => ev[0] === 'pathContact');
		assert(feet.some(ev => ev[4].length === 5));
		if (rank >= 2) assert(second.some(e => feet.some(ev => ev[4].includes(e.id))));
		assert.equal(a.stat('path'), rank === 3 ? 3 : 0);
	}
});

test('#867 Два камня дают один гром, его радиус растёт, на вершине из камня выходит родная гроза', () => {
	for (const rank of [1,2,3]) {
		const a = arena(['stormcallerArrow']);
		a.h.smithy.paths = { stormcallerArrow: rank };
		calm(a);
		a.foe(-240, 200).speed = 0;
		a.go(1.1,[1,0]);
		const list = a.h.arsenalState.stormcallerArrow.list;
		assert.equal(list.length,2);
		const g = list[1];
		a.foe(g.x-a.h.x+118, g.y-a.h.y).speed = 0;
		for (let i=0; i<90 && !g.lit; i++) a.go(dt,[g.x-a.h.x,g.y-a.h.y]);
		assert(g.lit); assert.equal(a.extra()[2].length,6);
		a.go(1);
		const hits = a.seen.filter(f=>f[0] === 'forgefx' && f[2] === FX.thunder);
		assert.equal(hits.length,1);
		assert.equal(hits[0][5],rank >= 2 ? 147 : 105);
		assert.equal(a.stat('path'),rank === 3 ? 1 : 0);
	}
});

test('#867 Громовая стрела III хранит силу от поджигания до взрыва', () => {
	const { a, g, reach } = stone(['stormcallerArrow']);
	a.h.smithy.paths = { stormcallerArrow: 3 };
	Object.assign(a.h.bossItems, { ids: ['lamp'], flames: 2, nextFlame: Infinity });
	reach();
	const power = a.h.arsenalPower;
	const e = a.foe(g.x - a.h.x, g.y - a.h.y);
	e.speed = 0;
	a.h.bossItems.flames = 0;
	a.h.mods.dmgMul *= 2;
	const hits = [], hurt = a.room.hurtEnemy;
	a.room.hurtEnemy = function(target, amount, owner, src, ...rest) {
		if (target === e && owner === a.h) hits.push({ amount, src });
		return hurt.call(this, target, amount, owner, src, ...rest);
	};
	a.go(ARROW.fuse + .2);
	const thunder = hits.find(hit => hit.src.arsenalEffect === 'stormcallerArrow');
	assert.ok(thunder?.src.lampBoost);
	assert.equal(thunder.amount, power * THUNDER[0].power);
	const child = hits.find(hit => hit.src.arsenalHit);
	assert.ok(child?.src.lampBoost);
	assert.equal(child.src.arsenalHit.power, power);
});

test('#867 Туча III сохраняет силу рывка, включая три дочерние грозы', () => {
	const a = arena(['stormcallerPet']);
	a.h.smithy.paths = { stormcallerPet: 3 };
	calm(a);
	for (const x of [95, 335]) for (let i = -2; i <= 2; i++) a.foe(x, i * 38).speed = 0;
	a.go(dt);
	a.h.arsenalState.stormcallerPet.n = FULL;
	Object.assign(a.h.bossItems, { ids: ['lamp'], flames: 2, nextFlame: Infinity });
	a.dash();
	const power = a.h.arsenalPower;
	a.h.bossItems.flames = 0;
	a.h.mods.dmgMul *= 2;
	const hits = [], hurt = a.room.hurtEnemy;
	a.room.hurtEnemy = function(e, amount, owner, src, ...rest) {
		if (owner === a.h && src.weapon === 'lightning') hits.push(src);
		return hurt.call(this, e, amount, owner, src, ...rest);
	};
	a.go(2.7);
	assert.equal(a.stat('path'), 3);
	assert.ok(hits.some(src => src.arsenalHit) && hits.some(src => src.arsenalEffect === 'stormcallerPet'));
	for (const src of hits) {
		assert.ok(src.lampBoost);
		assert.equal(src.arsenalHit?.power ?? src.emberPower, power);
	}
});
