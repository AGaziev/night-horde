// #752 «Ведьмин круг» → «Царь-жаба». The witch leaves a trail on the run. Closed into a real circle,
// it lets a toad out of its middle: the wider the circle, the bigger the toad, up to a limit.
// She hops into the thick of the crowd and crushes whoever she lands on.
import { distance, point, position, round } from './smithy-native.js';
import { count, effectSource } from './arsenal-effects.js';
import { clearOfHeroes, harmless } from './evo-puppet.js';

export const CIRCLE = { grain: 18, length: 1400, age: 11, loop: 330, close: 40, shownClose: 70, near: 230, round: .45, sizes: [62, 95, 130], foe: 340 };
export const TOAD = {
	crush: [52, 76, 104, 128], blow: [1.3, 1.8, 2.4, 3], hops: [4, 5, 6, 7], stay: 3,
	rise: .5, air: .42, rest: .34, reach: 215, leash: 470, guard: 100, push: 32,
};
const cs = t => round(100 * t);
const cross = (a, b) => a.x * b.y - b.x * a.y;

export function reset(s) {
	s.witchCircle = s.witchToad = null;
}

export function circle(c) {
	const { room, h, s, b } = c, now = room.time, toad = s.witchToad;
	if (toad) hop(c, toad);
	// One toad at a time. Only the development calls the living one with a new circle.
	if (s.witchToad && !b.witchTsar) { s.witchCircle = null; return; }
	const q = s.witchCircle ??= { pts: [{ ...position(h), at: now, way: 0, sum: 0 }], ring: null };
	const { pts } = q, last = pts.at(-1), d = distance(last, h);
	while (pts.length > 1 && (now - pts[0].at > CIRCLE.age || last.way - pts[0].way > CIRCLE.length)) pts.shift();
	if (d < CIRCLE.grain) return;
	pts.push({ ...position(h), at: now, way: last.way + d, sum: last.sum + cross(last, h) });
	const ring = q.ring = look(room, pts, q.ring);
	if (ring?.closed) close(c, ring);
}

// The widest true circle that the trail makes if it is closed from here. A hairpin or a tiny loop is none.
function look(room, pts, shown) {
	const head = pts.at(-1);
	let best = null;
	for (let i = 0; i < pts.length; i++) {
		const p = pts[i], way = head.way - p.way;
		if (way < CIRCLE.loop) break;
		const gap = distance(head, p);
		if (gap > CIRCLE.near || gap > way * .45) continue;
		const area = Math.abs(head.sum - p.sum + cross(head, p)) / 2;
		if (area * 4 * Math.PI < CIRCLE.round * (way + gap) ** 2) continue;
		const r = Math.sqrt(area / Math.PI);
		if (r < CIRCLE.sizes[0]) continue;
		// Touching beats almost touching, then the wider one wins.
		const size = CIRCLE.sizes.findLastIndex(min => r >= min);
		const closed = gap <= CIRCLE.close || (gap <= CIRCLE.shownClose && shown?.at === p && shown.size === size);
		if (!best || closed && !best.closed || closed === best.closed && r > best.r) best = { i, r, gap, closed, at: p, size };
	}
	if (!best) return null;
	const { x, y } = middle(pts, best.i);
	// Nobody to crush: the circle waits and is not wasted.
	if (!room.grid.query(x, y, CIRCLE.foe, []).some(e => !e.dead && !e.outpost && !e.caravan)) return null;
	return { x, y, r: best.r, gap: best.gap, at: best.at, size: best.size, closed: best.closed };
}

function middle(pts, from) {
	let area = 0, x = 0, y = 0;
	const o = pts[from]; // relative to a point of the circle, the world is large
	for (let i = from; i < pts.length; i++) {
		const a = pts[i], b = pts[i + 1] ?? o, ax = a.x - o.x, ay = a.y - o.y, bx = b.x - o.x, by = b.y - o.y, k = ax * by - bx * ay;
		area += k;
		x += (ax + bx) * k;
		y += (ay + by) * k;
	}
	return { x: o.x + x / (3 * area), y: o.y + y / (3 * area) };
}

// Which toad a circle gives now and where. Both the toad shown in advance and the real one come from here.
function outcome(room, old, ring) {
	return { size: old ? Math.min(TOAD.crush.length - 1, Math.max(old.size, ring.size) + 1) : ring.size, to: clearOfHeroes(room, ring, 50) };
}

