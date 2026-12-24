// #687. Oil is one continuous trace. Stepping on your own older oil strikes it, a dash
// strikes what lay behind. Fire runs along every bend, jumps on oily paws and the horde
// flees with burning pants. The salamander then lives on the loop that was drawn.
import { distance, position, round } from './smithy-native.js';
import { effectSource, count } from './arsenal-effects.js';
import { heavy, ordinary } from './evo-common.js';
import { hold, heldBy, releaseAll } from './evo-puppet.js';
import { kindle } from './evo-alchemist-brew.js';

const SPACING = 28, LIFE = 6.5, LIMIT = 36, RADIUS = 20;
const READY = 220, REACH = 24; // walked back along the trace before it lights, and how close a step must be
const FRESH = 3; // the newest pieces of the line under the boots
const PACE = .035, BURN = .9, FLAME = 28, LEAP = 110, OILY = 4, POOLS = 8, CATCH = .1, SHOWN = 4;
const RUN = 1, FASTEST = 172, TORCHES = 14, PASS = 38;
const LIZARD = 380, LIZARD_LIFE = 4.5, BODY = 86, BITE = 34, LEAP_TIME = .25, SMALLEST = 46;
export const TORCH = 'torch';

const near = (p, a, b) => {
	const dx = b.x - a.x, dy = b.y - a.y, u = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy || 1)));
	return Math.hypot(p.x - a.x - u * dx, p.y - a.y - u * dy);
};
// Everything around a line, in one look at the grid.
function around(room, points, pad) {
	let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
	for (const p of points) { x0 = Math.min(x0, p.x); y0 = Math.min(y0, p.y); x1 = Math.max(x1, p.x); y1 = Math.max(y1, p.y); }
	return room.grid.query((x0 + x1) / 2, (y0 + y1) / 2, Math.hypot(x1 - x0, y1 - y0) / 2 + pad + room.maxEnemyR, []);
}
const live = (m, now) => m.hot.reduce((n, q) => n + (q.torch && q.end > now), 0);

function hurtNow(c, e, damage, src) {
	c.room.hurtEnemy(e, damage, c.h, src);
	if (e.dead) return;
	const old = c.m.hot.find(q => q.id === e.id), big = heavy(e), end = c.room.time + (big ? 1.5 : .7);
	if (old) old.end = end;
	else if (c.m.hot.length < 24) c.m.hot.push({ id: e.id, end, torch: false, big });
}

// A rank-and-file body runs away from the heroes, and falls only at the end of the run.
function torch(c, e, damage, src, seen, spread) {
	const { room, h, m } = c, now = room.time;
	if (heldBy(e, h, TORCH)) return false;
	if (!ordinary(e, now) || e.hold || live(m, now) >= TORCHES) {
		if (!e.hold) hurtNow(c, e, damage, src);
		return false;
	}
	const side = e.id % 2 ? 1 : -1;
	let look = now + .08;
	const opts = {
		any: true,
		move(body, dt, q) {
			let best = h, near = Infinity;
			for (const o of room.heroes.values()) {
				const d = o.st === 0 && !o.offline ? distance(o, body) : Infinity;
				if (d < near) { near = d; best = o; }
			}
			if (spread && room.time >= look) {
				look = room.time + .1;
				for (const o of room.grid.query(body.x, body.y, PASS + room.maxEnemyR, [])) {
					if (o === body || o.dead || seen.has(o.id) || distance(o, body) > PASS + .5 * o.r || !ordinary(o, room.time)) continue;
					seen.add(o.id);
					if (torch(c, o, damage * .55, src, seen, false)) count(h, 'fuelPass');
				}
			}
			const dx = body.x - best.x, dy = body.y - best.y, l = Math.hypot(dx, dy) || 1;
			const w = Math.sin((room.time - q.from) * 9) * .55 * side;
			return { x: dx / l - dy / l * w, y: dy / l + dx / l * w, speed: Math.max(FASTEST, e.speed * 1.5) };
		},
		end(body, why) {
			if (why !== 'time') return;
			room.hurtEnemy(body, damage, h, src);
			room.fx.push(['forgefx', h.pid, 13, round(body.x), round(body.y), body.dead ? 1 : 0]);
		},
	};
	if (!hold(room, h, e, TORCH, RUN, opts)) return false;
	m.oily.delete(e.id);
	m.hot = m.hot.filter(o => o.id !== e.id);
	m.hot.push({ id: e.id, end: now + RUN, torch: true });
	count(h, 'torch');
	return true;
}

