// #730. «Шпора»: a dash ends in a gallop, and the ordinary crowd ahead parts.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Room } from './game.js';
import { GALLOP, gearOf, specs, cardInfo } from '../public/shared/arsenal.js';
import { cardBrief } from '../public/shared/card-brief.js';
import { DASH, HEROES, TICK_HZ } from '../public/shared/content.js';
import { harmless, mount, mounted, mountRow } from './evo-puppet.js';
import { SnapshotDecoder } from '../public/js/snapshot-codec.js';
import { arsenalRow } from './arsenal-combat.js';
import { registerHooks } from 'node:module';
import { evolutionPairs } from '../public/shared/evolutions.js';
import { MIRE_SLOW, mapSpeedAt } from '../public/shared/maps.js';

registerHooks({ resolve: (id, context, next) => next(id.startsWith('/shared/') ? new URL('../public' + id, import.meta.url).href : id, context) });
const { collectSkins, drawWeapons } = await import('../public/js/evo-weapons.js');
const { Game, displayHealth } = await import('../public/js/game.js');
const { Sound } = await import('../public/js/audio.js');

const dt = 1 / TICK_HZ;
function fight(items = ['dash'], hero = 'knight', ally = false, send = () => {}) {
	const room = new Room('GALLOP', send, { smithy: true, forgeItems: true, forgeLevels: true });
	room.addPlayer(1, 'A', hero);
	if (ally) room.addPlayer(2, 'B', 'witch');
	assert(room.start());
	room.spawn = () => {};
	room.events.next = room.nextEliteT = room.nextInvasionT = Infinity;
	room.peaks = [];
	room.bossAt = [];
	room.enemies.length = 0;
	const h = room.heroes.get(1), seen = [], falls = new Map();
	h.maxHp = h.hp = 500;
	h.arsenal = gearOf(items);
	for (const o of room.heroes.values()) o.weapons.clear(); // only the gallop touches the crowd here
	let request = 0;
	let ticks = 0;
	const tick = (vx = 0, vy = 0, speed = 1) => {
		assert(++ticks < 400, 'the scene never ends');
		if (vx || vy) {
			const step = h.speed * h.mods.speedMul * speed * dt;
			room.handle(1, { t: 'pos', epoch: h.moveEpoch ?? 0, x: h.x + vx * step, y: h.y + vy * step, fx: vx, fy: vy });
		}
		room.tick(dt);
		const down = arsenalRow(h, room)[12] || [];
		for (let i = 0; i < down.length; i += 4) falls.set(down[i] + ':' + down[i + 1], down[i]); // one entry a throw
		seen.push(...room.fx.filter(q => q[0] === 'forgefx' && !seen.includes(q))); // a list lives for two ticks
	};
	const foe = (x, y, type = 'ghoul') => {
		const e = room.spawnEnemy(type, [h], 1000, [h.x + x, h.y + y]);
		e.speed = 0;
		room.rebuildGrid();
		return e;
	};
	const dash = (x = 1, y = 0) => room.handle(1, { t: 'dash', x, y, run: room.runLog.id, request: ++request, expiresAt: Date.now() + 1400 });
	const land = () => { dash(); for (let i = 0; i < 30 && (h.dash || !h.mount); i++) tick(); };
	tick();
	const pushed = () => [...falls.values()];
	return { room, h, tick, foe, dash, land, seen, pushed };
}

test('#730 the gallop starts after the dash, lasts by the rank, the old shorter recharge stays', () => {
	for (const [rank, seconds] of [[1, 1.5], [3, 2], [5, 2.5]]) {
		const { room, h, dash, tick } = fight(Array(rank).fill('dash'));
		assert.equal(specs('knight', h.arsenal).gallop, seconds);
		dash();
		assert.equal(mounted(h, room.time), null, 'not during the dash');
		while (h.dash) tick();
		while (!h.mount) tick();
		const from = room.time;
		assert.equal(h.mount.speed, 1.5);
		assert.deepEqual(mountRow(h, room.time).slice(2), [0, 480, 1, Math.round(from * 100)]);
		assert.deepEqual(arsenalRow(h, room)[10], mountRow(h, room.time));
		while (mounted(h, room.time)) tick();
		assert(Math.abs(room.time - from - seconds) < .07, rank + ': ' + (room.time - from));
		assert.equal(room.dashCooldown(h), DASH.cooldown - .24 * rank);
	}
	const { h, land, room } = fight([]);
	land();
	assert.equal(mounted(h, room.time), null, 'no card, no gallop');
});

