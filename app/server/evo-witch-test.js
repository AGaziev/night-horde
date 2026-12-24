import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Room } from './game.js';
import { HERO_VERBS, PLAYER_RADIUS, TICK_HZ } from '../public/shared/content.js';
import { gearOf } from '../public/shared/arsenal.js';
import { doublePos } from './hero-verbs.js';
import { arsenalRow } from './arsenal-combat.js';
import { held } from './evo-puppet.js';
import { evolutionCards } from '../public/shared/evolutions.js';
import { HAT } from './evo-witch-hat.js';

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

// ---------------------------------------------------------------- #687
// The room as the browser sees it: a position packet every other tick with the allowed speed.
function walker(cards, ally = false) {
	const c = setup(cards, ally), { room, h } = c, step = 1 / TICK_HZ;
	h.arsenalState = undefined;
	h.hp = h.maxHp = 1e6;
	const row = () => arsenalRow(h, room)?.[9] ?? [];
	let wait = 0, n = 0;
	function go(seconds, dir, until = () => false) {
		for (let i = 0; i < seconds * TICK_HZ; i++) {
			if (until()) return true;
			const d = typeof dir === 'function' ? dir() : dir, l = d ? Math.hypot(d[0], d[1]) : 0;
			wait += step;
			if (n++ % 2 && h.st === 0) {
				const v = h.speed * h.mods.speedMul * (h.mount ? h.mount.speed : 1) * wait;
				room.onPos(1, { x: h.x + (l > .5 ? d[0] / l * v : 0), y: h.y + (l > .5 ? d[1] / l * v : 0), fx: l ? d[0] : 1, fy: l ? d[1] : 0, epoch: h.moveEpoch ?? 0 });
				wait = 0;
			}
			room.tick(step);
		}
		return until();
	}
	const to = p => [p[0] - h.x, p[1] - h.y];
	const mount = () => {
		go(1, null, () => row()[0]?.[0] === 1);
		return go(4, () => to(row()[0].slice(1)), () => row()[0]?.[0] === 2);
	};
	const weak = (x, y, type = 'ghoul') => { const e = c.mob(x, y, type); e.hp = e.maxHp = 1e4; return e; };
	return { ...c, row, go, to, mount, weak };
}

test('#687 The broom carries over the heads, tumbles them and drops off when the walk stops', () => {
	const { h, go, mount, row, weak, events } = walker(['witchBroom']);
	assert(mount());
	assert.equal(h.arsenalStats.witchBroom, 1);
	const from = { x: h.x, y: h.y }, hp = h.hp;
	const crowd = [80, 120, 160, 200].map((d, i) => weak(h.x + d, h.y + (i % 2 ? 14 : -14)));
	go(1.1, [1, 0]);
	assert(h.x - from.x > 230, `flown ${h.x - from.x}`);
	assert.equal(h.hp, hp, 'bites do not reach the rider');
	assert(h.arsenalStats.broomComb >= 3);
	assert(crowd.some(e => held(h).includes(e)) || crowd.some(e => e.hp < e.maxHp));
	assert(go(.5, null, () => row()[0]?.[0] !== 2), 'letting go lands her');
	assert.equal(h.arsenalStats.broomLand, 1);
	assert(!h.arsenalStats.witchThief);
	go(2, null);
	assert(crowd.every(e => e.hp < e.maxHp), 'every straw blow is paid');
	assert(events.some(e => e[0] === 'forgefx' && e[2] === 11));
});

test('#687 A late packet is not a stop: the flight goes on', () => {
	const { h, room, go, mount, row } = walker(['witchBroom']);
	assert(mount());
	go(.4, [1, 0]);
	assert.equal(row()[0]?.[0], 2);
	for (let i = 0; i < Math.round(.3 * TICK_HZ); i++) room.tick(1 / TICK_HZ);
	assert.equal(row()[0]?.[0], 2, 'silence of the line keeps her in the air');
	go(.3, [1, 0]);
	assert.equal(row()[0]?.[0], 2);
	assert(h.mount);
});

test('#687 A runner who goes straight never mounts by accident', () => {
	const { h, go } = walker(['witchBroom', 'witchThief']);
	go(12, [1, .3]);
	assert.equal(h.arsenalStats?.witchBroom ?? 0, 0);
});

test('#687 The broom runs ahead of a runner and leaves the crowd she has escaped from', () => {
	for (const dir of [[1, 0], [0, -1], [-.6, .8]]) {
		const { h, go, row } = walker(['witchBroom']);
		let ahead = 0, all = 0;
		go(12, () => {
			const q = row()[0];
			if (q?.[0] === 1) { all++; ahead += (q[1] - h.x) * dir[0] + (q[2] - h.y) * dir[1] > 10; }
			return dir;
		});
		assert(ahead / all > .6, `${dir}: ${ahead / all}`);
		assert.equal(h.arsenalStats?.witchBroom ?? 0, 0);
	}
	const { h, room, go, row, weak, dash } = walker(['witchBroom', 'witchThief']);
	const pack = Array.from({ length: 24 }, (_, i) => weak(-90 - i % 6 * 24, (i % 8 - 4) * 34));
	go(.3, [1, 0]);
	dash();
	go(1.1, [1, 0]);
	const [, x, y] = row()[0];
	assert(x > h.x - 40, 'on the free side');
	assert(pack.filter(e => Math.hypot(e.x - x, e.y - y) < 80).length < 3);
	assert(room.enemies.length);
});