export const fuelState = () => ({ trace: [], progress: 0, burns: [], oily: new Map(), hot: [], lizard: null, look: 0, flint: null, pools: [] });

export function flint(m, h) {
	m.flint = position(h);
}

function lay(c, old) {
	const { h, room, m } = c, line = m.trace, d = distance(h, old);
	while (line.length && room.time - line[0].born >= LIFE) line.shift();
	if (d < .01) return;
	// Follow every accepted leg, including a real dash, at a constant travel distance.
	const dx = (h.x - old.x) / d, dy = (h.y - old.y) / d;
	for (let s = SPACING - m.progress; s <= d; s += SPACING) line.push({ x: old.x + dx * s, y: old.y + dy * s, born: room.time });
	m.progress = (m.progress + d) % SPACING;
	if (line.length > LIMIT) line.splice(0, line.length - LIMIT);
}

// #758. A step that really goes across the line lights it whatever the loop looks like. The last corner is too fresh to count.
function cuts(p, q, a, b) {
	const side = (o, s, t) => (s.x - o.x) * (t.y - o.y) - (s.y - o.y) * (t.x - o.x);
	const across = (s, t) => s < 0 && t >= 0 || s >= 0 && t < 0;
	return across(side(p, q, a), side(p, q, b)) && across(side(a, b, p), side(a, b, q));
}

// The older oil under this very step. The distance is measured along the trace, not in seconds:
// treading back along the own line is not a crossing until READY.
function crossed(m, old, h) {
	const line = m.trace;
	for (let i = line.length - 1 - FRESH; i > 0; i--) if (cuts(old, h, line[i - 1], line[i])) return i;
	const last = line.length - 1 - Math.ceil((READY - m.progress) / SPACING);
	let best = -1, d = REACH;
	for (let i = 0; i <= last; i++) {
		const l = near(line[i], old, h);
		if (l <= d) { d = l; best = i; }
	}
	return best;
}

function strike(c, at, spot, dashed) {
	const { room, h, m, b } = c, now = room.time, line = m.trace, end = line.length - 1;
	const src = effectSource(c.src, 'fuel');
	// It leaves the boot both ways and also runs back from the fresh end of the trace.
	const points = line.map((p, i) => {
		const start = now + PACE * Math.min(Math.abs(i - at), end - i);
		return { x: round(p.x), y: round(p.y), start, end: start + BURN };
	});
	if (m.burns.length > 2) m.burns.shift();
	m.burns.push({
		points, src, end: Math.max(...points.map(p => p.end)), seen: new Set(), pools: new Map(), lit: 0, damage: c.power * .85,
		row: [round(now * 100), at, ...points.flatMap(p => [p.x, p.y])],
	});
	room.fx.push(['forgefx', h.pid, 10, round(spot.x), round(spot.y), Number(dashed)]);
	count(h, 'fuel');
	if (b.alchemistSalamander) hatch(c, dashed ? line.slice().reverse() : line.slice(at).concat(position(h)), dashed);
	m.trace = [];
	m.progress = 0;
}

