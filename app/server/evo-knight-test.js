import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Room } from './game.js';
import { tickArsenal } from './arsenal-combat.js';
import { row, step, aim, fire } from './evo-knight.js';
import { gearOf } from '../public/shared/arsenal.js';
import { TICK_HZ } from '../public/shared/content.js';

const dt = 1 / TICK_HZ;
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
	const { h, room, foe, wait, move } = arena(['outpost']);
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

test('#685 knight: left step covers retreat, opposite step misses, no implicit evolution', () => {
	for (const [cards, direction, hits] of [[[], -1, false], [['rebound'], -1, false], [['outpost'], 1, false], [['outpost'], -1, true]]) {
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

test('#685 knight: only the return intercepts a late pursuer and no secondary hit repeats it', () => {
	for (const upgrade of [false, true]) {
		const { h, foe, wait, move } = arena(['blast', 'shutter', 'special', 'outpost', ...(upgrade ? ['rebound'] : [])]);
		wait(16); move(6); wait(20);
		const e = foe(90);
		wait(47);
		assert.equal(e.hp, e.maxHp);
		wait(15);
		assert.equal(e.hp < e.maxHp, upgrade);
		const hp = e.hp;
		wait(100);
		assert.equal(e.hp, hp);
		assert.equal(h.arsenalStats.rebound ?? 0, Number(upgrade));
		assert.equal(h.arsenalStats.main, undefined);
		assert.equal(h.arsenalStats.blast, undefined);
	}
});

test('#685 knight: the boss takes one hit per phase without displacement, powder ends', () => {
	const { h, foe, wait, move, room } = arena(['outpost', 'rebound', 'blast']);
	const e = foe(194); e.boss = true;
	wait(15); move(6); wait(10);
	const first = e.hp;
	assert.ok(first < e.maxHp && h.arsenalStats.blast === 1);
	wait(52);
	assert.equal(e.hp, first);
	wait(22);
	assert.ok(e.hp < first);
	assert.equal(h.arsenalStats.blast, 1);
	assert.equal(e.x, 194);
	assert.ok(!(e.stunT > room.time - 3));
	assert.equal(h.arsenalStats.bash, 1);
	assert.ok(e.maxHp - e.hp < 5 * h.arsenalPower);
});

test('#685 knight: crowd, friend behind a body, replacement and cancellation', () => {
	const { h, room, foe, wait, move, events } = arena(['outpost', 'rebound'], true);
	const ally = room.heroes.get(2);
	ally.x = 135; ally.y = 0;
	const blocked = foe(90), bodies = Array.from({ length: 60 }, (_, i) => foe(165, i - 30));
	wait(16); move(6); wait(12);
	assert.ok(bodies.every(e => e.hp < e.maxHp));
	assert.equal(blocked.x, 90);
	assert.equal(ally.hp, ally.maxHp);
	assert.equal(ally.arsenalStats?.bash, undefined);
	assert.ok(events(2).length <= 5);
	wait(5); move(0, 6);
	assert.equal(h.arsenalStats.bash, 2);
	wait(55);
	assert.equal(h.arsenalStats.rebound, undefined);
	assert.equal(row(h, room)[4], 157);
	move(1000);
	assert.equal(row(h, room), null);
	wait(35);
	assert.equal(h.arsenalStats.rebound, undefined);
});

test('#685 knight: old attacks expire on down, disconnect or finale transition', () => {
	for (const key of ['down', 'offline', 'finale']) {
		const { h, room, foe, wait, move, cast } = arena(['outpost', 'rebound', 'teeth']);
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
		assert.equal(h.arsenalStats.rebound, undefined);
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
	const { h, foe, cast, move, wait, events } = arena(['flag', 'outpost', 'rebound']);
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
