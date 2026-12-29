// #760. A run away drags the point over the ground and it gathers sparks. A sharp turn back swings the long spear
// in a half circle through everybody who followed. With the second swing every sharp turn of the next two seconds strikes again.
import { distance, round } from './smithy-native.js';
import { castLamp, count } from './arsenal-effects.js';
import { big, bend, fell, near, note, spin, strike, walker, wrap } from './evo-spearmaiden-bodies.js';
import { loose } from './evo-puppet.js';

const DEG = Math.PI / 180;
export const SWEEP = {
	back: 110 * DEG, ago: .25, // the turn that counts, against the run a quarter of a second ago
	// Straight back counts at once. A slanting turn has to last: between two diagonals of a zigzag one key is up for a moment.
	full: 160 * DEG, sure: .1,
	least: 120, most: 420, // steps of the run
	near: 130, far: 210, // reach
	arc: 100 * DEG, time: .16, // to both sides of the middle
	again: 2, side: 80 * DEG, pause: .35,
};
const { sin, cos, atan2, hypot, min, max, abs } = Math;

const power = d => max(0, min(1, (d.way - SWEEP.least) / (SWEEP.most - SWEEP.least)));

function anyone(c, a, r) {
	return near(c.room, c.h, r).some(e => !e.dead && !e.outpost && !e.caravan && distance(c.h, e) < r + e.r - 6 && abs(wrap(atan2(e.y - c.h.y, e.x - c.h.x) - a)) < SWEEP.arc);
}

function swing(c, a, side, r, mul, id) {
	const { room, h, s } = c;
	s.spearSweep = { lamp: c.lamp, a, side, r, mul, id, at: room.time, hit: new Set() };
	count(h, id);
	note(c, 68, h.x, h.y, round(a * 1000), side * round(r), id === 'spearmaidenSecond' ? 1 : 0);
}

// The edge runs along the arc, so the near side falls first.
function mow(c, q) {
	const { room, h, s } = c, k = (room.time - q.at + 1 / 30) / SWEEP.time, edge = SWEEP.arc * (2 * min(1, k) - 1);
	for (const e of near(room, h, q.r)) {
		const x = e.x - h.x, y = e.y - h.y, d = hypot(x, y) || 1;
		if (e.dead || q.hit.has(e) || e.outpost || e.caravan || d > q.r + e.r || wrap(atan2(y, x) - q.a) * q.side > edge || abs(wrap(atan2(y, x) - q.a)) > SWEEP.arc) continue;
		q.hit.add(e);
		if (q.hit.size <= 6) note(c, 69, e.x, e.y);
		if (big(e) || !walker(e, room.time) && !e.hold) {
			strike(c, e, q.mul, q.id);
			if (!e.dead && !big(e) && loose(e, room.time)) room.knock(e, h.x, h.y, 40);
			continue;
		}
		// Swept outward and a little along the swing.
		const go = 70 + 15 * (e.id % 3);
		fell(c, e, { x: e.x + (x * go - y * q.side * 34) / d, y: e.y + (y * go + x * q.side * 34) / d }, { lie: .55, dmg: q.mul, id: q.id });
	}
	if (k >= 1) s.spearSweep = null;
}

export function step(c, dt, old, now, busy) {
	const { room, h, s, b } = c, t = room.time, len = distance(old, h);
	const d = s.spearDrag ??= { way: 0, a: 0, turned: false, until: 0, last: -9, r: 0, fin: !!room.fin };
	if (len > 120 || d.fin !== !!room.fin) { s.spearDrag = s.spearSweep = null; return; }
	if (s.spearSweep) mow(castLamp(c,s.spearSweep.lamp), s.spearSweep);
	if (s.still > .6 && !d.keepCharge) d.way = 0;
	if (now) d.a = d.way ? wrap(spin(d.a, atan2(now.y, now.x), 420 * DEG * max(dt, 1 / 15))) : atan2(now.y, now.x);
	// Bodies on the shaft: the point is not on the ground.
	if (!busy) d.way = min(SWEEP.most, d.way + len);
	if (now && b.spearmaidenSecond && t < d.until) {
		const side = bend(c, now, .13);
		const turning = side?.by > SWEEP.side;
		const fresh = turning && !d.secondTurn;
		d.secondTurn = turning;
		if (fresh && t > d.last + SWEEP.pause) {
			const a = atan2(now.y, now.x);
			if (anyone(c, a, d.r)) {
				d.last = t;
				return swing(c, a, Math.sign(side.from.x * now.y - side.from.y * now.x) || 1, d.r, 1, 'spearmaidenSecond');
			}
		}
	}
	if (!now) return;
	const turn = t > d.last + SWEEP.pause ? bend(c, now, SWEEP.ago) : null;
	if (!turn || turn.by <= SWEEP.back) {
		d.since = null;
		d.turned = false;
		return;
	}
	d.since ??= t;
	if (d.turned || (turn.by <= SWEEP.full && t - d.since < SWEEP.sure - 1e-6)) return;
	d.turned = true;
	if (d.way < SWEEP.least) { d.way = 0; return; }
	const k = power(d), r = SWEEP.near + (SWEEP.far - SWEEP.near) * k;
	const a = atan2(-turn.from.y, -turn.from.x);
	if (!anyone(c, a, r)) { d.keepCharge = true; return; }
	const side = Math.sign(turn.from.x * now.y - turn.from.y * now.x) || 1;
	swing(c, a, side, r, 1.1 + 1.1 * k, 'spearmaidenSweep');
	Object.assign(d, { way: 0, keepCharge: false, secondTurn: false, last: t, r: r * .9, until: b.spearmaidenSecond ? t + SWEEP.again : 0 });
}

// Sparks from 1 to 100, or minus the end of the seconds when every turn strikes.
export function row(s, room) {
	const d = s.spearDrag;
	if (!d) return 0;
	if (d.until > room.time) return -round(d.until * 100);
	return d.way < SWEEP.least ? 0 : 1 + round(power(d) * 99);
}