// The chase usually sits in the potions, so fire hops into a pool nearby and from that pool into the next one.
function flare(c, q, fresh, touch) {
	const { room, h } = c, now = room.time, hot = fresh.map(p => ({ x: p.x, y: p.y, r: 0 }));
	for (const o of q.pools.values()) {
		if (o.at > now || o.on) continue;
		o.on = true;
		hot.push(o);
		// Four pools burn high at once, the rest only smoulder: the running torches must stay visible.
		c.m.pools = c.m.pools.filter(t => t > now);
		const high = c.m.pools.length < SHOWN;
		if (high) c.m.pools.push(now + BURN);
		room.fx.push(['forgefx', h.pid, 12, round(o.x), round(o.y), round(o.r), Number(high)]);
		count(h, 'flare');
		for (const e of room.grid.query(o.x, o.y, o.r + room.maxEnemyR, [])) if (distance(e, o) <= o.r + .5 * e.r) touch(e);
	}
	if (!hot.length) return;
	const next = [];
	for (const z of room.puddles) {
		if (z.owner !== h || z.tag !== 'mixture' || q.pools.has(z.id) || !(z.life > 0)) continue;
		let from = null, d = z.r + LEAP;
		for (const p of hot) if (distance(p, z) - p.r < d) { d = distance(p, z) - p.r; from = p; }
		if (from) next.push({ z, d, from });
	}
	next.sort((a, b) => a.d - a.z.r - b.d + b.z.r); // the nearest to the line first
	for (const { z, d, from } of next) {
		if (q.pools.size >= POOLS) return;
		const at = now + (d > z.r + 8 ? CATCH : 0);
		q.pools.set(z.id, { x: z.x, y: z.y, r: z.r, at, on: false });
		q.end = Math.max(q.end, at + BURN);
		if (at > now) room.fx.push(['forgefx', h.pid, 11, round(from.x), round(from.y), round(z.x), round(z.y)]);
	}
}

function burn(c) {
	const { room, h, m } = c, now = room.time;
	m.burns = m.burns.filter(q => q.end > now);
	for (const q of m.burns) {
		const fresh = [], lit = [];
		for (const p of q.points) if (now >= p.start && now < p.end) {
			lit.push(p);
			if (!p.on) { p.on = true; fresh.push(p); }
		}
		const touch = (e, from) => {
			if (e.dead || q.seen.has(e.id)) return;
			q.seen.add(e.id);
			if (torch(c, e, q.damage, q.src, q.seen, true) && from) {
				room.fx.push(['forgefx', h.pid, 11, from.x, from.y, round(e.x), round(e.y)]);
				count(h, 'leap');
			}
		};
		flare(c, q, fresh, touch);
		if (!lit.length) continue;
		if (c.b.alchemistReaction) kindle(c, m.brew, lit, FLAME, touch);
		const bodies = around(room, lit, LEAP);
		for (const e of bodies) {
			if (e.dead || q.seen.has(e.id)) continue;
			if (lit.some(p => distance(p, e) <= FLAME + .5 * e.r)) { touch(e); continue; }
			if (!m.oily.has(e.id)) continue;
			const from = fresh.find(p => distance(p, e) <= LEAP);
			if (from) touch(e, from);
		}
	}
}

// --- The salamander. Server and client walk the same rounded points, so a row is sent once per loop.
export function measure(points, closed) {
	const at = [0];
	for (let i = 1; i < points.length + closed; i++) at.push(at[i - 1] + distance(points[i - 1], points[i % points.length]));
	return at;
}
export function along(points, at, s, closed) {
	const full = at.at(-1);
	s = closed ? (s % full + full) % full : Math.max(0, Math.min(full, s));
	let i = 1;
	while (i < at.length - 1 && at[i] < s) i++;
	const a = points[i - 1], b = points[i % points.length], u = (s - at[i - 1]) / (at[i] - at[i - 1] || 1);
	return { x: a.x + (b.x - a.x) * u, y: a.y + (b.y - a.y) * u };
}

// A hairpin or a tiny curl would make it spin on one spot. Keep the place and the slant, open it up.
function ring(points) {
	const n = points.length, mid = { x: points.reduce((a, p) => a + p.x, 0) / n, y: points.reduce((a, p) => a + p.y, 0) / n };
	let xx = 0, yy = 0, xy = 0;
	for (const p of points) { const x = p.x - mid.x, y = p.y - mid.y; xx += x * x; yy += y * y; xy += x * y; }
	const a = Math.atan2(2 * xy, xx - yy) / 2, cos = Math.cos(a), sin = Math.sin(a);
	const flat = points.map(p => [(p.x - mid.x) * cos + (p.y - mid.y) * sin, (p.y - mid.y) * cos - (p.x - mid.x) * sin]);
	const half = k => (Math.max(...flat.map(p => p[k])) - Math.min(...flat.map(p => p[k]))) / 2;
	const w = half(0), l = half(1);
	if (w >= SMALLEST && l >= SMALLEST) return points;
	let turn = 0;
	for (let i = 0; i < n; i++) { const p = flat[i], q = flat[(i + 1) % n]; turn += p[0] * q[1] - q[0] * p[1]; }
	const way = turn < 0 ? -1 : 1, start = Math.atan2(flat[0][1], flat[0][0]);
	return Array.from({ length: 14 }, (_, i) => {
		const t = start + way * i / 14 * Math.PI * 2, x = Math.cos(t) * Math.max(w, SMALLEST), y = Math.sin(t) * Math.max(l, SMALLEST);
		return { x: mid.x + x * cos - y * sin, y: mid.y + x * sin + y * cos };
	});
}

