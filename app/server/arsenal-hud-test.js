// #676. A sign beside the hero must agree with what the next stop, turn or dash really does.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { registerHooks } from 'node:module';
import { test } from 'node:test';
import { Room } from './game.js';
import { arsenalRow, tickArsenal } from './arsenal-combat.js';
import { verbRow } from './hero-verbs.js';
import { SnapshotEncoder } from './snapshot-codec.js';
import { HEROES, HERO_VERBS, TICK_HZ } from '../public/shared/content.js';
import { gearOf, specs } from '../public/shared/arsenal.js';

const hooks = registerHooks({
	resolve(id, context, next) {
		return next(id.startsWith('/shared/') ? new URL('../public' + id, import.meta.url).href : id, context);
	},
});
const { Game, P } = await import('../public/js/game.js');
const { Renderer } = await import('../public/js/render.js');
const { SnapshotDecoder } = await import('../public/js/snapshot-codec.js');
const { signals, drawHeroSigns, drawFlagLink, dashHint } = await import('../public/js/arsenal-signs.js');
hooks.deregister();

const dt = 1 / TICK_HZ;
const RULES = { smithy: true, forgeItems: true, forgeLevels: true };

function arena(hero, ids) {
	const room = new Room('SIGN', () => {}, RULES);
	room.addPlayer(1, 'Hero', hero);
	room.addPlayer(2, 'Ally', 'knight');
	assert.ok(room.start());
	room.time = 10;
	room.enemies.length = room.fx.length = 0;
	room.breakAround = () => {};
	const h = room.heroes.get(1);
	h.x = h.y = 0;
	Object.assign(room.heroes.get(2), { x: 5000, y: 5000 });
	h.smithy.items = [...ids];
	h.smithy.stage = ids.length;
	h.arsenal = gearOf(ids);
	room.recalcMods(h);
	h.mods.areaMul = 1;
	const foe = x => {
		const e = room.spawnEnemy('ghoul', [h], 1, [x, 0]);
		e.hp = e.maxHp = 1e6;
		room.rebuildGrid();
		return e;
	};
	const advance = (ticks, before) => {
		for (let i = 0; i < ticks; i++) {
			room.time += dt;
			room.tickNo++;
			before?.();
			room.rebuildGrid();
			room.updateTimers();
			tickArsenal(room, dt);
		}
	};
	// One charge, ending at (0, 0). The first tick only creates the state.
	const wind = () => {
		h.y = -70;
		advance(14, () => (h.y += 5));
		assert.equal(h.y, 0);
	};
	return { room, h, foe, advance, wind };
}

test('#676: brackets and the volley agree on both sides of the range for all eight heroes', () => {
	for (const hero in HEROES) {
		const { range } = specs(hero, { spring: 1 });
		for (const inside of [true, false]) {
			const { room, h, foe, advance, wind } = arena(hero, ['spring']);
			wind();
			assert.deepEqual(arsenalRow(h, room), [1, 0, 0, 0, 0], hero + ': a charge without a target stays');
			const e = foe(0);
			// Three weapons reach the body, the others need its centre.
			const body = { knight: e.r, smith: e.r, herald: e.r * 0.5 }[hero] ?? 0;
			e.x = range + (hero === 'smith' ? 105 : 0) + body + (inside ? -0.5 : 0.5);
			room.rebuildGrid();
			assert.deepEqual(arsenalRow(h, room), inside ? [1, 0, 0, 0, 0, 0, 1] : [1, 0, 0, 0, 0], hero);
			e.dead = true;
			assert.equal(arsenalRow(h, room).length, 5, hero + ': the dead are no targets');
			e.dead = false;
			advance(7);
			assert.equal(h.arsenalStats?.release ?? 0, inside ? 1 : 0, hero);
			assert.equal(arsenalRow(h, room)[0], inside ? 0 : 1, hero);
		}
	}
});

test('#676: an invasion after the grid update is already in reach of the flask', () => {
	const { room, h, wind, advance } = arena('alchemist', ['spring']);
	wind();
	advance(8);
	assert.equal(arsenalRow(h, room)[6] ?? 0, 0);
	// A real invasion appends to enemies between the grid update and the player snapshot.
	const target = room.spawnEnemy('ghoul', [h], 1, [186, 0]);
	assert.ok(!room.grid.query(0, 0, 315, []).includes(target));
	assert.equal(arsenalRow(h, room)[6], 1);
	target.dead = true;
	assert.equal(arsenalRow(h, room)[6] ?? 0, 0);
	target.dead = false;
	advance(1);
	assert.equal(h.arsenalStats.release, 1);
	assert.equal(arsenalRow(h, room)[0], 0);
});

