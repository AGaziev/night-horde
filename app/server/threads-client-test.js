// #710. A thread hangs in every frame of its life, from the anchor to the hero, and never blinks.
// Real room, real snapshots through the codec, the real client clock and the real drawing code.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { registerHooks } from 'node:module';
import { test } from 'node:test';
import { Room } from './game.js';
import { tickArsenal } from './arsenal-combat.js';
import { SnapshotEncoder } from './snapshot-codec.js';
import { TICK_HZ } from '../public/shared/content.js';
import { gearOf } from '../public/shared/arsenal.js';

const hooks = registerHooks({
	resolve(id, context, next) {
		return next(id.startsWith('/shared/') ? new URL('../public' + id, import.meta.url).href : id, context);
	},
});
const { Game, P } = await import('../public/js/game.js');
const { Threads, THREADS } = await import('../public/js/threads.js');
const { Squad, ALLY } = await import('../public/js/squad-clarity.js');
const { SnapshotDecoder } = await import('../public/js/snapshot-codec.js');
const { Sound } = await import('../public/js/audio.js');
hooks.deregister();

const RULES = { smithy: true, forgeItems: true, forgeLevels: true };
let clock = 0;
Object.defineProperty(performance, 'now', { configurable: true, value: () => clock * 1000 });

// Every rope painted in a frame. Without an atlas a rope is an outline and a body along one line.
function painter() {
	const ropes = [], stack = [];
	let from, to;
	const ctx = { globalAlpha: 1,
		save() { stack.push(this.globalAlpha); }, restore() { this.globalAlpha = stack.pop(); },
		beginPath() {}, moveTo(x, y) { from = [x, y]; }, lineTo(x, y) { to = [x, y]; },
		stroke() { if (this.lineWidth === 4) ropes.push({ from, to, alpha: this.globalAlpha, color: this.strokeStyle }); } };
	return { ctx, ropes };
}

// me: whose screen it is. path(t) moves the first hero. Frames at 60 Hz, ticks at 30 Hz, a snapshot every third tick.
function stage(cards, { me = 1, path = () => null, lag = () => 0 } = {}) {
	clock += 100;
	const room = new Room('ROPE', () => {}, RULES);
	room.addPlayer(1, 'Hero', 'spearmaiden');
	room.addPlayer(2, 'Ally', 'knight');
	assert.ok(room.start());
	room.time = 10;
	room.enemies.length = room.fx.length = 0;
	room.breakAround = () => {};
	room.spawn = () => {};
	const h = room.heroes.get(1), ally = room.heroes.get(2);
	h.x = h.y = 0;
	Object.assign(ally, { x: 5000, y: 5000 });
	h.smithy.items = [...cards];
	h.smithy.stage = cards.length;
	h.arsenal = gearOf(cards);
	room.recalcMods(h);
	const game = new Game({}), sounds = [];
	game.sound = { fx: ev => sounds.push(ev), shot() {} };
	game.me = me;
	game.begin({ ...RULES, players: [{ pid: 1, hero: 'spearmaiden' }, { pid: 2, hero: 'knight' }] });
	const encoder = new SnapshotEncoder({ e: 6, g: 4, z: 4, tr: 6, it: 4 });
	const s = { room, h, ally, game, sounds, frames: [], threads: new Threads(), squad: new Squad(), decoder: new SnapshotDecoder(), mail: [], step: 0, fx: [] };
	s.foe = (x, y = 0, hp = 1e6) => {
		const e = room.spawnEnemy('ghoul', [h], 1, [x, y]);
		e.hp = e.maxHp = hp;
		e.spd = 0;
		return e;
	};
	const serverCords = new Map();
	s.send = key => {
		const msg = JSON.parse(JSON.stringify(room.snapshot())), packed = encoder.encode(msg);
		// Запоминаем состояние комнаты до доставки. Кадр выберет свой снимок из очереди.
		const targets = new Map();
		for (const q of h.arsenalState?.lines ?? []) {
			const target = [Math.round(q.x), Math.round(q.y)];
			targets.set(target.join(), target);
		}
		serverCords.set(msg.tm, targets);
		s.fx.push(...msg.fx);
		s.mail.push({ at: clock + lag(room.time), msg: JSON.parse(JSON.stringify(key || packed.isKey ? packed.key() : packed.delta)) });
	};
	s.receive = () => {
		while (s.mail.length && s.mail[0].at <= clock) {
			const plain = s.decoder.decode(s.mail.shift().msg);
			if (plain) game.onSnapshot(plain);
		}
	};
	s.draw = () => {
		s.receive();
		game.updateView(clock);
		const { ctx, ropes } = painter();
		s.squad.update(game);
		s.threads.draw(ctx, { squad: s.squad }, game);
		const targets = serverCords.get(game.view.b?.tm);
		s.frames.push({ clock, tm: game.view.tm, targets, ropes, hero: game.playerPos(1, {}) });
		return ropes;
	};
	s.run = (seconds, act) => {
		for (const end = clock + seconds; clock < end - 1e-9;) {
			clock += 1 / 60;
			if (++s.step % 2 === 0) {
				const at = path(room.time - 10);
				if (at) Object.assign(h, at);
				h.hp = h.maxHp;
				act?.();
				room.tick(1 / TICK_HZ);
				if (room.tickNo % 3 === 0) s.send();
			}
			if (me === 1) Object.assign(game.local, { x: h.x, y: h.y });
			s.draw();
		}
		return s;
	};
	// The room sends its own snapshots inside tick(): only the ones of this stage are used.
	const own = room.snapshot.bind(room);
	let events = [];
	room.snapshot = () => { const msg = structuredClone(own()); msg.fx = events.concat(msg.fx ?? []); events = []; return msg; };
	const tick = room.tick.bind(room);
	room.tick = dt => { const take = room.snapshot; room.snapshot = () => { events.push(...structuredClone(room.fx)); return own(); }; tick(dt); room.snapshot = take; };
	return s;
}