test('#730 a galloping hero covers half as much ground again, the server accepts it only while it lasts', () => {
	const far = items => {
		const { h, land, tick } = fight(items), at = (land(), h.x);
		for (let i = 0; i < TICK_HZ; i++) tick(1, 0, items.length ? 1.5 : 1);
		return h.x - at;
	};
	assert(Math.abs(far(['dash']) / far([]) - 1.5) < .06);
});

test('#730 the horse throws the crowd ahead aside once, without damage; bosses, elites, guards and led bodies stay', () => {
	const { room, h, foe, land, tick, pushed } = fight(Array(3).fill('dash'));
	land();
	h.arsenalState.gallop.next = Infinity; // only the horse
	const left = foe(40, -20), right = foe(40, 20), brute = foe(70, 24, 'brute'), behind = foe(-60, 0), wide = foe(40, 150);
	const firm = ['boss', 'elite', 'outpost', 'caravan', 'hold'].map((key, i) => {
		const e = foe(60, i * 6 - 12);
		if (key === 'hold') e.hold = { h, until: Infinity, calm: true, state: h.arsenalState, fin: false }; else e[key] = key === 'boss' || key === 'elite' ? true : 'x';
		return e;
	});
	const was = new Map([left, right, brute, behind, wide, ...firm].map(e => [e, { x: e.x, y: e.y, hp: e.hp }]));
	const shift = e => Math.hypot(e.x - was.get(e).x, e.y - was.get(e).y);
	for (const e of firm) e.r = 0; // no crowding from the test bodies themselves
	const hp = h.hp;
	for (let i = 0; i < 9; i++) tick(1, 0, 0);
	assert(left.y < was.get(left).y - 40 && right.y > was.get(right).y + 40, 'the lane is open');
	assert(brute.y > was.get(brute).y + 15 && shift(brute) < shift(right) * .7, 'a brute gives way by half');
	assert(shift(behind) < 6 && shift(wide) < 6);
	for (const e of firm) assert(shift(e) < 12, 'stays');
	for (const e of was.keys()) assert.equal(e.hp, was.get(e).hp);
	assert.deepEqual(pushed().sort((a, b) => a - b), [left, right, brute].map(e => e.id).sort((a, b) => a - b));
	assert.equal(h.hp, hp);
	assert(harmless(left, room.time) && !left.hold, 'the thrown one bites nobody');
	assert.equal(h.evoHeld?.size ?? 0, 0, 'and takes no place of a move');
	for (let i = 0; i < 22; i++) tick();
	assert(!harmless(left, room.time), 'but only for a moment');
	left.x = h.x + 40; left.y = h.y;
	for (let i = 0; i < 4; i++) tick(1, 0, 0);
	assert(h.mount.gallop, 'the same ride');
	assert.equal(pushed().length, 3, 'once a ride');
	assert.equal(h.arsenalStats.gallop, 1);
});

test('#730 the sword is on the side of the thicker crowd and strikes everyone there once', () => {
	for (const dir of [1, -1]) {
		const { h, foe, land, tick, seen } = fight(Array(5).fill('dash'));
		const side = Array.from({ length: 6 }, (_, i) => foe(230 + i * 12, dir * 60)), other = [foe(240, -dir * 60), foe(260, -dir * 60)];
		for (const e of [...side, ...other]) e.hp = e.maxHp = 1e5;
		land();
		assert.equal(Math.sign(h.mount.gallop), dir, 'the first look');
		const cuts = () => seen.filter(q => q[2] === 63).length;
		for (let i = 0; i < 12 && !cuts(); i++) tick(1, 0);
		assert(seen.some(q => q[2] === 62 && q[3] === dir) && cuts());
		assert(side.filter(e => e.hp < 1e5).length >= 3, 'the thicker side first');
		assert(other.every(e => e.hp === 1e5), 'the other side is safe');
		for (const e of side) { e.x = h.x; e.y = h.y + dir * 60; }
		// The rest of that side, then the few on the other one, and back if someone is left.
		for (let i = 0; i < 40; i++) { tick(); for (const e of side) if (e.hp === 1e5) { e.x = h.x; e.y = h.y + dir * 60; } }
		const hp = side.map(e => e.hp);
		assert(hp.every(v => v < 1e5), 'all of them');
		for (const e of side) { e.x = h.x; e.y = h.y + dir * 60; }
		for (let i = 0; i < 14; i++) tick();
		assert.deepEqual(side.map(e => e.hp), hp, 'one blow a ride');
		assert(h.mount.gallop && side.every(e => !e.hold));
	}
});