test('#676: asking for the row spends no charge, effect or random number', t => {
	const { room, h, foe, wind } = arena('alchemist', ['spring', 'flag']);
	wind();
	foe(100);
	foe(130);
	const random = Math.random, scratch = room.q3.slice();
	t.after(() => { Math.random = random; });
	Math.random = () => { throw Error('RNG in a snapshot'); };
	const before = structuredClone({ ...h.arsenalState, k: null });
	const fx = room.fx.length;
	const row = arsenalRow(h, room);
	assert.equal(row[6], 1);
	assert.deepEqual(arsenalRow(h, room), row);
	assert.deepEqual(structuredClone({ ...h.arsenalState, k: null }), before);
	assert.equal(room.fx.length, fx);
	assert.deepEqual(room.q3, scratch);
	assert.equal(arsenalRow(h).length, 5, 'the tail is optional');
});

test('#676: one planting time per stop, no time between two position packets', () => {
	const { room, h, advance } = arena('stormcaller', ['flag']);
	advance(2);
	assert.equal(arsenalRow(h, room).length, 5);
	const seen = new Set();
	for (let i = 2; i < 17; i++) {
		advance(1);
		const row = arsenalRow(h, room);
		assert.equal(row.length, 8);
		seen.add(row[7]);
	}
	assert.equal(seen.size, 1);
	advance(1);
	assert.ok(Math.abs([...seen][0] - room.time) < 0.011);
	assert.deepEqual(arsenalRow(h, room), [0, 0, 1, 0, 0]);
	advance(20);
	assert.equal(arsenalRow(h, room).length, 5, 'a planted flag is not announced again');
	advance(1, () => (h.x += 5));
	advance(10);
	assert.equal(arsenalRow(h, room).length, 8);
	advance(1, () => (h.x += 5));
	assert.equal(arsenalRow(h, room).length, 5, 'a step cancels');
	advance(10);
	h.st = 1;
	assert.equal(arsenalRow(h, room).length, 5, 'a fallen hero plants nothing');
	advance(1);
	h.st = 0;
	assert.deepEqual(arsenalRow(h, room), [0, 0, 0, 0, 0]);
});

test('#676: the ranger’s rounded gauge does not light the exact limit, knives keep index 5', () => {
	const { room, h, advance } = arena('ranger', ['special']);
	advance(1);
	h.verb.gauge = HERO_VERBS.ranger.full - 0.4;
	assert.equal(verbRow(room, h)[0], HERO_VERBS.ranger.full);
	assert.equal(arsenalRow(h, room).length, 5);
	h.verb.gauge = HERO_VERBS.ranger.full;
	assert.deepEqual(arsenalRow(h, room), [0, 0, 0, 0, 0, 0, 2]);
	h.arsenalState.needles.push({ x: 4, y: 5, a: 1 });
	assert.deepEqual(arsenalRow(h, room), [0, 0, 0, 0, 0, [[4, 5, 100]], 2]);
	h.verb.gauge = 0;
	assert.deepEqual(arsenalRow(h, room), [0, 0, 0, 0, 0, [[4, 5, 100]]]);
});

function client(hero, items, me = 1, rules = RULES) {
	const game = new Game({});
	game.me = me;
	game.begin({ ...rules, players: [{ pid: 1, hero }, { pid: 2, hero: 'knight' }] });
	if (game.smithy) game.smithy = { ...game.smithy, items };
	let step = 1000;
	const show = (arsenal, { verb = [0, 0], st = 0, wait = 0 } = {}) => {
		const tm = ++step / 10;
		const row = (pid, own) => [pid, 0, 0, 50, 100, 1, 0, 10, pid === 1 ? st : 0, 0, 1, 0, [], 0, 0, pid === 1 ? verb : [0, 0], own];
		const mob = [1, 2].map(pid => [pid, 0, wait ? tm + wait : 0, 0, 12]);
		game.onSnapshot({ tm, p: [row(1, arsenal), row(2, [0, 0, 0, 0, 0])], mob, e: [], fx: [] });
		return signals(game, game.latest().at);
	};
	return { game, show };
}

