import { test, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import { Room } from './game.js';
import { tickArsenal } from './arsenal-combat.js';
import { row, extraRow, shot, step, aim, fire } from './evo-knight.js';
import { requestDash } from './mobility.js';
import { heat, PAUSE, FLY } from '../public/js/evo-knight-heat.js';
import { gearOf, generator } from '../public/shared/arsenal.js';
import { TICK_HZ } from '../public/shared/content.js';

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
const walls = b => { const q = b.seen.extra?.[0] || []; return Array.from({ length: q.length / 7 }, (_, i) => q.slice(i * 7, i * 7 + 7)); };
const freeze = list => { for (const e of list) e.spd = e.speed = 0; return list; };

test('#761 Застава: a short stop raises the shields before the thickest side, nobody climbs them or is led', () => {
	const b = battle(['outpost']), pack = line(b, 9, 190);
	b.run(.15);
	assert.equal(walls(b).length, 0);
	b.run(.1);
	const [q] = walls(b);
	assert.ok(q && Math.abs(q[1] - 66) <= 1 && Math.abs(q[3]) < 40, String(q));
	b.run(1);
	assert.ok(pack.every(e => !e.hold), 'the shields hold bodies, no move owns them');
	assert.ok(pack.filter(e => e.x > 66).length >= 5, 'the middle of the pack still stands behind the shields');
	b.run(5);
	assert.equal(walls(b).length, 0, 'five seconds and it is over');
	assert.ok(b.events(10).length);
});

test('#761 Застава: not while running, not alone, not twice at one place; one wall without the development, three with it', () => {
	const b = battle(['outpost']), row = freeze(line(b, 6, 240));
	b.run(1, 0, 1);
	assert.equal(b.n('outpost'), 0);
	const alone = battle(['outpost']);
	alone.run(2);
	assert.equal(alone.n('outpost'), 0);
	for (const [cards, most] of [[['outpost'], 1], [['outpost', 'knightAvalanche'], 3]]) {
		const q = battle(cards);
		freeze(line(q, 14, 240));
		let top = 0;
		for (let i = 0; i < 5; i++) { q.run(1); top = Math.max(top, walls(q).length); q.run(.35, 0, 1); }
		assert.equal(top, most);
	}
	assert.ok(row.length);
});

test('#761 Застава: a run through the shields sends them over the crowd, one blow each, and the sword follows at once', () => {
	const b = battle(['outpost']), pack = freeze(line(b, 7, 120, 22)), far = freeze([b.spawn('ghoul', 420, 0)])[0], brute = freeze([b.spawn('brute', 170, 10)])[0];
	b.run(.4);
	const w = b.h.weapons.get('whip');
	w.t = 3;
	b.run(.6, 1, 0);
	assert.equal(b.n('outpostFly'), 1);
	assert.ok(w.t < 2, 'the sword does not wait for its turn');
	b.run(1.2, 0, 1);
	const hit = pack.filter(e => e.hp < e.maxHp);
	assert.ok(hit.length >= 6, String(hit.length));
	assert.ok(pack.some(e => e.x > 170));
	assert.ok(brute.hp < brute.maxHp && !brute.hold);
	assert.equal(far.hp, far.maxHp, 'the flight ends');
});

test('#761 Застава: the bash after a long stance tears the shields off and is not lost', () => {
	const b = battle(['outpost']);
	freeze(line(b, 5, 130));
	b.run(.8);
	b.tick(1, 0); b.tick(1, 0);
	assert.ok(b.h.arsenalState.evo.shield, 'the native bash flies');
	b.run(.2, 1, 0);
	assert.equal(b.n('outpostFly'), 1);
	assert.equal(b.n('bash'), 1);
});

test('#761 Застава: shots stop at the shields, a big one leans and passes once, a boss breaks them', () => {
	const b = battle(['outpost']);
	freeze(line(b, 5, 200));
	b.run(.4);
	const shot = (x, y) => { const s = { id: b.r.nextId++, x, y, vx: -300, vy: 0, life: 3, dmg: 10, from: 'spitter:shot', bornAt: b.r.time }; b.r.hostile.push(s); return s; };
	const low = shot(160, 0), past = shot(160, 200);
	b.run(.5);
	assert.ok(!b.r.hostile.includes(low));
	assert.ok(b.r.hostile.includes(past));
	const brute = b.spawn('brute', 92, 0);
	let held = 0, gone = 0;
	for (let i = 0; i < 90; i++) { b.tick(); if (!walls(b).length) break; if (brute.x > 66) held++; else gone++; }
	assert.ok(held > 20 && gone > 0, held + ' ' + gone);
	const q = battle(['outpost']), boss = q.spawn('ghoul', 180, 0);
	boss.boss = true;
	q.run(.4);
	assert.equal(walls(q).length, 1);
	q.run(2);
	assert.ok(boss.hp < boss.maxHp);
	assert.ok(q.events(10).some(f => f[6] === 1), 'broken');
});

test('#761 Обвал: the flying shields tear off the next wall and the next, at a run with every horseshoe too', () => {
	for (const fast of [1, 1.5]) {
		const b = battle(['outpost', 'knightAvalanche']);
		const speed = b.h.mods.speedMul * fast;
		Object.defineProperty(b.h.mods, 'speedMul', { value: speed, writable: false });
		// The pursuit is on the right, he leaves it to the left with two short stops.
		freeze(line(b, 6, 200)); freeze(line(b, 6, 90, 24));
		b.run(.35);
		for (let i = 0; i < 2; i++) { b.run(.95, -1, 0); freeze([b.spawn('ghoul', b.h.x + 150, 0)]); b.run(.35); }
		assert.equal(walls(b).length, 3, 'x' + fast);
		b.run(1.2, 1, 0);
		assert.equal(b.n('outpostFly'), 3, 'x' + fast);
		assert.equal(b.n('knightAvalanche'), 2);
	}
	const plain = battle(['outpost']);
	freeze(line(plain, 6, 120));
	plain.run(.35); plain.run(.5, 1, 0);
	assert.equal(plain.n('knightAvalanche'), 0);
});

test('#761 Обвал: walls side by side do not pull each other', () => {
	const b = battle(['outpost', 'knightAvalanche']), v = () => b.h.arsenalState.evo;
	freeze(line(b, 6, 150));
	b.run(.35);
	const g = v().walls[0];
	v().walls.push({ ...g, y: g.y + 220, big: new Map(), from: { x: 0, y: 220 } });
	b.run(.8, 1, 0);
	assert.equal(b.n('outpostFly'), 1);
});

test('#761 Ответный удар: blows on the shield weaken and heat the blade in three stages, the back stays open', () => {
	const b = battle(['knightAnswer']), front = freeze([b.spawn('ghoul', 60, 0)])[0], back = freeze([b.spawn('ghoul', -60, 0)])[0];
	b.run(.1, 1, 0);
	const h = b.h, blow = e => { h.iframes = 0; const was = h.hp; b.r.contactEnemy = e; b.r.hurtPlayer(h, 100); b.r.contactEnemy = null; return was - h.hp; };
	const open = blow(back), soft = blow(front);
	assert.ok(soft > 0 && Math.abs(soft / open - .4) < .05, soft + ' of ' + open);
	const stages = [];
	for (let i = 0; i < 6; i++) { b.r.time += .3; h.arsenalState.evo.answer.seen = b.r.time; blow(front); stages.push(extraRow(h, b.r)[1][0]); }
	assert.deepEqual(stages, [2, 2, 3, 3, 3, 3]); // one blow has come before, a full blade takes four
	assert.ok(extraRow(h, b.r)[1][3] > 0, 'the moment of the white blade is in the row');
});

test('#761 Ответный удар: a turn gives it back over both sides, a step of 45 degrees keeps it', () => {
	const heat = (b, n) => Object.assign(b.h.arsenalState.evo.answer, { blows: n, at: b.r.time });
	const b = battle(['knightAnswer']);
	b.run(.5, 1, 0);
	const pack = freeze([b.spawn('ghoul', b.h.x + 90, 0), b.spawn('ghoul', b.h.x, 90), b.spawn('ghoul', b.h.x - 130, -90)]);
	heat(b, 5);
	b.run(.2, 1, 1);
	assert.equal(b.n('knightAnswerBlow'), 0);
	b.run(.4, 1, 0);
	[[90, 0], [0, 90], [-130, -90]].forEach(([x, y], i) => Object.assign(pack[i], { x: b.h.x + x, y: b.h.y + y }));
	heat(b, 5);
	b.tick(0, 1); b.run(.4, 0, 1);
	assert.equal(b.n('knightAnswerBlow'), 1);
	assert.equal(b.events(41)[0][8], 3);
	assert.ok(pack[0].hp < pack[0].maxHp && pack[1].hp < pack[1].maxHp);
	assert.equal(pack[2].hp, pack[2].maxHp, 'behind both sides');
	freeze(pack).forEach(e => { e.x = b.h.x - 900; });
	b.h.arsenalState.evo.answer.blows = 0;
	b.run(.4, 1, 0);
	assert.equal(b.n('knightAnswerBlow'), 1, 'a cold blade answers nothing');
	heat(b, 3);
	b.run(6.2, 1, 0);
	assert.equal(b.seen.extra[1][0], 0, 'it cools in six seconds');
});

test('#761 Сполна: a white blade goes all the way round, a caught shot returns to the one who has sent it', () => {
	const b = battle(['knightAnswer', 'knightRepay']);
	b.run(.5, 1, 0);
	const spitter = freeze([b.spawn('spitter', b.h.x + 330, 0)])[0], back = freeze([b.spawn('ghoul', b.h.x - 40, -60)])[0], hp = b.h.hp;
	spitter.shootT = 1e9;
	const shot = (dx, dy) => { const l = Math.hypot(dx, dy), s = { id: b.r.nextId++, x: b.h.x + dx, y: b.h.y + dy, vx: -dx / l * 260, vy: -dy / l * 260, life: 3, dmg: 10, from: 'spitter:shot', bornAt: b.r.time, shooter: spitter }; b.r.hostile.push(s); return s; };
	for (let i = 0; i < 5; i++) shot(150 + i * 14, 0);
	b.run(.5, 1, 0);
	assert.equal(b.n('knightRepayShot'), 5);
	assert.equal(b.h.hp, hp, 'none of them has reached the knight');
	assert.deepEqual([b.seen.extra[1][0], b.seen.extra[1][4]], [3, 5]);
	const life = spitter.hp, ghoul = back.hp;
	b.tick(0, 1);
	assert.ok(b.seen.extra[4]?.length >= 6, 'the way back is in the row');
	b.run(.8, 0, 1);
	assert.ok(spitter.hp < life);
	assert.ok(b.n('knightRepayHit') >= 1);
	assert.ok(back.hp < ghoul || Math.hypot(back.x - b.h.x, back.y - b.h.y) > 170);
	assert.equal(b.events(41)[0][7], 314, 'a full circle');
	// A shot at the back and one without the card go through.
	const from = shot(-120, 0);
	b.run(.6, 0, 1);
	assert.ok(!b.r.hostile.includes(from) || b.n('knightRepayShot') === 5);
	assert.equal(b.n('knightRepayShot'), 5);
});

test('#761 Сполна: real spitters are answered in an ordinary walk with turns', () => {
	const b = battle(['knightAnswer', 'knightRepay']);
	for (const [x, y] of [[300, 0], [300, 80], [-300, 40], [0, 300]]) b.spawn('spitter', x, y);
	for (let i = 0; i < 5; i++) for (const [x, y] of [[1, 0], [0, 1], [-1, 0], [0, -1]]) b.run(1.5, x, y);
	assert.ok(b.n('knightRepayShot') >= 3, String(b.n('knightRepayShot')));
	// The white blade throws the shooters back in the same moment, the shots still find them.
	assert.ok(b.n('knightRepayHit') >= b.n('knightRepayShot') * .7, `${b.n('knightRepayHit')} of ${b.n('knightRepayShot')}`);
});

const crowd = (b, n, seed = 7, r0 = 50, r1 = 300) => { const rnd = generator(seed); return Array.from({ length: n }, () => { const a = rnd() * 6.283, d = r0 + (r1 - r0) * rnd(); return b.spawn(['ghoul', 'skel', 'bat', 'wisp'][Math.floor(rnd() * 4)], b.h.x + Math.cos(a) * d, b.h.y + Math.sin(a) * d); }); };

test('#761 Щитом вперёд: the dash gathers a heap, it falls, the sword strikes it and strikes double after that', () => {
	const b = battle(['knightRam']), pack = freeze(line(b, 7, 110, 20)), side = freeze([b.spawn('ghoul', 100, 190)])[0];
	b.tick();
	b.dash(1);
	b.run(.2, 1, 0);
	assert.ok(pack.filter(e => e.hold?.key === 'pile').length >= 6);
	assert.ok(b.seen.extra[2][0] > 0 && b.seen.bodies.has(2));
	b.run(.4, 1, 0);
	assert.ok(b.seen.bodies.has(1), 'on the ground');
	assert.equal(b.n('knightRamHit'), 1);
	b.run(.4);
	assert.ok(pack.filter(e => e.hp < e.maxHp).length >= 6);
	assert.equal(side.hp, side.maxHp);
	assert.ok(pack.some(e => e.ramUntil > b.r.time), 'open for the next cut');
});

test('#761 Щитом вперёд: an empty dash still ends with the blow, a brute is shoved aside, a boss stops the heap and stays', () => {
	const b = battle(['knightRam']);
	b.tick();
	b.dash(1); b.run(.8, 1, 0);
	assert.equal(b.events(42).length, 1);
	assert.equal(b.n('knightRamHit'), 0);
	const q = battle(['knightRam', 'knightOnrush']), brute = freeze([q.spawn('brute', 120, 6)])[0];
	freeze(line(q, 5, 150));
	q.tick();
	q.dash(1); q.run(.6, 1, 0);
	assert.ok(brute.hp < brute.maxHp && !brute.hold);
	assert.ok(q.seen.extra[2][1] === 2, 'the push goes on past a brute');
	const z = battle(['knightRam', 'knightOnrush']), boss = z.spawn('ghoul', 150, 0);
	boss.boss = true; boss.spd = boss.speed = 0;
	z.tick();
	z.dash(1); z.run(.5, 1, 0);
	assert.equal(z.events(42).length, 1);
	assert.ok(boss.hp < boss.maxHp && !boss.hold && Math.hypot(boss.x - 150, boss.y) < 2);
});

test('#761 Напролом: straight on the heap grows for two seconds, a turn or a stop ends it, every body adds to the blow', () => {
	const grow = (n, end) => {
		const b = battle(['knightRam', 'knightOnrush']);
		freeze(line(b, 5, 110, 20)); for (let i = 0; i < n; i++) freeze(line(b, 3, 260 + i * 40, 30));
		b.tick();
		b.dash(1); b.run(.3, 1, 0);
		const first = b.r.enemies.filter(e => e.hold?.key === 'pile').length;
		b.run(end, 1, 0);
		return { b, first, more: b.r.enemies.filter(e => e.hold?.key === 'pile').length };
	};
	const { b, first, more } = grow(5, 1.2);
	assert.ok(more > first, first + ' ' + more);
	b.run(.2, 0, 1);
	assert.equal(b.events(42).length, 1, 'a turn');
	const stop = grow(2, .5).b;
	stop.run(.3);
	assert.equal(stop.events(42).length, 1, 'a stop');
	assert.equal(grow(2, 2.4).b.events(42).length, 1, 'the time');
});

test('#761 a dash takes nothing back: the cut, the wave and the bash that have begun reach their end', () => {
	const b = battle(['knightRam', 'special']), list = freeze(Array.from({ length: 9 }, (_, i) => b.spawn('ghoul', i * 26, 215)));
	b.h.weapons.get('whip').t = 0;
	b.tick();
	assert.equal(b.events(1).length, 1);
	b.dash(1);
	b.run(.4, 1, 0);
	assert.equal(b.events(3).length, 1, 'the wave has left the sword');
	assert.ok(list.some(e => e.hp < e.maxHp), 'and has reached its target');
	assert.equal(b.events(1).length, 1, 'the next cut waits for the heap');
	const q = battle(['knightRam']), far = freeze([q.spawn('ghoul', 0, 150)])[0];
	q.run(.6); q.tick(0, 1);
	assert.ok(q.h.arsenalState.evo.shield);
	q.dash(1); q.run(.4, 1, 0);
	assert.ok(far.hp < far.maxHp, 'the bash');
});

test('#761 in a thick crowd no move takes all forty bodies from another: the ram works right after the avalanche', () => {
	const b = battle(['outpost', 'knightAvalanche', 'knightAnswer', 'knightRam']);
	crowd(b, 160);
	b.run(.4);
	b.run(.55, Math.cos(walls(b)[0][3] / 100), Math.sin(walls(b)[0][3] / 100));
	assert.ok(b.n('outpostFly') >= 1);
	const fallen = b.r.enemies.filter(e => e.hold?.key === 'fall').length;
	assert.ok(fallen > 4 && fallen <= 16, String(fallen));
	b.dash(1); b.run(.2, 1, 0);
	assert.ok(b.r.enemies.filter(e => e.hold?.key === 'pile').length >= 12);
	assert.ok(b.h.evoHeld.size <= 40);
});

test('#761 whoever is not thrown down is not drawn thrown down: the elite and the boss are never led', () => {
	const b = battle(['outpost', 'knightAnswer', 'knightRam', 'knightOnrush']), big = freeze([b.spawn('ghoul', 130, 0), b.spawn('ghoul', 150, 40)]);
	big[0].elite = true; big[1].boss = true;
	freeze(line(b, 6, 170));
	b.run(.4); b.run(.5, 1, 0); b.dash(1);
	for (let i = 0; i < 60; i++) {
		b.tick(1, 0);
		const rows = b.seen.extra?.[3] ?? [];
		for (let k = 0; k < rows.length; k += 5) assert.ok(!big.some(e => e.id === rows[k]));
	}
	assert.ok(big.every(e => e.hp < e.maxHp && !e.hold));
});

test('#761 nobody is held by a fallen knight, nothing of his stays on the field', () => {
	for (const end of ['down', 'offline', 'finale', 'jump']) {
		const q = battle(['outpost', 'knightRam', 'knightOnrush'], { friend: 'witch' }), pack = freeze(line(q, 7, 110, 20));
		q.run(.4); q.dash(1); q.run(.2, 1, 0);
		assert.ok(pack.some(e => e.hold), end);
		if (end === 'down') q.h.st = 1;
		if (end === 'offline') q.h.offline = true;
		if (end === 'finale') q.r.fin = {};
		if (end === 'jump') { q.h.x += 400; q.h.y += 400; }
		const fin = q.r.fin;
		q.r.fin = null;
		for (let i = 0; i < 3; i++) { if (fin) tickArsenal(Object.assign(q.r, { fin }), dt); else q.r.tick(dt); }
		assert.ok(pack.every(e => !e.hold), end);
		if (end !== 'jump') continue;
		assert.ok(!extraRow(q.h, q.r)?.[0]);
	}
});

test('#761 a friend is never hurt, the body on his side is not thrown at him by the ram', () => {
	const b = battle(['outpost', 'knightAnswer', 'knightRam'], { friend: 'witch' });
	b.ally.x = 200; b.ally.y = 0;
	const hp = b.ally.hp;
	freeze(line(b, 7, 110, 20));
	b.run(.4); b.run(.4, 1, 0); b.dash(1); b.run(1, 1, 0);
	assert.equal(b.ally.hp, hp);
	assert.equal(b.ally.arsenalStats?.knightRam, undefined);
});

test('#761 the sword of the forge is the same with the moves on', () => {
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
	for (const cards of [['outpost'], ['knightAnswer'], ['knightRam'], ['outpost', 'knightAnswer', 'knightRam']]) assert.ok(dealt(cards) >= plain);
});

test('#761 early wave of ordinary enemies: the moves happen, every set of four cards lives through 20 seconds', () => {
	const all = ['outpost', 'knightAnswer', 'knightRam', 'knightAvalanche', 'knightRepay', 'knightOnrush'];
	const need = { knightAvalanche: 'outpost', knightRepay: 'knightAnswer', knightOnrush: 'knightRam' }, sets = [], total = {};
	for (let m = 1; m < 64; m++) {
		const set = all.filter((_, i) => m >> i & 1);
		if (set.length <= 4 && set.every(id => !need[id] || set.includes(need[id]))) sets.push(set);
	}
	assert.ok(sets.length > 15);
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
			b.tick(...[[1, 0], [0, 0], [-1, 0], [0, 0], [1, 0], [0, 1]][phase]);
			for (const e of b.r.enemies) assert.ok(Number.isFinite(e.x) && Number.isFinite(e.y));
			assert.ok((b.h.evoHeld?.size ?? 0) <= 40);
		}
		for (const id of ['outpost', 'knightAnswer', 'knightRam', 'outpostFly', 'knightAvalanche']) total[id] = (total[id] ?? 0) + b.n(id);
	}
	for (const [id, n] of Object.entries(total)) assert.ok(n >= (id === 'knightAvalanche' ? 1 : 5), `${id}: ${n}`);
});

