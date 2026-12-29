import { test, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import { Room } from './game.js';
import { tickArsenal } from './arsenal-combat.js';
import { tickBossFields } from './boss-items.js';
import { row, extraRow, shot, step, aim, fire } from './evo-knight.js';
import { requestDash } from './mobility.js';
import { gearOf, generator } from '../public/shared/arsenal.js';
import { TICK_HZ, PLAYER_RADIUS } from '../public/shared/content.js';

const dt = 1 / TICK_HZ, chance = Math.random;
beforeEach(() => { Math.random = generator(687); });
after(() => { Math.random = chance; });
function arena(cards = [], duo = false) {
	const room = new Room('WALL', () => {}, { smithy: true, forgeItems: true, forgeLevels: true });
	room.addPlayer(1, 'Guard', 'knight');
	if (duo) room.addPlayer(2, 'Ally', 'witch');
	assert.ok(room.start());
	room.time = 10;
	const h = room.heroes.get(1);
	h.x = h.y = 0;
	h.arsenal = gearOf(cards);
	room.recalcMods(h);
	function foe(x, y = 0) {
		const e = room.spawnEnemy('ghoul', [h], 1, [x, y]);
		e.hp = e.maxHp = 1e6;
		room.rebuildGrid();
		return e;
	}
	function wait(n) {
		for (let i = 0; i < n; i++) {
			room.time += dt;
			room.tickNo++;
			room.rebuildGrid();
			room.updateTimers();
			tickArsenal(room, dt);
		}
	}
	function move(dx, dy = 0) {
		h.x += dx; h.y += dy;
		h.movedT = room.time;
		h.mvx = dx / Math.hypot(dx, dy);
		h.mvy = dy / Math.hypot(dx, dy);
		wait(1);
	}
	function cast() {
		const w = h.weapons.get('whip');
		w.t = 0;
		room.updateWeapon(h, 'whip', w, dt);
	}
	const events = id => room.fx.filter(f => f[0] === 'forgefx' && f[1] === 1 && f[2] === id);
	return { room, h, foe, cast, move, wait, events };
}

test('#685 knight: only swept steel hits, three front contacts heal once, the back stays open', () => {
	const { h, foe, cast, wait, events } = arena();
	h.hp -= 4;
	const front = [foe(90), foe(96, 25), foe(96, -25)], back = foe(-110);
	cast();
	assert.equal(h.dmg, 0);
	wait(8);
	assert.equal(events(1).length, 1);
	assert.ok(front.every(e => e.hp < e.maxHp));
	assert.equal(back.hp, back.maxHp);
	assert.equal(h.hp, h.maxHp - 3);
	cast();
	wait(8);
	assert.equal(h.hp, h.maxHp - 3);
	assert.equal(h.weapons.size, 1);
});

test('#685 knight: riposte spent once, trailing cut and wave keep one main anchor', () => {
	const { h, foe, cast, wait, events } = arena(['cord', 'teeth', 'special']);
	foe(60);
	const back = foe(-90), far = foe(269);
	wait(1);
	h.verb.riposte = true;
	cast();
	assert.equal(h.verb.riposte, false);
	wait(5);
	assert.equal(back.hp, back.maxHp);
	wait(10);
	assert.ok(back.hp < back.maxHp && far.hp < far.maxHp);
	assert.equal(events(1).length, 2);
	assert.equal(events(3).length, 1);
	assert.equal(h.arsenalState.lines.length, 1);
	assert.equal(h.arsenalStats.main, 1);
});

test('#685 knight: standing alone never attacks, a short stop and dash never spend a bash', () => {
	const { h, room, foe, wait, move } = arena();
	const e = foe(95);
	wait(14); move(6); wait(18);
	assert.equal(e.hp, e.maxHp);
	assert.deepEqual(row(h, room), [1]);
	room.handle(1, { t: 'dash', run: room.runLog.id, request: 1, expiresAt: Date.now() + 1000, x: 1, y: 0 });
	assert.ok(h.dash);
	move(15);
	assert.equal(h.arsenalStats?.bash, undefined);
	assert.equal(row(h, room), null);
});

test('#685 knight: the native bash goes where the step goes', () => {
	for (const [cards, direction, hits] of [[[], -1, false], [['teeth'], 1, false]]) {
		const { h, room, foe, move, wait } = arena(cards);
		wait(15); move(direction * 6); wait(11);
		const e = foe(-194, 80);
		move(6); wait(2);
		assert.equal(e.hp < e.maxHp, hits);
		if (hits) {
			assert.ok(e.stunT > room.time);
			const hp = e.hp, snapshot = row(h, room);
			wait(12);
			assert.deepEqual(row(h, room), snapshot);
			assert.equal(e.hp, hp);
		}
		assert.equal(h.arsenalStats.bash, 1);
	}
});

test('#685 knight: the bash hits and moves a body, the boss takes the blow without displacement', () => {
	for (const boss of [false, true]) {
		const { h, foe, wait, move, room } = arena(['blast']);
		const e = foe(150); e.boss = boss;
		wait(16); move(6); wait(10);
		assert.equal(h.arsenalStats.bash, 1);
		assert.ok(e.hp < e.maxHp && e.maxHp - e.hp < 3 * h.arsenalPower);
		assert.equal(e.x > 150, !boss);
		assert.equal(e.stunT > room.time, !boss);
		const hp = e.hp;
		wait(80);
		assert.equal(e.hp, hp);
	}
});

test('#685 knight: old attacks expire on down, disconnect or finale transition', () => {
	for (const key of ['down', 'offline', 'finale']) {
		const { h, room, foe, wait, move, cast } = arena(['teeth']);
		wait(16); move(4);
		const e = foe(94);
		cast();
		h.verb.riposte = true;
		if (key === 'down') h.st = 1;
		if (key === 'offline') h.offline = true;
		if (key === 'finale') room.fin = {};
		wait(2);
		assert.equal(row(h, room), null);
		h.st = 0; h.offline = false;
		wait(90);
		assert.equal(h.verb.riposte, false);
		assert.equal(e.hp, e.maxHp);
	}
});

test('#685 knight: adjacent rulesets keep their own combat', () => {
	for (const flags of [{}, { smithy: true, forgeItems: true }]) {
		const room = new Room('BASE', () => {}, flags);
		room.addPlayer(1, 'Guard', 'knight');
		assert.ok(room.start());
		const h = room.heroes.get(1), c = { h, room, id: 'whip' };
		assert.equal(aim(c), undefined);
		assert.equal(fire(c), false);
		step(c, dt);
		assert.equal(row(h, room), null);
		assert.ok(!h.arsenalState);
	}
});

test('#685 knight: moving past a distant off-axis enemy still aims the narrow wave at it', () => {
	const { foe, cast, move, wait, events } = arena(['special']);
	move(5);
	const far = foe(217, 134);
	cast();
	wait(9);
	assert.ok(far.hp < far.maxHp);
	assert.equal(events(3).length, 1);
});

test('#685 knight: twelve stance contacts arm the next native swing, planted flag does not spend it', () => {
	const { h, foe, cast, move, wait, events } = arena(['flag']);
	wait(19);
	h.verb.stance = true;
	const targets = Array.from({ length: 12 }, (_, i) => foe(70, i * 2));
	cast();
	wait(8);
	assert.equal(h.verb.riposte, true);
	assert.equal(h.verb.stats.gates, 1);
	h.verb.stance = false;
	for (const e of targets) e.dead = true;
	move(84);
	foe(-124);
	cast();
	wait(10);
	assert.equal(h.arsenalStats.flag, 1);
	assert.equal(h.verb.riposte, true);
	foe(120);
	cast();
	wait(14);
	assert.equal(h.verb.riposte, false);
	assert.equal(h.arsenalStats.bash, 1);
	assert.equal(events(1).filter(e => e[7] & 4).length, 1);
});

// ---- #687: the real room with moving enemies

const cat = ['knightDoor', 'knightHares', 'knightAcrobats'], base = ['outpost', 'knightOle', 'knightSpringboard'];
function battle(cards, { friend = null, hp = 1e6 } = {}) {
	const r = new Room('PLAY', () => {}, { smithy: true, forgeItems: true, forgeLevels: true });
	r.setMode('lunch');
	r.addPlayer(1, 'Guard', 'knight');
	if (friend) r.addPlayer(2, 'Friend', friend);
	assert.ok(r.start());
	r.spawn = () => {};
	r.bossAt = [];
	r.enemies.length = 0;
	const h = r.heroes.get(1), ally = r.heroes.get(2);
	h.x = h.y = 0;
	h.arsenal = gearOf(cards);
	r.recalcMods(h);
	h.maxHp = h.hp = 1e6;
	h.weapons.get('whip').t = 1e9;
	if (ally) { ally.x = 1500; ally.y = 1500; ally.maxHp = ally.hp = 1e6; for (const w of ally.weapons.values()) w.t = 1e9; }
	const seen = { fx: [], bodies: new Set(), extra: null };
	// The room empties the queue inside a tick, so every event is written down as it is pushed.
	let queue = r.fx;
	const listen = q => Object.assign(q, { push(...list) { seen.fx.push(...list.filter(f => f[0] === 'forgefx' && f[1] === 1)); return Array.prototype.push.apply(q, list); } });
	listen(queue);
	Object.defineProperty(r, 'fx', { get: () => queue, set(q) { queue = listen(q); } });
	let request = 0;
	const spawn = (type, x, y, life = hp) => { const e = r.spawnEnemy(type, [h], 1, [x, y]); e.hp = e.maxHp = life; r.rebuildGrid(); return e; };
	// One server tick with the hero walking at his own speed.
	const tick = (x = 0, y = 0) => {
		if (!h.dash) {
			const l = Math.hypot(x, y) || 1, step = h.speed * h.mods.speedMul * dt;
			r.onPos(1, { x: h.x + x / l * step, y: h.y + y / l * step, fx: x || 1, fy: y, epoch: h.moveEpoch ?? 0 });
		}
		r.tick(dt);
		seen.extra = extraRow(h, r);
		for (const row of [row0(), seen.extra?.flat(2) ?? []]) for (const n of row) assert.ok(Number.isInteger(n), 'only whole numbers go to the client');
		for (let i = 1; i < (seen.extra?.[3]?.length ?? 0); i += 5) seen.bodies.add(seen.extra[3][i]);
	};
	const row0 = () => row(h, r) ?? [];
	const run = (s, x = 0, y = 0) => { for (let i = 0; i < Math.round(s * TICK_HZ); i++) tick(x, y); };
	const dash = (x, y = 0) => requestDash(r, 1, { run: r.runLog?.id, request: ++request, expiresAt: Date.now() + 1000, x, y });
	const events = id => seen.fx.filter(f => f[2] === id);
	const n = id => h.arsenalStats?.[id] ?? 0;
	return { r, h, ally, spawn, run, tick, dash, seen, events, n };
}
const line = (b, n, x, gap = 26, type = 'ghoul', hp) => Array.from({ length: n }, (_, i) => b.spawn(type, x, (i - (n - 1) / 2) * gap, hp));

test('#687 Застава: a stop puts the gate up at once, the pursuit climbs it instead of the knight', () => {
	for (const cards of [[], ['outpost'], ['outpost', 'knightDoor']]) {
		const b = battle(cards), list = line(b, 8, 170);
		b.run(.35);
		assert.equal(b.n('outpost'), +!!cards.length);
		b.run(2);
		const near = list.filter(e => e.x < 50).length;
		if (!cards.length) { assert.ok(near > 2 && b.seen.extra === null); continue; }
		assert.equal(near, 0);
		assert.ok(b.seen.bodies.has(4), 'bodies press the shields');
		assert.equal(b.h.hp, b.h.maxHp);
		b.run(4);
		// The gate falls outwards, the heap goes down with it and gets the blow.
		assert.ok(b.events(10).length >= 1 && list.filter(e => e.hp < e.maxHp).length >= 6);
		assert.equal(b.events(10)[0][6], 1);
	}
});

test('#687 Застава: the leaves fall on the heap, a second stop at the same place gives a new gate', () => {
	const b = battle(['outpost']), list = line(b, 8, 170);
	b.run(.4);
	const g = b.h.arsenalState.evo.gate;
	while (b.h.arsenalState.evo.gate === g) b.tick();
	b.run(.35);
	for (const e of list) assert.ok(e.x > g.x + 50, `${e.x} lies outside`);
	const [x, y] = [b.h.x, b.h.y];
	for (const back of [0, 20]) {
		b.run(.3, -1, 0);
		// Walks back to the same place and stops again.
		while (b.h.x < x - back) b.tick(1, 0);
		const n = b.n('outpost');
		while (b.h.arsenalState.evo.gate) b.tick(0, 0), b.h.arsenalState.evo.shut = true;
		b.run(.1, 0, -1);
		b.run(.5);
		assert.ok(Math.hypot(b.h.x - x, b.h.y - y) < 40);
		assert.ok(b.n('outpost') > n, `back to ${back}`);
	}
});

test('#687 Застава: even three of the pursuit break into the gate instead of flowing round it', () => {
	const b = battle(['outpost']), list = [b.spawn('ghoul', 200, 150), b.spawn('ghoul', 190, 0), b.spawn('ghoul', 200, -150)];
	b.run(1.6);
	assert.equal(list.filter(e => e.hold?.key === 'press').length, 3);
});

test('#687 Застава: looks at the thickest side of a ring, does not stand up while running or alone', () => {
	const b = battle(['outpost']);
	for (let i = 0; i < 10; i++) b.spawn('ghoul', -170 - i * 6, (i - 5) * 14);
	for (const [x, y] of [[200, 0], [0, 200], [0, -200]]) b.spawn('ghoul', x, y);
	b.run(.1, 0, 1);
	assert.equal(b.seen.extra, null);
	b.run(.35);
	assert.ok(Math.cos(b.seen.extra[0][3] / 100) < -.8);
	const c = battle(['outpost']);
	c.run(2);
	assert.equal(c.n('outpost'), 0);
});

test('#687 Застава: with nobody ordinary around it stands up against a lone boss or an elite', () => {
	for (const kind of ['boss', 'elite']) {
		const b = battle(['outpost']), e = b.spawn('ghoul', -220, 0);
		e[kind] = true;
		b.run(.4);
		assert.equal(b.n('outpost'), 1, kind);
		assert.ok(Math.cos(b.seen.extra[0][3] / 100) < -.9, kind);
		b.run(3);
		assert.ok(e.hp < e.maxHp, kind);
	}
});

test('#687 Застава: spit and arrows of the horde stop at the shields, a big one gets through once', () => {
	const b = battle(['outpost']);
	line(b, 4, 200);
	b.run(.4);
	const g = b.h.arsenalState.evo.gate;
	assert.ok(shot(b.r, b.h, { from: 'spitter:shot', vx: -300, vy: 0 }, 4, 0, 1, 200, 0));
	assert.equal(shot(b.r, b.h, { from: 'boss:shot', vx: -300, vy: 0 }, 4, 0, 1, 200, 0), null);
	assert.equal(shot(b.r, b.h, { from: 'spitter:shot', vx: 0, vy: 300 }, 4, 0, 1, 200, 0), null);
	const big = b.spawn('brute', g.x + 40, 0);
	b.run(1);
	assert.ok(big.hp < big.maxHp);
	b.run(1.5);
	assert.ok(big.x < g.x, 'the brute is only slowed');
});

test('#687 С ноги: a run into the own gate throws the heap away, only with the development', () => {
	const far = cards => {
		const b = battle(cards), list = line(b, 8, 190);
		b.run(2);
		b.run(.5, 1, 0);
		b.run(.5);
		return { b, x: list.reduce((s, e) => s + e.x, 0) / list.length, hit: list.filter(e => e.hp < e.maxHp).length };
	};
	const plain = far(['outpost']), kicked = far(['outpost', 'knightDoor']);
	assert.equal(plain.b.n('knightDoor'), 0);
	assert.ok(kicked.b.n('knightDoor') >= 1 && kicked.b.seen.bodies.has(2));
	assert.ok(kicked.x > plain.x + 60, `${kicked.x} against ${plain.x}`);
	assert.equal(kicked.b.n('bash'), 0, 'the kick takes the place of the bash');
	assert.ok(plain.b.n('bash') >= 1);
});

test('#687 С ноги: the first step askew and from further off still leaves the blow to the door', () => {
	const b = battle(['outpost', 'knightDoor']);
	for (let i = 0; i < 8; i++) b.spawn('ghoul', 170 + i * 4, 74 + (i - 4) * 20);
	b.run(1);
	const g = b.h.arsenalState.evo.gate;
	assert.ok(g.ny > .2 && g.ny < .5, `the gate stands askew: ${g.ny}`);
	// A step back, another stop: the gate is a little further than when it went up.
	b.run(.2, -1, 0);
	const n = b.n('bash');
	for (let i = 0; i < 20; i++) { b.h.arsenalState.evo.shut = true; b.tick(); }
	b.tick(0, 1);
	assert.equal(b.h.arsenalState.evo.gate, g);
	b.run(.7, g.nx, g.ny);
	assert.equal(b.n('bash'), n);
	assert.equal(b.n('knightDoor'), 1);
});

// Straight at the pack, then a sharp turn.
const ole = (cards, more = {}, away = false) => {
	const b = battle(cards, more), list = [];
	for (let i = 0; i < 12; i++) list.push(b.spawn('ghoul', (away ? -1 : 1) * (230 + i % 4 * 34), (i % 5 - 2) * 30));
	b.run(.45, 1, 0);
	b.run(.2, 0, -1);
	return { ...b, list };
};

test('#687 Оле!: a turn in the face of the pack hangs the cape, the bulls run past and fall', () => {
	assert.equal(ole([]).seen.extra, null);
	const b = ole(['knightOle']);
	assert.equal(b.n('knightOle'), 1);
	assert.equal(b.seen.extra[1][0], 2);
	assert.ok(b.seen.bodies.has(5));
	b.run(3, 0, -1);
	assert.ok(b.seen.bodies.has(1));
	assert.ok(b.list.filter(e => e.hp < e.maxHp).length >= 9);
	assert.equal(b.h.hp, b.h.maxHp);
	b.run(4);
	assert.equal(b.seen.extra[1][0], 1, 'the cape has grown again');
});

test('#687 Оле!: a sharp turn throws the cape wherever the pack is: in front, behind or all round', () => {
	const sets = { behind: i => [-100 - i % 4 * 26, (i % 5 - 2) * 20], round: i => [Math.cos(i * .53) * 190, Math.sin(i * .53) * 190], mixed: i => i < 4 ? [170, i * 20 - 30] : [-150, i * 16 - 120] };
	for (const [name, at] of Object.entries(sets)) {
		const b = battle(['knightOle']), list = Array.from({ length: 12 }, (_, i) => b.spawn('ghoul', ...at(i)));
		b.run(.6, 1, 0); b.run(.4, 0, -1);
		assert.equal(b.n('knightOle'), 1, name);
		b.run(3, 0, -1);
		assert.ok(list.filter(e => e.hp < e.maxHp).length >= 8, name);
	}
});

test('#687 Оле!: a turn in flight is only a flick at three bodies and never costs the real throw', () => {
	const b = battle(['knightOle']), cape = () => b.h.arsenalState.evo.ole;
	for (let i = 0; i < 5; i++) b.spawn('ghoul', -110, (i - 2) * 24);
	b.run(.5, 1, 0); b.run(.2, 0, -1);
	assert.equal(b.n('knightOle'), 1);
	assert.equal(b.seen.extra[1][6], 0, 'a small cape');
	assert.ok(cape().run.size <= 3);
	// The pack comes from the front while the flick still hangs.
	for (let i = 0; i < 10; i++) b.spawn('ghoul', b.h.x + (i % 5 - 2) * 24, b.h.y - 190 - (i >> 1) * 14);
	b.run(.45, 0, -1); b.run(.2, 1, 0);
	assert.equal(b.n('knightOle'), 2);
	assert.equal(b.seen.extra[1][6], 1, 'the whole cape');
	assert.ok(cape().run.size >= 8);
	b.run(3, 1, 0);
	assert.ok(b.r.enemies.every(e => e.hold?.key !== 'charge'));
});

test('#687 Оле!: alone with a boss the cape lands on his face, he takes the blow and stays himself', () => {
	const b = battle(['knightOle']), boss = b.spawn('ghoul', 180, 0);
	boss.boss = true; boss.spd = boss.speed = 0;
	b.run(.5, 1, 0); b.run(.3, 0, -1);
	assert.equal(b.seen.extra[1][7], boss.id);
	assert.ok(boss.hp < boss.maxHp && !boss.hold);
	b.run(1.5, 0, -1);
	assert.notEqual(b.seen.extra[1]?.[0], 2);
});

test('#687 Оле!: small corrections and turns with nobody near leave the cape on the shoulders', () => {
	for (const more of [0, 1]) {
		const b = battle(['knightOle']);
		if (more) b.spawn('ghoul', 150, 0);
		b.run(.6, 1, 0); b.run(.4, 0, -1);
		assert.equal(b.n('knightOle'), 0);
	}
	const c = battle(['knightOle']);
	line(c, 6, 260);
	c.run(.4, 1, 0); c.run(.3, 1, 1);
	assert.equal(c.n('knightOle'), 0);
});

test('#687 Фокус: the cape swells over the fallen and the next turn lets harmless hares out', () => {
	const plain = ole(['knightOle']);
	plain.run(2, 0, -1); plain.run(1, 1, 0);
	assert.equal(plain.n('knightHares'), 0);
	const b = ole(['knightOle', 'knightHares']);
	b.run(1.7, 0, -1);
	assert.equal(b.seen.extra[1][0], 3);
	b.run(.5, 0, -1);
	b.run(.4, 1, 0);
	assert.equal(b.n('knightWhisk'), 1);
	assert.ok(b.n('knightHares') >= 5);
	const hares = b.list.filter(e => e.hold?.key === 'hare');
	assert.ok(hares.length >= 5);
	for (const e of b.list) if (!hares.includes(e)) e.dead = true;
	const hp = b.h.hp, before = hares.map(e => e.hp);
	for (const e of hares) { e.x = b.h.x + 6; e.y = b.h.y; }
	b.run(.3);
	assert.equal(b.h.hp, hp, 'hares do not bite');
	b.run(3);
	assert.ok(hares.every((e, i) => e.hp < before[i] && !e.hold));
	// Weak ones are gone together with the hare.
	const weak = ole(['knightOle', 'knightHares'], { hp: 60 });
	weak.run(1.7, 0, -1); weak.run(4, 1, 0);
	assert.ok(weak.list.filter(e => e.dead).length >= 5);
});

const leave = (cards, more = {}) => {
	const b = battle(cards, more), list = [];
	for (let i = 0; i < 14; i++) list.push(b.spawn('ghoul', 60 + i * 14, (i % 5 - 2) * 26));
	b.run(.2);
	assert.equal(b.dash(-1), undefined);
	b.run(1.6, -1, 0);
	return { ...b, list };
};

test('#687 Трамплин: the dash leaves the board and the pursuit is thrown back over the heads', () => {
	const none = leave([]), b = leave(['knightSpringboard']);
	assert.equal(none.seen.extra, null);
	assert.equal(b.n('knightSpringboard'), 1);
	assert.ok(b.n('knightBoing') >= 6 && b.seen.bodies.has(2));
	b.run(1.5, -1, 0); none.run(1.5, -1, 0);
	const mean = q => q.list.reduce((s, e) => s + e.x, 0) / q.list.length;
	assert.ok(mean(b) > mean(none) + 90);
	assert.ok(b.list.filter(e => e.hp < e.maxHp).length >= 6);
	b.run(3);
	assert.equal(b.seen.extra?.[2] ?? 0, 0, 'the shield is back in the hand');
});

test('#687 Трамплин: the sixteenth jump ends it, the shield is never left idle in a crowd', () => {
	const b = battle(['knightSpringboard']), v = () => b.h.arsenalState.evo.board;
	for (let i = 0; i < 60; i++) b.spawn('ghoul', Math.cos(i) * (60 + i * 4), Math.sin(i) * (60 + i * 4));
	b.run(.2); b.dash(-1); b.run(.2, -1, 0);
	while (v() && !v().back) { b.tick(-1, 0); assert.ok(b.r.time < 16); }
	assert.equal(b.n('knightBoing'), 16);
	assert.ok(b.seen.bodies.has(3), 'the last one flies over the screen');
	assert.ok(b.r.enemies.every(e => e.hold?.key !== 'run'));
	b.run(1, -1, 0);
	assert.equal(v(), null);
	assert.equal(b.events(34).length, 1);
});

test('#687 Трамплин: up and down the first jumps stay on the screen, a lone boss gets the shield itself', () => {
	for (const y of [-1, 1]) for (const cards of [['knightSpringboard'], ['knightSpringboard', 'knightAcrobats']]) {
		const b = battle(cards);
		for (let i = 0; i < 60; i++) b.spawn('ghoul', Math.cos(i) * (60 + i * 4), Math.sin(i) * (60 + i * 4));
		b.run(.2); b.dash(0, y);
		let seen = 0, was = 0;
		for (let i = 0; i < 80; i++) {
			b.tick(0, y);
			const p = b.h.arsenalState.evo.board, n = b.n('knightBoing');
			if (n > was && Math.abs(p.y - b.h.y) < 340) seen += n - was;
			was = n;
		}
		if (cards.length === 1) assert.ok(seen >= 12, `${seen} jumps in sight`);
		else for (const f of b.events(31)) assert.ok(Math.abs(f[4] - b.h.y) < 720 && f[6] >= 4);
		if (cards.length > 1) assert.equal(b.events(31).length, 1);
	}
	const b = battle(['knightSpringboard']), boss = b.spawn('ghoul', 200, 0);
	boss.boss = true; boss.spd = boss.speed = 0;
	b.run(.2); b.dash(-1); b.run(1.5, -1, 0);
	assert.ok(boss.hp < boss.maxHp && b.events(33).length === 1);
	assert.equal(b.h.arsenalState.evo.board, null);
});

test('#499 У кольца пустая попытка разворачивает Стража, а рывок внутрь опрокидывает Акробатов', () => {
	const b = battle(['knightSpringboard', 'knightAcrobats', ...Array(5).fill('dash')], { friend: 'witch' });
	const { r, h } = b;
	r.fin = { cx: 0, cy: 0, r: 440, r1: 440, lord: null };
	r.finPlan = { warn: 999, pre: 999, lord: 999 };
	const wall = r.fin.r - PLAYER_RADIUS;
	h.x = wall - 180;
	b.run(.2);
	b.dash(1);
	b.run(1.11);
	const board = h.arsenalState.evo.board;
	for (const y of [-8, 8]) b.spawn('ghoul', board.x - 20, y);
	while (r.time < h.dashReadyAt || board.tower.length < 2) {
		assert.ok(r.time < 3);
		b.tick();
	}
	assert.equal(h.x, wall);
	h.fx = h.mvx = -1;
	b.dash(1);
	assert.equal(h.fx, 1);
	assert.equal(h.mvx, 1);
	assert.equal(h.dashCooldown, 0);
	b.run(.3);
	assert.equal(h.x, wall);
	assert.equal(board.tower.length, 2);
	assert.equal(board.fall, null);
	assert.equal(b.n('knightAcrobats'), 0);
	b.dash(-1);
	b.tick();
	assert.ok(h.x < wall);
	assert.ok(board.fall && r.time < board.idle);
	assert.equal(b.n('knightAcrobats'), 1);
});

test('#687 Акробаты: the tower topples after the knight, onto those who chase him', () => {
	const b = leave(['knightSpringboard', 'knightAcrobats']);
	assert.ok(b.seen.bodies.has(6));
	const board = b.seen.extra[2], late = Array.from({ length: 5 }, (_, i) => b.spawn('ghoul', board[1] - 60 - i * 26, 6));
	b.run(2, -1, 0);
	const [fall] = b.events(31);
	assert.ok(fall && fall[6] >= 2 && Math.cos(fall[5] / 100) < -.8);
	assert.ok(b.n('knightAcrobats') >= 1 && b.n('knightTimber') >= 2);
	b.run(1.2);
	assert.ok(late.filter(e => e.hp < e.maxHp).length >= 2);
});

test('#687 Акробаты: running straight away from the shield still builds a proper tower', () => {
	const b = battle(['knightSpringboard', 'knightAcrobats']);
	b.run(.1); b.dash(-1); b.run(.3, -1, 0);
	const p = b.h.arsenalState.evo.board;
	assert.ok(p);
	while (p.x - b.h.x < 380) b.tick(-1, 0);
	for (let i = 0; i < 8; i++) b.spawn('ghoul', p.x + 40 + i * 14, p.y + (i % 3 - 1) * 14);
	let tall = 0;
	for (let i = 0; i < 40; i++) { b.tick(i % 2 ? -.1 : .1, 0); tall = Math.max(tall, p.tower.length); }
	assert.ok(tall >= 4, 'tower of ' + tall);
});

test('#687 Акробаты: a shield left above the knight gets a lower tower that fits the screen', () => {
	const b = battle(['knightSpringboard', 'knightAcrobats']);
	b.run(.1); b.dash(0, 1); b.run(.3, 0, 1);
	const p = b.h.arsenalState.evo.board;
	assert.ok(p);
	while (b.h.y - p.y < 245) b.tick(0, 1);
	for (let i = 0; i < 8; i++) b.spawn('ghoul', p.x + (i % 3 - 1) * 14, p.y - 40 - i * 14);
	let tall = 0;
	for (let i = 0; i < 40; i++) { b.tick(0, i % 2 ? -.1 : .1); tall = Math.max(tall, p.tower.length); }
	assert.ok(tall >= 2 && b.h.y - p.y + tall * 38 <= 375, 'tower of ' + tall);
});

test('#687 a boss takes the blows and stays, nobody is held by a fallen knight', () => {
	const b = battle([...base, ...cat]), boss = b.spawn('ghoul', 150, 0);
	boss.boss = true; boss.spd = boss.speed = 0;
	b.run(.4); b.run(.5, 1, 0);
	const [x, y] = [boss.x, boss.y];
	b.run(.3, 0, 1); b.dash(-1); b.run(1, -1, 0);
	assert.ok(boss.hp < boss.maxHp && !boss.hold);
	assert.ok(Math.hypot(boss.x - x, boss.y - y) < 60);
	for (const end of ['down', 'offline', 'finale', 'jump']) {
		const q = ole([...base, 'knightHares'], { friend: 'witch' });
		assert.ok(q.list.some(e => e.hold));
		if (end === 'down') q.h.st = 1;
		if (end === 'offline') q.h.offline = true;
		if (end === 'finale') q.r.fin = {};
		if (end === 'jump') { q.h.x += 400; q.h.y += 400; }
		const fin = q.r.fin;
		q.r.fin = null;
		for (let i = 0; i < 3; i++) { if (fin) tickArsenal(Object.assign(q.r, { fin }), dt); else q.r.tick(dt); }
		assert.ok(q.list.every(e => !e.hold), end);
		if (end === 'down') { q.h.st = 0; q.r.tick(dt); assert.equal(extraRow(q.h, q.r)?.[1]?.[0] ?? 1, 1); }
	}
});

test('#687 a friend is never hit, nor is anybody thrown on him', () => {
	const b = battle([...base, 'knightAcrobats'], { friend: 'witch' });
	for (let i = 0; i < 14; i++) b.spawn('ghoul', 60 + i * 14, (i % 5 - 2) * 26);
	b.ally.x = -230; b.ally.y = 12;
	const hold = () => { b.ally.x = -230; b.ally.y = 12; };
	b.run(.4); b.dash(-1);
	for (let i = 0; i < 90; i++) { hold(); b.tick(-1, 0); }
	for (const f of b.events(32)) assert.ok(Math.hypot(f[3] + 230, f[4] - 12) > 60);
	assert.equal(b.ally.arsenalStats?.knightSpringboard, undefined);
});

test('#687 the sword of the forge is the same with the moves on', () => {
	const dealt = cards => {
		const b = battle(cards), e = b.spawn('ghoul', 80, 0);
		e.boss = true; e.spd = e.speed = 0;
		b.h.weapons.get('whip').t = 0;
		b.tick(1, 0);
		for (let i = 0; i < 12; i++) b.tick();
		return e.maxHp - e.hp;
	};
	const plain = dealt([]);
	assert.ok(plain > 0);
	for (const cards of [['knightOle'], ['knightSpringboard'], [...base]]) assert.ok(dealt(cards) >= plain);
});

test('#687 early wave of ordinary enemies: the moves happen, every set of four cards lives through 20 seconds', () => {
	const all = [...base, ...cat], need = { knightDoor: 'outpost', knightHares: 'knightOle', knightAcrobats: 'knightSpringboard' };
	const sets = [];
	for (let m = 1; m < 64; m++) {
		const set = all.filter((_, i) => m >> i & 1);
		if (set.length <= 4 && set.every(id => !need[id] || set.includes(need[id]))) sets.push(set);
	}
	assert.ok(sets.length > 15);
	const total = {};
	for (const [k, set] of sets.entries()) {
		const b = battle(['teeth', ...set], { hp: 40, friend: k % 3 ? null : 'ranger' });
		b.h.weapons.get('whip').t = 0;
		for (let i = 0; i < 20 * TICK_HZ; i++) {
			if (i % 45 === 0) for (let n = 0; n < 6; n++) {
				const a = i * .7 + n * .35, type = ['ghoul', 'skel', 'bat', 'wisp', 'ghoul', n % 2 ? 'brute' : 'spitter'][n];
				if (b.r.enemies.length < 90) b.spawn(type, b.h.x + Math.cos(a) * 280, b.h.y + Math.sin(a) * 280, 40);
			}
			const phase = Math.floor(i / 25) % 6;
			if (i % 210 === 100) b.dash(Math.cos(i), Math.sin(i));
			b.tick(...[[1, 0], [0, 1], [0, 0], [1, 0], [0, -1], [-1, 0]][phase]);
			for (const e of b.r.enemies) assert.ok(Number.isFinite(e.x) && Number.isFinite(e.y));
		}
		for (const id of set) total[id] = (total[id] ?? 0) + b.n(id);
	}
	for (const id of all) assert.ok(total[id] >= 5, `${id}: ${total[id]}`);
});

for (const rank of [1, 2, 3]) test('Рассечение ' + rank + ' · полёт от кончика и края веера', () => {
	const { h, foe, cast, wait, events } = arena();
	h.smithy.paths = { cleave: rank };
	foe(65);
	const near = foe(285), far = foe(419), side = foe(370, 171), behind = foe(-148);
	cast(); wait(3);
	assert.equal(near.hp, near.maxHp);
	wait(14);
	assert.ok(near.hp < near.maxHp);
	assert.equal(far.hp < far.maxHp, rank >= 2);
	assert.equal(side.hp < side.maxHp, rank === 3);
	assert.equal(behind.hp, behind.maxHp);
	const waves = events(3);
	assert.equal(waves.length, rank === 3 ? 3 : 1);
	assert.ok(waves.every(f => f[7] === 149 && f[9] === (rank === 1 ? 155 : 300)));
});

for (const rank of [1, 2, 3]) test('Длинный клинок ' + rank + ' · досягаемость и толчок', () => {
	const { h, foe, cast, wait, events } = arena();
	h.smithy.paths = { longBlade: rank };
	const near = foe(195), far = foe(249), back = foe(-100, 160);
	// Не даём цели позади стать ближайшей и развернуть весь сектор.
	foe(54);
	cast(); wait(9);
	assert.equal(events(1)[0][5], rank === 1 ? 200 : 260);
	assert.ok(near.hp < near.maxHp);
	assert.equal(far.hp < far.maxHp, rank >= 2);
	assert.equal(near.x, rank === 3 ? 305 : 195);
	assert.equal(back.hp, back.maxHp);
});

test('В пробной комнате Рыцарь получает обычную руку до выхода третьего пути', () => {
	const r = new Room('PATH', () => {}, { smithy: true, forgeItems: true, forgeLevels: true });
	r.addPlayer(1, 'Герой', 'knight');
	r.handle(1, { t: 'weapon-paths', enabled: true });
	assert.ok(r.start());
	const h = r.heroes.get(1);
	r.addXp(h, r.xpNeed(h));
	assert.deepEqual(h.smithyChoice.options, ['cord', 'spring', 'flag']);
	assert.equal(h.pathDraft, undefined);
});

test('Личина сохраняет ранг, место, силу Лампады и источник своей волны', () => {
	const { h, room, foe, cast, wait } = arena();
	h.smithy.paths = {cleave:2, longBlade:1};
	h.bossItems.ids = ['face','lamp','lantern'];
	h.bossItems.flames = 2;
	foe(55);
	cast(); wait(17);
	h.smithy.paths = {cleave:3, longBlade:2};
	h.bossItems.flames = 0;
	h.x = -80;
	const far = foe(435);
	const damage = [], hurt = room.hurtEnemy.bind(room);
	room.hurtEnemy = (e, amount, owner, src, ...rest) => {
		const dealt = hurt(e,amount,owner,src,...rest);
		if (dealt > 0 && e === far) damage.push({owner,src});
		return dealt;
	};
	room.time += 1.5;
	tickBossFields(room,dt);
	const copy = h.arsenalState.evo.swings[0];
	assert.equal(copy.cleave,2);
	assert.equal(copy.origin.x,0);
	assert.ok(Math.abs(copy.reach - (200*1.24 + 7*.24)) < 1e-8);
	wait(17);
	assert.equal(damage.length,1);
	assert.equal(damage[0].owner,h);
	const {raw,bossItem,lampBoost,weapon,arsenalEffect} = damage[0].src;
	assert.deepEqual([raw,bossItem,lampBoost,weapon,arsenalEffect],[true,true,true,'face','cleave']);
});

test('Волна отделяется в середине такта движения у края поля', () => {
	const { h, room, foe, cast, events } = arena();
	h.x = 99990;
	h.smithy.paths = {cleave:1};
	foe(99900);
	cast();
	room.time = 10.08;
	tickArsenal(room,.08);
	room.onPos(1,{x:100007,y:0,fx:1,fy:0});
	assert.equal(h.x,100000);
	room.time = 10.12;
	tickArsenal(room,.04);
	const [wave] = events(3);
	assert.equal(wave[3],1010);
	assert.equal(wave[4],99995);
});

test('Гребень веера отшатывает рядового и направляет падение, элита и босс стоят', () => {
	const {h,room,foe,cast,wait,events} = arena();
	h.smithy.paths = {cleave:3};
	foe(55);
	const walker = foe(303,20), fallen = foe(304,-20), elite = foe(306,5), boss = foe(307,0);
	const held = foe(305,10);
	held.hold = {debt:true};
	elite.elite = 'armored';
	boss.boss = true;
	fallen.hp = 1;
	cast(); wait(17);
	assert.equal(walker.x,318);
	assert.ok(elite.hp < elite.maxHp && elite.x === 306);
	assert.ok(boss.hp < boss.maxHp && boss.x === 307);
	const contacts = events(2).flatMap(ev => ev[5] ?? []);
	const at = contacts.find(([id]) => id === fallen.id)[4];
	assert.deepEqual(room.fx.find(ev=>ev[0]==='die' && ev[1]===304)?.slice(4),[127,0,at,fallen.id]);
	assert.ok(held.hold.owed.length > 0 && held.hp === held.maxHp && held.x === 305);
	assert.ok(contacts.every(([id]) => id !== held.id));
	for (const e of [walker,fallen,elite,boss]) assert.equal(contacts.filter(([id])=>id===e.id).length,1);
});

test('Ширина удара растёт вместе с гребнем и кончается на его дальнем краю', () => {
	const { h, foe, cast, wait } = arena();
	h.smithy.paths = {cleave:2};
	foe(55);
	const early = foe(253,77), late = foe(385,67), end = foe(451), beyond = foe(455);
	for (const e of [early,late,end,beyond]) e.r = 4;
	cast(); wait(17);
	assert.equal(early.hp,early.maxHp);
	assert.ok(late.hp < late.maxHp);
	assert.ok(end.hp < end.maxHp);
	assert.equal(beyond.hp,beyond.maxHp);
});
