// #687. Dash: a bent fence rises across the chase and the pack hangs on it like washing.
// With the harness the hanging ones tear it out and rush after her, a bull that cannot turn.
import { distance, round } from './smithy-native.js';
import { count } from './arsenal-effects.js';
import { heldBy, releaseAll } from './evo-puppet.js';
import { big, dot, move, near, note, pin, spin, strike, take, tumble, unit, walker, wrap } from './evo-spearmaiden-bodies.js';

const HANG = 'spearHang', HALF = 125, NARROW = 100, BEND = 30, LIFE = 4.5, DRAG = 7, COL = 23, ROW = 19, ROWS = 3;
const HOP = .16, KEEP = 460, SPAN = 10, DEG = Math.PI / 180;

export function dash(room, h) {
	const s = h.arsenalState;
	s.spearFenceAt = h.arsenal?.spearmaidenFence && h.dash ? { x: h.x, y: h.y, a: Math.atan2(-h.dash.y, -h.dash.x), epoch: h.moveEpoch } : null;
}

const limit = room => room.heroes.size >= 5 ? 14 : 18;

// u runs along the fence from -1 to 1. The ends are bent toward the pack: a is the side it comes from.
function place(f, u, d = 0) {
	const n = unit(f.a), out = d + BEND * u * u * f.half / HALF;
	return { x: f.x - n.y * u * f.half + n.x * out, y: f.y + n.x * u * f.half + n.y * out };
}
function local(f, p) {
	const n = unit(f.a), x = p.x - f.x, y = p.y - f.y, u = (y * n.x - x * n.y) / f.half;
	return { u, d: x * n.x + y * n.y - BEND * u * u * f.half / HALF };
}

function build(c, from) {
	const { room, h, s } = c, way = distance(from, h);
	if (way < 64) return;
	// Across the actual chase: turned by up to 60 degrees to the middle of those who follow.
	let x = 0, y = 0;
	const pack = [], back = unit(from.a);
	for (const e of near(room, h, 320)) {
		if (e.dead || e.hold || !walker(e, room.time)) continue;
		const d = distance(h, e) || 1, k = dot({ x: (e.x - h.x) / d, y: (e.y - h.y) / d }, back);
		if (k < Math.cos(110 * DEG)) continue;
		pack.push(e);
		x += (e.x - h.x) / d;
		y += (e.y - h.y) / d;
	}
	const a = pack.length ? spin(from.a, Math.atan2(y, x), 60 * DEG) : from.a, n = unit(a);
	// Right under the noses of the first ones, so the answer does not wait for a slow ghoul.
	let front = Infinity;
	for (const e of pack) {
		const X = e.x - h.x, Y = e.y - h.y, d = X * n.x + Y * n.y;
		if (d > 70 && Math.abs(Y * n.x - X * n.y) < HALF) front = Math.min(front, d);
	}
	// A gang close enough is called over to the new fence, a far one is left behind.
	const was = s.spearFence, keep = was && !was.drop && distance(was, h) <= KEEP;
	if (was && !keep) { was.drop = true; collapse(c, was); }
	const gap = Math.max(78, Math.min(165, front === Infinity ? 100 : front - 4));
	s.spearFence = { x: h.x + n.x * gap, y: h.y + n.y * gap, a, half: HALF, mode: 0, born: room.time, epoch: h.moveEpoch,
		end: room.time + (c.b.spearmaidenHarness ? DRAG : LIFE), list: [], hits: new Map(), until: 0, speed: 0, first: 0 };
	count(h, 'spearmaidenFence');
	note(c, 20, s.spearFence.x, s.spearFence.y, round(a * 1000));
	if (keep) call(c, was, s.spearFence);
}