function close(c, ring) {
	const { room, h, s, b } = c, now = room.time, old = s.witchToad, { size, to } = outcome(room, old, ring);
	const from = old ? position(where(old, now)) : to;
	s.witchToad = { from, to, start: now, land: now + TOAD.rise, size,
		// With the development she stays long enough for one more circle.
		left: TOAD.hops[size] + (b.witchTsar ? TOAD.stay : 0), down: false, next: 0 };
	room.fx.push(['forgefx', h.pid, 53, round(to.x), round(to.y), size, cs(ring.at.at)]);
	count(h, old ? 'witchTsar' : 'witchCircle');
	count(h, 'toadSize' + size);
	s.witchCircle = null;
}

const where = (q, now) => {
	const k = Math.max(0, Math.min(1, (now - q.start) / (q.land - q.start)));
	return { x: q.from.x + (q.to.x - q.from.x) * k, y: q.from.y + (q.to.y - q.from.y) * k };
};

function hop(c, q) {
	const { room, h, s } = c, now = room.time;
	if (now < q.land) return;
	if (!q.down) {
		q.down = true;
		q.left--;
		q.next = now + TOAD.rest;
		crush(c, q);
		return;
	}
	if (now < q.next) return;
	if (q.left <= 0) {
		room.fx.push(['forgefx', h.pid, 55, round(q.to.x), round(q.to.y), q.size]);
		s.witchToad = null;
		return;
	}
	q.from = q.to;
	q.to = clearOfHeroes(room, prey(c, q) ?? home(q.from, h), 50);
	q.start = now;
	q.land = now + TOAD.air;
	q.down = false;
}

// The thick of the crowd within one hop, where it will be when she lands.
function prey({ room, h }, q) {
	const r = TOAD.crush[q.size], out = [];
	for (const e of room.grid.query(q.to.x, q.to.y, TOAD.reach + r, [])) {
		if (e.dead || e.outpost || e.caravan || distance(e, h) > TOAD.leash) continue;
		const d = distance(e, h) || 1, lead = e.hold || e.boss ? 0 : Math.min(d * .5, (e.speed || 0) * TOAD.air * .8);
		const weight = e.boss ? 5 : e.elite || e.champion ? 3 : 1;
		out.push({ x: e.x + (h.x - e.x) / d * lead, y: e.y + (h.y - e.y) / d * lead,
			w: d <= TOAD.guard && !harmless(e) ? weight * 2 : weight });
	}
	let best = null, most = 0;
	for (let i = 0; i < out.length; i += Math.ceil(out.length / 18)) {
		const p = out[i], d = distance(p, q.to);
		if (d > TOAD.reach) continue;
		let n = 0;
		for (const o of out) if (distance(o, p) < r) n += o.w;
		if (n > most) { most = n; best = p; }
	}
	return best && position(best);
}

const home = (p, h) => {
	const d = distance(p, h);
	return d < 130 ? position(p) : point(p, Math.atan2(h.y - p.y, h.x - p.x), Math.min(TOAD.reach, d - 90));
};

function crush(c, q) {
	const { room, h, power } = c, r = TOAD.crush[q.size], src = effectSource(c.src, 'witchCircle'), at = q.to;
	let n = 0;
	for (const e of room.grid.query(at.x, at.y, r + room.maxEnemyR, [])) {
		if (e.dead || e.outpost || e.caravan || distance(e, at) > r + e.r * .5) continue;
		n++;
		room.hurtEnemy(e, power * TOAD.blow[q.size], h, src);
		if (!e.dead && !e.boss && !e.hold) room.knock(e, at.x, at.y, TOAD.push);
	}
	room.breakAround(at.x, at.y, r, h);
	room.fx.push(['forgefx', h.pid, 54, round(at.x), round(at.y), q.size, n]);
	count(h, 'toadHop');
	count(h, 'toadCrush', n);
}

// [oldest point] and, while the circle is nearly closed, [.., middle x, y, size, the point to reach x, y]
export function circleRow(s, room) {
	const q = s.witchCircle;
	if (!q || q.pts.length < 2) return 0;
	const g = q.ring;
	if (!g) return [cs(q.pts[0].at)];
	const { size, to } = outcome(room, s.witchToad, g);
	return [cs(q.pts[0].at), round(to.x), round(to.y), size, round(g.at.x), round(g.at.y)];
}
// [size, from x, y, to x, y, start, landing, hops left]
export function toadRow(s) {
	const q = s.witchToad;
	return q ? [q.size, round(q.from.x), round(q.from.y), round(q.to.x), round(q.to.y), cs(q.start), cs(q.land), q.left] : 0;
}
