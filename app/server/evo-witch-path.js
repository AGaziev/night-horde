// #752 The mushrooms of a circle that is already taking shape clear her way: an ordinary body in front glides
// off the trail once, smoothly, without damage. Nobody is held: he keeps walking and biting as always.
import { distance } from './smithy-native.js';
import { ordinary } from './evo-common.js';
import { clearOfHeroes } from './evo-puppet.js';

export const PATH = { ahead: 95, behind: 24, lane: 56, time: .38, again: .9, most: 420, from: 3, tight: 55, wide: 170 };

// How far the end of the trail has turned one way without turning back, and how sharply it turns now.
function bend(pts) {
	const end = pts.at(-1).way;
	let turn = 0, i = pts.length - 1, way = 0, now = 0;
	for (; i > 1; i--) {
		const a = pts[i], b = pts[i - 1], z = pts[i - 2];
		const t = Math.atan2((b.x - z.x) * (a.y - b.y) - (b.y - z.y) * (a.x - b.x), (b.x - z.x) * (a.x - b.x) + (b.y - z.y) * (a.y - b.y));
		if (t * turn < 0 && Math.abs(t) > .35 || Math.abs(turn) > 6) break;
		turn += t;
		way = end - z.way;
		if (way <= 110) now = turn / way;
	}
	return { turn: Math.abs(turn), r: way / (Math.abs(turn) || 1), now };
}

// Every new mushroom. `old` is the one before it.
export function part(c, q, old) {
	const { room, h, s } = c, now = room.time, d = distance(old, h), b = bend(q.pts);
	// One circle clears so much way and no more: running round without closing it is not a wall against the horde.
	if (b.turn < PATH.from || b.r < PATH.tight || b.r > PATH.wide) { q.cleared = Math.max(0, (q.cleared ?? 0) - d * .5); return; }
	if ((q.cleared = (q.cleared ?? 0) + d) > PATH.most || h.mount?.until > now) return; // the flight throws by itself
	// The way ahead bends as the trail does: everything is measured from the middle of that bend.
	const k = Math.sign(b.now) * Math.max(1 / PATH.wide, Math.min(1 / PATH.tight, Math.abs(b.now))) || 1 / PATH.wide, r = 1 / Math.abs(k);
	const ux = (h.x - old.x) / d, uy = (h.y - old.y) / d, mx = h.x - uy / k, my = h.y + ux / k, glides = s.witchPath ??= new Map();
	for (const e of room.grid.query(h.x, h.y, PATH.ahead + room.maxEnemyR, [])) {
		if (glides.has(e) || !loose(e, now)) continue;
		const along = (e.x - h.x) * ux + (e.y - h.y) * uy, near = distance(e, h), x = e.x - mx, y = e.y - my, l = Math.hypot(x, y) || 1, off = l - r;
		if (near > PATH.ahead || along < -PATH.behind || Math.abs(off) >= PATH.lane) continue;
		// Right on the way there is no nearer side: outside, so that nobody is herded under the toad.
		const far = off > -8 ? PATH.lane - off : -PATH.lane - off, to = clearOfHeroes(room, { x: e.x + x / l * far, y: e.y + y / l * far }, 40);
		glides.set(e, { x: to.x - e.x, y: to.y - e.y, from: now, k: 0 });
	}
}

// Every tick, also after the circle is closed: a started step aside is always finished.
export function glide(c) {
	const { room, s } = c, now = room.time;
	if (!s.witchPath?.size) return;
	for (const [e, q] of s.witchPath) {
		if (e.dead || now - q.from >= PATH.again) { s.witchPath.delete(e); continue; }
		if (q.k >= 1) continue;
		if (!loose(e, now)) { q.k = 1; continue; } // someone else moves him now
		const u = Math.min(1, (now - q.from) / PATH.time), k = u * u * (3 - 2 * u);
		e.x += q.x * (k - q.k);
		e.y += q.y * (k - q.k);
		q.k = k;
	}
}

const loose = (e, now) => ordinary(e, now) && !e.hold && !(e.knockT > now);