test('#687 In a ring the broom drops within a step, inside the ring', () => {
	const { h, go, row, weak } = walker(['witchBroom']);
	for (let i = 0; i < 14; i++) weak(Math.cos(i * .449) * 150, Math.sin(i * .449) * 150);
	go(.1, null);
	const [, x, y] = row()[0];
	assert(Math.hypot(x - h.x, y - h.y) < 100);
	assert(go(1.2, () => [x - h.x, y - h.y], () => row()[0]?.[0] === 2), 'and she is up at once');
});

test('#687 A body with legs is preferred as a thief, a lonely wisp gets its own picture, the crash stays on the screen', () => {
	for (const legs of [true, false]) {
		const { h, room, go, mount, weak, row } = walker(['witchBroom', 'witchThief']);
		assert(mount());
		go(1.4, [0, 1]);
		assert(go(.6, null, () => row()[0]?.[0] === 3));
		weak(h.x + 60, h.y, 'wisp').speed = 0;
		weak(h.x - 60, h.y, 'bat').speed = 0;
		const far = legs && weak(h.x + 290, h.y);
		if (far) far.speed = 0;
		assert(go(1.6, null, () => row()[0]?.[0] === 4), 'taken');
		const q = row()[0];
		if (legs) assert.deepEqual([q[4], q.length], [far.id, 5]);
		else assert.equal(q[5], room.enemies.find(e => e.id === q[4]).def.name === 'Тень' ? 1 : 2);
		let last = null;
		go(3, [0, 1], () => { if (row()[0]?.[0] === 4) last = row()[0]; return last && !row()[0]; });
		assert(Math.abs(last[2] - h.y) < 300, `crashed at ${last[2] - h.y}`);
	}
});

test('#687 The thief takes the broom back along the flown road and bowls the crowd over', () => {
	const { h, room, go, mount, weak, row } = walker(['witchBroom', 'witchThief']);
	assert(mount());
	const y = h.y;
	go(1, [1, 0]);
	go(.4, null, () => row()[0]?.[0] === 3);
	const thief = weak(h.x + 70, h.y), pack = [120, 160, 200].map(d => weak(h.x - d, y + 10));
	assert(go(1.5, null, () => row()[0]?.[0] === 4));
	assert.equal(row()[0][4], thief.id);
	const x = row()[0][1];
	go(.45, null);
	assert(row()[0]?.[1] < x - 60, 'he goes back');
	go(3, null);
	assert.equal(h.arsenalStats.witchThief, 1);
	assert(h.arsenalStats.broomBowl >= 2);
	assert(pack.filter(e => e.hp < e.maxHp).length >= 2);
	assert(!thief.hold && !held(h).length && room.enemies.includes(thief));
});

test('#687 The hat: his own pack chases the victim away from the witch and piles up', () => {
	const { h, room, go, row, weak } = walker(['witchHat']);
	const foe = weak(70, 40), pack = Array.from({ length: 8 }, (_, i) => weak(200 + i % 3 * 22, 60 + i * 14));
	assert(go(2, [1, .1], () => row()[1]?.[0] === 2), 'a close pass is enough');
	assert.equal(h.arsenalStats.witchHat, 1);
	go(.7, [-1, 0]);
	assert(row()[1].length > 9, 'the pack follows');
	assert(go(3, [-1, 0], () => row()[1]?.[0] === 3), 'then the brawl');
	assert(held(h).length <= HAT.most + 1);
	go(3, [-1, 0], () => row()[1]?.[0] === 0);
	go(1, [-1, 0]); // blows are paid when the bodies get up
	assert(foe.hp < foe.maxHp);
	assert(pack.filter(e => e.hp < e.maxHp).length >= 4);
	assert(room.enemies.every(e => !e.hold));
	assert.equal(h.arsenalStats.witchToad, undefined);
});

test('#687 A passer-by at a distance keeps the hat on, a boss only gets bitten', () => {
	const far = walker(['witchHat']);
	far.weak(100, 150);
	far.go(.5, [1, 0]);
	assert.equal(far.row()[1][0], 0);
	assert(Number.isInteger(far.row()[1][1]), 'the client needs the time to draw the hat on the head');
	const { h, room, go, row } = walker(['witchHat', 'witchToad']);
	const boss = room.spawnEnemy('ram', [h], 5, [130, 0]);
	boss.hp = boss.maxHp = 1e6;
	assert(go(1, [1, .2], () => row()[1]?.[0] === 5));
	assert(!boss.hold);
	go(3, [0, 1]);
	assert(h.arsenalStats.hatBite >= 2);
	assert(boss.hp < boss.maxHp && !boss.hold);
});