// Only the stakes break. The hanging ones leap to the same seats of the new fence with all they owe.
function call(c, was, f) {
	const { room, h } = c, now = room.time;
	note(c, 22, was.x, was.y, round(was.a * 1000), round(was.half), 1);
	for (const q of was.list) {
		if (q.e.dead || !heldBy(q.e, h, HANG)) continue;
		if (now > q.since + SPAN - 1.5) { tire(c, f, q); continue; }
		const e = q.e, way = distance(e, place(f, q.col * COL / f.half, 8 + q.row * ROW)), sec = Math.min(.5, HOP + way / 900);
		Object.assign(e.hold, { until: f.end + 3, data: { at: now, x: e.x, y: e.y, sec }, debt: owing(c, f) });
		f.list.push(q);
		f.first = Math.max(f.first, now + sec - .1);
	}
	if (f.list.length) count(h, 'spearmaidenFence');
}

// New dashes carry a body from fence to fence, but nobody hangs for good: it drops before the fence,
// takes the blow and only then may stick again.
function tire(c, f, { e }) {
	const n = unit(f.a);
	tumble(c, e, { x: e.x + n.x * 30, y: e.y + n.y * 30 }, { dmg: .6, id: 'spearmaidenFence' });
}

// Her own blows wait: at once they would cut the washing down, and a gang on the run never falls apart.
function owing({ room }, f) {
	const born = room.time;
	return () => f.mode > 0 || room.time < born + 1.3;
}

function free(f, u) {
	const cols = Math.floor(f.half / COL), at = Math.max(-cols, Math.min(cols, Math.round(u * f.half / COL)));
	let best = null;
	for (const j of [0, 1, -1]) {
		const col = at + j;
		if (Math.abs(col) > cols) continue;
		let row = 0;
		while (row < ROWS && f.list.some(q => q.col === col && q.row === row)) row++;
		if (row < ROWS && (!best || row < best.row)) best = { col, row };
	}
	return best;
}

function hang(c, f, e, led = false) {
	const { room, h } = c, p = local(f, e), seat = f.list.length < limit(room) && free(f, p.u);
	if (!seat) return false;
	const opts = { data: { at: room.time, x: e.x, y: e.y }, debt: owing(c, f) };
	if (!(led ? move : take)(c, e, HANG, f.end - room.time + 3, opts)) return false;
	f.list.push({ e, since: room.time, ...seat });
	f.first ||= room.time;
	count(h, 'spearmaidenFence');
	note(c, 21, e.x, e.y);
	return true;
}

// A body flying from the spear or from the pole lands on the fence if it is there.
export function catchBody(c, e) {
	const f = c.s.spearFence;
	if (!f || f.drop) return false;
	const p = local(f, e);
	return Math.abs(p.u) < 1.1 && Math.abs(p.d) < 46 && hang(c, f, e, true);
}
export function meets(c, b) {
	const f = c.s.spearFence;
	if (!f || f.drop || f.list.length >= limit(c.room)) return false;
	const p = local(f, b);
	return Math.abs(p.u) < 1.05 && Math.abs(p.d) < 20;
}

function gather(c, f) {
	const { room } = c, now = room.time;
	const way = { x: f.vx ?? 0, y: f.vy ?? 0 };
	for (const e of near(room, f, f.half + 70)) {
		if (e.dead || e.hold && !(e.hold.h === c.h && e.pikeUntil > now)) continue;
		const p = local(f, e);
		if (Math.abs(p.u) > 1 + e.r / f.half) continue;
		if (big(e)) {
			if (Math.abs(p.d) > e.r + 8 || (f.hits.get(e) ?? 0) > now) continue;
			f.hits.set(e, now + (f.mode ? 1 : 60));
			strike(c, e, f.mode ? 1 : e.boss ? 1.2 : .6, f.mode ? 'spearmaidenHarness' : 'spearmaidenFence');
			note(c, 23, e.x, e.y);
			if (f.mode && e.boss) { strike(c, e, .2 + .15 * f.list.length, 'spearmaidenHarness'); f.drop = true; return; }
			continue;
		}
		// Whoever touches a hanging one sticks too.
		const col = Math.round(p.u * f.half / COL), rows = f.list.filter(q => Math.abs(q.col - col) < 2).reduce((m, q) => Math.max(m, q.row + 1), 0);
		if (p.d < -(e.r + 14) || p.d > e.r + 12 + rows * ROW) continue;
		if (hang(c, f, e)) continue;
		if (!f.mode || e.hold || (f.hits.get(e) ?? 0) > now || !walker(e, now)) continue;
		f.hits.set(e, now + 1);
		const side = Math.sign(p.u) || 1, n = unit(f.a);
		tumble(c, e, { x: e.x - n.y * side * 60 + way.x * 30, y: e.y + n.x * side * 60 + way.y * 30 }, { lie: .7, dmg: .4, id: 'spearmaidenHarness' });
	}
}