test('#730 the sword changes hands with a delay and never trembles between equal crowds', () => {
	const { h, foe, land, tick } = fight(Array(5).fill('dash'));
	land();
	h.arsenalState.gallop.next = Infinity;
	const put = (n, y) => Array.from({ length: n }, (_, i) => foe(i * 3, y));
	const up = put(5, -130); put(5, 130);
	const hands = [];
	const watch = n => { for (let i = 0; i < n; i++) { tick(); hands.push(h.mount.gallop); } };
	watch(20);
	assert.equal(new Set(hands).size, 1, 'equal crowds');
	const was = hands.at(-1);
	put(9, -was * 130);
	hands.length = 0;
	watch(6);
	assert.equal(hands.at(-1), -was, 'over to the thicker one');
	put(30, was * 130);
	hands.length = 0;
	watch(30);
	assert(hands.findIndex(v => v === was) >= 4, 'not at once');
	assert.equal(hands.at(-1), was);
	assert.equal(hands.filter((v, i) => i && v !== hands[i - 1]).length, 1, 'one change');
	assert(up.length);
});

test('#730 the sword counts only those it may cut: guards never keep it from the crowd', () => {
	for (const kind of ['outpost', 'caravan', 'immune']) {
		const { room, h, land, tick, foe, seen } = fight(Array(5).fill('dash'), 'knight', true);
		const crowd = [foe(201, 90), foe(244, 80)];
		const guards = Array.from({ length: 6 }, (_, i) => {
			const e = foe(196 + i * 12, -80 - (i % 2) * 18);
			if (kind === 'immune') e.immuneT = Infinity;
			else e[kind] = { x: h.x + 185, y: h.y - 90 };
			e.guardReadyAt = room.time;
			return e;
		});
		const hp = guards.map(e => e.hp), was = crowd.map(e => e.hp);
		land();
		assert.equal(h.mount.gallop, 1, kind + ': the first look');
		while (mounted(h, room.time)) tick();
		assert(seen.some(q => q[2] === 62 && q[3] === 1), kind + ': a swing');
		assert(crowd.every((e, i) => e.hp < was[i]), kind + ': the crowd is cut');
		assert.deepEqual(guards.map(e => e.hp), hp, kind + ': the guards are safe');
	}
});

test('#730 a boss between two blows, or a far crowd, does not keep the sword from those in reach', () => {
	{
		const { room, h, foe, land, tick } = fight(Array(5).fill('dash'));
		land();
		const boss = foe(40, -60);
		boss.boss = true; boss.hp = boss.maxHp = 1e6;
		for (let i = 0; i < 30 && boss.hp === 1e6; i++) { tick(); boss.x = h.x + 40; boss.y = h.y - 60; }
		assert(boss.hp < 1e6 && h.mount.gallop === -1, 'the boss is struck first');
		const at = room.time, other = foe(20, 80);
		other.hp = other.maxHp = 1e5;
		const hands = [h.mount.gallop];
		for (let i = 0; i < 24; i++) {
			tick();
			boss.x = h.x + 40; boss.y = h.y - 60;
			if (other.hp === 1e5) { other.x = h.x + 20; other.y = h.y + 80; }
			if (h.mount.gallop !== hands.at(-1)) hands.push(h.mount.gallop);
			if (other.hp < 1e5) break;
		}
		assert(other.hp < 1e5 && room.time - at < .8, 'the one on the other side is struck while the boss waits');
		assert.deepEqual(hands, [-1, 1]);
	}
	{
		const { h, foe, land, tick } = fight(Array(5).fill('dash'));
		for (let i = 0; i < 8; i++) foe(180 + i * 4, -165);
		const close = foe(200, 70);
		close.hp = close.maxHp = 1e5;
		land();
		assert.equal(h.mount.gallop, 1, 'whoever is in reach goes first');
		for (let i = 0; i < 12; i++) tick();
		assert(close.hp < 1e5);
	}
});

test('#730 a boss takes half a blow and not from every swing', () => {
	const { room, h, foe, land, tick } = fight(Array(5).fill('dash'));
	land();
	const e = foe(50, 50), at = [];
	e.boss = true; e.hp = e.maxHp = 1e6;
	for (let i = 0, hp = e.hp; i < 60; i++) { tick(); e.x = h.x + 50; e.y = h.y + 50; if (e.hp < hp) at.push([room.time, hp - e.hp]); hp = e.hp; }
	assert(at.length >= 2 && at.length <= 3, 'blows: ' + at.length);
	assert(at[1][0] - at[0][0] >= .79);
	assert(at[0][1] <= h.arsenalPower * GALLOP.blow(5) * .5 * 1.01);
});