test('#676: two clients of one room, only the living owner has signs, a revive starts clean', () => {
	const { room, h, foe, wind, advance } = arena('stormcaller', ['spring', 'spring', 'flag']);
	const own = client('stormcaller', ['spring', 'spring', 'flag']).game, ally = client('stormcaller', [], 2).game;
	const encoder = new SnapshotEncoder({ e: 6, g: 4, z: 4, tr: 6, it: 4 }), decoder = new SnapshotDecoder();
	const send = () => {
		const msg = JSON.parse(JSON.stringify(room.snapshot())), packed = encoder.encode(msg);
		const wire = decoder.decode(JSON.parse(JSON.stringify(packed.isKey ? packed.key() : packed.delta)));
		assert.deepEqual(wire.p, msg.p);
		own.onSnapshot(wire);
		ally.onSnapshot(msg);
		return [own, ally].map(g => signals(g, g.latest().at));
	};
	wind();
	foe(200);
	let [mine, other] = send();
	assert.deepEqual([mine.cap, mine.stored, mine.fire], [3, 1, true]);
	assert.deepEqual([other.cap, other.fire, other.dash, other.plant, other.flag], [0, false, true, null, null]);
	h.st = 1;
	advance(1);
	[mine, other] = send();
	assert.equal(mine, null);
	assert.ok(other);
	h.st = 0;
	advance(1);
	[mine] = send();
	assert.deepEqual([mine.cap, mine.stored, mine.fire, mine.plant], [3, 0, false, null]);
});

test('#676: two to five cells, brackets need a charge and a target', () => {
	for (let rank = 1; rank <= 4; rank++) {
		const { show } = client('spearmaiden', Array(rank).fill('spring'));
		assert.equal(show([0, 0, 0, 0, 0]).cap, rank + 1);
		assert.equal(show([1, 0, 0, 0, 0, 0, 1]).fire, true);
		const idle = show([rank + 1, 0, 0, 0, 0]);
		assert.deepEqual([idle.stored, idle.fire], [rank + 1, false]);
		assert.equal(show([0, 0, 0, 0, 0, 0, 1]).fire, false);
	}
	const passive = client('spearmaiden', ['cord', 'blast', 'flint', 'shutter']).show([0, 0, 0, 0, 0]);
	assert.equal(passive.cap, 0);
	assert.equal(client('spearmaiden', [], 1, { smithy: true, forgeItems: true }).show([1, 0, 0, 0, 0, 0, 1]), null);
	assert.equal(client('spearmaiden', [], 1, {}).show([1, 0, 0, 0, 0, 0, 1]), null);
});

test('#499 Все герои видят готовность рывка, золото означает и готовый приём', () => {
	const bell = HERO_VERBS.herald.max, full = HERO_VERBS.ranger.full, none = [0, 0, 0, 0, 0];
	for (const [hero, verb, state, wanted] of [
		['stormcaller', [1, 0], none, false], ['stormcaller', [2, 0], none, true],
		['herald', [bell - 1, 0], none, false], ['herald', [bell, 0], none, true],
		['ranger', [full, 0], none, false], ['ranger', [full, 0], [...none, 0, 2], true],
		['spearmaiden', [0, 0], none, true], ['witch', [9, 9], none, true], ['alchemist', [0, 0], none, true],
		['knight', [1, 11, 1], none, false], ['smith', [99, 1], none, false],
	]) {
		const { game, show } = client(hero, []);
		assert.equal(show(state, { verb }).dash, true, hero);
		assert.equal(show(state, { verb }).charged, wanted, hero + ' ' + verb);
		assert.equal(show(state, { verb, wait: 3 }).dash, false, hero + ' waits for the dash');
		show(state, { verb });
		game.dashWaiting = performance.now() + 1000;
		assert.equal(signals(game, game.latest().at).dash, false, hero + ' already dashing');
		assert.match(dashHint(), /рывок готов/);
	}
});

test('Светлые стрелки Копейщицы обещают таран, золотые добавляют Частокол', () => {
	assert.match(dashHint('spearmaiden', { spearmaidenFence: 1 }), /Светлые.*Таранный рывок.*Золотые.*Частокол.*4,5 с/);
	assert.doesNotMatch(dashHint('spearmaiden', {}), /Частокол/);
});