const key = r => r.from.map(Math.round).join();
// В этой сцене часы вида идут вперёд. Положение конца при смене зацепа или втягивании
// зависит от времени с начала перехода. Округлённый пиксель не определяет шнур.
function cordEnd(from, to, elapsed) {
	if (!from || elapsed >= .12) return to;
	return to.map((v, i) => from[i] + (v - from[i]) * (elapsed / .12));
}

function checkCordLives(frames) {
	let live = new Map(), retiring = [];
	const seen = new Set();
	for (const { tm, targets = new Map(), ropes, hero } of frames) {
		// Снимок задаёт ключ зацепа. Если ключ позже вернётся, у него будет новое начало.
		const ended = [];
		for (const [id, life] of live) if (!targets.has(id)) {
			ended.push(cordEnd(life.from, life.target, tm - life.start));
		}
		const next = new Map(), expected = [];
		for (const [id, target] of targets) {
			const life = live.get(id) ?? { target, from: ended.shift(), start: tm };
			next.set(id, life);
			expected.push(cordEnd(life.from, target, tm - life.start));
			seen.add(id);
		}
		live = next;
		retiring.push(...ended.map(from => ({ from, start: tm })));
		retiring = retiring.filter(q => tm - q.start < .12);
		for (const q of retiring) expected.push(cordEnd(q.from, [hero.x, hero.y], tm - q.start));

		const drawn = ropes.map(r => r.from);
		assert.equal(drawn.length, expected.length, 'число нарисованных шнуров в ' + tm);
		for (const [x, y] of expected) {
			const i = drawn.findIndex(([a, b]) => Math.hypot(a - x, b - y) < 1e-9);
			assert.notEqual(i, -1, `нет шнура из (${x}, ${y}) в ${tm}`);
			drawn.splice(i, 1);
		}
	}
	return seen;
}
const circle = t => ({ x: 160 * Math.sin(t * 1.4), y: 160 - 160 * Math.cos(t * 1.4) });