test('#730 a ride through a dense crowd leaves every place to the moves of the hero', async () => {
	const { splash } = await import('./evo-alchemist-tiny.js');
	const scene = items => {
		const { room, h, foe, dash, tick, pushed } = fight(['alchemistTiny', ...items], 'alchemist');
		h.hp = h.maxHp = 1e5;
		dash();
		for (let i = 0; i < 8; i++) tick();
		for (let i = 0; i < 48; i++) foe(54 + (i % 6 - 3) * 3, (Math.floor(i / 6) - 3.5) * 3);
		const apart = [[-25, -93], [-24, -98], [-31, -97], [-31, -88]].map(([x, y]) => foe(x, y)); // out of his way
		for (const e of room.enemies) e.hp = e.maxHp = 1e5;
		const go = n => { for (let i = 0; i < n; i++) tick(1, 0, items.length ? 1.5 : 1); };
		// The flask of the hero breaks beside the lane while the crowd is flying.
		go(4);
		splash({ room, h, s: h.arsenalState, area: 1 }, h.arsenalState.evo.tiny, apart[0]);
		go(10); // it lands in a quarter of a second
		const ids = pushed();
		return { tiny: apart.filter(e => e.hold?.key === 'tiny').length, held: [...h.evoHeld ?? []].filter(e => e.hold).every(e => e.hold.key === 'tiny'), ids };
	};
	const plain = scene([]), ride = scene(['dash']);
	assert.equal(plain.tiny, 4, 'the flask alone');
	assert.equal(ride.tiny, 4, 'the flask works beside the ride');
	assert(ride.held, 'only the flask holds anyone');
	assert(ride.ids.length >= 40 && new Set(ride.ids).size === ride.ids.length, 'the crowd parts, everyone once: ' + ride.ids.length);
});

test('#730 the gallop waits for his own ride and then goes on in full', () => {
	const { room, h, dash, tick } = fight();
	dash();
	mount(room, h, 1, { speed: 2, glide: true });
	const from = room.time;
	while (!h.mount.gallop) tick();
	assert(room.time - from > .95, 'not before the ride is over');
	assert(h.mount.until - room.time > 1.4);
	mount(room, h, .5, { speed: 2.2, glide: true }); // a move takes him in the middle
	while (h.mount.glide) tick();
	assert(h.mount.gallop && h.mount.until - room.time > 1.2);
});

test('#730 a second dash gives a whole new gallop, a fall ends it', () => {
	const { room, h, land, tick } = fight();
	land();
	for (let i = 0; i < 30; i++) tick(1, 0);
	h.dashReadyAt = 0;
	h.arsenalState.gallop.struck.add(77);
	room.time += DASH.cooldown;
	land();
	assert(h.mount.until - room.time > 1.35 && !h.arsenalState.gallop.struck.has(77));
	h.st = 1;
	assert.equal(mounted(h, room.time), null);
	tick();
	assert.equal(h.arsenalState, null);
	h.st = 0; // lifted at once: the saddle is gone too
	assert.equal(mounted(h, room.time), null);
});

test('#730 a dash into the wall of the final ring ends in the saddle, the horse stays inside and the sword works', () => {
	const { room, h, foe, dash, tick } = fight();
	room.startFinale([h]);
	const f = room.fin, out = () => Math.hypot(h.x - f.cx, h.y - f.cy);
	room.enemies.length = 0;
	h.x = f.cx + f.r - 60; h.y = f.cy;
	tick();
	dash(1, 0);
	for (let i = 0; i < 30 && !h.mount; i++) tick();
	assert(h.mount?.gallop, 'the horse is here');
	const e = foe(-30, 40);
	e.hp = e.maxHp = 1e5;
	for (let i = 0; i < 30; i++) { tick(1, 0, 1.5); assert(out() <= f.r, 'inside'); }
	assert(e.hp < 1e5, 'the sword works at the wall');
});

test('#730 a turn on the spot takes the sword to the crowd again', () => {
	const { h, foe, land, tick } = fight(Array(5).fill('dash'));
	land();
	h.arsenalState.gallop.next = Infinity;
	for (let i = 0; i < 6; i++) foe(i * 8 - 20, -130);
	for (let i = 0; i < 14; i++) tick();
	assert.equal(h.mount.gallop, -1, 'facing right, the crowd above is on the left hand');
	h.fx = -1; h.fy = 0;
	for (let i = 0; i < 14; i++) tick();
	assert.equal(h.mount.gallop, 1, 'facing left, the same crowd is on the right hand');
});

