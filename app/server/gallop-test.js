// #730. «Шпора»: a dash ends in a gallop, and the ordinary crowd ahead parts.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Room } from './game.js';
import { gearOf, specs, cardInfo } from '../public/shared/arsenal.js';
import { cardBrief } from '../public/shared/card-brief.js';
import { DASH, HEROES, TICK_HZ } from '../public/shared/content.js';
import { harmless, mount, mounted, mountRow } from './evo-puppet.js';
import { arsenalRow } from './arsenal-combat.js';
import { registerHooks } from 'node:module';
import { MIRE_SLOW, mapSpeedAt } from '../public/shared/maps.js';

registerHooks({ resolve: (id, context, next) => next(id.startsWith('/shared/') ? new URL('../public' + id, import.meta.url).href : id, context) });
const { collectSkins, drawWeapons } = await import('../public/js/evo-weapons.js');
const { Game } = await import('../public/js/game.js');

const dt = 1 / TICK_HZ;
function fight(items = ['dash'], hero = 'knight', ally = false) {
	const room = new Room('GALLOP', () => {}, { smithy: true, forgeItems: true, forgeLevels: true });
	room.addPlayer(1, 'A', hero);
	if (ally) room.addPlayer(2, 'B', 'witch');
	assert(room.start());
	room.spawn = () => {};
	room.events.next = room.nextEliteT = room.nextInvasionT = Infinity;
	room.peaks = [];
	room.bossAt = [];
	room.enemies.length = 0;
	const h = room.heroes.get(1), seen = [];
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
	return { room, h, tick, foe, dash, land, seen };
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
		assert.deepEqual(mountRow(h, room.time).slice(2), [0, 480, 1]);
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

test('#730 the crowd ahead goes to both sides once, without damage; bosses, elites, guards and led bodies stay', () => {
	const { room, h, foe, land, tick, seen } = fight(Array(3).fill('dash'));
	land();
	const left = foe(40, -12), right = foe(40, 12), brute = foe(44, 20, 'brute'), behind = foe(-60, 0), wide = foe(40, 150);
	const firm = ['boss', 'elite', 'outpost', 'caravan', 'hold'].map((key, i) => {
		const e = foe(48, i * 6 - 12);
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
	const pushed = seen.filter(q => q[2] === 61).flatMap(q => q.slice(3).filter((_, i) => i % 4 === 0));
	assert.deepEqual([...pushed].sort((a, b) => a - b), [left, right, brute].map(e => e.id).sort((a, b) => a - b));
	assert.equal(h.hp, hp, 'those on the ground do not bite');
	assert(mountRow(h, room.time) && left.hold && harmless(left));
	for (let i = 0; i < 22; i++) tick();
	assert.equal(left.hold, null, 'and get up');
	left.x = h.x + 40; left.y = h.y;
	const before = seen.length;
	for (let i = 0; i < 4; i++) tick(1, 0, 0);
	assert(h.mount.gallop && Math.hypot(left.x - h.x, left.y - h.y) < 66, 'he is in the lane of the same gallop');
	assert.equal(seen.slice(before).filter(q => q[2] === 61).length, 0, 'once a gallop');
	assert.equal(left.hold, null);
	assert.equal(h.arsenalStats.gallop, 1);
});

test('#730 a gallop through a dense crowd leaves room for the moves of the hero', async () => {
	const { splash } = await import('./evo-alchemist-tiny.js');
	const scene = items => {
		const { room, h, foe, dash, tick, seen } = fight(['alchemistTiny', ...items], 'alchemist');
		h.hp = h.maxHp = 1e5;
		dash();
		for (let i = 0; i < 8; i++) tick();
		for (let i = 0; i < 48; i++) foe(54 + (i % 6 - 3) * 3, (Math.floor(i / 6) - 3.5) * 3);
		const apart = [[-25, -93], [-24, -98], [-31, -97], [-31, -88]].map(([x, y]) => foe(x, y)); // out of his way
		let most = 0, thrown = 0, full = false;
		const count = key => [...h.evoHeld ?? []].filter(e => e.hold?.h === h && (!key || e.hold.key === key)).length;
		const go = n => {
			for (let i = 0; i < n; i++) {
				tick(1, 0, items.length ? 1.5 : 1);
				most = Math.max(most, count());
				thrown = Math.max(thrown, count('gallop'));
				full ||= count('gallop') === 40;
			}
		};
		// The flask of the hero breaks beside the lane while the crowd is lying.
		go(4);
		splash({ room, h, s: h.arsenalState, area: 1 }, h.arsenalState.evo.tiny, apart[0]);
		go(10); // it lands in a quarter of a second
		const ids = seen.filter(q => q[2] === 61).flatMap(q => q.slice(3).filter((_, i) => i % 4 === 0));
		return { tiny: apart.filter(e => e.hold?.key === 'tiny').length, most, thrown, full, ids };
	};
	const plain = scene([]), spur = scene(['dash']);
	assert.equal(plain.tiny, 4, 'the flask alone');
	assert(spur.full, 'the crowd takes every place: ' + spur.thrown);
	assert.equal(spur.tiny, 4, 'the flask works beside the gallop');
	assert(spur.most <= 40, 'the common limit stays');
	assert(spur.ids.length >= 40 && new Set(spur.ids).size === spur.ids.length, 'the crowd still parts, everyone once');
});

test('#730 nobody is pushed by a standing hero', () => {
	const { foe, land, tick, seen } = fight();
	land();
	for (let i = 0; i < 6; i++) tick();
	foe(40, 0);
	for (let i = 0; i < 6; i++) tick();
	assert.equal(seen.filter(q => q[2] === 61).length, 0);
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
	h.arsenalState.gallop.hit.add(77);
	room.time += DASH.cooldown;
	land();
	assert(h.mount.until - room.time > 1.35 && !h.arsenalState.gallop.hit.has(77));
	h.st = 1;
	assert.equal(mounted(h, room.time), null);
	tick();
	assert.equal(h.arsenalState, null);
	h.st = 0; // lifted at once: the saddle is gone too
	assert.equal(mounted(h, room.time), null);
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

test('#730 the card tells about the gallop, not about percent of a recharge', () => {
	const first = cardInfo('knight', {}, 'dash'), next = cardInfo('knight', { dash: 1, spur: 1 }, 'dash', null, 3);
	assert.match(first.body, /После рывка 1,5 с скачешь/);
	assert.match(next.body, /2 с вместо 1,5 с/);
	assert.doesNotMatch(first.body + next.body, /готов/, 'the recharge is a footnote');
	assert.match(first.note, /готов на 0,24 с раньше/);
	assert.equal(cardBrief('knight', {}, 'dash').line, 'Рывок перейдёт в галоп на 1,5 с');
	assert.equal(cardBrief('knight', { dash: 1, spur: 1 }, 'dash').line, 'Галоп после рывка 1,5 → 2 с');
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

test('#730 every hero gets the look, dust and clods; the look ends with the gallop', () => {
	for (const hero of Object.keys(HEROES)) {
		const row = [1, 100, 100]; row[7] = 0; row[10] = 1; row[11] = 0;
		row[16] = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, [150, 1200, 0, 480, 1]];
		const drawn = [], sheet = name => ({ name, img: name, cw: 10, ch: 10 });
		const renderer = { skins: new Map(), heroSkins: new Map(), tmp: {}, sprites: { ready: true, get: sheet } };
		const ctx = new Proxy({ drawImage: name => drawn.push(name) }, { get: (o, k) => o[k] ?? (() => {}), set: () => true });
		const events = [{ data: [61, 7, 130, 110, 1], age: .1, start: 9.9 }];
		const game = { forgeLevels: true, me: 1, local: { x: 100, y: 100, fx: 1, fy: 0 }, visual: {}, meta: () => ({ hero }), view: { a: null, b: { p: [row], e: [] }, t: 0, tm: 10 },
			forgeFx: new Map([[1, events]]), playerPos: () => game.local, enemyPos: () => null, shots: new Map(), relics: [], awakened: new Map() };
		collectSkins(renderer, game, 1);
		assert(renderer.heroSkins.get(1).rot > 0, hero);
		assert(renderer.skins.get(7).lift > 5, hero);
		events[0].age = .5;
		const look = at => { renderer.skins.clear(); game.enemyPos = () => at; collectSkins(renderer, game, 1); return renderer.skins.get(7); };
		look({ x: 130, y: 110 }).over(ctx, 130, 110);
		assert(drawn.includes('evo_spearmaiden_dizzy'), 'the lying one is marked');
		assert.equal(look({ x: 150, y: 110 }), undefined, 'he gave his place to a move and walks');
		events[0].age = .1;
		game.enemyPos = () => null;
		drawWeapons(ctx, renderer, game, 1, 'ground');
		game.local.x += 30; game.view.tm += .05;
		drawWeapons(ctx, renderer, game, 1, 'ground');
		assert(drawn.includes('evo_ranger_dust') && drawn.includes('evo_knight_sod'), hero);
		game.view.tm = 12.5; events.length = 0;
		collectSkins(renderer, game, 1);
		assert(!renderer.heroSkins.has(1), hero);
	}
});