function settle(c, f) {
	const { room, h } = c, now = room.time;
	f.list = f.list.filter(q => !q.e.dead && heldBy(q.e, h, HANG));
	for (const q of f.list) {
		if (now > q.since + SPAN) { tire(c, f, q); continue; }
		const at = q.e.hold.data, k = Math.min(1, (now - at.at) / (at.sec ?? HOP)), to = place(f, q.col * COL / f.half, 8 + q.row * ROW);
		q.e.x = at.x + (to.x - at.x) * k;
		q.e.y = at.y + (to.y - at.y) * k;
		pin(room, q.e);
	}
}

function collapse(c, f) {
	const { room, s } = c, n = unit(f.a), run = f.mode === 1 || f.mode === 2;
	s.spearFence = null;
	note(c, 22, f.x, f.y, round(f.a * 1000), round(f.half));
	const id = run ? 'spearmaidenHarness' : 'spearmaidenFence', way = run ? { x: -n.x, y: -n.y } : n;
	const far = f.mode === 4 ? 0 : run ? 60 : 26;
	for (const [i, q] of f.list.entries()) {
		const e = q.e, out = f.mode === 4 ? unit(Math.atan2(e.y - f.y, e.x - f.x)) : way, d = f.mode === 4 ? 120 : far + (i % 3) * 14;
		tumble(c, e, { x: e.x + out.x * d, y: e.y + out.y * d }, { lie: 1, dmg: .6, id, rest: 1.6 });
	}
	if (run || f.mode === 4) return;
	for (const e of near(room, f, f.half + 70)) {
		const p = local(f, e);
		if (e.dead || e.hold || Math.abs(p.u) > 1 || p.d < 0 || p.d > 70 || !walker(e, room.time)) continue;
		tumble(c, e, { x: e.x + n.x * 24, y: e.y + n.y * 24 }, { lie: .9, dmg: .6, id, rest: 1.6 });
	}
}