test('#730 whoever looks thrown bites nobody, on the screen of a mate, without the event and after a reconnect', () => {
	const sent = [];
	const { room, h, foe, land, tick } = fight(['dash'], 'knight', true, (pid, msg, json) => { if (pid === 2 && msg.t === 's') sent.push(json ? JSON.parse(json) : msg); });
	const ally = room.heroes.get(2);
	ally.x = h.x + 400; ally.y = h.y + 300;
	land();
	h.arsenalState.gallop.next = Infinity;
	const e = foe(47, 10);
	for (let i = 0; i < 8 && !e.toss; i++) tick(1, 0);
	assert(e.toss, 'thrown');
	const { until } = e.toss, live = new SnapshotDecoder();
	room.resync(2);
	// The mate stands right on him all the time: the bite must come in the first moment he looks up.
	let hp = ally.hp, bitten = 0, seen = 0, back = null;
	const poses = [];
	const look = (snap, tm = snap.tm) => {
		const renderer = { skins: new Map(), heroSkins: new Map(), sprites: { ready: true, get: () => null }, tmp: {} };
		const game = { forgeLevels: true, me: 2, local: ally, view: { a: null, b: snap, t: 0, tm }, forgeFx: new Map(), playerPos: () => ({ x: 0, y: 0 }), meta: id => ({ hero: room.heroes.get(id).hero }) };
		collectSkins(renderer, game, 1);
		return { calm: !!renderer.skins.get(e.id)?.calm, up: Math.abs(renderer.skins.get(e.id)?.rot ?? 0), rider: renderer.heroSkins.has(1), side: renderer.gallops?.get(1)?.side };
	};
	while (!bitten && room.time < until + 1) {
		ally.x = e.x; ally.y = e.y; ally.iframes = 0;
		sent.length = 0;
		tick();
		if (ally.hp < hp) bitten = room.time;
		for (const wire of sent) {
			const snap = live.decode(wire);
			if (!snap) continue;
			delete snap.fx;
			const now = look(snap);
			assert.equal(now.calm, harmless(e, snap.tm), 'the screen and the server agree at ' + (snap.tm - until).toFixed(3));
			assert(now.rider && now.side === h.mount.gallop, 'the mate sees the horse');
			poses.push(now);
			seen++;
		}
		if (!back && until - room.time < .3) {
			// F5 in the middle: only the key, a new decoder and no events.
			sent.length = 0;
			room.resync(2);
			room.snapshot();
			const key = sent.at(-1);
			assert.equal(key.K, 1);
			back = new SnapshotDecoder().decode(key);
			delete back.fx;
			const now = look(back);
			assert(now.calm && harmless(e, room.time), 'still down after a reconnect');
			assert(now.rider && now.side === h.mount.gallop, 'the horse and the hand after a reconnect');
			assert(look(back, until - .02).up < .1, 'on his feet by the end');
			assert(!look(back, until + .001).calm, 'the pose is over even without a new snapshot');
			live.decode(key);
		}
	}
	assert(seen >= 5 && back && poses.some(q => q.up > 1), 'he was seen lying');
	assert(bitten >= until - 1e-9 && bitten < until + .1, 'and bites at once: ' + (bitten - until));
});

test('#730 on the screen of a mate the safe pose is over by the first frame with the damage', () => {
	const perf = globalThis.performance;
	try {
		for (const early of [false, true]) for (const fps of [30, 60, 144]) for (const cut of [false, true]) {
			const sent = [];
			const { room, h, foe, land, tick } = fight(['dash'], 'knight', true, (pid, msg, json) => { if (pid === 2 && msg.t === 's') sent.push(json ? JSON.parse(json) : structuredClone(msg)); });
			let clock = room.time;
			globalThis.performance = { now: () => clock * 1000 };
			const ally = room.heroes.get(2);
			ally.x = h.x + 400; ally.y = h.y + 300;
			const game = new Game({ send() {} });
			game.me = 2;
			game.begin(room.startMsg());
			const renderer = { skins: new Map(), heroSkins: new Map(), sprites: { ready: true, get: () => null }, tmp: {} };
			let decoder = new SnapshotDecoder(), e = null;
			const frames = [];
			// The usual frame: packets, the clock of the scene, the looks of the bodies, the health in the HUD.
			const show = () => {
				clock = room.time;
				for (const wire of sent.splice(0)) { const snap = decoder.decode(wire); if (snap) { snap.fx = []; game.onSnapshot(snap); } }
				for (let f = Math.ceil(fps / TICK_HZ), i = 0; i < f; i++) {
					clock = room.time + i * dt / f;
					game.updateView(clock);
					game.teleTm = game.teleClock();
					collectSkins(renderer, game, 1);
					const snap = game.latest(), row = snap?.pMap.get(2), skin = renderer.skins.get(e?.id);
					if (row) frames.push({ hp: displayHealth(game, snap, row), safe: !!skin?.calm, rot: Math.abs(skin?.rot ?? 0), at: clock });
				}
			};
			land();
			show();
			h.arsenalState.gallop.next = Infinity;
			e = foe(47, 10);
			for (let n = 0; n < 8 && !e.toss; n++) { tick(1, 0); show(); }
			assert(e.toss, 'thrown');
			const { from, until } = e.toss, hp = ally.hp, name = `fall ${early}, ${fps} fps, key ${cut}`;
			frames.length = 0;
			while (room.time < until + .3) {
				if (early && h.st === 0 && room.time > from + .3) room.hurtPlayer(h, h.hp + 1e4, 'ghoul');
				if (cut && decoder && room.time > from + .15 && !decoder.again) { // back by the key alone
					decoder = new SnapshotDecoder();
					decoder.again = true;
					sent.length = 0;
					room.resync(2);
				}
				ally.x = e.x; ally.y = e.y; ally.iframes = 0;
				tick();
				show();
			}
			const hurt = frames.findIndex(q => q.hp < hp);
			assert(hurt > 0, name + ': he bites');
			assert(frames.slice(0, hurt).some(q => q.safe && q.rot > .8), name + ': was lying');
			assert(frames.slice(hurt).every(q => !q.safe && !q.rot), name + ': safe after the damage at ' + (frames[hurt].at - until).toFixed(3));
			if (early) continue;
			assert(frames[hurt - 1].rot < .15, name + ': already on his feet, not cut in the middle: ' + frames[hurt - 1].rot);
			const turns = frames.slice(0, hurt + 1).map(q => q.rot);
			assert(turns.every((v, i) => !i || Math.abs(v - turns[i - 1]) < .75), name + ': no jump');
		}
	} finally { globalThis.performance = perf; }
});

