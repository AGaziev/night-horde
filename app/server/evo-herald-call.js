// #759 «Перекличка» and «Трезвон». The big bell stays where it was put, the ringer walks away with the small one.
// One arc of sound runs from the bell to him, and only when it has arrived the answer runs back.
// Everybody between the two is struck by each arc. With the second card the sound goes there and back three times.
import { distance, position, round } from './smithy-native.js';
import { count } from './arsenal-effects.js';
import { hush } from './evo-herald-push.js';

const NEAR = 110, FAR = 600;  // closer than NEAR there is no line yet, farther than FAR the bell comes to him
const LEFT = 140, TAKE = 46;  // he has to walk away once before he can pick the bell up again
const HALF = 68, PAST = 70, BEHIND = 26; // the arc runs a little past the hand and starts a little behind the bell
// Each arc is worth more than a common ring: it reaches only those between the bells.
const LOUDER = [1.6, 2.1, 2.6], FASTER = [1, 1.4, 1.8];

export const width = c => (c.h.smithy?.paths?.heraldCall ? 130 : HALF) * Math.sqrt(c.area) + (c.b.teeth ? 16 : 0);
const pace = d => Math.max(520, Math.min(900, d / .42));

export const apart = (v, h) => !!v.bell && distance(v.bell, h) >= NEAR;

// The nearest body on the line. Nobody there: the bells keep silent and wait.
export function target(c, v) {
	const bend = v.call?.bend ?? bendAt(c, v);
	if (bend) return targetBetween(c, v.bell, bend) ?? targetBetween(c, bend, c.h);
	return targetBetween(c, v.bell, c.h);
}

function bendAt(c, v) {
	if (!(c.h.smithy?.paths?.heraldCall >= 2)) return null;
	const a = v.bell, b = c.h;
	const dx = b.x - a.x, dy = b.y - a.y, d = Math.max(1, Math.hypot(dx, dy));
	const offset = Math.min(d / 2, 115);
	return { x: (a.x + b.x) / 2 - dy / d * offset, y: (a.y + b.y) / 2 + dx / d * offset };
}

function targetBetween(c, q, end) {
	const { room, h } = c, half = width(c), d = Math.max(1, distance(q, end));
	const nx = (end.x - q.x) / d, ny = (end.y - q.y) / d;
	let best = null, min = Infinity;
	for (const e of room.grid.query((q.x + h.x) / 2, (q.y + h.y) / 2, d / 2 + PAST + half + room.maxEnemyR, [])) {
		if (e.dead) continue;
		const along = (e.x - q.x) * nx + (e.y - q.y) * ny, side = Math.abs((e.y - q.y) * nx - (e.x - q.x) * ny);
		if (along < -BEHIND || along > d + PAST || side > half + e.r * .5) continue;
		const far = distance(e, h);
		if (far < min) { best = e; min = far; }
	}
	return best;
}

function segment(v, h) {
	const q = v.call, back = q.leg % 2, start = back ? h : v.bell, end = back ? v.bell : h;
	if (!q.bend) return [start, end];
	return q.part ? [q.bend, end] : [start, q.bend];
}

function leg(c, v) {
	const { room, h } = c, q = v.call, [a, b] = segment(v, h), d = distance(a, b), trip = q.leg >> 1;
	q.start = room.time;
	q.time = (d + PAST + BEHIND) / (pace(d) * FASTER[trip]);
	q.u = 0;
	if (!q.part) q.seen = new Set();
	room.fx.push(['forgefx', h.pid, q.leg % 2 ? 51 : 50, round(a.x), round(a.y), trip]);
}

export function begin(c, v, damage, src) {
	v.call = { cast: c, bend: bendAt(c, v), part: 0, born: c.room.time, leg: 0, legs: c.b.heraldPeal ? 6 : 2, damage, src, half: width(c) };
	leg(c, v);
	count(c.h, 'heraldCall');
}

// `rang` tells the street that the big bell has struck again.
export function step(c, v, rang, ringAt) {
	const { room, h } = c, now = room.time, bell = v.bell;
	if (bell) {
		const d = distance(bell, h);
		if (d > LEFT) bell.left = true;
		if (!v.call && d > FAR) {
			room.fx.push(['forgefx', h.pid, 53, round(bell.x), round(bell.y)]);
			v.bell = { ...position(h), born: now, beat: 1, strike: now + 9, radius: bell.radius };
		} else if (!v.call && bell.left && d < TAKE) {
			room.fx.push(['forgefx', h.pid, 53, round(bell.x), round(bell.y)]);
			v.bell = null;
		}
	}
	const q = v.call;
	if (!q) return;
	if (!v.bell) { v.call = null; return; }
	const back = q.leg % 2, [a, b] = segment(v, h), d = Math.max(1, distance(a, b));
	const nx = (b.x - a.x) / d, ny = (b.y - a.y) / d, before = q.u;
	q.u = Math.min(1, (now - q.start) / q.time);
	const from = back ? -PAST : -BEHIND, long = d + PAST + BEHIND;
	const s0 = from + long * before - 14, s1 = from + long * q.u;
	const damage = q.damage * LOUDER[q.leg >> 1];
	hush(room, h, p => {
		const along = (p.x - a.x) * nx + (p.y - a.y) * ny;
		return along <= s1 && along >= s0 && Math.abs((p.y - a.y) * nx - (p.x - a.x) * ny) <= q.half;
	});
	for (const e of room.grid.query((a.x + b.x) / 2, (a.y + b.y) / 2, d / 2 + PAST + q.half + room.maxEnemyR, [])) {
		if (e.dead || q.seen.has(e.id)) continue;
		const along = (e.x - a.x) * nx + (e.y - a.y) * ny, side = Math.abs((e.y - a.y) * nx - (e.x - a.x) * ny);
		if (side > q.half + e.r * .5 || along > s1 + e.r * .5 || along < s0 - e.r * .5) continue;
		q.seen.add(e.id);
		room.hurtEnemy(e, damage, h, q.src);
	}
	if (q.u < 1) return;
	if (q.bend && !q.part) {
		q.part = 1;
		leg(c, v);
		if (h.smithy.paths.heraldCall === 3) ringAt(q.bend, q.cast, q.damage);
		return;
	}
	q.part = 0;
	if (back && h.smithy?.paths?.heraldCall === 3) ringAt(v.bell, q.cast, q.damage);
	if (++q.leg >= q.legs) { v.call = null; return; }
	// He has run off beyond the reach of the bell: the sound does not stretch after him, the bell comes to him.
	if (distance(v.bell, h) > FAR) { v.call = null; return; }
	// Nobody is left on the line: the bells do not ring in vain and are free for the next stroke.
	if (!(q.leg % 2) && !(distance(v.bell, h) >= NEAR && target(c, v))) { v.call = null; return; }
	if (q.leg === 2) count(h, 'heraldPeal');
	leg(c, v);
	if (!(q.leg % 2)) rang();
}

export const row = v => (v.call ? [v.call.leg, round(v.call.start * 100), round(v.call.time * 100), round(v.call.half), ...(v.call.bend ? [round(v.call.bend.x), round(v.call.bend.y), v.call.part] : [])] : 0);