test('#676: planting arcs follow the server time, freeze with it and never outlive the news', () => {
	const { game, show } = client('spearmaiden', ['flag', 'silk', 'silk']);
	assert.equal(show([0, 0, 1, 50, 60]).plant, null);
	const plantAt = game.latest().tm + 0.1 + 0.5;
	const s = show([0, 0, 2, 50, 60, 0, 0, plantAt]);
	assert.equal(s.plant, null, '0.1 s of standing is too early');
	assert.deepEqual(s.flag, { active: 2, x: 50, y: 60, link: 54 });
	const { at } = game.latest();
	assert.ok(Math.abs(signals(game, at + 0.3).plant - 0.5) < 1e-6);
	assert.equal(signals(game, at + 0.4).plant, null, 'the connection stalled');
	game.frozen = true;
	assert.equal(signals(game, at + 9).plant, null);
	game.frozen = false;
	assert.equal(show([0, 0, 2, 50, 60]).plant, null, 'a step');
});

function painter() {
	const rects = [], arcs = [], fills = [];
	const ctx = new Proxy({
		fillRect: (...r) => { rects.push(r); fills.push(ctx.fillStyle); },
		arc: (...a) => arcs.push(a),
	}, { get: (o, k) => (k in o ? o[k] : () => {}), set: (o, k, v) => { o[k] = v; return true; } });
	return { ctx, rects, arcs, fills };
}