test('#730 a thrown body is free for other moves; frost and a fall of the rider end the throw', () => {
	const { room, h, foe, land, tick } = fight();
	land();
	h.arsenalState.gallop.next = Infinity;
	const all = [foe(47, 10), foe(47, -10), foe(60, 14)];
	for (let i = 0; i < 6; i++) tick(1, 0);
	assert(all.every(e => harmless(e, room.time)));
	all[0].hold = { h, until: Infinity, calm: false, state: h.arsenalState, fin: false };
	all[1].frozenT = room.time + 1;
	assert(!harmless(all[0], room.time) && !harmless(all[1], room.time) && harmless(all[2], room.time));
	tick();
	assert.deepEqual(arsenalRow(h, room)[12]?.filter((_, i) => i % 4 === 0), [all[2].id]);
	h.st = 1;
	assert(!harmless(all[2], room.time) && !arsenalRow(h, room)[12]);
});

test('#730 every hero rides with the same sounds, no sound of his own takes them', () => {
	for (const hero of Object.keys(HEROES)) {
		const played = [], sound = Object.assign(Object.create(Sound.prototype), {
			at: name => (played.push(name), null), atPlayer: name => (played.push(name), null) });
		for (const kind of [60, 61, 62, 63]) sound.playFx(['forgefx', 1, kind, 10, 20], { meta: () => ({ hero }) });
		assert.deepEqual(played, ['gallop', 'shove', 'slash', 'shove'], hero);
	}
});

test('#730 the ice of an ally does not make the gallop longer', () => {
	const { room, h, land, tick } = fight();
	land();
	const from = room.time;
	while (mounted(h, room.time)?.gallop && room.time - from < 5) {
		if (h.mount.until - room.time <= .15) mount(room, h, .4, { speed: 1.35 }); // as evo-herald-ride does
		tick();
	}
	assert(room.time - from < 1.7, 'took ' + (room.time - from));
});

test('#730 the bell master can board his ice again in the middle of a gallop', async () => {
	const { carried } = await import('./evo-puppet.js');
	const { room, h, land } = fight(['dash'], 'herald');
	land();
	assert(mounted(h, room.time));
	assert.equal(carried(h, room.time), null);
});

test('#730 the card tells about the ride, not about percent of a recharge', () => {
	const first = cardInfo('knight', {}, 'dash'), next = cardInfo('knight', { dash: 1, spur: 1 }, 'dash', null, 3);
	assert.match(first.body, /После рывка 1,5 с скачешь верхом\. Большой меч/);
	assert.match(next.body, /2 с вместо 1,5 с/);
	assert.doesNotMatch(first.body + next.body, /готов/, 'the recharge is a footnote');
	assert.match(first.note, /готов на 0,24 с раньше/);
	assert.equal(cardBrief('knight', {}, 'dash').line, 'После рывка верхом с мечом 1,5 с');
	assert.equal(cardBrief('knight', { dash: 1, spur: 1 }, 'dash').line, 'Верхом после рывка 1,5 → 2 с');
});