test('#687 The toad eats the pursuit and gives every crystal back at once', () => {
	const { h, room, go, row, weak } = walker(['witchHat', 'witchToad']);
	weak(70, 30);
	const prey = Array.from({ length: 9 }, (_, i) => weak(120 + i % 3 * 26, 50 + i * 12));
	assert(go(2, [1, .1], () => row()[1]?.[0] === 2));
	assert(go(5, [-1, 0], () => row()[2]), 'the toad is out');
	const gems = room.gems.length;
	assert(go(6, null, () => row()[2]?.[3] >= 3));
	assert.equal(room.gems.length, gems, 'nothing falls out before the burp');
	go(7, null, () => !row()[2]);
	assert(prey.filter(e => e.dead).length >= 3);
	assert(h.kills >= 3);
	assert.equal(h.arsenalStats.witchToad >= 1, true);
});

test('#687 Fall, disconnect and a jump of the hero let everybody go', () => {
	for (const why of ['down', 'offline', 'jump']) {
		const { h, room, go, row, weak } = walker(['witchBroom', 'witchThief', 'witchHat', 'witchToad'], true);
		weak(70, 30);
		for (let i = 0; i < 8; i++) weak(160 + i * 9, 30 + i * 11);
		assert(go(2, [1, .1], () => row()[1]?.[0] === 2), why);
		go(.5, [-1, 0]);
		assert(held(h).length > 1);
		if (why === 'down') h.st = 1;
		if (why === 'offline') h.offline = true;
		if (why === 'jump') { h.x += 400; }
		room.tick(1 / TICK_HZ);
		room.tick(1 / TICK_HZ);
		room.tick(1 / TICK_HZ);
		if (why !== 'jump') assert(!arsenalRow(h, room)?.[9]);
		assert.equal(room.enemies.filter(e => e.hold?.data?.hat || e.hold?.key === 'chase').length, 0, why);
		if (why === 'down') { h.st = 0; h.hp = h.maxHp; go(3, [1, 0]); assert(row().length); }
	}
});

test('#687 A partner is never led into the crowd: the victim and the broom keep clear of him', () => {
	const { h, other, room, go, row, weak } = walker(['witchBroom', 'witchThief', 'witchHat'], true);
	other.x = 330; other.y = 0; other.hp = other.maxHp = 1e6;
	weak(80, 20);
	for (let i = 0; i < 8; i++) weak(150 + i * 9, 40 + i * 12);
	assert(go(2, [1, .1], () => row()[1]?.[0] === 2));
	const foe = room.enemies.find(e => e.id === row()[1][1]);
	let near = Infinity;
	go(2.5, () => { if (foe.hold) near = Math.min(near, Math.hypot(foe.x - other.x, foe.y - other.y)); return [-1, 0]; });
	assert(near > 90, `passed at ${near}`);
	assert.equal(h.arsenalStats.witchHat, 1);
});

test('#687 Every set of up to four special cards survives a dense fight with dashes', () => {
	const own = Object.keys(evolutionCards).filter(id => evolutionCards[id][7] === 'witch');
	assert.equal(own.length, 6);
	const sets = [];
	for (let m = 1; m < 1 << own.length; m++) {
		const ids = own.filter((_, i) => m >> i & 1);
		if (ids.length <= 4 && ids.every(id => { const need = evolutionCards[id][6]?.[0]; return !need || ids.includes(need); })) sets.push(ids);
	}
	assert(sets.length > 15);
	for (const ids of sets) {
		const { h, room, go, row } = walker([...ids, 'blast', 'edge'], true);
		let request = 10;
		for (let s = 0; s < 20; s++) {
			for (let i = 0; i < 9; i++) {
				const a = i * 2.4 + s, e = room.spawnEnemy(['ghoul', 'skel', 'bat', 'brute'][i % 4], [h], 2, [h.x + Math.cos(a) * 170, h.y + Math.sin(a) * 170]);
				if (e && i % 4 === 3) e.hp = e.maxHp = 200;
			}
			if (s === 8) room.spawnEnemy('ram', [h], 2, [h.x + 240, h.y]);
			if (s % 4 === 1) room.handle(1, { t: 'dash', x: Math.cos(s), y: Math.sin(s), run: room.runLog.id, request: request++, expiresAt: Date.now() + 1400 });
			go(1, [Math.cos(s * .8), Math.sin(s * .8)]);
			for (const cell of row().flat()) assert(cell === undefined || Number.isInteger(cell), `${ids} ${JSON.stringify(row())}`);
			assert(held(h).length <= 40);
			assert(Number.isFinite(h.x + h.y) && room.enemies.every(e => Number.isFinite(e.x + e.y + e.hp)), ids.join());
		}
	}
});