function checkCircle(me) {
	const s = stage(['cord', 'cord', 'cord'], { me, path: circle });
	if (me === 2) Object.assign(s.ally, { x: 0, y: 300 });
	for (let i = 0; i < 12; i++) s.foe(Math.cos(i) * 230, 160 + Math.sin(i) * 230);
	const anchors = new Set();
	let from = 0, to = 0, most = 0;
	s.run(6, () => {
		const lines = s.h.arsenalState?.lines ?? [];
		most = Math.max(most, lines.length);
		if (lines.length) { from ||= s.room.time; to = s.room.time; }
		for (const q of lines) anchors.add([q.x, q.y].map(Math.round).join());
	});
	assert.equal(most, 3, 'several cords at once');
	const shown = s.frames.filter(f => f.tm > from + .15 && f.tm < to - .15);
	assert.ok(shown.length > 200);
	for (const f of shown) {
		assert.ok(f.ropes.length > 0, 'no empty frame at ' + f.tm);
		for (const r of f.ropes) {
			assert.ok(Math.hypot(r.to[0] - f.hero.x, r.to[1] - f.hero.y) < 1e-9, 'the near end is where the hero is drawn now');
			assert.equal(r.alpha, me === 1 ? 1 : ALLY);
			assert.equal(r.color, '#c99643', 'a cut does not repaint the rope');
		}
		assert.equal(new Set(f.ropes.map(r => r.from.join())).size, f.ropes.length, 'no double lines');
	}
	assert.ok(anchors.size >= 4);
	const seen = checkCordLives(s.frames);
	assert.ok([...anchors].filter(id => seen.has(id)).length >= anchors.size - 1);
	assert.equal(s.game.wireFx.length, 0, 'nothing flashes');
	assert.ok(s.fx.some(f => f[0] === 'hit'), 'the victims show the hit');
	return s.frames;
}

for (const me of [1, 2]) test(`#710 a cord is drawn in every frame of its life and ends at the hero, screen of player ${me}`, () => checkCircle(me));

// Состояние генератора на входе в сцену напарника позволяет повторить её отдельно.
for (const [seed, sceneSeed, anchor] of [
	[81, 4032983002, '13,41'],
	[135, 2875932776, '14,43'],
	[1549107668, 3271717161, '13,41'],
	[3837847961, 2323818562, '13,41'],
]) test(`#891 движущийся шнур пересекает будущую точку зацепа, зерно ${seed}`, t => {
	let state = sceneSeed;
	t.mock.method(Math, 'random', () => {
		state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
		return state / 2 ** 32;
	});
	const frames = checkCircle(2);
	const crossing = frames.findIndex(f => !f.targets?.has(anchor) && f.ropes.some(r => key(r) === anchor && r.from.join() !== anchor));
	const settled = frames.findIndex(f => f.targets?.has(anchor) && f.ropes.some(r => r.from.join() === anchor));
	assert.ok(crossing >= 0 && settled > crossing + 1);
	assert.ok(frames.slice(crossing + 1, settled).some(f => f.ropes.every(r => key(r) !== anchor)));
});

test('#710 a replaced cord hooks onto the new point without a gap, the finished one is pulled in once', () => {
	const s = stage(['cord'], { path: t => ({ x: 0, y: t * 40 }) });
	s.foe(200, 0);
	s.run(1.2);
	assert.equal(s.frames.at(-1).ropes.length, 1);
	const first = s.h.arsenalState.lines[0];
	s.h.arsenalState.lines = [{ ...first, x: 120, y: -90, hit: new Set() }];
	s.room.enemies.length = 0;
	s.frames.length = 0;
	s.run(.6);
	assert.ok(s.frames.every(f => f.ropes.length === 1), 'one rope all the time');
	assert.equal(key(s.frames.at(-1).ropes[0]), '120,-90');
	s.h.arsenalState.lines = [];
	s.frames.length = 0;
	s.run(.8);
	const counts = s.frames.map(f => f.ropes.length);
	assert.deepEqual([...new Set(counts)], [1, 0]);
	assert.equal(counts.lastIndexOf(1) + 1, counts.indexOf(0));
});