test('#730 the client runs faster on foot: slow ground still counts, unlike in the air', () => {
	const [pool, y] = Array.from({ length: 1e4 }, (_, i) => [i % 100 * 40, Math.floor(i / 100) * 40]).find(([a, b]) => mapSpeedAt('mire', a, b) < 1);
	const at = (q, x) => +Game.prototype.moveMulAt.call({ map: 'mire', speedMul: () => 1, ride: () => q }, x, y).toFixed(3);
	assert.equal(at({ speed: 1.5, gallop: true }, pool), +(1.5 * MIRE_SLOW).toFixed(3));
	assert.equal(at({ speed: 1.5 }, pool), 1.5);
	const row = []; row[16] = []; row[16][10] = [150, 1000, 0, 480, 1];
	const ride = Game.prototype.ride.call({ forgeLevels: true, myRow: () => row, teleNow: () => 9 });
	assert.deepEqual(ride, { speed: 1.5, glide: false, turn: 480, gallop: true });
});

test('#730 every hero rides the horse with the sword on his side; both go when the ride ends', () => {
	for (const hero of Object.keys(HEROES)) for (const own of [true, false]) {
		const pid = 1, row = [pid, 100, 100]; row[7] = 0; row[10] = 1; row[11] = 0;
		const ride = [150, 1200, 0, 480, 1];
		row[16] = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, ride, 0, [7, 990, 1050, 1]];
		let drawn = [];
		const sheet = name => ({ name, img: name, cw: 10, ch: 10 });
		const renderer = { skins: new Map(), heroSkins: new Map(), tmp: {}, sprites: { ready: true, get: sheet } };
		const turns = [], ctx = new Proxy({ drawImage: name => drawn.push(name), rotate: a => turns.push(a) }, { get: (o, k) => o[k] ?? (() => {}), set: () => true });
		const events = [];
		const at = { x: 100, y: 100, fx: 1, fy: 0 };
		const game = { forgeLevels: true, me: own ? pid : 2, local: at, visual: {}, meta: () => ({ hero }), view: { a: null, b: { p: [row], e: [] }, t: 0, tm: 10 },
			forgeFx: new Map([[1, events]]), playerPos: () => at, enemyPos: () => null, shots: new Map(), relics: [], awakened: new Map() };
		const frame = dt => {
			game.view.tm += dt;
			drawn = []; turns.length = 0;
			collectSkins(renderer, game, 1);
			drawWeapons(ctx, renderer, game, 1, 'ground');
			const skin = renderer.heroSkins.get(1);
			skin?.under?.(ctx, at.x, at.y - (skin.lift ?? 0));
			skin?.over?.(ctx, at.x, at.y - (skin.lift ?? 0));
			drawWeapons(ctx, renderer, game, 1, 'front');
			return skin;
		};
		frame(0);
		assert(drawn.includes('evo_common_horse_rise'), hero + ' it comes out of the smoke');
		assert(renderer.skins.get(7).lift > 5, hero);
		for (let i = 0; i < 12; i++) { at.x += 9; frame(1 / 30); }
		assert(frame(1 / 30).lift > 20 && drawn.includes('evo_common_horse') && drawn.includes('evo_common_blade'), hero);
		assert(drawn.includes('evo_ranger_dust') && drawn.includes('evo_knight_sod'), hero);
		const blade = () => turns.find(a => Math.abs(a) > .8);
		assert(blade() > 0, 'on the right hand');
		ride[4] = -1;
		const seen = Array.from({ length: 8 }, () => { frame(1 / 60); return turns.reduce((m, a) => Math.abs(a) > Math.abs(m) ? a : m, 0); });
		assert(seen.some(a => Math.abs(a) < 1), 'the toss is seen');
		for (let i = 0; i < 12; i++) frame(1 / 60);
		assert(blade() < 0, 'on the left hand');
		events.push({ data: [62, -1], age: .15 }, { data: [63, 130, 110], age: .05 });
		frame(0);
		assert(drawn.includes('evo_common_slash') && drawn.includes('evo_common_cut'), hero);
		events.length = 0;
		row[16][10] = 0;
		frame(1 / 30);
		assert(drawn.includes('evo_common_horse_rise'), 'and goes back into the smoke');
		for (let i = 0; i < 40; i++) frame(1 / 30);
		assert(!renderer.heroSkins.has(1) && !drawn.length && !renderer.gallops.size, hero);
	}
});

