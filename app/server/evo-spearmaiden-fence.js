// #687, #760. Dash: a row of spears stands up behind her, points to the chase. Nobody hangs on it: they run into it,
// get pricked and stay outside. Big ones break a gap. With the hedge the row grows along her way for three more seconds.
import { takeDashMove } from './mobility.js';
import { distance, round } from './smithy-native.js';
import { castLamp, count, lampPower } from './arsenal-effects.js';
import { loose } from './evo-puppet.js';
import { big, dot, near, note, spin, strike, unit, walker } from './evo-spearmaiden-bodies.js';

const HALF = 125, BEND = 30, STEP = 26, LIFE = 4.5, GROW = 3, BEHIND = 34, SKIN = 9, POINT = 30, DEG = Math.PI / 180;

export function dash(room, h) {
	const s = h.arsenalState;
	s.spearFenceAt = h.arsenal?.spearmaidenFence && h.dash ? { x: h.x, y: h.y, lamp: lampPower(h), a: Math.atan2(-h.dash.y, -h.dash.x), epoch: h.moveEpoch } : null;
}

function build(c, from) {
	const { room, h, s } = c;
	if (distance(from, h) < 64 || !takeDashMove(room, h)) return;
	// Across the actual chase: turned by up to 60 degrees to the middle of those who follow.
	let x = 0, y = 0;
	const pack = [], back = unit(from.a);
	for (const e of near(room, h, 320)) {
		if (e.dead || e.hold || !walker(e, room.time)) continue;
		const d = distance(h, e) || 1, u = { x: (e.x - h.x) / d, y: (e.y - h.y) / d };
		if (dot(u, back) < Math.cos(110 * DEG)) continue;
		pack.push(e);
		x += u.x;
		y += u.y;
	}
	const a = pack.length ? spin(from.a, Math.atan2(y, x), 60 * DEG) : from.a, n = unit(a);
	// Right under the noses of the first ones, so the answer does not wait for a slow ghoul.
	let front = Infinity;
	for (const e of pack) {
		const X = e.x - h.x, Y = e.y - h.y, d = X * n.x + Y * n.y;
		if (d > 70 && Math.abs(Y * n.x - X * n.y) < HALF) front = Math.min(front, d);
	}
	const gap = Math.max(78, Math.min(200, front === Infinity ? 100 : front - 20));
	const f = s.spearFence = { list: [], lamp: from.lamp, a, born: room.time, epoch: h.moveEpoch, fin: !!room.fin, hits: new Map(), sides: new Map(),
		grow: c.b.spearmaidenHedge ? { until: room.time + GROW, from: { x: h.x, y: h.y }, on: false } : null };
	for (let v = -HALF; v <= HALF; v += STEP) {
		const out = gap + BEND * (v / HALF) ** 2;
		f.list.push({ x: h.x + n.x * out - n.y * v, y: h.y + n.y * out + n.x * v, a, end: room.time + LIFE });
	}
	count(h, 'spearmaidenFence');
	note(c, 64, h.x + n.x * gap, h.y + n.y * gap, round(a * 1000));
}

// The row goes on from the end nearer to her new way, so one line stands between her and the chase.
function grow(c, f, old) {
	const { room, h } = c, g = f.grow, now = room.time;
	if (!g || h.dash || h.dashPath) return;
	if (now > g.until || !f.list.length) { f.grow = null; return; }
	const len = distance(old, h);
	if (len > .5) g.dir = { x: (h.x - old.x) / len, y: (h.y - old.y) / len };
	if (!g.dir) return;
	if (!g.on) {
		if (distance(g.from, h) < 24) return;
		const to = { x: h.x + g.dir.x * 80, y: h.y + g.dir.y * 80 }, first = f.list[0], last = f.list.at(-1);
		let turn = distance(to, first) - distance(to, last);
		if (Math.abs(turn) < 30) turn = near(room, last, 170).length - near(room, first, 170).length;
		if (turn < 0) f.list.reverse();
		g.on = true;
		count(h, 'spearmaidenHedge');
	}
	const to = { x: h.x - g.dir.x * BEHIND, y: h.y - g.dir.y * BEHIND };
	for (let i = 0; i < 2; i++) {
		const last = f.list.at(-1), d = distance(last, to);
		if (d < STEP) return;
		const u = { x: (to.x - last.x) / d, y: (to.y - last.y) / d }, at = { x: last.x + u.x * STEP, y: last.y + u.y * STEP };
		// Points to the side with more of them.
		let sum = 0;
		for (const e of near(room, at, 170)) if (!e.dead && walker(e, now)) sum += Math.sign((e.y - at.y) * u.x - (e.x - at.x) * u.y);
		sum ||= Math.sign(Math.sin(last.a) * u.x - Math.cos(last.a) * u.y) || 1;
		const side = Math.sign(sum);
		f.list.push({ ...at, a: Math.atan2(u.x * side, -u.y * side), end: now + LIFE });
		if (f.list.length % 3 === 0) note(c, 67, at.x, at.y);
	}
}