test('#710 the string hangs as long as the flag stands and is only calmer beside it', () => {
	// Stands, walks away, returns into the circle, walks along its edge.
	const s = stage(['flag', 'two'], { path: t => ({ x: t < 1.5 ? 0 : t < 3 ? (t - 1.5) * 150 : t < 4.2 ? 225 - (t - 3) * 150 : 72 + Math.sin(t * 25) * 4, y: 0 }) });
	s.run(6.4);
	// On the flag itself the string has no length.
	const planted = s.frames.findIndex(f => Math.hypot(f.hero.x, f.hero.y) > 1);
	const all = s.frames.slice(planted).map(f => f.ropes);
	assert.ok(all.every(r => r.length === 1 && r[0].color === '#2f8548'));
	const alpha = all.map(r => r[0].alpha);
	assert.ok(Math.max(...alpha) === 1 && Math.min(...alpha) === .5);
	assert.ok(alpha.every((v, i) => !i || Math.abs(v - alpha[i - 1]) < .06), 'no jumps of brightness');
	assert.equal(s.fx.filter(f => f[0] === 'thread' && f[3] === 0).length, 1, 'strung once');
});

test('#710 pause, late snapshots and a clock that steps back neither hide the rope nor bring an old one back', () => {
	const s = stage(['cord'], { path: t => ({ x: 0, y: t * 30 }) });
	s.foe(200, 0);
	s.run(1.2);
	assert.equal(s.draw().length, 1);
	s.game.setPause(true, true);
	for (let i = 0; i < 120; i++) { clock += 1 / 60; assert.equal(s.draw().length, 1, 'paused'); }
	s.game.setPause(false, false);
	assert.equal(s.draw().length, 1, 'the frozen frame goes on');
	s.run(.5);
	const old = key(s.draw()[0]);
	// Nothing arrives for a second.
	for (let i = 0; i < 60; i++) { clock += 1 / 60; assert.equal(s.draw().length, 1, 'stalled'); }
	s.h.arsenalState.lines = [];
	s.room.enemies.length = 0;
	s.run(.6);
	assert.equal(s.draw().length, 0);
	// A page that went back to an older snapshot does not bring the thread back.
	const seen = s.game.view.b, back = structuredClone(seen.p);
	back.find(r => r[P.pid] === 1)[P.arsenal][THREADS] = [0, ...old.split(',').map(Number)];
	s.game.view.b = { ...seen, tm: seen.tm - .2, p: back };
	const { ctx, ropes } = painter();
	s.threads.draw(ctx, { squad: s.squad }, s.game);
	assert.equal(ropes.length, 0);
});

test('#710 a reconnect shows every rope at once, a fallen hero has none, a revived one starts clean', () => {
	const s = stage(['cord', 'cord', 'flag', 'two'], { path: t => (t < 1 ? { x: 0, y: 0 } : { x: 0, y: (t - 1) * 90 }) });
	s.foe(200, 0);
	s.foe(200, 60);
	s.run(3);
	s.mail.length = 0;
	const before = s.draw().map(key).sort();
	assert.ok(before.length >= 2);
	// A new page: nothing remembered, the first message is a key.
	const page = new Game({});
	page.sound = { fx() {}, shot() {} };
	page.me = 1;
	page.begin({ ...RULES, players: [{ pid: 1, hero: 'spearmaiden' }, { pid: 2, hero: 'knight' }] });
	s.send(true);
	page.onSnapshot(new SnapshotDecoder().decode(s.mail.at(-1).msg));
	page.updateView(clock);
	Object.assign(page.local, { x: s.h.x, y: s.h.y });
	const { ctx, ropes } = painter();
	new Threads().draw(ctx, {}, page);
	assert.deepEqual(ropes.map(key).sort(), before);
	s.h.st = 1;
	s.room.enemies.length = 0;
	s.room.finish = () => {};
	s.run(.5);
	assert.equal(s.draw().length, 0, 'fallen');
	s.h.st = 0;
	s.run(.3);
	assert.equal(s.draw().length, 0, 'revived');
});

