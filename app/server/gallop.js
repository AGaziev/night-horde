// #730. «Шпора»: the dash ends in a gallop. The hero keeps his usual steering, runs faster,
// and the ordinary crowd ahead is thrown to both sides, where it lies for a moment and does not bite.
// A shove deals no damage: that is the work of «Острога».
import { GALLOP } from '../public/shared/arsenal.js';
import { round } from './smithy-native.js';
import { count } from './arsenal-effects.js';
import { brute } from './evo-common.js';
import { hold, mount, mounted } from './evo-puppet.js';

// How far ahead, half the width of the lane, length of a throw, seconds in the air and until he is up again.
const AHEAD = 66, HALF = 38, SIDE = 78, AIR = .26, DOWN = .95;

// A new dash starts the count again, and everyone may be pushed once more.
export function saddle(h) {
	const s = h.arsenalState, seconds = GALLOP.seconds(h.arsenal.dash);
	if (s.gallop?.mount && s.gallop.mount === h.mount) h.mount = null;
	s.gallop = { left: seconds, hit: new Set(), mount: null, told: false };
}

export function gallop(room, h) {
	const s = h.arsenalState, q = s?.gallop, now = room.time;
	if (!q || h.dash || h.dashPath) return;
	if (!q.mount || q.mount !== h.mount) {
		// His own ride goes first: a bell or a broom carries him, the gallop waits for the ground.
		const other = mounted(h, now);
		if (other && (other.glide || other.speed >= GALLOP.speed)) {
			q.at = now;
			return;
		}
		// The ice of an ally takes the saddle every tick: the gallop comes back, but its time goes on.
		if (q.told) q.left -= now - q.at;
		if (q.left <= 0) {
			s.gallop = null;
			return;
		}
		q.mount = mount(room, h, q.left, { speed: GALLOP.speed, gallop: true });
		if (!q.told) {
			q.told = true;
			count(h, 'gallop');
			room.fx.push(['forgefx', h.pid, 60, round(h.x), round(h.y)]);
		}
	}
	q.left = q.mount.until - now;
	q.at = now;
	if (q.left <= 0) {
		s.gallop = null;
		return;
	}
	if (s.still < .1 && room.tickNo % 2 === 0) part(room, h, q, now);
}

function part(room, h, q, now) {
	const l = Math.hypot(h.mvx ?? 0, h.mvy ?? 0);
	if (!l) return;
	const ux = h.mvx / l, uy = h.mvy / l, moved = [];
	for (const e of room.grid.query(h.x, h.y, AHEAD + room.maxEnemyR, [])) {
		if (q.hit.has(e.id)) continue;
		const dx = e.x - h.x, dy = e.y - h.y, along = dx * ux + dy * uy, across = dy * ux - dx * uy;
		if (along < -6 || along > AHEAD + e.r || Math.abs(across) > HALF + e.r) continue;
		// Someone dead ahead goes left or right by his number, so a column splits evenly.
		const side = Math.abs(across) > 4 ? Math.sign(across) : e.id % 2 ? 1 : -1, far = SIDE * (brute(e) ? .5 : 1);
		const vx = (-uy * side * .87 + ux * .5) * far, vy = (ux * side * .87 + uy * .5) * far, x = e.x, y = e.y;
		// The puppet rules decide who may be thrown: bosses, elites, guards and bodies led by a move stand.
		if (!hold(room, h, e, 'gallop', DOWN, { any: true, debt: false, spare: true, move(b, dt, hold) {
			const k = Math.min(1, (room.time - hold.from) / AIR), done = k * (2 - k);
			b.x = x + vx * done;
			b.y = y + vy * done;
		} })) continue;
		q.hit.add(e.id);
		moved.push(e.id, round(x + vx), round(y + vy), vx < 0 ? -1 : 1);
	}
	if (!moved.length) return;
	count(h, 'shoved', moved.length / 4);
	room.fx.push(['forgefx', h.pid, 61, ...moved]);
}