// The nearest point of the row: neighbours joined by a line, a broken spear leaves a gap.
function touch(f, e) {
	let best = null;
	const see = (x, y, nx, ny) => {
		const d = Math.hypot(e.x - x, e.y - y);
		if (!best || d < best.d) best = { x, y, nx, ny, d };
	};
	for (let i = 0; i < f.list.length; i++) {
		const p = f.list[i], q = f.list[i + 1], X = (q?.x ?? Infinity) - p.x, Y = (q?.y ?? Infinity) - p.y, l = Math.hypot(X, Y);
		if (Math.abs(e.x - p.x) > 90 || Math.abs(e.y - p.y) > 90) continue;
		if (l > STEP * 1.4) { const n = unit(p.a); see(p.x, p.y, n.x, n.y); continue; }
		const k = Math.max(0, Math.min(1, ((e.x - p.x) * X + (e.y - p.y) * Y) / (l * l))), s = -Y * Math.cos(p.a) + X * Math.sin(p.a) < 0 ? -1 : 1;
		see(p.x + X * k, p.y + Y * k, -Y / l * s, X / l * s);
	}
	return best;
}

function hold(c, f) {
	const { room, h } = c, now = room.time;
	let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity, said = 0;
	for (const p of f.list) { x0 = Math.min(x0, p.x); y0 = Math.min(y0, p.y); x1 = Math.max(x1, p.x); y1 = Math.max(y1, p.y); }
	for (const e of near(room, { x: (x0 + x1) / 2, y: (y0 + y1) / 2 }, Math.hypot(x1 - x0, y1 - y0) / 2 + 50)) {
		if (e.dead || e.hold || e.outpost || e.caravan) continue;
		const p = touch(f, e);
		if (!p || p.d > e.r + POINT) continue;
		const across = (e.x - p.x) * p.nx + (e.y - p.y) * p.ny, ready = (f.hits.get(e) ?? 0) <= now;
		if (big(e)) {
			if (p.d > e.r + 10) continue;
			f.list = f.list.filter(q => distance(q, e) > e.r + 24);
			if (ready) {
				f.hits.set(e, now + 1.2);
				strike(c, e, e.boss ? 1.4 : .9, 'spearmaidenFence');
			}
			note(c, 66, p.x, p.y);
			continue;
		}
		if (!loose(e, now)) continue;
		// Whoever came from one side stays on it.
		const was = f.sides.get(e), side = was && was.t > now - .3 ? was.side : Math.sign(across) || 1;
		f.sides.set(e, { side, t: now });
		const out = e.r + SKIN - across * side;
		if (out > 0) { e.x += p.nx * side * out; e.y += p.ny * side * out; }
		// The points stand out of the row and reach the second rank too.
		if (!ready) continue;
		f.hits.set(e, now + .6);
		room.stun(e, .3);
		strike(c, e, .4, 'spearmaidenFence');
		count(h, 'spearmaidenFence');
		if (said++ < 3) note(c, 65, p.x, p.y);
	}
}

export function step(c, dt, old) {
	const { room, h, s } = c, from = s.spearFenceAt;
	let f = s.spearFence;
	if (f && (distance(old, h) > 120 || f.fin !== !!room.fin)) { s.spearFence = s.spearFenceAt = null; return; }
	if (from && !h.dash && !h.dashPath) {
		s.spearFenceAt = null;
		if (from.epoch === h.moveEpoch) build(c, from);
		f = s.spearFence;
	}
	if (!f) return;
	f.list = f.list.filter(p => p.end > room.time);
	grow(c, f, old);
	if (f.list.length) hold(castLamp(c, f.lamp), f);
	if (!f.list.length) s.spearFence = null;
}

// [x, y of the first spear, then a step to the next one and the side of its point in 22.5 degrees]
export function row(s) {
	const f = s.spearFence;
	if (!f?.list.length) return 0;
	let X = round(f.list[0].x), Y = round(f.list[0].y);
	const out = [X, Y];
	for (const p of f.list) {
		const x = round(p.x), y = round(p.y);
		out.push(x - X, y - Y, Math.round(p.a / Math.PI * 8) & 15);
		X = x;
		Y = y;
	}
	return out;
}