test('#730 no move of a hero hides the horse and the sword: every pair of cards, both screens', () => {
	for (const hero of Object.keys(HEROES)) for (const pair of evolutionPairs(hero)) {
		const sent = [], name = pair.join('+');
		const { room, h, foe, land, tick } = fight(['dash', 'dash', 'dash', ...pair], hero, true, (pid, msg, json) => { if (pid === 2 && msg.t === 's') sent.push(json ? JSON.parse(json) : structuredClone(msg)); });
		for (const o of room.heroes.values()) o.hp = o.maxHp = 1e5;
		for (let i = 0; i < 14; i++) { const e = foe(90 + i * 34, (i % 5 - 2) * 34); e.hp = e.maxHp = 1e5; }
		const decoder = new SnapshotDecoder(), both = new Map(), seen = new Set();
		const games = new Map([1, 2].map(me => { const game = new Game({ send() {} }); game.me = me; game.begin(room.startMsg()); return [me, game]; }));
		let rode = 0, start = -9;
		const look = snap => {
			const q = snap.p.find(o => o[0] === 1)[16]?.[10], riding = !!q?.[4] && snap.tm < q[1] / 100;
			if (riding) start = q[5] / 100;
			for (const me of [1, 2]) {
				const drawn = [], sheet = id => ({ id, img: id, cw: 10, ch: 10 });
				const renderer = both.get(me) ?? both.set(me, { skins: new Map(), heroSkins: new Map(), tmp: {}, drawHat() {}, drawHeroSprite: () => drawn.push('hero') }).get(me);
				renderer.sprites = { ready: true, get: sheet, tinted: sheet };
				renderer.drawHeroSprite = () => drawn.push('hero');
				const ctx = new Proxy({ drawImage: id => drawn.push(id), globalAlpha: 1, createRadialGradient: () => ({ addColorStop() {} }), createLinearGradient: () => ({ addColorStop() {} }) },
					{ get: (o, k) => o[k] ?? (() => {}), set: (o, k, v) => (o[k] = v, true) });
				const game = games.get(me);
				snap.fx = [];
				game.onSnapshot(me === 1 ? structuredClone(snap) : snap);
				Object.assign(game.local, { x: room.heroes.get(me).x, y: room.heroes.get(me).y, fx: h.fx, fy: h.fy });
				const last = game.latest();
				Object.assign(game.view, { a: last, b: last, t: 1, tm: last.tm });
				collectSkins(renderer, game, snap.tm);
				if (!riding || snap.tm - start < .25) continue;
				rode++;
				const skin = renderer.heroSkins.get(1), top = h.y - (skin?.lift ?? 0), info = { fx: h.fx || 1, fy: h.fy || 0, moving: true };
				assert(skin, name);
				skin.under?.(ctx, h.x, top, info);
				if (!skin.hide) drawn.push('hero');
				skin.over?.(ctx, h.x, top, info);
				for (const id of ['evo_common_horse', 'evo_common_blade']) assert(drawn.includes(id), `${name}, screen ${me}: no ${id}, drawn ${drawn}`);
				assert(skin.lift > 30 && skin.name > 30, name + ': he sits in the saddle, his name is above');
				for (const id of drawn) if (/hat|back|bare/.test(id)) seen.add(id);
			}
		};
		const step = (x, y) => { tick(x, y); for (const wire of sent.splice(0)) { const snap = decoder.decode(wire); if (snap) look(snap); } };
		for (let i = 0; i < 40; i++) step(i % 20 < 10 ? 1 : -1, 0);
		land();
		const own = pair[0] === 'heraldRide'; // the bell carries him first, then he runs off his ice
		for (let i = 0; i < (own ? 300 : 110) && !(own && rode > 20); i++) step(own || i % 24 < 14 ? 1 : 0, own || i % 24 < 14 ? 0 : i % 48 < 24 ? 1 : -1);
		assert(rode > 10, name + ': he rode ' + rode);
		if (pair[0] === 'knightOle' || pair[1] === 'knightOle') assert(seen.has('evo_knight_back'), 'the cape stays on his back');
	}
});

test('#730 the horse does not come back when a hero is lifted, a new run starts clean', () => {
	const row = [1, 100, 100]; row[7] = 0; row[10] = 1; row[11] = 0; row[16] = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, [150, 1200, 0, 480, 1]];
	const renderer = { skins: new Map(), heroSkins: new Map(), tmp: {}, sprites: { ready: true, get: () => null } };
	const game = { forgeLevels: true, me: 1, local: { x: 0, y: 0, fx: 1, fy: 0 }, visual: {}, meta: () => ({ hero: 'knight' }), view: { a: null, b: { p: [row], e: [] }, t: 0, tm: 10 }, forgeFx: new Map(), playerPos: () => game.local };
	collectSkins(renderer, game, 1);
	assert(renderer.heroSkins.has(1));
	row[8] = 1; game.view.tm = 10.5; // down
	collectSkins(renderer, game, 1);
	assert(!renderer.heroSkins.has(1));
	row[8] = 0; row[16][10] = 0; game.view.tm = 12;
	collectSkins(renderer, game, 1);
	assert(!renderer.heroSkins.has(1) && !renderer.gallops.size);
	row[16][10] = [150, 90, 0, 480, -1]; game.view.tm = .2;
	collectSkins(renderer, game, 1);
	assert(renderer.heroSkins.has(1));
});