// Plays the picture of the shield at 60 frames a second: blows are times, stage(t) is the row of the server.
function plateFilm(blows, stage, length) {
	const out = [];
	let k = null;
	for (let t = 0; t < length; t += 1 / 60) {
		const hit = blows.filter(b => b <= t).at(-1) ?? 0;
		k = heat(k, { stage: stage(t), hit: hit && 100 + hit, full: 0, tm: 100 + t });
		out.push({ t, light: k.light, sent: k.sent, shown: k.shown, rang: k.rang.splice(0) });
	}
	return out;
}

test('#761 Ответный удар, picture: twelve blows a second keep the plate lit, streaks and rings keep their distance', () => {
	const blows = Array.from({ length: 36 }, (_, i) => .5 + i / 12), film = plateFilm(blows, t => (t < .5 ? 0 : t < .58 ? 1 : t < .75 ? 2 : 3), 5);
	const lit = film.filter(f => f.t > .6 && f.t < 3.4);
	assert.ok(lit.every(f => f.light === 1), 'lit all the time');
	const rings = film.filter(f => f.rang.includes('plate')).map(f => f.t);
	assert.ok(rings.length >= 7 && rings.length <= 9, String(rings.length));
	for (let i = 1; i < rings.length; i++) assert.ok(rings[i] - rings[i - 1] >= PAUSE - 1e-6);
	assert.ok(film.filter(f => f.rang.includes('blade')).length <= 2);
	assert.equal(film.at(-1).light, 0);
});

test('#761 Ответный удар, picture: the blade is lighter when the streak has arrived, a turn takes it at once', () => {
	const film = plateFilm([1], t => (t < .95 || t >= 2 ? 0 : 1), 3), at = t => film.find(f => f.t >= t);
	assert.equal(at(1 + FLY - .04).shown, 0);
	assert.equal(at(1 + FLY + .05).shown, 1);
	assert.equal(at(2.02).shown, 0);
	assert.equal(film.filter(f => f.rang.includes('plate')).length, 1);
	assert.ok(at(1.3).light === 1 && at(1.8).light === 0);
});