// Modes: 0 stands, 1 rushes after her, 2 has missed the turn and flies on, 3 brakes, 4 spins on the pole.
function drag(c, f, dt, old, turn) {
	const { room, h } = c, now = room.time;
	if (!f.mode) {
		if (!f.first || now < f.first + .35) return;
		f.mode = 1;
		f.way = wrap(f.a + Math.PI);
		count(h, 'spearmaidenHarness');
		note(c, 24, f.x, f.y);
	}
	if (f.mode === 4) {
		f.a = wrap(f.a + 3.2 * dt);
		return;
	}
	f.half = Math.max(NARROW, f.half - 70 * dt);
	const X = h.x - f.x, Y = h.y - f.y, d = Math.hypot(X, Y), to = Math.atan2(Y, X), u = unit(f.way);
	if (f.mode === 1) {
		// She turned away while the bull was at her heels, or he simply cannot follow her curve.
		const run = distance(old, h) > .5 ? Math.atan2(h.y - old.y, h.x - old.x) : null;
		const aside = run !== null && Math.abs(wrap(run - f.way));
		if (d < 260 && now > (f.calm ?? 0) && Math.abs(wrap(to - f.way)) < 60 * DEG && run !== null && (turn || d < 150) && aside > 50 * DEG) {
			f.mode = 2;
			f.left = Math.max(0, X * u.x + Y * u.y) + 170;
			f.side = -Math.sign(Math.sin(run - f.way)) || 1;
			f.at = now;
			note(c, 25, f.x, f.y, round(f.way * 1000));
		} else {
			f.way = wrap(spin(f.way, to, 130 * DEG * dt));
			const pace = distance(old, h) > .5 ? h.speed * h.mods.speedMul : now - h.lastPosT < .12 && !h.lastPosStill ? h.speed : 0;
			// Far behind they gallop, at her heels they keep her pace: the gang is always in the picture.
			const want = f.list.length ? d > 130 || c.s.spearPole ? 250 + 6 * f.list.length : pace * .96 + 25 : 0;
			f.speed += (d < 84 && !c.s.spearPole ? Math.min(want, pace) - f.speed : want - f.speed) * Math.min(1, dt * 10);
			if (d < 58) f.speed = 0;
		}
	}
	if (f.mode === 2) {
		f.speed = 340;
		f.left -= f.speed * dt;
		if (now < f.at + .3) { f.x += -u.y * f.side * 233 * dt; f.y += u.x * f.side * 233 * dt; }
		if (f.left <= 0) { f.mode = 3; f.at = now; note(c, 26, f.x, f.y, round(f.way * 1000)); }
	} else if (f.mode === 3) {
		f.speed = Math.max(0, 340 * (1 - (now - f.at) / .3));
		if (now > f.at + .3) {
			// The whole gang swings round quickly on its heels and is after her again.
			f.way = wrap(spin(f.way, to, 330 * DEG * dt));
			if (Math.abs(wrap(to - f.way)) < 25 * DEG) { f.mode = 1; f.calm = now + .25; }
		}
	}
	const v = unit(f.way);
	f.vx = v.x;
	f.vy = v.y;
	f.x += v.x * f.speed * dt;
	f.y += v.y * f.speed * dt;
	f.a = wrap(f.way + Math.PI);
}

export function step(c, dt, old, turn) {
	const { room, h, s } = c, from = s.spearFenceAt;
	let f = s.spearFence;
	if (f && (distance(old, h) > 120 || f.fin !== undefined && f.fin !== !!room.fin)) { s.spearFence = s.spearFenceAt = null; releaseAll(h, HANG); return; }
	if (f?.drop) { settle(c, f); collapse(c, f); f = null; }
	if (from && !h.dash) {
		if (h.dashPath) from.at = room.time;
		else {
			s.spearFenceAt = null;
			if (from.epoch === h.moveEpoch) build(c, from);
			f = s.spearFence;
		}
	}
	if (!f) return;
	f.fin ??= !!room.fin;
	if (c.b.spearmaidenHarness || f.mode === 4) drag(c, f, dt, old, turn);
	settle(c, f);
	// A running fence with nobody left under it falls, it never chases her by itself.
	if (room.time >= f.end || f.mode && f.mode !== 4 && !f.list.some(q => heldBy(q.e, h, HANG))) return collapse(c, f);
	gather(c, f);
}

// The rushing fence meets the pole and becomes a propeller. The pole tells how long it lives.
export function mountOn(c, p) {
	const f = c.s.spearFence;
	if (!f || f.drop || f.mode === 4 || !f.mode || distance(f, p) > 105) return;
	f.mode = 4;
	f.x = p.x;
	f.y = p.y;
	f.half = NARROW;
	f.end = p.end;
	note(c, 27, p.x, p.y);
}
export function unmount(c) {
	if (c.s.spearFence?.mode === 4) c.s.spearFence.drop = true;
}
// The free ribbons take washing off a standing fence nearby.
export function lend(c, p) {
	const f = c.s.spearFence;
	if (!f || f.drop || f.mode || distance(f, p) > 130 || c.room.time < f.first + .6) return null;
	const q = f.list.pop();
	return q ? q.e : null;
}

// [x, y, side of the pack, half width, born, end, mode, bodies...]
export function row(s, room) {
	const f = s.spearFence;
	if (!f || f.end <= room.time) return 0;
	return [round(f.x), round(f.y), round(f.a * 1000), round(f.half), round(f.born * 100), round(f.end * 100), f.mode, ...f.list.map(q => q.e.id)];
}