function hatch(c, path, dashed) {
	const { room, h, m } = c, now = room.time, old = m.lizard;
	const awake = old && old.end > now;
	if (dashed && awake && old.loop) return;
	if (path.length < 3) return;
	const points = (dashed ? path : ring(path)).map(p => ({ x: round(p.x), y: round(p.y) })), at = measure(points, !dashed);
	const from = awake ? place(old, now) : null, start = now + (from ? LEAP_TIME : .1);
	const end = dashed ? start + (at.at(-1) + BODY) / LIZARD : start + LIZARD_LIFE;
	m.lizard = {
		points, at, loop: !dashed, start, end, hits: new Map(), src: effectSource(c.src, 'alchemistSalamander'),
		row: [round(start * 100), round(end * 100), Number(!dashed), from ? round(from.x) : 0, from ? round(from.y) : 0, Number(!!from), ...points.flatMap(p => [p.x, p.y])],
	};
	count(h, 'alchemistSalamander');
}
const place = (q, now, back = 0) => along(q.points, q.at, (now - q.start) * LIZARD - back, q.loop);

function crawl(c) {
	const { room, h, m } = c, q = m.lizard, now = room.time;
	if (!q) return;
	if (now >= q.end) { m.lizard = null; return; }
	if (now < q.start) return;
	const run = (now - q.start) * LIZARD, body = [0, 30, 60, BODY].filter(s => q.loop ? s <= run : s <= run && run - s <= q.at.at(-1)).map(s => place(q, now, s));
	if (!body.length) return;
	for (const e of around(room, body, BITE)) {
		if (e.dead || q.hits.get(e.id) > now || !body.some(p => distance(p, e) <= BITE + .5 * e.r) || heldBy(e, h, TORCH)) continue;
		q.hits.set(e.id, now + .7);
		if (torch(c, e, c.power * .5, q.src, new Set([e.id]), false)) count(h, 'lizardTorch');
	}
}

export function stepFuel(c, m, old) {
	c = { ...c, m };
	const { room, h } = c, now = room.time;
	if (m.flint) {
		if (m.trace.length >= 4) strike(c, m.trace.length - 1, m.flint, true);
		m.flint = null;
	} else if (distance(old, h) > .01) {
		const i = crossed(m, old, h);
		if (i >= 0) strike(c, i, h, false);
	}
	lay(c, old);
	if (now >= m.look) {
		m.look = now + .1;
		for (const [id, until] of m.oily) if (until <= now) m.oily.delete(id);
		if (m.trace.length > 1) for (const e of around(room, m.trace, RADIUS)) {
			if (!e.dead && !e.boss && m.oily.size < 40 && m.trace.some(p => distance(p, e) <= RADIUS + .6 * e.r)) m.oily.set(e.id, now + OILY);
		}
		m.hot = m.hot.filter(q => q.end > now - .3);
	}
	burn(c);
	crawl(c);
}

export function dropFuel(h) {
	releaseAll(h, TORCH, 'lost');
}

// Row: the trace and the fires. The extra row: the lizard, burning bodies, oily paws.
// A burning body: 1 a torch, 0 a big one on the spot, -1 an ordinary one that cannot run.
export const fuelRow = m => [m.trace.flatMap(p => [round(p.x), round(p.y)]), m.burns.map(q => q.row)];
export const fuelExtra = (m, now) => [
	m.lizard ? m.lizard.row : 0,
	m.hot.filter(q => q.end > now).flatMap(q => [q.id, round(q.end * 100), q.torch ? 1 : q.big ? 0 : -1]),
	[...m.oily.keys()].slice(0, 24),
];