test('#676: signs differ by shape, stay compact on whole pixels and hold still with reduced motion', () => {
	const base = { cap: 5, stored: 2, fire: false, dash: false, plant: null, flag: null };
	const paint = (more, calm) => {
		const p = painter();
		drawHeroSigns(p.ctx, { ...base, ...more }, 100.4, 200.6, calm);
		return p;
	};
	const plain = paint({}), fire = paint({ fire: true }), dash = paint({ dash: true });
	assert.equal(plain.rects.length, 15);
	assert.ok(fire.rects.length > plain.rects.length && dash.rects.length > plain.rects.length);
	for (const { rects, fills } of [plain, fire, dash]) {
		assert.ok(rects.every(r => r.every(Number.isInteger)));
		assert.ok(fills.every(c => /^#[0-9a-f]{6}$/.test(c)), 'opaque');
		assert.ok(rects.every(([x, y, w, h]) => x >= 74 && x + w <= 127 && y >= 222 && y + h <= 250), 'near the hero');
	}
	assert.equal(paint({ cap: 0 }).rects.length, 0);
	assert.notDeepEqual(paint({ plant: 0.2 }).arcs, paint({ plant: 0.8 }).arcs);
	assert.deepEqual(paint({ plant: 0.2 }, true).arcs, paint({ plant: 0.8 }, true).arcs);
	const link = painter();
	drawFlagLink(link.ctx, { active: 1, x: 7, y: 8, link: 54 });
	assert.deepEqual(link.arcs[0].slice(0, 3), [7, 8, 54]);

	const renderer = Object.assign(Object.create(Renderer.prototype), { reducedMotion: false });
	const bar = (now, steady) => {
		const p = painter();
		renderer.drawVerbBar(p.ctx, 1, 'alchemist', [HERO_VERBS.alchemist.cap, 0], 100, 129, true, now, null, 0, steady);
		return p.rects;
	};
	assert.deepEqual(bar(0, true), bar(0.3, true));
	assert.notDeepEqual(bar(0, false), bar(0.3, false), 'other rules keep their blinking');
});

test('#676: the way to the own flag appears off the screen only, signs stay under the warnings', () => {
	const { game, show } = client('stormcaller', ['flag']);
	const renderer = Object.assign(Object.create(Renderer.prototype), {
		arrowBuf: [], allyArrows: [], itemArrows: [], tmp: {}, w: 1280, h: 720, camX: 0, camY: 0, zoom: 1,
		updateArrowBox() {}, edgeArrow: (_, a) => a,
	});
	const pointers = x => {
		renderer.signs = show([0, 0, 2, x, 0]);
		game.view.a = game.view.b = game.latest();
		return renderer.arrowList(game, 0).filter(a => a.kind === 'flag').map(a => a.name);
	};
	assert.deepEqual(pointers(900), ['Знамя']);
	assert.deepEqual(pointers(300), []);
	const src = fs.readFileSync(new URL('../public/js/render.js', import.meta.url), 'utf8');
	const at = call => src.indexOf(call);
	assert.ok(at('this.drawEnemies(ctx, view, now)') < at('this.drawSigns(ctx, game)'));
	for (const threat of ['this.drawGuards(', 'this.drawWarnEdges(', 'this.drawHostile(']) assert.ok(at('this.drawSigns(ctx, game)') < at(threat), threat);
});

test('#499 Шабаш доживает при втором рывке. Свой запас виден после ключа и дельты', () => {
	const { room, h } = arena('witch', ['sabbath', 'cackle', 'dash', 'dash', 'dash', 'dash', 'dash']);
	const own = client('witch', []).game, ally = client('knight', [], 2).game;
	const encoder = new SnapshotEncoder({ e: 6, g: 4, z: 4, tr: 6, it: 4 }), decoder = new SnapshotDecoder();
	const snap = () => {
		const packet = encoder.encode(room.snapshot());
		const wire = decoder.decode(structuredClone(packet.isKey ? packet.key() : packet.delta));
		for (const game of [own, ally]) game.onSnapshot(wire);
		return signals(own, own.latest().at);
	};
	const press = request => room.handle(1, { t: 'dash', x: 1, y: 0, run: room.runLog.id, expiresAt: Date.now() + 1000, request });
	const first = snap();
	assert.equal(first.charged, true);
	const at = room.time;
	press(1);
	const held = h.verb.hold;
	assert.equal(held.until, at + 2.5);
	const travel = n => { for (let i = 0; i < n; i++) room.tick(dt); };
	travel(52);
	const ready = snap();
	assert.equal(ready.dash, true);
	assert.equal(ready.charged, false);
	assert.equal(signals(ally, ally.latest().at).dash, true);
	press(2);
	assert.equal(h.verb.hold, held);
	assert.equal(h.arsenalStats.sabbath, 1);
	travel(319);
	assert.equal(snap().charged, true);
	press(3);
	assert.equal(h.arsenalStats.sabbath, 2);
});

for (const [hero, card, period] of [
	['knight', 'knightSpringboard', 9], ['ranger', 'rangerHeads', 8], ['herald', 'heraldStreet', 10],
]) test('#499 Повторный рывок расходует только готовый запас: ' + card, () => {
	const { room, h } = arena(hero, [card]);
	const advance = ticks => { for (let i = 0; i < ticks; i++) room.tick(dt); };
	const press = request => room.handle(h.pid, { t: 'dash', request, run: room.runLog.id,
		expiresAt: Date.now() + 1000, x: 1, y: 0 });
	advance(2);
	const start = room.time;
	press(1);
	advance(5);
	assert.equal(h.dashMoveReadyAt, start + period);
	assert.equal(h.arsenalStats[card], 1);
	advance(85);
	press(2);
	assert.equal(h.moveEpoch, 2);
	advance(5);
	assert.equal(h.arsenalStats[card], 1);
	assert.equal(h.dashMoveReadyAt, start + period);
	advance(period * TICK_HZ - 94);
	press(3);
	advance(5);
	assert.equal(h.arsenalStats[card], 2);
});

test('Заряд предмета подсвечивает стрелки после ключа и дельты независимо от приёма', () => {
	const { room, h } = arena('witch', ['sabbath']);
	h.bossItems.ids.push('smoke', 'debt');
	const game = client('witch', []).game;
	const encoder = new SnapshotEncoder({ e:6, g:4, z:4, tr:6, it:4 }), decoder = new SnapshotDecoder();
	const sample = () => {
		const p = encoder.encode(room.snapshot());
		game.onSnapshot(decoder.decode(JSON.parse(JSON.stringify(p.isKey ? p.key() : p.delta))));
		return signals(game, game.latest().at);
	};
	const press = request => room.handle(h.pid, { t:'dash', x:1, y:0, run:room.runLog.id, request, expiresAt:Date.now()+1000 });
	h.dashMoveReadyAt = 30;
	assert.equal(sample().charged, true);
	press(1);
	assert.equal(h.bossItems.ready.smoke, 22);
	h.dash = null; room.time = 10.4;
	press(2);
	const borrowed = sample();
	assert.equal(borrowed.charged, false);
	assert.deepEqual(game.latest().mob[0].slice(5), [30, 10.4]);
	assert.equal(game.dashSyncAt, 10.4 + .15);
	h.dash = null; room.time = 13;
	assert.equal(sample().charged, false);
	room.time = 22;
	assert.equal(sample().charged, true);
	assert.equal(h.dashMoveReadyAt, 30);
});