test('#710 rules of the cut: once per victim and thread, the same width and force, one sound per cutting tick', () => {
	const s = stage(['cord', 'cordWeight', 'flag', 'two']), { room, h } = s;
	h.mods.critChance = 0;
	h.weapons.get(h.startWeapon).t = Infinity; // only the threads strike
	const pinned = [];
	const steps = (n, dx, dy) => { for (let i = 0; i < n; i++) { h.x += dx; h.y += dy; for (const [e, x, y] of pinned) Object.assign(e, { x, y }); room.tick(1 / TICK_HZ); } };
	const pin = (x, y) => { const e = s.foe(x, y); pinned.push([e, x, y]); return e; };
	steps(2, 0, 0);
	const state = h.arsenalState, line = { x: 200, y: 0, from: { x: 0, y: 0 }, old: { x: 0, y: 0 }, until: Infinity, hit: new Set(), armed: false };
	state.lines = [line];
	// Behind the anchor and beyond the width nothing is touched.
	const inside = pin(100, 40), behind = pin(240, 0), above = pin(100, -40);
	const dealt = [], hurt = room.hurtEnemy.bind(room);
	room.hurtEnemy = (e, dmg, ...rest) => { dealt.push([e.id, dmg / h.arsenalPower]); return hurt(e, dmg, ...rest); };
	steps(4, 0, 5);
	assert.equal(dealt.length, 0, 'not armed until 22 to the side');
	steps(8, 0, 5);
	steps(6, 0, 0);
	steps(12, 0, -5);
	assert.deepEqual(dealt.map(([id, k]) => [id, +k.toFixed(6)]), [[inside.id, 1.16]]);
	assert.ok(behind.hp === behind.maxHp && above.hp === above.maxHp);
	s.send();
	const fx = s.fx.filter(f => f[0] === 'thread' || f[0] === 'wire');
	assert.ok(fx.every(f => f[0] === 'thread' && f.length === 4));
	assert.equal(fx.filter(f => f[3] === 1).length, 1);
	dealt.length = 0;
	state.lines = [];
	state.flag = { ...line, x: h.x + 200, y: h.y, old: { x: h.x, y: h.y }, hit: new Set() };
	const near = pin(h.x + 90, h.y);
	steps(3, 0, 0);
	assert.deepEqual(dealt.map(([id, k]) => [id, +k.toFixed(6)]), [[near.id, .72]]);
	assert.equal(state.guard, 1);
});

test('#710 the cut is 4 wide to the edge of the body', () => {
	const s = stage(['flag', 'two']), { room, h } = s;
	h.weapons.get(h.startWeapon).t = Infinity;
	room.tick(1 / TICK_HZ);
	const foes = [-.5, .5].map((gap, i) => { const e = s.foe(80 + i * 60, 0); e.y = (i ? 1 : -1) * (e.r + 4 + gap); return e; });
	room.grid.clear?.();
	room.grid.query = () => foes;
	Object.assign(h.arsenalState, { flag: { x: 220, y: 0, from: { x: 0, y: 0 }, old: { x: 0, y: 0 }, until: Infinity, hit: new Set(), armed: false } });
	tickArsenal(room, 1 / TICK_HZ);
	assert.deepEqual(foes.map(e => e.hp < e.maxHp), [true, false]);
});

test('#710 only the card strings the flag, a flag alone has no thread', () => {
	const s = stage(['flag'], { path: t => ({ x: t < 1 ? 0 : (t - 1) * 150, y: 0 }) });
	s.run(2.5);
	assert.ok(s.h.arsenalState.flag);
	assert.ok(s.frames.every(f => !f.ropes.length));
});

test('#710 two cords hooked at one point are one rope, a new round and a long break start clean', () => {
	const s = stage(['cord', 'cord'], { path: t => ({ x: 0, y: t * 30 }) });
	s.foe(200, 0);
	s.run(1.2);
	const show = (view, round) => {
		const { ctx, ropes } = painter();
		s.game.view = view;
		s.game.roundId = round;
		s.threads.draw(ctx, { squad: s.squad }, s.game);
		return ropes;
	};
	const view = (tm, list) => {
		const p = structuredClone(s.game.latest().p);
		p.find(r => r[P.pid] === 1)[P.arsenal] = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, ...(list ? [list] : [])];
		return { ...s.game.view, tm, b: { ...s.game.latest(), tm, p } };
	};
	const tm = s.game.view.tm;
	assert.equal(show(view(tm + .1, [0, 90, 0, 90, 0]), 1).length, 1);
	assert.equal(show(view(tm + .2, null), 2).length, 0, 'the last rope of the old round is not pulled in');
	assert.equal(show(view(tm + .3, [0, 90, 0]), 2).length, 1);
	assert.deepEqual(show(view(tm + 5, [0, 10, 10]), 2)[0].from, [10, 10], 'after a break a rope does not fly in from an old point');
});

test('#710 a thread sounds by the old voices and limits, the renderer draws it over the crowd', () => {
	const sound = Object.create(Sound.prototype), asked = [], played = [];
	sound.at = (name, game, ...rest) => { asked.push([name, ...rest]); return { out: null, t: 0 }; };
	sound.tone = (...a) => played.push(a.slice(2));
	sound.hiss = (...a) => played.push(a.slice(2));
	const listen = ev => { asked.length = played.length = 0; sound.playFx(ev, {}); return structuredClone([asked, played]); };
	for (const cut of [0, 1]) {
		const heard = listen(['thread', 50, 10, cut]);
		assert.equal(heard[0].length, 1);
		assert.deepEqual(heard, listen(['wire', 0, 0, 100, 20, cut]));
	}
	const code = fs.readFileSync(new URL('../public/js/render.js', import.meta.url), 'utf8');
	assert.match(code, /this\.drawWires\(ctx, view\.b[^\n]*\n\s*this\.threads\?\.draw\(ctx, this, game\);\n\s*this\.drawPoles\(/);
});

test('#710 a snapshot of an old server without the list draws nothing and breaks nothing', () => {
	const s = stage(['cord', 'flag', 'two']), row = s.game.view;
	s.foe(200, 0);
	s.run(1.2);
	const p = structuredClone(row.b.p);
	for (const r of p) if (r[P.arsenal]) r[P.arsenal].length = Math.min(5, r[P.arsenal].length);
	row.b = { ...row.b, tm: row.b.tm + .1, p };
	const { ctx, ropes } = painter();
	new Threads().draw(ctx, {}, s.game);
	assert.equal(ropes.length, 0);
});

test('#710 with the atlas a rope is one unbroken strip of the sheet, not tiles with seams', () => {
	const cells = [];
	globalThis.OffscreenCanvas = class { constructor(w, h) { Object.assign(this, { width: w, height: h }); } getContext() { return { drawImage: (...a) => cells.push(a) }; } };
	try {
		const s = stage(['cord'], { path: t => ({ x: 0, y: t * 30 }) });
		s.foe(200, 0);
		s.run(1.2);
		const sheets = { thread: { img: {}, cw: 64, ch: 16 }, thread_peg: { img: {}, cw: 32, ch: 40 } }, fills = [], pegs = [];
		const ctx = { globalAlpha: 1, save() {}, restore() {}, translate() {}, rotate() {}, scale() {}, createPattern: (c, how) => ({ c, how }),
			fillRect(...a) { fills.push([this.fillStyle, a]); }, drawImage: (...a) => pegs.push(a) };
		for (let i = 0; i < 5; i++) s.threads.draw(ctx, { sprites: { ready: true, get: id => sheets[id] } }, s.game);
		assert.equal(cells.length, 1, 'the cell is cut once');
		assert.equal(fills.length, 5);
		assert.equal(pegs.length, 5);
		const { hero } = s.frames.at(-1);
		const [style, [x, y, length, height]] = fills[0], line = s.h.arsenalState.lines[0];
		assert.deepEqual([style.how, x, y, height], ['repeat-x', 0, 0, 16]);
		assert.ok(Math.abs(length / 2 - Math.hypot(line.x - hero.x, line.y - hero.y)) < 1);
	} finally { delete globalThis.OffscreenCanvas; }
});
